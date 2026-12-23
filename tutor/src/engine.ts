import fs from "node:fs";
import path from "node:path";
import {
  CARD_CITATION_PATTERN,
  FORBIDDEN_EVIDENCE,
  GOOD_QUESTION_TYPES,
  applyReceiptEvidenceCap,
  audienceModeToTrack,
  computeRubricTotal,
  computeStuckScore,
  normalizeAudienceMode,
  normalizeLocale,
  stripForbiddenEvidence,
  validateRoleplayMeta,
  type AudienceMode,
  type ClassroomVoiceMode,
  type ClassroomVoiceRequest,
  type ClassroomVoiceResponse,
  type ExplainClientMeta,
  type ExplainRequest,
  type ExplainSseEvent,
  type HealthResponse,
  type PreviewJuniorResponse,
  type PreviewRequest,
  type PreviewResponse,
  type PreviewSeniorResponse,
  type QuestionType,
  type RolePublicProfileView,
  type RoleStanceConfig,
  type RoleplayClientMeta,
  type RoleplayDebriefStats,
  type RoleplayDifficulty,
  type RoleplayEndRequest,
  type RoleplayEndResponse,
  type RoleplayEndType,
  type RoleplaySseEvent,
  type RoleplayStartRequest,
  type RoleplayStartResponse,
  type RoleplayTurnRequest,
  type StanceLevel,
  type StanceTimelinePoint,
  type StationNumber,
  type SupportedLocale,
  type Track,
  type TrackOrAudienceMode,
  type TranscribeResponse,
  type TutorErrorCode,
} from "../../contracts/tutor-api.js";
import type { RuntimeConfig } from "./config.js";
import { D6ModuleService } from "./d6-modules.js";
import { adjudicateRoleplayStance } from "./d6-stance.js";
import {
  BUILTIN_D3_ROLES,
  getBuiltinHints,
  getBuiltinRubric,
  getRolePatchPromptId,
  normalizeRoleId,
  resolveInvestorStyle,
  type InvestorStyle,
} from "./stations.js";
import {
  KnowledgeRetriever,
  formatAnchorsForSystemPrompt,
} from "./knowledge-retriever.js";
import {
  LlmGateway,
  stripMetaLeak,
  type CardSummaryItem,
  type HiddenFactSpec,
  type HintStuckPoint,
  type RevealRuleSpec,
} from "./llm.js";
import {
  PocketBaseClient,
  escapePbFilter,
  type PbEvidence,
  type PbProject,
  type PbRubricScore,
  type PbStation,
  type PbSubmission,
  type PbTutorSession,
  type PbUser,
} from "./pb.js";
import type { PromptStore } from "./prompts.js";

export class TutorHttpError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: TutorErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

interface TrackStationSpec {
  station: StationNumber;
  name: string;
  next_deliverable_hint: string;
  expected_minutes: number;
  template_id: string;
  rubric_id: string;
  hints_id: string;
  role_ids: string[];
  recommended_roleplay_difficulty: RoleplayDifficulty;
}

interface TrackConfigFile {
  track: Track;
  review_display: {
    mode: "missing_evidence_only" | "ai_estimate";
    show_numeric_score: boolean;
    show_upgrade_hint: boolean;
  };
  arkhe_integration: {
    route_button_enabled: boolean;
    button_label: string;
  };
  stations: TrackStationSpec[];
}

interface RoleCardPayload {
  id: string;
  name: string;
  station: number;
  public_profile: {
    display_name_template: string;
    avatar: string;
    one_liner: string;
    context_source?: string;
    fixed_context?: string;
    opening_line: string;
    kid_goal: string;
  };
  hidden_card: {
    mode: "generated" | "fixed";
    generation_spec?: {
      prompt_id: string;
      required_categories: string[];
      facts_count: number;
    };
    facts?: HiddenFactSpec[];
  };
  reveal_rules: RevealRuleSpec[];
  patience: {
    start: number;
    costs: Partial<Record<QuestionType, number>>;
    recover: Partial<Record<QuestionType, number>>;
    at_zero: string;
  };
  difficulty_levels: Array<{
    level: RoleplayDifficulty;
    label: string;
    max_turns: number;
    patience_start: number;
    verbosity: "chatty" | "normal" | "terse";
    coach_nudges: boolean;
    facts_count: number;
  }>;
  track_overrides?: Partial<
    Record<
      Track,
      {
        public_profile?: Partial<RoleCardPayload["public_profile"]>;
        difficulty_levels?: RoleCardPayload["difficulty_levels"];
      }
    >
  >;
  end_conditions: Array<{ type: RoleplayEndType; message: string }>;
  debrief: {
    junior_style: string;
    senior_style: string;
    next_step_card_ids: string[];
  };
  stance?: RoleStanceConfig;
}

export const STATION_GOALS: Record<StationNumber, string> = {
  1: "发现身边真实存在且值得解决的问题",
  2: "去找真正有这个烦恼的人，用问过去具体经历的方式听到真话，提炼原来没想到的发现",
  3: "把想法做成能看能试的原型",
  4: "请真实用户试用原型，记录反馈并决定改什么",
  5: "算清成本、定价和可持续模式",
  6: "用真实证据清晰讲完你的项目故事",
};

const CATEGORY_RULE_MAP = {
  real_behavior: "r-past",
  stated_vs_actual: "r-past",
  cost: "r-past",
  workaround: "r-follow",
  real_pain: "r-follow",
  concern: "r-deep",
};

export function buildAudienceLocaleDirective(
  locale: SupportedLocale,
  audienceMode: AudienceMode,
): string {
  const lines: string[] = [];
  if (locale === "en-US") {
    lines.push("## Language Directive (en-US)");
    lines.push(
      "Respond 100% in natural, idiomatic English for all coaching, Socratic prompts, roleplay dialogue, debriefs, and rubric feedback. Never mix Chinese characters into your response.",
    );
  }
  if (audienceMode === "adult") {
    lines.push(locale === "en-US" ? "## Audience Mode: Adult Builder Studio" : "## 模式与语气约束：成人工作坊（Adult Builder Studio）");
    lines.push(
      locale === "en-US"
        ? "Adopt a peer independent product and business coach tone. Never address the user as a child or student. Focus on real customer validation, willingness-to-pay, unit economics, cashflow/ROI, stop-loss boundaries, rapid prototyping, and delivery."
        : "采用平视的独立产品与商业教练语气：严禁使用“小朋友/同学/孩子/小创客”等少儿称呼；直接聚焦真实客户验证、付费意愿、单位经济与现金流/ROI、止损边界、快速原型与上线交付。",
    );
  } else if (audienceMode === "track_a") {
    if (locale === "en-US") {
      lines.push("## Audience Mode: Track A (Ages 9-11 Explorer)");
      lines.push("Use warm, plain, concrete everyday English without business or AI acronyms.");
    }
  } else if (audienceMode === "track_b") {
    if (locale === "en-US") {
      lines.push("## Audience Mode: Track B (Ages 12-15 Builder)");
      lines.push("Use clear, structured independent-builder English focused on evidence and iterative engineering.");
    }
  }
  return lines.join("\n");
}

export class TutorEngine {
  private readonly trackConfigs: Record<Track, TrackConfigFile>;
  public readonly d6: D6ModuleService;
  public readonly retriever: KnowledgeRetriever;

  constructor(
    private readonly cfg: RuntimeConfig,
    public readonly pb: PocketBaseClient,
    public readonly prompts: PromptStore,
    public readonly llm: LlmGateway,
  ) {
    this.d6 = new D6ModuleService(pb, prompts, llm, cfg);
    this.retriever = new KnowledgeRetriever(cfg.corpusPath);
    this.trackConfigs = {
      junior: JSON.parse(
        fs.readFileSync(path.join(cfg.tracksDir, "track-junior.json"), "utf-8"),
      ) as TrackConfigFile,
      senior: JSON.parse(
        fs.readFileSync(path.join(cfg.tracksDir, "track-senior.json"), "utf-8"),
      ) as TrackConfigFile,
    };
  }

  getTrackConfig(track: Track): TrackConfigFile {
    return this.trackConfigs[track] || this.trackConfigs.junior;
  }

  resolveClassroomVoiceMode(): ClassroomVoiceMode {
    const raw = String(process.env.CLASSROOM_VOICE_MODE || "").trim().toLowerCase();
    if (raw === "off") return "off";
    if (raw === "opt_in_server") return "opt_in_server";
    if (raw === "browser_speech") return "browser_speech";
    if (String(process.env.CLASSROOM_VOICE_ENDPOINT || "").trim()) {
      return "opt_in_server";
    }
    return "browser_speech";
  }

