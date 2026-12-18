[English](./README.md) | **简体中文**

# 源点少年 · ArkheCamp（AI 核心 × 商业核心 1:1 双核并列成长工作台）

**给 9 到 15 岁孩子（及成年学习者体验）的「AI 原理·Vibe Coding·前沿视野 × 商业底层逻辑·真人实证」双核项目工作台：一边亲手用 4 大真实算法实验拆懂大模型、用 5 行规格书与代码透视镜做安全造物；一边走出门做真实访谈、拿真人扫码回执、用假设画布算清小生意账，真人老师随时在后台接力辅导并通过 RSI 进化飞轮持续迭代教研。**

[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e)](./LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/Node.js-%3E%3D%2022-339933)](https://nodejs.org/)
[![Python >= 3.10](https://img.shields.io/badge/Python-%3E%3D%203.10-3776AB)](https://www.python.org/)
[![PocketBase 0.40.6](https://img.shields.io/badge/PocketBase-0.40.6-1e293b)](https://pocketbase.io/)
[![Learning Assets: 306/306](https://img.shields.io/badge/Bilingual%20Assets-306%2F306-2563eb)](./content)
[![Course Paths: 40 Lessons](https://img.shields.io/badge/Course%20Paths-40%20Lessons-0891b2)](./web/src/data/coursePaths.ts)
[![Corpus Anchors: 150](https://img.shields.io/badge/Eight--Pillar%20Corpus-150%20Entries-0d9488)](./tutor/corpus/pedagogy-biz-corpus.json)
[![Golden Eval: 264/264](https://img.shields.io/badge/Golden%20Eval-264%2F264-7c3aed)](./tutor/golden)
[![Modes: Track A 9-11 | Track B 12-15 | Adult 18+](https://img.shields.io/badge/Modes-A%209--11%20%7C%20B%2012--15%20%7C%20Adult%2018%2B-ea580c)](./contracts/track.schema.json)

> 本仓库是一套独立完整的双语项目制学习与协作工作台（自带前后端服务、本地数据库、**306 份中英双语教学资产**、**40 节三轨线性进阶课表**、**150 条八支柱融合语料**、**264 条黄金回归集**，以及 **Excalidraw + Yjs 多人实时互动白板、2–4 人小队共编与 WebRTC 语音连麦/屏幕共享**），在代码仓库、运行服务和数据库上完全独立运行。

---

## 一、痛点是什么：为什么现在带孩子做科创与商业项目、学用 AI 总是走样？

我们带 9 到 15 岁的孩子做科创或小创业项目时，最常撞上这四个扎心问题：

1. **一用 AI 做项目，马上变成“AI 替孩子写作业”**  
   孩子把题目丢进聊天框，几秒钟就能吐出一篇排版漂亮的商业计划书或路演稿。表面上交了一份高分作品，实际上孩子自己连一个真问题都没想过，越用越习惯当“复制粘贴伸手党”。
2. **躲在屋里拿 AI 假装做“用户调研”，没敢跟半个真人开口**  
   不少青少年项目课只是纸上谈兵：孩子要么坐在桌前拍脑袋编痛点，要么找普通聊天 AI 扮演顾客。普通 AI 最爱顺着人哄，孩子问“我做个自动整理书包神器你买吗”，AI 满口夸“太棒了我一定买”。孩子以为自己做出了爆款，真走到现实里却处处碰壁。
3. **只听课不动手，AI 胡说八道时孩子完全分不出来**  
   传统网课光讲概念，孩子听完就忘；而让孩子直接用生成式 AI 时，他们又很容易把 AI 随口编造的数据、带漏洞的回答当成标准答案，既没练出动手做的本事，也没练出分辨真假的判断力。
4. **一个老师带十几个孩子根本看不过来，卡住的孩子闷头憋着，老师批改还经常撞车**  
   班上有的孩子在一步卡了半小时也不好意思举手，作业被退回两次就彻底没了信心；几个老师同时在线看作业时，又经常两个人点进同一份作业重复批改，真正卡死的孩子反而被漏掉了。

---

## 二、我们解决了什么问题、是怎么解决的？

源点少年工作台不是给孩子套一个聊天壳子，而是把上面四个痛点拆成了五套实打实的产品机制：

### 1. 按“把一件事真正做成”搭六站路线，Editorial Warm Craft Studio v2 视觉升级

没有传统的“第几章第几课”，每个学习者都围着自己的一个真实想法走完六站：

```text
① 发现身边的真烦恼 -> ② 访谈理解用户 -> ③ 动手做出原型 -> ④ 找真人试用验证 -> ⑤ 商业模式假设画布与算账 -> ⑥ 个人创刊号作品集
                           ^                 ^                    |
                           +-----------------+--------------------+
                                现实里走不通时，随时绕回前两站重改
```

- **306 份中英双语教学资产**：内置 191 张知识卡、42 节互动讲堂、28 个挑错故障靶场、12 套作品模板、12 套评分标准、12 套三级提示阶梯与 9 个陪练角色；全部配备中英双语标题、摘要与正文，在顶栏一键切换 `EN` 即可直接阅读地道英文内容。交叉引用 100% 闭合、0 孤岛卡，磁盘态 100% `reviewed`。
- **40 节三轨线性进阶课表（`系统课表 / Courses`）**：按 **A 轨（9–11 岁启蒙造物）**、**B 轨（12–15 岁独立开发）** 与 **成人工作坊（18+）** 分轨编排共 40 节系统课程；每课配套核心图解、关联交互实验室直达、动手打卡清单与 3 题过关自测（答对 ≥2 题自动解锁下一课并同步学习进度）。
- **Editorial Warm Craft Studio v2 配色与质感升级**：全站采用编辑部暖白纸张与赤陶琥珀主操作色（主按钮纯白高对比文字 WCAG AA `>= 4.5`），磨砂暖白登录弹窗遮罩零底层残影，支持少年与成人（1920–2025 出生年份）自助注册体验。
- **按年龄分两套顺手的界面，全程故意砍掉语音朗读（TTS）**：

  | 适合人群 | 9 到 12 岁 · 探险模式（`junior`） | 13 岁以上 & 成人 · 工作室模式（`senior`） |
  |---|---|---|
  | **平时怎么操作** | 大字号单栏卡片，优先语音转文字输入（ASR）和拍照上传手绘草图 | 多栏工作室面板，自己调提示词、做可点击小原型、查工具卡 |
  | **第 ⑤ 站交互式商业画布** | 四块活力积木画布 + Sarasvathy「可承受损失」零花钱/工时底线 | 标准商业模式九宫格 + 假设三态胶囊（猜想/实证/推翻）+ 48h 证伪过关线 + 真人证据挂接 |
  | **怎么看反馈** | 温和具体的闯关建议，不拿冷冰冰的预演分数吓唬孩子 | 完整的评分细项拆解、预测准确度与“是否过于乐观”的对账分析 |
  | **试卖练习场** | 8 人小顾客集市（先猜几人会买，再跟线下真人结果比对） | 12 人消费者沙盘（能测不同定价下的买单意愿和价格拐点） |

  为了保护自己读题、开口表达的习惯，全套系统保留了语音转文字输入和拍照识图，但从数据结构、接口到界面彻底砍掉了 TTS 语音朗读功能。

### 2. 不好哄的“冷淡受访者”练习场，练完必须拿真人手机扫码回执才能过关

- **一推销就关门的练习角色**：出门访谈前，可以先找内置 AI 角色练嘴皮子（如“嘴上客气但嫌贵的邻居”“专挑证据漏洞的科学家”）。这些角色默认冷淡多疑，分五档态度慢慢变化；连续诱导提问、抢话或硬推销，对方马上敷衍关门。
- **AI 聊天记录绝不能当作业证据**：跟 AI 练得再热闹也只是热身，系统在数据格式、数据库权限和后端服务三处彻底封死了“把 AI 聊天或沙盘模拟记录当作业证据提交”的路。必须真找身边的人访谈或试用，生成一张 **72 小时内单次有效的二维码**（`/receipt/:token`），让受访者用手机免登录扫一下、勾选确认、留一句真话并打分。

### 3. 不瞎编的受访者分身、试卖集市与双档交互式商业模式假设画布

- **问到原话以外绝不瞎编的受访者分身**：把访谈记下的真人原话录进工作台后，可生成 1 对 1 受访者分身。分身每句回答必须追溯原话编号；问到原话外的内容，直接回答**“这个你得去问真的他”**并自动记进待问清单。
- **先锁预测、再做试卖对账**：在 8 人小顾客集市（`junior`）或 12 人消费者沙盘（`senior`）里试卖前必须**先写下预测并一键锁死**（数据库层 409 防篡改），再与线下真人试卖结果对账，点亮“现实破壁者”印记。
- **双档交互式商业模式假设画布（BMC Studio）**：第 ⑤ 站内置交互画布，实时统计「已挂接真人证据格数 vs 待验证高风险猜想格数」，并与第 ⑤ 站草稿双向同步持久化。

### 4. 给“坏 AI”挑错的靶场、断网安全造物台与真人老师防撞单后台

- **42 节互动小剧场与 28 个“坏 AI”挑错靶场**：针对幻觉、讨好、工具死循环、RAG 串话、隐性成本错算、虚荣指标等典型故障，必须自己写考卷抓错并修好提示词才算通关。
- **完全断网的安全造物台**：用提示词做出的可点击小网页原型经静态安全检查与严格 CSP 注入后，在 `<iframe sandbox="allow-scripts">` 隔离沙盒内运行，发不出任何外网请求。
- **孩子眼前无红灯，老师后台不撞单**：孩子屏幕永无红色警告；后台按停留时长、提示级别、退回次数计算卡住分排进**真人导师共享队列**，接手即数据库层锁单，防撞单。

### 5. D10 运行时混合 RAG 精准溯源与 Human-in-the-Loop RSI v2（`rsi-reflexion-dspy@0.2.0`）进化飞轮

- **150 条八支柱双核融合语料与运行时精准溯源**：内置覆盖八大支柱与全六站的权威语料库，在讲解、预演与陪练复盘中动态召回 Top-2 `retrieved_anchors`，并于学生端气泡下方展示可折叠溯源微卡片（`junior` 显示「小锦囊来源」且 100% 零成人经管黑话，`senior` 显示「经管与教研理论依据」与出处）。
- **RSI v2 全源进化台**：独立导师服务提供 `GET /rsi/telemetry`、`POST /rsi/harvest`（兼容 `/api/tutor/rsi/*` 与 `/v1/tutor/rsi/*`）及 `npm run rsi:iterate`，优先自动收割 PocketBase 真实课堂轨迹（`pocketbase_live`）并联动六站覆盖盲区矩阵、权威出处引用与 Before/After 精准度回归门禁（264/264 黄金集 100% 零退化）。
- **人类在环硬护栏**：RSI 生成提案与采纳入库草稿严格锁定 `status='draft'` 且 `human_gate_required=true`，绝不自动发布给学生；必须由真人导师在「内容审定」页签逐项核对「做一做/验一验」门槛后人工终审发布为 `published`。

### 6. D11 v0.3「AI 核心 × 商业核心」1:1 双核并列架构与四大真实算法交互实验室

- **顶栏一级主导航 `AI 原理与前沿馆`（`React.lazy` 独立分包，主入口 JS `< 250 kB`）**：
  - **四大真实算法交互实验室**：① BPE 子词切分与 Softmax/Top-p 温度摇奖机；② Transformer 多头自注意力聚光灯（支持校园双语境指代消歧 SVG 弧线与热力矩阵）；③ 2D 语义星空与滑窗开卷检索 RAG（闭卷 vs 切块太碎 vs 开卷适度分块对比 + 资料外防幻觉拒答闸门）；④ System 1 快直觉 vs System 2 慢思考推理步进 & Canvas DDPM 扩散去噪步进器（Step 0 → Step 20 实时雪花去噪）。
  - **20 大前沿 AI 领域启发画廊 + 5 阶段 Vibe Coding 路线图**：同时嵌入第 ① 站立项画布与前沿馆，支持分类检索并一键带入第 ① 站观察灵感或跳转对应原理实验台。
- **全六站双核并轨 + 反黑盒造物 + 创刊号双核账本**：
  - 全六站顶部对称展示 `AI 原理·Vibe Coding` 与 `商业逻辑·真人实证` 双核进度看板，导师面板支持「全部 / AI 与 Vibe 核心 / 商业逻辑核心」一键筛选。
  - AI 造物台新增 **Spec-First 5 行微规格引导器** 与 **反黑盒代码透视镜 + 3 选 1 改变量预测挑战**（实时拆解 HTML/CSS/JS/CSP 四层代码并做安全自检，答对点亮「破盒架构师」印记）。
  - 《个人创刊号》顶部新增 **ArkheCamp 双核能力总账本**，1:1 对称呈现 AI 原理/破盒勋章/原型版本与商业实证/72h 真人回执/实测校准双核成长轨迹。

### 7. 多人实时互动白板（Excalidraw + Yjs）、2–4 人小队共编与 WebRTC 语音连麦

- **多人实时协作白板**：在工作台内按需懒加载 **Excalidraw + Yjs CRDT** 协作白板，支持 2–4 人同屏共画流程草图、实时看到队友彩色光标与选区，并可将白板草图一键导出送进 AI 造物台继续生成可交互原型。
- **小队房与 WebRTC 语音/屏幕共享**：支持生成 6 位邀请码一键拉队友入房（满 4 人自动限流保护）、房间内实时文字聊天与短语音条交流，以及点对点 **WebRTC 语音连麦与屏幕共享**（零第三方收费媒体服务依赖，全程遵循无 AI 语音朗读原则）。

---

## 三、30 秒本机一键跑起来 & 预置体验账号

### 1. 环境准备

- **Node.js** `22+` 与 `npm`
- **Python** `3.10+`（含 `jsonschema`；跑浏览器自动化验收时额外用到 `playwright` 与本机 Chrome）
- **PocketBase** **`0.40.6`**（启动脚本会自动查找 `$HOME/.cache/yw-pb/0.40.6/pocketbase`、系统 `PATH`，也可通过 `PB_BIN` 指定路径）

### 2. 一条命令启动全部服务（无需填 API Key 就能完整体验）

```bash
# 1. (可选) 如需接入真实大模型接口，先复制环境变量模板
cp .env.example .env

# 2. 一键启动数据库 PocketBase(:8090) + 导师服务(:8787) + 网页工作台(:5173)
#    首次启动会自动建表、校验并导入全部 306 份中英双语教学资产，同时写入本地体验账号和示例项目
./server/dev-up.sh
```

启动完成后直接打开浏览器访问：
- **网页工作台**：`http://127.0.0.1:5173`
- **导师服务健康检查**：`http://127.0.0.1:8787/health`
- **PocketBase 数据管理后台**：`http://127.0.0.1:8090/_/`

想停掉服务时，在终端按 `Ctrl+C` 即可一次性干净退出三个进程，不会残留后台端口。

### 3. 可选接入真实大模型接口（文字 / 看图 / 语音输入，无语音朗读）

默认不填 `LLM_API_KEY`（或保留 `.env.example` 里的占位符 `sk-your-key-here`）时，导师服务会以 `LLM_MODE=auto` 自动启用内置离线确定性引擎，**不用花一分钱 Token 就能在本地完整体验所有功能并跑通全部测试**。

如需接入 **LiteLLM、DeepSeek、通义千问或任意 OpenAI 兼容模型服务**，修改 `.env`：

```bash
LLM_MODE=auto                              # auto=优先走真实模型,失败自动回退离线引擎 | live=强制走真实模型(失败返503) | deterministic=纯离线引擎
LLM_BASE_URL=https://api.deepseek.com/v1   # 支持带 /v1 或不带 /v1 的接口地址 (同时兼容 LITELLM_BASE_URL)
LLM_API_KEY=sk-your-key-here               # 仅在本机填写，请勿提交到代码库 (同时兼容 LITELLM_API_KEY)
TEXT_MODEL=deepseek-chat                   # 提问辅导/角色练习/受访者分身/试卖沙盘/造物台使用的文字模型 (兼容 LLM_MODEL)
VISION_MODEL=qwen-vl-max                   # 识别手绘草图与原型照片的多模态看图模型
ASR_MODEL=paraformer-v2                    # 语音转文字输入模型 (仅用于语音输入，全系统禁用 TTS 朗读)
JUDGE_MODEL=claude-sonnet                  # 跑黄金对话评测时可选的裁判模型
LLM_TIMEOUT_MS=35000                       # 模型接口超时毫秒数 (可选)
```

### 4. 预置本地体验账号一览

> [!WARNING]
> **仅限本机回环测试的演示账号与密码**  
> 下表所有 `@yuandian.local` 账号及 `change-me-local`、`*Pass123!` 密码，均由 [server/seed.py](./server/seed.py) 为本机回环地址（默认 `127.0.0.1`）自动生成。若部署到局域网或公网，**必须**覆盖 `PB_ADMIN_PASSWORD` 并使用 `SKIP_SEED=1` 启动。

| 角色与体验场景 | 登录邮箱 | 密码 | 模式与身份 | 预置项目与可直接体验的内容 |
|---|---|---|---|---|
| **PocketBase 超级管理员** | `tutor-svc@yuandian.local` | `change-me-local` | Superuser | 登录 `http://127.0.0.1:8090/_/` 查看全部 17 张表与权限规则 |
| **系统管理员** | `admin@yuandian.local` | `AdminPass123!` | `admin` | 营期全局管理与教学内容上下架 |
| **真人老师 1（共享队列 + RSI 雷达）** | `mentor1@yuandian.local` | `MentorPass123!` | `mentor`（林老师） | 共享队列防撞单认领、RSI 自迭代雷达扫描与采纳、内容审定发布 |
| **真人老师 2 / 3** | `mentor2` / `mentor3@yuandian.local` | `MentorPass123!` | `mentor`（陈/周老师） | 多导师并发验证防撞单锁 |
| **9-12 岁探险模式学生** | `xiaoyu@yuandian.local` | `KidPass123!` | `junior`（10 岁·小雨） | 《书包小提醒》探险模式 + 四块积木商业画布与可承受损失 |
| **13+ 工作室模式学生** | `ajie@yuandian.local` | `KidPass123!` | `senior`（14 岁·阿杰） | 《考前错题雷达》工作室模式 + 九宫格商业假设画布 + 真人分身 + 试卖沙盘 |
| **高卡住分急需接手学生 #1–#3** | `stuck1`–`stuck3@yuandian.local` | `KidPass123!` | `junior` / `senior` | 稳居导师共享队列红灯前三（卡住分 2.000 / 1.900 / 1.800） |
| **全闭环样本学生** | `kid07@yuandian.local` | `KidPass123!` | `senior`（浩然） | 已含确认受访者回执 + 1v1 分身 + 实测校准分（96 分）+ 造物台原型 |

---

## 四、系统结构与八大自动化生产门禁

### 1. 三进程运行关系图

```mermaid
flowchart LR
  Kid["学生与老师浏览器 (Editorial UI v2 · 探险/工作室双档 · BMC 画布 · 导师台 RSI 雷达)"]
  Respondent["受访者手机扫码页 (/receipt/:token 72h 单次免登录回执)"]
  Web["网页工作台 web/ (React 19 + Vite + TypeScript, :5173)"]
  Sandbox["断网隔离原型沙盒 (严格 CSP + iframe sandbox=allow-scripts)"]
  Tutor["独立导师服务 tutor/ (Node/TS HTTP + WS/Yjs + SSE + 混合 RAG + RSI v2, :8787)"]
  Engine["规则与评测引擎 (150 条八支柱语料 / 264 条黄金集 / RSI Reflexion / SSR 校准 / 态度阶梯)"]
  PB["PocketBase 0.40.6 (17 张表 + 内容/锁单/证据隔离钩子, :8090)"]
  LLM["可选大模型接口 (文字 / 看图 / ASR 语音输入, 禁用 TTS)"]

  Kid --> Web
  Respondent --> Web
  Web --> Sandbox
  Web -->|"数据读写与权限校验"| PB
  Web -->|"流式辅导 / 陪练 / 分身 / 沙盘 / RSI 雷达"| Tutor
  Tutor --> Engine
  Tutor -->|"后端写入与锁定校验"| PB
  Tutor -.->|"LLM_MODE=auto (无密钥自动走本地离线引擎)"| LLM
```

### 2. 八大自动化验收门禁

```bash
# 门禁 1: 校验数据契约 + 全量 306 份双语教学资产与 264 条黄金回归集严格审计
python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit
python3 contracts/tools/validate_contracts.py --audit-dir tutor/golden --strict-audit

# 门禁 2: 全量 306 份 content/ 交叉引用闭合核验（0 悬空引用、0 自引用、0 孤岛卡、0 档位断层 + 8/8 反向故障注入自检）
python3 contracts/tools/verify_cross_refs.py

# 门禁 3: PocketBase 0.40.6 导入集合与 11/11 运行时安全规则实测
python3 contracts/tools/verify_pb_schema.py

# 门禁 4: 导师服务类型检查 + 编译 + 264/264 黄金回归 + CollabHub 单测 + RSI v2 自迭代流水线
(cd tutor && npm run typecheck && npm run build && npm test && npm run eval:golden && npm run rsi:iterate)

# 门禁 5: 前端类型检查 + Vite 生产打包（主入口 < 250 kB、CoursePath 与 Excalidraw 独立异步分包、0 draft 泄漏）
(cd web && npm run typecheck && npm run build)

# 门禁 6: 全套后端 E2E（主干 + D6 + C.5 + D9 RSI + D10 混合 RAG & RSI v2）
python3 e2e/verify_backend_e2e.py && python3 e2e/verify_d6_backend_e2e.py && python3 e2e/verify_c5_panel_e2e.py && python3 e2e/verify_d9_rsi_e2e.py && python3 e2e/verify_d10_precision_rsi_e2e.py

# 门禁 7: 全套 Playwright 浏览器 E2E（成人注册 + 主干 + D6 + C.5 + 人设 UX + D9 UI/BMC + D9/D10/D11 零 Mock 多视口全栈）
python3 e2e/verify_adult_auth_e2e.py && python3 e2e/verify_fullstack_e2e.py && python3 e2e/verify_d6_fullstack_e2e.py && python3 e2e/verify_c5_fullstack_e2e.py && python3 e2e/verify_persona_ux_e2e.py && python3 e2e/verify_d9_ui_bmc_e2e.py && python3 e2e/verify_d9_fullstack_e2e.py && python3 e2e/verify_d10_fullstack_e2e.py && python3 e2e/verify_d11_ai_enlightenment_e2e.py

# 门禁 8: 密钥扫描 0 泄漏（661 个跟踪文件 + 11/11 反向自检）+ 设计线框双视口截图巡检
python3 contracts/tools/scan_secrets.py
node design/tools/shoot.mjs
```

---

## 五、开源许可（License）

本项目基于 [MIT License](./LICENSE) 开源发布。  
Copyright (c) 2026 ArkheCamp Contributors & OriginLab.
