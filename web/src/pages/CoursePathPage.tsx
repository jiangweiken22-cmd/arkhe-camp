import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import {
  COURSE_PATHS,
  COURSE_TRACK_META,
  UNIT_LABELS,
  audienceModeToCourseTrack,
  type CourseLabTabId,
  type CourseLesson,
  type CourseTrackId,
  type CurriculumUnitCode,
} from '../data/coursePaths';
import type { KnowledgeCardData, LectureData, RangeData } from '../types/domain';
import {
  IconBook,
  IconCheck,
  IconCpu,
  IconExternal,
  IconLock,
  IconRefresh,
  IconShieldCheck,
  IconSpark,
} from '../components/Icons';

export interface CoursePathProgressSnapshot {
  completedLessonIds: string[];
  checkedStepIds: string[];
  quizScores: Record<string, number>;
  updatedAt: string;
}

export interface CoursePathPageProps {
  initialTrack?: CourseTrackId;
  projectId?: string;
  allCards?: KnowledgeCardData[];
  lectures?: LectureData[];
  ranges?: RangeData[];
  onOpenLab?: (labTabId: CourseLabTabId) => void;
  onOpenAsset?: (assetId: string) => void;
  onBackToWorkbench?: () => void;
  onProgressChange?: (snapshot: CoursePathProgressSnapshot) => void;
}

const STORAGE_PREFIX = 'yuandian:course_path_progress:v1:';
const TRACK_ORDER: CourseTrackId[] = ['track_a', 'track_b', 'adult'];

const LAB_LABELS: Record<CourseLabTabId, { zh: string; en: string }> = {
  tokenizer: { zh: '分词与温度采样实验室', en: 'Tokenizer & Temperature Lab' },
  attention: { zh: '自注意力聚光灯实验室', en: 'Self-Attention Spotlight Lab' },
  embedding: { zh: '语义星空与 RAG 实验室', en: 'Embeddings & Open-Book RAG Lab' },
  reasoning: { zh: '慢思考与扩散去噪实验室', en: 'Reasoning & Diffusion Lab' },
};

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
  projectId = 'default',
  allCards = [],
  lectures = [],
  ranges = [],
  onOpenLab,
  onOpenAsset,
  onBackToWorkbench,
  onProgressChange,
}) => {
  const { tr, isEn, audienceMode } = useI18n();
  const storageKey = `${STORAGE_PREFIX}${projectId}`;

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
      {/* Top Hero & Track Selector */}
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
            marginBottom: 18,
          }}
        >
          <div style={{ maxWidth: 740 }}>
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
              <span>{tr('系统化双语进阶课表 · 40 节实证路径', 'Structured Bilingual Course Paths · 40 Guided Lessons')}</span>
            </div>
            <h1 className="h1" style={{ marginBottom: 6 }}>
              {isEn ? trackMeta.titleEn : trackMeta.titleZh}
            </h1>
            <p className="muted" style={{ fontSize: 14, lineHeight: 1.6 }}>
              {isEn ? trackMeta.subtitleEn : trackMeta.subtitleZh}
            </p>
          </div>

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

        {/* 3-Track Switcher */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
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
                onClick={() => {
                  setActiveTrack(tid);
                  setUnitFilter('ALL');
                }}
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
                    {isEn ? meta.badgeEn : meta.badgeZh}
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
      </section>

      {/* Main Master-Detail Split */}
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
              {activeLesson.labTabId && (
                <button
                  type="button"
                  data-testid="course-open-lab-btn"
                  onClick={() => onOpenLab?.(activeLesson.labTabId!)}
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
                    {isEn ? LAB_LABELS[activeLesson.labTabId].en : LAB_LABELS[activeLesson.labTabId].zh}
                  </span>
                  <IconExternal size={13} />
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
        </main>
      </div>
    </div>
  );
};

export default CoursePathPage;
