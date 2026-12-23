#!/usr/bin/env python3
"""ArkheCamp D13/D14/Wave 4 · PocketBase 协作、Route B 课堂记忆与千课/指派/社区集合增量迁移脚本（幂等、零破坏）。

为 PocketBase 增量添加运行集合（幂等创建，已存在则跳过）：
  1. `collab_rooms`: 持久化项目协作白板房间元信息、6 位邀请码、最后快照时间；
  2. `project_members`: 2-4 人协作小队成员表（支持 student / adult / mentor 角色）；
  3. `learner_memory`: DeepTutor 终身多粒度学习者记忆（掌握度、误区、日志、偏好）；
  4. `classroom_sessions`: OpenMAIC Route B 互动课堂会话（讲义、记录、立场历史、自愿语音开关）；
  5. `uploaded_courses`: 师生上传课程/视频与合规蓝图及导师审校发布；
  6. `course_assignments`: 导师批量指派课程与进度追踪；
  7. `course_enrollments`: 学员自主选课与退选记录；
  8. `community_squads`: 开源组队学习营与每日公开打卡；
  9. `community_posts`: 学习笔记、Extra-Chapter 开源共创提案与 4 行复现问答。
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

COLLAB_COLLECTIONS: list[dict[str, Any]] = [
    {
        "name": "collab_rooms",
        "type": "base",
        "listRule": "@request.auth.id != ''",
        "viewRule": "@request.auth.id != ''",
        "createRule": "@request.auth.id != ''",
        "updateRule": "@request.auth.id != ''",
        "deleteRule": "@request.auth.role = 'admin' || @request.auth.role = 'mentor'",
        "fields": [
            {"name": "room_id", "type": "text", "required": True, "max": 80},
            {"name": "project_id", "type": "text", "required": False, "max": 80},
            {"name": "project_title", "type": "text", "required": False, "max": 200},
            {"name": "invite_code", "type": "text", "required": False, "max": 12},
            {"name": "max_team_members", "type": "number", "required": False, "min": 2, "max": 8},
            {"name": "snapshot_bytes", "type": "number", "required": False, "min": 0},
            {"name": "last_active_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": ["CREATE UNIQUE INDEX idx_collab_rooms_room_id ON collab_rooms (room_id)"],
    },
    {
        "name": "project_members",
        "type": "base",
        "listRule": "@request.auth.id != ''",
        "viewRule": "@request.auth.id != ''",
        "createRule": "@request.auth.id != ''",
        "updateRule": "@request.auth.id != ''",
        "deleteRule": "@request.auth.role = 'admin' || @request.auth.role = 'mentor'",
        "fields": [
            {"name": "room_id", "type": "text", "required": True, "max": 80},
            {"name": "project_id", "type": "text", "required": False, "max": 80},
            {"name": "member_user_id", "type": "text", "required": True, "max": 80},
            {"name": "nickname", "type": "text", "required": True, "max": 80},
            {
                "name": "role",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": ["student", "adult", "mentor"],
            },
            {"name": "invite_code", "type": "text", "required": False, "max": 12},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_project_members_room_user ON project_members (room_id, member_user_id)"
        ],
    },
    {
        "name": "learner_memory",
        "type": "base",
        "listRule": "user_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "viewRule": "user_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "createRule": "(@request.auth.id != '' && @request.body.user_id = @request.auth.id) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "updateRule": "(user_id = @request.auth.id && @request.body.user_id:changed = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "deleteRule": "@request.auth.role = 'admin'",
        "fields": [
            {"name": "user_id", "type": "text", "required": True, "max": 80},
            {"name": "track_id", "type": "text", "required": True, "max": 40},
            {"name": "mastery_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "misconceptions_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "journal_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "preferences_json", "type": "json", "required": False, "maxSize": 200000},
            {"name": "updated_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_learner_memory_user_track ON learner_memory (user_id, track_id)"
        ],
    },
    {
        "name": "classroom_sessions",
        "type": "base",
        "listRule": "user_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "viewRule": "user_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "createRule": "(@request.auth.id != '' && @request.body.user_id = @request.auth.id) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "updateRule": "(user_id = @request.auth.id && @request.body.user_id:changed = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "deleteRule": "@request.auth.role = 'admin'",
        "fields": [
            {"name": "session_id", "type": "text", "required": True, "max": 80},
            {"name": "user_id", "type": "text", "required": True, "max": 80},
            {"name": "topic", "type": "text", "required": True, "max": 200},
            {
                "name": "pillar_type",
                "type": "select",
                "required": False,
                "maxSelect": 1,
                "values": [
                    "core_required",
                    "elective",
                    "knowledge_frontier",
                    "cross_disciplinary",
                    "case_seminar",
                    "structured_debate",
                    "lab_practicum",
                ],
            },
            {"name": "deck_json", "type": "json", "required": False, "maxSize": 1000000},
            {"name": "transcript_json", "type": "json", "required": False, "maxSize": 1000000},
            {"name": "stance_history_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "voice_enabled", "type": "bool", "required": False},
            {"name": "updated_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_classroom_sessions_session_id ON classroom_sessions (session_id)",
            "CREATE INDEX idx_classroom_sessions_user ON classroom_sessions (user_id)",
        ],
    },
    {
        "name": "uploaded_courses",
        "type": "base",
        "listRule": "status = 'published' || author_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "viewRule": "status = 'published' || author_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "createRule": "(@request.auth.id != '' && @request.body.author_id = @request.auth.id && (@request.body.status = 'draft' || @request.body.status = 'submitted')) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "updateRule": "(author_id = @request.auth.id && status != 'published' && @request.body.status != 'published' && @request.body.author_id:changed = false && @request.body.reviewer_id:changed = false && @request.body.reviewed_at:changed = false && @request.body.published_at:changed = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "deleteRule": "(author_id = @request.auth.id && status = 'draft') || @request.auth.role = 'admin'",
        "fields": [
            {"name": "course_code", "type": "text", "required": True, "max": 48},
            {"name": "author_id", "type": "text", "required": True, "max": 80},
            {"name": "author_name", "type": "text", "required": False, "max": 120},
            {
                "name": "author_role",
                "type": "select",
                "required": False,
                "maxSelect": 1,
                "values": ["kid", "adult", "coach", "mentor", "industry_mentor", "admin"],
            },
            {"name": "title_zh", "type": "text", "required": True, "max": 160},
            {"name": "title_en", "type": "text", "required": False, "max": 160},
            {"name": "summary_zh", "type": "text", "required": False, "max": 1000},
            {"name": "summary_en", "type": "text", "required": False, "max": 1000},
            {
                "name": "pillar_type",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": [
                    "core_required",
                    "elective",
                    "knowledge_frontier",
                    "cross_disciplinary",
                    "case_seminar",
                    "structured_debate",
                    "lab_practicum",
                ],
            },
            {"name": "department_id", "type": "text", "required": True, "max": 20},
            {"name": "age_tracks_json", "type": "json", "required": False, "maxSize": 10000},
            {"name": "difficulty", "type": "number", "required": False, "min": 1, "max": 5},
            {"name": "duration_minutes", "type": "number", "required": False, "min": 1, "max": 360},
            {"name": "video_url", "type": "text", "required": False, "max": 500},
            {"name": "video_filename", "type": "text", "required": False, "max": 160},
            {
                "name": "license",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": [
                    "Original",
                    "MIT",
                    "Apache-2.0",
                    "BSD-3-Clause",
                    "ISC",
                    "CC0-1.0",
                    "CC-BY-3.0",
                    "CC-BY-4.0",
                ],
            },
            {"name": "dco_signed", "type": "bool", "required": False},
            {"name": "raw_outline", "type": "text", "required": False, "max": 50000},
            {"name": "blueprint_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "course_payload_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "readiness_score", "type": "number", "required": False, "min": 0, "max": 100},
            {
                "name": "status",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": ["draft", "submitted", "published", "rejected"],
            },
            {"name": "reviewer_id", "type": "text", "required": False, "max": 80},
            {"name": "review_note", "type": "text", "required": False, "max": 2000},
            {"name": "reviewed_at", "type": "text", "required": False, "max": 64},
            {"name": "published_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_uploaded_courses_course_code ON uploaded_courses (course_code)",
            "CREATE INDEX idx_uploaded_courses_status_pillar_dept ON uploaded_courses (status, pillar_type, department_id)",
            "CREATE INDEX idx_uploaded_courses_author_status ON uploaded_courses (author_id, status)",
        ],
    },
    {
        "name": "course_assignments",
        "type": "base",
        "listRule": "student_id = @request.auth.id || mentor_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "viewRule": "student_id = @request.auth.id || mentor_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "createRule": "@request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "updateRule": "(student_id = @request.auth.id && @request.body.assignment_id:changed = false && @request.body.mentor_id:changed = false && @request.body.student_id:changed = false && @request.body.course_id:changed = false && @request.body.mentor_note:changed = false && @request.body.due_date:changed = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "deleteRule": "@request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "fields": [
            {"name": "assignment_id", "type": "text", "required": True, "max": 80},
            {"name": "mentor_id", "type": "text", "required": True, "max": 80},
            {"name": "mentor_name", "type": "text", "required": False, "max": 120},
            {"name": "student_id", "type": "text", "required": True, "max": 80},
            {"name": "student_name", "type": "text", "required": False, "max": 120},
            {"name": "course_id", "type": "text", "required": True, "max": 80},
            {
                "name": "pillar_type",
                "type": "select",
                "required": False,
                "maxSelect": 1,
                "values": [
                    "core_required",
                    "elective",
                    "knowledge_frontier",
                    "cross_disciplinary",
                    "case_seminar",
                    "structured_debate",
                    "lab_practicum",
                ],
            },
            {
                "name": "status",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": ["assigned", "in_progress", "completed"],
            },
            {"name": "progress_pct", "type": "number", "required": False, "min": 0, "max": 100},
            {"name": "due_date", "type": "text", "required": False, "max": 32},
            {"name": "mentor_note", "type": "text", "required": False, "max": 1000},
            {"name": "student_note", "type": "text", "required": False, "max": 1000},
            {"name": "assigned_at", "type": "text", "required": False, "max": 64},
            {"name": "completed_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_course_assignments_assignment_id ON course_assignments (assignment_id)",
            "CREATE INDEX idx_course_assignments_student_status ON course_assignments (student_id, status)",
            "CREATE INDEX idx_course_assignments_mentor_student ON course_assignments (mentor_id, student_id)",
        ],
    },
    {
        "name": "course_enrollments",
        "type": "base",
        "listRule": "user_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "viewRule": "user_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "createRule": "(@request.auth.id != '' && @request.body.user_id = @request.auth.id) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "updateRule": "(user_id = @request.auth.id && @request.body.enrollment_id:changed = false && @request.body.user_id:changed = false && @request.body.course_id:changed = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "deleteRule": "user_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "fields": [
            {"name": "enrollment_id", "type": "text", "required": True, "max": 80},
            {"name": "user_id", "type": "text", "required": True, "max": 80},
            {"name": "course_id", "type": "text", "required": True, "max": 80},
            {
                "name": "pillar_type",
                "type": "select",
                "required": False,
                "maxSelect": 1,
                "values": [
                    "core_required",
                    "elective",
                    "knowledge_frontier",
                    "cross_disciplinary",
                    "case_seminar",
                    "structured_debate",
                    "lab_practicum",
                ],
            },
            {
                "name": "status",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": ["enrolled", "in_progress", "completed"],
            },
            {"name": "progress_pct", "type": "number", "required": False, "min": 0, "max": 100},
            {"name": "enrolled_at", "type": "text", "required": False, "max": 64},
            {"name": "updated_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_course_enrollments_enrollment_id ON course_enrollments (enrollment_id)",
            "CREATE UNIQUE INDEX idx_course_enrollments_user_course ON course_enrollments (user_id, course_id)",
        ],
    },
    {
        "name": "community_squads",
        "type": "base",
        "listRule": "@request.auth.id != ''",
        "viewRule": "@request.auth.id != ''",
        "createRule": "(@request.auth.id != '' && @request.body.creator_id = @request.auth.id) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "updateRule": "(creator_id = @request.auth.id && @request.body.squad_id:changed = false && @request.body.creator_id:changed = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "deleteRule": "@request.auth.role = 'admin'",
        "fields": [
            {"name": "squad_id", "type": "text", "required": True, "max": 80},
            {"name": "title_zh", "type": "text", "required": True, "max": 160},
            {"name": "title_en", "type": "text", "required": False, "max": 160},
            {
                "name": "pillar_type",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": [
                    "core_required",
                    "elective",
                    "knowledge_frontier",
                    "cross_disciplinary",
                    "case_seminar",
                    "structured_debate",
                    "lab_practicum",
                ],
            },
            {"name": "department_id", "type": "text", "required": True, "max": 20},
            {"name": "target_course_ids_json", "type": "json", "required": False, "maxSize": 100000},
            {"name": "duration_days", "type": "number", "required": False, "min": 1, "max": 180},
            {"name": "goal_zh", "type": "text", "required": False, "max": 1000},
            {"name": "goal_en", "type": "text", "required": False, "max": 1000},
            {"name": "creator_id", "type": "text", "required": True, "max": 80},
            {"name": "creator_name", "type": "text", "required": False, "max": 120},
            {"name": "members_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "checkins_json", "type": "json", "required": False, "maxSize": 1000000},
            {
                "name": "status",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": ["recruiting", "active", "completed", "archived"],
            },
            {"name": "updated_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_community_squads_squad_id ON community_squads (squad_id)",
            "CREATE INDEX idx_community_squads_pillar_dept_status ON community_squads (pillar_type, department_id, status)",
        ],
    },
    {
        "name": "community_posts",
        "type": "base",
        "listRule": "@request.auth.id != ''",
        "viewRule": "@request.auth.id != ''",
        "createRule": "(@request.auth.id != '' && @request.body.author_id = @request.auth.id && @request.body.mentor_verified:isset = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "updateRule": "(author_id = @request.auth.id && @request.body.post_id:changed = false && @request.body.author_id:changed = false && @request.body.post_type:changed = false && @request.body.mentor_verified:changed = false) || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "deleteRule": "author_id = @request.auth.id || @request.auth.role = 'mentor' || @request.auth.role = 'admin'",
        "fields": [
            {"name": "post_id", "type": "text", "required": True, "max": 80},
            {
                "name": "post_type",
                "type": "select",
                "required": True,
                "maxSelect": 1,
                "values": ["checkin_note", "extra_chapter_pr", "qa_help"],
            },
            {"name": "author_id", "type": "text", "required": True, "max": 80},
            {"name": "author_name", "type": "text", "required": False, "max": 120},
            {"name": "author_role", "type": "text", "required": False, "max": 32},
            {
                "name": "pillar_type",
                "type": "select",
                "required": False,
                "maxSelect": 1,
                "values": [
                    "core_required",
                    "elective",
                    "knowledge_frontier",
                    "cross_disciplinary",
                    "case_seminar",
                    "structured_debate",
                    "lab_practicum",
                ],
            },
            {"name": "department_id", "type": "text", "required": False, "max": 20},
            {"name": "course_id", "type": "text", "required": False, "max": 80},
            {"name": "squad_id", "type": "text", "required": False, "max": 80},
            {"name": "title_zh", "type": "text", "required": True, "max": 200},
            {"name": "title_en", "type": "text", "required": False, "max": 200},
            {"name": "body_md", "type": "text", "required": True, "max": 20000},
            {"name": "tags_json", "type": "json", "required": False, "maxSize": 20000},
            {"name": "license", "type": "text", "required": False, "max": 40},
            {"name": "dco_signed", "type": "bool", "required": False},
            {"name": "repro_lines_json", "type": "json", "required": False, "maxSize": 20000},
            {"name": "likes_json", "type": "json", "required": False, "maxSize": 200000},
            {"name": "comments_json", "type": "json", "required": False, "maxSize": 500000},
            {"name": "mentor_verified", "type": "bool", "required": False},
            {"name": "updated_at", "type": "text", "required": False, "max": 64},
        ],
        "indexes": [
            "CREATE UNIQUE INDEX idx_community_posts_post_id ON community_posts (post_id)",
            "CREATE INDEX idx_community_posts_type_pillar ON community_posts (post_type, pillar_type)",
            "CREATE INDEX idx_community_posts_author_type ON community_posts (author_id, post_type)",
        ],
    },
]


def pb_json(base: str, method: str, path: str, body: Any = None, token: str | None = None) -> tuple[int, Any]:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{base.rstrip('/')}{path}", data=data, headers=headers, method=method)
    try:
        with _NO_PROXY_OPENER.open(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        try:
            return exc.code, json.loads(raw) if raw else None
        except Exception:
            return exc.code, raw


def migrate(pb_url: str, admin_email: str, admin_pass: str) -> dict[str, str]:
    st, auth = pb_json(
        pb_url,
        "POST",
        "/api/collections/_superusers/auth-with-password",
        {"identity": admin_email, "password": admin_pass},
    )
    if st != 200 or not isinstance(auth, dict) or not auth.get("token"):
        raise RuntimeError(f"PocketBase superuser login failed: {st} {auth}")
    token = auth["token"]

    st_list, existing = pb_json(pb_url, "GET", "/api/collections?perPage=200", token=token)
    if st_list != 200 or not isinstance(existing, dict):
        raise RuntimeError(f"List collections failed: {st_list} {existing}")
    existing_names = {c.get("name") for c in existing.get("items", []) if isinstance(c, dict)}

    results: dict[str, str] = {}
    for spec in COLLAB_COLLECTIONS:
        name = spec["name"]
        if name in existing_names:
            results[name] = "exists"
            continue
        st_create, created = pb_json(pb_url, "POST", "/api/collections", spec, token=token)
        if st_create not in (200, 201):
            raise RuntimeError(f"Create collection {name} failed: {st_create} {created}")
        results[name] = "created"
    return results


def main() -> int:
    pb_url = os.environ.get("PB_URL", "http://127.0.0.1:8090")
    admin_email = os.environ.get("PB_ADMIN_EMAIL", "tutor-svc@yuandian.local")
    admin_pass = os.environ.get("PB_ADMIN_PASSWORD", "change-me-local")
    res = migrate(pb_url, admin_email, admin_pass)
    print(f"[migrate_collab_collections] done: {json.dumps(res, ensure_ascii=False)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
