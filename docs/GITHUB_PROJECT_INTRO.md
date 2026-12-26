# ArkheCamp (源点少年) · GitHub repository and release notes kit

> **Positioning summary**: ArkheCamp helps learners master AI fundamentals and basic business skills through hands-on practice, using AI to build, test, and refine their own business project ideas. The platform pairs online coursework and browser labs with background review from a PhD-led human mentor team. It primarily serves our hybrid online-offline Arkhe Youth Incubator Camp (ages 9–15) and also runs remotely for adult learners (18+) across remote AI teaching and practice, overseas AI education, One-Person Company (OPC) business coaching, and cross-border business advisory. The software is MIT open source; consultations, messaging, live calls, and meetings with the human business and AI mentor team are separate paid services.

## Repositories and video links

- **ArkheCamp (源点少年)**: https://github.com/jiangweiken22-cmd/arkhe-camp
- **Playable Knowledge Mini-Game · Transformer Kingdom (5 Worlds, zero-install offline HTML, `en` / `zh-CN`)**: https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html
  - Direct World links (ZH): `?world=1&lang=zh-CN` .. `?world=5&lang=zh-CN`
  - Direct World links (EN): `?world=1&lang=en` .. `?world=5&lang=en`
- **Playable 3D Knowledge Mini-Game · Spark Hearth: Moving Word-Castle (`Three.js r187`, `885.8 KiB` single offline HTML, 3 chapters + 8-lab Codex, `en` / `zh-CN`)**:
  - Standalone Demo Page: https://jiangweiken22-cmd.github.io/spark-hearth/
  - Standalone GitHub Repo: https://github.com/jiangweiken22-cmd/spark-hearth
  - ArkheCamp Built-in Page: https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html
  - Direct links: `?chapter=1..3&lang=zh-CN|en` · `?codex=1&lang=zh-CN|en`
- **Online bilingual video player (GitHub Pages)**: https://jiangweiken22-cmd.github.io/arkhe-camp/
  - English walkthrough (`07:55`): https://jiangweiken22-cmd.github.io/arkhe-camp/?lang=en
  - 中文功能演示 (`07:30`): https://jiangweiken22-cmd.github.io/arkhe-camp/?lang=zh
- **Release `v1.0.0` and 1080p MP4 assets**: https://github.com/jiangweiken22-cmd/arkhe-camp/releases/tag/v1.0.0
  - English 1080p MP4 (`07:55`, `88 MB`): https://github.com/jiangweiken22-cmd/arkhe-camp/releases/download/v1.0.0/ArkheCamp-Overview-EN.mp4
  - 中文 1080p MP4 (`07:30`, `69 MB`): https://github.com/jiangweiken22-cmd/arkhe-camp/releases/download/v1.0.0/ArkheCamp-Overview-ZH.mp4
- **Social preview image (`1280×640`)**: `docs/media/social-preview.png`
- **ArkheOS (源策)**: https://github.com/jiangweiken22-cmd/arkhe-os
- **ArkheCoplay (源创)**: https://github.com/jiangweiken22-cmd/arkhe-coplay

---

## Knowledge Mini-Game · Transformer Kingdom (5 Worlds) / 知识小游戏：Transformer 王国大冒险

- **English**: **Transformer Kingdom** is an original 16-bit pixel-platformer knowledge mini-game (`MIT` license) designed for learners aged 9-12 as well as teens and adults. It runs zero-install and zero-network on GitHub Pages ([Play Full 5-World Map](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?lang=en)) and embeds inside ArkheCamp's AI Enlightenment Hub, 1,060-course Catalog, and Immersive Classroom via `?world=1..5` deep links. Across 5 gameplay modes, learners trace the complete inference path from raw text to output token with 5 in-modal principle sandbox toys, live next-step `? Help` hints, mistake diagnosis linked to a 5-stage Codex, 3-star ratings, mobile portrait support (`390×844`), and a full-pipeline animated replay.
- **中文**：**Transformer 王国大冒险** 是一款原创 16-bit 像素闯关知识小游戏（`MIT` 协议），覆盖 9-12 岁小学段及青少年与成人学习者。支持 GitHub Pages 零安装离线试玩（[进入 5 大世界地图](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?lang=zh-CN)），并在 ArkheCamp 的 AI 启蒙中心、1,060 门课程目录与沉浸课堂中按 `?world=1..5` 直达关卡。游戏通过 5 种闯关玩法完整串讲从原始文本到输出词元的推理过程，内置 5 个课前原理小玩具、实时 `? 提示`、5 阶段图鉴错因诊断、三星通关冷知识与全链路动画回放。

