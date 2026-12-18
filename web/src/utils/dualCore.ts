import type { StationNumber } from '@contracts/tutor-api';
import { getCurrentLocale } from '@/i18n';
import type {
  CoursePathProgressState,
  KnowledgeCardData,
  LearningProgressState,
  ReflectionCardEntry,
} from '@/types/domain';

export type DualCoreKind = 'ai' | 'biz';

export function isAiCoreCard(card: Pick<KnowledgeCardData, 'strand' | 'domain'>): boolean {
  return (
    card.strand === 'ai_thread' ||
    card.domain === 'ai' ||
    card.domain === 'ai_tools' ||
    card.domain === 'vision'
  );
}

export function getCardCoreKind(card: Pick<KnowledgeCardData, 'strand' | 'domain'>): DualCoreKind {
  return isAiCoreCard(card) ? 'ai' : 'biz';
}

export function getCardCoreLabel(card: Pick<KnowledgeCardData, 'strand' | 'domain'>): string {
  const isEn = getCurrentLocale() === 'en-US';
  if (isEn) {
    return isAiCoreCard(card) ? 'AI & Spec-First Core' : 'Business Evidence Core';
  }
  return isAiCoreCard(card) ? 'AI 与 Vibe 核心' : '商业逻辑核心';
}

const BOX_BREAKER_KEY = 'yuandian:d11:box_breaker:v1';
const LEARNING_PROGRESS_KEY = 'yuandian:d12:learning_progress:v1';
const COURSE_PATH_STORAGE_PREFIX = 'yuandian:course_path_progress:v1:';

function normalizeCoursePathProgress(raw: unknown): CoursePathProgressState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<CoursePathProgressState>;
  const quizScores: Record<string, number> = {};
  if (obj.quizScores && typeof obj.quizScores === 'object') {
    for (const [k, v] of Object.entries(obj.quizScores)) {
      if (typeof v === 'number' && Number.isFinite(v)) quizScores[k] = v;
    }
  }
  return {
    completedLessonIds: Array.isArray(obj.completedLessonIds)
      ? Array.from(new Set(obj.completedLessonIds.map(String)))
      : [],
    checkedStepIds: Array.isArray(obj.checkedStepIds)
      ? Array.from(new Set(obj.checkedStepIds.map(String)))
      : [],
    quizScores,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
  };
}

function mergeCoursePathProgress(
  local?: CoursePathProgressState,
  remote?: CoursePathProgressState,
): CoursePathProgressState | undefined {
  if (!local && !remote) return undefined;
  const mergedScores: Record<string, number> = { ...(local?.quizScores ?? {}) };
  for (const [k, v] of Object.entries(remote?.quizScores ?? {})) {
    mergedScores[k] = Math.max(mergedScores[k] ?? 0, v);
  }
  return {
    completedLessonIds: Array.from(
      new Set([...(local?.completedLessonIds ?? []), ...(remote?.completedLessonIds ?? [])]),
    ),
    checkedStepIds: Array.from(
      new Set([...(local?.checkedStepIds ?? []), ...(remote?.checkedStepIds ?? [])]),
    ),
    quizScores: mergedScores,
    updatedAt: remote?.updatedAt || local?.updatedAt || new Date().toISOString(),
  };
}

export interface BoxBreakerProgress {
  solvedIds: string[];
  labsVisited: string[];
  updatedAt: string;
}

type SyncHandler = (projectId: string, state: LearningProgressState) => void;
let remoteSyncHandler: SyncHandler | null = null;

export function registerLearningProgressSyncHandler(handler: SyncHandler | null): void {
  remoteSyncHandler = handler;
}

export function defaultLearningProgress(): LearningProgressState {
  return {
    solvedIds: [],
    labsVisited: [],
    clearedRangeIds: [],
    reflections: [],
    cohortCode: '',
    focusBlocksCompleted: 0,
    transitionChecks: {
      completed_one_project: false,
      two_min_walkthrough: false,
      three_weeks_streak: false,
    },
    updatedAt: '',
  };
}

export function normalizeLearningProgress(raw: unknown): LearningProgressState {
  const base = defaultLearningProgress();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<LearningProgressState>;
  const tc = obj.transitionChecks && typeof obj.transitionChecks === 'object'
    ? obj.transitionChecks
    : base.transitionChecks;
  return {
    solvedIds: Array.isArray(obj.solvedIds) ? Array.from(new Set(obj.solvedIds.map(String))) : [],
    labsVisited: Array.isArray(obj.labsVisited) ? Array.from(new Set(obj.labsVisited.map(String))) : [],
    clearedRangeIds: Array.isArray(obj.clearedRangeIds) ? Array.from(new Set(obj.clearedRangeIds.map(String))) : [],
    reflections: Array.isArray(obj.reflections) ? (obj.reflections as ReflectionCardEntry[]) : [],
    cohortCode: typeof obj.cohortCode === 'string' ? obj.cohortCode : '',
    focusBlocksCompleted: typeof obj.focusBlocksCompleted === 'number' ? obj.focusBlocksCompleted : 0,
    transitionChecks: {
      completed_one_project: Boolean(tc.completed_one_project),
      two_min_walkthrough: Boolean(tc.two_min_walkthrough),
      three_weeks_streak: Boolean(tc.three_weeks_streak),
    },
    coursePathProgress: normalizeCoursePathProgress(obj.coursePathProgress),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
  };
}

