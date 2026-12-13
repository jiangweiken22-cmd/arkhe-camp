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

export interface ExplainMessage {
  id: string;
  role: 'kid' | 'ai_mentor' | 'human_mentor';
  author_name?: string;
  text: string;
  hint_level?: 0 | 1 | 2 | 3;
  card_ids?: string[];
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
  messages: RoleplayMessage[];
  debrief: {
    stats: RoleplayDebriefStats;
    debrief_text: string;
    recommended_card_ids: string[];
  } | null;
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
  summary: string;
  domain: Domain;
  strand: Strand;
  stations: StationNumber[];
  tracks: Track[];
  difficulty: 'intro' | 'core' | 'advanced';
  read_minutes: number;
  body_md: string;
  key_points: string[];
  do_it?: CardDoIt | null;
  check_it?: CardCheckIt | null;
  example?: { bad: string; good: string };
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
  intro: string;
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
  content_type: ContentType;
  status: ContentStatus;
  title: string;
  summary: string;
  stations: StationNumber[];
  tracks: Track[];
  domain?: Domain;
  strand?: Strand;
  authors: string[];
  updated_at: string;
  review_note?: string;
  reviewed_by?: string;
  publish_gate_ok?: boolean;
  payload: KnowledgeCardData | TemplateData | RubricData | HintsData | RoleData;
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
