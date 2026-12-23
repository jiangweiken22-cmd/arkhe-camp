import crypto from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { AudienceMode, PillarType } from "../../contracts/tutor-api.js";
import { TutorHttpError } from "./engine.js";
import { escapePbFilter, type PbUser, type PocketBaseClient } from "./pb.js";

// ==================== Academic Taxonomy Metadata (12 Departments x 7 Pillars) ====================

export type DepartmentId =
  | "DEPT-01"
  | "DEPT-02"
  | "DEPT-03"
  | "DEPT-04"
  | "DEPT-05"
  | "DEPT-06"
  | "DEPT-07"
  | "DEPT-08"
  | "DEPT-09"
  | "DEPT-10"
  | "DEPT-11"
  | "DEPT-12";

export interface DepartmentMeta {
  id: DepartmentId;
  name_zh: string;
  name_en: string;
  short_zh: string;
  short_en: string;
}

export interface PillarMeta {
  id: PillarType;
  code: string;
  name_zh: string;
  name_en: string;
  description_zh: string;
  description_en: string;
}

export const DEPARTMENTS: readonly DepartmentMeta[] = [
  {
    id: "DEPT-01",
    name_zh: "AI 算法原理与数学基座",
    name_en: "AI Math & Core Foundations",
    short_zh: "数学基座",
    short_en: "AI Math",
  },
  {
    id: "DEPT-02",
    name_zh: "现代大模型、推理与后训练",
    name_en: "LLMs, Reasoning & Post-Training",
    short_zh: "大模型推理",
    short_en: "LLMs & RL",
  },
  {
    id: "DEPT-03",
    name_zh: "Agent 工程、MCP、RAG 与评测",
    name_en: "Agent Harness, MCP, RAG & Evals",
    short_zh: "Agent 与评测",
    short_en: "Agents & Evals",
  },
  {
    id: "DEPT-04",
    name_zh: "AI 系统、端侧推理、具身与多模态",
    name_en: "AI Systems, Edge, Multimodal & Robotics",
    short_zh: "AI 系统与端侧",
    short_en: "AI Systems",
  },
  {
    id: "DEPT-05",
    name_zh: "精益创业、客户发现与 MVP 验证",
    name_en: "Lean Venture, Mom Test & MVP",
    short_zh: "精益验证",
    short_en: "Lean Venture",
  },
  {
    id: "DEPT-06",
    name_zh: "MBA 核心商学：经济、财务与定价",
    name_en: "MBA Core: Economics, Finance & Pricing",
    short_zh: "商业与财务",
    short_en: "MBA Core",
  },
  {
    id: "DEPT-07",
    name_zh: "竞争战略、护城河与增长营销",
    name_en: "Strategy, Moats & GTM Marketing",
    short_zh: "战略与增长",
    short_en: "Strategy & GTM",
  },
  {
    id: "DEPT-08",
    name_zh: "OPC 一人公司、独立产品与跨境出海",
    name_en: "OPC, Indie Products & Cross-Border",
    short_zh: "OPC 与独立产品",
    short_en: "Indie & OPC",
  },
  {
    id: "DEPT-09",
    name_zh: "复杂系统、博弈论与科学计算",
    name_en: "Complex Systems, Game Theory & AI4Science",
    short_zh: "复杂系统与博弈",
    short_en: "Systems & Games",
  },
  {
    id: "DEPT-10",
    name_zh: "认知科学、科技史与设计叙事",
    name_en: "Cognitive Science, Tech History & Design",
    short_zh: "认知与设计",
    short_en: "Cognition & Design",
  },
  {
    id: "DEPT-11",
    name_zh: "商法、知识产权、开源合规与治理",
    name_en: "Law, IP, OSS Licensing & AI Governance",
    short_zh: "合规与治理",
    short_en: "Law & Governance",
  },
  {
    id: "DEPT-12",
    name_zh: "批判性思维、案例研讨与对抗辩论",
    name_en: "Critical Thinking, Case Study & Debate",
    short_zh: "思辨与辩论",
    short_en: "Logic & Debate",
  },
] as const;

export const PILLARS: readonly PillarMeta[] = [
  {
    id: "core_required",
    code: "REQ",
    name_zh: "必修课",
    name_en: "Core Required",
    description_zh: "核心底层原理与实战方法论主干课程",
    description_en: "Foundational required curriculum across AI engineering and venture judgment.",
  },
  {
    id: "elective",
    code: "ELV",
    name_zh: "自选课",
    name_en: "Electives",
    description_zh: "按兴趣方向自由选修的专题与实践课程",
    description_en: "Self-selected thematic courses across tracks and domains.",
  },
  {
    id: "knowledge_frontier",
    code: "KNW",
    name_zh: "知识课",
    name_en: "Knowledge Frontier",
    description_zh: "AI 前沿机制、论文拆解与硬核工程原理",
    description_en: "Frontier AI mechanisms, paper breakdowns, and rigorous engineering theory.",
  },
  {
    id: "cross_disciplinary",
    code: "EXT",
    name_zh: "拓展课",
    name_en: "Cross-Disciplinary",
    description_zh: "跨学科视野、系统思维与科技史演进",
    description_en: "Cross-disciplinary systems thinking, economics, and history of technology.",
  },
  {
    id: "case_seminar",
    code: "SEM",
    name_zh: "讨论课",
    name_en: "Case Seminar",
    description_zh: "两难困境、商业案例与前沿论文深度研讨",
    description_en: "High-agency seminars on dilemmas, business cases, and research papers.",
  },
  {
    id: "structured_debate",
    code: "DEB",
    name_zh: "辩论课",
    name_en: "Structured Debate",
    description_zh: "逻辑谬误识别、五大赛制与红蓝军对抗",
    description_en: "Logical fallacy detection, debate formats, and red-blue team sparring.",
  },
  {
    id: "lab_practicum",
    code: "LAB",
    name_zh: "实验课",
    name_en: "Lab Practicum",
    description_zh: "算法实验、排错靶场、博弈模拟与手搓实训",
    description_en: "Hands-on labs, debugging ranges, market simulations, and from-scratch builds.",
  },
] as const;

export const VALID_DEPARTMENT_IDS = new Set<string>(DEPARTMENTS.map((d) => d.id));
export const VALID_PILLAR_IDS = new Set<string>(PILLARS.map((p) => p.id));
export const VALID_AGE_TRACKS = new Set<string>(["track_a", "track_b", "track_c", "adult"]);
export const VALID_CLASSROOM_MODES = new Set<string>([
  "lesson",
  "conundrum",
  "case",
  "paper",
  "debate",
  "simulation",
  "custom_topic",
]);

export const ALLOWED_GREEN_LICENSES = new Set<string>([
  "Original",
  "MIT",
  "Apache-2.0",
  "BSD-3-Clause",
  "ISC",
  "CC0-1.0",
  "CC-BY-3.0",
  "CC-BY-4.0",
]);

export const RESTRICTED_LICENSE_PATTERN =
  /\b(?:CC[\s-]*BY[\s-]*NC(?:[\s-]*(?:SA|ND))?|CC[\s-]*BY[\s-]*ND|A?GPL(?:-[0-9.]+)?)\b/i;

export const AI_CLICHE_PATTERN =
  /(?:说人话|白话|零黑话|赋能|飞轮|无缝|破局|升级版本|\bempower\b|\bseamless\b|\bunlock\b|\bdelve\b|\bgame-changer\b|\u2014)/i;

export const MAX_VIDEO_UPLOAD_BYTES = 120 * 1024 * 1024; // 120 MB
const SAFE_VIDEO_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(mp4|webm)$/;

// ==================== Data Contracts ====================

export interface CatalogOpenSourceRef {
  source: string;
  license: string;
  url?: string;
  usage_scope?: "original" | "adapted_permissive" | "external_link_only";
  adaptation_note?: string;
  verified_at?: string;
}

export interface ExternalFurtherReading {
  title: string;
  url: string;
  license: "External-Link-Only";
  summary: string;
}

export interface CatalogCourse {
  id: string;
  code: string;
  pillar_type: PillarType;
  department_id: DepartmentId;
  subtopic_zh: string;
  subtopic_en: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  age_tracks: AudienceMode[];
  difficulty: number;
  duration_minutes: number;
  prerequisites: string[];
  learning_outcomes_zh: string[];
  learning_outcomes_en: string[];
  hands_on_task_zh: string;
  hands_on_task_en: string;
  verification_check_zh: string;
  verification_check_en: string;
  linked_lab_id: string | null;
  linked_classroom_mode: string;
  tags: string[];
  open_source_ref: CatalogOpenSourceRef;
  external_further_reading?: ExternalFurtherReading[];
  assignable_by_mentor: boolean;
  selectable_by_student: boolean;
  source_type?: "official" | "community";
  video_url?: string;
  author_id?: string;
  author_name?: string;
}

export interface CatalogStatsResponse {
  total_courses: number;
  official_count: number;
  community_published_count: number;
  by_pillar: Record<PillarType, number>;
  by_department: Record<DepartmentId, number>;
  by_track: Record<AudienceMode, number>;
  departments: readonly DepartmentMeta[];
  pillars: readonly PillarMeta[];
}

export interface CatalogSearchParams {
  q?: string;
  pillar?: string;
  department?: string;
  track?: string;
  difficulty?: number;
  source?: "all" | "official" | "community";
  page?: number;
  limit?: number;
}

