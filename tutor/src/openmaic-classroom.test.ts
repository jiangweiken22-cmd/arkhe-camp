import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { validateBuildHtml, type SupportedLocale } from "../../contracts/tutor-api.js";
import { loadConfig } from "./config.js";
import { TutorHttpError } from "./engine.js";
import {
  CLASSROOM_AGENTS,
  detectLogicalFallacies,
  exportStandaloneClassroomHtml,
  generateClassroomDeck,
  getClassroomSession,
  handleClassroomInterject,
  handleClassroomRoute,
  handleClassroomVoice,
  listClassroomSessions,
  type ClassroomSessionState,
  type ClassroomSourceType,
} from "./openmaic-classroom.js";
import type { PbUser } from "./pb.js";

function assertNoEmDashes(value: unknown, label: string): void {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  assert.equal(
    /—/.test(serialized),
    false,
    `Expected zero em-dashes in ${label}, found match near: ${serialized.slice(Math.max(0, serialized.indexOf("—") - 20), serialized.indexOf("—") + 20)}`,
  );
}

function assertValidSixSceneDeck(session: ClassroomSessionState, expectedMode: "stance_vote" | "concept_quiz"): void {
  const deck = session.deck;
  assert.equal(deck.scenes.length, 6, "Deck must contain exactly 6 scenes");
  assert.equal(deck.agents.length, 3, "Deck must contain 3 distinct classroom agents");

  const [s1, s2, s3, s4, s5, s6] = deck.scenes;
  assert.equal(s1.type, "slide_board");
  assert.ok(s1.blocks.length >= 3 && s1.blocks.length <= 4, `Expected 3-4 slide blocks, got ${s1.blocks.length}`);
  assert.ok(s1.spotlight_sequence.length >= 3, "Expected >=3 spotlight steps");
  const blockIds = new Set(s1.blocks.map((b) => b.id));
  for (const step of s1.spotlight_sequence) {
    assert.ok(blockIds.has(step.target_block_id), `Spotlight target ${step.target_block_id} missing from blocks`);
    assert.ok(step.speaker in CLASSROOM_AGENTS, `Unknown spotlight speaker ${step.speaker}`);
  }

  assert.equal(s2.type, "multi_agent_dialogue");
  assert.ok(s2.turns.length >= 4 && s2.turns.length <= 6, `Expected 4-6 dialogue turns, got ${s2.turns.length}`);
  const speakers = new Set(s2.turns.map((t) => t.speaker));
  assert.ok(speakers.has("teacher_phd"), "Dialogue must include teacher_phd");
  assert.ok(speakers.has("peer_empiricist"), "Dialogue must include peer_empiricist");
  assert.ok(speakers.has("peer_skeptic"), "Dialogue must include peer_skeptic");

  assert.equal(s3.type, "stance_or_quiz");
  assert.equal(s3.mode, expectedMode);
  if (expectedMode === "stance_vote") {
    assert.equal(s3.options?.length, 4, "Stance vote scene must have 4 options");
  } else {
    assert.equal(s3.questions?.length, 2, "Concept quiz scene must have 2 questions");
  }

  assert.equal(s4.type, "sandbox_experiment");
  assert.equal(s4.csp_validated, true);
  assert.equal(s4.practice_only, true);
  const check = validateBuildHtml(s4.html);
  assert.equal(check.safe, true, `Scene 4 sandbox HTML failed validateBuildHtml: ${check.violations.join("; ")}`);
  assert.equal(check.violations.length, 0);

  assert.equal(s5.type, "interactive_arena");
  assert.equal(s5.fallacy_detector_enabled, true);
  assert.ok(s5.available_actions.includes("steelman_flip"));
  assert.ok(s5.fallacy_watch_ids.length >= 2);

  assert.equal(s6.type, "synthesis_board");
  assert.equal(s6.columns.length, 4);
  assert.deepEqual(
    s6.columns.map((c) => c.key),
    ["diagnosis", "options", "quantitative_evidence", "fatal_risks"],
  );
  for (const col of s6.columns) {
    assert.ok(col.items.length >= 1, `Synthesis column ${col.key} must not be empty`);
  }

  assertNoEmDashes(session, `session(${session.source_id || session.topic}, ${session.locale})`);
}

