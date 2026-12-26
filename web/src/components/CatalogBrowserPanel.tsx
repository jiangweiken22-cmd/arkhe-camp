import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pb, TUTOR_API_URL } from '@/services/pb';
import {
  IconBook,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconCpu,
  IconDoc,
  IconExternal,
  IconGrid,
  IconPlus,
  IconRefresh,
  IconShieldCheck,
  IconSpark,
  IconStage,
  IconTarget,
  IconTool,
} from '@/components/Icons';
import {
  TRANSFORMER_KINGDOM_WORLDS,
  TransformerKingdomModal,
  matchTransformerKingdomWorld,
} from '@/components/TransformerKingdomModal';
import { SparkHearthModal } from '@/components/SparkHearthModal';

// ==================== Props & Data Contracts ====================

export type CatalogPillarType =
  | 'core_required'
  | 'elective'
  | 'knowledge_frontier'
  | 'cross_disciplinary'
  | 'case_seminar'
  | 'structured_debate'
  | 'lab_practicum';

export type CatalogTrackId = 'track_a' | 'track_b' | 'track_c' | 'adult';

export type CatalogDepartmentId =
  | 'DEPT-01'
  | 'DEPT-02'
  | 'DEPT-03'
  | 'DEPT-04'
  | 'DEPT-05'
  | 'DEPT-06'
  | 'DEPT-07'
  | 'DEPT-08'
  | 'DEPT-09'
  | 'DEPT-10'
  | 'DEPT-11'
  | 'DEPT-12';

export interface OpenSourceRef {
  source: string;
  license: string;
  url: string;
  usage_scope?: string;
  adaptation_note?: string;
  verified_at?: string;
}

export interface ExternalFurtherReading {
  title: string;
  url: string;
  license: string;
  summary: string;
}

export interface CatalogCourse {
  id: string;
  code: string;
  pillar_type: CatalogPillarType;
  department_id: CatalogDepartmentId | string;
  subtopic_zh?: string;
  subtopic_en?: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  age_tracks: string[];
  difficulty: number;
  duration_minutes: number;
  prerequisites?: string[];
  learning_outcomes_zh?: string[];
  learning_outcomes_en?: string[];
  hands_on_task_zh?: string;
  hands_on_task_en?: string;
  verification_check_zh?: string;
  verification_check_en?: string;
  linked_lab_id?: string | null;
  linked_classroom_mode?: string;
  tags?: string[];
  open_source_ref?: OpenSourceRef;
  external_further_reading?: ExternalFurtherReading[];
  assignable_by_mentor?: boolean;
  selectable_by_student?: boolean;
  source?: 'official' | 'community' | string;
  video_url?: string | null;
  author_name?: string;
}

export interface CatalogStatsResponse {
  total_courses: number;
  official_count: number;
  community_published_count: number;
  by_pillar: Record<string, number>;
  by_department: Record<string, number>;
  by_track?: Record<string, number>;
}

export interface CourseAssignment {
  id: string;
  student_id: string;
  student_name?: string;
  mentor_id?: string;
  mentor_name?: string;
  course_id: string;
  course?: CatalogCourse | null;
  status: 'assigned' | 'in_progress' | 'completed';
  progress_pct?: number;
  due_date?: string | null;
  mentor_note?: string | null;
  student_note?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CourseEnrollment {
  id?: string;
  user_id?: string;
  course_id: string;
  course?: CatalogCourse | null;
  status?: string;
  progress_pct?: number;
  enrolled_at?: string;
  created_at?: string;
}

export interface MyCurriculumResponse {
  assigned: CourseAssignment[];
  enrolled: CourseEnrollment[];
  stats?: {
    assigned_total: number;
    assigned_completed: number;
    enrolled_total: number;
    enrolled_completed: number;
    by_pillar?: Record<string, number>;
  };
}

export interface CatalogBrowserPanelProps {
  lang: 'zh' | 'en';
  role?: 'student' | 'mentor';
  userId?: string;
  initialPillar?: string;
  initialCourseId?: string;
  onInitialFilterConsumed?: () => void;
  onLaunchClassroom?: (sourceType: string, sourceId: string, customTopic?: string) => void;
  onOpenLab?: (labId: string) => void;
  onOpenDeepTutor?: (topic: string) => void;
}

// ==================== Academic Taxonomy Constants ====================

interface PillarMeta {
  id: CatalogPillarType;
  code: string;
  zh: string;
  en: string;
  bg: string;
  border: string;
  ink: string;
}

const PILLARS: PillarMeta[] = [
  {
    id: 'core_required',
    code: 'REQ',
    zh: '必修课',
    en: 'Core Required',
    bg: '#fff4ed',
    border: '#f3c8b2',
    ink: '#a63c0e',
  },
  {
    id: 'elective',
    code: 'ELV',
    zh: '自选课',
    en: 'Elective',
    bg: '#edf7f2',
    border: '#b7dfc9',
    ink: '#146343',
  },
  {
    id: 'knowledge_frontier',
    code: 'KNW',
    zh: '知识课',
    en: 'Knowledge Frontier',
    bg: '#eaf5f6',
    border: '#a7d4d9',
    ink: '#0b4951',
  },
  {
    id: 'cross_disciplinary',
    code: 'EXT',
    zh: '拓展课',
    en: 'Cross-Disciplinary',
    bg: '#fef6e7',
    border: '#efd097',
    ink: '#8c5308',
  },
  {
    id: 'case_seminar',
    code: 'SEM',
    zh: '讨论课',
    en: 'Case Seminar',
    bg: '#f3efe8',
    border: '#d6cec0',
    ink: '#3f3f46',
  },
  {
    id: 'structured_debate',
    code: 'DEB',
    zh: '辩论课',
    en: 'Structured Debate',
    bg: '#fbf0ec',
    border: '#e8c4b6',
    ink: '#8a3518',
  },
  {
    id: 'lab_practicum',
    code: 'LAB',
    zh: '实验课',
    en: 'Lab Practicum',
    bg: '#e8f3f1',
    border: '#a9d3cc',
    ink: '#0e584e',
  },
];

const PILLAR_MAP: Record<string, PillarMeta> = Object.fromEntries(PILLARS.map((p) => [p.id, p]));

interface DepartmentMeta {
  id: CatalogDepartmentId;
  zh: string;
  en: string;
}

const DEPARTMENTS: DepartmentMeta[] = [
  { id: 'DEPT-01', zh: 'AI 算法原理与数学基座', en: 'AI Math & Core Foundations' },
  { id: 'DEPT-02', zh: '现代大模型、推理与后训练', en: 'LLMs, Reasoning & Post-Training' },
  { id: 'DEPT-03', zh: 'Agent 工程、MCP、RAG 与评测', en: 'Agent Harness, MCP, RAG & Evals' },
  { id: 'DEPT-04', zh: 'AI 系统、端侧推理、具身与多模态', en: 'AI Systems, Edge, Multimodal & Robotics' },
  { id: 'DEPT-05', zh: '精益创业、客户发现与 MVP 验证', en: 'Lean Venture, Mom Test & MVP' },
  { id: 'DEPT-06', zh: 'MBA 核心商学：经济、财务与定价', en: 'MBA Core: Economics, Finance & Pricing' },
  { id: 'DEPT-07', zh: '竞争战略、护城河与增长营销', en: 'Strategy, Moats & GTM Marketing' },
  { id: 'DEPT-08', zh: 'OPC 一人公司、独立产品与跨境出海', en: 'OPC, Indie Products & Cross-Border' },
  { id: 'DEPT-09', zh: '复杂系统、博弈论与科学计算', en: 'Complex Systems, Game Theory & AI4Science' },
  { id: 'DEPT-10', zh: '认知科学、科技史与设计叙事', en: 'Cognitive Science, Tech History & Design' },
  { id: 'DEPT-11', zh: '商法、知识产权、开源合规与治理', en: 'Law, IP, OSS Licensing & AI Governance' },
  { id: 'DEPT-12', zh: '批判性思维、案例研讨与对抗辩论', en: 'Critical Thinking, Case Study & Debate' },
];

const DEPARTMENT_MAP: Record<string, DepartmentMeta> = Object.fromEntries(
  DEPARTMENTS.map((d) => [d.id, d]),
);

const TRACK_OPTIONS: Array<{ id: string; zh: string; en: string }> = [
  { id: 'all', zh: '全学段', en: 'All Tracks' },
  { id: 'track_a', zh: '9-11 岁', en: '9-11' },
  { id: 'track_b', zh: '12-15 岁', en: '12-15' },
  { id: 'track_c', zh: '16-18 岁', en: '16-18' },
  { id: 'adult', zh: '18+ 成人/OPC', en: '18+ Adult' },
];

const TRACK_SHORT: Record<string, { zh: string; en: string }> = {
  track_a: { zh: '9-11', en: '9-11' },
  track_b: { zh: '12-15', en: '12-15' },
  track_c: { zh: '16-18', en: '16-18' },
  adult: { zh: '18+', en: '18+' },
};

const LAB_LABELS: Record<string, { zh: string; en: string }> = {
  tokenizer: { zh: '分词器实验台', en: 'Tokenizer Lab' },
  attention: { zh: '注意力矩阵实验室', en: 'Attention Lab' },
  embedding: { zh: '向量空间实验室', en: 'Embedding Lab' },
  reasoning: { zh: '推理链实验室', en: 'Reasoning Lab' },
  micrograd: { zh: 'Micrograd 自动微分台', en: 'Micrograd Lab' },
  rlvr: { zh: 'RLVR / GRPO 沙盒', en: 'RLVR Sandbox' },
  kv_roofline: { zh: 'KV Cache 算力屋顶台', en: 'KV Roofline Lab' },
  ai_margin: { zh: 'AI 单位经济测算台', en: 'AI Margin Lab' },
  agent_eval: { zh: 'Agent 评测靶场', en: 'Agent Eval Lab' },
  arkhesim: { zh: 'ArkheSim 复杂系统沙盒', en: 'ArkheSim Sandbox' },
  build_bench: { zh: 'AI 造物台', en: 'Build Bench' },
  debate_arena: { zh: '结构化辩论赛场', en: 'Debate Arena' },
  seminar_studio: { zh: '案例论文研讨室', en: 'Seminar Studio' },
};

const GREEN_LICENSES = new Set([
  'Original',
  'MIT',
  'Apache-2.0',
  'BSD-3-Clause',
  'ISC',
  'CC0-1.0',
  'CC-BY-3.0',
  'CC-BY-4.0',
]);

// ==================== Helpers ====================

function buildApiHeaders(
  lang: 'zh' | 'en',
  activeRole: 'student' | 'mentor',
  includeJson = true,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Arkhe-Locale': lang === 'en' ? 'en-US' : 'zh-CN',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  } else {
    headers['x-demo-role'] = activeRole;
  }
  return headers;
}

function resolveMediaUrl(url: string): string {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  const base = TUTOR_API_URL.replace(/\/$/, '');
  return `${base}${url.startsWith('/') ? url : `/${url}`}`;
}

async function extractApiError(res: Response, lang: 'zh' | 'en'): Promise<string> {
  try {
    const parsed = (await res.json()) as {
      error?: string | { code?: string; message?: string };
      message?: string;
    };
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error?.message) {
      return parsed.error.code ? `${parsed.error.code}: ${parsed.error.message}` : parsed.error.message;
    }
    if (parsed.message) return parsed.message;
  } catch {
    // fallback below
  }
  return lang === 'en'
    ? `Request failed (HTTP ${res.status})`
    : `接口请求失败 (HTTP ${res.status})`;
}

