import type {
  ContentStatus,
  ContentType,
  Domain,
  PreviewDimensionScore,
  PreviewResponse,
  RoleplayDebriefStats,
  RoleplayDifficulty,
  RoleplayEndType,
  RoleplayPatienceMood,
  StationNumber,
  Strand,
  Track,
  UserRole,
  ValidEvidenceType,
} from '@contracts/tutor-api';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  track: Track;
  birth_year?: number;
}

export interface ProjectRecord {
  id: string;
  owner: string;
  title: string;
  vision: string;
  current_station: StationNumber;
  status: 'active' | 'completed';
  created_at: string;
}

export type StationVisualState = 'locked' | 'available' | 'current' | 'passed' | 'insufficient';

export interface StationProgress {
  pb_station_id?: string;
  station: StationNumber;
  status: StationVisualState;
  elapsed_minutes: number;
  return_count: number;
  hint_level_max: 0 | 1 | 2 | 3;
  loopback_active?: boolean;
  summary_note?: string;
}

export type D6ContentType = ContentType | 'lecture' | 'range';

export type StanceLevel =
  | 'resistant'
  | 'skeptical'
  | 'indifferent'
  | 'curious'
  | 'interested';

export type StanceLockTrigger = 'pitch' | 'leading' | 'pressure' | 'flattery';

export type StanceKeyTrigger =
  | 'asks_past_behavior'
  | 'asks_cost'
  | 'reflects_quote'
  | 'addresses_concern'
  | 'shows_real_evidence';

export interface StanceTurnPoint {
  turn: number;
  stance: StanceLevel;
  previous_stance: StanceLevel;
  delta: 'up' | 'down' | 'freeze' | 'same';
  kid_message: string;
  lock_triggered?: StanceLockTrigger | null;
  key_unlocked?: string | null;
  key_label?: string | null;
  note: string;
}

export type ReceiptStatus = 'pending' | 'confirmed' | 'denied' | 'expired' | 'suspicious';

export interface EvidenceReceiptRecord {
  id: string;
  evidence_id: string;
  token?: string;
  receipt_url?: string;
  expires_at: string;
  status: ReceiptStatus;
  respondent_quote?: string;
  want_score?: number | null;
  confirmed_at?: string;
  device_hint?: string;
  suspicious?: boolean;
  exempt_reason?: string;
}

export interface PublicReceiptView {
  token: string;
  status: ReceiptStatus;
  kid_name: string;
  project_title: string;
  project_vision: string;
  evidence_summary: string;
  original_quote?: string;
  speaker_label?: string;
  expires_at: string;
  respondent_quote?: string;
  want_score?: number | null;
  confirmed_at?: string;
}

export interface EvidenceItem {
  id: string;
  submission_id: string;
  type: ValidEvidenceType;
  section: string;
  item?: number;
  text?: string;
  speaker?: string;
  file_name?: string;
  url?: string;
  created_at: string;
  receipt?: EvidenceReceiptRecord | null;
  receipt_exempt?: boolean;
  receipt_exempt_reason?: string;
  receipt_exempt_by?: string;
}

export interface MentorFeedbackRecord {
  id: string;
  submission_id: string;
  author_name: string;
  decision: 'pass' | 'return' | 'comment';
  body: string;
  created_at: string;
}

export interface RubricScoreRecord {
  id: string;
  submission_id: string;
  scorer_type: 'ai_estimate' | 'human_mentor';
  scorer_name: string;
  rubric_id: string;
  dimensions: PreviewDimensionScore[];
  total: number;
  missing_evidence_list: string[];
  created_at: string;
}

export interface SubmissionRecord {
  id: string;
  pb_station_id?: string;
  project_id: string;
  owner: string;
  station: StationNumber;
  version: number;
  template_id: string;
  content: Record<string, unknown>;
  status: 'draft' | 'submitted' | 'returned' | 'passed';
  submitted_at?: string;
  change_summary?: string;
  claimed_by?: string | null;
  claimed_by_name?: string | null;
  claimed_at?: string | null;
  evidence: EvidenceItem[];
  preview_result?: PreviewResponse | null;
  mentor_score?: RubricScoreRecord | null;
  feedbacks: MentorFeedbackRecord[];
}

