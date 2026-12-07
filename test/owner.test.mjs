import test, { describe, before, after } from 'node:test'; import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const T0 = Date.parse('2026-12-06T00:00:00Z'), rej = async (p, st, re) => assert.rejects(p, e => e.status === st && (!re || re.test(e.message)));
const BACKENDS = [['sqlite', async () => sqliteAdapter(join(tmpdir(), 'pgk-owner-' + process.pid + '.db'))]];
if (process.env.PGK_TEST_PG) BACKENDS.push(['postgres', async () => (await import('../adapters/postgres.mjs')).postgresAdapter(process.env.PGK_TEST_PG)]);
if (process.env.PGK_TEST_MYSQL) BACKENDS.push(['mysql', async () => (await import('../adapters/mysql.mjs')).mysqlAdapter(process.env.PGK_TEST_MYSQL)]);
export const resetAll = async d => { for (const x of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts']) await d.prepare('DROP TABLE IF EXISTS ' + x).run(); await C.init(d); return d; };
for (const [BN, open] of BACKENDS) describe('owner ' + BN, () => {
  let db; before(async () => { db = await resetAll(await open()); }); after(async () => { await db.close(); });
  test('register with an owner; state shows it', async () => {
    await C.register(db, T0, { site: 'o1.example', fp: 'a1a1a1a1', owner: 'Priya' });
    const s = await C.state(db, T0); assert.equal(s.keys.find(k => k.fp === 'a1a1a1a1').owner, 'Priya');
  });
  test('owner label is validated; key-like values do not belong there', async () => {
    await rej(C.register(db, T0, { site: 'o2.example', fp: 'b2b2b2b2', owner: 'x'.repeat(41) }), 422, /owner/);
    await rej(C.register(db, T0, { site: 'o2.example', fp: 'b2b2b2b2', owner: '<script>' }), 422, /owner/);
    await rej(C.setOwner(db, T0, { fp: 'a1a1a1a1', owner: 5 }), 422);
  });
  test('set, change and clear the owner; each change is logged and the chain stays intact', async () => {
    await C.setOwner(db, T0, { fp: 'a1a1a1a1', owner: 'Ops team' });
    assert.equal((await C.state(db, T0)).keys[0].owner, 'Ops team');
    await C.setOwner(db, T0, { fp: 'a1a1a1a1', owner: '' });
    const s = await C.state(db, T0); assert.equal(s.keys.find(k => k.fp === 'a1a1a1a1').owner, null);
    assert.ok(s.log.some(r => r.event === 'owner-set' && /cleared/.test(r.note)));
    assert.equal((await C.verifyChain(db)).ok, true);
  });
  test('unknown key: 404; key values still refused', async () => {
    await rej(C.setOwner(db, T0, { fp: 'ffffffff', owner: 'x' }), 404);
    await rej(C.setOwner(db, T0, { fp: 'a1a1a1a1', owner: 'x', key: 'secretvalue' }), 422, /never accepted/);
  });
  test('rotate: the new key keeps the owner unless a new one is given', async () => {
    await C.setOwner(db, T0, { fp: 'a1a1a1a1', owner: 'Priya' });
    await C.rotate(db, T0, { fp: 'a1a1a1a1', new_fp: 'c3c3c3c3' });
    assert.equal((await C.state(db, T0)).keys.find(k => k.fp === 'c3c3c3c3').owner, 'Priya');
    await C.rotate(db, T0 + 1000, { fp: 'c3c3c3c3', new_fp: 'd4d4d4d4', owner: 'Dev team' });
    assert.equal((await C.state(db, T0 + 1000)).keys.find(k => k.fp === 'd4d4d4d4').owner, 'Dev team');
  });
  test('a database from before owners gets the column (migration)', async () => {
    const d2 = await open(); for (const x of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts']) await d2.prepare('DROP TABLE IF EXISTS ' + x).run();
    const old = { sqlite: 'CREATE TABLE pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, rotate_by INTEGER NOT NULL, revoked_at INTEGER, retire_at INTEGER, replaced_by TEXT)', postgres: 'CREATE TABLE pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT, retire_at BIGINT, replaced_by TEXT)', mysql: 'CREATE TABLE pgk_keys (id VARCHAR(20) PRIMARY KEY, site VARCHAR(63) NOT NULL, fp VARCHAR(8) NOT NULL UNIQUE, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT NULL, retire_at BIGINT NULL, replaced_by VARCHAR(20) NULL)' }[d2.dialect || 'sqlite'];
    await d2.prepare(old).run(); await d2.prepare('INSERT INTO pgk_keys (id,site,fp,created_at,rotate_by) VALUES (?,?,?,?,?)').bind('k-e5e5e5e5', 'old.example', 'e5e5e5e5', T0, T0 + 864e5).run();
    await C.init(d2); const s = await C.state(d2, T0); assert.equal(s.keys[0].fp, 'e5e5e5e5'); assert.equal(s.keys[0].owner, null);
    await C.setOwner(d2, T0, { fp: 'e5e5e5e5', owner: 'Legacy' }); await d2.close();
  });
});
