import crypto from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { PillarType } from "../../contracts/tutor-api.js";
import {
  ALLOWED_GREEN_LICENSES,
  atomicWriteJson,
  isMentorOrAdmin,
  RESTRICTED_LICENSE_PATTERN,
  safeReadJson,
  sendJsonResponse,
  VALID_DEPARTMENT_IDS,
  VALID_PILLAR_IDS,
  type CatalogStudioService,
  type DepartmentId,
} from "./catalog-studio.js";
import { TutorHttpError } from "./engine.js";
import { escapePbFilter, type PbUser, type PocketBaseClient } from "./pb.js";

// ==================== Data Contracts ====================

export type CommunityPostType = "checkin_note" | "extra_chapter_pr" | "qa_help";

export interface SquadMember {
  user_id: string;
  name: string;
  role: string;
  joined_at: string;
}

export interface SquadCheckin {
  id: string;
  user_id: string;
  name: string;
  day_no: number;
  note: string;
  artifact_url?: string;
  course_id?: string;
  created_at: string;
}

export interface CommunitySquad {
  id: string;
  title_zh: string;
  title_en: string;
  pillar_type: PillarType;
  department_id: DepartmentId;
  target_course_ids: string[];
  duration_days: number;
  goal_zh: string;
  goal_en: string;
  creator_id: string;
  creator_name: string;
  members: SquadMember[];
  checkins: SquadCheckin[];
  status: "recruiting" | "active" | "completed" | "archived";
  created_at: string;
  updated_at: string;
}

export interface CommunityComment {
  id: string;
  author_id: string;
  author_name: string;
  author_role: string;
  body: string;
  mentor_verified: boolean;
  created_at: string;
}

