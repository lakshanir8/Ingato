import './_no-network.mjs';
/* The findings store: list, filter, resolve, and the decoy watch that turns a hit into an alert with the time, the place
   and the label. No backend, no value kept. */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createLeakStore } from '../studio/assets/lib/leaks-store.js';
import { generateDecoy } from '../studio/assets/lib/decoy.js';
import { scanText } from '../studio/assets/lib/scan.js';
import { alertsFor, describeAlert } from '../studio/assets/lib/watch.js';

const ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const prng = seed => { let x = seed || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; }; };
const pseudo = (n, seed = 7) => { const r = prng(seed); let o = ''; for (let i = 0; i < n; i++) o += ALPHA[r() % ALPHA.length]; return o; };
const gh = seed => 'ghp_' + pseudo(36, seed);

const finding = (over = {}) => ({ rule: 'github-token', name: 'GitHub token', severity: 'high', line: 1, fp: 'aabbccdd', ...over });

describe('findings', () => {
  test('a scan adds findings and a repeat in the same place is one row with a count', () => {
    const store = createLeakStore();
    const first = store.addScan({ findings: [finding()], where: 'pasted text' });
    assert.equal(first.added, 1);
    const second = store.addScan({ findings: [finding()], where: 'pasted text' });
    assert.equal(second.added, 0);
    assert.equal(second.repeated, 1);
    const rows = store.findings({ state: 'open' });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 2);
  });

  test('the same value in two places is two rows', () => {
    const store = createLeakStore();
    store.addScan({ findings: [finding()], where: 'pasted text' });
    store.addScan({ findings: [finding()], where: 'file: .env' });
    assert.equal(store.findings({ state: 'all' }).length, 2);
  });

  test('filter by state, severity, rule and text', () => {
    const store = createLeakStore();
    store.addScan({ findings: [finding(), finding({ rule: 'jwt', name: 'JSON Web Token', severity: 'medium', fp: '11223344', line: 9 })], where: 'pasted text' });
    assert.equal(store.findings({ state: 'open' }).length, 2);
    assert.equal(store.findings({ state: 'open', severity: 'high' }).length, 1);
    assert.equal(store.findings({ state: 'open', rule: 'jwt' }).length, 1);
    assert.equal(store.findings({ state: 'open', q: '11223344' }).length, 1);
  });

  test('resolve, reopen and resolve-all move the rows and nothing is deleted', () => {
    const store = createLeakStore();
    store.addScan({ findings: [finding(), finding({ fp: '99887766' })], where: 'pasted text' });
    const rows = store.findings({ state: 'open' });
    assert.equal(store.resolve(rows[0].id), true);
    assert.equal(store.resolve(rows[0].id), false, 'resolving twice is a no-op');
    assert.equal(store.findings({ state: 'open' }).length, 1);
    assert.equal(store.findings({ state: 'resolved' }).length, 1);
    assert.equal(store.reopen(rows[0].id), true);
    assert.equal(store.findings({ state: 'open' }).length, 2);
    assert.equal(store.resolveAll(), 2);
    assert.equal(store.findings({ state: 'open' }).length, 0);
    assert.equal(store.findings({ state: 'resolved' }).length, 2);
  });

  test('stats count open, resolved and decoy hits', () => {
    const store = createLeakStore();
    store.addScan({ findings: [finding(), finding({ fp: 'dead0001', decoy: true })], where: 'pasted text' });
    const s = store.stats();
    assert.equal(s.open, 2);
    assert.equal(s.decoyHits, 1);
    assert.equal(s.resolved, 0);
    assert.equal(s.lastScan.findings, 2);
  });

  test('the store persists and reloads', () => {
    const bag = new Map();
    const storage = { getItem: k => bag.get(k) ?? null, setItem: (k, v) => bag.set(k, v) };
    const a = createLeakStore({ storage });
    a.addScan({ findings: [finding()], where: 'pasted text' });
    const b = createLeakStore({ storage });
    assert.equal(b.findings({ state: 'open' }).length, 1);
    assert.equal(b.findings({ state: 'open' })[0].fp, 'aabbccdd');
  });

  test('a corrupt store starts empty instead of throwing', () => {
    const storage = { getItem: () => 'not json', setItem: () => {} };
    const store = createLeakStore({ storage });
    assert.equal(store.findings({ state: 'all' }).length, 0);
  });
});

