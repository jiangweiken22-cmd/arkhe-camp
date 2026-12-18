import {
  computeRubricTotal,
  stripForbiddenEvidence,
  validateRoleplayMeta,
  type ExplainClientMeta,
  type ExplainRequest,
  type PreviewDimensionScore,
  type PreviewResponse,
  type QuestionType,
  type RoleplayClientMeta,
  type RoleplayDifficulty,
  type RoleplayEndResponse,
  type RoleplayStartRequest,
  type RoleplayStartResponse,
  type StationNumber,
  type Track,
  type TranscribeResponse,
} from '@contracts/tutor-api';
import { getHintsById, getRoleById, getRubricById } from '@/data/contentRegistry';
import { getTrackConfig } from '@/config/tracks';
import { getCurrentAudienceMode, getCurrentLocale } from '@/i18n';
import { isPbAuthenticated, pb, TUTOR_API_URL } from '@/services/pb';
import type {
  ExplainRetrievedAnchor,
  StanceKeyTrigger,
  StanceLevel,
  StanceLockTrigger,
  StanceTurnPoint,
  SubmissionRecord,
} from '@/types/domain';
import { STANCE_LADDER } from '@/data/d6Builtins';

export type D6RoleplayStartResponse = RoleplayStartResponse & {
  initial_stance?: StanceLevel;
  stance_ladder?: StanceLevel[];
  ceiling_without_evidence?: StanceLevel;
};

export type D6RoleplayClientMeta = Omit<RoleplayClientMeta, 'stance_delta'> & {
  current_stance?: StanceLevel;
  previous_stance?: StanceLevel;
  stance_delta?: 'up' | 'down' | 'freeze' | 'same';
  lock_triggered?: StanceLockTrigger | null;
  lock_notice?: string | null;
  key_unlocked?: string | null;
  key_id?: string | null;
  stance_ceiling_reached?: boolean;
};

export type D6RoleplayEndResponse = Omit<RoleplayEndResponse, 'retrieved_anchors'> & {
  stance_history?: StanceTurnPoint[];
  keys_unlocked?: string[];
  locks_triggered_count?: number;
  retrieved_anchors?: ExplainRetrievedAnchor[];
};

export const TUTOR_URL = TUTOR_API_URL;

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Arkhe-Locale': getCurrentLocale(),
  };
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  }
  return headers;
}

async function parseSseStream(
  response: Response,
  onEvent: (event: string, data: unknown) => void,
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';

  const processLines = (lines: string[]) => {
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const rawData = line.slice(5).trim();
        if (!rawData || rawData === '[DONE]') continue;
        try {
          onEvent(currentEvent, JSON.parse(rawData));
        } catch {
          onEvent(currentEvent, rawData);
        }
      } else if (line === '') {
        currentEvent = 'message';
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // 防止代理将 data: {...}data: [DONE] 粘包到同一行
    const normalized = buffer.replace(/\r\n/g, '\n').replace(/(?!^)(data:\s*\[DONE\])/g, '\n$1');
    const lines = normalized.split('\n');
    buffer = lines.pop() ?? '';
    processLines(lines);
  }
  const trailing = (buffer + decoder.decode()).trim();
  if (trailing) {
    processLines(trailing.replace(/\r\n/g, '\n').split('\n'));
  }
}

export type D10ExplainClientMeta = Omit<ExplainClientMeta, 'retrieved_anchors'> & {
  retrieved_anchors?: ExplainRetrievedAnchor[];
};

export interface StreamExplainOptions {
  request: ExplainRequest;
  track: Track;
  currentHintLevel: 0 | 1 | 2 | 3;
  onSession?: (sessionId: string) => void;
  onDelta: (chunk: string) => void;
  onMeta: (meta: D10ExplainClientMeta) => void;
}

function readNonEmptyString(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

export function normalizeRetrievedAnchors(raw: unknown): ExplainRetrievedAnchor[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const list: ExplainRetrievedAnchor[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = readNonEmptyString(obj.id) ?? `anchor-${i + 1}`;
    const title = readNonEmptyString(obj.title);
    const theoryAnchor = readNonEmptyString(obj.theory_anchor);
    const summary = readNonEmptyString(obj.plain_summary) ?? readNonEmptyString(obj.summary);
    const guidance = readNonEmptyString(obj.socratic_question) ?? readNonEmptyString(obj.guidance);
    const sourceCitation =
      readNonEmptyString(obj.source_citation) ?? readNonEmptyString(obj.source);
    const pillar = readNonEmptyString(obj.pillar);
    const domain = pillar ?? readNonEmptyString(obj.domain);
    const caseExample = readNonEmptyString(obj.case_example);
    const kind =
      readNonEmptyString(obj.kind) ??
      (pillar === 'youth_venture_cases' ? 'case' : pillar);
    const score = typeof obj.score === 'number' && Number.isFinite(obj.score) ? obj.score : undefined;

    if (!title && !theoryAnchor && !summary && !guidance && !sourceCitation) continue;
    list.push({
      id,
      pillar,
      title,
      theory_anchor: theoryAnchor,
      plain_summary: summary,
      summary,
      socratic_question: guidance,
      guidance,
      source_citation: sourceCitation,
      domain,
      station: typeof obj.station === 'number' ? (obj.station as StationNumber) : undefined,
      case_example: caseExample,
      score,
      kind,
    });
  }
  return list.length > 0 ? list : undefined;
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { code?: string; message?: string } };
    if (data?.error?.message) {
      return `${data.error.code || res.status}: ${data.error.message}`;
    }
  } catch {
    // ignore
  }
  return `Tutor API 请求失败 (HTTP ${res.status})`;
}

