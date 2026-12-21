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

const CANONICAL_TOOL_LABELS_EN: Record<string, string> = {
  '造物台·拼提示词': 'Build Bench: Prompt Blocks',
  '造物台·对照实验': 'Build Bench: Compare Lab',
  '造物台·造原型': 'Build Bench: Prototype Sandbox',
  '造物台·写考卷': 'Build Bench: Eval Exam',
  '造物台·工具卡': 'Build Bench: Tool Cards',
  '语音转文字': 'Speech-to-Text',
  '看图模型': 'Vision Sketch Model',
  '练习场': 'Practice Simulator',
};

export function localizeCanonicalTool(tool?: string | null, isEn = false): string | null {
  if (!tool) return null;
  if (!isEn) return tool;
  if (CANONICAL_TOOL_LABELS_EN[tool]) return CANONICAL_TOOL_LABELS_EN[tool];
  if (tool.includes('+')) {
    return tool
      .split('+')
      .map((s) => CANONICAL_TOOL_LABELS_EN[s.trim()] ?? s.trim())
      .join(' + ');
  }
  return tool;
}

export function getLocalizedCardView(card: KnowledgeCardData, isEn: boolean) {
  const title = pickBilingualText(isEn, card.title, card.title_en);
  const summary = pickBilingualText(isEn, card.summary, card.summary_en);
  const body = pickBilingualText(isEn, card.body_md, card.body_en);
  const keyPoints =
    isEn && Array.isArray(card.key_points_en) && card.key_points_en.length > 0
      ? card.key_points_en
      : card.key_points ?? [];
  const rawToolEn = isEn && card.do_it_en?.tool ? card.do_it_en.tool : localizeCanonicalTool(card.do_it?.tool, isEn);

  const fallbackDoTextEn = rawToolEn
    ? `Open ${rawToolEn} and apply "${title}" to your current project draft (${card.do_it?.minutes ?? 5} min).`
    : `Apply "${title}" directly to your current station draft (${card.do_it?.minutes ?? 5} min).`;
  const fallbackProducesEn = card.do_it?.target_section_id
    ? `Updated "${card.do_it.target_section_id}" section entry grounded in "${keyPoints[0] ?? title}"`
    : `Concrete draft update & action record for "${title}"`;

  const method = card.check_it?.method ?? 'data';
  const fallbackCheckTextEn =
    method === 'real_person'
      ? `Validate your updated draft with at least 1 real person offline and record their exact words verbatim.`
      : method === 'rubric'
        ? `Cross-check your draft line by line against the station rubric criteria for "${title}".`
        : `Verify every number, constraint, and assumption in your draft with countable real-world facts.`;
  const fallbackPassSignalEn =
    method === 'real_person'
      ? `Recorded a concrete past-event quote (time, context, and action) rather than polite praise.`
      : `Documented verifiable figures or evidence showing whether your assumption held or needs revision.`;

  return {
    title,
    summary,
    body,
    keyPoints,
    doItText: isEn ? (card.do_it_en?.text?.trim() || fallbackDoTextEn) : (card.do_it?.text || ''),
    doItProduces: isEn ? (card.do_it_en?.produces?.trim() || fallbackProducesEn) : (card.do_it?.produces || ''),
    doItTool: rawToolEn,
    checkItText: isEn ? (card.check_it_en?.text?.trim() || fallbackCheckTextEn) : (card.check_it?.text || ''),
    checkItPassSignal: isEn
      ? (card.check_it_en?.pass_signal?.trim() || fallbackPassSignalEn)
      : (card.check_it?.pass_signal || ''),
    example: isEn
      ? card.example_en?.bad && card.example_en?.good
        ? card.example_en
        : undefined
      : card.example,
  };
}

