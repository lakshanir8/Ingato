/* Alerts that leave the page.

   The register only warns when someone opens it, so a key can go overdue unread. This module is
   the whole delivery path and it holds no secrets and no key values:

   - three channels (webhook, email, chat webhook), each OFF until a destination is set;
   - one alert names a key by label and 8-character fingerprint, never by a value;
   - retries with backoff on a network error, 429 and 5xx, never on any other 4xx;
   - a per-day cap plus a per-key gap, so one broken key cannot flood the inbox;
   - a send is only ever attempted when a caller passes `allowSend: true`, which the HTTP layer
     only does for a confirmed test or a cron call carrying the operator's secret.

   Pure ESM with no imports, so the same file runs in the browser, in a Pages Function and under
   `node --test`. Every side effect is injected: `fetch`, `now`, `sleep`, `store`. */

export const DAY_MS = 864e5;

export const LIMITS = {
  maxPerDay: 20,          // across every channel together
  gapHours: 20,           // one alert per key and kind inside this window
  attempts: 3,
  backoffMs: [1000, 5000, 25000],
  timeoutMs: 10000,
  maxRetryAfterMs: 60000,
};

export const CHANNELS = ['webhook', 'email', 'chat'];

/* Free-tier email: Cloudflare Email Routing receives mail but does not send it, so email goes out
   through a provider's HTTP API. Resend's free tier (3,000 a month, 100 a day) and Brevo's
   (300 a day) both fit. The provider key is never in this object or in the database: it lives in
   the ALERTS_EMAIL_KEY environment secret. */
export const EMAIL_PROVIDERS = {
  resend: { endpoint: 'https://api.resend.com/emails', from: 'Ingato <alerts@example.com>' },
  brevo: { endpoint: 'https://api.brevo.com/v3/smtp/email', from: 'Ingato <alerts@example.com>' },
};

/* Chat hosts he is likely to paste. Anything else is accepted if it is https, with a warning,
   because a self-hosted Mattermost or a Teams workflow URL is a legitimate destination. */
const CHAT_HOSTS = [
  'hooks.slack.com', 'discord.com', 'discordapp.com', 'chat.googleapis.com',
  'webhook.office.com', 'outlook.office.com', 'mattermost', 'hooks.chime.aws',
];

export function defaultSettings() {
  return {
    version: 1,
    cap: LIMITS.maxPerDay,
    webhook: { on: false, url: '' },
    email: { on: false, address: '', provider: 'resend', endpoint: EMAIL_PROVIDERS.resend.endpoint, from: EMAIL_PROVIDERS.resend.from },
    chat: { on: false, url: '' },
    updated_at: 0,
  };
}

/* ── settings ─────────────────────────────────────────────── */

const isHttps = (s) => {
  try { const u = new URL(String(s)); return u.protocol === 'https:' && !!u.hostname; } catch { return false; }
};
const looksLikeEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());

/* A channel is armed only when it is switched on AND has a destination. A switch with no
   destination is turned back off here rather than trusted, so no code path can send to nothing
   or fall back to a default target. */
