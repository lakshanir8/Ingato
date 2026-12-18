import './_no-network.mjs';
/* Two separate connections (like two server processes) fire the same rule-checked writes at the same time. */
import test, { describe, before, after } from 'node:test'; import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const F = join(tmpdir(), 'pgk-race-' + process.pid + '.db');
const B = [['sqlite', async () => sqliteAdapter(F)]];
if (process.env.PGK_TEST_PG) B.push(['postgres', async () => (await import('../adapters/postgres.mjs')).postgresAdapter(process.env.PGK_TEST_PG)]);
if (process.env.PGK_TEST_MYSQL) B.push(['mysql', async () => (await import('../adapters/mysql.mjs')).mysqlAdapter(process.env.PGK_TEST_MYSQL)]);
const T0 = Date.parse('2026-12-06T00:00:00Z'); const hexn = n => n.toString(16).padStart(8, '0');
for (const [N, open] of B) describe('race on ' + N, () => {
  let a, b; before(async () => { a = await open(); b = await open(); for (const x of ['pgk_locks', 'pgk_pings', 'pgk_log', 'pgk_keys']) await a.prepare('DROP TABLE IF EXISTS ' + x).run(); await C.init(a); });
  after(async () => { await a.close(); await b.close(); });
  test('one key per site holds with two writers (20 rounds)', async () => {
    let bad = 0;
    for (let i = 0; i < 20; i++) {
      const site = 'race' + i + '.example', r = await Promise.allSettled([C.register(a, T0, { site, fp: hexn(i * 2 + 1) }), C.register(b, T0, { site, fp: hexn(i * 2 + 2) })]);
      if (r.filter(x => x.status === 'fulfilled').length !== 1) bad++;
    }
    console.log('  [measured] ' + N + ': rounds where the rule was beaten: ' + bad + ' of 20'); assert.equal(bad, 0);
  });
  test('one key per site holds even with NO lock (lease ran out): post-write check', async () => {
    let two = 0, none = 0;
    for (let i = 0; i < 20; i++) {
      const site = 'nolock' + i + '.example', r = await Promise.allSettled([C.registerNow(a, T0, { site }, hexn(100 + i * 2)), C.registerNow(b, T0, { site }, hexn(101 + i * 2))]), ok = r.filter(x => x.status === 'fulfilled').length;
      if (ok > 1) two++; if (ok === 0) none++;
    }
    console.log('  [measured] ' + N + ' no lock: rounds with 2 live keys: ' + two + ' of 20, rounds where both were refused: ' + none); assert.equal(two, 0);
  });
  test('ping limit holds with two writers (40 pings at once, limit 5)', async () => {
    await C.register(a, T0, { site: 'pingrace.example', fp: 'ee000001' });
    const r = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => C.ping(i % 2 ? a : b, T0 + 100, { fp: 'ee000001' })));
    const ok = r.filter(x => x.status === 'fulfilled').length; console.log('  [measured] ' + N + ': pings allowed: ' + ok + ' (limit 5)'); assert.equal(ok, 5);
    assert.equal((await C.verifyChain(a)).ok, true);
  });
});
