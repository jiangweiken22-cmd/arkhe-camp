#!/usr/bin/env python3
"""源点少年工作台 · D9 全站视觉配色升级 + 双档商业模式假设画布 + 导师台 RSI 教研自迭代雷达 双视口 E2E 验证脚本。

验证覆盖（390×844 手机 + 1440×900 桌面双视口）：
  1. 登录弹窗与视觉质感门禁：
     - 磨砂暖白幕布遮罩，底层 login-required-card 不可露出残影；
     - --signal 主按钮采用纯白高对比文字（WCAG AA 对比度 >= 4.5）；
     - 成人注册（1988 年）、密码显隐切换、>=8 位密码实时提示完整保留。
  2. junior 探索版（9–12 岁）第 ⑤ 站四块积木小画布：
     - 渲染 4 个白话积木格（含 Sarasvathy 可承受损失元/小时底线输入框）；
     - 0 senior 九宫格术语泄漏；
     - 一键同步进第 ⑤ 站作品草稿并落盘 PATCH；
     - 双视口 0 红色、0 TTS、0 横向溢出、0 console.error、0 pageerror。
  3. senior 工作室版（13+ / 成人）第 ⑤ 站九宫格假设与实证账本：
     - 渲染标准商业模式 9 宫格 + 48h 证伪过关线 + 假设三态切换胶囊 + 真实证据挂接选择器；
     - 醒目提示「AI 陪练与试卖沙盘模拟结果不可挂接为证据」；
     - 顶部实时统计条动态刷新（已挂接真人证据格数 / 待验证高风险猜想格数 / 已修订格数）；
     - 一键同步摘要进第 ⑤ 站草稿并落盘 PATCH；
     - 双视口 0 红色、0 TTS、0 横向溢出、0 console.error、0 pageerror。
  4. 导师台「RSI 自迭代教研雷达」：
     - GET /rsi/telemetry + POST /rsi/harvest 渲染高频卡点聚类榜、Reflexion 诊断与 draft 提案；
     - 一键采纳写入待审库 content_items (status='reviewed') 并直达 ContentReviewPane 终审发布闭环。
  5. 双视口全场景截取高清 PNG 至 /tmp 校验尺寸与非空白后自动清理。
"""

from __future__ import annotations

import base64
import json
import os
import socket
import struct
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


def load_content_records() -> list[dict[str, Any]]:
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
                    "updated": obj.get("updated_at") or "2026-12-16 00:00:00.000Z",
                    "payload": obj,
                }
            )
    return records


def verify_png_file(path: Path, expected_w: int, expected_h: int) -> None:
    assert path.is_file(), f"截图文件未生成: {path}"
    raw = path.read_bytes()
    assert len(raw) > 8_000, f"截图文件过小（疑似空白）: {path} ({len(raw)} bytes)"
    assert raw[:8] == b"\x89PNG\r\n\x1a\n", f"非有效 PNG 文件头: {path}"
    w, h = struct.unpack(">II", raw[16:24])
    assert w == expected_w and h == expected_h, (
        f"截图尺寸不符 {path}: got {w}x{h}, expected {expected_w}x{expected_h}"
    )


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


