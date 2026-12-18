#!/usr/bin/env python3
"""ArkheCamp D12 Track 2 · 全站中英双语 + 成人工作坊 + 24座靶场 + 12个月多币种现金流 + PII脱敏 + 代码透视镜契约 全栈 Playwright E2E 验证脚本。"""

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
import urllib.request
from datetime import datetime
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
VIEWPORTS = [(1440, 900), (390, 844)]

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


def assert_redlines(page: Page, label: str) -> None:
    for vw, vh in VIEWPORTS:
        page.set_viewport_size({"width": vw, "height": vh})
        page.wait_for_timeout(140)
        res = page.evaluate(
            """() => {
              const de = document.documentElement;
              const overflowX = de.scrollWidth > window.innerWidth + 1;
              const bodyText = document.body.innerText || '';
              const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
              const forbidden = ['AI教育出海', 'OPC辅助', '跨境咨询', '远程教学'].filter(t => bodyText.includes(t));
              const redEls = document.querySelectorAll('.stuck-pill-red, .is-red');
              return { scrollWidth: de.scrollWidth, innerWidth: window.innerWidth, overflowX, hasTts, forbidden, redCount: redEls.length };
            }"""
        )
        assert not res["overflowX"], f"[{label}@{vw}x{vh}] 横向溢出: {res}"
        assert not res["hasTts"], f"[{label}@{vw}x{vh}] 出现禁止的 TTS 朗读元素"
        assert not res["forbidden"], f"[{label}@{vw}x{vh}] 出现禁止的内部运营术语: {res['forbidden']}"
        assert res["redCount"] == 0, f"[{label}@{vw}x{vh}] 学员端出现红灯样式: {res}"
    page.set_viewport_size({"width": 1440, "height": 900})


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d12_web_e2e_"))
    dist_dir = tmp_dir / "web_dist"
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动隔离三进程（PB 0.40.6 + Node tutor + 生产构建 web preview） ===")
        if not (REPO_ROOT / "tutor/dist/tutor/src/index.js").is_file():
            subprocess.run(["npm", "ci"], cwd=str(REPO_ROOT / "tutor"), check=True)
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

        # 验证 bundle 门禁（从 index.html 精确识别主入口脚本，排除 Excalidraw/Mermaid 异步懒加载分包）
        index_html = (dist_dir / "index.html").read_text(encoding="utf-8")
        m_entry = re.search(r'<script[^>]+src="/assets/(index-[^"]+\.js)"', index_html)
        assert m_entry, f"未在 index.html 找到主入口 script: {index_html}"
        entry_file = dist_dir / "assets" / m_entry.group(1)
        idx_kb = entry_file.stat().st_size / 1024.0
        assert idx_kb < 250.0, f"index chunk 超过 250 kB: {idx_kb:.2f} kB"
        print(f"  [PASS] 生产构建通过，主包 {entry_file.name} = {idx_kb:.2f} kB < 250 kB")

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
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: page_errors.append(str(e)))

            # ==================== 1. 外部回执页一键中英切换 + 禁止假语音原话 ====================
            print("=== [1] 验证外部扫码回执页一键中英切换 & 移除假语音回退 ===")
            page.goto(f"{web_url}/receipt/demo-receipt-u1", wait_until="networkidle")
            page.get_by_test_id("receipt-public-page").wait_for(state="visible")
            page.get_by_test_id("receipt-locale-toggle-btn").click()
            assert "Thank you for helping" in page.get_by_test_id("receipt-greeting").inner_text()
            # 点击语音输入：无麦克风时绝不能塞假原话
            page.get_by_test_id("receipt-asr-btn").click()
            assert page.get_by_test_id("receipt-quote-input").input_value() == "", "无麦克风时违规写入了假原话"
            page.get_by_test_id("receipt-voice-hint").wait_for(state="visible")
            page.get_by_test_id("receipt-choose-confirm").click()
            page.get_by_test_id("receipt-quote-input").fill("Yes, we talked and I would try it!")
            page.get_by_test_id("receipt-want-4").click()
            page.get_by_test_id("receipt-submit-confirm-btn").click()
            page.get_by_test_id("receipt-thanks-state").wait_for(state="visible")
            assert_redlines(page, "receipt-en")
            print("  [PASS] 外部回执页英文一键切换、无假语音原话、英文核销全绿")

            # ==================== 2. 12 岁归属修复 + 成人工作坊注册 + 中英文无缝切换 ====================
            print("=== [2] 验证 12 岁 B 轨归属修复、成人工作坊注册与全站中英切换 ===")
            page.goto(web_url, wait_until="networkidle")
            # 切回中文验证默认注册逻辑
            if "中文 / EN" in page.get_by_test_id("locale-toggle-btn").inner_text():
                page.get_by_test_id("locale-toggle-btn").click()
            page.get_by_test_id("open-auth-btn").click()
            page.get_by_test_id("auth-tab-register").click()

            # 校验 2016 (10岁) -> junior，2014 (12岁) -> senior（修复12岁归属错位）
            page.get_by_test_id("auth-birth-year-input").fill("2016")
            assert page.get_by_test_id("auth-track-select").input_value() == "junior", "10岁应归属A轨(junior)"
            page.get_by_test_id("auth-birth-year-input").fill("2014")
            assert page.get_by_test_id("auth-track-select").input_value() == "senior", "12岁应归属B轨(senior)"

            # 点击成人工作坊入口注册（无需监护人/年级）
            page.get_by_test_id("auth-mode-adult").click()
            adult_email = f"adult_d12_{int(time.time())}@example.com"
            page.get_by_test_id("auth-name-input").fill("Alex Adult")
            page.get_by_test_id("auth-email-input").fill(adult_email)
            page.get_by_test_id("auth-password-input").fill("AdultPass123!")
            page.get_by_test_id("auth-submit-btn").click()
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=15000)
            assert page.get_by_test_id("audience-mode-switcher").input_value() == "adult"

            # 测试一键英文切换 + 刷新持久化
            page.get_by_test_id("locale-toggle-btn").click()
            assert "Workbench" in page.get_by_test_id("nav-workbench").inner_text()
            assert "Project Portfolio" in page.get_by_test_id("nav-portfolio").inner_text()
            page.reload(wait_until="networkidle")
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=15000)
            assert "Workbench" in page.get_by_test_id("nav-workbench").inner_text(), "英文偏好未持久化"
            # 切回中文继续
            page.get_by_test_id("locale-toggle-btn").click()
            assert "工作台" in page.get_by_test_id("nav-workbench").inner_text()
            assert_redlines(page, "adult-workbench")
            print("  [PASS] 12岁归属修复、成人工作坊注册、全站中英文无缝切换与持久化全绿")

            # ==================== 3. U4 PII 隐私前置扫描与一键脱敏拦截 ====================
            print("=== [3] 验证 U4 隐私脱敏前置扫描与 AI 导师拦截 ===")
            mentor_input = page.get_by_test_id("explain-input")
            mentor_input.fill("受访者姓名：张三，手机号 13812345678，邮箱 zhangsan@example.com")
            page.get_by_test_id("pii-mentor-guard-banner").wait_for(state="visible")
            page.get_by_test_id("explain-send-btn").click()
            page.get_by_test_id("explain-error").wait_for(state="visible")
            assert "脱敏" in page.get_by_test_id("explain-error").inner_text()
            page.get_by_test_id("pii-mentor-redact-btn").click()
            redacted_val = mentor_input.input_value()
            assert "13812345678" not in redacted_val and "zhangsan@example.com" not in redacted_val
            assert "[已脱敏手机号]" in redacted_val and "[已脱敏邮箱]" in redacted_val
            print("  [PASS] U4 PII 隐私扫描拦截与一键脱敏全绿")

            # ==================== 4. 通用微工具、大纲导航与班期加入 ====================
            print("=== [4] 验证通用微工具（三问复盘卡）与大纲/班期邀请码 ===")
            page.get_by_test_id("micro-tools-toggle-btn").click()
            page.get_by_test_id("micro-tool-tab-review").click()
            page.get_by_test_id("reflection-missed-input").fill("今天只访谈了2人，少1位陌生用户")
            page.get_by_test_id("reflection-why-input").fill("前期脚本太长导致对方不耐烦")
            page.get_by_test_id("reflection-next-input").fill("明早精简成3个过往行为问题")
            page.get_by_test_id("reflection-save-btn").click()

            page.get_by_test_id("syllabus-toggle-btn").click()
            page.get_by_test_id("cohort-join-input").fill("ARKHE-2026-S1")
            page.get_by_test_id("cohort-join-btn").click()
            assert "ARKHE-2026-S1" in page.get_by_test_id("active-cohort-badge").inner_text()
            print("  [PASS] 三问复盘卡与大纲班期邀请码全绿")

            # ==================== 5. 第④站 4周留存曲线 + 真提交门禁与环线绕回 & 第⑤站 12个月三情景多币种现金流与止损滑块 ====================
            print("=== [5] 验证第④站 4 周留存、提交门禁环线绕回与第⑤站 12 个月三情景多币种现金流沙盘 ===")
            # 切到第 4 站
            page.get_by_test_id("metro-station-btn-4").click()
            page.get_by_test_id("create-v1-btn").click()
            page.get_by_test_id("station4-retention-cohort-card").wait_for(state="visible", timeout=10000)
            page.get_by_test_id("retention-curve-svg").wait_for(state="visible")

            # 验证提交门禁与自动环线绕回指引（未填必填段与无证据时禁止直接提交）
            page.get_by_test_id("submit-work-btn").click()
            page.get_by_test_id("submit-gate-alert").wait_for(state="visible", timeout=5000)
            page.get_by_test_id("loopback-guide-banner").wait_for(state="visible", timeout=5000)

            # 切到第 5 站
            page.get_by_test_id("metro-station-btn-5").click()
            page.get_by_test_id("create-v1-btn").click()
            page.get_by_test_id("cashflow-sandbox").wait_for(state="visible", timeout=10000)
            page.get_by_test_id("cashflow-currency-select").select_option("USD")
            assert "$" in page.get_by_test_id("cashflow-stoploss-value").inner_text()
            page.get_by_test_id("cashflow-scenario-pessimistic").click()
            page.get_by_test_id("cashflow-stoploss-slider").fill("200")
            page.get_by_test_id("cashflow-stoploss-slider").dispatch_event("change")
            page.get_by_test_id("cashflow-owner-input").fill("Alex Adult")
            page.get_by_test_id("cashflow-12m-table").wait_for(state="visible")
            page.get_by_test_id("arkheos-handoff-card").wait_for(state="visible")
            assert_redlines(page, "station5-cashflow")
            print("  [PASS] 第④站 4周留存/提交门禁环线绕回与第⑤站 12个月三情景多币种现金流/止损滑块/ArkheOS 桥接全绿")

            # ==================== 6. AI 造物台：反黑盒代码透视镜真后端联调 + Builds 刷新持久化 + 24座靶场解锁 ====================
            print("=== [6] 验证反黑盒代码透视镜后端契约适配、PB builds 持久化与 24 座故障靶场全解锁 ===")
            page.get_by_test_id("nav-build").click()
            page.get_by_test_id("build-bench-page").wait_for(state="visible", timeout=10000)
            page.get_by_test_id("build-tab-prototype").click()

            # 生成原型 v1
            page.get_by_test_id("generate-proto-btn").click()
            page.get_by_test_id("build-sandbox-iframe").wait_for(state="visible", timeout=10000)

            # 调用反黑盒代码透视镜 -> 断言真实调用 /api/tutor/build/explain-code 并渲染后端动态改变量挑战
            with page.expect_response(
                lambda r: r.url.endswith("/build/explain-code") and r.request.method == "POST",
                timeout=10000,
            ) as xray_resp:
                page.get_by_test_id("explain-code-btn").click()
            assert xray_resp.value.status == 200
            page.get_by_test_id("explain-code-layers").wait_for(state="visible", timeout=10000)
            assert "后端实时解析引擎" in page.get_by_test_id("xray-source-badge").inner_text()
            page.get_by_test_id("pred-target-variable").wait_for(state="visible")

            # 验证故障靶场全量解锁（默认 seed 发布 22 座，突破旧 3/6 截断；全量发布 24 座后 24 座全部展示）
            page.get_by_test_id("build-tab-range").click()
            page.get_by_test_id("fault-range").wait_for(state="visible")
            total_text = page.get_by_test_id("fault-range-total-count").inner_text()
            range_btns = page.locator('[data-testid="fault-range-list"] button').count()
            assert range_btns >= 22, f"未突破旧 3/6 靶场截断: {total_text} (btns={range_btns})"
            # 将 seed.py 故意留作审定测试的 2 座靶场也发布，验证全量 24 座无上限展示
            st_lr, lr_data = http_json(
                f"{pb_url}/api/collections/content_items/records?perPage=200&filter=content_type%3D%22range%22",
                "GET",
                token=su_tok,
            )
            assert st_lr == 200
            for item in lr_data.get("items", []):
                if item.get("status") != "published":
                    st_up, _ = http_json(
                        f"{pb_url}/api/collections/content_items/records/{item['id']}",
                        "PATCH",
                        {"status": "published"},
                        token=su_tok,
                    )
                    assert st_up == 200
            page.reload(wait_until="networkidle")
            page.get_by_test_id("nav-build").click()
            page.get_by_test_id("build-tab-range").click()
            page.get_by_test_id("fault-range").wait_for(state="visible")
            expected_ranges = len(list((REPO_ROOT / "content/ranges").glob("*.json")))
            assert expected_ranges >= 24, f"content/ranges 数量不足 24: {expected_ranges}"
            total_text_24 = page.get_by_test_id("fault-range-total-count").inner_text()
            range_btns_24 = page.locator('[data-testid="fault-range-list"] button').count()
            assert str(expected_ranges) in total_text_24 and range_btns_24 == expected_ranges, (
                f"未解锁全部 {expected_ranges} 座靶场: {total_text_24} ({range_btns_24})"
            )
            page.get_by_test_id("export-debugging-pass-btn").click()
            page.get_by_test_id("debugging-pass-notice").wait_for(state="visible")

            # 验证 builds 刷新持久化（已历经 reload，绝不退回 v0）
            page.get_by_test_id("nav-portfolio").click()
            page.get_by_test_id("portfolio-page").wait_for(state="visible", timeout=10000)
            ai_ledger_text = page.get_by_test_id("portfolio-ledger-ai").inner_text()
            assert "v0" not in ai_ledger_text, f"刷新后原型版本退化为 v0: {ai_ledger_text}"

            # ==================== 7. Portfolio 动态元数据 + 5级成长镜子 + 只读免登录分享链接 ====================
            print("=== [7] 验证作品集动态日期/导师、5 级成长镜子与只读分享链接 ===")
            expected_ym = f"{datetime.now().year}.{datetime.now().month:02d}"
            assert page.get_by_test_id("portfolio-date-label").inner_text().strip() == expected_ym
            assert "周老师" not in page.get_by_test_id("portfolio-mentor-meta").inner_text()
            page.get_by_test_id("growth-mirror-card").wait_for(state="visible")
            page.get_by_test_id("portfolio-reflections-section").wait_for(state="visible")

            # 生成只读分享链接并在全新无登录态上下文打开验证
            page.get_by_test_id("portfolio-share-link-btn").click()
            share_url = page.get_by_test_id("portfolio-share-url-input").input_value()
            assert "share_portfolio=" in share_url
            anon_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            anon_page = anon_ctx.new_page()
            anon_page.goto(share_url, wait_until="networkidle")
            anon_page.get_by_test_id("portfolio-readonly-banner").wait_for(state="visible", timeout=10000)
            anon_ctx.close()
            assert_redlines(page, "portfolio-page")
            print("  [PASS] 作品集动态元数据、builds 持久化、5级成长镜子与免登录只读分享全绿")

            # ==================== 8. 导师台回执豁免真实 PATCH PB evidence 持久化 + 5级成长镜子 ====================
            print("=== [8] 验证导师台回执豁免落库 PB evidence 与 5 级成长镜子 ===")
            mentor_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            mentor_page = mentor_ctx.new_page()
            mentor_page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            mentor_page.on("pageerror", lambda e: page_errors.append(str(e)))
            mentor_page.goto(web_url, wait_until="networkidle")
            mentor_page.get_by_test_id("open-auth-btn").click()
            mentor_page.get_by_test_id("auth-email-input").fill("mentor1@yuandian.local")
            mentor_page.get_by_test_id("auth-password-input").fill("MentorPass123!")
            mentor_page.get_by_test_id("auth-submit-btn").click()
            mentor_page.get_by_test_id("mentor-desk-page").wait_for(state="visible", timeout=15000)
            mentor_page.get_by_test_id("growth-mirror-card").wait_for(state="visible", timeout=10000)
            exempt_reason = "线下受访老人无智能手机，已现场核验"
            mentor_page.get_by_test_id("mentor-exempt-reason-input").fill(exempt_reason)
            with mentor_page.expect_response(
                lambda r: "/api/collections/evidence/records/" in r.url and r.request.method == "PATCH",
                timeout=10000,
            ) as patch_resp:
                mentor_page.get_by_test_id("mentor-exempt-receipt-btn").click()
            assert patch_resp.value.status == 200, f"PB evidence PATCH 失败: {patch_resp.value.status}"
            mentor_page.get_by_test_id("mentor-exempt-persisted-badge").wait_for(state="visible", timeout=5000)
            # 刷新导师台确认豁免从 PB 恢复
            mentor_page.reload(wait_until="networkidle")
            mentor_page.get_by_test_id("mentor-desk-page").wait_for(state="visible", timeout=15000)
            assert exempt_reason in mentor_page.get_by_test_id("mentor-exempt-persisted-badge").inner_text()
            mentor_ctx.close()
            print("  [PASS] 导师台回执豁免真实 PATCH 落库 PB 并跨刷新持久化全绿")

            browser.close()

        assert not console_errors, f"出现 console.error: {console_errors}"
        assert not page_errors, f"出现 pageerror: {page_errors}"
        print("\n=== ALL D12 TRACK 2 FULLSTACK PLAYWRIGHT E2E CHECKS PASSED (0 errors) ===")
    finally:
        for pr in procs:
            if pr.poll() is None:
                pr.terminate()
                try:
                    pr.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    pr.kill()
        for lg in logs:
            try:
                lg.close()
            except Exception:
                pass
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
