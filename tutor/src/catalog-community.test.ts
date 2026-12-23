import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { loadConfig } from "./config.js";
import { TutorEngine } from "./engine.js";
import { LlmGateway } from "./llm.js";
import { PocketBaseClient } from "./pb.js";
import { PromptStore } from "./prompts.js";
import { createTutorServer } from "./server.js";

function assertNoEmDashes(value: unknown, label: string): void {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  assert.equal(
    /\u2014/.test(serialized),
    false,
    `Expected zero em-dashes in ${label}`,
  );
}

function buildValidMp4Fixture(size = 4096): Buffer {
  const buf = Buffer.alloc(size, 0x41);
  // Box 1: ftyp (20 bytes)
  buf.writeUInt32BE(20, 0);
  buf.write("ftyp", 4, "ascii");
  buf.write("isom", 8, "ascii");
  buf.writeUInt32BE(512, 12);
  buf.write("mp41", 16, "ascii");
  // Box 2: mdat
  buf.writeUInt32BE(size - 20, 20);
  buf.write("mdat", 24, "ascii");
  return buf;
}

function buildValidWebmFixture(size = 1024): Buffer {
  const buf = Buffer.alloc(size, 0x55);
  buf[0] = 0x1a;
  buf[1] = 0x45;
  buf[2] = 0xdf;
  buf[3] = 0xa3;
  return buf;
}

function buildMultipartBody(boundary: string, filename: string, contentType: string, payload: Buffer): Buffer {
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    "utf-8",
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf-8");
  return Buffer.concat([head, payload, tail]);
}

