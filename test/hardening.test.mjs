import test from 'node:test'; import assert from 'node:assert/strict'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createServer } from '../server/server.mjs'; import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js';
const PW = 'correct-horse-battery', A = { authorization: 'Basic ' + Buffer.from('owner:' + PW).toString('base64') };
const mk = () => createServer({ env: { PGK_DB: 'sqlite', PGK_SQLITE_FILE: join(tmpdir(), 'pgk-hd-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.db'), PGK_PASSWORD: PW, PGK_PORT: '0', PGK_HOST: '127.0.0.1' } });
test('every route needs login; headers on every answer', async () => {
  const routes = [['GET', '/api/state'], ['GET', '/api/log'], ['GET', '/api/alerts'], ['GET', '/api/decoys'], ['GET', '/api/log/export'], ['POST', '/api/import'], ['POST', '/api/alerts/run'], ['POST', '/api/decoy/add'], ['POST', '/api/leak/report'], ['POST', '/api/owner'], ['POST', '/api/seed'], ['GET', '/'], ['GET', '/nope']];
  for (let i = 0; i < routes.length; i += 7) { const s = await mk(), base = 'http://127.0.0.1:' + s.port; try { for (const [m, p] of routes.slice(i, i + 7)) assert.equal((await fetch(base + p, { method: m })).status, 401, m + ' ' + p); } finally { await s.close(); } } /* a fresh server per 7: ten failed logins lock an address out, by design */
  const s = await mk(), base = 'http://127.0.0.1:' + s.port;
  try {
    const r = await fetch(base + '/', { headers: A });
    for (const h of ['content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy', 'cache-control']) assert.ok(r.headers.get(h), h);
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  } finally { await s.close(); }
});
test('writes: JSON only, size cap, same origin, junk bodies get a clean error and no stack', async () => {
  const s = await mk(), base = 'http://127.0.0.1:' + s.port, P = (body, h = {}) => fetch(base + '/api/register', { method: 'POST', headers: { ...A, origin: base, ...h }, body });
  try {
    assert.equal((await P('{"site":"x.example","fp":"a1a1a1a1"}', { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await P('x'.repeat(40000), { 'content-type': 'application/json' })).status, 413);
    const bad = await P('{not json', { 'content-type': 'application/json' }); assert.equal(bad.status, 400); assert.ok(!/at |\.js|node_modules/.test(await bad.text()));
    assert.equal((await P('null', { 'content-type': 'application/json' })).status, 400); assert.equal((await P('[1,2]', { 'content-type': 'application/json' })).status, 422);
    assert.equal((await P('{"site":"x.example","fp":"a1a1a1a1"}', { 'content-type': 'application/json', origin: 'http://evil.example' })).status, 403);
    assert.equal((await P('{"site":"x.example","fp":"a1a1a1a1"}', { 'content-type': 'application/json' })).status, 200);
  } finally { await s.close(); }
});
test('write limit per address: 120 a minute, then 429', async () => {
  const s = await mk(), base = 'http://127.0.0.1:' + s.port; let last = 0, first429 = -1;
  try { for (let i = 0; i < 125; i++) { last = (await fetch(base + '/api/leak/report', { method: 'POST', headers: { ...A, origin: base, 'content-type': 'application/json' }, body: '{"fp":"ffffffff","rule":"jwt"}' })).status; if (last === 429 && first429 < 0) first429 = i; } assert.equal(first429, 120); } finally { await s.close(); }
});
test('leak report cannot flood the log: one row per key per 10 minutes', async () => {
  const db = sqliteAdapter(join(tmpdir(), 'pgk-hd2-' + process.pid + '.db')); for (const x of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts']) await db.prepare('DROP TABLE IF EXISTS ' + x).run(); await C.init(db);
  await C.register(db, 1e12, { site: 'l.example', fp: 'aaaa0001' }); for (let i = 0; i < 20; i++) await C.leakReport(db, 1e12 + i, { fp: 'aaaa0001', rule: 'jwt' });
  assert.equal(Number((await db.prepare("SELECT COUNT(*) c FROM pgk_log WHERE event='leak-found'").first()).c), 1);
  await C.leakReport(db, 1e12 + 700000, { fp: 'aaaa0001', rule: 'jwt' }); assert.equal(Number((await db.prepare("SELECT COUNT(*) c FROM pgk_log WHERE event='leak-found'").first()).c), 2);
  await db.close();
});
test('log view: filters, paging, validation, no key text possible', async () => {
  const db = sqliteAdapter(join(tmpdir(), 'pgk-hd3-' + process.pid + '.db')); for (const x of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts']) await db.prepare('DROP TABLE IF EXISTS ' + x).run(); await C.init(db);
  for (let i = 0; i < 7; i++) await C.register(db, 1e12 + i, { site: 's' + i + '.example', fp: '0000000' + i });
  const p1 = await C.logPage(db, { limit: '3' }); assert.equal(p1.rows.length, 3); assert.equal(p1.more, true); const p2 = await C.logPage(db, { limit: '3', before: String(p1.next) }); assert.ok(p2.rows[0].seq < p1.rows[2].seq);
  assert.equal((await C.logPage(db, { fp: '00000003' })).rows.length, 1); assert.deepEqual((await C.logPage(db, {})).events, ['register']);
  for (const bad of [{ event: "x'; DROP TABLE pgk_log;--" }, { fp: 'zz' }, { site: 'A B' }, { before: 'x' }]) await assert.rejects(C.logPage(db, bad), e => e.status === 422);
  assert.equal((await C.logPage(db, { limit: '99999' })).rows.length, 7); await db.close();
});
