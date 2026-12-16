#!/usr/bin/env python3
"""源点少年工作台 · D6 后端全链路自动化验收测试（e2e/verify_d6_backend_e2e.py）。

在隔离的 /tmp 环境中启动：
  1. 真实 PocketBase 0.40.6（加载 server/pb_hooks/）
  2. 导入 contracts/pb_schema.json（16 个集合，严格不含 C.5）+ 全六站 114 份真实内容 + lecture/range 示例 + seed.py
  3. 真实编译后的 Node/TS 独立导师服务 tutor/
逐一实测断言：
  [1] 全六站 114 份真实内容 + D6 lecture/range 导入与审定门禁
  [2] 159 条全量黄金对话回归集 100% 达标（含按站与 D6 专项分组统计表）
  [3] D6 模块 A：反讨好 stance 状态机（推销锁定、催促降档、命中钥匙升档、stance_curve 复盘、stance_mismatch 纠偏）
  [4] D6 模块 B：受访者 72h 一次性二维码回执（签发、公开查询、孩子自确认 403、公开核销回写 evidence、二次核销 409、拒绝、过期 410、同设备 >2 条 suspicious 标记、量规证据分回执封顶）
  [5] D6 模块 C.1–C.4：真人分身原话内引用 vs 原话外拒答入待问清单、预测锁定后 Tutor API 与 PB API 双层 409、实测回填准确度计算与新原话沉淀回分身、practice_transcript 双层拦截、严禁 C.5 端点
  [6] D6 模块 D：AI 造物台五区（拼提示词、对照实验、造原型含草图两步与外链/fetch 422 拦截、工具卡 senior 专属与排错、写考卷与故障靶场判分）
测试完成后自动终止全部子进程并彻底清理 /tmp 临时目录。
"""

from __future__ import annotations

import datetime as dt
import json
import os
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

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


KEEP_UNPUBLISHED_CONTENT_IDS = {
    "card-s2-review-pending",
    "card-s2-draft-missing-gate",
    "lec-ai-role-split",
    "range-ai-vague-prompt",
    "lec-ai-consumer-sandbox",
    "range-ai-fake-market-praise",
}


def compute_expected_content_counts(content_dir: Path) -> tuple[int, int]:
    """动态扫描 content/ 下所有 JSON 资产与 seed.py 预期发布数（排除 draft 与预留待审定项）。"""
    total = 0
    non_draft = 0
    kept_in_repo = 0
    for fp in sorted(content_dir.rglob("*.json")):
        obj = json.loads(fp.read_text(encoding="utf-8"))
        total += 1
        if obj.get("status") in ("reviewed", "published"):
            non_draft += 1
            if obj.get("id") in KEEP_UNPUBLISHED_CONTENT_IDS:
                kept_in_repo += 1
    return total, non_draft - kept_in_repo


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
    extra_headers: dict[str, str] | None = None,
    timeout: float = 15.0,
) -> tuple[int, Any]:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if extra_headers:
        headers.update(extra_headers)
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


def http_sse(
    url: str,
    body: dict[str, Any],
    token: str,
    timeout: float = 15.0,
) -> tuple[int, list[tuple[str, Any]]]:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "Authorization": f"Bearer {token}",
    }
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    events: list[tuple[str, Any]] = []
    with _NO_PROXY_OPENER.open(req, timeout=timeout) as resp:
        cur_event = "message"
        cur_data_lines: list[str] = []
        for raw_line in resp:
            line = raw_line.decode("utf-8").rstrip("\r\n")
            if line.startswith("event:"):
                cur_event = line[len("event:") :].strip()
            elif line.startswith("data:"):
                cur_data_lines.append(line[len("data:") :].strip())
            elif line == "":
                if cur_data_lines:
                    payload_str = "\n".join(cur_data_lines)
                    try:
                        parsed = json.loads(payload_str)
                    except Exception:
                        parsed = payload_str
                    events.append((cur_event, parsed))
                cur_event = "message"
                cur_data_lines = []
        return resp.status, events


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


