import {
  ALL_COURSE_LESSONS,
  COURSE_PATHS,
  COURSE_TRACK_META,
  type CourseTrackId,
} from './coursePaths';

// 12 Original ArkheConundrums
import conundrum01 from '../../../content/seminars/conundrum-01.json';
import conundrum02 from '../../../content/seminars/conundrum-02.json';
import conundrum03 from '../../../content/seminars/conundrum-03.json';
import conundrum04 from '../../../content/seminars/conundrum-04.json';
import conundrum05 from '../../../content/seminars/conundrum-05.json';
import conundrum06 from '../../../content/seminars/conundrum-06.json';
import conundrum07 from '../../../content/seminars/conundrum-07.json';
import conundrum08 from '../../../content/seminars/conundrum-08.json';
import conundrum09 from '../../../content/seminars/conundrum-09.json';
import conundrum10 from '../../../content/seminars/conundrum-10.json';
import conundrum11 from '../../../content/seminars/conundrum-11.json';
import conundrum12 from '../../../content/seminars/conundrum-12.json';

// 6 Original HBS-Style Case Dossiers
import case01 from '../../../content/seminars/case-01.json';
import case02 from '../../../content/seminars/case-02.json';
import case03 from '../../../content/seminars/case-03.json';
import case04 from '../../../content/seminars/case-04.json';
import case05 from '../../../content/seminars/case-05.json';
import case06 from '../../../content/seminars/case-06.json';

// 6 Classic & 2025-2026 Paper Teardown Seminar Guides
import paper01 from '../../../content/seminars/paper-01.json';
import paper02 from '../../../content/seminars/paper-02.json';
import paper03 from '../../../content/seminars/paper-03.json';
import paper04 from '../../../content/seminars/paper-04.json';
import paper05 from '../../../content/seminars/paper-05.json';
import paper06 from '../../../content/seminars/paper-06.json';

// 12 Graded Debate Motions + 5 Formats + 2 MIT Rubrics + 12 Van Cleave CC-BY Fallacy Yellow Cards
import motion01 from '../../../content/debates/motion-01.json';
import motion02 from '../../../content/debates/motion-02.json';
import motion03 from '../../../content/debates/motion-03.json';
import motion04 from '../../../content/debates/motion-04.json';
import motion05 from '../../../content/debates/motion-05.json';
import motion06 from '../../../content/debates/motion-06.json';
import motion07 from '../../../content/debates/motion-07.json';
import motion08 from '../../../content/debates/motion-08.json';
import motion09 from '../../../content/debates/motion-09.json';
import motion10 from '../../../content/debates/motion-10.json';
import motion11 from '../../../content/debates/motion-11.json';
import motion12 from '../../../content/debates/motion-12.json';
import debateFormatsRaw from '../../../content/debates/formats.json';
import rubricDebateLogicRaw from '../../../content/debates/rubric-debate-logic.json';
import rubricDebateRedteamIcRaw from '../../../content/debates/rubric-debate-redteam-ic.json';
import fallacyDeckRaw from '../../../content/debates/fallacy-deck.json';

// 4 Original MIT ArkheSim Complex-Systems Micro-Simulations
import sim01 from '../../../content/simulations/sim-01-compute-auction.json';
import sim02 from '../../../content/simulations/sim-02-supply-chain-bullwhip.json';
import sim03 from '../../../content/simulations/sim-03-marketplace-liquidity.json';
import sim04 from '../../../content/simulations/sim-04-startup-runway-crisis.json';

// 6 Elective Specialization Tracks (E1-E6) + 6 Deep Knowledge Frontier Tiers (K1-K6)
import electiveE1 from '../../../content/electives/elective-e1-web-games.json';
import electiveE2 from '../../../content/electives/elective-e2-opc-ai-saas.json';
import electiveE3 from '../../../content/electives/elective-e3-multimodal-brand.json';
import electiveE4 from '../../../content/electives/elective-e4-crossborder-consulting.json';
import electiveE5 from '../../../content/electives/elective-e5-embodied-edge-ai.json';
import electiveE6 from '../../../content/electives/elective-e6-ai-for-science-civic.json';
import knowledgeK1 from '../../../content/electives/knowledge-k1-math-engineering.json';
import knowledgeK2 from '../../../content/electives/knowledge-k2-ml-autograd.json';
import knowledgeK3 from '../../../content/electives/knowledge-k3-transformer-llm.json';
import knowledgeK4 from '../../../content/electives/knowledge-k4-posttraining-rlvr.json';
import knowledgeK5 from '../../../content/electives/knowledge-k5-agent-harness-mcp-eval.json';
import knowledgeK6 from '../../../content/electives/knowledge-k6-mlsys-edge-papers.json';

