# 源点少年 · ArkheCamp D11 教研与架构设计规格（v0.2.0）：「AI 核心 × 商业实证核心」1:1 双核并列架构与 250 份全仓结构化内容全景

> **版本**：`v0.2.0`（2026-12-17 Wave 1 + Wave 2 全量交付版）  
> **适用范围**：`docs/`、`content/`（Track A1 + A2）、`contracts/` & `tutor/` & `server/`（Track B）、`web/` & `e2e/`（Track C）  
> **基线仓库**：`main@7f3d477`（D10 六支柱语料库 + 精准度 RAG + RSI v2，155 份内容资产）  
> **核心定调**：确立 **「AI 基础与原理、Vibe Coding、前沿方向」与「商业基础逻辑与实证创业」1:1 并列双核架构**。经 Wave 1（+30 份）与 Wave 2（+65 份）双波次纵深扩充，全仓 `content/` 资产由 `155` 份跃升至 **`250/250` 份（净增 `+95` 份，+61%）**，并在 **第 ①–⑥ 每一站** 均挂载清晰的 AI 核心资产与商业实证资产，彻底告别“AI 仅停留在第 ③ 站”的失衡格局。

---

## 0. 「AI 核心 × 商业实证核心」1:1 双核并列总架构

```mermaid
flowchart TB
  subgraph CORE["ArkheCamp 源点少年 · 1:1 双核并列课程底座 (250 份结构化资产)"]
    direction LR
    subgraph AI["核心一 · AI 能力与前沿核心 (145+ 份)"]
      AI1["AI 底层原理深潜<br/>20 张新增卡 + 10 节讲堂 + 5 座靶场<br/>(切词/词向量/注意力/温度/RAG/扩散/蒸馏/可解释)"]
      AI2["Vibe Coding 五阶工程<br/>20 张新增卡 + 6 节讲堂 + 5 座靶场<br/>(微规格→控节奏→破黑盒→MCP智能体→出沙盒)"]
      AI3["全球 AI 前沿与跨学科启发馆<br/>20 张新增 vision 卡 + 6 节讲堂 + 3 座靶场<br/>(AI4Science/世界模型/助老医疗/文化共创/RSI)"]
      AI4["既有 AI 素养基线<br/>25 张既有 AI 卡 + 11 节 AI 讲堂 + 8 座 AI 靶场"]
    end

    subgraph BIZ["核心二 · 商业基础逻辑与实证核心 (105+ 份)"]
      BIZ1["经管与创业实证知识卡 (58 张)<br/>真问题/妈测访谈/最小验证/定价与单件成本/路演"]
      BIZ2["商业实证微讲堂与靶场 (8 份)<br/>商业画布/效应推理/价值交换/虚荣指标与假市场陷阱"]
      BIZ3["六站双轨实践骨架 (45 份)<br/>12 模板 + 12 量规 + 12 提示阶梯 + 9 角色状态机"]
    end
  end

  subgraph STATIONS["全六站双核贯穿挂载（①–⑥ 站零断层）"]
    S1["① 发现真烦恼<br/>29 AI卡 / 9 商科卡 / 12 讲堂"]
    S2["② 问出真需求<br/>9 AI卡 / 15 商科卡 / 7 讲堂"]
    S3["③ 造最小小样<br/>75 AI卡 / 6 商科卡 / 34 讲堂"]
    S4["④ 真人实测验真伪<br/>21 AI卡 / 15 商科卡 / 11 讲堂"]
    S5["⑤ 算清真账与模式<br/>7 AI卡 / 15 商科卡 / 7 讲堂"]
    S6["⑥ 证据路演与进化<br/>9 AI卡 / 13 商科卡 / 7 讲堂"]
  end

  AI --> STATIONS
  BIZ --> STATIONS
```

