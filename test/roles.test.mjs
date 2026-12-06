import test from 'node:test'; import assert from 'node:assert/strict'; import { execFile } from 'node:child_process'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { writeFileSync } from 'node:fs';
import { createServer } from '../server/server.mjs';
const OW = 'owner-password-123', VW = 'viewer-password-123', TK = 'ping-token-for-tests-0123456789', b = (u, p) => 'Basic ' + Buffer.from(u + ':' + p).toString('base64');
const env = { PGK_PASSWORD: OW, PGK_VIEWER_PASSWORD: VW, PGK_PING_TOKEN: TK, PGK_PORT: '0', PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:' };
test('start rules', async () => {
  await assert.rejects(createServer({ env: { ...env, PGK_VIEWER_PASSWORD: 'short' } }), /VIEWER_PASSWORD/);
  await assert.rejects(createServer({ env: { ...env, PGK_PING_TOKEN: 'short' } }), /PING_TOKEN/);
  await assert.rejects(createServer({ env: { PGK_VIEWER_PASSWORD: VW, PGK_PORT: '0', PGK_DB: 'sqlite', PGK_SQLITE_FILE: ':memory:' } }), /Refusing to start/);
});
test('viewer reads only; ping token pings only; CLI exit codes', async () => {
  const s = await createServer({ env }), base = 'http://127.0.0.1:' + s.port, O = { authorization: b('owner', OW) }, V = { authorization: b('viewer', VW) };
  const post = (p, body, h) => fetch(base + '/api/' + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, ...h }, body: JSON.stringify(body) });
  try {
    assert.equal((await post('register', { site: 'r.example', fp: 'a1a2a3a4' }, O)).status, 200);
    assert.equal((await fetch(base + '/api/state', { headers: V })).status, 200, 'viewer can read');
    assert.equal((await post('register', { site: 'v.example', fp: 'b1b2b3b4' }, V)).status, 403, 'viewer cannot write');
    assert.equal((await post('ping', { fp: 'a1a2a3a4' }, V)).status, 403, 'viewer cannot ping');
    assert.equal((await fetch(base + '/api/state', { headers: { authorization: b('viewer', 'wrong-password-1') } })).status, 401);
    const T = { authorization: 'Bearer ' + TK }, noOrigin = (p, body, h) => fetch(base + '/api/' + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
    const ok = await noOrigin('ping', { fp: 'a1a2a3a4' }, T); assert.equal(ok.status, 200); assert.equal((await ok.json()).ok, true);
    assert.equal((await fetch(base + '/api/state', { headers: T })).status, 401, 'token cannot read state');
    assert.equal((await noOrigin('register', { site: 'x.example', fp: 'c1c2c3c4' }, T)).status, 401, 'token cannot write');
    assert.equal((await noOrigin('revoke', { fp: 'a1a2a3a4' }, T)).status, 401, 'token cannot revoke');
    assert.equal((await noOrigin('ping', { fp: 'a1a2a3a4' }, { authorization: 'Bearer wrong-token-wrong-token-1234' })).status, 401);
    const tf = join(tmpdir(), 'tk-' + process.pid); writeFileSync(tf, TK + '\n'); const run = args => new Promise(r => execFile('node', ['scripts/ingato-ping.mjs', ...args], { encoding: 'utf8' }, (e, so, se) => r({ status: e ? e.code : 0, stdout: so, stderr: se }))), cli = (fp, tfile = tf) => run(['--url', base, '--fp', fp, '--token-file', tfile]);
    await post('rotate', { fp: 'a1a2a3a4', new_fp: 'd1d2d3d4', overlap_hours: 24 }, O);
    const retiring = await cli('a1a2a3a4'); assert.equal(retiring.status, 3, retiring.stderr + retiring.stdout); assert.match(retiring.stderr, /WARNING/);
    assert.equal((await cli('d1d2d3d4')).status, 0); assert.equal((await cli('99999999')).status, 1, 'unknown key is denied');
    writeFileSync(tf + 'x', 'wrong-token-wrong-token-1234'); assert.equal((await cli('d1d2d3d4', tf + 'x')).status, 2, 'bad token');
    assert.equal((await run(['--url', 'http://127.0.0.1:9', '--fp', 'd1d2d3d4', '--token-file', tf])).status, 2, 'unreachable');
  } finally { await s.close(); }
});