export type CurriculumPillarId =
  | 'core_required'
  | 'elective'
  | 'knowledge_frontier'
  | 'cross_disciplinary'
  | 'case_seminar'
  | 'structured_debate';

export type PermissiveLicenseId =
  | 'Original'
  | 'MIT'
  | 'Apache-2.0'
  | 'BSD-3-Clause'
  | 'CC-BY-3.0'
  | 'CC-BY-4.0'
  | 'CC0-1.0';

export interface OpenSourceAttributionRef {
  source: string;
  license: PermissiveLicenseId;
  url?: string;
  usage_scope: 'original' | 'adapted_permissive';
  adaptation_note?: string;
  verified_at: string;
}

export type ExternalLinkLicense = 'External-Link-Only';

export interface ExternalFurtherReadingRef {
  source: string;
  url: string;
  license: ExternalLinkLicense;
  usage_scope: 'external_link_only';
  summary: string;
  adaptation_note?: string;
  verified_at: string;
}

export interface CurriculumPillarMeta {
  id: CurriculumPillarId;
  order: number;
  badgeZh: string;
  badgeEn: string;
  titleZh: string;
  titleEn: string;
  subtitleZh: string;
  subtitleEn: string;
  targetTracks: CourseTrackId[];
  itemCount: number;
  unitLabelZh: string;
  unitLabelEn: string;
}

export interface ConundrumOption {
  option_id: string;
  label_zh: string;
  label_en: string;
  rationale_zh: string;
  rationale_en: string;
  second_order_risk_zh: string;
  second_order_risk_en: string;
}

export interface ConundrumFollowup {
  id: string;
  question_zh: string;
  question_en: string;
  probes_assumption_zh: string;
  probes_assumption_en: string;
}

export interface AiPeerDebateSeed {
  stance_option_id: string;
  opening_zh: string;
  opening_en: string;
  challenge_zh: string;
  challenge_en: string;
}

export interface ArkheConundrumItem {
  id: string;
  type: 'seminar';
  seminar_format: 'arkhe_conundrum';
  pillar_type: 'case_seminar';
  seminar_subtype: 'conundrum';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  age_tracks: CourseTrackId[];
  duration_minutes: number;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  story_zh: string;
  story_en: string;
  decision_prompt_zh: string;
  decision_prompt_en: string;
  options: ConundrumOption[];
  socratic_followups: ConundrumFollowup[];
  ai_peer_debate_seeds: {
    empiricist: AiPeerDebateSeed;
    skeptic: AiPeerDebateSeed;
  };
  facilitation_protocol: {
    total_minutes: number;
    steps: Array<{
      phase: string;
      minutes: number;
      title_zh: string;
      title_en: string;
      instruction_zh: string;
      instruction_en: string;
    }>;
  };
  open_source_ref: OpenSourceAttributionRef;
  external_further_reading: ExternalFurtherReadingRef[];
}

export interface CaseNumericExhibit {
  exhibit_id: string;
  title_zh: string;
  title_en: string;
  columns_zh: string[];
  columns_en: string[];
  rows: string[][];
  takeaway_zh: string;
  takeaway_en: string;
}

export interface HbsCaseDossier {
  id: string;
  type: 'seminar';
  seminar_format: 'hbs_case';
  pillar_type: 'case_seminar';
  seminar_subtype: 'hbs_case';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  age_tracks: CourseTrackId[];
  duration_minutes: number;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  protagonist: {
    name_zh: string;
    name_en: string;
    role_zh: string;
    role_en: string;
    company_zh: string;
    company_en: string;
    context_date: string;
  };
  narrative_zh: string;
  narrative_en: string;
  exhibits: CaseNumericExhibit[];
  monday_morning_decision_zh: string;
  monday_morning_decision_en: string;
  board_synthesis_guide: {
    diagnosis_zh: string[];
    diagnosis_en: string[];
    options_zh: string[];
    options_en: string[];
    quantitative_evidence_zh: string[];
    quantitative_evidence_en: string[];
    fatal_risks_zh: string[];
    fatal_risks_en: string[];
  };
  mentor_facilitation_notes: {
    cold_call_opening_zh: string;
    cold_call_opening_en: string;
    common_student_traps_zh: string[];
    common_student_traps_en: string[];
    framework_takeaway_zh: string;
    framework_takeaway_en: string;
  };
  open_source_ref: OpenSourceAttributionRef;
  external_further_reading: ExternalFurtherReadingRef[];
}

