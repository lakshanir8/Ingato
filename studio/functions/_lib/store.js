/* The register store. Fingerprints, dates and labels only: a key value is refused on the way in, so
   there is nothing to leak on the way out. Same tables as Ingato (pgk_*), so when the two products
   become one app this is already one register and one chain.

   Fail-closed on writes, as Vault refuses a request it cannot audit: a key change whose log row
   cannot be written is undone and the request fails. The register never reports a change the log
   does not carry. */
import { POLICY, DAY, HOUR, describe, counts, reminders, lifecycle } from './policy.js';
import { GENESIS, rowHash, verifyRows, verifyParts, envelope } from './chain.js';

export class Err extends Error {
  constructor(status, msg, code) { super(msg); this.status = status; this.code = code || null; }
}

/* One schema per dialect. Cloudflare D1 is SQLite. Times are milliseconds, so Postgres and MySQL use BIGINT.
   UNIQUE(prev) lets the database itself refuse a forked chain when two writers race; UNIQUE(fp) refuses a
   duplicate fingerprint. fp_full carries the whole 256-bit digest and is the identity used for matching,
   the way OpenSSH stores a full digest and prints a short form of it. */
export const SCHEMAS = {
  sqlite: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, fp_full TEXT UNIQUE, label TEXT, account_id TEXT, token_id TEXT, scope TEXT, source TEXT, created_at INTEGER NOT NULL, rotate_by INTEGER NOT NULL, revoked_at INTEGER, retire_at INTEGER, replaced_by TEXT)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, event TEXT NOT NULL, fp TEXT NOT NULL, site TEXT NOT NULL, note TEXT NOT NULL, prev TEXT NOT NULL UNIQUE, hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts INTEGER NOT NULL, fp TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS pgk_pings_fp_ts ON pgk_pings (fp, ts)',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  ],
  postgres: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id TEXT PRIMARY KEY, site TEXT NOT NULL, fp TEXT NOT NULL UNIQUE, fp_full TEXT UNIQUE, label TEXT, account_id TEXT, token_id TEXT, scope TEXT, source TEXT, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT, retire_at BIGINT, replaced_by TEXT)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ts BIGINT NOT NULL, event TEXT NOT NULL, fp TEXT NOT NULL, site TEXT NOT NULL, note TEXT NOT NULL, prev TEXT NOT NULL UNIQUE, hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts BIGINT NOT NULL, fp TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS pgk_pings_fp_ts ON pgk_pings (fp, ts)',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_meta (k VARCHAR(32) PRIMARY KEY, v VARCHAR(32) NOT NULL)',
  ],
  mysql: [
    'CREATE TABLE IF NOT EXISTS pgk_keys (id VARCHAR(20) PRIMARY KEY, site VARCHAR(63) NOT NULL, fp VARCHAR(8) NOT NULL UNIQUE, fp_full CHAR(64) NULL UNIQUE, label VARCHAR(120) NULL, account_id VARCHAR(64) NULL, token_id VARCHAR(64) NULL, scope VARCHAR(255) NULL, source VARCHAR(16) NULL, created_at BIGINT NOT NULL, rotate_by BIGINT NOT NULL, revoked_at BIGINT NULL, retire_at BIGINT NULL, replaced_by VARCHAR(20) NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_log (seq BIGINT AUTO_INCREMENT PRIMARY KEY, ts BIGINT NOT NULL, event VARCHAR(24) NOT NULL, fp VARCHAR(8) NOT NULL, site VARCHAR(63) NOT NULL, note VARCHAR(255) NOT NULL, prev CHAR(64) NOT NULL UNIQUE, hash CHAR(64) NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_pings (ts BIGINT NOT NULL, fp VARCHAR(8) NOT NULL, INDEX pgk_pings_fp_ts (fp, ts))',
    'CREATE TABLE IF NOT EXISTS pgk_locks (name VARCHAR(100) PRIMARY KEY, holder CHAR(32) NOT NULL, expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS pgk_meta (k VARCHAR(32) PRIMARY KEY, v VARCHAR(32) NOT NULL)',
  ],
};

