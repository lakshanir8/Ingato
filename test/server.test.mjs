import './_no-network.mjs';
import test, { describe } from 'node:test'; import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { writeFileSync } from 'node:fs';
import { createServer } from '../server/server.mjs';
const PW = 'correct-horse-battery', auth = (u, p) => 'Basic ' + Buffer.from(u + ':' + p).toString('base64');
const kinds = [['sqlite', { PGK_DB: 'sqlite', PGK_SQLITE_FILE: join(tmpdir(), 'pgk-srv-' + process.pid + '.db') }]];
if (process.env.PGK_TEST_PG) kinds.push(['postgres', { PGK_DB: 'postgres', PGK_DB_URL: process.env.PGK_TEST_PG }]);
if (process.env.PGK_TEST_MYSQL) kinds.push(['mysql', { PGK_DB: 'mysql', PGK_DB_URL: process.env.PGK_TEST_MYSQL }]);
for (const [name, dbenv] of kinds) describe('server on ' + name, () => {
  const env = { ...dbenv, PGK_PASSWORD: PW, PGK_PORT: '0', PGK_HOST: '127.0.0.1' };
  test('login, API, origin rule, ping limit, lockout', async () => {
    const s = await createServer({ env }); const base = 'http://127.0.0.1:' + s.port, A = { authorization: auth('owner', PW) };
    try {
      for (const x of ['pgk_pings', 'pgk_log', 'pgk_keys']) await s.db.prepare('DROP TABLE IF EXISTS ' + x).run();
      assert.equal((await fetch(base + '/')).status, 401, 'page needs login');
      assert.equal((await fetch(base + '/api/state')).status, 401, 'api needs login');
      assert.equal((await fetch(base + '/', { headers: A })).status, 200);
      const j = (p, body, h = {}) => fetch(base + '/api/' + p, { method: 'POST', headers: { ...A, 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
      assert.equal((await j('register', { site: 'srv.example', fp: 'a1a2a3a4' })).status, 403, 'POST without Origin refused');
      assert.equal((await j('register', { site: 'srv.example', fp: 'a1a2a3a4' }, { origin: base })).status, 200);
      assert.equal((await j('register', { site: 'srv.example', fp: 'b1b2b3b4' }, { origin: base })).status, 409, 'one key per site');
      assert.equal((await j('register', { site: 'x.example', fp: 'c1c2c3c4', key: 'k'.repeat(43) }, { origin: base })).status, 422, 'key value refused');
      const codes = []; for (let i = 0; i < 7; i++) codes.push((await j('ping', { fp: 'a1a2a3a4' }, { origin: base })).status);
      assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
      const st = await (await fetch(base + '/api/state', { headers: A })).json(); assert.equal(st.chain.ok, true); assert.equal(st.keys.length, 1);
      const csv = await fetch(base + '/api/log/export?format=csv', { headers: A }); assert.equal(csv.status, 200); assert.match(await csv.text(), /^seq,ts,event,fp/);
      const bad = []; for (let i = 0; i < 11; i++) bad.push((await fetch(base + '/', { headers: { authorization: auth('owner', 'wrong' + i) } })).status);
      assert.deepEqual(bad.slice(0, 10), Array(10).fill(401)); assert.equal(bad[10], 429, 'lockout after 10 failures');
      assert.equal((await fetch(base + '/', { headers: A })).status, 429, 'lockout also blocks the right password for 10 minutes');
    } finally { await s.close(); }
  });
});
describe('server start rules', () => {
  const run = e => spawnSync('node', ['server/server.mjs'], { env: { PATH: process.env.PATH, PGK_PORT: '0', PGK_SQLITE_FILE: ':memory:', ...e }, encoding: 'utf8', timeout: 3000 });
  test('refuses to start with no password', () => { const r = run({}); assert.notEqual(r.status, 0); assert.match(r.stderr, /Refusing to start/); });
  test('refuses a short password', () => { const r = run({ PGK_PASSWORD: 'short' }); assert.notEqual(r.status, 0); assert.match(r.stderr, /12 characters/); });
  test('no-auth mode is refused on a public address', () => { const r = run({ PGK_ALLOW_NO_AUTH: '1', PGK_HOST: '0.0.0.0' }); assert.notEqual(r.status, 0); });
  test('password can come from a file', async () => { const f = join(tmpdir(), 'pgk-pw-' + process.pid); writeFileSync(f, PW + '\n', { mode: 0o600 });
    const s = await createServer({ env: { PGK_PASSWORD_FILE: f, PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:', PGK_PORT: '0' } });
    try { assert.equal((await fetch('http://127.0.0.1:' + s.port + '/', { headers: { authorization: auth('owner', PW) } })).status, 200); } finally { await s.close(); } });
});
