#!/usr/bin/env python3
"""将 contracts/pb_schema.json 导入临时 PocketBase 0.40.6 实例并实测全部 D0–D6 访问规则。

用法：
    PB_BIN=$HOME/.cache/yw-pb/0.40.6/pocketbase python3 contracts/tools/verify_pb_schema.py
"""
import json
import os
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = ROOT.parent
SCHEMA_PATH = ROOT / "pb_schema.json"
HOOKS_DIR = REPO_ROOT / "server/pb_hooks"
DEFAULT_PB_BINS = [
    os.environ.get("PB_BIN", ""),
    shutil.which("pocketbase") or "",
    str(Path.home() / ".cache/yw-pb/0.40.6/pocketbase"),
]

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_pb_bin() -> str:
    for p in DEFAULT_PB_BINS:
        if p and Path(p).is_file():
            return p
    raise SystemExit("未找到 pocketbase 二进制，请设置 PB_BIN 环境变量。")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def req(base: str, method: str, path: str, body=None, token: str = None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    r = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    try:
        with _NO_PROXY_OPENER.open(r, timeout=45) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            parsed = json.loads(raw) if raw else None
        except Exception:
            parsed = raw
        return e.code, parsed


def main():
    pb_bin = find_pb_bin()
    ver = subprocess.run([pb_bin, "--version"], capture_output=True, text=True, check=True).stdout.strip()
    print(f"PB_BIN: {pb_bin} ({ver})")

    port = free_port()
    base = f"http://127.0.0.1:{port}"
    tmp_dir = tempfile.mkdtemp(prefix="yw_pb_verify_")
    proc = None

    try:
        # 1. 创建超级管理员
        su = subprocess.run(
            [pb_bin, "superuser", "upsert", "admin@yuandian.local", "SuperPass123456!", f"--dir={tmp_dir}/pb_data"],
            capture_output=True,
            text=True,
            check=True,
        )
        print("SUPERUSER:", (su.stdout.strip() or su.stderr.strip()).splitlines()[-1])

        # 2. 启动临时 PocketBase（挂载 server/pb_hooks 以实测 predictions 409 锁定守卫与内容钩子）
        cmd = [pb_bin, "serve", f"--http=127.0.0.1:{port}", f"--dir={tmp_dir}/pb_data"]
        if HOOKS_DIR.is_dir():
            cmd.extend([f"--hooksDir={HOOKS_DIR}", "--hooksWatch=false"])
        pb_log = open(f"{tmp_dir}/pb.log", "w", encoding="utf-8")
        proc = subprocess.Popen(cmd, stdout=pb_log, stderr=subprocess.STDOUT, text=True)
        for _ in range(50):
            try:
                st, _ = req(base, "GET", "/api/health")
                if st == 200:
                    break
            except Exception:
                pass
            time.sleep(0.15)
        else:
            raise RuntimeError("PocketBase 启动超时")

        # 3. 超级管理员登录
        st, auth = req(
            base,
            "POST",
            "/api/collections/_superusers/auth-with-password",
            {"identity": "admin@yuandian.local", "password": "SuperPass123456!"},
        )
        assert st == 200, f"superuser auth failed: {st} {auth}"
        su_token = auth["token"]

        # 4. 导入 contracts/pb_schema.json
        collections = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
        st, res = req(
            base,
            "PUT",
            "/api/collections/import",
            {"collections": collections, "deleteMissing": False},
            token=su_token,
        )
        assert st in (200, 204), f"Schema import failed: {st} {res}"
        print(f"IMPORT_OK: HTTP {st} ({len(collections)} collections imported)")

        # 核验所有 17 个集合均已创建，含 C.5 panel_runs，不含旧占位集合
        st, cols = req(base, "GET", "/api/collections?perPage=50", token=su_token)
        assert st == 200
        col_names = {c["name"] for c in cols["items"]}
        expected = {c["name"] for c in collections}
        missing = expected - col_names
        assert not missing, f"Missing collections: {missing}"
        assert len(expected) == 28, f"Expected 28 collections, got {len(expected)}"
        assert "panel_runs" in col_names, "Missing C.5 panel_runs collection"
        for d12_col in ("learning_progress", "cohorts", "admissions", "portfolio_shares"):
            assert d12_col in col_names, f"Missing D12 collection: {d12_col}"
        for route_b_col in ("learner_memory", "classroom_sessions"):
            assert route_b_col in col_names, f"Missing Route B collection: {route_b_col}"
        for wave4_col in (
            "uploaded_courses",
            "course_assignments",
            "course_enrollments",
            "community_squads",
            "community_posts",
        ):
            assert wave4_col in col_names, f"Missing Wave 4 collection: {wave4_col}"
        assert "focus_groups" not in col_names and "twin_groups" not in col_names, "旧占位集合不应存在"
        print(f"COLLECTIONS_OK ({len(expected)}): {', '.join(sorted(expected))}")

        # 5. 运行时访问规则实测
        def mk_user(email, role, track=None):
            body = {
                "email": email,
                "password": "UserPass1234!",
                "passwordConfirm": "UserPass1234!",
                "role": role,
                "name": email.split("@")[0],
            }
            if track:
                body["track"] = track
            s, r = req(base, "POST", "/api/collections/users/records", body, token=su_token)
            assert s == 200, f"mk_user {email}: {s} {r}"
            s2, a = req(
                base,
                "POST",
                "/api/collections/users/auth-with-password",
                {"identity": email, "password": "UserPass1234!"},
            )
            assert s2 == 200, f"auth {email}: {s2} {a}"
            return r["id"], a["token"]

        kid_a, tok_a = mk_user("kida@test.local", "kid", "junior")
        kid_b, tok_b = mk_user("kidb@test.local", "kid", "senior")
        m1, tok_m1 = mk_user("mentor1@test.local", "mentor")
        m2, tok_m2 = mk_user("mentor2@test.local", "mentor")

        # 5.1 孩子 A 建项目/站/草稿，孩子 B 完全隔离不可读
        s, proj_a = req(
            base,
            "POST",
            "/api/collections/projects/records",
            {"owner": kid_a, "title": "忘带作业项目", "current_station": 2, "status": "active"},
            token=tok_a,
        )
        assert s == 200, f"proj_a: {s} {proj_a}"
        s, st_a = req(
            base,
            "POST",
            "/api/collections/stations/records",
            {"project": proj_a["id"], "station": 2, "status": "active", "return_count": 0, "hint_level_max": 0},
            token=tok_a,
        )
        assert s == 200, f"st_a: {s} {st_a}"
        s, sub_a = req(
            base,
            "POST",
            "/api/collections/submissions/records",
            {
                "owner": kid_a,
                "station": st_a["id"],
                "version": 1,
                "template_id": "tpl-s2-junior",
                "template_version": "0.1.0",
                "content": {"my_trouble": "忘带作业"},
                "status": "draft",
            },
            token=tok_a,
        )
        assert s == 200, f"sub_a: {s} {sub_a}"

        s, _ = req(base, "GET", f"/api/collections/projects/records/{proj_a['id']}", token=tok_b)
        assert s == 404, f"Kid B should not read Kid A project: HTTP {s}"
        s, _ = req(base, "GET", f"/api/collections/users/records/{kid_a}", token=tok_b)
        assert s == 404, f"Kid B should not read Kid A user: HTTP {s}"
        print("RULE_OK [1/11]: 孩子 A/B 数据完全隔离")

        # 5.2 practice_transcript & panel_simulation 硬拦截（均返 HTTP 400）；合法 quote 放行
        s_bad, ev_bad = req(
            base,
            "POST",
            "/api/collections/evidence/records",
            {
                "owner": kid_a,
                "submission": sub_a["id"],
                "type": "practice_transcript",
                "section": "interviews",
                "text": "练习场陪练记录",
            },
            token=tok_a,
        )
        assert s_bad == 400, f"practice_transcript MUST return HTTP 400: {s_bad} {ev_bad}"
        s_bad_panel, ev_bad_panel = req(
            base,
            "POST",
            "/api/collections/evidence/records",
            {
                "owner": kid_a,
                "submission": sub_a["id"],
                "type": "panel_simulation",
                "section": "interviews",
                "text": "多消费者试卖沙盘模拟记录",
            },
            token=tok_a,
        )
        assert s_bad_panel == 400, f"panel_simulation MUST return HTTP 400: {s_bad_panel} {ev_bad_panel}"
        s, ev_ok = req(
            base,
            "POST",
            "/api/collections/evidence/records",
            {
                "owner": kid_a,
                "submission": sub_a["id"],
                "type": "quote",
                "section": "interviews",
                "item": 0,
                "text": "上周忘带了数学作业",
                "speaker": "同桌",
            },
            token=tok_a,
        )
        assert s == 200, f"valid quote failed: {s} {ev_ok}"
        print(f"RULE_OK [2/11]: practice_transcript (HTTP {s_bad}) 与 panel_simulation (HTTP {s_bad_panel}) 硬拦截，真人 quote 正常写入")

        # 5.3 共享导师队列防撞单
        s, _ = req(base, "PATCH", f"/api/collections/submissions/records/{sub_a['id']}", {"status": "submitted"}, token=tok_a)
        assert s == 200, f"kid submit failed: {s}"
        s, _ = req(base, "PATCH", f"/api/collections/submissions/records/{sub_a['id']}", {"claimed_by": m1}, token=tok_m1)
        assert s == 200, f"mentor1 claim submission failed: {s}"
        s, _ = req(base, "PATCH", f"/api/collections/submissions/records/{sub_a['id']}", {"claimed_by": m2}, token=tok_m2)
        assert s in (403, 404), f"mentor2 MUST NOT steal claimed submission: HTTP {s}"

        s, hr = req(
            base,
            "POST",
            "/api/collections/hand_raises/records",
            {"owner": kid_a, "project": proj_a["id"], "station": 2, "reason": "kid_raised", "note": "卡住了", "status": "open"},
            token=tok_a,
        )
        assert s == 200, f"hand_raise create failed: {s} {hr}"
        s, _ = req(base, "PATCH", f"/api/collections/hand_raises/records/{hr['id']}", {"status": "claimed", "claimed_by": m1}, token=tok_m1)
        assert s == 200, f"mentor1 claim hand_raise failed: {s}"
        s, _ = req(base, "PATCH", f"/api/collections/hand_raises/records/{hr['id']}", {"status": "claimed", "claimed_by": m2}, token=tok_m2)
        assert s in (403, 404), f"mentor2 MUST NOT steal claimed hand_raise: HTTP {s}"
        print("RULE_OK [3/11]: 共享导师队列 submissions & hand_raises 防撞单验证通过")

        # 5.4 content_items（含 D6 lecture / range 类型）审定门禁
        s, c_ok = req(
            base,
            "POST",
            "/api/collections/content_items/records",
            {
                "content_id": "lec-ai-hallucination",
                "content_type": "lecture",
                "version": "0.1.0",
                "status": "reviewed",
                "locale": "zh-CN",
                "stations": ["2", "3"],
                "tracks": ["junior", "senior"],
                "payload": {"id": "lec-ai-hallucination"},
                "authors": ["opus5.5"],
                "publish_gate_ok": True,
            },
            token=su_token,
        )
        assert s == 200, f"c_ok lecture: {s} {c_ok}"
        s, c_bad = req(
            base,
            "POST",
            "/api/collections/content_items/records",
            {
                "content_id": "range-ai-incomplete",
                "content_type": "range",
                "version": "0.1.0",
                "status": "draft",
                "locale": "zh-CN",
                "payload": {"id": "range-ai-incomplete"},
                "authors": ["test"],
                "publish_gate_ok": False,
            },
            token=su_token,
        )
        assert s == 200, f"c_bad range: {s} {c_bad}"

        s, k_list = req(base, "GET", "/api/collections/content_items/records", token=tok_a)
        assert s == 200 and len(k_list["items"]) == 0, f"kid saw unpublished content: {k_list}"
        s, _ = req(base, "PATCH", f"/api/collections/content_items/records/{c_ok['id']}", {"status": "published"}, token=tok_a)
        assert s in (403, 404), f"kid MUST NOT publish content: HTTP {s}"
        s, _ = req(base, "PATCH", f"/api/collections/content_items/records/{c_bad['id']}", {"status": "published"}, token=tok_m1)
        assert s in (400, 403, 404), f"mentor MUST NOT publish gate-failed content: HTTP {s}"
        s, _ = req(
            base,
            "PATCH",
            f"/api/collections/content_items/records/{c_ok['id']}",
            {"status": "published"},
            token=tok_m1,
        )
        assert s == 200, f"mentor publish lecture failed: {s}"
        s, k_list2 = req(base, "GET", "/api/collections/content_items/records", token=tok_a)
        assert s == 200 and len(k_list2["items"]) == 1, f"kid should see 1 published item: {k_list2}"
        print("RULE_OK [4/11]: content_items（含 lecture/range）孩子只读 published 与发布门槛验证通过")

        # 5.5 tutor_sessions hidden_card 隐藏且仅超级用户可写
        s, ts = req(
            base,
            "POST",
            "/api/collections/tutor_sessions/records",
            {
                "owner": kid_a,
                "project": proj_a["id"],
                "station": 2,
                "mode": "roleplay",
                "prompt_id": "prompt-roleplay",
                "prompt_version": "0.1.0",
                "role_id": "role-s2-polite-user",
                "difficulty": 1,
                "hidden_card": {"secret": "f1"},
                "messages": [],
            },
            token=su_token,
        )
        assert s == 200, f"tutor_sessions create: {s} {ts}"
        s, ts_kid = req(base, "GET", f"/api/collections/tutor_sessions/records/{ts['id']}", token=tok_a)
        assert s == 200 and "hidden_card" not in ts_kid, f"hidden_card leaked to kid: {ts_kid}"
        s, _ = req(
            base,
            "POST",
            "/api/collections/tutor_sessions/records",
            {"owner": kid_a, "project": proj_a["id"], "station": 2, "mode": "explain", "prompt_id": "p", "prompt_version": "0.1.0", "messages": []},
            token=tok_a,
        )
        assert s in (403, 404), f"kid MUST NOT write tutor_sessions: HTTP {s}"
        print("RULE_OK [5/11]: tutor_sessions 只读及 hidden_card 隐藏字段验证通过")

        # 5.6 D6 receipts：仅超级用户可写；token_hash 隐藏；孩子只能读自己的回执
        s_rc_kid, _ = req(
            base,
            "POST",
            "/api/collections/receipts/records",
            {
                "owner": kid_a,
                "evidence": ev_ok["id"],
                "token_hash": "abc123",
                "expires_at": "2026-12-20 00:00:00.000Z",
                "status": "pending",
            },
            token=tok_a,
        )
        assert s_rc_kid in (403, 404), f"kid MUST NOT write receipts: HTTP {s_rc_kid}"
        s_rc_m1, _ = req(
            base,
            "POST",
            "/api/collections/receipts/records",
            {
                "owner": kid_a,
                "evidence": ev_ok["id"],
                "token_hash": "abc123",
                "expires_at": "2026-12-20 00:00:00.000Z",
                "status": "pending",
            },
            token=tok_m1,
        )
        assert s_rc_m1 in (403, 404), f"mentor MUST NOT directly write receipts: HTTP {s_rc_m1}"
        s, rc = req(
            base,
            "POST",
            "/api/collections/receipts/records",
            {
                "owner": kid_a,
                "evidence": ev_ok["id"],
                "token_hash": "sha256_secret_hash_001",
                "expires_at": "2026-12-20 00:00:00.000Z",
                "status": "pending",
            },
            token=su_token,
        )
        assert s == 200, f"superuser create receipt failed: {s} {rc}"
        s, rc_a = req(base, "GET", f"/api/collections/receipts/records/{rc['id']}", token=tok_a)
        assert s == 200 and "token_hash" not in rc_a, f"token_hash leaked or kid A cannot read own receipt: {s} {rc_a}"
        s, _ = req(base, "GET", f"/api/collections/receipts/records/{rc['id']}", token=tok_b)
        assert s in (403, 404), f"Kid B read Kid A receipt: HTTP {s}"
        print("RULE_OK [6/11]: D6 receipts 仅超级用户可写、token_hash 隐藏、孩子隔离验证通过")

        # 5.7 D6 twins & predictions：锁定前可改，锁定后通过 API 修改必须返回 409！
        s, twin_a = req(
            base,
            "POST",
            "/api/collections/twins/records",
            {
                "owner": kid_a,
                "project": proj_a["id"],
                "persona_label": "同桌小林",
                "quotes": [{"id": "q1", "text": "上周忘带了数学作业"}],
                "facts": [{"id": "f1", "content": "上周忘带数学作业", "quote_ids": ["q1"]}],
                "unknowns": ["零花钱"],
                "practice_only": True,
            },
            token=su_token,
        )
        assert s == 200, f"create twin failed: {s} {twin_a}"
        s, pred_a = req(
            base,
            "POST",
            "/api/collections/predictions/records",
            {
                "owner": kid_a,
                "project": proj_a["id"],
                "twin": twin_a["id"],
                "station": 4,
                "items": [{"id": "p1", "type": "stuck_point", "claim": "会卡在第一步", "confidence": 0.7}],
                "locked": False,
            },
            token=tok_a,
        )
        assert s == 200, f"kid create prediction failed: {s} {pred_a}"
        # 锁定前可修改
        s, pred_locked = req(
            base,
            "PATCH",
            f"/api/collections/predictions/records/{pred_a['id']}",
            {"locked": True, "locked_at": "2026-12-14 14:00:00.000Z"},
            token=tok_a,
        )
        assert s == 200 and pred_locked["locked"] is True, f"lock prediction failed: {s} {pred_locked}"
        # 锁定后再通过 API 修改必须返回 409！
        s_409, res_409 = req(
            base,
            "PATCH",
            f"/api/collections/predictions/records/{pred_a['id']}",
            {"items": [{"id": "p1", "type": "stuck_point", "claim": "篡改后的预测", "confidence": 0.9}]},
            token=tok_a,
        )
        assert s_409 == 409, f"Locked prediction modification MUST return 409, got HTTP {s_409}: {res_409}"
        s_iso, _ = req(base, "GET", f"/api/collections/predictions/records/{pred_a['id']}", token=tok_b)
        assert s_iso in (403, 404), f"Kid B read Kid A prediction: HTTP {s_iso}"
        print(f"RULE_OK [7/11]: D6 twins & predictions 锁定后修改硬拦返回 HTTP {s_409} 验证通过")

        # 5.8 D6 builds：仅超级用户写入（保证 CSP/安全检查不可绕过），孩子隔离可读
        s_bld_kid, _ = req(
            base,
            "POST",
            "/api/collections/builds/records",
            {
                "owner": kid_a,
                "project": proj_a["id"],
                "station": 3,
                "zone": "prototype",
                "version": 1,
                "html": "<script src='https://evil.test/x.js'></script>",
            },
            token=tok_a,
        )
        assert s_bld_kid in (403, 404), f"kid MUST NOT bypass tutor to write builds directly: HTTP {s_bld_kid}"
        s, bld = req(
            base,
            "POST",
            "/api/collections/builds/records",
            {
                "owner": kid_a,
                "project": proj_a["id"],
                "station": 3,
                "zone": "prototype",
                "version": 1,
                "html": "<!doctype html><html><body>ok</body></html>",
                "practice_only": True,
            },
            token=su_token,
        )
        assert s == 200, f"superuser create build failed: {s} {bld}"
        s, bld_a = req(base, "GET", f"/api/collections/builds/records/{bld['id']}", token=tok_a)
        assert s == 200 and bld_a["id"] == bld["id"]
        s, _ = req(base, "GET", f"/api/collections/builds/records/{bld['id']}", token=tok_b)
        assert s in (403, 404), f"Kid B read Kid A build: HTTP {s}"
        print("RULE_OK [8/11]: D6 builds 仅服务端写入与跨孩子隔离验证通过")

        # 5.9 C.5 panel_runs：创建、跨孩子隔离、锁定字段 409 防篡改、校准字段正常放行
        init_personas = [{"persona_id": "p1", "display_name": "精算小王", "try_prob": 0.4, "pay_prob": 0.15}]
        init_summary = {"cohort_size": 8, "simulated_try_rate": 45, "simulated_pay_rate": 22}
        s, pr = req(
            base,
            "POST",
            "/api/collections/panel_runs/records",
            {
                "project_id": proj_a["id"],
                "station": 4,
                "track": "junior",
                "offer_summary": "帮同学防忘带数学作业的书包挂牌，打算卖 12 元",
                "ask_price": 12,
                "target_audience": "小学高年级同学",
                "kid_predicted_try_rate": 80,
                "kid_predicted_pay_rate": 60,
                "locked_at": "2026-12-14T15:00:00.000Z",
                "status": "simulated",
                "personas_json": init_personas,
                "summary_json": init_summary,
            },
            token=tok_a,
        )
        assert s == 200, f"create panel_runs failed: {s} {pr}"
        s_iso_pr, _ = req(base, "GET", f"/api/collections/panel_runs/records/{pr['id']}", token=tok_b)
        assert s_iso_pr in (403, 404), f"Kid B read Kid A panel_runs: HTTP {s_iso_pr}"

        # 逐个尝试篡改 6 个锁定字段 -> 全部必须返回 HTTP 409
        tamper_payloads = [
            ("offer_summary", {"offer_summary": "篡改后的产品方案"}),
            ("ask_price", {"ask_price": 1}),
            ("kid_predicted_try_rate", {"kid_predicted_try_rate": 40}),
            ("kid_predicted_pay_rate", {"kid_predicted_pay_rate": 20}),
            ("personas_json", {"personas_json": [{"persona_id": "p1", "display_name": "篡改分身", "try_prob": 0.99, "pay_prob": 0.99}]}),
            ("summary_json", {"summary_json": {"cohort_size": 8, "simulated_try_rate": 99, "simulated_pay_rate": 99}}),
        ]
        for field_name, payload in tamper_payloads:
            s_t, res_t = req(
                base,
                "PATCH",
                f"/api/collections/panel_runs/records/{pr['id']}",
                payload,
                token=tok_a,
            )
            assert s_t == 409, f"panel_runs tamper {field_name} MUST return 409, got {s_t}: {res_t}"

        # 无实质改动地回传相同锁定字段 + 写入实测校准字段 -> 必须放行 HTTP 200（不误报 409）
        s_cal, pr_cal = req(
            base,
            "PATCH",
            f"/api/collections/panel_runs/records/{pr['id']}",
            {
                "summary_json": {"simulated_pay_rate": 22, "simulated_try_rate": 45, "cohort_size": 8},
                "real_tested_count": 5,
                "real_try_count": 3,
                "real_pay_count": 1,
                "real_receipt_ids": [rc["id"]],
                "calibration_json": {"real_try_rate": 60, "real_pay_rate": 20, "reality_breaker_unlocked": True},
                "status": "calibrated",
            },
            token=tok_a,
        )
        assert s_cal == 200 and pr_cal["status"] == "calibrated" and pr_cal["real_tested_count"] == 5, (
            f"panel_runs calibration update failed: {s_cal} {pr_cal}"
        )
        print("RULE_OK [9/11]: C.5 panel_runs 隔离、6 字段 409 锁防篡改、键序等价不误报与实测校准放行通过")

        # 5.10 All-Hands P1：submissions -> stations 状态同步钩子（推进 submitted/returned/passed 且绝不倒退 passed）
        s_st_after_sub, st_rec_1 = req(base, "GET", f"/api/collections/stations/records/{st_a['id']}", token=tok_a)
        assert s_st_after_sub == 200 and st_rec_1["status"] == "submitted", (
            f"sub submitted should sync station to submitted, got: {st_rec_1}"
        )
        s_ret, _ = req(
            base,
            "PATCH",
            f"/api/collections/submissions/records/{sub_a['id']}",
            {"status": "returned"},
            token=tok_m1,
        )
        assert s_ret == 200
        s_st_ret, st_rec_ret = req(base, "GET", f"/api/collections/stations/records/{st_a['id']}", token=tok_a)
        assert s_st_ret == 200 and st_rec_ret["status"] == "returned", f"expected station returned, got {st_rec_ret}"

        # 新建 v2 并推进至 passed -> station 自动变为 passed
        s_v2, sub_v2 = req(
            base,
            "POST",
            "/api/collections/submissions/records",
            {
                "owner": kid_a,
                "station": st_a["id"],
                "version": 2,
                "template_id": "tpl-s2-junior",
                "template_version": "0.1.0",
                "content": {"my_trouble": "忘带作业 v2"},
                "status": "draft",
            },
            token=tok_a,
        )
        assert s_v2 == 200
        s_v2_sub, _ = req(base, "PATCH", f"/api/collections/submissions/records/{sub_v2['id']}", {"status": "submitted"}, token=tok_a)
        assert s_v2_sub == 200
        s_v2_pass, _ = req(base, "PATCH", f"/api/collections/submissions/records/{sub_v2['id']}", {"status": "passed"}, token=tok_m1)
        assert s_v2_pass == 200
        s_st_pass, st_rec_pass = req(base, "GET", f"/api/collections/stations/records/{st_a['id']}", token=tok_a)
        assert s_st_pass == 200 and st_rec_pass["status"] == "passed", f"expected station passed, got {st_rec_pass}"

        # 验证已 passed 的站不会被后续非 passed 提交倒退
        s_v3, _ = req(
            base,
            "POST",
            "/api/collections/submissions/records",
            {
                "owner": kid_a,
                "station": st_a["id"],
                "version": 3,
                "template_id": "tpl-s2-junior",
                "template_version": "0.1.0",
                "content": {"my_trouble": "额外记录"},
                "status": "returned",
            },
            token=su_token,
        )
        assert s_v3 == 200
        s_st_still_pass, st_rec_final = req(base, "GET", f"/api/collections/stations/records/{st_a['id']}", token=tok_a)
        assert s_st_still_pass == 200 and st_rec_final["status"] == "passed", (
            f"passed station MUST NOT regress, got {st_rec_final}"
        )
        print("RULE_OK [10/11]: submissions -> stations 状态同步钩子（submitted/returned/passed + passed 防回退）通过")

        # 5.11 成人出生年份（1985）自助注册、登录、建项、防自提 mentor 权限与跨用户隔离
        # 5.11.1 超界出生年份与 7 位短密码被字段级校验拦截并返回详细 data.<field>
        s_short_pw, res_short_pw = req(
            base,
            "POST",
            "/api/collections/users/records",
            {
                "email": "adult_shortpw@test.local",
                "password": "Short7!",
                "passwordConfirm": "Short7!",
                "name": "短密码测试",
                "role": "kid",
                "track": "senior",
                "birth_year": 1985,
            },
        )
        assert s_short_pw == 400 and "password" in (res_short_pw.get("data") or {}), (
            f"7-char password MUST fail with data.password: {s_short_pw} {res_short_pw}"
        )

        s_bad_yr, res_bad_yr = req(
            base,
            "POST",
            "/api/collections/users/records",
            {
                "email": "adult_badyear@test.local",
                "password": "AdultPass123!",
                "passwordConfirm": "AdultPass123!",
                "name": "越界年份测试",
                "role": "kid",
                "track": "senior",
                "birth_year": 1910,
            },
        )
        assert s_bad_yr == 400 and "birth_year" in (res_bad_yr.get("data") or {}), (
            f"birth_year=1910 MUST fail with data.birth_year: {s_bad_yr} {res_bad_yr}"
        )

        # 5.11.2 严禁自助注册自提 mentor / admin 权限
        for forbidden_role in ("mentor", "admin"):
            s_esc, res_esc = req(
                base,
                "POST",
                "/api/collections/users/records",
                {
                    "email": f"adult_escalate_{forbidden_role}@test.local",
                    "password": "AdultPass123!",
                    "passwordConfirm": "AdultPass123!",
                    "name": "越权测试",
                    "role": forbidden_role,
                    "track": "senior",
                    "birth_year": 1985,
                },
            )
            assert s_esc in (400, 403), (
                f"self-register as {forbidden_role} MUST be blocked: {s_esc} {res_esc}"
            )

        # 5.11.3 成人出生年份（1985）以标准学习者身份自助注册 -> 登录 -> 建项/建站/建草稿
        s_ad_reg, ad_user = req(
            base,
            "POST",
            "/api/collections/users/records",
            {
                "email": "adult1985@test.local",
                "password": "AdultPass123!",
                "passwordConfirm": "AdultPass123!",
                "name": "成年体验者Ken",
                "role": "kid",
                "track": "senior",
                "birth_year": 1985,
            },
        )
        assert s_ad_reg == 200 and ad_user["birth_year"] == 1985 and ad_user["role"] == "kid", (
            f"adult self-register failed: {s_ad_reg} {ad_user}"
        )

        # 重复邮箱注册返回 HTTP 400 + data.email
        s_dup, res_dup = req(
            base,
            "POST",
            "/api/collections/users/records",
            {
                "email": "adult1985@test.local",
                "password": "AdultPass123!",
                "passwordConfirm": "AdultPass123!",
                "name": "重复邮箱",
                "role": "kid",
                "track": "senior",
                "birth_year": 1985,
            },
        )
        assert s_dup == 400 and "email" in (res_dup.get("data") or {}), (
            f"duplicate email MUST fail with data.email: {s_dup} {res_dup}"
        )

        s_ad_login, ad_auth = req(
            base,
            "POST",
            "/api/collections/users/auth-with-password",
            {"identity": "adult1985@test.local", "password": "AdultPass123!"},
        )
        assert s_ad_login == 200 and ad_auth.get("token"), f"adult login failed: {s_ad_login} {ad_auth}"
        tok_ad = ad_auth["token"]
        ad_id = ad_user["id"]

        s_ad_proj, ad_proj = req(
            base,
            "POST",
            "/api/collections/projects/records",
            {"owner": ad_id, "title": "成年体验者Ken的创业项目", "current_station": 1, "status": "active"},
            token=tok_ad,
        )
        assert s_ad_proj == 200, f"adult create project failed: {s_ad_proj} {ad_proj}"
        s_ad_st, ad_st = req(
            base,
            "POST",
            "/api/collections/stations/records",
            {"project": ad_proj["id"], "station": 1, "status": "active", "return_count": 0, "hint_level_max": 0},
            token=tok_ad,
        )
        assert s_ad_st == 200, f"adult create station failed: {s_ad_st} {ad_st}"
        s_ad_sub, ad_sub = req(
            base,
            "POST",
            "/api/collections/submissions/records",
            {
                "owner": ad_id,
                "station": ad_st["id"],
                "version": 1,
                "template_id": "tpl-s1-senior",
                "template_version": "0.1.0",
                "content": {"problem": "社区咖啡店早高峰排队久"},
                "status": "draft",
            },
            token=tok_ad,
        )
        assert s_ad_sub == 200, f"adult create submission failed: {s_ad_sub} {ad_sub}"

        # 5.11.4 跨用户隔离：成人账号绝对不可读取孩子 A 的账号/项目/提交/证据，且孩子 A 不可读成人项目
        for path in (
            f"/api/collections/users/records/{kid_a}",
            f"/api/collections/projects/records/{proj_a['id']}",
            f"/api/collections/submissions/records/{sub_a['id']}",
            f"/api/collections/evidence/records/{ev_ok['id']}",
        ):
            s_iso, _ = req(base, "GET", path, token=tok_ad)
            assert s_iso in (403, 404), f"Adult user MUST NOT read Kid A resource {path}: HTTP {s_iso}"
        s_kid_iso, _ = req(base, "GET", f"/api/collections/projects/records/{ad_proj['id']}", token=tok_a)
        assert s_kid_iso in (403, 404), f"Kid A MUST NOT read Adult project: HTTP {s_kid_iso}"
        print("RULE_OK [11/12]: 成人出生年份(1985)自助注册、登录、建项、防自提 mentor 权限与跨用户隔离验证通过")

        # 5.12 D12 新增角色（adult / coach / industry_mentor / parent）与新集合读写隔离、evidence 导师豁免与对账字段验证
        adult_id, tok_adult = mk_user("adult_founder@test.local", "adult", "adult")
        coach_id, tok_coach = mk_user("coach1@test.local", "coach")
        ind_id, tok_ind = mk_user("indmentor1@test.local", "industry_mentor")
        parent_id, tok_parent = mk_user("parent1@test.local", "parent")
        assert adult_id and coach_id and ind_id and parent_id

        # 成人角色自建项目；builds 经超级用户安全写入并校验隔离读取
        s_ap, adult_proj = req(
            base,
            "POST",
            "/api/collections/projects/records",
            {"owner": adult_id, "title": "社区咖啡订座原型", "current_station": 3, "status": "active"},
            token=tok_adult,
        )
        assert s_ap == 200, f"adult project create failed: {s_ap} {adult_proj}"
        s_ab, adult_build = req(
            base,
            "POST",
            "/api/collections/builds/records",
            {
                "owner": adult_id,
                "project": adult_proj["id"],
                "station": 3,
                "zone": "prototype",
                "version": 1,
                "title": "订座单页 v1",
                "locale": "zh-CN",
                "html": "<!doctype html><html><body><h1>Demo</h1></body></html>",
                "practice_only": True,
            },
            token=su_token,
        )
        assert s_ab == 200, f"adult build create failed: {s_ab} {adult_build}"
        s_ab_read, _ = req(base, "GET", f"/api/collections/builds/records/{adult_build['id']}", token=tok_adult)
        assert s_ab_read == 200, f"adult should read own build: HTTP {s_ab_read}"
        s_ab_iso, _ = req(base, "GET", f"/api/collections/builds/records/{adult_build['id']}", token=tok_a)
        assert s_ab_iso in (403, 404), f"Kid A must not read adult build: HTTP {s_ab_iso}"

        # learning_progress 读写与隔离
        s_lp, lp_rec = req(
            base,
            "POST",
            "/api/collections/learning_progress/records",
            {
                "owner": adult_id,
                "project": adult_proj["id"],
                "track": "adult",
                "audience_mode": "adult",
                "ranges_cleared": ["range-ai-pii-leak-summary"],
                "badges": ["anti_black_box_l1"],
                "growth_level": 3,
                "retro_logs": [{"date": "2026-12-18", "done": "完成3位客户访谈"}],
            },
            token=tok_adult,
        )
        assert s_lp == 200, f"learning_progress create failed: {s_lp} {lp_rec}"
        s_lp_iso, _ = req(base, "GET", f"/api/collections/learning_progress/records/{lp_rec['id']}", token=tok_a)
        assert s_lp_iso in (403, 404), f"Kid A must not read adult learning_progress: HTTP {s_lp_iso}"

        # cohorts（导师建多币种班期 + join_code，学员可读 enrolling 班期）
        s_co, co_rec = req(
            base,
            "POST",
            "/api/collections/cohorts/records",
            {
                "code": "CAMP-2027-S1",
                "title": "2027 Spring Builder Cohort",
                "program_type": "twelve_week_cohort",
                "audience_mode": "adult",
                "locale": "en-US",
                "timezone": "Asia/Shanghai",
                "currency": "USD",
                "tuition_amount": 499,
                "join_code": "SPRING2027A",
                "join_code_max_uses": 30,
                "join_code_used_count": 1,
                "schedule_json": {"weeks": ["W1", "W2", "W3"]},
                "status": "enrolling",
            },
            token=tok_m1,
        )
        assert s_co == 200, f"cohort create failed: {s_co} {co_rec}"
        s_co_view, _ = req(base, "GET", f"/api/collections/cohorts/records/{co_rec['id']}", token=tok_adult)
        assert s_co_view == 200, f"learner should view enrolling cohort: HTTP {s_co_view}"

        # admissions（营前四步申报 + 隐私知情同意）
        s_adm, adm_rec = req(
            base,
            "POST",
            "/api/collections/admissions/records",
            {
                "applicant": adult_id,
                "cohort": co_rec["id"],
                "applicant_name": "Founder Lin",
                "contact_email": "adult_founder@test.local",
                "audience_mode": "adult",
                "locale": "en-US",
                "privacy_consent_accepted": True,
                "currency": "USD",
                "status": "submitted",
            },
            token=tok_adult,
        )
        assert s_adm == 200, f"admission create failed: {s_adm} {adm_rec}"

        # portfolio_shares（经服务端超级用户创建只读分享，token_hash 对用户隐藏，他人不可查）
        s_ps, ps_rec = req(
            base,
            "POST",
            "/api/collections/portfolio_shares/records",
            {
                "owner": adult_id,
                "project": adult_proj["id"],
                "token_hash": "hash_demo_share_001",
                "label": "Demo Read-Only Portfolio",
                "audience_mode": "adult",
                "locale": "en-US",
                "expires_at": "2027-12-31 00:00:00.000Z",
                "revoked": False,
                "view_count": 0,
            },
            token=su_token,
        )
        assert s_ps == 200, f"portfolio_share su create failed: {s_ps} {ps_rec}"
        s_ps_view, ps_view = req(base, "GET", f"/api/collections/portfolio_shares/records/{ps_rec['id']}", token=tok_adult)
        assert s_ps_view == 200 and "token_hash" not in ps_view, f"portfolio_share owner view failed or leaked token_hash: {s_ps_view} {ps_view}"
        s_ps_iso, _ = req(base, "GET", f"/api/collections/portfolio_shares/records/{ps_rec['id']}", token=tok_a)
        assert s_ps_iso in (403, 404), f"Kid A must not read adult portfolio_share: HTTP {s_ps_iso}"

        # evidence 导师豁免 PATCH + 收款对账与 4 周留存字段
        s_ex, ev_ex = req(
            base,
            "PATCH",
            f"/api/collections/evidence/records/{ev_ok['id']}",
            {
                "receipt_exempt": True,
                "receipt_exempt_reason": "受访者为不使用智能手机的老人，导师已现场核实",
                "receipt_exempt_by": m1,
                "currency": "CNY",
                "amount": 25.5,
                "payment_reconciled": True,
                "retention_week": 4,
                "retention_outcome": "repeat_purchase",
            },
            token=tok_m1,
        )
        assert s_ex == 200 and ev_ex.get("receipt_exempt") is True and ev_ex.get("retention_week") == 4, (
            f"evidence mentor exempt/retention PATCH failed: {s_ex} {ev_ex}"
        )
        print("RULE_OK [12/13]: D12 角色扩展、builds 持久化、learning_progress/cohorts/admissions/portfolio_shares 及 evidence 豁免对账全部验证通过")

        # 5.13 Route B：learner_memory 与 classroom_sessions 读写、唯一索引与跨用户隔离验证
        s_lm, lm_rec = req(
            base,
            "POST",
            "/api/collections/learner_memory/records",
            {
                "user_id": adult_id,
                "track_id": "adult",
                "mastery_json": {"U1": 0.85, "B4": 0.72},
                "misconceptions_json": [{"topic": "unit_economics", "note": "forgot compute COGS"}],
                "journal_json": [{"at": "2026-12-23T12:00:00Z", "summary": "Completed token margin lab"}],
                "preferences_json": {"locale": "en-US", "pacing": "deep"},
                "updated_at": "2026-12-23T12:00:00Z",
            },
            token=tok_adult,
        )
        assert s_lm == 200, f"learner_memory create failed: {s_lm} {lm_rec}"
        s_lm_iso, _ = req(base, "GET", f"/api/collections/learner_memory/records/{lm_rec['id']}", token=tok_a)
        assert s_lm_iso in (403, 404), f"Kid A must not read adult learner_memory: HTTP {s_lm_iso}"
        s_lm_mentor, _ = req(base, "GET", f"/api/collections/learner_memory/records/{lm_rec['id']}", token=tok_m1)
        assert s_lm_mentor == 200, f"Mentor should view learner_memory: HTTP {s_lm_mentor}"

        s_cs, cs_rec = req(
            base,
            "POST",
            "/api/collections/classroom_sessions/records",
            {
                "session_id": "cls_route_b_001",
                "user_id": adult_id,
                "topic": "Token Margin Dilemma",
                "pillar_type": "case_seminar",
                "deck_json": {"slides": [{"id": "s1", "title": "Intro"}]},
                "transcript_json": [{"speaker": "host", "text": "Commit to one option."}],
                "stance_history_json": [{"round": 1, "option": "B"}],
                "voice_enabled": False,
                "updated_at": "2026-12-23T12:05:00Z",
            },
            token=tok_adult,
        )
        assert s_cs == 200 and cs_rec.get("voice_enabled") is False, f"classroom_sessions create failed: {s_cs} {cs_rec}"
        s_cs_iso, _ = req(base, "GET", f"/api/collections/classroom_sessions/records/{cs_rec['id']}", token=tok_a)
        assert s_cs_iso in (403, 404), f"Kid A must not read adult classroom_sessions: HTTP {s_cs_iso}"
        s_cs_upd, cs_upd = req(
            base,
            "PATCH",
            f"/api/collections/classroom_sessions/records/{cs_rec['id']}",
            {"voice_enabled": True, "updated_at": "2026-12-23T12:10:00Z"},
            token=tok_adult,
        )
        assert s_cs_upd == 200 and cs_upd.get("voice_enabled") is True, f"classroom_sessions owner update failed: {s_cs_upd} {cs_upd}"
        print("RULE_OK [13/14]: Route B learner_memory & classroom_sessions 读写隔离与导师视图全部验证通过")

        # 5.14 Wave 4：uploaded_courses / course_assignments / course_enrollments / community_squads / community_posts 读写与 RBAC 验证
        s_uc_forbid, _ = req(
            base,
            "POST",
            "/api/collections/uploaded_courses/records",
            {
                "course_code": "USR-LAB-01-BAD",
                "author_id": adult_id,
                "title_zh": "越权直接发布测试",
                "pillar_type": "lab_practicum",
                "department_id": "DEPT-01",
                "license": "MIT",
                "dco_signed": True,
                "status": "published",
            },
            token=tok_adult,
        )
        assert s_uc_forbid in (400, 403, 404), f"learner MUST NOT self-publish uploaded_courses: HTTP {s_uc_forbid}"

        s_uc, uc_rec = req(
            base,
            "POST",
            "/api/collections/uploaded_courses/records",
            {
                "course_code": "USR-LAB-01-001",
                "author_id": adult_id,
                "author_name": "Founder Lin",
                "author_role": "adult",
                "title_zh": "手写反向传播梯度检查实验",
                "title_en": "Numerical Gradient Checking Lab",
                "pillar_type": "lab_practicum",
                "department_id": "DEPT-01",
                "license": "MIT",
                "dco_signed": True,
                "readiness_score": 92,
                "status": "submitted",
            },
            token=tok_adult,
        )
        assert s_uc == 200, f"uploaded_courses submit failed: {s_uc} {uc_rec}"
        s_uc_iso, _ = req(base, "GET", f"/api/collections/uploaded_courses/records/{uc_rec['id']}", token=tok_a)
        assert s_uc_iso in (403, 404), f"Kid A must not read unpublished uploaded_course: HTTP {s_uc_iso}"
        s_uc_pub, uc_pub = req(
            base,
            "PATCH",
            f"/api/collections/uploaded_courses/records/{uc_rec['id']}",
            {"status": "published", "reviewer_id": m1, "review_note": "Approved"},
            token=tok_m1,
        )
        assert s_uc_pub == 200 and uc_pub.get("status") == "published", f"mentor publish uploaded_course failed: {s_uc_pub} {uc_pub}"
        s_uc_seen, _ = req(base, "GET", f"/api/collections/uploaded_courses/records/{uc_rec['id']}", token=tok_a)
        assert s_uc_seen == 200, f"Kid A should view published uploaded_course: HTTP {s_uc_seen}"

        # course_assignments: 学生禁止自建指派，导师指派后学生可更新本人进度，他人隔离
        s_asg_forbid, _ = req(
            base,
            "POST",
            "/api/collections/course_assignments/records",
            {
                "assignment_id": "asg_bad_01",
                "mentor_id": adult_id,
                "student_id": kid_a,
                "course_id": "REQ-01-001",
                "status": "assigned",
            },
            token=tok_adult,
        )
        assert s_asg_forbid in (400, 403, 404), f"learner MUST NOT create course_assignments: HTTP {s_asg_forbid}"
        s_asg, asg_rec = req(
            base,
            "POST",
            "/api/collections/course_assignments/records",
            {
                "assignment_id": "asg_ok_01",
                "mentor_id": m1,
                "student_id": adult_id,
                "course_id": "LAB-01-001",
                "pillar_type": "lab_practicum",
                "status": "assigned",
                "progress_pct": 0,
            },
            token=tok_m1,
        )
        assert s_asg == 200, f"mentor create course_assignment failed: {s_asg} {asg_rec}"
        s_asg_iso, _ = req(base, "GET", f"/api/collections/course_assignments/records/{asg_rec['id']}", token=tok_a)
        assert s_asg_iso in (403, 404), f"Kid A must not read adult assignment: HTTP {s_asg_iso}"
        s_asg_upd, asg_upd = req(
            base,
            "PATCH",
            f"/api/collections/course_assignments/records/{asg_rec['id']}",
            {"status": "in_progress", "progress_pct": 60, "student_note": "Completed lab step 2"},
            token=tok_adult,
        )
        assert s_asg_upd == 200 and asg_upd.get("progress_pct") == 60, f"student update own assignment failed: {s_asg_upd} {asg_upd}"

        # course_enrollments: 学生自主选课、跨用户隔离、本人可退选
        s_enr, enr_rec = req(
            base,
            "POST",
            "/api/collections/course_enrollments/records",
            {
                "enrollment_id": "enr_ok_01",
                "user_id": adult_id,
                "course_id": "KNW-02-001",
                "pillar_type": "knowledge_frontier",
                "status": "enrolled",
                "progress_pct": 0,
            },
            token=tok_adult,
        )
        assert s_enr == 200, f"student self-enroll failed: {s_enr} {enr_rec}"
        s_enr_iso, _ = req(base, "GET", f"/api/collections/course_enrollments/records/{enr_rec['id']}", token=tok_a)
        assert s_enr_iso in (403, 404), f"Kid A must not read adult enrollment: HTTP {s_enr_iso}"
        s_enr_del, _ = req(base, "DELETE", f"/api/collections/course_enrollments/records/{enr_rec['id']}", token=tok_adult)
        assert s_enr_del == 204, f"student drop enrollment failed: HTTP {s_enr_del}"

        # community_squads & community_posts: 建营可读、学生不得自标 mentor_verified、导师可核验
        s_sq, sq_rec = req(
            base,
            "POST",
            "/api/collections/community_squads/records",
            {
                "squad_id": "sq_pb_01",
                "title_zh": "Transformer 推导 7 天营",
                "title_en": "7-Day Transformer Derivation Squad",
                "pillar_type": "knowledge_frontier",
                "department_id": "DEPT-02",
                "duration_days": 7,
                "creator_id": adult_id,
                "status": "active",
            },
            token=tok_adult,
        )
        assert s_sq == 200, f"community_squad create failed: {s_sq} {sq_rec}"
        s_sq_view, _ = req(base, "GET", f"/api/collections/community_squads/records/{sq_rec['id']}", token=tok_a)
        assert s_sq_view == 200, f"authenticated learner should view squad: HTTP {s_sq_view}"

        s_cp_bad, _ = req(
            base,
            "POST",
            "/api/collections/community_posts/records",
            {
                "post_id": "cp_bad_01",
                "post_type": "qa_help",
                "author_id": adult_id,
                "title_zh": "自标核验测试",
                "body_md": "test",
                "mentor_verified": True,
            },
            token=tok_adult,
        )
        assert s_cp_bad in (400, 403, 404), f"learner MUST NOT self-set mentor_verified: HTTP {s_cp_bad}"
        s_cp, cp_rec = req(
            base,
            "POST",
            "/api/collections/community_posts/records",
            {
                "post_id": "cp_ok_01",
                "post_type": "extra_chapter_pr",
                "author_id": adult_id,
                "pillar_type": "lab_practicum",
                "title_zh": "GQA 显存实验补充章节",
                "body_md": "Derived KV cache footprint with reproducible Python script.",
                "license": "CC-BY-4.0",
                "dco_signed": True,
            },
            token=tok_adult,
        )
        assert s_cp == 200, f"community_posts create failed: {s_cp} {cp_rec}"
        s_cp_ver, cp_ver = req(
            base,
            "PATCH",
            f"/api/collections/community_posts/records/{cp_rec['id']}",
            {"mentor_verified": True},
            token=tok_m1,
        )
        assert s_cp_ver == 200 and cp_ver.get("mentor_verified") is True, f"mentor verify post failed: {s_cp_ver} {cp_ver}"
        print("RULE_OK [14/14]: Wave 4 uploaded_courses/course_assignments/course_enrollments/community_squads/community_posts 权限与隔离验证通过")

        print("ALL POCKETBASE IMPORT & RUNTIME RULE CHECKS PASSED")
    finally:
        if proc:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()
        if "pb_log" in locals() and pb_log:
            pb_log.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"CLEANUP_OK: removed {tmp_dir} (exists={os.path.exists(tmp_dir)})")


if __name__ == "__main__":
    main()
