# 源点少年工作台 · 数据与接口契约（`contracts/`）

> D0 契约交付（对应 `docs/plan.md` §1.3、§2、§3、§4、§6、§8 D0、§10 及 `docs/content-format.md`、`docs/station-2-spec.md`）。
> `contracts/` 由 Neon 维护，前后端（`web/`、`server/`、`tutor/`）与内容线（`content/`）共同以本目录为准。

## 1. 锁定组件版本

| 组件 | 锁定版本 | 说明 |
|---|---|---|
| PocketBase | **`0.40.6`** | SQLite 嵌入式后端；本机开发与实测均锁定 `v0.40.6`（`darwin_arm64` / `linux_amd64`），上云只换地址与备份路径 |
| JSON Schema | Draft `2020-12` | 所有内容与 `track` 配置 Schema 均遵循 Draft 2020-12 |
| TypeScript 契约 | Strict TS (`ES2022`) | `contracts/tutor-api.ts` 零运行时外部依赖，供 `tutor/` 与 `web/` 共用 |

## 2. 环境变量约定（本机单命令启动 / 上云零代码改动）

所有服务地址与密钥通过环境变量注入，支持本机单命令同时启动 **PocketBase + `tutor/` + LiteLLM**。模型网关**仅挂文字、多模态看图、语音转文字（ASR），不挂 TTS（朗读）**。

```bash
# PocketBase
PB_URL=http://127.0.0.1:8090
PB_ADMIN_EMAIL=tutor-svc@yuandian.local
PB_ADMIN_PASSWORD=change-me-local

# LiteLLM 模型网关（文字 + 多模态看图 + 语音转文字 ASR；严禁挂 TTS）
LITELLM_BASE_URL=http://127.0.0.1:4000
LITELLM_API_KEY=sk-local-dev
TEXT_MODEL=deepseek-chat
VISION_MODEL=qwen-vl-max
ASR_MODEL=paraformer-v2
JUDGE_MODEL=claude-sonnet

# 导师服务（tutor/）
TUTOR_HOST=127.0.0.1
TUTOR_PORT=3100
CORS_ORIGIN=http://127.0.0.1:5173
PROMPTS_DIR=../tutor/prompts
```

## 3. 本机启动与校验命令

### 3.1 重新生成并实测导入 `pb_schema.json`（PocketBase 0.40.6）

```bash
# 1. 从生成器更新 pb_schema.json
python3 contracts/tools/gen_pb_schema.py > contracts/pb_schema.json

# 2. 启动临时 /tmp PocketBase 0.40.6，导入全部 12 个集合并实测 5 类运行时访问规则，完成后自动清理 /tmp
PB_BIN=/Users/ken/.cache/yw-pb/0.40.6/pocketbase \
  python3 contracts/tools/verify_pb_schema.py
```

若本机导入到常驻开发库（例如 `server/pb_data`）：

```bash
pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" --dir=./server/pb_data
pocketbase serve --http=127.0.0.1:8090 --dir=./server/pb_data
# 随后以超级管理员令牌调用 PUT $PB_URL/api/collections/import 导入 contracts/pb_schema.json
```

### 3.2 TypeScript 契约类型检查

```bash
npx --yes -p typescript tsc --noEmit --strict --target ES2022 --module ESNext contracts/tutor-api.ts
```

### 3.3 内容与 Track Schema 校验（含文档抽取与反向拦截测试）

```bash
# 校验 examples/、docs/content-format.md 全部 6 块、docs/station-2-spec.md 全部 8 块及 12 项反向测试
python3 contracts/tools/validate_contracts.py

# 只读审计外部知识卡目录或完整 content/ 目录（不修改目标目录）
python3 contracts/tools/validate_contracts.py --audit-dir /Users/ken/yw-dsflash/content --strict-audit
```

### 3.4 交叉引用闭合核验（门禁 2）

Schema 只保证单份资产自身合法，管不了「它指过去的东西在不在」。这条门禁补上那一半：

```bash
# 0 悬空引用 / 0 自引用 / 0 孤岛卡 / 0 档位断层，并自带 8/8 反向故障注入自检
python3 contracts/tools/verify_cross_refs.py
```

覆盖 `card.related_cards`、`card.check_it.rubric_dimension_ids`（查 `rubric.dimensions[].id`）、
`card.stuck_point_ids`（查 `hints.stuck_points[].id`）、`lecture.related_cards` / `lecture.range_id`、
`range.related_cards` / `range.lecture_id` / `range.hint_ladder_id` / `range.debrief.next_step_card_ids`
与 `role.stance.keys[].hidden_card`；档位断层指引用双方 `tracks` 无交集（junior 学习者点进只对 senior 开放的资产）。

### 3.5 密钥泄漏扫描（门禁 8 前半段）