export interface ExplainRetrievedAnchor {
  id: string;
  pillar?: string;
  title?: string;
  theory_anchor?: string;
  plain_summary?: string;
  summary?: string;
  socratic_question?: string;
  guidance?: string;
  source_citation?: string;
  source?: string;
  domain?: string;
  station?: StationNumber;
  case_example?: string;
  score?: number;
  kind?: 'theory' | 'case' | 'card' | 'framework' | string;
}

export interface ExplainMessage {
  id: string;
  role: 'kid' | 'ai_mentor' | 'human_mentor';
  author_name?: string;
  text: string;
  hint_level?: 0 | 1 | 2 | 3;
  card_ids?: string[];
  retrieved_anchors?: ExplainRetrievedAnchor[];
  images?: string[];
  created_at: string;
}

export interface RoleplayMessage {
  id: string;
  role: 'kid' | 'role_play' | 'ai_mentor';
  text: string;
  is_break?: boolean;
  created_at: string;
}

export interface RoleplaySessionState {
  session_id: string | null;
  role_id: string;
  difficulty: RoleplayDifficulty;
  active: boolean;
  paused: boolean;
  ended: boolean;
  end_type: RoleplayEndType | null;
  turns_left: number;
  max_turns: number;
  revealed_count: number;
  total_facts_count: number;
  patience_mood: RoleplayPatienceMood;
  coach_nudge: string | null;
  current_stance: StanceLevel;
  stance_ladder: StanceLevel[];
  stance_ceiling: StanceLevel;
  last_lock_triggered: StanceLockTrigger | null;
  last_lock_notice: string | null;
  last_key_unlocked: string | null;
  stance_history: StanceTurnPoint[];
  keys_unlocked: string[];
  locks_triggered_count: number;
  messages: RoleplayMessage[];
  debrief: {
    stats: RoleplayDebriefStats;
    debrief_text: string;
    recommended_card_ids: string[];
    stance_history?: StanceTurnPoint[];
    keys_unlocked?: string[];
    locks_triggered_count?: number;
    retrieved_anchors?: ExplainRetrievedAnchor[];
  } | null;
}

// ==================== Module C.1-C.4: 1v1 真人分身与预测校准（不含 C.5） ====================

export interface TwinQuote {
  id: string;
  text: string;
  source_evidence_id?: string;
  verified?: boolean;
}

export interface TwinFact {
  id: string;
  text: string;
  quote_ids: string[];
}

export interface RealPersonTwin {
  id: string;
  project_id: string;
  persona_label: string;
  source_speaker: string;
  quotes: TwinQuote[];
  facts: TwinFact[];
  unknowns: string[];
  pending_questions: string[];
  stance: StanceLevel;
  created_at: string;
  updated_at: string;
}

export interface TwinChatMessage {
  id: string;
  role: 'kid' | 'twin';
  text: string;
  cites?: string[];
  refused?: boolean;
  added_to_pending?: string | null;
  stance?: StanceLevel;
  created_at: string;
}

export type PredictionItemType = 'stuck_point' | 'want' | 'quote_guess' | 'pay';
export type PredictionConfidence = 0.5 | 0.7 | 0.9;

export interface PredictionItem {
  id: string;
  type: PredictionItemType;
  claim: string;
  predicted_want?: number;
  predicted_pay?: boolean;
  confidence: PredictionConfidence;
}

export interface PredictionActualItem {
  item_id: string;
  happened?: boolean;
  actual_want?: number;
  actual_quote?: string;
  quote_hit?: boolean;
  from_receipt?: boolean;
  unverified_notice?: boolean;
}

export interface PredictionScore {
  accuracy: number;
  brier_avg: number | null;
  overconfidence: number;
  scored_count: number;
  hit_count: number;
}

