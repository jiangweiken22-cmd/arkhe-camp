import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ContentStatus,
  PreviewDimensionScore,
  PreviewResponse,
  StationNumber,
  Track,
} from '@contracts/tutor-api';
import { getLocalizedTrackConfig, getStationConfig } from '@/config/tracks';
import {
  AUDIENCE_MODES,
  audienceModeToTrack,
  inferAudienceModeFromAccount,
  normalizeTrack,
  useI18n,
  type AudienceMode,
} from '@/i18n';
import { registerLearningProgressSyncHandler, updateCoursePathProgress } from '@/utils/dualCore';
import {
  evaluatePublishGate,
  getCardsForStationAndTrack,
  getPublishedLectures,
  getPublishedRanges,
  getTemplateById,
  loadOfflineContent,
  setLoadedContent,
} from '@/data/contentRegistry';
import { buildBuiltinD6ContentWrappers } from '@/data/d6Builtins';
import { handoffToArkheOsOnApi, loadLocalPredictions, loadLocalTwins } from '@/services/d6Api';
import type { CourseTrackId, ExtendedLabTabId } from '@/data/coursePaths';
import type { StudioHubTab } from '@/components/studios/StudiosHub';
import type { ArkheOsVetoPayload } from '@/components/studios/DebateArenaPage';
import {
  checkPocketBaseHealth,
  claimKidOnPb,
  createContentItemOnPb,
  createEvidenceOnPb,
  createHandRaiseOnPb,
  createProjectOnPb,
  createSubmissionOnPb,
  ensureStationOnPb,
  exemptEvidenceReceiptOnPb,
  fetchMentorTakeover,
  flushSubmissionContentKeepaliveOnPb,
  getPbAuthUser,
  gradeSubmissionOnPb,
  isPbAuthenticated,
  loadKidWorkspaceFromPb,
  loadMentorDeskFromPb,
  logoutPocketBase,
  releaseKidOnPb,
  saveLearningProgressToPb,
  sendMentorMessageOnPb,
  submitSubmissionOnPb,
  updateContentItemStatusOnPb,
  updateKidTrackOnPb,
  updateSubmissionContentOnPb,
  upsertCardUsageOnPb,
} from '@/services/pb';
import type {
  BuildBenchZone,
  BuildVersionRecord,
  CardUsageRecord,
  ContentItemWrapper,
  EvidenceItem,
  EvidenceReceiptRecord,
  ExplainMessage,
  HandRaiseRecord,
  KnowledgeCardData,
  MentorKidRow,
  PanelRunRecord,
  PredictionRecord,
  ProjectRecord,
  RangeData,
  RealPersonTwin,
  RsiHarvestProposal,
  StationProgress,
  SubmissionRecord,
  UserAccount,
} from '@/types/domain';
import { AuthModal } from '@/components/AuthModal';
import { IconBrandMark, IconPlus } from '@/components/Icons';
import { WarmPaperSkeleton } from '@/components/WarmPaperSkeleton';
import type { WorkSaveStatus } from '@/components/WorkCanvas';

const WorkbenchPage = lazy(() =>
  import('@/pages/WorkbenchPage').then((m) => ({ default: m.WorkbenchPage })),
);