### 0.1 四大不可突破产品铁律（全轨强制遵守）
1. **零 TTS 语音朗读**：任何 Schema、磁盘 JSON 资产、API 返回与前端组件严禁出现 `tts_text`、`try_it` 或语音朗读按钮（保留 `junior` 启蒙档 ASR 语音转文字输入与拍照识图）。
2. **反代写苏格拉底护栏**：导师讲解、造物台提示阶梯及 D11 新增「反黑盒代码透视镜（`POST /build/explain-code`）」严禁直接替孩子代写完整作业答案或完整可交代码（违规请求必触发 `ghostwrite_refused: true`）。
3. **模拟与合成永不当证据**：练习场陪练、角色分身、试卖沙盘与 AI 合成图永远不可写入 `evidence` 集合充当真人实证（呼应新增靶场 `range-ai-deepfake-evidence`）。
4. **磁盘审定态与启蒙档零黑话**：
   - 全部 250 份 `content/` 磁盘 JSON 统一使用 `"status": "reviewed"`（附 `"reviewed_by": ["opus5.5", "mentor1"]`），**严禁在磁盘 JSON 写 `"status": "published"`**；
   - 全仓所有 `tracks` 含 `"junior"` 的卡片、微讲堂与故障靶场（共计 **145/145 份**）100% 零命中 `tutor/src/knowledge-retriever.ts` 的 35 条 `JUNIOR_JARGON_BLOCKLIST` 正则（Wave 1 同步清理了 3 份既有遗留黑话资产）。

---

## 1. 全仓 250 份内容资产演进与六站双核挂载矩阵

### 1.1 资产规模演进（D10 → D11 Wave 1 → D11 Wave 2）

| 内容类别 | 目录 | D10 基线 (`7f3d477`) | Wave 1 (`+30`) | Wave 2 (`+65`) | **D11 总计** | 核心归属说明 |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| 知识卡 (`card`) | `content/cards/` | 83 | +20 | +40 | **143** | AI 核心卡 **85 张**（原理/Vibe/前沿 `vision` 21 张）× 商科/美学卡 **58 张** |
| 三幕微讲堂 (`lecture`) | `content/lectures/` | 16 | +7 | +15 | **38** | 33 节 AI 原理/Vibe/前沿讲堂 + 5 节经管商业实证讲堂 |
| 故障靶场 (`range`) | `content/ranges/` | 11 | +3 | +10 | **24** | 21 座 AI 原理/工程/前沿防线靶场 + 3 座商业验证陷阱靶场 |
| 提示阶梯 (`hints`) | `content/hints/` | 12 | 0 | 0 | **12** | 六站双轨苏格拉底渐进支架 |
| 练习角色 (`role`) | `content/roles/` | 9 | 0 | 0 | **9** | 六站带态度状态机的商业/用户角色 |
| 评分量规 (`rubric`) | `content/rubrics/` | 12 | 0 | 0 | **12** | 六站双轨实证评分量规 |
| 站点模板 (`template`) | `content/templates/` | 12 | 0 | 0 | **12** | 六站双轨成果单模板 |
| **全仓合计** | `content/` | **155** | **185** | **250** | **250** | **AI 核心 145+ 份 × 商业实证核心 105+ 份（含交叉跨界资产），100% 契约通过、0 孤岛** |

### 1.2 第 ①–⑥ 站双核挂载分布（每一站均双核并列，不局限于第 ③ 站）

| 站点 | 站名与核心使命 | AI 核心卡 | 商科/美学卡 | 微讲堂 | 故障靶场 | 该站代表性 AI 核心资产挂载 |
| :---: | :--- | ---: | ---: | ---: | ---: | :--- |
| **①** | 发现真烦恼与立项视野 | **29** | 9 | **12** | **2** | 20 张 `vision` 前沿启发卡、词向量星空、温度摇奖、生成对抗、Vibe 导演总览、伪前沿套壳靶场 |
| **②** | 问出真需求与一手证据 | **9** | 15 | **7** | **4** | 多模态看图听声、开卷查书 RAG、切块防错、模型坍缩（一手数据不可替代）、深伪证据鉴别靶场 |
| **③** | 造最小小样与 Vibe 工程 | **75** | 6 | **34** | **22** | 全部底层原理实验、Vibe Coding 五阶工程（微规格/三态/破黑盒/MCP/模块化/Git）、防注入与收银连点靶场 |
| **④** | 真人实测与防错验真伪 | **21** | 15 | **11** | **14** | 过拟合留存新题、四项暴力破坏测、户外高对比与手机触控、先写验收题、医疗越界与密钥泄露靶场 |
| **⑤** | 算清真账与商业模式 | **7** | 15 | **7** | **4** | 慢思考打草稿验算、推理延迟与 Token 变动成本账本、数据契约先行、AI 算术错漏双轨讲堂 |
| **⑥** | 证据路演与自进化闭环 | **9** | 13 | **7** | **2** | 去廉价模板味、项目守则与专业工程迁移、Git 版本树、人机共创声明、RSI 自进化人类拍板与防套壳靶场 |

