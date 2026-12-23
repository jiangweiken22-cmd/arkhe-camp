import crypto from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import {
  normalizeAudienceMode,
  normalizeLocale,
  validateBuildHtml,
  type AudienceMode,
  type ClassroomSessionRecord,
  type ClassroomVoiceMode,
  type ClassroomVoiceRequest,
  type ClassroomVoiceResponse,
  type PillarType,
  type SupportedLocale,
} from "../../contracts/tutor-api.js";
import { loadConfig, type RuntimeConfig } from "./config.js";
import { TutorHttpError } from "./engine.js";
import { buildOpenAiEndpoint, type LlmGateway } from "./llm.js";
import { escapePbFilter, type PbUser, type PocketBaseClient } from "./pb.js";

// ==================== Types & Classroom Cast ====================

export type ClassroomAgentId = "teacher_phd" | "peer_empiricist" | "peer_skeptic";

export type ClassroomSourceType =
  | "custom_topic"
  | "lesson"
  | "conundrum"
  | "case"
  | "paper"
  | "debate"
  | "simulation";

export type ClassroomInterjectAction =
  | "raise_hand"
  | "challenge"
  | "commit_stance"
  | "steelman_flip"
  | "revote";

export type SandboxExperimentKind =
  | "dilemma_payoff_matrix"
  | "pricing_margin_simulator"
  | "token_probability_playground"
  | "rl_advantage_playground"
  | "auction_strategy_lab";

export interface ClassroomAgentVoiceProfile {
  openai_voice: string;
  rate: number;
  pitch: number;
  voice_hint_zh: string;
  voice_hint_en: string;
}

export interface ClassroomAgentPersona {
  id: ClassroomAgentId;
  name_en: string;
  name_zh: string;
  title_en: string;
  title_zh: string;
  role_summary_en: string;
  role_summary_zh: string;
  avatar: string;
  accent_color: string;
  voice_profile: ClassroomAgentVoiceProfile;
}

export const CLASSROOM_AGENTS: Readonly<Record<ClassroomAgentId, ClassroomAgentPersona>> = {
  teacher_phd: {
    id: "teacher_phd",
    name_en: "Dr. Lin",
    name_zh: "林博士",
    title_en: "Lead Mentor",
    title_zh: "首席博士导师",
    role_summary_en:
      "First-principles guide who controls whiteboard spotlight coordinates, synthesizes frameworks, and enforces evidence discipline without ghostwriting.",
    role_summary_zh:
      "第一性原理引导者，掌控白板聚光灯聚焦区域，归纳决策框架并守住证据纪律，绝不代写结论。",
    avatar: "🎓",
    accent_color: "#1d4ed8",
    voice_profile: {
      openai_voice: "onyx",
      rate: 0.96,
      pitch: 0.92,
      voice_hint_zh: "沉稳导师声线",
      voice_hint_en: "Calm Lead Mentor Voice",
    },
  },
  peer_empiricist: {
    id: "peer_empiricist",
    name_en: "Maya",
    name_zh: "晓明",
    title_en: "Empirical Builder Peer",
    title_zh: "实证构建者同伴",
    role_summary_en:
      "Grounded builder who asks for real user numbers, unit margins, or a working test and shares concrete counter-metrics.",
    role_summary_zh:
      "脚踏实地的实证构建者，坚持追问真实用户数字、单位毛利或可运行的实验，并给出具体反证指标。",
    avatar: "📊",
    accent_color: "#047857",
    voice_profile: {
      openai_voice: "nova",
      rate: 1.03,
      pitch: 1.08,
      voice_hint_zh: "明快实证同伴声线",
      voice_hint_en: "Crisp Empirical Builder Voice",
    },
  },
  peer_skeptic: {
    id: "peer_skeptic",
    name_en: "Devon",
    name_zh: "锐思",
    title_en: "Devil's-Advocate Challenger",
    title_zh: "魔鬼代言人挑战者",
    role_summary_en:
      "Sharp contrarian who exposes second-order risks, platform dependence, and logical fallacies from the Van Cleave yellow-card deck, requiring Steelman restatements.",
    role_summary_zh:
      "犀利反方挑战者，专门拆穿二阶风险、平台依赖与逻辑谬误黄牌，并要求先完成 30 秒钢人化复述。",
    avatar: "⚡",
    accent_color: "#b45309",
    voice_profile: {
      openai_voice: "echo",
      rate: 1.08,
      pitch: 0.98,
      voice_hint_zh: "犀利反方挑战声线",
      voice_hint_en: "Sharp Contrarian Challenger Voice",
    },
  },
} as const;

export const CLASSROOM_AGENT_LIST: readonly ClassroomAgentPersona[] = [
  CLASSROOM_AGENTS.teacher_phd,
  CLASSROOM_AGENTS.peer_empiricist,
  CLASSROOM_AGENTS.peer_skeptic,
];

// ==================== Deck Scene Contracts ====================

export interface SlideVisualBlock {
  id: string;
  heading: string;
  heading_zh: string;
  heading_en: string;
  body: string;
  body_zh: string;
  body_en: string;
  formula_or_metric?: string;
  tag?: string;
  spotlight_box: { x: number; y: number; w: number; h: number };
}

export interface SpotlightStep {
  target_block_id: string;
  speaker: ClassroomAgentId;
  line_zh: string;
  line_en: string;
  line: string;
}

export interface SlideBoardScene {
  index: 0;
  id: "scene_1_slide_board";
  type: "slide_board";
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  blocks: SlideVisualBlock[];
  spotlight_sequence: SpotlightStep[];
}

export interface ClassroomDialogueTurn {
  turn_id: string;
  speaker: ClassroomAgentId;
  speaker_name_zh: string;
  speaker_name_en: string;
  intent: string;
  text_zh: string;
  text_en: string;
  text: string;
  referenced_fallacy_ids?: string[];
  highlight_block_id?: string;
}

export interface MultiAgentDialogueScene {
  index: 1;
  id: "scene_2_multi_agent_dialogue";
  type: "multi_agent_dialogue";
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  core_tension_zh: string;
  core_tension_en: string;
  turns: ClassroomDialogueTurn[];
}

export interface StanceOption {
  option_id: string;
  label_zh: string;
  label_en: string;
  label: string;
  rationale_zh: string;
  rationale_en: string;
  second_order_risk_zh: string;
  second_order_risk_en: string;
}

export interface ConceptQuizQuestion {
  id: string;
  prompt_zh: string;
  prompt_en: string;
  prompt: string;
  options: Array<{ id: string; text_zh: string; text_en: string; text: string }>;
  correct_option_id: string;
  explanation_zh: string;
  explanation_en: string;
  explanation: string;
}

export interface StanceOrQuizScene {
  index: 2;
  id: "scene_3_stance_or_quiz";
  type: "stance_or_quiz";
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  mode: "stance_vote" | "concept_quiz";
  prompt_zh: string;
  prompt_en: string;
  prompt: string;
  options?: StanceOption[];
  questions?: ConceptQuizQuestion[];
}

export interface SandboxExperimentScene {
  index: 3;
  id: "scene_4_sandbox_experiment";
  type: "sandbox_experiment";
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  experiment_kind: SandboxExperimentKind;
  instructions_zh: string;
  instructions_en: string;
  instructions: string;
  html: string;
  csp_validated: true;
  practice_only: true;
}

export interface InteractiveArenaScene {
  index: 4;
  id: "scene_5_interactive_arena";
  type: "interactive_arena";
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  available_actions: ClassroomInterjectAction[];
  steelman_prompt_zh: string;
  steelman_prompt_en: string;
  steelman_prompt: string;
  red_team_prompt_zh: string;
  red_team_prompt_en: string;
  red_team_prompt: string;
  prompt_cues: Array<{ action: ClassroomInterjectAction; label_zh: string; label_en: string; label: string }>;
  fallacy_watch_ids: string[];
  fallacy_detector_enabled: true;
}

export interface SynthesisColumn {
  key: "diagnosis" | "options" | "quantitative_evidence" | "fatal_risks";
  title_zh: string;
  title_en: string;
  title: string;
  items_zh: string[];
  items_en: string[];
  items: string[];
}

export interface StanceHistoryEvent {
  type: "initial_commit" | "revote";
  option_id: string;
  reason: string;
  scene_index: number;
  at: string;
}

export interface StanceTrackerState {
  initial_stance: string | null;
  initial_reason: string | null;
  final_stance: string | null;
  final_reason: string | null;
  mind_changed_on_evidence: boolean;
  bayesian_badge_awarded: boolean;
  history: StanceHistoryEvent[];
}

export interface ClassroomBoardNote {
  id: string;
  author: ClassroomAgentId | "learner";
  scene_index: number;
  text: string;
  created_at: string;
}

export interface SynthesisBoardScene {
  index: 5;
  id: "scene_6_synthesis_board";
  type: "synthesis_board";
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  columns: [SynthesisColumn, SynthesisColumn, SynthesisColumn, SynthesisColumn];
  revote_prompt_zh: string;
  revote_prompt_en: string;
  revote_prompt: string;
  stance_tracker: StanceTrackerState;
  board_notes: ClassroomBoardNote[];
}

export type ClassroomScene =
  | SlideBoardScene
  | MultiAgentDialogueScene
  | StanceOrQuizScene
  | SandboxExperimentScene
  | InteractiveArenaScene
  | SynthesisBoardScene;

export interface ClassroomDeck {
  deck_id: string;
  topic: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  source_type: ClassroomSourceType;
  source_id: string | null;
  pillar_type: PillarType;
  locale: SupportedLocale;
  track_id: AudienceMode;
  generation_mode: "live_llm" | "deterministic_offline";
  agents: ClassroomAgentPersona[];
  scenes: [
    SlideBoardScene,
    MultiAgentDialogueScene,
    StanceOrQuizScene,
    SandboxExperimentScene,
    InteractiveArenaScene,
    SynthesisBoardScene,
  ];
  created_at: string;
}

export interface FallacyDetection {
  fallacy_id: string;
  card_id: string;
  name_zh: string;
  name_en: string;
  definition_zh: string;
  definition_en: string;
  coaching_hint_zh: string;
  coaching_hint_en: string;
  coaching_hint: string;
  matched_phrase: string;
  severity: "yellow_card";
  source_license: "CC-BY-4.0";
}

export interface SteelmanEvaluation {
  steelman_passed: boolean;
  score: number;
  feedback_zh: string;
  feedback_en: string;
  feedback: string;
  missing_elements: string[];
}

export interface ClassroomTranscriptEntry {
  id: string;
  scene_index: number;
  speaker: ClassroomAgentId | "learner";
  speaker_name: string;
  action?: ClassroomInterjectAction;
  text: string;
  stance_option_id?: string;
  fallacy_flags?: FallacyDetection[];
  steelman_result?: SteelmanEvaluation;
  created_at: string;
}

export interface ClassroomSessionState {
  session_id: string;
  user_id: string;
  topic: string;
  source_type: ClassroomSourceType;
  source_id: string | null;
  pillar_type: PillarType;
  locale: SupportedLocale;
  track_id: AudienceMode;
  voice_enabled: boolean;
  deck: ClassroomDeck;
  transcript: ClassroomTranscriptEntry[];
  stance_tracker: StanceTrackerState;
  steelman_completed: boolean;
  fallacies_flagged_count: number;
  board_notes: ClassroomBoardNote[];
  pb_record_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface GenerateClassroomInput {
  userId: string;
  topic?: string;
  sourceType: ClassroomSourceType;
  sourceId?: string;
  pastedMaterial?: string;
  locale?: SupportedLocale;
  trackId?: AudienceMode;
  voiceEnabled?: boolean;
  storageDir?: string;
  pb?: PocketBaseClient | null;
  llm?: LlmGateway | null;
  cfg?: RuntimeConfig;
}

export interface ClassroomInterjectInput {
  sessionId: string;
  userId: string;
  sceneIndex: number;
  action: ClassroomInterjectAction;
  message?: string;
  stanceOptionId?: string;
  targetAgent?: ClassroomAgentId;
  allowMentorOverride?: boolean;
  storageDir?: string;
  pb?: PocketBaseClient | null;
  llm?: LlmGateway | null;
  cfg?: RuntimeConfig;
}

export interface ClassroomInterjectResponse {
  ok: true;
  session_id: string;
  scene_index: number;
  action: ClassroomInterjectAction;
  fallacies_detected: FallacyDetection[];
  steelman_evaluation?: SteelmanEvaluation;
  stance_tracker: StanceTrackerState;
  mind_changed_on_evidence: boolean;
  recognition_badge?: {
    id: "bayesian_mind_change";
    title_zh: string;
    title_en: string;
    reason: string;
  };
  agent_replies: ClassroomTranscriptEntry[];
  board_notes: ClassroomBoardNote[];
  updated_at: string;
}

export interface ClassroomVoiceInput {
  opt_in?: boolean;
  card_id?: string;
  session_id?: string;
  role?: ClassroomAgentId | string;
  speaker_role?: ClassroomAgentId | string;
  text?: string;
  locale?: SupportedLocale;
  voice_id?: string;
}

export interface ClassroomVoiceCue {
  lang: string;
  rate: number;
  pitch: number;
  voice_hint: string;
  text: string;
}

export interface OpenMaicVoiceResponse extends ClassroomVoiceResponse {
  role: ClassroomAgentId;
  speech_cue?: ClassroomVoiceCue;
}

export interface ClassroomRouteContext {
  user: PbUser;
  cfg?: RuntimeConfig;
  pb?: PocketBaseClient | null;
  llm?: LlmGateway | null;
  storageDir?: string;
  url?: URL;
}

// ==================== Helpers & Sanitization ====================

export function stripEmDashes(input: string): string {
  return String(input || "")
    .replace(/——/g, ": ")
    .replace(/—/g, " - ");
}

function cleanText(input: unknown): string {
  return stripEmDashes(String(input ?? "")).trim();
}

function pickLang(locale: SupportedLocale, zh: string, en: string): string {
  return cleanText(locale === "en-US" ? en : zh);
}

function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeSessionId(raw: string): string {
  const cleaned = String(raw || "").replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleaned || cleaned.length > 80) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "非法的课堂会话 ID / Invalid classroom session_id");
  }
  return cleaned;
}

function resolveStorageDir(cfg: RuntimeConfig, overrideDir?: string): string {
  if (overrideDir) return path.resolve(overrideDir);
  if (process.env.CLASSROOM_STORAGE_DIR) return path.resolve(process.env.CLASSROOM_STORAGE_DIR);
  return path.join(cfg.repoRoot, "tutor", "data", "classroom-sessions");
}

function mapSourceTypeToPillar(sourceType: ClassroomSourceType, rawDoc?: Record<string, unknown> | null): PillarType {
  const docPillar = String(rawDoc?.pillar_type || "");
  if (
    docPillar === "core_required" ||
    docPillar === "elective" ||
    docPillar === "knowledge_frontier" ||
    docPillar === "cross_disciplinary" ||
    docPillar === "case_seminar" ||
    docPillar === "structured_debate"
  ) {
    return docPillar;
  }
  if (sourceType === "conundrum" || sourceType === "case" || sourceType === "paper") {
    return "case_seminar";
  }
  if (sourceType === "debate") return "structured_debate";
  if (sourceType === "simulation") return "cross_disciplinary";
  if (sourceType === "lesson") return "core_required";
  return "knowledge_frontier";
}

function isLiveClassroomLlmEnabled(cfg: RuntimeConfig, llm?: LlmGateway | null): boolean {
  if (cfg.llmMode === "deterministic") return false;
  if (llm?.isLiveConfigured()) return true;
  const apiUrl = String(process.env.LLM_API_URL || "").trim();
  const apiKey = String(process.env.LLM_API_KEY || process.env.LITELLM_API_KEY || "").trim();
  return Boolean(apiUrl && apiKey && !/^sk-(local-dev|placeholder|your-key-here)$/i.test(apiKey));
}

async function callClassroomLlmJson(
  systemPrompt: string,
  userPrompt: string,
  cfg: RuntimeConfig,
  llm?: LlmGateway | null,
): Promise<Record<string, unknown> | null> {
  if (!isLiveClassroomLlmEnabled(cfg, llm)) return null;
  try {
    let raw = "";
    if (llm?.isLiveConfigured()) {
      raw = await llm.callChatCompletion(systemPrompt, [{ role: "user", content: userPrompt }], {
        jsonMode: true,
        temperature: 0.3,
        maxTokens: 2200,
        timeoutMs: Math.min(cfg.llmTimeoutMs, 25000),
      });
    } else {
      const apiUrl = String(process.env.LLM_API_URL || "").trim();
      const apiKey = String(process.env.LLM_API_KEY || process.env.LITELLM_API_KEY || "").trim();
      const endpoint = /\/chat\/completions$/i.test(apiUrl)
        ? apiUrl
        : buildOpenAiEndpoint(apiUrl, "/chat/completions");
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.textModel,
          temperature: 0.3,
          max_tokens: 2200,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(Math.min(cfg.llmTimeoutMs, 25000)),
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      raw = String(data.choices?.[0]?.message?.content || "");
    }
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// ==================== Content & Fallacy Deck Loaders ====================

interface RawFallacyCard {
  card_id: string;
  name_zh: string;
  name_en: string;
  definition_zh: string;
  definition_en: string;
  ai_biz_example_zh: string;
  ai_biz_example_en: string;
  yellow_card_rebuttal_zh: string;
  yellow_card_rebuttal_en: string;
}

const FALLACY_DECK_CACHE = new Map<string, RawFallacyCard[]>();

function loadFallacyDeck(contentDir: string): RawFallacyCard[] {
  const cached = FALLACY_DECK_CACHE.get(contentDir);
  if (cached) return cached;
  const deckPath = path.join(contentDir, "debates", "fallacy-deck.json");
  try {
    if (fs.existsSync(deckPath)) {
      const parsed = JSON.parse(fs.readFileSync(deckPath, "utf-8")) as { cards?: RawFallacyCard[] };
      if (Array.isArray(parsed.cards) && parsed.cards.length > 0) {
        FALLACY_DECK_CACHE.set(contentDir, parsed.cards);
        return parsed.cards;
      }
    }
  } catch {
    // fall through to minimal built-in reference
  }
  const fallback: RawFallacyCard[] = [
    {
      card_id: "YC-01",
      name_zh: "稻草人谬误（Straw Man）",
      name_en: "Straw Man Fallacy",
      definition_zh: "把对手审慎的主张歪曲成脆弱的假靶子再攻击。",
      definition_en: "Distorting an opponent's scoped claim into a weak caricature before attacking it.",
      ai_biz_example_zh: "把加人工确认闸门歪曲成禁止一切自动化。",
      ai_biz_example_en: "Turning human approval gates into banning all automation.",
      yellow_card_rebuttal_zh: "黄牌提示：请先用 30 秒按对手原话钢人化复述其边界条件，再针对原主张反驳。",
      yellow_card_rebuttal_en: "Yellow Card: restate their actual scoped claim for 30 seconds (Steelman) before rebutting.",
    },
    {
      card_id: "YC-02",
      name_zh: "虚假两难（False Dilemma）",
      name_en: "False Dilemma",
      definition_zh: "在存在中间路径时强行把问题压缩成极端二选一。",
      definition_en: "Forcing an extreme either-or choice when viable hybrid options exist.",
      ai_biz_example_zh: "声称要么 100% 免费要么把学生全赶走。",
      ai_biz_example_en: "Claiming either 100% free or locking out every learner.",
      yellow_card_rebuttal_zh: "黄牌提示：请证明为何排除了分层混合或分阶段试点等第三路径。",
      yellow_card_rebuttal_en: "Yellow Card: prove why tiered, hybrid, or phased options are impossible here.",
    },
    {
      card_id: "YC-04",
      name_zh: "人身攻击（Ad Hominem）",
      name_en: "Ad Hominem",
      definition_zh: "不回应论点本身的数据，转而攻击发言者的身份或动机。",
      definition_en: "Attacking the speaker's identity or motives instead of their argument and evidence.",
      ai_biz_example_zh: "拿年龄或资历代替对毛利公式的核验。",
      ai_biz_example_en: "Dismissing unit-economics math because the presenter is a student.",
      yellow_card_rebuttal_zh: "黄牌提示：请直接指出哪一行公式或数据源有问题，禁止以身份替代举证。",
      yellow_card_rebuttal_en: "Yellow Card: point to the exact wrong row or assumption; credentials never replace math.",
    },
    {
      card_id: "YC-05",
      name_zh: "诉诸不当权威与从众（Appeal to Unqualified Authority / Popularity）",
      name_en: "Appeal to Unqualified Authority / Popularity",
      definition_zh: "拿网红随口看法、众人都在做或大模型自信口吻当成事实铁证。",
      definition_en: "Treating crowd popularity, celebrity opinions, or confident AI text as proof.",
      ai_biz_example_zh: "因为所有人都说会成功就跳过客户访谈。",
      ai_biz_example_en: "Skipping customer interviews because everybody says it works.",
      yellow_card_rebuttal_zh: "黄牌提示：请把大众口号或名人金句替换为可独立核验的一手数据或实测样本。",
      yellow_card_rebuttal_en: "Yellow Card: replace crowd consensus or quotes with verifiable primary evidence.",
    },
    {
      card_id: "YC-07",
      name_zh: "仓促概括（Hasty Generalization）",
      name_en: "Hasty Generalization",
      definition_zh: "仅凭极小样本或两三位亲友就推导出整个市场的普遍规律。",
      definition_en: "Drawing a sweeping market conclusion from two or three biased anecdotes.",
      ai_biz_example_zh: "问了两位同桌就断言全国学生都会付费。",
      ai_biz_example_en: "Two classmates said yes so the entire market will pay.",
      yellow_card_rebuttal_zh: "黄牌提示：请交代样本量 N、陌生人比例以及拒单者的反馈。",
      yellow_card_rebuttal_en: "Yellow Card: state sample size N, share of strangers, and feedback from non-buyers.",
    },
    {
      card_id: "YC-12",
      name_zh: "沉没成本谬误（Sunk Cost Fallacy）",
      name_en: "Sunk Cost Fallacy",
      definition_zh: "因为过去投入了大量时间或金钱，就在未来预期收益为负时拒绝止损。",
      definition_en: "Continuing a losing path due to irrecoverable past time or spend instead of forward EV.",
      ai_biz_example_zh: "花了三个月写代码所以没人付费也不敢转向。",
      ai_biz_example_en: "Refusing to pivot after 3 months of code despite zero paying demand.",
      yellow_card_rebuttal_zh: "黄牌提示：过去的时间不可收回，请纯粹按未来 90 天增量投入与增量回报重新论证。",
      yellow_card_rebuttal_en: "Yellow Card: past spend is gone; justify continuing strictly on next-90-day marginal return.",
    },
  ];
  FALLACY_DECK_CACHE.set(contentDir, fallback);
  return fallback;
}

interface ResolvedCurriculumSource {
  filePath: string;
  folder: string;
  raw: Record<string, unknown>;
}

export function resolveCurriculumSource(
  contentDir: string,
  sourceId?: string,
  sourceType?: ClassroomSourceType,
): ResolvedCurriculumSource | null {
  const cleanId = String(sourceId || "").trim();
  if (!cleanId) return null;

  const folderOrderByType: Record<ClassroomSourceType, string[]> = {
    conundrum: ["seminars", "debates", "simulations", "electives", "lectures", "cards"],
    case: ["seminars", "electives", "debates", "simulations", "lectures", "cards"],
    paper: ["seminars", "electives", "lectures", "cards", "debates", "simulations"],
    debate: ["debates", "seminars", "simulations", "electives", "lectures", "cards"],
    simulation: ["simulations", "seminars", "electives", "debates", "lectures", "cards"],
    lesson: ["lectures", "electives", "cards", "seminars", "debates", "simulations"],
    custom_topic: ["seminars", "debates", "simulations", "electives", "lectures", "cards"],
  };
  const folders = folderOrderByType[sourceType || "custom_topic"];
  const normalizedTarget = cleanId.replace(/\.json$/i, "").toLowerCase();

  // Direct filename match first
  for (const folder of folders) {
    const dir = path.join(contentDir, folder);
    if (!fs.existsSync(dir)) continue;
    const directCandidates = [
      `${cleanId}.json`,
      `${normalizedTarget}.json`,
      `${normalizedTarget.replace(/^debate-/, "")}.json`,
    ];
    for (const candidate of directCandidates) {
      const fullPath = path.join(dir, candidate);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        try {
          const raw = JSON.parse(fs.readFileSync(fullPath, "utf-8")) as Record<string, unknown>;
          return { filePath: fullPath, folder, raw };
        } catch {
          // continue searching
        }
      }
    }
  }

  // Fallback scan by internal JSON `id` or filename stem
  for (const folder of folders) {
    const dir = path.join(contentDir, folder);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const fullPath = path.join(dir, file);
      const stem = file.replace(/\.json$/i, "").toLowerCase();
      try {
        const raw = JSON.parse(fs.readFileSync(fullPath, "utf-8")) as Record<string, unknown>;
        const docId = String(raw.id || "").toLowerCase();
        if (
          stem === normalizedTarget ||
          docId === normalizedTarget ||
          stem.startsWith(`${normalizedTarget}-`) ||
          docId === `debate-${normalizedTarget}`
        ) {
          return { filePath: fullPath, folder, raw };
        }
      } catch {
        // ignore unreadable files
      }
    }
  }

  return null;
}

// ==================== Fallacy Scanner (Van Cleave CC-BY-4.0) ====================

interface FallacyRule {
  fallacy_id: string;
  card_id: string;
  override_name_zh?: string;
  override_name_en?: string;
  override_hint_zh?: string;
  override_hint_en?: string;
  patterns: RegExp[];
}

