#!/usr/bin/env python3
"""将 contracts/pb_schema.json 导入临时 PocketBase 0.40.6 实例并实测关键访问规则。

用法：
    PB_BIN=/Users/ken/.cache/yw-pb/0.40.6/pocketbase python3 contracts/tools/verify_pb_schema.py
"""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "pb_schema.json"
DEFAULT_PB_BINS = [
    os.environ.get("PB_BIN", ""),
    shutil.which("pocketbase") or "",
    str(Path.home() / ".cache/yw-pb/0.40.6/pocketbase"),
]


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
        with urllib.request.urlopen(r, timeout=10) as resp:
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

        # 2. 启动临时 PocketBase
        proc = subprocess.Popen(
            [pb_bin, "serve", f"--http=127.0.0.1:{port}", f"--dir={tmp_dir}/pb_data"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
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

        # 核验所有集合均已创建
        st, cols = req(base, "GET", "/api/collections?perPage=50", token=su_token)
        assert st == 200
        col_names = {c["name"] for c in cols["items"]}
        expected = {c["name"] for c in collections}
        missing = expected - col_names
        assert not missing, f"Missing collections: {missing}"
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
        print("RULE_OK [1/5]: 孩子 A/B 数据完全隔离")

        # 5.2 practice_transcript 硬拦截；合法 quote 放行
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
        assert s_bad in (400, 403), f"practice_transcript MUST be blocked: {s_bad} {ev_bad}"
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
        print(f"RULE_OK [2/5]: practice_transcript 硬拦截（HTTP {s_bad}），真人 quote 正常写入")

        # 5.3 共享导师队列防撞单（submissions + hand_raises）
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
        print("RULE_OK [3/5]: 共享导师队列 submissions & hand_raises 防撞单验证通过")

        # 5.4 内容集合：孩子只读 published，不可改状态；导师受 publish_gate_ok 约束
        s, c_ok = req(
            base,
            "POST",
            "/api/collections/content_items/records",
            {
                "content_id": "card-s2-mom-test",
                "content_type": "card",
                "version": "0.1.0",
                "status": "reviewed",
                "locale": "zh-CN",
                "stations": ["2", "4"],
                "tracks": ["junior", "senior"],
                "payload": {"id": "card-s2-mom-test"},
                "authors": ["opus5.5"],
                "publish_gate_ok": True,
            },
            token=su_token,
        )
        assert s == 200, f"c_ok: {s} {c_ok}"
        s, c_bad = req(
            base,
            "POST",
            "/api/collections/content_items/records",
            {
                "content_id": "card-s2-incomplete",
                "content_type": "card",
                "version": "0.1.0",
                "status": "draft",
                "locale": "zh-CN",
                "payload": {"id": "card-s2-incomplete"},
                "authors": ["test"],
                "publish_gate_ok": False,
            },
            token=su_token,
        )
        assert s == 200

        s, k_list = req(base, "GET", "/api/collections/content_items/records", token=tok_a)
        assert s == 200 and len(k_list["items"]) == 0, f"kid saw unpublished content: {k_list}"
        s, _ = req(base, "PATCH", f"/api/collections/content_items/records/{c_ok['id']}", {"status": "published"}, token=tok_a)
        assert s in (403, 404), f"kid MUST NOT publish content: HTTP {s}"
        s, _ = req(base, "PATCH", f"/api/collections/content_items/records/{c_bad['id']}", {"status": "published"}, token=tok_m1)
        assert s in (403, 404), f"mentor MUST NOT publish gate-failed content: HTTP {s}"
        s, _ = req(
            base,
            "PATCH",
            f"/api/collections/content_items/records/{c_ok['id']}",
            {"status": "published", "reviewed_by": [m1]},
            token=tok_m1,
        )
        assert s == 200, f"mentor publish failed: {s}"
        s, k_list2 = req(base, "GET", "/api/collections/content_items/records", token=tok_a)
        assert s == 200 and len(k_list2["items"]) == 1, f"kid should see 1 published item: {k_list2}"
        print("RULE_OK [4/5]: content_items 孩子只读 published、仅导师/管理员审定与发布门槛验证通过")

        # 5.5 tutor_sessions hidden_card 对非超级用户隐藏，且仅超级用户可写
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
        print("RULE_OK [5/5]: tutor_sessions 只读及 hidden_card 隐藏字段验证通过")

        print("ALL POCKETBASE IMPORT & RUNTIME RULE CHECKS PASSED")
    finally:
        if proc:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"CLEANUP_OK: removed {tmp_dir} (exists={os.path.exists(tmp_dir)})")


if __name__ == "__main__":
    main()