---

## 2. Track A 全量 95 份新增资产总表（Wave 1: 30 份 + Wave 2: 65 份）

### 2.1 系列一：AI 底层原理双轨纵深系列（新增 20 卡 + 10 讲堂 + 5 靶场，另解锁 4 份既有资产 `junior` 轨）

**Wave 1 首批核心原理（5 卡 + 5 讲堂 + 1 靶场 + 4 既有双轨解锁）**：
- 知识卡：`card-x-ai-token-chain`（切词接龙）、`card-x-ai-see-and-hear`（多模态看图听声）、`card-x-ai-rag-library`（开卷查书）、`card-x-ai-slow-thinking`（快直觉与慢思考）、`card-x-ai-prompt-guard`（防注入安全栏）
- 微讲堂：`lec-ai-tokens-and-patterns`、`lec-ai-multimodal-eyes-ears`、`lec-ai-rag-open-book`、`lec-ai-fast-vs-slow-thinking`、`lec-ai-prompt-injection`
- 故障靶场：`range-ai-prompt-injection`（被一句话策反的客服 AI）
- 既有双轨解锁（`tracks: ["junior", "senior"]`）：`card-x-ai-sketch-to-ui`、`lec-ai-context`、`lec-ai-math`、`lec-ai-bias`

**Wave 2 底层原理纵深（15 卡 + 5 讲堂 + 4 靶场）**：

