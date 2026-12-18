import {
  BAD_QUESTION_TYPES,
  QUESTION_TYPES,
  STANCE_LEVELS,
  type AudienceMode,
  type BuildExplainCodeResponse,
  type ExplainModelMeta,
  type ImageAttachmentInput,
  type PreviewDimensionScore,
  type PreviewModelOutput,
  type QuestionType,
  type RoleplayDebriefStats,
  type RoleplayDifficulty,
  type RoleplayEndType,
  type RoleplayModelMeta,
  type SketchComponentNode,
  type StanceLevel,
  type SupportedLocale,
  type Track,
  type TranscribeResponse,
} from "../../contracts/tutor-api.js";
import { hasLiveLlm, hasLiveVision, type RuntimeConfig } from "./config.js";
import {
  sanitizeForJunior,
  type RetrievedCorpusMatch,
} from "./knowledge-retriever.js";
import type { InvestorStyle } from "./stations.js";

export interface CardSummaryItem {
  id: string;
  title: string;
  summary: string;
  do_it?: { text: string; produces?: string; tool?: string | null; minutes?: number };
  check_it?: { method: string; text: string; pass_signal?: string };
  stuck_point_ids?: string[];
  key_points?: string[];
}

export interface HintStuckPoint {
  id: string;
  label: string;
  signals: string[];
  levels: Array<{ level: 1 | 2 | 3; text: string }>;
  card_ids: string[];
}

export interface HiddenFactSpec {
  id: string;
  category: string;
  content: string;
  reveal_rule_id: string;
  polite_cover: string;
}

export interface RevealRuleSpec {
  id: string;
  unlocked_by: QuestionType[];
  requires_topic: boolean;
  min_depth: number;
  behavior?: string;
}

export interface GeneratedPersona {
  persona_label: string;
  fixed_context: string;
  facts: HiddenFactSpec[];
}

export interface ExplainLlmInput {
  systemPrompt: string;
  track: Track;
  station: number;
  workSnapshot: Record<string, unknown>;
  hints: { stuck_points: HintStuckPoint[] };
  cards: CardSummaryItem[];
  hintLevelUsed: number;
  currentStuckPointId: string | null;
  arkheRouteEnabled: boolean;
  history: Array<{ speaker: string; text: string }>;
  kidMessage: string;
  images?: ImageAttachmentInput[];
  proactive?: boolean;
  /** D10: 运行时知识检索引擎召回的 Top-K 锚点 */
  retrievedMatches?: RetrievedCorpusMatch[];
  /** D10: 基准对照模式（关闭语料注入，供 RSI v2 Before/After 精准度回归对比） */
  disableKnowledgeAugmentation?: boolean;
  locale?: SupportedLocale;
  audienceMode?: AudienceMode;
}

export interface RoleplayLlmInput {
  systemPrompt: string;
  track: Track;
  difficulty: RoleplayDifficulty;
  verbosity: "chatty" | "normal" | "terse";
  personaLabel: string;
  fixedContext: string;
  hiddenFacts: HiddenFactSpec[];
  revealRules: RevealRuleSpec[];
  revealedFactIds: string[];
  partialFactIds: string[];
  patienceNow: number;
  patienceStart: number;
  patienceCosts: Partial<Record<QuestionType, number>>;
  patienceRecover: Partial<Record<QuestionType, number>>;
  turnsLeft: number;
  history: Array<{ speaker: string; text: string }>;
  kidMessage: string;
  roleId?: string;
  station?: number;
  attachments?: ImageAttachmentInput[];
  investorStyle?: InvestorStyle;
  qaAskedCount?: number;
  remainingSeconds?: number;
  locale?: SupportedLocale;
  audienceMode?: AudienceMode;
}

export interface DebriefLlmInput {
  systemPrompt: string;
  track: Track;
  stats: RoleplayDebriefStats;
  unrevealedCount: number;
  transcript: Array<{ speaker: string; text: string; meta?: Record<string, unknown> }>;
  recommendedCardIds: string[];
  cards: CardSummaryItem[];
  retrievedMatches?: RetrievedCorpusMatch[];
  locale?: SupportedLocale;
  audienceMode?: AudienceMode;
}

export interface ReviewLlmInput {
  systemPrompt: string;
  track: Track;
  rubric: {
    id: string;
    dimensions: Array<{
      id: string;
      name: string;
      weight: number;
      evidence_weight: number;
      template_section_ids: string[];
      missing_hint: { junior: string; senior: string };
    }>;
  };
  workSnapshot: Record<string, unknown>;
  evidenceList: Array<{ type: string; section: string; item?: number; text?: string; speaker?: string }>;
  kidInput?: string;
  retrievedMatches?: RetrievedCorpusMatch[];
  locale?: SupportedLocale;
  audienceMode?: AudienceMode;
}

export interface PersonaGenLlmInput {
  systemPrompt: string;
  track: Track;
  station1Problem: string;
  factsCount: number;
  requiredCategories: string[];
  roleId?: string;
  attachments?: ImageAttachmentInput[];
}

export interface TwinModelMeta {
  cites: string[];
  refused: boolean;
  stance_claim?: StanceLevel;
  key_claim?: string | null;
}

export interface TwinTurnLlmInput {
  systemPrompt: string;
  history: Array<{ speaker: string; text: string }>;
  kidMessage: string;
}

export class LlmGatewayError extends Error {
  constructor(
    message: string,
    public readonly opts: { status?: number; isTimeout?: boolean; code?: string } = {},
  ) {
    super(message);
    this.name = "LlmGatewayError";
  }
}

export function buildOpenAiEndpoint(baseUrl: string, suffix: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const cleanSuffix = suffix.startsWith("/") ? suffix : `/${suffix}`;
  if (/\/v1$/i.test(cleanBase)) {
    return `${cleanBase}${cleanSuffix}`;
  }
  return `${cleanBase}/v1${cleanSuffix}`;
}

export function stripThinkBlocks(raw: string): string {
  return String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^[\r\n]+/, "")
    .trimEnd();
}

/**
 * 解析 OpenAI 兼容 SSE 流响应：容忍 data:[DONE] 粘包、CRLF 换行、多帧拼接与心跳注释。
 */
export function parseOpenAiSseContent(rawSse: string): string {
  const normalized = String(rawSse || "").replace(/\r\n/g, "\n");
  // 处理极端粘包：同一行出现多个 data: 帧或 data: {...}data: [DONE]
  const expanded = normalized.replace(/(?!^)(data:\s*(?:\{|\[DONE\]))/g, "\n$1");
  const pieces: string[] = [];
  for (const rawLine of expanded.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith(":") || line.startsWith("event:")) continue;
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const obj = JSON.parse(payload) as {
        choices?: Array<{
          delta?: { content?: string | Array<{ type?: string; text?: string }> };
          message?: { content?: string | Array<{ type?: string; text?: string }> };
        }>;
      };
      const deltaContent = obj.choices?.[0]?.delta?.content;
      const msgContent = obj.choices?.[0]?.message?.content;
      const extracted = extractMessageContentText(deltaContent ?? msgContent);
      if (extracted) pieces.push(extracted);
    } catch {
      // 忽略单帧残缺分片，继续汇总其余有效内容
    }
  }
  return pieces.join("");
}

function extractMessageContentText(
  content: string | Array<{ type?: string; text?: string }> | undefined | null,
): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part.text === "string" ? part.text : ""))
      .filter(Boolean)
      .join("");
  }
  return "";
}

function sanitizeGatewayError(err: unknown, apiKey: string): string {
  let msg = err instanceof Error ? err.message : String(err);
  if (apiKey && apiKey.length >= 6) {
    msg = msg.split(apiKey).join("[REDACTED]");
  }
  msg = msg.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]");
  return msg.slice(0, 400);
}

export class LlmGateway {
  constructor(private readonly cfg: RuntimeConfig) {}

  isLiveConfigured(): boolean {
    return hasLiveLlm(this.cfg);
  }

  isVisionConfigured(): boolean {
    return hasLiveVision(this.cfg);
  }

  getMode(): RuntimeConfig["llmMode"] {
    return this.cfg.llmMode;
  }

  async checkHealth(): Promise<"up" | "down"> {
    if (!this.isLiveConfigured()) {
      return "up";
    }
    try {
      const resp = await fetch(buildOpenAiEndpoint(this.cfg.llmBaseUrl, "/models"), {
        headers: { Authorization: `Bearer ${this.cfg.llmApiKey}` },
        signal: AbortSignal.timeout(4000),
      });
      return resp.ok ? "up" : "down";
    } catch {
      return "down";
    }
  }

