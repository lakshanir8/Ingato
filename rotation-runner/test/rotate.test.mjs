/* The whole rotation, against an in-memory register and an in-memory provider. These are the paths a person cares
   about: a normal rotation, a register that refuses, a provider that refuses, and a rotation that stopped halfway. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { runOnce } from '../src/rotate.mjs';
import { fakeRegister, fakeProvider, providerSetOf, recorder, fingerprint, DAY, HOUR } from './helpers.mjs';

const SITE = 'shop.example', OLD = 'a1b2c3d4';
const config = (over = {}) => ({ leadDays: 14, overlapHours: 24, orphanGraceHours: 24, namePrefix: 'ingato-runner', sites: [{ site: SITE, target: { provider: 'cloudflare', accountId: 'a'.repeat(32) } }], ...over });

async function setup({ rotateInDays = 5, at = 1_000_000 } = {}) {
  let now = at;
  const clock = () => now;
  const register = fakeRegister({ clock }).add(SITE, OLD, { rotateInDays, at });
  const provider = fakeProvider({ clock });
  const oldId = provider.seed(SITE, OLD, { created_at: at - 80 * DAY });
  const rec = recorder();
  const providers = providerSetOf(provider);
  const run = (t = now) => { now = t; return runOnce({ config: config(), ingato: register, providers, now: t, log: rec.log }); };
  return { register, provider, rec, run, oldId, advance: d => { now += d; }, at: () => now };
}

test('a due key is rotated: new token, new fingerprint in the register, old token kept for the overlap', async () => {
  const { register, provider, rec, run, oldId, at } = await setup();
  const summary = await run();
  assert.equal(summary.failed.length, 0, JSON.stringify(summary.failed));
  assert.equal(summary.rotated.length, 1);

  const newFp = summary.rotated[0].fp;
  assert.match(newFp, /^[0-9a-f]{8}$/);
  assert.equal(newFp, await fingerprint(provider.lastValue), 'the fingerprint is sha256(value)[0:8]');
  assert.equal(register.status(newFp), 'active');
  assert.equal(register.status(OLD), 'retiring');
  assert.ok(provider.tokens.some(t => t.id === oldId), 'the old token is still alive during the overlap');
  assert.ok(provider.tokens.some(t => t.name === 'ingato-runner/' + SITE + '/' + newFp), 'the new token is named after its fingerprint');
  assert.ok(!rec.text().includes(provider.lastValue), 'no key value reached the log');
  assert.deepEqual(rec.events().slice(-1), ['rotated']);
  assert.ok(at() > 0);
});

test('a key that is not due costs one call and changes nothing', async () => {
  const { provider, rec, run } = await setup({ rotateInDays: 60 });
  const summary = await run();
  assert.equal(summary.rotated.length, 0);
  assert.deepEqual(provider.calls, [], 'no provider call at all');
  assert.match(summary.skipped[0].why, /60 days away/);
  assert.deepEqual(rec.events(), []);
});

test('when Ingato refuses the rotate, the new token is deleted and the old key is untouched', async () => {
  const { register, provider, rec, run, oldId } = await setup();
  register.failRotate = { status: 503, ok: false, body: { error: 'server error' } };
  const summary = await run();
  assert.equal(summary.rotated.length, 0);
  assert.equal(summary.failed.length, 1);
  assert.match(summary.failed[0].detail, /Ingato refused/);
  assert.equal(register.status(OLD), 'active', 'the old key is still the live one');
  assert.equal(provider.tokens.length, 1, 'the replacement was removed');
  assert.equal(provider.tokens[0].id, oldId);
  assert.ok(rec.events().includes('compensated'));
  assert.ok(!rec.text().includes(provider.lastValue));
});

test('a 409 already registered counts as done, not as a failure', async () => {
  const { provider, rec, run } = await setup();
  const register = fakeRegister({ clock: () => 1_000_000 }).add(SITE, OLD, { rotateInDays: 5, at: 1_000_000 });
  register.failRotate = { status: 409, ok: false, body: { error: 'Fingerprint already registered' } };
  const summary = await runOnce({ config: config(), ingato: register, providers: providerSetOf(provider), now: 1_000_000, log: rec.log });
  assert.equal(summary.failed.length, 0);
  assert.equal(summary.rotated.length, 1);
  assert.equal(provider.tokens.length, 2, 'the new token was not deleted');
});

test('a new key that does not work at the provider is never recorded', async () => {
  const { register, provider, run } = await setup();
  provider.fail.verify = true;
  const summary = await run();
  assert.equal(summary.rotated.length, 0);
  assert.match(summary.failed[0].detail, /does not work/);
  assert.equal(register.status(OLD), 'active');
  assert.equal(provider.tokens.length, 1, 'the replacement was removed');
});

test('a provider that cannot mint leaves the register alone', async () => {
  const { register, provider, run } = await setup();
  provider.fail.mint = 'quota';
  const summary = await run();
  assert.equal(summary.failed.length, 1);
  assert.match(summary.failed[0].detail, /quota/);
  assert.equal(register.status(OLD), 'active');
  assert.equal(provider.tokens.length, 1);
});

test('a live key with no matching provider token is reported and nothing is minted', async () => {
  const { provider, run } = await setup();
  provider.tokens.length = 0; /* someone renamed or deleted it by hand */
  const summary = await run();
  assert.equal(summary.failed.length, 1);
  assert.match(summary.failed[0].detail, /nothing was changed/);
  assert.equal(provider.calls.filter(c => c[0] === 'mint').length, 0);
});

