/* MySQL / MariaDB adapter. Needs the "mysql2" package. Uses ? placeholders natively. */
import mysql from 'mysql2/promise';
export function mysqlAdapter(uri, opts = {}) {
  const pool = mysql.createPool({ uri, connectionLimit: opts.max || 5, supportBigNumbers: true, bigNumberStrings: false, timezone: 'Z' });
  const mk = (sql, args) => ({
    sql, args,
    bind: (...a) => mk(sql, a),
    first: async () => (await pool.execute(sql, args))[0][0] || null,
    all: async () => ({ results: (await pool.execute(sql, args))[0] }),
    run: async () => ({ meta: { changes: (await pool.execute(sql, args))[0].affectedRows } }),
  });
  return {
    dialect: 'mysql',
    prepare: sql => mk(sql, []),
    batch: async stmts => { const c = await pool.getConnection(); try { await c.beginTransaction(); for (const s of stmts) await c.execute(s.sql, s.args); await c.commit(); } catch (e) { await c.rollback().catch(() => {}); throw e; } finally { c.release(); } return []; },
    close: () => pool.end(),
  };
}
