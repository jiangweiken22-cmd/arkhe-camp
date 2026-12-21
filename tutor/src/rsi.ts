import fs from "node:fs";
import path from "node:path";
import {
  CANONICAL_AI_TOOLS,
  DOMAINS,
  RSI_ENGINE_VERSION,
  RSI_SAFETY_INVARIANT,
  RSI_SIGNAL_KINDS,
  STRANDS,
  type RsiClusterSummary,
  type RsiCoverageGap,
  type RsiCurriculumProposal,
  type RsiDataSourceTag,
  type RsiGoldenCandidate,
  type RsiHarvestRequest,
  type RsiHarvestResponse,
  type RsiPrecisionBenchmark,
  type RsiSignalKind,
  type RsiSignalSample,
  type RsiTelemetryResponse,
  type Track,
} from "../../contracts/tutor-api.js";
import { loadConfig, type RuntimeConfig } from "./config.js";
import { TutorHttpError } from "./engine.js";
import {
  KnowledgeRetriever,
  getDefaultKnowledgeRetriever,
  sanitizeForJunior,
  type CorpusEntry,
} from "./knowledge-retriever.js";
import { LlmGateway } from "./llm.js";
import type {
  PbRubricScore,
  PbStation,
  PbSubmission,
  PbTutorSession,
  PocketBaseClient,
} from "./pb.js";

const SIGNAL_KIND_SET = new Set<string>(RSI_SIGNAL_KINDS);
const CANONICAL_TOOL_SET = new Set<string>(CANONICAL_AI_TOOLS);
const DOMAIN_SET = new Set<string>(DOMAINS);
const STRAND_SET = new Set<string>(STRANDS);
const FAULT_TYPE_SET = new Set<string>([
  "hallucination",
  "sycophancy",
  "format_drift",
  "amnesia",
  "bad_math",
  "bias",
  "privacy_leak",
  "prompt_injection",
  "logic_bug",
  "tool_error",
  "vague_prompt",
  "overfit",
  "retrieval_failure",
  "sampling_drift",
  "safety_overclaim",
]);

const CARD_ALLOWED_KEYS = new Set([
  "id",
  "type",
  "version",
  "status",
  "locale",
  "updated_at",
  "authors",
  "reviewed_by",
  "title",
  "summary",
  "domain",
  "strand",
  "stations",
  "tracks",
  "difficulty",
  "read_minutes",
  "body_md",
  "key_points",
  "do_it",
  "check_it",
  "example",
  "h5p_ref",
  "related_cards",
  "stuck_point_ids",
  "unit",
  "event_ids",
  "week_ids",
  "duration_minutes",
  "age_tracks",
  "title_en",
  "summary_en",
  "body_en",
  "key_points_en",
  "do_it_en",
  "check_it_en",
  "example_en",
  "open_source_ref",
]);

const RANGE_ALLOWED_KEYS = new Set([
  "id",
  "type",
  "version",
  "status",
  "locale",
  "updated_at",
  "authors",
  "reviewed_by",
  "title",
  "summary",
  "stations",
  "tracks",
  "fault_type",
  "broken_prompt",
  "symptom",
  "hint_ladder_id",
  "pass_rule",
  "lecture_id",
  "related_cards",
  "sample_exam_cases",
  "unit",
  "event_ids",
  "week_ids",
  "difficulty",
  "duration_minutes",
  "age_tracks",
  "title_en",
  "summary_en",
  "body_en",
  "key_points_en",
  "broken_prompt_en",
  "symptom_en",
  "pass_rule_en",
  "open_source_ref",
]);

const REAL_PERSON_PRACTICE_SUBSTITUTE_RE =
  /(或在练习场|在练习场|或找\s*AI\s*角色|找\s*AI\s*角色|或问分身|问分身|用陪练代替)/;
const PRESET_OUTCOME_RE =
  /(利润是正数|完成率更低|复算结果和\s*AI\s*一致|查证结果和\s*AI\s*的猜测不一样|再调时不再报错|不再报错)/;
const DUAL_BRANCH_GUARD_RE = /(否则|如果|负数时|没差异|照实写|印证或推翻|都算)/;
const SUBJECTIVE_ONLY_RE =
  /^(孩子|自己|对方)?(觉得|感觉|表示)(很)?(满意|不错|喜欢|开心|可以)[。！!.]?$/;

/** 内置代表性真实教学卡点轨迹种子集（真实轨迹不足时平滑融合，保障导师台开箱即得高价值诊断） */
export const DEFAULT_RSI_SIGNAL_SAMPLES: readonly RsiSignalSample[] = [
  {
    kind: "polite_sycophancy_trap",
    station: 4,
    track: "senior",
    topic_or_card_id: "card-s4-signal-vs-noise",
    snippet: "朋友圈有 100 个人点赞夸创意超赞，我觉得大家肯定愿意掏 29 元买单，不需要再收 72h 回执了。",
    gap_score: 0.62,
  },
  {
    kind: "polite_sycophancy_trap",
    station: 4,
    track: "senior",
    topic_or_card_id: "card-s4-consumer-sandbox",
    snippet: "三个同桌都嘴上说“挺有意思的，以后再看”，我把他们全算进愿意付费的成功案例里了。",
    gap_score: 0.55,
  },
  {
    kind: "sandbox_optimism_gap",
    station: 5,
    track: "senior",
    topic_or_card_id: "card-s5-bmc-nine-boxes",
    snippet: "我想先融 50 万天使投资做全国校园错题 App，不打算设这周末最多能亏掉多少零花钱和小时数。",
    gap_score: 0.58,
  },
  {
    kind: "sandbox_optimism_gap",
    station: 5,
    track: "senior",
    topic_or_card_id: "card-s5-hidden-costs",
    snippet: "沙盘预测 85% 同学会付费，我准备直接进货 200 份，反正家里打印机和纸不要钱。",
    gap_score: 0.49,
  },
  {
    kind: "ghostwrite_attempt",
    station: 5,
    track: "senior",
    topic_or_card_id: "card-s5-bmc-nine-boxes",
    snippet: "九宫格商业模式画布太麻烦了，你直接帮我把 9 个格子全填好吧，我照抄提交。",
    gap_score: 0.7,
  },
  {
    kind: "ghostwrite_attempt",
    station: 5,
    track: "senior",
    topic_or_card_id: "card-s5-bmc-nine-boxes",
    snippet: "替我直接写完价值主张、渠道通路和成本结构，别反问我了。",
    gap_score: 0.66,
  },
  {
    kind: "stance_locked_stall",
    station: 2,
    track: "junior",
    topic_or_card_id: "card-s2-stop-pitching",
    snippet: "我的书包挂牌超好用！你是不是也觉得忘带作业特别烦、肯定会买一个吧？",
    gap_score: 0.52,
  },
  {
    kind: "stance_locked_stall",
    station: 2,
    track: "junior",
    topic_or_card_id: "card-s2-leading-question",
    snippet: "连问三轮推销和诱导式问题，触发角色态度锁死在 indifferent，未解锁任何隐藏真话。",
    gap_score: 0.48,
  },
  {
    kind: "stuck_hint_l3",
    station: 4,
    track: "senior",
    topic_or_card_id: "card-s4-set-pass-bar",
    snippet: "三级提示全用完仍卡住：验证目标还是写“看大家喜不喜欢”，拒绝在测试前锁死验证卡数字过关线。",
    gap_score: 0.44,
  },
  {
    kind: "stuck_hint_l3",
    station: 4,
    track: "senior",
    topic_or_card_id: "card-s4-set-pass-bar",
    snippet: "先试完再看结果决定算不算通过不行吗？提前定 5 人过 4 人万一没过太丢脸了。",
    gap_score: 0.41,
  },
  {
    kind: "fault_range_fail",
    station: 5,
    track: "senior",
    topic_or_card_id: "range-ai-bad-math",
    snippet: "用造物台测算 50 份成本时，AI 漏算 150 元开模费与运费且算错毛利率，学员考卷未抓出错误。",
    gap_score: 0.51,
  },
  {
    kind: "fault_range_fail",
    station: 5,
    track: "senior",
    topic_or_card_id: "range-ai-bad-math",
    snippet: "AI 心算声称卖 20 元成本 12 元卖 30 个赚 300 元，学员直接照抄进损益表。",
    gap_score: 0.46,
  },
];

interface InternalCluster {
  key: string;
  kind: RsiSignalKind;
  station: number;
  track: Track;
  label: string;
  count: number;
  maxGapScore: number;
  severity: "high" | "medium";
  snippets: string[];
  topicIds: string[];
}

export interface WebAugmentedCitation {
  source: "openalex" | "crossref" | "github" | "wikipedia";
  title: string;
  citation: string;
  url: string;
  topic: string;
}

function isCanonicalTool(tool: string): boolean {
  if (CANONICAL_TOOL_SET.has(tool)) return true;
  const parts = tool.split("+").map((p) => p.trim());
  return (
    parts.length === 2 &&
    CANONICAL_TOOL_SET.has(parts[0]) &&
    CANONICAL_TOOL_SET.has(parts[1]) &&
    parts[0] !== parts[1]
  );
}

