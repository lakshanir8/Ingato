/* Load test: starts the real server on the chosen database and hammers it from this machine. Not a production-scale test. */
import { createServer } from '../server/server.mjs';
const kind = process.argv[2] || 'sqlite', PW = 'load-test-password-1', A = process.env.PGK_LOAD_BASE ? {} : { authorization: 'Basic ' + Buffer.from('owner:' + PW).toString('base64') };
const env = { PGK_PASSWORD: PW, PGK_PORT: '0', PGK_DB: kind, PGK_SQLITE_FILE: '/tmp/load-' + process.pid + '.db', PGK_DB_URL: process.env.PGK_DB_URL };
const EXT = process.env.PGK_LOAD_BASE; /* test an already running URL (for example wrangler pages dev, which runs the Cloudflare code on a local D1) */
const s = EXT ? null : await createServer({ env }); if (s) for (const x of ['pgk_locks', 'pgk_pings', 'pgk_log', 'pgk_keys']) await s.db.prepare('DROP TABLE IF EXISTS ' + x).run();
const base = EXT || 'http://127.0.0.1:' + s.port, hx = n => n.toString(16).padStart(8, '0');
const post = (p, b) => fetch(base + '/api/' + p, { method: 'POST', headers: { ...A, origin: new URL(base).origin, 'content-type': 'application/json' }, body: JSON.stringify(b) });
async function phase(name, n, c, mk) {
  const lat = [], codes = {}; let i = 0; const t0 = performance.now();
  await Promise.all(Array.from({ length: c }, async () => { while (i < n) { const k = i++, t = performance.now(); let st; try { const r = await mk(k); st = r.status; await r.arrayBuffer(); } catch { st = 'neterr'; } lat.push(performance.now() - t); codes[st] = (codes[st] || 0) + 1; } }));
  lat.sort((a, b) => a - b); const q = p => lat[Math.min(lat.length - 1, Math.floor(lat.length * p))].toFixed(0), secs = (performance.now() - t0) / 1000;
  console.log(`${kind} | ${name}: ${n} req, c=${c}, ${(n / secs).toFixed(0)} req/s, p50 ${q(.5)}ms p95 ${q(.95)}ms p99 ${q(.99)}ms, statuses ${JSON.stringify(codes)}`);
}
await phase('register 200 sites', 200, 10, k => post('register', { site: 's' + k + '.example', fp: hx(k + 1) }));
await phase('ping 1000 (50 keys, limit 5/min each)', 1000, 20, k => post('ping', { fp: hx((k % 50) + 1) }));
await phase('GET state x300', 300, 20, () => fetch(base + '/api/state', { headers: A }));
const v = await (await fetch(base + '/api/log/verify', { headers: A })).json(); console.log(`${kind} | chain after load: ${JSON.stringify(v)}`);
const rows = s ? (await s.db.prepare('SELECT COUNT(*) c FROM pgk_log').first()).c : v.count; console.log(`${kind} | log rows ${rows}`);
if (s) await s.close();
