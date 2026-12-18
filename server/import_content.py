#!/usr/bin/env python3
"""源点少年工作台 · 内容幂等导入器（content/ -> PocketBase content_items）。

功能与硬约束（docs/content-format.md §0.2 & §1、docs/plan.md §4）：
1. 导入前强制对每个 JSON 文件跑 contracts/ JSON Schema（Draft 2020-12）与语义校验：
   - 知识卡缺 do_it 或 check_it -> 拒绝写入；
   - AI 类卡（domain in {ai, ai_tools} 或 strand == ai_thread）do_it.tool 为空 -> 拒绝写入；
   - 含禁止字段 tts_text / try_it -> 拒绝写入；
   - body_md 去空白字符超过 300 或段落数 > 4 -> 拒绝写入；
   - 量规/模板含 practice_transcript 或权重和 != 1 -> 拒绝写入；
   - JSON 文件内声明 status == "published" -> 拒绝写入（状态只能由真人导师在 PocketBase 审定发布）。
2. 幂等写入 PocketBase `content_items`：
   - 首次导入：写入初始 status（draft 或 reviewed）与 publish_gate_ok=true；
   - 再次导入同一 content_id：
     - 若 semver version 升高：更新 payload 与 version，并将 status 自动回退为 "reviewed"（等待真人导师重审）；
     - 若 version 相同：刷新 payload 与索引字段，保留 PocketBase 现有审定状态（如已 published 不被覆盖）。
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "contracts" / "tools"))

from validate_contracts import build_validators, detect_kind, validate_object  # noqa: E402

ALLOWED_SUBDIRS = ("cards", "templates", "rubrics", "hints", "roles", "lectures", "ranges")
IMPORTABLE_TYPES = {"card", "template", "rubric", "hints", "role", "lecture", "range"}
SEMVER_RE = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


def parse_semver(v: str) -> tuple[int, int, int]:
    m = SEMVER_RE.match(str(v).strip())
    if not m:
        raise ValueError(f"非法语义化版本号: {v!r}")
    return int(m.group(1)), int(m.group(2)), int(m.group(3))


def semver_gt(new_v: str, old_v: str) -> bool:
    return parse_semver(new_v) > parse_semver(old_v)


def validate_for_import(validators: dict, obj: dict[str, Any]) -> tuple[str, list[str]]:
    """对单个内容对象做完整 Schema + 发布门槛 + 文件状态检查。"""
    kind = detect_kind(obj)
    if kind not in IMPORTABLE_TYPES:
        return kind, [f"不支持导入的内容类型: {kind!r}"]

    errs = list(validate_object(validators, obj, kind=kind))

    # 硬规则：JSON 文件里禁止直接写 status="published"（docs/content-format.md §0.2）
    if obj.get("status") == "published":
        errs.append("文件内容禁止直接声明 status='published'（发布只能由真人导师在 PocketBase 审定完成）")

    # 显式双保险发布门槛检查（知识卡）
    if kind == "card":
        if "tts_text" in obj or "try_it" in obj:
            errs.append("知识卡含禁止字段 tts_text 或 try_it")
        if not obj.get("do_it") or not obj.get("check_it"):
            errs.append("知识卡缺少 do_it 或 check_it，无法通过发布门槛")
        else:
            is_ai = obj.get("domain") in ("ai", "ai_tools") or obj.get("strand") == "ai_thread"
            if is_ai and not (obj["do_it"].get("tool") or "").strip():
                errs.append("AI 类知识卡 do_it.tool 不能为空")
        body = obj.get("body_md") or ""
        non_ws = len(re.sub(r"\s", "", body))
        if non_ws > 300:
            errs.append(f"body_md 超出一屏限制 ({non_ws} > 300)")

    return kind, errs


def build_pb_record(kind: str, obj: dict[str, Any]) -> dict[str, Any]:
    """将内容 JSON 映射为 PocketBase `content_items` 字段。"""
    stations_raw = obj.get("stations")
    if stations_raw is None and "station" in obj:
        stations_raw = [obj["station"]]
    stations = [str(s) for s in (stations_raw or [])]

    tracks_raw = obj.get("tracks")
    if tracks_raw is None and "track" in obj:
        tracks_raw = [obj["track"]]
    tracks = list(tracks_raw or [])

    title = obj.get("title") or obj.get("name") or obj["id"]
    summary = obj.get("summary") or obj.get("intro") or obj.get("skill") or obj.get("symptom") or ""

    rec: dict[str, Any] = {
        "content_id": obj["id"],
        "content_type": kind,
        "version": obj["version"],
        "status": obj["status"],
        "locale": obj.get("locale", "zh-CN"),
        "title": title[:120],
        "summary": summary[:300],
        "stations": stations,
        "tracks": tracks,
        "payload": obj,
        "authors": obj.get("authors", []),
        "publish_gate_ok": True,
    }
    if obj.get("domain"):
        rec["domain"] = obj["domain"]
    if obj.get("strand"):
        rec["strand"] = obj["strand"]
    if obj.get("difficulty") is not None:
        rec["difficulty"] = str(obj["difficulty"])
    if obj.get("unit"):
        rec["unit"] = obj["unit"]
    if obj.get("event_ids"):
        rec["event_ids"] = obj["event_ids"]
    if obj.get("week_ids"):
        rec["week_ids"] = obj["week_ids"]
    if obj.get("duration_minutes") is not None:
        rec["duration_minutes"] = int(obj["duration_minutes"])
    if obj.get("age_tracks"):
        rec["age_tracks"] = obj["age_tracks"]
    return rec


_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def pb_request(base: str, method: str, path: str, body: Any = None, token: str | None = None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(base.rstrip("/") + path, data=data, headers=headers, method=method)
    try:
        with _NO_PROXY_OPENER.open(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            parsed = json.loads(raw) if raw else None
        except Exception:
            parsed = raw
        return e.code, parsed


def pb_superuser_token(pb_url: str, email: str, password: str) -> str:
    st, res = pb_request(
        pb_url,
        "POST",
        "/api/collections/_superusers/auth-with-password",
        {"identity": email, "password": password},
    )
    if st != 200 or not isinstance(res, dict) or not res.get("token"):
        raise RuntimeError(f"PocketBase 超级管理员登录失败: HTTP {st} {res}")
    return res["token"]


def collect_content_files(content_dir: Path) -> list[Path]:
    files: list[Path] = []
    for sub in ALLOWED_SUBDIRS:
        sub_dir = content_dir / sub
        if sub_dir.is_dir():
            files.extend(sorted(sub_dir.glob("*.json")))
    if not files:
        # 兼容直接传入单目录（如测试目录）
        files = sorted(content_dir.rglob("*.json"))
    return files


def import_content(
    content_dir: Path,
    pb_url: str,
    admin_email: str,
    admin_password: str,
    dry_run: bool = False,
) -> dict[str, Any]:
    validators = build_validators()
    files = collect_content_files(content_dir)
    if not files:
        raise RuntimeError(f"未在 {content_dir} 找到任何 .json 内容文件")

    valid_items: list[tuple[Path, str, dict[str, Any]]] = []
    rejected: list[dict[str, Any]] = []

    for path in files:
        try:
            obj = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            rejected.append({"file": str(path), "errors": [f"JSON 解析失败: {exc}"]})
            continue
        kind, errs = validate_for_import(validators, obj)
        if errs:
            rejected.append({"file": str(path), "id": obj.get("id"), "errors": errs})
        else:
            valid_items.append((path, kind, obj))

    summary: dict[str, Any] = {
        "total": len(files),
        "valid": len(valid_items),
        "rejected": rejected,
        "created": 0,
        "updated_same_version": 0,
        "updated_version_bumped": 0,
    }

    if dry_run or not valid_items:
        return summary

    token = pb_superuser_token(pb_url, admin_email, admin_password)

    # 拉取现有 content_items 建立索引
    existing_by_cid: dict[str, dict[str, Any]] = {}
    page = 1
    while True:
        st, res = pb_request(
            pb_url,
            "GET",
            f"/api/collections/content_items/records?perPage=200&page={page}",
            token=token,
        )
        if st != 200:
            raise RuntimeError(f"查询现有 content_items 失败: HTTP {st} {res}")
        items = res.get("items", [])
        for it in items:
            existing_by_cid[it["content_id"]] = it
        if page >= res.get("totalPages", 1):
            break
        page += 1

    for path, kind, obj in valid_items:
        rec = build_pb_record(kind, obj)
        cid = rec["content_id"]
        old = existing_by_cid.get(cid)
        if old is None:
            st, res = pb_request(
                pb_url,
                "POST",
                "/api/collections/content_items/records",
                rec,
                token=token,
            )
            if st != 200:
                raise RuntimeError(f"写入 {cid} 失败: HTTP {st} {res}")
            summary["created"] += 1
        else:
            old_ver = old.get("version", "0.0.0")
            new_ver = rec["version"]
            if semver_gt(new_ver, old_ver):
                # 版本升高 -> 状态自动回退至 reviewed，等待真人导师重审
                rec["status"] = "reviewed"
                rec["published_at"] = ""
                st, res = pb_request(
                    pb_url,
                    "PATCH",
                    f"/api/collections/content_items/records/{old['id']}",
                    rec,
                    token=token,
                )
                if st != 200:
                    raise RuntimeError(f"升级 {cid} ({old_ver} -> {new_ver}) 失败: HTTP {st} {res}")
                summary["updated_version_bumped"] += 1
            else:
                # 同版本幂等更新：保留 PocketBase 当前审定状态（例如 published）
                rec["status"] = old.get("status", rec["status"])
                st, res = pb_request(
                    pb_url,
                    "PATCH",
                    f"/api/collections/content_items/records/{old['id']}",
                    rec,
                    token=token,
                )
                if st != 200:
                    raise RuntimeError(f"更新 {cid} 失败: HTTP {st} {res}")
                summary["updated_same_version"] += 1

    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="将 content/ 幂等导入 PocketBase content_items")
    parser.add_argument("--content-dir", type=Path, default=REPO_ROOT / "content")
    parser.add_argument("--pb-url", default=os.environ.get("PB_URL", "http://127.0.0.1:8090"))
    parser.add_argument("--admin-email", default=os.environ.get("PB_ADMIN_EMAIL", "tutor-svc@yuandian.local"))
    parser.add_argument("--admin-password", default=os.environ.get("PB_ADMIN_PASSWORD", "change-me-local"))
    parser.add_argument("--dry-run", action="store_true", help="只做校验不写入 PocketBase")
    parser.add_argument("--strict", action="store_true", help="存在被拒绝文件时返回非零退出码")
    args = parser.parse_args()

    result = import_content(
        content_dir=args.content_dir,
        pb_url=args.pb_url,
        admin_email=args.admin_email,
        admin_password=args.admin_password,
        dry_run=args.dry_run,
    )
    print(
        f"[import_content] total={result['total']} valid={result['valid']} "
        f"rejected={len(result['rejected'])} created={result['created']} "
        f"updated_same={result['updated_same_version']} bumped={result['updated_version_bumped']}"
    )
    for bad in result["rejected"]:
        print(f"  REJECTED {bad['file']}: {'; '.join(bad['errors'])}", file=sys.stderr)

    if args.strict and result["rejected"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