class D9BackendStub:
    def __init__(
        self,
        *,
        role: str,
        track: str,
        user_id: str,
        user_name: str,
        email: str,
        project_title: str,
        station: int = 5,
    ) -> None:
        self.role = role
        self.track = track
        self.user_id = user_id
        self.user_name = user_name
        self.email = email
        self.project_id = f"proj-d9-{track}"
        self.station5_id = f"st-d9-{track}-5"
        self.sub5_id = f"sub-d9-{track}-5-v1"
        self.project_title = project_title
        self.station = station
        self.content_records = load_content_records()
        self.submission_patches: list[dict[str, Any]] = []
        self.created_content_items: list[dict[str, Any]] = []
        self.rsi_telemetry_calls = 0
        self.rsi_harvest_calls = 0

    def install(self, page: Page) -> None:
        page.route("http://127.0.0.1:8090/**", self._handle_pb)
        page.route("http://127.0.0.1:8787/**", self._handle_tutor)

    def _json(self, route: Route, data: Any, status: int = 200) -> None:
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

    def _list(self, items: list[dict[str, Any]]) -> dict[str, Any]:
        return {
            "page": 1,
            "perPage": 500,
            "totalItems": len(items),
            "totalPages": 1,
            "items": items,
        }

    def _handle_pb(self, route: Route) -> None:
        req = route.request
        if req.method == "OPTIONS":
            self._json(route, {}, 204)
            return

        path = urllib.parse.urlparse(req.url).path

        if path == "/api/health":
            self._json(route, {"code": 200, "message": "API is healthy."})
            return

        if path == "/api/collections/users/auth-with-password" and req.method == "POST":
            rec = {
                "id": self.user_id,
                "email": self.email,
                "name": self.user_name,
                "role": self.role,
                "track": self.track,
                "birth_year": 2016 if self.track == "junior" else 1988,
            }
            self._json(route, {"token": make_fake_jwt(self.user_id), "record": rec})
            return

        if path == "/api/collections/users/records":
            if self.role == "mentor":
                self._json(
                    route,
                    self._list(
                        [
                            {
                                "id": "kid-d9-1",
                                "email": "kid1@yuandian.local",
                                "name": "林小满",
                                "role": "kid",
                                "track": "senior",
                                "birth_year": 2012,
                            }
                        ]
                    ),
                )
            else:
                self._json(route, self._list([]))
            return

        if path == "/api/collections/projects/records":
            self._json(
                route,
                self._list(
                    [
                        {
                            "id": self.project_id,
                            "owner": "kid-d9-1" if self.role == "mentor" else self.user_id,
                            "title": self.project_title,
                            "current_station": self.station,
                            "status": "active",
                            "created": "2026-12-10 10:00:00.000Z",
                        }
                    ]
                ),
            )
            return

        if path == "/api/collections/content_items/records":
            if req.method == "POST":
                body = json.loads(req.post_data or "{}")
                rec = {
                    "id": f"pb_rsi_{len(self.created_content_items) + 1}",
                    "updated": "2026-12-16 10:30:00.000Z",
                    **body,
                }
                self.created_content_items.append(rec)
                self.content_records.insert(0, rec)
                self._json(route, rec)
                return
            self._json(route, self._list(self.content_records))
            return

        if path == "/api/collections/stations/records":
            items = [
                {"id": f"st-{self.track}-1", "project": self.project_id, "station": 1, "status": "passed", "return_count": 0, "hint_level_max": 1, "created": "2026-12-10 10:00:00.000Z"},
                {"id": f"st-{self.track}-2", "project": self.project_id, "station": 2, "status": "passed", "return_count": 0, "hint_level_max": 1, "created": "2026-12-11 10:00:00.000Z"},
                {"id": f"st-{self.track}-3", "project": self.project_id, "station": 3, "status": "passed", "return_count": 0, "hint_level_max": 1, "created": "2026-12-12 10:00:00.000Z"},
                {"id": f"st-{self.track}-4", "project": self.project_id, "station": 4, "status": "passed", "return_count": 0, "hint_level_max": 1, "created": "2026-12-13 10:00:00.000Z"},
                {"id": self.station5_id, "project": self.project_id, "station": 5, "status": "active", "return_count": 0, "hint_level_max": 0, "created": "2026-12-15 10:00:00.000Z"},
            ]
            self._json(route, self._list(items))
            return

        if path == "/api/collections/submissions/records":
            tpl_id = f"tpl-s5-{self.track}"
            self._json(
                route,
                self._list(
                    [
                        {
                            "id": self.sub5_id,
                            "owner": "kid-d9-1" if self.role == "mentor" else self.user_id,
                            "station": self.station5_id,
                            "version": 1,
                            "template_id": tpl_id,
                            "content": {},
                            "status": "draft",
                            "created": "2026-12-15 10:00:00.000Z",
                        }
                    ]
                ),
            )
            return

        if path.startswith("/api/collections/submissions/records/") and req.method == "PATCH":
            body = json.loads(req.post_data or "{}")
            self.submission_patches.append(body)
            self._json(route, {"id": self.sub5_id, **body})
            return

        if path == "/api/collections/evidence/records":
            self._json(
                route,
                self._list(
                    [
                        {
                            "id": "ev-real-s5-1",
                            "submission": self.sub5_id,
                            "owner": self.user_id,
                            "type": "quote",
                            "section": "price_evidence",
                            "speaker": "U2 · 走读生家长",
                            "text": "如果挂牌防水且 10 元以内，我愿意直接给娃买一套。",
                            "receipt_status": "confirmed",
                            "receipt_quote": "确实说过，10元以内可以买。",
                            "created": "2026-12-15 11:00:00.000Z",
                        },
                        {
                            "id": "ev-real-s5-2",
                            "submission": self.sub5_id,
                            "owner": self.user_id,
                            "type": "photo",
                            "section": "price_evidence",
                            "speaker": "校门口文具店询价",
                            "text": "货架实拍：透明挂钩 20 个装 38 元，单价 1.9 元。",
                            "created": "2026-12-15 11:20:00.000Z",
                        },
                    ]
                ),
            )
            return

        if path == "/api/collections/receipts/records":
            self._json(
                route,
                self._list(
                    [
                        {
                            "id": "rcpt-s5-1",
                            "evidence": "ev-real-s5-1",
                            "owner": self.user_id,
                            "status": "confirmed",
                            "respondent_quote": "确实说过，10元以内可以买。",
                            "want_score": 4,
                            "expires_at": "2026-12-22T00:00:00Z",
                            "confirmed_at": "2026-12-15 11:10:00.000Z",
                        }
                    ]
                ),
            )
            return

        self._json(route, self._list([]))

    def _handle_tutor(self, route: Route) -> None:
        req = route.request
        if req.method == "OPTIONS":
            self._json(route, {}, 204)
            return

        path = urllib.parse.urlparse(req.url).path

        if path == "/api/mentor/stuck-queue" and req.method == "GET":
            self._json(
                route,
                {
                    "items": [
                        {
                            "kid_id": "kid-d9-1",
                            "kid_name": "林小满",
                            "kid_email": "kid1@yuandian.local",
                            "birth_year": 2012,
                            "track": "senior",
                            "project_id": self.project_id,
                            "project_title": self.project_title,
                            "current_station": 5,
                            "elapsed_minutes": 48,
                            "expected_median_minutes": 50,
                            "hint_level_max": 2,
                            "return_count": 1,
                            "stuck_score": 1.25,
                            "stuck_level": "red",
                            "open_hand_raises": 1,
                            "hand_raise_note": "第 5 站定价证伪不确定",
                            "pending_submissions": 1,
                            "claimed_by": None,
                            "claimed_by_name": None,
                        }
                    ]
                },
            )
            return

        if path.startswith("/api/mentor/takeover") and req.method == "GET":
            self._json(
                route,
                {
                    "latest_submission": None,
                    "ai_conversation": [],
                    "mentor_messages": [],
                    "open_hand_raise_ids": [],
                    "claimed_hand_raise_ids": [],
                    "loaded_ms": 18,
                },
            )
            return

        if path == "/rsi/telemetry" and req.method == "GET":
            self.rsi_telemetry_calls += 1
            self._json(
                route,
                {
                    "ok": True,
                    "engine_version": "rsi-v1.0",
                    "total_signals": 42,
                    "pending_clusters": 2,
                    "safety_invariant": "Human-in-the-Loop：候选教研资产仅允许以 draft/reviewed 状态进入待审队列，严禁自动发布。",
                },
            )
            return

        if path == "/rsi/harvest" and req.method == "POST":
            self.rsi_harvest_calls += 1
            self._json(
                route,
                {
                    "ok": True,
                    "engine_version": "rsi-v1.0",
                    "total_signals_analyzed": 42,
                    "clusters": [
                        {
                            "kind": "bmc_unverified_pricing",
                            "label": "第 ⑤ 站商业模式画布中「掏钱人」与「使用者」混为一谈且缺少愿付价证伪",
                            "count": 11,
                            "station": 5,
                            "severity": "high",
                            "reflexion_note": "学员常把同学说“挺好”当成家长会掏钱，需强制区分使用者与付款方并设立 48h 预付过关线。",
                        },
                        {
                            "kind": "anti_sycophancy_leading",
                            "label": "陪练中连续使用诱导式提问导致态度锁定在礼貌应付",
                            "count": 7,
                            "station": 2,
                            "severity": "medium",
                            "reflexion_note": "需强化「先问最近一次实际行为，不推销方案」的反讨好训练。",
                        },
                    ],
                    "proposals": [
                        {
                            "proposal_id": "prop-bmc-01",
                            "asset_type": "card",
                            "target_id": "card-rsi-s5-payer-split",
                            "station": 5,
                            "tracks": ["junior", "senior"],
                            "cluster_label": "第 ⑤ 站商业模式画布中「掏钱人」与「使用者」混为一谈",
                            "trigger_count": 11,
                            "reflexion_diagnosis": "11 名学员在第 ⑤ 站仅访谈了同学（使用者），却未向真正掏钱的家长/班费管理员询价，导致定价虚高。",
                            "human_gate_required": True,
                            "draft_json": {
                                "id": "card-rsi-s5-payer-split",
                                "type": "card",
                                "title": "先分清谁用、谁掏钱，再给商业模式画布定价",
                                "summary": "使用者夸你好不等于掏钱人愿买单，用 48h 证伪过关线实测真实付费意愿。",
                                "domain": "business",
                                "strand": "biz_thread",
                                "body_md": "校园与家庭场景里，使用作品的人和掏钱的人往往不是同一个人。画布填完前，必须单独向掏钱人核对预算和替代品价格。",
                                "key_points": [
                                    "区分使用者（同学）与掏钱人（家长/社团）",
                                    "每条商业假设必须配 48h 可证伪过关线",
                                ],
                                "do_it": {
                                    "text": "在商业模式画布的「客户细分」格里，分行写出使用者和掏钱人，并写明 48h 内要找哪 2 位掏钱人问价。",
                                    "produces": "更新后的客户细分与 48h 问价清单",
                                    "minutes": 10,
                                },
                                "check_it": {
                                    "method": "real_person",
                                    "text": "拿着价格卡片找 2 位真实掏钱人核对，记下他们为什么觉得贵或愿意买的原话。",
                                    "pass_signal": "至少挂接 2 条含具体金额反馈的真人原话证据",
                                },
                            },
                        }
                    ],
                    "golden_candidates": [
                        {"id": "gold-s5-01", "station": 5, "reason": "反诱导定价追问回归样本"}
                    ],
                    "safety_invariant": "Human-in-the-Loop：RSI 仅产出候选 draft/reviewed 提案，必须由真人导师审定后方可发布。",
                },
            )
            return

        self._json(route, {"ok": True})


