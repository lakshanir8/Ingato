import './_no-network.mjs';
import test from 'node:test'; import assert from 'node:assert/strict';
import http from 'node:http'; import { createHash, createHmac } from 'node:crypto'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { readFileSync, writeFileSync } from 'node:fs';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js'; import { createAnchorer } from '../server/anchor.mjs';
const T0 = Date.parse('2026-12-06T00:00:00Z'), sha = s => createHash('sha256').update(s).digest('hex');
const fresh = async () => { const d = sqliteAdapter(':memory:'); await C.init(d); await C.register(d, T0, { site: 'a.example', fp: 'a1a2a3a4' }); await C.register(d, T0, { site: 'b.example', fp: 'b1b2b3b4' }); await C.ping(d, T0 + 1, { fp: 'a1a2a3a4' }); return d; };
test('whole-chain rewrite passes the plain check but is caught by an anchor', async () => {
  const d = await fresh(), anchor = await C.head(d); assert.equal(anchor.seq, 3);
  /* attacker edits row 2 and recomputes every hash after it, so the chain is internally consistent */
  const rows = (await d.prepare('SELECT * FROM pgk_log ORDER BY seq').all()).results; let prev = C.GENESIS;
  for (const r of rows) { if (r.seq === 2) r.note = 'forged'; const h = sha([prev, r.ts, r.event, r.fp, r.site, r.note].join('|')); await d.prepare('UPDATE pgk_log SET note=?, prev=?, hash=? WHERE seq=?').bind(r.note, prev, h, r.seq).run(); prev = h; }
  assert.equal((await C.verifyChain(d)).ok, true, 'measured: the plain hash check is fooled by a full rewrite');
  const c = await C.checkAnchors(d, [anchor]); assert.equal(c.ok, false); assert.match(c.problems[0].problem, /rewritten/);
});
test('truncation is caught; untouched chain passes; malformed anchor flagged', async () => {
  const d = await fresh(), a = await C.head(d); assert.equal((await C.checkAnchors(d, [a])).ok, true);
  await d.prepare('DELETE FROM pgk_log WHERE seq=3').run(); const c = await C.checkAnchors(d, [a]); assert.equal(c.ok, false); assert.match(c.problems[0].problem, /removed/);
  assert.equal((await C.checkAnchors(d, [{ seq: 'x' }])).ok, false);
});
test('nothing is sent unless a target is set', async () => {
  const d = await fresh(); let calls = 0; const an = createAnchorer({}, d, async () => { calls++; return { ok: true }; });
  const r = await an.anchorNow(true); assert.equal(calls, 0); assert.deepEqual(r.sent, []);
});
test('file and webhook targets: payload has only seq/count/hash/time, signature verifies, head-unchanged skips', async () => {
  const d = await fresh(), f = join(tmpdir(), 'anch-' + process.pid + '.jsonl'); writeFileSync(f, '');
  const got = []; const srv = http.createServer((q, s) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { got.push({ b, sig: q.headers['x-ingato-signature'] }); s.end('ok'); }); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const env = { PGK_ANCHOR_FILE: f, PGK_ANCHOR_WEBHOOK_URL: 'http://127.0.0.1:' + srv.address().port + '/x', PGK_ANCHOR_SECRET: 'unit-test-only-secret' }, an = createAnchorer(env, d);
  try {
    const r = await an.anchorNow(); assert.deepEqual(r.sent, ['file', 'webhook']);
    assert.deepEqual(Object.keys(JSON.parse(got[0].b)).sort(), ['count', 'hash', 'seq', 'service', 'ts']);
    assert.equal(got[0].sig, createHmac('sha256', 'unit-test-only-secret').update(got[0].b).digest('hex'));
    assert.doesNotMatch(got[0].b + readFileSync(f, 'utf8'), /a1a2a3a4|a\.example/, 'no fingerprint or site leaves the service');
    assert.equal((await an.anchorNow()).note, 'head unchanged'); assert.equal(got.length, 1);
    assert.equal((await an.checkFile()).ok, true);
    await C.ping(d, T0 + 2, { fp: 'b1b2b3b4' }); assert.deepEqual((await an.anchorNow()).sent, ['file', 'webhook']); assert.equal(readFileSync(f, 'utf8').trim().split('\n').length, 2);
    await d.prepare('UPDATE pgk_log SET note=? WHERE seq=1').bind('x').run(); assert.equal((await an.checkFile()).ok, false);
  } finally { srv.close(); }
});
test('webhook down: reported as an error, nothing thrown, retried next time', async () => {
  const d = await fresh(), an = createAnchorer({ PGK_ANCHOR_WEBHOOK_URL: 'http://127.0.0.1:9/x' }, d);
  const r = await an.anchorNow(); assert.deepEqual(r.sent, []); assert.match(r.errors[0], /webhook/);
});
test('dashboard fast check: sees new rows, and an edit to an old row within the 60 s full re-check', async () => {
  const d = await fresh(), T = Date.now(); assert.equal((await C.verifyChainFast(d, T)).count, 3);
  await C.ping(d, T + 5, { fp: 'a1a2a3a4' }); const r = await C.verifyChainFast(d, T + 10); assert.equal(r.ok, true); assert.equal(r.count, 4);
  await d.prepare("UPDATE pgk_log SET note='forged' WHERE seq=1").run();
  assert.equal((await C.verifyChainFast(d, T + 20)).ok, true, 'measured limit: within 60 s an old-row edit is not re-hashed here');
  assert.equal((await C.verifyChainFast(d, T + 61000)).ok, false, 'caught at the next full re-check'); assert.equal((await C.verifyChain(d)).ok, false);
});
