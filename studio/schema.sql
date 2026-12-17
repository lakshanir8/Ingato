-- Ingato Studio register, Cloudflare D1. Idempotent: run it as often as you like.
--
--   wrangler d1 execute <DATABASE_NAME> --remote --file=./schema.sql
--   wrangler d1 execute <DATABASE_NAME> --local  --file=./schema.sql
--
-- The handler also creates this schema itself on the first request (functions/_lib/store.js, init()),
-- so applying this file is belt and braces: it makes the tables exist before the first request and
-- keeps a cold start from doing the work. Times are milliseconds.

CREATE TABLE IF NOT EXISTS pgk_keys (
  id TEXT PRIMARY KEY,
  site TEXT NOT NULL,
  fp TEXT NOT NULL UNIQUE,
  fp_full TEXT UNIQUE,
  label TEXT,
  account_id TEXT,
  token_id TEXT,
  scope TEXT,
  source TEXT,
  created_at INTEGER NOT NULL,
  rotate_by INTEGER NOT NULL,
  revoked_at INTEGER,
  retire_at INTEGER,
  replaced_by TEXT
);

CREATE TABLE IF NOT EXISTS pgk_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  event TEXT NOT NULL,
  fp TEXT NOT NULL,
  site TEXT NOT NULL,
  note TEXT NOT NULL,
  prev TEXT NOT NULL UNIQUE,
  hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pgk_pings (ts INTEGER NOT NULL, fp TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pgk_pings_fp_ts ON pgk_pings (fp, ts);

CREATE TABLE IF NOT EXISTS pgk_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS pgk_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

-- Mark the schema as current only when the register table really carries the Studio columns. An
-- older Ingato register (no fp_full) is left unmarked on purpose, so the handler migrates it on its
-- first request instead of the version row claiming work that has not happened.
INSERT OR IGNORE INTO pgk_meta (k, v)
SELECT 'schema', '2'
WHERE EXISTS (SELECT 1 FROM pragma_table_info('pgk_keys') WHERE name = 'fp_full');
