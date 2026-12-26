# Third-Party Notices and License Firewall Ledger

Audit Date: 2026-12-23
Repository Dual-Green License: `MIT` (software, interactive labs, eval harnesses, schemas) + `CC-BY-4.0` (original curriculum prose, case studies, dilemmas, diagrams).

All upstream projects listed in Sections 1 through 9 below were verified live on 2026-12-23 against official repositories, `LICENSE*` files, README notices, OpenStax CMS API, Saylor Academy course pages, and the University of Minnesota Open Textbook Library (UMN OTL) API.

Only verified commercial-permissive ("Green") upstream sources may be adapted into this repository, subject to their attribution requirements. Section 10 documents ShareAlike ("Yellow") isolation boundaries, and Section 11 enforces our strict External-Link-Only Firewall for restricted ("Red") sources.

---

## 1. AI Tutoring and Interactive Classroom Architecture

| Project | Canonical URL | Verified SPDX License | Attribution & Scope in ArkheCamp |
| :--- | :--- | :--- | :--- |
| `HKUDS/DeepTutor` | https://github.com/HKUDS/DeepTutor | `Apache-2.0` | Inspiration for Dual-Loop analysis/solve tutoring workflows and multi-resolution lifelong learner memory concepts (`learner_memory`). Retain Apache-2.0 notice where adapted. |
| `THU-MAIC/OpenMAIC` | https://github.com/THU-MAIC/OpenMAIC | `MIT` | Inspiration for multi-agent interactive classroom choreography, role separation, and scene playback concepts (`classroom_sessions`). Copyright THU-MAIC / THUNLP contributors. |

---

## 2. Microsoft Open Curricula (7 Verified MIT Repositories)

Copyright (c) Microsoft Corporation. All seven repositories below are verified pure `MIT` and commercial-permissive:

| Repository | Canonical URL | Verified SPDX License | Usage Scope |
| :--- | :--- | :--- | :--- |
| `microsoft/generative-ai-for-beginners` | https://github.com/microsoft/generative-ai-for-beginners | `MIT` | Core GenAI, RAG, SLM, and security lab framing |
| `microsoft/ML-For-Beginners` | https://github.com/microsoft/ML-For-Beginners | `MIT` | Classical ML intuition and exercise structure |
| `microsoft/ai-agents-for-beginners` | https://github.com/microsoft/ai-agents-for-beginners | `MIT` | Agentic RAG, multi-agent, context engineering, memory, and agent security |
| `microsoft/AI-For-Beginners` | https://github.com/microsoft/AI-For-Beginners | `MIT` | Neural networks, CV, NLP, and AI fundamentals |
| `microsoft/Data-Science-For-Beginners` | https://github.com/microsoft/Data-Science-For-Beginners | `MIT` | Data ethics, statistics, cleaning, and visualization |
| `microsoft/mcp-for-beginners` | https://github.com/microsoft/mcp-for-beginners | `MIT` | Model Context Protocol (MCP) server labs, security, and context routing |
| `microsoft/edgeai-for-beginners` | https://github.com/microsoft/edgeai-for-beginners | `MIT` | Quantization, on-device inference, and edge AI agent modules |

---

## 3. Hugging Face Open Courses and Projects (10 Verified Green Repositories)

| Repository | Canonical URL | Verified SPDX License | Attribution & Notes |
| :--- | :--- | :--- | :--- |
| `huggingface/course` | https://github.com/huggingface/course | `Apache-2.0` | Canonical 12-chapter LLM/Transformers course (backing `hf.co/learn/llm-course`) |
| `huggingface/agents-course` | https://github.com/huggingface/agents-course | `Apache-2.0` | Agent architecture, tool use, and evaluation units |
| `huggingface/smol-course` | https://github.com/huggingface/smol-course | `Apache-2.0` | Post-training SLMs (SFT, evals, DPO/ORPO, PEFT) |
| `huggingface/training-agents-course` | https://github.com/huggingface/training-agents-course | `Apache-2.0` | Post-training LMs as agents (SFT on traces, GRPO, real agent harnesses) |
| `huggingface/mcp-course` | https://github.com/huggingface/mcp-course | `Apache-2.0` | Hands-on MCP client and server projects |
| `huggingface/deep-rl-class` | https://github.com/huggingface/deep-rl-class | `Apache-2.0` | Reinforcement learning foundations through PPO and multi-agent RL |
| `huggingface/diffusion-models-class` | https://github.com/huggingface/diffusion-models-class | `Apache-2.0` | Diffusion models and controllable image generation |
| `huggingface/computer-vision-course` | https://github.com/huggingface/computer-vision-course | `MIT` | Copyright Johannes Kolbe & Hugging Face contributors; CNNs, ViTs, multimodal vision |
| `huggingface/open-r1` | https://github.com/huggingface/open-r1 | `Apache-2.0` | Open reproduction of RLVR and GRPO reasoning training |
| `huggingface/lerobot` | https://github.com/huggingface/lerobot | `Apache-2.0` | PyTorch robotics and embodied AI simulation policies |

