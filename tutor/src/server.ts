import crypto from "node:crypto";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import type {
  StationNumber,
  TutorErrorCode,
  TutorErrorResponse,
} from "../../contracts/tutor-api.js";
import {
  AssignmentsEnrollmentsService,
  handleAssignmentsEnrollmentsRoute,
} from "./assignments-enrollments.js";
import {
  CatalogStudioService,
  handleCatalogStudioRoute,
  resolveWave4User,
} from "./catalog-studio.js";
import { CollabError, CollabHub, normalizeCollabRole } from "./collabHub.js";
import { CommunityHubService, handleCommunityHubRoute } from "./community-hub.js";
import type { RuntimeConfig } from "./config.js";
import {
  calibratePanel,
  simulatePanel,
  validateCalibrateRequest,
  validateSimulateRequest,
} from "./consumer-panel.js";
import { DeepTutorEngine, handleDeepTutorRoute } from "./deeptutor-engine.js";
import { TutorEngine, TutorHttpError } from "./engine.js";
import { LlmGatewayError } from "./llm.js";
import { handleClassroomRoute } from "./openmaic-classroom.js";
import type { PbProject, PbUser } from "./pb.js";
import { buildRsiTelemetryAsync, harvestRsiSignalsAsync } from "./rsi.js";

export function createTutorServer(cfg: RuntimeConfig, engine: TutorEngine): http.Server {
  const collabStorageDir = process.env.COLLAB_STORAGE_DIR
    ? path.resolve(process.env.COLLAB_STORAGE_DIR)
    : path.join(cfg.repoRoot, "tutor", "data", "collab-boards");
  const deepTutorStorageDir = process.env.DEEPTUTOR_MEMORY_DIR
    ? path.resolve(process.env.DEEPTUTOR_MEMORY_DIR)
    : path.join(cfg.repoRoot, "tutor", "data", "learner-memory");
  const classroomStorageDir = process.env.CLASSROOM_STORAGE_DIR
    ? path.resolve(process.env.CLASSROOM_STORAGE_DIR)
    : path.join(cfg.repoRoot, "tutor", "data", "classroom-sessions");
  const catalogContentDir = process.env.CATALOG_CONTENT_DIR
    ? path.resolve(process.env.CATALOG_CONTENT_DIR)
    : path.join(cfg.contentDir, "catalog");
  const studioStorageDir = process.env.STUDIO_STORAGE_DIR
    ? path.resolve(process.env.STUDIO_STORAGE_DIR)
    : path.join(cfg.repoRoot, "tutor", "data", "studio");
  const studioUploadDir = process.env.STUDIO_UPLOAD_DIR
    ? path.resolve(process.env.STUDIO_UPLOAD_DIR)
    : path.join(cfg.repoRoot, "tutor", "data", "uploads", "videos");
  const curriculumStorageDir = process.env.CURRICULUM_STORAGE_DIR
    ? path.resolve(process.env.CURRICULUM_STORAGE_DIR)
    : path.join(cfg.repoRoot, "tutor", "data", "curriculum");
  const communityStorageDir = process.env.COMMUNITY_STORAGE_DIR
    ? path.resolve(process.env.COMMUNITY_STORAGE_DIR)
    : path.join(cfg.repoRoot, "tutor", "data", "community");

  const catalogStudioService = new CatalogStudioService({
    catalogDir: catalogContentDir,
    storageDir: studioStorageDir,
    uploadDir: studioUploadDir,
    pb: engine.pb,
  });
  const assignmentsService = new AssignmentsEnrollmentsService({
    storageDir: curriculumStorageDir,
    catalogService: catalogStudioService,
    pb: engine.pb,
  });
  const communityHubService = new CommunityHubService({
    storageDir: communityStorageDir,
    catalogService: catalogStudioService,
    pb: engine.pb,
  });
  const deepTutorEngine = new DeepTutorEngine({
    pb: engine.pb,
    llm: engine.llm,
    cfg,
    storageDir: deepTutorStorageDir,
    corpusPath: cfg.corpusPath,
    contentDir: cfg.contentDir,
  });
  const collabHub = new CollabHub({
    storageDir: collabStorageDir,
    publicBaseUrl: cfg.publicBaseUrl,
    livekitUrl: process.env.LIVEKIT_URL,
    livekitApiKey: process.env.LIVEKIT_API_KEY,
    livekitApiSecret: process.env.LIVEKIT_API_SECRET,
  });

  const server = http.createServer(async (req, res) => {
    const requestId = `req_${crypto.randomBytes(6).toString("hex")}`;
    setCorsHeaders(req, res, cfg.corsOrigin);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const pathname = url.pathname;

    try {
      // 1. GET /health (无需鉴权)
      if (req.method === "GET" && pathname === "/health") {
        const health = await engine.getHealth();
        sendJson(res, 200, health);
        return;
      }

      // 显式拒绝任何 TTS 端点请求及暂缓开发的 C.5 焦点小组端点
      if (/tts|speak|read-aloud/i.test(pathname)) {
        throw new TutorHttpError(404, "NOT_FOUND", "全产品不做语音朗读（TTS）功能");
      }
      if (/focus-group/i.test(pathname)) {
        throw new TutorHttpError(404, "NOT_FOUND", "C.5 多分身焦点小组暂缓开发");
      }

      // D6 模块 B 公开免登录受访者回执查询与核销：GET|POST (/api/tutor)?/receipts/:token
      const publicReceiptMatch = /^(?:\/api\/tutor)?\/receipts\/([^/]+)$/.exec(pathname);
      if (publicReceiptMatch) {
        const receiptToken = decodeURIComponent(publicReceiptMatch[1]);
        if (req.method === "GET") {
          const out = await engine.d6.handleGetPublicReceipt(receiptToken);
          sendJson(res, 200, out);
          return;
        }
        if (req.method === "POST") {
          const body = await readJsonBody(req);
          const maybeBearer = extractBearerToken(req);
          const ua = String(req.headers["user-agent"] || "");
          const out = await engine.d6.handleSubmitPublicReceipt(
            receiptToken,
            body as never,
            maybeBearer,
            ua,
          );
          sendJson(res, 200, out);
          return;
        }
      }

      // D12：公开只读作品分享页（免登录查看）：GET (/api/tutor|/v1/tutor)?/portfolio-shares/:token
      const publicShareMatch = /^(?:\/(?:api|v1)\/tutor)?\/portfolio-shares\/([^/]+)$/.exec(pathname);
      if (req.method === "GET" && publicShareMatch) {
        const shareToken = decodeURIComponent(publicShareMatch[1]);
        const out = await engine.d6.handleGetPublicPortfolioShare(shareToken);
        sendJson(res, 200, out);
        return;
      }

      // D12：ArkheOS 盲审回调接口（支持 ARKHEOS_API_TOKEN 或 mentor/admin Bearer 鉴权）
      if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/bridge\/arkheos\/callback$/.test(pathname)) {
        const headerToken = String(req.headers["x-arkheos-token"] || "").trim();
        const bearer = extractBearerToken(req);
        let authorized = Boolean(
          cfg.arkheOsApiToken && (headerToken === cfg.arkheOsApiToken || bearer === cfg.arkheOsApiToken),
        );
        if (!authorized && bearer) {
          const authUser = await engine.pb.verifyUserToken(bearer);
          if (authUser && (authUser.role === "mentor" || authUser.role === "admin")) {
            authorized = true;
          }
        }
        if (!authorized) {
          throw new TutorHttpError(401, "UNAUTHORIZED", "缺少有效的 ArkheOS 回调令牌或导师/管理员令牌");
        }
        const body = await readJsonBody(req);
        const out = await engine.d6.handleArkheOsCallback(body as never);
        sendJson(res, 200, out);
        return;
      }

      // D9/D10/D12：Agentic RSI 管理接口强制鉴权（未携带 Token 返 401，非 mentor/admin 返 403，彻底关闭匿名放行）
      if (/^(?:\/(?:api|v1)\/tutor)?\/rsi(?:\/.*)?$/.test(pathname)) {
        const rsiToken = extractBearerToken(req);
        if (!rsiToken) {
          throw new TutorHttpError(401, "UNAUTHORIZED", "RSI 管理接口必须携带 PocketBase Bearer 令牌");
        }
        const authUser = await engine.pb.verifyUserToken(rsiToken);
        if (!authUser) {
          throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
        }
        if (authUser.role !== "mentor" && authUser.role !== "admin") {
          throw new TutorHttpError(403, "FORBIDDEN", "RSI 教研自迭代接口仅对导师（mentor）与管理员（admin）开放");
        }
        if (req.method === "GET" && /^(?:\/(?:api|v1)\/tutor)?\/rsi\/telemetry$/.test(pathname)) {
          const out = await buildRsiTelemetryAsync(cfg, engine.pb);
          sendJson(res, 200, out);
          return;
        }
        if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/rsi\/harvest$/.test(pathname)) {
          const body = await readJsonBody(req);
          const out = await harvestRsiSignalsAsync(body as never, { pb: engine.pb, cfg });
          sendJson(res, 200, out);
          return;
        }
        throw new TutorHttpError(404, "NOT_FOUND", `未知 RSI 接口: ${req.method} ${pathname}`);
      }

      // D11/D12：造物台反黑盒代码透视镜（兼容 /build/explain-code、/api/tutor/build/explain-code、/v1/tutor/build/explain-code）
      if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/build\/explain-code$/.test(pathname)) {
        const maybeToken = extractBearerToken(req);
        let authUser = null;
        if (maybeToken) {
          authUser = await engine.pb.verifyUserToken(maybeToken);
          if (!authUser) {
            throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
          }
        }
        const body = await readJsonBody(req);
        const out = await engine.d6.handleBuildExplainCode(authUser, body as never);
        sendJson(res, 200, out);
        return;
      }

      // D12：手绘草图真识图接口（兼容 /build/sketch-to-layout、/api/tutor/build/sketch-to-layout、/v1/tutor/build/sketch-to-layout）
      if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/build\/sketch-to-layout$/.test(pathname)) {
        const maybeToken = extractBearerToken(req);
        let authUser = null;
        if (maybeToken) {
          authUser = await engine.pb.verifyUserToken(maybeToken);
          if (!authUser) {
            throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
          }
        }
        const body = await readJsonBody(req);
        const out = await engine.d6.handleBuildSketchToLayout(authUser, body as never);
        sendJson(res, 200, out);
        return;
      }

      // D13：多人实时协作白板、2-4 人小队邀请加入、房间状态与 LiveKit 扩展 Token
      const collabInviteMatch = /^(?:\/(?:api|v1)\/tutor)?\/collab\/rooms\/([^/]+)\/invite$/.exec(pathname);
      if (req.method === "POST" && collabInviteMatch) {
        const maybeToken = extractBearerToken(req);
        let authUser = null;
        if (maybeToken) {
          authUser = await engine.pb.verifyUserToken(maybeToken);
          if (!authUser) {
            throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
          }
        }
        const body = await readJsonBody(req);
        const roomId = decodeURIComponent(collabInviteMatch[1]);
        const reqOrigin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
        const out = collabHub.createInvite({
          roomId,
          createdBy: authUser?.id || String(body.user_id || body.userId || "host"),
          creatorName: authUser?.name || String(body.nickname || body.name || "Host"),
          creatorRole: normalizeCollabRole(authUser?.role || (typeof body.role === "string" ? body.role : "student")),
          projectTitle: typeof body.project_title === "string" ? body.project_title : typeof body.projectTitle === "string" ? body.projectTitle : undefined,
          ttlMinutes: Number(body.ttl_minutes ?? body.ttlMinutes ?? 24 * 60),
          oneTime: Boolean(body.one_time ?? body.oneTime ?? false),
          requestOrigin: reqOrigin,
        });
        sendJson(res, 200, out);
        return;
      }

      if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/collab\/rooms\/join$/.test(pathname)) {
        const maybeToken = extractBearerToken(req);
        let authUser = null;
        if (maybeToken) {
          authUser = await engine.pb.verifyUserToken(maybeToken);
          if (!authUser) {
            throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
          }
        }
        const body = await readJsonBody(req);
        const out = collabHub.joinByInviteCode({
          code: String(body.code || ""),
          userId: authUser?.id || (typeof body.user_id === "string" ? body.user_id : typeof body.userId === "string" ? body.userId : undefined),
          nickname: String(body.nickname || body.name || authUser?.name || ""),
          role: typeof body.role === "string" ? body.role : authUser?.role,
        });
        sendJson(res, 200, out);
        return;
      }

      const collabStateMatch = /^(?:\/(?:api|v1)\/tutor)?\/collab\/rooms\/([^/]+)\/state$/.exec(pathname);
      if (req.method === "GET" && collabStateMatch) {
        const roomId = decodeURIComponent(collabStateMatch[1]);
        const out = collabHub.getRoomState(roomId);
        sendJson(res, 200, out);
        return;
      }

      const collabLivekitMatch = /^(?:\/(?:api|v1)\/tutor)?\/collab\/rooms\/([^/]+)\/livekit-token$/.exec(pathname);
      if (req.method === "POST" && collabLivekitMatch) {
        const maybeToken = extractBearerToken(req);
        let authUser = null;
        if (maybeToken) {
          authUser = await engine.pb.verifyUserToken(maybeToken);
          if (!authUser) {
            throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
          }
        }
        const body = await readJsonBody(req);
        const roomId = decodeURIComponent(collabLivekitMatch[1]);
        const out = collabHub.issueLiveKitToken({
          roomId,
          userId: authUser?.id || String(body.user_id || body.userId || "guest"),
          name: authUser?.name || String(body.nickname || body.name || "Guest"),
          role: normalizeCollabRole(authUser?.role || (typeof body.role === "string" ? body.role : "student")),
        });
        sendJson(res, 200, out);
        return;
      }

      // Route B：DeepTutor 双循环自适应导师引擎（兼容 /deeptutor/*、/api/tutor/deeptutor/*、/v1/tutor/deeptutor/*）
      if (/^(?:\/(?:api|v1)\/tutor)?\/deeptutor(?:\/.*)?$/.test(pathname)) {
        const maybeToken = extractBearerToken(req);
        let authUser: PbUser | null = null;
        if (maybeToken) {
          authUser = await engine.pb.verifyUserToken(maybeToken);
          if (!authUser) {
            throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
          }
        }
        const body =
          req.method === "POST" || req.method === "PATCH" || req.method === "PUT"
            ? await readJsonBody(req)
            : {};
        const handled = await handleDeepTutorRoute(req, res, pathname, body, {
          engine: deepTutorEngine,
          pb: authUser ? engine.pb : null,
          user: authUser,
          cfg,
          llm: engine.llm,
          url,
        });
        if (handled) return;
        throw new TutorHttpError(404, "NOT_FOUND", `未知 DeepTutor 接口: ${req.method} ${pathname}`);
      }

      // Route B：OpenMAIC 多智能体沉浸式互动课堂（兼容 /classroom/*、/api/tutor/classroom/*、/v1/tutor/classroom/*）
      // 含显式自愿按需课堂语音 POST .../classroom/voice（严禁用于知识卡，绝不匹配 /tts|speak|read-aloud/i）
      if (/^(?:\/(?:api|v1)\/tutor)?\/classroom(?:\/.*)?$/.test(pathname)) {
        const maybeToken = extractBearerToken(req);
        let authUser: PbUser | null = null;
        if (maybeToken) {
          authUser = await engine.pb.verifyUserToken(maybeToken);
          if (!authUser) {
            throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
          }
        }
        const body =
          req.method === "POST" || req.method === "PATCH" || req.method === "PUT"
            ? await readJsonBody(req)
            : {};
        const classroomUser = authUser ?? resolveDemoClassroomUser(req, url, body);
        const handled = await handleClassroomRoute(req, res, pathname, body, {
          user: classroomUser,
          cfg,
          pb: authUser ? engine.pb : null,
          llm: engine.llm,
          storageDir: classroomStorageDir,
          url,
        });
        if (handled) return;
        throw new TutorHttpError(404, "NOT_FOUND", `未知互动课堂接口: ${req.method} ${pathname}`);
      }

      // Wave 4：千课检索 + 课程/视频上传与合规改造向导（兼容 /api/tutor/* 与 /v1/tutor/*）
      if (/^(?:\/(?:api|v1)\/tutor)?\/(?:catalog|studio)(?:\/.*)?$/.test(pathname)) {
        const resolveActor = async (body: Record<string, unknown>): Promise<PbUser> => {
          const maybeToken = extractBearerToken(req);
          let authUser: PbUser | null = null;
          if (maybeToken) {
            authUser = await engine.pb.verifyUserToken(maybeToken);
            if (!authUser) {
              throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
            }
          }
          return resolveWave4User(req, url, body, authUser);
        };
        const handled = await handleCatalogStudioRoute(
          req,
          res,
          pathname,
          url,
          catalogStudioService,
          resolveActor,
        );
        if (handled) return;
        throw new TutorHttpError(404, "NOT_FOUND", `未知千课/工坊接口: ${req.method} ${pathname}`);
      }

      // Wave 4：导师指派 + 学生自主选课 + 我的课表合并视图（兼容 /api/tutor/* 与 /v1/tutor/*）
      if (/^(?:\/(?:api|v1)\/tutor)?\/(?:assignments|enrollments|my-curriculum)(?:\/.*)?$/.test(pathname)) {
        const resolveActor = async (body: Record<string, unknown>): Promise<PbUser> => {
          const maybeToken = extractBearerToken(req);
          let authUser: PbUser | null = null;
          if (maybeToken) {
            authUser = await engine.pb.verifyUserToken(maybeToken);
            if (!authUser) {
              throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
            }
          }
          return resolveWave4User(req, url, body, authUser);
        };
        const handled = await handleAssignmentsEnrollmentsRoute(
          req,
          res,
          pathname,
          url,
          assignmentsService,
          () => readJsonBody(req),
          resolveActor,
        );
        if (handled) return;
        throw new TutorHttpError(404, "NOT_FOUND", `未知选课/指派接口: ${req.method} ${pathname}`);
      }

      // Wave 4：Datawhale 式开源学习社区（组队学习营 + 公开打卡 + 共创提案 + 4行复现问答 + 排行榜）
      if (/^(?:\/(?:api|v1)\/tutor)?\/community(?:\/.*)?$/.test(pathname)) {
        const resolveActor = async (body: Record<string, unknown>): Promise<PbUser> => {
          const maybeToken = extractBearerToken(req);
          let authUser: PbUser | null = null;
          if (maybeToken) {
            authUser = await engine.pb.verifyUserToken(maybeToken);
            if (!authUser) {
              throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
            }
          }
          return resolveWave4User(req, url, body, authUser);
        };
        const handled = await handleCommunityHubRoute(
          req,
          res,
          pathname,
          url,
          communityHubService,
          () => readJsonBody(req),
          resolveActor,
        );
        if (handled) return;
        throw new TutorHttpError(404, "NOT_FOUND", `未知社区接口: ${req.method} ${pathname}`);
      }

      // 其余接口必须携带 PocketBase Bearer Token
      const token = extractBearerToken(req);
      if (!token) {
        throw new TutorHttpError(401, "UNAUTHORIZED", "缺少 PocketBase Bearer 令牌");
      }
      const user = await engine.pb.verifyUserToken(token);
      if (!user) {
        throw new TutorHttpError(401, "UNAUTHORIZED", "PocketBase 令牌无效或已过期");
      }

      // 2. POST /api/tutor/explain (SSE)
      if (req.method === "POST" && pathname === "/api/tutor/explain") {
        const body = await readJsonBody(req);
        startSse(res);
        try {
          await engine.handleExplain(user, body as never, (ev) => {
            writeSseEvent(res, ev.event, ev.data);
          });
        } catch (err) {
          const errBody = toErrorResponse(err, requestId);
          writeSseEvent(res, "error", errBody.error);
        }
        res.end();
        return;
      }

      // 3. GET /api/tutor/proactive-check
      if (req.method === "GET" && pathname === "/api/tutor/proactive-check") {
        const projectId = url.searchParams.get("project_id") || "";
        const station = Number(url.searchParams.get("station") || "2") as StationNumber;
        if (!projectId) {
          throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少 project_id");
        }
        const out = await engine.handleProactiveCheck(user, projectId, station);
        sendJson(res, 200, out);
        return;
      }

      // 4. POST /api/tutor/roleplay/start
      if (req.method === "POST" && pathname === "/api/tutor/roleplay/start") {
        const body = await readJsonBody(req);
        const out = await engine.handleRoleplayStart(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      // 5. POST /api/tutor/roleplay/turn (SSE)
      if (req.method === "POST" && pathname === "/api/tutor/roleplay/turn") {
        const body = await readJsonBody(req);
        startSse(res);
        try {
          await engine.handleRoleplayTurn(user, body as never, (ev) => {
            writeSseEvent(res, ev.event, ev.data);
          });
        } catch (err) {
          const errBody = toErrorResponse(err, requestId);
          writeSseEvent(res, "error", errBody.error);
        }
        res.end();
        return;
      }

      // 6. POST /api/tutor/roleplay/end
      if (req.method === "POST" && pathname === "/api/tutor/roleplay/end") {
        const body = await readJsonBody(req);
        const out = await engine.handleRoleplayEnd(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      // 7. POST /api/tutor/preview
      if (req.method === "POST" && pathname === "/api/tutor/preview") {
        const body = await readJsonBody(req);
        const out = await engine.handlePreview(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      // 8. POST /api/tutor/transcribe (ASR only, NO TTS)
      if (req.method === "POST" && pathname === "/api/tutor/transcribe") {
        const raw = await readRawBody(req, 21 * 1024 * 1024);
        const contentType = String(req.headers["content-type"] || "audio/webm");
        const out = await engine.handleTranscribe(raw, "recording.webm", contentType);
        sendJson(res, 200, out);
        return;
      }

      // 9. GET /api/mentor/stuck-queue (D4 导师台卡住分排序)
      if (req.method === "GET" && pathname === "/api/mentor/stuck-queue") {
        const out = await engine.handleMentorStuckQueue(user);
        sendJson(res, 200, out);
        return;
      }

      // 10. GET /api/mentor/takeover/:projectId (D4 导师接手 < 2s)
      const takeoverMatch = /^\/api\/mentor\/takeover\/([^/]+)$/.exec(pathname);
      if (req.method === "GET" && takeoverMatch) {
        const out = await engine.handleMentorTakeover(user, decodeURIComponent(takeoverMatch[1]));
        sendJson(res, 200, out);
        return;
      }

      // ==================== D6 新增接口（支持 /api/tutor/* 与短路径双路由） ====================

      // 11. D6 模块 B：POST (/api/tutor)?/receipts（签发 72h 一次性受访者回执）
      if (req.method === "POST" && /^(?:\/api\/tutor)?\/receipts$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleCreateReceipt(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      // 12. D6 模块 C.1–C.2：POST (/api/tutor)?/twins 与 /twins/:id/chat
      if (req.method === "POST" && /^(?:\/api\/tutor)?\/twins$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleCreateTwin(user, body as never);
        sendJson(res, 200, out);
        return;
      }
      const twinChatMatch = /^(?:\/api\/tutor)?\/twins\/([^/]+)\/chat$/.exec(pathname);
      if (req.method === "POST" && twinChatMatch) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleTwinChat(
          user,
          decodeURIComponent(twinChatMatch[1]),
          body as never,
        );
        sendJson(res, 200, out);
        return;
      }

      // 13. D6 模块 C.3–C.4：predictions 创建、修改（锁定后 409）、锁定、实测回填
      if (req.method === "POST" && /^(?:\/api\/tutor)?\/predictions$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleCreatePrediction(user, body as never);
        sendJson(res, 200, out);
        return;
      }
      const predLockMatch = /^(?:\/api\/tutor)?\/predictions\/([^/]+)\/lock$/.exec(pathname);
      if (req.method === "POST" && predLockMatch) {
        const out = await engine.d6.handleLockPrediction(
          user,
          decodeURIComponent(predLockMatch[1]),
        );
        sendJson(res, 200, out);
        return;
      }
      const predActualMatch = /^(?:\/api\/tutor)?\/predictions\/([^/]+)\/actual$/.exec(pathname);
      if (req.method === "POST" && predActualMatch) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleSubmitPredictionActual(
          user,
          decodeURIComponent(predActualMatch[1]),
          body as never,
        );
        sendJson(res, 200, out);
        return;
      }
      const predUpdateMatch = /^(?:\/api\/tutor)?\/predictions\/([^/]+)$/.exec(pathname);
      if (req.method === "PATCH" && predUpdateMatch) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleUpdatePrediction(
          user,
          decodeURIComponent(predUpdateMatch[1]),
          body as never,
        );
        sendJson(res, 200, out);
        return;
      }

      // 14. D6 模块 D：POST (/api/tutor)?/build/generate 与 /build/exam
      if (req.method === "POST" && /^(?:\/api\/tutor)?\/build\/generate$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleBuildGenerate(user, body as never);
        sendJson(res, 200, out);
        return;
      }
      if (req.method === "POST" && /^(?:\/api\/tutor)?\/build\/exam$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleBuildExam(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      // 15. C.5 多消费者分身试卖沙盘：POST (/api/tutor)?/panel/simulate 与 /panel/calibrate
      if (req.method === "POST" && /^(?:\/api\/tutor)?\/panel\/simulate$/.test(pathname)) {
        const body = await readJsonBody(req);
        const validated = validateSimulateRequest(body);
        const proj = await engine.pb.getRecord<PbProject>("projects", validated.project_id);
        if (!proj) {
          throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
        }
        if ((user.role === "kid" || user.role === "adult" || user.role === "parent") && proj.owner !== user.id) {
          throw new TutorHttpError(403, "FORBIDDEN", "无权访问其他用户的项目");
        }
        const out = simulatePanel(validated);
        sendJson(res, 200, out);
        return;
      }
      if (req.method === "POST" && /^(?:\/api\/tutor)?\/panel\/calibrate$/.test(pathname)) {
        const body = await readJsonBody(req);
        const validated = validateCalibrateRequest(body);
        const proj = await engine.pb.getRecord<PbProject>("projects", validated.project_id);
        if (!proj) {
          throw new TutorHttpError(404, "NOT_FOUND", "项目不存在");
        }
        if ((user.role === "kid" || user.role === "adult" || user.role === "parent") && proj.owner !== user.id) {
          throw new TutorHttpError(403, "FORBIDDEN", "无权访问其他用户的项目");
        }
        const out = calibratePanel(validated);
        sendJson(res, 200, out);
        return;
      }

      // 16. D12/D14：ArkheCamp ↔ ArkheOS 盲审交接接口（POST (/api/tutor|/v1/tutor)?/bridge/arkheos/handoff）
      if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/bridge\/arkheos\/handoff$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleArkheOsHandoff(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      // 16b. D14：ArkheCamp -> ArkheCoplay 独立单页打包导出与直发（POST (/api/tutor|/v1/tutor)?/bridge/coplay/export）
      if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/bridge\/coplay\/export$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleCoplayExport(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      // 17. D12：创建公开只读作品分享链接（POST (/api/tutor|/v1/tutor)?/portfolio-shares）
      if (req.method === "POST" && /^(?:\/(?:api|v1)\/tutor)?\/portfolio-shares$/.test(pathname)) {
        const body = await readJsonBody(req);
        const out = await engine.d6.handleCreatePortfolioShare(user, body as never);
        sendJson(res, 200, out);
        return;
      }

      throw new TutorHttpError(404, "NOT_FOUND", `未知接口: ${req.method} ${pathname}`);
    } catch (err) {
      if (!res.headersSent) {
        const errBody = toErrorResponse(err, requestId);
        const status =
          err instanceof TutorHttpError
            ? err.httpStatus
            : err instanceof CollabError
              ? err.httpStatus
              : errBody.error.code === "MODEL_UNAVAILABLE"
                ? 503
                : errBody.error.code === "MODEL_OUTPUT_INVALID"
                  ? 502
                  : 500;
        sendJson(res, status, errBody);
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  collabHub.attachToHttpServer(server);
  server.on("close", () => {
    collabHub.close();
  });
  return server;
}

function setCorsHeaders(req: IncomingMessage, res: ServerResponse, configuredOrigin: string): void {
  const reqOrigin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  let allowOrigin = configuredOrigin || "*";
  if (configuredOrigin === "*") {
    allowOrigin = reqOrigin || "*";
  } else {
    const allowed = configuredOrigin.split(",").map((s) => s.trim()).filter(Boolean);
    const isLocalDev = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(reqOrigin);
    if (reqOrigin && (allowed.includes(reqOrigin) || (isLocalDev && allowed.some((o) => /127\.0\.0\.1|localhost/.test(o))))) {
      allowOrigin = reqOrigin;
    } else if (allowed[0]) {
      allowOrigin = allowed[0];
    }
  }
  res.setHeader("Access-Control-Allow-Origin", allowOrigin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Accept, Range, X-Arkhe-Locale, X-Arkhe-Audience, X-ArkheOS-Token, X-Demo-Role, X-Demo-User-Id, X-Filename",
  );
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Type, Content-Disposition, Content-Range, Accept-Ranges, Content-Length",
  );
}

function resolveDemoClassroomUser(
  req: IncomingMessage,
  url: URL,
  body: Record<string, unknown>,
): PbUser {
  const rawRequested =
    (typeof body.user_id === "string"
      ? body.user_id
      : typeof body.userId === "string"
        ? body.userId
        : "") ||
    url.searchParams.get("user_id") ||
    url.searchParams.get("userId") ||
    "";
  const cleaned = rawRequested.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const safeId = cleaned && /^(?:demo|guest)[_-]/i.test(cleaned) ? cleaned : "demo_guest";
  const headerLocale = String(req.headers["x-arkhe-locale"] || "").trim();
  const headerAudience = String(req.headers["x-arkhe-audience"] || "").trim();
  const track =
    headerAudience === "track_a" ||
    headerAudience === "track_b" ||
    headerAudience === "track_c" ||
    headerAudience === "adult" ||
    headerAudience === "junior" ||
    headerAudience === "senior"
      ? headerAudience
      : "adult";
  return {
    id: safeId,
    email: `${safeId}@demo.local`,
    name: safeId === "demo_guest" ? "Demo Learner" : safeId,
    role: "adult",
    track,
    locale: headerLocale === "en-US" ? "en-US" : "zh-CN",
  };
}

function extractBearerToken(req: IncomingMessage): string {
  const auth = req.headers.authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  return m ? m[1].trim() : "";
}

function startSse(res: ServerResponse): void {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
}

function writeSseEvent(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function toErrorResponse(err: unknown, requestId: string): TutorErrorResponse {
  if (err instanceof TutorHttpError) {
    return {
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        request_id: requestId,
      },
    };
  }
  if (err instanceof CollabError) {
    return {
      error: {
        code: (err.httpStatus === 404 ? "NOT_FOUND" : err.httpStatus === 409 ? "CONFLICT" : "VALIDATION_ERROR") as TutorErrorCode,
        message: err.message,
        details: { collab_code: err.code },
        request_id: requestId,
      },
    };
  }
  if (err instanceof LlmGatewayError) {
    const code: TutorErrorCode =
      err.opts.code === "MODEL_OUTPUT_INVALID" ? "MODEL_OUTPUT_INVALID" : "MODEL_UNAVAILABLE";
    return {
      error: {
        code,
        message: err.message,
        request_id: requestId,
      },
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  const code: TutorErrorCode = msg.startsWith("MODEL_UNAVAILABLE") ? "MODEL_UNAVAILABLE" : "INTERNAL_ERROR";
  return {
    error: {
      code,
      message: msg,
      request_id: requestId,
    },
  };
}

async function readRawBody(req: IncomingMessage, maxBytes = 5 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体超过大小限制");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readRawBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString("utf-8")) as Record<string, unknown>;
  } catch {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体不是合法 JSON");
  }
}
