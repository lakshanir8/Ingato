/* Local harness: the studio's own Cloudflare functions, run in Node over SQLite, with the real
   static tree. Not a deploy path — it exists so the interface can be driven with real rows when the
   deployed register cannot be written to or read (a spent D1 quota, for one).

   Usage:  node dev/ui-harness.mjs            serves http://127.0.0.1:8788 over /tmp/ingato-ui.db
           POST /api/registry/seed            fills the register with the labelled sample rows
   Then drive it in a browser: /index.html#registry, #log, #leaks, and so on. */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDIO = fileURLToPath(new URL('../studio', import.meta.url));
const { sqliteAdapter } = await import(new URL('../adapters/sqlite.mjs', import.meta.url).href);
const api = (name) => import(new URL('../studio/functions/api/' + name + '/[[path]].js', import.meta.url).href);

const DB = sqliteAdapter(process.env.PGK_UI_DB || '/tmp/ingato-ui.db');
const API = {
  registry: await api('registry'),
  studio: await api('studio'),
  alerts: await api('alerts'),
  import: await api('import'),
  scan: await api('scan'),
  runner: await api('runner'),
};
const TYPES = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.txt':'text/plain', '.json':'application/json' };
const env = { DB, PGK_MODE: 'studio', STUDIO_OWNER: 'Lakshan' };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  try {
    if (u.pathname.startsWith('/api/')) {
      const [, , name, ...rest] = u.pathname.split('/');
      const mod = API[name];
      if (!mod) { res.writeHead(404, {'content-type':'application/json'}); return res.end('{"error":"no route"}'); }
      const body = ['POST','PUT','PATCH'].includes(req.method) ? await new Promise(r => { const c=[]; req.on('data', d=>c.push(d)); req.on('end',()=>r(Buffer.concat(c))); }) : undefined;
      const request = new Request('http://' + (req.headers.host || '127.0.0.1:8788') + req.url, { method: req.method, headers: req.headers, body });
      const out = await mod.onRequest({ request, env, params: { path: rest } });
      res.writeHead(out.status, Object.fromEntries(out.headers));
      return res.end(Buffer.from(await out.arrayBuffer()));
    }
    let p = u.pathname === '/' ? '/index.html' : u.pathname;
    const buf = await readFile(join(STUDIO, p));
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(buf);
  } catch (e) {
    res.writeHead(404, {'content-type':'text/plain'}); res.end(String(e && e.message || e));
  }
}).listen(8788, '127.0.0.1', () => console.log('harness on 8788'));
