/* One health answer, earned rather than asserted.

   Why it exists: the deploy scripts used to ask /auth/health, which is not a route here, so the check
   passed on whatever the asset layer answered for an unknown path. A health check that cannot fail is
   not a health check. This one queries the database it depends on, names the provider behind the token
   relay, and says plainly when that provider is a mock that mints nothing real.

   200 with ok:true only when the database answered. 503 otherwise, with the reason. */
import * as S from '../_lib/store.js';
import { J, nowOf } from '../_lib/http.js';
import { cfProvider } from '../_lib/tokens.js';

export async function onRequest({ env }) {
  const db = env && env.DB;
  const provider = cfProvider(env || {}).kind;
  let dbOk = false, keys = null, error = null;
  if (!db) error = 'no database bound';
  else {
    try {
      await S.init(db);
      const row = await db.prepare('SELECT COUNT(*) AS n FROM pgk_keys').first();
      keys = Number((row && row.n) || 0);
      dbOk = true;
    } catch (e) { error = String((e && e.message) || e); }
  }
  return J({
    ok: dbOk, service: 'ingato', store: dbOk ? 'd1' : 'absent', keys,
    provider, demo: provider === 'mock', checked_at: nowOf(env),
    ...(error ? { error } : {}),
  }, dbOk ? 200 : 503, { 'cache-control': 'no-store' });
}
