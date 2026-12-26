import './_no-network.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { readFileSync } from 'node:fs';
import { hotp, totp, verifyTotp, b32encode, b32decode, newSecret, newRecoveryCodes, writeRecoveryFile, useRecoveryCode } from '../server/totp.mjs'; import { createServer } from '../server/server.mjs';
const K = Buffer.from('12345678901234567890');
test('RFC 4226 and RFC 6238 published test vectors', () => {
  assert.deepEqual([0, 1, 2, 9].map(c => hotp(K, c)), ['755224', '287082', '359152', '520489']);
  assert.equal(hotp(K, Math.floor(59 / 30), 8), '94287082'); assert.equal(hotp(K, Math.floor(1111111109 / 30), 8), '07081804'); assert.equal(hotp(K, Math.floor(20000000000 / 30), 8), '65353130');
  assert.deepEqual(b32decode(b32encode(K)), K);
});
test('window of one step, no reuse, bad input refused', () => {
  const t = 1_700_000_000_000, c = totp(K, t);
  assert.notEqual(verifyTotp(K, c, t), null); assert.notEqual(verifyTotp(K, c, t + 30000), null); assert.equal(verifyTotp(K, c, t + 90000), null, 'two steps late is refused');
  const s = verifyTotp(K, c, t); assert.equal(verifyTotp(K, c, t, s), null, 'same step cannot be used twice');
  for (const bad of ['', '12345', '1234567', 'abcdef', null]) assert.equal(verifyTotp(K, bad, t), null);
});
test('recovery codes: stored hashed, work once', () => {
  const f = join(tmpdir(), 'rec-' + process.pid + '.txt'), codes = newRecoveryCodes(); writeRecoveryFile(f, codes);
  assert.doesNotMatch(readFileSync(f, 'utf8'), new RegExp(codes[0].slice(0, 5)), 'no plain code on disk');
  assert.equal(useRecoveryCode(f, codes[0].toUpperCase()), true); assert.equal(useRecoveryCode(f, codes[0]), false); assert.equal(useRecoveryCode(f, codes[1]), true); assert.equal(useRecoveryCode(f, 'nope'), false);
});
test('server: start rules with an authenticator', async () => {
  await assert.rejects(createServer({ env: { PGK_TOTP_SECRET: newSecret(), PGK_PORT: '0', PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:' } }), /Refusing to start.*PGK_PASSWORD/);
});
test('server: password + code login, cookie session, replay, recovery, lockout', async () => {
  const secret = newSecret(), key = b32decode(secret), rf = join(tmpdir(), 'rec2-' + process.pid + '.txt'), codes = newRecoveryCodes(); writeRecoveryFile(rf, codes);
  const PW = 'a-long-test-password', s = await createServer({ env: { PGK_PASSWORD: PW, PGK_TOTP_SECRET: secret, PGK_RECOVERY_FILE: rf, PGK_PORT: '0', PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:' } });
  const base = 'http://127.0.0.1:' + s.port, O = { origin: base }, login = (o = {}) => fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...O }, body: new URLSearchParams({ user: 'owner', password: PW, code: '', ...o }) });
  try {
    const p = await fetch(base + '/'); assert.equal(p.status, 401); assert.match(await p.text(), /Authenticator code/);
    assert.equal((await fetch(base + '/api/state')).status, 401);
    assert.equal((await fetch(base + '/api/state', { headers: { authorization: 'Basic ' + Buffer.from('owner:' + PW).toString('base64') } })).status, 401, 'Basic auth must NOT bypass the code');
    assert.equal((await login({ code: '000000' })).status, 401, 'right password, wrong code');
    assert.equal((await login({ password: 'wrong-password-x', code: totp(key) })).status, 401, 'right code, wrong password');
    assert.equal((await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://evil.example' }, body: 'user=owner' })).status, 403);
    const ok = await login({ code: totp(key) }); assert.equal(ok.status, 303); const ck = ok.headers.get('set-cookie'); assert.match(ck, /HttpOnly; SameSite=Strict/); const cookie = ck.split(';')[0];
    assert.equal((await fetch(base + '/', { headers: { cookie } })).status, 200); assert.equal((await fetch(base + '/api/state', { headers: { cookie } })).status, 200);
    /* Tamper deterministically. The old version replaced the last two hex characters with 'aa',
       which is a no-op whenever the real signature already ended in 'aa' — a one-in-256 coin flip
       that passed 200 here and failed the whole job. Flip the first signature digit instead, and
       assert the tampered value is actually different before asking the server about it. */
    const sigAt = cookie.indexOf('.') + 1;
    const tampered = cookie.slice(0, sigAt) + (cookie[sigAt] === '0' ? '1' : '0') + cookie.slice(sigAt + 1);
    assert.notEqual(tampered, cookie, 'the tampered cookie must differ from the real one');
    assert.equal((await fetch(base + '/api/state', { headers: { cookie: tampered } })).status, 401, 'tampered cookie refused');
    /* A well-formed but unsigned cookie, which is what a forger would send first. */
    assert.equal((await fetch(base + '/api/state', { headers: { cookie: 'pgk_session=' + Date.now() + 60000 + '.' + '0'.repeat(64) } })).status, 401, 'a forged signature is refused');
    assert.equal((await login({ code: totp(key) })).status, 401, 'the same code cannot be replayed');
    assert.equal((await login({ code: codes[0] })).status, 303, 'recovery code works'); assert.equal((await login({ code: codes[0] })).status, 401, 'and only once');
    const out = await fetch(base + '/logout', { method: 'POST', redirect: 'manual', headers: { cookie } }); assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
    const st = []; for (let i = 0; i < 12; i++) st.push((await login({ code: '1111' + String(i).padStart(2, '0') })).status); assert.ok(st.includes(429), 'lockout after repeated failures: ' + st);
  } finally { await s.close(); }
});