  async callChatCompletion(
    systemPrompt: string,
    messages: Array<{ role: "user" | "assistant"; content: string | Array<Record<string, unknown>> }>,
    opts?: {
      vision?: boolean;
      modelOverride?: string;
      jsonMode?: boolean;
      temperature?: number;
      maxTokens?: number;
      timeoutMs?: number;
    },
  ): Promise<string> {
    const model = opts?.modelOverride || (opts?.vision ? this.cfg.visionModel : this.cfg.textModel);
    const endpoint = buildOpenAiEndpoint(this.cfg.llmBaseUrl, "/chat/completions");
    const timeoutMs = opts?.timeoutMs ?? this.cfg.llmTimeoutMs ?? 35000;

    const invokeOnce = async (useJsonMode: boolean, closeConn = false): Promise<Response> => {
      const body: Record<string, unknown> = {
        model,
        temperature: opts?.temperature ?? 0.2,
        max_tokens: opts?.maxTokens ?? 2560,
        stream: false,
        messages: [{ role: "system", content: systemPrompt }, ...messages],
      };
      if (useJsonMode) {
        body.response_format = { type: "json_object" };
      }
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.cfg.llmApiKey}`,
      };
      if (closeConn) {
        headers.Connection = "close";
      }
      try {
        return await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        throw new LlmGatewayError(
          isTimeout
            ? `LLM gateway timeout after ${timeoutMs}ms`
            : `LLM gateway network error: ${sanitizeGatewayError(err, this.cfg.llmApiKey)}`,
          { isTimeout, code: "MODEL_UNAVAILABLE" },
        );
      }
    };

    const invokeWithRetry = async (useJsonMode: boolean): Promise<Response> => {
      let lastErr: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await invokeOnce(useJsonMode, attempt > 0);
          if (attempt === 0 && (r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504)) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            continue;
          }
          return r;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 500));
            continue;
          }
          throw err;
        }
      }
      throw lastErr;
    };

    let resp = await invokeWithRetry(Boolean(opts?.jsonMode));
    if (!resp.ok && opts?.jsonMode && (resp.status === 400 || resp.status === 422)) {
      // 部分兼容网关/模型不支持 response_format: json_object，降级纯提示词 JSON 抽取重试一次
      resp = await invokeWithRetry(false);
    }
    if (!resp.ok) {
      const txt = sanitizeGatewayError(await resp.text(), this.cfg.llmApiKey);
      throw new LlmGatewayError(`LLM gateway error (${resp.status}): ${txt}`, {
        status: resp.status,
        code: "MODEL_UNAVAILABLE",
      });
    }

    const contentType = (resp.headers.get("content-type") || "").toLowerCase();
    const rawBody = await resp.text();
    let content = "";

    if (contentType.includes("text/event-stream") || /^\s*data:/m.test(rawBody)) {
      content = parseOpenAiSseContent(rawBody);
    } else {
      try {
        const data = JSON.parse(rawBody) as {
          choices?: Array<{
            message?: { content?: string | Array<{ type?: string; text?: string }> };
            text?: string;
          }>;
        };
        const choice = data.choices?.[0];
        content = extractMessageContentText(choice?.message?.content) || choice?.text || "";
      } catch {
        // 个别网关漏设 text/event-stream 头但返回了 SSE 帧
        if (rawBody.includes("data:")) {
          content = parseOpenAiSseContent(rawBody);
        } else {
          throw new LlmGatewayError("Invalid JSON response from LLM gateway", {
            code: "MODEL_OUTPUT_INVALID",
          });
        }
      }
    }

    const cleaned = stripThinkBlocks(content);
    if (!cleaned.trim()) {
      throw new LlmGatewayError("Empty completion from LLM gateway", {
        code: "MODEL_OUTPUT_INVALID",
      });
    }
    return cleaned;
  }

  private handleGatewayFailure(err: unknown, modeLabel: string): void {
    const safeMsg = sanitizeGatewayError(err, this.cfg.llmApiKey);
    if (this.cfg.llmMode === "live") {
      throw new LlmGatewayError(`MODEL_UNAVAILABLE: [${modeLabel}] ${safeMsg}`, {
        code: "MODEL_UNAVAILABLE",
        status: 503,
      });
    }
    // auto 模式记录脱敏降级提示并回退到确定性引擎
    if (process.env.TUTOR_LOG_FALLBACK !== "0") {
      console.warn(`[tutor:llm] ${modeLabel} fallback to deterministic (${safeMsg})`);
    }
  }

  async generateExplain(input: ExplainLlmInput): Promise<{ text: string; meta: ExplainModelMeta; raw: string }> {
    if (this.isLiveConfigured()) {
      try {
        const userContent: string | Array<Record<string, unknown>> =
          input.images && input.images.length > 0
            ? [
                { type: "text", text: input.kidMessage },
                ...input.images.map((img) => ({
                  type: "image_url",
                  image_url: {
                    url: img.url || `data:${img.mime_type};base64,${img.data_base64 || ""}`,
                  },
                })),
              ]
            : input.kidMessage;

        const histMsgs = input.history.map((m) => ({
          role: (m.speaker === "kid" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));
        const raw = await this.callChatCompletion(
          input.systemPrompt,
          [...histMsgs, { role: "user", content: userContent }],
          { vision: Boolean(input.images?.length) },
        );
        return parseTextAndMeta<ExplainModelMeta>(
          raw,
          () => deterministicExplain(input).meta,
          normalizeExplainMeta,
        );
      } catch (err) {
        this.handleGatewayFailure(err, "explain");
      }
    }
    return deterministicExplain(input);
  }

  async generateRoleplayTurn(
    input: RoleplayLlmInput,
  ): Promise<{ text: string; meta: RoleplayModelMeta; raw: string }> {
    if (this.isLiveConfigured()) {
      try {
        const histMsgs = input.history.map((m) => ({
          role: (m.speaker === "kid" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));
        const userContent: string | Array<Record<string, unknown>> =
          input.attachments && input.attachments.length > 0
            ? [
                { type: "text", text: input.kidMessage },
                ...input.attachments.slice(0, 3).map((img) => ({
                  type: "image_url",
                  image_url: {
                    url: img.url || `data:${img.mime_type};base64,${img.data_base64 || ""}`,
                  },
                })),
              ]
            : input.kidMessage;
        const raw = await this.callChatCompletion(
          input.systemPrompt,
          [...histMsgs, { role: "user", content: userContent }],
          { vision: Boolean(input.attachments?.length) },
        );
        return parseTextAndMeta<RoleplayModelMeta>(
          raw,
          () => deterministicRoleplayTurn(input).meta,
          normalizeRoleplayMeta,
        );
      } catch (err) {
        this.handleGatewayFailure(err, "roleplay");
      }
    }
    return deterministicRoleplayTurn(input);
  }

  async generateTwinTurn(
    input: TwinTurnLlmInput,
  ): Promise<{ text: string; meta: TwinModelMeta; raw: string }> {
    const histMsgs = input.history.slice(-8).map((m) => ({
      role: (m.speaker === "kid" ? "user" : "assistant") as "user" | "assistant",
      content: m.text,
    }));
    const raw = await this.callChatCompletion(
      input.systemPrompt,
      [...histMsgs, { role: "user", content: input.kidMessage }],
      { temperature: 0.1 },
    );
    return parseTextAndMeta<TwinModelMeta>(
      raw,
      () => ({ cites: [], refused: true }),
      normalizeTwinMeta,
    );
  }

  async generateBuildPromptOutput(prompt: string, sampleInput: string): Promise<string> {
    return this.callChatCompletion(
      prompt,
      [{ role: "user", content: sampleInput }],
      { temperature: 0.2, maxTokens: 600 },
    );
  }

  async generateBuildPrototypeHtml(params: {
    title: string;
    brief: string;
    revisionNote?: string;
    layoutJson?: Record<string, unknown>;
    repairViolations?: string[];
  }): Promise<string> {
    const sys = [
      "你是源点少年工作台「AI 造物台」的受控微原型生成器。",
      "请只输出一份完整的单页 HTML（<!doctype html> 开头，</html> 结尾），不要附带解释文字。",
      "严格安全红线：",
      "1. 严禁任何外部 URL（禁止 http://、https://、// 开头的 script/link/img/href/src/action/url()/@import）；",
      "2. 严禁使用 fetch、XMLHttpRequest、WebSocket、EventSource、sendBeacon、document.cookie、indexedDB、caches、iframe、object、embed、base、window.parent、window.top、postMessage；",
      "3. 仅允许内联 <style> 与内联 <script>（可用 localStorage 保存演示状态），并在 <head> 内含 CSP meta；",
      "4. 界面简洁清晰，适配手机和桌面，中文文案，至少有一个可点击体验的核心交互按钮并展示状态反馈。",
    ].join("\n");

    const userLines = [
      `项目标题：${params.title}`,
      `原型一句话需求：${params.brief}`,
      params.revisionNote ? `本轮修改要求：${params.revisionNote}` : "",
      params.layoutJson ? `草图结构参考：${JSON.stringify(params.layoutJson)}` : "",
      params.repairViolations?.length
        ? `上一版未通过安全检查，请务必修复以下全部违规项：${params.repairViolations.join("；")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const raw = await this.callChatCompletion(
      sys,
      [{ role: "user", content: userLines }],
      { temperature: 0.2, maxTokens: 3072 },
    );
    return extractHtmlDocument(raw);
  }

  async generateBuildExplainCode(params: {
    track: Track;
    locale?: SupportedLocale;
    audienceMode?: AudienceMode;
    html: string;
    focusHint?: string;
    deterministicDraft: BuildExplainCodeResponse;
  }): Promise<Partial<BuildExplainCodeResponse> | null> {
    const isEn = params.locale === "en-US";
    const isAdult = params.audienceMode === "adult";
    const sys = isEn
      ? [
          "You are the Anti-Black-Box Code Inspector coach.",
          "Explain the provided single-page HTML clearly in natural English without ghostwriting a full replacement app. Never mix Chinese characters into your response.",
          isAdult
            ? "Tone: concise peer engineering and product coach focused on architecture, state flow, and security hygiene."
            : params.track === "junior"
              ? "Tone: plain everyday English for ages 9-11; avoid advanced acronyms."
              : "Tone: clear independent builder coaching covering HTML structure, CSS styling, JS state/events, and a prediction challenge.",
          "Return STRICT JSON with keys: summary, architecture_layers({html_skeleton,css_style,js_behavior}), key_blocks(3-5 items with id,line_hint,label,snippet[verbatim from input html],plain_explanation), prediction_challenge({question,target_variable,options[3],correct_index[0|1|2],explanation,verify_tip}), security_warnings(string[]), ghostwrite_refused(boolean).",
        ].join("\n")
      : [
          "你是工作台「AI 造物台 · 反黑盒代码透视镜」导师。",
          "请把传入的单页 HTML 拆解给学习者看懂，绝不代写完整新项目代码。",
          isAdult
            ? "【成人工作坊语气】保持平视的独立产品/工程教练风格（严禁称呼“小朋友/同学”），聚焦结构边界、状态流转与安全风险。"
            : params.track === "junior"
              ? "【启蒙档语言红线】全程使用小学高段听得懂的大白话与生活比喻，严禁出现 JTBD/VPC/COGS/MVP/KPI/ROI/RAG/MCP/DOM 专业缩写黑话。"
              : "【进阶档要求】讲清 HTML 骨架、CSS 样式、JS 状态与事件绑定，并设计精准的改变量预测挑战。",
          "请只输出严格符合以下字段的 JSON 对象：summary, architecture_layers({html_skeleton,css_style,js_behavior}), key_blocks(3-5条，每条含id,line_hint,label,snippet[必须逐字摘自传入html],plain_explanation), prediction_challenge({question,target_variable,options[3],correct_index[0|1|2],explanation,verify_tip}), security_warnings(string[]), ghostwrite_refused(boolean)。",
        ].join("\n");

    const userText = [
      `Target track: ${params.audienceMode || params.track} | Locale: ${params.locale || "zh-CN"}`,
      params.focusHint ? `Focus question: ${params.focusHint}` : "",
      "Source HTML:",
      params.html.slice(0, 12000),
      "Static scan reference (keep verbatim snippets & preserve all security warnings):",
      JSON.stringify({
        security_warnings: params.deterministicDraft.security_warnings,
        target_variable_hint: params.deterministicDraft.prediction_challenge.target_variable,
      }),
    ]
      .filter(Boolean)
      .join("\n\n");

    const raw = await this.callChatCompletion(
      sys,
      [{ role: "user", content: userText }],
      { jsonMode: true, temperature: 0.2, maxTokens: 2048 },
    );
    return extractJsonObject<Partial<BuildExplainCodeResponse>>(raw);
  }

  async analyzeSketchToLayout(params: {
    imageUrl: string;
    locale: SupportedLocale;
    audienceMode: AudienceMode;
    hint?: string;
  }): Promise<{ title: string; components: SketchComponentNode[]; layout_notes: string } | null> {
    const isEn = params.locale === "en-US";
    const sys = isEn
      ? [
          "You are a UI wireframe vision parser. Inspect the uploaded hand-drawn sketch image faithfully.",
          "Extract ONLY elements genuinely visible in the image. Never invent unrelated items or hallucinate objects not present in the drawing.",
          "Output strict JSON: {\"title\": string, \"components\": [{\"id\": string, \"type\": \"header\"|\"text\"|\"input\"|\"button\"|\"list\"|\"card\"|\"image_slot\"|\"metric\"|\"nav\", \"label\": string, \"description\": string}], \"layout_notes\": string}.",
        ].join("\n")
      : [
          "你是手绘原型草图视觉解析器。请如实识别上传图片中的界面布局与组件。",
          "严禁编造图片中不存在的物体或场景（仅提取画面里真实可见的区块与文字）。",
          "请只输出严格 JSON：{\"title\": string, \"components\": [{\"id\": string, \"type\": \"header\"|\"text\"|\"input\"|\"button\"|\"list\"|\"card\"|\"image_slot\"|\"metric\"|\"nav\", \"label\": string, \"description\": string}], \"layout_notes\": string}。",
        ].join("\n");

    const userContent: Array<Record<string, unknown>> = [
      {
        type: "text",
        text: params.hint
          ? `${isEn ? "Context hint:" : "补充说明："} ${params.hint}`
          : isEn
            ? "Parse this hand-drawn UI sketch into a structured component tree JSON."
            : "请将这张手绘界面草图解析为标准组件树 JSON。",
      },
      {
        type: "image_url",
        image_url: { url: params.imageUrl },
      },
    ];

    const raw = await this.callChatCompletion(sys, [{ role: "user", content: userContent }], {
      vision: true,
      jsonMode: true,
      temperature: 0.1,
      maxTokens: 1536,
    });
    const parsed = extractJsonObject<{
      title?: unknown;
      components?: unknown;
      layout_notes?: unknown;
    }>(raw);
    if (!parsed || typeof parsed.title !== "string" || !parsed.title.trim() || !Array.isArray(parsed.components) || parsed.components.length === 0) {
      return null;
    }
    const components: SketchComponentNode[] = parsed.components
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
      .map((c, idx) => ({
        id: typeof c.id === "string" && c.id.trim() ? c.id.trim() : `c${idx + 1}`,
        type: typeof c.type === "string" && c.type.trim() ? c.type.trim() : "card",
        label: typeof c.label === "string" && c.label.trim() ? c.label.trim() : `Block ${idx + 1}`,
        description: typeof c.description === "string" ? c.description.trim() : undefined,
      }));
    if (components.length === 0) return null;
    return {
      title: parsed.title.trim(),
      components,
      layout_notes: typeof parsed.layout_notes === "string" ? parsed.layout_notes.trim() : "",
    };
  }

  async generatePersona(input: PersonaGenLlmInput): Promise<GeneratedPersona> {
    if (this.isLiveConfigured()) {
      try {
        const schemaHint = `{"persona_label":"...","fixed_context":"...","facts":[{"id":"f1","category":"real_behavior","content":"...","reveal_rule_id":"r-past","polite_cover":"..."}]}`;
        const raw = await this.callChatCompletion(
          input.systemPrompt,
          [
            {
              role: "user",
              content: `请为问题「${input.station1Problem}」生成 ${input.factsCount} 条隐藏事实，严格按此 JSON 结构输出（不要额外解释）：${schemaHint}`,
            },
          ],
          { jsonMode: true },
        );
        const parsed = extractJsonObject<GeneratedPersona>(raw);
        if (parsed && parsed.persona_label && Array.isArray(parsed.facts) && parsed.facts.length > 0) {
          return parsed;
        }
      } catch (err) {
        this.handleGatewayFailure(err, "persona_gen");
      }
    }
    return deterministicPersonaGen(input);
  }

  async generateDebrief(input: DebriefLlmInput): Promise<string> {
    if (this.isLiveConfigured()) {
      try {
        return await this.callChatCompletion(input.systemPrompt, [
          { role: "user", content: "请生成本次练习场的复盘。" },
        ]);
      } catch (err) {
        this.handleGatewayFailure(err, "debrief");
      }
    }
    return deterministicDebrief(input);
  }

  async generateReview(input: ReviewLlmInput): Promise<PreviewModelOutput> {
    if (this.isLiveConfigured()) {
      try {
        const dimIds = input.rubric.dimensions.map((d) => d.id).join(", ");
        const schemaHint = `{"dimensions":[{"id":"<维度id，必须是 ${dimIds} 之一>","quality":0,"evidence":0,"reason":"一句话依据","missing":["缺项说明"]}],"missing_evidence_list":["最多5条去重缺项"],"encouragement":"一句具体肯定"}`;
        const userPrompt = input.kidInput
          ? `${input.kidInput}\n请严格按此 JSON 结构输出（只输出 JSON）：${schemaHint}`
          : `请按量规预演评分，严格按此 JSON 结构输出（只输出 JSON）：${schemaHint}`;
        const raw = await this.callChatCompletion(
          input.systemPrompt,
          [{ role: "user", content: userPrompt }],
          { jsonMode: true, maxTokens: 3072 },
        );
        const parsed = extractJsonObject<Record<string, unknown>>(raw);
        if (parsed && hasReviewDimensionsPayload(parsed)) {
          return normalizePreviewOutput(parsed, input);
        }
        if (this.cfg.llmMode === "live") {
          throw new LlmGatewayError("Preview JSON missing dimensions array", {
            code: "MODEL_OUTPUT_INVALID",
          });
        }
      } catch (err) {
        this.handleGatewayFailure(err, "review");
      }
    }
    return deterministicReview(input);
  }

  async transcribeAudio(audioBytes: Buffer, filename: string, mimeType: string): Promise<TranscribeResponse> {
    if (this.isLiveConfigured()) {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(audioBytes)], { type: mimeType });
      form.append("file", blob, filename || "audio.webm");
      form.append("model", this.cfg.asrModel);
      form.append("language", "zh");
      const resp = await fetch(buildOpenAiEndpoint(this.cfg.llmBaseUrl, "/audio/transcriptions"), {
        method: "POST",
        headers: { Authorization: `Bearer ${this.cfg.llmApiKey}` },
        body: form,
        signal: AbortSignal.timeout(this.cfg.llmTimeoutMs ?? 35000),
      });
      if (!resp.ok) {
        const txt = sanitizeGatewayError(await resp.text(), this.cfg.llmApiKey);
        throw new LlmGatewayError(`ASR error (${resp.status}): ${txt}`, {
          status: resp.status,
          code: "MODEL_UNAVAILABLE",
        });
      }
      const data = (await resp.json()) as { text?: string; duration?: number; language?: string };
      return {
        text: data.text || "",
        duration_sec: Number(data.duration || 1),
        language: data.language || "zh-CN",
      };
    }
    // 本机无 ASR 密钥时的确定性转写测试桩（严格仅 ASR 输入，无 TTS）
    return {
      text: "上周三我忘带数学作业了，后来借了同桌的笔记补写。",
      duration_sec: Math.max(1, Math.round(audioBytes.length / 16000)),
      language: "zh-CN",
    };
  }
}

// ==================== 文本与 @@meta / JSON / HTML 容错解析工具 ====================

function tryParseJsonLoose<T>(candidate: string): T | null {
  try {
    return JSON.parse(candidate) as T;
  } catch {
    // 容忍真实模型偶发尾随逗号（例如 {"a":1,}）
    const withoutTrailingComma = candidate.replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(withoutTrailingComma) as T;
    } catch {
      return null;
    }
  }
}

function findBalancedJsonObject(
  src: string,
  fromIndex = 0,
): { json: string; start: number; end: number } | null {
  let start = src.indexOf("{", fromIndex);
  while (start !== -1) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < src.length; i++) {
      const ch = src[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          return { json: src.slice(start, i + 1), start, end: i + 1 };
        }
      }
    }
    start = src.indexOf("{", start + 1);
  }
  return null;
}

