# Architecture

Ingato by PageGate keeps a registry of key fingerprints, not keys. This page explains how the pieces fit, and why.

## Shape
```
 browser ──► index.html (one file, no build step, no framework)
              │  fetch /api/*
              ▼
 ┌────────────────────────────────────────────────┐
 │ functions/api/[[path]].js   one request handler │  runs as a Cloudflare Pages Function
 │   same-origin rule on every POST                │  or inside server/server.mjs on Node
 └───────────────┬────────────────────────────────┘
                 ▼
 functions/_lib/core.js   all rules: policy, status, locks, hash chain, anchors
                 ▼
 db object with the D1 shape: prepare(sql).bind(...).first() / all() / run(), batch([...])
   ├─ Cloudflare D1 (SQLite)         built in
   ├─ adapters/sqlite.mjs            node:sqlite
   ├─ adapters/postgres.mjs          pg
   └─ adapters/mysql.mjs             mysql2
```
Only `core.js` knows the rules. The handler, the server and the adapters hold none of them. This is why one test suite can run the same rule tests on four databases.

## Two ways to run
| | Cloudflare Pages | Self-hosted Node |
|---|---|---|
| Login | PageGate Auth in `functions/_middleware.js` (service binding) | `server/server.mjs`: password (Basic), or password plus authenticator code with a session cookie |
| Database | D1 | SQLite file, Postgres or MySQL |
| Extras | none | anchors |
| Where the extras live | not available (no timers, no outbound posts by default) | `server/*.mjs` only |

The handler is the same code in both. The server wraps it and adds the parts Cloudflare Pages cannot do: timers and outbound requests.

## The rules (in `core.js`)
- Key values are refused at the door (`FORBIDDEN` field names, 8-hex fingerprint only).
- Max key age 90 days, one live key per site, overlap on rotate and revoke (up to 72 h).
- Status is computed from the clock on every read. Nothing stores "active", so an overdue key cannot be shown as active.
- Ping: fingerprint in, verdict out, 5 a minute per key.

## Consistency under concurrency
Rules that check and then write are wrapped in `withLock`: an INSERT into `pgk_locks` with the lock name as primary key. One insert wins on every database, including D1, which has no multi-statement transactions. A lease of 15 s frees a crashed holder. `register` also re-checks after writing, in case the lease ran out. The log chain has its own protection: `UNIQUE(prev)` makes the database refuse a forked chain, and the writer retries.

## The log
Each row stores the hash of the row before it (`prev`) and its own `hash`. Edits and deletes break the chain. A full rewrite with recomputed hashes does not, so anchors (`server/anchor.mjs`) copy the newest hash to a place outside the database. Noise (rate-limited pings, unknown keys) is capped at 30 rows a minute.

## Why these choices
- **Fingerprints only.** There is nothing in the database worth stealing, and nothing to encrypt, rotate or back up securely.
- **One HTML file.** No build, no framework, nothing to patch. The cost is a CSP that allows inline script.
- **D1-shaped db object.** The smallest interface that D1, SQLite, Postgres and MySQL can all satisfy, so core.js stays dialect-free except for the table definitions (`SCHEMAS`).
- **No dependencies for SQLite.** `node:sqlite` is built in from Node 22.13. `pg` and `mysql2` are optional.
- **Rules in code, not config.** The policy is the product. A setting that turns it off would defeat it.

## The rotation runner
Ingato tracks keys; it cannot rotate one, because a rotation needs the key value and Ingato never holds one. `rotation-runner/` is a separate Cloudflare Worker that does the half that needs the value: it holds one provider credential, mints the replacement with the old token's own policies, sends the register only `sha256(value)[0:8]`, verifies the new key at the provider, and deletes the old token once the overlap has run out.

It talks to the register through four paths, `/api/runner/schedule`, `/api/runner/rotate`, `/api/runner/ping` and `/api/runner/revoke`, which take a bearer token instead of the browser's same-origin `Origin` header. The token's SHA-256 is the only form stored (`PGK_ROTATION_TOKEN_SHA256`), it opens those four paths and nothing else, and `/api/runner/` is the one path the PageGate stub leaves ungated. The runner keeps no database: the register's schedule and the provider's token names are its whole state, so a pass that dies can be repeated.

## Where to change things
| Change | File |
|---|---|
| A rule or the policy numbers | `functions/_lib/core.js` (and its tests in `test/core.test.mjs`) |
| A table or column | `SCHEMAS` in `core.js`, for all three dialects |
| A new database | a new file in `adapters/` plus a case in `adapters/index.mjs` |
| An endpoint | `functions/api/[[path]].js` |
| Self-host login or roles | `server/server.mjs` |
| The page | `index.html` and `dev/ui-smoke.py` |
| The rotation runner | `rotation-runner/` (its own README), and `RUNNER_PATHS` in `core.js` |

## Known limits
See `docs/SECURITY.md` and `docs/ROADMAP.md`.

## The studio (Cloudflare Pages)

`studio/` is a static page plus Pages Functions. No build step, no framework, no Node on the host.

```
browser ── index.html + assets/*.js ──► /api/registry/*   the register: keys, log, findings, decoys
                                     ──► /api/studio/*     the interface's own settings and site logos
                                     ──► /api/cf/*         same-origin relay to api.cloudflare.com
                                     ──► /api/alerts/*     channels, one confirmed test, the cron run
                                     ──► /api/import/*     preview and commit
                                     ──► /api/scan/*       one read-only GET to the token list
```

`studio/functions/_middleware.js` is the PageGate stub and sits in front of every path, `/api/*`
included. It is present on production and deliberately absent from test builds.

The register has one spelling: `/api/registry/*` for keys, log, findings and decoys, and `/api/studio/*`
for the interface's own state. There is no alias layer.

**Where state lives.** Keys, the log, findings, decoys and the layout are rows in D1 behind the register;
the browser holds a copy only for first paint. With no `DB` binding the interface says the register is not
answering and disables its controls, because a control that cannot write is not a control.

**The two registers.** `functions/_lib/core.js` (repo root) is the self-hosted register behind
`server/server.mjs`; `studio/functions/_lib/store.js` is the same rules for Pages with D1. They answer the
same shapes; the studio talks to the second one.

**Deploying.** Wrangler compiles `functions/` from the current working directory and writes
`.wrangler/tmp/` into it. Deploy from a fresh copy of `studio/` with the stub removed for a test build, and
throw the copy away afterwards, or the next deploy uploads the previous run's leftovers as assets. Verify
with `/auth/health` (app HTML, not gate JSON) and `/api/registry/mode` (JSON, not HTML).