### 5-World Curriculum Mapping / 5 大世界课程锚点

| World | Gameplay Mode / 闯关玩法 | Transformer Concept / 核心原理 | Course Anchors | Direct Play Link |
| :--- | :--- | :--- | :--- | :--- |
| **World 1** | Brick-bonk BPE merger + 2D semantic starfield (`King - Man + Woman = Queen`, `Tokyo - Japan + France = Paris` / `东京 - 日本 + 法国 = 巴黎`) | BPE subword tokenization & semantic vector arithmetic / 子词合并与词向量加减 | `REQ-01-001`, `LAB-01-001..004`, `KNW-03-003` | [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=1&lang=en) · [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=1&lang=zh-CN) |
| **World 2** | Clocktower RoPE gear puzzle + collision radar + relative-distance shift + 32K extrapolation | Rotary Position Embedding & astrolabe dial (`Dog bites man` vs `Man bites dog`) / 旋转位置编码与长上下文外推 | `SEM-03-008`, `REQ-02-002` | [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=2&lang=en) · [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=2&lang=zh-CN) |
| **World 3** | Dual-head spotlight stage + Softmax 100% battery conservation + Causal Mask glass shield + Act 3 polysemy "Apple" boss | Multi-head attention, causal masking & context disambiguation (`咬一口红苹果很甜，再打开苹果 -> 手机`) / 多头注意力与上下文消歧 | `REQ-02-001`, `SEM-03-004`, `KNW-01-018` | [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=3&lang=en) · [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=3&lang=zh-CN) |
| **World 4** | Underground `+x` residual bypass pipes + RMSNorm lamps + live 3-layer oscilloscope + FFN bookshelf (`[Paris]`) + Act 2 KV-Cache GQA 4:1 piston vs sliding-window memory loss | Residual connections, RMSNorm, FFN lookup & GQA KV-Cache compression / 残差连接、归一化、前馈知识检索与显存权衡 | `REQ-02-002`, `REQ-04-004`, `LAB-01-006`, `SEM-03-002`, `SEM-02-010` | [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=4&lang=en) · [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=4&lang=zh-CN) |
| **World 5** | Speculative decoding relay (`1B` draft + `70B` parallel verify scan), `Beam=3` parallel pipes, live 4-bar Softmax chart with `Top-p 90%` cutoff gate, `5-1` / `5-2` tracks | Sampling Temperature, nucleus (`Top-p`) cutoff, beam search & speculative decoding / 温度核采样、束搜索与投机解码 | `REQ-01-002`, `LAB-01-005` | [EN](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=5&lang=en) · [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/transformer-kingdom.html?world=5&lang=zh-CN) |

### Gameplay Screenshots / 实机画面图集

#### Gallery A: Overworld, Interactive Toys & Worlds 1-2

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-01-overworld.jpg" alt="5-Island Transformer Kingdom Overworld Map" width="100%" />
      <p><strong>1. Overworld Map / 五岛大地图</strong><br /><sub>5 worlds with 3-star ratings, stone bridges, waterfall, sailboat, and <code>START HERE!</code> guide.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-02-widgets.jpg" alt="Interactive In-Modal Principle Toys" width="100%" />
      <p><strong>2. Interactive Principle Toys / 交互原理小玩具</strong><br /><sub>Temperature + <code>Top-p 90%</code> slider toy and clickable Flashlight Attention toy for ages 9-12.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-03-world1-nebula.jpg" alt="World 1 Act 2 Semantic Vector Starfield" width="100%" />
      <p><strong>3. World 1 Act 2: Semantic Starfield / 语义向量星空</strong><br /><sub>2D vector arithmetic (<code>Tokyo - Japan + France = Paris</code> / <code>东京 - 日本 + 法国 = 巴黎</code>).</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-04-world2-clocktower.jpg" alt="World 2 Clocktower RoPE Gears and Collision Radar" width="100%" />
      <p><strong>4. World 2: Clocktower RoPE Gears / 钟楼旋转齿轮</strong><br /><sub>RoPE gears, collision radar, and astrolabe dial contrasting <code>Dog bites man</code> vs <code>Man bites dog</code>.</sub></p>
    </td>
  </tr>
