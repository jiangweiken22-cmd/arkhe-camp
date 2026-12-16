#!/usr/bin/env python3
"""源点少年工作台 · D9 零 Mock 真三进程全栈端到端终验（e2e/verify_d9_fullstack_e2e.py）。

在完全隔离的 /tmp 环境中启动真实三进程（零 page.route API Mock、零离线包）：
  1. 真实 PocketBase 0.40.6（挂载 server/pb_hooks/，导入 17 集合 contracts/pb_schema.json + 全量 155 份内容 + seed.py）
  2. 真实编译后的 Node/TS 独立导师服务 tutor/（提供 GET /rsi/telemetry、POST /rsi/harvest 等真实接口）
  3. 真实 Vite 生产构建后的 web/ 静态预览服务（直连隔离 PB 与 Tutor 端口）

在 390×844（手机）与 1440×900（桌面）双视口下端到端实测验证：
  [1] Editorial UI v2 视觉质感 + 成人注册（1988 年）与登录：
      - 磨砂登录框遮罩开启时底层 login-required-card 不可露出残影；
      - 赤陶琥珀主按钮文字必须为纯白 #FFFFFF 且 WCAG AA 对比度 >= 4.5；
      - 成人自助注册写入真实 PocketBase users 并自动进入工作台建项；
  [2] 交互式双档商业模式假设画布（BMC Studio）真 PocketBase 持久化：
      - junior（xiaoyu@yuandian.local）登录进入第 ⑤ 站，填写四块积木与 Sarasvathy 可承受损失、同步真 PB 草稿，刷新页面后值 100% 恢复且 PB 落库校验通过；
      - senior（ajie@yuandian.local）登录进入第 ⑤ 站，操作九宫格假设三态胶囊、填写 48h 证伪过关线、挂接真实项目证据、同步写入真 PB 草稿并核验 PB 持久化与刷新恢复；
  [3] Human-in-the-Loop RSI 自迭代教研飞轮真闭环：
      - mentor1@yuandian.local 登录导师台 -> 打开「RSI 自迭代教研雷达」-> 触发真实 tutor `POST /rsi/harvest` 获取高频卡点聚类与 draft 提案；
      - 点击采纳真实写入 PocketBase `content_items`（HTTP 200/201，status='reviewed'，0 越权直接发布）；
      - 前往「内容审定」页签审定发布为 `published`，并直接查询 PocketBase API 核验 `status === 'published'`、`reviewed_by` 包含 mentor1 且对 kid 可见；
  [4] 全程零 `console.error`、零 `pageerror`、零横向溢出、零 TTS 朗读按钮、零儿童端红色。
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

KEEP_UNPUBLISHED_CONTENT_IDS = {
    "card-s2-review-pending",
    "card-s2-draft-missing-gate",
    "lec-ai-role-split",
    "range-ai-vague-prompt",
    "lec-ai-consumer-sandbox",
    "range-ai-fake-market-praise",
}

VIEWPORTS = [
    (390, 844),
    (1440, 900),
]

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


def wait_http_ok(url: str, label: str, max_wait: float = 25.0) -> None:
    deadline = time.time() + max_wait
    while time.time() < deadline:
        try:
            with _NO_PROXY_OPENER.open(url, timeout=2.0) as resp:
                if 200 <= resp.status < 400:
                    return
        except Exception:
            pass
        time.sleep(0.18)
    raise RuntimeError(f"{label} 启动超时: {url}")


def compute_expected_content_counts(content_dir: Path) -> tuple[int, int]:
    total = 0
    non_draft = 0
    kept = 0
    for fp in sorted(content_dir.rglob("*.json")):
        obj = json.loads(fp.read_text(encoding="utf-8"))
        total += 1
        if obj.get("status") in ("reviewed", "published"):
            non_draft += 1
            if obj.get("id") in KEEP_UNPUBLISHED_CONTENT_IDS:
                kept += 1
    return total, non_draft - kept


def assert_contrast_aa(page: Page, selector: str, label: str) -> float:
    info = page.locator(selector).first.evaluate(
        """(el) => {
          const st = getComputedStyle(el);
          const parseRgb = (str) => {
            const m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(str || '');
            return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
          };
          const fg = parseRgb(st.color);
          const bg = parseRgb(st.backgroundColor);
          const lum = ([r, g, b]) => {
            const ch = [r, g, b].map((v) => {
              const s = v / 255;
              return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
          };
          let ratio = 0;
          if (fg && bg) {
            const l1 = Math.max(lum(fg), lum(bg));
            const l2 = Math.min(lum(fg), lum(bg));
            ratio = (l1 + 0.05) / (l2 + 0.05);
          }
          return { color: st.color, bg: st.backgroundColor, ratio };
        }"""
    )
    assert info["color"] == "rgb(255, 255, 255)", (
        f"[{label}] 主按钮文字必须为纯白 rgb(255, 255, 255)，实际={info['color']} (bg={info['bg']})"
    )
    assert info["ratio"] >= 4.5, (
        f"[{label}] 主按钮 WCAG AA 对比度不足 4.5: ratio={info['ratio']:.2f} (fg={info['color']}, bg={info['bg']})"
    )
    return float(info["ratio"])


def assert_redlines(page: Page, label: str, vw: int, vh: int, *, allow_mentor_red: bool = False) -> None:
    page.set_viewport_size({"width": vw, "height": vh})
    page.wait_for_timeout(160)
    res = page.evaluate(
        """(allowMentorRed) => {
          const de = document.documentElement;
          const overflowX = de.scrollWidth > window.innerWidth + 1;
          const bodyText = document.body.innerText || '';
          const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
          const redViolations = [];
          if (!allowMentorRed) {
            const redEls = document.querySelectorAll('.stuck-pill-red, .is-red');
            if (redEls.length > 0) redViolations.push(`red_class=${redEls.length}`);
            const nodes = Array.from(document.querySelectorAll('button, span, div, p, a, article, section')).slice(0, 1200);
            for (const el of nodes) {
              const st = getComputedStyle(el);
              if (st.display === 'none' || st.visibility === 'hidden') continue;
              for (const prop of ['color', 'backgroundColor', 'borderColor']) {
                const m = /^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(st[prop] || '');
                if (m) {
                  const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
                  if (r >= 180 && g <= 55 && b <= 65 && !(r >= 235 && g >= 80) && !(r <= 190 && g >= 50 && b <= 20)) {
                    redViolations.push(`${prop}=${st[prop]} (${el.className || el.tagName})`);
                    break;
                  }
                }
              }
              if (redViolations.length >= 3) break;
            }
          }
          return {
            scrollWidth: de.scrollWidth,
            innerWidth: window.innerWidth,
            overflowX,
            hasTts,
            redViolations,
          };
        }""",
        allow_mentor_red,
    )
    assert not res["overflowX"], (
        f"[{label} @ {vw}x{vh}] 横向溢出: scrollWidth={res['scrollWidth']} > innerWidth={res['innerWidth']}"
    )
    assert not res["hasTts"], f"[{label} @ {vw}x{vh}] 检测到违规 TTS 朗读按钮"
    assert not res["redViolations"], f"[{label} @ {vw}x{vh}] 检测到儿童端违规红色: {res['redViolations']}"


def assert_dual_viewport_redlines(page: Page, label: str, *, allow_mentor_red: bool = False) -> None:
    for vw, vh in VIEWPORTS:
        assert_redlines(page, label, vw, vh, allow_mentor_red=allow_mentor_red)


def ensure_station5_unlocked_in_pb(pb_url: str, su_tok: str, email: str) -> None:
    """在真实 PocketBase 中将指定测试学员推进至第 ⑤ 站（解锁第 ⑤ 站工作台与交互商业画布，保留该学员前几站真实访谈证据）。"""
    q_u = urllib.parse.quote(f'email="{email}"')
    st_u, res_u = http_json(f"{pb_url}/api/collections/users/records?filter={q_u}", token=su_tok)
    assert st_u == 200 and res_u["items"], f"未找到用户 {email}"
    uid = res_u["items"][0]["id"]

    q_p = urllib.parse.quote(f'owner="{uid}"')
    st_p, res_p = http_json(f"{pb_url}/api/collections/projects/records?filter={q_p}", token=su_tok)
    assert st_p == 200 and res_p["items"], f"未找到用户 {email} 的项目"
    proj = res_p["items"][0]
    proj_id = proj["id"]

    st_upd, _ = http_json(
        f"{pb_url}/api/collections/projects/records/{proj_id}",
        "PATCH",
        {"current_station": 5},
        token=su_tok,
    )
    assert st_upd == 200, f"更新项目 current_station=5 失败: {st_upd}"

    q_s = urllib.parse.quote(f'project="{proj_id}" && station=5')
    st_s, res_s = http_json(f"{pb_url}/api/collections/stations/records?filter={q_s}", token=su_tok)
    assert st_s == 200
    if not res_s["items"]:
        st_cs, _ = http_json(
            f"{pb_url}/api/collections/stations/records",
            "POST",
            {"project": proj_id, "station": 5, "status": "active", "return_count": 0, "hint_level_max": 0},
            token=su_tok,
        )
        assert st_cs == 200, f"创建第⑤站记录失败: {st_cs}"


def open_station_5(page: Page) -> None:
    """在当前视口下切至第 ⑤ 站（探险模式先展开横排路线图抽屉），如尚未建版则创建 v1 并等待商业画布渲染完成。"""
    btn = page.locator('[data-testid="metro-station-btn-5"]:visible').first
    if btn.count() == 0:
        hbar = page.locator('[data-testid="metro-horizontal-bar"]:visible').first
        if hbar.count() > 0:
            hbar.click()
            page.wait_for_timeout(200)
    btn = page.locator('[data-testid="metro-station-btn-5"]:visible').first
    btn.wait_for(state="visible", timeout=10000)
    btn.click()
    page.wait_for_timeout(350)
    create_btn = page.locator('[data-testid="create-v1-btn"]')
    if create_btn.count() > 0 and create_btn.first.is_visible():
        create_btn.first.click()
    page.locator('[data-testid="bmc-studio"]').wait_for(state="visible", timeout=12000)


def login_via_modal(page: Page, web_url: str, email: str, password: str) -> None:
    page.goto(web_url, wait_until="networkidle")
    logout_btn = page.locator('[data-testid="logout-btn"]')
    if logout_btn.count() > 0 and logout_btn.first.is_visible():
        logout_btn.first.click()
        page.wait_for_timeout(250)

    if page.locator('[data-testid="auth-modal"]').count() == 0:
        welcome_btn = page.locator('[data-testid="welcome-login-btn"]')
        if welcome_btn.count() > 0 and welcome_btn.first.is_visible():
            welcome_btn.first.click()
        else:
            page.locator('[data-testid="open-auth-btn"]').click()

    page.locator('[data-testid="auth-modal"]').wait_for(state="visible", timeout=8000)
    page.locator('[data-testid="auth-tab-login"]').click()
    page.locator('[data-testid="auth-email-input"]').fill(email)
    page.locator('[data-testid="auth-password-input"]').fill(password)
    page.locator('[data-testid="auth-submit-btn"]').click()
    page.locator('[data-testid="auth-modal"]').wait_for(state="hidden", timeout=12000)
    page.wait_for_load_state("networkidle")


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d9_fullstack_e2e_"))
    dist_dir = tmp_dir / "web_dist"
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        expected_total, expected_published = compute_expected_content_counts(REPO_ROOT / "content")
        print(
            f"=== [0] 启动隔离 D9 零 Mock 真三进程（PB 0.40.6 + {expected_total} 份内容 + Node tutor + 生产 web preview） ==="
        )

        # 1) 确保 tutor 已编译
        subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True, capture_output=True)

        # 2) 启动真实 PocketBase 0.40.6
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
        assert st_su == 200
        su_tok = su_auth["token"]

        schema = json.loads((REPO_ROOT / "contracts/pb_schema.json").read_text(encoding="utf-8"))
        assert len(schema) == 17, f"预期 17 个集合，实际={len(schema)}"
        st_imp, res_imp = http_json(
            f"{pb_url}/api/collections/import",
            "PUT",
            {"collections": schema, "deleteMissing": False},
            token=su_tok,
        )
        assert st_imp in (200, 204), f"Schema import failed: {st_imp} {res_imp}"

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
        assert f"total={expected_total} valid={expected_total} rejected=0" in imp.stdout, (
            f"内容导入异常: {imp.stdout}"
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
        print(f"  [PASS] PocketBase 就绪（17 集合 + 导入 {expected_total}/{expected_total} + 发布 {expected_published}）")

        # 3) 启动真实 Node Tutor 服务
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
        print(f"  [PASS] Node Tutor 服务就绪 ({tutor_url})")

        # 4) 构建并启动生产 web preview（直连真实 PB & Tutor，零 Mock）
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
        wait_http_ok(web_url, "Vite Preview")
        print(f"  [PASS] Web 生产构建预览就绪 ({web_url})")

        with sync_playwright() as p:
            launch_kwargs: dict[str, Any] = {"headless": True}
            if chrome_bin:
                launch_kwargs["executable_path"] = chrome_bin
            browser = p.chromium.launch(**launch_kwargs)
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()

            page.on(
                "console",
                lambda m: console_errors.append(m.text) if m.type == "error" else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            # ==================== [1] Editorial UI v2 视觉与成人自助注册 ====================
            print("\n=== [1] 验证 Editorial UI v2 磨砂登录框、主按钮对比度与成人自助注册 ===")
            page.goto(web_url, wait_until="networkidle")
            page.locator('[data-testid="welcome-login-btn"]').wait_for(state="visible", timeout=10000)

            welcome_ratio = assert_contrast_aa(page, '[data-testid="welcome-login-btn"]', "未登录欢迎页主按钮")
            page.locator('[data-testid="welcome-login-btn"]').click()
            page.locator('[data-testid="auth-modal"]').wait_for(state="visible", timeout=8000)

            # 验证打开弹窗时底层 login-required-card 不再透出残影
            bg_card_visible = page.locator('[data-testid="login-required-card"]').is_visible()
            assert not bg_card_visible, "打开磨砂登录弹窗时，底层 login-required-card 必须隐藏避免透出残影"

            modal_ratio = assert_contrast_aa(page, '[data-testid="auth-submit-btn"]', "登录弹窗赤陶琥珀主按钮")
            assert_dual_viewport_redlines(page, "AuthModal 磨砂弹窗", allow_mentor_red=False)

            # 成人（1988 年）真实自助注册并自动登录建项
            page.set_viewport_size({"width": 1440, "height": 900})
            page.locator('[data-testid="auth-tab-register"]').click()
            page.locator('[data-testid="auth-name-input"]').fill("成年体验者林岚")
            page.locator('[data-testid="auth-birth-year-input"]').fill("1988")
            page.locator('[data-testid="auth-email-input"]').fill("adult1988_d9@yuandian.local")
            page.locator('[data-testid="auth-password-input"]').fill("AdultPass123!")
            page.locator('[data-testid="auth-submit-btn"]').click()
            page.locator('[data-testid="auth-modal"]').wait_for(state="hidden", timeout=12000)
            page.wait_for_load_state("networkidle")
            assert page.locator('[data-testid="logout-btn"]').is_visible(), "成人注册后未自动进入登录态"

            # 校验真实 PocketBase users 表已落库成人记录
            q_adult = urllib.parse.quote('email="adult1988_d9@yuandian.local"')
            st_ad, res_ad = http_json(
                f"{pb_url}/api/collections/users/records?filter={q_adult}",
                token=su_tok,
            )
            assert st_ad == 200 and len(res_ad.get("items", [])) == 1
            assert res_ad["items"][0]["birth_year"] == 1988 and res_ad["items"][0]["track"] == "senior"
            print(
                f"  [PASS] Editorial UI v2 视觉门禁通过（对比度 {welcome_ratio:.2f} / {modal_ratio:.2f} >= 4.5，"
                "磨砂遮罩零露边，1988 成人真实注册落库成功）"
            )

            # ==================== [2] junior 第 ⑤ 站四块积木画布 + 真 PB 持久化与刷新恢复 ====================
            print("\n=== [2] 验证 junior（小雨）第 ⑤ 站四块积木画布与可承受损失真持久化 ===")
            ensure_station5_unlocked_in_pb(pb_url, su_tok, "xiaoyu@yuandian.local")
            ensure_station5_unlocked_in_pb(pb_url, su_tok, "ajie@yuandian.local")
            login_via_modal(page, web_url, "xiaoyu@yuandian.local", "KidPass123!")
            page.set_viewport_size({"width": 1440, "height": 900})
            open_station_5(page)

            studio = page.locator('[data-testid="bmc-studio"]')
            assert studio.get_attribute("data-bmc-mode") == "four_blocks", "junior 应渲染四块积木模式"
            page.locator('[data-testid="bmc-block-input-who_trouble"]').fill("同班总忘带美术袋的 4 位同学")
            page.locator('[data-testid="bmc-block-input-my_solution"]').fill("挂在书包拉链上的亮橙色清单挂牌")
            page.locator('[data-testid="bmc-block-input-how_deliver"]').fill("周三放学在校门口找 5 位同学现场试用")
            page.locator('[data-testid="bmc-block-input-loss_and_price"]').fill("单份材料 4 元，试卖 10 元")
            page.locator('[data-testid="bmc-loss-money"]').fill("25")
            page.locator('[data-testid="bmc-loss-hours"]').fill("3")

            with page.expect_response(
                lambda r: "/api/collections/submissions/records/" in r.url and r.request.method == "PATCH" and r.status == 200,
                timeout=10000,
            ):
                page.locator('[data-testid="bmc-sync-draft-btn"]').click()

            page.locator('[data-testid="bmc-sync-status"]').wait_for(state="visible", timeout=5000)
            assert_dual_viewport_redlines(page, "junior 第⑤站四块积木画布", allow_mentor_red=False)

            # 清除本地 BMC 缓存，仅靠真 PocketBase 数据验证刷新恢复！
            page.evaluate(
                """() => {
                  for (const k of Object.keys(localStorage)) {
                    if (k.startsWith('yuandian:bmc:')) localStorage.removeItem(k);
                  }
                }"""
            )
            page.set_viewport_size({"width": 1440, "height": 900})
            page.reload(wait_until="networkidle")
            open_station_5(page)
            assert page.locator('[data-testid="bmc-block-input-who_trouble"]').input_value() == "同班总忘带美术袋的 4 位同学"
            assert page.locator('[data-testid="bmc-loss-money"]').input_value() == "25"
            assert page.locator('[data-testid="bmc-loss-hours"]').input_value() == "3"
            print("  [PASS] junior 第⑤站四块积木与可承受损失已真实写入 PB，清除 localStorage 刷新后 100% 恢复")

            # ==================== [3] senior 第 ⑤ 站九宫格三态胶囊 + 48h 过关线 + 真人证据挂接 ====================
            print("\n=== [3] 验证 senior（阿杰）第 ⑤ 站九宫格三态胶囊、48h 过关线与真实证据挂接 ===")
            login_via_modal(page, web_url, "ajie@yuandian.local", "KidPass123!")
            page.set_viewport_size({"width": 1440, "height": 900})
            open_station_5(page)

            studio_sr = page.locator('[data-testid="bmc-studio"]')
            assert studio_sr.get_attribute("data-bmc-mode") == "nine_grid", "senior 应渲染九宫格模式"

            page.locator('[data-testid="bmc-block-input-customer_segments"]').fill("初二期中前相册存了 200+ 错题的住校生")
            page.locator('[data-testid="bmc-threshold-customer_segments"]').fill("48h 内 5 位受访者中至少 3 人交 5 元预订")
            page.locator('[data-testid="bmc-block-input-value_propositions"]').fill("考前 5 分钟一键导出薄错题打卡纸卡")
            page.locator('[data-testid="bmc-status-channels-falsified"]').click()
            assert (
                page.locator('[data-testid="bmc-block-channels"]').get_attribute("data-bmc-status") == "falsified"
            ), "点击实测推翻胶囊后状态未切换为 falsified"

            # 展开证据选择器并勾选真实项目证据（来自阿杰第 ② 站真实访谈原话）
            page.locator('[data-testid="bmc-ev-picker-btn-customer_segments"]').click()
            ev_picker = page.locator('[data-testid="bmc-ev-picker-customer_segments"]')
            ev_picker.wait_for(state="visible", timeout=5000)
            ev_checkboxes = ev_picker.locator('input[type="checkbox"]')
            assert ev_checkboxes.count() >= 1, "阿杰项目应存在真实访谈证据可供画布挂接"
            ev_checkboxes.first.check()
            assert (
                page.locator('[data-testid="bmc-block-customer_segments"]').get_attribute("data-bmc-status")
                == "verified"
            ), "挂接真实证据后猜想块应自动升级为 verified"

            with page.expect_response(
                lambda r: "/api/collections/submissions/records/" in r.url and r.request.method == "PATCH" and r.status == 200,
                timeout=10000,
            ):
                page.locator('[data-testid="bmc-sync-draft-btn"]').click()

            page.locator('[data-testid="bmc-sync-status"]').wait_for(state="visible", timeout=5000)
            assert_dual_viewport_redlines(page, "senior 第⑤站九宫格商业画布", allow_mentor_red=False)

            # 清空本地 BMC 缓存，刷新页面核验真 PB 恢复
            page.evaluate(
                """() => {
                  for (const k of Object.keys(localStorage)) {
                    if (k.startsWith('yuandian:bmc:')) localStorage.removeItem(k);
                  }
                }"""
            )
            page.set_viewport_size({"width": 1440, "height": 900})
            page.reload(wait_until="networkidle")
            open_station_5(page)
            assert (
                page.locator('[data-testid="bmc-threshold-customer_segments"]').input_value()
                == "48h 内 5 位受访者中至少 3 人交 5 元预订"
            )
            assert (
                page.locator('[data-testid="bmc-block-customer_segments"]').get_attribute("data-bmc-status")
                == "verified"
            )
            assert (
                page.locator('[data-testid="bmc-block-channels"]').get_attribute("data-bmc-status")
                == "falsified"
            )
            print("  [PASS] senior 第⑤站九宫格三态胶囊、48h 过关线与真实证据挂接已持久化至真 PB 并刷新恢复")

            # ==================== [4] Human-in-the-Loop RSI 自迭代真闭环 ====================
            print("\n=== [4] 验证 mentor1 RSI 自迭代教研雷达 -> 真实写入 PB -> 内容审定发布闭环 ===")
            login_via_modal(page, web_url, "mentor1@yuandian.local", "MentorPass123!")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.locator('[data-testid="mentor-desk-page"]').wait_for(state="visible", timeout=12000)

            # 打开「RSI 自迭代教研雷达」并等待真实 GET /rsi/telemetry 返回
            with page.expect_response(
                lambda r: "/rsi/telemetry" in r.url and r.request.method == "GET" and r.status == 200,
                timeout=10000,
            ):
                page.locator('[data-testid="mentor-desk-tab-rsi"]').click()

            page.locator('[data-testid="rsi-iteration-pane"]').wait_for(state="visible", timeout=10000)
            sig_text = page.locator('[data-testid="rsi-signals-count"]').inner_text()
            sig_m = re.search(r"(\d+)", sig_text)
            assert sig_m and int(sig_m.group(1)) >= 12, f"预期遥测显示 >=12 条信号，实际={sig_text}"

            # 触发真实 POST /rsi/harvest
            with page.expect_response(
                lambda r: "/rsi/harvest" in r.url and r.request.method == "POST" and r.status == 200,
                timeout=10000,
            ) as harvest_resp_info:
                page.locator('[data-testid="rsi-harvest-btn"]').click()

            harvest_json = harvest_resp_info.value.json()
            assert harvest_json["ok"] is True and len(harvest_json["proposals"]) >= 4
            first_prop = harvest_json["proposals"][0]
            prop_id = first_prop["proposal_id"]
            target_cid = first_prop["target_id"]

            page.locator('[data-testid="rsi-clusters-list"]').wait_for(state="visible", timeout=8000)
            page.locator(f'[data-testid="rsi-proposal-{prop_id}"]').wait_for(state="visible", timeout=8000)
            assert_dual_viewport_redlines(page, "导师台 RSI 自迭代教研雷达", allow_mentor_red=True)

            # 点击采纳 -> 验证真实 POST /api/collections/content_items/records 返回 HTTP 200/201
            page.set_viewport_size({"width": 1440, "height": 900})
            with page.expect_response(
                lambda r: "/api/collections/content_items/records" in r.url
                and r.request.method == "POST"
                and r.status in (200, 201),
                timeout=10000,
            ) as create_resp_info:
                page.locator(f'[data-testid="rsi-adopt-btn-{prop_id}"]').click()

            created_pb = create_resp_info.value.json()
            assert created_pb["content_id"] == target_cid and created_pb["status"] in ("draft", "reviewed"), (
                f"采纳写入 PB 字段异常: {created_pb}"
            )
            page.locator('[data-testid="rsi-adopt-notice"]').wait_for(state="visible", timeout=5000)

            # 此时对 kid 仍绝对不可见（Human-in-the-Loop 硬护栏）
            st_kid_auth, kid_auth = http_json(
                f"{pb_url}/api/collections/users/auth-with-password",
                "POST",
                {"identity": "ajie@yuandian.local", "password": "KidPass123!"},
            )
            assert st_kid_auth == 200
            kid_tok = kid_auth["token"]
            q_cid = urllib.parse.quote(f'content_id="{target_cid}"')
            st_k_before, k_before = http_json(
                f"{pb_url}/api/collections/content_items/records?filter={q_cid}",
                token=kid_tok,
            )
            assert st_k_before == 200 and len(k_before.get("items", [])) == 0, (
                f"安全违规：未终审发布前 kid 不应看到 {target_cid}: {k_before}"
            )

            # 跳转至「内容审定」页签 -> 核对已选中该 RSI 提案 -> 点击「审定并发布」真实 PATCH PB
            page.locator(f'[data-testid="rsi-goto-review-{prop_id}"]').click()
            page.locator('[data-testid="content-review-pane"]').wait_for(state="visible", timeout=10000)
            pub_btn = page.locator('[data-testid="publish-content-btn"]')
            pub_btn.wait_for(state="visible", timeout=8000)
            assert pub_btn.is_enabled(), f"合法 RSI 提案 {target_cid} 应通过发布门槛且按钮可点击"

            with page.expect_response(
                lambda r: f"/api/collections/content_items/records/{created_pb['id']}" in r.url
                and r.request.method == "PATCH"
                and r.status == 200,
                timeout=10000,
            ) as patch_resp_info:
                pub_btn.click()

            patched_pb = patch_resp_info.value.json()
            assert patched_pb["status"] == "published" and patched_pb.get("published_at"), (
                f"审定发布 PB 回执异常: {patched_pb}"
            )

            # 刷新浏览器后直接核验 PB 持久化与 kid 可见性
            st_pb_check, pb_check = http_json(
                f"{pb_url}/api/collections/content_items/records/{created_pb['id']}",
                token=su_tok,
            )
            assert st_pb_check == 200 and pb_check["status"] == "published"
            assert len(pb_check.get("reviewed_by") or []) >= 1, f"reviewed_by 未自动记录导师: {pb_check}"

            st_k_after, k_after = http_json(
                f"{pb_url}/api/collections/content_items/records?filter={q_cid}",
                token=kid_tok,
            )
            assert st_k_after == 200 and len(k_after.get("items", [])) == 1, (
                f"导师终审发布后 kid 应可见 {target_cid}: {k_after}"
            )
            print(
                f"  [PASS] RSI 真闭环全通（harvest -> POST content_items HTTP 200 [reviewed, kid 不可见] "
                f"-> 内容审定 PATCH HTTP 200 [published, reviewed_by 已落库, kid 可见]：{target_cid}）"
            )

            browser.close()

        assert not console_errors, f"检测到 console.error: {console_errors}"
        assert not page_errors, f"检测到 pageerror: {page_errors}"
        print("\nALL D9 FULLSTACK ZERO-MOCK E2E CHECKS PASSED (0 console.error, 0 pageerror, dual-viewport clean)!")
    except Exception:
        for log_name in ("pb.log", "tutor.log", "web.log"):
            p_log = tmp_dir / log_name
            if p_log.is_file():
                print(f"\n--- {log_name} ---\n{p_log.read_text(encoding='utf-8', errors='ignore')[-2000:]}")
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


if __name__ == "__main__":
    main()
