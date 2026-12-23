import React, { useEffect, useMemo, useState } from 'react';
import {
  DEBATE_FORMATS,
  DEBATE_FORMATS_CATALOG,
  DEBATE_MOTIONS,
  DEBATE_RUBRICS,
  LOGICAL_FALLACY_CARDS,
  LOGICAL_FALLACY_DECK,
  type DebateFormatId,
  type DebateFormatSpec,
  type DebateMotionItem,
  type DebateScoringRubric,
  type FallacyYellowCard,
} from '@/data/curriculumCatalog';
import type { CourseTrackId } from '@/data/coursePaths';
import { pb, TUTOR_API_URL } from '@/services/pb';

type TrackFilterId = 'all' | CourseTrackId;
type SideRole = 'pro' | 'con' | 'red_team';
type BackendMode = 'idle' | 'live' | 'offline';
export type IcVerdict = 'Approve' | 'Conditional Milestone' | 'Stop-Loss Kill';

export interface ArkheOsVetoPayload {
  motionId: string;
  motionTitle: string;
  formatId: DebateFormatId;
  side: SideRole;
  steelmanText: string;
  rebuttalText: string;
  rubricId: string;
  scores: Record<string, number>;
  totalScore: number;
  maxScore: number;
  verdict: IcVerdict;
  triggeredVetoes: string[];
  thrownYellowCards: string[];
}

export interface DebateArenaPageProps {
  lang: 'zh' | 'en';
  onLaunchClassroom?: (sourceType: string, sourceId: string) => void;
  onSendToArkheOsVeto?: (payload: ArkheOsVetoPayload) => void;
}

interface DebateTurnMessage {
  id: string;
  role: 'learner' | 'challenger' | 'yellow_card' | 'steelman';
  titleZh: string;
  titleEn: string;
  text: string;
  fallacyWarnings?: FallacyYellowCard[];
  scoreBadge?: string;
}

interface LocalSteelmanResult {
  passed: boolean;
  score: number;
  feedbackZh: string;
  feedbackEn: string;
}

const TRACK_FILTERS: Array<{ id: TrackFilterId; zh: string; en: string }> = [
  { id: 'all', zh: '全部学段', en: 'All Tracks' },
  { id: 'track_a', zh: '9-11', en: '9-11' },
  { id: 'track_b', zh: '12-15', en: '12-15' },
  { id: 'track_c', zh: '16-18', en: '16-18' },
  { id: 'adult', zh: '18+', en: '18+' },
];

const FALLACY_PATTERNS: Array<{ cardId: string; regex: RegExp }> = [
  { cardId: 'YC-01', regex: /只想禁止|退回纸笔|完全不管|want to ban all|return to paper|hate progress/i },
  { cardId: 'YC-02', regex: /要么.*要么|非黑即白|只有两条路|either.*or|only two choices/i },
  { cardId: 'YC-03', regex: /必然导致|一定会毁掉|迟早全部|inevitably|guaranteed to destroy|slippery/i },
  { cardId: 'YC-04', regex: /你们太年轻|没做过公司|外行|too young|never ran a company|inexperienced/i },
  { cardId: 'YC-05', regex: /某大佬说|网红说|AI 也同意|influencer said|celebrity said|ai agreed/i },
  { cardId: 'YC-06', regex: /换了.*所以翻倍|之后就涨了|happened right after.*proves/i },
  { cardId: 'YC-07', regex: /两个同学|几个朋友|我身边都|two friends|my classmates all/i },
  { cardId: 'YC-08', regex: /那几家独角兽|看看成功案例|look at those unicorns|only winners/i },
  { cardId: 'YC-09', regex: /本质上就是|因为本来就|inherently because|by definition better/i },
  { cardId: 'YC-11', regex: /多么热爱|通宵努力|passion for|worked all night/i },
  { cardId: 'YC-12', regex: /已经花了|沉没|写了这么多代码|already spent|too much invested|cannot waste/i },
];

function buildTutorHeaders(lang: 'zh' | 'en'): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Arkhe-Locale': lang === 'zh' ? 'zh-CN' : 'en-US',
  };
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  }
  return headers;
}

