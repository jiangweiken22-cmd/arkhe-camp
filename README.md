**English / 总览** | [简体中文](./README.zh-CN.md)

# ArkheCamp · Dual-Core Bilingual Project & Collaboration Studio

A full-stack, bilingual (**Chinese / English**) project-based learning studio for ages **9–15 and 18+ adult builders**, pairing **AI Fundamentals & Vibe Coding** 1:1 with **Business Logic & Real-World User Validation**. Built around four strict guardrails: **zero AI text-to-speech (TTS)** (voice-to-text ASR and sketch upload stay enabled), **AI practice transcripts never count as real-world evidence**, **no ghostwriting**, and **zero red warning badges on learner screens**.

- **306 Bilingual Teaching Assets & 40-Lesson Course Paths**: Ships with `306/306` structured Chinese/English assets (`191` knowledge cards, `42` interactive lectures, `28` AI fault-debugging ranges, `12` templates, `12` rubrics, `12` Socratic hint ladders, `9` practice roles), a **40-lesson three-track linear curriculum** (**Track A Ages 9–11 Explorer**, **Track B Ages 12–15 Builder**, **Adult Studio 18+**) with 3-question mastery quizzes and direct lab links, `150` eight-pillar corpus anchors, and `264` golden evaluation cases. Switching to `EN` in the top bar renders authentic English titles, summaries, and lesson bodies directly.
- **Live Multiplayer Whiteboard & 2–4 Person Team Rooms**: Lazy-loaded **Excalidraw + Yjs CRDT** shared canvas with live teammate cursors, one-click sketch handoff to the Build Bench, 6-character team invite codes (2–4 members), real-time chat & voice notes, and peer-to-peer **WebRTC voice call & screen sharing**.
- **AI Labs, Code X-Ray & Real-World Evidence**: Top-level `AI Core & Frontier` hub (4 interactive algorithm labs + 20 frontier domains), sandboxed single-file prototype builder with anti-black-box Code X-Ray, 72-hour one-time QR respondent receipts (`/receipt/:token`), 1v1 grounded user twins, consumer sandbox calibration, and 12-month multi-currency cashflow modeling. Main bundle stays strictly `< 250 kB` with independent async chunks for `CoursePathPage` and Excalidraw.

---

## 一、30 秒本机一键启动

### 前置依赖
- **Node.js** `22+` 与 `npm`
- **Python** `3.10+`（含 `jsonschema`；运行浏览器 E2E 时需 `playwright` 与本机 Chrome）
- **PocketBase** **`0.40.6`**（已自动搜索 `~/.cache/yw-pb/0.40.6/pocketbase`、系统 `PATH` 或通过 `PB_BIN` 指定）

### 一键拉起全栈三进程

```bash
# 1.（可选）如需接入真实大模型网关，先复制环境变量模板并填入密钥
cp .env.example .env

# 2. 单命令拉起 PocketBase(8090) + 导师服务 tutor/(8787) + 前台 web/(5173)
#    首次启动会自动建表、严格导入 content/ 全部 306 份双语内容并幂等写入种子账号与项目
./server/dev-up.sh
```

启动完成后访问：
- **工作台前台（Web UI）**：`http://127.0.0.1:5173`
- **导师服务健康检查（Tutor API）**：`http://127.0.0.1:8787/health`
- **PocketBase 管理后台**：`http://127.0.0.1:8090/_/`

按 `Ctrl+C` 即可优雅停止全部三进程并清理子进程树，无残留占用。

### 接入真实大模型网关（文字 / 看图 / ASR，无 TTS）

默认未填 `LLM_API_KEY`（或保留 `.env.example` 中的占位符 `sk-your-key-here`）时，`tutor/` 自动以 `LLM_MODE=auto` 运行内置确定性契约引擎，**零密钥即可 100% 完整体验与验收**。

如需连接真实 **LiteLLM / DeepSeek / 通义千问 / 任意 OpenAI 兼容网关**，在 `.env`（或启动前环境变量）中配置：

```bash
LLM_MODE=auto                              # auto=真模型优先、故障平滑回退 | live=强制真模型(失败返503) | deterministic=离线确定性
LLM_BASE_URL=https://api.deepseek.com/v1   # 兼容带 /v1 或不带 /v1 的网关基地址
LLM_API_KEY=sk-your-key-here               # 仅本地填写，严禁提交入库
TEXT_MODEL=deepseek-chat                   # 文字导师/陪练/分身/评审预演/造物台（兼容 LLM_MODEL）
VISION_MODEL=qwen-vl-max                   # 多模态看图（作业/原型草图识别）
ASR_MODEL=paraformer-v2                    # 语音转文字（仅语音输入，全产品禁用 TTS 朗读）
```

