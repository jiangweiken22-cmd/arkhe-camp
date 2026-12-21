# Security Policy

## Scope & Architecture Boundaries

**ArkheCamp (源点少年)** handles learner workspaces, mentor queues, real-time collaboration rooms, and 72-hour customer interview receipts. We treat the following security boundaries as first-class invariants:

1. **Isolated Build Bench Sandbox**: Learner-generated HTML/CSS/JS prototypes run inside a sandboxed preview frame with outbound network requests and external script tags blocked, paired with static secret/unsafe-pattern checks in Code X-Ray.
2. **PocketBase Collection Access Rules (`21` Collections)**: Row-level isolation ensures learners cannot read or modify another learner's private project drafts, locked forecasts (`HTTP 409` on post-lock mutation), or mentor-only review queues. Verified automatically by `python3 contracts/tools/verify_pb_schema.py`.
3. **72-Hour QR Receipt Anti-Spoofing**: `/receipt/:token` tokens expire after 72 hours, allow one confirmation cycle, and block same-device self-submission.
4. **Mentor & Admin Endpoint Authorization**: Quality radar and curriculum review endpoints (`/rsi/*`, `/api/mentor/*`) enforce authenticated `mentor` or `admin` PocketBase bearer tokens (`401`/`403` for anonymous or learner tokens).
5. **Zero Tracked Secrets**: Tracked files and environment templates (`.env.example`, `deploy/.env.remote.example`) are continuously checked by `python3 contracts/tools/scan_secrets.py`.

---

## Reporting a Vulnerability

Please **do not open a public GitHub Issue** for undisclosed security vulnerabilities (such as authentication bypass, sandbox escape, cross-tenant data exposure, or WebSocket room authorization flaws).

Instead, report security issues privately through [**GitHub Private Vulnerability Reporting**](https://github.com/jiangweiken22-cmd/arkhe-camp/security/advisories/new) on the repository's **Security** tab.

When reporting, please include:
- Affected component (`server/pb_hooks`, `contracts/pb_schema.json`, `tutor/`, `web/`, or `deploy/`)
- Clear reproduction steps or minimal proof-of-concept request
- Impact assessment (what an unauthenticated user or regular learner account could access or alter)

We aim to acknowledge reports within **48 hours** and ship a verified fix along with a regression check in `verify_pb_schema.py` or `tutor/golden/`.

---

## Self-Hosting Hardening Checklist

When deploying ArkheCamp on a public server (`docker-compose.remote.yml`):
- Replace `PB_ADMIN_PASSWORD` with a strong, unique password before first boot.
- Set `CORS_ORIGIN` and `PUBLIC_BASE_URL` strictly to your HTTPS domain (`https://your-domain.example`).
- Never commit `.env` or `pb_data/` backups to version control.