```bash
# 扫描全部 git 跟踪文本文件：0 真实凭据 / .env.example 占位符未被回填 / 11-11 反向自检
python3 contracts/tools/scan_secrets.py
```

覆盖 OpenAI 兼容网关、Anthropic、AWS、GitHub、Slack、Google 令牌、私钥 PEM 块与硬编码口令赋值。
`tutor/golden/gold-d11-25.json` 与 `tutor/src/eval-golden.ts` 故意携带假凭据作为「代码透视镜
必须认出硬编码密钥」的考题，列入 `FIXTURE_ALLOWLIST` 按文件豁免（不放宽正则）；豁免自带时效性
检查 —— 文件若不再含假凭据夹具，门禁会要求删除该条过期豁免。

## 4. 文件清单

```text
contracts/
├── README.md                              # 本说明（锁版本、环境变量、启动与校验命令）
├── pb_schema.json                         # PocketBase 0.40.6 可导入集合定义（12 个集合与完整访问规则）
├── tutor-api.md                           # 独立 Node/TS 导师服务 HTTP/SSE 接口、@@meta 校验与错误码规范
├── tutor-api.ts                           # 导师服务与前台共享 TypeScript 类型 + 纯校验/计分函数
├── track.schema.json                      # junior / senior 两档配置 Schema（含 voice_input，无 TTS）
├── content/
│   ├── common.schema.json                 # 共用枚举与元字段定义（排除 practice_transcript）
│   ├── card.schema.json                   # 知识卡 Schema（扁平目录多档位、do_it/check_it 必填、AI 卡 tool 非空、禁 tts_text/try_it）
│   ├── rubric.schema.json                 # 量规 Schema（禁 practice_transcript、权重和 = 1）
│   ├── template.schema.json               # 作品模板 Schema（repeat_group 不嵌套，evidence_slot 按每组计）
│   ├── hints.schema.json                  # 提示阶梯 Schema（每卡点恰好 3 级）
│   ├── role.schema.json                   # 陪练角色卡 Schema（公开设定、隐藏卡、透露规则、耐心、三级难度、复盘、出戏）
│   ├── golden.schema.json                 # 黄金对话用例 Schema（含 partial_fact_ids、arkhe_route_enabled、evidence_list）
│   ├── judge-result.schema.json           # 黄金对话裁判输出 Schema
│   └── examples/                          # 覆盖全部 Schema 的标准示例（含 track-junior/senior）
│       ├── card-s2-mom-test.json
│       ├── card-x-ai-sort-quotes.json
│       ├── rubric-s2-junior.json
│       ├── tpl-s2-junior.json
│       ├── hints-s2-junior.json
│       ├── role-s2-polite-user.json
│       ├── gold-s2-roleplay-08.json
│       ├── gold-s2-explain-07.json
│       ├── gold-s2-review-01.json
│       ├── judge-result-example.json
│       ├── track-junior.json
│       └── track-senior.json
└── tools/
    ├── gen_pb_schema.py                   # 生成 contracts/pb_schema.json
    ├── verify_pb_schema.py                # 临时 PocketBase 0.40.6 导入与访问规则实测脚本
    ├── validate_contracts.py              # JSON Schema + 语义规则 + 反向测试校验脚本
    ├── verify_cross_refs.py                # 门禁 2：content/ 交叉引用闭合核验（0 悬空/0 孤岛/0 档位断层 + 8/8 反向自检）
    └── scan_secrets.py                     # 门禁 8：全仓密钥泄漏扫描（0 泄漏 + 夹具白名单时效性 + 11/11 反向自检）
```

## 5. 核心硬规则索引

1. **孩子隔离与内容只读 `published`**：`users`/`projects`/`stations`/`submissions`/`evidence`/`tutor_sessions`/`rubric_scores`/`feedback`/`hand_raises`/`mentor_messages`/`card_usages` 均限制孩子仅访问自身数据；`content_items` 对孩子仅开放 `status = "published"`，仅导师/管理员可变更审定状态，且受 `publish_gate_ok = true` 硬约束。
2. **共享导师队列防撞单**：初期 6–8 位真人导师不分组不排班，共享所有 `submitted` 作品与 `open` 举手队列；`submissions` 与 `hand_raises` 均设 `claimed_by` + `claimed_at` 占用字段，规则层阻止第二位导师抢占或覆盖已认领单据。
3. **陪练记录严禁作为量规证据**：`FORBIDDEN_EVIDENCE = ["practice_transcript"]` 在 PocketBase（`evidence.type` 枚举排除 + 创建/更新规则拦截 + 与 `tutor_sessions` 零关联）、JSON Schema（`rubric`/`template`/`golden` 均禁用）与导师服务（`stripForbiddenEvidence`）三层硬拦截。
4. **不做 TTS 朗读**：`track.schema.json`、`card.schema.json` 与 `tutor-api.ts` 均禁止 TTS/朗读字段与端点，仅保留语音输入（ASR）与图片上传。
