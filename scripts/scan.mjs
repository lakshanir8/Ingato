#!/usr/bin/env node
/* Ingato scanner CLI. Reads files or folders on THIS machine, finds key-like strings, and prints only: rule, file, line, 8-hex fingerprint.
   The key text is never printed, saved or sent. Optional: --report sends rule + fingerprint (no file path, no key) to your own Ingato.

   Baseline: a JSON file of known findings (rule + fingerprint + file). With a baseline loaded, only NEW findings are printed and
   counted, so known/accepted findings stop alerting. Create or refresh it with --update-baseline.

   History: --history also scans the full git history of the current repo (git log --all -p). History findings are listed as
   file "git-history" and de-duplicated per rule and fingerprint.

   Usage: node scripts/scan.mjs <file|dir>... [--history] [--baseline PATH] [--update-baseline [PATH]] [--json]
          [--report https://your-ingato --header "Authorization: Basic ..."]
   Exit code: 1 when new findings exist, 0 when clean or every finding is in the baseline, 2 on usage error.
   When GITHUB_STEP_SUMMARY is set (GitHub Actions), a markdown report is appended to the job summary. */
import { readdirSync, readFileSync, statSync, existsSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { scanText } from '../lib/scan.js';

const SKIP = new Set(['node_modules', '.git', 'dist', 'build']);
const DEFAULT_BASELINE = '.ingato-baseline.json';

export function walk(p, out = []) {
  let st; try { st = statSync(p); } catch { return out; }
  if (st.isDirectory()) { for (const n of readdirSync(p)) if (!SKIP.has(n)) walk(join(p, n), out); } else if (st.size <= 1048576) out.push(p);
  return out;
}

export async function scanPaths(paths) {
  const res = [];
  for (const f of paths.flatMap(p => walk(p))) { let t; try { t = readFileSync(f, 'utf8'); } catch { continue; } if (t.includes('\u0000')) continue; for (const h of await scanText(t)) res.push({ file: f, ...h }); }
  return res;
}

/* Scan the whole git history of the repo at cwd. Returns findings with file 'git-history', de-duplicated per rule + fingerprint. */
export async function scanHistory(cwd = process.cwd()) {
  let log;
  try { log = execFileSync('git', ['log', '--all', '--no-color', '--no-merges', '-p'], { cwd, maxBuffer: 512 * 1024 * 1024, encoding: 'utf8' }); }
  catch { return { findings: [], git: false }; }
  const seen = new Set(), findings = [];
  for (const h of await scanText(log)) {
    const id = h.rule + '|' + h.fp;
    if (!seen.has(id)) { seen.add(id); findings.push({ file: 'git-history', rule: h.rule, line: 0, fp: h.fp }); }
  }
  return { findings, git: true };
}

const key = f => f.rule + '|' + f.fp + '|' + f.file;
export const loadBaseline = p => {
  try { const j = JSON.parse(readFileSync(p, 'utf8')); return new Set((j.findings || []).map(key)); }
  catch { return null; }
};
const baselineDoc = findings => JSON.stringify({ version: 1, tool: 'ingato-scan', generated: new Date().toISOString(), findings: findings.map(f => ({ rule: f.rule, fp: f.fp, file: f.file })) }, null, 2) + '\n';

const mdReport = (fresh, known, scanned) => {
  let s = '## Ingato secret scan\n\n';
  s += fresh.length ? '**' + fresh.length + ' NEW finding(s)** (not in baseline). Rotate these keys, then refresh the baseline.\n\n' : 'No new findings. ' + known.length + ' known finding(s) are in the baseline.\n\n';
  if (fresh.length) {
    s += '| File | Line | Rule | Fingerprint |\n|---|---|---|---|\n';
    for (const f of fresh) s += '| ' + f.file + ' | ' + (f.line || '-') + ' | ' + f.rule + ' | `' + f.fp + '` |\n';
    s += '\n';
  }
  s += 'Scanned: ' + scanned + '. Key values are never printed, saved or uploaded; fingerprints only.\n';
  return s;
};

if (import.meta.url === 'file://' + process.argv[1]) {
  const a = process.argv.slice(2), paths = [], opt = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--json') opt.json = 1;
    else if (a[i] === '--history') opt.history = 1;
    else if (a[i] === '--baseline') opt.baseline = a[++i];
    else if (a[i] === '--update-baseline') { opt.update = 1; if (a[i + 1] && !a[i + 1].startsWith('--')) opt.updatePath = a[++i]; }
    else if (a[i] === '--report') opt.report = a[++i];
    else if (a[i] === '--header') opt.header = a[++i];
    else paths.push(a[i]);
  }
  if (!paths.length) { console.error('Usage: node scripts/scan.mjs <file|dir>... [--history] [--baseline PATH] [--update-baseline [PATH]] [--json] [--report URL [--header "Name: value"]]'); process.exit(2); }

  const found = await scanPaths(paths);
  let hist = { findings: [], git: false };
  if (opt.history) { hist = await scanHistory(); if (!hist.git) console.error('note: not a git repo or git unavailable, history scan skipped'); }
  const all = [...found, ...hist.findings];
  const scanned = paths.join(', ') + (opt.history ? ' + git history' : '');

  if (opt.update) {
    const p = opt.updatePath || opt.baseline || DEFAULT_BASELINE;
    writeFileSync(p, baselineDoc(all));
    console.error('baseline written to ' + p + ' with ' + all.length + ' finding(s) (' + scanned + ')');
    process.exit(0);
  }

  const base = loadBaseline(opt.baseline || DEFAULT_BASELINE);
  const fresh = base ? all.filter(f => !base.has(key(f))) : all;
  const known = base ? all.length - fresh.length : 0;

  for (const f of fresh) console.log(opt.json ? JSON.stringify(f) : f.file + ':' + (f.line || '-') + '  ' + f.rule + '  fp ' + f.fp);
  console.error(fresh.length + ' new finding(s)' + (base ? ', ' + known + ' known (baseline)' : ' (no baseline)') + ' - scanned ' + scanned);

  if (process.env.GITHUB_STEP_SUMMARY) { try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, mdReport(fresh, base ? all.filter(f => base.has(key(f))) : [], scanned)); } catch {} }

  if (opt.report) for (const f of fresh) { const h = { 'content-type': 'application/json', origin: new URL(opt.report).origin }; if (opt.header) { const i = opt.header.indexOf(':'); h[opt.header.slice(0, i).trim()] = opt.header.slice(i + 1).trim(); } const r = await fetch(new URL('/api/leak/report', opt.report), { method: 'POST', headers: h, body: JSON.stringify({ fp: f.fp, rule: f.rule }) }); console.error('report ' + f.fp + ': ' + r.status); }
  process.exit(fresh.length ? 1 : 0);
}
