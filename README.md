# 源点少年 · 少年创业者工作台

9–15 岁孩子的项目工作台，和 Arkhe-OS（`~/arkhe-os`）完全独立：独立仓库、独立服务、独立数据库，零接口。

计划：`docs/plan.md`（v4 定稿）。

| 目录 | 负责 |
|---|---|
| `contracts/` | Gemini-Neon（其他人只读，改动经 Carbon） |
| `server/` `tutor/` `e2e/` | Gemini-Neon |
| `web/` `design/` | Minimax-M4 |
| `content/` | DeepSeek Flash 初稿，Opus5.5 审结构 |
| `docs/` | Carbon、Opus5.5 |

并行开发各用独立 git worktree，分支 `d0/<角色>`，由 Carbon 合并到 `main`。