async function fetchJsonWithTimeout<T>(url: string, init: RequestInit, timeoutMs = 5000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

function detectLocalFallacies(text: string): FallacyYellowCard[] {
  const found: FallacyYellowCard[] = [];
  for (const p of FALLACY_PATTERNS) {
    if (p.regex.test(text)) {
      const card = LOGICAL_FALLACY_CARDS.find((c) => c.card_id === p.cardId);
      if (card) found.push(card);
    }
  }
  return found;
}

function evaluateLocalSteelman(text: string): LocalSteelmanResult {
  const cleaned = text.trim();
  const hasStrawman =
    /荒谬|愚蠢|胡说|根本不懂|只想禁止一切|stupid|ridiculous|nonsense|clueless|ban everything/i.test(
      cleaned,
    );
  const hasMechanism =
    /因为|由于|机制|代价|风险|成本|证据|数据|留存|公平|效率|because|mechanism|cost|risk|evidence|incentive|tradeoff|fairness|churn/i.test(
      cleaned,
    );
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const charLen = cleaned.length;

  if (charLen < 20 && wordCount < 6) {
    return {
      passed: false,
      score: 35,
      feedbackZh:
        '复述过于简短（需至少 20 字），请完整陈述对手最强的一条因果机制，不可一笔带过。',
      feedbackEn:
        'Too brief to qualify as a Steelman (minimum ~20 characters). State your opponent strongest causal mechanism clearly.',
    };
  }
  if (hasStrawman) {
    return {
      passed: false,
      score: 42,
      feedbackZh:
        '触发稻草人预警（YC-01）：检测到贬损或夸张化措辞。请删去嘲讽字眼，用对手自己也会点头认可的话重述。',
      feedbackEn:
        'Straw Man flag (YC-01): caricatured phrasing detected. Restate the rival case in language your opponent would endorse.',
    };
  }
  const score = hasMechanism ? Math.min(96, 76 + Math.min(20, Math.floor(charLen / 8))) : 72;
  return {
    passed: true,
    score,
    feedbackZh: hasMechanism
      ? '钢人化复述通过：完整呈现了对手的核心机制与担忧，已解锁正式反驳回合。'
      : '钢人化复述通过（建议下次补充更具体的因果机制词），已解锁正式反驳回合。',
    feedbackEn: hasMechanism
      ? 'Steelman verified: captures rival causal mechanism fairly. Rebuttal submission is now unlocked.'
      : 'Steelman passed (tip: name the exact causal mechanism next time). Rebuttal is now unlocked.',
  };
}

function buildOfflineChallengerReply(
  motion: DebateMotionItem,
  side: SideRole,
  rebuttal: string,
  detected: FallacyYellowCard[],
  lang: 'zh' | 'en',
): string {
  const isZh = lang === 'zh';
  const counterSeeds = side === 'pro' ? motion.con_evidence_seeds : motion.pro_evidence_seeds;
  const seed = counterSeeds[Math.abs(rebuttal.length) % counterSeeds.length];
  const trap = motion.cross_exam_traps[Math.abs(rebuttal.length) % motion.cross_exam_traps.length];

  if (detected.length > 0) {
    const first = detected[0];
    return isZh
      ? `黄牌警告（${first.card_id} ${first.name_zh}）！${first.yellow_card_rebuttal_zh} 此外，针对你方主张，反方核心证据指出：${seed.zh} 质询追问：${trap.question_zh}`
      : `Yellow Card (${first.card_id} ${first.name_en})! ${first.yellow_card_rebuttal_en} Furthermore, opposing evidence notes: ${seed.en} Cross-exam: ${trap.question_en}`;
  }

  return isZh
    ? `我已收到你方反驳，但请直面两个尖锐缺口：首先，${seed.zh} 其次，请用可验证数字回答交叉质询：${trap.question_zh}（警惕弱回答陷阱：${trap.weak_answer_trap_zh}）`
    : `Rebuttal logged, yet two sharp gaps remain. First: ${seed.en} Second, answer this cross-exam with verifiable numbers: ${trap.question_en} (Avoid trap: ${trap.weak_answer_trap_en})`;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DebateArenaPage: React.FC<DebateArenaPageProps> = ({
  lang,
  onLaunchClassroom,
  onSendToArkheOsVeto,
}) => {
  const isZh = lang === 'zh';
  const [backendMode, setBackendMode] = useState<BackendMode>('idle');
  const [busy, setBusy] = useState(false);

  // Format & Timer State
  const [selectedFormatId, setSelectedFormatId] = useState<DebateFormatId>(
    DEBATE_FORMATS[0].format_id,
  );
  const activeFormat: DebateFormatSpec =
    DEBATE_FORMATS.find((f) => f.format_id === selectedFormatId) ?? DEBATE_FORMATS[0];
  const [selectedStageIdx, setSelectedStageIdx] = useState(0);
  const [configuredSeconds, setConfiguredSeconds] = useState(
    (activeFormat.stages[0]?.minutes ?? 4) * 60,
  );
  const [remainingSeconds, setRemainingSeconds] = useState(
    (activeFormat.stages[0]?.minutes ?? 4) * 60,
  );
  const [timerRunning, setTimerRunning] = useState(false);

  // Motion Browser State
  const [trackFilter, setTrackFilter] = useState<TrackFilterId>('all');
  const filteredMotions = useMemo(
    () =>
      trackFilter === 'all'
        ? DEBATE_MOTIONS
        : DEBATE_MOTIONS.filter((m) => m.age_tracks.includes(trackFilter)),
    [trackFilter],
  );
  const [selectedMotionId, setSelectedMotionId] = useState<string>(DEBATE_MOTIONS[0].id);
  const activeMotion: DebateMotionItem =
    filteredMotions.find((m) => m.id === selectedMotionId) ??
    filteredMotions[0] ??
    DEBATE_MOTIONS[0];
  const [evidenceTab, setEvidenceTab] = useState<'pro' | 'con'>('pro');

  // Interactive Sparring + Mandatory Steelman Flip State
  const [side, setSide] = useState<SideRole>('pro');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [steelmanText, setSteelmanText] = useState('');
  const [steelmanPassed, setSteelmanPassed] = useState(false);
  const [steelmanFeedback, setSteelmanFeedback] = useState<string | null>(null);
  const [steelmanScore, setSteelmanScore] = useState<number | null>(null);
  const [rebuttalText, setRebuttalText] = useState('');
  const [lastSubmittedRebuttal, setLastSubmittedRebuttal] = useState('');
  const [transcript, setTranscript] = useState<DebateTurnMessage[]>([]);

  // Fallacy Yellow-Card Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [fallacyQuery, setFallacyQuery] = useState('');
  const [onlyLikelyFallacies, setOnlyLikelyFallacies] = useState(false);
  const [thrownYellowCards, setThrownYellowCards] = useState<string[]>([]);

  // Dual MIT Scoring Rubrics
  const [selectedRubricId, setSelectedRubricId] = useState<string>(DEBATE_RUBRICS[0].id);
  const activeRubric: DebateScoringRubric =
    DEBATE_RUBRICS.find((r) => r.id === selectedRubricId) ?? DEBATE_RUBRICS[0];
  const [rubricScores, setRubricScores] = useState<Record<string, Record<string, number>>>(() => {
    const init: Record<string, Record<string, number>> = {};
    for (const r of DEBATE_RUBRICS) {
      init[r.id] = {};
      for (const dim of r.dimensions) {
        init[r.id][dim.id] = 3;
      }
    }
    return init;
  });
  const [triggeredVetoes, setTriggeredVetoes] = useState<string[]>([]);
  const [vetoReceipt, setVetoReceipt] = useState<ArkheOsVetoPayload | null>(null);

  // Countdown tick effect
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Format switch updates stage timer & suggests matching rubric
  const handleSelectFormat = (fmt: DebateFormatSpec) => {
    setSelectedFormatId(fmt.format_id);
    setSelectedStageIdx(0);
    const secs = (fmt.stages[0]?.minutes ?? 4) * 60;
    setConfiguredSeconds(secs);
    setRemainingSeconds(secs);
    setTimerRunning(false);
    if (fmt.format_id === 'red_team_ic') {
      const icRubric = DEBATE_RUBRICS.find((r) => r.id.includes('redteam'));
      if (icRubric) setSelectedRubricId(icRubric.id);
      setSide('red_team');
    } else {
      const logicRubric = DEBATE_RUBRICS.find((r) => r.id.includes('logic'));
      if (logicRubric) setSelectedRubricId(logicRubric.id);
    }
  };

  const handleSelectStage = (idx: number) => {
    const st = activeFormat.stages[idx];
    if (!st) return;
    setSelectedStageIdx(idx);
    const secs = st.minutes * 60;
    setConfiguredSeconds(secs);
    setRemainingSeconds(secs);
    setTimerRunning(false);
  };

  const handlePresetSeconds = (secs: number) => {
    const clamped = Math.max(15, Math.min(3600, secs));
    setConfiguredSeconds(clamped);
    setRemainingSeconds(clamped);
    setTimerRunning(false);
  };

  // Reset sparring when motion changes
  const handleSelectMotion = (motion: DebateMotionItem) => {
    setSelectedMotionId(motion.id);
    setSessionId(null);
    setSteelmanText('');
    setSteelmanPassed(false);
    setSteelmanFeedback(null);
    setSteelmanScore(null);
    setRebuttalText('');
    setTranscript([]);
    setVetoReceipt(null);
  };

  // Ensure remote classroom session helper
  const ensureDebateSession = async (): Promise<string | null> => {
    if (sessionId) return sessionId;
    const gen = await fetchJsonWithTimeout<{ session_id?: string; session?: { session_id?: string } }>(
      `${TUTOR_API_URL}/api/tutor/classroom/generate`,
      {
        method: 'POST',
        headers: buildTutorHeaders(lang),
        body: JSON.stringify({
          source_type: 'debate',
          source_id: activeMotion.id,
          topic: isZh ? activeMotion.title_zh : activeMotion.title_en,
          locale: isZh ? 'zh-CN' : 'en-US',
          voice_enabled: false,
        }),
      },
    );
    const sid = gen.session_id ?? gen.session?.session_id ?? null;
    if (sid) setSessionId(sid);
    return sid;
  };

  // Step 1: Submit 30-Second Steelman Flip
  const handleVerifySteelman = async () => {
    if (!steelmanText.trim()) return;
    setBusy(true);
    try {
      const sid = await ensureDebateSession();
      if (!sid) throw new Error('No session');
      const res = await fetchJsonWithTimeout<{
        steelman_evaluation?: {
          steelman_passed?: boolean;
          score?: number;
          feedback_zh?: string;
          feedback_en?: string;
          feedback?: string;
        };
        agent_replies?: Array<{ text?: string }>;
      }>(`${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(sid)}/interject`, {
        method: 'POST',
        headers: buildTutorHeaders(lang),
        body: JSON.stringify({
          scene_index: 4,
          action: 'steelman_flip',
          message: steelmanText.trim(),
        }),
      });

      const evalObj = res.steelman_evaluation;
      const passed = Boolean(evalObj?.steelman_passed);
      const score = evalObj?.score ?? (passed ? 85 : 40);
      const fb = isZh
        ? evalObj?.feedback_zh || evalObj?.feedback || ''
        : evalObj?.feedback_en || evalObj?.feedback || '';
      setBackendMode('live');
      setSteelmanPassed(passed);
      setSteelmanScore(score);
      setSteelmanFeedback(fb);
      setTranscript((prev) => [
        ...prev,
        {
          id: `sm-${Date.now()}`,
          role: 'steelman',
          titleZh: passed ? '钢人化反转已验证' : '钢人化复述待补正',
          titleEn: passed ? 'Steelman Flip Verified' : 'Steelman Revision Needed',
          text: steelmanText.trim(),
          scoreBadge: `${score}/100`,
        },
        ...(res.agent_replies?.[0]?.text
          ? [
              {
                id: `sm-rep-${Date.now()}`,
                role: 'challenger' as const,
                titleZh: '锐思 (Devon) · 魔鬼代言人',
                titleEn: 'Devon Skeptic · Devil Advocate',
                text: res.agent_replies[0].text,
              },
            ]
          : []),
      ]);
    } catch {
      const localRes = evaluateLocalSteelman(steelmanText);
      setBackendMode('offline');
      setSteelmanPassed(localRes.passed);
      setSteelmanScore(localRes.score);
      setSteelmanFeedback(isZh ? localRes.feedbackZh : localRes.feedbackEn);
      setTranscript((prev) => [
        ...prev,
        {
          id: `sm-local-${Date.now()}`,
          role: 'steelman',
          titleZh: localRes.passed ? '钢人化反转已通过（本地引擎）' : '钢人化未通过（本地核验）',
          titleEn: localRes.passed ? 'Steelman Verified (Local)' : 'Steelman Blocked (Local)',
          text: steelmanText.trim(),
          scoreBadge: `${localRes.score}/100`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  // Step 2: Submit Rebuttal to AI Devil's-Advocate Challenger
  const handleSubmitRebuttal = async () => {
    if (!steelmanPassed || !rebuttalText.trim()) return;
    setBusy(true);
    const claim = rebuttalText.trim();
    setLastSubmittedRebuttal(claim);

    const localFallacies = detectLocalFallacies(claim);
    const learnerTurn: DebateTurnMessage = {
      id: `reb-${Date.now()}`,
      role: 'learner',
      titleZh:
        side === 'pro'
          ? '我方立论 / 反驳（正方）'
          : side === 'con'
            ? '我方立论 / 反驳（反方）'
            : '我方攻击 / 质询（红军）',
      titleEn:
        side === 'pro'
          ? 'My Rebuttal (Pro)'
          : side === 'con'
            ? 'My Rebuttal (Con)'
            : 'My Attack (Red-Team)',
      text: claim,
      fallacyWarnings: localFallacies.length > 0 ? localFallacies : undefined,
    };

    try {
      const sid = await ensureDebateSession();
      if (!sid) throw new Error('Offline');
      const res = await fetchJsonWithTimeout<{
        fallacies_detected?: Array<{ card_id?: string }>;
        agent_replies?: Array<{ text?: string }>;
      }>(`${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(sid)}/interject`, {
        method: 'POST',
        headers: buildTutorHeaders(lang),
        body: JSON.stringify({
          scene_index: 4,
          action: 'challenge',
          target_agent: 'peer_skeptic',
          message: `[Side:${side}] ${claim}`,
        }),
      });
      const remoteCards = (res.fallacies_detected ?? [])
        .map((f) => LOGICAL_FALLACY_CARDS.find((c) => c.card_id === f.card_id))
        .filter((c): c is FallacyYellowCard => Boolean(c));
      const mergedFallacies = remoteCards.length > 0 ? remoteCards : localFallacies;
      const replyText =
        res.agent_replies?.[0]?.text ??
        buildOfflineChallengerReply(activeMotion, side, claim, mergedFallacies, lang);
      setBackendMode('live');
      setTranscript((prev) => [
        ...prev,
        {
          ...learnerTurn,
          fallacyWarnings: mergedFallacies.length > 0 ? mergedFallacies : undefined,
        },
        {
          id: `ch-live-${Date.now()}`,
          role: 'challenger',
          titleZh: 'AI 魔鬼代言人回应',
          titleEn: 'AI Devil Advocate Response',
          text: replyText,
          fallacyWarnings: mergedFallacies.length > 0 ? mergedFallacies : undefined,
        },
      ]);
    } catch {
      setBackendMode('offline');
      const replyText = buildOfflineChallengerReply(
        activeMotion,
        side,
        claim,
        localFallacies,
        lang,
      );
      setTranscript((prev) => [
        ...prev,
        learnerTurn,
        {
          id: `ch-off-${Date.now()}`,
          role: 'challenger',
          titleZh: 'AI 魔鬼代言人回应（本地）',
          titleEn: 'AI Devil Advocate (Local)',
          text: replyText,
          fallacyWarnings: localFallacies.length > 0 ? localFallacies : undefined,
        },
      ]);
    } finally {
      setRebuttalText('');
      setBusy(false);
    }
  };

  // Throw Yellow Card from Drawer directly into live debate
  const handleThrowYellowCard = (card: FallacyYellowCard) => {
    setThrownYellowCards((prev) => (prev.includes(card.card_id) ? prev : [...prev, card.card_id]));
    setTranscript((prev) => [
      ...prev,
      {
        id: `yc-${card.card_id}-${Date.now()}`,
        role: 'yellow_card',
        titleZh: `出示黄牌 · ${card.card_id} ${card.name_zh}`,
        titleEn: `Yellow Card Thrown · ${card.card_id} ${card.name_en}`,
        text: isZh ? card.yellow_card_rebuttal_zh : card.yellow_card_rebuttal_en,
        fallacyWarnings: [card],
      },
      {
        id: `yc-ack-${Date.now()}`,
        role: 'challenger',
        titleZh: '辩手 20 秒补正响应',
        titleEn: 'Speaker 20s Repair Response',
        text: isZh
          ? `收到 ${card.card_id} 黄牌提示。我将放弃该概括性修辞，改以可核验样本与边界前提重新限定论点。`
          : `Yellow Card ${card.card_id} acknowledged. Dropping that claim and narrowing to verifiable data with explicit scope bounds.`,
      },
    ]);
    setDrawerOpen(false);
  };

  // Filtered fallacy deck
  const filteredFallacies = useMemo(() => {
    const q = fallacyQuery.trim().toLowerCase();
    return LOGICAL_FALLACY_CARDS.filter((c) => {
      if (onlyLikelyFallacies && !activeMotion.likely_fallacies.includes(c.card_id)) {
        return false;
      }
      if (!q) return true;
      return (
        c.card_id.toLowerCase().includes(q) ||
        c.name_zh.toLowerCase().includes(q) ||
        c.name_en.toLowerCase().includes(q) ||
        c.definition_zh.toLowerCase().includes(q) ||
        c.definition_en.toLowerCase().includes(q) ||
        c.ai_biz_example_zh.toLowerCase().includes(q) ||
        c.ai_biz_example_en.toLowerCase().includes(q)
      );
    });
  }, [fallacyQuery, onlyLikelyFallacies, activeMotion]);

  // Rubric computation
  const activeScores = rubricScores[activeRubric.id] ?? {};
  const totalScore = activeRubric.dimensions.reduce(
    (sum, dim) => sum + (activeScores[dim.id] ?? 3),
    0,
  );
  const isIcRubric = Boolean(activeRubric.hard_veto_triggers?.length);
  const hasHardVeto = isIcRubric && triggeredVetoes.length > 0;
  const verdict: IcVerdict =
    hasHardVeto || totalScore < activeRubric.pass_total_score
      ? 'Stop-Loss Kill'
      : totalScore >= 16
        ? 'Approve'
        : 'Conditional Milestone';

  const handleSendToArkheOs = () => {
    const payload: ArkheOsVetoPayload = {
      motionId: activeMotion.id,
      motionTitle: isZh ? activeMotion.title_zh : activeMotion.title_en,
      formatId: activeFormat.format_id,
      side,
      steelmanText: steelmanText.trim(),
      rebuttalText: lastSubmittedRebuttal || rebuttalText.trim(),
      rubricId: activeRubric.id,
      scores: { ...activeScores },
      totalScore,
      maxScore: activeRubric.max_total_score,
      verdict,
      triggeredVetoes: [...triggeredVetoes],
      thrownYellowCards: [...thrownYellowCards],
    };
    onSendToArkheOsVeto?.(payload);
    setVetoReceipt(payload);
  };

  const timerPct =
    configuredSeconds > 0 ? Math.max(0, Math.min(100, (remainingSeconds / configuredSeconds) * 100)) : 0;
  const timerPhase: 'ready' | 'running' | 'caution' | 'ended' =
    remainingSeconds === 0
      ? 'ended'
      : timerRunning && remainingSeconds <= 30
        ? 'caution'
        : timerRunning
          ? 'running'
          : 'ready';

  return (
    <section className="ark-deb-root" data-testid="debate-arena-page">
      <style>{DEBATE_STYLES}</style>

      {/* Top Editorial Header */}
      <header className="ark-deb-header">
        <div>
          <div className="ark-deb-eyebrow">
            <span>{isZh ? '支柱 6 · 结构化辩论竞技场与红蓝军 IC' : 'Pillar 6 · Debate Arena & Red-Team IC'}</span>
            <span className={`ark-deb-conn is-${backendMode}`}>
              <span className="ark-deb-dot" />
              {backendMode === 'live'
                ? isZh
                  ? 'Tutor 实时交锋'
                  : 'Tutor Backend Live'
                : backendMode === 'offline'
                  ? isZh
                    ? '离线逻辑核验引擎'
                    : 'Local Logic Engine'
                  : isZh
                    ? '实时 / 离线自适应'
                    : 'Live / Offline Ready'}
            </span>
          </div>
          <h2 className="ark-deb-title">
            {isZh
              ? '五大赛制 · 强制 30 秒钢人化反转 · Van Cleave 谬误黄牌 · MIT 双量表'
              : '5 Debate Formats · Mandatory 30s Steelman Flip · Fallacy Yellow Cards · Dual MIT Rubrics'}
          </h2>
        </div>

        <div className="ark-deb-header-btns">
          <button
            type="button"
            className="btn btn-outline ark-deb-yc-trigger"
            onClick={() => setDrawerOpen(true)}
          >
            <span className="ark-deb-yc-chip">YC</span>
            <span>
              {isZh
                ? `逻辑谬误黄牌库 (12 · 已出 ${thrownYellowCards.length})`
                : `Fallacy Yellow Cards (12 · Thrown ${thrownYellowCards.length})`}
            </span>
          </button>
          {onLaunchClassroom && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onLaunchClassroom('debate', activeMotion.id)}
            >
              {isZh ? '启动 6 场景辩论课堂' : 'Launch 6-Scene Classroom'}
            </button>
          )}
        </div>
      </header>

      {/* Format Selector (5 Formats) + Configurable Countdown Timer */}
      <div className="ark-deb-top-grid">
        <div className="ark-deb-card">
          <div className="ark-deb-sec-head">
            <h3>{isZh ? '1. 五大结构化赛制选择' : '1. Debate Format Selector (5 Formats)'}</h3>
            <span className="ark-deb-muted num">
              {activeFormat.total_minutes} {isZh ? '分钟总赛程' : 'min total'}
            </span>
          </div>
          <div className="ark-deb-format-grid">
            {DEBATE_FORMATS.map((fmt) => (
              <button
                key={fmt.format_id}
                type="button"
                className={`ark-deb-format-btn ${fmt.format_id === activeFormat.format_id ? 'is-active' : ''}`}
                onClick={() => handleSelectFormat(fmt)}
              >
                <strong>{isZh ? fmt.name_zh : fmt.name_en}</strong>
                <span className="num">
                  {fmt.total_minutes} {isZh ? '分钟' : 'min'} · {fmt.stages.length}{' '}
                  {isZh ? '回合' : 'stages'}
                </span>
              </button>
            ))}
          </div>
          <div className="ark-deb-format-detail">
            <p>
              <strong>{isZh ? '队伍配置：' : 'Structure: '}</strong>
              {isZh ? activeFormat.team_structure_zh : activeFormat.team_structure_en}
            </p>
            <p>
              <strong>{isZh ? '核心训练：' : 'Core Skill: '}</strong>
              {isZh ? activeFormat.core_skill_zh : activeFormat.core_skill_en}
            </p>
            <div className="ark-deb-house-rule">
              <span>{isZh ? DEBATE_FORMATS_CATALOG.universal_house_rules.steelman_flip_zh : DEBATE_FORMATS_CATALOG.universal_house_rules.steelman_flip_en}</span>
            </div>
          </div>

          <div className="ark-deb-stage-strip">
            {activeFormat.stages.map((st, idx) => (
              <button
                key={`${activeFormat.format_id}-st-${st.stage}`}
                type="button"
                className={`ark-deb-stage-pill ${idx === selectedStageIdx ? 'is-active' : ''}`}
                onClick={() => handleSelectStage(idx)}
              >
                <span className="num">
                  S{st.stage} · {st.minutes}m
                </span>
                <strong>{st.role}</strong>
                <span>{isZh ? st.desc_zh : st.desc_en}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Audible-Free Live Configurable Countdown Timer */}
        <div className={`ark-deb-card ark-deb-timer-card is-${timerPhase}`}>
          <div className="ark-deb-sec-head">
            <h3>{isZh ? '无声视觉计时器' : 'Speech Countdown Timer'}</h3>
            <span className={`ark-deb-phase-pill is-${timerPhase}`}>
              {timerPhase === 'ready'
                ? isZh
                  ? '待开始'
                  : 'Ready'
                : timerPhase === 'running'
                  ? isZh
                    ? '发言计时中'
                    : 'In Progress'
                  : timerPhase === 'caution'
                    ? isZh
                      ? '最后 30 秒收束'
                      : 'Final 30s Wrap'
                    : isZh
                      ? '时间到'
                      : 'Time Up'}
            </span>
          </div>

          <div className="ark-deb-timer-stage-name">
            {activeFormat.stages[selectedStageIdx]?.role ?? 'Speech Round'}
          </div>

          <div className="ark-deb-clock num" data-testid="debate-timer-display">
            {formatClock(remainingSeconds)}
          </div>

          <div className="ark-deb-progress-track" aria-hidden="true">
            <div className="ark-deb-progress-fill" style={{ width: `${timerPct}%` }} />
          </div>

          <div className="ark-deb-timer-controls">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (remainingSeconds === 0) setRemainingSeconds(configuredSeconds);
                setTimerRunning((v) => !v);
              }}
            >
              {timerRunning
                ? isZh
                  ? '暂停'
                  : 'Pause'
                : isZh
                  ? '开始计时'
                  : 'Start'}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setTimerRunning(false);
                setRemainingSeconds(configuredSeconds);
              }}
            >
              {isZh ? '重置' : 'Reset'}
            </button>
          </div>

          <div className="ark-deb-presets">
            <button
              type="button"
              className="ark-deb-preset-btn"
              onClick={() => handlePresetSeconds(30)}
            >
              30s {isZh ? '钢人化' : 'Steelman'}
            </button>
            <button
              type="button"
              className="ark-deb-preset-btn"
              onClick={() => handlePresetSeconds(120)}
            >
              2m {isZh ? '质询' : 'Cross-Ex'}
            </button>
            <button
              type="button"
              className="ark-deb-preset-btn"
              onClick={() => handlePresetSeconds(240)}
            >
              4m {isZh ? '立论' : 'Speech'}
            </button>
            <button
              type="button"
              className="ark-deb-preset-btn"
              onClick={() => handlePresetSeconds(configuredSeconds + 30)}
            >
              +30s
            </button>
            <button
              type="button"
              className="ark-deb-preset-btn"
              onClick={() => handlePresetSeconds(configuredSeconds - 30)}
            >
              -30s
            </button>
          </div>
          <p className="ark-deb-silent-note">
            {isZh
              ? '纯视觉色带提示，零音频/零朗读干扰，适配线下教室与远程连线。'
              : 'Visual phase indicator only (audible-free) for focused classroom and remote rounds.'}
          </p>
        </div>
      </div>

      {/* Motion Browser + Evidence + Interactive Sparring */}
      <div className="ark-deb-main-grid">
        {/* Left: 12 Graded Bilingual Motions */}
        <aside className="ark-deb-card ark-deb-motion-rail">
          <div className="ark-deb-sec-head">
            <h3>{isZh ? '2. 分级双语辩题库' : '2. Graded Motions'}</h3>
            <span className="num">{filteredMotions.length}/12</span>
          </div>
          <div className="ark-deb-track-row">
            {TRACK_FILTERS.map((tf) => (
              <button
                key={tf.id}
                type="button"
                className={`ark-deb-chip ${trackFilter === tf.id ? 'is-active' : ''}`}
                onClick={() => setTrackFilter(tf.id)}
              >
                {isZh ? tf.zh : tf.en}
              </button>
            ))}
          </div>
          <div className="ark-deb-motion-list">
            {filteredMotions.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                className={`ark-deb-motion-item ${m.id === activeMotion.id ? 'is-active' : ''}`}
                onClick={() => handleSelectMotion(m)}
              >
                <div className="ark-deb-motion-top">
                  <span className="num">M{String(idx + 1).padStart(2, '0')}</span>
                  <span>{m.age_tracks.join(' / ')}</span>
                </div>
                <div className="ark-deb-motion-title">
                  {isZh ? m.title_zh : m.title_en}
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Right: Active Motion Dossier + Steelman Flip + Live Sparring */}
        <div className="ark-deb-stage-col">
          {/* Active Motion + Pro/Con Evidence + Traps */}
          <div className="ark-deb-card">
            <div className="ark-deb-motion-head">
              <div>
                <span className="ark-deb-pill-ai">
                  {isZh ? '当前辩题' : 'Active Motion'} · {activeMotion.id}
                </span>
                <h3 className="ark-deb-motion-statement">
                  {isZh ? activeMotion.motion_zh : activeMotion.motion_en}
                </h3>
                <p className="ark-deb-muted">
                  {isZh ? activeMotion.context_zh : activeMotion.context_en}
                </p>
              </div>
            </div>

            {/* Pro / Con Starter Evidence Tabs */}
            <div className="ark-deb-ev-wrap">
              <div className="ark-deb-ev-tabs">
                <button
                  type="button"
                  className={`ark-deb-ev-tab ${evidenceTab === 'pro' ? 'is-active' : ''}`}
                  onClick={() => setEvidenceTab('pro')}
                >
                  {isZh ? '正方起始论据 (Pro)' : 'Pro Starter Evidence'}
                </button>
                <button
                  type="button"
                  className={`ark-deb-ev-tab ${evidenceTab === 'con' ? 'is-active' : ''}`}
                  onClick={() => setEvidenceTab('con')}
                >
                  {isZh ? '反方起始论据 (Con)' : 'Con Starter Evidence'}
                </button>
              </div>
              <ul className="ark-deb-ev-list">
                {(evidenceTab === 'pro'
                  ? activeMotion.pro_evidence_seeds
                  : activeMotion.con_evidence_seeds
                ).map((seed, i) => (
                  <li key={`ev-${evidenceTab}-${i}`}>{isZh ? seed.zh : seed.en}</li>
                ))}
              </ul>
            </div>

            {/* Cross-Exam Traps + Likely Fallacies */}
            <div className="ark-deb-traps">
              <div className="ark-deb-sec-head">
                <h4>{isZh ? '交叉质询陷阱警报' : 'Cross-Exam Trap Alerts'}</h4>
                <div className="ark-deb-likely-row">
                  <span className="ark-deb-muted">
                    {isZh ? '高发谬误：' : 'Likely Fallacies:'}
                  </span>
                  {activeMotion.likely_fallacies.map((cid) => (
                    <button
                      key={cid}
                      type="button"
                      className="ark-deb-yc-mini"
                      onClick={() => {
                        setOnlyLikelyFallacies(true);
                        setFallacyQuery(cid);
                        setDrawerOpen(true);
                      }}
                    >
                      {cid}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ark-deb-trap-grid">
                {activeMotion.cross_exam_traps.map((trap, i) => (
                  <div key={`trap-${i}`} className="ark-deb-trap-card">
                    <div className="ark-deb-trap-q">
                      {isZh ? trap.question_zh : trap.question_en}
                    </div>
                    <div className="ark-deb-trap-warn">
                      <strong>{isZh ? '弱回答陷阱：' : 'Weak-Answer Trap: '}</strong>
                      {isZh ? trap.weak_answer_trap_zh : trap.weak_answer_trap_en}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Sparring & Mandatory 30-Second Steelman Flip */}
          <div className="ark-deb-card">
            <div className="ark-deb-sec-head">
              <h3>
                {isZh
                  ? '3. 实战交锋与强制 30 秒钢人化反转'
                  : '3. Interactive Sparring & Mandatory 30s Steelman Flip'}
              </h3>
              <div className="ark-deb-side-row">
                {(
                  [
                    { id: 'pro', zh: '正方 (Pro)', en: 'Pro' },
                    { id: 'con', zh: '反方 (Con)', en: 'Con' },
                    { id: 'red_team', zh: '红军质疑方', en: 'Red-Team Skeptic' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`ark-deb-chip ${side === s.id ? 'is-active' : ''}`}
                    onClick={() => setSide(s.id)}
                  >
                    {isZh ? s.zh : s.en}
                  </button>
                ))}
              </div>
            </div>

            {/* Mandatory Steelman Box */}
            <div className={`ark-deb-steelman-box ${steelmanPassed ? 'is-passed' : ''}`}>
              <div className="ark-deb-sec-head">
                <strong>
                  {isZh
                    ? '步骤 A · 30 秒钢人化反转（通过后解锁反驳）'
                    : 'Step A · 30-Second Steelman Flip (Required Before Rebuttal)'}
                </strong>
                {steelmanScore !== null && (
                  <span className={`ark-deb-sm-badge ${steelmanPassed ? 'is-pass' : 'is-fail'}`}>
                    {steelmanPassed
                      ? isZh
                        ? `通过 · ${steelmanScore}/100`
                        : `Verified · ${steelmanScore}/100`
                      : isZh
                        ? `未通过 · ${steelmanScore}/100`
                        : `Needs Revision · ${steelmanScore}/100`}
                  </span>
                )}
              </div>
              <p className="ark-deb-muted">
                {isZh ? activeMotion.steelman_flip_prompt_zh : activeMotion.steelman_flip_prompt_en}
              </p>
              <textarea
                rows={3}
                className="ark-deb-textarea"
                value={steelmanText}
                placeholder={
                  isZh
                    ? '先完整、公允地复述对手最强的一条因果机制，不可贴标签或稻草人化...'
                    : 'Fairly restate your opponent strongest causal mechanism without caricature...'
                }
                onChange={(e) => setSteelmanText(e.target.value)}
              />
              <div className="ark-deb-actions-between">
                <button
                  type="button"
                  className="btn btn-outline ark-deb-sm-btn"
                  onClick={() => {
                    handlePresetSeconds(30);
                    setTimerRunning(true);
                  }}
                >
                  {isZh ? '启动 30 秒钢人化倒计时' : 'Start 30s Steelman Timer'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary ark-deb-sm-btn"
                  disabled={busy || !steelmanText.trim()}
                  onClick={() => void handleVerifySteelman()}
                >
                  {busy
                    ? isZh
                      ? '核验中...'
                      : 'Checking...'
                    : isZh
                      ? '提交钢人化复述'
                      : 'Submit Steelman Flip'}
                </button>
              </div>
              {steelmanFeedback && (
                <div className={`ark-deb-sm-fb ${steelmanPassed ? 'is-pass' : 'is-fail'}`}>
                  {steelmanFeedback}
                </div>
              )}
            </div>

            {/* Step B: Rebuttal Composer (Unlocked by Steelman) */}
            <div className={`ark-deb-rebuttal-box ${!steelmanPassed ? 'is-locked' : ''}`}>
              <div className="ark-deb-sec-head">
                <strong>
                  {isZh
                    ? '步骤 B · 提交正式反驳（对战 AI 魔鬼代言人）'
                    : 'Step B · Submit Rebuttal (vs AI Devil Advocate)'}
                </strong>
                {!steelmanPassed && (
                  <span className="ark-deb-lock-tag">
                    {isZh ? '请先完成钢人化反转' : 'Complete Steelman First'}
                  </span>
                )}
              </div>
              <textarea
                rows={3}
                className="ark-deb-textarea"
                disabled={!steelmanPassed}
                value={rebuttalText}
                placeholder={
                  steelmanPassed
                    ? isZh
                      ? '用一手数据、边界条件与权重比较展开反驳（系统将实时检测 12 类逻辑谬误）...'
                      : 'Deliver your evidence-backed rebuttal (live check for all 12 Van Cleave fallacies)...'
                    : isZh
                      ? '完成上方 30 秒钢人化核验后解锁输入...'
                      : 'Pass the 30-second Steelman check above to unlock...'
                }
                onChange={(e) => setRebuttalText(e.target.value)}
              />
              <div className="ark-deb-actions-between">
                <button
                  type="button"
                  className="btn btn-outline ark-deb-sm-btn"
                  onClick={() => setDrawerOpen(true)}
                >
                  {isZh ? '现场出示谬误黄牌' : 'Throw Yellow Card'}
                </button>
                <button
                  type="button"
                  className="btn btn-ink ark-deb-sm-btn"
                  disabled={busy || !steelmanPassed || !rebuttalText.trim()}
                  onClick={() => void handleSubmitRebuttal()}
                >
                  {busy
                    ? isZh
                      ? '对手质询生成中...'
                      : 'Challenger Replying...'
                    : isZh
                      ? '发送反驳并接受魔鬼代言人追问'
                      : 'Send Rebuttal to Challenger'}
                </button>
              </div>
            </div>

            {/* Live Sparring Transcript */}
            {transcript.length > 0 && (
              <div className="ark-deb-transcript">
                {transcript.map((msg) => (
                  <div key={msg.id} className={`ark-deb-turn is-${msg.role}`}>
                    <div className="ark-deb-turn-head">
                      <strong>{isZh ? msg.titleZh : msg.titleEn}</strong>
                      {msg.scoreBadge && <span className="ark-deb-score-chip num">{msg.scoreBadge}</span>}
                    </div>
                    <p>{msg.text}</p>
                    {msg.fallacyWarnings && msg.fallacyWarnings.length > 0 && (
                      <div className="ark-deb-warn-strip">
                        {msg.fallacyWarnings.map((fw) => (
                          <span key={`${msg.id}-${fw.card_id}`} className="ark-deb-yc-alert">
                            {fw.card_id} · {isZh ? fw.name_zh : fw.name_en}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dual MIT Scoring Rubrics & ArkheOS 9-Seat Hard Veto Handoff */}
      <div className="ark-deb-card ark-deb-rubric-card">
        <div className="ark-deb-rubric-top">
          <div>
            <h3>{isZh ? '4. MIT 双模式互动评分量表与 IC 裁决' : '4. Interactive Dual MIT Scoring Rubrics'}</h3>
            <p className="ark-deb-muted">
              {isZh ? activeRubric.summary_zh : activeRubric.summary_en}
            </p>
          </div>
          <div className="ark-deb-rubric-switch">
            {DEBATE_RUBRICS.map((rub) => (
              <button
                key={rub.id}
                type="button"
                className={`ark-deb-chip ${rub.id === activeRubric.id ? 'is-active' : ''}`}
                onClick={() => setSelectedRubricId(rub.id)}
              >
                {rub.id.includes('redteam')
                  ? isZh
                    ? '红蓝军 IC 量表'
                    : 'Red-Team IC Rubric'
                  : isZh
                    ? '通用逻辑论证量表'
                    : 'Universal Logic Rubric'}
              </button>
            ))}
          </div>
        </div>

        <div className="ark-deb-rubric-grid">
          <div className="ark-deb-sliders">
            {activeRubric.dimensions.map((dim) => {
              const score = activeScores[dim.id] ?? 3;
              const anchor = dim.anchors.find((a) => a.score === score) ?? dim.anchors[2];
              return (
                <div key={dim.id} className="ark-deb-dim-row">
                  <div className="ark-deb-dim-head">
                    <strong>{isZh ? dim.name_zh : dim.name_en}</strong>
                    <span className="ark-deb-dim-score num">
                      {score} / {activeRubric.scale_max}
                    </span>
                  </div>
                  <div className="ark-deb-slider-line">
                    <input
                      type="range"
                      min={activeRubric.scale_min}
                      max={activeRubric.scale_max}
                      step={1}
                      value={score}
                      aria-label={isZh ? dim.name_zh : dim.name_en}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setRubricScores((prev) => ({
                          ...prev,
                          [activeRubric.id]: {
                            ...(prev[activeRubric.id] ?? {}),
                            [dim.id]: val,
                          },
                        }));
                      }}
                    />
                    <div className="ark-deb-score-pills">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`ark-deb-num-pill num ${score === n ? 'is-active' : ''}`}
                          onClick={() =>
                            setRubricScores((prev) => ({
                              ...prev,
                              [activeRubric.id]: {
                                ...(prev[activeRubric.id] ?? {}),
                                [dim.id]: n,
                              },
                            }))
                          }
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                  {anchor && (
                    <div className="ark-deb-anchor-text">{isZh ? anchor.zh : anchor.en}</div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="ark-deb-verdict-panel">
            <div className="ark-deb-score-big">
              <span className="ark-deb-muted">{isZh ? '综合得分' : 'Total Score'}</span>
              <div className="num">
                {totalScore} <span>/ {activeRubric.max_total_score}</span>
              </div>
              <span className="ark-deb-muted">
                {isZh
                  ? `过关门槛 ${activeRubric.pass_total_score} 分`
                  : `Pass threshold ${activeRubric.pass_total_score}/${activeRubric.max_total_score}`}
              </span>
            </div>

            {activeRubric.hard_veto_triggers && activeRubric.hard_veto_triggers.length > 0 && (
              <div className="ark-deb-veto-box">
                <strong>{isZh ? '红线硬否决触发器（任一勾选即止损）' : 'Hard-Veto Triggers'}</strong>
                {activeRubric.hard_veto_triggers.map((vt) => {
                  const checked = triggeredVetoes.includes(vt.id);
                  return (
                    <label key={vt.id} className="ark-deb-veto-check">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setTriggeredVetoes((prev) =>
                            e.target.checked
                              ? [...prev, vt.id]
                              : prev.filter((item) => item !== vt.id),
                          )
                        }
                      />
                      <span>{isZh ? vt.title_zh : vt.title_en}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div
              className={`ark-deb-verdict-badge is-${
                verdict === 'Approve'
                  ? 'approve'
                  : verdict === 'Conditional Milestone'
                    ? 'cond'
                    : 'kill'
              }`}
              data-testid="debate-ic-verdict"
            >
              <span>{isZh ? 'IC 综合裁决' : 'IC Verdict'}</span>
              <strong>
                {verdict === 'Approve'
                  ? isZh
                    ? 'Approve · 放行通过'
                    : 'Approve'
                  : verdict === 'Conditional Milestone'
                    ? isZh
                      ? 'Conditional Milestone · 带条件里程碑'
                      : 'Conditional Milestone'
                    : isZh
                      ? 'Stop-Loss Kill · 触发止损终止'
                      : 'Stop-Loss Kill'}
              </strong>
            </div>

            <button
              type="button"
              className="btn btn-primary ark-deb-arkheos-btn"
              onClick={handleSendToArkheOs}
            >
              {isZh
                ? '提交创业答辩至 ArkheOS 9 席硬否决审查'
                : 'Send Venture Defense to ArkheOS 9-Seat Hard Veto'}
            </button>

            {vetoReceipt && (
              <div className="ark-deb-receipt">
                <strong>
                  {isZh ? '已打包 ArkheOS 盲审交接回执' : 'ArkheOS Handoff Receipt Ready'}
                </strong>
                <span>
                  {vetoReceipt.motionId} · {vetoReceipt.verdict} ({vetoReceipt.totalScore}/
                  {vetoReceipt.maxScore}) · YC:{vetoReceipt.thrownYellowCards.length}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Van Cleave (CC-BY-4.0) Fallacy Yellow-Card Drawer */}
      {drawerOpen && (
        <div
          className="ark-deb-drawer-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={isZh ? '逻辑谬误黄牌抽屉' : 'Logical Fallacy Yellow-Card Drawer'}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="ark-deb-drawer">
            <div className="ark-deb-drawer-head">
              <div>
                <div className="ark-deb-eyebrow">
                  <span>CC-BY-4.0 · Matthew J. Van Cleave</span>
                </div>
                <h3>{isZh ? LOGICAL_FALLACY_DECK.title_zh : LOGICAL_FALLACY_DECK.title_en}</h3>
              </div>
              <button
                type="button"
                className="btn btn-outline ark-deb-sm-btn"
                onClick={() => setDrawerOpen(false)}
              >
                {isZh ? '关闭' : 'Close'}
              </button>
            </div>

            <div className="ark-deb-drawer-filter">
              <input
                type="text"
                className="ark-deb-input"
                value={fallacyQuery}
                placeholder={
                  isZh
                    ? '搜索谬误编号、名称或商业反例（如 YC-01 / 稻草人 / 沉没成本）...'
                    : 'Search YC-01..YC-12, fallacy name, or AI/business example...'
                }
                onChange={(e) => setFallacyQuery(e.target.value)}
              />
              <button
                type="button"
                className={`ark-deb-chip ${onlyLikelyFallacies ? 'is-active' : ''}`}
                onClick={() => setOnlyLikelyFallacies((v) => !v)}
              >
                {isZh ? '仅看本题高发' : 'Likely on Motion'}
              </button>
            </div>

            <div className="ark-deb-yc-list">
              {filteredFallacies.map((card) => {
                const isLikely = activeMotion.likely_fallacies.includes(card.card_id);
                return (
                  <div key={card.card_id} className="ark-deb-yc-card">
                    <div className="ark-deb-yc-top">
                      <span className="ark-deb-yc-badge num">{card.card_id}</span>
                      <strong>{isZh ? card.name_zh : card.name_en}</strong>
                      {isLikely && (
                        <span className="ark-deb-likely-pill">
                          {isZh ? '本题高发' : 'Likely'}
                        </span>
                      )}
                    </div>
                    <p className="ark-deb-yc-def">
                      {isZh ? card.definition_zh : card.definition_en}
                    </p>
                    <div className="ark-deb-yc-ex">
                      <strong>{isZh ? 'AI / 商业反例：' : 'AI / Biz Example: '}</strong>
                      {isZh ? card.ai_biz_example_zh : card.ai_biz_example_en}
                    </div>
                    <div className="ark-deb-yc-foot">
                      <span className="ark-deb-muted">
                        {isZh ? card.yellow_card_rebuttal_zh : card.yellow_card_rebuttal_en}
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary ark-deb-sm-btn"
                        onClick={() => handleThrowYellowCard(card)}
                      >
                        {isZh ? '一键出示黄牌' : 'Throw Yellow Card'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

const DEBATE_STYLES = `
.ark-deb-root {
  display: flex;
  flex-direction: column;
  gap: 18px;
  color: var(--ink, #18181b);
}
.ark-deb-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  padding: 20px 22px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: var(--r-card, 14px);
  box-shadow: var(--shadow);
}
.ark-deb-eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--signal-ink, #a63c0e);
  margin-bottom: 6px;
}
.ark-deb-conn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  text-transform: none;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-deb-conn.is-live {
  background: var(--evidence-wash, #edf7f2);
  color: var(--evidence-ink, #146343);
  border-color: var(--evidence-edge, #b7dfc9);
}
.ark-deb-conn.is-offline {
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
  border-color: var(--caution-edge, #efd097);
}
.ark-deb-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.ark-deb-title {
  font-size: 20px;
  font-weight: 800;
  line-height: 1.3;
}
.ark-deb-header-btns {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.ark-deb-yc-trigger {
  border-color: var(--caution-edge, #efd097);
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
  font-weight: 700;
  font-size: 13px;
}
.ark-deb-yc-chip {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--caution, #d98c16);
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
}
.ark-deb-top-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(280px, 1fr);
  gap: 16px;
  align-items: stretch;
}
.ark-deb-card {
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: var(--r-card, 14px);
  padding: 18px 20px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ark-deb-sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ark-deb-sec-head h3,
.ark-deb-sec-head h4 {
  font-size: 15px;
  font-weight: 800;
}
.ark-deb-muted {
  font-size: 13px;
  color: var(--ink-2, #52525b);
  line-height: 1.5;
}
.ark-deb-format-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.ark-deb-format-btn {
  text-align: left;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--ink-2, #52525b);
}
.ark-deb-format-btn strong {
  color: var(--ink, #18181b);
  font-size: 12px;
  line-height: 1.35;
}
.ark-deb-format-btn.is-active {
  background: var(--signal-20, #fff4ed);
  border-color: var(--signal, #c84b15);
  color: var(--signal-ink, #a63c0e);
}
.ark-deb-format-detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  line-height: 1.55;
}
.ark-deb-house-rule {
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--ai-core-wash, #eaf5f6);
  border-left: 3px solid var(--ai-core, #0f5c66);
  color: var(--ai-core-ink, #0b4951);
  font-size: 12px;
}
.ark-deb-stage-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
}
.ark-deb-stage-pill {
  text-align: left;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11px;
  color: var(--ink-2, #52525b);
}
.ark-deb-stage-pill strong {
  color: var(--ink, #18181b);
  font-size: 12px;
}
.ark-deb-stage-pill.is-active {
  border-color: var(--ink, #18181b);
  background: var(--paper-2, #f3efe8);
}
.ark-deb-timer-card {
  justify-content: space-between;
}
.ark-deb-timer-card.is-caution {
  border-color: var(--caution, #d98c16);
  background: #fffdf7;
}
.ark-deb-timer-card.is-ended {
  border-color: var(--signal, #c84b15);
  background: var(--signal-20, #fff4ed);
}
.ark-deb-phase-pill {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
}
.ark-deb-phase-pill.is-running {
  background: var(--evidence-wash, #edf7f2);
  color: var(--evidence-ink, #146343);
}
.ark-deb-phase-pill.is-caution {
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
}
.ark-deb-phase-pill.is-ended {
  background: var(--signal, #c84b15);
  color: #ffffff;
}
.ark-deb-timer-stage-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2, #52525b);
}
.ark-deb-clock {
  font-size: 46px;
  font-weight: 900;
  letter-spacing: -0.02em;
  line-height: 1.05;
  text-align: center;
  padding: 6px 0;
}
.ark-deb-progress-track {
  height: 8px;
  border-radius: 999px;
  background: var(--paper-3, #ebe5db);
  overflow: hidden;
}
.ark-deb-progress-fill {
  height: 100%;
  background: var(--ai-core, #0f5c66);
  transition: width 300ms linear;
}
.ark-deb-timer-card.is-caution .ark-deb-progress-fill {
  background: var(--caution, #d98c16);
}
.ark-deb-timer-card.is-ended .ark-deb-progress-fill {
  background: var(--signal, #c84b15);
}
.ark-deb-timer-controls {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.ark-deb-presets {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.ark-deb-preset-btn {
  padding: 5px 9px;
  border-radius: 7px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.ark-deb-silent-note {
  font-size: 11px;
  color: var(--ink-3, #71717a);
}
.ark-deb-main-grid {
  display: grid;
  grid-template-columns: 310px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.ark-deb-motion-rail {
  padding: 16px;
  position: sticky;
  top: 16px;
}
.ark-deb-track-row,
.ark-deb-side-row,
.ark-deb-rubric-switch {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.ark-deb-chip {
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  color: var(--ink-2, #52525b);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.ark-deb-chip.is-active {
  background: var(--ink, #18181b);
  color: #ffffff;
  border-color: var(--ink, #18181b);
}
.ark-deb-motion-list {
  display: flex;
  flex-direction: column;
  max-height: 600px;
  overflow-y: auto;
  border-top: 1px solid var(--rule, #e6e0d5);
}
.ark-deb-motion-item {
  text-align: left;
  padding: 10px 8px;
  border: none;
  border-bottom: 1px solid var(--rule, #e6e0d5);
  background: transparent;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ark-deb-motion-item.is-active {
  background: var(--signal-20, #fff4ed);
  box-shadow: inset 3px 0 0 var(--signal, #c84b15);
}
.ark-deb-motion-top {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--ink-3, #71717a);
}
.ark-deb-motion-title {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.4;
}
.ark-deb-stage-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.ark-deb-pill-ai {
  display: inline-block;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--ai-core-wash, #eaf5f6);
  color: var(--ai-core-ink, #0b4951);
  border: 1px solid var(--ai-core-edge, #a7d4d9);
  font-size: 11px;
  font-weight: 700;
  margin-bottom: 6px;
}
.ark-deb-motion-statement {
  font-size: 18px;
  font-weight: 800;
  line-height: 1.4;
  margin-bottom: 6px;
}
.ark-deb-ev-wrap {
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: 12px;
  overflow: hidden;
}
.ark-deb-ev-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: var(--paper-2, #f3efe8);
  border-bottom: 1px solid var(--rule, #e6e0d5);
}
.ark-deb-ev-tab {
  padding: 9px 12px;
  border: none;
  background: transparent;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2, #52525b);
  cursor: pointer;
}
.ark-deb-ev-tab.is-active {
  background: var(--surface, #ffffff);
  color: var(--ink, #18181b);
  box-shadow: inset 0 -2px 0 var(--signal, #c84b15);
}
.ark-deb-ev-list {
  padding: 12px 16px 12px 28px;
  list-style: disc;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 13px;
  line-height: 1.55;
}
.ark-deb-traps {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-deb-likely-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.ark-deb-yc-mini {
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid var(--caution-edge, #efd097);
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}
.ark-deb-trap-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.ark-deb-trap-card {
  padding: 12px;
  border-radius: 10px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ark-deb-trap-q {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.45;
}
.ark-deb-trap-warn {
  font-size: 12px;
  color: var(--caution-ink, #8c5308);
  background: var(--caution-wash, #fef6e7);
  padding: 6px 8px;
  border-radius: 7px;
}
.ark-deb-steelman-box,
.ark-deb-rebuttal-box {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ark-deb-steelman-box.is-passed {
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence-edge, #b7dfc9);
}
.ark-deb-rebuttal-box.is-locked {
  opacity: 0.72;
}
.ark-deb-sm-badge {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 800;
}
.ark-deb-sm-badge.is-pass {
  background: var(--surface, #ffffff);
  color: var(--evidence-ink, #146343);
  border: 1px solid var(--evidence, #1b7f56);
}
.ark-deb-sm-badge.is-fail {
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
  border: 1px solid var(--caution, #d98c16);
}
.ark-deb-lock-tag {
  font-size: 11px;
  font-weight: 700;
  color: var(--caution-ink, #8c5308);
  background: var(--caution-wash, #fef6e7);
  padding: 2px 8px;
  border-radius: 999px;
}
.ark-deb-textarea,
.ark-deb-input {
  width: 100%;
  border: 1px solid var(--rule-2, #cdc5b7);
  border-radius: 10px;
  background: var(--surface, #ffffff);
  padding: 10px 12px;
  font-size: 14px;
  line-height: 1.5;
}
.ark-deb-actions-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ark-deb-sm-btn {
  min-height: 34px;
  padding: 0 12px;
  font-size: 13px;
}
.ark-deb-sm-fb {
  padding: 8px 11px;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.5;
}
.ark-deb-sm-fb.is-pass {
  background: var(--surface, #ffffff);
  color: var(--evidence-ink, #146343);
}
.ark-deb-sm-fb.is-fail {
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
}
.ark-deb-transcript {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 360px;
  overflow-y: auto;
}
.ark-deb-turn {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--rule, #e6e0d5);
  border-left-width: 4px;
  font-size: 13px;
  line-height: 1.6;
}
.ark-deb-turn.is-steelman {
  background: var(--evidence-wash, #edf7f2);
  border-left-color: var(--evidence, #1b7f56);
}
.ark-deb-turn.is-learner {
  background: var(--paper-2, #f3efe8);
  border-left-color: var(--ink, #18181b);
}
.ark-deb-turn.is-challenger {
  background: var(--signal-20, #fff4ed);
  border-left-color: var(--signal, #c84b15);
}
.ark-deb-turn.is-yellow_card {
  background: var(--caution-wash, #fef6e7);
  border-left-color: var(--caution, #d98c16);
}
.ark-deb-turn-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
  font-size: 12px;
}
.ark-deb-score-chip {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface, #ffffff);
  font-size: 11px;
  font-weight: 700;
}
.ark-deb-warn-strip {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.ark-deb-yc-alert {
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--caution, #d98c16);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
}
.ark-deb-rubric-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.ark-deb-rubric-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(280px, 1fr);
  gap: 18px;
  align-items: start;
}
.ark-deb-sliders {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ark-deb-dim-row {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-deb-dim-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
}
.ark-deb-dim-score {
  font-weight: 800;
  color: var(--signal-ink, #a63c0e);
}
.ark-deb-slider-line {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.ark-deb-slider-line input[type='range'] {
  flex: 1;
  min-width: 140px;
  accent-color: var(--signal, #c84b15);
}
.ark-deb-score-pills {
  display: flex;
  gap: 4px;
}
.ark-deb-num-pill {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1px solid var(--rule-2, #cdc5b7);
  background: var(--surface, #ffffff);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.ark-deb-num-pill.is-active {
  background: var(--signal, #c84b15);
  border-color: var(--signal, #c84b15);
  color: #ffffff;
}
.ark-deb-anchor-text {
  font-size: 12px;
  color: var(--ink-2, #52525b);
  line-height: 1.5;
}
.ark-deb-verdict-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 12px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-deb-score-big {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 0;
  border-bottom: 1px solid var(--rule, #e6e0d5);
}
.ark-deb-score-big .num {
  font-size: 38px;
  font-weight: 900;
  line-height: 1;
}
.ark-deb-score-big .num span {
  font-size: 18px;
  font-weight: 600;
  color: var(--ink-3, #71717a);
}
.ark-deb-veto-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  font-size: 12px;
}
.ark-deb-veto-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  cursor: pointer;
  line-height: 1.45;
}
.ark-deb-veto-check input {
  margin-top: 2px;
  accent-color: var(--signal, #c84b15);
}
.ark-deb-verdict-badge {
  padding: 12px 14px;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
}
.ark-deb-verdict-badge strong {
  font-size: 16px;
}
.ark-deb-verdict-badge.is-approve {
  background: var(--evidence-wash, #edf7f2);
  border: 1px solid var(--evidence, #1b7f56);
  color: var(--evidence-ink, #146343);
}
.ark-deb-verdict-badge.is-cond {
  background: var(--caution-wash, #fef6e7);
  border: 1px solid var(--caution, #d98c16);
  color: var(--caution-ink, #8c5308);
}
.ark-deb-verdict-badge.is-kill {
  background: var(--signal-20, #fff4ed);
  border: 1px solid var(--signal, #c84b15);
  color: var(--signal-ink, #a63c0e);
}
.ark-deb-arkheos-btn {
  width: 100%;
  white-space: normal;
  padding: 10px 14px;
  line-height: 1.35;
  font-size: 13px;
}
.ark-deb-receipt {
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--ai-core-wash, #eaf5f6);
  border: 1px solid var(--ai-core-edge, #a7d4d9);
  color: var(--ai-core-ink, #0b4951);
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
}
.ark-deb-drawer-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(24, 24, 27, 0.36);
  display: flex;
  justify-content: flex-end;
}
.ark-deb-drawer {
  width: min(520px, 96vw);
  height: 100%;
  background: var(--paper, #faf8f5);
  border-left: 1px solid var(--rule, #e6e0d5);
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  overflow: hidden;
}
.ark-deb-drawer-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.ark-deb-drawer-head h3 {
  font-size: 16px;
  font-weight: 800;
}
.ark-deb-drawer-filter {
  display: flex;
  gap: 8px;
  align-items: center;
}
.ark-deb-yc-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 4px;
}
.ark-deb-yc-card {
  padding: 14px;
  border-radius: 12px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--caution-edge, #efd097);
  border-top: 4px solid var(--caution, #d98c16);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-deb-yc-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ark-deb-yc-badge {
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--caution, #d98c16);
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
}
.ark-deb-likely-pill {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--signal-20, #fff4ed);
  color: var(--signal-ink, #a63c0e);
  font-size: 11px;
  font-weight: 700;
}
.ark-deb-yc-def {
  font-size: 13px;
  line-height: 1.5;
}
.ark-deb-yc-ex {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--paper, #faf8f5);
  font-size: 12px;
  line-height: 1.5;
  color: var(--ink-2, #52525b);
}
.ark-deb-yc-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 4px;
  border-top: 1px dashed var(--rule, #e6e0d5);
}
@media (max-width: 1080px) {
  .ark-deb-top-grid,
  .ark-deb-main-grid,
  .ark-deb-rubric-grid {
    grid-template-columns: 1fr;
  }
  .ark-deb-motion-rail {
    position: static;
  }
  .ark-deb-motion-list {
    max-height: 260px;
  }
  .ark-deb-format-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 680px) {
  .ark-deb-format-grid,
  .ark-deb-trap-grid {
    grid-template-columns: 1fr;
  }
}
`;

export default DebateArenaPage;
