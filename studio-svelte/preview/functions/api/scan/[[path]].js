/* The read-only account scan.

   One POST in, one GET out. The pasted token is used for that request and then dropped: it is not
   stored, not logged and not echoed. The endpoint cannot reach any other Cloudflare path, so a
   scan cannot create, rotate or revoke anything even if the page is tampered with. */

import { scanRequest, scanSummary, assertReadOnly, ScanRefused } from '../../../assets/engine/cf-scan.js';
import { json, fail, originOk, readJson, registerState } from '../../_lib/http.js';

export async function onRequest({ request, env }) {
  if (request.method.toUpperCase() !== 'POST') return fail('use POST', 405);
  if (!originOk(request)) return fail('origin', 403, { fix: 'scan from the page itself' });
  let body;
  try { body = await readJson(request); } catch { return fail('bad body', 400); }

  const accountId = String(body.account_id || '').trim();
  const token = String(body.token || '').trim();
  if (!token || token.length < 20) return fail('no token pasted', 422, { fix: 'paste a token with API Tokens: Read; it is used once and not stored' });

  let req;
  try { req = scanRequest(accountId); } catch (err) { return fail(err.message, 422, { fix: 'the account id is the 32-character one from the Cloudflare dashboard URL' }); }
  assertReadOnly(req);

  let up;
  try {
    up = await fetch('https://api.cloudflare.com/client/v4/' + req.path, {
      method: 'GET',
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    });
  } catch (err) {
    return fail('cloudflare did not answer: ' + String(err && err.message || err), 502);
  }
  const payload = await up.json().catch(() => null);
  if (!up.ok || !payload || payload.success === false) {
    const msg = payload?.errors?.[0]?.message || `Cloudflare answered ${up.status}`;
    return fail(msg, up.status === 403 ? 403 : 502, { fix: 'the token needs API Tokens: Read on this account, and the account id must be its own' });
  }

  try {
    const reg = await registerState(request, env);
    const summary = await scanSummary(payload, { existing: reg.ok ? reg.keys : [], now: Date.now(), policy: { maxAgeDays: 90 } });
    return json({ ok: true, register: { ok: reg.ok, error: reg.ok ? null : reg.error }, ...summary });
  } catch (err) {
    return fail(err instanceof ScanRefused ? err.message : String(err && err.message || err), 502);
  }
}
