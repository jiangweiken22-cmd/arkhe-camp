import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pb, TUTOR_API_URL } from '@/services/pb';
import {
  IconBook,
  IconChat,
  IconCheck,
  IconClose,
  IconDoc,
  IconExternal,
  IconPlus,
  IconRefresh,
  IconSend,
  IconShieldCheck,
  IconSpark,
  IconStage,
  IconTarget,
} from '@/components/Icons';

// ==================== Props & Data Contracts ====================

export interface CommunityHubPageProps {
  lang: 'zh' | 'en';
  role?: 'student' | 'mentor';
  userId?: string;
  userName?: string;
  onOpenCourse?: (courseId: string) => void;
}

type CommunityTab = 'squads' | 'notes' | 'extra_chapter' | 'qa_leaderboard';

type PillarId =
  | 'core_required'
  | 'elective'
  | 'knowledge_frontier'
  | 'cross_disciplinary'
  | 'case_seminar'
  | 'structured_debate'
  | 'lab_practicum';

interface SquadCheckinItem {
  id: string;
  user_id?: string;
  name?: string;
  user_name?: string;
  author_name?: string;
  day_no: number;
  note: string;
  artifact_url?: string | null;
  course_id?: string | null;
  created_at?: string;
}

interface StudySquad {
  id: string;
  title_zh: string;
  title_en?: string;
  pillar_type: PillarId | string;
  department_id?: string;
  target_course_ids: string[];
  duration_days: number;
  current_day?: number;
  goal_zh?: string;
  goal_en?: string;
  members?: Array<string | { user_id?: string; id?: string; name?: string }>;
  member_count?: number;
  checkins?: SquadCheckinItem[];
  checkin_count?: number;
  progress_pct?: number;
  leader_name?: string;
  created_at?: string;
}

interface CommunityComment {
  id: string;
  author_id?: string;
  author_name?: string;
  author_role?: string;
  body?: string;
  content?: string;
  mentor_verified?: boolean;
  created_at?: string;
}

interface CommunityPost {
  id: string;
  post_type?: 'checkin_note' | 'extra_chapter_pr' | 'qa_help' | string;
  type?: 'checkin_note' | 'extra_chapter_pr' | 'qa_help' | string;
  title?: string;
  title_zh?: string;
  title_en?: string;
  body_md?: string;
  content?: string;
  pillar_type?: PillarId | string;
  department_id?: string;
  course_id?: string | null;
  author_id?: string;
  author_name?: string;
  author_role?: string;
  tags?: string[];
  artifact_url?: string | null;
  license?: string;
  dco_signed?: boolean;
  proposal_kind?: string;
  mentor_verified?: boolean;
  repro_lines?: {
    goal?: string;
    command_or_step?: string;
    observed_vs_expected?: string;
    minimal_repro?: string;
  };
  repro_fields?: {
    context?: string;
    expected?: string;
    actual?: string;
    tried?: string;
  };
  likes?: number | string[];
  liked_by?: string[];
  comments?: CommunityComment[];
  created_at?: string;
}

interface CommunityBadgeItem {
  id?: string;
  label_zh?: string;
  label_en?: string;
}

interface ContributorRow {
  user_id: string;
  name: string;
  role?: string;
  checkins: number;
  notes?: number;
  extra_chapters: number;
  helpful_answers: number;
  uploaded_courses: number;
  points: number;
  badges?: Array<string | CommunityBadgeItem>;
}

interface LeaderboardResponse {
  contributors: ContributorRow[];
  stats?: {
    total_squads: number;
    total_posts: number;
    total_checkins: number;
    total_extra_chapters: number;
  };
}

// ==================== Taxonomy Constants ====================

const PILLARS: Array<{ id: PillarId; code: string; zh: string; en: string }> = [
  { id: 'core_required', code: 'REQ', zh: '必修课', en: 'Core Required' },
  { id: 'elective', code: 'ELV', zh: '自选课', en: 'Elective' },
  { id: 'knowledge_frontier', code: 'KNW', zh: '知识课', en: 'Knowledge Frontier' },
  { id: 'cross_disciplinary', code: 'EXT', zh: '拓展课', en: 'Cross-Disciplinary' },
  { id: 'case_seminar', code: 'SEM', zh: '讨论课', en: 'Case Seminar' },
  { id: 'structured_debate', code: 'DEB', zh: '辩论课', en: 'Structured Debate' },
  { id: 'lab_practicum', code: 'LAB', zh: '实验课', en: 'Lab Practicum' },
];

const PILLAR_MAP = Object.fromEntries(PILLARS.map((p) => [p.id, p]));

const DEPARTMENTS: Array<{ id: string; zh: string; en: string }> = [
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

const GREEN_LICENSES = ['CC-BY-4.0', 'MIT', 'Apache-2.0', 'Original', 'BSD-3-Clause', 'CC0-1.0'] as const;

const PROPOSAL_KINDS: Array<{ id: string; zh: string; en: string }> = [
  { id: 'paper_teardown', zh: '前沿论文拆解', en: 'Paper Teardown' },
  { id: 'micro_lab', zh: '微项目实验靶场', en: 'Micro-Project Lab' },
  { id: 'business_case', zh: '真实商业案例剖析', en: 'Business Case Study' },
  { id: 'exercise_pack', zh: '补充练习与自测题库', en: 'Exercise & Benchmark Pack' },
];

// ==================== Helpers ====================

function buildHeaders(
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
    // ignore parse failure
  }
  return lang === 'en' ? `Request failed (HTTP ${res.status})` : `社区接口请求失败 (HTTP ${res.status})`;
}

function formatDateShort(iso?: string, lang: 'zh' | 'en' = 'zh'): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso.slice(0, 10);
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

function isMemberOfSquad(squad: StudySquad, userId: string): boolean {
  if (!Array.isArray(squad.members)) return false;
  return squad.members.some((m) => {
    if (typeof m === 'string') return m === userId;
    return m.user_id === userId || m.id === userId;
  });
}

// ==================== Component ====================

