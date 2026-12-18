/* Same-origin relay to the Cloudflare API, in front of the provider in _lib/tokens.js.

   Why it exists: api.cloudflare.com sends no CORS headers, so a browser cannot call it directly.
   It forwards the caller's own Authorization header, in memory. No storage, no logs, no cookies, no cache.

   CF_PROVIDER=mock (the default) answers from the mock in _lib/cf-mock.js, so the create and rotate
   flows run end to end with no account and no network. CF_PROVIDER=live with CF_LIVE_AUTHORISED=1
   relays to api.cloudflare.com. Without the second flag the live path refuses instead of guessing. */
import { J, readBody, sameOrigin, segments } from '../../_lib/http.js';
import { cfProvider, ALLOW } from '../../_lib/tokens.js';

export async function onRequest({ request, env, params }) {
  const path = segments(params);
  const u = new URL(request.url);
  const provider = cfProvider(env || {});
  if (path === '__ping') return J({ ok: true, relay: 'pages-function', provider: provider.kind });

  if (!sameOrigin(request, u)) return J({ ok: false, error: 'relay_origin' }, 403);
  const full = path + (u.search || '');
  if (!ALLOW.some(r => r.test(full))) return J({ ok: false, error: 'relay_path' }, 403);
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) return J({ ok: false, error: 'relay_method' }, 405);

  if (provider.kind === 'locked') {
    return J({ ok: false, error: provider.reason === 'live_not_authorised' ? 'live_cloudflare_not_authorised' : 'provider_misconfigured', detail: 'The live Cloudflare path is off until it is authorised. Set CF_PROVIDER=live and CF_LIVE_AUTHORISED=1 to turn it on; until then the mock answers.' }, 403);
  }

  const auth = request.headers.get('authorization') || '';
  const bearer = auth.replace(/^Bearer\s+/i, '').trim();
  if (provider.kind === 'live' && !/^Bearer\s+\S{20,}$/.test(auth)) return J({ ok: false, error: 'relay_auth' }, 400);

  let body;
  if (request.method !== 'GET') { try { body = await readBody(request); } catch (e) { return J({ ok: false, error: e.message }, e.status || 400); } }

  const r = await provider.handle({ method: request.method, path, query: u.search || '', bearer, body });
  return J(r.body, r.status, { 'x-request-id': crypto.randomUUID() });
}
