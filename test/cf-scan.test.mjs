import './_no-network.mjs';
/* The Cloudflare account scan: read-only by construction, no value, no token id in the answer. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CF, ScanRefused, assertReadOnly, scanRequest, mapTokens, toCandidates, scanSummary,
} from '../studio/assets/engine/cf-scan.js';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const DAY = 864e5;
const ACCOUNT = '031a915f0c89229cace77490743ba4d4';
const token = (over = {}) => ({ id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', name: 'Pages deploy', status: 'active', ...over });

test('the scan builds one GET and nothing else', () => {
  const req = scanRequest(ACCOUNT);
  assert.equal(req.method, 'GET');
  assert.equal(req.path, `accounts/${ACCOUNT}/tokens?per_page=50`);
  assert.equal(assertReadOnly(req), true);
  assert.throws(() => assertReadOnly({ method: 'POST', path: `accounts/${ACCOUNT}/tokens` }), ScanRefused);
  assert.throws(() => assertReadOnly({ method: 'DELETE', path: `accounts/${ACCOUNT}/tokens/a1b2` }), ScanRefused);
  assert.throws(() => assertReadOnly({ method: 'GET', path: `accounts/${ACCOUNT}/tokens/a1b2` }), ScanRefused);
  assert.throws(() => scanRequest('not-an-account'), ScanRefused);
  assert.throws(() => scanRequest(''), ScanRefused);
});

test('a token list maps to rows with its expiry and a warning where the policy has to step in', () => {
  const rows = mapTokens({ result: [
    token({ expires_on: new Date(NOW + 30 * DAY).toISOString() }),
    token({ id: 'ffffffffffffffffffffffffffffffff', name: 'Never expires' }),
    token({ id: '11111111111111111111111111111111', name: 'Far away', expires_on: new Date(NOW + 400 * DAY).toISOString() }),
  ] }, { now: NOW });
  assert.equal(rows.length, 3);
  assert.equal(rows[0].expiry, 'ok');
  assert.equal(rows[0].warnings.length, 0);
  assert.equal(rows[1].expiry, 'none');
  assert.match(rows[1].warnings[0].message, /never expires/);
  assert.equal(rows[1].rotate_by, NOW + 90 * DAY);
  assert.equal(rows[2].rotate_by, NOW + 90 * DAY);
  assert.match(rows[2].warnings[0].message, /past the 90-day limit/);
  assert.equal(rows[2].days_left, 90);
});

test('a token due inside the reminder window reads as soon', () => {
  const rows = mapTokens({ result: [token({ expires_on: new Date(NOW + 5 * DAY).toISOString() })] }, { now: NOW, reminderDays: 14 });
  assert.equal(rows[0].expiry, 'soon');
});

test('nothing that could be a secret is in the summary', async () => {
  const response = { result: [token({ expires_on: new Date(NOW + 20 * DAY).toISOString() })] };
  const summary = await scanSummary(response, { now: NOW });
  const flat = JSON.stringify(summary);
  assert.ok(!flat.includes('a1b2c3d4e5f60718293a4b5c6d7e8f90'), 'the token id is not in the answer');
  assert.ok(!/"(value|secret|token)"\s*:/.test(flat), 'no value field is in the answer');
  assert.equal(summary.total, 1);
  assert.equal(summary.fresh, 1);
  assert.match(summary.rows[0].fingerprint, /^[0-9a-f]{8}$/);
});

test('a second scan finds the same fingerprints, so nothing is imported twice', async () => {
  const response = { result: [token({ expires_on: new Date(NOW + 20 * DAY).toISOString() })] };
  const first = await scanSummary(response, { now: NOW });
  const existing = [{ fp: first.rows[0].fingerprint, label: 'Pages deploy' }];
  const second = await scanSummary(response, { now: NOW + DAY, existing });
  assert.equal(second.fresh, 0);
  assert.equal(second.known, 1);
  assert.equal(second.rows[0].known, true);
});

test('different tokens get different fingerprints, and the fingerprint is stable', async () => {
  const a = await toCandidates(mapTokens({ result: [token()] }, { now: NOW }));
  const b = await toCandidates(mapTokens({ result: [token()] }, { now: NOW + 30 * DAY }));
  const c = await toCandidates(mapTokens({ result: [token({ id: 'ffffffffffffffffffffffffffffffff' })] }, { now: NOW }));
  assert.equal(a[0].fingerprint, b[0].fingerprint);
  assert.notEqual(a[0].fingerprint, c[0].fingerprint);
  assert.equal(a[0].fingerprint.length, 8);
});

test('the scan rows feed the import preview without a value and with a fixed site', async () => {
  const { preview } = await import('../studio/assets/engine/import.js');
  const summary = await scanSummary({ result: [token({ expires_on: new Date(NOW + 20 * DAY).toISOString() })] }, { now: NOW });
  const report = preview(JSON.stringify(summary.rows.map(r => ({
    site: r.site, label: r.label, rotate_by: new Date(r.rotate_by).toISOString(), fingerprint: r.fingerprint,
  }))), { now: NOW });
  assert.equal(report.ok, true);
  assert.equal(report.create[0].site, 'cloudflare.com');
});

test('a response that is not a token list is refused', () => {
  assert.throws(() => mapTokens({ nope: true }, { now: NOW }), ScanRefused);
});
