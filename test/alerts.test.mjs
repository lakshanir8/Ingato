import './_no-network.mjs';
/* Alerts that leave the page. These tests hold the promises the build makes:
   nothing sends by default, a switch without a destination stays off, an alert names a key by
   label and fingerprint only, retries back off, and one broken key cannot flood the inbox. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LIMITS, defaultSettings, validateSettings, armedChannels, buildAlert, assertNoSecret, AlertRefused,
  alertText, dueAlerts, deliver, shouldRetry, requestFor, runAlerts, dayKey,
} from '../studio/assets/engine/alerts.js';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const DAY = 864e5;
const key = (over = {}) => ({ fp: '3f9a1c2d', label: 'Pages deploy token', site: 'app.example.com', rotate_by: NOW + 3 * DAY, ...over });

function memStore() {
  const entries = [], sent = new Map();
  return {
    entries,
    async sentToday(day) { return sent.get(day) || 0; },
    async lastSent() { return 0; },
    async record(e) { entries.push(e); sent.set(dayKey(e.at), (sent.get(dayKey(e.at)) || 0) + (e.ok ? 1 : 0)); },
    async markSent() {},
  };
}
const okFetch = (calls = []) => async (url, init) => { calls.push({ url, init }); return new Response('ok', { status: 200 }); };
const on = () => ({ ...defaultSettings(), webhook: { on: true, url: 'https://hooks.example.com/ingato' } });

test('every channel is off and empty until a destination is set', () => {
  const s = defaultSettings();
  assert.deepEqual(armedChannels(s), []);
  assert.equal(s.webhook.on, false);
  assert.equal(s.email.on, false);
  assert.equal(s.chat.on, false);
  assert.equal(s.cap, LIMITS.maxPerDay);
});

test('a switch with no destination is turned back off and reported', () => {
  const { settings, errors } = validateSettings({ webhook: { on: true, url: '' } });
  assert.equal(settings.webhook.on, false);
  assert.equal(armedChannels(settings).length, 0);
  assert.match(errors[0].message, /stays off/);
  assert.ok(errors[0].fix);
});

test('http, a malformed address and a bad cap are refused or corrected', () => {
  assert.ok(validateSettings({ webhook: { on: true, url: 'http://hooks.example.com/x' } }).errors.some(e => /https/.test(e.message)));
  assert.ok(validateSettings({ email: { on: true, address: 'not-an-address' } }).errors.some(e => /email address/.test(e.message)));
  assert.equal(validateSettings({ cap: 0 }).settings.cap, 1);
  assert.equal(validateSettings({ cap: 10000 }).settings.cap, 200);
  assert.equal(validateSettings({ cap: 7 }).settings.cap, 7);
});

test('an alert carries the label and the 8-character fingerprint, and nothing else', () => {
  const p = buildAlert(key(), 'due_soon', NOW);
  assert.deepEqual(p.subject, { label: 'Pages deploy token', fp: '3f9a1c2d', site: 'app.example.com' });
  assert.equal(p.kind, 'due_soon');
  assert.ok(!/value|secret|token_value/i.test(JSON.stringify(p)));
  const text = alertText(p);
  assert.match(text, /Pages deploy token/);
  assert.match(text, /3f9a1c2d/);
});

test('a full digest, a missing label and a secret field are refused rather than sent', () => {
  assert.throws(() => buildAlert(key({ fp: 'a'.repeat(64) }), 'overdue', NOW), AlertRefused);
  assert.throws(() => buildAlert(key({ label: '' }), 'overdue', NOW), AlertRefused);
  assert.throws(() => buildAlert(key({ label: 'b'.repeat(64) }), 'overdue', NOW), AlertRefused);
  assert.throws(() => buildAlert(key(), 'whenever', NOW), AlertRefused);
  assert.throws(() => assertNoSecret({ key: { value: 'x' } }), /secret field/);
  assert.throws(() => assertNoSecret({ nested: [{ note: 'c'.repeat(64) }] }), /full digest/);
});

test('due alerts are overdue and due-soon only, worst first', () => {
  const keys = [
    key({ fp: 'aaaaaaaa', rotate_by: NOW + 10 * DAY }),
    key({ fp: 'bbbbbbbb', rotate_by: NOW - 2 * DAY }),
    key({ fp: 'cccccccc', rotate_by: NOW + 2 * DAY }),
    key({ fp: 'dddddddd', rotate_by: NOW + 2 * DAY, revoked_at: NOW }),
    key({ fp: 'eeeeeeee', rotate_by: 0 }),
    key({ fp: 'zzzzzzzz', rotate_by: NOW + 1 * DAY }),
  ];
  const due = dueAlerts(keys, NOW, { reminderDays: 14 });
  assert.deepEqual(due.map(d => d.key.fp), ['bbbbbbbb', 'cccccccc', 'aaaaaaaa']);
  assert.equal(due[0].kind, 'overdue');
  assert.equal(due[1].kind, 'due_soon');
});

test('retry policy: network, 429 and 5xx retry; other 4xx do not', () => {
  assert.equal(shouldRetry(0), true);
  assert.equal(shouldRetry(429), true);
  assert.equal(shouldRetry(503), true);
  assert.equal(shouldRetry(400), false);
  assert.equal(shouldRetry(401), false);
  assert.equal(shouldRetry(404), false);
});

test('a 500 is retried with backoff, and the second try can win', async () => {
  const sleeps = [], calls = [];
  let n = 0;
  const f = async (url, init) => { calls.push({ url, init }); n++; return new Response('no', { status: n === 1 ? 500 : 200 }); };
  const res = await deliver('webhook', on(), buildAlert(key(), 'overdue', NOW), { fetch: f, sleep: async ms => sleeps.push(ms), now: () => NOW });
  assert.equal(res.ok, true);
  assert.equal(res.attempts, 2);
  assert.deepEqual(sleeps, [LIMITS.backoffMs[0]]);
});

test('a 400 is not retried; a 429 waits for Retry-After', async () => {
  let calls = 0;
  const f400 = async () => { calls++; return new Response('bad', { status: 400 }); };
  const r1 = await deliver('webhook', on(), buildAlert(key(), 'overdue', NOW), { fetch: f400, sleep: async () => {}, now: () => NOW });
  assert.equal(r1.ok, false);
  assert.equal(r1.attempts, 1);
  assert.equal(calls, 1);

  const sleeps = [];
  const f429 = async () => new Response('slow down', { status: 429, headers: { 'retry-after': '2' } });
  const r2 = await deliver('webhook', on(), buildAlert(key(), 'overdue', NOW), { fetch: f429, sleep: async ms => sleeps.push(ms), now: () => NOW });
  assert.equal(r2.ok, false);
  assert.equal(r2.attempts, LIMITS.attempts);
  assert.deepEqual(sleeps, [2000, 2000]);
});

test('email without a provider key is reported unarmed and never fetched', async () => {
  const calls = [];
  const s = { ...defaultSettings(), email: { ...defaultSettings().email, on: true, address: 'me@example.com' } };
  const req = requestFor('email', s, buildAlert(key(), 'overdue', NOW), {});
  assert.equal(req.missingKey, true);
  const res = await deliver('email', s, buildAlert(key(), 'overdue', NOW), { fetch: okFetch(calls), env: {}, now: () => NOW });
  assert.equal(res.unarmed, true);
  assert.equal(calls.length, 0);
  const withKey = await deliver('email', s, buildAlert(key(), 'overdue', NOW), { fetch: okFetch(calls), env: { ALERTS_EMAIL_KEY: 'k' }, now: () => NOW });
  assert.equal(withKey.ok, true);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
});

test('nothing is sent without an explicit allowSend, even with every channel armed', async () => {
  const calls = [];
  const report = await runAlerts({ keys: [key()], settings: on(), store: memStore(), now: NOW, fetch: okFetch(calls), allowSend: false });
  assert.equal(report.allowed, false);
  assert.equal(calls.length, 0);
  assert.match(report.reason, /off until/);
});

test('with no armed channel the run says so and sends nothing', async () => {
  const calls = [];
  const report = await runAlerts({ keys: [key()], settings: defaultSettings(), store: memStore(), now: NOW, fetch: okFetch(calls), allowSend: true });
  assert.equal(report.allowed, false);
  assert.equal(calls.length, 0);
  assert.match(report.reason, /no channel has a destination/);
});

test('the daily cap stops a flood and reports what was trimmed', async () => {
  const calls = [];
  const s = { ...on(), cap: 2 };
  const keys = [key({ fp: 'aaaaaaaa' }), key({ fp: 'bbbbbbbb' }), key({ fp: 'cccccccc' })];
  const report = await runAlerts({ keys, settings: s, store: memStore(), now: NOW, fetch: okFetch(calls), allowSend: true });
  assert.equal(report.sent.length, 2);
  assert.equal(report.capped, 1);
  assert.equal(calls.length, 2);
});

test('a key alerted inside the gap window is skipped, not re-sent', async () => {
  const calls = [];
  const store = { async sentToday() { return 0; }, async lastSent() { return NOW - 3600e3; }, async record() {} };
  const report = await runAlerts({ keys: [key()], settings: on(), store, now: NOW, fetch: okFetch(calls), allowSend: true });
  assert.equal(calls.length, 0);
  assert.equal(report.skipped.length, 1);
  assert.match(report.skipped[0].reason, /already alerted/);
});

test('a run records every attempt and marks the key as alerted', async () => {
  const store = memStore();
  const marks = [];
  store.markSent = async (fp, kind, ts) => marks.push([fp, kind, ts]);
  const report = await runAlerts({ keys: [key()], settings: on(), store, now: NOW, fetch: okFetch(), allowSend: true });
  assert.equal(report.sent.length, 1);
  assert.equal(store.entries.length, 1);
  assert.equal(store.entries[0].fp, '3f9a1c2d');
  assert.equal(store.entries[0].channel, 'webhook');
  assert.deepEqual(marks, [['3f9a1c2d', 'due_soon', NOW]]);
});

test('an invalid setting stops the whole run before any fetch', async () => {
  const calls = [];
  const s = { ...on(), chat: { on: true, url: 'http://not-https.example.com/x' } };
  const report = await runAlerts({ keys: [key()], settings: s, store: memStore(), now: NOW, fetch: okFetch(calls), allowSend: true });
  assert.equal(report.allowed, false);
  assert.equal(calls.length, 0);
  assert.match(report.reason, /settings are not valid/);
});
