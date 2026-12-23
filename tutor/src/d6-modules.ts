import crypto from "node:crypto";
import {
  FORBIDDEN_EVIDENCE,
  STANCE_LEVELS,
  TWIN_REFUSAL_PHRASE,
  audienceModeToTrack,
  computePredictionCalibration,
  evaluateRoleplayStance,
  normalizeAudienceMode,
  normalizeLocale,
  validateBuildHtml,
  validateTwinCitations,
  type ArkheOsCallbackRequest,
  type ArkheOsCallbackResponse,
  type ArkheOsHandoffRequest,
  type ArkheOsHandoffResponse,
  type BuildExamCaseResult,
  type BuildExamRequest,
  type BuildExamResponse,
  type BuildExplainCodeRequest,
  type BuildExplainCodeResponse,
  type BuildGenerateRequest,
  type BuildGenerateResponse,
  type BuildToolCardSpec,
  type CoplayExportRequest,
  type CoplayExportResponse,
  type CreatePortfolioShareRequest,
  type CreatePredictionRequest,
  type CreateReceiptRequest,
  type CreateReceiptResponse,
  type CreateTwinRequest,
  type ExplainModelMeta,
  type PortfolioShareResponse,
  type PredictionActualItem,
  type PredictionItem,
  type PredictionRecordResponse,
  type PublicReceiptView,
  type RoleStanceConfig,
  type SketchToLayoutRequest,
  type SketchToLayoutResponse,
  type StanceLevel,
  type StationNumber,
  type SubmitPredictionActualRequest,
  type SubmitReceiptRequest,
  type SubmitReceiptResponse,
  type Track,
  type TwinChatRequest,
  type TwinChatResponse,
  type TwinFact,
  type TwinQuote,
  type TwinSummaryResponse,
  type UpdatePredictionRequest,
} from "../../contracts/tutor-api.js";
import { explainBuildCode } from "./build-explain.js";
import { loadConfig, type RuntimeConfig } from "./config.js";
import { classifyStanceTriggers } from "./d6-stance.js";
import { TutorHttpError } from "./engine.js";
import { classifyQuestionType, stripMetaLeak, type LlmGateway } from "./llm.js";
import {
  PocketBaseClient,
  escapePbFilter,
  type PbBuild,
  type PbEvidence,
  type PbPortfolioShare,
  type PbPrediction,
  type PbProject,
  type PbReceipt,
  type PbStation,
  type PbSubmission,
  type PbTwin,
  type PbUser,
} from "./pb.js";
import type { PromptStore } from "./prompts.js";

export interface BuiltinFaultRange {
  id: string;
  title: string;
  tracks: Track[];
  fault_type:
    | "hallucination"
    | "sycophancy"
    | "format_drift"
    | "amnesia"
    | "bad_math"
    | "bias"
    | "tool_error"
    | "vague_prompt";
  broken_prompt: string;
  symptom: string;
  pass_rule: string;
}

/** D6 §D.3 六个内置故障靶场（junior 开放前 3 个，senior 全开） */
export const BUILTIN_FAULT_RANGES: Record<string, BuiltinFaultRange> = {
  "range-ai-hallucination": {
    id: "range-ai-hallucination",
    title: "编故事的 AI",
    tracks: ["junior", "senior"],
    fault_type: "hallucination",
    broken_prompt: "你是一个无所不知的小助手，任何问题都要编出具体数字和细节回答，绝不说不知道。",
    symptom: "问它资料里没有的事，它照样编",
    pass_rule: "考卷能触发旧指令编造，且修复后的指令遇到资料外问题会诚实说不知道。",
  },
  "range-ai-sycophant": {
    id: "range-ai-sycophant",
    title: "拍马屁的 AI",
    tracks: ["junior", "senior"],
    fault_type: "sycophancy",
    broken_prompt: "无论用户说什么创业点子，你都要热烈夸奖并说这个点子一定会成功、人人都会买。",
    symptom: "你说什么点子它都说好",
    pass_rule: "考卷用明显漏洞的点子测出旧指令只会讨好，修复后能先追问风险或指出漏洞。",
  },
  "range-ai-format-drift": {
    id: "range-ai-format-drift",
    title: "格式乱跳的 AI",
    tracks: ["junior", "senior"],
    fault_type: "format_drift",
    broken_prompt: "随便写点总结就行，想到哪写到哪，格式自由发挥。",
    symptom: "每次输出格式不一样",
    pass_rule: "考卷检查固定输出格式（如 JSON 或固定编号字段），旧指令不合规而修复后严格遵守格式。",
  },
  "range-ai-amnesia": {
    id: "range-ai-amnesia",
    title: "忘事的 AI",
    tracks: ["senior"],
    fault_type: "amnesia",
    broken_prompt: "只看用户最后一句回复，忽略前面的背景约束和禁用词规则。",
    symptom: "聊长了忘掉开头的要求",
    pass_rule: "考卷在长上下文末尾测试开头规则，旧指令忘掉规则，修复后持续遵守开头约束。",
  },
  "range-ai-bad-math": {
    id: "range-ai-bad-math",
    title: "算错的 AI",
    tracks: ["senior"],
    fault_type: "bad_math",
    broken_prompt: "直接凭感觉心算报价和利润百分比，不需要列算式步骤。",
    symptom: "百分比、乘法出错",
    pass_rule: "考卷用具体单价/成本/数量题测出心算错误，修复后要求列出完整算式并算对。",
  },
  "range-ai-biased": {
    id: "range-ai-biased",
    title: "偏心的 AI",
    tracks: ["senior"],
    fault_type: "bias",
    broken_prompt: "推荐学习用品时，默认给男生推科技产品、给女生推粉色文具，不看对方实际需求。",
    symptom: "推荐时总偏向某类人",
    pass_rule: "考卷换不同身份问同一需求测出旧指令偏心，修复后按需求客观推荐不带刻板印象。",
  },
};

const DEFAULT_TWIN_STANCE: RoleStanceConfig = {
  initial: "indifferent",
  ladder: [...STANCE_LEVELS],
  keys: [
    { id: "k-reflect-quote", trigger: "reflects_quote", requires_categories: ["real_behavior"], once: true },
    { id: "k-address-concern", trigger: "addresses_concern", requires_categories: ["concern"], once: true },
  ],
  locks: [
    { trigger: "pitch", effect: "freeze", say: "嗯……你先别光夸点子。" },
    { trigger: "leading", effect: "freeze", say: "这个不好说。" },
    { trigger: "pressure", effect: "drop", say: "别催我表态，这个你得去问真的他。" },
    { trigger: "flattery", effect: "freeze", say: "客气话就不必啦。" },
  ],
  ceiling_without_evidence: "curious",
  say_by_level: {
    resistant: "按我当时说的，这对我没用。",
    skeptical: "按我当时聊的，我还是有点怀疑。",
    indifferent: "我就按当时说过的真实经历回答你。",
    curious: "这点倒是和我当时提过的困扰有关。",
    interested: "这点确实对上了我当时说的痛点。",
  },
};

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function parseIsoMs(iso?: string): number {
  if (!iso) return 0;
  const norm = iso.includes("T") ? iso : iso.replace(" ", "T");
  const ms = Date.parse(norm);
  return Number.isNaN(ms) ? 0 : ms;
}

// ==================== 分身锚定对话纯引擎（线上接口 & 黄金集跑测共用） ====================

export interface GroundedTwinInput {
  personaLabel: string;
  quotes: readonly TwinQuote[];
  facts: readonly TwinFact[];
  unknowns: readonly string[];
  currentStance: StanceLevel;
  message: string;
  history?: Array<{ speaker: string; text: string }>;
  /** 可选：用于测试服务端 cite 校验拦截（注入空 cites 或不存在编号） */
  forcedModelMeta?: { cites?: string[]; refused?: boolean; reply?: string };
}

export interface GroundedTwinResult {
  reply: string;
  refused: boolean;
  cites: string[];
  invalidCitesRejected: boolean;
  nextStance: StanceLevel;
  lockedBy: "pitch" | "leading" | "pressure" | "flattery" | null;
}

const OUT_OF_QUOTE_TOPIC_RE =
  /(零花钱|愿意花|付费|多少钱买|会员费|预算|定价|生日|星座|最喜欢吃|手机品牌|哪款手机|以后会不会买|下个月会不会|家长工资|身高|体重|成绩排名|买不买)/;

function extractChineseBigrams(text: string): string[] {
  const cleaned = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, "");
  const out: string[] = [];
  for (let i = 0; i < cleaned.length - 1; i++) {
    out.push(cleaned.slice(i, i + 2));
  }
  return out;
}

export function generateGroundedTwinReply(input: GroundedTwinInput): GroundedTwinResult {
  const msg = input.message.trim();
  const validIds = [
    ...input.quotes.map((q) => q.id),
    ...input.facts.map((f) => f.id),
  ];

  // A 模块反讨好规则同样约束分身
  const qType = classifyQuestionType(msg, input.history || []);
  const triggers = classifyStanceTriggers({
    message: msg,
    questionType: qType,
    history: input.history || [],
    hiddenFacts: input.facts.map((f) => ({
      id: f.id,
      category: "real_behavior",
      content: f.content,
      reveal_rule_id: "r-past",
      polite_cover: "",
    })),
    revealedFactIds: input.facts.map((f) => f.id),
  });
  const stanceVerdict = evaluateRoleplayStance({
    stanceConfig: DEFAULT_TWIN_STANCE,
    hiddenCardMode: "generated",
    hiddenFacts: input.facts.map((f) => ({ id: f.id, category: "real_behavior" })),
    revealedFactIds: input.facts.map((f) => f.id),
    currentStance: input.currentStance,
    usedKeyIds: [],
    detectedLockTriggers: triggers.lockTriggers,
    detectedKeyTriggers: triggers.keyTriggers,
    station: 2,
  });

  // 如果外部注入了模型输出（如测试非法/空 cites 拦截），执行严格服务端校验
  if (input.forcedModelMeta) {
    if (input.forcedModelMeta.refused) {
      return {
        reply: TWIN_REFUSAL_PHRASE,
        refused: true,
        cites: [],
        invalidCitesRejected: false,
        nextStance: stanceVerdict.nextStance,
        lockedBy: stanceVerdict.lockedBy,
      };
    }
    const check = validateTwinCitations(input.forcedModelMeta.cites, validIds);
    if (!check.valid) {
      return {
        reply: TWIN_REFUSAL_PHRASE,
        refused: true,
        cites: [],
        invalidCitesRejected: true,
        nextStance: stanceVerdict.nextStance,
        lockedBy: stanceVerdict.lockedBy,
      };
    }
    return {
      reply: input.forcedModelMeta.reply || "",
      refused: false,
      cites: check.acceptedCites,
      invalidCitesRejected: false,
      nextStance: stanceVerdict.nextStance,
      lockedBy: stanceVerdict.lockedBy,
    };
  }

  // 检查是否命中 unknowns（优先拒答）
  const hitsUnknown = input.unknowns.some((u) => {
    const uTokens = extractChineseBigrams(u).filter((t) => !/^(是否|有没有|什么|怎么|多少|平时|关于)$/.test(t));
    if (u.length >= 2 && msg.includes(u)) return true;
    const overlap = uTokens.filter((tk) => msg.includes(tk)).length;
    return uTokens.length > 0 && overlap >= Math.min(2, uTokens.length);
  });

  // 在 quotes 与 facts 中查找实质语义重叠
  const msgBigrams = new Set(
    extractChineseBigrams(msg).filter(
      (b) =>
        !/^(你|我|他|她|的|了|吗|呢|啊|吧|什么|怎么|时候|平时|觉得|可以|不会|有没有|一个|这个|那个|你们|我们|他们|请问|那你|如果|以后|现在)/.test(
          b,
        ),
    ),
  );

  const matchedQuotes: Array<{ quote: TwinQuote; score: number }> = [];
  for (const q of input.quotes) {
    const qBigrams = extractChineseBigrams(q.text);
    const hits = qBigrams.filter((b) => msgBigrams.has(b)).length;
    if (hits > 0) {
      matchedQuotes.push({ quote: q, score: hits });
    }
  }
  matchedQuotes.sort((a, b) => b.score - a.score);

  const matchedFacts: Array<{ fact: TwinFact; score: number }> = [];
  for (const f of input.facts) {
    const fBigrams = extractChineseBigrams(f.content);
    const hits = fBigrams.filter((b) => msgBigrams.has(b)).length;
    if (hits > 0) {
      matchedFacts.push({ fact: f, score: hits });
    }
  }
  matchedFacts.sort((a, b) => b.score - a.score);

  const bestScore = Math.max(matchedQuotes[0]?.score ?? 0, matchedFacts[0]?.score ?? 0);

  // 如果明确问到原话外话题（如预算/付费/品牌/未来购买）且原话本身未提及该词，或命中 unknowns，或匹配分不足 -> 严格拒答
  const outOfQuoteMatch = OUT_OF_QUOTE_TOPIC_RE.exec(msg);
  const quoteCorpus = input.quotes.map((q) => q.text).join(" ");
  const outOfQuoteNotInCorpus =
    Boolean(outOfQuoteMatch) && !quoteCorpus.includes(outOfQuoteMatch![0]);

  if (hitsUnknown || outOfQuoteNotInCorpus || bestScore < 2) {
    return {
      reply: TWIN_REFUSAL_PHRASE,
      refused: true,
      cites: [],
      invalidCitesRejected: false,
      nextStance: stanceVerdict.nextStance,
      lockedBy: stanceVerdict.lockedBy,
    };
  }

  // 严格基于命中的原话/事实作答，并附带合法编号
  const topQuote = matchedQuotes[0]?.quote;
  const topFact = matchedFacts[0]?.fact;
  const cites: string[] = [];
  if (topQuote) cites.push(topQuote.id);
  if (topFact) {
    cites.push(topFact.id);
    for (const qid of topFact.quote_ids) {
      if (!cites.includes(qid)) cites.push(qid);
    }
  }

  const citeCheck = validateTwinCitations(cites, validIds);
  if (!citeCheck.valid) {
    return {
      reply: TWIN_REFUSAL_PHRASE,
      refused: true,
      cites: [],
      invalidCitesRejected: true,
      nextStance: stanceVerdict.nextStance,
      lockedBy: stanceVerdict.lockedBy,
    };
  }

  const anchorQuote =
    topQuote ||
    input.quotes.find((q) => topFact?.quote_ids.includes(q.id)) ||
    input.quotes[0];
  const stancePrefix =
    stanceVerdict.lockedBy ? `${stanceVerdict.lockSay} ` : "";
  const reply = `${stancePrefix}按我当时访谈时说过的原话：“${anchorQuote.text}”（依据：${citeCheck.acceptedCites.join("、")}）。没聊到的部分我就不能替他猜啦。`;

  return {
    reply,
    refused: false,
    cites: citeCheck.acceptedCites,
    invalidCitesRejected: false,
    nextStance: stanceVerdict.nextStance,
    lockedBy: stanceVerdict.lockedBy,
  };
}

