import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ARKHE_CONUNDRUMS,
  ARKHESIM_SCENARIOS,
  DEBATE_MOTIONS,
  ELECTIVE_TRACKS,
  HBS_CASE_DOSSIERS,
  KNOWLEDGE_TIERS,
  LOGICAL_FALLACY_CARDS,
  PAPER_TEARDOWN_GUIDES,
} from '@/data/curriculumCatalog';
import { pb, TUTOR_API_URL } from '@/services/pb';
import {
  IconBook,
  IconCheck,
  IconCpu,
  IconDoc,
  IconExternal,
  IconGrid,
  IconHand,
  IconRefresh,
  IconSend,
  IconShieldCheck,
  IconSpark,
  IconStage,
  IconTarget,
} from '@/components/Icons';
import {
  TRANSFORMER_KINGDOM_WORLDS,
  TransformerKingdomModal,
  matchTransformerKingdomWorld,
} from '@/components/TransformerKingdomModal';
import { SparkHearthModal } from '@/components/SparkHearthModal';

// ==================== Props & API Contracts ====================

export type ClassroomTrackId = 'track_a' | 'track_b' | 'track_c' | 'adult';

export interface ImmersiveClassroomPageProps {
  lang: 'zh' | 'en';
  initialSourceType?: string;
  initialSourceId?: string;
  initialCustomTopic?: string;
  trackId?: ClassroomTrackId;
  onBack?: () => void;
}

type ClassroomAgentId = 'teacher_phd' | 'peer_empiricist' | 'peer_skeptic';

type BackendSourceType =
  | 'custom_topic'
  | 'lesson'
  | 'conundrum'
  | 'case'
  | 'paper'
  | 'debate'
  | 'simulation';

type PickerCategoryId =
  | 'conundrum'
  | 'case'
  | 'paper'
  | 'debate'
  | 'simulation'
  | 'elective_knowledge'
  | 'custom_topic';

type ClassroomInterjectAction =
  | 'raise_hand'
  | 'challenge'
  | 'commit_stance'
  | 'steelman_flip'
  | 'revote';

interface ClassroomAgentPersona {
  id: ClassroomAgentId;
  name_en: string;
  name_zh: string;
  title_en: string;
  title_zh: string;
  role_summary_en: string;
  role_summary_zh: string;
  avatar: string;
  accent_color: string;
  voice_profile: {
    openai_voice: string;
    rate: number;
    pitch: number;
    voice_hint_zh: string;
    voice_hint_en: string;
  };
}

interface SlideVisualBlock {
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

interface SpotlightStep {
  target_block_id: string;
  speaker: ClassroomAgentId;
  line_zh: string;
  line_en: string;
  line: string;
}

interface SlideBoardScene {
  index: 0;
  id: 'scene_1_slide_board';
  type: 'slide_board';
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  blocks: SlideVisualBlock[];
  spotlight_sequence: SpotlightStep[];
}

interface ClassroomDialogueTurn {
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

interface MultiAgentDialogueScene {
  index: 1;
  id: 'scene_2_multi_agent_dialogue';
  type: 'multi_agent_dialogue';
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  core_tension_zh: string;
  core_tension_en: string;
  turns: ClassroomDialogueTurn[];
}

interface StanceOption {
  option_id: string;
  label_zh: string;
  label_en: string;
  label: string;
  rationale_zh: string;
  rationale_en: string;
  second_order_risk_zh: string;
  second_order_risk_en: string;
}

interface ConceptQuizQuestion {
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

interface StanceOrQuizScene {
  index: 2;
  id: 'scene_3_stance_or_quiz';
  type: 'stance_or_quiz';
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  mode: 'stance_vote' | 'concept_quiz';
  prompt_zh: string;
  prompt_en: string;
  prompt: string;
  options?: StanceOption[];
  questions?: ConceptQuizQuestion[];
}

interface SandboxExperimentScene {
  index: 3;
  id: 'scene_4_sandbox_experiment';
  type: 'sandbox_experiment';
  title_zh: string;
  title_en: string;
  title: string;
  duration_minutes: number;
  experiment_kind: string;
  instructions_zh: string;
  instructions_en: string;
  instructions: string;
  html: string;
  csp_validated: true;
  practice_only: true;
}

interface InteractiveArenaScene {
  index: 4;
  id: 'scene_5_interactive_arena';
  type: 'interactive_arena';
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
  prompt_cues: Array<{
    action: ClassroomInterjectAction;
    label_zh: string;
    label_en: string;
    label: string;
  }>;
  fallacy_watch_ids: string[];
  fallacy_detector_enabled: true;
}

interface SynthesisColumn {
  key: 'diagnosis' | 'options' | 'quantitative_evidence' | 'fatal_risks';
  title_zh: string;
  title_en: string;
  title: string;
  items_zh: string[];
  items_en: string[];
  items: string[];
}

interface StanceHistoryEvent {
  type: 'initial_commit' | 'revote';
  option_id: string;
  reason: string;
  scene_index: number;
  at: string;
}

interface StanceTrackerState {
  initial_stance: string | null;
  initial_reason: string | null;
  final_stance: string | null;
  final_reason: string | null;
  mind_changed_on_evidence: boolean;
  bayesian_badge_awarded: boolean;
  history: StanceHistoryEvent[];
}

interface ClassroomBoardNote {
  id: string;
  author: ClassroomAgentId | 'learner';
  scene_index: number;
  text: string;
  created_at: string;
}

interface SynthesisBoardScene {
  index: 5;
  id: 'scene_6_synthesis_board';
  type: 'synthesis_board';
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

interface ClassroomDeck {
  deck_id: string;
  topic: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  source_type: BackendSourceType;
  source_id: string | null;
  pillar_type: string;
  locale: 'zh-CN' | 'en-US';
  track_id: ClassroomTrackId;
  generation_mode: 'live_llm' | 'deterministic_offline';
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

interface FallacyDetection {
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
  severity: 'yellow_card';
  source_license: 'CC-BY-4.0';
}

interface SteelmanEvaluation {
  steelman_passed: boolean;
  score: number;
  feedback_zh: string;
  feedback_en: string;
  feedback: string;
  missing_elements: string[];
}

interface ClassroomTranscriptEntry {
  id: string;
  scene_index: number;
  speaker: ClassroomAgentId | 'learner';
  speaker_name: string;
  action?: ClassroomInterjectAction;
  text: string;
  stance_option_id?: string;
  fallacy_flags?: FallacyDetection[];
  steelman_result?: SteelmanEvaluation;
  created_at: string;
}

interface ClassroomSessionState {
  session_id: string;
  user_id: string;
  topic: string;
  source_type: BackendSourceType;
  source_id: string | null;
  pillar_type: string;
  locale: 'zh-CN' | 'en-US';
  track_id: ClassroomTrackId;
  voice_enabled: boolean;
  deck: ClassroomDeck;
  transcript: ClassroomTranscriptEntry[];
  stance_tracker: StanceTrackerState;
  steelman_completed: boolean;
  fallacies_flagged_count: number;
  board_notes: ClassroomBoardNote[];
  created_at: string;
  updated_at: string;
}

interface SavedSessionSummary {
  session_id: string;
  user_id: string;
  topic: string;
  source_type: BackendSourceType;
  source_id: string | null;
  pillar_type: string;
  locale: 'zh-CN' | 'en-US';
  track_id: ClassroomTrackId;
  voice_enabled: boolean;
  steelman_completed: boolean;
  fallacies_flagged_count: number;
  mind_changed_on_evidence: boolean;
  scene_count: number;
  created_at: string;
  updated_at: string;
}

interface ClassroomInterjectResponse {
  ok: true;
  session_id: string;
  scene_index: number;
  action: ClassroomInterjectAction;
  fallacies_detected: FallacyDetection[];
  steelman_evaluation?: SteelmanEvaluation;
  stance_tracker: StanceTrackerState;
  mind_changed_on_evidence: boolean;
  recognition_badge?: {
    id: 'bayesian_mind_change';
    title_zh: string;
    title_en: string;
    reason: string;
  };
  agent_replies: ClassroomTranscriptEntry[];
  board_notes: ClassroomBoardNote[];
  updated_at: string;
}

interface ClassroomVoiceResponse {
  ok: boolean;
  mode: 'off' | 'browser_speech' | 'opt_in_server';
  opt_in_verified: boolean;
  card_tts_disabled: boolean;
  session_id: string;
  role: ClassroomAgentId;
  speaker_role: ClassroomAgentId;
  locale: 'zh-CN' | 'en-US';
  mime_type?: string;
  audio_base64?: string;
  fallback_reason?: string;
  speech_cue?: {
    lang: string;
    rate: number;
    pitch: number;
    voice_hint: string;
    text: string;
  };
  speech_plan?: {
    text: string;
    lang: string;
    rate: number;
    pitch: number;
    voice_id: string;
  };
}

interface ArenaExchange {
  id: string;
  sceneIndex: number;
  action: ClassroomInterjectAction;
  targetAgent?: ClassroomAgentId;
  learnerMessage: string;
  stanceOptionId?: string;
  fallacies: FallacyDetection[];
  steelman?: SteelmanEvaluation;
  recognitionBadge?: ClassroomInterjectResponse['recognition_badge'];
  replies: ClassroomTranscriptEntry[];
  createdAt: string;
}

interface CatalogPickerOption {
  id: string;
  backendType: BackendSourceType;
  code: string;
  titleZh: string;
  titleEn: string;
  summaryZh: string;
  summaryEn: string;
}

// ==================== Static Metadata & Helpers ====================

const AGENT_META: Record<
  ClassroomAgentId,
  {
    nameZh: string;
    nameEn: string;
    roleZh: string;
    roleEn: string;
    shortBadgeZh: string;
    shortBadgeEn: string;
    accent: string;
    wash: string;
    edge: string;
    initial: string;
  }
> = {
  teacher_phd: {
    nameZh: '林博士',
    nameEn: 'Dr. Lin',
    roleZh: '首席博士导师',
    roleEn: 'Lead Mentor',
    shortBadgeZh: '导师',
    shortBadgeEn: 'Lead Mentor',
    accent: '#1d4ed8',
    wash: '#eff6ff',
    edge: '#bfdbfe',
    initial: 'L',
  },
  peer_empiricist: {
    nameZh: '晓明',
    nameEn: 'Maya',
    roleZh: '实证构建者同伴',
    roleEn: 'Empirical Peer',
    shortBadgeZh: '实证同伴',
    shortBadgeEn: 'Empirical Peer',
    accent: '#047857',
    wash: '#ecfdf5',
    edge: '#a7f3d0',
    initial: 'M',
  },
  peer_skeptic: {
    nameZh: '锐思',
    nameEn: 'Devon',
    roleZh: '魔鬼代言人挑战者',
    roleEn: 'Skeptical Challenger',
    shortBadgeZh: '反方挑战',
    shortBadgeEn: 'Skeptical Challenger',
    accent: '#b45309',
    wash: '#fffbeb',
    edge: '#fde68a',
    initial: 'D',
  },
};

const SCENE_PILLS: Array<{ index: number; shortZh: string; shortEn: string }> = [
  { index: 0, shortZh: '1. 白板聚光灯', shortEn: '1. Board' },
  { index: 1, shortZh: '2. 多角色交锋', shortEn: '2. Multi-Agent Clash' },
  { index: 2, shortZh: '3. 立场与检测', shortEn: '3. Stance/Quiz' },
  { index: 3, shortZh: '4. 互动沙盘', shortEn: '4. Live Sandbox' },
  { index: 4, shortZh: '5. 你的回合', shortEn: '5. Your Turn' },
  { index: 5, shortZh: '6. 四栏总结', shortEn: '6. Synthesis' },
];

const FALLBACK_REVOTE_OPTIONS: StanceOption[] = [
  {
    option_id: 'A',
    label_zh: '方案 A: 强约束验证优先',
    label_en: 'Option A: Guardrail-First Validation',
    label: 'Option A',
    rationale_zh: '优先确保硬约束与可验证数据过关再扩量。',
    rationale_en: 'Ensure hard constraints and verifiable metrics pass before scaling.',
    second_order_risk_zh: '前期迭代节奏偏慢，需防止错失窗口。',
    second_order_risk_en: 'Slower initial pace may risk missing narrow market windows.',
  },
  {
    option_id: 'B',
    label_zh: '方案 B: 轻量原型快速试错',
    label_en: 'Option B: Rapid Lightweight Prototype',
    label: 'Option B',
    rationale_zh: '用 48 小时低成本最小实验先收集真实反馈。',
    rationale_en: 'Run a low-cost 48-hour experiment to harvest primary field feedback.',
    second_order_risk_zh: '若缺少止损指标容易陷入盲目试错。',
    second_order_risk_en: 'Without stop-loss metrics, rapid trials risk unfocused churn.',
  },
  {
    option_id: 'C',
    label_zh: '方案 C: 分层混合折中路径',
    label_en: 'Option C: Tiered Hybrid Path',
    label: 'Option C',
    rationale_zh: '核心边界用确定性规则，外围体验做低成本试点。',
    rationale_en: 'Keep deterministic guardrails on core boundaries while piloting outer flows.',
    second_order_risk_zh: '复杂度上升，需警惕维护开销。',
    second_order_risk_en: 'Higher coordination overhead can slow small teams.',
  },
  {
    option_id: 'D',
    label_zh: '方案 D: 补充反证后再决策',
    label_en: 'Option D: Gather Counter-Evidence First',
    label: 'Option D',
    rationale_zh: '当前关键参数不确定性过高，先补齐反例样本。',
    rationale_en: 'Uncertainty on key parameters is too high; collect falsifying data first.',
    second_order_risk_zh: '过度调研可能拖延实际交付。',
    second_order_risk_en: 'Over-researching can delay concrete shipping.',
  },
];

function buildAuthHeaders(lang: 'zh' | 'en', includeJsonContentType = true): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Arkhe-Locale': lang === 'en' ? 'en-US' : 'zh-CN',
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  }
  return headers;
}

async function readApiError(res: Response, lang: 'zh' | 'en'): Promise<string> {
  try {
    const parsed = (await res.json()) as { error?: { code?: string; message?: string } };
    if (parsed?.error?.message) {
      return `${parsed.error.code || res.status}: ${parsed.error.message}`;
    }
  } catch {
    // ignore json parse failure
  }
  return lang === 'en'
    ? `Classroom API error (HTTP ${res.status})`
    : `互动课堂服务请求失败 (HTTP ${res.status})`;
}

function mapInitialSourceCategory(rawType?: string, rawId?: string): PickerCategoryId {
  const t = String(rawType || '').trim().toLowerCase();
  const id = String(rawId || '').trim().toLowerCase();
  if (t === 'conundrum' || id.startsWith('conundrum-')) return 'conundrum';
  if (t === 'case' || t === 'hbs_case' || id.startsWith('case-')) return 'case';
  if (t === 'paper' || t === 'paper_teardown' || id.startsWith('paper-')) return 'paper';
  if (t === 'debate' || t === 'structured_debate' || id.startsWith('motion-') || id.startsWith('debate-')) {
    return 'debate';
  }
  if (t === 'simulation' || t === 'cross_disciplinary' || id.startsWith('sim-')) return 'simulation';
  if (
    t === 'elective' ||
    t === 'knowledge' ||
    t === 'knowledge_frontier' ||
    t === 'lesson' ||
    id.startsWith('elective-') ||
    id.startsWith('knowledge-')
  ) {
    return 'elective_knowledge';
  }
  if (t === 'custom_topic' || t === 'custom') return 'custom_topic';
  return 'conundrum';
}

function formatShortTime(iso: string, lang: 'zh' | 'en'): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Date(ts).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16);
  }
}

