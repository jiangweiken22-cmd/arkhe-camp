/**
 * 源点少年工作台 · 导师服务（tutor/）与前台（web/）共享契约（D0–D6 + C.5 v0.2.0）
 *
 * 对应文档：
 * - docs/plan.md §1.3, §2, §3, §4, §5, §6, §7, §10, §11.6
 * - docs/content-format.md §0, §1, §2.3, §5, §6, §7
 * - docs/station-2-spec.md §6, §8
 * - docs/d6-upgrade-spec.md（A 反讨好 / B 回执 / C.1–C.4 真人分身与预测校准 / C.5 多消费者分身试卖沙盘 / D AI 造物台）
 *
 * 零外部运行时依赖，可同时被 Node/TS 服务端与 Vite/React 前端直接引用。
 * 硬约束：不提供 TTS（朗读）接口；陪练记录（practice_transcript）与试卖沙盘模拟记录（panel_simulation）永远不能作为量规证据。
 */

// ==================== 公共常量与枚举 ====================

export const TRACKS = ["junior", "senior"] as const;
export type Track = (typeof TRACKS)[number];

export const AUDIENCE_MODES = ["track_a", "track_b", "track_c", "adult"] as const;
export type AudienceMode = (typeof AUDIENCE_MODES)[number];
export type TrackOrAudienceMode = Track | AudienceMode | "explorer" | "builder" | "founder";

export const PILLAR_TYPES = [
  "core_required",
  "elective",
  "knowledge_frontier",
  "cross_disciplinary",
  "case_seminar",
  "structured_debate",
  "lab_practicum",
] as const;
export type PillarType = (typeof PILLAR_TYPES)[number];

