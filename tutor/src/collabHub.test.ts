import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { WebSocket } from "ws";
import * as Y from "yjs";
import { CollabError, CollabHub } from "./collabHub.js";

function startHubServer(hub: CollabHub): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end("ok");
    });
    hub.attachToHttpServer(server);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === "object");
      resolve({ server, port: addr.port });
    });
  });
}

function connectWs(url: string): Promise<{
  ws: WebSocket;
  messages: Array<Record<string, unknown>>;
  waitFor: (predicate: (m: Record<string, unknown>) => boolean, timeoutMs?: number) => Promise<Record<string, unknown>>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: Array<Record<string, unknown>> = [];
    const waiters: Array<{
      predicate: (m: Record<string, unknown>) => boolean;
      resolve: (m: Record<string, unknown>) => void;
    }> = [];

    ws.on("message", (raw) => {
      const parsed = JSON.parse(Buffer.isBuffer(raw) ? raw.toString("utf-8") : String(raw)) as Record<string, unknown>;
      messages.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].predicate(parsed)) {
          const w = waiters.splice(i, 1)[0];
          w.resolve(parsed);
        }
      }
    });

    const waitFor = (
      predicate: (m: Record<string, unknown>) => boolean,
      timeoutMs = 5000,
    ): Promise<Record<string, unknown>> => {
      const existing = messages.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          rej(new Error(`Timed out waiting for WS message (seen: ${messages.map((m) => m.type).join(",")})`));
        }, timeoutMs);
        waiters.push({
          predicate,
          resolve: (m) => {
            clearTimeout(timer);
            res(m);
          },
        });
      });
    };

    ws.once("open", () => resolve({ ws, messages, waitFor }));
    ws.once("error", reject);
  });
}

function closeWs(ws: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.once("close", () => resolve());
    ws.close();
  });
}

