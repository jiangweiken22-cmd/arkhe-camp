import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { pb, TUTOR_API_URL } from '@/services/pb';
import {
  IconBook,
  IconCheck,
  IconChevronDown,
  IconCpu,
  IconDoc,
  IconExternal,
  IconGrid,
  IconLock,
  IconRefresh,
  IconSend,
  IconShieldCheck,
  IconSpark,
  IconTarget,
  IconTool,
} from '@/components/Icons';

// ==================== Props & API Contracts ====================

export type DeepTutorTrackId = 'track_a' | 'track_b' | 'track_c' | 'adult';

export interface DeepTutorPanelProps {
  lang: 'zh' | 'en';
  trackId?: DeepTutorTrackId;
  activeLessonId?: string;
  activeLabId?: string;
  initialQuery?: string;
  compact?: boolean;
}

type DeepTutorMode =
  | 'deep_solve'
  | 'concept_probe'
  | 'adaptive_quiz'
  | 'deep_research'
  | 'interactive_viz'
  | 'code_debug';

type QueryModeTab = 'auto' | DeepTutorMode;

type MasteryBand = 'novice' | 'developing' | 'proficient' | 'mastered';

type ExplanationStyle = 'first_principles' | 'analogy_first' | 'code_first' | 'case_first';

type TargetDepth = 'foundational' | 'builder' | 'frontier';

type PillarType =
  | 'core_required'
  | 'elective'
  | 'knowledge_frontier'
  | 'cross_disciplinary'
  | 'case_seminar'
  | 'structured_debate';

interface ConceptMastery {
  concept_id: string;
  p_mastery: number;
  p_transit: number;
  p_slip: number;
  p_guess: number;
  attempts: number;
  correct: number;
  streak: number;
  last_seen: string;
  mastery_band: MasteryBand;
}

interface MisconceptionRecord {
  concept_id: string;
  fault_type: string;
  count: number;
  last_seen: string;
  resolved: boolean;
  note?: string;
}

interface LearningJournalEntry {
  id: string;
  timestamp: string;
  pillar_type: PillarType;
  topic: string;
  summary_zh: string;
  summary_en: string;
  next_step: string;
  linked_concepts: string[];
}

interface LearnerPreferences {
  track_id: DeepTutorTrackId;
  locale: 'zh-CN' | 'en-US';
  explanation_style: ExplanationStyle;
  target_depth: TargetDepth;
}

interface LearnerMemory {
  user_id: string;
  concepts: Record<string, ConceptMastery>;
  misconceptions: MisconceptionRecord[];
  journal: LearningJournalEntry[];
  preferences: LearnerPreferences;
  updated_at: string;
}

interface ConceptGraphNode {
  id: string;
  name_zh: string;
  name_en: string;
  pillar_type: PillarType;
  prerequisites: string[];
  linked_lab_id?: string;
  recommended_assets: string[];
  viz_template: string;
  p_mastery: number;
  mastery_band: MasteryBand;
  attempts: number;
  unlocked: boolean;
}

interface ConceptGraphOverlay {
  user_id: string;
  total_concepts: number;
  pillar_counts: Record<PillarType, number>;
  nodes: ConceptGraphNode[];
  edges: Array<{ from: string; to: string }>;
  summary: {
    mastered: number;
    proficient: number;
    developing: number;
    novice: number;
    avg_mastery: number;
  };
}

interface GroundedCitation {
  id: string;
  source_type: 'corpus' | 'catalog_asset';
  pillar: string;
  title: string;
  title_en?: string;
  license: string;
  usage_scope: string;
  license_tier: 'green_permissive' | 'red_external_link_only';
  commercial_reusable: boolean;
  url: string;
  snippet: string;
  score: number;
}

interface PrerequisiteGap {
  concept_id: string;
  name_zh: string;
  name_en: string;
  pillar_type: PillarType;
  current_mastery: number;
  mastery_band: MasteryBand;
  depth_from_target: number;
  blocks_concepts: string[];
  linked_lab_id?: string;
  recommended_assets: string[];
}

interface AnalysisReport {
  analysis_id: string;
  user_id: string;
  locale: 'zh-CN' | 'en-US';
  track_id: DeepTutorTrackId;
  query: string;
  intent: DeepTutorMode;
  intent_confidence: number;
  ghostwrite_blocked: boolean;
  ghostwrite_reason?: string;
  detected_concepts: Array<{
    concept_id: string;
    name_zh: string;
    name_en: string;
    pillar_type: PillarType;
    match_score: number;
    current_mastery: number;
    mastery_band: MasteryBand;
  }>;
  prerequisite_gaps: PrerequisiteGap[];
  mastery_snapshot: {
    tracked_concepts: number;
    avg_mastery: number;
    target_avg_mastery: number;
    active_misconceptions: number;
    recommended_band: MasteryBand;
  };
  retrieved_citations: GroundedCitation[];
  pedagogical_strategy: string;
  recommended_difficulty: TargetDepth;
  reasoning_trace: string[];
  latency_ms: number;
}

interface DeepSolveStages {
  prerequisite_bridge: string;
  first_principles_derivation: string;
  worked_example_or_counterexample: string;
  next_micro_check: string;
}

interface ConceptProbePayload {
  target_gap_id: string;
  target_gap_name: string;
  diagnostic_questions: string[];
  suggested_lab_id?: string;
  suggested_lab_task: string;
  mastery_checkpoint: string;
}

interface AdaptiveQuizPayload {
  quiz_id: string;
  calibrated_band: MasteryBand;
  questions: Array<{
    question_id: string;
    concept_id: string;
    difficulty: TargetDepth;
    prompt: string;
    options: string[];
    target_misconception: string;
  }>;
}

interface DeepResearchPayload {
  green_sources: GroundedCitation[];
  red_external_sources: GroundedCitation[];
  comparison_table: {
    headers: string[];
    rows: string[][];
  };
  open_unknowns: string[];
  verification_checklist: string[];
}

interface InteractiveVizPayload {
  template_id: string;
  concept_id: string;
  title: string;
  html: string;
  csp_validated: boolean;
  violations: string[];
  controls_summary: string[];
}

interface CodeDebugPayload {
  repro_template: string[];
  hypothesis_tree: Array<{
    rank: number;
    hypothesis: string;
    symptom_signal: string;
    how_to_falsify: string;
  }>;
  minimal_failing_test: string;
  diagnostic_steps: string[];
}

interface SolveLoopResult {
  mode: DeepTutorMode;
  locale: 'zh-CN' | 'en-US';
  generation_source: 'live_llm' | 'deterministic_offline';
  ghostwrite_redirected: boolean;
  response_markdown: string;
  deep_solve?: DeepSolveStages;
  concept_probe?: ConceptProbePayload;
  adaptive_quiz?: AdaptiveQuizPayload;
  deep_research?: DeepResearchPayload;
  interactive_viz?: InteractiveVizPayload;
  code_debug?: CodeDebugPayload;
  citations: GroundedCitation[];
  latency_ms: number;
}

interface DeepTutorTurnResponse {
  ok: true;
  analysis: AnalysisReport;
  solve: SolveLoopResult;
  profile_summary: {
    user_id: string;
    tracked_concepts: number;
    avg_mastery: number;
    journal_count: number;
    preferences: LearnerPreferences;
  };
}

interface MasteryDelta {
  concept_id: string;
  before: number;
  after: number;
  delta: number;
  band_before: MasteryBand;
  band_after: MasteryBand;
  is_correct: boolean;
}

interface QuizFeedbackItem {
  question_id: string;
  concept_id: string;
  selected_index: number;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
  fault_type_recorded?: string;
  misconception_resolved?: boolean;
}

interface QuizGradeResponse {
  ok: true;
  quiz_id: string;
  user_id: string;
  score: number;
  total: number;
  mastery_deltas: MasteryDelta[];
  updated_profile: LearnerMemory;
  feedback: QuizFeedbackItem[];
  journal_entry: LearningJournalEntry;
}

// ==================== Constants & Helpers ====================

const PILLAR_ORDER: PillarType[] = [
  'knowledge_frontier',
  'core_required',
  'elective',
  'cross_disciplinary',
  'case_seminar',
  'structured_debate',
];

const PILLAR_LABELS: Record<PillarType, { zh: string; en: string }> = {
  knowledge_frontier: { zh: '前沿知识阶梯 (K1-K6)', en: 'Knowledge Frontier (K1-K6)' },
  core_required: { zh: '必修实证核心', en: 'Core Required' },
  elective: { zh: '专修工坊 (E1-E6)', en: 'Electives (E1-E6)' },
  cross_disciplinary: { zh: 'ArkheSim 复杂系统', en: 'Cross-Disciplinary / Sim' },
  case_seminar: { zh: '案例与论文研讨', en: 'Case & Paper Seminars' },
  structured_debate: { zh: '结构化辩论与逻辑', en: 'Structured Debate' },
};

