#!/usr/bin/env python3
"""ArkheCamp D13 · PocketBase 协作集合增量迁移脚本（幂等、零破坏）。

为 PocketBase 增量添加两个协作集合（不修改 contracts/pb_schema.json）：
  1. `collab_rooms`: 持久化项目协作白板房间元信息、6 位邀请码、最后快照时间；
  2. `project_members`: 2–4 人协作小队成员表（支持 student / adult / mentor 角色）。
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
