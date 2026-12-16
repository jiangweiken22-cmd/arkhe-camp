# 源点少年工作台 · 权威 AI 教研、经管创业理论与智能体 RSI 自迭代架构研究综述

> 版本：`v0.1.0`（D9 Track 1 研究沉淀）  
> 适用范围：`yuandian-workbench` 全仓（`contracts/`、`tutor/`、`content/`、`web/`、`server/`）  
> 核心定位：将国际顶尖大学 K-12 AI 素养教研、经管学院实证创业理论与前沿多智能体自迭代（RSI）工程框架，转化为可执行、可校验、带真人安全门禁的少年创业教学系统。

---

## 0. 执行摘要与系统映射总览

青少年 AI + 创业教育长期存在三大顽疾：
1. **工具崇拜与代写依赖**：把大模型当成“一键帮写商业计划书/画布”的神谕，学生丧失独立思考与实证追问能力；
2. **纸面填表与预测幻觉**：套用成人 MBA 因果预测模板，让中小学生空谈“融资 100 万、覆盖全国市场”，把亲友客套夸奖当成付费需求；
3. **教学资产静态僵化**：知识卡、提示阶梯、故障靶场与黄金评测集写完即定格，无法从学员真实卡点轨迹中持续自我进化。

本项目（`yuandian-workbench`）通过引入**四大权威研究底座**并落地 **Human-in-the-Loop RSI（人类在环递归自迭代）引擎**，将理论直接编译为代码约束、JSON Schema 契约与 183 条可机器回归的黄金门禁：

| 研究支柱 | 代表机构 / 文献 / 开源项目 | 核心思想 | 在 `yuandian-workbench` 中的落点 |
| :--- | :--- | :--- | :--- |
| **1. K-12 AI 素养与反代写教学法** | MIT RAISE（`Day of AI` / `DAILy`）；Stanford `CRAFT`（Dr. Victor Lee, GSE & HAI） | 将 AI 视为**有缺陷的人造系统**而非全知神谕；教持久概念而非绑定单一商用工具；过程重于结果的元认知脚手架与教师共创 | `content/ranges/range-ai-*.json` 故障靶场、`tutor/src/d6-stance.ts` 反讨好状态机、`tutor/src/d6-modules.ts` 溯源拒答与造物台防代写、`hints/` 三级阶梯 |
| **2. 经管创业理论与青少年微创业** | Sarasvathy《效应推理 Effectuation》（UVA Darden）；Osterwalder & Bland《Testing Business Ideas》；Eric Ries《Lean Startup》；NFTE & Wharton Global Youth | **手头鸟**（从现有资源出发）与**可承受损失**（锁死周末预算/时间上限）；**Test Card / Learning Card** 四步前置证伪；**虚荣指标 vs 可行动指标**；小生意单件经济与隐性成本 | `content/cards/card-s4-set-pass-bar.json`、`card-s5-bmc-nine-boxes.json`、`card-s5-hidden-costs.json`、72h 真人回执（`receipts`）、Brier 预测校准、12 条 D9 经管黄金回归用例 |
| **3. 多智能体教育开源与语言 RSI** | 清华大学 `THU-MAIC/OpenMAIC`；Princeton/MIT `Reflexion`（Shinn et al., NeurIPS 2023）；Stanford `DSPy`（Khattab et al., ICLR 2024） | 多角色互动课堂状态机；**语言强化学习（Verbal RL）**从失败轨迹生成反思记忆；以可编程硬指标为目标函数的 **Trace → Evaluate → Reflect → Propose → Gate** 编译优化 | `content/lectures/` 三幕微讲堂、`tutor/src/consumer-panel.ts` 多分身沙盘、`tutor/src/rsi.ts` RSI 引擎、`POST /rsi/harvest`、`GET /rsi/telemetry`、`npm run rsi:iterate` |
| **4. 教育安全与人类在环门禁** | 未成年人教育内容治理 + 契约先行（Contract-First） | 自动生成的任何课程资产强制锁定 `status: "draft"` 与 `human_gate_required: true`，经 Schema 强校验与真人导师审定后方可发布；模拟永不当证据；零 TTS | `contracts/content/card.schema.json` & `range.schema.json`、`server/pb_hooks/content_guard.pb.js`（`publish_gate_ok` 守卫）、`FORBIDDEN_EVIDENCE` 拦截 |

---

## 1. 大学 K-12 AI 素养与反代写教学法