const FALLACY_RULES: FallacyRule[] = [
  {
    fallacy_id: "straw_man",
    card_id: "YC-01",
    patterns: [
      /(他们|对手|对方|正方|反方|你).{0,14}(彻底禁止|全面禁止|退回纸笔|退回石器|完全反对|毁掉一切|根本不在乎|只想剥夺)/i,
      /(按你的逻辑|照这么说|你的意思是).{0,16}(全都要禁|干脆都别|彻底废掉|什么都不要)/i,
      /\b(they|you|opponents?)\s+(just\s+)?want\s+to\s+(ban\s+all|destroy|abolish|eliminate\s+all|go\s+back\s+to\s+(paper|the\s+stone\s+age))\b/i,
      /\bso\s+you(?:'re|\s+are)\s+saying\s+(we\s+should\s+)?(ban\s+all|never\s+use|destroy|abandon\s+all)\b/i,
    ],
  },
  {
    fallacy_id: "false_dilemma",
    card_id: "YC-02",
    patterns: [
      /(要么.{1,35}要么|非黑即白|只有两种选择|只能二选一|没有中间路线|不是.{1,16}就是.{1,16}(完蛋|失败|全禁|免费))/i,
      /\b(either\b.{1,55}\bor\b.{0,45}(nothing|fail|bankrupt|ban|total|collapse|die|zero|lock\s+out|stops?\s+learning|loses?|ruin|destroy|chaos)|either\b.{1,40}\b(ban\s+all|100%|all\s+or|total|completely|never|zero)\b.{0,35}\bor\b|only\s+two\s+(choices|options)|black\s+or\s+white|no\s+middle\s+ground|all\s+or\s+nothing)\b/i,
    ],
  },
  {
    fallacy_id: "slippery_slope",
    card_id: "YC-03",
    patterns: [
      /(只要允许|一旦放开|开了这个口子|迈出这一步).{1,36}(必然|迟早|一定|彻底丧失|全部崩溃|毁掉一切|大家都不会)/i,
      /\b(once\s+we\s+allow|if\s+we\s+allow.{1,35}(inevitably|guarantee|within\s+\w+\s+years\s+every)|slippery\s+slope|next\s+thing\s+you\s+know.{0,30}(collapse|destroy|lose\s+all))\b/i,
    ],
  },
  {
    fallacy_id: "ad_hominem",
    card_id: "YC-04",
    patterns: [
      /(你们?(才多大|只是(高中|初中|小)?学生|外行|懂什么|没管过.*公司|没做过)|太蠢|真笨|胡说八道|别有用心|动机不纯|收了钱)/i,
      /\b(you(?:'re|\s+are)\s+(just\s+)?(a\s+)?(kid|student|high[- ]?schooler|idiot|stupid|clueless|naive|biased|shill|amateur)|never\s+ran\s+a\s+(real\s+)?company|too\s+young\s+to\s+understand|what\s+do\s+you\s+know)\b/i,
    ],
  },
  {
    fallacy_id: "appeal_to_popularity",
    card_id: "YC-05",
    override_name_zh: "诉诸流行/不当权威（Appeal to Popularity / Authority）",
    override_name_en: "Appeal to Popularity / Unqualified Authority",
    override_hint_zh:
      "黄牌提示（YC-05）：大多数人在做、网红大V喊好或 AI 附和都不能代替一手实证。请给出可独立核验的用户数据或因果机制。",
    override_hint_en:
      "Yellow Card (YC-05): Crowd consensus, viral influencers, or AI agreement are not primary evidence. Cite verifiable data or a causal mechanism.",
    patterns: [
      /(所有人都在|大家都在用|大家都这么说|全网都在夸|人人都在买|多数人都同意|大V说|网红博主说|连\s*AI\s*都同意)/i,
      /\b(everyone\s+(uses|knows|agrees|is\s+doing|says)|everybody\s+(does|uses|agrees|knows)|most\s+people\s+(agree|say|use)\s+so\s+it\s+must|viral\s+influencer\s+said|the\s+ai\s+agreed\s+so)\b/i,
    ],
  },
  {
    fallacy_id: "false_cause",
    card_id: "YC-06",
    patterns: [
      /(换了.{1,15}(之后|后).{1,24}(翻倍|暴涨|飙升|下降).{0,10}证明|紧接着发生.{0,12}(所以|一定)是.*导致)/i,
      /\b(right\s+after\s+we\s+.{1,35}(doubled|spiked|dropped),?\s*(which\s+)?prov(es|ing)|happened\s+after.{0,24}therefore\s+(it\s+)?caused)\b/i,
    ],
  },
  {
    fallacy_id: "hasty_generalization",
    card_id: "YC-07",
    patterns: [
      /(我问了\s*[123一两二三]\s*(个|位)(同学|朋友|同桌|人)|身边\s*[123一两二三]\s*(个|位).{0,12}都说|这(两|三)个人都.{0,16}(全国|所有|肯定都会|大家都会|市场))/i,
      /\b((my\s+)?(two|three|2|3)\s+(friends?|classmates?|people)\s+(said|loved|agreed|told\s+me|would\s+pay).{0,45}(everyone|all\s+students|whole\s+market|national|proves?\s+demand|will\s+buy)|asked\s+2\s+people\s+and\s+they)\b/i,
    ],
  },
  {
    fallacy_id: "cherry_picking",
    card_id: "YC-08",
    patterns: [
      /(只看那\s*[1-5一两三]\s*家(独角兽|成功)|忽略(沉默的)?失败|只挑.*好评)/i,
      /\b(look\s+at\s+(those|these)\s+[1-5]\s+(unicorns|winners)|ignore\s+the\s+(failed|failures)|cherry[- ]?pick)\b/i,
    ],
  },
  {
    fallacy_id: "red_herring",
    card_id: "YC-11",
    patterns: [
      /(别老盯着(毛利|数字|成本)|重要的是我们的(情怀|热爱|通宵|梦想))/i,
      /\b(stop\s+(obsessing|talking)\s+about\s+(margin|numbers|costs).{0,25}(passion|dream|hard\s+work)|what\s+really\s+matters\s+is\s+our\s+passion)\b/i,
    ],
  },
  {
    fallacy_id: "sunk_cost",
    card_id: "YC-12",
    patterns: [
      /(已经花了\s*\d+|投入了(这么|很多)(多)?(时间|精力|钱|成本|个月)|写了.{0,12}代码.{0,18}不能(砍|放弃|白费|转向)|不能让之前的(努力|投入|钱)白费|沉没成本)/i,
      /\b(already\s+(spent|invested|put\s+in)\s+.{1,40}(can't|cannot|won't|must\s+not)\s+(quit|stop|pivot|waste|abandon)|don't\s+waste\s+the\s+(months|hours|money)\s+we\s+(already\s+)?spent|too\s+far\s+in\s+to\s+(stop|pivot)|sunk\s+cost)\b/i,
    ],
  },
];

export function detectLogicalFallacies(
  message: string,
  locale: SupportedLocale,
  contentDir?: string,
): FallacyDetection[] {
  const text = cleanText(message);
  if (!text) return [];
  const dir = contentDir || loadConfig().contentDir;
  const deck = loadFallacyDeck(dir);
  const byCardId = new Map(deck.map((c) => [c.card_id, c]));
  const results: FallacyDetection[] = [];

  for (const rule of FALLACY_RULES) {
    let matchedPhrase = "";
    for (const re of rule.patterns) {
      const m = re.exec(text);
      if (m) {
        matchedPhrase = m[0].slice(0, 80);
        break;
      }
    }
    if (!matchedPhrase) continue;
    const card = byCardId.get(rule.card_id);
    const nameZh = cleanText(rule.override_name_zh || card?.name_zh || rule.fallacy_id);
    const nameEn = cleanText(rule.override_name_en || card?.name_en || rule.fallacy_id);
    const defZh = cleanText(card?.definition_zh || "推理中存在需要补证的逻辑漏洞。");
    const defEn = cleanText(card?.definition_en || "This claim contains a logical gap needing primary evidence.");
    const hintZh = cleanText(
      rule.override_hint_zh ||
        card?.yellow_card_rebuttal_zh ||
        `黄牌提示（${rule.card_id}）：请用可核验的事实或机制补强该论点。`,
    );
    const hintEn = cleanText(
      rule.override_hint_en ||
        card?.yellow_card_rebuttal_en ||
        `Yellow Card (${rule.card_id}): strengthen this claim with verifiable evidence or causal logic.`,
    );
    results.push({
      fallacy_id: rule.fallacy_id,
      card_id: rule.card_id,
      name_zh: nameZh,
      name_en: nameEn,
      definition_zh: defZh,
      definition_en: defEn,
      coaching_hint_zh: hintZh,
      coaching_hint_en: hintEn,
      coaching_hint: pickLang(locale, hintZh, hintEn),
      matched_phrase: matchedPhrase,
      severity: "yellow_card",
      source_license: "CC-BY-4.0",
    });
  }

  return results;
}

// ==================== Steelman Evaluator ====================

const DISMISSIVE_ONLY_RE =
  /^[\s"'“”‘’.,!?？！。]*(they('re|\s+are)\s+(wrong|dumb|stupid|crazy|clueless|naive|bad)|their\s+(idea|point|side)\s+(is\s+)?(wrong|dumb|stupid|nonsense|garbage|terrible|bad)|nonsense|garbage|ridiculous|wrong|disagree|他们错了|他们太蠢了|对方不懂|全是废话|胡扯|没道理|不同意|太傻了)[\s"'“”‘’.,!?？！。]*$/i;

const STEELMAN_CARICATURE_RE =
  /(就是蠢|全是私心|根本不在乎学生|只想骗钱|只想害人|completely\s+stupid|don't\s+care\s+at\s+all|just\s+greedy|total\s+nonsense)/i;

const STEELMAN_RATIONALE_ZH_RE =
  /(对方|反方|正方|对手|另一方|站在.*角度|他们(主张|担心|认为|看重|强调|核心)|最有力|最强|虽然|尽管|因为|由于|从而|保护|避免|降低|减少|成本|风险|误伤|公平|效率|信任|毛利|证据|机制|基本功|权衡|门槛|约束|验证)/;

const STEELMAN_RATIONALE_EN_RE =
  /\b(opponent|other\s+side|rival|counter|their\s+(strongest|best|core|main)\s+(case|point|argument|rationale|concern)|from\s+their\s+(view|perspective|side)|they\s+(argue|worry|prioritize|emphasize|contend)|proponents|critics|even\s+though|although|because|since|therefore|reduces|protects|prevents|risk|cost|trade-?off|evidence|margin|fairness|trust|efficiency|accuracy|overhead|incentive|mechanism|workflow|skill|verify|verification)\b/i;

export function evaluateSteelmanFlip(
  message: string,
  session: ClassroomSessionState,
  locale: SupportedLocale,
  fallacies: FallacyDetection[],
): SteelmanEvaluation {
  const text = cleanText(message);
  const missing: string[] = [];
  const hasCjk = /[\u4e00-\u9fa5]/.test(text);
  const wordCount = text
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean).length;
  const charCount = text.replace(/\s+/g, "").length;

  const isTooShort = hasCjk ? charCount < 16 : wordCount < 10 || charCount < 48;
  const isDismissive = DISMISSIVE_ONLY_RE.test(text) || STEELMAN_CARICATURE_RE.test(text);
  const hasBlockingFallacy = fallacies.some(
    (f) => f.fallacy_id === "straw_man" || f.fallacy_id === "ad_hominem",
  );
  const hasRationaleSignal = hasCjk
    ? STEELMAN_RATIONALE_ZH_RE.test(text)
    : STEELMAN_RATIONALE_EN_RE.test(text);

  // Also check overlap with deck options/topic keywords
  const scene3 = session.deck.scenes[2];
  const rivalCorpus = [
    session.deck.title_zh,
    session.deck.title_en,
    session.deck.summary_zh,
    session.deck.summary_en,
    ...(scene3.options || []).map((o) => `${o.label_zh} ${o.label_en} ${o.rationale_zh} ${o.rationale_en}`),
  ]
    .join(" ")
    .toLowerCase();

  let domainHits = 0;
  if (!hasCjk) {
    const tokens = text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !/^(that|this|with|from|they|their|would|could|should|about|because|there)$/.test(t));
    for (const tk of new Set(tokens)) {
      if (rivalCorpus.includes(tk)) domainHits += 1;
    }
  } else {
    const zhClean = text.replace(/[^\u4e00-\u9fa5]/g, "");
    const seen = new Set<string>();
    for (let i = 0; i < zhClean.length - 1; i++) {
      const bg = zhClean.slice(i, i + 2);
      if (!seen.has(bg) && rivalCorpus.includes(bg)) {
        seen.add(bg);
        domainHits += 1;
      }
    }
  }

  if (isTooShort) {
    missing.push(
      pickLang(
        locale,
        "复述过短，未能展开对手的核心理由与作用机制",
        "Restatement is too brief to articulate the opponent's core rationale and causal mechanism",
      ),
    );
  }
  if (isDismissive || hasBlockingFallacy) {
    missing.push(
      pickLang(
        locale,
        "带有讽刺、草率否定或稻草人式歪曲，请按对手最强版本的原意陈述",
        "Contains dismissal, caricature, or Straw Man / Ad Hominem framing instead of the opponent's strongest rationale",
      ),
    );
  }
  if (!hasRationaleSignal && domainHits < 2) {
    missing.push(
      pickLang(
        locale,
        "缺少对手方案背后的具体收益、约束条件或因果机制说明",
        "Missing a concrete causal mechanism, stakeholder benefit, or constraint from the opposing side",
      ),
    );
  }

  const passed = !isTooShort && !isDismissive && !hasBlockingFallacy && (hasRationaleSignal || domainHits >= 2);
  let score = 20;
  if (!isTooShort) score += 30;
  if (!isDismissive && !hasBlockingFallacy) score += 25;
  if (hasRationaleSignal) score += 15;
  if (domainHits >= 2) score += 10;
  if (!passed) score = Math.min(score, 55);

  const feedbackZh = passed
    ? "钢人化复述过关：你准确还原了对手最强版本的因果机制与权衡点，没有制造稻草人，现在可以针对其核心前提展开建设性反驳。"
    : `钢人化复述未通过：${missing.join("；")}。请用 2 句话完整说出对手在最合理前提下为何选择该方案。`;
  const feedbackEn = passed
    ? "Steelman passed: you accurately stated the opponent's strongest causal rationale without caricature. You have earned the floor to rebut their core premise."
    : `Steelman not yet passed: ${missing.join("; ")}. State in 2 clear sentences why a thoughtful opponent defends their position under real constraints.`;

  return {
    steelman_passed: passed,
    score,
    feedback_zh: feedbackZh,
    feedback_en: feedbackEn,
    feedback: pickLang(locale, feedbackZh, feedbackEn),
    missing_elements: missing,
  };
}

// ==================== Interactive Scene 4 Sandbox HTML Generators ====================

function buildSandboxHtml(params: {
  kind: SandboxExperimentKind;
  title: string;
  topic: string;
  locale: SupportedLocale;
  rawDoc?: Record<string, unknown> | null;
}): { html: string; instructions_zh: string; instructions_en: string } {
  const isEn = params.locale === "en-US";
  const safeTitle = escapeHtml(cleanText(params.title));
  const safeTopic = escapeHtml(cleanText(params.topic));
  const cspMeta =
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;">`;

  const baseCss = `
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; background: #f8fafc; color: #0f172a; }
    .lab { max-width: 720px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; }
    .badge { display: inline-block; font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; margin-bottom: 8px; }
    h1 { font-size: 18px; margin: 0 0 6px; }
    .sub { font-size: 13px; color: #475569; margin: 0 0 14px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 14px; }
    .ctrl { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; }
    .ctrl label { display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
    .ctrl input[type="range"] { width: 100%; accent-color: #2563eb; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-top: 10px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; background: #ffffff; }
    .kpi .k { font-size: 12px; color: #64748b; }
    .kpi .v { font-size: 20px; font-weight: 700; margin-top: 4px; color: #0f172a; }
    .bar-wrap { margin-top: 12px; }
    .bar-row { display: flex; align-items: center; gap: 8px; margin: 6px 0; font-size: 13px; }
    .bar-label { width: 120px; flex-shrink: 0; font-weight: 600; }
    .bar-track { flex: 1; background: #e2e8f0; height: 14px; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; background: #2563eb; transition: width 0.15s ease; }
    .note { margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: #fffbeb; border: 1px solid #fde68a; font-size: 13px; color: #92400e; }
    .btn { margin-top: 10px; background: #1d4ed8; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 600; cursor: pointer; }
  `;

  if (params.kind === "pricing_margin_simulator") {
    const html = `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${cspMeta}
  <title>${safeTitle}</title>
  <style>${baseCss}</style>
</head>
<body>
  <main class="lab">
    <span class="badge">${isEn ? "Interactive Unit Economics Sandbox" : "单位经济与定价毛利沙盘"}</span>
    <h1>${safeTitle}</h1>
    <p class="sub">${safeTopic}</p>
    <div class="grid">
      <div class="ctrl">
        <label><span>${isEn ? "Monthly Price (ARPU $)" : "月客单价 ARPU ($)"}</span><strong id="arpuVal">99</strong></label>
        <input id="arpu" type="range" min="5" max="300" value="99">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Monthly Churn (%)" : "月流失率 (%)"}</span><strong id="churnVal">4</strong></label>
        <input id="churn" type="range" min="1" max="25" value="4">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "AI Token COGS ($/user)" : "单客 AI 算力成本 ($)"}</span><strong id="cogsVal">18</strong></label>
        <input id="cogs" type="range" min="2" max="120" value="18">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Paying Customers" : "付费客户数"}</span><strong id="usersVal">150</strong></label>
        <input id="users" type="range" min="20" max="1000" step="10" value="150">
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="k">${isEn ? "Monthly MRR" : "月经常性收入 MRR"}</div><div class="v" id="mrrOut">$0</div></div>
      <div class="kpi"><div class="k">${isEn ? "Gross Margin" : "贡献毛利率"}</div><div class="v" id="marginOut">0%</div></div>
      <div class="kpi"><div class="k">${isEn ? "Implied LTV" : "客户生命周期价值 LTV"}</div><div class="v" id="ltvOut">$0</div></div>
      <div class="kpi"><div class="k">${isEn ? "Avg Lifespan" : "平均留存月数"}</div><div class="v" id="lifeOut">0m</div></div>
    </div>
    <div class="note" id="verdict"></div>
    <button class="btn" id="presetWrapper" type="button">${isEn ? "Load Thin Wrapper Trap ($15 / 18% churn)" : "载入薄壳陷阱 ($15 / 18% 流失)"}</button>
    <button class="btn" id="presetVertical" type="button">${isEn ? "Load Vertical Moat ($149 / 2% churn)" : "载入垂直护城河 ($149 / 2% 流失)"}</button>
  </main>
  <script>
    (function () {
      var arpu = document.getElementById("arpu");
      var churn = document.getElementById("churn");
      var cogs = document.getElementById("cogs");
      var users = document.getElementById("users");
      function render() {
        var p = Number(arpu.value);
        var c = Number(churn.value);
        var g = Number(cogs.value);
        var u = Number(users.value);
        document.getElementById("arpuVal").textContent = "$" + p;
        document.getElementById("churnVal").textContent = c + "%";
        document.getElementById("cogsVal").textContent = "$" + g;
        document.getElementById("usersVal").textContent = String(u);
        var mrr = p * u;
        var margin = p > 0 ? Math.round(((p - g) / p) * 100) : 0;
        var life = Number((100 / Math.max(1, c)).toFixed(1));
        var ltv = Math.round(Math.max(0, p - g) * life);
        document.getElementById("mrrOut").textContent = "$" + mrr.toLocaleString();
        document.getElementById("marginOut").textContent = margin + "%";
        document.getElementById("ltvOut").textContent = "$" + ltv.toLocaleString();
        document.getElementById("lifeOut").textContent = life + "${isEn ? " mo" : " 个月"}";
        var v = document.getElementById("verdict");
        if (margin < 45 || c >= 12) {
          v.textContent = "${isEn ? "Warning: Thin-wrapper danger zone. High churn or heavy token COGS drains runway before acquisition pays back." : "风险提示：落入薄壳危险区。高流失或高推理成本会在回本前抽干现金流。"}";
        } else {
          v.textContent = "${isEn ? "Healthy vertical zone: strong contribution margin and low churn create compounding retention." : "健康垂直区间：高贡献毛利叠加低月流失，形成可持续复利留存。"}";
        }
      }
      [arpu, churn, cogs, users].forEach(function (el) { el.addEventListener("input", render); });
      document.getElementById("presetWrapper").addEventListener("click", function () {
        arpu.value = "15"; churn.value = "18"; cogs.value = "6"; users.value = "940"; render();
      });
      document.getElementById("presetVertical").addEventListener("click", function () {
        arpu.value = "149"; churn.value = "2"; cogs.value = "24"; users.value = "150"; render();
      });
      render();
    })();
  </script>
</body>
</html>`;
    return {
      html,
      instructions_zh: "拖动客单价、月流失率与单客 AI 算力成本滑块，对比薄壳工具与垂直深工作流的 LTV 与毛利差异。",
      instructions_en: "Adjust ARPU, monthly churn, and per-user AI token COGS to compare thin-wrapper churn against vertical workflow margins.",
    };
  }

  if (params.kind === "rl_advantage_playground") {
    const html = `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${cspMeta}
  <title>${safeTitle}</title>
  <style>${baseCss}</style>
</head>
<body>
  <main class="lab">
    <span class="badge">${isEn ? "GRPO vs PPO Group-Advantage Sandbox" : "GRPO 与 PPO 组内相对优势沙盘"}</span>
    <h1>${safeTitle}</h1>
    <p class="sub">${safeTopic}</p>
    <div class="grid">
      <div class="ctrl">
        <label><span>${isEn ? "Rollout 1 Reward (r1)" : "采样 1 验证奖励 r1"}</span><strong id="r1v">1.0</strong></label>
        <input id="r1" type="range" min="0" max="10" value="10">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Rollout 2 Reward (r2)" : "采样 2 验证奖励 r2"}</span><strong id="r2v">0.8</strong></label>
        <input id="r2" type="range" min="0" max="10" value="8">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Rollout 3 Reward (r3)" : "采样 3 验证奖励 r3"}</span><strong id="r3v">0.2</strong></label>
        <input id="r3" type="range" min="0" max="10" value="2">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Rollout 4 Reward (r4)" : "采样 4 验证奖励 r4"}</span><strong id="r4v">0.0</strong></label>
        <input id="r4" type="range" min="0" max="10" value="0">
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="k">${isEn ? "Group Mean" : "组内均值"}</div><div class="v" id="meanOut">0</div></div>
      <div class="kpi"><div class="k">${isEn ? "Group Std" : "组内标准差"}</div><div class="v" id="stdOut">0</div></div>
      <div class="kpi"><div class="k">${isEn ? "PPO Critic Model" : "PPO 价值网络显存"}</div><div class="v">100%</div></div>
      <div class="kpi"><div class="k">${isEn ? "GRPO Critic Overhead" : "GRPO Critic 开销"}</div><div class="v">0%</div></div>
    </div>
    <div class="bar-wrap" id="advBars"></div>
    <div class="note" id="diag"></div>
  </main>
  <script>
    (function () {
      var ids = ["r1", "r2", "r3", "r4"];
      function render() {
        var vals = ids.map(function (id) {
          var v = Number(document.getElementById(id).value) / 10;
          document.getElementById(id + "v").textContent = v.toFixed(1);
          return v;
        });
        var mean = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
        var variance = vals.reduce(function (a, b) { return a + Math.pow(b - mean, 2); }, 0) / vals.length;
        var std = Math.sqrt(variance);
        document.getElementById("meanOut").textContent = mean.toFixed(2);
        document.getElementById("stdOut").textContent = std.toFixed(2);
        var container = document.getElementById("advBars");
        container.innerHTML = "";
        vals.forEach(function (v, idx) {
          var adv = std < 0.0001 ? 0 : (v - mean) / std;
          var pct = Math.min(100, Math.max(5, Math.round(Math.abs(adv) * 50)));
          var row = document.createElement("div");
          row.className = "bar-row";
          var lbl = document.createElement("div");
          lbl.className = "bar-label";
          lbl.textContent = "A" + (idx + 1) + " = " + (adv >= 0 ? "+" : "") + adv.toFixed(2);
          var track = document.createElement("div");
          track.className = "bar-track";
          var fill = document.createElement("div");
          fill.className = "bar-fill";
          fill.style.width = pct + "%";
          fill.style.background = adv >= 0 ? "#047857" : "#dc2626";
          track.appendChild(fill);
          row.appendChild(lbl);
          row.appendChild(track);
          container.appendChild(row);
        });
        var diag = document.getElementById("diag");
        if (std < 0.01) {
          diag.textContent = "${isEn ? "Zero-variance collapse detected! When all group rollouts receive identical rewards, GRPO advantage becomes 0 and policy gradient vanishes." : "触发零方差梯度消失：当组内所有采样奖励完全相同时，GRPO 相对优势全部归零，策略无法获得有效更新信号。"}";
        } else {
          diag.textContent = "${isEn ? "GRPO replaces PPO's separate Value/Critic network with intra-group normalization A_i = (r_i - mean) / std, cutting critic VRAM while rewarding above-group rollouts." : "GRPO 用组内标准化 A_i = (r_i - mean) / std 替代 PPO 独立的 Critic 价值网络，大幅节省显存并强化高于组均值的轨迹。"}";
        }
      }
      ids.forEach(function (id) { document.getElementById(id).addEventListener("input", render); });
      render();
    })();
  </script>
</body>
</html>`;
    return {
      html,
      instructions_zh: "调节 4 条同题采样轨迹的验证奖励，观察 GRPO 组内相对优势 A_i 变化，以及全对或全错时的零方差边界。",
      instructions_en: "Slide rewards across 4 rollouts for the same prompt to observe GRPO normalized advantages and the zero-variance collapse edge case.",
    };
  }

  if (params.kind === "token_probability_playground") {
    const html = `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${cspMeta}
  <title>${safeTitle}</title>
  <style>${baseCss}</style>
</head>
<body>
  <main class="lab">
    <span class="badge">${isEn ? "Token Softmax & Attention Scaling Lab" : "词元概率分布与注意力缩放实验台"}</span>
    <h1>${safeTitle}</h1>
    <p class="sub">${safeTopic}</p>
    <div class="grid">
      <div class="ctrl">
        <label><span>${isEn ? "Temperature (T)" : "采样温度 T"}</span><strong id="tempVal">1.0</strong></label>
        <input id="temp" type="range" min="1" max="25" value="10">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Head Dim (d_k)" : "单头维度 d_k"}</span><strong id="dkVal">64</strong></label>
        <input id="dk" type="range" min="16" max="256" step="16" value="64">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Context Tokens (n)" : "上下文长度 n"}</span><strong id="ctxVal">4096</strong></label>
        <input id="ctx" type="range" min="512" max="32768" step="512" value="4096">
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="k">${isEn ? "Top-1 Probability" : "首选词元概率"}</div><div class="v" id="top1Out">0%</div></div>
      <div class="kpi"><div class="k">${isEn ? "Scale Factor 1/sqrt(d_k)" : "缩放系数 1/sqrt(d_k)"}</div><div class="v" id="scaleOut">0.125</div></div>
      <div class="kpi"><div class="k">${isEn ? "Attention Pairs (n^2)" : "注意力对数 (n^2)"}</div><div class="v" id="pairsOut">16.8M</div></div>
    </div>
    <div class="bar-wrap" id="tokenBars"></div>
    <div class="note" id="insight"></div>
  </main>
  <script>
    (function () {
      var logits = [
        { tok: "${isEn ? "evidence" : "证据"}", z: 3.4 },
        { tok: "${isEn ? "context" : "上下文"}", z: 2.3 },
        { tok: "${isEn ? "margin" : "毛利"}", z: 1.5 },
        { tok: "${isEn ? "guess" : "猜测"}", z: 0.4 }
      ];
      var temp = document.getElementById("temp");
      var dk = document.getElementById("dk");
      var ctx = document.getElementById("ctx");
      function render() {
        var T = Number(temp.value) / 10;
        var d = Number(dk.value);
        var n = Number(ctx.value);
        document.getElementById("tempVal").textContent = T.toFixed(1);
        document.getElementById("dkVal").textContent = String(d);
        document.getElementById("ctxVal").textContent = n.toLocaleString();
        var exps = logits.map(function (it) { return Math.exp(it.z / T); });
        var sum = exps.reduce(function (a, b) { return a + b; }, 0);
        var probs = exps.map(function (e) { return e / sum; });
        document.getElementById("top1Out").textContent = Math.round(probs[0] * 100) + "%";
        document.getElementById("scaleOut").textContent = (1 / Math.sqrt(d)).toFixed(3);
        document.getElementById("pairsOut").textContent = ((n * n) / 1e6).toFixed(1) + "M";
        var wrap = document.getElementById("tokenBars");
        wrap.innerHTML = "";
        logits.forEach(function (it, idx) {
          var pct = Math.round(probs[idx] * 100);
          var row = document.createElement("div");
          row.className = "bar-row";
          var lbl = document.createElement("div");
          lbl.className = "bar-label";
          lbl.textContent = it.tok + " (" + pct + "%)";
          var track = document.createElement("div");
          track.className = "bar-track";
          var fill = document.createElement("div");
          fill.className = "bar-fill";
          fill.style.width = Math.max(2, pct) + "%";
          track.appendChild(fill);
          row.appendChild(lbl);
          row.appendChild(track);
          wrap.appendChild(row);
        });
        document.getElementById("insight").textContent = T < 0.5
          ? "${isEn ? "Low temperature sharpens softmax toward deterministic top-1 decoding; long context still grows O(n^2)." : "低温让 Softmax 迅速收紧为确定性首选输出；上下文拉长仍会按 O(n^2) 推高计算开销。"}"
          : "${isEn ? "Higher temperature flattens probability mass across lower-ranked tokens, raising diversity and hallucination risk." : "升温会把概率质量摊给低分词元，提升多样性的同时也放大了编造与跑偏风险。"}";
      }
      [temp, dk, ctx].forEach(function (el) { el.addEventListener("input", render); });
      render();
    })();
  </script>
</body>
</html>`;
    return {
      html,
      instructions_zh: "调节温度 T、单头维度 d_k 与上下文长度 n，实时观察 Softmax 概率集中度与 O(n^2) 计算规模变化。",
      instructions_en: "Move Temperature, Head Dimension d_k, and Context Length n to inspect Softmax sharpness and O(n^2) scaling live.",
    };
  }

  if (params.kind === "auction_strategy_lab") {
    const html = `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${cspMeta}
  <title>${safeTitle}</title>
  <style>${baseCss}</style>
</head>
<body>
  <main class="lab">
    <span class="badge">${isEn ? "Winner's Curse & Bid-Shading Lab" : "赢家诅咒与竞价折价实验台"}</span>
    <h1>${safeTitle}</h1>
    <p class="sub">${safeTopic}</p>
    <div class="grid">
      <div class="ctrl">
        <label><span>${isEn ? "Signal Noise SD" : "估价噪声标准差"}</span><strong id="sdVal">65</strong></label>
        <input id="sd" type="range" min="20" max="120" value="65">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Bid Shading (%)" : "主动折价比例 (%)"}</span><strong id="shadeVal">18</strong></label>
        <input id="shade" type="range" min="0" max="40" value="18">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Cash Buffer (%)" : "现金安全垫占比 (%)"}</span><strong id="bufVal">35</strong></label>
        <input id="buf" type="range" min="10" max="70" value="35">
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="k">${isEn ? "Max Biased Estimate" : "4 队最高估价偏差"}</div><div class="v" id="biasOut">367</div></div>
      <div class="kpi"><div class="k">${isEn ? "Your Shaded Bid" : "折价后报价"}</div><div class="v" id="bidOut">301</div></div>
      <div class="kpi"><div class="k">${isEn ? "Expected Net Margin" : "单轮期望净利"}</div><div class="v" id="evOut">-1</div></div>
      <div class="kpi"><div class="k">${isEn ? "Liquidity Risk" : "断流风险评级"}</div><div class="v" id="riskOut">LOW</div></div>
    </div>
    <div class="note" id="summaryNote"></div>
  </main>
  <script>
    (function () {
      var sd = document.getElementById("sd");
      var shade = document.getElementById("shade");
      var buf = document.getElementById("buf");
      function render() {
        var noise = Number(sd.value);
        var sh = Number(shade.value);
        var b = Number(buf.value);
        document.getElementById("sdVal").textContent = String(noise);
        document.getElementById("shadeVal").textContent = sh + "%";
        document.getElementById("bufVal").textContent = b + "%";
        var trueMean = 300;
        var biased = Math.round(trueMean + 1.03 * noise);
        var bid = Math.round(biased * (1 - sh / 100));
        var ev = trueMean - bid - 45;
        document.getElementById("biasOut").textContent = String(biased);
        document.getElementById("bidOut").textContent = String(bid);
        document.getElementById("evOut").textContent = (ev >= 0 ? "+" : "") + ev;
        var risk = b < 25 ? "${isEn ? "HIGH" : "高危"}" : b < 40 ? "${isEn ? "MEDIUM" : "中等"}" : "${isEn ? "LOW" : "安全"}";
        document.getElementById("riskOut").textContent = risk;
        document.getElementById("summaryNote").textContent = ev < 0
          ? "${isEn ? "Winner's curse active: winning at face estimate loses credits after fixed ops burn. Increase bid shading or buy signal audit." : "赢家诅咒生效：按最高估价直接出价在扣除固定开销后必然亏钱，需要加大折价系数或购买审计降噪。"}"
          : "${isEn ? "Disciplined bid shading keeps positive expected margin while your cash buffer absorbs 1-round settlement lag." : "理性的竞价折价守住了正期望净利，现金安全垫也能扛住 1 轮回款延迟。"}";
      }
      [sd, shade, buf].forEach(function (el) { el.addEventListener("input", render); });
      render();
    })();
  </script>
</body>
</html>`;
    return {
      html,
      instructions_zh: "调整估价噪声、竞价折价比例与现金安全垫，观察何时落入赢家诅咒、何时守住正期望净利。",
      instructions_en: "Tune signal noise, bid shading, and cash buffer to see when the winner's curse turns winning bids negative.",
    };
  }

  // Default: dilemma_payoff_matrix (for conundrums & debates)
  const html = `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${cspMeta}
  <title>${safeTitle}</title>
  <style>${baseCss}</style>
</head>
<body>
  <main class="lab">
    <span class="badge">${isEn ? "Interactive Dilemma Payoff Matrix" : "两难决策二阶后果沙盘"}</span>
    <h1>${safeTitle}</h1>
    <p class="sub">${safeTopic}</p>
    <div class="grid">
      <div class="ctrl">
        <label><span>${isEn ? "Cohort Size (Students)" : "覆盖总人数"}</span><strong id="popVal">400</strong></label>
        <input id="pop" type="range" min="100" max="1000" step="50" value="400">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Strictness / Flag Threshold (%)" : "系统拦截严格度 (%)"}</span><strong id="thrVal">65</strong></label>
        <input id="thr" type="range" min="10" max="95" value="65">
      </div>
      <div class="ctrl">
        <label><span>${isEn ? "Human Review Coverage (%)" : "真人复核覆盖率 (%)"}</span><strong id="revVal">80</strong></label>
        <input id="rev" type="range" min="0" max="100" step="10" value="80">
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="k">${isEn ? "False Flags / Week" : "每周误伤诚实人数"}</div><div class="v" id="fpOut">0</div></div>
      <div class="kpi"><div class="k">${isEn ? "Violations Caught" : "违规拦截率"}</div><div class="v" id="catchOut">0%</div></div>
      <div class="kpi"><div class="k">${isEn ? "Mentor Review Hours" : "导师复核耗时"}</div><div class="v" id="hrsOut">0h</div></div>
      <div class="kpi"><div class="k">${isEn ? "Trust Index" : "校园信任指数"}</div><div class="v" id="trustOut">0</div></div>
    </div>
    <div class="note" id="matrixNote"></div>
  </main>
  <script>
    (function () {
      var pop = document.getElementById("pop");
      var thr = document.getElementById("thr");
      var rev = document.getElementById("rev");
      function render() {
        var n = Number(pop.value);
        var s = Number(thr.value);
        var r = Number(rev.value);
        document.getElementById("popVal").textContent = String(n);
        document.getElementById("thrVal").textContent = s + "%";
        document.getElementById("revVal").textContent = r + "%";
        var rawFpRate = Math.max(0.005, (s / 100) * 0.08);
        var rawFp = Math.round(n * rawFpRate);
        var unreviewedFp = Math.round(rawFp * (1 - r / 100));
        var caught = Math.min(96, Math.round(25 + s * 0.78));
        var hours = Number(((rawFp * (r / 100) * 3) / 60).toFixed(1));
        var trust = Math.max(10, Math.min(99, Math.round(92 - unreviewedFp * 2.2 - (100 - caught) * 0.25)));
        document.getElementById("fpOut").textContent = String(unreviewedFp);
        document.getElementById("catchOut").textContent = caught + "%";
        document.getElementById("hrsOut").textContent = hours + "h";
        document.getElementById("trustOut").textContent = trust + "/100";
        document.getElementById("matrixNote").textContent = unreviewedFp >= 8
          ? "${isEn ? "Second-order alert: automated flags without human review erode trust rapidly even when catch rate looks high." : "二阶后果警报：缺少真人复核的高严格度拦截会迅速制造冤案，即便拦截率高也会摧毁信任。"}"
          : "${isEn ? "Balanced trade-off: watch whether mentor review hours stay sustainable at scale across the whole semester." : "相对平衡区间：请继续核查每周真人复核耗时在整学期里是否会让一线导师过载。"}";
      }
      [pop, thr, rev].forEach(function (el) { el.addEventListener("input", render); });
      render();
    })();
  </script>
</body>
</html>`;
  return {
    html,
    instructions_zh: "拖动人数规模、拦截严格度与真人复核覆盖率滑块，直观感受误伤人数、复核工时与系统信任之间的二阶权衡。",
    instructions_en: "Move cohort size, strictness, and human-review coverage sliders to observe trade-offs across false flags, staff hours, and trust.",
  };
}

function chooseExperimentKind(
  sourceType: ClassroomSourceType,
  topicText: string,
): SandboxExperimentKind {
  const lower = topicText.toLowerCase();
  if (/(grpo|ppo|rlvr|dapo|gspo|reinforcement|reward|advantage|后训练|强化学习)/.test(lower)) {
    return "rl_advantage_playground";
  }
  if (sourceType === "simulation" || /(auction|bullwhip|liquidity|bid|拍卖|流动性|牛鞭)/.test(lower)) {
    return "auction_strategy_lab";
  }
  if (
    sourceType === "case" ||
    /(pricing|margin|saas|wrapper|mrr|churn|ltv|opc|unit econ|定价|毛利|套壳|客单|现金流|留存)/.test(lower)
  ) {
    return "pricing_margin_simulator";
  }
  if (
    sourceType === "paper" ||
    sourceType === "lesson" ||
    /(transformer|attention|token|softmax|llm|embedding|rag|context|注意力|词元|大模型|温度)/.test(lower)
  ) {
    return "token_probability_playground";
  }
  return "dilemma_payoff_matrix";
}

// ==================== Blueprint -> 6-Scene Classroom Deck Builders ====================

interface NormalizedBlueprint {
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  core_tension_zh: string;
  core_tension_en: string;
  blocks: SlideVisualBlock[];
  spotlight_sequence: SpotlightStep[];
  dialogue_turns: ClassroomDialogueTurn[];
  scene3_mode: "stance_vote" | "concept_quiz";
  scene3_prompt_zh: string;
  scene3_prompt_en: string;
  stance_options?: StanceOption[];
  quiz_questions?: ConceptQuizQuestion[];
  steelman_prompt_zh: string;
  steelman_prompt_en: string;
  red_team_prompt_zh: string;
  red_team_prompt_en: string;
  fallacy_watch_ids: string[];
  synthesis: {
    diagnosis_zh: string[];
    diagnosis_en: string[];
    options_zh: string[];
    options_en: string[];
    quantitative_evidence_zh: string[];
    quantitative_evidence_en: string[];
    fatal_risks_zh: string[];
    fatal_risks_en: string[];
  };
}

function makeBlock(
  id: string,
  locale: SupportedLocale,
  headingZh: string,
  headingEn: string,
  bodyZh: string,
  bodyEn: string,
  box: { x: number; y: number; w: number; h: number },
  formulaOrMetric?: string,
  tag?: string,
): SlideVisualBlock {
  const hz = cleanText(headingZh);
  const he = cleanText(headingEn);
  const bz = cleanText(bodyZh);
  const be = cleanText(bodyEn);
  return {
    id,
    heading: pickLang(locale, hz, he),
    heading_zh: hz,
    heading_en: he,
    body: pickLang(locale, bz, be),
    body_zh: bz,
    body_en: be,
    ...(formulaOrMetric ? { formula_or_metric: cleanText(formulaOrMetric) } : {}),
    ...(tag ? { tag: cleanText(tag) } : {}),
    spotlight_box: box,
  };
}

function makeSpotlight(
  targetBlockId: string,
  speaker: ClassroomAgentId,
  locale: SupportedLocale,
  lineZh: string,
  lineEn: string,
): SpotlightStep {
  const lz = cleanText(lineZh);
  const le = cleanText(lineEn);
  return {
    target_block_id: targetBlockId,
    speaker,
    line_zh: lz,
    line_en: le,
    line: pickLang(locale, lz, le),
  };
}

function makeTurn(
  turnId: string,
  speaker: ClassroomAgentId,
  locale: SupportedLocale,
  intent: string,
  textZh: string,
  textEn: string,
  opts?: { referenced_fallacy_ids?: string[]; highlight_block_id?: string },
): ClassroomDialogueTurn {
  const agent = CLASSROOM_AGENTS[speaker];
  const tz = cleanText(textZh);
  const te = cleanText(textEn);
  return {
    turn_id: turnId,
    speaker,
    speaker_name_zh: agent.name_zh,
    speaker_name_en: agent.name_en,
    intent,
    text_zh: tz,
    text_en: te,
    text: pickLang(locale, tz, te),
    ...(opts?.referenced_fallacy_ids?.length ? { referenced_fallacy_ids: opts.referenced_fallacy_ids } : {}),
    ...(opts?.highlight_block_id ? { highlight_block_id: opts.highlight_block_id } : {}),
  };
}

function buildFromConundrum(raw: Record<string, unknown>, locale: SupportedLocale): NormalizedBlueprint {
  const titleZh = cleanText(raw.title_zh || raw.title || "两难案例研讨");
  const titleEn = cleanText(raw.title_en || raw.title || "Dilemma Seminar");
  const summaryZh = cleanText(raw.summary_zh || raw.summary || "");
  const summaryEn = cleanText(raw.summary_en || raw.summary || summaryZh);
  const storyZh = cleanText(raw.story_zh || raw.scenario || summaryZh);
  const storyEn = cleanText(raw.story_en || raw.scenario_en || summaryEn);
  const decisionZh = cleanText(raw.decision_prompt_zh || "如果你在决策席，你会选哪套方案并如何承担二阶代价？");
  const decisionEn = cleanText(raw.decision_prompt_en || "Which policy do you choose, and how do you absorb its second-order cost?");

  const rawOptions = Array.isArray(raw.options) ? (raw.options as Array<Record<string, unknown>>) : [];
  const options: StanceOption[] = rawOptions.slice(0, 4).map((o, idx) => {
    const id = cleanText(o.option_id || o.id || String.fromCharCode(65 + idx));
    const lzh = cleanText(o.label_zh || o.label || `方案 ${id}`);
    const len = cleanText(o.label_en || o.label || `Option ${id}`);
    return {
      option_id: id,
      label_zh: lzh,
      label_en: len,
      label: pickLang(locale, lzh, len),
      rationale_zh: cleanText(o.rationale_zh || o.rationale || ""),
      rationale_en: cleanText(o.rationale_en || o.rationale || ""),
      second_order_risk_zh: cleanText(o.second_order_risk_zh || o.second_order_risk || ""),
      second_order_risk_en: cleanText(o.second_order_risk_en || o.second_order_risk || ""),
    };
  });

  const seeds = (raw.ai_peer_debate_seeds || {}) as Record<string, Record<string, unknown>>;
  const emp = seeds.empiricist || {};
  const skep = seeds.skeptic || {};
  const followups = Array.isArray(raw.socratic_followups)
    ? (raw.socratic_followups as Array<Record<string, unknown>>)
    : [];
  const f1Zh = cleanText(followups[0]?.question_zh || "哪一种错误的长期伤害更难修复？");
  const f1En = cleanText(followups[0]?.question_en || "Which failure mode causes harder-to-repair harm over time?");

  const blocks: SlideVisualBlock[] = [
    makeBlock("blk-context", locale, "核心两难情境", "Core Dilemma Context", storyZh.slice(0, 220), storyEn.slice(0, 260), { x: 4, y: 8, w: 44, h: 40 }, undefined, "Context"),
    makeBlock("blk-tension", locale, "量化冲突指标", "Quantitative Tension", summaryZh, summaryEn, { x: 52, y: 8, w: 44, h: 40 }, "Catch vs False-Flag Trade-off", "Metrics"),
    makeBlock(
      "blk-options",
      locale,
      "四套备选规则",
      "Four Policy Options",
      options.map((o) => `${o.option_id}: ${o.label_zh}`).join(" | "),
      options.map((o) => `${o.option_id}: ${o.label_en}`).join(" | "),
      { x: 4, y: 54, w: 44, h: 40 },
      `${options.length} Options`,
      "Options",
    ),
    makeBlock(
      "blk-second-order",
      locale,
      "二阶后果与群体分布",
      "Second-Order Effects",
      f1Zh,
      f1En,
      { x: 52, y: 54, w: 44, h: 40 },
      "Second-Order Audit",
      "Risk",
    ),
  ];

  const spotlight_sequence: SpotlightStep[] = [
    makeSpotlight("blk-context", "teacher_phd", locale, `我们先锁定情境事实：${summaryZh}`, `Let us anchor on the scenario facts first: ${summaryEn}`),
    makeSpotlight("blk-tension", "peer_empiricist", locale, cleanText(emp.opening_zh || "先别凭感觉争论，先看基数、误差率和每周真实工时。"), cleanText(emp.opening_en || "Before debating values, calculate the base rate, error count, and weekly staff hours.")),
    makeSpotlight("blk-second-order", "peer_skeptic", locale, cleanText(skep.opening_zh || "每套方案都有隐藏的二阶反弹，警惕虚假两难（YC-02）！"), cleanText(skep.opening_en || "Every policy triggers second-order gaming. Watch out for False Dilemma (YC-02).")),
    makeSpotlight("blk-options", "teacher_phd", locale, "现在请聚焦四个选项，先完成匿名盲选，不要骑墙。", "Focus on the four options now and lock your blind initial stance with no fence-sitting."),
  ];

  const dialogue_turns: ClassroomDialogueTurn[] = [
    makeTurn("t1", "teacher_phd", locale, "frame_dilemma", `欢迎进入多角色研讨课。今天的核心问题是：${titleZh}。请先不要急着站队，先拆开背后的激励与误差成本。`, `Welcome to the multi-agent seminar on ${titleEn}. Before taking sides, let us unpack incentives and error costs.`, { highlight_block_id: "blk-context" }),
    makeTurn("t2", "peer_empiricist", locale, "empirical_opening", cleanText(emp.opening_zh || summaryZh), cleanText(emp.opening_en || summaryEn), { highlight_block_id: "blk-tension" }),
    makeTurn("t3", "peer_skeptic", locale, "contrarian_clash", `${cleanText(skep.opening_zh || "反对把问题简化成一禁了之。")} 如果只看到眼前合规而无视绕过行为，就会掉进虚假两难（YC-02）与滑坡谬误（YC-03）。`, `${cleanText(skep.opening_en || "Pushing back against oversimplified bans.")} Ignoring evasion and middle-ground designs risks False Dilemma (YC-02) and Slippery Slope (YC-03).`, { referenced_fallacy_ids: ["YC-02", "YC-03"], highlight_block_id: "blk-second-order" }),
    makeTurn("t4", "peer_empiricist", locale, "metric_challenge", cleanText(emp.challenge_zh || "请给出可量化的执行成本，每周要多耗费多少真人小时？"), cleanText(emp.challenge_en || "Show concrete execution math: how many human hours does your rule cost every week?"), { highlight_block_id: "blk-tension" }),
    makeTurn("t5", "peer_skeptic", locale, "steelman_demand", `${cleanText(skep.challenge_zh || "在反驳我的方案前，请先做 30 秒钢人化复述，不要打稻草人（YC-01）。")}`, `${cleanText(skep.challenge_en || "Before rebutting my stance, give a 30-second Steelman restatement so we avoid Straw Man (YC-01).")}`, { referenced_fallacy_ids: ["YC-01"], highlight_block_id: "blk-options" }),
    makeTurn("t6", "teacher_phd", locale, "socratic_prompt", `两位同伴把冲突拉开了。现在轮到你：${f1Zh}`, `Both peers exposed real tensions. Now it is your turn: ${f1En}`, { highlight_block_id: "blk-second-order" }),
  ];

  return {
    title_zh: titleZh,
    title_en: titleEn,
    summary_zh: summaryZh,
    summary_en: summaryEn,
    core_tension_zh: decisionZh,
    core_tension_en: decisionEn,
    blocks,
    spotlight_sequence,
    dialogue_turns,
    scene3_mode: "stance_vote",
    scene3_prompt_zh: decisionZh,
    scene3_prompt_en: decisionEn,
    stance_options: options,
    steelman_prompt_zh: "请用 30 秒钢人化复述与你立场相反的选项最强理由，再指出它最难消化的二阶代价。",
    steelman_prompt_en: "Spend 30 seconds steelmanning the strongest case for an opposing option before naming its toughest second-order cost.",
    red_team_prompt_zh: "假设你的方案上线 30 天后出现意料之外的绕过行为或公平争议，你会如何设定止损与修正闸门？",
    red_team_prompt_en: "Assume unexpected gaming or fairness backlash hits 30 days after launch. What correction gate do you trigger?",
    fallacy_watch_ids: ["YC-01", "YC-02", "YC-03", "YC-07"],
    synthesis: {
      diagnosis_zh: [summaryZh, "核心矛盾不是单一工具好坏，而是误报成本、执行负担与长期信任之间的权衡。"],
      diagnosis_en: [summaryEn, "The core dilemma balances false-positive harm, staff bandwidth, and durable institutional trust."],
      options_zh: options.map((o) => `${o.option_id}: ${o.label_zh}`),
      options_en: options.map((o) => `${o.option_id}: ${o.label_en}`),
      quantitative_evidence_zh: [
        cleanText(emp.opening_zh || "核算总样本基数与每周误报绝对人数，而非只看单一百分比。"),
        "对比纯自动判罚、真人复核工时与透明过程记录三类成本结构。",
      ],
      quantitative_evidence_en: [
        cleanText(emp.opening_en || "Compute absolute weekly false flags from the base rate instead of relying on headline percentages."),
        "Compare automated penalties, human review hours, and transparent process logs side by side.",
      ],
      fatal_risks_zh: options.slice(0, 3).map((o) => `${o.option_id} 风险: ${o.second_order_risk_zh}`),
      fatal_risks_en: options.slice(0, 3).map((o) => `${o.option_id} Risk: ${o.second_order_risk_en}`),
    },
  };
}

function buildFromCase(raw: Record<string, unknown>, locale: SupportedLocale): NormalizedBlueprint {
  const titleZh = cleanText(raw.title_zh || raw.title || "商业案例研讨");
  const titleEn = cleanText(raw.title_en || raw.title || "Field Case Seminar");
  const summaryZh = cleanText(raw.summary_zh || raw.summary || "");
  const summaryEn = cleanText(raw.summary_en || raw.summary || summaryZh);
  const narrativeZh = cleanText(raw.narrative_zh || raw.scenario || summaryZh);
  const narrativeEn = cleanText(raw.narrative_en || raw.scenario_en || summaryEn);
  const mondayZh = cleanText(raw.monday_morning_decision_zh || "周一早上 9 点，你会如何拍板并给出 90 天里程碑？");
  const mondayEn = cleanText(raw.monday_morning_decision_en || "At 9 AM Monday, what is your call and what 90-day gates prove it?");

  const exhibits = Array.isArray(raw.exhibits) ? (raw.exhibits as Array<Record<string, unknown>>) : [];
  const ex1 = exhibits[0] || {};
  const ex2 = exhibits[1] || {};
  const guide = (raw.board_synthesis_guide || raw.whiteboard_template || {}) as Record<string, string[]>;
  const mentorNotes = (raw.mentor_facilitation_notes || {}) as Record<string, unknown>;

  const guideOptsZh = Array.isArray(guide.options_zh) ? guide.options_zh : [];
  const guideOptsEn = Array.isArray(guide.options_en) ? guide.options_en : [];

  const stanceOptions: StanceOption[] = [
    {
      option_id: "A",
      label_zh: cleanText(guideOptsZh[0] || "方案 A: 聚焦单一高痛点垂直工作流重构并提价"),
      label_en: cleanText(guideOptsEn[0] || "Option A: Pivot sharply into one high-stakes vertical workflow at higher ARPU"),
      label: pickLang(locale, cleanText(guideOptsZh[0] || "方案 A: 聚焦单一高痛点垂直工作流重构并提价"), cleanText(guideOptsEn[0] || "Option A: Pivot sharply into one high-stakes vertical workflow at higher ARPU")),
      rationale_zh: "聚焦高切换成本与确定性规则护城河，跳出原生大模型免费吞噬半径。",
      rationale_en: "Builds high switching costs and deterministic rule moats outside foundation models' native feature radius.",
      second_order_risk_zh: "如果未先做 20+ 陌生客户实访，可能做成接不进客户现有表格与审批流的孤岛。",
      second_order_risk_en: "Without 20+ stranger workflow interviews, risks shipping an isolated tool disconnected from legacy exports.",
    },
    {
      option_id: "B",
      label_zh: cleanText(guideOptsZh[1] || "方案 B: 旧产品进入低维护现金牛模式，70% 精力孵化垂直新品牌"),
      label_en: cleanText(guideOptsEn[1] || "Option B: Harvest legacy consumer app on low maintenance while devoting 70% effort to vertical launch"),
      label: pickLang(locale, cleanText(guideOptsZh[1] || "方案 B: 旧产品进入低维护现金牛模式，70% 精力孵化垂直新品牌"), cleanText(guideOptsEn[1] || "Option B: Harvest legacy consumer app on low maintenance while devoting 70% effort to vertical launch")),
      rationale_zh: "用存量现金缓冲延长跑道，同时给新垂直产品争取 90 天实证窗口。",
      rationale_en: "Extends cash runway via legacy revenue while buying a 90-day validation window for the vertical spinout.",
      second_order_risk_zh: "小团队双线作战容易精力分裂，两边都做不深。",
      second_order_risk_en: "Split attention across two codebases can starve the new vertical of deep customer iteration.",
    },
    {
      option_id: "C",
      label_zh: cleanText(guideOptsZh[2] || "方案 C: 降价走量保住泛 C 端用户"),
      label_en: cleanText(guideOptsEn[2] || "Option C: Cut price aggressively to retain broad consumer volume"),
      label: pickLang(locale, cleanText(guideOptsZh[2] || "方案 C: 降价走量保住泛 C 端用户"), cleanText(guideOptsEn[2] || "Option C: Cut price aggressively to retain broad consumer volume")),
      rationale_zh: "短期可能减缓流失速度，维持表面活跃规模。",
      rationale_en: "May slow short-term churn optics and preserve top-line user counts briefly.",
      second_order_risk_zh: "依然打不过零元原生模型上传，且单客毛利崩塌加速现金耗尽。",
      second_order_risk_en: "Still loses to zero-dollar native uploads while destroying contribution margin and shortening runway.",
    },
    {
      option_id: "D",
      label_zh: "方案 D: 开源薄壳外壳并转型卖托管企业流水线与规则评测服务",
      label_en: "Option D: Open-source the wrapper core and sell managed compliance pipelines with audited evals",
      label: pickLang(locale, "方案 D: 开源薄壳外壳并转型卖托管企业流水线与规则评测服务", "Option D: Open-source the wrapper core and sell managed compliance pipelines with audited evals"),
      rationale_zh: "把流量获客交给开源社区，靠私有部署与合规审计交付收费。",
      rationale_en: "Turns open distribution into inbound leads for private deployment and audited compliance delivery.",
      second_order_risk_zh: "企业采购周期长达 6 到 9 个月，可能超过剩余 9 个月现金跑道。",
      second_order_risk_en: "Enterprise sales cycles of 6 to 9 months can outlast the remaining 9-month cash runway.",
    },
  ];

  const blocks: SlideVisualBlock[] = [
    makeBlock("blk-case-crisis", locale, "案例危机现场", "Case Crisis Snapshot", narrativeZh.slice(0, 220), narrativeEn.slice(0, 260), { x: 4, y: 8, w: 44, h: 40 }, "Runway: 9 Months", "Dossier"),
    makeBlock("blk-exhibit-1", locale, cleanText(ex1.title_zh || "关键经营指标对照"), cleanText(ex1.title_en || "Operating Metrics Exhibit"), cleanText(ex1.takeaway_zh || summaryZh), cleanText(ex1.takeaway_en || summaryEn), { x: 52, y: 8, w: 44, h: 40 }, "18% vs 0.8% Churn", "EX-1"),
    makeBlock("blk-exhibit-2", locale, cleanText(ex2.title_zh || "留存客户结构"), cleanText(ex2.title_en || "Retained Segment Signal"), cleanText(ex2.takeaway_zh || "高容错敏感场景决定真实留存。"), cleanText(ex2.takeaway_en || "High-stakes workflows drive durable retention."), { x: 4, y: 54, w: 44, h: 40 }, "43% High-Stakes Core", "EX-2"),
    makeBlock("blk-framework", locale, "抗吞噬护城河框架", "Anti-Absorption Moat", cleanText(mentorNotes.framework_takeaway_zh || "确定性规则引擎 + 外部系统集成 + 黄金评测留痕"), cleanText(mentorNotes.framework_takeaway_en || "Deterministic rules + system integration + audited domain evals"), { x: 52, y: 54, w: 44, h: 40 }, "3-Layer Moat", "Framework"),
  ];

  const spotlight_sequence: SpotlightStep[] = [
    makeSpotlight("blk-case-crisis", "teacher_phd", locale, cleanText(mentorNotes.cold_call_opening_zh || `直接进入周一清晨决策：${titleZh}。`), cleanText(mentorNotes.cold_call_opening_en || `Let us open with Monday morning reality on ${titleEn}.`)),
    makeSpotlight("blk-exhibit-1", "peer_empiricist", locale, `盯紧 EX-1 的硬数字：${cleanText(ex1.takeaway_zh || "月流失 18% 意味着平均寿命只剩 5.5 个月，继续买量就是漏桶倒水。")}`, `Look straight at EX-1 numbers: ${cleanText(ex1.takeaway_en || "18% monthly churn equals a 5.5-month lifespan; acquisition spend pours into a leaking bucket.")}`),
    makeSpotlight("blk-exhibit-2", "peer_empiricist", locale, `再看 EX-2 留存抽样：${cleanText(ex2.takeaway_zh || "留存老客已经暴露出最痛的垂直场景。")}`, `Now check EX-2 retention interviews: ${cleanText(ex2.takeaway_en || "Retained users already reveal the highest-pain vertical beachheads.")}`),
    makeSpotlight("blk-framework", "peer_skeptic", locale, "别被沉没成本（YC-12）绑架！过去写的通用摘要代码已经贬值，你敢不敢周一上午直接砍掉泛人群？", "Do not fall for Sunk Cost Fallacy (YC-12). Legacy wrapper code is already commoditized; will you actually cut generic positioning Monday morning?"),
  ];

  const dialogue_turns: ClassroomDialogueTurn[] = [
    makeTurn("t1", "teacher_phd", locale, "cold_call", cleanText(mentorNotes.cold_call_opening_zh || mondayZh), cleanText(mentorNotes.cold_call_opening_en || mondayEn), { highlight_block_id: "blk-case-crisis" }),
    makeTurn("t2", "peer_empiricist", locale, "unit_econ_audit", `从单位经济看，${cleanText(ex1.takeaway_zh || "高流失率已经击穿复购基本盘")}。只要聚焦高价值垂直场景，拿下 150 位 149 美元月付客户，MRR 就能回到 22,350 美元以上。`, `From unit economics, ${cleanText(ex1.takeaway_en || "high churn breaks payback.")} Closing 150 vertical buyers at 149 USD/month yields 22,350 USD MRR with sub-2% churn.`, { highlight_block_id: "blk-exhibit-1" }),
    makeTurn("t3", "peer_skeptic", locale, "pre_mortem_attack", "慢着，降价拼学生市场是死路，但盲目宣称转向垂直行业同样危险：如果只凭 2 个熟人就拍脑袋定方向，就是典型的仓促概括（YC-07），而且你舍不得放弃旧功能属于沉没成本（YC-12）！", "Hold on: slashing price loses to free native chat, yet pivoting blind is equally fatal. Picking a vertical off two friendly calls is Hasty Generalization (YC-07), while clinging to old code is Sunk Cost (YC-12).", { referenced_fallacy_ids: ["YC-07", "YC-12"], highlight_block_id: "blk-exhibit-2" }),
    makeTurn("t4", "peer_empiricist", locale, "evidence_gate", "我同意需要 90 天实证门禁：前 30 天必须做完 25 场陌生行业访谈并拿到 5 份带真实脏文档的试跑样本，否则立刻止损。", "Agreed on 90-day proof gates: run 25 stranger workflow interviews in 30 days and secure 5 real dirty-document trials or halt immediately.", { highlight_block_id: "blk-framework" }),
    makeTurn("t5", "teacher_phd", locale, "framework_synthesis", `请记住护城河三要素：${cleanText(mentorNotes.framework_takeaway_zh || "确定性规则、系统集成与可审计评测")}。下面请你亮明周一清晨的选择。`, `Keep the three durable defenses in mind: ${cleanText(mentorNotes.framework_takeaway_en || "deterministic rules, system integration, and audited evals")}. Lock your Monday morning decision next.`, { highlight_block_id: "blk-framework" }),
  ];

  return {
    title_zh: titleZh,
    title_en: titleEn,
    summary_zh: summaryZh,
    summary_en: summaryEn,
    core_tension_zh: mondayZh,
    core_tension_en: mondayEn,
    blocks,
    spotlight_sequence,
    dialogue_turns,
    scene3_mode: "stance_vote",
    scene3_prompt_zh: mondayZh,
    scene3_prompt_en: mondayEn,
    stance_options: stanceOptions,
    steelman_prompt_zh: "请用 30 秒钢人化复述你不赞成的那个战略选项在什么条件下反而会成立。",
    steelman_prompt_en: "Spend 30 seconds steelmanning the strongest conditions under which an opposing strategic option could work.",
    red_team_prompt_zh: "进入红蓝军 IC 答辩：假设 90 天后基础模型再次降价 80% 并上线新插件，你的方案哪一条数据证明它不会归零？",
    red_team_prompt_en: "Red-Team IC defense: if foundation models cut prices 80% and ship native plugins in 90 days, what measurable evidence proves your product survives?",
    fallacy_watch_ids: ["YC-07", "YC-08", "YC-11", "YC-12"],
    synthesis: {
      diagnosis_zh: (guide.diagnosis_zh || [summaryZh]).map(cleanText),
      diagnosis_en: (guide.diagnosis_en || [summaryEn]).map(cleanText),
      options_zh: (guide.options_zh || stanceOptions.map((o) => o.label_zh)).map(cleanText),
      options_en: (guide.options_en || stanceOptions.map((o) => o.label_en)).map(cleanText),
      quantitative_evidence_zh: (guide.quantitative_evidence_zh || [cleanText(ex1.takeaway_zh || "用真实留存与毛利数据校验证伪。")]).map(cleanText),
      quantitative_evidence_en: (guide.quantitative_evidence_en || [cleanText(ex1.takeaway_en || "Validate strategy using real churn and contribution margin.")]).map(cleanText),
      fatal_risks_zh: (guide.fatal_risks_zh || ["缺少陌生客户实访与高风险场景准确率门禁。"]).map(cleanText),
      fatal_risks_en: (guide.fatal_risks_en || ["Skipping stranger interviews and deterministic eval gates."]).map(cleanText),
    },
  };
}

function buildFromDebate(raw: Record<string, unknown>, locale: SupportedLocale): NormalizedBlueprint {
  const titleZh = cleanText(raw.title_zh || raw.title || "结构化辩论课");
  const titleEn = cleanText(raw.title_en || raw.title || "Structured Debate Classroom");
  const motionZh = cleanText(raw.motion_zh || raw.motion || titleZh);
  const motionEn = cleanText(raw.motion_en || raw.motion || titleEn);
  const summaryZh = cleanText(raw.context_zh || raw.summary_zh || raw.summary || motionZh);
  const summaryEn = cleanText(raw.context_en || raw.summary_en || raw.summary || motionEn);

  const proSeeds = Array.isArray(raw.pro_evidence_seeds) ? (raw.pro_evidence_seeds as Array<Record<string, string>>) : [];
  const conSeeds = Array.isArray(raw.con_evidence_seeds) ? (raw.con_evidence_seeds as Array<Record<string, string>>) : [];
  const traps = Array.isArray(raw.cross_exam_traps) ? (raw.cross_exam_traps as Array<Record<string, string>>) : [];
  const likelyFallacies = Array.isArray(raw.likely_fallacies)
    ? (raw.likely_fallacies as string[]).map(cleanText)
    : ["YC-01", "YC-02", "YC-03"];

  const pro1Zh = cleanText(proSeeds[0]?.zh || "及早纳入规范训练能培养真实世界的审查与验证习惯。");
  const pro1En = cleanText(proSeeds[0]?.en || "Structured early integration trains real-world audit and verification habits.");
  const con1Zh = cleanText(conSeeds[0]?.zh || "跳过独立排查阶段会造成表面流畅与底层基本功退化。");
  const con1En = cleanText(conSeeds[0]?.en || "Skipping solo debugging creates brittle surface fluency and deskilling.");
  const trap1Zh = cleanText(traps[0]?.question_zh || "在 1 位老师面对 45 位学生的现实约束下，方案如何低成本落地？");
  const trap1En = cleanText(traps[0]?.question_en || "With 1 teacher and 45 students, how does your rule stay enforceable at low cost?");

  const options: StanceOption[] = [
    {
      option_id: "A",
      label_zh: "强正方: 全面纳入日常作业，配合提示词日志与过程抽问考核",
      label_en: "Strong Affirmative: Integrate into daily assignments with prompt logs and process checks",
      label: pickLang(locale, "强正方: 全面纳入日常作业，配合提示词日志与过程抽问考核", "Strong Affirmative: Integrate into daily assignments with prompt logs and process checks"),
      rationale_zh: pro1Zh,
      rationale_en: pro1En,
      second_order_risk_zh: cleanText(conSeeds[1]?.zh || "一线教师批改与一对一抽查工时极易超载。"),
      second_order_risk_en: cleanText(conSeeds[1]?.en || "Teacher audit bandwidth saturates quickly in large classes."),
    },
    {
      option_id: "B",
      label_zh: "分龄分层混合方案: 基础技能纯手写达标后再解锁日常 AI 辅助",
      label_en: "Tiered Hybrid: Keep foundational drills tool-free, unlock AI once baseline checks pass",
      label: pickLang(locale, "分龄分层混合方案: 基础技能纯手写达标后再解锁日常 AI 辅助", "Tiered Hybrid: Keep foundational drills tool-free, unlock AI once baseline checks pass"),
      rationale_zh: "跳出非黑即白的虚假两难，按年级与达标门槛划清工具边界。",
      rationale_en: "Breaks False Dilemma by tying tool access to explicit mastery gates by age track.",
      second_order_risk_zh: "界定基础达标线需要额外评测设计与家校沟通成本。",
      second_order_risk_en: "Setting transparent mastery thresholds adds rubric and communication overhead.",
    },
    {
      option_id: "C",
      label_zh: "强反方: 日常基础作业禁用 AI，仅在独立实践课集中开放",
      label_en: "Strong Negative: Keep daily homework tool-free and open AI only in dedicated studio labs",
      label: pickLang(locale, "强反方: 日常基础作业禁用 AI，仅在独立实践课集中开放", "Strong Negative: Keep daily homework tool-free and open AI only in dedicated studio labs"),
      rationale_zh: con1Zh,
      rationale_en: con1En,
      second_order_risk_zh: cleanText(proSeeds[1]?.zh || "校外偷偷使用难以禁止，反而拉大隐性工具鸿沟。"),
      second_order_risk_en: cleanText(proSeeds[1]?.en || "Silent home usage persists and widens hidden access gaps."),
    },
    {
      option_id: "D",
      label_zh: "改写考核机制: 取消纯结果作业，改为课堂预测修改验证测试",
      label_en: "Redesign Grading: Replace take-home outputs with live predict-edit-verify comprehension tests",
      label: pickLang(locale, "改写考核机制: 取消纯结果作业，改为课堂预测修改验证测试", "Redesign Grading: Replace take-home outputs with live predict-edit-verify comprehension tests"),
      rationale_zh: cleanText(proSeeds[2]?.zh || "无论家里怎么写，课堂现场改变量预测测试都能一眼看穿真懂假懂。"),
      rationale_en: cleanText(proSeeds[2]?.en || "Live predict-edit-verify tests expose true comprehension regardless of home tooling."),
      second_order_risk_zh: "压缩讲授课时，需要重构整个题库与课堂节奏。",
      second_order_risk_en: "Consumes class time and requires rebuilding assessment banks.",
    },
  ];

  const blocks: SlideVisualBlock[] = [
    makeBlock("blk-motion", locale, "正式辩题", "Formal Motion", motionZh, motionEn, { x: 4, y: 8, w: 44, h: 40 }, String(raw.debate_format || "karl_popper"), "Motion"),
    makeBlock("blk-pro", locale, "正方核心论据", "Affirmative Evidence", pro1Zh, pro1En, { x: 52, y: 8, w: 44, h: 40 }, `${proSeeds.length || 3} Pro Seeds`, "Pro"),
    makeBlock("blk-con", locale, "反方核心论据", "Negative Evidence", con1Zh, con1En, { x: 4, y: 54, w: 44, h: 40 }, `${conSeeds.length || 3} Con Seeds`, "Con"),
    makeBlock("blk-trap", locale, "质询陷阱与黄牌预警", "Cross-Exam Trap & Fallacy Watch", trap1Zh, trap1En, { x: 52, y: 54, w: 44, h: 40 }, `Watch: ${likelyFallacies.join(", ")}`, "Guardrail"),
  ];

  const spotlight_sequence: SpotlightStep[] = [
    makeSpotlight("blk-motion", "teacher_phd", locale, `本场结构化辩论题为：${motionZh}。所有反驳前必须遵守 30 秒钢人化规则。`, `Today's formal motion: ${motionEn}. Every rebuttal must follow the 30-second Steelman rule.`),
    makeSpotlight("blk-pro", "peer_empiricist", locale, `正方最有实证基础的论点是：${pro1Zh}`, `The strongest empirical case for Affirmative: ${pro1En}`),
    makeSpotlight("blk-con", "peer_skeptic", locale, `反方必须盯紧执行瓶颈：${con1Zh} 同时警惕高频谬误 ${likelyFallacies.join(" / ")}。`, `Opposition presses the real bottleneck: ${con1En} Watch for ${likelyFallacies.join(" / ")}.`),
    makeSpotlight("blk-trap", "teacher_phd", locale, `请直面质询深水区：${trap1Zh}`, `Face the hardest cross-exam question directly: ${trap1En}`),
  ];

  const dialogue_turns: ClassroomDialogueTurn[] = [
    makeTurn("t1", "teacher_phd", locale, "set_house_rules", `开启辩论课堂：${titleZh}。本场启用 Van Cleave CC-BY 逻辑谬误黄牌与 30 秒钢人化反转规则。`, `Opening debate studio on ${titleEn}. Van Cleave CC-BY fallacy yellow cards and the 30-second Steelman Flip are live.`, { highlight_block_id: "blk-motion" }),
    makeTurn("t2", "peer_empiricist", locale, "pro_case", `${pro1Zh} ${cleanText(proSeeds[1]?.zh || "")}`, `${pro1En} ${cleanText(proSeeds[1]?.en || "")}`, { highlight_block_id: "blk-pro" }),
    makeTurn("t3", "peer_skeptic", locale, "con_clash", `${con1Zh} 别掉进虚假两难（YC-02）或滑坡谬误（YC-03）：请回答 1 位老师面对 45 个学生时到底怎么低成本核验？`, `${con1En} Avoid False Dilemma (YC-02) and Slippery Slope (YC-03): how does 1 teacher verify 45 students nightly at low cost?`, { referenced_fallacy_ids: likelyFallacies, highlight_block_id: "blk-con" }),
    makeTurn("t4", "peer_empiricist", locale, "hybrid_test", `实测办法是用 5 分钟课堂边界改写题代替逐人面试，既验证理解又控制教师工时。`, `Empirical fix: replace individual interviews with 5-minute predict-edit-verify edge checks to verify understanding within teacher hours.`, { highlight_block_id: "blk-trap" }),
    makeTurn("t5", "teacher_phd", locale, "cross_exam_handoff", `现在把话筒交给你：先完成初始盲选，随后进入 30 秒钢人化反转挑战。`, `Handing you the mic: lock your blind initial stance, then step into the 30-second Steelman Flip challenge.`, { highlight_block_id: "blk-trap" }),
  ];

  return {
    title_zh: titleZh,
    title_en: titleEn,
    summary_zh: summaryZh,
    summary_en: summaryEn,
    core_tension_zh: motionZh,
    core_tension_en: motionEn,
    blocks,
    spotlight_sequence,
    dialogue_turns,
    scene3_mode: "stance_vote",
    scene3_prompt_zh: `针对辩题「${titleZh}」，先锁定你的初始立场：`,
    scene3_prompt_en: `Lock your blind initial stance on "${titleEn}":`,
    stance_options: options,
    steelman_prompt_zh: cleanText(raw.steelman_flip_prompt_zh || "请用 30 秒站在对方立场，给出对方最有力的一条机制论证。"),
    steelman_prompt_en: cleanText(raw.steelman_flip_prompt_en || "Spend 30 seconds arguing your opponent's strongest causal mechanism."),
    red_team_prompt_zh: trap1Zh,
    red_team_prompt_en: trap1En,
    fallacy_watch_ids: likelyFallacies,
    synthesis: {
      diagnosis_zh: [summaryZh, "核心分歧在于合意困难基本功与真实工程审查能力之间的阶段划分。"],
      diagnosis_en: [summaryEn, "Core clash sits between desirable-difficulty fundamentals and real-world human-AI code auditing."],
      options_zh: options.map((o) => `${o.option_id}: ${o.label_zh}`),
      options_en: options.map((o) => `${o.option_id}: ${o.label_en}`),
      quantitative_evidence_zh: [pro1Zh, con1Zh],
      quantitative_evidence_en: [pro1En, con1En],
      fatal_risks_zh: traps.map((t) => cleanText(t.weak_answer_trap_zh || t.question_zh)).filter(Boolean).slice(0, 3),
      fatal_risks_en: traps.map((t) => cleanText(t.weak_answer_trap_en || t.question_en)).filter(Boolean).slice(0, 3),
    },
  };
}

function buildFromPaper(raw: Record<string, unknown>, locale: SupportedLocale): NormalizedBlueprint {
  const titleZh = cleanText(raw.title_zh || raw.title || "前沿论文精读课");
  const titleEn = cleanText(raw.title_en || raw.title || "Paper Teardown Seminar");
  const summaryZh = cleanText(raw.summary_zh || raw.summary || "");
  const summaryEn = cleanText(raw.summary_en || raw.summary || summaryZh);
  const citation = cleanText(raw.paper_citation || "Primary Research Paper");
  const hypZh = cleanText(raw.core_hypothesis_zh || summaryZh);
  const hypEn = cleanText(raw.core_hypothesis_en || summaryEn);

  const passes = (raw.three_pass_checkpoints || {}) as Record<string, Record<string, string>>;
  const p1 = passes.pass_1_birdseye || {};
  const p2 = passes.pass_2_methods_and_math || {};
  const p3 = passes.pass_3_reconstruct_and_critique || {};
  const ablations = Array.isArray(raw.ablation_audit_questions)
    ? (raw.ablation_audit_questions as Array<Record<string, string>>)
    : [];
  const opc = (raw.consumer_gpu_and_opc_adaptation || {}) as Record<string, string>;

  const blocks: SlideVisualBlock[] = [
    makeBlock("blk-hypothesis", locale, "核心假设与突破", "Core Hypothesis", hypZh, hypEn, { x: 4, y: 8, w: 44, h: 40 }, citation, "Pass 1"),
    makeBlock("blk-math", locale, "核心数学与机制", "Methods & Math", cleanText(p2.checkpoint_zh || p2.focus_zh || summaryZh), cleanText(p2.checkpoint_en || p2.focus_en || summaryEn), { x: 52, y: 8, w: 44, h: 40 }, "Attention(Q,K,V)=softmax(QK^T/sqrt(d_k))V", "Pass 2"),
    makeBlock("blk-critique", locale, "消融审视与架构演进", "Ablation & Modern Audit", cleanText(p3.checkpoint_zh || p3.focus_zh || "对比原论文与现代架构的边界演进。"), cleanText(p3.checkpoint_en || p3.focus_en || "Audit which original design choices evolved in modern systems."), { x: 4, y: 54, w: 44, h: 40 }, "O(n^2) Context Boundary", "Pass 3"),
    makeBlock("blk-opc", locale, "单卡复现与产品落地", "Single-GPU & Product Takeaway", cleanText(opc.opc_product_takeaway_zh || "用第一性原理指导推理延迟与成本优化。"), cleanText(opc.opc_product_takeaway_en || "Translate architecture math into real latency and API cost controls."), { x: 52, y: 54, w: 44, h: 40 }, "KV Cache & Prefix Reuse", "Practice"),
  ];

  const spotlight_sequence: SpotlightStep[] = [
    makeSpotlight("blk-hypothesis", "teacher_phd", locale, `今天按三遍精读法拆解 ${citation}：${hypZh}`, `Today we run a three-pass teardown of ${citation}: ${hypEn}`),
    makeSpotlight("blk-math", "peer_empiricist", locale, `第二遍必须手算关键公式：${cleanText(p2.checkpoint_zh || "验证缩放因子如何防止梯度消失。")}`, `Pass 2 requires deriving the math by hand: ${cleanText(p2.checkpoint_en || "Verify how scaling prevents gradient saturation.")}`),
    makeSpotlight("blk-critique", "peer_skeptic", locale, `不要把经典论文当教条（YC-05 诉诸权威）！${cleanText(ablations[1]?.question_zh || "当上下文拉长到 128K 时，原论文的哪条复杂度优势会反转？")}`, `Never treat classic papers as dogma (YC-05). ${cleanText(ablations[1]?.question_en || "Which complexity advantage flips when context reaches 128K tokens?")}`),
    makeSpotlight("blk-opc", "teacher_phd", locale, `最后把论文落回工程与商业：${cleanText(opc.opc_product_takeaway_zh || "理解底层复杂度才能管住首字延迟与账单。")}`, `Connect the math back to engineering and unit cost: ${cleanText(opc.opc_product_takeaway_en || "Complexity math governs TTFT and token COGS.")}`),
  ];

  const dialogue_turns: ClassroomDialogueTurn[] = [
    makeTurn("t1", "teacher_phd", locale, "pass1_frame", `我们从第一遍鸟瞰开始：${cleanText(p1.checkpoint_zh || hypZh)}`, `Starting with Pass 1 bird's-eye scan: ${cleanText(p1.checkpoint_en || hypEn)}`, { highlight_block_id: "blk-hypothesis" }),
    makeTurn("t2", "peer_empiricist", locale, "math_verification", `做实验验证最实在：在 d_k = 64 时若不除以 sqrt(d_k)=8，点积方差会扩大 64 倍，把 Softmax 推入极平缓饱和区导致梯度几乎归零。`, `Run the numbers directly: at d_k = 64, omitting 1/sqrt(d_k) inflates dot-product variance 64x, pushing Softmax into saturation where gradients vanish.`, { highlight_block_id: "blk-math" }),
    makeTurn("t3", "peer_skeptic", locale, "ablation_attack", `可是别陷入诉诸权威（YC-05）：${cleanText(ablations[0]?.question_zh || "头数越多并不一定越好")}，而且 128K 长上下文下 O(n^2) 显存成本会把朴素实现拖垮。`, `Watch out for Appeal to Authority (YC-05): ${cleanText(ablations[0]?.question_en || "more heads can hurt quality")}, and naive O(n^2) memory breaks down at 128K context.`, { referenced_fallacy_ids: ["YC-05", "YC-08"], highlight_block_id: "blk-critique" }),
    makeTurn("t4", "peer_empiricist", locale, "repro_bridge", `单卡实测就能看清：${cleanText(opc.single_gpu_repro_zh || "用约 250 行最小代码加 RoPE/RMSNorm 即可 15 分钟复现收敛曲线。")}`, `Verify on one GPU: ${cleanText(opc.single_gpu_repro_en || "A minimal ~250-line PyTorch Transformer with RoPE and RMSNorm shows clean loss decay in 15 minutes.")}`, { highlight_block_id: "blk-opc" }),
    makeTurn("t5", "teacher_phd", locale, "concept_check_bridge", "先通过 2 道机制自测题，再去互动沙盘里亲手调温度和维度观察变化。", "Pass two mechanism check questions next, then test temperature and scaling live in the sandbox.", { highlight_block_id: "blk-math" }),
  ];

  const quiz_questions: ConceptQuizQuestion[] = [
    {
      id: "q1",
      prompt_zh: "在缩放点积注意力中，为什么要将 QK^T 除以 sqrt(d_k)？",
      prompt_en: "In scaled dot-product attention, why divide QK^T by sqrt(d_k)?",
      prompt: pickLang(locale, "在缩放点积注意力中，为什么要将 QK^T 除以 sqrt(d_k)？", "In scaled dot-product attention, why divide QK^T by sqrt(d_k)?"),
      options: [
        { id: "A", text_zh: "把点积方差稳定在量级 1，防止 Softmax 饱和导致梯度消失", text_en: "Keep dot-product variance near 1 so Softmax does not saturate and vanish gradients", text: pickLang(locale, "把点积方差稳定在量级 1，防止 Softmax 饱和导致梯度消失", "Keep dot-product variance near 1 so Softmax does not saturate and vanish gradients") },
        { id: "B", text_zh: "把注意力复杂度从 O(n^2) 降成 O(n)", text_en: "Reduce attention time complexity from O(n^2) to O(n)", text: pickLang(locale, "把注意力复杂度从 O(n^2) 降成 O(n)", "Reduce attention time complexity from O(n^2) to O(n)") },
        { id: "C", text_zh: "完全替代位置编码", text_en: "Eliminate the need for positional encoding", text: pickLang(locale, "完全替代位置编码", "Eliminate the need for positional encoding") },
      ],
      correct_option_id: "A",
      explanation_zh: "独立标准分布向量做 d_k 维点积时方差为 d_k，除以 sqrt(d_k) 才能稳住 Softmax 梯度。",
      explanation_en: "A d_k-dimensional dot product of unit-variance vectors has variance d_k; dividing by sqrt(d_k) keeps gradients healthy.",
      explanation: pickLang(locale, "独立标准分布向量做 d_k 维点积时方差为 d_k，除以 sqrt(d_k) 才能稳住 Softmax 梯度。", "A d_k-dimensional dot product of unit-variance vectors has variance d_k; dividing by sqrt(d_k) keeps gradients healthy."),
    },
    {
      id: "q2",
      prompt_zh: "当业务 Agent 一次性塞入 128K 原始日志时，哪项瓶颈会直接放大首字延迟与成本？",
      prompt_en: "When an agent stuffs 128K raw log tokens into every call, which bottleneck directly inflates TTFT and cost?",
      prompt: pickLang(locale, "当业务 Agent 一次性塞入 128K 原始日志时，哪项瓶颈会直接放大首字延迟与成本？", "When an agent stuffs 128K raw log tokens into every call, which bottleneck directly inflates TTFT and cost?"),
      options: [
        { id: "A", text_zh: "自注意力 O(n^2) 预填充计算与线性膨胀的 KV Cache 显存占用", text_en: "O(n^2) prefill attention compute and growing KV cache memory bandwidth", text: pickLang(locale, "自注意力 O(n^2) 预填充计算与线性膨胀的 KV Cache 显存占用", "O(n^2) prefill attention compute and growing KV cache memory bandwidth") },
        { id: "B", text_zh: "词表大小突然翻倍", text_en: "Vocabulary size doubling dynamically at inference", text: pickLang(locale, "词表大小突然翻倍", "Vocabulary size doubling dynamically at inference") },
        { id: "C", text_zh: "温度参数必须设为 0", text_en: "Temperature being forced to zero", text: pickLang(locale, "温度参数必须设为 0", "Temperature being forced to zero") },
      ],
      correct_option_id: "A",
      explanation_zh: "长序列下 n >> d 让注意力计算和 KV Cache 成为核心瓶颈，因此工程中需要前缀缓存与上下文压缩。",
      explanation_en: "When n >> d, attention prefill and KV cache dominate latency and bills, motivating prefix caching and context compaction.",
      explanation: pickLang(locale, "长序列下 n >> d 让注意力计算和 KV Cache 成为核心瓶颈，因此工程中需要前缀缓存与上下文压缩。", "When n >> d, attention prefill and KV cache dominate latency and bills, motivating prefix caching and context compaction."),
    },
  ];

  return {
    title_zh: titleZh,
    title_en: titleEn,
    summary_zh: summaryZh,
    summary_en: summaryEn,
    core_tension_zh: cleanText(ablations[1]?.question_zh || "并行吞吐红利与 O(n^2) 长上下文成本如何平衡？"),
    core_tension_en: cleanText(ablations[1]?.question_en || "How do we balance parallel throughput against O(n^2) long-context cost?"),
    blocks,
    spotlight_sequence,
    dialogue_turns,
    scene3_mode: "concept_quiz",
    scene3_prompt_zh: "完成 2 道核心机制检查题，验证你真的读懂公式而非背诵结论：",
    scene3_prompt_en: "Complete 2 mechanism checks to prove you understand the math rather than memorizing slogans:",
    quiz_questions,
    steelman_prompt_zh: "请用 30 秒钢人化解释：在今天主流 Decoder-only 大模型之外，为什么原论文的 Encoder-Decoder 或线性状态空间模型仍有不可替代的场景？",
    steelman_prompt_en: "Spend 30 seconds steelmanning why Encoder-Decoder or linear-time state-space architectures still beat standard Decoder-only models in specific workloads.",
    red_team_prompt_zh: "面对产品团队要求无上限塞入全量历史文档，你会如何用论文复杂度公式说服他们改用检索与压缩？",
    red_team_prompt_en: "When a product team demands stuffing unlimited raw history into every prompt, use the paper's complexity math to defend retrieval and compaction.",
    fallacy_watch_ids: ["YC-05", "YC-06", "YC-08", "YC-10"],
    synthesis: {
      diagnosis_zh: [hypZh, cleanText(p3.focus_zh || "2017 原设计已演进为 Pre-Norm + RMSNorm + RoPE + GQA。")],
      diagnosis_en: [hypEn, cleanText(p3.focus_en || "2017 design evolved into Pre-Norm, RMSNorm, RoPE, and GQA.")],
      options_zh: [
        "工程落地方案 1: 前缀缓存 + 上下文摘要压缩控制首字延迟",
        "工程落地方案 2: 单卡复现最小架构做消融实验",
      ],
      options_en: [
        "Engineering Option 1: Prefix caching plus context compaction to control TTFT",
        "Engineering Option 2: Reproduce minimal architecture on one GPU to verify ablations",
      ],
      quantitative_evidence_zh: [
        "自注意力任意两词元路径长度为 O(1)，优于 RNN 的 O(n)。",
        "序列长度 n 增至 128K 时，O(n^2) 注意力主导预填充算力与显存成本。",
      ],
      quantitative_evidence_en: [
        "Self-attention connects any two tokens in O(1) path length versus O(n) for RNNs.",
        "At 128K sequence length, O(n^2) attention dominates prefill compute and KV memory cost.",
      ],
      fatal_risks_zh: [
        "忽略 d_k 缩放或盲目堆多头导致低秩表达瓶颈。",
        "在业务 Agent 中无节制塞入上下文导致毛利与首字延迟失控。",
      ],
      fatal_risks_en: [
        "Omitting d_k scaling or over-splitting heads into low-rank bottlenecks.",
        "Stuffing uncompacted context into production agents, blowing up TTFT and unit COGS.",
      ],
    },
  };
}

function buildFromSimulationOrLessonOrCustom(params: {
  raw: Record<string, unknown> | null;
  sourceType: ClassroomSourceType;
  topic: string;
  pastedMaterial?: string;
  locale: SupportedLocale;
}): NormalizedBlueprint {
  const { raw, sourceType, topic, pastedMaterial, locale } = params;
  const rawTitleZh = cleanText(raw?.title_zh || raw?.title || topic || "多智能体沉浸课堂");
  const rawTitleEn = cleanText(raw?.title_en || raw?.title || topic || "Multi-Agent Immersive Classroom");
  const combinedLower = `${topic} ${rawTitleZh} ${rawTitleEn} ${pastedMaterial || ""}`.toLowerCase();

  // Specialized high-craft offline blueprint for GRPO vs PPO (and RLVR topics)
  if (/(grpo|ppo|rlvr|dapo|gspo)/.test(combinedLower) && !raw) {
    const titleZh = /[\u4e00-\u9fa5]/.test(topic) ? cleanText(topic) : `GRPO 与 PPO 核心机制对比：${cleanText(topic)}`;
    const titleEn = cleanText(topic || "How Does GRPO Differ From PPO?");
    const summaryZh = "拆解 Group Relative Policy Optimization（GRPO）如何用同题组内相对优势替代 PPO 独立 Critic 价值网络，以及由此带来的显存节省与零方差边界风险。";
    const summaryEn = "Dissects how Group Relative Policy Optimization (GRPO) replaces PPO's separate Critic value network with intra-group normalized advantages, cutting memory overhead while introducing group-variance edge cases.";

    const blocks: SlideVisualBlock[] = [
      makeBlock("blk-critic", locale, "架构分水岭: 有 Critic vs 无 Critic", "Architecture Split: Critic vs Critic-Free", "PPO 需要训练与策略同等量级的 Value/Critic 网络来估计基线；GRPO 直接对同一提示采样 G 条输出，用组内均值当基线。", "PPO trains a full-size Value/Critic network to estimate baselines; GRPO samples G rollouts per prompt and uses the group mean as its baseline.", { x: 4, y: 8, w: 44, h: 40 }, "Critic VRAM: PPO ~2x vs GRPO 0", "Architecture"),
      makeBlock("blk-advantage", locale, "优势函数公式对比", "Advantage Estimator Formula", "PPO 使用广义优势估计 GAE 依赖逐词元价值预测；GRPO 计算组内标准化优势 A_i = (r_i - mean(r)) / std(r)，同一回答所有词元共享 A_i。", "PPO relies on token-level GAE from a learned Critic; GRPO computes group-normalized A_i = (r_i - mean(r)) / std(r) shared across tokens of rollout i.", { x: 52, y: 8, w: 44, h: 40 }, "A_i = (r_i - mean) / std", "Math"),
      makeBlock("blk-rlvr", locale, "可验证奖励与推理涌现", "RLVR & Reasoning Emergence", "在数学与代码等确定性验证场景（RLVR）中，结果奖励清晰客观，GRPO 能以更低显存稳定放大长链自我校验行为。", "With deterministic math and code verifiers (RLVR), verifiable outcome rewards let GRPO scale reasoning chains cleanly with far lower memory.", { x: 4, y: 54, w: 44, h: 40 }, "Verifiable Reward in {0, 1}", "RLVR"),
      makeBlock("blk-failure", locale, "隐藏失真与 DAPO 改进", "Failure Modes & DAPO Fixes", "若组内 G 条样本全对或全错，std(r)=0 导致梯度归零；此外原生 GRPO 存在回答长度偏差与裁剪不对称风险。", "When all G rollouts score identically, std(r)=0 kills gradient signal; vanilla GRPO can also suffer verbosity bias and asymmetric clipping.", { x: 52, y: 54, w: 44, h: 40 }, "std(r)=0 -> A_i=0", "Risk"),
    ];

    const spotlight_sequence: SpotlightStep[] = [
      makeSpotlight("blk-critic", "teacher_phd", locale, "先抓第一性原理：PPO 和 GRPO 最大的区别在于如何计算基线（Baseline），从而决定是否需要单独养一个庞大 Critic 网络。", "Start from first principles: PPO and GRPO diverge on how they estimate the baseline, which decides whether you pay for a full Critic model."),
      makeSpotlight("blk-advantage", "peer_empiricist", locale, "算一笔真实显存账：在 7B 模型上跑 PPO，Actor 加 Critic 加 Ref 加 Reward 四模型常把单机显存打满；GRPO 省掉 Critic 直接砍掉近一半训练显存。", "Look at real VRAM math: PPO holds Actor, Critic, Reference, and Reward models in memory; dropping the Critic in GRPO cuts training memory nearly in half."),
      makeSpotlight("blk-failure", "peer_skeptic", locale, "别听风就是雨（YC-05 诉诸流行）！GRPO 省掉 Critic 换来的是方差敏感：题目太难全 0 分或太简单全 1 分时，组内优势直接归零白烧采样算力。", "Skip the hype (YC-05). Dropping the Critic trades VRAM for variance sensitivity: when a prompt yields all 0s or all 1s, GRPO advantages vanish and waste rollout compute."),
      makeSpotlight("blk-rlvr", "teacher_phd", locale, "所以选择算法不是站队，而是看奖励是否可确定性验证、采样预算是否撑得起 G 条 rollout。", "Algorithm choice is never dogma: check whether rewards are deterministically verifiable and whether rollout compute fits your budget."),
    ];

    const dialogue_turns: ClassroomDialogueTurn[] = [
      makeTurn("t1", "teacher_phd", locale, "first_principles", `今天拆解高频前沿问题：${titleZh}。先别背结论，先比较两者的基线估计机制。`, `Today we dissect ${titleEn}. Skip memorized slogans and compare baseline estimation first.`, { highlight_block_id: "blk-critic" }),
      makeTurn("t2", "peer_empiricist", locale, "memory_and_throughput", "工程实测最直观：PPO 必须同步更新独立的 Critic 价值头来算每个 token 的 GAE，显存与超参调优成本都很重；GRPO 直接用同题 8 到 16 条采样奖励的均值与标准差做归一化。", "Benchmarks make it clear: PPO updates a separate Critic value head for per-token GAE, adding heavy VRAM and tuning overhead, whereas GRPO normalizes rewards across 8 to 16 rollouts per prompt.", { highlight_block_id: "blk-advantage" }),
      makeTurn("t3", "peer_skeptic", locale, "variance_challenge", "但我必须泼冷水：别因为大家都在夸 GRPO 就忽略代价（YC-05）！GRPO 每题要生成 G 倍 token，采样耗时上升；而且一旦验证器有格式漏洞，模型立刻学会刷分作弊，组内全对全错时还会零方差停滞。", "Pushback here: do not fall for Appeal to Popularity (YC-05). GRPO multiplies rollout generation by Gx, invites reward hacking if the verifier is loose, and stalls whenever group variance hits zero.", { referenced_fallacy_ids: ["YC-05", "YC-02"], highlight_block_id: "blk-failure" }),
      makeTurn("t4", "peer_empiricist", locale, "dapo_counter", "确实如此，这也是为什么 2025 至 2026 的工程实践常配合动态采样过滤全 0 全 1 题、Clip-Higher 以及 Token 级损失加权（如 DAPO）来修补 GRPO 的长度与熵崩塌问题。", "Fair point, which is why modern pipelines pair GRPO with dynamic sampling that drops all-0/all-1 groups, Clip-Higher, and token-level loss scaling as in DAPO.", { highlight_block_id: "blk-rlvr" }),
      makeTurn("t5", "teacher_phd", locale, "synthesis_cue", "请先做两道核心概念题，再进入 Scene 4 沙盘亲手调节 4 条采样奖励触发零方差边界。", "Test your grasp with 2 concept checks next, then trigger zero-variance collapse yourself inside the Scene 4 sandbox.", { highlight_block_id: "blk-advantage" }),
    ];

    const quiz_questions: ConceptQuizQuestion[] = [
      {
        id: "q1",
        prompt_zh: "GRPO 相比标准 PPO 显著节省显存的核心原因是什么？",
        prompt_en: "What is the primary architectural reason GRPO saves substantial GPU memory compared to standard PPO?",
        prompt: pickLang(locale, "GRPO 相比标准 PPO 显著节省显存的核心原因是什么？", "What is the primary architectural reason GRPO saves substantial GPU memory compared to standard PPO?"),
        options: [
          { id: "A", text_zh: "移除了独立的 Critic 价值网络，改用同题组内采样奖励均值作为基线", text_en: "It removes the separate Critic value network and uses the intra-group mean reward as baseline", text: pickLang(locale, "移除了独立的 Critic 价值网络，改用同题组内采样奖励均值作为基线", "It removes the separate Critic value network and uses the intra-group mean reward as baseline") },
          { id: "B", text_zh: "完全取消了策略比率裁剪与 KL 正则约束", text_en: "It completely removes policy ratio clipping and KL regularization", text: pickLang(locale, "完全取消了策略比率裁剪与 KL 正则约束", "It completely removes policy ratio clipping and KL regularization") },
          { id: "C", text_zh: "每道题只需要采样 1 条输出即可更新", text_en: "It requires only 1 rollout per prompt", text: pickLang(locale, "每道题只需要采样 1 条输出即可更新", "It requires only 1 rollout per prompt") },
        ],
        correct_option_id: "A",
        explanation_zh: "GRPO 依然保留 PPO 风格的裁剪目标，但省去了参数量与策略模型相当的 Critic 网络。",
        explanation_en: "GRPO keeps PPO-style clipped updates while eliminating the full-size Critic value model via group baselines.",
        explanation: pickLang(locale, "GRPO 依然保留 PPO 风格的裁剪目标，但省去了参数量与策略模型相当的 Critic 网络。", "GRPO keeps PPO-style clipped updates while eliminating the full-size Critic value model via group baselines."),
      },
      {
        id: "q2",
        prompt_zh: "当某道训练题的 G 条采样在验证器上全部得 0 分时，原生 GRPO 会出现什么现象？",
        prompt_en: "When all G rollouts for a training prompt score 0 on the verifier, what happens in vanilla GRPO?",
        prompt: pickLang(locale, "当某道训练题的 G 条采样在验证器上全部得 0 分时，原生 GRPO 会出现什么现象？", "When all G rollouts for a training prompt score 0 on the verifier, what happens in vanilla GRPO?"),
        options: [
          { id: "A", text_zh: "组内标准差为 0，所有样本相对优势归零，该组不产生有效策略梯度", text_en: "Group std is 0, all relative advantages collapse to 0, yielding zero useful policy gradient", text: pickLang(locale, "组内标准差为 0，所有样本相对优势归零，该组不产生有效策略梯度", "Group std is 0, all relative advantages collapse to 0, yielding zero useful policy gradient") },
          { id: "B", text_zh: "自动切换回监督微调 SFT 损失", text_en: "It automatically switches to supervised fine-tuning loss", text: pickLang(locale, "自动切换回监督微调 SFT 损失", "It automatically switches to supervised fine-tuning loss") },
          { id: "C", text_zh: "学习率自动翻倍", text_en: "The learning rate doubles automatically", text: pickLang(locale, "学习率自动翻倍", "The learning rate doubles automatically") },
        ],
        correct_option_id: "A",
        explanation_zh: "当组内奖励没有差异时，(r_i - mean) 恒为 0，需要通过难度筛选或动态采样补充有效对比样本。",
        explanation_en: "Without reward spread inside the group, (r_i - mean) is 0 for every rollout, motivating dynamic sampling filters.",
        explanation: pickLang(locale, "当组内奖励没有差异时，(r_i - mean) 恒为 0，需要通过难度筛选或动态采样补充有效对比样本。", "Without reward spread inside the group, (r_i - mean) is 0 for every rollout, motivating dynamic sampling filters."),
      },
    ];

    return {
      title_zh: titleZh,
      title_en: titleEn,
      summary_zh: summaryZh,
      summary_en: summaryEn,
      core_tension_zh: "省掉 Critic 显存的组相对优势（GRPO）vs 细粒度 token 价值估计（PPO），在你的任务里谁更划算？",
      core_tension_en: "Critic-free group baselines (GRPO) vs token-level value critics (PPO): which wins for your reward structure and compute budget?",
      blocks,
      spotlight_sequence,
      dialogue_turns,
      scene3_mode: "concept_quiz",
      scene3_prompt_zh: "先通过 2 道机制检查题，验证你对 GRPO 与 PPO 差异的精准掌握：",
      scene3_prompt_en: "Pass 2 concept checks to confirm you grasp the exact mechanics separating GRPO from PPO:",
      quiz_questions,
      steelman_prompt_zh: "请用 30 秒钢人化论证：在稀疏主观偏好或超长多步对话任务里，为什么带独立 Critic 的 PPO 依然可能优于 GRPO？",
      steelman_prompt_en: "Spend 30 seconds steelmanning why PPO with a learned Critic can still outperform GRPO on dense credit-assignment or subjective preference tasks.",
      red_team_prompt_zh: "红军拷问：如果你的确定性验证器漏防了格式注入作弊，GRPO 训练 200 步后会把模型带偏到什么地步？",
      red_team_prompt_en: "Red-Team challenge: if your deterministic verifier misses a format-cheat loophole, what happens after 200 GRPO steps?",
      fallacy_watch_ids: ["YC-02", "YC-05", "YC-07", "YC-10"],
      synthesis: {
        diagnosis_zh: [
          "PPO 依赖独立 Critic 做 token 级价值基线，显存与训练复杂度高。",
          "GRPO 用同题 G 条采样的相对奖励替代 Critic，天然契合确定性可验证任务（RLVR）。",
        ],
        diagnosis_en: [
          "PPO relies on a full Critic network for token-level baselines, raising memory and tuning overhead.",
          "GRPO replaces the Critic with intra-group reward normalization across G rollouts, fitting RLVR tasks well.",
        ],
        options_zh: [
          "确定性数学/代码验证任务: 优先 GRPO + 动态采样过滤全 0 全 1 组",
          "需要精细 token 信用分配的复杂主观任务: 保留 PPO 或混合 Critic 方案",
        ],
        options_en: [
          "Deterministic math/code tasks: choose GRPO with dynamic sampling over zero-variance groups",
          "Fine-grained subjective credit-assignment tasks: retain PPO or hybrid critic baselines",
        ],
        quantitative_evidence_zh: [
          "移除与 Actor 等大的 Critic 可直接降低约 40% 至 50% 的模型参数与优化器显存占用。",
          "采样组大小 G 越大，基线方差越稳，但每步推理生成成本按 G 倍线性增加。",
        ],
        quantitative_evidence_en: [
          "Dropping an Actor-sized Critic cuts parameter and optimizer VRAM by roughly 40% to 50%.",
          "Larger group size G stabilizes advantage estimates while scaling rollout generation cost linearly by G.",
        ],
        fatal_risks_zh: [
          "零方差坍塌（全对或全错组导致有效梯度消失）。",
          "验证器存在规则漏洞引发奖励作弊或输出长度无节制膨胀。",
        ],
        fatal_risks_en: [
          "Zero-variance collapse when prompts are too easy or too hard for all G rollouts.",
          "Reward hacking against loose verifiers or uncontrolled verbosity inflation.",
        ],
      },
    };
  }

  // Generic simulation / lesson / elective / arbitrary custom topic builder
  const pastedExcerpt = cleanText(pastedMaterial || "").slice(0, 240);
  const summaryZh = cleanText(
    raw?.summary_zh ||
      raw?.summary ||
      (pastedExcerpt
        ? `围绕「${rawTitleZh}」与提交材料展开第一性原理拆解、实证质询与互动沙盘推演。`
        : `围绕「${rawTitleZh}」展开第一性原理拆解、实证指标核验与反方二阶风险推演。`),
  );
  const summaryEn = cleanText(
    raw?.summary_en ||
      raw?.summary ||
      (pastedExcerpt
        ? `First-principles breakdown, empirical stress-testing, and interactive simulation on ${rawTitleEn} grounded in your material.`
        : `First-principles breakdown, empirical metrics audit, and devil's-advocate stress-testing on ${rawTitleEn}.`),
  );

  const units = Array.isArray(raw?.syllabus_units)
    ? (raw?.syllabus_units as Array<Record<string, unknown>>)
    : Array.isArray(raw?.acts)
      ? (raw?.acts as Array<Record<string, unknown>>)
      : [];
  const u1Zh = cleanText(units[0]?.outcome_zh || units[0]?.narration || pastedExcerpt || `界定「${rawTitleZh}」的核心变量、约束条件与可验证目标。`);
  const u1En = cleanText(units[0]?.outcome_en || units[0]?.title_en || pastedExcerpt || `Define the core variables, constraints, and verifiable success criteria of ${rawTitleEn}.`);
  const u2Zh = cleanText(units[1]?.outcome_zh || units[1]?.narration || `通过小样本对照实验与定量指标验证核心假设，拒绝拍脑袋结论。`);
  const u2En = cleanText(units[1]?.outcome_en || units[1]?.title_en || `Validate key assumptions with concrete metrics and controlled tests instead of gut feel.`);

  const hiddenRules = Array.isArray(raw?.hidden_rules) ? (raw?.hidden_rules as string[]).map(cleanText) : [];
  const hiddenRulesEn = Array.isArray(raw?.hidden_rules_en) ? (raw?.hidden_rules_en as string[]).map(cleanText) : hiddenRules;
  const riskZh = hiddenRules[0] || `忽视边界条件、隐藏反馈延迟或逻辑谬误（YC-02/YC-07），导致纸面方案在真实场景失效。`;
  const riskEn = hiddenRulesEn[0] || `Ignoring boundary conditions, feedback delays, or logical fallacies (YC-02/YC-07) breaks paper designs in reality.`;

  const blocks: SlideVisualBlock[] = [
    makeBlock("blk-core", locale, "核心命题与边界", "Core Concept & Scope", summaryZh, summaryEn, { x: 4, y: 8, w: 44, h: 40 }, sourceType.toUpperCase(), "Scope"),
    makeBlock("blk-mechanism", locale, "第一性原理机制", "First-Principles Mechanism", u1Zh, u1En, { x: 52, y: 8, w: 44, h: 40 }, "Input -> Mechanism -> Metric", "Mechanism"),
    makeBlock("blk-evidence", locale, "实证检验与指标", "Empirical Proof & Metrics", u2Zh, u2En, { x: 4, y: 54, w: 44, h: 40 }, "Measure Before Scaling", "Evidence"),
    makeBlock("blk-risk", locale, "二阶风险与反例", "Second-Order Risks", riskZh, riskEn, { x: 52, y: 54, w: 44, h: 40 }, "Red-Team Stress Test", "Risk"),
  ];

  const spotlight_sequence: SpotlightStep[] = [
    makeSpotlight("blk-core", "teacher_phd", locale, `我们先界定本节课的核心范围：${rawTitleZh}。`, `Let us lock the scope of today's classroom first: ${rawTitleEn}.`),
    makeSpotlight("blk-mechanism", "teacher_phd", locale, `看清底层因果机制：${u1Zh}`, `Trace the underlying causal mechanism: ${u1En}`),
    makeSpotlight("blk-evidence", "peer_empiricist", locale, `我只认能跑通的实验与数字：${u2Zh}`, `Show me measurable numbers or a working test: ${u2En}`),
    makeSpotlight("blk-risk", "peer_skeptic", locale, `先别乐观！反方最担心的二阶漏洞是：${riskZh}`, `Hold the applause. Here is the sharpest second-order vulnerability: ${riskEn}`),
  ];

  const dialogue_turns: ClassroomDialogueTurn[] = [
    makeTurn("t1", "teacher_phd", locale, "open_class", `欢迎来到「${rawTitleZh}」多智能体课堂。我们分三步推进：拆机制、看数字、抗质疑。`, `Welcome to the multi-agent classroom on "${rawTitleEn}". We will move in three steps: mechanism, metrics, and stress-testing.`, { highlight_block_id: "blk-core" }),
    makeTurn("t2", "peer_empiricist", locale, "metric_probe", `针对「${rawTitleZh}」，不能只停留在概念描述。我们必须先定一个可观测指标和最小对照实验：${u2Zh}`, `For "${rawTitleEn}", concepts alone are never enough. Define one measurable metric and minimal test first: ${u2En}`, { highlight_block_id: "blk-evidence" }),
    makeTurn("t3", "peer_skeptic", locale, "devil_advocate", `我要提醒两个常见逻辑坑：不要用极小样本推演全局（YC-07 仓促概括），也不要陷入极端二选一（YC-02 虚假两难）。${riskZh}`, `Watch two classic traps: generalizing from two anecdotes is Hasty Generalization (YC-07), and forcing extremes is False Dilemma (YC-02). ${riskEn}`, { referenced_fallacy_ids: ["YC-07", "YC-02"], highlight_block_id: "blk-risk" }),
    makeTurn("t4", "peer_empiricist", locale, "test_design", "如果我们在 48 小时内做一个最小验证实验，先用真实数据证明第一步成立，就能把大部分空谈过滤掉。", "Running a 48-hour minimal validation test filters out most speculation before we commit larger resources.", { highlight_block_id: "blk-mechanism" }),
    makeTurn("t5", "teacher_phd", locale, "handoff_student", "听完实证派和反方质疑者的交锋，现在进入你的互动检查与沙盘推演环节。", "After hearing both the empiricist and the skeptic, step into your active check and sandbox experiment next.", { highlight_block_id: "blk-core" }),
  ];

  const isStanceMode = sourceType === "simulation";
  const stance_options: StanceOption[] | undefined = isStanceMode
    ? [
        {
          option_id: "A",
          label_zh: "稳健折价策略: 严格留足 35% 现金安全垫并主动打折报价",
          label_en: "Disciplined Shading: Keep a 35% cash buffer and shade bids against signal noise",
          label: pickLang(locale, "稳健折价策略: 严格留足 35% 现金安全垫并主动打折报价", "Disciplined Shading: Keep a 35% cash buffer and shade bids against signal noise"),
          rationale_zh: "防止赢家诅咒与回款延迟触发流动性断流。",
          rationale_en: "Protects against the winner's curse and settlement-lag insolvency.",
          second_order_risk_zh: "前两轮中标率偏低，可能错失连胜协同红利。",
          second_order_risk_en: "Lower early win rate may miss consecutive-win synergy bonuses.",
        },
        {
          option_id: "B",
          label_zh: "信息审计策略: 先买需求审计降噪再精准出手",
          label_en: "Information Audit First: Buy demand audit to halve noise before bidding",
          label: pickLang(locale, "信息审计策略: 先买需求审计降噪再精准出手", "Information Audit First: Buy demand audit to halve noise before bidding"),
          rationale_zh: "用固定小成本换取估值精度，避免高估亏损。",
          rationale_en: "Pays a small fixed fee to cut valuation variance and avoid overbidding.",
          second_order_risk_zh: "如果每轮无差别购买审计，累计费用会蚕食净利。",
          second_order_risk_en: "Buying audits blindly every round erodes net cash.",
        },
        {
          option_id: "C",
          label_zh: "激进冲规模策略: 高价连抢两轮博取连胜协同红利",
          label_en: "Aggressive Scale: Bid aggressively for 2 consecutive wins to unlock synergy bonus",
          label: pickLang(locale, "激进冲规模策略: 高价连抢两轮博取连胜协同红利", "Aggressive Scale: Bid aggressively for 2 consecutive wins to unlock synergy bonus"),
          rationale_zh: "若真实需求高于均值，连胜红利可拉开净资产差距。",
          rationale_en: "If realized demand beats expectations, synergy bonuses accelerate net worth.",
          second_order_risk_zh: "一轮回款延迟叠加固定开销极易引发现金归零淘汰。",
          second_order_risk_en: "Settlement lag plus fixed ops burn creates acute insolvency risk.",
        },
        {
          option_id: "D",
          label_zh: "前观后发策略: 第 1 轮观察对手报价规律，第 2 轮起动态调参",
          label_en: "Observe & Adapt: Pass Round 1 to learn opponent aggressiveness, then bid dynamically",
          label: pickLang(locale, "前观后发策略: 第 1 轮观察对手报价规律，第 2 轮起动态调参", "Observe & Adapt: Pass Round 1 to learn opponent aggressiveness, then bid dynamically"),
          rationale_zh: "保留满额流动性并获取对手风险偏好样本。",
          rationale_en: "Preserves peak cash liquidity while observing rival bidding behavior.",
          second_order_risk_zh: "首轮照常扣除固定底座开销，后续必须提高命中效率。",
          second_order_risk_en: "Still pays fixed round overhead, raising pressure on later rounds.",
        },
      ]
    : undefined;

  const quiz_questions: ConceptQuizQuestion[] | undefined = !isStanceMode
    ? [
        {
          id: "q1",
          prompt_zh: `在验证「${rawTitleZh}」核心假设时，哪类证据最可靠？`,
          prompt_en: `When testing the core hypothesis of "${rawTitleEn}", which evidence is strongest?`,
          prompt: pickLang(locale, `在验证「${rawTitleZh}」核心假设时，哪类证据最可靠？`, `When testing the core hypothesis of "${rawTitleEn}", which evidence is strongest?`),
          options: [
            { id: "A", text_zh: "设定明确通过门槛的对照实验数据与真实外部样本", text_en: "Controlled test metrics with explicit pass thresholds and independent samples", text: pickLang(locale, "设定明确通过门槛的对照实验数据与真实外部样本", "Controlled test metrics with explicit pass thresholds and independent samples") },
            { id: "B", text_zh: "身边两位熟人的口头夸奖", text_en: "Polite compliments from two close friends", text: pickLang(locale, "身边两位熟人的口头夸奖", "Polite compliments from two close friends") },
            { id: "C", text_zh: "模型自信生成的一段预测文案", text_en: "A confident paragraph generated by an LLM without tests", text: pickLang(locale, "模型自信生成的一段预测文案", "A confident paragraph generated by an LLM without tests") },
          ],
          correct_option_id: "A",
          explanation_zh: "只有事前定门槛、带真实对照或实测结果的证据才能避免确认偏误与仓促概括。",
          explanation_en: "Pre-registered thresholds and independent test data prevent confirmation bias and hasty generalization.",
          explanation: pickLang(locale, "只有事前定门槛、带真实对照或实测结果的证据才能避免确认偏误与仓促概括。", "Pre-registered thresholds and independent test data prevent confirmation bias and hasty generalization."),
        },
        {
          id: "q2",
          prompt_zh: "面对反方指出的二阶风险，高质量的课堂回应第一步应该做什么？",
          prompt_en: "When a challenger raises a second-order risk, what is the disciplined first move?",
          prompt: pickLang(locale, "面对反方指出的二阶风险，高质量的课堂回应第一步应该做什么？", "When a challenger raises a second-order risk, what is the disciplined first move?"),
          options: [
            { id: "A", text_zh: "先用 30 秒钢人化准确复述对手最强担忧，再给出数据或验证实验回应", text_en: "Steelman the challenger's strongest concern for 30 seconds, then answer with data or a test", text: pickLang(locale, "先用 30 秒钢人化准确复述对手最强担忧，再给出数据或验证实验回应", "Steelman the challenger's strongest concern for 30 seconds, then answer with data or a test") },
            { id: "B", text_zh: "质疑对方没有资格评论并跳过数据问题", text_en: "Question the challenger's credentials and skip the math", text: pickLang(locale, "质疑对方没有资格评论并跳过数据问题", "Question the challenger's credentials and skip the math") },
            { id: "C", text_zh: "强调过去已经投入很多时间所以不能修改", text_en: "Insist past effort already spent prevents any change", text: pickLang(locale, "强调过去已经投入很多时间所以不能修改", "Insist past effort already spent prevents any change") },
          ],
          correct_option_id: "A",
          explanation_zh: "钢人化复述能杜绝稻草人谬误（YC-01），并把讨论拉回到可证伪的机制与指标。",
          explanation_en: "Steelmanning prevents Straw Man (YC-01) and keeps the floor focused on falsifiable mechanisms.",
          explanation: pickLang(locale, "钢人化复述能杜绝稻草人谬误（YC-01），并把讨论拉回到可证伪的机制与指标。", "Steelmanning prevents Straw Man (YC-01) and keeps the floor focused on falsifiable mechanisms."),
        },
      ]
    : undefined;

  return {
    title_zh: rawTitleZh,
    title_en: rawTitleEn,
    summary_zh: summaryZh,
    summary_en: summaryEn,
    core_tension_zh: `如何在推进「${rawTitleZh}」落地效率的同时，守住可验证证据与二阶风险底线？`,
    core_tension_en: `How do you drive execution speed on "${rawTitleEn}" while guarding empirical proof and second-order risk limits?`,
    blocks,
    spotlight_sequence,
    dialogue_turns,
    scene3_mode: isStanceMode ? "stance_vote" : "concept_quiz",
    scene3_prompt_zh: isStanceMode ? "在进入沙盘前，先盲选你的第 1 局主导策略：" : "先通过 2 道机制检查题，再进入互动沙盘：",
    scene3_prompt_en: isStanceMode ? "Lock your blind Game 1 strategy before running the simulation:" : "Complete 2 quick concept checks before running the interactive sandbox:",
    stance_options,
    quiz_questions,
    steelman_prompt_zh: `请用 30 秒站在怀疑者角度，说出针对「${rawTitleZh}」最有力的一条反对理由。`,
    steelman_prompt_en: `Spend 30 seconds arguing the skeptic's strongest objection against "${rawTitleEn}".`,
    red_team_prompt_zh: `如果你只有 48 小时和极低预算，你会设计哪一个最小实验来验证或推翻「${rawTitleZh}」的关键假设？`,
    red_team_prompt_en: `With only 48 hours and minimal budget, what smallest test validates or falsifies the core premise of "${rawTitleEn}"?`,
    fallacy_watch_ids: ["YC-01", "YC-02", "YC-07", "YC-12"],
    synthesis: {
      diagnosis_zh: [summaryZh, u1Zh],
      diagnosis_en: [summaryEn, u1En],
      options_zh: [
        "路径 A: 先跑 48 小时最小对照实验，再根据真实反馈迭代",
        "路径 B: 设定止损与二阶风险护栏后分阶段扩展",
      ],
      options_en: [
        "Path A: Run a 48-hour minimal controlled test before scaling",
        "Path B: Roll out in gated phases with explicit stop-loss guardrails",
      ],
      quantitative_evidence_zh: [u2Zh, "用事前定义的量化门槛替代事后主观感受。"],
      quantitative_evidence_en: [u2En, "Replace subjective post-hoc feelings with pre-registered quantitative thresholds."],
      fatal_risks_zh: [riskZh, "沉没成本执念（YC-12）与小样本仓促概括（YC-07）。"],
      fatal_risks_en: [riskEn, "Sunk Cost attachment (YC-12) and Hasty Generalization (YC-07)."],
    },
  };
}

// ==================== Persistence (PocketBase + Local JSON Fallback) ====================

function toPbPayload(session: ClassroomSessionState): ClassroomSessionRecord {
  return {
    session_id: session.session_id,
    user_id: session.user_id,
    topic: session.topic.slice(0, 200),
    pillar_type: session.pillar_type,
    deck_json: session.deck as unknown as Record<string, unknown>,
    transcript_json: session.transcript as unknown as Array<Record<string, unknown>>,
    stance_history_json: session.stance_tracker.history as unknown as Array<Record<string, unknown>>,
    voice_enabled: session.voice_enabled,
    updated_at: session.updated_at,
  };
}

async function persistClassroomSession(
  session: ClassroomSessionState,
  opts: { cfg: RuntimeConfig; storageDir?: string; pb?: PocketBaseClient | null },
): Promise<void> {
  const dir = resolveStorageDir(opts.cfg, opts.storageDir);
  fs.mkdirSync(dir, { recursive: true });
  const safeId = sanitizeSessionId(session.session_id);
  const filePath = path.join(dir, `${safeId}.json`);
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;

  // Sync to PocketBase when client is supplied and reachable
  if (opts.pb) {
    try {
      const payload = toPbPayload(session) as unknown as Record<string, unknown>;
      if (session.pb_record_id) {
        await opts.pb.updateRecord("classroom_sessions", session.pb_record_id, payload);
      } else {
        const existing = await opts.pb.listRecords<{ id: string }>("classroom_sessions", {
          filter: `session_id = "${escapePbFilter(session.session_id)}"`,
          perPage: 1,
        });
        if (existing[0]?.id) {
          session.pb_record_id = existing[0].id;
          await opts.pb.updateRecord("classroom_sessions", existing[0].id, payload);
        } else {
          const created = await opts.pb.createRecord<{ id: string }>("classroom_sessions", payload);
          session.pb_record_id = created.id;
        }
      }
    } catch {
      // PocketBase unavailable: local JSON fallback remains authoritative
    }
  }

  fs.writeFileSync(tmpPath, JSON.stringify(session, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

export async function getClassroomSession(
  sessionId: string,
  opts?: { cfg?: RuntimeConfig; storageDir?: string; pb?: PocketBaseClient | null },
): Promise<ClassroomSessionState | null> {
  const cfg = opts?.cfg || loadConfig();
  const safeId = sanitizeSessionId(sessionId);
  const dir = resolveStorageDir(cfg, opts?.storageDir);
  const filePath = path.join(dir, `${safeId}.json`);

  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8")) as ClassroomSessionState;
      if (parsed && parsed.session_id === safeId) return parsed;
    } catch {
      // try PB fallback
    }
  }

  if (opts?.pb) {
    try {
      const recs = await opts.pb.listRecords<ClassroomSessionRecord & { id: string }>(
        "classroom_sessions",
        {
          filter: `session_id = "${escapePbFilter(safeId)}"`,
          perPage: 1,
        },
      );
      const rec = recs[0];
      if (rec && rec.deck_json) {
        const deck = rec.deck_json as unknown as ClassroomDeck;
        const synthesisScene = deck.scenes?.[5];
        const history = Array.isArray(rec.stance_history_json)
          ? (rec.stance_history_json as unknown as StanceHistoryEvent[])
          : [];
        const stanceTracker: StanceTrackerState = synthesisScene?.stance_tracker || {
          initial_stance: history.find((h) => h.type === "initial_commit")?.option_id || null,
          initial_reason: history.find((h) => h.type === "initial_commit")?.reason || null,
          final_stance: history.filter((h) => h.type === "revote").slice(-1)[0]?.option_id || null,
          final_reason: history.filter((h) => h.type === "revote").slice(-1)[0]?.reason || null,
          mind_changed_on_evidence: false,
          bayesian_badge_awarded: false,
          history,
        };
        return {
          session_id: rec.session_id,
          user_id: rec.user_id,
          topic: rec.topic,
          source_type: deck.source_type || "custom_topic",
          source_id: deck.source_id ?? null,
          pillar_type: rec.pillar_type || deck.pillar_type || "knowledge_frontier",
          locale: deck.locale || "zh-CN",
          track_id: deck.track_id || "track_b",
          voice_enabled: Boolean(rec.voice_enabled),
          deck,
          transcript: Array.isArray(rec.transcript_json)
            ? (rec.transcript_json as unknown as ClassroomTranscriptEntry[])
            : [],
          stance_tracker: stanceTracker,
          steelman_completed: false,
          fallacies_flagged_count: 0,
          board_notes: synthesisScene?.board_notes || [],
          pb_record_id: rec.id,
          created_at: deck.created_at || rec.updated_at,
          updated_at: rec.updated_at,
        };
      }
    } catch {
      // PB unreachable
    }
  }

  return null;
}

export async function listClassroomSessions(
  userId: string,
  opts?: {
    includeAll?: boolean;
    cfg?: RuntimeConfig;
    storageDir?: string;
    pb?: PocketBaseClient | null;
  },
): Promise<Array<Pick<ClassroomSessionState, "session_id" | "user_id" | "topic" | "source_type" | "source_id" | "pillar_type" | "locale" | "track_id" | "voice_enabled" | "steelman_completed" | "fallacies_flagged_count" | "created_at" | "updated_at"> & { mind_changed_on_evidence: boolean; scene_count: number }>> {
  const cfg = opts?.cfg || loadConfig();
  const dir = resolveStorageDir(cfg, opts?.storageDir);
  const byId = new Map<string, ClassroomSessionState>();

  if (fs.existsSync(dir)) {
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith(".json")) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, entry), "utf-8")) as ClassroomSessionState;
        if (!parsed?.session_id) continue;
        if (opts?.includeAll || parsed.user_id === userId) {
          byId.set(parsed.session_id, parsed);
        }
      } catch {
        // skip corrupted file
      }
    }
  }

  if (opts?.pb) {
    try {
      const filter = opts.includeAll ? undefined : `user_id = "${escapePbFilter(userId)}"`;
      const recs = await opts.pb.listRecords<ClassroomSessionRecord & { id: string }>(
        "classroom_sessions",
        { filter, sort: "-updated", perPage: 50 },
      );
      for (const rec of recs) {
        if (!byId.has(rec.session_id)) {
          const loaded = await getClassroomSession(rec.session_id, { ...opts, cfg });
          if (loaded) byId.set(loaded.session_id, loaded);
        }
      }
    } catch {
      // ignore PB offline
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .map((s) => ({
      session_id: s.session_id,
      user_id: s.user_id,
      topic: s.topic,
      source_type: s.source_type,
      source_id: s.source_id,
      pillar_type: s.pillar_type,
      locale: s.locale,
      track_id: s.track_id,
      voice_enabled: s.voice_enabled,
      steelman_completed: s.steelman_completed,
      fallacies_flagged_count: s.fallacies_flagged_count,
      mind_changed_on_evidence: s.stance_tracker.mind_changed_on_evidence,
      scene_count: s.deck.scenes.length,
      created_at: s.created_at,
      updated_at: s.updated_at,
    }));
}

// ==================== Main Generator: generateClassroomDeck ====================

export async function generateClassroomDeck(
  input: GenerateClassroomInput,
): Promise<ClassroomSessionState> {
  if (!input || !String(input.userId || "").trim()) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 userId / Missing userId");
  }
  const cfg = input.cfg || loadConfig();
  const locale = normalizeLocale(input.locale);
  const trackId = normalizeAudienceMode(input.trackId);
  const sourceType: ClassroomSourceType = input.sourceType || "custom_topic";
  const resolved = resolveCurriculumSource(cfg.contentDir, input.sourceId, sourceType);

  if (input.sourceId && !resolved && !input.topic && !input.pastedMaterial) {
    throw new TutorHttpError(
      404,
      "NOT_FOUND",
      `未找到课程素材: ${input.sourceId} / Curriculum source not found: ${input.sourceId}`,
    );
  }

  const raw = resolved?.raw || null;
  let effectiveType = sourceType;
  if (raw) {
    const sub = String(raw.seminar_subtype || raw.type || "");
    if (sub === "conundrum") effectiveType = "conundrum";
    else if (sub === "hbs_case") effectiveType = "case";
    else if (sub === "paper_teardown") effectiveType = "paper";
    else if (raw.type === "debate") effectiveType = "debate";
    else if (raw.type === "simulation") effectiveType = "simulation";
  }

  let bp: NormalizedBlueprint;
  if (raw && effectiveType === "conundrum") {
    bp = buildFromConundrum(raw, locale);
  } else if (raw && effectiveType === "case") {
    bp = buildFromCase(raw, locale);
  } else if (raw && effectiveType === "debate") {
    bp = buildFromDebate(raw, locale);
  } else if (raw && effectiveType === "paper") {
    bp = buildFromPaper(raw, locale);
  } else {
    const topicLabel = cleanText(input.topic || raw?.title_zh || raw?.title_en || raw?.title || input.sourceId || "AI First-Principles Workshop");
    bp = buildFromSimulationOrLessonOrCustom({
      raw,
      sourceType: effectiveType,
      topic: topicLabel,
      pastedMaterial: input.pastedMaterial,
      locale,
    });
  }

  let generationMode: "live_llm" | "deterministic_offline" = "deterministic_offline";
  // Optional live LLM enrichment for custom topics / pasted material when LLM is configured
  if (!raw && (input.topic || input.pastedMaterial) && isLiveClassroomLlmEnabled(cfg, input.llm)) {
    const llmSys =
      locale === "en-US"
        ? "You are designing a 3-agent interactive classroom (Dr. Lin Lead Mentor, Maya Empirical Builder, Devon Devil's-Advocate). Return strict JSON with keys: summary_en, core_tension_en, extra_dialogue_lines (array of 3 objects: {speaker, text_en}), diagnosis_en (string[]), fatal_risks_en (string[]). Never use em-dashes."
        : "你正在设计三角色互动课堂（林博士导师、晓明实证构建者、锐思反方挑战者）。请只返回严格 JSON，包含 summary_zh, core_tension_zh, extra_dialogue_lines（3条 {speaker, text_zh}）, diagnosis_zh (string[]), fatal_risks_zh (string[])。禁止使用破折号。";
    const llmUser = `Topic: ${cleanText(input.topic || "")}\nTrack: ${trackId}\nMaterial: ${cleanText(input.pastedMaterial || "").slice(0, 1500)}`;
    const enriched = await callClassroomLlmJson(llmSys, llmUser, cfg, input.llm);
    if (enriched) {
      generationMode = "live_llm";
      if (locale === "en-US" && typeof enriched.summary_en === "string" && enriched.summary_en.trim()) {
        bp.summary_en = cleanText(enriched.summary_en);
      }
      if (locale === "zh-CN" && typeof enriched.summary_zh === "string" && enriched.summary_zh.trim()) {
        bp.summary_zh = cleanText(enriched.summary_zh);
      }
      if (Array.isArray(enriched.diagnosis_en) && enriched.diagnosis_en.length) {
        bp.synthesis.diagnosis_en = enriched.diagnosis_en.map(cleanText).slice(0, 4);
      }
      if (Array.isArray(enriched.diagnosis_zh) && enriched.diagnosis_zh.length) {
        bp.synthesis.diagnosis_zh = enriched.diagnosis_zh.map(cleanText).slice(0, 4);
      }
      if (Array.isArray(enriched.fatal_risks_en) && enriched.fatal_risks_en.length) {
        bp.synthesis.fatal_risks_en = enriched.fatal_risks_en.map(cleanText).slice(0, 4);
      }
      if (Array.isArray(enriched.fatal_risks_zh) && enriched.fatal_risks_zh.length) {
        bp.synthesis.fatal_risks_zh = enriched.fatal_risks_zh.map(cleanText).slice(0, 4);
      }
    }
  }

  const displayTitle = pickLang(locale, bp.title_zh, bp.title_en);
  const expKind = chooseExperimentKind(effectiveType, `${displayTitle} ${input.topic || ""} ${bp.summary_en}`);
  const sandboxRaw = buildSandboxHtml({
    kind: expKind,
    title: displayTitle,
    topic: pickLang(locale, bp.summary_zh, bp.summary_en),
    locale,
    rawDoc: raw,
  });
  const htmlValidation = validateBuildHtml(sandboxRaw.html);
  if (!htmlValidation.safe) {
    throw new TutorHttpError(
      500,
      "UNSAFE_BUILD_OUTPUT",
      `Classroom sandbox HTML failed CSP validation: ${htmlValidation.violations.join("; ")}`,
    );
  }

  const nowIso = new Date().toISOString();
  const sessionId = `cls_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const deckId = `deck_${crypto.randomBytes(5).toString("hex")}`;

  const initialBoardNotes: ClassroomBoardNote[] = [
    {
      id: "note_init_1",
      author: "teacher_phd",
      scene_index: 0,
      text: pickLang(locale, `课堂聚焦: ${bp.core_tension_zh}`, `Classroom focus: ${bp.core_tension_en}`),
      created_at: nowIso,
    },
  ];

  const stanceTracker: StanceTrackerState = {
    initial_stance: null,
    initial_reason: null,
    final_stance: null,
    final_reason: null,
    mind_changed_on_evidence: false,
    bayesian_badge_awarded: false,
    history: [],
  };

  const scene1: SlideBoardScene = {
    index: 0,
    id: "scene_1_slide_board",
    type: "slide_board",
    title_zh: "场景 1: 白板聚光灯总览",
    title_en: "Scene 1: Whiteboard Spotlight Overview",
    title: pickLang(locale, "场景 1: 白板聚光灯总览", "Scene 1: Whiteboard Spotlight Overview"),
    duration_minutes: 6,
    blocks: bp.blocks,
    spotlight_sequence: bp.spotlight_sequence,
  };

  const scene2: MultiAgentDialogueScene = {
    index: 1,
    id: "scene_2_multi_agent_dialogue",
    type: "multi_agent_dialogue",
    title_zh: "场景 2: 三角色多视角交锋",
    title_en: "Scene 2: Multi-Agent Clash Dialogue",
    title: pickLang(locale, "场景 2: 三角色多视角交锋", "Scene 2: Multi-Agent Clash Dialogue"),
    duration_minutes: 8,
    core_tension_zh: bp.core_tension_zh,
    core_tension_en: bp.core_tension_en,
    turns: bp.dialogue_turns,
  };

  const scene3: StanceOrQuizScene = {
    index: 2,
    id: "scene_3_stance_or_quiz",
    type: "stance_or_quiz",
    title_zh: bp.scene3_mode === "stance_vote" ? "场景 3: 初始盲选立场投票" : "场景 3: 核心机制互动检测",
    title_en: bp.scene3_mode === "stance_vote" ? "Scene 3: Blind Initial Stance Vote" : "Scene 3: Interactive Concept Check",
    title: pickLang(
      locale,
      bp.scene3_mode === "stance_vote" ? "场景 3: 初始盲选立场投票" : "场景 3: 核心机制互动检测",
      bp.scene3_mode === "stance_vote" ? "Scene 3: Blind Initial Stance Vote" : "Scene 3: Interactive Concept Check",
    ),
    duration_minutes: 5,
    mode: bp.scene3_mode,
    prompt_zh: bp.scene3_prompt_zh,
    prompt_en: bp.scene3_prompt_en,
    prompt: pickLang(locale, bp.scene3_prompt_zh, bp.scene3_prompt_en),
    ...(bp.stance_options ? { options: bp.stance_options } : {}),
    ...(bp.quiz_questions ? { questions: bp.quiz_questions } : {}),
  };

  const scene4: SandboxExperimentScene = {
    index: 3,
    id: "scene_4_sandbox_experiment",
    type: "sandbox_experiment",
    title_zh: "场景 4: 互动微沙盘实验",
    title_en: "Scene 4: Interactive Micro-Sandbox Experiment",
    title: pickLang(locale, "场景 4: 互动微沙盘实验", "Scene 4: Interactive Micro-Sandbox Experiment"),
    duration_minutes: 8,
    experiment_kind: expKind,
    instructions_zh: cleanText(sandboxRaw.instructions_zh),
    instructions_en: cleanText(sandboxRaw.instructions_en),
    instructions: pickLang(locale, sandboxRaw.instructions_zh, sandboxRaw.instructions_en),
    html: stripEmDashes(htmlValidation.sanitized_html),
    csp_validated: true,
    practice_only: true,
  };

  const scene5: InteractiveArenaScene = {
    index: 4,
    id: "scene_5_interactive_arena",
    type: "interactive_arena",
    title_zh: "场景 5: 举手质询与 30 秒钢人化竞技场",
    title_en: "Scene 5: Raise-Hand, Steelman Flip & Red-Team Arena",
    title: pickLang(locale, "场景 5: 举手质询与 30 秒钢人化竞技场", "Scene 5: Raise-Hand, Steelman Flip & Red-Team Arena"),
    duration_minutes: 10,
    available_actions: ["raise_hand", "challenge", "commit_stance", "steelman_flip", "revote"],
    steelman_prompt_zh: bp.steelman_prompt_zh,
    steelman_prompt_en: bp.steelman_prompt_en,
    steelman_prompt: pickLang(locale, bp.steelman_prompt_zh, bp.steelman_prompt_en),
    red_team_prompt_zh: bp.red_team_prompt_zh,
    red_team_prompt_en: bp.red_team_prompt_en,
    red_team_prompt: pickLang(locale, bp.red_team_prompt_zh, bp.red_team_prompt_en),
    prompt_cues: [
      {
        action: "raise_hand",
        label_zh: "举手提问: 请林博士拆解关键约束",
        label_en: "Raise Hand: Ask Dr. Lin to unpack the core constraint",
        label: pickLang(locale, "举手提问: 请林博士拆解关键约束", "Raise Hand: Ask Dr. Lin to unpack the core constraint"),
      },
      {
        action: "challenge",
        label_zh: "挑战同伴: 拿反证数据追问晓明或锐思",
        label_en: "Challenge Peer: Press Maya or Devon with counter-evidence",
        label: pickLang(locale, "挑战同伴: 拿反证数据追问晓明或锐思", "Challenge Peer: Press Maya or Devon with counter-evidence"),
      },
      {
        action: "steelman_flip",
        label_zh: "30 秒钢人化反转: 还原对手最强理由",
        label_en: "30s Steelman Flip: Restate the opponent's strongest case",
        label: pickLang(locale, "30 秒钢人化反转: 还原对手最强理由", "30s Steelman Flip: Restate the opponent's strongest case"),
      },
      {
        action: "revote",
        label_zh: "最终二次投票: 记录基于证据的立场演变",
        label_en: "Final Re-Vote: Record evidence-based stance update",
        label: pickLang(locale, "最终二次投票: 记录基于证据的立场演变", "Final Re-Vote: Record evidence-based stance update"),
      },
    ],
    fallacy_watch_ids: bp.fallacy_watch_ids,
    fallacy_detector_enabled: true,
  };

  const mkCol = (
    key: SynthesisColumn["key"],
    titleZh: string,
    titleEn: string,
    itemsZh: string[],
    itemsEn: string[],
  ): SynthesisColumn => ({
    key,
    title_zh: titleZh,
    title_en: titleEn,
    title: pickLang(locale, titleZh, titleEn),
    items_zh: itemsZh.map(cleanText),
    items_en: itemsEn.map(cleanText),
    items: (locale === "en-US" ? itemsEn : itemsZh).map(cleanText),
  });

  const scene6: SynthesisBoardScene = {
    index: 5,
    id: "scene_6_synthesis_board",
    type: "synthesis_board",
    title_zh: "场景 6: 四栏白板总结与最终复投",
    title_en: "Scene 6: 4-Column Synthesis Board & Final Re-Vote",
    title: pickLang(locale, "场景 6: 四栏白板总结与最终复投", "Scene 6: 4-Column Synthesis Board & Final Re-Vote"),
    duration_minutes: 8,
    columns: [
      mkCol("diagnosis", "核心诊断", "Diagnosis", bp.synthesis.diagnosis_zh, bp.synthesis.diagnosis_en),
      mkCol("options", "备选方案", "Options", bp.synthesis.options_zh, bp.synthesis.options_en),
      mkCol("quantitative_evidence", "定量证据", "Quantitative Evidence", bp.synthesis.quantitative_evidence_zh, bp.synthesis.quantitative_evidence_en),
      mkCol("fatal_risks", "致命风险", "Fatal Risks", bp.synthesis.fatal_risks_zh, bp.synthesis.fatal_risks_en),
    ],
    revote_prompt_zh: "经历多视角交锋与沙盘实验后，请提交最终复投立场并说明哪条证据改变了你或加固了你的判断：",
    revote_prompt_en: "After the clash and sandbox experiment, submit your final re-vote and name the evidence that changed or reinforced your view:",
    revote_prompt: pickLang(
      locale,
      "经历多视角交锋与沙盘实验后，请提交最终复投立场并说明哪条证据改变了你或加固了你的判断：",
      "After the clash and sandbox experiment, submit your final re-vote and name the evidence that changed or reinforced your view:",
    ),
    stance_tracker: stanceTracker,
    board_notes: initialBoardNotes,
  };

  const pillarType = mapSourceTypeToPillar(effectiveType, raw);
  const deck: ClassroomDeck = {
    deck_id: deckId,
    topic: displayTitle,
    title_zh: bp.title_zh,
    title_en: bp.title_en,
    summary_zh: bp.summary_zh,
    summary_en: bp.summary_en,
    source_type: effectiveType,
    source_id: input.sourceId ? cleanText(input.sourceId) : null,
    pillar_type: pillarType,
    locale,
    track_id: trackId,
    generation_mode: generationMode,
    agents: [...CLASSROOM_AGENT_LIST],
    scenes: [scene1, scene2, scene3, scene4, scene5, scene6],
    created_at: nowIso,
  };

  const initialTranscript: ClassroomTranscriptEntry[] = bp.dialogue_turns.map((turn, idx) => ({
    id: `tr_init_${idx + 1}`,
    scene_index: 1,
    speaker: turn.speaker,
    speaker_name: pickLang(locale, turn.speaker_name_zh, turn.speaker_name_en),
    text: turn.text,
    created_at: nowIso,
  }));

  const session: ClassroomSessionState = {
    session_id: sessionId,
    user_id: String(input.userId).trim(),
    topic: displayTitle,
    source_type: effectiveType,
    source_id: deck.source_id,
    pillar_type: pillarType,
    locale,
    track_id: trackId,
    voice_enabled: Boolean(input.voiceEnabled),
    deck,
    transcript: initialTranscript,
    stance_tracker: stanceTracker,
    steelman_completed: false,
    fallacies_flagged_count: 0,
    board_notes: [...initialBoardNotes],
    pb_record_id: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  await persistClassroomSession(session, {
    cfg,
    storageDir: input.storageDir,
    pb: input.pb,
  });

  return session;
}

// ==================== Live Multi-Agent Interjection Handler ====================

export async function handleClassroomInterject(
  input: ClassroomInterjectInput,
): Promise<ClassroomInterjectResponse> {
  const cfg = input.cfg || loadConfig();
  const session = await getClassroomSession(input.sessionId, {
    cfg,
    storageDir: input.storageDir,
    pb: input.pb,
  });
  if (!session) {
    throw new TutorHttpError(404, "NOT_FOUND", `课堂会话不存在: ${input.sessionId}`);
  }
  if (!input.allowMentorOverride && session.user_id !== input.userId) {
    throw new TutorHttpError(403, "FORBIDDEN", "无权操作其他学习者的课堂会话");
  }

  const validActions: ClassroomInterjectAction[] = [
    "raise_hand",
    "challenge",
    "commit_stance",
    "steelman_flip",
    "revote",
  ];
  if (!validActions.includes(input.action)) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", `不支持的课堂动作: ${String(input.action)}`);
  }

  const sceneIndex = Math.max(0, Math.min(5, Number.isFinite(input.sceneIndex) ? Math.floor(input.sceneIndex) : 4));
  const locale = session.locale;
  const message = cleanText(input.message || "");
  const stanceOptionId = cleanText(input.stanceOptionId || "");
  const nowIso = new Date().toISOString();

  if ((input.action === "commit_stance" || input.action === "revote") && !stanceOptionId) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "提交立场投票必须提供 stanceOptionId");
  }
  if ((input.action === "raise_hand" || input.action === "challenge" || input.action === "steelman_flip") && !message) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "该课堂互动动作需要输入发言内容 message");
  }

  // 1. Run Van Cleave CC-BY-4.0 Fallacy Scanner
  const fallacies = detectLogicalFallacies(message, locale, cfg.contentDir);
  session.fallacies_flagged_count += fallacies.length;

  // 2. Run Steelman Evaluator if steelman_flip
  let steelmanEval: SteelmanEvaluation | undefined;
  if (input.action === "steelman_flip") {
    steelmanEval = evaluateSteelmanFlip(message, session, locale, fallacies);
    if (steelmanEval.steelman_passed) {
      session.steelman_completed = true;
    }
  }

  // 3. Stance & Bayesian Mind-Change Tracker
  let recognitionBadge: ClassroomInterjectResponse["recognition_badge"];
  if (input.action === "commit_stance") {
    if (!session.stance_tracker.initial_stance) {
      session.stance_tracker.initial_stance = stanceOptionId;
      session.stance_tracker.initial_reason = message || null;
    } else if (!session.stance_tracker.final_stance) {
      session.stance_tracker.initial_stance = stanceOptionId;
      session.stance_tracker.initial_reason = message || null;
    }
    session.stance_tracker.history.push({
      type: "initial_commit",
      option_id: stanceOptionId,
      reason: message,
      scene_index: sceneIndex,
      at: nowIso,
    });
  } else if (input.action === "revote") {
    session.stance_tracker.final_stance = stanceOptionId;
    session.stance_tracker.final_reason = message || null;
    session.stance_tracker.history.push({
      type: "revote",
      option_id: stanceOptionId,
      reason: message,
      scene_index: sceneIndex,
      at: nowIso,
    });

    const changed = Boolean(
      session.stance_tracker.initial_stance &&
        session.stance_tracker.initial_stance !== stanceOptionId,
    );
    const hasReasoning = message.length >= 3;
    if (changed && hasReasoning) {
      session.stance_tracker.mind_changed_on_evidence = true;
      session.stance_tracker.bayesian_badge_awarded = true;
      recognitionBadge = {
        id: "bayesian_mind_change",
        title_zh: "贝叶斯证据改观勋章",
        title_en: "Bayesian Mind-Change",
        reason: pickLang(
          locale,
          `你根据新证据将立场从 ${session.stance_tracker.initial_stance} 理性更新为 ${stanceOptionId}，展现了高质量的贝叶斯修正能力。`,
          `You updated your stance from ${session.stance_tracker.initial_stance} to ${stanceOptionId} based on stronger evidence, earning Bayesian Mind-Change recognition.`,
        ),
      };
    } else if (!changed) {
      session.stance_tracker.mind_changed_on_evidence = false;
    }
  }

  // Record learner transcript turn
  const learnerEntry: ClassroomTranscriptEntry = {
    id: `tr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    scene_index: sceneIndex,
    speaker: "learner",
    speaker_name: locale === "en-US" ? "Learner" : "学习者",
    action: input.action,
    text: message || (locale === "en-US" ? `Committed stance: ${stanceOptionId}` : `提交立场选择: ${stanceOptionId}`),
    ...(stanceOptionId ? { stance_option_id: stanceOptionId } : {}),
    ...(fallacies.length ? { fallacy_flags: fallacies } : {}),
    ...(steelmanEval ? { steelman_result: steelmanEval } : {}),
    created_at: nowIso,
  };
  session.transcript.push(learnerEntry);

  // 4. Generate 2-3 Distinct Multi-Agent Replies (Live LLM if configured, else rich deterministic)
  const agentReplies = await generateFollowUpReplies({
    session,
    sceneIndex,
    action: input.action,
    message,
    stanceOptionId,
    targetAgent: input.targetAgent,
    fallacies,
    steelmanEval,
    recognitionBadge,
    cfg,
    llm: input.llm,
    nowIso,
  });

  for (const r of agentReplies) {
    session.transcript.push(r);
  }

  // 5. Append concise board notes & mirror into Scene 6 synthesis board
  const newNoteText = buildBoardNoteText({
    action: input.action,
    locale,
    message,
    stanceOptionId,
    fallacies,
    steelmanEval,
    mindChanged: session.stance_tracker.mind_changed_on_evidence,
    initialStance: session.stance_tracker.initial_stance,
  });
  const noteObj: ClassroomBoardNote = {
    id: `note_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    author: "teacher_phd",
    scene_index: sceneIndex,
    text: cleanText(newNoteText),
    created_at: nowIso,
  };
  session.board_notes.push(noteObj);
  session.deck.scenes[5].board_notes = [...session.board_notes];
  session.deck.scenes[5].stance_tracker = {
    ...session.stance_tracker,
    history: [...session.stance_tracker.history],
  };
  session.updated_at = nowIso;

  await persistClassroomSession(session, {
    cfg,
    storageDir: input.storageDir,
    pb: input.pb,
  });

  return {
    ok: true,
    session_id: session.session_id,
    scene_index: sceneIndex,
    action: input.action,
    fallacies_detected: fallacies,
    ...(steelmanEval ? { steelman_evaluation: steelmanEval } : {}),
    stance_tracker: session.stance_tracker,
    mind_changed_on_evidence: session.stance_tracker.mind_changed_on_evidence,
    ...(recognitionBadge ? { recognition_badge: recognitionBadge } : {}),
    agent_replies: agentReplies,
    board_notes: session.board_notes,
    updated_at: nowIso,
  };
}

function buildBoardNoteText(params: {
  action: ClassroomInterjectAction;
  locale: SupportedLocale;
  message: string;
  stanceOptionId: string;
  fallacies: FallacyDetection[];
  steelmanEval?: SteelmanEvaluation;
  mindChanged: boolean;
  initialStance: string | null;
}): string {
  const isEn = params.locale === "en-US";
  if (params.action === "commit_stance") {
    return isEn
      ? `Initial Blind Stance locked: ${params.stanceOptionId}${params.message ? ` (${params.message.slice(0, 72)})` : ""}`
      : `初始盲选立场已锁定: ${params.stanceOptionId}${params.message ? `（${params.message.slice(0, 48)}）` : ""}`;
  }
  if (params.action === "revote") {
    if (params.mindChanged) {
      return isEn
        ? `Bayesian Mind-Change recorded: ${params.initialStance} -> ${params.stanceOptionId} on new evidence.`
        : `记录贝叶斯证据改观: ${params.initialStance} -> ${params.stanceOptionId}。`;
    }
    return isEn
      ? `Final Re-Vote recorded: ${params.stanceOptionId} (initial stance reaffirmed).`
      : `最终复投已记录: ${params.stanceOptionId}（维持初始立场）。`;
  }
  if (params.action === "steelman_flip" && params.steelmanEval) {
    return params.steelmanEval.steelman_passed
      ? isEn
        ? `Steelman Flip passed (score ${params.steelmanEval.score}/100): opponent's core mechanism accurately restated.`
        : `30 秒钢人化反转过关（${params.steelmanEval.score}/100）：已准确还原对手核心机制。`
      : isEn
        ? `Steelman Flip revision needed: clarify opponent's strongest causal rationale without caricature.`
        : `钢人化反转待补强：需无歪曲地陈述对手最强因果理由。`;
  }
  if (params.fallacies.length > 0) {
    const cards = params.fallacies.map((f) => f.card_id).join(", ");
    return isEn
      ? `Yellow-Card coaching raised (${cards}): repair argument with verifiable primary evidence.`
      : `触发逻辑谬误黄牌提示（${cards}）：请用一手实证或因果机制补强论证。`;
  }
  return isEn
    ? `Classroom inquiry (${params.action}): ${params.message.slice(0, 80)}`
    : `课堂互动记录（${params.action}）：${params.message.slice(0, 60)}`;
}

