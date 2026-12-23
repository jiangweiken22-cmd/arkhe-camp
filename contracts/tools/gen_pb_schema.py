#!/usr/bin/env python3
"""生成 contracts/pb_schema.json（PocketBase 0.40.6 集合导入格式，含 D6 与 C.5 试卖沙盘集合）。

契约以生成出的 contracts/pb_schema.json 为准；修改集合结构或访问规则时更新本脚本再重新生成：
    python3 contracts/tools/gen_pb_schema.py > contracts/pb_schema.json

教学底线：evidence 严格排除 practice_transcript 与 panel_simulation；panel_runs 锁定后由 pb_hooks 409 防篡改。
"""
import json

USERS = "_pb_users_auth_"
ADMIN = '@request.auth.role = "admin"'
MENTOR = '@request.auth.role = "mentor"'
COACH = '@request.auth.role = "coach"'
INDUSTRY_MENTOR = '@request.auth.role = "industry_mentor"'
STAFF = f"({MENTOR} || {ADMIN})"
COACH_OR_STAFF = f"({MENTOR} || {ADMIN} || {COACH} || {INDUSTRY_MENTOR})"
LEARNER_ROLE = '(@request.auth.role = "kid" || @request.auth.role = "adult")'
CURRENCIES = ["CNY", "USD", "SGD", "HKD", "EUR", "GBP"]
AUDIENCE_MODES = ["track_a", "track_b", "track_c", "adult"]
LOCALES = ["zh-CN", "en-US"]
PILLAR_TYPES = [
    "core_required",
    "elective",
    "knowledge_frontier",
    "cross_disciplinary",
    "case_seminar",
    "structured_debate",
    "lab_practicum",
]
ALLOWED_SPDX_LICENSES = [
    "Original",
    "MIT",
    "Apache-2.0",
    "BSD-3-Clause",
    "ISC",
    "CC0-1.0",
    "CC-BY-3.0",
    "CC-BY-4.0",
]


def cid(name):
    return f"pbc_yw_{name}"


def f(name, type_, **kw):
    return {
        "name": name,
        "type": type_,
        "required": False,
        "hidden": False,
        "presentable": False,
        **kw,
    }


def text(name, required=False, max_=0, **kw):
    opts = {
        "required": required,
        "min": 0,
        "max": max_,
        "pattern": "",
        "autogeneratePattern": "",
        "primaryKey": False,
    }
    opts.update(kw)
    return f(name, "text", **opts)


def num(name, required=False, min_=None, max_=None, only_int=True):
    return f(name, "number", required=required, min=min_, max=max_, onlyInt=only_int)


def select(name, values, required=False, max_select=1):
    return f(name, "select", required=required, values=values, maxSelect=max_select)


def rel(name, coll, required=False, max_select=1, cascade=False):
    return f(
        name,
        "relation",
        required=required,
        collectionId=coll,
        maxSelect=max_select,
        minSelect=0,
        cascadeDelete=cascade,
    )


def jsonf(name, required=False, hidden=False, max_size=2_000_000):
    return f(name, "json", required=required, hidden=hidden, maxSize=max_size)


def boolf(name):
    return f(name, "bool")


def date(name, required=False):
    return f(name, "date", required=required, min="", max="")


def files(name, max_select, max_size, mime=None):
    return f(
        name,
        "file",
        maxSelect=max_select,
        maxSize=max_size,
        mimeTypes=mime or [],
        thumbs=[],
        protected=True,
    )


def id_field():
    return f(
        "id",
        "text",
        required=True,
        system=True,
        primaryKey=True,
        min=15,
        max=15,
        pattern="^[a-z0-9]+$",
        autogeneratePattern="[a-z0-9]{15}",
    )


TS = [
    f("created", "autodate", onCreate=True, onUpdate=False),
    f("updated", "autodate", onCreate=True, onUpdate=True),
]


def seen_by(owner_path):
    """孩子本人 / 共享队列中的全体真人导师 / 管理员。"""
    return f"{owner_path} = @request.auth.id || {STAFF}"


def unchanged(*names):
    return " && ".join(f"@request.body.{n}:changed = false" for n in names)


def base(name, fields, rules, indexes=()):
    list_, view, create, update, delete = rules
    return {
        "id": cid(name),
        "name": name,
        "type": "base",
        "system": False,
        "listRule": list_,
        "viewRule": view,
        "createRule": create,
        "updateRule": update,
        "deleteRule": delete,
        "fields": [id_field(), *fields, *TS],
        "indexes": [ix.format(t=name) for ix in indexes],
    }


# 合法证据类型（系统常量 FORBIDDEN_EVIDENCE = ["practice_transcript", "panel_simulation"] 严格排除在外）
EVIDENCE_TYPES = [
    "quote",
    "audio",
    "photo",
    "video",
    "file",
    "link",
    "decision_summary",
]

DOMAINS = [
    "ai",
    "ai_tools",
    "business",
    "market",
    "strategy",
    "people",
    "business_plan",
    "aesthetics",
    "vision",
]

STRANDS = ["main", "ai_thread", "aesthetics_thread"]

MEDIA = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "audio/mpeg",
    "audio/mp4",
    "audio/webm",
    "audio/wav",
    "video/mp4",
    "video/quicktime",
    "video/webm",
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/csv",
]

