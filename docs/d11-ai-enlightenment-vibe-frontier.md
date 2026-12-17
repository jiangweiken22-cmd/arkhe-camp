# 源点少年 · ArkheCamp D11 教研与架构设计规格：AI 原理双轨启蒙、Vibe Coding 课程链与前沿视野扩充

> **版本**：`v0.1.0`（2026-12-17）  
> **适用范围**：`docs/`、`content/`（Track A）、`contracts/` & `tutor/` & `server/`（Track B）、`web/` & `e2e/`（Track C）  
> **基线仓库**：`main@7f3d477`（D10 六支柱语料库 + 精准度 RAG + RSI v2）  
> **核心目标**：在既有 155 份内容资产与 6 站双轨主线上，系统补齐 **AI 核心原理双轨启蒙**、**Vibe Coding 系统工程课程链（含反黑盒导读）** 与 **最新 AI 研究方向与真实世界应用启发馆** 三大板块，将全仓 `content/` 资产由 `155` 份扩充至 `185` 份（+30 份新增、+4 份既有资产 `junior` 轨降维解锁），同步对齐第 7 语料支柱 `frontier_ai_horizons` 与前后端交互契约。

---

## 0. 四大不可突破产品铁律（全轨强制约束）

1. **零 TTS 语音朗读**：任何 Schema、磁盘 JSON 资产、API 返回与前端组件严禁出现 `tts_text`、`try_it` 或语音朗读按钮（保留 `junior` 启蒙档 ASR 语音转文字输入与拍照识图）。
2. **反代写苏格拉底护栏**：无论是导师讲解、造物台提示阶梯，还是 D11 新增的「反黑盒代码导读（`POST /build/explain-code`）」，严禁直接替孩子代写完整作业答案或完整可交提示词（违规请求必须触发 `ghostwrite_refused: true`）。
3. **模拟永不当证据**：练习场陪练、角色分身、C.5 试卖沙盘与造物台测试输出永远不可写入 `evidence` 集合充当真人实证。
4. **磁盘审定态与启蒙档零黑话**：
   - `content/` 下全部磁盘 JSON 文件统一保持 `"status": "reviewed"`（附 `"reviewed_by": ["opus5.5", "mentor1"]`），**严禁在磁盘 JSON 写 `"status": "published"`**（由 `server/import_content.py` 硬拦截、由 `server/seed.py` 在 PocketBase 内审定发布）；
   - 凡 `tracks` 含 `"junior"` 的卡片、微讲堂、故障靶场及语料库 `junior_guidance`，100% 零命中 `tutor/src/knowledge-retriever.ts` 的 `JUNIOR_JARGON_BLOCKLIST`（零成人经管/技术黑话）。

---

## 1. D11 三线并行架构与写隔离分工

```mermaid
flowchart LR
  subgraph TA["Track A · 教研内容工程 (ken/d11-content-enlightenment)"]
    A1["模块一：AI 原理双轨启蒙<br/>5卡 + 5讲堂 + 1靶场 + 4既有双轨解锁"]
    A2["模块二：Vibe Coding 课程链<br/>7卡 + 1讲堂 + 2靶场"]
    A3["模块三：前沿 AI 启发馆<br/>8张 vision 卡 + 1全景讲堂"]
    A4["门禁：validate_contracts --strict-audit<br/>185/185 + 0孤岛 + junior零黑话"]
  end

  subgraph TB["Track B · 导师语料与反黑盒接口 (ken/d11-tutor-corpus-eval)"]
    B1["第 7 支柱 frontier_ai_horizons<br/>语料库 91 -> 109 (+18条)"]
    B2["POST /build/explain-code<br/>反黑盒导读 + 变量预测微测"]
    B3["黄金集 gold-d11-*.json<br/>207 -> 227 (+20条)"]
  end

  subgraph TC["Track C · 前端画廊与全链路 E2E (ken/d11-web-gallery-e2e)"]
    C1["WorkbenchPage 第①站顶部<br/>AI 前沿灵感画廊 (domain=vision)"]
    C2["BuildBenchPage 造原型区<br/>讲懂这段代码（反黑盒导读）"]
    C3["零 Mock 双视口 E2E<br/>e2e/verify_d11_ai_enlightenment_e2e.py"]
  end

  TA --> TB --> TC
```