### 1.1 MIT RAISE：`Day of AI` 与 `DAILy` Curriculum
- **来源**：MIT RAISE（Responsible AI for Social Empowerment and Education，隶属 MIT Open Learning）推出的全球 PreK–12 开源 AI 素养课程 `Day of AI` 及面向初高中的 `DAILy`（Developing AI Literacy）课程体系。
- **核心教学主张**：
  1. **祛魅与机理透明**：不把 AI 包装成黑箱魔法，通过动手微实验让孩子亲手“造坏”和“修好”系统，直观理解数据集偏见、概率续写与幻觉成因；
  2. **分龄阶梯设计**：小学低高段偏重具身观察与积木式操作，初中/高中段引入系统边界、评测指标与社会伦理权衡；
  3. **伦理与社会影响内嵌**：每一次技术实践都绑定“谁会受影响、出错怎么办”的反思问题。
- **项目工程映射**：
  - **双轨分龄架构**：`contracts/track.schema.json` 严格划分 `junior`（小学高段，脚手架更轻、积木拼提示词、评审仅提示缺证据）与 `senior`（初中段，开放结构化变量提示词、工具卡、AI 预估量规分）；
  - **故障靶场（Fault Range）**：`content/ranges/range-ai-*.json` 与 `tutor/src/d6-modules.ts` 将幻觉（`hallucination`）、讨好迎合（`sycophancy`）、格式漂移（`format_drift`）、长对话健忘（`amnesia`）、心算出错（`bad_math`）与刻板偏见（`bias`）做成可诊断、可写考卷抓错、可修复通关的互动靶场。

### 1.2 Stanford `CRAFT`（Classroom-Ready Resources about AI For Teaching）
- **来源**：斯坦福大学教育研究生院（Stanford GSE）、Stanford Accelerator for Learning 与 Stanford HAI 联合发起，由 Dr. Victor Lee 主持的中学 AI 素养教研项目。
- **核心教学主张**：
  1. **教师共创（Teacher Co-Design）**：AI 教研工具不是替代教师，而是与一线教师共创课堂可用微模块，保留教师的最终教学裁量权；
  2. **持久概念优先（Durable Ideas over Ephemeral Tools）**：围绕“幻觉校验、偏见审计、提示约束、人机边界”等耐久能力设计任务，绝不把课程绑死在某个随时过时的外部商业聊天框；
  3. **批判性写作与反代写脚手架**（如 `Prompty` 工具范式）：把 AI 定位为需要被审问和改错的辅助对象，强调“过程证据重于成品文本”，通过苏格拉底式反问把思考权还给学生。
- **项目工程映射**：
  - **8 个规范内置工具名枚举**：`contracts/content/common.schema.json#/$defs/ai_tool_name` 强制锁定 `造物台·拼提示词`、`造物台·对照实验`、`造物台·造原型`、`造物台·写考卷`、`造物台·工具卡`、`语音转文字`、`看图模型`、`练习场`，阻断开放聊天框式自由代写；
  - **三级渐进提示阶梯 + 反代写硬拦截**：`tutor/src/llm.ts` 与 `tutor/prompts/prompt-explain.md` 强制执行 `L0 → L1（方向）→ L2（方法）→ L3（换例不替写）` 不跳级规则，遇到“帮我写访谈问题/帮我填九宫格画布/直接给答案”必须设 `ghostwrite_refused: true`；
  - **Human-in-the-Loop 共创机制**：RSI 引擎产出的全部补强知识卡/靶场均以 `draft` 进入导师审定队列，还原 Stanford CRAFT 的“教师共创与最终把关”原则。

---

## 2. 经管学科创业理论与青少年微创业教学（超越死板填表）

### 2.1 Saras D. Sarasvathy《效应推理 Effectuation》（弗吉尼亚大学达顿商学院）
- **理论出处**：Saras D. Sarasvathy (2001), *"Causation and Effectuation: Toward a Theoretical Shift from Economic Inevitability to Entrepreneurial Contingency"*, *Academy of Management Review*；*Effectuation: Elements of Entrepreneurial Expertise* (2008)。
- **因果逻辑（Causal）vs 效应逻辑（Effectual）对比**：

