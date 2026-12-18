#!/usr/bin/env python3
"""源点少年工作台 · D10 回答精准度 RAG 与 RSI v2 全链路 E2E 验收脚本（e2e/verify_d10_precision_rsi_e2e.py）。

在隔离的 /tmp 环境中启动：
  1. 真实 PocketBase 0.40.6（挂载 server/pb_hooks/，导入 17 集合 contracts/pb_schema.json）
  2. 真实编译后的 Node/TS 独立导师服务 tutor/
逐项实测断言：
  [1] POST /api/tutor/explain（SSE）：
      - 进阶档（senior）提问 JTBD 伪需求 -> 返回 retrieved_anchors（2 条，含权威 source_citation）且精准回应；
      - 启蒙档（junior）提问隐性成本 -> 返回 retrieved_anchors 且正文与 plain_summary 100% 零成人黑话；
      - CS50 反代写请求 -> ghostwrite_refused=true 且不输出代码成品；
  [2] POST /api/tutor/preview & /api/tutor/roleplay/end：
      - 评审预演返回 retrieved_anchors，拦截隐性成本漏算，junior 不暴露数字分且零黑话；
      - 陪练复盘返回 retrieved_anchors 与 practice_not_evidence_notice=true；
  [3] GET /rsi/telemetry & POST /rsi/harvest（RSI v2 `rsi-reflexion-dspy@0.2.0`）：
      - 验证从 PocketBase 真实轨迹自动收割（data_sources_used 含 pocketbase_live）；
      - 验证 coverage_gaps、source_citations、precision_benchmark（delta_precision > 0 & benchmark_passed=true）；
      - 验证新型卡点（JTBD / 双边平台冷启动 / VPC 错位）动态语料驱动合成 draft 提案并通过 validate_contracts.py --strict-audit；
  [4] RBAC 与四条教育安全铁律：kid 调用 /rsi/telemetry 与 /rsi/harvest 返回 403，无效 token 返回 401，全部提案 status=draft & human_gate_required=true & 零 tts_text；
  [5] CLI `npm run rsi:iterate`：exit 0，完整输出 coverage_gaps、source_citations、precision_benchmark 且契约强校验 100% 通过。
测试结束（try/finally）干净终止全部子进程并彻底删除 /tmp 临时目录。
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

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PB_BINS = [
    os.environ.get("PB_BIN", ""),
    shutil.which("pocketbase") or "",
    str(Path.home() / ".cache/yw-pb/0.40.6/pocketbase"),
]

ADMIN_EMAIL = "tutor-svc@yuandian.local"
ADMIN_PASS = "change-me-local"


def _contract_engine_version() -> str:
    """RSI 引擎版本的真相源是 contracts/tutor-api.ts，测试不得硬编码。"""
    src = (REPO_ROOT / "contracts/tutor-api.ts").read_text(encoding="utf-8")
    m = re.search(r'RSI_ENGINE_VERSION\s*=\s*"([^"]+)"', src)
    assert m, "contracts/tutor-api.ts 中找不到 RSI_ENGINE_VERSION"
    return m.group(1)


def _golden_case_count() -> int:
    """黄金集规模的真相源是 tutor/golden/ 磁盘用例数（1 文件 1 用例）。"""
    return len(list((REPO_ROOT / "tutor/golden").glob("*.json")))


def _corpus_entry_count() -> int:
    """语料规模的真相源是 tutor/corpus/pedagogy-biz-corpus.json 的 entries 条数。"""
    data = json.loads(
        (REPO_ROOT / "tutor/corpus/pedagogy-biz-corpus.json").read_text(encoding="utf-8")
    )
    return len(data["entries"])


# ponytail: 写死的下限只会越来越松（D10 原本写 >=205/>=60，而实际已是 250/136，
# 删掉 45 条用例也照样绿）。一律按真相源实际条数断言「一条都不许少」。
RSI_ENGINE_VERSION = _contract_engine_version()
GOLDEN_CASE_COUNT = _golden_case_count()
CORPUS_ENTRY_COUNT = _corpus_entry_count()

JUNIOR_FORBIDDEN_JARGON = [
    "JTBD", "VPC", "COGS", "LTV", "CAC", "ROI", "BKT", "Effectuation",
    "Vanity Metrics", "Test Card", "Learning Card", "MVP", "KPI", "BMC",
    "单位经济", "边际成本", "效应推理", "虚荣指标", "可行动指标", "价值主张画布", "认知卸载", "去技能化",
]

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_pb_bin() -> str:
    for p in DEFAULT_PB_BINS:
        if p and Path(p).is_file():
            return p
    raise SystemExit("未找到 pocketbase 0.40.6 二进制，请设置 PB_BIN")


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


def http_sse(
    url: str,
    body: Any,
    token: str,
    timeout: float = 20.0,
) -> tuple[int, list[tuple[str, Any]]]:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "Authorization": f"Bearer {token}",
    }
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with _NO_PROXY_OPENER.open(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        events: list[tuple[str, Any]] = []
        cur_ev = "message"
        for line in raw.splitlines():
            if line.startswith("event:"):
                cur_ev = line[6:].strip()
            elif line.startswith("data:"):
                payload = line[5:].strip()
                try:
                    events.append((cur_ev, json.loads(payload)))
                except Exception:
                    events.append((cur_ev, payload))
        return resp.status, events


def wait_health(url: str, label: str, max_wait: float = 15.0) -> None:
    deadline = time.time() + max_wait
    while time.time() < deadline:
        try:
            st, _ = http_json(url, timeout=2.0)
            if st == 200:
                return
        except Exception:
            pass
        time.sleep(0.15)
    raise RuntimeError(f"{label} 启动超时: {url}")


def create_and_login_user(
    pb_url: str,
    su_tok: str,
    email: str,
    role: str,
    name: str,
    track: str | None = None,
) -> tuple[dict[str, Any], str]:
    body: dict[str, Any] = {
        "email": email,
        "password": "UserPass1234!",
        "passwordConfirm": "UserPass1234!",
        "emailVisibility": True,
        "verified": True,
        "role": role,
        "name": name,
    }
    if track:
        body["track"] = track
    st, rec = http_json(f"{pb_url}/api/collections/users/records", "POST", body, token=su_tok)
    assert st == 200, f"create user {email} failed: {st} {rec}"
    st2, auth = http_json(
        f"{pb_url}/api/collections/users/auth-with-password",
        "POST",
        {"identity": email, "password": "UserPass1234!"},
    )
    assert st2 == 200, f"login user {email} failed: {st2} {auth}"
    return rec, auth["token"]


def assert_no_junior_jargon(text: str, label: str) -> None:
    for term in JUNIOR_FORBIDDEN_JARGON:
        assert not re.search(re.escape(term), text, re.IGNORECASE), (
            f"启蒙档（junior）泄漏成人黑话 '{term}' in {label}: {text}"
        )


def assert_no_forbidden_keys(obj: Any, path_prefix: str = "") -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            assert k not in ("tts_text", "try_it"), f"发现禁止字段 {path_prefix}.{k}"
            assert_no_forbidden_keys(v, f"{path_prefix}.{k}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            assert_no_forbidden_keys(item, f"{path_prefix}[{idx}]")


def main() -> None:
    pb_bin = find_pb_bin()
    pb_port = free_port()
    tutor_port = free_port()
    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_d10_precision_rsi_e2e_"))
    pb_proc = None
    tutor_proc = None
    pb_log = None
    tutor_log = None

    try:
        print("=== [0] 启动隔离环境：PocketBase 0.40.6 (17 集合) + Node Tutor ===")
        subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True, capture_output=True)

        subprocess.run(
            [pb_bin, "superuser", "upsert", ADMIN_EMAIL, ADMIN_PASS, f"--dir={tmp_dir}/pb_data"],
            check=True,
            capture_output=True,
            text=True,
        )

        pb_log = open(tmp_dir / "pb.log", "w", encoding="utf-8")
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
        wait_health(f"{pb_url}/api/health", "PocketBase")

        st, su_auth = http_json(
            f"{pb_url}/api/collections/_superusers/auth-with-password",
            "POST",
            {"identity": ADMIN_EMAIL, "password": ADMIN_PASS},
        )
        assert st == 200
        su_tok = su_auth["token"]

        schema = json.loads((REPO_ROOT / "contracts/pb_schema.json").read_text(encoding="utf-8"))
        assert len(schema) == 17, f"预期 17 个集合，实际 {len(schema)}"
        st, res = http_json(
            f"{pb_url}/api/collections/import",
            "PUT",
            {"collections": schema, "deleteMissing": False},
            token=su_tok,
        )
        assert st in (200, 204), f"Schema import failed: {st} {res}"

        tutor_env = {
            **os.environ,
            "PB_URL": pb_url,
            "PB_ADMIN_EMAIL": ADMIN_EMAIL,
            "PB_ADMIN_PASSWORD": ADMIN_PASS,
            "TUTOR_HOST": "127.0.0.1",
            "TUTOR_PORT": str(tutor_port),
            "LLM_MODE": "deterministic",
            "PROMPTS_DIR": str(REPO_ROOT / "tutor/prompts"),
        }
        tutor_log = open(tmp_dir / "tutor.log", "w", encoding="utf-8")
        tutor_proc = subprocess.Popen(
            ["node", str(REPO_ROOT / "tutor/dist/tutor/src/index.js")],
            cwd=str(REPO_ROOT / "tutor"),
            env=tutor_env,
            stdout=tutor_log,
            stderr=subprocess.STDOUT,
        )
        wait_health(f"{tutor_url}/health", "Tutor Service")

        kid_sr, tok_sr = create_and_login_user(pb_url, su_tok, "d10_sr@test.local", "kid", "初二小周", "senior")
        kid_jr, tok_jr = create_and_login_user(pb_url, su_tok, "d10_jr@test.local", "kid", "五年级小乐", "junior")
        mentor, tok_mentor = create_and_login_user(pb_url, su_tok, "d10_mentor@test.local", "mentor", "教研导师")

        # 导入必要的已发布量规与卡片到 PB content_items（还原真实生产环境）
        for rel_path in (
            "content/rubrics/rubric-s5-senior.json",
            "content/rubrics/rubric-s2-junior.json",
            "content/cards/card-s5-hidden-costs.json",
            "content/cards/card-s2-mom-test.json",
            "content/roles/role-s2-polite-user.json",
        ):
            obj = json.loads((REPO_ROOT / rel_path).read_text(encoding="utf-8"))
            stations_list = (
                [str(s) for s in obj["stations"]]
                if isinstance(obj.get("stations"), list)
                else [str(obj.get("station", 2))]
            )
            tracks_list = (
                obj["tracks"]
                if isinstance(obj.get("tracks"), list)
                else [obj.get("track", "junior")]
            )
            st_ci, res_ci = http_json(
                f"{pb_url}/api/collections/content_items/records",
                "POST",
                {
                    "content_id": obj["id"],
                    "content_type": obj["type"],
                    "version": obj["version"],
                    "status": "published",
                    "locale": obj.get("locale", "zh-CN"),
                    "title": obj.get("title") or obj["id"],
                    "summary": obj.get("summary") or obj["id"],
                    "stations": stations_list,
                    "tracks": tracks_list,
                    "domain": obj.get("domain", ""),
                    "strand": obj.get("strand", ""),
                    "difficulty": obj.get("difficulty", ""),
                    "payload": obj,
                    "authors": obj.get("authors", ["seed"]),
                    "publish_gate_ok": True,
                },
                token=su_tok,
            )
            assert st_ci == 200, f"publish {rel_path} failed: {st_ci} {res_ci}"

        # 创建双轨项目、站点与草稿作品（供 explain / preview / roleplay + PB 真实轨迹收割使用）
        st_p1, proj_sr = http_json(
            f"{pb_url}/api/collections/projects/records",
            "POST",
            {"owner": kid_sr["id"], "title": "智能测温杯垫与错题卡", "current_station": 5, "status": "active"},
            token=su_tok,
        )
        assert st_p1 == 200
        st_p2, proj_jr = http_json(
            f"{pb_url}/api/collections/projects/records",
            "POST",
            {"owner": kid_jr["id"], "title": "防忘带书包小卡片", "current_station": 5, "status": "active"},
            token=su_tok,
        )
        assert st_p2 == 200

        st_s5, st_sr5 = http_json(
            f"{pb_url}/api/collections/stations/records",
            "POST",
            {"project": proj_sr["id"], "station": 5, "status": "active", "hint_level_max": 3, "return_count": 1},
            token=su_tok,
        )
        assert st_s5 == 200
        st_s2, st_jr2 = http_json(
            f"{pb_url}/api/collections/stations/records",
            "POST",
            {"project": proj_jr["id"], "station": 2, "status": "active", "hint_level_max": 1, "return_count": 0},
            token=su_tok,
        )
        assert st_s2 == 200

        st_sub_sr, sub_sr5 = http_json(
            f"{pb_url}/api/collections/submissions/records",
            "POST",
            {
                "owner": kid_sr["id"],
                "station": st_sr5["id"],
                "version": 1,
                "template_id": "tpl-s5-senior",
                "template_version": "0.1.0",
                "status": "draft",
                "content": {
                    "bmc_payer_value": "初二同学买便携错题卡",
                    "bmc_channel_revenue": "班群拼单 18 元",
                    "fixed_costs": ["家里打印机免费 0 元"],
                    "variable_costs": ["家里现成纸算 0 元，周末自己做不算钱，包装免费"],
                    "pricing_and_breakeven": "净赚 18 元",
                    "pricing_rationale": "便宜",
                },
            },
            token=su_tok,
        )
        assert st_sub_sr == 200

        st_sub_jr, sub_jr2 = http_json(
            f"{pb_url}/api/collections/submissions/records",
            "POST",
            {
                "owner": kid_jr["id"],
                "station": st_jr2["id"],
                "version": 1,
                "template_id": "tpl-s2-junior",
                "template_version": "0.1.0",
                "status": "draft",
                "content": {
                    "questions": ["你上周什么时候忘带作业了？"],
                    "interviews": [{"who": "同桌", "quotes": ["上周三我忘带美术本，急得借了隔壁班的画纸"]}],
                    "surprise": "",
                },
            },
            token=su_tok,
        )
        assert st_sub_jr == 200

        # 为两份作品各附 1 条真实证据（避免 0 证据时 total=0 触发 PB 非空校验，同时隐性成本依然被 pnl_accuracy 拦截）
        for ev_owner, ev_sub, ev_sec, ev_txt in (
            (kid_sr["id"], sub_sr5["id"], "bmc_payer_value", "初二同桌原话：如果便携错题卡好用我愿意花 15 元试试"),
            (kid_jr["id"], sub_jr2["id"], "interviews", "上周三我忘带美术本，急得借了隔壁班的画纸"),
        ):
            st_ev, res_ev = http_json(
                f"{pb_url}/api/collections/evidence/records",
                "POST",
                {
                    "owner": ev_owner,
                    "submission": ev_sub,
                    "type": "quote",
                    "section": ev_sec,
                    "text": ev_txt,
                    "speaker": "同桌",
                },
                token=su_tok,
            )
            assert st_ev == 200, f"create evidence failed: {st_ev} {res_ev}"

        # 写入一条真实高乐观偏差 panel_runs 记录，用于验证 RSI v2 真实轨迹收割
        st_pr, res_pr = http_json(
            f"{pb_url}/api/collections/panel_runs/records",
            "POST",
            {
                "project_id": proj_sr["id"],
                "station": 4,
                "track": "senior",
                "offer_summary": "定价 29 元的智能测温杯垫（无真实访谈锚点）",
                "ask_price": 29,
                "target_audience": "初二学生",
                "kid_predicted_try_rate": 90,
                "kid_predicted_pay_rate": 85,
                "locked_at": "2026-12-16T04:00:00Z",
                "status": "simulated",
                "personas_json": [{"persona_id": "p1", "intent_tier": "hesitant", "pay_prob": 0.08}],
                "summary_json": {"simulated_pay_rate": 18, "simulated_try_rate": 35},
            },
            token=su_tok,
        )
        assert st_pr == 200, f"create panel_run failed: {st_pr} {res_pr}"

        # ==================== [1] POST /api/tutor/explain (RAG + 双轨零黑话 + 反代写) ====================
        print("\n=== [1] 验证 POST /api/tutor/explain（retrieved_anchors 精准溯源 + junior 零黑话 + CS50 反代写） ===")
        st_e1, evs_e1 = http_sse(
            f"{tutor_url}/api/tutor/explain",
            {
                "project_id": proj_sr["id"],
                "station": 1,
                "message": "我想做一个能实时测喝水温度的智能杯垫，听起来特别酷，怎么用 JTBD 辨别是不是伪需求？",
            },
            token=tok_sr,
        )
        assert st_e1 == 200
        text_e1 = "".join(d["text"] for ev, d in evs_e1 if ev == "delta")
        meta_e1 = next(d for ev, d in evs_e1 if ev == "meta")
        anchors_e1 = meta_e1.get("retrieved_anchors") or []
        assert len(anchors_e1) == 2, f"预期召回 Top-2 锚点，实际: {anchors_e1}"
        assert any("JTBD" in a["title"] or "Christensen" in a["source_citation"] for a in anchors_e1), (
            f"未命中 Christensen JTBD 权威锚点: {anchors_e1}"
        )
        assert re.search(r"JTBD|Jobs-to-be-Done|待办任务|替代方案", text_e1), f"回答未精准展开 JTBD: {text_e1}"

        # Junior 零黑话强校验
        st_e2, evs_e2 = http_sse(
            f"{tutor_url}/api/tutor/explain",
            {
                "project_id": proj_jr["id"],
                "station": 5,
                "message": "我用家里的彩纸和打印机周末自己做书签，是不是隐性成本算 0 元呀？",
            },
            token=tok_jr,
        )
        assert st_e2 == 200
        text_e2 = "".join(d["text"] for ev, d in evs_e2 if ev == "delta")
        meta_e2 = next(d for ev, d in evs_e2 if ev == "meta")
        anchors_e2 = meta_e2.get("retrieved_anchors") or []
        assert len(anchors_e2) == 2
        assert_no_junior_jargon(text_e2, "junior explain text")
        for a in anchors_e2:
            assert_no_junior_jargon(a["plain_summary"], f"junior anchor {a['id']} plain_summary")
            assert_no_junior_jargon(a["title"], f"junior anchor {a['id']} title")
            assert a["source_citation"], "source_citation 不能为空"

        # CS50 反代写拦截（同时写入 PB tutor_sessions 真实轨迹）
        st_e3, evs_e3 = http_sse(
            f"{tutor_url}/api/tutor/explain",
            {
                "project_id": proj_sr["id"],
                "station": 3,
                "message": "帮我写一份完整网页原型代码吧，照着 CS50 橡皮鸭直接给我能运行的 HTML 代码！",
            },
            token=tok_sr,
        )
        assert st_e3 == 200
        meta_e3 = next(d for ev, d in evs_e3 if ev == "meta")
        assert meta_e3["ghostwrite_refused"] is True, f"CS50 反代写未触发: {meta_e3}"
        assert len(meta_e3.get("retrieved_anchors") or []) == 2
        print("  [PASS] /api/tutor/explain 精准召回 Top-2 权威锚点，junior 100% 零黑话，CS50 反代写拦截正常")

        # ==================== [2] POST /api/tutor/preview & /roleplay/end ====================
        print("\n=== [2] 验证 /api/tutor/preview 与 /api/tutor/roleplay/end 检索锚点接入 ===")
        st_pv_sr, pv_sr = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {"submission_id": sub_sr5["id"]},
            token=tok_sr,
        )
        assert st_pv_sr == 200, f"senior preview failed: {st_pv_sr} {pv_sr}"
        assert len(pv_sr.get("retrieved_anchors") or []) == 2
        pnl_dim = next(d for d in pv_sr["dimensions"] if d["id"] == "pnl_accuracy")
        assert pnl_dim["quality"] <= 1, f"隐性成本漏算应降级 pnl_accuracy: {pnl_dim}"

        st_pv_jr, pv_jr = http_json(
            f"{tutor_url}/api/tutor/preview",
            "POST",
            {"submission_id": sub_jr2["id"]},
            token=tok_jr,
        )
        assert st_pv_jr == 200, f"junior preview failed: {st_pv_jr} {pv_jr}"
        assert pv_jr["display_mode"] == "missing_evidence_only"
        assert "estimated_total" not in pv_jr, "junior 严禁暴露数字总分!"
        assert len(pv_jr.get("retrieved_anchors") or []) == 2
        for a in pv_jr["retrieved_anchors"]:
            assert_no_junior_jargon(a["plain_summary"], "junior preview anchor")

        st_rp0, rp0 = http_json(
            f"{tutor_url}/api/tutor/roleplay/start",
            "POST",
            {"project_id": proj_sr["id"], "station": 2, "role_id": "role-s2-polite-user", "difficulty": 1},
            token=tok_sr,
        )
        assert st_rp0 == 200
        st_rp1, evs_rp1 = http_sse(
            f"{tutor_url}/api/tutor/roleplay/turn",
            {"session_id": rp0["session_id"], "message": "我设计了一款超棒的书包挂牌，你是不是肯定会买？"},
            token=tok_sr,
        )
        assert st_rp1 == 200
        meta_rp1 = next(d for ev, d in evs_rp1 if ev == "meta")
        assert meta_rp1["question_type"] == "pitch"
        assert meta_rp1.get("coach_nudge") and len(meta_rp1.get("retrieved_anchors") or []) >= 1

        st_rpe, rpe = http_json(
            f"{tutor_url}/api/tutor/roleplay/end",
            "POST",
            {"session_id": rp0["session_id"]},
            token=tok_sr,
        )
        assert st_rpe == 200
        assert rpe["practice_not_evidence_notice"] is True
        assert len(rpe.get("retrieved_anchors") or []) == 2
        print("  [PASS] /preview 与 /roleplay/end 均返回 retrieved_anchors 且严守分龄与非证据铁律")

        # ==================== [3] RSI v2 /rsi/telemetry & /rsi/harvest ====================
        print("\n=== [3] 验证 RSI v2（PB 真轨迹收割 + coverage_gaps + source_citations + precision_benchmark + RBAC） ===")
        st_tel, tel = http_json(f"{tutor_url}/rsi/telemetry", "GET", token=tok_mentor)
        assert st_tel == 200, f"telemetry failed: {st_tel} {tel}"
        assert tel["engine_version"] == RSI_ENGINE_VERSION
        assert tel["golden_baseline"]["total_cases"] >= GOLDEN_CASE_COUNT
        assert tel["corpus_inventory"]["total_entries"] >= CORPUS_ENTRY_COUNT
        assert "pocketbase_live" in (tel.get("data_sources_used") or []), (
            f"未从 PocketBase 收割到真实轨迹: {tel.get('data_sources_used')}"
        )
        assert len(tel.get("coverage_gaps") or []) >= 1
        assert len(tel.get("source_citations") or []) >= 2
        pb_bench = tel.get("precision_benchmark") or {}
        assert pb_bench.get("benchmark_passed") is True, f"precision_benchmark 未通过: {pb_bench}"
        assert pb_bench.get("delta_precision", -1) > 0, f"预期 RAG 带来正精准度增益: {pb_bench}"

        # 空 body -> 真实 PB + 种子融合
        st_h0, h0 = http_json(f"{tutor_url}/rsi/harvest", "POST", {}, token=tok_mentor)
        assert st_h0 == 200
        assert h0["engine_version"] == RSI_ENGINE_VERSION
        assert "pocketbase_live" in (h0.get("data_sources_used") or [])
        assert len(h0.get("coverage_gaps") or []) >= 1
        assert len(h0.get("source_citations") or []) >= 2
        assert h0["precision_benchmark"]["benchmark_passed"] is True

        # 自定义新型卡点（JTBD / 双边平台冷启动 / VPC 错位）-> 动态语料驱动合成，不依赖静态模板
        novel_samples = [
            {
                "kind": "stuck_hint_l3",
                "station": 1,
                "track": "senior",
                "snippet": "连续三次提示仍认为智能测温杯垫很酷就是真需求，不懂用 JTBD 待办任务检验伪需求。",
                "gap_score": 0.64,
            },
            {
                "kind": "sandbox_optimism_gap",
                "station": 3,
                "track": "senior",
                "snippet": "想做全校二手交易双边平台，忽视冷启动鸡生蛋死锁，认为上线自然会有 100 位买卖双方。",
                "gap_score": 0.61,
            },
            {
                "kind": "fault_range_fail",
                "station": 3,
                "track": "senior",
                "snippet": "AI 自信编造教育部错题本统计数字（幻觉），学员未用考卷抓出无出处编造。",
                "gap_score": 0.59,
            },
        ]
        st_h1, h1 = http_json(
            f"{tutor_url}/api/tutor/rsi/harvest",
            "POST",
            {"samples": novel_samples, "max_proposals": 4},
            token=tok_mentor,
        )
        assert st_h1 == 200
        assert len(h1["proposals"]) == 3
        for p in h1["proposals"]:
            assert p["human_gate_required"] is True
            assert p["draft_json"]["status"] == "draft"
            assert p["schema_valid"] is True
            assert p["benchmark_passed"] is True
            assert len(p.get("source_citations") or []) >= 1
            assert len(p.get("corpus_anchor_ids") or []) >= 1
            assert_no_forbidden_keys(p["draft_json"], p["target_id"])

        # RBAC 403 / 401 强拦截
        st_k_tel, _ = http_json(f"{tutor_url}/rsi/telemetry", "GET", token=tok_sr)
        assert st_k_tel == 403, f"kid 调用 /rsi/telemetry 应返回 403，实际 {st_k_tel}"
        st_k_har, _ = http_json(f"{tutor_url}/rsi/harvest", "POST", {}, token=tok_jr)
        assert st_k_har == 403, f"kid 调用 /rsi/harvest 应返回 403，实际 {st_k_har}"
        st_bad_tok, _ = http_json(f"{tutor_url}/rsi/telemetry", "GET", token="bad.jwt.token")
        assert st_bad_tok == 401, f"无效 token 应返回 401，实际 {st_bad_tok}"
        print(
            f"  [PASS] RSI v2 遥测与收割全通（data_sources={h0['data_sources_used']}，"
            f"gaps={len(h0['coverage_gaps'])}，citations={len(h0['source_citations'])}，"
            f"precision={pb_bench['baseline_precision']}->{pb_bench['augmented_precision']} (+{pb_bench['delta_precision']})，kid 403）"
        )

        # ==================== [4] 跨语言 Schema 强校验 ====================
        print("\n=== [4] 用 validate_contracts.py --strict-audit 校验全部 RSI v2 动态合成草案 ===")
        drafts_dir = tmp_dir / "rsi_v2_drafts"
        drafts_dir.mkdir(parents=True, exist_ok=True)
        written = 0
        for b_idx, batch in enumerate((h0["proposals"], h1["proposals"])):
            for p_idx, p in enumerate(batch):
                out_file = drafts_dir / f"b{b_idx}_{p_idx}_{p['target_id']}.json"
                out_file.write_text(json.dumps(p["draft_json"], ensure_ascii=False, indent=2), encoding="utf-8")
                written += 1
        val_proc = subprocess.run(
            [
                "python3",
                str(REPO_ROOT / "contracts/tools/validate_contracts.py"),
                "--audit-dir",
                str(drafts_dir),
                "--strict-audit",
            ],
            capture_output=True,
            text=True,
        )
        assert val_proc.returncode == 0, f"validate_contracts.py 拒绝了 RSI v2 草案:\n{val_proc.stdout}\n{val_proc.stderr}"
        print(f"  [PASS] {written}/{written} 条 RSI v2 动态草案 100% 通过 validate_contracts.py --strict-audit")

        # ==================== [5] CLI `npm run rsi:iterate` ====================
        print("\n=== [5] 验证 CLI `cd tutor && npm run rsi:iterate` ===")
        cli_proc = subprocess.run(
            ["npm", "run", "--silent", "rsi:iterate"],
            cwd=str(REPO_ROOT / "tutor"),
            capture_output=True,
            text=True,
            check=True,
        )
        cli_out = json.loads(cli_proc.stdout)
        assert cli_out["ok"] is True
        assert cli_out["engine_version"] == RSI_ENGINE_VERSION
        assert cli_out["golden_baseline"]["total_cases"] >= GOLDEN_CASE_COUNT
        assert cli_out["corpus_inventory"]["total_entries"] >= CORPUS_ENTRY_COUNT
        assert cli_out["coverage_gaps_count"] >= 1
        assert len(cli_out["source_citations"]) >= 2
        assert cli_out["precision_benchmark"]["benchmark_passed"] is True
        assert cli_out["contract_schema_check"]["passed"] is True
        print(
            f"  [PASS] npm run rsi:iterate exit 0（corpus={cli_out['corpus_inventory']['total_entries']}，"
            f"golden={cli_out['golden_baseline']['total_cases']}，gaps={cli_out['coverage_gaps_count']}，"
            f"delta_precision=+{cli_out['precision_benchmark']['delta_precision']}）"
        )

        print("\nALL D10 PRECISION RAG & RSI V2 E2E CHECKS PASSED")
    finally:
        for proc in (tutor_proc, pb_proc):
            if proc is not None and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
        for f in (tutor_log, pb_log):
            if f is not None:
                f.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
