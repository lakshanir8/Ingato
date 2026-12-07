#!/usr/bin/env node
/* Prints the 8-hex fingerprint of a key read from standard input (so it never lands in shell history). Nothing is stored or sent.
   Example: printf '%s' "$KEY" | node scripts/fingerprint.mjs */
import { fingerprint } from '../lib/scan.js';
let t = ''; for await (const c of process.stdin) t += c; t = t.replace(/\r?\n$/, '');
if (!t) { console.error('Pipe the key on standard input.'); process.exit(2); }
console.log(await fingerprint(t));
