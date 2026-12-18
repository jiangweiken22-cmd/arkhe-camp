#!/usr/bin/env python3
"""源点少年工作台 · D1/D2/D4 一键幂等种子数据脚本。

创建内容：
1. 管理员账号 + 3 名共享队列真人导师账号；
2. 20 个种子孩子账号（含标准测试账号：junior 10岁小雨《书包小提醒》、senior 14岁阿杰《考前错题雷达》），
   覆盖六站进度、多版本作品（①/② 站均含 v1、v2 两版供测版本对比）、真人原话证据、AI 会话、量规预估/真人分、退回记录与举手记录；
3. 精确构造 3 个高卡住分孩子（按 computeStuckScore 公式稳居全队前三并触发红灯 ≥1.2）；
4. 使用真人导师账号审定发布 ② 站全部 24 份已导入内容为 published，并保留 2 条非 published 记录
   （1 条待发布 reviewed + 1 条缺门槛 publish_gate_ok=false 草稿供导师台“内容审定”页测试置灰原因）。
"""

from __future__ import annotations

import argparse
import datetime as dt
import http.client
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_CONN_CACHE: dict[str, http.client.HTTPConnection] = {}

REPO_ROOT = Path(__file__).resolve().parents[1]

# 预期每站用时中位数（分钟），与 contracts/content/examples/track-{junior,senior}.json 对齐
EXPECTED_MEDIAN_MINUTES = {
    "junior": {1: 30, 2: 45, 3: 45, 4: 45, 5: 35, 6: 40},
    "senior": {1: 40, 2: 60, 3: 75, 4: 60, 5: 50, 6: 60},
}

STUCK_TOP3_EMAILS = [
    "stuck1@yuandian.local",
    "stuck2@yuandian.local",
    "stuck3@yuandian.local",
]


def compute_stuck_score(
    elapsed_minutes: float,
    expected_median_minutes: float,
    hint_level_max: int,
    return_count: int,
) -> tuple[float, str]:
    safe_median = max(1.0, float(expected_median_minutes))
    time_ratio = min(max(0.0, float(elapsed_minutes)) / safe_median, 3.0)
    hint_ratio = min(max(0, int(hint_level_max)), 3) / 3.0
    return_ratio = min(max(0, int(return_count)), 2) / 2.0
    score = round(0.5 * time_ratio + 0.3 * hint_ratio + 0.2 * return_ratio, 3)
    level = "red" if score >= 1.2 else ("orange" if score >= 0.8 else "green")
    return score, level


def pb_req(base: str, method: str, path: str, body: Any = None, token: str | None = None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json", "Connection": "keep-alive"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    parsed_url = urllib.parse.urlparse(base)
    host = parsed_url.hostname or "127.0.0.1"
    port = parsed_url.port or (443 if parsed_url.scheme == "https" else 80)
    key = f"{parsed_url.scheme}://{host}:{port}"

    for attempt in range(2):
        conn = _CONN_CACHE.get(key)
        if conn is None:
            cls = http.client.HTTPSConnection if parsed_url.scheme == "https" else http.client.HTTPConnection
            conn = cls(host, port, timeout=15)
            _CONN_CACHE[key] = conn
        try:
            conn.request(method, path, body=data, headers=headers)
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8")
            status = resp.status
            try:
                parsed = json.loads(raw) if raw else None
            except Exception:
                parsed = raw
            return status, parsed
        except Exception:
            try:
                conn.close()
            except Exception:
                pass
            _CONN_CACHE.pop(key, None)
            if attempt == 1:
                raise


def pb_list(base: str, coll: str, token: str, flt: str = "", per_page: int = 200) -> list[dict[str, Any]]:
    q = urllib.parse.urlencode({"perPage": per_page, **({"filter": flt} if flt else {})})
    st, res = pb_req(base, "GET", f"/api/collections/{coll}/records?{q}", token=token)
    if st != 200:
        raise RuntimeError(f"GET {coll} failed: {st} {res}")
    return res.get("items", [])


def pb_list_all(base: str, coll: str, token: str, flt: str = "", per_page: int = 200) -> list[dict[str, Any]]:
    """分页拉取全量 PocketBase 集合记录，避免内容资产扩充到 250+ 后被单页上限截断。"""
    all_items: list[dict[str, Any]] = []
    page = 1
    while True:
        params: dict[str, Any] = {"page": page, "perPage": per_page}
        if flt:
            params["filter"] = flt
        q = urllib.parse.urlencode(params)
        st, res = pb_req(base, "GET", f"/api/collections/{coll}/records?{q}", token=token)
        if st != 200:
            raise RuntimeError(f"GET {coll} (page {page}) failed: {st} {res}")
        items = res.get("items", [])
        all_items.extend(items)
        total_pages = int(res.get("totalPages") or 1)
        if page >= total_pages or not items:
            break
        page += 1
    return all_items


def upsert_record(
    base: str,
    coll: str,
    token: str,
    flt: str,
    payload: dict[str, Any],
    update_existing: bool = False,
) -> dict[str, Any]:
    items = pb_list(base, coll, token, flt=flt, per_page=5)
    if items:
        rec = items[0]
        if update_existing:
            st, updated = pb_req(base, "PATCH", f"/api/collections/{coll}/records/{rec['id']}", payload, token=token)
            if st != 200:
                raise RuntimeError(f"PATCH {coll}/{rec['id']} failed: {st} {updated}")
            return updated
        return rec
    st, created = pb_req(base, "POST", f"/api/collections/{coll}/records", payload, token=token)
    if st != 200:
        raise RuntimeError(f"POST {coll} failed: {st} {created}")
    return created


def upsert_user(
    base: str,
    su_token: str,
    email: str,
    password: str,
    name: str,
    role: str,
    track: str | None = None,
    birth_year: int | None = None,
    need_token: bool = False,
) -> tuple[dict[str, Any], str]:
    existing = pb_list(base, "users", su_token, flt=f'email = "{email}"', per_page=1)
    if existing:
        user = existing[0]
    else:
        body: dict[str, Any] = {
            "email": email,
            "password": password,
            "passwordConfirm": password,
            "emailVisibility": True,
            "verified": True,
            "name": name,
            "role": role,
        }
        if track:
            body["track"] = track
        if birth_year:
            body["birth_year"] = birth_year
        st, user = pb_req(base, "POST", "/api/collections/users/records", body, token=su_token)
        if st != 200:
            raise RuntimeError(f"create user {email} failed: {st} {user}")

    if not need_token:
        return user, ""

    st, auth = pb_req(
        base,
        "POST",
        "/api/collections/users/auth-with-password",
        {"identity": email, "password": password},
    )
    if st != 200:
        raise RuntimeError(f"auth user {email} failed: {st} {auth}")
    return user, auth["token"]


def iso_minutes_ago(minutes: int) -> str:
    t = dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=minutes)
    return t.strftime("%Y-%m-%d %H:%M:%S.000Z")