function writeMockCatalogFixture(catalogDir: string): void {
  const partA = path.join(catalogDir, "part-a");
  const partB = path.join(catalogDir, "part-b");
  fs.mkdirSync(partA, { recursive: true });
  fs.mkdirSync(partB, { recursive: true });

  fs.writeFileSync(
    path.join(partA, "knw-sample.json"),
    JSON.stringify(
      {
        schema_version: "1.0.0",
        pillar_type: "knowledge_frontier",
        generated_at: "2026-12-23",
        courses: [
          {
            id: "KNW-02-001",
            code: "KNW-02-001",
            pillar_type: "knowledge_frontier",
            department_id: "DEPT-02",
            subtopic_zh: "Transformer 注意力与位置编码",
            subtopic_en: "Transformer Attention & Positional Encoding",
            title_zh: "缩放点积注意力与多头投影的矩阵推导",
            title_en: "Matrix Derivation of Scaled Dot-Product & Multi-Head Attention",
            summary_zh: "手算缩放因子 1/sqrt(d_k) 如何稳定 Softmax 梯度，并对比 MHA 与 GQA 显存。",
            summary_en: "Derive Q/K/V scaling and compare MHA vs GQA KV cache memory.",
            age_tracks: ["track_c", "adult"],
            difficulty: 4,
            duration_minutes: 45,
            prerequisites: [],
            learning_outcomes_zh: ["能推导缩放点积注意力公式", "能计算 GQA 显存节省比例"],
            learning_outcomes_en: ["Derive scaled dot-product attention", "Calculate GQA KV memory savings"],
            hands_on_task_zh: "对比 d_k=64/256/1024 去掉缩放前后的注意力熵。",
            hands_on_task_en: "Compare attention entropy across d_k=64/256/1024 with and without scaling.",
            verification_check_zh: "提交 3 组维度测试数据且因果掩码上三角权重严格为 0。",
            verification_check_en: "Submit 3 dimension runs and verify causal mask upper triangle equals 0.",
            linked_lab_id: "attention",
            linked_classroom_mode: "lesson",
            tags: ["transformer", "attention", "gqa", "pytorch"],
            open_source_ref: {
              source: "stanford-cs336/assignment1-basics",
              license: "MIT",
              url: "https://github.com/stanford-cs336/assignment1-basics",
              usage_scope: "adapted_permissive",
              verified_at: "2026-12-23",
            },
            assignable_by_mentor: true,
            selectable_by_student: true,
          },
          {
            id: "REQ-06-001",
            code: "REQ-06-001",
            pillar_type: "core_required",
            department_id: "DEPT-06",
            subtopic_zh: "AI 产品单位经济与定价",
            subtopic_en: "AI Unit Economics & Pricing",
            title_zh: "Token 边际成本与订阅分层定价测算",
            title_en: "Token Marginal Cost & Tiered Subscription Pricing",
            summary_zh: "核算高频用户下的推理毛利并设计保底毛利分层。",
            summary_en: "Calculate inference margin under heavy usage and design tiered pricing.",
            age_tracks: ["track_b", "track_c", "adult"],
            difficulty: 3,
            duration_minutes: 40,
            prerequisites: [],
            learning_outcomes_zh: ["会计算单客毛利与回收期"],
            learning_outcomes_en: ["Calculate per-user gross margin and payback period"],
            hands_on_task_zh: "用 3 组调用量场景重算订阅毛利率。",
            hands_on_task_en: "Recompute gross margin across 3 usage intensity scenarios.",
            verification_check_zh: "输出毛利敏感性表并标注盈亏平衡调用次数。",
            verification_check_en: "Output a margin sensitivity table with breakeven call volume.",
            linked_lab_id: "ai_margin",
            linked_classroom_mode: "case",
            tags: ["pricing", "margin", "mba"],
            open_source_ref: {
              source: "UMN OTL Principles of Financial Management",
              license: "CC-BY-4.0",
              url: "https://open.umn.edu/opentextbooks",
              usage_scope: "adapted_permissive",
              verified_at: "2026-12-23",
            },
            assignable_by_mentor: true,
            selectable_by_student: true,
          },
        ],
      },
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(partB, "lab-sample.json"),
    JSON.stringify(
      {
        schema_version: "1.0.0",
        pillar_type: "lab_practicum",
        generated_at: "2026-12-23",
        courses: [
          {
            id: "LAB-03-001",
            code: "LAB-03-001",
            pillar_type: "lab_practicum",
            department_id: "DEPT-03",
            subtopic_zh: "Agent 工具调用评测靶场",
            subtopic_en: "Agent Tool-Calling Eval Range",
            title_zh: "MCP 最小权限沙箱与拒答回归测试实训",
            title_en: "Least-Privilege MCP Sandbox & Refusal Regression Lab",
            summary_zh: "构建 12 条边界回归测试并验证提示词注入拦截率。",
            summary_en: "Build 12 boundary regression tests and verify prompt injection blocking.",
            age_tracks: ["track_c", "adult"],
            difficulty: 4,
            duration_minutes: 60,
            prerequisites: ["KNW-02-001"],
            learning_outcomes_zh: ["能编写确定性 Agent 评测套件"],
            learning_outcomes_en: ["Author deterministic agent evaluation suites"],
            hands_on_task_zh: "运行 12 条正反测试用例并记录工具误触发次数。",
            hands_on_task_en: "Run 12 positive and negative cases and log unintended tool calls.",
            verification_check_zh: "全部 12 条测试通过且注入越权率为 0%。",
            verification_check_en: "All 12 tests pass with 0% unauthorized tool execution.",
            linked_lab_id: "agent_eval",
            linked_classroom_mode: "simulation",
            tags: ["mcp", "agent", "eval", "security"],
            open_source_ref: {
              source: "modelcontextprotocol/modelcontextprotocol",
              license: "Apache-2.0",
              url: "https://github.com/modelcontextprotocol/modelcontextprotocol",
              usage_scope: "adapted_permissive",
              verified_at: "2026-12-23",
            },
            assignable_by_mentor: true,
            selectable_by_student: true,
          },
        ],
      },
      null,
      2,
    ),
  );
}

describe("Wave 4 Backend: Catalog Search, Studio Video/Wizard, Assignments/Enrollments & Community Hub", () => {
  let tmpRoot = "";
  let baseUrl = "";
  let server: ReturnType<typeof createTutorServer>;
  const savedEnv: Record<string, string | undefined> = {};

  before(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "arkhe-wave4-test-"));
    const catalogDir = path.join(tmpRoot, "catalog");
    writeMockCatalogFixture(catalogDir);

    const envOverrides: Record<string, string> = {
      CATALOG_CONTENT_DIR: catalogDir,
      STUDIO_STORAGE_DIR: path.join(tmpRoot, "studio"),
      STUDIO_UPLOAD_DIR: path.join(tmpRoot, "uploads", "videos"),
      CURRICULUM_STORAGE_DIR: path.join(tmpRoot, "curriculum"),
      COMMUNITY_STORAGE_DIR: path.join(tmpRoot, "community"),
      COLLAB_STORAGE_DIR: path.join(tmpRoot, "collab"),
      DEEPTUTOR_MEMORY_DIR: path.join(tmpRoot, "memory"),
      CLASSROOM_STORAGE_DIR: path.join(tmpRoot, "classroom"),
    };
    for (const [k, v] of Object.entries(envOverrides)) {
      savedEnv[k] = process.env[k];
      process.env[k] = v;
    }

    const cfg = {
      ...loadConfig(),
      llmMode: "deterministic" as const,
      pbUrl: "http://127.0.0.1:1",
    };
    const prompts = new PromptStore(cfg.promptsDir);
    const pb = new PocketBaseClient(cfg);
    const llm = new LlmGateway(cfg);
    const engine = new TutorEngine(cfg, pb, prompts, llm);
    server = createTutorServer(cfg, engine);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("serves catalog stats (12 departments x 7 pillars), fast search, course detail, /v1/tutor alias, and preserves TTS 404 guard", async () => {
    const ttsResp = await fetch(`${baseUrl}/api/tutor/tts`);
    assert.equal(ttsResp.status, 404);

    const statsResp = await fetch(`${baseUrl}/api/tutor/catalog/stats`);
    assert.equal(statsResp.status, 200);
    const stats = (await statsResp.json()) as {
      total_courses: number;
      official_count: number;
      community_published_count: number;
      departments: Array<{ id: string }>;
      pillars: Array<{ id: string }>;
      by_pillar: Record<string, number>;
    };
    assert.equal(stats.total_courses, 3);
    assert.equal(stats.official_count, 3);
    assert.equal(stats.community_published_count, 0);
    assert.equal(stats.departments.length, 12);
    assert.equal(stats.pillars.length, 7);
    assert.equal(stats.by_pillar.lab_practicum, 1);
    assertNoEmDashes(stats, "catalog stats");

    // Search via /v1/tutor alias as well
    const searchResp = await fetch(
      `${baseUrl}/v1/tutor/catalog/search?q=attention&pillar=knowledge_frontier&department=DEPT-02&track=adult&difficulty=4`,
    );
    assert.equal(searchResp.status, 200);
    const search = (await searchResp.json()) as { total: number; items: Array<{ id: string }> };
    assert.equal(search.total, 1);
    assert.equal(search.items[0].id, "KNW-02-001");

    const detailResp = await fetch(`${baseUrl}/api/tutor/catalog/courses/LAB-03-001`);
    assert.equal(detailResp.status, 200);
    const detail = (await detailResp.json()) as { course: { id: string; pillar_type: string } };
    assert.equal(detail.course.id, "LAB-03-001");
    assert.equal(detail.course.pillar_type, "lab_practicum");

    const missingResp = await fetch(`${baseUrl}/api/tutor/catalog/courses/NO-SUCH-COURSE`);
    assert.equal(missingResp.status, 404);
  });

  it("accepts valid MP4 (raw & multipart) and WebM uploads, blocks spoofed HTML/scripts, streams HTTP 206 Range bytes, and prevents path traversal", async () => {
    // 1. Block spoofed HTML disguised as .mp4
    const evilHtml = Buffer.from("<!DOCTYPE html><html><script>alert(1)</script></html>", "utf-8");
    const badRawResp = await fetch(`${baseUrl}/api/tutor/studio/upload-video`, {
      method: "POST",
      headers: {
        "Content-Type": "video/mp4",
        "X-Filename": "fake.mp4",
      },
      body: evilHtml,
    });
    assert.equal(badRawResp.status, 400);

    // 2. Block invalid random bytes
    const randomGarbage = Buffer.from("NOT_A_VALID_VIDEO_CONTAINER_AT_ALL", "utf-8");
    const badGarbageResp = await fetch(`${baseUrl}/api/tutor/studio/upload-video`, {
      method: "POST",
      headers: { "Content-Type": "video/mp4" },
      body: randomGarbage,
    });
    assert.equal(badGarbageResp.status, 400);

    // 3. Valid raw MP4 upload
    const mp4Bytes = buildValidMp4Fixture(4096);
    const mp4Resp = await fetch(`${baseUrl}/api/tutor/studio/upload-video`, {
      method: "POST",
      headers: {
        "Content-Type": "video/mp4",
        "X-Filename": "attention-demo.mp4",
      },
      body: mp4Bytes,
    });
    assert.equal(mp4Resp.status, 200);
    const mp4Out = (await mp4Resp.json()) as {
      video_id: string;
      filename: string;
      video_url: string;
      size_bytes: number;
      mime_type: string;
    };
    assert.equal(mp4Out.mime_type, "video/mp4");
    assert.equal(mp4Out.size_bytes, 4096);
    assert.ok(mp4Out.filename.endsWith(".mp4"));

    // 4. Valid multipart WebM upload
    const webmBytes = buildValidWebmFixture(1024);
    const boundary = "----ArkheWave4Boundary987654";
    const mpBody = buildMultipartBody(boundary, "lab-clip.webm", "video/webm", webmBytes);
    const webmResp = await fetch(`${baseUrl}/api/tutor/studio/upload-video`, {
      method: "POST",
      headers: {
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "X-Filename": "lab-clip.webm",
      },
      body: mpBody,
    });
    assert.equal(webmResp.status, 200);
    const webmOut = (await webmResp.json()) as { mime_type: string; size_bytes: number; filename: string };
    assert.equal(webmOut.mime_type, "video/webm");
    assert.equal(webmOut.size_bytes, 1024);

    // 5. HTTP 206 Partial Content Range streaming verification
    const rangeResp = await fetch(`${baseUrl}${mp4Out.video_url}`, {
      headers: { Range: "bytes=0-19" },
    });
    assert.equal(rangeResp.status, 206);
    assert.equal(rangeResp.headers.get("accept-ranges"), "bytes");
    assert.equal(rangeResp.headers.get("content-range"), "bytes 0-19/4096");
    assert.equal(rangeResp.headers.get("content-type"), "video/mp4");
    const slice = Buffer.from(await rangeResp.arrayBuffer());
    assert.equal(slice.length, 20);
    assert.equal(slice.subarray(4, 8).toString("ascii"), "ftyp");

    // 6. Invalid Range -> 416
    const badRangeResp = await fetch(`${baseUrl}${mp4Out.video_url}`, {
      headers: { Range: "bytes=99999-100000" },
    });
    assert.equal(badRangeResp.status, 416);

    // 7. Path traversal defense -> 400
    const travResp = await fetch(`${baseUrl}/api/tutor/studio/videos/..%2F..%2Fpackage.json`);
    assert.equal(travResp.status, 400);
  });

  it("scores transform-guide (blocks non-compliant vs passes compliant with 6-act blueprint) and indexes mentor-published courses into catalog search immediately", async () => {
    // 1. Non-compliant draft (CC-BY-NC + unsigned DCO + missing hands-on & check) -> RED & blocked
    const badGuideResp = await fetch(`${baseUrl}/api/tutor/studio/transform-guide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title_zh: "坏",
        pillar_type: "bad_pillar",
        department_id: "DEPT-99",
        age_tracks: [],
        raw_outline: "简短内容",
        license: "CC-BY-NC-SA-4.0",
        dco_signed: false,
      }),
    });
    assert.equal(badGuideResp.status, 200);
    const badGuide = (await badGuideResp.json()) as {
      readiness_score: number;
      passed_gate: boolean;
      license_verdict: string;
      missing_items: Array<{ code: string; severity: string }>;
    };
    assert.equal(badGuide.license_verdict, "RED");
    assert.equal(badGuide.passed_gate, false);
    assert.ok(badGuide.readiness_score < 40);
    assert.ok(badGuide.missing_items.some((m) => m.code === "LICENSE_NOT_GREEN" && m.severity === "blocker"));
    assert.ok(badGuide.missing_items.some((m) => m.code === "DCO_UNSIGNED" && m.severity === "blocker"));

    // 2. Compliant draft -> GREEN & passed_gate=true + 6-act OpenMAIC blueprint
    const goodPayload = {
      title_zh: "手写极简 KV Cache 内存带宽屋顶线测算",
      title_en: "Roofline Memory Bandwidth Analysis for KV Cache",
      pillar_type: "lab_practicum",
      department_id: "DEPT-04",
      age_tracks: ["track_c", "adult"],
      raw_outline:
        "1. 推导自回归解码阶段的算术强度公式；2. 测算 Batch=1 与 Batch=32 时 HBM 带宽瓶颈；3. 用 Python 脚本实测 FP16 与 INT8 KV Cache 吞吐提升并绘制屋顶线对照表。",
      video_url: "/api/tutor/studio/videos/demo_roofline.mp4",
      license: "MIT",
      dco_signed: true,
      hands_on_task_zh: "编写 40 行 Python 脚本计算 Llama-8B 在 4K/16K/32K 上下文下的 KV Cache 显存与解码带宽上限。",
      verification_check_zh: "提交 3 组上下文长度的显存与算术强度对照表，并通过单测断言 GQA 显存缩减比例误差小于 1%。",
      quiz_questions: [
        { prompt_zh: "为什么解码阶段通常是内存带宽受限？" },
        { prompt_zh: "GQA 如何减少 KV Cache 读写量？" },
        { prompt_zh: "增大 batch size 如何改变算术强度？" },
      ],
    };
    const goodGuideResp = await fetch(`${baseUrl}/api/tutor/studio/transform-guide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(goodPayload),
    });
    assert.equal(goodGuideResp.status, 200);
    const goodGuide = (await goodGuideResp.json()) as {
      readiness_score: number;
      passed_gate: boolean;
      license_verdict: string;
      transformed_blueprint: {
        suggested_code: string;
        structured_acts: Array<{ act_no: number }>;
        suggested_quiz: Array<{ id: string }>;
        classroom_ready: boolean;
      };
    };
    assert.equal(goodGuide.license_verdict, "GREEN");
    assert.equal(goodGuide.passed_gate, true);
    assert.equal(goodGuide.readiness_score, 100);
    assert.equal(goodGuide.transformed_blueprint.structured_acts.length, 6);
    assert.equal(goodGuide.transformed_blueprint.suggested_quiz.length, 3);
    assert.equal(goodGuide.transformed_blueprint.classroom_ready, true);
    assertNoEmDashes(goodGuide, "transform-guide response");

    // 3. Reject course creation if DCO unsigned
    const badCreateResp = await fetch(`${baseUrl}/api/tutor/studio/courses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
      body: JSON.stringify({ ...goodPayload, dco_signed: false }),
    });
    assert.equal(badCreateResp.status, 400);

    // 4. Student submits valid course draft -> not yet in catalog search
    const createResp = await fetch(`${baseUrl}/api/tutor/studio/courses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
      body: JSON.stringify({ ...goodPayload, status: "submitted" }),
    });
    assert.equal(createResp.status, 200);
    const created = (await createResp.json()) as { course: { id: string; course_code: string; status: string } };
    assert.equal(created.course.status, "submitted");

    const preSearch = (await (
      await fetch(`${baseUrl}/api/tutor/catalog/search?q=Roofline&source=community`)
    ).json()) as { total: number };
    assert.equal(preSearch.total, 0);

    // 5. Student cannot self-approve review -> 403
    const stuReviewResp = await fetch(
      `${baseUrl}/api/tutor/studio/courses/${encodeURIComponent(created.course.id)}/review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
        body: JSON.stringify({ status: "published" }),
      },
    );
    assert.equal(stuReviewResp.status, 403);

    // 6. Mentor approves course -> immediately searchable in /catalog/search & reflected in /catalog/stats
    const mentorReviewResp = await fetch(
      `${baseUrl}/api/tutor/studio/courses/${encodeURIComponent(created.course.id)}/review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Demo-Role": "mentor" },
        body: JSON.stringify({ status: "published", review_note: "数值推导清晰，同意上线千课库" }),
      },
    );
    assert.equal(mentorReviewResp.status, 200);

    const postSearch = (await (
      await fetch(`${baseUrl}/api/tutor/catalog/search?q=Roofline&source=community`)
    ).json()) as { total: number; items: Array<{ id: string; source_type: string }> };
    assert.equal(postSearch.total, 1);
    assert.equal(postSearch.items[0].id, created.course.course_code);
    assert.equal(postSearch.items[0].source_type, "community");

    const postStats = (await (await fetch(`${baseUrl}/api/tutor/catalog/stats`)).json()) as {
      total_courses: number;
      community_published_count: number;
    };
    assert.equal(postStats.community_published_count, 1);
    assert.equal(postStats.total_courses, 4);
  });

  it("supports mentor batch assignments, student progress updates, student self-enrollment/drop, and merged my-curriculum view", async () => {
    // 1. Student forbidden from assigning -> 403
    const stuAssignResp = await fetch(`${baseUrl}/api/tutor/assignments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
      body: JSON.stringify({ student_id: "demo_student", course_ids: ["REQ-06-001"] }),
    });
    assert.equal(stuAssignResp.status, 403);

    // 2. Mentor batch assigns 2 courses (core_required + lab_practicum)
    const assignResp = await fetch(`${baseUrl}/api/tutor/assignments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "mentor" },
      body: JSON.stringify({
        student_id: "demo_student",
        student_name: "Demo Student",
        course_ids: ["REQ-06-001", "LAB-03-001"],
        due_date: "2026-12-30",
        mentor_note: "本周优先完成定价测算与 MCP 评测实训",
      }),
    });
    assert.equal(assignResp.status, 200);
    const assigned = (await assignResp.json()) as {
      created_count: number;
      items: Array<{ id: string; course_id: string; course: { title_zh: string } | null }>;
    };
    assert.equal(assigned.created_count, 2);
    assert.equal(assigned.items.length, 2);
    assert.ok(assigned.items.every((a) => a.course !== null));

    // 3. Student updates progress -> completed
    const firstAsgId = assigned.items[0].id;
    const patchResp = await fetch(`${baseUrl}/api/tutor/assignments/${encodeURIComponent(firstAsgId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
      body: JSON.stringify({ status: "completed", student_note: "已完成全部对照表与单测" }),
    });
    assert.equal(patchResp.status, 200);
    const patched = (await patchResp.json()) as { assignment: { status: string; progress_pct: number } };
    assert.equal(patched.assignment.status, "completed");
    assert.equal(patched.assignment.progress_pct, 100);

    // 4. Student self-enrolls in KNW-02-001
    const enrollResp = await fetch(`${baseUrl}/api/tutor/enrollments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
      body: JSON.stringify({ course_id: "KNW-02-001" }),
    });
    assert.equal(enrollResp.status, 200);
    const enrolled = (await enrollResp.json()) as {
      enrollment: { course_id: string; course: { id: string } | null };
      already_enrolled: boolean;
    };
    assert.equal(enrolled.already_enrolled, false);
    assert.equal(enrolled.enrollment.course?.id, "KNW-02-001");

    // 5. Merged /my-curriculum returns assigned + enrolled + stats by_pillar
    const currResp = await fetch(`${baseUrl}/api/tutor/my-curriculum`, {
      headers: { "X-Demo-Role": "student" },
    });
    assert.equal(currResp.status, 200);
    const curr = (await currResp.json()) as {
      assigned: Array<{ course_id: string }>;
      enrolled: Array<{ course_id: string }>;
      stats: {
        assigned_total: number;
        assigned_completed: number;
        enrolled_total: number;
        by_pillar: Record<string, { assigned: number; enrolled: number; completed: number }>;
      };
    };
    assert.equal(curr.stats.assigned_total, 2);
    assert.equal(curr.stats.assigned_completed, 1);
    assert.equal(curr.stats.enrolled_total, 1);
    assert.equal(curr.stats.by_pillar.knowledge_frontier.enrolled, 1);

    // 6. Drop self-selected course
    const dropResp = await fetch(`${baseUrl}/api/tutor/enrollments/KNW-02-001`, {
      method: "DELETE",
      headers: { "X-Demo-Role": "student" },
    });
    assert.equal(dropResp.status, 200);

    const currAfterDrop = (await (
      await fetch(`${baseUrl}/api/tutor/my-curriculum`, { headers: { "X-Demo-Role": "student" } })
    ).json()) as { stats: { enrolled_total: number } };
    assert.equal(currAfterDrop.stats.enrolled_total, 0);
  });

  it("runs full Datawhale-style community workflow: seeded squads/posts, create/join/checkin squad, extra_chapter DCO+SPDX gate, likes/comments/mentor-verified, and leaderboard", async () => {
    // 1. Seeded squads (4) & posts (6) non-empty on first boot
    const seedSquads = (await (await fetch(`${baseUrl}/api/tutor/community/squads`)).json()) as {
      total: number;
      items: Array<{ id: string }>;
    };
    assert.equal(seedSquads.total, 4);
    assertNoEmDashes(seedSquads, "seed squads");

    const seedPosts = (await (await fetch(`${baseUrl}/api/tutor/community/posts`)).json()) as {
      total: number;
      items: Array<{ id: string }>;
    };
    assert.equal(seedPosts.total, 6);
    assertNoEmDashes(seedPosts, "seed posts");

    // 2. Create new squad -> join -> daily check-in
    const createSqResp = await fetch(`${baseUrl}/api/tutor/community/squads`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "mentor" },
      body: JSON.stringify({
        title_zh: "7天微调与评测实战共学营",
        title_en: "7-Day Fine-Tuning & Eval Squad",
        pillar_type: "lab_practicum",
        department_id: "DEPT-02",
        target_course_ids: ["KNW-02-001", "LAB-03-001"],
        duration_days: 7,
        goal_zh: "7 天跑通 1 组 LoRA 对比实验并提交评测日志",
        goal_en: "Complete one controlled LoRA benchmark with eval logs in 7 days",
      }),
    });
    assert.equal(createSqResp.status, 200);
    const createdSq = (await createSqResp.json()) as { squad: { id: string } };

    const joinResp = await fetch(
      `${baseUrl}/api/tutor/community/squads/${encodeURIComponent(createdSq.squad.id)}/join`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
        body: JSON.stringify({}),
      },
    );
    assert.equal(joinResp.status, 200);
    const joinOut = (await joinResp.json()) as { joined: boolean; squad: { members: unknown[] } };
    assert.equal(joinOut.joined, true);
    assert.equal(joinOut.squad.members.length, 2);

    const checkinResp = await fetch(
      `${baseUrl}/api/tutor/community/squads/${encodeURIComponent(createdSq.squad.id)}/checkin`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
        body: JSON.stringify({
          day_no: 1,
          note: "完成 LoRA rank=8 与 rank=16 显存对照实验，验证集 loss 下降 0.12。",
          course_id: "KNW-02-001",
          artifact_url: "https://github.com/example/lora-benchmark",
        }),
      },
    );
    assert.equal(checkinResp.status, 200);

    // 3. Extra-chapter PR rejects CC-BY-NC & unsigned DCO -> 400
    const badPrResp = await fetch(`${baseUrl}/api/tutor/community/posts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
      body: JSON.stringify({
        post_type: "extra_chapter_pr",
        title_zh: "不合规协议章节提案",
        body_md: "试图搬运 CC BY-NC-SA 正文内容作为改编章节。",
        license: "CC-BY-NC-SA-4.0",
        dco_signed: false,
      }),
    });
    assert.equal(badPrResp.status, 400);

    // 4. Valid Extra-chapter PR passes -> like -> mentor verified comment
    const goodPrResp = await fetch(`${baseUrl}/api/tutor/community/posts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Demo-Role": "student" },
      body: JSON.stringify({
        post_type: "extra_chapter_pr",
        pillar_type: "lab_practicum",
        department_id: "DEPT-02",
        course_id: "KNW-02-001",
        title_zh: "[Extra-Chapter] RoPE 旋转位置编码外推实验补充",
        title_en: "[Extra-Chapter] RoPE Length Extrapolation Lab Notes",
        body_md: "提供 3 组上下文长度（2K/4K/8K）的困惑度对照脚本与可视化步骤，全部代码 MIT 开源。",
        license: "MIT",
        dco_signed: true,
      }),
    });
    assert.equal(goodPrResp.status, 200);
    const createdPost = (await goodPrResp.json()) as { post: { id: string } };

    const likeResp = await fetch(
      `${baseUrl}/api/tutor/community/posts/${encodeURIComponent(createdPost.post.id)}/like`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Demo-Role": "mentor" },
        body: JSON.stringify({}),
      },
    );
    assert.equal(likeResp.status, 200);
    const likeOut = (await likeResp.json()) as { liked: boolean; like_count: number };
    assert.equal(likeOut.liked, true);
    assert.equal(likeOut.like_count, 1);

    const commentResp = await fetch(
      `${baseUrl}/api/tutor/community/posts/${encodeURIComponent(createdPost.post.id)}/comment`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Demo-Role": "mentor" },
        body: JSON.stringify({
          body: "实验复现步骤完整且符合 MIT 协议，已通过导师核验。",
          mentor_verified: true,
        }),
      },
    );
    assert.equal(commentResp.status, 200);
    const commentOut = (await commentResp.json()) as {
      post: { mentor_verified: boolean };
      comment: { mentor_verified: boolean };
    };
    assert.equal(commentOut.comment.mentor_verified, true);
    assert.equal(commentOut.post.mentor_verified, true);

    // 5. Leaderboard reflects checkins, extra chapters, uploaded courses, points & badges
    const lbResp = await fetch(`${baseUrl}/api/tutor/community/leaderboard`);
    assert.equal(lbResp.status, 200);
    const lb = (await lbResp.json()) as {
      contributors: Array<{
        user_id: string;
        checkins: number;
        extra_chapters: number;
        uploaded_courses: number;
        points: number;
        badges: Array<{ id: string }>;
      }>;
      stats: { total_squads: number; total_posts: number; total_checkins: number; total_extra_chapters: number };
    };
    assert.equal(lb.stats.total_squads, 5);
    assert.equal(lb.stats.total_posts, 7);
    assert.ok(lb.stats.total_checkins >= 5);
    assert.ok(lb.stats.total_extra_chapters >= 3);
    const demoStu = lb.contributors.find((c) => c.user_id === "demo_student");
    assert.ok(demoStu, "Expected demo_student on leaderboard");
    assert.equal(demoStu.checkins, 1);
    assert.equal(demoStu.extra_chapters, 1);
    assert.equal(demoStu.uploaded_courses, 1);
    assert.ok(demoStu.points >= 100);
    assert.ok(demoStu.badges.some((b) => b.id === "oss_co_creator"));
    assert.ok(demoStu.badges.some((b) => b.id === "course_author"));
    assertNoEmDashes(lb, "community leaderboard");
  });
});