| 轨道 | 隔离分支 | 独占写入边界 | 核心增量 |
| :--- | :--- | :--- | :--- |
| **Track A** | `ken/d11-content-enlightenment` | `docs/d11-ai-enlightenment-vibe-frontier.md`、`content/cards/*.json`、`content/lectures/*.json`、`content/ranges/*.json` | 新增 30 份内容资产（`155 -> 185`）+ 4 份既有资产 `junior` 轨解锁 |
| **Track B** | `ken/d11-tutor-corpus-eval` | `contracts/*`、`tutor/*`、`server/seed.py` | 第 7 支柱语料 +18 条、`POST /build/explain-code`、黄金集 +20 条 |
| **Track C** | `ken/d11-web-gallery-e2e` | `web/*`、`e2e/*`、`README*.md` | ① 站前沿灵感画廊、造原型反黑盒导读面板、双视口 E2E |

---

## 2. Track A 结构化内容资产矩阵（155 → 185）

### 2.1 全仓内容数量演进

| 内容类别 | 目录 | D10 基线 | D11 新增 | D11 总计 | 备注 |
| :--- | :--- | ---: | ---: | ---: | :--- |
| 知识卡 (`card`) | `content/cards/` | 83 | +20 | **103** | 另将 `card-x-ai-sketch-to-ui` 解锁 `junior` 轨 |
| 三幕微讲堂 (`lecture`) | `content/lectures/` | 16 | +7 | **23** | 另将 `lec-ai-context` / `lec-ai-math` / `lec-ai-bias` 解锁 `junior` 轨 |
| 故障靶场 (`range`) | `content/ranges/` | 11 | +3 | **14** | 均配备 `sample_exam_cases` 与有效 `hint_ladder_id` |
| 提示阶梯 (`hints`) | `content/hints/` | 12 | 0 | **12** | 复用既有 `hints-s3-junior` / `hints-s3-senior` |
| 练习角色 (`role`) | `content/roles/` | 9 | 0 | **9** | — |
| 评分量规 (`rubric`) | `content/rubrics/` | 12 | 0 | **12** | — |
| 站点模板 (`template`) | `content/templates/` | 12 | 0 | **12** | — |
| **合计** | `content/` | **155** | **+30** | **185** | **全部 `status: "reviewed"`，0 孤岛，100% 契约通过** |

---

### 2.2 模块一：AI 核心原理双轨启蒙（+5 卡、+5 讲堂、+1 靶场、+4 既有双轨解锁）

面向 9–12 岁（`junior` 探险档）与 12–15 岁（`senior` 实战档）双轨同步打通「AI 底层工作原理」，从切词接龙、多模态对齐、检索增强开卷查书、慢思考打草稿到防提示词注入安全护栏，全部配套「动手做 → 核验结果」小实验：

| 类型 | 资产 ID | 标题 | 适用轨道 | 站点 | 规范工具 / 关联对象 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 知识卡 | `card-x-ai-token-chain` | AI 怎么切词玩接龙 | `junior`, `senior` | `[1, 3]` | `造物台·对照实验` |
| 知识卡 | `card-x-ai-see-and-hear` | AI 怎么看图和听声 | `junior`, `senior` | `[2, 3]` | `看图模型` |
| 知识卡 | `card-x-ai-rag-library` | 闭卷瞎猜与开卷查书 | `junior`, `senior` | `[2, 3, 4]` | `造物台·拼提示词` |
| 知识卡 | `card-x-ai-slow-thinking` | 快直觉与慢思考打草稿 | `junior`, `senior` | `[3, 5]` | `造物台·对照实验` |
| 知识卡 | `card-x-ai-prompt-guard` | 防住套路指令的安全栏 | `junior`, `senior` | `[3, 4]` | `造物台·写考卷` |
| 微讲堂 | `lec-ai-tokens-and-patterns` | 切词碎片与概率接龙：AI 怎么读人话 | `junior`, `senior` | `[1, 3]` | 关联 `card-x-ai-token-chain`、`card-x-ai-ground-or-admit` |
| 微讲堂 | `lec-ai-multimodal-eyes-ears` | 把画面声音变成地图：多模态原理 | `junior`, `senior` | `[2, 3]` | 关联 `card-x-ai-see-and-hear`、`card-x-ai-sketch-to-ui`、`card-x-vision-live-senses` |
| 微讲堂 | `lec-ai-rag-open-book` | 给 AI 配座开卷图书馆：检索增强 | `junior`, `senior` | `[2, 3]` | 关联 `card-x-ai-rag-library`、`card-x-ai-ground-or-admit`、`card-x-ai-context-limit` |
| 微讲堂 | `lec-ai-fast-vs-slow-thinking` | 快直觉与慢思考：推理模型怎么打草稿 | `junior`, `senior` | `[3, 5]` | 关联 `card-x-ai-slow-thinking`、`card-x-ai-unit-econ`、`card-x-vision-verifiable-rl` |
| 微讲堂 | `lec-ai-prompt-injection` | 当别人故意套路你的 AI：防注入护栏 | `junior`, `senior` | `[3, 4]` | 关联 `card-x-ai-prompt-guard`、`card-x-ai-test-and-fix` + 靶场 `range-ai-prompt-injection` |
| 靶场 | `range-ai-prompt-injection` | 被一句话策反的客服 AI | `junior`, `senior` | `[3, 4]` | `hints-s3-junior` / `lec-ai-prompt-injection` |

