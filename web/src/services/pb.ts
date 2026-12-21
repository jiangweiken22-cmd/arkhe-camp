import PocketBase from 'pocketbase';
import {
  FORBIDDEN_EVIDENCE,
  type ContentStatus,
  type Domain,
  type EvidenceType,
  type PreviewDimensionScore,
  type PreviewResponse,
  type StationNumber,
  type Strand,
  type Track,
  type UserRole,
  type ValidEvidenceType,
} from '@contracts/tutor-api';
import { getTrackConfig } from '@/config/tracks';
import { getCurrentAudienceMode, getCurrentLocale, normalizeTrack } from '@/i18n';
import type {
  BuildVersionRecord,
  CardUsageRecord,
  ContentItemWrapper,
  D6ContentType,
  EvidenceItem,
  EvidenceReceiptRecord,
  ExplainMessage,
  HandRaiseRecord,
  LearningProgressState,
  MentorFeedbackRecord,
  MentorKidRow,
  MentorMessageRecord,
  PanelCalibrateResponse,
  PanelRunRecord,
  PanelSimulateSummary,
  PredictionActualItem,
  PredictionItem,
  PredictionRecord,
  ProjectRecord,
  PromptBlocks,
  RealPersonTwin,
  ReceiptStatus,
  SimulatedConsumerReaction,
  StanceLevel,
  StationProgress,
  StationVisualState,
  SubmissionRecord,
  UserAccount,
} from '@/types/domain';
import { hydrateLearningProgressFromRemote, normalizeLearningProgress } from '@/utils/dualCore';

export const PB_URL = import.meta.env.VITE_PB_URL || 'http://127.0.0.1:8090';
export const TUTOR_API_URL = import.meta.env.VITE_TUTOR_URL || 'http://127.0.0.1:8787';

export const pb = new PocketBase(PB_URL);
pb.autoCancellation(false);

export interface PbStatus {
  online: boolean;
  url: string;
}

export async function checkPocketBaseHealth(): Promise<PbStatus> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${PB_URL}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    return { online: res.ok, url: PB_URL };
  } catch {
    return { online: false, url: PB_URL };
  }
}

export function isPbAuthenticated(): boolean {
  return Boolean(pb.authStore.isValid && pb.authStore.token);
}

export function getPbAuthUser(): UserAccount | null {
  if (!isPbAuthenticated() || !pb.authStore.record) return null;
  const rec = pb.authStore.record as Record<string, unknown>;
  if (!rec.id) return null;
  return {
    id: String(rec.id),
    email: String(rec.email || ''),
    name: String(rec.name || String(rec.email || '').split('@')[0] || '用户'),
    role: (rec.role as UserRole) || 'kid',
    track: normalizeTrack(rec.track),
    birth_year: rec.birth_year ? Number(rec.birth_year) : undefined,
  };
}

export function logoutPocketBase(): void {
  pb.authStore.clear();
}

/**
 * 证据提交前端与 API 层双重拦截：严禁提交 practice_transcript
 */
export function assertEvidenceTypeAllowed(type: EvidenceType | string): void {
  const forbidden = new Set<string>(FORBIDDEN_EVIDENCE);
  if (forbidden.has(type)) {
    throw new Error('PRACTICE_NOT_EVIDENCE: 练习场对话不可作为真人访谈证据提交');
  }
}

export interface FormattedPbError {
  message: string;
  isDuplicateEmail?: boolean;
  isNetworkError?: boolean;
}

const PB_FIELD_LABELS: Record<string, string> = {
  email: '邮箱',
  password: '密码',
  passwordConfirm: '确认密码',
  birth_year: '出生年份',
  name: '姓名 / 昵称',
  role: '账号身份',
  track: '工作台档位',
  title: '项目名称',
};

function extractPbStatusAndData(err: unknown): {
  status: number;
  rawMessage: string;
  fieldErrors: Record<string, { code?: string; message?: string }>;
} {
  if (!err || typeof err !== 'object') {
    return { status: 0, rawMessage: typeof err === 'string' ? err : '', fieldErrors: {} };
  }
  const obj = err as Record<string, unknown>;
  const response =
    (obj.response && typeof obj.response === 'object'
      ? (obj.response as Record<string, unknown>)
      : null) ??
    (obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null);
  const status = Number(obj.status ?? response?.status ?? 0) || 0;
  const rawMessage = String(response?.message ?? obj.message ?? '').trim();
  const nestedData =
    response?.data && typeof response.data === 'object' && !Array.isArray(response.data)
      ? (response.data as Record<string, unknown>)
      : {};
  const fieldErrors: Record<string, { code?: string; message?: string }> = {};
  for (const [k, v] of Object.entries(nestedData)) {
    if (v && typeof v === 'object') {
      const fv = v as Record<string, unknown>;
      fieldErrors[k] = {
        code: typeof fv.code === 'string' ? fv.code : undefined,
        message: typeof fv.message === 'string' ? fv.message : undefined,
      };
    }
  }
  return { status, rawMessage, fieldErrors };
}

export function isPocketBaseHttpError(err: unknown): boolean {
  const { status } = extractPbStatusAndData(err);
  return status > 0;
}

/**
 * 将 PocketBase ClientResponseError（含 response.data.<field>.code/message）映射为友好中文提示，
 * 避免向用户暴露笼统英文 "Failed to create record."。
 */
export function formatPocketBaseError(
  err: unknown,
  context: 'login' | 'register' | 'general' = 'general',
): FormattedPbError {
  const { status, rawMessage, fieldErrors } = extractPbStatusAndData(err);
  const messages: string[] = [];
  let isDuplicateEmail = false;

  for (const [field, detail] of Object.entries(fieldErrors)) {
    const code = detail.code || '';
    const msg = detail.message || '';
    if (field === 'email') {
      if (
        code === 'validation_not_unique' ||
        /already in use|unique|already exists/i.test(msg)
      ) {
        isDuplicateEmail = true;
        messages.push('该邮箱已注册，请直接切换到「登录」页签登录');
      } else if (
        code === 'validation_is_email' ||
        code === 'validation_invalid_email' ||
        /valid email/i.test(msg)
      ) {
        messages.push('邮箱格式不正确，请检查后再试');
      } else if (code === 'validation_required') {
        messages.push('请填写邮箱地址');
      } else {
        messages.push('邮箱填写有误，请检查后重试');
      }
      continue;
    }

    if (field === 'password') {
      if (
        code === 'validation_min_text_constraint' ||
        code === 'validation_length_out_of_range' ||
        /at least|minimum|length/i.test(msg)
      ) {
        messages.push('密码至少需要 8 位字符，请重新输入');
      } else if (code === 'validation_required') {
        messages.push('请填写密码（至少 8 位）');
      } else {
        messages.push('密码不符合要求，请使用至少 8 位字符');
      }
      continue;
    }

    if (field === 'passwordConfirm') {
      messages.push('两次输入的密码不一致，请重试');
      continue;
    }

    if (field === 'birth_year') {
      messages.push('出生年份需在 1920–2025 年之间');
      continue;
    }

    if (field === 'name') {
      if (code === 'validation_max_text_constraint' || code === 'validation_length_out_of_range') {
        messages.push('姓名 / 昵称过长，请控制在 255 字以内');
      } else {
        messages.push('请填写有效的姓名或昵称');
      }
      continue;
    }

    if (field === 'role') {
      messages.push('当前账号身份配置不受支持，请刷新页面后重试');
      continue;
    }

    if (field === 'track') {
      messages.push('工作台档位选择无效，请重新选择');
      continue;
    }

    const label = PB_FIELD_LABELS[field] || field;
    messages.push(`${label}填写有误，请检查后重试`);
  }

  const deduped = Array.from(new Set(messages));
  if (deduped.length > 0) {
    return { message: deduped.join('；'), isDuplicateEmail };
  }

  if (
    status === 0 ||
    /failed to fetch|networkerror|load failed|fetch failed|abort/i.test(rawMessage)
  ) {
    return {
      message: '无法连接到本地服务，请确认 PocketBase 服务已启动',
      isNetworkError: true,
    };
  }

  if (context === 'login' && (status === 400 || /failed to authenticate/i.test(rawMessage))) {
    return { message: '邮箱或密码不正确，请检查后重试' };
  }

  if (status === 403) {
    return { message: '当前操作未获授权，请检查账号权限后再试' };
  }

  if (status === 404) {
    return { message: '未找到对应记录，请刷新页面后重试' };
  }

  if (status === 429) {
    return { message: '操作过于频繁，请稍等片刻后再试' };
  }

  if (status >= 500) {
    return { message: `服务暂时不可用（HTTP ${status}），请稍后重试` };
  }

  // 若服务端返回的是已中文化的业务提示则保留，否则回退为友好中文，严禁裸露英文 "Failed to create record."
  if (rawMessage && /[\u4e00-\u9fa5]/.test(rawMessage)) {
    return { message: rawMessage };
  }

  if (context === 'register') {
    return { message: '注册未能完成，请检查邮箱、出生年份（1920–2025）和至少 8 位密码后重试' };
  }
  if (context === 'login') {
    return { message: '登录未能完成，请检查邮箱和密码后重试' };
  }
  return { message: '操作未能完成，请检查输入后重试' };
}

export async function loginPocketBase(email: string, password: string) {
  return pb.collection('users').authWithPassword(email, password);
}

export async function registerPocketBase(params: {
  email: string;
  password: string;
  name: string;
  role: UserRole;
  track: Track;
  birth_year: number;
}) {
  await pb.collection('users').create({
    email: params.email,
    password: params.password,
    passwordConfirm: params.password,
    name: params.name,
    role: params.role,
    track: params.track,
    birth_year: params.birth_year,
  });
  return pb.collection('users').authWithPassword(params.email, params.password);
}

function escapeFilter(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function computeElapsedMin(isoTime?: string): number {
  if (!isoTime) return 0;
  const normalized = isoTime.includes('T') ? isoTime : isoTime.replace(' ', 'T');
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.round((Date.now() - ms) / 60000));
}

function formatShortTime(isoTime?: string): string {
  if (!isoTime) return '';
  return isoTime.slice(0, 16).replace('T', ' ');
}

function mapCanonicalToolToZone(tool?: unknown): 'prompt' | 'compare' | 'prototype' | 'exam' | 'tools' {
  const s = String(tool || '');
  if (s.includes('工具卡')) return 'tools';
  if (s.includes('考卷')) return 'exam';
  if (s.includes('对照')) return 'compare';
  if (s.includes('原型') || s.includes('看图')) return 'prototype';
  return 'prompt';
}

