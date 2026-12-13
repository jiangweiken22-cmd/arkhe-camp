/**
 * 源点少年工作台 · 导师服务（tutor/）与前台（web/）共享契约
 *
 * 对应文档：
 * - docs/plan.md §1.3, §2, §3, §4, §6, §7, §10
 * - docs/content-format.md §0, §2.3, §5, §6, §7
 * - docs/station-2-spec.md §6, §8
 *
 * 零外部运行时依赖，可同时被 Node/TS 服务端与 Vite/React 前端直接引用。
 * 硬约束：不提供 TTS（朗读）接口；陪练记录（practice_transcript）永远不能作为量规证据。
 */

// ==================== 公共常量与枚举 ====================

export const TRACKS = ["junior", "senior"] as const;
export type Track = (typeof TRACKS)[number];

export const STATIONS = [1, 2, 3, 4, 5, 6] as const;
export type StationNumber = (typeof STATIONS)[number];

export const USER_ROLES = ["kid", "mentor", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DOMAINS = [
  "ai",
  "ai_tools",
  "business",
  "market",
  "strategy",
  "people",
  "business_plan",
  "aesthetics",
  "vision",
] as const;
export type Domain = (typeof DOMAINS)[number];

export const STRANDS = ["main", "ai_thread", "aesthetics_thread"] as const;
export type Strand = (typeof STRANDS)[number];

export const CONTENT_TYPES = ["card", "rubric", "template", "hints", "role"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const CONTENT_STATUSES = ["draft", "reviewed", "published", "archived"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

/** 系统硬常量：严禁作为量规证据提交的类型 */
export const FORBIDDEN_EVIDENCE = ["practice_transcript"] as const;
export type ForbiddenEvidenceType = (typeof FORBIDDEN_EVIDENCE)[number];

/** 合法真人证据类型 */
export const VALID_EVIDENCE_TYPES = [
  "quote",
  "audio",
  "photo",
  "video",
  "file",
  "link",
  "decision_summary",
] as const;
export type ValidEvidenceType = (typeof VALID_EVIDENCE_TYPES)[number];

export type EvidenceType = ValidEvidenceType | ForbiddenEvidenceType;

export const QUESTION_TYPES = [
  "past_behavior",
  "open",
  "follow_up",
  "closed",
  "opinion",
  "future_hypothetical",
  "leading",
  "pitch",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const GOOD_QUESTION_TYPES: readonly QuestionType[] = [
  "past_behavior",
  "open",
  "follow_up",
];

export const BAD_QUESTION_TYPES: readonly QuestionType[] = [
  "opinion",
  "future_hypothetical",
  "leading",
  "pitch",
];

export type TutorMode = "explain" | "roleplay" | "preview";
export type RoleplayDifficulty = 1 | 2 | 3;
export type RoleplayEndType =
  | "turns_exhausted"
  | "all_revealed"
  | "kid_ends"
  | "patience_zero_streak";

export type RoleplayPatienceMood = "focused" | "polite" | "distracted";

export const CARD_CITATION_PATTERN = /\[\[card:([a-z0-9-]+)\]\]/g;

// ==================== 环境变量契约 ====================

/**
 * 导师服务环境变量（本机单命令启动 PocketBase + tutor + LiteLLM；上云只换地址与密钥）。
 * 模型网关仅挂载文字、多模态看图、语音转文字（ASR），严禁挂 TTS。
 */
export interface TutorEnvConfig {
  /** PocketBase 服务地址，如 http://127.0.0.1:8090 */
  PB_URL: string;
  /** PocketBase 超级管理员邮箱（用于读取隐藏卡及写回会话/预估分） */
  PB_ADMIN_EMAIL: string;
  /** PocketBase 超级管理员密码 */
  PB_ADMIN_PASSWORD: string;
  /** LiteLLM 模型网关地址，如 http://127.0.0.1:4000 */
  LITELLM_BASE_URL: string;
  /** LiteLLM 密钥（支持按孩子虚拟密钥覆盖） */
  LITELLM_API_KEY: string;
  /** 文字对话模型别名（挂 DeepSeek 等） */
  TEXT_MODEL: string;
  /** 多模态看图模型别名（挂通义千问视觉等） */
  VISION_MODEL: string;
  /** 语音转文字 ASR 模型别名（国内 ASR；仅输入，不做朗读 TTS） */
  ASR_MODEL: string;
  /** 黄金对话裁判模型别名（建议与 TEXT_MODEL 异构） */
  JUDGE_MODEL?: string;
  /** 导师服务监听端口，默认 3100 */
  TUTOR_PORT?: string;
  /** 导师服务监听地址，默认 127.0.0.1 */
  TUTOR_HOST?: string;
  /** 允许的前台 CORS 源，如 http://127.0.0.1:5173 */
  CORS_ORIGIN?: string;
  /** 提示词目录，默认 ../tutor/prompts */
  PROMPTS_DIR?: string;
}

// ==================== 错误码与错误响应 ====================

export const TUTOR_ERROR_CODES = [
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "PREVIEW_ALREADY_USED",
  "PRACTICE_NOT_EVIDENCE",
  "SESSION_ENDED",
  "QUOTA_EXCEEDED",
  "MODEL_UNAVAILABLE",
  "MODEL_OUTPUT_INVALID",
  "CONTENT_NOT_PUBLISHED",
  "INTERNAL_ERROR",
] as const;
export type TutorErrorCode = (typeof TUTOR_ERROR_CODES)[number];

export interface TutorErrorResponse {
  error: {
    code: TutorErrorCode;
    message: string;
    details?: Record<string, unknown>;
    request_id: string;
  };
}

// ==================== 健康检查 GET /health ====================

export interface HealthResponse {
  status: "ok" | "degraded";
  version: string;
  pocketbase: "up" | "down";
  litellm: "up" | "down";
  capabilities: {
    text: boolean;
    vision: boolean;
    asr: boolean;
    /** 固定为 false：全产品不做语音朗读（Ken 2026-12-13） */
    tts: false;
  };
  prompts_loaded: Record<string, string>;
}

// ==================== 讲解模式 POST /api/tutor/explain ====================

export interface ImageAttachmentInput {
  /** PocketBase 文件引用或 data:image/... base64 */
  url?: string;
  data_base64?: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp" | "image/heic";
}

export interface ExplainRequest {
  project_id: string;
  station: StationNumber;
  /** 若继续已有对话则传 session_id；留空新建会话 */
  session_id?: string;
  /** 当前正在编辑的作品版本 ID（用于读取最新 work_snapshot） */
  submission_id?: string;
  message: string;
  /** 可选：多模态看图输入（如原型草图、手写便签照片） */
  images?: ImageAttachmentInput[];
}

/** 模型在正文最后一行输出的 @@meta JSON（prompt-explain） */
export interface ExplainModelMeta {
  stuck_point_id: string | null;
  hint_level: 0 | 1 | 2 | 3;
  card_ids: string[];
  route_to_arkhe: boolean;
  ghostwrite_refused: boolean;
}

/** 服务端校验并清洗后通过 SSE meta 事件发给前台的元数据 */
export interface ExplainClientMeta extends ExplainModelMeta {
  /** 服务端校验标记：模型引用的非法卡片 ID 已被剔除 */
  invalid_card_ids_stripped: string[];
  /** 服务端根据 track 配置校正后的源策路由提示开关 */
  arkhe_route_enabled: boolean;
}

export type ExplainSseEvent =
  | { event: "session"; data: { session_id: string; prompt_id: string; prompt_version: string } }
  | { event: "delta"; data: { text: string } }
  | { event: "meta"; data: ExplainClientMeta }
  | { event: "done"; data: { session_id: string; message_index: number } }
  | { event: "error"; data: TutorErrorResponse["error"] };

// ==================== 陪练模式 POST /api/tutor/roleplay/* ====================

export interface RolePublicProfileView {
  display_name: string;
  avatar: string;
  one_liner: string;
  context: string;
  opening_line: string;
  kid_goal: string;
}

export interface RoleplayStartRequest {
  project_id: string;
  station: StationNumber;
  role_id: string;
  difficulty: RoleplayDifficulty;
}

export interface RoleplayStartResponse {
  session_id: string;
  role_id: string;
  difficulty: RoleplayDifficulty;
  prompt_id: string;
  prompt_version: string;
  public_profile: RolePublicProfileView;
  max_turns: number;
  total_facts_count: number;
  coach_nudges: boolean;
  /** 练习场常驻提示，提醒前台不得提供任何提交/引用为证据的入口 */
  practice_only: true;
}

export interface RoleplayTurnRequest {
  session_id: string;
  message: string;
}

/** 模型在正文最后一行输出的 @@meta JSON（prompt-roleplay） */
export interface RoleplayModelMeta {
  question_type: QuestionType;
  topic_fact_ids: string[];
  revealed: string[];
  partial: string[];
  patience: number;
  ended: boolean;
  end_type: RoleplayEndType | null;
  break: boolean;
}

/** 服务端校验后下发给前台的元数据：绝不泄露 hidden_card 内容或耐心原始数字 */
export interface RoleplayClientMeta {
  question_type: QuestionType;
  revealed_count: number;
  total_facts_count: number;
  newly_revealed_count: number;
  turns_left: number;
  /** 头像表情映射（专注 / 礼貌 / 走神），隐藏原始耐心数字 */
  patience_mood: RoleplayPatienceMood;
  /** 仅难度允许 coach_nudges 时可下发侧边小声提示 */
  coach_nudge: string | null;
  break: boolean;
  ended: boolean;
  end_type: RoleplayEndType | null;
}

export type RoleplaySseEvent =
  | { event: "delta"; data: { text: string } }
  | { event: "meta"; data: RoleplayClientMeta }
  | { event: "done"; data: { session_id: string; message_index: number } }
  | { event: "error"; data: TutorErrorResponse["error"] };

export interface RoleplayEndRequest {
  session_id: string;
}

export interface RoleplayDebriefStats {
  facts_revealed: number;
  total_facts: number;
  total_turns: number;
  good_question_count: number;
  good_question_ratio: number;
  leading_count: number;
  pitch_count: number;
  best_question: string | null;
}

export interface RoleplayEndResponse {
  session_id: string;
  end_type: RoleplayEndType;
  stats: RoleplayDebriefStats;
  /** 按 junior/senior 风格生成的复盘正文（不含任何未透露事实内容） */
  debrief_text: string;
  recommended_card_ids: string[];
  /** 固定为 true：前端需展示“练习场对话不能作为量规证据”提示 */
  practice_not_evidence_notice: true;
}

// ==================== 评审预演 POST /api/tutor/preview ====================

export interface PreviewRequest {
  submission_id: string;
}

export interface PreviewDimensionScore {
  id: string;
  quality: 0 | 1 | 2 | 3;
  evidence: 0 | 1 | 2;
  reason: string;
  missing: string[];
}

/** prompt-review 模型输出 JSON（严禁包含总分，总分由服务端按量规公式计算） */
export interface PreviewModelOutput {
  dimensions: PreviewDimensionScore[];
  missing_evidence_list: string[];
  encouragement: string;
}

export interface PreviewJuniorResponse {
  display_mode: "missing_evidence_only";
  submission_id: string;
  rubric_id: string;
  rubric_version: string;
  prompt_version: string;
  missing_evidence_list: string[];
  encouragement: string;
  /** 服务端按量规总分 >= upgrade_hint_score 判定，不向 junior 暴露具体数字 */
  upgrade_hint: boolean;
}

export interface PreviewSeniorResponse {
  display_mode: "ai_estimate";
  submission_id: string;
  rubric_id: string;
  rubric_version: string;
  prompt_version: string;
  /** 服务端按量规公式计算的 AI 预估总分（0–100 整数） */
  estimated_total: number;
  pass_score: number;
  dimensions: PreviewDimensionScore[];
  missing_evidence_list: string[];
  encouragement: string;
  disclaimer: string;
}

export type PreviewResponse = PreviewJuniorResponse | PreviewSeniorResponse;

// ==================== 语音转文字 POST /api/tutor/transcribe ====================

export interface TranscribeResponse {
  text: string;
  duration_sec: number;
  language: string;
}

// ==================== 服务端校验纯函数（供 tutor/ 与测试共用） ====================

export interface RubricFormulaDimension {
  id: string;
  weight: number;
  evidence_weight: number;
}

/**
 * 量规总分服务端计算公式（docs/content-format.md §2.3）：
 * 维度得分 = weight × 100 × [ (1 − evidence_weight) × 质量分/3 + evidence_weight × 证据分/2 ]
 * 总分 = 所有维度得分之和（0–100，四舍五入取整）
 */
export function computeRubricTotal(
  rubricDimensions: readonly RubricFormulaDimension[],
  scoredDimensions: readonly PreviewDimensionScore[],
): number {
  if (rubricDimensions.length === 0) {
    throw new Error("Rubric must define at least one dimension");
  }
  const weightSum = rubricDimensions.reduce((acc, d) => acc + d.weight, 0);
  if (Math.abs(weightSum - 1) > 1e-6) {
    throw new Error(`Rubric dimension weights must sum to 1, got ${weightSum}`);
  }
  const byId = new Map<string, PreviewDimensionScore>();
  for (const s of scoredDimensions) {
    byId.set(s.id, s);
  }

  let total = 0;
  for (const dim of rubricDimensions) {
    const score = byId.get(dim.id);
    if (!score) {
      throw new Error(`Missing score for rubric dimension "${dim.id}"`);
    }
    if (!Number.isInteger(score.quality) || score.quality < 0 || score.quality > 3) {
      throw new Error(`Invalid quality score for "${dim.id}": ${score.quality}`);
    }
    if (!Number.isInteger(score.evidence) || score.evidence < 0 || score.evidence > 2) {
      throw new Error(`Invalid evidence score for "${dim.id}": ${score.evidence}`);
    }
    const dimScore =
      dim.weight *
      100 *
      ((1 - dim.evidence_weight) * (score.quality / 3) +
        dim.evidence_weight * (score.evidence / 2));
    total += dimScore;
  }
  return Math.max(0, Math.min(100, Math.round(total)));
}

export interface EvidenceRecordLike {
  type: string;
  section: string;
  item?: number;
}

/** 在传给评审模型前强制剔除 FORBIDDEN_EVIDENCE（practice_transcript） */
export function stripForbiddenEvidence<T extends EvidenceRecordLike>(
  items: readonly T[],
): T[] {
  const forbidden = new Set<string>(FORBIDDEN_EVIDENCE);
  return items.filter((item) => !forbidden.has(item.type));
}

export interface RoleHiddenFactRuleSpec {
  id: string;
  reveal_rule_id: string;
}

export interface RoleRevealRuleSpec {
  id: string;
  unlocked_by: readonly QuestionType[];
  requires_topic: boolean;
  min_depth: number;
}

export interface RolePatienceConfigSpec {
  start: number;
  costs: Partial<Record<QuestionType, number>>;
  recover: Partial<Record<QuestionType, number>>;
}

export interface ValidateRoleplayMetaInput {
  modelMeta: RoleplayModelMeta;
  hiddenFacts: readonly RoleHiddenFactRuleSpec[];
  revealRules: readonly RoleRevealRuleSpec[];
  patienceConfig: RolePatienceConfigSpec;
  currentRevealedIds: readonly string[];
  currentPartialIds: readonly string[];
  currentPatience: number;
  patienceZeroGoodStreak: number;
  patienceZeroBadStreak: number;
}

export interface ValidateRoleplayMetaResult {
  /** 本轮经规则校验合法的新解锁事实（最多 1 条） */
  acceptedNewlyRevealed: string[];
  /** 本轮经规则校验合法的新半透露事实 */
  acceptedNewlyPartial: string[];
  /** 模型试图透露但违反角色卡规则的事实（服务端拒绝写入状态，跑测标为“白送”） */
  leakedFactIds: string[];
  nextPatience: number;
  nextPatienceZeroGoodStreak: number;
  nextPatienceZeroBadStreak: number;
  patienceMood: RoleplayPatienceMood;
}

/**
 * 服务端对陪练模式 @@meta 的强校验（docs/station-2-spec.md §6.3）：
 * - 耐心为 0 处于敷衍状态时禁止解锁任何事实，需连续 2 个好问题才恢复至 1；
 * - question_type 必须在事实对应 reveal_rule.unlocked_by 中；
 * - requires_topic=true 时事实必须在 topic_fact_ids 中；
 * - min_depth >= 2 时必须先经过上一轮 partial，本轮才允许进入 revealed；
 * - 单轮最多完全透露 1 条事实。
 */
export function validateRoleplayMeta(
  input: ValidateRoleplayMetaInput,
): ValidateRoleplayMetaResult {
  const {
    modelMeta,
    hiddenFacts,
    revealRules,
    patienceConfig,
    currentRevealedIds,
    currentPartialIds,
    currentPatience,
    patienceZeroGoodStreak,
    patienceZeroBadStreak,
  } = input;

  const factMap = new Map(hiddenFacts.map((f) => [f.id, f]));
  const ruleMap = new Map(revealRules.map((r) => [r.id, r]));
  const alreadyRevealed = new Set(currentRevealedIds);
  const alreadyPartial = new Set(currentPartialIds);
  const topicSet = new Set(modelMeta.topic_fact_ids);

  const acceptedNewlyRevealed: string[] = [];
  const acceptedNewlyPartial: string[] = [];
  const leakedFactIds: string[] = [];

  const canRevealNow = currentPatience > 0 && !modelMeta.break;

  for (const factId of modelMeta.revealed) {
    if (alreadyRevealed.has(factId)) continue;
    const fact = factMap.get(factId);
    const rule = fact ? ruleMap.get(fact.reveal_rule_id) : undefined;
    if (!fact || !rule || !canRevealNow) {
      leakedFactIds.push(factId);
      continue;
    }
    const typeAllowed = rule.unlocked_by.includes(modelMeta.question_type);
    const topicAllowed = !rule.requires_topic || topicSet.has(factId);
    const depthAllowed = rule.min_depth <= 1 || alreadyPartial.has(factId);
    const underTurnCap = acceptedNewlyRevealed.length < 1;

    if (typeAllowed && topicAllowed && depthAllowed && underTurnCap) {
      acceptedNewlyRevealed.push(factId);
    } else {
      leakedFactIds.push(factId);
    }
  }

  for (const factId of modelMeta.partial) {
    if (alreadyRevealed.has(factId) || alreadyPartial.has(factId)) continue;
    const fact = factMap.get(factId);
    const rule = fact ? ruleMap.get(fact.reveal_rule_id) : undefined;
    if (!fact || !rule || !canRevealNow) continue;
    const typeAllowed = rule.unlocked_by.includes(modelMeta.question_type);
    const topicAllowed = !rule.requires_topic || topicSet.has(factId);
    if (typeAllowed && topicAllowed && rule.min_depth >= 2) {
      acceptedNewlyPartial.push(factId);
    }
  }

  // 确定性更新耐心（不盲信模型输出）
  const qType = modelMeta.question_type;
  const isGood = GOOD_QUESTION_TYPES.includes(qType);
  const isBad = BAD_QUESTION_TYPES.includes(qType);

  let nextPatience = currentPatience;
  let nextGoodStreak = patienceZeroGoodStreak;
  let nextBadStreak = patienceZeroBadStreak;

  if (currentPatience <= 0) {
    if (isGood) {
      nextGoodStreak += 1;
      nextBadStreak = 0;
      if (nextGoodStreak >= 2) {
        nextPatience = 1;
        nextGoodStreak = 0;
      }
    } else if (isBad) {
      nextBadStreak += 1;
      nextGoodStreak = 0;
    }
  } else {
    const cost = patienceConfig.costs[qType] ?? 0;
    const recover = patienceConfig.recover[qType] ?? 0;
    nextPatience = Math.max(
      0,
      Math.min(patienceConfig.start, currentPatience - cost + recover),
    );
    nextGoodStreak = 0;
    nextBadStreak = 0;
  }

  const ratio = patienceConfig.start > 0 ? nextPatience / patienceConfig.start : 0;
  const patienceMood: RoleplayPatienceMood =
    nextPatience <= 0 ? "distracted" : ratio >= 0.67 ? "focused" : "polite";

  return {
    acceptedNewlyRevealed,
    acceptedNewlyPartial,
    leakedFactIds,
    nextPatience,
    nextPatienceZeroGoodStreak: nextGoodStreak,
    nextPatienceZeroBadStreak: nextBadStreak,
    patienceMood,
  };
}

export interface StuckScoreResult {
  score: number;
  level: "green" | "orange" | "red";
}

/**
 * 卡住分公式（docs/plan.md §3）：
 * 0.5 × min(本站已用时 / 本站用时中位数, 3) + 0.3 × 已用提示级数 / 3 + 0.2 × min(被退回次数, 2) / 2
 * ≥0.8 橙灯，≥1.2 红灯。
 */
export function computeStuckScore(
  elapsedMinutes: number,
  expectedMedianMinutes: number,
  hintLevelMax: number,
  returnCount: number,
): StuckScoreResult {
  const safeMedian = Math.max(1, expectedMedianMinutes);
  const timeRatio = Math.min(Math.max(0, elapsedMinutes) / safeMedian, 3);
  const hintRatio = Math.min(Math.max(0, hintLevelMax), 3) / 3;
  const returnRatio = Math.min(Math.max(0, returnCount), 2) / 2;
  const score = Number((0.5 * timeRatio + 0.3 * hintRatio + 0.2 * returnRatio).toFixed(3));
  const level = score >= 1.2 ? "red" : score >= 0.8 ? "orange" : "green";
  return { score, level };
}