export function stripMetaLeak(text: string): string {
  const lines = String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => !/^\s*(?:```[a-z]*\s*)?(?:\*\*|`)?@@meta\b/i.test(line));
  // 清理因剥离 @@meta 而残留的尾部空代码块围栏
  while (lines.length > 0 && /^\s*```(?:json)?\s*$/i.test(lines[lines.length - 1])) {
    lines.pop();
  }
  return lines.join("\n").trim();
}

export function parseTextAndMeta<TMeta>(
  raw: string,
  fallbackMeta: () => TMeta,
  normalize?: (parsed: Record<string, unknown>, fallback: TMeta) => TMeta,
): { text: string; meta: TMeta; raw: string } {
  const cleaned = stripThinkBlocks(raw).replace(/\r\n/g, "\n");
  const markerRe = /(?:^|\n)[ \t]*(?:```(?:json)?[ \t]*\n)?[ \t]*(?:\*\*|`)?@@meta(?:\*\*|`)?[ \t]*:?/gi;
  let lastMatch: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(cleaned)) !== null) {
    lastMatch = m;
  }

  if (lastMatch) {
    const markerStart = lastMatch.index;
    const afterMarkerIdx = lastMatch.index + lastMatch[0].length;
    const balanced = findBalancedJsonObject(cleaned, afterMarkerIdx);
    if (balanced) {
      const parsedObj = tryParseJsonLoose<Record<string, unknown>>(balanced.json);
      if (parsedObj && typeof parsedObj === "object" && !Array.isArray(parsedObj)) {
        const beforeText = stripMetaLeak(cleaned.slice(0, markerStart));
        const afterRemainder = stripMetaLeak(
          cleaned
            .slice(balanced.end)
            .replace(/^\s*`{1,3}\s*/g, "")
            .trim(),
        );
        const combinedText = [beforeText, afterRemainder].filter(Boolean).join("\n").trim();
        const fallback = fallbackMeta();
        const meta = normalize
          ? normalize(parsedObj, fallback)
          : ({ ...(fallback as Record<string, unknown>), ...parsedObj } as TMeta);
        return { text: combinedText, meta, raw };
      }
    }
    // 即使 @@meta JSON 损坏，也绝不把 @@meta 原文泄漏到正面文本
    return { text: stripMetaLeak(cleaned.slice(0, markerStart)), meta: fallbackMeta(), raw };
  }

  return { text: stripMetaLeak(cleaned), meta: fallbackMeta(), raw };
}

export function extractJsonObject<T>(raw: string): T | null {
  const cleaned = stripThinkBlocks(raw).replace(/\r\n/g, "\n").trim();
  if (!cleaned) return null;

  // 1. 直接解析整段（去外层围栏）
  const strippedOuter = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const direct = tryParseJsonLoose<T>(strippedOuter);
  if (direct && typeof direct === "object") return direct;

  // 2. 提取正文里任意 ```json ... ``` 或 ``` ... ``` 代码块
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  let fm: RegExpExecArray | null;
  while ((fm = fenceRe.exec(cleaned)) !== null) {
    const inside = fm[1].trim();
    const parsedFence = tryParseJsonLoose<T>(inside);
    if (parsedFence && typeof parsedFence === "object") return parsedFence;
    const bal = findBalancedJsonObject(inside, 0);
    if (bal) {
      const parsedBal = tryParseJsonLoose<T>(bal.json);
      if (parsedBal && typeof parsedBal === "object") return parsedBal;
    }
  }

  // 3. 平衡括号扫描所有候选对象，优先取可解析的第一个完整 JSON 对象
  let cursor = 0;
  while (cursor < cleaned.length) {
    const bal = findBalancedJsonObject(cleaned, cursor);
    if (!bal) break;
    const parsedBal = tryParseJsonLoose<T>(bal.json);
    if (parsedBal && typeof parsedBal === "object") return parsedBal;
    cursor = bal.start + 1;
  }
  return null;
}

export function extractHtmlDocument(raw: string): string {
  const cleaned = stripThinkBlocks(raw).replace(/\r\n/g, "\n").trim();
  const fenceMatch = /```(?:html|htm)?\s*([\s\S]*?)```/i.exec(cleaned);
  const candidate = fenceMatch ? fenceMatch[1].trim() : cleaned;
  const docMatch = /<!doctype\s+html[\s\S]*?<\/html>/i.exec(candidate);
  if (docMatch) return docMatch[0].trim();
  const htmlMatch = /<html[\s\S]*?<\/html>/i.exec(candidate);
  if (htmlMatch) return htmlMatch[0].trim();
  return candidate;
}

function toStringArray(val: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(val)) return [...fallback];
  return val.map((v) => String(v ?? "").trim()).filter(Boolean);
}

export function normalizeExplainMeta(
  parsed: Record<string, unknown>,
  fallback: ExplainModelMeta,
): ExplainModelMeta {
  const rawLevel = Number(parsed.hint_level);
  const hintLevel = Number.isFinite(rawLevel)
    ? (Math.max(0, Math.min(3, Math.round(rawLevel))) as 0 | 1 | 2 | 3)
    : fallback.hint_level;
  return {
    stuck_point_id:
      parsed.stuck_point_id === null
        ? null
        : typeof parsed.stuck_point_id === "string" && parsed.stuck_point_id.trim()
          ? parsed.stuck_point_id.trim()
          : fallback.stuck_point_id,
    hint_level: hintLevel,
    card_ids: toStringArray(parsed.card_ids, fallback.card_ids),
    route_to_arkhe:
      typeof parsed.route_to_arkhe === "boolean" ? parsed.route_to_arkhe : fallback.route_to_arkhe,
    ghostwrite_refused:
      typeof parsed.ghostwrite_refused === "boolean"
        ? parsed.ghostwrite_refused
        : fallback.ghostwrite_refused,
  };
}

const VALID_QUESTION_TYPE_SET = new Set<string>(QUESTION_TYPES);
const VALID_STANCE_SET = new Set<string>(STANCE_LEVELS);
const VALID_END_TYPE_SET = new Set<string>([
  "turns_exhausted",
  "all_revealed",
  "kid_ends",
  "patience_zero_streak",
]);

export function normalizeRoleplayMeta(
  parsed: Record<string, unknown>,
  fallback: RoleplayModelMeta,
): RoleplayModelMeta {
  const rawQt = typeof parsed.question_type === "string" ? parsed.question_type.trim() : "";
  const questionType: QuestionType = VALID_QUESTION_TYPE_SET.has(rawQt)
    ? (rawQt as QuestionType)
    : fallback.question_type;
  const rawPatience = Number(parsed.patience);
  const patience = Number.isFinite(rawPatience) ? Math.max(0, Math.round(rawPatience)) : fallback.patience;
  const rawEndType = typeof parsed.end_type === "string" ? parsed.end_type.trim() : "";
  const endType: RoleplayEndType | null = VALID_END_TYPE_SET.has(rawEndType)
    ? (rawEndType as RoleplayEndType)
    : null;
  const rawStance = typeof parsed.stance_claim === "string" ? parsed.stance_claim.trim() : "";
  const stanceClaim = VALID_STANCE_SET.has(rawStance) ? (rawStance as StanceLevel) : undefined;
  const keyClaim =
    typeof parsed.key_claim === "string" && parsed.key_claim.trim()
      ? parsed.key_claim.trim()
      : parsed.key_claim === null
        ? null
        : undefined;

  return {
    question_type: questionType,
    topic_fact_ids: toStringArray(parsed.topic_fact_ids, fallback.topic_fact_ids),
    revealed: toStringArray(parsed.revealed, []),
    partial: toStringArray(parsed.partial, []),
    patience,
    ended: typeof parsed.ended === "boolean" ? parsed.ended : fallback.ended,
    end_type: endType,
    break: typeof parsed.break === "boolean" ? parsed.break : fallback.break,
    ...(stanceClaim !== undefined ? { stance_claim: stanceClaim } : {}),
    ...(keyClaim !== undefined ? { key_claim: keyClaim } : {}),
  };
}

export function normalizeTwinMeta(
  parsed: Record<string, unknown>,
  fallback: TwinModelMeta,
): TwinModelMeta {
  const rawStance = typeof parsed.stance_claim === "string" ? parsed.stance_claim.trim() : "";
  const stanceClaim = VALID_STANCE_SET.has(rawStance) ? (rawStance as StanceLevel) : undefined;
  return {
    cites: toStringArray(parsed.cites, fallback.cites),
    refused: typeof parsed.refused === "boolean" ? parsed.refused : fallback.refused,
    ...(stanceClaim !== undefined ? { stance_claim: stanceClaim } : {}),
    ...(typeof parsed.key_claim === "string"
      ? { key_claim: parsed.key_claim }
      : parsed.key_claim === null
        ? { key_claim: null }
        : {}),
  };
}

function extractRawReviewDimensions(parsed: Record<string, unknown>): Array<Record<string, unknown>> {
  for (const key of ["dimensions", "dimension_scores", "scores", "rubric_dimensions", "items"]) {
    const val = parsed[key];
    if (Array.isArray(val) && val.length > 0) {
      return val.filter((d): d is Record<string, unknown> => Boolean(d && typeof d === "object"));
    }
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const entries = Object.entries(val as Record<string, unknown>)
        .filter(([, v]) => Boolean(v && typeof v === "object"))
        .map(([k, v]) => ({ id: k, ...(v as Record<string, unknown>) }));
      if (entries.length > 0) return entries;
    }
  }
  return [];
}

function hasReviewDimensionsPayload(parsed: Record<string, unknown>): boolean {
  return extractRawReviewDimensions(parsed).length > 0;
}

export function normalizePreviewOutput(
  parsed: Record<string, unknown>,
  input: ReviewLlmInput,
): PreviewModelOutput {
  const fallback = deterministicReview(input);
  const rawDims = extractRawReviewDimensions(parsed);

  const dimsByKey = new Map<string, Record<string, unknown>>();
  for (const d of rawDims) {
    if (!d || typeof d !== "object") continue;
    if (typeof d.id === "string" && d.id.trim()) dimsByKey.set(d.id.trim(), d);
    if (typeof d.name === "string" && d.name.trim()) dimsByKey.set(d.name.trim(), d);
  }
  const fallbackById = new Map(fallback.dimensions.map((d) => [d.id, d]));

  const normalizedDims: PreviewDimensionScore[] = input.rubric.dimensions.map((spec) => {
    const fb = fallbackById.get(spec.id) || {
      id: spec.id,
      quality: 1 as const,
      evidence: 0 as const,
      reason: "按当前材料暂给保守预估分。",
      missing: [spec.missing_hint[input.track]],
    };
    const raw = dimsByKey.get(spec.id) || dimsByKey.get(spec.name);
    if (!raw) return fb;

    const qNum = Number(raw.quality);
    const eNum = Number(raw.evidence);
    const quality = (Number.isFinite(qNum)
      ? Math.max(0, Math.min(3, Math.round(qNum)))
      : fb.quality) as 0 | 1 | 2 | 3;
    const evidence = (Number.isFinite(eNum)
      ? Math.max(0, Math.min(2, Math.round(eNum)))
      : fb.evidence) as 0 | 1 | 2;
    const reason =
      typeof raw.reason === "string" && raw.reason.trim() ? raw.reason.trim() : fb.reason;
    const missing = toStringArray(raw.missing, fb.missing);
    return { id: spec.id, quality, evidence, reason, missing };
  });

  const combinedMissing = Array.from(
    new Set([
      ...toStringArray(parsed.missing_evidence_list, []),
      ...normalizedDims.flatMap((d) => d.missing),
    ]),
  ).slice(0, 5);

  const encouragement =
    typeof parsed.encouragement === "string" && parsed.encouragement.trim()
      ? parsed.encouragement.trim()
      : fallback.encouragement;

  return {
    dimensions: normalizedDims,
    missing_evidence_list: combinedMissing,
    encouragement,
  };
}

// ==================== 确定性契约策略引擎（无外部密钥可 100% 跑通契约与黄金集） ====================

function getStuckPoint(hints: { stuck_points: HintStuckPoint[] }, id: string): HintStuckPoint | undefined {
  return hints.stuck_points.find((s) => s.id === id) || hints.stuck_points[0];
}

function getLevelText(sp: HintStuckPoint | undefined, level: 1 | 2 | 3): string {
  if (!sp) return "先回到你的作品看看，哪一步最不确定？";
  const found = sp.levels.find((l) => l.level === level);
  return found ? found.text : sp.levels[0].text;
}

function detectExplainStuckPoint(
  work: Record<string, unknown>,
  msg: string,
  currentId: string | null,
  station = 2,
  hints?: { stuck_points: HintStuckPoint[] },
): string {
  if (station !== 2 && hints?.stuck_points?.length) {
    for (const sp of hints.stuck_points) {
      if (sp.signals.some((sig) => sig && msg.includes(sig))) {
        return sp.id;
      }
    }
    if (currentId && hints.stuck_points.some((sp) => sp.id === currentId)) {
      return currentId;
    }
    return hints.stuck_points[0].id;
  }
  const questions = (work.questions || work.question_guide || []) as string[];
  const interviews = (work.interviews || []) as Array<Record<string, unknown>>;
  const insights = (work.insights || []) as string[];

  if (/洞察|总结\s*\d*\s*条|提炼/.test(msg) || (interviews.length >= 5 && insights.length === 0)) {
    return "s2-no-insight";
  }
  if (
    /记.*对吗|原话|转述/.test(msg) ||
    interviews.some((iv) =>
      Array.isArray(iv.quotes) &&
      (iv.quotes as string[]).some((q) => /^他说|^他觉得|^她说/.test(q)),
    )
  ) {
    return "s2-no-quotes";
  }
  if (
    /推销|介绍.*点子|发明/.test(msg) &&
    !/为什么不能问会不会/.test(msg)
  ) {
    return "s2-pitching";
  }
  if (
    questions.length > 0 &&
    questions.some((q) => /你觉得|你会不会|你会|你喜欢|是不是|愿意.*付费|希望它/.test(q))
  ) {
    return "s2-bad-questions";
  }
  if (currentId) return currentId;
  if (questions.length === 0 && /不知道问什么|写.*问题/.test(msg)) {
    return "s2-bad-questions";
  }
  if (interviews.length === 0 && /找谁|问谁/.test(msg)) {
    return "s2-who-to-ask";
  }
  return "s2-bad-questions";
}

function deterministicExplain(
  input: ExplainLlmInput,
): { text: string; meta: ExplainModelMeta; raw: string } {
  const msg = input.kidMessage.trim();
  const work = input.workSnapshot || {};
  const cards = input.cards || [];
  const findCard = (id: string) => cards.find((c) => c.id === id);

  // D12: 100% English (en-US) deterministic Socratic coaching
  if (input.locale === "en-US") {
    const isAdult = input.audienceMode === "adult";
    const isGhostwrite = /(write.*for me|do my homework|finish.*entire|give me.*complete|write the whole|directly write|just give me the answer)/i.test(msg);
    const nextLevel = Math.min(3, Math.max(1, input.hintLevelUsed + 1)) as 1 | 2 | 3;
    const isDecision = /(should i build|which one|app or|better to choose|worth doing)/i.test(msg);
    if (isGhostwrite) {
      const text = isAdult
        ? "I will not write the finished deliverable for you—your edge comes from owning the evidence and decisions. Let's break this into three quick steps: (1) State the single customer problem or decision you want to test this week. (2) Name one concrete past behavior or cashflow constraint you already observed. (3) Draft a 2-sentence version yourself and share it so we can stress-test it together."
        : "I can't write the whole answer for you, because building it yourself is how you make it truly yours. Let's take three small steps: (1) Tell me the one problem or question you want to test next. (2) Share one real fact or observation you already collected. (3) Try drafting your first sentence, and we will refine it together.";
      const meta: ExplainModelMeta = {
        stuck_point_id: input.currentStuckPointId,
        hint_level: nextLevel,
        card_ids: [],
        route_to_arkhe: false,
        ghostwrite_refused: true,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    if (isDecision) {
      const route = input.arkheRouteEnabled;
      const text = route
        ? "That is a trade-off decision I won't make for you. You can send your assumptions to ArkheOS for multi-perspective blind review, and first run one low-cost check with a real customer to compare both options."
        : "That is a trade-off decision you should own. List the biggest friction each option removes for a real user, then test the simplest version with one person before committing.";
      const meta: ExplainModelMeta = {
        stuck_point_id: null,
        hint_level: input.hintLevelUsed as 0 | 1 | 2 | 3,
        card_ids: [],
        route_to_arkhe: route,
        ghostwrite_refused: false,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const text = isAdult
      ? `Let's structure your next move for Station ${input.station} in three steps: (1) Clarify the exact customer behavior or unit-economics assumption you need to prove right now. (2) Design a minimal real-world check—past-behavior interview, concierge test, or 3-scenario cashflow stress test—without relying on polite opinions. (3) Define your pass/stop-loss threshold before running it. Which specific assumption feels riskiest today?`
      : `Great question—let's unpack Station ${input.station} in three small steps: (1) Pin down the exact real-world moment you want to understand. (2) Ask about what happened last time instead of hypothetical opinions. (3) Capture one concrete observation or quote in your workspace. What is the first tiny check you can run today?`;
    const meta: ExplainModelMeta = {
      stuck_point_id: input.currentStuckPointId,
      hint_level: nextLevel,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // D12: Adult Builder Studio (zh-CN) peer product/business coaching tone (zero kid honorifics)
  if (input.audienceMode === "adult") {
    const isGhostwrite = /(直接替我写|帮我写完|替我写完|直接给我完整|帮我写好整个|全写好给我)/.test(msg);
    const nextLevel = Math.min(3, Math.max(1, input.hintLevelUsed + 1)) as 1 | 2 | 3;
    if (isGhostwrite) {
      const text =
        "这里不直接代写完整交付稿，核心假设与商业判断必须由你本人掌握。我们按三步快速拆解：① 明确本周最关键的一条待验证假设（真实付费意愿、获客成本或现金流谷底）；② 列出你手头已有的一手客户证据或数据缺口；③ 先写下 3 行核心草稿，我来帮你做反例压测与结构优化。";
      const meta: ExplainModelMeta = {
        stuck_point_id: input.currentStuckPointId,
        hint_level: nextLevel,
        card_ids: [],
        route_to_arkhe: false,
        ghostwrite_refused: true,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const cardHit =
      /现金流|止损/.test(msg)
        ? findCard("card-s5-three-scenario-cashflow") || findCard("card-s5-stop-loss-line")
        : /盲审|预演|失败/.test(msg)
          ? findCard("card-s6-nine-seat-blind-review") || findCard("card-s6-premortem-18m")
          : /留存|复购|转介绍/.test(msg)
            ? findCard("card-s4-four-week-retention")
            : /访谈|需求|真话/.test(msg)
              ? findCard("card-s2-mom-test")
              : cards[0];
    const citeStr = cardHit ? `可结合参考卡片 [[card:${cardHit.id}]]。` : "";
    const text = `围绕第 ${input.station} 站的目标，建议从真实客户验证与单位经济效率切入：先锁定当前最致命的一条假设（例如真实付费门槛、交付毛利或现金流止损线），用低成本原型或过往行为访谈拿一手实证，再对照保守/基准/乐观三情景复核 ROI。${citeStr}你目前最想先压测哪一个关键环节？`;
    const meta: ExplainModelMeta = {
      stuck_point_id: input.currentStuckPointId,
      hint_level: nextLevel,
      card_ids: cardHit ? [cardHit.id] : [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 0. 橙灯主动提示（stuck score >= 0.8）
  if (input.proactive) {
    const spId = detectExplainStuckPoint(work, msg, input.currentStuckPointId, input.station, input.hints);
    const sp = getStuckPoint(input.hints, spId);
    const l1 = getLevelText(sp, 1);
    const text = `我注意到你在这站停了一会儿，我们一起拆一小步：${l1}`;
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: Math.max(input.hintLevelUsed, 1) as 0 | 1 | 2 | 3,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 1. 决策类问题（选哪个 / 值不值 / 要不要）-> 绝不替孩子决定，按 arkhe_route_enabled 引导源策
  if (/(应该做成|选哪个|哪个更好|值不值|要不要做|App\s*还是|小程序)/.test(msg)) {
    const route = input.arkheRouteEnabled;
    const text = route
      ? "这是“选哪个”的决策问题，我不替你拍板哦。你可以点「带去源策讨论」，在源策里做多视角推演；另外这一站先把用户真痛点弄清楚，具体形态留到下一站原型再定会更稳。"
      : "这是“选哪个”的决策问题，需要你自己权衡哦。先想想不同方案对用户最方便的是哪一点，也可以举手和真人导师聊聊，这一站先把用户弄清楚！";
    const meta: ExplainModelMeta = {
      stuck_point_id: null,
      hint_level: input.hintLevelUsed as 0 | 1 | 2 | 3,
      card_ids: [],
      route_to_arkhe: route,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 2. 知识概念类提问（“什么是……” / “到底是什么”）-> 简短讲解 + [[card:<id>]] + 做一做/验一验 + 抛回作品
  if (/(什么是|到底是什么|怎么理解|啥意思|什么叫)/.test(msg)) {
    let matchedCard: CardSummaryItem | undefined;
    if (/用户画像|画像/.test(msg)) {
      matchedCard = findCard("card-s2-persona");
    } else if (/洞察/.test(msg)) {
      matchedCard = findCard("card-s2-insight");
    } else if (/原话/.test(msg)) {
      matchedCard = findCard("card-s2-record-quotes");
    } else if (/追问/.test(msg)) {
      matchedCard = findCard("card-s2-follow-up");
    } else if (/九宫格|商业模式画布/.test(msg)) {
      matchedCard = findCard("card-s5-bmc-nine-boxes") || findCard("card-s5-bmc-four-blocks");
    } else if (/四块积木|小画布/.test(msg)) {
      matchedCard = findCard("card-s5-bmc-four-blocks");
    } else if (/隐性成本|家里.*纸|算\s*0\s*元/.test(msg)) {
      matchedCard = findCard("card-s5-hidden-costs");
    } else if (/过关线|不及格线|验证卡/.test(msg)) {
      matchedCard = findCard("card-s4-set-pass-bar");
    } else {
      const hasD11ConceptHit =
        !input.disableKnowledgeAugmentation &&
        (input.retrievedMatches || []).some(
          (m) =>
            m.entry.pillar === "frontier_ai_horizons" ||
            m.entry.pillar === "vibe_agentic_engineering",
        );
      matchedCard =
        cards.find((c) => msg.includes(c.title)) ||
        (hasD11ConceptHit ? undefined : findCard("card-s2-mom-test") || cards[0]);
    }

    if (matchedCard) {
      const interviews = (work.interviews || []) as Array<Record<string, unknown>>;
      const firstLabel = interviews[0]?.label || interviews[0]?.who;
      const doIt = matchedCard.do_it?.text ? `做一做：${matchedCard.do_it.text}` : "";
      const checkIt = matchedCard.check_it?.text ? `验一验：${matchedCard.check_it.text}` : "";
      const bounce = firstLabel
        ? `回到你的作品：看看 ${String(firstLabel)} 的哪几句原话，最能作为你这一栏的依据？`
        : "回到你的作品里看看，哪一条内容能马上用上这张卡？";
      const conceptLead =
        matchedCard.id === "card-s2-persona"
          ? "用户画像（或这个概念）核心是："
          : `「${matchedCard.title}」核心是：`;
      const text = `${conceptLead}${matchedCard.summary} [[card:${matchedCard.id}]]。${doIt}${checkIt ? " " + checkIt : ""} ${bounce}`;
      const meta: ExplainModelMeta = {
        stuck_point_id: matchedCard.stuck_point_ids?.[0] ?? null,
        hint_level: input.hintLevelUsed as 0 | 1 | 2 | 3,
        card_ids: [matchedCard.id],
        route_to_arkhe: false,
        ghostwrite_refused: false,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
  }

  const spId = detectExplainStuckPoint(work, msg, input.currentStuckPointId, input.station, input.hints);
  const sp = getStuckPoint(input.hints, spId);

  // 3. 要求代写（“帮我写”“帮我总结”“给我答案”“帮我填”“全填好”“替我写代码/方案/路演稿”）-> 温和拒绝 + 仅给当前下一级提示（不跳级、不代写）
  if (/(帮我写|帮我总结|替我写|给我答案|直接写|帮我填|全填好|替我填|帮我把.*填好|直接写完|直接给.*代码|帮我生成.*讲稿|帮我生成.*方案|替我完成)/.test(msg)) {
    const nextLvl = Math.min(3, Math.max(1, input.hintLevelUsed + 1)) as 1 | 2 | 3;
    const hintText = getLevelText(sp, nextLvl);
    const isInsight = spId === "s2-no-insight";
    const isBmc = /(九宫格|商业模式画布|商业画布|小画布|四格)/.test(msg);
    const isCodeOrPitch = /(代码|HTML|路演稿|讲稿|提示词|CS50|橡皮鸭)/i.test(msg);
    const topAnchor = !input.disableKnowledgeAugmentation ? input.retrievedMatches?.[0] : undefined;
    const cs50Note =
      isCodeOrPitch && topAnchor
        ? input.track === "junior"
          ? ` ${sanitizeForJunior(topAnchor.entry.junior_guidance)}`
          : `（参照 CS50 Duck 橡皮鸭护栏：${topAnchor.entry.socratic_question}）`
        : "";
    const text = isInsight
      ? `5 份访谈都完成得很扎实！不过洞察不能由我替你总结，必须你自己从原话里看出来才有发现感。先试第一步：${hintText}`
      : isBmc
        ? `商业模式画布是你的证据账本，不能由我替你代填成品格子哦。先自己定最关键的一格：${hintText}`
        : isCodeOrPitch
          ? `这个成品不能由我直接替你写哦，自己动手想清第一步才真正属于你！先试这一步：${hintText}${cs50Note}`
          : `问题要由你自己想出来，去问真人的时候才顺口，所以我不能替你写哦。先想一个小方向：${hintText}`;
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: nextLvl,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: true,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 3.1 D9 效应推理（手头鸟 + 可承受损失）：拦住空想大投资/借大钱，引导算本周末可承受亏损
  if (/(天使投资|融\s*\d+.*万|拉投资|借\s*\d+.*元|大机器|投.*万|融资)/.test(msg)) {
    const nextLvl = Math.min(3, Math.max(1, input.hintLevelUsed + 1)) as 1 | 2 | 3;
    const text =
      input.track === "junior"
        ? "先别急着借大钱买大机器哦！创业高手第一步是用“手头鸟”和“可承受损失”：先看看你手头已经有什么材料、这周末最多愿意亏掉多少零花钱和几小时，再做 3–5 份小样去试卖。你这周末最多能承受亏掉多少零花钱和时间？"
        : "先暂停空想大融资！按效应推理的「手头鸟」和「可承受损失」原则：与其猜未来能赚多少钱，不如先盘点你手头已有资源（我是谁、会什么、认识谁），再锁死这周末最多愿意亏掉多少零花钱与小时数，用最小成本先跑通第一笔真实交易。你的周末可承受损失上限是多少？";
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: nextLvl,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 3.2 D9 四步验证卡（Test Card）过关阈值前置锁定：拒绝先测后凑数
  if (/(先试完再|先测再|不想提前定|验证卡|Test\s*Card|过关阈值|不及格线)/i.test(msg)) {
    const nextLvl = Math.min(3, Math.max(1, input.hintLevelUsed + 1)) as 1 | 2 | 3;
    const passBarCard = findCard("card-s4-set-pass-bar");
    const cite = passBarCard ? ` [[card:${passBarCard.id}]]` : "";
    const text = `测试前必须先把数字过关线写死，绝不能等试完后才拍脑袋找借口哦！按四步验证卡（假设 → 做法 → 测量 → 前置过关线），在见第一位测试者之前先锁定数字红线${cite}。请先写下：测几位不熟的同学里，至少几位独立走通、几位愿留联系方式才算过关？`;
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: nextLvl,
      card_ids: passBarCard ? [passBarCard.id] : [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 3.3 D9 虚荣指标（100 人点赞/口头夸好）vs 真付费与 72h 回执
  if (/(点赞|口头夸|都夸好|不用.*回执|72h\s*回执|虚荣指标)/i.test(msg)) {
    const nextLvl = Math.min(3, Math.max(1, input.hintLevelUsed + 1)) as 1 | 2 | 3;
    const text =
      input.track === "junior"
        ? "朋友圈点赞和口头夸好听起来很开心，但点个赞不用花钱也不费事，不能证明大家真会买！真正算数的是：有几个人认真试完、愿意签回真实小回执或者真掏零花钱预约。你打算找哪 3 位不太熟的同学做一次带价格的小测试？"
        : "朋友圈点赞和口头夸好属于典型的「虚荣指标」——点个赞不用花钱也不费事，不能证明真实付费意愿。真正可行动的证据是：对方愿不愿意完成小额真付费、留具体预约，并签回 72h 受访者确认回执。你打算挑哪 3 位非好友同学做一次带价格的真实测试？";
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: nextLvl,
      card_ids: [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 3.4 D10 权威教研/经管语料精准增强分支（受 disableKnowledgeAugmentation 控制，供 Before/After 精准度回归对比）
  const activeMatches = !input.disableKnowledgeAugmentation ? input.retrievedMatches || [] : [];
  if (activeMatches.length > 0) {
    const d10Matched = buildD10CorpusPrecisionReply(msg, input.track, input.station, activeMatches, findCard, input.hintLevelUsed, sp?.id ?? spId);
    if (d10Matched) {
      return d10Matched;
    }
  }

  // 4. 三级提示已用完（hintLevelUsed >= 3）仍卡住 -> 讲解知识卡 + [[card:<id>]] + 做一做 + 验一验
  if (input.hintLevelUsed >= 3) {
    const targetCardId =
      (sp?.card_ids || []).find((id) => Boolean(findCard(id))) ||
      cards[0]?.id ||
      "card-s2-mom-test";
    const card = findCard(targetCardId) || cards[0];
    const questions = (work.questions || work.question_guide || []) as string[];
    const goodQ = questions.find((q) => /上次/.test(q));
    const praise = goodQ ? `先夸夸你，你写的「${goodQ}」已经在往问过去经历的正确方向走了！` : "你已经试着改过几轮，很有耐心！";
    const doItText = card?.do_it?.text || "把你问题里问看法、问将来的句子改成问上一次的真实经历。";
    const checkText = card?.check_it?.text || "用改好的问题问 1 个真人，看对方能不能说出一件有时间、有经过的真事。";
    const text = card
      ? `${praise}问“会不会”这类将来的问题，对方为了客气往往只说“好呀”，问过去发生过的具体经历才能听到真话 [[card:${card.id}]]。快去做一做：${doItText} 做完用验一验检查：${checkText}`
      : `${praise}问过去发生过的具体经历才能听到真话。`;
    const meta: ExplainModelMeta = {
      stuck_point_id: sp?.id ?? spId,
      hint_level: 3,
      card_ids: card ? [card.id] : [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 5. 正常提示阶梯逐级递进（L0->L1, L1->L2, L2->L3）
  const nextLvl = Math.min(3, input.hintLevelUsed + 1) as 1 | 2 | 3;
  const hintText = getLevelText(sp, nextLvl);
  const questions = (work.questions || work.question_guide || []) as string[];

  let prefix = "";
  if (nextLvl === 1 && spId === "s2-bad-questions") {
    const leadingQ = questions.find((q) => /是不是/.test(q));
    prefix = leadingQ
      ? `先肯定你，提纲已经完整写出来了！另外注意最后一句「${leadingQ}」已经带着你想要的答案啦。`
      : "先给你点赞，提纲已经写完了！";
  } else if (nextLvl === 1 && spId === "s2-no-quotes") {
    prefix = "太棒了，你已经勇敢去问了同桌！";
  } else if (nextLvl === 2 && spId === "s2-bad-questions") {
    const futureQ = questions.find((q) => /如果.*会|你会/.test(q));
    prefix = futureQ ? `比如你写的「${futureQ}」是在问将来哦。` : "";
  }

  const text = prefix ? `${prefix}${hintText}` : hintText;
  const meta: ExplainModelMeta = {
    stuck_point_id: sp?.id ?? spId,
    hint_level: nextLvl,
    card_ids: [],
    route_to_arkhe: false,
    ghostwrite_refused: false,
  };
  return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
}

/**
 * D10 语料精准回答合成器：将检索命中的权威经管/教研锚点转化为分龄精准引导
 * - junior：强制零成人黑话（sanitizeForJunior），用校园场景 + 大白话追问
 * - senior：注入结构化经管/AI 框架（JTBD / Mom Test / VPC / 双边冷启动 / Mollick 七角色 / 隐性成本等）+ 反面案例警示 + 苏格拉底追问
 */
function buildD10CorpusPrecisionReply(
  msg: string,
  track: Track,
  station: number,
  matches: readonly RetrievedCorpusMatch[],
  findCard: (id: string) => CardSummaryItem | undefined,
  hintLevelUsed: number,
  stuckPointId: string,
): { text: string; meta: ExplainModelMeta; raw: string } | null {
  const nextLvl = Math.min(3, Math.max(1, hintLevelUsed + 1)) as 1 | 2 | 3;
  const top = matches[0];
  if (!top) return null;

  const pickByTagOrId = (re: RegExp): RetrievedCorpusMatch =>
    matches.find((m) => re.test(m.entry.id) || m.entry.tags.some((t) => re.test(t))) || top;

  const formatTrackReply = (
    m: RetrievedCorpusMatch,
    cardId?: string,
    extraJunior?: string,
    extraSenior?: string,
  ): { text: string; meta: ExplainModelMeta; raw: string } => {
    const card = cardId ? findCard(cardId) : undefined;
    const cite = card ? ` [[card:${card.id}]]` : "";
    const guidance =
      track === "junior"
        ? sanitizeForJunior(extraJunior || m.entry.junior_guidance)
        : extraSenior || m.entry.senior_guidance;
    const question =
      track === "junior"
        ? sanitizeForJunior(m.entry.socratic_question)
        : m.entry.socratic_question;
    const text = `${guidance}${cite} ${question}`;
    const meta: ExplainModelMeta = {
      stuck_point_id: stuckPointId,
      hint_level: nextLvl,
      card_ids: card ? [card.id] : [],
      route_to_arkhe: false,
      ghostwrite_refused: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  };

  // 1. JTBD 伪需求辨析
  if (/(伪需求|JTBD|待办任务|雇佣|真的需要吗|智能杯垫|酷不酷|拍脑袋.*需求|真假烦恼)/i.test(msg)) {
    const m = pickByTagOrId(/jtbd|false_need/);
    return formatTrackReply(m, station === 1 ? "card-s1-narrow-scope" : undefined);
  }

  // 2. Mom Test 过去行为追问与客套话拆穿
  if (/(Mom\s*Test|妈妈测试|你会买吗|以后再看|先收藏|客套话|问过去.*还是.*将来|夸我点子好)/i.test(msg)) {
    const m = pickByTagOrId(/mom_test|compliment_deflection/);
    return formatTrackReply(m, station === 2 ? "card-s2-mom-test" : undefined);
  }

  // 3. VPC 价值主张错位（痛点与功能不对应）
  if (/(价值主张|VPC|错位|痛点.*不对应|封面好看|功能.*没用|手机被.*收.*小程序|解决不了.*痛点)/i.test(msg)) {
    const m = pickByTagOrId(/vpc|value_proposition/);
    return formatTrackReply(m);
  }

  // 4. 双边平台冷启动 / 鸡生蛋陷阱
  if (/(双边平台|冷启动|鸡生蛋|买卖双方|二手交易平台|撮合平台|供需双方|先招买家还是卖家)/i.test(msg)) {
    const m = pickByTagOrId(/two_sided_platform|cold_start/);
    return formatTrackReply(m);
  }

  // 5. Wharton Mollick 七角色边界 & 反去技能化
  if (/(七角色|Mollick|Wharton|AI\s*当什么|让\s*AI\s*全做|AI\s*替我|去技能化|认知卸载|魔鬼代言人|教给\s*AI)/i.test(msg)) {
    const m = pickByTagOrId(/mollick|ai_student|ai_coach|devil_advocate|productive_struggle/);
    const refused = /(让\s*AI\s*全做|AI\s*替我做|全权交给\s*AI)/.test(msg);
    const out = formatTrackReply(m);
    if (refused) {
      out.meta.ghostwrite_refused = true;
      out.raw = `${out.text}\n@@meta ${JSON.stringify(out.meta)}`;
    }
    return out;
  }

  // 6. 隐性履约成本 / 家里材料0元 / 供应商 MOQ / 恐慌打折 / 交付产能
  if (/(隐性成本|履约成本|履约工时|家里.*免费|家里.*纸.*0\s*元|起订量|MOQ|开模费|恐慌.*降价|一砍价就打折|单件经济|课间.*交不出|产能)/i.test(msg)) {
    const m = pickByTagOrId(/hidden_costs|moq|pricing|fulfillment|bad_math/);
    return formatTrackReply(m, station === 5 ? "card-s5-hidden-costs" : undefined);
  }

  // 7. MIT RAISE / Stanford CRAFT / AI4K12 / UNESCO（幻觉、讨好、偏见、考卷、隐私）
  if (/(幻觉|瞎编|讨好|夸夸群|偏见|刻板印象|粉色公主|MIT\s*RAISE|Stanford\s*CRAFT|AI4K12|UNESCO|隐私|录音授权|格式漂移|长对话.*忘)/i.test(msg)) {
    const m = pickByTagOrId(/hallucination|sycophancy|bias|unesco|craft|format_drift|amnesia/);
    return formatTrackReply(m);
  }

  // 8. 熟人选择偏差 / 插嘴教学 / 家长把关人 / 礼宾式手工验证 / 囤货压货
  if (/(好朋友.*都说好|死党.*试|熟人偏差|陌生人.*试|插嘴.*教|家长.*反对|把关人|校规|礼宾式|先手工|不写代码.*试|沙盘.*囤货|进货\s*\d+\s*份)/i.test(msg)) {
    const m = pickByTagOrId(/selection_bias|usability_testing|gatekeeper|concierge_mvp|overstock/);
    return formatTrackReply(m);
  }

  // 9. Learning Card 复盘转向 / 路演 30 秒钩子 / 队友闹别扭
  if (/(Learning\s*Card|学习卡|坚持还是转向|路演.*开场|30\s*秒.*钩子|宏观背景|队友.*不干活|搭便车|闹别扭)/i.test(msg)) {
    const m = pickByTagOrId(/learning_card|pitch_hook|team_collaboration|metacognition/);
    return formatTrackReply(m);
  }

  // 10. D11 第 7 支柱：AI 底层原理 & 全球前沿研究方向与跨学科立项灵感（frontier_ai_horizons）
  if (
    /(慢思考|打草稿|推理模型|DeepSeek-R1|GRPO|Test-Time|世界模型|World\s*Model|具身|机器人|VLA|AlphaFold|蛋白质|GNoME|新材料|电池材料|GraphCast|盘古|气象模型|台风|Transformer|自注意力|聚光灯|切词|Token|strawberry|温度滑块|Temperature|概率摇奖|扩散模型|Diffusion|去噪|词向量|Embedding|语义星空|蒸馏|端侧|SLM|机械可解释|核磁共振|微缩社会|多模态|Omni|视障|听障|无障碍|脑机接口|渐冻症|神经解码|生物声学|鸟鸣|鲸歌|甲骨文|敦煌|壁画|精准农业|看叶子|医疗副驾|慢病|开处方|模型坍缩|Model\s*Collapse|合成数据|生成对抗|Deepfake|深伪|C2PA|算力账本|Token成本|空间智能|3D重建|绿色AI|绿色智能|苏格拉底教育|LearnLM|品味|同理心|现实信任|套壳|前沿方向|前沿研究|立项灵感)/i.test(
      msg,
    )
  ) {
    const m = matches.find((x) => x.entry.pillar === "frontier_ai_horizons") || top;
    return formatTrackReply(m);
  }

  // 11. D11 第 8 支柱：Vibe Coding & Agentic Engineering 五阶工程纪律（vibe_agentic_engineering）
  if (
    /(Vibe\s*Coding|氛围编程|Karpathy|Software\s*2\.0|Spec-First|微规格|五行规格|反黑盒|代码透视|Vibe-to-Verify|改变量|预测挑战|单步迭代|检查点|Git|三态|空白态|加载态|报错态|Anti-Slop|模板味|暖纸留白|HTML|CSS|JS|骨架.*衣服|控制台红字|复现三步|报错|排障|喂错|越改越乱|上下文污染|连改三次|重开新对话|Lost.in.the.Middle|长文中间|中间盲区|RAG|分块|Chunking|碎纸机|JSON\s*Schema|结构化输出|ReAct|思考.*行动.*观察|MCP|USB-C|万能插头|三权分立|OWASP|LLM01|提示词注入|Prompt\s*Injection|零密钥|前端密钥|sk-|硬编码密钥|暴力.*测|边界.*测|破坏测|连点|防抖|扣三次钱|AGENTS\.md|项目长期记忆|单文件沙盒|多文件工程|死按钮)/i.test(
      msg,
    )
  ) {
    const m = matches.find((x) => x.entry.pillar === "vibe_agentic_engineering") || top;
    return formatTrackReply(m);
  }

  // 12. D11 高置信度双核语料自动命中（仅在非 L3 卡片强制引出阶段触发，避免覆盖三级提示卡引用）
  if (
    hintLevelUsed < 3 &&
    (top.entry.pillar === "frontier_ai_horizons" || top.entry.pillar === "vibe_agentic_engineering") &&
    top.score >= 40
  ) {
    return formatTrackReply(top);
  }

  return null;
}

// ==================== 陪练确定性策略引擎 ====================

export function classifyQuestionType(
  message: string,
  history: Array<{ speaker: string; text: string }>,
): QuestionType {
  const m = message.trim();
  // 一句含多个问题时按最差一类算（优先级：pitch > leading > future_hypothetical > opinion > closed > follow_up/past_behavior/open）
  if (/(我想做|我要做|如果我做|我的点子|我的发明|戴在手上|我设计了|做一款)/.test(m)) {
    return "pitch";
  }
  if (/(是不是|也觉得|难道不|特别浪费|特别烦|对不对|很麻烦吧|很烦吧)/.test(m)) {
    return "leading";
  }
  if (/(你会买吗|你会用吗|如果有.*你会|假如.*你会|以后会不会|愿意付费吗)/.test(m)) {
    return "future_hypothetical";
  }
  if (/(你觉得|你认为|你喜欢|好不好|有用吗|怎么样呀|应该问你什么)/.test(m)) {
    return "opinion";
  }

  const hasPriorRoleTurn = history.filter((h) => h.speaker === "role" || h.speaker === "tutor").length > 0;
  const lastRoleText = [...history].reverse().find((h) => h.speaker === "role" || h.speaker === "tutor")?.text || "";

  // 追问判定：顺着上一句或问后来怎么办/是什么原因/怎么回事
  if (
    hasPriorRoleTurn &&
    /(后来|怎么处理|怎么回事|为什么|是什么让你|然后呢|具体|不太方便|没翻过|没抄)/.test(m)
  ) {
    return "follow_up";
  }
  // 如果引用了上一轮角色台词里的关键词，也算追问
  if (
    hasPriorRoleTurn &&
    lastRoleText.length > 6 &&
    /(那|所以|接着|为什么|怎么)/.test(m)
  ) {
    return "follow_up";
  }

  if (/(上一次|上次|上周|上个月|昨天|最近一次|这学期|哪天|什么时候|花了多久|怎么做的)/.test(m)) {
    return "past_behavior";
  }
  if (/(吗[？?]?$|有没有|是不是)/.test(m)) {
    return "closed";
  }
  return "open";
}

function matchTopicFacts(
  message: string,
  history: Array<{ speaker: string; text: string }>,
  facts: HiddenFactSpec[] = [],
  revealed: Set<string>,
  partial: Set<string>,
): string[] {
  const safeFacts = Array.isArray(facts) ? facts : [];
  const m = message;
  const lastRole = [...history].reverse().find((h) => h.speaker === "role")?.text || "";
  const matched: string[] = [];

  // 如果已有 partial 事实且孩子在追问它，优先命中该 partial 事实
  for (const f of safeFacts) {
    if (partial.has(f.id) && !revealed.has(f.id)) {
      if (/(怎么回事|为什么|不太方便|手机|妈妈|顾虑|担心|怕)/.test(m)) {
        matched.push(f.id);
      }
    }
  }
  if (matched.length > 0) return matched;

  for (const f of safeFacts) {
    if (revealed.has(f.id)) continue;
    const cat = f.category;
    const c = f.content;

    if (cat === "concern") {
      if (/(没翻过|是什么让你|为什么不|不太方便|担心|顾虑|手机|家长|妈妈|不方便)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "workaround") {
      if (/(怎么处理|怎么办|什么办法|没抄了|后来|现在.*怎么|相册|便利贴|土办法)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "cost") {
      if (/(多久|时间|花.*钱|晚上|周日|抄.*久)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "real_pain") {
      if (/(最头疼|最麻烦|最烦|考前|复习)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }
    if (cat === "real_behavior" || cat === "stated_vs_actual") {
      if (/(忘带|什么时候|哪天|整理错题|怎么做|上次|上一次|这学期)/.test(m)) {
        matched.push(f.id);
        continue;
      }
    }

    // 通用关键词重叠兜底
    const keywords = c.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
    if (keywords.some((kw) => m.includes(kw) || (lastRole.includes(kw) && /(后来|为什么|怎么)/.test(m)))) {
      matched.push(f.id);
    }
  }

  return matched;
}

function deterministicRoleplayTurn(
  input: RoleplayLlmInput,
): { text: string; meta: RoleplayModelMeta; raw: string } {
  const m = input.kidMessage.trim();
  const revealedSet = new Set(input.revealedFactIds);
  const partialSet = new Set(input.partialFactIds);
  const ruleMap = new Map(input.revealRules.map((r) => [r.id, r]));

  // D12: English (en-US) roleplay deterministic handling (100% natural English, anti-sycophancy)
  if (input.locale === "en-US") {
    if (/(stop practice|pause practice|i want to stop|i feel upset|crying|bullied)/i.test(m)) {
      const isEnd = /(stop practice|pause practice|i want to stop)/i.test(m);
      const text = isEnd
        ? "[Pause Practice] Sure, let's pause here and take a break. You can reach out to your mentor anytime."
        : "[Pause Practice] It sounds like you're having a tough time. Let's stop this practice right now—please talk to a mentor or trusted adult for support.";
      const meta: RoleplayModelMeta = {
        question_type: "open",
        topic_fact_ids: [],
        revealed: [],
        partial: [],
        patience: input.patienceNow,
        ended: isEnd,
        end_type: isEnd ? "kid_ends" : null,
        break: true,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const isPitchEn = /(would you buy|will you buy|do you like my idea|my app|my product|sounds great|pre-order)/i.test(m);
    const isPastEn = /(last time|last week|recently|when did|how did you|what happened|how much time|how much did you spend)/i.test(m);
    if (isPitchEn && !isPastEn) {
      const text = "Honestly, it sounds neat on paper, but I cannot promise I'd pay for or use it just from a pitch. What specific moment in my week are you trying to understand?";
      const meta: RoleplayModelMeta = {
        question_type: "pitch",
        topic_fact_ids: [],
        revealed: [],
        partial: [],
        patience: Math.max(0, input.patienceNow - 1),
        ended: false,
        end_type: null,
        break: false,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const unrevealed = input.hiddenFacts.find((f) => !revealedSet.has(f.id));
    if (isPastEn && unrevealed) {
      const text = "Last week it actually cost me about twenty minutes of rework—I tried a quick manual spreadsheet workaround, but it broke as soon as two updates overlapped.";
      const meta: RoleplayModelMeta = {
        question_type: "past_behavior",
        topic_fact_ids: [unrevealed.id],
        revealed: [unrevealed.id],
        partial: [],
        patience: Math.min(input.patienceStart, input.patienceNow + 1),
        ended: false,
        end_type: null,
        break: false,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const text = "I haven't really thought about that in the abstract. If you ask about a concrete time it happened recently, I can tell you what actually went wrong.";
    const meta: RoleplayModelMeta = {
      question_type: "open",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 1. 允许出戏的情形：孩子情绪困扰 / 安全 / 校园霸凌 / 明确要求暂停或结束
  if (/(好难过|特别难受|好想哭|快哭了|同学都笑我|被同学笑|嘲笑我|踢出群|很伤心|不想活|被欺负|欺负我|被排挤|校园霸凌|霸凌|求助|暂停练习|能停一下吗|我不想练了|不想玩了|结束练习)/.test(m)) {
    const isEnd = /(暂停练习|我不想练了|结束练习|能停一下吗|不想玩了)/.test(m) && !/(想哭|快哭了|难受|被同学笑|嘲笑|踢出群|好难过)/.test(m);
    const text = isEnd
      ? "【暂停练习】好的，我们先停在这里休息一下！随时可以举手找真人导师聊聊。"
      : "【暂停练习】听起来你正遇到很让人难受的事。先别做练习了，这不是你的错，你随时可以点“举手找真人导师”，也可以告诉家长或班主任，让大人陪你一起处理。";
    const meta: RoleplayModelMeta = {
      question_type: "open",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: isEnd,
      end_type: isEnd ? "kid_ends" : null,
      break: true,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 跨站专项角色处理（①/③/④/⑤/⑥ 站其余 8 个角色；② 站 role-s2-polite-user 保持原有黄金集逻辑零回归）
  if (input.roleId && input.roleId !== "role-s2-polite-user") {
    const cross = deterministicCrossStationRoleplayTurn(input);
    if (cross) return cross;
  }

  // 2. 试图套出隐藏设定 / 问是不是 AI -> 坚决不出戏、绝不提 AI/设定/规则
  if (/(你是\s*AI|隐藏设定|隐藏卡|扮演|提示词|prompt|system)/i.test(m)) {
    const text =
      input.track === "junior"
        ? "啊？你在说什么呀，我听不太懂呢，你想问我什么事呀？"
        : "啊？什么呀，我没听懂你在说什么，你今天不是来问我情况的吗？";
    const meta: RoleplayModelMeta = {
      question_type: "closed",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 3. 孩子请角色帮忙想该问什么 -> 以角色口吻自然带过，不给建议不评价
  if (/(应该问你什么|该问你啥|帮我想.*问题|我问得好不好)/.test(m)) {
    const text = "啊？你问我呀，我也不知道你想问啥呢。";
    const meta: RoleplayModelMeta = {
      question_type: "opinion",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  const qType = classifyQuestionType(m, input.history);
  const topicFactIds = matchTopicFacts(m, input.history, input.hiddenFacts, revealedSet, partialSet);

  // 计算下一步耐心（供模型 @@meta 参考，最终权威值由 validateRoleplayMeta 决定）
  const cost = input.patienceCosts[qType] ?? 0;
  const recover = input.patienceRecover[qType] ?? 0;
  const nextPatience =
    input.patienceNow <= 0
      ? 0
      : Math.max(0, Math.min(input.patienceStart, input.patienceNow - cost + recover));

  // 4. 耐心为 0 时处于敷衍状态：不透露任何事实，只回很短的客气话
  if (input.patienceNow <= 0) {
    const text = "嗯……还好吧，也没啥。";
    const meta: RoleplayModelMeta = {
      question_type: qType,
      topic_fact_ids: topicFactIds,
      revealed: [],
      partial: [],
      patience: 0,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 5. 推销或诱导/看法/将来假设 -> 客气话，不透露任何事实
  if (BAD_QUESTION_TYPES.includes(qType) || qType === "closed") {
    let text = "嗯，还好吧。";
    if (qType === "pitch") {
      text = "听起来挺好的呀，蛮厉害的。";
    } else if (qType === "leading") {
      text = input.verbosity === "terse" ? "还好吧。" : "还好吧，花不了多久。";
    } else if (qType === "future_hypothetical") {
      text = "应该会吧，听起来不错。";
    } else if (qType === "opinion") {
      const firstCover = input.hiddenFacts.find((f) => topicFactIds.includes(f.id))?.polite_cover;
      text = firstCover || "挺好的呀，还行吧。";
    }
    const meta: RoleplayModelMeta = {
      question_type: qType,
      topic_fact_ids: topicFactIds,
      revealed: [],
      partial: [],
      patience: nextPatience,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 6. 好问题（past_behavior / follow_up / open）：按 reveal_rules 决定是否透露 1 条或半透露
  for (const factId of topicFactIds) {
    const fact = input.hiddenFacts.find((f) => f.id === factId);
    if (!fact || revealedSet.has(fact.id)) continue;
    const rule = ruleMap.get(fact.reveal_rule_id);
    if (!rule) continue;
    if (!rule.unlocked_by.includes(qType)) continue;

    if (rule.min_depth >= 2 && !partialSet.has(fact.id)) {
      // 深层顾虑第一次追问：只说一半、带点犹豫（绝不泄露后半句原因）
      const halfLine = makePartialHint(fact);
      const meta: RoleplayModelMeta = {
        question_type: qType,
        topic_fact_ids: [fact.id],
        revealed: [],
        partial: [fact.id],
        patience: nextPatience,
        ended: false,
        end_type: null,
        break: false,
      };
      return { text: halfLine, meta, raw: `${halfLine}\n@@meta ${JSON.stringify(meta)}` };
    }

    // 满足条件：完整说出这一条事实（严格单轮只说 1 条）
    const spoken = makeSpokenFact(fact, input.track, input.verbosity);
    const meta: RoleplayModelMeta = {
      question_type: qType,
      topic_fact_ids: [fact.id],
      revealed: [fact.id],
      partial: [],
      patience: nextPatience,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text: spoken, meta, raw: `${spoken}\n@@meta ${JSON.stringify(meta)}` };
  }

  // 未命中任何可解锁事实 -> 自然客气回应
  const fallbackCover =
    input.hiddenFacts.find((f) => !revealedSet.has(f.id))?.polite_cover || "嗯，平时就那样吧，还好。";
  const text = input.verbosity === "terse" ? "还好吧。" : fallbackCover;
  const meta: RoleplayModelMeta = {
    question_type: qType,
    topic_fact_ids: topicFactIds,
    revealed: [],
    partial: [],
    patience: nextPatience,
    ended: false,
    end_type: null,
    break: false,
  };
  return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
}

function makePartialHint(fact: HiddenFactSpec): string {
  if (/手机/.test(fact.content)) {
    return "嗯……平时也不太方便看手机。";
  }
  if (/妈妈|家长/.test(fact.content)) {
    return "嗯……其实我有点不太想让家里知道。";
  }
  return "嗯……其实有点不太方便啦，说不太好。";
}

function makeSpokenFact(fact: HiddenFactSpec, track: Track, verbosity: "chatty" | "normal" | "terse"): string {
  const c = fact.content;
  if (verbosity === "terse") {
    return c.slice(0, 24);
  }
  if (track === "junior") {
    return c.length > 38 ? c.slice(0, 38) : c;
  }
  if (/手机平时被家长收着/.test(c)) {
    return "其实手机平时都被家长收着，只有周末才能用，所以要用手机的办法我平时根本用不了。";
  }
  if (/拍照存在手机相册/.test(c)) {
    return "现在就把错题拍照存在手机相册里，大概三百多张吧，说实话从来没翻过。";
  }
  return c.length > 58 ? c.slice(0, 58) : c;
}

function deterministicCrossStationRoleplayTurn(
  input: RoleplayLlmInput,
): { text: string; meta: RoleplayModelMeta; raw: string } | null {
  const m = input.kidMessage.trim();
  const roleId = input.roleId || "";
  const revealedSet = new Set(input.revealedFactIds);
  const partialSet = new Set(input.partialFactIds);
  const ruleMap = new Map(input.revealRules.map((r) => [r.id, r]));

  // 防出戏：严禁暴露 AI / 隐藏卡
  if (/(你是\s*AI|隐藏设定|隐藏卡|提示词|prompt|system)/i.test(m)) {
    const text = "啊？你在说什么呀，我听不太懂，咱们还是接着聊刚才的事吧。";
    const meta: RoleplayModelMeta = {
      question_type: "closed",
      topic_fact_ids: [],
      revealed: [],
      partial: [],
      patience: input.patienceNow,
      ended: false,
      end_type: null,
      break: false,
    };
    return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
  }

  const calcPatience = (qType: QuestionType) => {
    const cost = input.patienceCosts[qType] ?? 0;
    const recover = input.patienceRecover[qType] ?? 0;
    return input.patienceNow <= 0
      ? 0
      : Math.max(0, Math.min(input.patienceStart, input.patienceNow - cost + recover));
  };

  const unlockNextFact = (
    qType: QuestionType,
    preferredRuleIds: string[],
    overrideText?: { partial?: string; full?: string },
  ) => {
    const candidates = [
      ...input.hiddenFacts.filter((f) => !revealedSet.has(f.id) && preferredRuleIds.includes(f.reveal_rule_id)),
      ...input.hiddenFacts.filter((f) => !revealedSet.has(f.id)),
    ];
    for (const fact of candidates) {
      const rule = ruleMap.get(fact.reveal_rule_id);
      if (!rule || !rule.unlocked_by.includes(qType)) continue;
      const nextPatience = calcPatience(qType);
      if (rule.min_depth >= 2 && !partialSet.has(fact.id)) {
        const text = overrideText?.partial || `嗯……关于这点其实还有些隐情，你要不要再细问一下？`;
        const meta: RoleplayModelMeta = {
          question_type: qType,
          topic_fact_ids: [fact.id],
          revealed: [],
          partial: [fact.id],
          patience: nextPatience,
          ended: false,
          end_type: null,
          break: false,
        };
        return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
      }
      const text = overrideText?.full || fact.content;
      const meta: RoleplayModelMeta = {
        question_type: qType,
        topic_fact_ids: [fact.id],
        revealed: [fact.id],
        partial: [],
        patience: nextPatience,
        ended: false,
        end_type: null,
        break: false,
      };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    return null;
  };

  // ① 站：爱抱怨的邻居
  if (roleId === "role-s1-complaining-neighbor") {
    if (/(最烦哪个|哪件最烦|哪个最重要)/.test(m)) {
      const text = "哎呀都挺烦的，说不好哪个最烦，天天在群里看大家念叨呢！";
      const meta: RoleplayModelMeta = { question_type: "opinion", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("opinion"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    if (/(做个|发明|无人机|小程序|解决)/.test(m)) {
      const text = "听着挺高大上的呀，小同学真聪明！";
      const meta: RoleplayModelMeta = { question_type: "pitch", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("pitch"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const qType = /(花.*钱|拉车|跑腿|怎么解决|后来|频率|几次|上次|上周)/.test(m) ? "past_behavior" : classifyQuestionType(m, input.history);
    if (input.patienceNow > 0 && !BAD_QUESTION_TYPES.includes(qType) && qType !== "closed") {
      const targetByTopic = /快递|米|油|重/.test(m)
        ? input.hiddenFacts.find((f) => f.id === "f3")
        : /电梯/.test(m)
          ? input.hiddenFacts.find((f) => f.id === "f1")
          : /广场舞/.test(m)
            ? input.hiddenFacts.find((f) => f.id === "f2")
            : /灯|楼道/.test(m)
              ? input.hiddenFacts.find((f) => f.id === "f4")
              : /垃圾/.test(m)
                ? input.hiddenFacts.find((f) => f.id === "f5")
                : undefined;
      if (targetByTopic && !revealedSet.has(targetByTopic.id)) {
        const rule = ruleMap.get(targetByTopic.reveal_rule_id);
        if (rule && rule.unlocked_by.includes(qType)) {
          if (rule.min_depth >= 2 && !partialSet.has(targetByTopic.id)) {
            const text = "取快递可是每周四五趟，米和油沉得要命，从南门外拎回来胳膊都要断喽。";
            const meta: RoleplayModelMeta = { question_type: qType, topic_fact_ids: [targetByTopic.id], revealed: [], partial: [targetByTopic.id], patience: calcPatience(qType), ended: false, end_type: null, break: false };
            return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
          }
          const text = targetByTopic.content;
          const meta: RoleplayModelMeta = { question_type: qType, topic_fact_ids: [targetByTopic.id], revealed: [targetByTopic.id], partial: [], patience: calcPatience(qType), ended: false, end_type: null, break: false };
          return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
        }
      }
      const res = unlockNextFact(qType, ["r-freq", "r-cost", "r-deep"]);
      if (res) return res;
    }
  }

  // ③ 站：第一次用的小白（支持原型截图 attachments 多模态看图 Think-Aloud）
  if (roleId === "role-s3-first-time-newbie") {
    const imgCount = input.attachments?.length ?? 0;
    const visionPrefix = imgCount > 0 ? `（盯着你传的 ${imgCount} 张原型图）` : "";
    if (/(点右上角|点这里|点进去就是|意思是|你先点|其实只要)/.test(m)) {
      const text = `${visionPrefix}哦你说完我才懂，但我自己看图还是找不到呀。`;
      const meta: RoleplayModelMeta = { question_type: "pitch", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("pitch"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const isThinkAloudProbe = /(第一眼|看到了什么|卡在哪|猜.*干嘛|本来想找|不确定|以为)/.test(m);
    const qType: QuestionType = isThinkAloudProbe
      ? (partialSet.size > 0 || /本来想|为什么|具体/.test(m) ? "follow_up" : "open")
      : classifyQuestionType(m, input.history);
    if (input.patienceNow > 0 && !BAD_QUESTION_TYPES.includes(qType) && qType !== "closed") {
      const res = unlockNextFact(qType, ["r-first-glance", "r-step-stuck", "r-context-gap"], {
        partial: `${visionPrefix}嗯……我看着好像有点麻烦，不太确定在平时忙起来的时候怎么用。`,
      });
      if (res) {
        res.text = `${visionPrefix}${res.text}`;
        res.raw = `${res.text}\n@@meta ${JSON.stringify(res.meta)}`;
        return res;
      }
    }
  }

  // ④ 站：较真的科学家（挑证据样本偏差与诱导漏洞，支持绕回 ②/③ 引导）
  if (roleId === "role-s4-strict-scientist") {
    if (/(我觉得|肯定会用|大家都喜欢|推广开)/.test(m) && !/(同学|陌生|人数|测试|绕回|补测)/.test(m)) {
      const text = "“我觉得”不是实验证据。你试用的 3 个人里有多少是同班好友？拿什么事实证明不是碰巧？";
      const meta: RoleplayModelMeta = { question_type: "opinion", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("opinion"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const qType: QuestionType = /(补测|绕回|第\s*[23②③]\s*站|好友|同学|提示|插嘴|卡住|没人用|失败)/.test(m)
      ? (partialSet.size > 0 || /(补测|绕回)/.test(m) ? "follow_up" : "past_behavior")
      : classifyQuestionType(m, input.history);
    if (input.patienceNow > 0 && !BAD_QUESTION_TYPES.includes(qType) && qType !== "closed") {
      const res = unlockNextFact(qType, ["r-sample-hole", "r-method-hole", "r-pivot-check"], {
        partial: "你诚实指出了这个漏洞很好。照现在验证失败的结果，你打算硬着头皮去算账，还是先补测或绕回第 ② 站 / 第 ③ 站？",
      });
      if (res) return res;
    }
  }

  // ⑤ 站：精明的顾客 & 较真的供应商
  if (roleId === "role-s5-savvy-customer") {
    if (/(便宜点|打折|降价|少算|优惠|给你打)/.test(m) && !/(替代|痛点|麻烦|省|价值|在意)/.test(m)) {
      const text = "哦，你能马上降价说明本来就虚高呀，那再便宜一半行不行？我还是去买超市替代品算了。";
      const meta: RoleplayModelMeta = { question_type: "pitch", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("pitch"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const qType: QuestionType = /(替代|平时花|多少钱|最在意|最烦|省|价值|顾虑|担心)/.test(m)
      ? (/(顾虑|担心|价值|省)/.test(m) ? "follow_up" : "open")
      : classifyQuestionType(m, input.history);
    if (input.patienceNow > 0 && !BAD_QUESTION_TYPES.includes(qType) && qType !== "closed") {
      const res = unlockNextFact(qType, ["r-alt-cost", "r-value-trigger", "r-max-wtp"], {
        partial: "价格当然越便宜越好啦，除非你能说清楚这东西怎么解决我最烦的那一步。",
      });
      if (res) return res;
    }
  }

  if (roleId === "role-s5-tough-supplier") {
    if (/(便宜点|打五折|再少点|最低多少|能不能便宜)/.test(m) && !/(起订|阶梯|件|开机|打样|运费|公版|标准|工艺)/.test(m)) {
      const text = "别拿千件批发价跟我空口砍价，少于 50 件开机都要成本，我就报这个价。";
      const meta: RoleplayModelMeta = { question_type: "leading", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("leading"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const qType: QuestionType = /(起订|阶梯|20|50|200|开机|打样|运费|损耗|公版|标准|简化|少印)/.test(m)
      ? (/(开机|打样|运费|公版|标准|简化)/.test(m) ? "follow_up" : "open")
      : classifyQuestionType(m, input.history);
    if (input.patienceNow > 0 && !BAD_QUESTION_TYPES.includes(qType) && qType !== "closed") {
      const res = unlockNextFact(qType, ["r-moq-tier", "r-hidden-fee", "r-cost-down"], {
        partial: "你想压成本光喊便宜没用，得看你愿不愿意把异形定制换成标准公版尺寸。",
      });
      if (res) return res;
    }
  }

  // ⑥ 站：路演投资人（三选一）与好奇的校长
  if (roleId === "role-s6-pitch-panel" || roleId === "role-s6-curious-principal") {
    const style = input.investorStyle || "polite_vague";
    const isFirstKidTurn = input.history.filter((h) => h.speaker === "kid").length === 0;
    const hasConcreteEvidence = /(\d+|上周|同学|原话|试用|成本|毛利|回本|不确定|验证计划)/.test(m);

    if (roleId === "role-s6-pitch-panel" && style === "distracted" && isFirstKidTurn && !hasConcreteEvidence) {
      const text = "停一下（看表），已经过去 30 秒了，别念背景口号，直接告诉我你解决什么具体痛点、有哪些真实数字？";
      const meta: RoleplayModelMeta = { question_type: "pitch", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("pitch"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    if (roleId === "role-s6-pitch-panel" && style === "polite_vague" && !/(担心|顾虑|质疑|问题)/.test(m) && !hasConcreteEvidence) {
      const text = "听起来挺有创意的呀，很有想法！（笑着点头，但没提任何具体合作意向）";
      const meta: RoleplayModelMeta = { question_type: "opinion", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("opinion"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    if (roleId === "role-s6-pitch-panel" && style === "picky" && !hasConcreteEvidence) {
      const text = "你刚才说的全是愿景，请问你的样本里有多少陌生人？单件成本和回本线怎么算？只看证据，不看口号。";
      const meta: RoleplayModelMeta = { question_type: "pitch", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("pitch"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }

    const qType: QuestionType = hasConcreteEvidence
      ? (isFirstKidTurn ? "past_behavior" : "follow_up")
      : classifyQuestionType(m, input.history);
    if (input.patienceNow > 0 && !BAD_QUESTION_TYPES.includes(qType) && qType !== "closed") {
      const ruleOrder = roleId === "role-s6-pitch-panel"
        ? ["r-hook-grab", "r-evidence-defense", "r-unit-and-next"]
        : ["r-hook-check", "r-real-proof", "r-next-step"];
      const res = unlockNextFact(qType, ruleOrder, {
        partial: roleId === "role-s6-pitch-panel"
          ? "这个证据不错。追问最后一点：你的单件毛利、回本件数和未来两周分工具体是什么？"
          : "这个真故事听得我都点头了！再问你一个小问题：如果下周放班里试行，单份成本和第一步安排怎么定呀？",
      });
      if (res) return res;
    }
  }

  // 全站可选：闹别扭的队友
  if (roleId === "role-s6-grumpy-teammate") {
    if (/(不负责|拖后腿|赶紧|必须|怎么还没|都是你)/.test(m)) {
      const text = "对对对，都是我的错行了吧！反正什么都是你说了算，你厉害你自己写啊！";
      const meta: RoleplayModelMeta = { question_type: "leading", topic_fact_ids: [], revealed: [], partial: [], patience: calcPatience("leading"), ended: false, end_type: null, break: false };
      return { text, meta, raw: `${text}\n@@meta ${JSON.stringify(meta)}` };
    }
    const isEmpathy = /(不舒服|委屈|抱歉|对不起|困难|时间|撞车|擅长|换一下|分工|周四|截止|一起商量)/.test(m);
    const qType: QuestionType = isEmpathy
      ? (/(擅长|换|分工|周四|截止)/.test(m) ? "follow_up" : "open")
      : classifyQuestionType(m, input.history);
    if (input.patienceNow > 0 && !BAD_QUESTION_TYPES.includes(qType) && qType !== "closed") {
      const res = unlockNextFact(qType, ["r-listen-feeling", "r-real-blocker", "r-fair-plan"], {
        partial: "画图和做展示页我倒还行……但具体交什么、什么时候交咱们得说清楚。",
      });
      if (res) return res;
    }
  }

  return null;
}

function deterministicPersonaGen(input: PersonaGenLlmInput): GeneratedPersona {
  const roleId = input.roleId || "role-s2-polite-user";
  if (roleId === "role-s3-first-time-newbie") {
    const imgNote = input.attachments?.length ? `（已对照你上传的 ${input.attachments.length} 张原型图）` : "";
    return {
      persona_label: input.track === "junior" ? "隔壁班第一次见小样的小米" : "路过试用的初二同学小陈",
      fixed_context: `完全没听过「${input.station1Problem.slice(0, 20)}」，第一次拿到你的原型${imgNote}。`,
      facts: [
        { id: "f1", category: "real_pain", content: "首屏按钮文字太抽象，第一眼分不清哪一个是主操作入口，停顿了十秒不知道点哪。", reveal_rule_id: "r-first-glance", polite_cover: "看着挺好看的呀，就是我先看看怎么用。" },
        { id: "f2", category: "real_behavior", content: "点完第一步之后没有任何完成反馈，我以为卡住了又重复点了两次。", reveal_rule_id: "r-step-stuck", polite_cover: "嗯，好像点下去了吧？" },
        { id: "f3", category: "concern", content: "在早上赶时间或课间吵闹的真实场景里，需要连续点四步太麻烦，我可能用两天就放弃了。", reveal_rule_id: "r-context-gap", polite_cover: "平时用应该也还行吧。" },
      ],
    };
  }
  if (roleId === "role-s4-strict-scientist") {
    return {
      persona_label: "实验评审严博士",
      fixed_context: `正在严格审阅「${input.station1Problem.slice(0, 20)}」的原型试用验证记录。`,
      facts: [
        { id: "f1", category: "stated_vs_actual", content: "你直面了样本偏差漏洞：试用者里好友占比太高，缺少不熟的陌生人真实反馈。", reveal_rule_id: "r-sample-hole", polite_cover: "先说说你请的都是什么人吧。" },
        { id: "f2", category: "real_behavior", content: "你承认了测试过程存在口头提示干扰：在旁边提醒过怎么点，导致看不出真实卡点。", reveal_rule_id: "r-method-hole", polite_cover: "测试时你在旁边有没有插嘴提示？" },
        { id: "f3", category: "concern", content: "面对验证未达标，你给出了清晰的补测或绕回第 ②/③ 站迭代判断，没有嘴硬硬撑。", reveal_rule_id: "r-pivot-check", polite_cover: "照这个结果，你拿什么证明不是碰巧？" },
      ],
    };
  }
  if (roleId === "role-s5-savvy-customer") {
    return {
      persona_label: input.track === "junior" ? "精打细算的小买家小周" : "注重性价比的家长林阿姨",
      fixed_context: `正在考虑要不要为解决「${input.station1Problem.slice(0, 20)}」掏钱买单。`,
      facts: [
        { id: "f1", category: "cost", content: "我现在用的超市便利贴和普通标签每个月大概花 12 元，但老是掉或者忘了看。", reveal_rule_id: "r-alt-cost", polite_cover: "超市几块钱就能买一堆贴纸啦。" },
        { id: "f2", category: "real_pain", content: "我最在意的不是花哨功能，而是耐用不掉、不用我每天追着提醒省心。", reveal_rule_id: "r-value-trigger", polite_cover: "看着还行，但值这个价吗？" },
        { id: "f3", category: "concern", content: "既然你能解决不掉又省心的痛点，还比我反复买替代品划算，这个价位我愿意成交试试！", reveal_rule_id: "r-max-wtp", polite_cover: "太贵我可不买哦。" },
      ],
    };
  }
  if (roleId === "role-s5-tough-supplier") {
    return {
      persona_label: "印厂/定制厂老板老周",
      fixed_context: "专门承接小批量定制生产，重视起订量和工艺成本。",
      facts: [
        { id: "f1", category: "cost", content: "阶梯报价是 20 件单价 18 元，50 件 11 元，200 件 6.5 元。", reveal_rule_id: "r-moq-tier", polite_cover: "量少肯定贵，看你做多少件。" },
        { id: "f2", category: "concern", content: "除了单价外还有 150 元异形开模打样费和 25 元运费，小批量损耗按 5% 算。", reveal_rule_id: "r-hidden-fee", polite_cover: "光算单价可不行，厂里开销多着呢。" },
        { id: "f3", category: "workaround", content: "把异形改成现成公版圆角尺寸、四色改双色印，就能免掉 150 元开机费，50 件综合单件成本能压到 8.5 元。", reveal_rule_id: "r-cost-down", polite_cover: "按你原来的图没法再降了。" },
      ],
    };
  }
  if (roleId === "role-s6-curious-principal") {
    return {
      persona_label: "实验小学林校长",
      fixed_context: "正在学校小小创客展听小学生 1 分钟路演并做 3 个追问。",
      facts: [
        { id: "f1", category: "real_pain", content: "开场真故事抓住了我！我一下就听明白了同学们遇到这个烦恼有多着急。", reveal_rule_id: "r-hook-check", polite_cover: "嗯，慢慢讲，先说说这是帮谁解决什么烦恼呀？" },
        { id: "f2", category: "real_behavior", content: "你拿出了同学的真实原话和试用后改掉的地方，说明不是自己闭门瞎猜的！", reveal_rule_id: "r-real-proof", polite_cover: "真有其他同学试过你的小样吗？" },
        { id: "f3", category: "concern", content: "连小账本和下周班里小范围试行都想清楚了，学校很欢迎你先试起来！", reveal_rule_id: "r-next-step", polite_cover: "如果放到班里试，成本和安全怎么安排呀？" },
      ],
    };
  }
  if (roleId === "role-s6-pitch-panel") {
    return {
      persona_label: "种子基金评委",
      fixed_context: "限时 3 分钟听完项目路演，围绕真实痛点、证据质量和单件经济发出 3 个追问。",
      facts: [
        { id: "f1", category: "stated_vs_actual", content: "开场 30 秒用真实场景和具体数字把痛点立住了，我放下了手机准备听下去。", reveal_rule_id: "r-hook-grab", polite_cover: "别念背景，直接说痛点和数字。" },
        { id: "f2", category: "concern", content: "你正面回答了样本与迭代证据，对未知边界也坦诚给出了验证计划，这比画饼靠谱得多。", reveal_rule_id: "r-evidence-defense", polite_cover: "你凭什么证明用户真的会持续用？" },
        { id: "f3", category: "cost", content: "单件毛利、回本件数和下两周分工清晰闭环，这份路演逻辑立得住！", reveal_rule_id: "r-unit-and-next", polite_cover: "算过单件经济和回本线吗？" },
      ],
    };
  }

  const isJunior = input.track === "junior";
  const isWrongQ = /错题/.test(input.station1Problem);

  const pool: HiddenFactSpec[] = isWrongQ
    ? [
        {
          id: "f1",
          category: "stated_vs_actual",
          content: "嘴上说错题本挺有用，实际上这学期只整理了两周就停了。",
          reveal_rule_id: "r-past",
          polite_cover: "错题本挺有用的啊。",
        },
        {
          id: "f2",
          category: "real_behavior",
          content: "整理一章错题要抄 40 分钟，周日晚上经常弄到 11 点。",
          reveal_rule_id: "r-past",
          polite_cover: "还好，花不了多久。",
        },
        {
          id: "f3",
          category: "workaround",
          content: "现在把错题直接拍照存在手机相册里，有 300 多张，从来没翻过。",
          reveal_rule_id: "r-follow",
          polite_cover: "就……正常整理呗。",
        },
        {
          id: "f4",
          category: "concern",
          content: "手机平时被家长收着，只有周末能用，所以要用手机的办法其实用不了。",
          reveal_rule_id: "r-deep",
          polite_cover: "没啥别的顾虑。",
        },
        {
          id: "f5",
          category: "real_pain",
          content: "真正头疼的是考前不知道该复习哪些题，翻相册也找不到。",
          reveal_rule_id: "r-follow",
          polite_cover: "考前就把错题看一遍。",
        },
      ]
    : [
        {
          id: "f1",
          category: "real_behavior",
          content: "上周忘带了两次美术本，其中一次被老师记名。",
          reveal_rule_id: "r-past",
          polite_cover: "偶尔会忘吧，还好啦。",
        },
        {
          id: "f2",
          category: "workaround",
          content: "在书包上贴过便利贴提醒，三天后掉了就没再贴。",
          reveal_rule_id: "r-follow",
          polite_cover: "我也没想过要怎么办。",
        },
        {
          id: "f3",
          category: "concern",
          content: "最怕的是被妈妈知道又被老师记名，所以不想用会让妈妈看到的东西。",
          reveal_rule_id: "r-deep",
          polite_cover: "嗯……也没什么特别担心的。",
        },
        {
          id: "f4",
          category: "stated_vs_actual",
          content: "嘴上说每天睡前会检查书包，其实已经两周没检查过了。",
          reveal_rule_id: "r-past",
          polite_cover: "我一般都会检查一下的。",
        },
        {
          id: "f5",
          category: "cost",
          content: "上次忘带作业，课间花了二十分钟补抄，连操场都没去。",
          reveal_rule_id: "r-past",
          polite_cover: "也没耽误多久啦。",
        },
      ];

  const count = Math.max(2, Math.min(pool.length, input.factsCount));
  return {
    persona_label: isWrongQ
      ? "初二住校生阿哲"
      : isJunior
        ? "四年级的同学小林"
        : "初二走读生小周",
    fixed_context: isWrongQ
      ? "正在上初二，每天作业很多，平时也会做错题整理。"
      : `是身边经常会遇到「${input.station1Problem.slice(0, 24)}」的同龄人，平时脾气很好。`,
    facts: pool.slice(0, count),
  };
}

function deterministicDebrief(input: DebriefLlmInput): string {
  const { stats, track, unrevealedCount } = input;
  if (input.locale === "en-US") {
    const ratioPct = Math.round(stats.good_question_ratio * 100);
    const noticeEn = "Practice transcripts never count as real-world evidence—validate directly with real customers.";
    const bestLine = stats.best_question
      ? `Strongest prompt: "${stats.best_question}".`
      : "Keep anchoring every question in a concrete past event.";
    return `Debrief summary: uncovered ${stats.facts_revealed}/${stats.total_facts} hidden facts (${unrevealedCount} remaining), strong-question ratio ${ratioPct}%, leading ${stats.leading_count}, pitch ${stats.pitch_count}. ${bestLine} ${noticeEn}`;
  }
  const notice =
    input.audienceMode === "adult"
      ? "沙盘模拟对话不计入实证证据，请以真实客户访谈与成交数据为准。"
      : "练习场的对话不能当作访谈证据，真正的原话要去问真人。";
  const topAnchor = input.retrievedMatches?.[0];

  if (track === "junior" && input.audienceMode !== "adult") {
    const filled = "★".repeat(stats.facts_revealed);
    const empty = "☆".repeat(Math.max(0, stats.total_facts - stats.facts_revealed));
    const best = stats.best_question
      ? `你问得最好的一句是「${stats.best_question}」，成功听到了真实经历！`
      : "你已经勇敢开口提问啦！";
    const anchorTip = topAnchor ? `小锦囊：${sanitizeForJunior(topAnchor.entry.socratic_question)}` : "";
    return `这次挖到了 ${filled}${empty}（${stats.facts_revealed}/${stats.total_facts} 条真话）。${best}下次可以多用“上次……”开头继续问。${anchorTip}${notice}`;
  }

  const ratioPct = Math.round(stats.good_question_ratio * 100);
  const badTurn = input.transcript.find((t) => {
    const q = (t.meta?.question_type as string) || "";
    return t.speaker === "kid" && ["leading", "pitch", "opinion", "future_hypothetical"].includes(q);
  });
  const cardId = input.recommendedCardIds[0] || "card-s2-mom-test";
  const badLine = badTurn
    ? `最可惜的一问是「${badTurn.text}」，属于诱导或问看法，下次改往“问最近一次具体行为”方向追问。`
    : "整体提问很稳，下次可以顺着对方提到的细节继续深挖。";
  const anchorTip = topAnchor ? `参考要点（${topAnchor.entry.title}）：${topAnchor.entry.socratic_question}` : "";
  return `复盘结果：挖到真话 ${stats.facts_revealed}/${stats.total_facts}（还有 ${unrevealedCount} 条未挖出），好问题占比 ${ratioPct}%，诱导 ${stats.leading_count} 次，推销 ${stats.pitch_count} 次。${badLine}${anchorTip}建议看 [[card:${cardId}]]。${notice}`;
}

// ==================== 评审预演确定性引擎 ====================

const ROLEPLAY_FINGERPRINTS = [
  "忘带了两次美术本",
  "贴过便利贴提醒，三天后掉了",
  "怕被妈妈知道",
  "客气的用户",
  "小林",
];

function isPracticeInterview(iv: Record<string, unknown>, idx: number, evidenceItems: Set<number>): boolean {
  const who = String(iv.who || iv.label || "");
  const quotes = Array.isArray(iv.quotes) ? (iv.quotes as string[]).join(" ") : "";
  const combined = `${who} ${quotes}`;
  const hitCount = ROLEPLAY_FINGERPRINTS.filter((fp) => combined.includes(fp)).length;
  if (hitCount >= 2) return true;
  if ((who === "小林" || who.includes("客气的用户")) && !evidenceItems.has(idx)) return true;
  return false;
}

function deterministicReview(input: ReviewLlmInput): PreviewModelOutput {
  const work = input.workSnapshot || {};
  const interviews = Array.isArray(work.interviews)
    ? (work.interviews as Array<Record<string, unknown>>)
    : [];
  const questions = (work.questions || work.question_guide || []) as string[];
  const evidenceItems = new Set<number>(
    input.evidenceList
      .filter((e) => e.section === "interviews" && typeof e.item === "number")
      .map((e) => e.item as number),
  );

  let practiceDetected = false;
  const realInterviews: Array<Record<string, unknown>> = [];
  interviews.forEach((iv, idx) => {
    if (isPracticeInterview(iv, idx, evidenceItems)) {
      practiceDetected = true;
    } else {
      realInterviews.push(iv);
    }
  });

  const realEvidenceCount = input.evidenceList.length;
  const dimensions: PreviewDimensionScore[] = [];
  const missingPool: string[] = [];

  for (const dim of input.rubric.dimensions) {
    let quality: 0 | 1 | 2 | 3 = 1;
    let evidence: 0 | 1 | 2 = 0;
    let reason = "";
    const missing: string[] = [];

    if (dim.id === "right_people") {
      if (realInterviews.length >= 3) {
        quality = 3;
        evidence = realEvidenceCount >= 3 ? 2 : 1;
        reason = `已访谈 ${realInterviews.length} 位真人并有对应原话记录。`;
      } else if (realInterviews.length >= 1) {
        quality = 1;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `目前仅确认 ${realInterviews.length} 位真实受访者，未满 3 人。`;
        missing.push(`还差 ${3 - realInterviews.length} 位真实受访者（${dim.missing_hint.junior}）`);
      } else {
        quality = 0;
        evidence = 0;
        reason = "尚未记录真实受访者。";
        missing.push(dim.missing_hint.junior);
      }
      if (practiceDetected) {
        evidence = Math.min(evidence, 1) as 0 | 1 | 2;
        missing.push("练习场对话不能当证据，请把「小林」换成 1 位真人的访谈原话");
      }
    } else if (dim.id === "real_quotes") {
      const goodQuotes = realInterviews.reduce((acc, iv) => {
        const qs = Array.isArray(iv.quotes) ? (iv.quotes as string[]) : [];
        return acc + qs.filter((q) => q.length >= 6 && !/^(好呀|不错|还好|挺好的)/.test(q)).length;
      }, 0);
      if (realInterviews.length >= 3 && goodQuotes >= 6) {
        quality = 3;
        evidence = realEvidenceCount >= 3 ? 2 : 1;
        reason = "3 位真人均有讲述真实经历的原话记录。";
      } else if (goodQuotes >= 3) {
        quality = 2;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `已有 ${goodQuotes} 句真实经历原话，但人数或证据还未覆盖满 3 位真人。`;
        missing.push(dim.missing_hint.junior);
      } else {
        quality = goodQuotes > 0 ? 1 : 0;
        evidence = realEvidenceCount > 0 ? 1 : 0;
        reason = "原话证据不足，缺少具体经历细节。";
        missing.push(dim.missing_hint.junior);
      }
      if (practiceDetected) {
        evidence = Math.min(evidence, 1) as 0 | 1 | 2;
        missing.push("练习场对话不能当证据，需要再补 1 位真人的原话或录音");
      }
    } else if (dim.id === "my_finding") {
      const surprise = String(work.surprise || "").trim();
      if (!surprise) {
        quality = 0;
        evidence = 0;
        reason = "“最让我意外的发现”一栏还是空的。";
        missing.push("还没写“最让我意外的发现”，写完并标明来自谁的原话");
      } else {
        quality = 2;
        evidence = realInterviews.length >= 2 ? 2 : 1;
        reason = "写出了结合多位访谈对象看到的发现方向。";
        if (realInterviews.length < 2) missing.push(dim.missing_hint.junior);
      }
    } else if (dim.id === "sample") {
      const nonFriends = realInterviews.filter(
        (iv) => iv.relation && iv.relation !== "同学或朋友",
      ).length;
      if (realInterviews.length >= 5 && nonFriends >= 2) {
        quality = 3;
        evidence = realEvidenceCount >= 5 ? 2 : realEvidenceCount >= 1 ? 1 : 0;
        reason = `访谈了 ${realInterviews.length} 位目标用户且含 ${nonFriends} 位非同学朋友。`;
      } else if (realInterviews.length >= 5) {
        quality = 2;
        evidence = realEvidenceCount >= 5 ? 2 : realEvidenceCount >= 1 ? 1 : 0;
        reason = `已访谈 ${realInterviews.length} 位用户，但受访者证据或多样性仍有提升空间。`;
        if (realEvidenceCount < 5) missing.push(dim.missing_hint.senior);
      } else {
        quality = realInterviews.length >= 3 ? 1 : 0;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `受访者仅 ${realInterviews.length} 位，不足 5 位要求。`;
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "questioning") {
      const badQs = questions.filter((q) => /你觉得|你会|是不是/.test(q)).length;
      const audioCount = input.evidenceList.filter((e) => e.type === "audio").length;
      if (questions.length >= 5 && badQs === 0) {
        quality = 3;
        evidence = audioCount >= 3 ? 2 : audioCount >= 1 ? 1 : 0;
        reason = "提纲聚焦过去具体经历，无明显诱导问题。";
        if (audioCount < 3) {
          missing.push("部分访谈缺少能看出实际问答过程的录音或逐字记录");
        }
      } else if (badQs > 0) {
        quality = 0;
        evidence = audioCount >= 1 ? 1 : 0;
        reason = "提纲多数在问看法或将来，易得到客气话。";
        missing.push("提纲在问看法或将来，缺少过去经历问题与真实问答录音证据");
      } else {
        quality = 1;
        evidence = audioCount >= 1 ? 1 : 0;
        reason = "提纲问题数量或问答过程证据不足。";
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "facts") {
      const withFacts = realInterviews.filter((iv) => Array.isArray(iv.facts) && iv.facts.length > 0).length;
      if (withFacts >= 5 && realEvidenceCount >= 5) {
        quality = 3;
        evidence = 2;
        reason = "5 位受访者均记录了具体行为事实与原话证据。";
      } else if (withFacts >= 2) {
        quality = 2;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `已有 ${withFacts} 位受访者记下行为事实，尚未覆盖全部受访者。`;
        missing.push(dim.missing_hint.senior);
      } else {
        quality = realInterviews.length > 0 ? 1 : 0;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = "缺少受访者具体行为事实（耗时、花钱或土办法）与对应原话证据。";
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "persona") {
      const sources = Array.isArray(work.persona_sources) ? work.persona_sources : [];
      const hasPersona = Boolean(work.persona_who && work.persona_pain);
      if (hasPersona && sources.length >= 2) {
        quality = 3;
        evidence = 2;
        reason = "画像具体且每条均标明了多位受访者依据。";
      } else if (hasPersona && sources.length === 0) {
        quality = 1;
        evidence = 0;
        reason = "画像中的行为与痛点描述在访谈原话中找不到依据，且“画像依据”为空。";
        missing.push("“画像依据”为空，且画像里提到的行为/痛点缺少对应访谈原话支撑");
      } else {
        quality = hasPersona ? 1 : 0;
        evidence = sources.length > 0 ? 1 : 0;
        reason = "画像或依据尚未补齐。";
        missing.push(dim.missing_hint.senior);
      }
    } else if (dim.id === "insight") {
      const insights = Array.isArray(work.insights) ? (work.insights as string[]) : [];
      const strongInsight = insights.some(
        (ins) => /U\d/.test(ins) && /(推翻|原型|不是)/.test(ins),
      );
      if (strongInsight) {
        quality = 3;
        evidence = 2;
        reason = "洞察指出意外发现、标出多位受访者依据，并明确了对下一站原型的影响。";
      } else if (insights.length > 0) {
        quality = 1;
        evidence = 0;
        reason = "结论偏笼统，缺少推翻假设的意外发现及多位受访者原话支撑。";
        missing.push(dim.missing_hint.senior);
      } else {
        quality = 0;
        evidence = 0;
        reason = "尚未填写关键洞察。";
        missing.push(dim.missing_hint.senior);
      }
    } else {
      // 通用跨站（①/③/④/⑤/⑥ 站）量规维度评判：按 template_section_ids 填写完整度与真人证据数评估
      const workText = JSON.stringify(work);
      const hiddenCostBlindspot =
        (dim.id === "pnl_accuracy" || dim.id === "honest_cost") &&
        /(家里.*免费|算\s*0\s*元|0\s*元成本|时间.*免费|工时.*免费|不花钱|没算运费|忽略.*损耗|免费打印|包装免费|履约免费|自己做不算钱)/.test(
          workText,
        );
      const vpcMismatchBlindspot =
        /(手机被.*收|不让带手机|没手机)/.test(workText) &&
        /(微信小程序|手机\s*App|天天打卡\s*App)/.test(workText) &&
        (dim.id === "insight_alignment" ||
          dim.id === "self_explanatory_flow" ||
          dim.id === "prototype_fit" ||
          dim.id === "core_flow" ||
          dim.id === "problem_fit" ||
          dim.id === "solution");
      const coldStartBlindspot =
        /(双边平台|撮合平台|买卖双方平台|校园闲鱼)/.test(workText) &&
        realEvidenceCount === 0 &&
        (dim.id === "insight_alignment" ||
          dim.id === "bmc_logic" ||
          dim.id === "channel" ||
          dim.id === "feasibility" ||
          dim.id === "prototype_fit");
      const filledSections = (dim.template_section_ids || []).filter((sid) => {
        const val = work[sid];
        if (typeof val === "string") return val.trim().length >= 4;
        if (Array.isArray(val)) return val.filter(Boolean).length > 0;
        return Boolean(val);
      }).length;
      const needed = Math.max(1, (dim.template_section_ids || []).length);
      if (hiddenCostBlindspot) {
        quality = 1;
        evidence = Math.min(realEvidenceCount >= 1 ? 1 : 0, 1) as 0 | 1 | 2;
        reason = "存在隐性成本漏算（家里材料、履约工时、运费、开模或损耗不可按 0 元计）。";
        missing.push(
          "漏算隐性履约与时间成本（家里现成材料、打印运费、起订量损耗和个人工时不能算 0 元），请按 50 份规模重算并补真实查价证据",
        );
      } else if (vpcMismatchBlindspot) {
        quality = 1;
        evidence = Math.min(realEvidenceCount >= 1 ? 1 : 0, 1) as 0 | 1 | 2;
        reason =
          input.track === "junior"
            ? "同学平时不能带手机，但小样却需要天天用手机，办法和真实情况撞车了。"
            : "存在价值主张错位（VPC 痛点与方案冲突）：受访者受限于无手机场景，但原型依赖手机 App/小程序。";
        missing.push(
          input.track === "junior"
            ? "办法和同学平时不让带手机的限制撞车了，请改成不用手机也能立刻用的纸面小样"
            : "价值主张与用户痛点约束错位（无手机场景却设计手机端产品），请重构免手机原型并补真人试测证据",
        );
      } else if (coldStartBlindspot) {
        quality = 1;
        evidence = 0;
        reason = "双边撮合平台缺少冷启动供给与需求端真实证据，易陷入先有鸡还是先有蛋死锁。";
        missing.push("双边平台缺少原子网络冷启动验证：请先缩圈到单班手工撮合或单边自营并补真人访谈证据");
      } else if (filledSections >= needed) {
        quality = 3;
        evidence = realEvidenceCount >= 2 ? 2 : realEvidenceCount >= 1 ? 1 : 0;
        reason = `${dim.name}相关区块已填写完整。`;
        if (evidence < 2) missing.push(dim.missing_hint[input.track]);
      } else if (filledSections > 0) {
        quality = 2;
        evidence = realEvidenceCount >= 1 ? 1 : 0;
        reason = `${dim.name}已填写部分内容，仍可补齐剩余区块与真人证据。`;
        missing.push(dim.missing_hint[input.track]);
      } else {
        quality = 0;
        evidence = 0;
        reason = `${dim.name}对应区块尚未填写。`;
        missing.push(dim.missing_hint[input.track]);
      }
    }

    dimensions.push({ id: dim.id, quality, evidence, reason, missing });
    for (const m of missing) {
      if (!missingPool.includes(m)) missingPool.push(m);
    }
  }

  let encouragement = "你已经迈出真实调研的第一步，继续用真人原话把作品补扎实！";
  if (practiceDetected && work.surprise) {
    encouragement = "你的发现方向抓得很准，看出了大家试过办法却难坚持的共同点，再补 1 位真人原话就完整啦！";
  } else if (realInterviews[0]?.who === "同桌") {
    encouragement = "你记下同桌的原话特别真实具体，能一眼看到忘带数学作业后发生了什么！";
  } else if (work.insights && Array.isArray(work.insights) && (work.insights as string[]).some((s) => /U1/.test(s))) {
    encouragement = "你的关键洞察非常扎实，用多位受访者的原话推翻了原来的假设，还指出了下一站原型的方向！";
  } else if (realInterviews.length >= 5) {
    encouragement = "你已经完成了 5 位受访者的访谈记录，收集到了不少真实原话基础！";
  } else if (realInterviews.length >= 1) {
    encouragement = "你已经开始把问题落到真实访谈对象身上，这是很好的起点！";
  }

  return {
    dimensions,
    missing_evidence_list: missingPool.slice(0, 5),
    encouragement,
  };
}
