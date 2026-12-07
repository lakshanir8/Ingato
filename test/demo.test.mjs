import test from 'node:test'; import assert from 'node:assert/strict'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { readFileSync } from 'node:fs';
import { createServer } from '../server/server.mjs';
const PW = 'correct-horse-battery', A = { authorization: 'Basic ' + Buffer.from('owner:' + PW).toString('base64') };
test('demo pages and shared files are served from the fixed list, behind login', async () => {
  const s = await createServer({ env: { PGK_DB: 'sqlite', PGK_SQLITE_FILE: join(tmpdir(), 'pgk-demo-' + process.pid + '.db'), PGK_PASSWORD: PW, PGK_PORT: '0', PGK_HOST: '127.0.0.1' } }); const base = 'http://127.0.0.1:' + s.port;
  try {
    for (const p of ['/demo/', '/demo/a/', '/demo/b/', '/demo/c/', '/demo/shared.js', '/lib/scan.js']) { assert.equal((await fetch(base + p)).status, 401, p + ' needs login'); assert.equal((await fetch(base + p, { headers: A })).status, 200, p); }
    assert.equal((await fetch(base + '/demo/../package.json', { headers: A })).status, 404);
  } finally { await s.close(); }
});
test('demo pages hold no external URLs and no key-like strings', () => {
  for (const f of ['demo/index.html', 'demo/a/index.html', 'demo/b/index.html', 'demo/c/index.html', 'demo/shared.js']) { const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8'); assert.ok(!/https?:\/\//.test(t), f + ' has an external URL'); assert.ok(!/AKIA[0-9A-Z]{16}/.test(t), f + ' has a whole sample key'); }
});