# ---------- 1. users ----------
self_only = "id = @request.auth.id"
users = {
    "id": USERS,
    "name": "users",
    "type": "auth",
    "system": False,
    "listRule": f'(@request.auth.id != "" && ({self_only} || role = "mentor" || role = "coach" || role = "industry_mentor")) || {STAFF}',
    "viewRule": f'(@request.auth.id != "" && ({self_only} || role = "mentor" || role = "coach" || role = "industry_mentor")) || {STAFF}',
    "createRule": f'((@request.body.role = "kid" || @request.body.role = "adult") && @request.body.mentors:isset = false) || {ADMIN}',
    "updateRule": (
        f"({self_only} && {unchanged('role', 'track', 'birth_year', 'mentors')})"
        f' || ({MENTOR} && (role = "kid" || role = "adult") && {unchanged("role", "mentors", "birth_year", "email")})'
        f" || {ADMIN}"
    ),
    "deleteRule": ADMIN,
    "manageRule": None,
    "authRule": "",
    "fields": [
        id_field(),
        f("password", "password", required=True, system=True, hidden=True, min=8, max=0, cost=0, pattern=""),
        text("tokenKey", required=True, system=True, hidden=True, min=30, max_=60, autogeneratePattern="[a-zA-Z0-9]{50}"),
        f("email", "email", required=True, system=True, exceptDomains=None, onlyDomains=None),
        f("emailVisibility", "bool", system=True),
        f("verified", "bool", system=True),
        text("name", max_=255),
        f(
            "avatar",
            "file",
            maxSelect=1,
            maxSize=0,
            mimeTypes=["image/jpeg", "image/png", "image/svg+xml", "image/gif", "image/webp"],
            thumbs=[],
            protected=False,
        ),
        select("role", ["kid", "adult", "coach", "mentor", "industry_mentor", "parent", "admin"], required=True),
        select("track", ["junior", "senior", "track_a", "track_b", "track_c", "adult"]),
        select("locale", LOCALES),
        text("cohort_id", max_=80),
        num("birth_year", min_=1920, max_=2025),
        rel("mentors", USERS, max_select=5),
        *TS,
    ],
    "indexes": [
        "CREATE UNIQUE INDEX `idx_tokenKey__pb_users_auth_` ON `users` (`tokenKey`)",
        "CREATE UNIQUE INDEX `idx_email__pb_users_auth_` ON `users` (`email`) WHERE `email` != ''",
    ],
    "passwordAuth": {"enabled": True, "identityFields": ["email"]},
}

kid_owns = f'@request.auth.id != "" && owner = @request.auth.id && {LEARNER_ROLE}'

# ---------- 2. projects ----------
projects = base(
    "projects",
    [
        rel("owner", USERS, required=True),
        text("title", required=True, max_=60),
        num("current_station", required=True, min_=1, max_=6),
        select("status", ["active", "archived"], required=True),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        kid_owns,
        f"(owner = @request.auth.id && {unchanged('owner')}) || {ADMIN}",
        ADMIN,
    ),
    ["CREATE INDEX `idx_{t}_owner_status` ON `{t}` (`owner`, `status`)"],
)

# ---------- 3. stations ----------
stations = base(
    "stations",
    [
        rel("project", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6),
        select("status", ["active", "submitted", "returned", "passed"], required=True),
        date("started_at"),
        num("return_count", min_=0),
        num("hint_level_max", min_=0, max_=3),
    ],
    (
        seen_by("project.owner"),
        seen_by("project.owner"),
        f'@request.auth.id != "" && {LEARNER_ROLE} && project.owner = @request.auth.id && status = "active" && return_count = 0 && hint_level_max = 0',
        (
            f'(project.owner = @request.auth.id && (status = "active" || status = "returned")'
            f' && @request.body.status = "submitted"'
            f' && {unchanged("project", "station", "return_count", "hint_level_max")})'
            f" || {STAFF}"
        ),
        ADMIN,
    ),
    ["CREATE UNIQUE INDEX `idx_{t}_project_station` ON `{t}` (`project`, `station`)"],
)

