import * as C from '../_lib/core.js';
import { makeSender } from '../_lib/alerts.js';
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const MAX_BODY = 16384;
/* Runs only after the PageGate middleware let the visitor through. Writes also need a same-origin Origin header,
   a JSON content type and a body under 16 KB, so a form post from another site cannot reach a write.
   The decoy and leak routes came across from the console build with the functions behind them. */
export async function onRequest({ request, env, params }) {
  const db = env.DB; if (!db) return J({ error: 'no database bound' }, 503);
  const path = (Array.isArray(params.path) ? params.path : [params.path]).join('/'), m = request.method, now = Date.now(), u = new URL(request.url);
  try {
    await C.init(db);
    /* Rotation runner: a bearer token instead of the browser's Origin, four paths only. It is a server, so it sends
       no Origin; it never sends a key value, only an 8-hex fingerprint. */
    if (path === 'runner' || path.startsWith('runner/')) {
      if (!(await C.runnerTokenOk(env, request.headers.get('authorization')))) return J({ ok: false, error: 'rotation token required' }, 401);
      const sub = path.slice(7);
      if (m === 'GET' && sub === 'schedule') return J(await C.runnerSchedule(db, now));
      if (m !== 'POST') return J({ ok: false, error: 'not found' }, 404);
      const body = await request.json().catch(() => null);
      if (sub === 'rotate') return J(await C.rotate(db, now, body));
      if (sub === 'ping') return J(await C.ping(db, now, body));
      if (sub === 'revoke') return J(await C.revoke(db, now, Object.assign({}, body || {}, { overlap_hours: 0 })));
      return J({ ok: false, error: 'not found' }, 404);
    }
    if (m === 'GET' && path === 'state') return J(await C.state(db, now));
    if (m === 'GET' && path === 'log/export') { const r = await C.exportLog(db, u.searchParams.get('format') === 'csv' ? 'csv' : 'json'); return new Response(r.body, { headers: { 'content-type': r.type, 'content-disposition': 'attachment; filename="ingato-log.' + (r.type === 'text/csv' ? 'csv' : 'json') + '"', 'cache-control': 'no-store' } }); }
    if (m === 'GET' && path === 'anchor') return J(await C.head(db));
    if (m === 'GET' && path === 'log/verify') return J(await C.verifyChain(db));
    if (m === 'GET' && path === 'alerts') return J({ alerts: (await C.pendingAlerts(db, now)).map(({ at, ...a }) => a), webhook: !!makeSender(env) });
    if (m === 'GET' && path === 'decoys') return J(await C.listDecoys(db));
    if (m !== 'POST') return J({ error: 'not found' }, 404);
    if (request.headers.get('origin') !== u.origin) return J({ error: 'same-origin only' }, 403);
    if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return J({ error: 'JSON only' }, 415);
    const raw = await request.text(); if (raw.length > MAX_BODY) return J({ error: 'Too large' }, 413);
    let body = null; try { body = JSON.parse(raw); } catch { /* body stays null, handlers answer 400 */ }
    const fn = { register: C.register, rotate: C.rotate, revoke: C.revoke, ping: C.ping, 'decoy/add': C.addDecoy, 'decoy/remove': C.removeDecoy, 'leak/report': C.leakReport }[path];
    if (fn) return J(await fn(db, now, body));
    if (path === 'anchor/check') return J(await C.checkAnchors(db, body && body.anchors));
    if (path === 'alerts/run') { const send = makeSender(env); return J(await C.runAlerts(db, now, send, !send || (body && body.dry_run === true))); }
    if (path === 'seed') { await C.seed(db, now); return J({ ok: true, demo: true }); }
    return J({ error: 'not found' }, 404);
  } catch (e) { return J({ error: e.status ? e.message : 'server error' }, e.status || 500); }
}
