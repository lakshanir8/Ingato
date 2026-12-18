/* The Ingato client: what it sends, and what it never sends. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { createIngato, alreadyOnFile, alreadyRevoked } from '../src/ingato.mjs';

function spy(answers = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body });
    const key = (init.method || 'GET') + ' ' + new URL(String(url)).pathname;
    const a = answers[key] || { status: 200, body: { ok: true } };
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, calls };
}

const client = (s, token = 'rotation-token-abcdefghijklmnop') => createIngato({ baseUrl: 'https://ingato.example', token, fetch: s.fetch });

test('every call carries the rotation token as a bearer and asks for JSON', async () => {
  const s = spy();
  await client(s).schedule();
  assert.equal(s.calls[0].url, 'https://ingato.example/api/runner/schedule');
  assert.equal(s.calls[0].headers.authorization, 'Bearer rotation-token-abcdefghijklmnop');
  assert.equal(s.calls[0].method, 'GET');
});

test('rotate sends exactly two fingerprints, an overlap and a note: no key value, no provider credential', async () => {
  const s = spy();
  await client(s).rotate({ fp: 'a1b2c3d4', newFp: 'ffee0011', overlapHours: 24, note: 'rotation runner: cloudflare' });
  const call = s.calls[0];
  assert.equal(call.url, 'https://ingato.example/api/runner/rotate');
  assert.deepEqual(Object.keys(call.body).sort(), ['fp', 'new_fp', 'note', 'overlap_hours']);
  assert.deepEqual(call.body, { fp: 'a1b2c3d4', new_fp: 'ffee0011', overlap_hours: 24, note: 'rotation runner: cloudflare' });
});

test('ping and revoke send one fingerprint; a revoke is always immediate', async () => {
  const s = spy();
  await client(s).ping('ffee0011');
  await client(s).revoke('a1b2c3d4');
  assert.deepEqual(s.calls[0].body, { fp: 'ffee0011' });
  assert.deepEqual(s.calls[1].body, { fp: 'a1b2c3d4', overlap_hours: 0 });
});

test('an error answer keeps its status and Ingato\'s own sentence', async () => {
  const s = spy({ 'POST /api/runner/rotate': { status: 422, body: { error: 'new_fp must be 8 lowercase hex characters' } } });
  const r = await client(s).rotate({ fp: 'a1b2c3d4', newFp: 'nope', overlapHours: 0, note: '' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 422);
  assert.match(r.body.error, /8 lowercase hex/);
});

test('a retry that already landed is recognised as done', () => {
  assert.equal(alreadyOnFile({ status: 409, body: { error: 'Fingerprint already registered' } }), true);
  assert.equal(alreadyOnFile({ status: 409, body: { error: 'One key per site' } }), false);
  assert.equal(alreadyOnFile({ status: 500, body: {} }), false);
  assert.equal(alreadyRevoked({ status: 409, body: { error: 'Already revoked' } }), true);
  assert.equal(alreadyRevoked({ status: 409, body: { error: 'Fingerprint already registered' } }), false);
});

test('a non-JSON answer does not throw, so a proxy error page is reported as an error', async () => {
  const fetch = async () => new Response('<html>bad gateway</html>', { status: 502 });
  const r = await createIngato({ baseUrl: 'https://ingato.example', token: 'x'.repeat(30), fetch }).schedule();
  assert.equal(r.ok, false);
  assert.equal(r.status, 502);
  assert.match(r.text, /bad gateway/);
});