const TEMPLATE_SECTION_EN: Record<string, { label: string; help?: string }> = {
  troubles: { label: '3 Everyday Annoyances I Spotted', help: 'Record who ran into what trouble and when—add a photo or sketch if possible.' },
  chosen_trouble: { label: 'The 1 Problem I Will Solve First', help: 'Pick the most frequent and frustrating problem from your list above.' },
  why_this_one: { label: 'Why This Problem Matters', help: 'How many times a week does it happen? How do people get by right now?' },
  candidate_problems: { label: 'Candidate Problem List', help: 'List 3 observed real-world problems first, then eliminate false needs.' },
  problem_statement: { label: 'Problem Statement', help: 'State clearly: Who + in what context + faces what friction + at what cost (time/money/stress), without mixing in your solution.' },
  one_line_vision: { label: 'One-Line Vision', help: 'How users’ lives improve once this problem is solved (under 25 words for your portfolio cover).' },
  why_now: { label: 'Why Now', help: 'What recent shift in tools, habits, or context makes solving this worthwhile right now?' },
  field_observations: { label: 'Initial Field Observations', help: 'Attach at least 2 real observations: field photos, timed logs, or verbatim quotes overheard.' },
  my_trouble: { label: 'Problem Under Investigation', help: 'Carried over from Station 1 (you may refine it).' },
  questions: { label: 'Questions I Plan to Ask', help: 'Start with concrete past-event prompts like "When was the last time…"' },
  interviews: { label: 'Real-Person Interview Log' },
  surprise: { label: 'My Biggest Surprise', help: 'After listening to 3 real people, what surprised you most?' },
  problem: { label: 'Problem Statement', help: 'Carried over from Station 1 (editable).' },
  assumptions: { label: 'Pre-Interview Hypotheses', help: 'Write down your guesses before interviewing so you can compare afterward.' },
  question_guide: { label: 'Interview Guide', help: 'Focus on concrete past behavior and leave room for follow-up questions.' },
  persona_who: { label: 'User Persona: Who They Are' },
  persona_behavior: { label: 'User Persona: Current Workaround' },
  persona_pain: { label: 'User Persona: Sharpest Pain Point' },
  persona_sources: { label: 'Persona Evidence Sources', help: 'Cite interviewee codes (e.g. U1, U3) backing each persona trait.' },
  insights: { label: 'Key Insights', help: 'Insight = unexpected finding + interviewee codes + implication for your Station 3 prototype.' },
  assumption_check: { label: 'Assumed vs. Actual Reality', help: 'Which pre-interview hypotheses were confirmed and which were refuted?' },
  insight_from_s2: { label: 'Key Finding to Address', help: 'Keep your Station 2 surprise front and center while building your prototype.' },
  proto_form: { label: 'Prototype Format' },
  proto_media: { label: 'Prototype Photo or Screenshot', help: 'Upload a clear photo or screenshot of your working prototype.' },
  proto_link: { label: 'Prototype Link (Optional)', help: 'Paste your interactive demo link if built as a web micro-app.' },
  how_to_use: { label: 'How Someone Uses It (3 Steps)', help: 'Without you coaching beside them: what do they see first, tap second, and get third?' },
  target_insight: { label: 'Single Hypothesis This Prototype Tests', help: 'Test only 1–2 critical hypotheses in a single prototype iteration.' },
  demo_link: { label: 'Interactive Demo Link', help: 'Clickable prototype URL or video walkthrough link for physical builds.' },
  demo_screenshots: { label: 'Key Screen / Build Snapshots', help: 'Upload primary screen and core interaction snapshots.' },
  core_flow: { label: '60-Second Core User Flow', help: 'Step-by-step path from landing on your prototype to completing the core action within 60s.' },
  not_doing: { label: 'Deliberate Non-Goals (Scope Cuts)', help: 'List at least 2 features intentionally cut from v1 (e.g. login, store, points) and why.' },
  build_notes: { label: 'Build Tools & Trade-Off Notes', help: 'Which tools or materials did you use, how long did it take, and what changed?' },
  proto_tested: { label: 'Prototype Version Tested', help: 'Specify whether you tested a paper sketch, physical model, or web prototype.' },
  trials: { label: 'Live User Trial Log', help: 'Test on 5+ target users hands-off—record completion, hesitation quotes, and real behavior.' },
  next_decision: { label: 'Post-Trial Decision' },
  what_to_change: { label: 'Top Change for Next Iteration', help: 'Focus on the #1 place where real testers hesitated or got confused.' },
  validation_goal: { label: 'Pre-Locked Validation Hypothesis & Pass Bar', help: 'Define exact pass/fail numbers upfront (e.g. ≥4 of 5 complete unassisted in 60s).' },
  iterations: { label: 'Evidence-Driven Revisions', help: 'Log at least 1 revision cycle: before, after, and the tester code that triggered it.' },
  route_decision: { label: 'Validation Verdict & Next Route' },
  weakest_link: { label: 'Weakest Link in Current Evidence', help: 'State sample-size, context, or unverified-assumption limits honestly.' },
  cost_items: { label: 'Cost Breakdown per Unit', help: 'Include materials, printing, packaging, and any supplies paid by family—leave nothing at zero.' },
  unit_cost: { label: 'Total Cost per Unit' },
  sell_price: { label: 'Planned Price / Fee Model', help: 'If free to users, specify who covers the material and operating cost.' },
  unit_profit: { label: 'Unit Margin (Price − Unit Cost)' },
  price_checks: { label: 'Real Cost & Willingness-to-Pay Proof', help: 'Attach supplier price screenshots/receipts + 2 verbatim buyer price reactions.' },
  bmc_payer_value: { label: 'Business Canvas · Payer vs. User & Core Value', help: 'Distinguish end-user from payer (e.g. student vs. parent/client) and state why they pay.' },
  bmc_channel_revenue: { label: 'Business Canvas · Acquisition Channels & Revenue Model', help: 'How do buyers discover you? Per-unit purchase, subscription, or group order?' },
  fixed_costs: { label: 'One-Page P&L · Fixed Costs', help: 'Itemize domain, hosting/API monthly fees, tooling, prototyping, or booth costs.' },
  variable_costs: { label: 'One-Page P&L · Variable Unit Costs', help: 'Itemize materials, printing, per-call API cost, packaging, shipping, and waste.' },
  pricing_and_breakeven: { label: 'Pricing, Unit Margin & Breakeven Volume', help: 'State price, unit margin (price − variable cost), and breakeven units (fixed cost ÷ unit margin).' },
  pricing_rationale: { label: 'Pricing Rationale & Substitute Benchmark', help: 'What do buyers currently pay for substitutes, and why is your price higher or lower?' },
  price_evidence: { label: 'Supplier Quotes & Buyer Willingness-to-Pay Proof', help: 'At least 3 real proof items: supplier quote, substitute price snapshot, and verbatim buyer quote.' },
  pitch_story: { label: 'My 1-Minute Project Story', help: '6 beats: real problem → verbatim quote → prototype → test revision → unit math → next step.' },
  pitch_recording: { label: 'Demo Video or Live Presentation Photo', help: 'Upload a ~1-min walkthrough video or photo presenting to peers/mentors.' },
  qa_prep: { label: '2–3 Anticipated Q&A Responses', help: 'Prepare evidence-backed answers to the toughest questions listeners will ask.' },
  audience_feedback: { label: 'Verbatim Audience Feedback', help: 'Present to 1–2 real listeners and record their exact comments.' },
  pitch_script: { label: '3-Minute Pitch Script (6-Beat Structure)', help: '15s hook → problem & proof → live demo → validation data → unit economics → clear ask.' },
  pitch_video: { label: '3-Minute Walkthrough Video (with Live Demo)', help: 'Upload full walkthrough link/video showing working prototype and key real-world evidence.' },
  team_roles: { label: 'Team Roles & Collaboration Retrospective', help: 'Document each member’s ownership, key contribution, and one alignment adjustment.' },
  qa_defense: { label: 'Top 3 Tough Question Defenses', help: 'Pre-empt 3 hard challenges (real pain, evidence gaps, unit economics) with real data.' },
  rehearsal_feedback: { label: 'Timed Rehearsal & Listener Critiques', help: 'Rehearse with 2+ real listeners (peers, clients, or human mentors) and log elapsed time + quotes.' },
};

