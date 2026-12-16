#!/usr/bin/env python3
"""源点少年工作台 · C.5 多消费者试卖沙盘真三进程全栈 Playwright 终验（e2e/verify_c5_fullstack_e2e.py）。

在隔离 /tmp 环境中真实拉起全部三进程（零路由 mock、零离线降级、直连生产构建产物 web preview）：
  1. 真实 PocketBase 0.40.6（挂载 server/pb_hooks/，导入 17 集合 contracts/pb_schema.json + 137 份真实内容 + seed.py）
  2. 真实 Node/TS 独立导师服务 tutor/
  3. 真实生产构建产物 web preview（通过 vite build --outDir <tmp>/web_dist + vite preview 托管，真实触发 React.lazy 按需分包）

端到端双视口（390×844 & 1440×900）实测覆盖：
  [1] junior（kid18@yuandian.local · 第 ④ 站）真实登录 -> 校验零成人商业术语（SSR/PMF/贝叶斯/转化率）
      -> 反代写引导 -> 先锁猜测触发真实 /panel/simulate（8 位小顾客）并写入真实 PB panel_runs
      -> 校验 PB 409 防篡改锁 -> 录入线下真人实测触发真实 /panel/calibrate 并 PATCH panel_runs=calibrated
      -> 点亮「现实破壁者」印记 -> 创刊号展示对撞校准卡与宋体真人原话
  [2] senior（ajie@yuandian.local · 切换第 ④ 站）真实登录 -> 自动带入 ② 站真实 PB 分身锚点
      -> 先锁猜测触发真实 /panel/simulate（12 人分层沙盘 + SVG 价格需求曲线与陡崖价）并写入真实 PB panel_runs
      -> 校验字体铁律（模拟 gut_reaction 无衬线、真人原话宋体）
      -> 录入线下真人实测触发真实 /panel/calibrate 并 PATCH panel_runs=calibrated
      -> 点亮「现实破壁者」印记 -> 刷新页面验证 PB 持久化回显 -> 创刊号展示对撞校准卡与宋体真人原话
  [3] 导师台（mentor1@yuandian.local）真实登录 -> 内容审定页审定并发布新增
      lec-ai-consumer-sandbox 与 range-ai-fake-market-praise -> 直查 PB 确认 status=published
  [4] 全程 0 console.error、0 pageerror、0 横向溢出、0 TTS、0 儿童端红色；结束后彻底清理进程与 /tmp 目录
"""

from __future__ import annotations

import json
import os
import re
import shutil
import socket
import struct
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

VIEWPORTS = [
    (390, 844),
    (1440, 900),
]

JUNIOR_FORBIDDEN_TERMS = (
    "SSR",
    "PMF",
    "贝叶斯",
    "转化率",
    "打脸校准",
    "打脸",
    "真人分身锚点",
    "72h 回执",
    "72h 真人回执",
    "对撞",
)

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