# ---------- 4. submissions ----------
submissions = base(
    "submissions",
    [
        rel("owner", USERS, required=True),
        rel("station", cid("stations"), required=True, cascade=True),
        num("version", required=True, min_=1),
        text("template_id", required=True, max_=80),
        text("template_version", required=True, max_=32),
        jsonf("content"),
        files("attachments", 20, 20 << 20, MEDIA),
        select("status", ["draft", "submitted", "returned", "passed"], required=True),
        date("submitted_at"),
        rel("claimed_by", USERS),
        date("claimed_at"),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f'{kid_owns} && station.project.owner = @request.auth.id && status = "draft" && claimed_by = ""',
        (
            f'(owner = @request.auth.id && status = "draft"'
            f' && {unchanged("owner", "station", "version", "claimed_by", "claimed_at")}'
            f' && (@request.body.status:changed = false || @request.body.status = "submitted"))'
            f' || ({MENTOR} && status = "submitted"'
            f' && (claimed_by = "" || claimed_by = @request.auth.id)'
            f' && (@request.body.claimed_by:changed = false || @request.body.claimed_by = @request.auth.id || @request.body.claimed_by = "")'
            f' && (@request.body.status:changed = false || @request.body.status = "returned" || @request.body.status = "passed")'
            f' && {unchanged("owner", "station", "version", "content", "attachments", "template_id", "template_version")})'
            f" || {ADMIN}"
        ),
        f'(owner = @request.auth.id && status = "draft") || {ADMIN}',
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_station_version` ON `{t}` (`station`, `version`)",
        "CREATE INDEX `idx_{t}_queue` ON `{t}` (`status`, `claimed_by`, `submitted_at`)",
    ],
)

# ---------- 5. evidence（硬拦截 practice_transcript & panel_simulation；含 D6 回执关联与导师豁免留痕） ----------
evidence = base(
    "evidence",
    [
        rel("owner", USERS, required=True),
        rel("submission", cid("submissions"), required=True, cascade=True),
        select("type", EVIDENCE_TYPES, required=True),
        text("section", required=True, max_=64),
        num("item", min_=0),
        text("text", max_=2000),
        text("speaker", max_=40),
        files("file", 1, 50 << 20, MEDIA),
        f("url", "url", exceptDomains=None, onlyDomains=None),
        # D6 受访者回执回写字段（仅导师服务超级用户写入；孩子只读不可篡改）
        select("receipt_status", ["none", "pending", "confirmed", "denied", "expired", "suspicious"]),
        text("receipt_quote", max_=200),
        num("receipt_want_score", min_=1, max_=5),
        # D6 导师手动豁免留痕（如受访者为不用手机的老人，docs/d6-upgrade-spec.md §B.4）
        boolf("receipt_exempt"),
        text("receipt_exempt_reason", max_=500),
        rel("receipt_exempt_by", USERS),
        # D12 第 ④ 站集市收款对账与 4 周留存落库字段
        text("currency", max_=8),
        num("amount", min_=0, only_int=False),
        boolf("payment_reconciled"),
        num("retention_week", min_=0, max_=12, only_int=True),
        select("retention_outcome", ["none", "revisit", "repeat_purchase", "referral"]),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        (
            f'{kid_owns} && submission.owner = @request.auth.id && submission.status = "draft"'
            f' && @request.body.type != "practice_transcript" && @request.body.type != "panel_simulation"'
            f' && @request.body.receipt_status:isset = false && @request.body.receipt_exempt:isset = false'
        ),
        (
            f'(owner = @request.auth.id && submission.status = "draft"'
            f' && {unchanged("owner", "submission", "type", "receipt_status", "receipt_quote", "receipt_want_score", "receipt_exempt", "receipt_exempt_reason", "receipt_exempt_by")}'
            f' && @request.body.type != "practice_transcript" && @request.body.type != "panel_simulation")'
            f' || ({STAFF} && {unchanged("owner", "submission", "type", "section", "item", "text", "speaker", "receipt_status", "receipt_quote", "receipt_want_score")})'
        ),
        f'(owner = @request.auth.id && submission.status = "draft") || {ADMIN}',
    ),
    ["CREATE INDEX `idx_{t}_submission_section` ON `{t}` (`submission`, `section`, `item`)"],
)

# ---------- 6. receipts（D6 模块 B：受访者 72h 一次性二维码回执；仅导师服务超级用户可写） ----------
receipts = base(
    "receipts",
    [
        rel("owner", USERS, required=True),
        rel("evidence", cid("evidence"), required=True, cascade=True),
        text("token_hash", required=True, hidden=True, max_=128),  # 仅存令牌哈希，永不落原始令牌且对非超级用户隐藏
        date("expires_at", required=True),
        select("status", ["pending", "confirmed", "denied", "expired", "suspicious"], required=True),
        boolf("suspicious"),  # 同 device_hint 24h 内确认同一孩子 >2 条时置 true，供导师台高亮
        text("respondent_quote", max_=60),  # 受访者原话 ≤60 字
        num("want_score", min_=1, max_=5),  # 1-5 分，可空
        date("confirmed_at"),
        text("device_hint", max_=128),  # 粗粒度 UA 摘要
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        None,  # 禁止任何客户端直接写入，只能经导师服务（superuser）签发与核销
        None,
        None,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_token_hash` ON `{t}` (`token_hash`)",
        "CREATE INDEX `idx_{t}_evidence_status` ON `{t}` (`evidence`, `status`)",
        "CREATE INDEX `idx_{t}_owner_device` ON `{t}` (`owner`, `device_hint`, `confirmed_at`)",
    ],
)

# ---------- 7. tutor_sessions ----------
tutor_sessions = base(
    "tutor_sessions",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6),
        select("mode", ["explain", "roleplay", "preview", "twin", "build"], required=True),
        text("prompt_id", required=True, max_=80),
        text("prompt_version", required=True, max_=32),
        text("model", max_=120),
        text("role_id", max_=80),
        num("difficulty", min_=1, max_=3),
        jsonf("public_profile", max_size=20_000),
        jsonf("hidden_card", hidden=True, max_size=50_000),
        jsonf("messages"),
        jsonf("state", max_size=40_000),
        num("hint_level_used", min_=0, max_=3),
        jsonf("debrief"),
        rel("submission", cid("submissions")),
        boolf("ended"),
        text("end_type", max_=40),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        None,
        None,
        None,
    ),
    ["CREATE INDEX `idx_{t}_project_station_mode` ON `{t}` (`project`, `station`, `mode`)"],
)

# ---------- 8. twins（D6 模块 C.1-C.4：1v1 真人分身，严格基于原话，永不算正式证据；不含 C.5） ----------
twins = base(
    "twins",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        text("persona_label", required=True, max_=80),
        jsonf("source_evidence_ids", max_size=20_000),
        jsonf("quotes", required=True, max_size=200_000),  # [{id, text, source_evidence_id?, from_actual?}]
        jsonf("facts", required=True, max_size=200_000),  # [{id, content, quote_ids[]}]
        jsonf("unknowns", max_size=50_000),  # string[]
        jsonf("to_ask_list", max_size=50_000),  # 问到未知话题后沉淀的待问清单
        jsonf("stance", max_size=20_000),  # 受 A 模块反讨好规则约束的态度状态
        jsonf("messages", max_size=500_000),  # 分身对话记录（恒为练习性质，永不进 evidence）
        boolf("practice_only"),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        None,  # 仅由导师服务（superuser）基于真实原话构建与维护
        None,
        ADMIN,
    ),
    ["CREATE INDEX `idx_{t}_project_owner` ON `{t}` (`project`, `owner`)"],
)

