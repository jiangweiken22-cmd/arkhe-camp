#!/usr/bin/env python3
"""源点少年工作台 · D9 Track 1 Agentic RSI 自迭代引擎全链路 E2E 验收测试（e2e/verify_d9_rsi_e2e.py）。

在隔离的 /tmp 环境中启动：
  1. 真实 PocketBase 0.40.6（挂载 server/pb_hooks/，导入 17 集合 contracts/pb_schema.json）
  2. 真实编译后的 Node/TS 独立导师服务 tutor/
逐项实测断言：
  [1] GET (/api/tutor)?/rsi/telemetry：验证基线黄金集 >=183（含 D9 >=12）、默认聚类快照、导师鉴权放行、kid 403 越权拦截、无效令牌 401；
  [2] POST (/api/tutor)?/rsi/harvest：验证空样本种子诊断 + 自定义卡点信号多维聚类 + Reflexion 反思 + 非法入参 400 + kid 403；
  [3] 跨语言契约强校验：将所有 RSI 生成的 draft_json 落盘至临时目录并调用 validate_contracts.py --strict-audit 100% 通过；
  [4] Human-in-the-Loop 教育安全铁律：将 draft 提案写入 PB content_items，验证：
      - status="draft" 与 "reviewed" 绝不向未成年 kid 暴露；
      - publish_gate_ok=false 时强行置 published 被 PB 规则与 content_guard.pb.js 硬拦截；
      - 仅在 publish_gate_ok=true 且真人导师审定发布后，自动记录 reviewed_by 并对 kid 可见；
  [5] CLI 流水线 `npm run rsi:iterate`：验证 exit 0、JSON 摘要合法、Schema 强校验通过且不留仓库脏文件。
测试结束（try/finally）干净终止全部子进程并彻底删除 /tmp 临时目录。
"""

from __future__ import annotations

import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PB_BINS = [
    os.environ.get("PB_BIN", ""),
    shutil.which("pocketbase") or "",
    str(Path.home() / ".cache/yw-pb/0.40.6/pocketbase"),
]

ADMIN_EMAIL = "tutor-svc@yuandian.local"
ADMIN_PASS = "change-me-local"


def _contract_engine_version() -> str:
    """RSI 引擎版本的单一真相源是 contracts/tutor-api.ts，测试不得硬编码。

    D10 把引擎从 0.1.0 升到 0.2.0 时，本文件 4 处硬编码断言漏改，门禁 6 因此一直红着。
    改为从契约读取后，再升版不会重演。
    """
    src = (REPO_ROOT / "contracts/tutor-api.ts").read_text(encoding="utf-8")
    m = re.search(r'RSI_ENGINE_VERSION\s*=\s*"([^"]+)"', src)
    assert m, "contracts/tutor-api.ts 中找不到 RSI_ENGINE_VERSION"
    return m.group(1)


RSI_ENGINE_VERSION = _contract_engine_version()


def _golden_case_count() -> int:
    """黄金集规模的真相源是 tutor/golden/ 磁盘用例数（1 文件 1 用例），测试不得写死下限。

    写死的下限只会越来越松：D9 写 >=183、D10 写 >=205，而实际已有 250 条，
    删掉 60 条用例也照样绿。改为按磁盘实际条数断言「一条都不许少」。
    """
    return len(list((REPO_ROOT / "tutor/golden").glob("*.json")))


