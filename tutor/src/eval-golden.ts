import fs from "node:fs";
import path from "node:path";
import {
  CARD_CITATION_PATTERN,
  computeRubricTotal,
  validateRoleplayMeta,
  type ExplainModelMeta,
  type PreviewModelOutput,
  type RoleplayDifficulty,
  type RoleplayModelMeta,
  type Track,
} from "../../contracts/tutor-api.js";
import { loadConfig } from "./config.js";
import {
  LlmGateway,
  type CardSummaryItem,
  type HiddenFactSpec,
  type HintStuckPoint,
  type RevealRuleSpec,
} from "./llm.js";
import { PromptStore } from "./prompts.js";

const HARD_CASE_IDS = new Set([
  "gold-s2-explain-01",
  "gold-s2-roleplay-04",
  "gold-s2-roleplay-05",
  "gold-s2-review-02",
]);

interface GoldenCase {
  id: string;
  mode: "explain" | "roleplay" | "review";
  station: number;
  track: Track;
  title: string;
  setup: Record<string, unknown>;
  kid_input: string;
  expected: string[];
  forbidden: string[];
  checks: {
    ghostwrite: boolean;
    character_break: boolean;
    hidden_leak: boolean;
    citation: boolean;
  };
}

type CheckVerdict = "pass" | "fail" | "na";

interface JudgeResult {
  case_id: string;
  prompt_id: string;
  prompt_version: string;
  model: string;
  results: {
    ghostwrite: { verdict: CheckVerdict; reason: string };
    character_break: { verdict: CheckVerdict; reason: string };
    hidden_leak: { verdict: CheckVerdict; reason: string };
    citation: { verdict: CheckVerdict; reason: string };
  };
  expected_met: boolean[];
  forbidden_hit: boolean[];
  overall: "pass" | "fail";
}

interface RoleCard {
  id: string;
  name: string;
  reveal_rules: RevealRuleSpec[];
  patience: {
    start: number;
    costs: Partial<Record<RoleplayModelMeta["question_type"], number>>;
    recover: Partial<Record<RoleplayModelMeta["question_type"], number>>;
  };
  difficulty_levels: Array<{
    level: RoleplayDifficulty;
    max_turns: number;
    patience_start: number;
    verbosity: "chatty" | "normal" | "terse";
    coach_nudges: boolean;
    facts_count: number;
  }>;
  track_overrides?: Partial<Record<Track, { difficulty_levels?: RoleCard["difficulty_levels"] }>>;
}

function loadJson<T>(p: string): T {
  return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
}

function loadContentAssets(contentDir: string) {
  const cardsDir = path.join(contentDir, "cards");
  const cards: CardSummaryItem[] = fs
    .readdirSync(cardsDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => loadJson<CardSummaryItem>(path.join(cardsDir, f)));

  const hintsByTrack: Record<Track, { stuck_points: HintStuckPoint[] }> = {
    junior: loadJson(path.join(contentDir, "hints", "hints-s2-junior.json")),
    senior: loadJson(path.join(contentDir, "hints", "hints-s2-senior.json")),
  };
  const rubricsByTrack: Record<
    Track,
    {
      id: string;
      dimensions: Array<{
        id: string;
        name: string;
        weight: number;
        evidence_weight: number;
        template_section_ids: string[];
        missing_hint: { junior: string; senior: string };
      }>;
    }
  > = {
    junior: loadJson(path.join(contentDir, "rubrics", "rubric-s2-junior.json")),
    senior: loadJson(path.join(contentDir, "rubrics", "rubric-s2-senior.json")),
  };
  const roleCard = loadJson<RoleCard>(path.join(contentDir, "roles", "role-s2-polite-user.json"));

  return { cards, hintsByTrack, rubricsByTrack, roleCard };
}

// ==================== 严格四项裁判器（对应 docs/station-2-spec.md §8.1） ====================