def run_auth_and_visual_audit(browser: Any, base_url: str, screenshots: list[Path]) -> None:
    print("▶ [场景 1] 全站配色对比度 + AuthModal 磨砂幕布无残影 + 成人注册交互")
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    stub = D9BackendStub(
        role="kid",
        track="senior",
        user_id="adult-check",
        user_name="Ken",
        email="ken@yuandian.local",
        project_title="商业模式验证项目",
    )
    stub.install(page)

    page.goto(base_url, wait_until="networkidle")
    page.wait_for_selector('[data-testid="welcome-login-btn"]', timeout=10000)

    # 校验欢迎页主按钮对比度 >= 4.5
    welcome_ratio = assert_contrast_aa(page, '[data-testid="welcome-login-btn"]', "Welcome-Primary-Btn")
    print(f"  ✓ 欢迎页主按钮 WCAG AA 对比度 = {welcome_ratio:.2f}:1 (白字 on 赤陶暖琥珀)")

    # 打开 AuthModal，校验底层卡片无残影露出
    page.locator('[data-testid="open-auth-btn"]').click()
    page.wait_for_selector('[data-testid="auth-modal"]', timeout=8000)

    underlying_visibility = page.locator('[data-testid="login-required-card"]').evaluate(
        "el => getComputedStyle(el).visibility"
    )
    assert underlying_visibility == "hidden", f"弹窗打开时底层卡片残影未隐藏: visibility={underlying_visibility}"

    # 校验 AuthModal 主按钮白字高对比度 >= 4.5
    auth_ratio = assert_contrast_aa(page, '[data-testid="auth-submit-btn"]', "AuthModal-Submit-Btn")
    print(f"  ✓ AuthModal 主按钮 WCAG AA 对比度 = {auth_ratio:.2f}:1")

    # 校验成人注册、密码显隐切换与 >=8 位实时提示
    page.locator('[data-testid="auth-tab-register"]').click()
    page.locator('[data-testid="auth-birth-year-input"]').fill("1988")
    assert "成人体验者" in page.locator('[data-testid="auth-track-hint"]').inner_text()
    assert page.locator('[data-testid="auth-track-select"]').input_value() == "senior"

    pw_input = page.locator('[data-testid="auth-password-input"]')
    pw_input.fill("abc12")
    assert "还差 3 位" in page.locator('[data-testid="auth-password-hint"]').inner_text()
    assert pw_input.get_attribute("type") == "password"
    page.locator('[data-testid="auth-password-toggle"]').click()
    assert pw_input.get_attribute("type") == "text", "密码显隐切换未生效"
    pw_input.fill("demo123456")
    assert "符合要求" in page.locator('[data-testid="auth-password-hint"]').inner_text()

    # 双视口红线与高清截图验证
    for vw, vh in VIEWPORTS:
        assert_redlines(page, "AuthModal", vw, vh)
        shot = Path(f"/tmp/d9_e2e_auth_{vw}x{vh}.png")
        page.screenshot(path=str(shot), full_page=False)
        verify_png_file(shot, vw, vh)
        screenshots.append(shot)

    assert not console_errors, f"AuthModal console.error: {console_errors}"
    assert not page_errors, f"AuthModal pageerror: {page_errors}"
    context.close()
    print("  ✓ 场景 1（AuthModal 磨砂幕布无残影 + WCAG AA 对比度 + 成人注册）双视口通过")


