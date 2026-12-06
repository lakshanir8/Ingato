#!/usr/bin/env node
/* Ask Ingato whether a key fingerprint is still allowed. For cron jobs and deploy scripts. Node 22, no packages.
   node scripts/ingato-ping.mjs --url https://ingato.example.com --fp a1b2c3d4 [--token-file /path/token]
   The token comes from --token-file or the INGATO_PING_TOKEN environment variable (never put it on the command line).
   Exit codes: 0 key is active, 3 key still works but is being retired (message on stderr), 1 key is not allowed, 2 could not ask (network, bad token, rate limit). */
import { readFileSync } from 'node:fs';
const a = process.argv.slice(2), opt = n => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : undefined; };
const url = opt('url'), fp = opt('fp'), tf = opt('token-file'), token = tf ? readFileSync(tf, 'utf8').trim() : process.env.INGATO_PING_TOKEN;
if (!url || !fp || !token || a.includes('--help')) { console.error('Usage: ingato-ping.mjs --url URL --fp 8HEX [--token-file FILE]   (or set INGATO_PING_TOKEN)'); process.exit(2); }
try {
  const r = await fetch(new URL('/api/ping', url), { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ fp }), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) { console.error('rate limited: ' + (j.error || '')); process.exit(2); }
  if (!r.ok) { console.error('error ' + r.status + ': ' + (j.error || '')); process.exit(2); }
  if (!j.ok) { console.log('DENIED ' + fp + ' (' + j.status + ')'); process.exit(1); }
  if (j.status === 'retiring') { console.error('WARNING ' + j.warning); console.log('OK-RETIRING ' + fp); process.exit(3); }
  console.log('OK ' + fp + ' (' + j.site + ')'); process.exit(0);
} catch (e) { console.error('could not reach Ingato: ' + (e.name || 'error')); process.exit(2); }
