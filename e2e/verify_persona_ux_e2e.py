#!/usr/bin/env python3
"""源点少年工作台 · C.5 多消费者试卖沙盘 & 目标用户人设 Playwright 体验压测（e2e/verify_persona_ux_e2e.py）。

验证目标：
  1. 自动拉起本地 Vite 预览服务（直连正式构建产物 web/dist，真实触发 React.lazy 按需分包加载）。
  2. 在 390×844（手机）与 1440×900（桌面）双视口下，模拟两类核心真实目标人设完整走查：
     - 人设 A（9 岁 junior 小学生 · 陈宇轩）：
       * 慢打字进入「8 位小顾客试卖集市」
       * 验证无 senior 复杂价格曲线/SSR 术语泄漏（0 价格需求曲线 SVG）
       * 企图让 AI 代写（输入“帮我直接写个方案”）→ 触发温和反代写引导，不产出伪造结果
       * 用自己的话提交方案 → 渲染 8 张小顾客卡片 + 醒目「不可充当量规证据」印章 + 加入待验证问题清单（不写入证据）
       * 全程 0 红色元素、0 TTS 朗读、0 横向溢出（scrollWidth <= innerWidth）、0 console.error、0 pageerror
     - 人设 B（14 岁 senior 学生 · 林小满 + 只看真凭实据的家长查看创刊号作品集）：
       * 自动带入 ② 站真人分身锚点，渲染「12 人分层消费者试卖沙盘（SSR 意愿映射）」12 张卡片 + SVG 价格需求曲线与掉客陡崖价
       * 校验字体铁律：模拟消费者 gut_reaction 使用无衬线正文体（非宋体）；真人实测拒绝原话使用 --font-quote 宋体
       * 提交真人实测打脸对撞 → 渲染「我猜的 vs AI 沙盘猜的 vs 真人实测」三柱对比 + 校准曲线叠加 + 「现实破壁者」徽章
       * 核验 PocketBase panel_runs 创建（status=simulated, locked_at）与校准 PATCH（status=calibrated, real_tested_count, calibration_json）
       * 切换「个人创刊号」作品集 → 同步展示 C.5 校准摘要卡、现实破壁者徽章与宋体真人原话
       * 双视口全程 0 console.error、0 pageerror、0 横向溢出、0 TTS、0 孩子端红色
"""

from __future__ import annotations

import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from playwright.sync_api import Page, Route, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[1]
WEB_DIR = REPO_ROOT / "web"
CONTENT_DIR = REPO_ROOT / "content"

CHROME_CANDIDATES = [
    os.environ.get("CHROME_PATH", ""),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
]

VIEWPORTS = [
    (390, 844),
    (1440, 900),
]

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_chrome_bin() -> str | None:
    for p in CHROME_CANDIDATES:
        if p and Path(p).is_file():
            return p
    return None


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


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


def make_fake_jwt(user_id: str) -> str:
    header = base64.urlsafe_b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode()).decode().rstrip("=")
    payload_obj = {
        "id": user_id,
        "type": "auth",
        "collectionId": "_pb_users_auth_",
        "exp": 4102444800,
    }
    payload = base64.urlsafe_b64encode(json.dumps(payload_obj).encode()).decode().rstrip("=")
    return f"{header}.{payload}.e2esig"


def load_published_content_records() -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for sub in ("cards", "templates", "rubrics", "hints", "roles", "lectures", "ranges"):
        folder = CONTENT_DIR / sub
        if not folder.is_dir():
            continue
        for fp in sorted(folder.glob("*.json")):
            obj = json.loads(fp.read_text(encoding="utf-8"))
            if obj.get("status") not in ("published", "reviewed"):
                continue
            ctype = obj.get("type") or sub[:-1]
            stations = obj.get("stations")
            if not isinstance(stations, list):
                st = obj.get("station")
                stations = [st] if isinstance(st, int) else []
            tracks = obj.get("tracks")
            if not isinstance(tracks, list):
                tr = obj.get("track")
                tracks = [tr] if isinstance(tr, str) else ["junior", "senior"]
            records.append(
                {
                    "id": f"pb_{obj['id']}",
                    "content_id": obj["id"],
                    "content_type": ctype,
                    "status": "published",
                    "title": obj.get("title") or obj.get("name") or obj["id"],
                    "summary": obj.get("summary") or obj.get("intro") or "",
                    "stations": stations,
                    "tracks": tracks,
                    "domain": obj.get("domain") or "",
                    "strand": obj.get("strand") or "",
                    "authors": obj.get("authors") or ["源点教研组"],
                    "updated": obj.get("updated_at") or "2026-12-14 00:00:00.000Z",
                    "payload": obj,
                }
            )
    return records


