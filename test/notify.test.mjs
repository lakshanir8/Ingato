import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { createHmac } from 'node:crypto';
import { sqliteAdapter } from '../adapters/sqlite.mjs'; import * as C from '../functions/_lib/core.js'; import { createNotifier } from '../server/notify.mjs';
const T0 = Date.parse('2026-12-06T00:00:00Z'), DAY = 864e5;
const fresh = async () => { const d = sqliteAdapter(':memory:'); await C.init(d); await C.register(d, T0, { site: 'soon.example', fp: 'a1a2a3a4', rotate_by: new Date(T0 + 5 * DAY).toISOString() }); await C.register(d, T0, { site: 'fine.example', fp: 'b1b2b3b4' }); return d; };
const receiver = async (status = 200) => { const got = []; const srv = http.createServer((q, s) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { got.push({ b, sig: q.headers['x-ingato-signature'] }); s.statusCode = status; s.end('ok'); }); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); return { got, srv, url: 'http://127.0.0.1:' + srv.address().port }; };
test('off without a URL', async () => { let n = 0; const nt = createNotifier({}, await fresh(), async () => { n++; return { ok: true }; }); assert.equal((await nt.tick(T0)).sent, 0); assert.equal(n, 0); });
test('sends due-soon once per day, signed, only the listed fields', async () => {
  const d = await fresh(), r = await receiver(), nt = createNotifier({ PGK_NOTIFY_WEBHOOK_URL: r.url, PGK_NOTIFY_SECRET: 'unit-test-only' }, d);
  try {
    assert.equal((await nt.tick(T0 + 1000)).sent, 1); const p = JSON.parse(r.got[0].b);
    assert.deepEqual(Object.keys(p).sort(), ['content', 'reminders', 'service', 'text']); assert.deepEqual(Object.keys(p.reminders[0]).sort(), ['days_left', 'fp', 'kind', 'site']);
    assert.match(p.text, /Rotate soon: soon\.example/); assert.doesNotMatch(r.got[0].b, /fine\.example|b1b2b3b4/);
    assert.equal(r.got[0].sig, createHmac('sha256', 'unit-test-only').update(r.got[0].b).digest('hex'));
    assert.equal((await nt.tick(T0 + 2000)).sent, 0, 'same day: not again'); assert.equal(r.got.length, 1);
    assert.equal((await nt.tick(T0 + DAY + 1000)).sent, 1, 'next day: again'); assert.equal(r.got.length, 2);
    const late = await nt.tick(T0 + 95 * DAY); assert.equal(late.sent, 2); assert.match(JSON.parse(r.got[2].b).text, /OVERDUE: /);
  } finally { r.srv.close(); }
});
test('receiver down or rejecting: error reported, nothing marked sent, retried next tick', async () => {
  const d = await fresh(), bad = await receiver(500), nt = createNotifier({ PGK_NOTIFY_WEBHOOK_URL: bad.url }, d);
  assert.match((await nt.tick(T0 + 1000)).error, /HTTP 500/); bad.srv.close();
  const down = createNotifier({ PGK_NOTIFY_WEBHOOK_URL: 'http://127.0.0.1:9/x' }, d); assert.ok((await down.tick(T0 + 2000)).error);
  const good = await receiver(), ok = createNotifier({ PGK_NOTIFY_WEBHOOK_URL: good.url }, d); try { assert.equal((await ok.tick(T0 + 3000)).sent, 1); } finally { good.srv.close(); }
});