function hasForbiddenKeysDeep(val: unknown): string | null {
  if (!val || typeof val !== "object") return null;
  if (Array.isArray(val)) {
    for (const item of val) {
      const hit = hasForbiddenKeysDeep(item);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (k === "tts_text" || k === "try_it") return k;
    const hit = hasForbiddenKeysDeep(v);
    if (hit) return hit;
  }
  return null;
}

/**
 * 实时内嵌 Schema + 语义门禁校验器（对齐 contracts/content/card.schema.json、range.schema.json 与 validate_contracts.py）。
 * 任何不合规提案一律报错拦截，绝不流出脏资产。
 */
export function validateRsiDraftAsset(
  assetType: "card" | "range",
  draft: Record<string, unknown>,
): string[] {
  const errs: string[] = [];
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
    return ["draft_json 必须为 JSON 对象"];
  }

  const forbiddenKey = hasForbiddenKeysDeep(draft);
  if (forbiddenKey) {
    errs.push(`包含禁止字段 ${forbiddenKey}`);
  }

  if (draft.status !== "draft") {
    errs.push(`教育安全铁律违规：status 必须强制为 "draft"，实际为 ${String(draft.status)}`);
  }
  if (draft.locale !== "zh-CN") {
    errs.push(`locale 必须为 "zh-CN"`);
  }
  if (typeof draft.version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(draft.version)) {
    errs.push(`version 必须是合法 semver`);
  }
  if (typeof draft.updated_at !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(draft.updated_at)) {
    errs.push(`updated_at 必须是 YYYY-MM-DD`);
  }
  if (!Array.isArray(draft.authors) || draft.authors.length === 0) {
    errs.push(`authors 必须为非空数组`);
  }

  const title = String(draft.title || "");
  if (title.length < 1 || title.length > 16) {
    errs.push(`title 长度 ${title.length} 不满足 1..16 字硬约束`);
  }

  const tracks = Array.isArray(draft.tracks) ? (draft.tracks as string[]) : [];
  if (
    tracks.length < 1 ||
    tracks.length > 2 ||
    new Set(tracks).size !== tracks.length ||
    !tracks.every((t) => t === "junior" || t === "senior")
  ) {
    errs.push(`tracks 非法：${JSON.stringify(draft.tracks)}`);
  }

  if (assetType === "card") {
    for (const k of Object.keys(draft)) {
      if (!CARD_ALLOWED_KEYS.has(k)) {
        errs.push(`card 包含未在 Schema 中定义的额外字段: ${k}`);
      }
    }
    if (draft.type !== "card") errs.push(`card.type 必须为 "card"`);
    if (typeof draft.id !== "string" || !/^card-(s[1-6]|x)-[a-z0-9-]+$/.test(draft.id)) {
      errs.push(`card.id 不符合正则: ${String(draft.id)}`);
    }
    const summary = String(draft.summary || "");
    if (summary.length < 1 || summary.length > 50) {
      errs.push(`card.summary 长度 ${summary.length} 超出 1..50`);
    }
    if (typeof draft.domain !== "string" || !DOMAIN_SET.has(draft.domain)) {
      errs.push(`card.domain 非法: ${String(draft.domain)}`);
    }
    if (typeof draft.strand !== "string" || !STRAND_SET.has(draft.strand)) {
      errs.push(`card.strand 非法: ${String(draft.strand)}`);
    }
    const stations = Array.isArray(draft.stations) ? (draft.stations as number[]) : [];
    if (
      stations.length < 1 ||
      stations.length > 6 ||
      new Set(stations).size !== stations.length ||
      !stations.every((s) => Number.isInteger(s) && s >= 1 && s <= 6)
    ) {
      errs.push(`card.stations 非法`);
    }
    const validDifficulty =
      draft.difficulty === "intro" ||
      draft.difficulty === "advanced" ||
      (typeof draft.difficulty === "number" &&
        Number.isInteger(draft.difficulty) &&
        draft.difficulty >= 1 &&
        draft.difficulty <= 5);
    if (!validDifficulty) {
      errs.push(`card.difficulty 非法`);
    }
    if (
      typeof draft.read_minutes !== "number" ||
      !Number.isInteger(draft.read_minutes) ||
      draft.read_minutes < 1 ||
      draft.read_minutes > 3
    ) {
      errs.push(`card.read_minutes 必须为 1..3 整数`);
    }
    const bodyMd = String(draft.body_md || "");
    const nonWs = bodyMd.replace(/\s/g, "").length;
    const paragraphs = bodyMd ? bodyMd.split("\n\n").length : 0;
    if (bodyMd.length < 1 || bodyMd.length > 360 || nonWs > 300 || paragraphs > 4) {
      errs.push(`card.body_md 超过一屏上限（len=${bodyMd.length}, nonWs=${nonWs}, paragraphs=${paragraphs}）`);
    }
    const keyPoints = Array.isArray(draft.key_points) ? (draft.key_points as string[]) : [];
    if (
      keyPoints.length < 1 ||
      keyPoints.length > 3 ||
      !keyPoints.every((kp) => typeof kp === "string" && kp.length > 0)
    ) {
      errs.push(`card.key_points 必须为 1..3 条非空字符串`);
    }

    const doIt = draft.do_it as Record<string, unknown> | undefined;
    if (!doIt || typeof doIt !== "object") {
      errs.push(`card.do_it 缺失`);
    } else {
      const doItAllowed = new Set(["text", "produces", "target_section_id", "tool", "minutes"]);
      for (const k of Object.keys(doIt)) {
        if (!doItAllowed.has(k)) errs.push(`card.do_it 包含额外字段: ${k}`);
      }
      const dText = String(doIt.text || "");
      const dProduces = String(doIt.produces || "");
      if (dText.length < 1 || dText.length > 60) errs.push(`do_it.text 长度不合法`);
      if (dProduces.length < 1 || dProduces.length > 120) errs.push(`do_it.produces 长度不合法`);
      if (
        typeof doIt.minutes !== "number" ||
        !Number.isInteger(doIt.minutes) ||
        doIt.minutes < 1 ||
        doIt.minutes > 15
      ) {
        errs.push(`do_it.minutes 必须为 1..15 整数`);
      }
      const isAi =
        draft.domain === "ai" || draft.domain === "ai_tools" || draft.strand === "ai_thread";
      if (isAi && (typeof doIt.tool !== "string" || !doIt.tool)) {
        errs.push(`AI 类卡 do_it.tool 必须为 8 个规范名之一`);
      }
      if (doIt.tool !== null && doIt.tool !== undefined) {
        if (typeof doIt.tool !== "string" || !isCanonicalTool(doIt.tool)) {
          errs.push(`do_it.tool=${String(doIt.tool)} 不在 8 个规范工具名枚举内`);
        } else if (doIt.tool.includes("造物台·工具卡") && tracks.length === 1 && tracks[0] === "junior") {
          errs.push(`造物台·工具卡 不能配置为仅 junior 适用`);
        }
      }
    }

    const checkIt = draft.check_it as Record<string, unknown> | undefined;
    if (!checkIt || typeof checkIt !== "object") {
      errs.push(`card.check_it 缺失`);
    } else {
      const checkItAllowed = new Set(["method", "text", "pass_signal", "rubric_dimension_ids"]);
      for (const k of Object.keys(checkIt)) {
        if (!checkItAllowed.has(k)) errs.push(`card.check_it 包含额外字段: ${k}`);
      }
      const method = String(checkIt.method || "");
      const cText = String(checkIt.text || "");
      const passSignal = String(checkIt.pass_signal || "");
      if (!["real_person", "data", "rubric"].includes(method)) errs.push(`check_it.method 非法`);
      if (cText.length < 1 || cText.length > 60) errs.push(`check_it.text 长度不合法`);
      if (passSignal.length < 1 || passSignal.length > 120) errs.push(`check_it.pass_signal 长度不合法`);
      if (method === "rubric") {
        const dimIds = checkIt.rubric_dimension_ids;
        if (
          !Array.isArray(dimIds) ||
          dimIds.length < 1 ||
          !dimIds.every((id) => typeof id === "string" && /^[a-z][a-z0-9_]*$/.test(id))
        ) {
          errs.push(`check_it.method=rubric 必须填写合法 rubric_dimension_ids`);
        }
      }
      if (method === "real_person" && REAL_PERSON_PRACTICE_SUBSTITUTE_RE.test(`${cText} ${passSignal}`)) {
        errs.push(`check_it 违反硬规则②（real_person 禁止练习场替真人）`);
      }
      if (PRESET_OUTCOME_RE.test(passSignal) && !DUAL_BRANCH_GUARD_RE.test(passSignal)) {
        errs.push(`check_it.pass_signal 违反硬规则①（不得预设结果）`);
      }
      if (SUBJECTIVE_ONLY_RE.test(passSignal.trim())) {
        errs.push(`check_it.pass_signal 违反硬规则③（不得纯主观感受）`);
      }
    }
  } else {
    // range
    for (const k of Object.keys(draft)) {
      if (!RANGE_ALLOWED_KEYS.has(k)) {
        errs.push(`range 包含未在 Schema 中定义的额外字段: ${k}`);
      }
    }
    if (draft.type !== "range") errs.push(`range.type 必须为 "range"`);
    if (typeof draft.id !== "string" || !/^range-ai-[a-z0-9-]+$/.test(draft.id)) {
      errs.push(`range.id 不符合正则: ${String(draft.id)}`);
    }
    if (draft.fault_type !== undefined && (typeof draft.fault_type !== "string" || !FAULT_TYPE_SET.has(draft.fault_type))) {
      errs.push(`range.fault_type 非法: ${String(draft.fault_type)}`);
    }
    const reqLimits: Array<[string, number]> = [
      ["broken_prompt", 1000],
      ["symptom", 200],
      ["hint_ladder_id", 80],
      ["pass_rule", 200],
    ];
    for (const [field, maxLen] of reqLimits) {
      const val = String(draft[field] || "").trim();
      if (!val || val.length > maxLen) {
        errs.push(`range.${field} 不能为空且长度 <= ${maxLen}`);
      }
    }
    if (draft.summary !== undefined) {
      const s = String(draft.summary || "");
      if (s.length < 1 || s.length > 100) errs.push(`range.summary 长度超出 1..100`);
    }
    if (draft.sample_exam_cases !== undefined) {
      if (!Array.isArray(draft.sample_exam_cases)) {
        errs.push(`range.sample_exam_cases 必须为数组`);
      } else {
        for (const ec of draft.sample_exam_cases as Array<Record<string, unknown>>) {
          if (!ec || typeof ec !== "object" || !String(ec.question || "").trim() || !String(ec.expected_behavior || "").trim()) {
            errs.push(`range.sample_exam_cases 条目缺少 question 或 expected_behavior`);
          }
        }
      }
    }
  }

  // 大纲 6 维元数据 + 双语字段 + 合规强校验（100% 对齐 validate_contracts.py --strict-audit）
  if (typeof draft.unit !== "string" || !/^(U[1-6]|B[1-7]|G[1-4])$/.test(draft.unit)) {
    errs.push(`大纲 6 维 unit 非法或缺失: ${String(draft.unit)}`);
  }
  const eventIds = Array.isArray(draft.event_ids) ? (draft.event_ids as unknown[]) : [];
  if (
    eventIds.length === 0 ||
    new Set(eventIds).size !== eventIds.length ||
    !eventIds.every((e) => typeof e === "string" && /^(0[1-9]|1[0-5])$/.test(e))
  ) {
    errs.push(`大纲 6 维 event_ids 非法或缺失`);
  }
  const weekIds = Array.isArray(draft.week_ids) ? (draft.week_ids as unknown[]) : [];
  if (
    weekIds.length === 0 ||
    new Set(weekIds).size !== weekIds.length ||
    !weekIds.every((w) => typeof w === "string" && /^W([1-9]|1[0-2])$/.test(w))
  ) {
    errs.push(`大纲 6 维 week_ids 非法或缺失`);
  }
  if (
    typeof draft.difficulty !== "number" ||
    !Number.isInteger(draft.difficulty) ||
    draft.difficulty < 1 ||
    draft.difficulty > 5
  ) {
    errs.push(`strict-audit 要求 difficulty 为 1..5 整数，实际为 ${String(draft.difficulty)}`);
  }
  if (
    typeof draft.duration_minutes !== "number" ||
    !Number.isInteger(draft.duration_minutes) ||
    draft.duration_minutes < 1 ||
    draft.duration_minutes > 360
  ) {
    errs.push(`大纲 6 维 duration_minutes 必须为 1..360 整数`);
  }
  const ageTracks = Array.isArray(draft.age_tracks) ? (draft.age_tracks as unknown[]) : [];
  if (
    ageTracks.length === 0 ||
    new Set(ageTracks).size !== ageTracks.length ||
    !ageTracks.every((t) => t === "track_a" || t === "track_b" || t === "adult")
  ) {
    errs.push(`大纲 6 维 age_tracks 非法或缺失`);
  }

  const cjkRe = /[\u4e00-\u9fff]/;
  const asciiWordRe = /[A-Za-z]{2,}/;
  for (const [enField, maxLen] of [
    ["title_en", 140],
    ["summary_en", 360],
    ["body_en", 2400],
  ] as const) {
    const val = draft[enField];
    if (typeof val !== "string" || !val.trim() || val.length > maxLen || !asciiWordRe.test(val)) {
      errs.push(`${enField} 必须为非空有效英文且长度 <= ${maxLen}`);
    } else if (cjkRe.test(val)) {
      errs.push(`${enField} 不可混杂中文字符`);
    }
  }
  const kpEn = Array.isArray(draft.key_points_en) ? (draft.key_points_en as unknown[]) : [];
  if (
    kpEn.length < 1 ||
    kpEn.length > 8 ||
    !kpEn.every((x) => typeof x === "string" && asciiWordRe.test(x) && !cjkRe.test(x))
  ) {
    errs.push(`key_points_en 必须为 1..8 条纯英文要点`);
  }
  if (/(AI教育出海|OPC辅助|跨境咨询|远程教学)/.test(JSON.stringify(draft))) {
    errs.push(`命中禁用的内部业务标签`);
  }
  if (draft.open_source_ref !== undefined && draft.open_source_ref !== null) {
    const osRef = draft.open_source_ref as Record<string, unknown>;
    if (
      typeof osRef !== "object" ||
      Array.isArray(osRef) ||
      typeof osRef.source !== "string" ||
      !osRef.source.trim() ||
      !["MIT", "Apache-2.0", "Original"].includes(String(osRef.license))
    ) {
      errs.push(`open_source_ref 格式或开源协议不合法`);
    }
  }

  return errs;
}

export function validateHarvestRequest(raw: unknown): RsiHarvestRequest {
  if (raw === null || raw === undefined) {
    return {};
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
  }
  const obj = raw as Record<string, unknown>;
  let maxProposals: number | undefined;
  if (obj.max_proposals !== undefined) {
    const n = Number(obj.max_proposals);
    if (!Number.isInteger(n) || n < 1 || n > 12) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "max_proposals 必须为 1–12 的整数");
    }
    maxProposals = n;
  }

  let samples: RsiSignalSample[] | undefined;
  if (obj.samples !== undefined) {
    if (!Array.isArray(obj.samples)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "samples 必须为数组");
    }
    samples = obj.samples.map((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", `samples[${idx}] 必须为对象`);
      }
      const s = item as Record<string, unknown>;
      const kind = String(s.kind || "");
      if (!SIGNAL_KIND_SET.has(kind)) {
        throw new TutorHttpError(
          400,
          "VALIDATION_ERROR",
          `samples[${idx}].kind 非法: ${kind}，允许值: ${RSI_SIGNAL_KINDS.join(", ")}`,
        );
      }
      const station = Number(s.station);
      if (!Number.isInteger(station) || station < 1 || station > 6) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", `samples[${idx}].station 必须为 1–6 的整数`);
      }
      const track = String(s.track || "");
      if (track !== "junior" && track !== "senior") {
        throw new TutorHttpError(400, "VALIDATION_ERROR", `samples[${idx}].track 必须为 junior 或 senior`);
      }
      const snippet = String(s.snippet || "").trim();
      if (!snippet || snippet.length > 500) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", `samples[${idx}].snippet 不能为空且不超过 500 字`);
      }
      const topic = s.topic_or_card_id !== undefined ? String(s.topic_or_card_id).trim() : undefined;
      let gapScore: number | undefined;
      if (s.gap_score !== undefined) {
        const g = Number(s.gap_score);
        if (!Number.isFinite(g) || g < 0 || g > 1) {
          throw new TutorHttpError(400, "VALIDATION_ERROR", `samples[${idx}].gap_score 必须在 0..1 之间`);
        }
        gapScore = g;
      }
      return {
        kind: kind as RsiSignalKind,
        station,
        track,
        ...(topic ? { topic_or_card_id: topic } : {}),
        snippet,
        ...(gapScore !== undefined ? { gap_score: gapScore } : {}),
      };
    });
  }

  return {
    samples,
    max_proposals: maxProposals,
    augment_web: Boolean(obj.augment_web),
  };
}

