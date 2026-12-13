import fs from "node:fs";
import path from "node:path";

export interface PromptTemplate {
  id: string;
  version: string;
  mode: string;
  filename: string;
  variables: string[];
  body: string;
}

export class PromptStore {
  private readonly byId = new Map<string, PromptTemplate>();

  constructor(private readonly promptsDir: string) {
    this.reload();
  }

  reload(): void {
    this.byId.clear();
    if (!fs.existsSync(this.promptsDir)) {
      throw new Error(`Prompts directory not found: ${this.promptsDir}`);
    }
    const files = fs
      .readdirSync(this.promptsDir)
      .filter((f) => f.endsWith(".md"))
      .sort();

    for (const filename of files) {
      const fullPath = path.join(this.promptsDir, filename);
      const raw = fs.readFileSync(fullPath, "utf-8");
      const parsed = parsePromptMarkdown(filename, raw);
      this.byId.set(parsed.id, parsed);
    }
  }

  get(id: string): PromptTemplate {
    const p = this.byId.get(id);
    if (!p) {
      throw new Error(`Prompt "${id}" not found in ${this.promptsDir}`);
    }
    return p;
  }

  loadedSummary(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [id, p] of this.byId.entries()) {
      out[id] = p.version;
    }
    return out;
  }

  render(id: string, vars: Record<string, string>): { prompt: PromptTemplate; rendered: string } {
    const prompt = this.get(id);
    let rendered = prompt.body;
    for (const [key, value] of Object.entries(vars)) {
      rendered = rendered.split(`{{${key}}}`).join(value);
    }
    return { prompt, rendered };
  }
}

function parsePromptMarkdown(filename: string, raw: string): PromptTemplate {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!m) {
    throw new Error(`Invalid prompt frontmatter in ${filename}`);
  }
  const front = m[1];
  const body = m[2].trim();
  const meta: Record<string, string> = {};
  for (const line of front.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    meta[key] = val;
  }
  const varsRaw = (meta.variables || "").replace(/^\[|\]$/g, "");
  const variables = varsRaw
    ? varsRaw.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  return {
    id: meta.id || filename.split("@")[0],
    version: meta.version || "0.1.0",
    mode: meta.mode || "unknown",
    filename,
    variables,
    body,
  };
}
