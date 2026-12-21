#!/usr/bin/env bash
set -euo pipefail

# 源点少年工作台 · 本机单命令全栈三进程一键启动脚本
# 同时拉起：PocketBase 0.40.6 (8090) + Node/TS 导师服务 tutor/ (8787) + Vite 前台 web/ (5173)
# 所有服务地址与模型参数遵循 contracts/README.md 环境变量约定（无 TTS）。

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# 若仓库根目录存在 .env，则按不覆盖已显式导出环境变量的方式加载（零密钥硬编码）
if [[ -f "${ROOT_DIR}/.env" ]]; then
  while IFS= read -r raw_line || [[ -n "${raw_line}" ]]; do
    line="${raw_line#"${raw_line%%[![:space:]]*}"}"
    [[ -z "${line}" || "${line}" == \#* ]] && continue
    line="${line#export }"
    [[ "${line}" != *=* ]] && continue
    key="${line%%=*}"
    val="${line#*=}"
    key="${key%"${key##*[![:space:]]}"}"
    val="${val#"${val%%[![:space:]]*}"}"
    val="${val%"${val##*[![:space:]]}"}"
    if [[ "${val}" == \"*\" && "${val}" == *\" ]]; then
      val="${val:1:${#val}-2}"
    elif [[ "${val}" == \'*\' && "${val}" == *\' ]]; then
      val="${val:1:${#val}-2}"
    fi
    if [[ "${key}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && [[ -z "${!key+x}" ]]; then
      export "${key}=${val}"
    fi
  done < "${ROOT_DIR}/.env"
fi

export PB_HOST="${PB_HOST:-127.0.0.1}"
export PB_PORT="${PB_PORT:-8090}"
export PB_URL="${PB_URL:-http://${PB_HOST}:${PB_PORT}}"
export PB_DIR="${PB_DIR:-${ROOT_DIR}/server/pb_data}"
export PB_MIGRATIONS_DIR="${PB_MIGRATIONS_DIR:-${ROOT_DIR}/server/pb_migrations}"
export PB_HOOKS_DIR="${PB_HOOKS_DIR:-${ROOT_DIR}/server/pb_hooks}"
export PB_ADMIN_EMAIL="${PB_ADMIN_EMAIL:-tutor-svc@yuandian.local}"
export PB_ADMIN_PASSWORD="${PB_ADMIN_PASSWORD:-change-me-local}"

export LITELLM_BASE_URL="${LITELLM_BASE_URL:-http://127.0.0.1:4000}"
export LITELLM_API_KEY="${LITELLM_API_KEY:-}"
export TEXT_MODEL="${TEXT_MODEL:-deepseek-chat}"
export VISION_MODEL="${VISION_MODEL:-qwen-vl-max}"
export ASR_MODEL="${ASR_MODEL:-paraformer-v2}"
export JUDGE_MODEL="${JUDGE_MODEL:-claude-sonnet}"

export TUTOR_HOST="${TUTOR_HOST:-127.0.0.1}"
export TUTOR_PORT="${TUTOR_PORT:-8787}"
export WEB_HOST="${WEB_HOST:-127.0.0.1}"
export WEB_PORT="${WEB_PORT:-${VITE_PORT:-5173}}"
export CORS_ORIGIN="${CORS_ORIGIN:-http://${WEB_HOST}:${WEB_PORT},http://localhost:${WEB_PORT}}"
export PROMPTS_DIR="${PROMPTS_DIR:-${ROOT_DIR}/tutor/prompts}"

export VITE_PB_URL="${VITE_PB_URL:-${PB_URL}}"
export VITE_TUTOR_URL="${VITE_TUTOR_URL:-http://${TUTOR_HOST}:${TUTOR_PORT}}"

SKIP_SEED="${SKIP_SEED:-0}"
START_WEB="${START_WEB:-1}"

PIDS=()
CLEANED_UP=0
kill_tree() {
  local sig="$1"
  local parent="$2"
  local child
  for child in $(pgrep -P "${parent}" 2>/dev/null || true); do
    kill_tree "${sig}" "${child}"
  done
  if kill -0 "${parent}" >/dev/null 2>&1; then
    kill "-${sig}" "${parent}" >/dev/null 2>&1 || true
  fi
}

cleanup() {
  if [[ "${CLEANED_UP}" == "1" ]]; then
    return
  fi
  CLEANED_UP=1
  echo ""
  echo "[dev-up] 正在优雅关闭全栈三进程..."
  for pid in "${PIDS[@]:-}"; do
    if [[ -n "${pid}" ]]; then
      kill_tree TERM "${pid}"
    fi
  done
  sleep 0.6
  for pid in "${PIDS[@]:-}"; do
    if [[ -n "${pid}" ]]; then
      kill_tree KILL "${pid}"
    fi
  done
  wait >/dev/null 2>&1 || true
  echo "[dev-up] 全部进程已退出。"
}
trap cleanup EXIT INT TERM

wait_http() {
  local url="$1"
  local label="$2"
  local max_tries="${3:-80}"
  python3 - "${url}" "${label}" "${max_tries}" <<'PY'
import sys, time, urllib.request
url, label, tries = sys.argv[1], sys.argv[2], int(sys.argv[3])
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
for _ in range(tries):
    try:
        with opener.open(url, timeout=2) as r:
            if 200 <= r.status < 400:
                body = r.read().decode("utf-8", errors="ignore").strip()
                if len(body) <= 240:
                    print(f"[dev-up] {label} 就绪: {url} ({body})")
                else:
                    print(f"[dev-up] {label} 就绪: {url} (HTTP {r.status})")
                sys.exit(0)
    except Exception:
        time.sleep(0.25)
raise SystemExit(f"[dev-up] {label} 启动超时: {url}")
PY
}

# 1. 启动 PocketBase 0.40.6 (8090) 并同步完成 Schema 幂等导入（消除首次冷启动竞态）
"${ROOT_DIR}/server/start-pb.sh" &
PIDS+=($!)
echo "[dev-up] 等待 PocketBase (${PB_URL}) 就绪..."
wait_http "${PB_URL}/api/health" "PocketBase" 80
"${ROOT_DIR}/server/start-pb.sh" --import-schema-only
python3 "${ROOT_DIR}/server/migrate_collab_collections.py"

# 2. 导入 Schema、内容与种子数据（幂等）
if [[ "${SKIP_SEED}" != "1" ]]; then
  python3 "${ROOT_DIR}/server/import_content.py" \
    --pb-url "${PB_URL}" \
    --admin-email "${PB_ADMIN_EMAIL}" \
    --admin-password "${PB_ADMIN_PASSWORD}" \
    --content-dir "${ROOT_DIR}/content" \
    --strict
  python3 "${ROOT_DIR}/server/seed.py" \
    --pb-url "${PB_URL}" \
    --admin-email "${PB_ADMIN_EMAIL}" \
    --admin-password "${PB_ADMIN_PASSWORD}"
fi

# 3. 编译并启动独立 Node/TS 导师服务 tutor/ (8787)
(cd "${ROOT_DIR}/tutor" && npm run build >/dev/null)
(cd "${ROOT_DIR}/tutor" && exec node dist/tutor/src/index.js) &
PIDS+=($!)
echo "[dev-up] 等待导师服务 (http://${TUTOR_HOST}:${TUTOR_PORT}/health) 就绪..."
wait_http "http://${TUTOR_HOST}:${TUTOR_PORT}/health" "Tutor API" 60

# 4. 启动前台 web/ (5173)
if [[ "${START_WEB}" == "1" && -f "${ROOT_DIR}/web/package.json" ]]; then
  if [[ ! -d "${ROOT_DIR}/web/node_modules" ]]; then
    echo "[dev-up] 首次检测到 web/node_modules 缺失，正在执行 npm install..."
    (cd "${ROOT_DIR}/web" && npm install --no-audit --no-fund)
  fi
  echo "[dev-up] 启动前台 web/ (http://${WEB_HOST}:${WEB_PORT}) ..."
  (cd "${ROOT_DIR}/web" && exec ./node_modules/.bin/vite --host "${WEB_HOST}" --port "${WEB_PORT}" --strictPort) &
  PIDS+=($!)
  wait_http "http://${WEB_HOST}:${WEB_PORT}/" "Web UI" 80
fi

echo "============================================================"
echo " 源点少年工作台 · 全栈三进程已就绪"
echo "   Web UI     : http://${WEB_HOST}:${WEB_PORT}"
echo "   PocketBase : ${PB_URL}  (Admin UI: ${PB_URL}/_/)"
echo "   Tutor API  : http://${TUTOR_HOST}:${TUTOR_PORT}"
echo "   TTS 朗读   : 已禁用 (capabilities.tts = false)"
echo " 按 Ctrl+C 优雅停止全部三进程"
echo "============================================================"

wait
