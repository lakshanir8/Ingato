# Reads that wrote

A `CREATE TABLE IF NOT EXISTS` still costs a write attempt. D1's free plan allows 100,000 rows written
a day, and every ensure-the-schema helper on a read path spends that allowance one request at a time.
The day it runs out, the reads that depend on those helpers fail too — which is exactly what happened
on the test host on 26 December: `/api/studio/session` answered Cloudflare's bare 1101 because a read
was trying to create its tables.

This is every place it happens, fixed or not. Found on 26 December 2026, after that failure.

## Fixed in this pass

| Where | What it did | Now |
| --- | --- | --- |
| `studio/functions/_lib/store.js` `init()` | Six `CREATE TABLE IF NOT EXISTS`, one `CREATE INDEX`, and six `ALTER TABLE ... ADD COLUMN` attempts on **every** request to the register, reads included — about thirteen write attempts per page view | Reads the catalogue first (`tablesPresent` + `columnsPresent`); issues no DDL when the tables and the added columns are already there |
| `studio/functions/_lib/leaks.js` `initLeaks()` | Two `CREATE TABLE`, two `CREATE UNIQUE INDEX` on every register request | Same guard, tables and indexes |
| `studio/functions/_lib/http.js` `ensureSchema()` | Four DDL statements on every alerts read: `GET settings` and `GET log` included | Same guard |
| `studio/functions/api/studio/[[path]].js` `ensure()` | `CREATE TABLE pgk_logos` on every `GET /api/studio/logo`, so one write per site icon fetched | Same guard |
| `studio/functions/_lib/users.js` `initUsers()` | Introduced on 26 December with the same flaw, and it is what broke the live deploy | Reads first, and maps a spent write limit to a 503 that says so |

`studio/functions/_lib/schema.js` is the new shared helper: `tablesPresent`, `indexesPresent`,
`columnsPresent`, each dialect-aware (sqlite catalogue, `information_schema` for postgres and mysql)
and treating an unanswerable store as "unknown", which falls back to the DDL.

## Read paths that were spending those writes

| Route | Method | Called |
| --- | --- | --- |
| `/api/registry/state`, `/policy`, `/log`, `/log/verify`, `/log/export`, `/keys/:fp` | GET | `S.init` + `L.initLeaks` |
| `/api/health` | GET | `S.init` — this is the route monitors poll, so a monitor was a write |
| `/api/diagnostics` | GET | `S.init` |
| `/api/runner/*` | GET | `S.init` |
| `/api/alerts/settings`, `/api/alerts/log` | GET | `ensureSchema` |
| `/api/studio/logo` | GET | `ensure` (logos table) |
| `/api/studio/session`, `/users` | GET | `initUsers` |

## Still writing on a read path, and not fixed here

| Where | What | Why it is left |
| --- | --- | --- |
| `functions/_lib/core.js` `init()` and `functions/api/[[path]].js` | The legacy root API (`/api/decoy/add`, `/api/leak/report`, …) runs its own `CREATE TABLE` set on every request | That tree is the pre-studio app; it is not what the studio deploys, and changing it is a separate piece of work with its own tests. Named here so it is not forgotten |
| `studio/functions/api/studio/[[path]].js` `POST /ui` | Writes the settings row — a write on a write path, which is correct | Not a read path |
| `server/server.mjs` boot, `server/anchor.mjs` | `C.init(db)` and `anchor.start()` at process start | A boot, not a request: one write per start, not per read |
| `studio/functions/api/registry/[[path]].js` `mode` | Answers before any schema work | Already read-only by design |
| `seed` route | `POST /api/registry/seed` deletes and reinserts | A write path, and it needs the owner role |

## The guard against it coming back

`test/read-paths.test.mjs` counts `run()` calls on a wrapped store — every statement that changes the
store goes through `run()` — and calls the read routes twice: once to let a fresh store create its
schema, then again to prove that the second pass writes nothing. It fails on any new ensure-helper
that forgets the guard. Suite: 332 tests, 331 pass, 0 fail, 1 skipped.
