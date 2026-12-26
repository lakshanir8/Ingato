import './_no-network.mjs';
/* Two things the owner asked for, proved end to end through HTTP:

   1. A role belongs to one person. Changing it changes what that person may do, and nobody else.
   2. A key minted by the studio is real: it is made on this server with a random source, only its
      hash is stored, it authenticates while it is live, and it is refused once it is revoked.

   Nothing here reaches a provider or a network. */
import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import * as S from '../studio/functions/_lib/store.js';
import { onRequest as registry } from '../studio/functions/api/registry/[[path]].js';
import { onRequest as studio } from '../studio/functions/api/studio/[[path]].js';
import { randomUUID } from 'node:crypto';
import { signIn, addUser, OWNER } from './_auth.mjs';

const BASE = 'https://studio.example';
const T0 = Date.parse('2026-12-26T00:00:00Z');
const DAY = 864e5;

let db, env;
before(async () => { db = sqliteAdapter(':memory:'); env = { DB: db, CF_PROVIDER: 'mock', STUDIO_CLOCK: () => T0 }; });
after(async () => { await db.close(); });
beforeEach(async () => {
  for (const t of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_locks', 'pgk_users', 'pgk_sessions']) await db.prepare('DROP TABLE IF EXISTS ' + t).run();
  await S.init(db);
});

const call = async (fn, prefix, path, { method = 'GET', body, cookie, origin = BASE } = {}) => {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = cookie;
  const req = new Request(BASE + '/api/' + prefix + '/' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await fn({ request: req, env, params: { path: path.split('/') } });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, res };
};
const reg = (path, o) => call(registry, 'registry', path, o);
const stu = (path, o) => call(studio, 'studio', path, o);

const mint = (cookie, site) => stu('forge', { method: 'POST', cookie, body: { site, label: 'minted here', rotate_by: T0 + 30 * DAY, scope: 'Pages:Edit' } });
const verify = (key) => stu('verify', { method: 'POST', body: { key } });

describe('roles belong to a person', () => {
  test('the first sign-in on an empty studio creates the owner, and only then', async () => {
    const empty = await stu('session');
    assert.equal(empty.json.setup, true, 'an empty studio says so');
    assert.equal((await stu('session', { method: 'POST', body: { name: OWNER.name, password: 'short' } })).status, 422, 'a short password is refused');
    const first = await stu('session', { method: 'POST', body: OWNER });
    assert.equal(first.status, 201);
    assert.equal(first.json.user.role, 'owner');
    const again = await stu('session', { method: 'POST', body: { name: 'second', password: 'test-' + randomUUID() } });
    assert.equal(again.status, 401, 'the second person cannot make themselves an owner by signing in');
  });

  test('a write needs a signed-in person, and the role decides which writes', async () => {
    const owner = await signIn(env, undefined, BASE);
    assert.equal((await reg('register', { method: 'POST', body: { site: 'a.example', fp: 'aaaa1111', rotate_by: T0 + 10 * DAY } })).status, 401, 'no session, no write');
    const editor = await addUser(env, owner, { name: 'ed', password: 'test-' + randomUUID(), role: 'editor' });
    const viewer = await addUser(env, owner, { name: 'vi', password: 'test-' + randomUUID(), role: 'viewer' });
    assert.equal((await reg('register', { method: 'POST', cookie: editor, body: { site: 'b.example', fp: 'bbbb2222', rotate_by: T0 + 10 * DAY } })).status, 200, 'an editor writes');
    const refused = await reg('register', { method: 'POST', cookie: viewer, body: { site: 'c.example', fp: 'cccc3333', rotate_by: T0 + 10 * DAY } });
    assert.equal(refused.status, 403);
    assert.equal(refused.json.code, 'role');
    assert.equal((await reg('state')).status, 200, 'reading is still open behind the gate');
  });

  test('a role change takes effect for that person and nobody else', async () => {
    const owner = await signIn(env, undefined, BASE);
    const editor = await addUser(env, owner, { name: 'ed', password: 'test-' + randomUUID(), role: 'editor' });
    const other = await addUser(env, owner, { name: 'ed2', password: 'test-' + randomUUID(), role: 'editor' });
    const list = await stu('users', { cookie: owner });
    const ed = list.json.users.find(u => u.name === 'ed');
    const changed = await stu('users', { method: 'POST', cookie: owner, body: { action: 'role', id: ed.id, role: 'viewer' } });
    assert.equal(changed.status, 200);
    assert.equal(changed.json.user.role, 'viewer');
    assert.equal((await reg('register', { method: 'POST', cookie: editor, body: { site: 'd.example', fp: 'dddd4444', rotate_by: T0 + 10 * DAY } })).status, 403, 'the demoted editor cannot write');
    assert.equal((await reg('register', { method: 'POST', cookie: other, body: { site: 'e.example', fp: 'eeee5555', rotate_by: T0 + 10 * DAY } })).status, 200, 'the other editor is untouched');
    assert.equal((await reg('register', { method: 'POST', cookie: owner, body: { site: 'f.example', fp: 'ffff6666', rotate_by: T0 + 10 * DAY } })).status, 200, 'and the owner still can');
  });

  test('the last owner cannot be demoted, and a viewer cannot manage people', async () => {
    const owner = await signIn(env, undefined, BASE);
    const viewer = await addUser(env, owner, { name: 'vi', password: 'test-' + randomUUID(), role: 'viewer' });
    const me = (await stu('users', { cookie: owner })).json.users.find(u => u.name === 'owner');
    const refused = await stu('users', { method: 'POST', cookie: owner, body: { action: 'role', id: me.id, role: 'viewer' } });
    assert.equal(refused.status, 409);
    assert.equal((await stu('users', { cookie: viewer })).status, 403, 'a viewer cannot list people');
  });

  test('signing out ends the session', async () => {
    const owner = await signIn(env, undefined, BASE);
    assert.equal((await stu('session', { cookie: owner })).json.user.name, 'owner');
    assert.equal((await stu('session', { method: 'DELETE', cookie: owner })).status, 200);
    assert.equal((await stu('session', { cookie: owner })).json.user, null);
  });
});

describe('the forge mints for real', () => {
  test('a minted key is random, stored only as a hash, and shown once', async () => {
    const owner = await signIn(env, undefined, BASE);
    const one = await mint(owner, 'forge-a.example');
    const two = await mint(owner, 'forge-b.example');
    assert.equal(one.status, 201);
    assert.match(one.json.key, /^ingk_[A-Za-z0-9_-]{30,}$/, 'the value looks like a key');
    assert.notEqual(one.json.key, two.json.key, 'two mints are two different keys');
    assert.equal(one.json.fp.length, 8);
    /* Nothing anywhere in the register holds the value, only its hashes. */
    const rows = (await db.prepare('SELECT * FROM pgk_keys').all()).results;
    const dump = JSON.stringify(rows);
    assert.equal(dump.includes(one.json.key), false, 'the key value is not in the register');
    const row = rows.find(r => r.fp === one.json.fp);
    assert.equal(row.fp_full.length, 64, 'the full hash is kept, so a presented key can be matched');
    const log = JSON.stringify((await db.prepare('SELECT * FROM pgk_log').all()).results);
    assert.equal(log.includes(one.json.key), false, 'and the log holds no value either');
  });

  test('a minted key authenticates while it is live, and is refused once revoked', async () => {
    const owner = await signIn(env, undefined, BASE);
    const minted = await mint(owner, 'forge-c.example');
    const key = minted.json.key;
    const ok = await verify(key);
    assert.equal(ok.status, 200);
    assert.equal(ok.json.ok, true);
    assert.equal(ok.json.fp, minted.json.fp);
    const revoked = await reg('revoke', { method: 'POST', cookie: owner, body: { fp: minted.json.fp } });
    assert.equal(revoked.status, 200);
    const after = await verify(key);
    assert.equal(after.status, 401);
    assert.equal(after.json.error, 'revoked');
    assert.equal((await verify('ingk_not-a-key-this-register-knows')).status, 401, 'and an unknown key is refused too');
  });

  test('a viewer cannot mint, and a minted key still obeys the one-live-key rule', async () => {
    const owner = await signIn(env, undefined, BASE);
    const viewer = await addUser(env, owner, { name: 'vi', password: 'test-' + randomUUID(), role: 'viewer' });
    assert.equal((await mint(viewer, 'forge-d.example')).status, 403);
    assert.equal((await mint(owner, 'forge-e.example')).status, 201);
    const second = await mint(owner, 'forge-e.example');
    assert.equal(second.status, 409, 'one live key per site, minted or registered');
  });

  test('a mint needs this site\u2019s origin, like every other write', async () => {
    const owner = await signIn(env, undefined, BASE);
    const r = await call(studio, 'studio', 'forge', { method: 'POST', cookie: owner, origin: 'https://elsewhere.example', body: { site: 'forge-f.example', rotate_by: T0 + 10 * DAY } });
    assert.equal(r.status, 403);
  });
});