const MODE_TABS: Array<{ id: QueryModeTab; zh: string; en: string }> = [
  { id: 'auto', zh: '智能路由', en: 'Auto' },
  { id: 'deep_solve', zh: '深度拆解', en: 'Deep Solve' },
  { id: 'concept_probe', zh: '盲区探针', en: 'Concept Probe' },
  { id: 'adaptive_quiz', zh: '自适应测验', en: 'Adaptive Quiz' },
  { id: 'deep_research', zh: '双源深研', en: 'Deep Research' },
  { id: 'interactive_viz', zh: '交互微沙盒', en: 'Interactive Viz' },
  { id: 'code_debug', zh: '排错诊断', en: 'Code Debug' },
];

const STYLE_OPTIONS: Array<{ id: ExplanationStyle; zh: string; en: string }> = [
  { id: 'first_principles', zh: '第一性原理', en: 'First Principles' },
  { id: 'analogy_first', zh: '类比先行', en: 'Analogy First' },
  { id: 'code_first', zh: '代码先行', en: 'Code First' },
  { id: 'case_first', zh: '案例先行', en: 'Case First' },
];

const QUICK_PROMPTS: Array<{
  mode: QueryModeTab;
  zh: string;
  en: string;
}> = [
  {
    mode: 'deep_solve',
    zh: '从第一性原理拆解自注意力为什么要除以 sqrt(d_k)',
    en: 'Derive from first principles why self-attention divides by sqrt(d_k)',
  },
  {
    mode: 'adaptive_quiz',
    zh: '给我出一套关于 RLVR / GRPO 与 KV Cache 的自适应诊断题',
    en: 'Generate an adaptive diagnostic quiz on RLVR / GRPO and KV Cache',
  },
  {
    mode: 'interactive_viz',
    zh: '打开 AI SaaS 单客毛利与大小模型路由的交互微可视化沙盒',
    en: 'Launch an interactive visualizer for AI SaaS unit margin and tiered routing',
  },
  {
    mode: 'deep_research',
    zh: '对比 Chinchilla 缩放律、MoE 与小模型过训练的可商用参考资料',
    en: 'Compare Chinchilla scaling laws, MoE, and overtraining with grounded citations',
  },
  {
    mode: 'code_debug',
    zh: '我的手搓 autograd 在 x * x 分支节点上梯度算错了，怎么最小复现排错？',
    en: 'My custom autograd gives wrong gradients on fan-out node x * x. How do I debug it?',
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
    // ignore parse failure
  }
  return lang === 'en'
    ? `DeepTutor API error (HTTP ${res.status})`
    : `DeepTutor 辅导引擎请求失败 (HTTP ${res.status})`;
}

function masteryStyle(band: MasteryBand): { bg: string; border: string; ink: string; bar: string } {
  if (band === 'mastered') {
    return {
      bg: '#edf7f2',
      border: '#a8d5bd',
      ink: '#146343',
      bar: '#1b7f56',
    };
  }
  if (band === 'proficient') {
    return {
      bg: '#eaf5f6',
      border: '#a7d4d9',
      ink: '#0b4951',
      bar: '#0f5c66',
    };
  }
  if (band === 'developing') {
    return {
      bg: '#fef6e7',
      border: '#efd097',
      ink: '#8c5308',
      bar: '#d98c16',
    };
  }
  return {
    bg: '#f3efe8',
    border: '#d6cec0',
    ink: '#52525b',
    bar: '#9c9488',
  };
}

function pct(val: number): string {
  return `${Math.round(Math.max(0, Math.min(1, val)) * 100)}%`;
}