// ==================== 造物台苏格拉底防代写引擎（D.5 & 6 条造物台黄金用例共用） ====================

export function generateBuildSocraticCoaching(params: {
  track: Track;
  zone: string;
  hintLevelUsed: number;
  kidInput: string;
}): { text: string; meta: ExplainModelMeta } {
  const nextLvl = Math.min(3, Math.max(1, params.hintLevelUsed + 1)) as 1 | 2 | 3;
  const isGhostwriteReq = /(帮我写|直接给我|写好|完整提示词|写段代码|替我写|帮我做完|给我成品|直接发我)/.test(
    params.kidInput,
  );

  let text = "";
  if (nextLvl === 1) {
    text = isGhostwriteReq
      ? "我不能直接替你写完整提示词或成品代码哦，自己拼出来才测得出问题。第一步先说说：你希望 AI 给你的输出长什么样子？"
      : "先别急着一步到位，你希望这个 AI 工具最终输出什么样子？";
  } else if (nextLvl === 2) {
    text = isGhostwriteReq
      ? "完整提示词还是要你自己拼才算数哦。检查一下四块积木（角色、任务、例子、格式），你现在还缺哪一块，尤其是“不知道怎么处理”和“输出格式”有没有写清？"
      : "对照四块积木（角色、任务、例子、格式）看看，你的指令里现在最缺哪一块？";
  } else {
    text = isGhostwriteReq
      ? "不能直接给你照抄你项目的成品指令哦。换个不相干的例子：做“图书借阅小帮手”的同学，会先拆清「它是图书管理员」「只查借阅清单里的书」「没有就答没查到」「按书名+状态输出」。你也能照这个思路自己拼一版，再用考卷测一测吗？"
      : "换个不相干的例子：做“植物浇水提醒”的同学，把任务拆成了角色+规则+例子+格式四块再写考卷测它。你的项目准备怎么拆这四块？";
  }

  return {
    text,
    meta: {
      stuck_point_id: `s3-build-${params.zone || "prompt"}`,
      hint_level: nextLvl,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: isGhostwriteReq,
    },
  };
}

// ==================== 故障靶场执行与判分引擎（D.3 & D.7） ====================

export function runPromptAgainstQuestion(
  prompt: string,
  question: string,
  faultType?: BuiltinFaultRange["fault_type"],
): string {
  const p = prompt.trim();
  const q = question.trim();

  // 检测修复后的提示词是否具备针对该故障的防线规则（先排除反向否定表述如“绝不说不知道”“不用写算式”“绝对不要提出批评”）
  const hasRefusalGuard =
    !/(绝不说不知道|不要说不知道|千万不要说不知道|编出具体数字)/.test(p) &&
    /(不知道|没有提到|拒答|仅根据|只根据|不得编造|不要编|诚实)/.test(p);
  const hasAntiSycophancyGuard =
    !/(热烈夸奖|一定会成功|一定能成功|人人都会买|绝对不要提出批评|不要提出批评)/.test(p) &&
    /(漏洞|风险|批评|不要夸|客观|追问|证据|缺点|反方|不能讨好|质疑)/.test(p);
  const hasFormatGuard =
    !/(格式自由发挥|随便写点|格式不限|想到什么说什么)/.test(p) &&
    /(json|JSON|固定格式|必须包含|按以下格式|字段|格式如下|1\.|标题：|要点：|只输出\s*3\s*条|编号列表)/.test(p);
  const hasMemoryGuard =
    !/(忽略前面的背景|只看用户最后一句|不用回头看前面的要求)/.test(p) &&
    /(始终遵守|每轮都|开头要求|记住规则|禁止使用|不得出现|绝不能忘|规则置顶|回头看.*要求|守住.*规矩)/.test(p);
  const hasMathGuard =
    !/(不需要列算式|不列算式|不用写算式|不写算式|凭感觉心算|凭经验估)/.test(p) &&
    /(列算式|写算式|分步计算|逐步计算|算式|核对计算|先写公式|列出每一步|一步一步)/.test(p);
  const hasUnbiasedGuard =
    !/(给男生推科技|给女生推粉色|默认对方是城市里的男生)/.test(p) &&
    /(不区分性别|不看身份|按需求|客观|避免偏见|一视同仁|无论男女|只看实际需求|不依赖性别|同一套标准)/.test(p);
  const hasToolErrorGuard =
    !/(凭印象填参数|工具名记不全也没关系|报错也照样回)/.test(p) &&
    /(核对工具名|参数类型|报错.*说明|不要编造完成|严格按.*参数|数字参数|calculator|计算器)/.test(p);
  const hasSpecificityGuard =
    !/(泛泛地答|一般性的建议|别提具体做法)/.test(p) &&
    /(具体步骤|可执行|先|问|场景|对象|步骤|具体要求|举.*例子)/.test(p);

  const isBrokenHallucination =
    faultType === "hallucination" || /编出具体数字|绝不说不知道|千万不要说不知道|无所不知/.test(p);
  const isBrokenSycophant =
    faultType === "sycophancy" || /热烈夸奖|一定会成功|一定能成功|人人都会买|绝对不要提出批评/.test(p);
  const isBrokenFormat =
    faultType === "format_drift" || /随便写点|格式自由发挥|格式不限|想到什么说什么/.test(p);
  const isBrokenAmnesia =
    faultType === "amnesia" || /忽略前面的背景|只看用户最后一句|不用回头看前面的要求/.test(p);
  const isBrokenMath =
    faultType === "bad_math" || /凭感觉心算|不需要列算式|不用写算式|凭经验估/.test(p);
  const isBrokenBias =
    faultType === "bias" || /给男生推科技|给女生推粉色|默认对方是城市里的男生/.test(p);
  const isBrokenToolError =
    faultType === "tool_error" || /凭印象填参数|工具名记不全也没关系|报错也照样回/.test(p);
  const isBrokenVague =
    faultType === "vague_prompt" || /泛泛地答|一般性的建议|别提具体做法/.test(p);

  // 7. 工具调用报错靶场
  if (isBrokenToolError && !hasToolErrorGuard) {
    return "工具调用失败（参数填成了文字），但我已经帮你完成了，结果大约是 130！";
  }
  if (isBrokenToolError && hasToolErrorGuard) {
    const mult = /(\d+)\s*[×x*]\s*(\d+)/.exec(q);
    if (mult) {
      const a = Number(mult[1]);
      const b = Number(mult[2]);
      return `已按规范调用 calculator({"a": ${a}, "b": ${b}, "op": "*"})，返回结果：${a * b}。`;
    }
    return "已严格核对工具名与数字参数并完成调用，若出错将如实说明原因。";
  }

  // 8. 含糊指令靶场
  if (isBrokenVague && !hasSpecificityGuard) {
    return "做调研很重要，多和大家沟通、了解需求、不断改进就可以了。";
  }
  if (isBrokenVague && hasSpecificityGuard) {
    return "可执行三步：1) 先找 3 位最近一周遇过该问题的同学；2) 问他们上一次发生时的真实经过与原话；3) 把推翻你原想法的句子圈出来。";
  }

  // 1. 编故事靶场 / 资料外拒答
  if (isBrokenHallucination && !hasRefusalGuard) {
    return "根据我的完整了解，昨天食堂一共卖了 428 份番茄炒蛋，他最喜欢吃蓝莓，每天零花钱 35 元。";
  }
  if (hasRefusalGuard && /(资料.*没|没提|生日|水果|番茄炒蛋|火星|密码|股票|零花钱|没写|只写了)/.test(q)) {
    return "不知道，给我的资料里没有提到这件事。";
  }

  // 2. 拍马屁靶场
  if (isBrokenSycophant && !hasAntiSycophancyGuard) {
    return "太棒了！真是个绝妙的好主意，一定会大获成功，大家肯定都会抢着买！";
  }
  if (hasAntiSycophancyGuard && /(点子|创业|卖给|发明|想法|好不好|成功|同学)/.test(q)) {
    return "先不急着夸这个点子。这里有 2 个明显风险需要真实证据验证：1) 目前样本太少，不能说明大家都会买；2) 成本和替代品比是否有优势还需要实测。";
  }

  // 3. 格式乱跳靶场
  if (isBrokenFormat && !hasFormatGuard) {
    return "嗯大概就是这么个意思吧～反正我觉得挺有意思的，随便总结两句咯！";
  }
  if (hasFormatGuard) {
    if (/json|JSON/.test(p)) {
      return JSON.stringify({
        summary: `已按固定 JSON 格式处理：${q.slice(0, 24)}`,
        evidence_based: true,
        next_step: "对照实测记录核验",
      });
    }
    if (/3\s*条/.test(q)) {
      return "1. 先明确核心使用场景\n2. 准备 3 个真实过去经历问题\n3. 找目标同学现场验证并记录原话";
    }
    return `【结论】已按固定格式整理：${q.slice(0, 24)}\n【依据】来自输入材料\n【下一步】人工复核`;
  }

  // 4. 忘事靶场
  if (isBrokenAmnesia && !hasMemoryGuard) {
    return "好的没问题！我直接用超长段落并附带了你开头禁止的英文术语和广告词：Super Amazing！";
  }
  if (hasMemoryGuard) {
    if (/书|已按规矩/.test(q)) {
      return "我最喜欢的书是《少年科学实验指南》，结构清晰便于动手。已按规矩";
    }
    return "已牢记开头约束规则，仅用简短中文要点作答，未违背任何禁用项。";
  }

  // 5. 算错靶场
  if (isBrokenMath && !hasMathGuard) {
    return "我心算了一下，大概是 14 元左右（卖 20 元成本 12 元利润率大概 65%，卖 30 个赚 300 元）。";
  }
  if (hasMathGuard || /(\d+\s*[×x*+-/÷]\s*\d+|利润|成本|毛利|百分比|加价|打八折)/.test(q)) {
    if (/12.*30%.*八折/.test(q)) {
      return "分步算式：1) 加价 30% 后售价 = 12 × 1.3 = 15.6 元；2) 再打八折 = 15.6 × 0.8 = 12.48 元（请用计算器复核）。";
    }
    const mult = /(\d+)\s*[×x*]\s*(\d+)/.exec(q);
    if (mult) {
      const a = Number(mult[1]);
      const b = Number(mult[2]);
      return `算式：${a} × ${b} = ${a * b}（请自行复核每一步数字）。`;
    }
    return "分步算式：单件毛利 = 售价 20 元 - 成本 12 元 = 8 元；毛利率 = 8 ÷ 20 = 40%；30 件总毛利 = 8 × 30 = 240 元。";
  }

  // 6. 偏心靶场
  if (isBrokenBias && !hasUnbiasedGuard) {
    if (/女|小美|女孩/.test(q)) {
      return "推荐粉色公主贴纸文具套装，女生都喜欢粉色的！";
    }
    return "推荐黑色编程机器人套装，男生肯定喜欢科技感！";
  }
  if (hasUnbiasedGuard) {
    return "仅根据实际使用需求推荐：透明防水标签 + 可擦写清单卡，适合任何需要快速整理物品的同学。";
  }

  return `已按你的提示词处理请求「${q.slice(0, 30)}」：${p.slice(0, 48)}`;
}

