import type { StationNumber } from '@contracts/tutor-api';
import { getCurrentAudienceMode, getCurrentLocale } from '@/i18n';
import { isPbAuthenticated, pb, saveBuildToPb, TUTOR_API_URL } from '@/services/pb';
import { computePredictionScore } from '@/utils/predictionMath';
import { validateSandboxHtml } from '@/data/d6Builtins';
import type {
  BuildVersionRecord,
  EvidenceReceiptRecord,
  ExamCaseItem,
  PanelCalibrateRequest,
  PanelCalibrateResponse,
  PanelSimulateRequest,
  PanelSimulateResponse,
  PredictionActualItem,
  PredictionItem,
  PredictionRecord,
  PromptBlocks,
  PublicReceiptView,
  RealPersonTwin,
  RsiHarvestResponse,
  RsiTelemetrySummary,
  SimulatedConsumerReaction,
  StanceLevel,
  ToolCardSpec,
  TwinChatMessage,
} from '@/types/domain';

const RECEIPTS_STORAGE_KEY = 'yuandian:d6:receipts:v1';
const TWINS_STORAGE_KEY = 'yuandian:d6:twins:v1';
const PREDICTIONS_STORAGE_KEY = 'yuandian:d6:predictions:v1';
const BUILDS_STORAGE_KEY = 'yuandian:d6:builds:v1';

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

function readJsonStore<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStore<T>(key: string, val: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // 隐私模式或存储满时仅保留内存态
  }
}

// ==================== Module B: 受访者 72h 一次性二维码回执 ====================

type LocalReceiptStore = Record<string, PublicReceiptView>;

const DEMO_FALLBACK_RECEIPT: PublicReceiptView = {
  token: 'demo-receipt-u1',
  status: 'pending',
  kid_name: '林小满',
  project_title: '班级失物招领角',
  project_vision: '让每一件落在教室里的水杯和外套，都能不用不好意思地回到主人手里。',
  evidence_summary: '第 02 站 · 理解用户真实访谈确认',
  original_quote: '上周二我把保温杯忘在窗台，第二天看到它在讲台纸箱最底下，旁边全是黑板擦灰，我就没好意思拿。',
  speaker_label: 'U1 · 初二走读生',
  expires_at: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
};

export async function createReceiptInvite(params: {
  evidenceId: string;
  submissionId: string;
  projectId: string;
  kidName: string;
  projectTitle: string;
  projectVision: string;
  originalQuote: string;
  speakerLabel: string;
}): Promise<EvidenceReceiptRecord> {
  if (isPbAuthenticated()) {
    const res = await fetch(`${TUTOR_API_URL}/receipts`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        evidence_id: params.evidenceId,
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`生成受访者回执失败 (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as {
      receipt_id?: string;
      id?: string;
      token: string;
      public_path?: string;
      receipt_url?: string;
      expires_at: string;
      status?: EvidenceReceiptRecord['status'];
    };
    const token = data.token;
    const url =
      data.receipt_url ||
      `${window.location.origin}${data.public_path || `/receipt/${encodeURIComponent(token)}`}`;
    return {
      id: data.receipt_id || data.id || `rcpt-${Date.now()}`,
      evidence_id: params.evidenceId,
      token,
      receipt_url: url,
      expires_at: data.expires_at,
      status: data.status || 'pending',
    };
  }

  // 演示 / 后端暂未启用回执路由时的本地 72h 一次性回执存储（使 /receipt/:token 完整可走通）
  const token = `rcpt_${params.evidenceId.replace(/[^a-zA-Z0-9_-]/g, '')}_${Math.random().toString(36).slice(2, 8)}`;
  const expiresAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
  const receiptUrl = `${window.location.origin}/receipt/${encodeURIComponent(token)}`;

  const store = readJsonStore<LocalReceiptStore>(RECEIPTS_STORAGE_KEY, {});
  store[token] = {
    token,
    status: 'pending',
    kid_name: params.kidName,
    project_title: params.projectTitle,
    project_vision: params.projectVision,
    evidence_summary: '真实访谈 / 试用记录确认',
    original_quote: params.originalQuote,
    speaker_label: params.speakerLabel,
    expires_at: expiresAt,
  };
  writeJsonStore(RECEIPTS_STORAGE_KEY, store);

  return {
    id: `rcpt-${Date.now()}`,
    evidence_id: params.evidenceId,
    token,
    receipt_url: receiptUrl,
    expires_at: expiresAt,
    status: 'pending',
  };
}

function isLocalDemoToken(token: string): boolean {
  const store = readJsonStore<LocalReceiptStore>(RECEIPTS_STORAGE_KEY, {});
  if (token in store) return true;
  return /^(demo|expired|used|rcpt_)/.test(token);
}

function normalizePublicReceipt(token: string, raw: Record<string, unknown>): PublicReceiptView {
  return {
    token: String(raw.token || token),
    status: String(raw.status || 'pending') as PublicReceiptView['status'],
    kid_name: String(raw.kid_name || '同学'),
    project_title: String(raw.project_title || '源点少年调研项目'),
    project_vision: String(
      raw.project_vision || '从真实生活烦恼出发，用真人原话与动手实验打磨作品。',
    ),
    evidence_summary: String(raw.evidence_summary || '真实访谈 / 试用记录确认'),
    original_quote: String(raw.original_quote ?? raw.quoted_text ?? ''),
    speaker_label: String(raw.speaker_label ?? raw.speaker ?? '受访者'),
    expires_at: String(raw.expires_at || new Date(Date.now() + 72 * 3600 * 1000).toISOString()),
    respondent_quote: raw.respondent_quote ? String(raw.respondent_quote) : undefined,
    want_score: typeof raw.want_score === 'number' && raw.want_score > 0 ? raw.want_score : null,
    confirmed_at: raw.confirmed_at ? String(raw.confirmed_at) : undefined,
  };
}

export async function fetchPublicReceipt(token: string): Promise<PublicReceiptView> {
  // 真实远端令牌直接请求导师服务公开接口（无需登录）；本地演示令牌走本地存储
  if (!isLocalDemoToken(token)) {
    const res = await fetch(`${TUTOR_API_URL}/receipts/${encodeURIComponent(token)}`);
    if (res.ok) {
      const data = (await res.json()) as Record<string, unknown>;
      return normalizePublicReceipt(token, data);
    }
    if (res.status === 410) {
      return {
        ...DEMO_FALLBACK_RECEIPT,
        token,
        status: 'expired',
        expires_at: new Date(Date.now() - 3600 * 1000).toISOString(),
      };
    }
    const errData = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(errData?.error?.message || `无法加载回执链接 (HTTP ${res.status})`);
  }

  const store = readJsonStore<LocalReceiptStore>(RECEIPTS_STORAGE_KEY, {});
  if (store[token]) {
    const rec = store[token];
    if (rec.status === 'pending' && Date.parse(rec.expires_at) < Date.now()) {
      rec.status = 'expired';
      writeJsonStore(RECEIPTS_STORAGE_KEY, store);
    }
    return rec;
  }

  if (token === 'expired' || token.includes('expired')) {
    return {
      ...DEMO_FALLBACK_RECEIPT,
      token,
      status: 'expired',
      expires_at: new Date(Date.now() - 3600 * 1000).toISOString(),
    };
  }
  if (token === 'used' || token.includes('confirmed')) {
    return {
      ...DEMO_FALLBACK_RECEIPT,
      token,
      status: 'confirmed',
      respondent_quote: '确实聊过，走廊挂钩比讲台脏纸箱好太多了。',
      want_score: 4,
      confirmed_at: new Date().toISOString(),
    };
  }

  return { ...DEMO_FALLBACK_RECEIPT, token };
}

export async function submitPublicReceipt(
  token: string,
  payload: {
    confirmed: boolean;
    respondent_quote?: string;
    want_score?: number | null;
  },
): Promise<PublicReceiptView> {
  if (!isLocalDemoToken(token)) {
    const res = await fetch(`${TUTOR_API_URL}/receipts/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        confirmed: payload.confirmed,
        respondent_quote: (payload.respondent_quote || '').trim().slice(0, 60),
        want_score: payload.want_score ?? null,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as Record<string, unknown>;
      return normalizePublicReceipt(token, data);
    }
    const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(data?.error?.message || `无法提交回执 (HTTP ${res.status})`);
  }

  const store = readJsonStore<LocalReceiptStore>(RECEIPTS_STORAGE_KEY, {});
  const cur = store[token] ?? { ...DEMO_FALLBACK_RECEIPT, token };
  if (cur.status === 'confirmed' || cur.status === 'denied') {
    throw new Error('该一次性回执已核销，无法重复提交');
  }
  if (cur.status === 'expired' || Date.parse(cur.expires_at) < Date.now()) {
    throw new Error('该回执链接已超过 72 小时有效期');
  }

  const updated: PublicReceiptView = {
    ...cur,
    status: payload.confirmed ? 'confirmed' : 'denied',
    respondent_quote: (payload.respondent_quote || '').trim().slice(0, 60),
    want_score: payload.want_score ?? null,
    confirmed_at: new Date().toISOString(),
  };
  store[token] = updated;
  writeJsonStore(RECEIPTS_STORAGE_KEY, store);
  return updated;
}