export const CommunityHubPage: React.FC<CommunityHubPageProps> = ({
  lang,
  role = 'student',
  userId,
  userName,
  onOpenCourse,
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

  const effectiveUserName = useMemo(() => {
    if (userName && userName.trim()) return userName.trim();
    const rec = pb.authStore.record as Record<string, unknown> | null;
    if (rec?.name) return String(rec.name);
    return activeRole === 'mentor' ? (isEn ? 'Dr. Lin (Mentor)' : '林博士 (导师)') : (isEn ? 'Alex Lin' : '林小满');
  }, [userName, activeRole, isEn]);

  const [activeTab, setActiveTab] = useState<CommunityTab>('squads');

  // Data state
  const [squads, setSquads] = useState<StudySquad[]>([]);
  const [notesPosts, setNotesPosts] = useState<CommunityPost[]>([]);
  const [extraPosts, setExtraPosts] = useState<CommunityPost[]>([]);
  const [qaPosts, setQaPosts] = useState<CommunityPost[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse>({ contributors: [] });

  const [loadingSquads, setLoadingSquads] = useState<boolean>(false);
  const [loadingPosts, setLoadingPosts] = useState<boolean>(false);
  const [loadingBoard, setLoadingBoard] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [squadPillarFilter, setSquadPillarFilter] = useState<string>('all');
  const [feedSearch, setFeedSearch] = useState<string>('');
  const [feedPillar, setFeedPillar] = useState<string>('all');

  // Squad Check-in Drawer & Launch Squad Modal
  const [checkinSquad, setCheckinSquad] = useState<StudySquad | null>(null);
  const [checkinDayNo, setCheckinDayNo] = useState<number>(1);
  const [checkinNote, setCheckinNote] = useState<string>('');
  const [checkinArtifact, setCheckinArtifact] = useState<string>('');
  const [checkinCourseId, setCheckinCourseId] = useState<string>('');
  const [submittingCheckin, setSubmittingCheckin] = useState<boolean>(false);
  const [joiningSquadId, setJoiningSquadId] = useState<string | null>(null);

  const [launchModalOpen, setLaunchModalOpen] = useState<boolean>(false);
  const [newSquadTitleZh, setNewSquadTitleZh] = useState<string>('');
  const [newSquadTitleEn, setNewSquadTitleEn] = useState<string>('');
  const [newSquadPillar, setNewSquadPillar] = useState<PillarId>('knowledge_frontier');
  const [newSquadDept, setNewSquadDept] = useState<string>('DEPT-02');
  const [newSquadDuration, setNewSquadDuration] = useState<number>(21);
  const [newSquadCourses, setNewSquadCourses] = useState<string>('KNW-02-001, LAB-02-003');
  const [newSquadGoalZh, setNewSquadGoalZh] = useState<string>('');
  const [newSquadGoalEn, setNewSquadGoalEn] = useState<string>('');
  const [creatingSquad, setCreatingSquad] = useState<boolean>(false);

  // Tab 2: Note Composer
  const [noteComposerOpen, setNoteComposerOpen] = useState<boolean>(false);
  const [noteTitle, setNoteTitle] = useState<string>('');
  const [noteContent, setNoteContent] = useState<string>('');
  const [notePillar, setNotePillar] = useState<PillarId>('knowledge_frontier');
  const [noteCourseId, setNoteCourseId] = useState<string>('');
  const [noteArtifactUrl, setNoteArtifactUrl] = useState<string>('');
  const [submittingNote, setSubmittingNote] = useState<boolean>(false);

  // Tab 3: Extra-Chapter PR Composer
  const [prComposerOpen, setPrComposerOpen] = useState<boolean>(false);
  const [prTitle, setPrTitle] = useState<string>('');
  const [prKind, setPrKind] = useState<string>('paper_teardown');
  const [prPillar, setPrPillar] = useState<PillarId>('knowledge_frontier');
  const [prDept, setPrDept] = useState<string>('DEPT-02');
  const [prCourseId, setPrCourseId] = useState<string>('');
  const [prContent, setPrContent] = useState<string>('');
  const [prArtifactUrl, setPrArtifactUrl] = useState<string>('');
  const [prLicense, setPrLicense] = useState<string>('CC-BY-4.0');
  const [prDcoSigned, setPrDcoSigned] = useState<boolean>(false);
  const [submittingPr, setSubmittingPr] = useState<boolean>(false);

  // Tab 4: 4-Line Repro Q&A Composer
  const [qaTitle, setQaTitle] = useState<string>('');
  const [qaPillar, setQaPillar] = useState<PillarId>('lab_practicum');
  const [qaCourseId, setQaCourseId] = useState<string>('');
  const [qaContext, setQaContext] = useState<string>('');
  const [qaExpected, setQaExpected] = useState<string>('');
  const [qaActual, setQaActual] = useState<string>('');
  const [qaTried, setQaTried] = useState<string>('');
  const [submittingQa, setSubmittingQa] = useState<boolean>(false);

  // Threaded Comments & Likes
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentVerifyToggle, setCommentVerifyToggle] = useState<Record<string, boolean>>({});
  const [busyPostId, setBusyPostId] = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  // ==================== Fetchers ====================

  const fetchSquads = useCallback(async () => {
    setLoadingSquads(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/community/squads`, {
        method: 'GET',
        headers: buildHeaders(lang, activeRole, false),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      const data = (await res.json()) as { items?: StudySquad[]; squads?: StudySquad[] };
      const list = Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.squads)
          ? data.squads
          : [];
      setSquads(list);
      setCheckinSquad((prev) => (prev ? list.find((s) => s.id === prev.id) || prev : null));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : t('无法加载组队学习营数据', 'Failed to load study squads'),
      );
    } finally {
      setLoadingSquads(false);
    }
  }, [lang, activeRole, t]);

  const fetchPostsByType = useCallback(
    async (type: 'checkin_note' | 'extra_chapter_pr' | 'qa_help') => {
      setLoadingPosts(true);
      try {
        const params = new URLSearchParams({ type });
        if (feedPillar !== 'all') params.set('pillar', feedPillar);
        if (feedSearch.trim()) params.set('q', feedSearch.trim());
        const res = await fetch(`${TUTOR_API_URL}/api/tutor/community/posts?${params.toString()}`, {
          method: 'GET',
          headers: buildHeaders(lang, activeRole, false),
        });
        if (!res.ok) throw new Error(await extractApiError(res, lang));
        const data = (await res.json()) as { items?: CommunityPost[]; posts?: CommunityPost[] };
        const list = Array.isArray(data.items)
          ? data.items
          : Array.isArray(data.posts)
            ? data.posts
            : [];
        if (type === 'checkin_note') setNotesPosts(list);
        else if (type === 'extra_chapter_pr') setExtraPosts(list);
        else setQaPosts(list);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t('无法加载社区帖子', 'Failed to load community posts'));
      } finally {
        setLoadingPosts(false);
      }
    },
    [feedPillar, feedSearch, lang, activeRole, t],
  );

  const fetchLeaderboard = useCallback(async () => {
    setLoadingBoard(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/community/leaderboard`, {
        method: 'GET',
        headers: buildHeaders(lang, activeRole, false),
      });
      if (!res.ok) return;
      const data = (await res.json()) as LeaderboardResponse;
      setLeaderboard({
        contributors: Array.isArray(data.contributors) ? data.contributors : [],
        stats: data.stats,
      });
    } catch {
      // keep existing state
    } finally {
      setLoadingBoard(false);
    }
  }, [lang, activeRole]);

  useEffect(() => {
    void fetchLeaderboard();
    void fetchSquads();
  }, [fetchLeaderboard, fetchSquads]);

  useEffect(() => {
    if (activeTab === 'notes') void fetchPostsByType('checkin_note');
    if (activeTab === 'extra_chapter') void fetchPostsByType('extra_chapter_pr');
    if (activeTab === 'qa_leaderboard') {
      void fetchPostsByType('qa_help');
      void fetchLeaderboard();
    }
  }, [activeTab, fetchPostsByType, fetchLeaderboard]);

  // ==================== Actions ====================

  const handleJoinSquad = async (squad: StudySquad) => {
    setJoiningSquadId(squad.id);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/community/squads/${encodeURIComponent(squad.id)}/join`,
        {
          method: 'POST',
          headers: buildHeaders(lang, activeRole, true),
          body: JSON.stringify({ user_id: effectiveUserId, user_name: effectiveUserName }),
        },
      );
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast('ok', t(`已加入「${squad.title_zh}」组队营！`, `Joined "${squad.title_en || squad.title_zh}"!`));
      await fetchSquads();
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('加入组队营失败', 'Failed to join squad'));
    } finally {
      setJoiningSquadId(null);
    }
  };

  const handleCreateSquad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSquadTitleZh.trim()) {
      showToast('err', t('请填写组队学习营名称', 'Enter a study squad title'));
      return;
    }
    setCreatingSquad(true);
    try {
      const targetIds = newSquadCourses
        .split(/[,，\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/community/squads`, {
        method: 'POST',
        headers: buildHeaders(lang, activeRole, true),
        body: JSON.stringify({
          title_zh: newSquadTitleZh.trim(),
          title_en: newSquadTitleEn.trim() || newSquadTitleZh.trim(),
          pillar_type: newSquadPillar,
          department_id: newSquadDept,
          target_course_ids: targetIds,
          duration_days: newSquadDuration,
          goal_zh: newSquadGoalZh.trim(),
          goal_en: newSquadGoalEn.trim() || newSquadGoalZh.trim(),
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast('ok', t('新组队学习营已发起！快邀请同伴加入打卡。', 'Study squad launched!'));
      setLaunchModalOpen(false);
      setNewSquadTitleZh('');
      setNewSquadTitleEn('');
      setNewSquadGoalZh('');
      setNewSquadGoalEn('');
      await fetchSquads();
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('发起组队营失败', 'Failed to launch squad'));
    } finally {
      setCreatingSquad(false);
    }
  };

  const handleSubmitSquadCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkinSquad) return;
    if (!checkinNote.trim()) {
      showToast('err', t('请填写今日共学打卡反思或实验记录', 'Enter your daily learning reflection'));
      return;
    }
    setSubmittingCheckin(true);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/community/squads/${encodeURIComponent(checkinSquad.id)}/checkin`,
        {
          method: 'POST',
          headers: buildHeaders(lang, activeRole, true),
          body: JSON.stringify({
            day_no: checkinDayNo,
            note: checkinNote.trim(),
            artifact_url: checkinArtifact.trim() || undefined,
            course_id: checkinCourseId.trim() || checkinSquad.target_course_ids?.[0] || undefined,
          }),
        },
      );
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast('ok', t(`Day ${checkinDayNo} 公开打卡成功！积分已计入贡献榜。`, `Day ${checkinDayNo} check-in posted!`));
      setCheckinNote('');
      setCheckinArtifact('');
      setCheckinDayNo((d) => Math.min(checkinSquad.duration_days || 28, d + 1));
      await fetchSquads();
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('打卡提交失败', 'Check-in failed'));
    } finally {
      setSubmittingCheckin(false);
    }
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) {
      showToast('err', t('请填写笔记标题和正文内容', 'Provide a note title and body'));
      return;
    }
    setSubmittingNote(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/community/posts`, {
        method: 'POST',
        headers: buildHeaders(lang, activeRole, true),
        body: JSON.stringify({
          post_type: 'checkin_note',
          title_zh: noteTitle.trim(),
          title_en: noteTitle.trim(),
          body_md: noteContent.trim(),
          pillar_type: notePillar,
          course_id: noteCourseId.trim() || undefined,
          artifact_url: noteArtifactUrl.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast('ok', t('共学笔记已发布到广场！', 'Learning note published!'));
      setNoteTitle('');
      setNoteContent('');
      setNoteCourseId('');
      setNoteArtifactUrl('');
      setNoteComposerOpen(false);
      await fetchPostsByType('checkin_note');
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('发布笔记失败', 'Failed to post note'));
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleSubmitExtraChapterPr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prTitle.trim() || !prContent.trim()) {
      showToast('err', t('请填写 Extra-Chapter 共创提案标题与正文', 'Enter a proposal title and description'));
      return;
    }
    if (!prDcoSigned) {
      showToast(
        'err',
        t(
          '提交 Extra-Chapter 共创提案必须签署 DCO 原创合规声明。',
          'You must sign the DCO declaration for Extra-Chapter co-creation proposals.',
        ),
      );
      return;
    }
    setSubmittingPr(true);
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/community/posts`, {
        method: 'POST',
        headers: buildHeaders(lang, activeRole, true),
        body: JSON.stringify({
          post_type: 'extra_chapter_pr',
          title_zh: prTitle.trim(),
          title_en: prTitle.trim(),
          body_md: prContent.trim(),
          pillar_type: prPillar,
          department_id: prDept,
          course_id: prCourseId.trim() || undefined,
          tags: ['extra_chapter_pr', prKind, prPillar],
          artifact_url: prArtifactUrl.trim() || undefined,
          license: prLicense,
          dco_signed: prDcoSigned,
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast('ok', t('Extra-Chapter 共创提案已提交，等待同伴评议与导师核验！', 'Extra-Chapter PR submitted!'));
      setPrTitle('');
      setPrContent('');
      setPrCourseId('');
      setPrArtifactUrl('');
      setPrDcoSigned(false);
      setPrComposerOpen(false);
      await fetchPostsByType('extra_chapter_pr');
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('提交共创提案失败', 'Failed to submit PR'));
    } finally {
      setSubmittingPr(false);
    }
  };

  const handleSubmitQa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaTitle.trim() || !qaContext.trim() || !qaExpected.trim() || !qaActual.trim() || !qaTried.trim()) {
      showToast(
        'err',
        t(
          '请完整填写 4 行复现模板（上下文、预期结果、实际现象、已尝试排查）后再提交。',
          'Fill all 4 reproducible lines (Context, Expected, Actual, Tried) before submitting.',
        ),
      );
      return;
    }
    setSubmittingQa(true);
    try {
      const formattedBody = [
        `Context: ${qaContext.trim()}`,
        `Expected: ${qaExpected.trim()}`,
        `Actual: ${qaActual.trim()}`,
        `Tried: ${qaTried.trim()}`,
      ].join('\n');

      const res = await fetch(`${TUTOR_API_URL}/api/tutor/community/posts`, {
        method: 'POST',
        headers: buildHeaders(lang, activeRole, true),
        body: JSON.stringify({
          post_type: 'qa_help',
          title_zh: qaTitle.trim(),
          title_en: qaTitle.trim(),
          body_md: formattedBody,
          pillar_type: qaPillar,
          course_id: qaCourseId.trim() || undefined,
          repro_lines: {
            goal: qaContext.trim(),
            command_or_step: qaExpected.trim(),
            observed_vs_expected: qaActual.trim(),
            minimal_repro: qaTried.trim(),
          },
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast('ok', t('4 行可复现提问已发布！同伴与导师将据此精准定位。', '4-line reproducible question posted!'));
      setQaTitle('');
      setQaCourseId('');
      setQaContext('');
      setQaExpected('');
      setQaActual('');
      setQaTried('');
      await fetchPostsByType('qa_help');
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('提问发布失败', 'Failed to post question'));
    } finally {
      setSubmittingQa(false);
    }
  };

  const handleLikePost = async (post: CommunityPost, feedType: 'checkin_note' | 'extra_chapter_pr' | 'qa_help') => {
    setBusyPostId(post.id);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/community/posts/${encodeURIComponent(post.id)}/like`,
        {
          method: 'POST',
          headers: buildHeaders(lang, activeRole, true),
          body: JSON.stringify({ user_id: effectiveUserId }),
        },
      );
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      await fetchPostsByType(feedType);
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('点赞失败', 'Like failed'));
    } finally {
      setBusyPostId(null);
    }
  };

  const handleSubmitComment = async (
    post: CommunityPost,
    feedType: 'checkin_note' | 'extra_chapter_pr' | 'qa_help',
  ) => {
    const draft = (commentDrafts[post.id] || '').trim();
    if (!draft) return;
    setBusyPostId(post.id);
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/community/posts/${encodeURIComponent(post.id)}/comment`,
        {
          method: 'POST',
          headers: buildHeaders(lang, activeRole, true),
          body: JSON.stringify({
            body: draft,
            mentor_verified: activeRole === 'mentor' && Boolean(commentVerifyToggle[post.id]),
          }),
        },
      );
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      setCommentDrafts((prev) => ({ ...prev, [post.id]: '' }));
      setExpandedComments((prev) => ({ ...prev, [post.id]: true }));
      showToast('ok', t('回复已发布！', 'Reply posted!'));
      await fetchPostsByType(feedType);
      await fetchLeaderboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('评论提交失败', 'Failed to post reply'));
    } finally {
      setBusyPostId(null);
    }
  };

  const filteredSquads = useMemo(() => {
    if (squadPillarFilter === 'all') return squads;
    return squads.filter((s) => s.pillar_type === squadPillarFilter);
  }, [squads, squadPillarFilter]);

  // Shared Post Card Renderer for Notes, Extra-Chapter PRs, and Q&A
  const renderPostCard = (
    post: CommunityPost,
    feedType: 'checkin_note' | 'extra_chapter_pr' | 'qa_help',
  ) => {
    const pillar = post.pillar_type ? PILLAR_MAP[post.pillar_type] : undefined;
    const comments = Array.isArray(post.comments) ? post.comments : [];
    const commentsOpen = Boolean(expandedComments[post.id]);
    const likeUsers = Array.isArray(post.likes)
      ? post.likes
      : Array.isArray(post.liked_by)
        ? post.liked_by
        : [];
    const likeCount = Array.isArray(post.likes)
      ? post.likes.length
      : typeof post.likes === 'number'
        ? post.likes
        : likeUsers.length;
    const isLiked = likeUsers.includes(effectiveUserId);
    const hasMentorReply = comments.some((c) => c.mentor_verified);
    const postTitle =
      (isEn ? post.title_en || post.title_zh : post.title_zh || post.title_en) || post.title || '';
    const postBody = post.body_md || post.content || '';

    return (
      <article key={post.id} className="ac-com-card">
        <div className="ac-com-meta">
          <span className="ac-com-avatar">{(post.author_name || 'A').slice(0, 1).toUpperCase()}</span>
          <strong style={{ fontSize: 13 }}>{post.author_name || post.author_id || t('社区成员', 'Learner')}</strong>
          {post.author_role === 'mentor' && (
            <span className="ac-com-badge" style={{ background: '#fff4ed', borderColor: '#f3c8b2', color: '#a63c0e' }}>
              {t('导师', 'Mentor')}
            </span>
          )}
          {pillar && (
            <span className="ac-com-badge" style={{ background: '#eaf5f6', borderColor: '#a7d4d9', color: '#0b4951' }}>
              {isEn ? pillar.en : pillar.zh}
            </span>
          )}
          {post.course_id && (
            <button
              type="button"
              className="ac-com-code-btn"
              onClick={() => onOpenCourse?.(post.course_id as string)}
            >
              {post.course_id}
            </button>
          )}
          {feedType === 'extra_chapter_pr' && (
            <>
              <span className="ac-com-badge" style={{ background: '#edf7f2', borderColor: '#b7dfc9', color: '#146343' }}>
                <IconShieldCheck size={12} />
                {`GREEN: ${post.license || 'CC-BY-4.0'}`}
              </span>
              {post.dco_signed && (
                <span className="ac-com-badge" style={{ background: '#edf7f2', borderColor: '#b7dfc9', color: '#146343' }}>
                  DCO Signed
                </span>
              )}
            </>
          )}
          {(post.mentor_verified || hasMentorReply) && (
            <span className="ac-com-badge" style={{ background: '#edf7f2', borderColor: '#b7dfc9', color: '#146343' }}>
              <IconCheck size={12} />
              {t('导师核验', 'Mentor Verified')}
            </span>
          )}
          <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--ink-3, #71717a)' }}>
            {formatDateShort(post.created_at, lang)}
          </span>
        </div>

        <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, lineHeight: 1.35 }}>{postTitle}</h3>

        {feedType === 'qa_help' && (post.repro_lines || post.repro_fields) ? (
          <div className="ac-com-repro-grid">
            <div className="ac-com-repro-row">
              <span className="ac-com-repro-key">1. Context</span>
              <span>{post.repro_lines?.goal || post.repro_fields?.context || '-'}</span>
            </div>
            <div className="ac-com-repro-row">
              <span className="ac-com-repro-key">2. Expected</span>
              <span>{post.repro_lines?.command_or_step || post.repro_fields?.expected || '-'}</span>
            </div>
            <div className="ac-com-repro-row">
              <span className="ac-com-repro-key">3. Actual</span>
              <span>{post.repro_lines?.observed_vs_expected || post.repro_fields?.actual || '-'}</span>
            </div>
            <div className="ac-com-repro-row">
              <span className="ac-com-repro-key">4. Tried</span>
              <span>{post.repro_lines?.minimal_repro || post.repro_fields?.tried || '-'}</span>
            </div>
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: 'var(--ink-2, #52525b)', whiteSpace: 'pre-wrap' }}>
            {postBody}
          </p>
        )}

        {post.artifact_url && (
          <a
            href={post.artifact_url}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12.5,
              fontWeight: 700,
              color: 'var(--ai-core-ink, #0b4951)',
              width: 'fit-content',
            }}
          >
            <IconExternal size={13} />
            {t('查看实验代码 / 作品产物链接', 'Inspect Artifact / Repo Link')}
          </a>
        )}

        <div className="ac-com-actions">
          <button
            type="button"
            className={`ac-com-btn ${isLiked ? 'ac-com-btn-teal' : ''}`}
            disabled={busyPostId === post.id}
            onClick={() => void handleLikePost(post, feedType)}
          >
            <IconSpark size={13} />
            <span>{t('赞同', 'Helpful')}</span>
            <span className="num">{likeCount}</span>
          </button>

          <button
            type="button"
            className="ac-com-btn"
            onClick={() =>
              setExpandedComments((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
            }
          >
            <IconChat size={13} />
            <span>{t(`讨论与回答 (${comments.length})`, `Replies (${comments.length})`)}</span>
          </button>
        </div>

        {commentsOpen && (
          <div className="ac-com-thread">
            {comments.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-3, #71717a)' }}>
                {t('还没有讨论回复，欢迎给出你的实证补充或排查建议。', 'No replies yet. Add a concrete insight or reproduction tip.')}
              </div>
            ) : (
              comments.map((cm) => (
                <div
                  key={cm.id}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 9,
                    background: cm.mentor_verified ? '#edf7f2' : '#ffffff',
                    border: `1px solid ${cm.mentor_verified ? '#b7dfc9' : '#e6e0d5'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }}>
                    <strong>{cm.author_name || cm.author_id || t('成员', 'Member')}</strong>
                    {cm.mentor_verified && (
                      <span
                        className="ac-com-badge"
                        style={{ background: '#1b7f56', borderColor: '#1b7f56', color: '#ffffff' }}
                      >
                        <IconCheck size={11} />
                        {t('导师认证解答', 'Mentor Verified Answer')}
                      </span>
                    )}
                    <span style={{ color: 'var(--ink-3, #71717a)', marginLeft: 'auto' }}>
                      {formatDateShort(cm.created_at, lang)}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--ink, #18181b)', whiteSpace: 'pre-wrap' }}>
                    {cm.body || cm.content || ''}
                  </div>
                </div>
              ))
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 4 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="ac-com-input"
                  style={{ flex: 1, background: '#ffffff' }}
                  value={commentDrafts[post.id] || ''}
                  onChange={(e) => setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))}
                  placeholder={t('写下你的同行评审、补充证据或解答...', 'Write a peer review note or answer...')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSubmitComment(post, feedType);
                    }
                  }}
                />
                <button
                  type="button"
                  className="ac-com-btn ac-com-btn-primary"
                  disabled={busyPostId === post.id || !(commentDrafts[post.id] || '').trim()}
                  onClick={() => void handleSubmitComment(post, feedType)}
                >
                  <IconSend size={13} />
                  {t('回复', 'Reply')}
                </button>
              </div>
              {activeRole === 'mentor' && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--evidence-ink, #146343)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(commentVerifyToggle[post.id])}
                    onChange={(e) =>
                      setCommentVerifyToggle((prev) => ({ ...prev, [post.id]: e.target.checked }))
                    }
                    style={{ accentColor: '#1b7f56' }}
                  />
                  {t('标记本条回复为「导师认证核验」', 'Mark reply as Mentor Verified')}
                </label>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="ac-com-root">
      <style>{`
        .ac-com-root {
          color: var(--ink, #18181b);
          font-family: var(--font-sans);
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .ac-com-hero {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 18px 20px;
          box-shadow: var(--shadow);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .ac-com-row {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }
        .ac-com-eyebrow {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          padding: 3px 10px;
          border-radius: 999px;
          background: var(--evidence-wash, #edf7f2);
          border: 1px solid var(--evidence-edge, #b7dfc9);
          color: var(--evidence-ink, #146343);
          width: fit-content;
        }
        .ac-com-h1 {
          margin: 4px 0 0;
          font-size: 22px;
          font-weight: 800;
          letter-spacing: -0.015em;
        }
        .ac-com-sub {
          margin: 4px 0 0;
          font-size: 13.5px;
          color: var(--ink-2, #52525b);
        }
        .ac-com-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 760px) {
          .ac-com-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .ac-com-kpi {
          background: var(--paper, #faf8f5);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 10px;
          padding: 10px 13px;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .ac-com-kpi-label {
          font-size: 12px;
          font-weight: 600;
          color: var(--ink-2, #52525b);
        }
        .ac-com-kpi-val {
          font-size: 22px;
          font-weight: 800;
          font-family: var(--font-num);
          font-variant-numeric: tabular-nums;
        }
        .ac-com-tabs {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          border-top: 1px solid var(--rule, #e6e0d5);
          padding-top: 12px;
        }
        .ac-com-tab {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 14px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .ac-com-tab.active {
          background: var(--ink, #18181b);
          border-color: var(--ink, #18181b);
          color: #ffffff;
        }
        .ac-com-squad-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }
        @media (max-width: 900px) {
          .ac-com-squad-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .ac-com-qa-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.45fr) minmax(300px, 0.95fr);
          gap: 16px;
          align-items: start;
        }
        @media (max-width: 980px) {
          .ac-com-qa-layout {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .ac-com-panel {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 16px 18px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .ac-com-card {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          transition: border-color 140ms ease, box-shadow 140ms ease;
        }
        .ac-com-card:hover {
          border-color: var(--rule-2, #cdc5b7);
          box-shadow: var(--shadow);
        }
        .ac-com-meta {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 7px;
        }
        .ac-com-avatar {
          width: 26px;
          height: 26px;
          border-radius: 999px;
          background: var(--paper-3, #ebe5db);
          color: var(--ink, #18181b);
          font-size: 12px;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex: none;
        }
        .ac-com-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 700;
          border: 1px solid transparent;
        }
        .ac-com-code-btn {
          font-family: var(--font-mono);
          font-size: 11.5px;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 6px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          color: var(--ink, #18181b);
          cursor: pointer;
        }
        .ac-com-code-btn:hover {
          border-color: var(--signal, #c84b15);
          color: var(--signal-ink, #a63c0e);
        }
        .ac-com-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 7px 12px;
          border-radius: 9px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--surface, #ffffff);
          color: var(--ink, #18181b);
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 130ms ease;
        }
        .ac-com-btn:hover:not(:disabled) {
          background: var(--paper, #faf8f5);
        }
        .ac-com-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .ac-com-btn-primary {
          background: var(--signal, #c84b15);
          border-color: var(--signal, #c84b15);
          color: #ffffff;
          font-weight: 700;
        }
        .ac-com-btn-primary:hover:not(:disabled) {
          background: var(--signal-hover, #b03e0e);
          border-color: var(--signal-hover, #b03e0e);
          color: #ffffff;
        }
        .ac-com-btn-teal {
          background: var(--ai-core-wash, #eaf5f6);
          border-color: var(--ai-core-edge, #a7d4d9);
          color: var(--ai-core-ink, #0b4951);
        }
        .ac-com-btn-green {
          background: var(--evidence-wash, #edf7f2);
          border-color: var(--evidence-edge, #b7dfc9);
          color: var(--evidence-ink, #146343);
        }
        .ac-com-chip {
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          border-radius: 8px;
          padding: 5px 10px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .ac-com-chip.active {
          background: var(--ai-core, #0f5c66);
          border-color: var(--ai-core, #0f5c66);
          color: #ffffff;
        }
        .ac-com-input,
        .ac-com-select,
        .ac-com-textarea {
          width: 100%;
          padding: 9px 11px;
          border-radius: 9px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          color: var(--ink, #18181b);
          font-size: 13.5px;
        }
        .ac-com-input:focus,
        .ac-com-select:focus,
        .ac-com-textarea:focus {
          outline: none;
          border-color: var(--signal, #c84b15);
          background: #ffffff;
          box-shadow: var(--focus-ring);
        }
        .ac-com-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          padding-top: 8px;
          border-top: 1px solid var(--rule, #e6e0d5);
        }
        .ac-com-thread {
          background: var(--paper, #faf8f5);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 10px;
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .ac-com-repro-grid {
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 10px 12px;
          border-radius: 10px;
          background: var(--paper, #faf8f5);
          border: 1px solid var(--rule, #e6e0d5);
          font-size: 13px;
        }
        .ac-com-repro-row {
          display: grid;
          grid-template-columns: 96px minmax(0, 1fr);
          gap: 8px;
        }
        .ac-com-repro-key {
          font-family: var(--font-mono);
          font-size: 11.5px;
          font-weight: 700;
          color: var(--ai-core-ink, #0b4951);
        }
        .ac-com-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 680px) {
          .ac-com-grid-2 {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .ac-com-overlay {
          position: fixed;
          inset: 0;
          background: rgba(24, 24, 27, 0.44);
          z-index: 90;
          display: flex;
          justify-content: flex-end;
        }
        .ac-com-modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(24, 24, 27, 0.46);
          z-index: 95;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .ac-com-drawer {
          width: min(560px, 100vw);
          height: 100vh;
          background: var(--paper, #faf8f5);
          border-left: 1px solid var(--rule, #e6e0d5);
          overflow-y: auto;
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .ac-com-modal {
          width: min(580px, 100%);
          max-height: 90vh;
          overflow-y: auto;
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 16px;
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-shadow: var(--shadow-md);
        }
        .ac-com-toast {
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
        .ac-com-toast.ok {
          background: var(--evidence-wash, #edf7f2);
          border-color: var(--evidence-edge, #b7dfc9);
          color: var(--evidence-ink, #146343);
        }
        .ac-com-toast.err {
          background: #fdebeb;
          border-color: #f1b5b7;
          color: #b4232a;
        }
      `}</style>

      {/* ==================== Header & Community KPIs ==================== */}
      <section className="ac-com-hero">
        <div className="ac-com-row">
          <div>
            <span className="ac-com-eyebrow">
              <IconBook size={14} />
              {t('Datawhale 风格 ArkheCamp 开源共学社区', 'ArkheCamp Open-Source Co-Learning Community')}
            </span>
            <h1 className="ac-com-h1">
              {t('组队共学 · 公开打卡 · Extra-Chapter 共创 · 4 行复现互助', 'Study Squads · Daily Check-ins · Extra-Chapter PRs · 4-Line Q&A')}
            </h1>
            <p className="ac-com-sub">
              {t(
                '和同伴组成 14-28 天学习营一起通关硬核课程，公开输出实验笔记，以 MIT / CC-BY-4.0 共创 Extra-Chapter 章节。',
                'Join 14-28 day study squads, post daily learning reflections, co-create Extra-Chapter units under green licenses, and debug via 4-line reproducible questions.',
              )}
            </p>
          </div>

          {isDemoMode && (
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--paper-2, #f3efe8)',
                border: '1px solid var(--rule, #e6e0d5)',
                borderRadius: 10,
                padding: 3,
                gap: 3,
              }}
            >
              <button
                type="button"
                className="ac-com-btn"
                style={{ border: 'none', background: activeRole === 'student' ? '#ffffff' : 'transparent', padding: '6px 11px' }}
                onClick={() => setActiveRole('student')}
              >
                {t('学员身份', 'Student')}
              </button>
              <button
                type="button"
                className="ac-com-btn"
                style={{ border: 'none', background: activeRole === 'mentor' ? '#ffffff' : 'transparent', padding: '6px 11px' }}
                onClick={() => setActiveRole('mentor')}
              >
                {t('导师核验视角', 'Mentor')}
              </button>
            </div>
          )}
        </div>

        <div className="ac-com-kpi-grid">
          <div className="ac-com-kpi">
            <span className="ac-com-kpi-label">{t('活跃组队学习营', 'Active Study Squads')}</span>
            <span className="ac-com-kpi-val">{leaderboard.stats?.total_squads ?? squads.length}</span>
          </div>
          <div className="ac-com-kpi">
            <span className="ac-com-kpi-label">{t('公开共学打卡', 'Total Check-ins')}</span>
            <span className="ac-com-kpi-val">{leaderboard.stats?.total_checkins ?? 0}</span>
          </div>
          <div className="ac-com-kpi">
            <span className="ac-com-kpi-label">{t('Extra-Chapter 共创', 'Extra-Chapter PRs')}</span>
            <span className="ac-com-kpi-val">{leaderboard.stats?.total_extra_chapters ?? extraPosts.length}</span>
          </div>
          <div className="ac-com-kpi">
            <span className="ac-com-kpi-label">{t('社区精华帖与问答', 'Community Posts')}</span>
            <span className="ac-com-kpi-val">{leaderboard.stats?.total_posts ?? notesPosts.length + qaPosts.length}</span>
          </div>
        </div>

        <div className="ac-com-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'squads'}
            className={`ac-com-tab ${activeTab === 'squads' ? 'active' : ''}`}
            onClick={() => setActiveTab('squads')}
          >
            <IconTarget size={14} />
            {t('1. 组队学习营', '1. Study Squads')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'notes'}
            className={`ac-com-tab ${activeTab === 'notes' ? 'active' : ''}`}
            onClick={() => setActiveTab('notes')}
          >
            <IconDoc size={14} />
            {t('2. 共学打卡与笔记广场', '2. Notes & Check-ins')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'extra_chapter'}
            className={`ac-com-tab ${activeTab === 'extra_chapter' ? 'active' : ''}`}
            onClick={() => setActiveTab('extra_chapter')}
          >
            <IconSpark size={14} />
            {t('3. Extra-Chapter 共创提案', '3. Extra-Chapter PRs')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'qa_leaderboard'}
            className={`ac-com-tab ${activeTab === 'qa_leaderboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('qa_leaderboard')}
          >
            <IconStage size={14} />
            {t('4. 4 行复现问答 & 贡献榜', '4. 4-Line Q&A & Leaderboard')}
          </button>
        </div>
      </section>

      {errorMsg && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: '#fef6e7',
            border: '1px solid #efd097',
            color: '#8c5308',
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            className="ac-com-btn"
            onClick={() => {
              setErrorMsg(null);
              void fetchSquads();
              void fetchLeaderboard();
            }}
          >
            <IconRefresh size={13} />
            {t('重试', 'Retry')}
          </button>
        </div>
      )}

      {/* ==================== TAB 1: Study Squads ==================== */}
      {activeTab === 'squads' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="ac-com-panel">
            <div className="ac-com-row" style={{ alignItems: 'center' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className={`ac-com-chip ${squadPillarFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setSquadPillarFilter('all')}
                >
                  {t('全部课程柱', 'All Pillars')}
                </button>
                {PILLARS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`ac-com-chip ${squadPillarFilter === p.id ? 'active' : ''}`}
                    onClick={() => setSquadPillarFilter(p.id)}
                  >
                    {isEn ? p.en : p.zh}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="ac-com-btn" onClick={() => void fetchSquads()}>
                  <IconRefresh size={14} />
                </button>
                <button
                  type="button"
                  className="ac-com-btn ac-com-btn-primary"
                  onClick={() => setLaunchModalOpen(true)}
                >
                  <IconPlus size={14} />
                  {t('发起新组队营', 'Launch Study Squad')}
                </button>
              </div>
            </div>
          </div>

          {loadingSquads && squads.length === 0 ? (
            <div className="ac-com-panel" style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
              {t('正在加载组队学习营...', 'Loading study squads...')}
            </div>
          ) : filteredSquads.length === 0 ? (
            <div className="ac-com-panel" style={{ alignItems: 'center', padding: 32, textAlign: 'center' }}>
              <strong>{t('该分类下暂无组队学习营', 'No study squads in this pillar yet')}</strong>
              <button
                type="button"
                className="ac-com-btn ac-com-btn-primary"
                onClick={() => setLaunchModalOpen(true)}
              >
                <IconPlus size={14} />
                {t('发起第一个组队营', 'Launch First Squad')}
              </button>
            </div>
          ) : (
            <div className="ac-com-squad-grid">
              {filteredSquads.map((squad) => {
                const pillar = PILLAR_MAP[squad.pillar_type];
                const joined = isMemberOfSquad(squad, effectiveUserId);
                const memberCount = squad.member_count ?? (Array.isArray(squad.members) ? squad.members.length : 0);
                const checkinCount =
                  squad.checkin_count ?? (Array.isArray(squad.checkins) ? squad.checkins.length : 0);
                const duration = squad.duration_days || 21;
                const progressPct =
                  typeof squad.progress_pct === 'number'
                    ? Math.min(100, Math.max(0, squad.progress_pct))
                    : Math.min(100, Math.round(((squad.current_day || Math.max(1, checkinCount)) / duration) * 100));

                return (
                  <article key={squad.id} className="ac-com-card">
                    <div className="ac-com-meta">
                      {pillar && (
                        <span
                          className="ac-com-badge"
                          style={{ background: '#eaf5f6', borderColor: '#a7d4d9', color: '#0b4951' }}
                        >
                          {isEn ? pillar.en : pillar.zh}
                        </span>
                      )}
                      {squad.department_id && (
                        <span
                          className="ac-com-badge"
                          style={{ background: '#faf8f5', borderColor: '#e6e0d5', color: '#52525b' }}
                        >
                          {squad.department_id}
                        </span>
                      )}
                      <span
                        className="ac-com-badge num"
                        style={{ background: '#fef6e7', borderColor: '#efd097', color: '#8c5308' }}
                      >
                        {t(`${duration} 天共学营`, `${duration}-Day Cohort`)}
                      </span>
                      <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--ink-2, #52525b)' }}>
                        <strong className="num">{memberCount}</strong> {t('人已加入', 'members')} ·{' '}
                        <strong className="num">{checkinCount}</strong> {t('次打卡', 'check-ins')}
                      </span>
                    </div>

                    <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>
                      {isEn ? squad.title_en || squad.title_zh : squad.title_zh}
                    </h3>

                    {(squad.goal_zh || squad.goal_en) && (
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-2, #52525b)', lineHeight: 1.55 }}>
                        {isEn ? squad.goal_en || squad.goal_zh : squad.goal_zh || squad.goal_en}
                      </p>
                    )}

                    {/* Target Course Codes */}
                    {Array.isArray(squad.target_course_ids) && squad.target_course_ids.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <span style={{ fontSize: 12, color: 'var(--ink-3, #71717a)', fontWeight: 700 }}>
                          {t('主修课程:', 'Target Courses:')}
                        </span>
                        {squad.target_course_ids.map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            className="ac-com-code-btn"
                            onClick={() => onOpenCourse?.(cid)}
                          >
                            {cid}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Progress Bar */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2, #52525b)' }}>
                        <span>{t('共学进度', 'Cohort Progress')}</span>
                        <span className="num" style={{ fontWeight: 700 }}>{progressPct}%</span>
                      </div>
                      <div
                        style={{
                          width: '100%',
                          height: 7,
                          borderRadius: 999,
                          background: 'var(--paper-3, #ebe5db)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${progressPct}%`,
                            height: '100%',
                            background: 'var(--evidence, #1b7f56)',
                            borderRadius: 999,
                          }}
                        />
                      </div>
                    </div>

                    <div className="ac-com-actions">
                      <button
                        type="button"
                        className={`ac-com-btn ${joined ? 'ac-com-btn-green' : 'ac-com-btn-primary'}`}
                        disabled={joiningSquadId === squad.id || joined}
                        onClick={() => void handleJoinSquad(squad)}
                      >
                        {joined ? <IconCheck size={14} /> : <IconPlus size={14} />}
                        {joined ? t('已加入组队营', 'Joined Squad') : t('加入组队营', 'Join Squad')}
                      </button>

                      <button
                        type="button"
                        className="ac-com-btn ac-com-btn-teal"
                        onClick={() => {
                          setCheckinSquad(squad);
                          setCheckinDayNo(Math.min(duration, (squad.current_day || 1)));
                          setCheckinCourseId(squad.target_course_ids?.[0] || '');
                        }}
                      >
                        <IconDoc size={14} />
                        {t('每日打卡抽屉', 'Daily Check-in Drawer')}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 2: Notes & Check-ins ==================== */}
      {activeTab === 'notes' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="ac-com-panel">
            <div className="ac-com-row" style={{ alignItems: 'center' }}>
              <input
                type="search"
                className="ac-com-input"
                style={{ flex: '1 1 240px' }}
                value={feedSearch}
                onChange={(e) => setFeedSearch(e.target.value)}
                placeholder={t('搜索共学笔记、课程编号或关键词...', 'Search notes, course codes, or topics...')}
              />
              <button
                type="button"
                className="ac-com-btn"
                onClick={() => void fetchPostsByType('checkin_note')}
              >
                <IconRefresh size={14} />
                {t('搜索/刷新', 'Refresh')}
              </button>
              <button
                type="button"
                className="ac-com-btn ac-com-btn-primary"
                onClick={() => setNoteComposerOpen((v) => !v)}
              >
                <IconPlus size={14} />
                {noteComposerOpen ? t('收起发布框', 'Close Composer') : t('写共学打卡笔记', 'Write Learning Note')}
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className={`ac-com-chip ${feedPillar === 'all' ? 'active' : ''}`}
                onClick={() => setFeedPillar('all')}
              >
                {t('全部柱', 'All Pillars')}
              </button>
              {PILLARS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`ac-com-chip ${feedPillar === p.id ? 'active' : ''}`}
                  onClick={() => setFeedPillar(p.id)}
                >
                  {isEn ? p.en : p.zh}
                </button>
              ))}
            </div>
          </div>

          {noteComposerOpen && (
            <form className="ac-com-panel" onSubmit={(e) => void handleSubmitNote(e)}>
              <strong style={{ fontSize: 15 }}>{t('发布公开共学笔记', 'Publish a Learning Note')}</strong>
              <div className="ac-com-grid-2">
                <input
                  type="text"
                  className="ac-com-input"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder={t('笔记标题（例如：手推 Attention 缩放因子踩坑总结）', 'Note title')}
                  required
                />
                <div className="ac-com-grid-2">
                  <select
                    className="ac-com-select"
                    value={notePillar}
                    onChange={(e) => setNotePillar(e.target.value as PillarId)}
                  >
                    {PILLARS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {isEn ? p.en : p.zh}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="ac-com-input"
                    value={noteCourseId}
                    onChange={(e) => setNoteCourseId(e.target.value)}
                    placeholder={t('关联课号 (如 KNW-02-001)', 'Course code (optional)')}
                  />
                </div>
              </div>
              <textarea
                rows={4}
                className="ac-com-textarea"
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder={t('记录你的核心推导、实测数据、代码片段或启发...', 'Share your derivations, measurements, or reflections...')}
                required
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <input
                  type="url"
                  className="ac-com-input"
                  style={{ flex: '1 1 240px' }}
                  value={noteArtifactUrl}
                  onChange={(e) => setNoteArtifactUrl(e.target.value)}
                  placeholder={t('可选：GitHub / Notebook / Demo 链接 (https://...)', 'Optional artifact link (https://...)')}
                />
                <button
                  type="submit"
                  className="ac-com-btn ac-com-btn-primary"
                  disabled={submittingNote}
                >
                  <IconSend size={14} />
                  {submittingNote ? t('发布中...', 'Publishing...') : t('发布笔记', 'Publish Note')}
                </button>
              </div>
            </form>
          )}

          {loadingPosts && notesPosts.length === 0 ? (
            <div className="ac-com-panel" style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
              {t('正在加载笔记广场...', 'Loading learning notes...')}
            </div>
          ) : notesPosts.length === 0 ? (
            <div className="ac-com-panel" style={{ textAlign: 'center', padding: 30, color: 'var(--ink-2, #52525b)' }}>
              {t('暂无匹配的共学笔记，点击上方按钮写下第一篇吧！', 'No notes found yet. Click above to write the first note!')}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {notesPosts.map((post) => renderPostCard(post, 'checkin_note'))}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 3: Extra-Chapter Co-Creation PRs ==================== */}
      {activeTab === 'extra_chapter' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            className="ac-com-panel"
            style={{ background: 'var(--ai-core-wash, #eaf5f6)', borderColor: 'var(--ai-core-edge, #a7d4d9)' }}
          >
            <div className="ac-com-row" style={{ alignItems: 'center' }}>
              <div style={{ maxWidth: 740 }}>
                <strong style={{ fontSize: 15, color: 'var(--ai-core-ink, #0b4951)' }}>
                  {t('Extra-Chapter 学习者共创提案机制 (Datawhale Inspired)', 'Extra-Chapter Learner Co-Creation PRs')}
                </strong>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink-2, #52525b)', lineHeight: 1.55 }}>
                  {t(
                    '欢迎学员与导师以开源 PR 方式为千课体系贡献前沿论文拆解、微项目实验靶场、本土商业案例或补充题库。所有提案必须签署 DCO 并选用 MIT / Apache-2.0 / CC-BY-4.0 / Original 绿标协议。',
                    'Submit community paper teardowns, micro-project labs, or domain case studies as Extra-Chapter PRs. All proposals require DCO sign-off and a Green SPDX license.',
                  )}
                </p>
              </div>
              <button
                type="button"
                className="ac-com-btn ac-com-btn-primary"
                onClick={() => setPrComposerOpen((v) => !v)}
              >
                <IconPlus size={14} />
                {prComposerOpen ? t('收起提案表单', 'Close PR Form') : t('发起 Extra-Chapter PR', 'Submit Extra-Chapter PR')}
              </button>
            </div>
          </div>

          {prComposerOpen && (
            <form className="ac-com-panel" onSubmit={(e) => void handleSubmitExtraChapterPr(e)}>
              <strong style={{ fontSize: 15 }}>{t('新建 Extra-Chapter 共创提案', 'New Extra-Chapter Co-Creation Proposal')}</strong>
              <div className="ac-com-grid-2">
                <input
                  type="text"
                  className="ac-com-input"
                  value={prTitle}
                  onChange={(e) => setPrTitle(e.target.value)}
                  placeholder={t('提案标题（例如：Extra-Chapter · DeepSeek MLA 显存压缩手算与实验）', 'Proposal title')}
                  required
                />
                <select
                  className="ac-com-select"
                  value={prKind}
                  onChange={(e) => setPrKind(e.target.value)}
                >
                  {PROPOSAL_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {isEn ? k.en : k.zh}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ac-com-grid-2">
                <select
                  className="ac-com-select"
                  value={prPillar}
                  onChange={(e) => setPrPillar(e.target.value as PillarId)}
                >
                  {PILLARS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {`${p.code} · ${isEn ? p.en : p.zh}`}
                    </option>
                  ))}
                </select>
                <select
                  className="ac-com-select"
                  value={prDept}
                  onChange={(e) => setPrDept(e.target.value)}
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {`${d.id} · ${isEn ? d.en : d.zh}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ac-com-grid-2">
                <input
                  type="text"
                  className="ac-com-input"
                  value={prCourseId}
                  onChange={(e) => setPrCourseId(e.target.value)}
                  placeholder={t('挂载目标课程编号 (如 KNW-02-001)', 'Parent course code (e.g. KNW-02-001)')}
                />
                <select
                  className="ac-com-select"
                  value={prLicense}
                  onChange={(e) => setPrLicense(e.target.value)}
                >
                  {GREEN_LICENSES.map((lic) => (
                    <option key={lic} value={lic}>
                      {`GREEN SPDX: ${lic}`}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={4}
                className="ac-com-textarea"
                value={prContent}
                onChange={(e) => setPrContent(e.target.value)}
                placeholder={t(
                  '说明本章补充了哪些前置课程尚未覆盖的前沿知识或动手实验、预期学时与验收标准...',
                  'Describe the gap this Extra-Chapter fills, hands-on deliverable, and verification criteria...',
                )}
                required
              />

              <input
                type="url"
                className="ac-com-input"
                value={prArtifactUrl}
                onChange={(e) => setPrArtifactUrl(e.target.value)}
                placeholder={t('开源仓库 / Notebook / PR 预览链接 (https://...)', 'Repo / Notebook / PR URL (https://...)')}
              />

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '9px 11px',
                  borderRadius: 9,
                  background: prDcoSigned ? '#edf7f2' : 'var(--paper, #faf8f5)',
                  border: `1px solid ${prDcoSigned ? '#b7dfc9' : '#cdc5b7'}`,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={prDcoSigned}
                  onChange={(e) => setPrDcoSigned(e.target.checked)}
                  style={{ marginTop: 2, accentColor: '#1b7f56' }}
                />
                <span>
                  <strong>{t('DCO 原创与绿标合规确认：', 'DCO & Green License Sign-off: ')}</strong>
                  {t(
                    '我声明本提案内容不含 CC BY-NC / ND / GPL / 商业受版权保护搬运材料，并按所选绿标许可向社区开放。',
                    'I certify this proposal contains no CC BY-NC/ND/GPL or proprietary copied material and is contributed under the selected green license.',
                  )}
                </span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="ac-com-btn ac-com-btn-primary"
                  disabled={submittingPr}
                >
                  <IconSend size={14} />
                  {submittingPr ? t('提交中...', 'Submitting...') : t('提交 Extra-Chapter PR', 'Submit Proposal')}
                </button>
              </div>
            </form>
          )}

          {loadingPosts && extraPosts.length === 0 ? (
            <div className="ac-com-panel" style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
              {t('正在加载 Extra-Chapter 共创提案...', 'Loading Extra-Chapter PRs...')}
            </div>
          ) : extraPosts.length === 0 ? (
            <div className="ac-com-panel" style={{ textAlign: 'center', padding: 30, color: 'var(--ink-2, #52525b)' }}>
              {t('暂无共创提案，欢迎发起首个 Extra-Chapter！', 'No Extra-Chapter PRs yet. Submit the first proposal!')}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {extraPosts.map((post) => renderPostCard(post, 'extra_chapter_pr'))}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 4: 4-Line Repro Q&A & Contributor Leaderboard ==================== */}
      {activeTab === 'qa_leaderboard' && (
        <div className="ac-com-qa-layout">
          {/* Left: 4-Line Repro Q&A */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <form className="ac-com-panel" onSubmit={(e) => void handleSubmitQa(e)}>
              <div>
                <strong style={{ fontSize: 15.5 }}>
                  {t('4 行可复现问答互助（强制结构化模板）', '4-Line Reproducible Q&A Composer')}
                </strong>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ink-2, #52525b)' }}>
                  {t(
                    '告别「跑不通怎么办」式的模糊提问，按 Context / Expected / Actual / Tried 四行描述，让同伴与导师 1 分钟定位根因。',
                    'Fill Context, Expected, Actual, and Tried so peers and mentors can diagnose the exact root cause quickly.',
                  )}
                </p>
              </div>

              <div className="ac-com-grid-2">
                <input
                  type="text"
                  className="ac-com-input"
                  value={qaTitle}
                  onChange={(e) => setQaTitle(e.target.value)}
                  placeholder={t('问题一句话标题 *', 'Concise question title *')}
                  required
                />
                <div className="ac-com-grid-2">
                  <select
                    className="ac-com-select"
                    value={qaPillar}
                    onChange={(e) => setQaPillar(e.target.value as PillarId)}
                  >
                    {PILLARS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {isEn ? p.en : p.zh}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="ac-com-input"
                    value={qaCourseId}
                    onChange={(e) => setQaCourseId(e.target.value)}
                    placeholder={t('关联课号 (如 LAB-02-001)', 'Course code')}
                  />
                </div>
              </div>

              <div className="ac-com-grid-2">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: 'var(--ai-core-ink, #0b4951)' }}>
                  <span>1. Context ({t('课程/环境/输入参数', 'Course / Environment / Input')}) *</span>
                  <input
                    type="text"
                    className="ac-com-input"
                    value={qaContext}
                    onChange={(e) => setQaContext(e.target.value)}
                    placeholder={t('例：Attention Lab，d_k=64，seq_len=16，开启因果掩码', 'e.g. Attention Lab, d_k=64, seq_len=16, causal mask on')}
                    required
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: 'var(--ai-core-ink, #0b4951)' }}>
                  <span>2. Expected ({t('预期现象或公式结果', 'Expected output')}) *</span>
                  <input
                    type="text"
                    className="ac-com-input"
                    value={qaExpected}
                    onChange={(e) => setQaExpected(e.target.value)}
                    placeholder={t('例：上三角注意力权重应严格等于 0，每行之和为 1', 'e.g. Upper-triangle weights = 0, each row sums to 1')}
                    required
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: 'var(--ai-core-ink, #0b4951)' }}>
                  <span>3. Actual ({t('实际报错或观测值', 'Actual output / error')}) *</span>
                  <input
                    type="text"
                    className="ac-com-input"
                    value={qaActual}
                    onChange={(e) => setQaActual(e.target.value)}
                    placeholder={t('例：第 1 行 Softmax 出现 NaN，其余行正常', 'e.g. Row 0 Softmax outputs NaN while other rows pass')}
                    required
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: 'var(--ai-core-ink, #0b4951)' }}>
                  <span>4. Tried ({t('已经排查过的假设', 'What you already tried')}) *</span>
                  <input
                    type="text"
                    className="ac-com-input"
                    value={qaTried}
                    onChange={(e) => setQaTried(e.target.value)}
                    placeholder={t('例：打印了 logits，发现把掩码加在 Softmax 之后而非之前', 'e.g. Logged logits; checked mask dtype and -inf fill order')}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="ac-com-btn ac-com-btn-primary"
                  disabled={submittingQa}
                >
                  <IconSend size={14} />
                  {submittingQa ? t('提交中...', 'Posting...') : t('提交 4 行复现提问', 'Post 4-Line Question')}
                </button>
              </div>
            </form>

            {loadingPosts && qaPosts.length === 0 ? (
              <div className="ac-com-panel" style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
                {t('正在加载问答帖子...', 'Loading Q&A threads...')}
              </div>
            ) : qaPosts.length === 0 ? (
              <div className="ac-com-panel" style={{ textAlign: 'center', padding: 28, color: 'var(--ink-2, #52525b)' }}>
                {t('暂无问答帖子，欢迎提交第一个 4 行复现问题！', 'No Q&A posts yet. Ask the first reproducible question!')}
              </div>
            ) : (
              qaPosts.map((post) => renderPostCard(post, 'qa_help'))
            )}
          </div>

          {/* Right: Live Contributor Leaderboard */}
          <aside className="ac-com-panel" style={{ position: 'sticky', top: 14 }}>
            <div className="ac-com-row" style={{ alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                  {t('开源共学贡献榜', 'Contributor Leaderboard')}
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-3, #71717a)' }}>
                  {t('打卡 · Extra-Chapter · 有效解答 · 上传课程实时累计', 'Points from check-ins, Extra-Chapters, helpful answers & courses')}
                </p>
              </div>
              <button type="button" className="ac-com-btn" onClick={() => void fetchLeaderboard()}>
                <IconRefresh size={13} />
              </button>
            </div>

            {loadingBoard && leaderboard.contributors.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
                {t('正在刷新排行榜...', 'Refreshing leaderboard...')}
              </div>
            ) : leaderboard.contributors.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--ink-2, #52525b)', padding: 16, textAlign: 'center' }}>
                {t('暂无上榜贡献者，完成今日打卡即可上榜！', 'No contributors yet. Post a check-in to get ranked!')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {leaderboard.contributors.map((row, idx) => {
                  const rank = idx + 1;
                  const rankBg =
                    rank === 1 ? '#c84b15' : rank === 2 ? '#0f5c66' : rank === 3 ? '#1b7f56' : '#ebe5db';
                  const rankInk = rank <= 3 ? '#ffffff' : '#52525b';
                  return (
                    <div
                      key={row.user_id}
                      style={{
                        padding: '11px 12px',
                        borderRadius: 11,
                        background: 'var(--paper, #faf8f5)',
                        border: '1px solid var(--rule, #e6e0d5)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                        <span
                          className="num"
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 8,
                            background: rankBg,
                            color: rankInk,
                            fontSize: 12.5,
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flex: 'none',
                          }}
                        >
                          {rank}
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 13.5 }}>{row.name}</strong>
                            {row.role === 'mentor' && (
                              <span
                                className="ac-com-badge"
                                style={{ background: '#fff4ed', borderColor: '#f3c8b2', color: '#a63c0e', fontSize: 10.5 }}
                              >
                                {t('导师', 'Mentor')}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className="num"
                          style={{
                            fontSize: 15,
                            fontWeight: 800,
                            color: 'var(--signal-ink, #a63c0e)',
                          }}
                        >
                          {row.points} pt
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                          gap: 4,
                          fontSize: 11.5,
                          color: 'var(--ink-2, #52525b)',
                        }}
                      >
                        <span>{t(`打卡 ${row.checkins}`, `Check-in ${row.checkins}`)}</span>
                        <span>{t(`共创 ${row.extra_chapters}`, `PR ${row.extra_chapters}`)}</span>
                        <span>{t(`解答 ${row.helpful_answers}`, `Ans ${row.helpful_answers}`)}</span>
                        <span>{t(`建课 ${row.uploaded_courses}`, `Course ${row.uploaded_courses}`)}</span>
                      </div>

                      {Array.isArray(row.badges) && row.badges.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {row.badges.map((b, bIdx) => {
                            const badgeLabel =
                              typeof b === 'string'
                                ? b
                                : (isEn ? b.label_en || b.label_zh : b.label_zh || b.label_en) ||
                                  b.id ||
                                  '';
                            return (
                              <span
                                key={typeof b === 'string' ? bIdx : b.id || bIdx}
                                className="ac-com-badge"
                                style={{
                                  background: '#ffffff',
                                  borderColor: '#cdc5b7',
                                  color: '#3f3f46',
                                  fontSize: 11,
                                }}
                              >
                                {badgeLabel}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ==================== Squad Daily Check-in Drawer ==================== */}
      {checkinSquad && (
        <div
          className="ac-com-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setCheckinSquad(null)}
        >
          <div className="ac-com-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <span className="ac-com-eyebrow">{t('组队营每日公开打卡', 'Squad Daily Check-in')}</span>
                <h3 style={{ margin: '6px 0 0', fontSize: 18, fontWeight: 800 }}>
                  {isEn ? checkinSquad.title_en || checkinSquad.title_zh : checkinSquad.title_zh}
                </h3>
              </div>
              <button type="button" className="ac-com-btn" onClick={() => setCheckinSquad(null)}>
                <IconClose size={14} />
              </button>
            </div>

            <form
              className="ac-com-panel"
              onSubmit={(e) => void handleSubmitSquadCheckin(e)}
            >
              <strong style={{ fontSize: 14 }}>{t('提交今日打卡记录', 'Post Today Check-in')}</strong>
              <div className="ac-com-grid-2">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>{t('打卡天数 (Day)', 'Day Number')}</span>
                  <input
                    type="number"
                    min={1}
                    max={checkinSquad.duration_days || 60}
                    className="ac-com-input"
                    value={checkinDayNo}
                    onChange={(e) => setCheckinDayNo(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>{t('对应课程编号', 'Course Code')}</span>
                  <input
                    type="text"
                    className="ac-com-input"
                    value={checkinCourseId}
                    onChange={(e) => setCheckinCourseId(e.target.value)}
                    placeholder="KNW-02-001"
                  />
                </label>
              </div>
              <textarea
                rows={4}
                className="ac-com-textarea"
                value={checkinNote}
                onChange={(e) => setCheckinNote(e.target.value)}
                placeholder={t(
                  '写下今天学懂的核心结论、亲手跑出的实验数据，或遇到的 1 个卡点...',
                  'Share today key takeaway, measured lab result, or one blocker...',
                )}
                required
              />
              <input
                type="url"
                className="ac-com-input"
                value={checkinArtifact}
                onChange={(e) => setCheckinArtifact(e.target.value)}
                placeholder={t('可选：笔记 / 代码 / 截图产物链接 (https://...)', 'Optional artifact URL (https://...)')}
              />
              <button
                type="submit"
                className="ac-com-btn ac-com-btn-primary"
                disabled={submittingCheckin}
              >
                <IconCheck size={14} />
                {submittingCheckin ? t('打卡提交中...', 'Submitting...') : t(`提交 Day ${checkinDayNo} 打卡`, `Submit Day ${checkinDayNo} Check-in`)}
              </button>
            </form>

            <div className="ac-com-panel">
              <strong style={{ fontSize: 14 }}>
                {t(
                  `营内打卡记录 (${Array.isArray(checkinSquad.checkins) ? checkinSquad.checkins.length : 0})`,
                  `Recent Check-ins (${Array.isArray(checkinSquad.checkins) ? checkinSquad.checkins.length : 0})`,
                )}
              </strong>
              {!Array.isArray(checkinSquad.checkins) || checkinSquad.checkins.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--ink-3, #71717a)' }}>
                  {t('暂无打卡记录，来成为本营今天第一个打卡的人！', 'No check-ins yet. Be the first to post today!')}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {checkinSquad.checkins.map((ck) => (
                    <div
                      key={ck.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: 'var(--paper, #faf8f5)',
                        border: '1px solid var(--rule, #e6e0d5)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }}>
                        <span
                          className="ac-com-badge num"
                          style={{ background: '#fff4ed', borderColor: '#f3c8b2', color: '#a63c0e' }}
                        >
                          {`Day ${ck.day_no}`}
                        </span>
                        <strong>{ck.name || ck.user_name || ck.author_name || ck.user_id || t('共学成员', 'Member')}</strong>
                        {ck.course_id && (
                          <button
                            type="button"
                            className="ac-com-code-btn"
                            onClick={() => onOpenCourse?.(ck.course_id as string)}
                          >
                            {ck.course_id}
                          </button>
                        )}
                        <span style={{ marginLeft: 'auto', color: 'var(--ink-3, #71717a)' }}>
                          {formatDateShort(ck.created_at, lang)}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--ink, #18181b)', whiteSpace: 'pre-wrap' }}>
                        {ck.note}
                      </div>
                      {ck.artifact_url && (
                        <a
                          href={ck.artifact_url}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 12,
                            color: 'var(--ai-core-ink, #0b4951)',
                            fontWeight: 600,
                          }}
                        >
                          <IconExternal size={12} />
                          {ck.artifact_url}
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== Launch New Study Squad Modal ==================== */}
      {launchModalOpen && (
        <div
          className="ac-com-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setLaunchModalOpen(false)}
        >
          <form
            className="ac-com-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleCreateSquad(e)}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                {t('发起新的 14-28 天组队学习营', 'Launch a New Study Squad')}
              </h3>
              <button type="button" className="ac-com-btn" onClick={() => setLaunchModalOpen(false)}>
                <IconClose size={14} />
              </button>
            </div>

            <div className="ac-com-grid-2">
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('学习营中文名 *', 'Squad Title (Chinese) *')}</span>
                <input
                  type="text"
                  className="ac-com-input"
                  value={newSquadTitleZh}
                  onChange={(e) => setNewSquadTitleZh(e.target.value)}
                  placeholder={t('例如：21 天手搓 Transformer 与 KV 推理营', 'e.g. 21-Day Transformer & KV Inference Squad')}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('学习营英文名', 'Squad Title (English)')}</span>
                <input
                  type="text"
                  className="ac-com-input"
                  value={newSquadTitleEn}
                  onChange={(e) => setNewSquadTitleEn(e.target.value)}
                  placeholder="21-Day Transformer & KV Inference Squad"
                />
              </label>
            </div>

            <div className="ac-com-grid-2">
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('所属课程柱', 'Academic Pillar')}</span>
                <select
                  className="ac-com-select"
                  value={newSquadPillar}
                  onChange={(e) => setNewSquadPillar(e.target.value as PillarId)}
                >
                  {PILLARS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {isEn ? p.en : p.zh}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('所属学科系', 'Department')}</span>
                <select
                  className="ac-com-select"
                  value={newSquadDept}
                  onChange={(e) => setNewSquadDept(e.target.value)}
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {`${d.id} · ${isEn ? d.en : d.zh}`}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="ac-com-grid-2">
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('周期天数 (14-28 天)', 'Duration (Days)')}</span>
                <select
                  className="ac-com-select"
                  value={newSquadDuration}
                  onChange={(e) => setNewSquadDuration(Number(e.target.value))}
                >
                  <option value={14}>{t('14 天冲刺营', '14-Day Sprint')}</option>
                  <option value={21}>{t('21 天深度学习营', '21-Day Deep Cohort')}</option>
                  <option value={28}>{t('28 天项目实战营', '28-Day Project Cohort')}</option>
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
                <span>{t('目标课程编号（逗号分隔）', 'Target Course Codes')}</span>
                <input
                  type="text"
                  className="ac-com-input"
                  value={newSquadCourses}
                  onChange={(e) => setNewSquadCourses(e.target.value)}
                  placeholder="KNW-02-001, LAB-02-003"
                />
              </label>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
              <span>{t('结营目标与产出说明（中文）', 'Cohort Goal (Chinese)')}</span>
              <textarea
                rows={2}
                className="ac-com-textarea"
                value={newSquadGoalZh}
                onChange={(e) => setNewSquadGoalZh(e.target.value)}
                placeholder={t('例如：结营时每位成员跑通 3 组注意力缩放实验并提交 1 篇公开笔记。', 'e.g. Complete 3 scaling runs and publish 1 note by graduation.')}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, fontWeight: 700 }}>
              <span>{t('结营目标与产出说明（英文，可选）', 'Cohort Goal (English, optional)')}</span>
              <textarea
                rows={2}
                className="ac-com-textarea"
                value={newSquadGoalEn}
                onChange={(e) => setNewSquadGoalEn(e.target.value)}
                placeholder="Complete 3 scaling runs and publish 1 learning note."
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="ac-com-btn" onClick={() => setLaunchModalOpen(false)}>
                {t('取消', 'Cancel')}
              </button>
              <button
                type="submit"
                className="ac-com-btn ac-com-btn-primary"
                disabled={creatingSquad}
              >
                <IconCheck size={14} />
                {creatingSquad ? t('正在创建...', 'Launching...') : t('确认发起学习营', 'Launch Study Squad')}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className={`ac-com-toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
};

export default CommunityHubPage;