def build_mock_personas(track: str, ask_price: float, real_twins: list[dict[str, Any]]) -> list[dict[str, Any]]:
    count = 8 if track == "junior" else 12
    pool = [
        ("乐乐", "赶早自习同学", "10岁", "零花钱 5-10 元"),
        ("陈妈妈", "精打细算家长", "39岁", "看重卫生与性价比"),
        ("小航", "爱尝鲜同桌", "11岁", "愿意先免费试"),
        ("周同学", "挑剔班委", "14岁", "怕麻烦、怕尴尬"),
        ("林爸爸", "理性通勤家长", "42岁", "看重省时 15 元内"),
        ("小晴", "社恐走读生", "13岁", "注重隐私不尴尬"),
        ("阿凯", "运动社团成员", "14岁", "只在急用时掏钱"),
        ("李奶奶", "接送长辈", "65岁", "习惯原有做法"),
        ("高同学", "价格敏感学生", "15岁", "超 8 元直接放弃"),
        ("吴老师", "关注秩序班主任", "34岁", "关心安全与秩序"),
        ("小豆", "三分钟热度同学", "12岁", "新鲜劲过得快"),
        ("赵妈妈", "口碑跟风家长", "37岁", "先看别人实测反馈"),
    ]
    tiers = ["pay_small", "try_free", "hesitant", "reject", "strong_buy"]
    out: list[dict[str, Any]] = []
    for idx in range(count):
        name, archetype, age, budget = pool[idx % len(pool)]
        anchor = real_twins[idx] if idx < len(real_twins) else None
        max_price = 6 + ((idx * 3) % 16)
        try_prob = round(max(0.18, min(0.88, 0.78 - idx * 0.045)), 2)
        pay_prob = round(max(0.08, min(0.75, 0.56 - idx * 0.04 if max_price >= ask_price else 0.16)), 2)
        out.append(
            {
                "persona_id": f"sim-{track}-{idx + 1}",
                "display_name": (anchor.get("display_name") or anchor.get("persona_label")) if anchor else name,
                "archetype": "已访谈真人分身锚点" if anchor else archetype,
                "age_label": age,
                "budget_label": budget,
                "source": "real_twin_anchor" if anchor else "synthetic_persona",
                "gut_reaction": (
                    f"结合我上次提到的尴尬场景，如果放走廊拿取够自然我愿意先看一眼，但定价 {int(ask_price)} 元还是得考虑。"
                    if anchor
                    else f"想法挺顺耳，不过标价 {int(ask_price)} 元比校门口贵，我会先看看同班有没有人真的用起来。"
                ),
                "concrete_objection": f"定价 ¥{int(ask_price)} 高于心理上限 ¥{max_price}，且担心用三天就嫌麻烦",
                "falsification_question": f"如果降到 ¥{max(2, int(ask_price * 0.6))} 或先免费试 3 天，你下周一愿意当场拿吗？",
                "intent_tier": tiers[idx % len(tiers)],
                "try_prob": try_prob,
                "pay_prob": pay_prob,
                "max_willing_price": max_price,
            }
        )
    return out