export function validateSettings(input = {}, { now = Date.now() } = {}) {
  const base = defaultSettings();
  const out = { ...base, ...(input || {}) };
  const errors = [];
  const warnings = [];

  const cap = Number(out.cap);
  out.cap = Number.isFinite(cap) ? Math.min(Math.max(Math.trunc(cap), 1), 200) : LIMITS.maxPerDay;
  if (Number.isFinite(cap) && cap !== out.cap) warnings.push({ field: 'cap', message: `the daily cap is kept between 1 and 200; set to ${out.cap}` });

  const w = out.webhook || {};
  out.webhook = { on: !!w.on, url: String(w.url || '').trim() };
  if (out.webhook.on) {
    if (!out.webhook.url) { out.webhook.on = false; errors.push({ field: 'webhook.url', message: 'a webhook switch with no URL stays off', fix: 'paste the https URL the alert should POST to, then switch it on' }); }
    else if (!isHttps(out.webhook.url)) errors.push({ field: 'webhook.url', message: 'the webhook URL must be https', fix: 'use the https:// address of the endpoint; http is refused so the alert is not sent in the clear' });
  }

  const e = out.email || {};
  const provider = EMAIL_PROVIDERS[e.provider] ? e.provider : 'resend';
  out.email = {
    on: !!e.on,
    address: String(e.address || '').trim(),
    provider,
    endpoint: String(e.endpoint || EMAIL_PROVIDERS[provider].endpoint).trim(),
    from: String(e.from || EMAIL_PROVIDERS[provider].from).trim(),
  };
  if (out.email.on) {
    if (!out.email.address) { out.email.on = false; errors.push({ field: 'email.address', message: 'an email switch with no address stays off', fix: 'type the address that should receive the alert, then switch it on' }); }
    else if (!looksLikeEmail(out.email.address)) errors.push({ field: 'email.address', message: 'that is not an email address', fix: 'use one address, like you@example.com' });
    if (!isHttps(out.email.endpoint)) errors.push({ field: 'email.endpoint', message: 'the email provider endpoint must be https', fix: `leave it at ${EMAIL_PROVIDERS[provider].endpoint}` });
  }

  const c = out.chat || {};
  out.chat = { on: !!c.on, url: String(c.url || '').trim() };
  if (out.chat.on) {
    if (!out.chat.url) { out.chat.on = false; errors.push({ field: 'chat.url', message: 'a chat switch with no URL stays off', fix: 'paste the incoming-webhook URL from Slack, Discord, Google Chat or Teams, then switch it on' }); }
    else if (!isHttps(out.chat.url)) errors.push({ field: 'chat.url', message: 'the chat webhook URL must be https', fix: 'copy the whole https:// URL the chat app gave you' });
    else if (!CHAT_HOSTS.some(h => out.chat.url.includes(h))) warnings.push({ field: 'chat.url', message: 'this is not a Slack, Discord, Google Chat or Teams host; it is used as given' });
  }

  out.updated_at = Number(now) || Date.now();
  return { ok: errors.length === 0, settings: out, errors, warnings };
}

export function armedChannels(settings) {
  return CHANNELS.filter(ch => settings?.[ch]?.on === true && hasDestination(settings[ch]));
}
function hasDestination(ch) {
  if (!ch) return false;
  if (ch.url) return true;
  return !!ch.address;
}

/* ── the alert itself ─────────────────────────────────────── */

const FP8 = /^[0-9a-f]{8}$/;
const HEX64 = /^[0-9a-f]{64}$/i;
const SECRET_FIELDS = /^(value|secret|token|key|password|key_value|api_?key|plaintext)$/i;

export class AlertRefused extends Error {
  constructor(message) { super(message); this.name = 'AlertRefused'; }
}

/* The one function allowed to build an outgoing alert. It refuses rather than redacts: an alert
   that cannot be built from a label and a fingerprint is a bug, not something to send quietly. */
export function buildAlert(key, kind, now = Date.now()) {
  if (!key || typeof key !== 'object') throw new AlertRefused('no key');
  const fp = String(key.fp || key.fingerprint || '').toLowerCase();
  if (!FP8.test(fp)) throw new AlertRefused('an alert carries an 8-character fingerprint, nothing longer');
  const label = String(key.label || '').trim();
  if (!label) throw new AlertRefused('an alert needs a label');
  if (HEX64.test(label)) throw new AlertRefused('the label looks like a digest');
  const site = String(key.site || '').trim();
  const rotateBy = Number(key.rotate_by) || 0;
  if (!rotateBy) throw new AlertRefused('an alert needs the rotate-by date');
  if (kind !== 'overdue' && kind !== 'due_soon') throw new AlertRefused('unknown alert kind');

  const payload = {
    service: 'ingato',
    kind,
    subject: { label, fp, site },
    rotate_by: rotateBy,
    rotate_by_iso: new Date(rotateBy).toISOString().slice(0, 10),
    days_left: Math.ceil((rotateBy - now) / DAY_MS),
    at: Number(now),
  };
  assertNoSecret(payload);
  return payload;
}

/* Belt and braces over the whole payload: no field may be named like a secret, no string may be
   a 64-character digest, and no string may be long enough to be a key. */
export function assertNoSecret(value, path = 'payload') {
  if (value == null) return;
  if (typeof value === 'string') {
    if (HEX64.test(value)) throw new AlertRefused(`${path} is a full digest`);
    if (value.length > 256) throw new AlertRefused(`${path} is too long to be a label`);
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return;
  if (Array.isArray(value)) { value.forEach((v, i) => assertNoSecret(v, `${path}[${i}]`)); return; }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_FIELDS.test(k)) throw new AlertRefused(`${path}.${k} is a secret field`);
      assertNoSecret(v, `${path}.${k}`);
    }
  }
}