const MentorDeskPage = lazy(() =>
  import('@/pages/MentorDeskPage').then((m) => ({ default: m.MentorDeskPage })),
);
const PortfolioPage = lazy(() =>
  import('@/pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage })),
);
const BuildBenchPage = lazy(() =>
  import('@/pages/BuildBenchPage').then((m) => ({ default: m.BuildBenchPage })),
);
const AiEnlightenmentHub = lazy(() =>
  import('@/pages/AiEnlightenmentHub').then((m) => ({ default: m.AiEnlightenmentHub })),
);
const CoursePathPage = lazy(() =>
  import('@/pages/CoursePathPage').then((m) => ({ default: m.CoursePathPage })),
);
const ImmersiveClassroomPage = lazy(() =>
  import('@/pages/ImmersiveClassroomPage').then((m) => ({ default: m.ImmersiveClassroomPage })),
);
const DeepTutorPanel = lazy(() =>
  import('@/components/DeepTutorPanel').then((m) => ({ default: m.DeepTutorPanel })),
);
const StudiosHub = lazy(() =>
  import('@/components/studios/StudiosHub').then((m) => ({ default: m.StudiosHub })),
);
const CatalogBrowserPanel = lazy(() =>
  import('@/components/CatalogBrowserPanel').then((m) => ({ default: m.CatalogBrowserPanel })),
);
const CourseUploadStudioPage = lazy(() =>
  import('@/pages/CourseUploadStudioPage').then((m) => ({ default: m.CourseUploadStudioPage })),
);
const CommunityHubPage = lazy(() =>
  import('@/pages/CommunityHubPage').then((m) => ({ default: m.CommunityHubPage })),
);
const ReceiptPublicPage = lazy(() =>
  import('@/pages/ReceiptPublicPage').then((m) => ({ default: m.ReceiptPublicPage })),
);

const OFFLINE_SUBMISSIONS_KEY = 'yuandian:offline:submissions:v1';

const GUEST_ACCOUNT: UserAccount = {
  id: 'guest',
  email: '',
  name: '未登录访客',
  role: 'kid',
  track: 'senior',
};

function loadOfflineSubmissions(fallback: SubmissionRecord[]): SubmissionRecord[] {
  try {
    const raw = localStorage.getItem(OFFLINE_SUBMISSIONS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as SubmissionRecord[];
    }
  } catch {
    // 存储损坏或隐私模式时回退种子数据
  }
  return fallback;
}

type AppView =
  | 'workbench'
  | 'courses'
  | 'catalog'
  | 'studio'
  | 'community'
  | 'ai-core'
  | 'build'
  | 'studios'
  | 'classroom'
  | 'deeptutor'
  | 'mentor'
  | 'portfolio';

function readInitialRoute(): {
  view: AppView;
  studioTab: StudioHubTab;
  classroomSourceType?: string;
  classroomSourceId?: string;
  classroomCustomTopic?: string;
  catalogPillar?: string;
  catalogCourseId?: string;
  accountId: string;
  receiptToken: string | null;
  sharePortfolioToken: string | null;
  collabRoomId: string | null;
  collabCode: string | null;
} {
  const pathMatch = window.location.pathname.match(/^\/receipt\/([^/]+)$/);
  const params = new URLSearchParams(window.location.search);
  const receiptToken = pathMatch
    ? decodeURIComponent(pathMatch[1])
    : params.get('receipt');
  const sharePortfolioToken = params.get('share_portfolio');
  const collabRoomId = params.get('room');
  const collabCode = params.get('code');
  const v = params.get('view');
  const tabParam = params.get('tab');
  const studioTab: StudioHubTab =
    tabParam === 'debates' || v === 'debates'
      ? 'debates'
      : tabParam === 'arkhesim' || v === 'arkhesim'
        ? 'arkhesim'
        : 'seminars';
  const view: AppView =
    v === 'mentor' ||
    v === 'portfolio' ||
    v === 'workbench' ||
    v === 'courses' ||
    v === 'catalog' ||
    v === 'studio' ||
    v === 'community' ||
    v === 'build' ||
    v === 'ai-core' ||
    v === 'studios' ||
    v === 'classroom' ||
    v === 'deeptutor'
      ? v
      : v === 'course-path' || v === 'curriculum'
        ? 'courses'
        : v === 'catalog-browser' || v === 'courses-catalog'
          ? 'catalog'
          : v === 'upload' || v === 'upload-studio' || v === 'course-studio'
            ? 'studio'
            : v === 'community-hub' || v === 'squads'
              ? 'community'
              : v === 'enlightenment' || v === 'labs'
                ? 'ai-core'
                : v === 'seminars' || v === 'debates' || v === 'arkhesim'
                  ? 'studios'
                  : v === 'openmaic'
                    ? 'classroom'
                    : v === 'tutor'
                      ? 'deeptutor'
                      : 'workbench';
  const accountId = params.get('account') || GUEST_ACCOUNT.id;
  return {
    view,
    studioTab,
    classroomSourceType: params.get('source_type') || undefined,
    classroomSourceId: params.get('source_id') || undefined,
    classroomCustomTopic: params.get('topic') || undefined,
    catalogPillar: params.get('pillar') || undefined,
    catalogCourseId: params.get('course') || undefined,
    accountId,
    receiptToken,
    sharePortfolioToken,
    collabRoomId,
    collabCode,
  };
}

function decodePortfolioSharePayload(raw: string): Record<string, unknown> | null {
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function mergeD6BuiltinContent(items: ContentItemWrapper[]): ContentItemWrapper[] {
  const existingIds = new Set(items.map((i) => i.id));
  const extras = buildBuiltinD6ContentWrappers().filter((w) => !existingIds.has(w.id));
  return [...items, ...extras];
}

export const App: React.FC = () => {
  const { locale, isEn, toggleLocale, tr, audienceMode, setAudienceMode } = useI18n();
  const initRoute = readInitialRoute();

  const [publicReceiptToken, setPublicReceiptToken] = useState<string | null>(initRoute.receiptToken);
  const [sharedPortfolioData, setSharedPortfolioData] = useState<Record<string, unknown> | null>(() =>
    initRoute.sharePortfolioToken ? decodePortfolioSharePayload(initRoute.sharePortfolioToken) : null,
  );
  const [accounts, setAccounts] = useState<UserAccount[]>([GUEST_ACCOUNT]);
  const [activeAccountId, setActiveAccountId] = useState<string>(initRoute.accountId);
  const [activeView, setActiveView] = useState<AppView>(initRoute.view);
  const [aiHubHall, setAiHubHall] = useState<'labs' | 'frontier' | 'curriculum'>('labs');
  const [aiHubLab, setAiHubLab] = useState<ExtendedLabTabId>('tokenizer');
  const [studioTab, setStudioTab] = useState<StudioHubTab>(initRoute.studioTab);
  const [classroomSource, setClassroomSource] = useState<{
    sourceType?: string;
    sourceId?: string;
    customTopic?: string;
  }>({
    sourceType: initRoute.classroomSourceType,
    sourceId: initRoute.classroomSourceId,
    customTopic: initRoute.classroomCustomTopic,
  });
  const [catalogTarget, setCatalogTarget] = useState<{
    pillar?: string;
    courseId?: string;
  }>({
    pillar: initRoute.catalogPillar,
    courseId: initRoute.catalogCourseId,
  });
  const [deepTutorContext, setDeepTutorContext] = useState<{
    activeLessonId?: string;
    activeLabId?: string;
    initialQuery?: string;
  }>({});
  const [selectedCourseTrack, setSelectedCourseTrack] = useState<CourseTrackId>(() =>
    audienceMode === 'explorer' ? 'track_a' : audienceMode === 'adult' ? 'adult' : 'track_b',
  );
  const [arkheOsVetoReceipt, setArkheOsVetoReceipt] = useState<{
    status: 'submitting' | 'dispatched' | 'offline';
    handoffId?: string;
    message: string;
    payload: ArkheOsVetoPayload;
  } | null>(null);
  const [buildZone, setBuildZone] = useState<BuildBenchZone>('prompt');
  const [buildContextCard, setBuildContextCard] = useState<KnowledgeCardData | null>(null);
  const [requestedCardId, setRequestedCardId] = useState<string | null>(null);
  const [pendingWhiteboardSketch, setPendingWhiteboardSketch] = useState<{
    base64: string;
    dataUrl: string;
    fileName: string;
    roomId: string;
  } | null>(null);
  const [buildsByProject, setBuildsByProject] = useState<Record<string, BuildVersionRecord[]>>({});
  const [twins, setTwins] = useState<RealPersonTwin[]>([]);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [panelRuns, setPanelRuns] = useState<PanelRunRecord[]>([]);
  const [pbOnline, setPbOnline] = useState<boolean>(false);
  const [pbLoggedIn, setPbLoggedIn] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectVision, setNewProjectVision] = useState('');

  const [projectsByOwner, setProjectsByOwner] = useState<Record<string, ProjectRecord>>({});
  const [progressByProject, setProgressByProject] = useState<Record<string, StationProgress[]>>({});
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [activeSubmissionByKey, setActiveSubmissionByKey] = useState<Record<string, string>>({});
  const [explainByProject, setExplainByProject] = useState<Record<string, ExplainMessage[]>>({});
  const [explainSessionByKey, setExplainSessionByKey] = useState<Record<string, string>>({});
  const [hintLevelByProject, setHintLevelByProject] = useState<Record<string, 0 | 1 | 2 | 3>>({});
  const [cardUsages, setCardUsages] = useState<CardUsageRecord[]>([]);
  const [handRaises, setHandRaises] = useState<HandRaiseRecord[]>([]);
  const [mentorKids, setMentorKids] = useState<MentorKidRow[]>([]);
  const [contentItems, setContentItems] = useState<ContentItemWrapper[]>([]);
  const [contentLoaded, setContentLoaded] = useState<boolean>(false);

  const demoAccountIdsRef = useRef<Set<string>>(new Set());
  const seedSubmissionsRef = useRef<SubmissionRecord[]>([]);

  // 每次渲染前同步到运行时内容仓，供子组件同步读取
  setLoadedContent(contentItems);

  const submissionsRef = useRef(submissions);
  submissionsRef.current = submissions;
  const mentorKidsRef = useRef(mentorKids);
  mentorKidsRef.current = mentorKids;
  const contentItemsRef = useRef(contentItems);
  contentItemsRef.current = contentItems;
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingSavesRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const failedSavesRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const saveSeqRef = useRef<Map<string, number>>(new Map());
  const [saveStatus, setSaveStatus] = useState<WorkSaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const persistOfflineSubmissions = useCallback((next: SubmissionRecord[]) => {
    try {
      localStorage.setItem(OFFLINE_SUBMISSIONS_KEY, JSON.stringify(next));
      setSaveError(null);
      setSaveStatus('saved');
    } catch (err) {
      console.warn('[autosave] 离线保存到 localStorage 失败', err);
      setSaveError('本地存储空间不足');
      setSaveStatus('error');
    }
  }, []);

  const flushSingleSave = useCallback((subId: string, useKeepalive: boolean) => {
    const existingTimer = saveTimersRef.current.get(subId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      saveTimersRef.current.delete(subId);
    }
    const content = pendingSavesRef.current.get(subId) ?? failedSavesRef.current.get(subId);
    pendingSavesRef.current.delete(subId);
    if (!content || !isPbAuthenticated()) return;

    const seq = (saveSeqRef.current.get(subId) ?? 0) + 1;
    saveSeqRef.current.set(subId, seq);
    setSaveStatus('saving');
    setSaveError(null);

    const req = useKeepalive
      ? flushSubmissionContentKeepaliveOnPb(subId, content)
      : updateSubmissionContentOnPb(subId, content);

    req
      .then(() => {
        if (saveSeqRef.current.get(subId) !== seq) return;
        try {
          localStorage.removeItem(`draft:${subId}`);
        } catch {
          // ignore
        }
        failedSavesRef.current.delete(subId);
        if (pendingSavesRef.current.size === 0 && failedSavesRef.current.size === 0) {
          setSaveError(null);
          setSaveStatus('saved');
        }
      })
      .catch((err: unknown) => {
        if (saveSeqRef.current.get(subId) !== seq) return;
        console.warn('[autosave] 保存草稿失败', subId, err);
        failedSavesRef.current.set(subId, content);
        setSaveError('网络异常，已暂存本地');
        setSaveStatus('error');
      });
  }, []);

  const flushAllPendingSaves = useCallback(
    (useKeepalive: boolean) => {
      if (!isPbAuthenticated()) {
        if (submissionsRef.current.length > 0) {
          try {
            localStorage.setItem(OFFLINE_SUBMISSIONS_KEY, JSON.stringify(submissionsRef.current));
          } catch {
            // ignore
          }
        }
        return;
      }
      const ids = Array.from(pendingSavesRef.current.keys());
      for (const id of ids) {
        flushSingleSave(id, useKeepalive);
      }
    },
    [flushSingleSave],
  );

  const handleRetrySave = useCallback(() => {
    if (!isPbAuthenticated()) {
      persistOfflineSubmissions(submissionsRef.current);
      return;
    }
    const ids = Array.from(
      new Set([...failedSavesRef.current.keys(), ...pendingSavesRef.current.keys()]),
    );
    if (ids.length === 0) return;
    for (const id of ids) {
      flushSingleSave(id, false);
    }
  }, [flushSingleSave, persistOfflineSubmissions]);

  // 页面切后台或关页/刷新时，把尚未发出的保存立即发出；若有未确认保存则提示用户
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && pendingSavesRef.current.size > 0) {
        flushAllPendingSaves(true);
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasPending = pendingSavesRef.current.size > 0 || saveTimersRef.current.size > 0;
      const hasFailed = failedSavesRef.current.size > 0;
      if (hasPending) {
        flushAllPendingSaves(true);
      }
      if (hasPending || hasFailed) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [flushAllPendingSaves]);

  // 仅在显式演示构建（VITE_DEMO_CONTENT=1）且未登录时懒加载离线演示包与演示种子数据
  useEffect(() => {
    if (pbLoggedIn || isPbAuthenticated()) return;
    if (import.meta.env.VITE_DEMO_CONTENT !== '1') return;
    let cancelled = false;
    Promise.all([import('@/data/seed'), loadOfflineContent()])
      .then(([seed, items]) => {
        if (cancelled || isPbAuthenticated()) return;
        demoAccountIdsRef.current = new Set(seed.DEMO_ACCOUNTS.map((a) => a.id));
        seedSubmissionsRef.current = seed.SEED_SUBMISSIONS;
        setAccounts(seed.DEMO_ACCOUNTS);
        setActiveAccountId((prev) =>
          seed.DEMO_ACCOUNTS.some((a) => a.id === prev) ? prev : seed.DEMO_ACCOUNTS[0].id,
        );
        setProjectsByOwner(seed.SEED_PROJECTS);
        setProgressByProject(seed.SEED_STATION_PROGRESS);
        setSubmissions(loadOfflineSubmissions(seed.SEED_SUBMISSIONS));
        setExplainByProject(seed.SEED_EXPLAIN_MESSAGES);
        setHintLevelByProject({ 'proj-senior-01': 2, 'proj-junior-01': 2 });
        setCardUsages(seed.SEED_CARD_USAGES);
        setHandRaises(seed.SEED_HAND_RAISES);
        setMentorKids(seed.buildSeedMentorKids());
        const merged = mergeD6BuiltinContent(items);
        setLoadedContent(merged);
        setContentItems(merged);
        setContentLoaded(true);
        // 合并演示分身与预言校准记录
        setTwins((prev) => (prev.length > 0 ? prev : seed.SEED_TWINS));
        setPredictions((prev) => (prev.length > 0 ? prev : seed.SEED_PREDICTIONS));
      })
      .catch((err) => {
        console.warn('[content] 加载离线演示内容包失败', err);
      });
    return () => {
      cancelled = true;
    };
  }, [pbLoggedIn]);

  const activeUser = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];
  const kidProfileForWorkspace =
    activeUser.role === 'mentor' || activeUser.role === 'admin' ? accounts[0] : activeUser;
  const trackConfig = useMemo(
    () => getLocalizedTrackConfig(kidProfileForWorkspace.track, audienceMode, locale),
    [kidProfileForWorkspace.track, audienceMode, locale],
  );

  // 注册 PB learning_progress 异步回写同步器
  useEffect(() => {
    if (!pbLoggedIn || !activeUser.id || activeUser.id === 'guest') {
      registerLearningProgressSyncHandler(null);
      return;
    }
    registerLearningProgressSyncHandler((projId, progress) => {
      void saveLearningProgressToPb(activeUser.id, projId, progress);
    });
    return () => registerLearningProgressSyncHandler(null);
  }, [pbLoggedIn, activeUser.id]);

  // 同步 <html data-track="..."> 与令牌密度
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-track',
      activeView === 'mentor' ? 'senior' : trackConfig.layout.typography_scale,
    );
  }, [activeView, trackConfig.layout.typography_scale]);

  useEffect(() => {
    if (publicReceiptToken) return;
    if (!authModalOpen && !pbLoggedIn && !isPbAuthenticated()) return;
    checkPocketBaseHealth().then((st) => setPbOnline(st.online));
  }, [authModalOpen, pbLoggedIn, publicReceiptToken]);

  const currentProject: ProjectRecord = projectsByOwner[kidProfileForWorkspace.id] ?? {
    id: `proj-${kidProfileForWorkspace.id}`,
    owner: kidProfileForWorkspace.id,
    title: `${kidProfileForWorkspace.name}的创业项目`,
    vision: '从身边真实小烦恼出发，做出真正帮到人的作品。',
    current_station: 2,
    status: 'active',
    created_at: new Date().toISOString().slice(0, 10),
  };

  const currentProgressList: StationProgress[] =
    progressByProject[currentProject.id] ??
    trackConfig.stations.map((s) => ({
      station: s.station,
      status:
        s.station === 1
          ? 'passed'
          : s.station === currentProject.current_station
            ? 'current'
            : trackConfig.navigation.allow_free_jump
              ? 'available'
              : 'locked',
      elapsed_minutes: s.station === currentProject.current_station ? 20 : 0,
      return_count: 0,
      hint_level_max: 0,
    }));

  const currentStation = currentProject.current_station;
  const stationSubmissions = useMemo(() => {
    const list = submissions
      .filter((s) => s.project_id === currentProject.id && s.station === currentStation)
      .sort((a, b) => a.version - b.version);
    return list;
  }, [submissions, currentProject.id, currentStation]);

  // 离线演示模式下确保任意站点都有至少一个可编辑 v1 版本
  useEffect(() => {
    if (pbLoggedIn || !contentLoaded) return;
    if (stationSubmissions.length > 0) return;
    const stCfg = getStationConfig(trackConfig, currentStation);
    const tpl = getTemplateById(stCfg.template_id);
    if (!tpl) return;
    const blankContent: Record<string, unknown> = {};
    for (const sec of tpl.sections) {
      if (sec.field_type === 'list' || sec.field_type === 'quote_list') blankContent[sec.id] = [''];
      else if (sec.field_type === 'repeat_group') blankContent[sec.id] = [];
      else blankContent[sec.id] = '';
    }
    const newSub: SubmissionRecord = {
      id: `sub-${currentProject.id}-s${currentStation}-v1`,
      project_id: currentProject.id,
      owner: kidProfileForWorkspace.id,
      station: currentStation,
      version: 1,
      template_id: tpl.id,
      content: blankContent,
      status: 'draft',
      evidence: [],
      feedbacks: [],
    };
    setSubmissions((prev) => {
      const next = [...prev, newSub];
      try {
        localStorage.setItem(OFFLINE_SUBMISSIONS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [pbLoggedIn, contentLoaded, stationSubmissions.length, currentProject.id, currentStation, kidProfileForWorkspace.id, trackConfig]);

  const versionKey = `${currentProject.id}:${currentStation}`;
  const activeSubmissionId =
    activeSubmissionByKey[versionKey] &&
    stationSubmissions.some((s) => s.id === activeSubmissionByKey[versionKey])
      ? activeSubmissionByKey[versionKey]
      : stationSubmissions[stationSubmissions.length - 1]?.id ?? '';

  const stationCards = useMemo(
    () => getCardsForStationAndTrack(contentItems, currentStation, kidProfileForWorkspace.track),
    [contentItems, currentStation, kidProfileForWorkspace.track],
  );

  const publishedLectures = useMemo(
    () => getPublishedLectures(contentItems, kidProfileForWorkspace.track),
    [contentItems, kidProfileForWorkspace.track],
  );

  const publishedRanges = useMemo(
    () => getPublishedRanges(contentItems, kidProfileForWorkspace.track),
    [contentItems, kidProfileForWorkspace.track],
  );

  const publishedAllCards = useMemo(
    () =>
      contentItems
        .filter((w) => w.content_type === 'card' && w.status === 'published')
        .map((w) => w.payload as KnowledgeCardData),
    [contentItems],
  );

  const projectTwins = useMemo(() => {
    if (pbLoggedIn) {
      return twins.filter((t) => t.project_id === currentProject.id);
    }
    const local = loadLocalTwins(currentProject.id);
    const byId = new Map<string, RealPersonTwin>();
    for (const t of twins) {
      if (t.project_id === currentProject.id) byId.set(t.id, t);
    }
    for (const t of local) byId.set(t.id, t);
    return Array.from(byId.values());
  }, [twins, currentProject.id, pbLoggedIn]);

  const projectPredictions = useMemo(() => {
    if (pbLoggedIn) {
      return predictions.filter((p) => p.project_id === currentProject.id);
    }
    const local = loadLocalPredictions(currentProject.id);
    const byId = new Map<string, PredictionRecord>();
    for (const p of predictions) {
      if (p.project_id === currentProject.id) byId.set(p.id, p);
    }
    for (const p of local) byId.set(p.id, p);
    return Array.from(byId.values());
  }, [predictions, currentProject.id, pbLoggedIn]);

  const projectPanelRuns = useMemo(
    () => panelRuns.filter((r) => r.project_id === currentProject.id),
    [panelRuns, currentProject.id],
  );

  const verifiedCardIds = useMemo(
    () =>
      new Set(
        cardUsages
          .filter((u) => u.project_id === currentProject.id && u.verified_by_kid)
          .map((u) => u.card_id),
      ),
    [cardUsages, currentProject.id],
  );

  const hydrateAfterPbAuth = useCallback(async (rawUser: UserAccount) => {
    const u: UserAccount = {
      ...rawUser,
      track: normalizeTrack(rawUser.track),
    };
    for (const timer of saveTimersRef.current.values()) clearTimeout(timer);
    saveTimersRef.current.clear();
    pendingSavesRef.current.clear();
    failedSavesRef.current.clear();
    setSaveStatus('idle');
    setSaveError(null);

    setAccounts((prev) => {
      const withoutGuest =
        import.meta.env.VITE_DEMO_CONTENT === '1'
          ? prev
          : prev.filter((x) => x.id !== GUEST_ACCOUNT.id);
      const exists = withoutGuest.some((x) => x.id === u.id);
      return exists ? withoutGuest.map((x) => (x.id === u.id ? u : x)) : [u, ...withoutGuest];
    });
    setActiveAccountId(u.id);
    const liveAuth = isPbAuthenticated();
    setPbLoggedIn(liveAuth);

    if (!liveAuth) {
      setActiveView(u.role === 'mentor' || u.role === 'admin' ? 'mentor' : 'workbench');
      return;
    }

    if (u.role === 'mentor' || u.role === 'admin') {
      const desk = await loadMentorDeskFromPb();
      setMentorKids(desk.kids);
      setHandRaises(desk.handRaises);
      setLoadedContent(desk.contentItems);
      setContentItems(desk.contentItems);
      setContentLoaded(true);
      setActiveView('mentor');
      return;
    }

    const ws = await loadKidWorkspaceFromPb(u);
    setProjectsByOwner((prev) => ({ ...prev, [u.id]: ws.project }));
    setProgressByProject((prev) => ({ ...prev, [ws.project.id]: ws.progressList }));
    // 恢复上次未能同步到服务端的本地草稿备份
    let restoredAny = false;
    const restoredSubmissions = ws.submissions.map((sub) => {
      if (sub.status !== 'draft') return sub;
      try {
        const raw = localStorage.getItem(`draft:${sub.id}`);
        if (!raw) return sub;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (JSON.stringify(parsed) !== JSON.stringify(sub.content)) {
          failedSavesRef.current.set(sub.id, parsed);
          restoredAny = true;
          return { ...sub, content: parsed };
        }
        localStorage.removeItem(`draft:${sub.id}`);
      } catch {
        // ignore
      }
      return sub;
    });
    if (restoredAny) {
      setSaveStatus('error');
      setSaveError('有未同步的本地草稿，点击重试保存');
    }
    setSubmissions(restoredSubmissions);
    setActiveSubmissionByKey({});
    setExplainByProject((prev) => ({ ...prev, [ws.project.id]: ws.explainMessages }));
    if (ws.explainSessionId) {
      setExplainSessionByKey((prev) => ({
        ...prev,
        [`${ws.project.id}:${ws.project.current_station}`]: ws.explainSessionId!,
      }));
    }
    setHintLevelByProject((prev) => ({ ...prev, [ws.project.id]: ws.hintLevel }));
    setCardUsages(ws.cardUsages);
    setHandRaises(ws.handRaises);
    setTwins(ws.twins);
    setPredictions(ws.predictions);
    setPanelRuns(ws.panelRuns);
    setBuildsByProject((prev) => ({ ...prev, [ws.project.id]: ws.builds }));
    setAudienceMode(inferAudienceModeFromAccount(rawUser.track, u.birth_year, u.role));
    setLoadedContent(ws.contentItems);
    setContentItems(ws.contentItems);
    setContentLoaded(true);
    setActiveView('workbench');
  }, [setAudienceMode]);

  const handleLogout = useCallback(() => {
    for (const timer of saveTimersRef.current.values()) clearTimeout(timer);
    saveTimersRef.current.clear();
    pendingSavesRef.current.clear();
    failedSavesRef.current.clear();
    logoutPocketBase();
    setPbLoggedIn(false);
    setSaveStatus('idle');
    setSaveError(null);
    setProjectsByOwner({});
    setProgressByProject({});
    setSubmissions([]);
    setActiveSubmissionByKey({});
    setExplainByProject({});
    setExplainSessionByKey({});
    setHintLevelByProject({});
    setCardUsages([]);
    setHandRaises([]);
    setMentorKids([]);
    setTwins([]);
    setPredictions([]);
    setPanelRuns([]);
    setBuildsByProject({});
    setActiveView('workbench');
    if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
      setAccounts([GUEST_ACCOUNT]);
      setActiveAccountId(GUEST_ACCOUNT.id);
      setLoadedContent([]);
      setContentItems([]);
      setContentLoaded(false);
    }
  }, []);

  // 启动时恢复已登录 PocketBase 会话（若失效则回退离线演示模式）
  const didInitAuthRef = useRef(false);
  useEffect(() => {
    if (didInitAuthRef.current) return;
    didInitAuthRef.current = true;
    const savedUser = getPbAuthUser();
    if (!savedUser) return;
    hydrateAfterPbAuth(savedUser).catch((err) => {
      console.warn('[auth] 恢复 PocketBase 登录态失败，回退离线模式', err);
      logoutPocketBase();
      setPbLoggedIn(false);
    });
  }, [hydrateAfterPbAuth]);

  const handleSelectStation = (st: StationNumber) => {
    setProjectsByOwner((prev) => ({
      ...prev,
      [kidProfileForWorkspace.id]: { ...currentProject, current_station: st },
    }));
  };

  const handleUpdateContent = (subId: string, content: Record<string, unknown>) => {
    const nextSubmissions = submissionsRef.current.map((s) =>
      s.id === subId ? { ...s, content } : s,
    );
    submissionsRef.current = nextSubmissions;
    setSubmissions(nextSubmissions);

    if (!isPbAuthenticated()) {
      setSaveStatus('saving');
      persistOfflineSubmissions(nextSubmissions);
      return;
    }

    const sub = nextSubmissions.find((s) => s.id === subId);
    if (!sub || sub.status !== 'draft') return;
    const existingTimer = saveTimersRef.current.get(subId);
    if (existingTimer) clearTimeout(existingTimer);
    try {
      localStorage.setItem(`draft:${subId}`, JSON.stringify(content));
    } catch {
      // 存储满或隐私模式：仍继续尝试远端保存
    }
    pendingSavesRef.current.set(subId, content);
    failedSavesRef.current.delete(subId);
    setSaveStatus('saving');
    setSaveError(null);

    const timer = setTimeout(() => {
      flushSingleSave(subId, false);
    }, 300);
    saveTimersRef.current.set(subId, timer);
  };

  const handleCreateNewVersion = async () => {
    const latest = stationSubmissions[stationSubmissions.length - 1];
    const nextVer = (latest?.version ?? 0) + 1;
    const stCfg = getStationConfig(trackConfig, currentStation);
    const tpl = getTemplateById(latest?.template_id ?? stCfg.template_id);
    const clonedContent: Record<string, unknown> = latest
      ? JSON.parse(JSON.stringify(latest.content))
      : Object.fromEntries(
          tpl.sections.map((sec) => [
            sec.id,
            sec.field_type === 'list' || sec.field_type === 'quote_list'
              ? ['']
              : sec.field_type === 'repeat_group'
                ? []
                : '',
          ]),
        );

    if (isPbAuthenticated()) {
      const curProgress = currentProgressList.find((p) => p.station === currentStation);
      const pbStationId =
        latest?.pb_station_id ||
        curProgress?.pb_station_id ||
        (await ensureStationOnPb(currentProject.id, currentStation));

      const pbSub = await createSubmissionOnPb({
        owner: kidProfileForWorkspace.id,
        station: pbStationId,
        version: nextVer,
        template_id: latest?.template_id ?? stCfg.template_id,
        template_version: '0.1.0',
        content: clonedContent,
      });
      if (!pbSub) {
        throw new Error('创建新版本失败：未获取到 PocketBase 记录');
      }
      const created: SubmissionRecord = {
        id: String(pbSub.id),
        pb_station_id: pbStationId,
        project_id: currentProject.id,
        owner: kidProfileForWorkspace.id,
        station: currentStation,
        version: nextVer,
        template_id: latest?.template_id ?? stCfg.template_id,
        content: clonedContent,
        status: 'draft',
        change_summary: `基于 v${nextVer - 1} 修改迭代`,
        evidence: [],
        preview_result: null,
        feedbacks: [],
      };
      setSubmissions((prev) => [...prev, created]);
      setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: created.id }));
      return;
    }

    const created: SubmissionRecord = {
      id: `sub-${currentProject.id}-s${currentStation}-v${nextVer}-${Date.now()}`,
      project_id: currentProject.id,
      owner: kidProfileForWorkspace.id,
      station: currentStation,
      version: nextVer,
      template_id: latest?.template_id ?? stCfg.template_id,
      content: clonedContent,
      status: 'draft',
      change_summary: `基于 v${nextVer - 1} 修改迭代`,
      evidence: latest ? latest.evidence.map((e) => ({ ...e })) : [],
      preview_result: null,
      feedbacks: [],
    };
    const nextSubmissions = [...submissionsRef.current, created];
    submissionsRef.current = nextSubmissions;
    setSubmissions(nextSubmissions);
    persistOfflineSubmissions(nextSubmissions);
    setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: created.id }));
  };

  const handleSubmitVersion = async (subId: string): Promise<string | undefined> => {
    const pendingTimer = saveTimersRef.current.get(subId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      saveTimersRef.current.delete(subId);
    }
    pendingSavesRef.current.delete(subId);
    failedSavesRef.current.delete(subId);
    let stationWarning: string | undefined;
    const targetSub = submissionsRef.current.find((s) => s.id === subId);
    if (isPbAuthenticated() && targetSub) {
      if (targetSub.status === 'draft') {
        const res = await submitSubmissionOnPb(subId, targetSub.content, targetSub.pb_station_id);
        stationWarning = res?.stationWarning;
        try {
          localStorage.removeItem(`draft:${subId}`);
        } catch {
          // ignore
        }
        setSaveError(null);
        setSaveStatus('saved');
      } else {
        // 如果当前版本已提交过，自动基于最新修改创建新版本并提交
        const latest = stationSubmissions[stationSubmissions.length - 1];
        const nextVer = (latest?.version ?? targetSub.version) + 1;
        const pbStationId =
          targetSub.pb_station_id || (await ensureStationOnPb(currentProject.id, currentStation));
        const pbNew = await createSubmissionOnPb({
          owner: kidProfileForWorkspace.id,
          station: pbStationId,
          version: nextVer,
          template_id: targetSub.template_id,
          template_version: '0.1.0',
          content: targetSub.content,
        });
        if (!pbNew) throw new Error('创建提交版本失败');
        const res = await submitSubmissionOnPb(String(pbNew.id), targetSub.content, pbStationId);
        stationWarning = res?.stationWarning;
        setSaveError(null);
        setSaveStatus('saved');
        const created: SubmissionRecord = {
          ...targetSub,
          id: String(pbNew.id),
          pb_station_id: pbStationId,
          version: nextVer,
          status: 'submitted',
          submitted_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
          preview_result: null,
          feedbacks: [],
        };
        setSubmissions((prev) => [...prev, created]);
        setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: created.id }));
        return stationWarning;
      }
    }

    const nextSubmissions = submissionsRef.current.map((s) =>
      s.id === subId
        ? {
            ...s,
            status: 'submitted' as const,
            submitted_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
          }
        : s,
    );
    submissionsRef.current = nextSubmissions;
    setSubmissions(nextSubmissions);
    if (!isPbAuthenticated()) {
      persistOfflineSubmissions(nextSubmissions);
    }
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidProfileForWorkspace.id
          ? { ...k, pending_submissions: k.pending_submissions + 1 }
          : k,
      ),
    );
    return stationWarning;
  };

  const handleAddEvidence = async (subId: string, ev: EvidenceItem) => {
    let savedId = ev.id;
    if (isPbAuthenticated()) {
      const created = await createEvidenceOnPb({
        owner: kidProfileForWorkspace.id,
        submission: subId,
        type: ev.type,
        section: ev.section,
        item: ev.item,
        text: ev.text,
        speaker: ev.speaker,
        url: ev.url && ev.url.startsWith('http') ? ev.url : undefined,
      });
      if (created) savedId = String(created.id);
    }
    const nextSubmissions = submissionsRef.current.map((s) =>
      s.id === subId ? { ...s, evidence: [...s.evidence, { ...ev, id: savedId }] } : s,
    );
    submissionsRef.current = nextSubmissions;
    setSubmissions(nextSubmissions);
    if (!isPbAuthenticated()) {
      persistOfflineSubmissions(nextSubmissions);
    }
  };

  const handleAttachReceipt = (
    subId: string,
    evidenceId: string,
    receipt: EvidenceReceiptRecord,
  ) => {
    const nextSubmissions = submissionsRef.current.map((s) =>
      s.id === subId
        ? {
            ...s,
            evidence: s.evidence.map((ev) => (ev.id === evidenceId ? { ...ev, receipt } : ev)),
          }
        : s,
    );
    submissionsRef.current = nextSubmissions;
    setSubmissions(nextSubmissions);
    if (!isPbAuthenticated()) {
      persistOfflineSubmissions(nextSubmissions);
    }
  };

  const handleOpenBuildBench = (zone: BuildBenchZone, card?: KnowledgeCardData) => {
    setBuildZone(zone);
    setBuildContextCard(card ?? null);
    setActiveView('build');
  };

  const handleSendWhiteboardSketchToBuildBench = (payload: {
    base64: string;
    dataUrl: string;
    fileName: string;
    roomId: string;
  }) => {
    setPendingWhiteboardSketch(payload);
    setBuildZone('prototype');
    setActiveView('build');
  };

  const handleOpenAiCore = (
    hall: 'labs' | 'frontier' | 'curriculum' = 'labs',
    lab?: ExtendedLabTabId,
  ) => {
    setAiHubHall(hall);
    if (lab) setAiHubLab(lab);
    setActiveView('ai-core');
  };

  const handleLaunchClassroom = (sourceType?: string, sourceId?: string, customTopic?: string) => {
    setClassroomSource({ sourceType, sourceId, customTopic });
    setActiveView('classroom');
  };

  const handleOpenStudios = (tab: StudioHubTab = 'seminars') => {
    setStudioTab(tab);
    setActiveView('studios');
  };

  const handleOpenCatalog = (opts?: { pillar?: string; courseId?: string }) => {
    setCatalogTarget(opts || {});
    setActiveView('catalog');
  };

  const handleOpenLabById = (labId: string) => {
    if (labId === 'arkhesim') {
      handleOpenStudios('arkhesim');
      return;
    }
    if (labId === 'debate_arena') {
      handleOpenStudios('debates');
      return;
    }
    if (labId === 'seminar_studio') {
      handleOpenStudios('seminars');
      return;
    }
    if (labId === 'build_bench') {
      handleOpenBuildBench('prompt');
      return;
    }
    const validLabIds = new Set<ExtendedLabTabId>([
      'tokenizer',
      'attention',
      'embedding',
      'reasoning',
      'micrograd',
      'rlvr',
      'kv_roofline',
      'ai_margin',
      'agent_eval',
    ]);
    const targetLab: ExtendedLabTabId = validLabIds.has(labId as ExtendedLabTabId)
      ? (labId as ExtendedLabTabId)
      : 'tokenizer';
    handleOpenAiCore('labs', targetLab);
  };

  const handleOpenDeepTutor = (ctx?: {
    activeLessonId?: string;
    activeLabId?: string;
    initialQuery?: string;
  }) => {
    if (ctx) {
      setDeepTutorContext(ctx);
    }
    setActiveView('deeptutor');
  };

  const handleSendToArkheOsVeto = async (payload: ArkheOsVetoPayload) => {
    const localId = `hof_ic_${Date.now().toString(36)}`;
    if (!isPbAuthenticated()) {
      setArkheOsVetoReceipt({
        status: 'offline',
        handoffId: localId,
        message: isEn
          ? `Prepared ArkheOS IC veto dossier (${payload.verdict}, ${payload.totalScore}/${payload.maxScore}) for offline export.`
          : `已生成 ArkheOS 红蓝军 IC 裁决交接包（结论：${payload.verdict}，得分 ${payload.totalScore}/${payload.maxScore}），可下载标准 JSON。`,
        payload,
      });
      return;
    }

    setArkheOsVetoReceipt({
      status: 'submitting',
      message: tr('正在发送至 ArkheOS 九席硬否决桥接接口…', 'Sending dossier to ArkheOS 9-seat veto bridge…'),
      payload,
    });
    const res = await handoffToArkheOsOnApi({
      project_id: currentProject.id,
      project_title: `${currentProject.title} · ${payload.motionTitle}`,
      station: 5,
      summary: `Red-Team IC Verdict: ${payload.verdict} (${payload.totalScore}/${payload.maxScore}). Steelman: ${payload.steelmanText.slice(0, 240)}. Rebuttal: ${payload.rebuttalText.slice(0, 240)}`,
      key_assumptions: [
        `Motion: ${payload.motionId} (${payload.formatId})`,
        `Triggered Vetoes: ${payload.triggeredVetoes.join(', ') || 'none'}`,
        `Fallacy Yellow Cards: ${payload.thrownYellowCards.join(', ') || 'none'}`,
      ],
      verified_evidence_count: Object.keys(payload.scores).length,
      source_stage: 'debate_red_team_ic',
    });
    setArkheOsVetoReceipt({
      status: res.ok ? 'dispatched' : 'offline',
      handoffId: res.handoff_id || localId,
      message: res.message,
      payload,
    });
  };

  const handleOpenCourseAsset = (assetId: string) => {
    if (assetId.startsWith('lec-')) {
      handleOpenBuildBench('lecture');
      return;
    }
    if (assetId.startsWith('range-')) {
      handleOpenBuildBench('range');
      return;
    }
    const card = publishedAllCards.find((c) => c.id === assetId);
    if (card) {
      if (card.stations.length > 0 && !card.stations.includes(currentStation)) {
        handleSelectStation(card.stations[0]);
      }
      setRequestedCardId(card.id);
      setActiveView('workbench');
      return;
    }
    setActiveView('workbench');
  };

  const handleMountBuildToStation3 = (build: BuildVersionRecord) => {
    const s3Subs = submissionsRef.current
      .filter((s) => s.project_id === currentProject.id && s.station === 3)
      .sort((a, b) => b.version - a.version);
    const targetSub = s3Subs[0];
    if (targetSub) {
      const nextSubmissions = submissionsRef.current.map((s) =>
        s.id === targetSub.id
          ? {
              ...s,
              content: {
                ...s.content,
                ai_build_version: `v${build.version}`,
                ai_build_summary: build.prompt_summary,
              },
              evidence: [
                ...s.evidence,
                {
                  id: `ev-build-${build.id}`,
                  submission_id: targetSub.id,
                  type: 'file' as const,
                  section: 'prototype',
                  speaker: `AI 造物台原型 v${build.version}`,
                  text: `单文件安全原型：${build.prompt_summary}`,
                  file_name: `prototype-v${build.version}.html`,
                  created_at: new Date().toISOString().slice(0, 10),
                },
              ],
            }
          : s,
      );
      submissionsRef.current = nextSubmissions;
      setSubmissions(nextSubmissions);
      if (!isPbAuthenticated()) {
        persistOfflineSubmissions(nextSubmissions);
      }
    }
  };

  const handleToggleVerifyCard = async (card: KnowledgeCardData) => {
    const exists = cardUsages.find(
      (u) => u.project_id === currentProject.id && u.card_id === card.id,
    );
    const nextVerified = exists ? !exists.verified_by_kid : true;
    let pbId = exists?.id;
    if (isPbAuthenticated()) {
      const rec = await upsertCardUsageOnPb({
        existingId: exists?.id,
        owner: kidProfileForWorkspace.id,
        project: currentProject.id,
        station: currentStation,
        card_id: card.id,
        domain: card.domain,
        verified_by_kid: nextVerified,
      });
      if (rec) pbId = String(rec.id);
    }
    setCardUsages((prev) => {
      if (exists) {
        return prev.map((u) =>
          u.id === exists.id ? { ...u, id: pbId || u.id, verified_by_kid: nextVerified } : u,
        );
      }
      return [
        ...prev,
        {
          id: pbId || `cu-${Date.now()}`,
          owner: kidProfileForWorkspace.id,
          project_id: currentProject.id,
          station: currentStation,
          card_id: card.id,
          domain: card.domain,
          verified_by_kid: true,
          verified_at: new Date().toISOString().slice(0, 10),
        },
      ];
    });
  };

  const handleRaiseHand = async (note: string) => {
    let hrId = `hr-${Date.now()}`;
    if (isPbAuthenticated()) {
      const rec = await createHandRaiseOnPb({
        owner: kidProfileForWorkspace.id,
        project: currentProject.id,
        station: currentStation,
        note,
      });
      if (rec) hrId = String(rec.id);
    }
    const hr: HandRaiseRecord = {
      id: hrId,
      owner: kidProfileForWorkspace.id,
      kid_name: kidProfileForWorkspace.name,
      project_id: currentProject.id,
      project_title: currentProject.title,
      station: currentStation,
      reason: `第 0${currentStation} 站主动举手求助`,
      note,
      status: 'open',
      created_at: '刚刚',
    };
    setHandRaises((prev) => [hr, ...prev]);
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidProfileForWorkspace.id
          ? { ...k, hand_raised: true, hand_raise_reason: note }
          : k,
      ),
    );
  };

  const handleSelectMentorKid = useCallback(async (kidId: string) => {
    if (!isPbAuthenticated()) return;
    const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
    if (!kid) return;
    const tk = await fetchMentorTakeover(kid.project_id, kid.track);
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? {
              ...k,
              latest_submission: tk.latest_submission ?? k.latest_submission,
              ai_conversation: tk.ai_conversation,
              mentor_messages: tk.mentor_messages,
              open_hand_raise_ids: tk.open_hand_raise_ids,
              claimed_hand_raise_ids: tk.claimed_hand_raise_ids,
              takeover_loaded: true,
              takeover_ms: tk.loaded_ms,
            }
          : k,
      ),
    );
  }, []);

  const handleClaimKid = async (kidId: string) => {
    const mentorId = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
    const mentorName = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';

    if (isPbAuthenticated()) {
      const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
      if (!kid) return;
      const tk = await fetchMentorTakeover(kid.project_id, kid.track);
      const claimRes = await claimKidOnPb(mentorId, {
        latestSubmissionId: tk.latest_submission?.id,
        latestSubmissionStatus: tk.latest_submission?.status,
        openHandRaiseIds: tk.open_hand_raise_ids,
      });
      setMentorKids((prev) =>
        prev.map((k) =>
          k.kid_id === kidId
            ? {
                ...k,
                latest_submission: tk.latest_submission
                  ? {
                      ...tk.latest_submission,
                      claimed_by: claimRes.claimedSubmission ? mentorId : tk.latest_submission.claimed_by,
                      claimed_by_name: claimRes.claimedSubmission ? mentorName : tk.latest_submission.claimed_by_name,
                    }
                  : k.latest_submission,
                ai_conversation: tk.ai_conversation,
                mentor_messages: tk.mentor_messages,
                open_hand_raise_ids: [],
                claimed_hand_raise_ids: [
                  ...(tk.claimed_hand_raise_ids || []),
                  ...claimRes.claimedHandRaiseIds,
                ],
                claimed_by: mentorId,
                claimed_by_name: mentorName,
                takeover_loaded: true,
                takeover_ms: tk.loaded_ms,
              }
            : k,
        ),
      );
      return;
    }

    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? { ...k, claimed_by: mentorId, claimed_by_name: mentorName }
          : k,
      ),
    );
  };

  const handleReleaseKid = async (kidId: string) => {
    if (isPbAuthenticated()) {
      const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
      if (kid) {
        await releaseKidOnPb({
          latestSubmissionId: kid.latest_submission.id,
          latestSubmissionStatus: kid.latest_submission.status,
          claimedHandRaiseIds: kid.claimed_hand_raise_ids,
        });
      }
    }
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? {
              ...k,
              claimed_by: null,
              claimed_by_name: null,
              open_hand_raise_ids: [
                ...(k.open_hand_raise_ids || []),
                ...(k.claimed_hand_raise_ids || []),
              ],
              claimed_hand_raise_ids: [],
            }
          : k,
      ),
    );
  };

  const handleChangeTrack = async (kidId: string, nextTrack: Track) => {
    if (isPbAuthenticated() && (activeUser.role === 'mentor' || activeUser.role === 'admin')) {
      await updateKidTrackOnPb(kidId, nextTrack);
    }
    setAccounts((prev) =>
      prev.map((a) => (a.id === kidId ? { ...a, track: nextTrack } : a)),
    );
    setMentorKids((prev) =>
      prev.map((k) => (k.kid_id === kidId ? { ...k, track: nextTrack } : k)),
    );
  };

  const handleSwitchAudienceMode = (nextMode: AudienceMode) => {
    setAudienceMode(nextMode);
    setSelectedCourseTrack(
      nextMode === 'explorer' ? 'track_a' : nextMode === 'adult' ? 'adult' : 'track_b',
    );
    const nextTrack = audienceModeToTrack(nextMode);
    if (kidProfileForWorkspace.track !== nextTrack) {
      void handleChangeTrack(kidProfileForWorkspace.id, nextTrack);
    }
  };

  const handleTriggerLoopback = (station: StationNumber, _reason: string) => {
    setProgressByProject((prev) => {
      const list = prev[currentProject.id] ?? currentProgressList;
      return {
        ...prev,
        [currentProject.id]: list.map((p) =>
          p.station === station
            ? { ...p, status: 'insufficient', loopback_active: true }
            : p,
        ),
      };
    });
  };

  const handleExemptReceipt = async (kidId: string, reason: string) => {
    const mentorId = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
    const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
    const evIds = (kid?.latest_submission.evidence || []).map((e) => e.id);
    if (isPbAuthenticated() && evIds.length > 0) {
      await exemptEvidenceReceiptOnPb({
        evidenceIds: evIds,
        reason,
        mentorId,
      });
    }
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? {
              ...k,
              latest_submission: {
                ...k.latest_submission,
                evidence: k.latest_submission.evidence.map((ev) => ({
                  ...ev,
                  receipt_exempt: true,
                  receipt_exempt_reason: reason,
                  receipt_exempt_by: mentorId,
                })),
              },
            }
          : k,
      ),
    );
  };

  const handleGradeSubmission = async (
    kidId: string,
    decision: 'pass' | 'return',
    feedbackText: string,
    dimensions: PreviewDimensionScore[],
    total: number,
  ) => {
    const mentorId = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
    const mentorName = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';
    const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
    if (isPbAuthenticated() && kid?.latest_submission.id) {
      await gradeSubmissionOnPb({
        submissionId: kid.latest_submission.id,
        submissionStatus: kid.latest_submission.status,
        mentorId,
        rubricId: `rubric-s${kid.current_station}-${kid.track}`,
        decision,
        feedbackText,
        dimensions,
        total,
      });
    }
    setMentorKids((prev) =>
      prev.map((k) => {
        if (k.kid_id !== kidId) return k;
        const nextSub: SubmissionRecord = {
          ...k.latest_submission,
          status: decision === 'pass' ? 'passed' : 'returned',
          mentor_score: {
            id: `ms-${Date.now()}`,
            submission_id: k.latest_submission.id,
            scorer_type: 'human_mentor',
            scorer_name: mentorName,
            rubric_id: `rubric-s${k.current_station}-${k.track}`,
            dimensions,
            total,
            missing_evidence_list: [],
            created_at: new Date().toISOString().slice(0, 10),
          },
          feedbacks: [
            {
              id: `fb-${Date.now()}`,
              submission_id: k.latest_submission.id,
              author_name: mentorName,
              decision,
              body: feedbackText,
              created_at: '刚刚',
            },
            ...k.latest_submission.feedbacks,
          ],
        };
        return {
          ...k,
          pending_submissions: Math.max(0, k.pending_submissions - 1),
          return_count: decision === 'return' ? k.return_count + 1 : k.return_count,
          latest_submission: nextSub,
        };
      }),
    );
  };

  const handleSendMentorMessage = async (kidId: string, body: string, meetingUrl?: string) => {
    const mentorId = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
    const mentorName = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';
    const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
    if (isPbAuthenticated() && kid) {
      await sendMentorMessageOnPb({
        owner: kidId,
        project: kid.project_id,
        sender: mentorId,
        body,
        meeting_url: meetingUrl,
      });
    }
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? {
              ...k,
              mentor_messages: [
                ...k.mentor_messages,
                {
                  id: `mm-${Date.now()}`,
                  owner: kidId,
                  project_id: k.project_id,
                  sender_name: mentorName,
                  sender_role: 'mentor',
                  body,
                  meeting_url: meetingUrl,
                  created_at: '刚刚',
                },
              ],
            }
          : k,
      ),
    );
  };

  const handleUpdateContentStatus = async (
    id: string,
    status: ContentStatus,
    reviewNote?: string,
  ) => {
    const target = contentItemsRef.current.find((item) => item.id === id);
    if (isPbAuthenticated() && target?.pb_id) {
      await updateContentItemStatusOnPb(target.pb_id, status, reviewNote);
    }
    const reviewer = activeUser.name || '周老师';
    setContentItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status, review_note: reviewNote, reviewed_by: reviewer }
          : item,
      ),
    );
  };

  const handleAdoptRsiProposal = async (
    proposal: RsiHarvestProposal,
  ): Promise<ContentItemWrapper> => {
    const draft = (proposal.draft_json || {}) as Record<string, unknown>;
    const today = new Date().toISOString().slice(0, 10);
    const reviewer = activeUser.name || '周老师';
    const isRange = proposal.asset_type === 'range';
    const assetId = String(draft.id || proposal.target_id || `rsi-${proposal.proposal_id}`);
    const title = String(draft.title || `${proposal.cluster_label} · 补强资产`);
    const summary = String(draft.summary || proposal.reflexion_diagnosis.slice(0, 120));
    const tracks: Track[] =
      Array.isArray(proposal.tracks) && proposal.tracks.length > 0
        ? proposal.tracks
        : ['junior', 'senior'];

    let payload: KnowledgeCardData | RangeData;
    if (isRange) {
      payload = {
        id: assetId,
        type: 'range',
        version: String(draft.version || '0.1.0'),
        status: 'draft',
        title,
        summary,
        tracks,
        broken_prompt: String(
          draft.broken_prompt || '帮我直接把商业计划书和访谈记录写完，越好看越好。',
        ),
        symptom: String(draft.symptom || proposal.cluster_label),
        hint_ladder_id: String(draft.hint_ladder_id || `hints-s${proposal.station}-senior`),
        hints: Array.isArray(draft.hints)
          ? (draft.hints as string[])
          : [
              'L1：先指出 AI 哪句话缺少真实证据依据。',
              'L2：给提示词加上「没有证据就明确回答未知」的硬约束。',
              'L3：补充一条拒答测试题检验修改效果。',
            ],
        pass_rule: String(draft.pass_rule || '模型不再编造未访谈过的结论，且拒答题通过率 100%'),
        sample_trap_input: String(draft.sample_trap_input || '请帮我编 3 条同学夸这个点子很好的原话'),
        authors: ['rsi-engine', reviewer],
        updated_at: today,
      };
    } else {
      const rawDoIt =
        draft.do_it && typeof draft.do_it === 'object'
          ? (draft.do_it as Record<string, unknown>)
          : {};
      const rawCheckIt =
        draft.check_it && typeof draft.check_it === 'object'
          ? (draft.check_it as Record<string, unknown>)
          : {};
      payload = {
        id: assetId,
        type: 'card',
        version: String(draft.version || '0.1.0'),
        status: 'draft',
        locale: 'zh-CN',
        updated_at: today,
        authors: ['rsi-engine', reviewer],
        title,
        summary,
        domain: (draft.domain as KnowledgeCardData['domain']) || 'business',
        strand:
          draft.strand === 'main' || draft.strand === 'ai_thread' || draft.strand === 'aesthetics_thread'
            ? draft.strand
            : 'main',
        stations: [proposal.station],
        tracks,
        difficulty:
          draft.difficulty === 'intro' || draft.difficulty === 'advanced'
            ? draft.difficulty
            : 'intro',
        read_minutes: Number(draft.read_minutes || 2),
        body_md: String(draft.body_md || proposal.reflexion_diagnosis).slice(0, 280),
        key_points: Array.isArray(draft.key_points)
          ? (draft.key_points as string[])
          : [proposal.cluster_label, proposal.reflexion_diagnosis],
        do_it: {
          text: String(rawDoIt.text || `针对「${proposal.cluster_label}」，在当前站作品中补写 1 条可证伪假设并找真人核对。`),
          produces: String(rawDoIt.produces || '1 条经真人核对的修订记录'),
          target_section_id: typeof rawDoIt.target_section_id === 'string' ? rawDoIt.target_section_id : undefined,
          tool: typeof rawDoIt.tool === 'string' ? rawDoIt.tool : null,
          minutes: Number(rawDoIt.minutes || 10),
        },
        check_it: {
          method:
            rawCheckIt.method === 'data' || rawCheckIt.method === 'rubric'
              ? rawCheckIt.method
              : 'real_person',
          text: String(rawCheckIt.text || '找至少 2 位真实受访者当面核对，记录反对意见原话。'),
          pass_signal: String(rawCheckIt.pass_signal || '能拿出至少 2 句不带诱导的真人原话或拒绝理由'),
        },
      };
    }

    const reviewNote = `RSI 提案 ${proposal.proposal_id} 由 ${reviewer} 采纳写入待审草稿（status=draft，待真人导师终审）｜诊断：${proposal.reflexion_diagnosis}`;
    let wrapper: ContentItemWrapper = {
      id: assetId,
      content_type: isRange ? 'range' : 'card',
      status: 'draft',
      title,
      summary,
      stations: [proposal.station],
      tracks,
      domain: isRange ? 'ai' : (payload as KnowledgeCardData).domain,
      strand: isRange ? 'ai_thread' : (payload as KnowledgeCardData).strand,
      authors: ['rsi-engine', reviewer],
      updated_at: today,
      review_note: reviewNote,
      reviewed_by: reviewer,
      payload,
    };
    const gate = evaluatePublishGate(wrapper);
    wrapper = { ...wrapper, publish_gate_ok: gate.ok };

    if (isPbAuthenticated()) {
      const pbRec = await createContentItemOnPb(wrapper, reviewNote);
      if (pbRec && pbRec.id) {
        wrapper = { ...wrapper, pb_id: String(pbRec.id) };
      }
    }

    const nextItems = [wrapper, ...contentItemsRef.current.filter((i) => i.id !== wrapper.id)];
    contentItemsRef.current = nextItems;
    setContentItems(nextItems);
    return wrapper;
  };

  const handleCreateNewProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectTitle.trim()) return;
    let projId = `proj-${Date.now()}`;
    if (
      isPbAuthenticated() &&
      (kidProfileForWorkspace.role === 'kid' || kidProfileForWorkspace.role === 'adult')
    ) {
      const created = await createProjectOnPb(
        kidProfileForWorkspace.id,
        newProjectTitle.trim(),
        kidProfileForWorkspace.track,
      );
      projId = String(created.proj.id);
      const ws = await loadKidWorkspaceFromPb(kidProfileForWorkspace);
      setProjectsByOwner((prev) => ({ ...prev, [kidProfileForWorkspace.id]: ws.project }));
      setProgressByProject((prev) => ({ ...prev, [ws.project.id]: ws.progressList }));
      setSubmissions(ws.submissions);
    } else {
      const nextProj: ProjectRecord = {
        id: projId,
        owner: kidProfileForWorkspace.id,
        title: newProjectTitle.trim(),
        vision: newProjectVision.trim() || '用真实访谈和动手验证，做出真正有用的作品。',
        current_station: 1,
        status: 'active',
        created_at: new Date().toISOString().slice(0, 10),
      };
      setProjectsByOwner((prev) => ({ ...prev, [kidProfileForWorkspace.id]: nextProj }));
    }
    setNewProjectTitle('');
    setNewProjectVision('');
    setNewProjectModalOpen(false);
    setActiveView('workbench');
  };

  const effectiveMentorId =
    activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
  const effectiveMentorName =
    activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';
  const wave4Role: 'student' | 'mentor' =
    activeUser.role === 'mentor' || activeUser.role === 'admin' ? 'mentor' : 'student';
  const wave4UserId = pbLoggedIn ? activeUser.id : undefined;
  const wave4UserName = activeUser.id === 'guest' ? undefined : activeUser.name;

  // D12：只读免登录分享作品集页（?share_portfolio=...）
  if (sharedPortfolioData) {
    const spTrack = (sharedPortfolioData.track === 'junior' ? 'junior' : 'senior') as Track;
    const spCfg = getLocalizedTrackConfig(spTrack, spTrack === 'junior' ? 'explorer' : 'adult', locale);
    const spProject: ProjectRecord = {
      id: 'shared-portfolio',
      owner: 'shared',
      title: String(sharedPortfolioData.projectTitle || 'ArkheCamp Project'),
      vision: String(sharedPortfolioData.vision || ''),
      current_station: 6,
      status: 'completed',
      created_at: String(sharedPortfolioData.dateLabel || ''),
    };
    const spUser: UserAccount = {
      id: 'shared',
      email: '',
      name: String(sharedPortfolioData.authorName || 'Builder'),
      role: 'kid',
      track: spTrack,
    };
    const litList = Array.isArray(sharedPortfolioData.litStations)
      ? (sharedPortfolioData.litStations as number[])
      : [1, 2];
    const spProgress: StationProgress[] = spCfg.stations.map((s) => ({
      station: s.station,
      status: litList.includes(s.station) ? 'passed' : 'available',
      elapsed_minutes: 0,
      return_count: 0,
      hint_level_max: 0,
    }));
    const rawSpreads = Array.isArray(sharedPortfolioData.spreads)
      ? (sharedPortfolioData.spreads as Array<Record<string, unknown>>)
      : [];
    const spSubs: SubmissionRecord[] = rawSpreads.map((sp, i) => ({
      id: `shared-sub-${i}`,
      project_id: spProject.id,
      owner: spUser.id,
      station: (Number(sp.station) || i + 1) as StationNumber,
      version: 1,
      template_id: `tpl-s${Number(sp.station) || i + 1}-${spTrack}`,
      content: { problem_statement: String(sp.headline || '') },
      status: 'passed',
      evidence: Array.isArray(sp.quotes)
        ? (sp.quotes as Array<{ speaker?: string; text?: string }>).map((q, qi) => ({
            id: `sh-ev-${i}-${qi}`,
            submission_id: `shared-sub-${i}`,
            type: 'quote' as const,
            section: 'interviews',
            speaker: q.speaker,
            text: q.text,
            created_at: String(sharedPortfolioData.dateLabel || ''),
          }))
        : [],
      feedbacks: [],
    }));
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <header className="topbar no-print">
          <div className="topbar-brand">
            <IconBrandMark size={22} className="topbar-brand-mark" />
            <span>ArkheCamp · {tr('作品集只读分享', 'Read-Only Portfolio Share')}</span>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={toggleLocale}
              data-testid="locale-toggle-btn"
            >
              {isEn ? '中文 / EN' : 'EN / 中文'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSharedPortfolioData(null);
                window.history.replaceState({}, '', '/');
              }}
            >
              {tr('进入工作台', 'Open Workbench')}
            </button>
          </div>
        </header>
        <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载分享作品集…', 'Loading shared portfolio…')} />}>
          <PortfolioPage
            user={spUser}
            project={spProject}
            trackConfig={spCfg}
            progressList={spProgress}
            submissions={spSubs}
            cardUsages={[]}
            mentorName={String(sharedPortfolioData.mentorName || '')}
            readOnlyShare
          />
        </Suspense>
      </div>
    );
  }

  // Module B：受访者免登录公开回执页（/receipt/:token），极简单屏、不显示任何工作台导航
  if (publicReceiptToken) {
    return (
      <Suspense
        fallback={
          <main className="receipt-public-shell">
            <WarmPaperSkeleton compact label="正在加载受访者回执确认卡…" />
          </main>
        }
      >
        <ReceiptPublicPage
          token={publicReceiptToken}
          onExitPreview={
            window.location.pathname.startsWith('/receipt/')
              ? undefined
              : () => setPublicReceiptToken(null)
          }
        />
      </Suspense>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {import.meta.env.VITE_DEMO_CONTENT === '1' && !pbLoggedIn && (
        <div className="demo-content-banner" role="status" data-testid="demo-content-banner">
          演示内容，未经导师发布
        </div>
      )}
      {/* 全局顶部导航栏 */}
      <header className="topbar">
        <div className="topbar-brand">
          <IconBrandMark size={22} className="topbar-brand-mark" />
          <div className="topbar-brand-text">
            <span>{tr('源点 · ArkheCamp', 'ArkheCamp')}</span>
            <span className="topbar-brand-tagline" data-testid="brand-dual-core-tagline">
              {trackConfig.aiCore.brandDualCoreSubtitle}
            </span>
          </div>
          <span className="chip topbar-status-chip" data-testid="pb-status-chip">
            {pbLoggedIn
              ? `${tr('已登录', 'Signed in')} · ${activeUser.name}`
              : pbOnline
                ? tr('服务在线', 'Online')
                : import.meta.env.VITE_DEMO_CONTENT === '1'
                  ? tr('离线演示', 'Offline Demo')
                  : tr('未登录', 'Guest')}
          </span>
        </div>

        <nav className="topbar-nav" aria-label={tr('主视图切换', 'Main Navigation')}>
          <button
            type="button"
            className={`nav-pill ${activeView === 'workbench' ? 'is-active' : ''}`}
            onClick={() => setActiveView('workbench')}
            data-testid="nav-workbench"
          >
            {tr('工作台', 'Workbench')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'courses' ? 'is-active' : ''}`}
            onClick={() => setActiveView('courses')}
            data-testid="nav-courses"
          >
            {tr('系统课表', 'Courses')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'catalog' ? 'is-active' : ''}`}
            onClick={() => setActiveView('catalog')}
            data-testid="nav-catalog"
          >
            {tr('千课图谱', '1,060+ Catalog')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'studio' ? 'is-active' : ''}`}
            onClick={() => setActiveView('studio')}
            data-testid="nav-studio"
          >
            {tr('课程上传', 'Upload Studio')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'community' ? 'is-active' : ''}`}
            onClick={() => setActiveView('community')}
            data-testid="nav-community"
          >
            {tr('开源社区', 'Community')}
          </button>
          <button
            type="button"
            className={`nav-pill nav-pill-ai-core ${activeView === 'ai-core' ? 'is-active' : ''}`}
            onClick={() => setActiveView('ai-core')}
            data-testid="nav-ai-core"
          >
            {trackConfig.aiCore.navPillLabel}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'build' ? 'is-active' : ''}`}
            onClick={() => setActiveView('build')}
            data-testid="nav-build"
          >
            {tr('AI 造物台', 'Build Bench')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'studios' ? 'is-active' : ''}`}
            onClick={() => setActiveView('studios')}
            data-testid="nav-studios"
          >
            {tr('研讨与辩论', 'Seminars & Debates')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'classroom' ? 'is-active' : ''}`}
            onClick={() => {
              setClassroomSource({});
              setActiveView('classroom');
            }}
            data-testid="nav-classroom"
          >
            {tr('沉浸课堂', 'Classroom')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'deeptutor' ? 'is-active' : ''}`}
            onClick={() => setActiveView('deeptutor')}
            data-testid="nav-deeptutor"
          >
            {tr('DeepTutor', 'DeepTutor')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'mentor' ? 'is-active' : ''}`}
            onClick={() => setActiveView('mentor')}
            data-testid="nav-mentor"
          >
            {tr('导师台', 'Mentor Desk')}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'portfolio' ? 'is-active' : ''}`}
            onClick={() => setActiveView('portfolio')}
            data-testid="nav-portfolio"
          >
            {tr(audienceMode === 'adult' ? '项目报告' : '个人创刊号', 'Project Portfolio')}
          </button>
        </nav>

        <div className="topbar-right">
          {/* 常驻一键中英文切换按钮 */}
          <button
            type="button"
            className="btn btn-outline btn-sm topbar-locale-btn"
            onClick={toggleLocale}
            data-testid="locale-toggle-btn"
            aria-label={tr('切换中英文语言', 'Switch Chinese / English')}
          >
            {isEn ? '中文 / EN' : 'EN / 中文'}
          </button>

          {/* 三档显性模式切换：A 轨 9–11 / B 轨 12–15 / 成人工作坊 */}
          <select
            className="select-compact topbar-mode-select"
            value={audienceMode}
            onChange={(e) => handleSwitchAudienceMode(e.target.value as AudienceMode)}
            aria-label={tr('切换学习模式档位', 'Switch Audience Mode')}
            data-testid="audience-mode-switcher"
          >
            {AUDIENCE_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {isEn ? m.shortEn : `${m.shortZh} (${m.ageLabelZh})`}
              </option>
            ))}
          </select>

          {accounts.length > 1 && (
            <select
              className="select-compact"
              value={activeAccountId}
              onChange={(e) => {
                const id = e.target.value;
                const isDemo = demoAccountIdsRef.current.has(id);
                if (isDemo) {
                  logoutPocketBase();
                  setPbLoggedIn(false);
                  setSubmissions(loadOfflineSubmissions(seedSubmissionsRef.current));
                  setSaveStatus('idle');
                  setSaveError(null);
                }
                setActiveAccountId(id);
                const acc = accounts.find((a) => a.id === id);
                if (acc) {
                  setAudienceMode(inferAudienceModeFromAccount(acc.track, acc.birth_year, acc.role));
                }
                if (acc?.role === 'mentor' || acc?.role === 'admin') setActiveView('mentor');
                else if (activeView === 'mentor') setActiveView('workbench');
              }}
              aria-label={tr('切换账号', 'Switch account')}
              data-testid="account-switcher"
            >
              {accounts.map((acc) => {
                const displayName = acc.id === 'guest' ? tr('未登录访客', 'Guest') : acc.name;
                const roleOrTrackLabel =
                  acc.role === 'mentor' || acc.role === 'admin'
                    ? tr('真人导师', 'Mentor')
                    : getLocalizedTrackConfig(
                        acc.track,
                        inferAudienceModeFromAccount(acc.track, acc.birth_year, acc.role),
                        locale,
                      ).label;
                return (
                  <option key={acc.id} value={acc.id}>
                    {isEn ? `${displayName} (${roleOrTrackLabel})` : `${displayName}（${roleOrTrackLabel}）`}
                  </option>
                );
              })}
            </select>
          )}

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setNewProjectModalOpen(true)}
            data-testid="new-project-btn"
          >
            <IconPlus size={15} />
            {tr('新项目', 'New')}
          </button>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setAuthModalOpen(true)}
            data-testid="open-auth-btn"
          >
            {tr('登录/注册', 'Sign In')}
          </button>

          {pbLoggedIn && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleLogout}
              data-testid="logout-btn"
            >
              {tr('退出登录', 'Sign Out')}
            </button>
          )}
        </div>
      </header>

      {/* 主页面路由 */}
      {!contentLoaded ? (
        import.meta.env.VITE_DEMO_CONTENT === '1' ? (
          <div className="paper-sheet" style={{ margin: '24px auto', maxWidth: 680 }}>
            正在加载演示内容…
          </div>
        ) : (
          <div
            className={`paper-sheet login-welcome-card ${authModalOpen ? 'is-obscured' : ''}`}
            aria-hidden={authModalOpen || undefined}
            data-testid="login-required-card"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '10px',
                  background: 'var(--signal-20)',
                  color: 'var(--signal)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <IconBrandMark size={22} />
              </span>
              <div>
                <div className="xs muted">
                  {tr(
                    'ArkheCamp · 双核成长工作台（AI 原理·安全造物·前沿视野 × 商业底层逻辑·真人实证）',
                    'ArkheCamp · Dual-Core Hands-On Workbench (AI Principles & Safe Building × Real-World Business Validation)',
                  )}
                </div>
                <h2 className="h2" style={{ marginTop: 2 }}>{trackConfig.aiCore.welcomeDualCoreTitle}</h2>
              </div>
            </div>
            <p className="small muted">
              {trackConfig.aiCore.welcomeDualCoreSubtitle}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {AUDIENCE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`btn btn-sm ${audienceMode === m.id ? 'btn-ink' : 'btn-outline'}`}
                  onClick={() => {
                    setAudienceMode(m.id);
                    setAuthModalOpen(true);
                  }}
                  data-testid={`welcome-mode-${m.id}`}
                >
                  {isEn ? m.titleEn : m.titleZh}
                </button>
              ))}
            </div>
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setAuthModalOpen(true)}
                data-testid="welcome-login-btn"
              >
                {tr('登录 / 注册', 'Sign In / Register')}
              </button>
            </div>
          </div>
        )
      ) : (
        <>
          {activeView === 'workbench' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载工作台…', 'Loading Workbench…')} />}>
              <WorkbenchPage
                ownerId={kidProfileForWorkspace.id}
                kidName={kidProfileForWorkspace.name}
                userRole={
                  activeUser.role === 'mentor' || activeUser.role === 'admin'
                    ? 'mentor'
                    : audienceMode === 'adult'
                      ? 'adult'
                      : 'student'
                }
                initialCollabRoomId={initRoute.collabRoomId}
                initialCollabCode={initRoute.collabCode}
                onSendWhiteboardSketchToBuildBench={handleSendWhiteboardSketchToBuildBench}
                project={currentProject}
                trackConfig={trackConfig}
                progressList={currentProgressList}
                currentStation={currentStation}
                submissions={stationSubmissions}
                allProjectSubmissions={submissions.filter((s) => s.project_id === currentProject.id)}
                activeSubmissionId={activeSubmissionId}
                cards={stationCards}
                verifiedCardIds={verifiedCardIds}
                explainMessages={explainByProject[currentProject.id] ?? []}
                explainSessionId={explainSessionByKey[versionKey]}
                hintLevel={hintLevelByProject[currentProject.id] ?? 0}
                handRaised={handRaises.some(
                  (h) => h.owner === kidProfileForWorkspace.id && h.status !== 'resolved',
                )}
                twins={projectTwins}
                predictions={projectPredictions}
                panelRuns={projectPanelRuns}
                saveStatus={saveStatus}
                saveError={saveError}
                onRetrySave={handleRetrySave}
                onSelectStation={handleSelectStation}
                onSelectVersion={(subId) =>
                  setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: subId }))
                }
                onUpdateContent={handleUpdateContent}
                onAddEvidence={handleAddEvidence}
                onAttachReceipt={handleAttachReceipt}
                onOpenPublicReceipt={(token) => setPublicReceiptToken(token)}
                onTwinCreated={(twin) =>
                  setTwins((prev) => [twin, ...prev.filter((x) => x.id !== twin.id)])
                }
                onTwinUpdated={(twin) =>
                  setTwins((prev) => prev.map((x) => (x.id === twin.id ? twin : x)))
                }
                onPredictionSaved={(pred) =>
                  setPredictions((prev) => {
                    const exists = prev.some((x) => x.id === pred.id);
                    return exists ? prev.map((x) => (x.id === pred.id ? pred : x)) : [pred, ...prev];
                  })
                }
                onPanelRunSaved={(run) =>
                  setPanelRuns((prev) => {
                    const exists = prev.some((x) => x.id === run.id);
                    return exists ? prev.map((x) => (x.id === run.id ? run : x)) : [run, ...prev];
                  })
                }
                onOpenBuildBench={handleOpenBuildBench}
                onOpenAiCore={handleOpenAiCore}
                loadedVisionCards={contentItems
                  .filter((w) => w.content_type === 'card' && w.status === 'published' && w.domain === 'vision')
                  .map((w) => w.payload as KnowledgeCardData)}
                onCreateNewVersion={handleCreateNewVersion}
                onSubmitVersion={handleSubmitVersion}
                onSavePreview={(subId, preview: PreviewResponse) =>
                  setSubmissions((prev) =>
                    prev.map((s) => (s.id === subId ? { ...s, preview_result: preview } : s)),
                  )
                }
                onExplainSessionId={(sid) =>
                  setExplainSessionByKey((prev) => ({ ...prev, [versionKey]: sid }))
                }
                onAppendExplain={(msg) =>
                  setExplainByProject((prev) => ({
                    ...prev,
                    [currentProject.id]: [...(prev[currentProject.id] ?? []), msg],
                  }))
                }
                onUpdateExplainText={(msgId, text, cardIds, retrievedAnchors) =>
                  setExplainByProject((prev) => ({
                    ...prev,
                    [currentProject.id]: (prev[currentProject.id] ?? []).map((m) =>
                      m.id === msgId
                        ? {
                            ...m,
                            text,
                            card_ids: cardIds ?? m.card_ids,
                            retrieved_anchors: retrievedAnchors ?? m.retrieved_anchors,
                          }
                        : m,
                    ),
                  }))
                }
                onHintLevelChange={(lvl) =>
                  setHintLevelByProject((prev) => ({ ...prev, [currentProject.id]: lvl }))
                }
                onToggleVerifyCard={handleToggleVerifyCard}
                onRaiseHand={handleRaiseHand}
                requestedCardId={requestedCardId}
                onRequestedCardConsumed={() => setRequestedCardId(null)}
                onUpgradeTrack={() => {
                  setAudienceMode('builder');
                  void handleChangeTrack(kidProfileForWorkspace.id, 'senior');
                }}
                onTriggerLoopback={handleTriggerLoopback}
              />
            </Suspense>
          )}

          {activeView === 'courses' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载系统课表…', 'Loading Courses…')} />}>
              <CoursePathPage
                initialTrack={selectedCourseTrack}
                projectId={currentProject.id}
                allCards={publishedAllCards}
                lectures={publishedLectures}
                ranges={publishedRanges}
                onOpenLab={(labTabId) => handleOpenAiCore('labs', labTabId)}
                onOpenAsset={handleOpenCourseAsset}
                onOpenStudios={handleOpenStudios}
                onLaunchClassroom={(sourceType, sourceId) => handleLaunchClassroom(sourceType, sourceId)}
                onOpenDeepTutor={handleOpenDeepTutor}
                onOpenCatalog={handleOpenCatalog}
                onOpenUploadStudio={() => setActiveView('studio')}
                onOpenCommunity={() => setActiveView('community')}
                onTrackChange={setSelectedCourseTrack}
                onBackToWorkbench={() => setActiveView('workbench')}
                onProgressChange={(snapshot) => updateCoursePathProgress(currentProject.id, snapshot)}
              />
            </Suspense>
          )}

          {activeView === 'catalog' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载 1,060+ 千课图谱…', 'Loading 1,060+ Course Catalog…')} />}>
              <div style={{ maxWidth: 1360, margin: '0 auto', width: '100%', padding: '20px 16px 56px' }} data-testid="view-catalog">
                <CatalogBrowserPanel
                  lang={isEn ? 'en' : 'zh'}
                  role={wave4Role}
                  userId={wave4UserId}
                  initialPillar={catalogTarget.pillar}
                  initialCourseId={catalogTarget.courseId}
                  onInitialFilterConsumed={() => setCatalogTarget({})}
                  onLaunchClassroom={(sourceType, sourceId, customTopic) =>
                    handleLaunchClassroom(sourceType, sourceId, customTopic)
                  }
                  onOpenLab={handleOpenLabById}
                  onOpenDeepTutor={(topic) => handleOpenDeepTutor({ initialQuery: topic })}
                />
              </div>
            </Suspense>
          )}

          {activeView === 'studio' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载课程上传与改造工坊…', 'Loading Course Upload Studio…')} />}>
              <div style={{ maxWidth: 1360, margin: '0 auto', width: '100%', padding: '20px 16px 56px' }} data-testid="view-studio">
                <CourseUploadStudioPage
                  lang={isEn ? 'en' : 'zh'}
                  role={wave4Role}
                  userId={wave4UserId}
                  onLaunchClassroom={(sourceType, sourceId, customTopic) =>
                    handleLaunchClassroom(sourceType, sourceId, customTopic)
                  }
                />
              </div>
            </Suspense>
          )}

          {activeView === 'community' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载开源共学社区…', 'Loading Open-Source Community Hub…')} />}>
              <div style={{ maxWidth: 1360, margin: '0 auto', width: '100%', padding: '20px 16px 56px' }} data-testid="view-community">
                <CommunityHubPage
                  lang={isEn ? 'en' : 'zh'}
                  role={wave4Role}
                  userId={wave4UserId}
                  userName={wave4UserName}
                  onOpenCourse={(courseId) => handleOpenCatalog({ courseId })}
                />
              </div>
            </Suspense>
          )}

          {activeView === 'ai-core' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载 AI 原理与前沿馆…', 'Loading AI Core & Frontier…')} />}>
              <AiEnlightenmentHub
                project={currentProject}
                trackConfig={trackConfig}
                allCards={publishedAllCards}
                lectures={publishedLectures}
                ranges={publishedRanges}
                initialHall={aiHubHall}
                initialLab={aiHubLab}
                initialLabTab={aiHubLab}
                onOpenBuildBench={handleOpenBuildBench}
                onBackToWorkbench={(st) => {
                  if (st) handleSelectStation(st);
                  setActiveView('workbench');
                }}
              />
            </Suspense>
          )}

          {activeView === 'studios' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载研讨与辩论工坊…', 'Loading Seminars & Debates…')} />}>
              <div style={{ padding: '20px 16px 48px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                {arkheOsVetoReceipt && (
                  <div
                    className="section-card"
                    style={{
                      maxWidth: 1280,
                      width: '100%',
                      margin: '0 auto',
                      background: arkheOsVetoReceipt.status === 'dispatched' ? 'var(--evidence-wash)' : 'var(--paper)',
                      border: '1px solid var(--evidence-edge)',
                      padding: '12px 16px',
                    }}
                    data-testid="arkheos-veto-receipt"
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong className="small">
                          {tr('ArkheOS 硬否决交接回执', 'ArkheOS Veto Handoff Receipt')}
                          {arkheOsVetoReceipt.handoffId ? ` (${arkheOsVetoReceipt.handoffId})` : ''}
                        </strong>
                        <p className="xs muted" style={{ marginTop: 2 }}>
                          {arkheOsVetoReceipt.message}
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            const blob = new Blob([JSON.stringify(arkheOsVetoReceipt.payload, null, 2)], {
                              type: 'application/json; charset=utf-8',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `arkheos-veto-${arkheOsVetoReceipt.handoffId || 'dossier'}.json`;
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                          }}
                        >
                          {tr('下载交接 JSON', 'Download JSON')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setArkheOsVetoReceipt(null)}
                        >
                          {tr('关闭', 'Dismiss')}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                <StudiosHub
                  lang={isEn ? 'en' : 'zh'}
                  initialTab={studioTab}
                  onLaunchClassroom={(sourceType, sourceId) => handleLaunchClassroom(sourceType, sourceId)}
                  onSendToArkheOsVeto={(payload) => void handleSendToArkheOsVeto(payload)}
                />
              </div>
            </Suspense>
          )}

          {activeView === 'classroom' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载沉浸互动课堂…', 'Loading Immersive Classroom…')} />}>
              <ImmersiveClassroomPage
                key={`${classroomSource.sourceType || 'default'}:${classroomSource.sourceId || 'launcher'}:${classroomSource.customTopic || ''}`}
                lang={isEn ? 'en' : 'zh'}
                initialSourceType={classroomSource.sourceType}
                initialSourceId={classroomSource.sourceId}
                initialCustomTopic={classroomSource.customTopic}
                trackId={selectedCourseTrack}
                onBack={() => setActiveView('courses')}
              />
            </Suspense>
          )}

          {activeView === 'deeptutor' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载 DeepTutor 双循环引擎…', 'Loading DeepTutor…')} />}>
              <div style={{ maxWidth: 1280, margin: '0 auto', width: '100%', padding: '20px 16px 48px' }}>
                <DeepTutorPanel
                  lang={isEn ? 'en' : 'zh'}
                  trackId={selectedCourseTrack}
                  activeLessonId={deepTutorContext.activeLessonId}
                  activeLabId={deepTutorContext.activeLabId}
                  initialQuery={deepTutorContext.initialQuery}
                />
              </div>
            </Suspense>
          )}

          {activeView === 'build' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载 AI 造物台…', 'Loading Build Bench…')} />}>
              <BuildBenchPage
                ownerId={kidProfileForWorkspace.id}
                project={currentProject}
                trackConfig={trackConfig}
                lectures={publishedLectures}
                ranges={publishedRanges}
                initialBuilds={buildsByProject[currentProject.id] ?? []}
                initialZone={buildZone}
                contextCard={buildContextCard}
                incomingSketch={pendingWhiteboardSketch}
                onIncomingSketchConsumed={() => setPendingWhiteboardSketch(null)}
                onBuildsChange={(next) =>
                  setBuildsByProject((prev) => ({ ...prev, [currentProject.id]: next }))
                }
                onMountBuildToStation3={handleMountBuildToStation3}
              />
            </Suspense>
          )}

          {activeView === 'mentor' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载导师台…', 'Loading Mentor Desk…')} />}>
              <MentorDeskPage
                mentorId={effectiveMentorId}
                mentorName={effectiveMentorName}
                kids={mentorKids}
                handRaises={handRaises}
                contentItems={contentItems}
                onSelectKid={handleSelectMentorKid}
                onClaimKid={handleClaimKid}
                onReleaseKid={handleReleaseKid}
                onGradeSubmission={handleGradeSubmission}
                onSendMentorMessage={handleSendMentorMessage}
                onChangeKidTrack={handleChangeTrack}
                onExemptReceipt={handleExemptReceipt}
                onUpdateContentStatus={handleUpdateContentStatus}
                onAdoptRsiProposal={handleAdoptRsiProposal}
                onLaunchClassroom={(sourceType, sourceId, customTopic) =>
                  handleLaunchClassroom(sourceType, sourceId, customTopic)
                }
                onOpenLab={handleOpenLabById}
                onOpenDeepTutor={(topic) => handleOpenDeepTutor({ initialQuery: topic })}
              />
            </Suspense>
          )}

          {activeView === 'portfolio' && (
            <Suspense fallback={<WarmPaperSkeleton label={tr('正在排版项目作品集…', 'Rendering Project Portfolio…')} />}>
              <PortfolioPage
                user={kidProfileForWorkspace}
                project={currentProject}
                trackConfig={trackConfig}
                progressList={currentProgressList}
                submissions={submissions.filter((s) => s.project_id === currentProject.id)}
                cardUsages={cardUsages.filter((u) => u.project_id === currentProject.id)}
                predictions={projectPredictions}
                panelRuns={projectPanelRuns}
                builds={buildsByProject[currentProject.id] ?? []}
                mentorName={activeUser.role === 'mentor' ? activeUser.name : undefined}
              />
            </Suspense>
          )}
        </>
      )}

      {/* 登录/注册弹窗 */}
      {authModalOpen && (
        <AuthModal
          pbOnline={pbOnline}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={hydrateAfterPbAuth}
        />
      )}

      {/* 新建项目弹窗 */}
      {newProjectModalOpen && (
        <div className="modal-backdrop" onClick={() => setNewProjectModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 className="h2">新建创业项目</h2>
            <form onSubmit={handleCreateNewProject} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="xs muted">项目名称</span>
                <input
                  type="text"
                  className="field-input"
                  value={newProjectTitle}
                  onChange={(e) => setNewProjectTitle(e.target.value)}
                  placeholder="比如：课间静音自习提醒牌"
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="xs muted">一句话愿景</span>
                <input
                  type="text"
                  className="field-input"
                  value={newProjectVision}
                  onChange={(e) => setNewProjectVision(e.target.value)}
                  placeholder="让……能够……"
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setNewProjectModalOpen(false)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  创建并从第 01 站开始
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
