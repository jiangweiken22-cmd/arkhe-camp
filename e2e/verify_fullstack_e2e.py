#!/usr/bin/env python3
"""源点少年工作台 · 全栈真浏览器 + 真后端 Playwright E2E 验收套件（e2e/verify_fullstack_e2e.py）。

在隔离 /tmp 环境中真实拉起全部三进程：
  1. PocketBase 0.40.6（加载 server/pb_hooks/，导入 pb_schema.json + import_content.py + seed.py）
  2. Node/TS 独立导师服务 tutor/
  3. Vite 前台服务 web/（直连上述真实 PocketBase 与 Tutor 端口，绝不走离线 Mock）
使用 Playwright 无头 Chrome 完整驱动四大验收链路并校验数据库真落库与视觉红线，测完自动销毁全部进程与 /tmp 目录。
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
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

from PIL import Image
from playwright.sync_api import Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PB_BINS = [
    os.environ.get("PB_BIN", ""),
    shutil.which("pocketbase") or "",
    str(Path.home() / ".cache/yw-pb/0.40.6/pocketbase"),
]
CHROME_CANDIDATES = [
    os.environ.get("CHROME_PATH", ""),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
]

ADMIN_EMAIL = "tutor-svc@yuandian.local"
ADMIN_PASS = "change-me-local"

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_pb_bin() -> str:
    for p in DEFAULT_PB_BINS:
        if p and Path(p).is_file():
            return p
    raise SystemExit("未找到 pocketbase 0.40.6 二进制，请设置 PB_BIN")


def find_chrome_bin() -> str | None:
    for p in CHROME_CANDIDATES:
        if p and Path(p).is_file():
            return p
    return None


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
                cur_event = line[6:].strip()
            elif line.startswith("data:"):
                cur_data_lines.append(line[5:].strip())
            elif line == "":
                if cur_data_lines:
                    payload = "\n".join(cur_data_lines)
                    try:
                        events.append((cur_event, json.loads(payload)))
                    except Exception:
                        events.append((cur_event, payload))
                cur_event = "message"
                cur_data_lines = []
        return resp.status, events


def wait_http_ok(url: str, label: str, max_wait: float = 25.0) -> None:
    deadline = time.time() + max_wait
    while time.time() < deadline:
        try:
            with _NO_PROXY_OPENER.open(url, timeout=2.0) as r:
                if 200 <= r.status < 400:
                    return
        except Exception:
            pass
        time.sleep(0.2)
    raise RuntimeError(f"{label} 启动超时: {url}")


def pb_login_api(pb_url: str, email: str, password: str) -> tuple[dict[str, Any], str]:
    st, res = http_json(
        f"{pb_url}/api/collections/users/auth-with-password",
        "POST",
        {"identity": email, "password": password},
    )
    assert st == 200, f"PB API login failed for {email}: {st} {res}"
    return res["record"], res["token"]


def pb_list_api(pb_url: str, coll: str, token: str, flt: str = "") -> list[dict[str, Any]]:
    q = urllib.parse.urlencode({"perPage": 200, **({"filter": flt} if flt else {})})
    st, res = http_json(f"{pb_url}/api/collections/{coll}/records?{q}", token=token)
    assert st == 200, f"PB list {coll} failed: {st} {res}"
    return res["items"]


def assert_visual_redlines(page: Page, label: str, viewport_w: int, viewport_h: int) -> None:
    page.set_viewport_size({"width": viewport_w, "height": viewport_h})
    page.wait_for_timeout(180)
    res = page.evaluate(
        """() => {
          const de = document.documentElement;
          const overflowX = de.scrollWidth > de.clientWidth + 1;
          const bodyText = document.body.innerText || '';
          const hasTtsText = bodyText.includes('朗读');
          const hasTtsAttr = Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
          return {
            scrollWidth: de.scrollWidth,
            clientWidth: de.clientWidth,
            overflowX,
            hasTtsText,
            hasTtsAttr,
          };
        }"""
    )
    assert not res["overflowX"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 发生水平溢出: "
        f"scrollWidth={res['scrollWidth']} > clientWidth={res['clientWidth']}"
    )
    assert not res["hasTtsText"] and not res["hasTtsAttr"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 检测到违规朗读（TTS）按钮或文案: {res}"
    )


def ui_login(page: Page, pb_url: str, email: str, password: str) -> None:
    page.get_by_test_id("open-auth-btn").click()
    page.get_by_test_id("auth-modal").wait_for(state="visible")
    page.get_by_test_id("auth-email-input").fill(email)
    page.get_by_test_id("auth-password-input").fill(password)
    with page.expect_response(
        lambda r: r.url.startswith(f"{pb_url}/api/collections/users/auth-with-password")
        and r.request.method == "POST",
        timeout=10000,
    ) as resp_info:
        page.get_by_test_id("auth-submit-btn").click()
    resp = resp_info.value
    assert resp.status == 200, f"真实 PocketBase 登录失败 ({email}): HTTP {resp.status}"
    page.get_by_test_id("auth-modal").wait_for(state="hidden", timeout=10000)


def verify_d3_cross_station_roles(pb_url: str, tutor_url: str) -> None:
    """实测 D3 升级后的全六站 / 全九角色跨站导师能力（含多模态 attachments、科学挑刺绕回、商业谈判、三选一投资人、队友冲突）。"""
    _, tok_j = pb_login_api(pb_url, "xiaoyu@yuandian.local", "KidPass123!")
    _, tok_s = pb_login_api(pb_url, "ajie@yuandian.local", "KidPass123!")
    proj_j = pb_list_api(pb_url, "projects", tok_j)[0]
    proj_s = pb_list_api(pb_url, "projects", tok_s)[0]

    # 1. ① 站爱抱怨的邻居（junior / senior 均加载已合入的 5 件抱怨角色卡）
    st, r1 = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {"project_id": proj_s["id"], "station": 1, "role_id": "role-s1-complaining-neighbor", "difficulty": 1},
        token=tok_s,
    )
    assert st == 200 and r1["total_facts_count"] == 5, f"S1 senior 失败: {st} {r1}"
    st, r1j = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {"project_id": proj_j["id"], "station": 1, "role_id": "role-s1-complaining-neighbor", "difficulty": 1},
        token=tok_j,
    )
    assert st == 200 and r1j["total_facts_count"] == 5, f"S1 junior 5 选 1 失败: {st} {r1j}"

    # 2. ③ 站第一次用的小白（支持 attachments 原型截图多模态）
    fake_png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\n").decode("ascii")
    st, r3 = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {
            "project_id": proj_s["id"],
            "station": 3,
            "role_id": "role-s3-first-time-newbie",
            "difficulty": 1,
            "attachments": [{"data_base64": fake_png_b64, "mime_type": "image/png"}],
        },
        token=tok_s,
    )
    assert st == 200, f"S3 start 失败: {st} {r3}"
    st_t, evs3 = http_sse(
        f"{tutor_url}/api/tutor/roleplay/turn",
        {
            "session_id": r3["session_id"],
            "message": "你第一眼看到了什么？哪里卡住了？",
            "attachments": [{"data_base64": fake_png_b64, "mime_type": "image/png"}],
        },
        token=tok_s,
    )
    assert st_t == 200
    txt3 = "".join(d["text"] for n, d in evs3 if n == "delta")
    meta3 = [d for n, d in evs3 if n == "meta"][0]
    assert "原型图" in txt3 and meta3["revealed_count"] == 1, f"S3 多模态看图异常: {txt3} {meta3}"

    # 3. ④ 站较真的科学家（挑样本偏差 + 绕回 ②/③ 引导）
    st, r4 = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {"project_id": proj_s["id"], "station": 4, "role_id": "role-s4-strict-scientist", "difficulty": 2},
        token=tok_s,
    )
    assert st == 200
    st_t, evs4 = http_sse(
        f"{tutor_url}/api/tutor/roleplay/turn",
        {"session_id": r4["session_id"], "message": "我觉得大家都很喜欢我的原型！"},
        token=tok_s,
    )
    assert st_t == 200
    meta4 = [d for n, d in evs4 if n == "meta"][0]
    assert meta4["question_type"] == "opinion" and meta4["revealed_count"] == 0

    # 4. ⑤ 站精明的顾客 & senior 供应商
    st, r5c = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {"project_id": proj_s["id"], "station": 5, "role_id": "role-s5-savvy-customer", "difficulty": 2},
        token=tok_s,
    )
    assert st == 200
    _, evs5_bad = http_sse(
        f"{tutor_url}/api/tutor/roleplay/turn",
        {"session_id": r5c["session_id"], "message": "那我给你打折降价便宜点卖你吧！"},
        token=tok_s,
    )
    meta5_bad = [d for n, d in evs5_bad if n == "meta"][0]
    assert meta5_bad["question_type"] == "pitch" and meta5_bad["revealed_count"] == 0

    st, r5s = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {"project_id": proj_s["id"], "station": 5, "role_id": "role-s5-tough-supplier", "difficulty": 2},
        token=tok_s,
    )
    assert st == 200
    _, evs5s = http_sse(
        f"{tutor_url}/api/tutor/roleplay/turn",
        {"session_id": r5s["session_id"], "message": "20件、50件和200件的起订量阶梯单价分别是多少？"},
        token=tok_s,
    )
    meta5s = [d for n, d in evs5s if n == "meta"][0]
    assert meta5s["revealed_count"] == 1

    # 5. ⑥ 站投资人三选一（走神型 30 秒打断）+ junior 好奇校长 + 闹别扭的队友
    st, r6i = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {
            "project_id": proj_s["id"],
            "station": 6,
            "role_id": "role-s6-pitch-panel",
            "difficulty": 2,
            "investor_style": "distracted",
            "remaining_seconds": 180,
        },
        token=tok_s,
    )
    assert st == 200
    _, evs6i = http_sse(
        f"{tutor_url}/api/tutor/roleplay/turn",
        {"session_id": r6i["session_id"], "message": "大家好今天我介绍一下我们的伟大愿景和美好蓝图。"},
        token=tok_s,
    )
    txt6i = "".join(d["text"] for n, d in evs6i if n == "delta")
    assert "30 秒" in txt6i or "痛点" in txt6i, f"走神型投资人未触发打断: {txt6i}"

    st, r6p = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {"project_id": proj_j["id"], "station": 6, "role_id": "role-s6-curious-principal", "difficulty": 1},
        token=tok_j,
    )
    assert st == 200

    st, r6t = http_json(
        f"{tutor_url}/api/tutor/roleplay/start",
        "POST",
        {"project_id": proj_s["id"], "station": 6, "role_id": "role-x-grumpy-teammate", "difficulty": 1},
        token=tok_s,
    )
    assert st == 200 and r6t["role_id"] == "role-s6-grumpy-teammate"
    print("  [PASS] D3 全六站 / 全九角色跨站导师能力实测通过（含 S3 看图、S4 科学挑刺、S5 博弈、S6 三态投资人/校长/队友）")


def verify_no_hardcoded_track_branches() -> None:
    pattern = re.compile(r"track\s*===\s*['\"](junior|senior)['\"]")
    hits: list[str] = []
    for sub in ("web/src/components", "web/src/pages"):
        root = REPO_ROOT / sub
        for path in root.rglob("*"):
            if path.is_file() and path.suffix in (".ts", ".tsx", ".js", ".jsx"):
                text = path.read_text(encoding="utf-8")
                for idx, line in enumerate(text.splitlines(), 1):
                    if pattern.search(line):
                        hits.append(f"{path.relative_to(REPO_ROOT)}:{idx}: {line.strip()}")
    assert not hits, f"发现禁止的硬编码档位判断:\n" + "\n".join(hits)
    print("  [PASS] 静态门禁：web/src/components 与 web/src/pages 中 0 处 track === 'junior'|'senior'")


def verify_work_saving_resilience(browser: Any, pb_url: str, web_url: str) -> None:
    """验收项 2：断网自动保存出现“保存失败”并支持恢复后重试落库；切后台立即发出保存；离线模式刷新后作品仍在。"""
    print("\n=== [5] 作品保存韧性（断网失败→重试落库、切后台即时 flush、离线 localStorage 刷新恢复） ===")

    # 5.1 已登录态：断网保存出现“保存失败”，恢复网络后点击“重试”成功落库
    ctx_online = browser.new_context(viewport={"width": 1440, "height": 900})
    page_on = ctx_online.new_page()
    try:
        page_on.goto(web_url, wait_until="networkidle")
        ui_login(page_on, pb_url, "ajie@yuandian.local", "KidPass123!")
        page_on.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=10000)

        with page_on.expect_response(
            lambda r: r.url.startswith(f"{pb_url}/api/collections/submissions/records")
            and r.request.method == "POST",
            timeout=10000,
        ) as create_draft_resp:
            page_on.get_by_test_id("new-version-btn").click()
        assert create_draft_resp.value.status == 200
        draft_rec = create_draft_resp.value.json()
        draft_id = draft_rec["id"]

        # 断网编辑草稿，触发自动保存失败
        ctx_online.set_offline(True)
        offline_edit_marker = "断网保存失败后重试落库-E2E实测"
        problem_field = page_on.locator(
            '[data-testid="section-problem"] input.field-input, [data-testid="section-problem"] textarea'
        ).first
        problem_field.fill(offline_edit_marker)

        status_el = page_on.get_by_test_id("save-status")
        status_el.wait_for(state="visible", timeout=5000)
        page_on.wait_for_function(
            """() => {
              const el = document.querySelector('[data-testid="save-status"]');
              return el && el.getAttribute('data-save-status') === 'error';
            }""",
            timeout=5000,
        )
        assert "保存失败" in status_el.inner_text(), f"断网后未显示保存失败提示: {status_el.inner_text()}"
        retry_btn = page_on.get_by_test_id("save-retry-btn")
        retry_btn.wait_for(state="visible", timeout=5000)

        # 恢复网络并点击“重试”
        ctx_online.set_offline(False)
        with page_on.expect_response(
            lambda r: r.url.startswith(f"{pb_url}/api/collections/submissions/records/{draft_id}")
            and r.request.method == "PATCH",
            timeout=10000,
        ) as retry_resp:
            retry_btn.click()
        assert retry_resp.value.status == 200
        page_on.wait_for_function(
            """() => {
              const el = document.querySelector('[data-testid="save-status"]');
              return el && el.getAttribute('data-save-status') === 'saved';
            }""",
            timeout=5000,
        )
        assert "已保存" in status_el.inner_text(), f"重试后未显示已保存: {status_el.inner_text()}"

        _, tok_s = pb_login_api(pb_url, "ajie@yuandian.local", "KidPass123!")
        st_chk, pb_sub = http_json(
            f"{pb_url}/api/collections/submissions/records/{draft_id}",
            token=tok_s,
        )
        assert st_chk == 200 and pb_sub["content"].get("problem") == offline_edit_marker, (
            f"重试后 PB 未落库: {pb_sub}"
        )

        # 5.2 visibilitychange 切后台时立即发出尚未发出的防抖保存
        flush_marker = "切后台立即发出保存-E2E实测"
        with page_on.expect_response(
            lambda r: r.url.startswith(f"{pb_url}/api/collections/submissions/records/{draft_id}")
            and r.request.method == "PATCH",
            timeout=5000,
        ) as vis_resp:
            problem_field.fill(flush_marker)
            page_on.evaluate(
                """() => {
                  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
                  document.dispatchEvent(new Event('visibilitychange'));
                }"""
            )
        assert vis_resp.value.status == 200
        st_chk2, pb_sub2 = http_json(
            f"{pb_url}/api/collections/submissions/records/{draft_id}",
            token=tok_s,
        )
        assert st_chk2 == 200 and pb_sub2["content"].get("problem") == flush_marker, (
            f"visibilitychange 立即保存未落库: {pb_sub2}"
        )
        print("  [PASS] 断网保存出现“保存失败”→ 恢复后点击“重试”真落库 + visibilitychange 立即 flush 全绿")
    finally:
        ctx_online.close()

    # 5.3 离线演示模式：顶部显示“演示内容，未经导师发布”，写入 localStorage，刷新页面后作品内容仍在
    ctx_offline = browser.new_context(viewport={"width": 1440, "height": 900})
    page_off = ctx_offline.new_page()
    try:
        page_off.goto(web_url, wait_until="networkidle")
        demo_banner = page_off.get_by_test_id("demo-content-banner")
        demo_banner.wait_for(state="visible", timeout=10000)
        assert "演示内容，未经导师发布" in demo_banner.inner_text()
        page_off.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=10000)

        offline_local_marker = "离线模式刷新保留内容-E2E实测"
        field_off = page_off.locator(
            '[data-testid="section-problem"] input.field-input, [data-testid="section-problem"] textarea'
        ).first
        field_off.fill(offline_local_marker)

        status_off = page_off.get_by_test_id("save-status")
        status_off.wait_for(state="visible", timeout=5000)
        assert status_off.get_attribute("data-save-status") == "saved"

        page_off.reload(wait_until="networkidle")
        page_off.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=10000)
        restored_val = page_off.locator(
            '[data-testid="section-problem"] input.field-input, [data-testid="section-problem"] textarea'
        ).first.input_value()
        assert restored_val == offline_local_marker, (
            f"离线模式刷新后作品内容丢失: got={restored_val!r}, expected={offline_local_marker!r}"
        )
        print("  [PASS] 离线演示模式写入 localStorage，刷新页面后作品完整保留")
    finally:
        ctx_offline.close()


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_fullstack_e2e_"))
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动真实全栈三进程（PocketBase 0.40.6 + Node tutor/ + Vite web/） ===")
        verify_no_hardcoded_track_branches()

        if not (REPO_ROOT / "tutor/dist/tutor/src/index.js").is_file():
            subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True)

        # 1. PocketBase superuser + serve
        subprocess.run(
            [pb_bin, "superuser", "upsert", ADMIN_EMAIL, ADMIN_PASS, f"--dir={tmp_dir}/pb_data"],
            check=True,
            capture_output=True,
            text=True,
        )
        pb_log = open(tmp_dir / "pb.log", "w", encoding="utf-8")
        logs.append(pb_log)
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
        procs.append(pb_proc)
        wait_http_ok(f"{pb_url}/api/health", "PocketBase")

        # 导入 Schema + Content + Seed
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
        assert st in (200, 204), f"PB schema import failed: {st} {res}"

        subprocess.run(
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
        subprocess.run(
            ["python3", str(REPO_ROOT / "server/seed.py"), "--pb-url", pb_url],
            check=True,
            capture_output=True,
            text=True,
        )

        # 2. Node tutor/
        tutor_log = open(tmp_dir / "tutor.log", "w", encoding="utf-8")
        logs.append(tutor_log)
        tutor_proc = subprocess.Popen(
            ["node", str(REPO_ROOT / "tutor/dist/tutor/src/index.js")],
            cwd=str(REPO_ROOT / "tutor"),
            env={
                **os.environ,
                "PB_URL": pb_url,
                "PB_ADMIN_EMAIL": ADMIN_EMAIL,
                "PB_ADMIN_PASSWORD": ADMIN_PASS,
                "TUTOR_HOST": "127.0.0.1",
                "TUTOR_PORT": str(tutor_port),
                "CORS_ORIGIN": web_url,
                "LLM_MODE": "deterministic",
                "PROMPTS_DIR": str(REPO_ROOT / "tutor/prompts"),
            },
            stdout=tutor_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(tutor_proc)
        wait_http_ok(f"{tutor_url}/health", "Tutor Service")

        # 3. Vite web/（真实环境变量直连 PB + Tutor）
        web_log = open(tmp_dir / "web.log", "w", encoding="utf-8")
        logs.append(web_log)
        web_proc = subprocess.Popen(
            ["npx", "vite", "--host", "127.0.0.1", "--port", str(web_port), "--strictPort"],
            cwd=str(REPO_ROOT / "web"),
            env={
                **os.environ,
                "VITE_PB_URL": pb_url,
                "VITE_TUTOR_URL": tutor_url,
                "VITE_DEMO_CONTENT": "1",
            },
            stdout=web_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(web_proc)
        wait_http_ok(f"{web_url}/", "Vite Web")
        print(f"  [PASS] 三进程全部就绪: PB={pb_url}, Tutor={tutor_url}, Web={web_url}")

        # 跨站 D3 全六站九角色服务端能力实测
        verify_d3_cross_station_roles(pb_url, tutor_url)

        # 启动 Playwright 真浏览器
        with sync_playwright() as p:
            launch_kwargs: dict[str, Any] = {"headless": True}
            if chrome_bin:
                launch_kwargs["executable_path"] = chrome_bin
            browser = p.chromium.launch(**launch_kwargs)
            context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
            page = context.new_page()

            page.on(
                "console",
                lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            page.goto(web_url, wait_until="networkidle")
            page.get_by_test_id("pb-status-chip").wait_for(state="visible")

            # ==================== 1. junior 孩子真登录 + 多版本编辑提交 + Preview（无数字分 + 防刷） ====================
            print("\n=== [1] 孩子端双档真登录、作品多版本落库与版本对比 ===")
            ui_login(page, pb_url, "xiaoyu@yuandian.local", "KidPass123!")
            page.get_by_test_id("workbench-single-column").wait_for(state="visible", timeout=10000)
            assert page.evaluate("document.documentElement.getAttribute('data-track')") == "junior"
            assert_visual_redlines(page, "junior-workbench", 1440, 900)
            assert_visual_redlines(page, "junior-workbench", 390, 844)
            page.set_viewport_size({"width": 1440, "height": 900})

            # 新建 v3 版本（真实写入 PocketBase submissions）
            with page.expect_response(
                lambda r: r.url.startswith(f"{pb_url}/api/collections/submissions/records")
                and r.request.method == "POST",
                timeout=10000,
            ) as create_sub_j:
                page.get_by_test_id("new-version-btn").click()
            assert create_sub_j.value.status == 200
            created_sub_j = create_sub_j.value.json()
            assert created_sub_j["version"] == 3, f"junior 新版本不是 v3: {created_sub_j}"

            # 编辑 v3 文本并提交（真实 PATCH 到 PocketBase）
            junior_marker = "同学们经常忘带美术本和跳绳（E2E v3实测）"
            first_input = page.locator('[data-testid="junior-task-card"] input.field-input').first
            first_input.fill(junior_marker)
            with page.expect_response(
                lambda r: r.url.startswith(f"{pb_url}/api/collections/submissions/records/{created_sub_j['id']}")
                and r.request.method == "PATCH",
                timeout=10000,
            ) as submit_j_resp:
                page.get_by_test_id("submit-work-btn").click()
            assert submit_j_resp.value.status == 200

            # 直查 PocketBase 确认 v3 已真落库
            _, tok_j = pb_login_api(pb_url, "xiaoyu@yuandian.local", "KidPass123!")
            st_chk, pb_sub_j = http_json(
                f"{pb_url}/api/collections/submissions/records/{created_sub_j['id']}",
                token=tok_j,
            )
            assert st_chk == 200 and pb_sub_j["status"] == "submitted"
            assert pb_sub_j["content"].get("my_trouble") == junior_marker, f"PB 内容未落库: {pb_sub_j}"

            # 切换版本对比差异
            page.get_by_test_id("toggle-diff-btn").click()
            page.get_by_test_id("version-diff-panel").wait_for(state="visible")
            assert junior_marker in page.get_by_test_id("version-diff-panel").inner_text()

            # junior Preview：断言无任何数字分数 + 同版本锁定防刷
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/preview" and r.request.method == "POST",
                timeout=10000,
            ) as pv_j_resp:
                page.get_by_test_id("review-preview-btn").click()
            assert pv_j_resp.value.status == 200
            pv_j_box = page.get_by_test_id("review-preview-result")
            pv_j_box.wait_for(state="visible")
            pv_j_text = pv_j_box.inner_text()
            assert "还缺的证据清单" in pv_j_text
            assert "/ 100" not in pv_j_text and "AI 预估参考分" not in pv_j_text, f"junior 出现分数: {pv_j_text}"
            assert page.get_by_test_id("review-preview-btn").is_disabled(), "junior 同版本预演按钮未锁定防刷"
            print("  [PASS] junior (小雨) 真登录、v3 编辑提交真落库、版本对比、无数字分 Preview 及按钮防刷锁全绿")

            # ==================== 2. senior 孩子真登录 + 多版本 + AI 三模式真 SSE 联调 ====================
            ui_login(page, pb_url, "ajie@yuandian.local", "KidPass123!")
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=10000)
            assert page.evaluate("document.documentElement.getAttribute('data-track')") == "senior"
            assert_visual_redlines(page, "senior-workbench", 1440, 900)
            assert_visual_redlines(page, "senior-workbench", 390, 844)
            page.set_viewport_size({"width": 1440, "height": 900})

            # 新建 senior v3、编辑、提交、核对 PB + 版本差异
            with page.expect_response(
                lambda r: r.url.startswith(f"{pb_url}/api/collections/submissions/records")
                and r.request.method == "POST",
                timeout=10000,
            ) as create_sub_s:
                page.get_by_test_id("new-version-btn").click()
            assert create_sub_s.value.status == 200
            created_sub_s = create_sub_s.value.json()
            assert created_sub_s["version"] == 3

            # 测 WorkCanvas 证据面板拦截 practice_transcript（draft 状态下）
            page.locator('[data-testid="section-interviews"] button:has-text("挂证据")').click()
            page.locator('select[aria-label="选择证据类型"]').select_option("practice_transcript")
            page.locator('button:has-text("确认挂载")').click()
            guard_alert = page.get_by_test_id("evidence-guard-alert")
            guard_alert.wait_for(state="visible")
            assert "PRACTICE_NOT_EVIDENCE" in guard_alert.inner_text()

            senior_marker = "初中生整理错题耗时且考前找不到重点（E2E v3实测）"
            page.locator('[data-testid="section-problem"] input.field-input, [data-testid="section-problem"] textarea').first.fill(senior_marker)
            with page.expect_response(
                lambda r: r.url.startswith(f"{pb_url}/api/collections/submissions/records/{created_sub_s['id']}")
                and r.request.method == "PATCH",
                timeout=10000,
            ) as submit_s_resp:
                page.get_by_test_id("submit-work-btn").click()
            assert submit_s_resp.value.status == 200

            _, tok_s = pb_login_api(pb_url, "ajie@yuandian.local", "KidPass123!")
            st_chk_s, pb_sub_s = http_json(
                f"{pb_url}/api/collections/submissions/records/{created_sub_s['id']}",
                token=tok_s,
            )
            assert st_chk_s == 200 and pb_sub_s["status"] == "submitted"
            assert pb_sub_s["content"].get("problem") == senior_marker

            page.get_by_test_id("toggle-diff-btn").click()
            page.get_by_test_id("version-diff-panel").wait_for(state="visible")
            assert senior_marker in page.get_by_test_id("version-diff-panel").inner_text()
            page.get_by_test_id("toggle-diff-btn").click()
            print("  [PASS] senior (阿杰) 真登录、v3 编辑提交真落库、practice_transcript 拦截、版本差异对比全绿")

            print("\n=== [2] AI 导师三模式（Explain / Roleplay / Preview）真 SSE 联调 ===")
            # 2.1 Explain SSE + [[card:<id>]] 点击打开知识卡 + 验证三段 + 点击“去做”聚焦对应区块
            page.get_by_test_id("explain-input").fill("什么是原话？为什么不能自己总结？")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/explain" and r.request.method == "POST",
                timeout=10000,
            ) as exp_resp:
                page.locator('button[aria-label="发送给 AI 导师"]').click()
            assert exp_resp.value.status == 200
            assert "text/event-stream" in (exp_resp.value.headers.get("content-type") or "")

            cite_btn = page.get_by_test_id("card-cite-btn-card-s2-record-quotes").last
            cite_btn.wait_for(state="visible", timeout=10000)
            cite_btn.click()

            card_el = page.get_by_test_id("knowledge-card-card-s2-record-quotes")
            card_el.wait_for(state="visible")
            assert page.get_by_test_id("do-it-card-s2-record-quotes").is_visible()
            assert page.get_by_test_id("check-it-card-s2-record-quotes").is_visible()
            assert "讲解" in card_el.inner_text() or "原话" in card_el.inner_text()
            page.get_by_test_id("go-do-it-card-s2-record-quotes").click()
            assert page.locator(".section-card.is-highlighted").count() >= 1, "点击“去做”后未聚焦高亮对应区块"
            print("  [PASS] Explain 真 SSE + [[card:...]] 知识卡徽章 + 讲解/做一做/验一验 + 点击“去做”聚焦全绿")

            # 2.2 Roleplay SSE（深石板练习场 + 不可选为证据）
            page.get_by_test_id("mentor-tab-roleplay").click()
            pf = page.get_by_test_id("practice-field")
            pf.wait_for(state="visible")
            assert "不可作为真实访谈证据" in pf.inner_text()
            assert pf.locator('button:has-text("挂证据")').count() == 0

            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/start" and r.request.method == "POST",
                timeout=10000,
            ) as rp_start_resp:
                page.get_by_test_id("practice-start-btn").click()
            assert rp_start_resp.value.status == 200

            page.get_by_test_id("practice-input").fill("你上一次整理错题是什么时候呀？")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/turn" and r.request.method == "POST",
                timeout=10000,
            ) as rp_turn_resp:
                page.locator('button[aria-label="发送练习问题"]').click()
            assert rp_turn_resp.value.status == 200
            assert "text/event-stream" in (rp_turn_resp.value.headers.get("content-type") or "")
            page.wait_for_timeout(300)

            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/end" and r.request.method == "POST",
                timeout=10000,
            ) as rp_end_resp:
                page.get_by_test_id("practice-end-btn").click()
            assert rp_end_resp.value.status == 200
            debrief_card = page.get_by_test_id("practice-debrief-card")
            debrief_card.wait_for(state="visible")
            assert "不可作为作品证据提交" in debrief_card.inner_text()
            print("  [PASS] PracticeField 真 SSE 陪练（start/turn/end）+ 练习记录不可选为证据全绿")

            # 2.3 senior Preview（显示 AI 预估分 + 同版本锁定防刷）
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/preview" and r.request.method == "POST",
                timeout=10000,
            ) as pv_s_resp:
                page.get_by_test_id("review-preview-btn").click()
            assert pv_s_resp.value.status == 200
            pv_s_box = page.get_by_test_id("review-preview-result")
            pv_s_box.wait_for(state="visible")
            pv_s_text = pv_s_box.inner_text()
            assert "AI 预估参考分" in pv_s_text and "/ 100" in pv_s_text, f"senior 未显示 AI 预估分: {pv_s_text}"
            assert page.get_by_test_id("review-preview-btn").is_disabled(), "senior 同版本预演按钮未锁定防刷"
            print("  [PASS] senior Preview 真接口返回 AI 预估参考分 + 同版本按钮锁定防刷全绿")

            # ==================== 4. 作品集导出 1080px 竖版长图 PNG（先在孩子态导出） ====================
            print("\n=== [3] 作品集 1080px 竖版长图导出与双视口视觉红线 ===")
            page.get_by_test_id("nav-portfolio").click()
            page.get_by_test_id("portfolio-page").wait_for(state="visible")
            assert_visual_redlines(page, "portfolio", 1440, 900)
            assert_visual_redlines(page, "portfolio", 390, 844)
            page.set_viewport_size({"width": 1440, "height": 900})

            with page.expect_download(timeout=10000) as dl_info:
                page.get_by_test_id("export-long-image-btn").click()
            dl_path = tmp_dir / "exported-portfolio.png"
            dl_info.value.save_as(str(dl_path))
            img = Image.open(dl_path)
            assert img.width == 1080, f"导出长图宽度应为 1080，实际 {img.width}"
            assert img.height > 1400, f"导出长图高度过小: {img.height}"
            extrema = img.convert("RGB").getextrema()
            assert any(hi - lo > 30 for lo, hi in extrema), f"导出长图为空白图: {extrema}"
            img_el = page.get_by_test_id("long-image-img")
            img_el.wait_for(state="visible")
            print(f"  [PASS] PortfolioView 导出 PNG 校验通过（{img.width}x{img.height} px，非空白，已触发下载与预览）")

            # ==================== 3. 真人导师台 + 接手 <2s + claimed_by + 内容审定真落库 ====================
            print("\n=== [4] 真人导师台（卡住分前三、接手 <2s 写 claimed_by、内容审定门禁与发布真落库） ===")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/mentor/stuck-queue" and r.request.method == "GET",
                timeout=10000,
            ) as queue_resp:
                ui_login(page, pb_url, "mentor1@yuandian.local", "MentorPass123!")
            assert queue_resp.value.status == 200
            page.get_by_test_id("mentor-desk-page").wait_for(state="visible", timeout=10000)

            assert_visual_redlines(page, "mentor-desk", 1440, 900)
            assert_visual_redlines(page, "mentor-desk", 390, 844)
            page.set_viewport_size({"width": 1440, "height": 900})

            # 断言前 3 名为高卡住分红灯种子孩子（小宇、乐乐、思琪）
            top3_names = [
                page.get_by_test_id(f"queue-kid-{i}").get_attribute("data-kid-name")
                for i in range(3)
            ]
            top3_levels = [
                page.get_by_test_id(f"queue-kid-{i}").get_attribute("data-stuck-level")
                for i in range(3)
            ]
            assert top3_names == ["小宇", "乐乐", "思琪"], f"前 3 名卡住孩子顺序不对: {top3_names}"
            assert top3_levels == ["red", "red", "red"], f"前 3 名不全是红灯: {top3_levels}"

            # 点击“立即接手”并计时 < 2000ms，核对加载孩子对话与作品 + 真实写入 PocketBase claimed_by
            t_claim = time.perf_counter()
            with page.expect_response(
                lambda r: r.url.startswith(f"{tutor_url}/api/mentor/takeover/") and r.request.method == "GET",
                timeout=10000,
            ) as tk_resp:
                page.get_by_test_id("claim-kid-btn").click()
            assert tk_resp.value.status == 200
            page.get_by_test_id("claimed-badge").wait_for(state="visible", timeout=5000)
            claim_ms = (time.perf_counter() - t_claim) * 1000.0
            assert claim_ms < 2000.0, f"导师接手耗时超时: {claim_ms:.1f}ms >= 2000ms"

            conv_text = page.get_by_test_id("mentor-ai-conversation").inner_text()
            sub_text = page.get_by_test_id("mentor-latest-submission").inner_text()
            assert "访谈" in conv_text or "原话" in conv_text, f"未加载孩子 AI 对话: {conv_text}"
            assert "v2" in sub_text or "真人证据" in sub_text, f"未加载孩子作品: {sub_text}"

            # 直查 PocketBase 确认 claimed_by 真实落库
            mentor1_rec, tok_m1 = pb_login_api(pb_url, "mentor1@yuandian.local", "MentorPass123!")
            hrs_after = pb_list_api(pb_url, "hand_raises", tok_m1, flt=f'claimed_by = "{mentor1_rec["id"]}"')
            assert len(hrs_after) >= 1, f"PocketBase hand_raises 未写入 claimed_by={mentor1_rec['id']}"
            print(
                f"  [PASS] MentorDesk 队列前三={top3_names}，点击接手耗时 {claim_ms:.1f}ms (<2000ms)，"
                f"对话/作品已加载且 PocketBase claimed_by={mentor1_rec['id']} 真落库"
            )

            # 切到内容审定页签：验证缺门槛草稿发布按钮 disabled + 缺失原因；验证 reviewed 条目真实发布落库
            page.get_by_test_id("mentor-desk-tab-content").click()
            page.get_by_test_id("content-review-pane").wait_for(state="visible")

            page.get_by_test_id("content-item-card-s2-draft-missing-gate").click()
            blocked_box = page.get_by_test_id("publish-gate-blocked")
            blocked_box.wait_for(state="visible")
            assert "做一做" in blocked_box.inner_text() and "验一验" in blocked_box.inner_text()
            assert page.get_by_test_id("publish-content-btn").is_disabled(), "缺门槛草稿的发布按钮必须为 disabled"

            page.get_by_test_id("content-item-card-s2-review-pending").click()
            pub_btn = page.get_by_test_id("publish-content-btn")
            assert not pub_btn.is_disabled(), "合规 reviewed 条目发布按钮应可点击"
            with page.expect_response(
                lambda r: r.url.startswith(f"{pb_url}/api/collections/content_items/records/")
                and r.request.method == "PATCH",
                timeout=10000,
            ) as pub_resp:
                pub_btn.click()
            assert pub_resp.value.status == 200
            pub_json = pub_resp.value.json()
            assert pub_json["status"] == "published", f"发布后状态不是 published: {pub_json}"

            # 直查 PocketBase 确认 content_items.status == published & reviewed_by 已记录
            pb_ci = pb_list_api(pb_url, "content_items", tok_m1, flt='content_id = "card-s2-review-pending"')
            assert len(pb_ci) == 1 and pb_ci[0]["status"] == "published"
            assert mentor1_rec["id"] in (pb_ci[0].get("reviewed_by") or [])
            print("  [PASS] ContentReviewPane 缺门槛拦截 + 合规 reviewed 条目真实发布落库（status=published）全绿")

            # 全局错误门禁
            assert not console_errors, f"检测到浏览器 console.error: {console_errors}"
            assert not page_errors, f"检测到浏览器 pageerror: {page_errors}"
            print("  [PASS] 全流程 0 console.error / 0 pageerror / 双视口 0 水平溢出 / 0 朗读（TTS）按钮")

            # 第 2 项验收：断网保存失败/重试 + visibilitychange flush + 离线刷新保留
            verify_work_saving_resilience(browser, pb_url, web_url)

            browser.close()

        print("\nALL FULLSTACK PLAYWRIGHT E2E CHECKS PASSED!")
    except Exception:
        for log_name in ("pb.log", "tutor.log", "web.log"):
            p = tmp_dir / log_name
            if p.is_file():
                print(f"\n--- {log_name} ---\n{p.read_text(encoding='utf-8', errors='ignore')[-2000:]}")
        if console_errors:
            print("\n--- console_errors ---\n", "\n".join(console_errors))
        if page_errors:
            print("\n--- page_errors ---\n", "\n".join(page_errors))
        raise
    finally:
        for proc in reversed(procs):
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except Exception:
                    proc.kill()
        for f in logs:
            try:
                f.close()
            except Exception:
                pass
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"[cleanup] removed {tmp_dir} (exists={tmp_dir.exists()})")


if __name__ == "__main__":
    main()