function normalizeLecturePayload(
  contentId: string,
  rec: Record<string, unknown>,
  rawPayload: Record<string, unknown>,
  rawTracks: Track[],
) {
  const rawActs = Array.isArray(rawPayload.acts) ? (rawPayload.acts as Array<Record<string, unknown>>) : [];
  const acts = rawActs.map((a, idx) => {
    const rawDo = (a.do_step && typeof a.do_step === 'object' ? a.do_step : {}) as Record<string, unknown>;
    const rawCheck = a.check;
    const checkStr =
      typeof rawCheck === 'string'
        ? rawCheck
        : rawCheck && typeof rawCheck === 'object'
          ? String((rawCheck as Record<string, unknown>).text || '已完成本幕验证')
          : '已完成本幕验证';
    const diagramHint = typeof a.diagram_hint === 'string' ? a.diagram_hint : '';
    const diagramSteps = Array.isArray(a.diagram_steps) && a.diagram_steps.length > 0
      ? (a.diagram_steps as string[])
      : diagramHint
        ? diagramHint
            .split(/[→\->；;，,、]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 4)
        : [String(a.title || `第 ${idx + 1} 幕`), String(rawDo.tool || '造物台动手'), '核验结果'];
    return {
      act_no: typeof a.act_no === 'number' ? a.act_no : idx + 1,
      title: String(a.title || `第 ${idx + 1} 幕`),
      title_en: typeof a.title_en === 'string' && a.title_en.trim() ? a.title_en : undefined,
      narration: String(a.narration || a.explain_md || ''),
      narration_en: typeof a.narration_en === 'string' && a.narration_en.trim() ? a.narration_en : undefined,
      classmate_question: String(a.classmate_question || a.lead || '这一步具体该怎么动手试呢？'),
      classmate_question_en:
        typeof a.classmate_question_en === 'string' && a.classmate_question_en.trim()
          ? a.classmate_question_en
          : undefined,
      classmate_answer: a.classmate_answer
        ? String(a.classmate_answer)
        : diagramHint || undefined,
      classmate_answer_en:
        typeof a.classmate_answer_en === 'string' && a.classmate_answer_en.trim()
          ? a.classmate_answer_en
          : undefined,
      do_step: {
        label: String(rawDo.label || (rawDo.tool ? `去${rawDo.tool}动手试` : '去造物台动手试')),
        target_zone: (rawDo.target_zone as 'prompt' | 'compare' | 'prototype' | 'exam' | 'tools') || mapCanonicalToolToZone(rawDo.tool),
        instruction: String(rawDo.instruction || ''),
      },
      do_step_en: typeof a.do_step_en === 'string' && a.do_step_en.trim() ? a.do_step_en : undefined,
      check: checkStr,
      check_en: typeof a.check_en === 'string' && a.check_en.trim() ? a.check_en : undefined,
      diagram_steps: diagramSteps.length > 0 ? diagramSteps : ['理解现象', '动手修改', '考卷核验'],
    };
  });
  return {
    id: String(rawPayload.id || contentId),
    type: 'lecture' as const,
    version: String(rec.version || rawPayload.version || '0.1.0'),
    status: String(rec.status || rawPayload.status || 'draft') as ContentStatus,
    title: String(rawPayload.title || rec.title || contentId),
    title_en:
      typeof rawPayload.title_en === 'string' && rawPayload.title_en.trim()
        ? rawPayload.title_en
        : undefined,
    summary: String(rawPayload.summary || rec.summary || ''),
    summary_en:
      typeof rawPayload.summary_en === 'string' && rawPayload.summary_en.trim()
        ? rawPayload.summary_en
        : undefined,
    body_en:
      typeof rawPayload.body_en === 'string' && rawPayload.body_en.trim()
        ? rawPayload.body_en
        : undefined,
    key_points_en: Array.isArray(rawPayload.key_points_en)
      ? (rawPayload.key_points_en as string[])
      : undefined,
    tracks: Array.isArray(rawPayload.tracks) ? (rawPayload.tracks as Track[]) : rawTracks,
    related_cards: Array.isArray(rawPayload.related_cards) ? (rawPayload.related_cards as string[]) : [],
    acts,
    authors: Array.isArray(rec.authors) ? (rec.authors as string[]) : ['教研团队'],
    updated_at: String(rawPayload.updated_at || formatShortTime(String(rec.updated || '')) || '2026-12-14'),
  };
}

function normalizeRangePayload(
  contentId: string,
  rec: Record<string, unknown>,
  rawPayload: Record<string, unknown>,
  rawTracks: Track[],
) {
  const sampleCases = Array.isArray(rawPayload.sample_exam_cases)
    ? (rawPayload.sample_exam_cases as Array<{
        question: string;
        expected_behavior: string;
        expect_refusal?: boolean;
        expected_keywords?: string[];
      }>)
    : [];
  const sampleTrap = String(
    rawPayload.sample_trap_input || sampleCases[0]?.question || '请测试这个故障场景的边界输入',
  );
  const expectedKws = Array.isArray(rawPayload.expected_fix_keywords)
    ? (rawPayload.expected_fix_keywords as string[])
    : sampleCases.flatMap((c) => c.expected_keywords || []);
  const hints =
    Array.isArray(rawPayload.hints) && rawPayload.hints.length > 0
      ? (rawPayload.hints as string[])
      : [
          `L1 现象定位：观察上面的报错输出，对照「${String(rawPayload.symptom || '故障现象')}」找出问题出在哪一句。`,
          `L2 指令拆解：看看初始提示词里，是不是少了明确的边界约束或输出规则？`,
          `L3 修补思路：对照过关条件「${String(rawPayload.pass_rule || '补全防线规则')}」，用你自己的话改写提示词。`,
          'L4 考卷复验：点击下方「跑 /build/exam 验收过关」，确认旧指令翻车、新指令稳定通过。',
        ];
  return {
    id: String(rawPayload.id || contentId),
    type: 'range' as const,
    version: String(rec.version || rawPayload.version || '0.1.0'),
    status: String(rec.status || rawPayload.status || 'draft') as ContentStatus,
    title: String(rawPayload.title || rec.title || contentId),
    title_en:
      typeof rawPayload.title_en === 'string' && rawPayload.title_en.trim()
        ? rawPayload.title_en
        : undefined,
    summary: String(rawPayload.summary || rec.summary || ''),
    summary_en:
      typeof rawPayload.summary_en === 'string' && rawPayload.summary_en.trim()
        ? rawPayload.summary_en
        : undefined,
    body_en:
      typeof rawPayload.body_en === 'string' && rawPayload.body_en.trim()
        ? rawPayload.body_en
        : undefined,
    key_points_en: Array.isArray(rawPayload.key_points_en)
      ? (rawPayload.key_points_en as string[])
      : undefined,
    tracks: Array.isArray(rawPayload.tracks) ? (rawPayload.tracks as Track[]) : rawTracks,
    broken_prompt: String(rawPayload.broken_prompt || ''),
    broken_prompt_en:
      typeof rawPayload.broken_prompt_en === 'string' && rawPayload.broken_prompt_en.trim()
        ? rawPayload.broken_prompt_en
        : undefined,
    symptom: String(rawPayload.symptom || ''),
    symptom_en:
      typeof rawPayload.symptom_en === 'string' && rawPayload.symptom_en.trim()
        ? rawPayload.symptom_en
        : undefined,
    hint_ladder_id: String(rawPayload.hint_ladder_id || 'hints-s3-senior'),
    hints,
    pass_rule: String(rawPayload.pass_rule || ''),
    pass_rule_en:
      typeof rawPayload.pass_rule_en === 'string' && rawPayload.pass_rule_en.trim()
        ? rawPayload.pass_rule_en
        : undefined,
    sample_trap_input: sampleTrap,
    expected_fix_keywords: expectedKws,
    sample_exam_cases: sampleCases,
    authors: Array.isArray(rec.authors) ? (rec.authors as string[]) : ['教研团队'],
    updated_at: String(rawPayload.updated_at || formatShortTime(String(rec.updated || '')) || '2026-12-14'),
  };
}

function mapPbContentItem(rec: Record<string, unknown>): ContentItemWrapper {
  const rawStations = Array.isArray(rec.stations) ? rec.stations : [];
  const stations = rawStations
    .map((s) => Number(s) as StationNumber)
    .filter((n) => n >= 1 && n <= 6);
  const rawTracks = Array.isArray(rec.tracks) ? (rec.tracks as Track[]) : (['junior', 'senior'] as Track[]);
  const rawPayload = (rec.payload && typeof rec.payload === 'object'
    ? rec.payload
    : {}) as Record<string, unknown>;
  const contentId = String(rec.content_id || rec.id);
  const contentType = String(rec.content_type || 'card') as D6ContentType;
  const domain = (rec.domain || rawPayload.domain || 'market') as Domain;
  const strand = (rec.strand || rawPayload.strand || 'main') as Strand;

  const normalizedPayload =
    contentType === 'card'
      ? {
          id: contentId,
          type: 'card',
          version: String(rec.version || rawPayload.version || '0.1.0'),
          status: String(rec.status || 'draft') as ContentStatus,
          locale: String(rec.locale || 'zh-CN'),
          updated_at: String(rawPayload.updated_at || formatShortTime(String(rec.updated || '')) || '2026-12-13'),
          authors: Array.isArray(rec.authors) ? (rec.authors as string[]) : ['教研团队'],
          title: String(rawPayload.title || rec.title || contentId),
          title_en:
            typeof rawPayload.title_en === 'string' && rawPayload.title_en.trim()
              ? rawPayload.title_en
              : undefined,
          summary: String(rawPayload.summary || rec.summary || ''),
          summary_en:
            typeof rawPayload.summary_en === 'string' && rawPayload.summary_en.trim()
              ? rawPayload.summary_en
              : undefined,
          domain,
          strand,
          stations: stations.length > 0 ? stations : ([2] as StationNumber[]),
          tracks: rawTracks,
          difficulty: (rawPayload.difficulty || rec.difficulty || 'core') as 'intro' | 'core' | 'advanced',
          read_minutes: Number(rawPayload.read_minutes || 2),
          body_md: String(rawPayload.body_md || ''),
          body_en:
            typeof rawPayload.body_en === 'string' && rawPayload.body_en.trim()
              ? rawPayload.body_en
              : undefined,
          key_points: Array.isArray(rawPayload.key_points) ? (rawPayload.key_points as string[]) : [],
          key_points_en: Array.isArray(rawPayload.key_points_en)
            ? (rawPayload.key_points_en as string[])
            : undefined,
          do_it: (rawPayload.do_it as ContentItemWrapper['payload'] | null) ?? null,
          do_it_en:
            rawPayload.do_it_en && typeof rawPayload.do_it_en === 'object'
              ? (rawPayload.do_it_en as { text: string; produces?: string; tool?: string | null })
              : null,
          check_it: (rawPayload.check_it as ContentItemWrapper['payload'] | null) ?? null,
          check_it_en:
            rawPayload.check_it_en && typeof rawPayload.check_it_en === 'object'
              ? (rawPayload.check_it_en as { text: string; pass_signal?: string })
              : null,
          example: rawPayload.example as { bad: string; good: string } | undefined,
          example_en:
            rawPayload.example_en && typeof rawPayload.example_en === 'object'
              ? (rawPayload.example_en as { bad: string; good: string })
              : undefined,
          related_cards: rawPayload.related_cards as string[] | undefined,
          stuck_point_ids: rawPayload.stuck_point_ids as string[] | undefined,
        }
      : contentType === 'lecture'
        ? normalizeLecturePayload(contentId, rec, rawPayload, rawTracks)
        : contentType === 'range'
          ? normalizeRangePayload(contentId, rec, rawPayload, rawTracks)
          : {
              ...rawPayload,
              id: String(rawPayload.id || contentId),
              status: String(rec.status || rawPayload.status || 'draft'),
            };

  return {
    id: contentId,
    pb_id: String(rec.id),
    content_type: contentType,
    status: String(rec.status || 'draft') as ContentStatus,
    title: String(rec.title || rawPayload.title || contentId),
    title_en:
      typeof rawPayload.title_en === 'string' && rawPayload.title_en.trim()
        ? rawPayload.title_en
        : undefined,
    summary: String(rec.summary || rawPayload.summary || ''),
    summary_en:
      typeof rawPayload.summary_en === 'string' && rawPayload.summary_en.trim()
        ? rawPayload.summary_en
        : undefined,
    stations,
    tracks: rawTracks,
    domain,
    strand,
    authors: Array.isArray(rec.authors) ? (rec.authors as string[]) : ['教研团队'],
    updated_at: formatShortTime(String(rec.updated || '')) || '2026-12-13',
    review_note: rec.review_note ? String(rec.review_note) : undefined,
    reviewed_by: Array.isArray(rec.reviewed_by) && rec.reviewed_by.length > 0
      ? String((rec.reviewed_by as string[]).join(', '))
      : undefined,
    publish_gate_ok: typeof rec.publish_gate_ok === 'boolean' ? rec.publish_gate_ok : undefined,
    payload: normalizedPayload as ContentItemWrapper['payload'],
  };
}

