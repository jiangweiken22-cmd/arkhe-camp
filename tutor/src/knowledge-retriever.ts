import fs from "node:fs";
import path from "node:path";
import type { RetrievedKnowledgeAnchor, Track } from "../../contracts/tutor-api.js";

export interface CorpusEntry {
  id: string;
  pillar: string;
  title: string;
  stations: number[];
  tracks: Track[];
  tags: string[];
  keywords: string[];
  theory_anchor: string;
  junior_guidance: string;
  senior_guidance: string;
  counter_case: string;
  socratic_question: string;
  source_citation: string;
}

export interface CorpusDocument {
  version: string;
  updated_at: string;
  description: string;
  pillars: string[];
  entries: CorpusEntry[];
}

export interface RetrievedCorpusMatch {
  entry: CorpusEntry;
  score: number;
  anchor: RetrievedKnowledgeAnchor;
}

export type CoreFilter = "ai_core" | "biz_core" | "all";

/** D11 v0.3 双核并列支柱划分：AI 四支柱 × 商业与教研四支柱 */
export const AI_CORE_PILLARS: ReadonlySet<string> = new Set([
  "ai_literacy_training",
  "agent_rsi_evolution",
  "frontier_ai_horizons",
  "vibe_agentic_engineering",
]);

export const BIZ_CORE_PILLARS: ReadonlySet<string> = new Set([
  "open_tutor_systems",
  "university_ai_pedagogy",
  "biz_mgmt_theory",
  "youth_venture_cases",
]);

export interface RetrievalQuery {
  station: number;
  track: Track;
  queryText: string;
  workSnapshot?: Record<string, unknown>;
  stuckPointId?: string | null;
  hintLevel?: number;
  tagsHint?: string[];
  topK?: number;
  /** D11: 双核并列可选过滤（"ai_core" | "biz_core" | "all"） */
  core_filter?: CoreFilter;
}

/** 小学高段（junior）严格禁用的成人经管/AI 黑话清单 */
export const JUNIOR_JARGON_BLOCKLIST: readonly RegExp[] = [
  /\bJTBD\b/gi,
  /\bVPC\b/gi,
  /\bCOGS\b/gi,
  /\bLTV\b/gi,
  /\bCAC\b/gi,
  /\bROI\b/gi,
  /\bBKT\b/gi,
  /\bEffectuation\b/gi,
  /\bVanity\s*Metrics?\b/gi,
  /\bTest\s*Card\b/gi,
  /\bLearning\s*Card\b/gi,
  /\bMVP\b/gi,
  /\bKPI\b/gi,
  /\bBMC\b/gi,
  /\bOKR\b/gi,
  /\bSaaS\b/gi,
  /\bPMF\b/gi,
  /\bDSPy\b/gi,
  /\bMIPROv2\b/gi,
  /\bTextGrad\b/gi,
  /\bReflexion\b/gi,
  /\bVoyager\b/gi,
  /\bMom\s*Test\b/gi,
  /单位经济/g,
  /边际成本/g,
  /护城河/g,
  /商业闭环/g,
  /增长黑客/g,
  /效应推理/g,
  /虚荣指标/g,
  /可行动指标/g,
  /价值主张画布/g,
  /认知卸载/g,
  /去技能化/g,
  /双边平台冷启动/g,
];

