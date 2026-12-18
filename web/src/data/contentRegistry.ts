import type { Domain, StationNumber, Track } from '@contracts/tutor-api';
import type {
  ContentItemWrapper,
  D6ContentType,
  HintsData,
  KnowledgeCardData,
  LectureData,
  PublishGateResult,
  RangeData,
  RoleData,
  RubricData,
  TemplateData,
} from '@/types/domain';

export const DOMAIN_LABELS: Record<Domain, string> = {
  ai: 'AI 认知',
  ai_tools: 'AI 工具',
  business: '商业模式',
  market: '市场与用户',
  strategy: '策略判断',
  people: '人际与访谈',
  business_plan: '商业计划',
  aesthetics: '审美与表达',
  vision: '愿景与格局',
};

export const DOMAIN_LABELS_EN: Record<Domain, string> = {
  ai: 'AI Literacy',
  ai_tools: 'AI Tools',
  business: 'Business Model',
  market: 'Market & Users',
  strategy: 'Strategy',
  people: 'Interviews & Empathy',
  business_plan: 'Business Plan',
  aesthetics: 'Design & Craft',
  vision: 'Frontier Vision',
};

export function getLocalizedDomainLabel(domain: Domain, isEn: boolean): string {
  return isEn ? (DOMAIN_LABELS_EN[domain] ?? 'Knowledge Card') : (DOMAIN_LABELS[domain] ?? '知识卡');
}

export function pickBilingualText(isEn: boolean, zh?: string | null, en?: string | null): string {
  if (isEn && typeof en === 'string' && en.trim()) return en;
  return zh || '';
}

export function getLocalizedCardView(card: KnowledgeCardData, isEn: boolean) {
  return {
    title: pickBilingualText(isEn, card.title, card.title_en),
    summary: pickBilingualText(isEn, card.summary, card.summary_en),
    body: pickBilingualText(isEn, card.body_md, card.body_en),
    keyPoints:
      isEn && Array.isArray(card.key_points_en) && card.key_points_en.length > 0
        ? card.key_points_en
        : card.key_points ?? [],
    doItText: pickBilingualText(isEn, card.do_it?.text, card.do_it_en?.text),
    doItProduces: pickBilingualText(isEn, card.do_it?.produces, card.do_it_en?.produces),
    doItTool: isEn && card.do_it_en?.tool ? card.do_it_en.tool : card.do_it?.tool ?? null,
    checkItText: pickBilingualText(isEn, card.check_it?.text, card.check_it_en?.text),
    checkItPassSignal: pickBilingualText(
      isEn,
      card.check_it?.pass_signal,
      card.check_it_en?.pass_signal,
    ),
    example:
      isEn && card.example_en?.bad && card.example_en?.good ? card.example_en : card.example,
  };
}

export function getLocalizedLectureView(lec: LectureData, isEn: boolean) {
  return {
    title: pickBilingualText(isEn, lec.title, lec.title_en),
    summary: pickBilingualText(isEn, lec.summary, lec.summary_en),
    bodyEn: isEn ? lec.body_en : undefined,
    keyPointsEn: isEn && Array.isArray(lec.key_points_en) ? lec.key_points_en : [],
    acts: lec.acts.map((act) => ({
      ...act,
      displayTitle: pickBilingualText(isEn, act.title, act.title_en),
      displayNarration: pickBilingualText(isEn, act.narration, act.narration_en),
      displayQuestion: pickBilingualText(isEn, act.classmate_question, act.classmate_question_en),
      displayAnswer: pickBilingualText(isEn, act.classmate_answer, act.classmate_answer_en),
      displayDoInstruction: pickBilingualText(isEn, act.do_step.instruction, act.do_step_en),
      displayCheck: pickBilingualText(isEn, act.check, act.check_en),
    })),
  };
}

export function getLocalizedRangeView(rng: RangeData, isEn: boolean) {
  const localizedHints = isEn
    ? [
        `L1 Spot the Symptom: Observe the failure output above against "${pickBilingualText(true, rng.symptom, rng.symptom_en)}" and pinpoint which line caused it.`,
        `L2 Inspect Constraints: Check what boundary rules, citation checks, or fallback clauses are missing from the broken prompt.`,
        `L3 Patch the Prompt: Rewrite the prompt in your own words to satisfy "${pickBilingualText(true, rng.pass_rule, rng.pass_rule_en)}".`,
        `L4 Verify via Exam: Click "Run /build/exam to Pass" to confirm the old prompt fails and your patched prompt passes.`,
      ]
    : rng.hints;
  return {
    title: pickBilingualText(isEn, rng.title, rng.title_en),
    summary: pickBilingualText(isEn, rng.summary, rng.summary_en),
    bodyEn: isEn ? rng.body_en : undefined,
    keyPointsEn: isEn && Array.isArray(rng.key_points_en) ? rng.key_points_en : [],
    brokenPrompt: pickBilingualText(isEn, rng.broken_prompt, rng.broken_prompt_en),
    symptom: pickBilingualText(isEn, rng.symptom, rng.symptom_en),
    passRule: pickBilingualText(isEn, rng.pass_rule, rng.pass_rule_en),
    hints: localizedHints,
  };
}