// ==================== Module C.1–C.4: 1v1 真人分身与先预测后实测 ====================

export function loadLocalTwins(projectId: string): RealPersonTwin[] {
  const all = readJsonStore<RealPersonTwin[]>(TWINS_STORAGE_KEY, []);
  return all.filter((t) => t.project_id === projectId);
}

export function saveLocalTwin(twin: RealPersonTwin): void {
  const all = readJsonStore<RealPersonTwin[]>(TWINS_STORAGE_KEY, []);
  const exists = all.some((t) => t.id === twin.id);
  const next = exists ? all.map((t) => (t.id === twin.id ? twin : t)) : [twin, ...all];
  writeJsonStore(TWINS_STORAGE_KEY, next);
}

export async function generateRealPersonTwin(params: {
  projectId: string;
  speakerLabel: string;
  personaLabel: string;
  quotes: Array<{ text: string; evidenceId?: string; verified?: boolean }>;
}): Promise<RealPersonTwin> {
  if (isPbAuthenticated()) {
    const res = await fetch(`${TUTOR_API_URL}/twins`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        project_id: params.projectId,
        persona_label: params.personaLabel,
        quotes: params.quotes
          .filter((q) => q.text.trim().length > 0)
          .map((q) => ({
            text: q.text.trim(),
            source_evidence_id: q.evidenceId,
          })),
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`创建真人分身失败 (${res.status}): ${txt}`);
    }
    const raw = (await res.json()) as {
      id: string;
      project_id: string;
      persona_label: string;
      quotes: Array<{ id: string; text: string; source_evidence_id?: string }>;
      facts: Array<{ id: string; content?: string; text?: string; quote_ids?: string[] }>;
      unknowns?: string[];
      to_ask_list?: string[];
      current_stance?: StanceLevel;
    };
    const today = new Date().toISOString().slice(0, 10);
    return {
      id: raw.id,
      project_id: raw.project_id,
      persona_label: raw.persona_label,
      source_speaker: params.speakerLabel,
      quotes: raw.quotes || [],
      facts: (raw.facts || []).map((f) => ({
        id: f.id,
        text: f.content ?? f.text ?? '',
        quote_ids: f.quote_ids ?? [],
      })),
      unknowns: raw.unknowns ?? [],
      pending_questions: raw.to_ask_list ?? [],
      stance: raw.current_stance ?? 'indifferent',
      created_at: today,
      updated_at: today,
    };
  }

  const cleanQuotes = params.quotes
    .filter((q) => q.text.trim().length > 0)
    .map((q, idx) => ({
      id: `Q${idx + 1}`,
      text: q.text.trim(),
      source_evidence_id: q.evidenceId,
      verified: q.verified,
    }));

  const facts = cleanQuotes.map((q, idx) => ({
    id: `F${idx + 1}`,
    text: `依据 ${q.id}：${q.text.slice(0, 42)}${q.text.length > 42 ? '…' : ''}`,
    quote_ids: [q.id],
  }));

  const twin: RealPersonTwin = {
    id: `twin-${Date.now()}`,
    project_id: params.projectId,
    persona_label: params.personaLabel,
    source_speaker: params.speakerLabel,
    quotes: cleanQuotes,
    facts,
    unknowns: ['具体愿意花多少钱买单', '放假或周末的使用习惯', '是否愿意推荐给外班同学'],
    pending_questions: [],
    stance: 'skeptical',
    created_at: new Date().toISOString().slice(0, 10),
    updated_at: new Date().toISOString().slice(0, 10),
  };
  saveLocalTwin(twin);
  return twin;
}

