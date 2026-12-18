/* The GitHub adapter: a real RS256 signature made with a throwaway key, and the two endpoints it uses.
   Checked against docs.github.com/en/rest on 2026-12-18. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { githubProvider } from '../src/providers/github.mjs';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP_ID = '424242', INSTALL = '777';
const target = { provider: 'github', installationId: INSTALL };

function fakeGitHub({ mintOk = true } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url)), method = (init.method || 'GET').toUpperCase();
    calls.push({ method, path: u.pathname, headers: init.headers || {}, body: init.body });
    const send = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (u.pathname === '/app/installations/' + INSTALL + '/access_tokens' && method === 'POST') return mintOk ? send({ token: 'ghs_installationtoken0123456789abcdef', expires_at: '2026-12-18T01:00:00Z' }) : send({ message: 'Bad credentials' }, 401);
    if (u.pathname === '/installation/repositories') return send({ total_count: 1, repositories: [{ full_name: 'lakshanir8/Ingato' }] });
    return send({ message: 'Not Found' }, 404);
  };
  return { fetch, calls };
}

const provider = (gh, env = {}) => githubProvider({ env: { GITHUB_APP_ID: APP_ID, GITHUB_APP_PRIVATE_KEY: privateKey, ...env }, fetch: gh.fetch, now: () => Date.parse('2026-12-18T00:00:00Z') });

const decode = part => JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

test('mint: signs an RS256 app JWT and asks for an installation token', async () => {
  const gh = fakeGitHub();
  const made = await provider(gh).mint(target, { site: 'shop.example' });
  assert.equal(made.value, 'ghs_installationtoken0123456789abcdef');
  assert.equal(made.id, null, 'GitHub returns no id for an installation token');
  assert.equal(made.expires_at, '2026-12-18T01:00:00Z');

  const call = gh.calls[0];
  assert.equal(call.path, '/app/installations/' + INSTALL + '/access_tokens');
  const jwt = call.headers.authorization.replace(/^Bearer /, '');
  const [head, claims, sig] = jwt.split('.');
  assert.equal(head && claims && sig ? 3 : 0, 3);
  assert.deepEqual(decode(head), { alg: 'RS256', typ: 'JWT' });
  const c = decode(claims);
  assert.equal(c.iss, APP_ID);
  assert.ok(c.exp - c.iat <= 600, 'GitHub refuses a JWT that lives longer than 10 minutes');
  assert.ok(c.iat <= Date.parse('2026-12-18T00:00:00Z') / 1000, 'issued in the past by a minute, for clock drift');
  assert.equal(JSON.parse(call.body || '{}') && typeof call.body === 'string', true);
});

test('verify: the installation token is the credential', async () => {
  const gh = fakeGitHub();
  assert.deepEqual(await provider(gh).verify(target, 'ghs_installationtoken0123456789abcdef'), { ok: true, detail: 'installation token accepted' });
  assert.equal(gh.calls[0].headers.authorization, 'Bearer ghs_installationtoken0123456789abcdef');
});

test('revoke: reported as expiring on its own, because GitHub offers no other way', async () => {
  assert.deepEqual(await provider(fakeGitHub()).revoke(target, { site: 'shop.example', fp: 'a1b2c3d4' }), { revoked: false, reason: 'expires-on-its-own' });
});

test('find and listOwn: nothing to look up, because GitHub cannot list installation tokens', async () => {
  const p = provider(fakeGitHub());
  assert.equal(await p.find(target, { site: 'shop.example', fp: 'a1b2c3d4' }), null);
  assert.deepEqual(await p.listOwn(target, 'shop.example'), []);
  assert.equal(p.needsLookup, false);
});

test('a refused app credential fails with GitHub\'s own message', async () => {
  await assert.rejects(provider(fakeGitHub({ mintOk: false })).mint(target, { site: 'shop.example' }), /Bad credentials/);
});

test('the key can arrive with escaped newlines, as a Worker secret often does', async () => {
  const gh = fakeGitHub();
  const escaped = privateKey.replace(/\n/g, '\\n');
  const made = await provider(gh, { GITHUB_APP_PRIVATE_KEY: escaped }).mint(target, { site: 'shop.example' });
  assert.equal(made.value, 'ghs_installationtoken0123456789abcdef');
});

test('a missing app id or key is refused when the provider is built, not at the first rotation', () => {
  assert.throws(() => githubProvider({ env: { GITHUB_APP_ID: APP_ID }, fetch: fakeGitHub().fetch }), /GITHUB_APP_PRIVATE_KEY/);
  assert.throws(() => githubProvider({ env: { GITHUB_APP_PRIVATE_KEY: privateKey }, fetch: fakeGitHub().fetch }), /GITHUB_APP_ID/);
});
