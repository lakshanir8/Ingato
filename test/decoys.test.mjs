import './_no-network.mjs';
/* The engine half of gaps 3 and 4: decoy keys in the register, a decoy answering a ping exactly like an unknown key while
   logging decoy-tripped, the leak report endpoint, and the alert pipeline that carries a decoy trip to the owner.
   Ported from test/features.test.mjs on the console branch, adapted to this branch's core (no owner column here), and run
   on every database the suite runs on. */

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import * as C from '../functions/_lib/core.js';
import { makeSender, webhookUrl, textOf } from '../functions/_lib/alerts.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const T0 = Date.parse('2026-12-06T00:00:00Z'), DAY = 864e5;
const rej = async (p, st, re) => assert.rejects(p, e => e.status === st && (!re || re.test(e.message)));

const BACKENDS = [['sqlite', async () => sqliteAdapter(join(tmpdir(), 'pgk-decoy-' + process.pid + '.db'))]];
if (process.env.PGK_TEST_PG) BACKENDS.push(['postgres', async () => (await import('../adapters/postgres.mjs')).postgresAdapter(process.env.PGK_TEST_PG)]);
if (process.env.PGK_TEST_MYSQL) BACKENDS.push(['mysql', async () => (await import('../adapters/mysql.mjs')).mysqlAdapter(process.env.PGK_TEST_MYSQL)]);
const TABLES = ['pgk_locks', 'pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts'];
const reset = async d => { for (const x of TABLES) await d.prepare('DROP TABLE IF EXISTS ' + x).run(); await C.init(d); return d; };

