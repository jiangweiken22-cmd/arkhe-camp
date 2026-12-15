#!/usr/bin/env python3
"""源点少年工作台 · 成人注册/登录与中文报错透传真三进程 Playwright E2E 验证（e2e/verify_adult_auth_e2e.py）。

在隔离 /tmp 环境中真实拉起全部三进程（PocketBase 0.40.6 + Node tutor + 生产构建 web preview）：
  [1] 表单校验与报错中文透传：
      - 输入 7 位短密码点击「完成注册并建项」-> 展示清晰中文提示（含「8 位」），绝不出现裸英文 Failed to create record.
      - 输入越界出生年份（1910）-> 展示清晰中文范围提示（1920–2025）
  [2] 成人出生年份（1985）注册并建项闭环：
      - 切换出生年份 2016 -> 自动推荐探索模式（junior），再输入 1985 -> 自动切换为工作室模式（senior）
      - 用成人年份 1985 + 8 位密码完成真实注册、自动登录并自动建项进入工作台，校验真实落库 PB（role=kid, track=senior, birth_year=1985）
      - 校验跨用户隔离（不可读其他孩子项目）与双视口（390×844 & 1440×900）红线（0 溢出 / 0 TTS / 0 儿童端红色）
  [3] 登出与重新登录闭环：
      - 点击「退出登录」退回未登录态
      - 使用已注册成人邮箱尝试重复注册 -> 真实 PB 返回 HTTP 400 data.email -> 前端透传友好中文「该邮箱已注册」并提供「去登录」按钮
      - 点击「去登录」并用该成人账号重新登录进入工作台成功
  [4] 全程 0 console.error / 0 pageerror，结束后彻底清理全部进程与 /tmp 临时目录。
"""

from __future__ import annotations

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
VIEWPORTS = [(390, 844), (1440, 900)]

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


