# 源点少年 · 少年创业者工作台

面向 **9–15 岁**少年创业者的全栈项目工作台（分 **junior 9–12 岁探险模式** 与 **senior 13–15 岁工作室模式**），与 Arkhe-OS 完全独立（独立仓库、独立服务、独立数据库、零接口耦合）。全产品严格遵循**不做 TTS 语音朗读**（保留语音转文字 ASR 与拍照上传）、**陪练与分身记录永不当真人证据**、**不替孩子代写**与**孩子视角零红色/零卡住分**四大铁律。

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
#    首次启动会自动建表（17 个集合）、严格导入 content/ 全部 137 份内容并幂等写入种子账号与项目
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
| **真人导师 1（共享队列）** | `mentor1@yuandian.local` | `MentorPass123!` | `mentor`（林老师） | 共享队列防撞单认领、卡住分红橙灯排序、2 秒接手、内容审定发布 |
| **真人导师 2（共享队列）** | `mentor2@yuandian.local` | `MentorPass123!` | `mentor`（陈老师） | 与 `mentor1` 并发验证共享队列互斥认领（第二人不可抢占已认领单） |
| **真人导师 3（共享队列）** | `mentor3@yuandian.local` | `MentorPass123!` | `mentor`（周老师） | 共享队列多导师协作测试 |
| **标准 `junior` 孩子** | `xiaoyu@yuandian.local` | `KidPass123!` | `junior`（10 岁·小雨） | 《书包小提醒》第 ② 站探险模式：大字单栏、语音输入/拍照上传、无数字预演分 |
| **标准 `senior` 孩子** | `ajie@yuandian.local` | `KidPass123!` | `senior`（14 岁·阿杰） | 《考前错题雷达》第 ② 站工作室模式：已预置真人分身、待实测锁定预测、造物台提示词，v2 证据待签发受访者回执 |
| **高卡住分红灯孩子 #1** | `stuck1@yuandian.local` | `KidPass123!` | `junior`（小宇） | 《午休安静小铃铛》卡住分 **2.000（红灯）**，已退回 2 次 + 红灯自动举手 |
| **高卡住分红灯孩子 #2** | `stuck2@yuandian.local` | `KidPass123!` | `senior`（乐乐） | 《社团招新匹配器》卡住分 **1.900（红灯）**，已退回 1 次 + 主动举手 |
| **高卡住分红灯孩子 #3** | `stuck3@yuandian.local` | `KidPass123!` | `senior`（思琪） | 《食堂排队避峰牌》卡住分 **1.800（红灯）**，已用提示 2 级 + 红灯举手 |
| **D6 全闭环样本孩子** | `kid07@yuandian.local` | `KidPass123!` | `senior`（浩然） | 《单词碎片抽认卡》第 ③ 站：已预置**已确认受访者回执 + 真人分身 + 实测校准分（96 分）+ 造物台微原型** |

> 另外还预置 `kid06`–`kid20@yuandian.local`（统一密码 `KidPass123!`，覆盖 ①–⑥ 全六站与两档位）及 6 份未发布内容（含待审定卡、`lec-ai-role-split`、`range-ai-vague-prompt`、`lec-ai-consumer-sandbox`、`range-ai-fake-market-praise` 与 1 份缺「做一做/验一验」门槛的拦截草稿）供导师台内容审定测试。

---

## 三、D0–D7 & C.5 核心差异化能力导览

| 阶段 / 模块 | 核心能力 | 关键实现与硬边界 |
|---|---|---|
| **D0–D5 全六站主干** | ① 发现问题 → ② 理解用户 → ③ 做出原型 → ④ 真人验证（支持环线绕回 ②/③）→ ⑤ 商业模式 → ⑥ 展示发布；两套界面（`junior` 探险 / `senior` 工作室）+ 真人导师台共享队列 | 知识卡强制含「做一做 + 验一验」发布门槛；AI 导师 3 级提示不跳级、不代写、引用 `[[card:<id>]]` 强校验；陪练与模拟记录（`practice_transcript` / `panel_simulation`）在 PB / Schema / 导师服务三层禁当证据；`submissions → stations` 状态自动同步且不倒退 `passed` |
| **D6-A 反讨好态度阶梯** | 陪练角色默认冷淡/怀疑/抵触，按 `resistant → skeptical → indifferent → curious → interested` 五级阶梯演进；复盘输出态度变化曲线 | 服务端权威裁决 `locks → keys`：推销/诱导/催促/讨好必冻结或降级，绝不顺着孩子说“一定会买”；无真实证据最高封顶 `curious`，仅 ④⑤ 站出示真人证据可升至 `interested` |
| **D6-B 72h 一次性受访者回执** | 孩子为每条访谈/试用原话生成 **72 小时一次性二维码链接**（`/r/:token`），受访者手机免登录勾选确认、补充一句原话并打 1–5 分 | 服务端核销后立即作废（防重放）、同账号/设备自核销拦截；量规证据分拿满分 2 分需至少 1 条已确认回执（或导师豁免留痕），否则自动封顶 1 分 |
| **D6-C 1v1 真人分身 + 先预测后实测** | 基于孩子真实访谈原话生成 1v1 真人分身；找真人前先写预测并**一键锁定**，真人实测后再回填计算 **Brier 分数、预言准确度与过度自信指数** | 分身每句回答必须追溯 `quotes[]/facts[]` 编号，问到原话外或引用非法时服务端强替换固定拒答语「**这个你得去问真的他**」并自动记入待问清单；锁定预测后修改返回 `409 PREDICTION_LOCKED`；分身对话永远 `practice_only: true` |
| **C.5 多消费者分身试卖沙盘 + 真人实测对撞校准** | ③④⑤ 站按档位开放 **8 位小顾客试卖集市**（`junior`）与 **12 人分层消费者试卖沙盘**（`senior`，含价格敏感度需求曲线与陡崖价），自动混入 ② 站真人分身锚点；先押注锁定预期 → 自由文本 SSR 意愿映射（含东方式客套反讨好） → 线下真人实测对撞校准，点亮「**现实破壁者**」印记并同步创刊号作品集 | 第 17 个 PocketBase 集合 `panel_runs` 锁死初始方案、定价、押注预测与模拟结果（篡改返 `409 PANEL_RUN_LOCKED`），仅放行真人实测校准字段；模拟台词强制无衬线体（`--font-sans`）、仅真人原话使用宋体（`--font-quote`）；无实证方案模拟付费率硬封顶 ≤ 45%；模拟结论永不可写入 `evidence` |
| **D6-D 互动讲堂 + 故障靶场 + AI 造物台五区** | ① **类 OpenMAIC 互动讲堂**（11 篇多角色小剧场 + 场景化互动）；② **类 DeepTutor 故障靶场**（9 个坏 AI 靶场，考卷抓出故障并修复通过才过关）；③ **AI 造物台五区**（拼提示词 / 对照实验 / 造原型 / 写考卷 / 工具卡） | 造原型输出经 `validateBuildHtml` 强检与 CSP 注入，100% 拦截外链、`fetch`/XHR/WebSocket/cookie/iframe，并在 `<iframe sandbox="allow-scripts">` 内安全预览；工具卡仅对 `senior` 开放 |
| **D7 开箱即用 + 前端按需分包** | 单命令 `./server/dev-up.sh` + 真模型网关加固（SSE `[DONE]` 粘包容错、`MODEL_UNAVAILABLE` 错误脱敏）+ 5 张设计线框 45 截图巡检；前端基于 `React.lazy` 按需拆分沙盘、造物台、创刊号与导师台重型视图 | 主入口 JS `< 250 kB`、全部 chunk `<= 500 kB`、`web/dist` 零 `draft` 泄漏、`components/` 与 `pages/` 零档位硬编码分支 |

