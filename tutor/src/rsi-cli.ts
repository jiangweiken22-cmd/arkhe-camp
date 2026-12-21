import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "./config.js";
import { PocketBaseClient } from "./pb.js";
import {
  buildRsiTelemetryAsync,
  harvestRsiSignalsAsync,
  validateRsiDraftAsset,
} from "./rsi.js";

function parseArgs(argv: string[]): {
  inputPath?: string;
  maxProposals?: number;
  outPath?: string;
  augmentWeb?: boolean;
} {
  const opts: {
    inputPath?: string;
    maxProposals?: number;
    outPath?: string;
    augmentWeb?: boolean;
  } = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input" && argv[i + 1]) {
      opts.inputPath = argv[++i];
    } else if (arg === "--max-proposals" && argv[i + 1]) {
      opts.maxProposals = Number.parseInt(argv[++i], 10);
    } else if (arg === "--out" && argv[i + 1]) {
      opts.outPath = argv[++i];
    } else if (arg === "--augment-web") {
      opts.augmentWeb = true;
    }
  }
  return opts;
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  const opts = parseArgs(process.argv.slice(2));
  const pb = new PocketBaseClient(cfg);

  // Step 1: Evaluate baseline telemetry, corpus inventory & golden gate inventory
  const telemetry = await buildRsiTelemetryAsync(cfg, pb);
  if (telemetry.golden_baseline.total_cases < 250) {
    throw new Error(
      `Golden baseline expected >= 250 cases, found ${telemetry.golden_baseline.total_cases} in ${cfg.goldenDir}`,
    );
  }
  if ((telemetry.corpus_inventory?.total_entries ?? 0) < 136) {
    throw new Error(
      `Corpus expected >= 136 authoritative entries (8 pillars), found ${telemetry.corpus_inventory?.total_entries ?? 0}`,
    );
  }

  // Step 2: Harvest & Reflect (PB live + seed/custom signals + coverage gaps + optional web augmentation)
  let customSamples = undefined;
  if (opts.inputPath) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(opts.inputPath), "utf-8")) as unknown;
    customSamples = Array.isArray(raw) ? raw : (raw as { samples?: unknown }).samples;
  }

  const harvest = await harvestRsiSignalsAsync(
    {
      samples: customSamples as never,
      max_proposals: opts.maxProposals ?? 6,
      augment_web: Boolean(opts.augmentWeb),
    },
    { pb, cfg, augmentWeb: Boolean(opts.augmentWeb) },
  );

  // Step 3: Propose, Schema-Check & Precision Benchmark Gate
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

    const crossRefPy = spawnSync(
      "python3",
      [
        "-c",
        `import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(sys.argv[1]) / "contracts" / "tools"))
import verify_cross_refs as vcr
assets = vcr.load_assets()
for p in sorted(Path(sys.argv[2]).glob("*.json")):
    obj = json.loads(p.read_text(encoding="utf-8"))
    obj["__path"] = f"rsi_draft/{p.name}"
    assets[obj["id"]] = obj
res = vcr.check_closure(assets)
errs = res["dangling"] + res["self_refs"] + res["islands"] + res["track_gaps"]
if errs:
    print("\\n".join(errs), file=sys.stderr)
    sys.exit(1)
`,
        cfg.repoRoot,
        tmpDir,
      ],
      { encoding: "utf-8" },
    );
    if (crossRefPy.status !== 0) {
      throw new Error(
        `verify_cross_refs.py closure check rejected RSI drafts (exit ${crossRefPy.status}):\n${crossRefPy.stderr}`,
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

  if (!harvest.precision_benchmark?.benchmark_passed) {
    throw new Error(
      `Precision benchmark gate failed: ${JSON.stringify(harvest.precision_benchmark)}`,
    );
  }

  const report = {
    ok: true,
    stage_sequence: [
      "evaluate_baseline_and_corpus",
      "harvest_live_or_seed_and_detect_gaps",
      "reflect_and_synthesize_with_citations",
      "schema_check_and_precision_benchmark_gate",
    ],
    engine_version: harvest.engine_version,
    data_sources_used: harvest.data_sources_used,
    web_augmented_count: harvest.web_augmented_count ?? 0,
    golden_baseline: telemetry.golden_baseline,
    corpus_inventory: telemetry.corpus_inventory,
    content_inventory: telemetry.content_inventory,
    coverage_gaps_count: harvest.coverage_gaps?.length ?? 0,
    coverage_gaps: harvest.coverage_gaps,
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
      schema_valid: p.schema_valid,
      benchmark_passed: p.benchmark_passed,
      corpus_anchor_ids: p.corpus_anchor_ids,
      source_citations: p.source_citations,
    })),
    source_citations: harvest.source_citations,
    precision_benchmark: harvest.precision_benchmark,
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

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
