/* Scanner upgrade: new rules, baseline, history. All sample keys are built from pieces so this file holds no real-looking key. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { execFileSync, spawnSync } from 'node:child_process';
import { scanText } from '../lib/scan.js';
const CLI = new URL('../scripts/scan.mjs', import.meta.url).pathname;
const run = (args, cwd) => spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8' });
test('new rules fire and never return the value', async () => {
  const samples = {
    'github-fine-grained-pat': 'x = github' + '_pat_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3',
    'gitlab-pat': 'tok glpat' + '-' + 'a1B2c3D4e5F6g7H8i9J0k',
    'npm-access-token': 'npm' + '_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8',
    'database-url-with-password': 'DB=postgres' + '://user:Passw0rd9xyz@db.example.com/app',
  };
  for (const [rule, line] of Object.entries(samples)) {
    const r = await scanText(line);
    assert.ok(r.some(x => x.rule === rule), rule);
    for (const x of r) assert.deepEqual(Object.keys(x).sort(), ['fp', 'line', 'rule']);
  }
  assert.equal((await scanText('hello world, nothing here')).length, 0);
});
test('baseline hides known findings and flags new ones; history is scanned', () => {
  const d = mkdtempSync(join(tmpdir(), 'scan-'));
  const g = (...a) => execFileSync('git', a, { cwd: d, stdio: 'pipe' });
  g('init', '-q'); g('config', 'user.email', 't@example.com'); g('config', 'user.name', 't');
  const tok = 'glpat' + '-' + 'a1B2c3D4e5F6g7H8i9J0k';
  writeFileSync(join(d, 'old.txt'), 'k=' + tok + '\n'); g('add', '.'); g('commit', '-qm', 'one');
  writeFileSync(join(d, 'old.txt'), 'clean\n'); g('commit', '-qam', 'two');
  let r = run(['.', '--history'], d);
  assert.equal(r.status, 1, 'history finding when no baseline'); assert.match(r.stdout, /git-history/); assert.ok(!r.stdout.includes(tok) && !r.stderr.includes(tok));
  assert.equal(run(['.', '--history', '--update-baseline'], d).status, 0);
  assert.equal(run(['.', '--history'], d).status, 0, 'known finding is quiet');
  writeFileSync(join(d, 'new.txt'), 'n=npm' + '_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8\n');
  r = run(['.', '--history'], d); assert.equal(r.status, 1); assert.match(r.stdout, /npm-access-token/);
});