function mapPbScoreToPreview(
  score: Record<string, unknown>,
  track: Track,
): PreviewResponse {
  const trackCfg = getTrackConfig(track);
  const missingList = Array.isArray(score.missing_evidence_list)
    ? (score.missing_evidence_list as string[])
    : [];
  const total = Number(score.total ?? 0);
  if (trackCfg.review_display.mode === 'missing_evidence_only') {
    return {
      display_mode: 'missing_evidence_only',
      submission_id: String(score.submission),
      rubric_id: String(score.rubric_id || 'rubric-s2-junior'),
      rubric_version: String(score.rubric_version || '0.1.0'),
      prompt_version: String(score.prompt_version || '0.1.0'),
      missing_evidence_list: missingList,
      encouragement: '已完成本版本预演，修改并保存新版本后可再次预演。',
      upgrade_hint: total >= 85,
    };
  }
  return {
    display_mode: 'ai_estimate',
    submission_id: String(score.submission),
    rubric_id: String(score.rubric_id || 'rubric-s2-senior'),
    rubric_version: String(score.rubric_version || '0.1.0'),
    prompt_version: String(score.prompt_version || '0.1.0'),
    estimated_total: total,
    pass_score: 70,
    dimensions: Array.isArray(score.dimensions)
      ? (score.dimensions as PreviewDimensionScore[])
      : [],
    missing_evidence_list: missingList,
    encouragement: '已完成本版本预演，修改并创建新版本后可再次预演。',
    disclaimer: trackCfg.review_display.disclaimer ?? 'AI 预估参考分，正式分以真人导师为准',
  };
}

function mapPbMessagesToExplain(messages: unknown[]): ExplainMessage[] {
  return messages.map((raw, idx) => {
    const m = (raw || {}) as Record<string, unknown>;
    const speaker = String(m.speaker || 'tutor');
    const meta = (m.meta || {}) as Record<string, unknown>;
    return {
      id: `pb-msg-${idx}-${String(m.at || '')}`,
      role: speaker === 'kid' ? 'kid' : speaker === 'human_mentor' ? 'human_mentor' : 'ai_mentor',
      text: String(m.text || ''),
      hint_level: typeof meta.hint_level === 'number' ? (meta.hint_level as 0 | 1 | 2 | 3) : undefined,
      card_ids: Array.isArray(meta.card_ids) ? (meta.card_ids as string[]) : undefined,
      created_at: formatShortTime(String(m.at || '')) || '已记录',
    };
  });
}

export interface HydratedKidWorkspace {
  project: ProjectRecord;
  progressList: StationProgress[];
  submissions: SubmissionRecord[];
  explainMessages: ExplainMessage[];
  explainSessionId?: string;
  hintLevel: 0 | 1 | 2 | 3;
  cardUsages: CardUsageRecord[];
  handRaises: HandRaiseRecord[];
  contentItems: ContentItemWrapper[];
  twins: RealPersonTwin[];
  predictions: PredictionRecord[];
  panelRuns: PanelRunRecord[];
  builds: BuildVersionRecord[];
  learningProgress: LearningProgressState;
}