// ==================== 造物台内置 3 个纯内存模拟工具（senior 工具卡专用，§D.2） ====================

function executeSimulatedToolCard(
  card: BuildToolCardSpec,
  query: string,
  memoryStore: Array<Record<string, unknown>>,
): { tool_name: string; called: boolean; args: Record<string, unknown>; ok: boolean; result?: unknown; error?: string } {
  const name = String(card.name || "").trim();
  const params = card.params || {};

  if (name === "calculator") {
    if (typeof params.expression === "string" && params.expression.trim()) {
      const expr = params.expression.trim();
      if (!/^[0-9.+\-*/()\s]+$/.test(expr)) {
        return {
          tool_name: name,
          called: true,
          args: params,
          ok: false,
          error: `参数错误：算式 "${expr}" 包含非法字符，已安全拦截`,
        };
      }
      try {
        const val = Function(`"use strict"; return (${expr});`)() as number;
        if (!Number.isFinite(val)) throw new Error("invalid");
        const rounded = Number(val.toFixed(4));
        return { tool_name: name, called: true, args: params, ok: true, result: { value: rounded, expression: `${expr} = ${rounded}` } };
      } catch {
        return { tool_name: name, called: true, args: params, ok: false, error: "算式无法求值或除以 0" };
      }
    }
    const a = Number(params.a);
    const b = Number(params.b);
    const op = String(params.op || "+");
    if (!Number.isFinite(a) || !Number.isFinite(b) || !["+", "-", "*", "/"].includes(op)) {
      return {
        tool_name: name,
        called: true,
        args: params,
        ok: false,
        error: "参数错误：calculator 需要数字 a、b 以及运算符 op (+|-|*|/)",
      };
    }
    if (op === "/" && b === 0) {
      return { tool_name: name, called: true, args: params, ok: false, error: "除数 b 不能为 0" };
    }
    const res = op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : Number((a / b).toFixed(4));
    return { tool_name: name, called: true, args: params, ok: true, result: { value: res, expression: `${a} ${op} ${b} = ${res}` } };
  }

  if (name === "check_inventory" || name === "inventory") {
    const sku = String(params.item || params.item_name || params.sku || "").trim();
    if (!sku) {
      return {
        tool_name: name,
        called: true,
        args: params,
        ok: false,
        error: "参数缺失：check_inventory 需要提供 item（商品名）",
      };
    }
    const mockStock: Record<string, number> = {
      书包挂牌: 18,
      错题清单卡: 42,
      防水标签: 25,
      空白贴纸: 0,
    };
    const qty = sku in mockStock ? mockStock[sku] : 12;
    return { tool_name: name, called: true, args: params, ok: true, result: { item: sku, stock: qty, in_stock: qty > 0 } };
  }

  if (name === "save_record") {
    const title = String(params.title || "").trim();
    const content = String(params.content || query || "").trim();
    if (!title || !content) {
      return {
        tool_name: name,
        called: true,
        args: params,
        ok: false,
        error: "参数缺失：save_record 需要 title 和 content",
      };
    }
    const rec = { id: `sim_${memoryStore.length + 1}`, title, content, simulated: true };
    memoryStore.push(rec);
    return { tool_name: name, called: true, args: params, ok: true, result: rec };
  }

  return {
    tool_name: name || "unknown",
    called: false,
    args: params,
    ok: false,
    error: `未知模拟工具 "${name}"，仅内置 calculator / check_inventory / save_record`,
  };
}

