/* The studio's own people.

   The gate in front of this site is one shared access code: it decides whether the door opens, and
   it knows nothing about who came through it. A role taken from the gate would therefore be a role
   everybody shares, which is not a role. So the studio keeps its own people, its own sign-in and its
   own sessions, and a role belongs to one person.

   Three roles, and the order is the whole rule:

     owner   everything, including who else exists and what they may do
     editor  writes to the register: mint, register, rotate, revoke, decoys, imports
     viewer  reads the register and nothing else

   Passwords are stored as PBKDF2-SHA256, 120k iterations, 16-byte salt, never as anything
   reversible. A session is a random 48-character token; the table holds its sha256, so a stolen copy
   of the database cannot be turned back into a live session. */

export const ROLES = ['owner', 'editor', 'viewer'];
export const RANK = { owner: 3, editor: 2, viewer: 1 };

const ITERATIONS = 120000;
const SESSION_TTL = 8 * 3600 * 1000;
const NAME = /^[a-z0-9][a-z0-9._-]{1,31}$/i;

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const sha256 = async (value) => hex(await crypto.subtle.digest('SHA-256', enc.encode(String(value))));

export class AuthErr extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function initUsers(db) {
  /* Read first, write only if the tables are missing. CREATE TABLE IF NOT EXISTS still costs a write
     attempt, and a register whose daily write limit is spent must still be able to answer who is
     signed in and what a role may do — those are reads. */
  try {
    const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('pgk_users','pgk_sessions')").all();
    const have = new Set((row.results || []).map((r) => r.name));
    if (have.has('pgk_users') && have.has('pgk_sessions')) return;
  } catch { /* a store without sqlite_master (a fake in a test) falls through to the DDL */ }
  try {
    await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS pgk_users (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, role TEXT NOT NULL, pw TEXT NOT NULL, created_at INTEGER NOT NULL, disabled INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS pgk_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)'),
      db.prepare('CREATE INDEX IF NOT EXISTS pgk_sessions_user ON pgk_sessions (user_id)'),
    ]);
  } catch (e) {
    /* D1's daily write limit is a fact about the account, not a bug in this route. Say which it is,
       so the interface can say it too instead of showing a bare 500. */
    const m = String((e && e.message) || e);
    if (/row write limit|exceeded D1/i.test(m)) throw new AuthErr(503, 'the register has spent its daily write limit: people and keys can be read until it resets at 00:00 UTC');
    throw e;
  }
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, key, 256);
  return 'pbkdf2$' + ITERATIONS + '$' + b64(salt) + '$' + b64(bits);
}

async function checkPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const salt = unb64(parts[2]);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256));
  const want = unb64(parts[3]);
  if (bits.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ want[i];
  return diff === 0;
}

export async function listUsers(db) {
  const rows = (await db.prepare('SELECT id, name, role, created_at, disabled FROM pgk_users ORDER BY created_at').all()).results;
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, created_at: Number(r.created_at), disabled: !!r.disabled }));
}

export async function createUser(db, { name, password, role = 'viewer' }, now = Date.now()) {
  if (typeof name !== 'string' || !NAME.test(name)) throw new AuthErr(422, 'name must be 2-32 characters: letters, digits, dot, dash or underscore');
  if (typeof password !== 'string' || password.length < 10) throw new AuthErr(422, 'password must be at least 10 characters');
  if (!ROLES.includes(role)) throw new AuthErr(422, 'role must be owner, editor or viewer');
  if (await db.prepare('SELECT 1 x FROM pgk_users WHERE name=?').bind(name).first()) throw new AuthErr(409, 'that name is taken');
  const id = 'u-' + (await sha256(name + ':' + now)).slice(0, 12);
  await db.prepare('INSERT INTO pgk_users (id, name, role, pw, created_at, disabled) VALUES (?,?,?,?,?,0)')
    .bind(id, name, role, await hashPassword(password), now).run();
  return { id, name, role, created_at: now, disabled: false };
}

/* The first person to sign in on an empty studio becomes its owner. Without this the register would
   have no one who can create the first account, and a setup token in an environment variable is one
   more secret to leak. */
