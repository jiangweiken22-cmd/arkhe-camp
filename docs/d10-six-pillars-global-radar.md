# D10 Track 1 · 六维全网开源 / 高校 / 经管 / RSI 深度调研报告

> 产出：ArkheCamp · DeepSeek Flash（批量任务集群）
> 路径：`/tmp/yuandian-d10-external-radar/D10_six_pillars_global_radar.md`
> 配套语料：`/tmp/yuandian-d10-external-radar/external_pedagogy_biz_cases.json`（48 条）
> 基线：`/Users/ken/yuandian-workbench` 只读参考（`content/` 155 份资产、`docs/rsi-and-pedagogy-research.md`）
> 检索时间：2026-12-16（web 检索，来源列表见 §7）

## 0. 证据级别与阅读说明

- **A 级（已检到一手出处）**：官方站点 / 官方仓库 / 论文摘要页 / 高校项目页（已在 §7 给 URL）。
- **B 级（检到二手权威综述或文档转引）**：如某篇 2025 综述里的概括、厂商博客的数值（已标注「二手」）。
- **C 级（行业实践归纳）**：如「国内生成式 AI 实训常见反例」这类缺少单一权威字符串的归纳，已明确标为教研经验。
- 本报告**不把没查到原文的细节写成事实**；所有数字都尽量给出来源或标「未独立复验」。

---

## 1. 同类项目代码 & 开源苏格拉底 AI Tutor

### 1.1 CAHL/OATutor（UC Berkeley）—— 自适应提示阶梯 + BKT 知识追踪

- **项目**：OATutor，UC Berkeley 团队（CAHL 系）开源；官方站 `oatutor.io`；论文《Introducing an Open-source Adaptive Tutoring System to Accelerate Learning Sciences Experimentation》（ACM L@S 2023；CHI'23）。
- **核心机制**（官方描述 + 论文摘要）：
  1. **BKT（Bayesian Knowledge Tracing）**：把「掌握」建模为每个 skill 的概率，答对/答错后更新；系统按掌握度挑下一题（mastery-based adaptive problem selection）。
  2. **Creative Commons 题包 + MIT 开源平台**：平台可一键部署到 git-pages，支持研究者做 A/B 实验。
  3. **多层 hint 梯子**：每个问题带多级提示（方向 → 方法 → 示例），学生逐级点开。
- **可迁移到 `yuandian-workbench` 的代码/数据模式**：
  - **「学步掌握表」**：现有 `hints` 卡点只有文字梯子，没有**个人掌握度**。可加一层轻量 `learner_skill_mastery`（不一定要改 PB schema：可从 `submissions` + 卡点命中事件离线派生）：`{learner_id, station, skill_id, p_mastery, attempts, last_seen}`。
  - **hint tier ↔ 现有 L1/L2/L3**：OATutor 的 hint tier 正好对应我们的提示阶梯，可借鉴「**tier 命中记录**」：每次学生点开第几级才过，用来算 `hint_ladder_efficacy`。
  - **A/B 测讲堂顺序**：OATutor 把 A/B 实验当一等公民。我们可以把「先讲后练 vs 先试后讲」（productive failure）做成 content 级 A/B，用 golden/attempt 数据判定。
- **偷不到的边界**：BKT 依赖大样本答题记录；我们站点样本小，初期只能当**排序信号**，不能当评分证据（与「模拟永不当证据」同理）。

### 1.2 Harvard `cs50/ddb`（CS50 Duck）—— 橡皮鸭调试与反代写边界

- **项目**：Harvard CS50 的 `ddb`（duck debugger，`cs50.ai` / `cs50.dev`）。CS50 的学术诚信页（2026）明确：**使用 CS50 自己的 AI 工具可接受；用其他 AI 直接给答案/补代码不合理**。
- **核心机制**：
  1. **角色设定（橡皮鸭）**：自称「I am CS50's duck debugger (ddb), an experimental AI for rubberducking... My replies might not always be accurate, so always think critically...」。不装权威，主动提醒要批判。
  2. **脚手架而非解答**：通过追问、复述学生的思路、给最小下一步来 debug，而不是给完整代码。
  3. **边界写在制度层**：不只写在 prompt 里，还写在课程 honesty policy 里（"使用本课自带工具"）。