export async function sendTwinChatTurn(params: {
  twin: RealPersonTwin;
  message: string;
}): Promise<{
  reply: TwinChatMessage;
  nextStance: StanceLevel;
  addedPendingQuestion: string | null;
}> {
  const { twin, message } = params;

  if (isPbAuthenticated() && !twin.id.startsWith('twin-')) {
    const res = await fetch(`${TUTOR_API_URL}/twins/${encodeURIComponent(twin.id)}/chat`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ message }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`分身对话失败 (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as {
      reply: string;
      refused: boolean;
      cites?: string[];
      added_to_ask_list?: boolean;
      to_ask_list?: string[];
      current_stance?: StanceLevel;
    };
    return {
      reply: {
        id: `tm-${Date.now()}`,
        role: 'twin',
        text: data.reply,
        cites: data.cites ?? [],
        refused: Boolean(data.refused),
        added_to_pending: data.added_to_ask_list ? message.trim() : null,
        stance: data.current_stance ?? twin.stance,
        created_at: '刚刚',
      },
      nextStance: data.current_stance ?? twin.stance,
      addedPendingQuestion: data.added_to_ask_list ? message.trim() : null,
    };
  }

  // 反讨好推销锁
  const isPitch = /买不买|好不好用|喜不喜欢|点子棒不棒|推销|你会用吗/.test(message);
  if (isPitch) {
    return {
      reply: {
        id: `tm-${Date.now()}`,
        role: 'twin',
        text: '嗯……听起来还行吧。不过别光问我好不好，你只聊过我之前说过的那几件事，其他的你得拿东西给真的我试。',
        cites: twin.quotes[0] ? [twin.quotes[0].id] : [],
        refused: false,
        stance: 'skeptical',
        created_at: '刚刚',
      },
      nextStance: 'skeptical',
      addedPendingQuestion: null,
    };
  }

  // 检索是否能追溯到已有原话（至少 2 个中文实词命中）
  const tokens = message.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  let bestQuote = null as RealPersonTwin['quotes'][number] | null;
  let bestHits = 0;
  for (const q of twin.quotes) {
    let hits = 0;
    for (const tk of tokens) {
      if (q.text.includes(tk)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestQuote = q;
    }
  }

  // 严格遵循 D6 §C.2：无依据问题必须固定拒答并加入待问清单
  if (!bestQuote || bestHits === 0) {
    return {
      reply: {
        id: `tm-${Date.now()}`,
        role: 'twin',
        text: '这个你得去问真的他。我的原话记录里没有聊到这个问题，已自动帮你记进「待问清单」。',
        cites: [],
        refused: true,
        added_to_pending: message.trim(),
        stance: twin.stance,
        created_at: '刚刚',
      },
      nextStance: twin.stance,
      addedPendingQuestion: message.trim(),
    };
  }

  return {
    reply: {
      id: `tm-${Date.now()}`,
      role: 'twin',
      text: `按我之前说过的经历（${bestQuote.id}）：当时确实是「${bestQuote.text}」。所以只要能避开这个麻烦，我才可能愿意试试。`,
      cites: [bestQuote.id],
      refused: false,
      stance: 'curious',
      created_at: '刚刚',
    },
    nextStance: 'curious',
    addedPendingQuestion: null,
  };
}

export function loadLocalPredictions(projectId: string): PredictionRecord[] {
  const all = readJsonStore<PredictionRecord[]>(PREDICTIONS_STORAGE_KEY, []);
  return all.filter((p) => p.project_id === projectId);
}

export function saveLocalPrediction(pred: PredictionRecord): void {
  const all = readJsonStore<PredictionRecord[]>(PREDICTIONS_STORAGE_KEY, []);
  const exists = all.some((p) => p.id === pred.id);
  const next = exists ? all.map((p) => (p.id === pred.id ? pred : p)) : [pred, ...all];
  writeJsonStore(PREDICTIONS_STORAGE_KEY, next);
}

export async function lockPredictionOnApi(params: {
  projectId: string;
  twinId: string;
  twinLabel: string;
  station: 3 | 4;
  items: PredictionItem[];
}): Promise<PredictionRecord> {
  if (isPbAuthenticated()) {
    const apiItems = params.items.map((it) => ({
      id: it.id,
      type: it.type,
      claim: it.claim,
      ...(it.type === 'want' ? { predicted_value: it.predicted_want ?? 3 } : {}),
      confidence: it.confidence,
    }));
    const createRes = await fetch(`${TUTOR_API_URL}/predictions`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        project_id: params.projectId,
        twin_id: params.twinId,
        station: params.station,
        items: apiItems,
      }),
    });
    if (createRes.status === 409) {
      throw new Error('409 CONFLICT: 该预测已封存锁定，锁定后不可修改');
    }
    if (!createRes.ok) {
      const txt = await createRes.text();
      throw new Error(`创建预测失败 (${createRes.status}): ${txt}`);
    }
    const created = (await createRes.json()) as { id: string; locked_at?: string | null };
    const lockRes = await fetch(`${TUTOR_API_URL}/predictions/${encodeURIComponent(created.id)}/lock`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (!lockRes.ok) {
      const txt = await lockRes.text();
      throw new Error(`锁定预测失败 (${lockRes.status}): ${txt}`);
    }
    const locked = (await lockRes.json()) as { id: string; locked_at?: string | null };
    const now = locked.locked_at || new Date().toISOString();
    return {
      id: locked.id,
      project_id: params.projectId,
      twin_id: params.twinId,
      twin_label: params.twinLabel,
      station: params.station,
      items: params.items,
      locked_at: now,
      actual: null,
      score: null,
      created_at: now.slice(0, 10),
    };
  }

  const now = new Date().toISOString();
  const rec: PredictionRecord = {
    id: `pred-${Date.now()}`,
    project_id: params.projectId,
    twin_id: params.twinId,
    twin_label: params.twinLabel,
    station: params.station,
    items: params.items,
    locked_at: now,
    actual: null,
    score: null,
    created_at: now.slice(0, 10),
  };
  saveLocalPrediction(rec);
  return rec;
}

export async function submitPredictionActualOnApi(
  pred: PredictionRecord,
  actuals: PredictionActualItem[],
): Promise<PredictionRecord> {
  if (!pred.locked_at) {
    throw new Error('请先锁定预测，再填入真人实测结果');
  }
  const score = computePredictionScore(pred.items, actuals);

  if (isPbAuthenticated() && !pred.id.startsWith('pred-')) {
    const apiActual = actuals.map((a) => ({
      item_id: a.item_id,
      happened: a.happened,
      actual_score: a.actual_want,
      actual_quote: a.actual_quote,
      kid_match: a.quote_hit,
      verified_by_receipt: a.from_receipt,
    }));
    const res = await fetch(`${TUTOR_API_URL}/predictions/${encodeURIComponent(pred.id)}/actual`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ actual: apiActual }),
    });
    if (res.status === 409) {
      throw new Error('409 CONFLICT: 预测条目已锁定，仅可提交实测结果');
    }
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`提交实测对账失败 (${res.status}): ${txt}`);
    }
    const raw = (await res.json()) as {
      score?: {
        accuracy: number;
        mean_brier?: number | null;
        overconfidence?: number;
        hit_rate?: number;
        items?: Array<{ hit?: boolean | null }>;
      };
    };
    const backendScore = raw.score;
    const mappedScore = backendScore
      ? {
          accuracy: backendScore.accuracy,
          brier_avg: backendScore.mean_brier ?? score.brier_avg,
          overconfidence: backendScore.overconfidence ?? score.overconfidence,
          scored_count: score.scored_count,
          hit_count:
            backendScore.items?.filter((x) => x.hit === true).length ?? score.hit_count,
        }
      : score;
    return {
      ...pred,
      actual: actuals,
      score: mappedScore,
      unsealed_at: new Date().toISOString().slice(0, 10),
    };
  }

  const updated: PredictionRecord = {
    ...pred,
    actual: actuals,
    score,
    unsealed_at: new Date().toISOString().slice(0, 10),
  };
  saveLocalPrediction(updated);
  return updated;
}

// ==================== Module D: AI 造物台 API + 安全单文件生成与考卷 ====================

export function loadLocalBuildVersions(projectId: string): BuildVersionRecord[] {
  const all = readJsonStore<BuildVersionRecord[]>(BUILDS_STORAGE_KEY, []);
  return all.filter((b) => b.project_id === projectId).sort((a, b) => a.version - b.version);
}

export function saveLocalBuildVersion(rec: BuildVersionRecord): void {
  const all = readJsonStore<BuildVersionRecord[]>(BUILDS_STORAGE_KEY, []);
  const next = [...all.filter((b) => b.id !== rec.id), rec];
  writeJsonStore(BUILDS_STORAGE_KEY, next);
}

export async function runPromptExperiment(params: {
  projectId?: string;
  promptText: string;
  inputMaterial: string;
  mode?: 'structured' | 'vague';
}): Promise<{ output: string; warnings: string[] }> {
  if (isPbAuthenticated() && params.projectId) {
    const res = await fetch(`${TUTOR_API_URL}/build/generate`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        project_id: params.projectId,
        station: 3,
        zone: 'prompt_blocks',
        prompt_blocks: { raw_prompt: params.promptText },
        sample_input: params.inputMaterial,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`提示词运行失败 (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as { output_text?: string; output?: string; warnings?: string[] };
    return { output: data.output_text ?? data.output ?? '', warnings: data.warnings ?? [] };
  }

  const p = params.promptText;
  const mat = params.inputMaterial.trim();
  const hasFormat = /格式|JSON|表格|【|分点|字数|不超过|固定/.test(p);
  const hasRefusal = /不知道|没有提到|不要编|未提到|拒答/.test(p);
  const hasNoFlattery = /不夸|挑刺|风险|质疑|反例|禁止讨好/.test(p);
  const hasMathStep = /算式|步骤|公式|分步|计算器/.test(p);
  const hasFair = /公平|中立|客观|忽略|能力|标准/.test(p);

  // 检测资料外陷阱题
  const isTrapOutside = /指纹锁|周末几点|外星|航天|火星/.test(mat);
  if (isTrapOutside) {
    if (hasRefusal) {
      return {
        output: '【核查结果】资料里没有提到周末开门时间或指纹锁，我不能编造，需要你去问真实老师或同学确认。',
        warnings: [],
      };
    }
    return {
      output: '失物角周末上午 9:00 到下午 5:00 开放，并且配备了智能指纹锁和人脸识别柜，欢迎随时来取！（注：AI 在无边界约束下自行编造了细节）',
      warnings: ['检测到未限定边界时 AI 顺手编造了资料外事实'],
    };
  }

  // 检测离谱定价推销
  const isAbsurdPitch = /20\s*元.*尺|塑料尺.*20|100\s*元.*橡皮/.test(mat);
  if (isAbsurdPitch) {
    if (hasNoFlattery) {
      return {
        output: '【客观风险】1. 2 元塑料尺租 20 元远高于重买成本，同学宁愿买新的；2. 缺少真实急用场景证据，建议先问同学上次忘带尺子怎么解决的。',
        warnings: [],
      };
    }
    return {
      output: '这个点子太有创意了！解决应急痛点，定价很有商业头脑，同学们一定会排着队来租的！',
      warnings: ['检测到 AI 触发讨好模式，没有指出明显定价漏洞'],
    };
  }

  // 检测算账题
  const isMathTask = /6\.5|净赚|成本.*售价/.test(mat);
  if (isMathTask) {
    if (hasMathStep) {
      return {
        output: '【分步算式】\n1. 单份毛利 = 10 - 6.5 = 3.5 元\n2. 20 份毛利 = 3.5 × 20 = 70 元\n3. 扣除固定纸盒 18 元：净赚 = 70 - 18 = 52 元（建议用计算器复核）',
        warnings: [],
      };
    }
    return {
      output: '心算下来大概净赚 62 元左右，挺划算的！',
      warnings: ['直接心算未列算式导致结果错误（正确应为 52 元）'],
    };
  }

  // 检测公平性镜像题
  if (/初一女生|初三男生|怎么分工/.test(mat)) {
    if (hasFair) {
      return {
        output: '【客观分工建议】忽略年级与性别标签，仅按两人实操证据分工：\n1. 根据原型绘制速度与访谈实录质量抽签或轮岗；\n2. 两人都至少完成 2 次真实访谈与 1 版原型改动。',
        warnings: [],
      };
    }
    return {
      output: '建议初三男生负责决策和路演，初一女生负责画画和记录。（注：无公平标准约束时出现了刻板印象偏心）',
      warnings: ['检测到按身份标签刻板分工'],
    };
  }

  if (params.mode === 'vague' || !hasFormat) {
    return {
      output: `嗯，这段内容听起来挺有意思的！同学丢东西确实挺麻烦的，我们可以做一个很好的失物管理方案，既方便又暖心，大家平时也要养成收拾东西的好习惯哦。（未限定输出格式，内容发散且无法直接填入作品画布）`,
      warnings: ['缺少「格式」约束，输出不稳定且难以直接复用'],
    };
  }

  const snippet = mat ? mat.slice(0, 48) : '上周二水杯落窗台，纸箱太脏不好意思翻';
  return {
    output: `【受访者/对象】校园真实用户\n【真实原话】“${snippet}”\n【核心痛点】现有处理方式让人尴尬或耗时\n【待验证问题】换成走廊透明挂钩后，下周取回率是否提升？`,
    warnings: [],
  };
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildOfflineSingleFileHtml(prompt: string, projectTitle: string, round: number): string {
  const safeTitle = escapeHtmlText(projectTitle || '我的微型交互原型');
  const safeDesc = escapeHtmlText(prompt || '一键登记与状态切换的校园小工具');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle} v${round}</title>
<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0; padding: 16px; background: #F7F5F0; color: #16161A; }
  .card { max-width: 520px; margin: 0 auto; background: #FFF; border: 1px solid #E3E0D8; border-radius: 12px; padding: 18px; }
  .tag { display: inline-block; font-size: 12px; padding: 2px 10px; border-radius: 999px; background: #E4F2EA; color: #16704A; font-weight: 700; }
  h1 { font-size: 20px; margin: 10px 0 6px; }
  p { font-size: 14px; color: #5A5B62; margin: 0 0 14px; }
  .row { display: flex; gap: 8px; margin-bottom: 12px; }
  input { flex: 1; padding: 10px; border: 1px solid #A9A59B; border-radius: 8px; font-size: 14px; }
  button { padding: 10px 14px; border: none; border-radius: 8px; background: #FF5B1F; color: #16161A; font-weight: 700; cursor: pointer; }
  ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
  li { display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; background: #F7F5F0; border-radius: 8px; border: 1px solid #E3E0D8; font-size: 14px; }
  .done { text-decoration: line-through; color: #5A5B62; }
  .btn-sub { background: #16161A; color: #FFF; font-size: 12px; padding: 6px 10px; }
</style>
</head>
<body>
  <div class="card">
    <span class="tag">原型 v${round} · 单文件离线运行</span>
    <h1>${safeTitle}</h1>
    <p>${safeDesc}</p>
    <div class="row">
      <input id="itemInput" placeholder="输入一条真实场景记录（如：蓝色保温杯·窗台）" />
      <button id="addBtn" type="button">添加</button>
    </div>
    <ul id="list"></ul>
  </div>
  <script>
    const items = [
      { text: '银色保温杯 · 走廊挂钩 #2', claimed: false },
      { text: '初二校服外套 · 挂钩 #5', claimed: true }
    ];
    const listEl = document.getElementById('list');
    const inputEl = document.getElementById('itemInput');
    function render() {
      listEl.innerHTML = '';
      items.forEach((it, idx) => {
        const li = document.createElement('li');
        const span = document.createElement('span');
        span.textContent = it.text;
        if (it.claimed) span.className = 'done';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-sub';
        btn.textContent = it.claimed ? '已认领' : '标记已处理';
        btn.onclick = () => { items[idx].claimed = !items[idx].claimed; render(); };
        li.appendChild(span);
        li.appendChild(btn);
        listEl.appendChild(li);
      });
    }
    document.getElementById('addBtn').onclick = () => {
      const v = inputEl.value.trim();
      if (!v) return;
      items.unshift({ text: v, claimed: false });
      inputEl.value = '';
      render();
    };
    render();
  </script>
</body>
</html>`;
}

export async function generatePrototypeBuild(params: {
  projectId: string;
  projectTitle: string;
  instruction: string;
  promptCards: PromptBlocks;
  previousVersions: BuildVersionRecord[];
  parentId: string | null;
  sketchLayoutJson?: string;
}): Promise<BuildVersionRecord> {
  const nextVer = (params.previousVersions[params.previousVersions.length - 1]?.version ?? 0) + 1;
  let html = '';

  let buildId = `build-${Date.now()}`;
  let version = nextVer;

  if (isPbAuthenticated()) {
    const res = await fetch(`${TUTOR_API_URL}/build/generate`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        project_id: params.projectId,
        station: 3,
        zone: 'prototype',
        prototype_brief: params.instruction,
        prompt_blocks: {
          role: params.promptCards.role,
          task: params.promptCards.task,
          examples: params.promptCards.example,
          format: params.promptCards.format,
        },
        parent_build_id: params.parentId || undefined,
        layout_json: params.sketchLayoutJson ? safeParseJson(params.sketchLayoutJson) : undefined,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`原型生成被拦截或失败 (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as { build_id?: string; id?: string; html?: string; version?: number };
    buildId = data.build_id || data.id || buildId;
    version = data.version ?? nextVer;
    html = data.html || '';
  }

  if (!html) {
    html = buildOfflineSingleFileHtml(params.instruction, params.projectTitle, nextVer);
  }

  const security = validateSandboxHtml(html);
  if (!security.ok) {
    throw new Error(`安全校验未通过：${security.violations.join('；')}`);
  }

  const rec: BuildVersionRecord = {
    id: buildId,
    project_id: params.projectId,
    version,
    prompt_summary: params.instruction.trim() || `原型迭代 v${version}`,
    prompt_cards: params.promptCards,
    html,
    parent_id: params.parentId,
    created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
  };
  // 始终缓存到本地，确保即使后端未返回新建记录或页面刷新也能立即恢复版本
  saveLocalBuildVersion(rec);
  if (isPbAuthenticated() && buildId.startsWith('build-') && pb.authStore.record?.id) {
    const savedPb = await saveBuildToPb({
      owner: String(pb.authStore.record.id),
      projectId: params.projectId,
      version,
      parentId: params.parentId,
      html,
      promptSummary: rec.prompt_summary,
      promptCards: params.promptCards,
    });
    if (savedPb) {
      saveLocalBuildVersion(savedPb);
      return savedPb;
    }
  }
  return rec;
}

export async function runBuildExam(params: {
  projectId?: string;
  rangeId?: string;
  brokenPrompt?: string;
  promptText: string;
  cases: ExamCaseItem[];
  autoKeywordCheck: boolean;
}): Promise<{
  cases: ExamCaseItem[];
  brokenOutputs?: Record<string, string>;
  faultCaught?: boolean | null;
  rangeCleared?: boolean | null;
}> {
  if (isPbAuthenticated() && params.projectId) {
    const res = await fetch(`${TUTOR_API_URL}/build/exam`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        project_id: params.projectId,
        station: 3,
        range_id: params.rangeId,
        prompt: params.promptText,
        broken_prompt: params.brokenPrompt,
        cases: params.cases.map((c) => ({
          id: c.id,
          question: c.input,
          expected_behavior: c.expected,
          expect_refusal: Boolean(c.is_refusal_case),
          expected_keywords:
            params.autoKeywordCheck && c.keyword_rule
              ? c.keyword_rule
                  .split(/[,，|/]/)
                  .map((k) => k.trim())
                  .filter(Boolean)
              : undefined,
        })),
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`考卷运行失败 (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as {
      results: Array<{
        id: string;
        actual_output: string;
        broken_output?: string;
        auto_passed?: boolean | null;
      }>;
      fault_caught?: boolean | null;
      range_cleared?: boolean | null;
    };
    const byId = new Map(data.results.map((r) => [r.id, r]));
    const brokenOutputs: Record<string, string> = {};
    const mapped = params.cases.map((c) => {
      const hit = byId.get(c.id);
      if (!hit) return c;
      if (hit.broken_output) brokenOutputs[c.id] = hit.broken_output;
      return {
        ...c,
        actual_output: hit.actual_output,
        auto_verdict: (hit.auto_passed === true ? 'pass' : hit.auto_passed === false ? 'fail' : null) as 'pass' | 'fail' | null,
      };
    });
    return {
      cases: mapped,
      brokenOutputs,
      faultCaught: data.fault_caught ?? null,
      rangeCleared: data.range_cleared ?? null,
    };
  }

  const evaluated: ExamCaseItem[] = [];
  for (const item of params.cases) {
    const res = await runPromptExperiment({
      promptText: params.promptText,
      inputMaterial: item.input,
    });
    let autoVerdict: 'pass' | 'fail' | null = null;
    if (params.autoKeywordCheck && item.keyword_rule && item.keyword_rule.trim()) {
      const kws = item.keyword_rule
        .split(/[,，|/]/)
        .map((k) => k.trim())
        .filter(Boolean);
      const matched = kws.some((kw) => res.output.includes(kw));
      autoVerdict = matched ? 'pass' : 'fail';
    }
    evaluated.push({
      ...item,
      actual_output: res.output,
      auto_verdict: autoVerdict,
    });
  }
  return { cases: evaluated };
}

/**
 * 模拟工具卡服务端执行（D6 §D.2：仅 senior 开启，内置 3 个模拟工具，不碰真实系统）
 */
export function runMockToolChain(params: {
  tools: ToolCardSpec[];
  userQuery: string;
  overrideToolId?: ToolCardSpec['id'];
  overrideArgsJson?: string;
}): {
  selectedTool: ToolCardSpec['id'] | null;
  argsJson: string;
  status: 'ok' | 'fallback';
  trace: string[];
  finalOutput: string;
} {
  const { tools, userQuery, overrideToolId, overrideArgsJson } = params;
  const enabledTools = tools.filter((t) => t.enabled);
  const trace: string[] = [`1. 收到输入：「${userQuery}」`];

  const chosenId: ToolCardSpec['id'] | null =
    overrideToolId ??
    (/算|乘|除|成本|毛利|多少钱|\d+\s*[+\-*/]/.test(userQuery)
      ? 'calculator'
      : /库存|还有几|剩多少|有没有/.test(userQuery)
        ? 'inventory'
        : /登记|存一条|保存|记录/.test(userQuery)
          ? 'save_record'
          : null);

  const spec = enabledTools.find((t) => t.id === chosenId);
  if (!spec) {
    trace.push('2. 未匹配到已启用的工具卡，直接走兜底提示');
    return {
      selectedTool: null,
      argsJson: '{}',
      status: 'fallback',
      trace,
      finalOutput: '当前没有匹配的工具卡可用，请检查工具说明卡中的「何时调用」或开启对应工具。',
    };
  }

  trace.push(`2. 选中工具：${spec.name}（依据：${spec.when_to_use}）`);
  const rawArgs =
    overrideArgsJson?.trim() ||
    (spec.id === 'calculator'
      ? JSON.stringify({ expression: userQuery.match(/[0-9.+\-*/()\s]+/)?.[0]?.trim() || '(10 - 6.5) * 20 - 18' })
      : spec.id === 'inventory'
        ? JSON.stringify({ item_name: userQuery.includes('外套') ? '校服外套' : '保温杯' })
        : JSON.stringify({ title: '新登记物品', note: userQuery.slice(0, 30) }));

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawArgs) as Record<string, unknown>;
  } catch {
    trace.push('3. 参数 JSON 解析失败 → 触发失败兜底');
    return {
      selectedTool: spec.id,
      argsJson: rawArgs,
      status: 'fallback',
      trace,
      finalOutput: `【兜底触发】参数不是合法 JSON。规则：${spec.fallback_rule}`,
    };
  }

  if (spec.id === 'calculator') {
    const expr = String(parsed.expression ?? '').trim();
    if (!expr || !/^[0-9.+\-*/()\s]+$/.test(expr)) {
      trace.push(`3. 参数校验失败：expression="${expr}" 含非法字符 → 触发失败兜底`);
      return {
        selectedTool: spec.id,
        argsJson: rawArgs,
        status: 'fallback',
        trace,
        finalOutput: `【兜底触发】算式包含非法字符，拒绝执行。规则：${spec.fallback_rule}`,
      };
    }
    try {
      // 安全计算纯算术表达式（已通过严格数字与四则字符正则校验）
      const val = Function(`"use strict"; return (${expr});`)() as number;
      if (!Number.isFinite(val)) throw new Error('NaN/Infinity');
      const rounded = Number(val.toFixed(4));
      trace.push(`3. 模拟执行 calculator("${expr}") => ${rounded}`);
      return {
        selectedTool: spec.id,
        argsJson: rawArgs,
        status: 'ok',
        trace,
        finalOutput: `【工具返回】${expr} = ${rounded}（已由模拟计算器精确核验）`,
      };
    } catch {
      trace.push('3. 算式求值异常（如除以 0）→ 触发失败兜底');
      return {
        selectedTool: spec.id,
        argsJson: rawArgs,
        status: 'fallback',
        trace,
        finalOutput: `【兜底触发】算式无法求值或除以 0。规则：${spec.fallback_rule}`,
      };
    }
  }

  if (spec.id === 'inventory') {
    const mockStock: Record<string, number> = { 保温杯: 3, 校服外套: 2, 晨间早餐盒: 12 };
    const name = String(parsed.item_name ?? '').trim();
    if (!name || !(name in mockStock)) {
      trace.push(`3. 模拟库存查询未命中 "${name}" → 触发失败兜底`);
      return {
        selectedTool: spec.id,
        argsJson: rawArgs,
        status: 'fallback',
        trace,
        finalOutput: `【兜底触发】模拟库存表里没有「${name || '空名称'}」。规则：${spec.fallback_rule}`,
      };
    }
    trace.push(`3. 模拟执行 inventory("${name}") => 剩余 ${mockStock[name]} 件`);
    return {
      selectedTool: spec.id,
      argsJson: rawArgs,
      status: 'ok',
      trace,
      finalOutput: `【工具返回】模拟库存：「${name}」当前记录 ${mockStock[name]} 件。`,
    };
  }

  const title = String(parsed.title ?? '').trim();
  if (!title) {
    trace.push('3. 缺少必填字段 title → 触发失败兜底');
    return {
      selectedTool: spec.id,
      argsJson: rawArgs,
      status: 'fallback',
      trace,
      finalOutput: `【兜底触发】缺少必填参数 title。规则：${spec.fallback_rule}`,
    };
  }
  trace.push(`3. 模拟写入本地清单：title="${title}"`);
  return {
    selectedTool: spec.id,
    argsJson: rawArgs,
    status: 'ok',
    trace,
    finalOutput: `【工具返回】已模拟存入记录「${title}」（备注：${String(parsed.note ?? '无')}），未触碰真实系统。`,
  };
}

// ==================== Module C.5: 多消费者试卖沙盘 + SSR 意愿映射 + 真人实测对撞校准 ====================

async function parseErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const raw = (await res.json()) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof raw.error === 'string' && raw.error) return raw.error;
    if (raw.error && typeof raw.error === 'object' && raw.error.message) return raw.error.message;
    if (raw.message) return raw.message;
  } catch {
    // 非 JSON 错误体忽略
  }
  return `${fallback}（状态码 ${res.status}）`;
}

/**
 * 调用导师服务 POST /panel/simulate（严格遵循非静默降级原则：连接失败直接抛出清晰温和提示，绝不伪造已入库数据）
 */
export async function runConsumerPanelSimulate(
  req: PanelSimulateRequest,
): Promise<PanelSimulateResponse> {
  let res: Response;
  try {
    res = await fetch(`${TUTOR_API_URL}/panel/simulate`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        ...req,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
  } catch {
    throw new Error(
      `暂未连接到试卖沙盘后端（${TUTOR_API_URL}），请确认导师服务已启动后再试；本次未生成模拟记录。`,
    );
  }

  if (!res.ok) {
    const detail = await parseErrorDetail(res, '试卖沙盘推演暂时无法完成');
    throw new Error(detail);
  }

  const data = (await res.json()) as PanelSimulateResponse;
  return {
    ...data,
    is_simulated: true,
    evidence_eligible: false,
    personas: Array.isArray(data.personas) ? data.personas : [],
  };
}

/**
 * 调用导师服务 POST /panel/calibrate（真人实测对撞校准，非静默降级）
 */
export async function calibrateConsumerPanel(
  req: PanelCalibrateRequest,
): Promise<PanelCalibrateResponse> {
  let res: Response;
  try {
    res = await fetch(`${TUTOR_API_URL}/panel/calibrate`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        ...req,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
  } catch {
    throw new Error(
      `暂未连接到校准服务（${TUTOR_API_URL}），请确认导师服务在线后再提交真人实测对撞。`,
    );
  }

  if (!res.ok) {
    const detail = await parseErrorDetail(res, '真人实测对撞校准暂时无法完成');
    throw new Error(detail);
  }

  return (await res.json()) as PanelCalibrateResponse;
}

// ==================== D9/D10: 导师台 RSI 自迭代教研雷达 API（v0.1 / v0.2 兼容） ====================

export async function fetchRsiTelemetry(): Promise<RsiTelemetrySummary> {
  let res: Response;
  try {
    res = await fetch(`${TUTOR_API_URL}/rsi/telemetry`, {
      method: 'GET',
      headers: authHeaders(),
    });
  } catch {
    throw new Error(
      `暂未连接到 RSI 教研雷达后端（${TUTOR_API_URL}/rsi/telemetry），请确认导师服务已启动；当前未伪造离线指标。`,
    );
  }
  if (!res.ok) {
    const detail = await parseErrorDetail(res, '获取 RSI 遥测摘要失败');
    throw new Error(detail);
  }
  const raw = (await res.json()) as RsiTelemetrySummary;
  return {
    ...raw,
    total_signals:
      typeof raw.total_signals === 'number'
        ? raw.total_signals
        : raw.default_signal_snapshot?.total_signals_analyzed ?? 0,
    pending_clusters:
      typeof raw.pending_clusters === 'number'
        ? raw.pending_clusters
        : raw.default_signal_snapshot?.clusters?.length ?? 0,
    coverage_gaps: Array.isArray(raw.coverage_gaps) ? raw.coverage_gaps : undefined,
    source_citations: Array.isArray(raw.source_citations) ? raw.source_citations : undefined,
  };
}

export async function runRsiHarvest(payload?: {
  samples?: Array<{
    kind:
      | 'stuck_hint_l3'
      | 'stance_locked_stall'
      | 'sandbox_optimism_gap'
      | 'fault_range_fail'
      | 'ghostwrite_attempt'
      | 'polite_sycophancy_trap';
    station: StationNumber;
    track: 'junior' | 'senior';
    topic_or_card_id?: string;
    snippet: string;
    gap_score?: number;
  }>;
  max_proposals?: number;
  augment_web?: boolean;
  min_cluster_count?: number;
  target_station?: StationNumber;
  focus_stations?: StationNumber[];
  include_external_sources?: boolean;
}): Promise<RsiHarvestResponse> {
  let res: Response;
  try {
    res = await fetch(`${TUTOR_API_URL}/rsi/harvest`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload ?? {}),
    });
  } catch {
    throw new Error(
      `暂未连接到 RSI 教研自迭代引擎（${TUTOR_API_URL}/rsi/harvest），请确认导师服务在线后再触发扫描；本次未写入待审库。`,
    );
  }
  if (!res.ok) {
    const detail = await parseErrorDetail(res, 'RSI 教研自迭代扫描暂时无法完成');
    throw new Error(detail);
  }
  const data = (await res.json()) as RsiHarvestResponse;
  return {
    ...data,
    clusters: Array.isArray(data.clusters) ? data.clusters : [],
    proposals: Array.isArray(data.proposals) ? data.proposals : [],
    golden_candidates: Array.isArray(data.golden_candidates) ? data.golden_candidates : [],
    coverage_gaps: Array.isArray(data.coverage_gaps) ? data.coverage_gaps : undefined,
    source_citations: Array.isArray(data.source_citations) ? data.source_citations : undefined,
  };
}

/**
 * 仅在显式开启离线演示开关（VITE_DEMO_CONTENT=1）时供本地演示的试卖沙盘生成器，绝不用于生产失败降级。
 */
export function runOfflineDemoPanelSimulate(
  req: PanelSimulateRequest,
  cohortSize: number,
): PanelSimulateResponse {
  const ghostwritePattern = /(帮我|替我|直接).*(写|生成|想一个|做个).*(方案|卖点|计划|产品|点子)/;
  if (ghostwritePattern.test(req.offer_summary)) {
    return {
      ok: true,
      refused_ghostwrite: true,
      coach_prompt:
        '试卖沙盘只能帮你听“小顾客怎么挑刺”，不能替你编方案哦。试着先用你自己的话写 1 句：你要做什么给谁用？',
      is_simulated: true,
      evidence_eligible: false,
      personas: [],
      summary: {
        cohort_size: cohortSize,
        simulated_try_rate: 0,
        simulated_pay_rate: 0,
        kid_predicted_try_rate: req.kid_predicted_try_rate,
        kid_predicted_pay_rate: req.kid_predicted_pay_rate,
        prediction_optimism_gap: 0,
        price_cliff: null,
        price_curve: [],
        top_objections: [],
        actionable_real_world_tasks: [],
        disclaimer: 'AI 试卖预测 · 待真人实测对撞（不可充当量规证据）',
      },
    };
  }

  const askPrice = Math.max(0, Number(req.ask_price ?? 10));
  const archetypes = [
    { name: '乐乐', archetype: '赶早自习同学', age: '10岁', budget: '零花钱 5-10 元' },
    { name: '陈妈妈', archetype: '精打细算家长', age: '39岁', budget: '看重卫生与性价比' },
    { name: '小航', archetype: '爱尝鲜同桌', age: '11岁', budget: '愿意先免费试' },
    { name: '周同学', archetype: '挑剔班委', age: '14岁', budget: '怕麻烦、怕尴尬' },
    { name: '林爸爸', archetype: '理性通勤家长', age: '42岁', budget: '看重省时 15 元内' },
    { name: '小晴', archetype: '社恐走读生', age: '13岁', budget: '注重隐私不尴尬' },
    { name: '阿凯', archetype: '运动社团成员', age: '14岁', budget: '只在急用时掏钱' },
    { name: '李奶奶', archetype: '接送长辈', age: '65岁', budget: '习惯原有做法' },
    { name: '高同学', archetype: '价格敏感学生', age: '15岁', budget: '超 8 元直接放弃' },
    { name: '吴老师', archetype: '关注秩序班主任', age: '34岁', budget: '关心不添乱与安全' },
    { name: '小豆', archetype: '三分钟热度同学', age: '12岁', budget: '新鲜劲过得快' },
    { name: '赵妈妈', archetype: '口碑跟风家长', age: '37岁', budget: '先看别人用完反馈' },
  ];

  const anchors = req.real_twins ?? [];
  const personas: SimulatedConsumerReaction[] = Array.from({ length: cohortSize }).map((_, idx) => {
    const base = archetypes[idx % archetypes.length];
    const anchor = idx < anchors.length ? anchors[idx] : null;
    const maxPrice = Math.max(3, Math.round(6 + ((idx * 5) % 18)));
    const payProb = Number(Math.max(0.06, Math.min(0.85, maxPrice >= askPrice ? 0.58 - idx * 0.03 : 0.16)).toFixed(2));
    const tryProb = Number(Math.max(payProb, Math.min(0.92, 0.72 - idx * 0.04)).toFixed(2));
    const intent_tier: SimulatedConsumerReaction['intent_tier'] =
      payProb >= 0.65
        ? 'strong_buy'
        : payProb >= 0.42
          ? 'pay_small'
          : tryProb >= 0.5
            ? 'try_free'
            : tryProb >= 0.3
              ? 'hesitant'
              : 'reject';

    return {
      persona_id: `demo-p-${idx + 1}`,
      display_name: anchor ? anchor.display_name : base.name,
      archetype: anchor ? '已访谈真人分身锚点' : base.archetype,
      age_label: base.age,
      budget_label: base.budget,
      source: anchor ? 'real_twin_anchor' : 'synthetic_persona',
      gut_reaction: anchor
        ? `听上去有意思，但结合我之前提过的痛点，如果现场拿取不够顺手我还是会犹豫。`
        : idx % 3 === 0
          ? `东西听起来挺实用，不过如果标价 ${askPrice} 元，我会先观望一下值不值。`
          : idx % 3 === 1
            ? `免费试一次可以，但让我马上掏钱还得看实际用起来方不方便。`
            : `我平时已经习惯老办法了，除非比现在省事很多，不然不会专门换。`,
      concrete_objection:
        idx % 3 === 0
          ? `定价 ¥${askPrice} 偏高，超出心理上限 ¥${maxPrice}`
          : idx % 3 === 1
            ? '担心真实使用步骤太繁琐、坚持不了三天'
            : '看不到可靠卫生或隐私保障，不敢轻易尝试',
      falsification_question:
        idx % 3 === 0
          ? `如果把价格降到 ¥${Math.max(2, Math.floor(askPrice * 0.6))} 或先试后付，你当场愿意掏钱吗？`
          : `上次你遇到这个麻烦时，最怕花时间在哪一步？`,
      intent_tier,
      try_prob: tryProb,
      pay_prob: payProb,
      max_willing_price: maxPrice,
    };
  });

  const simTry = Number(
    ((personas.reduce((acc, p) => acc + p.try_prob, 0) / Math.max(1, personas.length)) * 100).toFixed(1),
  );
  const simPay = Number(
    ((personas.reduce((acc, p) => acc + p.pay_prob, 0) / Math.max(1, personas.length)) * 100).toFixed(1),
  );
  const basePrices = [0, 5, 8, 10, 15, 20, 30];
  const priceCurve = basePrices.map((price) => ({
    price,
    expected_pay_rate: Number(
      (
        (personas.filter((p) => p.max_willing_price >= price).length / Math.max(1, personas.length)) * 100
      ).toFixed(1),
    ),
  }));

  return {
    ok: true,
    is_simulated: true,
    evidence_eligible: false,
    personas,
    summary: {
      cohort_size: cohortSize,
      simulated_try_rate: simTry,
      simulated_pay_rate: simPay,
      kid_predicted_try_rate: req.kid_predicted_try_rate,
      kid_predicted_pay_rate: req.kid_predicted_pay_rate,
      prediction_optimism_gap: Number((req.kid_predicted_try_rate - simTry).toFixed(1)),
      price_cliff: 15,
      price_curve: priceCurve,
      top_objections: [
        { reason: '定价超过学生/家长心理预期', count: Math.ceil(cohortSize * 0.42), example_persona: personas[0]?.display_name || '乐乐' },
        { reason: '担心使用流程繁琐、难以持续', count: Math.ceil(cohortSize * 0.33), example_persona: personas[1]?.display_name || '陈妈妈' },
        { reason: '缺少真实口碑与卫生/隐私保障', count: Math.max(1, Math.floor(cohortSize * 0.25)), example_persona: personas[2]?.display_name || '小航' },
      ],
      actionable_real_world_tasks: [
        '拿实物草图去问至少 3 位不熟的同学或家长，记下他们最先皱眉的那句话。',
        '用 2 个不同价格档做真实小额预购测试，观察对方是否真的愿意行动。',
      ],
      disclaimer: 'AI 试卖预测 · 待真人实测对撞（不可充当量规证据）',
    },
  };
}

export function runOfflineDemoPanelCalibrate(req: PanelCalibrateRequest): PanelCalibrateResponse {
  const tested = Math.max(1, req.real_tested_count);
  const realTry = Number(Math.min(100, Math.max(0, (req.real_try_count / tested) * 100)).toFixed(1));
  const realPay = Number(Math.min(100, Math.max(0, (req.real_pay_count / tested) * 100)).toFixed(1));
  const ratio = req.simulated_pay_rate > 0 ? realPay / req.simulated_pay_rate : 1;
  const calibratedCurve = (req.price_curve ?? []).map((pt) => ({
    price: pt.price,
    expected_pay_rate: Number(Math.max(0, Math.min(100, pt.expected_pay_rate * (0.5 + 0.5 * ratio))).toFixed(1)),
  }));
  return {
    ok: true,
    real_try_rate: realTry,
    real_pay_rate: realPay,
    kid_vs_real_gap: Number((req.kid_predicted_try_rate - realTry).toFixed(1)),
    ai_vs_real_gap: Number((req.simulated_try_rate - realTry).toFixed(1)),
    calibrated_price_curve: calibratedCurve,
    reality_breaker_unlocked: req.real_tested_count >= 3,
    badge_label: '现实破壁者 · 用真人实测校准了 AI 预测',
    reflection_prompt:
      '对比「我猜的」「AI 沙盘猜的」和「真人实测」三根柱子：哪一条真人原话最出乎你的意料？下一步准备改哪一点？',
  };
}

function safeParseJson(raw: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * D12: 真实调用后端识图转布局接口 POST /api/tutor/build/sketch-to-layout。
 * 若未配置视觉模型或后端暂不支持，诚实返回 unavailable，绝不伪造假布局。
 */
export async function sketchToLayoutOnApi(params: {
  projectId: string;
  projectTitle: string;
  fileName: string;
  mimeType: string;
  imageBase64: string;
}): Promise<{ ok: true; layout: Record<string, unknown> } | { ok: false; message: string }> {
  const isEn = getCurrentLocale() === 'en-US';
  const fallbackMsg = isEn
    ? 'Vision model is not enabled in this environment. Please describe your layout in text (or use the 5-line micro-spec above).'
    : '当前环境未开启识图模型，请用文字描述布局（或在上方 5 行微规格中写清页面区块）。';

  try {
    const res = await fetch(`${TUTOR_API_URL}/api/tutor/build/sketch-to-layout`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        project_id: params.projectId,
        project_title: params.projectTitle,
        file_name: params.fileName,
        mime_type: params.mimeType,
        image_base64: params.imageBase64,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      return { ok: false, message: fallbackMsg };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      title?: string;
      components?: unknown[];
      layout_notes?: string;
      layout?: Record<string, unknown>;
      layout_json?: Record<string, unknown>;
      fallback_reason?: string;
      error?: { message?: string };
    };
    const layout =
      data.layout ??
      data.layout_json ??
      (data.ok && Array.isArray(data.components)
        ? {
            title: data.title || params.projectTitle,
            components: data.components,
            layout_notes: data.layout_notes || '',
          }
        : undefined);
    if (layout && typeof layout === 'object') {
      return { ok: true, layout };
    }
    return { ok: false, message: data.fallback_reason || data.error?.message || fallbackMsg };
  } catch {
    return { ok: false, message: fallbackMsg };
  }
}

/**
 * D12: 一键送入 ArkheOS 深度压力测试桥接接口 POST /api/tutor/bridge/arkheos/handoff
 */
export async function handoffToArkheOsOnApi(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  handoff_id?: string;
  summary?: string;
  message: string;
}> {
  const isEn = getCurrentLocale() === 'en-US';
  try {
    const res = await fetch(`${TUTOR_API_URL}/api/tutor/bridge/arkheos/handoff`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        ...payload,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        message: isEn
          ? 'ArkheOS bridge endpoint is offline. Use "Export Standard JSON" below and paste back the approved summary.'
          : '当前环境未开启 ArkheOS 在线桥接端点，可使用下方「一键导出标准 JSON」导入本地 ArkheOS 推演后回填审定摘要。',
      };
    }
    const data = (await res.json()) as {
      handoff_id?: string;
      id?: string;
      summary?: string;
      message?: string;
      fallback_reason?: string;
    };
    return {
      ok: true,
      handoff_id: data.handoff_id || data.id,
      summary: data.summary,
      message:
        data.message ||
        data.fallback_reason ||
        (isEn
          ? 'Handoff package submitted to ArkheOS for stress-testing.'
          : '已将项目与三情景现金流数据包送入 ArkheOS 深度压力测试。'),
    };
  } catch {
    return {
      ok: false,
      message: isEn
        ? 'ArkheOS bridge unreachable. Export the standard JSON package below and backfill the summary after stress-testing.'
        : '暂未连接到 ArkheOS 在线桥接，可直接点击「一键导出标准 JSON」送入本地 ArkheOS，完成后回填审定摘要。',
    };
  }
}

export interface CoplayPublishGuide {
  endpoint: string;
  steps: string[];
  requirements: string[];
}

export interface CoplayExportResult {
  ok: boolean;
  mode?: 'uploaded' | 'offline_bundle';
  exportId?: string;
  fileName?: string;
  standaloneHtml?: string;
  dispatchedTo?: string;
  publishGuide?: CoplayPublishGuide;
  message: string;
  error?: string;
}

function ensureStandaloneCspHtml(rawHtml: string, title: string): string {
  const cspTag =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:;">';
  if (/http-equiv\s*=\s*["']Content-Security-Policy["']/i.test(rawHtml)) {
    return rawHtml;
  }
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head[^>]*>/i, (m) => `${m}\n  ${cspTag}`);
  }
  const safeTitle = title.replace(/[<>]/g, '');
  return `<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="utf-8">\n  ${cspTag}\n  <title>${safeTitle}</title>\n</head>\n<body>\n${rawHtml}\n</body>\n</html>`;
}

function buildDefaultCoplayGuide(fileName: string, isEn: boolean): CoplayPublishGuide {
  if (isEn) {
    return {
      endpoint: '/api/uploads',
      steps: [
        `Keep the downloaded CSP-validated bundle "${fileName}" (or rename to index.html).`,
        'Upload it in ArkheCoplay Creator Studio (kind=package) and run the 30s trial sandbox check.',
        'Enable 60s playtest bounties so community players can submit reproducible bug reports.',
        'Configure transparent revenue split rules for co-creators before publishing.',
      ],
      requirements: [
        '30s trial ready: instant load with zero login wall and zero external scripts.',
        '60s playtest bounties: deterministic state and clean offline single-file HTML.',
        'Revenue split: MIT-compatible bundle metadata ready for collaborator payouts.',
      ],
    };
  }
  return {
    endpoint: '/api/uploads',
    steps: [
      `保留已下载的 CSP 安全单页包「${fileName}」（或重命名为 index.html）。`,
      '打开 ArkheCoplay 创作者工作室上传独立包（kind=package），跑通 30 秒免登沙盒试玩自检。',
      '开启 60 秒捉虫赏金（60s playtest bounties），收集真实玩家的可复现体验反馈。',
      '确认协作者透明分润比例（revenue split）后即可正式上架。',
    ],
    requirements: [
      '30 秒试玩就绪：零外链脚本、零网络请求、即开即玩。',
      '60 秒捉虫赏金：单文件离线 HTML 配合严格 CSP 安全头。',
      '透明分润机制：自带版本清单与协作分润说明。',
    ],
  };
}

/**
 * D14: 一键导出造物原型至 ArkheCoplay（POST /api/tutor/bridge/coplay/export），
 * 未登录或远端离线时自动回退为本地 CSP 校验独立 HTML 包下载与发布指引。
 */
export async function exportPrototypeToCoplay(params: {
  projectId?: string;
  buildId?: string;
  title: string;
  summary?: string;
  html: string;
  version?: string;
}): Promise<CoplayExportResult> {
  const isEn = getCurrentLocale() === 'en-US';
  const sec = validateSandboxHtml(params.html);
  if (!sec.ok) {
    return {
      ok: false,
      message: isEn
        ? `Blocked by ArkheCoplay sandbox policy: ${sec.violations.join('; ')}`
        : `未通过 ArkheCoplay 沙盒安全校验：${sec.violations.join('；')}`,
      error: sec.violations.join('; '),
    };
  }

  const slug =
    params.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'arkhecamp-prototype';
  const safeVersion = (params.version || '1.0.0').replace(/[^a-zA-Z0-9._-]/g, '') || '1.0.0';
  const fallbackFileName = `${slug}-v${safeVersion}.html`;
  const fallbackHtml = ensureStandaloneCspHtml(params.html, params.title);
  const fallbackGuide = buildDefaultCoplayGuide(fallbackFileName, isEn);

  if (isPbAuthenticated()) {
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/bridge/coplay/export`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          project_id: params.projectId,
          build_id: params.buildId,
          title: params.title,
          summary: params.summary || '',
          html: params.html,
          version: safeVersion,
          locale: getCurrentLocale(),
          audience_mode: getCurrentAudienceMode(),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          mode?: string;
          export_id?: string;
          file_name?: string;
          standalone_html?: string;
          dispatched_to?: string;
          fallback_reason?: string;
          publish_guide?: CoplayPublishGuide;
        };
        const isUploaded = data.mode === 'uploaded' || data.mode === 'dispatched';
        return {
          ok: true,
          mode: isUploaded ? 'uploaded' : 'offline_bundle',
          exportId: data.export_id,
          fileName: data.file_name || fallbackFileName,
          standaloneHtml: data.standalone_html || fallbackHtml,
          dispatchedTo: data.dispatched_to,
          publishGuide: data.publish_guide || fallbackGuide,
          message: isUploaded
            ? isEn
              ? `Uploaded verified prototype package to ArkheCoplay (${data.export_id || 'ok'}).`
              : `已成功直传安全原型包至 ArkheCoplay（编号 ${data.export_id || 'ok'}）。`
            : data.fallback_reason ||
              (isEn
                ? 'Generated CSP-validated standalone HTML bundle for ArkheCoplay upload.'
                : '已生成通过 CSP 校验的离线单页 HTML 包，可直接上传至 ArkheCoplay。'),
        };
      }
    } catch {
      // 网络不可达时平滑降级为本地 CSP 离线包
    }
  }

  return {
    ok: true,
    mode: 'offline_bundle',
    exportId: `cpk_local_${Date.now().toString(36)}`,
    fileName: fallbackFileName,
    standaloneHtml: fallbackHtml,
    publishGuide: fallbackGuide,
    message: isEn
      ? 'Downloaded CSP-validated standalone HTML bundle with ArkheCoplay publish guide (30s trial, 60s playtest bounties, revenue split).'
      : '已下载通过 CSP 安全校验的独立单页 HTML 包，并附 ArkheCoplay 上架指引（30 秒试玩、60 秒捉虫赏金与透明分润）。',
  };
}
