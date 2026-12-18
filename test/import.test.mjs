import './_no-network.mjs';
/* Import: a dry run that says exactly what will be created, duplicates found by fingerprint, and
   no key value anywhere — a file carrying one is refused whole. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  detectFormat, parseCsv, parseJson, recordsFrom, parseRotateBy, normaliseRecord, preview, commit,
  CSV_TEMPLATE, JSON_TEMPLATE,
} from '../studio/assets/engine/import.js';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

test('the format is read from the file when it is not given', () => {
  assert.equal(detectFormat('site,label\nx,y'), 'csv');
  assert.equal(detectFormat('  [{"site":"x"}]'), 'json');
  assert.equal(detectFormat('{"keys":[]}'), 'json');
  assert.equal(detectFormat('x', 'json'), 'json');
});

test('CSV: quotes, doubled quotes, commas inside fields, CRLF and a BOM', () => {
  const text = '\uFEFFsite,label,note\r\n"app.example.com","Pages, deploy","he said ""go"""\r\nb.example.com,Worker,\r\n';
  const rows = parseCsv(text);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1].cells, ['app.example.com', 'Pages, deploy', 'he said "go"']);
  assert.equal(rows[2].cells[1], 'Worker');
});

test('JSON: an array, a keys list, or a register envelope', () => {
  assert.equal(parseJson('[{"site":"a"}]').length, 1);
  assert.equal(parseJson('{"keys":[{"site":"a"},{"site":"b"}]}').length, 2);
  assert.equal(parseJson('{"register":{"keys":[{"site":"a"}]}}').length, 1);
  assert.throws(() => parseJson('{"nothing":true}'), /no list of keys/);
});

test('a file with a value column is refused whole, and says which column', () => {
  const report = preview('site,label,rotate_by,fingerprint,value\napp.example.com,Deploy,2027-01-31,3f9a1c2d,cf_supersecret\n', { now: NOW });
  assert.equal(report.ok, false);
  assert.equal(report.refused.reason, 'secret column');
  assert.match(report.refused.message, /"value"/);
  assert.match(report.refused.fix, /fingerprint only/);
  assert.equal(report.create.length, 0);
});

test('the CSV template imports cleanly and the JSON template matches it', () => {
  const a = preview(CSV_TEMPLATE, { now: NOW });
  assert.equal(a.ok, true);
  assert.equal(a.counts.create, 2);
  assert.deepEqual(a.create.map(r => r.fp), ['3f9a1c2d', '7b2e4d10']);
  const b = preview(JSON_TEMPLATE, { now: NOW });
  assert.equal(b.ok, true);
  assert.equal(b.counts.create, 1);
});

test('a 64-character digest is shortened to 8 and never appears in the answer', () => {
  const full = 'ab'.repeat(32);
  const report = preview(`[{"site":"a.example.com","label":"L","rotate_by":"2027-01-31","fingerprint":"${full}"}]`, { now: NOW });
  assert.equal(report.create.length, 1);
  assert.equal(report.create[0].fp, 'abababab');
  assert.ok(!JSON.stringify(report).includes(full));
});

test('duplicates are found against the register and inside the file', () => {
  const existing = [{ fp: '3f9a1c2d', label: 'old', site: 'app.example.com' }];
  const csv = 'site,label,rotate_by,fingerprint\n'
    + 'app.example.com,Again,2027-01-31,3f9a1c2d\n'
    + 'b.example.com,New,2027-01-31,7b2e4d10\n'
    + 'c.example.com,New again,2027-01-31,7b2e4d10\n';
  const report = preview(csv, { existing, now: NOW });
  assert.equal(report.counts.create, 1);
  assert.equal(report.counts.duplicate, 2);
  assert.match(report.duplicates[0].reason, /already in the register/);
  assert.match(report.duplicates[1].reason, /repeats line 3/);
});

test('each bad row is reported with its line, its field and a fix', () => {
  const csv = 'site,label,rotate_by,fingerprint\n'
    + ',No site,2027-01-31,3f9a1c2d\n'
    + 'a.example.com,,2027-01-31,3f9a1c2d\n'
    + 'a.example.com,No date,,3f9a1c2d\n'
    + 'a.example.com,Past,2020-01-01,3f9a1c2d\n'
    + 'a.example.com,Too far,2030-01-01,3f9a1c2d\n'
    + 'a.example.com,Bad fp,2027-01-31,nothex!!\n'
    + 'a.example.com,Short fp,2027-01-31,abc\n';
  const report = preview(csv, { now: NOW });
  assert.equal(report.ok, false);
  assert.equal(report.errors.length, 7);
  const byLine = Object.fromEntries(report.errors.map(e => [e.line, e]));
  assert.equal(byLine[2].field, 'site');
  assert.equal(byLine[3].field, 'label');
  assert.equal(byLine[4].field, 'rotate_by');
  assert.equal(byLine[5].field, 'rotate_by');
  assert.match(byLine[5].fix, /rotate the key first/);
  assert.equal(byLine[6].field, 'rotate_by');
  assert.match(byLine[6].fix, new RegExp(iso(NOW + 90 * DAY)));
  assert.equal(byLine[7].field, 'fingerprint');
  assert.match(byLine[7].fix, /hex/);
  assert.equal(byLine[8].field, 'fingerprint');
  for (const e of report.errors) assert.ok(e.fix && e.message, 'every error carries a message and a fix');
});

test('a date is accepted as YYYY-MM-DD or as epoch milliseconds', () => {
  assert.equal(parseRotateBy('2027-01-31', { now: NOW }).value, Date.parse('2027-01-31T00:00:00Z') + DAY - 1);
  assert.equal(parseRotateBy(String(NOW + 10 * DAY), { now: NOW }).value, NOW + 10 * DAY);
  assert.equal(parseRotateBy('31/01/2027', { now: NOW }).ok, false);
});

test('the 90-day rule is the register policy, not a new one', () => {
  const row = { site: 'a.example.com', label: 'L', rotate_by: iso(NOW + 89 * DAY), fingerprint: '3f9a1c2d' };
  assert.equal(normaliseRecord(row, { line: 2, now: NOW, policy: { maxAgeDays: 90 } }).ok, true);
  const far = { ...row, rotate_by: iso(NOW + 91 * DAY) };
  assert.equal(normaliseRecord(far, { line: 2, now: NOW, policy: { maxAgeDays: 90 } }).ok, false);
});

test('unused columns are ignored with a warning, not an error', () => {
  const report = preview('site,label,rotate_by,fingerprint,owner\na.example.com,L,2027-01-31,3f9a1c2d,me\n', { now: NOW });
  assert.equal(report.ok, true);
  assert.equal(report.counts.create, 1);
  assert.match(report.warnings[0].message, /"owner"/);
});

test('commit writes only the create rows and re-checks each fingerprint', async () => {
  const report = preview('site,label,rotate_by,fingerprint\na.example.com,One,2027-01-31,3f9a1c2d\nb.example.com,Two,2027-01-31,7b2e4d10\n', { now: NOW });
  const written = [];
  const known = new Set(['7b2e4d10']);           /* added in another tab after the preview */
  const out = await commit(report, {
    has: async fp => known.has(fp),
    add: async rec => { written.push(rec); return { ok: true }; },
  });
  assert.equal(out.created.length, 1);
  assert.equal(out.skipped.length, 1);
  assert.equal(written.length, 1);
  assert.equal(written[0].fp, '3f9a1c2d');
  assert.ok(!('value' in written[0]));
});

test('commit refuses a preview that is not ok, and reports a register that says no', async () => {
  const bad = preview('site,label\nx,y', { now: NOW });
  const out = await commit(bad, { add: async () => ({ ok: true }) });
  assert.equal(out.created.length, 0);
  assert.match(out.failed[0].error, /nothing to commit/);

  const good = preview(CSV_TEMPLATE, { now: NOW });
  const out2 = await commit(good, { has: async () => false, add: async () => ({ ok: false, error: 'one live key per site' }) });
  assert.equal(out2.failed.length, 2);
  assert.match(out2.failed[0].error, /one live key/);
});

test('an empty file is an honest empty preview, not a crash', () => {
  const report = preview('', { now: NOW });
  assert.equal(report.ok, false);
  assert.equal(report.counts.rows, 0);
  assert.equal(report.create.length, 0);
});