export async function userCount(db) {
  const row = await db.prepare('SELECT COUNT(*) n FROM pgk_users').first();
  return Number(row && row.n) || 0;
}

export async function setRole(db, id, role, now = Date.now()) {
  if (!ROLES.includes(role)) throw new AuthErr(422, 'role must be owner, editor or viewer');
  const user = await db.prepare('SELECT id, name, role FROM pgk_users WHERE id=?').bind(id).first();
  if (!user) throw new AuthErr(404, 'no such user');
  if (user.role === 'owner' && role !== 'owner') {
    const owners = await db.prepare("SELECT COUNT(*) n FROM pgk_users WHERE role='owner' AND disabled=0").first();
    if (Number(owners && owners.n) <= 1) throw new AuthErr(409, 'the last owner cannot be demoted: the studio would have nobody who can manage it');
  }
  await db.prepare('UPDATE pgk_users SET role=? WHERE id=?').bind(role, id).run();
  return { id, name: user.name, role };
}

export async function signIn(db, { name, password }, now = Date.now()) {
  if (typeof name !== 'string' || typeof password !== 'string') throw new AuthErr(422, 'name and password are required');
  const user = await db.prepare('SELECT * FROM pgk_users WHERE name=?').bind(name).first();
  if (!user || user.disabled) throw new AuthErr(401, 'no such user, or the password is wrong');
  if (!(await checkPassword(password, user.pw))) throw new AuthErr(401, 'no such user, or the password is wrong');
  const token = hex(crypto.getRandomValues(new Uint8Array(24)));
  const id = await sha256(token);
  await db.prepare('INSERT INTO pgk_sessions (id, user_id, created_at, expires_at) VALUES (?,?,?,?)')
    .bind(id, user.id, now, now + SESSION_TTL).run();
  return { token, user: { id: user.id, name: user.name, role: user.role } };
}

export async function signOut(db, token) {
  if (!token) return false;
  await db.prepare('DELETE FROM pgk_sessions WHERE id=?').bind(await sha256(token)).run();
  return true;
}

export function tokenFrom(request) {
  const cookie = request.headers.get('cookie') || '';
  const m = /(?:^|;\s*)pgk_session=([0-9a-f]{48})/.exec(cookie);
  if (m) return m[1];
  /* A script can carry the session as a bearer token instead of a cookie; the same table answers. */
  const auth = request.headers.get('authorization') || '';
  const b = /^Bearer\s+([0-9a-f]{48})$/i.exec(auth);
  return b ? b[1] : null;
}

export async function userFromRequest(db, request, now = Date.now()) {
  const token = tokenFrom(request);
  if (!token) return null;
  const row = await db.prepare('SELECT s.id, s.expires_at, u.id AS uid, u.name, u.role, u.disabled FROM pgk_sessions s JOIN pgk_users u ON u.id = s.user_id WHERE s.id=?')
    .bind(await sha256(token)).first();
  if (!row) return null;
  if (Number(row.expires_at) <= now) { await db.prepare('DELETE FROM pgk_sessions WHERE id=?').bind(row.id).run(); return null; }
  if (row.disabled) return null;
  return { id: row.uid, name: row.name, role: row.role };
}

/* The one place a role is turned into a yes or a no. Every write calls this, so a change to what a
   role may do is one edit, not a hunt through routes. */
export async function requireRole(db, request, min, now = Date.now()) {
  const user = await userFromRequest(db, request, now);
  if (!user) throw new AuthErr(401, 'sign in first');
  if (RANK[user.role] < RANK[min]) throw new AuthErr(403, 'this needs the ' + min + ' role, and you are ' + user.role);
  return user;
}

/* ── the forge ────────────────────────────────────────────────────────────────

   A key minted here is made on this server with the platform's own random source, hashed, and handed
   back once. The register keeps the fingerprint and the full hash; the value itself exists only in
   the response that carries it and in the hands of whoever copies it. No provider, no relay, nothing
   that needs a card. */

export const KEY_PREFIX = 'ingk_';

export function mintValue() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const s = b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return KEY_PREFIX + s;
}

export async function fingerprintOf(key) {
  const full = await sha256(key);
  return { fp: full.slice(0, 8), fp_full: full };
}
