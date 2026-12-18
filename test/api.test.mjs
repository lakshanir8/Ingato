/* The HTTP layer, tested as the pages call it: a Request in, a Response out.

   These hold the gates that matter more than the happy path — a test send needs the phrase, a run
   needs the operator's secret and an armed deployment, a write needs this site's Origin, and the
   scan can only ever issue a GET. */
import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequest as alerts } from '../studio/functions/api/alerts/[[path]].js';
import { onRequest as importer } from '../studio/functions/api/import/[[path]].js';
import { onRequest as scan } from '../studio/functions/api/scan/[[path]].js';

const ORIGIN = 'https://test-ingato.pages.dev';

function fakeDb(rows = {}) {
  const calls = [];
  const stmt = (sql) => {
    const s = { sql, args: [], bind(...a) { s.args = a; return s; },
      async first() { calls.push({ sql, args: s.args }); return rows.first ? rows.first(sql, s.args) : null; },
      async run() { calls.push({ sql, args: s.args }); return { success: true }; },
      async all() { calls.push({ sql, args: s.args }); return { results: rows.all ? rows.all(sql, s.args) : [] }; } };
    return s;
  };
  return { calls, prepare: stmt, batch: async list => { list.forEach(x => calls.push({ sql: x.sql })); return []; } };
}

const req = (path, { method = 'GET', body, origin = ORIGIN, headers = {} } = {}) => new Request(ORIGIN + path, {
  method,
  headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const call = (handler, path, opts = {}, env = {}) => handler({ request: req(path, opts), env, params: { path: path.split('/').filter(Boolean).slice(2) } });

test('settings are off and empty on a fresh deployment', async () => {
  const env = { DB: fakeDb() };
  const r = await alerts({ request: req('/api/alerts/settings'), env, params: { path: ['settings'] } });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.settings.webhook.on, false);
  assert.equal(j.settings.email.on, false);
  assert.equal(j.settings.chat.on, false);
  assert.deepEqual(j.armed, []);
});

test('saving settings from another origin is refused', async () => {
  const env = { DB: fakeDb() };
  const r = await alerts({ request: req('/api/alerts/settings', { method: 'POST', origin: 'https://evil.example', body: { webhook: { on: true, url: 'https://x.example/y' } } }), env, params: { path: ['settings'] } });
  assert.equal(r.status, 403);
});

test('a switch with no destination is not saved as on', async () => {
  const env = { DB: fakeDb() };
  const r = await alerts({ request: req('/api/alerts/settings', { method: 'POST', body: { settings: { webhook: { on: true, url: '' } } } }), env, params: { path: ['settings'] } });
  const j = await r.json();
  assert.equal(j.ok, false);
  assert.equal(j.settings.webhook.on, false);
  assert.ok(j.errors.length);
});

test('a valid destination saves and arms exactly that channel', async () => {
  const db = fakeDb();
  const env = { DB: db };
  const r = await alerts({ request: req('/api/alerts/settings', { method: 'POST', body: { settings: { webhook: { on: true, url: 'https://hooks.example.com/ingato' }, cap: 5 } } }), env, params: { path: ['settings'] } });
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.deepEqual(j.armed, ['webhook']);
  assert.equal(j.settings.cap, 5);
  assert.ok(db.calls.some(c => /INSERT INTO alert_settings/.test(c.sql)));
});

test('a test send without the phrase sends nothing and says what to type', async () => {
  const env = { DB: fakeDb() };
  const r = await alerts({ request: req('/api/alerts/test', { method: 'POST', body: {} }), env, params: { path: ['test'] } });
  const j = await r.json();
  assert.equal(r.status, 428);
  assert.match(j.need, /send test now/);
  assert.equal(j.ok, false);
});

test('a test send with no armed channel is refused rather than sent to a default', async () => {
  const env = { DB: fakeDb() };
  const r = await alerts({ request: req('/api/alerts/test', { method: 'POST', body: { confirm: 'send test now' } }), env, params: { path: ['test'] } });
  assert.equal(r.status, 422);
  assert.match((await r.json()).error, /no channel has a destination/);
});

test('the cron path needs the secret, then an armed deployment', async () => {
  const env = { DB: fakeDb(), ALERTS_CRON_SECRET: 'shh' };
  const noSecret = await alerts({ request: req('/api/alerts/run', { method: 'POST' }), env, params: { path: ['run'] } });
  assert.equal(noSecret.status, 403);

  const wrong = await alerts({ request: req('/api/alerts/run', { method: 'POST', headers: { 'x-ingato-cron': 'nope' } }), env, params: { path: ['run'] } });
  assert.equal(wrong.status, 403);

  const armedButNotLive = await alerts({ request: req('/api/alerts/run', { method: 'POST', headers: { 'x-ingato-cron': 'shh' } }), env, params: { path: ['run'] } });
  assert.equal(armedButNotLive.status, 409);
  assert.match((await armedButNotLive.json()).error, /not armed/);
});

test('without a database the handlers say so instead of pretending', async () => {
  const r = await alerts({ request: req('/api/alerts/settings'), env: {}, params: { path: ['settings'] } });
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /no database bound/);
});