export interface PaperPassCheckpoint {
  focus_zh: string;
  focus_en: string;
  checkpoint_zh: string;
  checkpoint_en: string;
}

export interface PaperTeardownGuide {
  id: string;
  type: 'seminar';
  seminar_format: 'paper_roundtable';
  pillar_type: 'case_seminar';
  seminar_subtype: 'paper_teardown';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  age_tracks: CourseTrackId[];
  duration_minutes: number;
  title_zh: string;
  title_en: string;
  paper_citation: string;
  paper_year: number;
  arxiv_url: string;
  summary_zh: string;
  summary_en: string;
  core_hypothesis_zh: string;
  core_hypothesis_en: string;
  three_pass_checkpoints: {
    pass_1_birdseye: PaperPassCheckpoint;
    pass_2_methods_and_math: PaperPassCheckpoint;
    pass_3_reconstruct_and_critique: PaperPassCheckpoint;
  };
  ablation_audit_questions: Array<{
    id: string;
    question_zh: string;
    question_en: string;
    what_to_check_zh: string;
    what_to_check_en: string;
  }>;
  consumer_gpu_and_opc_adaptation: {
    single_gpu_repro_zh: string;
    single_gpu_repro_en: string;
    opc_product_takeaway_zh: string;
    opc_product_takeaway_en: string;
  };
  green_companion_repos: OpenSourceAttributionRef[];
  open_source_ref: OpenSourceAttributionRef;
  external_further_reading: ExternalFurtherReadingRef[];
}

export type SeminarAsset = ArkheConundrumItem | HbsCaseDossier | PaperTeardownGuide;

export type DebateFormatId =
  | 'karl_popper'
  | 'lincoln_douglas'
  | 'british_parliamentary'
  | 'oxford_style'
  | 'red_team_ic';

export interface DebateFormatSpec {
  format_id: DebateFormatId;
  name_zh: string;
  name_en: string;
  age_tracks: CourseTrackId[];
  team_structure_zh: string;
  team_structure_en: string;
  total_minutes: number;
  core_skill_zh: string;
  core_skill_en: string;
  stages: Array<{
    stage: number;
    role: string;
    minutes: number;
    desc_zh: string;
    desc_en: string;
  }>;
  rubric_id: string;
}

export interface DebateFormatsCatalog {
  id: string;
  type: 'debate';
  debate_subtype: 'formats';
  pillar_type: 'structured_debate';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  universal_house_rules: {
    steelman_flip_zh: string;
    steelman_flip_en: string;
    fallacy_yellow_card_zh: string;
    fallacy_yellow_card_en: string;
  };
  formats: DebateFormatSpec[];
  open_source_ref: OpenSourceAttributionRef;
  external_further_reading: ExternalFurtherReadingRef[];
}

export interface DebateScoringRubric {
  id: string;
  type: 'debate';
  debate_subtype: 'rubric';
  pillar_type: 'structured_debate';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  scale_min: number;
  scale_max: number;
  pass_total_score: number;
  max_total_score: number;
  hard_veto_triggers?: Array<{
    id: string;
    title_zh: string;
    title_en: string;
  }>;
  dimensions: Array<{
    id: string;
    name_zh: string;
    name_en: string;
    weight: number;
    anchors: Array<{
      score: number;
      zh: string;
      en: string;
    }>;
  }>;
  open_source_ref: OpenSourceAttributionRef;
}