export interface PredictionRecord {
  id: string;
  project_id: string;
  twin_id: string;
  twin_label: string;
  station: 3 | 4;
  items: PredictionItem[];
  locked_at: string | null;
  actual: PredictionActualItem[] | null;
  score: PredictionScore | null;
  unsealed_at?: string | null;
  created_at: string;
}

// ==================== Module C.5: 多消费者试卖沙盘 + SSR 意愿映射 + 真人实测对撞校准 ====================

export type ConsumerIntentTier =
  | 'reject'
  | 'hesitant'
  | 'try_free'
  | 'pay_small'
  | 'strong_buy';

export interface SimulatedConsumerReaction {
  persona_id: string;
  display_name: string;
  archetype: string;
  age_label: string;
  budget_label: string;
  source: 'synthetic_persona' | 'real_twin_anchor';
  gut_reaction: string;
  concrete_objection: string;
  falsification_question: string;
  intent_tier: ConsumerIntentTier;
  try_prob: number;
  pay_prob: number;
  max_willing_price: number;
}

export interface PriceCurvePoint {
  price: number;
  expected_pay_rate: number;
}

export interface TopObjectionItem {
  reason: string;
  count: number;
  example_persona: string;
}

export interface PanelSimulateSummary {
  cohort_size: number;
  simulated_try_rate: number;
  simulated_pay_rate: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  prediction_optimism_gap: number;
  price_cliff?: number | null;
  price_curve: PriceCurvePoint[];
  top_objections: TopObjectionItem[];
  actionable_real_world_tasks: string[];
  disclaimer: string;
}

export interface RealTwinAnchorInput {
  twin_id: string;
  display_name: string;
  quotes: string[];
  tags?: string[];
}

export interface PanelSimulateRequest {
  project_id: string;
  station: StationNumber;
  track: Track;
  offer_summary: string;
  target_audience?: string;
  ask_price?: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  real_twins?: RealTwinAnchorInput[];
}

export interface PanelSimulateResponse {
  ok: boolean;
  refused_ghostwrite?: boolean;
  coach_prompt?: string;
  is_simulated: true;
  evidence_eligible: false;
  personas: SimulatedConsumerReaction[];
  summary: PanelSimulateSummary;
}

export interface PanelCalibrateRequest {
  project_id: string;
  panel_run_id?: string;
  track: Track;
  simulated_try_rate: number;
  simulated_pay_rate: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  price_curve?: PriceCurvePoint[];
  real_tested_count: number;
  real_try_count: number;
  real_pay_count: number;
  verified_receipt_count?: number;
  real_rejection_quotes?: string[];
}

export interface PanelCalibrateResponse {
  ok: boolean;
  real_try_rate: number;
  real_pay_rate: number;
  kid_vs_real_gap: number;
  ai_vs_real_gap: number;
  calibrated_price_curve: PriceCurvePoint[];
  reality_breaker_unlocked: boolean;
  badge_label: string;
  reflection_prompt: string;
}

export interface PanelRunRecord {
  id: string;
  project_id: string;
  station: StationNumber;
  track: Track;
  status: 'simulated' | 'calibrated';
  offer_summary: string;
  target_audience?: string;
  ask_price?: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  personas: SimulatedConsumerReaction[];
  summary: PanelSimulateSummary;
  locked_at: string;
  real_tested_count?: number;
  real_try_count?: number;
  real_pay_count?: number;
  real_receipt_ids?: string[];
  real_rejection_quotes?: string[];
  calibration?: PanelCalibrateResponse | null;
  created_at?: string;
  updated_at?: string;
  persisted_in_pb?: boolean;
}

// ==================== Module D: AI 造物台 / 互动讲堂 / 故障靶场 ====================

export type BuildBenchZone =
  | 'prompt'
  | 'compare'
  | 'prototype'
  | 'exam'
  | 'tools'
  | 'lecture'
  | 'range';

export interface PromptBlocks {
  role: string;
  task: string;
  example: string;
  format: string;
  input_material: string;
  variables?: string;
}

