/* A read-only scan of a Cloudflare account, so an empty register fills in one step.

   It lists the account's API tokens and their expiry through the same relay the token studio
   already uses. Read-only is enforced here rather than promised: every request this module builds
   is a GET, `assertReadOnly` refuses anything else, and the only path it will ask for is the token
   list. Cloudflare does not return a token's value in that list at all — the value exists only in
   the response that created it — so there is nothing to store even by accident. What lands in the
   register is the token's name, its expiry, and the first 8 characters of the sha256 of its id.
   The id itself never leaves this module. */

import { fp8 } from './hash.js';

export const CF = {
  path: (accountId) => `accounts/${accountId}/tokens?per_page=50`,
  idOk: (id) => /^[0-9a-f]{32}$/.test(String(id || '')),
};

export class ScanRefused extends Error {
  constructor(message) { super(message); this.name = 'ScanRefused'; }
}

export function assertReadOnly({ method, path }) {
  if (String(method).toUpperCase() !== 'GET') throw new ScanRefused('the account scan only reads');
  if (!/^accounts\/[0-9a-f]{32}\/tokens(\?.*)?$/.test(String(path))) throw new ScanRefused('the account scan only lists tokens');
  return true;
}

export function scanRequest(accountId) {
  if (!CF.idOk(accountId)) throw new ScanRefused('a Cloudflare account id is 32 hex characters');
  const req = { method: 'GET', path: CF.path(accountId) };
  assertReadOnly(req);
  return req;
}

const DAY = 864e5;

/* expires_on is absent or null on a token that never expires. The register has no such state: a
   key with no rotate-by date is refused, so a never-expiring token gets the policy maximum and a
   warning that says so. A token expiring later than the 90-day cap is clamped to the cap, and the
   warning carries the date Cloudflare actually holds. */
export function mapTokens(response, { now = Date.now(), policy = { maxAgeDays: 90 }, reminderDays = 14 } = {}) {
  const list = Array.isArray(response?.result) ? response.result
    : Array.isArray(response?.result?.tokens) ? response.result.tokens
    : Array.isArray(response) ? response : null;
  if (!list) throw new ScanRefused('that is not a Cloudflare token list');
  const cap = now + policy.maxAgeDays * DAY;
  return list.map(t => {
    const id = String(t.id || '');
    const expires = t.expires_on ? Date.parse(t.expires_on) : 0;
    const warnings = [];
    let rotate_by = expires;
    if (!expires) { rotate_by = cap; warnings.push({ field: 'rotate_by', message: `"${t.name || id}" never expires in Cloudflare; rotate-by is set to the ${policy.maxAgeDays}-day policy limit` }); }
    else if (expires > cap) { rotate_by = cap; warnings.push({ field: 'rotate_by', message: `"${t.name || id}" expires ${new Date(expires).toISOString().slice(0, 10)}, past the ${policy.maxAgeDays}-day limit; rotate-by is set to the limit` }); }
    const days = Math.ceil((rotate_by - now) / DAY);
    return {
      token_id: id,                 /* internal: hashed to a fingerprint below, never returned */
      label: String(t.name || 'unnamed token').slice(0, 120),
      expires_on: expires || null,
      status: String(t.status || 'active'),
      rotate_by,
      days_left: days,
      expiry: !expires ? 'none' : expires <= now ? 'expired' : days <= reminderDays ? 'soon' : 'ok',
      warnings,
    };
  }).filter(r => !!r.token_id);
}

/* The rows the import engine takes. `site` is the one thing Cloudflare does not tell us, so it is
   the literal "cloudflare.com" and the preview says it can be edited after import. */
export async function toCandidates(mapped) {
  const out = [];
  for (const row of mapped) {
    out.push({
      site: 'cloudflare.com',
      label: row.label,
      rotate_by: row.rotate_by,
      fingerprint: await fp8(row.token_id),
      note: `Cloudflare token · expiry ${row.expires_on ? new Date(row.expires_on).toISOString().slice(0, 10) : 'none'} · scan`,
    });
  }
  return out;
}

/* What the page shows: how many are already known, so a second scan adds nothing. No token id and
   no value is in the answer. */
export async function scanSummary(response, { existing = [], now = Date.now(), policy = { maxAgeDays: 90 }, reminderDays = 14 } = {}) {
  const mapped = mapTokens(response, { now, policy, reminderDays });
  const candidates = await toCandidates(mapped);
  const known = new Set(existing.map(k => String(k?.fp || '').toLowerCase()));
  const rows = candidates.map((c, i) => ({
    site: c.site, label: c.label, rotate_by: c.rotate_by, fingerprint: c.fingerprint, note: c.note,
    expires_on: mapped[i].expires_on, expiry: mapped[i].expiry, days_left: mapped[i].days_left,
    status: mapped[i].status, known: known.has(c.fingerprint),
  }));
  return {
    ok: true,
    total: rows.length,
    known: rows.filter(r => r.known).length,
    fresh: rows.filter(r => !r.known).length,
    rows,
    warnings: mapped.flatMap(m => m.warnings),
  };
}
