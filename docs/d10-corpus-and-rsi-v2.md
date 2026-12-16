# 源点少年工作台 · D10 六维权威知识语料库、回答精准度检索引擎与 RSI v2 自迭代架构综述

> 版本：`v0.2.0`（D10 Precision RAG & RSI v2 专项）  
> 适用范围：`contracts/`、`tutor/`、`docs/`、`e2e/`  
> 引擎版本：`rsi-reflexion-dspy@0.2.0`  
> 核心目标：以六大权威教研、经管、开源与智能体理论底座为基础，将静态知识沉淀转化为**运行时混合检索增强（Pedagogical & Case RAG）**与**真实轨迹收割 + 缺口自动补给 + Before/After 精准度回归门禁（RSI v2）**。

---

## 1. 架构升级总览（从 D9 到 D10）

D9 建立了首批 155 份内容资产、183 条黄金回归用例与基于 6 类静态卡点种子的 RSI v0.1 骨架。D10 针对「每次回答精准度不足」「覆盖盲区难发现」「RSI 提案局限于固定分支」三大瓶颈，完成三项核心升级：

```mermaid
flowchart LR
  subgraph S1["六维权威知识语料库 (66条)"]
    P1["1. 开源苏格拉底 Tutor<br/>OATutor / CS50 Duck / OpenMAIC"]
    P2["2. AI 素养与实训<br/>MIT RAISE / CRAFT / AI4K12 / UNESCO"]
    P3["3. 高校 AI 教育研究<br/>Wharton Mollick 七角色 / CMU LearnLab"]
    P4["4. 经管实证创业理论<br/>JTBD / Mom Test / Effectuation / VPC / Lean"]
    P5["5. 青少年微创业败局库<br/>NFTE / Wharton 单件经济与校园踩坑"]
    P6["6. 智能体自进化 RSI<br/>Reflexion / DSPy MIPROv2 / TextGrad / Voyager"]
  end

  subgraph S2["运行时精准检索引擎 (knowledge-retriever.ts)"]
    R1["中文 N-gram + BM25<br/>+ 站点/轨道/卡点精确加权"]
    R2["Top-2 锚点召回<br/>junior 零黑话 / senior 经管框架"]
  end

  subgraph S3["全链路接入 (explain / roleplay / review)"]
    E1["LLM Prompt 注入<br/>+ 确定性离线引擎增强"]
    E2["ExplainClientMeta / Roleplay / Preview<br/>向后兼容输出 retrieved_anchors"]
  end

  subgraph S4["RSI v2 自迭代闭环 (rsi-reflexion-dspy@0.2.0)"]
    V1["PB 真实轨迹收割<br/>tutor_sessions / stations / panel_runs / submissions"]
    V2["覆盖盲区检测<br/>coverage_gaps + 可选公开学术/开源联网补给"]
    V3["语料驱动动态草案合成<br/>带 source_citations"]
    V4["Before/After 精准度回归门禁<br/>TextGrad/DSPy 风格 delta_precision >= 0"]
    V5["双层教育安全铁律<br/>draft + human_gate + 0 tts_text + 模拟非证据"]
  end

  S1 --> S2 --> S3
  S3 -.->|"课堂真实卡点"| V1
  S1 --> V2 --> V3 --> V4 --> V5
  V5 -.->|"真人导师审定发布"| S1
```

---

## 2. 六大权威研究支柱与工程落点

### 支柱一：同类开源项目与苏格拉底 Tutor 架构 (`open_tutor_systems`)
1. **UC Berkeley CAHL / `OATutor`**（Zachary Pardos 实验室）：
   - 采用 **Bayesian Knowledge Tracing (BKT)** 实时估计技能掌握概率，并以**分层提示树（Hint Trees & Sub-Scaffolds）**拆解卡点，而不是一次抛出整道题解。
   - **本仓落点**：`tutor/src/engine.ts` 的 `hint_level` 逐级限幅（每轮最多 `+1`，严禁跳级）与 `tutor/src/knowledge-retriever.ts` 按 `hint_level` / `stuck_point_id` 动态调权。