export interface CatalogSearchResponse {
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  items: CatalogCourse[];
}

export interface UploadedVideoResult {
  video_id: string;
  filename: string;
  video_url: string;
  size_bytes: number;
  mime_type: "video/mp4" | "video/webm";
}

export interface TransformQuizQuestion {
  id: string;
  prompt_zh: string;
  prompt_en: string;
  options: Array<{ id: string; text_zh: string; text_en: string }>;
  correct_option_id: string;
  explanation_zh: string;
  explanation_en: string;
}

export interface TransformGuideInput {
  title_zh?: string;
  title_en?: string;
  pillar_type?: string;
  department_id?: string;
  age_tracks?: unknown;
  raw_outline?: string;
  video_url?: string;
  license?: string;
  dco_signed?: boolean;
  hands_on_task_zh?: string;
  hands_on_task_en?: string;
  verification_check_zh?: string;
  verification_check_en?: string;
  quiz_questions?: unknown;
  difficulty?: number;
  duration_minutes?: number;
}

export interface TransformMissingItem {
  code: string;
  severity: "blocker" | "recommended";
  label_zh: string;
  label_en: string;
  fix_tip_zh: string;
  fix_tip_en: string;
}

export interface TransformStructuredAct {
  act_no: number;
  scene_type:
    | "slide_board"
    | "multi_agent_dialogue"
    | "stance_or_quiz"
    | "sandbox_experiment"
    | "interactive_arena"
    | "synthesis_board";
  title_zh: string;
  title_en: string;
  goal_zh: string;
  goal_en: string;
  duration_minutes: number;
}

export interface TransformBlueprint {
  suggested_code: string;
  structured_acts: TransformStructuredAct[];
  suggested_hands_on_zh: string;
  suggested_hands_on_en: string;
  suggested_check_zh: string;
  suggested_check_en: string;
  suggested_quiz: TransformQuizQuestion[];
  classroom_ready: true;
  openmaic_import_payload: {
    source_type: string;
    topic: string;
    pillar_type: PillarType;
    track_id: AudienceMode;
    locale: "zh-CN" | "en-US";
    video_url?: string;
    outline_summary: string;
    structured_acts: TransformStructuredAct[];
  };
}

export interface TransformGuideResult {
  readiness_score: number;
  passed_gate: boolean;
  missing_items: TransformMissingItem[];
  license_verdict: "GREEN" | "RED";
  transformed_blueprint: TransformBlueprint;
}

export interface UploadedCourseRecord {
  id: string;
  course_code: string;
  author_id: string;
  author_name: string;
  author_role: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  pillar_type: PillarType;
  department_id: DepartmentId;
  age_tracks: AudienceMode[];
  difficulty: number;
  duration_minutes: number;
  video_url?: string;
  video_filename?: string;
  license: string;
  dco_signed: boolean;
  raw_outline: string;
  hands_on_task_zh: string;
  hands_on_task_en: string;
  verification_check_zh: string;
  verification_check_en: string;
  quiz_questions: TransformQuizQuestion[];
  tags: string[];
  readiness_score: number;
  blueprint: TransformBlueprint;
  status: "draft" | "submitted" | "published" | "rejected";
  reviewer_id?: string;
  review_note?: string;
  reviewed_at?: string;
  published_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CatalogStudioConfig {
  catalogDir: string;
  storageDir: string;
  uploadDir: string;
  pb?: PocketBaseClient | null;
}

export interface CatalogStudioRouteContext {
  service: CatalogStudioService;
  user: PbUser;
  url: URL;
}

// ==================== Shared Auth & Persistence Helpers ====================

export function isMentorOrAdmin(user: PbUser): boolean {
  return (
    user.role === "mentor" ||
    user.role === "admin" ||
    user.role === "coach" ||
    user.role === "industry_mentor"
  );
}

export function resolveWave4User(
  req: IncomingMessage,
  url: URL,
  body: Record<string, unknown>,
  authUser: PbUser | null,
): PbUser {
  if (authUser) return authUser;
  const rawRole = String(
    req.headers["x-demo-role"] ||
      url.searchParams.get("demo_role") ||
      (typeof body.demo_role === "string" ? body.demo_role : "") ||
      "student",
  )
    .trim()
    .toLowerCase();
  const isMentor = rawRole === "mentor" || rawRole === "admin" || rawRole === "coach";
  const rawId = String(
    req.headers["x-demo-user-id"] ||
      (typeof body.demo_user_id === "string" ? body.demo_user_id : "") ||
      "",
  )
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 64);

  const id = rawId || (isMentor ? "demo_mentor" : "demo_student");
  const localeHeader = String(req.headers["x-arkhe-locale"] || "").trim();
  const audienceHeader = String(req.headers["x-arkhe-audience"] || "").trim();
  const track: AudienceMode = VALID_AGE_TRACKS.has(audienceHeader)
    ? (audienceHeader as AudienceMode)
    : "adult";

  return {
    id,
    email: `${id}@demo.local`,
    name: isMentor ? "Demo Mentor" : "Demo Student",
    role: isMentor ? "mentor" : "adult",
    track,
    locale: localeHeader === "en-US" ? "en-US" : "zh-CN",
  };
}

export function atomicWriteJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf-8");
  fs.renameSync(tmp, filePath);
}

export function safeReadJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
  } catch {
    return fallback;
  }
}

export function sendJsonResponse(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

// ==================== Video Magic Bytes & Multipart Parser ====================

export function validateVideoMagicBytes(
  buf: Buffer,
):
  | { ok: true; ext: "mp4" | "webm"; mimeType: "video/mp4" | "video/webm" }
  | { ok: false; reason: string } {
  if (!buf || buf.length < 12) {
    return {
      ok: false,
      reason: "视频文件为空或长度不足（至少需 12 字节合法容器头）",
    };
  }

  // Explicitly block text/HTML/script/executable payloads even if renamed to .mp4
  const headAscii = buf.subarray(0, Math.min(buf.length, 256)).toString("utf-8").trimStart().toLowerCase();
  if (
    headAscii.startsWith("<!doctype") ||
    headAscii.startsWith("<html") ||
    headAscii.startsWith("<script") ||
    headAscii.startsWith("<svg") ||
    headAscii.startsWith("<?xml") ||
    headAscii.startsWith("<?php") ||
    headAscii.startsWith("#!") ||
    (buf[0] === 0x4d && buf[1] === 0x5a) || // PE/MZ executable
    (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) // ELF executable
  ) {
    return {
      ok: false,
      reason: "检测到 HTML/脚本/可执行文件特征，已被安全策略拦截（仅允许真实 MP4 或 WebM 视频）",
    };
  }

  // MP4 ISO Base Media File Format: 4-byte box size + "ftyp" at offset 4..8
  const boxSize = buf.readUInt32BE(0);
  const ftyp = buf.subarray(4, 8).toString("ascii");
  if (ftyp === "ftyp" && (boxSize >= 8 || boxSize === 1)) {
    return { ok: true, ext: "mp4", mimeType: "video/mp4" };
  }

  // WebM / EBML magic header: 0x1A 0x45 0xDF 0xA3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ok: true, ext: "webm", mimeType: "video/webm" };
  }

  return {
    ok: false,
    reason: "不支持的二进制魔数：仅允许合法 MP4 (ftyp) 或 WebM (0x1A45DFA3) 视频文件",
  };
}

export function parseMultipartSingleFile(
  raw: Buffer,
  contentType: string,
): { buffer: Buffer; filename: string; partContentType: string } | null {
  const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!m) return null;
  const boundary = (m[1] || m[2] || "").trim();
  if (!boundary) return null;

  const delim = Buffer.from(`--${boundary}`);
  const crlf2 = Buffer.from("\r\n\r\n");

  let pos = raw.indexOf(delim);
  if (pos < 0) return null;

  let firstFile: { buffer: Buffer; filename: string; partContentType: string } | null = null;

  while (pos >= 0) {
    const afterDelim = pos + delim.length;
    if (afterDelim + 2 <= raw.length && raw[afterDelim] === 0x2d && raw[afterDelim + 1] === 0x2d) {
      break;
    }
    let headerStart = afterDelim;
    if (raw[headerStart] === 0x0d && raw[headerStart + 1] === 0x0a) {
      headerStart += 2;
    } else if (raw[headerStart] === 0x0a) {
      headerStart += 1;
    }

    const headerEnd = raw.indexOf(crlf2, headerStart);
    if (headerEnd < 0) break;

    const headerText = raw.subarray(headerStart, headerEnd).toString("utf-8");
    const bodyStart = headerEnd + 4;
    const nextDelim = raw.indexOf(delim, bodyStart);
    if (nextDelim < 0) break;

    let bodyEnd = nextDelim;
    if (bodyEnd >= 2 && raw[bodyEnd - 2] === 0x0d && raw[bodyEnd - 1] === 0x0a) {
      bodyEnd -= 2;
    } else if (bodyEnd >= 1 && raw[bodyEnd - 1] === 0x0a) {
      bodyEnd -= 1;
    }

    const nameMatch = /\bname="([^"]+)"/i.exec(headerText);
    const filenameMatch = /\bfilename="([^"]*)"/i.exec(headerText);
    const ctMatch = /^content-type:\s*([^\r\n]+)/im.exec(headerText);

    const fieldName = nameMatch ? nameMatch[1] : "";
    const filename = filenameMatch ? filenameMatch[1] : "";
    const partContentType = ctMatch ? ctMatch[1].trim() : "application/octet-stream";

    if (fieldName === "file" || filename) {
      const candidate = {
        buffer: raw.subarray(bodyStart, bodyEnd),
        filename: filename || "upload.mp4",
        partContentType,
      };
      if (fieldName === "file") {
        return candidate;
      }
      if (!firstFile) {
        firstFile = candidate;
      }
    }

    pos = nextDelim;
  }

  return firstFile;
}

