import './_no-network.mjs';
/* Findings and decoys in the register, as the leak and decoy pages call them.
   The property that matters: a finding is a fingerprint, a rule and a place. Nothing here can hold a value. */
import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import * as S from '../studio/functions/_lib/store.js';
import { onRequest as registry } from '../studio/functions/api/registry/[[path]].js';
import { signIn } from './_auth.mjs';

const T0 = Date.parse('2026-12-18T00:00:00Z');
const BASE = 'https://studio.example';
let db, clock, env, cookie;
before(async () => { db = sqliteAdapter(':memory:'); env = { DB: db, CF_PROVIDER: 'mock', STUDIO_CLOCK: () => clock }; });
after(async () => { await db.close(); });
beforeEach(async () => {
  clock = T0;
  for (const t of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_locks', 'pgk_leaks', 'pgk_decoys', 'pgk_users', 'pgk_sessions']) await db.prepare('DROP TABLE IF EXISTS ' + t).run();
  await S.init(db);
  /* A write belongs to a person with a role now, so every write in here is made by the owner. */
  cookie = await signIn(env, undefined, BASE);
});

async function reg(path, { method = 'GET', body } = {}) {
  const headers = { origin: BASE, cookie };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const [p, q] = path.split('?');
  const req = new Request(BASE + '/api/registry/' + p + (q ? '?' + q : ''), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await registry({ request: req, env, params: { path: p.split('/') } });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json };
}

const FP = 'a1b2c3d4';
const finding = { rule: 'aws-access-key', fp: FP, line: 12, place: 'pasted text', severity: 'high' };

describe('leak findings', () => {
  test('a finding is stored as rule, fingerprint, line and place', async () => {
    const add = await reg('leaks/add', { method: 'POST', body: { findings: [finding] } });
    assert.equal(add.status, 200);
    assert.equal(add.json.added, 1);
    const list = await reg('leaks');
    assert.equal(list.json.findings.length, 1);
    const row = list.json.findings[0];
    assert.equal(row.rule, 'aws-access-key');
    assert.equal(row.fp, FP);
    assert.equal(row.line, 12);
    assert.equal(row.place, 'pasted text');
    assert.equal(row.state, 'open');
    assert.equal(row.seen, 1);
    assert.ok(!('value' in row) && !('secret' in row), 'no column can hold a value');
  });

  test('seen again in the same place is one row with a count, not two rows', async () => {
    await reg('leaks/add', { method: 'POST', body: { findings: [finding] } });
    const again = await reg('leaks/add', { method: 'POST', body: { findings: [finding] } });
    assert.equal(again.json.bumped, 1);
    const list = await reg('leaks');
    assert.equal(list.json.findings.length, 1);
    assert.equal(list.json.findings[0].seen, 2);
  });

  test('the same fingerprint in another place is its own row', async () => {
    await reg('leaks/add', { method: 'POST', body: { findings: [finding] } });
    await reg('leaks/add', { method: 'POST', body: { findings: [{ ...finding, place: 'commit 4f2a1c' }] } });
    assert.equal((await reg('leaks')).json.findings.length, 2);
  });

  test('a rule with no fingerprint is refused, and nothing is stored', async () => {
    const bad = await reg('leaks/add', { method: 'POST', body: { findings: [{ rule: 'aws-access-key', place: 'x' }] } });
    assert.equal(bad.status, 422);
    assert.equal((await reg('leaks')).json.findings.length, 0);
  });

  test('a fingerprint that is not hex is refused', async () => {
    const bad = await reg('leaks/add', { method: 'POST', body: { findings: [{ rule: 'r', fp: 'AKIAIOSFODNN7EXAMPLE', place: 'x' }] } });
    assert.equal(bad.status, 422);
  });

  test('resolve closes a row and reopen brings it back', async () => {
    await reg('leaks/add', { method: 'POST', body: { findings: [finding] } });
    const id = (await reg('leaks')).json.findings[0].id;
    await reg('leaks/resolve', { method: 'POST', body: { id } });
    assert.equal((await reg('leaks')).json.findings.length, 0);
    assert.equal((await reg('leaks?state=all')).json.findings.length, 1);
    await reg('leaks/resolve', { method: 'POST', body: { id, reopen: true } });
    assert.equal((await reg('leaks')).json.findings.length, 1);
  });

  test('a write from another origin is refused', async () => {
    const req = new Request(BASE + '/api/registry/leaks/add', { method: 'POST', headers: { origin: 'https://elsewhere.example', 'content-type': 'application/json' }, body: JSON.stringify(finding) });
    const res = await registry({ request: req, env, params: { path: ['leaks', 'add'] } });
    assert.equal(res.status, 403);
  });
});

describe('decoy keys', () => {
  test('a decoy is a fingerprint with a label, and it retires rather than disappears', async () => {
    const add = await reg('decoys/add', { method: 'POST', body: { fp: 'deadbeef', label: 'prod fallback', site: 'alpha.test' } });
    assert.equal(add.status, 200);
    const list = await reg('decoys');
    assert.equal(list.json.decoys.length, 1);
    assert.equal(list.json.decoys[0].state, 'planted');
    assert.equal(list.json.decoys[0].label, 'prod fallback');
    const id = list.json.decoys[0].id;
    await reg('decoys/remove', { method: 'POST', body: { id } });
    const after = await reg('decoys');
    assert.equal(after.json.decoys.length, 1);
    assert.equal(after.json.decoys[0].state, 'retired');
  });

  test('the same fingerprint twice is one decoy', async () => {
    await reg('decoys/add', { method: 'POST', body: { fp: 'deadbeef', label: 'one' } });
    const again = await reg('decoys/add', { method: 'POST', body: { fp: 'deadbeef', label: 'two' } });
    assert.equal(again.json.existing, true);
    assert.equal((await reg('decoys')).json.decoys.length, 1);
  });

  test('a decoy value is not accepted where a fingerprint belongs', async () => {
    const bad = await reg('decoys/add', { method: 'POST', body: { fp: 'ingato_dcy_9f2b8c1d', label: 'x' } });
    assert.equal(bad.status, 422);
  });
});
