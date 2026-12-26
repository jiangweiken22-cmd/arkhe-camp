# ArkheCamp (源点少年) 1,060 门全学科课程图谱 (Curriculum Atlas)

> **在线检索版课程图谱**：访问 [ArkheCamp 1,060+ 课程在线图谱](https://jiangweiken22-cmd.github.io/arkhe-camp/curriculum-map.html)，无需部署后端即可按 7 大支柱、12 大学部、4 大轨道、难度等级、关联实验室与协议筛选全部课程。
>
> **在线试玩互动知识小游戏**：[Transformer 王国大冒险（5 大世界）](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?lang=zh-CN)（[English](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?lang=en)，支持 `?world=1..5` 直达关卡） · [星火字堡：移动炉心城堡（3D）](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=zh-CN)（[English](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=en)，支持 `?chapter=1..3` 与 `?codex=1`，`885.8 KiB` 离线 Three.js 单文件；[独立 Demo 主页](https://jiangweiken22-cmd.github.io/spark-hearth/) · [独立仓库](https://github.com/jiangweiken22-cmd/spark-hearth)）。

ArkheCamp 帮助学习者系统学习 AI 底层原理与基础商业知识，在动手实践中构建并验证自己的真实商业项目想法。项目开源提供工作台软件、1,060 门双语课程目录、9 个零 API 浏览器实验室、DeepTutor 双循环智能导学、OpenMAIC 六幕多智能体课堂与开源共创社区，并可按需搭配付费的博士团队真人商业与 AI 导师服务，主力支持线上线下结合的 Arkhe Youth 孵化营（9-18 岁），同时向 18+ 成人开放，覆盖远程 AI 教学与实践、AI 教育出海、OPC 一人公司商业辅导与跨境商业咨询。

![ArkheCamp 12 Departments x 7 Pillars 1,060-Course Matrix](./media/curriculum-matrix.svg)

## 1. 核心规模与教学设施总览 (Summary KPIs)

| 维度 (Dimension) | 核验数量 (Verified Count) | 说明 (Details) |
| :--- | :---: | :--- |
| 官方结构化课程 (`content/catalog/`) | **1,060** | 覆盖 7 大课程支柱 × 12 大学部 × 4 大轨道，全部具备中英双语标题、目标、动手任务与验证检查 |
| 零 API 确定性浏览器实验室 | **9** | 4 个基础算法实验台（分词/自注意力/词向量 RAG/推理扩散）+ 5 个硬核工程实验台（Micrograd/RLVR/KV Roofline/AI 单位经济/20 例 Agent 评测） |
| AI 排错与红队靶场 (`content/ranges/`) | **28** | 26 个默认开放排错靶场 + 2 个导师复核待开放靶场，覆盖幻觉、提示词注入、RAG 切片损坏、工具死循环与指标陷阱 |
| ArkheSim 复杂系统博弈仿真 (`content/simulations/`) | **4** | 算力集市拍卖、供应链牛鞭效应、双边平台冷启动流动性、创业跑道断链危机 |
| 交互工作台基础教学资产 (`content/`) | **306** | 含 191 张知识卡、42 节线性讲义、28 个靶场、12 份提示词脚手架、12 份量规、12 套商业模板与 9 张角色卡（另含 16 个辩论包、24 个研讨包、12 个选修包） |
| 双语商学与教育学文献引证 | **150** | 支撑苏格拉底防代写导师检索，拒绝代写作业并输出带引用的引导提问 |
| DeepTutor 双循环智能导学引擎 | **6 模式 / 26 概念 DAG** | 循环 1 分析与防代写校验 + 循环 2 解题与交互可视化生成，内置贝叶斯掌握度追踪 (BKT) 与终身学习记忆 |
| OpenMAIC 多智能体交互课堂 | **6 幕状态机 / 3 角色** | 博士导师、实证派同学、质疑派同学协同演绎：板书讲义、多角色对话、立场测验、沙盒实验、互动擂台与复盘白板 |
| 课程上传转化工坊与社区共创 | **120 MB 视频 + 开源社区** | 支持 MP4/WebM 上传、准备度与协议门禁、导师指派与学生选课、Datawhale 式组队学习营、打卡笔记与 Extra-Chapter 共创提案 |

### 轨道与难度分布 (Tracks & Difficulty)

同一门课程可面向多个相邻年龄或经验段开放（因此各轨道计数之和大于 1,060）：

| 轨道 ID | 中文名称 | English Track | 适用课程数 |
| :--- | :--- | :--- | :---: |
| `track_a` | 9-11 岁启蒙轨 | Ages 9-11 (Track A) | **161** |
| `track_b` | 12-15 岁实践轨 | Ages 12-15 (Track B) | **443** |
| `track_c` | 16-18 岁进阶轨 | Ages 16-18 (Track C) | **996** |
| `adult` | 18+ 成人与 OPC 轨 | 18+ Adult / OPC | **928** |

难度分布：L1 启蒙观察 **40** 门 · L2 基础实操 **277** 门 · L3 进阶建模 **418** 门 · L4 硬核工程 **280** 门 · L5 架构与研究 **45** 门。

## 2. 十二大学部 × 七大支柱课程矩阵 (12 × 7 Exact Matrix)

| 学部 (Department) | REQ<br>必修课 | KNW<br>知识课 | LAB<br>实验课 | ELV<br>自选课 | EXT<br>拓展课 | SEM<br>讨论课 | DEB<br>辩论课 | 合计<br>Total |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **DEPT-01** AI 算法原理与数学基座<br><sub>AI Math & Core Foundations</sub> | 10 | 60 | 19 | 3 | 0 | 6 | 1 | **99** |
| **DEPT-02** 现代大模型、推理与后训练<br><sub>LLMs, Reasoning & Post-Training</sub> | 10 | 80 | 51 | 0 | 0 | 12 | 1 | **154** |
| **DEPT-03** Agent 工程、MCP、RAG 与评测<br><sub>Agent Harness, MCP, RAG & Evals</sub> | 10 | 40 | 39 | 8 | 0 | 8 | 5 | **110** |
| **DEPT-04** AI 系统、端侧推理、具身与多模态<br><sub>AI Systems, Edge, Multimodal & Robotics</sub> | 10 | 40 | 25 | 47 | 0 | 8 | 5 | **135** |
| **DEPT-05** 精益创业、客户发现与 MVP 验证<br><sub>Lean Venture, Mom Test & MVP</sub> | 10 | 0 | 10 | 6 | 0 | 9 | 4 | **39** |
| **DEPT-06** MBA 核心商学：经济、财务与定价<br><sub>MBA Core: Economics, Finance & Pricing</sub> | 10 | 0 | 13 | 11 | 0 | 9 | 11 | **54** |
| **DEPT-07** 竞争战略、护城河与增长营销<br><sub>Strategy, Moats & GTM Marketing</sub> | 10 | 0 | 5 | 25 | 10 | 10 | 6 | **66** |
| **DEPT-08** OPC 一人公司、独立产品与跨境出海<br><sub>OPC, Indie Products & Cross-Border</sub> | 10 | 0 | 2 | 15 | 0 | 9 | 6 | **42** |
| **DEPT-09** 复杂系统、博弈论与科学计算<br><sub>Complex Systems, Game Theory & AI4Science</sub> | 10 | 0 | 6 | 32 | 48 | 0 | 7 | **103** |
| **DEPT-10** 认知科学、科技史与设计叙事<br><sub>Cognitive Science, Tech History & Design</sub> | 10 | 0 | 3 | 24 | 58 | 0 | 10 | **105** |
| **DEPT-11** 商法、知识产权、开源合规与治理<br><sub>Law, IP, OSS Licensing & AI Governance</sub> | 10 | 0 | 6 | 8 | 24 | 18 | 27 | **93** |
| **DEPT-12** 批判性思维、案例研讨与对抗辩论<br><sub>Critical Thinking, Case Study & Debate</sub> | 10 | 0 | 1 | 1 | 0 | 31 | 17 | **60** |
| **总计 (Total)** | **120** | **220** | **180** | **180** | **140** | **120** | **100** | **1,060** |

## 3. 七大课程支柱逐项拆解 (Detailed Breakdown by Pillar)

### 3.1 必修课 (Core Required · `REQ` · 120 门)

- **定位**：面向全学段的核心底层原理与实战主干课程，每学部各设 10 门。
- **轨道覆盖**：`track_a` 31 门 · `track_b` 81 门 · `track_c` 109 门 · `adult` 108 门。
- **版权与双绿防火墙**：全部 120 门课程主体均为绿名单原创或商业友好改编（`CC-BY-4.0` 37 门、`Original` 35 门、`MIT` 28 门、`Apache-2.0` 14 门、`CC-BY-3.0` 6 门）；其中 36 门附带仅外链延伸阅读（共 36 条 `External-Link-Only` 链接，正文零搬运）。
- **主要联动实验与工坊**：`build_bench` (11)、`agent_eval` (9)、`debate_arena` (9)、`ai_margin` (8)、`seminar_studio` (7)、`arkhesim` (6)。

| 模块编号与编码区间 | 门数 | 归属学部 | 核心子主题 (Subtopics) | 代表课程 (Flagship Examples) | 关联实验/工坊 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **REQ-01**<br>`REQ-01-001` .. `REQ-01-010` | 10 | `DEPT-01` | 分词与概率采样、语义表示与向量空间、泛化与统计直觉、反向传播与梯度 等 8 个子主题 | `REQ-01-001` 认识 AI 猜下一个字：切词碎片与概率转盘 (How AI Guesses the Next Word: Tokens & Spinner Odds)<br>`REQ-01-006` 学习率、损失曲面与梯度爆炸/消失诊脉 (Learning Rates, Loss Surfaces & Gradient Pathologies) | `embedding`, `micrograd`, `reasoning`, `tokenizer` |
| **REQ-02**<br>`REQ-02-001` .. `REQ-02-010` | 10 | `DEPT-02` | 自注意力机制、现代 Transformer 架构、快思考与慢思考、幻觉与谄媚防御 等 10 个子主题 | `REQ-02-001` 自注意力聚光灯：查询、键与值的协作机制 (Self-Attention Spotlight: Queries, Keys & Values)<br>`REQ-02-006` SFT 对话模板与 LoRA 低秩适配入门 (Chat Templates, SFT Data & LoRA Fine-Tuning) | `agent_eval`, `ai_margin`, `attention`, `embedding` +4 |
| **REQ-03**<br>`REQ-03-001` .. `REQ-03-010` | 10 | `DEPT-03` | 规格驱动开发、反黑盒代码阅读、工程质量与版本控制、开卷检索增强 等 10 个子主题 | `REQ-03-001` 积木造物：先写 5 行微规格，再造首个可测原型 (Build Like Lego: 5-Line Micro-Spec to First Prototype)<br>`REQ-03-006` ReAct 思考-行动-观察循环与步数熔断设计 (ReAct Loop: Thought-Action-Observation & Step Caps) | `agent_eval`, `build_bench`, `embedding` |
| **REQ-04**<br>`REQ-04-001` .. `REQ-04-010` | 10 | `DEPT-04` | 多模态感知基础、视觉创作工作流、API 延迟与成本、显存与屋顶线模型 等 10 个子主题 | `REQ-04-001` AI 的眼睛和耳朵：图像切片、语音转写与跨模态对齐 (Eyes & Ears for AI: Vision Patches, ASR & Alignment)<br>`REQ-04-006` 端侧隐私优先 AI：本地模型选型与 GGUF/MLX 运行 (Local Privacy-First AI: GGUF, llama.cpp & MLX) | `ai_margin`, `build_bench`, `kv_roofline` |
| **REQ-05**<br>`REQ-05-001` .. `REQ-05-010` | 10 | `DEPT-05` | 问题发现、问题界定、效应逻辑与可承受损失、客户访谈 等 10 个子主题 | `REQ-05-001` 三问法与现场静默观察：抓出每周高频真烦恼 (The Three-Question Method & 5-Min Field Observation)<br>`REQ-05-006` 纸面草图与 60 秒核心链路：砍掉 80% 装饰功能 (Paper Sketches & 60-Second Core Flows: Cut 80% Bloat) | `arkhesim`, `build_bench` |
| **REQ-06**<br>`REQ-06-001` .. `REQ-06-010` | 10 | `DEPT-06` | 基础账本与毛利、成本结构拆解、单位经济模型、价值定价策略 等 10 个子主题 | `REQ-06-001` 小摊账本与 15% 损耗安全垫：别卖一份亏一份 (Mini-Stall Ledger & 15% Waste Buffer: Never Lose Per Sale)<br>`REQ-06-006` 证据九宫格画布：区分已证实事实与待检验假设 (Evidence-Tagged 9-Box Business Model Canvas) | `ai_margin` |
| **REQ-07**<br>`REQ-07-001` .. `REQ-07-010` | 10 | `DEPT-07` | 海滩头市场、替代品与切换成本、冷启动获客渠道、留存队列分析 等 10 个子主题 | `REQ-07-001` 缩小战场：海滩头市场界定与“为什么是现在” (Beachhead Markets & The 'Why Now' Timing Check)<br>`REQ-07-006` SEO 与 GEO 可被引用内容资产：从问答积累自然流量 (SEO & GEO Assets: Writing Evidence-Backed Guides) | `build_bench`, `debate_arena` |
| **REQ-08**<br>`REQ-08-001` .. `REQ-08-010` | 10 | `DEPT-08` | 首笔真实收款、个人专注与节奏、三问复盘习惯、一人公司架构 等 10 个子主题 | `REQ-08-001` 集市摆摊收款 20 至 200 元：完整体验成交与找零 (Mini-Stall First Sales ($3-$30): Closing & Cash Tracking)<br>`REQ-08-006` 协作者透明贡献记录与万分比分润合约基础 (Transparent Co-Creator Splits & Basis-Point Ledgers) | `agent_eval`, `ai_margin`, `build_bench`, `debate_arena` |
| **REQ-09**<br>`REQ-09-001` .. `REQ-09-010` | 10 | `DEPT-09` | 反馈环与瓶颈、因果推断直觉、数据清洗与审计、偏差与公平性 等 10 个子主题 | `REQ-09-001` 存量流量与反馈环：识别系统里的正负增强与瓶颈 (Stocks, Flows & Feedback Loops: Finding Real Bottlenecks)<br>`REQ-09-006` 供需曲线、价格弹性与二价密封拍卖直觉 (Supply, Demand, Elasticity & Vickrey Auction Intuition) | `agent_eval`, `ai_margin`, `arkhesim` |
| **REQ-10**<br>`REQ-10-001` .. `REQ-10-010` | 10 | `DEPT-10` | 以人为本共情、界面清晰度设计、无障碍与包容设计、认知偏差识别 等 10 个子主题 | `REQ-10-001` 观察与共情地图：从嘴上说的听出真正做到的 (Empathy Maps: Separating What People Say vs Actually Do)<br>`REQ-10-006` 论文与长材料三遍读法：快扫结构、抓证据、挑漏洞 (Three-Pass Reading: Scan Structure, Evidence & Gaps) | `build_bench`, `debate_arena`, `seminar_studio` |
| **REQ-11**<br>`REQ-11-001` .. `REQ-11-010` | 10 | `DEPT-11` | 开源协议红绿灯、署名与 DCO 规范、未成年人与隐私保护、版权与知识产权基础 等 10 个子主题 | `REQ-11-001` 开源许可证红绿灯：MIT/Apache 与 NC/GPL 商用边界 (OSS License Lights: MIT/Apache vs NC & Copyleft Risks)<br>`REQ-11-006` AI 生成内容的商业使用边界、标识披露与事实核责 (AI-Generated Content Disclosure, Rights & Liability) | `agent_eval`, `debate_arena` |
| **REQ-12**<br>`REQ-12-001` .. `REQ-12-010` | 10 | `DEPT-12` | 论证结构拆解、识别逻辑谬误、钢人论证法、证据金字塔 等 10 个子主题 | `REQ-12-001` 可证伪主张：把空洞口号拆解为前提、证据与反例条件 (Falsifiable Claims: Premises, Evidence & Kill Conditions)<br>`REQ-12-006` 九席盲审量表：多视角独立挑刺与证据打分 (9-Seat Blind Review: Multi-Lens Rubrics & Calibration) | `debate_arena`, `seminar_studio` |

### 3.2 知识课 (Knowledge Frontier · `KNW` · 220 门)

- **定位**：覆盖 AI 数学基础、Transformer、后训练、Agent 评测与推理系统的前沿原理。
- **轨道覆盖**：`track_a` 0 门 · `track_b` 1 门 · `track_c` 220 门 · `adult` 220 门。
- **版权与双绿防火墙**：全部 220 门课程主体均为绿名单原创或商业友好改编（`MIT` 129 门、`Apache-2.0` 71 门、`CC-BY-4.0` 10 门、`Original` 10 门）；其中 26 门附带仅外链延伸阅读（共 26 条 `External-Link-Only` 链接，正文零搬运）。
- **主要联动实验与工坊**：`agent_eval` (30)、`kv_roofline` (20)、`rlvr` (14)、`attention` (13)、`micrograd` (9)、`embedding` (9)。

| 模块编号与编码区间 | 门数 | 归属学部 | 核心子主题 (Subtopics) | 代表课程 (Flagship Examples) | 关联实验/工坊 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **KNW-01**<br>`KNW-01-001` .. `KNW-01-030` | 30 | `DEPT-01` | 线性代数几何直觉、多变量微积分、概率论与统计、信息论与数值稳定 等 7 个子主题 | `KNW-01-001` 向量空间、基变换与线性组合的几何直觉 (Vector Spaces, Basis Changes & Linear Combinations)<br>`KNW-01-016` 极大似然估计（MLE）与最大后验（MAP）正则等价性 (MLE vs MAP Estimation & Regularization Equivalence) | `agent_eval`, `kv_roofline`, `micrograd`, `tokenizer` |
| **KNW-02**<br>`KNW-02-001` .. `KNW-02-030` | 30 | `DEPT-01` | 经典机器学习、特征工程、手搓自动微分、激活函数与归一化 等 9 个子主题 | `KNW-02-001` 线性回归解析解（正规方程）与岭回归 L2 稳定性 (Linear Regression Normal Equations & Ridge Stability)<br>`KNW-02-016` BatchNorm、LayerNorm 与 RMSNorm 源码对比与均值漂移 (BatchNorm vs LayerNorm vs RMSNorm Internals) | `embedding`, `micrograd`, `tokenizer` |
| **KNW-03**<br>`KNW-03-001` .. `KNW-03-040` | 40 | `DEPT-02` | 分词工程、注意力机制推导、现代 Decoder 架构、预训练工程 等 9 个子主题 | `KNW-03-001` UTF-8 字节编码与词表粒度权衡：字符、词与子词 (UTF-8 Bytes & Vocabulary Granularity Tradeoffs)<br>`KNW-03-021` z-loss 与注意力 logit 稳定性保护（防大模型尖峰崩溃） (Z-Loss & Attention Logit Stability Guards) | `agent_eval`, `attention`, `kv_roofline`, `seminar_studio` +1 |
| **KNW-04**<br>`KNW-04-001` .. `KNW-04-040` | 40 | `DEPT-02` | 对话模板与 SFT、高效适配微调、偏好对齐、奖励设计与安全 等 13 个子主题 | `KNW-04-001` 对话模板工程：System/User/Assistant 特殊词元边界设计 (Chat Template Engineering & Role Control Boundaries)<br>`KNW-04-021` GSPO 与序列级重要性比率稳定大规模 MoE RL (GSPO & Sequence-Level Ratios for Stable Large MoE RL) | `agent_eval`, `ai_margin`, `kv_roofline`, `reasoning` +1 |
| **KNW-05**<br>`KNW-05-001` .. `KNW-05-040` | 40 | `DEPT-03` | 零框架 Agent Harness、MCP 协议与安全、上下文与记忆工程、混合 RAG 引擎 等 10 个子主题 | `KNW-05-001` 手搓极简 Agent Harness：100 行可控状态循环解构 (Minimal Agent Harness: 100-Line Explicit State Loop)<br>`KNW-05-021` 上下文增强切片（Contextual Retrieval）与摘要索引双轨 (Contextual Chunk Enrichment & Parent-Child Indexing) | `agent_eval`, `ai_margin`, `embedding` |
| **KNW-06**<br>`KNW-06-001` .. `KNW-06-040` | 40 | `DEPT-04` | GPU 硬件架构、Triton 与 FlashAttention、KV Cache 与推理引擎、权重量化算法 等 10 个子主题 | `KNW-06-001` GPU 访存层级全景：寄存器、SMEM/SRAM、L2 与 HBM 带宽 (GPU Memory Hierarchy: Registers, SRAM, L2 & HBM Bandwidth)<br>`KNW-06-021` 对比学习 CLIP 与跨模态对齐：图文共享向量空间 (CLIP Contrastive Learning & Shared Image-Text Spaces) | `ai_margin`, `attention`, `embedding`, `kv_roofline` +2 |

### 3.3 实验课 (Lab Practicum · `LAB` · 180 门)

- **定位**：绑定浏览器确定性实验室、排错靶场、ArkheSim 仿真与从零编码实训。
- **轨道覆盖**：`track_a` 29 门 · `track_b` 71 门 · `track_c` 180 门 · `adult` 157 门。
- **版权与双绿防火墙**：全部 180 门课程主体均为绿名单原创或商业友好改编（`MIT` 125 门、`Apache-2.0` 42 门、`CC-BY-4.0` 13 门）；其中 180 门附带仅外链延伸阅读（共 182 条 `External-Link-Only` 链接，正文零搬运）。
- **主要联动实验与工坊**：`build_bench` (55)、`kv_roofline` (21)、`arkhesim` (16)、`micrograd` (15)、`attention` (14)、`rlvr` (14)。

| 模块编号与编码区间 | 门数 | 归属学部 | 核心子主题 (Subtopics) | 代表课程 (Flagship Examples) | 关联实验/工坊 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **LAB-01**<br>`LAB-01-001` .. `LAB-01-054` | 54 | `DEPT-01`, `DEPT-02`, `DEPT-03`, `DEPT-04` 等 5 部 | 分词器与采样实验室、注意力矩阵实验室、向量空间与检索实验室、推理链与慢思考实验室 等 9 个子主题 | `LAB-01-001` 分词器实验：BPE 字节对高频合并与词表压缩比实测 (Tokenizer Lab: Measuring BPE Pair-Merge Dynamics and Compression Ratio)<br>`LAB-01-028` Micrograd 实验：ReLU 死亡神经元（Dying ReLU）成因复现与偏置唤醒 (Micrograd Lab: Reproducing Dying ReLU Neurons & Bias Initialization Recovery) | `agent_eval`, `ai_margin`, `attention`, `embedding` +5 |
| **LAB-02**<br>`LAB-02-001` .. `LAB-02-028` | 28 | `DEPT-01`, `DEPT-02`, `DEPT-03`, `DEPT-05` 等 7 部 | AI 故障注入与红蓝靶场 | `LAB-02-001` 红蓝排错靶场：失控采购 Agent 工具死循环熔断与诚实降级 (Debugging Range: Halting Runaway MCP Procurement Tool-Retry Loops)<br>`LAB-02-015` 红蓝排错靶场：越界下诊断与开处方剂量的高危健康助手红线加固 (Debugging Range: Fencing Out Unsafe Medical Diagnoses & Prescription Advice) | `build_bench` |
| **LAB-03**<br>`LAB-03-001` .. `LAB-03-016` | 16 | `DEPT-06`, `DEPT-07`, `DEPT-09` | ArkheSim 算力集市拍卖、ArkheSim 供应链牛鞭实验室、ArkheSim 双边平台冷启动、ArkheSim 创业跑道断链危机 | `LAB-03-001` ArkheSim 算力拍卖变体：赢家诅咒基线观测与密封报价折价校准 (ArkheSim Compute Auction: Baseline Winner's Curse & Sealed-Bid Haircut Calibration)<br>`LAB-03-009` ArkheSim 双边平台变体：鸡生蛋冷启动撮合率与最小流动性拐点定位 (ArkheSim Marketplace Lab: Chicken-and-Egg Cold Start & Minimum Liquidity Tipping Point) | `arkhesim` |
| **LAB-04**<br>`LAB-04-001` .. `LAB-04-022` | 22 | `DEPT-03`, `DEPT-04`, `DEPT-05`, `DEPT-06` 等 7 部 | AI 造物台反黑盒实训、AI 造物台代码透视（Code X-Ray）、三态 UI 与移动端实测实训、QR 实证回执与第 4 站核验 等 5 个子主题 | `LAB-04-001` 造物台实训：五行微规格单编写与零死按钮单核原型落地 (Build Bench: Authoring a 5-Line Micro-Spec & Shipping a Zero-Dead-Button Core Slice)<br>`LAB-04-012` 移动扫码实训：375px 竖屏零横滚适配与 44px 单手拇指热区改造 (Mobile QR Lab: 375px Portrait Zero-Horizontal-Scroll & 44px Thumb-Target Ergonomics) | `build_bench` |
| **LAB-05**<br>`LAB-05-001` .. `LAB-05-060` | 60 | `DEPT-01`, `DEPT-02`, `DEPT-03`, `DEPT-04` | K1 手搓底层实训（pytest）、K2 手搓大模型架构实训（pytest）、K3 AI 系统与数据工程实训（pytest）、K4 后训练与推理实训（pytest） 等 6 个子主题 | `LAB-05-001` 手搓标量自动微分引擎：实现 Value 算子与反向拓扑传播（micrograd） (Build From Scratch: Scalar Autograd Value Engine & Reverse-Mode Backprop (micrograd))<br>`LAB-05-031` 手搓确定性数学符号验证器与推理答案抽取器（reasoning-from-scratch） (Build From Scratch: Deterministic Math-Answer Extractor & SymPy Verifier (reasoning-from-scratch)) | `agent_eval`, `attention`, `build_bench`, `embedding` +5 |

### 3.4 自选课 (Electives · `ELV` · 180 门)

- **定位**：按兴趣方向自由选修的工程专题、产品实作与独立创作者工作流。
- **轨道覆盖**：`track_a` 27 门 · `track_b` 93 门 · `track_c` 172 门 · `adult` 140 门。
- **版权与双绿防火墙**：全部 180 门课程主体均为绿名单原创或商业友好改编（`Original` 78 门、`CC-BY-4.0` 53 门、`MIT` 28 门、`Apache-2.0` 14 门、`CC-BY-3.0` 7 门）；其中 13 门附带仅外链延伸阅读（共 13 条 `External-Link-Only` 链接，正文零搬运）。
- **主要联动实验与工坊**：`build_bench` (28)、`ai_margin` (8)、`agent_eval` (7)、`seminar_studio` (6)、`debate_arena` (3)、`kv_roofline` (3)。

| 模块编号与编码区间 | 门数 | 归属学部 | 核心子主题 (Subtopics) | 代表课程 (Flagship Examples) | 关联实验/工坊 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **ELV-01**<br>`ELV-01-001` .. `ELV-01-030` | 30 | `DEPT-04`, `DEPT-05`, `DEPT-07`, `DEPT-08` 等 7 部 | 单文件 Canvas 引擎、音频与打击感、触控与移动端体验、首玩引导设计 等 22 个子主题 | `ELV-01-001` 零依赖 HTML5 Canvas 2D 画布初始化与 DPR 高清适配 (Zero-Dependency HTML5 Canvas Setup & HiDPI Scaling)<br>`ELV-01-016` 波函数坍缩直觉与可解迷宫随机生成算法 (Solvable Maze & Room Generation Without Dead Traps) | `build_bench`, `debate_arena` |
| **ELV-02**<br>`ELV-02-001` .. `ELV-02-030` | 30 | `DEPT-03`, `DEPT-04`, `DEPT-05`, `DEPT-06` 等 8 部 | 垂直刚需切口、行业 SOP 拆解、礼宾式人工首单、结构化抽取管线 等 30 个子主题 | `ELV-02-001` 抗原生吞噬诊断：挑选模型巨头无暇顾及的脏活细分 (Anti-Swallow Niche Audit: High-Friction Vertical Pain)<br>`ELV-02-016` 流失原因访谈与健康度预警：区分季节性停用与真失望 (Churn Diagnosis: Seasonal Pauses vs Product Failure) | `agent_eval`, `ai_margin`, `arkhesim`, `build_bench` +1 |
| **ELV-03**<br>`ELV-03-001` .. `ELV-03-030` | 30 | `DEPT-04`, `DEPT-07`, `DEPT-10`, `DEPT-11` | 品牌视觉基调、角色一致性设计、分镜与视觉节奏、扩散控制参数 等 30 个子主题 | `ELV-03-001` 极简品牌识别卡：主色、辅色、字距层级与禁用视觉清单 (Compact Brand Card: Palette, Type Scale & Don't Rules)<br>`ELV-03-016` 克制微动效设计：服务理解而非炫技拖慢节奏 (Purposeful Motion: Guiding Attention Without Clutter) | `build_bench`, `debate_arena`, `reasoning` |
| **ELV-04**<br>`ELV-04-001` .. `ELV-04-030` | 30 | `DEPT-05`, `DEPT-06`, `DEPT-07`, `DEPT-08` 等 7 部 | 出海市场筛选、跨文化客户访谈、跨境成本到岸账、MoR 与税号合规 等 30 个子主题 | `ELV-04-001` 海外海滩头市场筛选：需求密度、支付便利度与文化距离 (Picking Your First Export Market: Demand, Payments & Fit)<br>`ELV-04-016` 跨境供应链选品与打样核验：最小起订量与品控抽检单 (Supplier Vetting: MOQ Risk, Golden Samples & QC Checks) | `ai_margin`, `debate_arena`, `seminar_studio` |
| **ELV-05**<br>`ELV-05-001` .. `ELV-05-030` | 30 | `DEPT-04`, `DEPT-07`, `DEPT-09`, `DEPT-11` | 端侧模型量化、端侧带宽屋顶线、离线隐私智能体、边缘视觉推理 等 30 个子主题 | `ELV-05-001` GGUF 与 MLX 本地模型量化选型：Q4_K_M vs Q8 精度体积权衡 (Local Quantization: GGUF Q4_K_M vs Q8 Speed & Quality)<br>`ELV-05-016` ESP32 与树莓派分工：硬实时控制与 AI 推理双脑架构 (Dual-Brain Builds: MCU Real-Time Control + Linux AI Host) | `agent_eval`, `ai_margin`, `embedding`, `kv_roofline` +2 |
| **ELV-06**<br>`ELV-06-001` .. `ELV-06-030` | 30 | `DEPT-01`, `DEPT-09`, `DEPT-10`, `DEPT-11` | 开放科学数据源、数据质量体检、科学假设与预注册、对照组与实验设计 等 30 个子主题 | `ELV-06-001` 开放科学与公共数据集获取：许可证核验与元数据建档 (Sourcing Open Science Data: Licenses & Provenance Logs)<br>`ELV-06-016` 流行病传播 SIR 与人口增长离散差分模拟直觉 (Discrete SIR & Growth Simulations: Exploring Thresholds) | `seminar_studio` |

### 3.5 拓展课 (Cross-Disciplinary · `EXT` · 140 门)

- **定位**：跨学科系统思维、博弈论、科学计算、认知心理与科技史。
- **轨道覆盖**：`track_a` 26 门 · `track_b` 93 门 · `track_c` 140 门 · `adult` 140 门。
- **版权与双绿防火墙**：全部 140 门课程主体均为绿名单原创或商业友好改编（`CC-BY-4.0` 122 门、`CC-BY-3.0` 17 门、`MIT` 1 门）；其中 140 门附带仅外链延伸阅读（共 140 条 `External-Link-Only` 链接，正文零搬运）。
- **主要联动实验与工坊**：`seminar_studio` (28)、`build_bench` (24)、`arkhesim` (22)、`agent_eval` (6)、`ai_margin` (2)、`tokenizer` (2)。

| 模块编号与编码区间 | 门数 | 归属学部 | 核心子主题 (Subtopics) | 代表课程 (Flagship Examples) | 关联实验/工坊 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **EXT-01**<br>`EXT-01-001` .. `EXT-01-028` | 28 | `DEPT-09` | 重复博弈与合作演化、策略均衡与随机化、公共资源与制度设计、微观偏好与宏观涌现 等 28 个子主题 | `EXT-01-001` 囚徒困境与重复博弈中的信任演化 (Prisoner's Dilemma and Emergent Cooperation in Iterated Games)<br>`EXT-01-015` 进化稳定策略与鹰鸽博弈中的群体均衡 (Evolutionarily Stable Strategies and Hawk-Dove Population Dynamics) | `agent_eval`, `arkhesim`, `build_bench` |
| **EXT-02**<br>`EXT-02-001` .. `EXT-02-024` | 24 | `DEPT-10` | 认知架构与启发式、行为经济学偏好模型、人机回音室与迎合防范、记忆与学习科学 等 24 个子主题 | `EXT-02-001` 双系统认知架构与启发式判断的错误边界 (Dual-Process Cognition and the Error Boundaries of Heuristics)<br>`EXT-02-013` 双曲贴现、延迟满足与跨期承诺装置设计 (Hyperbolic Discounting, Time Inconsistency, and Commitment Devices) | `agent_eval`, `arkhesim`, `build_bench`, `seminar_studio` |
| **EXT-03**<br>`EXT-03-001` .. `EXT-03-024` | 24 | `DEPT-10` | 商业信息基础设施史、工业革命与通用技术、生产率悖论与流程再造、科研组织史 等 24 个子主题 | `EXT-03-001` 印刷术、复式记账与近代商业信息基础设施诞生 (Printing Press, Double-Entry Bookkeeping, and Commercial Infrastructure)<br>`EXT-03-013` 移动互联网十年格局演变：从浏览器入口到超级应用生态 (Mobile Decade Shift: From Open Web Browsers to Super-App Ecosystems) | `ai_margin`, `build_bench`, `seminar_studio` |
| **EXT-04**<br>`EXT-04-001` .. `EXT-04-024` | 24 | `DEPT-11` | 知识产权基础体系、著作权与AI权属边界、合理使用与训练数据版权、专利战略与防御性公开 等 24 个子主题 | `EXT-04-001` 知识产权四大支柱全景：著作权、专利、商标与商业秘密 (Four Pillars of Intellectual Property: Copyright, Patents, Trademarks, and Trade Secrets)<br>`EXT-04-013` 合同法核心要件：要约、承诺、对价与电子签署效力 (Contract Law Essentials: Offer, Acceptance, Consideration, and E-Signatures) | `agent_eval`, `ai_margin`, `build_bench`, `seminar_studio` |
| **EXT-05**<br>`EXT-05-001` .. `EXT-05-020` | 20 | `DEPT-09` | 计算结构生物学、AI 药物研发管线、医学影像与临床泛化、临床决策与安全护栏 等 20 个子主题 | `EXT-05-001` 蛋白质结构预测革命：从同源建模到 AlphaFold 与几何深度学习 (Protein Structure Prediction: From Homology Modeling to Geometric Deep Learning)<br>`EXT-05-011` 精准农业计算机视觉：病虫害识别与变量灌溉节水模型 (Precision Agriculture Vision: Pest Detection and Variable-Rate Irrigation) | `agent_eval`, `arkhesim`, `build_bench`, `micrograd` +3 |
| **EXT-06**<br>`EXT-06-001` .. `EXT-06-020` | 20 | `DEPT-07`, `DEPT-10` | 原则性谈判架构、议价策略与多议题打包、多方联盟与利益图谱、团队心理安全与复盘 等 20 个子主题 | `EXT-06-001` 哈佛原则性谈判法：BATNA、ZOPA 与共同价值创造 (Principled Negotiation: BATNA, ZOPA, and Integrative Value Creation)<br>`EXT-06-011` 高效能招聘面试设计：结构化工作样本评测与偏见控制 (Structured Hiring Design: Work-Sample Tests and Interview Bias Controls) | `agent_eval`, `seminar_studio` |

### 3.6 讨论课 (Case Seminar · `SEM` · 120 门)

- **定位**：两难困境、商业案例复盘与 AI 奠基论文的结构化研讨。
- **轨道覆盖**：`track_a` 11 门 · `track_b` 50 门 · `track_c` 95 门 · `adult` 103 门。
- **版权与双绿防火墙**：全部 120 门课程主体均为绿名单原创或商业友好改编（`CC-BY-4.0` 85 门、`Apache-2.0` 18 门、`MIT` 17 门）；其中 120 门附带仅外链延伸阅读（共 124 条 `External-Link-Only` 链接，正文零搬运）。
- **主要联动实验与工坊**：`seminar_studio` (52)、`ai_margin` (24)、`kv_roofline` (11)、`agent_eval` (9)、`build_bench` (6)、`arkhesim` (5)。

| 模块编号与编码区间 | 门数 | 归属学部 | 核心子主题 (Subtopics) | 代表课程 (Flagship Examples) | 关联实验/工坊 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **SEM-01**<br>`SEM-01-001` .. `SEM-01-040` | 40 | `DEPT-11`, `DEPT-12` | 校园公共资源两难、社区共治两难、团队协作与公平两难、极端资源配额两难 等 40 个子主题 | `SEM-01-001` 校园图书角漂流书丢失：赔偿制度还是信任积分 (Classroom Library Missing Books: Replacement Fines vs Trust Points)<br>`SEM-01-021` 高中研究项目使用LLM润色论文：学术辅助边界与透明声明标准 (High School Research LLM Assistance: Editing Boundaries and Disclosure Rules) | `ai_margin`, `arkhesim`, `build_bench`, `seminar_studio` |
| **SEM-02**<br>`SEM-02-001` .. `SEM-02-045` | 45 | `DEPT-05`, `DEPT-06`, `DEPT-07`, `DEPT-08` 等 5 部 | 薄封装产品失效复盘、客户发现与伪需求、精益最小可行验证、深度访谈与证据伪证 等 45 个子主题 | `SEM-02-001` 套壳墓地复盘：通用 PDF 问答产品为何被原生模型吞噬 (Wrapper Graveyard Autopsy: Why Generic PDF Chat Apps Collapsed)<br>`SEM-02-023` 开发者社区口碑飞跃：靠基准评测报告与开源样例赢得首发流量 (Developer GTM Case: Winning Organic Adoption via Reproducible Benchmarks) | `agent_eval`, `ai_margin`, `arkhesim`, `kv_roofline` +1 |
| **SEM-03**<br>`SEM-03-001` .. `SEM-03-035` | 35 | `DEPT-01`, `DEPT-02`, `DEPT-03`, `DEPT-04` 等 5 部 | 计算机视觉奠基论文、深层优化与残差通路、优化器数学原理、Transformer 核心架构 等 35 个子主题 | `SEM-03-001` AlexNet 与深度卷积网络开启 GPU 视觉时代论文精读 (AlexNet (2012): Deep CNNs, ReLU, Dropout, and GPU Training Teardown)<br>`SEM-03-018` Constitutional AI 宪法式对齐与 RLAIF 合成反馈拆解 (Constitutional AI (2022): Self-Critique and RLAIF Alignment Teardown) | `agent_eval`, `ai_margin`, `attention`, `build_bench` +6 |

### 3.7 辩论课 (Structured Debate · `DEB` · 100 门)

- **定位**：逻辑谬误识别、五大赛制与红蓝军投委会盲审对抗。
- **轨道覆盖**：`track_a` 37 门 · `track_b` 54 门 · `track_c` 80 门 · `adult` 60 门。
- **版权与双绿防火墙**：全部 100 门课程主体均为绿名单原创或商业友好改编（`CC-BY-4.0` 97 门、`MIT` 3 门）；其中 100 门附带仅外链延伸阅读（共 119 条 `External-Link-Only` 链接，正文零搬运）。
- **主要联动实验与工坊**：`debate_arena` (100)。

| 模块编号与编码区间 | 门数 | 归属学部 | 核心子主题 (Subtopics) | 代表课程 (Flagship Examples) | 关联实验/工坊 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **DEB-01**<br>`DEB-01-001` .. `DEB-01-020` | 20 | `DEPT-05`, `DEPT-06`, `DEPT-09`, `DEPT-10` 等 6 部 | 逻辑谬误黄牌演练、卡尔波普尔 3v3 实战 | `DEB-01-001` 拆穿稻草人谬误：准确复述 AI 护栏主张后再交锋 (Disarming the Straw Man: Steelmanning AI Guardrail Claims Before Clash)<br>`DEB-01-011` 拉回跑偏议题：破解情绪化转移焦点与红鲱鱼话术 (Reeling Back Red Herrings: Countering Emotional Distractions Under Cross-Exam) | `debate_arena` |
| **DEB-02**<br>`DEB-02-001` .. `DEB-02-020` | 20 | `DEPT-02`, `DEPT-04`, `DEPT-05`, `DEPT-06` 等 8 部 | 林肯-道格拉斯 1v1 价值对抗 | `DEB-02-001` 校园创意赛：AI 共创作品该与纯手工组同台还是分道评分 (Youth Creative Contests: Mix Human-AI Co-Creations With Handmade or Split Tracks?)<br>`DEB-02-011` 算法招聘初筛：剥离人类主观偏见还是固化历史数据歧视 (Algorithmic Resume Screening: Removing Human Bias or Locking In Past Discrimination?) | `debate_arena` |
| **DEB-03**<br>`DEB-03-001` .. `DEB-03-020` | 20 | `DEPT-03`, `DEPT-04`, `DEPT-06`, `DEPT-07` 等 8 部 | 英国议会制 4x2 战略政策辩论 | `DEB-03-001` 开源前沿大模型权重总体上让世界更安全还是更危险 (Do Open-Weights Frontier Models Make the World Safer or More Dangerous Overall?)<br>`DEB-03-011` 企业级 AI 定价范式：按 Token 用量计费 vs 按业务结果成功收费 (Enterprise AI Pricing: Metered Token Usage vs Outcome-Based Success Billing) | `debate_arena` |
| **DEB-04**<br>`DEB-04-001` .. `DEB-04-020` | 20 | `DEPT-01`, `DEPT-03`, `DEPT-04`, `DEPT-06` 等 9 部 | 牛津制 2v2 观众票移公听赛 | `DEB-04-001` 学校应以现场口头答辩取代传统书面读后感吗 (Should Schools Replace Written Book Reports With Live Oral Defenses?)<br>`DEB-04-011` AI 搜索每引用一次原创文章就应自动向作者结算微额版税吗 (Should AI Search Engines Pay Micro-Royalties Every Time They Cite an Original Article?) | `debate_arena` |
| **DEB-05**<br>`DEB-05-001` .. `DEB-05-020` | 20 | `DEPT-03`, `DEPT-04`, `DEPT-05`, `DEPT-06` 等 9 部 | 红蓝军 IC 投委会对抗 | `DEB-05-001` 红蓝军 IC 盲审：300 个问卷点赞却零陌生人预付的校园错题本 (Red-Team IC Audit: Campus Error-Log App With 300 Likes and Zero Paid Pre-Orders)<br>`DEB-05-011` 红蓝军 IC 盲审：靠拉新补贴撑出日活却停补即死的校园技能交换平台 (Red-Team IC Audit: Campus Skill-Swap Marketplace Dying the Day Referral Subsidies Stop) | `debate_arena` |

## 4. 九大零 API 浏览器实验室与四大实战工坊 (Labs & Studios)

所有浏览器实验室均在客户端确定性运行，无需配置外部模型 API Key 即可进行教学演示与随堂实测：

| 标识 (`linked_lab_id`) | 类型 | 中文名称 | English Name | 关联课程数 |
| :--- | :--- | :--- | :--- | :---: |
| `tokenizer` | 基础算法台 (1/9) | 分词与温度实验室 | Tokenizer & Temperature Lab | **22** |
| `attention` | 基础算法台 (2/9) | 自注意力聚光灯实验室 | Self-Attention Spotlight Lab | **32** |
| `embedding` | 基础算法台 (3/9) | 词向量星空与 RAG 拒答实验室 | Embedding Galaxy & RAG Lab | **24** |
| `reasoning` | 基础算法台 (4/9) | 慢思考推理与扩散步进实验室 | Reasoning & Diffusion Lab | **21** |
| `micrograd` | 硬核工程台 (5/9) | Micrograd 标量自动微分计算图 | Micrograd Autograd DAG Lab | **30** |
| `rlvr` | 硬核工程台 (6/9) | SFT / DPO / GRPO 后训练与 RLVR 沙盒 | Post-Training & RLVR Sandbox | **33** |
| `kv_roofline` | 硬核工程台 (7/9) | KV-Cache 显存与 Roofline 算力屋顶台 | KV-Cache & Roofline Lab | **59** |
| `ai_margin` | 商业工程台 (8/9) | AI 算力单位经济与路由毛利实验室 | AI Unit Margin & Routing Lab | **55** |
| `agent_eval` | 评测安全台 (9/9) | 20 例 Agent 评测与 MCP 权限沙盒 | 20-Case Agent Eval & MCP Lab | **75** |
| `build_bench` | 造物工坊 | 5 行微规格离线造物台 (Build Bench) | 5-Line Spec Offline Build Bench | **124** |
| `arkhesim` | 系统仿真工坊 | ArkheSim 复杂系统沙盒 | ArkheSim Complex-Systems Sandbox | **50** |
| `seminar_studio` | 研讨工坊 | 高阶研讨室 (Seminar Studio) | High-Agency Seminar Studio | **99** |
| `debate_arena` | 辩论工坊 | 五大赛制辩论擂台 (Debate Arena) | 5-Format Debate Arena | **112** |

### 4.1 互动知识小游戏：Transformer 王国大冒险（5 大世界）与星火字堡（3D）

除 9 大浏览器实验室外，ArkheCamp 内置两款原创离线 HTML 互动知识小游戏（均为 `MIT` 协议、零外部网络请求、中英双语），直接嵌入 AI 启蒙中心、1,060 门课程目录与沉浸课堂。

#### 游戏 1：Transformer 王国大冒险（2D 16-bit · 5 大世界）

面向 9-12 岁小学段以及青少年与成人学习者，支持在 GitHub Pages 免安装离线打开（[5 大世界地图](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?lang=zh-CN) / [English](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?lang=en)）。5 个世界串联起从原始文本到输出词元的完整推理流程，配套 5 个弹窗原理小玩具、实时 `? 提示`、5 阶段图鉴错因诊断、三星评定与全链路动画回放。

| 世界 | 闯关玩法 | 对应 Transformer 原理 | 关联课程锚点 | 直达试玩 |
| :--- | :--- | :--- | :--- | :--- |
| **World 1** | 顶砖块合并 BPE 子词 + 二维语义星空（`King - Man + Woman = Queen`、`东京 - 日本 + 法国 = 巴黎`） | 子词分词合并与语义向量空间加减 | `REQ-01-001`, `LAB-01-001..004`, `KNW-03-003` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=1&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=1&lang=en) |
| **World 2** | 钟楼 RoPE 旋转齿轮 + 冲突雷达 + 相对距离平移 + 32K 外推 | 旋转位置编码与星盘表盘（`Dog bites man` vs `Man bites dog`） | `SEM-03-008`, `REQ-02-002` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=2&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=2&lang=en) |
| **World 3** | 双头聚光灯舞台 + Softmax 100% 电量守恒 + 因果遮罩玻璃盾 + 第三幕“苹果”消歧首领战 | 多头自注意力、因果遮罩与多义词上下文消歧（`咬一口红苹果很甜，再打开苹果 -> 手机`） | `REQ-02-001`, `SEM-03-004`, `KNW-01-018` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=3&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=3&lang=en) |
| **World 4** | 地下 `+x` 残差直通管道 + RMSNorm 稳压灯 + 三层信号示波器 + FFN 书架（`[Paris]`）+ KV-Cache GQA 4:1 压缩对比滑动窗口失忆 | 残差通路、归一化稳压、前馈知识查询与 KV-Cache 显存权衡 | `REQ-02-002`, `REQ-04-004`, `LAB-01-006`, `SEM-03-002`, `SEM-02-010` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=4&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=4&lang=en) |
| **World 5** | 投机解码接力（`1B` 草拟 + `70B` 并行校验）、`Beam=3` 并行管道、带 `Top-p 90%` 截断闸门的实时四柱 Softmax 图表、`5-1` / `5-2` 双赛道 | 温度与核采样（`Top-p`）截断、束搜索与投机解码加速 | `REQ-01-002`, `LAB-01-005` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=5&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=5&lang=en) |

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-01-overworld.jpg" alt="Transformer 王国五岛大地图" width="100%" />
      <p><strong>1. 五岛大地图</strong><br /><sub>展示 5 大世界地形、三星记录、石桥、瀑布、帆船与 <code>START HERE!</code> 起点指引。</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-02-widgets.jpg" alt="课前弹窗交互原理小玩具" width="100%" />
      <p><strong>2. 课前交互原理小玩具</strong><br /><sub>温度与 <code>Top-p 90%</code> 滑杆玩具，以及面向 9-12 岁的可点击手电筒注意力玩具。</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-03-world1-nebula.jpg" alt="第 1 世界第二幕语义向量星空" width="100%" />
      <p><strong>3. 第 1 世界：语义向量星空</strong><br /><sub>在二维语义空间体验向量加减（<code>东京 - 日本 + 法国 = 巴黎</code> / <code>Tokyo - Japan + France = Paris</code>）。</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-04-world2-clocktower.jpg" alt="第 2 世界钟楼 RoPE 齿轮与冲突雷达" width="100%" />
      <p><strong>4. 第 2 世界：钟楼 RoPE 齿轮与冲突雷达</strong><br /><sub>星盘表盘与冲突雷达对比 <code>Dog bites man</code> 与 <code>Man bites dog</code> 的位置编码差异。</sub></p>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-05-world3-apple-boss.jpg" alt="第 3 世界多义词苹果首领战" width="100%" />
      <p><strong>5. 第 3 世界：多义词“苹果”上下文消歧</strong><br /><sub>双头聚光灯束与因果遮罩玻璃盾完成 <code>咬一口红苹果很甜，再打开苹果 -&gt; 手机</code> 语义消歧。</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-06-world4-cavern.jpg" alt="第 4 世界水晶残差洞窟与 KV-Cache" width="100%" />
      <p><strong>6. 第 4 世界：水晶残差洞窟与 KV-Cache</strong><br /><sub><code>+x</code> 残差直通管道、RMSNorm 稳压灯、FFN 书架 <code>[Paris]</code>、三层示波器与 GQA 4:1 活塞。</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-07-world5-castle.jpg" alt="第 5 世界多场景解码城堡冲刺" width="100%" />
      <p><strong>7. 第 5 世界：解码城堡冲刺</strong><br /><sub><code>Beam=3</code> 并行管道、<code>70B</code> 并行校验扫描、带 <code>Top-p 90%</code> 闸门的实时四柱 Softmax 图表与 <code>5-1</code> / <code>5-2</code> 赛道。</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-08-mobile-stars.jpg" alt="390x844 手机竖屏与三星通关弹窗" width="100%" />
      <p><strong>8. 手机竖屏（<code>390×844</code>）与三星通关</strong><br /><sub>竖屏大地图触控布局与附带 AI 博士冷知识的三星过关弹窗。</sub></p>
    </td>
  </tr>
