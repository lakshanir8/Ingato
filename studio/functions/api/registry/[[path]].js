/* The register API. Every route runs after the PageGate middleware let the visitor through, and every
   write also needs a same-origin Origin header.

   Reads:  mode, state, policy, keys/:fp, log, log/verify, log/export
   Writes: register, rotate, revoke, ping, seed, log/verify (anchors or an exported log) */
import * as S from '../../_lib/store.js';
import { POLICY, POLICY_FACTS } from '../../_lib/policy.js';
import { J, readJson, originOk, segments, nowOf } from '../../_lib/http.js';
import { cfProvider } from '../../_lib/tokens.js';
import * as L from '../../_lib/leaks.js';
import * as U from '../../_lib/users.js';

export async function onRequest({ request, env, params }) {
  const db = env && env.DB;
  if (!db) return J({ ok: false, mode: 'local', reachable: false, error: 'no database bound' }, 503);
  const path = segments(params), method = request.method, now = nowOf(env), u = new URL(request.url);
  /* mode answers before anything is created or assumed. It is the one endpoint a monitor polls, so it
     has to be true when the database is not: it asks the database a question and reports the answer,
     rather than saying reachable and letting the caller find out otherwise. demo names a mock provider,
     which mints nothing real, so a reader can tell a working register from a working register. */
  if (method === 'GET' && path === 'mode') {
    const provider = cfProvider(env || {}).kind;
    let reachable = false, error = null;
    try { await db.prepare('SELECT 1 AS ok').first(); reachable = true; } catch (e) { error = String((e && e.message) || e); }
    return J({ mode: 'ingato', store: 'studio', reachable, provider, demo: provider === 'mock', ...(error ? { error } : {}), now });
  }
  try {
    await S.init(db);
    await L.initLeaks(db);
    if (method === 'GET') {
      if (path === 'state') return J(await S.state(db, now));
      if (path === 'policy') return J({ policy: POLICY, facts: POLICY_FACTS });
      if (path === 'leaks') return J(await L.listFindings(db, Object.fromEntries(u.searchParams)));
      if (path === 'decoys') return J(await L.listDecoys(db));
      if (path === 'log') return J(await S.logPage(db, { limit: u.searchParams.get('limit'), before: u.searchParams.get('before') }));
      if (path === 'log/verify') return J(await S.verifyChain(db));
      if (path === 'log/export') {
        const r = await S.exportLog(db, u.searchParams.get('format') === 'csv' ? 'csv' : 'json', now);
        return new Response(r.body, { headers: { 'content-type': r.type, 'content-disposition': 'attachment; filename="' + r.filename + '"', 'cache-control': 'no-store' } });
      }
      if (path.startsWith('keys/')) return J(await S.detail(db, path.slice(5), now));
      return J({ ok: false, error: 'not found' }, 404);
    }
    if (method !== 'POST') return J({ ok: false, error: 'not found' }, 404);
    if (!originOk(request, u)) return J({ ok: false, error: 'same-origin only' }, 403);
    /* Who is asking. The gate let them through the door; this decides what they may change. Reads
       stay open behind the gate, writes belong to a person with a role. */
    await U.initUsers(db);
    const needs = path === 'seed' ? 'owner' : path === 'ping' ? 'viewer' : 'editor';
    try {
      await U.requireRole(db, request, needs, now);
    } catch (e) {
      return J({ ok: false, error: e.message, code: e.status === 401 ? 'sign_in' : 'role' }, e.status || 403);
    }
    const body = await readJson(request);
    /* findings and decoys: fingerprints and places only, never a value */
    if (path === 'leaks/add') return J(await L.addFindings(db, now, body || {}));
    if (path === 'leaks/resolve') return J(await L.resolveFinding(db, now, body || {}));
    if (path === 'decoys/add') return J(await L.addDecoy(db, now, body || {}));
    if (path === 'decoys/remove') return J(await L.retireDecoy(db, now, body || {}));
    const fn = { register: S.register, rotate: S.rotate, revoke: S.revoke, ping: S.ping, seed: S.seed }[path];
    if (fn) return J(await fn(db, now, body));
    if (path === 'log/verify') return J(await S.verifyPosted(db, body));
    return J({ ok: false, error: 'not found' }, 404);
  } catch (e) {
    return J({ ok: false, error: e.status ? e.message : 'server error', code: e.code || null }, e.status || 500);
  }
}