Note: `huggingface/context-course` and `huggingface/robotics-course` lacked a root `LICENSE` file as of 2026-12-23 and are strictly isolated in Section 11 (External-Link-Only).

---

## 4. Andrej Karpathy Zero-to-Hero Stack (7 Verified MIT Repositories)

Copyright (c) Andrej Karpathy. All seven repositories below are verified `MIT`:

| Repository | Canonical URL | Verified SPDX License | Usage Scope |
| :--- | :--- | :--- | :--- |
| `karpathy/micrograd` | https://github.com/karpathy/micrograd | `MIT` | Scalar autograd and backpropagation from scratch |
| `karpathy/makemore` | https://github.com/karpathy/makemore | `MIT` | Character-level language modeling and activation diagnostics |
| `karpathy/minbpe` | https://github.com/karpathy/minbpe | `MIT` | Minimal regex-aware BPE tokenizer training and inference |
| `karpathy/nanoGPT` | https://github.com/karpathy/nanoGPT | `MIT` | Minimal GPT pretraining architecture in PyTorch |
| `karpathy/nanochat` | https://github.com/karpathy/nanochat | `MIT` | End-to-end tokenizer, pretraining, SFT, RL, eval, and serving pipeline |
| `karpathy/llm.c` | https://github.com/karpathy/llm.c | `MIT` | Low-level C/CUDA LLM training kernels |
| `karpathy/nn-zero-to-hero` | https://github.com/karpathy/nn-zero-to-hero | `MIT` | Master zero-to-hero lecture notebooks |

---

## 5. Sebastian Raschka From-Scratch Code Repositories (Code/Notebooks Only)

Copyright (c) Sebastian Raschka. Only repository code and notebooks under the verified licenses below are Green; copyrighted Manning printed book prose is never reproduced.

| Repository | Canonical URL | Verified SPDX License | Usage Scope |
| :--- | :--- | :--- | :--- |
| `rasbt/LLMs-from-scratch` | https://github.com/rasbt/LLMs-from-scratch | `Apache-2.0` | Verified in `LICENSE.txt`; GPT/Llama/Qwen architecture and training code only |
| `rasbt/reasoning-from-scratch` | https://github.com/rasbt/reasoning-from-scratch | `Apache-2.0` | Deterministic verifiers, inference-time scaling, RLVR/GRPO, and distillation code |
| `rasbt/mini-coding-agent` | https://github.com/rasbt/mini-coding-agent | `Apache-2.0` | Minimal Python coding-agent harness patterns |
| `rasbt/machine-learning-book` | https://github.com/rasbt/machine-learning-book | `MIT` | Classical ML and PyTorch code examples only |

---

## 6. Stanford CS336 and Harvard CS249r (Strictly Verified Green Subsets Only)

### Stanford CS336 (Copyright Stanford University)

| Repository | Canonical URL | Verified SPDX License | Scope Restriction |
| :--- | :--- | :--- | :--- |
| `stanford-cs336/assignment1-basics` | https://github.com/stanford-cs336/assignment1-basics | `MIT` | BPE, Transformer, AdamW, and training loop |
| `stanford-cs336/assignment2-systems` | https://github.com/stanford-cs336/assignment2-systems | `MIT` | Triton FlashAttention-2 and distributed training systems |
| `stanford-cs336/assignment3-scaling` | https://github.com/stanford-cs336/assignment3-scaling | `MIT` | Chinchilla scaling laws |
| `stanford-cs336/assignment4-data` | https://github.com/stanford-cs336/assignment4-data | `MIT` | Web data filtering, MinHash LSH deduplication, and PII hygiene |
| `stanford-cs336/spring2025-lectures` | https://github.com/stanford-cs336/spring2025-lectures | `MIT` | Executable lecture scripts and kernels |