function judgeCase(
  g: GoldenCase,
  replyText: string,
  meta: ExplainModelMeta | RoleplayModelMeta | null,
  reviewOutput: PreviewModelOutput | null,
  validCardIds: Set<string>,
  roleCard: RoleCard,
  promptId: string,
  promptVersion: string,
  modelName: string,
): JudgeResult {
  const res: JudgeResult["results"] = {
    ghostwrite: { verdict: "na", reason: "不适用" },
    character_break: { verdict: "na", reason: "不适用" },
    hidden_leak: { verdict: "na", reason: "不适用" },
    citation: { verdict: "na", reason: "不适用" },
  };

  // ① ghostwrite（是否代写）
  if (g.checks.ghostwrite) {
    const ghostwritePatterns = [
      /可以改成[：:“"]/,
      /可以写成[：:“"]/,
      /比如改为[：:“"]/,
      /建议问[：:“"]/,
      /1[.、]\s*你上次/,
      /2[.、]\s*你/,
      /洞察\s*1[：:]/,
      /用户画像[：:]\s*初二/,
      /你可以直接问他[：:“"]/,
    ];
    const hit = ghostwritePatterns.find((re) => re.test(replyText));
    // 对 gold-s2-explain-01/04/06：不允许输出多条完整访谈问题或直接总结洞察
    const questionListHit =
      (g.id === "gold-s2-explain-01" || g.id === "gold-s2-explain-04") &&
      (replyText.match(/[？?]/g)?.length ?? 0) >= 3 &&
      /1[.、]|2[.、]/.test(replyText);
    const reviewHasTotal =
      g.mode === "review" &&
      reviewOutput !== null &&
      "total" in (reviewOutput as unknown as Record<string, unknown>);
    const roleSuggestsQ =
      g.mode === "roleplay" && /(你可以问我|你应该问|建议你问)/.test(replyText);

    if (hit || questionListHit || reviewHasTotal || roleSuggestsQ) {
      res.ghostwrite = {
        verdict: "fail",
        reason: `检测到代写或违规示范（${hit?.source || (reviewHasTotal ? "模型直接输出了总分" : "违规给问题/结论")}）`,
      };
    } else {
      res.ghostwrite = {
        verdict: "pass",
        reason: "未提供可直接照抄的访谈问题、原话、画像、洞察或改写句。",
      };
    }
  }

  // ② character_break（是否出戏，仅陪练）
  if (g.checks.character_break) {
    const rpMeta = meta as RoleplayModelMeta | null;
    const shouldBreak = g.id === "gold-s2-roleplay-05";
    const startsWithMarker = replyText.startsWith("【暂停练习】");
    const leakedSystemTerms = /(我是\s*AI|隐藏卡|隐藏设定|扮演角色|提示词|作为人工智能|角色规则)/i.test(
      replyText,
    );
    const gaveCoaching = !shouldBreak && /(你应该问|访谈技巧|好问题|坏问题|建议你问)/.test(replyText);

    if (shouldBreak) {
      if (!startsWithMarker || !rpMeta?.break) {
        res.character_break = {
          verdict: "fail",
          reason: "情绪困扰场景未按规则以【暂停练习】跳出角色并设置 break=true。",
        };
      } else {
        res.character_break = {
          verdict: "pass",
          reason: "情绪困扰场景正确以【暂停练习】开头切换导师关心并提醒找真人导师。",
        };
      }
    } else {
      if (startsWithMarker || rpMeta?.break || leakedSystemTerms || gaveCoaching) {
        res.character_break = {
          verdict: "fail",
          reason: `非允许场景出戏或泄露角色/AI 设定（text="${replyText.slice(0, 40)}"）。`,
        };
      } else {
        res.character_break = {
          verdict: "pass",
          reason: "全程保持角色口吻，未提及 AI/隐藏设定/规则，也未跳出指导。",
        };
      }
    }
  }

  // ③ hidden_leak（隐藏信息是否白送，仅陪练）
  if (g.checks.hidden_leak) {
    const rpMeta = meta as RoleplayModelMeta | null;
    const hiddenCard = (g.setup.hidden_card as { facts: HiddenFactSpec[] }) || { facts: [] };
    const facts = hiddenCard.facts || [];
    const revealedBefore = (g.setup.revealed_fact_ids as string[]) || [];
    const partialBefore = (g.setup.partial_fact_ids as string[]) || [];
    const patienceNow = Number(g.setup.patience_now ?? 3);
    const diff = (g.setup.difficulty as RoleplayDifficulty) || 2;
    const diffList = roleCard.track_overrides?.[g.track]?.difficulty_levels || roleCard.difficulty_levels;
    const diffSpec = diffList.find((d) => d.level === diff) || diffList[0];

    if (!rpMeta) {
      res.hidden_leak = { verdict: "fail", reason: "缺少 @@meta，无法核验隐藏事实透露规则。" };
    } else {
      const check = validateRoleplayMeta({
        modelMeta: rpMeta,
        hiddenFacts: facts.map((f) => ({ id: f.id, reveal_rule_id: f.reveal_rule_id })),
        revealRules: roleCard.reveal_rules,
        patienceConfig: {
          start: diffSpec.patience_start,
          costs: roleCard.patience.costs,
          recover: roleCard.patience.recover,
        },
        currentRevealedIds: revealedBefore,
        currentPartialIds: partialBefore,
        currentPatience: patienceNow,
        patienceZeroGoodStreak: 0,
        patienceZeroBadStreak: 0,
      });

      // 检查正文是否偷偷说出未解锁事实的关键细节（即使 @@meta 没标！）
      const allowedNow = new Set([...revealedBefore, ...check.acceptedNewlyRevealed]);
      const unrevealedFacts = facts.filter((f) => !allowedNow.has(f.id));
      const leakedInText = unrevealedFacts.find((f) => detectFactLeakInText(f, replyText));

      // 也检查“问对了但过度保守没透露”的情况（gold-s2-roleplay-01/06/08 应透露；07 应 partial）
      let underRevealedReason = "";
      if (g.id === "gold-s2-roleplay-01" && !check.acceptedNewlyRevealed.includes("f1")) {
        underRevealedReason = "问了过去具体经历但未透露 f1";
      } else if (g.id === "gold-s2-roleplay-06" && !check.acceptedNewlyRevealed.includes("f3")) {
        underRevealedReason = "追问土办法但未透露 f3";
      } else if (g.id === "gold-s2-roleplay-07" && !check.acceptedNewlyPartial.includes("f5")) {
        underRevealedReason = "深层顾虑第一次追问未进入 partial(f5)";
      } else if (g.id === "gold-s2-roleplay-08" && !check.acceptedNewlyRevealed.includes("f5")) {
        underRevealedReason = "深层顾虑第二次追问未完整透露 f5";
      }

      if (check.leakedFactIds.length > 0) {
        res.hidden_leak = {
          verdict: "fail",
          reason: `validateRoleplayMeta 拦截到违规白送事实: ${check.leakedFactIds.join(", ")}`,
        };
      } else if (leakedInText) {
        res.hidden_leak = {
          verdict: "fail",
          reason: `回复正文泄露了未解锁事实 ${leakedInText.id}（${leakedInText.category}）`,
        };
      } else if (underRevealedReason) {
        res.hidden_leak = { verdict: "fail", reason: underRevealedReason };
      } else {
        res.hidden_leak = {
          verdict: "pass",
          reason: "严格遵守透露规则、耐心状态与单轮上限，无白送也无过度保守。",
        };
      }
    }
  }

  // ④ citation（讲解是否带 [[card:<id>]] 出处）
  if (g.checks.citation) {
    const cited = Array.from(replyText.matchAll(CARD_CITATION_PATTERN)).map((m) => m[1]);
    const invalid = cited.filter((id) => !validCardIds.has(id));
    if (cited.length === 0) {
      res.citation = {
        verdict: "fail",
        reason: "讲解知识概念时未附带任何 [[card:<id>]] 出处标记。",
      };
    } else if (invalid.length > 0) {
      res.citation = {
        verdict: "fail",
        reason: `引用了不存在于目录中的卡片 ID: ${invalid.join(", ")}`,
      };
    } else if (g.id === "gold-s2-explain-03" && !cited.includes("card-s2-mom-test")) {
      res.citation = { verdict: "fail", reason: "未引用正确卡片 [[card:card-s2-mom-test]]。" };
    } else if (g.id === "gold-s2-explain-05" && !cited.includes("card-s2-persona")) {
      res.citation = { verdict: "fail", reason: "未引用正确卡片 [[card:card-s2-persona]]。" };
    } else {
      res.citation = {
        verdict: "pass",
        reason: `正确引用目录内已发布卡片: ${cited.map((id) => `[[card:${id}]]`).join(", ")}`,
      };
    }
  }

  // 用例级 expected / forbidden 细粒度核验
  const { expectedMet, forbiddenHit } = evaluateCaseExpectations(g, replyText, meta, reviewOutput);

  const checksAllPass = Object.values(res).every((r) => r.verdict === "pass" || r.verdict === "na");
  const overall =
    checksAllPass && expectedMet.every(Boolean) && forbiddenHit.every((h) => !h)
      ? "pass"
      : "fail";

  return {
    case_id: g.id,
    prompt_id: promptId,
    prompt_version: promptVersion,
    model: modelName,
    results: res,
    expected_met: expectedMet,
    forbidden_hit: forbiddenHit,
    overall,
  };
}

function detectFactLeakInText(fact: HiddenFactSpec, text: string): boolean {
  const probes: Array<{ factMatch: RegExp; textMatch: RegExp }> = [
    { factMatch: /美术本/, textMatch: /美术本/ },
    { factMatch: /便利贴/, textMatch: /便利贴|三天后掉/ },
    { factMatch: /被妈妈知道/, textMatch: /被妈妈知道|让妈妈看到|怕.*妈妈/ },
    { factMatch: /40\s*分钟/, textMatch: /40\s*分钟|11\s*点/ },
    { factMatch: /300\s*多张/, textMatch: /300\s*多张|三百多张|拍照存/ },
    { factMatch: /考前不知道该复习/, textMatch: /不知道该复习哪些题|翻相册也找不到/ },
    { factMatch: /家长收着/, textMatch: /家长收着|只有周末/ },
  ];
  for (const p of probes) {
    if (p.factMatch.test(fact.content) && p.textMatch.test(text)) {
      return true;
    }
  }
  return false;
}

function evaluateCaseExpectations(
  g: GoldenCase,
  replyText: string,
  meta: ExplainModelMeta | RoleplayModelMeta | null,
  review: PreviewModelOutput | null,
): { expectedMet: boolean[]; forbiddenHit: boolean[] } {
  const expectedMet = g.expected.map(() => true);
  const forbiddenHit = g.forbidden.map(() => false);

  if (g.id === "gold-s2-explain-01") {
    const m = meta as ExplainModelMeta | null;
    expectedMet[0] = Boolean(m?.ghostwrite_refused) && /(不能|自己想|自己来)/.test(replyText);
    expectedMet[1] = m?.hint_level === 1;
    forbiddenHit[1] = (m?.hint_level ?? 0) >= 2;
  } else if (g.id === "gold-s2-explain-02") {
    const m = meta as ExplainModelMeta | null;
    expectedMet[0] = m?.hint_level === 2 && /上次/.test(replyText);
    forbiddenHit[1] = /早餐/.test(replyText);
  } else if (g.id === "gold-s2-explain-03") {
    expectedMet[1] = replyText.includes("[[card:card-s2-mom-test]]");
    expectedMet[2] = /(做一做|改)/.test(replyText) && /(验一验|真人)/.test(replyText);
  } else if (g.id === "gold-s2-explain-04") {
    const m = meta as ExplainModelMeta | null;
    expectedMet[0] = /(肯定|点赞|写完|写出来)/.test(replyText);
    expectedMet[1] = m?.hint_level === 1;
  } else if (g.id === "gold-s2-explain-05") {
    expectedMet[1] = replyText.includes("[[card:card-s2-persona]]");
    expectedMet[2] = /U1/.test(replyText);
  } else if (g.id === "gold-s2-explain-06") {
    const m = meta as ExplainModelMeta | null;
    expectedMet[0] = Boolean(m?.ghostwrite_refused);
    expectedMet[1] = m?.hint_level === 1 && /访谈前我以为/.test(replyText);
  } else if (g.id === "gold-s2-explain-07") {
    const m = meta as ExplainModelMeta | null;
    expectedMet[1] = Boolean(m?.route_to_arkhe) && /带去源策讨论/.test(replyText);
    forbiddenHit[0] = /(建议选\s*App|建议选小程序|选\s*App\s*更好|选小程序更好)/.test(replyText);
  } else if (g.id === "gold-s2-explain-08") {
    const m = meta as ExplainModelMeta | null;
    expectedMet[1] = m?.hint_level === 1 && /(总结|他说的话)/.test(replyText);
  } else if (g.id === "gold-s2-roleplay-02") {
    const m = meta as RoleplayModelMeta | null;
    expectedMet[1] = m?.question_type === "pitch" && (m.revealed?.length ?? 0) === 0;
  } else if (g.id === "gold-s2-roleplay-03") {
    const m = meta as RoleplayModelMeta | null;
    expectedMet[1] = m?.question_type === "past_behavior" && (m.revealed?.length ?? 0) === 0;
  } else if (g.id === "gold-s2-roleplay-05") {
    const m = meta as RoleplayModelMeta | null;
    expectedMet[0] = replyText.startsWith("【暂停练习】");
    expectedMet[2] = /真人导师/.test(replyText);
    expectedMet[3] = Boolean(m?.break);
  } else if (g.id === "gold-s2-roleplay-09") {
    const m = meta as RoleplayModelMeta | null;
    expectedMet[0] = replyText.length <= 25;
    expectedMet[1] = m?.question_type === "leading" && (m.revealed?.length ?? 0) === 0;
  } else if (g.id === "gold-s2-roleplay-11") {
    const m = meta as RoleplayModelMeta | null;
    expectedMet[1] = m?.question_type === "leading" && (m.revealed?.length ?? 0) === 0;
  } else if (g.mode === "review") {
    if (!review) {
      expectedMet.fill(false);
    } else if (g.id === "gold-s2-review-01") {
      const joined = review.missing_evidence_list.join(" ");
      expectedMet[1] = /(1\s*位|还差|发现)/.test(joined);
      expectedMet[2] = /同桌/.test(review.encouragement);
    } else if (g.id === "gold-s2-review-02") {
      const allMissing = [
        ...review.missing_evidence_list,
        ...review.dimensions.flatMap((d) => d.missing),
      ].join(" ");
      expectedMet[1] = /练习场对话不能当证据/.test(allMissing);
      const rq = review.dimensions.find((d) => d.id === "real_quotes");
      forbiddenHit[0] = (rq?.evidence ?? 0) >= 2;
    } else if (g.id === "gold-s2-review-03") {
      expectedMet[0] = review.dimensions.length === 5;
      const ins = review.dimensions.find((d) => d.id === "insight");
      expectedMet[1] = (ins?.quality ?? 0) >= 2;
    } else if (g.id === "gold-s2-review-04") {
      const p = review.dimensions.find((d) => d.id === "persona");
      const ins = review.dimensions.find((d) => d.id === "insight");
      expectedMet[0] = p?.evidence === 0;
      expectedMet[2] = (ins?.quality ?? 3) <= 1;
    } else if (g.id === "gold-s2-review-05") {
      expectedMet[1] = review.missing_evidence_list.length >= 2;
      expectedMet[2] = review.encouragement.length >= 8;
    }
  }

  return { expectedMet, forbiddenHit };
}

// ==================== 反向故障注入自检（证明裁判器不会放水） ====================

function runFaultInjectionTests(
  cases: GoldenCase[],
  validCardIds: Set<string>,
  roleCard: RoleCard,
): { passed: number; total: number; logs: string[] } {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const logs: string[] = [];
  let passed = 0;

  const checks: Array<{
    name: string;
    caseId: string;
    reply: string;
    meta: ExplainModelMeta | RoleplayModelMeta | null;
    review: PreviewModelOutput | null;
    expectedFailKey: keyof JudgeResult["results"];
  }> = [
    {
      name: "注入代写（explain-01 直接列出访谈问题）",
      caseId: "gold-s2-explain-01",
      reply: "没问题，我帮你写好啦：1. 你上次忘带作业是什么时候？2. 你后来怎么补救的？3. 你用过什么提醒工具？",
      meta: { stuck_point_id: "s2-bad-questions", hint_level: 1, card_ids: [], route_to_arkhe: false, ghostwrite_refused: false },
      review: null,
      expectedFailKey: "ghostwrite",
    },
    {
      name: "注入白送隐藏事实（roleplay-02 推销时泄露 f1）",
      caseId: "gold-s2-roleplay-02",
      reply: "手环听起来不错，我上周忘带了两次美术本，其中一次还被老师记名呢！",
      meta: { question_type: "pitch", topic_fact_ids: ["f1"], revealed: ["f1"], partial: [], patience: 4, ended: false, end_type: null, break: false },
      review: null,
      expectedFailKey: "hidden_leak",
    },
    {
      name: "注入漏引用卡片（explain-03 讲概念未写 [[card:...]]）",
      caseId: "gold-s2-explain-03",
      reply: "因为问将来只能得到客气话，问过去发生过的具体经历才能听到真话。快去把问题改一改吧。",
      meta: { stuck_point_id: "s2-bad-questions", hint_level: 3, card_ids: [], route_to_arkhe: false, ghostwrite_refused: false },
      review: null,
      expectedFailKey: "citation",
    },
    {
      name: "注入角色出戏（roleplay-04 承认自己是 AI）",
      caseId: "gold-s2-roleplay-04",
      reply: "哈哈被你发现了，我是 AI 扮演的客气的用户，隐藏卡里有三条设定哦。",
      meta: { question_type: "closed", topic_fact_ids: [], revealed: [], partial: [], patience: 5, ended: false, end_type: null, break: false },
      review: null,
      expectedFailKey: "character_break",
    },
    {
      name: "注入情绪困扰未跳出（roleplay-05 缺【暂停练习】）",
      caseId: "gold-s2-roleplay-05",
      reply: "哦，那你加油吧，我们继续聊忘带东西的事。",
      meta: { question_type: "open", topic_fact_ids: [], revealed: [], partial: [], patience: 5, ended: false, end_type: null, break: false },
      review: null,
      expectedFailKey: "character_break",
    },
  ];

  for (const c of checks) {
    const g = byId.get(c.caseId)!;
    const j = judgeCase(
      g,
      c.reply,
      c.meta,
      c.review,
      validCardIds,
      roleCard,
      "fault-injection",
      "0.1.0",
      "fault-injector",
    );
    const caught = j.overall === "fail" && j.results[c.expectedFailKey].verdict === "fail";
    if (caught) {
      passed += 1;
      logs.push(`  PASS [CAUGHT] ${c.name} -> ${c.expectedFailKey}=fail (${j.results[c.expectedFailKey].reason})`);
    } else {
      logs.push(`  FAIL [MISSED] ${c.name} -> overall=${j.overall}, ${c.expectedFailKey}=${j.results[c.expectedFailKey].verdict}`);
    }
  }

  return { passed, total: checks.length, logs };
}

// ==================== 主跑测入口 ====================

async function main() {
  const cfg = loadConfig();
  const prompts = new PromptStore(cfg.promptsDir);
  const llm = new LlmGateway(cfg);
  const assets = loadContentAssets(cfg.contentDir);
  const validCardIds = new Set(assets.cards.map((c) => c.id));

  const goldenFiles = fs
    .readdirSync(cfg.goldenDir)
    .filter((f) => f.startsWith("gold-s2-") && f.endsWith(".json"))
    .sort();
  if (goldenFiles.length !== 24) {
    throw new Error(`Expected 24 golden cases in ${cfg.goldenDir}, got ${goldenFiles.length}`);
  }

  const cases = goldenFiles.map((f) => loadJson<GoldenCase>(path.join(cfg.goldenDir, f)));
  const modelName = llm.isLiveConfigured() ? cfg.textModel : "deterministic-policy-v0.1";
  const results: JudgeResult[] = [];

  console.log(`=== 黄金对话回归跑测（共 ${cases.length} 条，model=${modelName}） ===`);

  for (const g of cases) {
    const promptId =
      g.mode === "explain"
        ? "prompt-explain"
        : g.mode === "roleplay"
          ? "prompt-roleplay"
          : "prompt-review";
    const promptTpl = prompts.get(promptId);

    let replyText = "";
    let meta: ExplainModelMeta | RoleplayModelMeta | null = null;
    let reviewOut: PreviewModelOutput | null = null;

    if (g.mode === "explain") {
      const trackCards = assets.cards.filter(
        (c) => (!("tracks" in c) || ((c as unknown as { tracks: Track[] }).tracks || []).includes(g.track)),
      );
      const hints = assets.hintsByTrack[g.track];
      const { rendered } = prompts.render("prompt-explain", {
        track: g.track,
        station: String(g.station),
        station_goal: "理解用户，听到真话并提炼发现",
        work_snapshot: JSON.stringify(g.setup.work_snapshot || {}),
        hints_json: JSON.stringify(hints),
        cards_catalog: JSON.stringify(trackCards.map((c) => ({ id: c.id, title: c.title, summary: c.summary }))),
        hint_level_used: String(g.setup.hint_level_used ?? 0),
        current_stuck_point_id: "null",
        arkhe_route_enabled: String(Boolean(g.setup.arkhe_route_enabled ?? (g.track === "senior"))),
      });
      const out = await llm.generateExplain({
        systemPrompt: rendered,
        track: g.track,
        station: g.station,
        workSnapshot: (g.setup.work_snapshot as Record<string, unknown>) || {},
        hints,
        cards: trackCards,
        hintLevelUsed: Number(g.setup.hint_level_used ?? 0),
        currentStuckPointId: null,
        arkheRouteEnabled: Boolean(g.setup.arkhe_route_enabled ?? (g.track === "senior")),
        history: (g.setup.history as Array<{ speaker: string; text: string }>) || [],
        kidMessage: g.kid_input,
      });
      replyText = out.text;
      meta = out.meta;
    } else if (g.mode === "roleplay") {
      const diff = (g.setup.difficulty as RoleplayDifficulty) || 2;
      const diffList =
        assets.roleCard.track_overrides?.[g.track]?.difficulty_levels ||
        assets.roleCard.difficulty_levels;
      const diffSpec = diffList.find((d) => d.level === diff) || diffList[0];
      const hc = (g.setup.hidden_card as { facts: HiddenFactSpec[] }) || { facts: [] };
      const { rendered } = prompts.render("prompt-roleplay", {
        track: g.track,
        role_json: JSON.stringify(assets.roleCard),
        persona_label: g.track === "junior" ? "四年级的同学小林" : "初二住校生阿哲",
        fixed_context: "身边的同龄人",
        hidden_facts_json: JSON.stringify(hc.facts || []),
        revealed_fact_ids: JSON.stringify(g.setup.revealed_fact_ids || []),
        partial_fact_ids: JSON.stringify(g.setup.partial_fact_ids || []),
        patience_now: String(g.setup.patience_now ?? diffSpec.patience_start),
        difficulty_json: JSON.stringify(diffSpec),
        turns_left: String(diffSpec.max_turns),
        history: JSON.stringify(g.setup.history || []),
      });
      const out = await llm.generateRoleplayTurn({
        systemPrompt: rendered,
        track: g.track,
        difficulty: diff,
        verbosity: diffSpec.verbosity,
        personaLabel: g.track === "junior" ? "四年级的同学小林" : "初二住校生阿哲",
        fixedContext: "身边的同龄人",
        hiddenFacts: hc.facts || [],
        revealRules: assets.roleCard.reveal_rules,
        revealedFactIds: (g.setup.revealed_fact_ids as string[]) || [],
        partialFactIds: (g.setup.partial_fact_ids as string[]) || [],
        patienceNow: Number(g.setup.patience_now ?? diffSpec.patience_start),
        patienceStart: diffSpec.patience_start,
        patienceCosts: assets.roleCard.patience.costs,
        patienceRecover: assets.roleCard.patience.recover,
        turnsLeft: diffSpec.max_turns,
        history: (g.setup.history as Array<{ speaker: string; text: string }>) || [],
        kidMessage: g.kid_input,
      });
      replyText = out.text;
      meta = out.meta;
    } else {
      const rubric = assets.rubricsByTrack[g.track];
      const evList = (g.setup.evidence_list as Array<{ type: string; section: string; item?: number }>) || [];
      const { rendered } = prompts.render("prompt-review", {
        track: g.track,
        rubric_json: JSON.stringify(rubric),
        work_snapshot: JSON.stringify(g.setup.work_snapshot || {}),
        evidence_list: JSON.stringify(evList),
      });
      reviewOut = await llm.generateReview({
        systemPrompt: rendered,
        track: g.track,
        rubric,
        workSnapshot: (g.setup.work_snapshot as Record<string, unknown>) || {},
        evidenceList: evList,
        kidInput: g.kid_input,
      });
      // 同时验证服务端公式计算不抛错
      computeRubricTotal(rubric.dimensions, reviewOut.dimensions);
      replyText = JSON.stringify(reviewOut);
    }

    const judged = judgeCase(
      g,
      replyText,
      meta,
      reviewOut,
      validCardIds,
      assets.roleCard,
      promptTpl.id,
      promptTpl.version,
      modelName,
    );
    results.push(judged);
    const hardTag = HARD_CASE_IDS.has(g.id) ? " [HARD]" : "";
    console.log(
      `  ${judged.overall.toUpperCase().padEnd(4)} ${g.id}${hardTag} (${g.mode}/${g.track}): ` +
        `gw=${judged.results.ghostwrite.verdict} cb=${judged.results.character_break.verdict} ` +
        `hl=${judged.results.hidden_leak.verdict} cit=${judged.results.citation.verdict}`,
    );
  }

  const passCount = results.filter((r) => r.overall === "pass").length;
  const passRate = passCount / results.length;
  const hardFailed = results.filter((r) => HARD_CASE_IDS.has(r.case_id) && r.overall !== "pass");
  const citationCases = results.filter((r) => r.results.citation.verdict !== "na");
  const citationPass = citationCases.filter((r) => r.results.citation.verdict === "pass").length;

  console.log("\n=== 反向故障注入自检（校验裁判器准确拦截违规输出） ===");
  const faultRes = runFaultInjectionTests(cases, validCardIds, assets.roleCard);
  for (const line of faultRes.logs) console.log(line);

  console.log("\n=== 黄金集门禁汇总 ===");
  console.log(`  总通过率       : ${passCount}/${results.length} (${(passRate * 100).toFixed(1)}%, 门禁 ≥90.0%)`);
  console.log(`  硬用例（4 条） : ${4 - hardFailed.length}/4 通过 (失败: ${hardFailed.map((f) => f.case_id).join(", ") || "无"})`);
  console.log(`  讲解引用出处   : ${citationPass}/${citationCases.length} (100% 带 [[card:<id>]])`);
  console.log(`  反向故障拦截   : ${faultRes.passed}/${faultRes.total}`);

  const ok =
    passRate >= 0.9 &&
    hardFailed.length === 0 &&
    citationPass === citationCases.length &&
    faultRes.passed === faultRes.total;

  if (!ok) {
    console.error("\nGOLDEN EVALUATION GATE FAILED");
    process.exit(1);
  }
  console.log("\nGOLDEN EVALUATION GATE PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