def run_junior_bmc_flow(browser: Any, base_url: str, screenshots: list[Path]) -> None:
    print("▶ [场景 2] junior 探索版第 ⑤ 站四块积木小画布 + 可承受损失底线 + 同步草稿")
    context = browser.new_context(viewport={"width": 390, "height": 844})
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    stub = D9BackendStub(
        role="kid",
        track="junior",
        user_id="kid-d9-junior",
        user_name="陈宇轩",
        email="junior@yuandian.local",
        project_title="五分钟热乎早餐盒",
        station=5,
    )
    stub.install(page)

    page.goto(base_url, wait_until="networkidle")
    page.locator('[data-testid="open-auth-btn"]').click()
    page.fill('[data-testid="auth-email-input"]', stub.email)
    page.fill('[data-testid="auth-password-input"]', "demo123456")
    page.locator('[data-testid="auth-submit-btn"]').click()

    page.wait_for_selector('[data-testid="bmc-studio"]', timeout=12000)
    studio = page.locator('[data-testid="bmc-studio"]')
    assert studio.get_attribute("data-bmc-mode") == "four_blocks"

    # 校验 4 个白话积木格且无 senior 九宫格术语泄漏
    for bid in ("who_trouble", "my_solution", "how_deliver", "loss_and_price"):
        assert page.locator(f'[data-testid="bmc-block-{bid}"]').is_visible()
    studio_text = studio.inner_text()
    for senior_term in ("重要合作", "核心资源", "48h 证伪过关线"):
        assert senior_term not in studio_text, f"junior 四块积木画布泄漏了 senior 术语: {senior_term}"

    # 填写四块积木与 Sarasvathy 可承受损失底线
    page.fill('[data-testid="bmc-block-input-who_trouble"]', "早上赶校车来不及吃早饭的同班同学")
    page.fill('[data-testid="bmc-block-input-my_solution"]', "5 分钟保温早餐盒，校门口顺手带走")
    page.fill('[data-testid="bmc-block-input-how_deliver"]', "周五放学在教室后排先找 3 位同学试用")
    page.fill('[data-testid="bmc-block-input-loss_and_price"]', "做一份材料费 4 元，试卖 8 元/份")
    page.fill('[data-testid="bmc-loss-money"]', "25")
    page.fill('[data-testid="bmc-loss-hours"]', "3")

    # 一键同步进第 ⑤ 站草稿
    sync_ratio = assert_contrast_aa(page, '[data-testid="bmc-sync-draft-btn"]', "Junior-BMC-Sync-Btn")
    page.locator('[data-testid="bmc-sync-draft-btn"]').click()
    page.wait_for_selector('[data-testid="bmc-sync-status"]', timeout=5000)
    page.wait_for_timeout(450)
    assert len(stub.submission_patches) >= 1, "同步画布后应触发第 ⑤ 站草稿保存 PATCH"
    last_content = stub.submission_patches[-1]["content"]
    assert last_content.get("sell_price") == "做一份材料费 4 元，试卖 8 元/份"
    assert last_content.get("bmc_canvas_state", {}).get("affordable_loss", {}).get("max_money") == "25"
    print(f"  ✓ junior 四块积木画布同步草稿落盘成功（主按钮对比度 {sync_ratio:.2f}:1）")

    for vw, vh in VIEWPORTS:
        assert_redlines(page, "Junior-BMC", vw, vh)
        shot = Path(f"/tmp/d9_e2e_junior_bmc_{vw}x{vh}.png")
        page.screenshot(path=str(shot), full_page=False)
        verify_png_file(shot, vw, vh)
        screenshots.append(shot)

    assert not console_errors, f"Junior BMC console.error: {console_errors}"
    assert not page_errors, f"Junior BMC pageerror: {page_errors}"
    context.close()
    print("  ✓ 场景 2（junior 四块积木画布 + 可承受损失底线）双视口通过")