def build_kid_roster() -> list[dict[str, Any]]:
    """20 名种子孩子定义：前 2 名为标准测试账号，后 3 名为高卡住分红灯孩子，其余 15 名覆盖全站梯度。"""
    return [
        # 1. 标准 junior 账号（10 岁小雨《书包小提醒》）
        {
            "email": "xiaoyu@yuandian.local",
            "name": "小雨",
            "track": "junior",
            "birth_year": 2016,
            "project_title": "书包小提醒",
            "problem": "同学们经常忘带作业和学习用品。",
            "current_station": 2,
            "elapsed_min": 25,
            "hint_level_max": 1,
            "return_count": 0,
            "s2_status": "active",
            "hand_raise": False,
        },
        # 2. 标准 senior 账号（14 岁阿杰《考前错题雷达》）
        {
            "email": "ajie@yuandian.local",
            "name": "阿杰",
            "track": "senior",
            "birth_year": 2012,
            "project_title": "考前错题雷达",
            "problem": "初中生整理错题很花时间，整理完也很少回头看。",
            "current_station": 2,
            "elapsed_min": 35,
            "hint_level_max": 1,
            "return_count": 0,
            "s2_status": "submitted",
            "hand_raise": False,
        },
        # 3-5. 精确构造 3 个高卡住分孩子（严格排名前三，均为红灯 ≥1.80）
        {
            "email": "stuck1@yuandian.local",
            "name": "小宇",
            "track": "junior",
            "birth_year": 2015,
            "project_title": "午休安静小铃铛",
            "problem": "午休时教室太吵，想睡觉的同学睡不着。",
            "current_station": 2,
            "elapsed_min": 190,  # 190/45 -> cap 3.0 * 0.5 = 1.50 + 0.30 + 0.20 = 2.000
            "hint_level_max": 3,
            "return_count": 2,
            "s2_status": "returned",
            "hand_raise": True,
            "hand_raise_reason": "red_light",
            "hand_raise_note": "问了两个人，他们都说挺好的，听不到真话，被退回两次了。",
        },
        {
            "email": "stuck2@yuandian.local",
            "name": "乐乐",
            "track": "senior",
            "birth_year": 2012,
            "project_title": "社团招新匹配器",
            "problem": "初一新生不知道怎么选社团，选完后经常中途退出。",
            "current_station": 2,
            "elapsed_min": 220,  # 220/60 -> cap 3.0 * 0.5 = 1.50 + 0.30 + 0.10 = 1.900
            "hint_level_max": 3,
            "return_count": 1,
            "s2_status": "returned",
            "hand_raise": True,
            "hand_raise_reason": "kid_raised",
            "hand_raise_note": "5份访谈做完了但提炼不出洞察，老师能帮我看下原话吗？",
        },
        {
            "email": "stuck3@yuandian.local",
            "name": "思琪",
            "track": "senior",
            "birth_year": 2011,
            "project_title": "食堂排队避峰牌",
            "problem": "中午放学食堂排队超过二十分钟，来不及午休。",
            "current_station": 2,
            "elapsed_min": 210,  # 210/60 -> cap 3.0 * 0.5 = 1.50 + 0.20 + 0.10 = 1.800
            "hint_level_max": 2,
            "return_count": 1,
            "s2_status": "active",
            "hand_raise": True,
            "hand_raise_reason": "red_light",
            "hand_raise_note": "不太敢开口问陌生高年级同学，目前只问了同班同学。",
        },
        # 6-20. 其余 15 个孩子（绿灯或少量橙灯，卡住分均 <= 0.90，绝不超越前三）
        {"email": "kid06@yuandian.local", "name": "朵朵", "track": "junior", "birth_year": 2016, "project_title": "雨伞不丢贴", "problem": "下雨天教室门口雨伞总是拿错。", "current_station": 2, "elapsed_min": 55, "hint_level_max": 1, "return_count": 1, "s2_status": "active", "hand_raise": False},
        {"email": "kid07@yuandian.local", "name": "浩然", "track": "senior", "birth_year": 2012, "project_title": "单词碎片抽认卡", "problem": "走读生坐公交想背单词但记不住。", "current_station": 3, "elapsed_min": 40, "hint_level_max": 1, "return_count": 0, "s2_status": "passed", "hand_raise": False},
        {"email": "kid08@yuandian.local", "name": "糖糖", "track": "junior", "birth_year": 2017, "project_title": "跳绳计数小帮手", "problem": "自己练跳绳老是数错个数。", "current_station": 1, "elapsed_min": 15, "hint_level_max": 0, "return_count": 0, "s2_status": "active", "hand_raise": False},
        {"email": "kid09@yuandian.local", "name": "子轩", "track": "senior", "birth_year": 2011, "project_title": "旧书漂流站", "problem": "毕业班课外书堆在家里没人看。", "current_station": 4, "elapsed_min": 35, "hint_level_max": 1, "return_count": 0, "s2_status": "passed", "hand_raise": False},
        {"email": "kid10@yuandian.local", "name": "一一", "track": "junior", "birth_year": 2015, "project_title": "宠物喂食打卡板", "problem": "家里人经常重复给小狗喂饭。", "current_station": 2, "elapsed_min": 30, "hint_level_max": 1, "return_count": 0, "s2_status": "submitted", "hand_raise": False},
        {"email": "kid11@yuandian.local", "name": "明哲", "track": "senior", "birth_year": 2012, "project_title": "体育中考配速带", "problem": "跑1000米前面冲太快后面跑不动。", "current_station": 5, "elapsed_min": 30, "hint_level_max": 0, "return_count": 0, "s2_status": "passed", "hand_raise": False},
        {"email": "kid12@yuandian.local", "name": "米粒", "track": "junior", "birth_year": 2016, "project_title": "水杯喝水小闹钟", "problem": "在学校一整天都忘记喝水。", "current_station": 2, "elapsed_min": 42, "hint_level_max": 1, "return_count": 0, "s2_status": "active", "hand_raise": False},
        {"email": "kid13@yuandian.local", "name": "泽楷", "track": "senior", "birth_year": 2011, "project_title": "小组作业分工板", "problem": "小组展示总是一个人干所有活。", "current_station": 3, "elapsed_min": 45, "hint_level_max": 1, "return_count": 0, "s2_status": "passed", "hand_raise": False},
        {"email": "kid14@yuandian.local", "name": "安安", "track": "junior", "birth_year": 2015, "project_title": "练琴专注沙漏", "problem": "每天练钢琴总是分心磨蹭。", "current_station": 3, "elapsed_min": 20, "hint_level_max": 0, "return_count": 0, "s2_status": "passed", "hand_raise": False},
        {"email": "kid15@yuandian.local", "name": "晨曦", "track": "senior", "birth_year": 2012, "project_title": "自习室空位地图", "problem": "周末去图书馆转三圈找不到座位。", "current_station": 6, "elapsed_min": 25, "hint_level_max": 0, "return_count": 0, "s2_status": "passed", "hand_raise": False},
        {"email": "kid16@yuandian.local", "name": "果果", "track": "junior", "birth_year": 2016, "project_title": "值日生提醒轮盘", "problem": "放学总有值日生忘了擦黑板。", "current_station": 2, "elapsed_min": 28, "hint_level_max": 1, "return_count": 0, "s2_status": "active", "hand_raise": False},
        {"email": "kid17@yuandian.local", "name": "嘉豪", "track": "senior", "birth_year": 2011, "project_title": "物理实验器材清单", "problem": "做力学实验常少拿零件耽误一节课。", "current_station": 2, "elapsed_min": 50, "hint_level_max": 1, "return_count": 0, "s2_status": "submitted", "hand_raise": False},
        {"email": "kid18@yuandian.local", "name": "可可", "track": "junior", "birth_year": 2015, "project_title": "走廊防撞小镜子", "problem": "楼梯拐角跑太快容易撞到人。", "current_station": 4, "elapsed_min": 22, "hint_level_max": 0, "return_count": 0, "s2_status": "passed", "hand_raise": False},
        {"email": "kid19@yuandian.local", "name": "博远", "track": "senior", "birth_year": 2012, "project_title": "笔记重点检索夹", "problem": "期末找老师划的重点翻半天笔记。", "current_station": 2, "elapsed_min": 32, "hint_level_max": 0, "return_count": 0, "s2_status": "active", "hand_raise": False},
        {"email": "kid20@yuandian.local", "name": "念念", "track": "junior", "birth_year": 2016, "project_title": "阳台浇花小提醒", "problem": "爷爷老是忘记阳台哪盆花今天浇过。", "current_station": 1, "elapsed_min": 18, "hint_level_max": 0, "return_count": 0, "s2_status": "active", "hand_raise": False},
    ]