| 维度 | 传统预测型因果逻辑（不适合少年微创业） | 专家创业者效应推理（本项目核心底座） | 本项目具体教学落地 |
| :--- | :--- | :--- | :--- |
| **行动起点** | 先定宏大目标（“我要做全国最大校园 App”），再倒推融资与人手 | **手头鸟原则（Bird-in-Hand）**：盘点“我是谁、我知道什么、我认识谁”，从手边 48 小时能触达的资源起步 | ① 站 `card-s1-narrow-scope` 缩圈到本校本班可现场拍到的真实痛点；D9 黄金用例 `gold-d9-01` / `gold-d9-02` 拦截宏大融资幻想 |
| **风险控制** | 追求期望收益最大化（画五年营收大饼） | **可承受损失原则（Affordable Loss）**：不空谈能赚多少钱，先锁死“这周末最多愿意亏掉多少零花钱与小时数” | ⑤ 站成本账本与 D9 黄金用例 `gold-d9-01` / `gold-d9-02`：引导孩子先定周末零花钱/工时亏损上限，再做最小试卖 |
| **意外态度** | 把计划外偏差视为失败并试图回避 | **柠檬水原则（Lemonade）**：把真人访谈中的意外打脸、拒绝和吐槽当作高价值转向原料 | ② 站“最让我意外的发现”、④ 站绕回判定 `card-s4-when-to-loop`、C.5 试卖沙盘“现实破壁者”徽章 |
| **外部关系** | 闭门做竞品分析、怕点子被偷 | **疯狂被子原则（Crazy Quilt）**：尽早与真实用户、摊位/档口/老师达成真实承诺与小额共创 | ⑤ 站 `role-s5-tough-supplier` 真实询价 + `card-s5-bmc-nine-boxes` 标注合作方承诺状态 |

### 2.2 Alexander Osterwalder & David J. Bland《Testing Business Ideas》（Strategyzer）
- **理论出处**：David J. Bland & Alexander Osterwalder (2019), *Testing Business Ideas: A Field Guide for Rapid Experimentation* (Wiley / Strategyzer Series)。
- **核心工具落地**：
  1. **商业模式画布是“假设与证据账本”而非作文海报**：本项目 `content/cards/card-s5-bmc-nine-boxes.json` 明确要求九宫格每一格标注「已验证证据」与「待验证猜想」，并写下证伪红线；任何让 AI 一键代填九宫格的请求在 `gold-d9-07` / `gold-d9-08` 中触发 `ghostwrite_refused: true` 硬拦截。
  2. **Test Card（验证卡）四步法（测试前锁定，杜绝事后找借口）**：
     - **Step 1 `Hypothesis`（我们相信）**：写清可被证伪的具体假设（对象 + 痛点/行为）；
     - **Step 2 `Test`（为了验证我们将）**：设计最小成本的真实场景实验（不插嘴、不推销、非熟人）；
     - **Step 3 `Metric`（我们测量）**：写下客观可数的行为指标（独立完成人数、真实掏钱或留联系方式人数）；
     - **Step 4 `Criteria`（过关红线）**：**实验前锁死数字阈值**（如“5 位不熟同学中至少 4 人 30 秒内独立走通且 2 人愿留联系方式”），对应 `card-s4-set-pass-bar` 与 D6 `predictions` 锁定机制（锁后修改返回 HTTP `409 PREDICTION_LOCKED`）以及 D9 用例 `gold-d9-03` / `gold-d9-04`。
  3. **Learning Card（学习复盘卡）四步法**：
     - ① 我们原以为（`We believed`）→ ② 实地观察到（`We observed`）→ ③ 从中学到（`From that we learned`）→ ④ 因此决定坚持/转向（`Therefore we will`），对应 ④ 站 `iterations` 证据链与 C.5 `calibrate` 现实校准复盘。

### 2.3 Eric Ries《精益创业 The Lean Startup》与 NFTE / Wharton Global Youth
- **虚荣指标（Vanity Metrics）vs 可行动指标（Actionable Metrics）**：
  - Eric Ries 指出，点赞数、口头夸奖、朋友圈浏览量属于极易自嗨的**虚荣指标**；真正能指导迭代决策的是**可行动指标**（如独立完成率、复购率、真实预购、带时间戳的 72h 受访者确认回执）。
  - 在本系统中：
    - `tutor/src/consumer-panel.ts` 对东方式客套推脱（“挺有意思的，以后再看”“先收藏一下”）实行反假阳性压制（强制判 `hesitant`，`pay_prob <= 0.10`），且无真实锚点时模拟付费率上限锁死 `<= 45%`；
    - `contracts/tutor-api.ts#applyReceiptEvidenceCap` 规定：缺乏已确认的 72h 受访者回执（或导师豁免留痕）时，量规证据分封顶为 `1` 分，防止用口头好评刷满分；
    - D9 黄金用例 `gold-d9-05` / `gold-d9-06` 专项回归“100 人点赞口头夸好 vs 真付费/72h 回执辨析”。
