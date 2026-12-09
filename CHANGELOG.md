# Changelog

All notable changes are listed here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Dates are release dates.

## [Unreleased]

### Added
- Background secret scan (GitHub Actions, free allowance): files plus full git history, 18 rules, baseline file so only new findings fail the run, job summary report.

### Changed
- Console colours moved to DevLang palette presets (Royal Blue, Ink, Paper, Cornflower, Red, Saffron); no green.
- New console-style interface in `index.html`: left navigation, key table with filters, key detail with history, alerts, decoys, scanner, import, audit log view with filters and paging, policy, key test.
- Security pass: see docs/SECURITY.md (body cap and JSON-only writes on Pages, write limit on the server, leak-report flood guard, extra headers, mysql2 3.26.1).
- `GET /api/log` with `event`, `fp`, `site`, `before` and `limit` filters.

### Added
- Owner label per key (set at register, import or `POST /api/owner`; kept on rotate). Older databases get the column on first start.
- Outgoing alerts by webhook (`PGK_ALERT_WEBHOOK_URL`, optional `PGK_ALERT_SECRET` HMAC, `PGK_ALERT_EVERY_MIN` timer). Messages carry site, fingerprint, owner label and days left. Never a key. One alert per key and kind a day, retried if the webhook is down.
- Decoy keys: plant a fake fingerprint. A ping of it looks like an unknown key to the caller, is logged as `decoy-tripped` and raises an alert.
- Leak scanning that runs on your machine (`lib/scan.js`, `scripts/scan.mjs`, `scripts/fingerprint.mjs`). Only rule, line and fingerprint are ever reported.
- Key import (`POST /api/import`, CSV or rows, 100 max, dry run, per-row results, fingerprints only).
- Three redesign demos under `demo/` (Ledger, Dial, Console) on the same API, fake data.

## [0.1.0] - 2026-12-06
First source drop. Preview, fake data only.

### Added
- Key tracker for 8-character fingerprints: rotate-by date, 90 day maximum, one live key per site, overdue keys denied, ping limit of 5 per minute.
- Rotate and revoke with 0 to 72 hours of overlap.
- Audit log where each row hashes the one before it, with JSON and CSV export and a chain check.
- Cloudflare Pages version (`functions/`) and a Node server (`server/`) with SQLite, Postgres and MySQL adapters.
- Owner login with optional authenticator code, and optional anchors of the log head to a file or webhook.
- Tests for rules, security, race conditions, anchors, auth and the server. Docs for the gate, databases, self-hosting and security.

### Known gaps
- Docker files are written but not built.
- Postgres and MySQL runs are not verified in CI.
- Authenticator login is untested with a real authenticator app and real HTTPS.
