import type { ContentType, Domain, StationNumber, Track } from '@contracts/tutor-api';
import type {
  ContentItemWrapper,
  HintsData,
  KnowledgeCardData,
  PublishGateResult,
  RoleData,
  RubricData,
  TemplateData,
} from '@/types/domain';

const rawCards = import.meta.glob('../../../content/cards/*.json', { eager: true, import: 'default' }) as Record<
  string,
  KnowledgeCardData
>;
const rawTemplates = import.meta.glob('../../../content/templates/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, TemplateData>;
const rawRubrics = import.meta.glob('../../../content/rubrics/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, RubricData>;
const rawHints = import.meta.glob('../../../content/hints/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, HintsData>;
const rawRoles = import.meta.glob('../../../content/roles/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, RoleData>;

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

// 补充 ①③④⑤⑥ 站通用模板，确保全六站都能直接编辑与切换
const EXTRA_TEMPLATES: TemplateData[] = [
  {
    id: 'tpl-s1-junior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 1,
    track: 'junior',
    title: '烦恼收集卡',
    intro: '说出或拍下 3 个你身边常常遇到的烦恼，选出你最想解决的那 1 个。',
    sections: [
      {
        id: 'troubles',
        label: '身边的 3 个烦恼',
        help: '用语音说出或写下 3 件最近让你或身边人头疼的小事。',
        field_type: 'list',
        required: true,
        min_items: 3,
        voice_input: true,
        placeholder: '比如：早上常常来不及吃早餐',
      },
      {
        id: 'chosen_trouble',
        label: '我选定要研究的烦恼',
        help: '挑出最常发生、你最想动手改变的那一件。',
        field_type: 'text',
        required: true,
        voice_input: true,
      },
      {
        id: 'why_care',
        label: '为什么我想解决它',
        field_type: 'longtext',
        required: true,
        voice_input: true,
      },
    ],
    submit_rule: { required_section_ids: ['troubles', 'chosen_trouble'], min_evidence_count: 1 },
  },
  {
    id: 'tpl-s1-senior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 1,
    track: 'senior',
    title: '问题陈述与愿景',
    intro: '定义你要解决的真实问题、一句话愿景，以及为什么这件事值得现在做。',
    sections: [
      {
        id: 'problem_statement',
        label: '问题陈述',
        help: '写清谁在什么场景下遇到什么具体痛点。',
        field_type: 'longtext',
        required: true,
      },
      {
        id: 'vision',
        label: '一句话愿景',
        field_type: 'text',
        required: true,
        placeholder: '让……能够……',
      },
      {
        id: 'why_now',
        label: '为什么是现在',
        field_type: 'longtext',
        required: true,
      },
    ],
    submit_rule: { required_section_ids: ['problem_statement', 'vision', 'why_now'], min_evidence_count: 1 },
  },
  {
    id: 'tpl-s3-junior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 3,
    track: 'junior',
    title: '我的第一个样子',
    intro: '画出来、搭积木，或做一张纸面模型，拍照片上传。',
    sections: [
      { id: 'proto_desc', label: '我做了一个什么', field_type: 'longtext', required: true, voice_input: true },
      { id: 'how_to_use', label: '别人怎么用它', field_type: 'list', required: true, min_items: 2, voice_input: true },
    ],
    submit_rule: { required_section_ids: ['proto_desc'], min_evidence_count: 1 },
  },
  {
    id: 'tpl-s3-senior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 3,
    track: 'senior',
    title: '可点开的原型 Demo',
    intro: '把 ② 站最痛的一个环节做成可交互的最小原型，附上链接或界面照片。',
    sections: [
      { id: 'core_flow', label: '核心使用流程', field_type: 'list', required: true, min_items: 3 },
      { id: 'demo_notes', label: '原型说明与取舍', field_type: 'longtext', required: true },
    ],
    submit_rule: { required_section_ids: ['core_flow', 'demo_notes'], min_evidence_count: 1 },
  },
  {
    id: 'tpl-s4-junior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 4,
    track: 'junior',
    title: '请 3 个人试试看',
    intro: '把原型给 3 个真人试用，记下他们喜欢、看不懂和想要的部分。',
    sections: [
      { id: 'try_quotes', label: '试用时的真实原话', field_type: 'quote_list', required: true, min_items: 3, voice_input: true },
      { id: 'next_fix', label: '我准备改哪里', field_type: 'longtext', required: true, voice_input: true },
    ],
    submit_rule: { required_section_ids: ['try_quotes', 'next_fix'], min_evidence_count: 2 },
  },
  {
    id: 'tpl-s4-senior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 4,
    track: 'senior',
    title: '真实验证与迭代记录',
    intro: '记录至少 3 组真实试用反馈，说明改了什么、为什么改。',
    sections: [
      { id: 'trial_quotes', label: '试用现场原话', field_type: 'quote_list', required: true, min_items: 3 },
      { id: 'changes', label: '改了什么与理由', field_type: 'longtext', required: true },
    ],
    submit_rule: { required_section_ids: ['trial_quotes', 'changes'], min_evidence_count: 2 },
  },
  {
    id: 'tpl-s5-junior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 5,
    track: 'junior',
    title: '小摊账本',
    intro: '算一算做一个要花多少钱、准备卖多少钱、能赚多少。',
    sections: [
      { id: 'cost', label: '材料和成本', field_type: 'text', required: true, voice_input: true },
      { id: 'price', label: '准备定多少钱', field_type: 'text', required: true, voice_input: true },
      { id: 'profit', label: '能赚多少', field_type: 'longtext', required: true, voice_input: true },
    ],
    submit_rule: { required_section_ids: ['cost', 'price'], min_evidence_count: 1 },
  },
  {
    id: 'tpl-s5-senior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 5,
    track: 'senior',
    title: '商业模式与定价理由',
    intro: '用一页损益表和定价访谈证据说明项目如何可持续运转。',
    sections: [
      { id: 'canvas', label: '价值主张与交付方式', field_type: 'longtext', required: true },
      { id: 'unit_economics', label: '单笔成本与收入测算', field_type: 'longtext', required: true },
      { id: 'pricing_reason', label: '定价理由', field_type: 'longtext', required: true },
    ],
    submit_rule: { required_section_ids: ['canvas', 'unit_economics', 'pricing_reason'], min_evidence_count: 1 },
  },
  {
    id: 'tpl-s6-junior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 6,
    track: 'junior',
    title: '1 分钟小小路演',
    intro: '把你的故事浓缩成 3 句话，录一段 1 分钟讲解视频。',
    sections: [
      { id: 'pitch_script', label: '我的三句话路演稿', field_type: 'longtext', required: true, voice_input: true },
    ],
    submit_rule: { required_section_ids: ['pitch_script'], min_evidence_count: 1 },
  },
  {
    id: 'tpl-s6-senior',
    type: 'template',
    version: '0.1.0',
    status: 'published',
    station: 6,
    track: 'senior',
    title: '3 分钟路演与团队分工',
    intro: '整理完整路演结构、核心证据原话和团队分工。',
    sections: [
      { id: 'pitch_outline', label: '3 分钟路演稿', field_type: 'longtext', required: true },
      { id: 'team_roles', label: '团队分工与下一步', field_type: 'list', required: true, min_items: 2 },
    ],
    submit_rule: { required_section_ids: ['pitch_outline', 'team_roles'], min_evidence_count: 1 },
  },
];

// 两条特意保留的未达标草稿（仅用于导师台「内容审定」页签验证发布门槛拦截，不会出现在孩子端已发布知识卡里）
const BLOCKED_DRAFT_CARDS: KnowledgeCardData[] = [
  {
    id: 'card-draft-incomplete-ai',
    type: 'card',
    version: '0.1.0',
    status: 'draft',
    locale: 'zh-CN',
    updated_at: '2026-12-13',
    authors: ['deepseek-flash'],
    title: '用 AI 写访谈提纲（未完成初稿）',
    summary: '讲解 AI 辅助生成访谈提纲的概念说明，但尚未补齐动手与检验环节。',
    domain: 'ai_tools',
    strand: 'ai_thread',
    stations: [2],
    tracks: ['senior'],
    difficulty: 'intro',
    read_minutes: 2,
    body_md: '很多同学在开始访谈前会发愁不知怎么列问题。其实可以让 AI 先帮你头脑风暴一批候选问题，再按过去经历筛选。',
    key_points: ['不要直接照抄 AI 出的问题', '必须把“你会不会”改成“上次发生了什么”'],
    do_it: null,
    check_it: null,
  },
  {
    id: 'card-draft-too-long',
    type: 'card',
    version: '0.1.0',
    status: 'draft',
    locale: 'zh-CN',
    updated_at: '2026-12-13',
    authors: ['deepseek-flash'],
    title: '深度用户访谈全景方法论（讲解超长初稿）',
    summary: '初稿正文超过 300 字，且 AI 工具字段缺失，无法一屏读完。',
    domain: 'ai_tools',
    strand: 'ai_thread',
    stations: [2],
    tracks: ['junior', 'senior'],
    difficulty: 'core',
    read_minutes: 5,
    body_md:
      '用户访谈是一门横跨人类学、社会学与产品设计的综合实践学科。早在二十世纪八十年代，硅谷消费电子公司就已经开始在产品研发早期引入情境访谈法，要求研究员走出办公室、走进受访者的真实生活与工作环境，观察他们在自然状态下如何处理手头任务，而不是在会议室里填写抽象的满意度问卷。\n\n在具体操作中，访谈者需要提前完成样本分层、假设清单梳理、伦理告知、录音设备校验、半结构化提纲编写、现场非语言信号记录、逐字稿转写、开放式编码与主题聚类等九个连续阶段。任何一个环节如果流于形式，都会导致后续产品原型偏离真实痛点。因此我们在开始与同学或家人聊天之前，应当系统性地复盘上述全部理论步骤，并确保每一轮访谈都能在四十五分钟内完整覆盖背景、痛点、替代方案、预算与决策链路五个模块。',
    key_points: ['控制讲解在一屏以内', '把重心放在马上动手'],
    do_it: {
      text: '打开工具整理一条访谈记录',
      produces: '整理后的访谈要点',
      tool: null,
      minutes: 10,
    },
    check_it: {
      method: 'rubric',
      text: '对照量规检查原话是否来自真人。',
      pass_signal: '每条结论都能对应到真实原话。',
    },
  },
];

export const ALL_CARDS: KnowledgeCardData[] = [
  ...Object.values(rawCards),
];

export const ALL_TEMPLATES: TemplateData[] = [
  ...Object.values(rawTemplates),
  ...EXTRA_TEMPLATES,
];

export const ALL_RUBRICS: RubricData[] = Object.values(rawRubrics);
export const ALL_HINTS: HintsData[] = Object.values(rawHints);
export const ALL_ROLES: RoleData[] = Object.values(rawRoles);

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
  }
  if (item.publish_gate_ok === false && reasons.length === 0) {
    reasons.push(item.review_note || 'PocketBase 发布门槛校验未通过（publish_gate_ok=false）');
  }
  return {
    ok: reasons.length === 0 && item.publish_gate_ok !== false,
    reasons,
  };
}

export function buildInitialContentItems(): ContentItemWrapper[] {
  const items: ContentItemWrapper[] = [];

  const keepAsDraftIds = new Set([
    'card-draft-incomplete-ai',
    'card-draft-too-long',
    'card-s2-friends-bias',
    'card-s2-assumption-check',
  ]);
  const keepAsReviewedIds = new Set(['card-x-quote-wall']);

  for (const card of [...ALL_CARDS, ...BLOCKED_DRAFT_CARDS]) {
    const initialStatus = keepAsDraftIds.has(card.id)
      ? 'draft'
      : keepAsReviewedIds.has(card.id)
        ? 'reviewed'
        : 'published';
    items.push({
      id: card.id,
      content_type: 'card',
      status: initialStatus,
      title: card.title,
      summary: card.summary,
      stations: card.stations,
      tracks: card.tracks,
      domain: card.domain,
      strand: card.strand,
      authors: card.authors,
      updated_at: card.updated_at,
      payload: card,
    });
  }

  for (const tpl of Object.values(rawTemplates)) {
    items.push({
      id: tpl.id,
      content_type: 'template',
      status: tpl.status === 'reviewed' ? 'published' : tpl.status,
      title: tpl.title,
      summary: tpl.intro,
      stations: [tpl.station],
      tracks: [tpl.track],
      authors: ['opus5.5'],
      updated_at: '2026-12-13',
      payload: tpl,
    });
  }

  for (const rubric of ALL_RUBRICS) {
    items.push({
      id: rubric.id,
      content_type: 'rubric',
      status: rubric.status === 'reviewed' ? 'published' : rubric.status,
      title: `第 ${rubric.station} 站量规（${rubric.track}）`,
      summary: `${rubric.dimensions.length} 个维度 · 及格线 ${rubric.pass_score} 分`,
      stations: [rubric.station],
      tracks: [rubric.track],
      authors: ['opus5.5'],
      updated_at: '2026-12-13',
      payload: rubric,
    });
  }

  for (const hint of ALL_HINTS) {
    items.push({
      id: hint.id,
      content_type: 'hints',
      status: hint.status === 'reviewed' ? 'published' : hint.status,
      title: `第 ${hint.station} 站提示阶梯（${hint.track}）`,
      summary: `${hint.stuck_points.length} 个常见卡点 · L1→L2→L3`,
      stations: [hint.station],
      tracks: [hint.track],
      authors: ['opus5.5'],
      updated_at: '2026-12-13',
      payload: hint,
    });
  }

  for (const role of ALL_ROLES) {
    items.push({
      id: role.id,
      content_type: 'role',
      status: role.status === 'reviewed' ? 'published' : role.status,
      title: `陪练角色：${role.name}`,
      summary: role.skill,
      stations: [role.station],
      tracks: role.tracks,
      authors: ['opus5.5'],
      updated_at: '2026-12-13',
      payload: role,
    });
  }

  return items;
}

export function getTemplateById(id: string): TemplateData {
  return ALL_TEMPLATES.find((t) => t.id === id) ?? ALL_TEMPLATES[0];
}

export function getRubricById(id: string): RubricData {
  return ALL_RUBRICS.find((r) => r.id === id) ?? ALL_RUBRICS[0];
}

export function getHintsById(id: string): HintsData {
  return ALL_HINTS.find((h) => h.id === id) ?? ALL_HINTS[0];
}

export function getRoleById(id: string): RoleData {
  return ALL_ROLES.find((r) => r.id === id) ?? ALL_ROLES[0];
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
        (item.status === 'published' || item.status === 'reviewed') &&
        item.stations.includes(station) &&
        item.tracks.includes(track),
    )
    .map((item) => item.payload as KnowledgeCardData);
}

export function getContentTypeLabel(type: ContentType): string {
  switch (type) {
    case 'card':
      return '知识卡';
    case 'rubric':
      return '量规';
    case 'template':
      return '模板';
    case 'hints':
      return '提示阶梯';
    case 'role':
      return '角色卡';
  }
}
