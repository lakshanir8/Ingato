/* Ingato by PageGate core. Registry of key FINGERPRINTS only. No key value is ever accepted, stored, shown or logged. */
export const POLICY = { maxAgeDays: 90, reminderDays: 14, maxOverlapHours: 72, defaultOverlapHours: 24, pingPerMinute: 5 };
const DAY = 864e5, HOUR = 36e5;
/* One schema per SQL dialect. Cloudflare D1 is SQLite. Times are milliseconds, so Postgres and MySQL use BIGINT.
   UNIQUE(prev) lets the database itself refuse a forked log chain when two writers race. UNIQUE(fp) refuses a duplicate fingerprint. */
export const SCHEMAS = {
  sqlite: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, rotate_by INTEGER NOT NULL, revoked_at INTEGER, retire_at INTEGER, replaced_by TEXT, owner TEXT)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, event TEXT NOT NULL, fp TEXT NOT NULL, site TEXT NOT NULL, note TEXT NOT NULL, prev TEXT NOT NULL UNIQUE, hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts INTEGER NOT NULL, fp TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS pgk_pings_fp_ts ON pgk_pings (fp, ts)',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_decoys (fp TEXT PRIMARY KEY, site TEXT NOT NULL, label TEXT NOT NULL, created_at INTEGER NOT NULL, trips INTEGER NOT NULL, tripped_at INTEGER)',
    'CREATE TABLE IF NOT EXISTS pgk_alerts (fp TEXT NOT NULL, kind TEXT NOT NULL, sent_at INTEGER NOT NULL)',
  ],
  postgres: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT, retire_at BIGINT, replaced_by TEXT, owner TEXT)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ts BIGINT NOT NULL, event TEXT NOT NULL, fp TEXT NOT NULL, site TEXT NOT NULL, note TEXT NOT NULL, prev TEXT NOT NULL UNIQUE, hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts BIGINT NOT NULL, fp TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS pgk_pings_fp_ts ON pgk_pings (fp, ts)',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_decoys (fp TEXT PRIMARY KEY, site TEXT NOT NULL, label TEXT NOT NULL, created_at BIGINT NOT NULL, trips BIGINT NOT NULL, tripped_at BIGINT)',
    'CREATE TABLE IF NOT EXISTS pgk_alerts (fp TEXT NOT NULL, kind TEXT NOT NULL, sent_at BIGINT NOT NULL)',
  ],
  mysql: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id VARCHAR(20) PRIMARY KEY, site VARCHAR(63) NOT NULL, fp VARCHAR(8) NOT NULL UNIQUE, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT NULL, retire_at BIGINT NULL, replaced_by VARCHAR(20) NULL, owner VARCHAR(40) NULL)',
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
/* Databases made before owners existed get the column added once per process. A "duplicate column" error is the expected answer when it is already there. */
const migrated = new WeakSet();
export async function init(db) {
  const dia = db.dialect || 'sqlite'; for (const s of SCHEMAS[dia]) await db.prepare(s).run();
  if (migrated.has(db)) return; migrated.add(db);
  try { await db.prepare('SELECT owner FROM pgk_keys LIMIT 1').first(); } catch { await db.prepare('ALTER TABLE pgk_keys ADD COLUMN owner ' + (dia === 'mysql' ? 'VARCHAR(40) NULL' : 'TEXT')).run(); }
}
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
/* Owner: a short label for who is responsible for a key (a name, team or email). Not a secret, not a login. */
const OWNER = /^[A-Za-z0-9 ._@-]{1,40}$/;
function ownerOf(b) { if (b.owner == null || b.owner === '') return null; if (typeof b.owner !== 'string' || !OWNER.test(b.owner.trim())) throw new Err(422, 'owner must be 1 to 40 letters, digits, spaces or . _ @ -'); return b.owner.trim(); }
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
  await db.prepare('INSERT INTO pgk_keys (id,site,fp,created_at,rotate_by,owner) VALUES (?,?,?,?,?,?)').bind(id, b.site, fp, now, rotateBy, ownerOf(b)).run();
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
    db.prepare('INSERT INTO pgk_keys (id,site,fp,created_at,rotate_by,owner) VALUES (?,?,?,?,?,?)').bind('k-' + nf, k.site, nf, now, rotateBy, b.owner === undefined ? (k.owner || null) : ownerOf(b))]);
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
  if (status(k, now) === 'revoked') throw new Err(409, 'Already revoked');
  const at = now + ov * HOUR;
  await db.prepare('UPDATE pgk_keys SET revoked_at=?, retire_at=? WHERE fp=?').bind(at, ov && k.retire_at != null ? Math.min(k.retire_at, at) : at, fp).run(); /* stop time always shows the real stop */
  await append(db, now, 'revoke', fp, k.site, ov ? 'overlap ' + ov + 'h' : 'immediate'); return { fp, stops_at: at };
}
/* Set or clear the owner label of one key. Logged. */
export async function setOwner(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b); const owner = ownerOf(b);
  const site = await siteOfFp(db, fp); if (!site) throw new Err(404, 'Unknown fingerprint');
  return withLock(db, 'site:' + site, async () => {
    await db.prepare('UPDATE pgk_keys SET owner=? WHERE fp=?').bind(owner, fp).run();
    await append(db, now, 'owner-set', fp, site, owner ? 'owner ' + owner : 'owner cleared'); return { fp, owner };
  });
}
/* Ping: fingerprint in, verdict out. Rate limited per fingerprint over a sliding minute. */
export async function ping(db, now, b) {
  b = cleanBody(b); const fp = fpOf(b);
  return withLock(db, 'ping:' + fp, () => pingNow(db, now, fp));
}
/* Noise rows (rate-limited pings, pings for unknown keys) are capped at 30 per minute across the service. Past that, one 'log-throttled' row
   per minute says how many were dropped, so the log cannot be grown without limit by spamming pings. */
