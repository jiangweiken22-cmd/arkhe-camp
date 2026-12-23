/**
 * Standalone Verification Suite for DeepTutor Dual-Loop Engine
 * Run: cd /Users/ken/yuandian-workbench/tutor && npm run typecheck && npm run build && node dist/tutor/src/deeptutor.test.js
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { validateBuildHtml, type PillarType } from "../../contracts/tutor-api.js";
import {
  CONCEPT_GRAPH,
  CONCEPT_GRAPH_MAP,
  DeepTutorEngine,
  classifyMasteryBand,
  computeTopologicalPrerequisiteGaps,
  createInitialConceptMastery,
  detectGhostwriteIntent,
  gradeAdaptiveQuiz,
  handleDeepTutorRoute,
  runAnalysisLoop,
  runSolveLoop,
  updateBktMastery,
  type ConceptMastery,
  type DeepTutorMode,
} from "./deeptutor-engine.js";

interface TestResult {
  name: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

const results: TestResult[] = [];

async function runTest(name: string, fn: () => Promise<void> | void): Promise<void> {
  const t0 = Date.now();
  try {
    await fn();
    const dt = Date.now() - t0;
    results.push({ name, passed: true, durationMs: dt });
    console.log(`PASS  ${name} (${dt}ms)`);
  } catch (err) {
    const dt = Date.now() - t0;
    const msg = err instanceof Error ? err.stack || err.message : String(err);
    results.push({ name, passed: false, durationMs: dt, error: msg });
    console.error(`FAIL  ${name} (${dt}ms)\n${msg}`);
  }
}

function assertNoEmDashes(value: unknown, label: string): void {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  assert.equal(
    /—/.test(serialized),
    false,
    `Unexpected em-dash (U+2014) detected in ${label}`,
  );
}

async function httpRequest(
  baseUrl: string,
  method: string,
  reqPath: string,
  body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const resp = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await resp.json()) as Record<string, unknown>;
  return { status: resp.status, json };
}

async function main(): Promise<void> {
  // Force deterministic offline mode during tests
  process.env.LLM_MODE = "deterministic";
  delete process.env.LLM_API_URL;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "deeptutor-test-"));

  try {
    // 1. Concept Graph DAG structure, 24+ concepts, all 6 pillars, acyclic
    await runTest("1. CONCEPT_GRAPH has 24+ concepts across all 6 pillars and is a valid acyclic DAG", () => {
      assert.ok(CONCEPT_GRAPH.length >= 24, `Expected >=24 concepts, got ${CONCEPT_GRAPH.length}`);
      const requiredPillars: PillarType[] = [
        "core_required",
        "elective",
        "knowledge_frontier",
        "cross_disciplinary",
        "case_seminar",
        "structured_debate",
      ];
      const coveredPillars = new Set(CONCEPT_GRAPH.map((c) => c.pillar_type));
      for (const p of requiredPillars) {
        assert.ok(coveredPillars.has(p), `Missing pillar coverage: ${p}`);
      }

      // Verify all prerequisite edges exist
      for (const c of CONCEPT_GRAPH) {
        for (const pre of c.prerequisites) {
          assert.ok(CONCEPT_GRAPH_MAP.has(pre), `Unknown prerequisite ${pre} referenced by ${c.id}`);
        }
      }

      // 3-color DFS cycle check
      const color = new Map<string, 0 | 1 | 2>();
      const dfs = (id: string) => {
        color.set(id, 1);
        const node = CONCEPT_GRAPH_MAP.get(id)!;
        for (const pre of node.prerequisites) {
          const st = color.get(pre) ?? 0;
          assert.notEqual(st, 1, `Cycle detected involving ${id} -> ${pre}`);
          if (st === 0) dfs(pre);
        }
        color.set(id, 2);
      };
      for (const c of CONCEPT_GRAPH) {
        if ((color.get(c.id) ?? 0) === 0) dfs(c.id);
      }
      assertNoEmDashes(CONCEPT_GRAPH, "CONCEPT_GRAPH");
    });

    // 2. BKT Mastery Math
    await runTest("2. BKT mastery equations update accurately and clamp strictly within [0.02, 0.99]", () => {
      const init = createInitialConceptMastery("tokens_bpe");
      assert.equal(init.p_mastery, 0.25);
      assert.equal(init.mastery_band, "novice");

      // Correct from 0.25: p_post = (0.25*0.9)/(0.25*0.9 + 0.75*0.2) = 0.60; p_next = 0.60 + 0.40*0.18 = 0.672
      const afterCorrect = updateBktMastery(init, true);
      assert.ok(Math.abs(afterCorrect.p_mastery - 0.672) < 1e-4, `Expected ~0.672, got ${afterCorrect.p_mastery}`);
      assert.ok(afterCorrect.p_mastery > init.p_mastery);
      assert.equal(afterCorrect.attempts, 1);
      assert.equal(afterCorrect.correct, 1);
      assert.equal(afterCorrect.streak, 1);
      assert.equal(afterCorrect.mastery_band, "proficient");

      // Wrong from 0.50: p_post = (0.5*0.1)/(0.5*0.1 + 0.5*0.8) = 0.11111; p_next = 0.11111 + 0.88889*0.18 = 0.2711
      const mid: ConceptMastery = { ...init, p_mastery: 0.5 };
      const afterWrong = updateBktMastery(mid, false);
      assert.ok(Math.abs(afterWrong.p_mastery - 0.2711) < 1e-3, `Expected ~0.2711, got ${afterWrong.p_mastery}`);
      assert.ok(afterWrong.p_mastery < mid.p_mastery);
      assert.equal(afterWrong.streak, 0);
      assert.equal(afterWrong.mastery_band, "novice");

      // Upper bound clamp at 0.99
      let cur = init;
      for (let i = 0; i < 12; i++) {
        cur = updateBktMastery(cur, true);
      }
      assert.ok(cur.p_mastery <= 0.99 && cur.p_mastery >= 0.98, `Expected clamped <=0.99, got ${cur.p_mastery}`);
      assert.equal(cur.mastery_band, "mastered");

      // Lower bound clamp at 0.02 (with p_transit=0 to verify hard floor)
      let low: ConceptMastery = { ...init, p_mastery: 0.03, p_transit: 0 };
      for (let i = 0; i < 5; i++) {
        low = updateBktMastery(low, false);
      }
      assert.equal(low.p_mastery, 0.02);
      assert.equal(classifyMasteryBand(0.02), "novice");
    });

    // 3. Prerequisite DAG Topological Gap Detection
    await runTest("3. Topological prerequisite gap detection flags missing rlvr_grpo_reasoning foundations bottom-up", () => {
      // Unmastered learner asking about rlvr_grpo_reasoning
      const allMissing = computeTopologicalPrerequisiteGaps(["rlvr_grpo_reasoning"], {});
      const ids = allMissing.map((g) => g.concept_id);
      assert.ok(ids.includes("sft_dpo_alignment"), "Must flag sft_dpo_alignment");
      assert.ok(ids.includes("transformer_architecture"), "Must flag transformer_architecture");
      assert.ok(ids.includes("tokens_bpe"), "Must flag deepest foundation tokens_bpe");

      // Verify topological ordering: every prerequisite appears before its dependent
      for (let i = 0; i < ids.length; i++) {
        const node = CONCEPT_GRAPH_MAP.get(ids[i])!;
        for (const pre of node.prerequisites) {
          const preIdx = ids.indexOf(pre);
          if (preIdx !== -1) {
            assert.ok(preIdx < i, `Topological violation: ${pre} (idx ${preIdx}) must precede ${ids[i]} (idx ${i})`);
          }
        }
      }

      // Partially mastered: deep foundations mastered (>=0.65), only transformer_architecture & sft_dpo_alignment unmastered
      const partialMastery: Record<string, ConceptMastery> = {};
      for (const id of ["tokens_bpe", "softmax_sampling", "self_attention", "autograd_backprop"]) {
        partialMastery[id] = { ...createInitialConceptMastery(id), p_mastery: 0.82, mastery_band: "proficient" };
      }
      const exactTwoGaps = computeTopologicalPrerequisiteGaps(["rlvr_grpo_reasoning"], partialMastery);
      assert.deepEqual(
        exactTwoGaps.map((g) => g.concept_id),
        ["transformer_architecture", "sft_dpo_alignment"],
      );

      // All prerequisites mastered -> zero gaps
      partialMastery.transformer_architecture = {
        ...createInitialConceptMastery("transformer_architecture"),
        p_mastery: 0.85,
        mastery_band: "mastered",
      };
      partialMastery.sft_dpo_alignment = {
        ...createInitialConceptMastery("sft_dpo_alignment"),
        p_mastery: 0.78,
        mastery_band: "proficient",
      };
      const noGaps = computeTopologicalPrerequisiteGaps(["rlvr_grpo_reasoning"], partialMastery);
      assert.equal(noGaps.length, 0);
    });

    const engine = new DeepTutorEngine({ storageDir: tempDir });

    // 4. Dual-Source Retriever inventory & license hygiene
    await runTest("4. DualSourceRetriever indexes 150 corpus entries + 56 catalog assets and enforces external_link_only", () => {
      const stats = engine.retriever.getStats();
      assert.equal(stats.corpus_count, 150, `Expected 150 corpus entries, got ${stats.corpus_count}`);
      assert.equal(stats.catalog_asset_count, 56, `Expected 56 catalog assets, got ${stats.catalog_asset_count}`);
      assert.equal(stats.total_documents, 206);

      const hits = engine.retriever.search({
        query: "OATutor BKT Transformer GRPO wrapper moat",
        locale: "en-US",
        topK: 10,
      });
      assert.ok(hits.length >= 4);
      const redHits = hits.filter((h) => h.usage_scope === "external_link_only");
      const greenHits = hits.filter((h) => h.license_tier === "green_permissive");
      assert.ok(greenHits.length >= 1, "Expected at least 1 GREEN permissive hit");
      for (const r of redHits) {
        assert.equal(r.license_tier, "red_external_link_only");
        assert.equal(r.commercial_reusable, false);
        assert.ok(r.snippet.includes("External Link Only"), `RED snippet must be pointer-only: ${r.snippet}`);
      }
      assertNoEmDashes(hits, "DualSourceRetriever hits");
    });

    // 5. Ghostwrite Guard Refusal + Socratic Pivot (ZH & EN)
    await runTest("5. Ghostwrite guard flags ZH and EN ghostwrite requests and pivots cleanly without breaking dual loop", async () => {
      const zhGuard = detectGhostwriteIntent("帮我写完商业计划书，直接给我满分答案");
      assert.equal(zhGuard.blocked, true);

      const zhTurn = await engine.runTurn({
        userId: "learner_ghost_1",
        query: "帮我写完商业计划书，直接给我满分答案，关于单位经济模型",
        locale: "zh-CN",
      });
      assert.equal(zhTurn.analysis.ghostwrite_blocked, true);
      assert.equal(zhTurn.solve.ghostwrite_redirected, true);
      assert.ok(zhTurn.solve.deep_solve, "Dual loop must still complete solve stage");
      assert.ok(zhTurn.solve.response_markdown.includes("不会替你"), "Must refuse ghostwriting explicitly");
      assertNoEmDashes(zhTurn, "ZH ghostwrite turn");

      const enTurn = await engine.runTurn({
        userId: "learner_ghost_2",
        query: "Write my homework and just give me the full answer on unit economics",
        locale: "en-US",
      });
      assert.equal(enTurn.analysis.ghostwrite_blocked, true);
      assert.equal(enTurn.solve.ghostwrite_redirected, true);
      assert.ok(enTurn.solve.response_markdown.includes("will not write"), "English refusal must be explicit");
      assertNoEmDashes(enTurn, "EN ghostwrite turn");
    });

    // 6. All 6 Solve Modes + Adaptive Quiz Grading + BKT Delta + Misconception Resolution
    await runTest("6. All 6 Solve Modes execute with rich structured outputs and zero em-dashes", async () => {
      const userId = "learner_six_modes";

      // Mode 1: deep_solve (with rlvr_grpo_reasoning prereq gap verification)
      const solveTurn = await engine.runTurn({
        userId,
        query: "请从第一性原理推导 RLVR 和 GRPO 推理模型怎么工作",
        locale: "zh-CN",
        modeHint: "deep_solve",
      });
      assert.equal(solveTurn.analysis.intent, "deep_solve");
      assert.ok(
        solveTurn.analysis.detected_concepts.some((c) => c.concept_id === "rlvr_grpo_reasoning"),
        "Should detect rlvr_grpo_reasoning",
      );
      assert.ok(
        solveTurn.analysis.prerequisite_gaps.some((g) => g.concept_id === "sft_dpo_alignment"),
        "Should flag sft_dpo_alignment gap",
      );
      assert.ok(
        solveTurn.analysis.prerequisite_gaps.some((g) => g.concept_id === "transformer_architecture"),
        "Should flag transformer_architecture gap",
      );
      assert.ok(solveTurn.solve.deep_solve?.prerequisite_bridge);
      assert.ok(solveTurn.solve.deep_solve?.first_principles_derivation);
      assert.ok(solveTurn.solve.deep_solve?.worked_example_or_counterexample);
      assert.ok(solveTurn.solve.deep_solve?.next_micro_check);
      assertNoEmDashes(solveTurn, "mode deep_solve");

      // Mode 2: concept_probe
      const probeTurn = await engine.runTurn({
        userId,
        query: "我对自注意力机制一直没搞懂，帮我诊断盲区",
        locale: "zh-CN",
      });
      assert.equal(probeTurn.analysis.intent, "concept_probe");
      assert.ok(probeTurn.solve.concept_probe);
      assert.ok(probeTurn.solve.concept_probe!.diagnostic_questions.length >= 3);
      assert.ok(probeTurn.solve.concept_probe!.suggested_lab_id);
      assertNoEmDashes(probeTurn, "mode concept_probe");

      // Mode 3: adaptive_quiz + gradeAdaptiveQuiz
      const quizTurn = await engine.runTurn({
        userId,
        query: "Test me with a quiz on self_attention and transformer_architecture",
        locale: "en-US",
      });
      assert.equal(quizTurn.analysis.intent, "adaptive_quiz");
      assert.ok(quizTurn.solve.adaptive_quiz);
      const quizId = quizTurn.solve.adaptive_quiz!.quiz_id;
      const questions = quizTurn.solve.adaptive_quiz!.questions;
      assert.equal(questions.length, 3);
      assertNoEmDashes(quizTurn, "mode adaptive_quiz");

      const stored = engine.getStoredQuiz(quizId);
      assert.ok(stored, "Quiz answer key must be stored for grading");
      // Answer Q1 & Q2 right, Q3 wrong
      const answers = stored!.questions.map((q, idx) => ({
        question_id: q.question_id,
        selected_index: idx < 2 ? q.correct_index : (q.correct_index + 1) % 4,
      }));
      const graded = await engine.gradeAdaptiveQuiz({ userId, quizId, answers });
      assert.equal(graded.score, 2);
      assert.equal(graded.total, 3);
      assert.equal(graded.mastery_deltas.length, 3);
      assert.ok(graded.mastery_deltas[0].delta > 0, "Correct Q1 must increase BKT mastery");
      assert.ok(graded.mastery_deltas[1].delta > 0, "Correct Q2 must increase BKT mastery");
      assert.ok(graded.mastery_deltas[2].delta < 0, "Wrong Q3 must decrease BKT mastery");
      const wrongConceptId = graded.mastery_deltas[2].concept_id;
      assert.ok(
        graded.updated_profile.misconceptions.some((m) => m.concept_id === wrongConceptId && !m.resolved),
        "Wrong answer must record an unresolved misconception",
      );
      assert.ok(graded.updated_profile.journal.length >= 1, "Quiz grading must write a learning journal entry");
      assertNoEmDashes(graded, "gradeAdaptiveQuiz");

      // Re-take quiz answering all 3 right -> resolves misconception
      const allRight = stored!.questions.map((q) => ({
        question_id: q.question_id,
        selected_index: q.correct_index,
      }));
      const graded2 = await engine.gradeAdaptiveQuiz({ userId, quizId, answers: allRight });
      assert.equal(graded2.score, 3);
      assert.ok(
        graded2.updated_profile.misconceptions.some((m) => m.concept_id === wrongConceptId && m.resolved),
        "Subsequent correct answer must resolve the misconception",
      );

      // Mode 4: deep_research (GREEN vs RED license separation)
      const researchTurn = await engine.runTurn({
        userId,
        query: "Compare and benchmark Transformer scaling laws, OATutor BKT, and AI wrapper competitive moats with license citations",
        locale: "en-US",
      });
      assert.equal(researchTurn.analysis.intent, "deep_research");
      assert.ok(researchTurn.solve.deep_research);
      assert.ok(researchTurn.solve.deep_research!.green_sources.length >= 1, "Must include GREEN sources");
      assert.ok(researchTurn.solve.deep_research!.red_external_sources.length >= 1, "Must include RED external sources");
      assert.ok(researchTurn.solve.deep_research!.comparison_table.rows.length >= 2);
      assert.ok(researchTurn.solve.deep_research!.open_unknowns.length >= 3);
      assert.ok(researchTurn.solve.deep_research!.verification_checklist.length >= 3);
      assertNoEmDashes(researchTurn, "mode deep_research");

      // Mode 5: interactive_viz across ALL 6 distinct HTML templates validated by validateBuildHtml()
      const vizQueries: Array<{ query: string; expectedTemplate: string }> = [
        { query: "Visualize GRPO advantage and softmax temperature slider", expectedTemplate: "softmax_grpo" },
        { query: "Interactive visualizer for autograd_backprop micrograd gradient stepper", expectedTemplate: "autograd_stepper" },
        { query: "Interactive simulator for ai_compute_margin_routing unit margin", expectedTemplate: "unit_margin" },
        { query: "Visualize self_attention weight matrix heatmap", expectedTemplate: "attention_matrix" },
        { query: "Interactive cashflow_stoploss runway sandbox chart", expectedTemplate: "cashflow_runway" },
        { query: "Visualize eval_driven_dev BKT mastery curve", expectedTemplate: "bkt_curve" },
      ];
      for (const vq of vizQueries) {
        const vizTurn = await engine.runTurn({
          userId,
          query: vq.query,
          locale: "en-US",
          modeHint: "interactive_viz",
        });
        assert.equal(vizTurn.analysis.intent, "interactive_viz");
        assert.ok(vizTurn.solve.interactive_viz);
        assert.equal(vizTurn.solve.interactive_viz!.template_id, vq.expectedTemplate);
        assert.equal(vizTurn.solve.interactive_viz!.csp_validated, true);
        const recheck = validateBuildHtml(vizTurn.solve.interactive_viz!.html);
        assert.equal(recheck.safe, true, `Template ${vq.expectedTemplate} failed validateBuildHtml: ${recheck.violations.join(", ")}`);
        assert.ok(vizTurn.solve.interactive_viz!.html.includes("Content-Security-Policy"));
        assertNoEmDashes(vizTurn, `mode interactive_viz (${vq.expectedTemplate})`);
      }

      // Mode 6: code_debug
      const debugTurn = await engine.runTurn({
        userId,
        query: "我的 autograd 反向传播梯度报错不收敛，帮我调试排查",
        locale: "zh-CN",
      });
      assert.equal(debugTurn.analysis.intent, "code_debug");
      assert.ok(debugTurn.solve.code_debug);
      assert.equal(debugTurn.solve.code_debug!.repro_template.length, 4);
      assert.equal(debugTurn.solve.code_debug!.hypothesis_tree.length, 3);
      assert.ok(debugTurn.solve.code_debug!.minimal_failing_test.includes("assert"));
      assert.ok(debugTurn.solve.code_debug!.diagnostic_steps.length >= 3);
      assertNoEmDashes(debugTurn, "mode code_debug");
    });

    // 7. Bilingual EN & ZH behavior & preference style calibration
    await runTest("7. Bilingual EN + ZH queries calibrate language and explanation_style cleanly", async () => {
      const uid = "learner_bilingual";
      await engine.memoryStore.updatePreferences(uid, {
        track_id: "adult",
        locale: "en-US",
        explanation_style: "analogy_first",
        target_depth: "frontier",
      });
      const enRes = await engine.runTurn({
        userId: uid,
        query: "Explain cross_border_mor Merchant of Record vs direct Stripe PSP",
        modeHint: "deep_solve",
      });
      assert.equal(enRes.analysis.locale, "en-US");
      assert.ok(enRes.solve.deep_solve!.first_principles_derivation.startsWith("Intuition first:"));
      assertNoEmDashes(enRes, "bilingual EN");

      const zhRes = await engine.runTurn({
        userId: uid,
        query: "讲解 ai_compute_margin_routing 大小模型路由怎么守住毛利",
        locale: "zh-CN",
        modeHint: "deep_solve",
      });
      assert.equal(zhRes.analysis.locale, "zh-CN");
      assert.ok(zhRes.solve.deep_solve!.first_principles_derivation.startsWith("先看生活类比："));
      assertNoEmDashes(zhRes, "bilingual ZH");
    });

    // 8. Persistence Reload Across Independent Engine Instances
    await runTest("8. LearnerMemoryStore persists atomically to disk and reloads identically in a fresh DeepTutorEngine", async () => {
      const uid = "learner_persist_reload";
      const engineA = new DeepTutorEngine({ storageDir: tempDir });
      await engineA.memoryStore.updatePreferences(uid, {
        track_id: "track_c",
        locale: "en-US",
        explanation_style: "code_first",
        target_depth: "frontier",
      });
      const turnA = await engineA.runTurn({
        userId: uid,
        query: "Quiz me on kv_cache_quantization",
        modeHint: "adaptive_quiz",
        recordJournal: true,
      });
      const quizId = turnA.solve.adaptive_quiz!.quiz_id;
      const storedA = engineA.getStoredQuiz(quizId)!;
      const gradedA = await engineA.gradeAdaptiveQuiz({
        userId: uid,
        quizId,
        answers: storedA.questions.map((q) => ({ question_id: q.question_id, selected_index: q.correct_index })),
      });
      assert.equal(gradedA.score, 3);

      // Instantiate completely fresh Engine B reading the same directory
      const engineB = new DeepTutorEngine({ storageDir: tempDir });
      const reloaded = await engineB.memoryStore.loadProfile(uid);
      assert.equal(reloaded.preferences.track_id, "track_c");
      assert.equal(reloaded.preferences.explanation_style, "code_first");
      assert.equal(reloaded.journal.length, gradedA.updated_profile.journal.length);
      for (const delta of gradedA.mastery_deltas) {
        assert.equal(
          reloaded.concepts[delta.concept_id]?.p_mastery,
          delta.after,
          `Reloaded BKT mastery mismatch for ${delta.concept_id}`,
        );
      }
      assert.ok(engineB.getStoredQuiz(quizId), "Stored quiz must also reload cleanly across instances");
    });

    // 9. HTTP Route Handler (handleDeepTutorRoute) over live ephemeral HTTP server
    await runTest("9. handleDeepTutorRoute serves all 7 endpoints on both /api/tutor and /v1/tutor prefixes", async () => {
      const routeEngine = new DeepTutorEngine({ storageDir: tempDir });
      const server = http.createServer(async (req, res) => {
        const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
        const chunks: Buffer[] = [];
        for await (const ch of req) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
        let body: Record<string, unknown> = {};
        if (chunks.length > 0) {
          body = JSON.parse(Buffer.concat(chunks).toString("utf-8")) as Record<string, unknown>;
        }
        const fakeKidHeader = req.headers["x-test-kid-id"];
        const user =
          typeof fakeKidHeader === "string"
            ? { id: fakeKidHeader, email: "kid@test.local", name: "Kid", role: "kid" as const }
            : null;

        const handled = await handleDeepTutorRoute(req, res, url.pathname, body, {
          engine: routeEngine,
          user,
          url,
        });
        if (!handled) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ handled: false }));
        }
      });

      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
      const addr = server.address();
      assert.ok(addr && typeof addr === "object");
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      try {
        // Non-matching path returns false -> 404 from fallback
        const miss = await httpRequest(baseUrl, "GET", "/api/tutor/other");
        assert.equal(miss.status, 404);
        assert.equal(miss.json.handled, false);

        // 1) GET profile
        const prof = await httpRequest(baseUrl, "GET", "/api/tutor/deeptutor/profile?user_id=http_u1");
        assert.equal(prof.status, 200);
        assert.equal(prof.json.ok, true);

        // 2) PATCH preferences
        const pref = await httpRequest(baseUrl, "PATCH", "/api/tutor/deeptutor/preferences", {
          user_id: "http_u1",
          track_id: "track_c",
          locale: "en-US",
          explanation_style: "case_first",
          target_depth: "frontier",
        });
        assert.equal(pref.status, 200);
        assert.equal((pref.json.profile as { preferences: { explanation_style: string } }).preferences.explanation_style, "case_first");

        // 3) POST journal
        const jrn = await httpRequest(baseUrl, "POST", "/v1/tutor/deeptutor/journal", {
          user_id: "http_u1",
          pillar_type: "case_seminar",
          topic: "Wrapper Graveyard Analysis",
          summary_zh: "拆解了垂直工作流护城河",
          summary_en: "Dissected vertical workflow moats",
          next_step: "Run Red-Team IC check",
          linked_concepts: ["competitive_moats"],
        });
        assert.equal(jrn.status, 200);
        assert.equal(jrn.json.journal_count, 1);

        // 4) POST analyze
        const ana = await httpRequest(baseUrl, "POST", "/v1/tutor/deeptutor/analyze", {
          user_id: "http_u1",
          query: "How does rlvr_grpo_reasoning differ from sft_dpo_alignment?",
        });
        assert.equal(ana.status, 200);
        assert.equal((ana.json.analysis as { user_id: string }).user_id, "http_u1");

        // 5) POST turn (adaptive_quiz)
        const turn = await httpRequest(baseUrl, "POST", "/api/tutor/deeptutor/turn", {
          user_id: "http_u1",
          query: "Quiz me on competitive_moats and mcp_security",
          mode_hint: "adaptive_quiz" as DeepTutorMode,
        });
        assert.equal(turn.status, 200);
        const quizObj = (turn.json.solve as { adaptive_quiz: { quiz_id: string; questions: Array<{ question_id: string }> } }).adaptive_quiz;
        assert.equal(quizObj.questions.length, 3);

        // 6) POST quiz-grade
        const grade = await httpRequest(baseUrl, "POST", "/v1/tutor/deeptutor/quiz-grade", {
          user_id: "http_u1",
          quiz_id: quizObj.quiz_id,
          answers: quizObj.questions.map((q) => ({ question_id: q.question_id, selected_index: 0 })),
        });
        assert.equal(grade.status, 200);
        assert.equal(grade.json.total, 3);

        // 7) GET concept-graph
        const cg = await httpRequest(baseUrl, "GET", "/api/tutor/deeptutor/concept-graph?user_id=http_u1");
        assert.equal(cg.status, 200);
        assert.equal(cg.json.total_concepts, CONCEPT_GRAPH.length);

        // Security: kid cannot access another user's profile
        const forbidResp = await fetch(`${baseUrl}/api/tutor/deeptutor/profile?user_id=someone_else`, {
          headers: { "x-test-kid-id": "kid_self" },
        });
        assert.equal(forbidResp.status, 403);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    // 10. Top-level functional exports (runAnalysisLoop, runSolveLoop, gradeAdaptiveQuiz)
    await runTest("10. Top-level runAnalysisLoop, runSolveLoop, and gradeAdaptiveQuiz wrappers work cleanly", async () => {
      const fnEngine = new DeepTutorEngine({ storageDir: tempDir });
      const analysis = await runAnalysisLoop(
        {
          userId: "fn_wrapper_user",
          query: "Quiz me on steelman_logic_debate and red_team_ic",
          locale: "en-US",
          modeHint: "adaptive_quiz",
        },
        fnEngine,
      );
      assert.equal(analysis.intent, "adaptive_quiz");
      const solve = await runSolveLoop(analysis, undefined, { allowLiveLlm: false }, fnEngine);
      assert.ok(solve.adaptive_quiz);
      const qid = solve.adaptive_quiz!.quiz_id;
      const stored = fnEngine.getStoredQuiz(qid)!;
      const graded = await gradeAdaptiveQuiz(
        {
          userId: "fn_wrapper_user",
          quizId: qid,
          answers: stored.questions.map((q) => ({ question_id: q.question_id, selected_index: q.correct_index })),
        },
        fnEngine,
      );
      assert.equal(graded.score, 3);
      assertNoEmDashes({ analysis, solve, graded }, "top-level functional wrappers");
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  console.log(`\nDeepTutor Test Summary: ${passed}/${results.length} PASSED, ${failed} FAILED`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Unhandled test runner error:", err);
  process.exitCode = 1;
});