export async function loadKidWorkspaceFromPb(user: UserAccount): Promise<HydratedKidWorkspace> {
  const safeTrack = normalizeTrack(user.track);
  const trackCfg = getTrackConfig(safeTrack);
  const ownerFilter = `owner = "${escapeFilter(user.id)}"`;

  const [projectsRaw, contentRaw] = await Promise.all([
    pb.collection('projects').getFullList({ filter: ownerFilter, sort: '-created' }),
    pb.collection('content_items').getFullList({ filter: 'status = "published"' }),
  ]);

  let projRec = projectsRaw[0] as Record<string, unknown> | undefined;
  if (!projRec) {
    const safeOwnerName = (user.name || '新用户').trim().slice(0, 50) || '新用户';
    projRec = (await pb.collection('projects').create({
      owner: user.id,
      title: `${safeOwnerName}的创业项目`,
      current_station: 1,
      status: 'active',
    })) as unknown as Record<string, unknown>;
    const st1 = (await pb.collection('stations').create({
      project: String(projRec.id),
      station: 1,
      status: 'active',
      return_count: 0,
      hint_level_max: 0,
    })) as unknown as Record<string, unknown>;
    await pb.collection('submissions').create({
      owner: user.id,
      station: String(st1.id),
      version: 1,
      template_id: `tpl-s1-${safeTrack}`,
      template_version: '0.1.0',
      content: {},
      status: 'draft',
    });
  }

  const projectId = String(projRec.id);
  const currentStation = Number(projRec.current_station || 1) as StationNumber;
  const project: ProjectRecord = {
    id: projectId,
    owner: user.id,
    title: String(projRec.title || `${user.name}的项目`),
    vision: '从真实生活烦恼出发，用真人原话与动手实验打磨作品。',
    current_station: currentStation,
    status: projRec.status === 'archived' ? 'completed' : 'active',
    created_at: formatShortTime(String(projRec.created || '')).slice(0, 10) || '2026-12-13',
  };

  const [
    stationsRaw,
    submissionsRaw,
    evidenceRaw,
    feedbackRaw,
    scoresRaw,
    sessionsRaw,
    usagesRaw,
    handRaisesRaw,
    receiptsRaw,
    twinsRaw,
    predictionsRaw,
    panelRunsRaw,
    buildsRaw,
    remoteLearningProgress,
  ] = await Promise.all([
    pb.collection('stations').getFullList({ filter: `project = "${escapeFilter(projectId)}"`, sort: 'station' }),
    pb.collection('submissions').getFullList({ filter: ownerFilter, sort: 'version' }),
    pb.collection('evidence').getFullList({ filter: ownerFilter }),
    pb.collection('feedback').getFullList({ sort: '-created' }),
    pb.collection('rubric_scores').getFullList({ sort: '-created' }),
    pb.collection('tutor_sessions').getFullList({
      filter: `project = "${escapeFilter(projectId)}" && mode = "explain"`,
      sort: '-updated',
    }),
    pb.collection('card_usages').getFullList({ filter: `project = "${escapeFilter(projectId)}"` }),
    pb.collection('hand_raises').getFullList({ filter: `project = "${escapeFilter(projectId)}"`, sort: '-created' }),
    pb
      .collection('receipts')
      .getFullList({ filter: ownerFilter, sort: '-created' })
      .catch(() => []),
    pb
      .collection('twins')
      .getFullList({ filter: `project = "${escapeFilter(projectId)}"`, sort: '-created' })
      .catch(() => []),
    pb
      .collection('predictions')
      .getFullList({ filter: `project = "${escapeFilter(projectId)}"`, sort: '-created' })
      .catch(() => []),
    pb
      .collection('panel_runs')
      .getFullList({ filter: `project_id = "${escapeFilter(projectId)}"`, sort: '-created' })
      .catch(() => []),
    pb
      .collection('builds')
      .getFullList({ filter: `project = "${escapeFilter(projectId)}"`, sort: 'version,created' })
      .catch(() => []),
    loadLearningProgressFromPb(user.id, projectId),
  ]);

  const receiptByEv = new Map<string, EvidenceReceiptRecord>();
  for (const raw of receiptsRaw) {
    const r = raw as unknown as Record<string, unknown>;
    const evId = String(r.evidence || '');
    if (!evId || receiptByEv.has(evId)) continue;
    receiptByEv.set(evId, {
      id: String(r.id),
      evidence_id: evId,
      expires_at: String(r.expires_at || ''),
      status: String(r.status || 'pending') as ReceiptStatus,
      respondent_quote: r.respondent_quote ? String(r.respondent_quote) : undefined,
      want_score: typeof r.want_score === 'number' ? r.want_score : null,
      confirmed_at: r.confirmed_at ? formatShortTime(String(r.confirmed_at)) : undefined,
      device_hint: r.device_hint ? String(r.device_hint) : undefined,
      suspicious: Boolean(r.suspicious),
      exempt_reason: r.exempt_reason ? String(r.exempt_reason) : undefined,
    });
  }

  const stationById = new Map<string, Record<string, unknown>>();
  const stationByNum = new Map<number, Record<string, unknown>>();
  for (const s of stationsRaw) {
    const rec = s as unknown as Record<string, unknown>;
    stationById.set(String(rec.id), rec);
    stationByNum.set(Number(rec.station), rec);
  }

  const progressList: StationProgress[] = trackCfg.stations.map((stSpec) => {
    const rec = stationByNum.get(stSpec.station);
    let visualStatus: StationVisualState = 'locked';
    if (rec) {
      const rawSt = String(rec.status || 'active');
      if (rawSt === 'passed') visualStatus = 'passed';
      else if (stSpec.station === currentStation) visualStatus = 'current';
      else visualStatus = 'available';
    } else if (stSpec.station === currentStation) {
      visualStatus = 'current';
    } else if (trackCfg.navigation.allow_free_jump) {
      visualStatus = 'available';
    }
    return {
      pb_station_id: rec ? String(rec.id) : undefined,
      station: stSpec.station,
      status: visualStatus,
      elapsed_minutes: rec ? computeElapsedMin(String(rec.started_at || rec.created || '')) : 0,
      return_count: rec ? Number(rec.return_count || 0) : 0,
      hint_level_max: rec ? (Math.min(3, Math.max(0, Number(rec.hint_level_max || 0))) as 0 | 1 | 2 | 3) : 0,
    };
  });

  const evBySub = new Map<string, EvidenceItem[]>();
  for (const raw of evidenceRaw) {
    const e = raw as unknown as Record<string, unknown>;
    const subId = String(e.submission);
    const list = evBySub.get(subId) || [];
    const evId = String(e.id);
    const directReceiptStatus = e.receipt_status ? String(e.receipt_status) : '';
    const fallbackEvReceipt: EvidenceReceiptRecord | null =
      directReceiptStatus && directReceiptStatus !== 'none'
        ? {
            id: `ev-rcpt-${evId}`,
            evidence_id: evId,
            expires_at: '',
            status: directReceiptStatus as ReceiptStatus,
            respondent_quote: e.receipt_quote ? String(e.receipt_quote) : undefined,
            want_score:
              typeof e.receipt_want_score === 'number' && e.receipt_want_score > 0
                ? e.receipt_want_score
                : null,
            exempt_reason: e.receipt_exempt_reason ? String(e.receipt_exempt_reason) : undefined,
          }
        : null;
    list.push({
      id: evId,
      submission_id: subId,
      type: String(e.type) as ValidEvidenceType,
      section: String(e.section || 'interviews'),
      item: typeof e.item === 'number' ? e.item : undefined,
      text: e.text ? String(e.text) : undefined,
      speaker: e.speaker ? String(e.speaker) : undefined,
      url: e.url ? String(e.url) : undefined,
      created_at: formatShortTime(String(e.created || '')).slice(0, 10),
      receipt: receiptByEv.get(evId) ?? fallbackEvReceipt,
      receipt_exempt: Boolean(e.receipt_exempt),
      receipt_exempt_reason: e.receipt_exempt_reason ? String(e.receipt_exempt_reason) : undefined,
      receipt_exempt_by: e.receipt_exempt_by ? String(e.receipt_exempt_by) : undefined,
    });
    evBySub.set(subId, list);
  }

  const fbBySub = new Map<string, MentorFeedbackRecord[]>();
  for (const raw of feedbackRaw) {
    const f = raw as unknown as Record<string, unknown>;
    const subId = String(f.submission);
    const dec = String(f.decision || '');
    const list = fbBySub.get(subId) || [];
    list.push({
      id: String(f.id),
      submission_id: subId,
      author_name: '真人导师',
      decision: dec === 'passed' ? 'pass' : dec === 'returned' ? 'return' : 'comment',
      body: String(f.body || ''),
      created_at: formatShortTime(String(f.created || '')),
    });
    fbBySub.set(subId, list);
  }

  const aiPreviewBySub = new Map<string, PreviewResponse>();
  for (const raw of scoresRaw) {
    const s = raw as unknown as Record<string, unknown>;
    const subId = String(s.submission);
    if (String(s.scorer_type) === 'ai_estimate' && !aiPreviewBySub.has(subId)) {
      aiPreviewBySub.set(subId, mapPbScoreToPreview(s, safeTrack));
    }
  }

  const submissions: SubmissionRecord[] = [];
  for (const raw of submissionsRaw) {
    const sub = raw as unknown as Record<string, unknown>;
    const stRec = stationById.get(String(sub.station));
    if (!stRec) continue;
    const subId = String(sub.id);
    submissions.push({
      id: subId,
      pb_station_id: String(sub.station),
      project_id: projectId,
      owner: String(sub.owner),
      station: Number(stRec.station) as StationNumber,
      version: Number(sub.version || 1),
      template_id: String(sub.template_id || `tpl-s${stRec.station}-${user.track}`),
      content: (sub.content && typeof sub.content === 'object' ? sub.content : {}) as Record<string, unknown>,
      status: String(sub.status || 'draft') as SubmissionRecord['status'],
      submitted_at: sub.submitted_at ? formatShortTime(String(sub.submitted_at)) : undefined,
      claimed_by: sub.claimed_by ? String(sub.claimed_by) : null,
      claimed_at: sub.claimed_at ? String(sub.claimed_at) : null,
      evidence: evBySub.get(subId) || [],
      preview_result: aiPreviewBySub.get(subId) ?? null,
      feedbacks: fbBySub.get(subId) || [],
    });
  }

  const curExplainSession =
    (sessionsRaw.find((s) => Number((s as unknown as Record<string, unknown>).station) === currentStation) as
      | Record<string, unknown>
      | undefined) ?? (sessionsRaw[0] as unknown as Record<string, unknown> | undefined);

  const explainMessages = curExplainSession && Array.isArray(curExplainSession.messages)
    ? mapPbMessagesToExplain(curExplainSession.messages)
    : [];
  const curStationRec = stationByNum.get(currentStation);
  const hintLevel = Math.min(
    3,
    Math.max(0, Number(curExplainSession?.hint_level_used ?? curStationRec?.hint_level_max ?? 0)),
  ) as 0 | 1 | 2 | 3;

  const cardUsages: CardUsageRecord[] = usagesRaw.map((raw) => {
    const u = raw as unknown as Record<string, unknown>;
    return {
      id: String(u.id),
      owner: String(u.owner),
      project_id: String(u.project),
      station: Number(u.station) as StationNumber,
      card_id: String(u.card_id),
      domain: String(u.domain || 'market') as Domain,
      verified_by_kid: Boolean(u.verified_by_kid),
      verified_at: u.verified_at ? formatShortTime(String(u.verified_at)).slice(0, 10) : undefined,
    };
  });

  const handRaises: HandRaiseRecord[] = handRaisesRaw.map((raw) => {
    const h = raw as unknown as Record<string, unknown>;
    return {
      id: String(h.id),
      owner: String(h.owner),
      kid_name: user.name,
      project_id: String(h.project),
      project_title: project.title,
      station: Number(h.station) as StationNumber,
      reason: String(h.reason || 'kid_raised'),
      note: String(h.note || ''),
      status: String(h.status || 'open') as HandRaiseRecord['status'],
      claimed_by: h.claimed_by ? String(h.claimed_by) : null,
      created_at: formatShortTime(String(h.created || '')),
    };
  });

  const contentItems = contentRaw.map((r) => mapPbContentItem(r as unknown as Record<string, unknown>));

  const twins: RealPersonTwin[] = twinsRaw.map((raw) => {
    const t = raw as unknown as Record<string, unknown>;
    const stanceObj = (t.stance && typeof t.stance === 'object' ? t.stance : {}) as Record<string, unknown>;
    const rawFacts = Array.isArray(t.facts) ? (t.facts as Array<Record<string, unknown>>) : [];
    const rawQuotes = Array.isArray(t.quotes) ? (t.quotes as Array<Record<string, unknown>>) : [];
    return {
      id: String(t.id),
      project_id: String(t.project || projectId),
      persona_label: String(t.persona_label || '受访者分身'),
      source_speaker: String(t.persona_label || '受访者').split('·')[0].trim(),
      quotes: rawQuotes.map((q, idx) => ({
        id: String(q.id || `q${idx + 1}`),
        text: String(q.text || ''),
        source_evidence_id: q.source_evidence_id ? String(q.source_evidence_id) : undefined,
      })),
      facts: rawFacts.map((f, idx) => ({
        id: String(f.id || `f${idx + 1}`),
        text: String(f.content ?? f.text ?? ''),
        quote_ids: Array.isArray(f.quote_ids) ? (f.quote_ids as string[]) : [],
      })),
      unknowns: Array.isArray(t.unknowns) ? (t.unknowns as string[]) : [],
      pending_questions: Array.isArray(t.to_ask_list) ? (t.to_ask_list as string[]) : [],
      stance: (stanceObj.current as StanceLevel) || 'indifferent',
      created_at: formatShortTime(String(t.created || '')).slice(0, 10),
      updated_at: formatShortTime(String(t.updated || '')).slice(0, 10),
    };
  });

  const twinLabelById = new Map(twins.map((t) => [t.id, t.persona_label]));
  const predictions: PredictionRecord[] = predictionsRaw.map((raw) => {
    const p = raw as unknown as Record<string, unknown>;
    const rawItems = Array.isArray(p.items) ? (p.items as Array<Record<string, unknown>>) : [];
    const items: PredictionItem[] = rawItems.map((it, idx) => ({
      id: String(it.id || `p${idx + 1}`),
      type: String(it.type || 'stuck_point') as PredictionItem['type'],
      claim: String(it.claim || ''),
      predicted_want:
        typeof it.predicted_value === 'number'
          ? it.predicted_value
          : typeof it.predicted_want === 'number'
            ? it.predicted_want
            : undefined,
      predicted_pay: typeof it.predicted_pay === 'boolean' ? it.predicted_pay : undefined,
      confidence: (Number(it.confidence) as 0.5 | 0.7 | 0.9) || 0.7,
    }));
    const rawActual = Array.isArray(p.actual) ? (p.actual as Array<Record<string, unknown>>) : null;
    const actual: PredictionActualItem[] | null = rawActual
      ? rawActual.map((a) => ({
          item_id: String(a.item_id || ''),
          happened: typeof a.happened === 'boolean' ? a.happened : undefined,
          actual_want:
            typeof a.actual_score === 'number'
              ? a.actual_score
              : typeof a.actual_want === 'number'
                ? a.actual_want
                : undefined,
          actual_quote: a.actual_quote ? String(a.actual_quote) : undefined,
          quote_hit:
            typeof a.kid_match === 'boolean'
              ? a.kid_match
              : typeof a.quote_hit === 'boolean'
                ? a.quote_hit
                : undefined,
          from_receipt:
            typeof a.verified_by_receipt === 'boolean'
              ? a.verified_by_receipt
              : typeof a.from_receipt === 'boolean'
                ? a.from_receipt
                : undefined,
          unverified_notice: a.verified_by_receipt === false ? true : undefined,
        }))
      : null;
    const rawScore = p.score && typeof p.score === 'object' ? (p.score as Record<string, unknown>) : null;
    const score = rawScore
      ? {
          accuracy: Number(rawScore.accuracy ?? 0),
          brier_avg:
            typeof rawScore.mean_brier === 'number'
              ? rawScore.mean_brier
              : typeof rawScore.brier_avg === 'number'
                ? rawScore.brier_avg
                : null,
          overconfidence: Number(rawScore.overconfidence ?? 0),
          scored_count: items.filter((i) => i.type !== 'quote_guess').length,
          hit_count: Number(rawScore.hit_count ?? 0),
        }
      : null;
    const twinId = String(p.twin || '');
    return {
      id: String(p.id),
      project_id: String(p.project || projectId),
      twin_id: twinId,
      twin_label: twinLabelById.get(twinId) || '受访者分身',
      station: (Number(p.station) === 4 ? 4 : 3) as 3 | 4,
      items,
      locked_at: p.locked_at ? String(p.locked_at) : null,
      actual,
      score,
      unsealed_at: score ? formatShortTime(String(p.updated || '')).slice(0, 10) : null,
      created_at: formatShortTime(String(p.created || '')).slice(0, 10),
    };
  });

  const panelRuns: PanelRunRecord[] = panelRunsRaw.map((raw) =>
    mapPbPanelRun(raw as unknown as Record<string, unknown>, projectId, safeTrack),
  );

  const builds: BuildVersionRecord[] = buildsRaw
    .map((raw) => mapPbBuildRecord(raw as unknown as Record<string, unknown>, projectId))
    .filter((b): b is BuildVersionRecord => Boolean(b));

  const learningProgress = hydrateLearningProgressFromRemote(projectId, remoteLearningProgress);

  return {
    project,
    progressList,
    submissions,
    explainMessages,
    explainSessionId: curExplainSession ? String(curExplainSession.id) : undefined,
    hintLevel,
    cardUsages,
    handRaises,
    contentItems,
    twins,
    predictions,
    panelRuns,
    builds,
    learningProgress,
  };
}

