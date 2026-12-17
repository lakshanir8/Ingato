/* Response and request helpers shared by the Pages functions. No framework: a Pages Function is a
   function that returns a Response, and that is all this needs. */
const BASE = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export const J = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { ...BASE, ...extra } });

export function segments(params) {
  const p = params && params.path;
  return (Array.isArray(p) ? p : [p]).filter(x => x != null).join('/');
}

/* Writes are same-origin only, and a write must say so: a POST from another site, including a form
   post, is refused. Browsers send Origin on every non-GET, same-origin included, so a write with no
   Origin is not a browser doing the right thing. */
export function originOk(request, url) {
  return request.headers.get('origin') === url.origin;
}

/* Reads through the relay: a browser does not send Origin on a same-origin GET, so fall back to the
   referer, and allow a client that sends neither (the gate still stands in front). */
export function sameOrigin(request, url) {
  const o = request.headers.get('origin');
  if (o) return o === url.origin;
  const r = request.headers.get('referer');
  if (!r) return true;
  try { return new URL(r).origin === url.origin; } catch { return false; }
}

/* A body that may legitimately be empty (Cloudflare's roll takes none): empty means undefined. */
export async function readBody(request, limit = 65536) {
  const t = await request.text();
  if (!t.trim()) return undefined;
  if (t.length > limit) { const e = new Error('Too large'); e.status = 413; throw e; }
  try { return JSON.parse(t); } catch { const e = new Error('JSON body required'); e.status = 400; throw e; }
}

export async function readJson(request, limit = 16384) {
  const t = await request.text();
  if (t.length > limit) { const e = new Error('Too large'); e.status = 413; throw e; }
  let v;
  try { v = JSON.parse(t); } catch { const e = new Error('JSON body required'); e.status = 400; throw e; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) { const e = new Error('JSON object required'); e.status = 400; throw e; }
  return v;
}

/* The clock seam. Production uses Date.now(); a test passes env.STUDIO_CLOCK so a status can be
   checked at a chosen instant instead of by waiting. Nothing else can set it. */
export const nowOf = env => (env && typeof env.STUDIO_CLOCK === 'function' ? Number(env.STUDIO_CLOCK()) : Date.now());