- **可迁移到 `tutor/`**：
  - `tutor/src/llm.ts` 已有 `ghostwrite_refused`；可再加**两级拒绝话术**：`refuse_answer_but_ask_attempt`（「先告诉我你已经试了什么」）——把 CS50 Duck 的「橡皮鸭开场」做成通用模板。
  - **系统提示词模板（可直接用）**：
    ```
    你是橡皮鸭调试器。绝不输出完整答案或完整代码。
    先问：1) 你已经试了什么？2) 你期望什么？3) 实际结果是什么？
    然后只给一个最小下一步或一个反问。
    如果你不确定，明确说"我不确定"。
    ```
  - **验收点**：学生不贴尝试就拒绝给提示（我们现有 golden 的 `ghostwrite_refused` 可以加一条「无尝试拒答」）。

### 1.3 清华 `THU-MAIC/OpenMAIC` —— 多智能体互动课堂

- **项目**：清华大学 THU-MAIC 团队开源（`github.com/THU-MAIC/OpenMAIC`；官网 `openmaic.io`）；论文主线为 *From MOOC to MAIC: Reshaping Online Teaching and Learning through LLM-driven Agents*。
- **核心机制**：多智能体课堂（主讲 teacher / 同学 classmates 等角色同场），支持 OpenAI / Anthropic / Gemini / DeepSeek 与 OpenAI 兼容 API；用课堂状态推进，而不是单一 chat。
- **可迁移**：
  - 我们已有「3 幕讲堂（`content/lectures/lec-ai-*.json`）」和 9 类站内角色；OpenMAIC 的启发是**一个讲堂中同时存在「讲解角色」与「会问傻问题的同学」**（我们的 `classmate_question` 只写在 JSON 文本里，不是可交互的第二个角色）。可在 `tutor` 侧把 `classmate_question` 作为单独的 prompt persona 呈现（同学主动发问），在讲堂 UI 形成两角色对话感。
  - **状态字段建议**：`act_no` / `checkpoint_id` / `resume_state`（与 OpenMAIC 的课堂状态机同构）。
  - **注意 License**：仓库使用何种许可证需在合入前核对（本次只读检索未确认），不要直接拷代码，只借模式。

### 1.4 开源 Socratic Tutor 两个补充

| 项目 | 出处 | 机制亮点 | 可迁移 |
|---|---|---|---|
| **SocratTeachLLM** | Hugging Face `ulises-c/SocratTeachLLM` | LoRA 微调 GLM4-9B-Chat 扮演苏格拉底教师；对话分 Initiation 等阶段；输出启发式问题 + 形成性反馈 | 阶段化对话协议（我们提示阶梯的 L1→L3 也可协议化）；「先问→再反馈」的输出模板 |
| **Scorpio** | Zenodo 2026（*A Verifiable Framework for Enforcing Socratic Scaffolding in Physics LLMs*）；`github.com/RushilMahadevu/scorpio-research-artifacts` | **推理时规则层**强行保证苏格拉底脚手架，无需微调；独立专家验证 | 把「禁止直接给答案」做成**可验证的规则层**（规则/分类器先判是否直接泄题 → 拦截 → 重问），比只写 prompt 更稳；与我们的「反代写」门禁同路 |

### 1.5 开源交互式 Business Model Canvas / Lean Canvas 工具

| 项目/工具 | 形态 | 亮点 | 可借鉴 / 警惕 |
|---|---|---|---|
| `harishkotra/freecanvas` | 本地纯前端 Lean Canvas（Single HTML/JS） | 便利贴（sticky notes）per block、自动保存、模板切换、导出、A4 横版打印；**无账号无后端** | 可直接借 `{block_id, notes:[{color,text}], version}` 的轻量数据结构；Lean Canvas 内容按 **CC BY-SA 3.0** 署名 |
| `SidU/leancanvasai` | Streamlit + LLM 的「输入 idea 一键生成 Lean Canvas」 | 展示 AI 生成画布 | **反面教材**：AI 自动填九格容易被学生当作业；我们的 `card-s5-bmc-nine-boxes` 坚持「每格标已验证证据/待验证猜想 + 证伪红线」是对的 |
| Strategyzer 官方 | VPC、Test Card、Learning Card | 见 §4.4 | 把它做成 ⑤ 站的 schema 字段（我们已有部分） |

**画布数据结构建议（可给 D10 前端引擎线）**：
```json
{
  "canvas_id": "bmc-01",
  "blocks": {
    "customer_segments": {"hypothesis": "小学三年级家长", "evidence_status": "unverified", "evidence": []},
    "value_proposition": {"hypothesis": "30 秒看清当天作业", "evidence_status": "verified", "evidence": ["quote-01"]}
  },
  "snapshots": [{"ts": "2026-12-16T09:00:00Z", "blocks_digest": "sha256:..."}]
}
```
配合「证据状态只能从 `evidence[]` 派生，不允许前端直接手改 `verified`」的约束。

---

## 2. 国内外 AI 培训教学资料与实训案例