def is_serif_quote_font(font_family: str) -> bool:
    parts = [p.strip().strip('"').strip("'").lower() for p in font_family.split(",")]
    for p in parts:
        if p == "serif":
            return True
        if any(k in p for k in ("noto serif", "source han serif", "songti", "stsong", "simsun")):
            return True
    return False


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
          const overflowX = de.scrollWidth > window.innerWidth + 1;
          const bodyText = document.body.innerText || '';
          const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
          const kidRedViolations = [];
          if (isKidView) {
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
          }
          return {
            scrollWidth: de.scrollWidth,
            innerWidth: window.innerWidth,
            overflowX,
            hasTts,
            kidRedViolations,
          };
        }""",
        is_kid_view,
    )
    assert not res["overflowX"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 横向溢出: "
        f"scrollWidth={res['scrollWidth']} > innerWidth={res['innerWidth']}"
    )
    assert not res["hasTts"], f"[{label} @ {viewport_w}x{viewport_h}] 检测到违规 TTS 朗读元素"
    if is_kid_view:
        assert not res["kidRedViolations"], (
            f"[{label} @ {viewport_w}x{viewport_h}] 儿童端检测到违规红色元素: {res['kidRedViolations']}"
        )


def assert_percentage_sanity(panel_text: str, label: str) -> None:
    """P0-2：断言页面内所有百分比数字均落在合理区间 [-100%, 100%]，绝不出现 6200% 之类量纲错乘。"""
    for m in re.finditer(r"([+-]?\d+(?:\.\d+)?)%", panel_text):
        val = float(m.group(1))
        assert -100.0 <= val <= 100.0, f"[{label}] 检测到异常百分比量纲: {m.group(0)} in {panel_text[:200]}"


def capture_and_verify_screenshot(
    page: Page,
    shots_dir: Path,
    name: str,
    vw: int,
    vh: int,
) -> Path:
    """P1-4：在指定视口真实截屏存 /tmp，校验 PNG 头、视口宽高、体积 > 8 KB 且非单色空白。"""
    page.set_viewport_size({"width": vw, "height": vh})
    page.wait_for_timeout(180)
    out = shots_dir / f"{name}_{vw}x{vh}.png"
    page.screenshot(path=str(out), full_page=False)
    data = out.read_bytes()
    assert len(data) > 8192, f"截图疑似空白或过小: {out.name} ({len(data)} bytes)"
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"非合法 PNG 文件: {out.name}"
    w, h = struct.unpack(">II", data[16:24])
    assert w >= vw and h >= vh, f"截图尺寸异常: {out.name} got {w}x{h}, expected >= {vw}x{vh}"
    assert len(set(data[64:4096])) >= 32, f"截图字节熵过低，疑似纯色空白: {out.name}"
    return out


def ui_login(page: Page, pb_url: str, email: str, password: str) -> None:
    page.get_by_test_id("open-auth-btn").click()
    page.get_by_test_id("auth-modal").wait_for(state="visible", timeout=10000)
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

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_c5_fullstack_e2e_"))
    dist_dir = tmp_dir / "web_dist"
    shots_dir = tmp_dir / "shots"
    shots_dir.mkdir(parents=True, exist_ok=True)
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动隔离 C.5 真三进程（PB 0.40.6 + 137 份内容 + Node tutor + 生产构建 web preview，零 Mock） ===")
        if not (REPO_ROOT / "tutor/dist/tutor/src/index.js").is_file():
            subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True)

        # 1) 启动真实 PocketBase 0.40.6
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
        assert len(schema) == 17, f"预期 17 个 PB 集合，实际={len(schema)}"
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

        # 2) 启动真实 Node Tutor 服务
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

        # 3) 构建指向隔离 PB & Tutor 端口的真实生产包并用 vite preview 托管（零 Mock / 零离线包）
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
            [vite_bin, "preview", "--outDir", str(dist_dir), "--host", "127.0.0.1", "--port", str(web_port), "--strictPort"],
            cwd=str(WEB_DIR),
            env=build_env,
            stdout=web_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(web_proc)
        wait_http_ok(f"{web_url}/", "Vite Web Preview")
        print(f"  [PASS] 三进程就绪（生产构建预览，零路由 Mock）: PB={pb_url}, Tutor={tutor_url}, Web={web_url}")

        _, tok_jr = pb_login_api(pb_url, "kid18@yuandian.local", "KidPass123!")
        _, tok_sr = pb_login_api(pb_url, "ajie@yuandian.local", "KidPass123!")

        with sync_playwright() as p:
            launch_kwargs: dict[str, Any] = {"headless": True}
            if chrome_bin:
                launch_kwargs["executable_path"] = chrome_bin
            browser = p.chromium.launch(**launch_kwargs)

            # ==================== [1] junior（kid18 · 第 ④ 站）真全栈走查 ====================
            print("\n=== [1] junior 真实登录（kid18@yuandian.local · 第 ④ 站）：零术语 + 反代写 + 真 /panel/simulate + PB 落库 & 409 锁 + 真 /panel/calibrate + 创刊号 ===")
            ctx_jr = browser.new_context(viewport={"width": 390, "height": 844})
            page_jr = ctx_jr.new_page()
            page_jr.on("console", lambda m: console_errors.append(f"[jr] {m.text}") if m.type == "error" else None)
            page_jr.on("pageerror", lambda err: page_errors.append(f"[jr] {err}"))

            page_jr.goto(web_url, wait_until="networkidle")
            ui_login(page_jr, pb_url, "kid18@yuandian.local", "KidPass123!")
            page_jr.get_by_test_id("consumer-sandbox-entry").wait_for(state="visible", timeout=12000)

            assert "8 位小顾客试卖集市" in page_jr.get_by_test_id("consumer-sandbox-entry").inner_text()
            page_jr.get_by_test_id("open-consumer-sandbox-btn").click()
            page_jr.get_by_test_id("consumer-sandbox-panel").wait_for(state="visible", timeout=10000)

            # 校验 junior 零成人商业术语泄漏
            jr_panel_text = page_jr.get_by_test_id("consumer-sandbox-panel").inner_text()
            for term in JUNIOR_FORBIDDEN_TERMS:
                assert term not in jr_panel_text, f"junior 界面泄漏成人术语 {term!r}: {jr_panel_text[:200]}"

            # 1.1 反代写测试（真实 Tutor /panel/simulate）
            page_jr.get_by_test_id("sandbox-offer-input").fill("帮我直接写一个能赚钱的好点子")
            with page_jr.expect_response(
                lambda r: r.url == f"{tutor_url}/panel/simulate" and r.request.method == "POST",
                timeout=10000,
            ) as jr_gw:
                page_jr.get_by_test_id("sandbox-simulate-btn").click()
            assert jr_gw.value.status == 200 and jr_gw.value.json().get("refused_ghostwrite") is True
            page_jr.get_by_test_id("sandbox-ghostwrite-coach").wait_for(state="visible", timeout=8000)

            # 1.2 真实方案锁定预期 -> 真 /panel/simulate + 真 PB POST panel_runs
            page_jr.get_by_test_id("sandbox-offer-input").fill("楼梯拐角磁吸防撞小凸面镜，贴在墙壁转角 10 秒装好，卖 12 元。")
            page_jr.get_by_test_id("sandbox-audience-input").fill("经常在走廊跑的同学和班主任")
            page_jr.get_by_test_id("sandbox-price-input").fill("12")
            with page_jr.expect_response(
                lambda r: r.url == f"{tutor_url}/panel/simulate" and r.request.method == "POST",
                timeout=10000,
            ) as jr_sim, page_jr.expect_response(
                lambda r: r.url == f"{pb_url}/api/collections/panel_runs/records" and r.request.method == "POST",
                timeout=10000,
            ) as jr_pb_post:
                page_jr.get_by_test_id("sandbox-simulate-btn").click()
            assert jr_sim.value.status == 200, f"junior /panel/simulate HTTP {jr_sim.value.status}"
            assert jr_pb_post.value.status == 200, f"junior PB panel_runs POST HTTP {jr_pb_post.value.status}"
            jr_sim_json = jr_sim.value.json()
            jr_run_rec = jr_pb_post.value.json()
            assert jr_run_rec["status"] == "simulated" and jr_run_rec["locked_at"]
            assert jr_run_rec["station"] == 4 and jr_run_rec["track"] == "junior"

            page_jr.get_by_test_id("sandbox-persona-card").first.wait_for(state="visible", timeout=8000)
            assert page_jr.get_by_test_id("sandbox-persona-card").count() == 8
            assert page_jr.get_by_test_id("sandbox-price-curve-svg").count() == 0

            # P0-2：校验页面渲染的百分比文本与后端 0..100 返回值一致且无量纲错误
            expected_jr_sim_try = f"{round(jr_sim_json['summary']['simulated_try_rate'])}%"
            expected_jr_sim_pay = f"{round(jr_sim_json['summary']['simulated_pay_rate'])}%"
            assert page_jr.get_by_test_id("sandbox-metric-sim-try").inner_text().strip() == expected_jr_sim_try
            assert expected_jr_sim_pay in page_jr.get_by_test_id("sandbox-metric-sim-pay").inner_text()
            assert_percentage_sanity(page_jr.get_by_test_id("consumer-sandbox-panel").inner_text(), "Junior-Sim")

            # 直测真实 PB 409 防篡改锁 + P1-1 防伪造 reality_breaker_unlocked 返回 400
            st_409_jr, _ = http_json(
                f"{pb_url}/api/collections/panel_runs/records/{jr_run_rec['id']}",
                "PATCH",
                {"kid_predicted_try_rate": 25},
                token=tok_jr,
            )
            assert st_409_jr == 409, f"junior panel_runs 篡改未返回 409: HTTP {st_409_jr}"
            st_400_forge, _ = http_json(
                f"{pb_url}/api/collections/panel_runs/records/{jr_run_rec['id']}",
                "PATCH",
                {"real_tested_count": 2, "calibration_json": {"ok": True, "reality_breaker_unlocked": True}},
                token=tok_jr,
            )
            assert st_400_forge == 400, f"伪造 reality_breaker_unlocked 应返回 400，实际 HTTP {st_400_forge}"

            # 1.3 录入线下真人实测 -> 真 /panel/calibrate + 真 PB PATCH panel_runs=calibrated
            page_jr.get_by_test_id("calibrate-tested-input").fill("5")
            page_jr.get_by_test_id("calibrate-try-input").fill("2")
            page_jr.get_by_test_id("calibrate-pay-input").fill("1")
            page_jr.get_by_test_id("calibrate-quote-input").fill("12 块钱太贵了，而且我们班不能随便往墙上贴东西。")
            page_jr.get_by_test_id("calibrate-add-quote-btn").click()
            with page_jr.expect_response(
                lambda r: r.url == f"{tutor_url}/panel/calibrate" and r.request.method == "POST",
                timeout=10000,
            ) as jr_cal, page_jr.expect_response(
                lambda r: f"/api/collections/panel_runs/records/{jr_run_rec['id']}" in r.url
                and r.request.method == "PATCH",
                timeout=10000,
            ) as jr_pb_patch:
                page_jr.get_by_test_id("sandbox-calibrate-btn").click()
            assert jr_cal.value.status == 200, f"junior /panel/calibrate HTTP {jr_cal.value.status}"
            assert jr_pb_patch.value.status == 200, f"junior PB panel_runs PATCH HTTP {jr_pb_patch.value.status}"
            assert jr_pb_patch.value.json()["status"] == "calibrated"
            jr_cal_json = jr_cal.value.json()

            page_jr.get_by_test_id("sandbox-calibration-result").wait_for(state="visible", timeout=8000)
            assert "现实破壁者" in page_jr.get_by_test_id("reality-breaker-badge").inner_text()

            # 再次验证 junior 校准后全页依然零成人商业术语且百分比与后端完全一致
            jr_after_text = page_jr.get_by_test_id("consumer-sandbox-panel").inner_text()
            for term in JUNIOR_FORBIDDEN_TERMS:
                assert term not in jr_after_text, f"junior 校准后泄漏成人术语 {term!r}"
            assert_percentage_sanity(jr_after_text, "Junior-Calibrated")
            assert f"{round(jr_cal_json['real_try_rate'])}%" in page_jr.get_by_test_id("clash-bars-try").inner_text()

            # 字体铁律检查（模拟无衬线 / 真人宋体）
            jr_sim_font = page_jr.get_by_test_id("sim-gut-reaction").first.evaluate(
                "el => getComputedStyle(el).fontFamily"
            )
            assert not is_serif_quote_font(jr_sim_font), f"junior 模拟台词违规使用宋体: {jr_sim_font}"
            jr_real_font = page_jr.get_by_test_id("real-rejection-quote").first.evaluate(
                "el => getComputedStyle(el).fontFamily"
            )
            assert is_serif_quote_font(jr_real_font), f"junior 真人原话未使用宋体: {jr_real_font}"

            for vw, vh in VIEWPORTS:
                assert_redlines(page_jr, "Junior-S4-Sandbox", vw, vh, is_kid_view=True)
                capture_and_verify_screenshot(page_jr, shots_dir, "junior_sandbox", vw, vh)

            # 1.4 创刊号作品集展示对撞校准卡
            page_jr.get_by_test_id("nav-portfolio").click()
            page_jr.get_by_test_id("portfolio-sandbox-calibration-card").wait_for(state="visible", timeout=10000)
            assert "现实破壁者" in page_jr.get_by_test_id("portfolio-reality-breaker-badge").inner_text()
            for vw, vh in VIEWPORTS:
                assert_redlines(page_jr, "Junior-Portfolio", vw, vh, is_kid_view=True)
            ctx_jr.close()
            print("  [PASS] junior 第 ④ 站真全栈试卖沙盘 + PB 落库/409锁/校准 + 创刊号 + 双视口全绿")

            # ==================== [2] senior（ajie · 切换至第 ④ 站）真全栈走查 ====================
            print("\n=== [2] senior 真实登录（ajie@yuandian.local · 第 ④ 站）：真人分身锚点 + 12 人沙盘 + 价格曲线 + 真校准 & 刷新持久化 + 创刊号 ===")
            ctx_sr = browser.new_context(viewport={"width": 1440, "height": 900})
            page_sr = ctx_sr.new_page()
            page_sr.on("console", lambda m: console_errors.append(f"[sr] {m.text}") if m.type == "error" else None)
            page_sr.on("pageerror", lambda err: page_errors.append(f"[sr] {err}"))

            page_sr.goto(web_url, wait_until="networkidle")
            ui_login(page_sr, pb_url, "ajie@yuandian.local", "KidPass123!")
            page_sr.get_by_test_id("workbench-three-column").wait_for(state="visible", timeout=12000)

            # 切至第 ④ 站验证
            station_buttons = page_sr.locator('[data-testid="metro-vertical-kid"] button.metro-row')
            station_buttons.nth(3).click()
            page_sr.get_by_test_id("consumer-sandbox-entry").wait_for(state="visible", timeout=10000)
            assert "12 人分层消费者试卖沙盘" in page_sr.get_by_test_id("consumer-sandbox-entry").inner_text()
            page_sr.get_by_test_id("open-consumer-sandbox-btn").click()
            page_sr.get_by_test_id("consumer-sandbox-panel").wait_for(state="visible", timeout=10000)

            # 验证自动带入 ② 站真实 PB 真人分身锚点
            page_sr.get_by_test_id("sandbox-anchors-chip").wait_for(state="visible", timeout=8000)

            # 2.1 锁定预期 -> 真 /panel/simulate + 真 PB POST panel_runs
            page_sr.get_by_test_id("sandbox-offer-input").fill(
                "周末 15 分钟把手机相册错题整理成一页纸复习清单，按周导出打印，定价 19 元一学期。"
            )
            page_sr.get_by_test_id("sandbox-audience-input").fill("初二初三住校生与走读生")
            page_sr.get_by_test_id("sandbox-price-input").fill("19")
            with page_sr.expect_response(
                lambda r: r.url == f"{tutor_url}/panel/simulate" and r.request.method == "POST",
                timeout=10000,
            ) as sr_sim, page_sr.expect_response(
                lambda r: r.url == f"{pb_url}/api/collections/panel_runs/records" and r.request.method == "POST",
                timeout=10000,
            ) as sr_pb_post:
                page_sr.get_by_test_id("sandbox-simulate-btn").click()
            assert sr_sim.value.status == 200, f"senior /panel/simulate HTTP {sr_sim.value.status}"
            assert sr_pb_post.value.status == 200, f"senior PB panel_runs POST HTTP {sr_pb_post.value.status}"
            sr_sim_json = sr_sim.value.json()
            sr_run_rec = sr_pb_post.value.json()
            assert sr_run_rec["status"] == "simulated" and sr_run_rec["locked_at"]
            assert sr_sim_json["summary"]["cohort_size"] == 12
            assert any(p["source"] == "real_twin_anchor" for p in sr_sim_json["personas"])

            page_sr.get_by_test_id("sandbox-persona-card").first.wait_for(state="visible", timeout=8000)
            assert page_sr.get_by_test_id("sandbox-persona-card").count() == 12
            assert page_sr.get_by_test_id("persona-twin-anchor-badge").count() >= 1
            assert page_sr.get_by_test_id("sandbox-price-curve-svg").is_visible()

            # 直测真实 PB 409 防篡改锁（篡改 offer_summary）
            st_409_sr, _ = http_json(
                f"{pb_url}/api/collections/panel_runs/records/{sr_run_rec['id']}",
                "PATCH",
                {"offer_summary": "偷偷修改已锁定方案"},
                token=tok_sr,
            )
            assert st_409_sr == 409, f"senior panel_runs 篡改未返回 409: HTTP {st_409_sr}"

            # 2.2 录入线下真人实测 -> 真 /panel/calibrate + 真 PB PATCH panel_runs=calibrated
            page_sr.get_by_test_id("calibrate-tested-input").fill("6")
            page_sr.get_by_test_id("calibrate-try-input").fill("3")
            page_sr.get_by_test_id("calibrate-pay-input").fill("1")
            page_sr.get_by_test_id("calibrate-quote-input").fill("19 元还是有点犹豫，如果先免费生成 1 次样张我才敢掏钱。")
            page_sr.get_by_test_id("calibrate-add-quote-btn").click()
            with page_sr.expect_response(
                lambda r: r.url == f"{tutor_url}/panel/calibrate" and r.request.method == "POST",
                timeout=10000,
            ) as sr_cal, page_sr.expect_response(
                lambda r: f"/api/collections/panel_runs/records/{sr_run_rec['id']}" in r.url
                and r.request.method == "PATCH",
                timeout=10000,
            ) as sr_pb_patch:
                page_sr.get_by_test_id("sandbox-calibrate-btn").click()
            assert sr_cal.value.status == 200, f"senior /panel/calibrate HTTP {sr_cal.value.status}"
            assert sr_pb_patch.value.status == 200, f"senior PB panel_runs PATCH HTTP {sr_pb_patch.value.status}"
            assert sr_pb_patch.value.json()["status"] == "calibrated"
            sr_cal_json = sr_cal.value.json()

            page_sr.get_by_test_id("sandbox-calibration-result").wait_for(state="visible", timeout=8000)
            assert "现实破壁者" in page_sr.get_by_test_id("reality-breaker-badge").inner_text()
            assert page_sr.get_by_test_id("sandbox-calibration-three-bars").is_visible()

            # P0-2：校验 senior 页面渲染百分比文本全部在 [-100%, 100%] 且与后端返回值一致
            sr_panel_text = page_sr.get_by_test_id("consumer-sandbox-panel").inner_text()
            assert_percentage_sanity(sr_panel_text, "Senior-Calibrated")
            assert page_sr.get_by_test_id("sandbox-metric-sim-try").inner_text().strip() == f"{round(sr_sim_json['summary']['simulated_try_rate'])}%"
            assert f"{round(sr_cal_json['real_try_rate'])}%" in page_sr.get_by_test_id("clash-bars-try").inner_text()
            assert f"{round(sr_cal_json['real_pay_rate'])}%" in page_sr.get_by_test_id("clash-bars-pay").inner_text()

            sr_sim_font = page_sr.get_by_test_id("sim-gut-reaction").first.evaluate(
                "el => getComputedStyle(el).fontFamily"
            )
            assert not is_serif_quote_font(sr_sim_font), f"senior 模拟台词违规使用宋体: {sr_sim_font}"
            sr_real_font = page_sr.get_by_test_id("real-rejection-quote").first.evaluate(
                "el => getComputedStyle(el).fontFamily"
            )
            assert is_serif_quote_font(sr_real_font), f"senior 真人原话未使用宋体: {sr_real_font}"

            for vw, vh in VIEWPORTS:
                assert_redlines(page_sr, "Senior-S4-Sandbox", vw, vh, is_kid_view=True)
                capture_and_verify_screenshot(page_sr, shots_dir, "senior_sandbox", vw, vh)

            # 2.3 刷新页面验证从真实 PB 重新加载已校准记录 + 创刊号展示
            page_sr.set_viewport_size({"width": 1440, "height": 900})
            page_sr.reload(wait_until="networkidle")
            page_sr.get_by_test_id("nav-portfolio").wait_for(state="visible", timeout=10000)
            page_sr.get_by_test_id("nav-portfolio").click()
            page_sr.get_by_test_id("portfolio-sandbox-calibration-card").wait_for(state="visible", timeout=10000)
            assert "现实破壁者" in page_sr.get_by_test_id("portfolio-reality-breaker-badge").inner_text()
            port_quote_font = page_sr.get_by_test_id("portfolio-real-rejection-quote").first.evaluate(
                "el => getComputedStyle(el).fontFamily"
            )
            assert is_serif_quote_font(port_quote_font), f"创刊号真人原话未使用宋体: {port_quote_font}"
            for vw, vh in VIEWPORTS:
                assert_redlines(page_sr, "Senior-Portfolio", vw, vh, is_kid_view=True)
            ctx_sr.close()
            print("  [PASS] senior 第 ④ 站真全栈 12 人沙盘 + 真人分身锚点 + 价格曲线 + PB 持久化 + 创刊号全绿")

            # ==================== [3] 导师台审定并发布新增 C.5 讲堂与靶场 ====================
            print("\n=== [3] 导师台真实审定并发布 lec-ai-consumer-sandbox 与 range-ai-fake-market-praise ===")
            ctx_m = browser.new_context(viewport={"width": 1440, "height": 900})
            page_m = ctx_m.new_page()
            page_m.on("console", lambda m: console_errors.append(f"[mentor] {m.text}") if m.type == "error" else None)
            page_m.on("pageerror", lambda err: page_errors.append(f"[mentor] {err}"))

            page_m.goto(web_url, wait_until="networkidle")
            ui_login(page_m, pb_url, "mentor1@yuandian.local", "MentorPass123!")
            page_m.get_by_test_id("mentor-desk-page").wait_for(state="visible", timeout=10000)
            page_m.get_by_test_id("mentor-desk-tab-content").click()
            page_m.get_by_test_id("content-review-pane").wait_for(state="visible", timeout=10000)

            # 发布新增讲堂 lec-ai-consumer-sandbox
            page_m.get_by_test_id("content-filter-lecture").click()
            lec_row = page_m.get_by_test_id("content-item-lec-ai-consumer-sandbox")
            lec_row.wait_for(state="visible", timeout=8000)
            lec_row.click()
            page_m.get_by_test_id("review-preview-lecture").wait_for(state="visible")
            with page_m.expect_response(
                lambda r: "/api/collections/content_items/records/" in r.url and r.request.method == "PATCH",
                timeout=10000,
            ) as pub_lec:
                page_m.get_by_test_id("publish-content-btn").click()
            assert pub_lec.value.status == 200, f"发布 lec-ai-consumer-sandbox 失败: HTTP {pub_lec.value.status}"

            # 发布新增靶场 range-ai-fake-market-praise
            page_m.get_by_test_id("content-filter-range").click()
            rng_row = page_m.get_by_test_id("content-item-range-ai-fake-market-praise")
            rng_row.wait_for(state="visible", timeout=8000)
            rng_row.click()
            page_m.get_by_test_id("review-preview-range").wait_for(state="visible")
            with page_m.expect_response(
                lambda r: "/api/collections/content_items/records/" in r.url and r.request.method == "PATCH",
                timeout=10000,
            ) as pub_rng:
                page_m.get_by_test_id("publish-content-btn").click()
            assert pub_rng.value.status == 200, f"发布 range-ai-fake-market-praise 失败: HTTP {pub_rng.value.status}"

            # 直查 PB 核验两者状态均真实为 published
            lec_pb = pb_list_api(pb_url, "content_items", su_tok, 'content_id = "lec-ai-consumer-sandbox"')
            rng_pb = pb_list_api(pb_url, "content_items", su_tok, 'content_id = "range-ai-fake-market-praise"')
            assert lec_pb and lec_pb[0]["status"] == "published", f"讲堂未发布: {lec_pb}"
            assert rng_pb and rng_pb[0]["status"] == "published", f"靶场未发布: {rng_pb}"

            for vw, vh in VIEWPORTS:
                assert_redlines(page_m, "MentorDesk-ContentReview", vw, vh, is_kid_view=False)
            ctx_m.close()
            browser.close()
            print("  [PASS] 导师台审定并发布 lec-ai-consumer-sandbox & range-ai-fake-market-praise 真实落库 PB=published")

        assert not console_errors, f"检测到 console.error ({len(console_errors)}): {console_errors}"
        assert not page_errors, f"检测到 pageerror ({len(page_errors)}): {page_errors}"
        print(
            "\n=== ALL C.5 FULLSTACK PLAYWRIGHT E2E GATES PASSED "
            "(零 Mock · 真实三进程 · 390×844 & 1440×900 · 0 console.error · 0 pageerror · 0 溢出 · 0 TTS · 0 儿童端红色) ==="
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