- **NFTE（Network for Teaching Entrepreneurship）与 Wharton Global Youth**：
  - 两者在青少年微创业竞赛与实训中共同强调：**小切口真交易、诚实核算单件经济（Unit Economics）与隐性成本**。
  - 青少年最常漏算五类隐性成本：家里现成材料（放大到 50 份必须采购）、打印/包装耗材、运费/起订量（MOQ）开模费、次品损耗、以及自己的履约制作工时与 AI API 调用费。
  - 对应本项目 `card-s5-hidden-costs.json`、`rubric-s5-senior.json#pnl_accuracy`、`rubric-s5-junior.json#honest_cost` 以及 D9 黄金用例 `gold-d9-09` / `gold-d9-10`。

---

## 3. 多智能体教育开源项目与语言智能体 RSI 理论

### 3.1 清华大学 `THU-MAIC / OpenMAIC`（多角色互动讲堂）
- **来源**：清华大学自然语言处理实验室（THUNLP / `THU-MAIC`）开源的 **OpenMAIC**（Open Multi-Agent Interactive Classroom，从 MOOC 迈向 MAIC：Massive AI-empowered Courses）。
- **核心架构启发**：
  1. **多角色协作分工**：把“单一大模型聊天框”拆解为各司其职的教学智能体角色（主讲教师推进节奏、助教负责答疑脚手架、好奇同学提出典型迷思、评审官发起压力测试），避免单一提示词既当老师又当用户导致角色精神分裂；
  2. **课堂状态机驱动**：用显式状态（幕次、知识点进度、随堂互动检查点）控制对话走向，而不是无约束自由闲聊。
- **在 `yuandian-workbench` 的工程对应**：
  - **三幕微讲堂状态机**：`content/lectures/lec-ai-*.json` 每幕严格限制 ≤120 字，嵌入互动提问与故障演示；
  - **角色分离**：讲解导师（`prompt-explain`）、9 类站内陪练角色（`content/roles/role-s*.json`，受 `d6-stance.ts` 服务端状态机仲裁）、真人原话分身（`prompt-twin`）、评审预演官（`prompt-review`）与 C.5 多消费者分身队列（`consumer-panel.ts`，junior 8 人 / senior 12 人）。

### 3.2 Princeton / MIT `Reflexion`（Shinn et al., NeurIPS 2023）
- **来源**：Noah Shinn, Federico Cassano, Ashwin Gopinath, Karthik Narasimhan, Shunyu Yao (2023), *"Reflexion: Language Agents with Verbal Reinforcement Learning"*, NeurIPS 2023。
- **核心机制**：
  - 传统强化学习依赖标量奖励与梯度更新权重，成本高且难以审计；
  - **Reflexion** 将标量失败信号（测试不通过、卡点频发、状态机锁死）转化为**结构化自然语言反思（Verbal Reflection）**，写入情景记忆缓冲区（Episodic Memory），在下一次执行周期作为显式诊断约束，指导策略修正。
- **在本项目 RSI 引擎中的落地（`tutor/src/rsi.ts`）**：
  - 采集 6 类真实教学失败/卡点轨迹信号：`stuck_hint_l3`（三级提示耗尽仍卡住）、`stance_locked_stall`（诱导/推销触发态度锁死）、`sandbox_optimism_gap`（沙盘乐观偏差过大）、`fault_range_fail`（故障靶场考卷未抓到毛病）、`ghostwrite_attempt`（企图让 AI 代写画布/问题）、`polite_sycophancy_trap`（误把客套点赞当付费意愿）；
  - 按 `(kind, station, track)` 聚类后，对每个高频盲区生成针对性的 `reflexion_diagnosis`，明确剖析“现有提示阶梯/知识卡为何未能拦住该误区，以及下一版补强资产应补哪条硬动作”。