export function loadLearningProgress(projectId: string): LearningProgressState {
  try {
    const raw = localStorage.getItem(`${LEARNING_PROGRESS_KEY}:${projectId}`);
    if (raw) {
      return normalizeLearningProgress(JSON.parse(raw));
    }
    // 向下兼容旧版 D11 box_breaker 键
    const legacy = localStorage.getItem(`${BOX_BREAKER_KEY}:${projectId}`);
    if (legacy) {
      const parsed = JSON.parse(legacy) as Partial<BoxBreakerProgress>;
      return normalizeLearningProgress({
        solvedIds: parsed.solvedIds ?? [],
        labsVisited: parsed.labsVisited ?? [],
        updatedAt: parsed.updatedAt ?? '',
      });
    }
  } catch {
    // ignore storage quota errors
  }
  return defaultLearningProgress();
}

export function saveLearningProgress(
  projectId: string,
  state: LearningProgressState,
  opts?: { skipRemote?: boolean },
): LearningProgressState {
  const normalized = normalizeLearningProgress({
    ...state,
    updatedAt: state.updatedAt || new Date().toISOString(),
  });
  try {
    localStorage.setItem(`${LEARNING_PROGRESS_KEY}:${projectId}`, JSON.stringify(normalized));
    localStorage.setItem(
      `${BOX_BREAKER_KEY}:${projectId}`,
      JSON.stringify({
        solvedIds: normalized.solvedIds,
        labsVisited: normalized.labsVisited,
        updatedAt: normalized.updatedAt,
      }),
    );
    if (normalized.coursePathProgress) {
      localStorage.setItem(
        `${COURSE_PATH_STORAGE_PREFIX}${projectId}`,
        JSON.stringify(normalized.coursePathProgress),
      );
    }
  } catch {
    // ignore storage quota errors
  }
  if (!opts?.skipRemote && remoteSyncHandler) {
    remoteSyncHandler(projectId, normalized);
  }
  return normalized;
}

export function hydrateLearningProgressFromRemote(
  projectId: string,
  remote: LearningProgressState | null | undefined,
): LearningProgressState {
  const local = loadLearningProgress(projectId);
  if (!remote) return local;
  const merged: LearningProgressState = {
    solvedIds: Array.from(new Set([...local.solvedIds, ...remote.solvedIds])),
    labsVisited: Array.from(new Set([...local.labsVisited, ...remote.labsVisited])),
    clearedRangeIds: Array.from(new Set([...local.clearedRangeIds, ...remote.clearedRangeIds])),
    reflections:
      remote.reflections.length >= local.reflections.length
        ? remote.reflections
        : local.reflections,
    cohortCode: remote.cohortCode || local.cohortCode,
    focusBlocksCompleted: Math.max(remote.focusBlocksCompleted, local.focusBlocksCompleted),
    transitionChecks: {
      completed_one_project:
        remote.transitionChecks.completed_one_project || local.transitionChecks.completed_one_project,
      two_min_walkthrough:
        remote.transitionChecks.two_min_walkthrough || local.transitionChecks.two_min_walkthrough,
      three_weeks_streak:
        remote.transitionChecks.three_weeks_streak || local.transitionChecks.three_weeks_streak,
    },
    coursePathProgress: mergeCoursePathProgress(local.coursePathProgress, remote.coursePathProgress),
    updatedAt: remote.updatedAt || local.updatedAt || new Date().toISOString(),
  };
  return saveLearningProgress(projectId, merged, { skipRemote: true });
}

export function updateCoursePathProgress(
  projectId: string,
  snapshot: CoursePathProgressState,
): LearningProgressState {
  const cur = loadLearningProgress(projectId);
  return saveLearningProgress(projectId, {
    ...cur,
    coursePathProgress: normalizeCoursePathProgress(snapshot),
    updatedAt: snapshot.updatedAt || new Date().toISOString(),
  });
}

export function loadBoxBreakerProgress(projectId: string): BoxBreakerProgress {
  const lp = loadLearningProgress(projectId);
  return {
    solvedIds: lp.solvedIds,
    labsVisited: lp.labsVisited,
    updatedAt: lp.updatedAt,
  };
}

export function markBoxBreakerSolved(projectId: string, challengeId: string): BoxBreakerProgress {
  const cur = loadLearningProgress(projectId);
  if (!cur.solvedIds.includes(challengeId)) {
    const next = saveLearningProgress(projectId, {
      ...cur,
      solvedIds: [...cur.solvedIds, challengeId],
      updatedAt: new Date().toISOString(),
    });
    return { solvedIds: next.solvedIds, labsVisited: next.labsVisited, updatedAt: next.updatedAt };
  }
  return { solvedIds: cur.solvedIds, labsVisited: cur.labsVisited, updatedAt: cur.updatedAt };
}