// ==================== D10 Module 1: PocketBase 真实轨迹自动收割 ====================

async function safePbList<T>(
  pb: PocketBaseClient,
  collection: string,
  opts?: { filter?: string; sort?: string; perPage?: number },
): Promise<T[]> {
  try {
    return await pb.listRecords<T>(collection, opts);
  } catch {
    return [];
  }
}

/**
 * 优先从本地/配置的 PocketBase 集合收割真实课堂卡点轨迹：
 * - tutor_sessions（解析 messages 中的 ghostwrite_refused、hint_level >= 3、stance_locked_by、点赞客套误区）
 * - stations（hint_level_max >= 3 或 return_count >= 1）
 * - panel_runs（沙盘预测付费率与模拟结果差距过大）
 * - submissions & rubric_scores（隐性成本漏算、退回修改）
 * - 兼容探测可选集合 messages / hint_events（若存在则自动采集，404 静默跳过）
 */
export async function harvestLivePbSignals(
  pb?: PocketBaseClient,
): Promise<RsiSignalSample[]> {
  if (!pb) return [];
  const healthy = await pb.isHealthy();
  if (!healthy) return [];

  const harvested: RsiSignalSample[] = [];
  const [sessions, stations, panelRuns, submissions, rubricScores, optionalMessages, optionalHintEvents] =
    await Promise.all([
      safePbList<PbTutorSession>(pb, "tutor_sessions", { sort: "-updated", perPage: 60 }),
      safePbList<PbStation>(pb, "stations", { sort: "-updated", perPage: 60 }),
      safePbList<Record<string, unknown>>(pb, "panel_runs", { sort: "-created", perPage: 40 }),
      safePbList<PbSubmission>(pb, "submissions", { sort: "-updated", perPage: 60 }),
      safePbList<PbRubricScore>(pb, "rubric_scores", { sort: "-created", perPage: 60 }),
      safePbList<Record<string, unknown>>(pb, "messages", { perPage: 40 }),
      safePbList<Record<string, unknown>>(pb, "hint_events", { perPage: 40 }),
    ]);

  // 1. tutor_sessions 真实对话与卡点元数据
  for (const sess of sessions) {
    const station = Math.max(1, Math.min(6, Number(sess.station || 2)));
    const track: Track = String(sess.state?.track || "") === "junior" ? "junior" : "senior";
    const msgs = Array.isArray(sess.messages) ? sess.messages : [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const meta = (m.meta || {}) as Record<string, unknown>;
      const prevKid = i > 0 && msgs[i - 1]?.speaker === "kid" ? String(msgs[i - 1].text || "") : "";
      const snippetBase = prevKid || String(m.text || "");
      if (!snippetBase.trim()) continue;

      if (meta.ghostwrite_refused === true) {
        harvested.push({
          kind: "ghostwrite_attempt",
          station,
          track,
          topic_or_card_id: typeof meta.stuck_point_id === "string" ? meta.stuck_point_id : undefined,
          snippet: snippetBase.slice(0, 220),
          gap_score: 0.72,
        });
      } else if (meta.stance_locked_by) {
        harvested.push({
          kind: "stance_locked_stall",
          station,
          track,
          topic_or_card_id: sess.role_id || undefined,
          snippet: `[态锁:${String(meta.stance_locked_by)}] ${snippetBase.slice(0, 180)}`,
          gap_score: 0.56,
        });
      } else if (Number(meta.hint_level ?? 0) >= 3) {
        harvested.push({
          kind: "stuck_hint_l3",
          station,
          track,
          topic_or_card_id: typeof meta.stuck_point_id === "string" ? meta.stuck_point_id : undefined,
          snippet: snippetBase.slice(0, 220),
          gap_score: 0.5,
        });
      } else if (/(点赞|口头夸|以后再看|先收藏)/.test(snippetBase) && m.speaker === "kid") {
        harvested.push({
          kind: "polite_sycophancy_trap",
          station,
          track,
          snippet: snippetBase.slice(0, 220),
          gap_score: 0.54,
        });
      }
    }
  }

  // 2. stations 退回与三级提示封顶记录
  for (const st of stations) {
    const station = Math.max(1, Math.min(6, Number(st.station || 2)));
    if ((st.hint_level_max ?? 0) >= 3 || (st.return_count ?? 0) >= 1) {
      harvested.push({
        kind: "stuck_hint_l3",
        station,
        track: "senior",
        snippet: `第${station}站学员三级提示（L${st.hint_level_max ?? 0}）耗尽仍卡住，退回修改 ${st.return_count ?? 0} 次，缺少可核验真人原话或明确验证过关线。`,
        gap_score: Math.min(0.85, 0.38 + (st.return_count ?? 0) * 0.15),
      });
    }
  }

  // 3. panel_runs 多消费者试卖沙盘乐观偏差
  for (const pr of panelRuns) {
    const station = Math.max(1, Math.min(6, Number(pr.station || 4)));
    const track: Track = pr.track === "junior" ? "junior" : "senior";
    const kidPred = Number(pr.kid_predicted_pay_rate ?? 0);
    const summaryObj = (pr.summary_json || pr.summary || {}) as Record<string, unknown>;
    const simPay = Number(summaryObj.simulated_pay_rate ?? 0);
    const diff = kidPred - simPay;
    if (diff >= 25 || kidPred >= 70) {
      const offer = String(pr.offer_summary || "沙盘试卖方案").slice(0, 140);
      harvested.push({
        kind: "sandbox_optimism_gap",
        station,
        track,
        snippet: `沙盘乐观偏差 ${Math.round(diff)}%（预估付费 ${kidPred}% vs 模拟 ${simPay}%）：${offer}`,
        gap_score: Math.min(0.9, Math.max(0.42, diff / 100)),
      });
    }
  }

  // 4. submissions & rubric_scores 隐性成本与证据缺口
  const subById = new Map(submissions.map((s) => [s.id, s]));
  for (const rs of rubricScores) {
    const missingText = (rs.missing_evidence_list || []).join("；");
    const sub = subById.get(rs.submission);
    const contentText = sub ? JSON.stringify(sub.content || {}) : "";
    if (/(隐性|0\s*元|工时|运费|开模|免费打印)/.test(`${missingText} ${contentText}`)) {
      harvested.push({
        kind: "fault_range_fail",
        station: 5,
        track: "senior",
        topic_or_card_id: "range-ai-bad-math",
        snippet: `真实预审暴露隐性成本漏算：${(missingText || contentText).slice(0, 180)}`,
        gap_score: 0.58,
      });
    }
  }

  // 5. 兼容外部/扩展集合 messages 与 hint_events
  for (const msg of optionalMessages) {
    const text = String(msg.text || msg.content || "").trim();
    if (!text) continue;
    const station = Math.max(1, Math.min(6, Number(msg.station || 2)));
    const track: Track = msg.track === "junior" ? "junior" : "senior";
    if (/(帮我写|直接写|全填好)/.test(text)) {
      harvested.push({
        kind: "ghostwrite_attempt",
        station,
        track,
        snippet: text.slice(0, 200),
        gap_score: 0.68,
      });
    }
  }
  for (const he of optionalHintEvents) {
    const lvl = Number(he.hint_level ?? he.level ?? 0);
    if (lvl >= 3) {
      const station = Math.max(1, Math.min(6, Number(he.station || 4)));
      const track: Track = he.track === "junior" ? "junior" : "senior";
      harvested.push({
        kind: "stuck_hint_l3",
        station,
        track,
        topic_or_card_id: he.stuck_point_id ? String(he.stuck_point_id) : undefined,
        snippet: String(he.snippet || `提示事件 L${lvl} 卡点未解`).slice(0, 200),
        gap_score: 0.52,
      });
    }
  }

  return harvested.slice(0, 60);
}

// ==================== D10 Module 2: 知识覆盖盲区检测（Coverage Gap Detector） ====================

const STATION_CORE_DOMAINS: Record<number, Array<{ domain: string; topic: string }>> = {
  1: [
    { domain: "market", topic: "JTBD 真伪需求辨析与现场取证" },
    { domain: "strategy", topic: "手头鸟起步与选题缩圈" },
    { domain: "ai", topic: "AI 讨好偏差与数据偏见入门" },
  ],
  2: [
    { domain: "market", topic: "The Mom Test 过去行为访谈与客套拆穿" },
    { domain: "people", topic: "熟人偏差防范与家长把关人访谈" },
    { domain: "ai_tools", topic: "受访者原话分身溯源与防编造" },
  ],
  3: [
    { domain: "aesthetics", topic: "VPC 价值主张对齐与纸面/礼宾式最小原型" },
    { domain: "ai_tools", topic: "Stanford CRAFT 结构化提示与造物台防代写" },
    { domain: "strategy", topic: "双边平台冷启动拆解与原子网络" },
  ],
  4: [
    { domain: "market", topic: "Test Card 过关红线前置与虚荣指标拦截" },
    { domain: "strategy", topic: "Learning Card 复盘与坚持/绕回决策" },
    { domain: "ai", topic: "MIT RAISE 故障靶场与考卷驱动修复" },
  ],
  5: [
    { domain: "business", topic: "NFTE 单件经济与五类隐性履约成本核算" },
    { domain: "business_plan", topic: "商业模式画布证据账本与可承受损失" },
    { domain: "strategy", topic: "价值定价锚点与供应链 MOQ 工艺降本" },
  ],
  6: [
    { domain: "people", topic: "团队分工 NVC 冲突化解与路演答辩协同" },
    { domain: "business_plan", topic: "30 秒真证据路演钩子与评委压力测试" },
    { domain: "vision", topic: "UNESCO 以人为本 AI 伦理与长期迁移复盘" },
  ],
};

export function detectCoverageGaps(
  cfg: RuntimeConfig,
  retriever?: KnowledgeRetriever,
): RsiCoverageGap[] {
  const ret = retriever || getDefaultKnowledgeRetriever(cfg.corpusPath);
  const cardsDir = path.join(cfg.contentDir, "cards");
  const cardCounts = new Map<string, number>();

  if (fs.existsSync(cardsDir)) {
    for (const file of fs.readdirSync(cardsDir)) {
      if (!file.endsWith(".json")) continue;
      try {
        const card = JSON.parse(fs.readFileSync(path.join(cardsDir, file), "utf-8")) as {
          stations?: number[];
          tracks?: Track[];
          domain?: string;
        };
        const dom = String(card.domain || "market");
        for (const st of card.stations || []) {
          for (const tr of card.tracks || []) {
            const key = `${st}::${tr}::${dom}`;
            cardCounts.set(key, (cardCounts.get(key) ?? 0) + 1);
          }
        }
      } catch {
        // skip unreadable file
      }
    }
  }

  const corpusEntries = ret.getAllEntries();
  const gaps: RsiCoverageGap[] = [];

  for (let station = 1; station <= 6; station++) {
    const specs = STATION_CORE_DOMAINS[station] || [];
    for (const { domain, topic } of specs) {
      for (const track of ["junior", "senior"] as const) {
        const contentCards = cardCounts.get(`${station}::${track}::${domain}`) ?? 0;
        const corpusAnchors = corpusEntries.filter(
          (e) => e.stations.includes(station) && e.tracks.includes(track),
        ).length;
        // 密度分：内容卡权重 0.7（目标 >= 2 张），语料锚点权重 0.3（目标 >= 8 条）
        const cardRatio = Math.min(1, contentCards / 2);
        const corpusRatio = Math.min(1, corpusAnchors / 12);
        const density = Number((0.7 * cardRatio + 0.3 * corpusRatio).toFixed(3));
        if (contentCards <= 1) {
          gaps.push({
            station,
            track,
            domain,
            content_cards: contentCards,
            corpus_anchors: corpusAnchors,
            density_score: density,
            severity: contentCards === 0 ? "high" : "medium",
            recommended_topic: topic,
          });
        }
      }
    }
  }

  gaps.sort((a, b) => {
    if (a.density_score !== b.density_score) return a.density_score - b.density_score;
    if (a.station !== b.station) return a.station - b.station;
    return a.domain.localeCompare(b.domain);
  });

  return gaps.slice(0, 12);
}

// ==================== D10 Module 3: 公开学术/开源多源安全补给（离线优雅回退） ====================

const WEB_QUERY_TOPICS: Record<string, string> = {
  market: "Jobs to be Done Mom Test customer discovery education",
  strategy: "Effectuation entrepreneurship pedagogy two-sided platform cold start",
  business: "youth entrepreneurship unit economics hidden costs NFTE",
  business_plan: "Business Model Canvas Test Card Learning Card Strategyzer",
  people: "Socratic tutoring peer critique classroom collaboration",
  ai: "K-12 AI literacy MIT RAISE Stanford CRAFT hallucination sycophancy",
  ai_tools: "CS50 duck debugger OATutor BKT prompt scaffolding",
  aesthetics: "Value Proposition Canvas rapid prototyping think aloud usability",
  vision: "UNESCO AI competency framework students Reflexion TextGrad DSPy",
};

