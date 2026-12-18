import './_no-network.mjs';
/* The rotation runner's four paths on the register: a rotation-only bearer token, no Origin, and no authority
   anywhere else in the API. Plus the self-hosted server letting that one path past the login form. */
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict';
import { createHash } from 'node:crypto'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js'; import { onRequest } from '../functions/api/[[path]].js';
import { createServer } from '../server/server.mjs';

const T0 = Date.parse('2026-12-18T00:00:00Z'), H = 36e5, DAY = 864e5;
const TOKEN = 'runner-' + 'k'.repeat(40);
const sha = s => createHash('sha256').update(s).digest('hex');
const env = { PGK_ROTATION_TOKEN_SHA256: sha(TOKEN) };

const call = async (db, path, { method = 'GET', body, headers = {}, e = env } = {}) => {
  const request = new Request('https://ingato.test/api/' + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await onRequest({ request, env: { ...e, DB: db }, params: { path: path.split('/') } });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* keep null */ }
  return { status: res.status, body: json, text };
};
const bearer = t => ({ authorization: 'Bearer ' + t });

let db;
before(async () => { db = sqliteAdapter(join(tmpdir(), 'pgk-runner-' + process.pid + '.db')); for (const t of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_locks']) await db.prepare('DROP TABLE IF EXISTS ' + t).run(); await C.init(db); });
after(async () => { await db.close(); });

test('the schedule needs the rotation token and nothing else', async () => {
  assert.equal((await call(db, 'runner/schedule')).status, 401);
  assert.equal((await call(db, 'runner/schedule', { headers: bearer('wrong-token-that-is-long-enough') })).status, 401);
  assert.equal((await call(db, 'runner/schedule', { headers: { authorization: 'Basic ' + TOKEN } })).status, 401, 'only a bearer is accepted');
  const ok = await call(db, 'runner/schedule', { headers: bearer(TOKEN) });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  assert.ok(Array.isArray(ok.body.keys));
  assert.deepEqual(ok.body.policy, C.POLICY);
});

test('an unset token opens nothing: the path fails closed', async () => {
  assert.equal((await call(db, 'runner/schedule', { headers: bearer(TOKEN), e: {} })).status, 401);
  assert.equal((await call(db, 'runner/schedule', { headers: bearer(TOKEN), e: { PGK_ROTATION_TOKEN_SHA256: 'not-a-digest' } })).status, 401);
});

test('the token gives no authority outside the four runner paths', async () => {
  /* The browser paths keep their own rule: a same-origin Origin header. A bearer does not stand in for it. */
  assert.equal((await call(db, 'register', { method: 'POST', body: { site: 'sneak.example', fp: 'aabbccdd' }, headers: bearer(TOKEN) })).status, 403);
  assert.equal((await call(db, 'seed', { method: 'POST', body: {}, headers: bearer(TOKEN) })).status, 403);
  assert.equal((await call(db, 'rotate', { method: 'POST', body: { fp: 'aabbccdd', new_fp: '11223344' }, headers: bearer(TOKEN) })).status, 403);
  assert.equal((await call(db, 'runner/register', { method: 'POST', body: {}, headers: bearer(TOKEN) })).status, 404);
  assert.equal((await call(db, 'runner/log/export', { headers: bearer(TOKEN) })).status, 404);
});

test('a rotation recorded by the runner leaves the old key retiring and the new one live', async () => {
  await C.register(db, T0, { site: 'shop.example', fp: 'a1b2c3d4' });
  const rot = await call(db, 'runner/rotate', { method: 'POST', body: { fp: 'a1b2c3d4', new_fp: 'ffee0011', overlap_hours: 24 }, headers: bearer(TOKEN) });
  assert.equal(rot.status, 200);
  assert.equal(rot.body.old, 'a1b2c3d4');
  assert.equal(rot.body.new, 'ffee0011');
  const sched = await call(db, 'runner/schedule', { headers: bearer(TOKEN) });
  const old = sched.body.keys.find(k => k.fp === 'a1b2c3d4'), fresh = sched.body.keys.find(k => k.fp === 'ffee0011');
  assert.equal(old.status, 'retiring');
  assert.equal(old.stops_at, rot.body.old_stops_at, 'the overlap the register recorded is the one the schedule reports');
  assert.ok(old.stops_at - sched.body.now >= 23 * H && old.stops_at - sched.body.now <= 24 * H);
  assert.equal(fresh.status, 'active');
  const ping = await call(db, 'runner/ping', { method: 'POST', body: { fp: 'ffee0011' }, headers: bearer(TOKEN) });
  assert.equal(ping.status, 200);
  assert.equal(ping.body.ok, true);
});

test('a key value is still refused on the runner paths', async () => {
  const bad = await call(db, 'runner/rotate', { method: 'POST', body: { fp: 'ffee0011', new_fp: '99887766', token: 'x'.repeat(43) }, headers: bearer(TOKEN) });
  assert.equal(bad.status, 422);
  assert.match(bad.body.error, /never accepted/);
});

test('the runner revokes with no overlap, whatever overlap it asks for', async () => {
  const rev = await call(db, 'runner/revoke', { method: 'POST', body: { fp: 'a1b2c3d4', overlap_hours: 48 }, headers: bearer(TOKEN) });
  assert.equal(rev.status, 200, 'a retiring key can be stopped at once');
  const row = await db.prepare('SELECT revoked_at, retire_at FROM pgk_keys WHERE fp=?').bind('a1b2c3d4').first();
  assert.ok(row.revoked_at != null && row.revoked_at <= Date.now(), 'revoked_at is set');
  assert.ok(row.retire_at <= Date.now(), 'and the key really stops now, not 48 hours out');
  const sched = await call(db, 'runner/schedule', { headers: bearer(TOKEN) });
  assert.ok(!sched.body.keys.some(k => k.fp === 'a1b2c3d4'), 'a finished key leaves the schedule');
  const again = await call(db, 'runner/revoke', { method: 'POST', body: { fp: 'a1b2c3d4' }, headers: bearer(TOKEN) });
  assert.equal(again.status, 409, 'a second revoke is refused, so a retry is recognisable');
});

test('a key the clock has stopped can still be marked as stopped, which is how the runner finishes an overlap', async () => {
  /* The register stops a key at its retire time whatever anyone does. Recording that stop is what lets the runner
     retire it for good; refusing it would leave the row in the schedule for ever. */
  await C.register(db, T0, { site: 'late.example', fp: 'cafebabe' });
  await C.rotate(db, T0, { fp: 'cafebabe', new_fp: 'cafe0000', overlap_hours: 24 });
  assert.equal((await C.state(db, T0 + 25 * H)).keys.find(k => k.fp === 'cafebabe').status, 'revoked');
  const stopped = await C.revoke(db, T0 + 25 * H, { fp: 'cafebabe' });
  assert.equal(stopped.fp, 'cafebabe');
  await assert.rejects(C.revoke(db, T0 + 26 * H, { fp: 'cafebabe' }), e => e.status === 409 && /Already revoked/.test(e.message));
});

test('self-hosted: the runner path skips the login form but still needs its token', async () => {
  const s = await createServer({ env: { PGK_PASSWORD: 'a-long-test-password', PGK_ROTATION_TOKEN_SHA256: sha(TOKEN), PGK_PORT: '0', PGK_HOST: '127.0.0.1', PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:' } });
  const base = 'http://127.0.0.1:' + s.port;
  try {
    const page = await fetch(base + '/'); assert.equal(page.status, 401, 'the page still needs a login');
    const anon = await fetch(base + '/api/runner/schedule');
    assert.equal(anon.status, 401);
    assert.match(anon.headers.get('content-type') || '', /json/, 'a JSON 401 from the API, not the login form');
    assert.equal((await anon.json()).error, 'rotation token required');
    const ok = await fetch(base + '/api/runner/schedule', { headers: bearer(TOKEN) });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).ok, true);
    assert.equal((await fetch(base + '/api/state')).status, 401, 'every other API path still needs the login');
  } finally { await s.close(); }
});