/* Bumped whenever the shape changes. The row is what keeps init() to one statement per request:
   D1 allows a limited number of queries per invocation, so re-running twelve CREATE/ALTER statements
   every time would eat the budget for nothing. */
export const SCHEMA_VERSION = '2';

/* Columns the Studio added to Ingato's table. A database created by the older module is upgraded in
   place; every statement is attempted and a "already exists" error is ignored, which is the portable
   way to say IF NOT EXISTS on three dialects. */
const EXTRA = {
  sqlite: ['fp_full TEXT', 'label TEXT', 'account_id TEXT', 'token_id TEXT', 'scope TEXT', 'source TEXT'],
  postgres: ['fp_full TEXT', 'label TEXT', 'account_id TEXT', 'token_id TEXT', 'scope TEXT', 'source TEXT'],
  mysql: ['fp_full CHAR(64) NULL', 'label VARCHAR(120) NULL', 'account_id VARCHAR(64) NULL', 'token_id VARCHAR(64) NULL', 'scope VARCHAR(255) NULL', 'source VARCHAR(16) NULL'],
};

export async function init(db) {
  const d = db.dialect || 'sqlite';
  /* One statement on the hot path. A database that has never been through init() has no pgk_meta,
     so the probe fails and the full path runs once. */
  /* One statement that both reads the version and proves the register table is still there, so a
     dropped table is rebuilt rather than met with "no such table" later. */
  try {
    const row = await db.prepare("SELECT (SELECT v FROM pgk_meta WHERE k='schema') AS v, (SELECT 1 FROM pgk_keys LIMIT 1) AS k").first();
    if (row && row.v === SCHEMA_VERSION) return;
  } catch { /* not migrated yet */ }
  for (const s of SCHEMAS[d]) await db.prepare(s).run();
  for (const col of EXTRA[d]) { try { await db.prepare('ALTER TABLE pgk_keys ADD COLUMN ' + col).run(); } catch { /* already there */ } }
  try { await db.prepare('CREATE UNIQUE INDEX pgk_keys_fp_full ON pgk_keys (fp_full)').run(); } catch { /* already there */ }
  try { await db.prepare("INSERT INTO pgk_meta (k,v) VALUES ('schema',?)").bind(SCHEMA_VERSION).run(); }
  catch { await db.prepare("UPDATE pgk_meta SET v=? WHERE k='schema'").bind(SCHEMA_VERSION).run(); }
}

/* One writer at a time inside this process; the lock table serialises across processes. */
const queues = new WeakMap();
export function append(db, now, event, fp, site, note) {
  const run = () => appendNow(db, now, event, fp, site, note);
  const q = (queues.get(db) || Promise.resolve()).then(run, run);
  queues.set(db, q.catch(() => {}));
  return q;
}
async function appendNow(db, now, event, fp, site, note) {
  const r = { ts: now, event, fp, site, note: note || '' };
  for (let i = 0; ; i++) {
    const last = await db.prepare('SELECT hash FROM pgk_log ORDER BY seq DESC LIMIT 1').first();
    const prev = last ? last.hash : GENESIS;
    try {
      const hash = await rowHash(prev, r);
      await db.prepare('INSERT INTO pgk_log (ts,event,fp,site,note,prev,hash) VALUES (?,?,?,?,?,?,?)').bind(r.ts, r.event, r.fp, r.site, r.note, prev, hash).run();
      return { seq: null, prev, hash };
    } catch (e) {
      /* Only a lost race on UNIQUE(prev) is worth retrying; anything else (a full disk, a missing
         table) is a real failure and must surface at once, so a write can be undone. */
      if (!/unique|duplicate|constraint/i.test(String(e && e.message)) || i >= 60) throw e;
      await new Promise(res => setTimeout(res, Math.random() * 10 * (i + 1)));
    }
  }
}

/* Cross-connection lock. The PRIMARY KEY on pgk_locks.name lets exactly one INSERT win, on every
   database (D1 included, which has no multi-statement transactions). A 15 s lease means a crashed
   holder cannot block forever. Used around every check-then-write rule. */
