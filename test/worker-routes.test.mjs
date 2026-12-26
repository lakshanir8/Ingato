import './_no-network.mjs';
/* The test host routes by hand, so a handler that Pages picks up automatically is unreachable there
   until it is listed. /api/health shipped that way once: the file existed, Pages would have served it,
   and the worker answered it with the app shell. These tests are the check that says so. */
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import worker, { ROUTES } from '../studio/worker/test-host.mjs';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import * as S from '../studio/functions/_lib/store.js';

const BASE = 'https://ingato-test.example';
const SHELL = '<!doctype html><title>Ingato+</title>';
/* The asset layer as it really behaves on this host: the root serves the page, and every path with no
   file behind it - including /index.html, which it redirects to the root - answers 307 to '/'. A stub
   that answered 200 everywhere hid the fallback bug that shipped, so this one does not. */
const assets = {
  fetch: async (req) => {
    const path = new URL(req.url).pathname;
    if (path === '/') return new Response(SHELL, { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response(null, { status: 307, headers: { location: '/' } });
  },
};

let db, env;
before(async () => { db = sqliteAdapter(':memory:'); await S.init(db); env = { DB: db, CF_PROVIDER: 'mock', ASSETS: assets }; });
after(async () => { await db.close(); });

const get = async (path, e = env) => {
  const res = await worker.fetch(new Request(BASE + path), e, {});
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, type: res.headers.get('content-type') || '', json, text };
};

describe('the worker host routes every handler the Pages build has', () => {
  test('every file under functions/api is in the route table', () => {
    const expected = readdirSync(new URL('../studio/functions/api/', import.meta.url), { withFileTypes: true })
      .map(d => '/api/' + d.name.replace(/\.js$/, ''));
    const prefixes = ROUTES.map(([p]) => p);
    const missing = expected.filter(p => !prefixes.includes(p));
    assert.deepEqual(missing, [], 'a handler with no route is unreachable on this host: ' + missing.join(', '));
  });

  test('/api/health answers JSON from the handler, not the app shell', async () => {
    const r = await get('/api/health');
    assert.equal(r.status, 200, 'the host answered ' + r.status + ' with ' + r.text.slice(0, 40));
    assert.match(r.type, /application\/json/);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.demo, true);
    assert.equal(r.json.store, 'd1');
  });

  test('/api/health fails loudly when the register cannot answer', async () => {
    const down = { DB: { prepare() { throw new Error('the database is gone'); } }, CF_PROVIDER: 'mock', ASSETS: assets };
    const r = await get('/api/health', down);
    assert.equal(r.status, 503, 'a register that cannot answer is not a healthy deploy');
    assert.equal(r.json.ok, false);
    assert.match(r.json.error, /gone/);

    const none = await get('/api/health', { CF_PROVIDER: 'mock', ASSETS: assets });
    assert.equal(none.status, 503);
    assert.match(none.json.error, /no database bound/);
  });

  test('mode reaches the register handler too', async () => {
    const r = await get('/api/registry/mode');
    assert.equal(r.status, 200);
    assert.equal(r.json.demo, true);
    assert.equal(r.json.reachable, true);
  });

  test('a page path with no file gets the shell, not the redirect the asset layer gives', async () => {
    const r = await get('/somewhere/else');
    assert.equal(r.status, 200, 'the asset layer answers 307 to /, and the fallback has to follow it to the page');
    assert.match(r.text, /Ingato\+/);
  });

  test('an API path with no handler is a 404 in JSON, not a redirect to the app', async () => {
    for (const p of ['/api/zzz', '/api/nope/deeper', '/api']) {
      const r = await get(p);
      assert.equal(r.status, 404, p + ' answered ' + r.status + ' instead of a JSON 404');
      assert.match(r.type, /application\/json/);
      assert.equal(r.json.error, 'not found');
    }
  });
});