// ==================== Intelligent Course Transformation Guide ====================

function buildSuggestedCode(pillar: PillarType, deptId: DepartmentId, title: string): string {
  const pillarMeta = PILLARS.find((p) => p.id === pillar);
  const pCode = pillarMeta?.code ?? "ELV";
  const deptNum = deptId.split("-")[1] || "01";
  const hashNum = (parseInt(crypto.createHash("sha256").update(title || "course").digest("hex").slice(0, 4), 16) % 899) + 100;
  return `USR-${pCode}-${deptNum}-${hashNum}`;
}

function buildOpenMaicActs(
  titleZh: string,
  titleEn: string,
  pillar: PillarType,
  dept: DepartmentMeta,
  durationMinutes: number,
): TransformStructuredAct[] {
  const total = Math.max(18, Math.min(180, durationMinutes || 45));
  const unit = Math.max(3, Math.round(total / 6));
  const isLab = pillar === "lab_practicum";
  const isDebate = pillar === "structured_debate" || pillar === "case_seminar";

  return [
    {
      act_no: 1,
      scene_type: "slide_board",
      title_zh: `核心机制白板：${titleZh}`,
      title_en: `Core Concept Board: ${titleEn}`,
      goal_zh: `定位 ${dept.short_zh} 问题边界，拆解 3 个关键变量与量化指标。`,
      goal_en: `Frame the ${dept.short_en} problem boundary with 3 measurable variables.`,
      duration_minutes: unit,
    },
    {
      act_no: 2,
      scene_type: "multi_agent_dialogue",
      title_zh: "三角色课堂对话与反方质疑",
      title_en: "Three-Agent Seminar Dialogue & Skeptic Probe",
      goal_zh: "由导师、实证同伴与反方挑战者围绕常见误区展开三方交锋。",
      goal_en: "Run structured exchanges across mentor, empirical peer, and contrarian skeptic.",
      duration_minutes: unit,
    },
    {
      act_no: 3,
      scene_type: "stance_or_quiz",
      title_zh: isDebate ? "先下注表态：关键权衡点" : "概念诊断测验（3 题）",
      title_en: isDebate ? "Commit Stance on the Core Trade-Off" : "Diagnostic Concept Check (3 Items)",
      goal_zh: isDebate
        ? "要求学习者在看答案前锁定初始立场并写下判断依据。"
        : "通过 3 道带解释的客观题检验前置原理掌握度。",
      goal_en: isDebate
        ? "Lock an initial stance with explicit assumptions before seeing counter-evidence."
        : "Verify foundational understanding through 3 diagnostic multiple-choice checks.",
      duration_minutes: unit,
    },
    {
      act_no: 4,
      scene_type: "sandbox_experiment",
      title_zh: isLab ? "动手实验沙盘与参数对照" : "交互式微实验验证",
      title_en: isLab ? "Hands-On Lab Sandbox & Parameter Sweep" : "Interactive Micro-Experiment",
      goal_zh: "运行至少 3 组对照实验，记录真实输出变化并核查边界条件。",
      goal_en: "Run at least 3 controlled trials, log observed outputs, and verify edge cases.",
      duration_minutes: Math.max(unit, Math.round(total * 0.25)),
    },
    {
      act_no: 5,
      scene_type: "interactive_arena",
      title_zh: "钢人化复述与压力追问",
      title_en: "Steelman Flip & Stress Test",
      goal_zh: "复述反方最强论点并检查论证链是否存在逻辑漏洞或未验证假设。",
      goal_en: "Restate the strongest opposing argument and audit assumptions for fallacies.",
      duration_minutes: unit,
    },
    {
      act_no: 6,
      scene_type: "synthesis_board",
      title_zh: "四栏复盘白板与可核验交付",
      title_en: "Four-Column Synthesis & Verification Artifact",
      goal_zh: "汇总问题诊断、备选方案、量化证据与致命风险，输出可复核成果。",
      goal_en: "Summarize diagnosis, options, quantitative evidence, and fatal risks into a verifiable artifact.",
      duration_minutes: Math.max(3, total - unit * 5),
    },
  ];
}

function buildSuggestedQuiz(titleZh: string, titleEn: string, dept: DepartmentMeta): TransformQuizQuestion[] {
  return [
    {
      id: "q1",
      prompt_zh: `在「${titleZh}」实践中，验证方案有效性的第一步应当是什么？`,
      prompt_en: `In "${titleEn}", what should be the first step to verify a proposed approach?`,
      options: [
        { id: "a", text_zh: "直接依赖主观印象下结论", text_en: "Rely on intuition without baselines" },
        { id: "b", text_zh: "建立基线并设计可复现的对照测试", text_en: "Establish a baseline and a reproducible control test" },
        { id: "c", text_zh: "同时改动全部参数以加速探索", text_en: "Change every parameter at once without logging" },
        { id: "d", text_zh: "跳过边界条件测试直接上线", text_en: "Skip edge-case validation and deploy immediately" },
      ],
      correct_option_id: "b",
      explanation_zh: "任何工程与商业判断都需要基线对照与可复现记录，才能区分真实因果与偶然波动。",
      explanation_en: "Controlled baselines and reproducible logs separate causal impact from noise.",
    },
    {
      id: "q2",
      prompt_zh: `针对 ${dept.name_zh} 场景，哪种开源素材引用符合 ArkheCamp 双绿版权门禁？`,
      prompt_en: `For ${dept.name_en}, which source usage complies with the ArkheCamp Dual-Green license gate?`,
      options: [
        { id: "a", text_zh: "直接复制 CC BY-NC 教材正文并标为原创", text_en: "Copy CC BY-NC text directly and label it original" },
        { id: "b", text_zh: "原创文字按 CC-BY-4.0 发布，代码按 MIT 发布，非商用资料仅放 https 外链", text_en: "Publish original text under CC-BY-4.0, code under MIT, and keep non-commercial sources as https external links only" },
        { id: "c", text_zh: "将 GPL 代码改编进闭源模板且省略来源", text_en: "Adapt GPL code without attribution" },
        { id: "d", text_zh: "不声明任何许可证直接上传", text_en: "Upload materials with no license declaration" },
      ],
      correct_option_id: "b",
      explanation_zh: "ArkheCamp 仅允许原创或 MIT/Apache-2.0/BSD/CC-BY 等宽松许可素材改编，受限协议一律只放外链。",
      explanation_en: "Only original or permissive SPDX sources may be adapted; restricted sources stay external-link-only.",
    },
    {
      id: "q3",
      prompt_zh: `完成「${titleZh}」动手任务后，最可靠的通关验收证据是哪一项？`,
      prompt_en: `After completing the hands-on task for "${titleEn}", what counts as the strongest verification evidence?`,
      options: [
        { id: "a", text_zh: "仅写一句我觉得学懂了", text_en: "A single line saying I feel confident" },
        { id: "b", text_zh: "保留 AI 生成的未经核查长段文字", text_en: "Unchecked generated prose with no measurements" },
        { id: "c", text_zh: "提交可复现的参数/代码/数据对比记录与因果结论", text_en: "Reproducible run logs, parameter comparisons, and causal notes" },
        { id: "d", text_zh: "只截一张空目录截图", text_en: "A screenshot of an empty folder" },
      ],
      correct_option_id: "c",
      explanation_zh: "核验标准必须可被第三方独立复查，包含具体输入、输出差异与结论依据。",
      explanation_en: "Verification checks require third-party reproducible inputs, observed outputs, and reasoned takeaways.",
    },
  ];
}

