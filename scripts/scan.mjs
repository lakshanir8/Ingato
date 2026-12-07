#!/usr/bin/env node
/* Ingato scanner CLI. Reads files or folders on THIS machine, finds key-like strings, and prints only: rule, file, line, 8-hex fingerprint.
   The key text is never printed, saved or sent. Optional: --report sends rule + fingerprint (no file path, no key) to your own Ingato.
   Usage: node scripts/scan.mjs <file|dir>... [--report https://your-ingato --header "Authorization: Basic ..."] [--json] */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { scanText } from '../lib/scan.js';
const SKIP = new Set(['node_modules', '.git', 'dist', 'build']);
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
if (import.meta.url === 'file://' + process.argv[1]) {
  const a = process.argv.slice(2), paths = [], opt = {};
  for (let i = 0; i < a.length; i++) { if (a[i] === '--json') opt.json = 1; else if (a[i] === '--report') opt.report = a[++i]; else if (a[i] === '--header') opt.header = a[++i]; else paths.push(a[i]); }
  if (!paths.length) { console.error('Usage: node scripts/scan.mjs <file|dir>... [--json] [--report URL [--header "Name: value"]]'); process.exit(2); }
  const found = await scanPaths(paths);
  for (const f of found) console.log(opt.json ? JSON.stringify(f) : f.file + ':' + f.line + '  ' + f.rule + '  fp ' + f.fp);
  console.error(found.length + ' finding(s)');
  if (opt.report) for (const f of found) { const h = { 'content-type': 'application/json', origin: new URL(opt.report).origin }; if (opt.header) { const i = opt.header.indexOf(':'); h[opt.header.slice(0, i).trim()] = opt.header.slice(i + 1).trim(); } const r = await fetch(new URL('/api/leak/report', opt.report), { method: 'POST', headers: h, body: JSON.stringify({ fp: f.fp, rule: f.rule }) }); console.error('report ' + f.fp + ': ' + r.status); }
  process.exit(found.length ? 1 : 0);
}