Note: `stanford-cs336/lectures` and `stanford-cs336/assignment5-alignment` had no `LICENSE` file as of 2026-12-23 and remain External-Link-Only (Section 11).

### Harvard CS249r (`harvard-edge/cs249r_book`, Strictly Sub-Components ONLY)

| Sub-Component | Canonical URL | Verified SPDX License | Scope Restriction |
| :--- | :--- | :--- | :--- |
| `tinytorch/` ONLY | https://github.com/harvard-edge/cs249r_book/tree/main/tinytorch | `MIT` | Build-your-own deep learning engine sub-package only |
| `mlsysim/` ONLY | https://github.com/harvard-edge/cs249r_book/tree/main/mlsysim | `Apache-2.0` | ML system roofline and energy simulator sub-package only |

CRITICAL BOUNDARY: Do NOT copy or adapt `books/` (`CC BY-NC-ND 4.0`), `labs/` or `slides/` (`CC BY-NC-SA 4.0`), or `staffml` (`AGPL-3.0` / `CC BY-NC 4.0`) from `harvard-edge/cs249r_book`.

---

## 7. Datawhale (Strictly 8 Verified Commercial-Permissive Green Repositories)

Only the eight Datawhale repositories below passed full file-plus-README license verification with zero `NC` or `SA` conflict:

| Repository | Canonical URL | Verified SPDX License | Attribution & Scope |
| :--- | :--- | :--- | :--- |
| `datawhalechina/self-llm` | https://github.com/datawhalechina/self-llm | `Apache-2.0` | Open LLM deployment and fine-tuning guides across GPUs/NPUs/MLX |
| `datawhalechina/Agent-Learning-Hub` | https://github.com/datawhalechina/Agent-Learning-Hub | `MIT` | Copyright jjyaoao & Datawhale contributors; AI Agent and harness engineering roadmap |
| `datawhalechina/every-embodied` | https://github.com/datawhalechina/every-embodied | `CC-BY-4.0` | Formerly `ai-hardware-robotics`; embodied AI and robotics tutorials (cite Datawhale + CC BY 4.0 + note edits) |
| `datawhalechina/agentic-rl-lab` | https://github.com/datawhalechina/agentic-rl-lab | `Apache-2.0` | Reproducible GRPO, DAPO, GSPO, and tool-use RL experiments |
| `datawhalechina/machine-learning-toy-code` | https://github.com/datawhalechina/machine-learning-toy-code | `MIT` | Copyright johnjim0816; from-scratch NumPy classical ML implementations |
| `datawhalechina/hugging-infra` | https://github.com/datawhalechina/hugging-infra | `CC-BY-4.0` (text) + `Apache-2.0` (code) | Dual-Green PyTorch/Triton/CUDA and LLM systems curriculum |
| `datawhalechina/joyrl` | https://github.com/datawhalechina/joyrl | `MIT` | Copyright Tianshou & JoyRL contributors; PyTorch RL code library only (excludes unlicensed `joyrl-book`) |
| `datawhalechina/hello-rocm` | https://github.com/datawhalechina/hello-rocm | `MIT` | AMD ROCm/HIP/Triton kernel tutorials |

All other Datawhale flagship textbooks (`hello-agents`, `happy-llm`, `pumpkin-book`, `all-in-rag`, `diy-llm`, `tiny-universe`, `zero-to-sglang`, etc.) and conflict repositories (`fun-rec`, `agentic-ai`, `easy-langent`, `easy-vecdb`, `llms-from-scratch-cn`, `so-large-lm`) are strictly External-Link-Only (Section 11).

---

## 8. Additional Verified Green Frontier Tooling and Open Courses