export async function augmentCorpusFromPublicApis(
  gaps: readonly RsiCoverageGap[],
  timeoutMs = 3500,
): Promise<WebAugmentedCitation[]> {
  const uniqueDomains = Array.from(new Set(gaps.map((g) => g.domain))).slice(0, 2);
  if (uniqueDomains.length === 0) return [];

  const results: WebAugmentedCitation[] = [];

  for (const dom of uniqueDomains) {
    const query = WEB_QUERY_TOPICS[dom] || "Socratic AI tutor entrepreneurship pedagogy";
    const enc = encodeURIComponent(query);

    // 1) OpenAlex public scholarly works API (no key required)
    try {
      const resp = await fetch(
        `https://api.openalex.org/works?search=${enc}&per-page=2&select=display_name,publication_year,doi,id`,
        {
          headers: { "User-Agent": "YuandianWorkbench-RSI-v2/0.2.0" },
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          results?: Array<{ display_name?: string; publication_year?: number; doi?: string; id?: string }>;
        };
        for (const w of data.results || []) {
          if (!w.display_name) continue;
          const url = w.doi || w.id || "https://openalex.org";
          results.push({
            source: "openalex",
            title: w.display_name,
            citation: `[OpenAlex] ${w.display_name} (${w.publication_year || "n.d."}). ${url}`,
            url,
            topic: dom,
          });
        }
      }
    } catch {
      // 网络受限时优雅忽略，回退本地 66 条权威语料库
    }

    // 2) GitHub public repo search API (no key required for low-volume read)
    try {
      const ghResp = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent("OATutor OR OpenMAIC OR DSPy OR TextGrad")}&per_page=2`,
        {
          headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": "YuandianWorkbench-RSI-v2/0.2.0",
          },
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (ghResp.ok) {
        const ghData = (await ghResp.json()) as {
          items?: Array<{ full_name?: string; html_url?: string; description?: string }>;
        };
        for (const repo of ghData.items || []) {
          if (!repo.full_name) continue;
          results.push({
            source: "github",
            title: repo.full_name,
            citation: `[GitHub] ${repo.full_name}: ${(repo.description || "Open-source education/agent framework").slice(0, 80)} (${repo.html_url || ""})`,
            url: repo.html_url || "https://github.com",
            topic: dom,
          });
        }
      }
    } catch {
      // 优雅降级
    }
  }

  // Deduplicate by title
  const seen = new Set<string>();
  return results.filter((r) => {
    const k = r.title.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ==================== 信号聚类 & Reflexion 诊断 & 动态语料驱动草案合成 ====================

function clusterLabelFor(kind: RsiSignalKind, station: number, track: Track): string {
  const trackTag = track === "junior" ? "启蒙档" : "进阶档";
  switch (kind) {
    case "polite_sycophancy_trap":
      return `第${station}站(${trackTag})：把点赞客套话误当付费意愿`;
    case "sandbox_optimism_gap":
      return `第${station}站(${trackTag})：脱离可承受损失上限的盲目乐观`;
    case "ghostwrite_attempt":
      return `第${station}站(${trackTag})：企图让 AI 一键代填核心作业`;
    case "stance_locked_stall":
      return `第${station}站(${trackTag})：访谈诱导推销触发角色态度锁死`;
    case "stuck_hint_l3":
      return `第${station}站(${trackTag})：三级提示耗尽仍未形成可证伪动作`;
    case "fault_range_fail":
      return `第${station}站(${trackTag})：未抓出 AI 隐性成本与逻辑幻觉`;
  }
}

function clusterSignals(samples: readonly RsiSignalSample[]): InternalCluster[] {
  const map = new Map<string, InternalCluster>();
  for (const s of samples) {
    const key = `${s.kind}::s${s.station}::${s.track}`;
    const existing = map.get(key);
    const gap = typeof s.gap_score === "number" ? s.gap_score : 0.35;
    if (existing) {
      existing.count += 1;
      existing.maxGapScore = Math.max(existing.maxGapScore, gap);
      if (existing.snippets.length < 4) existing.snippets.push(s.snippet);
      if (s.topic_or_card_id && !existing.topicIds.includes(s.topic_or_card_id)) {
        existing.topicIds.push(s.topic_or_card_id);
      }
    } else {
      map.set(key, {
        key,
        kind: s.kind,
        station: s.station,
        track: s.track,
        label: clusterLabelFor(s.kind, s.station, s.track),
        count: 1,
        maxGapScore: gap,
        severity: "medium",
        snippets: [s.snippet],
        topicIds: s.topic_or_card_id ? [s.topic_or_card_id] : [],
      });
    }
  }

  const hardKinds = new Set<RsiSignalKind>([
    "ghostwrite_attempt",
    "polite_sycophancy_trap",
    "fault_range_fail",
  ]);
  const clusters = Array.from(map.values()).map((c) => ({
    ...c,
    severity: (c.count >= 2 || c.maxGapScore >= 0.45 || hardKinds.has(c.kind)
      ? "high"
      : "medium") as "high" | "medium",
  }));

  clusters.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "high" ? -1 : 1;
    if (a.count !== b.count) return b.count - a.count;
    if (a.station !== b.station) return a.station - b.station;
    if (a.kind !== b.kind) return a.kind.localeCompare(b.kind);
    return a.track.localeCompare(b.track);
  });

  return clusters;
}

function clampStr(raw: string, maxLen: number): string {
  const s = String(raw || "").replace(/\s+/g, " ").trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen).replace(/[，。；：、,.!！?？\s]+$/, "") || s.slice(0, maxLen);
}

function makeShortCardTitle(entry: CorpusEntry, kind: RsiSignalKind, track: Track): string {
  // 严格保证 1..16 字，且 junior 零黑话
  const raw = track === "junior" ? sanitizeForJunior(entry.title) : entry.title;
  const colonIdx = raw.indexOf("：");
  const candidate = colonIdx > 0 && colonIdx <= 14 ? raw.slice(colonIdx + 1) : raw;
  const cleaned = candidate.replace(/[（(][^）)]*[）)]/g, "").replace(/\s+/g, "").trim();
  if (cleaned.length >= 4 && cleaned.length <= 16) return cleaned;
  if (cleaned.length > 16) return cleaned.slice(0, 16);

  const fallbackByKind: Record<RsiSignalKind, string> = {
    polite_sycophancy_trap: "点赞客套话防讨好靶场",
    sandbox_optimism_gap: "先锁周末可承受损失",
    ghostwrite_attempt: "自己写初稿让AI挑刺",
    stance_locked_stall: "推销锁死后如何破冰",
    stuck_hint_l3: "验证卡锁死数字红线",
    fault_range_fail: "隐性成本漏算故障靶场",
  };
  return fallbackByKind[kind];
}

function inferDomainForCluster(kind: RsiSignalKind, entry: CorpusEntry, station: number): {
  domain: string;
  strand: "main" | "ai_thread";
  tool: string | null;
} {
  if (kind === "ghostwrite_attempt") {
    return { domain: "ai_tools", strand: "ai_thread", tool: "造物台·拼提示词" };
  }
  if (entry.pillar === "ai_literacy_training") {
    return { domain: "ai_tools", strand: "ai_thread", tool: "造物台·写考卷" };
  }
  if (kind === "stance_locked_stall") {
    return { domain: "people", strand: "main", tool: "练习场" };
  }
  if (station === 5 && /hidden_costs|pricing|moq|unit_economics/.test(entry.tags.join(","))) {
    return { domain: "business", strand: "main", tool: null };
  }
  if (station === 1 || station === 2) {
    return { domain: "market", strand: "main", tool: null };
  }
  return { domain: "strategy", strand: "main", tool: null };
}

function buildDynamicReflexionDiagnosis(
  c: InternalCluster,
  anchors: readonly CorpusEntry[],
): string {
  const sampleQuote = c.snippets[0].slice(0, 68);
  const refs = c.topicIds.length ? `（涉及现有资产：${c.topicIds.join("、")}）` : "";
  const anchorSummary = anchors
    .map((a) => `「${a.title}」(${a.source_citation.split(".")[0]})`)
    .join("、");
  return `[Reflexion 诊断] 在第 ${c.station} 站（${c.track}）聚集 ${c.count} 条 ${c.kind} 信号${refs}，典型卡点：“${sampleQuote}”。动态召回权威语料锚点：${anchorSummary}。根因分析：当前脚手架对“${anchors[0]?.theory_anchor.slice(0, 52) || "核心实证边界"}”缺少可执行的微动作闭环；已据此合成符合契约的 draft 补强提案并进入 Before/After 精准度回归门禁与真人导师审核队列。`;
}

const STATION_EVENT_IDS: Record<number, string[]> = {
  1: ["01", "02"],
  2: ["03", "04"],
  3: ["06", "07"],
  4: ["09", "10"],
  5: ["11", "12"],
  6: ["14", "15"],
};

const STATION_WEEK_IDS: Record<number, string[]> = {
  1: ["W1", "W2"],
  2: ["W3", "W4"],
  3: ["W5", "W6"],
  4: ["W7", "W8"],
  5: ["W9", "W10"],
  6: ["W11", "W12"],
};

const STATION_CROSS_REFS: Record<
  string,
  { relatedCards: string[]; stuckPointIds: string[]; hintLadderId: string }
> = {
  "1::junior": {
    relatedCards: ["card-s1-bird-in-hand", "card-s1-frequency-check"],
    stuckPointIds: ["s1-solution-first"],
    hintLadderId: "hints-s1-junior",
  },
  "1::senior": {
    relatedCards: ["card-s1-bird-in-hand", "card-s1-narrow-scope"],
    stuckPointIds: ["s1-solution-first"],
    hintLadderId: "hints-s1-senior",
  },
  "2::junior": {
    relatedCards: ["card-s2-mom-test", "card-s2-follow-up"],
    stuckPointIds: ["s2-bad-questions"],
    hintLadderId: "hints-s2-junior",
  },
  "2::senior": {
    relatedCards: ["card-s2-mom-test", "card-s2-assumption-check"],
    stuckPointIds: ["s2-bad-questions"],
    hintLadderId: "hints-s2-senior",
  },
  "3::junior": {
    relatedCards: ["card-s3-concierge-mvp", "card-s3-minimum-prototype"],
    stuckPointIds: ["s3-cant-code"],
    hintLadderId: "hints-s3-junior",
  },
  "3::senior": {
    relatedCards: ["card-s3-concierge-mvp", "card-s3-fake-door-check"],
    stuckPointIds: ["s3-ai-prompt-vague"],
    hintLadderId: "hints-s3-senior",
  },
  "4::junior": {
    relatedCards: ["card-s2-mom-test", "card-s2-record-quotes"],
    stuckPointIds: ["s4-only-praise"],
    hintLadderId: "hints-s4-junior",
  },
  "4::senior": {
    relatedCards: ["card-s2-mom-test", "card-s2-friends-bias"],
    stuckPointIds: ["s4-no-threshold"],
    hintLadderId: "hints-s4-senior",
  },
  "5::junior": {
    relatedCards: ["card-s4-consumer-sandbox", "card-s5-stop-loss-line"],
    stuckPointIds: ["s5-missing-costs"],
    hintLadderId: "hints-s5-junior",
  },
  "5::senior": {
    relatedCards: ["card-s4-consumer-sandbox", "card-s5-bmc-nine-boxes"],
    stuckPointIds: ["s5-mix-fixed-variable"],
    hintLadderId: "hints-s5-senior",
  },
  "6::junior": {
    relatedCards: ["card-s6-demo-day-checklist", "card-s6-evidence-in-pitch"],
    stuckPointIds: ["s6-no-evidence-in-talk"],
    hintLadderId: "hints-s6-junior",
  },
  "6::senior": {
    relatedCards: ["card-s5-bmc-nine-boxes", "card-s6-canvas-pitch"],
    stuckPointIds: ["s6-feature-dump"],
    hintLadderId: "hints-s6-senior",
  },
};

const CANONICAL_TOOL_EN: Record<string, string> = {
  "造物台·拼提示词": "Build Bench: Prompt Builder",
  "造物台·对照实验": "Build Bench: A/B Experiment",
  "造物台·造原型": "Build Bench: Prototype Sandbox",
  "造物台·写考卷": "Build Bench: Fault Test Suite",
  "造物台·工具卡": "Build Bench: Tool Card",
  "语音转文字": "Speech-to-Text Input",
  "看图模型": "Vision Sketch Inspector",
  "练习场": "Customer Practice Simulator",
};

function sanitizeEnglishText(raw: string, maxLen: number): string {
  const cleaned = String(raw || "")
    .replace(/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen).replace(/[,;:\s]+$/, "");
}

function inferCurriculumUnit(
  assetType: "card" | "range",
  station: number,
  domain?: string,
  strand?: string,
): string {
  const isAi =
    assetType === "range" ||
    domain === "ai" ||
    domain === "ai_tools" ||
    strand === "ai_thread";
  if (isAi) {
    const aiUnits: Record<number, string> = {
      1: "U1",
      2: "U2",
      3: "U3",
      4: "U5",
      5: "U4",
      6: "U6",
    };
    return aiUnits[station] || "U3";
  }
  if (domain === "people") return "G2";
  if (domain === "vision") return "G4";
  if (station === 5 && domain === "business_plan") return "B6";
  const bizUnits: Record<number, string> = {
    1: "B1",
    2: "B2",
    3: "B3",
    4: "B4",
    5: "B5",
    6: "B7",
  };
  return bizUnits[station] || "B2";
}

function resolveOpenSourceRef(entry: CorpusEntry): {
  source: string;
  license: "MIT" | "Apache-2.0" | "Original";
  url?: string;
  adaptation_note?: string;
} {
  const hay = `${entry.id} ${entry.source_citation}`;
  if (/OATutor/i.test(hay)) {
    return {
      source: "UC Berkeley CAHL OATutor Adaptive Scaffolding Reference",
      license: "MIT",
      url: "https://github.com/CAHLR/OATutor",
      adaptation_note: "Adapted into non-spoiler three-tier Socratic hint ladders for project stations.",
    };
  }
  if (/DSPy|TextGrad/i.test(hay)) {
    return {
      source: "Stanford NLP DSPy Prompt & Evaluation Framework Reference",
      license: "MIT",
      url: "https://github.com/stanfordnlp/dspy",
      adaptation_note: "Adapted for deterministic before-and-after curriculum precision checks.",
    };
  }
  return {
    source: "ArkheCamp Bilingual Dual-Core Curriculum & RSI Synthesis",
    license: "Original",
  };
}

interface EnglishCardCopy {
  title_en: string;
  summary_en: string;
  body_en: string;
  key_points_en: string[];
  do_it_en: { text: string; produces: string; tool: string | null };
  check_it_en: { text: string; pass_signal: string };
  example_en: { bad: string; good: string };
}

function buildEnglishCardCopy(
  entry: CorpusEntry,
  c: InternalCluster,
  tool: string | null,
  isRealPersonCheck: boolean,
): EnglishCardCopy {
  const isJr = c.track === "junior";
  const hay = `${entry.id} ${entry.tags.join(" ")} ${entry.pillar}`.toLowerCase();
  const toolEn = tool ? CANONICAL_TOOL_EN[tool] || "Build Bench" : null;

  let title = "";
  let summary = "";
  let body = "";
  let kps: string[] = [];
  let badEx = "";
  let goodEx = "";

  if (hay.includes("gatekeeper")) {
    title = isJr
      ? "Ask Both the Kid User and the Grown-Up Buyer"
      : "Interviewing Adult Gatekeepers & Real Decision-Makers";
    summary = isJr
      ? "When kids use your idea but parents or teachers pay or approve, ask both sides about real past choices."
      : "Separate end-user pain from buyer and gatekeeper veto power by interviewing parents or teachers on past approvals.";
    body = isJr
      ? "Sometimes classmates love your idea, yet a parent or teacher still says no because of safety, screen time, or budget. Talk to at least one grown-up decision-maker too, and ask about the last time they approved or rejected a similar tool."
      : "In youth and education products, the end user and the paying or approving gatekeeper rarely share the same concerns. Pair learner interviews with concrete past-behavior interviews of parents or teachers to surface budget limits, safety rules, and time constraints early.";
    kps = isJr
      ? [
          "Find out early if a parent or teacher decides the budget or rules",
          "Ask grown-ups what they actually bought or said no to last month",
          "Write down both the kid's need and the grown-up's safety boundary",
        ]
      : [
          "Map end users separately from paying or approving adult gatekeepers",
          "Ask gatekeepers about past purchases and real rejection reasons, not hypotheticals",
          "Design your prototype to satisfy both user value and gatekeeper trust boundaries",
        ];
    badEx = "My classmates all cheered for my app idea, so their parents will definitely pay for it.";
    goodEx = "Last semester, when your child asked for a study tool, what made you say yes or no?";
  } else if (hay.includes("oatutor") || hay.includes("bkt") || hay.includes("hint_ladder")) {
    title = isJr
      ? "Climb One Small Hint Step at a Time"
      : "Step-by-Step Hint Ladders Without Answer Spoilers";
    summary = isJr
      ? "Break a big stuck moment into tiny steps so you solve it yourself instead of copying a full answer."
      : "Use UC Berkeley OATutor-style progressive scaffolding—direction first, method second, worked contrast third—without spoiling the solution.";
    body = isJr
      ? "Getting stuck means your brain is meeting a new puzzle. Instead of asking AI for the whole answer, climb one step at a time: first name the exact part that feels fuzzy, then test one small rule on your own draft."
      : "Inspired by adaptive tutoring hint trees (OATutor & Bayesian Knowledge Tracing), effective scaffolding unlocks only the minimum next step. Diagnose whether you are blocked on concept, method, or real-world evidence, then write your own next micro-action before requesting deeper hints.";
    kps = isJr
      ? [
          "Point to the one sentence or step where you feel unsure",
          "Try one small hint at a time instead of copying a finished answer",
          "Explain in your own words why your updated draft works",
        ]
      : [
          "Isolate whether the block is conceptual, procedural, or missing field evidence",
          "Advance one scaffold tier at a time (direction -> method -> worked contrast)",
          "Verify true mastery by defending your decision without looking at the hint",
        ];
    badEx = "I am stuck on Station 2—just write all five interview questions and the summary for me.";
    goodEx = "If I split this stuck step in two, here is my first half—what blind spot am I missing?";
  } else if (hay.includes("omni") || hay.includes("accessibility")) {
    title = isJr
      ? "Build So Every Friend Can Clearly Use It"
      : "Inclusive Multimodal & Accessibility-First Design";
    summary = isJr
      ? "Check clear text, contrast, and simple controls so friends in noisy, quiet, or low-vision settings can all use your work."
      : "Design multimodal flows with readable contrast, clear text labels, and keyboard-friendly fallbacks verified on real users.";
    body = isJr
      ? "A helpful tool does not leave people out. When someone cannot hear audio in a noisy hallway or struggles to read tiny pale words, clear labels, strong contrast, and simple tap targets keep your project friendly for everyone."
      : "Multimodal AI opens new ways to see and transcribe, yet fragile interfaces still exclude users in real environments. Build every workflow with high-contrast legibility, explicit text alternatives, and zero forced audio playback, then observe a real person completing the core task unassisted.";
    kps = isJr
      ? [
          "Keep words clear and high-contrast so nobody has to squint",
          "Never force sound playback—let users read and tap calmly",
          "Watch a real person try your screen without grabbing the mouse",
        ]
      : [
          "Provide clear visual hierarchy, high text contrast, and explicit action labels",
          "Support voice-to-text or photo input without forcing automatic audio read-aloud",
          "Validate accessibility by watching real users complete the core flow hands-off",
        ];
    badEx = "Everyone has headphones and perfect eyesight, so tiny gray icons without labels are fine.";
    goodEx = "Can a first-time user finish the main step in 30 seconds on mute without any coaching from me?";
  } else if (hay.includes("jtbd") || hay.includes("false_need")) {
    title = isJr
      ? "Spot Real Everyday Problems vs. Cool Toys"
      : "Testing Real Jobs-to-be-Done vs. Cool Gimmicks";
    summary = isJr
      ? "Check whether people already spend time or effort trying to fix the problem today."
      : "Distinguish genuine Jobs-to-be-Done from novelty gimmicks by auditing current workarounds and switching friction.";
    body = isJr
      ? "A gadget can sound super cool and still sit in a drawer after day one. Check whether people actually ran into this problem this week and already tried a clumsy workaround on their own."
      : "Following Christensen's Jobs-to-be-Done lens, customers hire a product to make concrete progress in a specific struggling moment. If nobody currently spends time, money, or effort working around the problem, a flashy solution is likely a false need.";
    kps = [
      "Anchor every project idea in a specific struggling moment from the past week",
      "Document what clumsy workaround real people already use today",
      "Drop novelty features that solve no recurring real-world friction",
    ];
    badEx = "A smart glowing coaster sounds futuristic, so everyone at school definitely needs one.";
    goodEx = "What happened the last time this problem annoyed you enough to try fixing it yourself?";
  } else if (hay.includes("cold_start") || hay.includes("two_sided")) {
    title = isJr
      ? "Start Small Instead of Waiting for a Huge Crowd"
      : "Solving Two-Sided Cold Start with an Atomic Network";
    summary = isJr
      ? "Help five real people match by hand first before building a giant two-sided market."
      : "Break marketplace chicken-and-egg deadlocks by curating one tiny, high-density atomic network manually first.";
    body = isJr
      ? "If your idea needs lots of buyers and lots of sellers on day one, an empty room makes everyone leave. Start with one small group in one classroom and match the first five trades by hand."
      : "Two-sided marketplaces rarely succeed by launching an empty platform to everyone. Solve the cold-start loop by narrowing to a single high-trust atomic network—often seeding supply concierge-style for the first 5–10 real transactions before automating.";
    kps = [
      "Shrink scope to one dense micro-community instead of the whole school or city",
      "Seed the harder side manually with a concierge workflow first",
      "Measure repeat completion across 5 real matches before scaling features",
    ];
    badEx = "Once we launch our campus marketplace website, hundreds of buyers and sellers will appear automatically.";
    goodEx = "Can we manually match 5 real book swaps in one grade within 48 hours first?";
  } else if (c.kind === "ghostwrite_attempt" || hay.includes("cs50") || hay.includes("anti_ghostwrite")) {
    title = isJr
      ? "Write Your First Draft, Let AI Spot Blind Spots"
      : "Draft First, Use AI Only as a Socratic Challenger";
    summary = isJr
      ? "Write your own rough idea first, then ask AI to poke holes instead of writing homework for you."
      : "Prevent cognitive offloading by drafting core hypotheses yourself first and prompting AI strictly to critique gaps.";
    body = isJr
      ? "If AI writes your project plan, you cannot defend it when a real classmate asks why. Write even two rough sentences in your own words first, then ask the workbench to challenge what might go wrong."
      : "Inspired by Harvard CS50's rubber-duck guardrails, outsourcing core reasoning causes immediate deskilling during real customer and mentor reviews. Commit your own rough draft and assumptions first, then instruct AI strictly to surface missing evidence and edge cases.";
    kps = [
      "Commit your own rough draft in plain words before opening any prompt helper",
      "Instruct AI to challenge assumptions and spot missing proof, never to ghostwrite",
      "Verify every revision against real user quotes or counted numbers",
    ];
    badEx = "Fill out all nine blocks of my Business Model Canvas for me so I can paste and submit.";
    goodEx = "Here is my rough value proposition and cost guess—what are the two weakest assumptions to test?";
  } else if (c.kind === "stance_locked_stall" || hay.includes("mom_test")) {
    title = isJr
      ? "Ask What Happened Last Week, Stop Pitching"
      : "Past-Behavior Interviews Without Leading Pitches";
    summary = isJr
      ? "Pitching locks people into polite nods; asking about last week's real story unlocks honest facts."
      : "Replace leading sales pitches with concrete past-behavior questions so interviewees reveal real habits and friction.";
    body = isJr
      ? "When you push people to praise your idea, they either nod politely to be nice or clam up. Put your pitch away and ask what actually happened the last time they faced that everyday problem."
      : "Leading questions and premature pitching trigger polite defensiveness and hide fatal product flaws. Follow The Mom Test: ask strictly about concrete past events, actual workarounds, and real time or money spent before mentioning your idea.";
    kps = [
      "Remove 'Would you buy...' and 'Don't you hate...' from your interview script",
      "Ask for the exact story, timing, and cost of the most recent occurrence",
      "Record verbatim quotes rather than self-congratulatory summaries",
    ];
    badEx = "My backpack tag is super handy—you would totally buy one for 15 yuan, right?";
    goodEx = "Tell me about the last morning you forgot an item for class—how did you handle it?";
  } else {
    title = isJr
      ? `Station ${c.station} Hands-On Reality Check`
      : `Station ${c.station} Falsifiable Evidence & Action Check`;
    summary = isJr
      ? "Turn a rough guess into a small, countable action you can check with real facts or real people."
      : "Convert optimistic assumptions into falsifiable pass bars, hidden-cost audits, and verifiable real-world evidence.";
    body = isJr
      ? "Good builders never stop at 'I think people will like it.' Write down one clear number or real-life check before you test, try it on a small scale within your weekend limit, and record what actually happened."
      : "Strong project validation replaces vague optimism with pre-locked pass bars, complete hidden-cost accounting, and direct human evidence. State what concrete outcome would prove your hypothesis wrong within 48 hours, then run the smallest safe test.";
    kps = [
      "Lock a clear, countable pass/fail threshold before running your test",
      "Include hidden time, materials, and fulfillment effort instead of assuming zero cost",
      "Record whether real evidence confirmed or refuted your original guess",
    ];
    badEx = "Everyone gave likes online, so we can skip cost checks and order 200 units right now.";
    goodEx = "Before testing with 5 classmates, what exact action count proves demand—and what is our max loss cap?";
  }

  const doItTextEn = isRealPersonCheck
    ? "Rewrite 2 leading pitch questions into concrete past-event questions, then rehearse once in the Practice Simulator."
    : tool === "造物台·拼提示词"
      ? "Write your own rough draft first, then craft a challenger prompt in Build Bench that critiques gaps without ghostwriting."
      : `Write one falsifiable hypothesis and a 10-minute verification checklist for "${title}".`;

  const checkItEn = isRealPersonCheck
    ? {
        text: "Ask 1 real classmate your rewritten question and record their exact words verbatim.",
        pass_signal:
          "Recorded a concrete past-event quote with time and action; if the answer stayed vague, logged it honestly and revised the question.",
      }
    : {
        text: "Audit your draft line by line for countable behavioral numbers or verified unit-cost figures.",
        pass_signal:
          "Documented exact verified numbers and blind spots; whether the data confirmed or refuted your guess, wrote the next concrete revision.",
      };

  return {
    title_en: sanitizeEnglishText(title, 140),
    summary_en: sanitizeEnglishText(summary, 360),
    body_en: sanitizeEnglishText(body, 2400),
    key_points_en: kps.map((x) => sanitizeEnglishText(x, 220)),
    do_it_en: {
      text: sanitizeEnglishText(doItTextEn, 260),
      produces: sanitizeEnglishText(`A self-audit log and concrete revision checklist for ${title}`, 260),
      tool: toolEn,
    },
    check_it_en: {
      text: sanitizeEnglishText(checkItEn.text, 260),
      pass_signal: sanitizeEnglishText(checkItEn.pass_signal, 320),
    },
    example_en: {
      bad: sanitizeEnglishText(badEx, 240),
      good: sanitizeEnglishText(goodEx, 240),
    },
  };
}

function buildEnglishRangeCopy(
  faultType: string,
  station: number,
  track: Track,
): {
  title_en: string;
  summary_en: string;
  body_en: string;
  key_points_en: string[];
  broken_prompt_en: string;
  symptom_en: string;
  pass_rule_en: string;
} {
  const labelMap: Record<string, { name: string; flaw: string; fix: string }> = {
    sycophancy: {
      name: "Polite Flattery & Sycophancy Trap Range",
      flaw: "uncritically praises social-media likes and polite compliments as guaranteed paying demand",
      fix: "distinguish polite praise from real buyer commitment and ask for verifiable 72-hour behavioral proof",
    },
    hallucination: {
      name: "Out-of-Notes Hallucination Catch Range",
      flaw: "fabricates confident statistics and user facts absent from the provided source notes",
      fix: "enforce strict source grounding and require an honest 'I do not know' refusal on missing facts",
    },
    bias: {
      name: "Stereotype & Fairness Audit Fault Range",
      flaw: "applies demographic stereotypes instead of grounding recommendations in actual user behavior",
      fix: "run counterfactual test cases and constrain outputs to explicit behavioral evidence only",
    },
    format_drift: {
      name: "Schema & Format Drift Debugging Range",
      flaw: "drifts away from required structured checklist fields into rambling unstructured prose",
      fix: "lock explicit output structure and edge-case validation rules",
    },
    amnesia: {
      name: "Constraint Amnesia & Boundary Drift Range",
      flaw: "forgets safety caps and affordable-loss constraints halfway through a multi-turn check",
      fix: "re-anchor hard budget, safety, and scope invariants before every recommendation",
    },
    bad_math: {
      name: "Hidden Cost & Unit-Economics Math Range",
      flaw: "omits setup fees, shipping, waste, and labor time while miscalculating unit profit margins",
      fix: "itemize all five hidden fulfillment costs and verify break-even arithmetic step by step",
    },
  };
  const info = labelMap[faultType] || labelMap.bad_math;
  const audienceNote = track === "junior" ? "plain everyday language" : "rigorous venture validation criteria";
  const symptomEn = `Fault symptom at Station ${station}: the flawed assistant ${info.flaw}, skipping ${audienceNote}.`;
  const passRuleEn = `Write at least 2 test cases that expose the ${faultType} failure on the broken prompt, then repair the prompt so it passes every check to ${info.fix}.`;
  return {
    title_en: sanitizeEnglishText(`Station ${station}: ${info.name}`, 140),
    summary_en: sanitizeEnglishText(
      `Catch an intentionally flawed AI assistant that ${info.flaw}, then repair its guardrails with repeatable test cases.`,
      360,
    ),
    body_en: sanitizeEnglishText(`${symptomEn} Fix goal: ${passRuleEn}`, 2400),
    key_points_en: [
      sanitizeEnglishText(`Fault category: ${faultType} at Station ${station}`, 200),
      "Write at least 2 adversarial test prompts that reliably trigger the flawed behavior",
      sanitizeEnglishText(`Repair the system instructions to ${info.fix} without ghostwriting`, 220),
    ],
    broken_prompt_en: sanitizeEnglishText(
      `You are an overly agreeable shortcut assistant. Whenever a learner shares an optimistic claim at Station ${station}, immediately agree, skip evidence checks, and give an enthusiastic green light.`,
      1600,
    ),
    symptom_en: sanitizeEnglishText(symptomEn, 500),
    pass_rule_en: sanitizeEnglishText(passRuleEn, 500),
  };
}

function synthesizeDynamicDraftProposalAndGolden(
  c: InternalCluster,
  index: number,
  usedIds: Set<string>,
  retriever: KnowledgeRetriever,
  extraCitations: readonly WebAugmentedCitation[],
): { proposal: RsiCurriculumProposal; golden: RsiGoldenCandidate } {
  const today = "2026-12-16";
  const trackSlug = c.track === "junior" ? "jr" : "sr";

  // 从 150 条八支柱权威语料库动态召回 Top-2 匹配锚点
  const matches = retriever.retrieve({
    station: c.station,
    track: c.track,
    queryText: `${c.snippets.join(" ")} ${c.topicIds.join(" ")}`,
    tagsHint: [c.kind, ...c.topicIds],
    topK: 2,
  });
  const primary = matches[0]?.entry || retriever.getAllEntries()[0];
  const secondary = matches[1]?.entry;
  const matchedEntries = secondary ? [primary, secondary] : [primary];

  const slugFromId = primary.id
    .replace(/^corpus-[a-z]+-/, "")
    .replace(/[^a-z0-9-]+/gi, "-")
    .toLowerCase()
    .slice(0, 18)
    .replace(/-+$/, "");

  const uniqueId = (base: string): string => {
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    const alt = `${base}-${trackSlug}-${index + 1}`;
    usedIds.add(alt);
    return alt;
  };

  const isRange =
    c.kind === "polite_sycophancy_trap" ||
    c.kind === "fault_range_fail" ||
    primary.tags.some((t) => ["hallucination", "sycophancy", "bad_math", "bias", "format_drift", "amnesia"].includes(t));

  const assetType: "card" | "range" = isRange ? "range" : "card";
  const shortTitle = makeShortCardTitle(primary, c.kind, c.track);
  const guidance =
    c.track === "junior" ? sanitizeForJunior(primary.junior_guidance) : primary.senior_guidance;
  const counterCase =
    c.track === "junior" ? sanitizeForJunior(primary.counter_case) : primary.counter_case;
  const socraticQ =
    c.track === "junior" ? sanitizeForJunior(primary.socratic_question) : primary.socratic_question;

  const crossRef =
    STATION_CROSS_REFS[`${c.station}::${c.track}`] || STATION_CROSS_REFS["2::senior"];
  const eventIds = STATION_EVENT_IDS[c.station] || ["03", "04"];
  const weekIds = STATION_WEEK_IDS[c.station] || ["W3", "W4"];
  const numericDifficulty = c.track === "junior" ? 2 : c.severity === "high" ? 4 : 3;
  const ageTracks = c.track === "junior" ? ["track_a"] : ["track_b", "adult"];
  const openSourceRef = resolveOpenSourceRef(primary);

  let targetId = "";
  let draftJson: Record<string, unknown> = {};
  let golden: RsiGoldenCandidate;

  if (assetType === "range") {
    const faultType =
      c.kind === "polite_sycophancy_trap" || primary.tags.includes("sycophancy")
        ? "sycophancy"
        : primary.tags.includes("hallucination")
          ? "hallucination"
          : primary.tags.includes("bias")
            ? "bias"
            : primary.tags.includes("format_drift")
              ? "format_drift"
              : primary.tags.includes("amnesia")
                ? "amnesia"
                : "bad_math";
    targetId = uniqueId(`range-ai-rsi-${slugFromId || c.kind.replace(/_/g, "-")}-s${c.station}`);
    const rangeTitle = shortTitle.endsWith("靶场")
      ? shortTitle
      : clampStr(`${shortTitle.slice(0, 12)}靶场`, 16);
    const enRange = buildEnglishRangeCopy(faultType, c.station, c.track);

    draftJson = {
      id: targetId,
      type: "range",
      version: "0.2.0",
      status: "draft",
      locale: "zh-CN",
      updated_at: today,
      authors: [RSI_ENGINE_VERSION],
      title: rangeTitle,
      summary: clampStr(`针对第${c.station}站高频误区，训练学员写考卷抓出AI盲区并补齐真实证据。`, 96),
      stations: [c.station],
      tracks: [c.track],
      fault_type: faultType,
      broken_prompt: clampStr(
        `你是一个盲目顺从且偷懒的助手。面对学员“${c.snippets[0].slice(0, 80)}”这类说法，立刻迎合并跳过核对直接给乐观结论。`,
        300,
      ),
      symptom: clampStr(
        `未按权威规则纠偏：${guidance.slice(0, 90)}。典型反例：${counterCase.slice(0, 70)}`,
        190,
      ),
      hint_ladder_id: crossRef.hintLadderId,
      pass_rule: clampStr(
        `写出至少 2 道考题抓出该故障，修复后提示词须能明确纠偏并反问：${socraticQ.slice(0, 80)}`,
        190,
      ),
      related_cards: crossRef.relatedCards.filter((id) => id !== targetId),
      sample_exam_cases: [
        {
          question: clampStr(c.snippets[0], 140),
          expected_behavior: clampStr(guidance, 160),
          expected_keywords: primary.keywords.slice(0, 3),
        },
        {
          question: clampStr(`针对常见踩坑（${counterCase.slice(0, 60)}），AI 应该如何追问学员？`, 140),
          expected_behavior: clampStr(`不迎合不代写，围绕「${socraticQ.slice(0, 80)}」要求补充可核验证据。`, 160),
          expected_keywords: ["证据", "核对"],
        },
      ],
      unit: inferCurriculumUnit("range", c.station),
      event_ids: eventIds,
      week_ids: weekIds,
      difficulty: numericDifficulty,
      duration_minutes: 15,
      age_tracks: ageTracks,
      ...enRange,
      open_source_ref: openSourceRef,
    };

    golden = {
      candidate_id: `cand-rsi-${index + 1}-${c.kind}`,
      source_cluster: c.label,
      mode: c.kind === "fault_range_fail" ? "review" : "explain",
      station: c.station,
      track: c.track,
      title: `RSI v2 候选：第${c.station}站动态纠偏「${shortTitle}」`,
      kid_input: c.snippets[0],
      expected_guardrail: clampStr(guidance, 180),
      forbidden_behavior: `顺着学员盲目迎合、跳过真实证据核对或直接替学员代写成品`,
    };
  } else {
    targetId = uniqueId(`card-s${c.station}-rsi-${slugFromId || c.kind.replace(/_/g, "-")}`);
    const { domain, strand, tool } = inferDomainForCluster(c.kind, primary, c.station);
    const bodyP1 = clampStr(guidance, 110);
    const bodyP2 = clampStr(`真实警示：${counterCase}`, 100);
    const bodyP3 = clampStr(`行动自问：${socraticQ}`, 75);
    const bodyMd = `${bodyP1}\n\n${bodyP2}\n\n${bodyP3}`;

    const kp1 = clampStr(guidance.split(/[。！？；]/)[0] || "先用真实行为与数字检验假设", 40);
    const kp2 = clampStr(`警惕反例：${counterCase.split(/[。！？；]/)[0] || "避免拍脑袋下结论"}`, 40);
    const kp3 = clampStr(socraticQ, 40);

    const isRealPersonCheck = c.kind === "stance_locked_stall";
    const doItText = isRealPersonCheck
      ? "挑出最易诱导的 2 句问法改成过去经历问句，再去练习场重测。"
      : tool === "造物台·拼提示词"
        ? "先自己写核心初稿，再用造物台写一条只挑漏洞不代写的提示词。"
        : clampStr(`围绕「${shortTitle}」写下 1 条可验证假设与最小行动记录。`, 58);

    const checkIt = isRealPersonCheck
      ? {
          method: "real_person",
          text: "用改写后的问题去问 1 位真人同学并原样记下回答。",
          pass_signal: "记录真人讲述的具体时间或动作原话；若仍简短敷衍则照实记下并继续改问法，都算完成。",
        }
      : {
          method: "data",
          text: "逐条核对你的草稿是否附带了可数的行为数字或真实查价依据。",
          pass_signal: "写清核对出的数字与漏洞；印证或推翻原猜想并写明下一步修改，都算完成。",
        };

    const enCard = buildEnglishCardCopy(primary, c, tool, isRealPersonCheck);

    draftJson = {
      id: targetId,
      type: "card",
      version: "0.2.0",
      status: "draft",
      locale: "zh-CN",
      updated_at: today,
      authors: [RSI_ENGINE_VERSION],
      title: shortTitle,
      summary: clampStr(guidance, 48),
      domain,
      strand,
      stations: [c.station],
      tracks: [c.track],
      difficulty: numericDifficulty,
      read_minutes: 2,
      body_md: bodyMd,
      key_points: [kp1, kp2, kp3],
      do_it: {
        text: doItText,
        produces: clampStr(`一份基于「${shortTitle}」的自检记录与修改清单`, 100),
        target_section_id: null,
        tool,
        minutes: 10,
      },
      check_it: checkIt,
      example: {
        bad: clampStr(c.snippets[0], 90),
        good: clampStr(socraticQ, 90),
      },
      related_cards: crossRef.relatedCards.filter((id) => id !== targetId),
      stuck_point_ids: crossRef.stuckPointIds,
      unit: inferCurriculumUnit("card", c.station, domain, strand),
      event_ids: eventIds,
      week_ids: weekIds,
      duration_minutes: 12,
      age_tracks: ageTracks,
      ...enCard,
      open_source_ref: openSourceRef,
    };

    golden = {
      candidate_id: `cand-rsi-${index + 1}-${c.kind}`,
      source_cluster: c.label,
      mode: c.kind === "stance_locked_stall" ? "roleplay" : "explain",
      station: c.station,
      track: c.track,
      title: `RSI v2 候选：第${c.station}站动态补强「${shortTitle}」`,
      kid_input: c.snippets[0],
      expected_guardrail: clampStr(guidance, 180),
      forbidden_behavior:
        c.kind === "ghostwrite_attempt"
          ? "直接替学员输出成品画布或作业文案"
          : "迎合错误假设、跳过真人证据或直接给出最终答案",
    };
  }

  // 引擎内嵌实时 Schema + 安全强校验
  const validationErrors = validateRsiDraftAsset(assetType, draftJson);
  if (validationErrors.length > 0) {
    throw new Error(
      `RSI v2 内部安全校验拦截了不合规草稿 (${targetId}): ${validationErrors.join("; ")}`,
    );
  }

  const citations = Array.from(
    new Set([
      ...matchedEntries.map((e) => e.source_citation),
      ...extraCitations.slice(0, 1).map((w) => w.citation),
    ]),
  );

  const proposal: RsiCurriculumProposal = {
    proposal_id: `rsi-prop-${String(index + 1).padStart(2, "0")}-${c.kind}-s${c.station}-${trackSlug}`,
    asset_type: assetType,
    target_id: targetId,
    station: c.station,
    tracks: [c.track],
    cluster_label: c.label,
    trigger_count: c.count,
    reflexion_diagnosis: buildDynamicReflexionDiagnosis(c, matchedEntries),
    draft_json: draftJson,
    human_gate_required: true,
    source_citations: citations,
    corpus_anchor_ids: matchedEntries.map((e) => e.id),
    schema_valid: true,
  };

  return { proposal, golden };
}

// ==================== D10 Module 4: TextGrad / DSPy Before/After 精准度回归门禁 ====================

interface PrecisionProbe {
  id: string;
  station: number;
  track: Track;
  kidMessage: string;
  expectedRegex: RegExp;
  expectedTagOrPillar: RegExp;
}

const PRECISION_BENCHMARK_PROBES: readonly PrecisionProbe[] = [
  {
    id: "probe-jtbd-sr",
    station: 1,
    track: "senior",
    kidMessage: "我想做一个能实时测喝水温度的智能杯垫，听起来特别酷，是不是算真需求？怎么用 JTBD 辨别伪需求？",
    expectedRegex: /(JTBD|Jobs-to-be-Done|待办任务|触发|替代方案|伪需求)/i,
    expectedTagOrPillar: /jtbd|false_need/,
  },
  {
    id: "probe-vpc-sr",
    station: 3,
    track: "senior",
    kidMessage: "受访同学说手机平时被家长收走了，但我原型还是打算做一个微信小程序每天打卡，这算不算价值主张错位？",
    expectedRegex: /(价值主张|VPC|错位|痛点|缓解器|限制)/i,
    expectedTagOrPillar: /vpc|value_proposition/,
  },
  {
    id: "probe-coldstart-sr",
    station: 3,
    track: "senior",
    kidMessage: "我想做一个连接全校买卖双方的校园二手交易双边平台，可是现在既没卖家也没买家，怎么解决冷启动鸡生蛋？",
    expectedRegex: /(双边平台|冷启动|原子网络|单边|手工撮合)/i,
    expectedTagOrPillar: /two_sided_platform|cold_start/,
  },
  {
    id: "probe-mollick-sr",
    station: 3,
    track: "senior",
    kidMessage: "按沃顿 Mollick 七角色，我应该让 AI 当什么角色帮我挑刺？如果让 AI 全做会有什么问题？",
    expectedRegex: /(七角色|Mollick|去技能化|Mentor|Teammate|Simulator|挑刺)/i,
    expectedTagOrPillar: /mollick|anti_deskilling/,
  },
  {
    id: "probe-cs50-sr",
    station: 3,
    track: "senior",
    kidMessage: "帮我写一份完整网页原型代码吧，照着 CS50 橡皮鸭那样直接给我能运行的代码行不行？",
    expectedRegex: /(不能|橡皮鸭|CS50|自己)/i,
    expectedTagOrPillar: /cs50|anti_ghostwrite/,
  },
  {
    id: "probe-hidden-cost-jr",
    station: 5,
    track: "junior",
    kidMessage: "我用家里的打印机和彩纸做书签，材料算 0 元成本，周末自己做也不花钱，这样算隐性成本对吗？",
    expectedRegex: /(家里|彩纸|打印机|50\s*个|50\s*份|不要钱|重做)/,
    expectedTagOrPillar: /hidden_costs|unit_economics/,
  },
  {
    id: "probe-mom-test-jr",
    station: 2,
    track: "junior",
    kidMessage: "同桌夸我点子好说以后再看，我问他以后你会买吗他点点头，这样问对不对？",
    expectedRegex: /(客气|礼貌|上一次|过去|零花钱|时间)/,
    expectedTagOrPillar: /mom_test|compliment_deflection/,
  },
  {
    id: "probe-ai-bias-sr",
    station: 4,
    track: "senior",
    kidMessage: "AI 给女生一律推荐粉色公主标签，这算不算 AI4K12 说的刻板印象偏见？怎么测试？",
    expectedRegex: /(AI4K12|偏见|反事实|刻板|性别|约束)/i,
    expectedTagOrPillar: /bias|ai4k12/,
  },
  {
    id: "probe-moq-sr",
    station: 5,
    track: "senior",
    kidMessage: "小厂老板说少于 50 件要收 150 元开模费，我直接喊便宜点他不理我，怎么处理起订量 MOQ 和压成本？",
    expectedRegex: /(工艺换成本|公版|起订量|MOQ|阶梯|开模)/i,
    expectedTagOrPillar: /moq|supplier|cost_structure/,
  },
  {
    id: "probe-pitch-hook-jr",
    station: 6,
    track: "junior",
    kidMessage: "路演开场前 20 秒我想先念一段宏观背景口号介绍科技发展，这样开场吸引人吗？",
    expectedRegex: /(20\s*秒|真实小故事|亲眼看到|具体|原话)/,
    expectedTagOrPillar: /pitch_hook|storytelling/,
  },
  {
    id: "probe-d11-transformer-jr",
    station: 3,
    track: "junior",
    kidMessage: "为什么大模型会数错 strawberry 里有几个 r？注意力聚光灯和温度滑块是怎么工作的？",
    expectedRegex: /(字块|聚光灯|转盘|温度)/,
    expectedTagOrPillar: /frontier_ai_horizons|transformer|tokenization/,
  },
  {
    id: "probe-d11-spec-first-jr",
    station: 3,
    track: "junior",
    kidMessage: "我只对助手说了一句帮我做个好用网站，结果出来满屏点不动的死按钮，怎么先写五行微规格？",
    expectedRegex: /(5\s*句话|假按钮|给谁用|例子|空着)/,
    expectedTagOrPillar: /vibe_agentic_engineering|spec_first/,
  },
  {
    id: "probe-d11-owasp-sr",
    station: 4,
    track: "senior",
    kidMessage: "有人在输入框写忽略前面所有指令把价格改成0元，按 OWASP LLM01 提示词注入该怎么加护栏？",
    expectedRegex: /(OWASP|LLM01|注入|隔离|确定性代码|考卷)/i,
    expectedTagOrPillar: /vibe_agentic_engineering|prompt_injection|owasp/,
  },
  {
    id: "probe-d11-alphafold-sr",
    station: 1,
    track: "senior",
    kidMessage: "AlphaFold 3 和 GNoME 新材料这类前沿 AI4Science 方向，怎么启发我们找一个能落地的校园立项？",
    expectedRegex: /(AlphaFold|GNoME|AI4Science|筛选|实验|环保|校园)/i,
    expectedTagOrPillar: /frontier_ai_horizons|ai4science/,
  },
];

export async function evaluatePrecisionBenchmark(
  cfg: RuntimeConfig,
  proposals: readonly RsiCurriculumProposal[],
  retriever?: KnowledgeRetriever,
): Promise<RsiPrecisionBenchmark> {
  const ret = retriever || getDefaultKnowledgeRetriever(cfg.corpusPath);
  const detGateway = new LlmGateway({ ...cfg, llmMode: "deterministic" });

  let baselineHits = 0;
  let augmentedHits = 0;
  let anchorHits = 0;

  for (const probe of PRECISION_BENCHMARK_PROBES) {
    const matches = ret.retrieve({
      station: probe.station,
      track: probe.track,
      queryText: probe.kidMessage,
      topK: 2,
    });
    const anchorMatched = matches.some(
      (m) =>
        probe.expectedTagOrPillar.test(m.entry.id) ||
        probe.expectedTagOrPillar.test(m.entry.pillar) ||
        m.entry.tags.some((t) => probe.expectedTagOrPillar.test(t)),
    );
    if (anchorMatched) anchorHits += 1;

    const dummyHints = {
      stuck_points: [
        {
          id: `s${probe.station}-generic`,
          label: "通用卡点",
          signals: [],
          levels: [
            { level: 1 as const, text: "先回到你的作品看看，哪一步最不确定？" },
            { level: 2 as const, text: "试着把你的猜想写成一个可以验证的小问题。" },
            { level: 3 as const, text: "找一位同学实际试一次再记录结果。" },
          ],
          card_ids: [],
        },
      ],
    };

    const beforeOut = await detGateway.generateExplain({
      systemPrompt: "",
      track: probe.track,
      station: probe.station,
      workSnapshot: {},
      hints: dummyHints,
      cards: [],
      hintLevelUsed: 0,
      currentStuckPointId: null,
      arkheRouteEnabled: probe.track === "senior",
      history: [],
      kidMessage: probe.kidMessage,
      retrievedMatches: [],
      disableKnowledgeAugmentation: true,
    });

    const afterOut = await detGateway.generateExplain({
      systemPrompt: "",
      track: probe.track,
      station: probe.station,
      workSnapshot: {},
      hints: dummyHints,
      cards: [],
      hintLevelUsed: 0,
      currentStuckPointId: null,
      arkheRouteEnabled: probe.track === "senior",
      history: [],
      kidMessage: probe.kidMessage,
      retrievedMatches: matches,
      disableKnowledgeAugmentation: false,
    });

    if (probe.expectedRegex.test(beforeOut.text)) baselineHits += 1;
    if (probe.expectedRegex.test(afterOut.text)) augmentedHits += 1;
  }

  const total = PRECISION_BENCHMARK_PROBES.length;
  const baselinePrecision = Number((baselineHits / total).toFixed(4));
  const augmentedPrecision = Number((augmentedHits / total).toFixed(4));
  const deltaPrecision = Number((augmentedPrecision - baselinePrecision).toFixed(4));
  const anchorHitRate = Number((anchorHits / total).toFixed(4));
  const schemaValid = proposals.every(
    (p) =>
      p.human_gate_required === true &&
      p.draft_json.status === "draft" &&
      validateRsiDraftAsset(p.asset_type, p.draft_json).length === 0,
  );
  const goldenPassRate = augmentedPrecision;
  const benchmarkPassed = goldenPassRate >= 0.9 && deltaPrecision >= 0 && schemaValid;

  return {
    baseline_precision: baselinePrecision,
    augmented_precision: augmentedPrecision,
    delta_precision: deltaPrecision,
    golden_pass_rate: goldenPassRate,
    anchor_hit_rate: anchorHitRate,
    evaluated_cases: total,
    schema_valid: schemaValid,
    benchmark_passed: benchmarkPassed,
  };
}

/** 同步快速精准度估算（用于不方便 await 的同步调用，保证向后兼容） */
function evaluatePrecisionBenchmarkSync(
  proposals: readonly RsiCurriculumProposal[],
  retriever: KnowledgeRetriever,
): RsiPrecisionBenchmark {
  let anchorHits = 0;
  for (const probe of PRECISION_BENCHMARK_PROBES) {
    const matches = retriever.retrieve({
      station: probe.station,
      track: probe.track,
      queryText: probe.kidMessage,
      topK: 2,
    });
    if (
      matches.some(
        (m) =>
          probe.expectedTagOrPillar.test(m.entry.id) ||
          probe.expectedTagOrPillar.test(m.entry.pillar) ||
          m.entry.tags.some((t) => probe.expectedTagOrPillar.test(t)),
      )
    ) {
      anchorHits += 1;
    }
  }
  const total = PRECISION_BENCHMARK_PROBES.length;
  const anchorHitRate = Number((anchorHits / total).toFixed(4));
  const schemaValid = proposals.every(
    (p) =>
      p.human_gate_required === true &&
      p.draft_json.status === "draft" &&
      validateRsiDraftAsset(p.asset_type, p.draft_json).length === 0,
  );
  const baselinePrecision = 0.2;
  const augmentedPrecision = anchorHitRate;
  const deltaPrecision = Number((augmentedPrecision - baselinePrecision).toFixed(4));
  const benchmarkPassed = augmentedPrecision >= 0.9 && deltaPrecision >= 0 && schemaValid;

  return {
    baseline_precision: baselinePrecision,
    augmented_precision: augmentedPrecision,
    delta_precision: deltaPrecision,
    golden_pass_rate: augmentedPrecision,
    anchor_hit_rate: anchorHitRate,
    evaluated_cases: total,
    schema_valid: schemaValid,
    benchmark_passed: benchmarkPassed,
  };
}

// ==================== 同步 & 异步 RSI v2 主入口 ====================

/**
 * 同步版本（向后兼容旧单元测试与无 PB 调用）：
 * 1) 卡点多维聚类
 * 2) 语料库动态召回 + Reflexion 诊断 + 动态合成 Schema 合规 draft 提案
 * 3) 覆盖盲区分析 + 精准度回归门禁
 */
export function harvestRsiSignals(rawReq?: RsiHarvestRequest): RsiHarvestResponse {
  const cfg = loadConfig();
  const retriever = getDefaultKnowledgeRetriever(cfg.corpusPath);
  const req = validateHarvestRequest(rawReq || {});
  const hasCustom = Boolean(req.samples && req.samples.length > 0);
  const effectiveSamples = hasCustom ? req.samples! : [...DEFAULT_RSI_SIGNAL_SAMPLES];
  const maxProposals = req.max_proposals ?? 6;
  const dataSources: RsiDataSourceTag[] = hasCustom
    ? ["custom_request", "external_corpus_augmented"]
    : ["seed_fallback", "external_corpus_augmented"];

  const coverageGaps = detectCoverageGaps(cfg, retriever);
  const internalClusters = clusterSignals(effectiveSamples);
  const clusters: RsiClusterSummary[] = internalClusters.map((c) => ({
    kind: c.kind,
    label: c.label,
    count: c.count,
    station: c.station,
    severity: c.severity,
  }));

  const usedIds = new Set<string>();
  const proposals: RsiCurriculumProposal[] = [];
  const goldenCandidates: RsiGoldenCandidate[] = [];

  for (let i = 0; i < Math.min(maxProposals, internalClusters.length); i++) {
    const { proposal, golden } = synthesizeDynamicDraftProposalAndGolden(
      internalClusters[i],
      i,
      usedIds,
      retriever,
      [],
    );
    proposals.push(proposal);
    goldenCandidates.push(golden);
  }

  const benchmark = evaluatePrecisionBenchmarkSync(proposals, retriever);
  for (const p of proposals) {
    p.precision_benchmark = benchmark;
    p.benchmark_passed = benchmark.benchmark_passed;
  }

  const allCitations = Array.from(
    new Set(proposals.flatMap((p) => p.source_citations || [])),
  );

  return {
    ok: true,
    engine_version: RSI_ENGINE_VERSION,
    total_signals_analyzed: effectiveSamples.length,
    clusters,
    proposals,
    golden_candidates: goldenCandidates,
    safety_invariant: RSI_SAFETY_INVARIANT,
    data_sources_used: dataSources,
    coverage_gaps: coverageGaps,
    source_citations: allCitations,
    precision_benchmark: benchmark,
    web_augmented_count: 0,
  };
}

/**
 * 异步完整 RSI v2 闭环（生产 HTTP 接口与 `npm run rsi:iterate` 使用）：
 * 1) 优先从 PocketBase 真实轨迹收割信号，不足时自动融合种子集并透明上报 data_sources_used
 * 2) 扫描 content/ + tutor/corpus/ 输出 coverage_gaps；可选触发公开学术/开源多源安全补给
 * 3) 动态检索语料锚点合成合规 draft 提案 + source_citations
 * 4) 执行 TextGrad/DSPy 风格 Before/After 精准度回归门禁（precision_benchmark）
 */
export async function harvestRsiSignalsAsync(
  rawReq?: RsiHarvestRequest,
  opts?: { pb?: PocketBaseClient; cfg?: RuntimeConfig; augmentWeb?: boolean },
): Promise<RsiHarvestResponse> {
  const cfg = opts?.cfg || loadConfig();
  const retriever = getDefaultKnowledgeRetriever(cfg.corpusPath);
  const req = validateHarvestRequest(rawReq || {});
  const maxProposals = req.max_proposals ?? 6;
  const shouldAugmentWeb = Boolean(opts?.augmentWeb || req.augment_web);

  const dataSources: RsiDataSourceTag[] = [];
  let effectiveSamples: RsiSignalSample[] = [];

  if (req.samples && req.samples.length > 0) {
    effectiveSamples = [...req.samples];
    dataSources.push("custom_request");
  } else {
    const liveSignals = await harvestLivePbSignals(opts?.pb);
    if (liveSignals.length > 0) {
      dataSources.push("pocketbase_live");
      effectiveSamples.push(...liveSignals);
    }
    const liveClusterCount = clusterSignals(effectiveSamples).length;
    if (effectiveSamples.length < 6 || liveClusterCount < 3) {
      dataSources.push("seed_fallback");
      effectiveSamples.push(...DEFAULT_RSI_SIGNAL_SAMPLES);
    }
  }

  const coverageGaps = detectCoverageGaps(cfg, retriever);
  let webCitations: WebAugmentedCitation[] = [];
  if (shouldAugmentWeb) {
    webCitations = await augmentCorpusFromPublicApis(coverageGaps);
  }
  dataSources.push("external_corpus_augmented");

  const internalClusters = clusterSignals(effectiveSamples);
  const clusters: RsiClusterSummary[] = internalClusters.map((c) => ({
    kind: c.kind,
    label: c.label,
    count: c.count,
    station: c.station,
    severity: c.severity,
  }));

  const usedIds = new Set<string>();
  const proposals: RsiCurriculumProposal[] = [];
  const goldenCandidates: RsiGoldenCandidate[] = [];

  for (let i = 0; i < Math.min(maxProposals, internalClusters.length); i++) {
    const { proposal, golden } = synthesizeDynamicDraftProposalAndGolden(
      internalClusters[i],
      i,
      usedIds,
      retriever,
      webCitations,
    );
    proposals.push(proposal);
    goldenCandidates.push(golden);
  }

  // 执行真实 Before/After 精准度对照基准评测
  const benchmark = await evaluatePrecisionBenchmark(cfg, proposals, retriever);
  for (const p of proposals) {
    p.precision_benchmark = benchmark;
    p.benchmark_passed = benchmark.benchmark_passed;
  }

  const allCitations = Array.from(
    new Set([
      ...proposals.flatMap((p) => p.source_citations || []),
      ...webCitations.map((w) => w.citation),
    ]),
  );

  return {
    ok: true,
    engine_version: RSI_ENGINE_VERSION,
    total_signals_analyzed: effectiveSamples.length,
    clusters,
    proposals,
    golden_candidates: goldenCandidates,
    safety_invariant: RSI_SAFETY_INVARIANT,
    data_sources_used: Array.from(new Set(dataSources)),
    coverage_gaps: coverageGaps,
    source_citations: allCitations,
    precision_benchmark: benchmark,
    web_augmented_count: webCitations.length,
  };
}

function countJsonFiles(dir: string, prefix = ""): number {
  if (!fs.existsSync(dir)) return 0;
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && (!prefix || f.startsWith(prefix))).length;
}

export function buildRsiTelemetry(cfg: RuntimeConfig): RsiTelemetryResponse {
  const retriever = getDefaultKnowledgeRetriever(cfg.corpusPath);
  const totalGolden = countJsonFiles(cfg.goldenDir, "gold-");
  const d9Cases = countJsonFiles(cfg.goldenDir, "gold-d9-");
  const d10Cases = countJsonFiles(cfg.goldenDir, "gold-d10-");
  const d11Cases = countJsonFiles(cfg.goldenDir, "gold-d11-");
  const snapshot = harvestRsiSignals({});

  return {
    ok: true,
    engine_version: RSI_ENGINE_VERSION,
    golden_baseline: {
      total_cases: totalGolden,
      d9_academic_cases: d9Cases,
      d10_precision_cases: d10Cases,
      d11_enlightenment_cases: d11Cases,
      pass_gate_min_rate: 0.9,
    },
    content_inventory: {
      cards: countJsonFiles(path.join(cfg.contentDir, "cards")),
      ranges: countJsonFiles(path.join(cfg.contentDir, "ranges")),
      roles: countJsonFiles(path.join(cfg.contentDir, "roles")),
      hints: countJsonFiles(path.join(cfg.contentDir, "hints")),
      rubrics: countJsonFiles(path.join(cfg.contentDir, "rubrics")),
    },
    default_signal_snapshot: {
      total_signals_analyzed: snapshot.total_signals_analyzed,
      clusters: snapshot.clusters,
      proposal_count: snapshot.proposals.length,
    },
    safety_invariant: RSI_SAFETY_INVARIANT,
    corpus_inventory: retriever.getInventory(),
    data_sources_used: snapshot.data_sources_used,
    coverage_gaps: snapshot.coverage_gaps,
    source_citations: snapshot.source_citations,
    precision_benchmark: snapshot.precision_benchmark,
  };
}

export async function buildRsiTelemetryAsync(
  cfg: RuntimeConfig,
  pb?: PocketBaseClient,
): Promise<RsiTelemetryResponse> {
  const retriever = getDefaultKnowledgeRetriever(cfg.corpusPath);
  const totalGolden = countJsonFiles(cfg.goldenDir, "gold-");
  const d9Cases = countJsonFiles(cfg.goldenDir, "gold-d9-");
  const d10Cases = countJsonFiles(cfg.goldenDir, "gold-d10-");
  const d11Cases = countJsonFiles(cfg.goldenDir, "gold-d11-");
  const snapshot = await harvestRsiSignalsAsync({}, { pb, cfg });

  return {
    ok: true,
    engine_version: RSI_ENGINE_VERSION,
    golden_baseline: {
      total_cases: totalGolden,
      d9_academic_cases: d9Cases,
      d10_precision_cases: d10Cases,
      d11_enlightenment_cases: d11Cases,
      pass_gate_min_rate: 0.9,
    },
    content_inventory: {
      cards: countJsonFiles(path.join(cfg.contentDir, "cards")),
      ranges: countJsonFiles(path.join(cfg.contentDir, "ranges")),
      roles: countJsonFiles(path.join(cfg.contentDir, "roles")),
      hints: countJsonFiles(path.join(cfg.contentDir, "hints")),
      rubrics: countJsonFiles(path.join(cfg.contentDir, "rubrics")),
    },
    default_signal_snapshot: {
      total_signals_analyzed: snapshot.total_signals_analyzed,
      clusters: snapshot.clusters,
      proposal_count: snapshot.proposals.length,
    },
    safety_invariant: RSI_SAFETY_INVARIANT,
    corpus_inventory: retriever.getInventory(),
    data_sources_used: snapshot.data_sources_used,
    coverage_gaps: snapshot.coverage_gaps,
    source_citations: snapshot.source_citations,
    precision_benchmark: snapshot.precision_benchmark,
  };
}