export interface CommunityPost {
  id: string;
  post_type: CommunityPostType;
  author_id: string;
  author_name: string;
  author_role: string;
  pillar_type: PillarType;
  department_id: DepartmentId;
  course_id?: string;
  squad_id?: string;
  title_zh: string;
  title_en: string;
  body_md: string;
  tags: string[];
  license?: string;
  dco_signed?: boolean;
  repro_lines?: {
    goal?: string;
    command_or_step?: string;
    observed_vs_expected?: string;
    minimal_repro?: string;
  };
  likes: string[];
  comments: CommunityComment[];
  mentor_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface CommunityBadge {
  id: string;
  label_zh: string;
  label_en: string;
}

export interface CommunityContributorStat {
  user_id: string;
  name: string;
  role: string;
  checkins: number;
  notes: number;
  extra_chapters: number;
  helpful_answers: number;
  uploaded_courses: number;
  points: number;
  badges: CommunityBadge[];
}

export interface CommunityLeaderboardResponse {
  contributors: CommunityContributorStat[];
  stats: {
    total_squads: number;
    total_posts: number;
    total_checkins: number;
    total_extra_chapters: number;
  };
}

export interface CommunityHubConfig {
  storageDir: string;
  catalogService?: CatalogStudioService | null;
  pb?: PocketBaseClient | null;
}

export const QA_FOUR_LINE_GUIDANCE = {
  zh: [
    "1. 目标：你正在完成哪门课程或实验的哪一步？",
    "2. 命令/操作：你执行了什么命令或输入了哪些参数？",
    "3. 现象与预期：实际输出是什么，与预期差在哪里？",
    "4. 最小复现：贴出可独立复现的最小输入或报错摘要（不含密钥与隐私）。",
  ],
  en: [
    "1. Goal: Which course step or lab check are you trying to complete?",
    "2. Command or Step: Exact command, input values, or UI action run.",
    "3. Observed vs Expected: Concrete actual output versus expected result.",
    "4. Minimal Repro: Smallest snippet or error trace without secrets or PII.",
  ],
} as const;

// ==================== Original MIT Seed Data (4 Squads + 6 Posts) ====================

function buildSeedSquads(): CommunitySquad[] {
  return [
    {
      id: "squad_llm_from_scratch",
      title_zh: "14天手搓大模型注意力与分词组队营",
      title_en: "14-Day Build an LLM Attention & BPE Squad",
      pillar_type: "knowledge_frontier",
      department_id: "DEPT-02",
      target_course_ids: ["KNW-02-001", "LAB-02-001"],
      duration_days: 14,
      goal_zh: "每天 45 分钟手写 BPE 分词、缩放点积注意力与 KV 显存测算，产出可运行的极简 Transformer 实验仓库。",
      goal_en: "Spend 45 minutes daily implementing BPE, scaled dot-product attention, and KV cache profiling from scratch.",
      creator_id: "mentor_lin",
      creator_name: "林博士 / Dr. Lin",
      members: [
        { user_id: "mentor_lin", name: "林博士 / Dr. Lin", role: "mentor", joined_at: "2026-12-20T09:00:00.000Z" },
        { user_id: "learner_chen", name: "陈屿 / Chen Yu", role: "adult", joined_at: "2026-12-20T10:15:00.000Z" },
        { user_id: "learner_maya", name: "晓明 / Maya", role: "kid", joined_at: "2026-12-21T08:30:00.000Z" },
      ],
      checkins: [
        {
          id: "chk_seed_01",
          user_id: "learner_chen",
          name: "陈屿 / Chen Yu",
          day_no: 1,
          note: "完成 d_k=64/256/1024 三组缩放因子对照，去掉 1/sqrt(d_k) 后 Softmax 熵从 2.18 骤降至 0.14。",
          course_id: "KNW-02-001",
          created_at: "2026-12-21T14:20:00.000Z",
        },
        {
          id: "chk_seed_02",
          user_id: "learner_maya",
          name: "晓明 / Maya",
          day_no: 2,
          note: "在本地用 Python 验证了 GQA (32 Q heads, 8 KV heads) 将 KV Cache 占用压缩了 75%，附带单测断言。",
          course_id: "KNW-02-001",
          created_at: "2026-12-22T11:05:00.000Z",
        },
      ],
      status: "active",
      created_at: "2026-12-20T09:00:00.000Z",
      updated_at: "2026-12-22T11:05:00.000Z",
    },
    {
      id: "squad_agent_mcp_eval",
      title_zh: "10天 Agent Harness、MCP 与评测靶场共学营",
      title_en: "10-Day Agent Harness, MCP & Eval Range Squad",
      pillar_type: "lab_practicum",
      department_id: "DEPT-03",
      target_course_ids: ["LAB-03-001", "KNW-03-001"],
      duration_days: 10,
      goal_zh: "为真实工具调用构建确定性回归测试集，排查提示词注入、工具超时与幻觉越界问题。",
      goal_en: "Build deterministic eval harnesses for tool-calling agents covering prompt injection, timeouts, and grounding.",
      creator_id: "mentor_lin",
      creator_name: "林博士 / Dr. Lin",
      members: [
        { user_id: "mentor_lin", name: "林博士 / Dr. Lin", role: "mentor", joined_at: "2026-12-20T12:00:00.000Z" },
        { user_id: "learner_devon", name: "锐思 / Devon", role: "adult", joined_at: "2026-12-21T09:00:00.000Z" },
      ],
      checkins: [
        {
          id: "chk_seed_03",
          user_id: "learner_devon",
          name: "锐思 / Devon",
          day_no: 1,
          note: "补齐 12 条拒答边界用例，将 RAG 无证据编造率从 18% 压到 0%。",
          course_id: "LAB-03-001",
          created_at: "2026-12-22T15:10:00.000Z",
        },
      ],
      status: "active",
      created_at: "2026-12-20T12:00:00.000Z",
      updated_at: "2026-12-22T15:10:00.000Z",
    },
    {
      id: "squad_mba_opc_pricing",
      title_zh: "7天精益定价、毛利测算与 OPC 一人公司实战营",
      title_en: "7-Day Unit Economics, Pricing & Indie OPC Squad",
      pillar_type: "core_required",
      department_id: "DEPT-06",
      target_course_ids: ["REQ-06-001", "ELV-08-001"],
      duration_days: 7,
      goal_zh: "用真实 Token 成本与 5 位真实客户访谈原话核算单客毛利、回收期与定价分层，拒绝拍脑袋定价。",
      goal_en: "Calculate token COGS, payback period, and pricing tiers using real customer quotes instead of guesswork.",
      creator_id: "learner_maya",
      creator_name: "晓明 / Maya",
      members: [
        { user_id: "learner_maya", name: "晓明 / Maya", role: "kid", joined_at: "2026-12-21T08:00:00.000Z" },
        { user_id: "learner_chen", name: "陈屿 / Chen Yu", role: "adult", joined_at: "2026-12-21T16:00:00.000Z" },
      ],
      checkins: [
        {
          id: "chk_seed_04",
          user_id: "learner_maya",
          name: "晓明 / Maya",
          day_no: 1,
          note: "重算 AI 订阅套壳毛利：当月活调用超 400 次时毛利率跌至 19%，改为按量分层后回升至 64%。",
          course_id: "REQ-06-001",
          created_at: "2026-12-22T18:00:00.000Z",
        },
      ],
      status: "recruiting",
      created_at: "2026-12-21T08:00:00.000Z",
      updated_at: "2026-12-22T18:00:00.000Z",
    },
    {
      id: "squad_logic_debate",
      title_zh: "7天逻辑谬误拆解与红蓝对抗辩论营",
      title_en: "7-Day Logical Fallacy Audit & Red-Blue Debate Squad",
      pillar_type: "structured_debate",
      department_id: "DEPT-12",
      target_course_ids: ["DEB-12-001", "SEM-12-001"],
      duration_days: 7,
      goal_zh: "每天完成 1 次 30 秒钢人化复述与 1 张商业/AI 议题逻辑谬误黄牌审计，训练冷静反驳能力。",
      goal_en: "Practice one 30-second steelman restatement and one fallacy audit card daily on live AI and venture motions.",
      creator_id: "learner_devon",
      creator_name: "锐思 / Devon",
      members: [
        { user_id: "learner_devon", name: "锐思 / Devon", role: "adult", joined_at: "2026-12-21T10:00:00.000Z" },
        { user_id: "mentor_lin", name: "林博士 / Dr. Lin", role: "mentor", joined_at: "2026-12-21T11:00:00.000Z" },
      ],
      checkins: [],
      status: "recruiting",
      created_at: "2026-12-21T10:00:00.000Z",
      updated_at: "2026-12-21T11:00:00.000Z",
    },
  ];
}

function buildSeedPosts(): CommunityPost[] {
  return [
    {
      id: "post_seed_note_01",
      post_type: "checkin_note",
      author_id: "learner_chen",
      author_name: "陈屿 / Chen Yu",
      author_role: "adult",
      pillar_type: "knowledge_frontier",
      department_id: "DEPT-02",
      course_id: "KNW-02-001",
      squad_id: "squad_llm_from_scratch",
      title_zh: "缩放点积注意力 3 组维度实验笔记：为什么缺少 1/sqrt(d_k) 会让梯度近乎归零",
      title_en: "Scaled Dot-Product Attention Lab Note: Gradient Collapse Without 1/sqrt(d_k)",
      body_md:
        "在 d_k = 64、256、1024 三组随机标准正态输入下实测点积方差：未缩放时点积标准差随 sqrt(d_k) 线性放大，Softmax 权重迅速退化为近似 one-hot，最大权重达到 0.994，反向传播 Jacobian 范数跌破 1e-4。加入 1/sqrt(d_k) 后三组方差均稳定在 1.0 附近。",
      tags: ["attention", "transformer", "gradient", "experiment"],
      likes: ["mentor_lin", "learner_maya"],
      comments: [
        {
          id: "cmt_seed_01",
          author_id: "mentor_lin",
          author_name: "林博士 / Dr. Lin",
          author_role: "mentor",
          body: "三组维度对照数据清晰且可复现，建议下一步补充 causal mask 上三角严格置 -inf 的数值断言。",
          mentor_verified: true,
          created_at: "2026-12-21T16:10:00.000Z",
        },
      ],
      mentor_verified: true,
      created_at: "2026-12-21T15:00:00.000Z",
      updated_at: "2026-12-21T16:10:00.000Z",
    },
    {
      id: "post_seed_note_02",
      post_type: "checkin_note",
      author_id: "learner_maya",
      author_name: "晓明 / Maya",
      author_role: "kid",
      pillar_type: "core_required",
      department_id: "DEPT-06",
      course_id: "REQ-06-001",
      squad_id: "squad_mba_opc_pricing",
      title_zh: "AI 应用单位经济复盘：固定包月制在重度用户下如何击穿毛利线",
      title_en: "AI Unit Economics Audit: How Flat Subscriptions Break Margin Under Heavy Users",
      body_md:
        "按单次长上下文调用 $0.018 核算：月费 $12 的订阅制在用户月调用超过 530 次后毛利转负。实测将前 150 次纳入基础档、超出部分走轻量模型路由加按量计费包后，整体毛利率稳定在 62% 至 68%。",
      tags: ["pricing", "unit-economics", "margin", "opc"],
      likes: ["learner_chen", "learner_devon"],
      comments: [],
      mentor_verified: false,
      created_at: "2026-12-22T09:40:00.000Z",
      updated_at: "2026-12-22T09:40:00.000Z",
    },
    {
      id: "post_seed_pr_01",
      post_type: "extra_chapter_pr",
      author_id: "learner_devon",
      author_name: "锐思 / Devon",
      author_role: "adult",
      pillar_type: "lab_practicum",
      department_id: "DEPT-03",
      course_id: "LAB-03-001",
      squad_id: "squad_agent_mcp_eval",
      title_zh: "[Extra-Chapter 共创提案] MCP 工具权限最小化与超时熔断对照实验",
      title_en: "[Extra-Chapter Proposal] Least-Privilege MCP Tool Scopes & Circuit Breaker Lab",
      body_md:
        "拟为 DEPT-03 补充 1 个 35 分钟实操子章节：1) 演示过度开放文件系统工具的提示词注入攻击面；2) 实现只读白名单与 5 秒超时熔断；3) 提供 6 条确定性自动化测试脚本。全部文案按 CC-BY-4.0、代码按 MIT 开源贡献。",
      tags: ["extra-chapter", "mcp", "security", "eval"],
      license: "CC-BY-4.0",
      dco_signed: true,
      likes: ["mentor_lin", "learner_chen", "learner_maya"],
      comments: [
        {
          id: "cmt_seed_02",
          author_id: "mentor_lin",
          author_name: "林博士 / Dr. Lin",
          author_role: "mentor",
          body: "DCO 与 CC-BY-4.0 许可核验通过，实验步骤可独立复现，欢迎进入审校合入队列。",
          mentor_verified: true,
          created_at: "2026-12-22T12:30:00.000Z",
        },
      ],
      mentor_verified: true,
      created_at: "2026-12-22T11:45:00.000Z",
      updated_at: "2026-12-22T12:30:00.000Z",
    },
    {
      id: "post_seed_pr_02",
      post_type: "extra_chapter_pr",
      author_id: "learner_chen",
      author_name: "陈屿 / Chen Yu",
      author_role: "adult",
      pillar_type: "cross_disciplinary",
      department_id: "DEPT-09",
      course_id: "EXT-09-001",
      title_zh: "[Extra-Chapter 共创提案] 重复囚徒困境中以牙还牙与容错策略的 Python 模拟",
      title_en: "[Extra-Chapter Proposal] Iterated Prisoner's Dilemma: Tit-for-Tat vs Generous Strategies",
      body_md:
        "补充 50 行纯标准库 Python 锦标赛脚本，对比 Always-Defect、Tit-for-Tat 与 Generous-TFT 在 5% 噪声环境下的 200 轮累计收益，帮助学习者直观理解噪声下的合作稳定性。代码遵循 MIT 许可。",
      tags: ["extra-chapter", "game-theory", "simulation", "python"],
      license: "MIT",
      dco_signed: true,
      likes: ["learner_maya"],
      comments: [],
      mentor_verified: false,
      created_at: "2026-12-22T14:15:00.000Z",
      updated_at: "2026-12-22T14:15:00.000Z",
    },
    {
      id: "post_seed_qa_01",
      post_type: "qa_help",
      author_id: "learner_maya",
      author_name: "晓明 / Maya",
      author_role: "kid",
      pillar_type: "lab_practicum",
      department_id: "DEPT-02",
      course_id: "LAB-02-001",
      squad_id: "squad_llm_from_scratch",
      title_zh: "[4行复现求助] 手写因果掩码后第 0 个位置 Softmax 出现 NaN",
      title_en: "[4-Line Repro Q&A] NaN at Token Position 0 After Applying Causal Mask",
      body_md:
        "1. 目标：完成因果自注意力掩码单测。\n2. 步骤：构造 4x4 mask 时把对角线也置为 -inf。\n3. 现象与预期：第 0 行全为 -inf 导致 Softmax 报 NaN，预期第 0 行权重为 [1, 0, 0, 0]。\n4. 最小复现：torch.triu(ones(4,4), diagonal=0) 漏掉了 diagonal=1。",
      tags: ["qa", "causal-mask", "nan", "attention"],
      repro_lines: {
        goal: "Pass upper-triangle causal mask unit test",
        command_or_step: "torch.triu(torch.ones(4, 4), diagonal=0)",
        observed_vs_expected: "Row 0 produced NaN instead of [1, 0, 0, 0]",
        minimal_repro: "Diagonal entries masked to -inf along with future positions",
      },
      likes: ["learner_chen"],
      comments: [
        {
          id: "cmt_seed_03",
          author_id: "learner_chen",
          author_name: "陈屿 / Chen Yu",
          author_role: "adult",
          body: "把 diagonal=0 改成 diagonal=1，只屏蔽严格在当前位置之后的 j > i 位置即可消除 NaN。",
          mentor_verified: false,
          created_at: "2026-12-22T16:20:00.000Z",
        },
        {
          id: "cmt_seed_04",
          author_id: "mentor_lin",
          author_name: "林博士 / Dr. Lin",
          author_role: "mentor",
          body: "正解：对角线 j == i 表示当前 token 注意力可见，严格上三角 diagonal=1 才是未来位置。已标记为核验解答。",
          mentor_verified: true,
          created_at: "2026-12-22T16:45:00.000Z",
        },
      ],
      mentor_verified: true,
      created_at: "2026-12-22T16:00:00.000Z",
      updated_at: "2026-12-22T16:45:00.000Z",
    },
    {
      id: "post_seed_qa_02",
      post_type: "qa_help",
      author_id: "learner_devon",
      author_name: "锐思 / Devon",
      author_role: "adult",
      pillar_type: "structured_debate",
      department_id: "DEPT-12",
      course_id: "DEB-12-001",
      squad_id: "squad_logic_debate",
      title_zh: "[4行复现求助] 如何区分滑坡谬误与合理的二阶风险推演？",
      title_en: "[4-Line Repro Q&A] Distinguishing Slippery Slope Fallacy from Valid Second-Order Risk",
      body_md:
        "1. 目标：准备开源模型安全红蓝辩论反方质询。\n2. 步骤：推演开放权重后可能导致恶意微调成本下降。\n3. 现象与预期：队友指责这是滑坡谬误，我希望确认区分边界。\n4. 最小复现：如果给出每一步的条件概率与已有实证案例，是否就不属于滑坡谬误？",
      tags: ["qa", "logic", "fallacy", "debate"],
      repro_lines: {
        goal: "Audit red-team argument in open-weights safety debate",
        command_or_step: "Chain 3 causal steps from open weights to lower misuse cost",
        observed_vs_expected: "Flagged as slippery slope; need clear demarcation criteria",
        minimal_repro: "Whether supplying step-by-step mechanisms and evidence avoids the fallacy",
      },
      likes: ["mentor_lin"],
      comments: [
        {
          id: "cmt_seed_05",
          author_id: "mentor_lin",
          author_name: "林博士 / Dr. Lin",
          author_role: "mentor",
          body: "关键看链条每一步是否给出了因果机制与可核验证据：跳过中间概率直接宣称必然灾难才是滑坡谬误；逐环量化边界条件则是严谨的二阶分析。",
          mentor_verified: true,
          created_at: "2026-12-22T19:00:00.000Z",
        },
      ],
      mentor_verified: true,
      created_at: "2026-12-22T18:30:00.000Z",
      updated_at: "2026-12-22T19:00:00.000Z",
    },
  ];
}

// ==================== Community Hub Service ====================

export class CommunityHubService {
  private readonly squadsFile: string;
  private readonly postsFile: string;
  private readonly catalogService: CatalogStudioService | null;
  private readonly pb: PocketBaseClient | null;

