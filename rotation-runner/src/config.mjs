/* The runner's settings, read from Worker vars. Two of them are secrets (the provider credential and the
   rotation token); neither is read here. Nothing in this file is a key value. */

const SITE = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const ACCOUNT = /^[0-9a-f]{32}$/;

export const PROVIDER_IDS = ['cloudflare', 'github'];
export const DEFAULTS = { leadDays: 14, overlapHours: 24, namePrefix: 'ingato-runner', orphanGraceHours: 24 };

function int(value, fallback, problems, name, min, max) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) { problems.push(name + ' must be a whole number from ' + min + ' to ' + max); return fallback; }
  return n;
}

export function readConfig(env = {}) {
  const problems = [];
  const ingatoUrl = String(env.INGATO_URL || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(ingatoUrl)) problems.push('INGATO_URL must be an https origin, for example https://ingato.pages.dev');
  const rotationToken = String(env.INGATO_ROTATION_TOKEN || '').trim();
  if (!rotationToken) problems.push('INGATO_ROTATION_TOKEN is missing: wrangler secret put INGATO_ROTATION_TOKEN');

  const leadDays = int(env.LEAD_DAYS, DEFAULTS.leadDays, problems, 'LEAD_DAYS', 0, 89);
  const overlapHours = int(env.OVERLAP_HOURS, DEFAULTS.overlapHours, problems, 'OVERLAP_HOURS', 0, 72);
  const orphanGraceHours = int(env.ORPHAN_GRACE_HOURS, DEFAULTS.orphanGraceHours, problems, 'ORPHAN_GRACE_HOURS', 1, 720);
  const namePrefix = String(env.NAME_PREFIX || DEFAULTS.namePrefix).trim();
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(namePrefix)) problems.push('NAME_PREFIX must be 2 to 31 lowercase letters, digits or dashes');

  let sites = [];
  try { sites = JSON.parse(String(env.SITES || '[]')); }
  catch { problems.push('SITES must be JSON, for example [{"site":"shop.example","provider":"cloudflare","account_id":"..."}]'); }
  if (!Array.isArray(sites) || sites.length === 0) problems.push('SITES must list at least one site');

  const clean = [], seen = new Set();
  for (const entry of Array.isArray(sites) ? sites : []) {
    if (!entry || typeof entry !== 'object') { problems.push('every SITES entry must be an object'); continue; }
    const site = String(entry.site || '');
    if (!SITE.test(site)) { problems.push('SITES entry has a site name that is not hostname-shaped: ' + site); continue; }
    if (seen.has(site)) { problems.push('SITES lists ' + site + ' twice'); continue; }
    seen.add(site);
    if (!PROVIDER_IDS.includes(entry.provider)) { problems.push(site + ': provider must be one of ' + PROVIDER_IDS.join(', ')); continue; }
    const target = { provider: entry.provider };
    if (entry.provider === 'cloudflare') {
      const accountId = String(entry.account_id || '');
      if (!ACCOUNT.test(accountId)) { problems.push(site + ': account_id must be 32 lowercase hex characters'); continue; }
      target.accountId = accountId;
    } else {
      const installationId = String(entry.installation_id || '');
      if (!/^[0-9]{1,20}$/.test(installationId)) { problems.push(site + ': installation_id must be a number'); continue; }
      target.installationId = installationId;
    }
    clean.push({ site, target });
  }
  return { problems, ingatoUrl, rotationToken, leadDays, overlapHours, orphanGraceHours, namePrefix, sites: clean };
}
