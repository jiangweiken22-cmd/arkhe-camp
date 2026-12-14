# 导师服务接口契约（tutor-api · D0–D6 + C.5 v0.2.0）

> 对应 `docs/plan.md` §2、§3、§5、§6、§10、§11.6，`docs/content-format.md` §0–§7，`docs/station-2-spec.md` §6、§8，`docs/d6-upgrade-spec.md`。
> TypeScript 类型与纯校验/计分函数定义见同目录 [`tutor-api.ts`](./tutor-api.ts)。
> **2026-12-14 C.5 解冻决议**：已落地「多消费者分身试卖沙盘」接口（`POST /panel/simulate`、`POST /panel/calibrate`）及 PocketBase `panel_runs` 集合；模拟结果永远标记 `is_simulated: true, evidence_eligible: false`，严禁写入 `evidence` 集合。

## 1. 服务定位与运行约束

- **独立进程**：`tutor/` 为独立 Node/TS 服务，负责 PocketBase 鉴权、加载已发布内容与版本化提示词、调用 LiteLLM 模型网关、执行服务端规则裁决并写回 PocketBase。
- **模型能力边界**：仅挂载文字（`TEXT_MODEL`）、多模态看图（`VISION_MODEL`）、语音转文字（`ASR_MODEL`）；**严禁挂载 TTS**，`/health` 中 `capabilities.tts` 固定返回 `false`。
- **内容发布门槛**：仅读取 `content_items` 中 `status = "published"` 的 `card` / `rubric` / `template` / `hints` / `role` / `lecture` / `range`。
- **绝对证据纪律**：练习场陪练、真人分身对话与造物台模拟记录统属练习性质（`practice_transcript`），永远不得写入正式 `evidence`（PocketBase 返回 `400`，导师服务返回 `422 PRACTICE_NOT_EVIDENCE`）。

---

## 2. 鉴权约定

- 无需鉴权接口：`GET /health`、公开受访者回执页接口 `GET /receipts/:token`（及 `/api/tutor/receipts/:token`）、`POST /receipts/:token`（及 `/api/tutor/receipts/:token`）。
- 其余接口均须携带 `Authorization: Bearer <pocketbase_user_token>`，并由服务端核验资源归属（跨孩子访问返回 `403 FORBIDDEN`）。

---

## 3. 核心接口清单（D0–D5 + D6）

### 3.1 基础与 D0–D5 接口

| 方法与路径 | 说明 |
|---|---|
| `GET /health` | 健康检查（`capabilities.tts === false`） |
| `POST /api/tutor/explain` | 讲解模式（SSE；剥离 `@@meta`；校验 `[[card:<id>]]` 与逐级提示） |
| `GET /api/tutor/proactive-check` | 橙/红灯主动提示触发检查 |
| `POST /api/tutor/roleplay/start` | 开始陪练；若角色含 D6 `stance`，初始化 `current_stance = stance.initial` |
| `POST /api/tutor/roleplay/turn` | 陪练对话（SSE）；新增 D6 **反讨好 `stance` 服务端权威裁决**：先判 `locks`（命中 `pitch/leading/pressure/flattery` 即冻结或降档，忽略模型 `stance_claim`），再判 `keys`（`fixed` 查 `requires_fact_ids`，`generated` 查已解锁事实类别覆盖 `requires_categories`），受 `ceiling_without_evidence` 上限约束；模型与服务端不一致时以服务端为准并记录 `stance_mismatch` |
| `POST /api/tutor/roleplay/end` | 结束陪练与复盘；返回 `stance_curve[]`（每轮态度折线数据与触发标注） |
| `POST /api/tutor/preview` | 评审预演（单版本限 1 次 `409 PREVIEW_ALREADY_USED`；拦截 `practice_transcript` `422`；**D6 §B.4 生效**：无已确认回执且无导师豁免时，各维证据分封顶为 1 分） |
| `POST /api/tutor/transcribe` | 语音转文字（仅 ASR，无 TTS） |
| `GET /api/mentor/stuck-queue` | 导师台卡住分队列 |
| `GET /api/mentor/takeover/:projectId` | 导师 2 秒接手上下文包 |

---

### 3.2 D6 模块 B：受访者 72h 一次性二维码回执

同时支持 `/receipts...` 与 `/api/tutor/receipts...` 两种路径前缀：

1. **`POST /receipts`**（或 `POST /api/tutor/receipts`，需孩子登录）：
   - 请求：`{ "evidence_id": "<id>", "expires_in_hours"?: 72 }`
   - 流程：校验 `evidence` 归属本人；生成高熵一次性令牌，仅把 `sha256(token)` 写入 `receipts.token_hash`（72 小时有效，`status = "pending"`），同步将 `evidence.receipt_status` 置为 `"pending"`。
   - 响应：`CreateReceiptResponse`（返回 `token`、`public_path: "/receipt/<token>"`、`expires_at`）。