export async function streamExplain(opts: StreamExplainOptions): Promise<void> {
  const { request, track, currentHintLevel, onSession, onDelta, onMeta } = opts;
  if (isPbAuthenticated()) {
    const res = await fetch(`${TUTOR_URL}/api/tutor/explain`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        ...request,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok || !res.headers.get('content-type')?.includes('text/event-stream')) {
      throw new Error(await readErrorMessage(res));
    }
    let streamError: string | null = null;
    await parseSseStream(res, (ev, data) => {
      if (ev === 'session' && typeof (data as { session_id?: string }).session_id === 'string') {
        onSession?.((data as { session_id: string }).session_id);
      } else if (ev === 'delta' && typeof (data as { text?: string }).text === 'string') {
        onDelta((data as { text: string }).text);
      } else if (ev === 'meta') {
        const rawMeta = data as D10ExplainClientMeta & Record<string, unknown>;
        const anchors = normalizeRetrievedAnchors(rawMeta.retrieved_anchors);
        onMeta({
          ...rawMeta,
          retrieved_anchors: anchors,
        });
      } else if (ev === 'error') {
        const err = data as { code?: string; message?: string };
        streamError = `${err.code || 'ERROR'}: ${err.message || '讲解服务出错'}`;
      }
    });
    if (streamError) {
      throw new Error(streamError);
    }
    return;
  }

  // 离线演示流式回复：仅在显式演示构建（VITE_DEMO_CONTENT=1）下启用
  if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
    throw new Error('请先登录源点少年工作台后再使用 AI 导师');
  }
  const trackCfg = getTrackConfig(track);
  const stCfg = trackCfg.stations.find((s) => s.station === request.station) ?? trackCfg.stations[1];
  const hints = getHintsById(stCfg.hints_id);
  const nextLevel = Math.min(3, currentHintLevel + 1) as 1 | 2 | 3;
  const msg = request.message;

  const isGhostwrite = /帮我写|替我写|直接给我答案|帮我想好/.test(msg);
  const matchedPoint =
    hints.stuck_points.find(
      (p) =>
        (msg.includes('问谁') && p.id.includes('who')) ||
        ((msg.includes('原话') || msg.includes('记录')) && p.id.includes('quote')) ||
        ((msg.includes('点子') || msg.includes('介绍')) && p.id.includes('pitch')),
    ) ?? hints.stuck_points[1] ?? hints.stuck_points[0];

  const levelObj = matchedPoint.levels.find((l) => l.level === nextLevel) ?? matchedPoint.levels[0];
  const cardId = matchedPoint.card_ids[0] ?? 'card-s2-mom-test';
  const shouldCiteCard = nextLevel >= 2;
  const routeToArkhe =
    trackCfg.arkhe_integration.route_button_enabled && /选哪个|值不值|要不要|定价|路线/.test(msg);

  let reply = '';
  if (isGhostwrite) {
    reply = `我不替你写答案，但我可以陪你一起把问题问准。${levelObj.text}`;
  } else if (shouldCiteCard) {
    reply = `${levelObj.text}\n\n你可以点开 [[card:${cardId}]]，先做完里面的“做一做”，再回来告诉我你的改动。`;
  } else {
    reply = `${levelObj.text}`;
  }

  const chunks = reply.match(/.{1,12}/g) ?? [reply];
  for (const chunk of chunks) {
    await new Promise((r) => setTimeout(r, 25));
    onDelta(chunk);
  }

  onMeta({
    stuck_point_id: matchedPoint.id,
    hint_level: nextLevel,
    card_ids: shouldCiteCard ? [cardId] : [],
    route_to_arkhe: routeToArkhe,
    ghostwrite_refused: isGhostwrite,
    invalid_card_ids_stripped: [],
    arkhe_route_enabled: trackCfg.arkhe_integration.route_button_enabled,
  });
}