class PersonaBackendStub:
    """契约一致的 PocketBase (:8090) + Tutor (:8787) 路由桩，记录所有写入以供精准断言。"""

    def __init__(self, *, track: str, user_id: str, user_name: str, email: str, project_title: str) -> None:
        self.track = track
        self.user_id = user_id
        self.user_name = user_name
        self.email = email
        self.project_id = f"proj-{track}-e2e"
        self.station3_id = f"st-{track}-3"
        self.sub3_id = f"sub-{track}-3-v1"
        self.project_title = project_title
        self.content_records = load_published_content_records()
        self.panel_runs: list[dict[str, Any]] = []
        self.pb_panel_posts: list[dict[str, Any]] = []
        self.pb_panel_patches: list[dict[str, Any]] = []
        self.evidence_posts: list[dict[str, Any]] = []
        self.simulate_calls: list[dict[str, Any]] = []
        self.calibrate_calls: list[dict[str, Any]] = []

    def install(self, page: Page) -> None:
        page.route("http://127.0.0.1:8090/**", self._handle_pb)
        page.route("http://127.0.0.1:8787/**", self._handle_tutor)

    def _json_response(self, route: Route, data: Any, status: int = 200) -> None:
        route.fulfill(
            status=status,
            headers={
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
            },
            body=json.dumps(data, ensure_ascii=False),
        )

    def _handle_pb(self, route: Route) -> None:
        req = route.request
        if req.method == "OPTIONS":
            self._json_response(route, {}, 204)
            return

        parsed = urllib.parse.urlparse(req.url)
        path = parsed.path

        if path == "/api/health":
            self._json_response(route, {"code": 200, "message": "API is healthy."})
            return

        if path == "/api/collections/users/auth-with-password" and req.method == "POST":
            rec = {
                "id": self.user_id,
                "email": self.email,
                "name": self.user_name,
                "role": "kid",
                "track": self.track,
                "birth_year": 2017 if self.track == "junior" else 2012,
            }
            self._json_response(route, {"token": make_fake_jwt(self.user_id), "record": rec})
            return

        def list_wrap(items: list[dict[str, Any]]) -> dict[str, Any]:
            return {
                "page": 1,
                "perPage": 500,
                "totalItems": len(items),
                "totalPages": 1,
                "items": items,
            }

        if path == "/api/collections/projects/records":
            self._json_response(
                route,
                list_wrap(
                    [
                        {
                            "id": self.project_id,
                            "owner": self.user_id,
                            "title": self.project_title,
                            "current_station": 3,
                            "status": "active",
                            "created": "2026-12-10 10:00:00.000Z",
                        }
                    ]
                ),
            )
            return

        if path == "/api/collections/content_items/records":
            self._json_response(route, list_wrap(self.content_records))
            return

        if path == "/api/collections/stations/records":
            items = [
                {"id": f"st-{self.track}-1", "project": self.project_id, "station": 1, "status": "passed", "return_count": 0, "hint_level_max": 1, "created": "2026-12-10 10:00:00.000Z"},
                {"id": f"st-{self.track}-2", "project": self.project_id, "station": 2, "status": "passed", "return_count": 0, "hint_level_max": 1, "created": "2026-12-11 10:00:00.000Z"},
                {"id": self.station3_id, "project": self.project_id, "station": 3, "status": "active", "return_count": 0, "hint_level_max": 0, "created": "2026-12-13 10:00:00.000Z"},
            ]
            self._json_response(route, list_wrap(items))
            return

        if path == "/api/collections/submissions/records":
            tpl_id = f"tpl-s3-{self.track}"
            items = [
                {
                    "id": self.sub3_id,
                    "owner": self.user_id,
                    "station": self.station3_id,
                    "version": 1,
                    "template_id": tpl_id,
                    "content": {},
                    "status": "draft",
                    "created": "2026-12-13 10:00:00.000Z",
                }
            ]
            self._json_response(route, list_wrap(items))
            return

        if path == "/api/collections/evidence/records":
            if req.method == "POST":
                body = json.loads(req.post_data or "{}")
                self.evidence_posts.append(body)
                self._json_response(route, {"id": f"ev-{len(self.evidence_posts)}", **body})
                return
            items = [
                {
                    "id": "ev-real-1",
                    "submission": self.sub3_id,
                    "owner": self.user_id,
                    "type": "quote",
                    "section": "interviews",
                    "speaker": "U1 · 初二走读生",
                    "text": "讲台纸箱太脏了，我真没好意思翻。",
                    "receipt_status": "confirmed",
                    "receipt_quote": "确实聊过，走廊挂钩靠谱多了。",
                    "created": "2026-12-12 10:00:00.000Z",
                }
            ]
            self._json_response(route, list_wrap(items))
            return

        if path == "/api/collections/receipts/records":
            self._json_response(
                route,
                list_wrap(
                    [
                        {
                            "id": "rcpt-confirmed-1",
                            "evidence": "ev-real-1",
                            "owner": self.user_id,
                            "status": "confirmed",
                            "respondent_quote": "确实聊过，走廊挂钩靠谱多了。",
                            "want_score": 4,
                            "expires_at": "2026-12-20T00:00:00Z",
                            "confirmed_at": "2026-12-12 12:00:00.000Z",
                        }
                    ]
                ),
            )
            return

        if path == "/api/collections/twins/records":
            items = []
            if self.track == "senior":
                items.append(
                    {
                        "id": "twin-u1-e2e",
                        "project": self.project_id,
                        "persona_label": "U1 · 初二走读生（真实访谈分身）",
                        "quotes": [{"id": "Q1", "text": "讲台纸箱太脏了，我真没好意思拿。"}],
                        "facts": [{"id": "F1", "content": "因尴尬放弃翻脏纸箱", "quote_ids": ["Q1"]}],
                        "unknowns": ["愿不愿意花钱买挂牌"],
                        "to_ask_list": [],
                        "stance": {"current": "skeptical"},
                        "created": "2026-12-12 10:00:00.000Z",
                        "updated": "2026-12-12 10:00:00.000Z",
                    }
                )
            self._json_response(route, list_wrap(items))
            return

        if path == "/api/collections/panel_runs/records":
            if req.method == "POST":
                body = json.loads(req.post_data or "{}")
                self.pb_panel_posts.append(body)
                rec = {
                    "id": f"prun-{len(self.panel_runs) + 1}",
                    "created": "2026-12-14 10:00:00.000Z",
                    "updated": "2026-12-14 10:00:00.000Z",
                    **body,
                }
                self.panel_runs.insert(0, rec)
                self._json_response(route, rec)
                return
            self._json_response(route, list_wrap(self.panel_runs))
            return

        if path.startswith("/api/collections/panel_runs/records/") and req.method == "PATCH":
            run_id = path.rsplit("/", 1)[-1]
            body = json.loads(req.post_data or "{}")
            self.pb_panel_patches.append({"id": run_id, **body})
            target = next((r for r in self.panel_runs if r["id"] == run_id), None)
            if target:
                target.update(body)
                target["updated"] = "2026-12-14 10:05:00.000Z"
                self._json_response(route, target)
            else:
                self._json_response(route, {"id": run_id, **body})
            return

        # 其余集合返回空列表
        self._json_response(route, list_wrap([]))

    def _handle_tutor(self, route: Route) -> None:
        req = route.request
        if req.method == "OPTIONS":
            self._json_response(route, {}, 204)
            return

        parsed = urllib.parse.urlparse(req.url)
        path = parsed.path

        if path == "/panel/simulate" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.simulate_calls.append(body)
            offer = str(body.get("offer_summary") or "")
            track = str(body.get("track") or self.track)
            cohort_size = 8 if track == "junior" else 12
            if "帮我直接写" in offer or "替我写" in offer:
                self._json_response(
                    route,
                    {
                        "ok": True,
                        "refused_ghostwrite": True,
                        "coach_prompt": "小顾客集市不能替你写方案哦！先用你自己的话写 1 句：你要做什么给谁用？",
                        "is_simulated": True,
                        "evidence_eligible": False,
                        "personas": [],
                        "summary": {
                            "cohort_size": cohort_size,
                            "simulated_try_rate": 0,
                            "simulated_pay_rate": 0,
                            "kid_predicted_try_rate": body.get("kid_predicted_try_rate", 0.5),
                            "kid_predicted_pay_rate": body.get("kid_predicted_pay_rate"),
                            "prediction_optimism_gap": 0,
                            "price_cliff": None,
                            "price_curve": [],
                            "top_objections": [],
                            "actionable_real_world_tasks": [],
                            "disclaimer": "AI 试卖预测 · 待真人实测对撞（不可充当量规证据）",
                        },
                    },
                )
                return

            ask_price = float(body.get("ask_price") or 10)
            real_twins = body.get("real_twins") or []
            personas = build_mock_personas(track, ask_price, real_twins)
            sim_try = round((sum(p["try_prob"] for p in personas) / len(personas)) * 100, 1)
            sim_pay = round((sum(p["pay_prob"] for p in personas) / len(personas)) * 100, 1)
            kid_try = float(body.get("kid_predicted_try_rate") or 50)
            price_curve = [
                {"price": 0, "expected_pay_rate": 88.0},
                {"price": 5, "expected_pay_rate": 67.0},
                {"price": 10, "expected_pay_rate": 42.0},
                {"price": 15, "expected_pay_rate": 17.0},
                {"price": 20, "expected_pay_rate": 8.0},
            ]
            self._json_response(
                route,
                {
                    "ok": True,
                    "refused_ghostwrite": False,
                    "is_simulated": True,
                    "evidence_eligible": False,
                    "personas": personas,
                    "summary": {
                        "cohort_size": cohort_size,
                        "simulated_try_rate": sim_try,
                        "simulated_pay_rate": sim_pay,
                        "kid_predicted_try_rate": kid_try,
                        "kid_predicted_pay_rate": body.get("kid_predicted_pay_rate"),
                        "prediction_optimism_gap": round(kid_try - sim_try, 1),
                        "price_cliff": 15,
                        "price_curve": price_curve,
                        "top_objections": [
                            {"reason": "定价超过零花钱心理上限", "count": 5, "example_persona": personas[0]["display_name"]},
                            {"reason": "担心使用流程繁琐坚持不下去", "count": 3, "example_persona": personas[1]["display_name"]},
                        ],
                        "actionable_real_world_tasks": [
                            "找至少 3 位不熟的同学现场试用并记录拒绝原话。",
                            "测试 5 元与 10 元两个真实档位，验证陡崖价。",
                        ],
                        "disclaimer": "AI 试卖预测 · 待真人实测对撞（不可充当量规证据）",
                    },
                },
            )
            return

        if path == "/panel/calibrate" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.calibrate_calls.append(body)
            tested = max(1, int(body.get("real_tested_count") or 1))
            tried = int(body.get("real_try_count") or 0)
            paid = int(body.get("real_pay_count") or 0)
            real_try = round((tried / tested) * 100, 1)
            real_pay = round((paid / tested) * 100, 1)
            kid_try = float(body.get("kid_predicted_try_rate") or 50)
            sim_try = float(body.get("simulated_try_rate") or 50)
            cal_curve = [
                {"price": pt["price"], "expected_pay_rate": round(max(2.0, pt["expected_pay_rate"] * 0.72), 1)}
                for pt in (body.get("price_curve") or [])
            ]
            self._json_response(
                route,
                {
                    "ok": True,
                    "real_try_rate": real_try,
                    "real_pay_rate": real_pay,
                    "kid_vs_real_gap": round(kid_try - real_try, 1),
                    "ai_vs_real_gap": round(sim_try - real_try, 1),
                    "calibrated_price_curve": cal_curve,
                    "reality_breaker_unlocked": tested >= 3,
                    "badge_label": "现实破壁者 · 用真人实测校准了 AI 预测",
                    "reflection_prompt": "对比三根柱子：真人实测为什么比你和 AI 猜的更挑剔？下一步准备怎么调整定价或体验？",
                },
            )
            return

        self._json_response(route, {"ok": True})