/* These two say what the handlers do with no register behind them, so the register is stubbed
   rather than reached: a test that needs the network is a test that fails on a train. */
async function withNoRegister(fn) {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: 'no register' }), { status: 404 });
  try { return await fn(); } finally { globalThis.fetch = real; }
}

test('import preview answers what would happen and writes nothing', async () => {
  const env = {};
  const body = { text: 'site,label,rotate_by,fingerprint\napp.example.com,Deploy,2027-01-31,3f9a1c2d\n', format: 'csv' };
  const r = await withNoRegister(() => importer({ request: req('/api/import/preview', { method: 'POST', body }), env, params: { path: ['preview'] } }));
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.report.counts.create, 1);
  assert.equal(j.register.ok, false, 'no register behind this deployment is reported, not hidden');
  assert.equal(j.report.create[0].fp, '3f9a1c2d');
});

test('import commit refuses to write with no register', async () => {
  const body = { text: 'site,label,rotate_by,fingerprint\napp.example.com,Deploy,2027-01-31,3f9a1c2d\n' };
  const r = await withNoRegister(() => importer({ request: req('/api/import/commit', { method: 'POST', body }), env: {}, params: { path: ['commit'] } }));
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /no register/);
});

test('import commit refuses a file with a value column before it touches the register', async () => {
  const body = { text: 'site,label,rotate_by,fingerprint,value\napp.example.com,Deploy,2027-01-31,3f9a1c2d,secret\n' };
  const r = await withNoRegister(() => importer({ request: req('/api/import/commit', { method: 'POST', body }), env: {}, params: { path: ['commit'] } }));
  assert.equal(r.status, 422);
  assert.match((await r.json()).error, /nothing was written/);
});

test('the scan issues one GET, keeps no token id, and refuses a bad account id', async () => {
  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), method: init?.method });
    if (String(url).endsWith('/api/registry/state')) return new Response(JSON.stringify({ keys: [] }), { status: 404 });
    return new Response(JSON.stringify({ success: true, result: [
      { id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', name: 'Pages deploy', status: 'active', expires_on: '2027-01-31T00:00:00Z' },
    ] }), { status: 200 });
  };
  try {
    const body = { account_id: '031a915f0c89229cace77490743ba4d4', token: 'x'.repeat(40) };
    const r = await scan({ request: req('/api/scan', { method: 'POST', body }), env: {} });
    const j = await r.json();
    assert.equal(r.status, 200);
    const cf = seen.find(s => s.url.includes('api.cloudflare.com'));
    assert.equal(cf.method, 'GET');
    assert.match(cf.url, /\/accounts\/031a915f0c89229cace77490743ba4d4\/tokens\?per_page=50$/);
    assert.ok(!JSON.stringify(j).includes('a1b2c3d4e5f60718293a4b5c6d7e8f90'));
    assert.equal(j.fresh, 1);

    const bad = await scan({ request: req('/api/scan', { method: 'POST', body: { account_id: 'nope', token: 'x'.repeat(40) } }), env: {} });
    assert.equal(bad.status, 422);
  } finally { globalThis.fetch = realFetch; }
});

test('the scan refuses a request from another origin and a missing token', async () => {
  const a = await scan({ request: req('/api/scan', { method: 'POST', origin: 'https://evil.example', body: { account_id: '0'.repeat(32), token: 'x'.repeat(40) } }), env: {} });
  assert.equal(a.status, 403);
  const b = await scan({ request: req('/api/scan', { method: 'POST', body: { account_id: '0'.repeat(32), token: '' } }), env: {} });
  assert.equal(b.status, 422);
});