# ---------- 9. predictions（D6 模块 C.3-C.4：先预测 -> 锁定后 409 禁改 -> 真人实测回填对账） ----------
predictions = base(
    "predictions",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        rel("twin", cid("twins"), required=True, cascade=True),
        num("station", required=True, min_=3, max_=4),
        jsonf("items", required=True, max_size=100_000),  # [{id, type, claim, predicted_value?, confidence}]
        boolf("locked"),
        date("locked_at"),
        jsonf("actual", max_size=100_000),
        jsonf("score", max_size=50_000),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f'{kid_owns} && project.owner = @request.auth.id && twin.owner = @request.auth.id && locked = false && locked_at = ""',
        # 允许 owner 进入钩子校验；若已锁定（locked=true 或 locked_at 非空），server/pb_hooks 返回 HTTP 409！
        f'(owner = @request.auth.id && {unchanged("owner", "project", "twin", "station", "actual", "score")}) || {STAFF}',
        ADMIN,
    ),
    ["CREATE INDEX `idx_{t}_project_twin_station` ON `{t}` (`project`, `twin`, `station`)"],
)

# ---------- 10. builds（D6 模块 D：AI 造物台版本记录与考卷结果） ----------
builds = base(
    "builds",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6),
        select("zone", ["prompt_blocks", "ab_compare", "prototype", "exam", "tool_card"], required=True),
        num("version", required=True, min_=1),
        rel("parent", cid("builds")),
        text("html", max_=200_000),  # 仅存经服务端 CSP 与外链/fetch 静态检查通过的单页 HTML
        jsonf("prompt_cards", max_size=200_000),
        jsonf("layout_json", max_size=100_000),
        jsonf("exam_cases", max_size=200_000),
        text("range_id", max_=80),
        text("title", max_=120),
        select("locale", LOCALES),
        boolf("practice_only"),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        None,  # 统一经导师服务 /build/generate 与 /build/exam 安全校验后写入，防绕过 CSP
        None,
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_project_zone_version` ON `{t}` (`project`, `zone`, `version`)",
        "CREATE INDEX `idx_{t}_project_parent` ON `{t}` (`project`, `parent`)",
    ],
)

# ---------- 11. rubric_scores ----------
rubric_scores = base(
    "rubric_scores",
    [
        rel("submission", cid("submissions"), required=True, cascade=True),
        select("scorer_type", ["ai_estimate", "mentor"], required=True),
        rel("scorer", USERS),
        text("rubric_id", required=True, max_=80),
        text("rubric_version", required=True, max_=32),
        jsonf("dimensions", required=True),
        num("total", required=True, min_=0, max_=100),
        jsonf("missing_evidence_list"),
        text("prompt_version", max_=32),
        rel("tutor_session", cid("tutor_sessions")),
    ],
    (
        seen_by("submission.owner"),
        seen_by("submission.owner"),
        f'({MENTOR} && scorer_type = "mentor" && scorer = @request.auth.id && (submission.claimed_by = "" || submission.claimed_by = @request.auth.id)) || {ADMIN}',
        f'({MENTOR} && scorer_type = "mentor" && scorer = @request.auth.id && {unchanged("submission", "scorer", "scorer_type")}) || {ADMIN}',
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_one_preview` ON `{t}` (`submission`) WHERE `scorer_type` = 'ai_estimate'",
        "CREATE UNIQUE INDEX `idx_{t}_one_mentor` ON `{t}` (`submission`, `scorer`) WHERE `scorer_type` = 'mentor'",
    ],
)

# ---------- 12. feedback ----------
feedback = base(
    "feedback",
    [
        rel("submission", cid("submissions"), required=True, cascade=True),
        rel("author", USERS, required=True),
        select("kind", ["annotation", "comment", "reply"], required=True),
        jsonf("anchor", max_size=10_000),
        text("body", required=True, max_=4000),
        select("decision", ["returned", "passed"]),
    ],
    (
        seen_by("submission.owner"),
        seen_by("submission.owner"),
        (
            f'author = @request.auth.id && ('
            f'({MENTOR} && kind != "reply" && (submission.claimed_by = "" || submission.claimed_by = @request.auth.id))'
            f' || (submission.owner = @request.auth.id && kind = "reply" && decision = "")'
            f") || {ADMIN}"
        ),
        f'(author = @request.auth.id && {unchanged("submission", "author", "kind", "decision")}) || {ADMIN}',
        f"author = @request.auth.id || {ADMIN}",
    ),
    ["CREATE INDEX `idx_{t}_submission_created` ON `{t}` (`submission`, `created`)"],
)

# ---------- 13. hand_raises ----------
hand_raises = base(
    "hand_raises",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6),
        select("reason", ["kid_raised", "red_light"], required=True),
        text("note", max_=500),
        select("status", ["open", "claimed", "resolved"], required=True),
        rel("claimed_by", USERS),
        date("claimed_at"),
        date("resolved_at"),
        rel("tutor_session", cid("tutor_sessions")),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f'({kid_owns} && project.owner = @request.auth.id && reason = "kid_raised" && status = "open" && claimed_by = "") || {ADMIN}',
        (
            f'(owner = @request.auth.id && @request.body.status = "resolved"'
            f' && {unchanged("owner", "project", "station", "reason", "claimed_by", "claimed_at")})'
            f' || ({MENTOR} && status = "open" && claimed_by = ""'
            f' && @request.body.claimed_by = @request.auth.id && @request.body.status = "claimed"'
            f' && {unchanged("owner", "project", "station", "reason")})'
            f' || ({MENTOR} && claimed_by = @request.auth.id'
            f' && (@request.body.claimed_by:changed = false || @request.body.claimed_by = @request.auth.id || @request.body.claimed_by = "")'
            f' && {unchanged("owner", "project", "station", "reason")})'
            f" || {ADMIN}"
        ),
        ADMIN,
    ),
    ["CREATE INDEX `idx_{t}_queue` ON `{t}` (`status`, `claimed_by`, `created`)"],
)

