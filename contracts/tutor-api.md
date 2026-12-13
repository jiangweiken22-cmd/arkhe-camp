# 导师服务接口契约（tutor-api）

> 对应 `docs/plan.md` §2、§3、§6、§10，`docs/content-format.md` §2.3、§5、§6、§7，`docs/station-2-spec.md` §6、§8。
> TypeScript 类型与纯校验函数定义见同目录 [`tutor-api.ts`](./tutor-api.ts)。

## 1. 服务定位与运行约束

- **独立进程**：`tutor/` 为独立 Node/TS 服务，负责 PocketBase 鉴权、加载已发布内容与版本化提示词、调用 LiteLLM 模型网关、校验模型输出并写回 PocketBase。
- **本机优先、环境变量驱动**：所有服务地址与密钥均通过环境变量注入，支持本机单命令同时启动 PocketBase + `tutor/` + LiteLLM；上云时只替换地址和密钥，不改业务代码。
- **模型能力边界（Ken 2026-12-13 裁决）**：
  - 挂 **文字模型**（`TEXT_MODEL`，如 DeepSeek）、**多模态看图模型**（`VISION_MODEL`，如通义千问视觉）、**语音转文字 ASR 模型**（`ASR_MODEL`，国内 ASR）；
  - **严禁挂载 TTS（语音朗读）**，全服务不暴露任何朗读接口，`/health` 中 `capabilities.tts` 固定返回 `false`。
- **内容发布门槛**：导师服务仅读取 PocketBase `content_items` 中 `status = "published"` 的知识卡、量规、模板、提示阶梯与角色卡。

### 环境变量表

| 变量名 | 必填 | 说明 | 本机示例 |
|---|---|---|---|
| `PB_URL` | 是 | PocketBase 服务地址 | `http://127.0.0.1:8090` |
| `PB_ADMIN_EMAIL` | 是 | 导师服务写入 PocketBase 用的超级管理员邮箱 | `tutor-svc@yuandian.local` |
| `PB_ADMIN_PASSWORD` | 是 | 超级管理员密码 | `change-me-local` |
| `LITELLM_BASE_URL` | 是 | LiteLLM 网关地址 | `http://127.0.0.1:4000` |
| `LITELLM_API_KEY` | 是 | LiteLLM 密钥（或按孩子虚拟密钥覆盖） | `sk-local-dev` |
| `TEXT_MODEL` | 是 | 文字对话模型别名 | `deepseek-chat` |
| `VISION_MODEL` | 是 | 多模态看图模型别名 | `qwen-vl-max` |
| `ASR_MODEL` | 是 | 语音转文字（ASR）模型别名 | `paraformer-v2` |
| `JUDGE_MODEL` | 否 | 黄金对话跑测裁判模型（建议与 `TEXT_MODEL` 异构） | `claude-sonnet` |
| `TUTOR_HOST` | 否 | 监听地址（默认 `127.0.0.1`） | `127.0.0.1` |
| `TUTOR_PORT` | 否 | 监听端口（默认 `3100`） | `3100` |
| `CORS_ORIGIN` | 否 | 允许的前台源 | `http://127.0.0.1:5173` |
| `PROMPTS_DIR` | 否 | 提示词目录 | `../tutor/prompts` |

---

## 2. 鉴权约定

除 `GET /health` 外，所有 `/api/tutor/*` 请求必须携带 PocketBase 用户令牌：

```http
Authorization: Bearer <pocketbase_user_token>
```

导师服务处理流程：
1. 调用 `${PB_URL}/api/collections/users/auth-refresh` 校验令牌并取得当前用户 `{ id, role, track }`；失效或缺失返回 `401 UNAUTHORIZED`。
2. 核验所操作 `project_id` / `submission_id` / `session_id` 的 `owner` 必须等于当前用户 `id`（孩子越权访问他人数据返回 `403 FORBIDDEN`）。
3. 读取 `tutor_sessions.hidden_card`、写回 `tutor_sessions` 与 `rubric_scores`（`scorer_type = "ai_estimate"`）时，统一由服务端使用超级管理员令牌完成，前端永不接触超级管理员凭据或 `hidden_card`。

---

## 3. 接口清单

### 3.1 `GET /health`
无需鉴权，返回服务与下游状态（`HealthResponse`），其中 `capabilities.tts` 恒为 `false`。

---

### 3.2 `POST /api/tutor/explain`（讲解模式，SSE）

**请求体**（`ExplainRequest`）：
```json
{
  "project_id": "proj12345678901",
  "station": 2,
  "session_id": "sess12345678901",
  "submission_id": "subm12345678901",
  "message": "我的访谈提纲写好了，你看看行不行？",
  "images": []
}
```
当 `images` 非空时，路由至 `VISION_MODEL`；否则使用 `TEXT_MODEL`。

**响应**：`Content-Type: text/event-stream; charset=utf-8`