def is_serif_quote_font(font_family: str) -> bool:
    parts = [p.strip().strip('"').strip("'").lower() for p in font_family.split(",")]
    for p in parts:
        if p == "serif":
            return True
        if any(k in p for k in ("noto serif", "source han serif", "songti", "stsong", "simsun")):
            return True
    return False


def assert_ux_redlines(page: Page, label: str, viewport_w: int, viewport_h: int) -> None:
    page.set_viewport_size({"width": viewport_w, "height": viewport_h})
    page.wait_for_timeout(160)
    res = page.evaluate(
        """() => {
          const de = document.documentElement;
          const overflowX = de.scrollWidth > window.innerWidth + 1;
          const bodyText = document.body.innerText || '';
          const hasTts = bodyText.includes('朗读') || Boolean(document.querySelector('[aria-label*="朗读"], [title*="朗读"]'));
          const redViolations = [];
          const redEls = document.querySelectorAll('.stuck-pill-red, .is-red');
          if (redEls.length > 0) redViolations.push(`red_class=${redEls.length}`);
          const nodes = Array.from(document.querySelectorAll('button, span, div, p, a, article, section')).slice(0, 900);
          for (const el of nodes) {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') continue;
            for (const prop of ['color', 'backgroundColor', 'borderColor']) {
              const m = /^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(st[prop] || '');
              if (m) {
                const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
                // 严禁告警红（区别于品牌橙 #FF5B1F = rgb(255,91,31) 与 signal-ink #B83A0C = rgb(184,58,12)）
                if (r >= 180 && g <= 55 && b <= 65 && !(r >= 235 && g >= 80) && !(r <= 190 && g >= 50 && b <= 20)) {
                  redViolations.push(`${prop}=${st[prop]} (${el.className || el.tagName})`);
                  break;
                }
              }
            }
            if (redViolations.length >= 3) break;
          }
          return {
            scrollWidth: de.scrollWidth,
            innerWidth: window.innerWidth,
            overflowX,
            hasTts,
            redViolations,
          };
        }"""
    )
    assert not res["overflowX"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 横向溢出: "
        f"scrollWidth={res['scrollWidth']} > innerWidth={res['innerWidth']}"
    )
    assert not res["hasTts"], f"[{label} @ {viewport_w}x{viewport_h}] 检测到违规 TTS 朗读元素"
    assert not res["redViolations"], (
        f"[{label} @ {viewport_w}x{viewport_h}] 检测到违规红色元素: {res['redViolations']}"
    )