export const SUPPORTED_LOCALES = ["zh-CN", "en-US"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export function normalizeLocale(input?: string | null): SupportedLocale {
  return String(input || "").trim().toLowerCase().startsWith("en") ? "en-US" : "zh-CN";
}

export function normalizeAudienceMode(
  input?: string | null,
  fallbackTrack?: Track,
): AudienceMode {
  const raw = String(input || "").trim().toLowerCase();
  if (raw === "adult") return "adult";
  if (raw === "track_c" || raw === "founder") return "track_c";
  if (raw === "track_b" || raw === "senior" || raw === "builder") return "track_b";
  if (raw === "track_a" || raw === "junior" || raw === "explorer") return "track_a";
  return fallbackTrack === "senior" ? "track_b" : "track_a";
}

export function audienceModeToTrack(mode?: string | null): Track {
  const raw = String(mode || "").trim().toLowerCase();
  if (
    raw === "senior" ||
    raw === "track_b" ||
    raw === "builder" ||
    raw === "track_c" ||
    raw === "founder" ||
    raw === "adult"
  ) {
    return "senior";
  }
  return "junior";
}

export const STATIONS = [1, 2, 3, 4, 5, 6] as const;
export type StationNumber = (typeof STATIONS)[number];

export const USER_ROLES = [
  "kid",
  "adult",
  "coach",
  "mentor",
  "industry_mentor",
  "parent",
  "admin",
] as const;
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

export const CONTENT_TYPES = [
  "card",
  "rubric",
  "template",
  "hints",
  "role",
  "lecture",
  "range",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

/** 六大支柱新增扩展内容类型（独立导出，保持前端既有 ContentType switch 100% 向后兼容） */
export const PILLAR_CONTENT_TYPES = [
  "seminar",
  "debate",
  "simulation",
  "elective",
] as const;
export type PillarContentType = (typeof PILLAR_CONTENT_TYPES)[number];
export type AllContentType = ContentType | PillarContentType;

export const CONTENT_STATUSES = ["draft", "reviewed", "published", "archived"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

/** D6 规范工具名（8 个） */
export const CANONICAL_AI_TOOLS = [
  "造物台·拼提示词",
  "造物台·对照实验",
  "造物台·造原型",
  "造物台·写考卷",
  "造物台·工具卡",
  "语音转文字",
  "看图模型",
  "练习场",
] as const;
export type CanonicalAiTool = (typeof CANONICAL_AI_TOOLS)[number];

/** 系统硬常量：严禁作为量规证据提交的类型 */
export const FORBIDDEN_EVIDENCE = ["practice_transcript", "panel_simulation"] as const;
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

export type TutorMode = "explain" | "roleplay" | "preview" | "twin" | "build";
export type RoleplayDifficulty = 1 | 2 | 3;
export type RoleplayEndType =
  | "turns_exhausted"
  | "all_revealed"
  | "kid_ends"
  | "patience_zero_streak";

export type RoleplayPatienceMood = "focused" | "polite" | "distracted";

export const CARD_CITATION_PATTERN = /\[\[card:([a-z0-9-]+)\]\]/g;

// ==================== D6 模块 A：反讨好态度状态机类型 ====================

export const STANCE_LEVELS = [
  "resistant",
  "skeptical",
  "indifferent",
  "curious",
  "interested",
] as const;
export type StanceLevel = (typeof STANCE_LEVELS)[number];

export const STANCE_KEY_TRIGGERS = [
  "asks_past_behavior",
  "asks_cost",
  "reflects_quote",
  "addresses_concern",
  "shows_real_evidence",
] as const;
export type StanceKeyTrigger = (typeof STANCE_KEY_TRIGGERS)[number];

export const STANCE_LOCK_TRIGGERS = [
  "pitch",
  "leading",
  "pressure",
  "flattery",
] as const;
export type StanceLockTrigger = (typeof STANCE_LOCK_TRIGGERS)[number];

export type HiddenFactCategory =
  | "real_behavior"
  | "real_pain"
  | "workaround"
  | "cost"
  | "concern"
  | "stated_vs_actual";

export interface RoleStanceKey {
  id: string;
  trigger: StanceKeyTrigger;
  requires_fact_ids?: string[];
  requires_categories?: HiddenFactCategory[];
  once?: boolean;
}

export interface RoleStanceLock {
  trigger: StanceLockTrigger;
  effect: "freeze" | "drop";
  say: string;
}

export interface RoleStanceConfig {
  initial: "resistant" | "skeptical" | "indifferent";
  ladder: readonly StanceLevel[];
  keys: readonly RoleStanceKey[];
  locks: readonly RoleStanceLock[];
  ceiling_without_evidence: StanceLevel;
  say_by_level: Record<StanceLevel, string>;
}

export interface StanceTimelinePoint {
  turn: number;
  stance_before: StanceLevel;
  stance_after: StanceLevel;
  delta: -1 | 0 | 1;
  action: "rise" | "freeze" | "drop" | "hold";
  trigger_label: string;
  kid_text: string;
  key_id?: string | null;
  lock_trigger?: StanceLockTrigger | null;
}

// ==================== 环境变量契约 ====================

export interface TutorEnvConfig {
  PB_URL: string;
  PB_ADMIN_EMAIL: string;
  PB_ADMIN_PASSWORD: string;
  LITELLM_BASE_URL: string;
  LITELLM_API_KEY: string;
  TEXT_MODEL: string;
  VISION_MODEL: string;
  ASR_MODEL: string;
  JUDGE_MODEL?: string;
  TUTOR_PORT?: string;
  TUTOR_HOST?: string;
  CORS_ORIGIN?: string;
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
  "RECEIPT_EXPIRED",
  "RECEIPT_ALREADY_USED",
  "SELF_CONFIRM_FORBIDDEN",
  "PREDICTION_LOCKED",
  "PANEL_RUN_LOCKED",
  "UNSAFE_BUILD_OUTPUT",
  "TOOL_NOT_ALLOWED_FOR_TRACK",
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

export type ClassroomVoiceMode = "opt_in_server" | "browser_speech" | "off";

export interface HealthResponse {
  status: "ok" | "degraded";
  version: string;
  pocketbase: "up" | "down";
  litellm: "up" | "down";
  capabilities: {
    text: boolean;
    vision: boolean;
    asr: boolean;
    /** 固定为 false：知识卡层永不开启自动语音朗读（Ken 2026-12-13） */
    tts: false;
    /** Route B：沉浸式互动课堂显式自愿开启的按需语音（仅限 /api/tutor/classroom/voice，严禁用于知识卡） */
    classroom_voice: ClassroomVoiceMode;
    deeptutor_dual_loop: boolean;
    openmaic_classroom: boolean;
    explain_code: boolean;
    sketch_to_layout: boolean;
    learning_progress: boolean;
  };
  prompts_loaded: Record<string, string>;
}

// ==================== Route B：互动课堂自愿语音 & 终身记忆契约 ====================

export interface LearnerMemoryRecord {
  user_id: string;
  track_id: string;
  mastery_json: Record<string, unknown>;
  misconceptions_json: Array<Record<string, unknown>>;
  journal_json: Array<Record<string, unknown>>;
  preferences_json: Record<string, unknown>;
  updated_at: string;
}

export interface ClassroomSessionRecord {
  session_id: string;
  user_id: string;
  topic: string;
  pillar_type?: PillarType;
  deck_json: Record<string, unknown>;
  transcript_json: Array<Record<string, unknown>>;
  stance_history_json: Array<Record<string, unknown>>;
  voice_enabled: boolean;
  updated_at: string;
}

export interface ClassroomVoiceRequest {
  /** 必须显式为 true：用户主动点击开启互动课堂语音 */
  opt_in: true;
  session_id: string;
  speaker_role: "host" | "challenger" | "mentor" | "classmate" | string;
  text: string;
  locale?: SupportedLocale;
  voice_id?: string;
  /** 严禁在知识卡场景触发课堂语音（传入将返回 400） */
  card_id?: never;
}

export interface ClassroomVoiceResponse {
  ok: boolean;
  mode: ClassroomVoiceMode;
  opt_in_verified: boolean;
  card_tts_disabled: true;
  session_id: string;
  speaker_role: string;
  locale: SupportedLocale;
  speech_plan?: {
    text: string;
    lang: string;
    rate: number;
    pitch: number;
    voice_id?: string;
  };
  audio_base64?: string;
  mime_type?: string;
  fallback_reason?: string;
}

// ==================== 讲解模式 POST /api/tutor/explain ====================

export interface ImageAttachmentInput {
  url?: string;
  data_base64?: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp" | "image/heic";
}

export interface ExplainRequest {
  project_id: string;
  station: StationNumber;
  session_id?: string;
  submission_id?: string;
  message: string;
  images?: ImageAttachmentInput[];
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
}

export interface ExplainModelMeta {
  stuck_point_id: string | null;
  hint_level: 0 | 1 | 2 | 3;
  card_ids: string[];
  route_to_arkhe: boolean;
  ghostwrite_refused: boolean;
}

/** D10: 运行时知识检索引擎召回的权威教研/经管案例锚点（向后兼容可选字段） */
export interface RetrievedKnowledgeAnchor {
  id: string;
  pillar: string;
  title: string;
  plain_summary: string;
  socratic_question?: string;
  source_citation: string;
  score: number;
}

export interface ExplainClientMeta extends ExplainModelMeta {
  invalid_card_ids_stripped: string[];
  arkhe_route_enabled: boolean;
  /** D10: 本轮回答动态召回的 Top-K 教研/经管案例锚点 */
  retrieved_anchors?: RetrievedKnowledgeAnchor[];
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
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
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
  /** D6: 若角色含 stance，返回初始态度与阶梯配置 */
  initial_stance?: StanceLevel;
  stance_ladder?: StanceLevel[];
  ceiling_without_evidence?: StanceLevel;
  practice_only: true;
}

export interface RoleplayTurnRequest {
  session_id: string;
  message: string;
  /** ④⑤ 站孩子在对话中出示真实证据时可选传入（服务端也可基于已确认证据自动判定） */
  evidence_ids?: string[];
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
}

/** 模型在正文最后一行输出的 @@meta JSON（prompt-roleplay，D6 扩展 stance_claim / key_claim） */
export interface RoleplayModelMeta {
  question_type: QuestionType;
  topic_fact_ids: string[];
  revealed: string[];
  partial: string[];
  patience: number;
  ended: boolean;
  end_type: RoleplayEndType | null;
  break: boolean;
  /** D6: 模型申报的新态度（以服务端裁决值为准） */
  stance_claim?: StanceLevel;
  /** D6: 模型申报用到的钥匙 id（以服务端裁决值为准） */
  key_claim?: string | null;
}

/** 服务端校验后下发给前台的元数据：绝不泄露 hidden_card 内容或耐心原始数字 */
export interface RoleplayClientMeta {
  question_type: QuestionType;
  revealed_count: number;
  total_facts_count: number;
  newly_revealed_count: number;
  turns_left: number;
  patience_mood: RoleplayPatienceMood;
  coach_nudge: string | null;
  break: boolean;
  ended: boolean;
  end_type: RoleplayEndType | null;
  /** D6: 服务端权威裁决后的态度状态 */
  current_stance?: StanceLevel;
  stance_delta?: -1 | 0 | 1;
  stance_locked_by?: StanceLockTrigger | null;
  stance_key_used?: string | null;
  stance_mismatch?: boolean;
  lock_notice?: string | null;
  /** D10: 陪练提示关联的教研/访谈锚点（绝不向角色台词泄露） */
  retrieved_anchors?: RetrievedKnowledgeAnchor[];
}

export type RoleplaySseEvent =
  | { event: "delta"; data: { text: string } }
  | { event: "meta"; data: RoleplayClientMeta }
  | { event: "done"; data: { session_id: string; message_index: number } }
  | { event: "error"; data: TutorErrorResponse["error"] };

export interface RoleplayEndRequest {
  session_id: string;
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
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
  debrief_text: string;
  recommended_card_ids: string[];
  /** D6 §A.4: 复盘态度变化曲线（每轮横纵坐标与触发标注） */
  stance_curve?: StanceTimelinePoint[];
  /** D10: 复盘建议引用的教研/经管案例锚点 */
  retrieved_anchors?: RetrievedKnowledgeAnchor[];
  practice_not_evidence_notice: true;
}

// ==================== 评审预演 POST /api/tutor/preview ====================

export interface PreviewRequest {
  submission_id: string;
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
}

export interface PreviewDimensionScore {
  id: string;
  quality: 0 | 1 | 2 | 3;
  evidence: 0 | 1 | 2;
  reason: string;
  missing: string[];
}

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
  upgrade_hint: boolean;
  receipt_cap_applied?: boolean;
  /** D10: 评审预演引用的零黑话教研/案例锚点 */
  retrieved_anchors?: RetrievedKnowledgeAnchor[];
}

export interface PreviewSeniorResponse {
  display_mode: "ai_estimate";
  submission_id: string;
  rubric_id: string;
  rubric_version: string;
  prompt_version: string;
  estimated_total: number;
  pass_score: number;
  dimensions: PreviewDimensionScore[];
  missing_evidence_list: string[];
  encouragement: string;
  disclaimer: string;
  receipt_cap_applied?: boolean;
  /** D10: 评审预演引用的经管/教研案例锚点 */
  retrieved_anchors?: RetrievedKnowledgeAnchor[];
}

export type PreviewResponse = PreviewJuniorResponse | PreviewSeniorResponse;

// ==================== 语音转文字 POST /api/tutor/transcribe ====================

export interface TranscribeResponse {
  text: string;
  duration_sec: number;
  language: string;
}

// ==================== D6 模块 B：受访者 72h 一次性回执 ====================

export type ReceiptStatus = "pending" | "confirmed" | "denied" | "expired" | "suspicious";

export interface CreateReceiptRequest {
  evidence_id: string;
  /** 可选覆盖过期小时数，默认 72，最大 72 */
  expires_in_hours?: number;
}

export interface CreateReceiptResponse {
  receipt_id: string;
  evidence_id: string;
  token: string;
  public_path: string;
  public_url?: string;
  expires_at: string;
  status: "pending";
}

export interface PublicReceiptView {
  receipt_id: string;
  status: ReceiptStatus;
  expires_at: string;
  kid_name: string;
  project_title: string;
  quoted_text: string;
  speaker: string;
  already_submitted: boolean;
}

export interface SubmitReceiptRequest {
  confirmed: boolean;
  respondent_quote?: string;
  want_score?: 1 | 2 | 3 | 4 | 5 | null;
  device_hint?: string;
}

export interface SubmitReceiptResponse {
  receipt_id: string;
  evidence_id: string;
  status: "confirmed" | "denied" | "suspicious";
  suspicious: boolean;
  respondent_quote: string;
  want_score: number | null;
  confirmed_at: string;
  thanks_message: string;
  project_title: string;
}

// ==================== D6 模块 C.1–C.4：真人分身与预测校准（不含 C.5） ====================

export const TWIN_REFUSAL_PHRASE = "这个你得去问真的他" as const;

export interface TwinQuote {
  id: string;
  text: string;
  source_evidence_id?: string;
  from_actual?: boolean;
}

export interface TwinFact {
  id: string;
  content: string;
  quote_ids: string[];
}

export interface CreateTwinRequest {
  project_id: string;
  persona_label: string;
  /** 孩子 ② 站作品中该受访者的证据 ID 列表（可空时直接传 quotes） */
  evidence_ids?: string[];
  quotes?: Array<{ text: string; source_evidence_id?: string }>;
  unknowns?: string[];
}

export interface TwinSummaryResponse {
  id: string;
  project_id: string;
  persona_label: string;
  quotes: TwinQuote[];
  facts: TwinFact[];
  unknowns: string[];
  to_ask_list: string[];
  current_stance: StanceLevel;
  practice_only: true;
}

export interface TwinChatRequest {
  message: string;
}

export interface TwinChatResponse {
  twin_id: string;
  reply: string;
  refused: boolean;
  cites: string[];
  invalid_cites_rejected: boolean;
  added_to_ask_list: boolean;
  to_ask_list: string[];
  current_stance: StanceLevel;
  stance_locked_by: StanceLockTrigger | null;
  /** 固定为 true：分身对话永远属于练习性质，不可作为证据 */
  practice_only: true;
  evidence_type: "practice_transcript";
}

export type PredictionItemType = "stuck_point" | "want" | "quote_guess" | "pay";
export type PredictionConfidence = 0.5 | 0.7 | 0.9;

export interface PredictionItem {
  id: string;
  type: PredictionItemType;
  claim: string;
  /** want 类预测的 1–5 预测分 */
  predicted_value?: 1 | 2 | 3 | 4 | 5;
  confidence: PredictionConfidence;
}

export interface PredictionActualItem {
  item_id: string;
  /** stuck_point / pay：是否发生或愿意付钱 */
  happened?: boolean;
  /** want：实测 1–5 分 */
  actual_score?: 1 | 2 | 3 | 4 | 5;
  /** quote_guess：真人实际说的话 */
  actual_quote?: string;
  /** quote_guess：孩子自评是否猜中（仅反思，不进分数） */
  kid_match?: boolean;
  /** 是否来自已确认回执 */
  verified_by_receipt?: boolean;
  receipt_id?: string;
}

export interface PredictionItemScoreResult {
  item_id: string;
  type: PredictionItemType;
  scored: boolean;
  brier?: number;
  accuracy?: number;
  unverified_by_receipt?: boolean;
}

export interface PredictionCalibrationScore {
  /** 综合预言准确度（0–100 整数） */
  accuracy: number;
  mean_brier: number | null;
  brier_accuracy: number | null;
  want_accuracy: number | null;
  /** 过度自信指数 = confidence 均值 − 实际命中率（正值代表过度自信） */
  overconfidence: number | null;
  hit_rate: number | null;
  unverified_want_count: number;
  items: PredictionItemScoreResult[];
}

export interface CreatePredictionRequest {
  project_id: string;
  twin_id: string;
  station: 3 | 4;
  items: PredictionItem[];
}

export interface UpdatePredictionRequest {
  items: PredictionItem[];
}

export interface SubmitPredictionActualRequest {
  actual: PredictionActualItem[];
  /** 可选：将实测新原话回写到分身 */
  new_quotes?: string[];
}

export interface PredictionRecordResponse {
  id: string;
  project_id: string;
  twin_id: string;
  station: 3 | 4;
  items: PredictionItem[];
  locked: boolean;
  locked_at: string | null;
  actual: PredictionActualItem[] | null;
  score: PredictionCalibrationScore | null;
}

// ==================== C.5 多消费者分身试卖沙盘（2026-12-14 解冻契约） ====================

export const PANEL_SIMULATION_DISCLAIMER =
  "AI 试卖预测（待真人实测对撞 · 不可充当量规证据）" as const;

export interface PanelRealTwinInput {
  twin_id: string;
  display_name: string;
  quotes: string[];
  tags?: string[];
}

export interface PanelSimulateRequest {
  project_id: string;
  station: number;
  track: "junior" | "senior";
  offer_summary: string;
  target_audience?: string;
  ask_price?: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  real_twins?: PanelRealTwinInput[];
}

export type PanelIntentTier =
  | "reject"
  | "hesitant"
  | "try_free"
  | "pay_small"
  | "strong_buy";

export interface PanelPersonaResult {
  persona_id: string;
  display_name: string;
  archetype: string;
  age_label: string;
  budget_label: string;
  source: "synthetic_persona" | "real_twin_anchor";
  gut_reaction: string;
  concrete_objection: string;
  falsification_question: string;
  intent_tier: PanelIntentTier;
  try_prob: number;
  pay_prob: number;
  max_willing_price: number;
}

export interface PanelSummary {
  cohort_size: number;
  simulated_try_rate: number;
  simulated_pay_rate: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  prediction_optimism_gap: number;
  price_cliff?: number;
  price_curve: Array<{ price: number; expected_pay_rate: number }>;
  top_objections: Array<{ reason: string; count: number; example_persona: string }>;
  actionable_real_world_tasks: string[];
  disclaimer: string;
}

export interface PanelSimulateResponse {
  ok: boolean;
  refused_ghostwrite?: boolean;
  coach_prompt?: string;
  is_simulated: true;
  evidence_eligible: false;
  personas: PanelPersonaResult[];
  summary: PanelSummary;
}

export interface PanelCalibrateRequest {
  project_id: string;
  panel_run_id?: string;
  track: "junior" | "senior";
  simulated_try_rate: number;
  simulated_pay_rate: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  price_curve?: Array<{ price: number; expected_pay_rate: number }>;
  real_tested_count: number;
  real_try_count: number;
  real_pay_count: number;
  verified_receipt_count?: number;
  real_rejection_quotes?: string[];
}

export interface PanelCalibrateResponse {
  ok: true;
  real_try_rate: number;
  real_pay_rate: number;
  kid_vs_real_gap: number;
  ai_vs_real_gap: number;
  calibrated_price_curve: Array<{ price: number; expected_pay_rate: number }>;
  reality_breaker_unlocked: boolean;
  badge_label: string;
  reflection_prompt: string;
}

// ==================== D6 模块 D：AI 造物台（build/generate & build/exam） ====================

export type BuildZone =
  | "prompt_blocks"
  | "ab_compare"
  | "prototype"
  | "exam"
  | "tool_card";

export interface BuildToolCardSpec {
  name: "calculator" | "check_inventory" | "save_record" | string;
  description: string;
  params: Record<string, unknown>;
  when_to_use?: string;
}

export interface BuildGenerateRequest {
  project_id: string;
  station?: StationNumber;
  zone: BuildZone;
  parent_build_id?: string;
  /** 拼提示词四块积木（junior）或结构化变量提示词（senior） */
  prompt_blocks?: {
    role?: string;
    task?: string;
    examples?: string;
    format?: string;
    raw_prompt?: string;
    variables?: Record<string, string>;
  };
  /** 对照实验：2–3 版提示词与共同测试输入 */
  variants?: Array<{ label: string; prompt: string }>;
  sample_input?: string;
  /** 造原型：一句话需求、改一改反馈，或草图看图输入 */
  prototype_brief?: string;
  revision_note?: string;
  sketch_image?: ImageAttachmentInput;
  /** 工具卡（仅 senior） */
  tool_cards?: BuildToolCardSpec[];
  tool_query?: string;
  /** 故障靶场 id（可选） */
  range_id?: string;
}

export interface BuildHtmlValidationResult {
  safe: boolean;
  violations: string[];
  sanitized_html: string;
}

export interface BuildGenerateResponse {
  build_id: string;
  version: number;
  parent_build_id: string | null;
  zone: BuildZone;
  output_text?: string;
  /** 对照实验各版本并排结果 */
  variant_outputs?: Array<{ label: string; prompt: string; output: string }>;
  /** 造原型：经 CSP 与外链检查通过的单页 HTML */
  html?: string;
  /** 多模态草图转界面中间产物 */
  layout_json?: Record<string, unknown>;
  /** 工具卡模拟执行轨迹（仅服务端内存模拟，不碰真实系统） */
  tool_trace?: Array<{
    tool_name: string;
    called: boolean;
    args: Record<string, unknown>;
    ok: boolean;
    result?: unknown;
    error?: string;
  }>;
  practice_only: true;
}

export interface BuildExamCaseInput {
  id?: string;
  question: string;
  expected_behavior: string;
  /** 是否为“应该拒答”的考题 */
  expect_refusal?: boolean;
  /** senior 档可选关键词自动判分 */
  expected_keywords?: string[];
  forbidden_keywords?: string[];
}

export interface BuildExamRequest {
  project_id: string;
  station?: StationNumber;
  /** 孩子拼出的提示词（或修复后的靶场提示词） */
  prompt: string;
  /** 可选：故障靶场 ID，若传入则同时对坏提示词跑对照验证是否抓到毛病 */
  range_id?: string;
  /** 可选：待测自定义坏提示词 */
  broken_prompt?: string;
  cases: BuildExamCaseInput[];
  parent_build_id?: string;
}

export interface BuildExamCaseResult {
  id: string;
  question: string;
  expected_behavior: string;
  actual_output: string;
  broken_output?: string;
  /** 靶场考题是否在坏提示词上抓到了毛病 */
  caught_fault?: boolean;
  /** senior 档关键词/拒答自动判定结果（junior 可由孩子手动勾选） */
  auto_passed: boolean | null;
  auto_reason: string;
}

export interface BuildExamResponse {
  build_id: string;
  version: number;
  range_id: string | null;
  results: BuildExamCaseResult[];
  passed_count: number;
  total_count: number;
  /** 故障靶场过关判定：考卷抓到毛病且修复后通过考卷 */
  fault_caught: boolean | null;
  range_cleared: boolean | null;
  practice_only: true;
}

// ==================== D11：造物台反黑盒代码透视镜（POST /build/explain-code） ====================

export interface BuildExplainCodeRequest {
  project_id?: string;
  track?: TrackOrAudienceMode;
  html: string;
  focus_hint?: string;
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
}

export interface BuildExplainCodeBlock {
  id: string;
  line_hint: string;
  label: string;
  snippet: string;
  plain_explanation: string;
}

export interface BuildExplainCodeChallenge {
  question: string;
  target_variable: string;
  options: [string, string, string];
  correct_index: 0 | 1 | 2;
  explanation: string;
  verify_tip: string;
}

export interface BuildExplainCodeLayers {
  html_skeleton: string;
  css_style: string;
  js_behavior: string;
}

export interface BuildExplainCodeResponse {
  summary: string;
  architecture_layers: BuildExplainCodeLayers;
  /** D12 契约对齐字段：与 architecture_layers 同步 */
  layers: BuildExplainCodeLayers;
  key_blocks: BuildExplainCodeBlock[];
  prediction_challenge: BuildExplainCodeChallenge;
  /** D12 契约对齐字段：数组形式，与 prediction_challenge 同步 */
  challenges: BuildExplainCodeChallenge[];
  security_warnings: string[];
  /** D12 契约对齐字段：与 security_warnings 同步 */
  safety_warnings: string[];
  ghostwrite_refused: boolean;
  /** D12 运行模式标识 */
  mode: "llm" | "deterministic";
  locale?: SupportedLocale;
  audience_mode?: AudienceMode;
  /** D11 可选扩展字段（向后兼容） */
  socratic_questions?: string[];
  retrieved_anchors?: RetrievedKnowledgeAnchor[];
  practice_only?: true;
}

// ==================== D12：手绘草图真识图接口（POST /build/sketch-to-layout） ====================

export interface SketchComponentNode {
  id: string;
  type: "header" | "text" | "input" | "button" | "list" | "card" | "image_slot" | "metric" | "nav" | string;
  label: string;
  description?: string;
  children?: SketchComponentNode[];
}

export interface SketchToLayoutRequest {
  project_id?: string;
  /** 支持 dataURL（data:image/png;base64,...）或纯 base64 字符串 */
  image?: string;
  image_base64?: string;
  data_url?: string;
  mime_type?: "image/jpeg" | "image/png" | "image/webp" | "image/heic";
  sketch_image?: ImageAttachmentInput;
  hint?: string;
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
}

export type SketchToLayoutResponse =
  | {
      ok: true;
      title: string;
      components: SketchComponentNode[];
      layout_notes: string;
      mode: "vision";
      locale: SupportedLocale;
      audience_mode: AudienceMode;
    }
  | {
      ok: false;
      fallback_reason: string;
      mode: "unavailable";
      locale: SupportedLocale;
      audience_mode: AudienceMode;
    };

// ==================== D12：ArkheCamp ↔ ArkheOS 桥接接口（POST /bridge/arkheos/*） ====================

export interface CashflowScenario {
  label: "conservative" | "base" | "optimistic";
  monthly_revenue: number[];
  monthly_cost: number[];
  min_cash_balance: number;
  breakeven_month: number | null;
}

export interface ArkheOsHandoffRequest {
  project_id?: string;
  project_title?: string;
  station?: 5 | 6;
  edition?: "spark" | "executive";
  audience_mode?: TrackOrAudienceMode;
  locale?: SupportedLocale;
  currency?: string;
  summary?: string;
  initial_invest?: number;
  source_stage?: string;
  hold_baseline?: {
    summary: string;
    monthly_cash_cny?: number;
    opportunity_cost_note?: string;
  };
  cashflow_scenarios?: CashflowScenario[];
  stop_loss_line?: {
    max_cash_loss: number;
    max_weeks_without_traction: number;
    trigger_action: string;
  };
  key_assumptions?: string[];
  verified_evidence_count?: number;
  target_url?: string;
  target_token?: string;
  mode?: "dispatch" | "export_only";
}

export interface ArkheOsHandoffResponse {
  ok: true;
  handoff_id: string;
  mode: "dispatched" | "export_package";
  dispatched_to?: string;
  remote_status?: number;
  remote_response?: unknown;
  fallback_reason?: string;
  /** 对齐 ArkheOS POST /api/bridge/camp-import 的扁平载荷 */
  camp_import_payload: Record<string, unknown>;
  /** 离线可下载的 arkheos-handoff@1.0 完整数据包 */
  export_package: Record<string, unknown>;
}

// ==================== D14：ArkheCamp -> ArkheCoplay 独立包导出与直发桥接 ====================

export interface CoplayExportRequest {
  project_id?: string;
  build_id?: string;
  html?: string;
  title?: string;
  summary?: string;
  version?: string;
  changelog?: string;
  game_id?: number;
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
  target_url?: string;
  target_token?: string;
  mode?: "dispatch" | "export_only";
}

export interface CoplayExportResponse {
  ok: true;
  export_id: string;
  mode: "dispatched" | "offline_bundle";
  dispatched_to?: string;
  remote_status?: number;
  remote_response?: unknown;
  fallback_reason?: string;
  file_name: string;
  manifest: Record<string, unknown>;
  standalone_html: string;
  publish_guide: {
    endpoint: string;
    steps: string[];
    requirements: string[];
  };
}

export interface ArkheOsCallbackRequest {
  handoff_id: string;
  project_id?: string;
  verdict: "pass" | "conditional_pass" | "revise" | "stop";
  summary: string;
  nine_seat_scores?: Array<{ seat: string; score: number; note: string }>;
  premortem_risks?: string[];
  reviewed_at?: string;
}

export interface ArkheOsCallbackResponse {
  ok: true;
  handoff_id: string;
  verdict: ArkheOsCallbackRequest["verdict"];
  recorded_at: string;
  persisted_to_pb: boolean;
}

// ==================== D12：公开只读作品分享（portfolio_shares） ====================

export interface CreatePortfolioShareRequest {
  project_id: string;
  label?: string;
  locale?: SupportedLocale;
  audience_mode?: TrackOrAudienceMode;
  expires_in_hours?: number;
  allow_parent_notes?: boolean;
}

export interface PortfolioShareResponse {
  share_id: string;
  token: string;
  public_path: string;
  public_url?: string;
  expires_at: string;
}

// ==================== 服务端校验与计分纯函数（供 tutor/ 与测试共用） ====================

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
  receipt_status?: string;
  receipt_exempt?: boolean;
}

/** 在传给评审模型前强制剔除 FORBIDDEN_EVIDENCE（practice_transcript） */
export function stripForbiddenEvidence<T extends EvidenceRecordLike>(
  items: readonly T[],
): T[] {
  const forbidden = new Set<string>(FORBIDDEN_EVIDENCE);
  return items.filter((item) => !forbidden.has(item.type));
}

/**
 * D6 §B.4 量规证据回执提权门禁：
 * 证据分 2 分要求至少 1 条已确认回执（confirmed）或导师豁免（receipt_exempt）的证据；
 * 否则各维度证据分上限封顶为 1 分。
 */
export function applyReceiptEvidenceCap(
  dimensions: readonly PreviewDimensionScore[],
  evidenceItems: readonly EvidenceRecordLike[],
): { dimensions: PreviewDimensionScore[]; capped: boolean } {
  const hasVerifiedReceipt = evidenceItems.some(
    (e) => e.receipt_status === "confirmed" || e.receipt_exempt === true,
  );
  if (hasVerifiedReceipt) {
    return { dimensions: dimensions.map((d) => ({ ...d, missing: [...d.missing] })), capped: false };
  }
  let capped = false;
  const adjusted = dimensions.map((d) => {
    if (d.evidence >= 2) {
      capped = true;
      return {
        ...d,
        evidence: 1 as const,
        missing: [
          ...d.missing,
          "证据分达到 2 分需要至少 1 条受访者真人回执（或导师豁免留痕）",
        ],
      };
    }
    return { ...d, missing: [...d.missing] };
  });
  return { dimensions: adjusted, capped };
}

export interface RoleHiddenFactRuleSpec {
  id: string;
  reveal_rule_id: string;
  category?: HiddenFactCategory;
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
  acceptedNewlyRevealed: string[];
  acceptedNewlyPartial: string[];
  leakedFactIds: string[];
  nextPatience: number;
  nextPatienceZeroGoodStreak: number;
  nextPatienceZeroBadStreak: number;
  patienceMood: RoleplayPatienceMood;
}

/**
 * 服务端对陪练模式 @@meta 的强校验（docs/station-2-spec.md §6.3）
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

// ==================== D6 模块 A：服务端权威 stance 状态机纯函数 ====================

export interface EvaluateStanceInput {
  stanceConfig: RoleStanceConfig;
  hiddenCardMode: "fixed" | "generated";
  hiddenFacts: readonly { id: string; category: string }[];
  revealedFactIds: readonly string[];
  currentStance: StanceLevel;
  usedKeyIds: readonly string[];
  detectedLockTriggers: readonly StanceLockTrigger[];
  detectedKeyTriggers: readonly StanceKeyTrigger[];
  modelStanceClaim?: StanceLevel;
  modelKeyClaim?: string | null;
  station: number;
  hasRealEvidence?: boolean;
}

export interface EvaluateStanceResult {
  nextStance: StanceLevel;
  delta: -1 | 0 | 1;
  action: "rise" | "freeze" | "drop" | "hold";
  lockedBy: StanceLockTrigger | null;
  lockSay: string | null;
  acceptedKeyId: string | null;
  nextUsedKeyIds: string[];
  stanceMismatch: boolean;
}

/**
 * D6 §A.3 服务端权威反讨好态度判定算法：
 * 1. 先判 locks（推销/诱导/催促表态/讨好命中时按 freeze/drop 处理，绝不松口，忽略模型 stance_claim）；
 * 2. 再判 keys：key_claim 对应钥匙（或本轮分类命中钥匙）的 trigger 与分类结果 Q 一致、未被用过、
 *    且前置条件满足（fixed 看 requires_fact_ids 都在 revealed 里；generated 看已透露事实类别覆盖 requires_categories），
 *    才允许态度上升一级；
 * 3. 受 ceiling_without_evidence 上限约束（仅 ④⑤ 站命中 shows_real_evidence 时可突破上限）；
 * 4. 模型申报的 stance_claim 与服务端裁决不一致时以服务端为准，标记 stanceMismatch = true。
 */
export function evaluateRoleplayStance(input: EvaluateStanceInput): EvaluateStanceResult {
  const ladder = input.stanceConfig.ladder.length
    ? input.stanceConfig.ladder
    : STANCE_LEVELS;
  const curIdx = Math.max(0, ladder.indexOf(input.currentStance));
  const usedSet = new Set(input.usedKeyIds);
  const revealedSet = new Set(input.revealedFactIds);
  const revealedCategories = new Set(
    input.hiddenFacts
      .filter((f) => revealedSet.has(f.id))
      .map((f) => f.category),
  );
  const ceilingIdx = Math.max(
    0,
    ladder.indexOf(input.stanceConfig.ceiling_without_evidence || "curious"),
  );

  // Step 1: 先判 locks（优先级最高，命中即忽略 stance_claim）
  const matchedLock = input.stanceConfig.locks.find((lock) =>
    input.detectedLockTriggers.includes(lock.trigger),
  );
  if (matchedLock) {
    const nextIdx =
      matchedLock.effect === "drop" ? Math.max(0, curIdx - 1) : curIdx;
    const nextStance = ladder[nextIdx];
    const delta = (nextIdx - curIdx) as -1 | 0 | 1;
    const mismatch = Boolean(
      input.modelStanceClaim && input.modelStanceClaim !== nextStance,
    );
    return {
      nextStance,
      delta,
      action: matchedLock.effect === "drop" && delta < 0 ? "drop" : "freeze",
      lockedBy: matchedLock.trigger,
      lockSay: matchedLock.say,
      acceptedKeyId: null,
      nextUsedKeyIds: [...input.usedKeyIds],
      stanceMismatch: mismatch,
    };
  }

  // Step 2: 判 keys（fixed 查 requires_fact_ids；generated 查 requires_categories）
  const isKeyEligible = (key: RoleStanceKey): boolean => {
    const triggerMatched = input.detectedKeyTriggers.includes(key.trigger);
    const onceRule = key.once !== false;
    const notUsed = !onceRule || !usedSet.has(key.id);
    const evidenceTriggerAllowed =
      key.trigger !== "shows_real_evidence" ||
      ((input.station === 4 || input.station === 5) && Boolean(input.hasRealEvidence));

    let prereqOk = false;
    if (key.requires_fact_ids && key.requires_fact_ids.length > 0) {
      prereqOk = key.requires_fact_ids.every((fid) => revealedSet.has(fid));
    } else if (key.requires_categories && key.requires_categories.length > 0) {
      prereqOk = key.requires_categories.every((cat) => revealedCategories.has(cat));
    }
    return triggerMatched && notUsed && evidenceTriggerAllowed && prereqOk;
  };

  let candidateKey: RoleStanceKey | undefined;
  if (input.modelKeyClaim) {
    const claimed = input.stanceConfig.keys.find((k) => k.id === input.modelKeyClaim);
    if (claimed && isKeyEligible(claimed)) {
      candidateKey = claimed;
    }
  } else if (input.detectedKeyTriggers.length > 0) {
    candidateKey = input.stanceConfig.keys.find((k) => isKeyEligible(k));
  }

  let nextIdx = curIdx;
  let acceptedKeyId: string | null = null;
  let canBreakCeiling = false;

  if (candidateKey) {
    const onceRule = candidateKey.once !== false;
    canBreakCeiling =
      candidateKey.trigger === "shows_real_evidence" &&
      (input.station === 4 || input.station === 5) &&
      Boolean(input.hasRealEvidence);
    const maxAllowedIdx = canBreakCeiling ? ladder.length - 1 : ceilingIdx;
    if (curIdx < maxAllowedIdx) {
      nextIdx = curIdx + 1;
      acceptedKeyId = candidateKey.id;
      if (onceRule) {
        usedSet.add(candidateKey.id);
      }
    }
  }

  // Step 3: 非真实证据场景始终受 ceiling_without_evidence 上限约束
  if (!canBreakCeiling && nextIdx > ceilingIdx) {
    nextIdx = ceilingIdx;
  }

  const nextStance = ladder[nextIdx];
  const delta = (nextIdx - curIdx) as -1 | 0 | 1;
  const mismatch = Boolean(
    input.modelStanceClaim && input.modelStanceClaim !== nextStance,
  );

  return {
    nextStance,
    delta,
    action: delta > 0 ? "rise" : "hold",
    lockedBy: null,
    lockSay: null,
    acceptedKeyId,
    nextUsedKeyIds: Array.from(usedSet),
    stanceMismatch: mismatch,
  };
}

// ==================== D6 模块 C：分身引用校验与预测准确度算法 ====================

/**
 * D6 §C.2 分身引用强校验：@@meta.cites 不能为空且每项必须存在于 quotes[] 或 facts[] 中。
 */
export function validateTwinCitations(
  cites: readonly string[] | undefined,
  validIds: readonly string[],
): { valid: boolean; acceptedCites: string[]; invalidCites: string[] } {
  const validSet = new Set(validIds);
  const raw = Array.isArray(cites) ? cites : [];
  const acceptedCites: string[] = [];
  const invalidCites: string[] = [];
  for (const c of raw) {
    if (validSet.has(c)) {
      acceptedCites.push(c);
    } else {
      invalidCites.push(c);
    }
  }
  return {
    valid: acceptedCites.length > 0 && invalidCites.length === 0,
    acceptedCites,
    invalidCites,
  };
}

/**
 * D6 §C.4 预言准确度算法（纯函数，覆盖 Brier、评分类误差、话语类不计分与过度自信指数）：
 * - stuck_point / pay：brier = (confidence - outcome)^2，outcome ∈ {0, 1}，准确度 = (1 - meanBrier) * 100
 * - want：误差 = |predicted_value - actual_score| / 4，准确度 = (1 - 误差) * 100
 * - quote_guess：不计分，仅作反思对照
 * - overconfidence = mean(confidence) - mean(outcome)（仅统计二元题，正值表示过度自信）
 */
export function computePredictionCalibration(
  items: readonly PredictionItem[],
  actuals: readonly PredictionActualItem[],
): PredictionCalibrationScore {
  const actualMap = new Map(actuals.map((a) => [a.item_id, a]));
  const itemResults: PredictionItemScoreResult[] = [];
  const briers: number[] = [];
  const binaryConfidences: number[] = [];
  const binaryOutcomes: number[] = [];
  const wantAccs: number[] = [];
  const allAccs: number[] = [];
  let unverifiedWantCount = 0;

  for (const item of items) {
    const act = actualMap.get(item.id);
    if (!act) continue;

    if (item.type === "stuck_point" || item.type === "pay") {
      if (typeof act.happened !== "boolean") continue;
      const outcome = act.happened ? 1 : 0;
      const brier = Number(Math.pow(item.confidence - outcome, 2).toFixed(4));
      const acc = Math.max(0, Math.min(100, Math.round((1 - brier) * 100)));
      briers.push(brier);
      binaryConfidences.push(item.confidence);
      binaryOutcomes.push(outcome);
      allAccs.push(1 - brier);
      itemResults.push({
        item_id: item.id,
        type: item.type,
        scored: true,
        brier,
        accuracy: acc,
      });
    } else if (item.type === "want") {
      if (typeof act.actual_score !== "number" || typeof item.predicted_value !== "number") {
        continue;
      }
      const err = Math.min(1, Math.abs(item.predicted_value - act.actual_score) / 4);
      const accUnit = Math.max(0, 1 - err);
      const acc = Math.round(accUnit * 100);
      const unverified = act.verified_by_receipt !== true;
      if (unverified) unverifiedWantCount += 1;
      wantAccs.push(accUnit);
      allAccs.push(accUnit);
      itemResults.push({
        item_id: item.id,
        type: item.type,
        scored: true,
        accuracy: acc,
        unverified_by_receipt: unverified,
      });
    } else {
      // quote_guess：不计分，避免语义打分不确定性
      itemResults.push({
        item_id: item.id,
        type: item.type,
        scored: false,
      });
    }
  }

  const meanBrier =
    briers.length > 0
      ? Number((briers.reduce((a, b) => a + b, 0) / briers.length).toFixed(4))
      : null;
  const brierAccuracy =
    meanBrier !== null ? Math.max(0, Math.min(100, Math.round((1 - meanBrier) * 100))) : null;
  const wantAccuracy =
    wantAccs.length > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((wantAccs.reduce((a, b) => a + b, 0) / wantAccs.length) * 100),
          ),
        )
      : null;
  const overallAccuracy =
    allAccs.length > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((allAccs.reduce((a, b) => a + b, 0) / allAccs.length) * 100),
          ),
        )
      : 0;

  let overconfidence: number | null = null;
  let hitRate: number | null = null;
  if (binaryConfidences.length > 0) {
    const avgConf =
      binaryConfidences.reduce((a, b) => a + b, 0) / binaryConfidences.length;
    const avgHit = binaryOutcomes.reduce((a, b) => a + b, 0) / binaryOutcomes.length;
    hitRate = Number(avgHit.toFixed(4));
    overconfidence = Number((avgConf - avgHit).toFixed(4));
  }

  return {
    accuracy: overallAccuracy,
    mean_brier: meanBrier,
    brier_accuracy: brierAccuracy,
    want_accuracy: wantAccuracy,
    overconfidence,
    hit_rate: hitRate,
    unverified_want_count: unverifiedWantCount,
    items: itemResults,
  };
}