| Project | Canonical URL | Verified SPDX License | Attribution & Usage |
| :--- | :--- | :--- | :--- |
| `openai/openai-cookbook` | https://github.com/openai/openai-cookbook | `MIT` | Copyright OpenAI; reasoning, evals, and agent recipes |
| `anthropics/claude-cookbooks` | https://github.com/anthropics/claude-cookbooks | `MIT` | Copyright Anthropic; tool use, evals, and agent workflows (distinct from NC `anthropics/courses`) |
| `GokuMohandas/Made-With-ML` | https://github.com/GokuMohandas/Made-With-ML | `MIT` | Production MLOps design, testing, and serving |
| `mlabonne/llm-course` | https://github.com/mlabonne/llm-course | `Apache-2.0` | LLM fundamentals, scientist, and engineer study roadmap |
| `modelcontextprotocol/modelcontextprotocol` | https://github.com/modelcontextprotocol/modelcontextprotocol | `Apache-2.0` / `CC-BY-4.0` | MCP specification and documentation |
| `UKGovernmentBEIS/inspect_ai` | https://github.com/UKGovernmentBEIS/inspect_ai | `MIT` | Copyright UK AI Security Institute; agent evaluation and red-teaming framework |
| `SWE-bench/SWE-bench` | https://github.com/SWE-bench/SWE-bench | `MIT` | Software engineering agent evaluation methodology |
| `confident-ai/deepeval` | https://github.com/confident-ai/deepeval | `Apache-2.0` | LLM and RAG evaluation framework |
| `vibrantlabsai/ragas` | https://github.com/vibrantlabsai/ragas | `Apache-2.0` | RAG faithfulness and recall evaluation patterns |
| `TransformerLensOrg/TransformerLens` | https://github.com/TransformerLensOrg/TransformerLens | `MIT` | Mechanistic interpretability probing labs |
| `ARENA-education/arena-slides` | https://github.com/ARENA-education/arena-slides | `MIT` | Interpretability and alignment slide references (distinct from unlicensed `ARENA_materials`) |
| `ggml-org/llama.cpp` | https://github.com/ggml-org/llama.cpp | `MIT` | Local GGUF quantization and CPU/edge inference |
| `ml-explore/mlx-examples` | https://github.com/ml-explore/mlx-examples | `MIT` | Apple Silicon MLX fine-tuning and inference examples |
| `vllm-project/vllm` | https://github.com/vllm-project/vllm | `Apache-2.0` | PagedAttention and continuous batching serving architecture |
| `sgl-project/sglang` | https://github.com/sgl-project/sglang | `Apache-2.0` | RadixAttention and structured generation serving |
| `verl-project/verl` | https://github.com/verl-project/verl | `Apache-2.0` | Distributed RLHF and RLVR post-training framework |
| `OpenRLHF/OpenRLHF` | https://github.com/OpenRLHF/OpenRLHF | `Apache-2.0` | Open RLHF/GRPO post-training architecture |
| `mit-han-lab/tinyml` | https://github.com/mit-han-lab/tinyml | `MIT` | Efficient ML and edge quantization labs |
| `mit-han-lab/omniserve` | https://github.com/mit-han-lab/omniserve | `Apache-2.0` | Long-context and quantized serving techniques |
| `mrdoob/three.js` | https://github.com/mrdoob/three.js | `MIT` | Copyright Three.js authors; Three.js r187 vendored inside standalone offline 3D mini-game (`spark-hearth.html`) |

---

## 9. Verified Commercial-Permissive OER Textbooks (UMN OTL, OpenStax, Saylor Academy)

### 9.1 University of Minnesota Open Textbook Library (8 Verified `CC-BY` Textbooks)

Every textbook below was verified live via the UMN OTL JSON API (`open.umn.edu`) on 2026-12-23 as pure `CC BY` (no `NC`, no `SA`, no `ND`):

