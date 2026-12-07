import test from 'node:test'; import assert from 'node:assert/strict';
import http from 'node:http'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { spawnSync } from 'node:child_process';
import { createServer } from '../server/server.mjs'; import { scanPaths } from '../scripts/scan.mjs';
const PW = 'correct-horse-battery', A = { authorization: 'Basic ' + Buffer.from('owner:' + PW).toString('base64') };
test('server: alerts reach a webhook (signed, no key), decoy trips, leak report, import, static scan.js', async () => {
  const got = []; const hook = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { got.push({ h: q.headers, b }); r.end('ok'); }); }); await new Promise(r => hook.listen(0, '127.0.0.1', r));
  const env = { PGK_DB: 'sqlite', PGK_SQLITE_FILE: join(tmpdir(), 'pgk-sf-' + process.pid + '.db'), PGK_PASSWORD: PW, PGK_PORT: '0', PGK_HOST: '127.0.0.1', PGK_ALERT_WEBHOOK_URL: 'http://127.0.0.1:' + hook.address().port + '/h', PGK_ALERT_SECRET: 'whsec' };
  const s = await createServer({ env }); const base = 'http://127.0.0.1:' + s.port;
  try {
    for (const x of ['pgk_locks', 'pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_decoys', 'pgk_alerts']) await s.db.prepare('DROP TABLE IF EXISTS ' + x).run();
    const j = (p, body) => fetch(base + '/api/' + p, { method: 'POST', headers: { ...A, 'content-type': 'application/json', origin: base }, body: JSON.stringify(body) });
    assert.equal((await j('import', { rows: [{ site: 'w.example', fp: 'a9a9a9a9', owner: 'Priya' }] })).status, 200);
    assert.equal((await j('decoy/add', { site: 'honey.example', fp: 'd9d9d9d9' })).status, 200);
    assert.equal((await j('ping', { fp: 'd9d9d9d9' })).status, 200);
    assert.equal((await (await j('leak/report', { fp: 'a9a9a9a9', rule: 'jwt' })).json()).matched, true);
    const pend = await (await fetch(base + '/api/alerts', { headers: A })).json(); assert.equal(pend.webhook, true); assert.equal(pend.alerts.length, 2);
    const run = await (await j('alerts/run', {})).json(); assert.equal(run.sent, 2); assert.equal(got.length, 2);
    for (const g of got) { assert.ok(g.h['x-ingato-signature']); assert.ok(!/key"|secret/i.test(Object.keys(JSON.parse(g.b)).join())); }
    assert.equal((await (await j('alerts/run', {})).json()).sent, 0);
    const sj = await fetch(base + '/lib/scan.js', { headers: A }); assert.equal(sj.status, 200); assert.match(sj.headers.get('content-type'), /javascript/);
    assert.equal((await fetch(base + '/lib/../server/server.mjs', { headers: A })).status, 404); assert.equal((await fetch(base + '/lib/scan.js')).status, 401);
    assert.equal((await j('decoy/add', { site: 'h.example', fp: 'e9e9e9e9', password: 'x' })).status, 422);
  } finally { await s.close(); hook.close(); }
});
test('scan CLI: prints rule, file, line, fingerprint, never the key', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'scan-')), AWS = 'AKIA' + 'IOSFODNN7EXAMPLE'; writeFileSync(join(dir, '.env'), 'A=1\nAWS=' + AWS + '\n');
  const r = await scanPaths([dir]); assert.equal(r.length, 1); assert.equal(r[0].line, 2); assert.ok(!JSON.stringify(r).includes(AWS));
  const p = spawnSync('node', ['scripts/scan.mjs', dir], { encoding: 'utf8' }); assert.equal(p.status, 1); assert.ok(!(p.stdout + p.stderr).includes(AWS)); assert.match(p.stdout, /aws-access-key-id {2}fp [0-9a-f]{8}/);
  const f = spawnSync('node', ['scripts/fingerprint.mjs'], { input: AWS + '\n', encoding: 'utf8' }); assert.equal(f.stdout.trim(), r[0].fp);
});