### 2.1 MIT RAISE：`Day of AI` 与 `DAILy`

- **来源**：MIT Open Learning / MIT RAISE（Responsible AI for Social Empowerment and Education），官方 `raise.mit.edu`、`dayofai.org`；2025 Day of AI Impact Report（2025-12-02）说明其为 **K-12 免费开源 AI 素养课程 + 教师专业发展**，2024 年课程覆盖「机器如何学习与创造」等 8–18 岁内容。
- **机制**：动手活动；不把 AI 当黑箱；分龄；伦理与社会影响内嵌。
- **可迁移**：讲堂末幕的「check」加一题伦理/社会影响问句（对应 UNESCO 维度），而不是只问技术检查。

### 2.2 Stanford CRAFT

- **来源**：`craft.stanford.edu`（Stanford GSE / Accelerator for Learning / HAI，Dr. Victor Lee）。
- **机制**：教师共创；**持久概念优先（durable ideas over ephemeral tools）**；批判性 AI 素养。
- **代表性活动**：「AI or not AI?」（`craft.stanford.edu/resource/ai-or-not-ai/`）——给日常技术按 AI/非AI/边界分类。
- **可迁移**：我们的讲堂几乎从不「让学生下定义/分类」。可在第 1 幕前加 30 秒「AI 还是非 AI」分类题（低门槛、先验激活）。

### 2.3 AI4K12「五大观念」

- **来源**：`ai4k12.org`（AI4K12 Guidelines 及《Supports for States Looking to Implement K-12 AI Education》）。
- **五大观念**：1 感知 Perception；2 表征与推理 Representation & Reasoning；3 学习 Learning；4 自然交互 Natural Interaction；5 社会影响 Societal Impact。
- **缺口**：我们 14+ 篇讲堂集中在「使用与出错」，**第 3（学习）与第 4（自然交互/感知）几乎空白**；建议补 `AI 怎么学出来的（数据→训练→出错）`、`看图模型怎么"看"错`、`AI 与版权/偏见的社会影响`。

### 2.4 Code.org AI 课程

- **来源**：`code.org`（AI Foundations 9–12；AI Discoveries 6–8；AI How AI Makes Decisions 3–5）。
- **机制**：3–5 年级用「预测数据模型」动手活动；6–8 年级强调「不只是会用，还会思考」；9–12 有 AI 基础课。
- **可迁移**：给 junior 的「AI 怎么猜」做可操作小实验；给 senior 的「训练数据偏差」做对照实验（换数据看输出变化）。

### 2.5 UNESCO《学生 AI 能力框架》（2024）

- **来源**：UNESCO（2024-08-08）`AI competency framework for students`。
- **结构（据 UNESCO 官方页与 2024 年简报）**：**12 项能力，4 个维度**——① 以人为本的心态（human-centred mindset）、② AI 伦理、③ AI 技术与应用、④ AI 系统设计；进阶为 **理解 → 应用 → 创造**。
- **可迁移**：在 `content` 里给每张卡加 `competency_tags`（如 `ethics`, `techniques`, `system_design`）——可作为 D10 内容层元数据；不改现有 schema 也能先做成离线索引表。

### 2.6 国内生成式 AI 培训/实训的高频反例（C 级：教研经验归纳）

1. **AI 代写整篇**：学生一键生成论文/海报，过程无留痕，无法复核；
2. **「让 AI 全权代理」**：连提问都由 AI 生成，学生只复制粘贴；
3. **只学工具按钮**：换一个 AI 工具就不会（对照 CRAFT 的持久概念）；
4. **把 AI 的客套夸奖当市场验证**（与 C.5 的「模拟永不当证据」呼应）；
5. **把 AI 生成内容直接当事实引用**（无来源核验，对应我们的「先查资料再回答」）。

**可落地的纠偏卡片（反例卡模板）**：
- 「反例 → 为什么错 → 正确动作 → 一分钟自检」四段式；直接对应我们的 `card-x-ai-*` 风格。

---

## 3. 大学 AI 教育研究

### 3.1 Wharton · Mollick & Mollick《Assigning AI: Seven Approaches for Students, with Prompts》

- **出处**：Ethan Mollick & Lilach Mollick (2023), arXiv:2306.10052。
- **七种用法**（原文摘要）：AI-Tutor（导师）、AI-Coach（教练）、AI-Mentor（长期良师）、AI-Teammate（队友）、AI-Tool（工具）、AI-Simulator（模拟器）、AI-Student（学生/让 AI 当学生）。
- **核心警告**：每种用法都有 **complacency（盲从自满）、errors（错误）、biases（偏见）** 的风险，必须配 prompt 约束与批判习惯。
- **映射到 `yuandian-workbench`（现有实现 vs 七法）**：