export interface BuildVersionRecord {
  id: string;
  project_id: string;
  version: number;
  prompt_summary: string;
  prompt_cards: PromptBlocks;
  html: string;
  parent_id: string | null;
  mounted_to_station3?: boolean;
  created_at: string;
}

export interface ExamCaseItem {
  id: string;
  input: string;
  expected: string;
  is_refusal_case?: boolean;
  keyword_rule?: string;
  actual_output?: string;
  kid_verdict?: 'pass' | 'fail' | null;
  auto_verdict?: 'pass' | 'fail' | null;
}

export interface ToolCardSpec {
  id: 'calculator' | 'inventory' | 'save_record';
  name: string;
  description: string;
  parameters_spec: string;
  when_to_use: string;
  fallback_rule: string;
  enabled: boolean;
}

// ==================== D11: 双核筛选 & 反黑盒代码透视镜契约 ====================

export type DualCoreFilterMode = 'all' | 'ai' | 'biz';

export interface ExplainCodeLayer {
  id: 'security' | 'html' | 'css' | 'js' | string;
  title: string;
  role_summary: string;
  if_removed: string;
  snippet: string;
  line_count: number;
  line_hint?: string;
}

export interface ExplainCodeChallenge {
  id: string;
  title: string;
  question: string;
  choices: [string, string, string];
  correct_index: 0 | 1 | 2;
  explanation: string;
  target_variable?: string;
  verify_tip?: string;
}

export interface ExplainCodeResponse {
  ok: boolean;
  source: 'tutor_api' | 'local_static_analyzer';
  summary: string;
  layers: ExplainCodeLayer[];
  safety_warnings: string[];
  challenges: ExplainCodeChallenge[];
  retrieved_anchors?: ExplainRetrievedAnchor[];
  ghostwrite_refused?: boolean;
  socratic_questions?: string[];
}

export interface ReflectionCardEntry {
  id: string;
  created_at: string;
  station: StationNumber;
  missed: string;
  why: string;
  next_step: string;
}

export interface CoursePathProgressState {
  completedLessonIds: string[];
  checkedStepIds: string[];
  quizScores: Record<string, number>;
  updatedAt: string;
}

export interface LearningProgressState {
  solvedIds: string[];
  labsVisited: string[];
  clearedRangeIds: string[];
  reflections: ReflectionCardEntry[];
  cohortCode: string;
  focusBlocksCompleted: number;
  transitionChecks: {
    completed_one_project: boolean;
    two_min_walkthrough: boolean;
    three_weeks_streak: boolean;
  };
  coursePathProgress?: CoursePathProgressState;
  updatedAt: string;
}

export interface LectureAct {
  act_no: number;
  title: string;
  title_en?: string;
  narration: string;
  narration_en?: string;
  classmate_question: string;
  classmate_question_en?: string;
  classmate_answer?: string;
  classmate_answer_en?: string;
  do_step: {
    label: string;
    target_zone: 'prompt' | 'compare' | 'prototype' | 'exam' | 'tools';
    instruction: string;
  };
  do_step_en?: string;
  check: string;
  check_en?: string;
  diagram_steps: string[];
}

export interface LectureData {
  id: string;
  type: 'lecture';
  version: string;
  status: ContentStatus;
  title: string;
  title_en?: string;
  summary: string;
  summary_en?: string;
  body_en?: string;
  key_points_en?: string[];
  tracks: Track[];
  related_cards: string[];
  acts: LectureAct[];
  authors?: string[];
  updated_at?: string;
}

export interface RangeData {
  id: string;
  type: 'range';
  version: string;
  status: ContentStatus;
  title: string;
  title_en?: string;
  summary: string;
  summary_en?: string;
  body_en?: string;
  key_points_en?: string[];
  tracks: Track[];
  broken_prompt: string;
  broken_prompt_en?: string;
  symptom: string;
  symptom_en?: string;
  hint_ladder_id: string;
  hints: string[];
  pass_rule: string;
  pass_rule_en?: string;
  sample_trap_input: string;
  expected_fix_keywords?: string[];
  sample_exam_cases?: Array<{
    question: string;
    expected_behavior: string;
    expect_refusal?: boolean;
    expected_keywords?: string[];
  }>;
  authors?: string[];
  updated_at?: string;
}

