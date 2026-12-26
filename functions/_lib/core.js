/* Ingato by PageGate core. Registry of key FINGERPRINTS only. No key value is ever accepted, stored, shown or logged. */
export const POLICY = { maxAgeDays: 90, reminderDays: 14, maxOverlapHours: 72, defaultOverlapHours: 24, pingPerMinute: 5 };
const DAY = 864e5, HOUR = 36e5;
/* One schema per SQL dialect. Cloudflare D1 is SQLite. Times are milliseconds, so Postgres and MySQL use BIGINT.
   UNIQUE(prev) lets the database itself refuse a forked log chain when two writers race. UNIQUE(fp) refuses a duplicate fingerprint. */
export const SCHEMAS = {
  sqlite: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, rotate_by INTEGER NOT NULL, revoked_at INTEGER, retire_at INTEGER, replaced_by TEXT)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, event TEXT NOT NULL, fp TEXT NOT NULL, site TEXT NOT NULL, note TEXT NOT NULL, prev TEXT NOT NULL UNIQUE, hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts INTEGER NOT NULL, fp TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS pgk_pings_fp_ts ON pgk_pings (fp, ts)',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_decoys (fp TEXT PRIMARY KEY, site TEXT NOT NULL, label TEXT NOT NULL, created_at INTEGER NOT NULL, trips INTEGER NOT NULL, tripped_at INTEGER)',
    'CREATE TABLE IF NOT EXISTS pgk_alerts (fp TEXT NOT NULL, kind TEXT NOT NULL, sent_at INTEGER NOT NULL)',
  ],
  postgres: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT, retire_at BIGINT, replaced_by TEXT)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ts BIGINT NOT NULL, event TEXT NOT NULL, fp TEXT NOT NULL, site TEXT NOT NULL, note TEXT NOT NULL, prev TEXT NOT NULL UNIQUE, hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts BIGINT NOT NULL, fp TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS pgk_pings_fp_ts ON pgk_pings (fp, ts)',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_decoys (fp TEXT PRIMARY KEY, site TEXT NOT NULL, label TEXT NOT NULL, created_at BIGINT NOT NULL, trips BIGINT NOT NULL, tripped_at BIGINT)',
    'CREATE TABLE IF NOT EXISTS pgk_alerts (fp TEXT NOT NULL, kind TEXT NOT NULL, sent_at BIGINT NOT NULL)',
  ],
  mysql: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id VARCHAR(20) PRIMARY KEY, site VARCHAR(63) NOT NULL, fp VARCHAR(8) NOT NULL UNIQUE, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT NULL, retire_at BIGINT NULL, replaced_by VARCHAR(20) NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq BIGINT AUTO_INCREMENT PRIMARY KEY, ts BIGINT NOT NULL, event VARCHAR(24) NOT NULL, fp VARCHAR(8) NOT NULL, site VARCHAR(63) NOT NULL, note VARCHAR(255) NOT NULL, prev CHAR(64) NOT NULL UNIQUE, hash CHAR(64) NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts BIGINT NOT NULL, fp VARCHAR(8) NOT NULL, INDEX pgk_pings_fp_ts (fp, ts))',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name VARCHAR(100) PRIMARY KEY, holder CHAR(32) NOT NULL, expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_decoys (fp VARCHAR(8) PRIMARY KEY, site VARCHAR(63) NOT NULL, label VARCHAR(40) NOT NULL, created_at BIGINT NOT NULL, trips BIGINT NOT NULL, tripped_at BIGINT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_alerts (fp VARCHAR(8) NOT NULL, kind VARCHAR(24) NOT NULL, sent_at BIGINT NOT NULL)',
  ],
};
const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const rowHash = (prev, r) => hex([prev, r.ts, r.event, r.fp, r.site, r.note].join('|'));
export class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const GENESIS = '0'.repeat(64);
/* Status is computed from the clock on every read, so an overdue key cannot be shown as active. */
export function status(k, now) {
  if (k.revoked_at != null && k.revoked_at <= now) return 'revoked';
  if (k.retire_at != null) return k.retire_at <= now ? 'revoked' : 'retiring';
  if (k.rotate_by <= now) return 'overdue';
  return 'active';
}
export async function init(db) { for (const s of SCHEMAS[db.dialect || 'sqlite']) await db.prepare(s).run(); }
const queues = new WeakMap(); /* one writer at a time inside this process */
export function append(db, now, event, fp, site, note) {
  const run = () => appendNow(db, now, event, fp, site, note), q = (queues.get(db) || Promise.resolve()).then(run, run);
  queues.set(db, q.catch(() => {})); return q;
}
async function appendNow(db, now, event, fp, site, note) {
  const r = { ts: now, event, fp, site, note: note || '' };
  for (let i = 0; ; i++) { /* across processes: if another writer took the same "previous" hash first, UNIQUE(prev) refuses ours. Read the new head and retry. */
    const last = await db.prepare('SELECT hash FROM pgk_log ORDER BY seq DESC LIMIT 1').first();
    const prev = last ? last.hash : GENESIS;
    try { await db.prepare('INSERT INTO pgk_log (ts,event,fp,site,note,prev,hash) VALUES (?,?,?,?,?,?,?)').bind(r.ts, r.event, r.fp, r.site, r.note, prev, await rowHash(prev, r)).run(); return; }
    catch (e) { if (i >= 60) throw e; await new Promise(res => setTimeout(res, Math.random() * 10 * (i + 1))); }
  }
}
export async function verifyChain(db) {
  const rows = (await db.prepare('SELECT * FROM pgk_log ORDER BY seq').all()).results; let prev = GENESIS;
  for (const r of rows) { if (r.prev !== prev || r.hash !== await rowHash(prev, r)) return { ok: false, count: rows.length, brokenAt: r.seq }; prev = r.hash; }
  return { ok: true, count: rows.length, head: prev.slice(0, 12) };
}
/* Cross-connection lock. The PRIMARY KEY on pgk_locks.name lets exactly one INSERT win, on every database (D1 included, which has no
   multi-statement transactions). A lease of 15 s means a crashed holder cannot block forever. Used around every check-then-write rule. */
