#!/usr/bin/env node
/* Ingato scanner CLI. Reads files or folders on THIS machine, finds key-like strings, and prints only: rule, file, line,
   8-hex fingerprint. The key text is never printed, saved or sent. Optional: --report sends rule + fingerprint (no file
   path, no key) to your own Ingato, which raises a leak alert for the key if it is registered.

   Baseline: a JSON file of known findings (rule + fingerprint + file). With a baseline loaded, only NEW findings are
   printed and counted, so known/accepted findings stop alerting. Create or refresh it with --update-baseline.

   History: --history also scans every commit's added lines (git log -p HEAD): the history of the branch being built, not
   of every other branch in the repository. --all-refs widens it to every ref, which is what the daily sweep uses. History
   findings carry the file, the line and the commit they were added in, so a value that was deleted but is still in the
   history is still found.

   Decoys: --decoys points at the fingerprint list the studio exports. A decoy hit is named with its label; a hit outside
   the decoy's planted_in path fails the run, a hit at that path does not.

   Usage: node scripts/scan.mjs <file|dir>... [--history [--all-refs]] [--baseline PATH] [--update-baseline [PATH]]
          [--decoys PATH] [--json] [--out PATH] [--report https://your-ingato --header "Authorization: Basic ..."]
   Exit code: 1 when new findings exist, 0 when clean or every finding is in the baseline, 2 on usage error.
   When GITHUB_STEP_SUMMARY is set (GitHub Actions), a markdown report is appended to the job summary.

   Brought across from scripts/scan.mjs on the console branch: same flags, same baseline shape, same exit codes, same
   "fingerprints only" rule. Changed here: it imports the scanner from the studio's copy so there is one rule set, history
   findings name their commit and file instead of "git-history", decoys are understood, and the baseline matches on rule
   and fingerprint only, so the same accepted value at another path or on another branch does not come back. */

import { readdirSync, readFileSync, statSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { scanText, LIMITS } from '../studio/assets/lib/scan.js';

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'shots', '.wrangler', 'vendor']);
const SKIP_FILES = new Set(['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml']);
const SKIP_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.7z',
  '.woff', '.woff2', '.ttf', '.otf', '.eot', '.mp3', '.mp4', '.mov', '.wav', '.wasm', '.exe', '.dll', '.so',
  '.dylib', '.class', '.jar', '.pyc', '.sqlite', '.db', '.bin',
]);
const MAX_FILE = 1024 * 1024;
const DEFAULT_BASELINE = '.ingato-baseline.json';
const DEFAULT_DECOYS = '.github/secret-scan/decoys.json';

export function walk(p, out = []) {
  let st; try { st = statSync(p); } catch { return out; }
  if (st.isDirectory()) { for (const n of readdirSync(p)) if (!SKIP.has(n)) walk(join(p, n), out); }
  else if (st.size <= MAX_FILE && !SKIP_FILES.has(basename(p)) && !SKIP_EXT.has(extname(p).toLowerCase())) out.push(p);
  return out;
}

export async function scanPaths(paths, opts = {}) {
  const res = [];
  for (const f of paths.flatMap(p => walk(p))) {
    let t; try { t = readFileSync(f, 'utf8'); } catch { continue; }
    if (t.includes('\u0000')) continue;
    for (const h of await scanText(t, { ...opts, path: f })) res.push({ file: f, ...h });
  }
  return res;
}

