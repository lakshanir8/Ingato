/* Picks an adapter from the environment. PGK_DB = sqlite (default) | postgres | mysql. */
export async function openDb(env = process.env) {
  const kind = (env.PGK_DB || 'sqlite').toLowerCase();
  if (kind === 'sqlite') { const { sqliteAdapter } = await import('./sqlite.mjs'); return sqliteAdapter(env.PGK_SQLITE_FILE || './data/ingato.db'); }
  if (kind === 'postgres') { if (!env.PGK_DB_URL) throw new Error('PGK_DB_URL is required for postgres'); const { postgresAdapter } = await import('./postgres.mjs'); return postgresAdapter(env.PGK_DB_URL); }
  if (kind === 'mysql') { if (!env.PGK_DB_URL) throw new Error('PGK_DB_URL is required for mysql'); const { mysqlAdapter } = await import('./mysql.mjs'); return mysqlAdapter(env.PGK_DB_URL); }
  throw new Error('PGK_DB must be sqlite, postgres or mysql');
}
