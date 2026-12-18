# Changelog

All notable changes are listed here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Dates are release dates.

## [Unreleased]

### Added
- **Leak scanner.** Paste text or pick one file in the studio: 29 key shapes, and every finding is the rule, the line and `sha256(value)[0:8]`. The value is never shown, stored or sent. Findings list with filter, search and mark-resolved.
- **Repository scan on the free tier.** `.github/workflows/secret-scan.yml` runs `scripts/scan.mjs` on every push and daily over the working tree and the full history, with `.ingato-baseline.json` so an old finding does not fail every run. `--out` writes a report of fingerprints, importable into the studio page.
- **Decoy keys.** A generator for values that are never valid anywhere (`ingato_dcy_…` with a checksum), a watch by fingerprint, and an alert with the time, the place it was seen and the label. The engine plants, lists and removes decoys, answers a decoy ping exactly like an unknown key, logs `decoy-tripped`, and sends it through the same webhook as an overdue key.
- **Alerts for leaks and decoys.** `functions/_lib/alerts.js` (webhook, optional HMAC) with `leak-found` and `decoy-tripped` kinds, plus `GET /api/alerts` and `POST /api/alerts/run`.
- `POST /api/leak/report` with a 10-minute flood guard, and `POST /api/decoy/add`, `POST /api/decoy/remove`, `GET /api/decoys`.
- 96 new tests: `test/scan`, `test/scanner`, `test/decoy`, `test/leaks-store`, `test/decoys`.
- Docs: [LEAKS](docs/LEAKS.md).

### Fixed
- The Secret scan workflow scanned every branch's history on a push, so a sibling branch's test fixtures failed an
  unrelated branch's run (first red run: 50351568264 on `feat/leak-decoy`). A push now scans the branch it is building and
  the daily run sweeps every ref with `--all-refs`; the baseline matches on rule and fingerprint instead of rule,
  fingerprint and file; and a failing run prints its report and annotates each new finding on the run page.

### Brought across
- The scanner, the CLI with `--history` and its baseline, the decoy table and endpoints, `decoy-tripped`, `leak/report`
  and the alert sender come from the earlier console branch (`ui/console`, commits 06f8862 and 5b7bfd2). They were adapted
  to this branch's core rather than copied: one rule set in `studio/assets/lib/scan.js`, history findings name their
  commit and file, and decoys are understood by the CLI. See the PR description for the file-by-file split.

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