def seed_all(pb_url: str, admin_email: str, admin_password: str) -> dict[str, Any]:
    st, auth = pb_req(
        pb_url,
        "POST",
        "/api/collections/_superusers/auth-with-password",
        {"identity": admin_email, "password": admin_password},
    )
    if st != 200:
        raise RuntimeError(f"Superuser auth failed: {st} {auth}")
    su_token = auth["token"]

    # 1. 创建管理员与 3 名真人导师（共享队列）
    admin_user, _ = upsert_user(pb_url, su_token, "admin@yuandian.local", "AdminPass123!", "系统管理员", "admin")
    mentors = [
        upsert_user(pb_url, su_token, "mentor1@yuandian.local", "MentorPass123!", "林老师", "mentor", need_token=True),
        upsert_user(pb_url, su_token, "mentor2@yuandian.local", "MentorPass123!", "陈老师", "mentor"),
        upsert_user(pb_url, su_token, "mentor3@yuandian.local", "MentorPass123!", "周老师", "mentor"),
    ]
    mentor1, mentor1_tok = mentors[0]
    mentor2, _ = mentors[1]

    # 2. 审定发布全部已导入且通过发布门槛的 content_items（含 D11 新增 reviewed 知识卡/讲堂/靶场；
    #    严格保留 2 条种子卡 + 2 篇 reviewed 讲堂 + 2 个 reviewed 靶场供导师台“内容审定”测试）
    all_content = pb_list_all(pb_url, "content_items", su_token, per_page=200)
    published_count = 0
    keep_unpublished = {
        "card-s2-review-pending",
        "card-s2-draft-missing-gate",
        "lec-ai-role-split",
        "range-ai-vague-prompt",
        "lec-ai-consumer-sandbox",
        "range-ai-fake-market-praise",
    }
    for item in all_content:
        cid = item["content_id"]
        if cid in keep_unpublished:
            continue
        if item["status"] != "published" and item.get("publish_gate_ok"):
            st, res = pb_req(
                pb_url,
                "PATCH",
                f"/api/collections/content_items/records/{item['id']}",
                {"status": "published", "review_note": "全站内容符合实践与检验标准，准予发布"},
                token=mentor1_tok,
            )
            if st != 200:
                raise RuntimeError(f"导师发布 {cid} 失败: {st} {res}")
            published_count += 1
        elif item["status"] == "published":
            published_count += 1

    # 2.1 保留 1 条待审定 reviewed 卡（publish_gate_ok=true，导师可直接点击发布）
    upsert_record(
        pb_url,
        "content_items",
        su_token,
        'content_id = "card-s2-review-pending"',
        {
            "content_id": "card-s2-review-pending",
            "content_type": "card",
            "version": "0.1.0",
            "status": "reviewed",
            "locale": "zh-CN",
            "title": "复盘前先标出意外原话",
            "summary": "用荧光笔圈出推翻你猜测的那句原话，避免被自己的预设带偏。",
            "stations": ["2"],
            "tracks": ["junior", "senior"],
            "domain": "market",
            "strand": "main",
            "difficulty": "intro",
            "payload": {
                "id": "card-s2-review-pending",
                "type": "card",
                "version": "0.1.0",
                "status": "reviewed",
                "locale": "zh-CN",
                "updated_at": "2026-12-13",
                "authors": ["deepseek-flash", "opus5.5"],
                "title": "复盘前先标出意外原话",
                "summary": "用荧光笔圈出推翻你猜测的那句原话，避免被自己的预设带偏。",
                "domain": "market",
                "strand": "main",
                "stations": [2],
                "tracks": ["junior", "senior"],
                "difficulty": "intro",
                "read_minutes": 1,
                "body_md": "听完访谈后，人很容易只记住符合自己想法的话。\n\n整理前先圈出让你意外的原话，真正的洞察往往就藏在那里。",
                "key_points": ["先找意外原话，再总结规律"],
                "do_it": {
                    "text": "在你的访谈原话里标出最让你意外的 2 句话。",
                    "produces": "标出意外点的原话清单",
                    "target_section_id": "interviews",
                    "tool": None,
                    "minutes": 5,
                },
                "check_it": {
                    "method": "real_person",
                    "text": "把标出的两句话念给一位同学听，问他是否觉得意外。",
                    "pass_signal": "对方能说出这两句话和你原来猜测的不同之处。",
                },
            },
            "authors": ["deepseek-flash", "opus5.5"],
            "review_note": "结构已审，等待真人导师在内容审定页发布",
            "publish_gate_ok": True,
        },
        update_existing=False,
    )

    # 2.2 保留 1 条缺门槛草稿（publish_gate_ok=false，导师台置灰并拦截发布）
    upsert_record(
        pb_url,
        "content_items",
        su_token,
        'content_id = "card-s2-draft-missing-gate"',
        {
            "content_id": "card-s2-draft-missing-gate",
            "content_type": "card",
            "version": "0.1.0",
            "status": "draft",
            "locale": "zh-CN",
            "title": "未完善草稿：什么是同理心地图",
            "summary": "仅含概念说明，尚未补齐“做一做”与“验一验”，禁止发布。",
            "stations": ["2"],
            "tracks": ["senior"],
            "domain": "market",
            "strand": "main",
            "difficulty": "intro",
            "payload": {
                "id": "card-s2-draft-missing-gate",
                "type": "card",
                "version": "0.1.0",
                "status": "draft",
                "locale": "zh-CN",
                "title": "未完善草稿：什么是同理心地图",
                "summary": "仅含概念说明，尚未补齐“做一做”与“验一验”，禁止发布。",
                "body_md": "同理心地图包含听到、看到、想到、做到四个象限。",
            },
            "authors": ["deepseek-flash"],
            "review_note": "未通过发布门槛：缺少 do_it（做一做）和 check_it（验一验）",
            "publish_gate_ok": False,
        },
        update_existing=False,
    )

    # 3. 种子 20 个孩子、项目、站进度、双版本作品、证据、AI 会话、批注与举手
    roster = build_kid_roster()
    stuck_summary = []

    for idx, spec in enumerate(roster, start=1):
        kid, _ = upsert_user(
            pb_url,
            su_token,
            spec["email"],
            "KidPass123!",
            spec["name"],
            "kid",
            track=spec["track"],
            birth_year=spec["birth_year"],
        )
        kid_id = kid["id"]
        track = spec["track"]
        cur_st = spec["current_station"]

        proj = upsert_record(
            pb_url,
            "projects",
            su_token,
            f'owner = "{kid_id}" && title = "{spec["project_title"]}"',
            {
                "owner": kid_id,
                "title": spec["project_title"],
                "current_station": cur_st,
                "status": "active",
            },
        )
        proj_id = proj["id"]

        # 为 1..max(2, cur_st) 建站进度，其中当前站使用精确 elapsed_min / hint_level_max / return_count
        station_records: dict[int, dict[str, Any]] = {}
        for st_num in range(1, max(2, cur_st) + 1):
            if st_num > cur_st and st_num > 2:
                continue
            if st_num < cur_st:
                st_status = "passed"
                elapsed = 20
                hlm = 0
                rc = 0
            elif st_num == cur_st:
                st_status = spec["s2_status"] if st_num == 2 else "active"
                elapsed = spec["elapsed_min"]
                hlm = spec["hint_level_max"]
                rc = spec["return_count"]
            else:
                # cur_st == 1 时不提前建第 2 站
                continue

            st_rec = upsert_record(
                pb_url,
                "stations",
                su_token,
                f'project = "{proj_id}" && station = {st_num}',
                {
                    "project": proj_id,
                    "station": st_num,
                    "status": st_status,
                    "started_at": iso_minutes_ago(elapsed),
                    "return_count": rc,
                    "hint_level_max": hlm,
                },
                update_existing=True,
            )
            station_records[st_num] = st_rec

        median = EXPECTED_MEDIAN_MINUTES[track][cur_st]
        s_score, s_level = compute_stuck_score(
            spec["elapsed_min"], median, spec["hint_level_max"], spec["return_count"]
        )
        stuck_summary.append(
            {
                "email": spec["email"],
                "name": spec["name"],
                "track": track,
                "station": cur_st,
                "score": s_score,
                "level": s_level,
            }
        )

        # ① 站双版本作品（v1 退回 / v2 通过，供测版本对比）
        s1_rec = station_records[1]
        s1_v1 = upsert_record(
            pb_url,
            "submissions",
            su_token,
            f'station = "{s1_rec["id"]}" && version = 1',
            {
                "owner": kid_id,
                "station": s1_rec["id"],
                "version": 1,
                "template_id": f"tpl-s1-{track}",
                "template_version": "0.1.0",
                "content": {
                    "problem": f"{spec['problem']}（初稿，范围还比较大）",
                    "candidates": [spec["problem"], "作业太多写不完", "课间排队长"],
                },
                "status": "returned",
                "submitted_at": iso_minutes_ago(300),
            },
        )
        s1_v2 = upsert_record(
            pb_url,
            "submissions",
            su_token,
            f'station = "{s1_rec["id"]}" && version = 2',
            {
                "owner": kid_id,
                "station": s1_rec["id"],
                "version": 2,
                "template_id": f"tpl-s1-{track}",
                "template_version": "0.1.0",
                "content": {
                    "problem": spec["problem"],
                    "why_now": "每周至少发生 2-3 次，身边同学真实受困扰。",
                    "selected_trouble": spec["problem"],
                },
                "status": "passed" if cur_st >= 2 else "draft",
                "submitted_at": iso_minutes_ago(240),
            },
        )
        # ① 站退回批注
        upsert_record(
            pb_url,
            "feedback",
            su_token,
            f'submission = "{s1_v1["id"]}" && author = "{mentor1["id"]}"',
            {
                "submission": s1_v1["id"],
                "author": mentor1["id"],
                "kind": "comment",
                "body": "问题聚焦得不错，v2 再说清多久发生一次、谁最受影响就更清楚啦！",
                "decision": "returned",
            },
        )

        # ② 站双版本作品（v1 + v2）+ 真人原话证据 + AI 会话 + 批注/评分
        if 2 in station_records:
            s2_rec = station_records[2]
            if track == "junior":
                v1_content = {
                    "my_trouble": spec["problem"],
                    "questions": ["你会忘带东西吗？", "你觉得这个问题烦不烦？", "如果有提醒手环你会用吗？"],
                    "interviews": [
                        {
                            "who": "同桌",
                            "when": "周一课间",
                            "quotes": ["好呀，不错。", "偶尔会忘吧。", "如果有手环挺好的。"],
                        }
                    ],
                    "surprise": "",
                }
                v2_content = {
                    "my_trouble": spec["problem"],
                    "questions": ["上周你忘带东西是什么时候？", "那天后来怎么办的？", "你之前试过什么办法？"],
                    "interviews": [
                        {
                            "who": "同桌",
                            "when": "周二课间",
                            "quotes": [
                                "上周三我忘带数学作业，被老师罚抄了一遍。",
                                "我妈每天晚上都会问我收好没有。",
                                "我在书包贴过便利贴，三天就掉了。",
                            ],
                        },
                        {
                            "who": "隔壁班表哥",
                            "when": "周三放学",
                            "quotes": [
                                "上个月我忘带美术本两次。",
                                "那天只能向同学借了一张白纸。",
                                "主要是早上起晚了抓起书包就跑。",
                            ],
                        },
                        {
                            "who": "同班女生",
                            "when": "周四午休",
                            "quotes": [
                                "我上周五忘带跳绳，体育课被扣分了。",
                                "我会在前一天晚上把东西放门口。",
                                "只有换教室上课的时候最容易漏。",
                            ],
                        },
                    ],
                    "surprise": "我原来以为大家是不记得收书包，其实很多人是早上起晚抓起书包就跑，或者便利贴掉了。",
                }
            else:
                v1_content = {
                    "problem": spec["problem"],
                    "assumptions": ["我以为大家是懒得整理"],
                    "question_guide": ["你觉得整理错题有用吗？", "如果有自动错题 App 你会用吗？", "你愿意付费吗？"],
                    "interviews": [
                        {
                            "label": "U1",
                            "profile": "初二同学",
                            "relation": "同学或朋友",
                            "method": "当面",
                            "date": "12-10",
                            "quotes": ["错题本挺有用的。", "有 App 应该会用吧。", "抄题有点慢。"],
                            "facts": ["平时拍错题"],
                        }
                    ],
                    "persona_who": "初中生",
                    "persona_behavior": "不爱整理错题",
                    "persona_pain": "需要好用的工具",
                    "persona_sources": [],
                    "insights": [],
                }
                v2_content = {
                    "problem": spec["problem"],
                    "assumptions": ["我以为大家是懒得整理", "我以为整理完就会复习"],
                    "question_guide": [
                        "这学期你是怎么处理错题的？",
                        "上一次整理错题是什么时候？花了多久？",
                        "整理完之后你什么时候再看过？",
                        "考前你是怎么复习错题的？",
                        "你现在用什么土办法挑要看的题？",
                    ],
                    "interviews": [
                        {
                            "label": "U1",
                            "profile": "初二住校生",
                            "relation": "同学或朋友",
                            "method": "当面",
                            "date": "12-10",
                            "quotes": ["开学抄了两周就停了。", "现在拍照存相册三百多张。", "考前根本找不到要看哪张。"],
                            "facts": ["相册存 300+ 错题，从未回看"],
                        },
                        {
                            "label": "U2",
                            "profile": "初二走读生",
                            "relation": "同学或朋友",
                            "method": "当面",
                            "date": "12-10",
                            "quotes": ["老师要交错题本，我考前一晚补抄一小时。", "补完也不看。", "抄完手都酸了。"],
                            "facts": ["考前一晚集中补抄 1 小时"],
                        },
                        {
                            "label": "U3",
                            "profile": "初三学生",
                            "relation": "认识但不熟",
                            "method": "电话或语音",
                            "date": "12-11",
                            "quotes": ["我下过错题 App，拍完不提醒我就卸了。", "现在直接把错的卷子折角。", "考前只翻折角的题。"],
                            "facts": ["两周后卸载错题 App，改用卷子折角"],
                        },
                        {
                            "label": "U4",
                            "profile": "初一学生",
                            "relation": "家人",
                            "method": "当面",
                            "date": "12-11",
                            "quotes": ["我妈帮我打印了五十页错题。", "太厚了我根本没翻。", "不知道先看哪道。"],
                            "facts": ["家长打印 50 页错题未使用"],
                        },
                        {
                            "label": "U5",
                            "profile": "初二学生",
                            "relation": "陌生人",
                            "method": "线上文字",
                            "date": "12-12",
                            "quotes": ["考前不知道复习哪些题最头疼。", "我会问学霸哪些题必考。", "相册太乱翻不动。"],
                            "facts": ["考前靠问同学决定复习范围"],
                        },
                    ],
                    "persona_who": "初二走读/住校生，作业多、手机使用受限",
                    "persona_behavior": "靠拍照或考前突击抄写收集错题，几乎不回看",
                    "persona_pain": "考前时间紧张，面对海量错题不知道先复习哪几道",
                    "persona_sources": ["行为：U1、U2、U3、U4", "痛点：U1、U4、U5"],
                    "insights": [
                        "5 人里 4 人的核心卡点不是“不收集”，而是考前不知道先看哪道题（U1、U2、U4、U5），推翻了“懒得整理”的猜测；原型应聚焦考前挑题排序。"
                    ],
                    "assumption_check": "“懒得整理”被推翻；大家其实拍了照或抄了题，但没有低成本的考前挑题机制。",
                }

            sub2_v1 = upsert_record(
                pb_url,
                "submissions",
                su_token,
                f'station = "{s2_rec["id"]}" && version = 1',
                {
                    "owner": kid_id,
                    "station": s2_rec["id"],
                    "version": 1,
                    "template_id": f"tpl-s2-{track}",
                    "template_version": "0.1.0",
                    "content": v1_content,
                    "status": "returned",
                    "submitted_at": iso_minutes_ago(160),
                },
            )
            v2_sub_status = "passed" if spec["s2_status"] == "passed" else ("submitted" if spec["s2_status"] == "submitted" else "draft")
            sub2_v2 = upsert_record(
                pb_url,
                "submissions",
                su_token,
                f'station = "{s2_rec["id"]}" && version = 2',
                {
                    "owner": kid_id,
                    "station": s2_rec["id"],
                    "version": 2,
                    "template_id": f"tpl-s2-{track}",
                    "template_version": "0.1.0",
                    "content": v2_content,
                    "status": v2_sub_status,
                    "submitted_at": iso_minutes_ago(25) if v2_sub_status in ("submitted", "passed") else "",
                },
            )

            # 真人证据（至少 3 条 quote/audio）
            interviews = v2_content["interviews"]
            for i_idx, iv in enumerate(interviews[:3]):
                speaker = iv.get("who") or iv.get("label") or f"U{i_idx+1}"
                quote_txt = iv["quotes"][0]
                upsert_record(
                    pb_url,
                    "evidence",
                    su_token,
                    f'submission = "{sub2_v2["id"]}" && section = "interviews" && item = {i_idx}',
                    {
                        "owner": kid_id,
                        "submission": sub2_v2["id"],
                        "type": "quote",
                        "section": "interviews",
                        "item": i_idx,
                        "text": quote_txt,
                        "speaker": speaker,
                    },
                )

            # ② 站退回反馈
            upsert_record(
                pb_url,
                "feedback",
                su_token,
                f'submission = "{sub2_v1["id"]}" && author = "{mentor2["id"]}"',
                {
                    "submission": sub2_v1["id"],
                    "author": mentor2["id"],
                    "kind": "annotation",
                    "anchor": {"section": "questions" if track == "junior" else "question_guide"},
                    "body": "v1 里的提问大多在问“会不会/好不好”，容易听到客气话；v2 试着改成问“上一次发生时的真实经过”！",
                    "decision": "returned",
                },
            )

            # AI 讲解会话（供导师接手页 2 秒内加载完整对话）
            explain_sess = upsert_record(
                pb_url,
                "tutor_sessions",
                su_token,
                f'project = "{proj_id}" && station = 2 && mode = "explain"',
                {
                    "owner": kid_id,
                    "project": proj_id,
                    "station": 2,
                    "mode": "explain",
                    "prompt_id": "prompt-explain",
                    "prompt_version": "0.1.0",
                    "model": "deepseek-chat",
                    "messages": [
                        {
                            "speaker": "kid",
                            "text": "我的访谈问题写好了，都是问他们喜不喜欢我的点子，这样可以吗？",
                            "at": iso_minutes_ago(40),
                        },
                        {
                            "speaker": "tutor",
                            "text": "先夸夸你已经动笔列了问题！看看你的问题：它们是在问以前发生过的事，还是在问看法或将来呢？",
                            "at": iso_minutes_ago(39),
                            "meta": {
                                "stuck_point_id": "s2-bad-questions",
                                "hint_level": 1,
                                "card_ids": [],
                                "route_to_arkhe": False,
                                "ghostwrite_refused": False,
                            },
                        },
                        {
                            "speaker": "kid",
                            "text": "好像都在问看法，那为什么不能问喜不喜欢呀？",
                            "at": iso_minutes_ago(35),
                        },
                        {
                            "speaker": "tutor",
                            "text": "因为大家不想让你难过，问看法大多会听到客气话；问过去真实发生过的事才能听到真话 [[card:card-s2-mom-test]]。快去做一做：把“你觉得/你会不会”改成问对方上一次的经历，再问 1 个真人验一验！",
                            "at": iso_minutes_ago(34),
                            "meta": {
                                "stuck_point_id": "s2-bad-questions",
                                "hint_level": min(3, max(1, spec["hint_level_max"])),
                                "card_ids": ["card-s2-mom-test"],
                                "route_to_arkhe": False,
                                "ghostwrite_refused": False,
                            },
                        },
                    ],
                    "state": {"stuck_point_id": "s2-bad-questions"},
                    "hint_level_used": spec["hint_level_max"],
                    "ended": False,
                },
            )

            # 为部分已完成作品写 ai_estimate & mentor 评分（供校准指标演示，保留小雨/阿杰 v2 尚未预演以便 E2E 实测 preview！）
            if idx >= 6 and v2_sub_status == "passed":
                dims = (
                    [
                        {"id": "right_people", "quality": 3, "evidence": 2, "reason": "3位受访者均遇到该烦恼", "missing": []},
                        {"id": "real_quotes", "quality": 2, "evidence": 2, "reason": "有具体时间与经历原话", "missing": []},
                        {"id": "my_finding", "quality": 2, "evidence": 2, "reason": "发现有原话支撑", "missing": []},
                    ]
                    if track == "junior"
                    else [
                        {"id": "sample", "quality": 3, "evidence": 2, "reason": "5位目标用户含陌生人", "missing": []},
                        {"id": "questioning", "quality": 2, "evidence": 2, "reason": "以过去经历为主", "missing": []},
                        {"id": "facts", "quality": 3, "evidence": 2, "reason": "行为事实完整", "missing": []},
                        {"id": "persona", "quality": 2, "evidence": 2, "reason": "画像标了依据", "missing": []},
                        {"id": "insight", "quality": 3, "evidence": 2, "reason": "意外发现推翻假设", "missing": []},
                    ]
                )
                upsert_record(
                    pb_url,
                    "rubric_scores",
                    su_token,
                    f'submission = "{sub2_v2["id"]}" && scorer_type = "ai_estimate"',
                    {
                        "submission": sub2_v2["id"],
                        "scorer_type": "ai_estimate",
                        "rubric_id": f"rubric-s2-{track}",
                        "rubric_version": "0.1.0",
                        "dimensions": dims,
                        "total": 86,
                        "missing_evidence_list": [],
                        "prompt_version": "0.1.0",
                    },
                )
                upsert_record(
                    pb_url,
                    "rubric_scores",
                    su_token,
                    f'submission = "{sub2_v2["id"]}" && scorer_type = "mentor"',
                    {
                        "submission": sub2_v2["id"],
                        "scorer_type": "mentor",
                        "scorer": mentor1["id"],
                        "rubric_id": f"rubric-s2-{track}",
                        "rubric_version": "0.1.0",
                        "dimensions": dims,
                        "total": 84,
                        "missing_evidence_list": [],
                    },
                )

            # 能力雷达 card_usages
            upsert_record(
                pb_url,
                "card_usages",
                su_token,
                f'project = "{proj_id}" && station = 2 && card_id = "card-s2-mom-test"',
                {
                    "owner": kid_id,
                    "project": proj_id,
                    "station": 2,
                    "card_id": "card-s2-mom-test",
                    "domain": "market",
                    "submission": sub2_v2["id"],
                    "verified_by_kid": True,
                    "verified_at": iso_minutes_ago(20),
                },
            )

            # 举手记录（3 个高卡住分孩子自动挂 open 举手单 + 导师消息）
            if spec.get("hand_raise"):
                hr = upsert_record(
                    pb_url,
                    "hand_raises",
                    su_token,
                    f'project = "{proj_id}" && station = 2 && status = "open"',
                    {
                        "owner": kid_id,
                        "project": proj_id,
                        "station": 2,
                        "reason": spec.get("hand_raise_reason", "red_light"),
                        "note": spec.get("hand_raise_note", "需要导师协助"),
                        "status": "open",
                        "tutor_session": explain_sess["id"],
                    },
                )
                upsert_record(
                    pb_url,
                    "mentor_messages",
                    su_token,
                    f'project = "{proj_id}" && hand_raise = "{hr["id"]}"',
                    {
                        "owner": kid_id,
                        "project": proj_id,
                        "sender": kid_id,
                        "hand_raise": hr["id"],
                        "body": spec.get("hand_raise_note", "老师我卡住了，能帮我看看吗？"),
                    },
                )

    # 4. 写入 D6 种子数据（幂等）：受访者回执、真人分身、锁定预测与造物台版本（严格不含 C.5）
    d6_seeded = seed_d6_records(pb_url, su_token)

    # 5. 写入 D12 种子数据（幂等）：成人/助教/行业导师/家长角色、多币种班期、学习进度、营前申报与公开作品分享
    d12_seeded = seed_d12_records(pb_url, su_token, mentors)

    stuck_sorted = sorted(stuck_summary, key=lambda x: x["score"], reverse=True)
    return {
        "admin": admin_user["email"],
        "mentors": len(mentors),
        "kids": len(roster),
        "content_published": published_count,
        "top5_stuck": stuck_sorted[:5],
        "d6": d6_seeded,
        "d12": d12_seeded,
    }


