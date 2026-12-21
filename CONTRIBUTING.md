# Contributing to ArkheCamp · 源点少年

Thank you for contributing to **ArkheCamp (源点少年)** — an open-source, bilingual (**English / Chinese**) workbench designed to help learners study AI fundamentals and practical business basics hands-on so they can build, test, and refine their own real business project ideas, backed by online teaching and a PhD-led real human mentor team.

---

## 1. Non-Negotiable Pedagogical & Architectural Rules

Every pull request must preserve the four core design rules of the workbench:

1. **No Ghostwriting**: AI prompts, tools, and deterministic fallbacks must never write a learner's assignment or fill out their business plan directly. Always guide learners through Socratic questions grounded in verifiable pedagogy and management references.
2. **Practice Never Counts as Real Evidence**: Simulated customer chats (`practice_transcript`, `panel_simulation`) must never be accepted as real customer validation evidence at the UI, API, or PocketBase rule layer. Real validation comes from real human interviews and **72-hour login-free mobile QR receipts**.
3. **Zero Automatic AI Voice Read-Aloud (`capabilities.tts: false`)**: Keep automatic text-to-speech disabled across the platform while preserving speech-to-text input (ASR), photo upload, and real-time WebRTC team calls.
4. **Human Mentor Approval Gate**: Any synthesized or proposed curriculum improvement must enter `draft` or `reviewed` status first and never overwrite live `content/` assets without explicit human mentor approval.

---

## 2. Local Development Setup

### Prerequisites
- **Node.js `22+`** and **`npm`**
- **Python `3.10+`** with `jsonschema` and `referencing` (`python3 -m pip install jsonschema referencing`)
- **PocketBase `0.40.6`** (placed at `~/.cache/yw-pb/0.40.6/pocketbase`, on `PATH`, or pointed to via `PB_BIN`)

### Start Full Stack Locally
```bash
cp .env.example .env
./server/dev-up.sh
```
Or run with Docker Compose:
```bash
docker compose up -d --build
```

---

## 3. Bilingual Asset & Documentation Guidelines

- **Bilingual Parity**: New or updated teaching assets under `content/` and user-facing UI strings must provide natural, clear **English** and **Simplified Chinese** text.
- **Plain Everyday Language**: Write documentation, lesson copy, and error hints in clear, practical everyday language. Avoid empty buzzwords, internal milestone codes, or unverified claims.
- **No Local Paths or Secrets**: Never commit machine-specific paths, `.env` files, or real API keys. Keep placeholders intact in `.env.example` and `deploy/.env.remote.example`.

---

## 4. Required Verification Gate Before Opening a PR

Run all verification checks locally and confirm `exit 0` before submitting your pull request:

```bash
# 1. Bilingual content & golden contract audits
python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit
python3 contracts/tools/validate_contracts.py --audit-dir tutor/golden --strict-audit

# 2. Cross-reference closure, PocketBase 21-collection rules & secret scan
python3 contracts/tools/verify_cross_refs.py
python3 contracts/tools/verify_pb_schema.py
python3 contracts/tools/scan_secrets.py

# 3. Tutor service build, 264 golden checks, CollabHub tests & draft synthesis check
(cd tutor && npm ci && npm run typecheck && npm run build && npm test && npm run rsi:iterate)

# 4. Web frontend typecheck & production build
(cd web && npm ci && npm run typecheck && npm run build)
```

---

## 5. License

By contributing to ArkheCamp, you agree that your contributions will be licensed under the [MIT License](./LICENSE).