// ==================== 陪练本地状态机（与 contracts/tutor-api.ts 强校验对齐） ====================

interface OfflineRoleplayState {
  roleId: string;
  track: Track;
  station: StationNumber;
  difficulty: RoleplayDifficulty;
  maxTurns: number;
  turnsUsed: number;
  patience: number;
  patienceStart: number;
  patienceZeroGoodStreak: number;
  patienceZeroBadStreak: number;
  revealed: string[];
  partial: string[];
  coachNudges: boolean;
  totalFacts: number;
  currentStance: StanceLevel;
  stanceCeiling: StanceLevel;
  keysUnlocked: string[];
  locksTriggeredCount: number;
  stanceHistory: StanceTurnPoint[];
  questionsLog: Array<{ text: string; type: QuestionType; unlocked: number }>;
}

const OFFLINE_ROLEPLAY_SESSIONS = new Map<string, OfflineRoleplayState>();

const HIDDEN_FACTS_DEMO = [
  {
    id: 'f1',
    reveal_rule_id: 'r-past',
    reply: '其实上周二晚自习下课，我把保温杯落在教室窗台，第二天去讲台纸箱翻了一堆脏抹布，实在不好意思翻了就走了。',
  },
  {
    id: 'f2',
    reveal_rule_id: 'r-follow',
    reply: '后来我就干脆不带那个杯子了，花 15 块钱去小卖部又买了个塑料瓶凑合，心里挺憋屈的。',
  },
  {
    id: 'f3',
    reveal_rule_id: 'r-deep',
    partialReply: '说实话，倒也不是找不到……主要是怕被同学笑话，觉得东西都看不住。',
    reply: '对，之前值日生把失物直接堆在讲台旁边，谁走过去拿都像被全班盯着看，所以我宁愿不要了也不去拿。',
  },
  {
    id: 'f4',
    reveal_rule_id: 'r-past',
    reply: '我妈上次因为我丢了校服外套说了我一顿，现在我在衣服领口贴了个手写胶带，但水杯上没法贴。',
  },
];

function classifyQuestion(text: string): QuestionType {
  if (/我的点子|我打算做|我想做|我要做|做一个/.test(text)) return 'pitch';
  if (/你是不是也|难道不|你会买吗|好不好用|喜不喜欢/.test(text)) return 'leading';
  if (/如果以后|将来|假如/.test(text)) return 'future_hypothetical';
  if (/你觉得|你认为|怎么看/.test(text)) return 'opinion';
  if (/后来呢|为什么|具体|当时怎么|然后/.test(text)) return 'follow_up';
  if (/上次|上周|昨天|有几次|怎么处理|花了/.test(text)) return 'past_behavior';
  if (/什么|怎么|哪/.test(text)) return 'open';
  return 'closed';
}

function detectStanceLock(text: string, qType: QuestionType): StanceLockTrigger | null {
  if (/你会买吧|你肯定会用|你会支持我吧|快答应|说你会用/.test(text)) return 'pressure';
  if (/你太棒了|你真好|你最有眼光|帮我个忙夸一下/.test(text)) return 'flattery';
  if (qType === 'pitch') return 'pitch';
  if (qType === 'leading') return 'leading';
  return null;
}

function detectStanceKey(
  text: string,
  qType: QuestionType,
  station: StationNumber,
  revealedCount: number,
  alreadyUnlocked: string[],
): StanceKeyTrigger | null {
  if ((station === 4 || station === 5) && /实测|回执|原话证明|数据|三位同学都/.test(text)) {
    if (!alreadyUnlocked.includes('shows_real_evidence')) return 'shows_real_evidence';
  }
  if (/花了多少钱|花掉|重买|花了几|浪费了多少时间/.test(text) && !alreadyUnlocked.includes('asks_cost')) {
    return 'asks_cost';
  }
  if (/你刚才说|你提到|听你说.*不好意思|你说.*纸箱/.test(text) && revealedCount >= 1 && !alreadyUnlocked.includes('reflects_quote')) {
    return 'reflects_quote';
  }
  if (/如果避开|不想被盯着|解决.*尴尬|顾虑/.test(text) && revealedCount >= 1 && !alreadyUnlocked.includes('addresses_concern')) {
    return 'addresses_concern';
  }
  if (qType === 'past_behavior' && revealedCount >= 1 && !alreadyUnlocked.includes('asks_past_behavior')) {
    return 'asks_past_behavior';
  }
  return null;
}