2. **Harvard `cs50/ddb`（CS50 Duck Debugger）**（David J. Malan & Rongxin Liu, SIGCSE 2024）：
   - 借鉴经典橡皮鸭调试法（Rubber Duck Debugging），刻意克制通用大模型的“过度热心”，通过**苏格拉底护栏**拒绝直接替学生写作业代码/完整方案，改为反问核心卡点与定位假设漏洞。
   - **本仓落点**：`ghostwrite_refused: true` 硬门禁、`prompt-explain` 与 `prompt-build` 的反代写边界，以及 D10 新增的 `gold-d10-*` 反代写对抗用例。
3. **清华大学 `THU-MAIC / OpenMAIC`**（Jifan Yu et al., THUNLP）：
   - 将单一聊天框拆解为多角色教学智能体（主讲、助教、质疑者、陪练）+ 显式课堂状态机，避免角色错乱与自由跑题。
   - **本仓落点**：6 站 9 类角色状态机、`d6-stance.ts` 服务端态度裁决、三幕微讲堂与 C.5 多消费者试卖沙盘。
4. **开源商业模式画布 / Lean Canvas 证据账本模型**：
   - 反对把 BMC/Lean Canvas 当静态填写表单，强迫每格区分「已证实的真人证据」与「待证伪猜想」，并将高风险猜想直连最小实验。

### 支柱二：国内外 K-12 AI 培训教学框架与实训案例 (`ai_literacy_training`)
1. **MIT RAISE `Day of AI` & `DAILy` Curriculum**：通过“动手造坏 → 写考卷抓错 → 修复验证”让中小学生祛魅 AI，直观理解幻觉、数据偏见与算术误差。
2. **Stanford `CRAFT`（Dr. Victor Lee, GSE & HAI）**：坚持“**持久概念优先于短暂工具**”与“**教师共创（Teacher Co-Design）**”，确保 AI 教研资产必须经真人导师把关。
3. **AI4K12 Five Big Ideas（AAAI & CSTA）**：感知（Perception）、表示与推理（Representation & Reasoning）、机器学习（Learning）、自然交互（Natural Interaction）与社会影响（Societal Impact）。
4. **UNESCO《AI Competency Framework for Students》（2024）**：强调以人为本的心智（Human-Centered Mindset）、AI 伦理、技术机理与螺旋式分龄进阶（对应本仓 `junior` / `senior` 双轨）。
5. **青少年 AI 故障实训案例库**：覆盖幻觉编造（Hallucination）、过度讨好（Sycophancy）、格式漂移（Format Drift）、长对话遗忘（Amnesia）、隐性成本心算错漏（Bad Math）与刻板印象偏见（Bias）。

### 支柱三：大学 AI 教育研究 (`university_ai_pedagogy`)
1. **UPenn Wharton — Ethan & Lilach Mollick《Assigning AI: Seven Approaches for Students, with Prompts》(2023)**：
   - 定义学生在课堂中调用 AI 的七种教学角色：**AI-Mentor（导师反馈）、AI-Tutor（分步辅导）、AI-Coach（元认知教练）、AI-Teammate（异见队友）、AI-Student（费曼式被教者）、AI-Simulator（沉浸角色陪练）、AI-Tool（受控执行工具）**。
   - 严正警告**去技能化（Deskilling）与认知卸载（Cognitive Offloading）**风险：必须把判断权、真实验证与批判审核留在学生手中。
2. **CMU LearnLab（Cognitive Tutors & Koedinger KLI Framework）**：
   - 基于维果茨基最近发展区（ZPD）与**生产性挣扎（Productive Struggle）**原理：支架必须可渐撤（Fading Scaffolds）；当学生自己已摸到方向时立即收敛提示，绝不越俎代庖。

