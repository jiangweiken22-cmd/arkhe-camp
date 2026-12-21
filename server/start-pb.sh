#!/usr/bin/env bash
set -euo pipefail

# 源点少年工作台 · PocketBase 0.40.6 一键初始化与启动脚本
# 用法：
#   ./server/start-pb.sh              # 初始化（如首次）并在前台运行 PocketBase
#   ./server/start-pb.sh --init-only  # 仅初始化 superuser 并导入 contracts/pb_schema.json

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PB_HOST="${PB_HOST:-127.0.0.1}"
PB_PORT="${PB_PORT:-8090}"
PB_URL="${PB_URL:-http://${PB_HOST}:${PB_PORT}}"
PB_DIR="${PB_DIR:-${ROOT_DIR}/server/pb_data}"
PB_MIGRATIONS_DIR="${PB_MIGRATIONS_DIR:-${ROOT_DIR}/server/pb_migrations}"
PB_HOOKS_DIR="${PB_HOOKS_DIR:-${ROOT_DIR}/server/pb_hooks}"
PB_ADMIN_EMAIL="${PB_ADMIN_EMAIL:-tutor-svc@yuandian.local}"
PB_ADMIN_PASSWORD="${PB_ADMIN_PASSWORD:-change-me-local}"
SCHEMA_FILE="${SCHEMA_FILE:-${ROOT_DIR}/contracts/pb_schema.json}"

if [[ -n "${PB_BIN:-}" ]]; then
  RESOLVED_PB_BIN="${PB_BIN}"
elif [[ -x "${HOME}/.cache/yw-pb/0.40.6/pocketbase" ]]; then
  RESOLVED_PB_BIN="${HOME}/.cache/yw-pb/0.40.6/pocketbase"
elif command -v pocketbase >/dev/null 2>&1; then
  RESOLVED_PB_BIN="$(command -v pocketbase)"
else
  echo "[start-pb] 未找到 pocketbase 0.40.6 二进制，请设置 PB_BIN" >&2
  exit 1
fi

INIT_ONLY=0
IMPORT_SCHEMA_ONLY=0
if [[ "${1:-}" == "--init-only" ]]; then
  INIT_ONLY=1
elif [[ "${1:-}" == "--import-schema-only" ]]; then
  IMPORT_SCHEMA_ONLY=1
fi

mkdir -p "${PB_DIR}" "${PB_MIGRATIONS_DIR}"

if [[ "${IMPORT_SCHEMA_ONLY}" -eq 0 ]]; then
  echo "[start-pb] PB_BIN=${RESOLVED_PB_BIN} ($("${RESOLVED_PB_BIN}" --version))"
  echo "[start-pb] PB_DIR=${PB_DIR}  PB_HOOKS_DIR=${PB_HOOKS_DIR}  ADDR=${PB_HOST}:${PB_PORT}"

  # 幂等创建/更新超级管理员
  "${RESOLVED_PB_BIN}" superuser upsert "${PB_ADMIN_EMAIL}" "${PB_ADMIN_PASSWORD}" --dir="${PB_DIR}"
fi

import_schema() {
  python3 - "${PB_URL}" "${PB_ADMIN_EMAIL}" "${PB_ADMIN_PASSWORD}" "${SCHEMA_FILE}" <<'PY'
import json, sys, time, urllib.error, urllib.request
from pathlib import Path

base, email, pwd, schema_path = sys.argv[1:5]
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def req(method, path, body=None, token=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    r = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    with opener.open(r, timeout=15) as resp:
        raw = resp.read().decode("utf-8")
        return resp.status, (json.loads(raw) if raw else None)

for _ in range(60):
    try:
        st, _ = req("GET", "/api/health")
        if st == 200:
            break
    except Exception:
        time.sleep(0.2)
else:
    raise SystemExit("[start-pb] PocketBase 健康检查超时")

st, auth = req(
    "POST",
    "/api/collections/_superusers/auth-with-password",
    {"identity": email, "password": pwd},
)
token = auth["token"]
collections = json.loads(Path(schema_path).read_text(encoding="utf-8"))
st, _ = req(
    "PUT",
    "/api/collections/import",
    {"collections": collections, "deleteMissing": False},
    token=token,
)
print(f"[start-pb] Schema imported OK (HTTP {st}, {len(collections)} collections)")
PY
}

if [[ "${IMPORT_SCHEMA_ONLY}" -eq 1 ]]; then
  import_schema
  exit 0
fi

if [[ "${INIT_ONLY}" -eq 1 ]]; then
  "${RESOLVED_PB_BIN}" serve \
    --http="${PB_HOST}:${PB_PORT}" \
    --dir="${PB_DIR}" \
    --migrationsDir="${PB_MIGRATIONS_DIR}" \
    --hooksDir="${PB_HOOKS_DIR}" \
    --hooksWatch=false >/tmp/yw-pb-init.log 2>&1 &
  PB_PID=$!
  trap 'kill "${PB_PID}" >/dev/null 2>&1 || true' EXIT
  import_schema
  kill "${PB_PID}" >/dev/null 2>&1 || true
  wait "${PB_PID}" >/dev/null 2>&1 || true
  exit 0
fi

# 后台短暂导入 Schema（若需首次建表），主进程保留在前台
(
  sleep 0.5
  import_schema || true
) &

exec "${RESOLVED_PB_BIN}" serve \
  --http="${PB_HOST}:${PB_PORT}" \
  --dir="${PB_DIR}" \
  --migrationsDir="${PB_MIGRATIONS_DIR}" \
  --hooksDir="${PB_HOOKS_DIR}" \
  --hooksWatch=false
