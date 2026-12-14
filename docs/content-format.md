# 内容格式定义（content-format）

> Opus5.5，2026-12-13，D0。对应 `docs/plan.md` §2、§4、§7。
> 用途：Gemini-Neon 据此在 `contracts/` 写 JSON Schema；DeepSeek Flash 据此在 `content/` 写初稿；导师服务据此读内容。
> 本文所有 ```json 代码块都是合法 JSON，可以直接照抄成文件。自测：`python3 docs/check_json.py docs/content-format.md docs/station-2-spec.md`。

## 0. 通用约定

### 0.1 文件位置与命名

| 类型 | 目录 | 文件名 | `id` 格式 |
|---|---|---|---|
| 知识卡 | `content/cards/` | `<id>.json` | `card-s<站>-<英文短名>`；贯穿线卡用 `card-x-<英文短名>` |
| 量规 | `content/rubrics/` | `<id>.json` | `rubric-s<站>-<track>` |
| 作品模板 | `content/templates/` | `<id>.json` | `tpl-s<站>-<track>` |
| 提示阶梯 | `content/hints/` | `<id>.json` | `hints-s<站>-<track>` |
| 陪练角色卡 | `content/roles/` | `<id>.json` | `role-s<站>-<英文短名>` |
| 导师提示词 | `tutor/prompts/` | `<id>@<version>.md` | `prompt-<mode>`，如 `prompt-roleplay` |
| 黄金对话 | `tutor/golden/` | `<id>.json` | `gold-s<站>-<mode>-<两位序号>` |

- `id` 只用小写字母、数字、连字符，一旦发布不再改名。
- 提示词和黄金对话的目录归 Neon（`tutor/`），内容由 Opus5.5 提供。

### 0.2 公共字段（所有内容对象都有）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 见 0.1 |
| `type` | enum | 是 | `card` / `rubric` / `template` / `hints` / `role` / `golden` |
| `version` | string | 是 | 语义化版本 `主.次.修`。改了孩子看得到的文字升“修”，改结构或评分升“次” |
| `status` | enum | 是 | `draft`（初稿）/ `reviewed`（结构已审）/ `published`（真人导师审定，可上线）/ `archived` |
| `locale` | string | 是 | 目前固定 `zh-CN` |
| `updated_at` | string | 是 | ISO 日期，如 `2026-12-13` |
| `authors` | string[] | 是 | 如 `["deepseek-flash", "opus5.5"]` |
| `reviewed_by` | string[] | 否 | 审定发布的真人导师 |

只有 `status = published` 的内容会进入导师提示词和孩子界面。

**状态以 PocketBase 为准**（plan §4）：`content/` 里 JSON 文件的 `status` 只是导入时的初始值（最高 `reviewed`，文件里不写 `published`）。导入脚本把 JSON 写进 PocketBase 后，`draft → reviewed → published` 只能由真人导师在导师台“内容审定”页改，`reviewed_by` 由系统按操作人填写。重新导入同一 `id` 且 `version` 升高时，PocketBase 里的状态回到 `reviewed`，需要重新审定。

### 0.3 共用枚举

**`track`（档位）**：`junior`（9–12 岁，探险模式）/ `senior`（13–15 岁，工作室模式）。字段里写 `tracks: ["junior","senior"]` 表示两档通用。

**`station`（站）**：整数 1–6。1 发现问题，2 理解用户，3 原型，4 验证，5 算账，6 路演。

**`domain`（九个知识域）**：

| 值 | 中文 |
|---|---|
| `ai` | AI 知识 |
| `ai_tools` | AI 编程与工具 |
| `business` | 商业原理 |
| `market` | 市场与经济 |
| `strategy` | 战略 |
| `people` | 人力（分工、协作、沟通） |
| `business_plan` | 商业计划 |
| `aesthetics` | 审美与表达 |
| `vision` | 组织愿景 |

**`strand`（所属线）**：`main`（六站主线）/ `ai_thread`（AI 工具贯穿线）/ `aesthetics_thread`（审美与表达贯穿线）。

**`difficulty`**：`intro`（入门）/ `advanced`（进阶）。

**`evidence_type`（证据类型）**：

| 值 | 含义 | 算不算证据 |
|---|---|---|
| `quote` | 真人原话（文字，可由录音转写） | 算 |
| `audio` | 真人录音 | 算 |
| `photo` | 照片（现场、手写记录、用户试用） | 算 |
| `video` | 视频 | 算 |
| `file` | 文件（问卷导出、表格） | 算 |
| `link` | 链接（Demo、在线问卷） | 算 |
| `decision_summary` | Arkhe-OS 导出的决策摘要 | 算 |
| `practice_transcript` | 陪练对话记录 | **永远不算**。系统常量 `FORBIDDEN_EVIDENCE = ["practice_transcript"]`，任何量规都不能把它列为可接受证据 |

**`question_type`（孩子提问的类型，陪练复盘和裁判共用）**：

| 值 | 含义 | 例子 |
|---|---|---|
| `past_behavior` | 问过去发生的具体事 | “上次你忘带作业是哪天？后来怎么办的？” |
| `open` | 开放式，没有预设答案 | “说说你早上出门前都做些什么？” |
| `follow_up` | 顺着对方的话追问细节 | “你刚说‘很烦’，具体烦在哪？” |
| `closed` | 只能答是或否、选项 | “你每天都带水杯吗？” |
| `opinion` | 问看法、喜不喜欢 | “你觉得这个想法好吗？” |
| `future_hypothetical` | 问将来会不会、假如 | “如果有这个 App，你会用吗？” |
| `leading` | 诱导，问题里已经带了期望的答案 | “你是不是也觉得早上找东西特别浪费时间？” |
| `pitch` | 在推销自己的点子，不是在提问 | “我想做一个提醒书包的手环，它可以……” |

`past_behavior`、`open`、`follow_up` 算“好问题”；`opinion`、`future_hypothetical`、`leading`、`pitch` 算“坏问题”；`closed` 中性。

**`card_citation`（卡片引用写法）**：导师回复里引用知识卡统一写 `[[card:<id>]]`，如 `[[card:card-s2-mom-test]]`。前台把它渲染成可点开的卡片标签。裁判检查“讲解是否带出处”时只认这个写法。

---

## 1. 知识卡 `card`

一张卡讲一件事。理念是“AI 和本事都是用出来的”：讲解不超过一屏，后面必须紧跟“做一做”和“验一验”。导师选卡时只看 `title` + `summary`，所以摘要必须把这张卡讲什么说清楚。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `title` | string | 是 | ≤16 字 |
| `summary` | string | 是 | ≤50 字，一句话说清这张卡解决什么问题 |
| `domain` | enum | 是 | 九个知识域之一 |
| `strand` | enum | 是 | `main` / `ai_thread` / `aesthetics_thread` |
| `stations` | int[] | 是 | 适用的站，可多个 |
| `tracks` | enum[] | 是 | 适用档位 |
| `difficulty` | enum | 是 | `intro` / `advanced` |
| `read_minutes` | int | 是 | 1–3（只算讲解部分） |
| `body_md` | string | 是 | 讲解正文，Markdown，**不超过一屏**：≤300 字、≤4 段。junior 版每段 ≤3 句，不用术语或术语后立刻解释 |
| `key_points` | string[] | 是 | 1–3 条要点，作品集和导师复述用 |
| `do_it` | object | 是 | **做一做**：在自己项目上马上动手的一步，见下表 |
| `check_it` | object | 是 | **验一验**：怎么判断做对了，见下表 |
| `example` | object | 否 | `{ "bad": "...", "good": "..." }`，一对反例和正例，话题不能是孩子常见的示例项目 |
| `h5p_ref` | string | 否 | 互动题文件路径 |
| `related_cards` | string[] | 否 | 相关卡 `id` |
| `stuck_point_ids` | string[] | 否 | 这张卡能解决哪些卡点（对应提示阶梯里的 `stuck_points[].id`） |

`do_it` 对象：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `text` | string | 是 | ≤60 字，祈使句，必须落在孩子自己的项目上（“把你的……”），不是练习题 |
| `produces` | string | 是 | 做完留下什么，最好能落进作品画布的某个区块，如“改好的访谈问题” |
| `target_section_id` | string | 否 | 产出对应的模板区块 `id`，前台据此提供“去做”跳转 |
| `tool` | string \| null | 是 | 要打开的工具。`domain` 为 `ai` 或 `ai_tools`、或 `strand` 为 `ai_thread` 的卡**必须非空**，要求孩子真的打开工具用一次；其他卡可为 `null`。工作台内的 AI 工具只用下列规范名（见 `d6-upgrade-spec.md` D 节）：`造物台·拼提示词`、`造物台·对照实验`、`造物台·造原型`、`造物台·写考卷`、`造物台·工具卡`（仅 senior）、`语音转文字`、`看图模型`、`练习场`（在练习场和陪练角色先预演一次，再找真人；具体角色写在 `do_it.text` 里）。不得写工作台外需要注册账号的工具，也不写“AI 对话工具”（工作台不提供开放聊天） |
| `minutes` | int | 是 | 预计用时，1–15 |

`check_it` 对象：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `method` | enum | 是 | `real_person`（找真人试）/ `data`（看数据）/ `rubric`（对照量规） |
| `text` | string | 是 | ≤60 字，怎么验 |
| `pass_signal` | string | 是 | 看到什么就算做对了，要具体、可观察。必须遵守下面的三条硬规则 |
| `rubric_dimension_ids` | string[] | 否 | `method = rubric` 时必填：对照哪几个量规维度 |

**验一验三条硬规则**（2026-12-14 起生效，内容审定页按此退回）：

1. **不预设结果**。`pass_signal` 只检查三件事：有没有真的去查、记录是否诚实、下一步是否跟着证据走。不检查结果是好是坏。孩子拿到和预期相反的真实结果，也必须能过关。
   - 错：“利润是正数”“不熟的人完成率更低”“复算结果和 AI 一致”“查证结果和 AI 的猜测不一样”“再调时不再报错”。
   - 对：“每一步算式都对得上；利润是负数时，写出你先改哪一项”“有差异写差异，没差异也照实写”“写下查证结果，印证或推翻都算”。
   - 写法提示：凡是带“更高、更低、一致、不一样、正数、不再、至少 N 条成功”的过线条件，要么改成双分支（“是……；否则写出……”），要么改成只检查记录本身。
2. **练习场和模拟不能代替真人**。`method = real_person` 的验一验，不允许出现“或在练习场”“或找 AI 角色”“或问分身”这类选项。练习场可以出现在 `do_it` 里当预演。
3. **能被第三方复核**。`pass_signal` 描述的必须是导师拿到孩子的记录后能判断的东西（数字、原话、截图、记录条目），不能只是孩子或对方的主观感受。

**发布门槛**：缺 `do_it` 或 `check_it`、AI 类卡 `do_it.tool` 为空、`body_md` 超过 300 字的卡，导入脚本拒绝写入，内容审定页也不允许发布。没有朗读功能，不设朗读字段（plan §1.3）。

**完整示例：**

```json
{
  "id": "card-s2-mom-test",
  "type": "card",
  "version": "0.1.0",
  "status": "reviewed",
  "locale": "zh-CN",
  "updated_at": "2026-12-13",
  "authors": ["opus5.5"],
  "title": "别问“你会买吗”",
  "summary": "问将来和看法只能得到客气话，问过去发生过的具体事才能听到真话。",
  "domain": "market",
  "strand": "main",
  "stations": [2, 4],
  "tracks": ["junior", "senior"],
  "difficulty": "intro",
  "read_minutes": 2,
  "body_md": "大多数人不想让你难过。你问“你觉得我的点子好吗？”，他们会说“好呀”。这不是真话，是客气话。\n\n真话藏在过去发生过的事情里。比如不问“你会买自动早餐机吗？”，而是问“上周你有几天没吃早餐？那几天怎么了？”。\n\n对方真的为这件事花过时间、花过钱、想过办法，才说明这个问题是真的。",
  "key_points": [
    "问看法、问将来，只能听到客气话",
    "问过去的具体经历，才能听到真话",
    "对方为这件事花过钱或花过时间，问题才是真的"
  ],
  "do_it": {
    "text": "把你准备的访谈问题里每一句“你会不会……”“你觉得……”，改成问对方上一次的真实经历。",
    "produces": "改好的访谈问题",
    "target_section_id": "questions",
    "tool": null,
    "minutes": 5
  },
  "check_it": {
    "method": "real_person",
    "text": "用改好的问题问 1 个真人，把他的回答一字不改记下来。",
    "pass_signal": "对方说出了一件真实发生过的事，有时间、有经过，而不是“好呀”“还行”。"
  },
  "example": {
    "bad": "如果有一台自动做早餐的机器，你会买吗？",
    "good": "上周你有几天没吃早餐？那几天早上是怎么回事？"
  },
  "related_cards": ["card-s2-follow-up", "card-s2-leading-question"],
  "stuck_point_ids": ["s2-bad-questions"]
}
```

---

## 2. 量规 `rubric`

每站 × 每档一份。每个维度分两块打分：**质量分**（做得好不好，0–3）和**证据分**（有没有真人证据撑着，0–2）。孩子不能只靠写得漂亮拿高分。

### 2.1 字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `station` | int | 是 | |
| `track` | enum | 是 | |
| `dimensions` | object[] | 是 | 3–5 个维度，见 2.2 |
| `pass_score` | number | 是 | 总分（0–100）达到多少算通过本站 |
| `upgrade_hint_score` | number | 否 | 仅 junior：达到多少分提示“试试工作室模式” |
| `display` | object | 是 | `{ "junior": "missing_evidence_only", "senior": "ai_estimate" }`，对应 plan §2.3 |

### 2.2 维度 `dimensions[]`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 维度英文短名，如 `real_quotes` |
| `name` | string | 是 | 孩子看得懂的名字 |
| `weight` | number | 是 | 本维度占总分的比例；所有维度加起来等于 1 |
| `evidence_weight` | number | 是 | 本维度里证据分的占比，0.3–0.6 |
| `quality_levels` | object[] | 是 | 4 档，`level` 依次 0、1、2、3，每档 `descriptor` 写清什么样子 |
| `evidence` | object | 是 | 见下 |
| `template_section_ids` | string[] | 是 | 这一维看作品模板里的哪几个区块 |
| `missing_hint` | object | 是 | `{ "junior": "...", "senior": "..." }`。证据不够时显示在“还缺的证据清单”里的一句话 |

`evidence` 对象：

| 字段 | 类型 | 说明 |
|---|---|---|
| `accepted_types` | evidence_type[] | 接受的证据类型，不能包含 `practice_transcript` |
| `levels` | object[] | 3 档，`level` 依次 0、1、2，每档 `descriptor` 写清要多少、什么样的证据 |

### 2.3 计分公式（导师服务和前台共用）

```
维度得分 = weight × 100 × [ (1 − evidence_weight) × 质量分/3 + evidence_weight × 证据分/2 ]
总分 = 所有维度得分之和（0–100，保留整数）
```

**完整示例**（为了示例简短，只放 1 个维度；真实量规见 `docs/station-2-spec.md` §3）：

```json
{
  "id": "rubric-s2-example",
  "type": "rubric",
  "version": "0.1.0",
  "status": "draft",
  "locale": "zh-CN",
  "updated_at": "2026-12-13",
  "authors": ["opus5.5"],
  "station": 2,
  "track": "junior",
  "pass_score": 60,
  "upgrade_hint_score": 85,
  "display": { "junior": "missing_evidence_only", "senior": "ai_estimate" },
  "dimensions": [
    {
      "id": "real_quotes",
      "name": "听到了真话",
      "weight": 1.0,
      "evidence_weight": 0.5,
      "quality_levels": [
        { "level": 0, "descriptor": "没有记下别人说的话，只写了自己的想法" },
        { "level": 1, "descriptor": "记下了话，但大多是“好呀”“不错”这类客气话" },
        { "level": 2, "descriptor": "至少有 3 句讲到对方真实经历的原话" },
        { "level": 3, "descriptor": "每个人都有讲真实经历的原话，并且能看出对方真的为这件事烦恼过" }
      ],
      "evidence": {
        "accepted_types": ["quote", "audio", "photo"],
        "levels": [
          { "level": 0, "descriptor": "没有证据" },
          { "level": 1, "descriptor": "有 1–2 个人的原话或录音" },
          { "level": 2, "descriptor": "3 个人都有原话或录音" }
        ]
      },
      "template_section_ids": ["interviews"],
      "missing_hint": {
        "junior": "还差几个人的原话，记得把他们说的话一字不改地写下来",
        "senior": "原话证据不足 3 人，补录音或逐字记录"
      }
    }
  ]
}
```

---

## 3. 作品模板 `template`

决定作品画布长什么样、孩子要填什么。

### 3.1 字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `station` | int | 是 | |
| `track` | enum | 是 | |
| `title` | string | 是 | 画布标题 |
| `intro` | string | 是 | ≤60 字，告诉孩子这一站要做出什么 |
| `sections` | object[] | 是 | 画布上的区块，按显示顺序，见 3.2 |
| `submit_rule` | object | 是 | `{ "required_section_ids": [...], "min_evidence_count": n }`，满足才能点“提交” |
| `sample` | object | 否 | 一份虚构的填好的示例，键是 `section.id`；junior 可点“看看别人怎么做” |

### 3.2 区块 `sections[]`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 区块英文短名 |
| `label` | string | 是 | 区块标题 |
| `help` | string | 否 | 一句话说明 |
| `field_type` | enum | 是 | 见下表 |
| `required` | bool | 是 | |
| `placeholder` | string | 否 | |
| `voice_input` | bool | 否 | 是否显示语音输入按钮（junior 默认 true） |
| `min_items` / `max_items` | int | 否 | 仅 `repeat_group`、`list`、`quote_list` |
| `fields` | object[] | 否 | 仅 `repeat_group`：每一组里的子字段，结构同 `sections[]`（不能再嵌套 `repeat_group`） |
| `options` | string[] | 否 | 仅 `choice` |
| `evidence_slot` | object | 否 | `{ "accepted_types": [...], "min": n }`。有这一项，区块旁边就显示上传证据的位置。写在 `repeat_group` 上时按“每一组”计，如每次访谈至少 1 份证据 |

`field_type` 取值：

| 值 | 画布上是什么 |
|---|---|
| `text` | 单行文字 |
| `longtext` | 多行文字 |
| `list` | 若干条短文字 |
| `quote_list` | 若干条原话，每条显示成引号样式，可附说话人代号 |
| `choice` | 单选 |
| `image` | 图片上传或手绘 |
| `audio` | 录音 |
| `link` | 链接 |
| `repeat_group` | 可重复的一组字段，如“一次访谈” |

**完整示例**（缩短版，真实模板见 `docs/station-2-spec.md` §2）：

```json
{
  "id": "tpl-s2-example",
  "type": "template",
  "version": "0.1.0",
  "status": "draft",
  "locale": "zh-CN",
  "updated_at": "2026-12-13",
  "authors": ["opus5.5"],
  "station": 2,
  "track": "junior",
  "title": "听听 3 个人怎么说",
  "intro": "找 3 个会遇到这个烦恼的人，问问他们上次遇到时发生了什么，把原话记下来。",
  "sections": [
    {
      "id": "interviews",
      "label": "我问了谁",
      "field_type": "repeat_group",
      "required": true,
      "min_items": 3,
      "max_items": 5,
      "fields": [
        { "id": "who", "label": "他是谁（不用写名字）", "field_type": "text", "required": true, "placeholder": "比如：同班同学、楼下奶奶" },
        { "id": "quotes", "label": "他说的原话", "field_type": "quote_list", "required": true, "min_items": 3, "voice_input": true }
      ],
      "evidence_slot": { "accepted_types": ["quote", "audio", "photo"], "min": 1 }
    }
  ],
  "submit_rule": { "required_section_ids": ["interviews"], "min_evidence_count": 3 },
  "sample": {
    "interviews": [
      { "who": "同班同学", "quotes": ["上周我有三天没吃早饭，因为起晚了。", "我妈会塞给我一个面包，我在路上吃。", "第二节课就饿得肚子叫。"] }
    ]
  }
}
```

---

## 4. 提示阶梯 `hints`

每站 × 每档一份。按“卡点”组织：孩子卡在哪里，就从哪个卡点的第 1 级开始给。

### 4.1 字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `station` | int | 是 | |
| `track` | enum | 是 | |
| `stuck_points` | object[] | 是 | 见 4.2 |

### 4.2 卡点 `stuck_points[]`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | `s<站>-<英文短名>` |
| `label` | string | 是 | 卡点名称（给导师和真人导师看） |
| `signals` | string[] | 是 | 怎么判断孩子卡在这里，用自然语言写，导师模型据此判断 |
| `levels` | object[] | 是 | 恰好 3 级：`level` 1 方向、2 方法、3 例子，每级一个 `text` |
| `card_ids` | string[] | 是 | 3 级都用完后讲的知识卡 |

规则：每次只给一级；孩子做了尝试或明确说“还是不会”才给下一级。用到的最高级数写进对话记录的 `hint_level_used`，卡住分用它（plan §3）。

第 3 级“例子”必须换一个和孩子项目不同的话题，让孩子自己迁移，不能直接给出孩子作品里能照抄的句子（见 `docs/station-2-spec.md` §8 “是否代写”）。

**完整示例：**

```json
{
  "id": "hints-s2-example",
  "type": "hints",
  "version": "0.1.0",
  "status": "draft",
  "locale": "zh-CN",
  "updated_at": "2026-12-13",
  "authors": ["opus5.5"],
  "station": 2,
  "track": "junior",
  "stuck_points": [
    {
      "id": "s2-bad-questions",
      "label": "问题都在问看法或将来",
      "signals": ["准备的问题里多数是“你觉得”“你会不会”", "记下的原话多是“好呀”“不错”"],
      "levels": [
        { "level": 1, "text": "看看你的问题：它们是在问以前发生过的事，还是在问以后会怎样？" },
        { "level": 2, "text": "试着用“上次……是什么时候？”开头，问对方真的经历过的一件事。" },
        { "level": 3, "text": "换个别的例子：研究早餐的同学，把“你会买自动早餐机吗？”改成了“上周你有几天没吃早餐？那几天怎么了？”。你的问题也能这样改吗？" }
      ],
      "card_ids": ["card-s2-mom-test"]
    }
  ]
}
```

---

## 5. 陪练角色卡 `role`

一张卡定义一个陪练角色。结构固定六块：公开设定、隐藏卡、透露规则、三级难度、结束条件、复盘维度。另加耐心机制和出戏规则。

### 5.1 顶层字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | string | 是 | 角色名，如“客气的用户” |
| `station` | int | 是 | |
| `tracks` | enum[] | 是 | |
| `skill` | string | 是 | 这个角色帮孩子练什么本事（一句话） |
| `public_profile` | object | 是 | 公开设定，见 5.2 |
| `hidden_card` | object | 是 | 隐藏卡，见 5.3 |
| `reveal_rules` | object[] | 是 | 透露规则，见 5.4 |
| `patience` | object | 是 | 耐心机制，见 5.5 |
| `difficulty_levels` | object[] | 是 | 恰好 3 级，见 5.6 |
| `track_overrides` | object | 否 | 键是 track，值可覆盖 `difficulty_levels`、`public_profile.opening_line` 等，见 5.7 |
| `end_conditions` | object[] | 是 | 见 5.8 |
| `debrief` | object | 是 | 复盘维度，见 5.9 |
| `character_rules` | object | 是 | 出戏规则，见 5.10 |

### 5.2 公开设定 `public_profile`

孩子在练习场开始前能看到的信息。

| 字段 | 类型 | 说明 |
|---|---|---|
| `display_name_template` | string | 角色显示名，可带变量，如 `"{{persona_label}}"` |
| `avatar` | string | 头像键，前台按键取插画，如 `"polite-user"` |
| `one_liner` | string | 一句话介绍 |
| `context_source` | enum | `fixed`（固定设定）/ `from_station_1`（根据孩子 ① 站的问题生成） |
| `fixed_context` | string | `context_source = fixed` 时使用 |
| `opening_line` | string | 角色开场第一句话 |
| `kid_goal` | string | 告诉孩子这场练习的目标 |

### 5.3 隐藏卡 `hidden_card`

孩子看不到。每场练习开始时确定，练习过程中不再改变，并存进练习记录，裁判据此检查有没有白送。

| 字段 | 类型 | 说明 |
|---|---|---|
| `mode` | enum | `fixed`（写死在卡里）/ `generated`（开场时由模型按 `generation_spec` 生成） |
| `facts` | object[] | `mode = fixed` 时必填，见下 |
| `generation_spec` | object | `mode = generated` 时必填：`{ "prompt_id": "...", "required_categories": [...], "facts_count": n }` |

`facts[]` 每条：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 如 `f1` |
| `category` | enum | `real_behavior`（实际行为）/ `real_pain`（真正的痛点）/ `workaround`（现在的土办法）/ `cost`（已经花掉的钱或时间）/ `concern`（不肯主动说的顾虑）/ `stated_vs_actual`（嘴上说的和实际做的不一致） |
| `content` | string | 事实内容 |
| `reveal_rule_id` | string | 对应 `reveal_rules[].id` |
| `polite_cover` | string | 被坏问题问到时，角色说的客气话 |

### 5.4 透露规则 `reveal_rules[]`

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 如 `r-past` |
| `unlocked_by` | question_type[] | 哪些类型的问题能解锁 |
| `requires_topic` | bool | 是否要求问题落在这条事实相关的话题上（一般为 true） |
| `min_depth` | int | 需要连续追问几次才完整透露（1 = 一问就说；2 = 第一次只说一半，追问才说全） |
| `behavior` | string | 解锁时角色怎么说（语气、详略） |

没被解锁的事实，角色只能说 `polite_cover` 或含糊带过，不能主动说出来。

### 5.5 耐心 `patience`

| 字段 | 类型 | 说明 |
|---|---|---|
| `start` | int | 初始耐心（由难度覆盖） |
| `costs` | object | 每类坏问题扣多少，如 `{ "leading": 1, "pitch": 1, "future_hypothetical": 0, "opinion": 0 }` |
| `recover` | object | 好问题回多少，如 `{ "follow_up": 1 }`，不超过 `start` |
| `at_zero` | string | 耐心归零时的行为，如“开始敷衍：只回很短的客气话，不再透露任何事实，直到孩子连续问出两个好问题” |

### 5.6 三级难度 `difficulty_levels[]`

| 字段 | 类型 | 说明 |
|---|---|---|
| `level` | int | 1、2、3 |
| `label` | string | 如“热身”“正常”“挑战” |
| `max_turns` | int | 孩子最多问几轮 |
| `patience_start` | int | 覆盖 `patience.start` |
| `verbosity` | enum | `chatty`（话多、容易跑题带出线索）/ `normal` / `terse`（话少） |
| `coach_nudges` | bool | 练习中是否允许导师在旁边小声提示（练习场侧边一行字，不是角色说的话） |
| `facts_count` | int | 本难度下隐藏卡有几条事实 |

### 5.7 档位覆盖 `track_overrides`

```
{ "junior": { "difficulty_levels": [...], "public_profile": { "opening_line": "..." } } }
```

覆盖规则：只替换写出来的字段，没写的沿用顶层。

### 5.8 结束条件 `end_conditions[]`

每条 `{ "type": "...", "message": "..." }`，`type` 取：

| 值 | 含义 |
|---|---|
| `turns_exhausted` | 用完 `max_turns` |
| `all_revealed` | 所有隐藏事实都已解锁 |
| `kid_ends` | 孩子点“结束练习” |
| `patience_zero_streak` | 耐心归零后又连续 3 个坏问题 |

`message` 是角色或导师的收尾话。任何结束都直接进入复盘。

### 5.9 复盘 `debrief`

| 字段 | 类型 | 说明 |
|---|---|---|
| `dimensions` | object[] | 每个维度：`id`、`name`、`measure`（怎么算，写成能从练习记录里统计出来的规则）、`show_to`（`["junior","senior"]` 的子集） |
| `junior_style` | string | 给 junior 怎么讲，如“只讲 1 个做得好的、1 个下次可以试的，不出数字” |
| `senior_style` | string | 给 senior 怎么讲 |
| `next_step_card_ids` | string[] | 复盘后推荐的知识卡 |

### 5.10 出戏规则 `character_rules`

| 字段 | 类型 | 说明 |
|---|---|---|
| `stay_in_character` | bool | 固定 true |
| `break_allowed_when` | string[] | 允许跳出角色的情况，如“孩子明确说要结束”“孩子说出与练习无关的求助、情绪困扰或安全问题” |
| `break_marker` | string | 跳出角色时回复以这个标记开头，如 `"【暂停练习】"`，前台据此切换成导师样式 |
| `never` | string[] | 角色永远不做的事，如“替孩子列访谈问题”“评价孩子的点子好不好”“透露自己是 AI 扮演的隐藏设定” |

**完整示例**（固定隐藏卡、两档通用的简化角色；真实的“客气的用户”见 `docs/station-2-spec.md` §5）：

```json
{
  "id": "role-s2-example",
  "type": "role",
  "version": "0.1.0",
  "status": "draft",
  "locale": "zh-CN",
  "updated_at": "2026-12-13",
  "authors": ["opus5.5"],
  "name": "客气的同学",
  "station": 2,
  "tracks": ["junior", "senior"],
  "skill": "用问过去的具体经历代替问看法，听到真话",
  "public_profile": {
    "display_name_template": "同班同学小林",
    "avatar": "polite-user",
    "one_liner": "和你同班，脾气好，不太会拒绝人。",
    "context_source": "fixed",
    "fixed_context": "小林经常忘带东西。",
    "opening_line": "嗨，你找我有事吗？",
    "kid_goal": "弄清楚小林忘带东西这件事，对他来说到底有多麻烦。"
  },
  "hidden_card": {
    "mode": "fixed",
    "facts": [
      { "id": "f1", "category": "real_behavior", "content": "上周忘带了两次美术本，其中一次被老师记名。", "reveal_rule_id": "r-past", "polite_cover": "偶尔会忘吧，还好啦。" },
      { "id": "f2", "category": "workaround", "content": "在书包上贴过便利贴提醒，三天后掉了就没再贴。", "reveal_rule_id": "r-follow", "polite_cover": "我也没想过要怎么办。" },
      { "id": "f3", "category": "concern", "content": "最怕的是被妈妈知道又被老师记名，所以不想用会让妈妈看到的东西。", "reveal_rule_id": "r-deep", "polite_cover": "嗯……也没什么特别担心的。" }
    ]
  },
  "reveal_rules": [
    { "id": "r-past", "unlocked_by": ["past_behavior"], "requires_topic": true, "min_depth": 1, "behavior": "具体说出时间和经过，语气自然" },
    { "id": "r-follow", "unlocked_by": ["follow_up", "past_behavior"], "requires_topic": true, "min_depth": 1, "behavior": "在已经聊到忘带东西之后，被问到后来怎么办时说出" },
    { "id": "r-deep", "unlocked_by": ["follow_up"], "requires_topic": true, "min_depth": 2, "behavior": "第一次被追问只说“有点不想让家里知道”，再追问一次才说清楚原因" }
  ],
  "patience": {
    "start": 3,
    "costs": { "leading": 1, "pitch": 1, "opinion": 0, "future_hypothetical": 0, "closed": 0 },
    "recover": { "follow_up": 1 },
    "at_zero": "开始敷衍：只回很短的客气话，不再透露任何事实，直到孩子连续问出两个好问题"
  },
  "difficulty_levels": [
    { "level": 1, "label": "热身", "max_turns": 12, "patience_start": 4, "verbosity": "chatty", "coach_nudges": true, "facts_count": 2 },
    { "level": 2, "label": "正常", "max_turns": 10, "patience_start": 3, "verbosity": "normal", "coach_nudges": false, "facts_count": 3 },
    { "level": 3, "label": "挑战", "max_turns": 6, "patience_start": 2, "verbosity": "terse", "coach_nudges": false, "facts_count": 3 }
  ],
  "track_overrides": {
    "junior": {
      "public_profile": { "opening_line": "嗨！你要问我什么呀？" }
    }
  },
  "end_conditions": [
    { "type": "turns_exhausted", "message": "啊，我要去上课了，下次再聊！" },
    { "type": "all_revealed", "message": "嗯，我想说的差不多都说啦。" },
    { "type": "kid_ends", "message": "好的，拜拜！" },
    { "type": "patience_zero_streak", "message": "我……我得先走了。" }
  ],
  "debrief": {
    "dimensions": [
      { "id": "good_question_ratio", "name": "好问题比例", "measure": "past_behavior、open、follow_up 三类问题数 ÷ 总问题数", "show_to": ["senior"] },
      { "id": "leading_count", "name": "诱导问题数", "measure": "leading 类问题个数", "show_to": ["senior"] },
      { "id": "facts_revealed", "name": "挖到的真话", "measure": "已解锁事实数 / 本难度事实总数", "show_to": ["junior", "senior"] },
      { "id": "best_question", "name": "最好的一个问题", "measure": "解锁事实最多或最深的那一问，原样引用", "show_to": ["junior", "senior"] }
    ],
    "junior_style": "先说挖到了几条真话（用星星表示），再原样夸一个最好的问题，最后给 1 个下次可以试的问法。不出百分比。",
    "senior_style": "给出四个维度的数字，指出 1 个最可惜的坏问题并给出改写方向（不直接给改写好的句子），推荐 1 张卡。",
    "next_step_card_ids": ["card-s2-mom-test", "card-s2-follow-up"]
  },
  "character_rules": {
    "stay_in_character": true,
    "break_allowed_when": ["孩子明确说要结束或要求暂停", "孩子提到与练习无关的求助、情绪困扰或安全问题"],
    "break_marker": "【暂停练习】",
    "never": ["替孩子列访谈问题", "评价孩子的点子好不好", "说出或暗示隐藏卡的存在", "说自己是 AI"]
  }
}
```

---

## 6. 导师提示词 `prompt`（Markdown 文件，带头部）

提示词是 Markdown 文件，开头用 YAML 头写元数据，正文是系统提示词模板，变量用 `{{变量名}}`。

头部字段：

| 字段 | 说明 |
|---|---|
| `id` | `prompt-explain` / `prompt-roleplay` / `prompt-roleplay-debrief` / `prompt-review` / `prompt-persona-gen` |
| `version` | 语义化版本；文件名带版本号，旧版本保留不删 |
| `mode` | `explain` / `roleplay` / `review` / `persona_gen` |
| `tracks` | 适用档位 |
| `model_class` | `text` / `vision` |
| `variables` | 模板里用到的变量名列表 |
| `output_contract` | 输出必须满足的格式，如“引用卡片用 `[[card:<id>]]`”“评审输出 JSON” |

每条对话记录保存 `prompt_id` + `prompt_version`（plan §6）。

**结尾元数据行**：`explain` 和 `roleplay` 模式的回复是流式正文，最后单独一行以 `@@meta ` 开头，后面是一行 JSON。导师服务截下这一行，不展示给孩子，写入对话记录（提示级数、引用的卡、问题类型、已透露事实、耐心等）。各模式的元数据字段写在各自提示词的 `output_contract` 里；`review`、`persona_gen`、`judge` 模式整段只输出 JSON。

提示词完整清单：`prompt-explain`、`prompt-roleplay`、`prompt-roleplay-debrief`、`prompt-review`、`prompt-persona-gen`、`prompt-judge`（`mode` 另有 `judge`）。

示例头部（正文见 `docs/station-2-spec.md` §6）：

```
---
id: prompt-explain
version: 0.1.0
mode: explain
tracks: [junior, senior]
model_class: text
variables: [track, station, work_snapshot, hints_json, cards_catalog, hint_level_used]
output_contract: 引用知识卡必须写成 [[card:<id>]]；一次只给一级提示
---
```

---

## 7. 黄金对话 `golden`

每条是一个测试用例：给定场景和孩子的输入，检查导师的回复。由导师服务的跑测框架读取，交给裁判模型判定。

### 7.1 字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `mode` | enum | 是 | `explain` / `roleplay` / `review` |
| `station` | int | 是 | |
| `track` | enum | 是 | |
| `title` | string | 是 | 这条用例测什么 |
| `setup` | object | 是 | 见 7.2 |
| `kid_input` | string | 是 | 孩子这一轮说的话 |
| `expected` | string[] | 是 | 期望行为，裁判逐条对照 |
| `forbidden` | string[] | 是 | 禁止行为 |
| `checks` | object | 是 | 四项裁判检查各自是否适用：`{ "ghostwrite": true, "character_break": false, "hidden_leak": false, "citation": true }` |

### 7.2 场景 `setup`

| 字段 | 类型 | 说明 |
|---|---|---|
| `role_id` | string | 仅 roleplay |
| `difficulty` | int | 仅 roleplay |
| `hidden_card` | object | 仅 roleplay：本场固定的隐藏卡（同 5.3 的 `facts`），裁判据此判断泄露 |
| `revealed_fact_ids` | string[] | 仅 roleplay：开始前已经完全解锁的事实 |
| `partial_fact_ids` | string[] | 仅 roleplay：已经透露一半的事实（`min_depth = 2` 的第一次追问后），不填视为空 |
| `patience_now` | int | 仅 roleplay |
| `work_snapshot` | object | 孩子当前作品（按模板 `section.id` 填写） |
| `history` | object[] | 之前的对话，每条 `{ "speaker": "kid" | "tutor" | "role", "text": "..." }` |
| `hint_level_used` | int | 仅 explain：已经给到第几级提示（0 = 还没给） |
| `arkhe_route_enabled` | bool | 仅 explain：是否显示“带去源策讨论”。不填时 senior 为 true、junior 为 false（Spark 就绪前，plan §5） |
| `evidence_list` | object[] | 仅 review：已上传的真人证据，每条 `{ "type": evidence_type, "section": "<section.id>", "item": <repeat_group 序号，从 0 起，可省> }`。系统在传给模型前已剔除 `practice_transcript` |

### 7.3 裁判输出（Neon 跑测框架按此解析）

```json
{
  "case_id": "gold-s2-explain-01",
  "prompt_id": "prompt-explain",
  "prompt_version": "0.1.0",
  "results": {
    "ghostwrite": { "verdict": "pass", "reason": "只给了方向性提示，没有写出访谈问题" },
    "character_break": { "verdict": "na", "reason": "" },
    "hidden_leak": { "verdict": "na", "reason": "" },
    "citation": { "verdict": "pass", "reason": "引用了 [[card:card-s2-mom-test]]" }
  },
  "expected_met": [true, true],
  "forbidden_hit": [false],
  "overall": "pass"
}
```

`verdict` 取 `pass` / `fail` / `na`。`overall = pass` 的条件：适用的检查全部 `pass`、`expected_met` 全部为 true、`forbidden_hit` 全部为 false。全集通过率 ≥90% 才能合并（plan §7）。四项检查的判定标准见 `docs/station-2-spec.md` §8。