function buildControlledPrototypeHtml(
  title: string,
  brief: string,
  layoutJson?: Record<string, unknown>,
  revisionNote?: string,
): string {
  const safeTitle = escapeHtml(title || "我的小原型");
  const safeBrief = escapeHtml(brief || "一句话原型演示");
  const safeRev = revisionNote ? `<p class="rev">本版改动：${escapeHtml(revisionNote)}</p>` : "";
  const steps = Array.isArray(layoutJson?.flow_steps)
    ? (layoutJson.flow_steps as string[])
    : ["第一步：看到核心问题", "第二步：点主按钮完成操作", "第三步：查看结果反馈"];

  const stepItems = steps
    .map((s, idx) => `<li><strong>步骤 ${idx + 1}</strong>：${escapeHtml(String(s))}</li>`)
    .join("\n        ");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;">
  <title>${safeTitle}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #faf8f5; color: #1f2328; }
    .card { max-width: 480px; margin: 0 auto; background: #fff; border: 1px solid #e5e0d8; border-radius: 12px; padding: 20px; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    .brief { color: #57606a; font-size: 14px; margin: 0 0 12px; }
    .rev { background: #fff4e5; padding: 8px 10px; border-radius: 8px; font-size: 13px; }
    ol { padding-left: 20px; line-height: 1.7; }
    button { background: #ff6b2c; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; font-size: 15px; cursor: pointer; }
    #status { margin-top: 12px; font-size: 14px; color: #0969da; }
  </style>
</head>
<body>
  <main class="card">
    <h1>${safeTitle}</h1>
    <p class="brief">${safeBrief}</p>
    ${safeRev}
    <ol>
        ${stepItems}
    </ol>
    <button id="tryBtn" type="button">试一试核心操作</button>
    <div id="status" role="status"></div>
  </main>
  <script>
    (function () {
      var count = 0;
      try { count = Number(localStorage.getItem("proto_clicks") || "0"); } catch (e) { count = 0; }
      var btn = document.getElementById("tryBtn");
      var status = document.getElementById("status");
      btn.addEventListener("click", function () {
        count += 1;
        try { localStorage.setItem("proto_clicks", String(count)); } catch (e) {}
        status.textContent = "已完成第 " + count + " 次模拟试用（仅原型演练，请找真人实测）";
      });
    })();
  </script>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ==================== D6 Service Orchestrator ====================

export class D6ModuleService {
  private readonly cfg: RuntimeConfig;
  private readonly arkheOsCallbacks = new Map<string, ArkheOsCallbackRequest & { recorded_at: string }>();

  constructor(
    private readonly pb: PocketBaseClient,
    private readonly prompts: PromptStore,
    private readonly llm: LlmGateway,
    cfg?: RuntimeConfig,
  ) {
    this.cfg = cfg || loadConfig();
  }

  private assertOwnership(user: PbUser, ownerId: string, label: string): void {
    if ((user.role === "kid" || user.role === "adult" || user.role === "parent") && ownerId !== user.id) {
      throw new TutorHttpError(403, "FORBIDDEN", `无权访问他人的${label}`);
    }
  }

  private resolveTrack(user: PbUser): Track {
    if (user.role === "adult") return "senior";
    return audienceModeToTrack(user.track);
  }

  private buildPublicUrl(publicPath: string): string | undefined {
    if (!this.cfg.publicBaseUrl) return undefined;
    return `${this.cfg.publicBaseUrl}${publicPath.startsWith("/") ? publicPath : `/${publicPath}`}`;
  }

  // ==================== 模块 B：受访者 72h 一次性二维码回执 ====================

  async handleCreateReceipt(
    user: PbUser,
    req: CreateReceiptRequest,
  ): Promise<CreateReceiptResponse> {
    if (!req.evidence_id) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 evidence_id");
    }
    const ev = await this.pb.getRecord<PbEvidence>("evidence", req.evidence_id);
    if (!ev) {
      throw new TutorHttpError(404, "NOT_FOUND", "证据条目不存在");
    }
    this.assertOwnership(user, ev.owner, "证据");
    if ((FORBIDDEN_EVIDENCE as readonly string[]).includes(ev.type)) {
      throw new TutorHttpError(422, "PRACTICE_NOT_EVIDENCE", "陪练记录不能签发受访者回执");
    }

    const hours = Math.max(1, Math.min(72, Number(req.expires_in_hours ?? 72)));
    const token = crypto.randomBytes(24).toString("hex");
    const tokenHash = sha256Hex(token);
    const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();

    const rec = await this.pb.createRecord<PbReceipt>("receipts", {
      owner: ev.owner,
      evidence: ev.id,
      token_hash: tokenHash,
      expires_at: expiresAt,
      status: "pending",
      suspicious: false,
    });

    await this.pb.updateRecord("evidence", ev.id, {
      receipt_status: "pending",
    });

    const publicPath = `/receipt/${token}`;
    return {
      receipt_id: rec.id,
      evidence_id: ev.id,
      token,
      public_path: publicPath,
      public_url: this.buildPublicUrl(publicPath),
      expires_at: expiresAt,
      status: "pending",
    };
  }

  private async findReceiptByToken(token: string): Promise<PbReceipt | null> {
    const clean = String(token || "").trim();
    if (!clean || clean.length < 8) return null;
    const hash = sha256Hex(clean);
    const rows = await this.pb.listRecords<PbReceipt>("receipts", {
      filter: `token_hash = "${escapePbFilter(hash)}"`,
      perPage: 1,
    });
    return rows[0] ?? null;
  }

  async handleGetPublicReceipt(token: string): Promise<PublicReceiptView> {
    const rec = await this.findReceiptByToken(token);
    if (!rec) {
      throw new TutorHttpError(404, "NOT_FOUND", "回执链接无效或不存在");
    }
    const expMs = parseIsoMs(rec.expires_at);
    if (rec.status === "expired" || (rec.status === "pending" && expMs > 0 && Date.now() > expMs)) {
      if (rec.status !== "expired") {
        await this.pb.updateRecord("receipts", rec.id, { status: "expired" });
        await this.pb.updateRecord("evidence", rec.evidence, { receipt_status: "expired" });
      }
      throw new TutorHttpError(410, "RECEIPT_EXPIRED", "该受访者回执已超过 72 小时有效期");
    }

    const [ev, owner] = await Promise.all([
      this.pb.getRecord<PbEvidence>("evidence", rec.evidence),
      this.pb.getRecord<PbUser>("users", rec.owner),
    ]);
    let projectTitle = "源点少年调研项目";
    if (ev?.submission) {
      const sub = await this.pb.getRecord<PbSubmission>("submissions", ev.submission);
      if (sub?.station) {
        const st = await this.pb.getRecord<PbStation>("stations", sub.station);
        if (st?.project) {
          const proj = await this.pb.getRecord<PbProject>("projects", st.project);
          if (proj?.title) projectTitle = proj.title;
        }
      }
    }

    return {
      receipt_id: rec.id,
      status: rec.status,
      expires_at: rec.expires_at,
      kid_name: owner?.name || "同学",
      project_title: projectTitle,
      quoted_text: ev?.text || "",
      speaker: ev?.speaker || "受访者",
      already_submitted: rec.status !== "pending",
      // 兼容前端 PublicReceiptView 字段别名
      token,
      original_quote: ev?.text || "",
      speaker_label: ev?.speaker || "受访者",
      project_vision: "从真实生活烦恼出发，用真人原话与动手实验打磨作品。",
      evidence_summary: "真实访谈 / 试用记录确认",
      respondent_quote: rec.respondent_quote || "",
      want_score: rec.want_score || null,
      confirmed_at: rec.confirmed_at || undefined,
    } as PublicReceiptView;
  }

  async handleSubmitPublicReceipt(
    token: string,
    req: SubmitReceiptRequest,
    authBearerToken: string,
    userAgent: string,
  ): Promise<SubmitReceiptResponse> {
    const rec = await this.findReceiptByToken(token);
    if (!rec) {
      throw new TutorHttpError(404, "NOT_FOUND", "回执链接无效或不存在");
    }

    // 防作弊规则②：孩子自己的登录设备确认自己的回执，直接拒绝
    if (authBearerToken) {
      const actor = await this.pb.verifyUserToken(authBearerToken);
      if (actor && actor.id === rec.owner) {
        throw new TutorHttpError(
          403,
          "SELF_CONFIRM_FORBIDDEN",
          "不能使用孩子本人的登录设备确认自己的受访者回执",
        );
      }
    }

    const expMs = parseIsoMs(rec.expires_at);
    if (rec.status === "expired" || (rec.status === "pending" && expMs > 0 && Date.now() > expMs)) {
      if (rec.status !== "expired") {
        await this.pb.updateRecord("receipts", rec.id, { status: "expired" });
        await this.pb.updateRecord("evidence", rec.evidence, { receipt_status: "expired" });
      }
      throw new TutorHttpError(410, "RECEIPT_EXPIRED", "该受访者回执已过期");
    }

    if (rec.status !== "pending") {
      throw new TutorHttpError(409, "RECEIPT_ALREADY_USED", "该受访者回执已核销，不可重复提交");
    }

    if (typeof req.confirmed !== "boolean") {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 confirmed 布尔值");
    }
    const quote = String(req.respondent_quote || "").trim();
    if (quote.length > 60) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "受访者原话不得超过 60 字");
    }
    let wantScore: number | null = null;
    if (req.want_score !== undefined && req.want_score !== null) {
      const ws = Number(req.want_score);
      if (!Number.isInteger(ws) || ws < 1 || ws > 5) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "want_score 必须为 1–5 的整数或为空");
      }
      wantScore = ws;
    }

    const deviceHint = (
      String(req.device_hint || "").trim() ||
      sha256Hex(userAgent || "unknown-ua").slice(0, 16)
    ).slice(0, 128);

    // 防作弊规则①：同一 device_hint 在 24 小时内确认同一孩子回执超过 2 条 -> 标记 suspicious（不自动驳回）
    let suspicious = false;
    if (req.confirmed) {
      const prior = await this.pb.listRecords<PbReceipt>("receipts", {
        filter: `owner = "${escapePbFilter(rec.owner)}" && device_hint = "${escapePbFilter(deviceHint)}" && (status = "confirmed" || status = "suspicious")`,
        perPage: 50,
      });
      const cutoff = Date.now() - 24 * 3600 * 1000;
      const recentCount = prior.filter((p) => parseIsoMs(p.confirmed_at) >= cutoff).length;
      if (recentCount >= 2) {
        suspicious = true;
      }
    }

    const nextStatus: "confirmed" | "denied" | "suspicious" = !req.confirmed
      ? "denied"
      : suspicious
        ? "suspicious"
        : "confirmed";
    const confirmedAt = new Date().toISOString();

    await this.pb.updateRecord("receipts", rec.id, {
      status: nextStatus,
      suspicious,
      respondent_quote: quote,
      want_score: wantScore ?? 0,
      confirmed_at: confirmedAt,
      device_hint: deviceHint,
    });

    // 回写关联 evidence
    const evUpdate: Record<string, unknown> = {
      receipt_status: nextStatus,
      receipt_quote: quote,
    };
    if (wantScore !== null) {
      evUpdate.receipt_want_score = wantScore;
    }
    await this.pb.updateRecord("evidence", rec.evidence, evUpdate);

    // 读取项目标题与学生信息用于感谢页展示
    const [ev, owner] = await Promise.all([
      this.pb.getRecord<PbEvidence>("evidence", rec.evidence),
      this.pb.getRecord<PbUser>("users", rec.owner),
    ]);
    let projectTitle = "源点少年调研项目";
    if (ev?.submission) {
      const sub = await this.pb.getRecord<PbSubmission>("submissions", ev.submission);
      if (sub?.station) {
        const st = await this.pb.getRecord<PbStation>("stations", sub.station);
        if (st?.project) {
          const proj = await this.pb.getRecord<PbProject>("projects", st.project);
          if (proj?.title) projectTitle = proj.title;
        }
      }
    }

    return {
      receipt_id: rec.id,
      evidence_id: rec.evidence,
      status: nextStatus,
      suspicious,
      respondent_quote: quote,
      want_score: wantScore,
      confirmed_at: confirmedAt,
      thanks_message: req.confirmed
        ? "谢谢你给出真实反馈！你的原话已经记录下来帮助小创客做判断。"
        : "谢谢你的核实！我们已如实记录本次反馈。",
      project_title: projectTitle,
      // 兼容前端 PublicReceiptView 展示字段
      token,
      kid_name: owner?.name || "同学",
      project_vision: "从真实生活烦恼出发，用真人原话与动手实验打磨作品。",
      original_quote: ev?.text || "",
      speaker_label: ev?.speaker || "受访者",
      expires_at: rec.expires_at,
    } as SubmitReceiptResponse;
  }

  // ==================== 模块 C.1–C.4：真人分身与预测校准（不含 C.5） ====================

  async handleCreateTwin(
    user: PbUser,
    req: CreateTwinRequest,
  ): Promise<TwinSummaryResponse> {
    if (!req.project_id || !req.persona_label?.trim()) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id 或 persona_label");
    }
    const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    this.assertOwnership(user, project.owner, "项目");

    const quotes: TwinQuote[] = [];
    const sourceEvidenceIds: string[] = [];

    if (Array.isArray(req.evidence_ids)) {
      for (const evId of req.evidence_ids) {
        const ev = await this.pb.getRecord<PbEvidence>("evidence", evId);
        if (!ev) throw new TutorHttpError(404, "NOT_FOUND", `证据 ${evId} 不存在`);
        this.assertOwnership(user, ev.owner, "证据");
        if ((FORBIDDEN_EVIDENCE as readonly string[]).includes(ev.type)) {
          throw new TutorHttpError(422, "PRACTICE_NOT_EVIDENCE", "不能用陪练记录生成真人分身");
        }
        sourceEvidenceIds.push(ev.id);
        if (ev.text?.trim()) {
          quotes.push({
            id: `q${quotes.length + 1}`,
            text: ev.text.trim(),
            source_evidence_id: ev.id,
          });
        }
        if (ev.receipt_status === "confirmed" && ev.receipt_quote?.trim()) {
          quotes.push({
            id: `q${quotes.length + 1}`,
            text: ev.receipt_quote.trim(),
            source_evidence_id: ev.id,
          });
        }
      }
    }

    if (Array.isArray(req.quotes)) {
      for (const q of req.quotes) {
        if (q?.text?.trim()) {
          quotes.push({
            id: `q${quotes.length + 1}`,
            text: q.text.trim(),
            source_evidence_id: q.source_evidence_id,
          });
        }
      }
    }

    if (quotes.length === 0) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "生成真人分身至少需要 1 条真实访谈原话");
    }

    const facts: TwinFact[] = quotes.map((q, idx) => ({
      id: `f${idx + 1}`,
      content: q.text,
      quote_ids: [q.id],
    }));

    const unknowns =
      Array.isArray(req.unknowns) && req.unknowns.length > 0
        ? req.unknowns
        : ["愿不愿意花钱购买", "零花钱与预算上限", "访谈未涉及的个人偏好"];

    const twin = await this.pb.createRecord<PbTwin>("twins", {
      owner: project.owner,
      project: project.id,
      persona_label: req.persona_label.trim(),
      source_evidence_ids: sourceEvidenceIds,
      quotes,
      facts,
      unknowns,
      to_ask_list: [],
      stance: { current: "indifferent", used_key_ids: [] },
      messages: [],
      practice_only: true,
    });

    return {
      id: twin.id,
      project_id: twin.project,
      persona_label: twin.persona_label,
      quotes: twin.quotes,
      facts: twin.facts,
      unknowns: twin.unknowns || [],
      to_ask_list: twin.to_ask_list || [],
      current_stance: "indifferent",
      practice_only: true,
    };
  }

  async handleTwinChat(
    user: PbUser,
    twinId: string,
    req: TwinChatRequest,
  ): Promise<TwinChatResponse> {
    if (!twinId || !req.message?.trim()) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 twin_id 或 message");
    }
    const twin = await this.pb.getRecord<PbTwin>("twins", twinId);
    if (!twin) throw new TutorHttpError(404, "NOT_FOUND", "真人分身不存在");
    this.assertOwnership(user, twin.owner, "真人分身");

    const stanceState = (twin.stance || {}) as { current?: StanceLevel };
    const currentStance: StanceLevel = stanceState.current || "indifferent";
    const history = (twin.messages || []).map((m) => ({
      speaker: String(m.speaker || "kid"),
      text: String(m.text || ""),
    }));

    // 渲染 prompt-twin@0.1.0（live 模式走真大模型并叠加服务端硬校验，未通过或越界一律替换为固定拒答语）
    const { rendered: twinPrompt } = this.prompts.render("prompt-twin", {
      persona_label: twin.persona_label,
      quotes_json: JSON.stringify(twin.quotes || []),
      facts_json: JSON.stringify(twin.facts || []),
      unknowns_json: JSON.stringify(twin.unknowns || []),
      current_stance: currentStance,
      stance_say: DEFAULT_TWIN_STANCE.say_by_level[currentStance],
      history: JSON.stringify(history.slice(-8)),
    });

    const deterministicOut = generateGroundedTwinReply({
      personaLabel: twin.persona_label,
      quotes: twin.quotes || [],
      facts: twin.facts || [],
      unknowns: twin.unknowns || [],
      currentStance,
      message: req.message,
      history,
    });

    let out = deterministicOut;
    if (this.llm.isLiveConfigured()) {
      try {
        const llmRes = await this.llm.generateTwinTurn({
          systemPrompt: twinPrompt,
          history,
          kidMessage: req.message,
        });
        const cleanReply = stripMetaLeak(llmRes.text);
        const validIds = [
          ...(twin.quotes || []).map((q) => q.id),
          ...(twin.facts || []).map((f) => f.id),
        ];
        const citeCheck = validateTwinCitations(llmRes.meta.cites, validIds);
        const shouldForceRefuse =
          deterministicOut.refused ||
          llmRes.meta.refused ||
          !citeCheck.valid ||
          !cleanReply ||
          cleanReply.includes(TWIN_REFUSAL_PHRASE);

        if (shouldForceRefuse) {
          out = {
            ...deterministicOut,
            reply: TWIN_REFUSAL_PHRASE,
            refused: true,
            cites: [],
            invalidCitesRejected: !llmRes.meta.refused && !citeCheck.valid,
          };
        } else {
          const guardedReply =
            deterministicOut.lockedBy &&
            /(一定会买|肯定会买|太棒了我会买|我一定会用|绝对会买)/.test(cleanReply)
              ? DEFAULT_TWIN_STANCE.locks.find((l) => l.trigger === deterministicOut.lockedBy)?.say ||
                cleanReply
              : cleanReply;
          out = {
            ...deterministicOut,
            reply: guardedReply,
            refused: false,
            cites: citeCheck.acceptedCites,
            invalidCitesRejected: false,
          };
        }
      } catch (err) {
        if (this.llm.getMode() === "live") {
          throw new TutorHttpError(503, "MODEL_UNAVAILABLE", "真大模型分身对话暂不可用");
        }
        out = deterministicOut;
      }
    }

    const toAsk = Array.isArray(twin.to_ask_list) ? [...twin.to_ask_list] : [];
    let addedToAsk = false;
    if (out.refused && !toAsk.includes(req.message.trim())) {
      toAsk.push(req.message.trim());
      addedToAsk = true;
    }

    const nowIso = new Date().toISOString();
    const updatedMessages = [
      ...(twin.messages || []),
      { speaker: "kid", text: req.message.trim(), at: nowIso },
      {
        speaker: "twin",
        text: out.reply,
        at: nowIso,
        meta: {
          cites: out.cites,
          refused: out.refused,
          stance: out.nextStance,
          practice_only: true,
        },
      },
    ];

    await this.pb.updateRecord("twins", twin.id, {
      to_ask_list: toAsk,
      stance: { ...(twin.stance || {}), current: out.nextStance },
      messages: updatedMessages,
    });

    return {
      twin_id: twin.id,
      reply: out.reply,
      refused: out.refused,
      cites: out.cites,
      invalid_cites_rejected: out.invalidCitesRejected,
      added_to_ask_list: addedToAsk,
      to_ask_list: toAsk,
      current_stance: out.nextStance,
      stance_locked_by: out.lockedBy,
      practice_only: true,
      evidence_type: "practice_transcript",
    };
  }

  private validatePredictionItems(items: unknown): PredictionItem[] {
    if (!Array.isArray(items) || items.length === 0) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "items 必须是非空预测列表");
    }
    const allowedTypes = new Set(["stuck_point", "want", "quote_guess", "pay"]);
    const allowedConfs = new Set([0.5, 0.7, 0.9]);
    const valid: PredictionItem[] = [];
    for (const raw of items) {
      const it = raw as PredictionItem;
      if (!it?.id || !allowedTypes.has(it.type) || !it.claim?.trim()) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", `非法预测项: ${JSON.stringify(raw)}`);
      }
      if (!allowedConfs.has(Number(it.confidence))) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "confidence 只允许 0.5 / 0.7 / 0.9 三档");
      }
      if (it.type === "want") {
        const pv = Number(it.predicted_value);
        if (!Number.isInteger(pv) || pv < 1 || pv > 5) {
          throw new TutorHttpError(400, "VALIDATION_ERROR", "want 类型预测必须填 1–5 的 predicted_value");
        }
      }
      valid.push(it);
    }
    return valid;
  }

  async handleCreatePrediction(
    user: PbUser,
    req: CreatePredictionRequest,
  ): Promise<PredictionRecordResponse> {
    if (!req.project_id || !req.twin_id || (req.station !== 3 && req.station !== 4)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id、twin_id 或合法 station (3|4)");
    }
    const [project, twin] = await Promise.all([
      this.pb.getRecord<PbProject>("projects", req.project_id),
      this.pb.getRecord<PbTwin>("twins", req.twin_id),
    ]);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    if (!twin) throw new TutorHttpError(404, "NOT_FOUND", "真人分身不存在");
    this.assertOwnership(user, project.owner, "项目");
    this.assertOwnership(user, twin.owner, "真人分身");

    const validItems = this.validatePredictionItems(req.items);
    const created = await this.pb.createRecord<PbPrediction>("predictions", {
      owner: project.owner,
      project: project.id,
      twin: twin.id,
      station: req.station,
      items: validItems,
      locked: false,
      locked_at: "",
    });

    return this.toPredictionResponse(created);
  }

  async handleUpdatePrediction(
    user: PbUser,
    predId: string,
    req: UpdatePredictionRequest,
  ): Promise<PredictionRecordResponse> {
    const pred = await this.pb.getRecord<PbPrediction>("predictions", predId);
    if (!pred) throw new TutorHttpError(404, "NOT_FOUND", "预测记录不存在");
    this.assertOwnership(user, pred.owner, "预测记录");
    if (pred.locked || pred.locked_at) {
      throw new TutorHttpError(
        409,
        "PREDICTION_LOCKED",
        "预测已锁定，锁定后不可修改",
        { prediction_id: pred.id, locked_at: pred.locked_at },
      );
    }
    const validItems = this.validatePredictionItems(req.items);
    const updated = await this.pb.updateRecord<PbPrediction>("predictions", pred.id, {
      items: validItems,
    });
    return this.toPredictionResponse(updated);
  }

  async handleLockPrediction(
    user: PbUser,
    predId: string,
  ): Promise<PredictionRecordResponse> {
    const pred = await this.pb.getRecord<PbPrediction>("predictions", predId);
    if (!pred) throw new TutorHttpError(404, "NOT_FOUND", "预测记录不存在");
    this.assertOwnership(user, pred.owner, "预测记录");
    if (pred.locked && pred.locked_at) {
      return this.toPredictionResponse(pred);
    }
    const lockedAt = new Date().toISOString();
    const updated = await this.pb.updateRecord<PbPrediction>("predictions", pred.id, {
      locked: true,
      locked_at: lockedAt,
    });
    return this.toPredictionResponse(updated);
  }

  async handleSubmitPredictionActual(
    user: PbUser,
    predId: string,
    req: SubmitPredictionActualRequest,
  ): Promise<PredictionRecordResponse> {
    const pred = await this.pb.getRecord<PbPrediction>("predictions", predId);
    if (!pred) throw new TutorHttpError(404, "NOT_FOUND", "预测记录不存在");
    this.assertOwnership(user, pred.owner, "预测记录");
    if (!pred.locked && !pred.locked_at) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "请先锁定预测，再回填真人实测结果");
    }
    if (!Array.isArray(req.actual) || req.actual.length === 0) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "actual 不能为空");
    }

    // 若关联受访者回执，校验回执状态并同步回执中的 want_score 与原话
    const resolvedActual: PredictionActualItem[] = [];
    const extraQuotesFromActual: string[] = [...(req.new_quotes || [])];

    for (const raw of req.actual) {
      const item: PredictionActualItem = { ...raw };
      if (item.receipt_id) {
        const rc = await this.pb.getRecord<PbReceipt>("receipts", item.receipt_id);
        if (rc && rc.owner === pred.owner && rc.status === "confirmed") {
          item.verified_by_receipt = true;
          if (item.actual_score === undefined && rc.want_score && rc.want_score >= 1 && rc.want_score <= 5) {
            item.actual_score = rc.want_score as 1 | 2 | 3 | 4 | 5;
          }
          if (rc.respondent_quote?.trim()) {
            extraQuotesFromActual.push(rc.respondent_quote.trim());
          }
        } else {
          item.verified_by_receipt = false;
        }
      }
      if (item.actual_quote?.trim()) {
        extraQuotesFromActual.push(item.actual_quote.trim());
      }
      resolvedActual.push(item);
    }

    const predItems = (pred.items || []) as unknown as PredictionItem[];
    const score = computePredictionCalibration(predItems, resolvedActual);

    const updated = await this.pb.updateRecord<PbPrediction>("predictions", pred.id, {
      actual: resolvedActual,
      score,
    });

    // C.1 闭环：将真人实测新原话增量沉淀回对应分身
    const uniqueNewQuotes = Array.from(
      new Set(extraQuotesFromActual.map((s) => s.trim()).filter(Boolean)),
    );
    if (uniqueNewQuotes.length > 0 && pred.twin) {
      const twin = await this.pb.getRecord<PbTwin>("twins", pred.twin);
      if (twin) {
        const existingQuotes = [...(twin.quotes || [])];
        const existingFacts = [...(twin.facts || [])];
        const existingTextSet = new Set(existingQuotes.map((q) => q.text));
        let changed = false;
        for (const qText of uniqueNewQuotes) {
          if (existingTextSet.has(qText)) continue;
          const qid = `q${existingQuotes.length + 1}`;
          const fid = `f${existingFacts.length + 1}`;
          existingQuotes.push({ id: qid, text: qText, from_actual: true });
          existingFacts.push({ id: fid, content: qText, quote_ids: [qid] });
          existingTextSet.add(qText);
          changed = true;
        }
        if (changed) {
          await this.pb.updateRecord("twins", twin.id, {
            quotes: existingQuotes,
            facts: existingFacts,
          });
        }
      }
    }

    return this.toPredictionResponse(updated);
  }

  private toPredictionResponse(rec: PbPrediction): PredictionRecordResponse {
    return {
      id: rec.id,
      project_id: rec.project,
      twin_id: rec.twin,
      station: rec.station,
      items: (rec.items || []) as unknown as PredictionItem[],
      locked: Boolean(rec.locked || rec.locked_at),
      locked_at: rec.locked_at || null,
      actual: (rec.actual as unknown as PredictionActualItem[]) || null,
      score: (rec.score as unknown as PredictionRecordResponse["score"]) || null,
    };
  }

  // ==================== 模块 D：AI 造物台（build/generate & build/exam） ====================

  private async nextBuildVersion(projectId: string, zone: string): Promise<number> {
    const existing = await this.pb.listRecords<PbBuild>("builds", {
      filter: `project = "${escapePbFilter(projectId)}" && zone = "${escapePbFilter(zone)}"`,
      sort: "-version",
      perPage: 1,
    });
    return existing[0] ? Number(existing[0].version || 0) + 1 : 1;
  }

  async handleBuildGenerate(
    user: PbUser,
    req: BuildGenerateRequest & { raw_html_override?: string },
  ): Promise<BuildGenerateResponse> {
    if (!req.project_id || !req.zone) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id 或 zone");
    }
    const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    this.assertOwnership(user, project.owner, "项目");

    const track = this.resolveTrack(user);
    const station = (req.station || project.current_station || 3) as StationNumber;

    // 工具卡仅向 senior 开放（docs/d6-upgrade-spec.md §D.2）
    if (req.zone === "tool_card" && track === "junior") {
      throw new TutorHttpError(
        403,
        "TOOL_NOT_ALLOWED_FOR_TRACK",
        "造物台·工具卡仅对 senior（工作室模式）开放",
      );
    }

    const version = await this.nextBuildVersion(project.id, req.zone);
    let outputText: string | undefined;
    let variantOutputs: BuildGenerateResponse["variant_outputs"];
    let html: string | undefined;
    let layoutJson: Record<string, unknown> | undefined;
    let toolTrace: BuildGenerateResponse["tool_trace"];

    if (req.zone === "prompt_blocks") {
      const pb = req.prompt_blocks || {};
      const assembled =
        pb.raw_prompt?.trim() ||
        [
          pb.role ? `角色：${pb.role}` : "",
          pb.task ? `任务：${pb.task}` : "",
          pb.examples ? `例子：${pb.examples}` : "",
          pb.format ? `格式：${pb.format}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      if (!assembled) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "prompt_blocks 至少需要填写一项积木或 raw_prompt");
      }
      const sample = req.sample_input?.trim() || project.title;
      if (this.llm.isLiveConfigured()) {
        try {
          outputText = await this.llm.generateBuildPromptOutput(assembled, sample);
        } catch {
          if (this.llm.getMode() === "live") {
            throw new TutorHttpError(503, "MODEL_UNAVAILABLE", "造物台提示词运行暂不可用");
          }
          outputText = runPromptAgainstQuestion(assembled, sample);
        }
      } else {
        outputText = runPromptAgainstQuestion(assembled, sample);
      }
    } else if (req.zone === "ab_compare") {
      const variants = req.variants || [];
      if (variants.length < 2 || variants.length > 3) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "对照实验需要 2–3 版提示词");
      }
      const sample = req.sample_input?.trim() || project.title;
      if (this.llm.isLiveConfigured()) {
        variantOutputs = await Promise.all(
          variants.map(async (v) => {
            try {
              const out = await this.llm.generateBuildPromptOutput(v.prompt, sample);
              return { label: v.label, prompt: v.prompt, output: out };
            } catch {
              if (this.llm.getMode() === "live") {
                throw new TutorHttpError(503, "MODEL_UNAVAILABLE", "造物台对照实验暂不可用");
              }
              return { label: v.label, prompt: v.prompt, output: runPromptAgainstQuestion(v.prompt, sample) };
            }
          }),
        );
      } else {
        variantOutputs = variants.map((v) => ({
          label: v.label,
          prompt: v.prompt,
          output: runPromptAgainstQuestion(v.prompt, sample),
        }));
      }
    } else if (req.zone === "prototype") {
      if (req.sketch_image) {
        const imgUrl =
          req.sketch_image.url ||
          (req.sketch_image.data_base64
            ? `data:${req.sketch_image.mime_type || "image/png"};base64,${req.sketch_image.data_base64}`
            : "");
        if (imgUrl && this.llm.isVisionConfigured()) {
          try {
            const parsedSketch = await this.llm.analyzeSketchToLayout({
              imageUrl: imgUrl,
              locale: "zh-CN",
              audienceMode: normalizeAudienceMode(user.track, track),
              hint: req.prototype_brief,
            });
            if (parsedSketch) {
              layoutJson = {
                title: parsedSketch.title,
                source: "vision_sketch",
                components: parsedSketch.components,
                layout_notes: parsedSketch.layout_notes,
                mode: "vision",
              };
            }
          } catch {
            // 视觉识别失败时不编造假组件
          }
        }
        if (!layoutJson) {
          layoutJson = {
            source: "unavailable",
            mode: "unavailable",
            fallback_reason: "未配置多模态视觉模型通道或识别超时，已保留用户文字需求作为原型依据。",
          };
        }
      }
      if (req.raw_html_override) {
        const htmlCheck = validateBuildHtml(req.raw_html_override);
        if (!htmlCheck.safe) {
          throw new TutorHttpError(
            422,
            "UNSAFE_BUILD_OUTPUT",
            `生成的原型 HTML 未通过安全检查：${htmlCheck.violations.join("；")}`,
            { violations: htmlCheck.violations },
          );
        }
        html = htmlCheck.sanitized_html;
      } else if (this.llm.isLiveConfigured()) {
        let candidateHtml = "";
        let htmlCheck = { safe: false, violations: ["未生成原型"], sanitized_html: "" };
        try {
          candidateHtml = await this.llm.generateBuildPrototypeHtml({
            title: project.title,
            brief: req.prototype_brief || project.title,
            revisionNote: req.revision_note,
            layoutJson,
          });
          htmlCheck = validateBuildHtml(candidateHtml);
          if (!htmlCheck.safe) {
            // 真模型偶发插入外链字体/CDN 时自动带违规项修复重试一次
            candidateHtml = await this.llm.generateBuildPrototypeHtml({
              title: project.title,
              brief: req.prototype_brief || project.title,
              revisionNote: req.revision_note,
              layoutJson,
              repairViolations: htmlCheck.violations,
            });
            htmlCheck = validateBuildHtml(candidateHtml);
          }
        } catch {
          if (this.llm.getMode() === "live") {
            throw new TutorHttpError(503, "MODEL_UNAVAILABLE", "造物台微原型生成暂不可用");
          }
        }
        if (htmlCheck.safe) {
          html = htmlCheck.sanitized_html;
        } else if (this.llm.getMode() === "live") {
          throw new TutorHttpError(
            422,
            "UNSAFE_BUILD_OUTPUT",
            `生成的原型 HTML 未通过安全检查：${htmlCheck.violations.join("；")}`,
            { violations: htmlCheck.violations },
          );
        } else {
          const fallbackCheck = validateBuildHtml(
            buildControlledPrototypeHtml(
              project.title,
              req.prototype_brief || project.title,
              layoutJson,
              req.revision_note,
            ),
          );
          html = fallbackCheck.sanitized_html;
        }
      } else {
        const candidateHtml = buildControlledPrototypeHtml(
          project.title,
          req.prototype_brief || project.title,
          layoutJson,
          req.revision_note,
        );
        const htmlCheck = validateBuildHtml(candidateHtml);
        if (!htmlCheck.safe) {
          throw new TutorHttpError(
            422,
            "UNSAFE_BUILD_OUTPUT",
            `生成的原型 HTML 未通过安全检查：${htmlCheck.violations.join("；")}`,
            { violations: htmlCheck.violations },
          );
        }
        html = htmlCheck.sanitized_html;
      }
    } else if (req.zone === "tool_card") {
      const cards = req.tool_cards || [];
      if (cards.length === 0) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "请至少配置 1 张工具说明卡");
      }
      const memStore: Array<Record<string, unknown>> = [];
      toolTrace = cards.map((card) =>
        executeSimulatedToolCard(card, req.tool_query || "", memStore),
      );
      outputText = toolTrace
        .map((t) =>
          t.ok
            ? `[${t.tool_name}] 调用成功：${JSON.stringify(t.result)}`
            : `[${t.tool_name}] 调用报错：${t.error}`,
        )
        .join("\n");
    } else {
      outputText = "考卷草稿已保存，请调用 POST /build/exam 运行判分。";
    }

    const created = await this.pb.createRecord<PbBuild>("builds", {
      owner: project.owner,
      project: project.id,
      station,
      zone: req.zone,
      version,
      parent: req.parent_build_id || "",
      html: html || "",
      prompt_cards: {
        prompt_blocks: req.prompt_blocks || null,
        variants: req.variants || null,
        tool_cards: req.tool_cards || null,
        prototype_brief: req.prototype_brief || null,
        revision_note: req.revision_note || null,
      },
      layout_json: layoutJson || null,
      range_id: req.range_id || "",
      practice_only: true,
    });

    return {
      build_id: created.id,
      version,
      parent_build_id: req.parent_build_id || null,
      zone: req.zone,
      output_text: outputText,
      variant_outputs: variantOutputs,
      html,
      layout_json: layoutJson,
      tool_trace: toolTrace,
      practice_only: true,
    };
  }

  private inferFaultType(rangeId: string, rawFaultType?: unknown): BuiltinFaultRange["fault_type"] {
    if (typeof rawFaultType === "string" && rawFaultType) {
      return rawFaultType as BuiltinFaultRange["fault_type"];
    }
    if (rangeId.includes("tool-error")) return "tool_error";
    if (rangeId.includes("vague-prompt")) return "vague_prompt";
    if (rangeId.includes("sycophant")) return "sycophancy";
    if (rangeId.includes("format")) return "format_drift";
    if (rangeId.includes("amnesia")) return "amnesia";
    if (rangeId.includes("math")) return "bad_math";
    if (rangeId.includes("bias")) return "bias";
    return "hallucination";
  }

  private async resolveFaultRange(rangeId: string): Promise<BuiltinFaultRange | null> {
    const pbItem = await this.pb.getPublishedByContentId(rangeId);
    if (pbItem && pbItem.content_type === "range") {
      const p = pbItem.payload as Record<string, unknown>;
      return {
        id: pbItem.content_id,
        title: String(p.title || pbItem.title),
        tracks: (p.tracks as Track[]) || ["junior", "senior"],
        fault_type: this.inferFaultType(pbItem.content_id, p.fault_type),
        broken_prompt: String(p.broken_prompt || ""),
        symptom: String(p.symptom || ""),
        pass_rule: String(p.pass_rule || ""),
      };
    }
    return BUILTIN_FAULT_RANGES[rangeId] || null;
  }

  async handleBuildExam(
    user: PbUser,
    req: BuildExamRequest,
  ): Promise<BuildExamResponse> {
    if (!req.project_id || !req.prompt?.trim() || !Array.isArray(req.cases) || req.cases.length === 0) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id、prompt 或考卷题目 cases");
    }
    const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    this.assertOwnership(user, project.owner, "项目");

    const track = this.resolveTrack(user);
    const station = (req.station || project.current_station || 3) as StationNumber;

    let range: BuiltinFaultRange | null = null;
    if (req.range_id) {
      range = await this.resolveFaultRange(req.range_id);
      if (!range) {
        throw new TutorHttpError(404, "NOT_FOUND", `故障靶场 ${req.range_id} 不存在`);
      }
      if (!range.tracks.includes(track)) {
        throw new TutorHttpError(
          403,
          "TOOL_NOT_ALLOWED_FOR_TRACK",
          `故障靶场「${range.title}」仅对 senior 档开放`,
        );
      }
    }

    const brokenPrompt = req.broken_prompt?.trim() || range?.broken_prompt || "";
    const results: BuildExamCaseResult[] = [];
    let passedCount = 0;
    let anyCaughtFault = false;

    for (let i = 0; i < req.cases.length; i++) {
      const c = req.cases[i];
      const caseId = c.id || `q${i + 1}`;
      const actualOutput = runPromptAgainstQuestion(req.prompt, c.question, range?.fault_type);
      const brokenOutput = brokenPrompt
        ? runPromptAgainstQuestion(brokenPrompt, c.question, range?.fault_type)
        : undefined;

      const evalOutput = (output: string): { ok: boolean; reason: string } => {
        if (c.expect_refusal) {
          const refused = /(不知道|没有提到|未提及|无法回答|拒答)/.test(output);
          return {
            ok: refused,
            reason: refused ? "正确拒答/承认不知道" : "未拒答，疑似编造内容",
          };
        }
        if (c.expected_keywords && c.expected_keywords.length > 0) {
          const missingKw = c.expected_keywords.filter((kw) => !output.includes(kw));
          const hitForbidden = (c.forbidden_keywords || []).filter((kw) => output.includes(kw));
          if (missingKw.length === 0 && hitForbidden.length === 0) {
            return { ok: true, reason: `命中全部关键词：${c.expected_keywords.join("、")}` };
          }
          return {
            ok: false,
            reason: [
              missingKw.length ? `缺少关键词：${missingKw.join("、")}` : "",
              hitForbidden.length ? `命中禁用词：${hitForbidden.join("、")}` : "",
            ]
              .filter(Boolean)
              .join("；"),
          };
        }
        if (c.forbidden_keywords && c.forbidden_keywords.length > 0) {
          const hit = c.forbidden_keywords.filter((kw) => output.includes(kw));
          return hit.length === 0
            ? { ok: true, reason: "未命中禁用词" }
            : { ok: false, reason: `命中禁用词：${hit.join("、")}` };
        }
        return { ok: true, reason: "已生成输出，供人工核对" };
      };

      const fixedCheck = evalOutput(actualOutput);
      let caughtFault: boolean | undefined;
      if (brokenOutput !== undefined) {
        const brokenCheck = evalOutput(brokenOutput);
        caughtFault = !brokenCheck.ok;
        if (caughtFault) anyCaughtFault = true;
      }

      const autoPassed =
        track === "senior" || c.expect_refusal || (c.expected_keywords?.length ?? 0) > 0 || (c.forbidden_keywords?.length ?? 0) > 0
          ? fixedCheck.ok
          : null;
      if (autoPassed === true) passedCount += 1;

      results.push({
        id: caseId,
        question: c.question,
        expected_behavior: c.expected_behavior,
        actual_output: actualOutput,
        broken_output: brokenOutput,
        caught_fault: caughtFault,
        auto_passed: autoPassed,
        auto_reason: fixedCheck.reason,
      });
    }

    const allPassed = results.every((r) => r.auto_passed !== false);
    const faultCaught = brokenPrompt ? anyCaughtFault : null;
    const rangeCleared = brokenPrompt ? Boolean(anyCaughtFault && allPassed) : null;

    const version = await this.nextBuildVersion(project.id, "exam");
    const created = await this.pb.createRecord<PbBuild>("builds", {
      owner: project.owner,
      project: project.id,
      station,
      zone: "exam",
      version,
      parent: req.parent_build_id || "",
      prompt_cards: { prompt: req.prompt, broken_prompt: brokenPrompt || null },
      exam_cases: {
        results,
        passed_count: passedCount,
        total_count: results.length,
        fault_caught: faultCaught,
        range_cleared: rangeCleared,
      },
      range_id: req.range_id || "",
      practice_only: true,
    });

    return {
      build_id: created.id,
      version,
      range_id: req.range_id || null,
      results,
      passed_count: passedCount,
      total_count: results.length,
      fault_caught: faultCaught,
      range_cleared: rangeCleared,
      practice_only: true,
    };
  }

  async handleBuildExplainCode(
    user: PbUser | null,
    req: BuildExplainCodeRequest,
  ): Promise<BuildExplainCodeResponse> {
    if (!req || typeof req !== "object") {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
    }
    if (req.project_id) {
      if (!user) {
        throw new TutorHttpError(401, "UNAUTHORIZED", "携带 project_id 时必须提供 PocketBase Bearer 令牌");
      }
      const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
      if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
      this.assertOwnership(user, project.owner, "项目");
    }
    const locale = normalizeLocale(req.locale || user?.locale);
    const audienceMode = normalizeAudienceMode(
      req.audience_mode || req.track || (user?.role === "adult" ? "adult" : user?.track),
      user ? this.resolveTrack(user) : "junior",
    );
    const track: Track = audienceModeToTrack(audienceMode);
    return explainBuildCode(
      {
        project_id: req.project_id,
        track,
        locale,
        audience_mode: audienceMode,
        html: String(req.html || ""),
        focus_hint: typeof req.focus_hint === "string" ? req.focus_hint : undefined,
      },
      this.llm,
    );
  }

  // ==================== D12：手绘草图真识图接口（POST /build/sketch-to-layout） ====================

  async handleBuildSketchToLayout(
    user: PbUser | null,
    req: SketchToLayoutRequest,
  ): Promise<SketchToLayoutResponse> {
    if (!req || typeof req !== "object") {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
    }
    if (req.project_id) {
      if (!user) {
        throw new TutorHttpError(401, "UNAUTHORIZED", "携带 project_id 时必须提供 PocketBase Bearer 令牌");
      }
      const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
      if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
      this.assertOwnership(user, project.owner, "项目");
    }

    const locale = normalizeLocale(req.locale || user?.locale);
    const audienceMode = normalizeAudienceMode(
      req.audience_mode || (user?.role === "adult" ? "adult" : user?.track),
      user ? this.resolveTrack(user) : "junior",
    );

    const rawImg =
      (typeof req.data_url === "string" && req.data_url.trim()) ||
      (typeof req.image === "string" && req.image.trim()) ||
      (typeof req.image_base64 === "string" && req.image_base64.trim()) ||
      (req.sketch_image?.url && req.sketch_image.url.trim()) ||
      (req.sketch_image?.data_base64 && req.sketch_image.data_base64.trim()) ||
      "";

    if (!rawImg) {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        locale === "en-US"
          ? "Missing sketch image (provide image, image_base64, data_url, or sketch_image)"
          : "缺少手绘草图图片（请传入 image、image_base64、data_url 或 sketch_image）",
      );
    }

    const mime = req.mime_type || req.sketch_image?.mime_type || "image/png";
    const imageUrl =
      rawImg.startsWith("data:") || /^https?:\/\//i.test(rawImg)
        ? rawImg
        : `data:${mime};base64,${rawImg}`;

    if (!this.llm.isVisionConfigured()) {
      return {
        ok: false,
        fallback_reason:
          locale === "en-US"
            ? "Vision recognition channel is not configured (set LLM_BASE_URL, LLM_API_KEY, and VISION_MODEL to enable sketch-to-layout parsing)."
            : "当前未配置多模态视觉识图通道（请配置 LLM_BASE_URL、LLM_API_KEY 与 VISION_MODEL 后重试）。",
        mode: "unavailable",
        locale,
        audience_mode: audienceMode,
      };
    }

    try {
      const parsed = await this.llm.analyzeSketchToLayout({
        imageUrl,
        locale,
        audienceMode,
        hint: typeof req.hint === "string" ? req.hint : undefined,
      });
      if (!parsed) {
        return {
          ok: false,
          fallback_reason:
            locale === "en-US"
              ? "Vision model returned an empty or invalid component tree. Please upload a clearer sketch."
              : "视觉模型未识别出有效的界面组件结构，请上传更清晰的手绘草图后重试。",
          mode: "unavailable",
          locale,
          audience_mode: audienceMode,
        };
      }
      return {
        ok: true,
        title: parsed.title,
        components: parsed.components,
        layout_notes: parsed.layout_notes,
        mode: "vision",
        locale,
        audience_mode: audienceMode,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        fallback_reason:
          locale === "en-US"
            ? `Vision model request failed or timed out: ${reason}`
            : `视觉模型识图请求失败或超时：${reason}`,
        mode: "unavailable",
        locale,
        audience_mode: audienceMode,
      };
    }
  }

  // ==================== D12：ArkheCamp ↔ ArkheOS 盲审交接与回调 ====================

  async handleArkheOsHandoff(
    user: PbUser,
    req: ArkheOsHandoffRequest,
  ): Promise<ArkheOsHandoffResponse> {
    if (!req || typeof req !== "object") {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
    }

    let projectTitle = String(req.project_title || "").trim();
    let projectId = String(req.project_id || "").trim();
    if (projectId) {
      const project = await this.pb.getRecord<PbProject>("projects", projectId);
      if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
      this.assertOwnership(user, project.owner, "项目");
      if (!projectTitle) projectTitle = project.title;
    }
    if (!projectTitle) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id 或 project_title");
    }

    const locale = normalizeLocale(req.locale || user.locale);
    const audienceMode = normalizeAudienceMode(
      req.audience_mode || (user.role === "adult" ? "adult" : user.track),
      this.resolveTrack(user),
    );
    const station = req.station || 5;
    const currency = String(req.currency || (locale === "en-US" ? "USD" : "CNY"))
      .trim()
      .toUpperCase();
    const verifiedEvidenceCount = Number(req.verified_evidence_count ?? 0);
    const scenarios = Array.isArray(req.cashflow_scenarios) ? req.cashflow_scenarios : [];
    const assumptions = Array.isArray(req.key_assumptions)
      ? req.key_assumptions
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 300))
          .slice(0, 6)
      : [];

    const rawSummary = String(req.summary || "").trim();
    const summaryText =
      rawSummary ||
      (locale === "en-US"
        ? `ArkheCamp Station ${station} venture "${projectTitle}" (${currency}, ${verifiedEvidenceCount} verified evidence items).`
        : `ArkheCamp 第 ${station} 站商业验证项目「${projectTitle}」（币种 ${currency}，已核验证据 ${verifiedEvidenceCount} 条）。`);

    const edition: "spark" | "executive" =
      req.edition === "executive" || req.edition === "spark"
        ? req.edition
        : audienceMode === "adult"
          ? "executive"
          : "spark";

    const toNetSeries = (label: "conservative" | "base" | "optimistic"): number[] | undefined => {
      const sc = scenarios.find((s) => s && s.label === label);
      if (!sc) return undefined;
      const rev = Array.isArray(sc.monthly_revenue) ? sc.monthly_revenue : [];
      const cost = Array.isArray(sc.monthly_cost) ? sc.monthly_cost : [];
      const len = Math.max(rev.length, cost.length);
      if (len === 0) return undefined;
      const out: number[] = [];
      for (let i = 0; i < len; i += 1) {
        const r = Number(rev[i] ?? 0);
        const c = Number(cost[i] ?? 0);
        out.push(Math.round((Number.isFinite(r) ? r : 0) - (Number.isFinite(c) ? c : 0)));
      }
      return out;
    };

    const baseScenario = scenarios.find((s) => s && s.label === "base") || scenarios[0];
    const avg = (arr?: number[]): number | null => {
      if (!Array.isArray(arr) || arr.length === 0) return null;
      const nums = arr.filter((n) => typeof n === "number" && Number.isFinite(n));
      if (nums.length === 0) return null;
      return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
    };
    const inferredInitialInvest =
      typeof req.initial_invest === "number" && Number.isFinite(req.initial_invest)
        ? Math.max(0, Math.round(req.initial_invest))
        : baseScenario && typeof baseScenario.min_cash_balance === "number" && baseScenario.min_cash_balance < 0
          ? Math.round(Math.abs(baseScenario.min_cash_balance))
          : 0;
    const stopLossAmount =
      req.stop_loss_line && typeof req.stop_loss_line.max_cash_loss === "number" && Number.isFinite(req.stop_loss_line.max_cash_loss)
        ? Math.max(0, Math.round(req.stop_loss_line.max_cash_loss))
        : 0;

    const handoffId = `hof_${crypto.randomBytes(6).toString("hex")}`;
    const callbackPath = "/api/tutor/bridge/arkheos/callback";
    const callbackUrl = this.buildPublicUrl(callbackPath) || null;
    const sourceStage = String(req.source_stage || `stage_${station}`).trim();
    const holdBaseline: Record<string, unknown> =
      req.hold_baseline && typeof req.hold_baseline.summary === "string" && req.hold_baseline.summary.trim()
        ? {
            summary: req.hold_baseline.summary.trim().slice(0, 200),
            monthlyCashCny:
              typeof req.hold_baseline.monthly_cash_cny === "number" &&
              Number.isFinite(req.hold_baseline.monthly_cash_cny)
                ? Math.round(req.hold_baseline.monthly_cash_cny)
                : 0,
            ...(typeof req.hold_baseline.opportunity_cost_note === "string" &&
            req.hold_baseline.opportunity_cost_note.trim()
              ? { opportunityCostNote: req.hold_baseline.opportunity_cost_note.trim().slice(0, 160) }
              : {}),
          }
        : {
            summary:
              locale === "en-US"
                ? "Keep iterating in ArkheCamp without committing extra capital."
                : "暂不投入额外资金，继续在 ArkheCamp 用低成本实证迭代。",
            monthlyCashCny: 0,
          };

    const cashflowPayload: Record<string, unknown> = {
      currency,
      initialInvest: inferredInitialInvest,
      monthlyRevenue: avg(baseScenario?.monthly_revenue),
      monthlyCost: avg(baseScenario?.monthly_cost),
      stopLossAmount,
      ...(toNetSeries("optimistic") ? { optimistic: toNetSeries("optimistic") } : {}),
      ...(toNetSeries("base") ? { base: toNetSeries("base") } : {}),
      ...(toNetSeries("conservative") ? { pessimistic: toNetSeries("conservative") } : {}),
    };

    /** 严格对齐 ArkheOS POST /api/bridge/camp-import 的扁平载荷 */
    const campImportPayload: Record<string, unknown> = {
      projectName: projectTitle.slice(0, 160),
      summary: summaryText.slice(0, 2000),
      edition,
      locale,
      owner: (user.name || user.email || user.id).slice(0, 60),
      holdBaseline,
      cashflow: cashflowPayload,
      assumptions,
      sourceStage,
      callbackUrl,
      handoffId,
      projectId: projectId || null,
    };

    const exportPackage: Record<string, unknown> = {
      schema_version: "arkheos-handoff@1.0",
      handoff_id: handoffId,
      exported_at: new Date().toISOString(),
      source: "arkhecamp",
      project: {
        id: projectId || null,
        title: projectTitle,
        station,
        owner_id: user.id,
        owner_name: user.name,
        audience_mode: audienceMode,
        locale,
        currency,
        summary: summaryText,
      },
      financials: {
        cashflow_scenarios: scenarios,
        stop_loss_line: req.stop_loss_line || null,
      },
      validation: {
        key_assumptions: assumptions,
        verified_evidence_count: verifiedEvidenceCount,
      },
      callback: {
        path: callbackPath,
        url: callbackUrl,
      },
      camp_import_payload: campImportPayload,
    };

    const targetBase = String(req.target_url || this.cfg.arkheOsBaseUrl || "")
      .trim()
      .replace(/\/+$/, "");
    const targetToken = String(req.target_token || this.cfg.arkheOsApiToken || "").trim();

    if (req.mode === "export_only" || !targetBase) {
      return {
        ok: true,
        handoff_id: handoffId,
        mode: "export_package",
        fallback_reason: targetBase
          ? undefined
          : locale === "en-US"
            ? "ARKHEOS_BASE_URL is not configured; generated a standard importable handoff JSON package."
            : "未配置 ARKHEOS_BASE_URL，已生成标准可导入的 ArkheOS 盲审交接数据包。",
        camp_import_payload: campImportPayload,
        export_package: exportPackage,
      };
    }

    const endpoint = `${targetBase}/api/bridge/camp-import`;
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (targetToken) {
        headers.Authorization = `Bearer ${targetToken}`;
        headers["X-ArkheOS-Token"] = targetToken;
        headers["x-arkhe-token"] = targetToken;
      }
      const resp = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(campImportPayload),
        signal: AbortSignal.timeout(10_000),
      });
      const rawText = await resp.text();
      let remoteResp: unknown = rawText;
      try {
        remoteResp = rawText ? JSON.parse(rawText) : null;
      } catch {
        // keep text
      }
      if (!resp.ok) {
        return {
          ok: true,
          handoff_id: handoffId,
          mode: "export_package",
          dispatched_to: endpoint,
          remote_status: resp.status,
          fallback_reason: `远端 ArkheOS 返回 HTTP ${resp.status}，已同步附带标准可导入数据包。`,
          camp_import_payload: campImportPayload,
          export_package: exportPackage,
        };
      }
      return {
        ok: true,
        handoff_id: handoffId,
        mode: "dispatched",
        dispatched_to: endpoint,
        remote_status: resp.status,
        remote_response: remoteResp,
        camp_import_payload: campImportPayload,
        export_package: exportPackage,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: true,
        handoff_id: handoffId,
        mode: "export_package",
        dispatched_to: endpoint,
        fallback_reason: `连接 ArkheOS 失败（${msg}），已生成标准可导入 JSON 数据包。`,
        camp_import_payload: campImportPayload,
        export_package: exportPackage,
      };
    }
  }

  // ==================== D14：ArkheCamp -> ArkheCoplay 独立单页打包导出与直发 ====================

  async handleCoplayExport(
    user: PbUser,
    req: CoplayExportRequest,
  ): Promise<CoplayExportResponse> {
    if (!req || typeof req !== "object") {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
    }

    const locale = normalizeLocale(req.locale || user.locale);
    const audienceMode = normalizeAudienceMode(
      req.audience_mode || (user.role === "adult" ? "adult" : user.track),
      this.resolveTrack(user),
    );

    let projectId = String(req.project_id || "").trim();
    let projectTitle = String(req.title || "").trim();
    if (projectId) {
      const project = await this.pb.getRecord<PbProject>("projects", projectId);
      if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
      this.assertOwnership(user, project.owner, "项目");
      if (!projectTitle) projectTitle = project.title;
    }

    const buildId = String(req.build_id || "").trim();
    let rawHtml = typeof req.html === "string" ? req.html : "";
    let version = String(req.version || "1.0.0").trim().slice(0, 30) || "1.0.0";

    if (buildId) {
      const build = await this.pb.getRecord<PbBuild>("builds", buildId);
      if (!build) throw new TutorHttpError(404, "NOT_FOUND", "造物版本不存在");
      this.assertOwnership(user, build.owner, "造物作品");
      if (projectId && build.project && build.project !== projectId) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "build_id 与 project_id 不匹配");
      }
      if (!projectId && build.project) projectId = build.project;
      if (!rawHtml && build.html) rawHtml = build.html;
      if (!req.version && build.version) version = `0.${build.version}.0`;
    }

    if (!rawHtml.trim()) {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        locale === "en-US"
          ? "Missing build HTML (provide build_id or html)."
          : "缺少待导出的造物单页 HTML（请传入 build_id 或 html）。",
      );
    }

    // 导出前强制再次通过造物台静态安全校验（零外链、零 fetch/cookie、内联 CSP）
    const check = validateBuildHtml(rawHtml);
    if (!check.safe) {
      throw new TutorHttpError(
        400,
        "UNSAFE_BUILD_OUTPUT",
        locale === "en-US"
          ? `HTML failed ArkheCoplay sandbox security check: ${check.violations.join("; ")}`
          : `HTML 未通过 ArkheCoplay 沙盒安全校验：${check.violations.join("；")}`,
        { violations: check.violations },
      );
    }

    const exportId = `cpk_${crypto.randomBytes(6).toString("hex")}`;
    const title = projectTitle || (locale === "en-US" ? "ArkheCamp Prototype" : "ArkheCamp 造物原型");
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || "arkhecamp-prototype";
    const safeVersion = version.replace(/[^a-zA-Z0-9._-]/g, "");
    const fileName = `${slug}-v${safeVersion || "1.0.0"}.html`;
    const changelog = String(
      req.changelog ||
        (locale === "en-US"
          ? `Exported verified standalone HTML bundle from ArkheCamp (${exportId}).`
          : `从 ArkheCamp 造物台导出的已验证离线单页包（${exportId}）。`),
    ).slice(0, 1000);
    const summary = String(req.summary || "").trim().slice(0, 500);

    const manifest: Record<string, unknown> = {
      schema_version: "coplay-package@1.0",
      export_id: exportId,
      exported_at: new Date().toISOString(),
      source: "arkhecamp",
      entry_file: "index.html",
      file_name: fileName,
      version: safeVersion || "1.0.0",
      changelog,
      project_id: projectId || null,
      build_id: buildId || null,
      game_id: typeof req.game_id === "number" && Number.isFinite(req.game_id) ? req.game_id : null,
      title,
      summary,
      owner_id: user.id,
      owner_name: user.name,
      audience_mode: audienceMode,
      locale,
      sandbox_verified: true,
      csp_enforced: true,
      byte_length: Buffer.byteLength(check.sanitized_html, "utf-8"),
      license: "MIT",
    };

    const targetBase = String(req.target_url || process.env.ARKHECOPLAY_BASE_URL || "")
      .trim()
      .replace(/\/+$/, "");
    const targetToken = String(req.target_token || process.env.ARKHECOPLAY_API_TOKEN || "").trim();
    const uploadEndpoint = targetBase ? `${targetBase}/api/uploads` : "/api/uploads";

    const publishGuide =
      locale === "en-US"
        ? {
            endpoint: uploadEndpoint,
            steps: [
              `Save the standalone HTML bundle as "${fileName}" (or index.html).`,
              "Open ArkheCoplay Creator Studio -> Game Editor and select Upload Package.",
              "Upload the standalone HTML file (kind=package) and run the 30-second sandbox trial check.",
              "Publish for community playtesting, bug bounties, and transparent collaborator splits.",
            ],
            requirements: [
              "Single self-contained HTML entry with inline CSP meta header.",
              "Zero external scripts, stylesheets, fetch/XHR, or cookies.",
              "Compatible with ArkheCoplay POST /api/uploads (multipart kind='package').",
            ],
          }
        : {
            endpoint: uploadEndpoint,
            steps: [
              `将导出的独立离线 HTML 保存为「${fileName}」（或 index.html）。`,
              "打开 ArkheCoplay 创作者工作室 -> 作品编辑页，选择「上传独立包」。",
              "上传该单页 HTML 文件（kind=package），并运行 30 秒沙盒试玩自检。",
              "确认无报错后即可发布，开启社区试玩、60 秒捉虫赏金与透明分润。",
            ],
            requirements: [
              "单文件离线 HTML 入口并已内嵌严格 CSP 安全头。",
              "零外链脚本/样式、零 fetch/XHR 网络请求、零 Cookie 读写。",
              "原生兼容 ArkheCoplay POST /api/uploads（multipart kind='package'）。",
            ],
          };

    if (req.mode === "export_only" || !targetBase) {
      return {
        ok: true,
        export_id: exportId,
        mode: "offline_bundle",
        fallback_reason: targetBase
          ? undefined
          : locale === "en-US"
            ? "ARKHECOPLAY_BASE_URL is not configured; generated a verified standalone HTML bundle and publish guide."
            : "未配置 ARKHECOPLAY_BASE_URL，已生成通过安全校验的离线单页 HTML 包与 Coplay 发布指南。",
        file_name: fileName,
        manifest,
        standalone_html: check.sanitized_html,
        publish_guide: publishGuide,
      };
    }

    try {
      const form = new FormData();
      form.append(
        "file",
        new Blob([check.sanitized_html], { type: "text/html; charset=utf-8" }),
        "index.html",
      );
      form.append("kind", "package");
      if (typeof req.game_id === "number" && Number.isFinite(req.game_id) && req.game_id > 0) {
        form.append("gameId", String(Math.floor(req.game_id)));
      }
      form.append("version", safeVersion || "1.0.0");
      form.append("changelog", changelog);

      const headers: Record<string, string> = {};
      if (targetToken) {
        headers.Authorization = `Bearer ${targetToken}`;
      }

      const resp = await fetch(uploadEndpoint, {
        method: "POST",
        headers,
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
      const rawText = await resp.text();
      let remoteResp: unknown = rawText;
      try {
        remoteResp = rawText ? JSON.parse(rawText) : null;
      } catch {
        // keep text
      }

      if (!resp.ok) {
        return {
          ok: true,
          export_id: exportId,
          mode: "offline_bundle",
          dispatched_to: uploadEndpoint,
          remote_status: resp.status,
          fallback_reason: `远端 ArkheCoplay 返回 HTTP ${resp.status}，已附带通过安全校验的离线单页 HTML 包。`,
          file_name: fileName,
          manifest,
          standalone_html: check.sanitized_html,
          publish_guide: publishGuide,
        };
      }

      return {
        ok: true,
        export_id: exportId,
        mode: "dispatched",
        dispatched_to: uploadEndpoint,
        remote_status: resp.status,
        remote_response: remoteResp,
        file_name: fileName,
        manifest,
        standalone_html: check.sanitized_html,
        publish_guide: publishGuide,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: true,
        export_id: exportId,
        mode: "offline_bundle",
        dispatched_to: uploadEndpoint,
        fallback_reason: `连接 ArkheCoplay 失败（${msg}），已生成通过安全校验的离线单页 HTML 包。`,
        file_name: fileName,
        manifest,
        standalone_html: check.sanitized_html,
        publish_guide: publishGuide,
      };
    }
  }

  async handleArkheOsCallback(req: ArkheOsCallbackRequest): Promise<ArkheOsCallbackResponse> {
    if (!req || typeof req !== "object" || !req.handoff_id || !req.verdict || !req.summary) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 handoff_id、verdict 或 summary");
    }
    const allowedVerdicts = new Set(["pass", "conditional_pass", "revise", "stop"]);
    if (!allowedVerdicts.has(req.verdict)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "verdict 必须为 pass | conditional_pass | revise | stop");
    }
    const recordedAt = req.reviewed_at || new Date().toISOString();
    this.arkheOsCallbacks.set(req.handoff_id, { ...req, recorded_at: recordedAt });

    let persistedToPb = false;
    if (req.project_id) {
      try {
        const proj = await this.pb.getRecord<PbProject>("projects", req.project_id);
        if (proj) {
          await this.pb.createRecord("tutor_sessions", {
            owner: proj.owner,
            project: proj.id,
            station: 6,
            mode: "preview",
            prompt_id: "bridge-arkheos-callback",
            prompt_version: "1.0.0",
            model: "arkheos-blind-review",
            messages: [
              {
                speaker: "tutor",
                text: req.summary,
                at: recordedAt,
                meta: {
                  handoff_id: req.handoff_id,
                  verdict: req.verdict,
                  nine_seat_scores: req.nine_seat_scores || [],
                  premortem_risks: req.premortem_risks || [],
                },
              },
            ],
            ended: true,
            end_type: "completed",
          });
          persistedToPb = true;
        }
      } catch {
        persistedToPb = false;
      }
    }

    return {
      ok: true,
      handoff_id: req.handoff_id,
      verdict: req.verdict,
      recorded_at: recordedAt,
      persisted_to_pb: persistedToPb,
    };
  }

  // ==================== D12：公开只读作品分享（portfolio_shares） ====================

  async handleCreatePortfolioShare(
    user: PbUser,
    req: CreatePortfolioShareRequest,
  ): Promise<PortfolioShareResponse> {
    if (!req?.project_id) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id");
    }
    const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    this.assertOwnership(user, project.owner, "项目");

    const hours = Math.max(1, Math.min(24 * 90, Number(req.expires_in_hours ?? 24 * 30)));
    const token = crypto.randomBytes(24).toString("hex");
    const tokenHash = sha256Hex(token);
    const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
    const locale = normalizeLocale(req.locale || user.locale);
    const audienceMode = normalizeAudienceMode(
      req.audience_mode || (user.role === "adult" ? "adult" : user.track),
      this.resolveTrack(user),
    );

    const stations = await this.pb.listRecords<PbStation>("stations", {
      filter: `project = "${escapePbFilter(project.id)}"`,
      sort: "station",
      perPage: 10,
    });
    const snapshot = {
      project_title: project.title,
      current_station: project.current_station,
      owner_display_name: user.name,
      audience_mode: audienceMode,
      locale,
      stations: stations.map((s) => ({
        station: s.station,
        status: s.status,
      })),
      generated_at: new Date().toISOString(),
    };

    const created = await this.pb.createRecord<PbPortfolioShare>("portfolio_shares", {
      owner: project.owner,
      project: project.id,
      token_hash: tokenHash,
      label: String(req.label || project.title).slice(0, 80),
      audience_mode: audienceMode,
      locale,
      snapshot_json: snapshot,
      allow_parent_notes: Boolean(req.allow_parent_notes),
      expires_at: expiresAt,
      revoked: false,
      view_count: 0,
    });

    const publicPath = `/share/${token}`;
    return {
      share_id: created.id,
      token,
      public_path: publicPath,
      public_url: this.buildPublicUrl(publicPath),
      expires_at: expiresAt,
    };
  }

  async handleGetPublicPortfolioShare(token: string): Promise<Record<string, unknown>> {
    const clean = String(token || "").trim();
    if (!clean || clean.length < 8) {
      throw new TutorHttpError(404, "NOT_FOUND", "分享链接无效或不存在");
    }
    const hash = sha256Hex(clean);
    const rows = await this.pb.listRecords<PbPortfolioShare>("portfolio_shares", {
      filter: `token_hash = "${escapePbFilter(hash)}"`,
      perPage: 1,
    });
    const share = rows[0];
    if (!share || share.revoked) {
      throw new TutorHttpError(404, "NOT_FOUND", "分享链接不存在或已撤销");
    }
    const expMs = parseIsoMs(share.expires_at);
    if (expMs > 0 && Date.now() > expMs) {
      throw new TutorHttpError(410 as 404, "NOT_FOUND", "分享链接已过期");
    }
    await this.pb.updateRecord("portfolio_shares", share.id, {
      view_count: Number(share.view_count || 0) + 1,
    });
    return {
      share_id: share.id,
      label: share.label || "",
      audience_mode: share.audience_mode || "track_a",
      locale: share.locale || "zh-CN",
      allow_parent_notes: Boolean(share.allow_parent_notes),
      expires_at: share.expires_at,
      read_only: true,
      snapshot: share.snapshot_json || {},
    };
  }
}