  private squads: CommunitySquad[];
  private posts: CommunityPost[];

  constructor(cfg: CommunityHubConfig) {
    this.squadsFile = path.join(cfg.storageDir, "community-squads.json");
    this.postsFile = path.join(cfg.storageDir, "community-posts.json");
    this.catalogService = cfg.catalogService ?? null;
    this.pb = cfg.pb ?? null;

    if (fs.existsSync(this.squadsFile)) {
      this.squads = safeReadJson<CommunitySquad[]>(this.squadsFile, buildSeedSquads());
    } else {
      this.squads = buildSeedSquads();
      this.persistSquads();
    }

    if (fs.existsSync(this.postsFile)) {
      this.posts = safeReadJson<CommunityPost[]>(this.postsFile, buildSeedPosts());
    } else {
      this.posts = buildSeedPosts();
      this.persistPosts();
    }
  }

  private persistSquads(): void {
    atomicWriteJson(this.squadsFile, this.squads);
  }

  private persistPosts(): void {
    atomicWriteJson(this.postsFile, this.posts);
  }

  private async syncSquadToPb(squad: CommunitySquad): Promise<void> {
    if (!this.pb) return;
    try {
      const payload = {
        squad_id: squad.id,
        title_zh: squad.title_zh,
        title_en: squad.title_en,
        pillar_type: squad.pillar_type,
        department_id: squad.department_id,
        target_course_ids_json: squad.target_course_ids,
        duration_days: squad.duration_days,
        goal_zh: squad.goal_zh,
        goal_en: squad.goal_en,
        creator_id: squad.creator_id,
        creator_name: squad.creator_name,
        members_json: squad.members,
        checkins_json: squad.checkins,
        status: squad.status,
        updated_at: squad.updated_at,
      };
      const existing = await this.pb.listRecords<{ id: string }>("community_squads", {
        filter: `squad_id = "${escapePbFilter(squad.id)}"`,
        perPage: 1,
      });
      if (existing[0]) {
        await this.pb.updateRecord("community_squads", existing[0].id, payload);
      } else {
        await this.pb.createRecord("community_squads", payload);
      }
    } catch {
      // Local atomic JSON already persisted
    }
  }

