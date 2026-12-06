# Databases

The rules in `functions/_lib/core.js` talk to the database through one small interface, the same shape as Cloudflare D1:
`prepare(sql).bind(...).first() / .all() / .run()` and `batch([...])`, plus a `dialect` name. An adapter is about 20 lines.

| Database | Adapter | Package | Tested |
| --- | --- | --- | --- |
| Cloudflare D1 | built in | none | the live preview (fake data) |
| SQLite file | `adapters/sqlite.mjs` | none (Node's built-in `node:sqlite`) | yes, 49-test run |
| PostgreSQL, Supabase | `adapters/postgres.mjs` | `pg` | yes, PostgreSQL 17 (real server, localhost) |
| MySQL | `adapters/mysql.mjs` | `mysql2` | yes, MySQL 8.4.9 (real server, localhost) |
| MariaDB | same as MySQL | `mysql2` | **not tested** (reasoned: same protocol and SQL) |
| Supabase hosted | same as Postgres | `pg` | **not tested** against Supabase itself, only plain Postgres. Use the connection string from the dashboard. Free projects pause when idle. |

## What differs between them
- Times are milliseconds. Postgres and MySQL use `BIGINT`. The Postgres adapter reads BIGINT back as a number.
- Auto numbers: `AUTOINCREMENT` (SQLite), `GENERATED ALWAYS AS IDENTITY` (Postgres), `AUTO_INCREMENT` (MySQL).
- Placeholders: the core writes `?`. The Postgres adapter turns them into `$1, $2, ...`.
- MySQL cannot index a bare `TEXT` column, so it uses sized `VARCHAR` and `CHAR(64)` columns.
- Schemas live in `SCHEMAS` in `core.js` and are created on first use (`CREATE TABLE IF NOT EXISTS`).

## Two writers at once
Two servers (or two connections) can write to the log at the same time. `UNIQUE(prev)` on the log makes the database refuse a second row that claims the same previous hash. The loser reads the new head and retries (up to 60 times with a short random pause). Tested: 20 appends from two separate connections on each database, chain intact, no row lost. Inside one process, writes are also queued.

## Known limits (reasoned, not tested)
- The one-live-key-per-site check and the ping rate limit read first and write second. Two simultaneous requests could both pass. `UNIQUE(fp)` stops a duplicate fingerprint, but not two different keys for one site, and the ping count can run over the limit by a few under a burst. Fixing this needs a lock or a unique "live key per site" rule per database.
- Postgres and MySQL pools are 5 connections by default. Not tuned.
- No migrations tool. Changing a table later means a manual step.

## Add another database
Write an adapter that returns `{ dialect, prepare, batch, close }`, add a schema under `SCHEMAS[dialect]` in `core.js`, and add it to `adapters/index.mjs` and `test/core.test.mjs`. The tests tell you what is missing.