def seed_d6_records(pb_url: str, su_token: str) -> dict[str, int]:
    """幂等预置 D6 模块 B/C/D 种子记录供全栈联调与验收（不含 C.5）。"""
    import hashlib

    def sha256(s: str) -> str:
        return hashlib.sha256(s.encode("utf-8")).hexdigest()

    seeded = {"receipts": 0, "twins": 0, "predictions": 0, "builds": 0}
    target_emails = ("xiaoyu@yuandian.local", "ajie@yuandian.local", "kid07@yuandian.local")
    users = {
        u["email"]: u
        for u in pb_list(pb_url, "users", su_token, flt='role = "kid"', per_page=200)
        if u["email"] in target_emails
    }

    # 为 kid07 预置：1 条已确认受访者回执 + 1 个真人分身 + 1 条已锁定且已回填实测的预测 + 1 个造物台原型
    k7 = users.get("kid07@yuandian.local")
    if k7:
        projs = pb_list(pb_url, "projects", su_token, flt=f'owner = "{k7["id"]}"', per_page=5)
        evs = pb_list(pb_url, "evidence", su_token, flt=f'owner = "{k7["id"]}"', per_page=5)
        if projs and evs:
            proj = projs[0]
            ev0 = evs[0]
            exp_iso = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=48)).strftime("%Y-%m-%d %H:%M:%S.000Z")
            upsert_record(
                pb_url,
                "receipts",
                su_token,
                f'evidence = "{ev0["id"]}"',
                {
                    "owner": k7["id"],
                    "evidence": ev0["id"],
                    "token_hash": sha256("seed-d6-receipt-kid07-confirmed"),
                    "expires_at": exp_iso,
                    "status": "confirmed",
                    "suspicious": False,
                    "respondent_quote": "坐公交确实容易忘背单词，卡片够大才看得清。",
                    "want_score": 4,
                    "confirmed_at": iso_minutes_ago(15),
                    "device_hint": "seed-device-k7-01",
                },
            )
            pb_req(
                pb_url,
                "PATCH",
                f"/api/collections/evidence/records/{ev0['id']}",
                {
                    "receipt_status": "confirmed",
                    "receipt_quote": "坐公交确实容易忘背单词，卡片够大才看得清。",
                    "receipt_want_score": 4,
                },
                token=su_token,
            )
            seeded["receipts"] += 1

            twin_k7 = upsert_record(
                pb_url,
                "twins",
                su_token,
                f'project = "{proj["id"]}" && persona_label = "公交走读生小陈"',
                {
                    "owner": k7["id"],
                    "project": proj["id"],
                    "persona_label": "公交走读生小陈",
                    "source_evidence_ids": [ev0["id"]],
                    "quotes": [
                        {"id": "q1", "text": ev0.get("text") or "开学抄了两周就停了。", "source_evidence_id": ev0["id"]},
                        {"id": "q2", "text": "坐公交确实容易忘背单词，卡片够大才看得清。", "source_evidence_id": ev0["id"]},
                    ],
                    "facts": [
                        {"id": "f1", "content": "坐公交容易忘背单词，需要大字卡片。", "quote_ids": ["q2"]},
                    ],
                    "unknowns": ["愿不愿意花钱买会员", "每月零花钱预算"],
                    "to_ask_list": [],
                    "stance": {"current": "indifferent", "used_key_ids": []},
                    "messages": [],
                    "practice_only": True,
                },
            )
            seeded["twins"] += 1

            upsert_record(
                pb_url,
                "predictions",
                su_token,
                f'project = "{proj["id"]}" && twin = "{twin_k7["id"]}" && station = 4',
                {
                    "owner": k7["id"],
                    "project": proj["id"],
                    "twin": twin_k7["id"],
                    "station": 4,
                    "items": [
                        {"id": "p1", "type": "stuck_point", "claim": "会在卡片翻页按钮处停顿超过 5 秒", "confidence": 0.7},
                        {"id": "p2", "type": "want", "claim": "想要程度打分", "predicted_value": 4, "confidence": 0.7},
                        {"id": "p3", "type": "quote_guess", "claim": "会说字号够大方便在车上看", "confidence": 0.5},
                    ],
                    "locked": True,
                    "locked_at": iso_minutes_ago(60),
                    "actual": [
                        {"item_id": "p1", "happened": True},
                        {"item_id": "p2", "actual_score": 4, "verified_by_receipt": True},
                        {"item_id": "p3", "actual_quote": "字体挺清楚，就是单手拿有点滑", "kid_match": True},
                    ],
                    "score": {
                        "accuracy": 96,
                        "mean_brier": 0.09,
                        "brier_accuracy": 91,
                        "want_accuracy": 100,
                        "overconfidence": -0.3,
                        "hit_rate": 1.0,
                        "unverified_want_count": 0,
                    },
                },
            )
            seeded["predictions"] += 1

            upsert_record(
                pb_url,
                "builds",
                su_token,
                f'project = "{proj["id"]}" && zone = "prototype" && version = 1',
                {
                    "owner": k7["id"],
                    "project": proj["id"],
                    "station": 3,
                    "zone": "prototype",
                    "version": 1,
                    "html": "<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;\"><title>单词碎片抽认卡</title></head><body><h1>单词碎片抽认卡</h1></body></html>",
                    "prompt_cards": {"prototype_brief": "大字号单手可点的碎片单词抽认卡"},
                    "practice_only": True,
                },
            )
            seeded["builds"] += 1

    # 为阿杰预置：1 个真人分身 + 1 条已锁定待实测预测 + 1 个造物台拼提示词版本（保留阿杰 v2 证据无回执以便 E2E 实测回执签发与量规封顶！）
    ajie = users.get("ajie@yuandian.local")
    if ajie:
        projs = pb_list(pb_url, "projects", su_token, flt=f'owner = "{ajie["id"]}"', per_page=5)
        evs = pb_list(pb_url, "evidence", su_token, flt=f'owner = "{ajie["id"]}"', per_page=5)
        if projs and evs:
            proj = projs[0]
            twin_ajie = upsert_record(
                pb_url,
                "twins",
                su_token,
                f'project = "{proj["id"]}" && persona_label = "初二住校生U1"',
                {
                    "owner": ajie["id"],
                    "project": proj["id"],
                    "persona_label": "初二住校生U1",
                    "source_evidence_ids": [evs[0]["id"]],
                    "quotes": [
                        {"id": "q1", "text": "开学抄了两周就停了。", "source_evidence_id": evs[0]["id"]},
                        {"id": "q2", "text": "现在拍照存相册三百多张，考前根本找不到要看哪张。", "source_evidence_id": evs[0]["id"]},
                    ],
                    "facts": [
                        {"id": "f1", "content": "开学只抄了两周错题就中断", "quote_ids": ["q1"]},
                        {"id": "f2", "content": "相册存了 300+ 张错题考前翻不动", "quote_ids": ["q2"]},
                    ],
                    "unknowns": ["愿不愿意花钱买会员", "家长给多少零花钱"],
                    "to_ask_list": [],
                    "stance": {"current": "indifferent", "used_key_ids": []},
                    "messages": [],
                    "practice_only": True,
                },
            )
            seeded["twins"] += 1

            upsert_record(
                pb_url,
                "predictions",
                su_token,
                f'project = "{proj["id"]}" && twin = "{twin_ajie["id"]}" && station = 3',
                {
                    "owner": ajie["id"],
                    "project": proj["id"],
                    "twin": twin_ajie["id"],
                    "station": 3,
                    "items": [
                        {"id": "p1", "type": "stuck_point", "claim": "会在上传相册错题一步卡住", "confidence": 0.7},
                        {"id": "p2", "type": "want", "claim": "想要程度打分", "predicted_value": 4, "confidence": 0.5},
                    ],
                    "locked": True,
                    "locked_at": iso_minutes_ago(20),
                },
            )
            seeded["predictions"] += 1

            upsert_record(
                pb_url,
                "builds",
                su_token,
                f'project = "{proj["id"]}" && zone = "prompt_blocks" && version = 1',
                {
                    "owner": ajie["id"],
                    "project": proj["id"],
                    "station": 3,
                    "zone": "prompt_blocks",
                    "version": 1,
                    "prompt_cards": {
                        "prompt_blocks": {
                            "role": "考前错题整理助手",
                            "task": "按知识点给原话里的错题分组，资料里没有的题目回答不知道",
                            "format": "JSON",
                        }
                    },
                    "practice_only": True,
                },
            )
            seeded["builds"] += 1

    return seeded


