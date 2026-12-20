/* The rotation runner's surface, in the studio build. Same four paths and the same rule as the
   root API: a bearer token whose SHA-256 is the only form stored (PGK_ROTATION_TOKEN_SHA256)
   opens schedule, rotate, ping and revoke, and nothing else. A browser's Origin header is not
   accepted here, and the register's own write rules still apply underneath.

   The runner holds the provider credential and both key values; nothing it sends us carries a
   value, and every answer here is fingerprints, sites and dates. */
import * as S from '../../_lib/store.js';
import { J, readJson, segments, nowOf } from '../../_lib/http.js';

/* Constant time: every byte is compared whatever the input, so a wrong token cannot be found by
   timing. A missing or malformed stored digest lets nobody in. */
export async function runnerTokenOk(env, header) {
  const stored = String((env && env.PGK_ROTATION_TOKEN_SHA256) || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(stored)) return false;
  const m = /^Bearer\s+(\S{20,})$/.exec(String(header || ''));
  if (!m) return false;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1]));
  const got = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= stored.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

/* What a runner needs to plan: every key it has not finished with, its status from the register's
   clock, and the stop time of a key that is inside an overlap. */
export async function runnerSchedule(db, now) {
  const rows = (await db.prepare('SELECT * FROM pgk_keys ORDER BY site, created_at DESC').all()).results || [];
  const keys = rows.map(k => ({
    site: k.site,
    fp: k.fp,
    status: S.view(k, now).status,
    rotate_by: k.rotate_by,
    stops_at: k.retire_at == null ? null : k.retire_at,
    revoked_at: k.revoked_at == null ? null : k.revoked_at,
    replaced_by: k.replaced_by || null,
  })).filter(k => k.revoked_at == null);
  return { ok: true, now, keys };
}

export async function onRequest({ request, env, params }) {
  const db = env && env.DB;
  if (!db) return J({ ok: false, error: 'no database bound' }, 503);
  const route = segments(params).join('/');
  const now = nowOf(env);

  /* The token is checked before anything else, so an unauthenticated caller learns nothing about
     the register, not even whether a route exists. */
  if (!(await runnerTokenOk(env, request.headers.get('authorization')))) {
    return J({ ok: false, error: 'runner token required' }, 401);
  }

  try {
    await S.init(db);
    if (request.method === 'GET') {
      if (route === 'schedule') return J(await runnerSchedule(db, now));
      return J({ ok: false, error: 'not found' }, 404);
    }
    if (request.method !== 'POST') return J({ ok: false, error: 'not found' }, 404);
    const body = await readJson(request);
    /* Every write keeps the register's own refusals: a field named key, value, secret, token or
       password is rejected by cleanBody before anything is stored. */
    if (route === 'rotate') return J({ ok: true, ...(await S.rotate(db, now, body || {})) });
    if (route === 'ping') return J({ ok: true, ...(await S.ping(db, now, body || {})) });
    if (route === 'revoke') return J({ ok: true, ...(await S.revoke(db, now, body || {})) });
    return J({ ok: false, error: 'not found' }, 404);
  } catch (e) {
    return J({ ok: false, error: e.status ? e.message : 'server error', code: e.code || null }, e.status || 500);
  }
}