### 支柱四：经管学科实证创业理论 (`biz_mgmt_theory`)
1. **HBS Clayton Christensen — Jobs-to-be-Done (JTBD)**：用户不是买产品，而是“雇佣”方案在特定情境下完成功能、情绪与社交进步；严厉拆穿脱离具体触发场景的“伪需求”。
2. **Rob Fitzpatrick —《The Mom Test》**：问看法和“你会不会买”必然收获善意谎言；唯一有效数据来自**过去具体行为、当下土办法与已付出的时间/金钱代价**。
3. **Saras D. Sarasvathy（UVA Darden）— Effectuation 五原则**：手头鸟（Bird-in-Hand）、可承受损失（Affordable Loss）、柠檬水（Lemonade）、疯狂被子（Crazy Quilt）与飞机驾驶员（Pilot-in-the-Plane）。
4. **Alexander Osterwalder & David J. Bland（Strategyzer）— Value Proposition Canvas (VPC) + Test Card / Learning Card**：要求痛点缓解器（Pain Relievers）与客户真实痛点（Pains）逐条对齐，并在测试前锁死 Test Card 数字过关线。
5. **Eric Ries —《The Lean Startup》**：严格区分**虚荣指标（点赞、浏览、口头夸奖）**与**可行动指标（72h 真人回执、小额预购、独立完成率）**，提倡礼宾式/绿野仙踪（Concierge / Wizard-of-Oz）最小实验。
6. **双边平台冷启动（Parker, Van Alstyne & Choudary *Platform Revolution*；Andrew Chen *The Cold Start Problem*）**：戳破青少年动辄“做一个连接全校买卖双方的平台”的鸡生蛋陷阱，要求先单边手工撮合跑通最小原子网络。

### 支柱五：青少年微创业与校园败局案例库 (`youth_venture_cases`)
结合 **NFTE（Network for Teaching Entrepreneurship）** 与 **Wharton Global Youth Program** 实训规律，沉淀 10 类校园微创业高频败局：
- 家里打印机/A4 纸/自己 6 小时工时按 0 元算的**隐性履约成本陷阱**；
- 仅问 3 个死党好友的**熟人选择偏差**；
- 未做 1 份纸面原型就花两周写全栈 App 的**过度工程陷阱**；
- 顾客嫌贵就立刻打五折的**无锚点降价陷阱**；
- 照搬沙盘高乐观率直接进货 200 件的**库存压货败局**；
- 忽略家长/班主任把关人（Gatekeeper）的**校园准入失误**；
- 团队口头分工不清引发的**搭便车冲突**等。

### 支柱六：智能体自进化理论与开源框架 (`agent_rsi_evolution`)
1. **Reflexion（Shinn et al., NeurIPS 2023）**：通过语言强化学习（Verbal RL）将失败轨迹转译为可审计的根因诊断与情景反思记忆。
2. **DSPy & MIPROv2（Khattab et al., ICLR 2024）**：声明式管道编译 + 数据感知的指令/示例联合优化，一切改动由可编程目标评测函数裁决。
3. **Stanford TextGrad（Yuksekgonul et al., Nature 2025 / arXiv:2406.07496）**：以自然语言“文本梯度”反向传播优化复合 AI 系统的提示词与教研资产，配合 Before/After 对照评估防止退化。
4. **Voyager（Wang et al., 2023）**：经自动校验通过后才入库的验证型技能库（Verified Skill Library）——在本项目中升级为「机器契约校验 + 精准度回归门禁 + 真人导师审核」三层入库。

---

## 3. 结构化语料库与运行时检索引擎设计

### 3.1 语料库结构（`tutor/corpus/pedagogy-biz-corpus.json`）
共收录 **66 条**高精度教研与经管案例单元，全面覆盖 6 大支柱、①–⑥ 站、`junior`/`senior` 双轨与全部高频卡点。每条记录包含 13 个结构化字段：
`id`、`pillar`、`title`、`stations`、`tracks`、`tags`、`keywords`、`theory_anchor`、`junior_guidance`、`senior_guidance`、`counter_case`、`socratic_question`、`source_citation`。