function formatDifficulty(level: number, lang: 'zh' | 'en'): string {
  const clamped = Math.max(1, Math.min(5, Math.round(level || 1)));
  return lang === 'en' ? `L${clamped}` : `难度 ${clamped}`;
}

function defaultDueDate(): string {
  const d = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

// ==================== Main Component ====================

export const CatalogBrowserPanel: React.FC<CatalogBrowserPanelProps> = ({
  lang,
  role = 'student',
  userId,
  initialPillar,
  initialCourseId,
  onInitialFilterConsumed,
  onLaunchClassroom,
  onOpenLab,
  onOpenDeepTutor,
}) => {
  const isEn = lang === 'en';
  const t = useCallback((zh: string, en: string) => (isEn ? en : zh), [isEn]);

  const isDemoMode = !pb.authStore.token;
  const [activeRole, setActiveRole] = useState<'student' | 'mentor'>(role);
  useEffect(() => {
    setActiveRole(role);
  }, [role]);

  const effectiveUserId = useMemo(() => {
    if (userId && userId.trim()) return userId.trim();
    const rec = pb.authStore.record as Record<string, unknown> | null;
    if (rec?.id) return String(rec.id);
    return activeRole === 'mentor' ? 'demo_mentor' : 'demo_student';
  }, [userId, activeRole]);

  // Top-level view switcher
  const [activeView, setActiveView] = useState<'catalog' | 'my_plan' | 'mentor_assignments'>('catalog');
  const [myPlanSubTab, setMyPlanSubTab] = useState<'assigned' | 'enrolled'>('assigned');

  // Stats & Catalog search state
  const [stats, setStats] = useState<CatalogStatsResponse | null>(null);
  const [courses, setCourses] = useState<CatalogCourse[]>([]);
  const [totalMatches, setTotalMatches] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const pageSize = 24;

  const [selectedPillar, setSelectedPillar] = useState<string>(initialPillar || 'all');
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [selectedTrack, setSelectedTrack] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [selectedSource, setSelectedSource] = useState<'all' | 'official' | 'community'>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [deptDrawerOpen, setDeptDrawerOpen] = useState<boolean>(false);

  const [loadingStats, setLoadingStats] = useState<boolean>(false);
  const [loadingSearch, setLoadingSearch] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Course detail drawer
  const [detailCourse, setDetailCourse] = useState<CatalogCourse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [tkModalOpen, setTkModalOpen] = useState<boolean>(false);
  const [tkInitialWorld, setTkInitialWorld] = useState<number>(0);
  const [shModalOpen, setShModalOpen] = useState<boolean>(false);

  const matchedTkWorld = useMemo(() => {
    if (!detailCourse) return null;
    return matchTransformerKingdomWorld({
      code: detailCourse.code,
      title: `${detailCourse.title_zh || ''} ${detailCourse.title_en || ''}`,
      summary: `${detailCourse.summary_zh || ''} ${detailCourse.summary_en || ''} ${(detailCourse.tags || []).join(' ')}`,
    });
  }, [detailCourse]);

  const matchedTkMeta =
    matchedTkWorld !== null && matchedTkWorld >= 1 && matchedTkWorld <= 5
      ? TRANSFORMER_KINGDOM_WORLDS[matchedTkWorld - 1]
      : null;

  // Student curriculum state
  const [myCurriculum, setMyCurriculum] = useState<MyCurriculumResponse>({
    assigned: [],
    enrolled: [],
  });
  const [loadingCurriculum, setLoadingCurriculum] = useState<boolean>(false);
  const [mutatingCourseId, setMutatingCourseId] = useState<string | null>(null);
  const [updatingAssignmentId, setUpdatingAssignmentId] = useState<string | null>(null);
  const [studentNotesDraft, setStudentNotesDraft] = useState<Record<string, string>>({});

  // Mentor assignment state
  const [mentorAssignments, setMentorAssignments] = useState<CourseAssignment[]>([]);
  const [loadingMentorAssignments, setLoadingMentorAssignments] = useState<boolean>(false);
  const [mentorStatusFilter, setMentorStatusFilter] = useState<'all' | 'assigned' | 'in_progress' | 'completed'>('all');
  const [selectedForAssign, setSelectedForAssign] = useState<Record<string, CatalogCourse>>({});
  const [assignModalOpen, setAssignModalOpen] = useState<boolean>(false);
  const [assignStudentId, setAssignStudentId] = useState<string>('demo_student');
  const [assignStudentName, setAssignStudentName] = useState<string>(isEn ? 'Alex Lin' : '林小满');
  const [assignDueDate, setAssignDueDate] = useState<string>(defaultDueDate);
  const [assignNote, setAssignNote] = useState<string>('');
  const [submittingAssign, setSubmittingAssign] = useState<boolean>(false);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToastMsg({ kind, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Keep view aligned when role switches
  useEffect(() => {
    if (activeRole === 'mentor' && activeView === 'my_plan') {
      setActiveView('mentor_assignments');
    } else if (activeRole === 'student' && activeView === 'mentor_assignments') {
      setActiveView('my_plan');
    }
  }, [activeRole, activeView]);

  // Fetch catalog stats
  const fetchStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/catalog/stats`, {
        method: 'GET',
        headers: buildApiHeaders(lang, activeRole, false),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, lang));
      }
      const data = (await res.json()) as CatalogStatsResponse;
      setStats(data);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : t('无法连接课程目录服务，请确认 Tutor 服务已启动。', 'Unable to load catalog stats. Ensure the Tutor server is running.'),
      );
    } finally {
      setLoadingStats(false);
    }
  }, [lang, activeRole, t]);

  // Fetch filtered courses
  const fetchCatalog = useCallback(async () => {
    setLoadingSearch(true);
    setErrorBanner(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (selectedPillar !== 'all') params.set('pillar', selectedPillar);
      if (selectedDept !== 'all') params.set('department', selectedDept);
      if (selectedTrack !== 'all') params.set('track', selectedTrack);
      if (selectedDifficulty !== 'all') params.set('difficulty', selectedDifficulty);
      params.set('source', selectedSource);
      params.set('page', String(page));
      params.set('limit', String(pageSize));

      const res = await fetch(`${TUTOR_API_URL}/api/tutor/catalog/search?${params.toString()}`, {
        method: 'GET',
        headers: buildApiHeaders(lang, activeRole, false),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, lang));
      }
      const data = (await res.json()) as {
        total?: number;
        items?: CatalogCourse[];
        courses?: CatalogCourse[];
      };
      const list = Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.courses)
          ? data.courses
          : [];
      setCourses(list);
      setTotalMatches(typeof data.total === 'number' ? data.total : list.length);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : t('课程搜索失败，请稍后重试。', 'Catalog search failed. Please retry.'),
      );
    } finally {
      setLoadingSearch(false);
    }
  }, [
    debouncedQuery,
    selectedPillar,
    selectedDept,
    selectedTrack,
    selectedDifficulty,
    selectedSource,
    page,
    lang,
    activeRole,
    t,
  ]);

  // Fetch student curriculum (assigned + self-enrolled)
  const fetchMyCurriculum = useCallback(async () => {
    setLoadingCurriculum(true);
    try {
      const params = new URLSearchParams();
      if (effectiveUserId) params.set('user_id', effectiveUserId);
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/my-curriculum?${params.toString()}`, {
        method: 'GET',
        headers: buildApiHeaders(lang, 'student', false),
      });
      if (!res.ok) return;
      const data = (await res.json()) as MyCurriculumResponse;
      setMyCurriculum({
        assigned: Array.isArray(data.assigned) ? data.assigned : [],
        enrolled: Array.isArray(data.enrolled) ? data.enrolled : [],
        stats: data.stats,
      });
    } catch {
      // keep existing state cleanly
    } finally {
      setLoadingCurriculum(false);
    }
  }, [effectiveUserId, lang]);

  // Fetch mentor assignments table
  const fetchMentorAssignments = useCallback(async () => {
    if (activeRole !== 'mentor') return;
    setLoadingMentorAssignments(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/assignments`, {
        method: 'GET',
        headers: buildApiHeaders(lang, 'mentor', false),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: CourseAssignment[]; assignments?: CourseAssignment[] };
      const list = Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.assignments)
          ? data.assignments
          : [];
      setMentorAssignments(list);
    } catch {
      // silent fallback
    } finally {
      setLoadingMentorAssignments(false);
    }
  }, [activeRole, lang]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    if (activeRole === 'student') {
      void fetchMyCurriculum();
    } else {
      void fetchMentorAssignments();
    }
  }, [activeRole, fetchMyCurriculum, fetchMentorAssignments]);

  const onInitialFilterConsumedRef = useRef(onInitialFilterConsumed);
  onInitialFilterConsumedRef.current = onInitialFilterConsumed;

  // Apply external pillar / course deep-link jump (e.g., from CoursePathPage or CommunityHubPage)
  useEffect(() => {
    if (!initialPillar && !initialCourseId) return;
    let cancelled = false;
    if (initialPillar) {
      setSelectedPillar(initialPillar);
      setPage(1);
      setActiveView('catalog');
    }
    if (initialCourseId) {
      const targetId = initialCourseId.trim();
      setActiveView('catalog');
      setLoadingDetail(true);
      void fetch(
        `${TUTOR_API_URL}/api/tutor/catalog/courses/${encodeURIComponent(targetId)}`,
        {
          method: 'GET',
          headers: buildApiHeaders(lang, activeRole, false),
        },
      )
        .then(async (res) => {
          if (cancelled) return;
          if (res.ok) {
            const data = (await res.json()) as { course?: CatalogCourse };
            if (data.course) {
              setDetailCourse(data.course);
              return;
            }
          }
          setSearchInput(targetId);
          setDebouncedQuery(targetId);
          setPage(1);
        })
        .catch(() => {
          if (cancelled) return;
          setSearchInput(targetId);
          setDebouncedQuery(targetId);
          setPage(1);
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingDetail(false);
            onInitialFilterConsumedRef.current?.();
          }
        });
    } else {
      onInitialFilterConsumedRef.current?.();
    }
    return () => {
      cancelled = true;
    };
  }, [initialPillar, initialCourseId, lang, activeRole]);

  // Lookup sets for instant card status indicators
  const enrolledCourseIds = useMemo(
    () => new Set(myCurriculum.enrolled.map((e) => e.course_id || e.course?.id || '')),
    [myCurriculum.enrolled],
  );

  const assignedCourseIds = useMemo(
    () => new Set(myCurriculum.assigned.map((a) => a.course_id || a.course?.id || '')),
    [myCurriculum.assigned],
  );

  // Open detail drawer and enrich from /catalog/courses/:id
  const openCourseDetail = async (course: CatalogCourse) => {
    setDetailCourse(course);
    setLoadingDetail(true);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/catalog/courses/${encodeURIComponent(course.id)}`,
        {
          method: 'GET',
          headers: buildApiHeaders(lang, activeRole, false),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as { course?: CatalogCourse };
        if (data.course) setDetailCourse(data.course);
      }
    } catch {
      // keep card snapshot
    } finally {
      setLoadingDetail(false);
    }
  };

  // Student enroll / drop
  const handleToggleEnroll = async (course: CatalogCourse) => {
    const isEnrolled = enrolledCourseIds.has(course.id);
    setMutatingCourseId(course.id);
    try {
      if (isEnrolled) {
        const params = new URLSearchParams();
        if (effectiveUserId) params.set('user_id', effectiveUserId);
        const res = await fetch(
          `${TUTOR_API_URL}/api/tutor/enrollments/${encodeURIComponent(course.id)}?${params.toString()}`,
          {
            method: 'DELETE',
            headers: buildApiHeaders(lang, 'student', false),
          },
        );
        if (!res.ok) throw new Error(await extractApiError(res, lang));
        showToast(
          'ok',
          t(`已从自选课表移除 ${course.code}`, `Dropped ${course.code} from your learning plan`),
        );
      } else {
        const res = await fetch(`${TUTOR_API_URL}/api/tutor/enrollments`, {
          method: 'POST',
          headers: buildApiHeaders(lang, 'student', true),
          body: JSON.stringify({
            user_id: effectiveUserId,
            course_id: course.id,
          }),
        });
        if (!res.ok) throw new Error(await extractApiError(res, lang));
        showToast(
          'ok',
          t(`已加入我的选修课表：${course.code}`, `Enrolled in ${course.code}`),
        );
      }
      await fetchMyCurriculum();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('选课操作失败', 'Enrollment update failed'));
    } finally {
      setMutatingCourseId(null);
    }
  };

  // Student updates assigned task progress/status
  const handleUpdateAssignmentStatus = async (
    assignment: CourseAssignment,
    nextStatus: 'assigned' | 'in_progress' | 'completed',
    nextProgress?: number,
  ) => {
    setUpdatingAssignmentId(assignment.id);
    const pct =
      typeof nextProgress === 'number'
        ? nextProgress
        : nextStatus === 'completed'
          ? 100
          : nextStatus === 'in_progress'
            ? Math.max(assignment.progress_pct || 0, 50)
            : 0;
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/assignments/${encodeURIComponent(assignment.id)}`,
        {
          method: 'PATCH',
          headers: buildApiHeaders(lang, activeRole, true),
          body: JSON.stringify({
            status: nextStatus,
            progress_pct: pct,
            student_note:
              studentNotesDraft[assignment.id] !== undefined
                ? studentNotesDraft[assignment.id]
                : assignment.student_note || undefined,
          }),
        },
      );
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast(
        'ok',
        nextStatus === 'completed'
          ? t('已标记该指派任务为完成', 'Marked assignment as completed')
          : t('已更新任务学习进度', 'Updated assignment progress'),
      );
      await fetchMyCurriculum();
      if (activeRole === 'mentor') {
        await fetchMentorAssignments();
      }
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('进度更新失败', 'Update failed'));
    } finally {
      setUpdatingAssignmentId(null);
    }
  };

  // Mentor multi-select toggling
  const toggleSelectForAssign = (course: CatalogCourse) => {
    setSelectedForAssign((prev) => {
      const next = { ...prev };
      if (next[course.id]) {
        delete next[course.id];
      } else {
        next[course.id] = course;
      }
      return next;
    });
  };

  const selectedAssignList = useMemo(
    () => Object.values(selectedForAssign),
    [selectedForAssign],
  );

  const openSingleAssignModal = (course: CatalogCourse) => {
    setSelectedForAssign((prev) => ({ ...prev, [course.id]: course }));
    setAssignModalOpen(true);
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = selectedAssignList.map((c) => c.id);
    if (ids.length === 0) {
      showToast('err', t('请至少选择一门课程', 'Select at least one course'));
      return;
    }
    if (!assignStudentId.trim()) {
      showToast('err', t('请输入学员 ID', 'Enter a student ID'));
      return;
    }
    setSubmittingAssign(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/assignments`, {
        method: 'POST',
        headers: buildApiHeaders(lang, 'mentor', true),
        body: JSON.stringify({
          student_id: assignStudentId.trim(),
          student_name: assignStudentName.trim() || assignStudentId.trim(),
          course_ids: ids,
          due_date: assignDueDate || undefined,
          mentor_note: assignNote.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast(
        'ok',
        t(
          `已向 ${assignStudentName.trim() || assignStudentId.trim()} 指派 ${ids.length} 门课程`,
          `Assigned ${ids.length} course(s) to ${assignStudentName.trim() || assignStudentId.trim()}`,
        ),
      );
      setAssignModalOpen(false);
      setSelectedForAssign({});
      setAssignNote('');
      await fetchMentorAssignments();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('指派课程失败', 'Assignment failed'));
    } finally {
      setSubmittingAssign(false);
    }
  };

  const resetFilters = () => {
    setSelectedPillar('all');
    setSelectedDept('all');
    setSelectedTrack('all');
    setSelectedDifficulty('all');
    setSelectedSource('all');
    setSearchInput('');
    setDebouncedQuery('');
    setPage(1);
  };

  const hasActiveFilters =
    selectedPillar !== 'all' ||
    selectedDept !== 'all' ||
    selectedTrack !== 'all' ||
    selectedDifficulty !== 'all' ||
    selectedSource !== 'all' ||
    Boolean(debouncedQuery);

  const totalPages = Math.max(1, Math.ceil(totalMatches / pageSize));

  const filteredMentorAssignments = useMemo(() => {
    if (mentorStatusFilter === 'all') return mentorAssignments;
    return mentorAssignments.filter((a) => a.status === mentorStatusFilter);
  }, [mentorAssignments, mentorStatusFilter]);

  const getCourseTitle = (c: CatalogCourse) => (isEn ? c.title_en || c.title_zh : c.title_zh || c.title_en);
  const getCourseSummary = (c: CatalogCourse) =>
    isEn ? c.summary_en || c.summary_zh : c.summary_zh || c.summary_en;

  return (
    <div className="ac-cat-root">
      <style>{`
        .ac-cat-root {
          color: var(--ink, #18181b);
          font-family: var(--font-sans);
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .ac-cat-header {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 18px 20px;
          box-shadow: var(--shadow);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .ac-cat-top-row {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }
        .ac-cat-title-wrap {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .ac-cat-eyebrow {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.04em;
          color: var(--ai-core-ink, #0b4951);
          background: var(--ai-core-wash, #eaf5f6);
          border: 1px solid var(--ai-core-edge, #a7d4d9);
          padding: 3px 10px;
          border-radius: 999px;
          width: fit-content;
        }
        .ac-cat-h1 {
          font-size: 22px;
          font-weight: 800;
          letter-spacing: -0.015em;
          margin: 0;
          color: var(--ink, #18181b);
        }
        .ac-cat-sub {
          font-size: 13px;
          color: var(--ink-2, #52525b);
          margin: 0;
        }
        .ac-cat-view-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }
        .ac-cat-seg {
          display: inline-flex;
          background: var(--paper-2, #f3efe8);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 10px;
          padding: 3px;
          gap: 3px;
        }
        .ac-cat-seg-btn {
          border: none;
          background: transparent;
          color: var(--ink-2, #52525b);
          font-size: 13px;
          font-weight: 600;
          padding: 7px 12px;
          border-radius: 8px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: all 140ms ease;
        }
        .ac-cat-seg-btn.active {
          background: var(--surface, #ffffff);
          color: var(--ink, #18181b);
          box-shadow: 0 1px 3px rgba(24, 24, 27, 0.08);
        }
        .ac-cat-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 780px) {
          .ac-cat-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .ac-cat-kpi {
          background: var(--paper, #faf8f5);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 10px;
          padding: 11px 14px;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .ac-cat-kpi-label {
          font-size: 12px;
          color: var(--ink-2, #52525b);
          font-weight: 600;
        }
        .ac-cat-kpi-val {
          font-size: 22px;
          font-weight: 800;
          font-family: var(--font-num);
          font-variant-numeric: tabular-nums;
          color: var(--ink, #18181b);
          line-height: 1.2;
        }
        .ac-cat-kpi-hint {
          font-size: 11px;
          color: var(--ink-3, #71717a);
        }
        .ac-cat-pillar-strip {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          align-items: center;
        }
        .ac-cat-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border-radius: 999px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .ac-cat-pill:hover {
          border-color: var(--rule-2, #cdc5b7);
          color: var(--ink, #18181b);
        }
        .ac-cat-pill.active {
          background: var(--ink, #18181b);
          border-color: var(--ink, #18181b);
          color: #ffffff;
        }
        .ac-cat-pill-count {
          font-family: var(--font-num);
          font-size: 11px;
          opacity: 0.85;
          background: rgba(24, 24, 27, 0.08);
          padding: 1px 6px;
          border-radius: 999px;
        }
        .ac-cat-pill.active .ac-cat-pill-count {
          background: rgba(255, 255, 255, 0.22);
          color: #ffffff;
        }
        .ac-cat-body {
          display: grid;
          grid-template-columns: 272px minmax(0, 1fr);
          gap: 16px;
          align-items: start;
        }
        @media (max-width: 960px) {
          .ac-cat-body {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .ac-cat-sidebar {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 14px;
          position: sticky;
          top: 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        @media (max-width: 960px) {
          .ac-cat-sidebar {
            position: static;
          }
        }
        .ac-cat-sidebar-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .ac-cat-sidebar-title {
          font-size: 13px;
          font-weight: 800;
          color: var(--ink, #18181b);
        }
        .ac-cat-dept-toggle {
          display: none;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          border-radius: 8px;
          padding: 4px 10px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        @media (max-width: 960px) {
          .ac-cat-dept-toggle {
            display: inline-flex;
            align-items: center;
            gap: 4px;
          }
          .ac-cat-dept-list.collapsed {
            display: none;
          }
        }
        .ac-cat-dept-list {
          display: flex;
          flex-direction: column;
          gap: 4px;
          max-height: 620px;
          overflow-y: auto;
        }
        .ac-cat-dept-btn {
          width: 100%;
          text-align: left;
          border: 1px solid transparent;
          background: transparent;
          border-radius: 9px;
          padding: 8px 10px;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
          cursor: pointer;
          transition: all 120ms ease;
          color: var(--ink-2, #52525b);
          font-size: 12.5px;
          line-height: 1.35;
        }
        .ac-cat-dept-btn:hover {
          background: var(--paper, #faf8f5);
          color: var(--ink, #18181b);
        }
        .ac-cat-dept-btn.active {
          background: var(--signal-20, #fff4ed);
          border-color: var(--signal-edge, #f3c8b2);
          color: var(--signal-ink, #a63c0e);
          font-weight: 700;
        }
        .ac-cat-dept-code {
          font-family: var(--font-mono);
          font-size: 11px;
          opacity: 0.78;
          display: block;
          margin-bottom: 1px;
        }
        .ac-cat-dept-count {
          font-family: var(--font-num);
          font-size: 11px;
          font-weight: 700;
          background: var(--paper-2, #f3efe8);
          color: var(--ink-2, #52525b);
          padding: 2px 7px;
          border-radius: 999px;
          flex: none;
        }
        .ac-cat-dept-btn.active .ac-cat-dept-count {
          background: var(--signal, #c84b15);
          color: #ffffff;
        }
        .ac-cat-main {
          display: flex;
          flex-direction: column;
          gap: 14px;
          min-width: 0;
        }
        .ac-cat-toolbar {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .ac-cat-search-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }
        .ac-cat-search-input {
          flex: 1 1 260px;
          min-height: 40px;
          padding: 8px 13px;
          border-radius: 10px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          font-size: 14px;
          color: var(--ink, #18181b);
        }
        .ac-cat-search-input:focus {
          outline: none;
          border-color: var(--signal, #c84b15);
          background: var(--surface, #ffffff);
          box-shadow: var(--focus-ring);
        }
        .ac-cat-filter-row {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: center;
          justify-content: space-between;
        }
        .ac-cat-filter-group {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .ac-cat-filter-label {
          font-size: 12px;
          font-weight: 700;
          color: var(--ink-3, #71717a);
          margin-right: 2px;
        }
        .ac-cat-chip {
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          border-radius: 8px;
          padding: 4px 9px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .ac-cat-chip.active {
          background: var(--ai-core, #0f5c66);
          border-color: var(--ai-core, #0f5c66);
          color: #ffffff;
        }
        .ac-cat-batch-bar {
          background: var(--signal-20, #fff4ed);
          border: 1px solid var(--signal-edge, #f3c8b2);
          border-radius: 12px;
          padding: 12px 15px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .ac-cat-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 1120px) {
          .ac-cat-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .ac-cat-card {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          transition: border-color 150ms ease, box-shadow 150ms ease;
        }
        .ac-cat-card:hover {
          border-color: var(--rule-2, #cdc5b7);
          box-shadow: var(--shadow);
        }
        .ac-cat-card.selected {
          border-color: var(--signal, #c84b15);
          box-shadow: 0 0 0 2px rgba(200, 75, 21, 0.14);
        }
        .ac-cat-card-meta {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .ac-cat-code {
          font-family: var(--font-mono);
          font-size: 11.5px;
          font-weight: 700;
          padding: 3px 8px;
          border-radius: 6px;
          background: var(--paper-2, #f3efe8);
          color: var(--ink, #18181b);
          border: 1px solid var(--rule, #e6e0d5);
        }
        .ac-cat-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11.5px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 999px;
          border: 1px solid transparent;
        }
        .ac-cat-license {
          background: var(--evidence-wash, #edf7f2);
          border-color: var(--evidence-edge, #b7dfc9);
          color: var(--evidence-ink, #146343);
        }
        .ac-cat-card-title {
          font-size: 15.5px;
          font-weight: 800;
          line-height: 1.35;
          color: var(--ink, #18181b);
          margin: 0;
          cursor: pointer;
        }
        .ac-cat-card-title:hover {
          color: var(--signal-ink, #a63c0e);
        }
        .ac-cat-card-summary {
          font-size: 13px;
          line-height: 1.55;
          color: var(--ink-2, #52525b);
          margin: 0;
        }
        .ac-cat-spec-line {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          align-items: center;
          font-size: 12px;
          color: var(--ink-3, #71717a);
        }
        .ac-cat-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          margin-top: auto;
          padding-top: 8px;
          border-top: 1px solid var(--rule, #e6e0d5);
        }
        .ac-cat-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 6px 11px;
          border-radius: 9px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--surface, #ffffff);
          color: var(--ink, #18181b);
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 130ms ease;
        }
        .ac-cat-btn:hover:not(:disabled) {
          background: var(--paper, #faf8f5);
          border-color: var(--ink-3, #71717a);
        }
        .ac-cat-btn:disabled {
          opacity: 0.52;
          cursor: not-allowed;
        }
        .ac-cat-btn-primary {
          background: var(--signal, #c84b15);
          border-color: var(--signal, #c84b15);
          color: #ffffff;
          font-weight: 700;
        }
        .ac-cat-btn-primary:hover:not(:disabled) {
          background: var(--signal-hover, #b03e0e);
          border-color: var(--signal-hover, #b03e0e);
          color: #ffffff;
        }
        .ac-cat-btn-teal {
          background: var(--ai-core-wash, #eaf5f6);
          border-color: var(--ai-core-edge, #a7d4d9);
          color: var(--ai-core-ink, #0b4951);
        }
        .ac-cat-btn-teal:hover:not(:disabled) {
          background: #dcf0f2;
        }
        .ac-cat-btn-green {
          background: var(--evidence-wash, #edf7f2);
          border-color: var(--evidence-edge, #b7dfc9);
          color: var(--evidence-ink, #146343);
        }
        .ac-cat-btn-green:hover:not(:disabled) {
          background: #dff2e8;
        }
        .ac-cat-pagination {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 12px;
          padding: 10px 14px;
          font-size: 13px;
        }
        .ac-cat-overlay {
          position: fixed;
          inset: 0;
          background: rgba(24, 24, 27, 0.42);
          z-index: 80;
          display: flex;
          justify-content: flex-end;
        }
        .ac-cat-modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(24, 24, 27, 0.46);
          z-index: 90;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .ac-cat-drawer {
          width: min(620px, 100vw);
          height: 100vh;
          background: var(--paper, #faf8f5);
          border-left: 1px solid var(--rule, #e6e0d5);
          overflow-y: auto;
          padding: 20px 22px 28px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          box-shadow: -8px 0 32px rgba(24, 24, 27, 0.16);
        }
        .ac-cat-modal {
          width: min(560px, 100%);
          max-height: 90vh;
          overflow-y: auto;
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 16px;
          padding: 20px 22px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          box-shadow: var(--shadow-md);
        }
        .ac-cat-section-card {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 12px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .ac-cat-toast {
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 120;
          padding: 11px 16px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 700;
          box-shadow: var(--shadow-md);
          border: 1px solid transparent;
        }
        .ac-cat-toast.ok {
          background: var(--evidence-wash, #edf7f2);
          border-color: var(--evidence-edge, #b7dfc9);
          color: var(--evidence-ink, #146343);
        }
        .ac-cat-toast.err {
          background: #fdebeb;
          border-color: #f1b5b7;
          color: #b4232a;
        }
        .ac-cat-table-wrap {
          overflow-x: auto;
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
        }
        .ac-cat-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }
        .ac-cat-table th,
        .ac-cat-table td {
          padding: 11px 13px;
          border-bottom: 1px solid var(--rule, #e6e0d5);
          text-align: left;
          vertical-align: top;
        }
        .ac-cat-table th {
          background: var(--paper, #faf8f5);
          font-size: 12px;
          font-weight: 700;
          color: var(--ink-2, #52525b);
        }
        .ac-cat-input {
          width: 100%;
          padding: 9px 11px;
          border-radius: 9px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          font-size: 13.5px;
          color: var(--ink, #18181b);
        }
        .ac-cat-input:focus {
          outline: none;
          border-color: var(--signal, #c84b15);
          background: var(--surface, #ffffff);
        }
      `}</style>

      {/* ==================== Header & KPI Strip ==================== */}
      <section className="ac-cat-header">
        <div className="ac-cat-top-row">
          <div className="ac-cat-title-wrap">
            <span className="ac-cat-eyebrow">
              <IconBook size={14} />
              {t('ArkheCamp 十二系七柱学术课程总库', 'ArkheCamp 12-Department · 7-Pillar Course Catalog')}
            </span>
            <h2 className="ac-cat-h1">
              {t('千课体系浏览器与选课指派中心', '1,000+ Course Catalog, Self-Enrollment & Mentor Assignment Hub')}
            </h2>
            <p className="ac-cat-sub">
              {t(
                '按 7 大课程柱与 12 个学科系检索全部官方与社区审核课程，支持学员自主选修与导师精准指派。',
                'Browse official and mentor-approved community courses across 7 pillars and 12 departments, with self-enrollment and mentor assignment tracking.',
              )}
            </p>
          </div>

          <div className="ac-cat-view-bar">
            {isDemoMode && (
              <div className="ac-cat-seg" role="group" aria-label={t('演示视角切换', 'Demo role switch')}>
                <button
                  type="button"
                  className={`ac-cat-seg-btn ${activeRole === 'student' ? 'active' : ''}`}
                  onClick={() => setActiveRole('student')}
                >
                  {t('学员视角', 'Student')}
                </button>
                <button
                  type="button"
                  className={`ac-cat-seg-btn ${activeRole === 'mentor' ? 'active' : ''}`}
                  onClick={() => setActiveRole('mentor')}
                >
                  {t('导师视角', 'Mentor')}
                </button>
              </div>
            )}

            <div className="ac-cat-seg" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'catalog'}
                className={`ac-cat-seg-btn ${activeView === 'catalog' ? 'active' : ''}`}
                onClick={() => setActiveView('catalog')}
              >
                <IconGrid size={14} />
                {t('课程总库', 'Catalog')}
              </button>

              {activeRole === 'student' ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'my_plan'}
                  className={`ac-cat-seg-btn ${activeView === 'my_plan' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveView('my_plan');
                    void fetchMyCurriculum();
                  }}
                >
                  <IconTarget size={14} />
                  {t('我的课表', 'My Learning Plan')}
                  <span className="ac-cat-pill-count">
                    {myCurriculum.assigned.length + myCurriculum.enrolled.length}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'mentor_assignments'}
                  className={`ac-cat-seg-btn ${activeView === 'mentor_assignments' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveView('mentor_assignments');
                    void fetchMentorAssignments();
                  }}
                >
                  <IconStage size={14} />
                  {t('指派任务表', 'Assigned Tasks')}
                  <span className="ac-cat-pill-count">{mentorAssignments.length}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="ac-cat-kpi-grid">
          <div className="ac-cat-kpi">
            <span className="ac-cat-kpi-label">{t('课程总容量', 'Total Courses')}</span>
            <span className="ac-cat-kpi-val">
              {loadingStats && !stats ? '...' : (stats?.total_courses ?? 1060).toLocaleString()}
            </span>
            <span className="ac-cat-kpi-hint">{t('12 学科系 · 7 课程柱', '12 Depts · 7 Pillars')}</span>
          </div>
          <div className="ac-cat-kpi">
            <span className="ac-cat-kpi-label">{t('官方标准课程', 'Official Courses')}</span>
            <span className="ac-cat-kpi-val">
              {loadingStats && !stats ? '...' : (stats?.official_count ?? 1060).toLocaleString()}
            </span>
            <span className="ac-cat-kpi-hint">{t('双绿标开源合规', 'Green SPDX Verified')}</span>
          </div>
          <div className="ac-cat-kpi">
            <span className="ac-cat-kpi-label">{t('社区审校上架', 'Community Published')}</span>
            <span className="ac-cat-kpi-val">
              {loadingStats && !stats ? '...' : (stats?.community_published_count ?? 0).toLocaleString()}
            </span>
            <span className="ac-cat-kpi-hint">{t('学员/导师上传入库', 'Learner & Mentor Uploads')}</span>
          </div>
          <div className="ac-cat-kpi">
            <span className="ac-cat-kpi-label">
              {activeRole === 'mentor'
                ? t('已派发学习任务', 'Mentor Assignments')
                : t('我的指派 / 自选', 'Assigned / Enrolled')}
            </span>
            <span className="ac-cat-kpi-val">
              {activeRole === 'mentor'
                ? mentorAssignments.length
                : `${myCurriculum.assigned.length} / ${myCurriculum.enrolled.length}`}
            </span>
            <span className="ac-cat-kpi-hint">
              {activeRole === 'mentor'
                ? t('支持跨柱批量指派', 'Batch assign across pillars')
                : t('指派必修与自选分开追踪', 'Tracked in separate tabs')}
            </span>
          </div>
        </div>

        {/* 7 Course Pillars Interactive Filter Strip */}
        <div className="ac-cat-pillar-strip" role="group" aria-label={t('课程柱筛选', 'Pillar filters')}>
          <button
            type="button"
            className={`ac-cat-pill ${selectedPillar === 'all' ? 'active' : ''}`}
            onClick={() => {
              setSelectedPillar('all');
              setPage(1);
              setActiveView('catalog');
            }}
          >
            {t('全部 7 柱', 'All 7 Pillars')}
            <span className="ac-cat-pill-count">{stats?.total_courses ?? totalMatches}</span>
          </button>
          {PILLARS.map((pillar) => {
            const count = stats?.by_pillar?.[pillar.id] ?? 0;
            const active = selectedPillar === pillar.id;
            return (
              <button
                key={pillar.id}
                type="button"
                className={`ac-cat-pill ${active ? 'active' : ''}`}
                style={
                  !active
                    ? { background: pillar.bg, borderColor: pillar.border, color: pillar.ink }
                    : undefined
                }
                onClick={() => {
                  setSelectedPillar(pillar.id);
                  setPage(1);
                  setActiveView('catalog');
                }}
              >
                <span>{pillar.code}</span>
                <span>{isEn ? pillar.en : pillar.zh}</span>
                <span className="ac-cat-pill-count">{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      {errorBanner && (
        <div
          style={{
            padding: '11px 14px',
            borderRadius: 10,
            background: '#fef6e7',
            border: '1px solid #efd097',
            color: '#8c5308',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            className="ac-cat-btn"
            onClick={() => {
              void fetchStats();
              void fetchCatalog();
            }}
          >
            <IconRefresh size={14} />
            {t('重试', 'Retry')}
          </button>
        </div>
      )}

      {/* ==================== VIEW 1: Course Catalog ==================== */}
      {activeView === 'catalog' && (
        <div className="ac-cat-body">
          {/* 12 Departments Sidebar */}
          <aside className="ac-cat-sidebar">
            <div className="ac-cat-sidebar-head">
              <span className="ac-cat-sidebar-title">
                {t('12 学科系目录', '12 Academic Departments')}
              </span>
              <button
                type="button"
                className="ac-cat-dept-toggle"
                onClick={() => setDeptDrawerOpen((v) => !v)}
              >
                {deptDrawerOpen ? t('收起', 'Hide') : t('展开', 'Show')}
                <IconChevronDown size={14} />
              </button>
            </div>

            <div className={`ac-cat-dept-list ${deptDrawerOpen ? '' : 'collapsed'}`}>
              <button
                type="button"
                className={`ac-cat-dept-btn ${selectedDept === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedDept('all');
                  setPage(1);
                }}
              >
                <div>
                  <span className="ac-cat-dept-code">ALL</span>
                  <span>{t('全部 12 个学科系', 'All 12 Departments')}</span>
                </div>
                <span className="ac-cat-dept-count">{stats?.total_courses ?? totalMatches}</span>
              </button>

              {DEPARTMENTS.map((dept) => {
                const count = stats?.by_department?.[dept.id] ?? 0;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    className={`ac-cat-dept-btn ${selectedDept === dept.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedDept(dept.id);
                      setPage(1);
                    }}
                  >
                    <div>
                      <span className="ac-cat-dept-code">{dept.id}</span>
                      <span>{isEn ? dept.en : dept.zh}</span>
                    </div>
                    <span className="ac-cat-dept-count">{count}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Main Search + Grid */}
          <div className="ac-cat-main">
            <div className="ac-cat-toolbar">
              <div className="ac-cat-search-row">
                <input
                  type="search"
                  className="ac-cat-search-input"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t(
                    '按课程编号、标题、知识点或标签搜索（如 KNW-02-001、注意力、MCP、定价）',
                    'Search by code, title, topic, or tag (e.g. KNW-02-001, attention, MCP, pricing)',
                  )}
                  aria-label={t('搜索课程', 'Search courses')}
                />
                {hasActiveFilters && (
                  <button type="button" className="ac-cat-btn" onClick={resetFilters}>
                    <IconClose size={14} />
                    {t('重置筛选', 'Reset')}
                  </button>
                )}
                <button
                  type="button"
                  className="ac-cat-btn"
                  onClick={() => {
                    void fetchStats();
                    void fetchCatalog();
                  }}
                >
                  <IconRefresh size={14} />
                  {t('刷新', 'Refresh')}
                </button>
              </div>

              <div className="ac-cat-filter-row">
                <div className="ac-cat-filter-group">
                  <span className="ac-cat-filter-label">{t('学段:', 'Track:')}</span>
                  {TRACK_OPTIONS.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      className={`ac-cat-chip ${selectedTrack === tr.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedTrack(tr.id);
                        setPage(1);
                      }}
                    >
                      {isEn ? tr.en : tr.zh}
                    </button>
                  ))}
                </div>

                <div className="ac-cat-filter-group">
                  <span className="ac-cat-filter-label">{t('难度:', 'Level:')}</span>
                  {['all', '1', '2', '3', '4', '5'].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      className={`ac-cat-chip ${selectedDifficulty === lv ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedDifficulty(lv);
                        setPage(1);
                      }}
                    >
                      {lv === 'all' ? t('全部', 'All') : `L${lv}`}
                    </button>
                  ))}
                </div>

                <div className="ac-cat-filter-group">
                  <span className="ac-cat-filter-label">{t('来源:', 'Source:')}</span>
                  {(
                    [
                      { id: 'all', zh: '全部', en: 'All' },
                      { id: 'official', zh: '官方标准库', en: 'Official' },
                      { id: 'community', zh: '社区上传', en: 'Community' },
                    ] as const
                  ).map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      className={`ac-cat-chip ${selectedSource === src.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedSource(src.id);
                        setPage(1);
                      }}
                    >
                      {isEn ? src.en : src.zh}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Mentor Multi-Select Assignment Bar */}
            {activeRole === 'mentor' && selectedAssignList.length > 0 && (
              <div className="ac-cat-batch-bar">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <strong style={{ fontSize: 13.5, color: 'var(--signal-ink, #a63c0e)' }}>
                    {t(
                      `已勾选 ${selectedAssignList.length} 门待指派课程`,
                      `${selectedAssignList.length} course(s) selected for assignment`,
                    )}
                  </strong>
                  <span style={{ fontSize: 12, color: 'var(--ink-2, #52525b)' }}>
                    {selectedAssignList
                      .slice(0, 5)
                      .map((c) => c.code)
                      .join(', ')}
                    {selectedAssignList.length > 5 ? ` +${selectedAssignList.length - 5}` : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="ac-cat-btn"
                    onClick={() => setSelectedForAssign({})}
                  >
                    {t('清空已选', 'Clear')}
                  </button>
                  <button
                    type="button"
                    className="ac-cat-btn ac-cat-btn-primary"
                    onClick={() => setAssignModalOpen(true)}
                  >
                    <IconPlus size={14} />
                    {t('指派给学员', 'Assign to Student')}
                  </button>
                </div>
              </div>
            )}

            {/* Results Counter */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12.5,
                color: 'var(--ink-2, #52525b)',
                padding: '0 2px',
              }}
            >
              <span>
                {loadingSearch
                  ? t('正在检索千课目录...', 'Searching course catalog...')
                  : t(
                      `共匹配 ${totalMatches.toLocaleString()} 门课程（第 ${page} / ${totalPages} 页）`,
                      `Matched ${totalMatches.toLocaleString()} courses (Page ${page} of ${totalPages})`,
                    )}
              </span>
              {selectedDept !== 'all' && DEPARTMENT_MAP[selectedDept] && (
                <span>
                  {selectedDept} · {isEn ? DEPARTMENT_MAP[selectedDept].en : DEPARTMENT_MAP[selectedDept].zh}
                </span>
              )}
            </div>

            {/* Course Cards Grid */}
            {courses.length === 0 && !loadingSearch ? (
              <div className="ac-cat-section-card" style={{ alignItems: 'center', padding: 36, textAlign: 'center' }}>
                <IconBook size={28} />
                <strong style={{ fontSize: 15 }}>
                  {t('当前筛选条件下暂无课程', 'No courses match the active filters')}
                </strong>
                <p style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
                  {t('尝试放宽关键词、学段或来源筛选条件。', 'Try clearing search keywords, track, or source filters.')}
                </p>
                {hasActiveFilters && (
                  <button type="button" className="ac-cat-btn ac-cat-btn-primary" onClick={resetFilters}>
                    {t('重置全部筛选', 'Reset All Filters')}
                  </button>
                )}
              </div>
            ) : (
              <div className="ac-cat-grid">
                {courses.map((course) => {
                  const pillar = PILLAR_MAP[course.pillar_type] || PILLARS[2];
                  const dept = DEPARTMENT_MAP[course.department_id];
                  const license = course.open_source_ref?.license || 'CC-BY-4.0';
                  const isGreen = GREEN_LICENSES.has(license);
                  const isEnrolled = enrolledCourseIds.has(course.id);
                  const isAssigned = assignedCourseIds.has(course.id);
                  const isSelected = Boolean(selectedForAssign[course.id]);
                  const title = getCourseTitle(course);
                  const summary = getCourseSummary(course);

                  return (
                    <article
                      key={course.id}
                      className={`ac-cat-card ${isSelected ? 'selected' : ''}`}
                    >
                      <div className="ac-cat-card-meta">
                        {activeRole === 'mentor' && (
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              cursor: 'pointer',
                              marginRight: 2,
                            }}
                            title={t('勾选以批量指派', 'Select for batch assignment')}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectForAssign(course)}
                              style={{ width: 16, height: 16, accentColor: '#c84b15', cursor: 'pointer' }}
                            />
                          </label>
                        )}
                        <span className="ac-cat-code">{course.code || course.id}</span>
                        <span
                          className="ac-cat-badge"
                          style={{
                            background: pillar.bg,
                            borderColor: pillar.border,
                            color: pillar.ink,
                          }}
                        >
                          {isEn ? pillar.en : pillar.zh}
                        </span>
                        <span
                          className="ac-cat-badge"
                          style={{
                            background: 'var(--paper, #faf8f5)',
                            borderColor: 'var(--rule, #e6e0d5)',
                            color: 'var(--ink-2, #52525b)',
                          }}
                        >
                          {course.department_id}
                        </span>
                        <span
                          className={`ac-cat-badge ${isGreen ? 'ac-cat-license' : ''}`}
                          style={
                            !isGreen
                              ? { background: '#fef6e7', borderColor: '#efd097', color: '#8c5308' }
                              : undefined
                          }
                        >
                          <IconShieldCheck size={12} />
                          {isGreen ? `GREEN: ${license}` : license}
                        </span>
                        {course.source === 'community' && (
                          <span
                            className="ac-cat-badge"
                            style={{
                              background: 'var(--caution-wash, #fef6e7)',
                              borderColor: 'var(--caution-edge, #efd097)',
                              color: 'var(--caution-ink, #8c5308)',
                            }}
                          >
                            {t('社区共创', 'Community')}
                          </span>
                        )}
                        {activeRole === 'student' && isAssigned && (
                          <span
                            className="ac-cat-badge"
                            style={{
                              background: 'var(--signal-20, #fff4ed)',
                              borderColor: 'var(--signal-edge, #f3c8b2)',
                              color: 'var(--signal-ink, #a63c0e)',
                            }}
                          >
                            {t('导师已指派', 'Assigned')}
                          </span>
                        )}
                      </div>

                      <h3
                        className="ac-cat-card-title"
                        onClick={() => void openCourseDetail(course)}
                      >
                        {title}
                      </h3>

                      <p className="ac-cat-card-summary">{summary}</p>

                      <div className="ac-cat-spec-line">
                        <span>
                          {dept ? (isEn ? dept.en : dept.zh) : course.department_id}
                        </span>
                        <span>·</span>
                        <span>
                          {(course.age_tracks || [])
                            .map((tr) => (isEn ? TRACK_SHORT[tr]?.en || tr : TRACK_SHORT[tr]?.zh || tr))
                            .join(' / ')}
                        </span>
                        <span>·</span>
                        <span className="num">{course.duration_minutes || 45} min</span>
                        <span>·</span>
                        <span>{formatDifficulty(course.difficulty, lang)}</span>
                      </div>

                      <div className="ac-cat-actions">
                        {activeRole === 'student' ? (
                          <button
                            type="button"
                            className={`ac-cat-btn ${isEnrolled ? 'ac-cat-btn-green' : 'ac-cat-btn-primary'}`}
                            disabled={mutatingCourseId === course.id}
                            onClick={() => void handleToggleEnroll(course)}
                          >
                            {isEnrolled ? <IconCheck size={14} /> : <IconPlus size={14} />}
                            {isEnrolled
                              ? t('已选 · 退选', 'Enrolled · Drop')
                              : t('加入我的选修课表', 'Enroll')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="ac-cat-btn ac-cat-btn-primary"
                            onClick={() => openSingleAssignModal(course)}
                          >
                            <IconPlus size={14} />
                            {t('指派给学员', 'Assign to Student')}
                          </button>
                        )}

                        <button
                          type="button"
                          className="ac-cat-btn"
                          onClick={() => void openCourseDetail(course)}
                        >
                          <IconDoc size={14} />
                          {t('大纲详情', 'Details')}
                        </button>

                        {onLaunchClassroom && (
                          <button
                            type="button"
                            className="ac-cat-btn ac-cat-btn-teal"
                            onClick={() =>
                              onLaunchClassroom(
                                course.linked_classroom_mode || 'lesson',
                                course.id,
                                title,
                              )
                            }
                          >
                            <IconSpark size={14} />
                            {t('沉浸课堂', 'Classroom')}
                          </button>
                        )}

                        {onOpenDeepTutor && (
                          <button
                            type="button"
                            className="ac-cat-btn"
                            onClick={() => onOpenDeepTutor(`${course.code} ${title}`)}
                          >
                            <IconCpu size={14} />
                            {t('DeepTutor 深挖', 'DeepTutor')}
                          </button>
                        )}

                        {course.linked_lab_id && onOpenLab && (
                          <button
                            type="button"
                            className="ac-cat-btn ac-cat-btn-green"
                            onClick={() => onOpenLab(course.linked_lab_id as string)}
                          >
                            <IconTool size={14} />
                            {t('进入实验室', 'Open Lab')}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {totalMatches > pageSize && (
              <div className="ac-cat-pagination">
                <span style={{ color: 'var(--ink-2, #52525b)' }}>
                  {t(
                    `第 ${(page - 1) * pageSize + 1} - ${Math.min(page * pageSize, totalMatches)} 门，共 ${totalMatches} 门`,
                    `Showing ${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, totalMatches)} of ${totalMatches}`,
                  )}
                </span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="ac-cat-btn"
                    disabled={page <= 1 || loadingSearch}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    {t('上一页', 'Prev')}
                  </button>
                  <span className="num" style={{ fontWeight: 700, padding: '0 6px' }}>
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="ac-cat-btn"
                    disabled={page >= totalPages || loadingSearch}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    {t('下一页', 'Next')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== VIEW 2: Student My Learning Plan ==================== */}
      {activeView === 'my_plan' && (
        <section className="ac-cat-section-card" style={{ padding: 18, gap: 14 }}>
          <div className="ac-cat-top-row" style={{ alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                {t('我的学习课表', 'My Learning Plan')}
              </h3>
              <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
                {t(
                  '将导师指派任务与自主选修课程清晰分栏管理，可直接切换完成进度并一键进入课堂或实验室。',
                  'Track mentor-assigned tasks separately from your self-enrolled courses and launch straight into classroom or lab practice.',
                )}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div className="ac-cat-seg">
                <button
                  type="button"
                  className={`ac-cat-seg-btn ${myPlanSubTab === 'assigned' ? 'active' : ''}`}
                  onClick={() => setMyPlanSubTab('assigned')}
                >
                  {t('导师指派任务', 'Assigned by Mentor')}
                  <span className="ac-cat-pill-count">{myCurriculum.assigned.length}</span>
                </button>
                <button
                  type="button"
                  className={`ac-cat-seg-btn ${myPlanSubTab === 'enrolled' ? 'active' : ''}`}
                  onClick={() => setMyPlanSubTab('enrolled')}
                >
                  {t('我的自选课表', 'Self-Enrolled')}
                  <span className="ac-cat-pill-count">{myCurriculum.enrolled.length}</span>
                </button>
              </div>
              <button type="button" className="ac-cat-btn" onClick={() => void fetchMyCurriculum()}>
                <IconRefresh size={14} />
                {t('刷新', 'Refresh')}
              </button>
            </div>
          </div>

          {loadingCurriculum && (
            <div style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
              {t('正在同步课表进度...', 'Syncing learning plan...')}
            </div>
          )}

          {myPlanSubTab === 'assigned' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {myCurriculum.assigned.length === 0 ? (
                <div
                  style={{
                    padding: 28,
                    textAlign: 'center',
                    borderRadius: 12,
                    background: 'var(--paper, #faf8f5)',
                    border: '1px dashed var(--rule-2, #cdc5b7)',
                    color: 'var(--ink-2, #52525b)',
                    fontSize: 13.5,
                  }}
                >
                  {t(
                    '当前暂无导师指派任务。可先在课程总库自主选修课程，或切换至导师视角体验批量指派。',
                    'No mentor assignments yet. Browse the catalog to self-enroll, or switch to Mentor view in demo mode to assign courses.',
                  )}
                </div>
              ) : (
                myCurriculum.assigned.map((item) => {
                  const course = item.course;
                  const pillar = course ? PILLAR_MAP[course.pillar_type] : undefined;
                  const title = course ? getCourseTitle(course) : item.course_id;
                  const isBusy = updatingAssignmentId === item.id;
                  const pct =
                    typeof item.progress_pct === 'number'
                      ? item.progress_pct
                      : item.status === 'completed'
                        ? 100
                        : item.status === 'in_progress'
                          ? 50
                          : 0;
                  const noteVal =
                    studentNotesDraft[item.id] !== undefined
                      ? studentNotesDraft[item.id]
                      : item.student_note || '';

                  return (
                    <div
                      key={item.id}
                      style={{
                        border: '1px solid var(--rule, #e6e0d5)',
                        borderRadius: 12,
                        padding: 15,
                        background: 'var(--paper, #faf8f5)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div className="ac-cat-card-meta">
                        <span className="ac-cat-code">{course?.code || item.course_id}</span>
                        {pillar && (
                          <span
                            className="ac-cat-badge"
                            style={{ background: pillar.bg, borderColor: pillar.border, color: pillar.ink }}
                          >
                            {isEn ? pillar.en : pillar.zh}
                          </span>
                        )}
                        <span
                          className="ac-cat-badge"
                          style={
                            item.status === 'completed'
                              ? {
                                  background: 'var(--evidence-wash, #edf7f2)',
                                  borderColor: 'var(--evidence-edge, #b7dfc9)',
                                  color: 'var(--evidence-ink, #146343)',
                                }
                              : item.status === 'in_progress'
                                ? {
                                    background: 'var(--ai-core-wash, #eaf5f6)',
                                    borderColor: 'var(--ai-core-edge, #a7d4d9)',
                                    color: 'var(--ai-core-ink, #0b4951)',
                                  }
                                : {
                                    background: 'var(--caution-wash, #fef6e7)',
                                    borderColor: 'var(--caution-edge, #efd097)',
                                    color: 'var(--caution-ink, #8c5308)',
                                  }
                          }
                        >
                          {item.status === 'completed'
                            ? t('已完成', 'Completed')
                            : item.status === 'in_progress'
                              ? t('进行中', 'In Progress')
                              : t('待开始', 'Assigned')}
                          {` · ${pct}%`}
                        </span>
                        {item.due_date && (
                          <span style={{ fontSize: 12, color: 'var(--ink-2, #52525b)' }}>
                            {t(`截止日期：${item.due_date}`, `Due: ${item.due_date}`)}
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: 15, fontWeight: 800 }}>{title}</div>

                      {item.mentor_note && (
                        <div
                          style={{
                            padding: '8px 11px',
                            borderRadius: 8,
                            background: 'var(--surface, #ffffff)',
                            borderLeft: '3px solid var(--signal, #c84b15)',
                            fontSize: 12.5,
                            color: 'var(--ink-2, #52525b)',
                          }}
                        >
                          <strong>{t('导师要求：', 'Mentor Note: ')}</strong>
                          {item.mentor_note}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <input
                          type="text"
                          className="ac-cat-input"
                          style={{ flex: '1 1 220px', background: 'var(--surface, #ffffff)' }}
                          value={noteVal}
                          onChange={(e) =>
                            setStudentNotesDraft((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder={t('记录本次实操结果或疑问...', 'Record your hands-on result or notes...')}
                        />
                        <button
                          type="button"
                          className="ac-cat-btn"
                          disabled={isBusy}
                          onClick={() => void handleUpdateAssignmentStatus(item, 'in_progress', 50)}
                        >
                          {t('标记进行中', 'In Progress')}
                        </button>
                        <button
                          type="button"
                          className="ac-cat-btn ac-cat-btn-green"
                          disabled={isBusy}
                          onClick={() =>
                            void handleUpdateAssignmentStatus(
                              item,
                              item.status === 'completed' ? 'in_progress' : 'completed',
                              item.status === 'completed' ? 60 : 100,
                            )
                          }
                        >
                          <IconCheck size={14} />
                          {item.status === 'completed'
                            ? t('恢复进行中', 'Reopen')
                            : t('标记完成', 'Complete')}
                        </button>
                        {course && onLaunchClassroom && (
                          <button
                            type="button"
                            className="ac-cat-btn ac-cat-btn-teal"
                            onClick={() =>
                              onLaunchClassroom(
                                course.linked_classroom_mode || 'lesson',
                                course.id,
                                title,
                              )
                            }
                          >
                            <IconSpark size={14} />
                            {t('进入沉浸课堂', 'Classroom')}
                          </button>
                        )}
                        {course?.linked_lab_id && onOpenLab && (
                          <button
                            type="button"
                            className="ac-cat-btn"
                            onClick={() => onOpenLab(course.linked_lab_id as string)}
                          >
                            <IconTool size={14} />
                            {t('实验室', 'Lab')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {myPlanSubTab === 'enrolled' && (
            <div className="ac-cat-grid">
              {myCurriculum.enrolled.length === 0 ? (
                <div
                  style={{
                    gridColumn: '1 / -1',
                    padding: 28,
                    textAlign: 'center',
                    borderRadius: 12,
                    background: 'var(--paper, #faf8f5)',
                    border: '1px dashed var(--rule-2, #cdc5b7)',
                    color: 'var(--ink-2, #52525b)',
                    fontSize: 13.5,
                  }}
                >
                  {t('暂未添加自选课程。返回课程总库点击「加入我的选修课表」即可开始。', 'No self-enrolled courses yet. Browse the catalog and click Enroll.')}
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="ac-cat-btn ac-cat-btn-primary"
                      onClick={() => setActiveView('catalog')}
                    >
                      {t('去逛千课总库', 'Browse Catalog')}
                    </button>
                  </div>
                </div>
              ) : (
                myCurriculum.enrolled.map((enr) => {
                  const course = enr.course;
                  const courseId = enr.course_id || course?.id || '';
                  const pillar = course ? PILLAR_MAP[course.pillar_type] : undefined;
                  const title = course ? getCourseTitle(course) : courseId;
                  return (
                    <article key={courseId} className="ac-cat-card">
                      <div className="ac-cat-card-meta">
                        <span className="ac-cat-code">{course?.code || courseId}</span>
                        {pillar && (
                          <span
                            className="ac-cat-badge"
                            style={{ background: pillar.bg, borderColor: pillar.border, color: pillar.ink }}
                          >
                            {isEn ? pillar.en : pillar.zh}
                          </span>
                        )}
                      </div>
                      <h4
                        className="ac-cat-card-title"
                        onClick={() => course && void openCourseDetail(course)}
                      >
                        {title}
                      </h4>
                      {course && <p className="ac-cat-card-summary">{getCourseSummary(course)}</p>}
                      <div className="ac-cat-actions">
                        {course && onLaunchClassroom && (
                          <button
                            type="button"
                            className="ac-cat-btn ac-cat-btn-teal"
                            onClick={() =>
                              onLaunchClassroom(
                                course.linked_classroom_mode || 'lesson',
                                course.id,
                                title,
                              )
                            }
                          >
                            <IconSpark size={14} />
                            {t('沉浸课堂', 'Classroom')}
                          </button>
                        )}
                        {course && onOpenDeepTutor && (
                          <button
                            type="button"
                            className="ac-cat-btn"
                            onClick={() => onOpenDeepTutor(`${course.code} ${title}`)}
                          >
                            <IconCpu size={14} />
                            DeepTutor
                          </button>
                        )}
                        {course?.linked_lab_id && onOpenLab && (
                          <button
                            type="button"
                            className="ac-cat-btn ac-cat-btn-green"
                            onClick={() => onOpenLab(course.linked_lab_id as string)}
                          >
                            <IconTool size={14} />
                            {t('实验室', 'Lab')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="ac-cat-btn"
                          disabled={mutatingCourseId === courseId}
                          onClick={() =>
                            void handleToggleEnroll(
                              course || {
                                id: courseId,
                                code: courseId,
                                pillar_type: 'elective',
                                department_id: 'DEPT-01',
                                title_zh: courseId,
                                title_en: courseId,
                                summary_zh: '',
                                summary_en: '',
                                age_tracks: [],
                                difficulty: 2,
                                duration_minutes: 45,
                              },
                            )
                          }
                        >
                          {t('移出课表', 'Drop')}
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}
        </section>
      )}

      {/* ==================== VIEW 3: Mentor Assignments Table ==================== */}
      {activeView === 'mentor_assignments' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="ac-cat-section-card">
            <div className="ac-cat-top-row" style={{ alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                  {t('导师指派任务追踪台', 'Mentor Course Assignments Tracker')}
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
                  {t(
                    '实时查看所有指派给学员的必修课、前沿知识课、拓展课与实验课的完成状态。',
                    'Track completion status across core, frontier, cross-disciplinary, and lab courses assigned to learners.',
                  )}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {(['all', 'assigned', 'in_progress', 'completed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`ac-cat-chip ${mentorStatusFilter === st ? 'active' : ''}`}
                    onClick={() => setMentorStatusFilter(st)}
                  >
                    {st === 'all'
                      ? t('全部', 'All')
                      : st === 'assigned'
                        ? t('待开始', 'Assigned')
                        : st === 'in_progress'
                          ? t('进行中', 'In Progress')
                          : t('已完成', 'Completed')}
                  </button>
                ))}
                <button
                  type="button"
                  className="ac-cat-btn ac-cat-btn-primary"
                  onClick={() => setActiveView('catalog')}
                >
                  <IconPlus size={14} />
                  {t('去课程库勾选指派', 'Pick Courses to Assign')}
                </button>
                <button
                  type="button"
                  className="ac-cat-btn"
                  onClick={() => void fetchMentorAssignments()}
                >
                  <IconRefresh size={14} />
                </button>
              </div>
            </div>
          </div>

          <div className="ac-cat-table-wrap">
            <table className="ac-cat-table">
              <thead>
                <tr>
                  <th>{t('学员', 'Student')}</th>
                  <th>{t('课程编号与名称', 'Course')}</th>
                  <th>{t('柱类别', 'Pillar')}</th>
                  <th>{t('截止日期', 'Due Date')}</th>
                  <th>{t('状态与进度', 'Status & Progress')}</th>
                  <th>{t('导师备注 / 学员反馈', 'Notes')}</th>
                </tr>
              </thead>
              <tbody>
                {loadingMentorAssignments && filteredMentorAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ink-2, #52525b)' }}>
                      {t('正在加载指派记录...', 'Loading assignments...')}
                    </td>
                  </tr>
                ) : filteredMentorAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--ink-2, #52525b)' }}>
                      {t(
                        '暂无匹配的指派记录。请在课程总库勾选课程并点击「指派给学员」。',
                        'No matching assignments yet. Select courses in the catalog to assign them to learners.',
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredMentorAssignments.map((row) => {
                    const pillar = row.course ? PILLAR_MAP[row.course.pillar_type] : undefined;
                    return (
                      <tr key={row.id}>
                        <td>
                          <strong>{row.student_name || row.student_id}</strong>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-3, #71717a)', fontFamily: 'var(--font-mono)' }}>
                            {row.student_id}
                          </div>
                        </td>
                        <td>
                          <span className="ac-cat-code">{row.course?.code || row.course_id}</span>
                          <div style={{ marginTop: 4, fontWeight: 700 }}>
                            {row.course ? getCourseTitle(row.course) : row.course_id}
                          </div>
                        </td>
                        <td>
                          {pillar ? (
                            <span
                              className="ac-cat-badge"
                              style={{ background: pillar.bg, borderColor: pillar.border, color: pillar.ink }}
                            >
                              {isEn ? pillar.en : pillar.zh}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="num">{row.due_date || '-'}</td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <span
                              className="ac-cat-badge"
                              style={{
                                width: 'fit-content',
                                background:
                                  row.status === 'completed'
                                    ? 'var(--evidence-wash, #edf7f2)'
                                    : row.status === 'in_progress'
                                      ? 'var(--ai-core-wash, #eaf5f6)'
                                      : 'var(--caution-wash, #fef6e7)',
                                borderColor:
                                  row.status === 'completed'
                                    ? 'var(--evidence-edge, #b7dfc9)'
                                    : row.status === 'in_progress'
                                      ? 'var(--ai-core-edge, #a7d4d9)'
                                      : 'var(--caution-edge, #efd097)',
                                color:
                                  row.status === 'completed'
                                    ? 'var(--evidence-ink, #146343)'
                                    : row.status === 'in_progress'
                                      ? 'var(--ai-core-ink, #0b4951)'
                                      : 'var(--caution-ink, #8c5308)',
                              }}
                            >
                              {row.status === 'completed'
                                ? t('已完成', 'Completed')
                                : row.status === 'in_progress'
                                  ? t('进行中', 'In Progress')
                                  : t('待开始', 'Assigned')}
                              {` (${row.progress_pct ?? (row.status === 'completed' ? 100 : 0)}%)`}
                            </span>
                            <div
                              style={{
                                width: 110,
                                height: 6,
                                borderRadius: 999,
                                background: 'var(--paper-3, #ebe5db)',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: `${Math.min(100, Math.max(0, row.progress_pct ?? (row.status === 'completed' ? 100 : 0)))}%`,
                                  height: '100%',
                                  background:
                                    row.status === 'completed'
                                      ? 'var(--evidence, #1b7f56)'
                                      : 'var(--ai-core, #0f5c66)',
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td style={{ maxWidth: 260 }}>
                          {row.mentor_note && (
                            <div style={{ fontSize: 12.5, color: 'var(--ink, #18181b)' }}>
                              <strong>{t('导师：', 'Mentor: ')}</strong>
                              {row.mentor_note}
                            </div>
                          )}
                          {row.student_note && (
                            <div style={{ fontSize: 12.5, color: 'var(--ink-2, #52525b)', marginTop: 3 }}>
                              <strong>{t('学员：', 'Learner: ')}</strong>
                              {row.student_note}
                            </div>
                          )}
                          {!row.mentor_note && !row.student_note && '-'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ==================== Course Detail Drawer ==================== */}
      {detailCourse && (
        <div
          className="ac-cat-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailCourse(null)}
        >
          <div className="ac-cat-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span className="ac-cat-code">{detailCourse.code || detailCourse.id}</span>
                {PILLAR_MAP[detailCourse.pillar_type] && (
                  <span
                    className="ac-cat-badge"
                    style={{
                      background: PILLAR_MAP[detailCourse.pillar_type].bg,
                      borderColor: PILLAR_MAP[detailCourse.pillar_type].border,
                      color: PILLAR_MAP[detailCourse.pillar_type].ink,
                    }}
                  >
                    {isEn
                      ? PILLAR_MAP[detailCourse.pillar_type].en
                      : PILLAR_MAP[detailCourse.pillar_type].zh}
                  </span>
                )}
                <span className="ac-cat-badge ac-cat-license">
                  <IconShieldCheck size={12} />
                  {`GREEN: ${detailCourse.open_source_ref?.license || 'CC-BY-4.0'}`}
                </span>
              </div>
              <button
                type="button"
                className="ac-cat-btn"
                onClick={() => setDetailCourse(null)}
                aria-label={t('关闭详情', 'Close detail')}
              >
                <IconClose size={15} />
              </button>
            </div>

            <div>
              <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, lineHeight: 1.3 }}>
                {getCourseTitle(detailCourse)}
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink-3, #71717a)' }}>
                {isEn ? detailCourse.title_zh : detailCourse.title_en}
              </p>
              {loadingDetail && (
                <span style={{ fontSize: 12, color: 'var(--ink-3, #71717a)' }}>
                  {t('正在加载完整教案字段...', 'Loading full syllabus...')}
                </span>
              )}
            </div>

            <div className="ac-cat-section-card">
              <strong style={{ fontSize: 13 }}>{t('课程导读', 'Course Summary')}</strong>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: 'var(--ink-2, #52525b)' }}>
                {getCourseSummary(detailCourse)}
              </p>
              <div className="ac-cat-spec-line">
                <span>
                  {detailCourse.department_id} ·{' '}
                  {DEPARTMENT_MAP[detailCourse.department_id]
                    ? isEn
                      ? DEPARTMENT_MAP[detailCourse.department_id].en
                      : DEPARTMENT_MAP[detailCourse.department_id].zh
                    : ''}
                </span>
                <span>·</span>
                <span className="num">{detailCourse.duration_minutes || 45} min</span>
                <span>·</span>
                <span>{formatDifficulty(detailCourse.difficulty, lang)}</span>
              </div>
            </div>

            {detailCourse.video_url && (
              <div className="ac-cat-section-card">
                <strong style={{ fontSize: 13 }}>{t('课程视频预览', 'Course Video Preview')}</strong>
                <video
                  controls
                  preload="metadata"
                  src={resolveMediaUrl(detailCourse.video_url)}
                  style={{ width: '100%', borderRadius: 10, background: '#18181b', maxHeight: 280 }}
                />
              </div>
            )}

            {/* Matching Transformer Kingdom Interactive Mini-Game Banner */}
            {matchedTkWorld !== null && (
              <div
                className="ac-cat-section-card"
                data-testid="catalog-detail-tk-banner"
                style={{
                  borderColor: 'var(--ai-core-edge, #a7d4d9)',
                  background:
                    'linear-gradient(135deg, var(--ai-core-wash, #eaf5f6) 0%, var(--surface, #ffffff) 100%)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    className="ac-cat-badge"
                    style={{
                      background: 'var(--surface, #ffffff)',
                      borderColor: 'var(--ai-core-edge, #a7d4d9)',
                      color: 'var(--ai-core-ink, #0b4951)',
                    }}
                  >
                    <IconSpark size={12} />
                    {t('对应知识小游戏', 'Matching Knowledge Mini-Game')}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ai-core-ink, #0b4951)', fontWeight: 700 }}>
                    {matchedTkMeta
                      ? isEn
                        ? matchedTkMeta.titleEn
                        : matchedTkMeta.titleZh
                      : t('5 大世界全景地图', '5-World Overworld')}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--ink-2, #52525b)' }}>
                  {matchedTkMeta
                    ? isEn
                      ? `Practice ${matchedTkMeta.conceptEn} directly inside Transformer Kingdom without leaving the course catalog.`
                      : `结合本课知识点，在互动关卡中上手演练「${matchedTkMeta.conceptZh}」，无需离开课程目录。`
                    : t(
                        '结合本课主题，进入《Transformer 王国大冒险》5 大世界全景图动手拆解完整链路。',
                        'Explore the full 5-world Transformer Kingdom interactive map directly from this course.',
                      )}
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="ac-cat-btn ac-cat-btn-teal"
                    data-testid="catalog-detail-tk-launch-btn"
                    onClick={() => {
                      setTkInitialWorld(matchedTkWorld);
                      setTkModalOpen(true);
                    }}
                  >
                    <IconSpark size={14} />
                    {matchedTkWorld >= 1
                      ? t(
                          `进入《Transformer 王国大冒险》World ${matchedTkWorld} 实操巩固`,
                          `Play Transformer Kingdom World ${matchedTkWorld}`,
                        )
                      : t(
                          '进入《Transformer 王国大冒险》5 大世界实操巩固',
                          'Play Transformer Kingdom (5 Worlds)',
                        )}
                  </button>
                  <button
                    type="button"
                    className="ac-cat-btn"
                    data-testid="catalog-detail-sh-launch-btn"
                    onClick={() => setShModalOpen(true)}
                    style={{
                      borderColor: '#e5b37c',
                      background: '#fff7ed',
                      color: '#9a3412',
                    }}
                    title={t(
                      '3-5 分钟 3D Three.js 完整前向传播冒险：字堡位置编码、自注意力、FFN、残差、叠层与星环预测',
                      '3-5 min 3D Three.js end-to-end forward pass: positional word-castles, self-attention, FFN boiler, residuals, layer stacking, and star-ring Softmax',
                    )}
                  >
                    <IconSpark size={14} />
                    {t('启动《星火字堡 3D》全链路', 'Play Spark Hearth 3D')}
                  </button>
                </div>
              </div>
            )}

            {/* Learning Outcomes */}
            {((isEn ? detailCourse.learning_outcomes_en : detailCourse.learning_outcomes_zh) || []).length > 0 && (
              <div className="ac-cat-section-card">
                <strong style={{ fontSize: 13 }}>{t('学习产出目标', 'Learning Outcomes')}</strong>
                <ul style={{ margin: 0, paddingLeft: 18, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {((isEn ? detailCourse.learning_outcomes_en : detailCourse.learning_outcomes_zh) || []).map(
                    (out, idx) => (
                      <li key={idx} style={{ fontSize: 13.5, color: 'var(--ink-2, #52525b)' }}>
                        {out}
                      </li>
                    ),
                  )}
                </ul>
              </div>
            )}

            {/* Hands-On Task & Verification Check */}
            {(detailCourse.hands_on_task_zh || detailCourse.hands_on_task_en) && (
              <div
                className="ac-cat-section-card"
                style={{ borderColor: 'var(--ai-core-edge, #a7d4d9)', background: 'var(--ai-core-wash, #eaf5f6)' }}
              >
                <strong style={{ fontSize: 13, color: 'var(--ai-core-ink, #0b4951)' }}>
                  {t('动手实践任务', 'Hands-On Task')}
                </strong>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: 'var(--ink, #18181b)' }}>
                  {isEn
                    ? detailCourse.hands_on_task_en || detailCourse.hands_on_task_zh
                    : detailCourse.hands_on_task_zh || detailCourse.hands_on_task_en}
                </p>
              </div>
            )}

            {(detailCourse.verification_check_zh || detailCourse.verification_check_en) && (
              <div
                className="ac-cat-section-card"
                style={{ borderColor: 'var(--evidence-edge, #b7dfc9)', background: 'var(--evidence-wash, #edf7f2)' }}
              >
                <strong style={{ fontSize: 13, color: 'var(--evidence-ink, #146343)' }}>
                  {t('可验收检查点', 'Verification Check')}
                </strong>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: 'var(--ink, #18181b)' }}>
                  {isEn
                    ? detailCourse.verification_check_en || detailCourse.verification_check_zh
                    : detailCourse.verification_check_zh || detailCourse.verification_check_en}
                </p>
              </div>
            )}

            {/* Prerequisites */}
            {detailCourse.prerequisites && detailCourse.prerequisites.length > 0 && (
              <div className="ac-cat-section-card">
                <strong style={{ fontSize: 13 }}>{t('先修建议', 'Prerequisites')}</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {detailCourse.prerequisites.map((pre) => (
                    <button
                      key={pre}
                      type="button"
                      className="ac-cat-code"
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setSearchInput(pre);
                        setDebouncedQuery(pre);
                        setPage(1);
                        setDetailCourse(null);
                        setActiveView('catalog');
                      }}
                    >
                      {pre}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Open Source Ref */}
            {detailCourse.open_source_ref && (
              <div className="ac-cat-section-card">
                <strong style={{ fontSize: 13 }}>{t('开源协议与合规溯源', 'Open-Source License Attribution')}</strong>
                <div style={{ fontSize: 13, color: 'var(--ink-2, #52525b)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div>
                    <strong>{detailCourse.open_source_ref.source}</strong> ·{' '}
                    <span style={{ color: 'var(--evidence-ink, #146343)', fontWeight: 700 }}>
                      {detailCourse.open_source_ref.license}
                    </span>
                  </div>
                  {detailCourse.open_source_ref.adaptation_note && (
                    <div>{detailCourse.open_source_ref.adaptation_note}</div>
                  )}
                  {detailCourse.open_source_ref.url && (
                    <a
                      href={detailCourse.open_source_ref.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        color: 'var(--ai-core-ink, #0b4951)',
                        fontWeight: 600,
                      }}
                    >
                      {detailCourse.open_source_ref.url}
                      <IconExternal size={13} />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* External Further Reading (Link-Only) */}
            {detailCourse.external_further_reading && detailCourse.external_further_reading.length > 0 && (
              <div className="ac-cat-section-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{t('延伸阅读参考', 'External Further Reading')}</strong>
                  <span
                    className="ac-cat-badge"
                    style={{
                      background: 'var(--paper-2, #f3efe8)',
                      borderColor: 'var(--rule-2, #cdc5b7)',
                      color: 'var(--ink-2, #52525b)',
                    }}
                  >
                    {t('仅外链 · Link-Only', 'Link-Only')}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {detailCourse.external_further_reading.map((refItem, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '9px 11px',
                        borderRadius: 9,
                        background: 'var(--paper, #faf8f5)',
                        border: '1px solid var(--rule, #e6e0d5)',
                      }}
                    >
                      <a
                        href={refItem.url}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 13,
                          fontWeight: 700,
                          color: 'var(--ink, #18181b)',
                        }}
                      >
                        {refItem.title}
                        <IconExternal size={13} />
                      </a>
                      <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--ink-2, #52525b)' }}>
                        {refItem.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Drawer Actions */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 6 }}>
              {activeRole === 'student' ? (
                <button
                  type="button"
                  className={`ac-cat-btn ${enrolledCourseIds.has(detailCourse.id) ? 'ac-cat-btn-green' : 'ac-cat-btn-primary'}`}
                  onClick={() => void handleToggleEnroll(detailCourse)}
                >
                  {enrolledCourseIds.has(detailCourse.id)
                    ? t('已在自选课表 · 点击退选', 'Enrolled · Drop')
                    : t('加入我的选修课表', 'Enroll in My Plan')}
                </button>
              ) : (
                <button
                  type="button"
                  className="ac-cat-btn ac-cat-btn-primary"
                  onClick={() => {
                    openSingleAssignModal(detailCourse);
                    setDetailCourse(null);
                  }}
                >
                  <IconPlus size={14} />
                  {t('指派给学员', 'Assign to Student')}
                </button>
              )}

              {onLaunchClassroom && (
                <button
                  type="button"
                  className="ac-cat-btn ac-cat-btn-teal"
                  onClick={() =>
                    onLaunchClassroom(
                      detailCourse.linked_classroom_mode || 'lesson',
                      detailCourse.id,
                      getCourseTitle(detailCourse),
                    )
                  }
                >
                  <IconSpark size={14} />
                  {t('进入沉浸课堂', 'Launch Classroom')}
                </button>
              )}

              {onOpenDeepTutor && (
                <button
                  type="button"
                  className="ac-cat-btn"
                  onClick={() => onOpenDeepTutor(`${detailCourse.code} ${getCourseTitle(detailCourse)}`)}
                >
                  <IconCpu size={14} />
                  {t('DeepTutor 深挖', 'DeepTutor Deep Dive')}
                </button>
              )}

              {detailCourse.linked_lab_id && onOpenLab && (
                <button
                  type="button"
                  className="ac-cat-btn ac-cat-btn-green"
                  onClick={() => onOpenLab(detailCourse.linked_lab_id as string)}
                >
                  <IconTool size={14} />
                  {LAB_LABELS[detailCourse.linked_lab_id]
                    ? isEn
                      ? LAB_LABELS[detailCourse.linked_lab_id].en
                      : LAB_LABELS[detailCourse.linked_lab_id].zh
                    : t('进入实验室', 'Open Lab')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== Mentor Assign Modal ==================== */}
      {assignModalOpen && (
        <div
          className="ac-cat-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setAssignModalOpen(false)}
        >
          <form
            className="ac-cat-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleSubmitAssignment(e)}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                {t('指派课程任务给学员', 'Assign Courses to Learner')}
              </h3>
              <button type="button" className="ac-cat-btn" onClick={() => setAssignModalOpen(false)}>
                <IconClose size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-2, #52525b)' }}>
                {t(`已选课程 (${selectedAssignList.length})`, `Selected Courses (${selectedAssignList.length})`)}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {selectedAssignList.map((c) => (
                  <span
                    key={c.id}
                    className="ac-cat-badge"
                    style={{
                      background: 'var(--paper, #faf8f5)',
                      borderColor: 'var(--rule-2, #cdc5b7)',
                      color: 'var(--ink, #18181b)',
                      padding: '4px 9px',
                    }}
                  >
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{c.code}</span>
                    <span>{getCourseTitle(c).slice(0, 22)}</span>
                    <button
                      type="button"
                      onClick={() => toggleSelectForAssign(c)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        padding: 0,
                        display: 'inline-flex',
                      }}
                      aria-label="Remove"
                    >
                      <IconClose size={12} />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('学员 ID *', 'Student ID *')}</span>
                <input
                  type="text"
                  className="ac-cat-input"
                  value={assignStudentId}
                  onChange={(e) => setAssignStudentId(e.target.value)}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('学员姓名', 'Student Name')}</span>
                <input
                  type="text"
                  className="ac-cat-input"
                  value={assignStudentName}
                  onChange={(e) => setAssignStudentName(e.target.value)}
                />
              </label>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 700 }}>
              <span>{t('建议完成日期', 'Due Date')}</span>
              <input
                type="date"
                className="ac-cat-input"
                value={assignDueDate}
                onChange={(e) => setAssignDueDate(e.target.value)}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 700 }}>
              <span>{t('导师指导备注', 'Mentor Guidance Note')}</span>
              <textarea
                rows={3}
                className="ac-cat-input"
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                placeholder={t(
                  '例如：先完成注意力实验室的 3 组对照实验，并在课表备注写下你的观察结论。',
                  'Example: Run the 3 attention scaling trials in the lab and write your causal observation in the task note.',
                )}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                className="ac-cat-btn"
                onClick={() => setAssignModalOpen(false)}
              >
                {t('取消', 'Cancel')}
              </button>
              <button
                type="submit"
                className="ac-cat-btn ac-cat-btn-primary"
                disabled={submittingAssign || selectedAssignList.length === 0}
              >
                <IconCheck size={14} />
                {submittingAssign ? t('正在派发...', 'Assigning...') : t('确认指派', 'Confirm Assignment')}
              </button>
            </div>
          </form>
        </div>
      )}

      {toastMsg && (
        <div className={`ac-cat-toast ${toastMsg.kind}`} role="status">
          {toastMsg.text}
        </div>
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

export default CatalogBrowserPanel;