# ---------- 14. mentor_messages ----------
mentor_messages = base(
    "mentor_messages",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        rel("sender", USERS, required=True),
        rel("hand_raise", cid("hand_raises")),
        text("body", required=True, max_=4000),
        f("meeting_url", "url", exceptDomains=None, onlyDomains=None),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        (
            f'({kid_owns} && project.owner = @request.auth.id && sender = @request.auth.id && meeting_url = "")'
            f" || ({MENTOR} && sender = @request.auth.id)"
            f" || {ADMIN}"
        ),
        f'(sender = @request.auth.id && {unchanged("owner", "project", "sender", "hand_raise")}) || {ADMIN}',
        ADMIN,
    ),
    ["CREATE INDEX `idx_{t}_project_created` ON `{t}` (`project`, `created`)"],
)

# ---------- 15. content_items（支持 D6 lecture & range，沿用 draft -> reviewed -> published 审定门禁） ----------
content_items = base(
    "content_items",
    [
        text("content_id", required=True, max_=80),
        select(
            "content_type",
            ["card", "rubric", "template", "hints", "role", "lecture", "range", "seminar", "debate", "simulation", "elective"],
            required=True,
        ),
        text("version", required=True, max_=32),
        select("status", ["draft", "reviewed", "published", "archived"], required=True),
        text("locale", required=True, max_=16),
        text("title", max_=120),
        text("summary", max_=300),
        select("stations", ["1", "2", "3", "4", "5", "6"], max_select=6),
        select("tracks", ["junior", "senior"], max_select=2),
        select("domain", DOMAINS),
        select("strand", STRANDS),
        text("difficulty", max_=16),
        text("unit", max_=16),
        jsonf("event_ids", max_size=4_000),
        jsonf("week_ids", max_size=4_000),
        num("duration_minutes", min_=1, max_=360),
        jsonf("age_tracks", max_size=4_000),
        jsonf("payload", required=True),
        jsonf("authors", required=True, max_size=10_000),
        rel("reviewed_by", USERS, max_select=10),
        date("reviewed_at"),
        text("review_note", max_=1000),
        date("published_at"),
        boolf("publish_gate_ok"),
    ],
    (
        f'(@request.auth.id != "" && status = "published") || {STAFF}',
        f'(@request.auth.id != "" && status = "published") || {STAFF}',
        f'({MENTOR} && (@request.body.status = "draft" || @request.body.status = "reviewed")) || {ADMIN}',
        (
            f"({MENTOR} && {unchanged('content_id', 'content_type', 'version', 'locale', 'payload', 'authors', 'publish_gate_ok')}"
            f' && (@request.body.status != "published" || publish_gate_ok = true))'
            f' || ({ADMIN} && (@request.body.status != "published" || publish_gate_ok = true))'
        ),
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_content_id` ON `{t}` (`content_id`)",
        "CREATE INDEX `idx_{t}_type_status` ON `{t}` (`content_type`, `status`)",
    ],
)

# ---------- 16. card_usages ----------
card_usages = base(
    "card_usages",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6),
        text("card_id", required=True, max_=80),
        select("domain", DOMAINS, required=True),
        rel("submission", cid("submissions")),
        boolf("verified_by_kid"),
        date("verified_at"),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f"{kid_owns} && project.owner = @request.auth.id",
        f"(owner = @request.auth.id && {unchanged('owner', 'project', 'station', 'card_id', 'domain')}) || {ADMIN}",
        f"owner = @request.auth.id || {ADMIN}",
    ),
    ["CREATE UNIQUE INDEX `idx_{t}_project_station_card` ON `{t}` (`project`, `station`, `card_id`)"],
)

# ---------- 17. panel_runs（C.5 多消费者分身试卖沙盘记录；锁定后 409 防篡改，仅允许回填实测校准字段） ----------
panel_runs = base(
    "panel_runs",
    [
        rel("project_id", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6, only_int=True),
        select("track", ["junior", "senior"], required=True),
        text("offer_summary", required=True, max_=2000),
        num("ask_price", required=False, min_=0, only_int=False),
        text("target_audience", required=False, max_=500),
        num("kid_predicted_try_rate", required=True, min_=0, max_=100, only_int=False),
        num("kid_predicted_pay_rate", required=False, min_=0, max_=100, only_int=False),
        text("locked_at", required=True, max_=64),
        select("status", ["simulated", "calibrated"], required=True),
        jsonf("personas_json", required=True, max_size=500_000),
        jsonf("summary_json", required=True, max_size=200_000),
        num("real_tested_count", required=False, min_=0, only_int=True),
        num("real_try_count", required=False, min_=0, only_int=True),
        num("real_pay_count", required=False, min_=0, only_int=True),
        jsonf("real_receipt_ids", required=False, max_size=50_000),
        jsonf("calibration_json", required=False, max_size=200_000),
    ],
    (
        seen_by("project_id.owner"),
        seen_by("project_id.owner"),
        f'(@request.auth.id != "" && {LEARNER_ROLE} && project_id.owner = @request.auth.id) || {STAFF}',
        # 允许项目 owner / 导师进入 pb_hooks 校验；篡改任意锁定字段由 server/pb_hooks 返回 HTTP 409
        f'(project_id.owner = @request.auth.id && {unchanged("project_id")}) || {STAFF}',
        ADMIN,
    ),
    [
        "CREATE INDEX `idx_{t}_project_station` ON `{t}` (`project_id`, `station`)",
        "CREATE INDEX `idx_{t}_project_status` ON `{t}` (`project_id`, `status`)",
    ],
)

# ---------- 18. learning_progress（D12：持久化实验室探索、靶场通关、破盒勋章、L1-L5 成长镜子、A→B 转轨自检、三问复盘） ----------
learning_progress = base(
    "learning_progress",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects")),
        text("track", max_=24),
        select("audience_mode", AUDIENCE_MODES),
        jsonf("lab_explorations", max_size=200_000),
        jsonf("ranges_cleared", max_size=100_000),
        jsonf("badges", max_size=100_000),
        num("growth_level", min_=1, max_=5, only_int=True),
        jsonf("growth_mirror", max_size=200_000),
        jsonf("ab_transition_check", max_size=100_000),
        jsonf("retro_logs", max_size=500_000),
        text("updated_note", max_=500),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f"{kid_owns} || {STAFF}",
        f'(owner = @request.auth.id && {unchanged("owner")}) || {STAFF}',
        ADMIN,
    ),
    [
        "CREATE INDEX `idx_{t}_owner` ON `{t}` (`owner`)",
        "CREATE INDEX `idx_{t}_owner_project` ON `{t}` (`owner`, `project`)",
    ],
)

# ---------- 19. cohorts（D12：班期排期 / 5天营 / 12周陪跑 / 15场大纲 + 邀请码 join_code + 多币种） ----------
cohorts = base(
    "cohorts",
    [
        text("code", required=True, max_=40),
        text("title", required=True, max_=120),
        select(
            "program_type",
            ["five_day_camp", "twelve_week_cohort", "annual_fifteen_events", "adult_workshop"],
            required=True,
        ),
        select("audience_mode", AUDIENCE_MODES, required=True),
        select("locale", LOCALES, required=True),
        text("timezone", max_=64),
        select("currency", CURRENCIES),
        num("tuition_amount", min_=0, only_int=False),
        text("join_code", required=True, max_=40),
        num("join_code_max_uses", min_=0, only_int=True),
        num("join_code_used_count", min_=0, only_int=True),
        jsonf("schedule_json", max_size=500_000),
        select("status", ["draft", "enrolling", "active", "completed", "archived"], required=True),
        date("start_date"),
        date("end_date"),
        rel("mentors", USERS, max_select=10),
    ],
    (
        f'(@request.auth.id != "" && (status = "enrolling" || status = "active")) || {COACH_OR_STAFF}',
        f'(@request.auth.id != "" && (status = "enrolling" || status = "active")) || {COACH_OR_STAFF}',
        STAFF,
        STAFF,
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_code` ON `{t}` (`code`)",
        "CREATE UNIQUE INDEX `idx_{t}_join_code` ON `{t}` (`join_code`)",
    ],
)

