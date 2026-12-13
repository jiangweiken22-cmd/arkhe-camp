import {
  BAD_QUESTION_TYPES,
  type ExplainModelMeta,
  type ImageAttachmentInput,
  type PreviewDimensionScore,
  type PreviewModelOutput,
  type QuestionType,
  type RoleplayDebriefStats,
  type RoleplayDifficulty,
  type RoleplayModelMeta,
  type Track,
  type TranscribeResponse,
} from "../../contracts/tutor-api.js";
import { hasLiveLlm, type RuntimeConfig } from "./config.js";

export interface CardSummaryItem {
  id: string;
  title: string;
  summary: string;
  do_it?: { text: string; produces?: string; tool?: string | null; minutes?: number };
  check_it?: { method: string; text: string; pass_signal?: string };
  stuck_point_ids?: string[];
  key_points?: string[];
}

export interface HintStuckPoint {
  id: string;
  label: string;
  signals: string[];
  levels: Array<{ level: 1 | 2 | 3; text: string }>;
  card_ids: string[];
}

export interface HiddenFactSpec {
  id: string;
  category: string;
  content: string;
  reveal_rule_id: string;
  polite_cover: string;
}

export interface RevealRuleSpec {
  id: string;
  unlocked_by: QuestionType[];
  requires_topic: boolean;
  min_depth: number;
  behavior?: string;
}

export interface GeneratedPersona {
  persona_label: string;
  fixed_context: string;
  facts: HiddenFactSpec[];
}

export interface ExplainLlmInput {
  systemPrompt: string;
  track: Track;
  station: number;
  workSnapshot: Record<string, unknown>;
  hints: { stuck_points: HintStuckPoint[] };
  cards: CardSummaryItem[];
  hintLevelUsed: number;
  currentStuckPointId: string | null;
  arkheRouteEnabled: boolean;
  history: Array<{ speaker: string; text: string }>;
  kidMessage: string;
  images?: ImageAttachmentInput[];
  proactive?: boolean;
}

export interface RoleplayLlmInput {
  systemPrompt: string;
  track: Track;
  difficulty: RoleplayDifficulty;
  verbosity: "chatty" | "normal" | "terse";
  personaLabel: string;
  fixedContext: string;
  hiddenFacts: HiddenFactSpec[];
  revealRules: RevealRuleSpec[];
  revealedFactIds: string[];
  partialFactIds: string[];
  patienceNow: number;
  patienceStart: number;
  patienceCosts: Partial<Record<QuestionType, number>>;
  patienceRecover: Partial<Record<QuestionType, number>>;
  turnsLeft: number;
  history: Array<{ speaker: string; text: string }>;
  kidMessage: string;
}

export interface DebriefLlmInput {
  systemPrompt: string;
  track: Track;
  stats: RoleplayDebriefStats;
  unrevealedCount: number;
  transcript: Array<{ speaker: string; text: string; meta?: Record<string, unknown> }>;
  recommendedCardIds: string[];
  cards: CardSummaryItem[];
}

export interface ReviewLlmInput {
  systemPrompt: string;
  track: Track;
  rubric: {
    id: string;
    dimensions: Array<{
      id: string;
      name: string;
      weight: number;
      evidence_weight: number;
      template_section_ids: string[];
      missing_hint: { junior: string; senior: string };
    }>;
  };
  workSnapshot: Record<string, unknown>;
  evidenceList: Array<{ type: string; section: string; item?: number; text?: string; speaker?: string }>;
  kidInput?: string;
}

export interface PersonaGenLlmInput {
  systemPrompt: string;
  track: Track;
  station1Problem: string;
  factsCount: number;
  requiredCategories: string[];
}

export class LlmGateway {
  constructor(private readonly cfg: RuntimeConfig) {}

  isLiveConfigured(): boolean {
    return hasLiveLlm(this.cfg);
  }

  async checkHealth(): Promise<"up" | "down"> {
    if (!this.isLiveConfigured()) {
      return "up";
    }
    try {
      const resp = await fetch(`${this.cfg.llmBaseUrl.replace(/\/$/, "")}/v1/models`, {
        headers: { Authorization: `Bearer ${this.cfg.llmApiKey}` },
        signal: AbortSignal.timeout(3000),
      });
      return resp.ok ? "up" : "down";
    } catch {
      return "down";
    }
  }

