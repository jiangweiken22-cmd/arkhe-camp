import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import {
  ALL_COURSE_LESSONS,
  COURSE_PATHS,
  COURSE_TRACK_META,
  EXTENDED_LAB_META,
  UNIT_LABELS,
  audienceModeToCourseTrack,
  type CourseLesson,
  type CourseTrackId,
  type CurriculumUnitCode,
  type ExtendedLabTabId,
} from '../data/coursePaths';
import {
  ARKHE_CONUNDRUMS,
  ARKHESIM_SCENARIOS,
  CURRICULUM_SUMMARY_STATS,
  DEBATE_FORMATS,
  DEBATE_MOTIONS,
  ELECTIVE_TRACKS,
  HBS_CASE_DOSSIERS,
  KNOWLEDGE_TIERS,
  LOGICAL_FALLACY_CARDS,
  PAPER_TEARDOWN_GUIDES,
  type ElectiveTrackSpec,
  type KnowledgeTierSpec,
} from '../data/curriculumCatalog';
import type { StudioHubTab } from '../components/studios/StudiosHub';
import type { KnowledgeCardData, LectureData, RangeData } from '../types/domain';
import {
  IconBook,
  IconCheck,
  IconCpu,
  IconExternal,
  IconGrid,
  IconLock,
  IconRefresh,
  IconShieldCheck,
  IconSpark,
  IconTarget,
} from '../components/Icons';

export interface CoursePathProgressSnapshot {
  completedLessonIds: string[];
  checkedStepIds: string[];
  quizScores: Record<string, number>;
  updatedAt: string;
}

export type CoursePillarTab =
  | 'core'
  | 'electives'
  | 'knowledge'
  | 'extension'
  | 'seminars'
  | 'debates'
  | 'labs';

export interface CoursePathPageProps {
  initialTrack?: CourseTrackId;
  initialPillar?: CoursePillarTab;
  projectId?: string;
  allCards?: KnowledgeCardData[];
  lectures?: LectureData[];
  ranges?: RangeData[];
  onOpenLab?: (labTabId: ExtendedLabTabId) => void;
  onOpenAsset?: (assetId: string) => void;
  onOpenStudios?: (tab: StudioHubTab) => void;
  onLaunchClassroom?: (sourceType: string, sourceId: string) => void;
  onOpenDeepTutor?: (ctx?: { activeLessonId?: string; activeLabId?: string }) => void;
  onOpenCatalog?: (opts?: { pillar?: string; courseId?: string }) => void;
  onOpenUploadStudio?: () => void;
  onOpenCommunity?: () => void;
  onTrackChange?: (trackId: CourseTrackId) => void;
  onBackToWorkbench?: () => void;
  onProgressChange?: (snapshot: CoursePathProgressSnapshot) => void;
}

const STORAGE_PREFIX = 'yuandian:course_path_progress:v1:';
const TRACK_ORDER: CourseTrackId[] = ['track_a', 'track_b', 'track_c', 'adult'];

const TRACK_SHORT_LABEL: Record<CourseTrackId, { zh: string; en: string }> = {
  track_a: { zh: '9-11 启蒙 (12)', en: '9-11 Explorer (12)' },
  track_b: { zh: '12-15 造物 (16)', en: '12-15 Builder (16)' },
  track_c: { zh: '16-18 创始人 (14)', en: '16-18 Founder (14)' },
  adult: { zh: '18+ 成人/OPC (14)', en: '18+ Adult / OPC (14)' },
};

const KNOWLEDGE_LAB_LINKS: Record<KnowledgeTierSpec['code'], ExtendedLabTabId[]> = {
  K1: ['micrograd', 'tokenizer'],
  K2: ['micrograd'],
  K3: ['attention', 'kv_roofline'],
  K4: ['rlvr', 'reasoning'],
  K5: ['agent_eval', 'embedding'],
  K6: ['kv_roofline', 'ai_margin'],
};

const ELECTIVE_LAB_LINKS: Record<ElectiveTrackSpec['code'], ExtendedLabTabId | undefined> = {
  E1: 'agent_eval',
  E2: 'ai_margin',
  E3: 'reasoning',
  E4: 'ai_margin',
  E5: 'kv_roofline',
  E6: 'micrograd',
};

const CROSS_DISCIPLINARY_MODULES = [
  {
    code: 'X1',
    titleZh: '复杂系统、博弈论与反馈回路',
    titleEn: 'Complex Systems, Game Theory & Feedback Loops',
    summaryZh: '通过算力拍卖、牛鞭效应与平台流动性微模拟，亲手观察局部最优如何演化为系统崩盘。',
    summaryEn: 'Explore winner curses, bullwhip oscillations, and network-effect cliffs through playable simulations.',
  },
  {
    code: 'X2',
    titleZh: '认知科学、行为经济学与实证校准',
    titleEn: 'Cognitive Science, Behavioral Economics & Calibration',
    summaryZh: '结合先预测后实测与贝叶斯更新，识别确认偏差、沉没成本谬误和过度自信。',
    summaryEn: 'Pair lock-before-test forecasting with Bayesian updates to detect confirmation bias and sunk-cost traps.',
  },
  {
    code: 'X3',
    titleZh: '设计工艺、信息架构与产品叙事',
    titleEn: 'Design Craft, Information Architecture & Storytelling',
    summaryZh: '学习界面可读性、交互反馈节奏与 3 分钟证据优先 Demo Day 路演结构。',
    summaryEn: 'Build legible interfaces, tight feedback loops, and evidence-first 3-minute Demo Day narratives.',
  },
  {
    code: 'X4',
    titleZh: 'AI 法律、开源协议与隐私边界',
    titleEn: 'AI Law, Open-Source Licensing & Privacy Guardrails',
    summaryZh: '掌握 MIT/Apache-2.0/CC BY 绿标复用规范、红标仅外链边界及未成年人数据合规底线。',
    summaryEn: 'Practice permissive-license attribution, link-only boundaries, and privacy-by-design standards.',
  },
  {
    code: 'X5',
    titleZh: '跨境商业运营与全球化合规基础',
    titleEn: 'Cross-Border Operations & Global Compliance Basics',
    summaryZh: '拆解出海收款、多币种毛利核算、多语言本地化与客户交付验收清单。',
    summaryEn: 'Model multi-currency unit margins, localization workflows, and auditable client delivery gates.',
  },
];

function createEmptyProgress(): CoursePathProgressSnapshot {
  return {
    completedLessonIds: [],
    checkedStepIds: [],
    quizScores: {},
    updatedAt: new Date().toISOString(),
  };
}

function readProgress(storageKey: string): CoursePathProgressSnapshot {
  if (typeof window === 'undefined') return createEmptyProgress();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return createEmptyProgress();
    const parsed = JSON.parse(raw) as Partial<CoursePathProgressSnapshot>;
    return {
      completedLessonIds: Array.isArray(parsed.completedLessonIds) ? parsed.completedLessonIds : [],
      checkedStepIds: Array.isArray(parsed.checkedStepIds) ? parsed.checkedStepIds : [],
      quizScores: parsed.quizScores && typeof parsed.quizScores === 'object' ? parsed.quizScores : {},
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createEmptyProgress();
  }
}