# ---------- 20. admissions（D12：营前四步申报与隐私知情同意记录） ----------
admissions = base(
    "admissions",
    [
        rel("applicant", USERS),
        rel("cohort", cid("cohorts")),
        text("applicant_name", required=True, max_=80),
        text("contact_email", max_=120),
        select("audience_mode", AUDIENCE_MODES, required=True),
        select("locale", LOCALES),
        jsonf("step1_profile", max_size=50_000),
        jsonf("step2_motivation", max_size=50_000),
        jsonf("step3_readiness", max_size=50_000),
        jsonf("step4_consent", max_size=50_000),
        boolf("privacy_consent_accepted"),
        date("privacy_consent_at"),
        text("guardian_name", max_=80),
        select("currency", CURRENCIES),
        select("status", ["draft", "submitted", "approved", "waitlisted", "rejected"], required=True),
        text("review_note", max_=1000),
        rel("reviewed_by", USERS),
    ],
    (
        f'applicant = @request.auth.id || {STAFF}',
        f'applicant = @request.auth.id || {STAFF}',
        f'(@request.auth.id != "" && applicant = @request.auth.id && (@request.body.status = "draft" || @request.body.status = "submitted")) || {STAFF}',
        f'(applicant = @request.auth.id && status = "draft" && {unchanged("applicant", "reviewed_by", "review_note")}) || {STAFF}',
        ADMIN,
    ),
    [
        "CREATE INDEX `idx_{t}_applicant_status` ON `{t}` (`applicant`, `status`)",
        "CREATE INDEX `idx_{t}_cohort_status` ON `{t}` (`cohort`, `status`)",
    ],
)

