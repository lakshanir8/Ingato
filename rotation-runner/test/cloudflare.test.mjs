/* The Cloudflare adapter, against a fake api.cloudflare.com. Every endpoint here was checked against
   developers.cloudflare.com/api on 2026-12-18; these tests pin the shapes the adapter depends on. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { cloudflareProvider } from '../src/providers/cloudflare.mjs';

const ACCOUNT = 'a'.repeat(32), CRED = 'credential-that-must-never-leak-0123456789';
const OLD_POLICIES = [{ id: 'pol-old', effect: 'allow', permission_groups: [{ id: 'pg1', name: 'Zone Read', meta: { label: 'x' } }], resources: { 'com.cloudflare.api.account.zone.z1': '*' } }];

function fakeCloudflare({ list = [], token = {}, verifyStatus = 'active', verifyOk = true } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url)), method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: u.pathname, search: u.search, headers: init.headers || {}, body });
    const send = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    const base = '/client/v4/accounts/' + ACCOUNT + '/tokens';
    if (u.pathname === '/client/v4/user/tokens/verify') return verifyOk ? send({ success: true, result: { id: 't2', status: verifyStatus } }) : send({ success: false, errors: [{ message: 'Invalid API Token' }] }, 401);
    if (u.pathname === base && method === 'GET') return send({ success: true, result_info: { count: list.length }, result: list });
    if (u.pathname === base && method === 'POST') return send({ success: true, result: { id: 't2', name: body.name, value: 'new-token-value-abcdefghijklmnop', policies: body.policies, expires_on: body.expires_on || null } });
    if (u.pathname === base + '/t1' && method === 'GET') return send({ success: true, result: { id: 't1', name: list[0] && list[0].name, policies: OLD_POLICIES, condition: null, expires_on: null, ...token } });
    if (u.pathname === base + '/t2' && method === 'PUT') return send({ success: true, result: { id: 't2', name: body.name } });
    if (u.pathname === base + '/t1' && method === 'DELETE') return send({ success: true, result: { id: 't1' } });
    return send({ success: false, errors: [{ message: 'No route for the URI' }] }, 404);
  };
  return { fetch, calls };
}

const provider = (cf, over = {}) => cloudflareProvider({ env: { CF_API_TOKEN: CRED }, fetch: cf.fetch, prefix: 'ingato-runner', now: () => Date.parse('2026-12-18T00:00:00Z'), ...over });
const target = { provider: 'cloudflare', accountId: ACCOUNT };

test('find: looks a token up by the name that carries the fingerprint and returns only what a copy needs', async () => {
  const cf = fakeCloudflare({ list: [{ id: 't1', name: 'ingato-runner/shop.example/a1b2c3d4', created_at: '2026-12-01T00:00:00Z' }] });
  const found = await provider(cf).find(target, { site: 'shop.example', fp: 'a1b2c3d4' });
  assert.equal(found.id, 't1');
  assert.deepEqual(found.definition.policies, [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: { 'com.cloudflare.api.account.zone.z1': '*' } }], 'the old policy id and permission-group meta are dropped');
  assert.equal(await provider(cf).find(target, { site: 'shop.example', fp: 'deadbeef' }), null);
});

test('mint: copies the old policies, refuses to mint without any, and never copies a dead expiry', async () => {
  const cf = fakeCloudflare({ list: [{ id: 't1', name: 'ingato-runner/shop.example/a1b2c3d4' }], token: { expires_on: '2020-01-01T00:00:00Z' } });
  const p = provider(cf);
  const made = await p.mint(target, { site: 'shop.example', from: { id: 't1', definition: { policies: [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: {} }], expires_on: '2020-01-01T00:00:00Z' } } });
  assert.equal(made.value, 'new-token-value-abcdefghijklmnop');
  const post = cf.calls.find(c => c.method === 'POST');
  assert.deepEqual(post.body.policies, [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: {} }]);
  assert.equal(post.body.expires_on, undefined, 'an expiry in the past is not copied');
  await assert.rejects(p.mint(target, { site: 'shop.example', from: { id: 't1', definition: { policies: [] } } }), /no policies to copy/);
});

test('mint: a future expiry is copied', async () => {
  const cf = fakeCloudflare({ list: [] });
  const future = '2027-06-01T00:00:00Z';
  await provider(cf).mint(target, { site: 'shop.example', from: { id: 't1', definition: { policies: [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: {} }], expires_on: future } } });
  assert.equal(cf.calls.find(c => c.method === 'POST').body.expires_on, future);
});

test('rename: PUT with the new name and the policies, which Cloudflare requires', async () => {
  const cf = fakeCloudflare({ list: [] });
  await provider(cf).rename(target, 't2', { name: 'ingato-runner/shop.example/ffee0011', definition: { policies: [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: {} }] } });
  const put = cf.calls.find(c => c.method === 'PUT');
  assert.equal(put.path, '/client/v4/accounts/' + ACCOUNT + '/tokens/t2');
  assert.deepEqual(put.body, { name: 'ingato-runner/shop.example/ffee0011', policies: [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: {} }] });
});

test('verify: the new value is the credential, and it never goes in a URL', async () => {
  const cf = fakeCloudflare({ verifyStatus: 'active' });
  const r = await provider(cf).verify(target, 'brand-new-value-0123456789abcdef');
  assert.deepEqual(r, { ok: true, detail: 'active' });
  const call = cf.calls.find(c => c.path.endsWith('/user/tokens/verify'));
  assert.equal(call.headers.authorization, 'Bearer brand-new-value-0123456789abcdef');
  assert.equal(call.search, '');
  assert.ok(!cf.calls.some(c => (c.path + c.search).includes('brand-new-value')));
  assert.ok(!cf.calls.some(c => (c.path + c.search).includes(CRED)), 'the credential is only ever a header');
});

test('verify: a disabled token is not a working key', async () => {
  const cf = fakeCloudflare({ verifyStatus: 'disabled' });
  assert.deepEqual(await provider(cf).verify(target, 'brand-new-value-0123456789abcdef'), { ok: false, detail: 'disabled' });
});

test('revoke: finds by fingerprint and deletes; a missing token is reported, not thrown', async () => {
  const cf = fakeCloudflare({ list: [{ id: 't1', name: 'ingato-runner/shop.example/a1b2c3d4' }] });
  const p = provider(cf);
  assert.deepEqual(await p.revoke(target, { site: 'shop.example', fp: 'a1b2c3d4' }), { revoked: true, note: 'deleted' });
  assert.equal(cf.calls.filter(c => c.method === 'DELETE')[0].path, '/client/v4/accounts/' + ACCOUNT + '/tokens/t1');
  const gone = fakeCloudflare({ list: [] });
  assert.deepEqual(await provider(gone).revoke(target, { site: 'shop.example', fp: 'a1b2c3d4' }), { revoked: false, reason: 'not-found' });
});

test('remove: a 404 counts as already gone', async () => {
  const cf = fakeCloudflare({ list: [] });
  assert.deepEqual(await provider(cf).remove(target, { id: 't9' }), { removed: false, reason: 'already-gone' });
});

test('listOwn: only this runner\'s names for this site, with the fingerprint read off the name', async () => {
  const cf = fakeCloudflare({ list: [
    { id: 't1', name: 'ingato-runner/shop.example/a1b2c3d4', created_at: '2026-12-01T00:00:00Z' },
    { id: 't2', name: 'ingato-runner/other.example/a1b2c3d4', created_at: '2026-12-01T00:00:00Z' },
    { id: 't3', name: 'ingato-runner/shop.example/pending-1', created_at: '2026-12-01T00:00:00Z' },
    { id: 't4', name: 'a token a person made', created_at: '2026-12-01T00:00:00Z' },
  ] });
  const own = await provider(cf).listOwn(target, 'shop.example');
  assert.deepEqual(own.map(t => [t.id, t.fp]), [['t1', 'a1b2c3d4']]);
  assert.equal(own[0].created_at, Date.parse('2026-12-01T00:00:00Z'));
});

test('a credential that is refused fails loudly and carries the provider\'s own message', async () => {
  const cf = { calls: [], fetch: async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'Authentication error' }] }), { status: 403 }) };
  await assert.rejects(provider(cf).find(target, { site: 'shop.example', fp: 'a1b2c3d4' }), /cloudflare GET .*Authentication error/);
});
