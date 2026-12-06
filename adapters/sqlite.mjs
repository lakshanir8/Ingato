/* SQLite adapter (Node 22+ built-in node:sqlite, no packages). Same shape as Cloudflare D1:
   prepare(sql).bind(...).first() / all() / run(), plus batch([...]). */
import { DatabaseSync } from 'node:sqlite';
export function sqliteAdapter(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
  const mk = (sql, args) => ({
    sql, args,
    bind: (...a) => mk(sql, a),
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return {
    dialect: 'sqlite',
    prepare: sql => mk(sql, []),
    batch: async stmts => { db.exec('BEGIN'); try { for (const s of stmts) db.prepare(s.sql).run(...s.args); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return []; },
    close: async () => db.close(),
  };
}