export interface HandRaiseRecord {
  id: string;
  owner: string;
  kid_name: string;
  project_id: string;
  project_title: string;
  station: StationNumber;
  reason: string;
  note: string;
  status: 'open' | 'claimed' | 'resolved';
  claimed_by?: string | null;
  claimed_by_name?: string | null;
  created_at: string;
}

export interface MentorMessageRecord {
  id: string;
  owner: string;
  project_id: string;
  sender_name: string;
  sender_role: 'mentor' | 'kid';
  body: string;
  meeting_url?: string;
  created_at: string;
}

export interface CardUsageRecord {
  id: string;
  owner: string;
  project_id: string;
  station: StationNumber;
  card_id: string;
  domain: Domain;
  verified_by_kid: boolean;
  verified_at?: string;
}

// ==================== Content Schemas ====================

export interface CardDoIt {
  text: string;
  produces: string;
  target_section_id?: string;
  tool: string | null;
  minutes: number;
}

export interface CardCheckIt {
  method: 'real_person' | 'data' | 'rubric';
  text: string;
  pass_signal: string;
  rubric_dimension_ids?: string[];
}

export interface KnowledgeCardData {
  id: string;
  type: 'card';
  version: string;
  status: ContentStatus;
  locale: string;
  updated_at: string;
  authors: string[];
  title: string;
  title_en?: string;
  summary: string;
  summary_en?: string;
  domain: Domain;
  strand: Strand;
  stations: StationNumber[];
  tracks: Track[];
  difficulty: 'intro' | 'core' | 'advanced';
  read_minutes: number;
  body_md: string;
  body_en?: string;
  key_points: string[];
  key_points_en?: string[];
  do_it?: CardDoIt | null;
  do_it_en?: {
    text: string;
    produces?: string;
    tool?: string | null;
  } | null;
  check_it?: CardCheckIt | null;
  check_it_en?: {
    text: string;
    pass_signal?: string;
  } | null;
  example?: { bad: string; good: string };
  example_en?: { bad: string; good: string };
  related_cards?: string[];
  stuck_point_ids?: string[];
}

export interface TemplateFieldDef {
  id: string;
  label: string;
  help?: string;
  field_type: 'text' | 'longtext' | 'list' | 'quote_list' | 'choice' | 'repeat_group';
  required?: boolean;
  min_items?: number;
  max_items?: number;
  voice_input?: boolean;
  placeholder?: string;
  options?: string[];
  fields?: TemplateFieldDef[];
  evidence_slot?: {
    accepted_types: ValidEvidenceType[];
    min: number;
  };
}

export interface TemplateData {
  id: string;
  type: 'template';
  version: string;
  status: ContentStatus;
  station: StationNumber;
  track: Track;
  title: string;
  title_en?: string;
  summary_en?: string;
  intro: string;
  intro_en?: string;
  body_en?: string;
  key_points_en?: string[];
  sections: TemplateFieldDef[];
  submit_rule: {
    required_section_ids: string[];
    min_evidence_count: number;
  };
  sample?: Record<string, unknown>;
}

export interface RubricDimensionDef {
  id: string;
  name: string;
  weight: number;
  evidence_weight: number;
  quality_levels: Array<{ level: number; descriptor: string }>;
  evidence: {
    accepted_types: ValidEvidenceType[];
    levels: Array<{ level: number; descriptor: string }>;
  };
  template_section_ids: string[];
  missing_hint: Record<Track, string>;
}

export interface RubricData {
  id: string;
  type: 'rubric';
  version: string;
  status: ContentStatus;
  station: StationNumber;
  track: Track;
  pass_score: number;
  upgrade_hint_score?: number;
  dimensions: RubricDimensionDef[];
}