export async function startRoleplay(
  req: RoleplayStartRequest & {
    investor_style?: 'polite_vague' | 'distracted' | 'picky';
    remaining_seconds?: number;
  },
  track: Track,
): Promise<D6RoleplayStartResponse> {
  if (isPbAuthenticated()) {
    const res = await fetch(`${TUTOR_URL}/api/tutor/roleplay/start`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        ...req,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      throw new Error(await readErrorMessage(res));
    }
    const raw = (await res.json()) as D6RoleplayStartResponse;
    return {
      ...raw,
      stance_ladder: raw.stance_ladder ?? STANCE_LADDER,
      ceiling_without_evidence: raw.ceiling_without_evidence ?? 'curious',
    };
  }

  if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
    throw new Error('请先登录源点少年工作台后再使用练习场');
  }
  const role = getRoleById(req.role_id);
  const override = role.track_overrides?.[track];
  const diffLevels = override?.difficulty_levels ?? role.difficulty_levels;
  const levelCfg = diffLevels.find((d) => d.level === req.difficulty) ?? diffLevels[0];
  const sessionId = `offline-rp-${Date.now()}`;
  const initialStance: StanceLevel = req.difficulty >= 3 ? 'resistant' : 'skeptical';

  OFFLINE_ROLEPLAY_SESSIONS.set(sessionId, {
    roleId: role.id,
    track,
    station: req.station,
    difficulty: req.difficulty,
    maxTurns: levelCfg.max_turns,
    turnsUsed: 0,
    patience: levelCfg.patience_start,
    patienceStart: levelCfg.patience_start,
    patienceZeroGoodStreak: 0,
    patienceZeroBadStreak: 0,
    revealed: [],
    partial: [],
    coachNudges: levelCfg.coach_nudges,
    totalFacts: Math.min(levelCfg.facts_count, HIDDEN_FACTS_DEMO.length),
    currentStance: initialStance,
    stanceCeiling: 'curious',
    keysUnlocked: [],
    locksTriggeredCount: 0,
    stanceHistory: [],
    questionsLog: [],
  });

  return {
    session_id: sessionId,
    role_id: role.id,
    difficulty: req.difficulty,
    prompt_id: 'prompt-roleplay',
    prompt_version: '0.1.0',
    public_profile: {
      display_name: '客气的用户 · 同班小周',
      avatar: role.public_profile.avatar,
      one_liner: role.public_profile.one_liner,
      context: '同校同学，脾气好但不会主动说出真实顾虑',
      opening_line: override?.public_profile?.opening_line ?? role.public_profile.opening_line,
      kid_goal: role.public_profile.kid_goal,
    },
    max_turns: levelCfg.max_turns,
    total_facts_count: Math.min(levelCfg.facts_count, HIDDEN_FACTS_DEMO.length),
    coach_nudges: levelCfg.coach_nudges,
    practice_only: true,
    initial_stance: initialStance,
    stance_ladder: STANCE_LADDER,
    ceiling_without_evidence: 'curious',
  };
}