</table>

#### Gallery B: Worlds 3-5, Mobile & 3-Star Mastery

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-05-world3-apple-boss.jpg" alt="World 3 Act 3 Boss Polysemy Apple Disambiguation" width="100%" />
      <p><strong>5. World 3 Boss: Polysemy "Apple" / 多义词“苹果”消歧</strong><br /><sub>Dual spotlight cones and Causal Mask glass shield resolving <code>咬一口红苹果很甜，再打开苹果 -&gt; 手机</code>.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-06-world4-cavern.jpg" alt="World 4 Crystal Residual Cavern and KV-Cache" width="100%" />
      <p><strong>6. World 4: Residual Cavern &amp; KV-Cache / 残差洞窟与显存压缩</strong><br /><sub><code>+x</code> bypass pipes, RMSNorm lamps, FFN bookshelf <code>[Paris]</code>, live 3-layer oscilloscope, and GQA 4:1 piston.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="media/game-tk-07-world5-castle.jpg" alt="World 5 Multi-Biome Decoding Castle Sprint" width="100%" />
      <p><strong>7. World 5: Decoding Castle Sprint / 解码城堡冲刺</strong><br /><sub><code>Beam=3</code> pipes, <code>70B</code> parallel verify scan, live 4-bar Softmax chart with <code>Top-p 90%</code> gate, <code>5-1</code> / <code>5-2</code> tracks.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="media/game-tk-08-mobile-stars.jpg" alt="Responsive 390x844 Mobile Portrait Overworld and 3-Star Victory Modal" width="100%" />
      <p><strong>8. Mobile (<code>390×844</code>) &amp; 3-Star Victory / 手机竖屏与三星通关</strong><br /><sub>Portrait overworld paired with the 3-star victory modal and AI Doctor secret fact.</sub></p>
    </td>
  </tr>
</table>

---

## 3D Knowledge Mini-Game · Spark Hearth: Moving Word-Castle / 3D 知识小游戏：星火字堡：移动炉心城堡