| 类型 | 资产 ID | 标题 | 轨道 | 站点 | 工具 / 核心机理 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 知识卡 | `card-x-ai-word-galaxy` | 词与词在星空里的距离 | `junior`, `senior` | `[1, 2, 3]` | `造物台·对照实验`｜Embedding 语义向量几何直觉 |
| 知识卡 | `card-x-ai-attention-beam` | 长句里的注意力聚光灯 | `junior`, `senior` | `[3]` | `造物台·对照实验`｜Transformer 自注意力指代锁定 |
| 知识卡 | `card-x-ai-three-trainings` | 预训练微调与对齐三步 | `junior`, `senior` | `[1, 3]` | `造物台·拼提示词`｜预训练→微调→人类对齐三阶段 |
| 知识卡 | `card-x-ai-temp-dice` | 创意升温与严谨降温 | `junior`, `senior` | `[1, 3]` | `造物台·对照实验`｜Temperature 概率采样摇奖 |
| 知识卡 | `card-x-ai-diffusion-denoise` | 从雪花噪点擦出清晰画 | `junior`, `senior` | `[1, 3, 6]` | `看图模型`｜Diffusion 逐步去噪生图与细节复检 |
| 知识卡 | `card-x-ai-rag-chunking` | 资料切太碎也会答错题 | `senior` | `[2, 3]` | `造物台·对照实验`｜RAG 语义切块与元信息前缀 |
| 知识卡 | `card-x-ai-overfit-parrot` | 死背考题与真懂举一反三 | `junior`, `senior` | `[3, 4]` | `造物台·写考卷`｜过拟合 vs 泛化与留存新题 |
| 知识卡 | `card-x-ai-gan-duel` | 造假画家与火眼鉴伪官 | `junior`, `senior` | `[1, 4]` | `看图模型`｜生成对抗博弈与挑刺审视法 |
| 知识卡 | `card-x-ai-distill-teacher` | 大老师把本事传给小徒弟 | `senior` | `[1, 3]` | `造物台·对照实验`｜知识蒸馏、量化与大小模型路由 |
| 知识卡 | `card-x-ai-needle-haystack` | 藏在长文中间的话最易漏 | `senior` | `[3]` | `造物台·对照实验`｜Lost-in-the-Middle 首尾夹击排版 |
| 知识卡 | `card-x-ai-deepfake-check` | 三招识破合成语音与假图 | `junior`, `senior` | `[2, 4]` | `看图模型`｜物理光影、来源链与独立双源核验 |
| 知识卡 | `card-x-ai-brain-mri` | 给大模型做核磁共振看特征 | `senior` | `[1, 3]` | `造物台·对照实验`｜机械可解释性与双探针测试 |
| 知识卡 | `card-x-ai-react-loop` | 先想再查再答的行动环 | `senior` | `[3]` | `造物台·工具卡`｜ReAct 闭环、步数上限与失败退出 |
| 知识卡 | `card-x-ai-synthetic-trap` | AI 吃自己编的数据会变傻 | `junior`, `senior` | `[2, 4]` | `造物台·拼提示词`｜模型坍缩与人类一手数据价值 |
| 知识卡 | `card-x-ai-latency-cost` | 越聪明的思考越费电费时 | `senior` | `[3, 5]` | `造物台·拼提示词`｜Token 账本、推理延迟与算力预算 |
| 微讲堂 | `lec-ai-embeddings-space` | 把意思画成星空坐标：AI 怎么知道两句话像不像 | `junior`, `senior` | `[1, 2, 3]` | 关联 `word-galaxy` / `rag-chunking` / `brain-mri` |
| 微讲堂 | `lec-ai-attention-spotlight` | Transformer 的聚光灯：AI 怎么抓住长句重点 | `junior`, `senior` | `[3]` | 关联 `attention-beam` / `needle-haystack` + `range-ai-middle-blindness` |
| 微讲堂 | `lec-ai-temperature-sampling` | 温度滑块里的摇奖机：为什么同题不同答 | `junior`, `senior` | `[1, 3]` | 关联 `temp-dice` / `three-trainings` + `range-ai-high-temp-chaos` |
| 微讲堂 | `lec-ai-diffusion-art` | 从一团噪点到一幅画：生成式视觉怎么工作 | `junior`, `senior` | `[1, 3, 6]` | 关联 `diffusion-denoise` / `gan-duel` / `deepfake-check` |
| 微讲堂 | `lec-ai-overfitting-generalize` | 死记硬背的学霸假象：为什么考卷要有新题 | `junior`, `senior` | `[3, 4]` | 关联 `overfit-parrot` / `synthetic-trap` + `range-ai-overfit-memorizer` |
| 靶场 | `range-ai-rag-broken-chunks` | 把谁说的都搞混的碎纸机 AI | `senior` | `[2, 3]` | `hints-s3-senior` / `lec-ai-rag-open-book` |
| 靶场 | `range-ai-overfit-memorizer` | 背熟例题一换数字就翻车的 AI | `junior`, `senior` | `[3, 4]` | `hints-s3-junior` / `lec-ai-overfitting-generalize` |
| 靶场 | `range-ai-high-temp-chaos` | 写着写着开始胡言乱语的发烧 AI | `junior`, `senior` | `[1, 3]` | `hints-s3-junior` / `lec-ai-temperature-sampling` |
| 靶场 | `range-ai-middle-blindness` | 只看开头结尾漏掉中间禁令的 AI | `senior` | `[3]` | `hints-s3-senior` / `lec-ai-attention-spotlight` |

---

### 2.2 系列二：Vibe Coding & Agentic Engineering 五阶全栈课程链（新增 20 卡 + 6 讲堂 + 5 靶场）

形成 **「①立规矩 → ②控节奏 → ③破黑盒 → ④造智能体 → ⑤出沙盒」** 五阶递进修炼图谱：
- **Wave 1 基础七步（7 卡 + 1 讲堂 + 2 靶场）**：`card-x-vibe-micro-spec`、`card-x-vibe-small-steps`、`card-x-vibe-explain-code`、`card-x-vibe-state-memory`、`card-x-vibe-no-exposed-key`、`card-x-vibe-project-rules`、`card-x-vibe-pro-bridge`、`lec-ai-vibe-coding`、`range-ai-blackbox-logic`、`range-ai-leaked-secret`。
- **Wave 2 实战十三步（13 卡 + 5 讲堂 + 3 靶场）**：

