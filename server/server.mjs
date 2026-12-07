/* Self-hosted Ingato by PageGate: a plain Node 22 server around the same handler Cloudflare runs.
   It serves index.html and /api/*. It has NO PageGate Auth. In its place: one owner login (HTTP Basic) from the environment,
   a failed-login lockout, and a refusal to start with no login unless bound to localhost with PGK_ALLOW_NO_AUTH=1.
   Put it behind HTTPS (a reverse proxy) before exposing it: Basic auth sends the password with every request. */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { timingSafeEqual, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { onRequest } from '../functions/api/[[path]].js';
import { openDb } from '../adapters/index.mjs';
import { createAnchorer } from './anchor.mjs';
import { b32decode, verifyTotp, useRecoveryCode } from './totp.mjs';
import { createHmac, randomBytes } from 'node:crypto';
import * as C from '../functions/_lib/core.js';
import { makeSender } from '../functions/_lib/alerts.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const sha = s => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(sha(a), sha(b));
const secret = (env, name) => env[name] ?? (env[name + '_FILE'] && existsSync(env[name + '_FILE']) ? readFileSync(env[name + '_FILE'], 'utf8').trim() : undefined);
export async function createServer({ env = process.env, db } = {}) {
  const user = secret(env, 'PGK_USER') || 'owner', pass = secret(env, 'PGK_PASSWORD');
  const host = env.PGK_HOST || '127.0.0.1', port = Number(env.PGK_PORT ?? 8787);
  const local = ['127.0.0.1', '::1', 'localhost'].includes(host);
  if (!pass && !(env.PGK_ALLOW_NO_AUTH === '1' && local)) throw new Error('Refusing to start: set PGK_PASSWORD (or PGK_PASSWORD_FILE). No login is only allowed on localhost with PGK_ALLOW_NO_AUTH=1.');
  if (pass && pass.length < 12) throw new Error('Refusing to start: PGK_PASSWORD must be at least 12 characters.');
  const totpSecret = secret(env, 'PGK_TOTP_SECRET'), tkey = totpSecret ? b32decode(totpSecret) : null, recFile = env.PGK_RECOVERY_FILE;
  if (totpSecret && !pass) throw new Error('Refusing to start: PGK_TOTP_SECRET needs PGK_PASSWORD too.');
  if (totpSecret && tkey.length < 10) throw new Error('Refusing to start: PGK_TOTP_SECRET is too short.');
  const secure = (env.PGK_PUBLIC_ORIGIN || '').startsWith('https://'), skey = randomBytes(32); let lastStep = -1; /* sessions end when the server restarts */
  const mkCookie = () => { const e = String(Date.now() + 8 * 3600e3), sig = createHmac('sha256', skey).update(e).digest('hex'); return e + '.' + sig; };
  const okCookie = h => { const m = /(?:^|; )pgk_session=([0-9]+)\.([0-9a-f]{64})/.exec(h || ''); return !!m && Number(m[1]) > Date.now() && same(m[2], createHmac('sha256', skey).update(m[1]).digest('hex')); };
  const LOGIN = e => '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Ingato by PageGate</title><style>:root{color-scheme:light dark}body{font:16px system-ui;display:grid;place-items:center;min-height:100vh;margin:0;background:Canvas}form{display:grid;gap:12px;width:min(340px,90vw)}input,button{font:inherit;padding:12px;border-radius:10px;border:1px solid #8886;min-height:44px}button{background:#111;color:#fff;border-color:#111;cursor:pointer}@media(prefers-color-scheme:dark){button{background:#fff;color:#000}}.e{color:#c0392b}</style><form method=post action=/login><h1 style="margin:0">Ingato</h1><label>Username<input name=user autocomplete=username value=owner required></label><label>Password<input name=password type=password autocomplete=current-password required></label><label>Authenticator code or recovery code<input name=code inputmode=numeric autocomplete=one-time-code required></label>' + (e ? '<p class=e role=alert>' + e + '</p>' : '') + '<button>Sign in</button></form>';
  db = db || await openDb(env);
  const anchor = createAnchorer(env, db); anchor.start();
  /* Alerts: webhook only. PGK_ALERT_EVERY_MIN > 0 checks on a timer. Messages hold site, 8-hex fingerprint, owner label, days left. Never a key. */
  const aenv = { PGK_ALERT_WEBHOOK_URL: env.PGK_ALERT_WEBHOOK_URL, PGK_ALERT_SECRET: env.PGK_ALERT_SECRET }, aevery = Number(env.PGK_ALERT_EVERY_MIN || 0); let atimer = null;
  const alertNow = async () => { const snd = makeSender(aenv); if (!snd) return; try { await C.init(db); await C.runAlerts(db, Date.now(), snd); } catch { /* retried next time */ } };
  if (aevery > 0 && makeSender(aenv)) { atimer = setInterval(alertNow, Math.max(1, aevery) * 60000); atimer.unref?.(); }
  const fails = new Map(), writes = new Map(); /* ip -> [timestamps] */
  const html = readFileSync(join(ROOT, 'index.html'));
  /* Static files are a fixed list, read once. Nothing is served from a path the visitor chooses. */
  const statics = {}; for (const [u, f, t] of [['/lib/scan.js', 'lib/scan.js', 'text/javascript; charset=utf-8'], ['/demo/shared.js', 'demo/shared.js', 'text/javascript; charset=utf-8'], ['/demo/a/', 'demo/a/index.html', 'text/html; charset=utf-8'], ['/demo/b/', 'demo/b/index.html', 'text/html; charset=utf-8'], ['/demo/c/', 'demo/c/index.html', 'text/html; charset=utf-8'], ['/demo/', 'demo/index.html', 'text/html; charset=utf-8']]) if (existsSync(join(ROOT, f))) statics[u] = [readFileSync(join(ROOT, f)), t];
  const send = (res, code, body, h = {}) => { res.writeHead(code, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin', ...(secure ? { 'strict-transport-security': 'max-age=31536000' } : {}), ...h }); res.end(body); };
  const srv = http.createServer(async (req, res) => {
    try {
      const ip = env.PGK_TRUST_PROXY === '1' ? (String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress) : req.socket.remoteAddress, now = Date.now(); /* PGK_TRUST_PROXY=1 only when a proxy you run sets X-Forwarded-For: the LAST entry is the one your proxy added */
      const f = (fails.get(ip) || []).filter(t => now - t < 600000), fail = () => { f.push(now); fails.set(ip, f); };
      if (pass && f.length >= 10) return send(res, 429, 'Too many failed logins. Try again in 10 minutes.', { 'retry-after': '600' });
      if (pass && tkey) { /* session mode: password + authenticator, then a cookie. Basic auth is NOT accepted here, it would skip the code. */
        const u0 = new URL(req.url, 'http://x');
        if (u0.pathname === '/login' && req.method === 'POST') {
          const o = req.headers.origin; if (o && env.PGK_PUBLIC_ORIGIN ? o !== env.PGK_PUBLIC_ORIGIN : (!o || new URL(o).host !== req.headers.host)) return send(res, 403, 'same-origin only');
          let n = 0, b = ''; for await (const c of req) { n += c.length; if (n > 4096) return send(res, 413, 'Too large'); b += c; }
          const q = new URLSearchParams(b), code = q.get('code') || '';
          const pwOk = same(q.get('user') || '', user) & same(q.get('password') || '', pass); let ok = false;
          if (pwOk) { const st = verifyTotp(tkey, code, now, lastStep); if (st !== null) { lastStep = st; ok = true; } else if (useRecoveryCode(recFile, code)) { ok = true; console.warn('Ingato: a recovery code was used. Make new codes with scripts/totp-setup.mjs.'); } }
          if (!ok) { fail(); return send(res, 401, LOGIN('Wrong username, password or code.'), { 'content-type': 'text/html; charset=utf-8' }); }
          fails.delete(ip); return send(res, 303, '', { location: '/', 'set-cookie': 'pgk_session=' + mkCookie() + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800' + (secure ? '; Secure' : '') });
        }
        if (u0.pathname === '/logout' && req.method === 'POST') return send(res, 303, '', { location: '/', 'set-cookie': 'pgk_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
        if (!okCookie(req.headers.cookie)) return u0.pathname.startsWith('/api/') ? send(res, 401, '{"error":"login required"}', { 'content-type': 'application/json' }) : send(res, 401, LOGIN(''), { 'content-type': 'text/html; charset=utf-8' });
      } else if (pass) {
        const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
        const [u, ...p] = m ? Buffer.from(m[1], 'base64').toString().split(':') : [];
        if (!m || !(same(u || '', user) & same(p.join(':'), pass))) { fail(); return send(res, 401, 'Login required', { 'www-authenticate': 'Basic realm="Ingato by PageGate", charset="UTF-8"' }); }
        fails.delete(ip);
      }
      const url = new URL(req.url, (env.PGK_PUBLIC_ORIGIN || 'http://' + (req.headers.host || host)));
      if (url.pathname === '/' || url.pathname === '/index.html') return send(res, 200, html, { 'content-type': 'text/html; charset=utf-8' });
      if (req.method === 'GET' && statics[url.pathname]) return send(res, 200, statics[url.pathname][0], { 'content-type': statics[url.pathname][1] });
      if (!url.pathname.startsWith('/api/')) return send(res, 404, 'Not found');
      if (url.pathname === '/api/anchor/push' && req.method === 'POST') { if (req.headers.origin !== url.origin) return send(res, 403, '{"error":"same-origin only"}', { 'content-type': 'application/json' }); return send(res, 200, JSON.stringify(await anchor.anchorNow(true)), { 'content-type': 'application/json' }); }
      if (url.pathname === '/api/anchor/check-file' && req.method === 'GET') return send(res, 200, JSON.stringify(await anchor.checkFile()), { 'content-type': 'application/json' });
      if (url.pathname === '/api/anchor/targets' && req.method === 'GET') return send(res, 200, JSON.stringify(anchor.targets()), { 'content-type': 'application/json' });
      if (req.method === 'POST') { /* write limit per address: 120 a minute. Ping has its own, tighter limit. */
        const w = (writes.get(ip) || []).filter(t => now - t < 60000); if (w.length >= 120) return send(res, 429, '{"error":"Too many requests"}', { 'content-type': 'application/json', 'retry-after': '60' }); w.push(now); writes.set(ip, w); if (writes.size > 5000) writes.clear(); }
      const chunks = []; if (req.method === 'POST') { let n = 0; for await (const c of req) { n += c.length; if (n > 16384) return send(res, 413, 'Too large'); chunks.push(c); } }
      const request = new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined });
      const r = await onRequest({ request, env: { DB: db, ...aenv }, params: { path: url.pathname.slice(5).split('/') } });
      const h = {}; r.headers.forEach((v, k) => { h[k] = v; });
      send(res, r.status, Buffer.from(await r.arrayBuffer()), h);
    } catch { send(res, 500, 'Server error'); }
  });
  await new Promise(r => srv.listen(port, host, r));
  return { srv, db, port: srv.address().port, close: async () => { anchor.stop(); if (atimer) clearInterval(atimer); await new Promise(r => srv.close(r)); srv.closeAllConnections?.(); if (db.close) await db.close(); } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer().then(s => console.log('Ingato by PageGate listening on ' + (process.env.PGK_HOST || '127.0.0.1') + ':' + s.port + ' (db: ' + (process.env.PGK_DB || 'sqlite') + ')')).catch(e => { console.error(e.message); process.exit(1); });
}
