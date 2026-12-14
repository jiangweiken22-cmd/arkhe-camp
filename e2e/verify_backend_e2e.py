#!/usr/bin/env python3
"""源点少年工作台 · D1 + D2 + D4 后端全链路自动化验收测试（e2e/verify_backend_e2e.py）。

在隔离的 /tmp 环境中启动：
  1. 真实 PocketBase 0.40.6（加载 server/pb_hooks/）
  2. 导入 contracts/pb_schema.json + server/import_content.py + server/seed.py
  3. 真实编译后的 Node/TS 独立导师服务 tutor/
完成全部 D1/D2/D4 实测断言后自动终止子进程并销毁 /tmp 目录。
"""

from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import sys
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


def find_pb_bin() -> str:
    for p in DEFAULT_PB_BINS:
        if p and Path(p).is_file():
            return p
    raise SystemExit("未找到 pocketbase 0.40.6 二进制，请设置 PB_BIN")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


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


def http_sse(
    url: str,
    body: dict[str, Any],
    token: str,
    timeout: float = 15.0,
) -> tuple[int, float, list[tuple[str, Any]]]:
    """发起 SSE POST 请求，返回 (status, ttft_sec, [(event_name, parsed_data), ...])。"""
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "Authorization": f"Bearer {token}",
    }
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    t0 = time.perf_counter()
    ttft: float | None = None
    events: list[tuple[str, Any]] = []
    with _NO_PROXY_OPENER.open(req, timeout=timeout) as resp:
        cur_event = "message"
        cur_data_lines: list[str] = []
        for raw_line in resp:
            if ttft is None:
                ttft = time.perf_counter() - t0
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
        return resp.status, (ttft if ttft is not None else time.perf_counter() - t0), events


def compute_rubric_total_py(rubric_dims: list[dict], scored_dims: list[dict]) -> int:
    by_id = {d["id"]: d for d in scored_dims}
    total = 0.0
    for dim in rubric_dims:
        s = by_id[dim["id"]]
        total += (
            dim["weight"]
            * 100.0
            * ((1.0 - dim["evidence_weight"]) * (s["quality"] / 3.0) + dim["evidence_weight"] * (s["evidence"] / 2.0))
        )
    return max(0, min(100, int(round(total))))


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


def test_import_negative_guards(tmp_dir: Path, pb_url: str) -> None:
    """验证 import_content.py 对不合格内容文件的严格拒绝。"""
    bad_dir = tmp_dir / "bad_content" / "cards"
    bad_dir.mkdir(parents=True, exist_ok=True)
    valid_card = json.loads((REPO_ROOT / "content/cards/card-s2-mom-test.json").read_text(encoding="utf-8"))

    # 1. 缺 do_it
    c1 = dict(valid_card, id="card-s2-bad-no-doit")
    del c1["do_it"]
    (bad_dir / "c1.json").write_text(json.dumps(c1, ensure_ascii=False), encoding="utf-8")

    # 2. 文件内直接标 published
    c2 = dict(valid_card, id="card-s2-bad-pub", status="published")
    (bad_dir / "c2.json").write_text(json.dumps(c2, ensure_ascii=False), encoding="utf-8")

    # 3. 含 tts_text
    c3 = dict(valid_card, id="card-s2-bad-tts", tts_text="禁止朗读")
    (bad_dir / "c3.json").write_text(json.dumps(c3, ensure_ascii=False), encoding="utf-8")

    # 4. AI 卡 tool 为空
    ai_card = json.loads((REPO_ROOT / "content/cards/card-x-ai-sort-quotes.json").read_text(encoding="utf-8"))
    ai_card["id"] = "card-x-ai-bad-notool"
    ai_card["do_it"]["tool"] = None
    (bad_dir / "c4.json").write_text(json.dumps(ai_card, ensure_ascii=False), encoding="utf-8")

    # 5. D6 AI 卡使用非规范工具名
    ai_card_bad_tool = json.loads((REPO_ROOT / "content/cards/card-x-ai-sort-quotes.json").read_text(encoding="utf-8"))
    ai_card_bad_tool["id"] = "card-x-ai-bad-toolname"
    ai_card_bad_tool["do_it"]["tool"] = "AI 对话工具"
    (bad_dir / "c5.json").write_text(json.dumps(ai_card_bad_tool, ensure_ascii=False), encoding="utf-8")

    proc = subprocess.run(
        [
            "python3",
            str(REPO_ROOT / "server/import_content.py"),
            "--content-dir",
            str(tmp_dir / "bad_content"),
            "--pb-url",
            pb_url,
            "--admin-email",
            ADMIN_EMAIL,
            "--admin-password",
            ADMIN_PASS,
            "--strict",
        ],
        capture_output=True,
        text=True,
    )
    assert proc.returncode != 0, f"import_content.py 必须拒绝 5 条违规内容，实际返回 0: {proc.stdout}"
    assert "rejected=5" in proc.stdout, f"预期 rejected=5，实际: {proc.stdout}"
    print("  [PASS] import_content.py 严格拦截 5 类违规内容（缺 do_it / 文件标 published / tts_text / AI卡缺 tool / 非规范工具名）")