export async function withLock(db, name, fn) {
  const holder = crypto.randomUUID().replaceAll('-', ''); let i = 0;
  for (;;) {
    try { await db.prepare('INSERT INTO pgk_locks (name,holder,expires) VALUES (?,?,?)').bind(name, holder, Date.now() + 15000).run(); break; }
    catch (e) {
      await db.prepare('DELETE FROM pgk_locks WHERE name=? AND expires<?').bind(name, Date.now()).run();
      if (++i > 600) throw new Err(503, 'Busy, try again');
      await new Promise(r => setTimeout(r, 2 + Math.random() * 12));
    }
  }
  try { return await fn(); } finally { await db.prepare('DELETE FROM pgk_locks WHERE name=? AND holder=?').bind(name, holder).run(); }
}
const siteOfFp = async (db, fp) => { const k = await db.prepare('SELECT site FROM pgk_keys WHERE fp=?').bind(fp).first(); return k ? k.site : null; };
/* Anchors: the newest log row's seq and hash. Kept OUTSIDE the database (a file on another disk, a webhook, a note), so rewriting the
   whole chain in the database is caught: the rewritten row at that seq no longer has the anchored hash. */
export async function head(db) { const r = await db.prepare('SELECT seq,hash FROM pgk_log ORDER BY seq DESC LIMIT 1').first(); const c = await db.prepare('SELECT COUNT(*) c FROM pgk_log').first(); return r ? { seq: Number(r.seq), hash: r.hash, count: Number(c.c) } : { seq: 0, hash: GENESIS, count: 0 }; }
export async function checkAnchors(db, anchors) {
  const chain = await verifyChain(db), problems = [];
  for (const a of anchors || []) {
    if (!a || !Number.isInteger(a.seq) || typeof a.hash !== 'string') { problems.push({ seq: a && a.seq, problem: 'malformed anchor' }); continue; }
    const r = await db.prepare('SELECT hash FROM pgk_log WHERE seq=?').bind(a.seq).first();
    if (!r) problems.push({ seq: a.seq, problem: 'missing: rows were removed from the end' }); else if (r.hash !== a.hash) problems.push({ seq: a.seq, problem: 'mismatch: this row was rewritten after it was anchored' });
  }
  return { ok: chain.ok && !problems.length, chain, checked: (anchors || []).length, problems };
}
/* The dashboard uses a fast check: rows already verified are not re-hashed, only new rows are, and the whole chain is re-hashed at least every 60 s.
   /api/log/verify, the export and anchor checks always re-hash everything. A forged edit to an old row therefore shows on the dashboard within 60 s. */