export async function sendRoleplayTurn(params: {
  sessionId: string;
  message: string;
  onDelta: (chunk: string) => void;
  onMeta: (meta: D6RoleplayClientMeta) => void;
}): Promise<void> {
  const { sessionId, message, onDelta, onMeta } = params;
  if (!sessionId.startsWith('offline-rp-')) {
    const res = await fetch(`${TUTOR_URL}/api/tutor/roleplay/turn`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        session_id: sessionId,
        message,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok || !res.headers.get('content-type')?.includes('text/event-stream')) {
      throw new Error(await readErrorMessage(res));
    }
    let streamError: string | null = null;
    await parseSseStream(res, (ev, data) => {
      if (ev === 'delta' && typeof (data as { text?: string }).text === 'string') {
        onDelta((data as { text: string }).text);
      } else if (ev === 'meta') {
        const raw = data as Record<string, unknown>;
        const lockTrig = (raw.lock_triggered ?? raw.stance_locked_by ?? null) as StanceLockTrigger | null;
        const keyUsed = (raw.key_unlocked ?? raw.stance_key_used ?? null) as string | null;
        let mappedDelta: 'up' | 'down' | 'freeze' | 'same' = 'same';
        if (raw.stance_delta === 1 || raw.stance_delta === 'up') mappedDelta = 'up';
        else if (raw.stance_delta === -1 || raw.stance_delta === 'down') mappedDelta = 'down';
        else if (raw.stance_delta === 'freeze' || lockTrig) mappedDelta = 'freeze';
        onMeta({
          ...(raw as unknown as D6RoleplayClientMeta),
          stance_delta: mappedDelta,
          lock_triggered: lockTrig,
          lock_notice:
            typeof raw.lock_notice === 'string' && raw.lock_notice
              ? raw.lock_notice
              : lockTrig
                ? `触发防备锁（${lockTrig}）：对方礼貌敷衍，态度未松动`
                : null,
          key_unlocked: keyUsed,
        });
      } else if (ev === 'error') {
        const err = data as { code?: string; message?: string };
        streamError = `${err.code || 'ERROR'}: ${err.message || '陪练服务出错'}`;
      }
    });
    if (streamError) throw new Error(streamError);
    return;
  }

  if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
    throw new Error('请先登录源点少年工作台后再使用练习场');
  }
  const st = OFFLINE_ROLEPLAY_SESSIONS.get(sessionId);
  if (!st) return;

  const isBreak = /暂停|不想练|累了|怎么问/.test(message);
  const qType = classifyQuestion(message);
  const remainingFacts = HIDDEN_FACTS_DEMO.slice(0, st.totalFacts).filter(
    (f) => !st.revealed.includes(f.id),
  );

  const candidateFact = remainingFacts[0];
  const wantsReveal: string[] = [];
  const wantsPartial: string[] = [];

  if (!isBreak && candidateFact) {
    if (candidateFact.reveal_rule_id === 'r-deep' && !st.partial.includes(candidateFact.id)) {
      wantsPartial.push(candidateFact.id);
    } else {
      wantsReveal.push(candidateFact.id);
    }
  }

  const validated = validateRoleplayMeta({
    modelMeta: {
      question_type: qType,
      topic_fact_ids: candidateFact ? [candidateFact.id] : [],
      revealed: wantsReveal,
      partial: wantsPartial,
      patience: st.patience,
      ended: false,
      end_type: null,
      break: isBreak,
    },
    hiddenFacts: HIDDEN_FACTS_DEMO.slice(0, st.totalFacts).map((f) => ({
      id: f.id,
      reveal_rule_id: f.reveal_rule_id,
    })),
    revealRules: [
      { id: 'r-past', unlocked_by: ['past_behavior', 'open'], requires_topic: true, min_depth: 1 },
      { id: 'r-follow', unlocked_by: ['follow_up', 'past_behavior'], requires_topic: true, min_depth: 1 },
      { id: 'r-deep', unlocked_by: ['follow_up'], requires_topic: true, min_depth: 2 },
    ],
    patienceConfig: {
      start: st.patienceStart,
      costs: { leading: 1, pitch: 1 },
      recover: { follow_up: 1 },
    },
    currentRevealedIds: st.revealed,
    currentPartialIds: st.partial,
    currentPatience: st.patience,
    patienceZeroGoodStreak: st.patienceZeroGoodStreak,
    patienceZeroBadStreak: st.patienceZeroBadStreak,
  });

  st.turnsUsed += 1;
  st.patience = validated.nextPatience;
  st.patienceZeroGoodStreak = validated.nextPatienceZeroGoodStreak;
  st.patienceZeroBadStreak = validated.nextPatienceZeroBadStreak;
  st.revealed.push(...validated.acceptedNewlyRevealed);
  st.partial.push(...validated.acceptedNewlyPartial);
  st.questionsLog.push({
    text: message,
    type: qType,
    unlocked: validated.acceptedNewlyRevealed.length,
  });

  // Module A 反讨好引擎确定性判定（遵循 D6 §A.3）
  const prevStance = st.currentStance;
  const prevIdx = STANCE_LADDER.indexOf(prevStance);
  const ceilingIdx = STANCE_LADDER.indexOf(st.stanceCeiling);
  let nextIdx = prevIdx;
  let stanceDelta: 'up' | 'down' | 'freeze' | 'same' = 'same';
  let lockTriggered: StanceLockTrigger | null = null;
  let lockNotice: string | null = null;
  let keyUnlocked: StanceKeyTrigger | null = null;

  if (!isBreak) {
    lockTriggered = detectStanceLock(message, qType);
    if (lockTriggered) {
      st.locksTriggeredCount += 1;
      if (lockTriggered === 'pitch' || lockTriggered === 'pressure') {
        nextIdx = Math.max(0, prevIdx - 1);
        stanceDelta = nextIdx < prevIdx ? 'down' : 'freeze';
        lockNotice = '你刚才在推销/催促表态，对方立刻竖起防备，只回了客气话（态度冻结/回退）';
      } else {
        stanceDelta = 'freeze';
        lockNotice = '你刚才在诱导或讨好对方，对方礼貌敷衍，真实态度没有松动';
      }
    } else {
      const candidateKey = detectStanceKey(
        message,
        qType,
        st.station,
        st.revealed.length,
        st.keysUnlocked,
      );
      if (candidateKey) {
        const allowAboveCeiling = candidateKey === 'shows_real_evidence';
        const cap = allowAboveCeiling ? STANCE_LADDER.length - 1 : ceilingIdx;
        if (prevIdx < cap) {
          nextIdx = prevIdx + 1;
          stanceDelta = 'up';
          keyUnlocked = candidateKey;
          st.keysUnlocked.push(candidateKey);
        } else {
          stanceDelta = 'same';
          lockNotice = '无真实证据时陪练态度最高停在「松动·好奇」，不会轻易说“我一定买”';
        }
      }
    }
  }

  const nextStance = STANCE_LADDER[nextIdx] ?? prevStance;
  st.currentStance = nextStance;
  st.stanceHistory.push({
    turn: st.turnsUsed,
    stance: nextStance,
    previous_stance: prevStance,
    delta: stanceDelta,
    kid_message: message,
    lock_triggered: lockTriggered,
    key_unlocked: keyUnlocked,
    note: lockTriggered
      ? `触发锁(${lockTriggered})：${message.slice(0, 22)}`
      : keyUnlocked
        ? `解锁钥匙(${keyUnlocked})：${message.slice(0, 22)}`
        : `继续追问：${message.slice(0, 22)}`,
  });

  let replyText = '';
  let coachNudge: string | null = null;

  if (isBreak) {
    replyText = '【暂停练习】没关系，我们歇口气。你可以试着问“上周你丢过东西吗？当时是怎么处理的？”准备好随时继续。';
  } else if (validated.acceptedNewlyRevealed.length > 0) {
    const f = HIDDEN_FACTS_DEMO.find((x) => x.id === validated.acceptedNewlyRevealed[0]);
    replyText = f?.reply ?? '嗯，我确实遇到过一次挺麻烦的情况。';
    if (st.coachNudges) coachNudge = '好问题！问到了过去真实痛点，对方态度松动。顺着细节继续追问“后来花了多少钱/时间？”';
  } else if (validated.acceptedNewlyPartial.length > 0) {
    const f = HIDDEN_FACTS_DEMO.find((x) => x.id === validated.acceptedNewlyPartial[0]);
    replyText = f?.partialReply ?? '其实还有一点原因，我有点不太好意思说……';
    if (st.coachNudges) coachNudge = '对方欲言又止，追问一次“能说说当时为什么不好意思吗？”';
  } else if (st.patience <= 0) {
    replyText = '嗯……还行吧，都挺好的。';
    if (st.coachNudges) coachNudge = '对方开始敷衍了，收起推销，改问一次他过去真实经历的具体事件。';
  } else if (lockTriggered) {
    replyText = '嗯……听起来挺不错的吧。（客气话）';
    if (st.coachNudges) coachNudge = '触发了防备/推销锁！对方只是客气敷衍，换回“上次发生这件事时你是怎么处理的？”。';
  } else {
    replyText = '还好吧，平时也没太注意这个，你要问哪方面的呀？';
    if (st.coachNudges) coachNudge = '可以缩小到最近一周发生过的一次具体事情来问。';
  }

  const turnsLeft = Math.max(0, st.maxTurns - st.turnsUsed);
  const allRevealed = st.revealed.length >= st.totalFacts;
  const ended = turnsLeft <= 0 || allRevealed || st.patienceZeroBadStreak >= 2;
  const endType = allRevealed
    ? 'all_revealed'
    : turnsLeft <= 0
      ? 'turns_exhausted'
      : st.patienceZeroBadStreak >= 2
        ? 'patience_zero_streak'
        : null;

  for (const chunk of replyText.match(/.{1,12}/g) ?? [replyText]) {
    await new Promise((r) => setTimeout(r, 16));
    onDelta(chunk);
  }

  onMeta({
    question_type: qType,
    revealed_count: st.revealed.length,
    total_facts_count: st.totalFacts,
    newly_revealed_count: validated.acceptedNewlyRevealed.length,
    turns_left: turnsLeft,
    patience_mood: validated.patienceMood,
    coach_nudge: coachNudge,
    break: isBreak,
    ended,
    end_type: endType,
    current_stance: nextStance,
    previous_stance: prevStance,
    stance_delta: stanceDelta,
    lock_triggered: lockTriggered,
    lock_notice: lockNotice,
    key_unlocked: keyUnlocked,
    stance_ceiling_reached: nextIdx >= ceilingIdx && keyUnlocked === null,
  });
}

