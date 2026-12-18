import crypto from "node:crypto";
import fs from "node:fs";
import type http from "node:http";
import type { IncomingMessage } from "node:http";
import path from "node:path";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import * as Y from "yjs";

export type CollabRole = "mentor" | "student" | "adult";

export interface PeerCursor {
  x: number;
  y: number;
  button?: "up" | "down";
}

export interface PeerRtcState {
  joined: boolean;
  audioEnabled: boolean;
  muted: boolean;
  speaking: boolean;
  screenSharing: boolean;
}

export interface CollabPeerInfo {
  clientId: string;
  userId: string;
  name: string;
  role: CollabRole;
  color: string;
  cursor: PeerCursor | null;
  rtc: PeerRtcState;
  joinedAt: string;
}

export interface TeamMemberRecord {
  userId: string;
  name: string;
  role: CollabRole;
  color: string;
  joinedAt: string;
  lastSeenAt: string;
  viaCode?: string;
}

export interface CollabChatMessage {
  id: string;
  roomId: string;
  userId: string;
  name: string;
  role: CollabRole;
  color: string;
  text: string;
  mentions: string[];
  createdAt: string;
}

export interface MentorViewportState {
  active: boolean;
  mentorClientId: string;
  mentorUserId: string;
  mentorName: string;
  scrollX: number;
  scrollY: number;
  zoom: number;
  note?: string;
  pointer?: { x: number; y: number } | null;
  updatedAt: string;
}

export interface RoomInviteRecord {
  code: string;
  roomId: string;
  projectTitle?: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  oneTime: boolean;
  usedCount: number;
  consumed: boolean;
}

interface PersistedRoomMeta {
  roomId: string;
  projectTitle?: string;
  members: TeamMemberRecord[];
  messages: CollabChatMessage[];
  invites: RoomInviteRecord[];
  updatedAt: string;
}

interface SocketSession {
  ws: WebSocket;
  peer: CollabPeerInfo;
}

interface ActiveRoom {
  roomId: string;
  doc: Y.Doc;
  sockets: Map<string, SocketSession>;
  meta: PersistedRoomMeta;
  mentorViewport: MentorViewportState | null;
  saveBoardTimer: ReturnType<typeof setTimeout> | null;
  saveMetaTimer: ReturnType<typeof setTimeout> | null;
  boardDirty: boolean;
  metaDirty: boolean;
}

export interface CollabHubOptions {
  storageDir: string;
  publicBaseUrl?: string;
  debounceMs?: number;
  maxTeamMembers?: number;
  maxRtcPeers?: number;
  livekitUrl?: string;
  livekitApiKey?: string;
  livekitApiSecret?: string;
}

export interface InviteResult {
  room_id: string;
  code: string;
  invite_url: string;
  expires_at: string;
  one_time: boolean;
  max_team_members: number;
}

export interface JoinRoomResult {
  room_id: string;
  code: string;
  project_title?: string;
  member: TeamMemberRecord;
  members: TeamMemberRecord[];
  team_count: number;
  max_team_members: number;
  online_count: number;
}

export interface RoomStateResult {
  room_id: string;
  project_title?: string;
  members: TeamMemberRecord[];
  team_count: number;
  max_team_members: number;
  online_count: number;
  online_peers: CollabPeerInfo[];
  messages: CollabChatMessage[];
  mentor_viewport: MentorViewportState | null;
  snapshot_meta: {
    exists: boolean;
    bytes: number;
    updated_at: string | null;
    element_count: number;
  };
  active_invite_count: number;
  livekit_enabled: boolean;
}

export interface LiveKitTokenResult {
  configured: boolean;
  mode: "livekit" | "webrtc-mesh";
  room_id: string;
  url?: string;
  token?: string;
  expires_in_seconds?: number;
}

export class CollabError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CollabError";
  }
}