def seed_d12_records(pb_url: str, su_token: str, mentors: list[dict[str, Any]]) -> dict[str, int]:
    """幂等预置 D12 扩展角色（adult / coach / industry_mentor / parent）、班期 cohorts、learning_progress、admissions 与 portfolio_shares。"""
    import hashlib

    seeded = {"roles": 0, "cohorts": 0, "learning_progress": 0, "admissions": 0, "portfolio_shares": 0}
    mentor_ids = [
        (m[0]["id"] if isinstance(m, tuple) else m["id"])
        for m in mentors
        if (m[0].get("id") if isinstance(m, tuple) else m.get("id"))
    ]

    adult_user, _ = upsert_user(
        pb_url, su_token, "lin@yuandian.local", "AdultPass123!", "林致远（成人工作坊）", "adult", track="adult", birth_year=1992
    )
    upsert_user(pb_url, su_token, "coach1@yuandian.local", "CoachPass123!", "助教小林", "coach")
    upsert_user(pb_url, su_token, "indmentor1@yuandian.local", "MentorPass123!", "行业导师周明", "industry_mentor")
    upsert_user(pb_url, su_token, "parent1@yuandian.local", "ParentPass123!", "小雨家长", "parent")
    seeded["roles"] = 4

    adult_proj = upsert_record(
        pb_url,
        "projects",
        su_token,
        f'owner = "{adult_user["id"]}" && title = "社区私厨每周订餐助手"',
        {
            "owner": adult_user["id"],
            "title": "社区私厨每周订餐助手",
            "current_station": 5,
            "status": "active",
        },
    )

    cohort_specs = [
        {
            "code": "CAMP-2027-CN-W1",
            "title": "2027 春季 12 周双核陪跑营（中文）",
            "program_type": "twelve_week_cohort",
            "audience_mode": "track_b",
            "locale": "zh-CN",
            "timezone": "Asia/Shanghai",
            "currency": "CNY",
            "tuition_amount": 3980,
            "join_code": "ARKHE2027CN",
            "join_code_max_uses": 30,
            "join_code_used_count": 4,
            "schedule_json": {
                "weeks": [f"W{i}" for i in range(1, 13)],
                "events": [f"{i:02d}" for i in range(1, 16)],
            },
            "status": "enrolling",
            "mentors": mentor_ids[:2],
        },
        {
            "code": "CAMP-2027-EN-ADULT",
            "title": "2027 Adult Builder Studio (English / Global)",
            "program_type": "adult_workshop",
            "audience_mode": "adult",
            "locale": "en-US",
            "timezone": "UTC",
            "currency": "USD",
            "tuition_amount": 599,
            "join_code": "ARKHE2027EN",
            "join_code_max_uses": 25,
            "join_code_used_count": 2,
            "schedule_json": {
                "weeks": [f"W{i}" for i in range(1, 13)],
                "events": [f"{i:02d}" for i in range(1, 16)],
            },
            "status": "active",
            "mentors": mentor_ids[:2],
        },
    ]
    seeded_cohorts = []
    for c_spec in cohort_specs:
        c_rec = upsert_record(pb_url, "cohorts", su_token, f'code = "{c_spec["code"]}"', c_spec)
        seeded_cohorts.append(c_rec)
        seeded["cohorts"] += 1

    upsert_record(
        pb_url,
        "learning_progress",
        su_token,
        f'owner = "{adult_user["id"]}" && project = "{adult_proj["id"]}"',
        {
            "owner": adult_user["id"],
            "project": adult_proj["id"],
            "track": "adult",
            "audience_mode": "adult",
            "lab_explorations": ["tokenizer_lab", "attention_lab", "rag_lab"],
            "ranges_cleared": ["range-ai-hallucination", "range-ai-pii-leak-summary"],
            "badges": ["anti_black_box_l1", "privacy_guardian"],
            "growth_level": 4,
            "growth_mirror": {"level": 4, "strengths": ["客户访谈实证", "现金流压力测试"]},
            "ab_transition_check": {"eligible": True, "checked_at": "2026-12-18"},
            "retro_logs": [
                {"date": "2026-12-18", "done": "完成 12 个月三情景现金流表", "stuck": "配送损耗估算", "next_step": "复核 3 位试吃客户复购率"}
            ],
        },
    )
    seeded["learning_progress"] += 1

    upsert_record(
        pb_url,
        "admissions",
        su_token,
        f'applicant = "{adult_user["id"]}" && cohort = "{seeded_cohorts[1]["id"]}"',
        {
            "applicant": adult_user["id"],
            "cohort": seeded_cohorts[1]["id"],
            "applicant_name": "林致远",
            "contact_email": "lin@yuandian.local",
            "audience_mode": "adult",
            "locale": "zh-CN",
            "step1_profile": {"role": "独立产品人", "goal": "6周完成首单验证"},
            "step2_motivation": {"problem": "社区熟客每周订餐接龙容易漏单"},
            "step3_readiness": {"weekly_hours": 8},
            "step4_consent": {"accepted_rules": True},
            "privacy_consent_accepted": True,
            "privacy_consent_at": iso_minutes_ago(60),
            "currency": "USD",
            "status": "approved",
        },
    )
    seeded["admissions"] += 1

    exp_share = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S.000Z")
    share_hash = hashlib.sha256("seed-d12-portfolio-share-lin".encode("utf-8")).hexdigest()
    upsert_record(
        pb_url,
        "portfolio_shares",
        su_token,
        f'token_hash = "{share_hash}"',
        {
            "owner": adult_user["id"],
            "project": adult_proj["id"],
            "token_hash": share_hash,
            "label": "社区私厨每周订餐助手 · 阶段作品集",
            "audience_mode": "adult",
            "locale": "zh-CN",
            "snapshot_json": {"project_title": adult_proj["title"], "current_station": 5},
            "allow_parent_notes": False,
            "expires_at": exp_share,
            "revoked": False,
            "view_count": 0,
        },
    )
    seeded["portfolio_shares"] += 1

    return seeded


def main() -> None:
    parser = argparse.ArgumentParser(description="幂等写入 D1/D2/D4 种子数据到 PocketBase")
    parser.add_argument("--pb-url", default=os.environ.get("PB_URL", "http://127.0.0.1:8090"))
    parser.add_argument("--admin-email", default=os.environ.get("PB_ADMIN_EMAIL", "tutor-svc@yuandian.local"))
    parser.add_argument("--admin-password", default=os.environ.get("PB_ADMIN_PASSWORD", "change-me-local"))
    args = parser.parse_args()

    res = seed_all(args.pb_url, args.admin_email, args.admin_password)
    print(
        f"[seed] OK mentors={res['mentors']} kids={res['kids']} "
        f"published_content={res['content_published']} d6={res.get('d6')}"
    )
    print("[seed] Top 5 stuck score kids:")
    for rank, item in enumerate(res["top5_stuck"], 1):
        print(
            f"  #{rank} {item['name']} ({item['email']}, {item['track']}, S{item['station']}): "
            f"score={item['score']:.3f} [{item['level']}]"
        )


if __name__ == "__main__":
    main()