</table>

#### 游戏 2：星火字堡：移动炉心城堡（3D Three.js · 3 幕闯关 + 8 站图鉴 · MIT）

**《星火字堡：移动炉心城堡》**（*Spark Hearth: Moving Word-Castle*）与《Transformer 王国大冒险》分关拆解互补，以单文件 `885.8 KiB` 离线 HTML（内嵌 `MIT` 许可的 `Three.js r187`，零外部请求）提供 3 幕递进 3D 关卡与 8 站交互式大模型原理图鉴，涵盖切词与门牌号位置打乱、香味丝带自注意力、未来迷雾墙因果遮罩、锅炉房 FFN、残差钢梁、实时炉温旋钮 `T`（演示 `T=1.8` 过热幻觉与 `T=0.7` 稳态星环）、自回归长句接力与故事/专业双模式切换。支持访问 [独立 Demo 主页](https://jiangweiken22-cmd.github.io/spark-hearth/) 与 [独立开源仓库](https://github.com/jiangweiken22-cmd/spark-hearth)，也可从 ArkheCamp 内置入口直接试玩（[中文版](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=zh-CN) · [English](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=en) · [8 站图鉴](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?codex=1&lang=zh-CN)），并在 AI 启蒙中心、课程目录与沉浸课堂中联动弹出。

| 章节 / 模式 | 3D 交互映射 | 对应 Transformer 机制 | 关联课程锚点 | 直达试玩 |
| :--- | :--- | :--- | :--- | :--- |
| **第 1 幕 · 饥饿的城堡** | 带 `1..6` 门牌号的字堡、金色香味丝带、中央圆石锅炉房、楼体外露钢梁、三层叠楼与云海星环 | 切词、位置编码、自注意力、FFN、残差连接与 Softmax 下一字预测 | `REQ-01-001`, `REQ-02-001`, `REQ-02-002`, `LAB-01-001..004` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?chapter=1&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?chapter=1&lang=en) |
| **第 2 幕 · 真假苹果大迷案** | 位置编码打乱切换、未来迷雾墙遮蔽后文、双语义语境消歧（水果 vs 手机） | 一词多义上下文消歧、位置编码作用与下三角因果遮罩（Causal Mask） | `SEM-03-004`, `SEM-03-008`, `KNW-01-018` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?chapter=2&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?chapter=2&lang=en) |
| **第 3 幕 · 失控的炉温** | 实时炉温旋钮（`T=1.8` 过热幻觉调回 `T=0.7` 稳态分布）与极光终章多词接力 | Temperature 温度缩放、幻觉成因排查与自回归循环生成（Autoregressive Loop） | `REQ-01-002`, `LAB-01-005`, `LAB-01-006` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?chapter=3&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?chapter=3&lang=en) |
| **8 站交互式大模型图鉴** | 切词、词向量、位置、注意力、因果遮罩、FFN/残差、炉温/Top-p、自回归接力 8 个动手实验 + 故事/专业切换 | 大语言模型全链路核心概念与公式直觉对照 | `REQ-02-002`, `REQ-04-004`, `KNW-03-003`, `SEM-03-002` | [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?codex=1&lang=zh-CN) · [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?codex=1&lang=en) |

