import { loadConfig } from "./config.js";
import { TutorEngine } from "./engine.js";
import { LlmGateway } from "./llm.js";
import { PocketBaseClient } from "./pb.js";
import { PromptStore } from "./prompts.js";
import { createTutorServer } from "./server.js";

const cfg = loadConfig();
const prompts = new PromptStore(cfg.promptsDir);
const pb = new PocketBaseClient(cfg);
const llm = new LlmGateway(cfg);
const engine = new TutorEngine(cfg, pb, prompts, llm);
const server = createTutorServer(cfg, engine);

server.listen(cfg.tutorPort, cfg.tutorHost, () => {
  console.log(
    `[tutor] listening on http://${cfg.tutorHost}:${cfg.tutorPort} ` +
      `(PB=${cfg.pbUrl}, mode=${llm.isLiveConfigured() ? "live-llm" : "deterministic"}, tts=false)`,
  );
  console.log(`[tutor] prompts loaded: ${JSON.stringify(prompts.loadedSummary())}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
