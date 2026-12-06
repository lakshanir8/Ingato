# Changelog

Dates are real commit dates. Format follows Keep a Changelog.

## Unreleased (2026-12-06)
### Added
- Read-only viewer login and ping-only bearer token; `scripts/ingato-ping.mjs`.
- Optional reminder webhook, one message per key per UTC day.
- UI: key search, status filter, Verify now, Copy head hash.
- GitHub Actions: SQLite job and Postgres 17 / MySQL 8.4 job.
- ARCHITECTURE.md, CONTRIBUTING.md, SECURITY.md, ROADMAP, issue and PR templates.
### Fixed
- Test files ran in parallel against one shared database and wiped each other's tables, failing Postgres CI (#13). Tests now run one file at a time.

## 2026-12-06
- First public push: ingest log with hash chain, 90-day cap, rotate/revoke with overlap, anchors, TOTP, four database adapters. GPL-3.0.