> 常用启动开关：`SKIP_SEED=1 ./server/dev-up.sh`（跳过重复导入与种子）、`START_WEB=0 ./server/dev-up.sh`（仅启后端两进程）。

---

## 二、预置演示与测试账号速查表

运行 `./server/dev-up.sh`（或 `python3 server/seed.py`）后，系统自动幂等写入以下账号（来源：[server/seed.py](server/seed.py)）：

| 角色 / 场景 | 登录邮箱 | 密码 | 档位 / 身份 | 预置项目与演示看点 |
|---|---|---|---|---|
| **PocketBase 超级管理员** | `tutor-svc@yuandian.local` | `change-me-local` | Superuser | 登录 `http://127.0.0.1:8090/_/` 查看全部 17 个集合（含 `panel_runs`）与安全规则 |
| **系统管理员** | `admin@yuandian.local` | `AdminPass123!` | `admin` | 内容与全营全局管理权限 |
| **真人导师 1（共享队列 + RSI）** | `mentor1@yuandian.local` | `MentorPass123!` | `mentor`（林老师） | 共享队列防撞单认领、RSI 自迭代雷达扫描与提案采纳、内容审定发布 |
| **真人导师 2（共享队列）** | `mentor2@yuandian.local` | `MentorPass123!` | `mentor`（陈老师） | 与 `mentor1` 并发验证共享队列互斥认领（第二人不可抢占已认领单） |
| **真人导师 3（共享队列）** | `mentor3@yuandian.local` | `MentorPass123!` | `mentor`（周老师） | 共享队列多导师协作测试 |
| **标准 `junior` 孩子** | `xiaoyu@yuandian.local` | `KidPass123!` | `junior`（10 岁·小雨） | 《书包小提醒》第 ② 站探险模式：大字单栏、语音输入/拍照上传、第 ⑤ 站四块积木商业画布 |
| **标准 `senior` 孩子** | `ajie@yuandian.local` | `KidPass123!` | `senior`（14 岁·阿杰） | 《考前错题雷达》工作室模式：真人分身、试卖沙盘、第 ⑤ 站九宫格商业假设画布 |
| **高卡住分红灯孩子 #1–#3** | `stuck1`–`stuck3@yuandian.local` | `KidPass123!` | `junior` / `senior` | 卡住分 **2.000 / 1.900 / 1.800（红灯）**，稳居共享队列前三 |
| **D6 全闭环样本孩子** | `kid07@yuandian.local` | `KidPass123!` | `senior`（浩然） | 《单词碎片抽认卡》第 ③ 站：已预置**已确认受访者回执 + 真人分身 + 实测校准分（96 分）+ 造物台微原型** |

> 另外还预置 `kid06`–`kid20@yuandian.local`（统一密码 `KidPass123!`，覆盖 ①–⑥ 全六站与两档位）及 6 份未发布内容供导师台内容审定测试。同时支持成人出生年份（1920–2025）自助注册标准学习者账号。

---

## 三、D0–D11 & C.5 核心差异化能力导览

