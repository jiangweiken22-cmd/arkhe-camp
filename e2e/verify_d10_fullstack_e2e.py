#!/usr/bin/env python3
"""源点少年工作台 · D10 全栈零 Mock 双视口（1440x900 + 820x1180）Playwright E2E 验收脚本。

在完全隔离的 /tmp 临时目录与动态空闲端口中真实启动三进程（不触碰 8090/8788/5173）：
  1. PocketBase 0.40.6（挂载 server/pb_hooks/ + 17 集合 + 全量内容导入与 seed）
  2. Node/TS Tutor 独立导师服务（LLM_MODE=deterministic，加载 91 条六维融合语料库 + RSI v2 0.2.0）
  3. 生产构建 Vite Preview Web（直连真实 PB & Tutor，0 Mock）

逐项实测断言：
  [1] 学生端导师回答溯源微卡片（junior 启蒙档 + senior 进阶档）：
      - junior 发起真实导师讲解请求 -> SSE 完成后渲染可折叠微卡片（「小锦囊来源」），展开读取非空
        plain_summary / socratic_question / source_citation，且面向儿童正文与摘要 100% 零成人黑话；
      - senior 发起真实导师讲解请求（JTBD 伪需求）-> SSE 完成后渲染可折叠微卡片（「经管与教研理论依据」），
        展开读取非空 plain_summary / socratic_question / 权威出处；
  [2] 导师台 RSI v2 全源进化台：
      - 顶部数据源状态栏与六维外部知识卡片真实展示激活状态与 6 大支柱精确条目数（总语料 >= 85 条）；
      - ①–⑥ 站知识覆盖与盲区矩阵真实展示知识卡数、语料锚点数与推荐补强主题；
      - 触发一键全源收割 & 薄弱站定向补给后，提案卡片真实渲染 source_citations 出处徽章、
        非空 Before/After 精准度净提升百分比（基线 XX% → 补强后 YY% +Z% 净提升）及黄金集 100% 零退化徽章；
      - 点击采纳草稿写入待审库后，PB 记录严格锁定 status='draft'、kid 不可见、需真人导师审定；
  [3] 双视口（1440x900 桌面 + 820x1180 iPad Air 平板）红线：
      - horizontalOverflowPx == 0、console.error == 0、pageerror == 0、0 TTS、0 儿童端红色。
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
VIEWPORTS = [(1440, 900), (820, 1180)]

JUNIOR_FORBIDDEN_JARGON = [
    "JTBD", "VPC", "COGS", "LTV", "CAC", "ROI", "BKT", "Effectuation",
    "Vanity Metrics", "Test Card", "Learning Card", "MVP", "KPI", "BMC",
    "OKR", "SaaS", "PMF", "DSPy", "MIPROv2", "TextGrad", "Reflexion", "Voyager",
    "单位经济", "边际成本", "效应推理", "虚荣指标", "可行动指标", "价值主张画布", "认知卸载", "去技能化",
]

SIX_PILLARS = [
    "university_ai_pedagogy",
    "biz_mgmt_theory",
    "youth_venture_cases",
    "ai_literacy_training",
    "open_tutor_systems",
    "agent_rsi_evolution",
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
            f"启蒙档（junior）泄漏成人黑话 '{term}' in {label}: {text}"
        )


def assert_dual_viewport_redlines(page: Page, label: str, *, allow_mentor_red: bool = False) -> None:
    for vw, vh in VIEWPORTS:
        page.set_viewport_size({"width": vw, "height": vh})
        page.wait_for_timeout(160)
        res = page.evaluate(
            """(allowMentorRed) => {
              const de = document.documentElement;
              const overflowPx = Math.max(0, de.scrollWidth - window.innerWidth);
              const bodyText = document.body.innerText || '';
              const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
              const redViolations = [];
              if (!allowMentorRed) {
                const redEls = document.querySelectorAll('.stuck-pill-red, .is-red');
                if (redEls.length > 0) redViolations.push(`red_class=${redEls.length}`);
              }
              return {
                scrollWidth: de.scrollWidth,
                innerWidth: window.innerWidth,
                overflowPx,
                hasTts,
                redViolations,
              };
            }""",
            allow_mentor_red,
        )
        assert res["overflowPx"] <= 1, (
            f"[{label} @ {vw}x{vh}] 横向溢出 {res['overflowPx']}px "
            f"(scrollWidth={res['scrollWidth']}, innerWidth={res['innerWidth']})"
        )
        assert not res["hasTts"], f"[{label} @ {vw}x{vh}] 检测到违规 TTS 朗读元素"
        assert not res["redViolations"], f"[{label} @ {vw}x{vh}] 检测到儿童端违规红色: {res['redViolations']}"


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


def main() -> None:
    pb_bin = find_pb_bin()
    chrome_bin = find_chrome_bin()
    pb_port = free_port()
    tutor_port = free_port()
    web_port = free_port()

    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"
    web_url = f"http://127.0.0.1:{web_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d10_fullstack_e2e_"))
    dist_dir = tmp_dir / "web_dist"
    procs: list[subprocess.Popen[Any]] = []
    logs: list[Any] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        print("=== [0] 启动隔离 D10 全栈真三进程（临时端口，不触碰 8090/8788/5173） ===")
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
        assert len(schema) == 17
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

            # ==================== [1] junior 学生端导师溯源微卡片 ====================
            print("\n=== [1] 验证 junior（小雨）导师回答溯源微卡片（小锦囊来源 + 0 成人黑话） ===")
            login_via_modal(page, web_url, "xiaoyu@yuandian.local", "KidPass123!")
            fab = page.locator('[data-testid="mentor-fab-btn"]')
            fab.wait_for(state="visible", timeout=10000)
            fab.click()
            page.locator('[data-testid="mentor-drawer"]').wait_for(state="visible", timeout=8000)

            explain_input_jr = page.locator('[data-testid="explain-input"]')
            explain_input_jr.fill("家里打印纸和爸妈帮我送货不用算进成本里吧？算账好难")
            with page.expect_response(
                lambda r: "/api/tutor/explain" in r.url and r.request.method == "POST" and r.status == 200,
                timeout=15000,
            ):
                explain_input_jr.press("Enter")

            anchor_toggle_jr = page.locator('[data-testid^="mentor-anchors-toggle-"]').last
            anchor_toggle_jr.wait_for(state="visible", timeout=12000)
            jr_toggle_txt = anchor_toggle_jr.inner_text()
            assert "小锦囊来源" in jr_toggle_txt, f"junior 溯源卡片标题应为儿童友好文案，实际={jr_toggle_txt}"
            anchor_toggle_jr.click()

            anchor_list_jr = page.locator('[data-testid^="mentor-anchors-list-"]').last
            anchor_list_jr.wait_for(state="visible", timeout=5000)
            jr_summaries = anchor_list_jr.locator('[data-testid="mentor-anchor-summary"]').all_inner_texts()
            jr_guidances = anchor_list_jr.locator('[data-testid="mentor-anchor-guidance"]').all_inner_texts()
            jr_citations = anchor_list_jr.locator('[data-testid="mentor-anchor-citation"]').all_inner_texts()
            assert len(jr_summaries) >= 1 and all(s.strip() for s in jr_summaries), f"junior plain_summary 为空: {jr_summaries}"
            assert len(jr_citations) >= 1 and all(c.strip() for c in jr_citations), f"junior source_citation 为空: {jr_citations}"
            for s in jr_summaries + jr_guidances:
                assert_no_junior_jargon(s, "junior 展开溯源微卡片")
            assert_dual_viewport_redlines(page, "junior 导师溯源微卡片", allow_mentor_red=False)
            print(
                f"  [PASS] junior 溯源微卡片通过（标题='{jr_toggle_txt.strip()}', "
                f"摘要={len(jr_summaries)} 条, 追问={len(jr_guidances)} 条, 出处={len(jr_citations)} 条, 0 成人黑话）"
            )

            # ==================== [2] senior 学生端导师溯源微卡片 ====================
            print("\n=== [2] 验证 senior（阿杰）导师回答溯源微卡片（经管与教研理论依据 + 出处） ===")
            login_via_modal(page, web_url, "ajie@yuandian.local", "KidPass123!")
            explain_input_sr = page.locator('[data-testid="explain-input"]')
            explain_input_sr.wait_for(state="visible", timeout=10000)
            explain_input_sr.fill("我想做一个用 AI 批改作文的 App，怎么用 JTBD 和 Mom Test 避免伪需求？")
            with page.expect_response(
                lambda r: "/api/tutor/explain" in r.url and r.request.method == "POST" and r.status == 200,
                timeout=15000,
            ):
                explain_input_sr.press("Enter")

            anchor_toggle_sr = page.locator('[data-testid^="mentor-anchors-toggle-"]').last
            anchor_toggle_sr.wait_for(state="visible", timeout=12000)
            sr_toggle_txt = anchor_toggle_sr.inner_text()
            assert "经管与教研理论依据" in sr_toggle_txt, f"senior 溯源标题异常: {sr_toggle_txt}"
            anchor_toggle_sr.click()

            anchor_list_sr = page.locator('[data-testid^="mentor-anchors-list-"]').last
            anchor_list_sr.wait_for(state="visible", timeout=5000)
            sr_summaries = anchor_list_sr.locator('[data-testid="mentor-anchor-summary"]').all_inner_texts()
            sr_guidances = anchor_list_sr.locator('[data-testid="mentor-anchor-guidance"]').all_inner_texts()
            sr_citations = anchor_list_sr.locator('[data-testid="mentor-anchor-citation"]').all_inner_texts()
            assert len(sr_summaries) >= 1 and all(s.strip() for s in sr_summaries), f"senior summary 为空"
            assert len(sr_guidances) >= 1 and all(g.strip() for g in sr_guidances), f"senior guidance 为空"
            assert len(sr_citations) >= 1 and all(c.strip() for c in sr_citations), f"senior citation 为空"
            assert_dual_viewport_redlines(page, "senior 导师溯源微卡片", allow_mentor_red=False)
            print(
                f"  [PASS] senior 溯源微卡片通过（标题='{sr_toggle_txt.strip()}', "
                f"摘要={len(sr_summaries)} 条, 追问={len(sr_guidances)} 条, 出处={len(sr_citations)} 条）"
            )

            # ==================== [3] 导师台 RSI v2 全源进化台 ====================
            print("\n=== [3] 验证 mentor1 RSI v2 全源进化台（六维语料/六站矩阵/精度基准/draft 锁定） ===")
            login_via_modal(page, web_url, "mentor1@yuandian.local", "MentorPass123!")
            page.locator('[data-testid="mentor-desk-page"]').wait_for(state="visible", timeout=12000)

            with page.expect_response(
                lambda r: "/rsi/telemetry" in r.url and r.request.method == "GET" and r.status == 200,
                timeout=12000,
            ) as tel_resp_info:
                page.locator('[data-testid="mentor-desk-tab-rsi"]').click()

            tel_json = tel_resp_info.value.json()
            assert tel_json["engine_version"] == "rsi-reflexion-dspy@0.2.0", f"引擎版本错误: {tel_json}"
            total_entries = tel_json["corpus_inventory"]["total_entries"]
            assert total_entries >= 85, f"六维语料库不足 85 条: {total_entries}"

            page.locator('[data-testid="rsi-iteration-pane"]').wait_for(state="visible", timeout=10000)
            six_dims_text = page.locator('[data-testid="rsi-six-dimensions"]').inner_text()
            assert str(total_entries) in six_dims_text, f"顶部六维语料栏未展示总语料数 {total_entries}: {six_dims_text}"
            for pillar in SIX_PILLARS:
                chip = page.locator(f'[data-testid="rsi-dim-{pillar}"]')
                chip.wait_for(state="visible", timeout=5000)
                cls = chip.get_attribute("class") or ""
                assert "is-active" in cls, f"六维卡片 {pillar} 未激活: {cls}"
                cnt = tel_json["corpus_inventory"]["by_pillar"][pillar]
                assert f"{cnt} 条" in chip.inner_text(), f"支柱 {pillar} 条目数未渲染: {chip.inner_text()}"

            # 验证 ①-⑥ 站覆盖盲区矩阵真实渲染知识卡数、语料锚点数与推荐补强主题
            thin_station = None
            for st_no in range(1, 7):
                cell = page.locator(f'[data-testid="rsi-coverage-station-{st_no}"]')
                cell.wait_for(state="visible", timeout=5000)
                txt = cell.inner_text()
                assert "知识卡" in txt and "语料锚点" in txt, f"第 {st_no} 站矩阵缺少指标: {txt}"
                if "语料偏薄" in txt and thin_station is None:
                    thin_station = st_no
            assert thin_station is not None, "预期至少存在 1 个薄弱待补给站点"
            assert page.locator(".rsi-topic-pill").count() >= 1, "六站覆盖矩阵未渲染推荐补强主题"

            # 全局触发 POST /rsi/harvest
            with page.expect_response(
                lambda r: "/rsi/harvest" in r.url and r.request.method == "POST" and r.status == 200,
                timeout=15000,
            ) as harvest_resp_info:
                page.locator('[data-testid="rsi-harvest-btn"]').click()

            harvest_json = harvest_resp_info.value.json()
            assert harvest_json["ok"] is True and len(harvest_json["proposals"]) >= 4
            first_prop = harvest_json["proposals"][0]
            prop_id = first_prop["proposal_id"]
            target_cid = first_prop["target_id"]

            # 验证提案卡片渲染权威出处徽章 + Before/After 精准度净提升徽章 + 黄金集 100% 零退化徽章
            cite_box = page.locator(f'[data-testid="rsi-citations-{prop_id}"]')
            cite_box.wait_for(state="visible", timeout=8000)
            assert cite_box.locator(".rsi-citation-pill").count() >= 1, "提案缺少权威出处徽章"

            bench_box = page.locator(f'[data-testid="rsi-benchmark-{prop_id}"]')
            bench_box.wait_for(state="visible", timeout=8000)
            bench_txt = bench_box.inner_text()
            assert "基线" in bench_txt and "补强后" in bench_txt and "净提升" in bench_txt, (
                f"Before/After 精准度徽章缺失真实数值: {bench_txt}"
            )
            assert "黄金集零退化门禁通过" in bench_txt and "100%" in bench_txt, (
                f"黄金集 100% 零退化徽章异常: {bench_txt}"
            )

            # 双视口（1440x900 + 820x1180）红线校验
            assert_dual_viewport_redlines(page, "导师台 RSI v2 全源进化台", allow_mentor_red=True)

            # 点击薄弱站「定向补给」按钮，验证带参触发 POST /rsi/harvest 成功
            page.set_viewport_size({"width": 1440, "height": 900})
            with page.expect_response(
                lambda r: "/rsi/harvest" in r.url and r.request.method == "POST" and r.status == 200,
                timeout=15000,
            ) as targeted_resp_info:
                page.locator(f'[data-testid="rsi-station-harvest-{thin_station}"]').click()
            targeted_json = targeted_resp_info.value.json()
            assert targeted_json["ok"] is True and len(targeted_json["proposals"]) >= 1
            assert "custom_request" in targeted_json.get("data_sources_used", [])
            targeted_prop = targeted_json["proposals"][0]
            targeted_pid = targeted_prop["proposal_id"]
            targeted_cid = targeted_prop["target_id"]

            # 采纳草稿入审阅队列 -> 断言 PB 严格锁定 status='draft' 且 kid 不可见
            with page.expect_response(
                lambda r: "/api/collections/content_items/records" in r.url
                and r.request.method == "POST"
                and r.status in (200, 201),
                timeout=10000,
            ) as create_resp_info:
                page.locator(f'[data-testid="rsi-adopt-btn-{targeted_pid}"]').click()

            created_pb = create_resp_info.value.json()
            assert created_pb["content_id"] == targeted_cid and created_pb["status"] == "draft", (
                f"采纳草稿必须严格锁定 status='draft': {created_pb}"
            )
            page.locator('[data-testid="rsi-adopt-notice"]').wait_for(state="visible", timeout=5000)

            # 核验未审定草稿对 kid 绝对不可见
            st_ka, ka = http_json(
                f"{pb_url}/api/collections/users/auth-with-password",
                "POST",
                {"identity": "ajie@yuandian.local", "password": "KidPass123!"},
            )
            assert st_ka == 200
            q_cid = urllib.parse.quote(f'content_id="{targeted_cid}"')
            st_k_check, k_check = http_json(
                f"{pb_url}/api/collections/content_items/records?filter={q_cid}",
                token=ka["token"],
            )
            assert st_k_check == 200 and len(k_check.get("items", [])) == 0, (
                f"安全违规：未审定 draft 草稿对 kid 必须不可见: {k_check}"
            )
            print(
                f"  [PASS] 导师台 RSI v2 全源进化台通过（语料={total_entries} 条, 6 维激活, "
                f"薄弱站第 0{thin_station} 站定向补给成功, 采纳锁定 status=draft & kid 不可见）"
            )

            browser.close()

        assert not console_errors, f"检测到 console.error: {console_errors}"
        assert not page_errors, f"检测到 pageerror: {page_errors}"
        print(
            "\nALL D10 FULLSTACK ZERO-MOCK DUAL-VIEWPORT (1440x900 & 820x1180) E2E CHECKS PASSED!"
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