/* Every commit's added lines. Batched per file and hunk so one scan covers contiguous lines and the line numbers map back. */
export async function scanHistory(cwd = process.cwd(), opts = {}) {
  let commits = 0;
  const findings = [], seen = new Set();
  /* HEAD by default: the history of the branch being built. --all-refs is the repo-wide sweep, and it is the only mode
     in which another branch's commits can fail this run. */
  const refs = opts.refs === 'all' ? ['--all'] : ['HEAD'];
  const child = spawn('git', ['-C', cwd, 'log', '-p', ...refs, '--no-color', '--no-ext-diff', '--unified=0', '--format=@@@%H'], { stdio: ['ignore', 'pipe', 'pipe'] });
  /* Registered before the read starts: if the child closes while the stream is still being read, a listener added
     afterwards would never fire and the top-level await would never settle. */
  const done = new Promise(res => { child.on('close', res); child.on('error', res); });
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let commit = null, file = null, lineNo = 0, batch = [], batchStart = 0;

  const flush = async () => {
    if (!batch.length) return;
    const text = batch.join('\n'), start = batchStart, f = file;
    batch = [];
    for (const h of await scanText(text, { ...opts, path: f || '' })) {
      const id = h.rule + '|' + h.fp + '|' + (f || '');
      if (seen.has(id)) continue;
      seen.add(id);
      findings.push({ ...h, file: f, line: start + (h.line - 1), commit });
    }
  };

  for await (const raw of rl) {
    if (raw.startsWith('@@@')) { await flush(); commit = raw.slice(3).trim(); commits += 1; file = null; lineNo = 0; continue; }
    if (raw.startsWith('diff --git')) { await flush(); file = null; lineNo = 0; continue; }
    if (raw.startsWith('+++ ')) { await flush(); const p = raw.slice(4).trim(); file = p === '/dev/null' ? null : p.replace(/^b\//, ''); continue; }
    if (raw.startsWith('@@')) { await flush(); const m = /\+(\d+)/.exec(raw); lineNo = m ? Number(m[1]) : 0; batchStart = lineNo; continue; }
    if (raw.startsWith('+')) { if (!file) continue; if (!batch.length) batchStart = lineNo; batch.push(raw.slice(1)); lineNo += 1; if (batch.length >= 200) await flush(); continue; }
    if (raw.startsWith(' ')) { lineNo += 1; continue; }
  }
  await flush();
  await done;
  return { findings, git: commits > 0, commits };
}

/* Baseline entries keep the console build's shape, { rule, fp, file }, but matching is on rule and fingerprint only: the
   same accepted value is the same value wherever it sits, so a moved file, a copied fixture or another branch cannot
   resurrect it. The line is not part of it either, so an edit above a known finding does not bring it back. */
const key = f => f.rule + '|' + f.fp;
export const loadBaseline = p => {
  try { const j = JSON.parse(readFileSync(p, 'utf8')); return new Set((j.findings || []).map(key)); }
  catch { return null; }
};
const baselineDoc = findings => JSON.stringify({
  version: 1,
  tool: 'ingato-scan',
  generated: new Date().toISOString(),
  note: 'Findings that were already in this repository when the scan was adopted. The scan fails only on a finding whose rule and fingerprint are not listed here; the file is recorded for reading, not for matching, so a move or another branch cannot bring an accepted value back. Fingerprints only: no value is stored, and none can be recovered from one.',
  findings: findings.map(f => ({ rule: f.rule, fp: f.fp, file: f.file, ...(f.commit ? { commit: f.commit } : {}) })),
}, null, 2) + '\n';

const loadDecoys = p => {
  if (!p || !existsSync(p)) return [];
  try { const j = JSON.parse(readFileSync(p, 'utf8')); return (j.decoys || []).filter(d => d && typeof d.fingerprint === 'string').map(d => ({ label: d.label || 'unlabelled decoy', fp: d.fingerprint, planted_in: d.planted_in || '' })); }
  catch { return []; }
};
/* A decoy found where it was planted is expected; anywhere else it is a use nobody made. */
const decoyState = (f, decoys) => {
  const d = decoys.find(x => x.fp === f.fp);
  if (!d) return null;
  const planted = d.planted_in && (f.file === d.planted_in || f.file.startsWith(d.planted_in.replace(/\/$/, '') + '/'));
  return { label: d.label, expected: Boolean(planted) };
};

const mdReport = (fresh, known, scanned, decoys) => {
  let s = '## Ingato secret scan\n\n';
  s += fresh.length ? '**' + fresh.length + ' NEW finding(s)** (not in baseline). Rotate these keys, then refresh the baseline.\n\n' : 'No new findings. ' + known.length + ' known finding(s) are in the baseline.\n\n';
  if (fresh.length) {
    s += '| File | Line | Rule | Fingerprint | Commit |\n|---|---|---|---|---|\n';
    for (const f of fresh) s += '| ' + (f.file || '-') + ' | ' + (f.line || '-') + ' | ' + f.rule + ' | `' + f.fp + '` | ' + (f.commit ? f.commit.slice(0, 7) : '-') + ' |\n';
    s += '\n';
  }
  const hits = fresh.filter(f => decoyState(f, decoys) && !decoyState(f, decoys).expected);
  if (hits.length) s += '\n**' + hits.length + ' decoy hit(s)**: ' + hits.map(f => decoyState(f, decoys).label).join(', ') + '. A decoy is never valid anywhere, so this is a use nobody made.\n';
  s += '\nScanned: ' + scanned + '. Key values are never printed, saved or uploaded; fingerprints only.\n';
  return s;
};

if (import.meta.url === 'file://' + process.argv[1]) {
  const a = process.argv.slice(2), paths = [], opt = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--json') opt.json = 1;
    else if (a[i] === '--history') opt.history = 1;
    else if (a[i] === '--all-refs') opt.allRefs = 1;
    else if (a[i] === '--baseline') opt.baseline = a[++i];
    else if (a[i] === '--update-baseline') { opt.update = 1; if (a[i + 1] && !a[i + 1].startsWith('--')) opt.updatePath = a[++i]; }
    else if (a[i] === '--decoys') opt.decoys = a[++i];
    else if (a[i] === '--out') opt.out = a[++i];
    else if (a[i] === '--report') opt.report = a[++i];
    else if (a[i] === '--header') opt.header = a[++i];
    else if (a[i] === '--help' || a[i] === '-h') opt.help = 1;
    else paths.push(a[i]);
  }
  if (opt.help || !paths.length) { console.error('Usage: node scripts/scan.mjs <file|dir>... [--history [--all-refs]] [--baseline PATH] [--update-baseline [PATH]] [--decoys PATH] [--json] [--out PATH] [--report URL [--header "Name: value"]]'); process.exit(2); }

  const decoys = loadDecoys(opt.decoys || DEFAULT_DECOYS);
  const found = await scanPaths(paths, { decoys });
  let hist = { findings: [], git: false, commits: 0 };
  if (opt.history) { hist = await scanHistory(process.cwd(), { decoys, refs: opt.allRefs ? 'all' : 'head' }); if (!hist.git) console.error('note: not a git repo or git unavailable, history scan skipped'); }
  const all = [...found, ...hist.findings];
  const scanned = paths.join(', ') + (opt.history ? ' + git history (' + hist.commits + ' commits' + (opt.allRefs ? ', all refs' : '') + ')' : '');

  if (opt.update) {
    const p = opt.updatePath || opt.baseline || DEFAULT_BASELINE;
    writeFileSync(p, baselineDoc(all));
    console.error('baseline written to ' + p + ' with ' + all.length + ' finding(s) (' + scanned + ')');
    process.exit(0);
  }

  const base = loadBaseline(opt.baseline || DEFAULT_BASELINE);
  const inBaseline = f => Boolean(base && base.has(key(f)));
  const decoyHit = f => { const d = decoyState(f, decoys); return d && !d.expected ? d : null; };

  /* --out writes the whole run as one JSON file: the artifact the workflow uploads and the studio's leak page can import.
     Same rule as everything else here: a fingerprint, never a value. */
  if (opt.out) {
    const report = {
      version: 1,
      tool: 'ingato-scan',
      generated: new Date().toISOString(),
      ref: process.env.GITHUB_REF || null,
      sha: process.env.GITHUB_SHA || null,
      scanned: { paths, history: Boolean(opt.history), refs: opt.allRefs ? 'all' : 'head', commits: hist.commits },
      baseline: { path: opt.baseline || DEFAULT_BASELINE, entries: base ? base.size : 0 },
      decoys: decoys.length,
      summary: {
        findings: all.length,
        new: all.filter(f => !(base && base.has(key(f)))).length,
        decoy_hits: all.filter(f => decoyHit(f)).length,
      },
      findings: all.map(f => ({
        rule: f.rule, name: f.name, severity: f.severity, file: f.file, line: f.line, fp: f.fp,
        commit: f.commit || null,
        baselined: Boolean(base && base.has(key(f))),
        ...(decoyState(f, decoys) ? { decoy: decoyState(f, decoys) } : {}),
      })),
    };
    writeFileSync(opt.out, JSON.stringify(report, null, 2) + '\n');
    console.error('report written to ' + opt.out);
  }

  const expectedDecoy = f => { const d = decoyState(f, decoys); return Boolean(d && d.expected); };
  /* A decoy found exactly where it was planted is expected: it is reported as known, never as a failure. */
  const fresh = all.filter(f => !expectedDecoy(f) && (!inBaseline(f) || decoyHit(f)));
  const known = all.length - fresh.length;

  for (const f of fresh) {
    if (opt.json) { console.log(JSON.stringify(f)); continue; }
    const d = decoyHit(f);
    console.log((f.file || '-') + ':' + (f.line || '-') + '  ' + f.rule + '  fp ' + f.fp + (f.commit ? '  ' + f.commit.slice(0, 7) : '') + (d ? '  DECOY "' + d.label + '"' : ''));
  }
  console.error(fresh.length + ' new finding(s)' + (base ? ', ' + known + ' known (baseline)' : ' (no baseline)') + ' - scanned ' + scanned);

  /* In Actions, name each new finding as an annotation, so a red run says what it found on its own page without anyone
     needing an authenticated log download. Rule, file, line and fingerprint only. */
  if (process.env.GITHUB_ACTIONS) for (const f of fresh.slice(0, 20)) {
    const d = decoyHit(f);
    console.log('::error file=' + (f.file || 'unknown') + ',line=' + (f.line || 1) + ',title=' + f.rule + '::' + f.rule + ' ' + (f.severity || '') + ' fp ' + f.fp + (d ? ' decoy "' + d.label + '"' : ''));
  }

  if (process.env.GITHUB_STEP_SUMMARY) { try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, mdReport(fresh, all.filter(inBaseline), scanned, decoys)); } catch { /* the summary is a convenience */ } }

  if (opt.report) for (const f of fresh) {
    const h = { 'content-type': 'application/json', origin: new URL(opt.report).origin };
    if (opt.header) { const i = opt.header.indexOf(':'); h[opt.header.slice(0, i).trim()] = opt.header.slice(i + 1).trim(); }
    const r = await fetch(new URL('/api/leak/report', opt.report), { method: 'POST', headers: h, body: JSON.stringify({ fp: f.fp, rule: f.rule }) });
    console.error('report ' + f.fp + ': ' + r.status);
  }
  process.exit(fresh.length ? 1 : 0);
}