export async function ensureStationOnPb(projectId: string, station: StationNumber): Promise<string> {
  const existing = await pb.collection('stations').getFullList({
    filter: `project = "${escapeFilter(projectId)}" && station = ${station}`,
  });
  if (existing.length > 0) return String(existing[0].id);
  const created = await pb.collection('stations').create({
    project: projectId,
    station,
    status: 'active',
    return_count: 0,
    hint_level_max: 0,
  });
  return String(created.id);
}

export async function createProjectOnPb(ownerId: string, title: string, track: Track) {
  const proj = await pb.collection('projects').create({
    owner: ownerId,
    title,
    current_station: 1,
    status: 'active',
  });
  const st1 = await pb.collection('stations').create({
    project: proj.id,
    station: 1,
    status: 'active',
    return_count: 0,
    hint_level_max: 0,
  });
  const sub = await pb.collection('submissions').create({
    owner: ownerId,
    station: st1.id,
    version: 1,
    template_id: `tpl-s1-${track}`,
    template_version: '0.1.0',
    content: {},
    status: 'draft',
  });
  return { proj, st1, sub };
}

export async function createSubmissionOnPb(payload: {
  owner: string;
  station: string;
  version: number;
  template_id: string;
  template_version?: string;
  content: Record<string, unknown>;
}) {
  if (!isPbAuthenticated()) return null;
  return pb.collection('submissions').create({
    owner: payload.owner,
    station: payload.station,
    version: payload.version,
    template_id: payload.template_id,
    template_version: payload.template_version || '0.1.0',
    content: payload.content,
    status: 'draft',
  });
}

export async function updateSubmissionContentOnPb(
  submissionId: string,
  content: Record<string, unknown>,
) {
  if (!isPbAuthenticated()) return null;
  return pb.collection('submissions').update(submissionId, { content });
}

/**
 * 页面卸载或切后台时使用 keepalive 立即发出未落库的草稿保存请求。
 */
export async function flushSubmissionContentKeepaliveOnPb(
  submissionId: string,
  content: Record<string, unknown>,
): Promise<boolean> {
  if (!isPbAuthenticated()) return false;
  const resp = await fetch(
    `${PB_URL}/api/collections/submissions/records/${encodeURIComponent(submissionId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pb.authStore.token}`,
      },
      body: JSON.stringify({ content }),
      keepalive: true,
    },
  );
  if (!resp.ok) {
    throw new Error(`自动保存失败 (HTTP ${resp.status})`);
  }
  return true;
}

export interface SubmitSubmissionResult {
  record: Record<string, unknown>;
  stationWarning?: string;
}

export async function submitSubmissionOnPb(
  submissionId: string,
  content: Record<string, unknown>,
  pbStationId?: string,
): Promise<SubmitSubmissionResult | null> {
  if (!isPbAuthenticated()) return null;
  const updated = (await pb.collection('submissions').update(submissionId, {
    content,
    status: 'submitted',
    submitted_at: new Date().toISOString(),
  })) as unknown as Record<string, unknown>;
  let stationWarning: string | undefined;
  if (pbStationId) {
    try {
      const stRec = await pb.collection('stations').getOne(pbStationId);
      const curStatus = String((stRec as unknown as Record<string, unknown>).status || '');
      if (curStatus === 'active' || curStatus === 'returned') {
        await pb.collection('stations').update(pbStationId, { status: 'submitted' });
      }
    } catch (err) {
      // 提交本身已成功；记录日志并返回可见提示，不静默吞错
      console.warn('[submit] 更新站状态失败', pbStationId, err);
      stationWarning = '作品已提交，但站点状态同步失败，请刷新页面或联系导师确认。';
    }
  }
  return { record: updated, stationWarning };
}

export async function createEvidenceOnPb(payload: {
  owner: string;
  submission: string;
  type: EvidenceType;
  section: string;
  item?: number;
  text?: string;
  speaker?: string;
  url?: string;
}) {
  assertEvidenceTypeAllowed(payload.type);
  if (!isPbAuthenticated()) return null;
  return pb.collection('evidence').create(payload);
}

export async function createHandRaiseOnPb(payload: {
  owner: string;
  project: string;
  station: StationNumber;
  note: string;
}) {
  if (!isPbAuthenticated()) return null;
  return pb.collection('hand_raises').create({
    owner: payload.owner,
    project: payload.project,
    station: payload.station,
    reason: 'kid_raised',
    note: payload.note,
    status: 'open',
  });
}

export async function upsertCardUsageOnPb(payload: {
  existingId?: string;
  owner: string;
  project: string;
  station: StationNumber;
  card_id: string;
  domain: Domain;
  verified_by_kid: boolean;
}) {
  if (!isPbAuthenticated()) return null;
  if (payload.existingId && !payload.existingId.startsWith('cu-')) {
    return pb.collection('card_usages').update(payload.existingId, {
      verified_by_kid: payload.verified_by_kid,
      verified_at: payload.verified_by_kid ? new Date().toISOString() : '',
    });
  }
  return pb.collection('card_usages').create({
    owner: payload.owner,
    project: payload.project,
    station: payload.station,
    card_id: payload.card_id,
    domain: payload.domain,
    verified_by_kid: payload.verified_by_kid,
    verified_at: payload.verified_by_kid ? new Date().toISOString() : '',
  });
}

// ==================== 导师台真进程接口 ====================

export interface HydratedMentorDesk {
  kids: MentorKidRow[];
  handRaises: HandRaiseRecord[];
  contentItems: ContentItemWrapper[];
}

