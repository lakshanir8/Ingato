import './_no-network.mjs';
/* The Studio API as the interface calls it: the register behind PageGate, and the Cloudflare relay in
   front of the mock. Proves the four checks the owner will make through HTTP, plus the one property
   that matters most: no secret is ever stored. */
import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import * as S from '../studio/functions/_lib/store.js';
import { onRequest as registry } from '../studio/functions/api/registry/[[path]].js';
import { onRequest as relay } from '../studio/functions/api/cf/[[path]].js';
import { onRequest as gate } from '../studio/functions/_middleware.js';
import { onRequest as health } from '../studio/functions/api/health.js';
import { onRequest as studio } from '../studio/functions/api/studio/[[path]].js';
import { mock } from '../studio/functions/_lib/tokens.js';
import { signIn } from './_auth.mjs';

const DAY = 864e5, H = 36e5, T0 = Date.parse('2026-12-18T00:00:00Z');
const BASE = 'https://studio.example';
const sha = s => createHash('sha256').update(s).digest('hex');

let db, clock = T0, env, cookie;
before(async () => { db = sqliteAdapter(':memory:'); env = { DB: db, CF_PROVIDER: 'mock', STUDIO_CLOCK: () => clock }; });
after(async () => { await db.close(); });
beforeEach(async () => { mock.reset(); clock = T0; for (const t of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_locks', 'pgk_users', 'pgk_sessions']) await db.prepare('DROP TABLE IF EXISTS ' + t).run(); await S.init(db); cookie = await signIn(env, undefined, BASE); });

const BEARER = 'mock-bootstrap-token-0123456789';
async function hit(fn, prefix, path, { method = 'GET', body, origin = BASE, e = env, auth = BEARER } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (origin) headers.origin = origin;
  if (auth) headers.authorization = 'Bearer ' + auth;
  if (cookie) headers.cookie = cookie;
  const [p, q] = path.split('?');
  const url = BASE + '/api/' + prefix + '/' + p + (q ? '?' + q : '');
  const req = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await fn({ request: req, env: e, params: { path: p.split('/') } });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, res };
}
const reg = (path, o) => hit(registry, 'registry', path, o);
const cf = (path, o) => hit(relay, 'cf', path, o);

const ACCOUNT = '031a915f0c89229cace77490743ba4d4';
const policy = (groupId) => [{ effect: 'allow', permission_groups: [{ id: groupId }], resources: { ['com.cloudflare.api.account.' + ACCOUNT]: '*' } }];

describe('register API', () => {
  test('mode, state, policy and the counts the interface shows', async () => {
    const mode = await reg('mode');
    assert.equal(mode.json.mode, 'ingato', 'the interface only uses the register when mode is ingato');
    assert.equal(mode.json.provider, 'mock');
    await S.seed(db, T0);
    const st = await reg('state');
    assert.equal(st.status, 200);
    assert.equal(st.json.counts.total, 6);
    assert.equal(st.json.counts.overdue, 1);
    assert.equal(st.json.counts.due_soon, 1);
    assert.equal(st.json.chain.ok, true);
    assert.ok(st.json.keys.every(k => typeof k.status === 'string' && typeof k.days_left === 'number'));
    const pol = await reg('policy');
    assert.equal(pol.json.policy.maxAgeDays, 90);
    assert.equal(pol.json.facts.length, 5);
    assert.ok(pol.json.facts.every(f => f.rule && f.value && f.detail));
  });

  test('a write needs a same-origin Origin and is refused without one', async () => {
    const noOrigin = await reg('register', { method: 'POST', body: { site: 'w.example', fp: 'a1a2a3a4' }, origin: null });
    assert.equal(noOrigin.status, 403);
    const cross = await reg('register', { method: 'POST', body: { site: 'w.example', fp: 'a1a2a3a4' }, origin: 'https://evil.example' });
    assert.equal(cross.status, 403);
    const ok = await reg('register', { method: 'POST', body: { site: 'w.example', fp: 'a1a2a3a4' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.mode, 'ingato');
    assert.equal(ok.json.key.status, 'active');
  });

  test('overdue and revoked answer through HTTP the way the rules say', async () => {
    await S.seed(db, T0);
    const st = await reg('state');
    const blog = st.json.keys.find(k => k.site === 'demo-blog.example');
    assert.equal(blog.status, 'overdue');
    const api = st.json.keys.find(k => k.site === 'demo-api.example');
    assert.equal(api.status, 'revoked');
    const ping = await reg('ping', { method: 'POST', body: { fp: blog.fp } });
    assert.equal(ping.json.ok, false);
    assert.equal(ping.json.status, 'overdue');
    const rev = await reg('ping', { method: 'POST', body: { fp: api.fp } });
    assert.equal(rev.json.ok, false);
    assert.equal(rev.json.status, 'revoked');
  });

  test('key detail, log page, export as a file, and verify with an anchor', async () => {
    await S.seed(db, T0);
    const st = await reg('state');
    const one = st.json.keys.find(k => k.fp === 'a1b2c3d4');
    const d = await reg('keys/' + one.fp);
    assert.equal(d.status, 200);
    assert.equal(d.json.key.site, one.site);
    assert.ok(d.json.log.length >= 1);

    const page = await reg('log?limit=3');
    assert.equal(page.json.rows.length, 3);
    assert.ok(page.json.rows[0].seq > page.json.rows[2].seq, 'newest first');

    const ex = await reg('log/export?format=json');
    assert.equal(ex.status, 200);
    assert.match(ex.res.headers.get('content-disposition'), /attachment; filename="ingato-log.json"/);
    const env2 = JSON.parse(ex.text);
    assert.equal(env2.format, 'ingato-log/1');
    assert.equal(env2.head.hash, env2.rows[env2.rows.length - 1].hash);

    const good = await reg('log/verify', { method: 'POST', body: { anchors: [{ seq: env2.head.seq, hash: env2.head.hash }] } });
    assert.equal(good.json.ok, true);
    const bad = await reg('log/verify', { method: 'POST', body: { anchors: [{ seq: env2.head.seq, hash: 'f'.repeat(64) }] } });
    assert.equal(bad.json.ok, false);
    assert.match(bad.json.anchors.problems[0].problem, /mismatch/);

    const offline = await reg('log/verify', { method: 'POST', body: { parts: [env2.rows.slice(0, 2), env2.rows.slice(2)] } });
    assert.equal(offline.json.ok, true);
    assert.equal(offline.json.mode, 'offline');
  });

  test('a tampered row is caught at once by verify, and by the dashboard inside its 60 s window', async () => {
    await S.seed(db, T0);
    assert.equal((await reg('state')).json.chain.ok, true);
    await db.prepare("UPDATE pgk_log SET note='edited' WHERE seq=1").run();
    const v = await reg('log/verify');
    assert.equal(v.json.ok, false, 'the explicit verify re-hashes everything and fails at once');
    assert.equal(v.json.brokenAt, 1);
    clock = T0 + 61000; /* the fast dashboard check re-hashes the whole chain at least once a minute */
    const st = await reg('state');
    assert.equal(st.json.chain.ok, false, 'and the dashboard stops claiming the chain is ok');
  });
});

describe('token flow against the mock', () => {
  test('connect, list accounts, mint, fingerprint, register: no secret is stored', async () => {
    const ping = await cf('__ping');
    assert.equal(ping.json.provider, 'mock');

    const accts = await cf('accounts');
    assert.equal(accts.status, 200);
    assert.equal(accts.json.result[0].id, ACCOUNT);

    const groups = await cf('user/tokens/permission_groups?per_page=200');
    const pages = groups.json.result.find(g => g.name === 'Cloudflare Pages:Edit');
    assert.ok(pages.id, 'the permission group the interface presets name exists');

    const created = await cf('accounts/' + ACCOUNT + '/tokens', {
      method: 'POST',
      body: { name: 'ci-deploy-pages', policies: policy(pages.id), expires_on: new Date(T0 + 90 * DAY).toISOString() },
    });
    assert.equal(created.status, 200);
    const t = created.json.result;
    assert.match(t.value, /^cfat_/, 'account tokens are cfat_ prefixed, as Cloudflare documents');
    assert.match(t.id, /^[0-9a-f]{32}$/);
    assert.equal(t.status, 'active');
    assert.equal(t.token_suffix, t.value.slice(-4));

    const fp_full = sha(t.value);
    const regd = await reg('register', {
      method: 'POST',
      body: { fp_full, site: 'ci-deploy-pages', label: 'CI deploy', account_id: ACCOUNT, token_id: t.id, scope: ['Cloudflare Pages:Edit'], rotate_by: t.expires_on },
    });
    assert.equal(regd.status, 200);
    assert.equal(regd.json.key.fp, fp_full.slice(0, 8));
    assert.equal(regd.json.key.token_id, t.id);

    /* the register cannot answer with the value: it never had it */
    const d = await reg('keys/' + fp_full.slice(0, 8));
    assert.equal(JSON.stringify(d.json).includes(t.value), false);
    assert.equal(JSON.stringify(await reg('state').then(r => r.json)).includes(t.value), false);

    /* and nothing in any table holds it either */
    for (const table of ['pgk_keys', 'pgk_log', 'pgk_pings', 'pgk_locks']) {
      const rows = (await db.prepare('SELECT * FROM ' + table).all()).results;
      for (const row of rows) for (const v of Object.values(row)) assert.equal(String(v ?? '').includes(t.value), false, table + ' holds the token value');
    }

    /* the register refuses a body that carries the value */
    const refused = await reg('register', { method: 'POST', body: { site: 'x.example', fp: fp_full, value: t.value } });
    assert.equal(refused.status, 422);
  });

  test('roll is single-phase and destructive, which is why rotation mints a second token', async () => {
    const gid = (await cf('user/tokens/permission_groups')).json.result[0].id;
    const created = await cf('accounts/' + ACCOUNT + '/tokens', { method: 'POST', body: { name: 'roll-me', policies: policy(gid) } });
    const t = created.json.result;
    const bearer = v => ({ authorization: 'Bearer ' + v });

    const before = await cf('user/tokens/verify', { e: env });
    assert.equal(before.status, 400, 'no bearer is refused');

    const rolled = await cf('accounts/' + ACCOUNT + '/tokens/' + t.id + '/value', { method: 'PUT' });
    assert.equal(rolled.status, 200);
    assert.equal(typeof rolled.json.result, 'string', 'Cloudflare returns the new secret as a bare string');
    const fresh = rolled.json.result;
    assert.notEqual(fresh, t.value);

    const oldV = await hit(relay, 'cf', 'user/tokens/verify', { e: env });
    assert.equal(oldV.status, 400);

    /* with a bearer, verify answers for that token */
    const withNew = await relay({ request: new Request(BASE + '/api/cf/user/tokens/verify', { headers: { authorization: 'Bearer ' + fresh } }), env, params: { path: ['user', 'tokens', 'verify'] } });
    assert.equal(withNew.status, 200);
    const body = await withNew.json();
    assert.equal(body.result.id, t.id);
    assert.equal(body.result.status, 'active');

    /* the old secret is dead the moment it is rolled, so a rotation that must overlap cannot use roll */
    const dead = await relay({ request: new Request(BASE + '/api/cf/user/tokens/verify', { headers: { authorization: 'Bearer ' + t.value } }), env, params: { path: ['user', 'tokens', 'verify'] } });
    assert.equal(dead.status, 400);
    assert.match((await dead.json()).errors[0].message, /Invalid API Token/);
  });

  test('rotate with overlap: a second token is minted, the old one is deleted when the overlap ends', async () => {
    const group = (await cf('user/tokens/permission_groups')).json.result[0].id;
    const first = (await cf('accounts/' + ACCOUNT + '/tokens', { method: 'POST', body: { name: 'app', policies: policy(group) } })).json.result;
    const f1 = sha(first.value);
    await reg('register', { method: 'POST', body: { fp_full: f1, site: 'app.example', label: 'app', account_id: ACCOUNT, token_id: first.id, scope: ['Cloudflare Pages:Edit'] } });

    clock = T0 + DAY;
    const second = (await cf('accounts/' + ACCOUNT + '/tokens', { method: 'POST', body: { name: 'app-2', policies: policy(group) } })).json.result;
    const f2 = sha(second.value);
    assert.notEqual(f2, f1);
    const rotated = await reg('rotate', { method: 'POST', body: { fp: f1.slice(0, 8), new_fp_full: f2, new_token_id: second.id, overlap_hours: 24 } });
    assert.equal(rotated.status, 200);
    assert.equal(rotated.json.new, f2.slice(0, 8));
    assert.equal(rotated.json.old_stops_at, T0 + DAY + 24 * H);

    clock = T0 + DAY + H;
    const during = await reg('state');
    assert.equal(during.json.keys.find(k => k.fp === f1.slice(0, 8)).status, 'retiring');
    assert.equal(during.json.keys.find(k => k.fp === f2.slice(0, 8)).status, 'active');

    /* the overlap ends: the old token is deleted at Cloudflare and the register says revoked */
    const del = await cf('accounts/' + ACCOUNT + '/tokens/' + first.id, { method: 'DELETE' });
    assert.equal(del.status, 200);
    const gone = await relay({ request: new Request(BASE + '/api/cf/user/tokens/verify', { headers: { authorization: 'Bearer ' + first.value } }), env, params: { path: ['user', 'tokens', 'verify'] } });
    assert.equal(gone.status, 400, 'the old token no longer verifies');

    clock = T0 + DAY + 25 * H;
    const after = await reg('state');
    assert.equal(after.json.keys.find(k => k.fp === f1.slice(0, 8)).status, 'revoked');
    assert.equal(after.json.chain.ok, true, 'the whole history still verifies');
  });

  test('the live path is shut until it is authorised', async () => {
    const live = { ...env, CF_PROVIDER: 'live' };
    const r = await cf('accounts', { e: live });
    assert.equal(r.status, 403);
    assert.equal(r.json.error, 'live_cloudflare_not_authorised');
    const ping = await cf('__ping', { e: live });
    assert.equal(ping.json.provider, 'locked');
  });

  test('the relay refuses paths and methods it does not need', async () => {
    assert.equal((await cf('accounts/notahex/tokens')).status, 403);
    assert.equal((await cf('user/tokens')).status, 403);
    assert.equal((await cf('accounts', { method: 'PATCH', body: {} })).status, 405);
    assert.equal((await cf('accounts', { origin: 'https://evil.example' })).status, 403);
  });
});

describe('the gate', () => {
  const req = p => new Request(BASE + p);
  test('fails closed with no gate binding, for the page and for the API', async () => {
    assert.equal((await gate({ request: req('/'), env: {}, next: async () => new Response('page') })).status, 503);
    assert.equal((await gate({ request: req('/api/registry/state'), env: {}, next: async () => new Response('{}') })).status, 503);
  });
  test('a passing gate hands through, and its headers are kept', async () => {
    const PAGEGATE = { fetch: async () => new Response(null, { status: 204, headers: { 'x-pagegate-pass': '1', 'x-pagegate-role': 'owner' } }) };
    const r = await gate({ request: req('/api/registry/state'), env: { PAGEGATE }, next: async () => new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }) });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-pagegate-role'), 'owner');
  });
  test('a refused gate never reaches the page', async () => {
    const PAGEGATE = { fetch: async () => new Response('login', { status: 401 }) };
    let called = false;
    const r = await gate({ request: req('/api/registry/state'), env: { PAGEGATE }, next: async () => { called = true; return new Response('secret'); } });
    assert.equal(r.status, 401);
    assert.equal(called, false);
  });
});

/* The fault this pair exists to catch: something that reports success while the thing it describes is
   absent. mode used to say reachable:true as a constant, and the deploy scripts asked a health path
   that does not exist, so both could pass with no register behind them. */
describe('a status answer that can fail', () => {
  test('mode says reachable only when the database answered, and names the mock', async () => {
    const ok = await reg('mode');
    assert.equal(ok.status, 200);
    assert.equal(ok.json.reachable, true, 'the sqlite database in this test answers SELECT 1');
    assert.equal(ok.json.demo, true, 'the provider here is the mock, and the answer has to say so');

    const down = { prepare() { throw new Error('database is not answering'); } };
    const bad = await reg('mode', { e: { DB: down, CF_PROVIDER: 'mock' } });
    assert.equal(bad.status, 200, 'mode answers even when the store is down; a monitor needs an answer');
    assert.equal(bad.json.reachable, false, 'and the answer is false, not a constant true');
    assert.match(bad.json.error, /not answering/);
  });

  test('health is 200 only when the register queries, 503 when it cannot', async () => {
    const req = new Request(BASE + '/api/health');
    const up = await health({ request: req, env });
    const upBody = await up.json();
    assert.equal(up.status, 200);
    assert.equal(upBody.ok, true);
    assert.equal(upBody.demo, true, 'a mock provider is named in the health answer');
    assert.equal(typeof upBody.keys, 'number', 'the count came from a real query');

    const none = await health({ request: req, env: { CF_PROVIDER: 'mock' } });
    const noneBody = await none.json();
    assert.equal(none.status, 503, 'no database bound is not a healthy deploy');
    assert.equal(noneBody.ok, false);
    assert.match(noneBody.error, /no database bound/);

    const broken = await health({ request: req, env: { DB: { prepare() { throw new Error('gone'); } } } });
    assert.equal(broken.status, 503);
    assert.equal((await broken.json()).ok, false);
  });
});

/* The relay was the one place a header-less client could write: reads may come from a server that has
   no origin to send, writes may not, because every browser sends one. */
describe('the relay refuses a write with no origin', () => {
  test('a write needs the site origin; a read does not', async () => {
    const read = await cf('accounts', { origin: null });
    assert.equal(read.status, 200, 'a read from a client with no origin is still a read');

    const write = await cf('accounts/' + ACCOUNT + '/tokens', { method: 'POST', origin: null, body: { name: 't', policies: policy('c8fed203ed3043cba015a93ad1616f1f') } });
    assert.equal(write.status, 403);
    assert.equal(write.json.error, 'relay_origin');

    const foreign = await cf('accounts/' + ACCOUNT + '/tokens', { method: 'POST', origin: 'https://elsewhere.example', body: { name: 't', policies: policy('c8fed203ed3043cba015a93ad1616f1f') } });
    assert.equal(foreign.status, 403, 'another site cannot drive the relay either');

    const own = await cf('accounts/' + ACCOUNT + '/tokens', { method: 'POST', body: { name: 't', policies: policy('c8fed203ed3043cba015a93ad1616f1f') } });
    assert.notEqual(own.status, 403, 'the page itself is not refused by the origin rule');
    assert.notEqual(own.json && own.json.error, 'relay_origin');
  });
});

/* The settings row lived in a table nothing created, so on a fresh database the save answered 502 and
   the read answered defaults. Both looked like an empty state rather than a broken one. */
describe('the interface settings survive a fresh database', () => {
  test('a theme saved on a new register reads back, and a write needs the site origin', async () => {
    await db.prepare('DELETE FROM pgk_meta').run();
    const call = async (method, origin, body) => {
      const headers = { 'content-type': 'application/json' }; if (origin) headers.origin = origin;
      const req = new Request(BASE + '/api/studio/ui', { method, headers, body: body ? JSON.stringify(body) : undefined });
      const res = await studio({ request: req, env, params: { path: ['ui'] } });
      return { status: res.status, json: await res.json() };
    };
    assert.equal((await call('GET')).json.source, 'defaults', 'a fresh register has no settings row');
    assert.equal((await call('POST', null, { theme: 'dark' })).status, 403, 'no origin, no write');
    const saved = await call('POST', BASE, { theme: 'dark' });
    assert.equal(saved.status, 200, 'the table exists on a fresh database, so the save lands');
    assert.equal(saved.json.ui.theme, 'dark');
    const after = await call('GET');
    assert.equal(after.json.source, 'register');
    assert.equal(after.json.ui.theme, 'dark');
  });
});

/* A revocation could not say why: register took a note, revoke wrote a constant. */
describe('a revocation can carry its reason', () => {
  test('the note given is the note logged, and no note still reads as before', async () => {
    const a = await reg('register', { method: 'POST', body: { site: 'note-one.example', fp: 'aaaabbbb' } });
    assert.equal(a.status, 200);
    const withNote = await reg('revoke', { method: 'POST', body: { fp: 'aaaabbbb', note: 'probe by the readiness audit; not a real key' } });
    assert.equal(withNote.status, 200);
    const b = await reg('register', { method: 'POST', body: { site: 'note-two.example', fp: 'ccccdddd' } });
    assert.equal(b.status, 200);
    assert.equal((await reg('revoke', { method: 'POST', body: { fp: 'ccccdddd' } })).status, 200);
    const log = await reg('log?limit=10');
    const rows = log.json.rows || [];
    const one = rows.find(r => r.fp === 'aaaabbbb' && r.event === 'revoke');
    const two = rows.find(r => r.fp === 'ccccdddd' && r.event === 'revoke');
    assert.equal(one.note, 'probe by the readiness audit; not a real key');
    assert.equal(two.note, 'immediate', 'no note keeps the old words');
  });
});