def run_senior_bmc_flow(browser: Any, base_url: str, screenshots: list[Path]) -> None:
    print("▶ [场景 3] senior 工作室版第 ⑤ 站九宫格假设账本 + 三态切换 + 挂载真人证据 + 同步草稿")
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    stub = D9BackendStub(
        role="kid",
        track="senior",
        user_id="kid-d9-senior",
        user_name="林小满",
        email="senior@yuandian.local",
        project_title="走廊匿名失物挂钩站",
        station=5,
    )
    stub.install(page)

    page.goto(base_url, wait_until="networkidle")
    page.locator('[data-testid="open-auth-btn"]').click()
    page.fill('[data-testid="auth-email-input"]', stub.email)
    page.fill('[data-testid="auth-password-input"]', "demo123456")
    page.locator('[data-testid="auth-submit-btn"]').click()

    page.wait_for_selector('[data-testid="bmc-studio"]', timeout=12000)
    studio = page.locator('[data-testid="bmc-studio"]')
    assert studio.get_attribute("data-bmc-mode") == "nine_grid"
    assert "不可挂接为证据" in page.locator('[data-testid="bmc-evidence-guard"]').inner_text()

    nine_ids = (
        "key_partners",
        "key_activities",
        "key_resources",
        "value_propositions",
        "customer_relationships",
        "channels",
        "customer_segments",
        "cost_structure",
        "revenue_streams",
    )
    for bid in nine_ids:
        assert page.locator(f'[data-testid="bmc-block-{bid}"]').is_visible(), f"缺少九宫格区块: {bid}"

    # 填写核心假设、48h 证伪过关线、三态切换与可承受损失
    page.fill('[data-testid="bmc-block-input-value_propositions"]', "走廊透明编号挂钩，不用翻脏纸箱 5 秒取回水杯")
    page.fill('[data-testid="bmc-threshold-value_propositions"]', "48h 内 5 位家长中至少 2 位愿预付 10 元")
    page.locator('[data-testid="bmc-status-value_propositions-verified"]').click()

    page.fill('[data-testid="bmc-block-input-channels"]', "教室后墙实物展示 + 家长群扫码接龙")
    page.locator('[data-testid="bmc-status-channels-falsified"]').click()

    page.fill('[data-testid="bmc-block-input-customer_segments"]', "使用者：走读初中生；掏钱方：重效率家长")
    page.fill('[data-testid="bmc-block-input-cost_structure"]', "固定打样 60 元；单件材料变动成本 3.8 元")
    page.fill('[data-testid="bmc-loss-money"]', "150")
    page.fill('[data-testid="bmc-loss-hours"]', "8")
    page.fill('[data-testid="bmc-block-input-revenue_streams"]', "按套售价 10 元，单件毛利 6.2 元，卖 10 套回本")

    # 关联真实证据（来自项目 evidence/receipts）
    page.locator('[data-testid="bmc-ev-picker-btn-customer_segments"]').click()
    page.wait_for_selector('[data-testid="bmc-ev-picker-customer_segments"]', timeout=5000)
    page.locator('[data-testid="bmc-ev-option-customer_segments-ev-real-s5-1"] input[type="checkbox"]').check()

    # 校验顶部进度统计条动态刷新（value_propositions=verified + customer_segments=linked => 2/9；channels=falsified => 1）
    assert "2 / 9" in page.locator('[data-testid="bmc-evidence-count"]').inner_text()
    assert "1 格" in page.locator('[data-testid="bmc-revised-count"]').inner_text()

    # 同步摘要进第 ⑤ 站草稿并校验 PB PATCH
    page.locator('[data-testid="bmc-sync-draft-btn"]').click()
    page.wait_for_selector('[data-testid="bmc-sync-status"]', timeout=5000)
    page.wait_for_timeout(450)
    assert len(stub.submission_patches) >= 1, "九宫格同步后应触发第 ⑤ 站草稿保存 PATCH"
    synced_content = stub.submission_patches[-1]["content"]
    assert "客户细分" in str(synced_content.get("bmc_payer_value", ""))
    assert "渠道通路" in str(synced_content.get("bmc_channel_revenue", ""))
    assert "150" in str(synced_content.get("pricing_and_breakeven", ""))

    for vw, vh in VIEWPORTS:
        assert_redlines(page, "Senior-BMC", vw, vh)
        shot = Path(f"/tmp/d9_e2e_senior_bmc_{vw}x{vh}.png")
        page.screenshot(path=str(shot), full_page=False)
        verify_png_file(shot, vw, vh)
        screenshots.append(shot)

    assert not console_errors, f"Senior BMC console.error: {console_errors}"
    assert not page_errors, f"Senior BMC pageerror: {page_errors}"
    context.close()
    print("  ✓ 场景 3（senior 九宫格假设账本 + 三态 + 真人证据挂载 + 同步草稿）双视口通过")


