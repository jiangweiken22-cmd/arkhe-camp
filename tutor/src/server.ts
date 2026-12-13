import crypto from "node:crypto";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type {
  StationNumber,
  TutorErrorCode,
  TutorErrorResponse,
} from "../../contracts/tutor-api.js";
import type { RuntimeConfig } from "./config.js";
import { TutorEngine, TutorHttpError } from "./engine.js";

export function createTutorServer(cfg: RuntimeConfig, engine: TutorEngine): http.Server {
  return http.createServer(async (req, res) => {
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

      // 显式拒绝任何 TTS 端点请求
      if (/tts|speak|read-aloud/i.test(pathname)) {
        throw new TutorHttpError(404, "NOT_FOUND", "全产品不做语音朗读（TTS）功能");
      }

      // 其余 /api/* 接口必须携带 PocketBase Bearer Token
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

      throw new TutorHttpError(404, "NOT_FOUND", `未知接口: ${req.method} ${pathname}`);
    } catch (err) {
      if (!res.headersSent) {
        const status = err instanceof TutorHttpError ? err.httpStatus : 500;
        sendJson(res, status, toErrorResponse(err, requestId));
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });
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
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");
  res.setHeader("Access-Control-Expose-Headers", "Content-Type");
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
  const msg = err instanceof Error ? err.message : String(err);
  const code: TutorErrorCode = msg === "MODEL_UNAVAILABLE" ? "MODEL_UNAVAILABLE" : "INTERNAL_ERROR";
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
