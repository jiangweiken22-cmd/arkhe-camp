import React, { useMemo, useState } from 'react';
import {
  ARKHE_CONUNDRUMS,
  HBS_CASE_DOSSIERS,
  PAPER_TEARDOWN_GUIDES,
  type ArkheConundrumItem,
  type HbsCaseDossier,
  type PaperTeardownGuide,
} from '@/data/curriculumCatalog';
import type { CourseTrackId } from '@/data/coursePaths';
import { pb, TUTOR_API_URL } from '@/services/pb';

export type SeminarModeTab = 'conundrums' | 'cases' | 'papers';
type TrackFilterId = 'all' | CourseTrackId;
type BackendMode = 'idle' | 'live' | 'offline';
type AgentRoleId = 'teacher_phd' | 'peer_empiricist' | 'peer_skeptic';

export interface SeminarStudioPageProps {
  lang: 'zh' | 'en';
  initialMode?: SeminarModeTab;
  onLaunchClassroom?: (sourceType: string, sourceId: string) => void;
}

interface PeerClashMessage {
  id: string;
  speaker: AgentRoleId | 'learner';
  speakerNameZh: string;
  speakerNameEn: string;
  badgeZh: string;
  badgeEn: string;
  text: string;
  stanceOptionId?: string;
}

interface BoardColumnsState {
  diagnosis: string[];
  options: string[];
  evidence: string[];
  risks: string[];
}

interface ConundrumProgress {
  beat: 1 | 2 | 3 | 4;
  initialOptionId: string;
  initialReason: string;
  finalOptionId: string;
  finalReason: string;
  submittedFinal: boolean;
  sessionId: string | null;
  messages: PeerClashMessage[];
  board: BoardColumnsState;
}

interface CaseWorkState {
  decisionMemo: string;
  milestone90d: string;
  submitted: boolean;
  feedbackText: string;
  board: BoardColumnsState;
  showGuide: boolean;
  showMentorNotes: boolean;
}

interface PaperWorkState {
  checkedPasses: {
    pass1: boolean;
    pass2: boolean;
    pass3: boolean;
  };
  passNotes: {
    pass1: string;
    pass2: string;
    pass3: string;
  };
  ablationAnswers: Record<string, string>;
  revealedChecks: Record<string, boolean>;
}

const TRACK_FILTERS: Array<{ id: TrackFilterId; zh: string; en: string }> = [
  { id: 'all', zh: '全部学段', en: 'All Tracks' },
  { id: 'track_a', zh: '9-11 启蒙轨', en: '9-11 Explorer' },
  { id: 'track_b', zh: '12-15 造物轨', en: '12-15 Builder' },
  { id: 'track_c', zh: '16-18 创始人轨', en: '16-18 Founder' },
  { id: 'adult', zh: '18+ 成人 OPC', en: '18+ Adult OPC' },
];

const TRACK_BADGE: Record<CourseTrackId, { zh: string; en: string }> = {
  track_a: { zh: '9-11', en: '9-11' },
  track_b: { zh: '12-15', en: '12-15' },
  track_c: { zh: '16-18', en: '16-18' },
  adult: { zh: '18+', en: '18+' },
};

const AGENT_META: Record<
  AgentRoleId,
  { nameZh: string; nameEn: string; roleZh: string; roleEn: string; accent: string; wash: string }
> = {
  teacher_phd: {
    nameZh: '林博士',
    nameEn: 'Dr. Lin',
    roleZh: '博士导师',
    roleEn: 'Lead Mentor',
    accent: '#0f5c66',
    wash: '#eaf5f6',
  },
  peer_empiricist: {
    nameZh: '晓明 (Maya)',
    nameEn: 'Maya Empiricist',
    roleZh: '实证同伴',
    roleEn: 'Empiricist Peer',
    accent: '#1b7f56',
    wash: '#edf7f2',
  },
  peer_skeptic: {
    nameZh: '锐思 (Devon)',
    nameEn: 'Devon Skeptic',
    roleZh: '魔鬼代言人',
    roleEn: 'Skeptic Challenger',
    accent: '#c84b15',
    wash: '#fff4ed',
  },
};

function makeEmptyBoard(): BoardColumnsState {
  return {
    diagnosis: [],
    options: [],
    evidence: [],
    risks: [],
  };
}

function makeDefaultConundrumProgress(item: ArkheConundrumItem, lang: 'zh' | 'en'): ConundrumProgress {
  return {
    beat: 1,
    initialOptionId: '',
    initialReason: '',
    finalOptionId: '',
    finalReason: '',
    submittedFinal: false,
    sessionId: null,
    messages: [],
    board: {
      diagnosis: [
        lang === 'zh' ? item.summary_zh : item.summary_en,
      ],
      options: [],
      evidence: [],
      risks: [],
    },
  };
}

function makeDefaultCaseState(): CaseWorkState {
  return {
    decisionMemo: '',
    milestone90d: '',
    submitted: false,
    feedbackText: '',
    board: makeEmptyBoard(),
    showGuide: false,
    showMentorNotes: false,
  };
}

function makeDefaultPaperState(): PaperWorkState {
  return {
    checkedPasses: { pass1: false, pass2: false, pass3: false },
    passNotes: { pass1: '', pass2: '', pass3: '' },
    ablationAnswers: {},
    revealedChecks: {},
  };
}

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

function buildOfflinePeerClash(
  item: ArkheConundrumItem,
  chosenOptionId: string,
  reason: string,
  lang: 'zh' | 'en',
): PeerClashMessage[] {
  const chosenOpt = item.options.find((o) => o.option_id === chosenOptionId) ?? item.options[0];
  const emp = item.ai_peer_debate_seeds.empiricist;
  const skep = item.ai_peer_debate_seeds.skeptic;
  const firstProbe = item.socratic_followups[0];

  const isZh = lang === 'zh';
  const empText = isZh
    ? `[立场 ${emp.stance_option_id}] ${emp.opening_zh} 追问：${emp.challenge_zh}`
    : `[Stance ${emp.stance_option_id}] ${emp.opening_en} Follow-up: ${emp.challenge_en}`;
  const skepText = isZh
    ? `[立场 ${skep.stance_option_id}] ${skep.opening_zh} 质疑：${skep.challenge_zh}`
    : `[Stance ${skep.stance_option_id}] ${skep.opening_en} Challenge: ${skep.challenge_en}`;
  const linText = isZh
    ? `你盲选了方案 ${chosenOpt.option_id}（核心理由：“${reason.trim()}”）。在反驳同伴前，请直面该方案的最大二阶代价：${chosenOpt.second_order_risk_zh} ${firstProbe ? `苏格拉底追问：${firstProbe.question_zh}` : ''}`
    : `You committed to Option ${chosenOpt.option_id} ("${reason.trim()}"). Before rebutting peers, confront its steepest second-order risk: ${chosenOpt.second_order_risk_en} ${firstProbe ? `Socratic probe: ${firstProbe.question_en}` : ''}`;

  return [
    {
      id: `msg-lin-${Date.now()}-1`,
      speaker: 'teacher_phd',
      speakerNameZh: AGENT_META.teacher_phd.nameZh,
      speakerNameEn: AGENT_META.teacher_phd.nameEn,
      badgeZh: AGENT_META.teacher_phd.roleZh,
      badgeEn: AGENT_META.teacher_phd.roleEn,
      text: linText,
      stanceOptionId: chosenOpt.option_id,
    },
    {
      id: `msg-maya-${Date.now()}-2`,
      speaker: 'peer_empiricist',
      speakerNameZh: AGENT_META.peer_empiricist.nameZh,
      speakerNameEn: AGENT_META.peer_empiricist.nameEn,
      badgeZh: AGENT_META.peer_empiricist.roleZh,
      badgeEn: AGENT_META.peer_empiricist.roleEn,
      text: empText,
      stanceOptionId: emp.stance_option_id,
    },
    {
      id: `msg-devon-${Date.now()}-3`,
      speaker: 'peer_skeptic',
      speakerNameZh: AGENT_META.peer_skeptic.nameZh,
      speakerNameEn: AGENT_META.peer_skeptic.nameEn,
      badgeZh: AGENT_META.peer_skeptic.roleZh,
      badgeEn: AGENT_META.peer_skeptic.roleEn,
      text: skepText,
      stanceOptionId: skep.stance_option_id,
    },
  ];
}

function buildOfflineFollowupReply(
  item: ArkheConundrumItem,
  targetAgent: AgentRoleId,
  userMessage: string,
  chosenOptionId: string,
  turnCount: number,
  lang: 'zh' | 'en',
): PeerClashMessage {
  const isZh = lang === 'zh';
  const probe = item.socratic_followups[turnCount % item.socratic_followups.length];
  const chosenOpt = item.options.find((o) => o.option_id === chosenOptionId) ?? item.options[0];
  const meta = AGENT_META[targetAgent];

  let text = '';
  if (targetAgent === 'teacher_phd') {
    text = isZh
      ? `收到你的补充。为了检验这条推理是否经得起复盘，请把核心假设落到白板上：${probe.question_zh}（考察前提：${probe.probes_assumption_zh}）`
      : `Noted. To pressure-test that reasoning on the board, answer this: ${probe.question_en} (Assumption probed: ${probe.probes_assumption_en})`;
  } else if (targetAgent === 'peer_empiricist') {
    text = isZh
      ? `你提到了“${userMessage.slice(0, 36)}”。如果用可量化指标衡量，你的方案在执行 30 天后哪一个具体数字会证明它比方案 ${item.ai_peer_debate_seeds.empiricist.stance_option_id} 更稳健？`
      : `You argued "${userMessage.slice(0, 48)}". Measured after 30 days in operation, which concrete metric proves your pick outperforms Option ${item.ai_peer_debate_seeds.empiricist.stance_option_id}?`;
  } else {
    text = isZh
      ? `我依然持反方保留：就算你缓解了表层问题，方案 ${chosenOpt.option_id} 仍面临二阶风险（${chosenOpt.second_order_risk_zh}）。对手若利用这条漏洞，你打算如何加护栏？`
      : `I remain skeptical: even after addressing surface friction, Option ${chosenOpt.option_id} still carries a second-order exposure (${chosenOpt.second_order_risk_en}). What guardrail stops gaming here?`;
  }

  return {
    id: `msg-reply-${Date.now()}`,
    speaker: targetAgent,
    speakerNameZh: meta.nameZh,
    speakerNameEn: meta.nameEn,
    badgeZh: meta.roleZh,
    badgeEn: meta.roleEn,
    text,
  };
}