def login_via_modal(page: Page, email: str) -> None:
    page.locator('[data-testid="open-auth-btn"]').click()
    page.wait_for_selector('input[type="email"]', timeout=8000)
    page.fill('input[type="email"]', email)
    page.fill('input[type="password"]', "demo123456")
    page.locator('form button[type="submit"]').click()
    page.wait_for_selector('[data-testid="consumer-sandbox-entry"]', timeout=12000)


def run_persona_a_junior(browser: Any, base_url: str) -> None:
    print("▶ [人设 A] 9 岁 junior 小学生（陈宇轩）：慢打字 + 反代写 + 8 位小顾客试卖集市")
    context = browser.new_context(viewport={"width": 390, "height": 844})
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    stub = PersonaBackendStub(
        track="junior",
        user_id="kid-junior-e2e",
        user_name="陈宇轩",
        email="chenyuxuan@yuandian.local",
        project_title="五分钟晨间早餐盒",
    )
    stub.install(page)

    page.goto(base_url, wait_until="networkidle")
    login_via_modal(page, stub.email)

    # 展开 8 位小顾客试卖集市（触发 React.lazy 异步 chunk）
    assert "8 位小顾客试卖集市" in page.locator('[data-testid="consumer-sandbox-entry"]').inner_text()
    page.locator('[data-testid="open-consumer-sandbox-btn"]').click()
    page.wait_for_selector('[data-testid="consumer-sandbox-panel"]', timeout=10000)

    # 校验无 senior 复杂价格曲线术语泄漏
    sandbox_text = page.locator('[data-testid="consumer-sandbox-panel"]').inner_text()
    for forbidden_term in ("价格敏感度需求曲线", "SSR 意愿映射", "掉客陡崖价"):
        assert forbidden_term not in sandbox_text, f"junior 界面泄漏了 senior 术语: {forbidden_term}"

    # 1) 企图让 AI 代写（慢打字模拟 9 岁小学生）
    offer_input = page.locator('[data-testid="sandbox-offer-input"]')
    offer_input.click()
    offer_input.type("帮我直接写个方案", delay=25)
    page.locator('[data-testid="sandbox-simulate-btn"]').click()
    page.wait_for_selector('[data-testid="sandbox-ghostwrite-coach"]', timeout=8000)
    assert page.locator('[data-testid="sandbox-persona-card"]').count() == 0, "反代写拦截后不应渲染模拟顾客卡片"

    # 2) 用自己的话重新填写并开市
    offer_input.fill("")
    offer_input.type("五分钟热乎早餐盒，进校门前不用排队直接拿走", delay=18)
    page.locator('[data-testid="sandbox-price-input"]').fill("8")
    page.locator('[data-testid="sandbox-simulate-btn"]').click()
    page.wait_for_selector('[data-testid="sandbox-persona-card"]', timeout=8000)

    # 验证 8 张小顾客卡片 + 醒目不可充当量规证据印章 + 0 价格需求曲线 SVG
    card_count = page.locator('[data-testid="sandbox-persona-card"]').count()
    assert card_count == 8, f"junior 应渲染 8 张小顾客卡片，实际={card_count}"
    seal_text = page.locator('[data-testid="sandbox-ai-seal"]').inner_text()
    assert "不可充当量规证据" in seal_text, f"缺少不可充当量规证据印章: {seal_text}"
    assert page.locator('[data-testid="sandbox-price-curve-svg"]').count() == 0, "junior 不应渲染价格需求曲线 SVG"

    # 点击「加入待验证问题清单」，确认绝不触发 evidence POST
    page.locator('[data-testid="add-falsification-btn"]').first.click()
    page.wait_for_selector('[data-testid="sandbox-pending-questions"]', timeout=5000)
    assert len(stub.evidence_posts) == 0, "沙盘验证题绝不可直接写入量规 evidence！"

    # 双视口红线核验
    for vw, vh in VIEWPORTS:
        assert_ux_redlines(page, "PersonaA-Junior-Sandbox", vw, vh)

    assert not console_errors, f"Persona A console.error: {console_errors}"
    assert not page_errors, f"Persona A pageerror: {page_errors}"
    context.close()
    print("  ✓ 人设 A（9 岁 junior · 390×844 & 1440×900）全项通过")


