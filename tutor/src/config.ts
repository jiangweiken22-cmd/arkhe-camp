import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// dist/tutor/src -> repo root is ../../../.. ; src/ -> ../..
function resolveRepoRoot(): string {
  const candidates = [
    path.resolve(__dirname, "../../.."),
    path.resolve(__dirname, "../../../.."),
    path.resolve(__dirname, "../.."),
    process.cwd(),
    path.resolve(process.cwd(), ".."),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, "contracts", "pb_schema.json")) &&
      fs.existsSync(path.join(dir, "tutor", "package.json"))
    ) {
      return dir;
    }
  }
  return path.resolve(__dirname, "../../../..");
}

export interface RuntimeConfig {
  repoRoot: string;
  pbUrl: string;
  pbAdminEmail: string;
  pbAdminPassword: string;
  llmBaseUrl: string;
  llmApiKey: string;
  llmMode: "auto" | "live" | "deterministic";
  llmTimeoutMs: number;
  textModel: string;
  visionModel: string;
  asrModel: string;
  judgeModel: string;
  tutorHost: string;
  tutorPort: number;
  corsOrigin: string;
  promptsDir: string;
  tracksDir: string;
  goldenDir: string;
  contentDir: string;
  corpusPath: string;
  publicBaseUrl: string;
  arkheOsBaseUrl: string;
  arkheOsApiToken: string;
}

export function loadConfig(): RuntimeConfig {
  const repoRoot = resolveRepoRoot();
  const llmBaseUrl = (
    process.env.LLM_BASE_URL ||
    process.env.LITELLM_BASE_URL ||
    ""
  ).trim();
  const llmApiKey = (
    process.env.LLM_API_KEY ||
    process.env.LITELLM_API_KEY ||
    ""
  ).trim();

  const rawMode = (process.env.LLM_MODE || "auto").toLowerCase();
  const llmMode: "auto" | "live" | "deterministic" =
    rawMode === "live" || rawMode === "deterministic" ? rawMode : "auto";

  const port = Number.parseInt(process.env.TUTOR_PORT || "8787", 10);
  const rawTimeout = Number.parseInt(process.env.LLM_TIMEOUT_MS || "35000", 10);
  const llmTimeoutMs = Number.isFinite(rawTimeout)
    ? Math.max(5000, Math.min(120000, rawTimeout))
    : 35000;

  return {
    repoRoot,
    pbUrl: (process.env.PB_URL || "http://127.0.0.1:8090").replace(/\/$/, ""),
    pbAdminEmail: process.env.PB_ADMIN_EMAIL || "tutor-svc@yuandian.local",
    pbAdminPassword: process.env.PB_ADMIN_PASSWORD || "change-me-local",
    llmBaseUrl,
    llmApiKey,
    llmMode,
    llmTimeoutMs,
    textModel: process.env.TEXT_MODEL || process.env.LLM_MODEL || "deepseek-chat",
    visionModel: process.env.VISION_MODEL || "qwen-vl-max",
    asrModel: process.env.ASR_MODEL || "paraformer-v2",
    judgeModel: process.env.JUDGE_MODEL || "claude-sonnet",
    tutorHost: process.env.TUTOR_HOST || "127.0.0.1",
    tutorPort: Number.isFinite(port) && port > 0 ? port : 8787,
    corsOrigin: process.env.CORS_ORIGIN || "*",
    promptsDir: process.env.PROMPTS_DIR
      ? path.resolve(process.env.PROMPTS_DIR)
      : path.join(repoRoot, "tutor", "prompts"),
    tracksDir: path.join(repoRoot, "contracts", "content", "examples"),
    goldenDir: path.join(repoRoot, "tutor", "golden"),
    contentDir: path.join(repoRoot, "content"),
    corpusPath: path.join(repoRoot, "tutor", "corpus", "pedagogy-biz-corpus.json"),
    publicBaseUrl: (process.env.PUBLIC_BASE_URL || "").trim().replace(/\/+$/, ""),
    arkheOsBaseUrl: (process.env.ARKHEOS_BASE_URL || "").trim().replace(/\/+$/, ""),
    arkheOsApiToken: (process.env.ARKHEOS_API_TOKEN || "").trim(),
  };
}

const PLACEHOLDER_API_KEYS = new Set([
  "sk-local-dev",
  "sk-your-key-here",
  "sk-placeholder",
  "your-api-key",
  "change-me",
  "change-me-local",
]);

export function hasLiveLlm(cfg: RuntimeConfig): boolean {
  if (cfg.llmMode === "deterministic") return false;
  if (!cfg.llmBaseUrl || !cfg.llmApiKey) return false;
  if (PLACEHOLDER_API_KEYS.has(cfg.llmApiKey.trim().toLowerCase())) {
    return cfg.llmMode === "live";
  }
  return true;
}

export function hasLiveVision(cfg: RuntimeConfig): boolean {
  return hasLiveLlm(cfg) && Boolean((cfg.visionModel || "").trim());
}