| Mollick 七法 | 我们已有 | 还缺什么 |
|---|---|---|
| AI-Tutor | `prompt-explain`（提示阶梯、讲解） | 明确「一次只讲一步，讲完立刻出 1 道自测」 |
| AI-Coach | `prompt-explain` L1/L2、`hints` 三级 | 目标设定/时间盒（AI-Coach 式提问：今天什么算完成） |
| AI-Mentor | 评审预演 `prompt-review`（部分） | 长期视角/走法对比，且明确「建议非答案」 |
| AI-Teammate | 写考卷、质检、`prompt-review` | 明确标注「AI 贡献」栏位 |
| AI-Tool | 造物台 8 个规范工具 | 现状 OK（工具白名单本身就是防代写） |
| AI-Simulator | `练习场`、C.5 consumer-panel、9 类陪练角色 | 已在制度层写死「模拟永不当证据」（✓） |
| AI-Student | `造物台·写考卷`（学生出题给 AI） | 可加「让 AI 故意答错，学生来抓」模式 |

- **可迁移 prompt 片段（AI-Student）**：
  ```
  你现在是一个刚学这一步的学生。请故意犯一个常见错误，但不要说出你错了。
  让用户（出题人）指出你哪里错、为什么错。
  ```

### 3.2 CMU LearnLab / PSLC —— 认知导师原则（Cognitive Tutor）

- **出处**：Carnegie Mellon University LearnLab / PSLC（Ken Koedinger 等），`learnlab.org`；《Studying and achieving robust learning with PSLC resources》。
- **核心机制**：**模型追踪（model tracing）**：把学生每一步与「解题模型」比对；**反馈（错在哪）→ 帮助（提示）→ 反思对话（为什么）**；强调 robust learning（迁移/长期保持）。
- **可迁移**：我们的 `check.pass_signal` 只写「记下/照实记」；可借认知导师的「**coach 三件套**」：给错因、给下一小步提示、要求学生说一句为什么。已有 `check_it.text`，只需在 `pass_signal` 里加「写出你为什么改这一步」。

### 3.3 Stanford HAI · 批判性 AI 素养评估

- **出处**：Stanford HAI（Stanford Institute for Human-Centered AI）相关 AI literacy framework；MDPI 2025 的 AI literacy 测评研究提到，其量表基于「Stanford AI literacy framework 的四个 understanding domains」与 Hervieux & Wheatley 框架。
- **四域（据该文献转引）**：知道它是什么、知道它怎么做、会评估它、会用它创作。
- **可迁移**：我们 `range`（故障靶场）的 `sample_exam_cases` 已有「应该拒答 / 应该指出问题」；可再加一列 `literacy_domain`（`what/how/evaluate/create`）用于统计覆盖。

---

## 4. 经管学科核心理论与微创业正反案例

### 4.1 Clayton Christensen · Jobs-to-be-Done（奶昔雇佣理论）

- **出处**：Clayton M. Christensen, Scott Cook, Taddy Hall, *What Customers Want from Your Products*, HBS Working Knowledge（HBR 节选）；Christensen 在 HBR 访谈里复述麦当劳奶昔案例。
- **核心**：用户不是「买产品」，而是**雇佣**它来完成一个任务；任务有 functional / social / emotional 三个维度。
- **可迁移**：①站/②站的访谈题里直接问：「**上一次这种事是什么时候、你当时怎么解决的？**」（过去行为），不要问「你要不要」。

### 4.2 Rob Fitzpatrick《The Mom Test》行为追问库

- **出处**：Rob Fitzpatrick, *The Mom Test* (2013)（公开课程资料，如 TalTech 课件 PDF 引用了三规则）。
- **三条规则（原书）**：
  1. Talk about their life instead of your idea（谈他们的生活，先别谈你的点子）
  2. Ask about specifics in the past instead of generics or opinions about the future（问过去具体事，别问泛泛看法/未来）
  3. Talk less and listen more（少说多听）
- **坏数据四类（原书/课件）**：compliments（夸奖）、fluff（空话）、generic claims（空泛断言）、future promises / hypotheticals（未来承诺 / 假如）。
- **可迁移**：把「坏数据类型」做成提示阶梯里的**识别器**：学生访谈里出现「他说挺好的」→ 问「他具体说了哪天？他上次花了几块钱？」。

### 4.3 Sarasvathy · Effectuation（效应推理五原则）