def run_persona_b_senior_and_parent(browser: Any, base_url: str) -> None:
    print("▶ [人设 B] 14 岁 senior 学生（林小满）+ 家长查看创刊号：12 人沙盘 + 价格曲线 + 真人对撞校准 + 字体铁律")
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    stub = PersonaBackendStub(
        track="senior",
        user_id="kid-senior-e2e",
        user_name="林小满",
        email="linxiaoman@yuandian.local",
        project_title="班级失物招领角",
    )
    stub.install(page)

    page.goto(base_url, wait_until="networkidle")
    login_via_modal(page, stub.email)

    # 打开 12 人分层消费者试卖沙盘
    assert "12 人分层消费者试卖沙盘" in page.locator('[data-testid="consumer-sandbox-entry"]').inner_text()
    page.locator('[data-testid="open-consumer-sandbox-btn"]').click()
    page.wait_for_selector('[data-testid="consumer-sandbox-panel"]', timeout=10000)

    # 验证自动带入 ② 站真人分身锚点
    assert page.locator('[data-testid="sandbox-anchors-chip"]').is_visible()

    # Step 1: 填写方案与定价并锁定预期
    page.locator('[data-testid="sandbox-offer-input"]').fill(
        "走廊透明编号挂钩 + 匿名认领贴纸，不用翻讲台脏纸箱，5 秒顺手取回水杯外套"
    )
    page.locator('[data-testid="sandbox-audience-input"]').fill("初二走读生与接送家长")
    page.locator('[data-testid="sandbox-price-input"]').fill("10")
    page.locator('[data-testid="sandbox-simulate-btn"]').click()
    page.wait_for_selector('[data-testid="sandbox-persona-card"]', timeout=8000)

    # Step 2: 校验 12 张卡片 + 真人分身锚点标识 + SVG 价格曲线 + 陡崖价 + PB 创建记录
    card_count = page.locator('[data-testid="sandbox-persona-card"]').count()
    assert card_count == 12, f"senior 应渲染 12 张消费者卡片，实际={card_count}"
    assert page.locator('[data-testid="persona-twin-anchor-badge"]').count() >= 1, "应标记来自已访谈真人分身锚点"
    assert page.locator('[data-testid="sandbox-price-curve-svg"]').is_visible(), "senior 应渲染 SVG 价格敏感度需求曲线"
    assert page.locator('[data-testid="sandbox-price-cliff-chip"]').is_visible(), "应标注掉客陡崖价"
    assert len(stub.pb_panel_posts) == 1 and stub.pb_panel_posts[0]["status"] == "simulated", (
        f"应写入 PB panel_runs(status=simulated)，实际={stub.pb_panel_posts}"
    )
    assert stub.pb_panel_posts[0].get("locked_at"), "panel_runs 创建记录必须包含 locked_at"

    # 校验字体铁律 #1：模拟消费者 gut_reaction 严禁使用 --font-quote 宋体（必须是无衬线 --font-sans）
    sim_font = page.locator('[data-testid="sim-gut-reaction"]').first.evaluate(
        "el => getComputedStyle(el).fontFamily"
    )
    assert not is_serif_quote_font(sim_font) and "sans" in sim_font.lower(), (
        f"字体铁律违规！模拟消费者 gut_reaction 未使用无衬线正文体: {sim_font}"
    )

    # Step 3: 提交线下真人实测打脸对撞
    page.locator('[data-testid="calibrate-tested-input"]').fill("6")
    page.locator('[data-testid="calibrate-try-input"]').fill("3")
    page.locator('[data-testid="calibrate-pay-input"]').fill("1")
    page.locator('[data-testid="calibrate-quote-input"]').fill("10块钱太贵了，校门口才卖5块，而且我怕贴纸掉。")
    page.locator('[data-testid="calibrate-add-quote-btn"]').click()
    page.locator('[data-testid="sandbox-calibrate-btn"]').click()

    page.wait_for_selector('[data-testid="sandbox-calibration-result"]', timeout=8000)
    assert page.locator('[data-testid="sandbox-calibration-three-bars"]').is_visible(), "应渲染三柱对撞对比图"
    badge_text = page.locator('[data-testid="reality-breaker-badge"]').inner_text()
    assert "现实破壁者" in badge_text, f"应点亮现实破壁者徽章，实际={badge_text}"

    # 校验字体铁律 #2：真人拒绝原话必须使用 --font-quote 宋体
    real_quote_font = page.locator('[data-testid="real-rejection-quote"]').first.evaluate(
        "el => getComputedStyle(el).fontFamily"
    )
    assert is_serif_quote_font(real_quote_font), (
        f"字体铁律违规！真人吐槽原话未使用 --font-quote 宋体: {real_quote_font}"
    )

    # 校验 PB panel_runs PATCH 校准字段
    assert len(stub.pb_panel_patches) == 1, f"应 PATCH 更新 panel_runs，实际={stub.pb_panel_patches}"
    patch_body = stub.pb_panel_patches[0]
    assert patch_body["status"] == "calibrated"
    assert patch_body["real_tested_count"] == 6
    assert patch_body["real_try_count"] == 3
    assert patch_body["real_pay_count"] == 1
    assert isinstance(patch_body.get("calibration_json"), dict)

    # 双视口核验试卖沙盘
    for vw, vh in VIEWPORTS:
        assert_ux_redlines(page, "PersonaB-Senior-Sandbox", vw, vh)

    # 家长查看「个人创刊号」作品集（触发 PortfolioPage React.lazy 分包）
    page.locator('[data-testid="nav-portfolio"]').click()
    page.wait_for_selector('[data-testid="portfolio-sandbox-calibration-card"]', timeout=10000)
    assert "现实破壁者" in page.locator('[data-testid="portfolio-reality-breaker-badge"]').inner_text()
    portfolio_quote_font = page.locator('[data-testid="portfolio-real-rejection-quote"]').first.evaluate(
        "el => getComputedStyle(el).fontFamily"
    )
    assert is_serif_quote_font(portfolio_quote_font), (
        f"创刊号真人原话未使用宋体: {portfolio_quote_font}"
    )

    # 双视口核验创刊号作品集
    for vw, vh in VIEWPORTS:
        assert_ux_redlines(page, "PersonaB-Parent-Portfolio", vw, vh)

    assert not console_errors, f"Persona B console.error: {console_errors}"
    assert not page_errors, f"Persona B pageerror: {page_errors}"
    context.close()
    print("  ✓ 人设 B（14 岁 senior + 家长查看创刊号 · 390×844 & 1440×900）全项通过")