async function generateFollowUpReplies(params: {
  session: ClassroomSessionState;
  sceneIndex: number;
  action: ClassroomInterjectAction;
  message: string;
  stanceOptionId: string;
  targetAgent?: ClassroomAgentId;
  fallacies: FallacyDetection[];
  steelmanEval?: SteelmanEvaluation;
  recognitionBadge?: ClassroomInterjectResponse["recognition_badge"];
  cfg: RuntimeConfig;
  llm?: LlmGateway | null;
  nowIso: string;
}): Promise<ClassroomTranscriptEntry[]> {
  const { session, sceneIndex, action, message, stanceOptionId, targetAgent, fallacies, steelmanEval, recognitionBadge, cfg, llm, nowIso } = params;
  const locale = session.locale;
  const isEn = locale === "en-US";
  const agentName = (id: ClassroomAgentId) => pickLang(locale, CLASSROOM_AGENTS[id].name_zh, CLASSROOM_AGENTS[id].name_en);

  // Pick 2-3 distinct speakers with targetAgent prioritized first when provided
  const orderedSpeakers: ClassroomAgentId[] = [];
  if (targetAgent && CLASSROOM_AGENTS[targetAgent]) {
    orderedSpeakers.push(targetAgent);
  }
  if (fallacies.length > 0 && !orderedSpeakers.includes("peer_skeptic")) {
    orderedSpeakers.push("peer_skeptic");
  }
  if (!orderedSpeakers.includes("teacher_phd")) {
    orderedSpeakers.push("teacher_phd");
  }
  if (!orderedSpeakers.includes("peer_empiricist")) {
    orderedSpeakers.push("peer_empiricist");
  }
  if (orderedSpeakers.length < 3 && !orderedSpeakers.includes("peer_skeptic")) {
    orderedSpeakers.push("peer_skeptic");
  }
  const activeSpeakers = orderedSpeakers.slice(0, 3);

  // Optional live LLM multi-agent reply generation
  if (isLiveClassroomLlmEnabled(cfg, llm)) {
    const sys = isEn
      ? `Generate 3 concise replies for a multi-agent classroom on "${session.topic}". Personas: teacher_phd (Dr. Lin, first-principles guide, never ghostwrites), peer_empiricist (Maya, demands real numbers/tests), peer_skeptic (Devon, flags second-order risks and fallacies). Return JSON: {"replies":[{"speaker":"teacher_phd|peer_empiricist|peer_skeptic","text":"..."}]}. Never use em-dashes.`
      : `请为「${session.topic}」多角色课堂生成 3 条简短回复。角色：teacher_phd（林博士，第一性原理引导绝不代写）、peer_empiricist（晓明，追问真实数据与测试）、peer_skeptic（锐思，指出二阶风险与逻辑谬误）。返回严格 JSON：{"replies":[{"speaker":"teacher_phd|peer_empiricist|peer_skeptic","text":"..."}]}。禁止使用破折号。`;
    const usr = JSON.stringify({
      action,
      sceneIndex,
      message,
      stanceOptionId,
      fallacies: fallacies.map((f) => ({ card_id: f.card_id, fallacy_id: f.fallacy_id })),
      steelman_passed: steelmanEval?.steelman_passed,
      mind_changed_on_evidence: session.stance_tracker.mind_changed_on_evidence,
    });
    const parsed = await callClassroomLlmJson(sys, usr, cfg, llm);
    if (parsed && Array.isArray(parsed.replies) && parsed.replies.length >= 2) {
      const valid = parsed.replies
        .filter((r): r is { speaker: ClassroomAgentId; text: string } => {
          if (!r || typeof r !== "object") return false;
          const rec = r as Record<string, unknown>;
          return (
            typeof rec.speaker === "string" &&
            rec.speaker in CLASSROOM_AGENTS &&
            typeof rec.text === "string"
          );
        })
        .slice(0, 3);
      if (valid.length >= 2) {
        return valid.map((r, idx) => ({
          id: `tr_ai_${Date.now().toString(36)}_${idx}`,
          scene_index: sceneIndex,
          speaker: r.speaker,
          speaker_name: agentName(r.speaker),
          text: cleanText(r.text),
          created_at: nowIso,
        }));
      }
    }
  }

  // Deterministic high-craft bilingual responses per persona & action
  const primaryFallacy = fallacies[0];
  const makeReplyText = (speaker: ClassroomAgentId): string => {
    if (primaryFallacy && speaker === "peer_skeptic") {
      return isEn
        ? `Constructive Yellow Card (${primaryFallacy.card_id}: ${primaryFallacy.name_en}): ${primaryFallacy.coaching_hint_en} Repair that link with one falsifiable metric and I will gladly test it.`
        : `建设性黄牌提醒（${primaryFallacy.card_id} ${primaryFallacy.name_zh}）：${primaryFallacy.coaching_hint_zh} 请换一条可证伪的数据或机制再来交锋。`;
    }

    if (action === "steelman_flip" && steelmanEval) {
      if (steelmanEval.steelman_passed) {
        if (speaker === "teacher_phd") {
          return isEn
            ? `Strong Steelman (score ${steelmanEval.score}/100). You captured the opponent's strongest rationale fairly without caricature. Now name the single falsifiable assumption where your position still wins.`
            : `钢人化复述很扎实（${steelmanEval.score}/100）：你公平还原了对手最强的理由，没有制造稻草人。接下来请点出最核心的一条可验证前提，说明为何你的方案仍然占优。`;
        }
        if (speaker === "peer_skeptic") {
          return isEn
            ? `Respect! That is a fair restatement of my case (zero YC-01 Straw Man). Now show me which second-order risk your rebuttal actually resolves.`
            : `认可这次复述，没有打稻草人（YC-01 零违规）。现在请你正面回应：你的方案到底化解了哪一条二阶风险？`;
        }
        return isEn
          ? `Now that both sides are stated at full strength, what concrete metric or 48-hour experiment decides between the two rationales?`
          : `既然双方最强理由都摆在白板上了，你会用哪一项定量指标或 48 小时实验在两者之间分出高下？`;
      }
      if (speaker === "peer_skeptic") {
        return isEn
          ? `Hold on: that Steelman misses the bar (${steelmanEval.feedback_en}). Try restating why a smart opponent chooses their option under real constraints.`
          : `先暂停一下：这次钢人化还没过关（${steelmanEval.feedback_zh}）。试着站在一位理性对手的角度，说出他们在真实约束下为什么坚持该方案。`;
      }
      if (speaker === "teacher_phd") {
        return isEn
          ? `I will not write the Steelman for you, so use this frame: "The strongest case for the other side is [mechanism], because under [constraint] it protects [outcome]." Try one more round.`
          : `我不会替你代写复述，给你一个思考脚手架：「对方最有力的理由是【机制】，因为在【约束】下它能保住【结果】。」再试一轮。`;
      }
      return isEn
        ? `Hint from the numbers: anchor your Steelman on at least one cost, error rate, or bandwidth constraint shown on the slide.`
        : `给你一个实证切口：把对手最担心的成本、误差率或人力耗时写进你的复述里。`;
    }

    if (action === "revote") {
      if (recognitionBadge) {
        if (speaker === "teacher_phd") {
          return isEn
            ? `Bayesian Mind-Change awarded! Updating from ${session.stance_tracker.initial_stance} to ${stanceOptionId} because of stronger evidence is the hallmark of scientific judgment. Record the decisive evidence on the synthesis board.`
            : `授予「贝叶斯证据改观勋章」！能依据更强证据把立场从 ${session.stance_tracker.initial_stance} 理性更新为 ${stanceOptionId}，正是高质量决策者的核心素养。`;
        }
        if (speaker === "peer_empiricist") {
          return isEn
            ? `Your shift to ${stanceOptionId} tracks the data well. What quantitative threshold in the next 30 days would prove ${stanceOptionId} is working in practice?`
            : `转向 ${stanceOptionId} 更贴合前面的指标证据。接下来 30 天里，你会设哪条量化门槛来验证 ${stanceOptionId} 真的跑通？`;
        }
        return isEn
          ? `Glad you updated on evidence, yet do not relax on ${stanceOptionId}: name one failure mode that could still break your new choice.`
          : `为你依据证据修正点赞，但对新立场 ${stanceOptionId} 仍要保持红军警惕：说出一条最可能把它打穿的失效条件。`;
      }
      if (speaker === "teacher_phd") {
        return isEn
          ? `Final stance ${stanceOptionId} recorded. Holding steady is valid when your evidence survives stress-testing; summarize the strongest counter-argument you still had to absorb.`
          : `最终复投 ${stanceOptionId} 已记录。如果原判断经受住了质询，坚持立场同样可贵；请在四栏白板补上你必须消化的最强反方担忧。`;
      }
      if (speaker === "peer_empiricist") {
        return isEn
          ? `For ${stanceOptionId}, lock down one measurable KPI and stop-loss line so you know within 2 weeks whether to stay or pivot.`
          : `既然定了 ${stanceOptionId}，请立刻写下 1 条核心 KPI 和止损红线，确保 2 周内就能用实测数据复核。`;
      }
      return isEn
        ? `Final check on ${stanceOptionId}: make sure you are staying for forward evidence rather than Sunk Cost (YC-12).`
        : `最后提醒一句：坚持 ${stanceOptionId} 是因为未来增量证据占优，而不是因为先入为主或沉没成本（YC-12）。`;
    }

    if (action === "commit_stance") {
      if (speaker === "teacher_phd") {
        return isEn
          ? `Blind initial stance ${stanceOptionId} is locked on the board. Keep this baseline visible as we test it in the sandbox and arena.`
          : `初始盲选立场 ${stanceOptionId} 已锁定到白板。带着这个基线进入沙盘实验与同伴交锋，看看新证据能否撼动它。`;
      }
      if (speaker === "peer_empiricist") {
        return isEn
          ? `You picked ${stanceOptionId}. Before defending it further, estimate two concrete numbers: its weekly operating cost and its failure rate.`
          : `你选了 ${stanceOptionId}。在继续辩护前，先估算两个硬数字：它的每周执行成本和最坏误差率是多少？`;
      }
      return isEn
        ? `Interesting pick (${stanceOptionId}). Before our next clash, prepare a 30-second Steelman for the rival option you rejected fastest.`
        : `选了 ${stanceOptionId} 很有意思。下一回合交锋前，请先准备 30 秒钢人化复述你最快排除掉的那个对手选项。`;
    }

    if (action === "challenge") {
      if (speaker === "peer_skeptic") {
        return isEn
          ? `Sharp pushback on "${session.topic}". I accept the challenge if you can show why your mechanism still holds when incentives shift under scale.`
          : `针对「${session.topic}」的反击很直接。如果你能证明规模放大、各方开始博弈绕过时这套机制依然成立，我才算你过关。`;
      }
      if (speaker === "peer_empiricist") {
        return isEn
          ? `Good challenge! Let us settle it empirically: specify sample size N, baseline comparison, and the exact metric that separates your claim from guesswork.`
          : `这个追问有锋芒！我们拿实证定输赢：请补齐样本量 N、对照组和能把你的主张与猜测区分开的硬指标。`;
      }
      return isEn
        ? `Strong peer clash. Notice how both sides rest on a hidden boundary condition; test that parameter directly in Scene 4's sandbox rather than trading slogans.`
        : `这轮交锋抓住了关键张力。双方的分歧其实落在同一个边界参数上，建议切到场景 4 互动沙盘直接调参检验，而不是停留在口头争论。`;
    }

    // Default: raise_hand
    if (speaker === "teacher_phd") {
      return isEn
        ? `Great question on "${session.topic}". Instead of handing you a canned answer, let us decompose it into two pieces: (1) which constraint is fixed right now, and (2) what single experiment proves your hypothesis?`
        : `关于「${session.topic}」这个问题切得很准。我不会直接代答，我们先拆两步：（1）当下不可更改的硬约束是什么？（2）哪一个最小实验能验证你的猜测？`;
    }
    if (speaker === "peer_empiricist") {
      return isEn
        ? `To ground your question in real numbers, check the metric block on the whiteboard and compare baseline versus after-intervention cost.`
        : `想把你的问题落到实处，可以先对照白板上的指标卡片，对比干预前后的真实成本与误差变化。`;
    }
    return isEn
      ? `One contrarian angle on your question: ask who loses if your preferred fix succeeds, and how they might adapt.`
      : `顺着你的提问补一个反方视角：如果按你想的方向改完，哪一方利益受损、他们下一步会怎么反制？`;
  };

  return activeSpeakers.map((speaker, idx) => ({
    id: `tr_ai_${Date.now().toString(36)}_${idx}`,
    scene_index: sceneIndex,
    speaker,
    speaker_name: agentName(speaker),
    text: cleanText(makeReplyText(speaker)),
    created_at: nowIso,
  }));
}

