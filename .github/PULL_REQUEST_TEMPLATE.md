## Summary

<!-- Explain in plain words what this PR adds or fixes and why. -->

## Core Pedagogical & Safety Checklist

- [ ] Preserves **No Ghostwriting** (Socratic guidance only; never writes learner submissions directly)
- [ ] Preserves **Anti-Fake-Evidence** rules (`practice_transcript` / `panel_simulation` cannot be saved as real customer proof)
- [ ] Keeps **Automatic TTS Disabled** (`capabilities.tts: false`)
- [ ] Bilingual parity maintained (**English** & **简体中文**) in clear everyday language
- [ ] Zero real secrets, zero `.env` credentials, and zero machine-local paths

## Verification Gates Run Locally

- [ ] `python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit`
- [ ] `python3 contracts/tools/validate_contracts.py --audit-dir tutor/golden --strict-audit`
- [ ] `python3 contracts/tools/verify_cross_refs.py`
- [ ] `python3 contracts/tools/verify_pb_schema.py`
- [ ] `python3 contracts/tools/scan_secrets.py`
- [ ] `(cd tutor && npm run typecheck && npm run build && npm test && npm run rsi:iterate)`
- [ ] `(cd web && npm run typecheck && npm run build)`