const vcache = new WeakMap();
export async function verifyChainFast(db, now = Date.now()) {
  const c = vcache.get(db);
  if (!c || now - c.at > 60000 || now < c.at) { const r = await verifyChain(db); if (r.ok) { const h = await head(db); vcache.set(db, { at: now, seq: h.seq, hash: h.hash, count: r.count }); } else vcache.delete(db); return r; }
  const rows = (await db.prepare('SELECT * FROM pgk_log WHERE seq>? ORDER BY seq').bind(c.seq).all()).results; let prev = c.hash;
  for (const r of rows) { if (r.prev !== prev || r.hash !== await rowHash(prev, r)) { vcache.delete(db); return verifyChain(db); } prev = r.hash; }
  if (rows.length) vcache.set(db, { ...c, seq: Number(rows[rows.length - 1].seq), hash: prev, count: c.count + rows.length });
  return { ok: true, count: c.count + rows.length, head: prev.slice(0, 12) };
}
const FP = /^[0-9a-f]{8}$/, SITE = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const FORBIDDEN = /^(key|value|secret|token|password|apikey|api_key)$/i;
function cleanBody(b) {
  if (!b || typeof b !== 'object') throw new Err(400, 'JSON body required');
  for (const k of Object.keys(b)) if (FORBIDDEN.test(k)) throw new Err(422, 'Key values are never accepted. Send the 8-hex fingerprint only.');
  return b;
}
function fpOf(b) { if (typeof b.fp !== 'string' || !FP.test(b.fp)) throw new Err(422, 'fp must be exactly 8 lowercase hex characters (fingerprint, not the key)'); return b.fp; }
const note = n => String(n || '').slice(0, 120).replace(/[^\w .,:;()@#/-]/g, '');
export async function register(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b);
  if (typeof b.site !== 'string' || !SITE.test(b.site)) throw new Err(422, 'site must be a lowercase hostname-like name');
  return withLock(db, 'site:' + b.site, () => registerNow(db, now, b, fp));
}
export async function registerNow(db, now, b, fp) {
  if (typeof b.site !== 'string' || !SITE.test(b.site)) throw new Err(422, 'site must be a lowercase hostname-like name');
  const rotateBy = b.rotate_by == null ? now + POLICY.maxAgeDays * DAY : Date.parse(b.rotate_by);
  if (!Number.isFinite(rotateBy)) throw new Err(422, 'rotate_by must be a date');
  if (rotateBy <= now) throw new Err(422, 'rotate_by must be in the future');
  if (rotateBy > now + POLICY.maxAgeDays * DAY) throw new Err(422, 'Max key age policy: rotate_by is more than ' + POLICY.maxAgeDays + ' days away');
  const all = (await db.prepare('SELECT * FROM pgk_keys WHERE site=?').bind(b.site).all()).results;
  if (all.some(k => status(k, now) !== 'revoked')) throw new Err(409, 'One key per site: ' + b.site + ' already has a live key. Rotate it instead.');
  if ((await db.prepare('SELECT 1 x FROM pgk_keys WHERE fp=?').bind(fp).first())) throw new Err(409, 'Fingerprint already registered');
  const id = 'k-' + fp;
  await db.prepare('INSERT INTO pgk_keys (id,site,fp,created_at,rotate_by) VALUES (?,?,?,?,?)').bind(id, b.site, fp, now, rotateBy).run();
  /* Second check after the write, so the rule still holds if the lock lease ran out mid-request: if another live key appeared, remove ours and refuse. */
  if ((await db.prepare('SELECT * FROM pgk_keys WHERE site=?').bind(b.site).all()).results.filter(k => status(k, now) !== 'revoked').length > 1) { await db.prepare('DELETE FROM pgk_keys WHERE id=?').bind(id).run(); throw new Err(409, 'One key per site: ' + b.site + ' already has a live key. Rotate it instead.'); }
  await append(db, now, 'register', fp, b.site, note(b.note) || 'rotate-by ' + new Date(rotateBy).toISOString().slice(0, 10)); return { id, fp, rotate_by: rotateBy };
}
/* Rotate: new key registered, old key keeps working for the overlap, then stops. */
export async function rotate(db, now, b) {
  b = cleanBody(b); const old = fpOf(b); overlap(b.overlap_hours);
  const site = await siteOfFp(db, old); if (!site) throw new Err(404, 'Unknown fingerprint');
  return withLock(db, 'site:' + site, () => rotateNow(db, now, b, old));
}
async function rotateNow(db, now, b, old) {
  const nf = b.new_fp, ov = overlap(b.overlap_hours);
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(old).first();
  if (!k) throw new Err(404, 'Unknown fingerprint'); if (['revoked', 'retiring'].includes(status(k, now))) throw new Err(409, 'Key is already ' + status(k, now));
  if (typeof nf !== 'string' || !FP.test(nf)) throw new Err(422, 'new_fp must be 8 lowercase hex characters');
  const rotateBy = b.rotate_by == null ? now + POLICY.maxAgeDays * DAY : Date.parse(b.rotate_by);
  if (!Number.isFinite(rotateBy) || rotateBy <= now || rotateBy > now + POLICY.maxAgeDays * DAY) throw new Err(422, 'rotate_by outside max key age policy');
  if ((await db.prepare('SELECT 1 x FROM pgk_keys WHERE fp=?').bind(nf).first())) throw new Err(409, 'Fingerprint already registered');
  const retire = now + ov * HOUR;
  await db.batch([
    db.prepare('UPDATE pgk_keys SET retire_at=?, replaced_by=? WHERE fp=?').bind(retire, nf, old),
    db.prepare('INSERT INTO pgk_keys (id,site,fp,created_at,rotate_by) VALUES (?,?,?,?,?)').bind('k-' + nf, k.site, nf, now, rotateBy)]);
  await append(db, now, 'rotate', nf, k.site, 'replaces ' + old + '; old key works for ' + ov + 'h'); return { old, new: nf, old_stops_at: retire };
}
const overlap = h => { h = h == null ? POLICY.defaultOverlapHours : Number(h); if (!Number.isFinite(h) || h < 0 || h > POLICY.maxOverlapHours) throw new Err(422, 'overlap_hours must be 0 to ' + POLICY.maxOverlapHours); return h; };
export async function revoke(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b); overlap(b.overlap_hours ?? 0);
  const site = await siteOfFp(db, fp); if (!site) throw new Err(404, 'Unknown fingerprint');
  return withLock(db, 'site:' + site, () => revokeNow(db, now, b, fp));
}
async function revokeNow(db, now, b, fp) {
  const ov = overlap(b.overlap_hours ?? 0);
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(fp).first(); if (!k) throw new Err(404, 'Unknown fingerprint');
  /* A key the clock has already stopped can still be marked as stopped: the rotation runner records that the provider
     object is gone once the overlap has run out. A key that was explicitly revoked before is refused. */
  if (k.revoked_at != null && k.revoked_at <= now) throw new Err(409, 'Already revoked');
  const at = now + ov * HOUR;
  await db.prepare('UPDATE pgk_keys SET revoked_at=?, retire_at=? WHERE fp=?').bind(at, ov && k.retire_at != null ? Math.min(k.retire_at, at) : at, fp).run(); /* stop time always shows the real stop */
  await append(db, now, 'revoke', fp, k.site, ov ? 'overlap ' + ov + 'h' : 'immediate'); return { fp, stops_at: at };
}
/* Ping: fingerprint in, verdict out. Rate limited per fingerprint over a sliding minute. */
export async function ping(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b);
  return withLock(db, 'ping:' + fp, () => pingNow(db, now, fp));
}
/* Noise rows (rate-limited pings, pings for unknown keys) are capped at 30 per minute across the service. Past that, one 'log-throttled' row
   per minute says how many were dropped, so the log cannot be grown without limit by spamming pings. */
