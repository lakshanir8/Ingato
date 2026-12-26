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

## Ingato Studio (UI preview)

`studio/` holds the combined surface: Token Studio creates a Cloudflare API token from a
plain-words need and shows the value once, and the Ingato register keeps only the fingerprint,
the site and the rotate-by date. The register never receives the value; `sha256(value)[0:8]`
crosses over.

This is a UI build: the register runs on sample data in the browser, nothing is wired to the
engine, and it is not deployed to production. Two of the five gaps found against the comparable
products are built on this branch: **Alerts**, which leaves the page through a webhook, email or
a chat webhook, and **Import**, which fills an empty register from a CSV or JSON file or a
read-only Cloudflare account scan. Both are documented in `studio/README.md`, with the flow, the
free-tier setup and a table of every error message and its fix. See `studio/REQUIREMENTS.md` for
the brief.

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
| Alerts that leave the page | Webhook, email and a chat webhook you supply, each off until it has a destination; retries with backoff; a daily cap and a 20-hour gap per key; the message names the key by label and fingerprint only | Built on the studio branch (`feat/alerts-import`), off by default, nothing sends until the operator arms it |
| Import | CSV or JSON with a dry-run preview, duplicates found by fingerprint, a read-only Cloudflare token scan that fills an empty register | Built on the studio branch (`feat/alerts-import`) |
| Automatic rotation | A separate Worker rotates the provider key on schedule and reports only the new fingerprint | Built in [`rotation-runner/`](rotation-runner/README.md), off until you set it up || UI | Light and dark, works at phone width | Smoke-tested locally |
| Leak scanner | Paste text or pick one file: the rule, the line and an 8-character fingerprint, never the value | Enforced |
| Repo scan | Free GitHub Actions job on every push and once a day, over the working tree and the full history, with a baseline | Enforced |
| Decoy keys | Values that are never valid anywhere, watched by fingerprint; a hit alerts with the time, the place and the label | Enforced |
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
On `feat/alerts-import` (2026-12-18, measured locally on SQLite): 88 tests, 87 pass, 0 fail, 1 skipped. 51 of them are new and cover alerts, import, the read-only scan and the endpoints behind them; they need no database, no network and no browser, so they run in the same `npm test`.
The GitHub Actions workflow is in `.github/workflows/ci.yml`; the badge shows its current state.

## Automatic rotation
Ingato cannot rotate a key by itself, because a rotation needs the key and Ingato must never see one. `rotation-runner/` is the other half: one Cloudflare Worker on a cron trigger that holds a single provider credential, mints the replacement, reports the new fingerprint through a rotation-only token, verifies it, and deletes the old key after the overlap. It is free-tier only and keeps no database. Setup, the four paths it may call, and what to do when a rotation fails halfway are in [its README](rotation-runner/README.md).
Measured on 2026-12-18 on the `feat/leak-decoy` branch, SQLite only: 133 tests, 132 pass, 0 fail, 1 skipped. The skipped test is the PageGate proxy recipe (runs when `PAGEGATE_DIR` is set). The core suites run again on PostgreSQL 17 and MySQL 8.4 when those URLs are set, as they are in CI. 96 of the 133 are new with the leak scanner and decoy keys (`test/scan`, `test/scanner`, `test/decoy`, `test/leaks-store`, `test/decoys`). Earlier measurement on `main` (run 47662379301): 73 tests, 72 pass, 0 fail, 1 skipped across all three databases. Test files run one at a time because they share a database, see [CONTRIBUTING](CONTRIBUTING.md).
The GitHub Actions workflow is in `.github/workflows/ci.yml`; the badge shows its current state.

## Leak scanner and decoy keys

Two gaps this closes. A fingerprint cannot tell you a key was used, and nothing told you a key had leaked.

**Leak scanner.** Paste text or pick one file in the studio. It matches 29 key shapes (AWS, GitHub, GitLab, Cloudflare, Stripe, Slack, Google, OpenAI, Anthropic, npm, SendGrid, Twilio, Discord, Telegram, Shopify, DigitalOcean, Hugging Face, JWTs, private key blocks, database URLs and a high-entropy assignment rule) and shows the rule, the line and `sha256(value)[0:8]`. The value is never shown, stored or sent: the scan runs in the tab. Findings go on a page you can filter and mark resolved. `ingato:ignore` on a line skips it. See [LEAKS](docs/LEAKS.md).

**In the repository, for free.** `.github/workflows/secret-scan.yml` runs `scripts/scan.mjs` on every push and once a day at 03:17 UTC: the working tree and every commit, on the public-repo free tier with no npm install. `.ingato-baseline.json` records what was already there, so an old finding does not fail every run; only a new one does. The report is an artifact of fingerprints and nothing else.

**Decoy keys.** A decoy is a value in a reserved namespace (`ingato_dcy_…` with a checksum) that no provider issues or accepts, so it can never authenticate anywhere. Plant it where a real key would never be; the register keeps only its fingerprint. Any appearance of it in a scan is a use nobody made, and it raises an alert with the time, the place it was seen and the decoy's label. The engine also answers a ping of a decoy exactly like a ping of an unknown key, logs `decoy-tripped`, and sends it through the same webhook as an overdue key.

```bash
npm run scan            # the working tree
npm run scan:history    # the working tree and every commit
npm run scan:baseline   # accept what is there now
```
## Compared with others
Read from their repositories and docs, not run: TokenTimer, Keyflare, authcell, cf-d1-vault, HashiCorp Vault, OpenBao, Infisical, Passbolt, Doppler, AWS Secrets Manager. Most store secrets and some rotate them; Ingato does neither on purpose. Table and sources: [docs/COMPARISON.md](docs/COMPARISON.md).

## Limits
- No key creation or storage. Automatic rotation is a separate job ([`rotation-runner/`](rotation-runner/README.md)), not part of this process, and it has not been run against a live provider yet.
- No real key creation, storage or automatic rotation.
- The leak scanner knows 29 shapes. It cannot tell a live key from a dead one, and it does not look inside images, archives or binaries.
- A decoy proves a use only where something scans: the studio's paste box, the file you pick, and the workflow in your repository. There is no server watching the internet for it.- Anchors protect the log only if the target is outside the database and you check it.
- The authenticator login is untested with a real authenticator app and real HTTPS.
- Not tested: real phone, real D1 load, Docker build, Supabase, MariaDB.
- Own review only, no outside penetration test.
- On Cloudflare, login stays with PageGate Auth.


## Studio docs

- `docs/STUDIO.md` — the studio's layout, the deploy rule that matters, the gate, and a recovery table.
- `docs/SETUP.md` — setting up and recovering each feature: register, settings and layout, alerts, import,
  leak scanner, decoy keys, rotation runner.

## Docs
[ARCHITECTURE](ARCHITECTURE.md) · [CONTRIBUTING](CONTRIBUTING.md) · [SECURITY](SECURITY.md) · [CHANGELOG](CHANGELOG.md) · [ROADMAP](docs/ROADMAP.md) · [LEAKS](docs/LEAKS.md) · [GATE](docs/GATE.md) · [PHONE-TEST](docs/PHONE-TEST.md)

## Brand
<img src="docs/img/icon.svg" alt="Ingato icon" width="64" align="left"> Original SVG icon and banner in `docs/img/`, drawn for this project with the DevLang palette: Signal `#B9FF66`, Canvas `#090B10`, Surface `#171B24`. Text is converted to outlines from Inter (SIL Open Font License 1.1), so it renders the same everywhere. See `docs/img/README.md`.

<br clear="left">

## Licence
GPL-3.0, see [LICENSE](LICENSE).

© 2026 Lakshan I R
