# ArkheCamp 远程容器与自动 HTTPS 部署指南

本文档说明如何通过 `docker-compose.remote.yml` 与 Caddy 反向代理，将 ArkheCamp 工作台（PocketBase 0.40.6 + Tutor API + Web 前端）一键部署到云主机，并启用自动 HTTPS 证书与公开分享链接。

## 1. 环境准备

- Linux 云主机（推荐 2 vCPU / 4 GB RAM 及以上）
- 已安装 Docker Engine 24+ 与 Docker Compose v2
- 已将目标域名（例如 `camp.example.com`）的 `A` / `AAAA` 记录解析至服务器公网 IP，并放行 `80/tcp` 与 `443/tcp`

## 2. 配置环境变量

复制 `deploy/.env.remote.example` 为仓库根目录的 `.env`，并按生产要求修改敏感配置（切勿将 `.env` 提交至 Git）：

```bash
cp deploy/.env.remote.example .env
```

关键生产变量说明：

| 变量名 | 说明 | 示例 |
| :--- | :--- | :--- |
| `APP_DOMAIN` | 绑定域名（Caddy 自动申请并续签 TLS 证书） | `camp.example.com` |
| `PUBLIC_BASE_URL` | 生成 72h 受访者回执链接与公开只读作品分享链接的根地址 | `https://camp.example.com` |
| `CORS_ORIGIN` | 允许跨域访问的前端源地址 | `https://camp.example.com` |
| `PB_ADMIN_EMAIL` | PocketBase 超级管理员邮箱 | `admin@example.com` |
| `PB_ADMIN_PASSWORD` | 强口令（生产环境务必替换默认占位符） | `<strong-password>` |
| `LLM_MODE` | 模型运行模式：`auto` / `live` / `deterministic` | `auto` |
| `LLM_BASE_URL` | OpenAI 兼容模型网关地址 | `https://api.deepseek.com/v1` |
| `LLM_API_KEY` | 模型网关密钥（不填时自动运行内置确定性引擎） | `<api-key>` |
| `VISION_MODEL` | 多模态视觉模型名（启用手绘草图真识图 `/build/sketch-to-layout`） | `qwen-vl-max` |
| `ARKHEOS_BASE_URL` | 可选：外部 ArkheOS 盲审服务基地址（未填时自动导出标准 JSON 包） | `https://arkheos.example.com` |
| `ARKHEOS_API_TOKEN` | 可选：与 ArkheOS 双向鉴权令牌 | `<bridge-token>` |

> 提示：前端容器默认以同域路径 `/pb` 与 `/api/tutor` 反向代理通信，避免浏览器混合内容与跨域问题。

## 3. 一键启动服务

```bash
docker compose -f docker-compose.remote.yml up -d --build
```

查看运行状态与健康检查：

```bash
docker compose -f docker-compose.remote.yml ps
curl -sS "https://${APP_DOMAIN}/health"
```

预期 `GET /health` 返回 `capabilities.explain_code: true`、`capabilities.sketch_to_layout: true` 与 `capabilities.tts: false`。

## 4. 首次初始化 Schema 与内容库导入

服务健康后，执行 Schema 幂等导入、全量内容库校验导入与初始角色准备：

```bash
# 1. 导入 21 个 PocketBase 核心集合定义与实时协作房间集合
PB_URL="https://${APP_DOMAIN}/pb" ./server/start-pb.sh --import-schema-only
PB_URL="https://${APP_DOMAIN}/pb" PB_ADMIN_EMAIL="${PB_ADMIN_EMAIL}" PB_ADMIN_PASSWORD="${PB_ADMIN_PASSWORD}" \
  python3 server/migrate_collab_collections.py

# 2. 校验并幂等导入 content/ 全量课程资产（所有资产默认以 reviewed 态入库，由导师审定发布）
python3 server/import_content.py \
  --pb-url "https://${APP_DOMAIN}/pb" \
  --admin-email "${PB_ADMIN_EMAIL}" \
  --admin-password "${PB_ADMIN_PASSWORD}" \
  --content-dir content \
  --strict
```

## 5. 数据备份与升级维护

- **数据卷持久化**：PocketBase 数据库与附件位于命名卷 `pb_data`，Caddy 证书位于 `caddy_data`。建议每日定时备份 `/pb/pb_data`。
- **零停机更新**：拉取新代码后重新执行 `docker compose -f docker-compose.remote.yml up -d --build`，新镜像构建完成后平滑替换容器。
- **安全核查**：`/rsi/*` 管理接口强制要求 `mentor` 或 `admin` 角色的 PocketBase Bearer Token，匿名及普通学员请求一律返回 `401`/`403`。