const IconSpeaker: React.FC<{ size?: number; muted?: boolean }> = ({ size = 15, muted = false }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="ic"
    aria-hidden="true"
  >
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    {muted ? (
      <>
        <line x1="23" y1="9" x2="17" y2="15" />
        <line x1="17" y1="9" x2="23" y2="15" />
      </>
    ) : (
      <>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </>
    )}
  </svg>
);

const IconPlay: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className="ic"
    aria-hidden="true"
  >
    <polygon points="6 4 20 12 6 20 6 4" />
  </svg>
);

const IconStop: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className="ic"
    aria-hidden="true"
  >
    <rect x="5" y="5" width="14" height="14" rx="2" />
  </svg>
);

const IconDownload: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="ic"
    aria-hidden="true"
  >
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

const IconArrowLeft: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="ic"
    aria-hidden="true"
  >
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </svg>
);

// ==================== Component ====================

export const ImmersiveClassroomPage: React.FC<ImmersiveClassroomPageProps> = ({
  lang,
  initialSourceType,
  initialSourceId,
  initialCustomTopic,
  trackId = 'track_b',
  onBack,
}) => {
  const isEn = lang === 'en';
  const t = useCallback((zh: string, en: string) => (isEn ? en : zh), [isEn]);

  // Catalog groupings for launcher
  const catalogByCategory = useMemo<Record<Exclude<PickerCategoryId, 'custom_topic'>, CatalogPickerOption[]>>(
    () => ({
      conundrum: ARKHE_CONUNDRUMS.map((item, idx) => ({
        id: item.id,
        backendType: 'conundrum',
        code: `C${String(idx + 1).padStart(2, '0')}`,
        titleZh: item.title_zh,
        titleEn: item.title_en,
        summaryZh: item.summary_zh,
        summaryEn: item.summary_en,
      })),
      case: HBS_CASE_DOSSIERS.map((item, idx) => ({
        id: item.id,
        backendType: 'case',
        code: `HBS-${idx + 1}`,
        titleZh: item.title_zh,
        titleEn: item.title_en,
        summaryZh: item.summary_zh,
        summaryEn: item.summary_en,
      })),
      paper: PAPER_TEARDOWN_GUIDES.map((item, idx) => ({
        id: item.id,
        backendType: 'paper',
        code: `P${idx + 1}`,
        titleZh: item.title_zh,
        titleEn: item.title_en,
        summaryZh: item.summary_zh,
        summaryEn: item.summary_en,
      })),
      debate: DEBATE_MOTIONS.map((item, idx) => ({
        id: item.id,
        backendType: 'debate',
        code: `D${String(idx + 1).padStart(2, '0')}`,
        titleZh: item.title_zh,
        titleEn: item.title_en,
        summaryZh: item.motion_zh,
        summaryEn: item.motion_en,
      })),
      simulation: ARKHESIM_SCENARIOS.map((item, idx) => ({
        id: item.id,
        backendType: 'simulation',
        code: `SIM-${idx + 1}`,
        titleZh: item.title_zh,
        titleEn: item.title_en,
        summaryZh: item.summary_zh,
        summaryEn: item.summary_en,
      })),
      elective_knowledge: [
        ...ELECTIVE_TRACKS.map((item) => ({
          id: item.id,
          backendType: 'lesson' as const,
          code: item.code,
          titleZh: item.title_zh,
          titleEn: item.title_en,
          summaryZh: item.summary_zh,
          summaryEn: item.summary_en,
        })),
        ...KNOWLEDGE_TIERS.map((item) => ({
          id: item.id,
          backendType: 'lesson' as const,
          code: item.code,
          titleZh: item.title_zh,
          titleEn: item.title_en,
          summaryZh: item.summary_zh,
          summaryEn: item.summary_en,
        })),
      ],
    }),
    [],
  );

  const fallacyLookup = useMemo(() => {
    const map = new Map<string, (typeof LOGICAL_FALLACY_CARDS)[number]>();
    for (const card of LOGICAL_FALLACY_CARDS) {
      map.set(card.card_id.toUpperCase(), card);
    }
    return map;
  }, []);

  const initialCategory = useMemo<PickerCategoryId>(() => {
    const mapped = mapInitialSourceCategory(initialSourceType, initialSourceId);
    if (mapped === 'custom_topic') return 'custom_topic';
    if (initialCustomTopic && initialSourceId) {
      const existsInStatic = catalogByCategory[mapped].some((item) => item.id === initialSourceId);
      if (!existsInStatic) return 'custom_topic';
    }
    if (initialCustomTopic && !initialSourceId) return 'custom_topic';
    return mapped;
  }, [catalogByCategory, initialCustomTopic, initialSourceId, initialSourceType]);

  const [pickerCategory, setPickerCategory] = useState<PickerCategoryId>(initialCategory);
  const [selectedSourceId, setSelectedSourceId] = useState<string>(() => {
    if (initialCategory === 'custom_topic') return '';
    const list = catalogByCategory[initialCategory];
    if (initialSourceId) {
      const hit = list.find((item) => item.id === initialSourceId);
      if (hit) return hit.id;
    }
    return list[0]?.id ?? '';
  });
  const [customTopic, setCustomTopic] = useState(initialCustomTopic || '');
  const [pastedMaterial, setPastedMaterial] = useState('');

  // Saved sessions & active classroom session
  const [savedSessions, setSavedSessions] = useState<SavedSessionSummary[]>([]);
  const [sessionsMenuOpen, setSessionsMenuOpen] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [session, setSession] = useState<ClassroomSessionState | null>(null);
  const [generating, setGenerating] = useState(false);
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [exportingHtml, setExportingHtml] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // 6-scene stage state
  const [activeScene, setActiveScene] = useState<number>(0);
  const [spotlightIndex, setSpotlightIndex] = useState<number>(0);
  const [sandboxKey, setSandboxKey] = useState<number>(0);
  const [sandboxExpanded, setSandboxExpanded] = useState<boolean>(false);

  // Scene 3 state (Stance Vote / Concept Quiz)
  const [selectedStanceOption, setSelectedStanceOption] = useState<string>('');
  const [stanceReason, setStanceReason] = useState<string>('');
  const [committingStance, setCommittingStance] = useState<boolean>(false);
  const [stanceReplies, setStanceReplies] = useState<ClassroomTranscriptEntry[]>([]);
  const [stanceFallacies, setStanceFallacies] = useState<FallacyDetection[]>([]);
  const [quizSelections, setQuizSelections] = useState<Record<string, string>>({});
  const [quizRevealed, setQuizRevealed] = useState<Record<string, boolean>>({});

  // Scene 5 Interactive Arena state
  const [arenaAction, setArenaAction] = useState<'raise_hand' | 'challenge' | 'steelman_flip'>(
    'raise_hand',
  );
  const [arenaTargetAgent, setArenaTargetAgent] = useState<ClassroomAgentId | 'auto'>('auto');
  const [arenaMessage, setArenaMessage] = useState<string>('');
  const [submittingArena, setSubmittingArena] = useState<boolean>(false);
  const [arenaExchanges, setArenaExchanges] = useState<ArenaExchange[]>([]);

  // Scene 6 Final Re-Vote state
  const [revoteOption, setRevoteOption] = useState<string>('');
  const [revoteReason, setRevoteReason] = useState<string>('');
  const [submittingRevote, setSubmittingRevote] = useState<boolean>(false);
  const [revoteBadge, setRevoteBadge] = useState<ClassroomInterjectResponse['recognition_badge'] | null>(null);
  const [revoteReplies, setRevoteReplies] = useState<ClassroomTranscriptEntry[]>([]);

  // Opt-In Per-Role Voice Control (strictly defaults OFF until user clicks)
  const [voiceOptIn, setVoiceOptIn] = useState<boolean>(false);
  const [playingSpeechId, setPlayingSpeechId] = useState<string | null>(null);
  const [voiceModeTag, setVoiceModeTag] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [tkModalOpen, setTkModalOpen] = useState<boolean>(false);
  const [tkInitialWorld, setTkInitialWorld] = useState<number>(0);
  const [shModalOpen, setShModalOpen] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoBootedRef = useRef<boolean>(false);

  // Sync category dropdown when switching pickerCategory
  const handleSelectCategory = (cat: PickerCategoryId) => {
    setPickerCategory(cat);
    if (cat !== 'custom_topic') {
      const list = catalogByCategory[cat];
      setSelectedSourceId(list[0]?.id ?? '');
    }
  };

  const selectedCatalogItem = useMemo(() => {
    if (pickerCategory === 'custom_topic') return null;
    const list = catalogByCategory[pickerCategory];
    return list.find((item) => item.id === selectedSourceId) ?? list[0] ?? null;
  }, [catalogByCategory, pickerCategory, selectedSourceId]);

  const stopAllVoice = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore audio stop error
      }
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech synthesis error
      }
    }
    setPlayingSpeechId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopAllVoice();
    };
  }, [stopAllVoice]);

  const handleToggleVoiceOptIn = () => {
    setVoiceError(null);
    setVoiceOptIn((prev) => {
      if (prev) {
        stopAllVoice();
      }
      return !prev;
    });
  };

  const handlePlayVoiceLine = async (
    lineKey: string,
    role: ClassroomAgentId,
    text: string,
  ) => {
    if (!text.trim()) return;
    setVoiceError(null);

    if (playingSpeechId === lineKey) {
      stopAllVoice();
      return;
    }

    // Clicking Play on a specific agent line is an explicit user opt-in gesture
    if (!voiceOptIn) {
      setVoiceOptIn(true);
    }

    stopAllVoice();
    setPlayingSpeechId(lineKey);

    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/classroom/voice`, {
        method: 'POST',
        headers: buildAuthHeaders(lang),
        body: JSON.stringify({
          opt_in: true,
          session_id: session?.session_id || 'classroom_live',
          role,
          text: text.slice(0, 1450),
          locale: isEn ? 'en-US' : 'zh-CN',
        }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, lang));
      }
      const data = (await res.json()) as ClassroomVoiceResponse;
      if (!data.ok || data.mode === 'off') {
        setPlayingSpeechId(null);
        setVoiceError(
          data.fallback_reason ||
            t('服务端当前关闭了课堂语音合成。', 'Server voice synthesis is currently turned off.'),
        );
        return;
      }

      if (data.mode === 'opt_in_server' && data.audio_base64) {
        setVoiceModeTag(t('服务端分角色音色', 'Server Role Audio'));
        const mime = data.mime_type || 'audio/mpeg';
        const audio = new Audio(`data:${mime};base64,${data.audio_base64}`);
        audioRef.current = audio;
        audio.onended = () => {
          if (audioRef.current === audio) audioRef.current = null;
          setPlayingSpeechId((cur) => (cur === lineKey ? null : cur));
        };
        audio.onerror = () => {
          if (audioRef.current === audio) audioRef.current = null;
          setPlayingSpeechId((cur) => (cur === lineKey ? null : cur));
          setVoiceError(t('音频解码播放失败，已停止。', 'Audio playback failed.'));
        };
        await audio.play();
        return;
      }

      if (data.mode === 'browser_speech') {
        setVoiceModeTag(t('浏览器分角色语速音调', 'Browser Speech Cue'));
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          setPlayingSpeechId(null);
          setVoiceError(
            t('当前浏览器不支持 Web Speech 语音接口。', 'Web Speech synthesis is unavailable in this browser.'),
          );
          return;
        }
        const cue = data.speech_cue || data.speech_plan;
        const utter = new SpeechSynthesisUtterance(cue?.text || text);
        utter.lang = cue?.lang || (isEn ? 'en-US' : 'zh-CN');
        utter.rate = typeof cue?.rate === 'number' ? cue.rate : 1.0;
        utter.pitch = typeof cue?.pitch === 'number' ? cue.pitch : 1.0;
        utter.onend = () => {
          setPlayingSpeechId((cur) => (cur === lineKey ? null : cur));
        };
        utter.onerror = () => {
          setPlayingSpeechId((cur) => (cur === lineKey ? null : cur));
        };
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
        return;
      }

      setPlayingSpeechId(null);
    } catch (err) {
      setPlayingSpeechId(null);
      setVoiceError(err instanceof Error ? err.message : String(err));
    }
  };

  // Load saved sessions
  const fetchSavedSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/classroom/sessions`, {
        method: 'GET',
        headers: buildAuthHeaders(lang, false),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; sessions?: SavedSessionSummary[] };
      if (Array.isArray(data.sessions)) {
        setSavedSessions(data.sessions);
      }
    } catch {
      // keep silent on initial offline poll
    } finally {
      setLoadingSessions(false);
    }
  }, [lang]);

  useEffect(() => {
    void fetchSavedSessions();
  }, [fetchSavedSessions]);

  const hydrateSessionUi = useCallback((loaded: ClassroomSessionState) => {
    setSession(loaded);
    setActiveScene(0);
    setSpotlightIndex(0);
    setSandboxKey((k) => k + 1);
    setSelectedStanceOption(loaded.stance_tracker.initial_stance || '');
    setStanceReason(loaded.stance_tracker.initial_reason || '');
    setStanceReplies([]);
    setStanceFallacies([]);
    setQuizSelections({});
    setQuizRevealed({});
    setRevoteOption(loaded.stance_tracker.final_stance || loaded.stance_tracker.initial_stance || '');
    setRevoteReason(loaded.stance_tracker.final_reason || '');
    setRevoteReplies([]);
    setRevoteBadge(
      loaded.stance_tracker.bayesian_badge_awarded
        ? {
            id: 'bayesian_mind_change',
            title_zh: '贝叶斯证据改观勋章',
            title_en: 'Bayesian Mind-Change',
            reason: `${loaded.stance_tracker.initial_stance || '?'} -> ${loaded.stance_tracker.final_stance || '?'}`,
          }
        : null,
    );

    // Rebuild past arena exchanges from transcript
    const rebuilt: ArenaExchange[] = [];
    for (let i = 0; i < loaded.transcript.length; i += 1) {
      const entry = loaded.transcript[i];
      if (
        entry.speaker === 'learner' &&
        (entry.action === 'raise_hand' ||
          entry.action === 'challenge' ||
          entry.action === 'steelman_flip')
      ) {
        const replies: ClassroomTranscriptEntry[] = [];
        let j = i + 1;
        while (j < loaded.transcript.length && loaded.transcript[j].speaker !== 'learner') {
          replies.push(loaded.transcript[j]);
          j += 1;
        }
        rebuilt.push({
          id: entry.id,
          sceneIndex: entry.scene_index,
          action: entry.action,
          learnerMessage: entry.text,
          stanceOptionId: entry.stance_option_id,
          fallacies: entry.fallacy_flags || [],
          steelman: entry.steelman_result,
          replies,
          createdAt: entry.created_at,
        });
      }
    }
    setArenaExchanges(rebuilt);
  }, []);

  const handleGenerateClassroom = useCallback(
    async (override?: {
      sourceType: BackendSourceType;
      sourceId?: string;
      topic?: string;
      pastedMaterial?: string;
    }) => {
      setErrorMsg(null);
      setStatusNotice(null);
      stopAllVoice();

      let reqSourceType: BackendSourceType;
      let reqSourceId: string | undefined;
      let reqTopic: string | undefined;
      let reqPasted: string | undefined;

      if (override) {
        reqSourceType = override.sourceType;
        reqSourceId = override.sourceId;
        reqTopic = override.topic;
        reqPasted = override.pastedMaterial;
      } else if (pickerCategory === 'custom_topic') {
        reqSourceType = 'custom_topic';
        reqTopic = customTopic.trim();
        reqPasted = pastedMaterial.trim();
        if (!reqTopic && !reqPasted) {
          setErrorMsg(
            t(
              '请输入自定义主题标题或粘贴一段学习笔记后再生成 6 幕课堂。',
              'Enter a custom topic title or paste study notes before generating a 6-scene classroom.',
            ),
          );
          return;
        }
      } else {
        const picked = selectedCatalogItem;
        if (!picked) return;
        reqSourceType = picked.backendType;
        reqSourceId = picked.id;
        reqTopic = isEn ? picked.titleEn : picked.titleZh;
      }

      setGenerating(true);
      try {
        const res = await fetch(`${TUTOR_API_URL}/api/tutor/classroom/generate`, {
          method: 'POST',
          headers: buildAuthHeaders(lang),
          body: JSON.stringify({
            source_type: reqSourceType,
            source_id: reqSourceId,
            topic: reqTopic,
            pasted_material: reqPasted,
            locale: isEn ? 'en-US' : 'zh-CN',
            track_id: trackId,
            voice_enabled: voiceOptIn,
          }),
        });
        if (!res.ok) {
          throw new Error(await readApiError(res, lang));
        }
        const created = (await res.json()) as ClassroomSessionState;
        hydrateSessionUi(created);
        setStatusNotice(
          t(
            `已生成 6 幕互动课堂：${created.topic}`,
            `Generated 6-scene interactive classroom: ${created.topic}`,
          ),
        );
        void fetchSavedSessions();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setGenerating(false);
      }
    },
    [
      customTopic,
      fetchSavedSessions,
      hydrateSessionUi,
      isEn,
      lang,
      pastedMaterial,
      pickerCategory,
      selectedCatalogItem,
      stopAllVoice,
      t,
      trackId,
      voiceOptIn,
    ],
  );

  // Auto-launch if deep-linked with explicit initialSourceId or initialCustomTopic
  useEffect(() => {
    if (autoBootedRef.current || (!initialSourceId && !initialCustomTopic)) return;
    autoBootedRef.current = true;
    if (initialCategory !== 'custom_topic' && initialSourceId) {
      const picked = catalogByCategory[initialCategory].find((i) => i.id === initialSourceId);
      if (picked) {
        void handleGenerateClassroom({
          sourceType: picked.backendType,
          sourceId: picked.id,
          topic: isEn ? picked.titleEn : picked.titleZh,
        });
        return;
      }
    }
    if (initialCustomTopic?.trim()) {
      void handleGenerateClassroom({
        sourceType: 'custom_topic',
        sourceId: initialSourceId,
        topic: initialCustomTopic.trim(),
      });
    }
  }, [catalogByCategory, handleGenerateClassroom, initialCategory, initialCustomTopic, initialSourceId, isEn]);

  const handleLoadSavedSession = async (sessionId: string) => {
    setErrorMsg(null);
    setStatusNotice(null);
    stopAllVoice();
    setLoadingSessionId(sessionId);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'GET',
          headers: buildAuthHeaders(lang, false),
        },
      );
      if (!res.ok) {
        throw new Error(await readApiError(res, lang));
      }
      const loaded = (await res.json()) as ClassroomSessionState;
      hydrateSessionUi(loaded);
      setSessionsMenuOpen(false);
      setStatusNotice(
        t(`已恢复课堂会话：${loaded.topic}`, `Resumed classroom session: ${loaded.topic}`),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingSessionId(null);
    }
  };

  // Scene 3: Commit blind initial stance
  const handleCommitStance = async () => {
    if (!session || !selectedStanceOption || committingStance) return;
    setErrorMsg(null);
    setCommittingStance(true);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(session.session_id)}/interject`,
        {
          method: 'POST',
          headers: buildAuthHeaders(lang),
          body: JSON.stringify({
            scene_index: 2,
            action: 'commit_stance',
            stance_option_id: selectedStanceOption,
            message: stanceReason.trim(),
          }),
        },
      );
      if (!res.ok) {
        throw new Error(await readApiError(res, lang));
      }
      const out = (await res.json()) as ClassroomInterjectResponse;
      setSession((prev) =>
        prev
          ? {
              ...prev,
              stance_tracker: out.stance_tracker,
              board_notes: out.board_notes,
              fallacies_flagged_count:
                prev.fallacies_flagged_count + out.fallacies_detected.length,
              updated_at: out.updated_at,
            }
          : prev,
      );
      setStanceReplies(out.agent_replies);
      setStanceFallacies(out.fallacies_detected);
      if (!revoteOption) setRevoteOption(selectedStanceOption);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setCommittingStance(false);
    }
  };

  // Scene 5: Live Multi-Agent Arena interjection
  const handleArenaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = arenaMessage.trim();
    if (!session || !trimmed || submittingArena) return;
    setErrorMsg(null);
    setSubmittingArena(true);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(session.session_id)}/interject`,
        {
          method: 'POST',
          headers: buildAuthHeaders(lang),
          body: JSON.stringify({
            scene_index: 4,
            action: arenaAction,
            message: trimmed,
            ...(arenaTargetAgent !== 'auto' ? { target_agent: arenaTargetAgent } : {}),
          }),
        },
      );
      if (!res.ok) {
        throw new Error(await readApiError(res, lang));
      }
      const out = (await res.json()) as ClassroomInterjectResponse;
      const exchange: ArenaExchange = {
        id: `ex_${Date.now().toString(36)}`,
        sceneIndex: out.scene_index,
        action: arenaAction,
        targetAgent: arenaTargetAgent === 'auto' ? undefined : arenaTargetAgent,
        learnerMessage: trimmed,
        fallacies: out.fallacies_detected,
        steelman: out.steelman_evaluation,
        recognitionBadge: out.recognition_badge,
        replies: out.agent_replies,
        createdAt: out.updated_at,
      };
      setArenaExchanges((prev) => [exchange, ...prev]);
      setArenaMessage('');
      setSession((prev) =>
        prev
          ? {
              ...prev,
              stance_tracker: out.stance_tracker,
              board_notes: out.board_notes,
              steelman_completed:
                prev.steelman_completed || Boolean(out.steelman_evaluation?.steelman_passed),
              fallacies_flagged_count:
                prev.fallacies_flagged_count + out.fallacies_detected.length,
              updated_at: out.updated_at,
            }
          : prev,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingArena(false);
    }
  };

  // Scene 6: Final Re-Vote
  const handleFinalRevote = async () => {
    if (!session || !revoteOption || submittingRevote) return;
    setErrorMsg(null);
    setSubmittingRevote(true);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(session.session_id)}/interject`,
        {
          method: 'POST',
          headers: buildAuthHeaders(lang),
          body: JSON.stringify({
            scene_index: 5,
            action: 'revote',
            stance_option_id: revoteOption,
            message: revoteReason.trim(),
          }),
        },
      );
      if (!res.ok) {
        throw new Error(await readApiError(res, lang));
      }
      const out = (await res.json()) as ClassroomInterjectResponse;
      setSession((prev) =>
        prev
          ? {
              ...prev,
              stance_tracker: out.stance_tracker,
              board_notes: out.board_notes,
              updated_at: out.updated_at,
            }
          : prev,
      );
      setRevoteReplies(out.agent_replies);
      if (out.recognition_badge) {
        setRevoteBadge(out.recognition_badge);
      } else if (!out.mind_changed_on_evidence) {
        setRevoteBadge(null);
      }
      void fetchSavedSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingRevote(false);
    }
  };

  // Scene 6: Export Offline HTML Classroom
  const handleExportOfflineHtml = async () => {
    if (!session || exportingHtml) return;
    setErrorMsg(null);
    setExportingHtml(true);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(session.session_id)}/export-html`,
        {
          method: 'GET',
          headers: buildAuthHeaders(lang, false),
        },
      );
      if (!res.ok) {
        throw new Error(await readApiError(res, lang));
      }
      const html = await res.text();
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `arkhe-classroom-${session.session_id}.html`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatusNotice(
        t(
          '离线单文件 HTML 互动课堂已导出，断网也可独立打开并打印复盘。',
          'Offline standalone HTML classroom downloaded. Works offline and prints cleanly.',
        ),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setExportingHtml(false);
    }
  };

  const renderVoiceButton = (lineKey: string, role: ClassroomAgentId, text: string) => {
    const isPlaying = playingSpeechId === lineKey;
    return (
      <button
        type="button"
        className={`omc-voice-play ${isPlaying ? 'playing' : ''} ${voiceOptIn ? 'ready' : 'locked'}`}
        onClick={() => void handlePlayVoiceLine(lineKey, role, text)}
        title={
          voiceOptIn
            ? isPlaying
              ? t('停止朗读', 'Stop audio')
              : t('播放该角色语音', 'Play role audio')
            : t('请先在顶部开启课堂语音开关', 'Enable Voice toggle in header first')
        }
        aria-label={isPlaying ? t('停止朗读', 'Stop audio') : t('播放语音', 'Play audio')}
      >
        {isPlaying ? <IconStop size={11} /> : <IconPlay size={11} />}
        <span>{isPlaying ? t('停止', 'Stop') : t('听声', 'Play')}</span>
      </button>
    );
  };

  const renderAgentBadge = (role: ClassroomAgentId) => {
    const meta = AGENT_META[role];
    return (
      <span
        className="omc-agent-pill"
        style={{
          color: meta.accent,
          background: meta.wash,
          borderColor: meta.edge,
        }}
      >
        <span className="omc-agent-avatar" style={{ background: meta.accent }}>
          {meta.initial}
        </span>
        <strong>{isEn ? meta.nameEn : meta.nameZh}</strong>
        <span className="omc-agent-role">{isEn ? meta.shortBadgeEn : meta.shortBadgeZh}</span>
      </span>
    );
  };

  const renderFallacyAlertList = (fallacies: FallacyDetection[]) => {
    if (!fallacies.length) return null;
    return (
      <div className="omc-yellow-card-stack">
        {fallacies.map((f, idx) => (
          <div key={`${f.card_id}-${idx}`} className="omc-yellow-card">
            <div className="omc-yellow-card-head">
              <span className="chip chip-caution">
                {f.card_id}: {isEn ? f.name_en : f.name_zh}
              </span>
              <span className="xs muted">Van Cleave ({f.source_license})</span>
            </div>
            <p className="small" style={{ marginTop: 6 }}>
              <strong>{t('触发片段：', 'Matched phrase: ')}</strong>
              <span>"{f.matched_phrase}"</span>
            </p>
            <p className="small muted" style={{ marginTop: 4 }}>
              {isEn ? f.definition_en : f.definition_zh}
            </p>
            <p className="small omc-yellow-coach" style={{ marginTop: 6 }}>
              {isEn ? f.coaching_hint_en : f.coaching_hint_zh}
            </p>
          </div>
        ))}
      </div>
    );
  };

  // Current scene shortcuts
  const deck = session?.deck ?? null;
  const matchedTkWorld = useMemo(() => {
    if (session && deck) {
      return matchTransformerKingdomWorld({
        code: session.source_id || undefined,
        title: `${deck.title_zh || ''} ${deck.title_en || ''} ${session.topic || ''}`,
        summary: `${deck.summary_zh || ''} ${deck.summary_en || ''}`,
      });
    }
    if (pickerCategory === 'custom_topic' && (customTopic.trim() || pastedMaterial.trim())) {
      return matchTransformerKingdomWorld({
        title: customTopic,
        summary: pastedMaterial,
      });
    }
    if (selectedCatalogItem) {
      return matchTransformerKingdomWorld({
        code: selectedCatalogItem.code,
        title: `${selectedCatalogItem.titleZh} ${selectedCatalogItem.titleEn}`,
        summary: `${selectedCatalogItem.summaryZh} ${selectedCatalogItem.summaryEn}`,
      });
    }
    return null;
  }, [session, deck, pickerCategory, customTopic, pastedMaterial, selectedCatalogItem]);

  const matchedTkMeta =
    matchedTkWorld !== null && matchedTkWorld >= 1 && matchedTkWorld <= 5
      ? TRANSFORMER_KINGDOM_WORLDS[matchedTkWorld - 1]
      : null;

  const openClassroomTransformerGame = () => {
    setTkInitialWorld(matchedTkWorld ?? 0);
    setTkModalOpen(true);
  };

  const s1 = deck?.scenes[0] ?? null;
  const s2 = deck?.scenes[1] ?? null;
  const s3 = deck?.scenes[2] ?? null;
  const s4 = deck?.scenes[3] ?? null;
  const s5 = deck?.scenes[4] ?? null;
  const s6 = deck?.scenes[5] ?? null;

  const currentSpotlight =
    s1 && s1.spotlight_sequence.length > 0
      ? s1.spotlight_sequence[Math.min(spotlightIndex, s1.spotlight_sequence.length - 1)]
      : null;

  const revoteOptionPool: StanceOption[] =
    s3?.options && s3.options.length > 0 ? s3.options : FALLBACK_REVOTE_OPTIONS;

  const categoryTabs: Array<{ id: PickerCategoryId; labelZh: string; labelEn: string; count?: number }> = [
    { id: 'conundrum', labelZh: '两难困境', labelEn: 'Conundrums', count: ARKHE_CONUNDRUMS.length },
    { id: 'case', labelZh: '商业案例', labelEn: 'Cases', count: HBS_CASE_DOSSIERS.length },
    { id: 'paper', labelZh: '论文精读', labelEn: 'Papers', count: PAPER_TEARDOWN_GUIDES.length },
    { id: 'debate', labelZh: '分级辩题', labelEn: 'Debates', count: DEBATE_MOTIONS.length },
    { id: 'simulation', labelZh: 'ArkheSim 博弈', labelEn: 'ArkheSim', count: ARKHESIM_SCENARIOS.length },
    {
      id: 'elective_knowledge',
      labelZh: '选修与知识阶梯',
      labelEn: 'Electives / K1-K6',
      count: ELECTIVE_TRACKS.length + KNOWLEDGE_TIERS.length,
    },
    { id: 'custom_topic', labelZh: '自定义主题 / 粘贴笔记', labelEn: 'Custom Topic / Paste Notes' },
  ];

  return (
    <div className="omc-shell">
      <style>{`
        .omc-shell {
          max-width: 1180px;
          margin: 0 auto;
          padding: 20px 18px 48px;
          color: var(--ink, #18181b);
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .omc-topbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 16px 20px;
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: var(--r-card, 14px);
          box-shadow: var(--shadow);
        }
        .omc-title-group {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .omc-brand-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 999px;
          background: var(--signal-20, #fff4ed);
          border: 1px solid var(--signal-edge, #f3c8b2);
          color: var(--signal-ink, #a63c0e);
          font-size: 12px;
          font-weight: 700;
        }
        .omc-top-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .omc-voice-toggle {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          min-height: 36px;
          padding: 0 12px;
          border-radius: 999px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 150ms ease;
        }
        .omc-voice-toggle.on {
          background: var(--evidence-wash, #edf7f2);
          border-color: var(--evidence, #1b7f56);
          color: var(--evidence-ink, #146343);
        }
        .omc-launcher {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: var(--r-card, 14px);
          padding: 18px 20px;
          box-shadow: var(--shadow);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .omc-cat-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .omc-cat-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border-radius: 999px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .omc-cat-pill:hover {
          border-color: var(--rule-2, #cdc5b7);
          color: var(--ink, #18181b);
        }
        .omc-cat-pill.active {
          background: var(--ink, #18181b);
          border-color: var(--ink, #18181b);
          color: #ffffff;
        }
        .omc-cat-count {
          font-size: 11px;
          opacity: 0.78;
        }
        .omc-picker-controls {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          align-items: flex-end;
        }
        .omc-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1 1 300px;
        }
        .omc-input, .omc-select, .omc-textarea {
          width: 100%;
          padding: 10px 12px;
          border-radius: var(--r-btn, 10px);
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          color: var(--ink, #18181b);
          font-size: 14px;
          transition: border-color 140ms ease, background 140ms ease;
        }
        .omc-input:focus, .omc-select:focus, .omc-textarea:focus {
          outline: none;
          background: var(--surface, #ffffff);
          border-color: var(--signal, #c84b15);
          box-shadow: var(--focus-ring);
        }
        .omc-saved-popover {
          position: relative;
        }
        .omc-saved-panel {
          margin-top: 10px;
          padding: 12px;
          border-radius: 12px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
          gap: 10px;
        }
        .omc-saved-item {
          text-align: left;
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--surface, #ffffff);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 4px;
          transition: border-color 140ms ease;
        }
        .omc-saved-item:hover {
          border-color: var(--signal, #c84b15);
        }
        .omc-saved-item.active {
          border-color: var(--signal, #c84b15);
          background: var(--signal-20, #fff4ed);
        }
        .omc-banner-err {
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid var(--caution-edge, #efd097);
          background: var(--caution-wash, #fef6e7);
          color: var(--caution-ink, #8c5308);
          font-size: 13px;
          font-weight: 500;
        }
        .omc-banner-ok {
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid var(--evidence-edge, #b7dfc9);
          background: var(--evidence-wash, #edf7f2);
          color: var(--evidence-ink, #146343);
          font-size: 13px;
          font-weight: 500;
        }
        .omc-stage-card {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: var(--r-card, 14px);
          box-shadow: var(--shadow);
          overflow: hidden;
        }
        .omc-stage-header {
          padding: 16px 20px;
          background: var(--paper, #faf8f5);
          border-bottom: 1px solid var(--rule, #e6e0d5);
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .omc-scene-pills {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 8px;
        }
        @media (max-width: 900px) {
          .omc-scene-pills {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        @media (max-width: 560px) {
          .omc-scene-pills {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .omc-scene-pill {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 9px 10px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--surface, #ffffff);
          color: var(--ink-2, #52525b);
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 140ms ease;
          text-align: center;
        }
        .omc-scene-pill:hover {
          border-color: var(--rule-2, #cdc5b7);
          color: var(--ink, #18181b);
        }
        .omc-scene-pill.active {
          background: var(--signal, #c84b15);
          border-color: var(--signal, #c84b15);
          color: #ffffff;
          box-shadow: 0 2px 8px rgba(200, 75, 21, 0.24);
        }
        .omc-scene-dot {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: var(--evidence, #1b7f56);
          flex: none;
        }
        .omc-scene-pill.active .omc-scene-dot {
          background: #ffffff;
        }
        .omc-stage-body {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .omc-board-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }
        @media (max-width: 720px) {
          .omc-board-grid {
            grid-template-columns: 1fr;
          }
        }
        @keyframes omcSpotlightPulse {
          0% { box-shadow: 0 0 0 0 rgba(200, 75, 21, 0.28); }
          50% { box-shadow: 0 0 0 5px rgba(200, 75, 21, 0.14); }
          100% { box-shadow: 0 0 0 3px rgba(200, 75, 21, 0.18); }
        }
        .omc-board-block {
          padding: 16px;
          border-radius: 12px;
          border: 1.5px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          cursor: pointer;
          transition: all 180ms ease;
          display: flex;
          flex-direction: column;
          gap: 8px;
          position: relative;
        }
        .omc-board-block:hover {
          border-color: var(--rule-2, #cdc5b7);
          background: var(--surface, #ffffff);
        }
        .omc-board-block.spotlight {
          background: #ffffff;
          border-color: var(--signal, #c84b15);
          box-shadow: 0 0 0 3px rgba(200, 75, 21, 0.16), 0 8px 24px -8px rgba(200, 75, 21, 0.2);
          animation: omcSpotlightPulse 900ms ease-out 1;
        }
        .omc-spotlight-ribbon {
          position: absolute;
          top: -10px;
          right: 12px;
          padding: 2px 9px;
          border-radius: 999px;
          background: var(--signal, #c84b15);
          color: #ffffff;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.02em;
        }
        .omc-metric-code {
          font-family: var(--font-mono, monospace);
          font-size: 12px;
          padding: 2px 8px;
          border-radius: 6px;
          background: var(--ai-core-wash, #eaf5f6);
          border: 1px solid var(--ai-core-edge, #a7d4d9);
          color: var(--ai-core-ink, #0b4951);
        }
        .omc-speaker-dock {
          padding: 16px;
          border-radius: 12px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .omc-agent-pill {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 3px 10px 3px 4px;
          border-radius: 999px;
          border: 1px solid transparent;
          font-size: 12px;
        }
        .omc-agent-avatar {
          width: 22px;
          height: 22px;
          border-radius: 999px;
          color: #ffffff;
          font-size: 11px;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .omc-agent-role {
          opacity: 0.85;
          font-weight: 500;
        }
        .omc-voice-play {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 999px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--surface, #ffffff);
          color: var(--ink-2, #52525b);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .omc-voice-play.ready:hover {
          border-color: var(--evidence, #1b7f56);
          color: var(--evidence-ink, #146343);
          background: var(--evidence-wash, #edf7f2);
        }
        .omc-voice-play.playing {
          background: var(--signal, #c84b15);
          border-color: var(--signal, #c84b15);
          color: #ffffff;
        }
        .omc-voice-play.locked {
          opacity: 0.65;
        }
        .omc-dialogue-turn {
          padding: 14px 16px;
          border-radius: 12px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--surface, #ffffff);
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .omc-option-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 720px) {
          .omc-option-grid {
            grid-template-columns: 1fr;
          }
        }
        .omc-stance-card {
          text-align: left;
          padding: 14px 16px;
          border-radius: 12px;
          border: 1.5px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 6px;
          transition: all 150ms ease;
        }
        .omc-stance-card:hover {
          border-color: var(--rule-2, #cdc5b7);
          background: var(--surface, #ffffff);
        }
        .omc-stance-card.selected {
          border-color: var(--signal, #c84b15);
          background: var(--signal-20, #fff4ed);
          box-shadow: 0 0 0 2px rgba(200, 75, 21, 0.14);
        }
        .omc-yellow-card-stack {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .omc-yellow-card {
          padding: 12px 14px;
          border-radius: 12px;
          border: 2px dashed var(--caution, #d98c16);
          background: var(--caution-wash, #fef6e7);
        }
        .omc-yellow-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .omc-yellow-coach {
          color: var(--caution-ink, #8c5308);
          font-weight: 600;
        }
        .omc-synth-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 960px) {
          .omc-synth-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 560px) {
          .omc-synth-grid {
            grid-template-columns: 1fr;
          }
        }
        .omc-synth-col {
          padding: 14px;
          border-radius: 12px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .omc-synth-col ul {
          display: flex;
          flex-direction: column;
          gap: 7px;
          padding-left: 16px;
          list-style: disc;
          font-size: 13px;
          color: var(--ink-2, #52525b);
        }
        .omc-stage-footer {
          padding: 14px 20px;
          border-top: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .omc-sandbox-frame {
          width: 100%;
          border: 1px solid var(--rule-2, #cdc5b7);
          border-radius: 12px;
          background: #ffffff;
          display: block;
        }
        .omc-bayesian-banner {
          padding: 14px 16px;
          border-radius: 12px;
          border: 1.5px solid var(--evidence, #1b7f56);
          background: var(--evidence-wash, #edf7f2);
          color: var(--evidence-ink, #146343);
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
      `}</style>

      {/* ==================== Top Bar ==================== */}
      <header className="omc-topbar">
        <div className="omc-title-group">
          {onBack && (
            <button type="button" className="btn btn-outline btn-sm" onClick={onBack}>
              <IconArrowLeft size={15} />
              <span>{t('返回', 'Back')}</span>
            </button>
          )}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="omc-brand-badge">
                <IconStage size={13} />
                <span>OpenMAIC Route B</span>
              </span>
              <span className="chip">{trackId}</span>
              {voiceModeTag && voiceOptIn && (
                <span className="chip chip-evidence">{voiceModeTag}</span>
              )}
            </div>
            <h1 className="h2" style={{ marginTop: 4 }}>
              {t('多角色沉浸式互动课堂', 'Multi-Agent Immersive Classroom')}
            </h1>
          </div>
        </div>

        <div className="omc-top-actions">
          {matchedTkWorld !== null && (
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                data-testid="classroom-header-tk-game-btn"
                onClick={openClassroomTransformerGame}
                style={{
                  borderColor: 'var(--ai-core-edge, #a7d4d9)',
                  background: 'var(--ai-core-wash, #eaf5f6)',
                  color: 'var(--ai-core-ink, #0b4951)',
                }}
                title={
                  matchedTkMeta
                    ? isEn
                      ? `${matchedTkMeta.titleEn}: ${matchedTkMeta.conceptEn}`
                      : `${matchedTkMeta.titleZh}：${matchedTkMeta.conceptZh}`
                    : isEn
                      ? 'Open Transformer Kingdom 5-World Interactive Mini-Game'
                      : '打开《Transformer 王国大冒险》5 大世界互动小游戏'
                }
              >
                <IconSpark size={14} />
                <span>
                  {matchedTkWorld >= 1
                    ? t(`知识小游戏 · W${matchedTkWorld}`, `Mini-Game · W${matchedTkWorld}`)
                    : t('知识小游戏 · 5 大世界', 'Mini-Game · 5 Worlds')}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                data-testid="classroom-header-sh-game-btn"
                onClick={() => setShModalOpen(true)}
                style={{
                  borderColor: '#e5b37c',
                  background: '#fff7ed',
                  color: '#9a3412',
                }}
                title={t(
                  '打开《星火字堡：移动炉心城堡》3D Transformer 完整前向传播小游戏',
                  'Open Spark Hearth 3D Moving Word-Castle forward-pass mini-game',
                )}
              >
                <IconSpark size={14} />
                <span>{t('星火字堡 3D', 'Spark Hearth 3D')}</span>
              </button>
            </>
          )}

          <button
            type="button"
            className={`omc-voice-toggle ${voiceOptIn ? 'on' : ''}`}
            onClick={handleToggleVoiceOptIn}
            aria-pressed={voiceOptIn}
          >
            <IconSpeaker size={15} muted={!voiceOptIn} />
            <span>
              {t(
                `课堂语音: ${voiceOptIn ? '开 (自愿启用)' : '关'}`,
                `Voice: ${voiceOptIn ? 'On (Opt-In)' : 'Off'}`,
              )}
            </span>
          </button>

          {playingSpeechId && (
            <button type="button" className="btn btn-outline btn-sm" onClick={stopAllVoice}>
              <IconStop size={12} />
              <span>{t('静音停止', 'Stop Audio')}</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setSessionsMenuOpen((v) => !v);
              if (!sessionsMenuOpen) void fetchSavedSessions();
            }}
          >
            <IconBook size={15} />
            <span>
              {t(`已保存课堂 (${savedSessions.length})`, `Saved Sessions (${savedSessions.length})`)}
            </span>
          </button>
        </div>
      </header>

      {/* ==================== Launcher Bar ==================== */}
      <section className="omc-launcher" aria-label={t('一键课堂生成器', 'Classroom Launcher')}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 className="h3">{t('一键主题 / 教案转 6 幕多智能体课堂', 'One-Click Topic or Blueprint to 6-Scene Classroom')}</h2>
            <p className="small muted" style={{ marginTop: 2 }}>
              {t(
                '选择六大支柱任一原始案卷，或粘贴自己的笔记与问题，即刻启动林博士 + 晓明 + 锐思三角色协同课堂。',
                'Pick any 6-pillar curriculum blueprint or paste raw study notes to launch a 3-agent classroom with Dr. Lin, Maya, and Devon.',
              )}
            </p>
          </div>
        </div>

        <div className="omc-cat-row" role="tablist">
          {categoryTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={pickerCategory === tab.id}
              className={`omc-cat-pill ${pickerCategory === tab.id ? 'active' : ''}`}
              onClick={() => handleSelectCategory(tab.id)}
            >
              <span>{isEn ? tab.labelEn : tab.labelZh}</span>
              {typeof tab.count === 'number' && (
                <span className="omc-cat-count num">({tab.count})</span>
              )}
            </button>
          ))}
        </div>

        {pickerCategory === 'custom_topic' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="omc-picker-controls">
              <div className="omc-field">
                <label className="xs muted" htmlFor="omc-custom-topic">
                  {t('自定义课堂主题', 'Custom Classroom Topic')}
                </label>
                <input
                  id="omc-custom-topic"
                  type="text"
                  className="omc-input"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder={t(
                    '例如：为什么小模型蒸馏配前缀缓存能把 AI SaaS 毛利从 25% 提到 70%？',
                    'e.g. Why tiered model routing + prefix caching lifts AI SaaS gross margin from 25% to 70%',
                  )}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={generating}
                onClick={() => void handleGenerateClassroom()}
              >
                <IconSpark size={16} />
                <span>
                  {generating
                    ? t('正在编排 6 幕课堂...', 'Generating 6 Scenes...')
                    : t('生成 6 幕互动课堂', 'Generate 6-Scene Classroom')}
                </span>
              </button>
            </div>
            <div className="omc-field">
              <label className="xs muted" htmlFor="omc-paste-notes">
                {t('粘贴原始学习笔记 / 案例文本（可选）', 'Paste Study Notes or Source Excerpt (Optional)')}
              </label>
              <textarea
                id="omc-paste-notes"
                rows={3}
                className="omc-textarea"
                value={pastedMaterial}
                onChange={(e) => setPastedMaterial(e.target.value)}
                placeholder={t(
                  '可粘贴课堂讲义、论文摘要、商业数据或争论背景，系统会自动提取核心张力并生成白板与沙盘...',
                  'Paste lecture notes, paper abstracts, unit-economics numbers, or case excerpts to ground the whiteboard and sandbox...',
                )}
              />
            </div>
          </div>
        ) : (
          <div className="omc-picker-controls">
            <div className="omc-field">
              <label className="xs muted" htmlFor="omc-blueprint-select">
                {t('选择蓝图素材', 'Select Curriculum Blueprint')}
              </label>
              <select
                id="omc-blueprint-select"
                className="omc-select"
                value={selectedCatalogItem?.id || ''}
                onChange={(e) => setSelectedSourceId(e.target.value)}
              >
                {catalogByCategory[pickerCategory].map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    [{opt.code}] {isEn ? opt.titleEn : opt.titleZh}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={generating}
              onClick={() => void handleGenerateClassroom()}
            >
              <IconSpark size={16} />
              <span>
                {generating
                  ? t('正在编排 6 幕课堂...', 'Generating 6 Scenes...')
                  : t('生成 6 幕互动课堂', 'Generate 6-Scene Classroom')}
              </span>
            </button>
          </div>
        )}

        {selectedCatalogItem && pickerCategory !== 'custom_topic' && (
          <p className="small muted" style={{ padding: '8px 12px', background: 'var(--paper, #faf8f5)', borderRadius: 10, border: '1px solid var(--rule, #e6e0d5)' }}>
            <strong>[{selectedCatalogItem.code}]</strong>{' '}
            {isEn ? selectedCatalogItem.summaryEn : selectedCatalogItem.summaryZh}
          </p>
        )}

        {/* Saved Sessions Switcher Drawer */}
        {sessionsMenuOpen && (
          <div className="omc-saved-popover">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="small" style={{ fontWeight: 700 }}>
                {t('切换历史互动课堂会话', 'Switch Saved Classroom Session')}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void fetchSavedSessions()}
                disabled={loadingSessions}
              >
                <IconRefresh size={14} />
                <span>{t('刷新', 'Refresh')}</span>
              </button>
            </div>
            {savedSessions.length === 0 ? (
              <p className="small muted" style={{ marginTop: 8 }}>
                {loadingSessions
                  ? t('正在读取历史课堂...', 'Loading saved sessions...')
                  : t('暂无已保存的课堂记录，点击上方按钮即可生成第一堂课。', 'No saved classrooms yet. Click Generate to launch your first session.')}
              </p>
            ) : (
              <div className="omc-saved-panel">
                {savedSessions.map((item) => (
                  <button
                    key={item.session_id}
                    type="button"
                    className={`omc-saved-item ${session?.session_id === item.session_id ? 'active' : ''}`}
                    onClick={() => void handleLoadSavedSession(item.session_id)}
                    disabled={loadingSessionId === item.session_id}
                  >
                    <span className="small" style={{ fontWeight: 700 }}>
                      {item.topic}
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                      <span className="chip">{item.source_type}</span>
                      {item.steelman_completed && (
                        <span className="chip chip-evidence">{t('钢人过关', 'Steelman Pass')}</span>
                      )}
                      {item.mind_changed_on_evidence && (
                        <span className="chip chip-evidence">{t('贝叶斯改观', 'Bayesian Shift')}</span>
                      )}
                    </div>
                    <span className="xs muted num">{formatShortTime(item.updated_at, lang)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {errorMsg && <div className="omc-banner-err" role="alert">{errorMsg}</div>}
      {voiceError && <div className="omc-banner-err" role="status">{voiceError}</div>}
      {statusNotice && !errorMsg && <div className="omc-banner-ok" role="status">{statusNotice}</div>}

      {/* ==================== Empty Welcome Stage ==================== */}
      {!session && !generating && (
        <section className="omc-stage-card" style={{ padding: 28 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 780 }}>
            <h2 className="h2">
              {t('三位课堂常驻角色已就位，等待开课', 'Three Classroom Agents Ready to Begin')}
            </h2>
            <p className="small muted">
              {t(
                '选择上方任意课程蓝图或输入自定义主题，即可按 6 幕节奏完成：白板聚光灯精讲 -> 三角色观点交锋 -> 盲选立场或概念核验 -> 交互沙盘调参 -> 举手质询与 30 秒钢人化反转 -> 四栏总结与贝叶斯复投导出。',
                'Pick any blueprint above or type a custom topic to run all 6 scenes: Whiteboard Spotlight -> Multi-Agent Clash -> Blind Stance/Quiz -> Live Sandbox -> Raise Hand & 30s Steelman Arena -> 4-Column Synthesis & Offline HTML Export.',
              )}
            </p>
            <div className="omc-board-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              {(['teacher_phd', 'peer_empiricist', 'peer_skeptic'] as ClassroomAgentId[]).map((role) => {
                const meta = AGENT_META[role];
                return (
                  <div
                    key={role}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: `1px solid ${meta.edge}`,
                      background: meta.wash,
                    }}
                  >
                    {renderAgentBadge(role)}
                    <p className="small muted" style={{ marginTop: 8 }}>
                      {role === 'teacher_phd' &&
                        t(
                          '掌控白板聚光灯焦点、归纳第一性原理框架，严守绝不代写边界。',
                          'Guides whiteboard spotlight focus and first-principles synthesis without ghostwriting.',
                        )}
                      {role === 'peer_empiricist' &&
                        t(
                          '坚持追问真实用户样本、单客毛利与可复现实验数据。',
                          'Presses for primary field samples, unit margins, and reproducible test numbers.',
                        )}
                      {role === 'peer_skeptic' &&
                        t(
                          '负责挑出二阶风险与逻辑谬误黄牌，并检验你的 30 秒钢人化复述。',
                          'Challenges second-order risks, raises Van Cleave yellow cards, and tests Steelman flips.',
                        )}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ==================== Active 6-Scene Stage ==================== */}
      {session && deck && s1 && s2 && s3 && s4 && s5 && s6 && (
        <section className="omc-stage-card">
          {/* Stage Top Header + 6-Scene Progress Pill Bar */}
          <div className="omc-stage-header">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="chip">{session.pillar_type}</span>
                  <span className="chip">
                    {deck.generation_mode === 'live_llm'
                      ? t('Live LLM 增强编排', 'Live LLM Enriched')
                      : t('确定性结构引擎', 'Deterministic Engine')}
                  </span>
                  {session.stance_tracker.initial_stance && (
                    <span className="chip chip-evidence">
                      {t(
                        `初始立场: ${session.stance_tracker.initial_stance}`,
                        `Initial Stance: ${session.stance_tracker.initial_stance}`,
                      )}
                    </span>
                  )}
                  {session.steelman_completed && (
                    <span className="chip chip-evidence">
                      <IconCheck size={12} />
                      <span>{t('钢人化已过关', 'Steelman Passed')}</span>
                    </span>
                  )}
                  {session.stance_tracker.mind_changed_on_evidence && (
                    <span className="chip chip-evidence">
                      <IconSpark size={12} />
                      <span>{t('贝叶斯证据改观', 'Bayesian Mind-Change')}</span>
                    </span>
                  )}
                </div>
                <h2 className="h2" style={{ marginTop: 6 }}>
                  {isEn ? deck.title_en : deck.title_zh}
                </h2>
                <p className="small muted" style={{ marginTop: 2 }}>
                  {isEn ? deck.summary_en : deck.summary_zh}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {matchedTkWorld !== null && (
                  <>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      data-testid="classroom-stage-tk-game-btn"
                      onClick={openClassroomTransformerGame}
                      style={{
                        borderColor: 'var(--ai-core-edge, #a7d4d9)',
                        background: 'var(--ai-core-wash, #eaf5f6)',
                        color: 'var(--ai-core-ink, #0b4951)',
                      }}
                    >
                      <IconSpark size={14} />
                      <span>
                        {matchedTkWorld >= 1
                          ? t(
                              `Transformer 小游戏 (World ${matchedTkWorld})`,
                              `Transformer Game (World ${matchedTkWorld})`,
                            )
                          : t('Transformer 小游戏 (5 大世界)', 'Transformer Game (5 Worlds)')}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      data-testid="classroom-stage-sh-game-btn"
                      onClick={() => setShModalOpen(true)}
                      style={{
                        borderColor: '#e5b37c',
                        background: '#fff7ed',
                        color: '#9a3412',
                      }}
                    >
                      <IconSpark size={14} />
                      <span>{t('星火字堡 3D', 'Spark Hearth 3D')}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => void handleExportOfflineHtml()}
                  disabled={exportingHtml}
                >
                  <IconDownload size={14} />
                  <span>
                    {exportingHtml
                      ? t('导出中...', 'Exporting...')
                      : t('导出离线 HTML 课堂', 'Export Offline HTML Classroom')}
                  </span>
                </button>
              </div>
            </div>

            <nav className="omc-scene-pills" aria-label={t('六幕课堂进度', '6-Scene Classroom Progress')}>
              {SCENE_PILLS.map((pill) => {
                const isActive = activeScene === pill.index;
                const isDone =
                  (pill.index === 0 && spotlightIndex > 0) ||
                  (pill.index === 2 &&
                    (Boolean(session.stance_tracker.initial_stance) ||
                      Object.keys(quizRevealed).length > 0)) ||
                  (pill.index === 4 && (arenaExchanges.length > 0 || session.steelman_completed)) ||
                  (pill.index === 5 && Boolean(session.stance_tracker.final_stance));
                return (
                  <button
                    key={pill.index}
                    type="button"
                    className={`omc-scene-pill ${isActive ? 'active' : ''}`}
                    onClick={() => setActiveScene(pill.index)}
                  >
                    {isDone && <span className="omc-scene-dot" aria-hidden="true" />}
                    <span>{isEn ? pill.shortEn : pill.shortZh}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* ==================== Scene Body ==================== */}
          <div className="omc-stage-body">
            {/* ---------- SCENE 1: Whiteboard + Live Spotlight Highlighter ---------- */}
            {activeScene === 0 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h3 className="h3">{isEn ? s1.title_en : s1.title_zh}</h3>
                    <p className="small muted">
                      {t(
                        '点击任意白板模块或使用下方聚光灯步进器，观察三位角色如何依次聚焦拆解核心要点。',
                        'Click any whiteboard card or step through the Spotlight sequence below to watch each agent highlight key blocks.',
                      )}
                    </p>
                  </div>
                  <span className="chip num">
                    {t(`聚光灯进度 ${spotlightIndex + 1} / ${s1.spotlight_sequence.length}`, `Spotlight ${spotlightIndex + 1} / ${s1.spotlight_sequence.length}`)}
                  </span>
                </div>

                <div className="omc-board-grid">
                  {s1.blocks.map((blk) => {
                    const isLit = currentSpotlight?.target_block_id === blk.id;
                    return (
                      <article
                        key={blk.id}
                        className={`omc-board-block ${isLit ? 'spotlight' : ''}`}
                        onClick={() => {
                          const foundIdx = s1.spotlight_sequence.findIndex(
                            (st) => st.target_block_id === blk.id,
                          );
                          if (foundIdx >= 0) setSpotlightIndex(foundIdx);
                        }}
                      >
                        {isLit && (
                          <span className="omc-spotlight-ribbon">
                            {t('聚光灯聚焦', 'Spotlight Focus')}
                          </span>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="chip">{blk.tag || blk.id}</span>
                          {blk.formula_or_metric && (
                            <code className="omc-metric-code">{blk.formula_or_metric}</code>
                          )}
                        </div>
                        <h4 className="h3" style={{ marginTop: 2 }}>
                          {isEn ? blk.heading_en : blk.heading_zh}
                        </h4>
                        <p className="small muted">{isEn ? blk.body_en : blk.body_zh}</p>
                        <div className="xs weak num" style={{ marginTop: 'auto' }}>
                          box({blk.spotlight_box.x}, {blk.spotlight_box.y}, {blk.spotlight_box.w}x{blk.spotlight_box.h})
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Active Speaking Agent Dock */}
                {currentSpotlight && (
                  <div className="omc-speaker-dock">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        {renderAgentBadge(currentSpotlight.speaker)}
                        <span className="xs muted">
                          {t(
                            `当前聚焦模块: ${currentSpotlight.target_block_id}`,
                            `Focused block: ${currentSpotlight.target_block_id}`,
                          )}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {renderVoiceButton(
                          `s1-spot-${spotlightIndex}`,
                          currentSpotlight.speaker,
                          isEn ? currentSpotlight.line_en : currentSpotlight.line_zh,
                        )}
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={spotlightIndex <= 0}
                          onClick={() => setSpotlightIndex((i) => Math.max(0, i - 1))}
                        >
                          {t('上一步', 'Prev')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={spotlightIndex >= s1.spotlight_sequence.length - 1}
                          onClick={() =>
                            setSpotlightIndex((i) =>
                              Math.min(s1.spotlight_sequence.length - 1, i + 1),
                            )
                          }
                        >
                          {t('下一步聚焦', 'Next Spotlight')}
                        </button>
                      </div>
                    </div>
                    <p style={{ fontSize: 15, lineHeight: 1.65 }}>
                      {isEn ? currentSpotlight.line_en : currentSpotlight.line_zh}
                    </p>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {s1.spotlight_sequence.map((step, idx) => {
                        const ag = AGENT_META[step.speaker];
                        return (
                          <button
                            key={`${step.target_block_id}-${idx}`}
                            type="button"
                            className={`omc-cat-pill ${idx === spotlightIndex ? 'active' : ''}`}
                            onClick={() => setSpotlightIndex(idx)}
                            style={{ fontSize: 12, padding: '4px 10px' }}
                          >
                            <span className="num">#{idx + 1}</span>
                            <span>{isEn ? ag.nameEn : ag.nameZh}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ---------- SCENE 2: Multi-Agent Dialogue ---------- */}
            {activeScene === 1 && (
              <>
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: 12,
                    border: '1px solid var(--signal-edge, #f3c8b2)',
                    background: 'var(--signal-20, #fff4ed)',
                  }}
                >
                  <div className="xs" style={{ fontWeight: 700, color: 'var(--signal-ink, #a63c0e)' }}>
                    {t('本场核心张力', 'Core Classroom Tension')}
                  </div>
                  <p className="small" style={{ marginTop: 4, fontWeight: 600 }}>
                    {isEn ? s2.core_tension_en : s2.core_tension_zh}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  {renderAgentBadge('teacher_phd')}
                  {renderAgentBadge('peer_empiricist')}
                  {renderAgentBadge('peer_skeptic')}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {s2.turns.map((turn) => {
                    const meta = AGENT_META[turn.speaker];
                    const turnText = isEn ? turn.text_en : turn.text_zh;
                    return (
                      <article
                        key={turn.turn_id}
                        className="omc-dialogue-turn"
                        style={{ borderLeft: `4px solid ${meta.accent}` }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            {renderAgentBadge(turn.speaker)}
                            <span className="chip">{turn.intent}</span>
                            {turn.highlight_block_id && (
                              <button
                                type="button"
                                className="chip"
                                style={{ cursor: 'pointer' }}
                                onClick={() => {
                                  const idx = s1.spotlight_sequence.findIndex(
                                    (st) => st.target_block_id === turn.highlight_block_id,
                                  );
                                  if (idx >= 0) setSpotlightIndex(idx);
                                  setActiveScene(0);
                                }}
                              >
                                <IconGrid size={11} />
                                <span>{turn.highlight_block_id}</span>
                              </button>
                            )}
                          </div>
                          {renderVoiceButton(`s2-${turn.turn_id}`, turn.speaker, turnText)}
                        </div>
                        <p style={{ fontSize: 15, lineHeight: 1.65 }}>{turnText}</p>
                        {turn.referenced_fallacy_ids && turn.referenced_fallacy_ids.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                            {turn.referenced_fallacy_ids.map((fid) => {
                              const card = fallacyLookup.get(fid.toUpperCase());
                              return (
                                <span
                                  key={fid}
                                  className="chip chip-caution"
                                  title={
                                    card
                                      ? isEn
                                        ? card.definition_en
                                        : card.definition_zh
                                      : fid
                                  }
                                >
                                  {fid}
                                  {card ? `: ${isEn ? card.name_en : card.name_zh}` : ''}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </>
            )}

            {/* ---------- SCENE 3: Stance Vote OR Interactive Concept Quiz ---------- */}
            {activeScene === 2 && (
              <>
                <div>
                  <h3 className="h3">{isEn ? s3.title_en : s3.title_zh}</h3>
                  <p className="small muted" style={{ marginTop: 4 }}>
                    {isEn ? s3.prompt_en : s3.prompt_zh}
                  </p>
                </div>

                {s3.mode === 'stance_vote' && s3.options ? (
                  <>
                    <div className="omc-option-grid">
                      {s3.options.map((opt) => {
                        const isPicked = selectedStanceOption === opt.option_id;
                        return (
                          <button
                            key={opt.option_id}
                            type="button"
                            className={`omc-stance-card ${isPicked ? 'selected' : ''}`}
                            onClick={() => setSelectedStanceOption(opt.option_id)}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                              <span className="chip">{opt.option_id}</span>
                              {isPicked && (
                                <span className="chip chip-evidence">
                                  <IconCheck size={12} />
                                  <span>{t('已选', 'Selected')}</span>
                                </span>
                              )}
                            </div>
                            <strong style={{ fontSize: 15 }}>
                              {isEn ? opt.label_en : opt.label_zh}
                            </strong>
                            <p className="small muted">
                              <strong>{t('支持理由：', 'Rationale: ')}</strong>
                              {isEn ? opt.rationale_en : opt.rationale_zh}
                            </p>
                            <p className="xs" style={{ color: 'var(--caution-ink, #8c5308)' }}>
                              <strong>{t('二阶风险：', 'Second-Order Risk: ')}</strong>
                              {isEn ? opt.second_order_risk_en : opt.second_order_risk_zh}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    <div className="omc-field">
                      <label className="xs muted" htmlFor="omc-stance-reason">
                        {t('写下你此刻最核心的判断理由（用于后续贝叶斯对比）', 'State your initial reasoning (tracked for Bayesian comparison later)')}
                      </label>
                      <textarea
                        id="omc-stance-reason"
                        rows={2}
                        className="omc-textarea"
                        value={stanceReason}
                        onChange={(e) => setStanceReason(e.target.value)}
                        placeholder={t(
                          '例如：我认为应先做 48 小时小样本验证，避免在缺少陌生人付费证据前投入重成本。',
                          'e.g. I pick this option because a 48-hour empirical test avoids heavy sunk cost before verifying demand.',
                        )}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!selectedStanceOption || committingStance}
                        onClick={() => void handleCommitStance()}
                      >
                        <IconTarget size={16} />
                        <span>
                          {committingStance
                            ? t('正在锁定盲选立场...', 'Locking Initial Stance...')
                            : session.stance_tracker.initial_stance
                              ? t('更新初始立场', 'Update Initial Stance')
                              : t('锁定初始盲选立场', 'Commit Blind Initial Stance')}
                        </span>
                      </button>
                      {session.stance_tracker.initial_stance && (
                        <span className="chip chip-evidence">
                          <IconCheck size={12} />
                          <span>
                            {t(
                              `已锁定初始立场: ${session.stance_tracker.initial_stance}`,
                              `Locked initial stance: ${session.stance_tracker.initial_stance}`,
                            )}
                          </span>
                        </span>
                      )}
                    </div>

                    {renderFallacyAlertList(stanceFallacies)}

                    {stanceReplies.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {stanceReplies.map((reply) => {
                          const role = reply.speaker === 'learner' ? 'teacher_phd' : reply.speaker;
                          const meta = AGENT_META[role];
                          return (
                            <div
                              key={reply.id}
                              className="omc-dialogue-turn"
                              style={{ borderLeft: `4px solid ${meta.accent}` }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                {renderAgentBadge(role)}
                                {renderVoiceButton(`s3-${reply.id}`, role, reply.text)}
                              </div>
                              <p className="small">{reply.text}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  /* 2-Question Interactive Concept Check */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {(s3.questions || []).map((q, qIdx) => {
                      const picked = quizSelections[q.id];
                      const revealed = Boolean(quizRevealed[q.id]);
                      const isCorrect = picked === q.correct_option_id;
                      return (
                        <div
                          key={q.id}
                          style={{
                            padding: 16,
                            borderRadius: 12,
                            border: '1px solid var(--rule, #e6e0d5)',
                            background: 'var(--paper, #faf8f5)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <strong style={{ fontSize: 15 }}>
                              Q{qIdx + 1}. {isEn ? q.prompt_en : q.prompt_zh}
                            </strong>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {q.options.map((op) => {
                              const selected = picked === op.id;
                              const showRight = revealed && op.id === q.correct_option_id;
                              const showWrong = revealed && selected && op.id !== q.correct_option_id;
                              return (
                                <label
                                  key={op.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    padding: '10px 12px',
                                    borderRadius: 10,
                                    border: `1.5px solid ${
                                      showRight
                                        ? 'var(--evidence, #1b7f56)'
                                        : showWrong
                                          ? 'var(--caution, #d98c16)'
                                          : selected
                                            ? 'var(--signal, #c84b15)'
                                            : 'var(--rule, #e6e0d5)'
                                    }`,
                                    background: showRight
                                      ? 'var(--evidence-wash, #edf7f2)'
                                      : showWrong
                                        ? 'var(--caution-wash, #fef6e7)'
                                        : 'var(--surface, #ffffff)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <input
                                    type="radio"
                                    name={`s3-q-${q.id}`}
                                    checked={selected}
                                    onChange={() =>
                                      setQuizSelections((prev) => ({ ...prev, [q.id]: op.id }))
                                    }
                                  />
                                  <span className="small">
                                    <strong>{op.id}.</strong> {isEn ? op.text_en : op.text_zh}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={!picked}
                              onClick={() =>
                                setQuizRevealed((prev) => ({ ...prev, [q.id]: true }))
                              }
                            >
                              {t('核对答案与解析', 'Check Answer')}
                            </button>
                            {revealed && (
                              <span className={`chip ${isCorrect ? 'chip-evidence' : 'chip-caution'}`}>
                                {isCorrect
                                  ? t('回答正确', 'Correct')
                                  : t(`正确答案: ${q.correct_option_id}`, `Correct Answer: ${q.correct_option_id}`)}
                              </span>
                            )}
                          </div>
                          {revealed && (
                            <div
                              className="small"
                              style={{
                                padding: '10px 12px',
                                borderRadius: 10,
                                background: 'var(--surface, #ffffff)',
                                border: '1px solid var(--rule, #e6e0d5)',
                              }}
                            >
                              <strong>{t('机制解析：', 'Explanation: ')}</strong>
                              {isEn ? q.explanation_en : q.explanation_zh}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* ---------- SCENE 4: Live CSP-Validated Interactive Sandbox ---------- */}
            {activeScene === 3 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                      <span className="chip chip-evidence">
                        <IconShieldCheck size={12} />
                        <span>{t('CSP 安全沙箱已校验', 'CSP Validated Sandbox')}</span>
                      </span>
                      <span className="chip">
                        <IconCpu size={12} />
                        <span>{s4.experiment_kind}</span>
                      </span>
                      <span className="chip chip-caution">
                        {t('仅作机制演练，不计入真人证据', 'Practice Simulation Only')}
                      </span>
                    </div>
                    <h3 className="h3">{isEn ? s4.title_en : s4.title_zh}</h3>
                    <p className="small muted" style={{ marginTop: 4 }}>
                      {isEn ? s4.instructions_en : s4.instructions_zh}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setSandboxKey((k) => k + 1)}
                    >
                      <IconRefresh size={14} />
                      <span>{t('重置参数', 'Reset')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setSandboxExpanded((v) => !v)}
                    >
                      <IconExternal size={14} />
                      <span>{sandboxExpanded ? t('标准高度', 'Standard Height') : t('展开画布', 'Expand Height')}</span>
                    </button>
                  </div>
                </div>

                <iframe
                  key={`${session.session_id}-${sandboxKey}`}
                  className="omc-sandbox-frame"
                  sandbox="allow-scripts"
                  title={isEn ? s4.title_en : s4.title_zh}
                  srcDoc={s4.html}
                  style={{ height: sandboxExpanded ? 680 : 500 }}
                />
              </>
            )}

            {/* ---------- SCENE 5: Interactive Arena (Raise Hand / Challenge / Steelman Flip) ---------- */}
            {activeScene === 4 && (
              <>
                <div className="omc-board-grid">
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--ai-core-edge, #a7d4d9)',
                      background: 'var(--ai-core-wash, #eaf5f6)',
                    }}
                  >
                    <div className="xs" style={{ fontWeight: 700, color: 'var(--ai-core-ink, #0b4951)' }}>
                      {t('30 秒钢人化反转任务', '30-Second Steelman Flip Prompt')}
                    </div>
                    <p className="small" style={{ marginTop: 6 }}>
                      {isEn ? s5.steelman_prompt_en : s5.steelman_prompt_zh}
                    </p>
                  </div>
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--caution-edge, #efd097)',
                      background: 'var(--caution-wash, #fef6e7)',
                    }}
                  >
                    <div className="xs" style={{ fontWeight: 700, color: 'var(--caution-ink, #8c5308)' }}>
                      {t('红蓝军压力质询提示', 'Red-Team Defense Challenge')}
                    </div>
                    <p className="small" style={{ marginTop: 6 }}>
                      {isEn ? s5.red_team_prompt_en : s5.red_team_prompt_zh}
                    </p>
                  </div>
                </div>

                {/* Active Fallacy Watch */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="xs muted" style={{ fontWeight: 700 }}>
                    {t('实时监控谬误黄牌:', 'Active Fallacy Watch:')}
                  </span>
                  {s5.fallacy_watch_ids.map((fid) => {
                    const card = fallacyLookup.get(fid.toUpperCase());
                    return (
                      <span
                        key={fid}
                        className="chip chip-caution"
                        title={card ? (isEn ? card.definition_en : card.definition_zh) : fid}
                      >
                        {fid}
                        {card ? ` ${isEn ? card.name_en : card.name_zh}` : ''}
                      </span>
                    );
                  })}
                </div>

                {/* Quick Action Cues */}
                {s5.prompt_cues.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {s5.prompt_cues.map((cue, idx) => (
                      <button
                        key={`${cue.action}-${idx}`}
                        type="button"
                        className="omc-cat-pill"
                        style={{ fontSize: 12, padding: '5px 10px' }}
                        onClick={() => {
                          if (cue.action === 'revote') {
                            setActiveScene(5);
                            return;
                          }
                          if (
                            cue.action === 'raise_hand' ||
                            cue.action === 'challenge' ||
                            cue.action === 'steelman_flip'
                          ) {
                            setArenaAction(cue.action);
                          }
                        }}
                      >
                        <span>{isEn ? cue.label_en : cue.label_zh}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Interjection Form */}
                <form
                  onSubmit={(e) => void handleArenaSubmit(e)}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: '1px solid var(--rule, #e6e0d5)',
                    background: 'var(--paper, #faf8f5)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {(
                        [
                          { id: 'raise_hand', zh: '举手提问', en: 'Raise Hand' },
                          { id: 'challenge', zh: '挑战同伴', en: 'Challenge Peer' },
                          { id: 'steelman_flip', zh: '30 秒钢人化反转', en: '30s Steelman Flip' },
                        ] as const
                      ).map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          className={`omc-cat-pill ${arenaAction === act.id ? 'active' : ''}`}
                          onClick={() => setArenaAction(act.id)}
                        >
                          <IconHand size={13} />
                          <span>{isEn ? act.en : act.zh}</span>
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <label className="xs muted" htmlFor="omc-target-agent">
                        {t('点名回应对象:', 'Target Agent:')}
                      </label>
                      <select
                        id="omc-target-agent"
                        className="omc-select"
                        style={{ width: 'auto', minWidth: 150, padding: '6px 10px', fontSize: 13 }}
                        value={arenaTargetAgent}
                        onChange={(e) =>
                          setArenaTargetAgent(e.target.value as ClassroomAgentId | 'auto')
                        }
                      >
                        <option value="auto">{t('全体角色协同', 'All Agents (Auto)')}</option>
                        <option value="teacher_phd">
                          {t('林博士 (首席导师)', 'Dr. Lin (Lead Mentor)')}
                        </option>
                        <option value="peer_empiricist">
                          {t('晓明 (实证同伴)', 'Maya (Empirical Peer)')}
                        </option>
                        <option value="peer_skeptic">
                          {t('锐思 (反方挑战)', 'Devon (Skeptical Challenger)')}
                        </option>
                      </select>
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    className="omc-textarea"
                    value={arenaMessage}
                    onChange={(e) => setArenaMessage(e.target.value)}
                    placeholder={
                      arenaAction === 'steelman_flip'
                        ? t(
                            '请用对手最强、最公平的逻辑复述其立场：对方最核心的理由是……因为在……约束下它保护了……',
                            'Restate the opponent strongest case fairly: The other side argues [mechanism] because under [constraint] it protects [outcome]...',
                          )
                        : arenaAction === 'challenge'
                          ? t(
                              '输入你要用来挑战同伴的数据、反例或边界追问...',
                              'Enter counter-evidence, quantitative metrics, or a boundary challenge for your peer...',
                            )
                          : t(
                              '举手向林博士或全班提出你的疑问或验证设想...',
                              'Raise your hand with a question or experiment idea for Dr. Lin and the class...',
                            )
                    }
                  />

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className="xs muted">
                      {t(
                        '提交后系统将实时运行 Van Cleave 谬误黄牌扫描并由 2-3 位角色多视角回应。',
                        'Submissions run live Van Cleave fallacy scanning and trigger multi-agent responses.',
                      )}
                    </span>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={!arenaMessage.trim() || submittingArena}
                    >
                      <IconSend size={14} />
                      <span>
                        {submittingArena
                          ? t('角色思考回应中...', 'Agents Responding...')
                          : t('发言并触发回应', 'Send to Classroom')}
                      </span>
                    </button>
                  </div>
                </form>

                {/* Live Arena Response Feed */}
                {arenaExchanges.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {arenaExchanges.map((ex) => (
                      <div
                        key={ex.id}
                        style={{
                          padding: 16,
                          borderRadius: 12,
                          border: '1px solid var(--rule, #e6e0d5)',
                          background: 'var(--surface, #ffffff)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="chip">{t('你的发言', 'Your Turn')}</span>
                            <span className="chip">{ex.action}</span>
                            {ex.steelman && (
                              <span
                                className={`chip ${
                                  ex.steelman.steelman_passed ? 'chip-evidence' : 'chip-caution'
                                }`}
                              >
                                {ex.steelman.steelman_passed
                                  ? t(
                                      `钢人化过关 (${ex.steelman.score}/100)`,
                                      `Steelman Passed (${ex.steelman.score}/100)`,
                                    )
                                  : t(
                                      `钢人化待重试 (${ex.steelman.score}/100)`,
                                      `Steelman Retry (${ex.steelman.score}/100)`,
                                    )}
                              </span>
                            )}
                          </div>
                          <span className="xs weak num">{formatShortTime(ex.createdAt, lang)}</span>
                        </div>

                        <p
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            background: 'var(--paper, #faf8f5)',
                            fontSize: 14,
                          }}
                        >
                          {ex.learnerMessage}
                        </p>

                        {/* Steelman Detailed Feedback */}
                        {ex.steelman && (
                          <div
                            style={{
                              padding: '10px 12px',
                              borderRadius: 10,
                              border: `1px solid ${
                                ex.steelman.steelman_passed
                                  ? 'var(--evidence-edge, #b7dfc9)'
                                  : 'var(--caution-edge, #efd097)'
                              }`,
                              background: ex.steelman.steelman_passed
                                ? 'var(--evidence-wash, #edf7f2)'
                                : 'var(--caution-wash, #fef6e7)',
                              color: ex.steelman.steelman_passed
                                ? 'var(--evidence-ink, #146343)'
                                : 'var(--caution-ink, #8c5308)',
                            }}
                          >
                            <p className="small" style={{ fontWeight: 600 }}>
                              {isEn ? ex.steelman.feedback_en : ex.steelman.feedback_zh}
                            </p>
                            {!ex.steelman.steelman_passed && ex.steelman.missing_elements.length > 0 && (
                              <p className="xs" style={{ marginTop: 4 }}>
                                {t('待补要素：', 'Missing elements: ')}
                                {ex.steelman.missing_elements.join(', ')}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Van Cleave Yellow Card Alerts */}
                        {renderFallacyAlertList(ex.fallacies)}

                        {/* Responding Agents */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {ex.replies.map((reply) => {
                            const role = reply.speaker === 'learner' ? 'teacher_phd' : reply.speaker;
                            const meta = AGENT_META[role];
                            return (
                              <div
                                key={reply.id}
                                className="omc-dialogue-turn"
                                style={{ borderLeft: `4px solid ${meta.accent}` }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                  {renderAgentBadge(role)}
                                  {renderVoiceButton(`s5-${reply.id}`, role, reply.text)}
                                </div>
                                <p className="small" style={{ lineHeight: 1.6 }}>{reply.text}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ---------- SCENE 6: 4-Column Synthesis Board + Final Re-Vote + Offline HTML Export ---------- */}
            {activeScene === 5 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <h3 className="h3">{isEn ? s6.title_en : s6.title_zh}</h3>
                    <p className="small muted">
                      {t(
                        '整合本堂课四栏决策白板，完成最终复投并导出可离线保存的完整课堂实录。',
                        'Review the 4-column synthesis board, submit your final re-vote, and export a standalone offline HTML copy.',
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleExportOfflineHtml()}
                    disabled={exportingHtml}
                  >
                    <IconDownload size={15} />
                    <span>
                      {exportingHtml
                        ? t('正在生成离线 HTML...', 'Exporting HTML...')
                        : t('一键导出离线 HTML 课堂', 'Export Offline HTML Classroom')}
                    </span>
                  </button>
                </div>

                {/* 4-Column Synthesis Grid */}
                <div className="omc-synth-grid">
                  {s6.columns.map((col) => (
                    <div key={col.key} className="omc-synth-col">
                      <h4 className="h3">{isEn ? col.title_en : col.title_zh}</h4>
                      <ul>
                        {(isEn ? col.items_en : col.items_zh).map((it, idx) => (
                          <li key={idx}>{it}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* Bayesian Mind-Change Recognition Banner */}
                {(session.stance_tracker.mind_changed_on_evidence || revoteBadge) && (
                  <div className="omc-bayesian-banner">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <IconSpark size={16} />
                      <strong>
                        {isEn
                          ? revoteBadge?.title_en || 'Bayesian Mind-Change Recognized'
                          : revoteBadge?.title_zh || '已获得「贝叶斯证据改观勋章」'}
                      </strong>
                      <span className="chip chip-evidence">
                        {session.stance_tracker.initial_stance || '?'} {'->'}{' '}
                        {session.stance_tracker.final_stance || '?'}
                      </span>
                    </div>
                    {revoteBadge?.reason && <p className="small">{revoteBadge.reason}</p>}
                  </div>
                )}

                {/* Final Re-Vote Panel */}
                <div
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: '1px solid var(--rule, #e6e0d5)',
                    background: 'var(--paper, #faf8f5)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <h4 className="h3">{t('最终复投与立场演变', 'Final Re-Vote & Stance Evolution')}</h4>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <span className="chip">
                        {t(
                          `初始立场: ${session.stance_tracker.initial_stance || '未锁定'}`,
                          `Initial: ${session.stance_tracker.initial_stance || 'None'}`,
                        )}
                      </span>
                      <span className="chip chip-evidence">
                        {t(
                          `最终复投: ${session.stance_tracker.final_stance || '待提交'}`,
                          `Final: ${session.stance_tracker.final_stance || 'Pending'}`,
                        )}
                      </span>
                    </div>
                  </div>
                  <p className="small muted">{isEn ? s6.revote_prompt_en : s6.revote_prompt_zh}</p>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {revoteOptionPool.map((opt) => (
                      <button
                        key={opt.option_id}
                        type="button"
                        className={`omc-cat-pill ${revoteOption === opt.option_id ? 'active' : ''}`}
                        onClick={() => setRevoteOption(opt.option_id)}
                      >
                        <strong>{opt.option_id}</strong>
                        <span>{isEn ? opt.label_en : opt.label_zh}</span>
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={2}
                    className="omc-textarea"
                    value={revoteReason}
                    onChange={(e) => setRevoteReason(e.target.value)}
                    placeholder={t(
                      '说明是哪一条定量指标、沙盘实验结果或反方质询促使你更新或坚持立场...',
                      'Name the quantitative metric, sandbox run, or peer argument that updated or reinforced your stance...',
                    )}
                  />

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!revoteOption || submittingRevote}
                      onClick={() => void handleFinalRevote()}
                    >
                      <IconCheck size={15} />
                      <span>
                        {submittingRevote
                          ? t('提交复投中...', 'Submitting Re-Vote...')
                          : t('提交最终复投', 'Submit Final Re-Vote')}
                      </span>
                    </button>
                    <span className="xs muted">
                      {t(
                        '依据新证据修正初始立场将自动授予「贝叶斯证据改观勋章」。',
                        'Updating your initial stance on stronger evidence earns the Bayesian Mind-Change badge.',
                      )}
                    </span>
                  </div>

                  {revoteReplies.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
                      {revoteReplies.map((reply) => {
                        const role = reply.speaker === 'learner' ? 'teacher_phd' : reply.speaker;
                        const meta = AGENT_META[role];
                        return (
                          <div
                            key={reply.id}
                            className="omc-dialogue-turn"
                            style={{ borderLeft: `4px solid ${meta.accent}` }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              {renderAgentBadge(role)}
                              {renderVoiceButton(`s6-${reply.id}`, role, reply.text)}
                            </div>
                            <p className="small">{reply.text}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Whiteboard Notes Log */}
                {session.board_notes.length > 0 && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--rule, #e6e0d5)',
                      background: 'var(--surface, #ffffff)',
                    }}
                  >
                    <h4 className="h3" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <IconDoc size={15} />
                      <span>{t('课堂白板演变笔记', 'Live Whiteboard Notes')}</span>
                    </h4>
                    <ul style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 18, listStyle: 'disc' }}>
                      {session.board_notes.map((n) => (
                        <li key={n.id} className="small muted">
                          <strong className="num">[S{n.scene_index + 1}]</strong> {n.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Stage Footer Navigation */}
          <div className="omc-stage-footer">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={activeScene <= 0}
              onClick={() => setActiveScene((s) => Math.max(0, s - 1))}
            >
              {t('上一幕', 'Previous Scene')}
            </button>
            <span className="xs muted num">
              {t(`第 ${activeScene + 1} / 6 幕`, `Scene ${activeScene + 1} of 6`)}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={activeScene >= 5}
              onClick={() => setActiveScene((s) => Math.min(5, s + 1))}
            >
              {t('下一幕', 'Next Scene')}
            </button>
          </div>
        </section>
      )}

      <TransformerKingdomModal
        open={tkModalOpen}
        initialWorld={tkInitialWorld}
        lang={lang}
        onClose={() => setTkModalOpen(false)}
      />

      <SparkHearthModal
        open={shModalOpen}
        lang={lang}
        onClose={() => setShModalOpen(false)}
      />
    </div>
  );
};

export default ImmersiveClassroomPage;