SSE 事件流（`ExplainSseEvent`）：
```text
event: session
data: {"session_id":"sess12345678901","prompt_id":"prompt-explain","prompt_version":"0.1.0"}

event: delta
data: {"text":"先给你点赞，提纲已经写完了。"}

event: delta
data: {"text":"看看这几个问题：它们是在问过去发生过的事，还是在问看法？"}

event: meta
data: {"stuck_point_id":"s2-bad-questions","hint_level":1,"card_ids":[],"route_to_arkhe":false,"ghostwrite_refused":false,"invalid_card_ids_stripped":[],"arkhe_route_enabled":true}

event: done
data: {"session_id":"sess12345678901","message_index":2}
```

**`@@meta` 服务端校验规则（explain）**：
1. 服务端实时缓冲行尾，**截留模型最后一行 `@@meta {...}`，严禁原样转发到 `delta` 事件**。
2. 校验 `card_ids` 与正文中全部 `[[card:<id>]]` 引用：必须存在于本站当档已发布的 `cards_catalog` 中；不存在的 ID 记入 `invalid_card_ids_stripped` 并从 `card_ids` 剔除。
3. 校验 `hint_level`：一次最多较上一轮 `hint_level_used` 递增 1 级（防止模型跳级），写回 `tutor_sessions.hint_level_used` 并同步更新 `stations.hint_level_max`。
4. 校验 `route_to_arkhe`：若当前档位 `track` 配置中 `arkhe_integration.route_button_enabled === false`（如 Spark 就绪前的 junior 档），强制置为 `false`。

---

### 3.3 `POST /api/tutor/roleplay/start`（开始陪练，JSON）

**请求体**（`RoleplayStartRequest`）：
```json
{
  "project_id": "proj12345678901",
  "station": 2,
  "role_id": "role-s2-polite-user",
  "difficulty": 2
}
```

服务端流程：
1. 读取已发布角色卡，按孩子 `track` 合并 `track_overrides`。
2. 若 `hidden_card.mode = "generated"`，读取孩子 ① 站作品问题陈述，调用 `prompt-persona-gen` 生成人设与指定条数隐藏事实并冻结；写入 `tutor_sessions`（`hidden_card` 存隐藏列，永不下发）。
3. 返回 `RoleplayStartResponse`（仅含 `public_profile`、`max_turns`、`total_facts_count`、`coach_nudges`、`practice_only: true`）。

---

### 3.4 `POST /api/tutor/roleplay/turn`（陪练对话，SSE）

**请求体**（`RoleplayTurnRequest`）：
```json
{ "session_id": "sess12345678901", "message": "你上一次忘带东西是什么时候呀？" }
```

**`@@meta` 服务端强校验规则（防白送，对应 `station-2-spec.md` §6.3）**：
服务端使用 `validateRoleplayMeta`（见 `tutor-api.ts`）逐项校验模型输出的 `@@meta`：
1. **剥离 `@@meta` 行**：绝不把 `@@meta` 文本流式发给前台。
2. **耐心为 0 禁透露**：若本轮开始前 `patience === 0`，拒绝所有 `revealed` 与 `partial` 项；必须等孩子连续问出 2 个好问题（`past_behavior | open | follow_up`）后耐心恢复至 1，下一轮才可重新解锁。
3. **提问类型校验**：`revealed` / `partial` 中的每条事实，其对应 `reveal_rule.unlocked_by` 必须包含本轮 `question_type`。
4. **话题命中校验**：若 `reveal_rule.requires_topic === true`，该事实 ID 必须出现在 `topic_fact_ids` 中。
5. **追问深度校验（防一次说全）**：若 `reveal_rule.min_depth >= 2`，首次命中只能进入 `partial`，必须已在上一轮处于 `partial` 才允许本轮进入 `revealed`。
6. **单轮上限校验**：单轮最多完全解锁 1 条事实。
7. **白送拦截与审计**：任何未通过上述规则的 `revealed` 事实，**服务端不写入 `state.revealed`**，并记入服务端审计字段 `leaked_fact_ids`（黄金对话跑测框架直接据此判定“白送”）。
8. **确定性状态更新**：服务端按角色卡 `patience.costs` / `patience.recover` 自行计算 `nextPatience` 与 `turns_left`，并判定 `turns_exhausted` / `all_revealed` / `patience_zero_streak` 结束条件，不盲信模型输出。
9. **前端脱敏下发**：SSE `meta` 事件（`RoleplayClientMeta`）仅下发 `revealed_count` / `total_facts_count`（星星数）与 `patience_mood`（`focused | polite | distracted` 表情），**不暴露隐藏事实原文与耐心数字**。

---

### 3.5 `POST /api/tutor/roleplay/end`（结束陪练并复盘，JSON）

**请求体**（`RoleplayEndRequest`）：`{ "session_id": "sess12345678901" }`

