#!/usr/bin/env python3
"""生成 contracts/pb_schema.json（PocketBase 0.40.6 集合导入格式）。

契约以生成出的 contracts/pb_schema.json 为准；修改集合结构或访问规则时更新本脚本再重新生成：
    python3 contracts/tools/gen_pb_schema.py > contracts/pb_schema.json
"""
import json

USERS = "_pb_users_auth_"
ADMIN = '@request.auth.role = "admin"'
MENTOR = '@request.auth.role = "mentor"'
STAFF = f"({MENTOR} || {ADMIN})"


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


def date(name):
    return f(name, "date", min="", max="")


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


# 合法证据类型（系统常量 FORBIDDEN_EVIDENCE = ["practice_transcript"] 严格排除在外）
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

# ---------- 1. users（导入时与默认 users 集合合并：保留系统字段，追加业务字段并覆盖规则） ----------
# 初期 6–8 位真人导师共用一个共享队列（不分组、不排班），导师与管理员可看所有孩子；
# 孩子只能看到自己与导师公开资料（姓名/头像），永远看不到其他孩子（plan §8 D1）。
self_only = "id = @request.auth.id"
users = {
    "id": USERS,
    "name": "users",
    "type": "auth",
    "system": False,
    "listRule": f'(@request.auth.id != "" && ({self_only} || role = "mentor")) || {STAFF}',
    "viewRule": f'(@request.auth.id != "" && ({self_only} || role = "mentor")) || {STAFF}',
    # 自助注册只能是孩子；导师与管理员账号由管理员创建
    "createRule": f'(@request.body.role = "kid" && @request.body.mentors:isset = false) || {ADMIN}',
    # 孩子不可改 role/track/birth_year/mentors；导师可手动调整孩子的 track（plan §1.3）
    "updateRule": (
        f"({self_only} && {unchanged('role', 'track', 'birth_year', 'mentors')})"
        f' || ({MENTOR} && role = "kid" && {unchanged("role", "mentors", "birth_year", "email")})'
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
        select("role", ["kid", "mentor", "admin"], required=True),
        select("track", ["junior", "senior"]),  # 孩子必填（前台保证）；导师/管理员可留空
        num("birth_year", min_=2000, max_=2035),
        rel("mentors", USERS, max_select=5),  # 预留字段：初期 6–8 人共享队列不分组，后续扩规模时启用
        *TS,
    ],
    "indexes": [
        "CREATE UNIQUE INDEX `idx_tokenKey__pb_users_auth_` ON `users` (`tokenKey`)",
        "CREATE UNIQUE INDEX `idx_email__pb_users_auth_` ON `users` (`email`) WHERE `email` != ''",
    ],
    "passwordAuth": {"enabled": True, "identityFields": ["email"]},
}

kid_owns = '@request.auth.id != "" && owner = @request.auth.id && @request.auth.role = "kid"'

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
        ADMIN,  # 孩子不能删项目，防止误删作品
    ),
    ["CREATE INDEX `idx_{t}_owner_status` ON `{t}` (`owner`, `status`)"],
)

# ---------- 3. stations（每个项目每站一条进度记录） ----------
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
        '@request.auth.id != "" && @request.auth.role = "kid" && project.owner = @request.auth.id && status = "active" && return_count = 0 && hint_level_max = 0',
        # 孩子仅可将本人 active/returned 站切为 submitted；导师/管理员可更新状态与退回次数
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

