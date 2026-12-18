/* Config validation, the fingerprint, and the log guard that stops a key value being written. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readConfig } from '../src/config.mjs';
import { fingerprint } from '../src/fingerprint.mjs';
import { makeLog } from '../src/log.mjs';

const ACCOUNT = 'a'.repeat(32);
const good = { INGATO_URL: 'https://ingato.pages.dev', INGATO_ROTATION_TOKEN: 't'.repeat(40), SITES: JSON.stringify([{ site: 'shop.example', provider: 'cloudflare', account_id: ACCOUNT }]) };

test('a complete configuration reads back as it was written', () => {
  const c = readConfig(good);
  assert.deepEqual(c.problems, []);
  assert.equal(c.ingatoUrl, 'https://ingato.pages.dev');
  assert.equal(c.leadDays, 14);
  assert.equal(c.overlapHours, 24);
  assert.equal(c.orphanGraceHours, 24);
  assert.deepEqual(c.sites, [{ site: 'shop.example', target: { provider: 'cloudflare', accountId: ACCOUNT } }]);
});

test('a trailing slash and a github installation both survive', () => {
  const c = readConfig({ ...good, INGATO_URL: 'https://ingato.example/', SITES: JSON.stringify([{ site: 'api.example', provider: 'github', installation_id: '777' }]) });
  assert.deepEqual(c.problems, []);
  assert.equal(c.ingatoUrl, 'https://ingato.example');
  assert.deepEqual(c.sites[0].target, { provider: 'github', installationId: '777' });
});

test('what is wrong is said in words a person can act on', () => {
  const c = readConfig({ INGATO_URL: 'http://insecure.example', SITES: '[]' });
  assert.equal(c.problems.length, 3);
  assert.ok(c.problems.some(p => /https origin/.test(p)));
  assert.ok(c.problems.some(p => /INGATO_ROTATION_TOKEN/.test(p)));
  assert.ok(c.problems.some(p => /at least one site/.test(p)));
});

test('bad sites are refused one by one, and a duplicate is caught', () => {
  const c = readConfig({ ...good, SITES: JSON.stringify([
    { site: 'shop.example', provider: 'cloudflare', account_id: ACCOUNT },
    { site: 'shop.example', provider: 'cloudflare', account_id: ACCOUNT },
    { site: 'Bad Site', provider: 'cloudflare', account_id: ACCOUNT },
    { site: 'other.example', provider: 'nowhere', account_id: ACCOUNT },
    { site: 'third.example', provider: 'cloudflare', account_id: 'short' },
  ]) });
  assert.equal(c.sites.length, 1);
  assert.ok(c.problems.some(p => /twice/.test(p)));
  assert.ok(c.problems.some(p => /not hostname-shaped/.test(p)));
  assert.ok(c.problems.some(p => /provider must be one of/.test(p)));
  assert.ok(c.problems.some(p => /account_id must be 32 lowercase hex/.test(p)));
});

test('the overlap and the lead can never exceed the register\'s own policy', () => {
  const c = readConfig({ ...good, OVERLAP_HOURS: '73', LEAD_DAYS: '120' });
  assert.ok(c.problems.some(p => /OVERLAP_HOURS/.test(p)));
  assert.ok(c.problems.some(p => /LEAD_DAYS/.test(p)));
  assert.equal(c.overlapHours, 24, 'a refused value falls back rather than becoming 73');
  assert.equal(c.leadDays, 14);
});

test('the fingerprint is sha256(value)[0:8], the same eight characters Ingato keeps', async () => {
  const value = 'a-real-looking-token-value-0123456789';
  assert.equal(await fingerprint(value), createHash('sha256').update(value).digest('hex').slice(0, 8));
  assert.match(await fingerprint(value), /^[0-9a-f]{8}$/);
  await assert.rejects(fingerprint('short'), /shorter than 20/);
  await assert.rejects(fingerprint(undefined), /shorter than 20/);
});

test('the log drops any line that looks like it carries a secret', () => {
  const lines = [];
  const log = makeLog({ log: l => lines.push(l) }, () => '2026-12-18T00:00:00.000Z');
  log.info('rotated', { site: 'shop.example', fp: 'a1b2c3d4' });
  log.info('oops', { value: 'a-token-value-that-is-long-enough-to-look-real-0123456789' });
  log.error('oops', { header: 'Bearer abcdefghijklmnop' });
  log.warn('pem', { key: '-----BEGIN PRIVATE KEY-----' });
  assert.equal(lines.length, 4);
  assert.match(lines[0], /a1b2c3d4/, 'a fingerprint is logged');
  for (const l of lines.slice(1)) { assert.match(l, /log-refused/); assert.ok(!l.includes('long-enough')); assert.ok(!l.includes('abcdefghijklmnop')); assert.ok(!l.includes('PRIVATE KEY')); }
});
