import './_no-network.mjs';
/* Ingato Studio register: the rules, the clock, the chain, and the four proofs the owner will check.
   Runs on SQLite always, and on Postgres and MySQL when PGK_TEST_PG / PGK_TEST_MYSQL are set. */
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteAdapter } from '../adapters/sqlite.mjs';
import * as S from '../studio/functions/_lib/store.js';
import { POLICY, describe as timeOf, lifecycle } from '../studio/functions/_lib/policy.js';
import { verifyParts } from '../studio/functions/_lib/chain.js';

const DAY = 864e5, H = 36e5, T0 = Date.parse('2026-12-18T00:00:00Z');
const rej = async (p, status, re) => assert.rejects(p, e => e.status === status && (!re || re.test(e.message)));

const BACKENDS = [['sqlite', async () => sqliteAdapter(':memory:')]];
if (process.env.PGK_TEST_PG) BACKENDS.push(['postgres', async () => (await import('../adapters/postgres.mjs')).postgresAdapter(process.env.PGK_TEST_PG)]);
if (process.env.PGK_TEST_MYSQL) BACKENDS.push(['mysql', async () => (await import('../adapters/mysql.mjs')).mysqlAdapter(process.env.PGK_TEST_MYSQL)]);

for (const [BN, open] of BACKENDS) describe('studio register on ' + BN, () => {
  let db;
  before(async () => { db = await open(); });
  after(async () => { await db.close(); });
  const fresh = async () => {
    for (const t of ['pgk_pings', 'pgk_log', 'pgk_keys', 'pgk_locks']) await db.prepare('DROP TABLE IF EXISTS ' + t).run();
    await S.init(db); return db;
  };
  const row = async (sql, ...a) => db.prepare(sql).bind(...a).first();
  const rows = async (sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;

  /* ── proof 1 ─────────────────────────────────────────────────────────── */
  test('proof: a tampered log entry fails verification', async () => {
    await fresh();
    await S.register(db, T0, { site: 't-one.example', fp: '11112222' });
    await S.register(db, T0 + 1000, { site: 't-two.example', fp: '33334444' });
    assert.equal((await S.verifyChain(db)).ok, true, 'a clean chain verifies');

    await db.prepare("UPDATE pgk_log SET note='edited by hand' WHERE seq=1").run();
    const v = await S.verifyChain(db);
    assert.equal(v.ok, false, 'the chain no longer verifies');
    assert.equal(v.brokenAt, 1, 'and it names the row that changed');
    assert.match(v.reason, /hash/);

    const ex = JSON.parse((await S.exportLog(db, 'json', T0)).body);
    assert.equal(ex.count, 2);
    assert.equal(ex.format, 'ingato-log/1');
    assert.equal((await S.verifyPosted(db, { rows: ex.rows })).ok, false, 'the export fails too, offline');
  });

  test('proof: a rewrite that recomputes every hash is still caught by an anchor', async () => {
    await fresh();
    await S.register(db, T0, { site: 'a-one.example', fp: 'aaaabbbb' });
    await S.register(db, T0 + 1000, { site: 'a-two.example', fp: 'ccccdddd' });
    const anchors = [{ seq: 2, hash: (await S.head(db)).hash }];

    /* the attacker edits row 1 and recomputes row 1 and row 2 so the chain is internally consistent again */
    const r1 = await row('SELECT * FROM pgk_log WHERE seq=1'), r2 = await row('SELECT * FROM pgk_log WHERE seq=2');
    const { rowHash } = await import('../studio/functions/_lib/chain.js');
    const n1 = { ...r1, note: 'someone else did this' };
    n1.hash = await rowHash(n1.prev, n1);
    const n2 = { ...r2, prev: n1.hash };
    n2.hash = await rowHash(n2.prev, n2);
    await db.prepare('UPDATE pgk_log SET note=?, hash=? WHERE seq=1').bind(n1.note, n1.hash).run();
    await db.prepare('UPDATE pgk_log SET prev=?, hash=? WHERE seq=2').bind(n2.prev, n2.hash).run();

    assert.equal((await S.verifyChain(db)).ok, true, 'a recomputed chain looks consistent on its own');
    const a = await S.checkAnchors(db, anchors);
    assert.equal(a.ok, false, 'the anchor catches it');
    assert.equal(a.problems[0].problem.startsWith('mismatch'), true);
  });

  /* ── proof 2 ─────────────────────────────────────────────────────────── */
  test('proof: an overdue key never renders as active', async () => {
    await fresh();
    const rotateBy = T0 + 30 * DAY;
    await S.register(db, T0, { site: 'overdue.example', fp: 'deadbeef', rotate_by: new Date(rotateBy).toISOString() });

    for (let t = T0; t <= rotateBy + 40 * DAY; t += 6 * H) {
      const k = (await S.state(db, t)).keys.find(x => x.fp === 'deadbeef');
      if (t < rotateBy) assert.ok(['active', 'due_soon'].includes(k.status), 'before the date: ' + k.status + ' at ' + new Date(t).toISOString());
      else {
        assert.equal(k.status, 'overdue', 'at and after the date');
        assert.notEqual(k.status, 'active', 'never active once the date has passed');
        assert.equal(k.lifecycle, 'overdue');
        assert.ok(k.days_left <= 0);
      }
    }
    const atDate = (await S.state(db, rotateBy)).keys.find(x => x.fp === 'deadbeef');
    assert.equal(atDate.status, 'overdue', 'the boundary itself is overdue, not active');
    assert.equal(atDate.days_left, 0);

    const st = await S.state(db, rotateBy + DAY);
    assert.equal(st.counts.overdue, 1);
    assert.equal(st.counts.active, 0);
    assert.ok(st.reminders.some(r => r.kind === 'overdue' && r.fp === 'deadbeef'));
    const p = await S.ping(db, rotateBy + DAY, { fp: 'deadbeef' });
    assert.equal(p.ok, false, 'an overdue key is refused');
    assert.equal(p.status, 'overdue');
  });

  test('due soon is the last POLICY.reminderDays of the same expiry, and is not stored', async () => {
    await fresh();
    const rotateBy = T0 + 20 * DAY;
    await S.register(db, T0, { site: 'soon.example', fp: 'abcd1234', rotate_by: new Date(rotateBy).toISOString() });
    assert.equal((await S.state(db, T0)).keys[0].status, 'active');
    assert.equal((await S.state(db, rotateBy - POLICY.reminderDays * DAY - H)).keys[0].status, 'active');
    assert.equal((await S.state(db, rotateBy - POLICY.reminderDays * DAY + H)).keys[0].status, 'due_soon');
    const cols = await rows('SELECT * FROM pgk_keys');
    assert.equal('status' in cols[0], false, 'no status column: it is computed, never stored');
  });

  /* ── proof 3 ─────────────────────────────────────────────────────────── */
  test('proof: a revoked key fails immediately', async () => {
    await fresh();
    await S.register(db, T0, { site: 'revoke.example', fp: '0a0b0c0d', rotate_by: new Date(T0 + 60 * DAY).toISOString() });
    assert.equal((await S.ping(db, T0, { fp: '0a0b0c0d' })).ok, true);

    const r = await S.revoke(db, T0 + H, { fp: '0a0b0c0d' });
    assert.equal(r.immediate, true);
    assert.equal(r.stops_at, T0 + H);

    const p = await S.ping(db, T0 + H, { fp: '0a0b0c0d' });
    assert.equal(p.ok, false, 'refused in the same millisecond as the revoke');
    assert.equal(p.status, 'revoked');
    assert.equal((await S.detail(db, '0a0b0c0d', T0 + H)).key.status, 'revoked');
    assert.equal((await S.state(db, T0 + H)).counts.revoked, 1);
    assert.equal((await S.revoke(db, T0 + 2 * H, { fp: '0a0b0c0d' }).then(() => 'no').catch(e => e.status)), 409, 'revoking twice is refused');
    await S.register(db, T0 + 2 * H, { site: 'revoke.example', fp: '1a1b1c1d' });
  });

  test('revoke with an overlap is a scheduled stop: valid inside it, refused after', async () => {
    await fresh();
    await S.register(db, T0, { site: 'grace.example', fp: '2a2b2c2d' });
    await S.revoke(db, T0, { fp: '2a2b2c2d', overlap_hours: 4 });
    const during = await S.state(db, T0 + 3 * H);
    assert.equal(during.keys[0].status, 'retiring', 'inside the overlap it is on its way out, and says so');
    assert.equal((await S.ping(db, T0 + 3 * H, { fp: '2a2b2c2d' })).ok, true);
    assert.equal((await S.state(db, T0 + 5 * H)).keys[0].status, 'revoked');
    assert.equal((await S.ping(db, T0 + 5 * H, { fp: '2a2b2c2d' })).ok, false, 'and refused once the overlap ends');
  });

  /* ── proof 4 ─────────────────────────────────────────────────────────── */
  test('proof: rotation makes a new fingerprint and keeps the old one in the chain as history', async () => {
    await fresh();
    await S.register(db, T0, { site: 'rotate.example', fp: '55667788', label: 'deploy', account_id: '31a915f0c89229cace77490743ba4d4', token_id: 'tok-1', scope: ['Cloudflare Pages:Edit'] });
    const r = await S.rotate(db, T0 + DAY, { fp: '55667788', new_fp: '99aabbcc', overlap_hours: 24 });
    assert.notEqual(r.new, r.old, 'a new fingerprint');
    assert.equal(r.new, '99aabbcc');
    assert.equal(r.old_stops_at, T0 + DAY + 24 * H);

    const during = await S.state(db, T0 + DAY + H);
    const old = during.keys.find(k => k.fp === '55667788'), now = during.keys.find(k => k.fp === '99aabbcc');
    assert.equal(old.status, 'retiring', 'the old key still works inside the overlap');
    assert.equal(old.replaced_by, '99aabbcc');
    assert.equal(now.status, 'active');
    assert.equal(now.label, 'deploy', 'the new key inherits the label and account');
    assert.equal(now.account_id, '31a915f0c89229cace779d'.length ? '31a915f0c89229cace77490743ba4d4' : null);
    assert.equal((await S.ping(db, T0 + DAY + H, { fp: '55667788' })).ok, true);

    const after = await S.state(db, T0 + DAY + 25 * H);
    assert.equal(after.keys.find(k => k.fp === '55667788').status, 'revoked', 'and stops when the overlap ends');
    assert.equal((await S.ping(db, T0 + DAY + 25 * H, { fp: '55667788' })).ok, false);

    /* history: the old fingerprint is still a row, still in the log, and the chain still verifies */
    const log = await rows('SELECT seq,event,fp,note FROM pgk_log ORDER BY seq');
    assert.ok(log.some(x => x.event === 'register' && x.fp === '55667788'), 'the old key\'s registration is still in the chain');
    assert.ok(log.some(x => x.event === 'rotate' && x.fp === '99aabbcc' && /replaces 55667788/.test(x.note)), 'the rotation names what it replaced');
    assert.ok(after.keys.some(k => k.fp === '55667788'), 'the old key is kept as history, not deleted');
    assert.equal((await S.verifyChain(db)).ok, true, 'and the chain verifies over all of it');
  });

  test('rotate refuses the same fingerprint, a dead key and a bad overlap', async () => {
    await fresh();
    await S.register(db, T0, { site: 'guard.example', fp: 'a1a1a1a1' });
    await rej(S.rotate(db, T0 + H, { fp: 'a1a1a1a1', new_fp: 'a1a1a1a1' }), 422, /must differ/);
    await rej(S.rotate(db, T0 + H, { fp: 'a1a1a1a1', new_fp: 'b2b2b2b2', overlap_hours: 73 }), 422, /0 to 72/);
    await rej(S.rotate(db, T0 + H, { fp: 'ffffffff', new_fp: 'b2b2b2b2' }), 404);
    await S.revoke(db, T0 + H, { fp: 'a1a1a1a1' });
    await rej(S.rotate(db, T0 + 2 * H, { fp: 'a1a1a1a1', new_fp: 'b2b2b2b2' }), 409, /revoked/);
  });

  /* ── the register's other rules ──────────────────────────────────────── */
  test('a value is never accepted; only a fingerprint', async () => {
    await fresh();
    await rej(S.register(db, T0, { site: 'x.example', fp: 'a1b2c3d4', token: 'cfat_abcdefghijklmnop' }), 422, /never accepted/);
    await rej(S.register(db, T0, { site: 'x.example', fp: 'a1b2c3d4', value: 'x' }), 422, /never accepted/);
    await rej(S.register(db, T0, { site: 'x.example', fp: 'a1b2c3d4', bootstrap: 'x' }), 422, /never accepted/);
    await rej(S.register(db, T0, { site: 'x.example', fp: 'cfat_abcdefghijklmnop' }), 422, /8 lowercase hex/);
    await rej(S.register(db, T0, { site: 'x.example', fp: 'A1B2C3D4' }), 422);
    await rej(S.register(db, T0, { site: 'x.example' }), 422, /fp or fp_full/);
    const r = await S.register(db, T0, { site: 'x.example', fp: 'a1b2c3d4' });
    assert.equal(r.key.fp, 'a1b2c3d4');
  });

  test('the full digest is the identity, and a collision cannot merge two keys', async () => {
    await fresh();
    const full = 'a'.repeat(64);
    const r = await S.register(db, T0, { site: 'full.example', fp_full: full, label: 'digest' });
    assert.equal(r.key.fp, 'aaaaaaaa', 'the display fingerprint is the first 8 characters of the digest');
    await rej(S.register(db, T0 + 1, { site: 'other.example', fp_full: full }), 409, /already registered/);
    await rej(S.register(db, T0 + 1, { site: 'other.example', fp_full: full, fp: 'bbbbbbbb' }), 422, /does not match/);
    await rej(S.register(db, T0 + 1, { site: 'other.example', fp_full: 'a'.repeat(8) }), 422, /64 lowercase hex/);
    const stored = await row('SELECT fp_full FROM pgk_keys WHERE fp=?', 'aaaaaaaa');
    assert.equal(stored.fp_full, full);
    assert.equal((await S.state(db, T0)).keys[0].fp_full, undefined, 'the full digest is not handed back out');
  });

  test('one live key per site; max key age is a hard cap; site and date are validated', async () => {
    await fresh();
    await S.register(db, T0, { site: 'cap.example', fp: 'c1c2c3c4' });
    await rej(S.register(db, T0 + 1, { site: 'cap.example', fp: 'd1d2d3d4' }), 409, /One key per site/);
    await rej(S.register(db, T0, { site: 'late.example', fp: 'e1e2e3e4', rotate_by: new Date(T0 + 91 * DAY).toISOString() }), 422, /Max key age/);
    await rej(S.register(db, T0, { site: 'past.example', fp: 'e1e2e3e4', rotate_by: new Date(T0 - DAY).toISOString() }), 422, /future/);
    await rej(S.register(db, T0, { site: 'Not A Site', fp: 'e1e2e3e4' }), 422, /hostname/);
    const k = await S.register(db, T0, { site: 'cap2.example', fp: 'e1e2e3e4', rotate_by: new Date(T0 + 90 * DAY).toISOString() });
    assert.equal(k.rotate_by, T0 + 90 * DAY, 'exactly the cap is allowed');
  });

  test('ping is rate limited per key, and the log cannot be grown by spam', async () => {
    await fresh();
    await S.register(db, T0, { site: 'ping.example', fp: 'f1f2f3f4' });
    for (let i = 0; i < POLICY.pingPerMinute; i++) assert.equal((await S.ping(db, T0 + i, { fp: 'f1f2f3f4' })).ok, true);
    await rej(S.ping(db, T0 + 100, { fp: 'f1f2f3f4' }), 429, /Rate limited/);
    for (let i = 0; i < 60; i++) await S.ping(db, T0 + 200 + i, { fp: 'f1f2f3f4' }).catch(() => {});
    const noise = await rows("SELECT COUNT(*) c FROM pgk_log WHERE event IN ('ping-limited','ping-denied-unknown','log-throttled')");
    assert.ok(Number(noise[0].c) <= 31, 'noise rows stay capped');
    assert.equal((await S.verifyChain(db)).ok, true);
  });

  /* ── the log ─────────────────────────────────────────────────────────── */
  test('the export verifies offline, across rotated parts, and reports where a part breaks', async () => {
    await fresh();
    for (let i = 0; i < 6; i++) await S.register(db, T0 + i * 1000, { site: 'part' + i + '.example', fp: ('0000000' + i).slice(-8) });
    const ex = JSON.parse((await S.exportLog(db, 'json', T0)).body);
    assert.equal(ex.count, 6);
    assert.equal(ex.first_seq, 1);
    assert.equal(ex.head.hash, ex.rows[5].hash);
    assert.equal((await verifyParts([ex.rows.slice(0, 3), ex.rows.slice(3)])).ok, true, 'two rotated parts verify as one chain');

    const gap = await verifyParts([ex.rows.slice(0, 2), ex.rows.slice(4)]);
    assert.equal(gap.ok, false, 'a missing middle is caught at the seam');
    assert.match(gap.reason, /does not continue/);

    const edited = JSON.parse(JSON.stringify(ex.rows.slice(3)));
    edited[0].note = 'rewritten';
    assert.equal((await verifyParts([ex.rows.slice(0, 3), edited])).ok, false, 'an edited part fails');

    const csv = await S.exportLog(db, 'csv', T0);
    assert.equal(csv.type, 'text/csv');
    assert.match(csv.body, /^seq,ts,event,fp,site,note,prev,hash\n/);
    assert.equal(csv.body.trim().split('\n').length, 7);
  });

  test('a write whose log row cannot be written is undone and reported as failed', async () => {
    await fresh();
    const broken = {
      dialect: db.dialect,
      prepare: sql => (/INSERT INTO pgk_log/.test(sql) ? { bind: () => ({ run: async () => { throw new Error('disk full'); } }) } : db.prepare(sql)),
      batch: (...a) => db.batch(...a),
    };
    await rej(S.register(broken, T0, { site: 'failclosed.example', fp: '1234abcd' }), 503, /nothing was registered/);
    assert.equal(await row('SELECT 1 x FROM pgk_keys WHERE site=?', 'failclosed.example'), null, 'no key was left behind');
    assert.equal((await S.verifyChain(db)).ok, true, 'and the log is untouched');
  });

  test('seed loads a demo register whose statuses are computed, not stored', async () => {
    await fresh();
    await S.seed(db, T0);
    const st = await S.state(db, T0);
    assert.equal(st.counts.total, 6);
    assert.equal(st.counts.overdue, 1, 'the blog key is past its date');
    assert.equal(st.counts.due_soon, 1, 'the store key is inside the reminder window');
    assert.equal(st.counts.retiring, 1, 'the app key is inside its overlap');
    assert.equal(st.counts.revoked, 1);
    assert.equal(st.counts.active, 2, 'the docs key and the new app key');
    assert.equal(st.chain.ok, true);
    assert.ok(st.keys.every(k => ['active', 'due_soon', 'overdue', 'retiring', 'revoked'].includes(k.status)));
  });
});