// ==================== Standalone Offline HTML Exporter ====================

export function exportStandaloneClassroomHtml(session: ClassroomSessionState): string {
  const isEn = session.locale === "en-US";
  const deck = session.deck;
  const safeTitle = escapeHtml(cleanText(deck.topic));
  const safeSummary = escapeHtml(cleanText(isEn ? deck.summary_en : deck.summary_zh));
  const s1 = deck.scenes[0];
  const s2 = deck.scenes[1];
  const s3 = deck.scenes[2];
  const s4 = deck.scenes[3];
  const s5 = deck.scenes[4];
  const s6 = deck.scenes[5];

  const blocksHtml = s1.blocks
    .map(
      (b) => `<article class="blk" data-block-id="${escapeHtml(b.id)}">
        <div class="blk-head">
          <span class="pill">${escapeHtml(cleanText(b.tag || b.id))}</span>
          ${b.formula_or_metric ? `<code class="metric">${escapeHtml(cleanText(b.formula_or_metric))}</code>` : ""}
        </div>
        <h3>${escapeHtml(cleanText(b.heading))}</h3>
        <p>${escapeHtml(cleanText(b.body))}</p>
      </article>`,
    )
    .join("\n");

  const spotlightHtml = s1.spotlight_sequence
    .map((sp, idx) => {
      const ag = CLASSROOM_AGENTS[sp.speaker];
      const spName = isEn ? ag.name_en : ag.name_zh;
      return `<li class="spot-item" data-target="${escapeHtml(sp.target_block_id)}">
        <button type="button" class="spot-btn" data-target="${escapeHtml(sp.target_block_id)}">
          <strong>#${idx + 1} ${escapeHtml(spName)}</strong>: ${escapeHtml(cleanText(sp.line))}
        </button>
      </li>`;
    })
    .join("\n");

  const dialogueHtml = s2.turns
    .map((t) => {
      const ag = CLASSROOM_AGENTS[t.speaker];
      const name = isEn ? t.speaker_name_en : t.speaker_name_zh;
      const roleTitle = isEn ? ag.title_en : ag.title_zh;
      const fal = t.referenced_fallacy_ids?.length
        ? `<span class="tag-warn">${escapeHtml(t.referenced_fallacy_ids.join(", "))}</span>`
        : "";
      return `<div class="turn" style="border-left:4px solid ${escapeHtml(ag.accent_color)}">
        <div class="turn-meta"><strong>${escapeHtml(name)}</strong> <span>(${escapeHtml(roleTitle)})</span> ${fal}</div>
        <p>${escapeHtml(cleanText(t.text))}</p>
      </div>`;
    })
    .join("\n");

  const scene3Html =
    s3.mode === "stance_vote"
      ? `<p class="lead">${escapeHtml(cleanText(s3.prompt))}</p>
         <div class="grid-2">${(s3.options || [])
           .map(
             (o) => `<div class="card">
               <h4>${escapeHtml(cleanText(o.option_id))}: ${escapeHtml(cleanText(o.label))}</h4>
               <p><strong>${isEn ? "Rationale" : "支持理由"}:</strong> ${escapeHtml(cleanText(isEn ? o.rationale_en : o.rationale_zh))}</p>
               <p><strong>${isEn ? "Second-Order Risk" : "二阶风险"}:</strong> ${escapeHtml(cleanText(isEn ? o.second_order_risk_en : o.second_order_risk_zh))}</p>
             </div>`,
           )
           .join("\n")}</div>`
      : `<p class="lead">${escapeHtml(cleanText(s3.prompt))}</p>
         <div class="stack">${(s3.questions || [])
           .map(
             (q, idx) => `<div class="card">
               <h4>Q${idx + 1}. ${escapeHtml(cleanText(q.prompt))}</h4>
               <ul>${q.options.map((op) => `<li><strong>${escapeHtml(op.id)}.</strong> ${escapeHtml(cleanText(op.text))}</li>`).join("")}</ul>
               <details><summary>${isEn ? "Reveal Explanation" : "查看解析"}</summary><p><strong>${escapeHtml(q.correct_option_id)}:</strong> ${escapeHtml(cleanText(q.explanation))}</p></details>
             </div>`,
           )
           .join("\n")}</div>`;

  const arenaHtml = `<div class="grid-2">
    <div class="card">
      <h4>${isEn ? "30-Second Steelman Flip" : "30 秒钢人化反转"}</h4>
      <p>${escapeHtml(cleanText(s5.steelman_prompt))}</p>
    </div>
    <div class="card">
      <h4>${isEn ? "Red-Team IC Defense" : "红蓝军压力质询"}</h4>
      <p>${escapeHtml(cleanText(s5.red_team_prompt))}</p>
    </div>
  </div>
  <div class="card" style="margin-top:12px">
    <h4>${isEn ? "Active Van Cleave Fallacy Watch (CC-BY-4.0)" : "本场逻辑谬误黄牌监控 (Van Cleave CC-BY-4.0)"}</h4>
    <p>${escapeHtml(s5.fallacy_watch_ids.join(" | "))}</p>
  </div>`;

  const columnsHtml = s6.columns
    .map(
      (col) => `<div class="card">
        <h4>${escapeHtml(cleanText(col.title))}</h4>
        <ul>${col.items.map((it) => `<li>${escapeHtml(cleanText(it))}</li>`).join("")}</ul>
      </div>`,
    )
    .join("\n");

  const st = session.stance_tracker;
  const stanceEvolutionHtml = `<div class="card stance-box">
    <h4>${isEn ? "Stance Evolution & Bayesian Tracking" : "立场演变与贝叶斯改观记录"}</h4>
    <p><strong>${isEn ? "Initial Stance" : "初始立场"}:</strong> ${escapeHtml(cleanText(st.initial_stance || (isEn ? "Not recorded" : "未提交")))}
       ${st.initial_reason ? `(${escapeHtml(cleanText(st.initial_reason))})` : ""}</p>
    <p><strong>${isEn ? "Final Stance" : "最终复投"}:</strong> ${escapeHtml(cleanText(st.final_stance || (isEn ? "Not recorded" : "未提交")))}
       ${st.final_reason ? `(${escapeHtml(cleanText(st.final_reason))})` : ""}</p>
    <p><strong>${isEn ? "Mind Changed on Evidence" : "基于证据更新立场"}:</strong> ${st.mind_changed_on_evidence ? (isEn ? "YES (Bayesian Mind-Change Recognized)" : "是（已获贝叶斯证据改观勋章）") : isEn ? "No" : "否"}</p>
    <p><strong>${isEn ? "Steelman Completed" : "钢人化复述过关"}:</strong> ${session.steelman_completed ? (isEn ? "YES" : "已通过") : isEn ? "Pending" : "待完成"}</p>
  </div>`;

  const boardNotesHtml = session.board_notes
    .map((n) => `<li><strong>[Scene ${n.scene_index + 1}]</strong> ${escapeHtml(cleanText(n.text))}</li>`)
    .join("\n");

  const transcriptHtml = session.transcript
    .map((tr) => {
      const flagBadge = tr.fallacy_flags?.length
        ? ` <span class="tag-warn">${escapeHtml(tr.fallacy_flags.map((f) => `${f.card_id}:${f.fallacy_id}`).join(", "))}</span>`
        : "";
      return `<div class="tr-row">
        <div class="tr-head"><strong>${escapeHtml(cleanText(tr.speaker_name))}</strong> <span>[Scene ${tr.scene_index + 1}${tr.action ? ` / ${escapeHtml(tr.action)}` : ""}]</span>${flagBadge}</div>
        <p>${escapeHtml(cleanText(tr.text))}</p>
      </div>`;
    })
    .join("\n");

  const navButtons = deck.scenes
    .map(
      (sc, idx) =>
        `<button type="button" class="nav-tab${idx === 0 ? " active" : ""}" data-scene="${idx}">${idx + 1}. ${escapeHtml(cleanText(sc.title))}</button>`,
    )
    .join("\n");

  // Scene 4 sandbox is already CSP-validated and escaped; embed in sandboxed iframe via escaped srcdoc
  const safeSandboxSrcdoc = escapeHtml(stripEmDashes(s4.html));

  const html = `<!doctype html>
<html lang="${isEn ? "en" : "zh-CN"}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; child-src 'self' about: blob:;">
  <title>${safeTitle} | ArkheCamp OpenMAIC Offline Classroom</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.55; }
    header { background: #0f172a; color: #f8fafc; padding: 20px 24px; }
    header h1 { margin: 0 0 6px; font-size: 22px; }
    header p { margin: 0; color: #cbd5e1; font-size: 14px; }
    .meta-bar { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; font-size: 12px; }
    .meta-pill { background: #1e293b; color: #e2e8f0; padding: 3px 10px; border-radius: 999px; }
    .toolbar { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 24px; background: #ffffff; border-bottom: 1px solid #e2e8f0; position: sticky; top: 0; z-index: 10; }
    .nav-tab { border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; border-radius: 8px; padding: 7px 12px; font-size: 13px; cursor: pointer; }
    .nav-tab.active { background: #1d4ed8; color: #ffffff; border-color: #1d4ed8; font-weight: 600; }
    .print-btn { margin-left: auto; border: 1px solid #0f172a; background: #ffffff; color: #0f172a; border-radius: 8px; padding: 7px 12px; font-size: 13px; cursor: pointer; font-weight: 600; }
    main { max-width: 1040px; margin: 20px auto; padding: 0 20px 40px; }
    .scene { display: none; }
    .scene.active { display: block; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }
    .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
    .card, .blk { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
    .blk.spotlight { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.2); background: #eff6ff; }
    .blk-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
    .pill { font-size: 11px; font-weight: 700; text-transform: uppercase; background: #e2e8f0; color: #334155; padding: 2px 8px; border-radius: 999px; }
    .metric { font-size: 12px; background: #eff6ff; color: #1d4ed8; padding: 2px 6px; border-radius: 6px; }
    .spot-list { list-style: none; padding: 0; margin: 14px 0 0; display: grid; gap: 8px; }
    .spot-btn { width: 100%; text-align: left; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px 12px; cursor: pointer; font-size: 13px; }
    .turn { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; }
    .turn-meta { font-size: 13px; color: #475569; margin-bottom: 4px; }
    .tag-warn { display: inline-block; font-size: 11px; font-weight: 700; background: #fef3c7; color: #92400e; padding: 2px 7px; border-radius: 999px; }
    .sandbox-frame { width: 100%; min-height: 460px; border: 1px solid #cbd5e1; border-radius: 12px; background: #ffffff; }
    .stance-box { margin-top: 14px; background: #f0fdf4; border-color: #86efac; }
    .tr-row { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; margin-bottom: 8px; }
    .tr-head { font-size: 12px; color: #475569; }
    .footer-nav { display: flex; justify-content: space-between; margin-top: 18px; }
    .step-btn { background: #0f172a; color: #ffffff; border: 0; border-radius: 8px; padding: 9px 16px; cursor: pointer; font-size: 13px; font-weight: 600; }
    @media print {
      .toolbar, .footer-nav { display: none !important; }
      .scene { display: block !important; page-break-inside: avoid; margin-bottom: 24px; }
    }
  </style>
</head>
<body>
  <header>
    <h1>${safeTitle}</h1>
    <p>${safeSummary}</p>
    <div class="meta-bar">
      <span class="meta-pill">Session: ${escapeHtml(session.session_id)}</span>
      <span class="meta-pill">Pillar: ${escapeHtml(session.pillar_type)}</span>
      <span class="meta-pill">Track: ${escapeHtml(session.track_id)}</span>
      <span class="meta-pill">Mode: ${escapeHtml(deck.generation_mode)}</span>
      <span class="meta-pill">Offline Standalone Export</span>
    </div>
  </header>
  <nav class="toolbar" aria-label="Classroom scenes">
    ${navButtons}
    <button type="button" class="print-btn" id="printBtn">${isEn ? "Print Study Notes" : "打印课堂笔记"}</button>
  </nav>
  <main>
    <section class="scene active" data-scene-panel="0">
      <h2>${escapeHtml(cleanText(s1.title))}</h2>
      <div class="grid-2">${blocksHtml}</div>
      <ul class="spot-list">${spotlightHtml}</ul>
    </section>
    <section class="scene" data-scene-panel="1">
      <h2>${escapeHtml(cleanText(s2.title))}</h2>
      ${dialogueHtml}
    </section>
    <section class="scene" data-scene-panel="2">
      <h2>${escapeHtml(cleanText(s3.title))}</h2>
      ${scene3Html}
    </section>
    <section class="scene" data-scene-panel="3">
      <h2>${escapeHtml(cleanText(s4.title))}</h2>
      <p>${escapeHtml(cleanText(s4.instructions))}</p>
      <iframe class="sandbox-frame" sandbox="allow-scripts" title="${safeTitle}" srcdoc="${safeSandboxSrcdoc}"></iframe>
    </section>
    <section class="scene" data-scene-panel="4">
      <h2>${escapeHtml(cleanText(s5.title))}</h2>
      ${arenaHtml}
    </section>
    <section class="scene" data-scene-panel="5">
      <h2>${escapeHtml(cleanText(s6.title))}</h2>
      <div class="grid-4">${columnsHtml}</div>
      ${stanceEvolutionHtml}
      <div class="card" style="margin-top:14px">
        <h4>${isEn ? "Whiteboard Notes" : "课堂白板笔记"}</h4>
        <ul>${boardNotesHtml}</ul>
      </div>
      <div style="margin-top:16px">
        <h3>${isEn ? "Full Classroom Transcript" : "完整课堂对话实录"}</h3>
        ${transcriptHtml}
      </div>
    </section>
    <div class="footer-nav">
      <button type="button" class="step-btn" id="prevBtn">${isEn ? "Previous Scene" : "上一场景"}</button>
      <button type="button" class="step-btn" id="nextBtn">${isEn ? "Next Scene" : "下一场景"}</button>
    </div>
  </main>
  <script>
    (function () {
      var current = 0;
      var tabs = Array.prototype.slice.call(document.querySelectorAll(".nav-tab"));
      var panels = Array.prototype.slice.call(document.querySelectorAll(".scene"));
      function show(idx) {
        current = Math.max(0, Math.min(panels.length - 1, idx));
        tabs.forEach(function (t, i) { t.classList.toggle("active", i === current); });
        panels.forEach(function (p, i) { p.classList.toggle("active", i === current); });
      }
      tabs.forEach(function (t) {
        t.addEventListener("click", function () { show(Number(t.getAttribute("data-scene") || "0")); });
      });
      document.getElementById("prevBtn").addEventListener("click", function () { show(current - 1); });
      document.getElementById("nextBtn").addEventListener("click", function () { show(current + 1); });
      document.getElementById("printBtn").addEventListener("click", function () { window.print(); });
      Array.prototype.slice.call(document.querySelectorAll(".spot-btn")).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var tid = btn.getAttribute("data-target");
          Array.prototype.slice.call(document.querySelectorAll(".blk")).forEach(function (b) {
            b.classList.toggle("spotlight", b.getAttribute("data-block-id") === tid);
          });
        });
      });
    })();
  </script>
</body>
</html>`;

  return stripEmDashes(html);
}