**既有资产双轨化解锁（4 份）**：
- `card-x-ai-sketch-to-ui`：`tracks` 扩为 `["junior", "senior"]`，将摘要中“多模态 AI”自然表述为“能看图的 AI”，并双向关联 `card-x-ai-see-and-hear`；
- `lec-ai-context`、`lec-ai-math`（第 3 幕“损益表”优化为对双轨更直观的“成本账本”）、`lec-ai-bias`：`tracks` 均扩为 `["junior", "senior"]`，全文通过零成人黑话校验。

---

### 2.3 模块二：Vibe Coding 系统工程课程链（+7 卡、+1 讲堂、+2 靶场）

形成「微规格单 → 单步小改与回退 → 反黑盒代码导读与变量预测 → 本地持久化边界 → 零前端泄露密钥 → 项目守则 `AGENTS.md` → 走向专业工具链」七步递进闭环，前 3 卡 + 1 讲堂 + 1 靶场向双轨开放，后 4 卡 + 1 靶场面向 `senior` 实战档深化工程素养：

| 类型 | 资产 ID | 标题 | 适用轨道 | 站点 | 规范工具 / 关联对象 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 知识卡 | `card-x-vibe-micro-spec` | 动手前先写五行的规格单 | `junior`, `senior` | `[3]` | `造物台·拼提示词` |
| 知识卡 | `card-x-vibe-small-steps` | 一次只改一处与存档回退 | `junior`, `senior` | `[3]` | `造物台·造原型` |
| 知识卡 | `card-x-vibe-explain-code` | 打破黑盒读懂核心五句话 | `junior`, `senior` | `[3, 4]` | `造物台·造原型` |
| 知识卡 | `card-x-vibe-state-memory` | 让小网页关掉也不丢记录 | `senior` | `[3]` | `造物台·造原型` |
| 知识卡 | `card-x-vibe-no-exposed-key` | 绝不把密钥写进网页代码 | `senior` | `[3, 4]` | `造物台·写考卷` |
| 知识卡 | `card-x-vibe-project-rules` | 给 AI 写份项目守则说明 | `senior` | `[3, 6]` | `造物台·拼提示词` |
| 知识卡 | `card-x-vibe-pro-bridge` | 从单页沙盒走向专业工具 | `senior` | `[3, 6]` | `造物台·造原型` |
| 微讲堂 | `lec-ai-vibe-coding` | Vibe Coding：从背语法到当产品总导演 | `junior`, `senior` | `[1, 3]` | 关联 4 张 Vibe 核心卡 + 靶场 `range-ai-blackbox-logic` |
| 靶场 | `range-ai-blackbox-logic` | 看着漂亮却算反分数的黑盒页 | `junior`, `senior` | `[3, 4]` | `hints-s3-junior` / `lec-ai-vibe-coding` |
| 靶场 | `range-ai-leaked-secret` | 把后台密码晒在网页里的 AI | `senior` | `[3, 4]` | `hints-s3-senior` / `lec-ai-vibe-coding` |

---

### 2.4 模块三：最新 AI 研究方向与真实世界应用启发馆（+8 张 `vision` 卡、+1 全景讲堂）

全部 8 张前沿启发卡统一采用 `domain: "vision"`, `strand: "ai_thread"`, `stations: [1, 3]`, `tracks: ["junior", "senior"]`，供第 ① 站「AI 前沿灵感画廊」直读展示；每张卡片正文严格遵循三段式启发结构：**【前沿突破】→【现实应用】→【你能做什么】**，帮助 9–15 岁学员把前沿论文与产业突破翻译为可落地的校园/家庭微项目：