<table>
  <tr>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-01-title.jpg" alt="星火字堡 3D 开场与 3 幕选关界面" width="100%" />
      <p><strong>1. 开场与 3 幕选关</strong><br /><sub>直选 3 幕剧情、切换故事/专业模式或打开 8 站原理图鉴。</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-02-ground-attention.jpg" alt="第 2 幕真假苹果大迷案与因果遮罩迷雾墙" width="100%" />
      <p><strong>2. 第 2 幕：因果遮罩与注意力</strong><br /><sub>未来迷雾墙挡住后文，金色香味丝带完成真假苹果语义消歧。</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-05-ch3-hot-temp.jpg" alt="第 3 幕炉温 T=1.8 过热幻觉演示" width="100%" />
      <p><strong>3. 第 3 幕：失控炉温（<code>T=1.8</code>）</strong><br /><sub>高温拉平云海候选星环概率，直观呈现幻觉触发过程。</sub></p>
    </td>
  </tr>
  <tr>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-03-flight-rings.jpg" alt="第 3 幕炉温 T=0.7 云海 Softmax 星环" width="100%" />
      <p><strong>4. 第 3 幕：炉温归稳（<code>T=0.7</code>）</strong><br /><sub>旋低实时炉温收紧分布，三层叠楼穿过云海 Softmax 星环。</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-04-aurora-finale.jpg" alt="极光尾声与自回归长句接力复盘" width="100%" />
      <p><strong>5. 极光尾声与自回归接力</strong><br /><sub>把新生成词接回句尾继续下一轮预测，对照复盘各核心机制。</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-06-codex-labs.jpg" alt="8 站交互式大模型原理图鉴实验弹窗" width="100%" />
      <p><strong>6. 8 站交互式原理图鉴</strong><br /><sub>内置 8 个可动手 LLM 原理小实验与炉匠徽章追踪。</sub></p>
    </td>
  </tr>