export const SeminarStudioPage: React.FC<SeminarStudioPageProps> = ({
  lang,
  initialMode = 'conundrums',
  onLaunchClassroom,
}) => {
  const isZh = lang === 'zh';
  const [mode, setMode] = useState<SeminarModeTab>(initialMode);
  const [trackFilter, setTrackFilter] = useState<TrackFilterId>('all');
  const [backendMode, setBackendMode] = useState<BackendMode>('idle');
  const [busy, setBusy] = useState(false);

  // Selection IDs
  const [selectedConundrumId, setSelectedConundrumId] = useState<string>(ARKHE_CONUNDRUMS[0].id);
  const [selectedCaseId, setSelectedCaseId] = useState<string>(HBS_CASE_DOSSIERS[0].id);
  const [selectedPaperId, setSelectedPaperId] = useState<string>(PAPER_TEARDOWN_GUIDES[0].id);

  // Per-item states
  const [conundrumMap, setConundrumMap] = useState<Record<string, ConundrumProgress>>({});
  const [caseMap, setCaseMap] = useState<Record<string, CaseWorkState>>({});
  const [paperMap, setPaperMap] = useState<Record<string, PaperWorkState>>({});

  // Interactive draft inputs for conundrum clash & board
  const [clashDraft, setClashDraft] = useState('');
  const [targetAgent, setTargetAgent] = useState<AgentRoleId>('peer_skeptic');
  const [boardDrafts, setBoardDrafts] = useState<Record<keyof BoardColumnsState, string>>({
    diagnosis: '',
    options: '',
    evidence: '',
    risks: '',
  });
  const [caseBoardDrafts, setCaseBoardDrafts] = useState<Record<keyof BoardColumnsState, string>>({
    diagnosis: '',
    options: '',
    evidence: '',
    risks: '',
  });
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);

  // Filtered collections
  const filteredConundrums = useMemo(
    () =>
      trackFilter === 'all'
        ? ARKHE_CONUNDRUMS
        : ARKHE_CONUNDRUMS.filter((c) => c.age_tracks.includes(trackFilter)),
    [trackFilter],
  );
  const filteredCases = useMemo(
    () =>
      trackFilter === 'all'
        ? HBS_CASE_DOSSIERS
        : HBS_CASE_DOSSIERS.filter((c) => c.age_tracks.includes(trackFilter)),
    [trackFilter],
  );
  const filteredPapers = useMemo(
    () =>
      trackFilter === 'all'
        ? PAPER_TEARDOWN_GUIDES
        : PAPER_TEARDOWN_GUIDES.filter((p) => p.age_tracks.includes(trackFilter)),
    [trackFilter],
  );

  const activeConundrum: ArkheConundrumItem =
    filteredConundrums.find((c) => c.id === selectedConundrumId) ??
    filteredConundrums[0] ??
    ARKHE_CONUNDRUMS[0];
  const activeCase: HbsCaseDossier =
    filteredCases.find((c) => c.id === selectedCaseId) ??
    filteredCases[0] ??
    HBS_CASE_DOSSIERS[0];
  const activePaper: PaperTeardownGuide =
    filteredPapers.find((p) => p.id === selectedPaperId) ??
    filteredPapers[0] ??
    PAPER_TEARDOWN_GUIDES[0];

  const cState: ConundrumProgress =
    conundrumMap[activeConundrum.id] ?? makeDefaultConundrumProgress(activeConundrum, lang);
  const hState: CaseWorkState = caseMap[activeCase.id] ?? makeDefaultCaseState();
  const pState: PaperWorkState = paperMap[activePaper.id] ?? makeDefaultPaperState();

  const updateConundrumState = (
    id: string,
    updater: (prev: ConundrumProgress) => ConundrumProgress,
  ) => {
    const baseItem = ARKHE_CONUNDRUMS.find((c) => c.id === id) ?? activeConundrum;
    setConundrumMap((prev) => {
      const current = prev[id] ?? makeDefaultConundrumProgress(baseItem, lang);
      return { ...prev, [id]: updater(current) };
    });
  };

  const updateCaseState = (id: string, updater: (prev: CaseWorkState) => CaseWorkState) => {
    setCaseMap((prev) => {
      const current = prev[id] ?? makeDefaultCaseState();
      return { ...prev, [id]: updater(current) };
    });
  };

  const updatePaperState = (id: string, updater: (prev: PaperWorkState) => PaperWorkState) => {
    setPaperMap((prev) => {
      const current = prev[id] ?? makeDefaultPaperState();
      return { ...prev, [id]: updater(current) };
    });
  };

  const handleLaunchFullClassroom = (sourceType: string, sourceId: string) => {
    if (onLaunchClassroom) {
      onLaunchClassroom(sourceType, sourceId);
      return;
    }
    setLaunchNotice(
      isZh
        ? `已准备好 6 场景沉浸式课堂参数（${sourceType} / ${sourceId}），等待宿主工作台挂载路由。`
        : `Prepared 6-scene classroom handoff (${sourceType} / ${sourceId}). Connect onLaunchClassroom in host app.`,
    );
    window.setTimeout(() => setLaunchNotice(null), 4000);
  };

  // Beat 2 -> Beat 3: Commit blind initial stance & invoke classroom generate + interject
  const handleCommitBlindStance = async () => {
    if (!cState.initialOptionId || cState.initialReason.trim().length < 6) return;
    setBusy(true);
    const item = activeConundrum;
    const chosenOpt = item.options.find((o) => o.option_id === cState.initialOptionId);

    const learnerBubble: PeerClashMessage = {
      id: `msg-learner-init-${Date.now()}`,
      speaker: 'learner',
      speakerNameZh: '我的盲选初始立场',
      speakerNameEn: 'My Blind Initial Stance',
      badgeZh: `方案 ${cState.initialOptionId}`,
      badgeEn: `Option ${cState.initialOptionId}`,
      text: cState.initialReason.trim(),
      stanceOptionId: cState.initialOptionId,
    };

    try {
      const genData = await fetchJsonWithTimeout<{
        session_id?: string;
        session?: { session_id?: string };
      }>(`${TUTOR_API_URL}/api/tutor/classroom/generate`, {
        method: 'POST',
        headers: buildTutorHeaders(lang),
        body: JSON.stringify({
          source_type: 'conundrum',
          source_id: item.id,
          topic: isZh ? item.title_zh : item.title_en,
          locale: isZh ? 'zh-CN' : 'en-US',
          voice_enabled: false,
        }),
      });
      const sid = genData.session_id ?? genData.session?.session_id ?? null;
      if (!sid) {
        throw new Error('Missing session_id');
      }

      const interjectData = await fetchJsonWithTimeout<{
        agent_replies?: Array<{
          id?: string;
          speaker?: string;
          speaker_name?: string;
          text?: string;
        }>;
      }>(`${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(sid)}/interject`, {
        method: 'POST',
        headers: buildTutorHeaders(lang),
        body: JSON.stringify({
          scene_index: 2,
          action: 'commit_stance',
          stance_option_id: cState.initialOptionId,
          message: cState.initialReason.trim(),
        }),
      });

      const liveReplies: PeerClashMessage[] = (interjectData.agent_replies ?? []).map((r, idx) => {
        const sp = (r.speaker === 'teacher_phd' || r.speaker === 'peer_empiricist' || r.speaker === 'peer_skeptic'
          ? r.speaker
          : 'teacher_phd') as AgentRoleId;
        const meta = AGENT_META[sp];
        return {
          id: r.id ?? `live-${Date.now()}-${idx}`,
          speaker: sp,
          speakerNameZh: meta.nameZh,
          speakerNameEn: meta.nameEn,
          badgeZh: meta.roleZh,
          badgeEn: meta.roleEn,
          text: r.text ?? '',
        };
      });

      const replies =
        liveReplies.length > 0
          ? liveReplies
          : buildOfflinePeerClash(item, cState.initialOptionId, cState.initialReason, lang);

      setBackendMode('live');
      updateConundrumState(item.id, (prev) => ({
        ...prev,
        beat: 3,
        sessionId: sid,
        finalOptionId: prev.finalOptionId || prev.initialOptionId,
        messages: [learnerBubble, ...replies],
        board: {
          ...prev.board,
          options: chosenOpt
            ? [
                ...prev.board.options,
                `${chosenOpt.option_id}: ${isZh ? chosenOpt.label_zh : chosenOpt.label_en}`,
              ]
            : prev.board.options,
          risks: chosenOpt
            ? [
                ...prev.board.risks,
                `${chosenOpt.option_id}: ${isZh ? chosenOpt.second_order_risk_zh : chosenOpt.second_order_risk_en}`,
              ]
            : prev.board.risks,
        },
      }));
    } catch {
      const offlineReplies = buildOfflinePeerClash(
        item,
        cState.initialOptionId,
        cState.initialReason,
        lang,
      );
      setBackendMode('offline');
      updateConundrumState(item.id, (prev) => ({
        ...prev,
        beat: 3,
        sessionId: null,
        finalOptionId: prev.finalOptionId || prev.initialOptionId,
        messages: [learnerBubble, ...offlineReplies],
        board: {
          ...prev.board,
          options: chosenOpt
            ? [
                ...prev.board.options,
                `${chosenOpt.option_id}: ${isZh ? chosenOpt.label_zh : chosenOpt.label_en}`,
              ]
            : prev.board.options,
          risks: chosenOpt
            ? [
                ...prev.board.risks,
                `${chosenOpt.option_id}: ${isZh ? chosenOpt.second_order_risk_zh : chosenOpt.second_order_risk_en}`,
              ]
            : prev.board.risks,
        },
      }));
    } finally {
      setBusy(false);
    }
  };

  // Beat 3: Send a peer clash challenge/question
  const handleSendPeerClash = async (overrideMessage?: string) => {
    const text = (overrideMessage ?? clashDraft).trim();
    if (!text) return;
    setBusy(true);
    const item = activeConundrum;
    const learnerMsg: PeerClashMessage = {
      id: `msg-learner-${Date.now()}`,
      speaker: 'learner',
      speakerNameZh: '我的追问 / 回应',
      speakerNameEn: 'My Counterpoint',
      badgeZh: `致 ${AGENT_META[targetAgent].nameZh}`,
      badgeEn: `To ${AGENT_META[targetAgent].nameEn}`,
      text,
    };

    try {
      if (!cState.sessionId) {
        throw new Error('Offline mode');
      }
      const data = await fetchJsonWithTimeout<{
        agent_replies?: Array<{ id?: string; speaker?: string; text?: string }>;
      }>(
        `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(cState.sessionId)}/interject`,
        {
          method: 'POST',
          headers: buildTutorHeaders(lang),
          body: JSON.stringify({
            scene_index: 4,
            action: 'challenge',
            target_agent: targetAgent,
            message: text,
          }),
        },
      );
      const replies: PeerClashMessage[] = (data.agent_replies ?? []).map((r, idx) => {
        const sp = (r.speaker === 'teacher_phd' || r.speaker === 'peer_empiricist' || r.speaker === 'peer_skeptic'
          ? r.speaker
          : targetAgent) as AgentRoleId;
        const meta = AGENT_META[sp];
        return {
          id: r.id ?? `live-clash-${Date.now()}-${idx}`,
          speaker: sp,
          speakerNameZh: meta.nameZh,
          speakerNameEn: meta.nameEn,
          badgeZh: meta.roleZh,
          badgeEn: meta.roleEn,
          text: r.text ?? '',
        };
      });
      setBackendMode('live');
      updateConundrumState(item.id, (prev) => ({
        ...prev,
        messages: [
          ...prev.messages,
          learnerMsg,
          ...(replies.length > 0
            ? replies
            : [
                buildOfflineFollowupReply(
                  item,
                  targetAgent,
                  text,
                  prev.initialOptionId,
                  prev.messages.length,
                  lang,
                ),
              ]),
        ],
      }));
    } catch {
      setBackendMode('offline');
      updateConundrumState(item.id, (prev) => ({
        ...prev,
        messages: [
          ...prev.messages,
          learnerMsg,
          buildOfflineFollowupReply(
            item,
            targetAgent,
            text,
            prev.initialOptionId,
            prev.messages.length,
            lang,
          ),
        ],
      }));
    } finally {
      setClashDraft('');
      setBusy(false);
    }
  };

  // Beat 4: Final Re-Vote & Bayesian Mind-Change Tracker
  const handleFinalRevote = async () => {
    if (!cState.finalOptionId || cState.finalReason.trim().length < 6) return;
    setBusy(true);
    const item = activeConundrum;
    if (cState.sessionId) {
      try {
        await fetchJsonWithTimeout(
          `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(cState.sessionId)}/interject`,
          {
            method: 'POST',
            headers: buildTutorHeaders(lang),
            body: JSON.stringify({
              scene_index: 5,
              action: 'revote',
              stance_option_id: cState.finalOptionId,
              message: cState.finalReason.trim(),
            }),
          },
        );
        setBackendMode('live');
      } catch {
        setBackendMode('offline');
      }
    }
    updateConundrumState(item.id, (prev) => ({
      ...prev,
      beat: 4,
      submittedFinal: true,
    }));
    setBusy(false);
  };

  // Add note to Conundrum 4-column board
  const handleAddConundrumBoardNote = (col: keyof BoardColumnsState) => {
    const val = boardDrafts[col].trim();
    if (!val) return;
    updateConundrumState(activeConundrum.id, (prev) => ({
      ...prev,
      board: { ...prev.board, [col]: [...prev.board[col], val] },
    }));
    setBoardDrafts((prev) => ({ ...prev, [col]: '' }));
  };

  // Add note to HBS Case 4-column board
  const handleAddCaseBoardNote = (col: keyof BoardColumnsState) => {
    const val = caseBoardDrafts[col].trim();
    if (!val) return;
    updateCaseState(activeCase.id, (prev) => ({
      ...prev,
      board: { ...prev.board, [col]: [...prev.board[col], val] },
    }));
    setCaseBoardDrafts((prev) => ({ ...prev, [col]: '' }));
  };

  // Submit Monday-Morning Decision for HBS case
  const handleSubmitCaseDecision = async () => {
    if (hState.decisionMemo.trim().length < 12) return;
    setBusy(true);
    const memo = hState.decisionMemo.trim();
    const gate = hState.milestone90d.trim();
    const hasNumber = /\d+/.test(`${memo} ${gate}`);

    let feedback = isZh
      ? hasNumber
        ? `已记录你的周一决策备忘录。你包含了具体量化门槛，建议继续对照下方四栏板书与导师冷点名提示，检查是否存在隐性二阶执行风险。`
        : `已记录你的周一决策。提示：你的 90 天里程碑目前缺少明确量化数字（例如留存率、客单价或访谈样本数 N），建议补充可证伪数值门槛。`
      : hasNumber
        ? `Monday-morning decision recorded with numeric gates. Cross-check your 4-column board against the reference synthesis guide for overlooked execution risks.`
        : `Decision logged. Note: your 90-day gate lacks concrete numbers (such as retention %, ARPU, or sample size N). Add a falsifiable numeric threshold.`;

    try {
      const genData = await fetchJsonWithTimeout<{ session_id?: string }>(
        `${TUTOR_API_URL}/api/tutor/classroom/generate`,
        {
          method: 'POST',
          headers: buildTutorHeaders(lang),
          body: JSON.stringify({
            source_type: 'case',
            source_id: activeCase.id,
            topic: isZh ? activeCase.title_zh : activeCase.title_en,
            locale: isZh ? 'zh-CN' : 'en-US',
            voice_enabled: false,
          }),
        },
      );
      if (genData.session_id) {
        const res = await fetchJsonWithTimeout<{ agent_replies?: Array<{ text?: string }> }>(
          `${TUTOR_API_URL}/api/tutor/classroom/sessions/${encodeURIComponent(genData.session_id)}/interject`,
          {
            method: 'POST',
            headers: buildTutorHeaders(lang),
            body: JSON.stringify({
              scene_index: 4,
              action: 'challenge',
              target_agent: 'teacher_phd',
              message: `${memo} | 90-day gate: ${gate}`,
            }),
          },
        );
        if (res.agent_replies?.[0]?.text) {
          feedback = res.agent_replies[0].text;
        }
        setBackendMode('live');
      }
    } catch {
      setBackendMode('offline');
    }

    updateCaseState(activeCase.id, (prev) => ({
      ...prev,
      submitted: true,
      feedbackText: feedback,
    }));
    setBusy(false);
  };

  // Session summary metrics for Conundrums
  const completedConundrumsCount = Object.values(conundrumMap).filter((s) => s.submittedFinal).length;
  const mindChangedCount = Object.values(conundrumMap).filter(
    (s) => s.submittedFinal && s.finalOptionId && s.finalOptionId !== s.initialOptionId,
  ).length;

  const isMindChanged =
    cState.submittedFinal &&
    Boolean(cState.initialOptionId) &&
    Boolean(cState.finalOptionId) &&
    cState.finalOptionId !== cState.initialOptionId;

  const completedPasses =
    (pState.checkedPasses.pass1 ? 1 : 0) +
    (pState.checkedPasses.pass2 ? 1 : 0) +
    (pState.checkedPasses.pass3 ? 1 : 0);

  return (
    <section className="ark-sem-root" data-testid="seminar-studio-page">
      <style>{SEMINAR_STYLES}</style>

      {/* Top Editorial Header */}
      <header className="ark-sem-header">
        <div>
          <div className="ark-sem-eyebrow">
            <span>{isZh ? '支柱 5 · 讨论课工坊' : 'Pillar 5 · Seminar Studio'}</span>
            <span className={`ark-sem-conn is-${backendMode}`}>
              <span className="ark-sem-dot" />
              {backendMode === 'live'
                ? isZh
                  ? 'Tutor 实时课堂已连接'
                  : 'Tutor Backend Live'
                : backendMode === 'offline'
                  ? isZh
                    ? '离线本地推理引擎'
                    : 'Local Offline Engine'
                  : isZh
                    ? '实时 / 离线自适应'
                    : 'Live / Offline Ready'}
            </span>
          </div>
          <h2 className="ark-sem-title">
            {isZh
              ? '两难微研讨 · HBS 商业案卷 · 前沿论文圆桌'
              : 'ArkheConundrums · HBS Case Dossiers · Paper Teardown Roundtables'}
          </h2>
          <p className="ark-sem-subtitle">
            {isZh
              ? '覆盖 12 份原创两难困境、6 份数据化商业案卷与 6 篇经典及 2025-2026 论文三遍精读指南，训练盲选防锚定、二阶风险推演与可证伪板书。'
              : '12 original dilemmas, 6 data-rich HBS-style case dossiers, and 6 classic plus 2025-2026 paper teardowns designed for blind commitment, second-order clash, and structured synthesis.'}
          </p>
        </div>

        <div className="ark-sem-stats">
          <div className="ark-sem-stat-pill">
            <span className="num">{completedConundrumsCount}/12</span>
            <span>{isZh ? '两难已完成' : 'Conundrums Done'}</span>
          </div>
          <div className="ark-sem-stat-pill is-evidence">
            <span className="num">{mindChangedCount}</span>
            <span>{isZh ? '贝叶斯改观' : 'Mind Changes'}</span>
          </div>
        </div>
      </header>

      {launchNotice && <div className="ark-sem-toast">{launchNotice}</div>}

      {/* Mode Switcher + Track Filter Bar */}
      <div className="ark-sem-toolbar">
        <div className="ark-sem-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'conundrums'}
            className={`ark-sem-tab ${mode === 'conundrums' ? 'is-active' : ''}`}
            onClick={() => setMode('conundrums')}
          >
            <span>{isZh ? '两难微研讨' : 'ArkheConundrums'}</span>
            <span className="ark-sem-count num">{ARKHE_CONUNDRUMS.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'cases'}
            className={`ark-sem-tab ${mode === 'cases' ? 'is-active' : ''}`}
            onClick={() => setMode('cases')}
          >
            <span>{isZh ? 'HBS 商业案卷' : 'HBS Case Dossiers'}</span>
            <span className="ark-sem-count num">{HBS_CASE_DOSSIERS.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'papers'}
            className={`ark-sem-tab ${mode === 'papers' ? 'is-active' : ''}`}
            onClick={() => setMode('papers')}
          >
            <span>{isZh ? '前沿论文拆解' : 'Paper Teardowns'}</span>
            <span className="ark-sem-count num">{PAPER_TEARDOWN_GUIDES.length}</span>
          </button>
        </div>

        <div className="ark-sem-tracks" aria-label={isZh ? '学段筛选' : 'Track Filter'}>
          {TRACK_FILTERS.map((tf) => (
            <button
              key={tf.id}
              type="button"
              className={`ark-sem-chip ${trackFilter === tf.id ? 'is-active' : ''}`}
              onClick={() => setTrackFilter(tf.id)}
            >
              {isZh ? tf.zh : tf.en}
            </button>
          ))}
        </div>
      </div>

      {/* ==================== MODE 1: ARKHECONUNDRUMS ==================== */}
      {mode === 'conundrums' && (
        <div className="ark-sem-layout">
          <aside className="ark-sem-rail">
            <div className="ark-sem-rail-head">
              <span>{isZh ? '12 份原创两难议题' : '12 Original Conundrums'}</span>
              <span className="num">{filteredConundrums.length}</span>
            </div>
            <div className="ark-sem-list">
              {filteredConundrums.map((item, idx) => {
                const st = conundrumMap[item.id];
                const changed =
                  st?.submittedFinal && st.finalOptionId && st.finalOptionId !== st.initialOptionId;
                const active = item.id === activeConundrum.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`ark-sem-item ${active ? 'is-active' : ''}`}
                    onClick={() => setSelectedConundrumId(item.id)}
                  >
                    <div className="ark-sem-item-top">
                      <span className="ark-sem-item-code num">
                        C{String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="ark-sem-item-tracks">
                        {item.age_tracks.map((t) => (
                          <span key={t} className="ark-sem-mini-tag">
                            {isZh ? TRACK_BADGE[t].zh : TRACK_BADGE[t].en}
                          </span>
                        ))}
                      </span>
                    </div>
                    <div className="ark-sem-item-title">
                      {isZh ? item.title_zh : item.title_en}
                    </div>
                    <div className="ark-sem-item-foot">
                      <span className="num">
                        {item.duration_minutes} {isZh ? '分钟' : 'min'}
                      </span>
                      {changed ? (
                        <span className="ark-sem-badge-ev">
                          {isZh ? '凭证据改观' : 'Mind Updated'}
                        </span>
                      ) : st?.submittedFinal ? (
                        <span className="ark-sem-badge-done">
                          {isZh ? '已完成' : 'Completed'}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <main className="ark-sem-stage">
            <div className="ark-sem-card">
              <div className="ark-sem-stage-top">
                <div>
                  <div className="ark-sem-meta-row">
                    <span className="ark-sem-pill-ai">
                      {isZh ? 'Astra Nova 启发四拍议程' : '4-Beat Dilemma Protocol'}
                    </span>
                    <span className="ark-sem-pill-muted num">
                      {activeConundrum.duration_minutes} {isZh ? '分钟' : 'min'}
                    </span>
                    <span className="ark-sem-pill-muted">
                      {activeConundrum.open_source_ref.license}
                    </span>
                  </div>
                  <h3 className="ark-sem-stage-title">
                    {isZh ? activeConundrum.title_zh : activeConundrum.title_en}
                  </h3>
                </div>
                <button
                  type="button"
                  className="btn btn-primary ark-sem-launch-btn"
                  onClick={() => handleLaunchFullClassroom('conundrum', activeConundrum.id)}
                >
                  {isZh ? '启动 6 场景沉浸式课堂' : 'Launch Full 6-Scene Immersive Classroom'}
                </button>
              </div>

              {/* 4-Beat Interactive Progress Stepper */}
              <div className="ark-sem-stepper">
                {[
                  { n: 1 as const, zh: '第 1 拍 · 90 秒静读', en: 'Beat 1 · 90s Story' },
                  { n: 2 as const, zh: '第 2 拍 · 盲选立场', en: 'Beat 2 · Blind Stance' },
                  { n: 3 as const, zh: '第 3 拍 · 多智能体交锋', en: 'Beat 3 · Peer Clash' },
                  { n: 4 as const, zh: '第 4 拍 · 二次投票改观', en: 'Beat 4 · Re-Vote' },
                ].map((step) => {
                  const locked =
                    (step.n >= 3 && (!cState.initialOptionId || cState.messages.length === 0)) ||
                    (step.n === 4 && cState.messages.length === 0);
                  return (
                    <button
                      key={step.n}
                      type="button"
                      disabled={locked}
                      className={`ark-sem-step ${cState.beat === step.n ? 'is-current' : ''} ${
                        cState.beat > step.n ? 'is-done' : ''
                      }`}
                      onClick={() =>
                        updateConundrumState(activeConundrum.id, (prev) => ({
                          ...prev,
                          beat: step.n,
                        }))
                      }
                    >
                      <span className="ark-sem-step-num num">{step.n}</span>
                      <span>{isZh ? step.zh : step.en}</span>
                    </button>
                  );
                })}
              </div>

              {/* Beat 1: Read 90-second story & options */}
              {cState.beat === 1 && (
                <div className="ark-sem-beat-body">
                  <div className="ark-sem-story-box">
                    <div className="ark-sem-label">
                      {isZh ? '90 秒困境情境' : '90-Second Dilemma Story'}
                    </div>
                    <p className="ark-sem-prose">
                      {isZh ? activeConundrum.story_zh : activeConundrum.story_en}
                    </p>
                    <div className="ark-sem-prompt-callout">
                      <strong>{isZh ? '决策命题：' : 'Decision Prompt: '}</strong>
                      {isZh ? activeConundrum.decision_prompt_zh : activeConundrum.decision_prompt_en}
                    </div>
                  </div>

                  <div className="ark-sem-label" style={{ marginTop: 18 }}>
                    {isZh ? '四方利益相关者选项预览' : 'Four Stakeholder Options Preview'}
                  </div>
                  <div className="ark-sem-opt-grid">
                    {activeConundrum.options.map((opt) => (
                      <div key={opt.option_id} className="ark-sem-opt-card">
                        <div className="ark-sem-opt-head">
                          <span className="ark-sem-opt-letter num">{opt.option_id}</span>
                          <span className="ark-sem-opt-label">
                            {isZh ? opt.label_zh : opt.label_en}
                          </span>
                        </div>
                        <p className="ark-sem-opt-desc">
                          {isZh ? opt.rationale_zh : opt.rationale_en}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="ark-sem-protocol-strip">
                    {activeConundrum.facilitation_protocol.steps.map((st, i) => (
                      <div key={st.phase} className="ark-sem-protocol-cell">
                        <span className="num">
                          0{i + 1} · {st.minutes}m
                        </span>
                        <strong>{isZh ? st.title_zh : st.title_en}</strong>
                        <span>{isZh ? st.instruction_zh : st.instruction_en}</span>
                      </div>
                    ))}
                  </div>

                  <div className="ark-sem-actions-end">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        updateConundrumState(activeConundrum.id, (prev) => ({ ...prev, beat: 2 }))
                      }
                    >
                      {isZh ? '进入第 2 拍：盲选初始立场' : 'Proceed to Beat 2: Blind Initial Stance'}
                    </button>
                  </div>
                </div>
              )}

              {/* Beat 2: Forced Blind Initial Stance */}
              {cState.beat === 2 && (
                <div className="ark-sem-beat-body">
                  <div className="ark-sem-lock-banner">
                    <strong>{isZh ? '防锚定盲选锁定机制' : 'Forced Blind Commitment Gate'}</strong>
                    <span>
                      {isZh
                        ? '必须先独立选定 1 个选项并写下 1 句核心理由，才会解锁博士导师与两位 AI 同伴的实证交锋。'
                        : 'Commit to exactly 1 option and write a 1-sentence reason before unlocking Dr. Lin, Maya, and Devon.'}
                    </span>
                  </div>

                  <div className="ark-sem-opt-grid">
                    {activeConundrum.options.map((opt) => {
                      const selected = cState.initialOptionId === opt.option_id;
                      return (
                        <button
                          key={opt.option_id}
                          type="button"
                          className={`ark-sem-opt-card is-selectable ${selected ? 'is-selected' : ''}`}
                          onClick={() =>
                            updateConundrumState(activeConundrum.id, (prev) => ({
                              ...prev,
                              initialOptionId: opt.option_id,
                            }))
                          }
                        >
                          <div className="ark-sem-opt-head">
                            <span className="ark-sem-opt-letter num">{opt.option_id}</span>
                            <span className="ark-sem-opt-label">
                              {isZh ? opt.label_zh : opt.label_en}
                            </span>
                          </div>
                          <p className="ark-sem-opt-desc">
                            {isZh ? opt.rationale_zh : opt.rationale_en}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="ark-sem-field">
                    <label htmlFor="conundrum-blind-reason" className="ark-sem-label">
                      {isZh
                        ? '用 1 句话写下你的核心判断依据（至少 6 个字）'
                        : 'Write your 1-sentence core justification (min 6 characters)'}
                    </label>
                    <textarea
                      id="conundrum-blind-reason"
                      rows={3}
                      className="ark-sem-textarea"
                      value={cState.initialReason}
                      placeholder={
                        isZh
                          ? '例如：我认为误伤无辜学生的信任代价远高于漏检，因此优先用过程证据核验。'
                          : 'Example: Falsely accusing honest learners breaks trust faster than missed cases, so I prioritize process verification.'
                      }
                      onChange={(e) =>
                        updateConundrumState(activeConundrum.id, (prev) => ({
                          ...prev,
                          initialReason: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="ark-sem-actions-between">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() =>
                        updateConundrumState(activeConundrum.id, (prev) => ({ ...prev, beat: 1 }))
                      }
                    >
                      {isZh ? '回看情境' : 'Back to Story'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={
                        busy || !cState.initialOptionId || cState.initialReason.trim().length < 6
                      }
                      onClick={() => void handleCommitBlindStance()}
                    >
                      {busy
                        ? isZh
                          ? '正在唤醒多智能体同伴...'
                          : 'Summoning Peer Roundtable...'
                        : isZh
                          ? '锁定盲选立场并解锁交锋'
                          : 'Lock Blind Stance & Unlock Peer Clash'}
                    </button>
                  </div>
                </div>
              )}

              {/* Beat 3: Multi-Agent Peer Clash + 4-Column Board Synthesis */}
              {cState.beat === 3 && (
                <div className="ark-sem-beat-body">
                  <div className="ark-sem-clash-head">
                    <div>
                      <div className="ark-sem-label">
                        {isZh ? '多智能体二阶后果交锋' : 'Multi-Agent Second-Order Clash'}
                      </div>
                      <p className="ark-sem-muted">
                        {isZh
                          ? `你已盲选方案 ${cState.initialOptionId}。与林博士、晓明（实证）和锐思（怀疑论）交锋后，整理四栏板书。`
                          : `Committed to Option ${cState.initialOptionId}. Debate Dr. Lin, Maya Empiricist, and Devon Skeptic, then build the 4-column board.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        updateConundrumState(activeConundrum.id, (prev) => ({ ...prev, beat: 4 }))
                      }
                    >
                      {isZh ? '进入第 4 拍：二次投票与改观记录' : 'Go to Beat 4: Re-Vote'}
                    </button>
                  </div>

                  {/* Dialogue Transcript */}
                  <div className="ark-sem-feed">
                    {cState.messages.map((m) => {
                      const isLearner = m.speaker === 'learner';
                      const agentMeta = !isLearner ? AGENT_META[m.speaker as AgentRoleId] : null;
                      return (
                        <div
                          key={m.id}
                          className={`ark-sem-bubble ${isLearner ? 'is-learner' : ''}`}
                          style={
                            agentMeta
                              ? {
                                  borderLeftColor: agentMeta.accent,
                                  backgroundColor: agentMeta.wash,
                                }
                              : undefined
                          }
                        >
                          <div className="ark-sem-bubble-meta">
                            <strong>{isZh ? m.speakerNameZh : m.speakerNameEn}</strong>
                            <span className="ark-sem-bubble-tag">
                              {isZh ? m.badgeZh : m.badgeEn}
                            </span>
                          </div>
                          <p>{m.text}</p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Socratic Follow-up Quick Chips */}
                  <div className="ark-sem-probes">
                    <span className="ark-sem-label">
                      {isZh ? '一键追问苏格拉底盲点：' : 'Quick Socratic Probes:'}
                    </span>
                    <div className="ark-sem-probe-list">
                      {activeConundrum.socratic_followups.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className="ark-sem-probe-btn"
                          disabled={busy}
                          onClick={() =>
                            void handleSendPeerClash(isZh ? f.question_zh : f.question_en)
                          }
                        >
                          {isZh ? f.question_zh : f.question_en}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Reply Composer */}
                  <div className="ark-sem-composer">
                    <div className="ark-sem-target-row">
                      <span className="ark-sem-muted">
                        {isZh ? '指定回应对象：' : 'Direct challenge to:'}
                      </span>
                      {(['teacher_phd', 'peer_empiricist', 'peer_skeptic'] as AgentRoleId[]).map(
                        (aid) => (
                          <button
                            key={aid}
                            type="button"
                            className={`ark-sem-chip ${targetAgent === aid ? 'is-active' : ''}`}
                            onClick={() => setTargetAgent(aid)}
                          >
                            {isZh ? AGENT_META[aid].nameZh : AGENT_META[aid].nameEn}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="ark-sem-composer-row">
                      <input
                        type="text"
                        className="ark-sem-input"
                        value={clashDraft}
                        placeholder={
                          isZh
                            ? '指出对手方案的二阶风险，或回应关于自己方案的短板...'
                            : 'Name a rival second-order risk or defend your weakest link...'
                        }
                        onChange={(e) => setClashDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendPeerClash();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-ink"
                        disabled={busy || !clashDraft.trim()}
                        onClick={() => void handleSendPeerClash()}
                      >
                        {isZh ? '发送交锋' : 'Interject'}
                      </button>
                    </div>
                  </div>

                  {/* Editable 4-Column Board Synthesis */}
                  <div className="ark-sem-board-wrap">
                    <div className="ark-sem-board-head">
                      <h4>{isZh ? '四栏研讨板书（实时沉淀）' : '4-Column Board Synthesis'}</h4>
                      <span className="ark-sem-muted">
                        {isZh
                          ? '诊断 · 方案 · 证据 · 二阶风险'
                          : 'Diagnosis · Options · Evidence · Second-Order Risks'}
                      </span>
                    </div>
                    <div className="ark-sem-board-grid">
                      {(
                        [
                          { key: 'diagnosis', zh: '1. 核心诊断', en: '1. Diagnosis' },
                          { key: 'options', zh: '2. 备选方案', en: '2. Options' },
                          { key: 'evidence', zh: '3. 关键证据', en: '3. Evidence' },
                          { key: 'risks', zh: '4. 二阶风险', en: '4. Second-Order Risks' },
                        ] as const
                      ).map((col) => (
                        <div key={col.key} className="ark-sem-board-col">
                          <div className="ark-sem-board-col-title">
                            {isZh ? col.zh : col.en}
                          </div>
                          <ul className="ark-sem-board-items">
                            {cState.board[col.key].length === 0 ? (
                              <li className="ark-sem-board-empty">
                                {isZh ? '暂无条目，请在下方添加。' : 'No notes yet. Add one below.'}
                              </li>
                            ) : (
                              cState.board[col.key].map((note, idx) => (
                                <li key={`${col.key}-${idx}`}>
                                  <span>{note}</span>
                                  <button
                                    type="button"
                                    className="ark-sem-note-del"
                                    aria-label={isZh ? '删除' : 'Remove'}
                                    onClick={() =>
                                      updateConundrumState(activeConundrum.id, (prev) => ({
                                        ...prev,
                                        board: {
                                          ...prev.board,
                                          [col.key]: prev.board[col.key].filter((_, j) => j !== idx),
                                        },
                                      }))
                                    }
                                  >
                                    ×
                                  </button>
                                </li>
                              ))
                            )}
                          </ul>
                          <div className="ark-sem-board-add">
                            <input
                              type="text"
                              className="ark-sem-input-sm"
                              value={boardDrafts[col.key]}
                              placeholder={isZh ? '添加一条板书...' : 'Add board note...'}
                              onChange={(e) =>
                                setBoardDrafts((prev) => ({ ...prev, [col.key]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddConundrumBoardNote(col.key);
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="ark-sem-add-btn"
                              onClick={() => handleAddConundrumBoardNote(col.key)}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Beat 4: Final Re-Vote & Bayesian Mind-Change Tracker */}
              {cState.beat === 4 && (
                <div className="ark-sem-beat-body">
                  <div className="ark-sem-revote-banner">
                    <div>
                      <span className="ark-sem-label">
                        {isZh ? '初始盲选立场' : 'Initial Blind Stance'}
                      </span>
                      <div className="ark-sem-revote-choice">
                        <strong>
                          {isZh ? `方案 ${cState.initialOptionId}` : `Option ${cState.initialOptionId}`}
                        </strong>
                        <span>{cState.initialReason}</span>
                      </div>
                    </div>
                    <div className="ark-sem-revote-arrow" aria-hidden="true">
                      →
                    </div>
                    <div>
                      <span className="ark-sem-label">
                        {isZh ? '交锋后最终立场' : 'Post-Clash Final Stance'}
                      </span>
                      <div className="ark-sem-revote-choice">
                        <strong>
                          {cState.finalOptionId
                            ? isZh
                              ? `方案 ${cState.finalOptionId}`
                              : `Option ${cState.finalOptionId}`
                            : isZh
                              ? '待选择'
                              : 'Pending'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="ark-sem-opt-grid">
                    {activeConundrum.options.map((opt) => {
                      const selected = cState.finalOptionId === opt.option_id;
                      const wasInit = cState.initialOptionId === opt.option_id;
                      return (
                        <button
                          key={opt.option_id}
                          type="button"
                          className={`ark-sem-opt-card is-selectable ${selected ? 'is-selected' : ''}`}
                          onClick={() =>
                            updateConundrumState(activeConundrum.id, (prev) => ({
                              ...prev,
                              finalOptionId: opt.option_id,
                              submittedFinal: false,
                            }))
                          }
                        >
                          <div className="ark-sem-opt-head">
                            <span className="ark-sem-opt-letter num">{opt.option_id}</span>
                            <span className="ark-sem-opt-label">
                              {isZh ? opt.label_zh : opt.label_en}
                            </span>
                            {wasInit && (
                              <span className="ark-sem-mini-tag">
                                {isZh ? '初选' : 'Initial'}
                              </span>
                            )}
                          </div>
                          <p className="ark-sem-opt-risk">
                            <strong>{isZh ? '二阶代价：' : '2nd-Order Risk: '}</strong>
                            {isZh ? opt.second_order_risk_zh : opt.second_order_risk_en}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="ark-sem-field">
                    <label htmlFor="conundrum-final-reason" className="ark-sem-label">
                      {isZh
                        ? '写下可迁移决策原则：哪条证据让你修正或巩固了立场？'
                        : 'Write 1 transferable rule: which piece of evidence changed or confirmed your mind?'}
                    </label>
                    <textarea
                      id="conundrum-final-reason"
                      rows={3}
                      className="ark-sem-textarea"
                      value={cState.finalReason}
                      placeholder={
                        isZh
                          ? '例如：听完晓明关于误报累积量的测算后，我把立场从 A 改到了 B，因为制度设计应先消除不可逆误伤。'
                          : 'Example: After Maya quantified cumulative false-positive damage, I switched from A to B to eliminate irreversible harm.'
                      }
                      onChange={(e) =>
                        updateConundrumState(activeConundrum.id, (prev) => ({
                          ...prev,
                          finalReason: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="ark-sem-actions-between">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() =>
                        updateConundrumState(activeConundrum.id, (prev) => ({ ...prev, beat: 3 }))
                      }
                    >
                      {isZh ? '返回交锋与板书' : 'Back to Clash & Board'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={
                        busy || !cState.finalOptionId || cState.finalReason.trim().length < 6
                      }
                      onClick={() => void handleFinalRevote()}
                    >
                      {isZh ? '提交最终投票并生成贝叶斯记录' : 'Submit Final Re-Vote'}
                    </button>
                  </div>

                  {cState.submittedFinal && (
                    <div
                      className={`ark-sem-bayesian-card ${isMindChanged ? 'is-updated' : 'is-confirmed'}`}
                      data-testid="bayesian-mind-change-result"
                    >
                      <div className="ark-sem-bayesian-badge">
                        {isMindChanged
                          ? isZh
                            ? 'Updated Mind on Evidence · 凭证据修正立场嘉奖'
                            : 'Updated Mind on Evidence'
                          : isZh
                            ? 'Stress-Tested Prior · 经受交锋巩固立场'
                            : 'Prior Confirmed Under Clash'}
                      </div>
                      <p>
                        {isMindChanged
                          ? isZh
                            ? `你从方案 ${cState.initialOptionId} 更新为方案 ${cState.finalOptionId}。在高质量研讨中，根据更强反证公开修正判断是最稀缺的求真素养。`
                            : `You updated your stance from Option ${cState.initialOptionId} to Option ${cState.finalOptionId} on stronger evidence. Intellectual honesty under clash is the highest seminar mark.`
                          : isZh
                            ? `你坚持了方案 ${cState.finalOptionId}，并正面回应了同伴提出的二阶代价。建议在下一题中尝试主动扮演相反立场。`
                            : `You held Option ${cState.finalOptionId} after confronting peer challenges. Try defending the opposite side on the next conundrum.`}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </main>
        </div>
      )}

      {/* ==================== MODE 2: HBS CASE DOSSIERS ==================== */}
      {mode === 'cases' && (
        <div className="ark-sem-layout">
          <aside className="ark-sem-rail">
            <div className="ark-sem-rail-head">
              <span>{isZh ? '6 份原创商业/AI 案卷' : '6 Original Case Dossiers'}</span>
              <span className="num">{filteredCases.length}</span>
            </div>
            <div className="ark-sem-list">
              {filteredCases.length === 0 ? (
                <div className="ark-sem-empty-rail">
                  <p>
                    {isZh
                      ? '当前学段暂无对应 HBS 商业案卷（主要面向 12-18+ 学段）。'
                      : 'No HBS case dossiers tagged for this track (designed for 12-18+).'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-outline ark-sem-sm-btn"
                    onClick={() => setTrackFilter('all')}
                  >
                    {isZh ? '查看全部 6 份案卷' : 'Show All 6 Cases'}
                  </button>
                </div>
              ) : (
                filteredCases.map((item, idx) => {
                  const active = item.id === activeCase.id;
                  const done = caseMap[item.id]?.submitted;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`ark-sem-item ${active ? 'is-active' : ''}`}
                      onClick={() => setSelectedCaseId(item.id)}
                    >
                      <div className="ark-sem-item-top">
                        <span className="ark-sem-item-code num">
                          HBS-0{idx + 1}
                        </span>
                        <span className="ark-sem-item-tracks">
                          {item.age_tracks.map((t) => (
                            <span key={t} className="ark-sem-mini-tag">
                              {isZh ? TRACK_BADGE[t].zh : TRACK_BADGE[t].en}
                            </span>
                          ))}
                        </span>
                      </div>
                      <div className="ark-sem-item-title">
                        {isZh ? item.title_zh : item.title_en}
                      </div>
                      <div className="ark-sem-item-foot">
                        <span>{isZh ? item.protagonist.company_zh : item.protagonist.company_en}</span>
                        {done && (
                          <span className="ark-sem-badge-done">
                            {isZh ? '已交备忘录' : 'Submitted'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <main className="ark-sem-stage">
            <div className="ark-sem-card">
              <div className="ark-sem-stage-top">
                <div>
                  <div className="ark-sem-meta-row">
                    <span className="ark-sem-pill-ai">
                      {isZh ? 'HBS 归纳式案例案卷' : 'HBS-Style Case Dossier'}
                    </span>
                    <span className="ark-sem-pill-muted num">
                      {activeCase.duration_minutes} {isZh ? '分钟' : 'min'}
                    </span>
                    <span className="ark-sem-pill-muted num">
                      {activeCase.protagonist.context_date}
                    </span>
                  </div>
                  <h3 className="ark-sem-stage-title">
                    {isZh ? activeCase.title_zh : activeCase.title_en}
                  </h3>
                </div>
                <button
                  type="button"
                  className="btn btn-primary ark-sem-launch-btn"
                  onClick={() => handleLaunchFullClassroom('case', activeCase.id)}
                >
                  {isZh ? '启动 6 场景沉浸式课堂' : 'Launch Full 6-Scene Classroom'}
                </button>
              </div>

              {/* Protagonist Dossier Strip */}
              <div className="ark-sem-protag">
                <div>
                  <span className="ark-sem-label">{isZh ? '主人公' : 'Protagonist'}</span>
                  <strong>
                    {isZh ? activeCase.protagonist.name_zh : activeCase.protagonist.name_en}
                  </strong>
                  <span className="ark-sem-muted">
                    {isZh ? activeCase.protagonist.role_zh : activeCase.protagonist.role_en}
                  </span>
                </div>
                <div>
                  <span className="ark-sem-label">{isZh ? '公司 / 项目' : 'Organization'}</span>
                  <strong>
                    {isZh ? activeCase.protagonist.company_zh : activeCase.protagonist.company_en}
                  </strong>
                </div>
                <div>
                  <span className="ark-sem-label">{isZh ? '数据附表' : 'Data Exhibits'}</span>
                  <strong className="num">
                    {activeCase.exhibits.length} {isZh ? '张核算表' : 'Tables'}
                  </strong>
                </div>
              </div>

              {/* Full Case Narrative */}
              <div className="ark-sem-story-box">
                <div className="ark-sem-label">{isZh ? '案卷实情背景' : 'Case Context'}</div>
                <p className="ark-sem-prose">
                  {isZh ? activeCase.narrative_zh : activeCase.narrative_en}
                </p>
              </div>

              {/* Numeric Data Exhibits */}
              <div className="ark-sem-exhibits">
                {activeCase.exhibits.map((ex) => (
                  <div key={ex.exhibit_id} className="ark-sem-exhibit-card">
                    <div className="ark-sem-exhibit-head">
                      <span className="ark-sem-exhibit-id num">{ex.exhibit_id}</span>
                      <h4>{isZh ? ex.title_zh : ex.title_en}</h4>
                    </div>
                    <div className="ark-sem-table-scroll">
                      <table className="ark-sem-table">
                        <thead>
                          <tr>
                            {(isZh ? ex.columns_zh : ex.columns_en).map((col, idx) => (
                              <th key={`${ex.exhibit_id}-col-${idx}`}>{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {ex.rows.map((row, rIdx) => (
                            <tr key={`${ex.exhibit_id}-row-${rIdx}`}>
                              {row.map((cell, cIdx) => (
                                <td key={`${ex.exhibit_id}-cell-${rIdx}-${cIdx}`} className={cIdx > 0 ? 'num' : ''}>
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="ark-sem-exhibit-takeaway">
                      <strong>{isZh ? '数据洞察：' : 'Key Takeaway: '}</strong>
                      {isZh ? ex.takeaway_zh : ex.takeaway_en}
                    </div>
                  </div>
                ))}
              </div>

              {/* Monday-Morning Decision Input */}
              <div className="ark-sem-decision-box">
                <div className="ark-sem-label">
                  {isZh ? '主人公周一早晨决策题' : 'Protagonist Monday-Morning Decision'}
                </div>
                <p className="ark-sem-prose" style={{ marginBottom: 12 }}>
                  {isZh
                    ? activeCase.monday_morning_decision_zh
                    : activeCase.monday_morning_decision_en}
                </p>
                <div className="ark-sem-decision-inputs">
                  <textarea
                    rows={3}
                    className="ark-sem-textarea"
                    value={hState.decisionMemo}
                    placeholder={
                      isZh
                        ? '写下你的周一早上 9 点核心决策（先砍什么、押注哪个细分、定价与护城河依据）...'
                        : 'Write your 9 AM Monday decision (what to cut first, target vertical, pricing & moat logic)...'
                    }
                    onChange={(e) =>
                      updateCaseState(activeCase.id, (prev) => ({
                        ...prev,
                        decisionMemo: e.target.value,
                      }))
                    }
                  />
                  <input
                    type="text"
                    className="ark-sem-input"
                    value={hState.milestone90d}
                    placeholder={
                      isZh
                        ? '90 天可验证数值门禁（例如：拿下 30 家付费客户、月流失 < 3%）'
                        : '90-day verifiable numeric gate (e.g. 30 paid accounts, monthly churn < 3%)'
                    }
                    onChange={(e) =>
                      updateCaseState(activeCase.id, (prev) => ({
                        ...prev,
                        milestone90d: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="ark-sem-actions-end" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || hState.decisionMemo.trim().length < 12}
                    onClick={() => void handleSubmitCaseDecision()}
                  >
                    {busy
                      ? isZh
                        ? '正在点评备忘录...'
                        : 'Reviewing Memo...'
                      : isZh
                        ? '提交周一决策备忘录'
                        : 'Submit Monday-Morning Decision'}
                  </button>
                </div>
                {hState.submitted && hState.feedbackText && (
                  <div className="ark-sem-feedback-box">{hState.feedbackText}</div>
                )}
              </div>

              {/* 4-Column Board Synthesis Builder */}
              <div className="ark-sem-board-wrap">
                <div className="ark-sem-board-head">
                  <h4>{isZh ? '四栏案例板书工作台' : '4-Column Case Board Synthesis'}</h4>
                  <button
                    type="button"
                    className="btn btn-outline ark-sem-sm-btn"
                    onClick={() =>
                      updateCaseState(activeCase.id, (prev) => ({
                        ...prev,
                        showGuide: !prev.showGuide,
                      }))
                    }
                  >
                    {hState.showGuide
                      ? isZh
                        ? '收起参考板书'
                        : 'Hide Reference Guide'
                      : isZh
                        ? '对照参考板书要点'
                        : 'Compare Reference Synthesis'}
                  </button>
                </div>

                <div className="ark-sem-board-grid">
                  {(
                    [
                      {
                        key: 'diagnosis',
                        zh: '1. 根因诊断',
                        en: '1. Diagnosis',
                        ref: isZh
                          ? activeCase.board_synthesis_guide.diagnosis_zh
                          : activeCase.board_synthesis_guide.diagnosis_en,
                      },
                      {
                        key: 'options',
                        zh: '2. 决策路径',
                        en: '2. Options',
                        ref: isZh
                          ? activeCase.board_synthesis_guide.options_zh
                          : activeCase.board_synthesis_guide.options_en,
                      },
                      {
                        key: 'evidence',
                        zh: '3. 量化证据',
                        en: '3. Quantitative Evidence',
                        ref: isZh
                          ? activeCase.board_synthesis_guide.quantitative_evidence_zh
                          : activeCase.board_synthesis_guide.quantitative_evidence_en,
                      },
                      {
                        key: 'risks',
                        zh: '4. 致命风险',
                        en: '4. Fatal Risks',
                        ref: isZh
                          ? activeCase.board_synthesis_guide.fatal_risks_zh
                          : activeCase.board_synthesis_guide.fatal_risks_en,
                      },
                    ] as const
                  ).map((col) => (
                    <div key={col.key} className="ark-sem-board-col">
                      <div className="ark-sem-board-col-title">{isZh ? col.zh : col.en}</div>
                      <ul className="ark-sem-board-items">
                        {hState.board[col.key].map((note, idx) => (
                          <li key={`case-${col.key}-${idx}`}>
                            <span>{note}</span>
                            <button
                              type="button"
                              className="ark-sem-note-del"
                              onClick={() =>
                                updateCaseState(activeCase.id, (prev) => ({
                                  ...prev,
                                  board: {
                                    ...prev.board,
                                    [col.key]: prev.board[col.key].filter((_, j) => j !== idx),
                                  },
                                }))
                              }
                            >
                              ×
                            </button>
                          </li>
                        ))}
                        {hState.showGuide &&
                          col.ref.map((guideItem, gIdx) => (
                            <li key={`guide-${col.key}-${gIdx}`} className="is-guide">
                              <span>{guideItem}</span>
                            </li>
                          ))}
                      </ul>
                      <div className="ark-sem-board-add">
                        <input
                          type="text"
                          className="ark-sem-input-sm"
                          value={caseBoardDrafts[col.key]}
                          placeholder={isZh ? '录入我的板书...' : 'Add synthesis note...'}
                          onChange={(e) =>
                            setCaseBoardDrafts((prev) => ({ ...prev, [col.key]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCaseBoardNote(col.key);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="ark-sem-add-btn"
                          onClick={() => handleAddCaseBoardNote(col.key)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mentor Facilitation Notes */}
              <div className="ark-sem-mentor-box">
                <div className="ark-sem-board-head">
                  <h4>{isZh ? '导师带教与冷点名手记' : 'Mentor Facilitation Notes'}</h4>
                  <button
                    type="button"
                    className="btn btn-outline ark-sem-sm-btn"
                    onClick={() =>
                      updateCaseState(activeCase.id, (prev) => ({
                        ...prev,
                        showMentorNotes: !prev.showMentorNotes,
                      }))
                    }
                  >
                    {hState.showMentorNotes
                      ? isZh
                        ? '收起导师手记'
                        : 'Hide Mentor Notes'
                      : isZh
                        ? '展开冷点名与避坑提示'
                        : 'Show Cold-Call & Traps'}
                  </button>
                </div>

                {hState.showMentorNotes && (
                  <div className="ark-sem-mentor-grid">
                    <div className="ark-sem-mentor-item">
                      <span className="ark-sem-label">
                        {isZh ? '开场冷点名提问' : 'Cold-Call Opening'}
                      </span>
                      <p>
                        {isZh
                          ? activeCase.mentor_facilitation_notes.cold_call_opening_zh
                          : activeCase.mentor_facilitation_notes.cold_call_opening_en}
                      </p>
                    </div>
                    <div className="ark-sem-mentor-item">
                      <span className="ark-sem-label">
                        {isZh ? '常见学员误区' : 'Common Student Traps'}
                      </span>
                      <ul className="ark-sem-bullet-list">
                        {(isZh
                          ? activeCase.mentor_facilitation_notes.common_student_traps_zh
                          : activeCase.mentor_facilitation_notes.common_student_traps_en
                        ).map((trap, i) => (
                          <li key={`trap-${i}`}>{trap}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="ark-sem-mentor-item is-span">
                      <span className="ark-sem-label">
                        {isZh ? '核心方法论沉淀' : 'Framework Takeaway'}
                      </span>
                      <p>
                        <strong>
                          {isZh
                            ? activeCase.mentor_facilitation_notes.framework_takeaway_zh
                            : activeCase.mentor_facilitation_notes.framework_takeaway_en}
                        </strong>
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>
      )}

      {/* ==================== MODE 3: PAPER TEARDOWN ROUNDTABLES ==================== */}
      {mode === 'papers' && (
        <div className="ark-sem-layout">
          <aside className="ark-sem-rail">
            <div className="ark-sem-rail-head">
              <span>{isZh ? '6 篇经典与 2025-2026 论文' : '6 Classic & 2025-2026 Papers'}</span>
              <span className="num">{filteredPapers.length}</span>
            </div>
            <div className="ark-sem-list">
              {filteredPapers.length === 0 ? (
                <div className="ark-sem-empty-rail">
                  <p>
                    {isZh
                      ? '前沿论文圆桌主要面向 16-18 创始人轨与 18+ 成人 OPC 轨。'
                      : 'Paper teardown roundtables target 16-18 Founder and 18+ Adult tracks.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-outline ark-sem-sm-btn"
                    onClick={() => setTrackFilter('all')}
                  >
                    {isZh ? '查看全部 6 篇论文' : 'Show All 6 Papers'}
                  </button>
                </div>
              ) : (
                filteredPapers.map((paper) => {
                  const active = paper.id === activePaper.id;
                  const st = paperMap[paper.id];
                  const cnt = st
                    ? (st.checkedPasses.pass1 ? 1 : 0) +
                      (st.checkedPasses.pass2 ? 1 : 0) +
                      (st.checkedPasses.pass3 ? 1 : 0)
                    : 0;
                  return (
                    <button
                      key={paper.id}
                      type="button"
                      className={`ark-sem-item ${active ? 'is-active' : ''}`}
                      onClick={() => setSelectedPaperId(paper.id)}
                    >
                      <div className="ark-sem-item-top">
                        <span className="ark-sem-item-code num">{paper.paper_year}</span>
                        <span className="ark-sem-mini-tag">arXiv</span>
                      </div>
                      <div className="ark-sem-item-title">
                        {isZh ? paper.title_zh : paper.title_en}
                      </div>
                      <div className="ark-sem-item-foot">
                        <span>{paper.paper_citation}</span>
                        {cnt > 0 && (
                          <span className="ark-sem-badge-ev num">{cnt}/3</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <main className="ark-sem-stage">
            <div className="ark-sem-card">
              <div className="ark-sem-stage-top">
                <div>
                  <div className="ark-sem-meta-row">
                    <span className="ark-sem-pill-ai">
                      {isZh ? '三遍精读论文圆桌' : '3-Pass Paper Roundtable'}
                    </span>
                    <span className="ark-sem-pill-muted num">{activePaper.paper_year}</span>
                    <span className="ark-sem-pill-muted">{activePaper.paper_citation}</span>
                  </div>
                  <h3 className="ark-sem-stage-title">
                    {isZh ? activePaper.title_zh : activePaper.title_en}
                  </h3>
                </div>
                <div className="ark-sem-head-actions">
                  <a
                    href={activePaper.arxiv_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline ark-sem-ext-link"
                  >
                    <span>{isZh ? '阅读原文 (External arXiv)' : 'Read Paper (External arXiv)'}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                  <button
                    type="button"
                    className="btn btn-primary ark-sem-launch-btn"
                    onClick={() => handleLaunchFullClassroom('paper', activePaper.id)}
                  >
                    {isZh ? '启动 6 场景论文课堂' : 'Launch 6-Scene Classroom'}
                  </button>
                </div>
              </div>

              {/* Core Hypothesis */}
              <div className="ark-sem-story-box">
                <div className="ark-sem-label">{isZh ? '论文核心假设' : 'Core Hypothesis'}</div>
                <p className="ark-sem-prose">
                  {isZh ? activePaper.core_hypothesis_zh : activePaper.core_hypothesis_en}
                </p>
              </div>

              {/* Interactive 3-Pass Reading Checklist */}
              <div className="ark-sem-section">
                <div className="ark-sem-board-head">
                  <h4>{isZh ? '三遍精读互动清单' : '3-Pass Reading Checklist'}</h4>
                  <span className="ark-sem-badge-ev num">
                    {completedPasses}/3 {isZh ? '已完成' : 'Completed'}
                  </span>
                </div>
                <div className="ark-sem-pass-list">
                  {(
                    [
                      {
                        key: 'pass1' as const,
                        labelZh: '第一遍 · 鸟瞰全局（10 分钟）',
                        labelEn: 'Pass 1 · Birdseye Overview (10 min)',
                        data: activePaper.three_pass_checkpoints.pass_1_birdseye,
                      },
                      {
                        key: 'pass2' as const,
                        labelZh: '第二遍 · 方法与数学推导',
                        labelEn: 'Pass 2 · Methods & Math',
                        data: activePaper.three_pass_checkpoints.pass_2_methods_and_math,
                      },
                      {
                        key: 'pass3' as const,
                        labelZh: '第三遍 · 架构重构与前沿审视',
                        labelEn: 'Pass 3 · Reconstruct & Critique',
                        data: activePaper.three_pass_checkpoints.pass_3_reconstruct_and_critique,
                      },
                    ] as const
                  ).map((pass) => {
                    const checked = pState.checkedPasses[pass.key];
                    return (
                      <div
                        key={pass.key}
                        className={`ark-sem-pass-card ${checked ? 'is-checked' : ''}`}
                      >
                        <label className="ark-sem-pass-toggle">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              updatePaperState(activePaper.id, (prev) => ({
                                ...prev,
                                checkedPasses: {
                                  ...prev.checkedPasses,
                                  [pass.key]: e.target.checked,
                                },
                              }))
                            }
                          />
                          <strong>{isZh ? pass.labelZh : pass.labelEn}</strong>
                        </label>
                        <p className="ark-sem-muted">
                          <strong>{isZh ? '精读焦点：' : 'Focus: '}</strong>
                          {isZh ? pass.data.focus_zh : pass.data.focus_en}
                        </p>
                        <p className="ark-sem-pass-check">
                          <strong>{isZh ? '过关自测：' : 'Checkpoint: '}</strong>
                          {isZh ? pass.data.checkpoint_zh : pass.data.checkpoint_en}
                        </p>
                        <input
                          type="text"
                          className="ark-sem-input-sm"
                          value={pState.passNotes[pass.key]}
                          placeholder={
                            isZh ? '记录本遍推导结论或疑问...' : 'Log your derivation or question...'
                          }
                          onChange={(e) =>
                            updatePaperState(activePaper.id, (prev) => ({
                              ...prev,
                              passNotes: { ...prev.passNotes, [pass.key]: e.target.value },
                            }))
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ablation Audit Questions */}
              <div className="ark-sem-section">
                <h4 className="ark-sem-subhead">
                  {isZh ? '消融实验审计问题' : 'Ablation Audit Questions'}
                </h4>
                <div className="ark-sem-ablation-list">
                  {activePaper.ablation_audit_questions.map((q, idx) => {
                    const revealed = Boolean(pState.revealedChecks[q.id]);
                    return (
                      <div key={q.id} className="ark-sem-ablation-card">
                        <div className="ark-sem-ablation-q">
                          <span className="ark-sem-opt-letter num">A{idx + 1}</span>
                          <span>{isZh ? q.question_zh : q.question_en}</span>
                        </div>
                        <textarea
                          rows={2}
                          className="ark-sem-textarea"
                          value={pState.ablationAnswers[q.id] ?? ''}
                          placeholder={
                            isZh
                              ? '先写下你的消融分析判断，再展开核查锚点...'
                              : 'Draft your ablation audit hypothesis before revealing what to check...'
                          }
                          onChange={(e) =>
                            updatePaperState(activePaper.id, (prev) => ({
                              ...prev,
                              ablationAnswers: { ...prev.ablationAnswers, [q.id]: e.target.value },
                            }))
                          }
                        />
                        <div className="ark-sem-ablation-foot">
                          <button
                            type="button"
                            className="btn btn-outline ark-sem-sm-btn"
                            onClick={() =>
                              updatePaperState(activePaper.id, (prev) => ({
                                ...prev,
                                revealedChecks: {
                                  ...prev.revealedChecks,
                                  [q.id]: !prev.revealedChecks[q.id],
                                },
                              }))
                            }
                          >
                            {revealed
                              ? isZh
                                ? '收起核查指引'
                                : 'Hide Check Target'
                              : isZh
                                ? '查看核查指引'
                                : 'Reveal What to Check'}
                          </button>
                          {revealed && (
                            <span className="ark-sem-check-hint">
                              {isZh ? q.what_to_check_zh : q.what_to_check_en}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Consumer-GPU & OPC Adaptation Notes */}
              <div className="ark-sem-section">
                <h4 className="ark-sem-subhead">
                  {isZh ? '单卡消费级 GPU 复现与 OPC 商业迁移' : 'Consumer-GPU & OPC Adaptation'}
                </h4>
                <div className="ark-sem-adapt-grid">
                  <div className="ark-sem-adapt-card">
                    <span className="ark-sem-pill-ai">
                      {isZh ? '单卡工程复现路径' : 'Single-GPU Reproduction'}
                    </span>
                    <p>
                      {isZh
                        ? activePaper.consumer_gpu_and_opc_adaptation.single_gpu_repro_zh
                        : activePaper.consumer_gpu_and_opc_adaptation.single_gpu_repro_en}
                    </p>
                  </div>
                  <div className="ark-sem-adapt-card">
                    <span className="ark-sem-pill-signal">
                      {isZh ? 'OPC 产品架构启示' : 'OPC Product Takeaway'}
                    </span>
                    <p>
                      {isZh
                        ? activePaper.consumer_gpu_and_opc_adaptation.opc_product_takeaway_zh
                        : activePaper.consumer_gpu_and_opc_adaptation.opc_product_takeaway_en}
                    </p>
                  </div>
                </div>
              </div>

              {/* Verified GREEN Companion Repos + External arXiv Links */}
              <div className="ark-sem-section">
                <h4 className="ark-sem-subhead">
                  {isZh ? '绿标开源伴学代码仓（已核验许可）' : 'Verified GREEN Companion Repos'}
                </h4>
                <div className="ark-sem-repo-grid">
                  {activePaper.green_companion_repos.map((repo) => (
                    <a
                      key={repo.source}
                      href={repo.url ?? '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ark-sem-repo-card"
                    >
                      <div className="ark-sem-repo-top">
                        <strong>{repo.source}</strong>
                        <span className="ark-sem-badge-ev">GREEN · {repo.license}</span>
                      </div>
                      {repo.adaptation_note && <p>{repo.adaptation_note}</p>}
                    </a>
                  ))}
                </div>

                {activePaper.external_further_reading.length > 0 && (
                  <div className="ark-sem-ext-list">
                    {activePaper.external_further_reading.map((ref) => (
                      <a
                        key={ref.url}
                        href={ref.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ark-sem-ext-row"
                      >
                        <span className="ark-sem-ext-badge">External arXiv / Link</span>
                        <strong>{ref.source}</strong>
                        <span className="ark-sem-muted">{ref.summary}</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>
      )}
    </section>
  );
};

const SEMINAR_STYLES = `
.ark-sem-root {
  display: flex;
  flex-direction: column;
  gap: 18px;
  color: var(--ink, #18181b);
}
.ark-sem-header {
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
.ark-sem-eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ai-core, #0f5c66);
  margin-bottom: 6px;
}
.ark-sem-conn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  text-transform: none;
  letter-spacing: 0;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-sem-conn.is-live {
  background: var(--evidence-wash, #edf7f2);
  color: var(--evidence-ink, #146343);
  border-color: var(--evidence-edge, #b7dfc9);
}
.ark-sem-conn.is-offline {
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
  border-color: var(--caution-edge, #efd097);
}
.ark-sem-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.ark-sem-title {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.015em;
  line-height: 1.3;
  margin-bottom: 6px;
}
.ark-sem-subtitle {
  font-size: 14px;
  color: var(--ink-2, #52525b);
  max-width: 72ch;
}
.ark-sem-stats {
  display: flex;
  gap: 10px;
  flex-shrink: 0;
}
.ark-sem-stat-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  padding: 8px 14px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: 10px;
  font-size: 12px;
  color: var(--ink-2, #52525b);
}
.ark-sem-stat-pill .num {
  font-size: 18px;
  font-weight: 800;
  color: var(--ink, #18181b);
}
.ark-sem-stat-pill.is-evidence {
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence-edge, #b7dfc9);
}
.ark-sem-stat-pill.is-evidence .num {
  color: var(--evidence-ink, #146343);
}
.ark-sem-toast {
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--ai-core-wash, #eaf5f6);
  border: 1px solid var(--ai-core-edge, #a7d4d9);
  color: var(--ai-core-ink, #0b4951);
  font-size: 13px;
  font-weight: 500;
}
.ark-sem-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.ark-sem-tabs {
  display: inline-flex;
  gap: 6px;
  padding: 4px;
  background: var(--paper-2, #f3efe8);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: 12px;
  flex-wrap: wrap;
}
.ark-sem-tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--ink-2, #52525b);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}
.ark-sem-tab.is-active {
  background: var(--surface, #ffffff);
  color: var(--ink, #18181b);
  border-color: var(--rule, #e6e0d5);
  box-shadow: 0 1px 2px rgba(24, 24, 27, 0.05);
}
.ark-sem-count {
  font-size: 12px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--paper-3, #ebe5db);
  color: var(--ink-2, #52525b);
}
.ark-sem-tab.is-active .ark-sem-count {
  background: var(--signal-20, #fff4ed);
  color: var(--signal-ink, #a63c0e);
}
.ark-sem-tracks {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.ark-sem-chip {
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  color: var(--ink-2, #52525b);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.ark-sem-chip.is-active {
  background: var(--ink, #18181b);
  color: #ffffff;
  border-color: var(--ink, #18181b);
}
.ark-sem-layout {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.ark-sem-rail {
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: var(--r-card, 14px);
  overflow: hidden;
  position: sticky;
  top: 16px;
}
.ark-sem-rail-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px;
  background: var(--paper, #faf8f5);
  border-bottom: 1px solid var(--rule, #e6e0d5);
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-2, #52525b);
}
.ark-sem-list {
  display: flex;
  flex-direction: column;
  max-height: 680px;
  overflow-y: auto;
}
.ark-sem-empty-rail {
  padding: 16px 14px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  color: var(--ink-2, #52525b);
  line-height: 1.5;
}
.ark-sem-item {
  text-align: left;
  padding: 12px 14px;
  border: none;
  border-bottom: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: background-color 120ms ease;
}
.ark-sem-item:hover {
  background: var(--paper, #faf8f5);
}
.ark-sem-item.is-active {
  background: var(--signal-20, #fff4ed);
  box-shadow: inset 3px 0 0 var(--signal, #c84b15);
}
.ark-sem-item-top,
.ark-sem-item-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--ink-3, #71717a);
}
.ark-sem-item-code {
  font-weight: 800;
  color: var(--ai-core, #0f5c66);
}
.ark-sem-item-tracks {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.ark-sem-mini-tag {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
  font-size: 11px;
  font-weight: 600;
}
.ark-sem-item-title {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--ink, #18181b);
}
.ark-sem-badge-ev {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--evidence-wash, #edf7f2);
  color: var(--evidence-ink, #146343);
  border: 1px solid var(--evidence-edge, #b7dfc9);
  font-size: 11px;
  font-weight: 700;
}
.ark-sem-badge-done {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
  font-size: 11px;
  font-weight: 600;
}
.ark-sem-stage {
  min-width: 0;
}
.ark-sem-card {
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: var(--r-card, 14px);
  padding: 22px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.ark-sem-stage-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 14px;
  flex-wrap: wrap;
}
.ark-sem-head-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.ark-sem-meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.ark-sem-pill-ai {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--ai-core-wash, #eaf5f6);
  color: var(--ai-core-ink, #0b4951);
  border: 1px solid var(--ai-core-edge, #a7d4d9);
  font-size: 12px;
  font-weight: 700;
}
.ark-sem-pill-signal {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--signal-20, #fff4ed);
  color: var(--signal-ink, #a63c0e);
  border: 1px solid var(--signal-edge, #f3c8b2);
  font-size: 12px;
  font-weight: 700;
}
.ark-sem-pill-muted {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
  font-size: 12px;
  font-weight: 600;
}
.ark-sem-stage-title {
  font-size: 19px;
  font-weight: 800;
  line-height: 1.35;
}
.ark-sem-launch-btn {
  min-height: 38px;
  font-size: 13px;
  padding: 0 14px;
}
.ark-sem-ext-link {
  min-height: 38px;
  font-size: 13px;
  padding: 0 12px;
}
.ark-sem-stepper {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.ark-sem-step {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  color: var(--ink-2, #52525b);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.ark-sem-step:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ark-sem-step.is-current {
  background: var(--signal-20, #fff4ed);
  border-color: var(--signal, #c84b15);
  color: var(--signal-ink, #a63c0e);
}
.ark-sem-step.is-done {
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence-edge, #b7dfc9);
  color: var(--evidence-ink, #146343);
}
.ark-sem-step-num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--surface, #ffffff);
  border: 1px solid currentColor;
  font-size: 11px;
  font-weight: 800;
  flex-shrink: 0;
}
.ark-sem-beat-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ark-sem-story-box {
  padding: 16px 18px;
  border-radius: 12px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-sem-label {
  display: block;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--ink-2, #52525b);
  margin-bottom: 6px;
}
.ark-sem-prose {
  font-size: 15px;
  line-height: 1.7;
  color: var(--ink, #18181b);
}
.ark-sem-prompt-callout {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--surface, #ffffff);
  border-left: 3px solid var(--signal, #c84b15);
  font-size: 14px;
}
.ark-sem-opt-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.ark-sem-opt-card {
  text-align: left;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-sem-opt-card.is-selectable {
  cursor: pointer;
  transition: border-color 130ms ease, background-color 130ms ease;
}
.ark-sem-opt-card.is-selectable:hover {
  border-color: var(--rule-2, #cdc5b7);
  background: var(--paper, #faf8f5);
}
.ark-sem-opt-card.is-selected {
  border-color: var(--signal, #c84b15);
  background: var(--signal-20, #fff4ed);
  box-shadow: 0 0 0 1px var(--signal, #c84b15);
}
.ark-sem-opt-head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.ark-sem-opt-letter {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--paper-2, #f3efe8);
  color: var(--ink, #18181b);
  font-size: 12px;
  font-weight: 800;
  flex-shrink: 0;
}
.ark-sem-opt-card.is-selected .ark-sem-opt-letter {
  background: var(--signal, #c84b15);
  color: #ffffff;
}
.ark-sem-opt-label {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
}
.ark-sem-opt-desc {
  font-size: 13px;
  color: var(--ink-2, #52525b);
  line-height: 1.5;
}
.ark-sem-opt-risk {
  font-size: 12px;
  color: var(--caution-ink, #8c5308);
  background: var(--caution-wash, #fef6e7);
  padding: 6px 8px;
  border-radius: 7px;
  line-height: 1.45;
}
.ark-sem-protocol-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--rule, #e6e0d5);
}
.ark-sem-protocol-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px;
  border-radius: 9px;
  background: var(--paper, #faf8f5);
  font-size: 12px;
  color: var(--ink-2, #52525b);
}
.ark-sem-protocol-cell strong {
  color: var(--ink, #18181b);
}
.ark-sem-lock-banner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--caution-wash, #fef6e7);
  border: 1px solid var(--caution-edge, #efd097);
  color: var(--caution-ink, #8c5308);
  font-size: 13px;
}
.ark-sem-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ark-sem-textarea,
.ark-sem-input,
.ark-sem-input-sm {
  width: 100%;
  border: 1px solid var(--rule-2, #cdc5b7);
  border-radius: 10px;
  background: var(--surface, #ffffff);
  padding: 10px 12px;
  font-size: 14px;
  line-height: 1.5;
}
.ark-sem-input-sm {
  padding: 6px 9px;
  font-size: 13px;
  border-radius: 8px;
}
.ark-sem-actions-end {
  display: flex;
  justify-content: flex-end;
}
.ark-sem-actions-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ark-sem-clash-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.ark-sem-muted {
  font-size: 13px;
  color: var(--ink-2, #52525b);
}
.ark-sem-feed {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 360px;
  overflow-y: auto;
  padding: 4px 2px;
}
.ark-sem-bubble {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--rule, #e6e0d5);
  border-left-width: 4px;
  font-size: 14px;
  line-height: 1.6;
}
.ark-sem-bubble.is-learner {
  background: var(--paper-2, #f3efe8);
  border-left-color: var(--ink, #18181b);
}
.ark-sem-bubble-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 5px;
  font-size: 12px;
}
.ark-sem-bubble-tag {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid var(--rule, #e6e0d5);
  font-size: 11px;
  color: var(--ink-2, #52525b);
}
.ark-sem-probes {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ark-sem-probe-list {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.ark-sem-probe-btn {
  text-align: left;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px dashed var(--ai-core-edge, #a7d4d9);
  background: var(--ai-core-wash, #eaf5f6);
  color: var(--ai-core-ink, #0b4951);
  font-size: 12px;
  cursor: pointer;
}
.ark-sem-composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 12px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-sem-target-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.ark-sem-composer-row {
  display: flex;
  gap: 8px;
}
.ark-sem-board-wrap {
  padding-top: 12px;
  border-top: 1px solid var(--rule, #e6e0d5);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ark-sem-board-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ark-sem-board-head h4,
.ark-sem-subhead {
  font-size: 15px;
  font-weight: 800;
}
.ark-sem-board-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.ark-sem-board-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 10px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-sem-board-col-title {
  font-size: 12px;
  font-weight: 800;
  color: var(--ai-core, #0f5c66);
}
.ark-sem-board-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}
.ark-sem-board-items li {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 7px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  font-size: 12px;
  line-height: 1.45;
}
.ark-sem-board-items li.is-guide {
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence-edge, #b7dfc9);
  color: var(--evidence-ink, #146343);
}
.ark-sem-board-empty {
  color: var(--ink-3, #71717a);
  background: transparent !important;
  border: none !important;
  padding: 2px 0 !important;
}
.ark-sem-note-del {
  border: none;
  background: transparent;
  color: var(--ink-3, #71717a);
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
}
.ark-sem-board-add {
  display: flex;
  gap: 6px;
}
.ark-sem-add-btn {
  width: 30px;
  border-radius: 8px;
  border: 1px solid var(--rule-2, #cdc5b7);
  background: var(--surface, #ffffff);
  font-weight: 800;
  cursor: pointer;
  flex-shrink: 0;
}
.ark-sem-revote-banner {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 12px;
  align-items: center;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-sem-revote-choice {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 13px;
}
.ark-sem-revote-arrow {
  font-size: 20px;
  font-weight: 800;
  color: var(--signal, #c84b15);
}
.ark-sem-bayesian-card {
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 14px;
}
.ark-sem-bayesian-card.is-updated {
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence, #1b7f56);
  color: var(--evidence-ink, #146343);
}
.ark-sem-bayesian-card.is-confirmed {
  background: var(--ai-core-wash, #eaf5f6);
  border-color: var(--ai-core-edge, #a7d4d9);
  color: var(--ai-core-ink, #0b4951);
}
.ark-sem-bayesian-badge {
  display: inline-flex;
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--surface, #ffffff);
  border: 1px solid currentColor;
  font-size: 12px;
  font-weight: 800;
}
.ark-sem-protag {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--paper-2, #f3efe8);
}
.ark-sem-protag > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
}
.ark-sem-exhibits {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ark-sem-exhibit-card {
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: 12px;
  overflow: hidden;
  background: var(--surface, #ffffff);
}
.ark-sem-exhibit-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: var(--paper, #faf8f5);
  border-bottom: 1px solid var(--rule, #e6e0d5);
}
.ark-sem-exhibit-head h4 {
  font-size: 14px;
  font-weight: 700;
}
.ark-sem-exhibit-id {
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--ink, #18181b);
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
}
.ark-sem-table-scroll {
  overflow-x: auto;
}
.ark-sem-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.ark-sem-table th,
.ark-sem-table td {
  padding: 9px 12px;
  border-bottom: 1px solid var(--rule, #e6e0d5);
  text-align: left;
}
.ark-sem-table th {
  background: var(--paper, #faf8f5);
  font-weight: 700;
  color: var(--ink-2, #52525b);
}
.ark-sem-table tbody tr:nth-child(even) {
  background: #fdfcfa;
}
.ark-sem-exhibit-takeaway {
  padding: 10px 14px;
  background: var(--ai-core-wash, #eaf5f6);
  color: var(--ai-core-ink, #0b4951);
  font-size: 13px;
}
.ark-sem-decision-box {
  padding: 16px;
  border-radius: 12px;
  background: var(--signal-20, #fff4ed);
  border: 1px solid var(--signal-edge, #f3c8b2);
}
.ark-sem-decision-inputs {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-sem-feedback-box {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--surface, #ffffff);
  border-left: 3px solid var(--evidence, #1b7f56);
  font-size: 13px;
  line-height: 1.6;
}
.ark-sem-sm-btn {
  min-height: 32px;
  padding: 0 11px;
  font-size: 12px;
}
.ark-sem-mentor-box {
  padding-top: 12px;
  border-top: 1px solid var(--rule, #e6e0d5);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ark-sem-mentor-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.ark-sem-mentor-item {
  padding: 12px;
  border-radius: 10px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
  font-size: 13px;
  line-height: 1.55;
}
.ark-sem-mentor-item.is-span {
  grid-column: 1 / -1;
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence-edge, #b7dfc9);
}
.ark-sem-bullet-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-left: 16px;
  list-style: disc;
}
.ark-sem-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--rule, #e6e0d5);
}
.ark-sem-pass-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ark-sem-pass-card {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-sem-pass-card.is-checked {
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence-edge, #b7dfc9);
}
.ark-sem-pass-toggle {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 14px;
  cursor: pointer;
}
.ark-sem-pass-toggle input {
  width: 17px;
  height: 17px;
  accent-color: var(--evidence, #1b7f56);
}
.ark-sem-pass-check {
  font-size: 13px;
  line-height: 1.55;
}
.ark-sem-ablation-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ark-sem-ablation-card {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-sem-ablation-q {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
}
.ark-sem-ablation-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ark-sem-check-hint {
  font-size: 13px;
  color: var(--ai-core-ink, #0b4951);
  background: var(--ai-core-wash, #eaf5f6);
  padding: 4px 10px;
  border-radius: 8px;
}
.ark-sem-adapt-grid,
.ark-sem-repo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.ark-sem-adapt-card {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  line-height: 1.6;
}
.ark-sem-repo-card {
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--evidence-edge, #b7dfc9);
  background: var(--evidence-wash, #edf7f2);
  color: var(--ink, #18181b);
  text-decoration: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}
.ark-sem-repo-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ark-sem-ext-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ark-sem-ext-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  color: var(--ink, #18181b);
  text-decoration: none;
  font-size: 13px;
}
.ark-sem-ext-badge {
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
  border: 1px solid var(--caution-edge, #efd097);
  font-size: 11px;
  font-weight: 700;
}
@media (max-width: 1024px) {
  .ark-sem-layout {
    grid-template-columns: 1fr;
  }
  .ark-sem-rail {
    position: static;
  }
  .ark-sem-list {
    max-height: 280px;
  }
  .ark-sem-board-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 720px) {
  .ark-sem-stepper,
  .ark-sem-opt-grid,
  .ark-sem-protocol-strip,
  .ark-sem-protag,
  .ark-sem-mentor-grid,
  .ark-sem-adapt-grid,
  .ark-sem-repo-grid,
  .ark-sem-board-grid {
    grid-template-columns: 1fr;
  }
  .ark-sem-revote-banner {
    grid-template-columns: 1fr;
  }
}
`;

export default SeminarStudioPage;