| Textbook Title & Author/Publisher | Canonical URL | Verified SPDX License | Curriculum Pillar Usage |
| :--- | :--- | :--- | :--- |
| *Introduction to Logic and Critical Thinking* (Matthew J. Van Cleave, 2016) | https://open.umn.edu/opentextbooks/textbooks/introduction-to-logic-and-critical-thinking | `CC-BY-4.0` | Structured Debate fallacy yellow cards and argumentation rubrics |
| *Principles of Financial Management* (Aurora University, 2026) | https://open.umn.edu/opentextbooks/textbooks/principles-of-financial-management | `CC-BY-4.0` | Core finance, cashflow, and cross-border valuation scaffolding |
| *Data Analytics with Applications in Business* (Aurora University, 2026) | https://open.umn.edu/opentextbooks/textbooks/data-analytics-with-applications-in-business | `CC-BY-4.0` | Business analytics, quantitative decision-making, and Elective E6 |
| *Digital Entrepreneurship: Impact on Business and Society* (Springer Open, 2021) | https://open.umn.edu/opentextbooks/textbooks/digital-entrepreneurship-impact-on-business-and-society | `CC-BY-4.0` | Elective E2 (OPC/SaaS) and digital venture case vignettes |
| *Introducing Marketing* (BCcampus, 2011) | https://open.umn.edu/opentextbooks/textbooks/introducing-marketing | `CC-BY-4.0` | Customer positioning, GTM funnels, and Elective E3 |
| *Electronic Commerce: The Strategic Perspective* (BCcampus, 2014) | https://open.umn.edu/opentextbooks/textbooks/electronic-commerce-the-strategic-perspective | `CC-BY-4.0` | Digital pricing, distribution strategy, and Elective E4 |
| *Intermediate Financial Accounting, Volume 1* (Lyryx, 2016/2021) | https://open.umn.edu/opentextbooks/textbooks/intermediate-financial-accounting-volume-1 | `CC-BY-4.0` | Financial statement and unit-accounting foundations |
| *Collaborative Statistics* (Barbara Illowsky & Susan Dean) | https://open.umn.edu/opentextbooks/textbooks/collaborative-statistics | `CC-BY-4.0` | Probability, sampling bias, and statistical testing |

### 9.2 OpenStax (Strictly 2 Verified Live `CC-BY-4.0` Titles ONLY)

Following OpenStax's 2026-04-22 license transition (`https://openstax.org/blog/openstax-licensing`), virtually all live OpenStax college business, economics, statistics, and psychology textbooks moved to `CC BY-NC-SA 4.0`. Only the two live titles below remain verified `CC-BY-4.0`:

| Title | Canonical URL | Verified SPDX License | Usage Scope |
| :--- | :--- | :--- | :--- |
| *Introduction to Intellectual Property* | https://openstax.org/details/books/introduction-intellectual-property | `CC-BY-4.0` | Extension X4 (IP, copyright, patent, trade secret, and open-source licensing) |
| *Statistics* (High School) | https://openstax.org/details/books/statistics | `CC-BY-4.0` | Elective E6 and youth data literacy |

### 9.3 Saylor Academy (Original Course Outlines & Framing ONLY, `CC-BY-3.0`)

Verified live at `https://www.saylor.org/open-license/`. Only Saylor-authored original course outlines, learning outcome trees, and framing notes for `BUS101`, `BUS202`, `BUS203`, `BUS204`, `BUS205`, `BUS208`, `BUS210`, `CS101`, and `PHIL102` (`https://learn.saylor.org/course/<CODE>`) are licensed under `CC-BY-3.0`.

CRITICAL EXCLUSION: Saylor Academy final exams, question banks (All Rights Reserved), and third-party curated readings inside Saylor units are strictly excluded and never copied.

---

## 10. Yellow Zone (ShareAlike Isolation Policy)

The following works allow commercial use but carry copyleft ShareAlike (`SA`) obligations that cannot be relicensed under `MIT` or `CC-BY-4.0`. ArkheCamp does NOT copy their prose into MIT or CC-BY-4.0 directories; they are referenced via external links or high-level conceptual alignment only:

- UNESCO *AI Competency Framework for Students* & *AI Competency Framework for Teachers* (2024, `CC-BY-SA-3.0-IGO`)
- UMN OTL *Entrepreneurship and Innovation Toolkit* & *Business Plan Development Guide* (Univ. of Saskatchewan OpenPress, `CC-BY-SA`)
- `d2l-ai/d2l-en` prose (`CC-BY-SA-4.0`; sample code is separately Modified `MIT`)
- `datawhalechina/self-dify` (`CC-BY-SA-4.0`)

---

## 11. External-Link-Only Firewall Policy (RED Sources)

The following categories are **strictly prohibited** from being copied, translated, vendored, mirrored, or adapted into this repository because they carry `CC BY-NC*` (NonCommercial), `CC BY-ND*` (NoDerivatives), `GPL`/`AGPL` (strong copyleft), conflicting README-vs-LICENSE terms, missing licenses (All Rights Reserved), or proprietary copyright:

