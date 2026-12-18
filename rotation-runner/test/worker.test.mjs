/* The entry point itself: the module loads the way a Worker loads it, /health answers from configuration only,
   and a broken configuration makes a scheduled pass do nothing. */
import test from 'node:test'; import assert from 'node:assert/strict';
import worker, { pass } from '../src/index.mjs';

const good = { INGATO_URL: 'https://ingato.pages.dev', INGATO_ROTATION_TOKEN: 't'.repeat(40), SITES: JSON.stringify([{ site: 'shop.example', provider: 'cloudflare', account_id: 'a'.repeat(32) }]) };

test('the Worker module loads and /health answers from configuration alone', async () => {
  const res = await worker.fetch(new Request('https://runner.example/health'), good);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, problems: [], sites: 1 });
});

test('an unconfigured Worker says what is missing and answers 503, without echoing anything', async () => {
  const res = await worker.fetch(new Request('https://runner.example/'), {});
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.sites, 0);
  assert.ok(body.problems.length >= 3);
  assert.ok(!JSON.stringify(body).includes('shop.example'));
});

test('anything else is a 404, and a POST never starts a pass', async () => {
  assert.equal((await worker.fetch(new Request('https://runner.example/run'), good)).status, 404);
  assert.equal((await worker.fetch(new Request('https://runner.example/health', { method: 'POST' }), good)).status, 404);
});

test('a broken configuration makes a scheduled pass do nothing at all', async () => {
  const lines = [];
  const real = console.log;
  console.log = line => lines.push(line);
  try { assert.equal(await pass({}), null); } finally { console.log = real; }
  assert.equal(lines.length, 1);
  assert.match(lines[0], /config-invalid/);
  assert.match(lines[0], /INGATO_URL/);
});
