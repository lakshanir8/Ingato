/* The handoff: Studio -> Ingato.
   Two deployments today, one process once merged.
   - Merged: register() from functions/_lib/core.js runs here against the same D1. No network, no secret.
   - Separate: forwards to Ingato's /api/register with a service token held as a Pages secret on both sides.
     No secret is ever asked of the owner: it is generated at deploy time and never leaves the two servers.
   If Ingato is unreachable the answer is explicit (mode:"local", reachable:false); the page says "not registered",
   never "registered". */
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const FP = /^[0-9a-f]{8}$/, SITE = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const FORBIDDEN = /^(key|value|secret|token|password|apikey|api_key)$/i;

export async function onRequest({ request, env, params }) {
  const path = (Array.isArray(params.path) ? params.path : [params.path]).join('/');
  const u = new URL(request.url);
  const ingato = env && env.INGATO_URL, service = env && env.INGATO_SERVICE_TOKEN;

  if (path === 'mode') return J({ mode: ingato && service ? 'ingato' : 'local', ingato: ingato || null });

  if (path !== 'register' || request.method !== 'POST') return J({ ok: false, error: 'not found' }, 404);
  const origin = request.headers.get('origin');
  if (origin && origin !== u.origin) return J({ ok: false, error: 'same-origin only' }, 403);

  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return J({ ok: false, error: 'JSON body required' }, 400);
  for (const k of Object.keys(b)) if (FORBIDDEN.test(k)) return J({ ok: false, error: 'Key values are never accepted. Send the 8-hex fingerprint only.' }, 422);
  if (typeof b.fp !== 'string' || !FP.test(b.fp)) return J({ ok: false, error: 'fp must be 8 lowercase hex characters' }, 422);
  if (typeof b.site !== 'string' || !SITE.test(b.site)) return J({ ok: false, error: 'site must be a lowercase hostname-like name' }, 422);

  if (!ingato || !service) return J({ ok: false, mode: 'local', reachable: false, error: 'Ingato is not wired to this deployment yet' });

  const payload = { fp: b.fp, site: b.site, rotate_by: b.rotate_by, note: String(b.note || '').slice(0, 120) };
  try {
    const r = await fetch(new URL('/api/register', ingato), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: new URL(ingato).origin, 'x-ingato-service': service },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    });
    const j = await r.json().catch(() => ({}));
    return J({ ok: r.ok, mode: 'ingato', reachable: true, status: r.status, result: j }, r.ok ? 200 : r.status);
  } catch (e) {
    return J({ ok: false, mode: 'ingato', reachable: false, error: 'Ingato did not answer: ' + (e.name || 'network') }, 503);
  }
}