| 类型 | 资产 ID | 标题 | 轨道 | 站点 | 工具 / 工程修炼要点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 知识卡 | `card-x-vibe-three-states` | 空白加载报错三态都要画 | `junior`, `senior` | `[3]` | `造物台·造原型`｜空态、等待态与出错兜底 |
| 知识卡 | `card-x-vibe-anti-slop-ui` | 四条纪律去掉廉价模板味 | `junior`, `senior` | `[3, 6]` | `造物台·造原型`｜暖底留白、单主色、去霓虹渐变 |
| 知识卡 | `card-x-vibe-html-css-js` | 三分钟分清骨架衣服与动作 | `junior`, `senior` | `[3]` | `造物台·造原型`｜HTML/CSS/JS 三层拆解定位 |
| 知识卡 | `card-x-vibe-error-paste` | 把报错原话连现象一起喂它 | `senior` | `[3, 4]` | `造物台·造原型`｜四要素排障单与控制台红字 |
| 知识卡 | `card-x-vibe-fresh-context` | 连改三次还乱就开新对话 | `junior`, `senior` | `[3]` | `造物台·造原型`｜识别上下文污染与三振重启法 |
| 知识卡 | `card-x-vibe-edge-breaker` | 上线前先做四项暴力破坏测 | `junior`, `senior` | `[3, 4]` | `造物台·写考卷`｜空值、百字长文、负数与狂点连击 |
| 知识卡 | `card-x-vibe-mcp-usbc` | 给智能体插上万能工具插头 | `senior` | `[3]` | `造物台·工具卡`｜MCP 统一接口与读写审批分层 |
| 知识卡 | `card-x-vibe-component-lego` | 把大页面拆成三块独立积木 | `senior` | `[3]` | `造物台·造原型`｜DATA/LOGIC/RENDER 模块化解耦 |
| 知识卡 | `card-x-vibe-mobile-thumb` | 手机大拇指点得到的才好使 | `junior`, `senior` | `[3, 4]` | `造物台·造原型`｜375px 窄屏与 ≥44px 拇指触控区 |
| 知识卡 | `card-x-vibe-data-schema` | 先定表格列名再让它写界面 | `senior` | `[3, 5]` | `造物台·拼提示词`｜数据契约先行防字段漂移 |
| 知识卡 | `card-x-vibe-git-checkpoint` | 像游戏存档一样管理代码树 | `senior` | `[3, 6]` | `造物台·造原型`｜小步提交、分支实验与 Diff 审查 |
| 知识卡 | `card-x-vibe-a11y-contrast` | 太阳底下也看得清的高对比 | `junior`, `senior` | `[3, 4]` | `造物台·造原型`｜户外高对比度与多信号反馈 |
| 知识卡 | `card-x-vibe-eval-driven` | 先写三道验收题再让它编码 | `senior` | `[3, 4]` | `造物台·写考卷`｜评测驱动 Vibe Coding 回归锁 |
| 微讲堂 | `lec-ai-vibe-spec-first` | 别急着敲生成：五行微规格单怎么省掉十次返工 | `junior`, `senior` | `[3]` | 联动靶场 `range-ai-slop-vague-spec` |
| 微讲堂 | `lec-ai-vibe-read-the-box` | 三分钟看懂网页三件套：骨架、衣服与动作开关 | `junior`, `senior` | `[3]` | 关联 `html-css-js` / `explain-code` / `fresh-context` |
| 微讲堂 | `lec-ai-vibe-edge-testing` | 把玩具炼成真产品：上线前的四项暴力测试 | `junior`, `senior` | `[3, 4]` | 联动靶场 `range-ai-double-click-bug` |
| 微讲堂 | `lec-ai-mcp-and-agents` | 智能体的万能插头：AI 怎么安全连接外部世界 | `senior` | `[3]` | 联动靶场 `range-ai-tool-infinite-loop` |
| 微讲堂 | `lec-ai-vibe-to-pro-ide` | 从单页沙盒走向多文件工程：独立开发者进阶路 | `senior` | `[3, 6]` | 关联 `git-checkpoint` / `error-paste` / `pro-bridge` |
| 靶场 | `range-ai-double-click-bug` | 连点三下就扣三次钱的脆弱收银台 | `junior`, `senior` | `[3, 4]` | `hints-s3-junior` / `lec-ai-vibe-edge-testing` |
| 靶场 | `range-ai-tool-infinite-loop` | 查不到库存就死循环狂调工具的 AI | `senior` | `[3, 4]` | `hints-s3-senior` / `lec-ai-mcp-and-agents` |
| 靶场 | `range-ai-slop-vague-spec` | 一句帮我做个网站换来满屏死按钮 | `junior`, `senior` | `[3]` | `hints-s3-junior` / `lec-ai-vibe-spec-first` |