  private async syncPostToPb(post: CommunityPost): Promise<void> {
    if (!this.pb) return;
    try {
      const payload = {
        post_id: post.id,
        post_type: post.post_type,
        author_id: post.author_id,
        author_name: post.author_name,
        author_role: post.author_role,
        pillar_type: post.pillar_type,
        department_id: post.department_id,
        course_id: post.course_id || "",
        squad_id: post.squad_id || "",
        title_zh: post.title_zh,
        title_en: post.title_en,
        body_md: post.body_md,
        tags_json: post.tags,
        license: post.license || "",
        dco_signed: Boolean(post.dco_signed),
        repro_lines_json: post.repro_lines || null,
        likes_json: post.likes,
        comments_json: post.comments,
        mentor_verified: post.mentor_verified,
        updated_at: post.updated_at,
      };
      const existing = await this.pb.listRecords<{ id: string }>("community_posts", {
        filter: `post_id = "${escapePbFilter(post.id)}"`,
        perPage: 1,
      });
      if (existing[0]) {
        await this.pb.updateRecord("community_posts", existing[0].id, payload);
      } else {
        await this.pb.createRecord("community_posts", payload);
      }
    } catch {
      // Local atomic JSON already persisted
    }
  }

  public listSquads(filters: { pillar?: string; department?: string; q?: string }): {
    total: number;
    items: CommunitySquad[];
  } {
    const pillar = filters.pillar && filters.pillar !== "all" ? filters.pillar.trim() : "";
    const dept = filters.department && filters.department !== "all" ? filters.department.trim() : "";
    const q = String(filters.q || "").trim().toLowerCase();

    const items = this.squads.filter((s) => {
      if (pillar && s.pillar_type !== pillar) return false;
      if (dept && s.department_id !== dept) return false;
      if (q) {
        const text = `${s.title_zh} ${s.title_en} ${s.goal_zh} ${s.goal_en} ${s.target_course_ids.join(" ")}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });

    return { total: items.length, items };
  }

  public async createSquad(user: PbUser, body: Record<string, unknown>): Promise<CommunitySquad> {
    const titleZh = String(body.title_zh || "").trim();
    if (titleZh.length < 2) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "组队学习营中文标题（title_zh）必填且至少 2 个字符");
    }
    const pillarRaw = String(body.pillar_type || "lab_practicum").trim();
    if (!VALID_PILLAR_IDS.has(pillarRaw)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", `非法课型 pillar_type: ${pillarRaw}`);
    }
    const deptRaw = String(body.department_id || "DEPT-01").trim();
    if (!VALID_DEPARTMENT_IDS.has(deptRaw)) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", `非法院系 department_id: ${deptRaw}`);
    }

    const durationDays = Math.max(
      1,
      Math.min(180, Math.round(Number(body.duration_days || 7) || 7)),
    );
    const targetCourseIds = Array.isArray(body.target_course_ids)
      ? Array.from(new Set(body.target_course_ids.map((x) => String(x || "").trim()).filter(Boolean)))
      : [];

    const now = new Date().toISOString();
    const squad: CommunitySquad = {
      id: `squad_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
      title_zh: titleZh,
      title_en:
        typeof body.title_en === "string" && body.title_en.trim()
          ? body.title_en.trim()
          : `Study Squad: ${titleZh}`,
      pillar_type: pillarRaw as PillarType,
      department_id: deptRaw as DepartmentId,
      target_course_ids: targetCourseIds,
      duration_days: durationDays,
      goal_zh: String(body.goal_zh || "").trim() || `围绕 ${titleZh} 完成 ${durationDays} 天公开共学与实践打卡。`,
      goal_en:
        String(body.goal_en || "").trim() ||
        `Complete ${durationDays} days of public study check-ins and hands-on verification.`,
      creator_id: user.id,
      creator_name: user.name || user.id,
      members: [
        {
          user_id: user.id,
          name: user.name || user.id,
          role: user.role,
          joined_at: now,
        },
      ],
      checkins: [],
      status: "recruiting",
      created_at: now,
      updated_at: now,
    };

    this.squads.unshift(squad);
    this.persistSquads();
    await this.syncSquadToPb(squad);
    return squad;
  }

  public async joinSquad(
    user: PbUser,
    squadId: string,
  ): Promise<{ squad: CommunitySquad; joined: boolean }> {
    const idx = this.squads.findIndex((s) => s.id === squadId);
    if (idx < 0) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到学习营: ${squadId}`);
    }
    const squad = this.squads[idx];
    if (squad.members.some((m) => m.user_id === user.id)) {
      return { squad, joined: false };
    }
    const now = new Date().toISOString();
    squad.members.push({
      user_id: user.id,
      name: user.name || user.id,
      role: user.role,
      joined_at: now,
    });
    if (squad.status === "recruiting" && squad.members.length >= 2) {
      squad.status = "active";
    }
    squad.updated_at = now;
    this.persistSquads();
    await this.syncSquadToPb(squad);
    return { squad, joined: true };
  }

  public async checkinSquad(
    user: PbUser,
    squadId: string,
    body: Record<string, unknown>,
  ): Promise<{ squad: CommunitySquad; checkin: SquadCheckin }> {
    const idx = this.squads.findIndex((s) => s.id === squadId);
    if (idx < 0) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到学习营: ${squadId}`);
    }
    const dayNo = Math.round(Number(body.day_no || 0));
    if (!Number.isFinite(dayNo) || dayNo < 1 || dayNo > 365) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "打卡天数 day_no 必须为 1 至 365 的正整数");
    }
    const note = String(body.note || "").trim();
    if (note.length < 4) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "打卡内容 note 必填且至少 4 个字符");
    }
    const artifactUrl =
      typeof body.artifact_url === "string" && body.artifact_url.trim()
        ? body.artifact_url.trim()
        : undefined;
    if (artifactUrl && !/^https:\/\/[^\s"']+$/.test(artifactUrl) && !artifactUrl.startsWith("/api/")) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "artifact_url 必须为合法 https:// 链接或站内资源路径");
    }

    const squad = this.squads[idx];
    const now = new Date().toISOString();
    if (!squad.members.some((m) => m.user_id === user.id)) {
      squad.members.push({
        user_id: user.id,
        name: user.name || user.id,
        role: user.role,
        joined_at: now,
      });
    }

    const checkin: SquadCheckin = {
      id: `chk_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
      user_id: user.id,
      name: user.name || user.id,
      day_no: dayNo,
      note,
      ...(artifactUrl ? { artifact_url: artifactUrl } : {}),
      ...(typeof body.course_id === "string" && body.course_id.trim()
        ? { course_id: body.course_id.trim() }
        : {}),
      created_at: now,
    };

    squad.checkins.unshift(checkin);
    squad.status = "active";
    squad.updated_at = now;
    this.persistSquads();
    await this.syncSquadToPb(squad);
    return { squad, checkin };
  }

  public listPosts(filters: { type?: string; pillar?: string; q?: string }): {
    total: number;
    items: CommunityPost[];
    qa_repro_guidance: typeof QA_FOUR_LINE_GUIDANCE;
  } {
    const type = filters.type && filters.type !== "all" ? filters.type.trim() : "";
    const pillar = filters.pillar && filters.pillar !== "all" ? filters.pillar.trim() : "";
    const q = String(filters.q || "").trim().toLowerCase();

    const items = this.posts.filter((p) => {
      if (type && p.post_type !== type) return false;
      if (pillar && p.pillar_type !== pillar) return false;
      if (q) {
        const text = `${p.title_zh} ${p.title_en} ${p.body_md} ${p.tags.join(" ")} ${p.course_id || ""}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });

    return {
      total: items.length,
      items,
      qa_repro_guidance: QA_FOUR_LINE_GUIDANCE,
    };
  }

  public async createPost(
    user: PbUser,
    body: Record<string, unknown>,
  ): Promise<{ post: CommunityPost; qa_repro_guidance?: typeof QA_FOUR_LINE_GUIDANCE }> {
    const rawType = String(body.post_type || body.type || "checkin_note").trim();
    if (rawType !== "checkin_note" && rawType !== "extra_chapter_pr" && rawType !== "qa_help") {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        `非法帖子类型: ${rawType}（仅支持 checkin_note / extra_chapter_pr / qa_help）`,
      );
    }
    const postType: CommunityPostType = rawType;

    const titleZh = String(body.title_zh || body.title || "").trim();
    if (titleZh.length < 3) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "帖子标题（title_zh）必填且至少 3 个字符");
    }
    const bodyMd = String(body.body_md || body.body || "").trim();
    if (bodyMd.length < 8) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "帖子正文（body_md）必填且至少 8 个字符");
    }

    const pillarRaw = String(body.pillar_type || "knowledge_frontier").trim();
    const pillarType: PillarType = VALID_PILLAR_IDS.has(pillarRaw)
      ? (pillarRaw as PillarType)
      : "knowledge_frontier";

    const deptRaw = String(body.department_id || "DEPT-01").trim();
    const departmentId: DepartmentId = VALID_DEPARTMENT_IDS.has(deptRaw)
      ? (deptRaw as DepartmentId)
      : "DEPT-01";

    let license: string | undefined;
    let dcoSigned: boolean | undefined;

    if (postType === "extra_chapter_pr") {
      license = String(body.license || "").trim();
      dcoSigned = body.dco_signed === true;
      if (!dcoSigned) {
        throw new TutorHttpError(
          400,
          "VALIDATION_ERROR",
          "Extra-Chapter 开源共创提案必须签署 DCO 声明（dco_signed: true）",
        );
      }
      if (!ALLOWED_GREEN_LICENSES.has(license) || RESTRICTED_LICENSE_PATTERN.test(license)) {
        throw new TutorHttpError(
          400,
          "VALIDATION_ERROR",
          `Extra-Chapter 共创提案许可 ${license || "(空)"} 不在双绿 SPDX 白名单内`,
        );
      }
      if (RESTRICTED_LICENSE_PATTERN.test(bodyMd)) {
        throw new TutorHttpError(
          400,
          "VALIDATION_ERROR",
          "Extra-Chapter 正文命中受限开源协议（CC BY-NC / GPL / AGPL / CC BY-ND），请改用宽松开源或外链",
        );
      }
    }

    const reproRaw = body.repro_lines && typeof body.repro_lines === "object"
      ? (body.repro_lines as Record<string, unknown>)
      : null;

    const now = new Date().toISOString();
    const post: CommunityPost = {
      id: `post_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
      post_type: postType,
      author_id: user.id,
      author_name: user.name || user.id,
      author_role: user.role,
      pillar_type: pillarType,
      department_id: departmentId,
      ...(typeof body.course_id === "string" && body.course_id.trim()
        ? { course_id: body.course_id.trim() }
        : {}),
      ...(typeof body.squad_id === "string" && body.squad_id.trim()
        ? { squad_id: body.squad_id.trim() }
        : {}),
      title_zh: titleZh,
      title_en:
        typeof body.title_en === "string" && body.title_en.trim()
          ? body.title_en.trim()
          : titleZh,
      body_md: bodyMd,
      tags: Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : [postType, pillarType],
      ...(license ? { license } : {}),
      ...(dcoSigned !== undefined ? { dco_signed: dcoSigned } : {}),
      ...(reproRaw
        ? {
            repro_lines: {
              goal: typeof reproRaw.goal === "string" ? reproRaw.goal.trim() : undefined,
              command_or_step:
                typeof reproRaw.command_or_step === "string" ? reproRaw.command_or_step.trim() : undefined,
              observed_vs_expected:
                typeof reproRaw.observed_vs_expected === "string"
                  ? reproRaw.observed_vs_expected.trim()
                  : undefined,
              minimal_repro:
                typeof reproRaw.minimal_repro === "string" ? reproRaw.minimal_repro.trim() : undefined,
            },
          }
        : {}),
      likes: [],
      comments: [],
      mentor_verified: false,
      created_at: now,
      updated_at: now,
    };

    this.posts.unshift(post);
    this.persistPosts();
    await this.syncPostToPb(post);

    return {
      post,
      ...(postType === "qa_help" ? { qa_repro_guidance: QA_FOUR_LINE_GUIDANCE } : {}),
    };
  }

  public async likePost(
    user: PbUser,
    postId: string,
  ): Promise<{ post: CommunityPost; liked: boolean; like_count: number }> {
    const idx = this.posts.findIndex((p) => p.id === postId);
    if (idx < 0) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到社区帖子: ${postId}`);
    }
    const post = this.posts[idx];
    const existingIdx = post.likes.indexOf(user.id);
    let liked = false;
    if (existingIdx >= 0) {
      post.likes.splice(existingIdx, 1);
      liked = false;
    } else {
      post.likes.push(user.id);
      liked = true;
    }
    post.updated_at = new Date().toISOString();
    this.persistPosts();
    await this.syncPostToPb(post);
    return { post, liked, like_count: post.likes.length };
  }

  public async commentPost(
    user: PbUser,
    postId: string,
    body: Record<string, unknown>,
  ): Promise<{ post: CommunityPost; comment: CommunityComment }> {
    const idx = this.posts.findIndex((p) => p.id === postId);
    if (idx < 0) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到社区帖子: ${postId}`);
    }
    const text = String(body.body || body.text || "").trim();
    if (text.length < 2) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "评论内容 body 必填且至少 2 个字符");
    }

    const mentorVerified = isMentorOrAdmin(user) && body.mentor_verified === true;
    const now = new Date().toISOString();
    const comment: CommunityComment = {
      id: `cmt_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
      author_id: user.id,
      author_name: user.name || user.id,
      author_role: user.role,
      body: text,
      mentor_verified: mentorVerified,
      created_at: now,
    };

    const post = this.posts[idx];
    post.comments.push(comment);
    if (mentorVerified) {
      post.mentor_verified = true;
    }
    post.updated_at = now;
    this.persistPosts();
    await this.syncPostToPb(post);
    return { post, comment };
  }

  public getLeaderboard(): CommunityLeaderboardResponse {
    const acc = new Map<
      string,
      {
        user_id: string;
        name: string;
        role: string;
        checkins: number;
        notes: number;
        extra_chapters: number;
        helpful_answers: number;
        uploaded_courses: number;
        hasMentorVerified: boolean;
      }
    >();

    const touch = (userId: string, name: string, role: string) => {
      let cur = acc.get(userId);
      if (!cur) {
        cur = {
          user_id: userId,
          name: name || userId,
          role: role || "adult",
          checkins: 0,
          notes: 0,
          extra_chapters: 0,
          helpful_answers: 0,
          uploaded_courses: 0,
          hasMentorVerified: false,
        };
        acc.set(userId, cur);
      } else if (!cur.name && name) {
        cur.name = name;
      }
      return cur;
    };

    let totalCheckins = 0;
    for (const squad of this.squads) {
      for (const m of squad.members) {
        touch(m.user_id, m.name, m.role);
      }
      for (const chk of squad.checkins) {
        totalCheckins += 1;
        const entry = touch(chk.user_id, chk.name, "adult");
        entry.checkins += 1;
      }
    }

    let totalExtraChapters = 0;
    for (const post of this.posts) {
      const author = touch(post.author_id, post.author_name, post.author_role);
      if (post.post_type === "checkin_note") {
        author.notes += 1;
      } else if (post.post_type === "extra_chapter_pr") {
        author.extra_chapters += 1;
        totalExtraChapters += 1;
        if (post.mentor_verified) {
          author.hasMentorVerified = true;
        }
      }
      for (const cmt of post.comments) {
        const commenter = touch(cmt.author_id, cmt.author_name, cmt.author_role);
        if (cmt.author_id !== post.author_id || cmt.mentor_verified) {
          commenter.helpful_answers += 1;
        }
        if (cmt.mentor_verified) {
          commenter.hasMentorVerified = true;
        }
      }
    }

    if (this.catalogService) {
      const publishedByAuthor = this.catalogService.getPublishedCourseCountByAuthor();
      for (const [authorId, count] of publishedByAuthor.entries()) {
        const entry = touch(authorId, authorId, "adult");
        entry.uploaded_courses += count;
      }
    }

    const contributors: CommunityContributorStat[] = Array.from(acc.values())
      .map((c) => {
        const points =
          c.checkins * 10 +
          c.notes * 15 +
          c.extra_chapters * 40 +
          c.helpful_answers * 20 +
          c.uploaded_courses * 50;
        const badges: CommunityBadge[] = [];
        if (c.checkins >= 1) {
          badges.push({ id: "active_checkin", label_zh: "组队打卡手", label_en: "Squad Check-In" });
        }
        if (c.extra_chapters >= 1) {
          badges.push({ id: "oss_co_creator", label_zh: "开源共创者", label_en: "OSS Co-Creator" });
        }
        if (c.helpful_answers >= 1) {
          badges.push({ id: "peer_helper", label_zh: "复现互助者", label_en: "Repro Helper" });
        }
        if (c.uploaded_courses >= 1) {
          badges.push({ id: "course_author", label_zh: "认证课作者", label_en: "Published Author" });
        }
        if (c.hasMentorVerified) {
          badges.push({ id: "mentor_verified", label_zh: "导师核验", label_en: "Mentor Verified" });
        }
        return {
          user_id: c.user_id,
          name: c.name,
          role: c.role,
          checkins: c.checkins,
          notes: c.notes,
          extra_chapters: c.extra_chapters,
          helpful_answers: c.helpful_answers,
          uploaded_courses: c.uploaded_courses,
          points,
          badges,
        };
      })
      .sort((a, b) => b.points - a.points || a.user_id.localeCompare(b.user_id));

    return {
      contributors,
      stats: {
        total_squads: this.squads.length,
        total_posts: this.posts.length,
        total_checkins: totalCheckins,
        total_extra_chapters: totalExtraChapters,
      },
    };
  }
}