</table>

## 5. 智能导学、多智能体课堂与开源社区闭环

- **DeepTutor 双循环智能导学 (`tutor/src/deeptutor-engine.ts`)**：参考 `HKUDS/DeepTutor` (`Apache-2.0`) 净室实现。循环 1 完成防代写护栏检查、6 类学习意图识别、26 概念前置依赖图定位与 BM25/TF-IDF 双源检索；循环 2 输出带引用的解题拆解、概念追问、自适应测验、深度研究、CSP 安全微可视化与代码排错，并通过贝叶斯知识追踪 (BKT) 持续更新学习者档案。
- **OpenMAIC 六幕多智能体交互课堂 (`tutor/src/openmaic-classroom.ts`)**：参考 `THU-MAIC/OpenMAIC` (`MIT`) 净室实现。由博士导师 (`teacher_phd`)、实证派同学 (`peer_empiricist`)、质疑派同学 (`peer_skeptic`) 共同推进六幕课堂（板书讲义、多角色对话、立场测验、沙盒实验、互动擂台、复盘白板），支持学习者举手插话、挑战观点、钢人化反方复述与谬误黄牌提醒。
- **课程上传转化工坊与双轨选课 (`tutor/src/catalog-studio.ts`, `assignments-enrollments.ts`)**：支持讲师与社区作者上传最高 120 MB 的 MP4/WebM 教学视频与课程大纲，自动执行 DCO 署名检查、绿名单协议校验与准备度打分，审核发布后进入全站 1,060+ 目录；导师可按人批量指派必修/知识/实验课，学生可自主选修自选课并追踪完成度。
- **Datawhale 风格开源共创社区 (`tutor/src/community-hub.ts`)**：内置组队学习营 (Study Squads)、每日公开学习打卡笔记、`Extra-Chapter` 章节共创提案（带 DCO 与 SPDX 校验）、4 行可复现问答求助与导师认证解答，形成持续滚动的社区贡献榜。