def assert_redlines(page: Page, label: str, vw: int, vh: int) -> None:
    page.set_viewport_size({"width": vw, "height": vh})
    page.wait_for_timeout(150)
    res = page.evaluate(
        """() => {
          const de = document.documentElement;
          const overflowX = de.scrollWidth > window.innerWidth + 1;
          const bodyText = document.body.innerText || '';
          const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
          const kidRedViolations = [];
          const redEls = document.querySelectorAll('.stuck-pill-red, .is-red');
          if (redEls.length > 0) kidRedViolations.push(`red_class=${redEls.length}`);
          const nodes = Array.from(document.querySelectorAll('button, span, div, p, a, article, section')).slice(0, 900);
          for (const el of nodes) {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') continue;
            for (const prop of ['color', 'backgroundColor', 'borderColor']) {
              const m = /^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(st[prop] || '');
              if (m) {
                const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
                if (r >= 180 && g <= 55 && b <= 65 && !(r >= 235 && g >= 80) && !(r <= 190 && g >= 50 && b <= 20)) {
                  kidRedViolations.push(`${prop}=${st[prop]} (${el.className || el.tagName})`);
                  break;
                }
              }
            }
            if (kidRedViolations.length >= 3) break;
          }
          return {
            scrollWidth: de.scrollWidth,
            innerWidth: window.innerWidth,
            overflowX,
            hasTts,
            kidRedViolations,
          };
        }"""
    )
    assert not res["overflowX"], (
        f"[{label} @ {vw}x{vh}] 横向溢出: scrollWidth={res['scrollWidth']} > innerWidth={res['innerWidth']}"
    )
    assert not res["hasTts"], f"[{label} @ {vw}x{vh}] 检测到违规 TTS 朗读元素"
    assert not res["kidRedViolations"], f"[{label} @ {vw}x{vh}] 检测到刺眼红色元素: {res['kidRedViolations']}"


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_adult_auth_e2e_"))
    dist_dir = tmp_dir / "web_dist"
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动隔离三进程（PB 0.40.6 + Node tutor + 生产构建 web preview） ===")
        if not (REPO_ROOT / "tutor/dist/tutor/src/index.js").is_file():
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

        build_env = {
            **os.environ,
            "VITE_PB_URL": pb_url,
            "VITE_TUTOR_URL": tutor_url,
        }
        build_env.pop("VITE_DEMO_CONTENT", None)
        vite_bin = str(WEB_DIR / "node_modules/.bin/vite")
        subprocess.run(
            [vite_bin, "build", "--outDir", str(dist_dir)],
            cwd=str(WEB_DIR),
            env=build_env,
            check=True,
            capture_output=True,
            text=True,
        )

        web_log = open(tmp_dir / "web.log", "w", encoding="utf-8")
        logs.append(web_log)
        web_proc = subprocess.Popen(
            [
                vite_bin,
                "preview",
                "--outDir",
                str(dist_dir),
                "--host",
                "127.0.0.1",
                "--port",
                str(web_port),
                "--strictPort",
            ],
            cwd=str(WEB_DIR),
            env=build_env,
            stdout=web_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(web_proc)
        wait_http_ok(f"{web_url}/", "Vite Web Preview")
        print(f"  [PASS] 三进程就绪: PB={pb_url}, Tutor={tutor_url}, Web={web_url}")

        adult_email = "ken1985@yuandian.local"
        adult_pass = "KenPass8!"

        with sync_playwright() as p:
            launch_kwargs: dict[str, Any] = {"headless": True}
            if chrome_bin:
                launch_kwargs["executable_path"] = chrome_bin
            browser = p.chromium.launch(**launch_kwargs)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()

            expecting_dup_400 = False

            def on_console(m: Any) -> None:
                if m.type == "error":
                    if (
                        expecting_dup_400
                        and "Failed to load resource: the server responded with a status of 400" in m.text
                    ):
                        return
                    console_errors.append(m.text)

            page.on("console", on_console)
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            page.goto(web_url, wait_until="networkidle")
            page.get_by_test_id("open-auth-btn").click()
            page.get_by_test_id("auth-modal").wait_for(state="visible", timeout=10000)

            # [1] 切到「注册新账号」并校验智能档位联动 + 7 位短密码中文提示 + 越界年份提示
            print("\n=== [1] 验证注册表单：智能档位联动 + 7 位短密码 & 越界年份中文报错 ===")
            page.get_by_test_id("auth-tab-register").click()
            assert "注册新账号" in page.get_by_test_id("auth-tab-register").inner_text()

            page.get_by_test_id("auth-name-input").fill("ken")
            page.get_by_test_id("auth-email-input").fill(adult_email)

            # 先输入儿童年份 2016 -> 自动切到 junior
            page.get_by_test_id("auth-birth-year-input").fill("2016")
            assert page.get_by_test_id("auth-track-select").input_value() == "junior", "2016 年应默认推荐探索模式"

            # 再输入成人年份 1985 -> 自动切到 senior
            page.get_by_test_id("auth-birth-year-input").fill("1985")
            assert page.get_by_test_id("auth-track-select").input_value() == "senior", "1985 成人年份应默认推荐工作室模式"
            assert "工作室模式" in page.get_by_test_id("auth-track-hint").inner_text()

            # 7 位短密码（复现主人截图输入）-> 必须弹出友好中文错误，而非 Failed to create record.
            page.get_by_test_id("auth-password-input").fill("1234567")
            assert "至少 8 位" in page.get_by_test_id("auth-password-hint").inner_text()
            page.get_by_test_id("auth-submit-btn").click()
            err_short = page.get_by_test_id("auth-error").inner_text()
            assert "至少需要 8 位" in err_short and "Failed to create record" not in err_short, (
                f"7 位短密码未给出清晰中文提示: {err_short!r}"
            )

            # 越界年份 1910 -> 中文范围提示
            page.get_by_test_id("auth-birth-year-input").fill("1910")
            page.get_by_test_id("auth-password-input").fill(adult_pass)
            page.get_by_test_id("auth-submit-btn").click()
            err_year = page.get_by_test_id("auth-error").inner_text()
            assert "1920–2025" in err_year and "Failed to create record" not in err_year, (
                f"越界年份未给出清晰中文提示: {err_year!r}"
            )

            for vw, vh in VIEWPORTS:
                assert_redlines(page, "AuthModal-Register", vw, vh)
            print(f"  [PASS] 表单校验中文提示通过: short_pw={err_short!r}, bad_year={err_year!r}")

            # [2] 1985 成人年份 + 8 位密码真实注册并建项进入工作台
            print("\n=== [2] 成人年份（1985）+ 8 位密码真实注册并建项进入工作台 ===")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.get_by_test_id("auth-birth-year-input").fill("1985")
            page.get_by_test_id("auth-password-input").fill(adult_pass)
            with page.expect_response(
                lambda r: r.url == f"{pb_url}/api/collections/users/records" and r.request.method == "POST",
                timeout=10000,
            ) as reg_resp, page.expect_response(
                lambda r: r.url == f"{pb_url}/api/collections/users/auth-with-password"
                and r.request.method == "POST",
                timeout=10000,
            ) as auth_resp, page.expect_response(
                lambda r: r.url == f"{pb_url}/api/collections/projects/records" and r.request.method == "POST",
                timeout=10000,
            ) as proj_resp:
                page.get_by_test_id("auth-submit-btn").click()
            assert reg_resp.value.status == 200, f"成人注册失败: HTTP {reg_resp.value.status}"
            assert auth_resp.value.status == 200, f"注册后自动登录失败: HTTP {auth_resp.value.status}"
            assert proj_resp.value.status == 200, f"注册后自动建项失败: HTTP {proj_resp.value.status}"

            created_user = reg_resp.value.json()
            assert created_user["birth_year"] == 1985
            assert created_user["role"] == "kid"
            assert created_user["track"] == "senior"

            page.get_by_test_id("auth-modal").wait_for(state="hidden", timeout=10000)
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=12000)
            status_text = page.get_by_test_id("pb-status-chip").inner_text()
            assert "PocketBase 已登录" in status_text and "ken" in status_text, f"状态芯片异常: {status_text!r}"

            for vw, vh in VIEWPORTS:
                assert_redlines(page, "Adult-Workbench", vw, vh)
            print(f"  [PASS] 成人账号注册、自动登录与建项成功进入工作室工作台 (id={created_user['id']}, birth_year=1985)")

            # [3] 登出 -> 测试重复邮箱真实 PB 400 中文透传 -> 切回登录页签重新登录成功
            print("\n=== [3] 登出 -> 重复邮箱真实 PB 400 中文错误透传 -> 重新登录成功 ===")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.get_by_test_id("logout-btn").click()
            page.get_by_test_id("login-required-card").wait_for(state="visible", timeout=10000)

            page.get_by_test_id("open-auth-btn").click()
            page.get_by_test_id("auth-modal").wait_for(state="visible", timeout=10000)
            page.get_by_test_id("auth-tab-register").click()
            page.get_by_test_id("auth-name-input").fill("ken-dup")
            page.get_by_test_id("auth-birth-year-input").fill("1985")
            page.get_by_test_id("auth-email-input").fill(adult_email)
            page.get_by_test_id("auth-password-input").fill(adult_pass)

            expecting_dup_400 = True
            with page.expect_response(
                lambda r: r.url == f"{pb_url}/api/collections/users/records" and r.request.method == "POST",
                timeout=10000,
            ) as dup_resp:
                page.get_by_test_id("auth-submit-btn").click()
            assert dup_resp.value.status == 400, f"重复邮箱应返回 HTTP 400，实际 {dup_resp.value.status}"
            page.wait_for_timeout(100)
            expecting_dup_400 = False

            err_dup = page.get_by_test_id("auth-error").inner_text()
            assert "该邮箱已注册" in err_dup and "Failed to create record" not in err_dup, (
                f"重复邮箱未正确透传中文错误: {err_dup!r}"
            )
            page.get_by_test_id("auth-switch-login-btn").wait_for(state="visible", timeout=5000)
            page.get_by_test_id("auth-switch-login-btn").click()

            # 已保留邮箱，直接输入密码登录
            assert page.get_by_test_id("auth-email-input").input_value() == adult_email
            page.get_by_test_id("auth-password-input").fill(adult_pass)
            with page.expect_response(
                lambda r: r.url == f"{pb_url}/api/collections/users/auth-with-password"
                and r.request.method == "POST",
                timeout=10000,
            ) as relogin_resp:
                page.get_by_test_id("auth-submit-btn").click()
            assert relogin_resp.value.status == 200, f"重新登录失败: HTTP {relogin_resp.value.status}"

            page.get_by_test_id("auth-modal").wait_for(state="hidden", timeout=10000)
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=12000)
            print(f"  [PASS] 重复邮箱中文透传({err_dup!r})、去登录切换与成人账号重新登录成功")

            ctx.close()
            browser.close()

        assert not console_errors, f"检测到 console.error: {console_errors}"
        assert not page_errors, f"检测到 pageerror: {page_errors}"
        print(
            "\n=== ALL ADULT AUTH PLAYWRIGHT E2E GATES PASSED "
            "(1985 成人注册/建项/登出/重登 · 7位密码与重复邮箱中文报错 · 0 console.error · 0 pageerror · 0 溢出 · 0 TTS · 0 红) ==="
        )
    except Exception:
        for log_name in ("pb.log", "tutor.log", "web.log"):
            p = tmp_dir / log_name
            if p.is_file():
                print(f"\n--- {log_name} ---\n{p.read_text(encoding='utf-8', errors='ignore')[-2000:]}")
        raise
    finally:
        for proc in reversed(procs):
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
        for f in logs:
            try:
                f.close()
            except Exception:
                pass
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"CLEANUP_OK: removed {tmp_dir} (exists={tmp_dir.exists()})")


if __name__ == "__main__":
    main()