export function getLocalizedTemplateView(tpl: TemplateData, isEn: boolean) {
  return {
    title: pickBilingualText(isEn, tpl.title, tpl.title_en),
    intro: pickBilingualText(isEn, tpl.intro, tpl.intro_en || tpl.summary_en),
    bodyEn: isEn ? tpl.body_en : undefined,
    keyPointsEn: isEn && Array.isArray(tpl.key_points_en) ? tpl.key_points_en : [],
  };
}

export const PORTFOLIO_DOMAINS_ORDER: Domain[] = [
  'market',
  'people',
  'strategy',
  'ai_tools',
  'ai',
  'aesthetics',
  'vision',
  'business',
  'business_plan',
];

// 运行时内容仓：已登录时来自 PocketBase（孩子端只拉 published），离线演示时来自懒加载的已审定内容包。
// 构建产物里不带任何 draft 内容；App 每次渲染前把当前 contentItems 同步进来，子组件同步读取。
let loadedItems: ContentItemWrapper[] = [];

export function setLoadedContent(items: ContentItemWrapper[]): void {
  loadedItems = items;
}

function payloadsOf<T>(type: D6ContentType): T[] {
  return loadedItems.filter((i) => i.content_type === type).map((i) => i.payload as T);
}

function pick<T extends { id: string }>(type: D6ContentType, id: string): T {
  const list = payloadsOf<T>(type);
  return list.find((x) => x.id === id) ?? list[0];
}

type RawContent = ContentItemWrapper['payload'] & {
  authors?: string[];
  updated_at?: string;
  title_en?: string;
  summary_en?: string;
};

function toWrapper(obj: RawContent): ContentItemWrapper {
  const base = {
    id: obj.id,
    content_type: obj.type as D6ContentType,
    status: obj.status,
    title_en: typeof obj.title_en === 'string' && obj.title_en.trim() ? obj.title_en : undefined,
    summary_en:
      typeof obj.summary_en === 'string' && obj.summary_en.trim() ? obj.summary_en : undefined,
    authors: obj.authors ?? ['opus5.5'],
    updated_at: obj.updated_at ?? '2026-12-14',
    payload: obj,
  };
  switch (obj.type) {
    case 'card':
      return {
        ...base,
        title: obj.title,
        summary: obj.summary,
        stations: obj.stations,
        tracks: obj.tracks,
        domain: obj.domain,
        strand: obj.strand,
      };
    case 'template':
      return { ...base, title: obj.title, summary: obj.intro, stations: [obj.station], tracks: [obj.track] };
    case 'rubric':
      return {
        ...base,
        title: `第 ${obj.station} 站量规（${obj.track}）`,
        summary: `${obj.dimensions.length} 个维度 · 及格线 ${obj.pass_score} 分`,
        stations: [obj.station],
        tracks: [obj.track],
      };
    case 'hints':
      return {
        ...base,
        title: `第 ${obj.station} 站提示阶梯（${obj.track}）`,
        summary: `${obj.stuck_points.length} 个常见卡点 · L1→L2→L3`,
        stations: [obj.station],
        tracks: [obj.track],
      };
    case 'role':
      return {
        ...base,
        title: `陪练角色：${obj.name}`,
        summary: obj.skill,
        stations: [obj.station],
        tracks: obj.tracks,
      };
    case 'lecture':
      return {
        ...base,
        title: obj.title,
        summary: obj.summary,
        stations: [3, 4],
        tracks: obj.tracks,
        domain: 'ai',
        strand: 'ai_thread',
      };
    case 'range':
      return {
        ...base,
        title: obj.title,
        summary: obj.summary,
        stations: [3, 4],
        tracks: obj.tracks,
        domain: 'ai',
        strand: 'ai_thread',
      };
  }
}

/**
 * 演示构建（VITE_DEMO_CONTENT=1）的离线内容包：单独懒加载，排除 draft。
 * 默认正式构建不产出也不加载离线内容包，孩子端只走 PocketBase 的 published 内容。
 */
export async function loadOfflineContent(): Promise<ContentItemWrapper[]> {
  if (import.meta.env.VITE_DEMO_CONTENT !== '1') {
    return [];
  }
  const { default: raw } = await import('virtual:published-content');
  return (raw as RawContent[]).map((obj) => ({
    ...toWrapper(obj),
    status: 'published',
  }));
}