export interface HintsData {
  id: string;
  type: 'hints';
  version: string;
  status: ContentStatus;
  station: StationNumber;
  track: Track;
  stuck_points: Array<{
    id: string;
    label: string;
    signals: string[];
    levels: Array<{ level: 1 | 2 | 3; text: string }>;
    card_ids: string[];
  }>;
}

export interface RoleData {
  id: string;
  type: 'role';
  version: string;
  status: ContentStatus;
  name: string;
  station: StationNumber;
  tracks: Track[];
  skill: string;
  public_profile: {
    display_name_template: string;
    avatar: string;
    one_liner: string;
    context_source: string;
    opening_line: string;
    kid_goal: string;
  };
  difficulty_levels: Array<{
    level: RoleplayDifficulty;
    label: string;
    max_turns: number;
    patience_start: number;
    verbosity: string;
    coach_nudges: boolean;
    facts_count: number;
  }>;
  track_overrides?: Partial<
    Record<
      Track,
      {
        public_profile?: Partial<RoleData['public_profile']>;
        difficulty_levels?: RoleData['difficulty_levels'];
      }
    >
  >;
  debrief: {
    dimensions: Array<{ id: string; name: string; measure: string; show_to: Track[] }>;
    junior_style: string;
    senior_style: string;
    next_step_card_ids: string[];
  };
}

export interface ContentItemWrapper {
  id: string;
  pb_id?: string;
  content_type: D6ContentType;
  status: ContentStatus;
  title: string;
  title_en?: string;
  summary: string;
  summary_en?: string;
  stations: StationNumber[];
  tracks: Track[];
  domain?: Domain;
  strand?: Strand;
  authors: string[];
  updated_at: string;
  review_note?: string;
  reviewed_by?: string;
  publish_gate_ok?: boolean;
  payload:
    | KnowledgeCardData
    | TemplateData
    | RubricData
    | HintsData
    | RoleData
    | LectureData
    | RangeData;
}

export interface PublishGateResult {
  ok: boolean;
  reasons: string[];
}

export interface MentorKidRow {
  kid_id: string;
  kid_name: string;
  kid_email?: string;
  age: number;
  track: Track;
  project_id: string;
  project_title: string;
  current_station: StationNumber;
  elapsed_minutes: number;
  expected_minutes: number;
  hint_level_max: 0 | 1 | 2 | 3;
  return_count: number;
  stuck_score: number;
  stuck_level: 'green' | 'orange' | 'red';
  pending_submissions: number;
  hand_raised: boolean;
  hand_raise_reason?: string;
  open_hand_raise_ids?: string[];
  claimed_hand_raise_ids?: string[];
  claimed_by?: string | null;
  claimed_by_name?: string | null;
  latest_submission: SubmissionRecord;
  ai_conversation: ExplainMessage[];
  mentor_messages: MentorMessageRecord[];
  loopback_active?: boolean;
  takeover_loaded?: boolean;
  takeover_ms?: number;
}

// ==================== D9: 交互式商业模式假设画布（BMC Studio） ====================

export type BmcHypothesisStatus = 'assumption' | 'verified' | 'falsified';

export interface BmcBlockState {
  text: string;
  status: BmcHypothesisStatus;
  falsification_threshold: string;
  evidence_ids: string[];
}

export interface BmcAffordableLossState {
  max_money: string;
  max_hours: string;
}

export interface BmcCanvasState {
  blocks: Record<string, BmcBlockState>;
  affordable_loss: BmcAffordableLossState;
  updated_at: string;
}

// ==================== D9/D10: 导师台 RSI 自迭代教研雷达（v0.1 / v0.2 全源进化兼容） ====================

export interface RsiDataSourceEntry {
  id?: string;
  name?: string;
  label?: string;
  kind?: string;
  count?: number;
  status?: 'active' | 'live' | 'ready' | 'fallback' | 'empty' | 'standby' | string;
  detail?: string;
}

export type RsiDataSourcesUsed =
  | string[]
  | RsiDataSourceEntry[]
  | Record<string, number | string | boolean | RsiDataSourceEntry>;