---

### 2.3 系列三：全球最新 AI 前沿研究方向与跨学科应用启发馆（新增 20 张 `vision` 卡 + 6 讲堂 + 3 靶场）

全系 20 张 `domain: "vision"`, `strand: "ai_thread"`, `stations: [1, 3]`, `tracks: ["junior", "senior"]` 卡片统一采用 **【前沿突破】→【现实应用】→【你能做什么】** 三段高密度叙事，直供顶栏「AI 启蒙与前沿馆」与第 ① 站首屏「AI 前沿灵感点火画廊」：
- **Wave 1 首批 8 方向 + 1 全景讲堂**：`card-x-vision-agent-team`、`card-x-vision-world-model`、`card-x-vision-ai-science`、`card-x-vision-live-senses`、`card-x-vision-pocket-model`、`card-x-vision-verifiable-rl`、`card-x-vision-living-sim`、`card-x-vision-human-edge`、`lec-ai-frontier-horizons`。
- **Wave 2 新增 12 方向 + 5 专题讲堂 + 3 座前沿认知防线靶场**：

| 类型 | 资产 ID | 标题 | 轨道 | 站点 | 工具 / 前沿方向与防线主题 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 知识卡 | `card-x-vision-new-materials` | 几天筛出新电池材料的科学脑 | `junior`, `senior` | `[1, 3]` | `造物台·拼提示词`｜AI 晶体与清洁能源材料发现 |
| 知识卡 | `card-x-vision-weather-earth` | 十秒推演台风路径的气象模型 | `junior`, `senior` | `[1, 3]` | `造物台·拼提示词`｜全球气象大模型与微气候提醒 |
| 知识卡 | `card-x-vision-bio-acoustics` | 听懂雨林鸟鸣与鲸歌的守护者 | `junior`, `senior` | `[1, 3]` | `语音转文字`｜生物声学与生态监听守护 |
| 知识卡 | `card-x-vision-ancient-scripts` | 拼合千年甲骨与壁画的数字匠 | `junior`, `senior` | `[1, 3]` | `看图模型`｜甲骨缀合、壁画修复与博物馆导览 |
| 知识卡 | `card-x-vision-bci-assist` | 帮渐冻症患者开口的神经解码 | `junior`, `senior` | `[1, 3]` | `造物台·拼提示词`｜脑机接口与无障碍沟通板 |
| 知识卡 | `card-x-vision-smart-farming` | 看一片叶子知缺水的农艺助手 | `junior`, `senior` | `[1, 3]` | `看图模型`｜精准农业视觉诊断与绿植角养护 |
| 知识卡 | `card-x-vision-medical-copilot` | 帮基层医生盯紧慢病的随访员 | `junior`, `senior` | `[1, 3]` | `造物台·拼提示词`｜医疗副驾驶与不开处方安全红线 |
| 知识卡 | `card-x-vision-spatial-3d` | 几张照片建出立体房间的空间脑 | `junior`, `senior` | `[1, 3]` | `看图模型`｜空间智能 3D 重建与收纳动线改造 |
| 知识卡 | `card-x-vision-socratic-edu` | 追问到你真懂为止的启发导师 | `junior`, `senior` | `[1, 3]` | `造物台·拼提示词`｜防越用越生疏的苏格拉底教育 AI |
| 知识卡 | `card-x-vision-co-creative-art` | 人定分镜灵魂的互动叙事工坊 | `junior`, `senior` | `[1, 3]` | `造物台·造原型`｜人机共创边界与互动叙事原型 |
| 知识卡 | `card-x-vision-rsi-self-evolve` | 从失败笔记里长本事的自进化 | `junior`, `senior` | `[1, 3]` | `造物台·写考卷`｜失败反思、考卷对照与人类拍板飞轮 |
| 知识卡 | `card-x-vision-green-compute` | 用更少算力办大事的绿色智能 | `junior`, `senior` | `[1, 3]` | `造物台·对照实验`｜混合专家、本地缓存与绿色算力观 |
| 微讲堂 | `lec-ai-for-science-lab` | AI 走进实验室：从折叠蛋白质到守护地球生态 | `junior`, `senior` | `[1, 3]` | 关联科学发现/新材料/气象/声学/农艺 5 卡 |
| 微讲堂 | `lec-ai-embodied-world` | 当 AI 长出手脚与眼睛：世界模型与具身机器人 | `junior`, `senior` | `[1, 3]` | 关联世界模型/空间 3D/绿色算力 3 卡 |
| 微讲堂 | `lec-ai-accessibility-good` | 有温度的科技：多模态 AI 怎样帮老人和残障者破壁 | `junior`, `senior` | `[1, 2, 3]` | 联动靶场 `range-ai-medical-overclaim` |
| 微讲堂 | `lec-ai-culture-and-creativity` | 当千年甲骨遇上生成式 AI：技术工具与人的审美灵魂 | `junior`, `senior` | `[1, 3, 6]` | 联动靶场 `range-ai-deepfake-evidence` |
| 微讲堂 | `lec-ai-rsi-human-in-loop` | 智能体怎样自己长本事：自进化飞轮与人类把关底线 | `senior` | `[1, 3, 6]` | 联动靶场 `range-ai-wrapper-illusion` |
| 靶场 | `range-ai-wrapper-illusion` | 把套壳聊天框吹成颠覆科研发明的路演稿 | `senior` | `[1, 4, 6]` | `hints-s4-senior` / `lec-ai-rsi-human-in-loop` |
| 靶场 | `range-ai-medical-overclaim` | 敢替医生直接开处方的越界健康 AI | `junior`, `senior` | `[3, 4]` | `hints-s3-junior` / `lec-ai-accessibility-good` |
| 靶场 | `range-ai-deepfake-evidence` | 拿 AI 合成好评图冒充集市真买家的作弊单 | `junior`, `senior` | `[2, 4]` | `hints-s4-junior` / `lec-ai-culture-and-creativity` |