- **English**: ***Spark Hearth: Moving Word-Castle*** (`MIT` license, `885.8 KiB` single offline HTML with vendored `Three.js r187`) complements *Transformer Kingdom* with 3 playable 3D chapters and an 8-station interactive LLM Codex. Chapter 1 (`?chapter=1`, Hungry Castle) traces tokenization, positional door numbers, golden attention scent beams, the FFN Boiler House, residual steel beams, 3-story stacking, and cloud-sea Softmax Star Rings. Chapter 2 (`?chapter=2`, Two-Apples Mystery) adds polysemy disambiguation, a live Position Scramble toggle, and a Causal Mask future fog wall. Chapter 3 (`?chapter=3`, Runaway Furnace & Word Relay) features a live Furnace Temperature dial contrasting `T=1.8` hallucinations with `T=0.7` balanced rings, followed by an Autoregressive Word Relay in the Aurora Finale. Players can toggle Story/Pro terminology at any time and explore all 8 interactive LLM labs in the Codex (`?codex=1`). Links: [Standalone Demo Page](https://jiangweiken22-cmd.github.io/spark-hearth/) · [Standalone Repo](https://github.com/jiangweiken22-cmd/spark-hearth) · [ArkheCamp Built-in (EN)](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=en) · [中文](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=zh-CN).
- **中文**：**《星火字堡：移动炉心城堡》**（`MIT` 协议，内嵌 `Three.js r187` 的 `885.8 KiB` 离线单文件 HTML）与《Transformer 王国大冒险》互补，提供 3 幕递进 3D 剧情与 8 站交互式大模型原理图鉴。第 1 幕（`?chapter=1`，饥饿的城堡）串联门牌号位置编码、金色香味丝带自注意力、中央锅炉房 FFN、残差钢梁、三层叠楼与云海 Softmax 星环；第 2 幕（`?chapter=2`，真假苹果大迷案）加入一词多义消歧、位置编码打乱开关与未来迷雾墙因果遮罩；第 3 幕（`?chapter=3`，失控的炉温）配备实时炉温旋钮演示 `T=1.8` 过热幻觉与 `T=0.7` 稳态星环，并在极光终章支持自回归长句接力。全流程支持故事/专业双模式切换与 8 站图鉴动手小实验（`?codex=1`）。入口：[独立 Demo 主页](https://jiangweiken22-cmd.github.io/spark-hearth/) · [独立仓库](https://github.com/jiangweiken22-cmd/spark-hearth) · [ArkheCamp 内置中文](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=zh-CN) · [English](https://jiangweiken22-cmd.github.io/arkhe-camp/spark-hearth.html?lang=en)。

### 3D Gameplay Screenshots / 3D 实机画面图集

<table>
  <tr>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-01-title.jpg" alt="Spark Hearth 3D title scene with 3-chapter picker" width="100%" />
      <p><strong>1. Title &amp; 3-Chapter Picker / 开场与 3 幕选关</strong><br /><sub>Pick Ch 1-3, toggle Story/Pro terms, or launch the 8-Station Codex directly.</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-02-ground-attention.jpg" alt="Chapter 2 Two-Apples Mystery with Causal Mask fog wall and golden attention beams" width="100%" />
      <p><strong>2. Ch 2: Causal Mask / 因果遮罩与注意力</strong><br /><sub>Future fog wall blocks lookahead while golden scent beams disambiguate Apple.</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-05-ch3-hot-temp.jpg" alt="Chapter 3 Runaway Furnace at T=1.8 showing hallucination probabilities" width="100%" />
      <p><strong>3. Ch 3: Runaway Temp (<code>T=1.8</code>) / 失控炉温幻觉</strong><br /><sub>High temperature flattens Star Ring probabilities and sparks hallucinations.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-03-flight-rings.jpg" alt="Chapter 3 balanced furnace temperature T=0.7 cloud-sea Softmax star rings" width="100%" />
      <p><strong>4. Ch 3: Balanced Temp (<code>T=0.7</code>) / 降温稳态星环</strong><br /><sub>Dialing temperature down restores sharp cloud-sea Softmax Star Rings.</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-04-aurora-finale.jpg" alt="Aurora finale with autoregressive word relay" width="100%" />
      <p><strong>5. Finale &amp; Word Relay / 极光终章与自回归接力</strong><br /><sub>Appends each predicted token back to the prompt to continue generating.</sub></p>
    </td>
    <td width="33.3%" valign="top">
      <img src="media/game-sh-06-codex-labs.jpg" alt="8-Station Interactive LLM Codex modal with hands-on labs" width="100%" />
      <p><strong>6. 8-Station Codex / 8 站交互式大模型图鉴</strong><br /><sub>Eight interactive mini-labs covering tokenization through autoregressive relay.</sub></p>
    </td>
  </tr>
</table>

---

## 1. GitHub repository "About" description

### English (`176 chars`, `< 200 chars`)
```text
Bilingual (EN/ZH) AI & business workbench: 1,060+ courses, 9 zero-API AI labs, 2 Transformer mini-games (2D + 3D), DeepTutor + OpenMAIC, open community & PhD-led mentors (MIT).
```

### 简体中文 (`113 chars`)
```text
中英双语 AI 与商业实操工作台（MIT）：1,060+ 课程、9 个零 API 实验室、2 款 Transformer 知识小游戏（2D+3D）、DeepTutor + OpenMAIC、开源共学社区与博士背景真人导师后台。
```

---

## 2. GitHub topics (20 tags)

```text
ai-education, edtech, socratic-tutor, project-based-learning, bilingual, ai-literacy, business-validation, entrepreneurship, pocketbase, react, typescript, excalidraw, yjs, webrtc, human-in-the-loop, rag, self-hosted, youth-incubator, adult-learning, arkhe-ecosystem
```

---

## 3. Social preview card copy (1280×640 OG image text)

### English
- **Eyebrow**: `ARKHE SUITE · PART 2 · MIT OPEN SOURCE`
- **Headline**: `Learn AI and Business Fundamentals by Building Your Own Project`
- **Subhead**: `Online Coursework + PhD-Led Human Mentors · Hybrid Arkhe Youth Incubator Camp and Remote Adult Learners · 40 Bilingual Lessons · 4 Browser AI Labs · 26 Open Fault Ranges · No Auto-TTS · 72h QR Receipts`
- **Footer**: `ArkheCamp · MIT Open-Source Workbench + Paid Human Business and AI Mentor Services`

### 中文
- **眉标**：`ARKHE 系列项目 · 第二部分 · MIT 开源`
- **主标题**：`学习 AI 与基础商业知识，在动手实践中打磨自己的商业项目想法`
- **副标题**：`线上课程 + 博士背景真人导师后台指导 · 服务线上线下 Arkhe Youth 孵化营与远程成人学习者 · 40 节双语课 · 4 个 AI 实验室 · 26 个开放排错靶场 · 72h 扫码回执`
- **底部**：`源点少年 ArkheCamp · MIT 开源软件平台 + 付费真人商业与 AI 导师服务`

---

## 4. Community announcements

### 4.1 Show HN (Hacker News)
**Title:** `Show HN: ArkheCamp: Open-source bilingual AI and business learning workbench with browser AI labs and QR validation`

**Body:**
> Hi HN,
>
> We open-sourced ArkheCamp (MIT), a bilingual (English/Chinese) learning workbench where students study AI fundamentals and basic business validation by building and testing their own project ideas.
>
> The software pairs online coursework with background review from a PhD-led human mentor team. We built it primarily for our hybrid online-offline Arkhe Youth Incubator Camp (ages 9–15), and it also runs remotely for 18+ adult learners across remote AI courses, overseas bilingual training, One-Person Company (OPC) business coaching, and cross-border business advisory.
>
> Technical and instructional structure:
> - **40 linear bilingual lessons (`EN` / `中文`)** across Track A (9–11), Track B (12–15), and Adult Builder Studio (18+, open birth years `1920–2025`), backed by 306 structured bilingual teaching assets.
> - **4 deterministic browser AI labs** (Tokenizer and Softmax, Self-Attention Spotlight, Embedding and RAG refusal gate, Fast vs. Slow Reasoning and Diffusion Denoising), 20 AI domain reference cards, and a 5-stage build roadmap.
> - **5-line spec Build Bench, Code X-Ray, and fault ranges**: learners write a 5-line specification before generating a prototype in an offline isolated sandbox, inspect the HTML/CSS/JS layers with a variable-change prediction question, and work through 26 open fault ranges (28 on disk) and 42 interactive lectures (40 open by default).
> - **Six-station business validation**: Socratic tutor grounded in 150 management and pedagogy references (declines direct assignment writing), 5-level skeptical customer simulator with database checks preventing simulated chats from being saved as proof, 72-hour login-free mobile QR receipts (`/receipt/:token`), 1-on-1 user twins restricted to verified interview quotes (replies `"You need to ask the real person"` when asked about unrecorded topics), pre-test forecast locking (`HTTP 409`), a 12-persona pricing sandbox, and a Business Model Canvas.
> - **Collaboration and Mentor Desk**: `Excalidraw + Yjs` shared whiteboard (3 templates, Mentor Guide View, sketch export to Build Bench), 2–4 person `WebRTC` voice and screen-share rooms via 6-character invite codes, `capabilities.tts: false` across the platform, claim-locked mentor queue, in-app `mentor_messages`, and a 264-case human-reviewed curriculum audit.
>
> **Known limitations**: Live WebRTC voice calls and screen sharing are implemented, while asynchronous recorded voice notes are omitted; `26` of `28` fault ranges and `40` of `42` lectures on disk open in the default seed (`2` each stay in `reviewed` status for the mentor approval gate); mentors currently join student whiteboards using the 6-character room code. Starts locally with zero API keys via `./server/dev-up.sh`, or remotely via `cp deploy/.env.remote.example .env`. The codebase is MIT open source (https://github.com/jiangweiken22-cmd/arkhe-camp); consultations, messages, live calls, and meetings with the human business and AI mentor team are separate paid services.

### 4.2 Reddit (`r/edtech`, `r/selfhosted`, `r/opensource`, `r/LocalLLaMA`)
**Title:** `[Open Source / MIT] ArkheCamp: Bilingual hands-on AI and business workbench (40 lessons, 4 browser AI labs, 26 open fault ranges, 72h QR receipts)`

**Body:**
> We released ArkheCamp under the MIT License. It is the online teaching workbench built for our hybrid online-offline Arkhe Youth Incubator Camp (ages 9–15), and it also runs remotely for 18+ adult learners across remote AI teaching, overseas bilingual courses, OPC solo-founder coaching, and cross-border business advisory.
>
> **Purpose**: Help learners study AI mechanisms and basic business validation hands-on while building and testing their own business project ideas.
>
> **Included modules**:
> 1. **Online workbench and Mentor Desk**: Claim-locked shared mentor queue sorted by stuck score, in-app written mentor guidance, 264-case curriculum audit, and no failure alarms on student screens.
> 2. **4 browser AI labs**, 20 AI domain cards, 26 open (28 on disk) prompt/model fault ranges, and an offline sandboxed Build Bench with Code X-Ray.
> 3. **Six-station business validation**: Socratic guidance (150 reference sources), 5-level skeptical customer interview simulator, 72-hour login-free mobile QR receipts, 1-on-1 grounded user twins, locked forecasts, 12-persona pricing sandbox, and Business Model Canvas.
> 4. **Live collaboration**: `Excalidraw + Yjs` multiplayer whiteboard and 2–4 person WebRTC real-time voice and screen-share rooms (`capabilities.tts: false`, no asynchronous voice-message bubbles).
>
> Starts locally with no API keys required (`./server/dev-up.sh`). Repository: https://github.com/jiangweiken22-cmd/arkhe-camp. The software is free under the MIT License; consultations, messages, live calls, and coaching meetings with our PhD-led human business and AI mentor team are separate paid services.

### 4.3 Product Hunt
- **Tagline (`59 chars`)**: `Bilingual AI and business project studio with PhD mentors.`
- **Maker comment**:
  > ArkheCamp (源点少年) helps learners study AI fundamentals and practical business basics through hands-on work so they can build, test, and refine their own business project ideas. It combines online coursework and browser labs with background review from a PhD-led human mentor team, serving our hybrid Arkhe Youth Incubator Camp as well as remote 18+ adult learners (remote AI teaching, overseas bilingual programs, OPC coaching, and cross-border advisory). The repo includes 40 bilingual lessons (`EN` / `中文`) across 306 assets, 4 browser AI labs, 26 open (28 on disk) fault ranges, a 5-line spec offline Build Bench with Code X-Ray, shared Excalidraw+Yjs whiteboards, WebRTC voice and screen-share rooms, disabled auto-TTS, and 72-hour login-free QR receipts. The platform is MIT open source to self-host; consultations, messages, live calls, and meetings with our human business and AI mentor team are offered as separate paid services.

### 4.4 中文开发者社区介绍帖
**标题：** `开源「源点少年 · ArkheCamp」（MIT）：AI 与基础商业实操教学工作台，结合线上实验室与博士背景真人导师后台指导`

**正文要点：**
- **项目定位**：帮助学习者掌握 AI 基础原理与入门商业知识，并在动手实践中借助 AI 构建、测试与完善自己的商业项目想法。
- **教学形态与适用范围**：
  - 核心形态：线上互动课程与实验 + 博士背景真人导师后台批改指导；
  - 主力场景：服务线上线下结合的 Arkhe Youth 孵化营（9–15 岁两条青少年学习路线）；
  - 远程成人场景：开放 18+ 成人自助注册（出生年份 `1920–2025`），可用于远程 AI 教学与实践、AI 教育出海、OPC（一人公司）商业辅导与跨境商业咨询。
- **核心模块**：
  1. **40 节三轨双语线性课表**（9–11 岁 12 节 / 12–15 岁 16 节 / 18+ 成人实战 12 节）与 306 份结构化双语教学材料，支持顶栏实时中英切换。
  2. **4 个浏览器 AI 原理实验室**（分词与采样概率、自注意力权重、向量检索与拒答门禁、快慢推理与扩散去噪）、20 项 AI 领域参考卡与 5 阶段动手路线图。
  3. **5 行规格沙盒造物台与代码结构透视（Code X-Ray）**，配套 26 个默认开放（磁盘共 28 个）排错靶场与 42 节互动讲义（默认开放 40 节）。
  4. **六站商业项目验证流程**：关联 150 条经管教研文献的引导式提问（不代写方案）、5 档戒备度客户访谈演练（数据库层隔离模拟对话与真实证据）、72 小时免登录手机扫码回执、仅依据真实访谈记录回答的一对一受访者分身、实测前锁定预测值与 12 人定价沙盘、商业模式画布及九域能力雷达作品集。
  5. **多人协作与导师后台**：`Excalidraw + Yjs` 实时协作白板（3 套模板、导师带看批注、草图导出至造物台）、2–4 人小队 WebRTC 实时语音与屏幕共享房间（关闭自动语音朗读 `tts: false`，不设异步短语音条）、防撞单共享队列、站内定向文字留言与 264 题回归评测人工审定门禁。
- **开源协议与付费服务范围**：软件代码与 306 份双语教学材料按 MIT 协议免费开源；平台背后的博士背景真人商业导师与 AI 导师团队支持咨询、留言、线上连线与专题会议，相关真人导师服务属于单独付费项目。
- **本机启动**：`./server/dev-up.sh`（无需配置 API 密钥即可离线启动；仓库地址：https://github.com/jiangweiken22-cmd/arkhe-camp）。

### 4.5 公众号介绍文章提纲
- **备选标题**：
  1. 《开源源点少年 ArkheCamp：服务 Arkhe Youth 孵化营与远程成人的 AI 及商业实操工作台》
  2. 《从浏览器 AI 实验室到 72 小时线下扫码回执：我们如何设计这套开源双语教学系统》
- **段落结构**：
  1. 项目背景与定位：帮助学习者掌握 AI 原理与基础商业知识，在动手实践中用 AI 构建和验证自己的商业项目想法。
  2. 教学协同方式：线上互动工作台配合博士背景真人导师后台跟进，主要服务线上线下结合的 Arkhe Youth 孵化营。
  3. 模块说明：双栏工作台、40 节双语课表、4 个浏览器算法实验室、沙盒造物台与排错靶场、72h 手机扫码回执与 12 人定价沙盘、多人协作白板与 WebRTC 房间。
  4. 远程成人使用场景与收费边界：支持远程 AI 教学与实践、AI 教育出海、OPC 商业辅导与跨境商业咨询；软件平台按 MIT 协议免费开源，真人商业与 AI 导师团队的咨询、留言、连线与会议为付费服务。
  5. 当前限制说明与 Arkhe 系列项目衔接（[ArkheOS](https://github.com/jiangweiken22-cmd/arkhe-os) -> [ArkheCamp](https://github.com/jiangweiken22-cmd/arkhe-camp) -> [ArkheCoplay](https://github.com/jiangweiken22-cmd/arkhe-coplay)）。

---

## 5. GitHub release notes template

```markdown
## ArkheCamp (源点少年) · Release v1.0.0

### Included modules
- **Hands-on AI and business workbench**: Helps learners study AI fundamentals and foundational business concepts through project work, pairing online coursework with a PhD-led human mentor team for the hybrid Arkhe Youth Incubator Camp and remote 18+ adult learners.
- **40 bilingual lessons and 306 assets (`EN` / `中文`)**: Track A (Ages 9–11, 12 lessons), Track B (Ages 12–15, 16 lessons), and Adult Builder Studio 18+ (12 lessons, birth years `1920–2025`), with concept diagrams, lab links, checklists, and quizzes.
- **4 browser AI labs, sandboxed Build Bench, and fault ranges**: Tokenizer and Softmax, Self-Attention Spotlight, Embedding and RAG refusal gate, Reasoning and Diffusion Denoising; 20 AI domain cards; 5-line spec builder + offline isolated sandbox + Code X-Ray; 26 open (28 on disk) fault ranges and 42 interactive lectures (40 open by default).
- **Six-station business validation**: Socratic tutor (150 research citations, no assignment writing), 5-level skeptical customer simulator, 72-hour login-free mobile QR receipts (`/receipt/:token`), 1-on-1 grounded user twins, locked forecasts (`HTTP 409`), 12-persona pricing sandbox, Business Model Canvas, and personal project portfolio.
- **Multiplayer whiteboard, team rooms, and Mentor Desk**: `Excalidraw + Yjs` whiteboard with 3 templates, Mentor Guide View, and one-click PNG export to Build Bench; 2–4 person WebRTC live voice and screen-share rooms via 6-character invite codes; claim-locked shared mentor queue, in-app `mentor_messages`, and 264-case human-reviewed curriculum audit.

### Product walkthrough videos (`v1.0.0`)
- **Online bilingual video player**: https://jiangweiken22-cmd.github.io/arkhe-camp/
- **English (`07:55`, `1920×1080`, `88 MB`)**:
  - Stream online: https://jiangweiken22-cmd.github.io/arkhe-camp/?lang=en
  - Download 1080p MP4: https://github.com/jiangweiken22-cmd/arkhe-camp/releases/download/v1.0.0/ArkheCamp-Overview-EN.mp4
- **中文 (`07:30`, `1920×1080`, `69 MB`)**:
  - 在线流式观看: https://jiangweiken22-cmd.github.io/arkhe-camp/?lang=zh
  - 下载 1080p MP4: https://github.com/jiangweiken22-cmd/arkhe-camp/releases/download/v1.0.0/ArkheCamp-Overview-ZH.mp4

### Known limitations
- Automatic AI text-to-speech is disabled (`capabilities.tts: false`).
- WebRTC live voice calls and screen sharing are implemented; asynchronous recorded voice notes are not included.
- `28` fault ranges and `42` interactive lectures exist on disk (`26` ranges and `40` lectures open by default; `2` each remain in `reviewed` state for human mentor approval).
- Mentors join student whiteboards via 6-character room invite codes (a direct button on Mentor Desk queue cards is planned).
- Software is MIT open source; consultations, messaging, live calls, and meetings with the human business and AI mentor team are separate paid services.

### Verification summary
- `validate_contracts.py --strict-audit` (`306/306` bilingual assets + `264/264` golden cases)
- `verify_cross_refs.py` (`0` dangling references / `0` orphan assets / `0` track gaps)
- `verify_pb_schema.py` (`21` PocketBase `0.40.6` collections + `12/12` rule checks)
- `tutor`: `npm run typecheck && npm run build && npm test && npm run rsi:iterate` (`264/264` golden + `4/4` CollabHub unit tests + draft audit)
- `web`: `npm run typecheck && npm run build`
- `scan_secrets.py` (`0` leaks across tracked files, `.env.example`, and `deploy/.env.remote.example`)

### Related Arkhe projects
- **ArkheOS (源策)**: https://github.com/jiangweiken22-cmd/arkhe-os
- **ArkheCamp (源点少年)**: https://github.com/jiangweiken22-cmd/arkhe-camp
- **ArkheCoplay (源创)**: https://github.com/jiangweiken22-cmd/arkhe-coplay
```