export interface RsiCoverageGapItem {
  station: StationNumber;
  station_name?: string;
  track?: Track;
  domain?: string;
  content_cards?: number;
  corpus_anchors?: number;
  density_score?: number;
  severity?: 'high' | 'medium' | 'low';
  recommended_topic?: string;
  card_count?: number;
  case_count?: number;
  range_count?: number;
  signal_count?: number;
  cluster_count?: number;
  coverage_score?: number;
  status?: 'thin' | 'gap' | 'adequate' | 'strong' | string;
  is_thin?: boolean;
  gap_reason?: string;
  missing_topics?: string[];
  recommended_sources?: string[];
}

export type RsiSourceCitation =
  | string
  | {
      id?: string;
      title?: string;
      label?: string;
      source?: string;
      author?: string;
      institution?: string;
      category?: string;
      url?: string;
      note?: string;
    };

export interface RsiPrecisionBenchmark {
  baseline_precision?: number;
  augmented_precision?: number;
  delta_precision?: number;
  anchor_hit_rate?: number;
  evaluated_cases?: number;
  schema_valid?: boolean;
  benchmark_passed?: boolean;
  before_score?: number;
  after_score?: number;
  delta?: number;
  delta_pct?: number;
  net_gain?: number;
  before_precision?: number;
  after_precision?: number;
  golden_regression_count?: number;
  golden_zero_regression?: boolean;
  golden_pass_rate?: number;
  sample_size?: number;
  metric_label?: string;
  status?: 'passed' | 'improved' | 'gated' | 'pending' | string;
  summary?: string;
}

export interface RsiCorpusInventory {
  total_entries: number;
  by_pillar: Record<string, number>;
  by_station: Record<string, number>;
}

export interface RsiTelemetrySummary {
  ok: boolean;
  engine_version?: string;
  total_signals?: number;
  pending_clusters?: number;
  last_harvest_at?: string | null;
  safety_invariant?: string;
  signals_by_station?: Record<string, number>;
  golden_baseline?: {
    total_cases?: number;
    d9_academic_cases?: number;
    d10_precision_cases?: number;
    pass_gate_min_rate?: number;
  };
  content_inventory?: {
    cards?: number;
    ranges?: number;
    roles?: number;
    hints?: number;
    rubrics?: number;
  };
  corpus_inventory?: RsiCorpusInventory;
  default_signal_snapshot?: {
    total_signals_analyzed?: number;
    clusters?: RsiHarvestCluster[];
    proposal_count?: number;
  };
  data_sources_used?: RsiDataSourcesUsed;
  coverage_gaps?: RsiCoverageGapItem[];
  precision_benchmark?: RsiPrecisionBenchmark;
  source_citations?: RsiSourceCitation[];
}

export interface RsiHarvestCluster {
  kind: string;
  label: string;
  count: number;
  station: StationNumber;
  severity: 'low' | 'medium' | 'high';
  reflexion_note?: string;
}

export interface RsiHarvestProposal {
  proposal_id: string;
  asset_type: 'card' | 'range' | string;
  target_id: string;
  station: StationNumber;
  tracks: Track[];
  cluster_label: string;
  trigger_count: number;
  reflexion_diagnosis: string;
  draft_json: Record<string, unknown>;
  human_gate_required: boolean;
  source_citations?: RsiSourceCitation[];
  precision_benchmark?: RsiPrecisionBenchmark;
  data_sources_used?: RsiDataSourcesUsed;
}

export interface RsiHarvestResponse {
  ok: boolean;
  engine_version: string;
  total_signals_analyzed: number;
  clusters: RsiHarvestCluster[];
  proposals: RsiHarvestProposal[];
  golden_candidates: Array<Record<string, unknown>>;
  safety_invariant: string;
  data_sources_used?: RsiDataSourcesUsed;
  coverage_gaps?: RsiCoverageGapItem[];
  source_citations?: RsiSourceCitation[];
  precision_benchmark?: RsiPrecisionBenchmark;
}