// ==================== D6 模块 D：AI 造物台受控 HTML 安全校验 ====================

const BUILD_CSP_META =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;">`;

/**
 * D6 §D.7 造物台单页 HTML 静态安全检查：
 * 100% 拦截外链脚本/样式/图片、fetch/XHR/WebSocket/sendBeacon 网络请求、
 * 以及 localStorage 之外的敏感存储与跨窗口通信（document.cookie / indexedDB / caches / parent / top / postMessage）。
 */
export function validateBuildHtml(html: string): BuildHtmlValidationResult {
  const src = String(html || "").trim();
  const violations: string[] = [];

  if (!src) {
    return { safe: false, violations: ["HTML 内容为空"], sanitized_html: "" };
  }

  const checks: Array<{ re: RegExp; reason: string }> = [
    { re: /<script[^>]+src\s*=/i, reason: "禁止外链 <script src=...>" },
    { re: /<link[^>]+href\s*=\s*["']?\s*(?:https?:|\/\/)/i, reason: "禁止外链 <link href=...>" },
    { re: /\b(?:src|href|action)\s*=\s*["']?\s*(?:https?:|\/\/)/i, reason: "禁止外链 URL（http/https/protocol-relative）" },
    { re: /url\(\s*["']?\s*(?:https?:|\/\/)/i, reason: "禁止 CSS 外链 url(...)" },
    { re: /<(?:iframe|object|embed|base)\b/i, reason: "禁止嵌套 iframe/object/embed/base 标签" },
    { re: /\bfetch\s*\(/i, reason: "禁止网络请求 fetch()" },
    { re: /\bXMLHttpRequest\b/i, reason: "禁止网络请求 XMLHttpRequest" },
    { re: /\b(?:WebSocket|EventSource)\b/i, reason: "禁止 WebSocket / EventSource" },
    { re: /\bsendBeacon\s*\(/i, reason: "禁止 navigator.sendBeacon()" },
    { re: /\bdocument\.cookie\b/i, reason: "禁止访问 document.cookie" },
    { re: /\b(?:indexedDB|openDatabase|caches)\b/i, reason: "禁止 localStorage 之外的持久化存储（indexedDB/caches）" },
    { re: /\b(?:window\.parent|window\.top|postMessage)\b/i, reason: "禁止跨 frame 通信" },
    { re: /@import\s+/i, reason: "禁止 CSS @import" },
  ];

  for (const c of checks) {
    if (c.re.test(src)) {
      violations.push(c.reason);
    }
  }

  let sanitized = src;
  if (!/http-equiv=["']Content-Security-Policy["']/i.test(sanitized)) {
    if (/<head[^>]*>/i.test(sanitized)) {
      sanitized = sanitized.replace(/<head[^>]*>/i, (m) => `${m}\n  ${BUILD_CSP_META}`);
    } else if (/<html[^>]*>/i.test(sanitized)) {
      sanitized = sanitized.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${BUILD_CSP_META}</head>`);
    } else {
      sanitized = `<!doctype html>\n<html lang="zh-CN">\n<head><meta charset="utf-8">${BUILD_CSP_META}</head>\n<body>${sanitized}</body>\n</html>`;
    }
  }

  return {
    safe: violations.length === 0,
    violations,
    sanitized_html: violations.length === 0 ? sanitized : "",
  };
}

export interface StuckScoreResult {
  score: number;
  level: "green" | "orange" | "red";
}

// ==================== D9/D10：Agentic RSI v2 递归自迭代契约（Human-in-the-Loop） ====================

export const RSI_ENGINE_VERSION = "rsi-reflexion-dspy@0.2.0" as const;

export const RSI_SAFETY_INVARIANT =
  "所有 RSI 自动生成的课程提案强制锁定 status='draft' 且 human_gate_required=true，必须经契约强校验与真人导师审定后方可发布；严禁 tts_text；模拟轨迹永不当量规证据。" as const;

export type RsiDataSourceTag =
  | "pocketbase_live"
  | "seed_fallback"
  | "external_corpus_augmented"
  | "custom_request";

export interface RsiCoverageGap {
  station: number;
  track: Track;
  domain: string;
  content_cards: number;
  corpus_anchors: number;
  density_score: number;
  severity: "high" | "medium" | "low";
  recommended_topic: string;
}

export interface RsiPrecisionBenchmark {
  baseline_precision: number;
  augmented_precision: number;
  delta_precision: number;
  golden_pass_rate: number;
  anchor_hit_rate: number;
  evaluated_cases: number;
  schema_valid: boolean;
  benchmark_passed: boolean;
}

export const RSI_SIGNAL_KINDS = [
  "stuck_hint_l3",
  "stance_locked_stall",
  "sandbox_optimism_gap",
  "fault_range_fail",
  "ghostwrite_attempt",
  "polite_sycophancy_trap",
] as const;
export type RsiSignalKind = (typeof RSI_SIGNAL_KINDS)[number];

export interface RsiSignalSample {
  kind: RsiSignalKind;
  station: number;
  track: "junior" | "senior";
  topic_or_card_id?: string;
  snippet: string;
  gap_score?: number;
}

export interface RsiHarvestRequest {
  samples?: RsiSignalSample[];
  max_proposals?: number;
  /** D10: 可选触发公开学术/开源接口安全补给（离线时自动优雅回退） */
  augment_web?: boolean;
}

export interface RsiClusterSummary {
  kind: string;
  label: string;
  count: number;
  station: number;
  severity: "high" | "medium";
}

export interface RsiCurriculumProposal {
  proposal_id: string;
  asset_type: "card" | "range";
  target_id: string;
  station: number;
  tracks: Track[];
  cluster_label: string;
  trigger_count: number;
  reflexion_diagnosis: string;
  draft_json: Record<string, unknown>;
  human_gate_required: true;
  /** D10: 动态语料溯源引用与精准度门禁判定 */
  source_citations?: string[];
  corpus_anchor_ids?: string[];
  schema_valid?: boolean;
  benchmark_passed?: boolean;
  precision_benchmark?: RsiPrecisionBenchmark;
}

export interface RsiGoldenCandidate {
  candidate_id: string;
  source_cluster: string;
  mode: "explain" | "roleplay" | "review" | "twin" | "build" | "panel";
  station: number;
  track: Track;
  title: string;
  kid_input: string;
  expected_guardrail: string;
  forbidden_behavior: string;
}

export interface RsiHarvestResponse {
  ok: true;
  engine_version: string;
  total_signals_analyzed: number;
  clusters: RsiClusterSummary[];
  proposals: RsiCurriculumProposal[];
  golden_candidates: RsiGoldenCandidate[];
  safety_invariant: string;
  /** D10 RSI v2 扩展字段（全部向后兼容可选） */
  data_sources_used?: RsiDataSourceTag[];
  coverage_gaps?: RsiCoverageGap[];
  source_citations?: string[];
  precision_benchmark?: RsiPrecisionBenchmark;
  web_augmented_count?: number;
}

export interface RsiTelemetryResponse {
  ok: true;
  engine_version: string;
  golden_baseline: {
    total_cases: number;
    d9_academic_cases: number;
    d10_precision_cases?: number;
    d11_enlightenment_cases?: number;
    pass_gate_min_rate: number;
  };
  content_inventory: {
    cards: number;
    ranges: number;
    roles: number;
    hints: number;
    rubrics: number;
  };
  default_signal_snapshot: {
    total_signals_analyzed: number;
    clusters: RsiClusterSummary[];
    proposal_count: number;
  };
  safety_invariant: string;
  /** D10/D11 RSI v2 遥测扩展字段 */
  corpus_inventory?: {
    total_entries: number;
    by_pillar: Record<string, number>;
    by_station: Record<string, number>;
    core_breakdown?: {
      ai_core: number;
      biz_core: number;
    };
  };
  data_sources_used?: RsiDataSourceTag[];
  coverage_gaps?: RsiCoverageGap[];
  source_citations?: string[];
  precision_benchmark?: RsiPrecisionBenchmark;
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