### 3.2 零重依赖混合检索引擎（`tutor/src/knowledge-retriever.ts`）
- **分词与召回**：对中文字符自动切分 Unigram + Bigram + Trigram，对英文/数字提取词元，叠加 BM25 词项权重 + 关键词精确命中加权 + 站点（`+3.5`）/轨道（`+1.2`）/卡点标签（`+2.5`）多维融合打分。
- **双轨语言硬隔离（Junior Zero-Jargon Guard）**：
  - `senior` 轨道注入结构化经管/AI 框架（`senior_guidance`）与权威引用；
  - `junior` 轨道强制走 `junior_guidance` 并经黑话过滤守卫，确保**零成人经管/技术黑话**（如 `JTBD`、`VPC`、`COGS`、`LTV`、`CAC`、`ROI`、`BKT`、`Effectuation`、`MVP`、`KPI`、`虚荣指标`、`效应推理` 等词绝不直接砸向小学生），用孩子听得懂的大白话和校园例子引导思考。
- **全链路向后兼容契约**：在 `contracts/tutor-api.ts` 中新增 `RetrievedKnowledgeAnchor` 并以可选字段 `retrieved_anchors?: RetrievedKnowledgeAnchor[]` 挂载于 `ExplainClientMeta`、`RoleplayClientMeta`、`RoleplayEndResponse`、`PreviewJuniorResponse`、`PreviewSeniorResponse`，保证现有 `web/` 前端零改动 100% 编译通过。

---

## 4. RSI v2 自迭代引擎架构（`rsi-reflexion-dspy@0.2.0`）

1. **PocketBase 真实轨迹自动收割（Live PB Harvester）**：
   - `GET /rsi/telemetry` 与 `POST /rsi/harvest` 优先连接本地 PocketBase 采集真实课堂卡点轨迹（扫描 `tutor_sessions` 对话与 `hint_level_used`/`stance_locked_by`/`ghostwrite_refused`、`stations` 卡点与退回、`panel_runs` 沙盘乐观偏差、`submissions`/`rubric_scores` 评审缺口，并兼容探测可选集合 `messages` / `hint_events`）；
   - 当真实轨迹不足时自动融合内置种子集，并透明返回 `data_sources_used`（`pocketbase_live` / `seed_fallback` / `external_corpus_augmented` / `custom_request`）。
2. **知识覆盖盲区检测与多源自动补给（Coverage Gap Detector & Multi-Source Harvester）**：
   - `detectCoverageGaps()` 自动扫描 6 站 × 双轨 × 核心领域在 `content/`（155 份）与 `tutor/corpus/`（66 条）的覆盖密度，输出结构化 `coverage_gaps`；
   - 废除原先 6 个写死 `if/else` 模板的静态限制：对任意新型卡点聚类或覆盖缺口，实时检索 `tutor/corpus/` 权威锚点并动态合成 100% 符合 `card.schema.json` 或 `range.schema.json` 的 `draft_json` 提案，附带 `source_citations` 与 `corpus_anchor_ids`；
   - `rsi-cli.ts` 新增 `--augment-web` 开关：针对高优先覆盖缺口，安全调用公开只读接口（OpenAlex / Crossref / GitHub Search / Wikipedia API，短超时防阻塞）抓取最新学术与开源条目补充候选引用；网络受限时优雅回退本地 66 条权威语料库，绝不阻塞主流水线。
3. **TextGrad / DSPy 风格 Before/After 精准度基准回归门禁（Precision Benchmark Gate）**：
   - 黄金评测集由 183 条扩充至 **207 条**（新增 24 条 `gold-d10-*` 高精度经管、教研与反代写对抗用例）；
   - 每次 RSI 提案生成均运行 Before（无语料检索基线）vs After（注入语料库与候选提案）对照精准度评估，输出 `precision_benchmark`（`baseline_precision`、`augmented_precision`、`delta_precision`、`golden_pass_rate`、`anchor_hit_rate`、`schema_valid`、`benchmark_passed`）；
   - 仅当 `golden_pass_rate >= 0.90`、`delta_precision >= 0` 且 `schema_valid === true` 时标记 `benchmark_passed: true`。
4. **四条不可突破的教育安全铁律**：
   - 所有 RSI 产出强制 `status: "draft"` 与 `human_gate_required: true`；
   - 跨语言 `contracts/tools/validate_contracts.py --strict-audit` 100% 强校验；
   - 全链路零 `tts_text` / `try_it`；
   - 练习场对话与沙盘模拟永不当量规证据。
