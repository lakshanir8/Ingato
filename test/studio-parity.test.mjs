import './_no-network.mjs';
/* The Studio register and Ingato's own core are the same register, not two. They share the pgk_*
   tables, the same canonical row string and the same hash, so a row written by one verifies under the
   other, and the two status functions cannot drift apart without this failing. */
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import * as S from '../studio/functions/_lib/store.js';
import * as C from '../functions/_lib/core.js';
import { POLICY, lifecycle } from '../studio/functions/_lib/policy.js';

const DAY = 864e5, H = 36e5, T0 = Date.parse('2026-12-18T00:00:00Z');

describe('one register, two entry points', () => {
  let db;
  before(async () => { db = sqliteAdapter(':memory:'); await S.init(db); });
  after(async () => { await db.close(); });

  test('the policy numbers are the same in both', () => {
    assert.deepEqual({ ...POLICY }, { ...C.POLICY });
  });

  test('a key written by the Studio verifies and reads under Ingato core', async () => {
    await S.register(db, T0, { site: 'shared.example', fp: 'abcde123', label: 'written by studio' });
    const v = await C.verifyChain(db);
    assert.equal(v.ok, true, 'the core re-hashes the studio row and agrees');
    const st = await C.state(db, T0);
    assert.equal(st.keys.length, 1);
    assert.equal(st.keys[0].status, 'active');
  });

  test('a key written by Ingato core verifies and reads under the Studio', async () => {
    await C.register(db, T0 + 1, { site: 'core.example', fp: 'abcde124' });
    assert.equal((await S.verifyChain(db)).ok, true);
    const st = await S.state(db, T0 + 1);
    assert.equal(st.keys.length, 2);
    assert.equal(st.keys.find(k => k.site === 'core.example').status, 'active');
    assert.equal(st.keys.find(k => k.site === 'core.example').label, '', 'the core row simply has no label');
  });

  test('the two status functions agree on every state and every boundary', async () => {
    const keys = [
      { rotate_by: T0 + 30 * DAY, revoked_at: null, retire_at: null },
      { rotate_by: T0 + 14 * DAY, revoked_at: null, retire_at: null },
      { rotate_by: T0 - 1, revoked_at: null, retire_at: null },
      { rotate_by: T0 + 30 * DAY, revoked_at: null, retire_at: T0 + H },
      { rotate_by: T0 + 30 * DAY, revoked_at: null, retire_at: T0 - 1 },
      { rotate_by: T0 + 30 * DAY, revoked_at: T0, retire_at: T0 },
      { rotate_by: T0 + 30 * DAY, revoked_at: T0 + DAY, retire_at: T0 + DAY },
    ];
    for (const k of keys) for (const now of [T0, T0 + H, T0 + 14 * DAY, T0 + 15 * DAY, T0 + 31 * DAY]) {
      assert.equal(lifecycle(k, now), C.status(k, now), JSON.stringify({ k, now }));
    }
  });
});
