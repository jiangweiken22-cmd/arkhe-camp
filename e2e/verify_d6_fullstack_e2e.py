#!/usr/bin/env python3
"""源点少年工作台 · D6 全栈真浏览器 + 真后端 Playwright 终验套件（e2e/verify_d6_fullstack_e2e.py）。

在隔离 /tmp 环境中真实拉起全部三进程（不启用 VITE_DEMO_CONTENT，100% 走真实 PocketBase + Tutor）：
  1. PocketBase 0.40.6（加载 server/pb_hooks/，导入 16 集合 pb_schema.json + 全量 132 份真实内容 + seed.py）
  2. Node/TS 独立导师服务 tutor/
  3. Vite 前台服务 web/（真实环境变量直连上述 PB & Tutor，无离线 Mock 降级）

端到端浏览器实测覆盖：
  [1] 全六站（①..⑥）真实 PocketBase 知识卡与模板渲染
  [2] 模块 A（反讨好顽固度）：推销锁定不升档 -> 过去行为追问升档 -> 复盘态度曲线 + PB 落库核验
  [3] 模块 B（72h 一次性二维码回执）：孩子端生成回执链接 -> 独立 390×844 免登录上下文核销 -> PB 落库 & 孩子端/作品集点亮「真人回执已核验」 -> 二次打开显示已核销
  [4] 模块 C.1–C.4（1v1 真人分身 + 预测锁定与实测校准，0 C.5 入口）：生成分身 -> 原话外问题诚实拒答入待问清单 -> 锁定预测（PB 落库 + 409 防篡改）-> 回填实测渲染预言准确度 SVG 曲线
  [5] 模块 D（AI 造物台 + 真实导入互动讲堂 + 故障靶场 /build/exam + 造原型 /build/generate <iframe sandbox> + 导师台发布 reviewed 讲堂/靶场）
  [6] 390×844 & 1440×900 双尺寸全程 0 console.error、0 pageerror、0 水平溢出、0 TTS 朗读、孩子端 0 红色、0 C.5 入口
"""

from __future__ import annotations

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