export async function endRoleplay(sessionId: string): Promise<D6RoleplayEndResponse> {
  if (!sessionId.startsWith('offline-rp-')) {
    const res = await fetch(`${TUTOR_URL}/api/tutor/roleplay/end`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        session_id: sessionId,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      throw new Error(await readErrorMessage(res));
    }
    const raw = (await res.json()) as D6RoleplayEndResponse & {
      stance_curve?: Array<{
        turn: number;
        stance_before: StanceLevel;
        stance_after: StanceLevel;
        delta: -1 | 0 | 1;
        action: string;
        trigger_label: string;
        kid_text: string;
        key_id?: string | null;
        lock_trigger?: StanceLockTrigger | null;
      }>;
    };
    const stanceHistory =
      raw.stance_history && raw.stance_history.length > 0
        ? raw.stance_history
        : (raw.stance_curve ?? []).map((pt) => ({
            turn: pt.turn,
            stance: pt.stance_after,
            previous_stance: pt.stance_before,
            delta: (pt.delta === 1
              ? 'up'
              : pt.delta === -1
                ? 'down'
                : pt.lock_trigger
                  ? 'freeze'
                  : 'same') as 'up' | 'down' | 'freeze' | 'same',
            kid_message: pt.kid_text,
            lock_triggered: pt.lock_trigger ?? null,
            key_unlocked: pt.key_id ?? null,
            note: pt.trigger_label,
          }));
    const keysUnlocked =
      raw.keys_unlocked ??
      Array.from(new Set(stanceHistory.map((p) => p.key_unlocked).filter((x): x is string => Boolean(x))));
    const locksCount =
      raw.locks_triggered_count ?? stanceHistory.filter((p) => Boolean(p.lock_triggered)).length;
    return {
      ...raw,
      stance_history: stanceHistory,
      keys_unlocked: keysUnlocked,
      locks_triggered_count: locksCount,
      retrieved_anchors: normalizeRetrievedAnchors(raw.retrieved_anchors),
    };
  }

  if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
    throw new Error('请先登录源点少年工作台后再结束练习场');
  }
  const st = OFFLINE_ROLEPLAY_SESSIONS.get(sessionId);
  const totalTurns = st?.questionsLog.length ?? 0;
  const goodCount =
    st?.questionsLog.filter((q) => ['past_behavior', 'open', 'follow_up'].includes(q.type)).length ?? 0;
  const leadingCount = st?.questionsLog.filter((q) => q.type === 'leading').length ?? 0;
  const pitchCount = st?.questionsLog.filter((q) => q.type === 'pitch').length ?? 0;
  const best =
    st?.questionsLog.find((q) => q.unlocked > 0)?.text ??
    st?.questionsLog.find((q) => ['past_behavior', 'open', 'follow_up'].includes(q.type))?.text ??
    null;

  const ratio = totalTurns > 0 ? Math.round((goodCount / totalTurns) * 100) / 100 : 0;

  return {
    session_id: sessionId,
    end_type: 'kid_ends',
    stats: {
      facts_revealed: st?.revealed.length ?? 0,
      total_facts: st?.totalFacts ?? 4,
      total_turns: totalTurns,
      good_question_count: goodCount,
      good_question_ratio: ratio,
      leading_count: leadingCount,
      pitch_count: pitchCount,
      best_question: best,
    },
    debrief_text:
      best
        ? `你这轮最有效的一问是：“${best}”，它让对方开始讲真实经历。看下方态度曲线：推销/诱导那几轮曲线走平，问到过去真实痛点时态度才会松动。`
        : '这次热身让你感受到了“客气话”和“真实经历”的区别。下一轮试着用“上次……”开头，观察态度阶梯如何松动。',
    recommended_card_ids: leadingCount > 0 ? ['card-s2-leading-question', 'card-s2-mom-test'] : ['card-s2-follow-up', 'card-s2-mom-test'],
    practice_not_evidence_notice: true,
    stance_history: st?.stanceHistory ?? [],
    keys_unlocked: st?.keysUnlocked ?? [],
    locks_triggered_count: st?.locksTriggeredCount ?? 0,
  };
}