test('after the overlap the old token is deleted, then the old fingerprint is revoked', async () => {
  const { register, provider, rec, run, oldId } = await setup();
  await run();
  const newFp = register.keys.find(k => k.fp !== OLD).fp;
  const stops = register.keys.find(k => k.fp === OLD).retire_at;
  const summary = await run(stops + 1);
  assert.equal(summary.retired.length, 1);
  assert.ok(!provider.tokens.some(t => t.id === oldId), 'the old token is gone at the provider');
  assert.equal(register.status(OLD), 'revoked');
  assert.equal(register.status(newFp), 'active');
  assert.ok(rec.events().includes('retired'));
});

test('if the provider will not drop the old token, the register keeps it retiring', async () => {
  const { register, provider, run } = await setup();
  await run();
  const stops = register.keys.find(k => k.fp === OLD).retire_at;
  provider.fail.revoke = 'in-use';
  const summary = await run(stops + 1);
  assert.equal(summary.retired.length, 0);
  assert.equal(summary.failed.length, 1);
  assert.match(summary.failed[0].detail, /still has the old key \(in-use\)/);
  assert.equal(register.keys.find(k => k.fp === OLD).revoked_at, null, 'the stop was not recorded, so the next pass tries again');
});

test('a second pass during an open overlap does not rotate again', async () => {
  const { register, provider, run } = await setup();
  await run();
  const before = provider.calls.filter(c => c[0] === 'mint').length;
  const summary = await run(1_000_000 + HOUR);
  assert.equal(summary.rotated.length, 0);
  assert.match(summary.skipped[0].why, /next rotation is 90 days away/);
  assert.equal(provider.calls.filter(c => c[0] === 'mint').length, before);
  assert.equal(register.keys.filter(k => k.retire_at == null && k.revoked_at == null).length, 1);
});

test('the sweep removes only this runner\'s own old tokens', async () => {
  const { register, provider, run, at } = await setup({ rotateInDays: 60 });
  provider.seed(SITE, 'deadbeef', { created_at: at() - 48 * HOUR });      /* ours, unknown to the register, old */
  provider.seed(SITE, 'feedface', { created_at: at() - HOUR });          /* ours, unknown, but young */
  provider.tokens.push({ id: 'human', name: 'someone elses token', created_at: 0 }); /* not ours */
  const summary = await run();
  assert.equal(summary.removed.length, 1);
  assert.equal(summary.removed[0].fp, 'deadbeef');
  assert.ok(provider.tokens.some(t => t.name === 'someone elses token'), 'a token without our prefix is never touched');
  assert.ok(provider.tokens.some(t => t.name.endsWith('feedface')), 'a young token is left for the next pass');
  assert.equal(register.status(OLD), 'active');
});

test('an unreachable register stops the pass before any provider call', async () => {
  const { register, provider, run } = await setup();
  register.failSchedule = { status: 502, ok: false, body: { error: 'bad gateway' } };
  const summary = await run();
  assert.equal(summary.failed[0].stage, 'schedule');
  assert.deepEqual(provider.calls, []);
});

test('a site with no credential for its provider is skipped, not failed', async () => {
  const register = fakeRegister({ clock: () => 1_000_000 }).add(SITE, OLD, { rotateInDays: 5, at: 1_000_000 });
  const rec = recorder();
  const summary = await runOnce({ config: config(), ingato: register, providers: providerSetOf(), now: 1_000_000, log: rec.log });
  assert.equal(summary.skipped[0].why, 'no credential for provider cloudflare');
  assert.equal(summary.failed.length, 0);
});
