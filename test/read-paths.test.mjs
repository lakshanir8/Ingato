import './_no-network.mjs';
/* A read must not write.

   The register's daily write allowance is spent by INSERTs and UPDATEs, but a CREATE TABLE IF NOT
   EXISTS costs a write attempt too, and every read path used to run its ensure-the-schema helper
   first. On a busy day that is how a site with nothing to change runs out of writes and then cannot
   read either. These tests count writes on the store while calling read routes only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import { onRequest as registry } from '../studio/functions/api/registry/[[path]].js';
import { onRequest as alerts } from '../studio/functions/api/alerts/[[path]].js';
import { onRequest as health } from '../studio/functions/api/health.js';
import { onRequest as studio } from '../studio/functions/api/studio/[[path]].js';

const BASE = 'https://studio.example';

/* Every statement that changes the store goes through run(); first() and all() read. So a write is a
   run() call, whichever statement it is. */
function counting(file = ':memory:') {
  const inner = sqliteAdapter(file);
  const writes = [];
  const wrap = (stmt) => ({
    sql: stmt.sql,
    args: stmt.args,
    bind: (...a) => wrap(stmt.bind(...a)),
    first: () => stmt.first(),
    all: () => stmt.all(),
    run: () => { writes.push(stmt.sql); return stmt.run(); },
  });
  return {
    writes,
    dialect: inner.dialect,
    prepare: (sql) => wrap(inner.prepare(sql)),
    batch: async (list) => { writes.push('batch:' + list.length); return inner.batch(list); },
    close: () => inner.close(),
  };
}

const get = (fn, path, db, prefix) => {
  const req = new Request(BASE + '/api/' + prefix + '/' + path);
  return fn({ request: req, env: { DB: db }, params: { path: path.split('/') } });
};

test('the register, alerts and health answer reads without writing', async () => {
  const db = counting();
  const env = { DB: db };
  /* One warm-up call per surface: the first call on an empty store legitimately creates the schema. */
  await get(registry, 'state', db, 'registry');
  await get(alerts, 'settings', db, 'alerts');
  await health({ request: new Request(BASE + '/api/health'), env, params: {} });

  db.writes.length = 0;
  const before = db.writes.length;
  assert.equal((await get(registry, 'state', db, 'registry')).status, 200);
  assert.equal((await get(registry, 'policy', db, 'registry')).status, 200);
  assert.equal((await get(registry, 'log', db, 'registry')).status, 200);
  assert.equal((await get(registry, 'log/verify', db, 'registry')).status, 200);
  assert.equal((await get(alerts, 'settings', db, 'alerts')).status, 200);
  assert.equal((await get(alerts, 'log', db, 'alerts')).status, 200);
  await health({ request: new Request(BASE + '/api/health'), env, params: {} });
  assert.deepEqual(db.writes.slice(before), [], 'no read path wrote to the store: ' + db.writes.slice(before).join(' | '));
});

test('the studio UI settings and the people route read without writing', async () => {
  const db = counting();
  await get(studio, 'ui', db, 'studio');       // warm-up: creates pgk_meta if it was missing
  await get(studio, 'session', db, 'studio');  // warm-up: creates pgk_users and pgk_sessions
  db.writes.length = 0;
  assert.equal((await get(studio, 'ui', db, 'studio')).status, 200);
  /* /session is a read too: with no users it says "setup", and it must not try to create the tables
     when they already exist. */
  const s = await get(studio, 'session', db, 'studio');
  assert.ok([200, 503].includes(s.status), 'the session route answers, it does not throw: ' + s.status);
  assert.deepEqual(db.writes, [], 'no read wrote: ' + db.writes.join(' | '));
});