const NOISE_PER_MIN = 30;
async function appendNoise(db, now, event, fp, site, note) {
  const n = Number((await db.prepare("SELECT COUNT(*) c FROM pgk_log WHERE ts>? AND event IN ('ping-limited','ping-denied-unknown')").bind(now - 60000).first()).c);
  if (n < NOISE_PER_MIN) return append(db, now, event, fp, site, note);
  if (!(await db.prepare("SELECT 1 x FROM pgk_log WHERE ts>? AND event='log-throttled'").bind(now - 60000).first())) await append(db, now, 'log-throttled', '-', '-', 'more than ' + NOISE_PER_MIN + ' noise rows a minute; extra ones are not logged');
}
async function pingNow(db, now, fp) {
  const n = (await db.prepare('SELECT COUNT(*) c FROM pgk_pings WHERE fp=? AND ts>?').bind(fp, now - 60000).first()).c;
  if (n >= POLICY.pingPerMinute) { await appendNoise(db, now, 'ping-limited', fp, '-', 'over ' + POLICY.pingPerMinute + ' per minute'); throw new Err(429, 'Rate limited: ' + POLICY.pingPerMinute + ' pings per minute per key'); }
  await db.prepare('INSERT INTO pgk_pings (ts,fp) VALUES (?,?)').bind(now, fp).run();
  await db.prepare('DELETE FROM pgk_pings WHERE ts<?').bind(now - 3600000).run();
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(fp).first();
  const st = k ? status(k, now) : 'unknown', ok = st === 'active' || st === 'retiring';
  await (k ? append : appendNoise.bind(null))(db, now, k ? (ok ? 'ping-ok' : 'ping-denied') : 'ping-denied-unknown', fp, k ? k.site : '-', st);
  return { ok, status: st, site: k ? k.site : null, warning: st === 'retiring' ? 'Rotate to the new key before ' + new Date(k.retire_at).toISOString() : undefined };
}
export async function state(db, now) {
  const ks = (await db.prepare('SELECT * FROM pgk_keys ORDER BY site, created_at DESC').all()).results;
  const keys = ks.map(k => { const s = status(k, now); return { id: k.id, site: k.site, fp: k.fp, owner: k.owner || null, status: s, created_at: k.created_at, rotate_by: k.rotate_by, stops_at: k.retire_at || null, days_left: Math.ceil((k.rotate_by - now) / DAY) }; });
  const reminders = keys.filter(k => k.status === 'overdue' || (k.status === 'active' && k.rotate_by - now <= POLICY.reminderDays * DAY)).map(k => ({ fp: k.fp, site: k.site, kind: k.status === 'overdue' ? 'overdue' : 'due-soon', days_left: k.days_left }));
  const log = (await db.prepare('SELECT seq,ts,event,fp,site,note,hash FROM pgk_log ORDER BY seq DESC LIMIT 50').all()).results;
  return { now, policy: POLICY, keys, reminders, log, chain: await verifyChainFast(db, now) };
}
export async function exportLog(db, fmt) {
  const rows = (await db.prepare('SELECT seq,ts,event,fp,site,note,prev,hash FROM pgk_log ORDER BY seq').all()).results, chain = await verifyChain(db);
  if (fmt === 'csv') return { type: 'text/csv', body: 'seq,ts,event,fp,site,note,prev,hash\n' + rows.map(r => [r.seq, new Date(r.ts).toISOString(), r.event, r.fp, r.site, '"' + r.note.replace(/"/g, '""') + '"', r.prev, r.hash].join(',')).join('\n') + '\n' };
  return { type: 'application/json', body: JSON.stringify({ chain, rows }, null, 1) };
}
/* Demo data only. Fake fingerprints, fake sites. Replaces everything. */
export async function seed(db, now) {
  for (const t of ['pgk_keys', 'pgk_log', 'pgk_pings', 'pgk_locks']) await db.prepare('DELETE FROM ' + t).run();
  const ins = (id, site, fp, c, r, retire, rep) => db.prepare('INSERT INTO pgk_keys (id,site,fp,created_at,rotate_by,retire_at,replaced_by) VALUES (?,?,?,?,?,?,?)').bind(id, site, fp, c, r, retire || null, rep || null).run();
  await ins('k-a1b2c3d4', 'demo-store.example', 'a1b2c3d4', now - 80 * DAY, now + 10 * DAY); await append(db, now - 80 * DAY, 'register', 'a1b2c3d4', 'demo-store.example', 'demo');
  await ins('k-0f9e8d7c', 'demo-blog.example', '0f9e8d7c', now - 100 * DAY, now - 10 * DAY); await append(db, now - 100 * DAY, 'register', '0f9e8d7c', 'demo-blog.example', 'demo');
  await ins('k-11223344', 'demo-docs.example', '11223344', now - 30 * DAY, now + 60 * DAY); await append(db, now - 30 * DAY, 'register', '11223344', 'demo-docs.example', 'demo');
  await ins('k-55667788', 'demo-app.example', '55667788', now - 40 * DAY, now + 50 * DAY, now + 6 * HOUR, 'aabbccdd'); await append(db, now - 40 * DAY, 'register', '55667788', 'demo-app.example', 'demo');
  await ins('k-aabbccdd', 'demo-app.example', 'aabbccdd', now - 2 * HOUR, now + 88 * DAY); await append(db, now - 2 * HOUR, 'rotate', 'aabbccdd', 'demo-app.example', 'replaces 55667788; old key works for 8h');
  for (const [fp, o] of [['a1b2c3d4', 'Priya'], ['0f9e8d7c', 'Ops team'], ['11223344', 'Priya'], ['aabbccdd', 'Dev team']]) await db.prepare('UPDATE pgk_keys SET owner=? WHERE fp=?').bind(o, fp).run();
  await append(db, now, 'seed', '-', '-', 'fake demo data loaded');
}