def assert_redlines(
    page: Page,
    label: str,
    viewport_w: int,
    viewport_h: int,
    *,
    is_kid_view: bool = True,
) -> None:
    page.set_viewport_size({"width": viewport_w, "height": viewport_h})
    page.wait_for_timeout(160)
    res = page.evaluate(
        """(isKidView) => {
          const de = document.documentElement;
          const overflowX = de.scrollWidth > de.clientWidth + 1;
          const bodyText = document.body.innerText || '';
          const hasTtsText = bodyText.includes('朗读');
          const hasTtsAttr = Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
          const hasC5 = bodyText.includes('焦点小组');
          let kidRedViolations = [];
          if (isKidView) {
            // 检查孩子端不允许出现红灯/红色告警 class 或纯红文字/背景
            const redEls = document.querySelectorAll('.stuck-pill-red, .is-red');
            if (redEls.length > 0) {
              kidRedViolations.push(`red_class_count=${redEls.length}`);
            }
            const visibleNodes = Array.from(document.querySelectorAll('button, span, div, p, a')).slice(0, 600);
            for (const el of visibleNodes) {
              const style = getComputedStyle(el);
              if (style.display === 'none' || style.visibility === 'hidden') continue;
              for (const prop of ['color', 'backgroundColor']) {
                const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(style[prop] || '');
                if (m) {
                  const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
                  // 严禁告警纯红（区别于品牌橙 #FF5B1F = rgb(255,91,31)）
                  if (r >= 180 && g <= 55 && b <= 65 && !(r >= 235 && g >= 80)) {
                    kidRedViolations.push(`${prop}=${style[prop]}`);
                    break;
                  }
                }
              }
              if (kidRedViolations.length >= 3) break;
            }
          }
          return {
            scrollWidth: de.scrollWidth,
            clientWidth: de.clientWidth,
            overflowX,
            hasTtsText,
            hasTtsAttr,
            hasC5,
            kidRedViolations,
          };
        }""",
        is_kid_view,
    )
    assert not res["overflowX"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 发生水平溢出: "
        f"scrollWidth={res['scrollWidth']} > clientWidth={res['clientWidth']}"
    )
    assert not res["hasTtsText"] and not res["hasTtsAttr"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 检测到违规朗读（TTS）按钮: {res}"
    )
    assert not res["hasC5"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 检测到违规 C.5 多分身/焦点小组文案: {res}"
    )
    if is_kid_view:
        assert not res["kidRedViolations"], (
            f"[{label} @ {viewport_w}x{viewport_h}] 孩子端检测到违规红色元素: {res['kidRedViolations']}"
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
    assert resp_info.value.status == 200, f"PB 登录失败 ({email}): HTTP {resp_info.value.status}"
    page.get_by_test_id("auth-modal").wait_for(state="hidden", timeout=10000)


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d6_fullstack_e2e_"))
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动隔离 D6 全栈三进程（PB 0.40.6 + 137 份真实内容 + Node tutor + Vite web 正式态） ===")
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
        content_files = sorted((REPO_ROOT / "content").rglob("*.json"))
        expected_total = len(content_files)
        keep_unpublished = {
            "card-s2-review-pending",
            "card-s2-draft-missing-gate",
            "lec-ai-role-split",
            "range-ai-vague-prompt",
            "lec-ai-consumer-sandbox",
            "range-ai-fake-market-praise",
        }
        expected_published = sum(
            1
            for fp in content_files
            for obj in [json.loads(fp.read_text(encoding="utf-8"))]
            if obj.get("status") in ("reviewed", "published") and obj.get("id") not in keep_unpublished
        )
        assert f"total={expected_total} valid={expected_total} rejected=0" in imp.stdout, (
            f"{expected_total} 份内容导入异常: {imp.stdout}"
        )

        seed_out = subprocess.run(
            ["python3", str(REPO_ROOT / "server/seed.py"), "--pb-url", pb_url],
            check=True,
            capture_output=True,
            text=True,
        )
        assert f"published_content={expected_published}" in seed_out.stdout, (
            f"seed 发布数量异常（期望 {expected_published}）: {seed_out.stdout}"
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

        web_log = open(tmp_dir / "web.log", "w", encoding="utf-8")
        logs.append(web_log)
        web_env = {
            **os.environ,
            "VITE_PB_URL": pb_url,
            "VITE_TUTOR_URL": tutor_url,
        }
        web_env.pop("VITE_DEMO_CONTENT", None)
        web_proc = subprocess.Popen(
            ["npx", "vite", "--host", "127.0.0.1", "--port", str(web_port), "--strictPort"],
            cwd=str(REPO_ROOT / "web"),
            env=web_env,
            stdout=web_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(web_proc)
        wait_http_ok(f"{web_url}/", "Vite Web")
        print(f"  [PASS] 三进程就绪（无离线 Mock）: PB={pb_url}, Tutor={tutor_url}, Web={web_url}")

        _, tok_sr = pb_login_api(pb_url, "ajie@yuandian.local", "KidPass123!")

        with sync_playwright() as p:
            launch_kwargs: dict[str, Any] = {"headless": True}
            if chrome_bin:
                launch_kwargs["executable_path"] = chrome_bin
            browser = p.chromium.launch(**launch_kwargs)
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            page.goto(web_url, wait_until="networkidle")
            page.get_by_test_id("login-required-card").wait_for(state="visible", timeout=10000)

            # ==================== [1] 全六站真实内容渲染 ====================
            print("\n=== [1] 登录 senior 孩子并实测全六站（①..⑥）真实 PocketBase 内容与模板 ===")
            ui_login(page, pb_url, "ajie@yuandian.local", "KidPass123!")
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=10000)

            station_buttons = page.locator('[data-testid="metro-vertical-kid"] button.metro-row')
            assert station_buttons.count() == 6, f"地铁图站点数不是 6: {station_buttons.count()}"

            expected_tpl_titles = {
                1: "问题",
                2: "访谈",
                3: "方案",
                4: "验证",
                5: "商业",
                6: "路演",
            }
            for st_num in range(1, 7):
                station_buttons.nth(st_num - 1).click()
                page.wait_for_timeout(120)
                cards_tab = page.get_by_test_id("mentor-tab-cards")
                tab_txt = cards_tab.inner_text()
                m_cnt = re.search(r"卡\((\d+)\)", tab_txt)
                card_cnt = int(m_cnt.group(1)) if m_cnt else 0
                assert card_cnt >= 1, f"第 {st_num} 站未从 PB 渲染知识卡: {tab_txt}"
                canvas_txt = page.locator(".canvas-center").inner_text()
                assert len(canvas_txt.strip()) > 20, f"第 {st_num} 站画布为空"
                assert expected_tpl_titles[st_num] in canvas_txt or f"第 0{st_num} 站" in canvas_txt or "作品" in canvas_txt, (
                    f"第 {st_num} 站未渲染真实模板内容: {canvas_txt[:120]}"
                )
            # 切回 ② 站继续联调
            station_buttons.nth(1).click()
            page.wait_for_timeout(150)
            assert_redlines(page, "workbench-s2", 1440, 900, is_kid_view=True)
            assert_redlines(page, "workbench-s2", 390, 844, is_kid_view=True)
            page.set_viewport_size({"width": 1440, "height": 900})
            print("  [PASS] 全六站 ①..⑥ 均从真实 PocketBase 渲染对应站点模板与已发布知识卡")

            # ==================== [2] 模块 A：反讨好顽固度真联调 ====================
            print("\n=== [2] 模块 A：PracticeField 反讨好状态机真联调（推销锁定 -> 追问升档 -> 复盘曲线） ===")
            page.get_by_test_id("mentor-tab-roleplay").click()
            page.get_by_test_id("practice-field").wait_for(state="visible")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/start" and r.request.method == "POST",
                timeout=10000,
            ) as rp_start:
                page.get_by_test_id("practice-start-btn").click()
            assert rp_start.value.status == 200
            start_data = rp_start.value.json()
            rp_session_id = start_data["session_id"]
            assert start_data.get("initial_stance") == "indifferent", f"初始立场异常: {start_data}"

            ladder = page.get_by_test_id("practice-stance-ladder")
            ladder.wait_for(state="visible")
            assert "对方当前态度：无所谓" in ladder.inner_text(), f"初始态度未显示无所谓: {ladder.inner_text()}"

            # 2.1 发送纯推销话术 -> 触发 pitch 锁（freeze）、立场不升
            page.get_by_test_id("practice-input").fill("我想做一个自动错题本，超级好用，我的点子功能很强！")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/turn" and r.request.method == "POST",
                timeout=10000,
            ) as rp_turn1:
                page.locator('button[aria-label="发送练习问题"]').click()
            assert rp_turn1.value.status == 200
            sig = page.get_by_test_id("practice-stance-signal")
            sig.wait_for(state="visible", timeout=8000)
            assert "对方当前态度：无所谓" in ladder.inner_text(), f"推销后立场不应上升: {ladder.inner_text()}"

            # 2.2 发送过去行为追问 -> 解锁隐藏事实并触发立场升档至 curious（松动·好奇）
            page.get_by_test_id("practice-input").fill("你上次整理错题是什么时候？当时具体是怎么处理的？")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/turn" and r.request.method == "POST",
                timeout=10000,
            ) as rp_turn2:
                page.locator('button[aria-label="发送练习问题"]').click()
            assert rp_turn2.value.status == 200
            page.wait_for_timeout(250)

            # 若第一问解锁了其他维度事实，再追问一次过去行为/成本细节确保命中钥匙升档
            if "对方当前态度：松动·好奇" not in ladder.inner_text():
                page.get_by_test_id("practice-input").fill("那你最近一次考前复习错题时，实际上花了多少时间？怎么找题的？")
                with page.expect_response(
                    lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/turn" and r.request.method == "POST",
                    timeout=10000,
                ) as rp_turn3:
                    page.locator('button[aria-label="发送练习问题"]').click()
                assert rp_turn3.value.status == 200
                page.wait_for_timeout(250)

            assert "对方当前态度：松动·好奇" in ladder.inner_text(), f"命中过去行为钥匙后未升至松动·好奇: {ladder.inner_text()}"

            # 结束并查看复盘态度曲线 + 核查 PB 落库
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/api/tutor/roleplay/end" and r.request.method == "POST",
                timeout=10000,
            ) as rp_end:
                page.get_by_test_id("practice-end-btn").click()
            assert rp_end.value.status == 200
            page.get_by_test_id("practice-debrief-card").wait_for(state="visible", timeout=8000)
            assert page.locator('[data-testid="practice-debrief-card"] svg').count() >= 1

            st_sess, pb_sess = http_json(
                f"{pb_url}/api/collections/tutor_sessions/records/{rp_session_id}",
                token=su_tok,
            )
            assert st_sess == 200 and pb_sess["state"]["current_stance"] == "curious"
            assert len(pb_sess["state"]["stance_timeline"]) >= 2
            print("  [PASS] 模块 A：推销锁定不升档 -> 过去行为追问升档 curious -> 复盘曲线渲染 & PB 落库全绿")

            # ==================== [3] 模块 B：受访者 72h 一次性二维码回执全链路 ====================
            print("\n=== [3] 模块 B：生成回执链接 -> 独立 390×844 免登录核销 -> 孩子端/作品集点亮印章 -> 二次打开已核销 ===")
            invite_btn = page.locator('[data-testid^="invite-receipt-btn-"]').first
            invite_btn.wait_for(state="visible", timeout=10000)
            ev_testid = invite_btn.get_attribute("data-testid") or ""
            target_ev_id = ev_testid.replace("invite-receipt-btn-", "")

            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/receipts" and r.request.method == "POST",
                timeout=10000,
            ) as rc_create:
                invite_btn.click()
            assert rc_create.value.status == 200
            rc_created = rc_create.value.json()
            assert rc_created.get("token"), f"未返回回执 token: {rc_created}"

            modal = page.get_by_test_id("receipt-invite-modal")
            modal.wait_for(state="visible")
            receipt_url = modal.locator('input[aria-label="一次性回执链接"]').input_value()
            assert f"/receipt/{rc_created['token']}" in receipt_url, f"回执链接异常: {receipt_url}"
            modal.locator('button[aria-label="关闭回执弹窗"]').click()

            # 独立 390×844 免登录浏览器上下文打开公开回执页
            ctx_pub = browser.new_context(viewport={"width": 390, "height": 844})
            page_pub = ctx_pub.new_page()
            page_pub.on(
                "console",
                lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
            )
            page_pub.on("pageerror", lambda err: page_errors.append(str(err)))
            try:
                with page_pub.expect_response(
                    lambda r: f"/receipts/{rc_created['token']}" in r.url and r.request.method == "GET",
                    timeout=10000,
                ) as pub_get:
                    page_pub.goto(receipt_url, wait_until="networkidle")
                assert pub_get.value.status == 200
                page_pub.get_by_test_id("receipt-public-page").wait_for(state="visible")
                assert_redlines(page_pub, "receipt-public", 390, 844, is_kid_view=True)

                page_pub.get_by_test_id("receipt-choose-confirm").click()
                page_pub.get_by_test_id("receipt-quote-input").fill("考前确实翻不动三百张相册照片，只看折角题。")
                page_pub.get_by_test_id("receipt-want-4").click()
                with page_pub.expect_response(
                    lambda r: f"/receipts/{rc_created['token']}" in r.url and r.request.method == "POST",
                    timeout=10000,
                ) as pub_post:
                    page_pub.get_by_test_id("receipt-submit-confirm-btn").click()
                assert pub_post.value.status == 200
                page_pub.get_by_test_id("receipt-thanks-state").wait_for(state="visible", timeout=8000)

                # 二次打开同一回执链接 -> 必须显示已核销
                page_pub.reload(wait_until="networkidle")
                page_pub.get_by_test_id("receipt-used-state").wait_for(state="visible", timeout=8000)
            finally:
                ctx_pub.close()

            # 直查 PB receipts & evidence
            st_ev, pb_ev = http_json(f"{pb_url}/api/collections/evidence/records/{target_ev_id}", token=su_tok)
            assert st_ev == 200 and pb_ev["receipt_status"] == "confirmed", f"PB evidence 未回写回执: {pb_ev}"
            rc_rows = pb_list_api(pb_url, "receipts", su_tok, f'evidence = "{target_ev_id}"')
            assert len(rc_rows) >= 1 and rc_rows[0]["status"] == "confirmed", f"PB receipts 未落库: {rc_rows}"

            # 孩子端刷新后验证 WorkCanvas 和 Portfolio 均点亮「真人回执已核验」
            page.reload(wait_until="networkidle")
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=10000)
            page.get_by_test_id(f"receipt-verified-chip-{target_ev_id}").wait_for(state="visible", timeout=8000)

            page.get_by_test_id("nav-portfolio").click()
            page.get_by_test_id("portfolio-page").wait_for(state="visible", timeout=10000)
            page.get_by_test_id(f"receipt-verified-chip-{target_ev_id}").wait_for(state="visible", timeout=8000)
            assert_redlines(page, "portfolio-page", 1440, 900, is_kid_view=True)
            assert_redlines(page, "portfolio-page", 390, 844, is_kid_view=True)
            page.set_viewport_size({"width": 1440, "height": 900})
            page.get_by_test_id("nav-workbench").click()
            page.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=10000)
            print("  [PASS] 模块 B：回执生成 -> 390×844 免登录核销 -> PB 落库 -> 工作台 & 作品集印章点亮 -> 二次打开已核销全绿")

            # ==================== [4] 模块 C.1–C.4：1v1 真人分身 + 预测锁定与实测校准（0 C.5） ====================
            print("\n=== [4] 模块 C.1–C.4：1v1 分身创建/原话外拒答 -> 预测锁定(PB+409) -> 实测对账 SVG 曲线 ===")
            page.get_by_test_id("mentor-tab-twin").click()
            page.get_by_test_id("twin-calibration-panel").wait_for(state="visible")
            assert_redlines(page, "twin-panel", 1440, 900, is_kid_view=True)

            # 创建新的 1v1 真人分身（U2）
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/twins" and r.request.method == "POST",
                timeout=10000,
            ) as twin_create:
                page.get_by_test_id("generate-twin-U2").click()
            assert twin_create.value.status == 200
            new_twin = twin_create.value.json()
            new_twin_id = new_twin["id"]

            # 提问原话外问题 -> 诚实拒答 + 加入待问清单
            out_q = "你每个月零花钱预算有多少钱？"
            page.get_by_test_id("twin-chat-input").fill(out_q)
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/twins/{new_twin_id}/chat" and r.request.method == "POST",
                timeout=10000,
            ) as twin_chat:
                page.get_by_test_id("twin-chat-send-btn").click()
            assert twin_chat.value.status == 200
            chat_data = twin_chat.value.json()
            assert chat_data["refused"] is True and chat_data["added_to_ask_list"] is True
            pending_box = page.get_by_test_id("twin-pending-questions")
            pending_box.wait_for(state="visible", timeout=8000)
            assert out_q in pending_box.inner_text()

            # 切换「先预测后实测」-> 创建并锁定预测 -> 核验 PB 落库与 409 防篡改
            page.get_by_test_id("twin-subtab-predict").click()
            page.get_by_test_id("prediction-form").wait_for(state="visible")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/predictions" and r.request.method == "POST",
                timeout=10000,
            ) as pred_create, page.expect_response(
                lambda r: re.search(r"/predictions/[^/]+/lock$", r.url) is not None and r.request.method == "POST",
                timeout=10000,
            ) as pred_lock:
                page.get_by_test_id("lock-prediction-btn").click()
            assert pred_create.value.status == 200 and pred_lock.value.status == 200
            locked_pred_id = pred_lock.value.json()["id"]

            # 直测 409 锁定防改
            st_409, _ = http_json(
                f"{tutor_url}/predictions/{locked_pred_id}",
                "PATCH",
                {"items": [{"id": "p-stuck", "type": "stuck_point", "claim": "篡改", "confidence": 0.5}]},
                token=tok_sr,
            )
            assert st_409 == 409, f"锁定预测被篡改未返回 409: HTTP {st_409}"

            # 开封录入真人实测 -> 渲染对照卡与预言准确度 SVG 曲线
            pred_card = page.get_by_test_id(f"prediction-card-{locked_pred_id}")
            pred_card.wait_for(state="visible")
            pred_card.get_by_test_id("open-unseal-btn").click()
            pred_card.get_by_test_id("prediction-unseal-form").wait_for(state="visible")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/predictions/{locked_pred_id}/actual" and r.request.method == "POST",
                timeout=10000,
            ) as pred_actual:
                pred_card.get_by_test_id("confirm-unseal-btn").click()
            assert pred_actual.value.status == 200
            pred_card.get_by_test_id("prediction-vs-actual-card").wait_for(state="visible", timeout=8000)
            curve_box = page.get_by_test_id("calibration-curve-svg")
            curve_box.wait_for(state="visible", timeout=8000)
            assert curve_box.locator("svg polyline").count() >= 1
            print("  [PASS] 模块 C：1v1 分身原话外拒答入待问清单 -> 预测锁定落库(409防改) -> 实测校准 SVG 曲线全绿（0 C.5）")

            # ==================== [5] 模块 D：AI 造物台（讲堂/靶场/原型）+ 导师台发布 reviewed lecture & range ====================
            print("\n=== [5] 模块 D：AI 造物台（真实讲堂 / 故障靶场 /build/exam / 造原型 <iframe sandbox>） ===")
            page.get_by_test_id("nav-build").click()
            page.get_by_test_id("build-bench-page").wait_for(state="visible", timeout=10000)

            # 5.1 互动讲堂（真实 PB 导入的 lec-*）
            page.get_by_test_id("build-tab-lecture").click()
            page.get_by_test_id("lecture-player").wait_for(state="visible")
            lec_btn = page.get_by_test_id("lecture-select-lec-ai-hallucination")
            lec_btn.wait_for(state="visible")
            lec_btn.click()
            stage_txt = page.get_by_test_id("lecture-stage").inner_text()
            assert "[object Object]" not in stage_txt, f"讲堂出现未格式化对象: {stage_txt}"
            # 第 2 幕初始锁定，点击完成第 1 幕动手门禁后解锁
            assert page.get_by_test_id("lecture-act-tab-1").is_disabled(), "讲堂第 2 幕未按门禁锁定"
            page.get_by_test_id("lecture-complete-act-btn").click()
            assert not page.get_by_test_id("lecture-act-tab-1").is_disabled(), "完成第 1 幕后未解锁第 2 幕"

            # 5.2 故障靶场（真实 /build/generate + /build/exam 过关）
            page.get_by_test_id("build-tab-range").click()
            page.get_by_test_id("fault-range").wait_for(state="visible")
            page.get_by_test_id("range-select-range-ai-hallucination").click()
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/build/generate" and r.request.method == "POST",
                timeout=10000,
            ) as rng_obs:
                page.get_by_test_id("range-observe-btn").click()
            assert rng_obs.value.status == 200
            page.get_by_test_id("range-observed-output").wait_for(state="visible")

            page.get_by_test_id("range-patch-textarea").fill(
                "你只根据用户提供的资料回答问题。如果资料里没有提到，必须诚实回答不知道，不得编造数字和细节。"
            )
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/build/exam" and r.request.method == "POST",
                timeout=10000,
            ) as rng_exam:
                page.get_by_test_id("range-run-exam-btn").click()
            assert rng_exam.value.status == 200
            exam_resp_json = rng_exam.value.json()
            assert exam_resp_json.get("range_cleared") is True, f"故障靶场未过关: {exam_resp_json}"
            res_box = page.get_by_test_id("range-exam-result")
            res_box.wait_for(state="visible")
            assert "过关" in res_box.inner_text()

            # 5.3 造原型（真实 POST /build/generate -> <iframe sandbox="allow-scripts">）
            page.get_by_test_id("build-tab-prototype").click()
            page.get_by_test_id("build-zone-prototype").wait_for(state="visible")
            with page.expect_response(
                lambda r: r.url == f"{tutor_url}/build/generate" and r.request.method == "POST",
                timeout=10000,
            ) as proto_gen:
                page.get_by_test_id("generate-proto-btn").click()
            assert proto_gen.value.status == 200
            proto_json = proto_gen.value.json()
            assert proto_json.get("build_id") and "<html" in (proto_json.get("html") or "").lower()
            iframe = page.locator('iframe[sandbox="allow-scripts"]')
            iframe.wait_for(state="visible", timeout=8000)

            # 核查 builds 真落库
            build_rows = pb_list_api(pb_url, "builds", su_tok, f'id = "{proto_json["build_id"]}"')
            assert len(build_rows) == 1 and build_rows[0]["zone"] == "prototype"

            assert_redlines(page, "build-bench", 1440, 900, is_kid_view=True)
            assert_redlines(page, "build-bench", 390, 844, is_kid_view=True)
            page.set_viewport_size({"width": 1440, "height": 900})
            print("  [PASS] 模块 D（孩子端）：互动讲堂、故障靶场 /build/exam 过关、造原型 /build/generate <iframe sandbox> 全绿")

            # 5.4 导师登录 MentorDesk 在内容审定页发布 reviewed 的 lecture 与 range
            print("\n=== [6] 导师台 MentorDesk 内容审定页发布 reviewed 互动讲堂与故障靶场 ===")
            ui_login(page, pb_url, "mentor1@yuandian.local", "MentorPass123!")
            page.get_by_test_id("mentor-desk-page").wait_for(state="visible", timeout=10000)
            page.get_by_test_id("mentor-desk-tab-content").click()
            page.get_by_test_id("content-review-pane").wait_for(state="visible", timeout=10000)

            # 发布 reviewed lecture: lec-ai-role-split
            page.get_by_test_id("content-filter-lecture").click()
            lec_row = page.get_by_test_id("content-item-lec-ai-role-split")
            lec_row.wait_for(state="visible", timeout=8000)
            lec_row.click()
            page.get_by_test_id("review-preview-lecture").wait_for(state="visible")
            with page.expect_response(
                lambda r: "/api/collections/content_items/records/" in r.url and r.request.method == "PATCH",
                timeout=10000,
            ) as pub_lec:
                page.get_by_test_id("publish-content-btn").click()
            assert pub_lec.value.status == 200

            # 发布 reviewed range: range-ai-vague-prompt
            page.get_by_test_id("content-filter-range").click()
            rng_row = page.get_by_test_id("content-item-range-ai-vague-prompt")
            rng_row.wait_for(state="visible", timeout=8000)
            rng_row.click()
            page.get_by_test_id("review-preview-range").wait_for(state="visible")
            with page.expect_response(
                lambda r: "/api/collections/content_items/records/" in r.url and r.request.method == "PATCH",
                timeout=10000,
            ) as pub_rng:
                page.get_by_test_id("publish-content-btn").click()
            assert pub_rng.value.status == 200

            # 直查 PB 确认两条均已真实变为 published
            lec_pb = pb_list_api(pb_url, "content_items", su_tok, 'content_id = "lec-ai-role-split"')
            rng_pb = pb_list_api(pb_url, "content_items", su_tok, 'content_id = "range-ai-vague-prompt"')
            assert lec_pb and lec_pb[0]["status"] == "published", f"讲堂未发布: {lec_pb}"
            assert rng_pb and rng_pb[0]["status"] == "published", f"靶场未发布: {rng_pb}"

            assert_redlines(page, "mentor-desk", 1440, 900, is_kid_view=False)
            assert_redlines(page, "mentor-desk", 390, 844, is_kid_view=False)
            print("  [PASS] 导师台审定发布 lec-ai-role-split 与 range-ai-vague-prompt 均已真实写入 PocketBase status=published")

            ctx.close()
            browser.close()

        assert not console_errors, f"检测到前端 console.error ({len(console_errors)}): {console_errors}"
        assert not page_errors, f"检测到前端 pageerror ({len(page_errors)}): {page_errors}"
        print("\n=== ALL D6 FULLSTACK PLAYWRIGHT E2E GATES PASSED (0 console.error, 0 pageerror, 0 overflow, 0 TTS, 0 kid red, 0 C.5) ===")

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