2. **`GET /receipts/:token`**（或 `GET /api/tutor/receipts/:token`，免登录公开）：
   - 按 `sha256(token)` 查 `receipts`。不存在返回 `404 NOT_FOUND`；过期返回 `410 RECEIPT_EXPIRED`；已核销返回 `already_submitted: true`（或提交时返回 `409 RECEIPT_ALREADY_USED`）。
   - 返回 `PublicReceiptView`（仅暴露孩子昵称、项目名、被引用的原话与说话人代号）。
3. **`POST /receipts/:token`**（或 `POST /api/tutor/receipts/:token`，免登录公开核销）：
   - 请求：`{ "confirmed": true | false, "respondent_quote"?: "≤60字", "want_score"?: 1..5, "device_hint"?: "..." }`
   - 防作弊硬规则（`d6-upgrade-spec.md` §B.3）：
     - 若请求携带孩子本人的登录 Bearer Token（自确认），直接拒绝返回 **`403 SELF_CONFIRM_FORBIDDEN`**；
     - 已过期返回 **`410 RECEIPT_EXPIRED`**（并更新状态为 `expired`）；
     - 重复核销返回 **`409 RECEIPT_ALREADY_USED`**；
     - 同一 `device_hint` 在 24 小时内确认同一孩子的回执超过 2 条（即第 3 条起），标记 `suspicious: true` 且 `status = "suspicious"`，供导师台高亮复核；
     - 正常确认落库 `confirmed` / `denied`，并回写关联 `evidence` 的 `receipt_status`、`receipt_quote`、`receipt_want_score`。

---

### 3.3 D6 模块 C.1–C.4：真人分身 `twins` 与预测校准 `predictions`（不含 C.5）

同时支持 `/twins...`、`/predictions...` 与 `/api/tutor/twins...`、`/api/tutor/predictions...`：

1. **`POST /twins`**（需登录）：
   - 基于孩子 ② 站真实访谈原话（含回执原话）生成 1v1 真人分身，返回 `TwinSummaryResponse`（含 `persona_label`、`quotes[]`、`facts[]`、`unknowns[]`、`practice_only: true`）。
2. **`POST /twins/:id/chat`**（需登录）：
   - 请求：`{ "message": "..." }`
   - 严格遵循 `prompt-twin@0.1.0` 与 Stanford `genagents` 锚定纪律：
     - 原话与已回填实测未覆盖的问题，固定返回 **`"这个你得去问真的他"`**，并自动将问题追加写入 `twins.to_ask_list`；
     - 若模型输出 `@@meta.cites` 为空或引用不存在编号，服务端强制作废回复并替换为 `"这个你得去问真的他"`（`invalid_cites_rejected: true`）；
     - 同时受 A 模块反讨好 `stance` 状态机约束；
     - 响应恒标 `practice_only: true`、`evidence_type: "practice_transcript"`，永不可作为量规证据。
3. **`POST /predictions`**（需登录）：
   - 创建针对指定分身的 ③/④ 站预测项列表（`type ∈ {stuck_point, want, quote_guess, pay}`，`confidence ∈ {0.5, 0.7, 0.9}`）。
4. **`PATCH /predictions/:id`**（需登录）：
   - 锁定前允许修改 `items`；**一旦锁定，再次修改必须返回 `409 PREDICTION_LOCKED`**（PocketBase 钩子层与导师服务层双保险均为 `409`）。
5. **`POST /predictions/:id/lock`**（需登录）：
   - 锁定预测并写入 `locked = true`、`locked_at = now`（已锁定再次调用幂等或返回锁定态）。
6. **`POST /predictions/:id/actual`**（需登录）：
   - 要求预测已锁定；回填 ④ 站真人实测结果（或关联受访者回执的 `want_score`），服务端运行 `computePredictionCalibration` 计算 Brier 分数、评分类误差、综合准确度与过度自信指数（`quote_guess` 不计分），并将新实测原话增量写回对应 `twins.quotes[]`。

---

### 3.4 D6 模块 D：AI 造物台 `build/generate` & `build/exam`

同时支持 `/build/...` 与 `/api/tutor/build/...`：

1. **`POST /build/generate`**（需登录）：
   - 支撑造物台五个区：`prompt_blocks`（拼提示词）、`ab_compare`（对照实验）、`prototype`（造原型：支持受控单页 HTML/SVG 生成与草图两步看图 `layout_json -> html`）、`exam`（写考卷草稿）、`tool_card`（仅 `senior` 开放；`junior` 请求返回 `403 TOOL_NOT_ALLOWED_FOR_TRACK`，内置 `calculator` / `check_inventory` / `save_record` 三个纯内存模拟工具，支持错误参数排错训练）。
   - **安全红线**：`prototype` 输出的 HTML 经 `validateBuildHtml` 100% 校验并注入严苛 CSP，任何外链脚本/样式、`fetch`/`XMLHttpRequest`/`WebSocket` 或 `localStorage` 之外的存储访问均返回 **`422 UNSAFE_BUILD_OUTPUT`**。
   - 每次生成按版本递增写入 PocketBase `builds` 集合（含 `parent` 版本树指针）。