describe('the watch', () => {
  test('a watched decoy hit becomes an alert with the time, the place and the label', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'billing canary' });
    store.addDecoy(d);
    const res = await scanText(`KEY=${d.value}`, { decoys: store.scanDecoys() });
    const at = 1766000000000;
    const r = store.addScan({ findings: res, where: 'file: .env.staging', at });
    assert.equal(r.alerts.length, 1);
    const a = store.alerts()[0];
    assert.equal(a.decoy_label, 'billing canary');
    assert.equal(a.where, 'file: .env.staging');
    assert.equal(a.fp, d.fp);
    assert.equal(a.ts, at);
    assert.equal(a.state, 'open');
    assert.match(describeAlert(a), /billing canary/);
  });

  test('the same decoy seen twice in one place is one alert with a count', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'canary' });
    store.addDecoy(d);
    const res = await scanText(`A=${d.value}`, { decoys: store.scanDecoys() });
    store.addScan({ findings: res, where: 'pasted text', at: 1000 });
    store.addScan({ findings: res, where: 'pasted text', at: 2000 });
    const rows = store.alerts();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 2);
    assert.equal(rows[0].last_seen, 2000);
  });

  test('an unregistered decoy still raises an alert, labelled unknown', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'from another install' });
    const res = await scanText(`X=${d.value}`);
    store.addScan({ findings: res, where: 'pasted text', at: 5 });
    assert.equal(store.alerts()[0].decoy_label, 'unknown decoy');
  });

  test('a retired decoy keeps watching: its value is still not a key', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'old canary' });
    store.addDecoy(d);
    store.retireDecoy(d.id);
    const res = await scanText(`X=${d.value}`, { decoys: store.scanDecoys() });
    store.addScan({ findings: res, where: 'pasted text', at: 9 });
    assert.equal(store.alerts().length, 1);
    assert.equal(store.alerts()[0].decoy_label, 'old canary');
  });

  test('acknowledging an alert leaves the finding in place', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'canary' });
    store.addDecoy(d);
    store.addScan({ findings: await scanText(`X=${d.value}`, { decoys: store.scanDecoys() }), where: 'pasted text' });
    const a = store.alerts()[0];
    assert.equal(store.ackAlert(a.id), true);
    assert.equal(store.alerts().length, 0);
    assert.equal(store.alerts({ state: 'all' }).length, 1);
    assert.equal(store.findings({ state: 'open' }).length, 1);
  });

  test('alertsFor skips a decoy found where it was planted', () => {
    const out = alertsFor([{ rule: 'ingato-decoy', fp: 'd0d0d0d0', decoy: true, expected: true, line: 3 }], [{ label: 'x', fp: 'd0d0d0d0' }], { where: 'ci 1234567', at: 1 });
    assert.deepEqual(out, []);
  });
});

describe('a CI run report', () => {
  test('findings land with the commit as the place, and a decoy hit alerts', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'ci canary' });
    const report = {
      findings: [
        { rule: 'github-token', name: 'GitHub token', severity: 'high', file: 'src/app.js', line: 12, fp: gh(3).slice(-8), commit: 'abcdef1234567890' },
        { rule: 'ingato-decoy', name: 'Ingato decoy key', severity: 'critical', file: '.env.staging', line: 2, fp: d.fp, commit: 'abcdef1234567890', decoy: { label: 'ci canary', expected: false } },
      ],
    };
    const r = store.importReport(report, 1000);
    assert.equal(r.added, 2);
    assert.equal(store.findings({ state: 'open' }).length, 2);
    assert.equal(store.findings({ state: 'open' })[0].where, 'ci abcdef1');
    assert.equal(store.alerts().length, 1);
    assert.equal(store.alerts()[0].decoy_label, 'ci canary');
  });

  test('a decoy found where it was planted is recorded but does not alert', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'planted' });
    store.importReport({ findings: [{ rule: 'ingato-decoy', file: '.env.staging', line: 2, fp: d.fp, commit: 'aaaabbbbcccc', decoy: { label: 'planted', expected: true } }] }, 1000);
    assert.equal(store.findings({ state: 'open' }).length, 1);
    assert.equal(store.alerts().length, 0);
  });

  test('a report that is not a report is refused', () => {
    assert.throws(() => createLeakStore().importReport({ hello: 'world' }), /not a secret-scan report/);
  });

  test('exportDecoys writes the fingerprint list the workflow reads and no value', async () => {
    const store = createLeakStore();
    const d = await generateDecoy({ label: 'billing' });
    store.addDecoy({ ...d, planted_in: 'acme/.env.staging' });
    const file = store.exportDecoys();
    assert.equal(file.version, 1);
    assert.equal(file.decoys.length, 1);
    assert.equal(file.decoys[0].fingerprint, d.fp);
    assert.equal(file.decoys[0].planted_in, 'acme/.env.staging');
    assert.ok(!JSON.stringify(file).includes(d.value));
  });
});