export function getLocalizedTemplateSection(
  secId: string,
  zhLabel: string,
  zhHelp: string | undefined,
  isEn: boolean,
): { label: string; help?: string } {
  if (!isEn) return { label: zhLabel, help: zhHelp };
  const hit = TEMPLATE_SECTION_EN[secId];
  return hit ? { label: hit.label, help: hit.help ?? zhHelp } : { label: zhLabel, help: zhHelp };
}

const RUBRIC_DIM_EN: Record<string, string> = {
  real_troubles: 'Spotted Real Everyday Problems',
  clear_choice: 'Well-Reasoned Problem Selection',
  problem_not_solution: 'Clear Problem Before Jumping to Invention',
  problem_clarity: 'Problem Clarity & Solution-Free Framing',
  pain_severity: 'True Pain Severity (Frequency × Cost)',
  vision_focus: 'Focused One-Line Vision',
  why_now_grounding: 'Grounded Why-Now Timing',
  right_people: 'Interviewed the Right Real People',
  real_quotes: 'Captured Verbatim Real Quotes',
  my_finding: 'Genuine Personal Discovery',
  sample: 'Target Respondent Sample Quality',
  questioning: 'Non-Leading Question Quality',
  facts: 'Verbatim Quotes & Behavioral Facts',
  persona: 'Evidence-Backed User Persona',
  insight: 'Actionable Key Insights',
  matches_insight: 'Prototype Matches Station 2 Insight',
  tangible_proto: 'Tangible & Testable Prototype',
  clear_steps: 'Self-Explanatory in 3 Steps',
  insight_alignment: 'Tight Alignment with Station 2 Insight',
  clickable_demo: 'Clickable & Testable Demo',
  scope_restraint: 'Scope Restraint (Deliberate Non-Goals)',
  self_explanatory_flow: '60-Second Flow Clarity',
  real_trials: 'Tested with 3+ Real People',
  honest_stickers: 'Logged Honest Confusion Points',
  evidence_decision: 'Evidence-Driven Next Decision',
  test_rigor: 'Validation Design & Sample Rigor',
  behavior_evidence: 'Behavioral Observation & Failure Log',
  iteration_logic: 'What Changed & Why (Evidence Link)',
  honest_self_critique: 'Honest Evidence Weak-Link Critique',
  honest_cost: 'Complete Unit Cost Accounting',
  math_accuracy: 'Accurate Price & Margin Math',
  willing_to_pay: 'Verified Real Buyer Willingness to Pay',
  bmc_coherence: 'Coherent Business Model Loop',
  pnl_accuracy: 'One-Page P&L & Breakeven Accuracy',
  pricing_justification: 'Pricing Rationale & Substitute Anchor',
  market_price_proof: 'Verified Market Price Proof',
  story_complete: 'Clear 1-Minute Project Story',
  real_evidence_shown: 'Backed by Real Human Proof',
  live_qa_and_feedback: 'Live Q&A & Real Listener Feedback',
  narrative_and_pacing: '3-Minute Narrative Hook & Pacing',
  evidence_backed_claims: 'End-to-End Evidence-Backed Claims',
  qa_resilience: 'Tough Q&A Defense & Rehearsal Proof',
  team_accountability: 'Team Ownership & Collaboration Clarity',
};

export function getLocalizedRubricDimName(dimId: string, zhName: string, isEn: boolean): string {
  if (!isEn) return zhName;
  return RUBRIC_DIM_EN[dimId] ?? zhName;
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