2. **`POST /build/exam`**（需登录）：
   - 用孩子编写的考题逐题测试孩子拼出的提示词（senior 档支持关键词/拒答自动判定）；若指定 `range_id`（6 个内置或已发布故障靶场，junior 开放前 3 个、senior 全开），同步测试 `broken_prompt` 并判定考卷是否抓到毛病（`fault_caught`）以及修复后是否通关（`range_cleared`）。

---

### 3.5 C.5 多消费者分身试卖沙盘（`panel/simulate` & `panel/calibrate`）

同时支持 `/panel/...` 与 `/api/tutor/panel/...`：

1. **`POST /panel/simulate`**（需登录）：
   - 请求：`PanelSimulateRequest`；响应：`PanelSimulateResponse`（恒含 `is_simulated: true, evidence_eligible: false`）。
   - 反代写门禁：`offer_summary` 为空、去空白后 `< 6` 字或包含代写方案指令时，返回 `ok: true, refused_ghostwrite: true, personas: []` 及温和引导 `coach_prompt`。
   - 多轴配额抽样（TinyTroupe）：`junior` 固定 8 位（覆盖 4 类典型人群）、`senior` 固定 12 位（覆盖 6 类分层维度），支持混入最多 2 位 `real_twins`（`source: "real_twin_anchor"`，严格贴合原话不越界编造），基于输入哈希确定性可复现。
   - SSR 自由文本优先映射：先生成口语化 `gut_reaction` 与 `concrete_objection`，再通过语态锚点与预算比值映射 `intent_tier` / `try_prob` / `pay_prob` / `price_curve` / `price_cliff`；无实证裸吹方案硬封顶 `simulated_pay_rate <= 45`，`top_objections >= 2`。
2. **`POST /panel/calibrate`**（需登录）：
   - 请求：`PanelCalibrateRequest`；响应：`PanelCalibrateResponse`。
   - 校验 `real_tested_count >= 1`、`0 <= real_try_count, real_pay_count <= real_tested_count` 等，非法返回 `400 VALIDATION_ERROR`。
   - 计算真人实测转化率、孩子/AI 与真人偏差，以弱先验 + 真人实测样本（含回执加权）贝叶斯更新 `calibrated_price_curve`（单调非递增）；满足 `real_tested_count >= 3` 且具备已核验回执 / `|ai_vs_real_gap| >= 15` / 真实拒绝原话之一时解锁「现实破壁者 · 真人实测校准完成」。

---

## 4. 错误码规范

| HTTP | 错误码 | 说明 |
|---|---|---|
| 401 | `UNAUTHORIZED` | 缺少或无效的 PocketBase Bearer 令牌 |
| 403 | `FORBIDDEN` | 跨孩子越权访问 |
| 403 | `SELF_CONFIRM_FORBIDDEN` | 孩子登录设备试图确认自己的受访者回执 |
| 403 | `TOOL_NOT_ALLOWED_FOR_TRACK` | junior 档试图调用 senior 专属区（如 `造物台·工具卡` 或后 3 个靶场） |
| 404 | `NOT_FOUND` | 资源或回执令牌不存在 |
| 400 | `VALIDATION_ERROR` | 请求参数不合法 |
| 409 | `PREVIEW_ALREADY_USED` | 同一作品版本重复触发评审预演 |
| 409 | `RECEIPT_ALREADY_USED` | 一次性受访者回执已被核销，禁止重复提交 |
| 409 | `PREDICTION_LOCKED` | 预测已锁定，锁定后禁止篡改 |
| 409 | `SESSION_ENDED` | 向已结束的陪练会话发送消息 |
| 409 | `CONTENT_NOT_PUBLISHED` | 目标站/档内容尚未经真人导师发布 |
| 410 | `RECEIPT_EXPIRED` | 受访者回执已超过 72 小时有效期 |
| 422 | `PRACTICE_NOT_EVIDENCE` | 试图将陪练/分身/模拟记录（`practice_transcript`）作为证据提交 |
| 422 | `UNSAFE_BUILD_OUTPUT` | 造物台生成的 HTML 含外链脚本、网络请求或违规存储 |
| 429 | `QUOTA_EXCEEDED` | 当日模型额度已用尽 |
| 503 | `MODEL_UNAVAILABLE` | 上游 LiteLLM 不可用 |
| 502 | `MODEL_OUTPUT_INVALID` | 模型输出损坏 |
| 500 | `INTERNAL_ERROR` | 服务端内部错误 |