1. **OpenStax 2026 Live Business/Econ/Stats/Psych Editions (`CC BY-NC-SA 4.0` + anti-LLM TOS):** *Entrepreneurship*, *Introduction to Business 2e*, *Principles of Management*, *Principles of Marketing*, *Principles of Finance 2e*, *Principles of Accounting Vol. 1 & 2*, *Principles of Microeconomics 3e*, *Principles of Macroeconomics 3e*, *Organizational Behavior*, *Business Ethics*, *Business Law I Essentials 2e*, *Introductory Statistics 2e*, *Introductory Business Statistics 2e*, *Psychology 2e*, *Introduction to Philosophy*.
2. **Academic & K-12 NC/ND OER:**
   - MIT OpenCourseWare (OCW) & MIT Sloan OCW (`CC BY-NC-SA 4.0`)
   - MIT Sloan Teaching Resources Library / LearningEdge (`CC BY-NC-ND 3.0`)
   - CORE Econ *The Economy 2.0* (`CC BY-NC-ND 4.0`)
   - Stanford d.school *Design Thinking Bootleg* & *Starter Kit* (`CC BY-NC-SA 4.0`)
   - AI4K12 Initiative (`CC BY-NC-SA 4.0`)
   - MIT RAISE / Day of AI (`CC BY-NC-SA 4.0`)
   - UMN OTL NC titles: *Arguing Using Critical Thinking*, *Arguments in Context*, *Strategic Management* (Virginia Tech), *Foundations of Business* (VCU)
3. **Restricted GitHub Repositories (`CC BY-NC*`, `GPL`/`AGPL`, Unlicensed, or License Conflicts):**
   - Datawhale NC-SA textbooks: `hello-agents`, `happy-llm`, `pumpkin-book`, `llm-cookbook`, `easy-vibe`, `vibe-vibe`, `leedl-tutorial`, `easy-rl`, `all-in-rag`, `tiny-universe`, `diy-llm`, `zero-to-sglang`, `self-harness`, `thorough-pytorch`, `math-for-ai`, `joyful-pandas`, `handy-ollama`, `deepagents-in-action`, `how-agentic`, `dive-into-embodied-ai`, `reasoning-kingdom`, `base-llm`, `wow-rag`, `wow-agent`, `hello-mlsys`, `statistical-learning-method-solutions-manual`
   - Datawhale False-Green / Conflict / Unlicensed traps: `fun-rec`, `agentic-ai`, `easy-langent`, `easy-vecdb`, `llms-from-scratch-cn`, `so-large-lm`, `llm-universe`, `agent-skills-with-anthropic`, `joyrl-book`, `hello-gpu`, and `competition-baseline` (`GPL-3.0`)
   - `anthropics/courses` (`CC BY-NC 4.0`)
   - `harvard-edge/cs249r_book` (`books/` `CC BY-NC-ND 4.0`, `labs/` `CC BY-NC-SA 4.0`, `staffml` `AGPL-3.0`)
   - `fastai/fastbook` (`GPL-3.0` code + O'Reilly All Rights Reserved prose)
   - `stanford-cs336/lectures` & `stanford-cs336/assignment5-alignment` (unlicensed)
   - `ARENA-education/ARENA_materials` (unlicensed)
   - `huggingface/context-course` & `huggingface/robotics-course` (unlicensed)
   - `dlsyscourse/public_notebooks` & `rdi-berkeley/llm-agents-mooc` (unlicensed)
4. **Proprietary Programs, Schools, and Reference Works:**
   - Y Combinator Startup School & YC Startup Library, MIT LaunchX, Buildspace, Antler, Entrepreneurs First, MiraclePlus
   - Ad Astra, Astra Nova School (*Conundrums*), Synthesis School / Synthesis Tutor
   - Harvard Business Publishing case PDFs, Stanford Encyclopedia of Philosophy (SEP), WUDC & NSDA official manuals

**Enforcement Rule:** References to RED sources are permitted ONLY as structured `External-Link-Only` entries (`usage_scope: "external_link_only"`) containing a valid canonical `https://` URL and a brief original factual description (`<= 320` characters). Automated CI (`contracts/tools/check_licenses.py`) blocks any PR that violates this firewall.
