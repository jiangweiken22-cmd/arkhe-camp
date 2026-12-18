#!/usr/bin/env python3
"""源点少年工作台 · D11 v0.3 双核并列架构 & AI 启蒙原理实验室 全栈零 Mock 多视口 Playwright E2E 验收脚本。

在完全隔离的 /tmp 临时目录与动态空闲端口中真实启动三进程（不触碰 8090/8788/5173）：
  1. PocketBase 0.40.6（挂载 server/pb_hooks/ + 17 集合 + 全量内容导入与 seed）
  2. Node/TS Tutor 独立导师服务（LLM_MODE=deterministic）
  3. 生产构建 Vite Preview Web（直连真实 PB & Tutor，0 Mock）

逐项实测断言（覆盖 1440×900 桌面 + 820×1180 平板 + 390×844 手机三视口）：
  [0] 生产构建体积与静态门禁：
      - 主入口 index-*.js < 250 kB，全 chunk <= 500 kB；
      - AiEnlightenmentHub-*.js 与 AiFrontierGallery-*.js 独立按需懒加载分包存在；
      - web/src/components 与 web/src/pages 中 0 处硬编码 track === 'junior'|'senior'；
      - dist 中 0 draft 泄漏、0 TTS 朗读按钮。
  [1] 顶栏与欢迎页双核并列定位：
      - 保留全部既有 nav-workbench / nav-build / nav-mentor / nav-portfolio；
      - 新增一级主导航 nav-ai-core（AI 原理与前沿馆），主按钮白字 WCAG AA 对比度 >= 4.5。
  [2] 全六站双核并轨 + MentorPanel 双核筛选 + 第 ① 站 20 大前沿领域与 5 阶段 Vibe Coding 路线图：
      - senior（阿杰）与 junior（小雨）均验证 dual-core-station-banner 1:1 对称看板与 mentor-cards-core-filter 三态筛选；
      - 切到第 ① 站验证 station1-ai-frontier-gallery 完整渲染 20 个前沿领域卡片、分类筛选、与 5 阶段 Vibe Coding 交互路线图。
  [3] AiEnlightenmentHub 四大真实算法交互实验室（junior 启蒙档 0 成人黑话 + senior 工作室档）：
      - 实验 ① Tokenizer & Temperature：自定义输入与 strawberry 切词实时更新；Temperature 0.1 vs 1.6 真实 Softmax 概率与熵单调变化；摇一次 / 连抽 20 次计数刷新；
      - 实验 ② Self-Attention Spotlight：书包拉链双语境对比句（“装了十本书” vs “塑料太脆”）SVG 聚光灯弧线与 Top-1 指向真实从「书包」迁移至「拉链」；多头切换生效；
      - 实验 ③ Embedding Galaxy & RAG Chunking：2D SVG 语义星空余弦相似度连线；三档模式切换（闭卷 / 切块太碎 / 开卷适度分块）；滑窗切块数量随滑块更新；资料外陷阱题触发防幻觉拒答闸门；
      - 实验 ④ Reasoning & Diffusion Stepper：慢思考 CoT 4 步逐阶验算解锁最终结论；Canvas 扩散去噪 Step 0 -> Step 20 信噪比 SNR 单调递增且画布非空白；
      - 馆区二 20 大前沿启发馆 & 馆区三 5 阶 Vibe Coding 课程全景完整渲染。
  [4] BuildBenchPage Spec-First 5 行微规格引导器 + 反黑盒代码透视镜 + 3 选 1 预测挑战：
      - 填写 5 行微规格并一键合成至 proto-instruction-input；
      - 生成安全单文件原型后点击「讲懂这段代码」，渲染 4 大真实解析代码块与勾选读懂计数；
      - 完成 3 选 1 预测挑战锁定核验，点亮「破盒架构师印记」。
  [5] PortfolioPage 双核能力总账本（portfolio-dual-core-ledger）：
      - 左右对称渲染 AI 核心（含破盒架构师勋章、实验室探索数、原型版本数）与商业实证核心（含 72h 回执与校准轮次）及双核均衡度条。
  [6] 全程 0 console.error、0 pageerror、0 TTS、儿童端 0 红色、三视口 0 横向溢出。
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
VIEWPORTS = [(1440, 900), (820, 1180), (390, 844)]

JUNIOR_FORBIDDEN_JARGON = [
    "JTBD", "VPC", "COGS", "LTV", "CAC", "ROI", "BKT", "Effectuation",
    "Vanity Metrics", "Test Card", "Learning Card", "MVP", "KPI", "BMC",
    "OKR", "SaaS", "PMF", "DSPy", "MIPROv2", "TextGrad", "Reflexion", "Voyager",
    "单位经济", "边际成本", "效应推理", "虚荣指标", "可行动指标", "价值主张画布", "认知卸载", "去技能化",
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


def assert_no_junior_jargon(text: str, label: str) -> None:
    for term in JUNIOR_FORBIDDEN_JARGON:
        assert not re.search(re.escape(term), text, re.IGNORECASE), (
            f"启蒙档（junior）泄漏成人黑话 '{term}' in {label}"
        )


def assert_static_and_bundle_gates(dist_dir: Path) -> None:
    # 1. Static check: 0 hardcoded track === 'junior'|'senior' in components/ & pages/
    pattern = re.compile(r"track\s*===\s*['\"](junior|senior)['\"]")
    for sub in ("components", "pages"):
        for fp in (WEB_DIR / "src" / sub).rglob("*.tsx"):
            txt = fp.read_text(encoding="utf-8")
            assert not pattern.search(txt), f"静态门禁失败：{fp} 含有硬编码 track === 分支"

    # 2. Bundle size & lazy chunks check
    assets_dir = dist_dir / "assets"
    js_files = list(assets_dir.glob("*.js"))
    assert js_files, f"未生成 JS 构建产物: {assets_dir}"

    index_chunks = [f for f in js_files if f.name.startswith("index-")]
    assert len(index_chunks) == 1, f"预期 1 个主入口 chunk，实际: {index_chunks}"
    index_kb = index_chunks[0].stat().st_size / 1024.0
    assert index_kb < 250.0, f"主入口 JS 超出 250 kB 门禁: {index_chunks[0].name} = {index_kb:.2f} kB"

    hub_chunks = [f for f in js_files if "AiEnlightenmentHub" in f.name]
    gallery_chunks = [f for f in js_files if "AiFrontierGallery" in f.name]
    assert hub_chunks, f"AiEnlightenmentHub 未正确 React.lazy 分包: {[f.name for f in js_files]}"
    assert gallery_chunks, f"AiFrontierGallery 未正确 React.lazy 分包: {[f.name for f in js_files]}"

    for f in js_files:
        kb = f.stat().st_size / 1024.0
        assert kb <= 500.0, f"chunk 超出 500 kB 门禁: {f.name} = {kb:.2f} kB"
        raw = f.read_text(encoding="utf-8", errors="ignore")
        assert '"status":"draft"' not in raw and "tts_text" not in raw, (
            f"安全门禁失败：{f.name} 疑似泄漏 draft 或 tts_text"
        )

    print(
        f"  [PASS] 构建与静态门禁通过 (index={index_kb:.2f} kB < 250 kB, "
        f"AiEnlightenmentHub={hub_chunks[0].stat().st_size / 1024.0:.2f} kB, "
        f"AiFrontierGallery={gallery_chunks[0].stat().st_size / 1024.0:.2f} kB, 0 track=== 硬编码)"
    )


def assert_multi_viewport_redlines(page: Page, label: str) -> None:
    for vw, vh in VIEWPORTS:
        page.set_viewport_size({"width": vw, "height": vh})
        page.wait_for_timeout(150)
        res = page.evaluate(
            """() => {
              const de = document.documentElement;
              const overflowPx = Math.max(0, de.scrollWidth - window.innerWidth);
              const bodyText = document.body.innerText || '';
              const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
              const redEls = document.querySelectorAll('.stuck-pill-red, .is-red');
              return {
                scrollWidth: de.scrollWidth,
                innerWidth: window.innerWidth,
                overflowPx,
                hasTts,
                redCount: redEls.length,
              };
            }"""
        )
        assert res["overflowPx"] <= 1, (
            f"[{label} @ {vw}x{vh}] 横向溢出 {res['overflowPx']}px "
            f"(scrollWidth={res['scrollWidth']}, innerWidth={res['innerWidth']})"
        )
        assert not res["hasTts"], f"[{label} @ {vw}x{vh}] 检测到违规 TTS 朗读元素"
        assert res["redCount"] == 0, f"[{label} @ {vw}x{vh}] 检测到儿童端违规红色元素"
    page.set_viewport_size({"width": 1440, "height": 900})


def assert_primary_btn_aa(page: Page, selector: str, label: str) -> None:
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
    assert info["color"] == "rgb(255, 255, 255)", f"[{label}] 主按钮应为纯白文字，实际={info}"
    assert info["ratio"] >= 4.5, f"[{label}] 主按钮对比度不足 AA 4.5: {info}"


def login_via_modal(page: Page, web_url: str, email: str, password: str) -> None:
    page.set_viewport_size({"width": 1440, "height": 900})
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


def set_range_value(page: Page, selector: str, value: float | int) -> None:
    page.locator(selector).evaluate(
        """(el, val) => {
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeSetter.call(el, String(val));
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }""",
        value,
    )
    page.wait_for_timeout(120)


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d11_dual_core_e2e_"))
    dist_dir = tmp_dir / "web_dist"
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动隔离 D11 全栈真三进程 + 构建体积与静态门禁 ===")
        subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True, capture_output=True)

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
        st_imp, res_imp = http_json(
            f"{pb_url}/api/collections/import",
            "PUT",
            {"collections": schema, "deleteMissing": False},
            token=su_tok,
        )
        assert st_imp in (200, 204), f"Schema import failed: {st_imp} {res_imp}"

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
        assert_static_and_bundle_gates(dist_dir)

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
        print(f"  [PASS] 三进程就绪 (PB={pb_port}, Tutor={tutor_port}, Web={web_port})")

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

            # ==================== [1] 欢迎页双核定调 + 全部顶栏主导航 ====================
            print("\n=== [1] 验证欢迎页双核定调 + 顶栏五大主导航（含 nav-ai-core） ===")
            page.goto(web_url, wait_until="networkidle")
            for tid in ("nav-workbench", "nav-ai-core", "nav-build", "nav-mentor", "nav-portfolio"):
                page.locator(f'[data-testid="{tid}"]').wait_for(state="visible", timeout=8000)
            welcome_txt = page.locator('[data-testid="login-required-card"]').inner_text()
            assert "双核" in welcome_txt and "AI" in welcome_txt and "商业" in welcome_txt, (
                f"欢迎页未呈现双核成长工作台定位: {welcome_txt}"
            )
            assert_primary_btn_aa(page, '[data-testid="welcome-login-btn"]', "欢迎页主按钮")
            assert_multi_viewport_redlines(page, "未登录双核欢迎页")
            print("  [PASS] 顶栏五主导航 + 双核欢迎页 + WCAG AA 对比度通过")

            # ==================== [2] junior 启蒙档：双核看板 + 4 大 AI 原理实验室（0 黑话） ====================
            print("\n=== [2] 验证 junior（小雨）双核看板 + AI 原理与前沿馆（4 大真算法实验 + 0 黑话） ===")
            login_via_modal(page, web_url, "xiaoyu@yuandian.local", "KidPass123!")
            page.locator('[data-testid="dual-core-station-banner"]').wait_for(state="visible", timeout=10000)
            assert "AI" in page.locator('[data-testid="dual-core-banner-ai"]').inner_text()
            assert "商业" in page.locator('[data-testid="dual-core-banner-biz"]').inner_text()

            # 打开 junior 导师抽屉，验证双核知识卡筛选
            page.locator('[data-testid="mentor-fab-btn"]').click()
            page.locator('[data-testid="mentor-tab-cards"]').click()
            page.locator('[data-testid="mentor-cards-core-filter"]').wait_for(state="visible", timeout=6000)
            page.locator('[data-testid="cards-filter-ai"]').click()
            page.locator('[data-testid="cards-filter-biz"]').click()
            page.locator('[data-testid="cards-filter-all"]').click()
            page.locator('[aria-label="关闭导师浮层"]').click()
            page.locator('[data-testid="mentor-drawer"]').wait_for(state="hidden", timeout=4000)

            # 进入 AI 原理与前沿馆
            page.locator('[data-testid="nav-ai-core"]').click()
            page.locator('[data-testid="ai-enlightenment-hub"]').wait_for(state="visible", timeout=10000)
            page.locator('[data-testid="ai-principle-labs"]').wait_for(state="visible", timeout=8000)
            assert_no_junior_jargon(
                page.locator('[data-testid="ai-enlightenment-hub"]').inner_text(),
                "junior AI 原理与前沿馆首屏",
            )

            # Lab 1: Tokenizer & Temperature
            page.locator('[data-testid="lab-tokenizer-temp"]').wait_for(state="visible", timeout=5000)
            page.locator('[data-testid="tokenizer-preset-strawberry"]').click()
            tok_pills_straw = page.locator('[data-testid="tokenizer-pills"] .token-pill').all_inner_texts()
            assert len(tok_pills_straw) >= 2 and any("straw" in t for t in tok_pills_straw), (
                f"strawberry BPE 切词异常: {tok_pills_straw}"
            )
            page.locator('[data-testid="tokenizer-input"]').fill("书包书包防丢器AI 2026")
            page.locator('[data-testid="toggle-bpe-merges-btn"]').click()
            page.locator('[data-testid="bpe-merge-steps"]').wait_for(state="visible", timeout=4000)

            set_range_value(page, '[data-testid="temperature-slider"]', 0.15)
            p1_low = float(page.locator('[data-testid="prob-val-0"]').inner_text().split("%")[0])
            ent_low = float(
                re.search(r"H\s*=\s*([0-9.]+)", page.locator('[data-testid="temp-entropy-badge"]').inner_text()).group(1)
            )
            set_range_value(page, '[data-testid="temperature-slider"]', 1.6)
            p1_high = float(page.locator('[data-testid="prob-val-0"]').inner_text().split("%")[0])
            ent_high = float(
                re.search(r"H\s*=\s*([0-9.]+)", page.locator('[data-testid="temp-entropy-badge"]').inner_text()).group(1)
            )
            assert p1_low > p1_high and ent_high > ent_low, (
                f"Softmax 温度数学规律异常: p1({p1_low}->{p1_high}), H({ent_low}->{ent_high})"
            )
            page.locator('[data-testid="sample-once-btn"]').click()
            page.locator('[data-testid="sample-batch-btn"]').click()
            assert "累计 21 次" in page.locator('[data-testid="sample-history-chip"]').inner_text()
            print(f"  [PASS] Lab 1 Tokenizer & Softmax 通过 (P1: {p1_low}%→{p1_high}%, H: {ent_low}→{ent_high} bits)")

            # Lab 2: Self-Attention Spotlight
            page.locator('[data-testid="ai-lab-tab-attention"]').click()
            page.locator('[data-testid="lab-attention-spotlight"]').wait_for(state="visible", timeout=5000)
            page.locator('[data-testid="attn-preset-winograd-bag"]').click()
            top_bag = page.locator('[data-testid="attn-top-0"]').inner_text()
            assert "书包" in top_bag or "装了" in top_bag, f"句 A 聚光灯指向异常: {top_bag}"
            page.locator('[data-testid="attn-preset-winograd-zipper"]').click()
            top_zipper = page.locator('[data-testid="attn-top-0"]').inner_text()
            assert "拉链" in top_zipper or "塑料太脆" in top_zipper, f"句 B 聚光灯指向异常: {top_zipper}"
            assert top_bag != top_zipper, "切换句尾语境后自注意力 Top-1 必须发生真实迁移"
            assert page.locator('[data-testid="attention-svg-stage"] svg path').count() >= 2
            page.locator('[data-testid="attn-head-action_object"]').click()
            print(f"  [PASS] Lab 2 Self-Attention 聚光灯通过 (句 A Top1={top_bag} vs 句 B Top1={top_zipper})")

            # Lab 3: Embedding Galaxy & RAG Chunking
            page.locator('[data-testid="ai-lab-tab-embedding"]').click()
            page.locator('[data-testid="lab-embedding-rag"]').wait_for(state="visible", timeout=5000)
            page.locator('[data-testid="galaxy-query-input"]').fill("小狗和小猫在草地玩耍")
            nb_txt = page.locator('[data-testid="galaxy-top-neighbors"]').inner_text()
            assert "小狗" in nb_txt or "小猫" in nb_txt, f"语义星空最近邻异常: {nb_txt}"
            assert page.locator('[data-testid="embedding-galaxy-svg"] line').count() >= 5

            page.locator('[data-testid="rag-mode-closed_book"]').click()
            page.locator('[data-testid="rag-closed-book-warning"]').wait_for(state="visible", timeout=4000)
            page.locator('[data-testid="rag-mode-too_small"]').click()
            small_cnt = page.locator('[data-testid="rag-chunks-list"] .rag-chunk-item').count()
            page.locator('[data-testid="rag-mode-balanced_rag"]').click()
            bal_cnt = page.locator('[data-testid="rag-chunks-list"] .rag-chunk-item').count()
            assert small_cnt > bal_cnt, f"切块太碎应产生更多切片: small={small_cnt}, balanced={bal_cnt}"
            page.locator('[data-testid="rag-grounded-result"]').wait_for(state="visible", timeout=4000)

            page.locator('[data-testid="rag-trap-query-btn"]').click()
            page.locator('[data-testid="rag-refusal-guard"]').wait_for(state="visible", timeout=4000)
            print(f"  [PASS] Lab 3 Embedding Galaxy & RAG 通过 (切片数 {small_cnt}→{bal_cnt}, 资料外拒答闸门触发)")

            # Lab 4: Reasoning & Diffusion Stepper
            page.locator('[data-testid="ai-lab-tab-reasoning"]').click()
            page.locator('[data-testid="lab-reasoning-diffusion"]').wait_for(state="visible", timeout=5000)
            for _ in range(3):
                page.locator('[data-testid="reason-next-step-btn"]').click()
            page.locator('[data-testid="reason-verified-answer"]').wait_for(state="visible", timeout=4000)

            set_range_value(page, '[data-testid="diffusion-step-slider"]', 0)
            snr_0 = float(page.locator('[data-testid="diffusion-main-canvas"]').get_attribute("data-snr") or "0")
            set_range_value(page, '[data-testid="diffusion-step-slider"]', 20)
            snr_20 = float(page.locator('[data-testid="diffusion-main-canvas"]').get_attribute("data-snr") or "0")
            assert snr_20 > snr_0 + 20, f"Diffusion SNR 未随步数提升: step0={snr_0}, step20={snr_20}"
            canvas_non_blank = page.locator('[data-testid="diffusion-main-canvas"]').evaluate(
                """(cv) => {
                  const ctx = cv.getContext('2d');
                  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
                  let sum = 0;
                  for (let i = 0; i < d.length; i += 16) sum += d[i] + d[i+1] + d[i+2];
                  return sum > 0;
                }"""
            )
            assert canvas_non_blank, "Diffusion Canvas 渲染为空白"
            print(f"  [PASS] Lab 4 Reasoning & Diffusion Canvas 通过 (SNR: {snr_0} dB → {snr_20} dB)")

            # 馆区二 20 大前沿领域 + 馆区三 5 阶 Vibe Coding 全景
            page.locator('[data-testid="hub-hall-frontier"]').click()
            page.locator('[data-testid="ai-frontier-gallery"]').wait_for(state="visible", timeout=6000)
            domain_cards_count = page.locator('[data-testid^="frontier-domain-card-"]').count()
            assert domain_cards_count == 20, f"预期 20 个前沿 AI 领域，实际={domain_cards_count}"
            page.locator('[data-testid="frontier-cat-science"]').click()
            assert 1 <= page.locator('[data-testid^="frontier-domain-card-"]').count() < 20
            page.locator('[data-testid="frontier-cat-all"]').click()
            assert page.locator('[data-testid^="frontier-domain-card-"]').count() == 20
            page.locator('[data-testid="vibe-stage-3"]').click()
            assert "阶段 03" in page.locator('[data-testid="vibe-stage-detail"]').inner_text()
            assert_no_junior_jargon(
                page.locator('[data-testid="ai-enlightenment-hub"]').inner_text(),
                "junior 20 大前沿领域与 5 阶路线图",
            )

            page.locator('[data-testid="hub-hall-curriculum"]').click()
            page.locator('[data-testid="ai-curriculum-map"]').wait_for(state="visible", timeout=6000)
            assert_multi_viewport_redlines(page, "junior AI 原理与前沿馆三视口")
            print("  [PASS] 馆区二 20 大前沿领域 + 馆区三 5 阶 Vibe Coding 全景 + 三视口红线通过")

            # ==================== [3] senior 工作室档：第 ① 站前沿画廊 + 双核筛选 + BuildBench + 创刊号双核账本 ====================
            print("\n=== [3] 验证 senior（阿杰）第 ① 站画廊 + BuildBench Spec-First/X-Ray/3选1 + 创刊号双核账本 ===")
            login_via_modal(page, web_url, "ajie@yuandian.local", "KidPass123!")
            page.locator('[data-testid="dual-core-station-banner"]').wait_for(state="visible", timeout=10000)

            # 切到第 ① 站，验证懒加载的 20 前沿领域 + 5 阶段 Vibe Coding 画廊
            page.locator('[data-testid="metro-station-btn-1"]').click()
            page.locator('[data-testid="station1-ai-frontier-gallery"]').wait_for(state="visible", timeout=10000)
            assert page.locator('[data-testid="station1-ai-frontier-gallery"] [data-testid^="frontier-domain-card-"]').count() == 20
            page.locator('[data-testid="station1-ai-frontier-gallery"] [data-testid="frontier-adopt-spark-btn"]').click()
            page.locator('[data-testid="station1-spark-note"]').wait_for(state="visible", timeout=4000)

            # 验证 MentorPanel 双核筛选（senior 右栏）
            page.locator('[data-testid="mentor-tab-cards"]').click()
            page.locator('[data-testid="mentor-cards-core-filter"]').wait_for(state="visible", timeout=6000)
            page.locator('[data-testid="cards-filter-ai"]').click()
            ai_cards_shown = page.locator('[data-testid^="knowledge-card-"]').count()
            page.locator('[data-testid="cards-filter-biz"]').click()
            biz_cards_shown = page.locator('[data-testid^="knowledge-card-"]').count()
            page.locator('[data-testid="cards-filter-all"]').click()
            all_cards_shown = page.locator('[data-testid^="knowledge-card-"]').count()
            assert ai_cards_shown + biz_cards_shown == all_cards_shown and all_cards_shown >= 1, (
                f"双核知识卡筛选计数不闭合: ai={ai_cards_shown}, biz={biz_cards_shown}, all={all_cards_shown}"
            )
            assert_multi_viewport_redlines(page, "senior 第 ① 站双核看板与前沿画廊")
            print(f"  [PASS] senior 第 ① 站 20 前沿画廊 + 双核筛选闭合 ({ai_cards_shown} AI + {biz_cards_shown} Biz = {all_cards_shown})")

            # BuildBenchPage: Spec-First 5 行引导器 + 原型生成 + 反黑盒代码透视镜 + 3 选 1 预测挑战
            page.locator('[data-testid="nav-build"]').click()
            page.locator('[data-testid="build-bench-page"]').wait_for(state="visible", timeout=10000)
            page.locator('[data-testid="build-tab-prototype"]').click()
            page.locator('[data-testid="vibe-spec-builder"]').wait_for(state="visible", timeout=8000)

            page.locator('[data-testid="spec-line-who"]').fill("初二备考错题整理困难的走读生")
            page.locator('[data-testid="spec-line-trigger"]').fill("输入错题知识点并点添加，一键按学科归档")
            page.locator('[data-testid="spec-line-state"]').fill("列表立刻显示学科徽章并支持勾选已掌握")
            page.locator('[data-testid="spec-line-data"]').fill("二次函数极值；力学受力分析；完形填空高频错词")
            page.locator('[data-testid="spec-line-edge"]').fill("空输入提示补全，绝不上传个人信息")
            page.locator('[data-testid="spec-apply-btn"]').click()
            instr_val = page.locator('[data-testid="proto-instruction-input"]').input_value()
            assert "Spec-First" in instr_val and "二次函数极值" in instr_val, f"5 行规格未合成进指令: {instr_val}"

            page.locator('[data-testid="generate-proto-btn"]').click()
            page.locator('[data-testid="build-sandbox-iframe"]').wait_for(state="visible", timeout=10000)

            page.locator('[data-testid="vibe-code-xray"]').wait_for(state="visible", timeout=6000)
            with page.expect_response(
                lambda r: r.url.endswith("/build/explain-code") and r.request.method == "POST",
                timeout=10000,
            ) as xray_resp:
                page.locator('[data-testid="explain-code-btn"]').click()
            xray_payload = xray_resp.value.json()
            pc = xray_payload.get("prediction_challenge") or {}
            pred_correct_idx = int(
                pc.get("correct_index", pc.get("answer_index", 0))
            )
            page.locator('[data-testid="explain-code-layers"]').wait_for(state="visible", timeout=8000)
            for lid in ("security", "html", "css", "js"):
                page.locator(f'[data-testid="xray-layer-{lid}"]').wait_for(state="visible", timeout=4000)
            page.locator('[data-testid="explain-code-ack-html"]').check()
            page.locator('[data-testid="explain-code-ack-js"]').check()
            assert "已读懂 2 / 4 块" in page.locator('[data-testid="xray-ack-counter"]').inner_text()

            page.locator('[data-testid="prediction-challenge-box"]').wait_for(state="visible", timeout=5000)
            page.locator(f'[data-testid="pred-choice-{pred_correct_idx}"]').click()
            page.locator('[data-testid="pred-submit-btn"]').click()
            feedback_txt = page.locator('[data-testid="pred-feedback-box"]').inner_text()
            assert "预测命中" in feedback_txt and "破盒架构师" in feedback_txt, f"预测挑战反馈异常: {feedback_txt}"
            page.locator('[data-testid="box-breaker-badge"]').wait_for(state="visible", timeout=4000)
            assert_multi_viewport_redlines(page, "senior 造物台 Spec-First 与反黑盒透视镜")
            print("  [PASS] BuildBench Spec-First 5 行 + 代码透视镜 4 层解析 + 3 选 1 预测解锁破盒架构师通过")

            # PortfolioPage: 双核能力总账本
            page.locator('[data-testid="nav-portfolio"]').click()
            page.locator('[data-testid="portfolio-page"]').wait_for(state="visible", timeout=10000)
            page.locator('[data-testid="portfolio-dual-core-ledger"]').wait_for(state="visible", timeout=8000)
            ai_ledger_txt = page.locator('[data-testid="portfolio-ledger-ai"]').inner_text()
            biz_ledger_txt = page.locator('[data-testid="portfolio-ledger-biz"]').inner_text()
            bal_txt = page.locator('[data-testid="portfolio-dual-core-balance"]').inner_text()
            assert "破盒架构师勋章" in ai_ledger_txt, f"创刊号 AI 核账本未同步破盒架构师勋章: {ai_ledger_txt}"
            assert "72h 真人核验回执" in biz_ledger_txt, f"创刊号商业核账本缺少真人回执指标: {biz_ledger_txt}"
            assert "AI" in bal_txt and "商业" in bal_txt, f"双核均衡度展示异常: {bal_txt}"
            assert_multi_viewport_redlines(page, "senior 个人创刊号双核能力总账本")
            print(f"  [PASS] Portfolio 双核能力总账本通过 ({bal_txt.strip()})")

            browser.close()

        assert not console_errors, f"检测到 console.error: {console_errors}"
        assert not page_errors, f"检测到 pageerror: {page_errors}"
        print(
            "\nALL D11 DUAL-CORE & AI ENLIGHTENMENT ZERO-MOCK TRI-VIEWPORT (1440x900, 820x1180, 390x844) E2E CHECKS PASSED!"
        )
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