export async function withLock(db, name, fn) {
  const holder = crypto.randomUUID().replaceAll('-', '');
  for (let i = 0; ; i++) {
    try { await db.prepare('INSERT INTO pgk_locks (name,holder,expires) VALUES (?,?,?)').bind(name, holder, Date.now() + 15000).run(); break; }
    catch {
      await db.prepare('DELETE FROM pgk_locks WHERE name=? AND expires<?').bind(name, Date.now()).run();
      if (i > 600) throw new Err(503, 'Busy, try again');
      await new Promise(r => setTimeout(r, 2 + Math.random() * 12));
    }
  }
  try { return await fn(); } finally { await db.prepare('DELETE FROM pgk_locks WHERE name=? AND holder=?').bind(name, holder).run(); }
}

const siteOfFp = async (db, fp) => { const k = await db.prepare('SELECT site FROM pgk_keys WHERE fp=?').bind(fp).first(); return k ? k.site : null; };

export async function head(db) {
  const r = await db.prepare('SELECT seq,hash FROM pgk_log ORDER BY seq DESC LIMIT 1').first();
  const c = await db.prepare('SELECT COUNT(*) c FROM pgk_log').first();
  return r ? { seq: Number(r.seq), hash: r.hash, count: Number(c.c) } : { seq: 0, hash: GENESIS, count: 0 };
}

/* Anchors: the newest row's seq and hash, kept OUTSIDE the database (a file on another disk, a
   webhook, a note). Rewriting the whole chain in the database is then caught: the rewritten row at
   that seq no longer has the anchored hash. Same idea as Vault's second audit device, one value wide. */
export async function checkAnchors(db, anchors) {
  const chain = await verifyChain(db), problems = [];
  for (const a of anchors || []) {
    if (!a || !Number.isInteger(a.seq) || typeof a.hash !== 'string') { problems.push({ seq: a && a.seq, problem: 'malformed anchor' }); continue; }
    const r = await db.prepare('SELECT hash FROM pgk_log WHERE seq=?').bind(a.seq).first();
    if (!r) problems.push({ seq: a.seq, problem: 'missing: rows were removed from the end' });
    else if (r.hash !== a.hash) problems.push({ seq: a.seq, problem: 'mismatch: this row was rewritten after it was anchored' });
  }
  return { ok: chain.ok && !problems.length, chain, checked: (anchors || []).length, problems };
}

export async function verifyChain(db) {
  const rows = (await db.prepare('SELECT seq,ts,event,fp,site,note,prev,hash FROM pgk_log ORDER BY seq').all()).results;
  const v = await verifyRows(rows, { start: GENESIS });
  return { ok: v.ok, count: v.count, ...(v.ok ? { head: String(v.head).slice(0, 12) } : { brokenAt: v.brokenAt, reason: v.reason }) };
}

/* The dashboard uses a fast check: rows already verified are not re-hashed, only new rows are, and
   the whole chain is re-hashed at least every 60 s. /api/registry/log/verify, the export and the
   anchor checks always re-hash everything. A forged edit to an old row shows within 60 s. */
const vcache = new WeakMap();
export async function verifyChainFast(db, now = Date.now()) {
  const c = vcache.get(db);
  if (!c || now - c.at > 60000 || now < c.at) {
    const r = await verifyChain(db);
    if (r.ok) { const h = await head(db); vcache.set(db, { at: now, seq: h.seq, hash: h.hash, count: r.count }); } else vcache.delete(db);
    return r;
  }
  /* If the log is now shorter than what was verified, the cache is stale (a dropped or truncated log):
     verify from the start instead of reporting a count the log no longer has. */
  const top = await db.prepare('SELECT MAX(seq) m FROM pgk_log').first();
  if ((Number(top && top.m) || 0) < c.seq) { vcache.delete(db); return verifyChain(db); }
  const rows = (await db.prepare('SELECT seq,ts,event,fp,site,note,prev,hash FROM pgk_log WHERE seq>? ORDER BY seq').bind(c.seq).all()).results;
  let prev = c.hash;
  for (const r of rows) {
    if (r.prev !== prev || r.hash !== await rowHash(prev, r)) { vcache.delete(db); return verifyChain(db); }
    prev = r.hash;
  }
  if (rows.length) vcache.set(db, { ...c, seq: Number(rows[rows.length - 1].seq), hash: prev, count: c.count + rows.length });
  return { ok: true, count: c.count + rows.length, head: prev.slice(0, 12) };
}

