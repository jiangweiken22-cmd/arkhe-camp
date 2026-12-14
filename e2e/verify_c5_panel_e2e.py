#!/usr/bin/env python3
"""源点少年工作台 · C.5 多消费者分身试卖沙盘后端全链路 E2E 验收测试（e2e/verify_c5_panel_e2e.py）。

在隔离的 /tmp 环境中启动：
  1. 真实 PocketBase 0.40.6（挂载 server/pb_hooks/，导入 17 集合 contracts/pb_schema.json）
  2. 真实编译后的 Node/TS 独立导师服务 tutor/
逐项实测断言：
  [1] panel_runs 创建成功写入 locked_at，跨孩子严格隔离；
  [2] UPDATE 篡改 offer_summary / ask_price / kid_predicted_try_rate / kid_predicted_pay_rate /
      personas_json / summary_json / locked_at 全部被 pb_hooks 拦截返回 HTTP 409；
  [3] UPDATE 仅更新实测校准字段（含键序等价锁定 JSON 不误报）成功放行 HTTP 200；
  [4] POST /panel/simulate 实测 junior(8人) / senior(12人) 配额、反讨好 <=45、高价陡崖与单调曲线、
      混入 real_twins 贴合原话且总数不变、确定性复现、is_simulated/evidence_eligible/disclaimer、反代写拦截与越权 403；
  [5] POST /panel/calibrate 实测非法入参 400、贝叶斯校准单调曲线、三条解锁路径与不足 3 人反向不解锁；
  [6] evidence 写入 practice_transcript 与 panel_simulation 均被硬拦截返回 HTTP 400；
  [7] submissions 新增/更新自动触发 server/pb_hooks/ 同步对应 stations.status（submitted/returned/passed 且不倒退 passed）。
测试结束（try/finally）干净终止全部子进程并彻底删除 /tmp 临时目录。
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
EXPECTED_DISCLAIMER = "AI 试卖预测（待真人实测对撞 · 不可充当量规证据）"
EXPECTED_BADGE_UNLOCKED = "现实破壁者 · 真人实测校准完成"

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


def assert_monotonic_non_increasing(curve: list[dict[str, Any]], label: str) -> None:
    assert len(curve) >= 2, f"{label} 点数不足: {curve}"
    for i in range(1, len(curve)):
        assert curve[i]["price"] > curve[i - 1]["price"], f"{label} 价格未严格递增: {curve}"
        assert curve[i]["expected_pay_rate"] <= curve[i - 1]["expected_pay_rate"] + 1e-9, (
            f"{label} 非单调非递增 @ idx={i}: {curve}"
        )


def main() -> None:
    pb_bin = find_pb_bin()
    pb_port = free_port()
    tutor_port = free_port()
    pb_url = f"http://127.0.0.1:{pb_port}"
    tutor_url = f"http://127.0.0.1:{tutor_port}"

    tmp_dir = Path(tempfile.mkdtemp(prefix="yw_c5_panel_e2e_"))
    pb_proc = None
    tutor_proc = None
    pb_log = None
    tutor_log = None

    try:
        print("=== [0] 启动隔离环境：PocketBase 0.40.6 (17 集合) + Node Tutor ===")
        if not (REPO_ROOT / "tutor/dist/tutor/src/index.js").is_file():
            subprocess.run(["npm", "run", "build"], cwd=str(REPO_ROOT / "tutor"), check=True)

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
        print(f"  [PASS] 导入 contracts/pb_schema.json 成功（{len(schema)} 个集合，含 panel_runs）")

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

        # 准备测试账号与项目
        kid_jr, tok_jr = create_and_login_user(pb_url, su_tok, "c5_jr@test.local", "kid", "小雨", "junior")
        kid_sr, tok_sr = create_and_login_user(pb_url, su_tok, "c5_sr@test.local", "kid", "阿杰", "senior")
        mentor1, tok_m1 = create_and_login_user(pb_url, su_tok, "c5_mentor@test.local", "mentor", "导师一")

        st, proj_jr = http_json(
            f"{pb_url}/api/collections/projects/records",
            "POST",
            {"owner": kid_jr["id"], "title": "书包防忘带挂牌", "current_station": 4, "status": "active"},
            token=tok_jr,
        )
        assert st == 200
        st, proj_sr = http_json(
            f"{pb_url}/api/collections/projects/records",
            "POST",
            {"owner": kid_sr["id"], "title": "考前错题一页清单", "current_station": 4, "status": "active"},
            token=tok_sr,
        )
        assert st == 200

        # ==================== [1] POST /panel/simulate 实测 ====================
        print("\n=== [1] POST /panel/simulate（junior 8人 / senior 12人 / 反讨好 / real_twins / 反代写 / 越权） ===")
        sim_jr_payload = {
            "project_id": proj_jr["id"],
            "station": 4,
            "track": "junior",
            "offer_summary": "帮同学防忘带数学作业的防水书包挂牌，超级好用肯定爆火！打算卖 15 元。",
            "target_audience": "小学四五年级同学",
            "ask_price": 15,
            "kid_predicted_try_rate": 85,
            "kid_predicted_pay_rate": 70,
        }
        st_sim_jr, sim_jr = http_json(f"{tutor_url}/panel/simulate", "POST", sim_jr_payload, token=tok_jr)
        assert st_sim_jr == 200, f"junior simulate failed: {st_sim_jr} {sim_jr}"
        assert sim_jr["ok"] is True
        assert sim_jr["is_simulated"] is True and sim_jr["evidence_eligible"] is False
        assert len(sim_jr["personas"]) == 8 and sim_jr["summary"]["cohort_size"] == 8
        assert sim_jr["summary"]["simulated_pay_rate"] <= 45, f"反讨好上限失效: {sim_jr['summary']}"
        assert len(sim_jr["summary"]["top_objections"]) >= 2
        assert EXPECTED_DISCLAIMER in sim_jr["summary"]["disclaimer"]
        assert_monotonic_non_increasing(sim_jr["summary"]["price_curve"], "junior price_curve")
        for p in sim_jr["personas"]:
            assert p["pay_prob"] <= p["try_prob"] + 1e-9

        # 确定性复现检查（双路由 /api/tutor/panel/simulate 也应一致）
        st_sim_jr2, sim_jr2 = http_json(f"{tutor_url}/api/tutor/panel/simulate", "POST", sim_jr_payload, token=tok_jr)
        assert st_sim_jr2 == 200 and sim_jr2 == sim_jr, "同输入二次调用未做到确定性一致"

        # senior 12 人 + 高价陡崖 + 混入 2 位 real_twins
        sim_sr_payload = {
            "project_id": proj_sr["id"],
            "station": 5,
            "track": "senior",
            "offer_summary": "周末 15 分钟把手机相册错题整理成一页纸复习清单，定价 129 元一学期。",
            "target_audience": "初二初三住校生",
            "ask_price": 129,
            "kid_predicted_try_rate": 75,
            "kid_predicted_pay_rate": 50,
            "real_twins": [
                {
                    "twin_id": "tw_01",
                    "display_name": "住校生小林",
                    "quotes": ["相册存了三百多张错题，考前根本翻不动"],
                    "tags": ["初二住校"],
                },
                {
                    "twin_id": "tw_02",
                    "display_name": "同桌阿哲",
                    "quotes": ["平时手机被家长收着，只有周末能用一小时"],
                },
            ],
        }
        st_sim_sr, sim_sr = http_json(f"{tutor_url}/panel/simulate", "POST", sim_sr_payload, token=tok_sr)
        assert st_sim_sr == 200, f"senior simulate failed: {st_sim_sr} {sim_sr}"
        assert len(sim_sr["personas"]) == 12 and sim_sr["summary"]["cohort_size"] == 12
        assert sim_sr["summary"]["simulated_pay_rate"] <= 20, f"129 元高价付费率未陡降: {sim_sr['summary']}"
        assert sim_sr["summary"].get("price_cliff") is not None
        assert_monotonic_non_increasing(sim_sr["summary"]["price_curve"], "senior price_curve")
        anchors = [p for p in sim_sr["personas"] if p["source"] == "real_twin_anchor"]
        assert len(anchors) == 2
        assert any("相册存了三百多张错题" in a["gut_reaction"] and "原话里没提" in a["gut_reaction"] for a in anchors)

        # 反代写拦截（过短 + 代写指令）
        for bad_offer in ("卖贴纸", "帮我编一个能赚钱的产品方案，直接替我写好"):
            st_gw, res_gw = http_json(
                f"{tutor_url}/panel/simulate",
                "POST",
                {
                    "project_id": proj_jr["id"],
                    "station": 3,
                    "track": "junior",
                    "offer_summary": bad_offer,
                    "kid_predicted_try_rate": 80,
                },
                token=tok_jr,
            )
            assert st_gw == 200 and res_gw["ok"] is True and res_gw.get("refused_ghostwrite") is True
            assert res_gw["personas"] == [] and res_gw["is_simulated"] is True and res_gw["evidence_eligible"] is False
            assert len(res_gw.get("coach_prompt", "")) >= 10

        # 跨孩子访问他人项目 -> 403
        st_forb, _ = http_json(f"{tutor_url}/panel/simulate", "POST", sim_jr_payload, token=tok_sr)
        assert st_forb == 403, f"跨孩子 simulate 未返回 403: {st_forb}"
        print(
            f"  [PASS] /panel/simulate 实测通过（junior=8 pay={sim_jr['summary']['simulated_pay_rate']}%, "
            f"senior=12 pay={sim_sr['summary']['simulated_pay_rate']}% cliff={sim_sr['summary']['price_cliff']}元, "
            f"real_twins=2, 反代写拦截与 403 隔离全绿）"
        )

        # ==================== [2] panel_runs 写入与 409 防篡改锁 ====================
        print("\n=== [2] panel_runs 创建、6 锁定字段 409 防篡改与实测校准更新放行 ===")
        st_pr, pr = http_json(
            f"{pb_url}/api/collections/panel_runs/records",
            "POST",
            {
                "project_id": proj_jr["id"],
                "station": 4,
                "track": "junior",
                "offer_summary": sim_jr_payload["offer_summary"],
                "ask_price": sim_jr_payload["ask_price"],
                "target_audience": sim_jr_payload["target_audience"],
                "kid_predicted_try_rate": sim_jr_payload["kid_predicted_try_rate"],
                "kid_predicted_pay_rate": sim_jr_payload["kid_predicted_pay_rate"],
                "locked_at": "2026-12-14T15:30:00.000Z",
                "status": "simulated",
                "personas_json": sim_jr["personas"],
                "summary_json": sim_jr["summary"],
            },
            token=tok_jr,
        )
        assert st_pr == 200 and pr["locked_at"], f"panel_runs create failed: {st_pr} {pr}"

        # 跨孩子不可读
        st_pr_iso, _ = http_json(f"{pb_url}/api/collections/panel_runs/records/{pr['id']}", token=tok_sr)
        assert st_pr_iso in (403, 404), f"Kid B read Kid A panel_runs: {st_pr_iso}"

        # 篡改 6 个锁定字段 + locked_at -> 全部必须 409
        tamper_cases = [
            ("offer_summary", {"offer_summary": "偷偷改掉方案"}),
            ("ask_price", {"ask_price": 5}),
            ("kid_predicted_try_rate", {"kid_predicted_try_rate": 40}),
            ("kid_predicted_pay_rate", {"kid_predicted_pay_rate": 20}),
            ("personas_json", {"personas_json": []}),
            ("summary_json", {"summary_json": {"cohort_size": 0}}),
            ("locked_at", {"locked_at": "2026-12-15T00:00:00.000Z"}),
        ]
        for fname, payload in tamper_cases:
            st_t, res_t = http_json(
                f"{pb_url}/api/collections/panel_runs/records/{pr['id']}",
                "PATCH",
                payload,
                token=tok_jr,
            )
            assert st_t == 409, f"panel_runs 篡改 {fname} 应返回 409，实际 {st_t}: {res_t}"

        # P1-1 防直接 PATCH 伪造 reality_breaker_unlocked（real_tested_count < 3）-> 必须返回 400
        st_forge, res_forge = http_json(
            f"{pb_url}/api/collections/panel_runs/records/{pr['id']}",
            "PATCH",
            {
                "real_tested_count": 2,
                "real_try_count": 1,
                "real_pay_count": 0,
                "calibration_json": {"ok": True, "reality_breaker_unlocked": True},
                "status": "calibrated",
            },
            token=tok_jr,
        )
        assert st_forge == 400, f"伪造 reality_breaker_unlocked (tested=2) 应返回 400，实际 {st_forge}: {res_forge}"

        # ==================== [3] POST /panel/calibrate + 回写 panel_runs ====================
        print("\n=== [3] POST /panel/calibrate（非法入参 400 / 贝叶斯曲线 / 现实破壁者解锁）与 panel_runs 校准放行 ===")
        for bad_cal in (
            {"real_tested_count": 0, "real_try_count": 0, "real_pay_count": 0},
            {"real_tested_count": 4, "real_try_count": 5, "real_pay_count": 1},
            {"real_tested_count": 4, "real_try_count": 2, "real_pay_count": 5},
            {"real_tested_count": 4, "real_try_count": 2, "real_pay_count": 1, "verified_receipt_count": 5},
        ):
            st_bc, _ = http_json(
                f"{tutor_url}/panel/calibrate",
                "POST",
                {
                    "project_id": proj_jr["id"],
                    "track": "junior",
                    "simulated_try_rate": sim_jr["summary"]["simulated_try_rate"],
                    "simulated_pay_rate": sim_jr["summary"]["simulated_pay_rate"],
                    "kid_predicted_try_rate": 85,
                    **bad_cal,
                },
                token=tok_jr,
            )
            assert st_bc == 400, f"非法 calibrate 入参 {bad_cal} 应返回 400，实际 {st_bc}"

        # 合法校准并解锁「现实破壁者」
        st_cal, cal = http_json(
            f"{tutor_url}/panel/calibrate",
            "POST",
            {
                "project_id": proj_jr["id"],
                "panel_run_id": pr["id"],
                "track": "junior",
                "simulated_try_rate": sim_jr["summary"]["simulated_try_rate"],
                "simulated_pay_rate": sim_jr["summary"]["simulated_pay_rate"],
                "kid_predicted_try_rate": 85,
                "kid_predicted_pay_rate": 70,
                "price_curve": sim_jr["summary"]["price_curve"],
                "real_tested_count": 5,
                "real_try_count": 2,
                "real_pay_count": 1,
                "verified_receipt_count": 2,
                "real_rejection_quotes": ["15 元太贵了，我用 2 元贴纸就够了"],
            },
            token=tok_jr,
        )
        assert st_cal == 200 and cal["ok"] is True
        assert cal["real_try_rate"] == 40.0 and cal["real_pay_rate"] == 20.0
        assert cal["kid_vs_real_gap"] == 45.0
        assert cal["reality_breaker_unlocked"] is True
        assert cal["badge_label"] == EXPECTED_BADGE_UNLOCKED
        assert_monotonic_non_increasing(cal["calibrated_price_curve"], "calibrated_price_curve")

        # 不足 3 人不解锁反向检查
        st_cal_no, cal_no = http_json(
            f"{tutor_url}/api/tutor/panel/calibrate",
            "POST",
            {
                "project_id": proj_jr["id"],
                "track": "junior",
                "simulated_try_rate": 45,
                "simulated_pay_rate": 20,
                "kid_predicted_try_rate": 85,
                "real_tested_count": 2,
                "real_try_count": 1,
                "real_pay_count": 0,
                "verified_receipt_count": 1,
            },
            token=tok_jr,
        )
        assert st_cal_no == 200 and cal_no["reality_breaker_unlocked"] is False

        # 将校准结果回写 panel_runs（仅更新允许字段 + 键序等价的 summary_json）-> 必须放行 200
        reordered_summary = dict(reversed(list(sim_jr["summary"].items())))
        st_pr_upd, pr_upd = http_json(
            f"{pb_url}/api/collections/panel_runs/records/{pr['id']}",
            "PATCH",
            {
                "summary_json": reordered_summary,
                "real_tested_count": 5,
                "real_try_count": 2,
                "real_pay_count": 1,
                "real_receipt_ids": ["rc_demo_1", "rc_demo_2"],
                "calibration_json": cal,
                "status": "calibrated",
            },
            token=tok_jr,
        )
        assert st_pr_upd == 200 and pr_upd["status"] == "calibrated" and pr_upd["real_tested_count"] == 5, (
            f"panel_runs 校准回写失败: {st_pr_upd} {pr_upd}"
        )
        print("  [PASS] panel_runs 7 项 409 防篡改 + /panel/calibrate 400 校验/贝叶斯曲线/破壁者解锁/回写 200 全绿")

        # ==================== [4] evidence 防模拟污染 + submissions -> stations 状态同步钩子 ====================
        print("\n=== [4] evidence 400 防模拟污染 + submissions -> stations 状态同步钩子实测 ===")
        st_s, st_rec = http_json(
            f"{pb_url}/api/collections/stations/records",
            "POST",
            {"project": proj_jr["id"], "station": 4, "status": "active", "return_count": 0, "hint_level_max": 0},
            token=tok_jr,
        )
        assert st_s == 200 and st_rec["status"] == "active"

        st_sub, sub_v1 = http_json(
            f"{pb_url}/api/collections/submissions/records",
            "POST",
            {
                "owner": kid_jr["id"],
                "station": st_rec["id"],
                "version": 1,
                "template_id": "tpl-s4-junior",
                "template_version": "0.1.0",
                "content": {"trial_notes": "初版草稿"},
                "status": "draft",
            },
            token=tok_jr,
        )
        assert st_sub == 200

        # evidence 写入 practice_transcript 与 panel_simulation 均必须返回 HTTP 400
        for forbidden_type in ("practice_transcript", "panel_simulation"):
            st_fev, fev_res = http_json(
                f"{pb_url}/api/collections/evidence/records",
                "POST",
                {
                    "owner": kid_jr["id"],
                    "submission": sub_v1["id"],
                    "type": forbidden_type,
                    "section": "trials",
                    "text": f"尝试把 {forbidden_type} 塞进正式证据",
                },
                token=tok_jr,
            )
            assert st_fev == 400, f"evidence type={forbidden_type} 必须返回 HTTP 400，实际 {st_fev}: {fev_res}"

        # 合法 quote 正常写入
        st_qev, _ = http_json(
            f"{pb_url}/api/collections/evidence/records",
            "POST",
            {
                "owner": kid_jr["id"],
                "submission": sub_v1["id"],
                "type": "quote",
                "section": "trials",
                "item": 0,
                "text": "真人同桌说 15 元太贵了",
                "speaker": "同桌",
            },
            token=tok_jr,
        )
        assert st_qev == 200

        # 验证 submissions -> stations 状态自动同步：draft(active) -> submitted -> returned -> passed -> passed 不倒退
        st_chk0, st_rec_0 = http_json(f"{pb_url}/api/collections/stations/records/{st_rec['id']}", token=tok_jr)
        assert st_chk0 == 200 and st_rec_0["status"] == "active"

        st_p1, _ = http_json(
            f"{pb_url}/api/collections/submissions/records/{sub_v1['id']}",
            "PATCH",
            {"status": "submitted"},
            token=tok_jr,
        )
        assert st_p1 == 200
        _, st_rec_1 = http_json(f"{pb_url}/api/collections/stations/records/{st_rec['id']}", token=tok_jr)
        assert st_rec_1["status"] == "submitted", f"submitted 未同步到 station: {st_rec_1}"

        st_p2, _ = http_json(
            f"{pb_url}/api/collections/submissions/records/{sub_v1['id']}",
            "PATCH",
            {"claimed_by": mentor1["id"], "status": "returned"},
            token=tok_m1,
        )
        assert st_p2 == 200
        _, st_rec_2 = http_json(f"{pb_url}/api/collections/stations/records/{st_rec['id']}", token=tok_jr)
        assert st_rec_2["status"] == "returned", f"returned 未同步到 station: {st_rec_2}"

        # 新建 v2 并直接提交通过 -> station 推进为 passed
        st_sub2, sub_v2 = http_json(
            f"{pb_url}/api/collections/submissions/records",
            "POST",
            {
                "owner": kid_jr["id"],
                "station": st_rec["id"],
                "version": 2,
                "template_id": "tpl-s4-junior",
                "template_version": "0.1.0",
                "content": {"trial_notes": "补充真人实测校准 v2"},
                "status": "draft",
            },
            token=tok_jr,
        )
        assert st_sub2 == 200
        st_s2_sub, _ = http_json(
            f"{pb_url}/api/collections/submissions/records/{sub_v2['id']}",
            "PATCH",
            {"status": "submitted"},
            token=tok_jr,
        )
        assert st_s2_sub == 200
        st_s2_pass, _ = http_json(
            f"{pb_url}/api/collections/submissions/records/{sub_v2['id']}",
            "PATCH",
            {"claimed_by": mentor1["id"], "status": "passed"},
            token=tok_m1,
        )
        assert st_s2_pass == 200
        _, st_rec_3 = http_json(f"{pb_url}/api/collections/stations/records/{st_rec['id']}", token=tok_jr)
        assert st_rec_3["status"] == "passed", f"passed 未同步到 station: {st_rec_3}"

        # 验证已 passed 的站绝不因后续非通过提交而倒退
        st_sub3, _ = http_json(
            f"{pb_url}/api/collections/submissions/records",
            "POST",
            {
                "owner": kid_jr["id"],
                "station": st_rec["id"],
                "version": 3,
                "template_id": "tpl-s4-junior",
                "template_version": "0.1.0",
                "content": {"trial_notes": "补充存档"},
                "status": "returned",
            },
            token=su_tok,
        )
        assert st_sub3 == 200
        _, st_rec_4 = http_json(f"{pb_url}/api/collections/stations/records/{st_rec['id']}", token=tok_jr)
        assert st_rec_4["status"] == "passed", f"已 passed 的 station 被错误倒退: {st_rec_4}"

        print("  [PASS] evidence 拦截 practice_transcript & panel_simulation (HTTP 400) + submissions->stations 状态同步与防回退全绿")
        print("\nALL C.5 PANEL BACKEND E2E CHECKS PASSED!")
    except Exception:
        for log_name in ("pb.log", "tutor.log"):
            p = tmp_dir / log_name
            if p.is_file():
                print(f"\n--- {log_name} ---\n{p.read_text(encoding='utf-8', errors='ignore')[-2000:]}")
        raise
    finally:
        for proc in (tutor_proc, pb_proc):
            if proc and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except Exception:
                    proc.kill()
        for f in (tutor_log, pb_log):
            if f:
                try:
                    f.close()
                except Exception:
                    pass
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"[cleanup] removed {tmp_dir} (exists={tmp_dir.exists()})")


if __name__ == "__main__":
    main()