function saveProgress(storageKey: string, snapshot: CoursePathProgressSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

type BilingualAssetMeta = {
  id: string;
  title?: string;
  title_en?: string;
  type?: string;
};

export const CoursePathPage: React.FC<CoursePathPageProps> = ({
  initialTrack,
  initialPillar = 'core',
  projectId = 'default',
  allCards = [],
  lectures = [],
  ranges = [],
  onOpenLab,
  onOpenAsset,
  onOpenStudios,
  onLaunchClassroom,
  onOpenDeepTutor,
  onOpenCatalog,
  onOpenUploadStudio,
  onOpenCommunity,
  onTrackChange,
  onBackToWorkbench,
  onProgressChange,
}) => {
  const { tr, isEn, audienceMode } = useI18n();
  const storageKey = `${STORAGE_PREFIX}${projectId}`;

  const [activePillar, setActivePillar] = useState<CoursePillarTab>(initialPillar);
  const [selectedElectiveId, setSelectedElectiveId] = useState<string>(ELECTIVE_TRACKS[0]?.id ?? '');
  const [selectedKnowledgeId, setSelectedKnowledgeId] = useState<string>(KNOWLEDGE_TIERS[0]?.id ?? '');
  const [activeTrack, setActiveTrack] = useState<CourseTrackId>(
    () => initialTrack ?? audienceModeToCourseTrack(audienceMode),
  );
  const [unitFilter, setUnitFilter] = useState<CurriculumUnitCode | 'ALL'>('ALL');
  const [progress, setProgress] = useState<CoursePathProgressSnapshot>(() => readProgress(storageKey));
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);

  useEffect(() => {
    setProgress(readProgress(storageKey));
  }, [storageKey]);

  useEffect(() => {
    if (initialTrack) {
      setActiveTrack(initialTrack);
    }
  }, [initialTrack]);

  const trackLessons = useMemo(() => COURSE_PATHS[activeTrack], [activeTrack]);
  const trackMeta = COURSE_TRACK_META[activeTrack];

  const availableUnits = useMemo(() => {
    const seen = new Set<CurriculumUnitCode>();
    for (const l of trackLessons) seen.add(l.unit);
    return Array.from(seen);
  }, [trackLessons]);

  const filteredLessons = useMemo(
    () => (unitFilter === 'ALL' ? trackLessons : trackLessons.filter((l) => l.unit === unitFilter)),
    [trackLessons, unitFilter],
  );

  const completedSet = useMemo(() => new Set(progress.completedLessonIds), [progress.completedLessonIds]);
  const checkedSet = useMemo(() => new Set(progress.checkedStepIds), [progress.checkedStepIds]);

  const isLessonUnlocked = (lesson: CourseLesson): boolean => {
    if (lesson.order <= 1) return true;
    const prev = trackLessons.find((l) => l.order === lesson.order - 1);
    return prev ? completedSet.has(prev.id) : true;
  };

  // Ensure a valid unlocked lesson is selected whenever track or filter changes
  useEffect(() => {
    const stillVisible = filteredLessons.find((l) => l.id === selectedLessonId);
    if (!stillVisible) {
      const firstUnlockedIncomplete = filteredLessons.find((l) => isLessonUnlocked(l) && !completedSet.has(l.id));
      const fallback = firstUnlockedIncomplete ?? filteredLessons[0];
      if (fallback) {
        setSelectedLessonId(fallback.id);
        setQuizSelections({});
        setQuizSubmitted(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrack, unitFilter, filteredLessons]);

  const activeLesson: CourseLesson = useMemo(() => {
    return (
      filteredLessons.find((l) => l.id === selectedLessonId) ??
      trackLessons.find((l) => l.id === selectedLessonId) ??
      trackLessons[0]
    );
  }, [filteredLessons, trackLessons, selectedLessonId]);

  const activeUnlocked = isLessonUnlocked(activeLesson);
  const activePassed = completedSet.has(activeLesson.id);

  const trackCompletedCount = useMemo(
    () => trackLessons.filter((l) => completedSet.has(l.id)).length,
    [trackLessons, completedSet],
  );
  const trackProgressPct = trackLessons.length
    ? Math.round((trackCompletedCount / trackLessons.length) * 100)
    : 0;

  // Lookup map for human-readable bilingual asset titles
  const assetLookup = useMemo(() => {
    const map = new Map<string, BilingualAssetMeta>();
    for (const c of allCards) map.set(c.id, c as unknown as BilingualAssetMeta);
    for (const l of lectures) map.set(l.id, l as unknown as BilingualAssetMeta);
    for (const r of ranges) map.set(r.id, r as unknown as BilingualAssetMeta);
    return map;
  }, [allCards, lectures, ranges]);

  const commitProgress = (next: CoursePathProgressSnapshot) => {
    saveProgress(storageKey, next);
    setProgress(next);
    onProgressChange?.(next);
  };

  const handleToggleChecklistStep = (stepId: string) => {
    const nextSteps = checkedSet.has(stepId)
      ? progress.checkedStepIds.filter((id) => id !== stepId)
      : [...progress.checkedStepIds, stepId];
    commitProgress({
      ...progress,
      checkedStepIds: nextSteps,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSelectLesson = (lesson: CourseLesson) => {
    setSelectedLessonId(lesson.id);
    setQuizSelections({});
    setQuizSubmitted(false);
  };

  const handleChooseOption = (questionId: string, optionIdx: number) => {
    if (quizSubmitted) return;
    setQuizSelections((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const allQuizAnswered = activeLesson.quiz.every((q) => quizSelections[q.id] !== undefined);

  const currentQuizScore = useMemo(() => {
    return activeLesson.quiz.reduce(
      (acc, q) => acc + (quizSelections[q.id] === q.correctIndex ? 1 : 0),
      0,
    );
  }, [activeLesson, quizSelections]);

  const handleSubmitQuiz = () => {
    if (!allQuizAnswered) return;
    setQuizSubmitted(true);
    const passed = currentQuizScore >= 2;
    const prevBest = progress.quizScores[activeLesson.id] ?? 0;
    const nextCompleted =
      passed && !completedSet.has(activeLesson.id)
        ? [...progress.completedLessonIds, activeLesson.id]
        : progress.completedLessonIds;
    commitProgress({
      ...progress,
      completedLessonIds: nextCompleted,
      quizScores: {
        ...progress.quizScores,
        [activeLesson.id]: Math.max(prevBest, currentQuizScore),
      },
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRetryQuiz = () => {
    setQuizSelections({});
    setQuizSubmitted(false);
  };

  const nextLesson = useMemo(
    () => trackLessons.find((l) => l.order === activeLesson.order + 1),
    [trackLessons, activeLesson.order],
  );

  const formatAssetTitle = (assetId: string): string => {
    const found = assetLookup.get(assetId);
    if (found) {
      if (isEn && found.title_en) return found.title_en;
      if (found.title) return found.title;
    }
    return assetId
      .replace(/^(card-x-|card-s\d-|lec-ai-|range-ai-|role-s\d-|tpl-s\d-)/, '')
      .replace(/-/g, ' ');
  };

  const unitBadgeTone = (code: CurriculumUnitCode): { bg: string; color: string; border: string } => {
    const grp = UNIT_LABELS[code].group;
    if (grp === 'ai') {
      return { bg: 'var(--ai-core-wash)', color: 'var(--ai-core-ink)', border: 'var(--ai-core-edge)' };
    }
    if (grp === 'biz') {
      return { bg: 'var(--signal-20)', color: 'var(--signal-ink)', border: 'var(--signal-edge)' };
    }
    return { bg: 'var(--evidence-wash)', color: 'var(--evidence-ink)', border: 'var(--evidence-edge)' };
  };

  const selectedElective = useMemo(
    () => ELECTIVE_TRACKS.find((e) => e.id === selectedElectiveId) ?? ELECTIVE_TRACKS[0],
    [selectedElectiveId],
  );
  const selectedKnowledge = useMemo(
    () => KNOWLEDGE_TIERS.find((k) => k.id === selectedKnowledgeId) ?? KNOWLEDGE_TIERS[0],
    [selectedKnowledgeId],
  );

  const pillarTabs: Array<{ id: CoursePillarTab; zh: string; en: string }> = [
    { id: 'core', zh: `1. 必修课 (${ALL_COURSE_LESSONS.length})`, en: `1. Core Required (${ALL_COURSE_LESSONS.length})` },
    { id: 'electives', zh: `2. 自选课 (${ELECTIVE_TRACKS.length} 方向)`, en: `2. Electives (${ELECTIVE_TRACKS.length} Tracks)` },
    { id: 'knowledge', zh: '3. 硬核知识课 (K1-K6)', en: '3. Deep Knowledge (K1-K6)' },
    { id: 'extension', zh: `4. 拓展课 & ArkheSim (${ARKHESIM_SCENARIOS.length})`, en: `4. Extension & ArkheSim (${ARKHESIM_SCENARIOS.length})` },
    { id: 'seminars', zh: `5. 讨论课 (${CURRICULUM_SUMMARY_STATS.seminarsTotal})`, en: `5. Seminars (${CURRICULUM_SUMMARY_STATS.seminarsTotal})` },
    { id: 'debates', zh: `6. 辩论课 (${DEBATE_MOTIONS.length} 题 · ${DEBATE_FORMATS.length} 赛制)`, en: `6. Debates (${DEBATE_MOTIONS.length} Motions · ${DEBATE_FORMATS.length} Formats)` },
    { id: 'labs', zh: '7. 实验课 (180)', en: '7. Lab Practicum (180)' },
  ];

  const handleSelectTrack = (tid: CourseTrackId) => {
    setActiveTrack(tid);
    setUnitFilter('ALL');
    onTrackChange?.(tid);
  };

  return (
    <div
      data-testid="course-path-page"
      style={{
        maxWidth: 1200,
        margin: '0 auto',
        padding: '24px 20px 64px',
        color: 'var(--ink)',
      }}
    >
      {/* Top Hero & Six-Pillar Tab Strip */}
      <section
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--rule)',
          borderRadius: 'var(--r-card)',
          boxShadow: 'var(--shadow)',
          padding: '24px 24px 20px',
          marginBottom: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 16,
            marginBottom: 16,
          }}
        >
          <div style={{ maxWidth: 780 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: 'var(--ai-core-ink)',
                background: 'var(--ai-core-wash)',
                border: '1px solid var(--ai-core-edge)',
                padding: '4px 10px',
                borderRadius: 999,
                marginBottom: 10,
              }}
            >
              <IconBook size={14} />
              <span>
                {tr(
                  `七大支柱双语课表 · 1,060 门千课图谱 · ${ALL_COURSE_LESSONS.length} 节主线必修 + 180 实验靶场`,
                  `Seven-Pillar Bilingual Curriculum · 1,060-Course Catalog · ${ALL_COURSE_LESSONS.length} Core Lessons + 180 Lab Practicums`,
                )}
              </span>
            </div>
            <h1 className="h1" style={{ marginBottom: 6 }}>
              {activePillar === 'core'
                ? isEn
                  ? trackMeta.titleEn
                  : trackMeta.titleZh
                : activePillar === 'electives'
                  ? tr('自选课：6 大行业与角色专修工坊（E1-E6）', 'Electives: 6 Specialization Studios (E1-E6)')
                  : activePillar === 'knowledge'
                    ? tr('硬核知识课：6 阶自主底层实现与论文复现（K1-K6）', 'Deep Knowledge: 6-Tier From-Scratch Hardcore AI (K1-K6)')
                    : activePillar === 'extension'
                      ? tr('拓展课 & ArkheSim 复杂系统微模拟', 'Extension & ArkheSim Complex-Systems Micro-Sims')
                      : activePillar === 'seminars'
                        ? tr('讨论课：12 两难 · 6 商业案例 · 6 论文精读', 'Seminars: 12 Conundrums · 6 HBS Cases · 6 Paper Teardowns')
                        : activePillar === 'debates'
                          ? tr('辩论课：12 道分级辩题 · 5 大赛制 · 谬误黄牌库', 'Debates: 12 Graded Motions · 5 Formats · Fallacy Deck')
                          : tr('实验课：180 门算法实训与商业靶场（9 大交互实验室）', 'Lab Practicum: 180 Hands-On Courses & 9 Interactive Labs')}
            </h1>
            <p className="muted" style={{ fontSize: 14, lineHeight: 1.6 }}>
              {activePillar === 'core'
                ? isEn
                  ? trackMeta.subtitleEn
                  : trackMeta.subtitleZh
                : tr(
                    '所有模块均支持双语切换、绿标开源协议溯源，并可一键进入 1,060 门千课图谱、9 大交互实验台、沉浸课堂与 DeepTutor。',
                    'Every pillar ships bilingual content with explicit license separation and one-click launches into the 1,060-course Catalog, 9 labs, Classroom, and DeepTutor.',
                  )}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {onOpenDeepTutor && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onOpenDeepTutor({ activeLessonId: activeLesson?.id })}
                data-testid="course-open-deeptutor-top"
              >
                <IconSpark size={14} />
                {tr('问 DeepTutor', 'Ask DeepTutor')}
              </button>
            )}
            {onBackToWorkbench && (
              <button
                type="button"
                onClick={onBackToWorkbench}
                style={{
                  padding: '8px 14px',
                  borderRadius: 'var(--r-btn)',
                  border: '1px solid var(--rule-2)',
                  background: 'var(--paper)',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: 13,
                }}
              >
                {tr('返回六站工作台', 'Back to Workbench')}
              </button>
            )}
          </div>
        </div>

        {/* 1,060+ Catalog, Upload Studio & Community Quick-Jump Strip */}
        {(onOpenCatalog || onOpenUploadStudio || onOpenCommunity) && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '12px 14px',
              marginBottom: 16,
              borderRadius: 'var(--r-btn)',
              background: 'var(--ai-core-wash)',
              border: '1px solid var(--ai-core-edge)',
            }}
            data-testid="course-wave4-cta-bar"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {onOpenCatalog && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenCatalog()}
                  data-testid="course-open-catalog-btn"
                >
                  <IconGrid size={14} />
                  {tr('探索全部 1,060 门课程图谱 & 我的课表', 'Browse All 1,060 Courses & My Plan')}
                </button>
              )}
              {onOpenUploadStudio && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={onOpenUploadStudio}
                  data-testid="course-open-studio-btn"
                >
                  <IconSpark size={14} />
                  {tr('课程上传与改造工坊', 'Upload Studio')}
                </button>
              )}
              {onOpenCommunity && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={onOpenCommunity}
                  data-testid="course-open-community-btn"
                >
                  <IconBook size={14} />
                  {tr('开源共学社区', 'Community Hub')}
                </button>
              )}
            </div>
            <span className="xs muted">
              {tr(
                '12 学科系 × 7 大课程支柱 · 支持导师指派、自主选修、视频课件改造与开源组队共学',
                '12 Departments × 7 Pillars · Mentor assignments, self-enrollment, video studio & study squads',
              )}
            </span>
          </div>
        )}

        {/* Seven-Pillar Tab Strip */}
        <div
          role="tablist"
          aria-label={tr('七大课程支柱切换', 'Seven-Pillar Curriculum Tabs')}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            paddingBottom: activePillar === 'core' ? 16 : 0,
            marginBottom: activePillar === 'core' ? 16 : 0,
            borderBottom: activePillar === 'core' ? '1px solid var(--rule)' : 'none',
          }}
          data-testid="course-six-pillar-tabs"
        >
          {pillarTabs.map((pt) => {
            const isActive = activePillar === pt.id;
            return (
              <button
                key={pt.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`pillar-tab-${pt.id}`}
                onClick={() => setActivePillar(pt.id)}
                style={{
                  padding: '8px 13px',
                  borderRadius: 'var(--r-btn)',
                  border: isActive ? '2px solid var(--ink)' : '1px solid var(--rule)',
                  background: isActive ? 'var(--ink)' : 'var(--paper)',
                  color: isActive ? '#ffffff' : 'var(--ink)',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {isEn ? pt.en : pt.zh}
              </button>
            );
          })}
        </div>

        {activePillar === 'core' && (
          <>
        {/* 4-Track Switcher */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 10,
            marginBottom: 18,
          }}
        >
          {TRACK_ORDER.map((tid) => {
            const meta = COURSE_TRACK_META[tid];
            const lessons = COURSE_PATHS[tid];
            const doneCount = lessons.filter((l) => completedSet.has(l.id)).length;
            const active = tid === activeTrack;
            return (
              <button
                key={tid}
                type="button"
                data-testid={`course-track-${tid}`}
                onClick={() => handleSelectTrack(tid)}
                style={{
                  textAlign: 'left',
                  padding: '12px 14px',
                  borderRadius: 'var(--r-btn)',
                  border: active ? '2px solid var(--signal)' : '1px solid var(--rule)',
                  background: active ? 'var(--signal-20)' : 'var(--paper)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 14, color: active ? 'var(--signal-ink)' : 'var(--ink)' }}>
                    {isEn ? TRACK_SHORT_LABEL[tid].en : TRACK_SHORT_LABEL[tid].zh}
                  </span>
                  <span
                    className="num"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: doneCount === lessons.length ? 'var(--evidence-ink)' : 'var(--ink-2)',
                    }}
                  >
                    {doneCount}/{lessons.length}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                  {isEn ? meta.ageRangeEn : meta.ageRangeZh}
                </div>
              </button>
            );
          })}
        </div>

        {/* Overall Track Progress Bar + Milestone */}
        <div
          style={{
            background: 'var(--paper)',
            border: '1px solid var(--rule)',
            borderRadius: 'var(--r-btn)',
            padding: '12px 14px',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              {isEn ? trackMeta.milestoneEn : trackMeta.milestoneZh}
            </span>
            <span className="num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--evidence-ink)' }}>
              {tr(
                `已完成 ${trackCompletedCount}/${trackLessons.length} 课（${trackProgressPct}%）`,
                `${trackCompletedCount}/${trackLessons.length} Lessons Mastered (${trackProgressPct}%)`,
              )}
            </span>
          </div>
          <div
            style={{
              height: 8,
              borderRadius: 999,
              background: 'var(--paper-3)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${trackProgressPct}%`,
                height: '100%',
                background: 'var(--evidence)',
                borderRadius: 999,
                transition: 'width 0.25s ease',
              }}
            />
          </div>
        </div>

        {/* Unit Filter Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', marginRight: 4 }}>
            {tr('按大纲单元筛选：', 'Filter by Unit:')}
          </span>
          <button
            type="button"
            onClick={() => setUnitFilter('ALL')}
            style={{
              padding: '5px 11px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              border: unitFilter === 'ALL' ? '1px solid var(--ink)' : '1px solid var(--rule)',
              background: unitFilter === 'ALL' ? 'var(--ink)' : 'var(--surface)',
              color: unitFilter === 'ALL' ? '#ffffff' : 'var(--ink-2)',
            }}
          >
            {tr(`全部单元 (${trackLessons.length})`, `All Units (${trackLessons.length})`)}
          </button>
          {availableUnits.map((u) => {
            const active = unitFilter === u;
            const tone = unitBadgeTone(u);
            return (
              <button
                key={u}
                type="button"
                onClick={() => setUnitFilter(u)}
                style={{
                  padding: '5px 11px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: active ? `1px solid ${tone.color}` : '1px solid var(--rule)',
                  background: active ? tone.bg : 'var(--surface)',
                  color: active ? tone.color : 'var(--ink-2)',
                }}
              >
                {isEn ? UNIT_LABELS[u].en : UNIT_LABELS[u].zh}
              </button>
            );
          })}
        </div>
          </>
        )}
      </section>

      {activePillar === 'core' && (
      /* Main Master-Detail Split */
      <div className="course-path-split">
        {/* Left: Linear Lesson Ladder */}
        <aside
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--rule)',
            borderRadius: 'var(--r-card)',
            boxShadow: 'var(--shadow)',
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', padding: '2px 4px 6px' }}>
            {tr('线性进阶阶梯（答对 ≥2/3 题解锁下一课）', 'Linear Progression (Score ≥2/3 to Unlock Next)')}
          </div>
          {filteredLessons.map((lesson) => {
            const unlocked = isLessonUnlocked(lesson);
            const passed = completedSet.has(lesson.id);
            const selected = lesson.id === activeLesson.id;
            const tone = unitBadgeTone(lesson.unit);
            return (
              <button
                key={lesson.id}
                type="button"
                data-testid={`course-lesson-${lesson.id}`}
                onClick={() => handleSelectLesson(lesson)}
                style={{
                  textAlign: 'left',
                  padding: '11px 12px',
                  borderRadius: 'var(--r-btn)',
                  border: selected
                    ? '2px solid var(--signal)'
                    : passed
                      ? '1px solid var(--evidence-edge)'
                      : '1px solid var(--rule)',
                  background: selected
                    ? 'var(--signal-20)'
                    : passed
                      ? 'var(--evidence-wash)'
                      : unlocked
                        ? 'var(--paper)'
                        : 'var(--paper-2)',
                  opacity: unlocked ? 1 : 0.72,
                  cursor: 'pointer',
                  display: 'flex',
                  gap: 10,
                  alignItems: 'flex-start',
                }}
              >
                <div
                  className="num"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 999,
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    background: passed
                      ? 'var(--evidence)'
                      : unlocked
                        ? selected
                          ? 'var(--signal)'
                          : 'var(--ink)'
                        : 'var(--rule-2)',
                    color: '#ffffff',
                    marginTop: 1,
                  }}
                >
                  {passed ? <IconCheck size={14} /> : unlocked ? lesson.order : <IconLock size={13} />}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: 4,
                        background: tone.bg,
                        color: tone.color,
                        border: `1px solid ${tone.border}`,
                      }}
                    >
                      {lesson.unit}
                    </span>
                    <span className="num" style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                      {lesson.estimatedMinutes} {tr('分钟', 'min')}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', lineHeight: 1.4 }}>
                    {isEn ? lesson.titleEn : lesson.titleZh}
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right: Active Lesson Studio */}
        <main
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--rule)',
            borderRadius: 'var(--r-card)',
            boxShadow: 'var(--shadow)',
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            gap: 22,
          }}
        >
          {/* Lesson Header */}
          <div style={{ borderBottom: '1px solid var(--rule)', paddingBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <span
                className="num"
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: 'var(--ink)',
                  color: '#ffffff',
                }}
              >
                {tr(`第 ${activeLesson.order} 课`, `Lesson ${activeLesson.order}`)}
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: unitBadgeTone(activeLesson.unit).bg,
                  color: unitBadgeTone(activeLesson.unit).color,
                  border: `1px solid ${unitBadgeTone(activeLesson.unit).border}`,
                }}
              >
                {isEn ? UNIT_LABELS[activeLesson.unit].en : UNIT_LABELS[activeLesson.unit].zh}
              </span>
              {activePassed && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: 'var(--evidence-wash)',
                    color: 'var(--evidence-ink)',
                    border: '1px solid var(--evidence-edge)',
                  }}
                >
                  <IconShieldCheck size={14} />
                  {tr('已过关', 'Mastered')}
                </span>
              )}
              {!activeUnlocked && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: 'var(--caution-wash)',
                    color: 'var(--caution-ink)',
                    border: '1px solid var(--caution-edge)',
                  }}
                >
                  <IconLock size={13} />
                  {tr(`完成第 ${activeLesson.order - 1} 课自测后解锁`, `Pass Lesson ${activeLesson.order - 1} quiz to unlock`)}
                </span>
              )}
            </div>

            <h2 className="h2" style={{ marginBottom: 8 }} data-testid="course-active-lesson-title">
              {isEn ? activeLesson.titleEn : activeLesson.titleZh}
            </h2>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.6 }}>
              <strong style={{ color: 'var(--ink)' }}>{tr('学习目标：', 'Goal: ')}</strong>
              {isEn ? activeLesson.goalEn : activeLesson.goalZh}
            </p>
          </div>

          {/* 1. Concept Brief & Visual Flow Diagram */}
          <section>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <IconSpark size={16} />
              <span>{tr('一、核心概念精讲与图解', '1. Concept Brief & Visual Flow')}</span>
            </h3>
            <p
              style={{
                fontSize: 14,
                lineHeight: 1.75,
                color: 'var(--ink)',
                background: 'var(--paper)',
                border: '1px solid var(--rule)',
                borderRadius: 'var(--r-btn)',
                padding: '14px 16px',
                marginBottom: 12,
              }}
            >
              {isEn ? activeLesson.conceptEn : activeLesson.conceptZh}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {(isEn ? activeLesson.diagramStepsEn : activeLesson.diagramStepsZh).map((step, idx, arr) => (
                <React.Fragment key={step}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '7px 12px',
                      borderRadius: 'var(--r-sm)',
                      background: 'var(--ai-core-wash)',
                      border: '1px solid var(--ai-core-edge)',
                      color: 'var(--ai-core-ink)',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    <span className="num" style={{ opacity: 0.75 }}>{idx + 1}.</span>
                    <span>{step}</span>
                  </div>
                  {idx < arr.length - 1 && (
                    <span aria-hidden style={{ color: 'var(--ink-3)', fontWeight: 700 }}>→</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </section>

          {/* 2. Interactive Lab & Linked Content Assets */}
          <section>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <IconCpu size={16} />
              <span>{tr('二、关联交互实验室与双语知识卡', '2. Interactive Lab & Linked Bilingual Assets')}</span>
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {(activeLesson.targetLabId || activeLesson.labTabId) && (() => {
                const primaryLab: ExtendedLabTabId = activeLesson.targetLabId ?? activeLesson.labTabId!;
                const secondaryLab: ExtendedLabTabId | undefined =
                  activeLesson.targetLabId && activeLesson.labTabId && activeLesson.targetLabId !== activeLesson.labTabId
                    ? activeLesson.labTabId
                    : undefined;
                return (
                  <>
                    <button
                      type="button"
                      data-testid="course-open-lab-btn"
                      onClick={() => onOpenLab?.(primaryLab)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '9px 14px',
                        borderRadius: 'var(--r-btn)',
                        border: 'none',
                        background: 'var(--ai-core)',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: onOpenLab ? 'pointer' : 'default',
                      }}
                    >
                      <IconCpu size={15} />
                      <span>
                        {tr('打开实验室：', 'Launch Lab: ')}
                        {isEn ? EXTENDED_LAB_META[primaryLab].en : EXTENDED_LAB_META[primaryLab].zh}
                      </span>
                      <IconExternal size={13} />
                    </button>
                    {secondaryLab && (
                      <button
                        type="button"
                        onClick={() => onOpenLab?.(secondaryLab)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '8px 12px',
                          borderRadius: 'var(--r-btn)',
                          border: '1px solid var(--ai-core-edge)',
                          background: 'var(--ai-core-wash)',
                          color: 'var(--ai-core-ink)',
                          fontWeight: 600,
                          fontSize: 12,
                          cursor: onOpenLab ? 'pointer' : 'default',
                        }}
                      >
                        <IconCpu size={13} />
                        <span>{isEn ? EXTENDED_LAB_META[secondaryLab].en : EXTENDED_LAB_META[secondaryLab].zh}</span>
                      </button>
                    )}
                  </>
                );
              })()}

              {onOpenDeepTutor && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenDeepTutor({
                      activeLessonId: activeLesson.id,
                      activeLabId: activeLesson.targetLabId ?? activeLesson.labTabId,
                    })
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 12px',
                    borderRadius: 'var(--r-btn)',
                    border: '1px solid var(--signal-edge)',
                    background: 'var(--signal-20)',
                    color: 'var(--signal-ink)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <IconSpark size={13} />
                  <span>{tr('向 DeepTutor 提问本课', 'Ask DeepTutor')}</span>
                </button>
              )}

              {activeLesson.assetIds.map((aid) => (
                <button
                  key={aid}
                  type="button"
                  data-testid={`course-asset-btn-${aid}`}
                  onClick={() => onOpenAsset?.(aid)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 12px',
                    borderRadius: 'var(--r-btn)',
                    border: '1px solid var(--rule-2)',
                    background: 'var(--paper)',
                    color: 'var(--ink)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: onOpenAsset ? 'pointer' : 'default',
                  }}
                >
                  <IconBook size={13} />
                  <span>{formatAssetTitle(aid)}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 3. Hands-On Action Checklist */}
          <section>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
              {tr('三、动手实操打卡清单（3 步）', '3. Hands-On Practice Checklist (3 Steps)')}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {activeLesson.checklist.map((step) => {
                const checked = checkedSet.has(step.id);
                return (
                  <label
                    key={step.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 'var(--r-btn)',
                      border: checked ? '1px solid var(--evidence-edge)' : '1px solid var(--rule)',
                      background: checked ? 'var(--evidence-wash)' : 'var(--paper)',
                      cursor: activeUnlocked ? 'pointer' : 'not-allowed',
                      opacity: activeUnlocked ? 1 : 0.65,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!activeUnlocked}
                      onChange={() => handleToggleChecklistStep(step.id)}
                      style={{ marginTop: 3, width: 16, height: 16, accentColor: 'var(--evidence)' }}
                    />
                    <span
                      style={{
                        fontSize: 13,
                        lineHeight: 1.55,
                        textDecoration: checked ? 'line-through' : 'none',
                        color: checked ? 'var(--evidence-ink)' : 'var(--ink)',
                      }}
                    >
                      {isEn ? step.textEn : step.textZh}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {/* 4. Three-Question Mastery Quiz */}
          <section
            style={{
              background: 'var(--paper)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-card)',
              padding: 18,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>
                {tr('四、过关自测（3 题答对 ≥2 题解锁下一课）', '4. Mastery Check (Score ≥2/3 to Unlock Next Lesson)')}
              </h3>
              {progress.quizScores[activeLesson.id] !== undefined && (
                <span className="num" style={{ fontSize: 12, fontWeight: 700, color: 'var(--evidence-ink)' }}>
                  {tr(
                    `历史最高：${progress.quizScores[activeLesson.id]}/3`,
                    `Best Score: ${progress.quizScores[activeLesson.id]}/3`,
                  )}
                </span>
              )}
            </div>

            {!activeUnlocked ? (
              <div style={{ fontSize: 13, color: 'var(--ink-2)', padding: '8px 0' }}>
                {tr(
                  `请先完成第 ${activeLesson.order - 1} 课的过关自测（答对 ≥2 题），即可解锁本课打卡与测验。`,
                  `Pass Lesson ${activeLesson.order - 1}'s mastery check (≥2/3) to unlock this lesson's checklist and quiz.`,
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {activeLesson.quiz.map((q, qIdx) => {
                  const chosen = quizSelections[q.id];
                  const options = isEn ? q.optionsEn : q.optionsZh;
                  return (
                    <div
                      key={q.id}
                      style={{
                        background: 'var(--surface)',
                        border: '1px solid var(--rule)',
                        borderRadius: 'var(--r-btn)',
                        padding: 14,
                      }}
                    >
                      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, lineHeight: 1.5 }}>
                        <span className="num" style={{ color: 'var(--signal-ink)', marginRight: 6 }}>
                          Q{qIdx + 1}.
                        </span>
                        {isEn ? q.questionEn : q.questionZh}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                        {options.map((opt, optIdx) => {
                          const isChosen = chosen === optIdx;
                          const isRight = optIdx === q.correctIndex;
                          let border = '1px solid var(--rule)';
                          let bg = 'var(--paper)';
                          if (quizSubmitted) {
                            if (isRight) {
                              border = '1px solid var(--evidence)';
                              bg = 'var(--evidence-wash)';
                            } else if (isChosen && !isRight) {
                              border = '1px solid var(--caution)';
                              bg = 'var(--caution-wash)';
                            }
                          } else if (isChosen) {
                            border = '2px solid var(--signal)';
                            bg = 'var(--signal-20)';
                          }
                          return (
                            <button
                              key={opt}
                              type="button"
                              data-testid={`course-quiz-option-${q.id}-${optIdx}`}
                              onClick={() => handleChooseOption(q.id, optIdx)}
                              style={{
                                textAlign: 'left',
                                padding: '9px 12px',
                                borderRadius: 'var(--r-sm)',
                                border,
                                background: bg,
                                cursor: quizSubmitted ? 'default' : 'pointer',
                                fontSize: 13,
                                lineHeight: 1.5,
                              }}
                            >
                              <strong className="num" style={{ marginRight: 8 }}>
                                {String.fromCharCode(65 + optIdx)}.
                              </strong>
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {quizSubmitted && (
                        <div
                          style={{
                            marginTop: 10,
                            padding: '8px 10px',
                            borderRadius: 'var(--r-sm)',
                            fontSize: 12,
                            lineHeight: 1.55,
                            background: chosen === q.correctIndex ? 'var(--evidence-wash)' : 'var(--caution-wash)',
                            color: chosen === q.correctIndex ? 'var(--evidence-ink)' : 'var(--caution-ink)',
                          }}
                        >
                          <strong>
                            {chosen === q.correctIndex
                              ? tr('答对了：', 'Correct: ')
                              : tr('解析：', 'Explanation: ')}
                          </strong>
                          {isEn ? q.explanationEn : q.explanationZh}
                        </div>
                      )}
                    </div>
                  );
                })}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  {!quizSubmitted ? (
                    <button
                      type="button"
                      disabled={!allQuizAnswered}
                      onClick={handleSubmitQuiz}
                      data-testid="course-quiz-submit-btn"
                      style={{
                        padding: '10px 18px',
                        borderRadius: 'var(--r-btn)',
                        border: 'none',
                        background: allQuizAnswered ? 'var(--signal)' : 'var(--rule-2)',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: allQuizAnswered ? 'pointer' : 'not-allowed',
                      }}
                    >
                      {tr('提交过关自测', 'Submit Mastery Check')}
                    </button>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <span
                        className="num"
                        data-testid="course-quiz-result"
                        style={{
                          fontWeight: 700,
                          fontSize: 14,
                          color: currentQuizScore >= 2 ? 'var(--evidence-ink)' : 'var(--caution-ink)',
                        }}
                      >
                        {currentQuizScore >= 2
                          ? tr(
                              `恭喜过关！得分 ${currentQuizScore}/3，已解锁下一课。`,
                              `Passed (${currentQuizScore}/3)! Next lesson unlocked.`,
                            )
                          : tr(
                              `当前得分 ${currentQuizScore}/3，需答对 ≥2 题解锁下一课，看看解析再试一次。`,
                              `Scored ${currentQuizScore}/3. Review the notes above and retry for ≥2/3.`,
                            )}
                      </span>
                      <button
                        type="button"
                        onClick={handleRetryQuiz}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '8px 12px',
                          borderRadius: 'var(--r-btn)',
                          border: '1px solid var(--rule-2)',
                          background: 'var(--surface)',
                          fontWeight: 600,
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        <IconRefresh size={13} />
                        {tr('重做本课测验', 'Retry Quiz')}
                      </button>
                      {currentQuizScore >= 2 && nextLesson && (
                        <button
                          type="button"
                          onClick={() => handleSelectLesson(nextLesson)}
                          style={{
                            padding: '9px 16px',
                            borderRadius: 'var(--r-btn)',
                            border: 'none',
                            background: 'var(--evidence)',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: 13,
                            cursor: 'pointer',
                          }}
                        >
                          {tr(`进入第 ${nextLesson.order} 课 →`, `Continue to Lesson ${nextLesson.order} →`)}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Open-Source Attribution & License Badge */}
          <footer
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 12,
              borderTop: '1px solid var(--rule)',
              fontSize: 12,
              color: 'var(--ink-3)',
            }}
          >
            <div>
              <strong style={{ color: 'var(--ink-2)' }}>{tr('课程灵感与协议致谢：', 'Curriculum Attribution: ')}</strong>
              <span>{activeLesson.openSourceAttribution.source}</span>
              {' · '}
              <span
                style={{
                  fontWeight: 700,
                  padding: '1px 6px',
                  borderRadius: 4,
                  background: 'var(--paper-2)',
                  color: 'var(--ink-2)',
                }}
              >
                {activeLesson.openSourceAttribution.license}
              </span>
              <span style={{ marginLeft: 8 }}>
                {isEn ? activeLesson.openSourceAttribution.noteEn : activeLesson.openSourceAttribution.noteZh}
              </span>
            </div>
            {activeLesson.openSourceAttribution.url && (
              <a
                href={activeLesson.openSourceAttribution.url}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  color: 'var(--ai-core-ink)',
                  textDecoration: 'none',
                  fontWeight: 600,
                }}
              >
                <span>{tr('查看开源仓库', 'View Open-Source Repo')}</span>
                <IconExternal size={12} />
              </a>
            )}
          </footer>
          {activeLesson.externalFurtherReading && activeLesson.externalFurtherReading.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '10px 12px',
                borderRadius: 'var(--r-btn)',
                background: 'var(--caution-wash)',
                border: '1px solid var(--caution-edge)',
                fontSize: 12,
              }}
            >
              <strong style={{ color: 'var(--caution-ink)' }}>
                {tr('红标仅外链延展阅读（External-Link-Only，不复用原教材文本）：', 'External Further Reading (Link-Only, No Text Adaptation):')}
              </strong>
              {activeLesson.externalFurtherReading.map((ref) => (
                <a
                  key={ref.url}
                  href={ref.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--ink)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <span>{isEn ? ref.titleEn : ref.titleZh}</span>
                  <IconExternal size={11} />
                </a>
              ))}
            </div>
          )}
        </main>
      </div>
      )}

      {/* ==================== Pillar 2: 自选课 (E1-E6) ==================== */}
      {activePillar === 'electives' && selectedElective && (
        <div className="course-path-split" data-testid="pillar-panel-electives">
          <aside
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-card)',
              boxShadow: 'var(--shadow)',
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', padding: '2px 4px 6px' }}>
              {tr('6 大角色与行业专修方向（E1-E6）', '6 Specialization Tracks (E1-E6)')}
            </div>
            {ELECTIVE_TRACKS.map((track) => {
              const selected = track.id === selectedElective.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  data-testid={`elective-item-${track.code}`}
                  onClick={() => setSelectedElectiveId(track.id)}
                  style={{
                    textAlign: 'left',
                    padding: '11px 12px',
                    borderRadius: 'var(--r-btn)',
                    border: selected ? '2px solid var(--signal)' : '1px solid var(--rule)',
                    background: selected ? 'var(--signal-20)' : 'var(--paper)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span className="chip chip-ai-core num">{track.code}</span>
                    <span className="xs muted num">{track.estimated_weeks} {tr('周', 'wks')}</span>
                  </div>
                  <strong style={{ fontSize: 13, color: 'var(--ink)' }}>
                    {isEn ? track.title_en : track.title_zh}
                  </strong>
                  <span className="xs muted">{track.ecosystem_export.toUpperCase()}</span>
                </button>
              );
            })}
          </aside>

          <main
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-card)',
              boxShadow: 'var(--shadow)',
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
          >
            <div style={{ borderBottom: '1px solid var(--rule)', paddingBottom: 14 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                <span className="chip chip-ai-core num">{selectedElective.code}</span>
                <span className="chip num">{selectedElective.estimated_weeks} {tr('周实战', 'weeks')}</span>
                <span className="chip chip-evidence">
                  {tr('生态出口：', 'Exit Ramp: ')}{selectedElective.ecosystem_export}
                </span>
              </div>
              <h2 className="h2" style={{ marginBottom: 6 }}>
                {isEn ? selectedElective.title_en : selectedElective.title_zh}
              </h2>
              <p className="small muted" style={{ lineHeight: 1.65 }}>
                {isEn ? selectedElective.summary_en : selectedElective.summary_zh}
              </p>
              <p className="xs" style={{ marginTop: 8 }}>
                <strong>{tr('先修要求：', 'Prerequisites: ')}</strong>
                {isEn ? selectedElective.prerequisites_summary_en : selectedElective.prerequisites_summary_zh}
              </p>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                {onLaunchClassroom && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    data-testid={`elective-launch-classroom-${selectedElective.code}`}
                    onClick={() => onLaunchClassroom('elective', selectedElective.id)}
                  >
                    <IconGrid size={14} />
                    {tr('在沉浸课堂开启', 'Launch in Immersive Classroom')}
                  </button>
                )}
                {onOpenDeepTutor && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      onOpenDeepTutor({
                        activeLessonId: selectedElective.id,
                        activeLabId: ELECTIVE_LAB_LINKS[selectedElective.code],
                      })
                    }
                  >
                    <IconSpark size={14} />
                    {tr('问 DeepTutor', 'Ask DeepTutor')}
                  </button>
                )}
                {onOpenLab && ELECTIVE_LAB_LINKS[selectedElective.code] && (
                  <button
                    type="button"
                    className="btn btn-ink btn-sm"
                    onClick={() => onOpenLab(ELECTIVE_LAB_LINKS[selectedElective.code]!)}
                  >
                    <IconCpu size={14} />
                    {isEn
                      ? EXTENDED_LAB_META[ELECTIVE_LAB_LINKS[selectedElective.code]!].en
                      : EXTENDED_LAB_META[ELECTIVE_LAB_LINKS[selectedElective.code]!].zh}
                  </button>
                )}
              </div>
            </div>

            {/* 4-Unit Syllabus */}
            <section>
              <h3 className="h3" style={{ marginBottom: 10 }}>
                {tr('四单元实战大纲', '4-Unit Studio Syllabus')}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                {selectedElective.syllabus_units.map((u) => (
                  <div
                    key={u.unit_id}
                    style={{
                      background: 'var(--paper)',
                      border: '1px solid var(--rule)',
                      borderRadius: 'var(--r-btn)',
                      padding: 12,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <strong className="xs num">{u.unit_id}</strong>
                      <span className="xs muted num">{u.hours}h</span>
                    </div>
                    <div className="small" style={{ fontWeight: 700, marginBottom: 4 }}>
                      {isEn ? u.title_en : u.title_zh}
                    </div>
                    <p className="xs muted">{isEn ? u.outcome_en : u.outcome_zh}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Ecosystem Exit Ramps */}
            <section
              style={{
                background: 'var(--paper)',
                border: '1px solid var(--rule)',
                borderRadius: 'var(--r-btn)',
                padding: 14,
              }}
            >
              <h3 className="h3" style={{ marginBottom: 8 }}>
                {tr('生态出口（ArkheOS / ArkheCoplay / 开源 PR）', 'Ecosystem Exit Ramps (ArkheOS / ArkheCoplay / Open PR)')}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                <div>
                  <strong className="xs">ArkheOS</strong>
                  <p className="xs muted">
                    {isEn ? selectedElective.ecosystem_exit_ramps.arkheos_hook_en : selectedElective.ecosystem_exit_ramps.arkheos_hook_zh}
                  </p>
                </div>
                <div>
                  <strong className="xs">ArkheCoplay</strong>
                  <p className="xs muted">
                    {isEn ? selectedElective.ecosystem_exit_ramps.arkhecoplay_hook_en : selectedElective.ecosystem_exit_ramps.arkhecoplay_hook_zh}
                  </p>
                </div>
                <div>
                  <strong className="xs">{tr('社区开源 PR', 'Community OSS PR')}</strong>
                  <p className="xs muted">
                    {isEn ? selectedElective.ecosystem_exit_ramps.community_pr_track_en : selectedElective.ecosystem_exit_ramps.community_pr_track_zh}
                  </p>
                </div>
              </div>
            </section>

            {/* GREEN Primary Repos vs RED Link-Only */}
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              <div
                style={{
                  background: 'var(--evidence-wash)',
                  border: '1px solid var(--evidence-edge)',
                  borderRadius: 'var(--r-btn)',
                  padding: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <span className="chip chip-evidence">GREEN · {tr('绿标可商用复用仓', 'Permissive Primary Repos')}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(selectedElective.green_open_source_refs || selectedElective.green_resources || []).map((repo) => (
                    <a
                      key={repo.source}
                      href={repo.url || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="xs"
                      style={{ color: 'var(--evidence-ink)', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', gap: 6 }}
                    >
                      <span>{repo.source}</span>
                      <span className="num" style={{ fontWeight: 700 }}>{repo.license}</span>
                    </a>
                  ))}
                </div>
              </div>

              <div
                style={{
                  background: 'var(--caution-wash)',
                  border: '1px solid var(--caution-edge)',
                  borderRadius: 'var(--r-btn)',
                  padding: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <span className="chip chip-caution">RED · External-Link-Only</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(selectedElective.external_further_reading || []).map((ref) => (
                    <a
                      key={ref.url}
                      href={ref.url}
                      target="_blank"
                      rel="noreferrer"
                      className="xs"
                      style={{ color: 'var(--caution-ink)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <span>{ref.source}</span>
                      <IconExternal size={11} />
                    </a>
                  ))}
                </div>
              </div>
            </section>
          </main>
        </div>
      )}

      {/* ==================== Pillar 3: 硬核知识课 (K1-K6) ==================== */}
      {activePillar === 'knowledge' && selectedKnowledge && (
        <div className="course-path-split" data-testid="pillar-panel-knowledge">
          <aside
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-card)',
              boxShadow: 'var(--shadow)',
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', padding: '2px 4px 6px' }}>
              {tr('6 阶自主硬核技术路线（K1-K6）', '6-Tier Self-Directed Frontier Track (K1-K6)')}
            </div>
            {KNOWLEDGE_TIERS.map((tier) => {
              const selected = tier.id === selectedKnowledge.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  data-testid={`knowledge-tier-${tier.code}`}
                  onClick={() => setSelectedKnowledgeId(tier.id)}
                  style={{
                    textAlign: 'left',
                    padding: '11px 12px',
                    borderRadius: 'var(--r-btn)',
                    border: selected ? '2px solid var(--ai-core)' : '1px solid var(--rule)',
                    background: selected ? 'var(--ai-core-wash)' : 'var(--paper)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="chip chip-ai-core num">Tier {tier.tier} · {tier.code}</span>
                    <span className="xs muted num">{tier.estimated_weeks} {tr('周', 'wks')}</span>
                  </div>
                  <strong style={{ fontSize: 13, color: 'var(--ink)' }}>
                    {isEn ? tier.title_en : tier.title_zh}
                  </strong>
                </button>
              );
            })}
          </aside>

          <main
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-card)',
              boxShadow: 'var(--shadow)',
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
          >
            <div style={{ borderBottom: '1px solid var(--rule)', paddingBottom: 14 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                <span className="chip chip-ai-core num">Tier {selectedKnowledge.tier} · {selectedKnowledge.code}</span>
                <span className="chip num">{selectedKnowledge.estimated_weeks} {tr('周自主进阶', 'weeks')}</span>
              </div>
              <h2 className="h2" style={{ marginBottom: 6 }}>
                {isEn ? selectedKnowledge.title_en : selectedKnowledge.title_zh}
              </h2>
              <p className="small muted" style={{ lineHeight: 1.65 }}>
                {isEn ? selectedKnowledge.summary_en : selectedKnowledge.summary_zh}
              </p>
              <p className="xs" style={{ marginTop: 8 }}>
                <strong>{tr('先修阶梯：', 'Prerequisites: ')}</strong>
                {isEn ? selectedKnowledge.prerequisites_summary_en : selectedKnowledge.prerequisites_summary_zh}
              </p>

              {/* Direct links to the 5 new browser labs + Classroom + DeepTutor */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                {onOpenLab &&
                  KNOWLEDGE_LAB_LINKS[selectedKnowledge.code].map((labId) => (
                    <button
                      key={labId}
                      type="button"
                      className="btn btn-primary btn-sm"
                      data-testid={`knowledge-open-lab-${labId}`}
                      onClick={() => onOpenLab(labId)}
                    >
                      <IconCpu size={14} />
                      {tr('启动实验室：', 'Open Lab: ')}
                      {isEn ? EXTENDED_LAB_META[labId].en : EXTENDED_LAB_META[labId].zh}
                    </button>
                  ))}
                {onLaunchClassroom && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => onLaunchClassroom('knowledge', selectedKnowledge.id)}
                  >
                    <IconGrid size={14} />
                    {tr('沉浸课堂精讲', 'Immersive Classroom')}
                  </button>
                )}
                {onOpenDeepTutor && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      onOpenDeepTutor({
                        activeLessonId: selectedKnowledge.id,
                        activeLabId: KNOWLEDGE_LAB_LINKS[selectedKnowledge.code][0],
                      })
                    }
                  >
                    <IconSpark size={14} />
                    {tr('问 DeepTutor', 'Ask DeepTutor')}
                  </button>
                )}
              </div>
            </div>

            {/* Build-From-Scratch Micro-Projects with Verifiable Pass Checks */}
            <section>
              <h3 className="h3" style={{ marginBottom: 10 }}>
                {tr('从零手搓微项目与可验证验收命令', 'Build-From-Scratch Micro-Projects & Verifiable Pass Checks')}
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selectedKnowledge.build_from_scratch_projects.map((proj) => (
                  <div
                    key={proj.repo_template_name}
                    style={{
                      background: 'var(--paper)',
                      border: '1px solid var(--rule)',
                      borderRadius: 'var(--r-btn)',
                      padding: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                      <strong className="small">{isEn ? proj.title_en : proj.title_zh}</strong>
                      <span className="chip num">{proj.repo_template_name}</span>
                    </div>
                    <p className="xs muted">{isEn ? proj.scope_en : proj.scope_zh}</p>
                    <div className="xs" style={{ color: 'var(--evidence-ink)' }}>
                      <strong>{tr('验收标准：', 'Pass Check: ')}</strong>
                      {isEn ? proj.verifiable_pass_criteria_en : proj.verifiable_pass_criteria_zh}
                    </div>
                    <code
                      style={{
                        display: 'block',
                        padding: '6px 10px',
                        borderRadius: 'var(--r-sm)',
                        background: 'var(--surface)',
                        border: '1px solid var(--rule)',
                        fontSize: 12,
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {proj.automated_check_command}
                    </code>
                  </div>
                ))}
              </div>
            </section>

            {/* GREEN vs RED License Separation */}
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              <div
                style={{
                  background: 'var(--evidence-wash)',
                  border: '1px solid var(--evidence-edge)',
                  borderRadius: 'var(--r-btn)',
                  padding: 12,
                }}
              >
                <div style={{ marginBottom: 8 }}>
                  <span className="chip chip-evidence">GREEN · {tr('绿标开源底座', 'Verified Permissive Repos')}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(selectedKnowledge.green_open_source_refs || selectedKnowledge.green_resources || []).map((repo) => (
                    <a
                      key={repo.source}
                      href={repo.url || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="xs"
                      style={{ color: 'var(--evidence-ink)', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', gap: 6 }}
                    >
                      <span>{repo.source}</span>
                      <span className="num" style={{ fontWeight: 700 }}>{repo.license}</span>
                    </a>
                  ))}
                </div>
              </div>

              <div
                style={{
                  background: 'var(--caution-wash)',
                  border: '1px solid var(--caution-edge)',
                  borderRadius: 'var(--r-btn)',
                  padding: 12,
                }}
              >
                <div style={{ marginBottom: 8 }}>
                  <span className="chip chip-caution">RED · External-Link-Only</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(selectedKnowledge.external_further_reading || []).map((ref) => (
                    <a
                      key={ref.url}
                      href={ref.url}
                      target="_blank"
                      rel="noreferrer"
                      className="xs"
                      style={{ color: 'var(--caution-ink)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <span>{ref.source}</span>
                      <IconExternal size={11} />
                    </a>
                  ))}
                </div>
              </div>
            </section>
          </main>
        </div>
      )}

      {/* ==================== Pillar 4: 拓展课 & ArkheSim (4) ==================== */}
      {activePillar === 'extension' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} data-testid="pillar-panel-extension">
          <section className="section-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="h2">{tr('4 款可玩 ArkheSim 复杂系统微模拟', '4 Playable ArkheSim Complex-Systems Simulations')}</h2>
                <p className="xs muted">
                  {tr(
                    '包含隐藏反馈规则与苏格拉底复盘，支持直接进入工坊推演或在沉浸课堂分组讨论。',
                    'Featuring hidden feedback rules and Socratic debriefs. Launch straight into ArkheSim Lab or Immersive Classroom.',
                  )}
                </p>
              </div>
              {onOpenStudios && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  data-testid="pillar-launch-arkhesim-btn"
                  onClick={() => onOpenStudios('arkhesim')}
                >
                  <IconTarget size={14} />
                  {tr('进入 ArkheSim 博弈实验室', 'Open ArkheSim Lab')}
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              {ARKHESIM_SCENARIOS.map((sim, idx) => (
                <div
                  key={sim.id}
                  style={{
                    background: 'var(--paper)',
                    border: '1px solid var(--rule)',
                    borderRadius: 'var(--r-btn)',
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="chip chip-ai-core num">SIM-0{idx + 1}</span>
                    <span className="xs muted num">{sim.player_count} · {sim.duration_minutes}m</span>
                  </div>
                  <strong className="small">{isEn ? sim.title_en : sim.title_zh}</strong>
                  <p className="xs muted">{isEn ? sim.summary_en : sim.summary_zh}</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                    {onOpenStudios && (
                      <button type="button" className="btn btn-ink btn-sm" onClick={() => onOpenStudios('arkhesim')}>
                        {tr('开始推演', 'Play Sim')}
                      </button>
                    )}
                    {onLaunchClassroom && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => onLaunchClassroom('simulation', sim.id)}
                      >
                        {tr('沉浸课堂', 'Classroom')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="section-card">
            <h3 className="h3">{tr('跨学科拓展模块（X1-X5）', 'Cross-Disciplinary Modules (X1-X5)')}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {CROSS_DISCIPLINARY_MODULES.map((mod) => (
                <div
                  key={mod.code}
                  style={{
                    background: 'var(--paper)',
                    border: '1px solid var(--rule)',
                    borderRadius: 'var(--r-btn)',
                    padding: 12,
                  }}
                >
                  <span className="chip num" style={{ marginBottom: 6 }}>{mod.code}</span>
                  <div className="small" style={{ fontWeight: 700, marginBottom: 4 }}>
                    {isEn ? mod.titleEn : mod.titleZh}
                  </div>
                  <p className="xs muted">{isEn ? mod.summaryEn : mod.summaryZh}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ==================== Pillar 5: 讨论课 (24) ==================== */}
      {activePillar === 'seminars' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} data-testid="pillar-panel-seminars">
          <section className="section-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="h2">
                  {tr(
                    `24 份高密度讨论课案卷（${ARKHE_CONUNDRUMS.length} 两难 · ${HBS_CASE_DOSSIERS.length} 商业案例 · ${PAPER_TEARDOWN_GUIDES.length} 论文拆解）`,
                    `24 Seminar Assets (${ARKHE_CONUNDRUMS.length} Conundrums · ${HBS_CASE_DOSSIERS.length} HBS Cases · ${PAPER_TEARDOWN_GUIDES.length} Papers)`,
                  )}
                </h2>
                <p className="xs muted">
                  {tr('进入讨论课工坊完成立场投票、数据案卷核查与三遍论文拆解。', 'Open Seminar Studio for live stance voting, numeric exhibits, and 3-pass paper rundowns.')}
                </p>
              </div>
              {onOpenStudios && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  data-testid="pillar-launch-seminars-btn"
                  onClick={() => onOpenStudios('seminars')}
                >
                  <IconBook size={14} />
                  {tr('进入讨论课工坊', 'Open Seminar Studio')}
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 12 }}>
              <div style={{ background: 'var(--paper)', border: '1px solid var(--rule)', borderRadius: 'var(--r-btn)', padding: 14 }}>
                <strong className="small">{tr(`两难微研讨 (${ARKHE_CONUNDRUMS.length})`, `ArkheConundrums (${ARKHE_CONUNDRUMS.length})`)}</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  {ARKHE_CONUNDRUMS.slice(0, 6).map((c) => (
                    <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className="xs">{isEn ? c.title_en : c.title_zh}</span>
                      {onLaunchClassroom && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onLaunchClassroom('conundrum', c.id)}>
                          {tr('开课', 'Run')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ background: 'var(--paper)', border: '1px solid var(--rule)', borderRadius: 'var(--r-btn)', padding: 14 }}>
                <strong className="small">{tr(`HBS 风格商业案卷 (${HBS_CASE_DOSSIERS.length})`, `HBS-Style Cases (${HBS_CASE_DOSSIERS.length})`)}</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  {HBS_CASE_DOSSIERS.map((c) => (
                    <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className="xs">{isEn ? c.title_en : c.title_zh}</span>
                      {onLaunchClassroom && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onLaunchClassroom('case', c.id)}>
                          {tr('开课', 'Run')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ background: 'var(--paper)', border: '1px solid var(--rule)', borderRadius: 'var(--r-btn)', padding: 14 }}>
                <strong className="small">{tr(`经典与前沿论文精读 (${PAPER_TEARDOWN_GUIDES.length})`, `Paper Teardowns (${PAPER_TEARDOWN_GUIDES.length})`)}</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  {PAPER_TEARDOWN_GUIDES.map((p) => (
                    <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className="xs">{isEn ? p.title_en : p.title_zh}</span>
                      {onLaunchClassroom && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onLaunchClassroom('paper', p.id)}>
                          {tr('开课', 'Run')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== Pillar 6: 辩论课 (12 题 · 5 赛制) ==================== */}
      {activePillar === 'debates' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} data-testid="pillar-panel-debates">
          <section className="section-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="h2">
                  {tr(
                    `${DEBATE_MOTIONS.length} 道分级辩题 · ${DEBATE_FORMATS.length} 大赛制 · ${LOGICAL_FALLACY_CARDS.length} 张 Van Cleave 谬误黄牌`,
                    `${DEBATE_MOTIONS.length} Graded Motions · ${DEBATE_FORMATS.length} Formats · ${LOGICAL_FALLACY_CARDS.length} Van Cleave Fallacy Cards`,
                  )}
                </h2>
                <p className="xs muted">
                  {tr(
                    '包含钢人化反转、实时谬误黄牌预警与红蓝军 IC 硬否决演练。',
                    'Includes mandatory Steelman Flip, live CC-BY fallacy yellow cards, and Red-Team IC veto hearings.',
                  )}
                </p>
              </div>
              {onOpenStudios && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  data-testid="pillar-launch-debates-btn"
                  onClick={() => onOpenStudios('debates')}
                >
                  <IconShieldCheck size={14} />
                  {tr('进入结构化辩论场', 'Open Debate Arena')}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {DEBATE_FORMATS.map((fmt) => (
                <span key={fmt.format_id} className="chip chip-ai-core">
                  {isEn ? fmt.name_en : fmt.name_zh} ({fmt.total_minutes}m)
                </span>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
              {DEBATE_MOTIONS.slice(0, 6).map((motion) => (
                <div
                  key={motion.id}
                  style={{
                    background: 'var(--paper)',
                    border: '1px solid var(--rule)',
                    borderRadius: 'var(--r-btn)',
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <strong className="small">{isEn ? motion.title_en : motion.title_zh}</strong>
                  <p className="xs muted">{isEn ? motion.motion_en : motion.motion_zh}</p>
                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                    {onOpenStudios && (
                      <button type="button" className="btn btn-ink btn-sm" onClick={() => onOpenStudios('debates')}>
                        {tr('去辩论场', 'Debate')}
                      </button>
                    )}
                    {onLaunchClassroom && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => onLaunchClassroom('debate', motion.id)}
                      >
                        {tr('沉浸课堂', 'Classroom')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ==================== Pillar 7: 实验课 (180 门 · 9 大交互实验室) ==================== */}
      {activePillar === 'labs' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} data-testid="pillar-panel-labs">
          <section className="section-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="h2">
                  {tr(
                    '180 门动手实验课 · 9 大浏览器零门槛交互实验台',
                    '180 Lab Practicum Courses · 9 Browser-Native Interactive Labs',
                  )}
                </h2>
                <p className="xs muted">
                  {tr(
                    '覆盖自动微分、注意力矩阵、RLVR/GRPO、KV Cache Roofline、Agent Harness 评测与 AI 单位经济沙盘。',
                    'Hands-on benchmarks spanning Autograd, Attention, RLVR/GRPO, KV Roofline, Agent Evals, and AI Unit Margin.',
                  )}
                </p>
              </div>
              {onOpenCatalog && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  data-testid="pillar-launch-lab-catalog-btn"
                  onClick={() => onOpenCatalog({ pillar: 'lab_practicum' })}
                >
                  <IconGrid size={14} />
                  {tr('浏览全部 180 门实验课', 'Browse All 180 Lab Courses')}
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              {(Object.entries(EXTENDED_LAB_META) as Array<[ExtendedLabTabId, (typeof EXTENDED_LAB_META)[ExtendedLabTabId]]>).map(
                ([labId, meta], idx) => (
                  <div
                    key={labId}
                    style={{
                      background: 'var(--paper)',
                      border: '1px solid var(--rule)',
                      borderRadius: 'var(--r-btn)',
                      padding: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="chip chip-ai-core num">LAB-0{idx + 1}</span>
                      <span className="xs muted">{labId}</span>
                    </div>
                    <strong className="small">{isEn ? meta.en : meta.zh}</strong>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                      {onOpenLab && (
                        <button
                          type="button"
                          className="btn btn-ink btn-sm"
                          onClick={() => onOpenLab(labId)}
                        >
                          <IconCpu size={13} />
                          {tr('打开实验室', 'Launch Lab')}
                        </button>
                      )}
                      {onOpenCatalog && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => onOpenCatalog({ pillar: 'lab_practicum' })}
                        >
                          {tr('配套实验课', 'Lab Courses')}
                        </button>
                      )}
                    </div>
                  </div>
                ),
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default CoursePathPage;
