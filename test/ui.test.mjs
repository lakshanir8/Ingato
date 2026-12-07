import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
test('console page: no external URLs, no inline event handlers, no eval, escapes data', () => {
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(html.replace(/GPL-3\.0/g, '')), 'external URL');
  assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(html), 'inline handler'); assert.ok(!/\beval\(|new Function\(|document\.write\(/.test(html));
  assert.match(html, /const esc=/); assert.ok((html.match(/esc\(/g) || []).length > 30);
  assert.match(html, /© 2026 Lakshan I R/); assert.ok(!/claude|chatgpt|openai|anthropic|copilot/i.test(html));
});
test('every API route the page calls exists in the router', () => {
  const router = readFileSync(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
  for (const r of ['state', 'alerts', 'decoys', 'log', 'register', 'rotate', 'revoke', 'ping', 'owner', 'decoy/add', 'decoy/remove', 'leak/report', 'import', 'alerts/run', 'seed']) { assert.ok(html.includes(r) , r + ' not used in page'); assert.ok(router.includes("'" + r + "'") || router.includes(r + ':') || router.includes(r), r + ' not in router'); }
});