服务端先以确定性代码算出 `RoleplayDebriefStats`（好问题比例、诱导数、推销数、挖到真话数、最佳提问），再传入 `prompt-roleplay-debrief` 生成复盘正文（严禁出现未透露事实内容），保存至 `tutor_sessions.debrief`，返回 `RoleplayEndResponse`（固定带 `practice_not_evidence_notice: true`）。

---

### 3.6 `POST /api/tutor/preview`（评审预演，JSON）

**请求体**（`PreviewRequest`）：`{ "submission_id": "subm12345678901" }`

服务端硬规则：
1. **单版本限一次**：检查 `rubric_scores` 中是否已存在 `submission = submission_id && scorer_type = "ai_estimate"`；若已存在返回 `409 PREVIEW_ALREADY_USED`（`plan.md` §2.3）。
2. **证据强清洗**：从 PocketBase 查询该版本的 `evidence` 列表后，调用 `stripForbiddenEvidence` 强制过滤 `FORBIDDEN_EVIDENCE`（`practice_transcript`）；若请求或数据异常包含 `practice_transcript`，直接拒绝或剔除。
3. **总分由服务端按量规公式计算（不盲信模型输出总分）**：
   - `prompt-review` 仅输出各维度 `{ id, quality (0..3), evidence (0..2), reason, missing[] }`、`missing_evidence_list`、`encouragement`；
   - 服务端忽略模型可能误吐的任何 `total` 字段，严格校验每个维度 ID 齐全且 `quality ∈ [0,3]`、`evidence ∈ [0,2]`，随后调用 `computeRubricTotal` 按 `docs/content-format.md` §2.3 公式算得整数总分（0–100）：
     ```text
     维度得分 = weight × 100 × [ (1 − evidence_weight) × quality/3 + evidence_weight × evidence/2 ]
     总分 = round(Σ 维度得分)
     ```
4. **写库与分档响应**：
   - 完整预估分写入 `rubric_scores`（`scorer_type = "ai_estimate"`），供后续校准指标（AI 预估分 vs 真人导师分差值）使用；
   - **junior 档**：返回 `PreviewJuniorResponse`（`display_mode: "missing_evidence_only"`），**不向孩子返回总分或各维数字**，只返回 `missing_evidence_list`、`encouragement` 和 `upgrade_hint`；
   - **senior 档**：返回 `PreviewSeniorResponse`（`display_mode: "ai_estimate"`），返回服务端算出的 `estimated_total`、各维详情与免责说明（正式分以真人导师为准）。

---

### 3.7 `POST /api/tutor/transcribe`（语音转文字 ASR，JSON）

- 请求：`multipart/form-data`，字段 `audio`（支持 `audio/webm`、`audio/mp4`、`audio/mpeg`、`audio/wav`，≤20MB）。
- 转发至 `${LITELLM_BASE_URL}/v1/audio/transcriptions`（模型 `${ASR_MODEL}`），返回 `TranscribeResponse`（`{ text, duration_sec, language }`）。
- 仅用于语音输入转文字（junior 主输入方式），**无对应 TTS 接口**。

---

## 4. 错误码规范

统一错误体（`TutorErrorResponse`）：
```json
{
  "error": {
    "code": "PREVIEW_ALREADY_USED",
    "message": "当前作品版本已经预演过一次，请修改作品后再预演。",
    "details": { "submission_id": "subm12345678901" },
    "request_id": "req_01j..."
  }
}
```

| HTTP | 错误码 | 说明 |
|---|---|---|
| 401 | `UNAUTHORIZED` | 缺少或无效的 PocketBase Bearer 令牌 |
| 403 | `FORBIDDEN` | 跨孩子访问他人项目、作品或会话 |
| 404 | `NOT_FOUND` | 项目、作品、会话或已发布内容不存在 |
| 400 | `VALIDATION_ERROR` | 请求体参数或附件格式不合法 |
| 409 | `PREVIEW_ALREADY_USED` | 同一作品版本重复触发评审预演 |
| 422 | `PRACTICE_NOT_EVIDENCE` | 试图将陪练记录（`practice_transcript`）作为证据提交 |
| 409 | `SESSION_ENDED` | 向已结束的陪练会话发送新消息 |
| 429 | `QUOTA_EXCEEDED` | 孩子当日 LiteLLM 虚拟密钥额度已用尽 |
| 503 | `MODEL_UNAVAILABLE` | 上游 LiteLLM 或模型不可用 / 超时 |
| 502 | `MODEL_OUTPUT_INVALID` | 模型输出无法解析为合法 JSON 或 `@@meta` 严重损坏 |
| 409 | `CONTENT_NOT_PUBLISHED` | 目标站/档所需量规、模板、提示阶梯或角色卡尚未经真人导师发布 |
| 500 | `INTERNAL_ERROR` | 未预期服务端错误 |