export function alertText(payload) {
  const when = payload.kind === 'overdue' ? 'is overdue for rotation' : 'is due for rotation soon';
  const days = payload.days_left;
  const left = days < 0 ? `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} past` : `${days} day${days === 1 ? '' : 's'} left`;
  return [
    `Ingato: the key "${payload.subject.label}" on ${payload.subject.site || 'an unnamed site'} ${when}.`,
    `Fingerprint ${payload.subject.fp} · rotate-by ${payload.rotate_by_iso} · ${left}.`,
    'This message names the key by label and fingerprint only. No key value is stored or sent.',
  ].join('\n');
}

/* ── what is due ──────────────────────────────────────────── */

/* Due-soon and overdue only. A revoked or retiring key never alerts, and neither does a key with
   no rotate-by date, because there is nothing to warn about. */
export function dueAlerts(keys = [], now = Date.now(), { reminderDays = 14 } = {}) {
  const out = [];
  for (const k of keys) {
    if (!k || k.revoked_at) continue;
    const rotateBy = Number(k.rotate_by) || 0;
    if (!rotateBy) continue;
    const fp = String(k.fp || '').toLowerCase();
    if (!FP8.test(fp)) continue;
    const days = Math.ceil((rotateBy - now) / DAY_MS);
    if (days < 0) out.push({ key: k, kind: 'overdue', days_left: days });
    else if (days <= reminderDays) out.push({ key: k, kind: 'due_soon', days_left: days });
  }
  /* The most overdue first, so a cap trims the least urgent rather than the worst. */
  return out.sort((a, b) => a.days_left - b.days_left);
}

/* ── delivery ─────────────────────────────────────────────── */

export const sleepDefault = (ms) => new Promise(r => setTimeout(r, ms));

function retryDelay(attempt, retryAfterMs) {
  const base = LIMITS.backoffMs[Math.min(attempt, LIMITS.backoffMs.length - 1)];
  if (Number.isFinite(retryAfterMs) && retryAfterMs > 0) return Math.min(retryAfterMs, LIMITS.maxRetryAfterMs);
  return base;
}

export function shouldRetry(status) {
  if (status === 0) return true;               // network error, no response
  if (status === 429) return true;
  return status >= 500 && status <= 599;
}

export function requestFor(channel, settings, payload, env = {}) {
  const text = alertText(payload);
  const json = { ...payload, text };
  if (channel === 'webhook') {
    return { url: settings.webhook.url, init: { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'ingato-alerts/1' }, body: JSON.stringify(json) } };
  }
  if (channel === 'chat') {
    /* Slack, Discord, Google Chat and Teams all accept a JSON body with a text field; the extra
       fields are ignored by the ones that do not use them. */
    return { url: settings.chat.url, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text, ...json }) } };
  }
  if (channel === 'email') {
    const key = env.ALERTS_EMAIL_KEY || '';
    const provider = settings.email.provider;
    const body = provider === 'brevo'
      ? { sender: { email: addressOf(settings.email.from) }, to: [{ email: settings.email.address }], subject: subjectFor(payload), textContent: text }
      : { from: settings.email.from, to: [settings.email.address], subject: subjectFor(payload), text };
    return { url: settings.email.endpoint, init: { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'api-key': key }, body: JSON.stringify(body) }, missingKey: !key };
  }
  throw new AlertRefused(`unknown channel ${channel}`);
}
const addressOf = (s) => { const m = String(s).match(/<([^>]+)>/); return (m ? m[1] : s).trim(); };
const subjectFor = (p) => `Ingato: ${p.subject.label} ${p.kind === 'overdue' ? 'is overdue' : 'is due for rotation'}`;

/* One channel, one alert, up to LIMITS.attempts tries. Returns what happened; it never throws for
   a delivery failure, because a failed channel must not stop the next one. */
