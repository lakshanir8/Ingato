<div align="center">

<img src="docs/img/banner.svg" alt="Ingato by PageGate" width="100%">

An owner-only tracker for the *fingerprints* of the keys your sites use. It never creates, stores or rotates a real key.

[![Tests](https://github.com/lakshanir8/Ingato/actions/workflows/ci.yml/badge.svg)](https://github.com/lakshanir8/Ingato/actions/workflows/ci.yml)
![Licence](https://img.shields.io/badge/licence-GPL--3.0-blue)
![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.13-informational)
![Databases](https://img.shields.io/badge/databases-SQLite%20%7C%20Postgres%20%7C%20MySQL%20%7C%20D1-informational)

[Quick start](#quick-start) · [Features](#features) · [How it works](#how-it-works) · [Tests](#tests) · [Compared with others](#compared-with-others) · [Limits](#limits) · [Docs](#docs)

</div>

> Status: preview, fake data only, version 0.1.0. Screenshots are not included yet; add real ones under `docs/img/` when taken on a device.

## Why
Leaked and forgotten keys cause most key incidents. Most tools that fix this also hold your keys, which makes them a target. Ingato holds only an 8-character fingerprint per key, so a stolen database gives an attacker nothing to use.

## Features
| Area | What you get | Status |
| --- | --- | --- |
| Rotate-by date | Required, must be in the future | Enforced in code |
| Max key age | 90 days, longer dates are refused | Enforced |
| One live key per site | A second live key is refused, even under concurrent writers | Enforced |
| Rotate and revoke | Old key stays valid 0 to 72 hours, then stops | Enforced |
| Ping limit | 5 per minute per key, then 429 | Enforced |
| No key values | Fields named key, value, secret, token or password are refused | Enforced |
| Audit log | Hash-chained, fingerprints only, JSON and CSV export | Edits are detected, not prevented |
| Log anchors | Newest hash written to a file or webhook outside the database | Off until you set a target |
| Roles | One owner | Self-hosted |
| Login | Password plus authenticator code or recovery code | Self-hosted, see Limits |
| Reminders | Shown 14 days ahead on the Keys tab | Nothing is sent |
| UI | Light and dark, works at phone width | Smoke-tested locally |

## Quick start
```bash
git clone https://github.com/lakshanir8/Ingato.git && cd Ingato
npm ci
PGK_PASSWORD='a-long-password-12+' npm start
# http://127.0.0.1:8787, user "owner", SQLite file in ./data
```
Needs Node 22.13 or newer. Other databases: set `PGK_DB=postgres` or `mysql` and `PGK_DB_URL`. On Cloudflare Pages, bind D1 as `DB` and deploy `index.html` plus `functions/`. See [SELF-HOSTING](docs/SELF-HOSTING.md) and [DATABASES](docs/DATABASES.md).

## How it works
- `functions/_lib/core.js` holds every rule once. The Node server (`server/`) and the Cloudflare Functions (`functions/`) call the same file.
- Adapters in `adapters/` give one interface over four databases. A lock row per site or key (15 s lease) keeps the rules true with several processes writing.
- Each log row hashes the row before it. Anchors copy the head hash somewhere you control, so a full rewrite shows.

Details: [ARCHITECTURE](ARCHITECTURE.md), [security notes](docs/SECURITY.md), [policy](SECURITY.md).

## Tests
```bash
npm test          # SQLite, no setup
npm run test:all  # also Postgres and MySQL (local throwaway servers, or CI service containers)
```
Measured on 2026-12-06 in GitHub Actions (run 47662379301 on main): 73 tests, 72 pass, 0 fail, 1 skipped on SQLite, PostgreSQL 17 and MySQL 8.4. The skipped test is the PageGate proxy recipe (runs when `PAGEGATE_DIR` is set). Test files run one at a time because they share a database, see [CONTRIBUTING](CONTRIBUTING.md).
The GitHub Actions workflow is in `.github/workflows/ci.yml`; the badge shows its current state.

## Compared with others
Read from their repositories and docs, not run: TokenTimer, Keyflare, authcell, cf-d1-vault, HashiCorp Vault, OpenBao, Infisical, Passbolt, Doppler, AWS Secrets Manager. Most store secrets and some rotate them; Ingato does neither on purpose. Table and sources: [docs/COMPARISON.md](docs/COMPARISON.md).

## Limits
- No real key creation, storage or automatic rotation.
- Anchors protect the log only if the target is outside the database and you check it.
- The authenticator login is untested with a real authenticator app and real HTTPS.
- Not tested: real phone, real D1 load, Docker build, Supabase, MariaDB.
- Own review only, no outside penetration test.
- On Cloudflare, login stays with PageGate Auth.

## Docs
[ARCHITECTURE](ARCHITECTURE.md) · [CONTRIBUTING](CONTRIBUTING.md) · [SECURITY](SECURITY.md) · [CHANGELOG](CHANGELOG.md) · [ROADMAP](docs/ROADMAP.md) · [GATE](docs/GATE.md) · [PHONE-TEST](docs/PHONE-TEST.md)

## Brand
<img src="docs/img/icon.svg" alt="Ingato icon" width="64" align="left"> Original SVG icon and banner in `docs/img/`, drawn for this project with the DevLang palette: Signal `#B9FF66`, Canvas `#090B10`, Surface `#171B24`. Text is converted to outlines from Inter (SIL Open Font License 1.1), so it renders the same everywhere. See `docs/img/README.md`.

<br clear="left">

## Licence
GPL-3.0, see [LICENSE](LICENSE).

© 2026 Lakshan I R

## Alerts, decoys, scanning, import
- Alerts: set `PGK_ALERT_WEBHOOK_URL` (https, or http to localhost) and optionally `PGK_ALERT_SECRET` (HMAC-SHA256 in `x-ingato-signature`) and `PGK_ALERT_EVERY_MIN`. `GET /api/alerts` shows what is pending, `POST /api/alerts/run` sends it. On Cloudflare Pages there is no timer: call that route from any free scheduler.
- Decoys: `POST /api/decoy/add` with `site`, `fp`, optional `label`. Remove with `decoy/remove`.
- Background secret scan: `.github/workflows/secret-scan.yml` runs on every push, every pull request and daily at 03:17 UTC, on the free GitHub Actions allowance. It scans files and the full git history with 18 rules and fails only on NEW findings. Known, reviewed findings live in `.ingato-baseline.json`. Results show in the run's job summary and as a failed check. Refresh the baseline with `node scripts/scan.mjs . --history --update-baseline` after you rotate or accept a finding. Rule shapes follow the ideas in gitleaks (MIT) and detect-secrets (Apache-2.0); no code is copied, and nothing from trufflehog (AGPL) is used.
- Scanning by hand: `node scripts/scan.mjs <folder> [--history] [--baseline PATH]` lists rule, file, line and fingerprint. Get a key's fingerprint with `printf '%s' "$KEY" | node scripts/fingerprint.mjs`. The fingerprint is the first 8 hex characters of SHA-256 of the key text.
- Import: `POST /api/import` with `{csv, dry_run}` or `{rows}`. Columns: site, fp, optional owner, rotate_by.
