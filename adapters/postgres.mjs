/* PostgreSQL adapter (also Supabase: use its connection string). Needs the "pg" package.
   Translates ? to $1, $2 ... and reads BIGINT as a normal number (times are milliseconds, they fit). */
import pg from 'pg';
pg.types.setTypeParser(20, v => Number(v)); /* int8 (BIGINT, COUNT) arrives as a string by default */
export function postgresAdapter(connectionString, opts = {}) {
  const pool = new pg.Pool({ connectionString, max: opts.max || 5, ...(opts.ssl ? { ssl: opts.ssl } : {}) });
  const num = sql => { let n = 0; return sql.replace(/\?/g, () => '$' + (++n)); };
  const exec = (q, sql, args) => q.query(num(sql), args);
  const mk = (sql, args) => ({
    sql, args,
    bind: (...a) => mk(sql, a),
    first: async () => (await exec(pool, sql, args)).rows[0] || null,
    all: async () => ({ results: (await exec(pool, sql, args)).rows }),
    run: async () => ({ meta: { changes: (await exec(pool, sql, args)).rowCount } }),
  });
  return {
    dialect: 'postgres',
    prepare: sql => mk(sql, []),
    batch: async stmts => { const c = await pool.connect(); try { await c.query('BEGIN'); for (const s of stmts) await exec(c, s.sql, s.args); await c.query('COMMIT'); } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); } return []; },
    close: () => pool.end(),
  };
}
