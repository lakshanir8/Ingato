/* Same-origin relay to api.cloudflare.com.
   Why it exists: api.cloudflare.com sends no CORS headers, so a browser cannot call it directly.
   It forwards the caller's own Authorization header, in memory. No storage, no logs, no cookies, no cache. */
const ALLOW = [
  /^accounts$/,
  /^accounts\/[0-9a-f]{32}\/tokens$/,
  /^accounts\/[0-9a-f]{32}\/tokens\/[A-Za-z0-9_-]+$/,
  /^user\/tokens\/verify$/,
  /^user\/tokens\/permission_groups(\?.*)?$/,
];
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

export async function onRequest({ request, params }) {
  const path = (Array.isArray(params.path) ? params.path : [params.path]).join('/');
  const u = new URL(request.url);
  if (path === '__ping') return J({ ok: true, relay: 'pages-function' });

  const origin = request.headers.get('origin');
  if (origin && origin !== u.origin) return J({ ok: false, error: 'relay_origin' }, 403);
  const ref = request.headers.get('referer');
  if (!origin && ref && new URL(ref).origin !== u.origin) return J({ ok: false, error: 'relay_origin' }, 403);

  const full = path + (u.search || '');
  if (!ALLOW.some(r => r.test(full))) return J({ ok: false, error: 'relay_path' }, 403);
  if (request.method !== 'GET' && request.method !== 'POST' && request.method !== 'DELETE') return J({ ok: false, error: 'relay_method' }, 405);

  const auth = request.headers.get('authorization');
  if (!auth || !/^Bearer\s+\S{20,}$/.test(auth)) return J({ ok: false, error: 'relay_auth' }, 400);

  const body = request.method === 'GET' ? undefined : await request.text();
  const up = await fetch('https://api.cloudflare.com/client/v4/' + path + (u.search || ''), {
    method: request.method,
    headers: { authorization: auth, 'content-type': 'application/json', accept: 'application/json' },
    body,
  });
  const out = new Response(up.body, { status: up.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  out.headers.set('x-request-id', up.headers.get('cf-ray') || crypto.randomUUID());
  return out;
}
