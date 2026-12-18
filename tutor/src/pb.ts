import type {
  StationNumber,
  SupportedLocale,
  Track,
  TrackOrAudienceMode,
  UserRole,
} from "../../contracts/tutor-api.js";
import type { RuntimeConfig } from "./config.js";

export interface PbUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  track?: TrackOrAudienceMode;
  locale?: SupportedLocale;
  cohort_id?: string;
  birth_year?: number;
}

export interface PbProject {
  id: string;
  owner: string;
  title: string;
  current_station: StationNumber;
  status: "active" | "archived";
  created: string;
  updated: string;
}

export interface PbStation {
  id: string;
  project: string;
  station: StationNumber;
  status: "active" | "submitted" | "returned" | "passed";
  started_at?: string;
  return_count: number;
  hint_level_max: number;
  created: string;
  updated: string;
}

export interface PbSubmission {
  id: string;
  owner: string;
  station: string;
  version: number;
  template_id: string;
  template_version: string;
  content: Record<string, unknown>;
  status: "draft" | "submitted" | "returned" | "passed";
  submitted_at?: string;
  claimed_by?: string;
  claimed_at?: string;
  created: string;
  updated: string;
}

export interface PbEvidence {
  id: string;
  owner: string;
  submission: string;
  type: string;
  section: string;
  item?: number;
  text?: string;
  speaker?: string;
  url?: string;
  file?: string;
  receipt_status?: string;
  receipt_quote?: string;
  receipt_want_score?: number;
  receipt_exempt?: boolean;
  receipt_exempt_reason?: string;
  receipt_exempt_by?: string;
  currency?: string;
  amount?: number;
  payment_reconciled?: boolean;
  retention_week?: number;
  retention_outcome?: string;
}

export interface PbPortfolioShare {
  id: string;
  owner: string;
  project: string;
  token_hash: string;
  label?: string;
  audience_mode?: string;
  locale?: SupportedLocale;
  snapshot_json?: Record<string, unknown>;
  allow_parent_notes?: boolean;
  expires_at: string;
  revoked?: boolean;
  view_count?: number;
  created: string;
  updated: string;
}

export interface PbReceipt {
  id: string;
  owner: string;
  evidence: string;
  token_hash: string;
  expires_at: string;
  status: "pending" | "confirmed" | "denied" | "expired" | "suspicious";
  suspicious?: boolean;
  respondent_quote?: string;
  want_score?: number;
  confirmed_at?: string;
  device_hint?: string;
  created: string;
  updated: string;
}

export interface PbTwin {
  id: string;
  owner: string;
  project: string;
  persona_label: string;
  source_evidence_ids?: string[];
  quotes: Array<{ id: string; text: string; source_evidence_id?: string; from_actual?: boolean }>;
  facts: Array<{ id: string; content: string; quote_ids: string[] }>;
  unknowns?: string[];
  to_ask_list?: string[];
  stance?: Record<string, unknown>;
  messages?: Array<Record<string, unknown>>;
  practice_only?: boolean;
  created: string;
  updated: string;
}

export interface PbPrediction {
  id: string;
  owner: string;
  project: string;
  twin: string;
  station: 3 | 4;
  items: Array<Record<string, unknown>>;
  locked: boolean;
  locked_at?: string;
  actual?: Array<Record<string, unknown>>;
  score?: Record<string, unknown>;
  created: string;
  updated: string;
}

export interface PbBuild {
  id: string;
  owner: string;
  project: string;
  station: StationNumber;
  zone: "prompt_blocks" | "ab_compare" | "prototype" | "exam" | "tool_card";
  version: number;
  parent?: string;
  html?: string;
  prompt_cards?: Record<string, unknown>;
  layout_json?: Record<string, unknown>;
  exam_cases?: Record<string, unknown>;
  range_id?: string;
  practice_only?: boolean;
  created: string;
  updated: string;
}

export interface PbContentItem {
  id: string;
  content_id: string;
  content_type: "card" | "rubric" | "template" | "hints" | "role" | "lecture" | "range";
  version: string;
  status: "draft" | "reviewed" | "published" | "archived";
  locale: string;
  title: string;
  summary: string;
  stations: string[];
  tracks: Track[];
  domain?: string;
  strand?: string;
  difficulty?: string;
  payload: Record<string, unknown>;
  publish_gate_ok: boolean;
}

export interface PbTutorSession {
  id: string;
  owner: string;
  project: string;
  station: StationNumber;
  mode: "explain" | "roleplay" | "preview" | "twin" | "build";
  prompt_id: string;
  prompt_version: string;
  model?: string;
  role_id?: string;
  difficulty?: 1 | 2 | 3;
  public_profile?: Record<string, unknown>;
  hidden_card?: Record<string, unknown>;
  messages: Array<Record<string, unknown>>;
  state?: Record<string, unknown>;
  hint_level_used?: number;
  debrief?: Record<string, unknown>;
  submission?: string;
  ended?: boolean;
  end_type?: string;
  created: string;
  updated: string;
}