const JUNIOR_JARGON_REPLACEMENTS: ReadonlyArray<[RegExp, string]> = [
  [/\bJTBD\b/gi, "大家急着想做成的真事"],
  [/\bVPC\b/gi, "办法和烦恼对得上号"],
  [/\bCOGS\b/gi, "做一份花掉的材料钱"],
  [/\bEffectuation\b|效应推理/gi, "先用手头东西低风险试一试"],
  [/\bVanity\s*Metrics?\b|虚荣指标/gi, "只看着热闹不算数的点赞夸奖"],
  [/可行动指标/gi, "真能算数的行动记录"],
  [/\bTest\s*Card\b/gi, "测试前小约定"],
  [/\bLearning\s*Card\b/gi, "试完小复盘"],
  [/\bMVP\b/gi, "最小小样"],
  [/\bBMC\b/gi, "小画布"],
  [/\bMom\s*Test\b/gi, "问过去真经历的小办法"],
  [/\bCS50\s*Duck\b|\bCS50\b/gi, "陪你聊思路的小鸭子"],
  [/单位经济|单件经济/g, "算清做一份的成本和售价"],
  [/双边平台冷启动/g, "同时找买家和卖家容易冷场"],
  [/双边平台/g, "买卖两头都要找人的大市场"],
  [/冷启动/g, "刚开始冷场"],
  [/认知卸载|去技能化/g, "让别人替自己动脑"],
  [/价值主张画布/g, "办法和烦恼对照表"],
  [/\bTest-Time\s*Compute\b/gi, "答题时多花一点时间打草稿"],
  [/\bGRPO\b/gi, "反复试错自己总结规律"],
  [/\bWorld\s*Models?\b/gi, "在脑海里预演生活规律"],
  [/\bVLA\b|\bWAM\b/gi, "看画面直接指挥动作"],
  [/\bSLM\b/gi, "能装进手机的轻量小模型"],
  [/\bSAE\b/gi, "概念小开关透视"],
  [/\bTransformer\b/gi, "带注意力聚光灯的语言模型"],
  [/\bSelf-Attention\b/gi, "注意力聚光灯"],
  [/\bTokenizer\b|\bBPE\b/gi, "切字块工具"],
  [/\bSoftmax\b/gi, "概率转盘"],
  [/\bTemperature\b/gi, "创意温度滑块"],
  [/\bDiffusion\b/gi, "一步步擦掉雪花噪点"],
  [/\bEmbedding\b/gi, "意思星空坐标"],
  [/\bModel\s*Collapse\b/gi, "只吃自己编的料变傻"],
  [/\bDeepfake\b/gi, "电脑合成的假图假声音"],
  [/\bC2PA\b/gi, "内容真伪身份证"],
  [/\bSpatial\s*Intelligence\b/gi, "空间立体小脑"],
  [/\bVibe\s*Coding\b/gi, "用大白话指挥搭小网页"],
  [/\bSpec-First\b/gi, "先写清五行小约定再开工"],
  [/\bAnti-Slop\b/gi, "去掉廉价模板味"],
  [/\bLost[- ]in[- ]the[- ]Middle\b/gi, "长文中间容易漏看"],
  [/\bRAG\b/gi, "带笔记开卷查资料"],
  [/\bChunking\b/gi, "把资料分成合适小卡片"],
  [/\bJSON\s*Schema\b/gi, "固定表头小规矩"],
  [/\bReAct\b/gi, "先想再查再答的行动环"],
  [/\bMCP\b/gi, "万能工具小插头"],
  [/\bOWASP\s*LLM01\b|\bOWASP\b|\bPrompt\s*Injection\b/gi, "偷偷夹带指令骗助手"],
  [/\bContext\s*Pollution\b|\bContext\s*Rot\b/gi, "对话聊太长变糊涂"],
  [/\bGit\s*Checkpoint\b|\bCommit\b/gi, "游戏存档点"],
  [/\bAGENTS\.md\b|\bCLAUDE\.md\b/gi, "项目进门队规纸条"],
];

