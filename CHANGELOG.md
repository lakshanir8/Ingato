# Changelog

All notable changes are listed here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Dates are release dates.

## [Unreleased]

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