| 阶段 / 模块 | 核心能力 | 关键实现与硬边界 |
|---|---|---|
| **D0–D5 全六站主干** | ① 发现问题 → ② 理解用户 → ③ 做出原型 → ④ 真人验证（支持环线绕回 ②/③）→ ⑤ 商业模式 → ⑥ 展示发布；两套界面（`junior` / `senior`）+ 真人导师台共享队列 | 知识卡强制含「做一做 + 验一验」发布门槛；AI 导师 3 级提示不跳级、不代写、引用 `[[card:<id>]]` 强校验；陪练与模拟记录（`practice_transcript` / `panel_simulation`）三层禁当证据；`submissions → stations` 状态自动同步且不倒退 `passed` |
| **D6-A 反讨好态度阶梯** | 陪练角色默认冷淡/怀疑/抵触，按 `resistant → skeptical → indifferent → curious → interested` 五级阶梯演进 | 服务端权威裁决 `locks → keys`：推销/诱导/催促/讨好必冻结或降级；无真实证据最高封顶 `curious` |
| **D6-B 72h 一次性受访者回执** | 为每条访谈/试用原话生成 **72 小时一次性二维码链接**（`/receipt/:token`），受访者手机免登录确认、补原话并打 1–5 分 | 服务端核销即焚、同账号/设备自核销拦截；量规证据分拿满分 2 分需至少 1 条已确认回执 |
| **D6-C 1v1 真人分身 + 先预测后实测** | 基于真人访谈原话生成 1v1 分身；找真人前写预测并一键锁定，实测后回填计算 **Brier 分数与过度自信指数** | 原话外问题强替换固定拒答「**这个你得去问真的他**」并入待问清单；锁定后修改返 `409 PREDICTION_LOCKED` |
| **C.5 多消费者试卖沙盘 + 真人实测对撞** | 8 位小顾客试卖集市（`junior`）与 12 人分层消费者沙盘（`senior`），先押注锁定预期再与线下真人实测对撞校准 | 第 17 个集合 `panel_runs` 锁死初始方案、定价与模拟结果（篡改返 `409 PANEL_RUN_LOCKED`）；无实证方案模拟付费率硬封顶 ≤ 45% |
| **D6-D 互动讲堂 + 故障靶场 + AI 造物台** | 16 节多角色互动讲堂 + 11 个故障靶场 + AI 造物台五区（拼提示词 / 对照实验 / 造原型 / 写考卷 / 工具卡） | `validateBuildHtml` 强检与 CSP 注入，100% 拦截外链与网络请求并在 `<iframe sandbox="allow-scripts">` 内运行 |
| **D9-1 Human-in-the-Loop RSI 自迭代飞轮** | `GET /rsi/telemetry`、`POST /rsi/harvest`、`npm run rsi:iterate` + 导师台「RSI 自迭代教研雷达」 | 聚合卡点 → Reflexion 诊断 → 自动产出通过 `contracts/` 强校验的 `draft` 提案与对抗黄金样本；导师采纳入库 `reviewed` 后经「内容审定」终审发布 `published`，绝不自动直发学生端 |
| **D9-2 高校 AI 与经管教研包（155 资产）** | 新增效应推理（手头鸟、可承受损失）、验证卡/学习卡、商业交换与收入模型、防 AI 代填画布/虚荣指标靶场等 18 份结构化资产 | 155/155 严格通过 `validate_contracts.py --strict-audit` 与交叉引用闭合检查（0 孤岛卡） |
| **D9-3 Editorial UI v2 + 双档交互商业画布** | 编辑部暖纸赤陶视觉升级（主按钮纯白文字 WCAG AA `>= 4.5`、磨砂暖白登录遮罩零露边）+ 第 ⑤ 站双档交互式商业模式假设画布（BMC Studio） | `junior` 四块活力积木 + 可承受损失底线；`senior` 九宫格 + 假设三态胶囊 + 48h 过关线 + 真人证据挂接，双向同步 PocketBase 草稿；主入口 JS `< 250 kB`、0 `draft` 泄漏 |
| **D10 六维融合语料 + 混合 RAG 溯源 + RSI v2 (`0.2.0`)** | 91 条六维权威语料库（`open_tutor_systems` 15 / `ai_literacy_training` 18 / `university_ai_pedagogy` 15 / `biz_mgmt_theory` 17 / `youth_venture_cases` 12 / `agent_rsi_evolution` 14）+ 零重依赖 BM25 混合检索 + 导师回答可折叠溯源微卡片 + `rsi-reflexion-dspy@0.2.0` 全源进化台 | 导师 `explain`/`preview`/`roleplay/end` 动态召回 `retrieved_anchors`（`junior` 显示「小锦囊来源」且 100% 零成人黑话，`senior` 显示「经管与教研理论依据」）；RSI v2 自动收割 PB 真轨迹、诊断六站覆盖盲区并输出 Before/After 精准度净提升与黄金集 100% 零退化门禁；采纳草稿严格锁定 `status='draft'` & `human_gate_required=true` |
| **D11 双核并列架构 + 四大真实算法 AI 实验室 + 反黑盒造物** | 顶栏一级主导航 `AI 原理与前沿馆`（`AiEnlightenmentHub.tsx` 按需懒加载）内置 **4 大本地真实算法交互实验**（BPE 分词与 Softmax/Top-p 温度采样、Transformer 多头自注意力聚光灯、2D 语义星空与滑窗开卷检索 RAG、System 2 慢思考与 Canvas DDPM 扩散去噪步进器）+ **20 大前沿 AI 领域画廊** + **5 阶段 Vibe Coding 修炼路线图**；全六站 `dual-core-station-banner`、导师面板双核筛选、`BuildBenchPage` Spec-First 5 行微规格 + 反黑盒代码透视镜 & 3 选 1 预测挑战 + 《个人创刊号》双核能力总账本 | `React.lazy` 独立分包确保主入口 JS 严格 `< 250 kB`、全组件 0 硬编码 `track ===` 分支、`junior` 档 100% 零成人黑话、三视口（1440/820/390）0 横向溢出与 0 Console Error；反黑盒代码透视镜支持 `POST /api/tutor/build/explain-code` 并内置真实 HTML 静态解析回退，答对预测挑战点亮「破盒架构师」印记 |

