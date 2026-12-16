import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "./config.js";
import { buildRsiTelemetry, harvestRsiSignals, validateRsiDraftAsset } from "./rsi.js";

function parseArgs(argv: string[]): { inputPath?: string; maxProposals?: number; outPath?: string } {
  const opts: { inputPath?: string; maxProposals?: number; outPath?: string } = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input" && argv[i + 1]) {
      opts.inputPath = argv[++i];
    } else if (arg === "--max-proposals" && argv[i + 1]) {
      opts.maxProposals = Number.parseInt(argv[++i], 10);
    } else if (arg === "--out" && argv[i + 1]) {
      opts.outPath = argv[++i];
    }
  }
  return opts;
}

function main(): void {
  const cfg = loadConfig();
  const opts = parseArgs(process.argv.slice(2));

  // Step 1: Evaluate baseline telemetry & golden gate inventory
  const telemetry = buildRsiTelemetry(cfg);
  if (telemetry.golden_baseline.total_cases < 183) {
    throw new Error(
      `Golden baseline expected >= 183 cases, found ${telemetry.golden_baseline.total_cases} in ${cfg.goldenDir}`,
    );
  }

  // Step 2: Harvest & Reflect (cluster real or seed classroom signals + Reflexion diagnosis)
  let customSamples = undefined;
  if (opts.inputPath) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(opts.inputPath), "utf-8")) as unknown;
    customSamples = Array.isArray(raw) ? raw : (raw as { samples?: unknown }).samples;
  }

  const harvest = harvestRsiSignals({
    samples: customSamples as never,
    max_proposals: opts.maxProposals ?? 6,
  });

  // Step 3: Propose & Schema-Check (in-process validator + cross-language contracts/tools/validate_contracts.py)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yw-rsi-iterate-"));
  let contractCheckPassed = false;
  let contractValidatorSummary = "";
  try {
    for (const p of harvest.proposals) {
      if (p.human_gate_required !== true || p.draft_json.status !== "draft") {
        throw new Error(`Safety invariant violated on ${p.proposal_id}`);
      }
      const inProcErrs = validateRsiDraftAsset(p.asset_type, p.draft_json);
      if (inProcErrs.length > 0) {
        throw new Error(`In-process validation failed for ${p.target_id}: ${inProcErrs.join("; ")}`);
      }
      const filePath = path.join(tmpDir, `${p.target_id}.json`);
      fs.writeFileSync(filePath, JSON.stringify(p.draft_json, null, 2), "utf-8");
    }

    const validatorScript = path.join(cfg.repoRoot, "contracts", "tools", "validate_contracts.py");
    const py = spawnSync(
      "python3",
      [validatorScript, "--audit-dir", tmpDir, "--strict-audit"],
      { encoding: "utf-8" },
    );
    if (py.status !== 0) {
      throw new Error(
        `validate_contracts.py rejected RSI drafts (exit ${py.status}):\n${py.stdout}\n${py.stderr}`,
      );
    }
    contractCheckPassed = true;
    const summaryLine = (py.stdout || "")
      .split("\n")
      .find((line) => line.includes("只读交叉校验汇总"));
    contractValidatorSummary = summaryLine ? summaryLine.trim() : "validate_contracts.py --strict-audit OK";
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const report = {
    ok: true,
    stage_sequence: ["evaluate", "harvest_and_reflect", "propose_and_schema_check"],
    engine_version: harvest.engine_version,
    golden_baseline: telemetry.golden_baseline,
    content_inventory: telemetry.content_inventory,
    total_signals_analyzed: harvest.total_signals_analyzed,
    clusters_count: harvest.clusters.length,
    clusters: harvest.clusters,
    proposals_count: harvest.proposals.length,
    proposals_summary: harvest.proposals.map((p) => ({
      proposal_id: p.proposal_id,
      asset_type: p.asset_type,
      target_id: p.target_id,
      station: p.station,
      tracks: p.tracks,
      title: p.draft_json.title,
      status: p.draft_json.status,
      human_gate_required: p.human_gate_required,
    })),
    golden_candidates_count: harvest.golden_candidates.length,
    contract_schema_check: {
      passed: contractCheckPassed,
      summary: contractValidatorSummary,
    },
    safety_invariant: harvest.safety_invariant,
  };

  const jsonOut = JSON.stringify(report, null, 2);
  if (opts.outPath) {
    fs.writeFileSync(path.resolve(opts.outPath), jsonOut + "\n", "utf-8");
  }
  console.log(jsonOut);
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
