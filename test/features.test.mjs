import test, { describe, before, after } from 'node:test'; import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js';
import { makeSender, webhookUrl, textOf } from '../functions/_lib/alerts.js'; import { scanText, fingerprint } from '../lib/scan.js';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const T0 = Date.parse('2026-12-06T00:00:00Z'), DAY = 864e5, rej = async (p, st, re) => assert.rejects(p, e => e.status === st && (!re || re.test(e.message)));
const BACKENDS = [['sqlite', async () => sqliteAdapter(join(tmpdir(), 'pgk-feat-' + process.pid + '.db'))]];
if (process.env.PGK_TEST_PG) BACKENDS.push(['postgres', async () => (await import('../adapters/postgres.mjs')).postgresAdapter(process.env.PGK_TEST_PG)]);
if (process.env.PGK_TEST_MYSQL) BACKENDS.push(['mysql', async () => (await import('../adapters/mysql.mjs')).mysqlAdapter(process.env.PGK_TEST_MYSQL)]);
const reset = async d => { for (const x of ['pgk_locks', 'pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts']) await d.prepare('DROP TABLE IF EXISTS ' + x).run(); await C.init(d); return d; };
for (const [BN, open] of BACKENDS) describe('features ' + BN, () => {
  let db; before(async () => { db = await reset(await open()); }); after(async () => { await db.close(); });
  test('decoy: pings like an unknown key, logs decoy-tripped, counts trips', async () => {
    await C.addDecoy(db, T0, { site: 'honey.example', fp: 'deadbeef', label: 'old .env' });
    const a = await C.ping(db, T0, { fp: 'deadbeef' }), u = await C.ping(db, T0, { fp: '99999999' });
    assert.deepEqual(a, u);
    const d = (await C.listDecoys(db)).decoys[0]; assert.equal(Number(d.trips), 1); assert.equal(Number(d.tripped_at), T0);
    assert.ok((await C.state(db, T0)).log.some(r => r.event === 'decoy-tripped' && r.fp === 'deadbeef'));
    assert.equal((await C.verifyChain(db)).ok, true);
  });
  test('decoy: validation, no clash with real keys, no duplicates, removal logged', async () => {
    await C.register(db, T0, { site: 'real.example', fp: '12121212' });
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: '12121212' }), 409);
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'deadbeef' }), 409);
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'nothex' }), 422);
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'cafe0001', key: 'x' }), 422, /never accepted/);
    await rej(C.addDecoy(db, T0, { site: 'honey.example', fp: 'cafe0001', label: '<b>' }), 422);
    await C.removeDecoy(db, T0, { fp: 'deadbeef' }); await rej(C.removeDecoy(db, T0, { fp: 'deadbeef' }), 404);
    assert.equal((await C.ping(db, T0, { fp: 'deadbeef' })).status, 'unknown'); assert.equal((await C.listDecoys(db)).decoys.length, 0);
  });
  test('decoy answers cannot be told apart from unknown (same fields)', async () => {
    await C.addDecoy(db, T0, { site: 'honey.example', fp: 'abad1dea' });
    assert.deepEqual(Object.keys(await C.ping(db, T0, { fp: 'abad1dea' })), Object.keys(await C.ping(db, T0, { fp: '77777777' })));
  });
  test('alerts: due-soon and overdue, owner included, de-duplicated for a day, retried after failure', async () => {
    db = await reset(db);
    await C.register(db, T0, { site: 'a.example', fp: 'a0a0a0a0', owner: 'Priya', rotate_by: new Date(T0 + 30 * DAY).toISOString() });
    assert.equal((await C.pendingAlerts(db, T0)).length, 0);
    const t1 = T0 + 25 * DAY, got = []; const send = async a => { got.push(a); };
    const r = await C.runAlerts(db, t1, send); assert.equal(r.sent, 1); assert.equal(got[0].kind, 'due-soon'); assert.equal(got[0].owner, 'Priya'); assert.equal(got[0].fp, 'a0a0a0a0');
    assert.equal((await C.runAlerts(db, t1 + 1000, send)).sent, 0);
    const t2 = t1 + DAY + 1000; assert.equal((await C.runAlerts(db, t2, send)).sent, 1);
    const t3 = T0 + 40 * DAY; const bad = async () => { throw new Error('down'); };
    assert.deepEqual(await C.runAlerts(db, t3, bad), { pending: 1, sent: 0, failed: 1 });
    assert.equal((await C.runAlerts(db, t3 + 1, send)).sent, 1); assert.equal(got.at(-1).kind, 'overdue');
    assert.equal((await C.verifyChain(db)).ok, true);
  });
  test('alerts: decoy trip and leak report each alert once per event', async () => {
    db = await reset(db); await C.register(db, T0, { site: 'b.example', fp: 'b0b0b0b0', owner: 'Ops' }); await C.addDecoy(db, T0, { site: 'honey.example', fp: 'd0d0d0d0' });
    const got = []; const send = async a => { got.push(a); };
    await C.ping(db, T0 + 10, { fp: 'd0d0d0d0' }); assert.equal((await C.runAlerts(db, T0 + 20, send)).sent, 1); assert.equal((await C.runAlerts(db, T0 + 30, send)).sent, 0);
    assert.deepEqual(await C.leakReport(db, T0 + 40, { fp: 'b0b0b0b0', rule: 'aws-access-key-id' }), { matched: true, site: 'b.example', owner: 'Ops' });
    assert.equal((await C.runAlerts(db, T0 + 50, send)).sent, 1); assert.deepEqual(got.map(g => g.kind), ['decoy-tripped', 'leak-found']);
    await C.ping(db, T0 + 60, { fp: 'd0d0d0d0' }); assert.equal((await C.runAlerts(db, T0 + 70, send)).sent, 1);
  });
  test('alerts: dry run sends nothing; no sender means nothing is marked sent', async () => {
    db = await reset(db); await C.register(db, T0, { site: 'c.example', fp: 'c0c0c0c0', rotate_by: new Date(T0 + 30 * DAY).toISOString() });
    const d = await C.runAlerts(db, T0 + 29 * DAY, null); assert.equal(d.dry, true); assert.equal(d.pending, 1);
    assert.equal((await C.pendingAlerts(db, T0 + 29 * DAY)).length, 1);
  });
  test('leak report: unknown fingerprint matches nothing; rule validated; values refused', async () => {
    assert.deepEqual(await C.leakReport(db, T0, { fp: 'f1f1f1f1', rule: 'jwt' }), { matched: false });
    await rej(C.leakReport(db, T0, { fp: 'c0c0c0c0', rule: 'Bad Rule' }), 422); await rej(C.leakReport(db, T0, { fp: 'c0c0c0c0', rule: 'jwt', value: 'x' }), 422);
    await rej(C.leakReport(db, T0, { fp: 'c0c0c0c0', rule: 'jwt', token: 'x' }), 422, /never accepted/);
  });
  test('import: dry run changes nothing; real run registers good rows, reports bad ones per row', async () => {
    db = await reset(db);
    const rows = [{ site: 'i1.example', fp: '10101010', owner: 'Priya' }, { site: 'i2.example', fp: 'bad' }, { site: 'i3.example', fp: '30303030', rotate_by: new Date(T0 + 60 * DAY).toISOString() }, { site: 'i1.example', fp: '10101010' }];
    const dr = await C.importKeys(db, T0, { rows, dry_run: true }); assert.equal(dr.valid, 2); assert.equal(dr.imported, 0); assert.equal((await C.state(db, T0)).keys.length, 0);
    const r = await C.importKeys(db, T0, { rows }); assert.equal(r.imported, 2); assert.equal(r.results[1].ok, false); assert.equal(r.results[3].ok, false);
    const s = await C.state(db, T0); assert.equal(s.keys.length, 2); assert.equal(s.keys.find(k => k.fp === '10101010').owner, 'Priya'); assert.ok(s.log.some(l => l.event === 'import'));
    assert.equal((await C.verifyChain(db)).ok, true);
  });
  test('import: csv, limits, and key values refused', async () => {
    db = await reset(db);
    const r = await C.importKeys(db, T0, { csv: 'site,fp,owner\ni4.example,40404040,Ops\ni5.example,50505050,' }); assert.equal(r.imported, 2);
    await rej(C.importKeys(db, T0, { csv: 'site,fp,key\na.example,60606060,sk_live_x' }), 422, /never accepted/);
    await rej(C.importKeys(db, T0, { csv: 'fp\n1' }), 422); await rej(C.importKeys(db, T0, {}), 422);
    await rej(C.importKeys(db, T0, { rows: Array.from({ length: 101 }, (_, i) => ({ site: 'x.example', fp: String(i).padStart(8, '0') })) }), 422, /100/);
    const x = await C.importKeys(db, T0, { rows: [{ site: 'j.example', fp: '70707070', secret: 'abc' }] }); assert.equal(x.imported, 0); assert.match(x.results[0].error, /never accepted/);
  });
});
describe('alerts helper', () => {
  test('webhook url rules: https only, http only to localhost, none when unset', () => {
    assert.equal(webhookUrl({}), null); assert.equal(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'http://evil.example/x' }), null); assert.equal(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'ftp://x' }), null);
    assert.ok(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'https://hooks.example/x' })); assert.ok(webhookUrl({ PGK_ALERT_WEBHOOK_URL: 'http://localhost:9/x' }));
  });
  test('sender posts JSON with a valid HMAC and no key material; failure throws', async () => {
    let seen; const f = async (u, o) => { seen = { u, o }; return { ok: true }; };
    await makeSender({ PGK_ALERT_WEBHOOK_URL: 'https://h.example/x', PGK_ALERT_SECRET: 's3cret' }, f)({ kind: 'overdue', fp: 'a0a0a0a0', site: 'a.example', owner: 'P', days_left: -2 });
    const { createHmac } = await import('node:crypto'); assert.equal(seen.o.headers['x-ingato-signature'], createHmac('sha256', 's3cret').update(seen.o.body).digest('hex'));
    assert.deepEqual(Object.keys(JSON.parse(seen.o.body)).sort(), ['days_left', 'fp', 'kind', 'owner', 'service', 'site', 'text', 'ts']);
    await assert.rejects(makeSender({ PGK_ALERT_WEBHOOK_URL: 'https://h.example/x' }, async () => ({ ok: false, status: 500 }))({ kind: 'overdue', fp: 'a0a0a0a0', site: 's' }));
    assert.equal(makeSender({}), null); assert.match(textOf({ kind: 'decoy-tripped', fp: 'd0d0d0d0' }), /decoy/);
  });
});
describe('scanner', () => {
  const AWS = 'AKIA' + 'IOSFODNN7EXAMPLE', GH = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
  test('finds known key shapes and returns only rule, line and fingerprint', async () => {
    const r = await scanText('x=1\nid ' + AWS + ' end\ntoken ' + GH + '\n');
    assert.deepEqual(r.map(x => [x.rule, x.line]), [['aws-access-key-id', 2], ['github-token', 3]]);
    assert.equal(r[0].fp, await fingerprint(AWS)); assert.ok(!JSON.stringify(r).includes(AWS) && !JSON.stringify(r).includes(GH));
    for (const x of r) assert.deepEqual(Object.keys(x).sort(), ['fp', 'line', 'rule']);
  });
  test('fingerprint is the first 8 hex of SHA-256', async () => { const { createHash } = await import('node:crypto'); assert.equal(await fingerprint('hello'), createHash('sha256').update('hello').digest('hex').slice(0, 8)); });
  test('ignores plain text, low-entropy assignments and ingato:ignore lines; finds a private key block and a high-entropy assignment', async () => {
    assert.equal((await scanText('hello world\npassword = "aaaaaaaaaaaaaaaaaaaaaaaa"\n' + AWS + ' ingato:ignore')).length, 0);
    const r = await scanText('-----BEGIN RSA PRIVATE KEY-----\napi_key: "Xk9fQ2mZ7pLw3RtVb8NcYh4Ud6"'); assert.deepEqual(r.map(x => x.rule), ['private-key-block', 'assigned-secret']);
  });
  test('same value twice on one line is one finding', async () => { assert.equal((await scanText(AWS + ' ' + AWS)).length, 1); });
});