export function evaluatePublishGate(item: ContentItemWrapper): PublishGateResult {
  const reasons: string[] = [];
  if (item.content_type === 'card') {
    const card = item.payload as KnowledgeCardData;
    if (!card.do_it || !card.do_it.text?.trim()) {
      reasons.push('缺少「做一做」（do_it）动手步骤，只讲概念不能发布');
    }
    if (!card.check_it || !card.check_it.text?.trim() || !card.check_it.pass_signal?.trim()) {
      reasons.push('缺少「验一验」（check_it）检验方法与通过信号');
    }
    const isAiCard = card.domain === 'ai_tools' || card.strand === 'ai_thread';
    if (isAiCard && (!card.do_it?.tool || !card.do_it.tool.trim())) {
      reasons.push('AI 工具类知识卡缺少明确的「使用工具」（do_it.tool）名称');
    }
    if ((card.body_md || '').trim().length > 300) {
      reasons.push(`讲解正文共 ${(card.body_md || '').trim().length} 字，超过 300 字一屏上限`);
    }
  } else if (item.content_type === 'lecture') {
    const lec = item.payload as LectureData;
    const acts = Array.isArray(lec.acts) ? lec.acts : [];
    if (acts.length === 0 || acts.length > 5) {
      reasons.push(`互动讲堂应包含 1–5 幕，当前为 ${acts.length} 幕`);
    }
    acts.forEach((act, idx) => {
      const narration = (act.narration || '').trim();
      if (narration.length === 0) {
        reasons.push(`第 ${idx + 1} 幕缺少讲解词（narration / explain_md）`);
      } else if (narration.length > 160) {
        reasons.push(`第 ${idx + 1} 幕讲解词 ${narration.length} 字，超过单幕长度上限`);
      }
      if (!act.do_step || !act.do_step.instruction?.trim()) {
        reasons.push(`第 ${idx + 1} 幕缺少造物台动手步骤（do_step），讲堂不得连续播放`);
      }
    });
  } else if (item.content_type === 'range') {
    const rng = item.payload as RangeData;
    if (!rng.broken_prompt || !rng.broken_prompt.trim()) {
      reasons.push('故障靶场缺少初始故障提示词（broken_prompt）');
    }
    if (!rng.symptom || !rng.symptom.trim()) {
      reasons.push('故障靶场缺少典型故障现象描述（symptom）');
    }
    if (!rng.pass_rule || !rng.pass_rule.trim()) {
      reasons.push('故障靶场缺少考卷过关条件（pass_rule）');
    }
    if (!rng.hint_ladder_id?.trim() && (!Array.isArray(rng.hints) || rng.hints.length < 3)) {
      reasons.push('故障靶场缺少苏格拉底诊断提示阶梯（hint_ladder_id / hints）');
    }
  }
  if (item.publish_gate_ok === false && reasons.length === 0) {
    reasons.push(item.review_note || 'PocketBase 发布门槛校验未通过（publish_gate_ok=false）');
  }
  return {
    ok: reasons.length === 0 && item.publish_gate_ok !== false,
    reasons,
  };
}

export function getTemplateById(id: string): TemplateData {
  return pick<TemplateData>('template', id);
}

export function getRubricById(id: string): RubricData {
  return pick<RubricData>('rubric', id);
}

export function getHintsById(id: string): HintsData {
  return pick<HintsData>('hints', id);
}

export function getRoleById(id: string): RoleData {
  return pick<RoleData>('role', id);
}

export function getCardById(id: string): KnowledgeCardData | undefined {
  return payloadsOf<KnowledgeCardData>('card').find((c) => c.id === id);
}

export function getCardsForStationAndTrack(
  items: ContentItemWrapper[],
  station: StationNumber,
  track: Track,
): KnowledgeCardData[] {
  return items
    .filter(
      (item) =>
        item.content_type === 'card' &&
        item.status === 'published' &&
        item.stations.includes(station) &&
        item.tracks.includes(track),
    )
    .map((item) => item.payload as KnowledgeCardData);
}

export function getPublishedLectures(items: ContentItemWrapper[], track: Track): LectureData[] {
  return items
    .filter(
      (i) => i.content_type === 'lecture' && i.status === 'published' && i.tracks.includes(track),
    )
    .map((i) => i.payload as LectureData);
}

export function getPublishedRanges(items: ContentItemWrapper[], track: Track): RangeData[] {
  // D12: 解锁全部 24 座已发布故障靶场（按当前档位匹配优先排序，不再截断或隐藏其他靶场）
  return items
    .filter((i) => i.content_type === 'range' && i.status === 'published')
    .sort((a, b) => {
      const aHit = a.tracks.includes(track) ? 0 : 1;
      const bHit = b.tracks.includes(track) ? 0 : 1;
      return aHit - bHit || a.id.localeCompare(b.id);
    })
    .map((i) => i.payload as RangeData);
}

export function getContentTypeLabel(type: D6ContentType, isEn = false): string {
  switch (type) {
    case 'card':
      return isEn ? 'Card' : '知识卡';
    case 'rubric':
      return isEn ? 'Rubric' : '量规';
    case 'template':
      return isEn ? 'Template' : '模板';
    case 'hints':
      return isEn ? 'Hints' : '提示阶梯';
    case 'role':
      return isEn ? 'Role' : '角色卡';
    case 'lecture':
      return isEn ? 'Lecture' : '互动讲堂';
    case 'range':
      return isEn ? 'Range' : '故障靶场';
  }
}