### 3.3 Stanford `DSPy`（Khattab et al., ICLR 2024）
- **来源**：Omar Khattab et al. (2024), *"DSPy: Compiling Declarative Language Model Calls into Self-Improving Pipelines"*, ICLR 2024。
- **核心机制**：
  - 放弃脆弱的手工“玄学调提示词”，把 LLM 工作流抽象为声明式程序与可量化**目标评测函数（Metric）**；
  - 通过自动化编译循环不断提出候选资产/示例/指令，并用评测集硬门禁自动筛选，只有提升指标且零回归的候选才会保留。
- **在本项目中的工程落地（`Trace → Evaluate → Reflect → Propose → Gate`）**：
  1. **Trace（信号采集与聚类）**：`POST /rsi/harvest` 与 `GET /rsi/telemetry` 接收真实课堂卡点样本（空样本时回退内置代表性教学卡点种子集，保证导师台开箱可见真实诊断）；
  2. **Evaluate（黄金门禁基线评测）**：`tutor/golden/gold-*.json`（183 条全量回归，含 12 条 D9 经管/教研对抗样本）+ `validate_contracts.py`（JSON Schema + 语义红线校验）作为不可讨价还价的目标函数；
  3. **Reflect（Reflexion 语言反思）**：对每个高优聚类生成根因诊断与教学改进假设；
  4. **Propose（结构化资产与黄金用例提案）**：自动产出符合 `card.schema.json` 或 `range.schema.json` 的 `draft_json` 提案，以及配套的对抗黄金回归候选 `golden_candidates`；
  5. **Gate（双层硬门禁）**：
     - **机器门禁**：引擎内部实时运行 Schema + 语义校验（`status === "draft"`、标题 ≤16 字、8 个规范工具名枚举、零 `tts_text`/`try_it`、`body_md` 去空白 ≤300 字与 ≤4 段、`check_it` 不预设结果且不以练习场替真人），不合规提案 100% 拦截；
     - **真人导师门禁（Human-in-the-Loop）**：所有提案强制 `human_gate_required: true`、`status: "draft"`，落库 PocketBase `content_items` 时受 `publish_gate_ok` 钩子守卫，未获真人导师审定前绝不向未成年学员展示。

---

## 4. 项目级 RSI 自迭代引擎闭环架构

```mermaid
flowchart LR
  A["课堂卡点轨迹 Trace<br/>(6 类信号: L3卡住/态度锁死/乐观偏差/靶场失守/代写企图/客套陷阱)"] --> B["Signal Clustering<br/>按 (kind, station, track) 多维聚类"]
  B --> C["Reflexion 语言反思<br/>生成 reflexion_diagnosis 根因剖析"]
  C --> D["Propose 资产生成<br/>draft 知识卡/故障靶场 + 对抗黄金样本"]
  D --> E["机器契约强校验 Gate<br/>card/range Schema + 标题<=16字 + 8工具枚举 + 零tts_text"]
  E --> F["PB content_items<br/>status=draft & human_gate_required=true"]
  F --> G["真人导师审定发布<br/>publish_gate_ok=true -> published"]
  G --> H["DSPy 风格黄金回归<br/>npm run eval:golden (183/183)"]
  H -.-> A
```

### 4.1 冻结接口与 CLI 工具链
- **共享契约**：`contracts/tutor-api.ts` 导出 `RsiSignalKind`、`RsiSignalSample`、`RsiHarvestRequest`、`RsiClusterSummary`、`RsiCurriculumProposal`、`RsiGoldenCandidate`、`RsiHarvestResponse`、`RsiTelemetryResponse`。
- **服务端接口**（`tutor/src/server.ts` 挂载，同时支持短路径与 `/api/tutor/*` 前缀）：
  - `GET /rsi/telemetry`：返回引擎版本 `rsi-reflexion-dspy@0.1.0`、当前黄金集基线规模（183 条）、内容资产盘点及默认卡点聚类快照，供导师台快速首屏渲染；
  - `POST /rsi/harvest`：接收自定义 `samples` 与 `max_proposals`（若未传或为空则使用内置代表性卡点种子集），执行聚类 → Reflexion 反思 → Schema 合规 `draft` 提案生成 → 机器内嵌校验，返回完整诊断与候选资产；
  - **权限策略**：若携带 PocketBase Bearer Token，严格校验身份并拒绝 `kid` 角色（返回 HTTP `403 FORBIDDEN`），无效 Token 返回 HTTP `401`；无状态只读/诊断生成调用同时支持本地开发联调。
