#!/usr/bin/env bash
set -euo pipefail

# 源点少年工作台 · 本机全栈联调一键启动脚本（PocketBase 0.40.6 + tutor/ + 可选 web/）
# 所有服务地址与模型参数遵循 contracts/README.md 环境变量约定（无 TTS）。

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

export PB_HOST="${PB_HOST:-127.0.0.1}"
export PB_PORT="${PB_PORT:-8090}"
export PB_URL="${PB_URL:-http://${PB_HOST}:${PB_PORT}}"
export PB_DIR="${PB_DIR:-${ROOT_DIR}/server/pb_data}"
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
export CORS_ORIGIN="${CORS_ORIGIN:-http://127.0.0.1:5173}"
export PROMPTS_DIR="${PROMPTS_DIR:-${ROOT_DIR}/tutor/prompts}"

SKIP_SEED="${SKIP_SEED:-0}"
START_WEB="${START_WEB:-0}"

PIDS=()
cleanup() {
  echo ""
  echo "[dev-up] 正在关闭本机服务..."
  for pid in "${PIDS[@]:-}"; do
    kill "${pid}" >/dev/null 2>&1 || true
  done
  wait >/dev/null 2>&1 || true
  echo "[dev-up] 已退出。"
}
trap cleanup EXIT INT TERM

# 1. 启动 PocketBase
"${ROOT_DIR}/server/start-pb.sh" &
PIDS+=($!)

echo "[dev-up] 等待 PocketBase (${PB_URL}) 就绪..."
python3 - "${PB_URL}" <<'PY'
import sys, time, urllib.request
base = sys.argv[1]
for _ in range(80):
    try:
        with urllib.request.urlopen(base + "/api/health", timeout=2) as r:
            if r.status == 200:
                sys.exit(0)
    except Exception:
        time.sleep(0.2)
raise SystemExit("[dev-up] PocketBase 启动超时")
PY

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

# 3. 编译并启动独立 Node/TS 导师服务 tutor/
if [[ ! -d "${ROOT_DIR}/tutor/dist" ]]; then
  (cd "${ROOT_DIR}/tutor" && npm run build)
fi
(cd "${ROOT_DIR}/tutor" && node dist/tutor/src/index.js) &
PIDS+=($!)

echo "[dev-up] 等待导师服务 (http://${TUTOR_HOST}:${TUTOR_PORT}/health) 就绪..."
python3 - "http://${TUTOR_HOST}:${TUTOR_PORT}" <<'PY'
import sys, time, urllib.request
base = sys.argv[1]
for _ in range(60):
    try:
        with urllib.request.urlopen(base + "/health", timeout=2) as r:
            if r.status == 200:
                print("[dev-up] tutor health:", r.read().decode("utf-8"))
                sys.exit(0)
    except Exception:
        time.sleep(0.2)
raise SystemExit("[dev-up] tutor 启动超时")
PY

# 4. 预留前台 web/ 联调启动（如已安装依赖且设置 START_WEB=1）
if [[ "${START_WEB}" == "1" && -f "${ROOT_DIR}/web/package.json" ]]; then
  echo "[dev-up] 启动前台 web/ ..."
  (cd "${ROOT_DIR}/web" && npm run dev) &
  PIDS+=($!)
fi

echo "============================================================"
echo " 源点少年工作台 · 本机开发服务已就绪"
echo "   PocketBase : ${PB_URL}  (Admin UI: ${PB_URL}/_/)"
echo "   Tutor API  : http://${TUTOR_HOST}:${TUTOR_PORT}"
echo "   TTS 朗读   : 已禁用 (capabilities.tts = false)"
echo " 按 Ctrl+C 停止全部进程"
echo "============================================================"

wait