// ==================== HTTP Route Dispatcher ====================

export async function handleCommunityHubRoute(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  url: URL,
  service: CommunityHubService,
  readJson: () => Promise<Record<string, unknown>>,
  resolveUser: (body: Record<string, unknown>) => Promise<PbUser>,
): Promise<boolean> {
  const stripped = pathname.replace(/^\/(?:api|v1)\/tutor/, "");

  // 1. GET /community/squads
  if (req.method === "GET" && stripped === "/community/squads") {
    const out = service.listSquads({
      pillar: url.searchParams.get("pillar") || undefined,
      department: url.searchParams.get("department") || undefined,
      q: url.searchParams.get("q") || undefined,
    });
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 2. POST /community/squads
  if (req.method === "POST" && stripped === "/community/squads") {
    const body = await readJson();
    const user = await resolveUser(body);
    const squad = await service.createSquad(user, body);
    sendJsonResponse(res, 200, { squad });
    return true;
  }

  // 3. POST /community/squads/:id/join
  const joinMatch = /^\/community\/squads\/([^/]+)\/join$/.exec(stripped);
  if (req.method === "POST" && joinMatch) {
    const body = await readJson();
    const user = await resolveUser(body);
    const out = await service.joinSquad(user, decodeURIComponent(joinMatch[1]));
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 4. POST /community/squads/:id/checkin
  const checkinMatch = /^\/community\/squads\/([^/]+)\/checkin$/.exec(stripped);
  if (req.method === "POST" && checkinMatch) {
    const body = await readJson();
    const user = await resolveUser(body);
    const out = await service.checkinSquad(user, decodeURIComponent(checkinMatch[1]), body);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 5. GET /community/posts
  if (req.method === "GET" && stripped === "/community/posts") {
    const out = service.listPosts({
      type: url.searchParams.get("type") || undefined,
      pillar: url.searchParams.get("pillar") || undefined,
      q: url.searchParams.get("q") || undefined,
    });
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 6. POST /community/posts
  if (req.method === "POST" && stripped === "/community/posts") {
    const body = await readJson();
    const user = await resolveUser(body);
    const out = await service.createPost(user, body);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 7. POST /community/posts/:id/like
  const likeMatch = /^\/community\/posts\/([^/]+)\/like$/.exec(stripped);
  if (req.method === "POST" && likeMatch) {
    const body = await readJson();
    const user = await resolveUser(body);
    const out = await service.likePost(user, decodeURIComponent(likeMatch[1]));
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 8. POST /community/posts/:id/comment
  const commentMatch = /^\/community\/posts\/([^/]+)\/comment$/.exec(stripped);
  if (req.method === "POST" && commentMatch) {
    const body = await readJson();
    const user = await resolveUser(body);
    const out = await service.commentPost(user, decodeURIComponent(commentMatch[1]), body);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 9. GET /community/leaderboard
  if (req.method === "GET" && stripped === "/community/leaderboard") {
    sendJsonResponse(res, 200, service.getLeaderboard());
    return true;
  }

  return false;
}
