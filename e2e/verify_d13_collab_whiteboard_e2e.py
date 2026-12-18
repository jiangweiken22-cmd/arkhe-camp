#!/usr/bin/env python3
"""ArkheCamp D13 轨道 B · 多人实时协同白板（Excalidraw + Yjs）+ 2–4 人小队共编 + 实时聊天/语音条 双标签页真进程 Playwright E2E 验证脚本。"""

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
import urllib.request
from pathlib import Path
from typing import Any

from playwright.sync_api import Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[1]
WEB_DIR = REPO_ROOT / "web"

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


def wait_http_ok(url: str, label: str, max_wait: float = 30.0) -> None:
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


def register_student(page: Page, web_url: str, name: str, email: str, password: str) -> None:
    page.goto(web_url, wait_until="networkidle")
    open_btn = page.get_by_test_id("welcome-login-btn")
    if open_btn.count() > 0 and open_btn.first.is_visible():
        open_btn.first.click()
    else:
        page.get_by_test_id("open-auth-btn").click()
    page.get_by_test_id("auth-modal").wait_for(state="visible", timeout=10000)
    page.get_by_test_id("auth-tab-register").click()
    page.get_by_test_id("auth-birth-year-input").fill("2012")
    page.get_by_test_id("auth-name-input").fill(name)
    page.get_by_test_id("auth-email-input").fill(email)
    page.get_by_test_id("auth-password-input").fill(password)
    page.get_by_test_id("auth-submit-btn").click()
    page.get_by_test_id("auth-modal").wait_for(state="hidden", timeout=15000)
    page.get_by_test_id("collab-entry-bar").wait_for(state="visible", timeout=15000)


