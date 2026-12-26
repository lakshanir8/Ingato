/* Asking the store what it already has, without writing to it.

   A CREATE TABLE IF NOT EXISTS still costs a write attempt. On a read path that is a trap: a page
   that only shows what is in the register spends the day's write allowance one request at a time, and
   the day it runs out every read that touches the schema starts failing too. So the ensure-* helpers
   read first, and only issue DDL when something is actually missing.

   Three dialects, one shape: the sqlite catalogue for sqlite, information_schema for postgres and
   mysql. A store that cannot answer (a fake in a test, a closed connection) is treated as "unknown",
   which falls back to the DDL that the old code ran anyway. */

export async function tablesPresent(db, names) {
  const d = db.dialect || 'sqlite';
  try {
    if (d === 'sqlite') {
      const rows = (await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results || [];
      const have = new Set(rows.map((r) => r.name));
      return names.every((n) => have.has(n));
    }
    const rows = (await db.prepare("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = CURRENT_SCHEMA()").all()).results || [];
    const have = new Set(rows.map((r) => r.name));
    return names.every((n) => have.has(n));
  } catch {
    return false;
  }
}

export async function indexesPresent(db, names) {
  const d = db.dialect || 'sqlite';
  try {
    if (d === 'sqlite') {
      const rows = (await db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all()).results || [];
      const have = new Set(rows.map((r) => r.name));
      return names.every((n) => have.has(n));
    }
    const rows = (await db.prepare('SELECT index_name AS name FROM information_schema.statistics WHERE table_schema = CURRENT_SCHEMA()').all()).results || [];
    const have = new Set(rows.map((r) => r.name));
    return names.every((n) => have.has(n));
  } catch {
    return false;
  }
}

/* Column names only: the DDL entries are written as "name TYPE ...", so the first word is the name. */
export async function columnsPresent(db, table, columns) {
  const d = db.dialect || 'sqlite';
  try {
    const rows = d === 'sqlite'
      ? (await db.prepare('PRAGMA table_info(' + table + ')').all()).results || []
      : (await db.prepare('SELECT column_name AS name FROM information_schema.columns WHERE table_name = ?').bind(table).all()).results || [];
    const have = new Set(rows.map((r) => r.name));
    return columns.every((c) => have.has(String(c).split(/\s+/)[0]));
  } catch {
    return false;
  }
}
