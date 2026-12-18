/* A local harness for the two newer APIs, so the pages can be driven against them without a
   deployment. It is not production code and it is not deployed: it serves `studio/` as static
   files and answers the alert and import routes with the real handlers, a D1 stand-in in memory,
   and a fetch that pretends every webhook answered 200.

   node studio/dev/alert-api.mjs        # http://127.0.0.1:8910/#alerts
   It writes nothing to disk, sends nothing anywhere, and forgets everything on exit. */

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

import { onRequest as alertsHandler } from '../functions/api/alerts/[[path]].js';
import { onRequest as importHandler } from '../functions/api/import/[[path]].js';
import { onRequest as scanHandler } from '../functions/api/scan/[[path]].js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8910);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

/* ── a D1 stand-in, only for the statements these handlers use ── */
function memDb() {
  const state = { settings: null, log: [], sent: new Map() };
  const run = (sql, args) => {
    if (/^CREATE/i.test(sql)) return { success: true };
    if (/FROM alert_settings/.test(sql)) return state.settings ? { json: state.settings } : null;
    if (/INTO alert_settings/.test(sql)) { state.settings = args[0]; return { success: true }; }   /* the row holds the JSON text, as D1 would */
    if (/COUNT\(\*\)/.test(sql)) return { n: state.log.filter(r => r.ok && r.at >= args[0]).length };
    if (/FROM alert_sent/.test(sql)) { const at = state.sent.get(args[0] + '|' + args[1]); return at ? { at } : null; }
    if (/INTO alert_sent/.test(sql)) { state.sent.set(args[0] + '|' + args[1], args[2]); return { success: true }; }
    if (/INTO alert_log/.test(sql)) {
      state.log.push({ at: args[0], channel: args[1], fp: args[2], label: args[3], site: args[4], kind: args[5], ok: !!args[6], status: args[7], attempts: args[8], error: args[9] });
      return { success: true };
    }
    if (/FROM alert_log/.test(sql)) return { results: state.log.slice().sort((a, b) => b.at - a.at).slice(0, args[0] || 50) };
    return { success: true };
  };
  const stmt = (sql) => {
    const s = { sql, args: [], bind(...a) { s.args = a; return s; },
      async first() { const r = run(sql, s.args); return r && !r.results ? r : (r?.results?.[0] ?? null); },
      async run() { return run(sql, s.args) || { success: true }; },
      async all() { const r = run(sql, s.args); return { results: r?.results || [] }; } };
    return s;
  };
  return { state, prepare: stmt, batch: async list => list.map(x => run(x.sql, x.args || [])) };
}

const db = memDb();
const env = { DB: db };

/* Every webhook answers 200; the Cloudflare token list answers with two tokens. Nothing leaves
   this process. */
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes('api.cloudflare.com')) {
    return new Response(JSON.stringify({ success: true, result: [
      { id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', name: 'Pages deploy', status: 'active', expires_on: new Date(Date.now() + 20 * 864e5).toISOString() },
      { id: 'ffffffffffffffffffffffffffffffff', name: 'Never expires', status: 'active' },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (u.includes('/api/registry/')) return new Response(JSON.stringify({ ok: false, error: 'no register in this harness' }), { status: 404 });
  if (init?.method === 'POST') return new Response('ok', { status: 200 });
  return realFetch(url, init);
};

const bodyOf = (req) => new Promise((resolve) => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => resolve(Buffer.concat(c).toString('utf8'))); });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const route = url.pathname;

  if (route.startsWith('/api/')) {
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await bodyOf(req);
    const request = new Request(url, { method: req.method, headers: { ...req.headers, origin: `http://127.0.0.1:${PORT}` }, body });
    const parts = route.split('/').filter(Boolean).slice(2);
    const params = { path: parts };
    const handler = route.startsWith('/api/alerts') ? alertsHandler : route.startsWith('/api/import') ? importHandler : route.startsWith('/api/scan') ? scanHandler : null;
    if (!handler) { res.writeHead(404).end('no route'); return; }
    const answer = await handler({ request, env, params });
    const text = await answer.text();
    res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(text);
    return;
  }

  const rel = normalize(route === '/' ? '/index.html' : route).replace(/^([/\\])+/, '');
  try {
    const file = await readFile(join(ROOT, rel));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] || 'application/octet-stream' }).end(file);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`alert/import harness on http://127.0.0.1:${PORT}/  (#alerts, #import)`);
  console.log('in-memory only: no database, no outbound message, nothing on disk');
});