describe("OpenMAIC Route B Multi-Agent Immersive Classroom Engine", () => {
  it("generates 6-scene bilingual classrooms from conundrum-01, case-01, motion-01, paper-01, and custom GRPO vs PPO topic with CSP-safe sandboxes", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openmaic-gen-"));
    const cfg = { ...loadConfig(), llmMode: "deterministic" as const };
    try {
      const cases: Array<{
        sourceType: ClassroomSourceType;
        sourceId?: string;
        topic?: string;
        expectedMode: "stance_vote" | "concept_quiz";
      }> = [
        { sourceType: "conundrum", sourceId: "conundrum-01", expectedMode: "stance_vote" },
        { sourceType: "case", sourceId: "case-01", expectedMode: "stance_vote" },
        { sourceType: "debate", sourceId: "motion-01", expectedMode: "stance_vote" },
        { sourceType: "paper", sourceId: "paper-01", expectedMode: "concept_quiz" },
        {
          sourceType: "custom_topic",
          topic: "How does GRPO differ from PPO?",
          expectedMode: "concept_quiz",
        },
        { sourceType: "simulation", sourceId: "sim-01-compute-auction", expectedMode: "stance_vote" },
      ];

      const locales: SupportedLocale[] = ["zh-CN", "en-US"];
      for (const c of cases) {
        for (const locale of locales) {
          const session = await generateClassroomDeck({
            userId: "learner-01",
            sourceType: c.sourceType,
            sourceId: c.sourceId,
            topic: c.topic,
            locale,
            trackId: "track_c",
            storageDir: tmpDir,
            cfg,
          });
          assertValidSixSceneDeck(session, c.expectedMode);
          assert.equal(session.locale, locale);
          if (c.topic?.includes("GRPO")) {
            assert.equal(session.deck.scenes[3].experiment_kind, "rl_advantage_playground");
          }
          if (c.sourceId === "case-01") {
            assert.equal(session.deck.scenes[3].experiment_kind, "pricing_margin_simulator");
          }
          if (c.sourceId === "paper-01") {
            assert.equal(session.deck.scenes[3].experiment_kind, "token_probability_playground");
          }
        }
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles live multi-agent interjections: raise_hand, challenge, commit_stance -> revote Bayesian mind-change, steelman pass/reject, and Van Cleave fallacy yellow cards", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openmaic-interject-"));
    const cfg = { ...loadConfig(), llmMode: "deterministic" as const };
    try {
      const session = await generateClassroomDeck({
        userId: "stu-alpha",
        sourceType: "conundrum",
        sourceId: "conundrum-01",
        locale: "en-US",
        trackId: "track_b",
        storageDir: tmpDir,
        cfg,
      });

      // 1. Unauthorized user rejected with 403
      await assert.rejects(
        () =>
          handleClassroomInterject({
            sessionId: session.session_id,
            userId: "intruder-99",
            sceneIndex: 4,
            action: "raise_hand",
            message: "Can I hijack this session?",
            storageDir: tmpDir,
            cfg,
          }),
        (err: unknown) => err instanceof TutorHttpError && err.httpStatus === 403,
      );

      // 2. raise_hand produces 2-3 distinct replies + appends board_notes
      const rh = await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-alpha",
        sceneIndex: 1,
        action: "raise_hand",
        message: "How do teachers keep oral verification fair for shy students?",
        storageDir: tmpDir,
        cfg,
      });
      assert.ok(rh.agent_replies.length >= 2 && rh.agent_replies.length <= 3);
      assert.ok(new Set(rh.agent_replies.map((r) => r.speaker)).size === rh.agent_replies.length);
      assert.ok(rh.board_notes.length >= 2);
      assertNoEmDashes(rh, "raise_hand response");

      // 3. challenge targeting peer_skeptic + fallacy yellow-card detection
      const ch = await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-alpha",
        sceneIndex: 4,
        action: "challenge",
        targetAgent: "peer_skeptic",
        message: "Everyone uses AI detectors so we either ban all AI or education fails completely!",
        storageDir: tmpDir,
        cfg,
      });
      assert.equal(ch.agent_replies[0].speaker, "peer_skeptic");
      const flaggedIds = ch.fallacies_detected.map((f) => f.fallacy_id);
      assert.ok(
        flaggedIds.includes("false_dilemma") || flaggedIds.includes("appeal_to_popularity"),
        `Expected false_dilemma or appeal_to_popularity, got ${flaggedIds.join(", ")}`,
      );
      assert.ok(ch.fallacies_detected.every((f) => f.source_license === "CC-BY-4.0" && /^YC-\d{2}$/.test(f.card_id)));
      assertNoEmDashes(ch, "challenge response");

      // Verify full bilingual fallacy scanner across all required categories
      const scannerChecks: Array<{ text: string; expected: string; locale: SupportedLocale }> = [
        { text: "They just want to ban all AI tools and go back to paper.", expected: "straw_man", locale: "en-US" },
        { text: "You are just a high-schooler who never ran a company.", expected: "ad_hominem", locale: "en-US" },
        { text: "Everyone agrees this detector works so we do not need evidence.", expected: "appeal_to_popularity", locale: "en-US" },
        { text: "Either we ban all tools or every student stops learning.", expected: "false_dilemma", locale: "en-US" },
        { text: "My two friends said they love it so the whole market will buy.", expected: "hasty_generalization", locale: "en-US" },
        { text: "We already spent 4 months writing this code so we cannot pivot now.", expected: "sunk_cost", locale: "en-US" },
        { text: "我问了 2 个同桌都说会买，说明全国学生肯定都会付费。", expected: "hasty_generalization", locale: "zh-CN" },
        { text: "已经花了 3 个月写代码，不能让之前的投入白费，绝对不能砍。", expected: "sunk_cost", locale: "zh-CN" },
      ];
      for (const sc of scannerChecks) {
        const hits = detectLogicalFallacies(sc.text, sc.locale, cfg.contentDir);
        assert.ok(
          hits.some((h) => h.fallacy_id === sc.expected),
          `Expected fallacy ${sc.expected} for "${sc.text}", got [${hits.map((h) => h.fallacy_id).join(", ")}]`,
        );
      }

      // 4. steelman_flip rejection (3-word dismissal)
      const smFail = await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-alpha",
        sceneIndex: 4,
        action: "steelman_flip",
        message: "They are wrong.",
        storageDir: tmpDir,
        cfg,
      });
      assert.equal(smFail.steelman_evaluation?.steelman_passed, false);
      assertNoEmDashes(smFail, "steelman reject");

      // 5. steelman_flip pass (articulating opponent's strongest rationale)
      const smPass = await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-alpha",
        sceneIndex: 4,
        action: "steelman_flip",
        message:
          "The strongest case for Option B is that grading edit history plus short in-class writing eliminates the 5% false-positive risk completely, protecting honest non-native writers and preserving student trust.",
        storageDir: tmpDir,
        cfg,
      });
      assert.equal(smPass.steelman_evaluation?.steelman_passed, true);
      assertNoEmDashes(smPass, "steelman pass");

      // 5b. steelman_flip Straw Man caricature must also be rejected
      const smCaricature = await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-alpha",
        sceneIndex: 4,
        action: "steelman_flip",
        message: "They just want to ban all AI tools and go back to paper because they hate progress.",
        storageDir: tmpDir,
        cfg,
      });
      assert.equal(smCaricature.steelman_evaluation?.steelman_passed, false);
      assert.ok(smCaricature.fallacies_detected.some((f) => f.fallacy_id === "straw_man" && f.card_id === "YC-01"));

      // 6. commit_stance ("A") -> revote ("B" with evidence) triggers mind_changed_on_evidence === true
      const commit = await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-alpha",
        sceneIndex: 2,
        action: "commit_stance",
        stanceOptionId: "A",
        message: "Oral checks seem balanced initially.",
        storageDir: tmpDir,
        cfg,
      });
      assert.equal(commit.stance_tracker.initial_stance, "A");
      assert.equal(commit.mind_changed_on_evidence, false);

      const revote = await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-alpha",
        sceneIndex: 5,
        action: "revote",
        stanceOptionId: "B",
        message: "The sandbox showed 20 weekly false flags consume unsustainable teacher hours and erode trust.",
        storageDir: tmpDir,
        cfg,
      });
      assert.equal(revote.stance_tracker.initial_stance, "A");
      assert.equal(revote.stance_tracker.final_stance, "B");
      assert.equal(revote.mind_changed_on_evidence, true);
      assert.equal(revote.stance_tracker.bayesian_badge_awarded, true);
      assert.equal(revote.recognition_badge?.title_en, "Bayesian Mind-Change");
      assertNoEmDashes(revote, "revote response");

      // 7. Reload persisted session from disk and confirm full state round-trip
      const reloaded = await getClassroomSession(session.session_id, { cfg, storageDir: tmpDir });
      assert.ok(reloaded, "Persisted session must reload cleanly");
      assert.equal(reloaded.stance_tracker.mind_changed_on_evidence, true);
      assert.equal(reloaded.stance_tracker.initial_stance, "A");
      assert.equal(reloaded.stance_tracker.final_stance, "B");
      assert.equal(reloaded.steelman_completed, true);
      assert.ok(reloaded.fallacies_flagged_count >= 1);
      assert.ok(reloaded.board_notes.length >= 6);
      assert.ok(reloaded.transcript.length >= 15);

      const listed = await listClassroomSessions("stu-alpha", { cfg, storageDir: tmpDir });
      assert.equal(listed.length, 1);
      assert.equal(listed[0].session_id, session.session_id);
      assert.equal(listed[0].mind_changed_on_evidence, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("exports standalone offline HTML with strict XSS escaping and zero external CDN URLs", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openmaic-export-"));
    const cfg = { ...loadConfig(), llmMode: "deterministic" as const };
    try {
      const xssPayload = `<script>alert("xss")</script>`;
      const session = await generateClassroomDeck({
        userId: "stu-xss",
        sourceType: "custom_topic",
        topic: `Pricing Strategy ${xssPayload}`,
        locale: "en-US",
        storageDir: tmpDir,
        cfg,
      });

      await handleClassroomInterject({
        sessionId: session.session_id,
        userId: "stu-xss",
        sceneIndex: 4,
        action: "raise_hand",
        message: `Testing injection ${xssPayload} with margin question`,
        storageDir: tmpDir,
        cfg,
      });

      const reloaded = await getClassroomSession(session.session_id, { cfg, storageDir: tmpDir });
      assert.ok(reloaded);
      const html = exportStandaloneClassroomHtml(reloaded);

      assert.ok(html.startsWith("<!doctype html>"), "Export must be valid HTML5 doctype");
      assert.ok(html.includes("</html>"), "Export must close html tag");
      assert.equal(html.includes(xssPayload), false, "Raw <script> payload MUST NOT appear unescaped");
      assert.ok(
        html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"),
        "Escaped script payload must be safely rendered as text",
      );
      assert.equal(/https?:\/\//i.test(html), false, "Standalone export must contain zero external HTTP/CDN URLs");
      assert.equal(/<script[^>]+src\s*=/i.test(html), false, "Must not reference external scripts");
      assert.equal(/<link[^>]+href\s*=/i.test(html), false, "Must not reference external stylesheets");
      assert.ok(html.includes("Diagnosis") && html.includes("Fatal Risks"), "Must include 4-column synthesis board");
      assertNoEmDashes(html, "standalone HTML export");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces opt-in classroom voice contract (rejects opt_in=false and card_id, maps role cues, supports server TTS)", async () => {
    const prevTtsUrl = process.env.TTS_API_URL;
    const prevTtsModel = process.env.TTS_MODEL;
    delete process.env.TTS_API_URL;
    delete process.env.TTS_MODEL;

    try {
      // opt_in: false -> 400
      await assert.rejects(
        () =>
          handleClassroomVoice({
            opt_in: false,
            role: "teacher_phd",
            text: "Welcome to class.",
            locale: "en-US",
          }),
        (err: unknown) => err instanceof TutorHttpError && err.httpStatus === 400,
      );

      // card_id provided -> 400
      await assert.rejects(
        () =>
          handleClassroomVoice({
            opt_in: true,
            card_id: "card-s1-bird-in-hand",
            role: "teacher_phd",
            text: "Should never synthesize knowledge card.",
            locale: "zh-CN",
          }),
        (err: unknown) => err instanceof TutorHttpError && err.httpStatus === 400,
      );

      // Valid opt_in: true across all 3 personas -> browser_speech with distinct pitch & rate
      const vTeacher = await handleClassroomVoice({
        opt_in: true,
        role: "teacher_phd",
        text: "Let us break this down from first principles.",
        locale: "en-US",
      });
      const vEmp = await handleClassroomVoice({
        opt_in: true,
        role: "peer_empiricist",
        text: "Show me the unit margin numbers.",
        locale: "en-US",
      });
      const vSkep = await handleClassroomVoice({
        opt_in: true,
        role: "peer_skeptic",
        text: "That assumes zero second-order gaming.",
        locale: "en-US",
      });

      assert.equal(vTeacher.mode, "browser_speech");
      assert.equal(vTeacher.card_tts_disabled, true);
      assert.equal(vTeacher.role, "teacher_phd");
      assert.equal(vTeacher.speech_cue?.lang, "en-US");
      assert.notEqual(vTeacher.speech_cue?.pitch, vEmp.speech_cue?.pitch);
      assert.notEqual(vTeacher.speech_cue?.rate, vSkep.speech_cue?.rate);
      assert.ok(vSkep.speech_cue?.voice_hint);
      assertNoEmDashes([vTeacher, vEmp, vSkep], "classroom voice responses");

      // Test live OpenAI-compatible server TTS path via local mock server
      const fakeAudio = Buffer.from("ID3-MOCK-MP3-BYTES");
      const mockTts = http.createServer((req, res) => {
        if (req.method === "POST" && req.url?.endsWith("/v1/audio/speech")) {
          res.writeHead(200, { "Content-Type": "audio/mpeg" });
          res.end(fakeAudio);
          return;
        }
        res.writeHead(404);
        res.end();
      });
      await new Promise<void>((resolve) => mockTts.listen(0, "127.0.0.1", () => resolve()));
      try {
        const addr = mockTts.address();
        assert.ok(addr && typeof addr === "object");
        process.env.TTS_API_URL = `http://127.0.0.1:${addr.port}`;
        process.env.TTS_MODEL = "tts-1";
        const serverVoice = await handleClassroomVoice({
          opt_in: true,
          role: "peer_empiricist",
          text: "Unit margin test audio.",
          locale: "en-US",
        });
        assert.equal(serverVoice.mode, "opt_in_server");
        assert.equal(serverVoice.mime_type, "audio/mpeg");
        assert.equal(serverVoice.audio_base64, fakeAudio.toString("base64"));
      } finally {
        await new Promise<void>((r) => mockTts.close(() => r()));
      }
    } finally {
      if (prevTtsUrl === undefined) delete process.env.TTS_API_URL;
      else process.env.TTS_API_URL = prevTtsUrl;
      if (prevTtsModel === undefined) delete process.env.TTS_MODEL;
      else process.env.TTS_MODEL = prevTtsModel;
    }
  });

  it("handles all 6 HTTP routes on /api/tutor/classroom/* and /v1/tutor/classroom/*", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openmaic-http-"));
    const cfg = { ...loadConfig(), llmMode: "deterministic" as const };
    const testUser: PbUser = {
      id: "http-learner-1",
      email: "learner@example.com",
      name: "Learner One",
      role: "kid",
      track: "track_b",
      locale: "zh-CN",
    };

    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
      const body = chunks.length ? (JSON.parse(Buffer.concat(chunks).toString("utf-8")) as Record<string, unknown>) : {};
      try {
        const handled = await handleClassroomRoute(req, res, url.pathname, body, {
          user: testUser,
          cfg,
          storageDir: tmpDir,
          url,
        });
        if (!handled) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ handled: false }));
        }
      } catch (err) {
        const status = err instanceof TutorHttpError ? err.httpStatus : 500;
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
      }
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === "object");
      const base = `http://127.0.0.1:${addr.port}`;

      // 1. POST /api/tutor/classroom/generate
      const genRes = await fetch(`${base}/api/tutor/classroom/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: "debate",
          sourceId: "motion-01",
          locale: "zh-CN",
          trackId: "track_b",
        }),
      });
      assert.equal(genRes.status, 200);
      const genData = (await genRes.json()) as ClassroomSessionState;
      assert.ok(genData.session_id.startsWith("cls_"));
      assert.equal(genData.deck.scenes.length, 6);

      // 2. GET /api/tutor/classroom/sessions
      const listRes = await fetch(`${base}/api/tutor/classroom/sessions`);
      assert.equal(listRes.status, 200);
      const listData = (await listRes.json()) as { ok: boolean; sessions: Array<{ session_id: string }> };
      assert.equal(listData.ok, true);
      assert.equal(listData.sessions.length, 1);
      assert.equal(listData.sessions[0].session_id, genData.session_id);

      // 3. GET /v1/tutor/classroom/sessions/:id
      const getRes = await fetch(`${base}/v1/tutor/classroom/sessions/${genData.session_id}`);
      assert.equal(getRes.status, 200);
      const getData = (await getRes.json()) as ClassroomSessionState;
      assert.equal(getData.session_id, genData.session_id);

      // 4. POST /v1/tutor/classroom/sessions/:id/interject
      const intRes = await fetch(`${base}/v1/tutor/classroom/sessions/${genData.session_id}/interject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sceneIndex: 2,
          action: "commit_stance",
          stanceOptionId: "B",
          message: "先过手写基本功门槛再开放日常辅助。",
        }),
      });
      assert.equal(intRes.status, 200);
      const intData = (await intRes.json()) as { ok: boolean; stance_tracker: { initial_stance: string } };
      assert.equal(intData.ok, true);
      assert.equal(intData.stance_tracker.initial_stance, "B");

      // 5. GET /v1/tutor/classroom/sessions/:id/export-html
      const expRes = await fetch(`${base}/v1/tutor/classroom/sessions/${genData.session_id}/export-html`);
      assert.equal(expRes.status, 200);
      assert.match(String(expRes.headers.get("content-type") || ""), /text\/html/i);
      const expHtml = await expRes.text();
      assert.ok(expHtml.includes("<!doctype html>"));
      assertNoEmDashes(expHtml, "HTTP exported HTML");

      // 6. POST /api/tutor/classroom/voice
      const voiceRes = await fetch(`${base}/api/tutor/classroom/voice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opt_in: true,
          role: "teacher_phd",
          text: "请先完成 30 秒钢人化复述。",
          locale: "zh-CN",
        }),
      });
      assert.equal(voiceRes.status, 200);
      const voiceData = (await voiceRes.json()) as { ok: boolean; mode: string; role: string };
      assert.equal(voiceData.ok, true);
      assert.equal(voiceData.mode, "browser_speech");
      assert.equal(voiceData.role, "teacher_phd");

      // 7. Unrelated route returns false (404 from wrapper)
      const missRes = await fetch(`${base}/api/tutor/unrelated`);
      assert.equal(missRes.status, 404);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