def assert_clean_redlines(page: Page, label: str) -> None:
    res = page.evaluate(
        """() => {
          const de = document.documentElement;
          const overflowX = de.scrollWidth > window.innerWidth + 1;
          const bodyText = document.body.innerText || '';
          const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
          const forbidden = ['AI教育出海', 'OPC辅助', '跨境咨询', '远程教学'].filter(t => bodyText.includes(t));
          return { overflowX, scrollWidth: de.scrollWidth, innerWidth: window.innerWidth, hasTts, forbidden };
        }"""
    )
    assert not res["overflowX"], f"[{label}] 横向溢出: {res}"
    assert not res["hasTts"], f"[{label}] 出现禁止的 AI TTS 朗读元素"
    assert not res["forbidden"], f"[{label}] 出现禁止的内部文案: {res['forbidden']}"


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d13_collab_e2e_"))
    dist_dir = tmp_dir / "web_dist"
    collab_dir = tmp_dir / "collab_boards"
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动隔离 D13 协作白板三进程（PB + Tutor WS/Yjs + Vite Preview） ===")
        subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True)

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

        st_su, su_auth = http_json(
            f"{pb_url}/api/collections/_superusers/auth-with-password",
            "POST",
            {"identity": ADMIN_EMAIL, "password": ADMIN_PASS},
        )
        assert st_su == 200, f"PB superuser login failed: {st_su} {su_auth}"
        su_tok = su_auth["token"]

        schema = json.loads((REPO_ROOT / "contracts/pb_schema.json").read_text(encoding="utf-8"))
        st_imp, res_imp = http_json(
            f"{pb_url}/api/collections/import",
            "PUT",
            {"collections": schema, "deleteMissing": False},
            token=su_tok,
        )
        assert st_imp in (200, 204), f"PB schema import failed: {st_imp} {res_imp}"

        env_seed = {
            **os.environ,
            "PB_URL": pb_url,
            "PB_ADMIN_EMAIL": ADMIN_EMAIL,
            "PB_ADMIN_PASSWORD": ADMIN_PASS,
        }
        subprocess.run(["python3", "server/import_content.py"], cwd=str(REPO_ROOT), env=env_seed, check=True)
        subprocess.run(["python3", "server/seed.py"], cwd=str(REPO_ROOT), env=env_seed, check=True)
        subprocess.run(["python3", "server/migrate_collab_collections.py"], cwd=str(REPO_ROOT), env=env_seed, check=True)

        tutor_log = open(tmp_dir / "tutor.log", "w", encoding="utf-8")
        logs.append(tutor_log)
        tutor_env = {
            **os.environ,
            "PB_URL": pb_url,
            "PB_ADMIN_EMAIL": ADMIN_EMAIL,
            "PB_ADMIN_PASSWORD": ADMIN_PASS,
            "LLM_MODE": "deterministic",
            "TUTOR_HOST": "127.0.0.1",
            "TUTOR_PORT": str(tutor_port),
            "CORS_ORIGIN": web_url,
            "PUBLIC_BASE_URL": web_url,
            "COLLAB_STORAGE_DIR": str(collab_dir),
        }
        tutor_proc = subprocess.Popen(
            ["node", "dist/tutor/src/index.js"],
            cwd=str(REPO_ROOT / "tutor"),
            env=tutor_env,
            stdout=tutor_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(tutor_proc)
        wait_http_ok(f"{tutor_url}/health", "Tutor")

        build_env = {
            **os.environ,
            "VITE_PB_URL": pb_url,
            "VITE_TUTOR_URL": tutor_url,
        }
        subprocess.run(
            ["npx", "vite", "build", "--outDir", str(dist_dir), "--emptyOutDir"],
            cwd=str(WEB_DIR),
            env=build_env,
            check=True,
        )

        # 验证主包门禁 (< 250 kB) 且 Excalidraw 异步独立分包（不进入 index.html 主入口）
        index_html = (dist_dir / "index.html").read_text(encoding="utf-8")
        import re as _re
        m_entry = _re.search(r'<script[^>]+src="/assets/(index-[^"]+\.js)"', index_html)
        assert m_entry, f"未在 index.html 找到主入口 script: {index_html}"
        entry_file = dist_dir / "assets" / m_entry.group(1)
        idx_kb = entry_file.stat().st_size / 1024.0
        assert idx_kb < 250.0, f"主包 {entry_file.name} 超过 250 kB: {idx_kb:.2f} kB"
        js_files = list((dist_dir / "assets").glob("*.js"))
        wb_chunks = [f for f in js_files if "CollabWhiteboardPanel" in f.name or "CollabRoomDrawer" in f.name or "collabClient" in f.name]
        assert len(wb_chunks) >= 2, f"未检测到独立异步协作分包: {[f.name for f in js_files]}"
        assert "CollabWhiteboardPanel" not in index_html, "白板分包不应静态打入 index.html"
        print(f"  [PASS] 生产构建通过，主入口 {entry_file.name} = {idx_kb:.2f} kB < 250 kB，协作异步分包 = {[f.name for f in wb_chunks]}")

        web_log = open(tmp_dir / "web.log", "w", encoding="utf-8")
        logs.append(web_log)
        web_proc = subprocess.Popen(
            [
                "npx",
                "vite",
                "preview",
                "--host",
                "127.0.0.1",
                "--port",
                str(web_port),
                "--outDir",
                str(dist_dir),
                "--strictPort",
            ],
            cwd=str(WEB_DIR),
            env=build_env,
            stdout=web_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(web_proc)
        wait_http_ok(web_url, "Web Preview")

        with sync_playwright() as p:
            launch_kwargs: dict[str, Any] = {"headless": True}
            if chrome_bin:
                launch_kwargs["executable_path"] = chrome_bin
            browser = p.chromium.launch(**launch_kwargs)

            ctx_a = browser.new_context(viewport={"width": 1440, "height": 900})
            ctx_b = browser.new_context(viewport={"width": 1440, "height": 900})
            page_a = ctx_a.new_page()
            page_b = ctx_b.new_page()

            for label, pg in [("tabA", page_a), ("tabB", page_b)]:
                pg.on("console", lambda m, lbl=label: console_errors.append(f"[{lbl}] {m.text}") if m.type == "error" else None)
                pg.on("pageerror", lambda e, lbl=label: page_errors.append(f"[{lbl}] {e}"))

            # 1. 双独立账号注册登录
            print("=== [1] 双独立浏览器上下文登录工作台 ===")
            ts = int(time.time())
            register_student(page_a, web_url, "小满A", f"collab_a_{ts}@example.com", "CollabPass123!")
            register_student(page_b, web_url, "阿杰B", f"collab_b_{ts}@example.com", "CollabPass123!")
            assert_clean_redlines(page_a, "tabA-workbench")
            assert_clean_redlines(page_b, "tabB-workbench")
            print("  [PASS] 双独立上下文注册登录工作台并展示协同白板/小队会议入口")

            # 2. 小队 6 位邀请码生成与双端入房 + 在线人数同步
            print("=== [2] 验证 6 位邀请码入房、二维码渲染与双端在线状态 ===")
            page_a.get_by_test_id("open-collab-room-btn").click()
            page_a.get_by_test_id("collab-room-drawer").wait_for(state="visible", timeout=10000)
            page_a.get_by_test_id("collab-generate-invite-btn").click()
            page_a.get_by_test_id("collab-invite-code").wait_for(state="visible", timeout=10000)
            invite_code = page_a.get_by_test_id("collab-invite-code").inner_text().strip()
            assert len(invite_code) == 6, f"邀请码不是 6 位: {invite_code}"
            page_a.get_by_test_id("collab-invite-qr").wait_for(state="visible", timeout=5000)

            page_b.get_by_test_id("open-collab-room-btn").click()
            page_b.get_by_test_id("collab-room-drawer").wait_for(state="visible", timeout=10000)
            page_b.get_by_test_id("collab-join-code-input").fill(invite_code)
            page_b.get_by_test_id("collab-join-code-submit").click()
            page_b.get_by_test_id("collab-room-feedback").wait_for(state="visible", timeout=10000)

            # 等待双方在同一个房间内在线人数达到 2
            page_a.wait_for_function(
                """() => {
                  const el = document.querySelector('[data-testid="collab-drawer-online-count"]');
                  return el && el.textContent && el.textContent.includes('2');
                }""",
                timeout=10000,
            )
            page_b.wait_for_function(
                """() => {
                  const el = document.querySelector('[data-testid="collab-drawer-online-count"]');
                  return el && el.textContent && el.textContent.includes('2');
                }""",
                timeout=10000,
            )
            print(f"  [PASS] 6 位邀请码 ({invite_code}) 入房成功，双端实时在线人数 = 2")

            # 3. 房间实时文字讨论双端互通（含 @导师 快捷提及）
            print("=== [3] 验证实时房间聊天双端互通 ===")
            page_a.get_by_test_id("collab-mention-导师").click()
            page_a.get_by_test_id("collab-chat-input").fill("@导师 我们把第 02 站原话整理到白板上了！")
            page_a.get_by_test_id("collab-chat-send-btn").click()

            page_b.wait_for_function(
                """() => {
                  const box = document.querySelector('[data-testid="collab-chat-messages"]');
                  return box && box.textContent && box.textContent.includes('我们把第 02 站原话整理到白板上了');
                }""",
                timeout=8000,
            )

            page_b.get_by_test_id("collab-chat-input").fill("收到！我这就打开白板补充线框草图。")
            page_b.get_by_test_id("collab-chat-send-btn").click()
            page_a.wait_for_function(
                """() => {
                  const box = document.querySelector('[data-testid="collab-chat-messages"]');
                  return box && box.textContent && box.textContent.includes('我这就打开白板补充线框草图');
                }""",
                timeout=8000,
            )
            print("  [PASS] 双标签页实时房间聊天双向互通 100% 通过")

            # 4. 真人语音连麦条渲染与无麦克风优雅降级（0 报错）
            print("=== [4] 验证真人语音连麦与屏幕共享条渲染及无设备优雅降级 ===")
            page_a.get_by_test_id("collab-voice-bar").wait_for(state="visible")
            page_a.get_by_test_id("collab-voice-join-btn").click()
            # 无麦克风或权限未授予时应优雅降级为「仅收听」模式且不抛任何 console/page 错误
            page_a.wait_for_function(
                """() => {
                  const btn = document.querySelector('[data-testid="collab-voice-mute-btn"]');
                  return Boolean(btn && !btn.disabled);
                }""",
                timeout=8000,
            )
            page_a.get_by_test_id("collab-voice-mute-btn").click()
            page_a.get_by_test_id("collab-voice-join-btn").click()  # 离开语音
            print("  [PASS] 语音连麦条渲染、静音切换与无设备优雅降级全绿")

            # 5. 双标签页 Excalidraw 白板挂载 + 模板插入 + Yjs 同步落盘 + 送进造物台
            print("=== [5] 验证双端 Excalidraw 白板挂载、模板 Yjs 同步与送进造物台 ===")
            page_a.get_by_test_id("drawer-open-whiteboard-btn").click()
            page_b.get_by_test_id("drawer-open-whiteboard-btn").click()

            page_a.get_by_test_id("collab-whiteboard-panel").wait_for(state="visible", timeout=20000)
            page_b.get_by_test_id("collab-whiteboard-panel").wait_for(state="visible", timeout=20000)
            page_a.locator(".excalidraw").wait_for(state="visible", timeout=20000)
            page_b.locator(".excalidraw").wait_for(state="visible", timeout=20000)

            page_a.wait_for_function(
                """() => {
                  const s = document.querySelector('[data-testid="collab-wb-sync-status"]');
                  return s && s.classList.contains('is-synced');
                }""",
                timeout=10000,
            )
            page_b.wait_for_function(
                """() => {
                  const s = document.querySelector('[data-testid="collab-wb-sync-status"]');
                  return s && s.classList.contains('is-synced');
                }""",
                timeout=10000,
            )

            # User A 插入「六站便签墙」模板，验证通知与服务端 Yjs 状态落盘
            page_a.get_by_test_id("wb-tpl-six-stations").click()
            page_a.get_by_test_id("collab-wb-notice").wait_for(state="visible", timeout=8000)
            page_a.wait_for_timeout(600)

            # 从服务端校验房间状态包含已同步图元和聊天记录
            room_id_text = page_a.evaluate(
                """() => {
                  const txt = document.querySelector('[data-testid="collab-entry-bar"]')?.textContent || '';
                  const m = txt.match(/房间\\s+([a-zA-Z0-9_-]+)/);
                  return m ? m[1] : '';
                }"""
            )
            assert room_id_text, "未获取到房间 ID"
            st_state, room_state = http_json(f"{tutor_url}/api/tutor/collab/rooms/{room_id_text}/state")
            assert st_state == 200, f"获取房间状态失败: {st_state} {room_state}"
            assert room_state["snapshot_meta"]["element_count"] > 0, f"Yjs 白板图元未同步至服务端: {room_state}"
            assert len(room_state["messages"]) >= 2, f"聊天记录未持久化: {room_state}"
            print(
                f"  [PASS] 双端 Excalidraw 挂载与 Yjs 实时同步通过 (room={room_id_text}, "
                f"elements={room_state['snapshot_meta']['element_count']}, messages={len(room_state['messages'])})"
            )

            # User A 一键把白板草图送进造物台
            page_a.get_by_test_id("wb-send-to-buildbench-btn").click()
            page_a.get_by_test_id("build-bench-page").wait_for(state="visible", timeout=15000)
            page_a.get_by_test_id("buildbench-whiteboard-sketch-preview").wait_for(state="visible", timeout=10000)
            print("  [PASS] 白板导出 PNG 并直达造物台 sketch-to-layout 联动成功")

            # 6. 中英文双语切换验证（含白板工具栏与小队抽屉）
            print("=== [6] 验证中英文双语无缝切换与无违禁文案 ===")
            page_b.get_by_test_id("wb-close-btn").click()
            page_b.get_by_test_id("locale-toggle-btn").click()
            assert "Whiteboard" in page_b.get_by_test_id("open-collab-whiteboard-btn").inner_text()
            assert "Team Room" in page_b.get_by_test_id("open-collab-room-btn").inner_text()
            page_b.get_by_test_id("open-collab-room-btn").click()
            page_b.get_by_test_id("collab-room-drawer").wait_for(state="visible", timeout=8000)
            assert "Join Voice" in page_b.get_by_test_id("collab-voice-join-btn").inner_text()
            assert "Share Screen" in page_b.get_by_test_id("collab-screen-share-btn").inner_text()
            assert_clean_redlines(page_b, "tabB-en-drawer")
            print("  [PASS] 中英文双语切换与红线检查全绿")

            ctx_a.close()
            ctx_b.close()
            browser.close()

        assert not console_errors, f"检测到前端 console.error: {console_errors}"
        assert not page_errors, f"检测到前端 pageerror: {page_errors}"
        print("\n=== ALL D13 COLLAB WHITEBOARD E2E CHECKS PASSED (0 console errors, 0 page errors) ===")
    finally:
        for proc in procs:
            try:
                proc.terminate()
                proc.wait(timeout=5)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        for fh in logs:
            try:
                fh.close()
            except Exception:
                pass
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