# ---------- 21. portfolio_shares（D12：只读公开作品 / 家长观察分享令牌，免混登查看） ----------
portfolio_shares = base(
    "portfolio_shares",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        text("token_hash", required=True, hidden=True, max_=128),
        text("label", max_=120),
        select("audience_mode", AUDIENCE_MODES),
        select("locale", LOCALES),
        jsonf("snapshot_json", max_size=500_000),
        boolf("allow_parent_notes"),
        date("expires_at", required=True),
        boolf("revoked"),
        num("view_count", min_=0, only_int=True),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        None,  # 经导师服务 /portfolio-shares 超级用户签发哈希令牌
        f'(owner = @request.auth.id && {unchanged("owner", "project")}) || {STAFF}',
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_token_hash` ON `{t}` (`token_hash`)",
        "CREATE INDEX `idx_{t}_project_owner` ON `{t}` (`project`, `owner`)",
    ],
)

# ---------- 22. learner_memory（DeepTutor 终身多粒度学习者记忆：掌握度、误区、日志、偏好） ----------
learner_memory = base(
    "learner_memory",
    [
        text("user_id", required=True, max_=80),
        text("track_id", required=True, max_=40),
        jsonf("mastery_json", max_size=500_000),
        jsonf("misconceptions_json", max_size=500_000),
        jsonf("journal_json", max_size=500_000),
        jsonf("preferences_json", max_size=200_000),
        text("updated_at", max_=64),
    ],
    (
        seen_by("user_id"),
        seen_by("user_id"),
        f'(@request.auth.id != "" && @request.body.user_id = @request.auth.id) || {STAFF}',
        f'(user_id = @request.auth.id && {unchanged("user_id")}) || {STAFF}',
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_user_track` ON `{t}` (`user_id`, `track_id`)",
    ],
)

# ---------- 23. classroom_sessions（OpenMAIC Route B 互动课堂会话：讲义、对话、立场、按需语音开关） ----------
classroom_sessions = base(
    "classroom_sessions",
    [
        text("session_id", required=True, max_=80),
        text("user_id", required=True, max_=80),
        text("topic", required=True, max_=200),
        select("pillar_type", PILLAR_TYPES),
        jsonf("deck_json", max_size=1_000_000),
        jsonf("transcript_json", max_size=1_000_000),
        jsonf("stance_history_json", max_size=500_000),
        boolf("voice_enabled"),
        text("updated_at", max_=64),
    ],
    (
        seen_by("user_id"),
        seen_by("user_id"),
        f'(@request.auth.id != "" && @request.body.user_id = @request.auth.id) || {STAFF}',
        f'(user_id = @request.auth.id && {unchanged("user_id")}) || {STAFF}',
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_session_id` ON `{t}` (`session_id`)",
        "CREATE INDEX `idx_{t}_user` ON `{t}` (`user_id`)",
    ],
)

# ---------- 24. uploaded_courses（Wave 4：师生课程/视频上传、合规改造蓝图与导师审核发布） ----------
uploaded_courses = base(
    "uploaded_courses",
    [
        text("course_code", required=True, max_=48),
        text("author_id", required=True, max_=80),
        text("author_name", max_=120),
        select("author_role", ["kid", "adult", "coach", "mentor", "industry_mentor", "admin"]),
        text("title_zh", required=True, max_=160),
        text("title_en", max_=160),
        text("summary_zh", max_=1000),
        text("summary_en", max_=1000),
        select("pillar_type", PILLAR_TYPES, required=True),
        text("department_id", required=True, max_=20),
        jsonf("age_tracks_json", max_size=10_000),
        num("difficulty", min_=1, max_=5, only_int=True),
        num("duration_minutes", min_=1, max_=360, only_int=True),
        text("video_url", max_=500),
        text("video_filename", max_=160),
        select("license", ALLOWED_SPDX_LICENSES, required=True),
        boolf("dco_signed"),
        text("raw_outline", max_=50_000),
        jsonf("blueprint_json", max_size=500_000),
        jsonf("course_payload_json", max_size=500_000),
        num("readiness_score", min_=0, max_=100, only_int=True),
        select("status", ["draft", "submitted", "published", "rejected"], required=True),
        text("reviewer_id", max_=80),
        text("review_note", max_=2000),
        text("reviewed_at", max_=64),
        text("published_at", max_=64),
    ],
    (
        f'status = "published" || author_id = @request.auth.id || {STAFF}',
        f'status = "published" || author_id = @request.auth.id || {STAFF}',
        f'(@request.auth.id != "" && @request.body.author_id = @request.auth.id && (@request.body.status = "draft" || @request.body.status = "submitted")) || {STAFF}',
        (
            f'(author_id = @request.auth.id && status != "published" && @request.body.status != "published"'
            f' && {unchanged("author_id", "reviewer_id", "reviewed_at", "published_at")})'
            f' || {STAFF}'
        ),
        f'(author_id = @request.auth.id && status = "draft") || {ADMIN}',
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_course_code` ON `{t}` (`course_code`)",
        "CREATE INDEX `idx_{t}_status_pillar_dept` ON `{t}` (`status`, `pillar_type`, `department_id`)",
        "CREATE INDEX `idx_{t}_author_status` ON `{t}` (`author_id`, `status`)",
    ],
)