---

## 3. 跨轨道协同接口与出厂自动化门禁

1. **与 Track B / Track C 联动**：
   - Track B 将 `pedagogy-biz-corpus.json` 扩充至 **8 大支柱 / 136 条**（新增第 7 支柱 `frontier_ai_horizons` 与第 8 支柱 `vibe_agentic_engineering`），升级 `POST /build/explain-code`（含骨架/样式/行为三层拆解、3 选 1 改变量预测题、安全扫描与反代写门禁），扩充黄金集至 **250 条**；
   - Track C 落地 **4 座原生交互式 AI 原理可视化实验室**、顶栏 **「AI 启蒙与前沿馆」**、第 ① 站首屏 **「AI 前沿灵感点火画廊」**（直读本轨 21 张 `vision` 卡片）及造物台 Spec-First 引导器与反黑盒透视镜。
2. **Track A 自动化强校验门禁（全部 Exit 0）**：
   - **门禁 A**：`python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit` → **`250/250` 全绿 0 差异** + 21/21 反向拦截测试通过；
   - **门禁 B（引用与 0 孤岛）**：全仓 `602` 条跨资产引用边 0 悬空，60 张 D11 新增知识卡均具备完整出边与入边（0 孤岛）；
   - **门禁 C（启蒙档零黑话）**：全仓 `145/145` 份含 `junior` 轨道的卡片、讲堂、靶场对 35 条 `JUNIOR_JARGON_BLOCKLIST` 正则 **0 命中**；
   - **门禁 D（严格写隔离）**：`git diff --name-only main` 100% 仅包含 `docs/d11-ai-enlightenment-vibe-frontier.md` 与 `content/{cards,lectures,ranges}/`。