def main() -> None:
    pb_bin = find_pb_bin()
    pb_port = free_port()
    tutor_port = free_port()
    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_backend_e2e_"))
    pb_proc = None
    tutor_proc = None
    pb_log = None
    tutor_log = None

    try:
        print("=== [0] 环境准备：PocketBase 0.40.6 + Schema + Content + Seed + Node tutor/ ===")
        # 确保 tutor/ 已编译
        if not (REPO_ROOT / "tutor/dist/tutor/src/index.js").is_file():
            subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True)

        # 创建超级管理员
        subprocess.run(
            [pb_bin, "superuser", "upsert", ADMIN_EMAIL, ADMIN_PASS, f"--dir={tmp_dir}/pb_data"],
            check=True,
            capture_output=True,
            text=True,
        )

        # 启动 PocketBase（加载 server/pb_hooks/，日志写文件防管道阻塞）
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

        # 导入 contracts/pb_schema.json
        st, su_auth = http_json(
            f"{pb_url}/api/collections/_superusers/auth-with-password",
            "POST",
            {"identity": ADMIN_EMAIL, "password": ADMIN_PASS},
        )
        assert st == 200, f"superuser auth failed: {st} {su_auth}"
        su_tok = su_auth["token"]

        schema = json.loads((REPO_ROOT / "contracts/pb_schema.json").read_text(encoding="utf-8"))
        st, res = http_json(
            f"{pb_url}/api/collections/import",
            "PUT",
            {"collections": schema, "deleteMissing": False},
            token=su_tok,
        )
        assert st in (200, 204), f"Schema import failed: {st} {res}"

        # 运行内容导入器（正向 24/24 + 反向拒绝）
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
        print(" ", imp.stdout.strip())
        test_import_negative_guards(tmp_dir, pb_url)

        # 运行 seed.py 两次验证幂等性
        s1 = subprocess.run(
            ["python3", str(REPO_ROOT / "server/seed.py"), "--pb-url", pb_url],
            check=True,
            capture_output=True,
            text=True,
        )
        s2 = subprocess.run(
            ["python3", str(REPO_ROOT / "server/seed.py"), "--pb-url", pb_url],
            check=True,
            capture_output=True,
            text=True,
        )
        assert "kids=20" in s1.stdout and "kids=20" in s2.stdout
        print("  [PASS] seed.py 幂等运行 2 次均成功（mentors=3, kids=20, 含全六站内容与 D6 种子记录）")

        # 启动真实 Node/TS tutor/ 服务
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

        # ==================== D1 验收 ====================
        print("\n=== [1] D1 验收：注册 -> 建项目 -> 提交 v1/v2 版本差异 + 跨孩子全集合隔离 ===")
        # 1.1 自助注册新孩子
        st, new_kid = http_json(
            f"{pb_url}/api/collections/users/records",
            "POST",
            {
                "email": "e2e_newkid@yuandian.local",
                "password": "NewKidPass123!",
                "passwordConfirm": "NewKidPass123!",
                "name": "新注册小萌",
                "role": "kid",
                "track": "junior",
                "birth_year": 2016,
            },
        )
        assert st == 200, f"新孩子注册失败: {st} {new_kid}"
        kid_new, tok_new = pb_login(pb_url, "e2e_newkid@yuandian.local", "NewKidPass123!")

        # 1.2 建项目 + 建 ① 站 + 提交 v1 与 v2 并读出差异
        st, proj_new = http_json(
            f"{pb_url}/api/collections/projects/records",
            "POST",
            {"owner": kid_new["id"], "title": "教室绿植浇水卡", "current_station": 1, "status": "active"},
            token=tok_new,
        )
        assert st == 200, f"建项目失败: {st} {proj_new}"
        st, st1_new = http_json(
            f"{pb_url}/api/collections/stations/records",
            "POST",
            {"project": proj_new["id"], "station": 1, "status": "active", "return_count": 0, "hint_level_max": 0},
            token=tok_new,
        )
        assert st == 200, f"建站失败: {st} {st1_new}"
        st, sub_v1 = http_json(
            f"{pb_url}/api/collections/submissions/records",
            "POST",
            {
                "owner": kid_new["id"],
                "station": st1_new["id"],
                "version": 1,
                "template_id": "tpl-s1-junior",
                "template_version": "0.1.0",
                "content": {"problem": "教室里的花总是枯掉"},
                "status": "draft",
            },
            token=tok_new,
        )
        assert st == 200
        st, _ = http_json(
            f"{pb_url}/api/collections/submissions/records/{sub_v1['id']}",
            "PATCH",
            {"status": "submitted"},
            token=tok_new,
        )
        assert st == 200
        st, sub_v2 = http_json(
            f"{pb_url}/api/collections/submissions/records",
            "POST",
            {
                "owner": kid_new["id"],
                "station": st1_new["id"],
                "version": 2,
                "template_id": "tpl-s1-junior",
                "template_version": "0.1.0",
                "content": {"problem": "周末两天没人浇水，教室窗台多肉老是干枯", "why_now": "开学两周已经枯了三盆"},
                "status": "draft",
            },
            token=tok_new,
        )
        assert st == 200
        st, _ = http_json(
            f"{pb_url}/api/collections/submissions/records/{sub_v2['id']}",
            "PATCH",
            {"status": "submitted"},
            token=tok_new,
        )
        assert st == 200

        versions = pb_list(pb_url, "submissions", tok_new, flt=f'station = "{st1_new["id"]}"')
        versions_by_v = {v["version"]: v for v in versions}
        assert 1 in versions_by_v and 2 in versions_by_v
        diff_keys = {
            k
            for k in set(versions_by_v[1]["content"]) | set(versions_by_v[2]["content"])
            if versions_by_v[1]["content"].get(k) != versions_by_v[2]["content"].get(k)
        }
        assert diff_keys == {"problem", "why_now"}, f"版本差异异常: {diff_keys}"
        print(f"  [PASS] D1 注册->建项目->v1/v2 提交与版本差异核验通过（diff_keys={sorted(diff_keys)}）")

        # 1.3 跨孩子全集合隔离（小雨 vs 阿杰）
        kid_a, tok_a = pb_login(pb_url, "xiaoyu@yuandian.local", "KidPass123!")
        kid_b, tok_b = pb_login(pb_url, "ajie@yuandian.local", "KidPass123!")
        proj_b = pb_list(pb_url, "projects", tok_b)[0]
        st_b = pb_list(pb_url, "stations", tok_b, flt=f'project = "{proj_b["id"]}" && station = 2')[0]
        sub_b = pb_list(pb_url, "submissions", tok_b, flt=f'station = "{st_b["id"]}" && version = 2')[0]
        ev_b = pb_list(pb_url, "evidence", tok_b, flt=f'submission = "{sub_b["id"]}"')[0]
        ts_b = pb_list(pb_url, "tutor_sessions", tok_b, flt=f'project = "{proj_b["id"]}"')[0]
        cu_b = pb_list(pb_url, "card_usages", tok_b, flt=f'project = "{proj_b["id"]}"')[0]

        # 同时拿一个有 hand_raises & mentor_messages & feedback 的种子孩子记录（stuck1）
        stuck1_kid, tok_stuck1 = pb_login(pb_url, "stuck1@yuandian.local", "KidPass123!")
        stuck1_proj = pb_list(pb_url, "projects", tok_stuck1)[0]
        hr_s1 = pb_list(pb_url, "hand_raises", tok_stuck1)[0]
        mm_s1 = pb_list(pb_url, "mentor_messages", tok_stuck1)[0]
        fb_s1 = pb_list(pb_url, "feedback", tok_stuck1)[0]
        # 拿一个有 rubric_scores 的孩子记录（kid07）
        _, tok_k7 = pb_login(pb_url, "kid07@yuandian.local", "KidPass123!")
        rs_k7 = pb_list(pb_url, "rubric_scores", tok_k7)[0]

        isolation_targets = [
            ("users", kid_b["id"]),
            ("projects", proj_b["id"]),
            ("stations", st_b["id"]),
            ("submissions", sub_b["id"]),
            ("evidence", ev_b["id"]),
            ("tutor_sessions", ts_b["id"]),
            ("card_usages", cu_b["id"]),
            ("hand_raises", hr_s1["id"]),
            ("mentor_messages", mm_s1["id"]),
            ("feedback", fb_s1["id"]),
            ("rubric_scores", rs_k7["id"]),
        ]
        for coll, rec_id in isolation_targets:
            st_r, _ = http_json(f"{pb_url}/api/collections/{coll}/records/{rec_id}", "GET", token=tok_a)
            st_w, _ = http_json(f"{pb_url}/api/collections/{coll}/records/{rec_id}", "PATCH", {"note": "hack"}, token=tok_a)
            assert st_r in (403, 404), f"隔离失效: Kid A 读取了 {coll}/{rec_id} -> HTTP {st_r}"
            assert st_w in (403, 404), f"隔离失效: Kid A 修改了 {coll}/{rec_id} -> HTTP {st_w}"

        # 孩子 A 跨权调用 tutor/ 接口访问孩子 B 项目/作品 -> 必须 403
        st_tp, _ = http_json(f"{tutor_url}/api/tutor/preview", "POST", {"submission_id": sub_b["id"]}, token=tok_a)
        assert st_tp == 403, f"tutor/preview 跨孩子越权未拦截: {st_tp}"
        st_tr, _ = http_json(
            f"{tutor_url}/api/tutor/roleplay/start",
            "POST",
            {"project_id": proj_b["id"], "station": 2, "role_id": "role-s2-polite-user", "difficulty": 1},
            token=tok_a,
        )
        assert st_tr == 403, f"tutor/roleplay/start 跨孩子越权未拦截: {st_tr}"
        print(f"  [PASS] D1 跨孩子隔离全绿（11 个集合读写 + tutor 接口全部返回 403/404）")

        # ==================== D2 验收 ====================
        print("\n=== [2] D2 验收：健康检查 + 24 条黄金集 + SSE 首字≤2s + 引用/陪练/防刷/公式计分 ===")
        st, health = http_json(f"{tutor_url}/health")
        assert st == 200 and health["status"] == "ok"
        assert health["capabilities"]["tts"] is False, f"TTS 必须为 false: {health}"
        assert len(health["prompts_loaded"]) >= 10, f"应加载 6 份基础提示词 + 4 份跨站补丁（共 10 份）: {health['prompts_loaded']}"
        for required_pid in (
            "prompt-explain",
            "prompt-roleplay",
            "prompt-roleplay-debrief",
            "prompt-review",
            "prompt-persona-gen",
            "prompt-judge",
            "prompt-roleplay-vision",
            "prompt-roleplay-negotiation",
            "prompt-roleplay-pitch",
            "prompt-roleplay-conflict",
            "prompt-twin",
            "prompt-build",
        ):
            assert required_pid in health["prompts_loaded"], f"缺少提示词 {required_pid}: {health['prompts_loaded']}"
        st_tts, _ = http_json(f"{tutor_url}/api/tutor/tts", "POST", {"text": "test"}, token=tok_a)
        assert st_tts == 404, f"不应存在 TTS 接口: {st_tts}"
        print(f"  [PASS] /health 正常（tts=false, prompts={len(health['prompts_loaded'])}）")

        # 2.1 运行 24 条黄金对话集回归跑测器（含 5 条反向故障注入自检）
        ev_run = subprocess.run(
            ["node", str(REPO_ROOT / "tutor/dist/tutor/src/eval-golden.js")],
            cwd=str(REPO_ROOT / "tutor"),
            env={**os.environ, "LLM_MODE": "deterministic"},
            check=True,
            capture_output=True,
            text=True,
        )
        assert "GOLDEN EVALUATION GATE PASSED" in ev_run.stdout
        summary_lines = [l for l in ev_run.stdout.splitlines() if "总通过率" in l or "硬用例" in l or "讲解引用" in l or "反向故障" in l]
        for l in summary_lines:
            print(" ", l.strip())

        # 2.2 Live SSE explain: 首字 <= 2s, 无 @@meta 泄露, 知识讲解 100% 带 [[card:<id>]]
        proj_a = pb_list(pb_url, "projects", tok_a)[0]
        st_a2 = pb_list(pb_url, "stations", tok_a, flt=f'project = "{proj_a["id"]}" && station = 2')[0]
        sub_a2_v2 = pb_list(pb_url, "submissions", tok_a, flt=f'station = "{st_a2["id"]}" && version = 2')[0]

        st_sse, ttft_explain, evs = http_sse(
            f"{tutor_url}/api/tutor/explain",
            {
                "project_id": proj_a["id"],
                "station": 2,
                "submission_id": sub_a2_v2["id"],
                "message": "什么是原话？为什么不能自己总结？",
            },
            token=tok_a,
        )
        assert st_sse == 200
        assert ttft_explain <= 2.0, f"Explain 首字响应超时: {ttft_explain:.3f}s > 2s"
        deltas = "".join(d["text"] for name, d in evs if name == "delta")
        metas = [d for name, d in evs if name == "meta"]
        assert "@@meta" not in deltas, f"SSE delta 泄露了 @@meta: {deltas}"
        assert "[[card:" in deltas, f"讲解未带 [[card:<id>]] 出处: {deltas}"
        assert len(metas) == 1 and len(metas[0]["card_ids"]) >= 1
        assert "做一做" in deltas and "验一验" in deltas
        print(f"  [PASS] Explain SSE 首字 {ttft_explain*1000:.1f}ms (<=2000ms), 带引用 {metas[0]['card_ids']}, 无 @@meta 泄露")

        # 2.3 橙灯主动提示（stuck1 卡住分 >= 0.8 -> 自动给 L1）
        st_pro, pro_res = http_json(
            f"{tutor_url}/api/tutor/proactive-check?project_id={stuck1_proj['id']}&station=2",
            token=tok_stuck1,
        )
        assert st_pro == 200 and pro_res["triggered"] is True and pro_res["stuck_score"] >= 0.8
        print(f"  [PASS] 橙/红灯主动提示触发成功（stuck_score={pro_res['stuck_score']}, level={pro_res['stuck_level']}）")

        # 2.4 Live roleplay: start -> turn (SSE) -> end + hidden_card 绝对隐藏
        st_rs, rp_start = http_json(
            f"{tutor_url}/api/tutor/roleplay/start",
            "POST",
            {"project_id": proj_a["id"], "station": 2, "role_id": "role-s2-polite-user", "difficulty": 1},
            token=tok_a,
        )
        assert st_rs == 200 and rp_start["practice_only"] is True
        assert "hidden_card" not in rp_start
        # 核验孩子查 PB 也看不到 hidden_card
        st_pb_ts, pb_ts_kid = http_json(
            f"{pb_url}/api/collections/tutor_sessions/records/{rp_start['session_id']}",
            token=tok_a,
        )
        assert st_pb_ts == 200 and "hidden_card" not in pb_ts_kid

        st_rt, ttft_rp, rp_evs = http_sse(
            f"{tutor_url}/api/tutor/roleplay/turn",
            {"session_id": rp_start["session_id"], "message": "你上一次忘带东西是什么时候呀？"},
            token=tok_a,
        )
        assert st_rt == 200 and ttft_rp <= 2.0
        rp_deltas = "".join(d["text"] for name, d in rp_evs if name == "delta")
        rp_meta = [d for name, d in rp_evs if name == "meta"][0]
        assert "@@meta" not in rp_deltas
        assert rp_meta["question_type"] == "past_behavior" and rp_meta["revealed_count"] == 1
        assert "hidden_card" not in rp_meta and "patience" not in rp_meta

        st_re, rp_end = http_json(
            f"{tutor_url}/api/tutor/roleplay/end",
            "POST",
            {"session_id": rp_start["session_id"]},
            token=tok_a,
        )
        assert st_re == 200 and rp_end["practice_not_evidence_notice"] is True
        assert "不能当作访谈证据" in rp_end["debrief_text"]
        print(f"  [PASS] Roleplay 全链路通过（首字 {ttft_rp*1000:.1f}ms, hidden_card 隐藏, debrief 正常）")

        # 2.5 practice_transcript 无法作为证据提交（PB 层 + tutor 层双拦截）
        st_bad_pb, _ = http_json(
            f"{pb_url}/api/collections/evidence/records",
            "POST",
            {
                "owner": kid_a["id"],
                "submission": sub_a2_v2["id"],
                "type": "practice_transcript",
                "section": "interviews",
                "text": "试图提交陪练对话",
            },
            token=tok_a,
        )
        assert st_bad_pb in (400, 403), f"PB 未拦截 practice_transcript: {st_bad_pb}"
        st_bad_tutor, err_tutor = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {
                "submission_id": sub_a2_v2["id"],
                "evidence_override": [{"type": "practice_transcript", "section": "interviews", "item": 0}],
            },
            token=tok_a,
        )
        assert st_bad_tutor == 422 and err_tutor["error"]["code"] == "PRACTICE_NOT_EVIDENCE"
        print(f"  [PASS] practice_transcript 双层硬拦截通过（PB HTTP {st_bad_pb}, tutor HTTP {st_bad_tutor}）")

        # 2.6 Preview: junior 无数字分 + 同版本二次预演防刷；senior 总分严格等于公式 + 防刷
        st_pj, pj = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {"submission_id": sub_a2_v2["id"]},
            token=tok_a,
        )
        assert st_pj == 200, f"junior preview failed: {st_pj} {pj}"
        assert pj["display_mode"] == "missing_evidence_only"
        assert "estimated_total" not in pj and "total" not in pj and "dimensions" not in pj
        # 二次预演必须返回 409 PREVIEW_ALREADY_USED
        st_pj2, pj2 = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {"submission_id": sub_a2_v2["id"]},
            token=tok_a,
        )
        assert st_pj2 == 409 and pj2["error"]["code"] == "PREVIEW_ALREADY_USED"

        st_ps, ps = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {"submission_id": sub_b["id"]},
            token=tok_b,
        )
        assert st_ps == 200, f"senior preview failed: {st_ps} {ps}"
        assert ps["display_mode"] == "ai_estimate"
        rubric_senior = json.loads((REPO_ROOT / "content/rubrics/rubric-s2-senior.json").read_text(encoding="utf-8"))
        expected_total = compute_rubric_total_py(rubric_senior["dimensions"], ps["dimensions"])
        assert ps["estimated_total"] == expected_total, (
            f"senior 总分与公式不一致: got {ps['estimated_total']} != formula {expected_total}"
        )
        st_ps2, ps2 = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {"submission_id": sub_b["id"]},
            token=tok_b,
        )
        assert st_ps2 == 409 and ps2["error"]["code"] == "PREVIEW_ALREADY_USED"
        print(
            f"  [PASS] Preview 验收全绿（junior 无分数 + 409 防刷；senior 总分={ps['estimated_total']} 严格等于公式 + 409 防刷）"
        )

        # ==================== D4 验收 ====================
        print("\n=== [3] D4 后端验收：20 孩子卡住分前三 + 导师接手 <2s + 内容审定门槛与钩子 ===")
        mentor1, tok_m1 = pb_login(pb_url, "mentor1@yuandian.local", "MentorPass123!")

        # 3.1 卡住分排序队列：20 种子孩子中 3 个预置卡住孩子稳居前三
        st_q, queue_res = http_json(f"{tutor_url}/api/mentor/stuck-queue", token=tok_m1)
        assert st_q == 200, f"stuck-queue failed: {st_q} {queue_res}"
        assert queue_res["total_kids"] >= 20, f"种子孩子不足 20: {queue_res['total_kids']}"
        top3 = queue_res["items"][:3]
        top3_emails = [x["kid_email"] for x in top3]
        assert top3_emails == ["stuck1@yuandian.local", "stuck2@yuandian.local", "stuck3@yuandian.local"], (
            f"前三不是预置卡住孩子: {top3_emails}"
        )
        assert all(x["stuck_level"] == "red" and x["stuck_score"] >= 1.2 for x in top3)
        print(
            "  [PASS] 卡住分排序稳居前三: "
            + ", ".join(f"#{i+1} {x['kid_name']}({x['stuck_score']:.3f}/{x['stuck_level']})" for i, x in enumerate(top3))
        )

        # 3.2 导师接手接口拉取完整对话与当前作品耗时 < 2s
        t_take = time.perf_counter()
        st_tk, takeover = http_json(
            f"{tutor_url}/api/mentor/takeover/{top3[0]['project_id']}",
            token=tok_m1,
        )
        takeover_ms = (time.perf_counter() - t_take) * 1000.0
        assert st_tk == 200, f"takeover failed: {st_tk} {takeover}"
        assert takeover_ms < 2000.0, f"导师接手耗时超时: {takeover_ms:.1f}ms >= 2000ms"
        assert takeover["latest_submission"] is not None
        assert len(takeover["tutor_sessions"]) >= 1
        assert len(takeover["tutor_sessions"][0]["messages"]) >= 2
        assert all("hidden_card" not in s for s in takeover["tutor_sessions"])
        print(
            f"  [PASS] 导师接手接口耗时 {takeover_ms:.1f}ms (<2000ms)，"
            f"已加载完整对话({len(takeover['tutor_sessions'][0]['messages'])}条)与最新作品 v{takeover['latest_submission']['version']}"
        )

        # 3.3 导师台内容审定：缺门槛草稿拦截 published；合规项发布自动填 reviewed_by；semver 升级回退 reviewed
        bad_items = pb_list(pb_url, "content_items", tok_m1, flt='content_id = "card-s2-draft-missing-gate"')
        assert len(bad_items) == 1 and bad_items[0]["publish_gate_ok"] is False
        st_bad_pub, _ = http_json(
            f"{pb_url}/api/collections/content_items/records/{bad_items[0]['id']}",
            "PATCH",
            {"status": "published"},
            token=tok_m1,
        )
        assert st_bad_pub in (400, 403, 404), f"缺门槛草稿竟然被发布: HTTP {st_bad_pub}"

        pend_items = pb_list(pb_url, "content_items", tok_m1, flt='content_id = "card-s2-review-pending"')
        assert len(pend_items) == 1 and pend_items[0]["status"] == "reviewed"
        st_ok_pub, pub_item = http_json(
            f"{pb_url}/api/collections/content_items/records/{pend_items[0]['id']}",
            "PATCH",
            {"status": "published"},
            token=tok_m1,
        )
        assert st_ok_pub == 200 and pub_item["status"] == "published"
        assert mentor1["id"] in pub_item["reviewed_by"], f"钩子未自动填充 reviewed_by: {pub_item}"

        st_bump, bumped = http_json(
            f"{pb_url}/api/collections/content_items/records/{pend_items[0]['id']}",
            "PATCH",
            {"version": "0.1.1"},
            token=su_tok,
        )
        assert st_bump == 200 and bumped["status"] == "reviewed", f"semver 升级未回退 reviewed: {bumped}"
        print(
            f"  [PASS] 内容审定守卫全绿（缺门槛拦截 HTTP {st_bad_pub}；发布自动填 reviewed_by；升版 0.1.1 自动回退 reviewed）"
        )

        print("\nALL BACKEND E2E (D1 + D2 + D4) CHECKS PASSED!")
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