def run_mentor_rsi_flow(browser: Any, base_url: str, screenshots: list[Path]) -> None:
    print("▶ [场景 4] 导师台 RSI 自迭代教研雷达 + 一键采纳送审闭环")
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    stub = D9BackendStub(
        role="mentor",
        track="senior",
        user_id="mentor-zhou-d9",
        user_name="周老师",
        email="mentor@yuandian.local",
        project_title="走廊匿名失物挂钩站",
        station=5,
    )
    stub.install(page)

    page.goto(base_url, wait_until="networkidle")
    page.locator('[data-testid="open-auth-btn"]').click()
    page.fill('[data-testid="auth-email-input"]', stub.email)
    page.fill('[data-testid="auth-password-input"]', "demo123456")
    page.locator('[data-testid="auth-submit-btn"]').click()

    page.wait_for_selector('[data-testid="mentor-desk-page"]', timeout=12000)
    page.locator('[data-testid="mentor-desk-tab-rsi"]').click()
    page.wait_for_selector('[data-testid="rsi-iteration-pane"]', timeout=10000)
    page.wait_for_function(
        "() => (document.querySelector('[data-testid=\"rsi-signals-count\"]')?.textContent || '').includes('42')",
        timeout=8000,
    )
    assert stub.rsi_telemetry_calls >= 1, "打开 RSI 雷达应请求 GET /rsi/telemetry"
    assert page.locator('[data-testid="rsi-safety-invariant"]').is_visible()

    # 触发 POST /rsi/harvest
    rsi_btn_ratio = assert_contrast_aa(page, '[data-testid="rsi-harvest-btn"]', "Mentor-RSI-Harvest-Btn")
    page.locator('[data-testid="rsi-harvest-btn"]').click()
    page.wait_for_selector('[data-testid="rsi-clusters-list"]', timeout=8000)
    page.wait_for_selector('[data-testid="rsi-proposal-prop-bmc-01"]', timeout=8000)
    assert stub.rsi_harvest_calls == 1, "点击扫描应调用 POST /rsi/harvest"
    assert "Reflexion" in page.locator('[data-testid="rsi-proposal-prop-bmc-01"]').inner_text()
    print(f"  ✓ RSI 聚类与 draft 提案渲染完成（主按钮对比度 {rsi_btn_ratio:.2f}:1）")

    # 双视口核验 RSI 雷达并截图
    for vw, vh in VIEWPORTS:
        assert_redlines(page, "Mentor-RSI-Radar", vw, vh, allow_mentor_red=True)
        shot = Path(f"/tmp/d9_e2e_mentor_rsi_{vw}x{vh}.png")
        page.screenshot(path=str(shot), full_page=False)
        verify_png_file(shot, vw, vh)
        screenshots.append(shot)

    # 一键采纳写入待审库 (status: 'reviewed') 并跳转 ContentReviewPane
    page.set_viewport_size({"width": 1440, "height": 900})
    page.locator('[data-testid="rsi-adopt-btn-prop-bmc-01"]').click()
    page.wait_for_selector('[data-testid="rsi-goto-review-prop-bmc-01"]', timeout=8000)
    assert len(stub.created_content_items) == 1, f"应向 PB content_items 写入待审资产，实际={stub.created_content_items}"
    assert stub.created_content_items[0]["status"] == "reviewed"
    assert stub.created_content_items[0]["content_id"] == "card-rsi-s5-payer-split"

    page.locator('[data-testid="rsi-goto-review-prop-bmc-01"]').click()
    page.wait_for_selector('[data-testid="content-review-pane"]', timeout=10000)
    assert "先分清谁用、谁掏钱" in page.locator('[data-testid="content-review-pane"]').inner_text()
    assert not page.locator('[data-testid="publish-content-btn"]').is_disabled(), "通过门槛的 RSI 提案在内容审定页应可审定发布"

    assert not console_errors, f"Mentor RSI console.error: {console_errors}"
    assert not page_errors, f"Mentor RSI pageerror: {page_errors}"
    context.close()
    print("  ✓ 场景 4（导师台 RSI 自迭代雷达 + 采纳送审进 ContentReviewPane）双视口通过")