---

## 四、七大生产门禁一键复跑命令

全部 7 项自动化验收均可在本机一键复跑（均要求退出码 `0`）：

```bash
# 门禁 1：数据契约 + 全量 137 份教学资产（72 卡 / 12 模板 / 12 量规 / 12 提示阶梯 / 9 角色 / 11 讲堂 / 9 靶场）与 171 条黄金集严格审计
python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit
python3 contracts/tools/validate_contracts.py --audit-dir tutor/golden --strict-audit

# 门禁 2：PocketBase 0.40.6 Schema（17 集合含 panel_runs）隔离导入与 10/10 运行时安全规则实测
python3 contracts/tools/verify_pb_schema.py

# 门禁 3：独立导师服务类型检查 + 编译 + 171/171 黄金对话回归（硬用例 44/44 + C.5 SSR 与 D6 专项单测）
(cd tutor && npm run typecheck && npm run build && npm run eval:golden)

# 门禁 4：前台 TypeScript 严格检查 + Vite 生产构建（React.lazy 分包：主入口 < 250 kB、全 chunk <= 500 kB、0 draft 泄漏）
(cd web && npm run build)

# 门禁 5：全套后端 E2E 终验（主干 + D6 + C.5 panel_runs 锁与状态同步钩子）
python3 e2e/verify_backend_e2e.py && python3 e2e/verify_d6_backend_e2e.py && python3 e2e/verify_c5_panel_e2e.py

# 门禁 6：全套 Playwright 浏览器 E2E 终验（主干 + D6 + 目标人设 UX + C.5 真三进程全栈零 Mock 终验）
python3 e2e/verify_fullstack_e2e.py && python3 e2e/verify_d6_fullstack_e2e.py && python3 e2e/verify_persona_ux_e2e.py && python3 e2e/verify_c5_fullstack_e2e.py

# 门禁 7：全套 5 张设计线框 × 双尺寸（390×844 / 1440×900）自动截图与版式/令牌巡检
node design/tools/shoot.mjs
```

---

## 五、仓库目录结构

| 目录 | 职责说明 |
|---|---|
| `contracts/` | PocketBase `0.40.6` Schema（`pb_schema.json`）、前后端共享 TS 契约与纯校验函数（`tutor-api.ts`）、内容 JSON Schema 与校验工具 |
| `server/` | PocketBase 启动脚本（`start-pb.sh`）、全栈一键启动（`dev-up.sh`）、PB Hooks、内容导入（`import_content.py`）与种子脚本（`seed.py`） |
| `tutor/` | 独立 Node/TS 导师服务（讲解/陪练/预演/ASR/导师队列 + D6 回执/分身/预测/造物台 + C.5 多消费者分身试卖沙盘与 SSR 校准 + 真实 OpenAI 兼容网关容错解析与 171 条黄金集评测） |
| `web/` | React 19 + Vite + TypeScript 工作台前台（`React.lazy` 按需分包；`junior` / `senior` / 试卖沙盘 / 导师台 / 免登录回执页 / 互动讲堂 / 故障靶场 / 造物台 / 作品集） |
| `content/` | 全部 137 份教研结构化内容（72 知识卡、12 模板、12 量规、12 提示阶梯、9 陪练角色、11 互动讲堂、9 故障靶场） |
| `design/` | 设计令牌（`tokens.css`）、组件规范、5 份可交互静态线框（`wireframes/`）与双尺寸截图巡检脚本（`tools/shoot.mjs`） |
| `e2e/` | 后端与全栈 Playwright 端到端自动化验证套件 |
| `docs/` | 架构规划（`plan.md`）、内容格式规范、全六站与 D6 升级规格书 |