export async function deliver(channel, settings, payload, { fetch: f = globalThis.fetch, sleep = sleepDefault, env = {}, now = Date.now } = {}) {
  const req = requestFor(channel, settings, payload, env);
  if (req.missingKey) return { channel, ok: false, status: 0, attempts: 0, error: 'no provider key in ALERTS_EMAIL_KEY', unarmed: true };
  let last = { status: 0, error: 'not attempted' };
  let wait = 0;
  for (let attempt = 0; attempt < LIMITS.attempts; attempt++) {
    if (wait) await sleep(wait);
    let res;
    try {
      res = await f(req.url, { ...req.init, signal: AbortSignal.timeout(LIMITS.timeoutMs) });
    } catch (err) {
      last = { status: 0, error: String(err && err.message || err) };
      if (attempt + 1 >= LIMITS.attempts) return { channel, ok: false, attempts: attempt + 1, at: now(), ...last };
      wait = retryDelay(attempt);
      continue;
    }
    if (res.ok) return { channel, ok: true, status: res.status, attempts: attempt + 1, at: now() };
    const retryAfter = Number(res.headers?.get?.('retry-after')) * 1000;
    last = { status: res.status, error: `HTTP ${res.status}` };
    if (!shouldRetry(res.status) || attempt + 1 >= LIMITS.attempts) return { channel, ok: false, attempts: attempt + 1, at: now(), ...last };
    wait = retryDelay(attempt, Number.isFinite(retryAfter) ? retryAfter : 0);
  }
  return { channel, ok: false, attempts: LIMITS.attempts, at: now(), ...last };
}

/* ── the run ──────────────────────────────────────────────── */

export const dayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/* store: {
     sentToday(day) -> number of alerts already sent that UTC day
     lastSent(fp, kind) -> epoch ms of the last one, or 0
     record(entry) -> void
   } */
export async function runAlerts({ keys = [], settings, store, now = Date.now(), env = {}, fetch: f = globalThis.fetch, sleep = sleepDefault, allowSend = false, limit = null }) {
  const report = { allowed: false, sent: [], skipped: [], failed: [], capped: 0, unarmed: [], reason: '' };
  if (!allowSend) { report.reason = 'sending is off until the operator confirms'; return report; }

  const { settings: s, errors } = validateSettings(settings, { now });
  const armed = armedChannels(s);
  if (errors.length) { report.reason = 'settings are not valid: ' + errors.map(e => e.message).join('; '); return report; }
  if (!armed.length) { report.reason = 'no channel has a destination, so nothing is sent'; return report; }

  report.allowed = true;
  const due = dueAlerts(keys, now, { reminderDays: env.ALERTS_REMINDER_DAYS ? Number(env.ALERTS_REMINDER_DAYS) : 14 });
  if (limit) due.length = Math.min(due.length, limit);

  let sentToday = Number(await store.sentToday(dayKey(now))) || 0;
  const gapMs = LIMITS.gapHours * 3600e3;

  for (const item of due) {
    if (sentToday >= s.cap) { report.capped = due.length - (report.sent.length + report.skipped.length + report.failed.length); break; }
    const last = Number(await store.lastSent(item.key.fp, item.kind)) || 0;
    if (last && now - last < gapMs) { report.skipped.push({ fp: item.key.fp, kind: item.kind, reason: `already alerted ${Math.round((now - last) / 3600e3)}h ago` }); continue; }

    let payload;
    try { payload = buildAlert(item.key, item.kind, now); }
    catch (err) { report.failed.push({ fp: item.key.fp, kind: item.kind, channel: '-', error: err.message }); continue; }

    let anyOk = false;
    for (const channel of armed) {
      if (sentToday >= s.cap) { report.capped++; break; }
      const res = await deliver(channel, s, payload, { fetch: f, sleep, env, now: () => Date.now() });
      const entry = { at: Date.now(), channel, fp: payload.subject.fp, label: payload.subject.label, site: payload.subject.site, kind: payload.kind, ok: res.ok, status: res.status || 0, attempts: res.attempts || 0, error: res.error || '' };
      if (res.ok) { sentToday++; anyOk = true; report.sent.push(entry); }
      else if (res.unarmed) report.unarmed.push({ channel, error: res.error });
      else report.failed.push(entry);
      await store.record(entry);
    }
    /* The gap is written once per key and kind, whether or not every channel took it, so a channel
       that is down does not turn into a retry loop on the next run. */
    if (anyOk) await store.markSent?.(item.key.fp, item.kind, now);
  }
  if (!report.sent.length && !report.failed.length && !report.skipped.length && !report.capped) report.reason = 'nothing was due';
  return report;
}