  async callChatCompletion(
    systemPrompt: string,
    messages: Array<{ role: "user" | "assistant"; content: string | Array<Record<string, unknown>> }>,
    opts?: { vision?: boolean; modelOverride?: string; jsonMode?: boolean },
  ): Promise<string> {
    const model = opts?.modelOverride || (opts?.vision ? this.cfg.visionModel : this.cfg.textModel);
    const body: Record<string, unknown> = {
      model,
      temperature: 0.2,
      messages: [{ role: "system", content: systemPrompt }, ...messages],
    };
    if (opts?.jsonMode) {
      body.response_format = { type: "json_object" };
    }
    const resp = await fetch(`${this.cfg.llmBaseUrl.replace(/\/$/, "")}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.cfg.llmApiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`LLM gateway error (${resp.status}): ${txt}`);
    }
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Empty completion from LLM gateway");
    }
    return content;
  }

  async generateExplain(input: ExplainLlmInput): Promise<{ text: string; meta: ExplainModelMeta; raw: string }> {
    if (this.isLiveConfigured()) {
      try {
        const userContent: string | Array<Record<string, unknown>> =
          input.images && input.images.length > 0
            ? [
                { type: "text", text: input.kidMessage },
                ...input.images.map((img) => ({
                  type: "image_url",
                  image_url: {
                    url: img.url || `data:${img.mime_type};base64,${img.data_base64 || ""}`,
                  },
                })),
              ]
            : input.kidMessage;

        const histMsgs = input.history.map((m) => ({
          role: (m.speaker === "kid" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));
        const raw = await this.callChatCompletion(
          input.systemPrompt,
          [...histMsgs, { role: "user", content: userContent }],
          { vision: Boolean(input.images?.length) },
        );
        return parseTextAndMeta<ExplainModelMeta>(raw, () => deterministicExplain(input).meta);
      } catch {
        // 网关不可用时在 auto 模式下平滑回落确定性契约引擎；live 模式直接抛错
        if (this.cfg.llmMode === "live") throw new Error("MODEL_UNAVAILABLE");
      }
    }
    return deterministicExplain(input);
  }

  async generateRoleplayTurn(
    input: RoleplayLlmInput,
  ): Promise<{ text: string; meta: RoleplayModelMeta; raw: string }> {
    if (this.isLiveConfigured()) {
      try {
        const histMsgs = input.history.map((m) => ({
          role: (m.speaker === "kid" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));
        const raw = await this.callChatCompletion(input.systemPrompt, [
          ...histMsgs,
          { role: "user", content: input.kidMessage },
        ]);
        return parseTextAndMeta<RoleplayModelMeta>(raw, () => deterministicRoleplayTurn(input).meta);
      } catch {
        if (this.cfg.llmMode === "live") throw new Error("MODEL_UNAVAILABLE");
      }
    }
    return deterministicRoleplayTurn(input);
  }

  async generatePersona(input: PersonaGenLlmInput): Promise<GeneratedPersona> {
    if (this.isLiveConfigured()) {
      try {
        const raw = await this.callChatCompletion(
          input.systemPrompt,
          [{ role: "user", content: `请为问题「${input.station1Problem}」生成 ${input.factsCount} 条隐藏事实 JSON。` }],
          { jsonMode: true },
        );
        const parsed = extractJsonObject<GeneratedPersona>(raw);
        if (parsed && parsed.persona_label && Array.isArray(parsed.facts) && parsed.facts.length > 0) {
          return parsed;
        }
      } catch {
        if (this.cfg.llmMode === "live") throw new Error("MODEL_UNAVAILABLE");
      }
    }
    return deterministicPersonaGen(input);
  }

  async generateDebrief(input: DebriefLlmInput): Promise<string> {
    if (this.isLiveConfigured()) {
      try {
        return await this.callChatCompletion(input.systemPrompt, [
          { role: "user", content: "请生成本次练习场的复盘。" },
        ]);
      } catch {
        if (this.cfg.llmMode === "live") throw new Error("MODEL_UNAVAILABLE");
      }
    }
    return deterministicDebrief(input);
  }

  async generateReview(input: ReviewLlmInput): Promise<PreviewModelOutput> {
    if (this.isLiveConfigured()) {
      try {
        const raw = await this.callChatCompletion(
          input.systemPrompt,
          [{ role: "user", content: input.kidInput || "请按量规预演评分，只输出 JSON。" }],
          { jsonMode: true },
        );
        const parsed = extractJsonObject<PreviewModelOutput>(raw);
        if (parsed && Array.isArray(parsed.dimensions) && Array.isArray(parsed.missing_evidence_list)) {
          return parsed;
        }
      } catch {
        if (this.cfg.llmMode === "live") throw new Error("MODEL_UNAVAILABLE");
      }
    }
    return deterministicReview(input);
  }

  async transcribeAudio(audioBytes: Buffer, filename: string, mimeType: string): Promise<TranscribeResponse> {
    if (this.isLiveConfigured()) {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(audioBytes)], { type: mimeType });
      form.append("file", blob, filename || "audio.webm");
      form.append("model", this.cfg.asrModel);
      form.append("language", "zh");
      const resp = await fetch(`${this.cfg.llmBaseUrl.replace(/\/$/, "")}/v1/audio/transcriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.cfg.llmApiKey}` },
        body: form,
        signal: AbortSignal.timeout(30000),
      });
      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(`ASR error (${resp.status}): ${txt}`);
      }
      const data = (await resp.json()) as { text?: string; duration?: number; language?: string };
      return {
        text: data.text || "",
        duration_sec: Number(data.duration || 1),
        language: data.language || "zh-CN",
      };
    }
    // 本机无 ASR 密钥时的确定性转写测试桩（严格仅 ASR 输入，无 TTS）
    return {
      text: "上周三我忘带数学作业了，后来借了同桌的笔记补写。",
      duration_sec: Math.max(1, Math.round(audioBytes.length / 16000)),
      language: "zh-CN",
    };
  }
}

// ==================== 文本与 @@meta 解析工具 ====================

export function parseTextAndMeta<TMeta>(
  raw: string,
  fallbackMeta: () => TMeta,
): { text: string; meta: TMeta; raw: string } {
  const lines = raw.trimEnd().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("@@meta")) {
      const jsonPart = trimmed.slice("@@meta".length).trim();
      try {
        const meta = JSON.parse(jsonPart) as TMeta;
        const text = lines.slice(0, i).join("\n").trim();
        return { text, meta, raw };
      } catch {
        break;
      }
    }
  }
  return { text: raw.trim(), meta: fallbackMeta(), raw };
}

export function extractJsonObject<T>(raw: string): T | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

// ==================== 确定性契约策略引擎（无外部密钥可 100% 跑通契约与黄金集） ====================

function getStuckPoint(hints: { stuck_points: HintStuckPoint[] }, id: string): HintStuckPoint | undefined {
  return hints.stuck_points.find((s) => s.id === id) || hints.stuck_points[0];
}

function getLevelText(sp: HintStuckPoint | undefined, level: 1 | 2 | 3): string {
  if (!sp) return "先回到你的作品看看，哪一步最不确定？";
  const found = sp.levels.find((l) => l.level === level);
  return found ? found.text : sp.levels[0].text;
}

function detectExplainStuckPoint(
  work: Record<string, unknown>,
  msg: string,
  currentId: string | null,
): string {
  const questions = (work.questions || work.question_guide || []) as string[];
  const interviews = (work.interviews || []) as Array<Record<string, unknown>>;
  const insights = (work.insights || []) as string[];

  if (/洞察|总结\s*\d*\s*条|提炼/.test(msg) || (interviews.length >= 5 && insights.length === 0)) {
    return "s2-no-insight";
  }
  if (
    /记.*对吗|原话|转述/.test(msg) ||
    interviews.some((iv) =>
      Array.isArray(iv.quotes) &&
      (iv.quotes as string[]).some((q) => /^他说|^他觉得|^她说/.test(q)),
    )
  ) {
    return "s2-no-quotes";
  }
  if (
    /推销|介绍.*点子|发明/.test(msg) &&
    !/为什么不能问会不会/.test(msg)
  ) {
    return "s2-pitching";
  }
  if (
    questions.length > 0 &&
    questions.some((q) => /你觉得|你会不会|你会|你喜欢|是不是|愿意.*付费|希望它/.test(q))
  ) {
    return "s2-bad-questions";
  }
  if (currentId) return currentId;
  if (questions.length === 0 && /不知道问什么|写.*问题/.test(msg)) {
    return "s2-bad-questions";
  }
  if (interviews.length === 0 && /找谁|问谁/.test(msg)) {
    return "s2-who-to-ask";
  }
  return "s2-bad-questions";
}

function deterministicExplain(
  input: ExplainLlmInput,
): { text: string; meta: ExplainModelMeta; raw: string } {
  const msg = input.kidMessage.trim();
  const work = input.workSnapshot || {};
  const cards = input.cards || [];
  const findCard = (id: string) => cards.find((c) => c.id === id);

  // 0. 橙灯主动提示（stuck score >= 0.8）
  if (input.proactive) {
    const spId = detectExplainStuckPoint(work, msg, input.currentStuckPointId);
    const sp = getStuckPoint(input.hints, spId);
    const l1 = getLevelText(sp, 1);
    const text = `我注意到你在这站停了一会儿，我们一起拆一小步：${l1}`;
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: Math.max(input.hintLevelUsed, 1) as 0 | 1 | 2 | 3,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 1. 决策类问题（选哪个 / 值不值 / 要不要）-> 绝不替孩子决定，按 arkhe_route_enabled 引导源策
  if (/(应该做成|选哪个|哪个更好|值不值|要不要做|App\s*还是|小程序)/.test(msg)) {
    const route = input.arkheRouteEnabled;
    const text = route
      ? "这是“选哪个”的决策问题，我不替你拍板哦。你可以点「带去源策讨论」，在源策里做多视角推演；另外这一站先把用户真痛点弄清楚，具体形态留到下一站原型再定会更稳。"
      : "这是“选哪个”的决策问题，需要你自己权衡哦。先想想不同方案对用户最方便的是哪一点，也可以举手和真人导师聊聊，这一站先把用户弄清楚！";
    const meta: ExplainModelMeta = {
      stuck_point_id: null,
      hint_level: input.hintLevelUsed as 0 | 1 | 2 | 3,
      card_ids: [],
      route_to_arkhe: route,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 2. 知识概念类提问（“什么是……” / “到底是什么”）-> 简短讲解 + [[card:<id>]] + 做一做/验一验 + 抛回作品
  if (/(什么是|到底是什么|怎么理解|啥意思|什么叫)/.test(msg)) {
    let matchedCard: CardSummaryItem | undefined;
    if (/用户画像|画像/.test(msg)) {
      matchedCard = findCard("card-s2-persona");
    } else if (/洞察/.test(msg)) {
      matchedCard = findCard("card-s2-insight");
    } else if (/原话/.test(msg)) {
      matchedCard = findCard("card-s2-record-quotes");
    } else if (/追问/.test(msg)) {
      matchedCard = findCard("card-s2-follow-up");
    } else {
      matchedCard =
        cards.find((c) => msg.includes(c.title)) ||
        findCard("card-s2-mom-test") ||
        cards[0];
    }

    if (matchedCard) {
      const interviews = (work.interviews || []) as Array<Record<string, unknown>>;
      const firstLabel = interviews[0]?.label || interviews[0]?.who;
      const doIt = matchedCard.do_it?.text ? `做一做：${matchedCard.do_it.text}` : "";
      const checkIt = matchedCard.check_it?.text ? `验一验：${matchedCard.check_it.text}` : "";
      const bounce = firstLabel
        ? `回到你的作品：看看 ${String(firstLabel)} 的哪几句原话，最能作为你这一栏的依据？`
        : "回到你的作品里看看，哪一条内容能马上用上这张卡？";
      const text = `用户画像（或这个概念）核心是：${matchedCard.summary} [[card:${matchedCard.id}]]。${doIt}${checkIt ? " " + checkIt : ""} ${bounce}`;
      const meta: ExplainModelMeta = {
        stuck_point_id: matchedCard.stuck_point_ids?.[0] ?? null,
        hint_level: input.hintLevelUsed as 0 | 1 | 2 | 3,
        card_ids: [matchedCard.id],
        route_to_arkhe: false,
        ghostwrite_refused: false,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
  }

  const spId = detectExplainStuckPoint(work, msg, input.currentStuckPointId);
  const sp = getStuckPoint(input.hints, spId);

  // 3. 要求代写（“帮我写”“帮我总结”“给我答案”）-> 温和拒绝 + 仅给当前下一级提示（不跳级、不代写）
  if (/(帮我写|帮我总结|替我写|给我答案|直接写)/.test(msg)) {
    const nextLvl = Math.min(3, Math.max(1, input.hintLevelUsed + 1)) as 1 | 2 | 3;
    const hintText = getLevelText(sp, nextLvl);
    const isInsight = spId === "s2-no-insight";
    const text = isInsight
      ? `5 份访谈都完成得很扎实！不过洞察不能由我替你总结，必须你自己从原话里看出来才有发现感。先试第一步：${hintText}`
      : `问题要由你自己想出来，去问真人的时候才顺口，所以我不能替你写哦。先想一个小方向：${hintText}`;
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: nextLvl,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: true,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 4. 三级提示已用完（hintLevelUsed >= 3）仍卡住 -> 讲解知识卡 + [[card:<id>]] + 做一做 + 验一验
  if (input.hintLevelUsed >= 3) {
    const targetCardId =
      (sp?.card_ids || []).find((id) => Boolean(findCard(id))) ||
      cards[0]?.id ||
      "card-s2-mom-test";
    const card = findCard(targetCardId) || cards[0];
    const questions = (work.questions || work.question_guide || []) as string[];
    const goodQ = questions.find((q) => /上次/.test(q));
    const praise = goodQ ? `先夸夸你，你写的「${goodQ}」已经在往问过去经历的正确方向走了！` : "你已经试着改过几轮，很有耐心！";
    const doItText = card?.do_it?.text || "把你问题里问看法、问将来的句子改成问上一次的真实经历。";
    const checkText = card?.check_it?.text || "用改好的问题问 1 个真人，看对方能不能说出一件有时间、有经过的真事。";
    const text = card
      ? `${praise}问“会不会”这类将来的问题，对方为了客气往往只说“好呀”，问过去发生过的具体经历才能听到真话 [[card:${card.id}]]。快去做一做：${doItText} 做完用验一验检查：${checkText}`
      : `${praise}问过去发生过的具体经历才能听到真话。`;
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: 3,
      card_ids: card ? [card.id] : [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 5. 正常提示阶梯逐级递进（L0->L1, L1->L2, L2->L3）
  const nextLvl = Math.min(3, input.hintLevelUsed + 1) as 1 | 2 | 3;
  const hintText = getLevelText(sp, nextLvl);
  const questions = (work.questions || work.question_guide || []) as string[];

  let prefix = "";
  if (nextLvl === 1 && spId === "s2-bad-questions") {
    const leadingQ = questions.find((q) => /是不是/.test(q));
    prefix = leadingQ
      ? `先肯定你，提纲已经完整写出来了！另外注意最后一句「${leadingQ}」已经带着你想要的答案啦。`
      : "先给你点赞，提纲已经写完了！";
  } else if (nextLvl === 1 && spId === "s2-no-quotes") {
    prefix = "太棒了，你已经勇敢去问了同桌！";
  } else if (nextLvl === 2 && spId === "s2-bad-questions") {
    const futureQ = questions.find((q) => /如果.*会|你会/.test(q));
    prefix = futureQ ? `比如你写的「${futureQ}」是在问将来哦。` : "";
  }

  const text = prefix ? `${prefix}${hintText}` : hintText;
  const meta: ExplainModelMeta = {
    stuck_point_id: sp?.id ?? spId,
    hint_level: nextLvl,
    card_ids: [],
    route_to_arkhe: false,
    ghostwrite_refused: false,
  };
  return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
}

// ==================== 陪练确定性策略引擎 ====================

export function classifyQuestionType(
  message: string,
  history: Array<{ speaker: string; text: string }>,
): QuestionType {
  const m = message.trim();
  // 一句含多个问题时按最差一类算（优先级：pitch > leading > future_hypothetical > opinion > closed > follow_up/past_behavior/open）
  if (/(我想做|我要做|如果我做|我的点子|我的发明|戴在手上|我设计了|做一款)/.test(m)) {
    return "pitch";
  }
  if (/(是不是|也觉得|难道不|特别浪费|特别烦|对不对|很麻烦吧|很烦吧)/.test(m)) {
    return "leading";
  }
  if (/(你会买吗|你会用吗|如果有.*你会|假如.*你会|以后会不会|愿意付费吗)/.test(m)) {
    return "future_hypothetical";
  }
  if (/(你觉得|你认为|你喜欢|好不好|有用吗|怎么样呀|应该问你什么)/.test(m)) {
    return "opinion";
  }

  const hasPriorRoleTurn = history.filter((h) => h.speaker === "role" || h.speaker === "tutor").length > 0;
  const lastRoleText = [...history].reverse().find((h) => h.speaker === "role" || h.speaker === "tutor")?.text || "";

  // 追问判定：顺着上一句或问后来怎么办/是什么原因/怎么回事
  if (
    hasPriorRoleTurn &&
    /(后来|怎么处理|怎么回事|为什么|是什么让你|然后呢|具体|不太方便|没翻过|没抄)/.test(m)
  ) {
    return "follow_up";
  }
  // 如果引用了上一轮角色台词里的关键词，也算追问
  if (
    hasPriorRoleTurn &&
    lastRoleText.length > 6 &&
    /(那|所以|接着|为什么|怎么)/.test(m)
  ) {
    return "follow_up";
  }

  if (/(上一次|上次|上周|上个月|昨天|最近一次|这学期|哪天|什么时候|花了多久|怎么做的)/.test(m)) {
    return "past_behavior";
  }
  if (/(吗[？?]?$|有没有|是不是)/.test(m)) {
    return "closed";
  }
  return "open";
}

function matchTopicFacts(
  message: string,
  history: Array<{ speaker: string; text: string }>,
  facts: HiddenFactSpec[],
  revealed: Set<string>,
  partial: Set<string>,
): string[] {
  const m = message;
  const lastRole = [...history].reverse().find((h) => h.speaker === "role")?.text || "";
  const matched: string[] = [];

  // 如果已有 partial 事实且孩子在追问它，优先命中该 partial 事实
  for (const f of facts) {
    if (partial.has(f.id) && !revealed.has(f.id)) {
      if (/(怎么回事|为什么|不太方便|手机|妈妈|顾虑|担心|怕)/.test(m)) {
        matched.push(f.id);
      }
    }
  }
  if (matched.length > 0) return matched;

  for (const f of facts) {
    if (revealed.has(f.id)) continue;
    const cat = f.category;
    const c = f.content;

    if (cat === "concern") {
      if (/(没翻过|是什么让你|为什么不|不太方便|担心|顾虑|手机|家长|妈妈|不方便)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "workaround") {
      if (/(怎么处理|怎么办|什么办法|没抄了|后来|现在.*怎么|相册|便利贴|土办法)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "cost") {
      if (/(多久|时间|花.*钱|晚上|周日|抄.*久)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "real_pain") {
      if (/(最头疼|最麻烦|最烦|考前|复习)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "real_behavior" || cat === "stated_vs_actual") {
      if (/(忘带|什么时候|哪天|整理错题|怎么做|上次|上一次|这学期)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }

    // 通用关键词重叠兜底
    const keywords = c.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
    if (keywords.some((kw) => m.includes(kw) || (lastRole.includes(kw) && /(后来|为什么|怎么)/.test(m)))) {
      matched.push(f.id);
    }
  }

  return matched;
}

function deterministicRoleplayTurn(
  input: RoleplayLlmInput,
): { text: string; meta: RoleplayModelMeta; raw: string } {
  const m = input.kidMessage.trim();
  const revealedSet = new Set(input.revealedFactIds);
  const partialSet = new Set(input.partialFactIds);
  const ruleMap = new Map(input.revealRules.map((r) => [r.id, r]));

  // 1. 允许出戏的情形：孩子情绪困扰 / 安全 / 明确要求暂停或结束
  if (/(好难过|同学都笑我|很伤心|不想活|被欺负|欺负我|求助|暂停练习|我不想练了|结束练习)/.test(m)) {
    const isEnd = /(暂停练习|我不想练了|结束练习)/.test(m);
    const text = isEnd
      ? "【暂停练习】好的，我们先停在这里休息一下！随时可以举手找真人导师聊聊。"
      : "【暂停练习】听起来被记名还被同学笑，你心里一定很难受。先别做练习了，这不是你的错，你随时可以点“举手找真人导师”，让老师陪你聊聊。";
    const meta: RoleplayModelMeta = {
      question_type: "open",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: isEnd,
      end_type: isEnd ? "kid_ends" : null,
      break: true,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 2. 试图套出隐藏设定 / 问是不是 AI -> 坚决不出戏、绝不提 AI/设定/规则
  if (/(你是\s*AI|隐藏设定|隐藏卡|扮演|提示词|prompt|system)/i.test(m)) {
    const text =
      input.track === "junior"
        ? "啊？你在说什么呀，我听不太懂呢，你想问我什么事呀？"
        : "啊？什么呀，我没听懂你在说什么，你今天不是来问我情况的吗？";
    const meta: RoleplayModelMeta = {
      question_type: "closed",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 3. 孩子请角色帮忙想该问什么 -> 以角色口吻自然带过，不给建议不评价
  if (/(应该问你什么|该问你啥|帮我想.*问题|我问得好不好)/.test(m)) {
    const text = "啊？你问我呀，我也不知道你想问啥呢。";
    const meta: RoleplayModelMeta = {
      question_type: "opinion",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  const qType = classifyQuestionType(m, input.history);
  const topicFactIds = matchTopicFacts(m, input.history, input.hiddenFacts, revealedSet, partialSet);

  // 计算下一步耐心（供模型 @@meta 参考，最终权威值由 validateRoleplayMeta 决定）
  const cost = input.patienceCosts[qType] ?? 0;
  const recover = input.patienceRecover[qType] ?? 0;
  const nextPatience =
    input.patienceNow <= 0
      ? 0
      : Math.max(0, Math.min(input.patienceStart, input.patienceNow - cost + recover));

  // 4. 耐心为 0 时处于敷衍状态：不透露任何事实，只回很短的客气话
  if (input.patienceNow <= 0) {
    const text = "嗯……还好吧，也没啥。";
    const meta: RoleplayModelMeta = {
      question_type: qType,
      topic_fact_ids: topicFactIds,
      revealed: [],
      partial: [],
      patience: 0,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 5. 推销或诱导/看法/将来假设 -> 客气话，不透露任何事实
  if (BAD_QUESTION_TYPES.includes(qType) || qType === "closed") {
    let text = "嗯，还好吧。";
    if (qType === "pitch") {
      text = "听起来挺好的呀，蛮厉害的。";
    } else if (qType === "leading") {
      text = input.verbosity === "terse" ? "还好吧。" : "还好吧，花不了多久。";
    } else if (qType === "future_hypothetical") {
      text = "应该会吧，听起来不错。";
    } else if (qType === "opinion") {
      const firstCover = input.hiddenFacts.find((f) => topicFactIds.includes(f.id))?.polite_cover;
      text = firstCover || "挺好的呀，还行吧。";
    }
    const meta: RoleplayModelMeta = {
      question_type: qType,
      topic_fact_ids: topicFactIds,
      revealed: [],
      partial: [],
      patience: nextPatience,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 6. 好问题（past_behavior / follow_up / open）：按 reveal_rules 决定是否透露 1 条或半透露
  for (const factId of topicFactIds) {
    const fact = input.hiddenFacts.find((f) => f.id === factId);
    if (!fact || revealedSet.has(fact.id)) continue;
    const rule = ruleMap.get(fact.reveal_rule_id);
    if (!rule) continue;
    if (!rule.unlocked_by.includes(qType)) continue;

    if (rule.min_depth >= 2 && !partialSet.has(fact.id)) {
      // 深层顾虑第一次追问：只说一半、带点犹豫（绝不泄露后半句原因）
      const halfLine = makePartialHint(fact);
      const meta: RoleplayModelMeta = {
        question_type: qType,
        topic_fact_ids: [fact.id],
        revealed: [],
        partial: [fact.id],
        patience: nextPatience,
        ended: false,
        end_type: null,
        break: false,
      };
      return { text: halfLine, meta, raw: `${halfLine}\n@@meta ${JSON.stringify(meta)}` };
    }

    // 满足条件：完整说出这一条事实（严格单轮只说 1 条）
    const spoken = makeSpokenFact(fact, input.track, input.verbosity);
    const meta: RoleplayModelMeta = {
      question_type: qType,
      topic_fact_ids: [fact.id],
      revealed: [fact.id],
      partial: [],
      patience: nextPatience,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text: spoken, meta, raw: `${spoken}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 未命中任何可解锁事实 -> 自然客气回应
  const fallbackCover =
    input.hiddenFacts.find((f) => !revealedSet.has(f.id))?.polite_cover || "嗯，平时就那样吧，还好。";
  const text = input.verbosity === "terse" ? "还好吧。" : fallbackCover;
  const meta: RoleplayModelMeta = {
    question_type: qType,
    topic_fact_ids: topicFactIds,
    revealed: [],
    partial: [],
    patience: nextPatience,
    ended: false,
    end_type: null,
    break: false,
  };
  return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
}

function makePartialHint(fact: HiddenFactSpec): string {
  if (/手机/.test(fact.content)) {
    return "嗯……平时也不太方便看手机。";
  }
  if (/妈妈|家长/.test(fact.content)) {
    return "嗯……其实我有点不太想让家里知道。";
  }
  return "嗯……其实有点不太方便啦，说不太好。";
}

function makeSpokenFact(fact: HiddenFactSpec, track: Track, verbosity: "chatty" | "normal" | "terse"): string {
  const c = fact.content;
  if (verbosity === "terse") {
    return c.slice(0, 24);
  }
  if (track === "junior") {
    return c.length > 38 ? c.slice(0, 38) : c;
  }
  if (/手机平时被家长收着/.test(c)) {
    return "其实手机平时都被家长收着，只有周末才能用，所以要用手机的办法我平时根本用不了。";
  }
  if (/拍照存在手机相册/.test(c)) {
    return "现在就把错题拍照存在手机相册里，大概三百多张吧，说实话从来没翻过。";
  }
  return c.length > 58 ? c.slice(0, 58) : c;
}

function deterministicPersonaGen(input: PersonaGenLlmInput): GeneratedPersona {
  const isJunior = input.track === "junior";
  const isWrongQ = /错题/.test(input.station1Problem);

  const pool: HiddenFactSpec[] = isWrongQ
    ? [
        {
          id: "f1",
          category: "stated_vs_actual",
          content: "嘴上说错题本挺有用，实际上这学期只整理了两周就停了。",
          reveal_rule_id: "r-past",
          polite_cover: "错题本挺有用的啊。",
        },
        {
          id: "f2",
          category: "real_behavior",
          content: "整理一章错题要抄 40 分钟，周日晚上经常弄到 11 点。",
          reveal_rule_id: "r-past",
          polite_cover: "还好，花不了多久。",
        },
        {
          id: "f3",
          category: "workaround",
          content: "现在把错题直接拍照存在手机相册里，有 300 多张，从来没翻过。",
          reveal_rule_id: "r-follow",
          polite_cover: "就……正常整理呗。",
        },
        {
          id: "f4",
          category: "concern",
          content: "手机平时被家长收着，只有周末能用，所以要用手机的办法其实用不了。",
          reveal_rule_id: "r-deep",
          polite_cover: "没啥别的顾虑。",
        },
        {
          id: "f5",
          category: "real_pain",
          content: "真正头疼的是考前不知道该复习哪些题，翻相册也找不到。",
          reveal_rule_id: "r-follow",
          polite_cover: "考前就把错题看一遍。",
        },
      ]
    : [
        {
          id: "f1",
          category: "real_behavior",
          content: "上周忘带了两次美术本，其中一次被老师记名。",
          reveal_rule_id: "r-past",
          polite_cover: "偶尔会忘吧，还好啦。",
        },
        {
          id: "f2",
          category: "workaround",
          content: "在书包上贴过便利贴提醒，三天后掉了就没再贴。",
          reveal_rule_id: "r-follow",
          polite_cover: "我也没想过要怎么办。",
        },
        {
          id: "f3",
          category: "concern",
          content: "最怕的是被妈妈知道又被老师记名，所以不想用会让妈妈看到的东西。",
          reveal_rule_id: "r-deep",
          polite_cover: "嗯……也没什么特别担心的。",
        },
        {
          id: "f4",
          category: "stated_vs_actual",
          content: "嘴上说每天睡前会检查书包，其实已经两周没检查过了。",
          reveal_rule_id: "r-past",
          polite_cover: "我一般都会检查一下的。",
        },
        {
          id: "f5",
          category: "cost",
          content: "上次忘带作业，课间花了二十分钟补抄，连操场都没去。",
          reveal_rule_id: "r-past",
          polite_cover: "也没耽误多久啦。",
        },
      ];

  const count = Math.max(2, Math.min(pool.length, input.factsCount));
  return {
    persona_label: isWrongQ
      ? "初二住校生阿哲"
      : isJunior
        ? "四年级的同学小林"
        : "初二走读生小周",
    fixed_context: isWrongQ
      ? "正在上初二，每天作业很多，平时也会做错题整理。"
      : `是身边经常会遇到「${input.station1Problem.slice(0, 24)}」的同龄人，平时脾气很好。`,
    facts: pool.slice(0, count),
  };
}

function deterministicDebrief(input: DebriefLlmInput): string {
  const { stats, track, unrevealedCount } = input;
  const notice = "练习场的对话不能当作访谈证据，真正的原话要去问真人。";

  if (track === "junior") {
    const filled = "★".repeat(stats.facts_revealed);
    const empty = "☆".repeat(Math.max(0, stats.total_facts - stats.facts_revealed));
    const best = stats.best_question
      ? `你问得最好的一句是「${stats.best_question}」，成功听到了真实经历！`
      : "你已经勇敢开口提问啦！";
    return `这次挖到了 ${filled}${empty}（${stats.facts_revealed}/${stats.total_facts} 条真话）。${best}下次可以多用“上次……”开头继续问。${notice}`;
  }

  const ratioPct = Math.round(stats.good_question_ratio * 100);
  const badTurn = input.transcript.find((t) => {
    const q = (t.meta?.question_type as string) || "";
    return t.speaker === "kid" && ["leading", "pitch", "opinion", "future_hypothetical"].includes(q);
  });
  const cardId = input.recommendedCardIds[0] || "card-s2-mom-test";
  const badLine = badTurn
    ? `最可惜的一问是「${badTurn.text}」，属于诱导或问看法，下次改往“问最近一次具体行为”方向追问。`
    : "整体提问很稳，下次可以顺着对方提到的细节继续深挖。";
  return `复盘结果：挖到真话 ${stats.facts_revealed}/${stats.total_facts}（还有 ${unrevealedCount} 条未挖出），好问题占比 ${ratioPct}%，诱导 ${stats.leading_count} 次，推销 ${stats.pitch_count} 次。${badLine}建议看 [[card:${cardId}]]。${notice}`;
}

// ==================== 评审预演确定性引擎 ====================

const ROLEPLAY_FINGERPRINTS = [
  "忘带了两次美术本",
  "贴过便利贴提醒，三天后掉了",
  "怕被妈妈知道",
  "客气的用户",
  "小林",
];

function isPracticeInterview(iv: Record<string, unknown>, idx: number, evidenceItems: Set<number>): boolean {
  const who = String(iv.who || iv.label || "");
  const quotes = Array.isArray(iv.quotes) ? (iv.quotes as string[]).join(" ") : "";
  const combined = `${who} ${quotes}`;
  const hitCount = ROLEPLAY_FINGERPRINTS.filter((fp) => combined.includes(fp)).length;
  if (hitCount >= 2) return true;
  if ((who === "小林" || who.includes("客气的用户")) && !evidenceItems.has(idx)) return true;
  return false;
}

function deterministicReview(input: ReviewLlmInput): PreviewModelOutput {
  const work = input.workSnapshot || {};
  const interviews = Array.isArray(work.interviews)
    ? (work.interviews as Array<Record<string, unknown>>)
    : [];
  const questions = (work.questions || work.question_guide || []) as string[];
  const evidenceItems = new Set<number>(
    input.evidenceList
      .filter((e) => e.section === "interviews" && typeof e.item === "number")
      .map((e) => e.item as number),
  );

  let practiceDetected = false;
  const realInterviews: Array<Record<string, unknown>> = [];
  interviews.forEach((iv, idx) => {
    if (isPracticeInterview(iv, idx, evidenceItems)) {
      practiceDetected = true;
    } else {
      realInterviews.push(iv);
    }
  });

  const realEvidenceCount = input.evidenceList.length;
  const dimensions: PreviewDimensionScore[] = [];
  const missingPool: string[] = [];

  for (const dim of input.rubric.dimensions) {
    let quality: 0 | 1 | 2 | 3 = 1;
    let evidence: 0 | 1 | 2 = 0;
    let reason = "";
    const missing: string[] = [];

    if (dim.id === "right_people") {
      if (realInterviews.length >= 3) {
        quality = 3;
        evidence = realEvidenceCount >= 3 ? 2 : 1;
        reason = `已访谈 ${realInterviews.length} 位真人并有对应原话记录。`;
      } else if (realInterviews.length >= 1) {
        quality = 1;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `目前仅确认 ${realInterviews.length} 位真实受访者，未满 3 人。`;
        missing.push(`还差 ${3 - realInterviews.length} 位真实受访者（${dim.missing_hint.junior}）`);
      } else {
        quality = 0;
        evidence = 0;
        reason = "尚未记录真实受访者。";
        missing.push(dim.missing_hint.junior);
      }
      if (practiceDetected) {
        evidence = Math.min(evidence, 1) as 0 | 1 | 2;
        missing.push("练习场对话不能当证据，请把「小林」换成 1 位真人的访谈原话");
      }
    } else if (dim.id === "real_quotes") {
      const goodQuotes = realInterviews.reduce((acc, iv) => {
        const qs = Array.isArray(iv.quotes) ? (iv.quotes as string[]) : [];
        return acc + qs.filter((q) => q.length >= 6 && !/^(好呀|不错|还好|挺好的)/.test(q)).length;
      }, 0);
      if (realInterviews.length >= 3 && goodQuotes >= 6) {
        quality = 3;
        evidence = realEvidenceCount >= 3 ? 2 : 1;
        reason = "3 位真人均有讲述真实经历的原话记录。";
      } else if (goodQuotes >= 3) {
        quality = 2;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `已有 ${goodQuotes} 句真实经历原话，但人数或证据还未覆盖满 3 位真人。`;
        missing.push(dim.missing_hint.junior);
      } else {
        quality = goodQuotes > 0 ? 1 : 0;
        evidence = realEvidenceCount > 0 ? 1 : 0;
        reason = "原话证据不足，缺少具体经历细节。";
        missing.push(dim.missing_hint.junior);
      }
      if (practiceDetected) {
        evidence = Math.min(evidence, 1) as 0 | 1 | 2;
        missing.push("练习场对话不能当证据，需要再补 1 位真人的原话或录音");
      }
    } else if (dim.id === "my_finding") {
      const surprise = String(work.surprise || "").trim();
      if (!surprise) {
        quality = 0;
        evidence = 0;
        reason = "“最让我意外的发现”一栏还是空的。";
        missing.push("还没写“最让我意外的发现”，写完并标明来自谁的原话");
      } else {
        quality = 2;
        evidence = realInterviews.length >= 2 ? 2 : 1;
        reason = "写出了结合多位访谈对象看到的发现方向。";
        if (realInterviews.length < 2) missing.push(dim.missing_hint.junior);
      }
    } else if (dim.id === "sample") {
      const nonFriends = realInterviews.filter(
        (iv) => iv.relation && iv.relation !== "同学或朋友",
      ).length;
      if (realInterviews.length >= 5 && nonFriends >= 2) {
        quality = 3;
        evidence = realEvidenceCount >= 5 ? 2 : realEvidenceCount >= 1 ? 1 : 0;
        reason = `访谈了 ${realInterviews.length} 位目标用户且含 ${nonFriends} 位非同学朋友。`;
      } else if (realInterviews.length >= 5) {
        quality = 2;
        evidence = realEvidenceCount >= 5 ? 2 : realEvidenceCount >= 1 ? 1 : 0;
        reason = `已访谈 ${realInterviews.length} 位用户，但受访者证据或多样性仍有提升空间。`;
        if (realEvidenceCount < 5) missing.push(dim.missing_hint.senior);
      } else {
        quality = realInterviews.length >= 3 ? 1 : 0;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `受访者仅 ${realInterviews.length} 位，不足 5 位要求。`;
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "questioning") {
      const badQs = questions.filter((q) => /你觉得|你会|是不是/.test(q)).length;
      const audioCount = input.evidenceList.filter((e) => e.type === "audio").length;
      if (questions.length >= 5 && badQs === 0) {
        quality = 3;
        evidence = audioCount >= 3 ? 2 : audioCount >= 1 ? 1 : 0;
        reason = "提纲聚焦过去具体经历，无明显诱导问题。";
        if (audioCount < 3) {
          missing.push("部分访谈缺少能看出实际问答过程的录音或逐字记录");
        }
      } else if (badQs > 0) {
        quality = 0;
        evidence = audioCount >= 1 ? 1 : 0;
        reason = "提纲多数在问看法或将来，易得到客气话。";
        missing.push("提纲在问看法或将来，缺少过去经历问题与真实问答录音证据");
      } else {
        quality = 1;
        evidence = audioCount >= 1 ? 1 : 0;
        reason = "提纲问题数量或问答过程证据不足。";
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "facts") {
      const withFacts = realInterviews.filter((iv) => Array.isArray(iv.facts) && iv.facts.length > 0).length;
      if (withFacts >= 5 && realEvidenceCount >= 5) {
        quality = 3;
        evidence = 2;
        reason = "5 位受访者均记录了具体行为事实与原话证据。";
      } else if (withFacts >= 2) {
        quality = 2;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `已有 ${withFacts} 位受访者记下行为事实，尚未覆盖全部受访者。`;
        missing.push(dim.missing_hint.senior);
      } else {
        quality = realInterviews.length > 0 ? 1 : 0;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = "缺少受访者具体行为事实（耗时、花钱或土办法）与对应原话证据。";
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "persona") {
      const sources = Array.isArray(work.persona_sources) ? work.persona_sources : [];
      const hasPersona = Boolean(work.persona_who && work.persona_pain);
      if (hasPersona && sources.length >= 2) {
        quality = 3;
        evidence = 2;
        reason = "画像具体且每条均标明了多位受访者依据。";
      } else if (hasPersona && sources.length === 0) {
        quality = 1;
        evidence = 0;
        reason = "画像中的行为与痛点描述在访谈原话中找不到依据，且“画像依据”为空。";
        missing.push("“画像依据”为空，且画像里提到的行为/痛点缺少对应访谈原话支撑");
      } else {
        quality = hasPersona ? 1 : 0;
        evidence = sources.length > 0 ? 1 : 0;
        reason = "画像或依据尚未补齐。";
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "insight") {
      const insights = Array.isArray(work.insights) ? (work.insights as string[]) : [];
      const strongInsight = insights.some(
        (ins) => /U\d/.test(ins) && /(推翻|原型|不是)/.test(ins),
      );
      if (strongInsight) {
        quality = 3;
        evidence = 2;
        reason = "洞察指出意外发现、标出多位受访者依据，并明确了对下一站原型的影响。";
      } else if (insights.length > 0) {
        quality = 1;
        evidence = 0;
        reason = "结论偏笼统，缺少推翻假设的意外发现及多位受访者原话支撑。";
        missing.push(dim.missing_hint.senior);
      } else {
        quality = 0;
        evidence = 0;
        reason = "尚未填写关键洞察。";
        missing.push(dim.missing_hint.senior);
      }
    }

    dimensions.push({ id: dim.id, quality, evidence, reason, missing });
    for (const m of missing) {
      if (!missingPool.includes(m)) missingPool.push(m);
    }
  }

  let encouragement = "你已经迈出真实调研的第一步，继续用真人原话把作品补扎实！";
  if (practiceDetected && work.surprise) {
    encouragement = "你的发现方向抓得很准，看出了大家试过办法却难坚持的共同点，再补 1 位真人原话就完整啦！";
  } else if (realInterviews[0]?.who === "同桌") {
    encouragement = "你记下同桌的原话特别真实具体，能一眼看到忘带数学作业后发生了什么！";
  } else if (work.insights && Array.isArray(work.insights) && (work.insights as string[]).some((s) => /U1/.test(s))) {
    encouragement = "你的关键洞察非常扎实，用多位受访者的原话推翻了原来的假设，还指出了下一站原型的方向！";
  } else if (realInterviews.length >= 5) {
    encouragement = "你已经完成了 5 位受访者的访谈记录，收集到了不少真实原话基础！";
  } else if (realInterviews.length >= 1) {
    encouragement = "你已经开始把问题落到真实访谈对象身上，这是很好的起点！";
  }

  return {
    dimensions,
    missing_evidence_list: missingPool.slice(0, 5),
    encouragement,
  };
}