- **出处**：Saras D. Sarasvathy (2001), *Causation and Effectuation*, AMR 26(2); *Effectuation: Elements of Entrepreneurial Expertise* (2008)。（多篇后续实证论文复述五原则）
- **五原则**：
  1. Bird-in-hand（手头鸟）：从「我是谁 / 我知道什么 / 我认识谁」出发；
  2. Affordable loss（可承受损失）：先锁死最多愿意亏多少，而不是预测收益；
  3. Lemonade（柠檬水）：把意外和拒绝当原料；
  4. Crazy quilt（疯狂被子）：用**真实承诺**拉合作者；
  5. Pilot-in-the-plane（飞行员）：未来由行动者创造，不是预测出来。
- **可迁移**：⑤站加「本周最多可亏多少钱/小时」必填（我们 D9 已有 gold-d9 用例覆盖）；②④站把「意外发现」做成必写字段。

### 4.4 Osterwalder · Value Proposition Canvas + Test Card / Learning Card

- **出处**：Osterwalder & Pigneur, *Value Proposition Design* (2014); Bland & Osterwalder, *Testing Business Ideas* (2019, Strategyzer)；Test Card 的公开格式（参考 `uq.pressbooks.pub` 摘录）。
- **VPC**：Customer Profile（Jobs/Pains/Gains） ↔ Value Map（Products/Pain relievers/Gain creators）。
- **Test Card 四步**：`We believe (Hypothesis)` → `To verify we will (Test)` → `We measure (Metric)` → `We are right if (Criteria)`（**测前锁死**）。
- **Learning Card 四步**：`We believed` → `We observed` → `From that we learned` → `Therefore we will`。
- **可迁移**：我们 `card-s4-set-pass-bar` + `submissions.predictions` 锁（PB 的 409 `PREDICTION_LOCKED`）已是 Test Card 的工程实现；`Learning Card` 可作为 ④ 站 `iterations` 的固定模板（四句话）。

### 4.5 Eric Ries · 虚荣指标 vs 可行动指标

- **出处**：Eric Ries, *The Lean Startup* (2011)；原书 Chapter 7 对比 vanity metrics 与 actionable metrics（Archive 全文可查）。
- **可迁移**：`receipts` / ⑥站展示里，区分「浏览量/点赞」与「实际付钱/留联系方式/72h 回执」；我们已有 72h 回执封顶规则，可再加「截图里只展示可行动指标」。

### 4.6 校园微创业/Unit Economics · 20 个高频败局案例清单

> 与 JSON 语料 `business_theory_case` 16 条 + 其余交叉覆盖。案例标注为 C 级（教学归纳），每条都对应一个可追问的问题。

| # | 败局类型 | 典型表现 | 一句追问 |
|---|---|---|---|
| 1 | 双边冷启动 | 平台两端都没人 | 先帮哪一边今天就能拿到价值？ |
| 2 | 人情首单幻觉 | 亲戚同学捧场当需求 | 不认识你的人会掏钱吗？ |
| 3 | 熟人口碑样本偏差 | 问的全是好朋友 | 5 位陌生人怎么说？ |
| 4 | 漏算履约工时 | 自己折 300 个盒子不算钱 | 你每小时值多少？ |
| 5 | 漏算包装/运费/损耗 | 「成本 = 材料」 | 做到 50 份，多出哪几笔？ |
| 6 | 起订量/开模费 | 按 1000 件单价算 20 件 | 小批量真实单价是多少？ |
| 7 | 定价锚点失真 | 只看成本加成 | 顾客现在用啥、花多少钱？ |
| 8 | 定价过低 | 不敢收钱 | 免费真的更容易成交吗？ |
| 9 | 免费用户 ≠ 付费意愿 | 100 人用，0 人付 | 谁愿意掏 1 块钱？ |
| 10 | 渠道错位 | 在没人看的地方发广告 | 目标用户每天八点在哪儿？ |
| 11 | 高估转化率 | 「全校 2000 人都会买」 | 有几个人已经掏钱？ |
| 12 | 复购假象 | 一次尝鲜 ≠ 回头 | 他会来第二次吗？ |
| 13 | 补贴/打折假需求 | 便宜才买 | 原价还买吗？ |
| 14 | 库存积压 | 一次印 500 份 | 卖不完怎么办？ |
| 15 | 质量返工/售后 | 没算重做和退款 | 退货率 10% 你算过吗？ |
| 16 | 只算单件不算固定成本 | 设备/摊位费没进表 | 卖到第几份才回本？ |
| 17 | 规模不经济 | 一个人忙不过来 | 接 10 单要几小时？ |
| 18 | 功能堆砌无 JTBD | 做了十个功能没人要 | 用户雇它来干嘛？ |
| 19 | 把「用户说想要」当需求 | 收集了 30 个「想要」 | 他上次为这事付过钱吗？ |
| 20 | 把 AI 模拟评价当市场证据 | 虚拟顾客都说买 | 真人谁说「我不买」？ |