for (const [BN, open] of BACKENDS) describe('decoys and alerts ' + BN, () => {
  let db;
  before(async () => { db = await reset(await open()); });
  after(async () => { await db.close(); });

  test('decoy: a ping answers like an unknown key, logs decoy-tripped, counts trips', async () => {
    db = await reset(db);
    await C.addDecoy(db, T0, { site: 'honey.example', fp: 'deadbeef', label: 'old .env' });
    const a = await C.ping(db, T0, { fp: 'deadbeef' }), u = await C.ping(db, T0, { fp: '99999999' });
    assert.deepEqual(a, u);
    const d = (await C.listDecoys(db)).decoys[0];
    assert.equal(Number(d.trips), 1);
    assert.equal(Number(d.tripped_at), T0);
    assert.ok((await C.state(db, T0)).log.some(r => r.event === 'decoy-tripped' && r.fp === 'deadbeef'));
    assert.equal((await C.verifyChain(db)).ok, true);
  });

  test('decoy: validation, no clash with a real key, no duplicates, removal logged', async () => {
    db = await reset(db);
    await C.register(db, T0, { site: 'real.example', fp: '12121212' });
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: '12121212' }), 409, /real key/);
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'deadbeef', label: '<b>' }), 422);
    await rej(C.addDecoy(db, T0, { site: 'not a site', fp: 'deadbeef' }), 422);
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'cafe0001', key: 'x' }), 422, /never accepted/);
    await C.addDecoy(db, T0, { site: 'honey.example', fp: 'deadbeef', label: 'old .env' });
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'deadbeef' }), 409, /already planted/);
    await C.removeDecoy(db, T0, { fp: 'deadbeef' });
    await rej(C.removeDecoy(db, T0, { fp: 'deadbeef' }), 404);
    assert.equal((await C.ping(db, T0, { fp: 'deadbeef' })).status, 'unknown');
    assert.equal((await C.listDecoys(db)).decoys.length, 0);
    assert.ok((await C.state(db, T0)).log.some(r => r.event === 'decoy-removed'));
  });

  test('decoy: at most 200 decoys', async () => {
    db = await reset(db);
    for (let i = 0; i < 200; i++) await C.addDecoy(db, T0, { site: 'honey.example', fp: i.toString(16).padStart(8, '0') });
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'ffffffff' }), 409, /200/);
  });

  test('decoy: a ping of one cannot be told apart from a ping of an unknown key', async () => {
    db = await reset(db);
    await C.addDecoy(db, T0, { site: 'honey.example', fp: 'abad1dea' });
    assert.deepEqual(Object.keys(await C.ping(db, T0, { fp: 'abad1dea' })), Object.keys(await C.ping(db, T0, { fp: '77777777' })));
  });

  test('alerts: due-soon and overdue, de-duplicated for a day, retried after a failure', async () => {
    db = await reset(db);
    await C.register(db, T0, { site: 'a.example', fp: 'a0a0a0a0', rotate_by: new Date(T0 + 30 * DAY).toISOString() });
    assert.equal((await C.pendingAlerts(db, T0)).length, 0);
    const t1 = T0 + 25 * DAY, got = []; const send = async a => { got.push(a); };
    const r = await C.runAlerts(db, t1, send);
    assert.equal(r.sent, 1);
    assert.equal(got[0].kind, 'due-soon');
    assert.equal(got[0].fp, 'a0a0a0a0');
    assert.equal((await C.runAlerts(db, t1 + 1000, send)).sent, 0);
    const t2 = t1 + DAY + 1000;
    assert.equal((await C.runAlerts(db, t2, send)).sent, 1);
    const t3 = T0 + 40 * DAY; const bad = async () => { throw new Error('down'); };
    assert.deepEqual(await C.runAlerts(db, t3, bad), { pending: 1, sent: 0, failed: 1 });
    assert.equal((await C.runAlerts(db, t3 + 1, send)).sent, 1);
    assert.equal(got.at(-1).kind, 'overdue');
    assert.equal((await C.verifyChain(db)).ok, true);
  });

  test('alerts: a decoy trip and a leak report each alert once per event', async () => {
    db = await reset(db);
    await C.register(db, T0, { site: 'b.example', fp: 'b0b0b0b0' });
    await C.addDecoy(db, T0, { site: 'honey.example', fp: 'd0d0d0d0', label: 'wiki page' });
    const got = []; const send = async a => { got.push(a); };
    await C.ping(db, T0 + 10, { fp: 'd0d0d0d0' });
    assert.equal((await C.runAlerts(db, T0 + 20, send)).sent, 1);
    assert.equal((await C.runAlerts(db, T0 + 30, send)).sent, 0);
    assert.deepEqual(await C.leakReport(db, T0 + 40, { fp: 'b0b0b0b0', rule: 'aws-access-key-id' }), { matched: true, site: 'b.example' });
    assert.equal((await C.runAlerts(db, T0 + 50, send)).sent, 1);
    assert.deepEqual(got.map(g => g.kind), ['decoy-tripped', 'leak-found']);
    await C.ping(db, T0 + 60, { fp: 'd0d0d0d0' });
    assert.equal((await C.runAlerts(db, T0 + 70, send)).sent, 1);
  });

  test('alerts: a dry run sends nothing, and no sender marks nothing sent', async () => {
    db = await reset(db);
    await C.register(db, T0, { site: 'c.example', fp: 'c0c0c0c0', rotate_by: new Date(T0 + 30 * DAY).toISOString() });
    const d = await C.runAlerts(db, T0 + 29 * DAY, null);
    assert.equal(d.dry, true);
    assert.equal(d.pending, 1);
    assert.equal((await C.pendingAlerts(db, T0 + 29 * DAY)).length, 1);
  });

  test('leak report: an unknown fingerprint matches nothing; the rule is validated; values are refused', async () => {
    db = await reset(db);
    await C.register(db, T0, { site: 'c.example', fp: 'c0c0c0c0' });
    assert.deepEqual(await C.leakReport(db, T0, { fp: 'f1f1f1f1', rule: 'jwt' }), { matched: false });
    await rej(C.leakReport(db, T0, { fp: 'c0c0c0c0', rule: 'Bad Rule' }), 422);
    await rej(C.leakReport(db, T0, { fp: 'c0c0c0c0', rule: 'jwt', value: 'x' }), 422);
    await rej(C.leakReport(db, T0, { fp: 'c0c0c0c0', rule: 'jwt', token: 'x' }), 422, /never accepted/);
  });

  test('leak report: one log row per key per ten minutes, so a loop cannot flood the log', async () => {
    db = await reset(db);
    await C.register(db, T0, { site: 'd.example', fp: 'd1d1d1d1' });
    for (let i = 0; i < 5; i++) await C.leakReport(db, T0 + i, { fp: 'd1d1d1d1', rule: 'jwt' });
    const rows = (await C.state(db, T0 + 10)).log.filter(r => r.event === 'leak-found');
    assert.equal(rows.length, 1);
    await C.leakReport(db, T0 + 601000, { fp: 'd1d1d1d1', rule: 'jwt' });
    assert.equal((await C.state(db, T0 + 601001)).log.filter(r => r.event === 'leak-found').length, 2);
  });

  test('the api routes answer for decoys, the leak report and alerts', async () => {
    db = await reset(db);
    const { onRequest } = await import('../functions/api/[[path]].js');
    const call = async (method, path, body, headers = {}) => {
      const url = 'https://ingato.test/api/' + path;
      const req = new Request(url, { method, headers: { origin: 'https://ingato.test', 'content-type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const res = await onRequest({ request: req, env: { DB: db }, params: { path: path.split('/') } });
      return { status: res.status, body: await res.json() };
    };
    assert.equal((await call('POST', 'decoy/add', { site: 'honey.example', fp: 'abcd1234', label: 'old .env' })).status, 200);
    const list = await call('GET', 'decoys');
    assert.equal(list.body.decoys.length, 1);
    assert.equal((await call('POST', 'leak/report', { fp: 'abcd1234', rule: 'jwt' })).body.matched, false);
    assert.equal((await call('POST', 'leak/report', { fp: 'abcd1234', rule: 'jwt' }, { origin: 'https://other.test' })).status, 403);
    assert.equal((await call('POST', 'decoy/add', { site: 'honey.example', fp: 'eeee0000' }, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await call('POST', 'decoy/remove', { fp: 'abcd1234' })).status, 200);
    assert.equal((await call('GET', 'alerts')).body.webhook, false);
    const dry = await call('POST', 'alerts/run', { dry_run: true });
    assert.equal(dry.body.dry, true);
  });
});

describe('the alert message', () => {
  test('webhook url rules: https only, http only to localhost, none when unset', () => {
    assert.equal(webhookUrl({}), null);
    assert.equal(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'http://evil.example/x' }), null);
    assert.equal(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'ftp://x' }), null);
    assert.ok(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'https://hooks.example/x' }));
    assert.ok(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'http://localhost:9/x' }));
  });

  test('the sender posts JSON with a valid HMAC and no key material; a failure throws', async () => {
    let seen;
    const f = async (u, o) => { seen = { u, o }; return { ok: true }; };
    await makeSender({ PGK_ALERT_WEBHOOK_URL: 'https://h.example/x', PGK_ALERT_SECRET: 's3cret' }, f)({ kind: 'decoy-tripped', fp: 'a0a0a0a0', site: 'honey.example' });
    const { createHmac } = await import('node:crypto');
    assert.equal(seen.o.headers['x-ingato-signature'], createHmac('sha256', 's3cret').update(seen.o.body).digest('hex'));
    assert.deepEqual(Object.keys(JSON.parse(seen.o.body)).sort(), ['days_left', 'fp', 'kind', 'owner', 'service', 'site', 'text', 'ts']);
    await assert.rejects(makeSender({ PGK_ALERT_WEBHOOK_URL: 'https://h.example/x' }, async () => ({ ok: false, status: 500 }))({ kind: 'overdue', fp: 'a0a0a0a0', site: 's' }));
    assert.equal(makeSender({}), null);
    assert.match(textOf({ kind: 'decoy-tripped', fp: 'd0d0d0d0' }), /decoy/);
    assert.match(textOf({ kind: 'leak-found', fp: 'd0d0d0d0' }), /scan found/);
  });
});