/* ── input ───────────────────────────────────────────────────────────────── */
const FP = /^[0-9a-f]{8}$/, FPFULL = /^[0-9a-f]{64}$/, SITE = /^[a-z0-9][a-z0-9.-]{1,62}$/, IDENT = /^[A-Za-z0-9_-]{1,64}$/;
/* 'bootstrap' is refused too: it is the one secret the create flow holds, and it has no business here. */
const FORBIDDEN = /^(key|value|secret|token|password|apikey|api_key|bootstrap)$/i;

function cleanBody(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Err(400, 'JSON body required');
  for (const k of Object.keys(b)) if (FORBIDDEN.test(k)) throw new Err(422, 'Key values are never accepted. Send the fingerprint only.');
  return b;
}
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max).replace(/[^\w .,:;/@#()+&'-]/g, '').trim() : '');
const scopeOf = v => (Array.isArray(v) ? text(v.join(', '), 255) : text(v, 255));

/* The fingerprint is the identity. A full digest is preferred (it makes a collision impossible to
   ignore); the 8-character display form is accepted for callers that only hold that. */
function fingerprint(b) {
  const full = typeof b.fp_full === 'string' ? b.fp_full : null;
  const short = typeof b.fp === 'string' ? b.fp : null;
  if (full != null && !FPFULL.test(full)) throw new Err(422, 'fp_full must be 64 lowercase hex characters (the sha256 of the value, never the value)');
  if (short != null && !FP.test(short)) throw new Err(422, 'fp must be exactly 8 lowercase hex characters (fingerprint, not the key)');
  if (!full && !short) throw new Err(422, 'fp or fp_full is required: the fingerprint, never the key');
  if (full && short && full.slice(0, 8) !== short) throw new Err(422, 'fp does not match the first 8 characters of fp_full');
  return { fp: short || full.slice(0, 8), fp_full: full };
}
function shortFp(b) {
  if (typeof b.fp !== 'string' || !FP.test(b.fp)) throw new Err(422, 'fp must be exactly 8 lowercase hex characters (fingerprint, not the key)');
  return b.fp;
}
const overlap = h => {
  const n = h == null ? POLICY.defaultOverlapHours : Number(h);
  if (!Number.isFinite(n) || n < 0 || n > POLICY.maxOverlapHours) throw new Err(422, 'overlap_hours must be 0 to ' + POLICY.maxOverlapHours);
  return n;
};
const rotateByOf = (b, now) => {
  const t = b.rotate_by == null ? now + POLICY.maxAgeDays * DAY : Date.parse(b.rotate_by);
  if (!Number.isFinite(t)) throw new Err(422, 'rotate_by must be a date');
  if (t <= now) throw new Err(422, 'rotate_by must be in the future');
  if (t > now + POLICY.maxAgeDays * DAY) throw new Err(422, 'Max key age policy: rotate_by is more than ' + POLICY.maxAgeDays + ' days away');
  return t;
};

/* ── views ───────────────────────────────────────────────────────────────── */
export function view(k, now) {
  const d = describe(k, now);
  return {
    id: k.id, site: k.site, fp: k.fp, label: k.label || '', account_id: k.account_id || null,
    token_id: k.token_id || null, scope: k.scope || '', source: k.source || 'studio',
    created_at: Number(k.created_at), rotate_by: Number(k.rotate_by),
    revoked_at: k.revoked_at == null ? null : Number(k.revoked_at),
    retire_at: k.retire_at == null ? null : Number(k.retire_at),
    replaced_by: k.replaced_by || null,
    status: d.status, lifecycle: d.lifecycle, due_soon: d.due_soon,
    days_left: d.days_left, days_overdue: d.days_overdue, stops_at: d.stops_at,
  };
}

/* ── register ────────────────────────────────────────────────────────────── */
export async function register(db, now, b) {
  b = cleanBody(b);
  const id = fingerprint(b);
  if (typeof b.site !== 'string' || !SITE.test(b.site)) throw new Err(422, 'site must be a lowercase hostname-like name');
  return withLock(db, 'site:' + b.site, () => registerNow(db, now, b, id));
}

export async function registerNow(db, now, b, id) {
  const { fp, fp_full } = id;
  const rotateBy = rotateByOf(b, now);
  const live = (await db.prepare('SELECT * FROM pgk_keys WHERE site=?').bind(b.site).all()).results;
  if (live.some(k => lifecycle(k, now) !== 'revoked')) throw new Err(409, 'One key per site: ' + b.site + ' already has a live key. Rotate it instead.');
  if (fp_full && (await db.prepare('SELECT 1 x FROM pgk_keys WHERE fp_full=?').bind(fp_full).first())) throw new Err(409, 'This key is already registered: the same fingerprint is on file');
  if (await db.prepare('SELECT 1 x FROM pgk_keys WHERE fp=?').bind(fp).first()) throw new Err(409, 'Fingerprint already registered');
  const keyId = 'k-' + fp;
  const label = text(b.label, 120), account = text(b.account_id, 64) || null, tokenId = text(b.token_id, 64) || null, scope = scopeOf(b.scope);
  await db.prepare('INSERT INTO pgk_keys (id,site,fp,fp_full,label,account_id,token_id,scope,source,created_at,rotate_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(keyId, b.site, fp, fp_full, label, account, tokenId, scope, text(b.source, 16) || 'studio', now, rotateBy).run();
  /* Second check after the write, so the rule still holds if the lock lease ran out mid-request. */
  const after = (await db.prepare('SELECT * FROM pgk_keys WHERE site=?').bind(b.site).all()).results.filter(k => lifecycle(k, now) !== 'revoked');
  if (after.length > 1) {
    await db.prepare('DELETE FROM pgk_keys WHERE id=?').bind(keyId).run();
    throw new Err(409, 'One key per site: ' + b.site + ' already has a live key. Rotate it instead.');
  }
  try {
    await append(db, now, 'register', fp, b.site, text(b.note, 120) || 'rotate-by ' + new Date(rotateBy).toISOString().slice(0, 10));
  } catch {
    await db.prepare('DELETE FROM pgk_keys WHERE id=?').bind(keyId).run();
    throw new Err(503, 'The log could not be written, so nothing was registered');
  }
  const row = await db.prepare('SELECT * FROM pgk_keys WHERE id=?').bind(keyId).first();
  return { ok: true, mode: 'ingato', key: view(row, now), rotate_by: rotateBy };
}

/* ── rotate ──────────────────────────────────────────────────────────────── */
export async function rotate(db, now, b) {
  b = cleanBody(b);
  const old = shortFp(b);
  const next = fingerprint({ fp: b.new_fp, fp_full: b.new_fp_full });
  overlap(b.overlap_hours);
  const site = await siteOfFp(db, old);
  if (!site) throw new Err(404, 'Unknown fingerprint');
  return withLock(db, 'site:' + site, () => rotateNow(db, now, b, old, next));
}

export async function rotateNow(db, now, b, old, next) {
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(old).first();
  if (!k) throw new Err(404, 'Unknown fingerprint');
  const state = lifecycle(k, now);
  if (state === 'revoked' || state === 'retiring') throw new Err(409, 'Key is already ' + state);
  const { fp: nf, fp_full: nfFull } = next;
  if (nf === old) throw new Err(422, 'The new fingerprint must differ from the old one');
  const rotateBy = rotateByOf(b, now);
  if (nfFull && (await db.prepare('SELECT 1 x FROM pgk_keys WHERE fp_full=?').bind(nfFull).first())) throw new Err(409, 'This key is already registered: the same fingerprint is on file');
  if (await db.prepare('SELECT 1 x FROM pgk_keys WHERE fp=?').bind(nf).first()) throw new Err(409, 'Fingerprint already registered');
  const ov = overlap(b.overlap_hours), retire = now + ov * HOUR;
  const newId = 'k-' + nf;
  await db.batch([
    db.prepare('UPDATE pgk_keys SET retire_at=?, replaced_by=? WHERE fp=?').bind(retire, nf, old),
    db.prepare('INSERT INTO pgk_keys (id,site,fp,fp_full,label,account_id,token_id,scope,source,created_at,rotate_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(newId, k.site, nf, nfFull, text(b.label, 120) || k.label || '', text(b.account_id, 64) || k.account_id || null, text(b.token_id, 64) || null, scopeOf(b.scope) || k.scope || '', text(b.source, 16) || k.source || 'studio', now, rotateBy),
  ]);
  try {
    await append(db, now, 'rotate', nf, k.site, 'replaces ' + old + '; old key works for ' + ov + 'h');
  } catch {
    await db.batch([
      db.prepare('UPDATE pgk_keys SET retire_at=?, replaced_by=? WHERE fp=?').bind(k.retire_at, k.replaced_by, old),
      db.prepare('DELETE FROM pgk_keys WHERE id=?').bind(newId),
    ]);
    throw new Err(503, 'The log could not be written, so the rotation was undone');
  }
  const row = await db.prepare('SELECT * FROM pgk_keys WHERE id=?').bind(newId).first();
  return { ok: true, mode: 'ingato', old, new: nf, old_stops_at: retire, key: view(row, now) };
}

/* ── revoke ──────────────────────────────────────────────────────────────── */
export async function revoke(db, now, b) {
  b = cleanBody(b);
  const fp = shortFp(b);
  overlap(b.overlap_hours ?? 0);
  const site = await siteOfFp(db, fp);
  if (!site) throw new Err(404, 'Unknown fingerprint');
  return withLock(db, 'site:' + site, () => revokeNow(db, now, b, fp));
}

export async function revokeNow(db, now, b, fp) {
  const ov = overlap(b.overlap_hours ?? 0);
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(fp).first();
  if (!k) throw new Err(404, 'Unknown fingerprint');
  if (lifecycle(k, now) === 'revoked') throw new Err(409, 'Already revoked');
  const at = now + ov * HOUR;
  const stop = ov && k.retire_at != null ? Math.min(Number(k.retire_at), at) : at; /* the stop time always shows the real stop */
  await db.prepare('UPDATE pgk_keys SET revoked_at=?, retire_at=? WHERE fp=?').bind(at, stop, fp).run();
  try {
    await append(db, now, 'revoke', fp, k.site, ov ? 'overlap ' + ov + 'h' : 'immediate');
  } catch {
    await db.prepare('UPDATE pgk_keys SET revoked_at=?, retire_at=? WHERE fp=?').bind(k.revoked_at, k.retire_at, fp).run();
    throw new Err(503, 'The log could not be written, so the revocation was undone');
  }
  return { ok: true, mode: 'ingato', fp, stops_at: at, immediate: ov === 0 };
}

/* ── ping ────────────────────────────────────────────────────────────────── */
export async function ping(db, now, b) {
  b = cleanBody(b);
  const fp = shortFp(b);
  return withLock(db, 'ping:' + fp, () => pingNow(db, now, fp));
}

/* Noise rows (rate-limited pings, pings for unknown keys) are capped at 30 per minute across the
   service, so the log cannot be grown without limit by spamming pings. Past that, one
   'log-throttled' row per minute says how many were dropped. */
const NOISE_PER_MIN = 30;
async function appendNoise(db, now, event, fp, site, note) {
  const n = Number((await db.prepare("SELECT COUNT(*) c FROM pgk_log WHERE ts>? AND event IN ('ping-limited','ping-denied-unknown')").bind(now - 60000).first()).c);
  if (n < NOISE_PER_MIN) return append(db, now, event, fp, site, note);
  if (!(await db.prepare("SELECT 1 x FROM pgk_log WHERE ts>? AND event='log-throttled'").bind(now - 60000).first())) await append(db, now, 'log-throttled', '-', '-', 'more than ' + NOISE_PER_MIN + ' noise rows a minute; extra ones are not logged');
}
async function pingNow(db, now, fp) {
  const n = Number((await db.prepare('SELECT COUNT(*) c FROM pgk_pings WHERE fp=? AND ts>?').bind(fp, now - 60000).first()).c);
  if (n >= POLICY.pingPerMinute) {
    await appendNoise(db, now, 'ping-limited', fp, '-', 'over ' + POLICY.pingPerMinute + ' per minute');
    throw new Err(429, 'Rate limited: ' + POLICY.pingPerMinute + ' pings per minute per key');
  }
  await db.prepare('INSERT INTO pgk_pings (ts,fp) VALUES (?,?)').bind(now, fp).run();
  await db.prepare('DELETE FROM pgk_pings WHERE ts<?').bind(now - 3600000).run();
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(fp).first();
  const st = k ? describe(k, now).status : 'unknown';
  const ok = st === 'active' || st === 'due_soon' || st === 'retiring';
  if (k) await append(db, now, ok ? 'ping-ok' : 'ping-denied', fp, k.site, st);
  else await appendNoise(db, now, 'ping-denied-unknown', fp, '-', 'unknown fingerprint');
  return {
    ok, status: st, site: k ? k.site : null,
    note: ok ? 'Fingerprint on file and inside its window. The register holds no value, so this answers by date.' : 'Refused: the key is ' + st + '.',
    warning: st === 'retiring' ? 'Rotate to the new key before ' + new Date(Number(k.retire_at)).toISOString() : undefined,
  };
}

/* ── reads ───────────────────────────────────────────────────────────────── */
export async function state(db, now) {
  const ks = (await db.prepare('SELECT * FROM pgk_keys ORDER BY site, created_at DESC').all()).results;
  const log = (await db.prepare('SELECT seq,ts,event,fp,site,note,hash FROM pgk_log ORDER BY seq DESC LIMIT 50').all()).results;
  return {
    now, policy: POLICY, statuses: ['active', 'due_soon', 'overdue', 'retiring', 'revoked'],
    keys: ks.map(k => view(k, now)), counts: counts(ks, now), reminders: reminders(ks, now),
    log, chain: await verifyChainFast(db, now),
  };
}

export async function detail(db, fp, now) {
  if (typeof fp !== 'string' || !FP.test(fp)) throw new Err(422, 'fp must be 8 lowercase hex characters');
  const k = await db.prepare('SELECT * FROM pgk_keys WHERE fp=?').bind(fp).first();
  if (!k) throw new Err(404, 'Unknown fingerprint');
  const log = (await db.prepare('SELECT seq,ts,event,fp,site,note,hash FROM pgk_log WHERE fp=? OR site=? ORDER BY seq DESC LIMIT 50').bind(fp, k.site).all()).results;
  return { ok: true, key: view(k, now), log };
}

export async function logPage(db, { limit = 50, before = 0 } = {}) {
  const n = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const rows = before
    ? (await db.prepare('SELECT seq,ts,event,fp,site,note,hash FROM pgk_log WHERE seq<? ORDER BY seq DESC LIMIT ?').bind(Number(before), n).all()).results
    : (await db.prepare('SELECT seq,ts,event,fp,site,note,hash FROM pgk_log ORDER BY seq DESC LIMIT ?').bind(n).all()).results;
  return { ok: true, count: rows.length, rows, more: rows.length === n };
}

export async function exportLog(db, fmt, now) {
  const rows = (await db.prepare('SELECT seq,ts,event,fp,site,note,prev,hash FROM pgk_log ORDER BY seq').all()).results;
  const chain = await verifyChain(db);
  if (fmt === 'csv') {
    const body = 'seq,ts,event,fp,site,note,prev,hash\n' + rows.map(r => [r.seq, new Date(Number(r.ts)).toISOString(), r.event, r.fp, r.site, '"' + String(r.note).replace(/"/g, '""') + '"', r.prev, r.hash].join(',')).join('\n') + '\n';
    return { type: 'text/csv', body, filename: 'ingato-log.csv' };
  }
  const last = rows.length ? rows[rows.length - 1] : null;
  const head0 = last ? { seq: Number(last.seq), hash: last.hash } : { seq: 0, hash: GENESIS };
  return { type: 'application/json', body: JSON.stringify(envelope(rows, { now, head: head0 }), null, 1), filename: 'ingato-log.json' };
}

/* A posted verify: either anchors against this register, or an exported log (or several rotated
   parts of one) checked offline. */
export async function verifyPosted(db, body) {
  const b = body || {};
  if (Array.isArray(b.parts) && b.parts.length) {
    const parts = await verifyParts(b.parts);
    return { ok: parts.ok, mode: 'offline', ...parts };
  }
  if (Array.isArray(b.rows) && b.rows.length) {
    const v = await verifyRows(b.rows);
    return { ok: v.ok, mode: 'offline', count: v.count, ...(v.ok ? { head: String(v.head).slice(0, 12) } : { brokenAt: v.brokenAt, reason: v.reason }) };
  }
  const a = await checkAnchors(db, b.anchors);
  return { ok: a.ok, mode: 'register', chain: a.chain, anchors: { checked: a.checked, problems: a.problems } };
}

/* Demo data only. Fake fingerprints, fake sites, fake account and token ids. Replaces everything. */
export async function seed(db, now) {
  for (const t of ['pgk_keys', 'pgk_log', 'pgk_pings', 'pgk_locks']) await db.prepare('DELETE FROM ' + t).run();
  const ins = (id, site, fp, c, r, retire, rep, label, acct, token, scope, source, revoked) => db.prepare(
    'INSERT INTO pgk_keys (id,site,fp,label,account_id,token_id,scope,source,created_at,rotate_by,retire_at,replaced_by,revoked_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(id, site, fp, label, acct, token, scope, source, c, r, retire || null, rep || null, revoked || null).run();
  const A = '031a915f0c89229cace77490743ba4d4';
  await ins('k-a1b2c3d4', 'demo-store.example', 'a1b2c3d4', now - 80 * DAY, now + 10 * DAY, null, null, 'storefront deploy', A, 'tok-store-01', 'Cloudflare Pages:Edit', 'sample');
  await append(db, now - 80 * DAY, 'register', 'a1b2c3d4', 'demo-store.example', 'sample · rotate-by ' + new Date(now + 10 * DAY).toISOString().slice(0, 10));
  await ins('k-0f9e8d7c', 'demo-blog.example', '0f9e8d7c', now - 100 * DAY, now - 10 * DAY, null, null, 'blog analytics', A, 'tok-blog-01', 'Zone Analytics:Read', 'sample');
  await append(db, now - 100 * DAY, 'register', '0f9e8d7c', 'demo-blog.example', 'sample · rotate-by ' + new Date(now - 10 * DAY).toISOString().slice(0, 10));
  await ins('k-11223344', 'demo-docs.example', '11223344', now - 30 * DAY, now + 60 * DAY, null, null, 'docs search', A, 'tok-docs-01', 'Workers KV Storage:Edit', 'sample');
  await append(db, now - 30 * DAY, 'register', '11223344', 'demo-docs.example', 'sample');
  await ins('k-55667788', 'demo-app.example', '55667788', now - 40 * DAY, now + 50 * DAY, now + 6 * HOUR, 'aabbccdd', 'app API', A, 'tok-app-01', 'Workers Scripts:Edit', 'sample');
  await append(db, now - 40 * DAY, 'register', '55667788', 'demo-app.example', 'sample');
  await ins('k-aabbccdd', 'demo-app.example', 'aabbccdd', now - 2 * HOUR, now + 88 * DAY, null, null, 'app API', A, 'tok-app-02', 'Workers Scripts:Edit', 'sample');
  await append(db, now - 2 * HOUR, 'rotate', 'aabbccdd', 'demo-app.example', 'replaces 55667788; old key works for 8h');
  await ins('k-99887766', 'demo-api.example', '99887766', now - 20 * DAY, now + 70 * DAY, now - 3 * DAY, null, 'legacy API', A, 'tok-api-01', 'DNS:Edit', 'sample', now - 3 * DAY);
  await append(db, now - 20 * DAY, 'register', '99887766', 'demo-api.example', 'sample');
  await append(db, now - 3 * DAY, 'revoke', '99887766', 'demo-api.example', 'immediate');
  await append(db, now, 'seed', '-', '-', 'fake demo data loaded');
}