export interface PbRubricScore {
  id: string;
  submission: string;
  scorer_type: "ai_estimate" | "mentor";
  scorer?: string;
  rubric_id: string;
  rubric_version: string;
  dimensions: Array<Record<string, unknown>>;
  total: number;
  missing_evidence_list?: string[];
  prompt_version?: string;
  tutor_session?: string;
  created: string;
}

export class PocketBaseClient {
  private suToken: string | null = null;
  private suTokenFetchedAt = 0;

  constructor(private readonly cfg: RuntimeConfig) {}

  async isHealthy(): Promise<boolean> {
    try {
      const resp = await fetch(`${this.cfg.pbUrl}/api/health`, {
        signal: AbortSignal.timeout(3000),
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  async verifyUserToken(bearerToken: string): Promise<PbUser | null> {
    if (!bearerToken) return null;
    try {
      const resp = await fetch(
        `${this.cfg.pbUrl}/api/collections/users/auth-refresh`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${bearerToken}` },
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!resp.ok) return null;
      const data = (await resp.json()) as { record?: PbUser };
      return data.record ?? null;
    } catch {
      return null;
    }
  }

  private async ensureSuperuserToken(force = false): Promise<string> {
    const now = Date.now();
    if (!force && this.suToken && now - this.suTokenFetchedAt < 20 * 60 * 1000) {
      return this.suToken;
    }
    const resp = await fetch(
      `${this.cfg.pbUrl}/api/collections/_superusers/auth-with-password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identity: this.cfg.pbAdminEmail,
          password: this.cfg.pbAdminPassword,
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`PocketBase superuser login failed (${resp.status}): ${txt}`);
    }
    const data = (await resp.json()) as { token: string };
    this.suToken = data.token;
    this.suTokenFetchedAt = now;
    return this.suToken;
  }

  async request<T>(
    method: string,
    apiPath: string,
    body?: unknown,
    retryAuth = true,
  ): Promise<{ status: number; data: T | null; rawText: string }> {
    const token = await this.ensureSuperuserToken();
    const resp = await fetch(`${this.cfg.pbUrl}${apiPath}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (resp.status === 401 && retryAuth) {
      await this.ensureSuperuserToken(true);
      return this.request<T>(method, apiPath, body, false);
    }
    const rawText = await resp.text();
    let data: T | null = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText) as T;
      } catch {
        data = null;
      }
    }
    return { status: resp.status, data, rawText };
  }

  async listRecords<T>(
    collection: string,
    opts?: { filter?: string; sort?: string; perPage?: number; expand?: string },
  ): Promise<T[]> {
    const params = new URLSearchParams();
    params.set("perPage", String(opts?.perPage ?? 200));
    if (opts?.filter) params.set("filter", opts.filter);
    if (opts?.sort) params.set("sort", opts.sort);
    if (opts?.expand) params.set("expand", opts.expand);
    const { status, data, rawText } = await this.request<{ items: T[] }>(
      "GET",
      `/api/collections/${collection}/records?${params.toString()}`,
    );
    if (status !== 200 || !data) {
      throw new Error(`PB list ${collection} failed (${status}): ${rawText}`);
    }
    return data.items;
  }

  async getRecord<T>(collection: string, id: string): Promise<T | null> {
    const { status, data } = await this.request<T>(
      "GET",
      `/api/collections/${collection}/records/${encodeURIComponent(id)}`,
    );
    if (status === 404) return null;
    if (status !== 200 || !data) {
      throw new Error(`PB get ${collection}/${id} failed (${status})`);
    }
    return data;
  }

  async createRecord<T>(collection: string, body: Record<string, unknown>): Promise<T> {
    const { status, data, rawText } = await this.request<T>(
      "POST",
      `/api/collections/${collection}/records`,
      body,
    );
    if (status !== 200 || !data) {
      throw new Error(`PB create ${collection} failed (${status}): ${rawText}`);
    }
    return data;
  }

  async updateRecord<T>(
    collection: string,
    id: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    const { status, data, rawText } = await this.request<T>(
      "PATCH",
      `/api/collections/${collection}/records/${encodeURIComponent(id)}`,
      body,
    );
    if (status !== 200 || !data) {
      throw new Error(`PB update ${collection}/${id} failed (${status}): ${rawText}`);
    }
    return data;
  }

  async getPublishedContent(
    contentType: PbContentItem["content_type"],
    station: StationNumber,
    track: Track,
  ): Promise<PbContentItem[]> {
    const items = await this.listRecords<PbContentItem>("content_items", {
      filter: `status = "published" && content_type = "${contentType}"`,
      perPage: 200,
    });
    const stStr = String(station);
    return items.filter((it) => {
      const stOk = !it.stations?.length || it.stations.includes(stStr);
      const trOk = !it.tracks?.length || it.tracks.includes(track);
      return stOk && trOk;
    });
  }

  async getPublishedByContentId(contentId: string): Promise<PbContentItem | null> {
    const items = await this.listRecords<PbContentItem>("content_items", {
      filter: `status = "published" && content_id = "${escapePbFilter(contentId)}"`,
      perPage: 1,
    });
    return items[0] ?? null;
  }
}

export function escapePbFilter(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
