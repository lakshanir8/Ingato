/* Outgoing alerts. A message holds: kind, site, 8-hex fingerprint, an owner label when the register has one, and days left.
   Never a key. Webhook only (no paid service): the URL comes from the environment, never from a request.
   https is required, except http to localhost for tests and home use.
   Brought across from the earlier console build unchanged in behaviour; the kinds now include leak-found and decoy-tripped,
   which is what gaps 3 and 4 needed. */
export function webhookUrl(env) {
  const u = env && (env.PGK_ALERT_WEBHOOK_URL || env.ALERT_WEBHOOK_URL); if (!u) return null;
  try { const x = new URL(u); const local = ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname); return x.protocol === 'https:' || (x.protocol === 'http:' && local) ? x.href : null; } catch { return null; }
}
const hmac = async (secret, text) => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join(''); };
export function textOf(a) {
  const who = a.owner ? ' (owner ' + a.owner + ')' : '';
  if (a.kind === 'overdue') return 'Ingato: key ' + a.fp + ' for ' + a.site + who + ' is overdue for rotation.';
  if (a.kind === 'due-soon') return 'Ingato: key ' + a.fp + ' for ' + a.site + who + ' must rotate in ' + a.days_left + ' day(s).';
  if (a.kind === 'leak-found') return 'Ingato: a scan found the key ' + a.fp + (a.site ? ' for ' + a.site : '') + who + ' in a file. Rotate it.';
  if (a.kind === 'decoy-tripped') return 'Ingato: decoy key ' + a.fp + (a.site ? ' for ' + a.site : '') + who + ' was used. Someone found a fake key you planted.';
  return 'Ingato: ' + a.kind + ' ' + a.fp;
}
/* Returns an async sender (alert) => void that throws on failure, or null when no webhook is configured. */
export function makeSender(env, fetchImpl = fetch) {
  const url = webhookUrl(env); if (!url) return null; const secret = env.PGK_ALERT_SECRET || env.ALERT_SECRET;
  return async a => {
    const body = JSON.stringify({ service: 'ingato', kind: a.kind, site: a.site, fp: a.fp, owner: a.owner || null, days_left: a.days_left ?? null, text: textOf(a), ts: new Date().toISOString() });
    const headers = { 'content-type': 'application/json' }; if (secret) headers['x-ingato-signature'] = await hmac(secret, body);
    const r = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!r.ok) throw new Error('webhook HTTP ' + r.status);
  };
}
