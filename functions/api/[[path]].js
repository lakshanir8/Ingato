import * as C from '../_lib/core.js';
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
/* Runs only after the PageGate middleware let the visitor through. Writes also need a same-origin Origin header. */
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
    if (m !== 'POST') return J({ error: 'not found' }, 404);
    if (request.headers.get('origin') !== u.origin) return J({ error: 'same-origin only' }, 403);
    const body = await request.json().catch(() => null);
    const fn = { register: C.register, rotate: C.rotate, revoke: C.revoke, ping: C.ping }[path];
    if (fn) return J(await fn(db, now, body));
    if (path === 'anchor/check') return J(await C.checkAnchors(db, body && body.anchors));
    if (path === 'seed') { await C.seed(db, now); return J({ ok: true, demo: true }); }
    return J({ error: 'not found' }, 404);
  } catch (e) { return J({ error: e.status ? e.message : 'server error' }, e.status || 500); }
}