- **柠檬水摊 Unit Economics 提醒**：低销量时平均成本被固定成本抬高（[Văduva et al., 2025 的 lemonade business 研究](https://www.utgjiu.ro/revista/ec/pdf/2025-01/28_Vaduva_C.pdf)）；别拿「很大量时的单价」骗自己。

---

## 5. 智能体理论与 RSI 自进化开源项目

### 5.1 Reflexion（Shinn et al., NeurIPS 2023）

- **出处**：arXiv:2303.11366。
- **机制**：Actor / Evaluator / Self-Reflection；用自然语言把失败信号写成反思，写入 episodic memory，下一轮执行前读入。
- **我们已有**：`tutor/src/rsi.ts`（6 类信号 → 聚类 → `reflexion_diagnosis`）。
- **可加强**：每条反思必须含「**下次先做的一个动作**」（我们现在的 `reflexion_diagnosis` 是诊断；可加 `next_action` 字段）。

### 5.2 DSPy + MIPROv2（Khattab et al., ICLR 2024）

- **出处**：arXiv:2310.03714；MIPROv2 文档 `dspy.ai/current/api/optimizers/MIPROv2/`。
- **机制**：把 LLM 管道抽象为模块 + metric；MIPROv2 **联合优化指令与 few-shot 示例**（bootstrapping 候选示例 + 提出指令 + 贝叶斯优化挑候选）。
- **可迁移**：我们的「Trace→Evaluate→Reflect→Propose→Gate」已与 DSPy 的 metric-driven 循环对齐；缺的是**候选池搜索**：同一个失败卡点生成 k 个 `hints` 改写候选，用 golden 集自动打分只留提升的（现在 `rsi.ts` 只出 1 个提案）。

### 5.3 TextGrad（Yuksekgonul et al.；arXiv:2406.07496 / Nature 2025）

- **机制**：把「文本批评」当梯度反向传播（textual gradient），定位到中间变量/提示词的具体片段，做定向改写（相当于自动微分但对象是自然语言）。
- **B 级数字**（来自二手评测博客，未独立复验）：GPQA zero-shot 51%→55%，LeetCode-Hard 相对提升 20%。
- **可迁移**：给 `rsi.ts` 的提案加「**被指责片段**」：把 golden 失败原因（如「不给证据：缺原话」）映射到提示阶梯某一级具体句子的 patch，而不是整篇重写。

### 5.4 Voyager（Wang et al., 2023；arXiv:2305.16291）

- **机制**：Minecraft 终身学习智能体；**自增长的可执行技能库**（每个验证过的 skill 存成 JavaScript 函数 + 自然语言描述 + 向量检索），自动课程 + 迭代自我修正；官方 open-source（`voyager.minedojo.org`）。
- **可迁移**：我们的提示阶梯/讲堂就是「文本技能库」；可把它升格为**可复用「技能卡」**（如「三步导图」「访谈三问」）：存 `skill_id, trigger, steps, verified_count, embedding`。检索先查库，失败再迭代。这样学生的产出能沉淀成下一届可用的资产。

### 5.5 EvoPrompt（Guo et al., ICLR 2024；arXiv:2309.08532）

- **机制**：用 LLM 当变异/交叉算子，对提示词种群做进化搜索（无梯度），按验证集分数选优。
- **可迁移**：给 hint/提示词做离线候选生成（走 D10 引擎线的候选生成器），进 `draft` 后仍要过 **human gate** 与契约校验（不能自动 publish）。

### 5.6 Trace（trace.school）

- **形态**：教学资源平台（200+ labs、readings、quizzes、AI projects，含 agent projects，`trace.school/teaching-resources`）。
- **值得注意的设计立场**：官方帮助页明说 **Trace 不把点击/时长换算成掌握度分数**，也不计算 grades/scores/mastery percentages；它让老师就学生做过的**具体选择**对话。
- **对照反思**：这和我们「证据优先、不以模拟/游戏化刷分」的方向一致；我们的 BKT 若落地应只做**排序信号**，不进入量规评分。

### 5.7 2025 Agentic AI 综述（MDPI *Future Internet* 17(9):404）

- **机制分类**：LLM-based agents 的 planning、memory、tool use、multi-agent 协作（含 AutoGen、CAMEL、MetaGPT 等）；评价看任务完成、效率、可审计。
- **可迁移**：把「Agentic 四件套（规划/工具/记忆/多智能体）」当作 RSI 引擎的自检清单：我们已有工具、记忆（rsi/hints）、多角色；**规划层**（谁决定下一个学期学什么、先补哪张卡）可做轻量规划器。

### 5.8 自进化综述（*Endogenous Observations in Agent Self-Evolution*, 2026）

- **机制词**：endogenous observations——智能体自己生成、评估、互动产生的学习信号（自生成任务、伪标签、同伴反馈、内部 disagreement），而非事先固定标签。
- **可迁移**：我们的「学生卡点轨迹 / 沙盘-实测偏差 / 评审驳回」就是 endogenous observations 的具体形式；可作为 D10 RSI 引擎的**理论引用**。

---

## 6. 可迁移模式总表（按 ROI 排序）

| # | 模式 | 借鉴源 | 落点（不越权写 main） | 风险 / 门禁 |
|---|---|---|---|---|
| 1 | 「无尝试不提示」橡皮鸭开场 | CS50 ddb | `tutor/src/llm.ts` prompt / golden 新用例 | 别把「必须先贴尝试」卡死到低龄孩子没法开口——需 junior 白话入口 |
| 2 | 苏格拉底规则层（先判是否直接泄题再答） | Scorpio | `llm.ts` 前置分类器 + 现有 `ghostwrite_refused` | 分类器误杀要留「老师放行」旁路 |
| 3 | AI-Tutor「讲一步→出 1 道自测」 | Mollick | `prompt-explain` / 讲堂 act.check | 自测不得变相加量 |
| 4 | AI-Student「让学生考 AI」 | Mollick | `造物台·写考卷`（已有） / `lec-ai-exam`（已有） | 我们已做，可加「AI 故意答错」变体 |
| 5 | 学习步掌握度（BKT 轻量） | OATutor | 离线派生表，不进评分 | 小样本不可当分数；只做提示排序 |
| 6 | 提示层级命中统计 | OATutor | `hints` 事件埋点 | 只能用来调提示阶梯，不能当能力评价 |
| 7 | Test Card 四步 / Learning Card 四句 | Osterwalder | ④⑤站模板 + 评分字段（已有部分） | 严守「测前锁死、不可事后改红」 |
| 8 | Mom Test 坏数据识别器 | Fitzpatrick | ②站提示阶梯 / ②站 archetype 追问 | 别让孩子觉得「采访=拷问」；用日常话 |
| 9 | Effectuation 可承受损失必填 | Sarasvathy | ⑤站模板 / 既有 D9 golden | 不用金额大小评判，只看是否自己锁上限 |
| 10 | 四句 Learning Card 模板 | Strategyzer | ④站 `iterations` | 保持 ≤300 字卡片正文限制 |
| 11 | 虚荣 vs 可行动指标 | Ries | ⑥站 evidence 展示 | 已有 72h 回执封顶，扩展即可 |
| 12 | 候选提示词批量生成 + golden 打分 | DSPy MIPROv2 / EvoPrompt | `rsi.ts` propose 增 k 候选；离线跑 | 全为 `draft` + `human_gate_required` |
| 13 | 文本梯度定位「哪一句差」 | TextGrad | `rsi.ts` 反思字段增加 `target_span` | 批评只针对提示词，不针对学生 |
| 14 | 可执行「技能卡」库 | Voyager | 新 `content/skills`（需先扩 schema，勿擅改） | 需先去重、签来源、标作者 |
| 15 | 讲堂多角色（讲师+同学）交互化 | OpenMAIC | `web/` 讲堂 UI（D10 前端线） | `classmate_question` 现有数据已够用 |
| 16 | 先从「AI/非AI」分类热身 | Day of AI / CRAFT | 讲堂第 1 幕前 | 不改 schema，可在 `narration` 里加一句问 |
| 17 | 补 AI4K12 缺口：学习/感知/社会影响 | AI4K12 | 新讲堂/新卡（需 `lec-ai-` 前缀或先扩 schema） | 属 content 变更，需走评审 |
| 18 | UNESCO 四维能力标签 | UNESCO 2024 | 离线索引表，后续可进 schema | 不改现有必需字段 |

---

## 7. 来源索引（全部真实可查）

**开源 Tutor / 项目代码**
- OATutor（UC Berkeley）：https://www.oatutor.io ；L@S'23 论文：https://dl.acm.org/doi/10.1145/3573051.3593399
- Harvard CS50 Academic Honesty / CS50 Duck：https://cs50.harvard.edu/x/honesty/ ；cs50.ai
- THU-MAIC/OpenMAIC：https://github.com/THU-MAIC/OpenMAIC ；https://openmaic.io/zh/
- SocratTeachLLM：https://huggingface.co/ulises-c/SocratTeachLLM
- Scorpio：https://zenodo.org/records/21924456 ；https://github.com/RushilMahadevu/scorpio-research-artifacts
- freecanvas：https://github.com/harishkotra/freecanvas
- leancanvasai（反面）：https://github.com/SidU/leancanvasai

**AI 教育培训**
- MIT RAISE Day of AI / DAILy：https://raise.mit.edu ；https://dayofai.org ；2025 Impact Report：https://raise.mit.edu/stories/2025-day-of-ai-impact-report/2025-day-of-ai-impact-report-2025-12-02/
- Stanford CRAFT：https://craft.stanford.edu ；「AI or not AI?」：https://craft.stanford.edu/resource/ai-or-not-ai/
- AI4K12：https://ai4k12.org ；state supports PDF：https://ai4k12.org/wp-content/uploads/2021/05/Supports-for-states-looking-to-implement-K-12-AI-Education.pdf
- Code.org：https://code.org/zh-Hans
- UNESCO AI competency framework for students：https://www.unesco.org/en/articles/ai-competency-framework-students

**大学 AI 教育研究**
- Mollick & Mollick, *Assigning AI: Seven Approaches for Students, with Prompts*：https://arxiv.org/abs/2306.10052
- CMU LearnLab / PSLC：https://learnlab.org
- Stanford HAI / AI literacy framework（二手引用见 https://www.mdpi.com/2813-4346/5/2/44 等相关测评文献）

**经管理论**
- Christensen et al., *What Customers Want from Your Products*：https://www.library.hbs.edu/working-knowledge/what-customers-want-from-your-products
- *The Mom Test* 课程引用：https://courses.cs.taltech.ee/w/images/archive/4/48/20260929103545%21ITI8740_26_05_Mom_Test.pdf
- Sarasvathy 2001 Effectuation（后续实证）：https://www.sciencedirect.com/science/article/pii/S1029313224000046
- VPC / Test Card / Learning Card：https://webthesis.biblio.polito.it/secure/7293/1/tesi.pdf （引用 Strategyzer 方法）；https://uq.pressbooks.pub/introduction-software-innovation/open/download?type=pdf
- Eric Ries, *The Lean Startup*：https://archive.org/stream/TheLeanStartupErickRies/The+Lean+Startup+-+Erick+Ries_djvu.txt
- Lemonade stand unit economics：https://www.utgjiu.ro/revista/ec/pdf/2025-01/28_Vaduva_C.pdf

**智能体 / RSI**
- Reflexion：https://arxiv.org/abs/2303.11366
- DSPy：https://arxiv.org/abs/2310.03714 ；MIPROv2：https://dspy.ai/current/api/optimizers/MIPROv2/
- TextGrad：https://arxiv.org/abs/2406.07496 （二手评测：https://www.morphllm.com/self-improving-ai）
- Voyager：https://arxiv.org/abs/2305.16291 ；https://voyager.minedojo.org
- EvoPrompt：https://doi.org/10.48550/arxiv.2309.08532
- Trace：https://trace.school/teaching-resources
- The Rise of Agentic AI（MDPI 2025）：https://mdpi.com/1999-5903/17/9/404
- Endogenous Observations in Agent Self-Evolution：https://aclanthology.org/2026.findings-emnlp.1196.pdf

> 备注：本报告所有链接为本轮 web_search 返回的检索结果或直接给出的 DOI/arXiv 编号；未在本地打开每一篇全文，因此涉及具体数值（如 TextGrad 的 51→55%）均标注为二手来源。设计建议部分（§6）为本报告作者基于上述来源与仓库现状的归纳，C 级经验判断。

---

## 8. 配套语料文件说明（external_pedagogy_biz_cases.json）

- 共 **48 条**：`open_source_tutor` 8 / `ai_training_case` 8 / `university_ai_ed` 8 / `business_theory_case` 16 / `agentic_rsi` 8。
- 字段：`id, pillar, stations, tracks, stuck_keywords, theory_or_project_anchor, junior_plain_tip, senior_framework_guidance, concrete_case{bad,good}, socratic_probe, source_citation`。
- 校验约束（已脚本断言）：`id` 唯一且为 `ext-case-NN`；`stuck_keywords` 每条 5–10 个中文词；`junior_plain_tip ≤80 字`、`senior_framework_guidance ≤140 字`（实测最大 39 / 91）；`tracks` 只取 `["junior","senior"]` 或 `["senior"]` 之一（42 条双档、6 条 senior）。
- `python3 -m json.tool external_pedagogy_biz_cases.json` → 通过。
