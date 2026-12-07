import test, { describe, before, after } from 'node:test'; import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js'; import { onRequest } from '../functions/api/[[path]].js';
const DAY = 864e5, H = 36e5, T0 = Date.parse('2026-12-06T00:00:00Z');
const rej = async (p, st, re) => assert.rejects(p, e => e.status === st && (!re || re.test(e.message)));
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const SQLITE_FILE = join(tmpdir(), 'pgk-test-' + process.pid + '.db');
const BACKENDS = [['sqlite', async () => sqliteAdapter(SQLITE_FILE)]];
if (process.env.PGK_TEST_PG) BACKENDS.push(['postgres', async () => (await import('../adapters/postgres.mjs')).postgresAdapter(process.env.PGK_TEST_PG)]);
if (process.env.PGK_TEST_MYSQL) BACKENDS.push(['mysql', async () => (await import('../adapters/mysql.mjs')).mysqlAdapter(process.env.PGK_TEST_MYSQL)]);
const reset = async d => { for (const x of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts']) await d.prepare('DROP TABLE IF EXISTS ' + x).run(); await C.init(d); return d; };
for (const [BN, open] of BACKENDS) describe(BN, () => {
let db; before(async () => { db = await reset(await open()); }); after(async () => { await db.close(); });
test('register: fingerprint only; key-like fields and long values refused', async () => {
  await rej(C.register(db, T0, { site: 'a.example', fp: 'a1b2c3d4', key: 'x'.repeat(43) }), 422, /never accepted/);
  await rej(C.register(db, T0, { site: 'a.example', fp: 'x'.repeat(43) }), 422, /8 lowercase hex/);
  await rej(C.register(db, T0, { site: 'a.example', fp: 'A1B2C3D4' }), 422);
  const r = await C.register(db, T0, { site: 'a.example', fp: 'a1b2c3d4' }); assert.equal(r.fp, 'a1b2c3d4');
});
test('max key age enforced; past rotate_by refused', async () => {
  await rej(C.register(db, T0, { site: 'b.example', fp: 'b1b2b3b4', rotate_by: new Date(T0 + 91 * DAY).toISOString() }), 422, /Max key age/);
  await rej(C.register(db, T0, { site: 'b.example', fp: 'b1b2b3b4', rotate_by: new Date(T0 - DAY).toISOString() }), 422);
  await C.register(db, T0, { site: 'b.example', fp: 'b1b2b3b4', rotate_by: new Date(T0 + 90 * DAY).toISOString() });
});
test('one live key per site; allowed again after revoke', async () => {
  await rej(C.register(db, T0, { site: 'a.example', fp: 'c1c2c3c4' }), 409, /One key per site/);
  await C.revoke(db, T0, { fp: 'a1b2c3d4' }); await C.register(db, T0 + 1, { site: 'a.example', fp: 'c1c2c3c4' });
});
test('overdue is enforced by the clock: ping refused, reminder shown', async () => {
  assert.equal((await C.ping(db, T0 + 10, { fp: 'c1c2c3c4' })).ok, true);
  const late = T0 + 91 * DAY; const s = await C.state(db, late);
  assert.equal(s.keys.find(k => k.fp === 'c1c2c3c4').status, 'overdue'); assert.ok(s.reminders.some(r => r.fp === 'c1c2c3c4' && r.kind === 'overdue'));
  const p = await C.ping(db, late, { fp: 'c1c2c3c4' }); assert.equal(p.ok, false); assert.equal(p.status, 'overdue');
  const soon = await C.state(db, T0 + 80 * DAY); assert.ok(soon.reminders.some(r => r.kind === 'due-soon' && r.fp === 'c1c2c3c4'));
});
test('rotate with overlap: both work, then old stops; policy cap on overlap', async () => {
  await C.register(db, T0, { site: 'd.example', fp: 'd1d2d3d4' });
  await rej(C.rotate(db, T0, { fp: 'd1d2d3d4', new_fp: 'd5d6d7d8', overlap_hours: 73 }), 422);
  await C.rotate(db, T0, { fp: 'd1d2d3d4', new_fp: 'd5d6d7d8', overlap_hours: 24 });
  assert.equal((await C.ping(db, T0 + 12 * H, { fp: 'd1d2d3d4' })).status, 'retiring'); assert.equal((await C.ping(db, T0 + 12 * H, { fp: 'd5d6d7d8' })).ok, true);
  const after = await C.ping(db, T0 + 25 * H, { fp: 'd1d2d3d4' }); assert.equal(after.ok, false); assert.equal(after.status, 'revoked');
});
test('revoke with overlap vs immediate', async () => {
  await C.register(db, T0, { site: 'e.example', fp: 'e1e2e3e4' }); await C.revoke(db, T0, { fp: 'e1e2e3e4', overlap_hours: 2 });
  assert.equal((await C.ping(db, T0 + H, { fp: 'e1e2e3e4' })).status, 'retiring'); assert.equal((await C.ping(db, T0 + 3 * H, { fp: 'e1e2e3e4' })).ok, false);
  await C.register(db, T0, { site: 'f.example', fp: 'f1f2f3f4' }); await C.revoke(db, T0, { fp: 'f1f2f3f4' }); assert.equal((await C.ping(db, T0 + 1, { fp: 'f1f2f3f4' })).ok, false);
});
test('revoke now on a retiring key moves the stop time to now (no stale time)', async () => {
  await C.register(db, T0, { site: 'r.example', fp: 'a0a1a2a3' }); await C.rotate(db, T0, { fp: 'a0a1a2a3', new_fp: 'a4a5a6a7', overlap_hours: 24 });
  await C.revoke(db, T0 + H, { fp: 'a0a1a2a3' }); const k = (await C.state(db, T0 + H + 1)).keys.find(x => x.fp === 'a0a1a2a3');
  assert.equal(k.status, 'revoked'); assert.equal(k.stops_at, T0 + H);
});
test('ping rate limit: 5 per minute per key, then 429, recovers after a minute', async () => {
  await C.register(db, T0, { site: 'g.example', fp: '91929394' }); const t = T0 + 5 * DAY;
  for (let i = 0; i < 5; i++) assert.equal((await C.ping(db, t + i, { fp: '91929394' })).ok, true);
  await rej(C.ping(db, t + 10, { fp: '91929394' }), 429); assert.equal((await C.ping(db, t + 61000, { fp: '91929394' })).ok, true);
});
test('audit chain verifies; editing a row, deleting a row breaks it', async () => {
  assert.equal((await C.verifyChain(db)).ok, true);
  const row = await db.prepare('SELECT * FROM pgk_log WHERE seq=3').first();
  await db.prepare("UPDATE pgk_log SET note='edited' WHERE seq=3").run(); let v = await C.verifyChain(db); assert.deepEqual([v.ok, v.brokenAt], [false, 3]);
  await db.prepare('UPDATE pgk_log SET note=? WHERE seq=3').bind(row.note).run(); assert.equal((await C.verifyChain(db)).ok, true);
  await db.prepare('DELETE FROM pgk_log WHERE seq=4').run(); v = await C.verifyChain(db); assert.equal(v.ok, false);
});
test('log holds fingerprints only; export has the chain and no key-like strings', async () => {
  const db2 = await reset(db); await C.register(db2, T0, { site: 'z.example', fp: '01020304' });
  const j = JSON.parse((await C.exportLog(db2, 'json')).body); assert.equal(j.chain.ok, true);
  assert.ok(j.rows.every(r => /^[0-9a-f]{8}$|^-$/.test(r.fp))); assert.ok(!/[A-Za-z0-9_-]{40,}/.test(JSON.stringify(j.rows.map(r => [r.event, r.fp, r.site, r.note]))));
  const c = (await C.exportLog(db2, 'csv')).body; assert.match(c, /^seq,ts,event,fp/); assert.equal(c.trim().split('\n').length, 2);
});
test('seed loads fake data, chain intact, overdue + retiring + due-soon all present', async () => {
  const db3 = await reset(db); await C.seed(db3, T0); const s = await C.state(db3, T0);
  assert.equal(s.chain.ok, true); assert.deepEqual([...new Set(s.keys.map(k => k.status))].sort(), ['active', 'overdue', 'retiring']); assert.equal(s.reminders.length, 2);
});
test('HTTP: GET state ok; POST needs same origin; bad JSON; unknown path; no db', async () => {
  const db4 = await reset(db), env = { DB: db4 }, call = (m, p, o = {}, body) => onRequest({ request: new Request('https://x.test/api/' + p, { method: m, headers: { 'content-type': 'application/json', ...o }, body: body && JSON.stringify(body) }), env, params: { path: p.split('?')[0].split('/') } });
  assert.equal((await call('GET', 'state')).status, 200);
  assert.equal((await call('POST', 'register', {}, { site: 'h.example', fp: '0a0b0c0d' })).status, 403);
  assert.equal((await call('POST', 'register', { origin: 'https://evil.test' }, { site: 'h.example', fp: '0a0b0c0d' })).status, 403);
  assert.equal((await call('POST', 'register', { origin: 'https://x.test' }, { site: 'h.example', fp: '0a0b0c0d' })).status, 200);
  assert.equal((await call('POST', 'register', { origin: 'https://x.test' }, { site: 'h.example', fp: '0a0b0c0e' })).status, 409);
  assert.equal((await call('POST', 'register', { origin: 'https://x.test' }, { site: 'i.example', secret: 'abc' })).status, 422);
  assert.equal((await call('GET', 'nope')).status, 404); assert.equal((await call('GET', 'log/verify')).status, 200);
  assert.equal((await call('GET', 'log/export?format=csv')).headers.get('content-type'), 'text/csv');
  assert.equal((await onRequest({ request: new Request('https://x.test/api/state'), env: {}, params: { path: ['state'] } })).status, 503);
});

test(BN + ' concurrent writers: 30 parallel pings keep the chain intact and nothing is lost', async () => {
  await reset(db); const fps = ['c0c0c0c1', 'c0c0c0c2', 'c0c0c0c3'];
  for (const [i, fp] of fps.entries()) await C.register(db, T0, { site: 'p' + i + '.example', fp });
  const before = (await C.verifyChain(db)).count, now = T0 + H;
  const rs = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => C.ping(db, now + i, { fp: fps[i % 3] })));
  const ok = rs.filter(r => r.status === 'fulfilled').length, limited = rs.filter(r => r.status === 'rejected' && r.reason.status === 429).length;
  const v = await C.verifyChain(db);
  assert.equal(v.ok, true); assert.equal(rs.length, ok + limited, 'only success or 429 expected'); assert.equal(v.count, before + 30, 'every ping wrote exactly one log row');
});
test(BN + ' two separate connections writing at once (like two servers): chain never forks', async () => {
  await reset(db); const db2 = await open(); const fp = 'd0d0d0d1'; await C.register(db, T0, { site: 'two.example', fp });
  const jobs = []; for (let i = 0; i < 20; i++) jobs.push(C.append(i % 2 ? db : db2, T0 + i, 'ping-ok', fp, 'two.example', 'race ' + i));
  await Promise.all(jobs); const v = await C.verifyChain(db); await db2.close();
  assert.equal(v.ok, true); assert.equal(v.count, 21, 'register row plus 20 appends, none lost');
});
});