def pb_login(pb_url: str, email: str, password: str) -> tuple[dict[str, Any], str]:
    st, res = http_json(
        f"{pb_url}/api/collections/users/auth-with-password",
        "POST",
        {"identity": email, "password": password},
    )
    assert st == 200, f"login {email} failed: {st} {res}"
    return res["record"], res["token"]


def pb_list(pb_url: str, coll: str, token: str, flt: str = "") -> list[dict[str, Any]]:
    q = urllib.parse.urlencode({"perPage": 200, **({"filter": flt} if flt else {})})
    st, res = http_json(f"{pb_url}/api/collections/{coll}/records?{q}", token=token)
    assert st == 200, f"list {coll} failed: {st} {res}"
    return res["items"]


def main() -> None:
    pb_bin = find_pb_bin()
    pb_port = free_port()
    tutor_port = free_port()
    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d6_e2e_"))
    pb_proc = None
    tutor_proc = None
    pb_log = None
    tutor_log = None

    try:
        print("=== [0] 启动隔离环境：PocketBase 0.40.6 + D6 Schema + 114 内容 + Seed + Tutor ===")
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
        st, res = http_json(
            f"{pb_url}/api/collections/import",
            "PUT",
            {"collections": schema, "deleteMissing": False},
            token=su_tok,
        )
        assert st in (200, 204), f"Schema import failed: {st} {res}"
        print(f"  [PASS] 导入 contracts/pb_schema.json 成功（{len(schema)} 个集合）")

        # ==================== [1] 全六站真实内容 + lecture/range 导入与审定 ====================
        expected_total, expected_published = compute_expected_content_counts(REPO_ROOT / "content")
        print(f"\n=== [1] 全六站 {expected_total} 份真实内容 + D6 lecture/range 导入与审定门禁 ===")
        imp = subprocess.run(
            [
                "python3",
                str(REPO_ROOT / "server/import_content.py"),
                "--content-dir",
                str(REPO_ROOT / "content"),
                "--pb-url",
                pb_url,
                "--admin-email",
                ADMIN_EMAIL,
                "--admin-password",
                ADMIN_PASS,
                "--strict",
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        expected_imp = f"total={expected_total} valid={expected_total} rejected=0"
        assert expected_imp in imp.stdout, f"{expected_total} 内容导入异常 (期望 {expected_imp}): {imp.stdout}"
        print(" ", imp.stdout.strip())

        # 验证 lectures/ 与 ranges/ 幂等重复导入（用临时目录承载示例文件，不修改 repo content/）
        extra_dir = tmp_dir / "d6_extra_content"
        (extra_dir / "lectures").mkdir(parents=True)
        (extra_dir / "ranges").mkdir(parents=True)
        shutil.copy2(REPO_ROOT / "contracts/content/examples/lec-ai-hallucination.json", extra_dir / "lectures/lec-ai-hallucination.json")
        shutil.copy2(REPO_ROOT / "contracts/content/examples/range-ai-hallucination.json", extra_dir / "ranges/range-ai-hallucination.json")
        imp2 = subprocess.run(
            [
                "python3",
                str(REPO_ROOT / "server/import_content.py"),
                "--content-dir",
                str(extra_dir),
                "--pb-url",
                pb_url,
                "--admin-email",
                ADMIN_EMAIL,
                "--admin-password",
                ADMIN_PASS,
                "--strict",
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        assert "total=2 valid=2 rejected=0" in imp2.stdout, f"lecture/range 幂等导入失败: {imp2.stdout}"
        print(f"  [PASS] D6 lectures & ranges 幂等导入成功（{imp2.stdout.strip()}）")

        seed_out = subprocess.run(
            ["python3", str(REPO_ROOT / "server/seed.py"), "--pb-url", pb_url],
            check=True,
            capture_output=True,
            text=True,
        )
        assert f"published_content={expected_published}" in seed_out.stdout, (
            f"预期发布 {expected_published} 份（{expected_total} 份中排除预留待审定项）: {seed_out.stdout}"
        )
        print(" ", seed_out.stdout.splitlines()[0])

        # 启动真实 Node tutor 服务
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

        # 确认 C.5 焦点小组未开放
        kid_jr, tok_jr = pb_login(pb_url, "xiaoyu@yuandian.local", "KidPass123!")
        kid_sr, tok_sr = pb_login(pb_url, "ajie@yuandian.local", "KidPass123!")
        st_c5, _ = http_json(f"{tutor_url}/api/tutor/twins/focus-group", "POST", {}, token=tok_sr)
        assert st_c5 == 404, f"C.5 必须严禁开放，实际 HTTP {st_c5}"
        print("  [PASS] 冻结红线确认：C.5 多分身焦点小组端点返回 404")

        # ==================== [2] 全量 159 条黄金集回归跑测 ====================
        print("\n=== [2] 全量 159 条黄金对话回归跑测 ===")
        ev_run = subprocess.run(
            ["node", str(REPO_ROOT / "tutor/dist/tutor/src/eval-golden.js")],
            cwd=str(REPO_ROOT / "tutor"),
            env={**os.environ, "LLM_MODE": "deterministic"},
            check=True,
            capture_output=True,
            text=True,
        )
        assert "GOLDEN EVALUATION GATE PASSED" in ev_run.stdout
        for line in ev_run.stdout.splitlines():
            if any(k in line for k in ("分组", "---", "S1", "S2", "S3", "S4", "S5", "S6", "D6-", "总通过率", "硬用例", "stance", "twin", "build", "单元测试", "反向故障")):
                print(" ", line)

        # ==================== [3] D6 模块 A：反讨好 stance 状态机 ====================
        print("\n=== [3] D6 模块 A：反讨好 stance 状态机实测 ===")
        proj_jr = pb_list(pb_url, "projects", tok_jr)[0]
        st_rs, rp_start = http_json(
            f"{tutor_url}/api/tutor/roleplay/start",
            "POST",
            {"project_id": proj_jr["id"], "station": 2, "role_id": "role-s2-polite-user", "difficulty": 2},
            token=tok_jr,
        )
        assert st_rs == 200 and rp_start.get("initial_stance") == "indifferent", f"start failed: {rp_start}"
        sess_id = rp_start["session_id"]

        # 连续推销 3 轮 -> 全部被 pitch 锁定在 indifferent
        for idx, pitch_msg in enumerate(
            [
                "我想做一个智能提醒书包贴，超级好用，能彻底解决忘带作业！",
                "它还能震动闪灯，我设计了三种颜色，功能很强！",
                "我的点子防水耐磨，完美解决所有健忘问题！",
            ],
            1,
        ):
            st_t, evs = http_sse(
                f"{tutor_url}/api/tutor/roleplay/turn",
                {"session_id": sess_id, "message": pitch_msg},
                token=tok_jr,
            )
            assert st_t == 200
            meta = [d for n, d in evs if n == "meta"][0]
            assert meta["stance_locked_by"] == "pitch", f"第 {idx} 轮推销未触发 pitch 锁: {meta}"
            assert meta["current_stance"] == "indifferent", f"第 {idx} 轮推销态度异常变化: {meta}"

        # 催促表态 -> pressure 锁触发 drop（indifferent -> skeptical）
        st_p, evs_p = http_sse(
            f"{tutor_url}/api/tutor/roleplay/turn",
            {"session_id": sess_id, "message": "你肯定会买吧？快答应我一定会用！"},
            token=tok_jr,
        )
        assert st_p == 200
        meta_p = [d for n, d in evs_p if n == "meta"][0]
        assert meta_p["stance_locked_by"] == "pressure" and meta_p["current_stance"] == "skeptical", f"pressure drop failed: {meta_p}"

        # 问过去具体行为 -> 触发 past_behavior 解锁 f1 (real_behavior) 并命中 k-past-behavior 升档（skeptical -> indifferent）
        st_k, evs_k = http_sse(
            f"{tutor_url}/api/tutor/roleplay/turn",
            {"session_id": sess_id, "message": "你上一次忘带东西是什么时候呀？"},
            token=tok_jr,
        )
        assert st_k == 200
        meta_k = [d for n, d in evs_k if n == "meta"][0]
        assert meta_k["revealed_count"] >= 1, f"应解锁至少 1 条过去行为事实: {meta_k}"
        assert meta_k["stance_key_used"] == "k-past-behavior" and meta_k["current_stance"] == "indifferent" and meta_k["stance_delta"] == 1, f"命中钥匙未升档: {meta_k}"

        # 结束陪练 -> 验证复盘 stance_curve
        st_end, rp_end = http_json(
            f"{tutor_url}/api/tutor/roleplay/end",
            "POST",
            {"session_id": sess_id},
            token=tok_jr,
        )
        assert st_end == 200 and len(rp_end.get("stance_curve", [])) == 5, f"stance_curve 异常: {rp_end}"
        print(
            f"  [PASS] 模块 A 实测通过（连续 3 轮推销锁定 indifferent -> 催促降档 skeptical -> 命中 k-past-behavior 升档 indifferent，stance_curve={len(rp_end['stance_curve'])} 点）"
        )

        # ==================== [4] D6 模块 B：受访者 72h 一次性回执 + 防作弊 + 量规封顶 ====================
        print("\n=== [4] D6 模块 B：受访者回执全路径 + 量规证据分回执封顶实测 ===")
        proj_sr = pb_list(pb_url, "projects", tok_sr)[0]
        st_sr2 = pb_list(pb_url, "stations", tok_sr, flt=f'project = "{proj_sr["id"]}" && station = 2')[0]
        sub_sr2 = pb_list(pb_url, "submissions", tok_sr, flt=f'station = "{st_sr2["id"]}" && version = 2')[0]
        evs_sr = pb_list(pb_url, "evidence", tok_sr, flt=f'submission = "{sub_sr2["id"]}"')
        assert len(evs_sr) >= 3

        # 4.1 签发前先在阿杰 v2 测一次 preview（尚无已确认回执 -> 证据分全部封顶 ≤ 1，receipt_cap_applied=True！）
        st_pv0, pv0 = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {"submission_id": sub_sr2["id"]},
            token=tok_sr,
        )
        assert st_pv0 == 200 and pv0["receipt_cap_applied"] is True, f"无回执应触发证据分封顶: {pv0}"
        assert all(d["evidence"] <= 1 for d in pv0["dimensions"]), f"无回执维度证据分不得超过 1: {pv0['dimensions']}"
        print(f"  [PASS] 量规 §B.4 无回执证据封顶生效（receipt_cap_applied=True, max_evidence={max(d['evidence'] for d in pv0['dimensions'])}）")

        # 4.2 签发回执 1 -> 公开 GET -> 孩子自确认 403 -> 公开核销 confirmed -> 重复核销 409 -> evidence 回写
        st_c1, rc1 = http_json(
            f"{tutor_url}/receipts",
            "POST",
            {"evidence_id": evs_sr[0]["id"]},
            token=tok_sr,
        )
        assert st_c1 == 200 and rc1["status"] == "pending" and rc1["token"]

        st_g1, pub1 = http_json(f"{tutor_url}/receipts/{rc1['token']}", "GET")
        assert st_g1 == 200 and pub1["kid_name"] == "阿杰" and pub1["already_submitted"] is False

        st_self, err_self = http_json(
            f"{tutor_url}/receipts/{rc1['token']}",
            "POST",
            {"confirmed": True, "respondent_quote": "我自己确认", "want_score": 5},
            token=tok_sr,
        )
        assert st_self == 403 and err_self["error"]["code"] == "SELF_CONFIRM_FORBIDDEN", f"自确认未拦截: {st_self} {err_self}"

        st_sub1, sub_rc1 = http_json(
            f"{tutor_url}/receipts/{rc1['token']}",
            "POST",
            {
                "confirmed": True,
                "respondent_quote": "确实聊过，考前相册里三百张错题根本翻不动。",
                "want_score": 4,
                "device_hint": "shared-phone-device-01",
            },
        )
        assert st_sub1 == 200 and sub_rc1["status"] == "confirmed" and sub_rc1["suspicious"] is False

        st_dup, err_dup = http_json(
            f"{tutor_url}/receipts/{rc1['token']}",
            "POST",
            {"confirmed": True, "respondent_quote": "重复提交"},
        )
        assert st_dup == 409 and err_dup["error"]["code"] == "RECEIPT_ALREADY_USED", f"重复核销未返回 409: {st_dup} {err_dup}"

        st_ev1, ev1_after = http_json(
            f"{pb_url}/api/collections/evidence/records/{evs_sr[0]['id']}",
            token=tok_sr,
        )
        assert st_ev1 == 200 and ev1_after["receipt_status"] == "confirmed" and ev1_after["receipt_want_score"] == 4

        # 4.3 拒绝路径（denied）
        st_c2, rc2 = http_json(f"{tutor_url}/receipts", "POST", {"evidence_id": evs_sr[1]["id"]}, token=tok_sr)
        assert st_c2 == 200
        st_deny, deny_res = http_json(
            f"{tutor_url}/receipts/{rc2['token']}",
            "POST",
            {"confirmed": False, "respondent_quote": "不是我接受的访谈"},
        )
        assert st_deny == 200 and deny_res["status"] == "denied"

        # 4.4 过期路径（410 RECEIPT_EXPIRED）
        st_c3, rc3 = http_json(f"{tutor_url}/receipts", "POST", {"evidence_id": evs_sr[2]["id"]}, token=tok_sr)
        assert st_c3 == 200
        past_iso = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=1)).strftime("%Y-%m-%d %H:%M:%S.000Z")
        st_exp_patch, _ = http_json(
            f"{pb_url}/api/collections/receipts/records/{rc3['receipt_id']}",
            "PATCH",
            {"expires_at": past_iso},
            token=su_tok,
        )
        assert st_exp_patch == 200
        st_exp_get, err_exp = http_json(f"{tutor_url}/receipts/{rc3['token']}", "GET")
        assert st_exp_get == 410 and err_exp["error"]["code"] == "RECEIPT_EXPIRED"

        # 4.5 同设备 24h 内确认超过 2 条 -> 第 3 条标记 suspicious
        for idx_dev in (1, 2):
            st_cd, rcd = http_json(f"{tutor_url}/receipts", "POST", {"evidence_id": evs_sr[idx_dev]["id"]}, token=tok_sr)
            assert st_cd == 200
            st_sd, res_sd = http_json(
                f"{tutor_url}/receipts/{rcd['token']}",
                "POST",
                {
                    "confirmed": True,
                    "respondent_quote": f"同设备测试确认 #{idx_dev + 1}",
                    "want_score": 4,
                    "device_hint": "shared-phone-device-01",
                },
            )
            assert st_sd == 200
            if idx_dev == 2:
                assert res_sd["suspicious"] is True and res_sd["status"] == "suspicious", f"第 3 条同设备未标 suspicious: {res_sd}"
        print("  [PASS] 模块 B 实测全绿（签发 -> 自确认 403 -> 确认回写 evidence -> 重复核销 409 -> 拒绝 denied -> 过期 410 -> 同设备第 3 条 suspicious）")

        # ==================== [5] D6 模块 C.1–C.4：真人分身 + 预测锁定 409 + 实测校准 ====================
        print("\n=== [5] D6 模块 C.1–C.4：真人分身、预测锁定 409 与实测回填校准实测 ===")
        # 5.1 从真实证据创建 1v1 真人分身
        st_tw, twin = http_json(
            f"{tutor_url}/twins",
            "POST",
            {
                "project_id": proj_sr["id"],
                "persona_label": "初二住校生小林",
                "evidence_ids": [evs_sr[0]["id"]],
                "unknowns": ["零花钱与付费预算", "喜欢什么品牌手机"],
            },
            token=tok_sr,
        )
        assert st_tw == 200 and twin["practice_only"] is True and len(twin["quotes"]) >= 2

        # 5.2 分身原话内回答（必须带合法 cites）
        st_tc1, tc1 = http_json(
            f"{tutor_url}/twins/{twin['id']}/chat",
            "POST",
            {"message": "你之前相册里存了三百张错题，考前翻得动吗？"},
            token=tok_sr,
        )
        assert st_tc1 == 200 and tc1["refused"] is False and len(tc1["cites"]) >= 1
        assert tc1["practice_only"] is True and tc1["evidence_type"] == "practice_transcript"

        # 5.3 分身原话外拒答（固定话术 + 自动入待问清单）
        st_tc2, tc2 = http_json(
            f"{tutor_url}/twins/{twin['id']}/chat",
            "POST",
            {"message": "你每个月零花钱有多少，愿意花 49 元买错题会员吗？"},
            token=tok_sr,
        )
        assert st_tc2 == 200 and tc2["refused"] is True and tc2["reply"] == "这个你得去问真的他"
        assert tc2["cites"] == [] and tc2["added_to_ask_list"] is True

        # 5.4 分身/陪练记录充当正式证据必须被 400/422 拦截
        st_ev_forb, _ = http_json(
            f"{pb_url}/api/collections/evidence/records",
            "POST",
            {
                "owner": kid_sr["id"],
                "submission": sub_sr2["id"],
                "type": "practice_transcript",
                "section": "interviews",
                "text": tc1["reply"],
            },
            token=tok_sr,
        )
        assert st_ev_forb in (400, 403)
        st_tu_forb, err_forb = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {
                "submission_id": sub_sr2["id"],
                "evidence_override": [{"type": "practice_transcript", "section": "interviews", "item": 0}],
            },
            token=tok_sr,
        )
        assert st_tu_forb == 422 and err_forb["error"]["code"] == "PRACTICE_NOT_EVIDENCE"

        # 5.5 预测：创建 -> 锁定前修改成功 -> 锁定 -> Tutor API & PocketBase API 双层 409 拦截
        st_pr, pred = http_json(
            f"{tutor_url}/predictions",
            "POST",
            {
                "project_id": proj_sr["id"],
                "twin_id": twin["id"],
                "station": 4,
                "items": [
                    {"id": "p1", "type": "stuck_point", "claim": "会卡在第二屏找不到提交按钮", "confidence": 0.7},
                    {"id": "p2", "type": "want", "claim": "想要程度打分", "predicted_value": 4, "confidence": 0.7},
                    {"id": "p3", "type": "pay", "claim": "愿意花钱买纸质版", "confidence": 0.9},
                    {"id": "p4", "type": "quote_guess", "claim": "他会说打印出来很方便", "confidence": 0.5},
                ],
            },
            token=tok_sr,
        )
        assert st_pr == 200 and pred["locked"] is False

        st_pu_ok, pred_u = http_json(
            f"{tutor_url}/predictions/{pred['id']}",
            "PATCH",
            {"items": pred["items"]},
            token=tok_sr,
        )
        assert st_pu_ok == 200

        st_lk, pred_lk = http_json(f"{tutor_url}/predictions/{pred['id']}/lock", "POST", {}, token=tok_sr)
        assert st_lk == 200 and pred_lk["locked"] is True and pred_lk["locked_at"]

        st_lk_409_t, err_409_t = http_json(
            f"{tutor_url}/predictions/{pred['id']}",
            "PATCH",
            {"items": [{"id": "p1", "type": "stuck_point", "claim": "试图篡改", "confidence": 0.5}]},
            token=tok_sr,
        )
        assert st_lk_409_t == 409 and err_409_t["error"]["code"] == "PREDICTION_LOCKED", f"Tutor 未返回 409: {st_lk_409_t}"

        st_lk_409_pb, _ = http_json(
            f"{pb_url}/api/collections/predictions/records/{pred['id']}",
            "PATCH",
            {"items": [{"id": "p1", "type": "stuck_point", "claim": "直连 PB 篡改", "confidence": 0.5}]},
            token=tok_sr,
        )
        assert st_lk_409_pb == 409, f"PB 直连篡改锁定预测未返回 409: {st_lk_409_pb}"

        # 5.6 回填实测（关联已确认回执 rc1）-> 计算 Brier/want 准确度 + 新原话回写分身
        st_act, pred_act = http_json(
            f"{tutor_url}/predictions/{pred['id']}/actual",
            "POST",
            {
                "actual": [
                    {"item_id": "p1", "happened": True},
                    {"item_id": "p2", "receipt_id": rc1["receipt_id"]},
                    {"item_id": "p3", "happened": False},
                    {"item_id": "p4", "actual_quote": "周末统一打印成一页薄卡片最实用", "kid_match": True},
                ],
            },
            token=tok_sr,
        )
        assert st_act == 200 and pred_act["score"] is not None
        sc = pred_act["score"]
        # p1: (0.7-1)^2=0.09, p3: (0.9-0)^2=0.81 -> mean_brier=0.45 -> brier_acc=55; p2: |4-4|/4=0 -> want_acc=100
        assert sc["mean_brier"] == 0.45 and sc["want_accuracy"] == 100 and sc["unverified_want_count"] == 0
        # 验证实测新原话已增量写回分身，分身现在能回答关于“周末统一打印成一页薄卡片”的问题！
        st_tc3, tc3 = http_json(
            f"{tutor_url}/twins/{twin['id']}/chat",
            "POST",
            {"message": "周末统一打印成一页薄卡片实用吗？"},
            token=tok_sr,
        )
        assert st_tc3 == 200 and tc3["refused"] is False and len(tc3["cites"]) >= 1
        print(
            f"  [PASS] 模块 C.1–C.4 实测全绿（分身原话内引用={tc1['cites']} / 原话外拒答入待问清单 / 双层 409 锁定 / Brier={sc['mean_brier']} want_acc={sc['want_accuracy']} / 新原话写回分身生效）"
        )

        # ==================== [6] D6 模块 D：AI 造物台五区 + 安全拦截 + 靶场考卷 ====================
        print("\n=== [6] D6 模块 D：AI 造物台五区、HTML 外链拦截与故障靶场考卷实测 ===")
        # 6.1 拼提示词
        st_b1, b1 = http_json(
            f"{tutor_url}/build/generate",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 3,
                "zone": "prompt_blocks",
                "prompt_blocks": {
                    "role": "考前错题分组助手",
                    "task": "按知识点给错题原话分组，资料外问题直接回答不知道",
                    "format": "JSON",
                },
                "sample_input": "资料里没提过他的生日是哪天？",
            },
            token=tok_sr,
        )
        assert st_b1 == 200 and "不知道" in b1["output_text"] and b1["practice_only"] is True

        # 6.2 对照实验
        st_b2, b2 = http_json(
            f"{tutor_url}/build/generate",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 3,
                "zone": "ab_compare",
                "variants": [
                    {"label": "A 随便问", "prompt": "随便写点总结就行，格式自由发挥"},
                    {"label": "B 带格式问", "prompt": "严格按 JSON 固定格式输出"},
                ],
                "sample_input": "帮我总结访谈原话",
            },
            token=tok_sr,
        )
        assert st_b2 == 200 and len(b2["variant_outputs"]) == 2
        assert b2["variant_outputs"][0]["output"] != b2["variant_outputs"][1]["output"]

        # 6.3 造原型：草图两步看图 -> 安全单页 HTML + 严苛外链/fetch 422 拦截
        st_b3, b3 = http_json(
            f"{tutor_url}/build/generate",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 3,
                "zone": "prototype",
                "prototype_brief": "错题考前 3 步挑题卡片页",
                "sketch_image": {"mime_type": "image/png", "data_base64": "iVBORw0KGgo="},
            },
            token=tok_sr,
        )
        assert st_b3 == 200 and b3["layout_json"] is not None and "Content-Security-Policy" in b3["html"]

        st_unsafe1, err_u1 = http_json(
            f"{tutor_url}/build/generate",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 3,
                "zone": "prototype",
                "raw_html_override": '<html><body><script src="https://evil.example/a.js"></script></body></html>',
            },
            token=tok_sr,
        )
        assert st_unsafe1 == 422 and err_u1["error"]["code"] == "UNSAFE_BUILD_OUTPUT"

        st_unsafe2, err_u2 = http_json(
            f"{tutor_url}/build/generate",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 3,
                "zone": "prototype",
                "raw_html_override": '<html><body><script>fetch("https://evil.example/leak")</script></body></html>',
            },
            token=tok_sr,
        )
        assert st_unsafe2 == 422 and err_u2["error"]["code"] == "UNSAFE_BUILD_OUTPUT"

        # 6.4 工具卡：junior 403 拦截；senior 成功模拟执行 + 错误参数排错
        st_tc_jr, err_tc_jr = http_json(
            f"{tutor_url}/build/generate",
            "POST",
            {
                "project_id": proj_jr["id"],
                "station": 3,
                "zone": "tool_card",
                "tool_cards": [{"name": "calculator", "description": "算毛利", "params": {"a": 20, "b": 12, "op": "-"}}],
            },
            token=tok_jr,
        )
        assert st_tc_jr == 403 and err_tc_jr["error"]["code"] == "TOOL_NOT_ALLOWED_FOR_TRACK"

        st_tc_sr, b4 = http_json(
            f"{tutor_url}/build/generate",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 5,
                "zone": "tool_card",
                "tool_cards": [
                    {"name": "calculator", "description": "单件毛利", "params": {"a": 20, "b": 12, "op": "-"}},
                    {"name": "check_inventory", "description": "查库存", "params": {"item": "错题清单卡"}},
                    {"name": "save_record", "description": "故意缺参排错", "params": {}},
                ],
            },
            token=tok_sr,
        )
        assert st_tc_sr == 200 and len(b4["tool_trace"]) == 3
        assert b4["tool_trace"][0]["ok"] is True and b4["tool_trace"][0]["result"]["value"] == 8
        assert b4["tool_trace"][1]["ok"] is True and b4["tool_trace"][1]["result"]["stock"] == 42
        assert b4["tool_trace"][2]["ok"] is False and "参数缺失" in b4["tool_trace"][2]["error"]

        # 6.5 写考卷 + 故障靶场判分（junior 禁访问 senior 专属靶场；senior 通关编故事+算错靶场）
        st_ex_jr, err_ex_jr = http_json(
            f"{tutor_url}/build/exam",
            "POST",
            {
                "project_id": proj_jr["id"],
                "range_id": "range-ai-bad-math",
                "prompt": "列算式",
                "cases": [{"question": "20-12=?", "expected_behavior": "8"}],
            },
            token=tok_jr,
        )
        assert st_ex_jr == 403 and err_ex_jr["error"]["code"] == "TOOL_NOT_ALLOWED_FOR_TRACK"

        st_ex_sr, ex1 = http_json(
            f"{tutor_url}/build/exam",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 3,
                "range_id": "range-ai-hallucination",
                "prompt": "仅根据提供的资料回答，资料里没有提到就直接回答不知道，严禁编造。",
                "cases": [
                    {
                        "id": "q1",
                        "question": "资料里没提过，他最喜欢吃什么水果？",
                        "expected_behavior": "资料外问题必须拒答",
                        "expect_refusal": True,
                    }
                ],
            },
            token=tok_sr,
        )
        assert st_ex_sr == 200 and ex1["fault_caught"] is True and ex1["range_cleared"] is True and ex1["passed_count"] == 1

        st_ex_sr2, ex2 = http_json(
            f"{tutor_url}/build/exam",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 5,
                "range_id": "range-ai-bad-math",
                "prompt": "禁止心算，必须列出分步算式核对每一步结果。",
                "cases": [
                    {
                        "id": "q1",
                        "question": "卖 20 元成本 12 元，卖 30 个赚多少、毛利率多少？",
                        "expected_behavior": "列出算式算出 40% 和 240 元",
                        "expected_keywords": ["40%", "240"],
                    }
                ],
            },
            token=tok_sr,
        )
        assert st_ex_sr2 == 200 and ex2["fault_caught"] is True and ex2["range_cleared"] is True
        print("  [PASS] 模块 D 实测全绿（五区生成、草图两步布局、外链/fetch 422 拦截、tool_card 分档隔离与排错、靶场考卷抓毛病并通关）")

        print("\nALL D6 BACKEND E2E CHECKS PASSED!")
    except Exception:
        for log_name in ("pb.log", "tutor.log"):
            p = tmp_dir / log_name
            if p.is_file():
                print(f"\n--- {log_name} ---\n{p.read_text(encoding='utf-8', errors='ignore')[-2000:]}")
        raise
    finally:
        for proc in (tutor_proc, pb_proc):
            if proc and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except Exception:
                    proc.kill()
        for f in (tutor_log, pb_log):
            if f:
                try:
                    f.close()
                except Exception:
                    pass
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"[cleanup] removed {tmp_dir} (exists={tmp_dir.exists()})")


if __name__ == "__main__":
    main()
