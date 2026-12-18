import './_no-network.mjs';
/* Hostile-input probes against the running server. Written by the author of the code, not an independent audit. */
import test from 'node:test'; import assert from 'node:assert/strict'; import net from 'node:net'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createServer } from '../server/server.mjs';
const PW = 'probe-password-123', A = { authorization: 'Basic ' + Buffer.from('owner:' + PW).toString('base64') };
const raw = (port, text) => new Promise(r => { const s = net.connect(port, '127.0.0.1', () => s.write(text)); let d = ''; s.on('data', c => d += c); s.on('close', () => r(d)); setTimeout(() => { s.destroy(); }, 800); });
test('probes', async () => {
  const s = await createServer({ env: { PGK_PASSWORD: PW, PGK_PORT: '0', PGK_DB: 'sqlite', PGK_SQLITE_FILE: join(tmpdir(), 'sec-' + process.pid + '.db') } });
  for (const x of ['pgk_locks', 'pgk_pings', 'pgk_log', 'pgk_keys']) await s.db.prepare('DROP TABLE IF EXISTS ' + x).run();
  const base = 'http://127.0.0.1:' + s.port, post = (p, b, h = {}) => fetch(base + '/api/' + p, { method: 'POST', headers: { ...A, origin: base, 'content-type': 'application/json', ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) });
  try {
    for (const p of ['/etc/passwd', '/../package.json', '/%2e%2e/package.json', '/server/server.mjs', '/.env', '/data/ingato.db', '/api/../package.json']) { const r = await fetch(base + p, { headers: A }); const t = await r.text(); assert.ok(r.status === 404 || (r.status === 200 && t.includes('<title>')), p + ' -> ' + r.status); assert.doesNotMatch(t, /"dependencies"|PGK_PASSWORD|createServer/); }
    const rawTrav = await raw(s.port, 'GET /../../../etc/passwd HTTP/1.1\r\nHost: x\r\nAuthorization: ' + A.authorization + '\r\nConnection: close\r\n\r\n'); assert.doesNotMatch(rawTrav, /root:/);
    for (const m of ['PUT', 'DELETE', 'PATCH']) assert.equal((await fetch(base + '/api/register', { method: m, headers: { ...A, origin: base } })).status, 404, m);
    assert.equal((await post('register', 'not json')).status, 400); assert.equal((await post('register', '[]')).status, 422);
    assert.equal((await post('register', 'x'.repeat(20000))).status, 413, 'oversize body');
    for (const bad of ["a.example'; DROP TABLE pgk_keys;--", 'a.example<script>', '../x', 'A.EXAMPLE', 'a'.repeat(80), '']) assert.equal((await post('register', { site: bad, fp: 'a1a2a3a4' })).status, 422, 'site ' + bad);
    for (const bad of ["a1a2a3a4' OR '1'='1", 'A1A2A3A4', 'a1a2a3a', 'a1a2a3a4a', '<svg>', 123, null, ['a1a2a3a4']]) assert.equal((await post('ping', { fp: bad })).status, 422, 'fp ' + JSON.stringify(bad));
    for (const k of ['key', 'Key', 'SECRET', 'api_key', 'Password', 'token', 'value']) assert.equal((await post('register', { site: 'k.example', fp: 'a1a2a3a4', [k]: 'x' })).status, 422, k);
    assert.equal((await post('register', '{"__proto__":{"admin":true},"site":"p.example","fp":"b1b2b3b4"}')).status, 200, 'proto key is ignored, not applied'); assert.equal({}.admin, undefined);
    assert.equal((await post('register', { site: 'n.example', fp: 'c1c2c3c4', note: '<img src=x onerror=alert(1)>"\'`${x}' })).status, 200);
    const st = await (await fetch(base + '/api/state', { headers: A })).json(); const notes = st.log.map(l => l.note).join('|'); assert.doesNotMatch(notes, /[<>"'`$]/, 'note characters stripped: ' + notes);
    assert.equal((await post('register', { site: 'o.example', fp: 'd1d2d3d4' }, { origin: 'http://evil.example' })).status, 403); assert.equal((await post('register', { site: 'o.example', fp: 'd1d2d3d4' }, { origin: base + '.evil.example' })).status, 403);
    const h = (await fetch(base + '/', { headers: A })); for (const n of ['content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'cache-control']) assert.ok(h.headers.get(n), n);
    assert.equal((await C_verify(base, A)).ok, true);
    const sp = []; for (let i = 0; i < 11; i++) sp.push((await fetch(base + '/', { headers: { authorization: 'Basic ' + Buffer.from('owner:bad' + i).toString('base64'), 'x-forwarded-for': '10.0.0.' + i } })).status); assert.equal(sp[10], 429, 'X-Forwarded-For does not reset the lockout');
  } finally { await s.close(); }
});
const C_verify = async (b, A) => (await fetch(b + '/api/log/verify', { headers: A })).json();
test('trust-proxy: lockout is per client address from the proxy header, not shared', async () => {
  const s = await createServer({ env: { PGK_PASSWORD: PW, PGK_TRUST_PROXY: '1', PGK_PORT: '0', PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:' } }), base = 'http://127.0.0.1:' + s.port;
  const go = (ip, p) => fetch(base + '/', { headers: { 'x-forwarded-for': ip, authorization: 'Basic ' + Buffer.from('owner:' + p).toString('base64') } }).then(r => r.status);
  try { for (let i = 0; i < 10; i++) await go('203.0.113.7', 'bad' + i); assert.equal(await go('203.0.113.7', 'bad'), 429); assert.equal(await go('198.51.100.2', PW), 200, 'a different client is not locked out'); } finally { await s.close(); }
});