// ==================== Opt-In Multi-Role Voice Synthesis ====================

function resolveClassroomAgentRole(rawRole?: string): ClassroomAgentId {
  const r = String(rawRole || "").trim().toLowerCase();
  if (r === "peer_empiricist" || r === "empiricist" || r === "classmate" || r === "maya") {
    return "peer_empiricist";
  }
  if (r === "peer_skeptic" || r === "skeptic" || r === "challenger" || r === "devon") {
    return "peer_skeptic";
  }
  if (r === "teacher_phd" || r === "mentor" || r === "host" || r === "dr_lin" || !r) {
    return "teacher_phd";
  }
  throw new TutorHttpError(
    400,
    "VALIDATION_ERROR",
    `未知课堂角色: ${rawRole}（仅支持 teacher_phd | peer_empiricist | peer_skeptic）`,
  );
}

export async function handleClassroomVoice(
  input: ClassroomVoiceInput,
): Promise<OpenMaicVoiceResponse> {
  if (!input || typeof input !== "object") {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
  }
  if (input.card_id !== undefined && String(input.card_id).trim() !== "") {
    throw new TutorHttpError(
      400,
      "VALIDATION_ERROR",
      "知识卡严禁调用语音合成（card_id rejected）；课堂语音仅限显式自愿开启的互动课堂场景",
    );
  }
  if (input.opt_in !== true) {
    throw new TutorHttpError(
      400,
      "VALIDATION_ERROR",
      "互动课堂语音必须显式开启（opt_in 必须为 true）",
    );
  }

  const text = cleanText(input.text || "");
  if (!text || text.length > 1500) {
    throw new TutorHttpError(
      400,
      "VALIDATION_ERROR",
      "语音文本不能为空且不得超过 1500 字",
    );
  }

  const role = resolveClassroomAgentRole(input.role || input.speaker_role);
  const locale = normalizeLocale(input.locale);
  const sessionId = cleanText(input.session_id || "classroom_live");
  const persona = CLASSROOM_AGENTS[role];
  const vp = persona.voice_profile;
  const voiceHint = pickLang(locale, vp.voice_hint_zh, vp.voice_hint_en);

  const speechCue: ClassroomVoiceCue = {
    lang: locale,
    rate: vp.rate,
    pitch: vp.pitch,
    voice_hint: voiceHint,
    text,
  };
  const speechPlan = {
    text,
    lang: locale,
    rate: vp.rate,
    pitch: vp.pitch,
    voice_id: cleanText(input.voice_id || vp.openai_voice),
  };

  const voiceModeOverride = String(process.env.CLASSROOM_VOICE_MODE || "").trim().toLowerCase();
  if (voiceModeOverride === "off") {
    return {
      ok: false,
      mode: "off" as ClassroomVoiceMode,
      opt_in_verified: true,
      card_tts_disabled: true,
      session_id: sessionId,
      role,
      speaker_role: role,
      locale,
      fallback_reason:
        locale === "en-US"
          ? "Classroom voice disabled by server configuration."
          : "服务端配置已关闭课堂语音。",
    };
  }

  const ttsApiUrl = String(process.env.TTS_API_URL || "").trim();
  const ttsModel = String(process.env.TTS_MODEL || "").trim();
  if (ttsApiUrl && ttsModel) {
    try {
      const endpoint = /\/audio\/speech$/i.test(ttsApiUrl)
        ? ttsApiUrl
        : buildOpenAiEndpoint(ttsApiUrl, "/audio/speech");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const apiKey = String(
        process.env.TTS_API_KEY || process.env.LLM_API_KEY || process.env.LITELLM_API_KEY || "",
      ).trim();
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const resp = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: ttsModel,
          voice: speechPlan.voice_id,
          input: text,
          response_format: "mp3",
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer());
        return {
          ok: true,
          mode: "opt_in_server",
          opt_in_verified: true,
          card_tts_disabled: true,
          session_id: sessionId,
          role,
          speaker_role: role,
          locale,
          mime_type: String(resp.headers.get("content-type") || "audio/mpeg"),
          audio_base64: buf.toString("base64"),
          speech_cue: speechCue,
          speech_plan: speechPlan,
        };
      }
    } catch {
      // Smooth fallback to browser_speech cue when upstream server TTS fails
    }
  }

  return {
    ok: true,
    mode: "browser_speech",
    opt_in_verified: true,
    card_tts_disabled: true,
    session_id: sessionId,
    role,
    speaker_role: role,
    locale,
    speech_cue: speechCue,
    speech_plan: speechPlan,
  };
}