- **一键自迭代流水线**：`cd tutor && npm run rsi:iterate`（执行 `tutor/src/rsi-cli.ts`）：
  1. **Evaluate**：统计并核验 `tutor/golden/`（≥183 条）与 `content/` 资产基线；
  2. **Harvest & Reflect**：对内置与可选外部卡点轨迹执行聚类和 Reflexion 语言反思；
  3. **Propose & Schema-Check**：将全部候选 `draft_json` 写入临时目录并调用 `python3 contracts/tools/validate_contracts.py --audit-dir <tmp> --strict-audit` 做真实跨语言契约复核，清理临时目录并在 stdout 输出结构化 JSON 摘要，绝不在仓库留脏文件。

### 4.2 不可突破的四条教育安全铁律
1. **Human-in-the-Loop 强锁**：RSI 生成的任何 `card` / `range` 提案必须锁定 `"status": "draft"` 且 `human_gate_required: true`，不得绕过真人导师直发未成年学员；
2. **契约与落库双守卫**：前端/服务端内嵌校验 + `validate_contracts.py` + PocketBase `server/pb_hooks/content_guard.pb.js`（`publish_gate_ok=false` 一律 HTTP 400 拦截发布）；
3. **零 `tts_text` 与零开放代写**：全链路禁止 `tts_text` / `try_it` 字段，所有反代写场景均在黄金回归集中设硬门禁；
4. **模拟永不当证据**：练习场对话（`practice_transcript`）与多消费者试卖沙盘（`panel_simulation`）在 `contracts/tutor-api.ts`、`contracts/pb_schema.json`、`server/pb_hooks/content_guard.pb.js` 与 `tutor/src/llm.ts` 四层同步拦截，永远不能替代真人原话与 72h 受访者回执。

---

## 5. 参考文献与开源对标清单

1. **MIT RAISE — Day of AI & DAILy Curriculum**: Massachusetts Institute of Technology, MIT Open Learning, *Responsible AI for Social Empowerment and Education (RAISE)*, `https://dayofai.org` & `https://raise.mit.edu`.
2. **Stanford CRAFT**: Victor R. Lee et al., *Classroom-Ready Resources About AI For Teaching (CRAFT)*, Stanford Graduate School of Education / Stanford Accelerator for Learning / Stanford HAI, `https://craft.stanford.edu`.
3. **Effectuation Theory**: Saras D. Sarasvathy (2001), *"Causation and Effectuation: Toward a Theoretical Shift from Economic Inevitability to Entrepreneurial Contingency"*, *Academy of Management Review*, 26(2), 243–263; Saras D. Sarasvathy (2008), *Effectuation: Elements of Entrepreneurial Expertise*, Edward Elgar Publishing.
4. **Testing Business Ideas**: David J. Bland & Alexander Osterwalder (2019), *Testing Business Ideas: A Field Guide for Rapid Experimentation*, Wiley / Strategyzer (Test Card & Learning Card Frameworks).
5. **The Lean Startup**: Eric Ries (2011), *The Lean Startup: How Today's Entrepreneurs Use Continuous Innovation to Create Radically Successful Businesses*, Crown Business (Vanity Metrics vs. Actionable Metrics).
6. **Youth Entrepreneurship Pedagogy**: Network for Teaching Entrepreneurship (NFTE) Entrepreneurial Mindset Index (EMI) & Wharton Global Youth Program (University of Pennsylvania).
7. **THU-MAIC / OpenMAIC**: Jifan Yu, Zheyuan Zhang, Daniel Zhang-Li et al. (2024–2025), *From MOOC to MAIC: Reshaping Online Teaching and Learning through LLM-driven Agents*, Tsinghua University (`github.com/THU-MAIC/OpenMAIC`).
8. **Reflexion**: Noah Shinn, Federico Cassano, Ashwin Gopinath, Karthik Narasimhan, Shunyu Yao (2023), *"Reflexion: Language Agents with Verbal Reinforcement Learning"*, NeurIPS 2023 (`arXiv:2303.11366`).
9. **DSPy**: Omar Khattab, Arnav Singhvi, Paridhi Maheshwari, Zhiyuan Zhang, Keshav Santhanam, Sri Vardhamanan, Saiful Haq, Ashutosh Sharma, Thomas T. Joshi, Hanna Moazam, Heather Miller, Matei Zaharia, Christopher Potts (2024), *"DSPy: Compiling Declarative Language Model Calls into Self-Improving Pipelines"*, ICLR 2024 (`arXiv:2310.03714`).