## 6. 双绿开源协议防火墙核验汇总 (Dual-Green License Summary)

ArkheCamp 软件代码与交互实验台采用 `MIT` 许可，原创课程正文、案例与图表采用 `CC-BY-4.0` 许可。全部 1,060 门官方课程严格隔离非商业或传染性协议（如 `CC BY-NC*`、`GPL`/`AGPL`、专有教程），受限资料仅以 `External-Link-Only` 形式出现在延伸阅读栏中：

| 主体协议 (`open_source_ref.license`) | 课程数量 | 占比 | 权限说明 |
| :--- | :---: | :---: | :--- |
| `CC-BY-4.0` | **417** | 39.3% | 商用友好知识共享署名协议（UMN OTL、OpenStax 绿名单教材与 ArkheCamp 原创讲义） |
| `MIT` | **331** | 31.2% | 宽松商用开源协议（Microsoft 7 套入门课、Karpathy 全栈、Stanford CS336、Datawhale 绿名单仓库等） |
| `Apache-2.0` | **159** | 15.0% | 宽松商用开源协议（Hugging Face 课程族、Raschka 代码库、vLLM/SGLang/DeepTutor 等） |
| `Original` | **123** | 11.6% | ArkheCamp 原创双语课程单元（按仓库 `CC-BY-4.0` 发布） |
| `CC-BY-3.0` | **30** | 2.8% | 商用友好知识共享署名协议（Saylor Academy 商学与计算机大纲） |
| `External-Link-Only`（延伸阅读外链） | **615 门含外链** | 共 640 条 | 仅提供官方 HTTPS 链接与 200 字以内原创摘要，正文零复制 |

完整第三方版权台账见仓库根目录 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) 与 [LICENSE-CONTENT](../LICENSE-CONTENT)。