| 类型 | 资产 ID | 标题 | 前沿技术锚点 | 规范工具 |
| :--- | :--- | :--- | :--- | :--- |
| 知识卡 | `card-x-vision-agent-team` | 从陪聊框到干活的数字小队 | Agentic AI 与多智能体工具协同 | `造物台·拼提示词` |
| 知识卡 | `card-x-vision-world-model` | 懂重力和碰撞的机器人大脑 | 世界模型（World Models）与具身智能 | `造物台·拼提示词` |
| 知识卡 | `card-x-vision-ai-science` | 帮科学家破译蛋白质与天气 | AI for Science 科学发现与对照实验 | `造物台·拼提示词` |
| 知识卡 | `card-x-vision-live-senses` | 给老人当眼睛的实时多模态 | 低延迟原生多模态与无障碍助老 | `看图模型` |
| 知识卡 | `card-x-vision-pocket-model` | 断网也能跑的口袋小模型 | 端侧小模型（SLM）与本地隐私保护 | `造物台·对照实验` |
| 知识卡 | `card-x-vision-verifiable-rl` | 靠自己验算进化的推理大脑 | 可验证奖励强化学习与深度推理 | `造物台·写考卷` |
| 知识卡 | `card-x-vision-living-sim` | 有记忆和性格的微缩模拟镇 | 生成式社会沙盘与风险彩排（模拟非证据） | `练习场` |
| 知识卡 | `card-x-vision-human-edge` | AI 越强人哪三样本事越贵 | 发现真问题眼光、品味判断与真人信任 | `造物台·拼提示词` |
| 微讲堂 | `lec-ai-frontier-horizons` | 今天最前沿的 AI 正在改变哪些真事 | 串联全部 8 张 `card-x-vision-*` 前沿启发卡 | `造物台·拼提示词` / `造物台·造原型` / `练习场` |

---

## 3. 与 Track B / Track C 的跨轨道契约对齐

### 3.1 反黑盒代码导读接口（Track B 实现 / Track C 接入）
- **端点**：`POST /build/explain-code`（兼容挂载 `/api/tutor/build/explain-code` 与 `/v1/tutor/build/explain-code`）
- **请求字段**：`project_id?`、`track` (`junior | senior`)、`html` (`<= 60000` chars)、`focus_hint?`
- **响应字段**：`summary`（一句话人话总结）、`key_blocks`（3–5 组 `{ label, snippet, plain_explanation }`）、`prediction_challenge`（`{ question, target_variable, verify_tip }`）、`ghostwrite_refused`（若请求试图代写完整作业/完整可交源码则置为 `true` 并仅给苏格拉底追问）。
- **教研联动**：与 Track A 的 `card-x-vibe-explain-code`、`lec-ai-vibe-coding`（第 3 幕）和 `range-ai-blackbox-logic` 形成「概念学习 → 造物台实战导读 → 故障靶场抓逻辑 Bug」闭环。

### 3.2 第 7 支柱语料与前端画廊联动
- **第 7 支柱 `frontier_ai_horizons`**：`tutor/corpus/pedagogy-biz-corpus.json` 新增 18 条前沿 AI 与 Vibe Coding 锚点（`91 -> 109`），覆盖 Software 2.0 / Vibe Coding、Vibe-to-Verify、Test-Time Compute、World Models、AI for Science、Multi-Agent & MCP、Edge SLM、Generative Agents 与 OWASP LLM01 Prompt Injection。
- **前端第 ① 站前沿灵感画廊**：`WorkbenchPage.tsx` 直接筛选 `content/cards` 中 `domain === "vision"` 且包含当前 `track` 的卡片渲染横向启发画廊，点击可预览三段式内容并一键跳转造物台或对应微讲堂 `lec-ai-frontier-horizons`。

---

## 4. 教研与契约自动化验收门禁

1. **Schema 与语义硬门禁**：`python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit` 必须输出 **185/185 全绿、0 报错**，包含：
   - 卡片 `title <= 16` 字、`summary <= 50` 字、`body_md` 去空白 `<= 300` 字且段落数 `<= 4`、`do_it.tool` 为 8 规范名（或合法双步组合）；
   - 微讲堂 3 幕齐全、每幕 `narration` 去空白 `<= 120` 字、`check.pass_signal` 不预设好坏结果；
   - 靶场 `hint_ladder_id` 合法有效，可选字段 `fault_type` 不引入越界枚举值；
   - 全仓禁止 `tts_text`、`try_it`、`practice_transcript` 与磁盘 `status: "published"`。
2. **全仓引用完整性与 0 孤岛校验**：185 份资产的全部 `related_cards`、`range_id`、`lecture_id`、`hint_ladder_id` 100% 命中真实资产 ID；全部 20 张新增知识卡均具备出边与入边（0 孤岛）。
3. **启蒙档零黑话审计**：全部 `tracks` 含 `"junior"` 的卡片、讲堂、靶场全文 100% 零命中 `JUNIOR_JARGON_BLOCKLIST`。
4. **写隔离校验**：`git diff --name-only main` 100% 仅包含 `docs/d11-ai-enlightenment-vibe-frontier.md` 与 `content/` 下变更文件。