const NOISE_PER_MIN = 30;
/* A decoy trip is a noise event too: a thief with a script could ping a decoy in a loop, and the log must not grow without limit. */
const NOISE_EVENTS = "'ping-limited','ping-denied-unknown','decoy-tripped'";
async function appendNoise(db, now, event, fp, site, note) {
  const n = Number((await db.prepare("SELECT COUNT(*) c FROM pgk_log WHERE ts>? AND event IN (" + NOISE_EVENTS + ")").bind(now - 60000).first()).c);
  if (n < NOISE_PER_MIN) return append(db, now, event, fp, site, note);
  if (!(await db.prepare("SELECT 1 x FROM pgk_log WHERE ts>? AND event='log-throttled'").bind(now - 60000).first())) await append(db, now, 'log-throttled', '-', '-', 'more than ' + NOISE_PER_MIN + ' noise rows a minute; extra ones are not logged');
}
async function pingNow(db, now, fp) {
  const n = (await db.prepare('SELECT COUNT(*) c FROM pgk_pings WHERE fp=? AND ts>?').bind(fp, now - 60000).first()).c;
  if (n >= POLICY.pingPerMinute) { await appendNoise(db, now, 'ping-limited', fp, '-', 'over ' + POLICY.pingPerMinute + ' per minute'); throw new Err(429, 'Rate limited: ' + POLICY.pingPerMinute + ' pings per minute per key'); }
  await db.prepare('INSERT INTO pgk_pings (ts,fp) VALUES (?,?)').bind(now, fp).run();
  await db.prepare('DELETE FROM pgk_pings WHERE ts<?').bind(now - 3600000).run();
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(fp).first();
  if (!k) { /* A decoy answers exactly like an unknown key, so a thief learns nothing, while the owner is told. */
    const d = await db.prepare('SELECT * FROM pgk_decoys WHERE fp=?').bind(fp).first();
    if (d) { await db.prepare('UPDATE pgk_decoys SET trips=trips+1, tripped_at=? WHERE fp=?').bind(now, fp).run(); await appendNoise(db, now, 'decoy-tripped', fp, d.site, 'decoy used'); return { ok: false, status: 'unknown', site: null, warning: undefined }; }
  }
  const st = k ? status(k, now) : 'unknown', ok = st === 'active' || st === 'retiring';
  await (k ? append : appendNoise.bind(null))(db, now, k ? (ok ? 'ping-ok' : 'ping-denied') : 'ping-denied-unknown', fp, k ? k.site : '-', st);
  return { ok, status: st, site: k ? k.site : null, warning: st === 'retiring' ? 'Rotate to the new key before ' + new Date(k.retire_at).toISOString() : undefined };
}
export async function state(db, now) {
  const ks = (await db.prepare('SELECT * FROM pgk_keys ORDER BY site, created_at DESC').all()).results;
  const keys = ks.map(k => { const s = status(k, now); return { id: k.id, site: k.site, fp: k.fp, status: s, created_at: k.created_at, rotate_by: k.rotate_by, stops_at: k.retire_at || null, days_left: Math.ceil((k.rotate_by - now) / DAY) }; });
  const reminders = keys.filter(k => k.status === 'overdue' || (k.status === 'active' && k.rotate_by - now <= POLICY.reminderDays * DAY)).map(k => ({ fp: k.fp, site: k.site, kind: k.status === 'overdue' ? 'overdue' : 'due-soon', days_left: k.days_left }));
  const log = (await db.prepare('SELECT seq,ts,event,fp,site,note,hash FROM pgk_log ORDER BY seq DESC LIMIT 50').all()).results;
  return { now, policy: POLICY, keys, reminders, log, chain: await verifyChainFast(db, now) };
}
export async function exportLog(db, fmt) {
  const rows = (await db.prepare('SELECT seq,ts,event,fp,site,note,prev,hash FROM pgk_log ORDER BY seq').all()).results, chain = await verifyChain(db);
  if (fmt === 'csv') return { type: 'text/csv', body: 'seq,ts,event,fp,site,note,prev,hash\n' + rows.map(r => [r.seq, new Date(r.ts).toISOString(), r.event, r.fp, r.site, '"' + r.note.replace(/"/g, '""') + '"', r.prev, r.hash].join(',')).join('\n') + '\n' };
  return { type: 'application/json', body: JSON.stringify({ chain, rows }, null, 1) };
}
/* ---- The rotation runner's surface (see rotation-runner/).
   The runner holds the provider credential and the key values; Ingato only ever receives an 8-hex fingerprint.
   The runner authenticates with one bearer token whose SHA-256 is the only form stored here, and that token opens
   four paths and nothing else: schedule, rotate, ping, revoke. It cannot register a new site, read the log, export
   it, seed or anchor. Everything else in this API keeps its own rules. */
export const RUNNER_PATHS = ['schedule', 'rotate', 'ping', 'revoke'];
/* Constant time: every byte is compared, whatever the input, so a wrong token cannot be found by timing. */
export async function runnerTokenOk(env, header) {
  const stored = String((env && env.PGK_ROTATION_TOKEN_SHA256) || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(stored)) return false; /* not configured: nobody gets in */
  const m = /^Bearer\s+(\S{20,})$/.exec(String(header || ''));
  if (!m) return false;
  const got = await hex(m[1]);
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= stored.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}
/* What a runner needs to plan: every key that is not finished, its status from the clock, and the stop time of a
   retiring one. Fingerprints, sites and dates only, the same three things the page shows. */
export async function runnerSchedule(db, now) {
  const rows = (await db.prepare('SELECT * FROM pgk_keys ORDER BY site, created_at DESC').all()).results;
  const keys = rows.map(k => ({ site: k.site, fp: k.fp, status: status(k, now), rotate_by: k.rotate_by, stops_at: k.retire_at == null ? null : k.retire_at, revoked_at: k.revoked_at == null ? null : k.revoked_at, replaced_by: k.replaced_by || null }))
    .filter(k => k.revoked_at == null); /* a key the runner has already finished with leaves the schedule */
  return { ok: true, now, policy: POLICY, keys };
}
/* Demo data only. Fake fingerprints, fake sites. Replaces everything. */
export async function seed(db, now) {
  for (const t of ['pgk_keys', 'pgk_log', 'pgk_pings', 'pgk_locks', 'pgk_decoys', 'pgk_alerts']) await db.prepare('DELETE FROM ' + t).run();
  const ins = (id, site, fp, c, r, retire, rep) => db.prepare('INSERT INTO pgk_keys (id,site,fp,created_at,rotate_by,retire_at,replaced_by) VALUES (?,?,?,?,?,?,?)').bind(id, site, fp, c, r, retire || null, rep || null).run();
  await ins('k-a1b2c3d4', 'demo-store.example', 'a1b2c3d4', now - 80 * DAY, now + 10 * DAY); await append(db, now - 80 * DAY, 'register', 'a1b2c3d4', 'demo-store.example', 'demo');
  await ins('k-0f9e8d7c', 'demo-blog.example', '0f9e8d7c', now - 100 * DAY, now - 10 * DAY); await append(db, now - 100 * DAY, 'register', '0f9e8d7c', 'demo-blog.example', 'demo');
  await ins('k-11223344', 'demo-docs.example', '11223344', now - 30 * DAY, now + 60 * DAY); await append(db, now - 30 * DAY, 'register', '11223344', 'demo-docs.example', 'demo');
  await ins('k-55667788', 'demo-app.example', '55667788', now - 40 * DAY, now + 50 * DAY, now + 6 * HOUR, 'aabbccdd'); await append(db, now - 40 * DAY, 'register', '55667788', 'demo-app.example', 'demo');
  await ins('k-aabbccdd', 'demo-app.example', 'aabbccdd', now - 2 * HOUR, now + 88 * DAY); await append(db, now - 2 * HOUR, 'rotate', 'aabbccdd', 'demo-app.example', 'replaces 55667788; old key works for 8h');
  await append(db, now, 'seed', '-', '-', 'fake demo data loaded');
}

/* ---- Decoy keys (honey tokens). A decoy is a fingerprint planted where a thief would look (an old .env, a wiki page).
   Nobody legitimate uses it, so any ping of it means someone found the file. It is not a key and unlocks nothing.
   The value a decoy was made from is never sent here: the studio generates it, keeps it out of storage, and registers
   the same 8-character fingerprint this table holds. ---- */
const LABEL = /^[A-Za-z0-9 ._@:-]{1,40}$/;
export async function addDecoy(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b);
  if (typeof b.site !== 'string' || !SITE.test(b.site)) throw new Err(422, 'site must be a lowercase hostname-like name');
  const label = b.label == null || b.label === '' ? 'decoy' : b.label; if (typeof label !== 'string' || !LABEL.test(label)) throw new Err(422, 'label must be 1 to 40 letters, digits, spaces or . _ @ : -');
  return withLock(db, 'site:' + b.site, async () => {
    if (await db.prepare('SELECT 1 x FROM pgk_keys WHERE fp=?').bind(fp).first()) throw new Err(409, 'That fingerprint belongs to a real key');
    if (await db.prepare('SELECT 1 x FROM pgk_decoys WHERE fp=?').bind(fp).first()) throw new Err(409, 'Decoy already planted');
    if (Number((await db.prepare('SELECT COUNT(*) c FROM pgk_decoys').first()).c) >= 200) throw new Err(409, 'At most 200 decoys');
    await db.prepare('INSERT INTO pgk_decoys (fp,site,label,created_at,trips) VALUES (?,?,?,?,0)').bind(fp, b.site, label, now).run();
    await append(db, now, 'decoy-planted', fp, b.site, label); return { fp, site: b.site, label };
  });
}
export async function listDecoys(db) { return { decoys: (await db.prepare('SELECT fp,site,label,created_at,trips,tripped_at FROM pgk_decoys ORDER BY created_at DESC').all()).results }; }
export async function removeDecoy(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b); const d = await db.prepare('SELECT * FROM pgk_decoys WHERE fp=?').bind(fp).first(); if (!d) throw new Err(404, 'Unknown decoy');
  await db.prepare('DELETE FROM pgk_decoys WHERE fp=?').bind(fp).run(); await append(db, now, 'decoy-removed', fp, d.site, 'removed'); return { fp };
}
/* ---- Leak report. The scanner (the studio page or scripts/scan.mjs) runs on the owner's machine and sends only the rule
   name and the fingerprint, so a report can never carry a key. ---- */
const RULE = /^[a-z0-9-]{1,40}$/;
export async function leakReport(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b); if (typeof b.rule !== 'string' || !RULE.test(b.rule)) throw new Err(422, 'rule must be a short lowercase name');
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(fp).first();
  if (!k) return { matched: false };
  /* One leak-found row per key per 10 minutes, so a loop of reports cannot flood the log. */
  if (!(await db.prepare("SELECT 1 x FROM pgk_log WHERE event='leak-found' AND fp=? AND ts>?").bind(fp, now - 600000).first())) await append(db, now, 'leak-found', fp, k.site, 'rule ' + b.rule);
  return { matched: true, site: k.site };
}
/* ---- Alerts. Everything that should reach the owner: due-soon, overdue, a key found in a scan, a decoy used. ---- */
const COOLDOWN = DAY;
export async function computeAlerts(db, now) {
  const st = await state(db, now), out = [];
  for (const r of st.reminders) out.push({ kind: r.kind, fp: r.fp, site: r.site, days_left: r.days_left, at: 0 });
  const ev = (await db.prepare("SELECT ts,event,fp,site FROM pgk_log WHERE event IN ('leak-found','decoy-tripped') AND ts>? ORDER BY seq DESC LIMIT 50").bind(now - 7 * DAY).all()).results;
  for (const e of ev) if (!out.some(o => o.kind === e.event && o.fp === e.fp)) out.push({ kind: e.event, fp: e.fp, site: e.site, days_left: null, at: e.ts });
  const dtrip = (await db.prepare('SELECT fp,site,tripped_at FROM pgk_decoys WHERE tripped_at>?').bind(now - 7 * DAY).all()).results;
  for (const d of dtrip) { const o = out.find(x => x.kind === 'decoy-tripped' && x.fp === d.fp); if (o) o.at = Math.max(o.at, d.tripped_at); else out.push({ kind: 'decoy-tripped', fp: d.fp, site: d.site, days_left: null, at: d.tripped_at }); }
  return out;
}
export async function pendingAlerts(db, now) {
  const res = [];
  for (const a of await computeAlerts(db, now)) {
    const last = await db.prepare('SELECT MAX(sent_at) m FROM pgk_alerts WHERE fp=? AND kind=?').bind(a.fp, a.kind).first(), m = last && last.m != null ? Number(last.m) : 0;
    const quiet = a.at ? m >= a.at : m > now - COOLDOWN; if (!quiet) res.push(a);
  }
  return res;
}
/* send is async (alert) => void and throws on failure; an alert is marked sent only after it went out, so a failure is retried next run. */
export async function runAlerts(db, now, send, dry = false) {
  const p = await pendingAlerts(db, now); if (dry || !send) return { pending: p.length, sent: 0, failed: 0, dry: true, alerts: p.map(({ at, ...a }) => a) };
  let sent = 0, failed = 0;
  for (const a of p) { try { await send(a); await db.prepare('INSERT INTO pgk_alerts (fp,kind,sent_at) VALUES (?,?,?)').bind(a.fp, a.kind, now).run(); sent++; } catch { failed++; } }
  await db.prepare('DELETE FROM pgk_alerts WHERE sent_at<?').bind(now - 30 * DAY).run();
  if (sent || failed) await append(db, now, 'alerts-run', '-', '-', sent + ' sent, ' + failed + ' failed');
  return { pending: p.length, sent, failed };
}
