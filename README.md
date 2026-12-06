# Ingato by PageGate

[![CI](https://github.com/lakshanir8/Ingato/actions/workflows/ci.yml/badge.svg)](https://github.com/lakshanir8/Ingato/actions/workflows/ci.yml)

An owner-only tracker for the **fingerprints** of the keys your sites use. It does not create, store or rotate real keys. It tells you when a key is due, refuses rule-breaking actions, and keeps a log that shows if anyone edits it.

Status: preview, fake data only. Version 0.1.0. Licence GPL-3.0.

## What it does
| Setting | Behaviour |
| --- | --- |
| Rotate-by date per key | Required, must be in the future. **Enforced.** |
| Overdue keys | Status comes from the clock on every read. A ping for an overdue key is denied. **Enforced.** |
| Max key age (90 days) | A rotate-by date further away is refused. **Enforced.** |
| One live key per site | A second live key for a site is refused. **Enforced.** |
| No key values | Fields named key, value, secret, token or password are refused. Only an 8-character fingerprint is accepted. **Enforced.** |
| Rotate and revoke with overlap | The old key keeps working for 0 to 72 hours, then stops. **Enforced.** |
| Ping limit | 5 per minute per key, then 429. **Enforced.** |
| Audit log | Fingerprints only. Each row hashes the row before it. Edits and deleted rows are **detected, not prevented**. |
| Reminder | Shown on the Keys tab 14 days ahead. **Warning only.** Nothing is sent. |
| Log export | JSON and CSV with the chain check. |

## Run it on Cloudflare Pages
The `functions/` folder is a Pages project: `functions/_middleware.js` (the gate), `functions/api/[[path]].js` (the API), `functions/_lib/core.js` (all rules). Bind a D1 database as `DB` and the shared PageGate service as `PAGEGATE`. Deploy a clean copy that holds only `index.html` and `functions/` (not `node_modules` or `data`), from inside that folder so the Functions are included. `core.js` has changed since the live preview was deployed (new schemas, retry on log writes); the preview was not redeployed.

## Run it yourself (Node, no Cloudflare)
```
npm ci
PGK_PASSWORD='a-long-password-12+' npm start     # SQLite file in ./data, http://127.0.0.1:8787, user "owner"
```
Needs Node 22.13 or newer. Pick another database with `PGK_DB=postgres` or `PGK_DB=mysql` and `PGK_DB_URL`. See [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md), [docs/DATABASES.md](docs/DATABASES.md) and, for the login, [docs/GATE.md](docs/GATE.md).

## Hardening
- **Race-proof rules.** One key per site and the ping limit hold even with several server processes writing at once (a database lock row per site or key, 15 s lease). Before the fix, two connections beat the rules in 19 or 20 of 20 rounds and 39 or 40 of 40 pings got through; after it, 0 of 20 and 5 of 40, on all three databases.
- **Log anchors.** The log is hash chained, but someone with database access could rewrite the whole chain. Anchors store the newest hash outside the database, so a rewrite or truncation shows. See `docs/SECURITY.md`. Off until you set a target. Nothing is sent anywhere by default.
- **Authenticator login (self-hosted).** Password plus a 6-digit authenticator code, or a single-use recovery code. Set up with `node scripts/totp-setup.mjs`. See `docs/SECURITY.md`. On Cloudflare, login stays with PageGate Auth.
- **Review and load test.** `test/security.test.mjs` and `dev/load.mjs`. Results and limits are in `docs/SECURITY.md`. This is the author's own review, not an outside audit.

## Tests
`npm test` runs on SQLite with no setup. `npm run test:all` also starts a throwaway Postgres and MySQL server on localhost (see `dev/servers.sh`) and runs the same suite on each.
Last run: 77 passed, 0 failed, 1 skipped (78 tests) on SQLite, PostgreSQL 17 and MySQL 8.4.9 (real servers on localhost). The skipped test is the PageGate-proxy recipe, which runs when `PAGEGATE_DIR` is set. `dev/ui-smoke.py` passed 18 of 18 on SQLite (the other two databases were checked at 9 of 9 before the new UI checks). See CHANGELOG.md.

## Not done
- No real key creation, storage or automatic rotation.
- Reminders do not email or message anyone.
- One owner. No teams or roles.
- Anchors protect the log only if you set a target outside the database, and you check them.
- The authenticator login is untested with a real authenticator app and real HTTPS.
- Docker files are written but not built or run. Supabase, MariaDB and a real phone are untested.
- No outside penetration test.

## Credits
Idea and build direction: Lakshan I R (`lakshanir`).