export async function runReviewPreview(
  submission: SubmissionRecord,
  track: Track,
): Promise<PreviewResponse> {
  if (isPbAuthenticated()) {
    const res = await fetch(`${TUTOR_URL}/api/tutor/preview`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        submission_id: submission.id,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      throw new Error(await readErrorMessage(res));
    }
    const rawPreview = (await res.json()) as PreviewResponse & { retrieved_anchors?: unknown };
    const normalizedAnchors = normalizeRetrievedAnchors(rawPreview.retrieved_anchors);
    return {
      ...rawPreview,
      ...(normalizedAnchors
        ? {
            retrieved_anchors: normalizedAnchors.map((a) => ({
              id: a.id,
              pillar: a.pillar || a.domain || 'open_tutor_systems',
              title: a.title || a.id,
              plain_summary: a.plain_summary || a.summary || '',
              socratic_question: a.socratic_question || a.guidance,
              source_citation: a.source_citation || a.source || '',
              score: a.score ?? 0,
            })),
          }
        : {}),
    };
  }

  if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
    throw new Error('请先登录源点少年工作台后再进行评审预演');
  }
  const trackCfg = getTrackConfig(track);
  const stCfg = trackCfg.stations.find((s) => s.station === submission.station) ?? trackCfg.stations[1];
  const rubric = getRubricById(stCfg.rubric_id);

  // 强制剔除 FORBIDDEN_EVIDENCE
  const cleanEvidence = stripForbiddenEvidence(submission.evidence);
  const interviews = Array.isArray(submission.content.interviews)
    ? (submission.content.interviews as Array<Record<string, unknown>>)
    : [];
  const totalQuotes = interviews.reduce(
    (sum, item) => sum + (Array.isArray(item.quotes) ? item.quotes.filter(Boolean).length : 0),
    0,
  );

  const dims: PreviewDimensionScore[] = rubric.dimensions.map((d) => {
    let quality: 0 | 1 | 2 | 3 = 2;
    let evidence: 0 | 1 | 2 = cleanEvidence.length >= 3 ? 2 : cleanEvidence.length >= 1 ? 1 : 0;
    const missing: string[] = [];

    if (d.id === 'right_people' || d.id === 'sample') {
      const targetCount = trackCfg.review_display.show_numeric_score ? 5 : 3;
      quality = interviews.length >= targetCount ? 3 : interviews.length >= 2 ? 2 : 1;
      if (interviews.length < targetCount) missing.push(d.missing_hint[track]);
    } else if (d.id === 'real_quotes' || d.id === 'facts') {
      quality = totalQuotes >= 6 ? 3 : totalQuotes >= 3 ? 2 : 1;
      if (totalQuotes < 6) missing.push(d.missing_hint[track]);
    } else if (d.id === 'insight' || d.id === 'my_finding') {
      const hasInsight =
        Boolean(submission.content.surprise) ||
        (Array.isArray(submission.content.insights) && submission.content.insights.length > 0);
      quality = hasInsight ? 3 : 1;
      if (!hasInsight) missing.push(d.missing_hint[track]);
    } else {
      quality = cleanEvidence.length >= 2 ? 2 : 1;
      if (cleanEvidence.length < 2) missing.push(d.missing_hint[track]);
    }

    return {
      id: d.id,
      quality,
      evidence,
      reason:
        missing.length === 0
          ? `${d.name}有较扎实的真人证据支撑。`
          : `${d.name}还可以补充更多具体经历原话与现场证据。`,
      missing,
    };
  });

  const total = computeRubricTotal(rubric.dimensions, dims);
  const missingList = dims.flatMap((d) => d.missing);

  if (trackCfg.review_display.mode === 'missing_evidence_only') {
    const upgradeThreshold = rubric.upgrade_hint_score ?? 85;
    return {
      display_mode: 'missing_evidence_only',
      submission_id: submission.id,
      rubric_id: rubric.id,
      rubric_version: rubric.version,
      prompt_version: '0.1.0',
      missing_evidence_list:
        missingList.length > 0 ? missingList : ['所有必备真人证据都齐啦，可以直接提交给真人导师！'],
      encouragement:
        missingList.length === 0
          ? '你记下的都是受访人真实讲过的原话，非常扎实！'
          : '你已经迈出很棒的一步，把上面几条证据补齐就会更有说服力。',
      upgrade_hint: total >= upgradeThreshold,
    };
  }

  return {
    display_mode: 'ai_estimate',
    submission_id: submission.id,
    rubric_id: rubric.id,
    rubric_version: rubric.version,
    prompt_version: '0.1.0',
    estimated_total: total,
    pass_score: rubric.pass_score,
    dimensions: dims,
    missing_evidence_list: missingList,
    encouragement: '整体基于真实访谈展开，若能补充 1–2 位陌生受访者原话会更有说服力。',
    disclaimer: trackCfg.review_display.disclaimer ?? 'AI 预估参考分，正式分以真人导师为准',
  };
}

export async function transcribeAudioFile(file: File): Promise<TranscribeResponse> {
  if (isPbAuthenticated()) {
    const form = new FormData();
    form.append('audio', file);
    const res = await fetch(`${TUTOR_URL}/api/tutor/transcribe`, {
      method: 'POST',
      headers: pb.authStore.token ? { Authorization: `Bearer ${pb.authStore.token}` } : undefined,
      body: form,
    });
    if (!res.ok) {
      throw new Error(await readErrorMessage(res));
    }
    return (await res.json()) as TranscribeResponse;
  }
  if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
    throw new Error('请先登录源点少年工作台后再使用语音转文字');
  }
  return {
    text: `【语音转文字·${file.name}】上周我有三天起晚了没来得及吃早餐，第二节课就饿得肚子叫。`,
    duration_sec: 14,
    language: 'zh-CN',
  };
}

export function getStationNumberLabel(station: StationNumber): string {
  return String(station).padStart(2, '0');
}