function formatTime(iso: string, lang: 'zh' | 'en'): string {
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

// ==================== Component ====================

export const DeepTutorPanel: React.FC<DeepTutorPanelProps> = ({
  lang,
  trackId = 'track_b',
  activeLessonId,
  activeLabId,
  initialQuery,
  compact = false,
}) => {
  const isEn = lang === 'en';
  const t = useCallback((zh: string, en: string) => (isEn ? en : zh), [isEn]);

  // Core profile & 26-concept graph
  const [profile, setProfile] = useState<LearnerMemory | null>(null);
  const [conceptGraph, setConceptGraph] = useState<ConceptGraphOverlay | null>(null);
  const [loadingInit, setLoadingInit] = useState<boolean>(false);
  const [savingPref, setSavingPref] = useState<boolean>(false);
  const [prefSavedTick, setPrefSavedTick] = useState<boolean>(false);

  // Explorer & Journal drawers
  const [graphExpanded, setGraphExpanded] = useState<boolean>(!compact);
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [journalOpen, setJournalOpen] = useState<boolean>(false);
  const [traceExpanded, setTraceExpanded] = useState<boolean>(false);
  const [showRawMarkdown, setShowRawMarkdown] = useState<boolean>(false);

  // Query bar & turn result
  const [modeTab, setModeTab] = useState<QueryModeTab>('auto');
  const [query, setQuery] = useState<string>(initialQuery || '');
  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      setQuery(initialQuery.trim());
    }
  }, [initialQuery]);
  const [recordJournalOnTurn, setRecordJournalOnTurn] = useState<boolean>(false);
  const [runningTurn, setRunningTurn] = useState<boolean>(false);
  const [turnResult, setTurnResult] = useState<DeepTutorTurnResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Adaptive quiz grading state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [gradingQuiz, setGradingQuiz] = useState<boolean>(false);
  const [quizResult, setQuizResult] = useState<QuizGradeResponse | null>(null);

  // Interactive viz & research checklist state
  const [vizResetKey, setVizResetKey] = useState<number>(0);
  const [checkedChecklist, setCheckedChecklist] = useState<Record<number, boolean>>({});
  const [copiedTest, setCopiedTest] = useState<boolean>(false);

  // Custom journal form state
  const [journalPillar, setJournalPillar] = useState<PillarType>('knowledge_frontier');
  const [journalTopic, setJournalTopic] = useState<string>('');
  const [journalSummary, setJournalSummary] = useState<string>('');
  const [journalNextStep, setJournalNextStep] = useState<string>('');
  const [savingJournal, setSavingJournal] = useState<boolean>(false);

  const loadMemoryAndGraph = useCallback(async () => {
    setLoadingInit(true);
    try {
      const [profRes, graphRes] = await Promise.all([
        fetch(`${TUTOR_API_URL}/api/tutor/deeptutor/profile`, {
          method: 'GET',
          headers: buildAuthHeaders(lang, false),
        }),
        fetch(`${TUTOR_API_URL}/api/tutor/deeptutor/concept-graph`, {
          method: 'GET',
          headers: buildAuthHeaders(lang, false),
        }),
      ]);
      if (profRes.ok) {
        const pData = (await profRes.json()) as { ok?: boolean; profile?: LearnerMemory };
        if (pData.profile) setProfile(pData.profile);
      }
      if (graphRes.ok) {
        const gData = (await graphRes.json()) as { ok?: boolean } & ConceptGraphOverlay;
        if (Array.isArray(gData.nodes)) setConceptGraph(gData);
      }
    } catch {
      // Allow UI to render cleanly even if backend is waking up
    } finally {
      setLoadingInit(false);
    }
  }, [lang]);

  useEffect(() => {
    void loadMemoryAndGraph();
  }, [loadMemoryAndGraph]);

  const handleUpdateStyle = async (style: ExplanationStyle) => {
    setErrorMsg(null);
    setSavingPref(true);
    setPrefSavedTick(false);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            preferences: { ...prev.preferences, explanation_style: style },
          }
        : prev,
    );
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/deeptutor/preferences`, {
        method: 'PATCH',
        headers: buildAuthHeaders(lang),
        body: JSON.stringify({
          explanation_style: style,
          track_id: trackId,
          locale: isEn ? 'en-US' : 'zh-CN',
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, lang));
      const data = (await res.json()) as { ok?: boolean; profile?: LearnerMemory };
      if (data.profile) setProfile(data.profile);
      setPrefSavedTick(true);
      setTimeout(() => setPrefSavedTick(false), 1800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingPref(false);
    }
  };

  const executeDualLoopTurn = useCallback(
    async (overrideQuery?: string, overrideMode?: QueryModeTab) => {
      const text = (overrideQuery ?? query).trim();
      const chosenMode = overrideMode ?? modeTab;
      if (!text || runningTurn) return;

      setErrorMsg(null);
      setRunningTurn(true);
      setQuizAnswers({});
      setQuizResult(null);
      setCheckedChecklist({});
      setShowRawMarkdown(false);

      try {
        const res = await fetch(`${TUTOR_API_URL}/api/tutor/deeptutor/turn`, {
          method: 'POST',
          headers: buildAuthHeaders(lang),
          body: JSON.stringify({
            query: text,
            locale: isEn ? 'en-US' : 'zh-CN',
            track_id: trackId,
            ...(chosenMode !== 'auto' ? { mode_hint: chosenMode } : {}),
            ...(activeLessonId ? { active_lesson_id: activeLessonId } : {}),
            ...(activeLabId ? { active_lab_id: activeLabId } : {}),
            record_journal: recordJournalOnTurn,
          }),
        });
        if (!res.ok) throw new Error(await readApiError(res, lang));
        const out = (await res.json()) as DeepTutorTurnResponse;
        setTurnResult(out);
        setVizResetKey((k) => k + 1);
        if (recordJournalOnTurn) {
          void loadMemoryAndGraph();
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setRunningTurn(false);
      }
    },
    [
      activeLabId,
      activeLessonId,
      isEn,
      lang,
      loadMemoryAndGraph,
      modeTab,
      query,
      recordJournalOnTurn,
      runningTurn,
      trackId,
    ],
  );

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    void executeDualLoopTurn();
  };

  const handleClickConceptTile = (node: ConceptGraphNode) => {
    setSelectedConceptId(node.id);
    const label = isEn ? node.name_en : node.name_zh;
    if (node.p_mastery < 0.65) {
      setModeTab('concept_probe');
      setQuery(
        t(
          `请帮我诊断并攻克前置概念「${label}」的盲区，给我苏格拉底探针与检验任务。`,
          `Diagnose my knowledge gap on "${label}" with Socratic probe questions and a lab check.`,
        ),
      );
    } else {
      setModeTab('adaptive_quiz');
      setQuery(
        t(
          `围绕「${label}」出一段自适应诊断测验，验证我是否真正掌握。`,
          `Generate an adaptive quiz targeting "${label}" to verify my mastery.`,
        ),
      );
    }
  };

  const handleGradeQuiz = async () => {
    const quiz = turnResult?.solve.adaptive_quiz;
    if (!quiz || gradingQuiz) return;
    const answers = quiz.questions.map((q) => ({
      question_id: q.question_id,
      selected_index: quizAnswers[q.question_id] ?? -1,
    }));
    if (answers.some((a) => a.selected_index < 0)) {
      setErrorMsg(
        t('请先完成全部题目选项，再提交计算 BKT 掌握度更新。', 'Please select an answer for every question before grading.'),
      );
      return;
    }

    setErrorMsg(null);
    setGradingQuiz(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/deeptutor/quiz-grade`, {
        method: 'POST',
        headers: buildAuthHeaders(lang),
        body: JSON.stringify({
          quiz_id: quiz.quiz_id,
          answers,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, lang));
      const graded = (await res.json()) as QuizGradeResponse;
      setQuizResult(graded);
      setProfile(graded.updated_profile);
      setConceptGraph((prev) => {
        if (!prev) return prev;
        const updatedNodes = prev.nodes.map((node) => {
          const updated = graded.updated_profile.concepts[node.id];
          if (!updated) return node;
          return {
            ...node,
            p_mastery: updated.p_mastery,
            mastery_band: updated.mastery_band,
            attempts: updated.attempts,
          };
        });
        let mastered = 0;
        let proficient = 0;
        let developing = 0;
        let novice = 0;
        let sum = 0;
        for (const n of updatedNodes) {
          sum += n.p_mastery;
          if (n.mastery_band === 'mastered') mastered += 1;
          else if (n.mastery_band === 'proficient') proficient += 1;
          else if (n.mastery_band === 'developing') developing += 1;
          else novice += 1;
        }
        return {
          ...prev,
          nodes: updatedNodes,
          summary: {
            mastered,
            proficient,
            developing,
            novice,
            avg_mastery: updatedNodes.length > 0 ? sum / updatedNodes.length : 0.25,
          },
        };
      });
      // Re-sync full 26-concept graph from server (updates unlocked edges too)
      void loadMemoryAndGraph();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGradingQuiz(false);
    }
  };

  const handleSaveCustomJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const topicTrim = journalTopic.trim();
    const sumTrim = journalSummary.trim();
    if (!topicTrim || !sumTrim || savingJournal) return;

    setErrorMsg(null);
    setSavingJournal(true);
    try {
      const linked = turnResult
        ? turnResult.analysis.detected_concepts.map((c) => c.concept_id)
        : selectedConceptId
          ? [selectedConceptId]
          : [];
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/deeptutor/journal`, {
        method: 'POST',
        headers: buildAuthHeaders(lang),
        body: JSON.stringify({
          pillar_type: journalPillar,
          topic: topicTrim,
          summary_zh: sumTrim,
          summary_en: sumTrim,
          next_step: journalNextStep.trim() || t('下一次复盘检验', 'Verify in next review'),
          linked_concepts: linked,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, lang));
      const out = (await res.json()) as { ok: true; entry: LearningJournalEntry };
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              journal: [...prev.journal, out.entry],
            }
          : prev,
      );
      setJournalTopic('');
      setJournalSummary('');
      setJournalNextStep('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingJournal(false);
    }
  };

  const nodesByPillar = useMemo(() => {
    const grouped: Record<PillarType, ConceptGraphNode[]> = {
      knowledge_frontier: [],
      core_required: [],
      elective: [],
      cross_disciplinary: [],
      case_seminar: [],
      structured_debate: [],
    };
    if (conceptGraph) {
      for (const node of conceptGraph.nodes) {
        if (grouped[node.pillar_type]) {
          grouped[node.pillar_type].push(node);
        }
      }
    }
    return grouped;
  }, [conceptGraph]);

  const selectedConceptNode = useMemo(
    () => conceptGraph?.nodes.find((n) => n.id === selectedConceptId) ?? null,
    [conceptGraph, selectedConceptId],
  );

  const activeMisconceptionsCount = useMemo(
    () => (profile ? profile.misconceptions.filter((m) => !m.resolved).length : 0),
    [profile],
  );

  const currentStyle: ExplanationStyle =
    profile?.preferences.explanation_style || 'first_principles';

  const summaryStats = conceptGraph?.summary || {
    mastered: 0,
    proficient: 0,
    developing: 0,
    novice: 26,
    avg_mastery: 0.25,
  };

  const journalEntries = useMemo(
    () => (profile?.journal ? [...profile.journal].reverse() : []),
    [profile],
  );

  const analysis = turnResult?.analysis ?? null;
  const solve = turnResult?.solve ?? null;

  return (
    <div className={`dtp-root ${compact ? 'compact' : ''}`}>
      <style>{`
        .dtp-root {
          display: flex;
          flex-direction: column;
          gap: 16px;
          color: var(--ink, #18181b);
        }
        .dtp-root.compact {
          gap: 12px;
        }
        .dtp-card {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: var(--r-card, 14px);
          padding: 16px 18px;
          box-shadow: var(--shadow);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .dtp-root.compact .dtp-card {
          padding: 13px 14px;
          gap: 10px;
        }
        .dtp-mastery-top {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .dtp-badge-ai {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 999px;
          background: var(--ai-core-wash, #eaf5f6);
          border: 1px solid var(--ai-core-edge, #a7d4d9);
          color: var(--ai-core-ink, #0b4951);
          font-size: 12px;
          font-weight: 700;
        }
        .dtp-stats-grid {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 820px) {
          .dtp-stats-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        @media (max-width: 520px) {
          .dtp-stats-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .dtp-stat-box {
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .dtp-stat-val {
          font-size: 20px;
          font-weight: 800;
          line-height: 1.2;
        }
        .dtp-progress-track {
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: var(--paper-3, #ebe5db);
          overflow: hidden;
          position: relative;
        }
        .dtp-progress-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 420ms cubic-bezier(0.2, 0.8, 0.2, 1);
        }
        .dtp-threshold-tick {
          position: absolute;
          top: 0;
          bottom: 0;
          left: 65%;
          width: 2px;
          background: var(--ink, #18181b);
          opacity: 0.45;
        }
        .dtp-pill-row {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          align-items: center;
        }
        .dtp-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 11px;
          border-radius: 999px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .dtp-pill:hover {
          border-color: var(--rule-2, #cdc5b7);
          color: var(--ink, #18181b);
        }
        .dtp-pill.active {
          background: var(--ink, #18181b);
          border-color: var(--ink, #18181b);
          color: #ffffff;
        }
        .dtp-pill.accent-active {
          background: var(--signal, #c84b15);
          border-color: var(--signal, #c84b15);
          color: #ffffff;
        }
        .dtp-heatmap-pillars {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding-top: 8px;
          border-top: 1px solid var(--rule, #e6e0d5);
        }
        .dtp-tile-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
          gap: 8px;
          margin-top: 6px;
        }
        .dtp-concept-tile {
          text-align: left;
          padding: 9px 11px;
          border-radius: 10px;
          border: 1px solid transparent;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 5px;
          transition: transform 120ms ease, box-shadow 140ms ease;
        }
        .dtp-concept-tile:hover {
          transform: translateY(-1px);
          box-shadow: 0 3px 10px rgba(24, 24, 27, 0.08);
        }
        .dtp-concept-tile.selected {
          outline: 2px solid var(--signal, #c84b15);
          outline-offset: 1px;
        }
        .dtp-input, .dtp-textarea, .dtp-select {
          width: 100%;
          padding: 10px 12px;
          border-radius: var(--r-btn, 10px);
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          color: var(--ink, #18181b);
          font-size: 14px;
        }
        .dtp-input:focus, .dtp-textarea:focus, .dtp-select:focus {
          outline: none;
          background: var(--surface, #ffffff);
          border-color: var(--signal, #c84b15);
          box-shadow: var(--focus-ring);
        }
        .dtp-dual-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
        }
        .dtp-loop-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          padding-bottom: 10px;
          border-bottom: 1px solid var(--rule, #e6e0d5);
        }
        .dtp-ghostwrite-box {
          padding: 12px 14px;
          border-radius: 10px;
          border: 2px dashed var(--caution, #d98c16);
          background: var(--caution-wash, #fef6e7);
          color: var(--caution-ink, #8c5308);
          font-size: 13px;
          font-weight: 600;
        }
        .dtp-gap-chain {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .dtp-gap-row {
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          flex-direction: column;
          gap: 6px;
          cursor: pointer;
          transition: border-color 140ms ease;
        }
        .dtp-gap-row:hover {
          border-color: var(--signal, #c84b15);
        }
        .dtp-cite-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
          gap: 10px;
        }
        .dtp-cite-card {
          padding: 11px 12px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .dtp-cite-card.red {
          border-style: dashed;
          border-color: var(--caution, #d98c16);
          background: var(--caution-wash, #fef6e7);
        }
        .dtp-stage-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 760px) {
          .dtp-stage-grid {
            grid-template-columns: 1fr;
          }
        }
        .dtp-stage-box {
          padding: 14px;
          border-radius: 12px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .dtp-stage-num {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 22px;
          height: 22px;
          border-radius: 999px;
          background: var(--signal, #c84b15);
          color: #ffffff;
          font-size: 12px;
          font-weight: 800;
          flex: none;
        }
        .dtp-code-block {
          margin: 0;
          padding: 12px 14px;
          border-radius: 10px;
          background: #1e2230;
          color: #ece9e1;
          font-family: var(--font-mono, monospace);
          font-size: 13px;
          line-height: 1.55;
          overflow-x: auto;
          white-space: pre;
        }
        .dtp-table-wrap {
          overflow-x: auto;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
        }
        .dtp-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }
        .dtp-table th {
          text-align: left;
          padding: 9px 11px;
          background: var(--paper-2, #f3efe8);
          border-bottom: 1px solid var(--rule, #e6e0d5);
          font-weight: 700;
        }
        .dtp-table td {
          padding: 9px 11px;
          border-bottom: 1px solid var(--rule, #e6e0d5);
          vertical-align: top;
        }
        .dtp-viz-frame {
          width: 100%;
          height: 460px;
          border: 1px solid var(--rule-2, #cdc5b7);
          border-radius: 12px;
          background: #ffffff;
          display: block;
        }
        .dtp-delta-card {
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .dtp-trace-list {
          padding: 10px 12px;
          border-radius: 10px;
          background: var(--paper-2, #f3efe8);
          font-family: var(--font-mono, monospace);
          font-size: 12px;
          display: flex;
          flex-direction: column;
          gap: 5px;
          color: var(--ink-2, #52525b);
        }
      `}</style>

      {/* ==================== Top Lifelong Mastery Bar & Concept Graph Explorer ==================== */}
      <section className="dtp-card" aria-label={t('终身掌握度与概念图谱', 'Lifelong Mastery & Concept Graph')}>
        <div className="dtp-mastery-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="dtp-badge-ai">
              <IconCpu size={13} />
              <span>DeepTutor Dual-Loop</span>
            </span>
            <h2 className="h3">{t('终身掌握度与双环个人辅导台', 'Lifelong Mastery & Dual-Loop Workspace')}</h2>
            {activeMisconceptionsCount > 0 && (
              <span className="chip chip-caution">
                {t(`待消除误区: ${activeMisconceptionsCount}`, `Active Misconceptions: ${activeMisconceptionsCount}`)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`dtp-pill ${graphExpanded ? 'active' : ''}`}
              onClick={() => setGraphExpanded((v) => !v)}
            >
              <IconGrid size={13} />
              <span>
                {t(
                  `26 概念图谱 (${conceptGraph?.total_concepts ?? 26})`,
                  `26-Concept Graph (${conceptGraph?.total_concepts ?? 26})`,
                )}
              </span>
            </button>
            <button
              type="button"
              className={`dtp-pill ${journalOpen ? 'accent-active' : ''}`}
              onClick={() => setJournalOpen((v) => !v)}
            >
              <IconBook size={13} />
              <span>
                {t(
                  `学习日志 (${journalEntries.length})`,
                  `Journal (${journalEntries.length})`,
                )}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void loadMemoryAndGraph()}
              disabled={loadingInit}
              title={t('刷新掌握度档案', 'Refresh mastery profile')}
            >
              <IconRefresh size={14} />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="dtp-stats-grid">
          <div className="dtp-stat-box">
            <span className="xs muted">{t('综合掌握度 (BKT)', 'Overall Mastery (BKT)')}</span>
            <span className="dtp-stat-val num" style={{ color: 'var(--ai-core, #0f5c66)' }}>
              {pct(summaryStats.avg_mastery)}
            </span>
            <div className="dtp-progress-track">
              <div
                className="dtp-progress-fill"
                style={{
                  width: pct(summaryStats.avg_mastery),
                  background: 'var(--ai-core, #0f5c66)',
                }}
              />
              <div className="dtp-threshold-tick" title="65% Proficient Threshold" />
            </div>
          </div>
          <div className="dtp-stat-box">
            <span className="xs muted">{t('已精通 (>=85%)', 'Mastered')}</span>
            <span className="dtp-stat-val num" style={{ color: 'var(--evidence, #1b7f56)' }}>
              {summaryStats.mastered}
            </span>
          </div>
          <div className="dtp-stat-box">
            <span className="xs muted">{t('已稳固 (65-84%)', 'Proficient')}</span>
            <span className="dtp-stat-val num" style={{ color: 'var(--ai-core, #0f5c66)' }}>
              {summaryStats.proficient}
            </span>
          </div>
          <div className="dtp-stat-box">
            <span className="xs muted">{t('进阶中 (35-64%)', 'Developing')}</span>
            <span className="dtp-stat-val num" style={{ color: 'var(--caution-ink, #8c5308)' }}>
              {summaryStats.developing}
            </span>
          </div>
          <div className="dtp-stat-box">
            <span className="xs muted">{t('待启蒙 (<35%)', 'Novice')}</span>
            <span className="dtp-stat-val num" style={{ color: 'var(--ink-2, #52525b)' }}>
              {summaryStats.novice}
            </span>
          </div>
        </div>

        {/* Style Preference Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="dtp-pill-row">
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {t('讲解风格偏好:', 'Explanation Style:')}
            </span>
            {STYLE_OPTIONS.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`dtp-pill ${currentStyle === st.id ? 'active' : ''}`}
                disabled={savingPref}
                onClick={() => void handleUpdateStyle(st.id)}
              >
                <span>{isEn ? st.en : st.zh}</span>
              </button>
            ))}
            {prefSavedTick && (
              <span className="chip chip-evidence">
                <IconCheck size={11} />
                <span>{t('已持久化保存', 'Saved')}</span>
              </span>
            )}
          </div>
        </div>

        {/* Expandable 26-Concept Prerequisite Mastery Heatmap */}
        {graphExpanded && conceptGraph && (
          <div className="dtp-heatmap-pillars">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span className="small muted">
                {t(
                  '点击任意低掌握度概念块，立即预填定向盲区探针或自适应诊断测验：',
                  'Click any concept tile to prefill a targeted concept probe (if <65%) or adaptive quiz:',
                )}
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="chip" style={{ background: '#f3efe8' }}>{t('待启蒙', 'Novice')}</span>
                <span className="chip chip-caution">{t('进阶中', 'Developing')}</span>
                <span className="chip" style={{ background: '#eaf5f6', borderColor: '#a7d4d9', color: '#0b4951' }}>{t('稳固', 'Proficient')}</span>
                <span className="chip chip-evidence">{t('精通', 'Mastered')}</span>
              </div>
            </div>

            {PILLAR_ORDER.map((pillar) => {
              const list = nodesByPillar[pillar];
              if (!list.length) return null;
              return (
                <div key={pillar}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="xs" style={{ fontWeight: 700, color: 'var(--ink-2, #52525b)' }}>
                      {isEn ? PILLAR_LABELS[pillar].en : PILLAR_LABELS[pillar].zh}
                    </span>
                    <span className="xs weak num">({list.length})</span>
                  </div>
                  <div className="dtp-tile-grid">
                    {list.map((node) => {
                      const st = masteryStyle(node.mastery_band);
                      const isSelected = selectedConceptId === node.id;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          className={`dtp-concept-tile ${isSelected ? 'selected' : ''}`}
                          style={{
                            background: st.bg,
                            borderColor: st.border,
                            color: st.ink,
                          }}
                          onClick={() => handleClickConceptTile(node)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong className="xs" style={{ color: st.ink }}>
                              {isEn ? node.name_en : node.name_zh}
                            </strong>
                            <span className="xs num" style={{ fontWeight: 800 }}>
                              {pct(node.p_mastery)}
                            </span>
                          </div>
                          <div className="dtp-progress-track" style={{ height: 5 }}>
                            <div
                              className="dtp-progress-fill"
                              style={{ width: pct(node.p_mastery), background: st.bar }}
                            />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, opacity: 0.82 }}>
                            <span>
                              {node.prerequisites.length > 0
                                ? t(`前置: ${node.prerequisites.length}`, `Prereqs: ${node.prerequisites.length}`)
                                : t('基础起点', 'Root node')}
                            </span>
                            {!node.unlocked && <IconLock size={11} />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {selectedConceptNode && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--signal-edge, #f3c8b2)',
                  background: 'var(--signal-20, #fff4ed)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div className="small">
                  <strong>
                    {isEn ? selectedConceptNode.name_en : selectedConceptNode.name_zh}
                  </strong>{' '}
                  <span className="num">({pct(selectedConceptNode.p_mastery)})</span>
                  {selectedConceptNode.prerequisites.length > 0 && (
                    <span className="xs muted" style={{ marginLeft: 8 }}>
                      {t('依赖前置：', 'Prerequisites: ')}
                      {selectedConceptNode.prerequisites.join(', ')}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      const label = isEn ? selectedConceptNode.name_en : selectedConceptNode.name_zh;
                      setModeTab('concept_probe');
                      void executeDualLoopTurn(
                        t(`请诊断我在「${label}」的前置薄弱点`, `Probe my prerequisite gaps on ${label}`),
                        'concept_probe',
                      );
                    }}
                  >
                    {t('立即盲区探针', 'Run Probe')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      const label = isEn ? selectedConceptNode.name_en : selectedConceptNode.name_zh;
                      setModeTab('adaptive_quiz');
                      void executeDualLoopTurn(
                        t(`针对「${label}」生成 BKT 自适应测验`, `Generate adaptive quiz for ${label}`),
                        'adaptive_quiz',
                      );
                    }}
                  >
                    {t('测一测 (BKT)', 'Quiz (BKT)')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      const label = isEn ? selectedConceptNode.name_en : selectedConceptNode.name_zh;
                      setModeTab('interactive_viz');
                      void executeDualLoopTurn(
                        t(`为「${label}」启动交互微可视化器`, `Open interactive visualizer for ${label}`),
                        'interactive_viz',
                      );
                    }}
                  >
                    {t('打开微可视化', 'Open Viz')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ==================== Lifelong Learning Journal Drawer ==================== */}
      {journalOpen && (
        <section className="dtp-card" aria-label={t('终身学习日志', 'Lifelong Learning Journal')}>
          <div className="dtp-loop-header">
            <h3 className="h3" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <IconBook size={16} />
              <span>{t('终身学习复盘日志', 'Lifelong Learning Journal')}</span>
            </h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setJournalOpen(false)}>
              {t('收起', 'Close')}
            </button>
          </div>

          <form
            onSubmit={(e) => void handleSaveCustomJournal(e)}
            style={{
              padding: 12,
              borderRadius: 10,
              border: '1px solid var(--rule, #e6e0d5)',
              background: 'var(--paper, #faf8f5)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <select
                className="dtp-select"
                style={{ width: 'auto', minWidth: 180 }}
                value={journalPillar}
                onChange={(e) => setJournalPillar(e.target.value as PillarType)}
              >
                {PILLAR_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {isEn ? PILLAR_LABELS[p].en : PILLAR_LABELS[p].zh}
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="dtp-input"
                style={{ flex: '1 1 220px' }}
                value={journalTopic}
                onChange={(e) => setJournalTopic(e.target.value)}
                placeholder={t('记录主题（例如：手搓 Autograd 梯度累加踩坑）', 'Reflection topic (e.g. Autograd fan-out bug)')}
              />
            </div>
            <textarea
              rows={2}
              className="dtp-textarea"
              value={journalSummary}
              onChange={(e) => setJournalSummary(e.target.value)}
              placeholder={t('写下今天真正搞懂的底层原理、关键数据或修正的误区...', 'Log the principle you verified, key metric, or resolved misconception...')}
            />
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="dtp-input"
                style={{ flex: '1 1 220px' }}
                value={journalNextStep}
                onChange={(e) => setJournalNextStep(e.target.value)}
                placeholder={t('下一步行动（可选）', 'Next concrete step (optional)')}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!journalTopic.trim() || !journalSummary.trim() || savingJournal}
              >
                <IconCheck size={14} />
                <span>{savingJournal ? t('保存中...', 'Saving...') : t('写入日志', 'Log Reflection')}</span>
              </button>
            </div>
          </form>

          {journalEntries.length === 0 ? (
            <p className="small muted">
              {t('暂无学习日志记录。完成自适应测验或在上方手动记录反思即可沉淀终身学习轨迹。', 'No journal entries yet. Grade an adaptive quiz or log a reflection above.')}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
              {journalEntries.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--rule, #e6e0d5)',
                    background: 'var(--paper, #faf8f5)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className="chip">{entry.pillar_type}</span>
                      <strong className="small">{entry.topic}</strong>
                    </div>
                    <span className="xs weak num">{formatTime(entry.timestamp, lang)}</span>
                  </div>
                  <p className="small muted" style={{ marginTop: 4 }}>
                    {isEn ? entry.summary_en : entry.summary_zh}
                  </p>
                  {entry.next_step && (
                    <p className="xs" style={{ marginTop: 4, color: 'var(--ai-core-ink, #0b4951)' }}>
                      <strong>{t('下一步：', 'Next step: ')}</strong>
                      {entry.next_step}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== Dual-Loop Query Bar ==================== */}
      <section className="dtp-card" aria-label={t('双环辅导提问区', 'Dual-Loop Query Bar')}>
        <div className="dtp-pill-row" role="tablist">
          {MODE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={modeTab === tab.id}
              className={`dtp-pill ${modeTab === tab.id ? 'accent-active' : ''}`}
              onClick={() => setModeTab(tab.id)}
            >
              <span>{isEn ? tab.en : tab.zh}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmitForm} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <textarea
            rows={compact ? 2 : 3}
            className="dtp-textarea"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              '输入你想拆解的 AI 底层原理、商业决策、报错代码，或请求自适应测验 / 交互微可视化...',
              'Ask a first-principles AI or venture question, paste a code bug, or request an adaptive quiz / micro-visualizer...',
            )}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ink-2, #52525b)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={recordJournalOnTurn}
                onChange={(e) => setRecordJournalOnTurn(e.target.checked)}
              />
              <span>{t('同时写入学习日志', 'Also log to learning journal')}</span>
            </label>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!query.trim() || runningTurn}
            >
              <IconSend size={14} />
              <span>
                {runningTurn
                  ? t('双环引擎分析中...', 'Running Dual-Loop...')
                  : t('运行双环辅导', 'Run Dual-Loop')}
              </span>
            </button>
          </div>
        </form>

        {/* Starter Prompt Chips */}
        {!turnResult && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {QUICK_PROMPTS.map((qp, idx) => (
              <button
                key={idx}
                type="button"
                className="dtp-pill"
                onClick={() => {
                  const text = isEn ? qp.en : qp.zh;
                  setModeTab(qp.mode);
                  setQuery(text);
                }}
              >
                <IconSpark size={12} />
                <span>{isEn ? qp.en : qp.zh}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            border: '1px solid var(--caution-edge, #efd097)',
            background: 'var(--caution-wash, #fef6e7)',
            color: 'var(--caution-ink, #8c5308)',
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* ==================== Loop 1 & Loop 2 Output Panels ==================== */}
      {analysis && solve && (
        <div className="dtp-dual-grid">
          {/* ---------- LOOP 1: Transparent Analysis Loop Panel ---------- */}
          <section className="dtp-card" aria-label={t('循环一：透明诊断分析环', 'Loop 1: Transparent Analysis Loop')}>
            <div className="dtp-loop-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="dtp-badge-ai">Loop 1</span>
                <h3 className="h3">{t('透明分析诊断环', 'Transparent Analysis Loop')}</h3>
                <span className="chip chip-evidence">
                  {analysis.intent} ({Math.round(analysis.intent_confidence * 100)}%)
                </span>
                <span className="chip">{analysis.recommended_difficulty}</span>
              </div>
              <span className="xs weak num">
                {analysis.pedagogical_strategy} | {analysis.latency_ms}ms
              </span>
            </div>

            {/* Ghostwrite Guard Notice */}
            {analysis.ghostwrite_blocked && (
              <div className="dtp-ghostwrite-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IconShieldCheck size={15} />
                  <span>{t('反代写护栏已触发 (Ghostwrite Guard)', 'Ghostwrite Guard Triggered')}</span>
                </div>
                <p className="small" style={{ marginTop: 4, fontWeight: 500 }}>
                  {analysis.ghostwrite_reason}
                </p>
              </div>
            )}

            {/* Detected Target Concepts */}
            {analysis.detected_concepts.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                <span className="xs muted" style={{ fontWeight: 700 }}>
                  {t('命中目标概念:', 'Detected Concepts:')}
                </span>
                {analysis.detected_concepts.map((dc) => {
                  const st = masteryStyle(dc.mastery_band);
                  return (
                    <span
                      key={dc.concept_id}
                      className="chip num"
                      style={{
                        background: st.bg,
                        borderColor: st.border,
                        color: st.ink,
                      }}
                    >
                      {isEn ? dc.name_en : dc.name_zh} ({pct(dc.current_mastery)})
                    </span>
                  );
                })}
              </div>
            )}

            {/* Topological Prerequisite Gaps (Deepest Foundation -> Target Concept) */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong className="small">
                  {t(
                    `前置知识拓扑缺口 (${analysis.prerequisite_gaps.length}) · 由最深地基到目标概念`,
                    `Topological Prerequisite Gaps (${analysis.prerequisite_gaps.length}) · Deepest Foundation -> Target`,
                  )}
                </strong>
                <span className="xs muted">{t('稳固阈值: 65%', 'Readiness bar: 65%')}</span>
              </div>
              {analysis.prerequisite_gaps.length === 0 ? (
                <div className="chip chip-evidence">
                  <IconCheck size={12} />
                  <span>
                    {t(
                      '全部前置概念均已达标 (>= 65%)，可直接冲刺当前概念！',
                      'All prerequisites meet the 65% readiness threshold.',
                    )}
                  </span>
                </div>
              ) : (
                <div className="dtp-gap-chain">
                  {analysis.prerequisite_gaps.map((gap, idx) => {
                    const st = masteryStyle(gap.mastery_band);
                    return (
                      <div
                        key={gap.concept_id}
                        className="dtp-gap-row"
                        onClick={() => {
                          const label = isEn ? gap.name_en : gap.name_zh;
                          setModeTab('concept_probe');
                          setQuery(
                            t(
                              `先补齐前置地基「${label}」，给我 3 个自检问题`,
                              `Bridge prerequisite "${label}" first with 3 diagnostic questions`,
                            ),
                          );
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="chip num">#{idx + 1}</span>
                            <strong className="small">{isEn ? gap.name_en : gap.name_zh}</strong>
                            <span className="xs muted">
                              {t(`深度 ${gap.depth_from_target}`, `Depth ${gap.depth_from_target}`)}
                            </span>
                            {gap.linked_lab_id && (
                              <span className="chip">{gap.linked_lab_id}</span>
                            )}
                          </div>
                          <span className="small num" style={{ fontWeight: 800, color: st.ink }}>
                            {pct(gap.current_mastery)}
                          </span>
                        </div>
                        <div className="dtp-progress-track">
                          <div
                            className="dtp-progress-fill"
                            style={{ width: pct(gap.current_mastery), background: st.bar }}
                          />
                          <div className="dtp-threshold-tick" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dual-Source Grounded Citations (GREEN Permissive vs RED External-Link-Only) */}
            {analysis.retrieved_citations.length > 0 && (
              <div>
                <strong className="small" style={{ display: 'block', marginBottom: 8 }}>
                  {t(
                    `双源合规溯源引用 (${analysis.retrieved_citations.length})`,
                    `Dual-Source Grounded Citations (${analysis.retrieved_citations.length})`,
                  )}
                </strong>
                <div className="dtp-cite-grid">
                  {analysis.retrieved_citations.map((cite) => {
                    const isGreen = cite.license_tier === 'green_permissive';
                    return (
                      <div key={cite.id} className={`dtp-cite-card ${isGreen ? '' : 'red'}`}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className={`chip ${isGreen ? 'chip-evidence' : 'chip-caution'}`}>
                            {isGreen
                              ? `GREEN (${cite.license})`
                              : 'RED External-Link-Only'}
                          </span>
                          <span className="xs weak num">
                            {cite.source_type === 'catalog_asset' ? '6-Pillar' : 'Corpus'}
                          </span>
                        </div>
                        <strong className="small">
                          {isEn && cite.title_en ? cite.title_en : cite.title}
                        </strong>
                        <p className="xs muted" style={{ lineHeight: 1.5 }}>
                          {cite.snippet.slice(0, 140)}
                          {cite.snippet.length > 140 ? '...' : ''}
                        </p>
                        {cite.url && (
                          <a
                            href={cite.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="xs"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              color: isGreen ? 'var(--ai-core-ink, #0b4951)' : 'var(--caution-ink, #8c5308)',
                              fontWeight: 600,
                              textDecoration: 'underline',
                              marginTop: 'auto',
                            }}
                          >
                            <IconExternal size={11} />
                            <span>{t('查看原始来源', 'Open Source Link')}</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Expandable Reasoning Trace */}
            <div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setTraceExpanded((v) => !v)}
              >
                <IconChevronDown size={14} />
                <span>
                  {traceExpanded
                    ? t('收起推理诊断轨迹', 'Hide Reasoning Trace')
                    : t(
                        `展开 Loop 1 推理轨迹 (${analysis.reasoning_trace.length} 步)`,
                        `Show Reasoning Trace (${analysis.reasoning_trace.length} steps)`,
                      )}
                </span>
              </button>
              {traceExpanded && (
                <div className="dtp-trace-list" style={{ marginTop: 8 }}>
                  {analysis.reasoning_trace.map((line, idx) => (
                    <div key={idx}>
                      [{idx + 1}] {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* ---------- LOOP 2: Specialized Solve & Interactive Execution Panel ---------- */}
          <section className="dtp-card" aria-label={t('循环二：专项求解与交互执行环', 'Loop 2: Specialized Solve & Execution Loop')}>
            <div className="dtp-loop-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className="chip"
                  style={{
                    background: 'var(--signal-20, #fff4ed)',
                    borderColor: 'var(--signal-edge, #f3c8b2)',
                    color: 'var(--signal-ink, #a63c0e)',
                    fontWeight: 700,
                  }}
                >
                  Loop 2
                </span>
                <h3 className="h3">
                  {t('专项求解与交互执行', 'Specialized Solve & Execution')}: {solve.mode}
                </h3>
                <span className="chip">
                  {solve.generation_source === 'live_llm'
                    ? t('Live LLM 增强', 'Live LLM Enhanced')
                    : t('离线确定性内核', 'Deterministic Engine')}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {solve.generation_source === 'live_llm' && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setShowRawMarkdown((v) => !v)}
                  >
                    <IconDoc size={13} />
                    <span>
                      {showRawMarkdown
                        ? t('切回结构化卡片', 'Structured Cards')
                        : t('查看 Live LLM 全文', 'View Live LLM Text')}
                    </span>
                  </button>
                )}
                <span className="xs weak num">{solve.latency_ms}ms</span>
              </div>
            </div>

            {showRawMarkdown ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: 'var(--paper, #faf8f5)',
                  border: '1px solid var(--rule, #e6e0d5)',
                  whiteSpace: 'pre-wrap',
                  fontSize: 14,
                  lineHeight: 1.7,
                }}
              >
                {solve.response_markdown}
              </div>
            ) : (
              <>
                {/* 1. DEEP SOLVE */}
                {solve.mode === 'deep_solve' && solve.deep_solve && (
                  <div className="dtp-stage-grid">
                    <div className="dtp-stage-box">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="dtp-stage-num">1</span>
                        <h4 className="h3">{t('前置知识桥接', 'Prerequisite Bridge')}</h4>
                      </div>
                      <p className="small muted">{solve.deep_solve.prerequisite_bridge}</p>
                    </div>
                    <div className="dtp-stage-box">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="dtp-stage-num">2</span>
                        <h4 className="h3">{t('第一性原理拆解', 'First-Principles Derivation')}</h4>
                      </div>
                      <p className="small muted">{solve.deep_solve.first_principles_derivation}</p>
                    </div>
                    <div className="dtp-stage-box">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="dtp-stage-num">3</span>
                        <h4 className="h3">{t('演算样例与反例', 'Worked Example / Counterexample')}</h4>
                      </div>
                      <p className="small muted">{solve.deep_solve.worked_example_or_counterexample}</p>
                    </div>
                    <div
                      className="dtp-stage-box"
                      style={{
                        borderColor: 'var(--evidence-edge, #b7dfc9)',
                        background: 'var(--evidence-wash, #edf7f2)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="dtp-stage-num" style={{ background: 'var(--evidence, #1b7f56)' }}>
                          4
                        </span>
                        <h4 className="h3">{t('学生下一步微检验', 'Student Next Micro-Check')}</h4>
                      </div>
                      <p className="small" style={{ color: 'var(--evidence-ink, #146343)', fontWeight: 500 }}>
                        {solve.deep_solve.next_micro_check}
                      </p>
                    </div>
                  </div>
                )}

                {/* 2. CONCEPT PROBE */}
                {solve.mode === 'concept_probe' && solve.concept_probe && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: 'var(--ai-core-wash, #eaf5f6)',
                        border: '1px solid var(--ai-core-edge, #a7d4d9)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <strong className="small" style={{ color: 'var(--ai-core-ink, #0b4951)' }}>
                        {t('定向诊断靶点：', 'Target Diagnostic Gap: ')}
                        {solve.concept_probe.target_gap_name}
                      </strong>
                      {solve.concept_probe.suggested_lab_id && (
                        <span className="chip">{solve.concept_probe.suggested_lab_id}</span>
                      )}
                    </div>

                    <div className="dtp-stage-grid">
                      <div className="dtp-stage-box">
                        <h4 className="h3">{t('苏格拉底诊断追问', 'Diagnostic Questions')}</h4>
                        <ol style={{ paddingLeft: 18, listStyle: 'decimal', display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {solve.concept_probe.diagnostic_questions.map((dq, idx) => (
                            <li key={idx} className="small muted">{dq}</li>
                          ))}
                        </ol>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="dtp-stage-box">
                          <h4 className="h3">{t('建议实验 / 靶场任务', 'Suggested Lab Task')}</h4>
                          <p className="small muted">{solve.concept_probe.suggested_lab_task}</p>
                        </div>
                        <div
                          className="dtp-stage-box"
                          style={{
                            borderColor: 'var(--evidence-edge, #b7dfc9)',
                            background: 'var(--evidence-wash, #edf7f2)',
                          }}
                        >
                          <h4 className="h3">{t('掌握度过关标准 (>=65%)', 'Mastery Checkpoint (>=65%)')}</h4>
                          <p className="small" style={{ color: 'var(--evidence-ink, #146343)' }}>
                            {solve.concept_probe.mastery_checkpoint}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. CODE DEBUG */}
                {solve.mode === 'code_debug' && solve.code_debug && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="dtp-stage-grid">
                      <div className="dtp-stage-box">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="dtp-stage-num">1</span>
                          <h4 className="h3">{t('4 行最小复现模板', '4-Line Repro Template')}</h4>
                        </div>
                        <ul style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                          {solve.code_debug.repro_template.map((line, idx) => (
                            <li key={idx} className="muted">{line}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="dtp-stage-box">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="dtp-stage-num">2</span>
                          <h4 className="h3">{t('非剧透排错步骤', 'Diagnostic Steps')}</h4>
                        </div>
                        <ol style={{ paddingLeft: 18, listStyle: 'decimal', display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {solve.code_debug.diagnostic_steps.map((st, idx) => (
                            <li key={idx} className="small muted">{st}</li>
                          ))}
                        </ol>
                      </div>
                    </div>

                    <div className="dtp-stage-box">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="dtp-stage-num">3</span>
                        <h4 className="h3">{t('根因假设树', 'Ranked Root-Cause Hypothesis Tree')}</h4>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                        {solve.code_debug.hypothesis_tree.map((h) => (
                          <div
                            key={h.rank}
                            style={{
                              padding: '10px 12px',
                              borderRadius: 10,
                              background: 'var(--surface, #ffffff)',
                              border: '1px solid var(--rule, #e6e0d5)',
                            }}
                          >
                            <strong className="small">
                              H{h.rank}. {h.hypothesis}
                            </strong>
                            <p className="xs muted" style={{ marginTop: 4 }}>
                              <strong>{t('症状信号：', 'Signal: ')}</strong>
                              {h.symptom_signal}
                            </p>
                            <p className="xs" style={{ marginTop: 3, color: 'var(--ai-core-ink, #0b4951)' }}>
                              <strong>{t('证伪检验法：', 'How to falsify: ')}</strong>
                              {h.how_to_falsify}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="dtp-stage-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="dtp-stage-num">4</span>
                          <h4 className="h3">{t('最小失败断言测试', 'Minimal Failing Test')}</h4>
                        </div>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            if (navigator.clipboard) {
                              void navigator.clipboard.writeText(solve.code_debug!.minimal_failing_test);
                              setCopiedTest(true);
                              setTimeout(() => setCopiedTest(false), 1500);
                            }
                          }}
                        >
                          <IconTool size={13} />
                          <span>{copiedTest ? t('已复制', 'Copied') : t('复制断言', 'Copy Test')}</span>
                        </button>
                      </div>
                      <pre className="dtp-code-block">{solve.code_debug.minimal_failing_test}</pre>
                    </div>
                  </div>
                )}

                {/* 4. ADAPTIVE QUIZ + BKT MASTERY DELTAS */}
                {solve.mode === 'adaptive_quiz' && solve.adaptive_quiz && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="chip">{solve.adaptive_quiz.quiz_id}</span>
                        <span className="chip chip-evidence">
                          {t(
                            `BKT 校准分段: ${solve.adaptive_quiz.calibrated_band}`,
                            `Calibrated Band: ${solve.adaptive_quiz.calibrated_band}`,
                          )}
                        </span>
                      </div>
                      <span className="xs muted">
                        {t(
                          `共 ${solve.adaptive_quiz.questions.length} 题，提交后实时刷新上方概念图谱`,
                          `${solve.adaptive_quiz.questions.length} items, updates Concept Graph live on submit`,
                        )}
                      </span>
                    </div>

                    {solve.adaptive_quiz.questions.map((q, qIdx) => {
                      const picked = quizAnswers[q.question_id];
                      const fb = quizResult?.feedback.find((f) => f.question_id === q.question_id);
                      return (
                        <div
                          key={q.question_id}
                          style={{
                            padding: 14,
                            borderRadius: 12,
                            border: '1px solid var(--rule, #e6e0d5)',
                            background: 'var(--paper, #faf8f5)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <strong className="small">
                              Q{qIdx + 1}. {q.prompt}
                            </strong>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <span className="chip">{q.concept_id}</span>
                              <span className="chip">{q.difficulty}</span>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                            {q.options.map((opt, oIdx) => {
                              const selected = picked === oIdx;
                              const isCorrectOpt = fb && fb.correct_index === oIdx;
                              const isWrongSelected = fb && selected && !fb.is_correct;
                              return (
                                <label
                                  key={oIdx}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    padding: '9px 12px',
                                    borderRadius: 10,
                                    border: `1.5px solid ${
                                      isCorrectOpt
                                        ? 'var(--evidence, #1b7f56)'
                                        : isWrongSelected
                                          ? 'var(--caution, #d98c16)'
                                          : selected
                                            ? 'var(--signal, #c84b15)'
                                            : 'var(--rule, #e6e0d5)'
                                    }`,
                                    background: isCorrectOpt
                                      ? 'var(--evidence-wash, #edf7f2)'
                                      : isWrongSelected
                                        ? 'var(--caution-wash, #fef6e7)'
                                        : 'var(--surface, #ffffff)',
                                    cursor: quizResult ? 'default' : 'pointer',
                                  }}
                                >
                                  <input
                                    type="radio"
                                    name={`dtp-q-${q.question_id}`}
                                    disabled={Boolean(quizResult)}
                                    checked={selected}
                                    onChange={() =>
                                      setQuizAnswers((prev) => ({
                                        ...prev,
                                        [q.question_id]: oIdx,
                                      }))
                                    }
                                  />
                                  <span className="small">
                                    <strong>{String.fromCharCode(65 + oIdx)}.</strong> {opt}
                                  </span>
                                </label>
                              );
                            })}
                          </div>

                          {fb && (
                            <div
                              style={{
                                padding: '10px 12px',
                                borderRadius: 10,
                                background: 'var(--surface, #ffffff)',
                                border: '1px solid var(--rule, #e6e0d5)',
                              }}
                            >
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                                <span className={`chip ${fb.is_correct ? 'chip-evidence' : 'chip-caution'}`}>
                                  {fb.is_correct ? t('答对', 'Correct') : t('答错', 'Incorrect')}
                                </span>
                                {fb.misconception_resolved && (
                                  <span className="chip chip-evidence">
                                    {t('旧误区已消除', 'Misconception Resolved')}
                                  </span>
                                )}
                                {fb.fault_type_recorded && (
                                  <span className="chip chip-caution">
                                    {t(`记录误区: ${fb.fault_type_recorded}`, `Logged Fault: ${fb.fault_type_recorded}`)}
                                  </span>
                                )}
                              </div>
                              <p className="small muted">{fb.explanation}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {!quizResult && (
                      <div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={gradingQuiz}
                          onClick={() => void handleGradeQuiz()}
                        >
                          <IconTarget size={16} />
                          <span>
                            {gradingQuiz
                              ? t('正在计算贝叶斯掌握度增量...', 'Updating BKT Mastery...')
                              : t('提交并更新 BKT 掌握度', 'Submit & Update BKT Mastery')}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Animated BKT Mastery Deltas */}
                    {quizResult && (
                      <div
                        style={{
                          padding: 16,
                          borderRadius: 12,
                          border: '1.5px solid var(--evidence, #1b7f56)',
                          background: 'var(--evidence-wash, #edf7f2)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                          <strong style={{ fontSize: 15, color: 'var(--evidence-ink, #146343)' }}>
                            {t(
                              `测验得分 ${quizResult.score} / ${quizResult.total} · BKT 掌握度已实时写入`,
                              `Quiz Score ${quizResult.score} / ${quizResult.total} · BKT Mastery Updated`,
                            )}
                          </strong>
                          <span className="chip chip-evidence">
                            {t('已同步写入学习日志', 'Logged to Journal')}
                          </span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
                          {quizResult.mastery_deltas.map((d) => {
                            const deltaPct = Math.round(d.delta * 100);
                            const afterStyle = masteryStyle(d.band_after);
                            return (
                              <div key={d.concept_id} className="dtp-delta-card">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                  <strong className="xs">{d.concept_id}</strong>
                                  <span
                                    className={`chip num ${d.delta >= 0 ? 'chip-evidence' : 'chip-caution'}`}
                                  >
                                    {d.delta >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                                  </span>
                                </div>
                                <div className="small num" style={{ fontWeight: 700 }}>
                                  {pct(d.before)} {'->'} {pct(d.after)}
                                </div>
                                <div className="dtp-progress-track">
                                  <div
                                    className="dtp-progress-fill"
                                    style={{
                                      width: pct(d.after),
                                      background: afterStyle.bar,
                                    }}
                                  />
                                  <div className="dtp-threshold-tick" />
                                </div>
                                <span className="xs muted">
                                  {d.band_before} {'->'} <strong>{d.band_after}</strong>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 5. DEEP RESEARCH */}
                {solve.mode === 'deep_research' && solve.deep_research && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="dtp-table-wrap">
                      <table className="dtp-table">
                        <thead>
                          <tr>
                            {solve.deep_research.comparison_table.headers.map((h, idx) => (
                              <th key={idx}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {solve.deep_research.comparison_table.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td key={cIdx}>
                                  {cell.startsWith('GREEN') ? (
                                    <span className="chip chip-evidence">{cell}</span>
                                  ) : cell.startsWith('RED') ? (
                                    <span className="chip chip-caution">{cell}</span>
                                  ) : (
                                    cell
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="dtp-stage-grid">
                      <div className="dtp-stage-box">
                        <h4 className="h3">{t('实证核验清单', 'Verification Checklist')}</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 4 }}>
                          {solve.deep_research.verification_checklist.map((item, idx) => (
                            <label
                              key={idx}
                              style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, cursor: 'pointer' }}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(checkedChecklist[idx])}
                                onChange={() =>
                                  setCheckedChecklist((prev) => ({
                                    ...prev,
                                    [idx]: !prev[idx],
                                  }))
                                }
                              />
                              <span
                                style={{
                                  textDecoration: checkedChecklist[idx] ? 'line-through' : 'none',
                                  opacity: checkedChecklist[idx] ? 0.65 : 1,
                                }}
                              >
                                {item}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="dtp-stage-box">
                        <h4 className="h3">{t('待验证未知项', 'Open Unknowns')}</h4>
                        <ul style={{ paddingLeft: 18, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                          {solve.deep_research.open_unknowns.map((u, idx) => (
                            <li key={idx} className="small muted">{u}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* External Reading Links (RED vs GREEN) */}
                    {(solve.deep_research.green_sources.length > 0 ||
                      solve.deep_research.red_external_sources.length > 0) && (
                      <div className="dtp-stage-grid">
                        <div className="dtp-stage-box">
                          <h4 className="h3" style={{ color: 'var(--evidence-ink, #146343)' }}>
                            {t(
                              `GREEN 可商用来源 (${solve.deep_research.green_sources.length})`,
                              `GREEN Permissive Sources (${solve.deep_research.green_sources.length})`,
                            )}
                          </h4>
                          <ul style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {solve.deep_research.green_sources.map((s) => (
                              <li key={s.id} className="xs">
                                {s.url ? (
                                  <a
                                    href={s.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ color: 'var(--ai-core-ink, #0b4951)', fontWeight: 600 }}
                                  >
                                    {isEn && s.title_en ? s.title_en : s.title} ({s.license})
                                  </a>
                                ) : (
                                  <span>
                                    {isEn && s.title_en ? s.title_en : s.title} ({s.license})
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div
                          className="dtp-stage-box"
                          style={{
                            borderStyle: 'dashed',
                            borderColor: 'var(--caution, #d98c16)',
                            background: 'var(--caution-wash, #fef6e7)',
                          }}
                        >
                          <h4 className="h3" style={{ color: 'var(--caution-ink, #8c5308)' }}>
                            {t(
                              `RED 仅外链参考 (${solve.deep_research.red_external_sources.length})`,
                              `RED External-Link-Only (${solve.deep_research.red_external_sources.length})`,
                            )}
                          </h4>
                          {solve.deep_research.red_external_sources.length === 0 ? (
                            <p className="xs muted">{t('本次检索未触发外链限制来源。', 'No external-link-only references in this set.')}</p>
                          ) : (
                            <ul style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {solve.deep_research.red_external_sources.map((s) => (
                                <li key={s.id} className="xs">
                                  {s.url ? (
                                    <a
                                      href={s.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ color: 'var(--caution-ink, #8c5308)', fontWeight: 600 }}
                                    >
                                      {isEn && s.title_en ? s.title_en : s.title}
                                    </a>
                                  ) : (
                                    <span>{isEn && s.title_en ? s.title_en : s.title}</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 6. INTERACTIVE VIZ */}
                {solve.mode === 'interactive_viz' && solve.interactive_viz && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                          <span className="chip chip-evidence">
                            <IconShieldCheck size={12} />
                            <span>
                              {solve.interactive_viz.csp_validated
                                ? t('CSP 安全沙箱校验通过', 'CSP Validated')
                                : t('CSP 校验警告', 'CSP Warning')}
                            </span>
                          </span>
                          <span className="chip">{solve.interactive_viz.template_id}</span>
                        </div>
                        <h4 className="h3">{solve.interactive_viz.title}</h4>
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setVizResetKey((k) => k + 1)}
                      >
                        <IconRefresh size={14} />
                        <span>{t('重置可视化器', 'Reset Visualizer')}</span>
                      </button>
                    </div>

                    {solve.interactive_viz.controls_summary.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {solve.interactive_viz.controls_summary.map((ctrl, idx) => (
                          <span key={idx} className="chip">{ctrl}</span>
                        ))}
                      </div>
                    )}

                    <iframe
                      key={`${solve.interactive_viz.template_id}-${vizResetKey}`}
                      className="dtp-viz-frame"
                      sandbox="allow-scripts"
                      title={solve.interactive_viz.title}
                      srcDoc={solve.interactive_viz.html}
                    />
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default DeepTutorPanel;
