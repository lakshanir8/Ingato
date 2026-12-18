/* The CLI: baseline, full history, decoys and the "fingerprints only" rule, end to end in a throwaway git repository.
   Ported from test/scanner.test.mjs on the console branch and extended for decoys and per-commit history findings.
   Every sample key is built from pieces, so this file holds no real-looking key for the repository scan to trip on. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { scanText } from '../studio/assets/lib/scan.js';

const CLI = new URL('../scripts/scan.mjs', import.meta.url).pathname;
const run = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });

function repo() {
  const d = mkdtempSync(join(tmpdir(), 'ingato-scan-'));
  const g = (...a) => execFileSync('git', a, { cwd: d, stdio: 'pipe' });
  g('init', '-q'); g('config', 'user.email', 't@example.com'); g('config', 'user.name', 't');
  return { d, g };
}

const GL = 'glpat' + '-' + 'a1B2c3D4e5F6g7H8i9J0k';
const NPM = 'npm' + '_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';

test('the new rules fire and never return the value', async () => {
  const samples = {
    'github-fine-grained-pat': 'x = github' + '_pat_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3',
    'gitlab-pat': GL,
    'npm-access-token': NPM,
    'database-url-with-password': 'DB=postgres' + '://user:Passw0rd9xyz@db.prod.internal/app',
  };
  for (const [rule, line] of Object.entries(samples)) {
    const r = await scanText(line);
    assert.ok(r.some(x => x.rule === rule), rule);
    assert.ok(!JSON.stringify(r).includes(line));
  }
  assert.equal((await scanText('hello world, nothing here')).length, 0);
});

test('baseline hides known findings and flags new ones; history is scanned with its commit', () => {
  const { d, g } = repo();
  writeFileSync(join(d, 'old.txt'), 'k=' + GL + '\n'); g('add', '.'); g('commit', '-qm', 'one');
  const firstCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: d, encoding: 'utf8' }).trim();
  writeFileSync(join(d, 'old.txt'), 'clean\n'); g('commit', '-qam', 'two');

  let r = run(['.', '--history'], d);
  assert.equal(r.status, 1, 'history finding when there is no baseline');
  assert.match(r.stdout, /gitlab-pat/);
  assert.ok(!r.stdout.includes(GL) && !r.stderr.includes(GL), 'the value is never printed');
  assert.match(r.stdout, /old\.txt:1/);
  assert.ok(r.stdout.includes(firstCommit.slice(0, 7)), 'the commit the value was added in');

  assert.equal(run(['.', '--history', '--update-baseline'], d).status, 0);
  const base = JSON.parse(readFileSync(join(d, '.ingato-baseline.json'), 'utf8'));
  assert.equal(base.findings.length, 1);
  assert.equal(base.findings[0].rule, 'gitlab-pat');
  assert.ok(!JSON.stringify(base).includes(GL));

  assert.equal(run(['.', '--history'], d).status, 0, 'a known finding is quiet');

  /* The baseline matches on rule and fingerprint, not on the path: the same accepted value moved somewhere else is
     still accepted, so a rename or a copied fixture cannot resurrect it. */
  writeFileSync(join(d, 'moved.txt'), 'k=' + GL + '\n');
  g('add', '.'); g('commit', '-qm', 'move');
  assert.equal(run(['.', '--history'], d).status, 0, 'the same value at another path is still known');

  writeFileSync(join(d, 'new.txt'), 'n=' + NPM + '\n');
  r = run(['.', '--history'], d);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /npm-access-token/);
  assert.ok(!r.stdout.includes(NPM));
});

test('a decoy found where it was planted passes; anywhere else it fails and is named', () => {
  const { d, g } = repo();
  mkdirSync(join(d, '.github', 'secret-scan'), { recursive: true });
  const decoy = 'ingato_dcy_' + 'abcdefghijklmnopqrstuvwxyz234567' + '.' + 'aaaa';
  writeFileSync(join(d, 'staging.env'), 'KEY=' + decoy + '\n');
  g('add', '.'); g('commit', '-qm', 'plant');
  writeFileSync(join(d, '.github', 'secret-scan', 'decoys.json'), JSON.stringify({ version: 1, decoys: [{ label: 'staging canary', fingerprint: 'PLACEHOLDER', planted_in: 'staging.env' }] }));
  /* the fingerprint has to be the real one, so ask the scanner for it through a throwaway scan */
  const found = run(['staging.env', '--json'], d);
  const fp = JSON.parse(found.stdout.trim().split('\n')[0]).fp;
  writeFileSync(join(d, '.github', 'secret-scan', 'decoys.json'), JSON.stringify({ version: 1, decoys: [{ label: 'staging canary', fingerprint: fp, planted_in: 'staging.env' }] }));
  g('add', '.'); g('commit', '-qm', 'decoys');

  let r = run(['.', '--history'], d);
  assert.equal(r.status, 0, 'a decoy at its planted path is expected');
  assert.ok(!r.stdout.includes(decoy));

  writeFileSync(join(d, 'leak.txt'), 'oops ' + decoy + '\n');
  g('add', '.'); g('commit', '-qm', 'copied');
  r = run(['.', '--history'], d);
  assert.equal(r.status, 1, 'the same decoy somewhere else is a use nobody made');
  assert.match(r.stdout, /DECOY "staging canary"/);
  assert.ok(!r.stdout.includes(decoy));
});

test('a push scans this branch only; --all-refs sweeps every branch', () => {
  const { d, g } = repo();
  writeFileSync(join(d, 'base.txt'), 'clean\n'); g('add', '.'); g('commit', '-qm', 'base');
  /* another branch carries the value, this one does not */
  g('checkout', '-q', '-b', 'other');
  writeFileSync(join(d, 'other.env'), 'TOKEN=' + NPM + '\n'); g('add', '.'); g('commit', '-qm', 'other');
  g('checkout', '-q', '-');
  writeFileSync(join(d, 'mine.txt'), 'clean too\n'); g('add', '.'); g('commit', '-qm', 'mine');

  let r = run(['.', '--history'], d);
  assert.equal(r.status, 0, "another branch's commit must not fail this branch");
  assert.ok(!r.stdout.includes(NPM));

  r = run(['.', '--history', '--all-refs'], d);
  assert.equal(r.status, 1, 'the repo-wide sweep finds it');
  assert.match(r.stdout, /npm-access-token/);
  assert.ok(!r.stdout.includes(NPM));
});

test('a value in the working tree is found without --history', () => {
  const { d } = repo();
  writeFileSync(join(d, 'app.env'), 'TOKEN=' + NPM + '\n');
  const r = run(['.'], d);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /app\.env:1/);
  assert.match(r.stdout, /npm-access-token/);
});

test('a missing baseline file means every finding is new, not an error', () => {
  const { d } = repo();
  writeFileSync(join(d, 'x.env'), 'TOKEN=' + NPM + '\n');
  const r = run(['.', '--baseline', join(d, 'nope.json')], d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no baseline/);
});

test('no paths is a usage error', () => {
  const { d } = repo();
  const r = run([], d);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Usage/);
});
