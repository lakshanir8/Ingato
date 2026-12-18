import './_no-network.mjs';
import test from 'node:test'; import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js';
const T0 = Date.parse('2026-12-06T00:00:00Z'), hx = n => n.toString(16).padStart(8, '0');
test('spamming limited and unknown pings cannot grow the log without bound', async () => {
  const d = sqliteAdapter(':memory:'); await C.init(d); await C.register(d, T0, { site: 'a.example', fp: 'a1a2a3a4' });
  for (let i = 0; i < 300; i++) await C.ping(d, T0 + i, { fp: 'a1a2a3a4' }).catch(() => {});
  for (let i = 0; i < 300; i++) await C.ping(d, T0 + 1000 + i, { fp: hx(0x1000 + i) }).catch(() => {});
  const h = await C.head(d); console.log('  [measured] 600 spam pings in one minute -> log rows: ' + h.count); assert.ok(h.count <= 1 + 5 + 30 + 1 + 1, 'rows ' + h.count);
  assert.ok((await d.prepare("SELECT 1 x FROM pgk_log WHERE event='log-throttled'").first()), 'a throttle marker is written'); assert.equal((await C.verifyChain(d)).ok, true);
  assert.equal((await C.ping(d, T0 + 200000, { fp: 'a1a2a3a4' })).ok, true, 'real pings still work and are still logged after the window'); 
});