// ==================== Clean HTTP Route Handler ====================

function writeJson(res: ServerResponse, status: number, payload: unknown): void {
  const data = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
  });
  res.end(data);
}

export async function handleClassroomRoute(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  body: Record<string, unknown> | undefined | null,
  ctx: ClassroomRouteContext,
): Promise<boolean> {
  const normalizedPath = pathname.replace(/^\/(?:api|v1)\/tutor/, "");
  const payload = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const method = String(req.method || "GET").toUpperCase();
  const isPrivileged = ctx.user.role === "mentor" || ctx.user.role === "admin";
  const cfg = ctx.cfg || loadConfig();

  // 1. POST .../classroom/generate
  if (method === "POST" && normalizedPath === "/classroom/generate") {
    const out = await generateClassroomDeck({
      userId: ctx.user.id,
      topic: typeof payload.topic === "string" ? payload.topic : undefined,
      sourceType: (payload.sourceType || payload.source_type || "custom_topic") as ClassroomSourceType,
      sourceId:
        typeof payload.sourceId === "string"
          ? payload.sourceId
          : typeof payload.source_id === "string"
            ? payload.source_id
            : undefined,
      pastedMaterial:
        typeof payload.pastedMaterial === "string"
          ? payload.pastedMaterial
          : typeof payload.pasted_material === "string"
            ? payload.pasted_material
            : undefined,
      locale: normalizeLocale(
        typeof payload.locale === "string" ? payload.locale : ctx.user.locale,
      ),
      trackId: normalizeAudienceMode(
        typeof payload.trackId === "string"
          ? payload.trackId
          : typeof payload.track_id === "string"
            ? payload.track_id
            : ctx.user.track,
      ),
      voiceEnabled: Boolean(payload.voiceEnabled ?? payload.voice_enabled ?? false),
      storageDir: ctx.storageDir,
      pb: ctx.pb,
      llm: ctx.llm,
      cfg,
    });
    writeJson(res, 200, out);
    return true;
  }

  // 2. GET .../classroom/sessions
  if (method === "GET" && normalizedPath === "/classroom/sessions") {
    const sessions = await listClassroomSessions(ctx.user.id, {
      includeAll: isPrivileged,
      cfg,
      storageDir: ctx.storageDir,
      pb: ctx.pb,
    });
    writeJson(res, 200, { ok: true, sessions });
    return true;
  }

  // 3. POST .../classroom/voice
  if (method === "POST" && normalizedPath === "/classroom/voice") {
    const out = await handleClassroomVoice({
      opt_in: payload.opt_in as boolean | undefined,
      card_id: payload.card_id as string | undefined,
      session_id: typeof payload.session_id === "string" ? payload.session_id : undefined,
      role: typeof payload.role === "string" ? payload.role : undefined,
      speaker_role: typeof payload.speaker_role === "string" ? payload.speaker_role : undefined,
      text: typeof payload.text === "string" ? payload.text : undefined,
      locale: normalizeLocale(
        typeof payload.locale === "string" ? payload.locale : ctx.user.locale,
      ),
      voice_id: typeof payload.voice_id === "string" ? payload.voice_id : undefined,
    });
    writeJson(res, 200, out);
    return true;
  }

  // 4. POST .../classroom/sessions/:id/interject
  const interjectMatch = /^\/classroom\/sessions\/([^/]+)\/interject$/.exec(normalizedPath);
  if (method === "POST" && interjectMatch) {
    const sessionId = decodeURIComponent(interjectMatch[1]);
    const out = await handleClassroomInterject({
      sessionId,
      userId: ctx.user.id,
      sceneIndex: Number(payload.sceneIndex ?? payload.scene_index ?? 4),
      action: (payload.action || "raise_hand") as ClassroomInterjectAction,
      message: typeof payload.message === "string" ? payload.message : undefined,
      stanceOptionId:
        typeof payload.stanceOptionId === "string"
          ? payload.stanceOptionId
          : typeof payload.stance_option_id === "string"
            ? payload.stance_option_id
            : undefined,
      targetAgent:
        typeof payload.targetAgent === "string"
          ? (payload.targetAgent as ClassroomAgentId)
          : typeof payload.target_agent === "string"
            ? (payload.target_agent as ClassroomAgentId)
            : undefined,
      allowMentorOverride: isPrivileged,
      storageDir: ctx.storageDir,
      pb: ctx.pb,
      llm: ctx.llm,
      cfg,
    });
    writeJson(res, 200, out);
    return true;
  }

  // 5. GET .../classroom/sessions/:id/export-html
  const exportMatch = /^\/classroom\/sessions\/([^/]+)\/export-html$/.exec(normalizedPath);
  if (method === "GET" && exportMatch) {
    const sessionId = decodeURIComponent(exportMatch[1]);
    const session = await getClassroomSession(sessionId, {
      cfg,
      storageDir: ctx.storageDir,
      pb: ctx.pb,
    });
    if (!session) {
      throw new TutorHttpError(404, "NOT_FOUND", `课堂会话不存在: ${sessionId}`);
    }
    if (!isPrivileged && session.user_id !== ctx.user.id) {
      throw new TutorHttpError(403, "FORBIDDEN", "无权导出他人的课堂记录");
    }
    const html = exportStandaloneClassroomHtml(session);
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `inline; filename="classroom-${sanitizeSessionId(sessionId)}.html"`,
      "Content-Length": Buffer.byteLength(html),
    });
    res.end(html);
    return true;
  }

  // 6. GET .../classroom/sessions/:id
  const getMatch = /^\/classroom\/sessions\/([^/]+)$/.exec(normalizedPath);
  if (method === "GET" && getMatch) {
    const sessionId = decodeURIComponent(getMatch[1]);
    const session = await getClassroomSession(sessionId, {
      cfg,
      storageDir: ctx.storageDir,
      pb: ctx.pb,
    });
    if (!session) {
      throw new TutorHttpError(404, "NOT_FOUND", `课堂会话不存在: ${sessionId}`);
    }
    if (!isPrivileged && session.user_id !== ctx.user.id) {
      throw new TutorHttpError(403, "FORBIDDEN", "无权查看他人的课堂记录");
    }
    writeJson(res, 200, session);
    return true;
  }

  return false;
}