export function evaluateTransformGuide(input: TransformGuideInput): TransformGuideResult {
  const missing: TransformMissingItem[] = [];
  let score = 0;

  const titleZh = String(input.title_zh || "").trim();
  const titleEn = String(input.title_en || "").trim() || (titleZh ? `ArkheCamp Course: ${titleZh}` : "Untitled ArkheCamp Course");
  const rawOutline = String(input.raw_outline || "").trim();
  const rawLicense = String(input.license || "").trim();
  const dcoSigned = input.dco_signed === true;
  const videoUrl = String(input.video_url || "").trim();
  const handsOnZh = String(input.hands_on_task_zh || "").trim();
  const checkZh = String(input.verification_check_zh || "").trim();

  const pillarValid = typeof input.pillar_type === "string" && VALID_PILLAR_IDS.has(input.pillar_type);
  const pillar: PillarType = pillarValid ? (input.pillar_type as PillarType) : "elective";

  const deptValid = typeof input.department_id === "string" && VALID_DEPARTMENT_IDS.has(input.department_id);
  const departmentId: DepartmentId = deptValid ? (input.department_id as DepartmentId) : "DEPT-01";
  const deptMeta = DEPARTMENTS.find((d) => d.id === departmentId) ?? DEPARTMENTS[0];

  const rawTracks = Array.isArray(input.age_tracks)
    ? input.age_tracks.filter((t): t is AudienceMode => typeof t === "string" && VALID_AGE_TRACKS.has(t))
    : [];
  const ageTracks: AudienceMode[] = rawTracks.length > 0 ? Array.from(new Set(rawTracks)) : ["track_c", "adult"];

  // 1. Copyright & DCO Gate (25 pts)
  const licenseIsGreen =
    ALLOWED_GREEN_LICENSES.has(rawLicense) && !RESTRICTED_LICENSE_PATTERN.test(rawLicense);
  const outlineHasRestrictedClaim = RESTRICTED_LICENSE_PATTERN.test(rawOutline);
  const licenseVerdict: "GREEN" | "RED" = licenseIsGreen && !outlineHasRestrictedClaim ? "GREEN" : "RED";

  if (licenseVerdict === "GREEN") {
    score += 15;
  } else {
    missing.push({
      code: "LICENSE_NOT_GREEN",
      severity: "blocker",
      label_zh: "开源许可证不符合双绿白名单或大纲包含受限协议",
      label_en: "License is outside the Green SPDX allowlist or outline cites restricted copy",
      fix_tip_zh: "请选择 Original / MIT / Apache-2.0 / CC-BY-4.0，并将 CC BY-NC / GPL 资料改为外链参考。",
      fix_tip_en: "Choose Original, MIT, Apache-2.0, or CC-BY-4.0, and keep CC BY-NC/GPL sources as external links only.",
    });
  }

  if (dcoSigned) {
    score += 10;
  } else {
    missing.push({
      code: "DCO_UNSIGNED",
      severity: "blocker",
      label_zh: "未签署 DCO 原创与合法授权声明",
      label_en: "Missing DCO (Developer Certificate of Origin) sign-off",
      fix_tip_zh: "勾选确认本课件由你原创或已获宽松开源许可授权发布。",
      fix_tip_en: "Sign the DCO confirming original authorship or permissive redistribution rights.",
    });
  }

  // 2. Academic Taxonomy & Title (15 pts)
  let taxonomyOk = true;
  if (titleZh.length < 4) {
    taxonomyOk = false;
    missing.push({
      code: "TITLE_TOO_SHORT",
      severity: "blocker",
      label_zh: "课程中文标题过短（至少 4 个字符）",
      label_en: "Chinese course title is too short (minimum 4 characters)",
      fix_tip_zh: "用明确动词与主题命名，例如「手写缩放点积注意力与 KV 显存测算」。",
      fix_tip_en: "Use a specific concept and action, such as 'Scaled Dot-Product Attention & KV Memory Lab'.",
    });
  }
  if (!pillarValid || !deptValid || rawTracks.length === 0) {
    taxonomyOk = false;
    missing.push({
      code: "TAXONOMY_INCOMPLETE",
      severity: "blocker",
      label_zh: "学术归属不完整（需选定 7 大课型、12 院系与适用学段）",
      label_en: "Incomplete academic taxonomy (pillar, department, and age tracks required)",
      fix_tip_zh: "补齐 pillar_type、department_id (DEPT-01 至 DEPT-12) 与 age_tracks。",
      fix_tip_en: "Specify a valid pillar_type, department_id (DEPT-01 to DEPT-12), and age_tracks.",
    });
  }
  if (taxonomyOk) {
    score += 15;
  }

  // 3. Structured Outline & Clean Style (15 pts)
  if (rawOutline.length >= 40) {
    score += 12;
  } else {
    missing.push({
      code: "OUTLINE_TOO_BRIEF",
      severity: "blocker",
      label_zh: "课程大纲内容过少（至少 40 字）",
      label_en: "Course outline is too brief (minimum 40 characters)",
      fix_tip_zh: "补充核心概念、教学步骤、案例或实验参数，至少写出 3 个清晰学习环节。",
      fix_tip_en: "Provide at least 3 concrete teaching steps, concepts, or experiment parameters.",
    });
  }

  const combinedText = `${titleZh} ${titleEn} ${rawOutline} ${handsOnZh} ${checkZh}`;
  if (/\b(?:tts_text|try_it)\b/i.test(combinedText)) {
    missing.push({
      code: "FORBIDDEN_FIELD_MENTION",
      severity: "blocker",
      label_zh: "内容包含已废弃的 tts_text 或 try_it 字段",
      label_en: "Content contains forbidden legacy fields (tts_text or try_it)",
      fix_tip_zh: "移除 tts_text / try_it，改用标准动手任务与核验步骤。",
      fix_tip_en: "Remove tts_text / try_it and use hands_on_task + verification_check instead.",
    });
  } else if (AI_CLICHE_PATTERN.test(combinedText)) {
    missing.push({
      code: "STYLE_CLICHE_WARNING",
      severity: "recommended",
      label_zh: "文案中检测到模板化套话或破折号",
      label_en: "Detected templated phrasing or em-dash punctuation",
      fix_tip_zh: "删除破折号与空泛营销词，改用具体数字、机制名称和可核验动作。",
      fix_tip_en: "Replace em-dashes and vague buzzwords with concrete metrics and verifiable steps.",
    });
  } else {
    score += 3;
  }

  // 4. Hands-on Task (15 pts)
  if (handsOnZh.length >= 12) {
    score += 15;
  } else {
    missing.push({
      code: "MISSING_HANDS_ON_TASK",
      severity: "blocker",
      label_zh: "缺少可执行的动手实操任务（hands_on_task_zh）",
      label_en: "Missing concrete hands-on task",
      fix_tip_zh: "给出学习者可独立运行或制作的步骤，例如对照 3 组输入参数并记录结果。",
      fix_tip_en: "Add an actionable task learners execute themselves, such as comparing 3 test inputs.",
    });
  }

  // 5. Verification Check (15 pts)
  if (checkZh.length >= 10) {
    score += 15;
  } else {
    missing.push({
      code: "MISSING_VERIFICATION_CHECK",
      severity: "blocker",
      label_zh: "缺少第三方可复核的验收标准（verification_check_zh）",
      label_en: "Missing verifiable acceptance check",
      fix_tip_zh: "写明提交产物与判定信号（如单元测试通过、误差对比表或实测截图）。",
      fix_tip_en: "State the concrete artifact and pass signal (unit test, delta table, or verified run log).",
    });
  }

  // 6. Quiz Questions (10 pts, recommended)
  const validQuizCount = Array.isArray(input.quiz_questions)
    ? input.quiz_questions.filter(
        (q) =>
          q &&
          typeof q === "object" &&
          typeof (q as Record<string, unknown>).prompt_zh === "string" &&
          String((q as Record<string, unknown>).prompt_zh).trim().length >= 4,
      ).length
    : 0;
  if (validQuizCount >= 3) {
    score += 10;
  } else {
    score += Math.min(6, validQuizCount * 3);
    missing.push({
      code: "QUIZ_BELOW_THREE",
      severity: "recommended",
      label_zh: `随堂自测题不足 3 题（当前 ${validQuizCount} 题）`,
      label_en: `Fewer than 3 diagnostic quiz questions (currently ${validQuizCount})`,
      fix_tip_zh: "可直接采纳下方改造蓝图自动生成的 3 道双语测验题并微调。",
      fix_tip_en: "Adopt and customize the 3 bilingual quiz questions generated in the blueprint below.",
    });
  }

  // 7. Video & Bilingual Title Companion (5 pts, recommended)
  if (videoUrl) {
    score += 3;
  } else {
    missing.push({
      code: "MISSING_VIDEO_COMPANION",
      severity: "recommended",
      label_zh: "尚未配套讲解视频或图文演示链接",
      label_en: "No companion lecture video attached yet",
      fix_tip_zh: "可通过 /api/tutor/studio/upload-video 上传 MP4/WebM 微课视频（上限 120MB）。",
      fix_tip_en: "Upload a short MP4 or WebM lecture clip (up to 120 MB) via the video uploader.",
    });
  }
  if (typeof input.title_en === "string" && input.title_en.trim().length >= 4) {
    score += 2;
  } else {
    missing.push({
      code: "MISSING_EN_TITLE",
      severity: "recommended",
      label_zh: "建议补充英文标题（title_en）以支持双语检索",
      label_en: "Add an English title (title_en) for bilingual catalog search",
      fix_tip_zh: "补充简洁地道的英文课程名。",
      fix_tip_en: "Provide a concise, idiomatic English course title.",
    });
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const hasBlockers = missing.some((m) => m.severity === "blocker");
  const passedGate = licenseVerdict === "GREEN" && !hasBlockers && clampedScore >= 70;

  const suggestedCode = buildSuggestedCode(pillar, departmentId, titleZh || titleEn);
  const durationMinutes =
    typeof input.duration_minutes === "number" && input.duration_minutes >= 5 && input.duration_minutes <= 360
      ? Math.round(input.duration_minutes)
      : 45;
  const structuredActs = buildOpenMaicActs(
    titleZh || "未命名课程",
    titleEn,
    pillar,
    deptMeta,
    durationMinutes,
  );
  const suggestedHandsOnZh =
    handsOnZh ||
    `围绕「${titleZh || deptMeta.name_zh}」构造至少 3 组输入样例或实验参数，独立运行并记录定量结果与异常现象。`;
  const suggestedHandsOnEn =
    String(input.hands_on_task_en || "").trim() ||
    `Run at least 3 controlled test cases for "${titleEn}" and record quantitative outputs alongside edge-case observations.`;
  const suggestedCheckZh =
    checkZh ||
    "提交 3 组对照实验记录表、核心复现步骤与 2 句因果分析结论，确保同伴按步骤可复现同一结果。";
  const suggestedCheckEn =
    String(input.verification_check_en || "").trim() ||
    "Submit the 3-trial comparison table, reproducible steps, and 2 causal takeaways verifiable by peers.";
  const suggestedQuiz = buildSuggestedQuiz(titleZh || deptMeta.name_zh, titleEn, deptMeta);

  const classroomSourceType =
    pillar === "structured_debate"
      ? "debate"
      : pillar === "case_seminar"
        ? "case"
        : pillar === "lab_practicum"
          ? "simulation"
          : "lesson";

  const transformedBlueprint: TransformBlueprint = {
    suggested_code: suggestedCode,
    structured_acts: structuredActs,
    suggested_hands_on_zh: suggestedHandsOnZh,
    suggested_hands_on_en: suggestedHandsOnEn,
    suggested_check_zh: suggestedCheckZh,
    suggested_check_en: suggestedCheckEn,
    suggested_quiz: suggestedQuiz,
    classroom_ready: true,
    openmaic_import_payload: {
      source_type: classroomSourceType,
      topic: titleZh ? `${titleZh} (${titleEn})` : titleEn,
      pillar_type: pillar,
      track_id: ageTracks[0] ?? "adult",
      locale: "zh-CN",
      ...(videoUrl ? { video_url: videoUrl } : {}),
      outline_summary: rawOutline.slice(0, 600) || `${titleZh} (${deptMeta.name_zh})`,
      structured_acts: structuredActs,
    },
  };

  return {
    readiness_score: clampedScore,
    passed_gate: passedGate,
    missing_items: missing,
    license_verdict: licenseVerdict,
    transformed_blueprint: transformedBlueprint,
  };
}

// ==================== Catalog & Studio Service ====================

interface IndexedCourse {
  course: CatalogCourse;
  haystack: string;
  idLower: string;
  titleZhLower: string;
  titleEnLower: string;
}

export class CatalogStudioService {
  private readonly catalogDir: string;
  private readonly storageDir: string;
  private readonly uploadDir: string;
  private readonly pb: PocketBaseClient | null;
  private readonly coursesFilePath: string;

  private officialCourses: CatalogCourse[] = [];
  private catalogSignature = "";
  private uploadedCourses: UploadedCourseRecord[] = [];
  private index: IndexedCourse[] = [];
  private byId = new Map<string, CatalogCourse>();

  constructor(cfg: CatalogStudioConfig) {
    this.catalogDir = cfg.catalogDir;
    this.storageDir = cfg.storageDir;
    this.uploadDir = cfg.uploadDir;
    this.pb = cfg.pb ?? null;
    this.coursesFilePath = path.join(this.storageDir, "uploaded-courses.json");
    this.uploadedCourses = safeReadJson<UploadedCourseRecord[]>(this.coursesFilePath, []);
    this.reloadOfficialIfChanged(true);
  }

  private collectCatalogJsonFiles(): string[] {
    if (!fs.existsSync(this.catalogDir)) return [];
    const found: string[] = [];
    const scanDir = (dir: string, depth: number): void => {
      if (depth > 3) return;
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (ent.name.startsWith(".")) continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          scanDir(full, depth + 1);
        } else if (ent.isFile() && ent.name.endsWith(".json")) {
          found.push(full);
        }
      }
    };
    scanDir(this.catalogDir, 0);
    return found.sort();
  }

  private reloadOfficialIfChanged(force = false): void {
    const files = this.collectCatalogJsonFiles();
    const sigParts: string[] = [];
    for (const fp of files) {
      try {
        const st = fs.statSync(fp);
        sigParts.push(`${fp}:${st.size}:${Math.trunc(st.mtimeMs)}`);
      } catch {
        // ignore transient file
      }
    }
    const sig = sigParts.join("|");
    if (!force && sig === this.catalogSignature) {
      return;
    }

    const dedup = new Map<string, CatalogCourse>();
    for (const fp of files) {
      try {
        const parsed = JSON.parse(fs.readFileSync(fp, "utf-8")) as { courses?: unknown };
        if (!Array.isArray(parsed?.courses)) continue;
        for (const raw of parsed.courses) {
          if (!raw || typeof raw !== "object") continue;
          const c = raw as Partial<CatalogCourse>;
          if (typeof c.id !== "string" || !c.id.trim()) continue;
          const normalized: CatalogCourse = {
            id: c.id.trim(),
            code: typeof c.code === "string" && c.code.trim() ? c.code.trim() : c.id.trim(),
            pillar_type: VALID_PILLAR_IDS.has(String(c.pillar_type))
              ? (c.pillar_type as PillarType)
              : "elective",
            department_id: VALID_DEPARTMENT_IDS.has(String(c.department_id))
              ? (c.department_id as DepartmentId)
              : "DEPT-01",
            subtopic_zh: String(c.subtopic_zh || ""),
            subtopic_en: String(c.subtopic_en || ""),
            title_zh: String(c.title_zh || c.id),
            title_en: String(c.title_en || c.id),
            summary_zh: String(c.summary_zh || ""),
            summary_en: String(c.summary_en || ""),
            age_tracks: Array.isArray(c.age_tracks) && c.age_tracks.length
              ? c.age_tracks.filter((t): t is AudienceMode => VALID_AGE_TRACKS.has(String(t)))
              : ["adult"],
            difficulty: typeof c.difficulty === "number" ? Math.max(1, Math.min(5, Math.round(c.difficulty))) : 3,
            duration_minutes: typeof c.duration_minutes === "number" ? c.duration_minutes : 45,
            prerequisites: Array.isArray(c.prerequisites) ? c.prerequisites.map(String) : [],
            learning_outcomes_zh: Array.isArray(c.learning_outcomes_zh) ? c.learning_outcomes_zh.map(String) : [],
            learning_outcomes_en: Array.isArray(c.learning_outcomes_en) ? c.learning_outcomes_en.map(String) : [],
            hands_on_task_zh: String(c.hands_on_task_zh || ""),
            hands_on_task_en: String(c.hands_on_task_en || ""),
            verification_check_zh: String(c.verification_check_zh || ""),
            verification_check_en: String(c.verification_check_en || ""),
            linked_lab_id: typeof c.linked_lab_id === "string" ? c.linked_lab_id : null,
            linked_classroom_mode:
              typeof c.linked_classroom_mode === "string" && VALID_CLASSROOM_MODES.has(c.linked_classroom_mode)
                ? c.linked_classroom_mode
                : "lesson",
            tags: Array.isArray(c.tags) ? c.tags.map(String) : [],
            open_source_ref: c.open_source_ref ?? {
              source: "ArkheCamp Original",
              license: "CC-BY-4.0",
              usage_scope: "original",
            },
            ...(Array.isArray(c.external_further_reading)
              ? { external_further_reading: c.external_further_reading }
              : {}),
            assignable_by_mentor: c.assignable_by_mentor !== false,
            selectable_by_student: c.selectable_by_student !== false,
            source_type: "official",
          };
          dedup.set(normalized.id, normalized);
        }
      } catch {
        // skip malformed or partially written file while sibling worker is writing
      }
    }

    this.officialCourses = Array.from(dedup.values());
    this.catalogSignature = sig;
    this.rebuildIndex();
  }

  private uploadedRecordToCatalogCourse(rec: UploadedCourseRecord): CatalogCourse {
    const dept = DEPARTMENTS.find((d) => d.id === rec.department_id) ?? DEPARTMENTS[0];
    return {
      id: rec.course_code,
      code: rec.course_code,
      pillar_type: rec.pillar_type,
      department_id: rec.department_id,
      subtopic_zh: dept.short_zh,
      subtopic_en: dept.short_en,
      title_zh: rec.title_zh,
      title_en: rec.title_en,
      summary_zh: rec.summary_zh,
      summary_en: rec.summary_en,
      age_tracks: rec.age_tracks,
      difficulty: rec.difficulty,
      duration_minutes: rec.duration_minutes,
      prerequisites: [],
      learning_outcomes_zh: [
        `理解并实践「${rec.title_zh}」的核心方法与原理`,
        "完成配套动手实操任务并通过可复核验收标准",
      ],
      learning_outcomes_en: [
        `Apply core principles from "${rec.title_en}"`,
        "Complete the hands-on task and pass the verification check",
      ],
      hands_on_task_zh: rec.hands_on_task_zh,
      hands_on_task_en: rec.hands_on_task_en,
      verification_check_zh: rec.verification_check_zh,
      verification_check_en: rec.verification_check_en,
      linked_lab_id: null,
      linked_classroom_mode: rec.blueprint.openmaic_import_payload.source_type || "lesson",
      tags: rec.tags.length > 0 ? rec.tags : [rec.pillar_type, rec.department_id.toLowerCase(), "community"],
      open_source_ref: {
        source: `ArkheCamp Community (${rec.author_name || rec.author_id})`,
        license: rec.license,
        usage_scope: rec.license === "Original" ? "original" : "adapted_permissive",
        verified_at: (rec.published_at || rec.updated_at).slice(0, 10),
      },
      assignable_by_mentor: true,
      selectable_by_student: true,
      source_type: "community",
      ...(rec.video_url ? { video_url: rec.video_url } : {}),
      author_id: rec.author_id,
      author_name: rec.author_name,
    };
  }

  private rebuildIndex(): void {
    const merged: CatalogCourse[] = [...this.officialCourses];
    const byId = new Map<string, CatalogCourse>();
    for (const c of this.officialCourses) {
      byId.set(c.id, c);
    }
    for (const u of this.uploadedCourses) {
      if (u.status !== "published") continue;
      const cc = this.uploadedRecordToCatalogCourse(u);
      merged.push(cc);
      byId.set(cc.id, cc);
      byId.set(u.id, cc);
    }

    this.byId = byId;
    this.index = merged.map((course) => {
      const haystack = [
        course.id,
        course.code,
        course.title_zh,
        course.title_en,
        course.summary_zh,
        course.summary_en,
        course.subtopic_zh,
        course.subtopic_en,
        course.department_id,
        course.pillar_type,
        course.tags.join(" "),
        course.author_name || "",
      ]
        .join(" ")
        .toLowerCase();
      return {
        course,
        haystack,
        idLower: course.id.toLowerCase(),
        titleZhLower: course.title_zh.toLowerCase(),
        titleEnLower: course.title_en.toLowerCase(),
      };
    });
  }

  private saveUploadedCoursesToDisk(): void {
    atomicWriteJson(this.coursesFilePath, this.uploadedCourses);
  }

  private async syncUploadedCourseToPb(rec: UploadedCourseRecord): Promise<void> {
    if (!this.pb) return;
    try {
      const payload = {
        course_code: rec.course_code,
        author_id: rec.author_id,
        author_name: rec.author_name,
        author_role: rec.author_role,
        title_zh: rec.title_zh,
        title_en: rec.title_en,
        summary_zh: rec.summary_zh,
        summary_en: rec.summary_en,
        pillar_type: rec.pillar_type,
        department_id: rec.department_id,
        age_tracks_json: rec.age_tracks,
        difficulty: rec.difficulty,
        duration_minutes: rec.duration_minutes,
        video_url: rec.video_url || "",
        video_filename: rec.video_filename || "",
        license: rec.license,
        dco_signed: rec.dco_signed,
        raw_outline: rec.raw_outline,
        blueprint_json: rec.blueprint,
        course_payload_json: this.uploadedRecordToCatalogCourse(rec),
        readiness_score: rec.readiness_score,
        status: rec.status,
        reviewer_id: rec.reviewer_id || "",
        review_note: rec.review_note || "",
        reviewed_at: rec.reviewed_at || "",
        published_at: rec.published_at || "",
      };
      const existing = await this.pb.listRecords<{ id: string }>("uploaded_courses", {
        filter: `course_code = "${escapePbFilter(rec.course_code)}"`,
        perPage: 1,
      });
      if (existing[0]) {
        await this.pb.updateRecord("uploaded_courses", existing[0].id, payload);
      } else {
        await this.pb.createRecord("uploaded_courses", payload);
      }
    } catch {
      // Graceful fallback: local atomic JSON already persisted
    }
  }

  public getStats(): CatalogStatsResponse {
    this.reloadOfficialIfChanged();
    const byPillar: Record<PillarType, number> = {
      core_required: 0,
      elective: 0,
      knowledge_frontier: 0,
      cross_disciplinary: 0,
      case_seminar: 0,
      structured_debate: 0,
      lab_practicum: 0,
    };
    const byDepartment = Object.fromEntries(
      DEPARTMENTS.map((d) => [d.id, 0]),
    ) as Record<DepartmentId, number>;
    const byTrack: Record<AudienceMode, number> = {
      track_a: 0,
      track_b: 0,
      track_c: 0,
      adult: 0,
    };

    let officialCount = 0;
    let communityPublishedCount = 0;
    for (const entry of this.index) {
      const c = entry.course;
      if (c.source_type === "community") {
        communityPublishedCount += 1;
      } else {
        officialCount += 1;
      }
      if (c.pillar_type in byPillar) {
        byPillar[c.pillar_type] += 1;
      }
      if (c.department_id in byDepartment) {
        byDepartment[c.department_id] += 1;
      }
      for (const tr of c.age_tracks) {
        if (tr in byTrack) {
          byTrack[tr] += 1;
        }
      }
    }

    return {
      total_courses: this.index.length,
      official_count: officialCount,
      community_published_count: communityPublishedCount,
      by_pillar: byPillar,
      by_department: byDepartment,
      by_track: byTrack,
      departments: DEPARTMENTS,
      pillars: PILLARS,
    };
  }

  public search(params: CatalogSearchParams): CatalogSearchResponse {
    this.reloadOfficialIfChanged();
    const q = String(params.q || "").trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const pillar = params.pillar && params.pillar !== "all" ? params.pillar.trim() : "";
    const department = params.department && params.department !== "all" ? params.department.trim() : "";
    const track = params.track && params.track !== "all" ? params.track.trim() : "";
    const difficulty =
      typeof params.difficulty === "number" && Number.isFinite(params.difficulty) && params.difficulty >= 1 && params.difficulty <= 5
        ? Math.round(params.difficulty)
        : 0;
    const source = params.source || "all";

    const scored: Array<{ score: number; course: CatalogCourse }> = [];

    for (const entry of this.index) {
      const c = entry.course;
      if (pillar && c.pillar_type !== pillar) continue;
      if (department && c.department_id !== department) continue;
      if (track && !c.age_tracks.includes(track as AudienceMode)) continue;
      if (difficulty && c.difficulty !== difficulty) continue;
      if (source === "official" && c.source_type === "community") continue;
      if (source === "community" && c.source_type !== "community") continue;

      let score = 1;
      if (tokens.length > 0) {
        let allMatch = true;
        for (const tok of tokens) {
          if (!entry.haystack.includes(tok)) {
            allMatch = false;
            break;
          }
        }
        if (!allMatch) continue;
        score = 10;
        if (entry.idLower === q) score += 100;
        else if (entry.idLower.startsWith(q)) score += 60;
        if (entry.titleZhLower.includes(q) || entry.titleEnLower.includes(q)) score += 40;
        if (c.tags.some((t) => t.toLowerCase() === q)) score += 30;
      }
      scored.push({ score, course: c });
    }

    if (tokens.length > 0) {
      scored.sort((a, b) => b.score - a.score || a.course.id.localeCompare(b.course.id));
    } else {
      scored.sort((a, b) => a.course.id.localeCompare(b.course.id));
    }

    const page = Math.max(1, Math.floor(params.page || 1));
    const limit = Math.max(1, Math.min(100, Math.floor(params.limit || 24)));
    const total = scored.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    const items = scored.slice(start, start + limit).map((s) => s.course);

    return {
      total,
      page,
      limit,
      total_pages: totalPages,
      items,
    };
  }

  public getCourseById(id: string): CatalogCourse | null {
    this.reloadOfficialIfChanged();
    const cleaned = id.trim();
    if (!cleaned) return null;
    return this.byId.get(cleaned) ?? null;
  }

  public saveUploadedVideo(
    raw: Buffer,
    contentType: string,
    headerFilename?: string,
  ): UploadedVideoResult {
    let fileBuffer = raw;
    if (/^multipart\/form-data/i.test(contentType)) {
      const parsed = parseMultipartSingleFile(raw, contentType);
      if (!parsed) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "未能从 multipart/form-data 中解析出有效的视频文件字段");
      }
      fileBuffer = parsed.buffer;
    }

    if (fileBuffer.length > MAX_VIDEO_UPLOAD_BYTES) {
      throw new TutorHttpError(413, "VALIDATION_ERROR", "视频大小超过 120 MB 上限");
    }

    const check = validateVideoMagicBytes(fileBuffer);
    if (!check.ok) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", check.reason);
    }

    fs.mkdirSync(this.uploadDir, { recursive: true });
    const baseHint = String(headerFilename || "clip")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 24) || "clip";
    const videoId = `vid_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const filename = `${videoId}_${baseHint}.${check.ext}`;
    const targetPath = path.resolve(this.uploadDir, filename);
    const resolvedUploadRoot = path.resolve(this.uploadDir);
    if (!targetPath.startsWith(resolvedUploadRoot + path.sep)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "非法上传文件名");
    }

    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, fileBuffer);
    fs.renameSync(tmpPath, targetPath);

    return {
      video_id: videoId,
      filename,
      video_url: `/api/tutor/studio/videos/${filename}`,
      size_bytes: fileBuffer.length,
      mime_type: check.mimeType,
    };
  }

  public resolveVideoFilePath(
    filename: string,
  ): { filePath: string; mimeType: "video/mp4" | "video/webm"; size: number } | null {
    if (!SAFE_VIDEO_FILENAME_RE.test(filename)) {
      return null;
    }
    const resolvedRoot = path.resolve(this.uploadDir);
    const target = path.resolve(this.uploadDir, filename);
    if (!target.startsWith(resolvedRoot + path.sep)) {
      return null;
    }
    if (!fs.existsSync(target)) {
      return null;
    }
    const stat = fs.statSync(target);
    if (!stat.isFile()) return null;
    const mimeType = filename.endsWith(".webm") ? "video/webm" : "video/mp4";
    return { filePath: target, mimeType, size: stat.size };
  }

  public streamVideo(req: IncomingMessage, res: ServerResponse, rawFilename: string): void {
    const filename = rawFilename.trim();
    if (!SAFE_VIDEO_FILENAME_RE.test(filename) || filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "非法视频文件名（禁止路径穿越）");
    }
    const resolved = this.resolveVideoFilePath(filename);
    if (!resolved) {
      throw new TutorHttpError(404, "NOT_FOUND", `视频文件不存在: ${filename}`);
    }

    const { filePath, mimeType, size } = resolved;
    const rangeHeader = req.headers.range;
    const baseHeaders: Record<string, string | number> = {
      "Content-Type": mimeType,
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    };

    if (rangeHeader) {
      const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!m) {
        res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${size}` });
        res.end();
        return;
      }
      let start = m[1] ? Number.parseInt(m[1], 10) : 0;
      let end = m[2] ? Number.parseInt(m[2], 10) : size - 1;
      if (!m[1] && m[2]) {
        const suffixLen = Number.parseInt(m[2], 10);
        start = Math.max(0, size - suffixLen);
        end = size - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= size || end < start) {
        res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${size}` });
        res.end();
        return;
      }
      end = Math.min(end, size - 1);
      const chunkLength = end - start + 1;
      res.writeHead(206, {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": chunkLength,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      ...baseHeaders,
      "Content-Length": size,
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }

  public async createOrSaveUploadedCourse(
    user: PbUser,
    body: Record<string, unknown>,
  ): Promise<UploadedCourseRecord> {
    const titleZh = String(body.title_zh || "").trim();
    if (titleZh.length < 2) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "课程中文标题（title_zh）必填且至少 2 个字符");
    }

    const pillarRaw = String(body.pillar_type || "").trim();
    if (!VALID_PILLAR_IDS.has(pillarRaw)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", `非法课型 pillar_type: ${pillarRaw}`);
    }
    const pillarType = pillarRaw as PillarType;

    const deptRaw = String(body.department_id || "").trim();
    if (!VALID_DEPARTMENT_IDS.has(deptRaw)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", `非法院系 department_id: ${deptRaw}`);
    }
    const departmentId = deptRaw as DepartmentId;

    const license = String(body.license || "").trim();
    if (!ALLOWED_GREEN_LICENSES.has(license) || RESTRICTED_LICENSE_PATTERN.test(license)) {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        `许可协议 ${license || "(空)"} 不在双绿 SPDX 白名单内（仅支持 Original / MIT / Apache-2.0 / BSD-3-Clause / ISC / CC0-1.0 / CC-BY-3.0 / CC-BY-4.0）`,
      );
    }

    const dcoSigned = body.dco_signed === true;
    if (!dcoSigned) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "必须签署 DCO 原创与合法授权声明（dco_signed: true）");
    }

    const rawOutline = String(body.raw_outline || "").trim();
    if (RESTRICTED_LICENSE_PATTERN.test(rawOutline)) {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        "课程大纲命中受限协议（CC BY-NC / GPL / AGPL / CC BY-ND），请先移除受限正文或改为外链",
      );
    }

    const requestedStatus = String(body.status || "submitted").trim();
    const status: "draft" | "submitted" = requestedStatus === "draft" ? "draft" : "submitted";

    const guide = evaluateTransformGuide({
      title_zh: titleZh,
      title_en: typeof body.title_en === "string" ? body.title_en : undefined,
      pillar_type: pillarType,
      department_id: departmentId,
      age_tracks: body.age_tracks,
      raw_outline: rawOutline,
      video_url: typeof body.video_url === "string" ? body.video_url : undefined,
      license,
      dco_signed: dcoSigned,
      hands_on_task_zh: typeof body.hands_on_task_zh === "string" ? body.hands_on_task_zh : undefined,
      hands_on_task_en: typeof body.hands_on_task_en === "string" ? body.hands_on_task_en : undefined,
      verification_check_zh:
        typeof body.verification_check_zh === "string" ? body.verification_check_zh : undefined,
      verification_check_en:
        typeof body.verification_check_en === "string" ? body.verification_check_en : undefined,
      quiz_questions: body.quiz_questions,
      difficulty: typeof body.difficulty === "number" ? body.difficulty : undefined,
      duration_minutes: typeof body.duration_minutes === "number" ? body.duration_minutes : undefined,
    });

    const rawTracks = Array.isArray(body.age_tracks)
      ? body.age_tracks.filter((t): t is AudienceMode => typeof t === "string" && VALID_AGE_TRACKS.has(t))
      : [];
    const ageTracks: AudienceMode[] = rawTracks.length > 0 ? Array.from(new Set(rawTracks)) : ["track_c", "adult"];

    const now = new Date().toISOString();
    const existingId = typeof body.id === "string" ? body.id.trim() : "";
    const existingIdx = existingId ? this.uploadedCourses.findIndex((c) => c.id === existingId) : -1;

    let record: UploadedCourseRecord;
    if (existingIdx >= 0) {
      const prev = this.uploadedCourses[existingIdx];
      if (prev.author_id !== user.id && !isMentorOrAdmin(user)) {
        throw new TutorHttpError(403, "FORBIDDEN", "无权修改他人上传的课程草稿");
      }
      if (prev.status === "published" && !isMentorOrAdmin(user)) {
        throw new TutorHttpError(403, "FORBIDDEN", "已发布课程仅可由导师或管理员修订");
      }
      record = {
        ...prev,
        title_zh: titleZh,
        title_en:
          typeof body.title_en === "string" && body.title_en.trim()
            ? body.title_en.trim()
            : prev.title_en,
        summary_zh:
          typeof body.summary_zh === "string" && body.summary_zh.trim()
            ? body.summary_zh.trim()
            : rawOutline.slice(0, 260) || prev.summary_zh,
        summary_en:
          typeof body.summary_en === "string" && body.summary_en.trim()
            ? body.summary_en.trim()
            : prev.summary_en,
        pillar_type: pillarType,
        department_id: departmentId,
        age_tracks: ageTracks,
        difficulty:
          typeof body.difficulty === "number"
            ? Math.max(1, Math.min(5, Math.round(body.difficulty)))
            : prev.difficulty,
        duration_minutes:
          typeof body.duration_minutes === "number"
            ? Math.max(5, Math.min(360, Math.round(body.duration_minutes)))
            : prev.duration_minutes,
        video_url: typeof body.video_url === "string" ? body.video_url.trim() || undefined : prev.video_url,
        video_filename:
          typeof body.video_filename === "string" ? body.video_filename.trim() || undefined : prev.video_filename,
        license,
        dco_signed: dcoSigned,
        raw_outline: rawOutline || prev.raw_outline,
        hands_on_task_zh:
          typeof body.hands_on_task_zh === "string" && body.hands_on_task_zh.trim()
            ? body.hands_on_task_zh.trim()
            : guide.transformed_blueprint.suggested_hands_on_zh,
        hands_on_task_en:
          typeof body.hands_on_task_en === "string" && body.hands_on_task_en.trim()
            ? body.hands_on_task_en.trim()
            : guide.transformed_blueprint.suggested_hands_on_en,
        verification_check_zh:
          typeof body.verification_check_zh === "string" && body.verification_check_zh.trim()
            ? body.verification_check_zh.trim()
            : guide.transformed_blueprint.suggested_check_zh,
        verification_check_en:
          typeof body.verification_check_en === "string" && body.verification_check_en.trim()
            ? body.verification_check_en.trim()
            : guide.transformed_blueprint.suggested_check_en,
        quiz_questions:
          Array.isArray(body.quiz_questions) && body.quiz_questions.length > 0
            ? (body.quiz_questions as TransformQuizQuestion[])
            : guide.transformed_blueprint.suggested_quiz,
        tags: Array.isArray(body.tags) && body.tags.length > 0 ? body.tags.map(String) : prev.tags,
        readiness_score: guide.readiness_score,
        blueprint: guide.transformed_blueprint,
        status: prev.status === "published" ? "published" : status,
        updated_at: now,
      };
      this.uploadedCourses[existingIdx] = record;
    } else {
      const id = `uc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
      const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
      const baseCode = guide.transformed_blueprint.suggested_code;
      const courseCode = this.uploadedCourses.some((c) => c.course_code === baseCode)
        ? `${baseCode}-${suffix}`
        : baseCode;
      const titleEn =
        typeof body.title_en === "string" && body.title_en.trim()
          ? body.title_en.trim()
          : `Community Course: ${titleZh}`;
      const summaryZh =
        typeof body.summary_zh === "string" && body.summary_zh.trim()
          ? body.summary_zh.trim()
          : rawOutline.slice(0, 260) || `${titleZh}（社区共创课程）`;
      const summaryEn =
        typeof body.summary_en === "string" && body.summary_en.trim()
          ? body.summary_en.trim()
          : `Community-contributed ArkheCamp course on ${titleEn}.`;

      record = {
        id,
        course_code: courseCode,
        author_id: user.id,
        author_name: user.name || user.id,
        author_role: user.role,
        title_zh: titleZh,
        title_en: titleEn,
        summary_zh: summaryZh,
        summary_en: summaryEn,
        pillar_type: pillarType,
        department_id: departmentId,
        age_tracks: ageTracks,
        difficulty:
          typeof body.difficulty === "number"
            ? Math.max(1, Math.min(5, Math.round(body.difficulty)))
            : 3,
        duration_minutes:
          typeof body.duration_minutes === "number"
            ? Math.max(5, Math.min(360, Math.round(body.duration_minutes)))
            : 45,
        ...(typeof body.video_url === "string" && body.video_url.trim()
          ? { video_url: body.video_url.trim() }
          : {}),
        ...(typeof body.video_filename === "string" && body.video_filename.trim()
          ? { video_filename: body.video_filename.trim() }
          : {}),
        license,
        dco_signed: dcoSigned,
        raw_outline: rawOutline,
        hands_on_task_zh:
          typeof body.hands_on_task_zh === "string" && body.hands_on_task_zh.trim()
            ? body.hands_on_task_zh.trim()
            : guide.transformed_blueprint.suggested_hands_on_zh,
        hands_on_task_en:
          typeof body.hands_on_task_en === "string" && body.hands_on_task_en.trim()
            ? body.hands_on_task_en.trim()
            : guide.transformed_blueprint.suggested_hands_on_en,
        verification_check_zh:
          typeof body.verification_check_zh === "string" && body.verification_check_zh.trim()
            ? body.verification_check_zh.trim()
            : guide.transformed_blueprint.suggested_check_zh,
        verification_check_en:
          typeof body.verification_check_en === "string" && body.verification_check_en.trim()
            ? body.verification_check_en.trim()
            : guide.transformed_blueprint.suggested_check_en,
        quiz_questions:
          Array.isArray(body.quiz_questions) && body.quiz_questions.length > 0
            ? (body.quiz_questions as TransformQuizQuestion[])
            : guide.transformed_blueprint.suggested_quiz,
        tags:
          Array.isArray(body.tags) && body.tags.length > 0
            ? body.tags.map((t) => String(t).trim()).filter(Boolean)
            : [pillarType, departmentId.toLowerCase(), "community"],
        readiness_score: guide.readiness_score,
        blueprint: guide.transformed_blueprint,
        status,
        created_at: now,
        updated_at: now,
      };
      this.uploadedCourses.unshift(record);
    }

    this.saveUploadedCoursesToDisk();
    this.rebuildIndex();
    await this.syncUploadedCourseToPb(record);
    return record;
  }

  public listUploadedCourses(
    user: PbUser,
    opts: { mine?: boolean; status?: string },
  ): UploadedCourseRecord[] {
    const mentor = isMentorOrAdmin(user);
    return this.uploadedCourses.filter((rec) => {
      if (opts.mine && rec.author_id !== user.id) return false;
      if (!mentor && rec.author_id !== user.id && rec.status !== "published") return false;
      if (opts.status && opts.status !== "all" && rec.status !== opts.status) return false;
      return true;
    });
  }

  public async reviewUploadedCourse(
    user: PbUser,
    idOrCode: string,
    body: Record<string, unknown>,
  ): Promise<UploadedCourseRecord> {
    if (!isMentorOrAdmin(user)) {
      throw new TutorHttpError(403, "FORBIDDEN", "仅导师（mentor）或管理员可审核发布课程");
    }

    const idx = this.uploadedCourses.findIndex(
      (c) => c.id === idOrCode || c.course_code === idOrCode,
    );
    if (idx < 0) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到待审课程: ${idOrCode}`);
    }

    const decisionRaw = String(body.decision || body.status || "").trim().toLowerCase();
    const decision =
      decisionRaw === "published" || decisionRaw === "approve" || decisionRaw === "approved"
        ? "published"
        : decisionRaw === "rejected" || decisionRaw === "reject"
          ? "rejected"
          : "";
    if (!decision) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "审核决定必须为 published 或 rejected");
    }

    const prev = this.uploadedCourses[idx];
    if (decision === "published") {
      if (!prev.dco_signed || !ALLOWED_GREEN_LICENSES.has(prev.license)) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "该课程未通过 DCO 或双绿 SPDX 许可门禁，禁止发布");
      }
    }

    const now = new Date().toISOString();
    const updated: UploadedCourseRecord = {
      ...prev,
      status: decision,
      reviewer_id: user.id,
      review_note: typeof body.review_note === "string" ? body.review_note.trim() : prev.review_note,
      reviewed_at: now,
      ...(decision === "published" ? { published_at: now } : {}),
      updated_at: now,
    };

    this.uploadedCourses[idx] = updated;
    this.saveUploadedCoursesToDisk();
    this.rebuildIndex();
    await this.syncUploadedCourseToPb(updated);
    return updated;
  }

  public getPublishedCourseCountByAuthor(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const rec of this.uploadedCourses) {
      if (rec.status !== "published") continue;
      counts.set(rec.author_id, (counts.get(rec.author_id) ?? 0) + 1);
    }
    return counts;
  }
}

// ==================== HTTP Route Dispatcher ====================

async function readRawBodyBounded(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new TutorHttpError(413, "VALIDATION_ERROR", `上传内容超过上限 (${Math.round(maxBytes / (1024 * 1024))} MB)`);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function readJsonBodySafe(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readRawBodyBounded(req, 5 * 1024 * 1024);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString("utf-8")) as Record<string, unknown>;
  } catch {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体不是合法 JSON");
  }
}

export async function handleCatalogStudioRoute(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  url: URL,
  service: CatalogStudioService,
  resolveUser: (body: Record<string, unknown>) => Promise<PbUser>,
): Promise<boolean> {
  const stripped = pathname.replace(/^\/(?:api|v1)\/tutor/, "");

  // 1. GET /catalog/stats
  if (req.method === "GET" && stripped === "/catalog/stats") {
    sendJsonResponse(res, 200, service.getStats());
    return true;
  }

  // 2. GET /catalog/search
  if (req.method === "GET" && stripped === "/catalog/search") {
    const diffParam = url.searchParams.get("difficulty");
    const sourceRaw = url.searchParams.get("source") || "all";
    const source: "all" | "official" | "community" =
      sourceRaw === "official" || sourceRaw === "community" ? sourceRaw : "all";
    const result = service.search({
      q: url.searchParams.get("q") || undefined,
      pillar: url.searchParams.get("pillar") || undefined,
      department: url.searchParams.get("department") || undefined,
      track: url.searchParams.get("track") || undefined,
      difficulty: diffParam ? Number(diffParam) : undefined,
      source,
      page: Number(url.searchParams.get("page") || "1"),
      limit: Number(url.searchParams.get("limit") || "24"),
    });
    sendJsonResponse(res, 200, result);
    return true;
  }

  // 3. GET /catalog/courses/:id
  const courseMatch = /^\/catalog\/courses\/([^/]+)$/.exec(stripped);
  if (req.method === "GET" && courseMatch) {
    const courseId = decodeURIComponent(courseMatch[1]);
    const course = service.getCourseById(courseId);
    if (!course) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到课程: ${courseId}`);
    }
    sendJsonResponse(res, 200, { course });
    return true;
  }

  // 4. POST /studio/upload-video (raw binary video/mp4|video/webm OR multipart/form-data up to 120 MB)
  if (req.method === "POST" && stripped === "/studio/upload-video") {
    await resolveUser({});
    const contentType = String(req.headers["content-type"] || "application/octet-stream");
    const headerFilename =
      typeof req.headers["x-filename"] === "string" ? req.headers["x-filename"] : undefined;
    // Allow slight overhead for multipart headers above 120 MB payload
    const raw = await readRawBodyBounded(req, MAX_VIDEO_UPLOAD_BYTES + 2 * 1024 * 1024);
    const out = service.saveUploadedVideo(raw, contentType, headerFilename);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 5. GET|HEAD /studio/videos/:filename (supports Accept-Ranges + HTTP 206 Partial Content + traversal defense)
  const videoMatch = /^\/studio\/videos\/(.+)$/.exec(stripped);
  if ((req.method === "GET" || req.method === "HEAD") && videoMatch) {
    let decodedFilename = videoMatch[1];
    try {
      decodedFilename = decodeURIComponent(videoMatch[1]);
    } catch {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "非法视频文件名编码");
    }
    service.streamVideo(req, res, decodedFilename);
    return true;
  }

  // 6. POST /studio/transform-guide
  if (req.method === "POST" && stripped === "/studio/transform-guide") {
    const body = await readJsonBodySafe(req);
    await resolveUser(body);
    const out = evaluateTransformGuide(body as TransformGuideInput);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 7. POST /studio/courses
  if (req.method === "POST" && stripped === "/studio/courses") {
    const body = await readJsonBodySafe(req);
    const user = await resolveUser(body);
    const course = await service.createOrSaveUploadedCourse(user, body);
    sendJsonResponse(res, 200, { course });
    return true;
  }

  // 8. GET /studio/courses
  if (req.method === "GET" && stripped === "/studio/courses") {
    const user = await resolveUser({});
    const mine = url.searchParams.get("mine") === "1" || url.searchParams.get("mine") === "true";
    const status = url.searchParams.get("status") || undefined;
    const items = service.listUploadedCourses(user, { mine, status });
    sendJsonResponse(res, 200, { total: items.length, items });
    return true;
  }

  // 9. POST /studio/courses/:id/review
  const reviewMatch = /^\/studio\/courses\/([^/]+)\/review$/.exec(stripped);
  if (req.method === "POST" && reviewMatch) {
    const body = await readJsonBodySafe(req);
    const user = await resolveUser(body);
    const courseId = decodeURIComponent(reviewMatch[1]);
    const course = await service.reviewUploadedCourse(user, courseId, body);
    sendJsonResponse(res, 200, { course });
    return true;
  }

  return false;
}