def main() -> int:
    dist_index = WEB_DIR / "dist" / "index.html"
    if not dist_index.is_file():
        print("web/dist 不存在，先执行 npm run build…")
        subprocess.run(["npm", "run", "build"], cwd=str(WEB_DIR), check=True)

    port = free_port()
    base_url = f"http://127.0.0.1:{port}"
    vite_bin = WEB_DIR / "node_modules" / ".bin" / "vite"
    proc = subprocess.Popen(
        [str(vite_bin), "preview", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        cwd=str(WEB_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    screenshots: list[Path] = []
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
                run_auth_and_visual_audit(browser, base_url, screenshots)
                run_junior_bmc_flow(browser, base_url, screenshots)
                run_senior_bmc_flow(browser, base_url, screenshots)
                run_mentor_rsi_flow(browser, base_url, screenshots)
            finally:
                browser.close()

        print(
            f"\n✅ D9 全站视觉配色 + 双档商业模式假设画布 + 导师台 RSI 雷达 Playwright 压测全部通过"
            f"（共校验 {len(screenshots)} 张 390×844 & 1440×900 高清截图，0 console.error，0 pageerror，0 溢出，0 TTS，0 儿童端红色）"
        )
        return 0
    finally:
        for shot in screenshots:
            try:
                if shot.is_file():
                    shot.unlink()
            except OSError:
                pass
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