describe("CollabHub — Yjs whiteboard sync, persistence, team cap, chat, mentor viewport & WebRTC relay", () => {
  it("syncs Yjs whiteboard state between two clients and restores after restart from .bin snapshot", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arkhe-collab-yjs-"));
    const roomId = "room-proj-alpha";
    const hub1 = new CollabHub({ storageDir: tmpDir, debounceMs: 30 });
    const { server: server1, port: port1 } = await startHubServer(hub1);

    try {
      const c1 = await connectWs(`ws://127.0.0.1:${port1}/ws/collab/${roomId}?userId=u1&name=Alice&role=student`);
      const c2 = await connectWs(`ws://127.0.0.1:${port1}/ws/collab/${roomId}?userId=u2&name=Bob&role=student`);

      const w1 = await c1.waitFor((m) => m.type === "collab.welcome");
      const w2 = await c2.waitFor((m) => m.type === "collab.welcome");
      assert.equal(w1.roomId, roomId);
      assert.equal(w2.roomId, roomId);

      // Client 1 creates a sticky note in its local Y.Doc and pushes yjs.update
      const doc1 = new Y.Doc();
      const yMap1 = doc1.getMap<string>("elements");
      doc1.on("update", (update: Uint8Array) => {
        c1.ws.send(
          JSON.stringify({
            type: "yjs.update",
            updateBase64: Buffer.from(update).toString("base64"),
          }),
        );
      });
      yMap1.set(
        "note-1",
        JSON.stringify({ id: "note-1", type: "rectangle", text: "Station 1 Problem Statement", version: 1 }),
      );

      // Client 2 must receive the Yjs update and decode the exact element
      const syncedMsg = await c2.waitFor((m) => m.type === "yjs.update");
      const doc2 = new Y.Doc();
      Y.applyUpdate(doc2, new Uint8Array(Buffer.from(String(syncedMsg.updateBase64), "base64")));
      const restoredOnC2 = JSON.parse(String(doc2.getMap<string>("elements").get("note-1")));
      assert.equal(restoredOnC2.text, "Station 1 Problem Statement");

      // Also verify awareness cursor broadcast & mentor viewport broadcast
      c1.ws.send(JSON.stringify({ type: "awareness.update", cursor: { x: 120, y: 240, button: "down" } }));
      const cursorMsg = await c2.waitFor((m) => m.type === "awareness.update");
      assert.deepEqual(cursorMsg.cursor, { x: 120, y: 240, button: "down" });

      c1.ws.send(
        JSON.stringify({
          type: "mentor.viewport",
          active: true,
          scrollX: -180,
          scrollY: -90,
          zoom: 1.25,
          note: "Look at Station 2 interviews",
        }),
      );
      const vpMsg = await c2.waitFor((m) => m.type === "mentor.viewport");
      assert.equal((vpMsg.viewport as Record<string, unknown>).active, true);
      assert.equal((vpMsg.viewport as Record<string, unknown>).scrollX, -180);

      await closeWs(c1.ws);
      await closeWs(c2.ws);
      hub1.flushRoom(roomId);
      assert.ok(fs.existsSync(path.join(tmpDir, `${roomId}.bin`)), "expected persisted .bin snapshot");
    } finally {
      hub1.close();
      await new Promise<void>((r) => server1.close(() => r()));
    }

    // Restart a brand-new CollabHub pointing at the same storageDir and verify snapshot restoration!
    const hub2 = new CollabHub({ storageDir: tmpDir, debounceMs: 30 });
    const { server: server2, port: port2 } = await startHubServer(hub2);
    try {
      const state = hub2.getRoomState(roomId);
      assert.equal(state.snapshot_meta.exists, true);
      assert.ok(state.snapshot_meta.bytes > 0);
      assert.equal(state.snapshot_meta.element_count, 1);

      const c3 = await connectWs(`ws://127.0.0.1:${port2}/ws/collab/${roomId}?userId=u3&name=Cara&role=student`);
      const welcome3 = await c3.waitFor((m) => m.type === "collab.welcome");
      const doc3 = new Y.Doc();
      Y.applyUpdate(doc3, new Uint8Array(Buffer.from(String(welcome3.yjsStateBase64), "base64")));
      const restored = JSON.parse(String(doc3.getMap<string>("elements").get("note-1")));
      assert.equal(restored.text, "Station 1 Problem Statement");
      await closeWs(c3.ws);
    } finally {
      hub2.close();
      await new Promise<void>((r) => server2.close(() => r()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces 2-4 person team cap via 6-char invite codes while allowing mentors", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arkhe-collab-team-"));
    const hub = new CollabHub({
      storageDir: tmpDir,
      publicBaseUrl: "https://camp.example.com",
      maxTeamMembers: 4,
    });

    try {
      const invite = hub.createInvite({
        roomId: "proj-team-01",
        createdBy: "stu-1",
        creatorName: "Teammate 1",
        creatorRole: "student",
        projectTitle: "Campus Lost & Found",
      });
      assert.match(invite.code, /^[A-Z0-9]{6}$/);
      assert.equal(invite.invite_url, `https://camp.example.com/?room=proj-team-01&code=${invite.code}`);
      assert.equal(invite.max_team_members, 4);

      const j2 = hub.joinByInviteCode({ code: invite.code, userId: "stu-2", nickname: "Teammate 2", role: "student" });
      assert.equal(j2.team_count, 2);

      const j3 = hub.joinByInviteCode({ code: invite.code, userId: "stu-3", nickname: "Teammate 3", role: "adult" });
      assert.equal(j3.team_count, 3);

      const j4 = hub.joinByInviteCode({ code: invite.code, userId: "stu-4", nickname: "Teammate 4", role: "student" });
      assert.equal(j4.team_count, 4);

      // 5th non-mentor teammate must be rejected with 409 TEAM_FULL
      assert.throws(
        () => hub.joinByInviteCode({ code: invite.code, userId: "stu-5", nickname: "Teammate 5", role: "student" }),
        (err: unknown) => err instanceof CollabError && err.httpStatus === 409 && err.code === "TEAM_FULL",
      );

      // Existing teammate rejoining is idempotent
      const rejoin = hub.joinByInviteCode({ code: invite.code, userId: "stu-2", nickname: "Teammate 2", role: "student" });
      assert.equal(rejoin.team_count, 4);

      // Mentor can still join even when 4 teammates are already in the team!
      const mentorJoin = hub.joinByInviteCode({
        code: invite.code,
        userId: "mentor-zhou",
        nickname: "Mentor Zhou",
        role: "mentor",
      });
      assert.equal(mentorJoin.team_count, 4);
      assert.equal(mentorJoin.members.length, 5);

      // Optional LiveKit token works when configured and gracefully reports webrtc-mesh when unconfigured
      const unconfiguredLk = hub.issueLiveKitToken({
        roomId: "proj-team-01",
        userId: "stu-1",
        name: "Teammate 1",
        role: "student",
      });
      assert.equal(unconfiguredLk.configured, false);
      assert.equal(unconfiguredLk.mode, "webrtc-mesh");
    } finally {
      hub.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("broadcasts and persists room chat and relays WebRTC offer/answer/ice signaling", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arkhe-collab-rtc-"));
    const roomId = "room-voice-chat";
    const hub = new CollabHub({
      storageDir: tmpDir,
      debounceMs: 25,
      livekitUrl: "wss://livekit.example.com",
      livekitApiKey: "devkey",
      livekitApiSecret: "supersecretkey123456",
    });
    const { server, port } = await startHubServer(hub);

    try {
      const a = await connectWs(`ws://127.0.0.1:${port}/ws/collab/${roomId}?userId=uA&name=Mia&role=student`);
      const b = await connectWs(`ws://127.0.0.1:${port}/ws/collab/${roomId}?userId=uB&name=MentorLin&role=mentor`);

      const wa = await a.waitFor((m) => m.type === "collab.welcome");
      const wb = await b.waitFor((m) => m.type === "collab.welcome");
      const clientA = String(wa.clientId);
      const clientB = String(wb.clientId);

      // 1. Real-time chat broadcast & persistence
      a.ws.send(JSON.stringify({ type: "chat.send", text: "@MentorLin please check our wireframe!", mentions: ["MentorLin"] }));
      const chatOnB = await b.waitFor((m) => m.type === "chat.message");
      assert.equal((chatOnB.message as Record<string, unknown>).text, "@MentorLin please check our wireframe!");
      assert.deepEqual((chatOnB.message as Record<string, unknown>).mentions, ["MentorLin"]);

      // 2. WebRTC join + offer/answer/ice + media state relay
      a.ws.send(JSON.stringify({ type: "rtc.join", audioEnabled: true, muted: false }));
      await a.waitFor((m) => m.type === "rtc.peers");
      b.ws.send(JSON.stringify({ type: "rtc.join", audioEnabled: true, muted: false }));
      const joinedOnA = await a.waitFor((m) => m.type === "rtc.peer-joined");
      assert.equal((joinedOnA.peer as Record<string, unknown>).clientId, clientB);

      a.ws.send(
        JSON.stringify({
          type: "rtc.offer",
          targetClientId: clientB,
          sdp: { type: "offer", sdp: "v=0-mock-offer" },
        }),
      );
      const offerOnB = await b.waitFor((m) => m.type === "rtc.offer");
      assert.equal(offerOnB.fromClientId, clientA);
      assert.deepEqual(offerOnB.sdp, { type: "offer", sdp: "v=0-mock-offer" });

      b.ws.send(
        JSON.stringify({
          type: "rtc.answer",
          targetClientId: clientA,
          sdp: { type: "answer", sdp: "v=0-mock-answer" },
        }),
      );
      const answerOnA = await a.waitFor((m) => m.type === "rtc.answer");
      assert.equal(answerOnA.fromClientId, clientB);
      assert.deepEqual(answerOnA.sdp, { type: "answer", sdp: "v=0-mock-answer" });

      a.ws.send(
        JSON.stringify({
          type: "rtc.ice",
          targetClientId: clientB,
          candidate: { candidate: "candidate:1 1 UDP 2122252543 127.0.0.1 54321 typ host" },
        }),
      );
      const iceOnB = await b.waitFor((m) => m.type === "rtc.ice");
      assert.equal(iceOnB.fromClientId, clientA);

      a.ws.send(JSON.stringify({ type: "rtc.media", muted: true, screenSharing: true }));
      const mediaOnB = await b.waitFor((m) => m.type === "rtc.media");
      assert.equal((mediaOnB.rtc as Record<string, unknown>).screenSharing, true);
      assert.equal((mediaOnB.rtc as Record<string, unknown>).muted, true);

      // 3. Room state reflects persisted chat & online count
      const state = hub.getRoomState(roomId);
      assert.equal(state.online_count, 2);
      assert.equal(state.messages.length, 1);
      assert.equal(state.livekit_enabled, true);

      const lk = hub.issueLiveKitToken({ roomId, userId: "uA", name: "Mia", role: "student" });
      assert.equal(lk.configured, true);
      assert.equal(lk.mode, "livekit");
      assert.equal(lk.url, "wss://livekit.example.com");
      assert.ok(lk.token && lk.token.split(".").length === 3);

      await closeWs(a.ws);
      await closeWs(b.ws);
    } finally {
      hub.close();
      await new Promise<void>((r) => server.close(() => r()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("wires HTTP /api/tutor/collab/rooms/* invite, join, state, and livekit-token endpoints on createTutorServer", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arkhe-collab-http-"));
    const prevStorage = process.env.COLLAB_STORAGE_DIR;
    process.env.COLLAB_STORAGE_DIR = tmpDir;

    const { loadConfig } = await import("./config.js");
    const { TutorEngine } = await import("./engine.js");
    const { LlmGateway } = await import("./llm.js");
    const { PocketBaseClient } = await import("./pb.js");
    const { PromptStore } = await import("./prompts.js");
    const { createTutorServer } = await import("./server.js");

    const cfg = loadConfig();
    const engine = new TutorEngine(cfg, new PocketBaseClient(cfg), new PromptStore(cfg.promptsDir), new LlmGateway(cfg));
    const server = createTutorServer(cfg, engine);

    try {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
      const addr = server.address();
      assert.ok(addr && typeof addr === "object");
      const base = `http://127.0.0.1:${addr.port}`;

      const invRes = await fetch(`${base}/api/tutor/collab/rooms/http-room-1/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: "host-1", nickname: "Host", role: "student", project_title: "Solar Box" }),
      });
      assert.equal(invRes.status, 200);
      const inv = (await invRes.json()) as { code: string; room_id: string };
      assert.equal(inv.room_id, "http-room-1");
      assert.match(inv.code, /^[A-Z0-9]{6}$/);

      const joinRes = await fetch(`${base}/api/tutor/collab/rooms/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: inv.code, user_id: "peer-2", nickname: "Peer2", role: "student" }),
      });
      assert.equal(joinRes.status, 200);
      const joined = (await joinRes.json()) as { team_count: number; room_id: string };
      assert.equal(joined.room_id, "http-room-1");
      assert.equal(joined.team_count, 2);

      const stateRes = await fetch(`${base}/api/tutor/collab/rooms/http-room-1/state`);
      assert.equal(stateRes.status, 200);
      const st = (await stateRes.json()) as { members: unknown[]; max_team_members: number };
      assert.equal(st.members.length, 2);
      assert.equal(st.max_team_members, 4);

      const lkRes = await fetch(`${base}/api/tutor/collab/rooms/http-room-1/livekit-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: "host-1", nickname: "Host", role: "student" }),
      });
      assert.equal(lkRes.status, 200);
      const lk = (await lkRes.json()) as { mode: string };
      assert.ok(lk.mode === "webrtc-mesh" || lk.mode === "livekit");
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
      if (prevStorage === undefined) delete process.env.COLLAB_STORAGE_DIR;
      else process.env.COLLAB_STORAGE_DIR = prevStorage;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
