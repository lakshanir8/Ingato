<div align="center">

# Ingato by PageGate

**Know when a key is due. Prove nobody edited the log.**

An owner-only tracker for the *fingerprints* of the keys your sites use. It never creates, stores or rotates a real key.

[![Tests](https://github.com/lakshanir8/Ingato/actions/workflows/test.yml/badge.svg)](https://github.com/lakshanir8/Ingato/actions/workflows/test.yml)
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
| Roles | Owner, read-only viewer, and a ping-only bearer token for cron and CI | Self-hosted |
| Login | Password plus authenticator code or recovery code | Self-hosted, see Limits |
| Reminders | Shown 14 days ahead; optional webhook, one message per key per UTC day | Webhook off by default |
| UI | Key search, status filter, Verify now, Copy head hash, light and dark | Smoke-tested |

## Quick start
```bash
git clone https://github.com/lakshanir8/Ingato.git && cd Ingato
npm ci
PGK_PASSWORD='a-long-password-12+' npm start
# http://127.0.0.1:8787, user "owner", SQLite file in ./data
```
Needs Node 22.13 or newer. Other databases: set `PGK_DB=postgres` or `mysql` and `PGK_DB_URL`. On Cloudflare Pages, bind D1 as `DB` and deploy `index.html` plus `functions/`. See [SELF-HOSTING](docs/SELF-HOSTING.md) and [DATABASES](docs/DATABASES.md).

Ping from a cron job with the token (exit codes 0 ok, 3 denied, 1 error, 2 usage):
```bash
# server side: PGK_PING_TOKEN (24+ chars). Client side: INGATO_PING_TOKEN or --token-file
node scripts/ingato-ping.mjs --url https://your-host --fp 0123abcd
```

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
Measured on 2026-12-06, locally: 78 tests, 77 pass, 0 fail, 1 skipped on SQLite, PostgreSQL 17 and MySQL 8.4. The skipped test is the PageGate proxy recipe (runs when `PAGEGATE_DIR` is set). UI smoke (`dev/ui-smoke.py`): 18 of 18 on SQLite. Ping-limit race test, 10 repeated runs on all three databases: 0 failures. Test files run one at a time because they share a database, see [CONTRIBUTING](CONTRIBUTING.md).
The GitHub Actions workflow is in `.github/workflows/test.yml`; the badge shows its current state.

## Compared with others
Read from their repositories and docs, not run: TokenTimer, Keyflare, authcell, cf-d1-vault, HashiCorp Vault, OpenBao, Infisical, Passbolt, Doppler, AWS Secrets Manager. Most store secrets and some rotate them; Ingato does neither on purpose. Table and sources: [docs/COMPARISON.md](docs/COMPARISON.md).

## Limits
- No real key creation, storage or automatic rotation.
- Anchors protect the log only if the target is outside the database and you check it.
- The authenticator login is untested with a real authenticator app and real HTTPS.
- Not tested: real phone, real D1 load, Docker build, Supabase, MariaDB, real webhook endpoints.
- Own review only, no outside penetration test.
- On Cloudflare, login stays with PageGate Auth.

## Docs
[ARCHITECTURE](ARCHITECTURE.md) · [CONTRIBUTING](CONTRIBUTING.md) · [SECURITY](SECURITY.md) · [CHANGELOG](CHANGELOG.md) · [ROADMAP](docs/ROADMAP.md) · [GATE](docs/GATE.md) · [PHONE-TEST](docs/PHONE-TEST.md)

## Licence
GPL-3.0, see [LICENSE](LICENSE).

© 2026 Lakshan I R (`lakshanir`)