  async getHealth(): Promise<HealthResponse> {
    const [pbOk, llmStatus] = await Promise.all([
      this.pb.isHealthy(),
      this.llm.checkHealth(),
    ]);
    return {
      status: pbOk && llmStatus === "up" ? "ok" : "degraded",
      version: "0.2.0",
      pocketbase: pbOk ? "up" : "down",
      litellm: llmStatus,
      capabilities: {
        text: true,
        vision: true,
        asr: true,
        tts: false,
        classroom_voice: this.resolveClassroomVoiceMode(),
        deeptutor_dual_loop: true,
        openmaic_classroom: true,
        explain_code: true,
        sketch_to_layout: true,
        learning_progress: true,
      },
      prompts_loaded: this.prompts.loadedSummary(),
    };
  }

  async handleClassroomVoice(
    user: PbUser,
    req: ClassroomVoiceRequest & { card_id?: string },
  ): Promise<ClassroomVoiceResponse> {
    if (!req || typeof req !== "object") {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
    }
    if (req.card_id) {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        "知识卡严禁使用语音朗读；互动课堂语音仅限显式自愿开启的课堂场景",
      );
    }
    if (req.opt_in !== true) {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        "互动课堂语音必须由学习者显式自愿开启（opt_in 必须为 true）",
      );
    }
    const sessionId = String(req.session_id || "").trim();
    const text = String(req.text || "").trim();
    const speakerRole = String(req.speaker_role || "host").trim().slice(0, 40) || "host";
    if (!sessionId) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 session_id");
    }
    if (!text || text.length > 1200) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "课堂语音文本不能为空且不得超过 1200 字");
    }

    const locale = this.resolveLocale(user, req.locale);
    const mode = this.resolveClassroomVoiceMode();
    const speechPlan = {
      text,
      lang: locale,
      rate: speakerRole === "challenger" ? 1.05 : 1.0,
      pitch: 1.0,
      ...(typeof req.voice_id === "string" && req.voice_id.trim()
        ? { voice_id: req.voice_id.trim().slice(0, 64) }
        : {}),
    };

    if (mode === "off") {
      return {
        ok: false,
        mode: "off",
        opt_in_verified: true,
        card_tts_disabled: true,
        session_id: sessionId,
        speaker_role: speakerRole,
        locale,
        fallback_reason:
          locale === "en-US"
            ? "Classroom voice is disabled by server configuration (CLASSROOM_VOICE_MODE=off)."
            : "服务端配置已关闭互动课堂语音（CLASSROOM_VOICE_MODE=off）。",
      };
    }

    const serverEndpoint = String(process.env.CLASSROOM_VOICE_ENDPOINT || "").trim();
    if (mode === "opt_in_server" && serverEndpoint) {
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        const voiceApiKey = String(process.env.CLASSROOM_VOICE_API_KEY || "").trim();
        if (voiceApiKey) headers.Authorization = `Bearer ${voiceApiKey}`;
        const resp = await fetch(serverEndpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            session_id: sessionId,
            speaker_role: speakerRole,
            text,
            locale,
            voice_id: speechPlan.voice_id,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer());
          return {
            ok: true,
            mode: "opt_in_server",
            opt_in_verified: true,
            card_tts_disabled: true,
            session_id: sessionId,
            speaker_role: speakerRole,
            locale,
            speech_plan: speechPlan,
            audio_base64: buf.toString("base64"),
            mime_type: String(resp.headers.get("content-type") || "audio/mpeg"),
          };
        }
      } catch {
        // 服务端合成不可用时平滑退回浏览器本地朗读计划
      }
      return {
        ok: true,
        mode: "browser_speech",
        opt_in_verified: true,
        card_tts_disabled: true,
        session_id: sessionId,
        speaker_role: speakerRole,
        locale,
        speech_plan: speechPlan,
        fallback_reason:
          locale === "en-US"
            ? "Server classroom voice endpoint unavailable; fell back to opt-in browser speech synthesis."
            : "服务端课堂语音接口暂不可用，已自动退回浏览器本地自愿语音合成。",
      };
    }

    return {
      ok: true,
      mode: "browser_speech",
      opt_in_verified: true,
      card_tts_disabled: true,
      session_id: sessionId,
      speaker_role: speakerRole,
      locale,
      speech_plan: speechPlan,
    };
  }

  private assertOwnership(user: PbUser, ownerId: string, label: string): void {
    if ((user.role === "kid" || user.role === "adult" || user.role === "parent") && ownerId !== user.id) {
      throw new TutorHttpError(403, "FORBIDDEN", `无权访问他人的${label}`);
    }
  }

  private assertStaff(user: PbUser): void {
    if (user.role !== "mentor" && user.role !== "admin") {
      throw new TutorHttpError(403, "FORBIDDEN", "仅真人导师或管理员可访问导师台接口");
    }
  }

  private resolveUserTrack(user: PbUser, reqAudienceMode?: TrackOrAudienceMode): Track {
    if (reqAudienceMode) return audienceModeToTrack(reqAudienceMode);
    if (user.role === "adult") return "senior";
    return audienceModeToTrack(user.track);
  }

  private resolveAudienceMode(user: PbUser, reqAudienceMode?: TrackOrAudienceMode): AudienceMode {
    if (reqAudienceMode) return normalizeAudienceMode(reqAudienceMode);
    if (user.role === "adult") return "adult";
    return normalizeAudienceMode(user.track);
  }

  private resolveLocale(user: PbUser, reqLocale?: SupportedLocale): SupportedLocale {
    return normalizeLocale(reqLocale || user.locale);
  }

  private async loadPublishedCards(station: StationNumber, track: Track): Promise<CardSummaryItem[]> {
    const items = await this.pb.getPublishedContent("card", station, track);
    return items.map((it) => {
      const p = it.payload as Record<string, unknown>;
      return {
        id: it.content_id,
        title: String(p.title || it.title),
        summary: String(p.summary || it.summary),
        do_it: p.do_it as CardSummaryItem["do_it"],
        check_it: p.check_it as CardSummaryItem["check_it"],
        stuck_point_ids: (p.stuck_point_ids as string[]) || [],
        key_points: (p.key_points as string[]) || [],
      };
    });
  }

  private async loadPublishedHints(
    station: StationNumber,
    track: Track,
  ): Promise<{ id: string; stuck_points: HintStuckPoint[] }> {
    const items = await this.pb.getPublishedContent("hints", station, track);
    if (!items.length) {
      const builtin = getBuiltinHints(station, track);
      if (builtin) return builtin;
      throw new TutorHttpError(
        409,
        "CONTENT_NOT_PUBLISHED",
        `第 ${station} 站（${track}）提示阶梯尚未发布`,
      );
    }
    const payload = items[0].payload as { id: string; stuck_points: HintStuckPoint[] };
    return payload;
  }

  // ==================== 讲解模式 POST /api/tutor/explain ====================

  async handleExplain(
    user: PbUser,
    req: ExplainRequest & { proactive?: boolean },
    emit: (ev: ExplainSseEvent) => void,
  ): Promise<void> {
    if (!req.project_id || !req.station || (!req.message && !req.proactive)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id、station 或 message");
    }

    const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
    if (!project) {
      throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    }
    this.assertOwnership(user, project.owner, "项目");

    const track = this.resolveUserTrack(user, req.audience_mode);
    const audienceMode = this.resolveAudienceMode(user, req.audience_mode);
    const locale = this.resolveLocale(user, req.locale);
    const trackCfg = this.getTrackConfig(track);
    const arkheEnabled = trackCfg.arkhe_integration.route_button_enabled;

    // 并行拉取：已发布卡片、提示阶梯、当前站进度、当前最新作品
    const [cards, hints, stationRows] = await Promise.all([
      this.loadPublishedCards(req.station, track),
      this.loadPublishedHints(req.station, track),
      this.pb.listRecords<PbStation>("stations", {
        filter: `project = "${escapePbFilter(project.id)}" && station = ${req.station}`,
        perPage: 1,
      }),
    ]);
    const stationRec = stationRows[0] ?? null;

    let workSnapshot: Record<string, unknown> = {};
    if (req.submission_id) {
      const sub = await this.pb.getRecord<PbSubmission>("submissions", req.submission_id);
      if (!sub) throw new TutorHttpError(404, "NOT_FOUND", "作品版本不存在");
      this.assertOwnership(user, sub.owner, "作品");
      workSnapshot = sub.content || {};
    } else if (stationRec) {
      const subs = await this.pb.listRecords<PbSubmission>("submissions", {
        filter: `station = "${escapePbFilter(stationRec.id)}"`,
        sort: "-version",
        perPage: 1,
      });
      if (subs[0]) workSnapshot = subs[0].content || {};
    }

    // 读取或新建 tutor_sessions
    let session: PbTutorSession;
    const promptTpl = this.prompts.get("prompt-explain");
    if (req.session_id) {
      const existing = await this.pb.getRecord<PbTutorSession>("tutor_sessions", req.session_id);
      if (!existing) throw new TutorHttpError(404, "NOT_FOUND", "会话不存在");
      this.assertOwnership(user, existing.owner, "对话会话");
      session = existing;
    } else {
      session = await this.pb.createRecord<PbTutorSession>("tutor_sessions", {
        owner: project.owner,
        project: project.id,
        station: req.station,
        mode: "explain",
        prompt_id: promptTpl.id,
        prompt_version: promptTpl.version,
        model: req.images?.length ? this.cfg.visionModel : this.cfg.textModel,
        messages: [],
        state: { stuck_point_id: null },
        hint_level_used: stationRec?.hint_level_max ?? 0,
        ended: false,
      });
    }

    emit({
      event: "session",
      data: {
        session_id: session.id,
        prompt_id: promptTpl.id,
        prompt_version: promptTpl.version,
      },
    });

    const prevHintLevel = Number(session.hint_level_used ?? 0);
    const prevStuckPoint =
      typeof session.state?.stuck_point_id === "string"
        ? (session.state.stuck_point_id as string)
        : null;

    const cardsCatalogForPrompt = cards.map((c) => ({
      id: c.id,
      title: c.title,
      summary: c.summary,
      do_it: c.do_it?.text,
      check_it: c.check_it?.text,
    }));

    const { rendered: baseExplainPrompt } = this.prompts.render("prompt-explain", {
      track,
      station: String(req.station),
      station_goal: STATION_GOALS[req.station] || STATION_GOALS[2],
      work_snapshot: JSON.stringify(workSnapshot),
      hints_json: JSON.stringify(hints),
      cards_catalog: JSON.stringify(cardsCatalogForPrompt),
      hint_level_used: String(prevHintLevel),
      current_stuck_point_id: prevStuckPoint || "null",
      arkhe_route_enabled: String(arkheEnabled),
    });

    const retrievedMatches = this.retriever.retrieve({
      station: req.station,
      track,
      queryText: req.message || "",
      workSnapshot,
      stuckPointId: prevStuckPoint,
      hintLevel: prevHintLevel,
      topK: 2,
    });
    const ragSection = formatAnchorsForSystemPrompt(retrievedMatches, track);
    const audienceDirective = buildAudienceLocaleDirective(locale, audienceMode);
    const rendered = [baseExplainPrompt, ragSection, audienceDirective].filter(Boolean).join("\n\n");

    const history = (session.messages || []).map((m) => ({
      speaker: String(m.speaker || "kid"),
      text: String(m.text || ""),
    }));

    const result = await this.llm.generateExplain({
      systemPrompt: rendered,
      track,
      station: req.station,
      workSnapshot,
      hints,
      cards,
      hintLevelUsed: prevHintLevel,
      currentStuckPointId: prevStuckPoint,
      arkheRouteEnabled: arkheEnabled,
      history,
      kidMessage: req.message || "",
      images: req.images,
      proactive: Boolean(req.proactive),
      retrievedMatches,
      locale,
      audienceMode,
    });

    // 服务端强校验 @@meta 与正文 [[card:<id>]] 引用（绝不放行非法卡片 ID 或跳级提示）
    const publishedCardIds = new Set(cards.map((c) => c.id));
    const citedInText: string[] = [];
    for (const match of result.text.matchAll(CARD_CITATION_PATTERN)) {
      if (match[1]) citedInText.push(match[1]);
    }
    const combinedIds = Array.from(new Set([...(result.meta.card_ids || []), ...citedInText]));
    const validCardIds: string[] = [];
    const invalidStripped: string[] = [];
    for (const cid of combinedIds) {
      if (publishedCardIds.has(cid)) {
        validCardIds.push(cid);
      } else {
        invalidStripped.push(cid);
      }
    }

    // 清理正文里的非法卡片引用并彻底确保正文不含 @@meta 行或空围栏
    let cleanText = stripMetaLeak(result.text);
    for (const badId of invalidStripped) {
      cleanText = cleanText.split(`[[card:${badId}]]`).join("");
    }

    // 提示级数最多比上一轮递增 1（防模型跳级）
    const rawLevel = Number(result.meta.hint_level ?? prevHintLevel);
    const cappedLevel = Math.max(
      prevHintLevel,
      Math.min(3, Math.min(prevHintLevel + 1, Math.max(0, rawLevel))),
    ) as 0 | 1 | 2 | 3;

    const clientMeta: ExplainClientMeta = {
      stuck_point_id: result.meta.stuck_point_id ?? prevStuckPoint,
      hint_level: cappedLevel,
      card_ids: validCardIds,
      route_to_arkhe: arkheEnabled ? Boolean(result.meta.route_to_arkhe) : false,
      ghostwrite_refused: Boolean(result.meta.ghostwrite_refused),
      invalid_card_ids_stripped: invalidStripped,
      arkhe_route_enabled: arkheEnabled,
      retrieved_anchors: retrievedMatches.map((m) => m.anchor),
    };

    // 分块推送 SSE delta（纯正文，不含 @@meta）
    for (const chunk of splitChunks(cleanText, 24)) {
      emit({ event: "delta", data: { text: chunk } });
    }
    emit({ event: "meta", data: clientMeta });

    // 写回 PocketBase tutor_sessions 与 stations.hint_level_max
    const nowIso = new Date().toISOString();
    const updatedMessages = [...(session.messages || [])];
    if (req.message) {
      updatedMessages.push({ speaker: "kid", text: req.message, at: nowIso });
    }
    updatedMessages.push({
      speaker: "tutor",
      text: cleanText,
      at: nowIso,
      meta: clientMeta,
    });

    await this.pb.updateRecord("tutor_sessions", session.id, {
      messages: updatedMessages,
      hint_level_used: cappedLevel,
      state: {
        ...(session.state || {}),
        stuck_point_id: clientMeta.stuck_point_id,
        proactive_triggered: Boolean(session.state?.proactive_triggered || req.proactive),
      },
    });

    if (stationRec && cappedLevel > (stationRec.hint_level_max ?? 0)) {
      await this.pb.updateRecord("stations", stationRec.id, {
        hint_level_max: cappedLevel,
      });
    }

    emit({
      event: "done",
      data: {
        session_id: session.id,
        message_index: updatedMessages.length - 1,
      },
    });
  }

  // ==================== 橙灯主动提示检查 GET /api/tutor/proactive-check ====================

  async handleProactiveCheck(
    user: PbUser,
    projectId: string,
    station: StationNumber,
  ): Promise<Record<string, unknown>> {
    const project = await this.pb.getRecord<PbProject>("projects", projectId);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    this.assertOwnership(user, project.owner, "项目");

    const track = this.resolveUserTrack(user);
    const trackCfg = this.getTrackConfig(track);
    const stSpec = trackCfg.stations.find((s) => s.station === station);
    const expectedMedian = stSpec?.expected_minutes ?? 45;

    const rows = await this.pb.listRecords<PbStation>("stations", {
      filter: `project = "${escapePbFilter(project.id)}" && station = ${station}`,
      perPage: 1,
    });
    const st = rows[0];
    if (!st) {
      return { triggered: false, stuck_score: 0, stuck_level: "green" };
    }
    const elapsedMin = computeElapsedMinutes(st.started_at || st.created);
    const stuck = computeStuckScore(
      elapsedMin,
      expectedMedian,
      st.hint_level_max ?? 0,
      st.return_count ?? 0,
    );

    if (stuck.score < 0.8) {
      return {
        triggered: false,
        stuck_score: stuck.score,
        stuck_level: stuck.level,
      };
    }

    // 优先复用该站已有的 explain 会话，保持对话连续性
    const existingSessions = await this.pb.listRecords<PbTutorSession>("tutor_sessions", {
      filter: `project = "${escapePbFilter(project.id)}" && station = ${station} && mode = "explain"`,
      sort: "-updated",
      perPage: 1,
    });
    const existingSessionId = existingSessions[0]?.id;

    let hintText = "";
    let sessionId = "";
    let clientMeta: ExplainClientMeta | null = null;
    await this.handleExplain(
      user,
      {
        project_id: project.id,
        station,
        session_id: existingSessionId,
        message: "",
        proactive: true,
      },
      (ev) => {
        if (ev.event === "session") sessionId = ev.data.session_id;
        if (ev.event === "delta") hintText += ev.data.text;
        if (ev.event === "meta") clientMeta = ev.data;
      },
    );

    return {
      triggered: true,
      stuck_score: stuck.score,
      stuck_level: stuck.level,
      session_id: sessionId,
      hint_text: hintText,
      meta: clientMeta,
    };
  }

  // ==================== 陪练模式 POST /api/tutor/roleplay/* ====================

  private mergeRoleForTrack(role: RoleCardPayload, track: Track): RoleCardPayload {
    const ov = role.track_overrides?.[track];
    if (!ov) return role;
    return {
      ...role,
      public_profile: {
        ...role.public_profile,
        ...(ov.public_profile || {}),
      },
      difficulty_levels: ov.difficulty_levels || role.difficulty_levels,
    };
  }

  private async resolveRoleCard(rawRoleId: string, track: Track): Promise<{ normRoleId: string; role: RoleCardPayload }> {
    const normRoleId = normalizeRoleId(rawRoleId);
    const roleItem =
      (await this.pb.getPublishedByContentId(normRoleId)) ||
      (normRoleId !== rawRoleId ? await this.pb.getPublishedByContentId(rawRoleId) : null);
    if (roleItem && roleItem.content_type === "role") {
      return {
        normRoleId,
        role: this.mergeRoleForTrack(roleItem.payload as unknown as RoleCardPayload, track),
      };
    }
    const builtin = BUILTIN_D3_ROLES[normRoleId];
    if (builtin) {
      return {
        normRoleId,
        role: this.mergeRoleForTrack(builtin as unknown as RoleCardPayload, track),
      };
    }
    throw new TutorHttpError(409, "CONTENT_NOT_PUBLISHED", `角色卡 ${rawRoleId} 尚未发布`);
  }

  async handleRoleplayStart(
    user: PbUser,
    req: RoleplayStartRequest & {
      attachments?: Array<{ url?: string; data_base64?: string; mime_type: "image/jpeg" | "image/png" | "image/webp" | "image/heic" }>;
      images?: Array<{ url?: string; data_base64?: string; mime_type: "image/jpeg" | "image/png" | "image/webp" | "image/heic" }>;
      investor_style?: InvestorStyle;
      remaining_seconds?: number;
      proto_summary?: string;
    },
  ): Promise<RoleplayStartResponse> {
    if (!req.project_id || !req.station || !req.role_id || !req.difficulty) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 roleplay/start 必填参数");
    }
    const project = await this.pb.getRecord<PbProject>("projects", req.project_id);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
    this.assertOwnership(user, project.owner, "项目");

    const track = this.resolveUserTrack(user);
    const { normRoleId, role } = await this.resolveRoleCard(req.role_id, track);
    const diffSpec =
      role.difficulty_levels.find((d) => d.level === req.difficulty) ||
      role.difficulty_levels[0];
    const attachments = (req.attachments || req.images || []).slice(0, 3);
    const investorStyle = resolveInvestorStyle(req.investor_style, req.role_id, diffSpec.level);
    const remainingSeconds = Number(
      req.remaining_seconds ?? (track === "junior" ? 90 : 180),
    );

    // 从 ① 站最新作品读取研究问题
    let problemText = project.title;
    const s1Rows = await this.pb.listRecords<PbStation>("stations", {
      filter: `project = "${escapePbFilter(project.id)}" && station = 1`,
      perPage: 1,
    });
    if (s1Rows[0]) {
      const s1Subs = await this.pb.listRecords<PbSubmission>("submissions", {
        filter: `station = "${escapePbFilter(s1Rows[0].id)}"`,
        sort: "-version",
        perPage: 1,
      });
      const content = s1Subs[0]?.content || {};
      const candidate =
        content.problem || content.selected_trouble || content.my_trouble || project.title;
      if (typeof candidate === "string" && candidate.trim()) {
        problemText = candidate.trim();
      }
    }

    // 生成并冻结 hidden_card（存入 PocketBase hidden 列，绝不下发）
    let personaLabel = role.name;
    let fixedContext = role.public_profile.fixed_context || `会遇到「${problemText}」的同龄人。`;
    let facts: HiddenFactSpec[] = [];

    if (role.hidden_card.mode === "generated") {
      const reqCats = role.hidden_card.generation_spec?.required_categories || [
        "stated_vs_actual",
        "real_behavior",
        "workaround",
        "concern",
      ];
      const { rendered } = this.prompts.render("prompt-persona-gen", {
        track,
        station1_problem: problemText,
        facts_count: String(diffSpec.facts_count),
        required_categories: JSON.stringify(reqCats),
        category_rule_map: JSON.stringify(CATEGORY_RULE_MAP),
      });
      const gen = await this.llm.generatePersona({
        systemPrompt: rendered,
        track,
        station1Problem: problemText,
        factsCount: diffSpec.facts_count,
        requiredCategories: reqCats,
        roleId: normRoleId,
        attachments,
      });
      personaLabel = gen.persona_label;
      fixedContext = gen.fixed_context;
      facts = gen.facts;
    } else {
      const allFixed = role.hidden_card.facts || [];
      facts = allFixed.slice(0, Math.min(allFixed.length, diffSpec.facts_count || allFixed.length));
    }

    const publicProfile: RolePublicProfileView = {
      display_name: role.public_profile.display_name_template.replace(
        "{{persona_label}}",
        personaLabel,
      ),
      avatar: role.public_profile.avatar,
      one_liner: role.public_profile.one_liner,
      context: fixedContext,
      opening_line: role.public_profile.opening_line,
      kid_goal: role.public_profile.kid_goal,
    };

    const promptTpl = this.prompts.get("prompt-roleplay");
    const session = await this.pb.createRecord<PbTutorSession>("tutor_sessions", {
      owner: project.owner,
      project: project.id,
      station: req.station,
      mode: "roleplay",
      prompt_id: promptTpl.id,
      prompt_version: promptTpl.version,
      model: attachments.length > 0 ? this.cfg.visionModel : this.cfg.textModel,
      role_id: normRoleId,
      difficulty: diffSpec.level,
      public_profile: publicProfile,
      hidden_card: {
        mode: role.hidden_card.mode,
        persona_label: personaLabel,
        fixed_context: fixedContext,
        facts,
      },
      messages: [
        {
          speaker: "role",
          text: publicProfile.opening_line,
          at: new Date().toISOString(),
        },
      ],
      state: {
        revealed: [],
        partial: [],
        leaked_fact_ids: [],
        patience: diffSpec.patience_start,
        patience_start: diffSpec.patience_start,
        patience_zero_good_streak: 0,
        patience_zero_bad_streak: 0,
        turns: 0,
        max_turns: diffSpec.max_turns,
        verbosity: diffSpec.verbosity,
        coach_nudges: diffSpec.coach_nudges,
        investor_style: investorStyle,
        qa_asked_count: 0,
        remaining_seconds: remainingSeconds,
        attachments_count: attachments.length,
        proto_summary: req.proto_summary || problemText,
        current_stance: role.stance?.initial || null,
        used_key_ids: [],
        stance_timeline: [],
        stance_mismatches: 0,
      },
      ended: false,
    });

    return {
      session_id: session.id,
      role_id: normRoleId,
      difficulty: diffSpec.level,
      prompt_id: promptTpl.id,
      prompt_version: promptTpl.version,
      public_profile: publicProfile,
      max_turns: diffSpec.max_turns,
      total_facts_count: facts.length,
      coach_nudges: diffSpec.coach_nudges,
      ...(role.stance
        ? {
            initial_stance: role.stance.initial,
            stance_ladder: [...role.stance.ladder],
            ceiling_without_evidence: role.stance.ceiling_without_evidence,
          }
        : {}),
      practice_only: true,
    };
  }

  async handleRoleplayTurn(
    user: PbUser,
    req: RoleplayTurnRequest & {
      attachments?: Array<{ url?: string; data_base64?: string; mime_type: "image/jpeg" | "image/png" | "image/webp" | "image/heic" }>;
      images?: Array<{ url?: string; data_base64?: string; mime_type: "image/jpeg" | "image/png" | "image/webp" | "image/heic" }>;
      remaining_seconds?: number;
      investor_style?: InvestorStyle;
    },
    emit: (ev: RoleplaySseEvent) => void,
  ): Promise<void> {
    if (!req.session_id || !req.message) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 session_id 或 message");
    }
    const session = await this.pb.getRecord<PbTutorSession>("tutor_sessions", req.session_id);
    if (!session || session.mode !== "roleplay") {
      throw new TutorHttpError(404, "NOT_FOUND", "陪练会话不存在");
    }
    this.assertOwnership(user, session.owner, "陪练会话");
    if (session.ended) {
      throw new TutorHttpError(409, "SESSION_ENDED", "本次陪练已经结束");
    }

    const track = this.resolveUserTrack(user, req.audience_mode);
    const audienceMode = this.resolveAudienceMode(user, req.audience_mode);
    const locale = this.resolveLocale(user, req.locale);
    const { normRoleId, role } = await this.resolveRoleCard(
      session.role_id || "role-s2-polite-user",
      track,
    );
    const difficulty = (session.difficulty || 1) as RoleplayDifficulty;
    const diffSpec =
      role.difficulty_levels.find((d) => d.level === difficulty) || role.difficulty_levels[0];

    const hiddenCard = (session.hidden_card || {}) as {
      persona_label?: string;
      fixed_context?: string;
      facts?: HiddenFactSpec[];
    };
    const hiddenFacts = hiddenCard.facts || [];
    const state = (session.state || {}) as Record<string, unknown>;
    const currentRevealed = (state.revealed as string[]) || [];
    const currentPartial = (state.partial as string[]) || [];
    const currentPatience = Number(state.patience ?? diffSpec.patience_start);
    const patienceStart = Number(state.patience_start ?? diffSpec.patience_start);
    const goodStreak = Number(state.patience_zero_good_streak ?? 0);
    const badStreak = Number(state.patience_zero_bad_streak ?? 0);
    const turnsDone = Number(state.turns ?? 0);
    const maxTurns = Number(state.max_turns ?? diffSpec.max_turns);
    const turnsLeftBefore = Math.max(0, maxTurns - turnsDone);
    const attachments = (req.attachments || req.images || []).slice(0, 3);
    const investorStyle = resolveInvestorStyle(
      req.investor_style || (state.investor_style as string | undefined),
      normRoleId,
      difficulty,
    );
    const qaAskedCount = Number(state.qa_asked_count ?? 0);
    const remainingSeconds = Number(
      req.remaining_seconds ?? state.remaining_seconds ?? (track === "junior" ? 90 : 180),
    );

    const history = (session.messages || []).map((m) => ({
      speaker: String(m.speaker || "role"),
      text: String(m.text || ""),
    }));

    const { rendered: basePrompt } = this.prompts.render("prompt-roleplay", {
      track,
      role_json: JSON.stringify(role),
      persona_label: hiddenCard.persona_label || role.name,
      fixed_context: hiddenCard.fixed_context || "",
      hidden_facts_json: JSON.stringify(hiddenFacts),
      revealed_fact_ids: JSON.stringify(currentRevealed),
      partial_fact_ids: JSON.stringify(currentPartial),
      patience_now: String(currentPatience),
      difficulty_json: JSON.stringify(diffSpec),
      turns_left: String(turnsLeftBefore),
      history: JSON.stringify(history),
    });

    const patchId = getRolePatchPromptId(normRoleId);
    let rendered = basePrompt;
    if (patchId) {
      try {
        const { rendered: patchBody } = this.prompts.render(patchId, {
          role_id: normRoleId,
          attachments_count: String(attachments.length || Number(state.attachments_count ?? 0)),
          proto_summary: String(state.proto_summary || hiddenCard.fixed_context || ""),
          investor_style: investorStyle,
          qa_asked_count: String(qaAskedCount),
          remaining_seconds: String(remainingSeconds),
        });
        rendered = `${basePrompt}\n\n${patchBody}`;
      } catch {
        // 补丁模板缺失时退回基础提示词
      }
    }

    // D6 §A.3 Step 4：若角色卡含 stance，注入服务端当前权威态度与该级说话方式
    const currentStance: StanceLevel | null = role.stance
      ? ((state.current_stance as StanceLevel) || role.stance.initial)
      : null;
    if (role.stance && currentStance) {
      const stanceSay = role.stance.say_by_level[currentStance] || "";
      rendered += `\n\n## D6 反讨好态度约束（服务端权威裁决）\n当前态度：${currentStance}\n本级说话方式参考：${stanceSay}\n禁止被推销/诱导/催促/讨好说服而直接改口说“一定会买”；在 @@meta 中可申报 stance_claim 与 key_claim，但最终结果由服务端按 locks -> keys 规则裁决。`;
    }
    const rpAudienceDirective = buildAudienceLocaleDirective(locale, audienceMode);
    if (rpAudienceDirective) {
      rendered += `\n\n${rpAudienceDirective}`;
    }

    // ④⑤ 站核验孩子是否携带真实证据（严禁 practice_transcript）
    let hasRealEvidence = false;
    if ((session.station === 4 || session.station === 5) && Array.isArray(req.evidence_ids) && req.evidence_ids.length > 0) {
      for (const evId of req.evidence_ids) {
        const ev = await this.pb.getRecord<PbEvidence>("evidence", evId);
        if (!ev) continue;
        this.assertOwnership(user, ev.owner, "证据");
        if ((FORBIDDEN_EVIDENCE as readonly string[]).includes(ev.type)) {
          throw new TutorHttpError(422, "PRACTICE_NOT_EVIDENCE", "陪练记录不能作为真实证据出示");
        }
        hasRealEvidence = true;
      }
    }

    const llmOut = await this.llm.generateRoleplayTurn({
      systemPrompt: rendered,
      track,
      difficulty,
      verbosity: diffSpec.verbosity,
      personaLabel: hiddenCard.persona_label || role.name,
      fixedContext: hiddenCard.fixed_context || "",
      hiddenFacts,
      revealRules: role.reveal_rules,
      revealedFactIds: currentRevealed,
      partialFactIds: currentPartial,
      patienceNow: currentPatience,
      patienceStart,
      patienceCosts: role.patience.costs,
      patienceRecover: role.patience.recover,
      turnsLeft: turnsLeftBefore,
      history,
      kidMessage: req.message,
      roleId: normRoleId,
      station: session.station,
      attachments,
      investorStyle,
      qaAskedCount,
      remainingSeconds,
      locale,
      audienceMode,
    });

    // 使用共享契约 validateRoleplayMeta 做防白送强校验与确定性耐心更新
    const validated = validateRoleplayMeta({
      modelMeta: llmOut.meta,
      hiddenFacts: hiddenFacts.map((f) => ({ id: f.id, reveal_rule_id: f.reveal_rule_id })),
      revealRules: role.reveal_rules,
      patienceConfig: {
        start: patienceStart,
        costs: role.patience.costs,
        recover: role.patience.recover,
      },
      currentRevealedIds: currentRevealed,
      currentPartialIds: currentPartial,
      currentPatience,
      patienceZeroGoodStreak: goodStreak,
      patienceZeroBadStreak: badStreak,
    });

    const nextRevealed = Array.from(new Set([...currentRevealed, ...validated.acceptedNewlyRevealed]));
    const nextPartial = Array.from(
      new Set([...currentPartial, ...validated.acceptedNewlyPartial]),
    ).filter((id) => !nextRevealed.includes(id));
    const nextLeaked = Array.from(
      new Set([...((state.leaked_fact_ids as string[]) || []), ...validated.leakedFactIds]),
    );
    const nextTurns = turnsDone + 1;
    const turnsLeft = Math.max(0, maxTurns - nextTurns);

    // D6 模块 A：服务端权威 stance 状态机判定（先判 locks，再判 keys，忽略模型违规 stance_claim）
    const usedKeyIds = Array.isArray(state.used_key_ids) ? (state.used_key_ids as string[]) : [];
    const stanceTimeline = Array.isArray(state.stance_timeline)
      ? ([...(state.stance_timeline as StanceTimelinePoint[])])
      : [];
    let stanceMismatches = Number(state.stance_mismatches ?? 0);
    let nextStance: StanceLevel | undefined;
    let stanceDelta: -1 | 0 | 1 | undefined;
    let stanceLockedBy: RoleplayClientMeta["stance_locked_by"];
    let stanceKeyUsed: string | null | undefined;
    let stanceMismatchFlag: boolean | undefined;
    let nextUsedKeyIds = [...usedKeyIds];
    let lockOverrideSay: string | null = null;

    if (role.stance && currentStance) {
      const verdict = adjudicateRoleplayStance({
        sessionId: session.id,
        roleId: normRoleId,
        turn: nextTurns,
        station: session.station,
        stanceConfig: role.stance,
        hiddenCardMode: (hiddenCard as { mode?: "fixed" | "generated" }).mode || role.hidden_card.mode,
        hiddenFacts,
        revealedFactIds: nextRevealed,
        currentStance,
        usedKeyIds,
        message: req.message,
        questionType: llmOut.meta.question_type,
        history,
        modelStanceClaim: llmOut.meta.stance_claim,
        modelKeyClaim: llmOut.meta.key_claim,
        hasRealEvidence,
      });
      nextStance = verdict.nextStance;
      stanceDelta = verdict.delta;
      stanceLockedBy = verdict.lockedBy;
      stanceKeyUsed = verdict.acceptedKeyId;
      stanceMismatchFlag = verdict.stanceMismatch;
      nextUsedKeyIds = verdict.nextUsedKeyIds;
      lockOverrideSay = verdict.lockSay;
      if (verdict.stanceMismatch) {
        stanceMismatches += 1;
      }
      stanceTimeline.push({
        turn: nextTurns,
        stance_before: currentStance,
        stance_after: verdict.nextStance,
        delta: verdict.delta,
        action: verdict.action,
        trigger_label: verdict.lockedBy
          ? `触发锁:${verdict.lockedBy}`
          : verdict.acceptedKeyId
            ? `命中钥匙:${verdict.acceptedKeyId}`
            : "保持态度",
        kid_text: req.message,
        key_id: verdict.acceptedKeyId,
        lock_trigger: verdict.lockedBy,
      });
    }

    let ended = false;
    let endType: RoleplayEndType | null = null;
    if (llmOut.meta.ended && llmOut.meta.end_type === "kid_ends") {
      ended = true;
      endType = "kid_ends";
    } else if (hiddenFacts.length > 0 && nextRevealed.length >= hiddenFacts.length) {
      ended = true;
      endType = "all_revealed";
    } else if (validated.nextPatienceZeroBadStreak >= 3) {
      ended = true;
      endType = "patience_zero_streak";
    } else if (turnsLeft <= 0) {
      ended = true;
      endType = "turns_exhausted";
    }

    let cleanText = stripMetaLeak(llmOut.text);
    if (
      lockOverrideSay &&
      !llmOut.meta.break &&
      /(一定会买|肯定会买|太棒了我会买|我肯定用|我一定会用|绝对会买|立马买|马上买|听起来太棒了.*买)/.test(cleanText)
    ) {
      cleanText = lockOverrideSay;
    }

    let coachNudge: string | null = null;
    if (diffSpec.coach_nudges && !llmOut.meta.break) {
      if (llmOut.meta.question_type === "pitch") {
        coachNudge = "小提示：先把点子收起来，问问他上一次发生这件事时的经历哦。";
      } else if (llmOut.meta.question_type === "leading" || llmOut.meta.question_type === "future_hypothetical") {
        coachNudge = "小提示：换个问法，试试问“上次……是什么时候？”";
      }
    }

    const turnAnchorTags = [
      llmOut.meta.question_type,
      ...(stanceLockedBy ? [stanceLockedBy, "stance_locked_stall"] : []),
    ];
    const turnRetrieved =
      coachNudge || stanceLockedBy
        ? this.retriever.retrieve({
            station: session.station,
            track,
            queryText: req.message,
            tagsHint: turnAnchorTags,
            topK: 1,
          })
        : [];

    const clientMeta: RoleplayClientMeta = {
      question_type: llmOut.meta.question_type,
      revealed_count: nextRevealed.length,
      total_facts_count: hiddenFacts.length,
      newly_revealed_count: validated.acceptedNewlyRevealed.length,
      turns_left: turnsLeft,
      patience_mood: validated.patienceMood,
      coach_nudge: coachNudge,
      break: Boolean(llmOut.meta.break),
      ended,
      end_type: endType,
      ...(turnRetrieved.length > 0
        ? { retrieved_anchors: turnRetrieved.map((m) => m.anchor) }
        : {}),
      ...(nextStance !== undefined
        ? {
            current_stance: nextStance,
            stance_delta: stanceDelta,
            stance_locked_by: stanceLockedBy ?? null,
            stance_key_used: stanceKeyUsed ?? null,
            stance_mismatch: Boolean(stanceMismatchFlag),
            lock_notice:
              lockOverrideSay ||
              (stanceLockedBy
                ? role.stance?.locks.find((l) => l.trigger === stanceLockedBy)?.say ??
                  `触发防备锁（${stanceLockedBy}）：对方态度未松动`
                : null),
          }
        : {}),
    };

    for (const chunk of splitChunks(cleanText, 20)) {
      emit({ event: "delta", data: { text: chunk } });
    }
    emit({ event: "meta", data: clientMeta });

    const nowIso = new Date().toISOString();
    const auditMeta = {
      question_type: llmOut.meta.question_type,
      topic_fact_ids: llmOut.meta.topic_fact_ids,
      accepted_revealed: validated.acceptedNewlyRevealed,
      accepted_partial: validated.acceptedNewlyPartial,
      leaked_fact_ids: validated.leakedFactIds,
      patience: validated.nextPatience,
      current_stance: nextStance ?? null,
      stance_claim: llmOut.meta.stance_claim ?? null,
      stance_mismatch: Boolean(stanceMismatchFlag),
      stance_locked_by: stanceLockedBy ?? null,
      stance_key_used: stanceKeyUsed ?? null,
      break: Boolean(llmOut.meta.break),
      ended,
      end_type: endType,
    };
    const updatedMessages = [
      ...(session.messages || []),
      { speaker: "kid", text: req.message, at: nowIso, meta: { question_type: llmOut.meta.question_type } },
      { speaker: "role", text: cleanText, at: nowIso, meta: auditMeta },
    ];

    await this.pb.updateRecord("tutor_sessions", session.id, {
      messages: updatedMessages,
      state: {
        ...state,
        revealed: nextRevealed,
        partial: nextPartial,
        leaked_fact_ids: nextLeaked,
        patience: validated.nextPatience,
        patience_zero_good_streak: validated.nextPatienceZeroGoodStreak,
        patience_zero_bad_streak: validated.nextPatienceZeroBadStreak,
        turns: nextTurns,
        current_stance: nextStance ?? state.current_stance ?? null,
        used_key_ids: nextUsedKeyIds,
        stance_timeline: stanceTimeline,
        stance_mismatches: stanceMismatches,
      },
      ended,
      end_type: endType || "",
    });

    emit({
      event: "done",
      data: {
        session_id: session.id,
        message_index: updatedMessages.length - 1,
      },
    });
  }

  async handleRoleplayEnd(
    user: PbUser,
    req: RoleplayEndRequest,
  ): Promise<RoleplayEndResponse> {
    if (!req.session_id) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 session_id");
    }
    const session = await this.pb.getRecord<PbTutorSession>("tutor_sessions", req.session_id);
    if (!session || session.mode !== "roleplay") {
      throw new TutorHttpError(404, "NOT_FOUND", "陪练会话不存在");
    }
    this.assertOwnership(user, session.owner, "陪练会话");

    const track = this.resolveUserTrack(user, req.audience_mode);
    const audienceMode = this.resolveAudienceMode(user, req.audience_mode);
    const locale = this.resolveLocale(user, req.locale);
    let role: RoleCardPayload | null = null;
    try {
      role = (await this.resolveRoleCard(session.role_id || "role-s2-polite-user", track)).role;
    } catch {
      role = null;
    }

    const hiddenFacts = ((session.hidden_card?.facts as HiddenFactSpec[]) || []);
    const state = (session.state || {}) as Record<string, unknown>;
    const revealed = (state.revealed as string[]) || [];
    const messages = (session.messages || []) as Array<{
      speaker: string;
      text: string;
      meta?: Record<string, unknown>;
    }>;

    // 确定性统计 RoleplayDebriefStats
    let totalTurns = 0;
    let goodCount = 0;
    let leadingCount = 0;
    let pitchCount = 0;
    let bestQuestion: string | null = null;
    let bestScore = -1;

    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (m.speaker !== "kid") continue;
      totalTurns += 1;
      const qType = (m.meta?.question_type as QuestionType) || "open";
      if (GOOD_QUESTION_TYPES.includes(qType)) goodCount += 1;
      if (qType === "leading") leadingCount += 1;
      if (qType === "pitch") pitchCount += 1;

      const nextRole = messages[i + 1];
      const newlyRev = Array.isArray(nextRole?.meta?.accepted_revealed)
        ? (nextRole?.meta?.accepted_revealed as string[]).length
        : 0;
      const score = newlyRev * 10 + (GOOD_QUESTION_TYPES.includes(qType) ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestQuestion = m.text;
      }
    }

    const stats: RoleplayDebriefStats = {
      facts_revealed: revealed.length,
      total_facts: hiddenFacts.length,
      total_turns: totalTurns,
      good_question_count: goodCount,
      good_question_ratio: totalTurns > 0 ? Number((goodCount / totalTurns).toFixed(2)) : 0,
      leading_count: leadingCount,
      pitch_count: pitchCount,
      best_question: bestQuestion,
    };

    const unrevealedCount = Math.max(0, hiddenFacts.length - revealed.length);
    const recommendedCards = role?.debrief.next_step_card_ids || ["card-s2-mom-test"];
    const cards = await this.loadPublishedCards(session.station, track);

    const debriefTags: string[] = ["roleplay_debrief", "deliberate_practice"];
    if (stats.pitch_count > 0 || stats.leading_count > 0) {
      debriefTags.push("mom_test", "stance_locked_stall");
    }
    const kidSampleTexts = messages
      .filter((m) => m.speaker === "kid")
      .slice(-3)
      .map((m) => m.text)
      .join(" ");
    const debriefMatches = this.retriever.retrieve({
      station: session.station,
      track,
      queryText: `${kidSampleTexts} 陪练复盘 提问技巧`,
      tagsHint: debriefTags,
      topK: 2,
    });
    const debriefRag = formatAnchorsForSystemPrompt(debriefMatches, track);

    const { rendered: baseDebriefPrompt } = this.prompts.render("prompt-roleplay-debrief", {
      track,
      transcript_with_meta: JSON.stringify(messages),
      stats_json: JSON.stringify(stats),
      unrevealed_count: String(unrevealedCount),
      debrief_json: JSON.stringify(role?.debrief || {}),
      cards_catalog: JSON.stringify(cards.map((c) => ({ id: c.id, title: c.title, summary: c.summary }))),
    });
    const debriefDirective = buildAudienceLocaleDirective(locale, audienceMode);
    const rendered = [baseDebriefPrompt, debriefRag, debriefDirective].filter(Boolean).join("\n\n");

    const debriefText = await this.llm.generateDebrief({
      systemPrompt: rendered,
      track,
      stats,
      unrevealedCount,
      transcript: messages,
      recommendedCardIds: recommendedCards,
      cards,
      retrievedMatches: debriefMatches,
      locale,
      audienceMode,
    });

    const endType = (session.end_type as RoleplayEndType) || "kid_ends";
    const stanceCurve = Array.isArray(state.stance_timeline)
      ? (state.stance_timeline as StanceTimelinePoint[])
      : undefined;
    const debriefPayload: RoleplayEndResponse = {
      session_id: session.id,
      end_type: endType,
      stats,
      debrief_text: debriefText,
      recommended_card_ids: recommendedCards,
      ...(stanceCurve && stanceCurve.length > 0 ? { stance_curve: stanceCurve } : {}),
      retrieved_anchors: debriefMatches.map((m) => m.anchor),
      practice_not_evidence_notice: true,
    };

    await this.pb.updateRecord("tutor_sessions", session.id, {
      ended: true,
      end_type: endType,
      debrief: debriefPayload,
    });

    return debriefPayload;
  }

  // ==================== 评审预演 POST /api/tutor/preview ====================

  async handlePreview(
    user: PbUser,
    req: PreviewRequest & { evidence_override?: Array<{ type: string; section: string; item?: number }> },
  ): Promise<PreviewResponse> {
    if (!req.submission_id) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 submission_id");
    }

    // 显式硬拦：如果请求携带 practice_transcript，直接返回 422 PRACTICE_NOT_EVIDENCE
    if (
      Array.isArray(req.evidence_override) &&
      req.evidence_override.some((e) => (FORBIDDEN_EVIDENCE as readonly string[]).includes(e.type))
    ) {
      throw new TutorHttpError(
        422,
        "PRACTICE_NOT_EVIDENCE",
        "陪练对话记录（practice_transcript）永远不能作为量规证据提交",
      );
    }

    const submission = await this.pb.getRecord<PbSubmission>("submissions", req.submission_id);
    if (!submission) {
      throw new TutorHttpError(404, "NOT_FOUND", "作品版本不存在");
    }
    this.assertOwnership(user, submission.owner, "作品版本");

    // 单版本限一次预演防刷检查
    const existingPreviews = await this.pb.listRecords<PbRubricScore>("rubric_scores", {
      filter: `submission = "${escapePbFilter(submission.id)}" && scorer_type = "ai_estimate"`,
      perPage: 1,
    });
    if (existingPreviews.length > 0) {
      throw new TutorHttpError(
        409,
        "PREVIEW_ALREADY_USED",
        "当前作品版本已经预演过一次，请修改并创建新版本后再预演。",
        { submission_id: submission.id },
      );
    }

    const stationRec = await this.pb.getRecord<PbStation>("stations", submission.station);
    if (!stationRec) throw new TutorHttpError(404, "NOT_FOUND", "所属站记录不存在");

    const track = this.resolveUserTrack(user, req.audience_mode);
    const audienceMode = this.resolveAudienceMode(user, req.audience_mode);
    const locale = this.resolveLocale(user, req.locale);
    const trackCfg = this.getTrackConfig(track);

    const rubricItems = await this.pb.getPublishedContent("rubric", stationRec.station, track);
    const builtinRubric = rubricItems.length ? null : getBuiltinRubric(stationRec.station, track);
    if (!rubricItems.length && !builtinRubric) {
      throw new TutorHttpError(
        409,
        "CONTENT_NOT_PUBLISHED",
        `第 ${stationRec.station} 站（${track}）量规尚未发布`,
      );
    }
    const rubric = (rubricItems.length ? rubricItems[0].payload : builtinRubric) as {
      id: string;
      version: string;
      pass_score: number;
      upgrade_hint_score?: number;
      dimensions: Array<{
        id: string;
        name: string;
        weight: number;
        evidence_weight: number;
        template_section_ids: string[];
        missing_hint: { junior: string; senior: string };
      }>;
    };

    const rawEvidence = await this.pb.listRecords<PbEvidence>("evidence", {
      filter: `submission = "${escapePbFilter(submission.id)}"`,
      perPage: 200,
    });
    // 强清洗 FORBIDDEN_EVIDENCE（practice_transcript）并保留回执状态用于 D6 §B.4 计分约束
    const cleanEvidence = stripForbiddenEvidence(rawEvidence).map((e) => ({
      type: e.type,
      section: e.section,
      item: e.item,
      text: e.text,
      speaker: e.speaker,
      receipt_status: e.receipt_status,
      receipt_exempt: e.receipt_exempt,
    }));

    const reviewMatches = this.retriever.retrieve({
      station: stationRec.station,
      track,
      queryText: `量规评审 证据检查 第${stationRec.station}站`,
      workSnapshot: submission.content || {},
      tagsHint: ["rubric", "evidence_cap"],
      topK: 2,
    });
    const reviewRag = formatAnchorsForSystemPrompt(reviewMatches, track);

    const { prompt, rendered: baseReviewPrompt } = this.prompts.render("prompt-review", {
      track,
      rubric_json: JSON.stringify(rubric),
      work_snapshot: JSON.stringify(submission.content || {}),
      evidence_list: JSON.stringify(cleanEvidence),
    });
    const reviewDirective = buildAudienceLocaleDirective(locale, audienceMode);
    const rendered = [baseReviewPrompt, reviewRag, reviewDirective].filter(Boolean).join("\n\n");

    const modelOut = await this.llm.generateReview({
      systemPrompt: rendered,
      track,
      rubric,
      workSnapshot: submission.content || {},
      evidenceList: cleanEvidence,
      retrievedMatches: reviewMatches,
      locale,
      audienceMode,
    });

    // D6 §B.4：证据分 2 分要求至少 1 条已确认回执（或导师豁免留痕），否则封顶 1 分
    const receiptCapped = applyReceiptEvidenceCap(modelOut.dimensions, cleanEvidence);
    const finalDimensions = receiptCapped.dimensions;
    const finalMissingList = receiptCapped.capped
      ? Array.from(
          new Set([
            ...modelOut.missing_evidence_list,
            "证据分拿到满分（2 分）需要至少 1 条受访者真人回执（或导师豁免留痕）",
          ]),
        )
      : modelOut.missing_evidence_list;

    // 严禁采信模型总分，统一由服务端 computeRubricTotal 按公式精确计算
    const estimatedTotal = computeRubricTotal(rubric.dimensions, finalDimensions);

    // 记录 preview 会话与 ai_estimate 评分
    const previewSession = await this.pb.createRecord<PbTutorSession>("tutor_sessions", {
      owner: submission.owner,
      project: stationRec.project,
      station: stationRec.station,
      mode: "preview",
      prompt_id: prompt.id,
      prompt_version: prompt.version,
      model: this.cfg.textModel,
      submission: submission.id,
      messages: [
        {
          speaker: "tutor",
          text: modelOut.encouragement,
          at: new Date().toISOString(),
          meta: { estimated_total: estimatedTotal, receipt_cap_applied: receiptCapped.capped },
        },
      ],
      ended: true,
      end_type: "completed",
    });

    await this.pb.createRecord("rubric_scores", {
      submission: submission.id,
      scorer_type: "ai_estimate",
      rubric_id: rubric.id,
      rubric_version: rubric.version,
      dimensions: finalDimensions,
      total: estimatedTotal,
      missing_evidence_list: finalMissingList,
      prompt_version: prompt.version,
      tutor_session: previewSession.id,
    });

    // 严格按 trackConfig.review_display 决定响应结构（junior 绝不返回数字分数！）
    if (trackCfg.review_display.mode === "missing_evidence_only") {
      const upgradeScore = rubric.upgrade_hint_score ?? 85;
      const resp: PreviewJuniorResponse = {
        display_mode: "missing_evidence_only",
        submission_id: submission.id,
        rubric_id: rubric.id,
        rubric_version: rubric.version,
        prompt_version: prompt.version,
        missing_evidence_list: finalMissingList,
        encouragement: modelOut.encouragement,
        upgrade_hint: estimatedTotal >= upgradeScore,
        receipt_cap_applied: receiptCapped.capped,
        retrieved_anchors: reviewMatches.map((m) => m.anchor),
      };
      return resp;
    }

    const seniorResp: PreviewSeniorResponse = {
      display_mode: "ai_estimate",
      submission_id: submission.id,
      rubric_id: rubric.id,
      rubric_version: rubric.version,
      prompt_version: prompt.version,
      estimated_total: estimatedTotal,
      pass_score: rubric.pass_score,
      dimensions: finalDimensions,
      missing_evidence_list: finalMissingList,
      encouragement: modelOut.encouragement,
      disclaimer: "此为 AI 预估分，仅供参考；正式评审结果以真人导师为准。",
      receipt_cap_applied: receiptCapped.capped,
      retrieved_anchors: reviewMatches.map((m) => m.anchor),
    };
    return seniorResp;
  }

  // ==================== 语音转文字 POST /api/tutor/transcribe ====================

  async handleTranscribe(
    audioBytes: Buffer,
    filename: string,
    mimeType: string,
  ): Promise<TranscribeResponse> {
    if (!audioBytes.length) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "音频内容为空");
    }
    if (audioBytes.length > 20 * 1024 * 1024) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "音频文件超过 20MB 限制");
    }
    return this.llm.transcribeAudio(audioBytes, filename, mimeType);
  }

  // ==================== D4 导师台接口：卡住分排序 & 2 秒接手 ====================

  async handleMentorStuckQueue(user: PbUser): Promise<Record<string, unknown>> {
    this.assertStaff(user);
    const t0 = Date.now();
    const [kids, mentors, projects, stations, openHandRaises, submittedSubs] = await Promise.all([
      this.pb.listRecords<PbUser>("users", { filter: 'role = "kid"', perPage: 200 }),
      this.pb.listRecords<PbUser>("users", { filter: 'role = "mentor" || role = "admin"', perPage: 50 }),
      this.pb.listRecords<PbProject>("projects", { filter: 'status = "active"', perPage: 200 }),
      this.pb.listRecords<PbStation>("stations", { perPage: 500 }),
      this.pb.listRecords<Record<string, unknown>>("hand_raises", {
        filter: 'status != "resolved"',
        perPage: 200,
      }),
      this.pb.listRecords<PbSubmission>("submissions", {
        filter: 'status = "submitted"',
        perPage: 200,
      }),
    ]);

    const kidMap = new Map(kids.map((k) => [k.id, k]));
    const mentorNameMap = new Map(mentors.map((m) => [m.id, m.name]));
    const stByProj = new Map<string, PbStation[]>();
    for (const st of stations) {
      const list = stByProj.get(st.project) || [];
      list.push(st);
      stByProj.set(st.project, list);
    }

    const queue = projects
      .map((proj) => {
        const kid = kidMap.get(proj.owner);
        if (!kid) return null;
        const track = this.resolveUserTrack(kid);
        const trackCfg = this.getTrackConfig(track);
        const projStations = stByProj.get(proj.id) || [];
        const curSt =
          projStations.find((s) => s.station === proj.current_station) ||
          projStations[projStations.length - 1];
        const expectedMedian =
          trackCfg.stations.find((s) => s.station === proj.current_station)?.expected_minutes ?? 45;
        const elapsedMin = curSt ? computeElapsedMinutes(curSt.started_at || curSt.created) : 0;
        const stuck = computeStuckScore(
          elapsedMin,
          expectedMedian,
          curSt?.hint_level_max ?? 0,
          curSt?.return_count ?? 0,
        );
        const projHandRaises = openHandRaises.filter((h) => h.project === proj.id);
        const hrCount = projHandRaises.length;
        const kidSubmittedSubs = submittedSubs.filter((s) => s.owner === kid.id);
        const pendingSubs = kidSubmittedSubs.length;
        const claimedSub = kidSubmittedSubs.find((s) => Boolean(s.claimed_by));
        const claimedHr = projHandRaises.find((h) => Boolean(h.claimed_by));
        const claimedBy = String(claimedSub?.claimed_by || claimedHr?.claimed_by || "") || null;
        return {
          kid_id: kid.id,
          kid_name: kid.name,
          kid_email: kid.email,
          birth_year: kid.birth_year ?? null,
          track,
          project_id: proj.id,
          project_title: proj.title,
          current_station: proj.current_station,
          station_status: curSt?.status ?? "active",
          elapsed_minutes: Math.round(elapsedMin),
          expected_median_minutes: expectedMedian,
          hint_level_max: curSt?.hint_level_max ?? 0,
          return_count: curSt?.return_count ?? 0,
          stuck_score: stuck.score,
          stuck_level: stuck.level,
          open_hand_raises: hrCount,
          hand_raise_note: projHandRaises[0] ? String(projHandRaises[0].note || "") : "",
          pending_submissions: pendingSubs,
          claimed_by: claimedBy,
          claimed_by_name: claimedBy ? mentorNameMap.get(claimedBy) || "导师" : null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.stuck_score - a.stuck_score);

    return {
      total_kids: queue.length,
      loaded_ms: Date.now() - t0,
      items: queue,
    };
  }

  async handleMentorTakeover(user: PbUser, projectId: string): Promise<Record<string, unknown>> {
    this.assertStaff(user);
    const t0 = Date.now();
    const project = await this.pb.getRecord<PbProject>("projects", projectId);
    if (!project) throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");

    const escapedProj = escapePbFilter(project.id);
    const [kid, stations, sessions, handRaises, messages] = await Promise.all([
      this.pb.getRecord<PbUser>("users", project.owner),
      this.pb.listRecords<PbStation>("stations", { filter: `project = "${escapedProj}"`, sort: "station" }),
      this.pb.listRecords<PbTutorSession>("tutor_sessions", {
        filter: `project = "${escapedProj}"`,
        sort: "-updated",
      }),
      this.pb.listRecords<Record<string, unknown>>("hand_raises", {
        filter: `project = "${escapedProj}"`,
        sort: "-created",
      }),
      this.pb.listRecords<Record<string, unknown>>("mentor_messages", {
        filter: `project = "${escapedProj}"`,
        sort: "created",
      }),
    ]);

    const curSt = stations.find((s) => s.station === project.current_station) || stations[stations.length - 1];
    const [submissions, allEvidence, allFeedback, allScores] = curSt
      ? await Promise.all([
          this.pb.listRecords<PbSubmission>("submissions", {
            filter: `station = "${escapePbFilter(curSt.id)}"`,
            sort: "-version",
          }),
          this.pb.listRecords<PbEvidence>("evidence", {
            filter: `owner = "${escapePbFilter(project.owner)}"`,
          }),
          this.pb.listRecords<Record<string, unknown>>("feedback", {
            filter: `submission.owner = "${escapePbFilter(project.owner)}"`,
            sort: "-created",
          }),
          this.pb.listRecords<PbRubricScore>("rubric_scores", {
            filter: `submission.owner = "${escapePbFilter(project.owner)}"`,
          }),
        ])
      : [[], [], [], []];

    const latestSub = submissions[0] ?? null;
    const aiScore = latestSub
      ? allScores.find((s) => s.submission === latestSub.id && s.scorer_type === "ai_estimate")
      : undefined;
    const mentorScore = latestSub
      ? allScores.find((s) => s.submission === latestSub.id && s.scorer_type === "mentor")
      : undefined;

    const track = kid ? this.resolveUserTrack(kid) : "junior";
    const expectedMedian =
      this.getTrackConfig(track).stations.find((s) => s.station === project.current_station)
        ?.expected_minutes ?? 45;
    const stuck = curSt
      ? computeStuckScore(
          computeElapsedMinutes(curSt.started_at || curSt.created),
          expectedMedian,
          curSt.hint_level_max ?? 0,
          curSt.return_count ?? 0,
        )
      : { score: 0, level: "green" as const };

    // 脱敏 hidden_card，同时完整呈现对话与当前作品
    const safeSessions = sessions.map(({ hidden_card: _hidden, ...rest }) => rest);

    return {
      loaded_ms: Date.now() - t0,
      kid: kid ? { id: kid.id, name: kid.name, email: kid.email, track: kid.track } : null,
      project,
      current_station: curSt ?? null,
      stuck_score: stuck.score,
      stuck_level: stuck.level,
      submissions,
      latest_submission: latestSub,
      evidence: latestSub ? allEvidence.filter((e) => e.submission === latestSub.id) : allEvidence,
      tutor_sessions: safeSessions,
      feedback: allFeedback,
      rubric_scores: allScores,
      score_calibration_gap:
        aiScore && mentorScore ? aiScore.total - mentorScore.total : null,
      hand_raises: handRaises,
      mentor_messages: messages,
    };
  }
}

function splitChunks(text: string, size: number): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) {
    out.push(text.slice(i, i + size));
  }
  return out;
}

function computeElapsedMinutes(isoTime?: string): number {
  if (!isoTime) return 0;
  const normalized = isoTime.includes("T") ? isoTime : isoTime.replace(" ", "T");
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, (Date.now() - ms) / 60000);
}