const PEER_PALETTE = [
  "#c84b15", // terracotta signal
  "#0f5c66", // deep teal ai-core
  "#1b7f56", // emerald evidence
  "#6d4aff", // indigo studio
  "#b45309", // warm amber
  "#0284c7", // sky cobalt
  "#9333ea", // plum
  "#0d9488", // jade
];

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function sanitizeRoomId(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  if (!cleaned) {
    throw new CollabError(400, "INVALID_ROOM_ID", "房间 ID 无效 / Invalid room ID");
  }
  return cleaned;
}

export function normalizeCollabRole(raw?: string | null): CollabRole {
  const v = String(raw || "").trim().toLowerCase();
  if (v === "mentor" || v === "admin" || v === "teacher") return "mentor";
  if (v === "adult") return "adult";
  return "student";
}

function pickPeerColor(seed: string, role: CollabRole): string {
  if (role === "mentor") return "#dc2626";
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PEER_PALETTE[h % PEER_PALETTE.length];
}

function generateInviteCode(length = 6): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return out;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf-8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function signHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = base64UrlEncode(crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

export class CollabHub {
  private readonly storageDir: string;
  private readonly publicBaseUrl: string;
  private readonly debounceMs: number;
  private readonly maxTeamMembers: number;
  private readonly maxRtcPeers: number;
  private readonly livekitUrl: string;
  private readonly livekitApiKey: string;
  private readonly livekitApiSecret: string;

  private readonly wss: WebSocketServer;
  private readonly rooms = new Map<string, ActiveRoom>();
  private readonly inviteIndex = new Map<string, string>(); // CODE -> roomId

  constructor(options: CollabHubOptions) {
    this.storageDir = path.resolve(options.storageDir);
    this.publicBaseUrl = (options.publicBaseUrl || "").trim().replace(/\/+$/, "");
    this.debounceMs = Math.max(20, options.debounceMs ?? 300);
    this.maxTeamMembers = Math.max(2, options.maxTeamMembers ?? 4);
    this.maxRtcPeers = Math.max(2, options.maxRtcPeers ?? 8);
    this.livekitUrl = (options.livekitUrl || "").trim();
    this.livekitApiKey = (options.livekitApiKey || "").trim();
    this.livekitApiSecret = (options.livekitApiSecret || "").trim();

    fs.mkdirSync(this.storageDir, { recursive: true });
    this.hydrateInviteIndexFromDisk();

    this.wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
  }

  private boardFilePath(roomId: string): string {
    return path.join(this.storageDir, `${roomId}.bin`);
  }

  private metaFilePath(roomId: string): string {
    return path.join(this.storageDir, `${roomId}.meta.json`);
  }

  private hydrateInviteIndexFromDisk(): void {
    try {
      if (!fs.existsSync(this.storageDir)) return;
      const files = fs.readdirSync(this.storageDir);
      for (const file of files) {
        if (!file.endsWith(".meta.json")) continue;
        try {
          const raw = fs.readFileSync(path.join(this.storageDir, file), "utf-8");
          const parsed = JSON.parse(raw) as PersistedRoomMeta;
          if (parsed && parsed.roomId && Array.isArray(parsed.invites)) {
            for (const inv of parsed.invites) {
              if (inv?.code) {
                this.inviteIndex.set(inv.code.toUpperCase(), parsed.roomId);
              }
            }
          }
        } catch {
          // ignore malformed metadata files
        }
      }
    } catch {
      // ignore disk scan errors
    }
  }

  private getOrLoadRoom(rawRoomId: string): ActiveRoom {
    const roomId = sanitizeRoomId(rawRoomId);
    const existing = this.rooms.get(roomId);
    if (existing) return existing;

    const doc = new Y.Doc();
    const binPath = this.boardFilePath(roomId);
    if (fs.existsSync(binPath)) {
      try {
        const snapshot = fs.readFileSync(binPath);
        if (snapshot.length > 0) {
          Y.applyUpdate(doc, new Uint8Array(snapshot), "disk");
        }
      } catch {
        // corrupt snapshot: start clean
      }
    }

    let meta: PersistedRoomMeta = {
      roomId,
      members: [],
      messages: [],
      invites: [],
      updatedAt: new Date().toISOString(),
    };
    const metaPath = this.metaFilePath(roomId);
    if (fs.existsSync(metaPath)) {
      try {
        const raw = fs.readFileSync(metaPath, "utf-8");
        const parsed = JSON.parse(raw) as Partial<PersistedRoomMeta>;
        meta = {
          roomId,
          projectTitle: typeof parsed.projectTitle === "string" ? parsed.projectTitle : undefined,
          members: Array.isArray(parsed.members) ? parsed.members : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-200) : [],
          invites: Array.isArray(parsed.invites) ? parsed.invites : [],
          updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
        };
      } catch {
        // start with default meta
      }
    }

    for (const inv of meta.invites) {
      if (inv?.code) this.inviteIndex.set(inv.code.toUpperCase(), roomId);
    }

    const room: ActiveRoom = {
      roomId,
      doc,
      sockets: new Map(),
      meta,
      mentorViewport: null,
      saveBoardTimer: null,
      saveMetaTimer: null,
      boardDirty: false,
      metaDirty: false,
    };

    doc.on("update", (_update: Uint8Array, origin: unknown) => {
      if (origin === "disk") return;
      this.scheduleBoardSave(room);
    });

    this.rooms.set(roomId, room);
    return room;
  }

  private scheduleBoardSave(room: ActiveRoom): void {
    room.boardDirty = true;
    if (room.saveBoardTimer) clearTimeout(room.saveBoardTimer);
    room.saveBoardTimer = setTimeout(() => {
      room.saveBoardTimer = null;
      this.flushBoardSync(room);
    }, this.debounceMs);
  }

  private scheduleMetaSave(room: ActiveRoom): void {
    room.metaDirty = true;
    room.meta.updatedAt = new Date().toISOString();
    if (room.saveMetaTimer) clearTimeout(room.saveMetaTimer);
    room.saveMetaTimer = setTimeout(() => {
      room.saveMetaTimer = null;
      this.flushMetaSync(room);
    }, Math.min(120, this.debounceMs));
  }

  private flushBoardSync(room: ActiveRoom): void {
    if (room.saveBoardTimer) {
      clearTimeout(room.saveBoardTimer);
      room.saveBoardTimer = null;
    }
    if (!room.boardDirty) return;
    fs.mkdirSync(this.storageDir, { recursive: true });
    const update = Y.encodeStateAsUpdate(room.doc);
    const target = this.boardFilePath(room.roomId);
    const tmp = `${target}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(update));
    fs.renameSync(tmp, target);
    room.boardDirty = false;
  }

  private flushMetaSync(room: ActiveRoom): void {
    if (room.saveMetaTimer) {
      clearTimeout(room.saveMetaTimer);
      room.saveMetaTimer = null;
    }
    if (!room.metaDirty) return;
    fs.mkdirSync(this.storageDir, { recursive: true });
    const target = this.metaFilePath(room.roomId);
    const tmp = `${target}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(room.meta, null, 2), "utf-8");
    fs.renameSync(tmp, target);
    room.metaDirty = false;
  }

  public flushRoom(rawRoomId: string): void {
    const roomId = sanitizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.flushBoardSync(room);
    this.flushMetaSync(room);
  }

  public flushAll(): void {
    for (const room of this.rooms.values()) {
      this.flushBoardSync(room);
      this.flushMetaSync(room);
    }
  }

  public close(): void {
    this.flushAll();
    for (const room of this.rooms.values()) {
      for (const session of room.sockets.values()) {
        try {
          session.ws.close(1001, "Server shutting down");
        } catch {
          // ignore
        }
      }
      room.sockets.clear();
      room.doc.destroy();
    }
    this.rooms.clear();
    try {
      this.wss.close();
    } catch {
      // ignore
    }
  }

  public attachToHttpServer(server: http.Server): void {
    server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      const match = /^(?:\/(?:api|v1)\/tutor)?\/ws\/collab\/([^/]+)$/.exec(url.pathname);
      if (!match) {
        socket.destroy();
        return;
      }

      let roomId: string;
      try {
        roomId = sanitizeRoomId(decodeURIComponent(match[1]));
      } catch {
        socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
        socket.destroy();
        return;
      }

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.handleConnection(ws, roomId, url);
      });
    });
  }

  private handleConnection(ws: WebSocket, roomId: string, url: URL): void {
    const room = this.getOrLoadRoom(roomId);
    const clientId = `cl_${crypto.randomBytes(5).toString("hex")}`;
    const role = normalizeCollabRole(url.searchParams.get("role"));
    const userId =
      (url.searchParams.get("userId") || "").trim().slice(0, 80) ||
      `usr_${crypto.randomBytes(4).toString("hex")}`;
    const name =
      (url.searchParams.get("name") || "").trim().slice(0, 60) ||
      (role === "mentor" ? "Mentor" : "Teammate");
    const colorParam = (url.searchParams.get("color") || "").trim();
    const color = /^#[0-9a-fA-F]{6}$/.test(colorParam) ? colorParam : pickPeerColor(userId || name, role);

    const peer: CollabPeerInfo = {
      clientId,
      userId,
      name,
      role,
      color,
      cursor: null,
      rtc: {
        joined: false,
        audioEnabled: false,
        muted: true,
        speaking: false,
        screenSharing: false,
      },
      joinedAt: new Date().toISOString(),
    };

    const session: SocketSession = { ws, peer };
    room.sockets.set(clientId, session);

    // Ensure connected peer is tracked in members if room has capacity (or is mentor / already member)
    this.upsertMemberIfEligible(room, { userId, name, role, color });

    const yjsStateBase64 = Buffer.from(Y.encodeStateAsUpdate(room.doc)).toString("base64");
    const peersList = this.getOnlinePeers(room);
    this.sendJson(ws, {
      type: "collab.welcome",
      roomId: room.roomId,
      clientId,
      user: peer,
      peers: peersList,
      members: room.meta.members,
      messages: room.meta.messages.slice(-80),
      yjsStateBase64,
      mentorViewport: room.mentorViewport,
      rtcPeers: peersList.filter((p) => p.rtc.joined),
    });

    this.broadcast(
      room,
      {
        type: "peers.update",
        roomId: room.roomId,
        peers: peersList,
        members: room.meta.members,
      },
      clientId,
    );

    ws.on("message", (raw) => {
      this.handleWsMessage(room, session, raw);
    });

    ws.on("close", () => {
      const wasRtc = session.peer.rtc.joined;
      room.sockets.delete(clientId);

      if (wasRtc) {
        this.broadcast(room, {
          type: "rtc.peer-left",
          roomId: room.roomId,
          clientId,
          userId: session.peer.userId,
        });
      }

      if (room.mentorViewport && room.mentorViewport.mentorClientId === clientId) {
        room.mentorViewport = { ...room.mentorViewport, active: false, updatedAt: new Date().toISOString() };
        this.broadcast(room, {
          type: "mentor.viewport",
          roomId: room.roomId,
          viewport: room.mentorViewport,
        });
      }

      const remaining = this.getOnlinePeers(room);
      this.broadcast(room, {
        type: "peers.update",
        roomId: room.roomId,
        peers: remaining,
        members: room.meta.members,
      });

      // Flush snapshot & metadata when everyone leaves so persistence is guaranteed immediately
      if (room.sockets.size === 0) {
        this.flushBoardSync(room);
        this.flushMetaSync(room);
      }
    });

    ws.on("error", () => {
      // handled by close
    });
  }

  private handleWsMessage(room: ActiveRoom, session: SocketSession, raw: unknown): void {
    let msg: Record<string, unknown>;
    try {
      const text = typeof raw === "string" ? raw : Buffer.isBuffer(raw) ? raw.toString("utf-8") : String(raw);
      msg = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg.type || "");
    const { peer } = session;

    if (type === "ping") {
      this.sendJson(session.ws, { type: "pong", ts: Date.now() });
      return;
    }

    if (type === "yjs.update") {
      const b64 = typeof msg.updateBase64 === "string" ? msg.updateBase64 : "";
      if (!b64) return;
      try {
        const bytes = new Uint8Array(Buffer.from(b64, "base64"));
        if (bytes.length === 0) return;
        Y.applyUpdate(room.doc, bytes, session.ws);
        this.broadcast(
          room,
          {
            type: "yjs.update",
            roomId: room.roomId,
            originClientId: peer.clientId,
            updateBase64: b64,
          },
          peer.clientId,
        );
      } catch {
        // ignore malformed update
      }
      return;
    }

    if (type === "awareness.update") {
      if (msg.cursor === null) {
        peer.cursor = null;
      } else if (msg.cursor && typeof msg.cursor === "object") {
        const c = msg.cursor as Record<string, unknown>;
        const x = Number(c.x);
        const y = Number(c.y);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          peer.cursor = {
            x,
            y,
            button: c.button === "down" ? "down" : "up",
          };
        }
      }
      if (typeof msg.name === "string" && msg.name.trim()) {
        peer.name = msg.name.trim().slice(0, 60);
      }
      this.broadcast(
        room,
        {
          type: "awareness.update",
          roomId: room.roomId,
          clientId: peer.clientId,
          userId: peer.userId,
          name: peer.name,
          role: peer.role,
          color: peer.color,
          cursor: peer.cursor,
        },
        peer.clientId,
      );
      return;
    }

    if (type === "mentor.viewport") {
      const active = Boolean(msg.active);
      const scrollX = Number(msg.scrollX) || 0;
      const scrollY = Number(msg.scrollY) || 0;
      const zoom = Number(msg.zoom) || 1;
      const note = typeof msg.note === "string" ? msg.note.trim().slice(0, 200) : undefined;
      let pointer: { x: number; y: number } | null = null;
      if (msg.pointer && typeof msg.pointer === "object") {
        const p = msg.pointer as Record<string, unknown>;
        if (Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
          pointer = { x: Number(p.x), y: Number(p.y) };
        }
      }
      const viewport: MentorViewportState = {
        active,
        mentorClientId: peer.clientId,
        mentorUserId: peer.userId,
        mentorName: peer.name,
        scrollX,
        scrollY,
        zoom: Math.max(0.1, Math.min(8, zoom)),
        note,
        pointer,
        updatedAt: new Date().toISOString(),
      };
      room.mentorViewport = viewport;
      this.broadcast(room, {
        type: "mentor.viewport",
        roomId: room.roomId,
        viewport,
      });
      return;
    }

    if (type === "chat.send") {
      const text = typeof msg.text === "string" ? msg.text.trim().slice(0, 1000) : "";
      if (!text) return;
      const mentions = Array.isArray(msg.mentions)
        ? msg.mentions.map((m) => String(m).trim()).filter(Boolean).slice(0, 10)
        : [];
      const chatMsg: CollabChatMessage = {
        id: `msg_${crypto.randomBytes(6).toString("hex")}`,
        roomId: room.roomId,
        userId: peer.userId,
        name: peer.name,
        role: peer.role,
        color: peer.color,
        text,
        mentions,
        createdAt: new Date().toISOString(),
      };
      room.meta.messages.push(chatMsg);
      if (room.meta.messages.length > 200) {
        room.meta.messages = room.meta.messages.slice(-200);
      }
      this.scheduleMetaSave(room);
      this.broadcast(room, {
        type: "chat.message",
        roomId: room.roomId,
        message: chatMsg,
      });
      return;
    }

    if (type === "rtc.join") {
      const currentRtcCount = Array.from(room.sockets.values()).filter((s) => s.peer.rtc.joined).length;
      if (!peer.rtc.joined && currentRtcCount >= this.maxRtcPeers) {
        this.sendJson(session.ws, {
          type: "rtc.error",
          code: "RTC_ROOM_FULL",
          message: `语音房间最多同时支持 ${this.maxRtcPeers} 人连麦`,
        });
        return;
      }
      peer.rtc = {
        joined: true,
        audioEnabled: msg.audioEnabled !== false,
        muted: Boolean(msg.muted),
        speaking: false,
        screenSharing: Boolean(msg.screenSharing),
      };
      const rtcPeers = this.getOnlinePeers(room).filter((p) => p.rtc.joined);
      this.sendJson(session.ws, {
        type: "rtc.peers",
        roomId: room.roomId,
        peers: rtcPeers,
      });
      this.broadcast(
        room,
        {
          type: "rtc.peer-joined",
          roomId: room.roomId,
          peer,
        },
        peer.clientId,
      );
      return;
    }

    if (type === "rtc.leave") {
      peer.rtc = {
        joined: false,
        audioEnabled: false,
        muted: true,
        speaking: false,
        screenSharing: false,
      };
      this.broadcast(room, {
        type: "rtc.peer-left",
        roomId: room.roomId,
        clientId: peer.clientId,
        userId: peer.userId,
      });
      return;
    }

    if (type === "rtc.media") {
      if (typeof msg.audioEnabled === "boolean") peer.rtc.audioEnabled = msg.audioEnabled;
      if (typeof msg.muted === "boolean") peer.rtc.muted = msg.muted;
      if (typeof msg.speaking === "boolean") peer.rtc.speaking = msg.speaking;
      if (typeof msg.screenSharing === "boolean") peer.rtc.screenSharing = msg.screenSharing;
      this.broadcast(room, {
        type: "rtc.media",
        roomId: room.roomId,
        clientId: peer.clientId,
        userId: peer.userId,
        rtc: peer.rtc,
      });
      return;
    }

    if (type === "rtc.offer" || type === "rtc.answer" || type === "rtc.ice") {
      const targetClientId = typeof msg.targetClientId === "string" ? msg.targetClientId : "";
      if (!targetClientId) return;
      const target = room.sockets.get(targetClientId);
      if (!target) return;
      this.sendJson(target.ws, {
        type,
        roomId: room.roomId,
        fromClientId: peer.clientId,
        fromUser: peer,
        sdp: msg.sdp,
        candidate: msg.candidate,
      });
    }
  }

  private upsertMemberIfEligible(
    room: ActiveRoom,
    info: { userId: string; name: string; role: CollabRole; color: string; viaCode?: string },
  ): void {
    const now = new Date().toISOString();
    const idx = room.meta.members.findIndex((m) => m.userId === info.userId);
    if (idx >= 0) {
      room.meta.members[idx] = {
        ...room.meta.members[idx],
        name: info.name,
        role: info.role,
        color: info.color,
        lastSeenAt: now,
      };
      this.scheduleMetaSave(room);
      return;
    }
    const nonMentorCount = room.meta.members.filter((m) => m.role !== "mentor").length;
    if (info.role !== "mentor" && nonMentorCount >= this.maxTeamMembers) {
      return;
    }
    room.meta.members.push({
      userId: info.userId,
      name: info.name,
      role: info.role,
      color: info.color,
      joinedAt: now,
      lastSeenAt: now,
      viaCode: info.viaCode,
    });
    this.scheduleMetaSave(room);
  }

  private getOnlinePeers(room: ActiveRoom): CollabPeerInfo[] {
    return Array.from(room.sockets.values()).map((s) => s.peer);
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcast(room: ActiveRoom, payload: unknown, excludeClientId?: string): void {
    const encoded = JSON.stringify(payload);
    for (const [cid, session] of room.sockets.entries()) {
      if (excludeClientId && cid === excludeClientId) continue;
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(encoded);
      }
    }
  }

  // ==================== HTTP API Methods ====================

  public createInvite(params: {
    roomId: string;
    createdBy: string;
    creatorName?: string;
    creatorRole?: CollabRole;
    projectTitle?: string;
    ttlMinutes?: number;
    oneTime?: boolean;
    requestOrigin?: string;
  }): InviteResult {
    const room = this.getOrLoadRoom(params.roomId);
    if (params.projectTitle && params.projectTitle.trim()) {
      room.meta.projectTitle = params.projectTitle.trim().slice(0, 120);
    }

    const creatorRole = normalizeCollabRole(params.creatorRole);
    const creatorName = (params.creatorName || "").trim().slice(0, 60) || "Creator";
    const creatorId = (params.createdBy || "").trim().slice(0, 80) || `usr_${crypto.randomBytes(4).toString("hex")}`;
    this.upsertMemberIfEligible(room, {
      userId: creatorId,
      name: creatorName,
      role: creatorRole,
      color: pickPeerColor(creatorId, creatorRole),
    });

    // Clean expired invites
    const nowMs = Date.now();
    room.meta.invites = room.meta.invites.filter((inv) => Date.parse(inv.expiresAt) > nowMs && !inv.consumed);

    let code = generateInviteCode(6);
    let attempts = 0;
    while (this.inviteIndex.has(code) && attempts < 10) {
      code = generateInviteCode(6);
      attempts += 1;
    }

    const ttlMinutes = Math.max(5, Math.min(7 * 24 * 60, Number(params.ttlMinutes) || 24 * 60));
    const expiresAt = new Date(nowMs + ttlMinutes * 60 * 1000).toISOString();
    const record: RoomInviteRecord = {
      code,
      roomId: room.roomId,
      projectTitle: room.meta.projectTitle,
      createdBy: creatorId,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt,
      oneTime: Boolean(params.oneTime),
      usedCount: 0,
      consumed: false,
    };

    room.meta.invites.push(record);
    this.inviteIndex.set(code, room.roomId);
    this.flushMetaSync({ ...room, metaDirty: true });
    room.metaDirty = false;

    const baseUrl =
      this.publicBaseUrl ||
      (params.requestOrigin && /^https?:\/\//i.test(params.requestOrigin)
        ? params.requestOrigin.replace(/\/+$/, "")
        : "http://127.0.0.1:5173");
    const inviteUrl = `${baseUrl}/?room=${encodeURIComponent(room.roomId)}&code=${encodeURIComponent(code)}`;

    return {
      room_id: room.roomId,
      code,
      invite_url: inviteUrl,
      expires_at: expiresAt,
      one_time: record.oneTime,
      max_team_members: this.maxTeamMembers,
    };
  }

  public joinByInviteCode(params: {
    code: string;
    userId?: string;
    nickname: string;
    role?: string;
  }): JoinRoomResult {
    const code = String(params.code || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      throw new CollabError(400, "INVALID_INVITE_CODE", "请输入 6 位有效房间码 / Please enter a valid 6-character room code");
    }

    const roomId = this.inviteIndex.get(code);
    if (!roomId) {
      throw new CollabError(404, "INVITE_NOT_FOUND", "房间码不存在或已失效 / Room invite code not found or expired");
    }

    const room = this.getOrLoadRoom(roomId);
    const invite = room.meta.invites.find((i) => i.code.toUpperCase() === code);
    if (!invite) {
      throw new CollabError(404, "INVITE_NOT_FOUND", "房间码不存在或已失效 / Room invite code not found or expired");
    }
    if (Date.parse(invite.expiresAt) <= Date.now()) {
      throw new CollabError(410, "INVITE_EXPIRED", "该房间邀请码已过期 / This invite code has expired");
    }
    if (invite.oneTime && invite.consumed) {
      throw new CollabError(409, "INVITE_CONSUMED", "该一次性邀请码已被使用 / This one-time invite code has already been used");
    }

    const nickname = String(params.nickname || "").trim().slice(0, 60);
    if (!nickname) {
      throw new CollabError(400, "VALIDATION_ERROR", "请填写加入昵称 / Please provide a nickname");
    }

    const role = normalizeCollabRole(params.role);
    const userId =
      (params.userId || "").trim().slice(0, 80) ||
      `member_${crypto.createHash("sha256").update(`${roomId}:${nickname}:${role}`).digest("hex").slice(0, 10)}`;

    const existing = room.meta.members.find((m) => m.userId === userId);
    const nonMentorMembers = room.meta.members.filter((m) => m.role !== "mentor");
    if (!existing && role !== "mentor" && nonMentorMembers.length >= this.maxTeamMembers) {
      throw new CollabError(
        409,
        "TEAM_FULL",
        `协作小队已满（最多 ${this.maxTeamMembers} 名队友 + 导师）/ Team room is full (max ${this.maxTeamMembers} teammates + mentors)`,
      );
    }

    const now = new Date().toISOString();
    const color = existing?.color || pickPeerColor(userId, role);
    let member: TeamMemberRecord;
    if (existing) {
      existing.name = nickname;
      existing.role = role;
      existing.lastSeenAt = now;
      member = existing;
    } else {
      member = {
        userId,
        name: nickname,
        role,
        color,
        joinedAt: now,
        lastSeenAt: now,
        viaCode: code,
      };
      room.meta.members.push(member);
    }

    invite.usedCount += 1;
    if (invite.oneTime) {
      invite.consumed = true;
    }

    this.flushMetaSync({ ...room, metaDirty: true });
    room.metaDirty = false;

    this.broadcast(room, {
      type: "peers.update",
      roomId: room.roomId,
      peers: this.getOnlinePeers(room),
      members: room.meta.members,
    });

    const teamCount = room.meta.members.filter((m) => m.role !== "mentor").length;
    return {
      room_id: room.roomId,
      code,
      project_title: room.meta.projectTitle,
      member,
      members: room.meta.members,
      team_count: teamCount,
      max_team_members: this.maxTeamMembers,
      online_count: room.sockets.size,
    };
  }

  public getRoomState(rawRoomId: string): RoomStateResult {
    const room = this.getOrLoadRoom(rawRoomId);
    const binPath = this.boardFilePath(room.roomId);
    let exists = false;
    let bytes = 0;
    let updatedAt: string | null = null;
    if (fs.existsSync(binPath)) {
      const st = fs.statSync(binPath);
      exists = true;
      bytes = st.size;
      updatedAt = st.mtime.toISOString();
    } else {
      const encoded = Y.encodeStateAsUpdate(room.doc);
      bytes = encoded.byteLength;
      exists = bytes > 2;
      updatedAt = exists ? room.meta.updatedAt : null;
    }

    let elementCount = 0;
    try {
      const yElements = room.doc.getMap<string>("elements");
      elementCount = yElements.size;
    } catch {
      elementCount = 0;
    }

    const nowMs = Date.now();
    const activeInviteCount = room.meta.invites.filter(
      (i) => Date.parse(i.expiresAt) > nowMs && (!i.oneTime || !i.consumed),
    ).length;

    const onlinePeers = this.getOnlinePeers(room);
    const teamCount = room.meta.members.filter((m) => m.role !== "mentor").length;

    return {
      room_id: room.roomId,
      project_title: room.meta.projectTitle,
      members: room.meta.members,
      team_count: teamCount,
      max_team_members: this.maxTeamMembers,
      online_count: onlinePeers.length,
      online_peers: onlinePeers,
      messages: room.meta.messages.slice(-100),
      mentor_viewport: room.mentorViewport,
      snapshot_meta: {
        exists,
        bytes,
        updated_at: updatedAt,
        element_count: elementCount,
      },
      active_invite_count: activeInviteCount,
      livekit_enabled: Boolean(this.livekitUrl && this.livekitApiKey && this.livekitApiSecret),
    };
  }

  public issueLiveKitToken(params: {
    roomId: string;
    userId: string;
    name: string;
    role: CollabRole;
  }): LiveKitTokenResult {
    const roomId = sanitizeRoomId(params.roomId);
    if (!this.livekitUrl || !this.livekitApiKey || !this.livekitApiSecret) {
      return {
        configured: false,
        mode: "webrtc-mesh",
        room_id: roomId,
      };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const ttlSec = 3600;
    const token = signHs256Jwt(
      {
        iss: this.livekitApiKey,
        sub: params.userId,
        name: params.name,
        nbf: nowSec - 5,
        exp: nowSec + ttlSec,
        metadata: JSON.stringify({ role: params.role }),
        video: {
          room: roomId,
          roomJoin: true,
          canPublish: true,
          canSubscribe: true,
          canPublishData: true,
        },
      },
      this.livekitApiSecret,
    );

    return {
      configured: true,
      mode: "livekit",
      room_id: roomId,
      url: this.livekitUrl,
      token,
      expires_in_seconds: ttlSec,
    };
  }
}