def main() -> int:
    dist_index = WEB_DIR / "dist" / "index.html"
    if not dist_index.is_file():
        print("web/dist 不存在，先执行 npm run build…")
        subprocess.run(["npm", "run", "build"], cwd=str(WEB_DIR), check=True)

    port = free_port()
    base_url = f"http://127.0.0.1:{port}"
    vite_bin = WEB_DIR / "node_modules" / ".bin" / "vite"
    cmd = [str(vite_bin), "preview", "--host", "127.0.0.1", "--port", str(port), "--strictPort"]
    proc = subprocess.Popen(
        cmd,
        cwd=str(WEB_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    try:
        wait_http_ok(base_url, "Vite preview")
        print(f"✓ 本地 Vite 预览服务已就绪: {base_url}")

        chrome_bin = find_chrome_bin()
        launch_kwargs: dict[str, Any] = {"headless": True}
        if chrome_bin:
            launch_kwargs["executable_path"] = chrome_bin

        with sync_playwright() as p:
            browser = p.chromium.launch(**launch_kwargs)
            try:
                run_persona_a_junior(browser, base_url)
                run_persona_b_senior_and_parent(browser, base_url)
            finally:
                browser.close()

        print("\n✅ 目标人设 Playwright UX 压测全部通过（390×844 & 1440×900，0 console.error，0 pageerror，0 溢出，0 TTS，0 红色）")
        return 0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