# ---------- 25. course_assignments（Wave 4：导师向学员批量指派必修/知识/拓展/实验课程） ----------
course_assignments = base(
    "course_assignments",
    [
        text("assignment_id", required=True, max_=80),
        text("mentor_id", required=True, max_=80),
        text("mentor_name", max_=120),
        text("student_id", required=True, max_=80),
        text("student_name", max_=120),
        text("course_id", required=True, max_=80),
        select("pillar_type", PILLAR_TYPES),
        select("status", ["assigned", "in_progress", "completed"], required=True),
        num("progress_pct", min_=0, max_=100, only_int=True),
        text("due_date", max_=32),
        text("mentor_note", max_=1000),
        text("student_note", max_=1000),
        text("assigned_at", max_=64),
        text("completed_at", max_=64),
    ],
    (
        f'student_id = @request.auth.id || mentor_id = @request.auth.id || {STAFF}',
        f'student_id = @request.auth.id || mentor_id = @request.auth.id || {STAFF}',
        STAFF,
        (
            f'(student_id = @request.auth.id'
            f' && {unchanged("assignment_id", "mentor_id", "student_id", "course_id", "mentor_note", "due_date")})'
            f' || {STAFF}'
        ),
        STAFF,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_assignment_id` ON `{t}` (`assignment_id`)",
        "CREATE INDEX `idx_{t}_student_status` ON `{t}` (`student_id`, `status`)",
        "CREATE INDEX `idx_{t}_mentor_student` ON `{t}` (`mentor_id`, `student_id`)",
    ],
)

# ---------- 26. course_enrollments（Wave 4：学员自主选课与退选记录） ----------
course_enrollments = base(
    "course_enrollments",
    [
        text("enrollment_id", required=True, max_=80),
        text("user_id", required=True, max_=80),
        text("course_id", required=True, max_=80),
        select("pillar_type", PILLAR_TYPES),
        select("status", ["enrolled", "in_progress", "completed"], required=True),
        num("progress_pct", min_=0, max_=100, only_int=True),
        text("enrolled_at", max_=64),
        text("updated_at", max_=64),
    ],
    (
        seen_by("user_id"),
        seen_by("user_id"),
        f'(@request.auth.id != "" && @request.body.user_id = @request.auth.id) || {STAFF}',
        f'(user_id = @request.auth.id && {unchanged("enrollment_id", "user_id", "course_id")}) || {STAFF}',
        f'user_id = @request.auth.id || {STAFF}',
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_enrollment_id` ON `{t}` (`enrollment_id`)",
        "CREATE UNIQUE INDEX `idx_{t}_user_course` ON `{t}` (`user_id`, `course_id`)",
    ],
)

# ---------- 27. community_squads（Wave 4：Datawhale 式开源学习组队营与公开打卡） ----------
community_squads = base(
    "community_squads",
    [
        text("squad_id", required=True, max_=80),
        text("title_zh", required=True, max_=160),
        text("title_en", max_=160),
        select("pillar_type", PILLAR_TYPES, required=True),
        text("department_id", required=True, max_=20),
        jsonf("target_course_ids_json", max_size=100_000),
        num("duration_days", min_=1, max_=180, only_int=True),
        text("goal_zh", max_=1000),
        text("goal_en", max_=1000),
        text("creator_id", required=True, max_=80),
        text("creator_name", max_=120),
        jsonf("members_json", max_size=500_000),
        jsonf("checkins_json", max_size=1_000_000),
        select("status", ["recruiting", "active", "completed", "archived"], required=True),
        text("updated_at", max_=64),
    ],
    (
        '@request.auth.id != ""',
        '@request.auth.id != ""',
        f'(@request.auth.id != "" && @request.body.creator_id = @request.auth.id) || {STAFF}',
        f'(creator_id = @request.auth.id && {unchanged("squad_id", "creator_id")}) || {STAFF}',
        ADMIN,
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_squad_id` ON `{t}` (`squad_id`)",
        "CREATE INDEX `idx_{t}_pillar_dept_status` ON `{t}` (`pillar_type`, `department_id`, `status`)",
    ],
)

# ---------- 28. community_posts（Wave 4：学习笔记、Extra-Chapter 开源共创提案与 4 行复现问答） ----------
community_posts = base(
    "community_posts",
    [
        text("post_id", required=True, max_=80),
        select("post_type", ["checkin_note", "extra_chapter_pr", "qa_help"], required=True),
        text("author_id", required=True, max_=80),
        text("author_name", max_=120),
        text("author_role", max_=32),
        select("pillar_type", PILLAR_TYPES),
        text("department_id", max_=20),
        text("course_id", max_=80),
        text("squad_id", max_=80),
        text("title_zh", required=True, max_=200),
        text("title_en", max_=200),
        text("body_md", required=True, max_=20_000),
        jsonf("tags_json", max_size=20_000),
        text("license", max_=40),
        boolf("dco_signed"),
        jsonf("repro_lines_json", max_size=20_000),
        jsonf("likes_json", max_size=200_000),
        jsonf("comments_json", max_size=500_000),
        boolf("mentor_verified"),
        text("updated_at", max_=64),
    ],
    (
        '@request.auth.id != ""',
        '@request.auth.id != ""',
        f'(@request.auth.id != "" && @request.body.author_id = @request.auth.id && @request.body.mentor_verified:isset = false) || {STAFF}',
        f'(author_id = @request.auth.id && {unchanged("post_id", "author_id", "post_type", "mentor_verified")}) || {STAFF}',
        f'author_id = @request.auth.id || {STAFF}',
    ),
    [
        "CREATE UNIQUE INDEX `idx_{t}_post_id` ON `{t}` (`post_id`)",
        "CREATE INDEX `idx_{t}_type_pillar` ON `{t}` (`post_type`, `pillar_type`)",
        "CREATE INDEX `idx_{t}_author_type` ON `{t}` (`author_id`, `post_type`)",
    ],
)

# 导入顺序必须先建被引用的集合（builds 自引用放在最后或单独列）
COLLECTIONS = [
    users,
    projects,
    stations,
    submissions,
    evidence,
    receipts,
    tutor_sessions,
    twins,
    predictions,
    builds,
    rubric_scores,
    feedback,
    hand_raises,
    mentor_messages,
    content_items,
    card_usages,
    panel_runs,
    learning_progress,
    cohorts,
    admissions,
    portfolio_shares,
    learner_memory,
    classroom_sessions,
    uploaded_courses,
    course_assignments,
    course_enrollments,
    community_squads,
    community_posts,
]

if __name__ == "__main__":
    print(json.dumps(COLLECTIONS, ensure_ascii=False, indent=2))