export interface FallacyYellowCard {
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

export interface FallacyYellowCardDeck {
  id: string;
  type: 'debate';
  debate_subtype: 'fallacy_deck';
  pillar_type: 'structured_debate';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  open_source_ref: OpenSourceAttributionRef;
  cards: FallacyYellowCard[];
}

export interface DebateMotionItem {
  id: string;
  type: 'debate';
  debate_subtype: 'motion';
  pillar_type: 'structured_debate';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  age_tracks: CourseTrackId[];
  recommended_formats: DebateFormatId[];
  title_zh: string;
  title_en: string;
  motion_zh: string;
  motion_en: string;
  context_zh: string;
  context_en: string;
  pro_evidence_seeds: Array<{ zh: string; en: string }>;
  con_evidence_seeds: Array<{ zh: string; en: string }>;
  steelman_flip_prompt_zh: string;
  steelman_flip_prompt_en: string;
  cross_exam_traps: Array<{
    question_zh: string;
    question_en: string;
    weak_answer_trap_zh: string;
    weak_answer_trap_en: string;
  }>;
  likely_fallacies: string[];
  open_source_ref: OpenSourceAttributionRef;
}

export interface ArkheSimParameter {
  key: string;
  label_zh: string;
  label_en: string;
  default_value: number;
  min: number;
  max: number;
  unit: string;
  description_zh: string;
  description_en: string;
}

export interface ArkheSimHiddenRule {
  rule_id: string;
  revealed_at_phase: string;
  title_zh: string;
  title_en: string;
  mechanic_formula: string;
  real_world_lesson_zh: string;
  real_world_lesson_en: string;
}

export interface ArkheSimScenario {
  id: string;
  type: 'simulation';
  pillar_type: 'cross_disciplinary';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  age_tracks: CourseTrackId[];
  player_count: string;
  min_players: number;
  max_players: number;
  duration_minutes: number;
  practice_only: boolean;
  title: string;
  title_zh: string;
  title_en: string;
  summary: string;
  summary_zh: string;
  summary_en: string;
  briefing_zh: string;
  briefing_en: string;
  parameters: ArkheSimParameter[];
  round_config: {
    round_seconds: number;
    actions: Array<{
      action_id: string;
      label_zh: string;
      label_en: string;
      input_type: string;
      range: number[];
      cost_formula: string;
    }>;
  };
  rounds: Array<{
    phase: string;
    title_zh: string;
    title_en: string;
    round_seconds: number;
    actions: Array<{
      action_id: string;
      label_zh: string;
      label_en: string;
      input_type: string;
      range: number[];
      cost_formula: string;
    }>;
  }>;
  outcome_formulas: Record<string, string>;
  visible_rules: string[];
  visible_rules_en: string[];
  hidden_rules: string[];
  hidden_rules_en: string[];
  hidden_rule_specs: ArkheSimHiddenRule[];
  debrief_questions: string[];
  debrief_questions_en: string[];
  socratic_debrief_questions: Array<{ zh: string; en: string }>;
  replay_challenge_zh: string;
  replay_challenge_en: string;
  open_source_ref: OpenSourceAttributionRef;
  external_further_reading: ExternalFurtherReadingRef[];
}

export interface SyllabusUnitSpec {
  unit_id: string;
  hours: number;
  title_zh: string;
  title_en: string;
  outcome_zh: string;
  outcome_en: string;
}

export interface BuildFromScratchProjectSpec {
  repo_template_name: string;
  title_zh: string;
  title_en: string;
  scope_zh: string;
  scope_en: string;
  verifiable_pass_criteria_zh: string;
  verifiable_pass_criteria_en: string;
  automated_check_command: string;
}

export interface EcosystemExitRamps {
  arkheos_hook_zh: string;
  arkheos_hook_en: string;
  arkhecoplay_hook_zh: string;
  arkhecoplay_hook_en: string;
  community_pr_track_zh: string;
  community_pr_track_en: string;
}

export interface ElectiveTrackSpec {
  id: string;
  code: 'E1' | 'E2' | 'E3' | 'E4' | 'E5' | 'E6';
  type: 'elective';
  elective_subtype: 'elective_track';
  pillar_type: 'elective';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  age_tracks: CourseTrackId[];
  estimated_weeks: number;
  prerequisites: string[];
  prerequisites_en: string[];
  prerequisites_summary_zh: string;
  prerequisites_summary_en: string;
  title: string;
  title_zh: string;
  title_en: string;
  summary: string;
  summary_zh: string;
  summary_en: string;
  syllabus_units: SyllabusUnitSpec[];
  build_from_scratch_projects: BuildFromScratchProjectSpec[];
  green_open_source_refs: OpenSourceAttributionRef[];
  green_resources: OpenSourceAttributionRef[];
  external_further_reading: ExternalFurtherReadingRef[];
  ecosystem_exit_ramps: EcosystemExitRamps;
  ecosystem_export: 'arkheos' | 'arkhecoplay' | 'portfolio' | 'oss_pr' | 'community';
  open_source_ref: OpenSourceAttributionRef;
}

export interface KnowledgeTierSpec {
  id: string;
  code: 'K1' | 'K2' | 'K3' | 'K4' | 'K5' | 'K6';
  tier: number;
  tier_order: number;
  type: 'elective';
  elective_subtype: 'knowledge_tier';
  pillar_type: 'knowledge_frontier';
  version: string;
  status: string;
  updated_at: string;
  authors: string[];
  age_tracks: CourseTrackId[];
  estimated_weeks: number;
  prerequisites: string[];
  prerequisites_en: string[];
  prerequisites_summary_zh: string;
  prerequisites_summary_en: string;
  title: string;
  title_zh: string;
  title_en: string;
  summary: string;
  summary_zh: string;
  summary_en: string;
  syllabus_units: SyllabusUnitSpec[];
  build_from_scratch_projects: BuildFromScratchProjectSpec[];
  green_open_source_refs: OpenSourceAttributionRef[];
  green_resources: OpenSourceAttributionRef[];
  external_further_reading: ExternalFurtherReadingRef[];
  ecosystem_exit_ramps: EcosystemExitRamps;
  ecosystem_export: 'arkheos' | 'arkhecoplay' | 'portfolio' | 'oss_pr' | 'community';
  open_source_ref: OpenSourceAttributionRef;
}

export const ARKHE_CONUNDRUMS: ArkheConundrumItem[] = [
  conundrum01,
  conundrum02,
  conundrum03,
  conundrum04,
  conundrum05,
  conundrum06,
  conundrum07,
  conundrum08,
  conundrum09,
  conundrum10,
  conundrum11,
  conundrum12,
] as unknown as ArkheConundrumItem[];

export const HBS_CASE_DOSSIERS: HbsCaseDossier[] = [
  case01,
  case02,
  case03,
  case04,
  case05,
  case06,
] as unknown as HbsCaseDossier[];

export const PAPER_TEARDOWN_GUIDES: PaperTeardownGuide[] = [
  paper01,
  paper02,
  paper03,
  paper04,
  paper05,
  paper06,
] as unknown as PaperTeardownGuide[];

export const ALL_SEMINAR_ASSETS: SeminarAsset[] = [
  ...ARKHE_CONUNDRUMS,
  ...HBS_CASE_DOSSIERS,
  ...PAPER_TEARDOWN_GUIDES,
];

export const DEBATE_MOTIONS: DebateMotionItem[] = [
  motion01,
  motion02,
  motion03,
  motion04,
  motion05,
  motion06,
  motion07,
  motion08,
  motion09,
  motion10,
  motion11,
  motion12,
] as unknown as DebateMotionItem[];

export const DEBATE_FORMATS_CATALOG = debateFormatsRaw as unknown as DebateFormatsCatalog;
export const DEBATE_FORMATS: DebateFormatSpec[] = DEBATE_FORMATS_CATALOG.formats;

export const DEBATE_RUBRICS: DebateScoringRubric[] = [
  rubricDebateLogicRaw,
  rubricDebateRedteamIcRaw,
] as unknown as DebateScoringRubric[];

export const LOGICAL_FALLACY_DECK = fallacyDeckRaw as unknown as FallacyYellowCardDeck;
export const LOGICAL_FALLACY_CARDS: FallacyYellowCard[] = LOGICAL_FALLACY_DECK.cards;

export const ARKHESIM_SCENARIOS: ArkheSimScenario[] = [
  sim01,
  sim02,
  sim03,
  sim04,
] as unknown as ArkheSimScenario[];

export const ELECTIVE_TRACKS: ElectiveTrackSpec[] = [
  electiveE1,
  electiveE2,
  electiveE3,
  electiveE4,
  electiveE5,
  electiveE6,
] as unknown as ElectiveTrackSpec[];

export const KNOWLEDGE_TIERS: KnowledgeTierSpec[] = [
  knowledgeK1,
  knowledgeK2,
  knowledgeK3,
  knowledgeK4,
  knowledgeK5,
  knowledgeK6,
] as unknown as KnowledgeTierSpec[];

export const SIX_PILLAR_CATALOG: CurriculumPillarMeta[] = [
  {
    id: 'core_required',
    order: 1,
    badgeZh: '支柱 1 · 必修课',
    badgeEn: 'Pillar 1 · Core Required',
    titleZh: '必修课：四阶螺旋 AI 原理与 6 站商业实证',
    titleEn: 'Core Required: 4-Track AI Foundations & 6-Station Venture Validation',
    subtitleZh: '覆盖 9–11 岁启蒙轨、12–15 岁造物轨、16–18 岁创始人轨与 18+ 成人 OPC 轨共 56 节双语核心课。',
    subtitleEn: '56 bilingual core lessons across Explorer (9–11), Builder (12–15), Founder (16–18), and Adult OPC (18+) tracks.',
    targetTracks: ['track_a', 'track_b', 'track_c', 'adult'],
    itemCount: ALL_COURSE_LESSONS.length,
    unitLabelZh: '节核心课',
    unitLabelEn: 'core lessons',
  },
  {
    id: 'elective',
    order: 2,
    badgeZh: '支柱 2 · 自选课',
    badgeEn: 'Pillar 2 · Electives',
    titleZh: '自选课：6 大行业与角色专修工坊（E1–E6）',
    titleEn: 'Electives: 6 Specialization Studios (E1–E6)',
    subtitleZh: 'Web 小游戏、OPC 垂直 SaaS、多模态视觉叙事、跨境出海咨询、具身端侧 AI 与 AI for Science 六大实战出口。',
    subtitleEn: 'Six modular tracks: Web Games, OPC AI SaaS, Multimodal Brand, Cross-Border Advisory, Embodied Edge AI, and AI for Science.',
    targetTracks: ['track_a', 'track_b', 'track_c', 'adult'],
    itemCount: ELECTIVE_TRACKS.length,
    unitLabelZh: '个专修方向',
    unitLabelEn: 'specialization tracks',
  },
  {
    id: 'knowledge_frontier',
    order: 3,
    badgeZh: '支柱 3 · 知识课',
    badgeEn: 'Pillar 3 · Deep Knowledge',
    titleZh: '知识课：6 阶自主硬核 AI 底层与论文复现（K1–K6）',
    titleEn: 'Deep Knowledge: 6-Tier From-Scratch Hardcore AI & Paper Club (K1–K6)',
    subtitleZh: '面向技术与学术型学习者：每阶必过带单元测试的手搓微项目，全线锚定绿标开源仓（MIT / Apache-2.0 / CC BY 4.0）。',
    subtitleEn: 'Unit-tested build-from-scratch micro-projects from NumPy autograd to GRPO, MCP harnesses, and Triton FlashAttention on verified permissive repos.',
    targetTracks: ['track_c', 'adult'],
    itemCount: KNOWLEDGE_TIERS.length,
    unitLabelZh: '个硬核阶梯',
    unitLabelEn: 'frontier tiers',
  },
  {
    id: 'cross_disciplinary',
    order: 4,
    badgeZh: '支柱 4 · 拓展课',
    badgeEn: 'Pillar 4 · Extension & ArkheSim',
    titleZh: '拓展课：原创 ArkheSim 复杂系统博弈微模拟与跨学科视野',
    titleEn: 'Extension: Original MIT ArkheSim Complex-Systems Simulations',
    subtitleZh: '4 款含隐藏规则与苏格拉底复盘的 2–4 人策略微模拟：算力拍卖、供应链牛鞭、双边平台流动性与创业跑道危机。',
    subtitleEn: 'Four 2–4 player simulations with hidden mechanics and Socratic replay debriefs: Compute Auction, Bullwhip, Marketplace Liquidity, and Runway Crisis.',
    targetTracks: ['track_a', 'track_b', 'track_c', 'adult'],
    itemCount: ARKHESIM_SCENARIOS.length,
    unitLabelZh: '款博弈微模拟',
    unitLabelEn: 'simulations',
  },
  {
    id: 'case_seminar',
    order: 5,
    badgeZh: '支柱 5 · 讨论课',
    badgeEn: 'Pillar 5 · Seminars',
    titleZh: '讨论课：两难微研讨、HBS 商业案例与前沿论文圆桌',
    titleEn: 'Seminars: ArkheConundrums, HBS-Style Cases & Paper Teardowns',
    subtitleZh: '12 个原创两难困境、6 份含完整数据表的商业/AI 案例案卷与 6 篇经典及 2025–2026 论文三遍精读拆解指南。',
    subtitleEn: '12 original ArkheConundrums, 6 data-rich HBS-style case dossiers, and 6 classic + 2025–2026 paper-teardown guides.',
    targetTracks: ['track_a', 'track_b', 'track_c', 'adult'],
    itemCount: ALL_SEMINAR_ASSETS.length,
    unitLabelZh: '份研讨案卷',
    unitLabelEn: 'seminar guides',
  },
  {
    id: 'structured_debate',
    order: 6,
    badgeZh: '支柱 6 · 辩论课',
    badgeEn: 'Pillar 6 · Structured Debates',
    titleZh: '辩论课：五大赛制、钢人化反转、谬误黄牌与红蓝军 IC 对抗',
    titleEn: 'Structured Debates: 5 Formats, Steelman Flip, Fallacy Deck & Red-Team IC',
    subtitleZh: '12 道分级双语辩题、5 套赛制规程、2 套 MIT 评分量表及 12 张 Van Cleave CC BY 实时逻辑谬误黄牌。',
    subtitleEn: '12 graded bilingual motions, 5 debate format specs, 2 MIT rubrics, and 12 Van Cleave CC BY fallacy yellow cards.',
    targetTracks: ['track_a', 'track_b', 'track_c', 'adult'],
    itemCount: DEBATE_MOTIONS.length,
    unitLabelZh: '道分级辩题',
    unitLabelEn: 'graded motions',
  },
];

export const CURRICULUM_SUMMARY_STATS = {
  pillarsCount: SIX_PILLAR_CATALOG.length,
  tracksCount: Object.keys(COURSE_TRACK_META).length,
  coreLessonsTotal: ALL_COURSE_LESSONS.length,
  coreLessonsByTrack: {
    track_a: COURSE_PATHS.track_a.length,
    track_b: COURSE_PATHS.track_b.length,
    track_c: COURSE_PATHS.track_c.length,
    adult: COURSE_PATHS.adult.length,
  },
  electiveTracksCount: ELECTIVE_TRACKS.length,
  knowledgeTiersCount: KNOWLEDGE_TIERS.length,
  conundrumsCount: ARKHE_CONUNDRUMS.length,
  hbsCasesCount: HBS_CASE_DOSSIERS.length,
  paperGuidesCount: PAPER_TEARDOWN_GUIDES.length,
  seminarsTotal: ALL_SEMINAR_ASSETS.length,
  debateMotionsCount: DEBATE_MOTIONS.length,
  debateFormatsCount: DEBATE_FORMATS.length,
  debateRubricsCount: DEBATE_RUBRICS.length,
  fallacyYellowCardsCount: LOGICAL_FALLACY_CARDS.length,
  arkheSimScenariosCount: ARKHESIM_SCENARIOS.length,
} as const;

export function getPillarMeta(pillarId: CurriculumPillarId): CurriculumPillarMeta | undefined {
  return SIX_PILLAR_CATALOG.find((p) => p.id === pillarId);
}

export function getSeminarsByTrack(trackId: CourseTrackId): SeminarAsset[] {
  return ALL_SEMINAR_ASSETS.filter((item) => item.age_tracks.includes(trackId));
}

export function getDebateMotionsByTrack(trackId: CourseTrackId): DebateMotionItem[] {
  return DEBATE_MOTIONS.filter((item) => item.age_tracks.includes(trackId));
}

export function getSimulationsByTrack(trackId: CourseTrackId): ArkheSimScenario[] {
  return ARKHESIM_SCENARIOS.filter((item) => item.age_tracks.includes(trackId));
}

export function getElectivesByTrack(trackId: CourseTrackId): ElectiveTrackSpec[] {
  return ELECTIVE_TRACKS.filter((item) => item.age_tracks.includes(trackId));
}

export function getKnowledgeTierByCode(
  code: KnowledgeTierSpec['code'],
): KnowledgeTierSpec | undefined {
  return KNOWLEDGE_TIERS.find((item) => item.code === code);
}

export function getSeminarById(id: string): SeminarAsset | undefined {
  return ALL_SEMINAR_ASSETS.find((item) => item.id === id);
}

export function getDebateMotionById(id: string): DebateMotionItem | undefined {
  return DEBATE_MOTIONS.find((item) => item.id === id);
}

export function getSimulationById(id: string): ArkheSimScenario | undefined {
  return ARKHESIM_SCENARIOS.find((item) => item.id === id);
}

export function getElectiveOrKnowledgeById(
  id: string,
): ElectiveTrackSpec | KnowledgeTierSpec | undefined {
  return (
    ELECTIVE_TRACKS.find((item) => item.id === id) ??
    KNOWLEDGE_TIERS.find((item) => item.id === id)
  );
}
