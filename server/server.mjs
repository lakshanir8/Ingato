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
import { createNotifier } from './notify.mjs';
import { b32decode, verifyTotp, useRecoveryCode } from './totp.mjs';
import { createHmac, randomBytes } from 'node:crypto';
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
  const viewerPass = secret(env, 'PGK_VIEWER_PASSWORD'), pingToken = secret(env, 'PGK_PING_TOKEN');
  if (viewerPass && viewerPass.length < 12) throw new Error('Refusing to start: PGK_VIEWER_PASSWORD must be at least 12 characters.');
  if (pingToken && pingToken.length < 24) throw new Error('Refusing to start: PGK_PING_TOKEN must be at least 24 characters.');
  if ((viewerPass || pingToken) && !pass) throw new Error('Refusing to start: PGK_VIEWER_PASSWORD and PGK_PING_TOKEN need PGK_PASSWORD too.');
  const totpSecret = secret(env, 'PGK_TOTP_SECRET'), tkey = totpSecret ? b32decode(totpSecret) : null, recFile = env.PGK_RECOVERY_FILE;
  if (totpSecret && !pass) throw new Error('Refusing to start: PGK_TOTP_SECRET needs PGK_PASSWORD too.');
  if (totpSecret && tkey.length < 10) throw new Error('Refusing to start: PGK_TOTP_SECRET is too short.');
  const secure = (env.PGK_PUBLIC_ORIGIN || '').startsWith('https://'), skey = randomBytes(32); let lastStep = -1; /* sessions end when the server restarts */
  const mkCookie = () => { const e = String(Date.now() + 8 * 3600e3), sig = createHmac('sha256', skey).update(e).digest('hex'); return e + '.' + sig; };
  const okCookie = h => { const m = /(?:^|; )pgk_session=([0-9]+)\.([0-9a-f]{64})/.exec(h || ''); return !!m && Number(m[1]) > Date.now() && same(m[2], createHmac('sha256', skey).update(m[1]).digest('hex')); };
  const LOGIN = e => '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Ingato by PageGate</title><style>:root{color-scheme:light dark}body{font:16px system-ui;display:grid;place-items:center;min-height:100vh;margin:0;background:Canvas}form{display:grid;gap:12px;width:min(340px,90vw)}input,button{font:inherit;padding:12px;border-radius:10px;border:1px solid #8886;min-height:44px}button{background:#111;color:#fff;border-color:#111;cursor:pointer}@media(prefers-color-scheme:dark){button{background:#fff;color:#000}}.e{color:#c0392b}</style><form method=post action=/login><h1 style="margin:0">Ingato</h1><label>Username<input name=user autocomplete=username value=owner required></label><label>Password<input name=password type=password autocomplete=current-password required></label><label>Authenticator code or recovery code<input name=code inputmode=numeric autocomplete=one-time-code required></label>' + (e ? '<p class=e role=alert>' + e + '</p>' : '') + '<button>Sign in</button></form>';
  db = db || await openDb(env);
  const anchor = createAnchorer(env, db); anchor.start(); const notifier = createNotifier(env, db); notifier.start();
  const fails = new Map(); /* ip -> [timestamps] */
  const html = readFileSync(join(ROOT, 'index.html'));
  const send = (res, code, body, h = {}) => { res.writeHead(code, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer', ...h }); res.end(body); };
  const srv = http.createServer(async (req, res) => {
    try {
      const ip = env.PGK_TRUST_PROXY === '1' ? (String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress) : req.socket.remoteAddress, now = Date.now(); /* PGK_TRUST_PROXY=1 only when a proxy you run sets X-Forwarded-For: the LAST entry is the one your proxy added */
      let isPing = false, role = 'owner';
      const f = (fails.get(ip) || []).filter(t => now - t < 600000), fail = () => { f.push(now); fails.set(ip, f); };
      if (pass && f.length >= 10) return send(res, 429, 'Too many failed logins. Try again in 10 minutes.', { 'retry-after': '600' });
      /* A ping token can do ONE thing: POST /api/ping. It cannot read state or change keys. Servers use it to check their own key. */
      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || ''), u1 = new URL(req.url, 'http://x');
      if (pingToken && bearer && u1.pathname === '/api/ping') {
        if (req.method !== 'POST' || !same(bearer[1], pingToken)) { fail(); return send(res, 401, '{"error":"bad token"}', { 'content-type': 'application/json' }); }
        fails.delete(ip); isPing = true;
      }
      if (isPing) { /* skip the login, the request is handled below */ }
      else if (pass && tkey) { /* session mode: password + authenticator, then a cookie. Basic auth is NOT accepted here, it would skip the code. */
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
        const isOwner = m && (same(u || '', user) & same(p.join(':'), pass)), isViewer = m && viewerPass && !isOwner && (same(u || '', 'viewer') & same(p.join(':'), viewerPass));
        if (isViewer) role = 'viewer';
        if (!m || !(isOwner || isViewer)) { fail(); return send(res, 401, 'Login required', { 'www-authenticate': 'Basic realm="Ingato by PageGate", charset="UTF-8"' }); }
        fails.delete(ip);
      }
      const url = new URL(req.url, (env.PGK_PUBLIC_ORIGIN || 'http://' + (req.headers.host || host)));
      if (url.pathname === '/' || url.pathname === '/index.html') return send(res, 200, html, { 'content-type': 'text/html; charset=utf-8' });
      if (!url.pathname.startsWith('/api/')) return send(res, 404, 'Not found');
      if (url.pathname === '/api/whoami' && req.method === 'GET') return send(res, 200, JSON.stringify({ role }), { 'content-type': 'application/json' });
      if (url.pathname === '/api/anchor/push' && req.method === 'POST') { if (req.headers.origin !== url.origin) return send(res, 403, '{"error":"same-origin only"}', { 'content-type': 'application/json' }); return send(res, 200, JSON.stringify(await anchor.anchorNow(true)), { 'content-type': 'application/json' }); }
      if (url.pathname === '/api/anchor/check-file' && req.method === 'GET') return send(res, 200, JSON.stringify(await anchor.checkFile()), { 'content-type': 'application/json' });
      if (url.pathname === '/api/anchor/targets' && req.method === 'GET') return send(res, 200, JSON.stringify(anchor.targets()), { 'content-type': 'application/json' });
      const chunks = []; if (req.method === 'POST') { let n = 0; for await (const c of req) { n += c.length; if (n > 16384) return send(res, 413, 'Too large'); chunks.push(c); } }
      if (role === 'viewer' && req.method !== 'GET') return send(res, 403, '{"error":"read-only login"}', { 'content-type': 'application/json' });
      const hdrs = isPing ? { ...req.headers, origin: url.origin } : req.headers; /* a bearer token is not an ambient credential, so the same-origin rule does not apply to it */
      const request = new Request(url, { method: req.method, headers: hdrs, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined });
      const r = await onRequest({ request, env: { DB: db }, params: { path: url.pathname.slice(5).split('/') } });
      const h = {}; r.headers.forEach((v, k) => { h[k] = v; });
      send(res, r.status, Buffer.from(await r.arrayBuffer()), h);
    } catch { send(res, 500, 'Server error'); }
  });
  await new Promise(r => srv.listen(port, host, r));
  return { srv, db, port: srv.address().port, close: async () => { anchor.stop(); notifier.stop(); await new Promise(r => srv.close(r)); srv.closeAllConnections?.(); if (db.close) await db.close(); } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer().then(s => console.log('Ingato by PageGate listening on ' + (process.env.PGK_HOST || '127.0.0.1') + ':' + s.port + ' (db: ' + (process.env.PGK_DB || 'sqlite') + ')')).catch(e => { console.error(e.message); process.exit(1); });
}