export function markAiLabVisited(projectId: string, labId: string): BoxBreakerProgress {
  const cur = loadLearningProgress(projectId);
  if (!cur.labsVisited.includes(labId)) {
    const next = saveLearningProgress(projectId, {
      ...cur,
      labsVisited: [...cur.labsVisited, labId],
      updatedAt: new Date().toISOString(),
    });
    return { solvedIds: next.solvedIds, labsVisited: next.labsVisited, updatedAt: next.updatedAt };
  }
  return { solvedIds: cur.solvedIds, labsVisited: cur.labsVisited, updatedAt: cur.updatedAt };
}

export function markFaultRangeCleared(projectId: string, rangeId: string): LearningProgressState {
  const cur = loadLearningProgress(projectId);
  if (!cur.clearedRangeIds.includes(rangeId)) {
    return saveLearningProgress(projectId, {
      ...cur,
      clearedRangeIds: [...cur.clearedRangeIds, rangeId],
      updatedAt: new Date().toISOString(),
    });
  }
  return cur;
}

export function appendReflectionEntry(
  projectId: string,
  entry: Omit<ReflectionCardEntry, 'id' | 'created_at'>,
): LearningProgressState {
  const cur = loadLearningProgress(projectId);
  const full: ReflectionCardEntry = {
    ...entry,
    id: `ref-${Date.now()}`,
    created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
  };
  return saveLearningProgress(projectId, {
    ...cur,
    reflections: [full, ...cur.reflections].slice(0, 30),
    updatedAt: new Date().toISOString(),
  });
}

export function updateCohortCode(projectId: string, cohortCode: string): LearningProgressState {
  const cur = loadLearningProgress(projectId);
  return saveLearningProgress(projectId, {
    ...cur,
    cohortCode: cohortCode.trim().toUpperCase(),
    updatedAt: new Date().toISOString(),
  });
}

export function incrementFocusBlock(projectId: string): LearningProgressState {
  const cur = loadLearningProgress(projectId);
  return saveLearningProgress(projectId, {
    ...cur,
    focusBlocksCompleted: cur.focusBlocksCompleted + 1,
    updatedAt: new Date().toISOString(),
  });
}

export function updateTransitionChecks(
  projectId: string,
  patch: Partial<LearningProgressState['transitionChecks']>,
): LearningProgressState {
  const cur = loadLearningProgress(projectId);
  return saveLearningProgress(projectId, {
    ...cur,
    transitionChecks: {
      ...cur.transitionChecks,
      ...patch,
    },
    updatedAt: new Date().toISOString(),
  });
}

export const STATION_DUAL_CORE_MILESTONES: Record<
  StationNumber,
  { aiAction: string; bizAction: string; aiActionEn: string; bizActionEn: string }
> = {
  1: {
    aiAction: '逛 20 大前沿 AI 灵感画廊，体验切词与注意力实验',
    bizAction: '锁定 1 个身边真实高频烦恼，不做拍脑袋伪需求',
    aiActionEn: 'Explore 20 frontier AI domains and run Tokenizer & Attention labs',
    bizActionEn: 'Pin down 1 real high-frequency pain point—no guesswork',
  },
  2: {
    aiAction: '用资料切块检索原理区分“原文依据”与“AI 编造”',
    bizAction: '外出访谈真实用户，收回 72h 一次性扫码确认回执',
    aiActionEn: 'Use RAG chunking principles to separate grounded quotes from hallucinations',
    bizActionEn: 'Interview real users and collect 72h verified QR receipts',
  },
  3: {
    aiAction: '写 5 行规格书造安全原型，并用代码透视镜破除黑盒',
    bizAction: '围绕真实痛点做出最小可试用物，先用试卖沙盘挑刺',
    aiActionEn: 'Author a 5-line micro-spec, build a safe prototype, and inspect via Code X-Ray',
    bizActionEn: 'Build a minimal testable artifact and stress-test objections in the Market Sandbox',
  },
  4: {
    aiAction: '用 3 选 1 预测挑战与边界考卷抓出幻觉和异常漏洞',
    bizAction: '带实物给真人上手试用，完成先预测后实测对撞校准',
    aiActionEn: 'Run variable-prediction challenges and edge-case exams to catch failures',
    bizActionEn: 'Run live user trials, track retention or booth revenue, and calibrate forecasts',
  },
  5: {
    aiAction: '用慢思考分步验算与工具卡核对固定/变动成本账目',
    bizAction: '填清商业模式画布、12 个月三情景税后现金流与止损线',
    aiActionEn: 'Verify cost math step-by-step with reasoning chains and tool cards',
    bizActionEn: 'Complete the business canvas, 12-month 3-scenario cashflow, and stop-loss ceiling',
  },
  6: {
    aiAction: '汇总破盒架构师与 AI 原理实操轨迹进双核作品集',
    bizAction: '携全部真人原话回执与迭代对比完成项目报告与分享发布',
    aiActionEn: 'Compile Box-Breaker badges and AI lab milestones into your Dual-Core Portfolio',
    bizActionEn: 'Publish your evidence-backed Project Portfolio with a read-only share link',
  },
};