| **D13 双语系统课表 + 多人互动白板** | **306 份中英双语教学资产** + **40 节三轨线性课表**（A 轨 / B 轨 / 成人，3 题过关自测 + 实验室直达）+ **150 条语料 / 264 条黄金集**；工作台内置 **Excalidraw + Yjs 多人实时白板**、2–4 人小队邀请码共编、实时聊天/短语音条与 **WebRTC 语音连麦/屏幕共享** | `CoursePathPage` 与 Excalidraw 均为独立 `React.lazy` 异步分包，主入口 JS `< 250 kB`；切 `EN` 直接渲染真实英文标题、摘要与正文；白板草图可一键送入 AI 造物台 |

---

## 四、自动化生产门禁一键复跑命令

全部自动化验收均可在本机一键复跑（均要求退出码 `0`）：

```bash
# 门禁 1：数据契约 + 全量 306 份双语教学资产与 264 条黄金集严格审计
python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit
python3 contracts/tools/validate_contracts.py --audit-dir tutor/golden --strict-audit

# 门禁 2：全量 306 份 content/ 交叉引用闭合核验（0 悬空引用、0 自引用、0 孤岛卡、0 档位断层 + 8/8 反向故障注入自检）
python3 contracts/tools/verify_cross_refs.py

# 门禁 3：PocketBase 0.40.6 Schema 隔离导入与 11/11 运行时安全规则实测
python3 contracts/tools/verify_pb_schema.py

# 门禁 4：独立导师服务类型检查 + 编译 + 264/264 黄金回归 + CollabHub 单测 + RSI v2 自迭代流水线
(cd tutor && npm run typecheck && npm run build && npm test && npm run eval:golden && npm run rsi:iterate)

# 门禁 5：前台 TypeScript 严格检查 + Vite 生产构建（主入口 < 250 kB、CoursePath 与 Excalidraw 独立分包、0 draft 泄漏）
(cd web && npm run typecheck && npm run build)

# 门禁 6：全套后端 E2E 终验（主干 + D6 + C.5 + D9 RSI + D10 混合 RAG & RSI v2）
python3 e2e/verify_backend_e2e.py && python3 e2e/verify_d6_backend_e2e.py && python3 e2e/verify_c5_panel_e2e.py && python3 e2e/verify_d9_rsi_e2e.py && python3 e2e/verify_d10_precision_rsi_e2e.py

# 门禁 7：全套 Playwright 浏览器 E2E 终验（成人注册 + 主干 + D6 + C.5 + 人设 UX + D9 UI/BMC + D9/D10/D11 零 Mock 多视口全栈）
python3 e2e/verify_adult_auth_e2e.py && python3 e2e/verify_fullstack_e2e.py && python3 e2e/verify_d6_fullstack_e2e.py && python3 e2e/verify_c5_fullstack_e2e.py && python3 e2e/verify_persona_ux_e2e.py && python3 e2e/verify_d9_ui_bmc_e2e.py && python3 e2e/verify_d9_fullstack_e2e.py && python3 e2e/verify_d10_fullstack_e2e.py && python3 e2e/verify_d11_ai_enlightenment_e2e.py

# 门禁 8：密钥扫描 0 泄漏（661 个跟踪文件 + 11/11 反向自检）+ 全套设计线框双视口截图巡检
python3 contracts/tools/scan_secrets.py
node design/tools/shoot.mjs
```

---

## 五、仓库目录结构与开源许可

| 目录 | 职责说明 |
|---|---|
| `contracts/` | PocketBase `0.40.6` Schema（`pb_schema.json`）、前后端共享 TS 契约与纯校验函数（`tutor-api.ts`）、内容 JSON Schema 与校验工具 |
| `server/` | PocketBase 启动脚本（`start-pb.sh`）、全栈一键启动（`dev-up.sh`）、PB Hooks、内容导入（`import_content.py`）与种子脚本（`seed.py`） |
| `tutor/` | 独立 Node/TS 导师服务（讲解/陪练/预演/ASR/导师队列 + WS/Yjs 协作白板房间 + 150 条八支柱语料混合 RAG 检索与 RSI v2 引擎 + 264 条黄金集评测） |
| `web/` | React 19 + Vite + TypeScript 工作台前台（Editorial UI v2、`React.lazy` 按需分包、40 节三轨课表、Excalidraw+Yjs 白板、双档交互商业画布 BMC Studio 等） |
| `content/` | 全部 306 份中英双语结构化教学资产（191 知识卡、42 互动讲堂、28 故障靶场、12 模板、12 量规、12 提示阶梯、9 陪练角色） |
| `design/` | 设计令牌（`tokens.css`）、组件规范、5 份可交互静态线框（`wireframes/`）与双尺寸截图巡检脚本（`tools/shoot.mjs`） |
| `e2e/` | 后端与全栈 Playwright 端到端自动化验证套件 |
| `docs/` | 架构规划（`plan.md`）、教研与 RSI 调研文档、内容格式规范与全六站规格书 |

License: [MIT License](./LICENSE)