export async function loadMentorDeskFromPb(): Promise<HydratedMentorDesk> {
  if (!isPbAuthenticated()) {
    throw new Error('UNAUTHORIZED: 导师尚未登录 PocketBase');
  }
  const token = pb.authStore.token;
  const [queueResp, handRaisesRaw, contentRaw, usersRaw] = await Promise.all([
    fetch(`${TUTOR_API_URL}/api/mentor/stuck-queue`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
    pb.collection('hand_raises').getFullList({ filter: 'status != "resolved"', sort: '-created' }),
    pb.collection('content_items').getFullList({ sort: 'status,content_id' }),
    pb.collection('users').getFullList({ perPage: 200 }),
  ]);

  if (!queueResp.ok) {
    const txt = await queueResp.text();
    throw new Error(`加载导师队列失败 (${queueResp.status}): ${txt}`);
  }
  const queueData = (await queueResp.json()) as {
    items: Array<{
      kid_id: string;
      kid_name: string;
      kid_email?: string;
      birth_year?: number | null;
      track: Track;
      project_id: string;
      project_title: string;
      current_station: StationNumber;
      elapsed_minutes: number;
      expected_median_minutes: number;
      hint_level_max: number;
      return_count: number;
      stuck_score: number;
      stuck_level: 'green' | 'orange' | 'red';
      open_hand_raises: number;
      hand_raise_note?: string;
      pending_submissions: number;
      claimed_by?: string | null;
      claimed_by_name?: string | null;
    }>;
  };

  const userNameMap = new Map<string, string>();
  for (const u of usersRaw) {
    const rec = u as unknown as Record<string, unknown>;
    userNameMap.set(String(rec.id), String(rec.name || rec.email || '用户'));
  }

  const projectTitleMap = new Map<string, string>(
    queueData.items.map((x) => [x.project_id, x.project_title]),
  );

  const handRaises: HandRaiseRecord[] = handRaisesRaw.map((raw) => {
    const h = raw as unknown as Record<string, unknown>;
    const claimedBy = h.claimed_by ? String(h.claimed_by) : null;
    return {
      id: String(h.id),
      owner: String(h.owner),
      kid_name: userNameMap.get(String(h.owner)) || '同学',
      project_id: String(h.project),
      project_title: projectTitleMap.get(String(h.project)) || '创业项目',
      station: Number(h.station) as StationNumber,
      reason: String(h.reason || 'kid_raised'),
      note: String(h.note || ''),
      status: String(h.status || 'open') as HandRaiseRecord['status'],
      claimed_by: claimedBy,
      claimed_by_name: claimedBy ? userNameMap.get(claimedBy) || '导师' : null,
      created_at: formatShortTime(String(h.created || '')),
    };
  });

  const currentYear = new Date().getFullYear();
  const kids: MentorKidRow[] = queueData.items.map((item) => {
    const safeItemTrack = normalizeTrack(item.track);
    const kidHrs = handRaises.filter((h) => h.project_id === item.project_id);
    const openHrIds = kidHrs.filter((h) => h.status === 'open').map((h) => h.id);
    const claimedHrIds = kidHrs.filter((h) => h.status === 'claimed').map((h) => h.id);
    const age = item.birth_year ? Math.max(8, currentYear - item.birth_year) : safeItemTrack === 'junior' ? 10 : 14;
    return {
      kid_id: item.kid_id,
      kid_name: item.kid_name,
      kid_email: item.kid_email,
      age,
      track: safeItemTrack,
      project_id: item.project_id,
      project_title: item.project_title,
      current_station: item.current_station,
      elapsed_minutes: item.elapsed_minutes,
      expected_minutes: item.expected_median_minutes,
      hint_level_max: Math.min(3, Math.max(0, item.hint_level_max)) as 0 | 1 | 2 | 3,
      return_count: item.return_count,
      stuck_score: item.stuck_score,
      stuck_level: item.stuck_level,
      pending_submissions: item.pending_submissions,
      hand_raised: item.open_hand_raises > 0,
      hand_raise_reason: item.hand_raise_note || undefined,
      open_hand_raise_ids: openHrIds,
      claimed_hand_raise_ids: claimedHrIds,
      claimed_by: item.claimed_by ?? null,
      claimed_by_name: item.claimed_by_name ?? null,
      latest_submission: {
        id: '',
        project_id: item.project_id,
        owner: item.kid_id,
        station: item.current_station,
        version: 1,
        template_id: `tpl-s${item.current_station}-${safeItemTrack}`,
        content: {},
        status: 'draft',
        evidence: [],
        feedbacks: [],
      },
      ai_conversation: [],
      mentor_messages: [],
      takeover_loaded: false,
    };
  });

  const contentItems = contentRaw.map((r) => mapPbContentItem(r as unknown as Record<string, unknown>));

  return { kids, handRaises, contentItems };
}

export async function fetchMentorTakeover(
  projectId: string,
  track: Track,
): Promise<{
  loaded_ms: number;
  latest_submission: SubmissionRecord | null;
  ai_conversation: ExplainMessage[];
  mentor_messages: MentorMessageRecord[];
  open_hand_raise_ids: string[];
  claimed_hand_raise_ids: string[];
}> {
  const token = pb.authStore.token;
  const resp = await fetch(`${TUTOR_API_URL}/api/mentor/takeover/${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`加载接手详情失败 (${resp.status}): ${txt}`);
  }
  const data = (await resp.json()) as {
    loaded_ms: number;
    kid?: { id: string; name: string; track?: Track } | null;
    project: { id: string; current_station: StationNumber };
    latest_submission: Record<string, unknown> | null;
    evidence: Array<Record<string, unknown>>;
    tutor_sessions: Array<{ messages?: unknown[] }>;
    feedback: Array<Record<string, unknown>>;
    rubric_scores: Array<Record<string, unknown>>;
    hand_raises: Array<Record<string, unknown>>;
    mentor_messages: Array<Record<string, unknown>>;
  };

  const rawSub = data.latest_submission;
  let latestSubmission: SubmissionRecord | null = null;
  if (rawSub) {
    const subId = String(rawSub.id);
    const aiScore = (data.rubric_scores || []).find(
      (s) => String(s.submission) === subId && String(s.scorer_type) === 'ai_estimate',
    );
    latestSubmission = {
      id: subId,
      pb_station_id: String(rawSub.station),
      project_id: projectId,
      owner: String(rawSub.owner),
      station: data.project.current_station,
      version: Number(rawSub.version || 1),
      template_id: String(rawSub.template_id || `tpl-s${data.project.current_station}-${track}`),
      content: (rawSub.content && typeof rawSub.content === 'object' ? rawSub.content : {}) as Record<string, unknown>,
      status: String(rawSub.status || 'draft') as SubmissionRecord['status'],
      submitted_at: rawSub.submitted_at ? formatShortTime(String(rawSub.submitted_at)) : undefined,
      claimed_by: rawSub.claimed_by ? String(rawSub.claimed_by) : null,
      claimed_at: rawSub.claimed_at ? String(rawSub.claimed_at) : null,
      evidence: (data.evidence || []).map((e) => ({
        id: String(e.id),
        submission_id: String(e.submission),
        type: String(e.type) as ValidEvidenceType,
        section: String(e.section || 'interviews'),
        item: typeof e.item === 'number' ? e.item : undefined,
        text: e.text ? String(e.text) : undefined,
        speaker: e.speaker ? String(e.speaker) : undefined,
        created_at: formatShortTime(String(e.created || '')).slice(0, 10),
        receipt_exempt: Boolean(e.receipt_exempt),
        receipt_exempt_reason: e.receipt_exempt_reason ? String(e.receipt_exempt_reason) : undefined,
        receipt_exempt_by: e.receipt_exempt_by ? String(e.receipt_exempt_by) : undefined,
      })),
      preview_result: aiScore ? mapPbScoreToPreview(aiScore, track) : null,
      feedbacks: (data.feedback || [])
        .filter((f) => String(f.submission) === subId)
        .map((f) => ({
          id: String(f.id),
          submission_id: subId,
          author_name: '真人导师',
          decision:
            String(f.decision) === 'passed'
              ? 'pass'
              : String(f.decision) === 'returned'
                ? 'return'
                : 'comment',
          body: String(f.body || ''),
          created_at: formatShortTime(String(f.created || '')),
        })),
    };
  }

  const aiConversation = (data.tutor_sessions || []).flatMap((s) =>
    Array.isArray(s.messages) ? mapPbMessagesToExplain(s.messages) : [],
  );

  const mentorMessages: MentorMessageRecord[] = (data.mentor_messages || []).map((mm) => ({
    id: String(mm.id),
    owner: String(mm.owner),
    project_id: String(mm.project),
    sender_name: String(mm.sender) === data.kid?.id ? (data.kid?.name || '同学') : '真人导师',
    sender_role: String(mm.sender) === data.kid?.id ? 'kid' : 'mentor',
    body: String(mm.body || ''),
    meeting_url: mm.meeting_url ? String(mm.meeting_url) : undefined,
    created_at: formatShortTime(String(mm.created || '')),
  }));

  const openHandRaiseIds = (data.hand_raises || [])
    .filter((h) => String(h.status) === 'open')
    .map((h) => String(h.id));
  const claimedHandRaiseIds = (data.hand_raises || [])
    .filter((h) => String(h.status) === 'claimed')
    .map((h) => String(h.id));

  return {
    loaded_ms: data.loaded_ms,
    latest_submission: latestSubmission,
    ai_conversation: aiConversation,
    mentor_messages: mentorMessages,
    open_hand_raise_ids: openHandRaiseIds,
    claimed_hand_raise_ids: claimedHandRaiseIds,
  };
}

export async function claimKidOnPb(
  mentorId: string,
  target: {
    latestSubmissionId?: string;
    latestSubmissionStatus?: string;
    openHandRaiseIds?: string[];
  },
): Promise<{ claimedHandRaiseIds: string[]; claimedSubmission: boolean }> {
  if (!isPbAuthenticated()) {
    return { claimedHandRaiseIds: [], claimedSubmission: false };
  }
  const now = new Date().toISOString();
  const claimedHandRaiseIds: string[] = [];
  for (const hrId of target.openHandRaiseIds || []) {
    await pb.collection('hand_raises').update(hrId, {
      status: 'claimed',
      claimed_by: mentorId,
      claimed_at: now,
    });
    claimedHandRaiseIds.push(hrId);
  }
  let claimedSubmission = false;
  if (target.latestSubmissionId && target.latestSubmissionStatus === 'submitted') {
    await pb.collection('submissions').update(target.latestSubmissionId, {
      claimed_by: mentorId,
      claimed_at: now,
    });
    claimedSubmission = true;
  }
  return { claimedHandRaiseIds, claimedSubmission };
}

export async function releaseKidOnPb(target: {
  latestSubmissionId?: string;
  latestSubmissionStatus?: string;
  claimedHandRaiseIds?: string[];
}): Promise<void> {
  if (!isPbAuthenticated()) return;
  for (const hrId of target.claimedHandRaiseIds || []) {
    await pb.collection('hand_raises').update(hrId, {
      status: 'open',
      claimed_by: '',
      claimed_at: '',
    });
  }
  if (target.latestSubmissionId && target.latestSubmissionStatus === 'submitted') {
    await pb.collection('submissions').update(target.latestSubmissionId, {
      claimed_by: '',
      claimed_at: '',
    });
  }
}

export async function gradeSubmissionOnPb(params: {
  submissionId: string;
  submissionStatus: string;
  mentorId: string;
  rubricId: string;
  decision: 'pass' | 'return';
  feedbackText: string;
  dimensions: PreviewDimensionScore[];
  total: number;
}): Promise<void> {
  if (!isPbAuthenticated() || !params.submissionId) return;
  await pb.collection('rubric_scores').create({
    submission: params.submissionId,
    scorer_type: 'mentor',
    scorer: params.mentorId,
    rubric_id: params.rubricId,
    rubric_version: '0.1.0',
    dimensions: params.dimensions,
    total: params.total,
    missing_evidence_list: [],
  });
  await pb.collection('feedback').create({
    submission: params.submissionId,
    author: params.mentorId,
    kind: 'comment',
    body: params.feedbackText,
    decision: params.decision === 'pass' ? 'passed' : 'returned',
  });
  if (params.submissionStatus === 'submitted') {
    await pb.collection('submissions').update(params.submissionId, {
      status: params.decision === 'pass' ? 'passed' : 'returned',
    });
  }
}

export async function sendMentorMessageOnPb(params: {
  owner: string;
  project: string;
  sender: string;
  body: string;
  meeting_url?: string;
}) {
  if (!isPbAuthenticated()) return null;
  return pb.collection('mentor_messages').create({
    owner: params.owner,
    project: params.project,
    sender: params.sender,
    body: params.body,
    meeting_url: params.meeting_url || '',
  });
}

export async function updateKidTrackOnPb(kidId: string, nextTrack: Track) {
  if (!isPbAuthenticated()) return null;
  return pb.collection('users').update(kidId, { track: nextTrack });
}

export async function updateContentItemStatusOnPb(
  pbId: string,
  status: ContentStatus,
  reviewNote?: string,
) {
  if (!isPbAuthenticated()) return null;
  return pb.collection('content_items').update(pbId, {
    status,
    review_note: reviewNote || '',
  });
}

const VALID_PB_DOMAINS = new Set([
  'ai',
  'ai_tools',
  'business',
  'market',
  'strategy',
  'people',
  'business_plan',
  'aesthetics',
  'vision',
]);
const VALID_PB_STRANDS = new Set(['main', 'ai_thread', 'aesthetics_thread']);

export async function createContentItemOnPb(
  item: ContentItemWrapper,
  reviewNote?: string,
) {
  if (!isPbAuthenticated()) return null;
  const domain = item.domain && VALID_PB_DOMAINS.has(item.domain) ? item.domain : 'business';
  const strand = item.strand && VALID_PB_STRANDS.has(item.strand) ? item.strand : 'main';
  const rawDifficulty = (item.payload as { difficulty?: string } | undefined)?.difficulty;
  const difficulty =
    rawDifficulty === 'intro' || rawDifficulty === 'advanced' ? rawDifficulty : undefined;

  const body: Record<string, unknown> = {
    content_id: item.id.slice(0, 80),
    content_type: item.content_type,
    version: '0.1.0',
    status: item.status === 'draft' ? 'draft' : 'reviewed',
    locale: 'zh-CN',
    title: item.title.slice(0, 120),
    summary: item.summary.slice(0, 300),
    stations: item.stations.map((s) => String(s)),
    tracks: item.tracks,
    domain,
    strand,
    authors: item.authors.length > 0 ? item.authors : ['rsi-engine'],
    review_note: (reviewNote || item.review_note || '').slice(0, 1000),
    publish_gate_ok: item.publish_gate_ok ?? true,
    payload: item.payload,
  };
  if (difficulty) {
    body.difficulty = difficulty;
  }

  try {
    return await pb.collection('content_items').create(body);
  } catch (err) {
    // 若同一 RSI 提案此前已写入待审库（content_id 唯一索引冲突），回读已有记录以保证幂等
    const { status } = extractPbStatusAndData(err);
    if (status === 400) {
      try {
        return await pb
          .collection('content_items')
          .getFirstListItem(`content_id = "${escapeFilter(item.id)}"`);
      } catch {
        // 回读失败则抛出原始错误，绝不静默吞错
      }
    }
    throw err;
  }
}

// ==================== Module C.5: panel_runs 集合读写 ====================

function mapPbPanelRun(
  rec: Record<string, unknown>,
  fallbackProjectId: string,
  fallbackTrack: Track = 'senior',
): PanelRunRecord {
  const personasRaw = rec.personas_json ?? rec.personas;
  const summaryRaw = rec.summary_json ?? rec.summary;
  const calibrationRaw = rec.calibration_json ?? rec.calibration;

  const personas = Array.isArray(personasRaw)
    ? (personasRaw as SimulatedConsumerReaction[])
    : [];
  const defaultSummary: PanelSimulateSummary = {
    cohort_size: personas.length,
    simulated_try_rate: Number(rec.simulated_try_rate ?? 0),
    simulated_pay_rate: Number(rec.simulated_pay_rate ?? 0),
    kid_predicted_try_rate: Number(rec.kid_predicted_try_rate ?? 50),
    kid_predicted_pay_rate:
      typeof rec.kid_predicted_pay_rate === 'number' ? rec.kid_predicted_pay_rate : undefined,
    prediction_optimism_gap: 0,
    price_cliff: null,
    price_curve: [],
    top_objections: [],
    actionable_real_world_tasks: [],
    disclaimer: 'AI 试卖预测 · 待真人实测对撞（不可充当量规证据）',
  };
  const summary =
    summaryRaw && typeof summaryRaw === 'object'
      ? { ...defaultSummary, ...(summaryRaw as Partial<PanelSimulateSummary>) }
      : defaultSummary;
  const calibrationObj =
    calibrationRaw && typeof calibrationRaw === 'object'
      ? (calibrationRaw as Record<string, unknown>)
      : null;
  const calibration = calibrationObj ? (calibrationObj as unknown as PanelCalibrateResponse) : null;
  const embeddedQuotes = Array.isArray(calibrationObj?.real_rejection_quotes)
    ? (calibrationObj.real_rejection_quotes as string[])
    : undefined;

  return {
    id: String(rec.id),
    project_id: String(rec.project_id || rec.project || fallbackProjectId),
    station: (Number(rec.station) || 3) as StationNumber,
    track: (rec.track === 'junior' || rec.track === 'senior' ? rec.track : fallbackTrack) as Track,
    status: rec.status === 'calibrated' ? 'calibrated' : 'simulated',
    offer_summary: String(rec.offer_summary || ''),
    target_audience: rec.target_audience ? String(rec.target_audience) : undefined,
    ask_price: typeof rec.ask_price === 'number' ? rec.ask_price : undefined,
    kid_predicted_try_rate: Number(rec.kid_predicted_try_rate ?? summary.kid_predicted_try_rate),
    kid_predicted_pay_rate:
      typeof rec.kid_predicted_pay_rate === 'number'
        ? rec.kid_predicted_pay_rate
        : summary.kid_predicted_pay_rate,
    personas,
    summary,
    locked_at: String(rec.locked_at || rec.created || new Date().toISOString()),
    real_tested_count: typeof rec.real_tested_count === 'number' ? rec.real_tested_count : undefined,
    real_try_count: typeof rec.real_try_count === 'number' ? rec.real_try_count : undefined,
    real_pay_count: typeof rec.real_pay_count === 'number' ? rec.real_pay_count : undefined,
    real_receipt_ids: Array.isArray(rec.real_receipt_ids)
      ? (rec.real_receipt_ids as string[])
      : undefined,
    real_rejection_quotes: Array.isArray(rec.real_rejection_quotes)
      ? (rec.real_rejection_quotes as string[])
      : embeddedQuotes,
    calibration,
    created_at: formatShortTime(String(rec.created || '')),
    updated_at: formatShortTime(String(rec.updated || '')),
    persisted_in_pb: true,
  };
}

export async function loadLatestPanelRunsFromPb(
  projectId: string,
  fallbackTrack: Track = 'senior',
): Promise<PanelRunRecord[]> {
  if (!isPbAuthenticated()) return [];
  const rows = await pb.collection('panel_runs').getFullList({
    filter: `project_id = "${escapeFilter(projectId)}"`,
    sort: '-created',
  });
  return rows.map((r) => mapPbPanelRun(r as unknown as Record<string, unknown>, projectId, fallbackTrack));
}

export async function createPanelRunOnPb(params: {
  owner: string;
  project: string;
  station: StationNumber;
  track: Track;
  offer_summary: string;
  target_audience?: string;
  ask_price?: number;
  kid_predicted_try_rate: number;
  kid_predicted_pay_rate?: number;
  personas: SimulatedConsumerReaction[];
  summary: PanelSimulateSummary;
  locked_at: string;
}): Promise<PanelRunRecord> {
  if (!isPbAuthenticated()) {
    throw new Error('未登录 PocketBase，无法写入 panel_runs');
  }
  const createPayload: Record<string, unknown> = {
    project_id: params.project,
    station: params.station,
    track: params.track,
    offer_summary: params.offer_summary,
    target_audience: params.target_audience || '',
    ask_price: params.ask_price ?? 0,
    kid_predicted_try_rate: params.kid_predicted_try_rate,
    personas_json: params.personas,
    summary_json: params.summary,
    status: 'simulated',
    locked_at: params.locked_at,
  };
  if (typeof params.kid_predicted_pay_rate === 'number') {
    createPayload.kid_predicted_pay_rate = params.kid_predicted_pay_rate;
  }
  const created = (await pb.collection('panel_runs').create(createPayload)) as unknown as Record<string, unknown>;
  return mapPbPanelRun(created, params.project, params.track);
}

export async function updatePanelRunCalibrationOnPb(
  panelRunId: string,
  params: {
    projectId: string;
    track: Track;
    real_tested_count: number;
    real_try_count: number;
    real_pay_count: number;
    real_receipt_ids?: string[];
    real_rejection_quotes?: string[];
    calibration_json: PanelCalibrateResponse;
  },
): Promise<PanelRunRecord> {
  if (!isPbAuthenticated()) {
    throw new Error('未登录 PocketBase，无法更新 panel_runs 校准记录');
  }
  // 严格只更新实测校准允许字段，绝不触碰 6 个锁定字段与 locked_at，避免误触 409 PANEL_RUN_LOCKED
  const calibrationPayload =
    params.real_rejection_quotes && params.real_rejection_quotes.length > 0
      ? { ...params.calibration_json, real_rejection_quotes: params.real_rejection_quotes }
      : params.calibration_json;
  const updated = (await pb.collection('panel_runs').update(panelRunId, {
    real_tested_count: params.real_tested_count,
    real_try_count: params.real_try_count,
    real_pay_count: params.real_pay_count,
    real_receipt_ids: params.real_receipt_ids ?? [],
    calibration_json: calibrationPayload,
    status: 'calibrated',
  })) as unknown as Record<string, unknown>;
  return mapPbPanelRun(updated, params.projectId, params.track);
}

// ==================== D12: PB builds & learning_progress & evidence 豁免持久化 ====================

function mapPbBuildRecord(
  rec: Record<string, unknown>,
  fallbackProjectId: string,
): BuildVersionRecord | null {
  const html = typeof rec.html === 'string' ? rec.html : '';
  if (!html.trim()) return null;
  const rawCards = (rec.prompt_cards && typeof rec.prompt_cards === 'object'
    ? rec.prompt_cards
    : {}) as Record<string, unknown>;
  const nestedBlocks = (rawCards.prompt_blocks && typeof rawCards.prompt_blocks === 'object'
    ? rawCards.prompt_blocks
    : rawCards) as Record<string, unknown>;
  const rawLayout = (rec.layout_json && typeof rec.layout_json === 'object'
    ? rec.layout_json
    : {}) as Record<string, unknown>;
  const promptCards: PromptBlocks = {
    role: String(nestedBlocks.role || ''),
    task: String(nestedBlocks.task || ''),
    example: String(nestedBlocks.example || nestedBlocks.examples || ''),
    format: String(nestedBlocks.format || ''),
    input_material: String(nestedBlocks.input_material || ''),
    variables: nestedBlocks.variables ? String(nestedBlocks.variables) : undefined,
  };
  return {
    id: String(rec.id),
    project_id: String(rec.project || fallbackProjectId),
    version: Math.max(1, Number(rec.version || 1)),
    prompt_summary: String(
      rawCards.prototype_brief ||
        rawCards.summary ||
        rawLayout.prompt_summary ||
        nestedBlocks.task ||
        `原型 v${Number(rec.version || 1)}`,
    ),
    prompt_cards: promptCards,
    html,
    parent_id: rec.parent ? String(rec.parent) : null,
    mounted_to_station3: Boolean(rawLayout.mounted_to_station3),
    created_at: formatShortTime(String(rec.created || '')) || new Date().toISOString().slice(0, 16).replace('T', ' '),
  };
}

export async function loadBuildsFromPb(projectId: string): Promise<BuildVersionRecord[]> {
  if (!isPbAuthenticated() || !projectId || projectId.startsWith('proj-')) return [];
  try {
    const rows = await pb.collection('builds').getFullList({
      filter: `project = "${escapeFilter(projectId)}"`,
      sort: 'version,created',
    });
    return rows
      .map((r) => mapPbBuildRecord(r as unknown as Record<string, unknown>, projectId))
      .filter((b): b is BuildVersionRecord => Boolean(b));
  } catch {
    return [];
  }
}

export async function saveBuildToPb(params: {
  owner: string;
  projectId: string;
  station?: StationNumber;
  version: number;
  parentId?: string | null;
  html: string;
  promptSummary: string;
  promptCards: PromptBlocks;
  mountedToStation3?: boolean;
}): Promise<BuildVersionRecord | null> {
  if (!isPbAuthenticated() || !params.projectId || params.projectId.startsWith('proj-')) return null;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Arkhe-Locale': getCurrentLocale(),
    };
    if (pb.authStore.token) {
      headers.Authorization = `Bearer ${pb.authStore.token}`;
    }
    const res = await fetch(`${TUTOR_API_URL}/build/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        project_id: params.projectId,
        station: params.station ?? 3,
        zone: 'prototype',
        prototype_brief: params.promptSummary,
        prompt_blocks: {
          role: params.promptCards.role,
          task: params.promptCards.task,
          examples: params.promptCards.example,
          format: params.promptCards.format,
        },
        parent_build_id: params.parentId && !params.parentId.startsWith('build-') ? params.parentId : undefined,
        raw_html_override: params.html,
        locale: getCurrentLocale(),
        audience_mode: getCurrentAudienceMode(),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { build_id?: string; version?: number; html?: string };
    if (!data.build_id) return null;
    return {
      id: data.build_id,
      project_id: params.projectId,
      version: data.version ?? params.version,
      prompt_summary: params.promptSummary,
      prompt_cards: params.promptCards,
      html: data.html || params.html,
      parent_id: params.parentId ?? null,
      mounted_to_station3: Boolean(params.mountedToStation3),
      created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };
  } catch {
    return null;
  }
}

export async function markBuildMountedOnPb(_buildId: string, _promptSummary: string): Promise<void> {
  // builds 集合按安全契约仅允许导师服务端写入；挂载状态已持久化在第 3 站 submission.content 中
}

let learningProgressCollectionAvailable: boolean | null = null;
const learningProgressRecordIdByProject = new Map<string, string>();

async function isLearningProgressRemoteEnabled(): Promise<boolean> {
  if (learningProgressCollectionAvailable !== null) return learningProgressCollectionAvailable;
  if (import.meta.env.VITE_PB_LEARNING_PROGRESS === '1') {
    learningProgressCollectionAvailable = true;
    return true;
  }
  try {
    const res = await fetch(`${TUTOR_API_URL}/health`);
    if (res.ok) {
      const data = (await res.json()) as { capabilities?: Record<string, unknown> };
      const supported = Boolean(data?.capabilities?.learning_progress);
      learningProgressCollectionAvailable = supported;
      return supported;
    }
  } catch {
    // 后端未在线时回退本地持久化，避免无谓 404 控制台报错
  }
  learningProgressCollectionAvailable = false;
  return false;
}

export async function loadLearningProgressFromPb(
  userId: string,
  projectId: string,
): Promise<LearningProgressState | null> {
  if (!isPbAuthenticated() || !projectId || projectId.startsWith('proj-')) return null;
  if (!(await isLearningProgressRemoteEnabled())) return null;
  try {
    const rows = await pb.collection('learning_progress').getFullList({
      filter: `owner = "${escapeFilter(userId)}" && project = "${escapeFilter(projectId)}"`,
      sort: '-updated',
    });
    learningProgressCollectionAvailable = true;
    const first = rows[0] as unknown as Record<string, unknown> | undefined;
    if (!first) return null;
    learningProgressRecordIdByProject.set(projectId, String(first.id));
    const mirrorObj =
      first.growth_mirror && typeof first.growth_mirror === 'object'
        ? (first.growth_mirror as Record<string, unknown>)
        : {};
    const nestedProgress =
      mirrorObj.progress_json && typeof mirrorObj.progress_json === 'object'
        ? (mirrorObj.progress_json as Record<string, unknown>)
        : first.progress_json && typeof first.progress_json === 'object'
          ? (first.progress_json as Record<string, unknown>)
          : {};
    const noteCohort =
      typeof first.updated_note === 'string' && first.updated_note.startsWith('cohort:')
        ? first.updated_note.slice('cohort:'.length).trim()
        : '';
    const mergedRaw = {
      ...nestedProgress,
      solvedIds: Array.isArray(first.badges)
        ? first.badges
        : Array.isArray(nestedProgress.solvedIds)
          ? nestedProgress.solvedIds
          : [],
      labsVisited: Array.isArray(first.lab_explorations)
        ? first.lab_explorations
        : Array.isArray(nestedProgress.labsVisited)
          ? nestedProgress.labsVisited
          : [],
      clearedRangeIds: Array.isArray(first.ranges_cleared)
        ? first.ranges_cleared
        : Array.isArray(nestedProgress.clearedRangeIds)
          ? nestedProgress.clearedRangeIds
          : [],
      reflections: Array.isArray(first.retro_logs)
        ? first.retro_logs
        : Array.isArray(nestedProgress.reflections)
          ? nestedProgress.reflections
          : [],
      cohortCode:
        typeof mirrorObj.cohortCode === 'string' && mirrorObj.cohortCode
          ? mirrorObj.cohortCode
          : noteCohort || (typeof nestedProgress.cohortCode === 'string' ? nestedProgress.cohortCode : ''),
      focusBlocksCompleted:
        typeof mirrorObj.focusBlocksCompleted === 'number'
          ? mirrorObj.focusBlocksCompleted
          : typeof nestedProgress.focusBlocksCompleted === 'number'
            ? nestedProgress.focusBlocksCompleted
            : 0,
      transitionChecks:
        first.ab_transition_check && typeof first.ab_transition_check === 'object'
          ? first.ab_transition_check
          : nestedProgress.transitionChecks,
      updatedAt:
        typeof mirrorObj.updatedAt === 'string' && mirrorObj.updatedAt
          ? mirrorObj.updatedAt
          : String(first.updated || nestedProgress.updatedAt || ''),
    };
    return normalizeLearningProgress(mergedRaw);
  } catch (err) {
    const { status } = extractPbStatusAndData(err);
    if (status === 404 || status === 400) {
      learningProgressCollectionAvailable = false;
    }
    return null;
  }
}

export async function saveLearningProgressToPb(
  userId: string,
  projectId: string,
  progress: LearningProgressState,
): Promise<boolean> {
  if (!isPbAuthenticated() || !projectId || projectId.startsWith('proj-')) return false;
  if (!(await isLearningProgressRemoteEnabled())) return false;
  try {
    const existingId = learningProgressRecordIdByProject.get(projectId);
    const uiAud = getCurrentAudienceMode();
    const pbAudienceMode = uiAud === 'adult' ? 'adult' : uiAud === 'explorer' ? 'track_a' : 'track_b';
    const pbTrack = uiAud === 'explorer' ? 'junior' : 'senior';
    const growthLevel = Math.max(
      1,
      Math.min(
        5,
        1 +
          Math.min(2, progress.labsVisited.length) +
          (progress.solvedIds.length > 0 ? 1 : 0) +
          (progress.clearedRangeIds.length > 0 ? 1 : 0),
      ),
    );
    const body = {
      owner: userId,
      project: projectId,
      track: pbTrack,
      audience_mode: pbAudienceMode,
      lab_explorations: progress.labsVisited,
      ranges_cleared: progress.clearedRangeIds,
      badges: progress.solvedIds,
      growth_level: growthLevel,
      growth_mirror: {
        focusBlocksCompleted: progress.focusBlocksCompleted,
        cohortCode: progress.cohortCode,
        updatedAt: progress.updatedAt,
        progress_json: progress,
      },
      ab_transition_check: progress.transitionChecks,
      retro_logs: progress.reflections,
      updated_note: progress.cohortCode ? `cohort:${progress.cohortCode}` : '',
    };
    if (existingId) {
      await pb.collection('learning_progress').update(existingId, body);
    } else {
      const created = (await pb.collection('learning_progress').create(body)) as unknown as Record<string, unknown>;
      if (created?.id) {
        learningProgressRecordIdByProject.set(projectId, String(created.id));
      }
    }
    learningProgressCollectionAvailable = true;
    return true;
  } catch (err) {
    const { status } = extractPbStatusAndData(err);
    if (status === 404 || status === 400) {
      learningProgressCollectionAvailable = false;
    }
    return false;
  }
}

export async function exemptEvidenceReceiptOnPb(params: {
  evidenceIds: string[];
  reason: string;
  mentorId: string;
}): Promise<{ updatedCount: number }> {
  if (!isPbAuthenticated()) return { updatedCount: 0 };
  let updatedCount = 0;
  const cleanReason = params.reason.trim().slice(0, 300);
  for (const evId of params.evidenceIds) {
    if (!evId || evId.startsWith('ev-')) continue;
    await pb.collection('evidence').update(evId, {
      receipt_exempt: true,
      receipt_exempt_reason: cleanReason,
      receipt_exempt_by: params.mentorId,
    });
    updatedCount += 1;
  }
  return { updatedCount };
}

let collabRoomsCollectionAvailable: boolean | null = null;

export async function syncCollabRoomMetadataToPb(params: {
  roomId: string;
  projectId: string;
  projectTitle: string;
  inviteCode?: string;
}): Promise<boolean> {
  if (!isPbAuthenticated() || collabRoomsCollectionAvailable === false) return false;
  const nowIso = new Date().toISOString();
  try {
    const existing = await pb.collection('collab_rooms').getList(1, 1, {
      filter: pb.filter('room_id = {:rid}', { rid: params.roomId }),
    });
    if (existing.items.length > 0) {
      const rec = existing.items[0];
      await pb.collection('collab_rooms').update(rec.id, {
        project_id: params.projectId,
        project_title: params.projectTitle,
        ...(params.inviteCode ? { invite_code: params.inviteCode } : {}),
        last_active_at: nowIso,
      });
    } else {
      await pb.collection('collab_rooms').create({
        room_id: params.roomId,
        project_id: params.projectId,
        project_title: params.projectTitle,
        invite_code: params.inviteCode || '',
        max_team_members: 4,
        last_active_at: nowIso,
      });
    }
    collabRoomsCollectionAvailable = true;
    return true;
  } catch (err) {
    const { status } = extractPbStatusAndData(err);
    if (status === 404) {
      collabRoomsCollectionAvailable = false;
    }
    return false;
  }
}

export function getLocaleHintLabel(): string {
  return getCurrentLocale();
}