# ---------- 4. submissions（作品版本 + 共享队列防撞单占用字段 claimed_by/claimed_at） ----------
submissions = base(
    "submissions",
    [
        rel("owner", USERS, required=True),
        rel("station", cid("stations"), required=True, cascade=True),
        num("version", required=True, min_=1),
        text("template_id", required=True, max_=80),
        text("template_version", required=True, max_=32),
        jsonf("content"),  # 键是模板 section.id；新建草稿允许初始为 {}
        files("attachments", 20, 20 << 20, MEDIA),  # 作品内图片/录音（非量规证据）
        select("status", ["draft", "submitted", "returned", "passed"], required=True),
        date("submitted_at"),
        rel("claimed_by", USERS),  # 导师台共享队列处理人占用字段（防撞单）
        date("claimed_at"),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f'{kid_owns} && station.project.owner = @request.auth.id && status = "draft" && claimed_by = ""',
        # ① 孩子只改自己的 draft，只能保持 draft 或推到 submitted；不可改占用字段
        (
            f'(owner = @request.auth.id && status = "draft"'
            f' && {unchanged("owner", "station", "version", "claimed_by", "claimed_at")}'
            f' && (@request.body.status:changed = false || @request.body.status = "submitted"))'
            # ② 共享队列导师：仅当未占用或本人占用时可认领/释放/批改（returned/passed），严禁修改作品内容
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

# ---------- 5. evidence（真人证据；硬拦截 practice_transcript，且与 tutor_sessions 零关联） ----------
evidence = base(
    "evidence",
    [
        rel("owner", USERS, required=True),
        rel("submission", cid("submissions"), required=True, cascade=True),
        select("type", EVIDENCE_TYPES, required=True),
        text("section", required=True, max_=64),  # 模板 section.id
        num("item", min_=0),  # repeat_group 序号，从 0 起
        text("text", max_=2000),  # quote 的原话
        text("speaker", max_=40),  # 说话人代号，不写真名
        files("file", 1, 50 << 20, MEDIA),
        f("url", "url", exceptDomains=None, onlyDomains=None),
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f'{kid_owns} && submission.owner = @request.auth.id && submission.status = "draft" && @request.body.type != "practice_transcript"',
        f'owner = @request.auth.id && submission.status = "draft" && {unchanged("owner", "submission", "type")} && @request.body.type != "practice_transcript"',
        f'(owner = @request.auth.id && submission.status = "draft") || {ADMIN}',
    ),
    ["CREATE INDEX `idx_{t}_submission_section` ON `{t}` (`submission`, `section`, `item`)"],
)

# ---------- 6. tutor_sessions（导师服务以超级用户写入；孩子与导师只读；hidden_card 隐藏） ----------
tutor_sessions = base(
    "tutor_sessions",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6),
        select("mode", ["explain", "roleplay", "preview"], required=True),
        text("prompt_id", required=True, max_=80),
        text("prompt_version", required=True, max_=32),
        text("model", max_=120),
        text("role_id", max_=80),  # roleplay
        num("difficulty", min_=1, max_=3),  # roleplay
        jsonf("public_profile", max_size=20_000),  # roleplay：孩子可见人设
        jsonf("hidden_card", hidden=True, max_size=50_000),  # roleplay：对非超级用户永远隐藏
        jsonf("messages"),  # [{speaker, text, at, meta?}]；会话初始化时允许为空数组 []
        jsonf("state", max_size=20_000),  # roleplay：{revealed, partial, patience, turns}；explain：{stuck_point_id}
        num("hint_level_used", min_=0, max_=3),  # explain
        jsonf("debrief"),  # roleplay 结束后的复盘
        rel("submission", cid("submissions")),  # preview：预演的是哪个版本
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

# ---------- 7. rubric_scores（AI 预估与真人量规评分） ----------
rubric_scores = base(
    "rubric_scores",
    [
        rel("submission", cid("submissions"), required=True, cascade=True),
        select("scorer_type", ["ai_estimate", "mentor"], required=True),
        rel("scorer", USERS),  # mentor 时必填；ai_estimate 为空
        text("rubric_id", required=True, max_=80),
        text("rubric_version", required=True, max_=32),
        jsonf("dimensions", required=True),  # [{id, quality 0-3, evidence 0-2, reason, missing[]}]
        num("total", required=True, min_=0, max_=100),  # 由服务端按量规公式计算
        jsonf("missing_evidence_list"),
        text("prompt_version", max_=32),  # ai_estimate 时填
        rel("tutor_session", cid("tutor_sessions")),  # ai_estimate 时指向 preview 会话
    ],
    (
        seen_by("submission.owner"),
        seen_by("submission.owner"),
        # ai_estimate 仅由导师服务（超级用户）写入；共享队列导师需遵循防撞单规则
        f'({MENTOR} && scorer_type = "mentor" && scorer = @request.auth.id && (submission.claimed_by = "" || submission.claimed_by = @request.auth.id)) || {ADMIN}',
        f'({MENTOR} && scorer_type = "mentor" && scorer = @request.auth.id && {unchanged("submission", "scorer", "scorer_type")}) || {ADMIN}',
        ADMIN,
    ),
    [
        # 同一版本只能预演一次（plan §2.3）
        "CREATE UNIQUE INDEX `idx_{t}_one_preview` ON `{t}` (`submission`) WHERE `scorer_type` = 'ai_estimate'",
        "CREATE UNIQUE INDEX `idx_{t}_one_mentor` ON `{t}` (`submission`, `scorer`) WHERE `scorer_type` = 'mentor'",
    ],
)

# ---------- 8. feedback（导师批注/评语与孩子回复） ----------
feedback = base(
    "feedback",
    [
        rel("submission", cid("submissions"), required=True, cascade=True),
        rel("author", USERS, required=True),
        select("kind", ["annotation", "comment", "reply"], required=True),
        jsonf("anchor", max_size=10_000),  # annotation：{section, item?, start?, end?}
        text("body", required=True, max_=4000),
        select("decision", ["returned", "passed"]),  # 只有导师能填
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

# ---------- 9. hand_raises（举手接力 + 共享队列防撞单占用字段 claimed_by/claimed_at） ----------
hand_raises = base(
    "hand_raises",
    [
        rel("owner", USERS, required=True),
        rel("project", cid("projects"), required=True, cascade=True),
        num("station", required=True, min_=1, max_=6),
        select("reason", ["kid_raised", "red_light"], required=True),
        text("note", max_=500),
        select("status", ["open", "claimed", "resolved"], required=True),
        rel("claimed_by", USERS),  # 认领的真人导师（共享队列防撞单）
        date("claimed_at"),
        date("resolved_at"),
        rel("tutor_session", cid("tutor_sessions")),  # 举手时正在进行的对话
    ],
    (
        seen_by("owner"),
        seen_by("owner"),
        f'({kid_owns} && project.owner = @request.auth.id && reason = "kid_raised" && status = "open" && claimed_by = "") || {ADMIN}',
        (
            # 孩子可自行关闭（resolved）自己的举手，不可改动占用人
            f'(owner = @request.auth.id && @request.body.status = "resolved"'
            f' && {unchanged("owner", "project", "station", "reason", "claimed_by", "claimed_at")})'
            # 共享队列导师认领未占用单（open -> claimed）
            f' || ({MENTOR} && status = "open" && claimed_by = ""'
            f' && @request.body.claimed_by = @request.auth.id && @request.body.status = "claimed"'
            f' && {unchanged("owner", "project", "station", "reason")})'
            # 已占用的导师可释放（claimed_by=""，status="open"）或结单（status="resolved"）
            f' || ({MENTOR} && claimed_by = @request.auth.id'
            f' && (@request.body.claimed_by:changed = false || @request.body.claimed_by = @request.auth.id || @request.body.claimed_by = "")'
            f' && {unchanged("owner", "project", "station", "reason")})'
            f" || {ADMIN}"
        ),
        ADMIN,
    ),
    ["CREATE INDEX `idx_{t}_queue` ON `{t}` (`status`, `claimed_by`, `created`)"],
)

# ---------- 10. mentor_messages（工作台内文字消息 + 腾讯会议链接，plan §3） ----------
mentor_messages = base(
    "mentor_messages",
    [
        rel("owner", USERS, required=True),  # 所属孩子
        rel("project", cid("projects"), required=True, cascade=True),
        rel("sender", USERS, required=True),
        rel("hand_raise", cid("hand_raises")),
        text("body", required=True, max_=4000),
        f("meeting_url", "url", exceptDomains=None, onlyDomains=None),  # 视频仅放腾讯会议链接，仅导师/管理员填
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

# ---------- 11. content_items（内容审定集合：知识卡/量规/模板/提示阶梯/角色卡） ----------
# content/ 下的 JSON 是种子源；draft -> reviewed -> published 状态以 PocketBase 为准（plan §4）。
# 孩子只能读 published；仅导师与管理员可变更审定状态，且 publish_gate_ok=false 时硬拦截发布。
content_items = base(
    "content_items",
    [
        text("content_id", required=True, max_=80),  # 如 card-s2-mom-test、rubric-s2-junior
        select("content_type", ["card", "rubric", "template", "hints", "role"], required=True),
        text("version", required=True, max_=32),
        select("status", ["draft", "reviewed", "published", "archived"], required=True),
        text("locale", required=True, max_=16),
        text("title", max_=120),
        text("summary", max_=300),
        select("stations", ["1", "2", "3", "4", "5", "6"], max_select=6),
        select("tracks", ["junior", "senior"], max_select=2),
        select("domain", DOMAINS),
        select("strand", STRANDS),
        select("difficulty", ["intro", "advanced"]),
        jsonf("payload", required=True),  # 完整内容对象（通过 contracts/content/*.schema.json 校验）
        jsonf("authors", required=True, max_size=10_000),  # string[]
        rel("reviewed_by", USERS, max_select=10),  # 审定发布的真人导师
        date("reviewed_at"),
        text("review_note", max_=1000),  # 退回原因或审定备注
        date("published_at"),
        boolf("publish_gate_ok"),  # 发布门槛标志（导入/校验脚本置位；知识卡缺 do_it/check_it/AI tool 或超长时为 false）
    ],
    (
        f'(@request.auth.id != "" && status = "published") || {STAFF}',
        f'(@request.auth.id != "" && status = "published") || {STAFF}',
        ADMIN,  # 种子导入脚本通过超级用户或管理员写入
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

# ---------- 12. card_usages（能力雷达 & 知识卡“我验过了”记录） ----------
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

# 导入顺序必须先建被引用的集合
COLLECTIONS = [
    users,
    projects,
    stations,
    submissions,
    evidence,
    tutor_sessions,
    rubric_scores,
    feedback,
    hand_raises,
    mentor_messages,
    content_items,
    card_usages,
]

if __name__ == "__main__":
    print(json.dumps(COLLECTIONS, ensure_ascii=False, indent=2))
