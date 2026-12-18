/* PageGate stub: copy to functions/_middleware.js in a Cloudflare Pages site.
   Needs one service binding named PAGEGATE that points at the shared gate service. Holds no codes and no secrets.
   Fails closed: if the gate service is missing, errors, or answers anything unexpected, the visitor gets a 503, never the page. */
/* Per-site settings, all optional. Edit this block only.
   ungated: GET/HEAD paths (never under /auth/) that skip the gate. A path ending in / is a prefix, anything else is an exact match.
   look: title, eyebrow, headline, highlight, intro, welcome, subtitle, badge, accentLight, accentDark, secondaryLight, secondaryDark. */
/* /api/runner/ is ungated on purpose: the rotation runner is a server, not a person, and it cannot hold a gate
   session. That path authenticates itself with a rotation-only bearer token (see functions/_lib/core.js) and can
   only read the schedule and record a rotate, a ping or a revoke. Nothing else is ungated. */
const SITE = {ungated: ['/robots.txt', '/favicon.ico', '/api/runner/'], look: {title: 'Ingato'}};
const b64 = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
const KEEP_OFF = new Set(['content-type', 'content-length', 'content-encoding', 'x-pagegate-pass', 'transfer-encoding']);
const closed = () => new Response('Access gate unavailable. Try again shortly.', {status: 503, headers: {'cache-control': 'no-store', 'retry-after': '30'}});
export async function stub({request, env, next}) {
  let gate;
  try {
    if (!env || !env.PAGEGATE || typeof env.PAGEGATE.fetch !== 'function') return closed();
    /* Only /auth/ requests carry a body to the gate (login forms). Everything else goes without one, so the site's own
       function can still read its POST body after the gate lets the visitor through. */
    const isAuth = new URL(request.url).pathname.startsWith('/auth/');
    const fwd = isAuth ? new Request(request.clone()) : new Request(request.url, {method: request.method, headers: request.headers});
    fwd.headers.set('x-pagegate-site', b64(SITE)); /* always overwritten here, so a visitor cannot set it */
    gate = await env.PAGEGATE.fetch(fwd);
  } catch { return closed(); }
  if (!(gate instanceof Response)) return closed();
  if (gate.headers.get('x-pagegate-pass') !== '1') return gate; /* login page, redirect, 403, 429, 503 from the gate itself */
  if (gate.status !== 204) return closed();
  const page = await next();
  const h = new Headers(page.headers);
  for (const [k, v] of gate.headers) {
    if (KEEP_OFF.has(k)) continue;
    if (k === 'set-cookie') continue;
    h.set(k, v);
  }
  const cookies = gate.headers.getSetCookie ? gate.headers.getSetCookie() : [];
  for (const c of cookies) h.append('set-cookie', c);
  return new Response(page.body, {status: page.status, statusText: page.statusText, headers: h});
}
export const onRequest = stub;
