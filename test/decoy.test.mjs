import './_no-network.mjs';
/* Decoy keys: the value is inert by construction, the checksum catches a tampered copy, two decoys never collide, and the
   store that keeps the watch never keeps the value. */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateDecoy, verifyDecoy, isDecoyShape, publicDecoy, DECOY_RE, base32 } from '../studio/assets/lib/decoy.js';
import { fingerprint } from '../studio/assets/lib/fingerprint.js';
import { scanText, RULES } from '../studio/assets/lib/scan.js';
import { createLeakStore } from '../studio/assets/lib/leaks-store.js';

describe('the value', () => {
  test('has the reserved shape and a checksum that verifies', async () => {
    const d = await generateDecoy({ label: 'canary' });
    assert.match(d.value, DECOY_RE);
    assert.equal(isDecoyShape(d.value), true);
    assert.deepEqual(await verifyDecoy(d.value), { ok: true, payload: d.payload });
  });

  test('a changed character fails the checksum', async () => {
    const d = await generateDecoy({ label: 'canary' });
    const body = d.payload.slice(0, 31) + (d.payload[31] === 'a' ? 'b' : 'a');
    assert.equal((await verifyDecoy(d.value.replace(d.payload, body))).ok, false);
  });

  test('a checksum that does not belong to the payload is refused', async () => {
    const d = await generateDecoy();
    const other = await generateDecoy();
    assert.equal((await verifyDecoy(d.value.slice(0, -4) + other.check)).ok, false);
  });

  test('anything outside the namespace is not a decoy', async () => {
    assert.equal((await verifyDecoy('ghp_' + 'a'.repeat(36))).ok, false);
    assert.equal(isDecoyShape('ingato_dcy_short.abcd'), false);
    assert.equal(isDecoyShape(''), false);
  });

  test('fp is the register fingerprint of the value', async () => {
    const d = await generateDecoy();
    assert.equal(d.fp, await fingerprint(d.value));
    assert.match(d.fp, /^[0-9a-f]{8}$/);
  });

  test('two hundred decoys are two hundred different values', async () => {
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const d = await generateDecoy({ label: `c${i}` });
      assert.ok(!seen.has(d.value), 'a decoy value repeated');
      seen.add(d.value);
    }
    assert.equal(seen.size, 200);
  });

  test('no provider rule matches a decoy: the only rule it trips is the decoy rule', async () => {
    const d = await generateDecoy({ label: 'x' });
    const res = await scanText(d.value);
    assert.deepEqual(res.map(f => f.rule), ['ingato-decoy']);
    for (const r of RULES.filter(r => r.id !== 'ingato-decoy')) {
      r.re.lastIndex = 0;
      assert.equal(r.re.test(d.value), false, `${r.id} matched a decoy`);
    }
  });

  test('the base32 encoder is the shape the rule expects', () => {
    assert.equal(base32(new Uint8Array([0, 0, 0, 0, 0])), 'aaaaaaaa');
    assert.match(base32(new Uint8Array(20)), /^[a-z2-7]{32}$/);
  });
});

describe('what the store keeps', () => {
  test('publicDecoy drops the value and keeps the fingerprint', async () => {
    const d = await generateDecoy({ label: 'canary' });
    const kept = publicDecoy(d);
    assert.equal(kept.value, undefined);
    assert.equal(kept.fp, d.fp);
    assert.equal(kept.label, 'canary');
  });

  test('addDecoy never stores the value, even when it is handed one', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'billing canary' });
    store.addDecoy({ ...d, planted_in: 'acme/.env.staging' });
    const raw = JSON.stringify(store.raw());
    assert.ok(!raw.includes(d.value));
    assert.ok(!raw.includes('"value"'));
    assert.equal(store.decoys()[0].fp, d.fp);
    assert.equal(store.decoys()[0].planted_in, 'acme/.env.staging');
  });

  test('the same decoy cannot be watched twice', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'one' });
    store.addDecoy(d);
    assert.throws(() => store.addDecoy(d), /already watched/);
  });

  test('a decoy without a fingerprint is refused', () => {
    assert.throws(() => createLeakStore().addDecoy({ label: 'x' }), /fingerprint/);
  });

  test('retiring keeps the row and stops it counting as watching', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'old' });
    store.addDecoy(d);
    assert.equal(store.stats().decoys, 1);
    assert.equal(store.retireDecoy(d.id), true);
    assert.equal(store.stats().decoys, 0);
    assert.equal(store.decoys()[0].status, 'retired');
    assert.equal(store.retireDecoy(d.id), false);
  });
});