export function containsJuniorJargon(text: string): string[] {
  const hits: string[] = [];
  for (const re of JUNIOR_JARGON_BLOCKLIST) {
    re.lastIndex = 0;
    const m = re.exec(text);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function sanitizeForJunior(text: string): string {
  let out = String(text || "").trim();
  for (const [re, rep] of JUNIOR_JARGON_REPLACEMENTS) {
    out = out.replace(re, rep);
  }
  return out;
}

const STOPWORDS = new Set([
  "的", "了", "和", "是", "在", "我", "有", "就", "不", "人", "都", "一", "一个", "上", "也",
  "很", "到", "说", "要", "去", "你", "会", "着", "没有", "看", "好", "自己", "这", "那",
  "吗", "呢", "吧", "呀", "啊", "怎么", "什么", "可以", "还是", "觉得", "一下", "帮我",
  "the", "a", "an", "and", "or", "to", "of", "in", "for", "on", "with", "is", "are",
]);

/** 零重依赖中文 N-gram（1/2/3-gram）+ 英文词项混合分词器 */
export function tokenizeHybrid(raw: string): string[] {
  const text = String(raw || "").toLowerCase();
  const tokens: string[] = [];

  // 英文/数字词项
  const asciiMatches = text.match(/[a-z0-9][a-z0-9_-]{1,}/g) || [];
  for (const w of asciiMatches) {
    if (!STOPWORDS.has(w)) tokens.push(w);
  }

  // 中文连续段切分为 2-gram 和 3-gram（短词保底 1-gram）
  const cjkRuns = text.match(/[\u4e00-\u9fff]+/g) || [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      if (!STOPWORDS.has(run)) tokens.push(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i++) {
      const bi = run.slice(i, i + 2);
      if (!STOPWORDS.has(bi)) tokens.push(bi);
      if (i < run.length - 2) {
        const tri = run.slice(i, i + 3);
        tokens.push(tri);
      }
    }
  }
  return tokens;
}

interface IndexedEntry {
  entry: CorpusEntry;
  tf: Map<string, number>;
  docLen: number;
  lowerKeywords: string[];
  lowerTags: string[];
  lowerTitle: string;
}

const STUCK_TAG_HINTS: Record<string, string[]> = {
  "s1-too-broad": ["narrow_scope", "field_observation", "jtbd", "overbuilding"],
  "s1-solution-first": ["jtbd", "false_need", "vpc"],
  "s2-bad-questions": ["mom_test", "past_behavior", "anti_ghostwrite"],
  "s2-pitching": ["mom_test", "stance_locked_stall", "compliment_deflection"],
  "s2-no-quotes": ["self_explanation", "evidence_grounding", "mom_test"],
  "s2-no-insight": ["self_explanation", "vpc", "anti_ghostwrite"],
  "s2-who-to-ask": ["selection_bias", "non_friends", "gatekeeper"],
  "s3-overbuild": ["concierge_mvp", "overbuilding", "prototype_safety"],
  "s4-no-pass-bar": ["test_card", "pass_bar", "falsification"],
  "s4-bias-sample": ["selection_bias", "non_friends", "usability_testing"],
  "s5-hidden-cost": ["hidden_costs", "unit_economics", "bad_math", "moq"],
  "s5-bmc-blank": ["bmc", "lean_canvas", "anti_ghostwrite", "effectuation"],
  "s6-pitch-vague": ["pitch_hook", "storytelling", "peer_critique"],
  "s3-build-prototype": ["vibe_coding", "spec_first", "anti_black_box", "ui_states"],
  "s3-build-explain_code": ["anti_black_box", "explain_code", "html_css_js", "secret_hygiene"],
  "s3-build-prompt": ["vibe_coding", "lost_in_the_middle", "prompt_injection", "json_schema"],
  "s3-build-tool_card": ["mcp", "react_loop", "agentic_engineering"],
};

const FRONTIER_INTENT_RE =
  /(慢思考|打草稿|推理模型|DeepSeek-R1|GRPO|Test-Time|世界模型|World\s*Model|具身|机器人|VLA|AlphaFold|蛋白质|GNoME|新材料|电池材料|GraphCast|盘古|气象模型|台风|Transformer|自注意力|聚光灯|切词|Token|strawberry|温度滑块|Temperature|概率摇奖|扩散模型|Diffusion|去噪|词向量|Embedding|语义星空|蒸馏|端侧|SLM|机械可解释|核磁共振|稀疏自编码|微缩社会|多模态|Omni|视障|听障|无障碍|脑机接口|渐冻症|神经解码|生物声学|鸟鸣|鲸歌|甲骨文|敦煌|壁画|精准农业|看叶子|医疗副驾|慢病|开处方|模型坍缩|Model\s*Collapse|合成数据|生成对抗|Deepfake|深伪|C2PA|算力账本|Token成本|空间智能|3D重建|绿色AI|绿色智能|苏格拉底教育|LearnLM|品味|同理心|现实信任|前沿方向|前沿研究|立项灵感)/i;

const VIBE_INTENT_RE =
  /(Vibe\s*Coding|氛围编程|Karpathy|Software\s*2\.0|Spec-First|微规格|五行规格|反黑盒|代码透视|Vibe-to-Verify|改变量|预测挑战|单步迭代|检查点|Git|三态|空白态|加载态|报错态|Anti-Slop|模板味|暖纸留白|HTML|CSS|JS|骨架.*衣服|控制台红字|复现三步|报错|上下文污染|连改三次|重开新对话|Lost.in.the.Middle|长文中间|中间盲区|RAG|分块|Chunking|碎纸机|JSON\s*Schema|结构化输出|ReAct|思考.*行动.*观察|MCP|USB-C|万能插头|三权分立|OWASP|LLM01|提示词注入|Prompt\s*Injection|零密钥|前端密钥|sk-|硬编码密钥|暴力测试|边界测试|连点防抖|扣三次钱|AGENTS\.md|项目长期记忆|单文件沙盒|多文件工程|死按钮)/i;

export class KnowledgeRetriever {
  private readonly indexed: IndexedEntry[] = [];
  private readonly df = new Map<string, number>();
  private avgDocLen = 1;
  public readonly corpusVersion: string;
  public readonly corpusPath: string;

  constructor(corpusPathOrEntries?: string | CorpusEntry[]) {
    let entries: CorpusEntry[] = [];
    this.corpusVersion = "1.0.0";
    this.corpusPath = "";

    if (Array.isArray(corpusPathOrEntries)) {
      entries = corpusPathOrEntries;
    } else {
      const resolved = corpusPathOrEntries || resolveDefaultCorpusPath();
      this.corpusPath = resolved;
      if (fs.existsSync(resolved)) {
        const doc = JSON.parse(fs.readFileSync(resolved, "utf-8")) as CorpusDocument;
        this.corpusVersion = doc.version || "1.0.0";
        entries = Array.isArray(doc.entries) ? doc.entries : [];
      }
    }

    this.buildIndex(entries);
  }

  private buildIndex(entries: CorpusEntry[]): void {
    let totalLen = 0;
    for (const entry of entries) {
      const weightedFields: Array<[string, number]> = [
        [entry.title, 3],
        [entry.keywords.join(" "), 3],
        [entry.tags.join(" "), 2],
        [entry.theory_anchor, 2],
        [entry.senior_guidance, 1],
        [entry.junior_guidance, 1],
        [entry.counter_case, 1],
      ];

      const tf = new Map<string, number>();
      let docLen = 0;
      for (const [text, weight] of weightedFields) {
        const toks = tokenizeHybrid(text);
        for (const t of toks) {
          tf.set(t, (tf.get(t) ?? 0) + weight);
          docLen += weight;
        }
      }
      totalLen += docLen;
      for (const term of tf.keys()) {
        this.df.set(term, (this.df.get(term) ?? 0) + 1);
      }

      this.indexed.push({
        entry,
        tf,
        docLen,
        lowerKeywords: entry.keywords.map((k) => k.toLowerCase()),
        lowerTags: entry.tags.map((t) => t.toLowerCase()),
        lowerTitle: entry.title.toLowerCase(),
      });
    }
    this.avgDocLen = entries.length > 0 ? Math.max(1, totalLen / entries.length) : 1;
  }

  getAllEntries(): readonly CorpusEntry[] {
    return this.indexed.map((item) => item.entry);
  }

  getInventory(): {
    total_entries: number;
    by_pillar: Record<string, number>;
    by_station: Record<string, number>;
    core_breakdown: { ai_core: number; biz_core: number };
  } {
    const byPillar: Record<string, number> = {};
    const byStation: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0 };
    let aiCore = 0;
    let bizCore = 0;
    for (const { entry } of this.indexed) {
      byPillar[entry.pillar] = (byPillar[entry.pillar] ?? 0) + 1;
      if (AI_CORE_PILLARS.has(entry.pillar)) aiCore += 1;
      else if (BIZ_CORE_PILLARS.has(entry.pillar)) bizCore += 1;
      for (const s of entry.stations) {
        byStation[String(s)] = (byStation[String(s)] ?? 0) + 1;
      }
    }
    return {
      total_entries: this.indexed.length,
      by_pillar: byPillar,
      by_station: byStation,
      core_breakdown: { ai_core: aiCore, biz_core: bizCore },
    };
  }

  retrieve(q: RetrievalQuery): RetrievedCorpusMatch[] {
    if (this.indexed.length === 0) return [];
    const topK = Math.max(1, Math.min(6, q.topK ?? 2));
    const snapshotSummary = q.workSnapshot ? extractSnapshotSnippet(q.workSnapshot) : "";
    const fullQuery = `${q.queryText || ""} ${snapshotSummary}`.trim();
    const lowerQuery = fullQuery.toLowerCase();
    const queryTokens = tokenizeHybrid(fullQuery);
    const uniqueQueryTokens = Array.from(new Set(queryTokens));

    const hintTags = new Set<string>(
      [
        ...(q.tagsHint || []),
        ...(q.stuckPointId && STUCK_TAG_HINTS[q.stuckPointId] ? STUCK_TAG_HINTS[q.stuckPointId] : []),
      ].map((t) => t.toLowerCase()),
    );
    if (typeof q.hintLevel === "number" && q.hintLevel >= 3) {
      hintTags.add("stuck_hint_l3");
      hintTags.add("hint_l3");
    }

    const N = this.indexed.length;
    const k1 = 1.5;
    const b = 0.75;

    const coreFilter: CoreFilter = q.core_filter || "all";
    const candidates =
      coreFilter === "ai_core"
        ? this.indexed.filter((it) => AI_CORE_PILLARS.has(it.entry.pillar))
        : coreFilter === "biz_core"
          ? this.indexed.filter((it) => BIZ_CORE_PILLARS.has(it.entry.pillar))
          : this.indexed;
    const pool = candidates.length > 0 ? candidates : this.indexed;

    const hasFrontierIntent = FRONTIER_INTENT_RE.test(fullQuery);
    const hasVibeIntent = VIBE_INTENT_RE.test(fullQuery);

    const scored: Array<{ item: IndexedEntry; score: number }> = [];

    for (const item of pool) {
      let score = 0;

      // 1. BM25 lexical similarity over hybrid N-grams & English terms
      for (const term of uniqueQueryTokens) {
        const tfVal = item.tf.get(term) ?? 0;
        if (tfVal === 0) continue;
        const dfVal = this.df.get(term) ?? 0;
        const idf = Math.log(1 + (N - dfVal + 0.5) / (dfVal + 0.5));
        const num = tfVal * (k1 + 1);
        const den = tfVal + k1 * (1 - b + (b * item.docLen) / this.avgDocLen);
        score += idf * (num / den);
      }

      // 2. Exact keyword & title phrase boost (high precision for Chinese/English domain phrases)
      let kwHits = 0;
      for (const kw of item.lowerKeywords) {
        if (kw.length >= 2 && lowerQuery.includes(kw)) {
          kwHits += 1;
          score += kw.length >= 4 ? 5.6 : 3.8;
        }
      }
      if (kwHits >= 2) {
        score += 2.6;
      }

      // 3. Tag hints boost (stuck_point / signal kind / hint level)
      for (const tag of item.lowerTags) {
        if (hintTags.has(tag)) {
          score += 3.0;
        }
      }

      // 4. D11 Dual-Core pillar intent boost (frontier_ai_horizons & vibe_agentic_engineering)
      if (hasFrontierIntent && item.entry.pillar === "frontier_ai_horizons" && kwHits >= 1) {
        score += 3.2;
      }
      if (hasVibeIntent && item.entry.pillar === "vibe_agentic_engineering" && kwHits >= 1) {
        score += 3.2;
      }

      // 5. Station & track alignment boost
      if (item.entry.stations.includes(q.station)) {
        score += 2.6;
      }
      if (item.entry.tracks.includes(q.track)) {
        score += 1.2;
      } else if (q.track === "junior") {
        // Senior-only deep framework gets penalized slightly for junior unless strong keyword match
        score -= 1.0;
      }

      scored.push({ item, score });
    }

    scored.sort((a, bItem) => {
      if (Math.abs(bItem.score - a.score) > 1e-6) return bItem.score - a.score;
      return a.item.entry.id.localeCompare(bItem.item.entry.id);
    });

    // Diversify slightly so Top-2 doesn't pick two duplicate concepts if another strong pillar matches
    const selected: Array<{ item: IndexedEntry; score: number }> = [];
    for (const cand of scored) {
      if (selected.length >= topK) break;
      selected.push(cand);
    }

    return selected.map(({ item, score }) => {
      const e = item.entry;
      const plainSummary =
        q.track === "junior" ? sanitizeForJunior(e.junior_guidance) : e.senior_guidance;
      const cleanTitle = q.track === "junior" ? sanitizeForJunior(e.title) : e.title;
      const cleanQuestion =
        q.track === "junior" ? sanitizeForJunior(e.socratic_question) : e.socratic_question;
      return {
        entry: e,
        score: Number(Math.max(0, score).toFixed(2)),
        anchor: {
          id: e.id,
          pillar: e.pillar,
          title: cleanTitle,
          plain_summary: plainSummary,
          socratic_question: cleanQuestion,
          source_citation: e.source_citation,
          score: Number(Math.max(0, score).toFixed(2)),
        },
      };
    });
  }
}

export function formatAnchorsForSystemPrompt(
  matches: readonly RetrievedCorpusMatch[],
  track: Track,
): string {
  if (!matches.length) return "";
  const lines = [
    "## D10 动态召回的权威教研与经管案例锚点（仅供精准引导，严禁代写成品）",
    track === "junior"
      ? "【启蒙档语言硬规矩】你正在面对小学高段孩子，必须全程使用大白话和校园例子，严禁出现任何英文缩写或成人经管黑话（禁止 JTBD/VPC/COGS/Effectuation/MVP/KPI/虚荣指标/效应推理/单位经济 等词）。"
      : "【进阶档引导要求】可自然引用以下权威理论框架与校园反面案例，用苏格拉底式追问帮学生看穿盲区，绝不替学生代写成品。",
  ];
  for (const [idx, m] of matches.entries()) {
    const guidance =
      track === "junior"
        ? sanitizeForJunior(m.entry.junior_guidance)
        : m.entry.senior_guidance;
    const question =
      track === "junior"
        ? sanitizeForJunior(m.entry.socratic_question)
        : m.entry.socratic_question;
    lines.push(
      `[锚点 ${idx + 1}: ${m.entry.id}] ${track === "junior" ? sanitizeForJunior(m.entry.title) : m.entry.title}`,
      `- 核心引导：${guidance}`,
      `- 反面警示案例：${track === "junior" ? sanitizeForJunior(m.entry.counter_case) : m.entry.counter_case}`,
      `- 建议苏格拉底追问：${question}`,
      `- 权威出处：${m.entry.source_citation}`,
    );
  }
  return lines.join("\n");
}

function extractSnapshotSnippet(snapshot: Record<string, unknown>): string {
  try {
    const raw = JSON.stringify(snapshot);
    return raw.length > 420 ? raw.slice(0, 420) : raw;
  } catch {
    return "";
  }
}

let cachedDefaultRetriever: KnowledgeRetriever | null = null;

export function resolveDefaultCorpusPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "corpus", "pedagogy-biz-corpus.json"),
    path.resolve(process.cwd(), "tutor", "corpus", "pedagogy-biz-corpus.json"),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), "../corpus/pedagogy-biz-corpus.json"),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../corpus/pedagogy-biz-corpus.json"),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../../tutor/corpus/pedagogy-biz-corpus.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

export function getDefaultKnowledgeRetriever(customPath?: string): KnowledgeRetriever {
  if (customPath) {
    return new KnowledgeRetriever(customPath);
  }
  if (!cachedDefaultRetriever) {
    cachedDefaultRetriever = new KnowledgeRetriever(resolveDefaultCorpusPath());
  }
  return cachedDefaultRetriever;
}