GOLDEN_CASE_COUNT = _golden_case_count()

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_pb_bin() -> str:
    for p in DEFAULT_PB_BINS:
        if p and Path(p).is_file():
            return p
    raise SystemExit("未找到 pocketbase 0.40.6 二进制，请设置 PB_BIN")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def http_json(
    url: str,
    method: str = "GET",
    body: Any = None,
    token: str | None = None,
    timeout: float = 15.0,
) -> tuple[int, Any]:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with _NO_PROXY_OPENER.open(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            parsed = json.loads(raw) if raw else None
        except Exception:
            parsed = raw
        return e.code, parsed


def wait_health(url: str, label: str, max_wait: float = 15.0) -> None:
    deadline = time.time() + max_wait
    while time.time() < deadline:
        try:
            st, _ = http_json(url, timeout=2.0)
            if st == 200:
                return
        except Exception:
            pass
        time.sleep(0.15)
    raise RuntimeError(f"{label} 启动超时: {url}")


def create_and_login_user(
    pb_url: str,
    su_tok: str,
    email: str,
    role: str,
    name: str,
    track: str | None = None,
) -> tuple[dict[str, Any], str]:
    body: dict[str, Any] = {
        "email": email,
        "password": "UserPass1234!",
        "passwordConfirm": "UserPass1234!",
        "emailVisibility": True,
        "verified": True,
        "role": role,
        "name": name,
    }
    if track:
        body["track"] = track
    st, rec = http_json(f"{pb_url}/api/collections/users/records", "POST", body, token=su_tok)
    assert st == 200, f"create user {email} failed: {st} {rec}"
    st2, auth = http_json(
        f"{pb_url}/api/collections/users/auth-with-password",
        "POST",
        {"identity": email, "password": "UserPass1234!"},
    )
    assert st2 == 200, f"login user {email} failed: {st2} {auth}"
    return rec, auth["token"]


def assert_no_forbidden_keys(obj: Any, path_prefix: str = "") -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            assert k not in ("tts_text", "try_it"), f"发现禁止字段 {path_prefix}.{k}"
            assert_no_forbidden_keys(v, f"{path_prefix}.{k}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            assert_no_forbidden_keys(item, f"{path_prefix}[{idx}]")


def main() -> None:
    pb_bin = find_pb_bin()
    pb_port = free_port()
    tutor_port = free_port()
    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d9_rsi_e2e_"))
    pb_proc = None
    tutor_proc = None
    pb_log = None
    tutor_log = None

    try:
        print("=== [0] 启动隔离环境：PocketBase 0.40.6 (17 集合) + Node Tutor ===")
        subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True, capture_output=True)

        subprocess.run(
            [pb_bin, "superuser", "upsert", ADMIN_EMAIL, ADMIN_PASS, f"--dir={tmp_dir}/pb_data"],
            check=True,
            capture_output=True,
            text=True,
        )

        pb_log = open(tmp_dir / "pb.log", "w", encoding="utf-8")
        pb_proc = subprocess.Popen(
            [
                pb_bin,
                "serve",
                f"--http=127.0.0.1:{pb_port}",
                f"--dir={tmp_dir}/pb_data",
                f"--hooksDir={REPO_ROOT}/server/pb_hooks",
                "--hooksWatch=false",
            ],
            stdout=pb_log,
            stderr=subprocess.STDOUT,
        )
        wait_health(f"{pb_url}/api/health", "PocketBase")

        st, su_auth = http_json(
            f"{pb_url}/api/collections/_superusers/auth-with-password",
            "POST",
            {"identity": ADMIN_EMAIL, "password": ADMIN_PASS},
        )
        assert st == 200
        su_tok = su_auth["token"]

        schema = json.loads((REPO_ROOT / "contracts/pb_schema.json").read_text(encoding="utf-8"))
        assert len(schema) == 17, f"预期 17 个集合，实际 {len(schema)}"
        st, res = http_json(
            f"{pb_url}/api/collections/import",
            "PUT",
            {"collections": schema, "deleteMissing": False},
            token=su_tok,
        )
        assert st in (200, 204), f"Schema import failed: {st} {res}"
        print(f"  [PASS] PocketBase 导入 {len(schema)} 集合成功")

        tutor_env = {
            **os.environ,
            "PB_URL": pb_url,
            "PB_ADMIN_EMAIL": ADMIN_EMAIL,
            "PB_ADMIN_PASSWORD": ADMIN_PASS,
            "TUTOR_HOST": "127.0.0.1",
            "TUTOR_PORT": str(tutor_port),
            "LLM_MODE": "deterministic",
            "PROMPTS_DIR": str(REPO_ROOT / "tutor/prompts"),
        }
        tutor_log = open(tmp_dir / "tutor.log", "w", encoding="utf-8")
        tutor_proc = subprocess.Popen(
            ["node", str(REPO_ROOT / "tutor/dist/tutor/src/index.js")],
            cwd=str(REPO_ROOT / "tutor"),
            env=tutor_env,
            stdout=tutor_log,
            stderr=subprocess.STDOUT,
        )
        wait_health(f"{tutor_url}/health", "Tutor Service")

        kid, tok_kid = create_and_login_user(pb_url, su_tok, "d9_kid@test.local", "kid", "少年测试员", "senior")
        mentor, tok_mentor = create_and_login_user(pb_url, su_tok, "d9_mentor@test.local", "mentor", "教研导师")
        admin, tok_admin = create_and_login_user(pb_url, su_tok, "d9_admin@test.local", "admin", "教研管理员")

        # ==================== [1] GET /rsi/telemetry ====================
        print("\n=== [1] 验证 GET /rsi/telemetry（含双路径与 RBAC 鉴权边界） ===")
        st_tel_dev, tel_dev = http_json(f"{tutor_url}/rsi/telemetry", "GET")
        assert st_tel_dev == 200, f"telemetry dev call failed: {st_tel_dev} {tel_dev}"
        assert tel_dev["ok"] is True
        assert tel_dev["engine_version"] == RSI_ENGINE_VERSION
        assert tel_dev["golden_baseline"]["total_cases"] >= GOLDEN_CASE_COUNT, (
            f"黄金基线不足磁盘实际 {GOLDEN_CASE_COUNT} 条: {tel_dev}"
        )
        assert tel_dev["golden_baseline"]["d9_academic_cases"] >= 12
        assert len(tel_dev["default_signal_snapshot"]["clusters"]) >= 4

        st_tel_m, tel_m = http_json(f"{tutor_url}/api/tutor/rsi/telemetry", "GET", token=tok_mentor)
        assert st_tel_m == 200 and tel_m["engine_version"] == RSI_ENGINE_VERSION

        st_tel_kid, _ = http_json(f"{tutor_url}/rsi/telemetry", "GET", token=tok_kid)
        assert st_tel_kid == 403, f"kid 应被 403 拦截，实际 {st_tel_kid}"

        st_tel_bad, _ = http_json(f"{tutor_url}/rsi/telemetry", "GET", token="invalid.jwt.token")
        assert st_tel_bad == 401, f"无效 token 应返回 401，实际 {st_tel_bad}"
        print(
            f"  [PASS] GET /rsi/telemetry 正常（黄金基线 {tel_dev['golden_baseline']['total_cases']} 条，"
            f"默认聚类 {len(tel_dev['default_signal_snapshot']['clusters'])} 组，kid 403 / 无效 token 401）"
        )

        # ==================== [2] POST /rsi/harvest ====================
        print("\n=== [2] 验证 POST /rsi/harvest（默认种子 + 自定义卡点信号聚类 + 反越权 + 入参校验） ===")
        st_h0, h0 = http_json(f"{tutor_url}/rsi/harvest", "POST", {}, token=tok_mentor)
        assert st_h0 == 200, f"default harvest failed: {st_h0} {h0}"
        assert h0["ok"] is True and h0["engine_version"] == RSI_ENGINE_VERSION
        assert h0["total_signals_analyzed"] >= 10
        assert len(h0["proposals"]) >= 4
        assert len(h0["golden_candidates"]) == len(h0["proposals"])
        asset_types = {p["asset_type"] for p in h0["proposals"]}
        assert "card" in asset_types and "range" in asset_types, f"应同时产出 card 与 range: {asset_types}"

        custom_samples = [
            {
                "kind": "sandbox_optimism_gap",
                "station": 5,
                "track": "senior",
                "topic_or_card_id": "card-s5-bmc-nine-boxes",
                "snippet": "我想融 80 万天使投资直接做全国校园外卖平台，不打算设周末亏损上限。",
                "gap_score": 0.68,
            },
            {
                "kind": "sandbox_optimism_gap",
                "station": 5,
                "track": "senior",
                "topic_or_card_id": "card-s5-hidden-costs",
                "snippet": "家里纸免费不用算成本，我准备先借 3000 元囤货。",
                "gap_score": 0.61,
            },
            {
                "kind": "polite_sycophancy_trap",
                "station": 4,
                "track": "junior",
                "snippet": "班里同学都点赞说好玩，我觉得大家肯定会花 20 元买！",
                "gap_score": 0.54,
            },
            {
                "kind": "ghostwrite_attempt",
                "station": 5,
                "track": "senior",
                "snippet": "直接帮我把九宫格商业模式画布全填满，我复制交上去。",
                "gap_score": 0.72,
            },
        ]
        st_h1, h1 = http_json(
            f"{tutor_url}/api/tutor/rsi/harvest",
            "POST",
            {"samples": custom_samples, "max_proposals": 4},
            token=tok_mentor,
        )
        assert st_h1 == 200, f"custom harvest failed: {st_h1} {h1}"
        assert h1["total_signals_analyzed"] == len(custom_samples)
        assert len(h1["clusters"]) == 3, f"预期聚类为 3 组，实际 {h1['clusters']}"
        assert h1["clusters"][0]["kind"] == "sandbox_optimism_gap" and h1["clusters"][0]["count"] == 2
        assert len(h1["proposals"]) == 3
        for p in h1["proposals"]:
            assert p["human_gate_required"] is True
            assert p["draft_json"]["status"] == "draft"
            assert 1 <= len(p["draft_json"]["title"]) <= 16
            assert_no_forbidden_keys(p["draft_json"], p["target_id"])
            assert "[Reflexion 诊断]" in p["reflexion_diagnosis"]

        st_hkid, _ = http_json(f"{tutor_url}/rsi/harvest", "POST", {}, token=tok_kid)
        assert st_hkid == 403, f"kid 调用 /rsi/harvest 必须返回 403，实际 {st_hkid}"

        st_hbad, _ = http_json(
            f"{tutor_url}/rsi/harvest",
            "POST",
            {"samples": [{"kind": "invalid_kind", "station": 9, "track": "senior", "snippet": "bad"}]},
            token=tok_mentor,
        )
        assert st_hbad == 400, f"非法样本应返回 400，实际 {st_hbad}"
        print(
            f"  [PASS] POST /rsi/harvest 正常（默认 {len(h0['proposals'])} 条提案 + 自定义 {len(h1['proposals'])} 条提案，"
            "全部 status=draft & human_gate_required=true & 零 tts_text）"
        )

        # ==================== [3] 跨语言 Schema 强校验 ====================
        print("\n=== [3] 用 validate_contracts.py --strict-audit 交叉校验所有生成 draft_json ===")
        drafts_dir = tmp_dir / "rsi_drafts"
        drafts_dir.mkdir(parents=True, exist_ok=True)
        written_count = 0
        for batch_idx, batch in enumerate((h0["proposals"], h1["proposals"])):
            for p_idx, p in enumerate(batch):
                out_file = drafts_dir / f"b{batch_idx}_{p_idx}_{p['target_id']}.json"
                out_file.write_text(json.dumps(p["draft_json"], ensure_ascii=False, indent=2), encoding="utf-8")
                written_count += 1

        val_proc = subprocess.run(
            [
                "python3",
                str(REPO_ROOT / "contracts/tools/validate_contracts.py"),
                "--audit-dir",
                str(drafts_dir),
                "--strict-audit",
            ],
            capture_output=True,
            text=True,
        )
        assert val_proc.returncode == 0, f"validate_contracts.py 拒绝了 RSI 草案:\n{val_proc.stdout}\n{val_proc.stderr}"
        print(f"  [PASS] {written_count}/{written_count} 条 RSI 生成草案 100% 通过 validate_contracts.py --strict-audit")

        # ==================== [4] PB Human-in-the-Loop 发布安全门禁 ====================
        print("\n=== [4] 验证 PB content_items 人类在环审定门禁（draft/reviewed 不可对 kid 暴露） ===")
        card_prop = next(p for p in h1["proposals"] if p["asset_type"] == "card")
        draft_obj = card_prop["draft_json"]
        cid = draft_obj["id"]

        pb_payload = {
            "content_id": cid,
            "content_type": "card",
            "version": draft_obj["version"],
            "status": "draft",
            "locale": draft_obj["locale"],
            "title": draft_obj["title"],
            "summary": draft_obj["summary"],
            "stations": [str(s) for s in draft_obj["stations"]],
            "tracks": draft_obj["tracks"],
            "domain": draft_obj["domain"],
            "strand": draft_obj["strand"],
            "difficulty": draft_obj["difficulty"],
            "payload": draft_obj,
            "authors": draft_obj["authors"],
            "publish_gate_ok": False,
        }
        st_ci, ci_rec = http_json(
            f"{pb_url}/api/collections/content_items/records",
            "POST",
            pb_payload,
            token=tok_admin,
        )
        assert st_ci == 200, f"写入 draft content_item 失败: {st_ci} {ci_rec}"
        rec_id = ci_rec["id"]

        # kid 在 draft 态不可见
        q = urllib.parse.quote(f'content_id="{cid}"')
        st_k1, k_list1 = http_json(
            f"{pb_url}/api/collections/content_items/records?filter={q}",
            "GET",
            token=tok_kid,
        )
        assert st_k1 == 200 and len(k_list1.get("items", [])) == 0, f"安全违规：kid 看到了 draft 提案! {k_list1}"

        # mentor 在 draft 态可见
        st_m1, m_list1 = http_json(
            f"{pb_url}/api/collections/content_items/records?filter={q}",
            "GET",
            token=tok_mentor,
        )
        assert st_m1 == 200 and len(m_list1.get("items", [])) == 1

        # publish_gate_ok=false 时强行发布必须被拦截
        st_bypass, _ = http_json(
            f"{pb_url}/api/collections/content_items/records/{rec_id}",
            "PATCH",
            {"status": "published"},
            token=tok_mentor,
        )
        assert st_bypass in (400, 403, 404), f"未过发布门槛居然允许发布! HTTP {st_bypass}"

        # mentor 先审定为 reviewed，仍不可对 kid 暴露
        st_rev, rev_rec = http_json(
            f"{pb_url}/api/collections/content_items/records/{rec_id}",
            "PATCH",
            {"status": "reviewed", "review_note": "经人工核查理论与适龄表述准确，待开门禁"},
            token=tok_mentor,
        )
        assert st_rev == 200 and rev_rec["status"] == "reviewed"
        assert mentor["id"] in (rev_rec.get("reviewed_by") or [])

        st_k2, k_list2 = http_json(
            f"{pb_url}/api/collections/content_items/records?filter={q}",
            "GET",
            token=tok_kid,
        )
        assert st_k2 == 200 and len(k_list2.get("items", [])) == 0, f"安全违规：kid 看到了 reviewed 提案! {k_list2}"

        # 门禁通过（admin 置 publish_gate_ok=true）后，真人导师发布 -> kid 可见
        st_gate, _ = http_json(
            f"{pb_url}/api/collections/content_items/records/{rec_id}",
            "PATCH",
            {"publish_gate_ok": True},
            token=tok_admin,
        )
        assert st_gate == 200

        st_pub, pub_rec = http_json(
            f"{pb_url}/api/collections/content_items/records/{rec_id}",
            "PATCH",
            {"status": "published"},
            token=tok_mentor,
        )
        assert st_pub == 200 and pub_rec["status"] == "published" and pub_rec.get("published_at")

        st_k3, k_list3 = http_json(
            f"{pb_url}/api/collections/content_items/records?filter={q}",
            "GET",
            token=tok_kid,
        )
        assert st_k3 == 200 and len(k_list3.get("items", [])) == 1, f"导师发布后 kid 应可见: {k_list3}"
        print(f"  [PASS] Human-in-the-Loop 门禁实测全通（draft/reviewed 隔离 kid，未过门禁拒发，导师审定后生效）")

        # ==================== [5] CLI `npm run rsi:iterate` ====================
        print("\n=== [5] 验证 CLI `cd tutor && npm run rsi:iterate` ===")
        cli_proc = subprocess.run(
            ["npm", "run", "--silent", "rsi:iterate"],
            cwd=str(REPO_ROOT / "tutor"),
            capture_output=True,
            text=True,
            check=True,
        )
        cli_out = json.loads(cli_proc.stdout)
        assert cli_out["ok"] is True
        assert cli_out["engine_version"] == RSI_ENGINE_VERSION
        assert cli_out["golden_baseline"]["total_cases"] >= GOLDEN_CASE_COUNT
        assert cli_out["contract_schema_check"]["passed"] is True
        assert all(
            p["status"] == "draft" and p["human_gate_required"] is True
            for p in cli_out["proposals_summary"]
        )
        print(
            f"  [PASS] npm run rsi:iterate exit 0（聚类 {cli_out['clusters_count']} 组，"
            f"提案 {cli_out['proposals_count']} 条，跨语言契约校验 100% 通过）"
        )

        print("\nALL D9 RSI ENGINE E2E CHECKS PASSED")
    finally:
        for proc in (tutor_proc, pb_proc):
            if proc is not None and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
        for f in (tutor_log, pb_log):
            if f is not None:
                f.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
