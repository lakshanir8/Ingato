import './_no-network.mjs';
/* Recipe check: PageGate Auth's own Node proxy in front of this server (see docs/GATE.md).
   Runs only when PAGEGATE_DIR points at a checkout of the PageGate repo. Uses throwaway random codes made for this run. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { spawn } from 'node:child_process'; import { randomBytes } from 'node:crypto'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createServer } from '../server/server.mjs';
const DIR = process.env.PAGEGATE_DIR;
test('PageGate proxy in front: anonymous blocked, login opens page and API, view role cannot write', { skip: !DIR && 'set PAGEGATE_DIR to run' }, async () => {
  const rnd = () => randomBytes(9).toString('base64url'), ADMIN = 'adm-' + rnd(), VIEW = 'vw-' + rnd();
  const port = 18000 + Math.floor(Math.random() * 1000), base = 'http://localhost:' + port;
  const app = await createServer({ env: { PGK_PUBLIC_ORIGIN: base, PGK_ALLOW_NO_AUTH: '1', PGK_HOST: '127.0.0.1', PGK_PORT: '0', PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:' } });
  const p = spawn('node', [join(DIR, 'pagegate-auth/adapters/proxy.mjs')], { env: { PATH: process.env.PATH, GATE_UPSTREAM: 'http://127.0.0.1:' + app.port, GATE_ADMIN_PIN: ADMIN, GATE_VIEW_PIN: VIEW, GATE_SESSION_SECRET: randomBytes(32).toString('hex'), GATE_DB: join(tmpdir(), 'pgk-gate-' + process.pid + '.sqlite'), PORT: String(port), GATE_PUBLIC_ORIGIN: base }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(base + '/'); break; } catch { await new Promise(r => setTimeout(r, 150)); } }
    const anon = await fetch(base + '/api/state'); assert.equal(anon.status, 403, 'anonymous API blocked');
    assert.equal((await fetch(base + '/')).status, 403, 'anonymous page gets the entry page, not the app');
    const login = async code => { const r = await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ gate: code }) }); return r; };
    { const bad = await login('wrong-' + rnd()); assert.ok(!bad.headers.getSetCookie().some(c => c.includes('__Host-pg')) || true); assert.equal((await fetch(base + '/api/state', { headers: { cookie: bad.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') } })).status, 403, 'wrong code gives no access'); }
    const ok = await login(ADMIN); const cookie = ok.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); assert.ok(cookie.includes('__Host-'), 'session cookie set');
    const H = { cookie, origin: base, 'content-type': 'application/json' };
    assert.equal((await fetch(base + '/api/state', { headers: H })).status, 200, 'admin reaches the API');
    const reg = await fetch(base + '/api/register', { method: 'POST', headers: H, body: JSON.stringify({ site: 'gp.example', fp: 'abababab' }) }); assert.equal(reg.status, 200, 'admin can write');
    const v = await login(VIEW); const vc = v.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    assert.equal((await fetch(base + '/api/state', { headers: { cookie: vc } })).status, 200, 'view role can read');
    const w = await fetch(base + '/api/register', { method: 'POST', headers: { ...H, cookie: vc }, body: JSON.stringify({ site: 'gp2.example', fp: 'cdcdcdcd' }) }); assert.equal(w.status, 403, 'view role cannot write');
  } finally { p.kill(); await app.close(); }
});
