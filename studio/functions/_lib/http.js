/* Shared HTTP and storage helpers for the two newer surfaces (alerts, import).
   A file or folder whose name starts with an underscore is not routed by Pages, so nothing here
   is reachable on its own. */

import { tablesPresent } from './schema.js';

export const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra },
});

export const fail = (error, status = 400, rest = {}) => json({ ok: false, error, code: null, ...rest }, status);

/* Same rule as the register and the relay: a write must come from the site's own origin. A browser
   sends Origin; a script has to set it. This is not authentication — the gate in front is — it
   stops another site's page from posting here with the visitor's cookies. */
export function originOk(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export async function readJson(request, limit = 512 * 1024) {
  const text = await request.text();
  if (text.length > limit) throw new Error('body too large');
  if (!text) return {};
  return JSON.parse(text);
}

/* ── D1 ───────────────────────────────────────────────────── */

export const NO_DB = 'no database bound';

/* Three tables, created on first use. The settings row is a single JSON document (one operator),
   the log is append-only, and alert_sent is the gap the run reads before it sends again. */
export async function ensureSchema(env) {
  if (!env || !env.DB) return false;
  /* Alerts read their settings and their log on GET; creating their tables there would spend writes
     on a page that only reads. */
  if (await tablesPresent(env.DB, ['alert_settings', 'alert_log', 'alert_sent'])) return true;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS alert_settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated_at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS alert_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, channel TEXT NOT NULL, fp TEXT NOT NULL, label TEXT, site TEXT, kind TEXT, ok INTEGER NOT NULL, status INTEGER, attempts INTEGER, error TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS alert_sent (fp TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (fp, kind))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS alert_log_at ON alert_log (at)'),
  ]);
  return true;
}

export async function loadSettings(env) {
  if (!env?.DB) return null;
  const row = await env.DB.prepare('SELECT json FROM alert_settings WHERE id = 1').first();
  if (!row) return null;
  try { return JSON.parse(row.json); } catch { return null; }
}

export async function saveSettings(env, settings) {
  await env.DB.prepare('INSERT INTO alert_settings (id, json, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at')
    .bind(JSON.stringify(settings), settings.updated_at || Date.now()).run();
  return settings;
}

/* The store the engine asks for: counts for the cap, the last alert per key and kind, and an
   append-only record of every attempt. */
export function storeFor(env) {
  return {
    async sentToday(day) {
      const start = Date.parse(day + 'T00:00:00Z');
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM alert_log WHERE ok = 1 AND at >= ?').bind(start).first();
      return Number(row?.n || 0);
    },
    async lastSent(fp, kind) {
      const row = await env.DB.prepare('SELECT at FROM alert_sent WHERE fp = ? AND kind = ?').bind(fp, kind).first();
      return Number(row?.at || 0);
    },
    async record(e) {
      await env.DB.prepare('INSERT INTO alert_log (at, channel, fp, label, site, kind, ok, status, attempts, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(Number(e.at) || Date.now(), String(e.channel), String(e.fp), String(e.label || ''), String(e.site || ''), String(e.kind || ''), e.ok ? 1 : 0, Number(e.status) || 0, Number(e.attempts) || 0, String(e.error || '')).run();
    },
    async markSent(fp, kind, at) {
      await env.DB.prepare('INSERT INTO alert_sent (fp, kind, at) VALUES (?, ?, ?) ON CONFLICT(fp, kind) DO UPDATE SET at = excluded.at').bind(fp, kind, at).run();
    },
    async recent(limit = 50) {
      const { results } = await env.DB.prepare('SELECT at, channel, fp, label, site, kind, ok, status, attempts, error FROM alert_log ORDER BY at DESC LIMIT ?').bind(Math.min(Math.max(Number(limit) || 50, 1), 200)).all();
      return results || [];
    },
  };
}

/* ── the register ─────────────────────────────────────────── */

/* The register is the source of keys. Same origin by default; REGISTER_URL points somewhere else
   when the register runs as its own deployment. A missing register is not an error here: the
   caller decides what to say about it. */
export async function registerState(request, env) {
  const base = String(env?.REGISTER_URL || new URL(request.url).origin).replace(/\/+$/, '');
  try {
    const r = await fetch(base + '/api/registry/state', { headers: { accept: 'application/json' }, cf: { cacheTtl: 0 } });
    if (!r.ok) return { ok: false, status: r.status, error: `the register answered ${r.status}` };
    const j = await r.json();
    if (!Array.isArray(j.keys)) return { ok: false, error: 'the register has no key list' };
    return { ok: true, state: j, keys: j.keys, policy: j.policy || null };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

/* One key into the register, through the documented contract. The Origin header is required by
   the register, so a server-side call has to set it to the register's own origin. */
export async function registerKey(request, env, payload) {
  const base = String(env?.REGISTER_URL || new URL(request.url).origin).replace(/\/+$/, '');
  const r = await fetch(base + '/api/registry/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch { j = null; }
  if (r.ok && j && j.ok !== false) return { ok: true, key: j.key || null, raw: j };
  return { ok: false, status: r.status, error: (j && j.error) || `the register answered ${r.status}` };
}

/* ── helpers the register route shares with the older studio backend ─────────
   Kept here, not in a second file, so there is one place that answers JSON and one place that
   reads the clock. The route at api/registry/[[path]].js is written against these names. */
export const J = (body, status = 200, extra = {}) => json(body, status, extra);
export function segments(params) {
  const p = params && params.path;
  return (Array.isArray(p) ? p : [p]).filter(x => x != null).join('/');
}
export const nowOf = (env) => (env && typeof env.STUDIO_CLOCK === 'function' ? Number(env.STUDIO_CLOCK()) : (env && env.NOW ? Number(env.NOW) : Date.now()));
/* Reads through the relay: a browser does not send Origin on a same-origin GET, so fall back to
   the referer, and allow a client that sends neither (the gate still stands in front). */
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
