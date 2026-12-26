/* Test doubles: an in-memory register with Ingato's rules, a provider that keeps named tokens, and a log sink.
   Nothing here is a real credential; the fake key values are made up in the test. */
import { makeLog } from '../src/log.mjs';
import { fingerprint } from '../src/fingerprint.mjs';

const DAY = 864e5, HOUR = 36e5;

export function fakeRegister({ clock = () => 0 } = {}) {
  const keys = [], calls = [];
  const statusOf = (k, t) => {
    if (k.revoked_at != null && k.revoked_at <= t) return 'revoked';
    if (k.retire_at != null) return k.retire_at <= t ? 'revoked' : 'retiring';
    if (k.rotate_by <= t) return 'overdue';
    return 'active';
  };
  const api = {
    keys, calls, clock, failRotate: null, failSchedule: null,
    add(site, fp, { rotateInDays = 90, at = clock() } = {}) { keys.push({ site, fp, rotate_by: at + rotateInDays * DAY, retire_at: null, revoked_at: null }); return api; },
    status(fp) { const k = keys.find(x => x.fp === fp); return k ? statusOf(k, clock()) : 'unknown'; },
    async schedule() {
      calls.push(['schedule']);
      if (api.failSchedule) return api.failSchedule;
      const t = clock();
      return { status: 200, ok: true, body: { ok: true, now: t, keys: keys.map(k => ({ site: k.site, fp: k.fp, status: statusOf(k, t), rotate_by: k.rotate_by, stops_at: k.retire_at, revoked_at: k.revoked_at, replaced_by: null })).filter(k => k.revoked_at == null) } };
    },
    async rotate({ fp, newFp, overlapHours = 24 }) {
      calls.push(['rotate', fp, newFp]);
      if (api.failRotate) return api.failRotate;
      const k = keys.find(x => x.fp === fp), t = clock();
      if (!k) return { status: 404, ok: false, body: { error: 'Unknown fingerprint' } };
      const st = statusOf(k, t);
      if (st === 'revoked' || st === 'retiring') return { status: 409, ok: false, body: { error: 'Key is already ' + st } };
      k.retire_at = t + overlapHours * HOUR;
      keys.push({ site: k.site, fp: newFp, rotate_by: t + 90 * DAY, retire_at: null, revoked_at: null });
      return { status: 200, ok: true, body: { ok: true, old: fp, new: newFp, old_stops_at: k.retire_at } };
    },
    async ping(fp) { calls.push(['ping', fp]); const st = api.status(fp); return { status: 200, ok: true, body: { ok: st === 'active' || st === 'retiring', status: st } }; },
    async revoke(fp) {
      calls.push(['revoke', fp]);
      const k = keys.find(x => x.fp === fp), t = clock();
      if (!k) return { status: 404, ok: false, body: { error: 'Unknown fingerprint' } };
      if (k.revoked_at != null && k.revoked_at <= t) return { status: 409, ok: false, body: { error: 'Already revoked' } };
      k.revoked_at = t; k.retire_at = k.retire_at == null ? t : Math.min(k.retire_at, t);
      return { status: 200, ok: true, body: { ok: true, fp } };
    },
  };
  return api;
}

export function fakeProvider({ id = 'cloudflare', prefix = 'ingato-runner', clock = () => 0 } = {}) {
  const tokens = [], calls = [];
  let seq = 0, lastValue = null;
  const nextValue = () => { const v = 'fake-key-' + (++seq) + '-' + 'abcdefghijklmnopqrstuvwxyz0123456789'; lastValue = v; return v; };
  const adapter = {
    id, tokens, calls, needsLookup: true, fail: {}, get lastValue() { return lastValue; },
    nameFor: (site, fp) => prefix + '/' + site + '/' + fp,
    async find(target, { site, fp }) {
      calls.push(['find', site, fp]);
      if (adapter.fail.find) throw new Error(adapter.fail.find);
      const t = tokens.find(x => x.name === adapter.nameFor(site, fp));
      return t ? { id: t.id, name: t.name, definition: { policies: [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: { 'com.cloudflare.api.account.zone.z1': '*' } }] } } : null;
    },
    async mint(target, { site }) {
      calls.push(['mint', site]);
      if (adapter.fail.mint) throw new Error(adapter.fail.mint);
      const t = { id: 't' + (++seq), name: prefix + '/' + site + '/pending', created_at: clock(), value: nextValue() };
      tokens.push(t);
      return { value: t.value, id: t.id, name: t.name, definition: { policies: [{ effect: 'allow', permission_groups: [{ id: 'pg1' }], resources: { 'com.cloudflare.api.account.zone.z1': '*' } }] } };
    },
    async rename(target, id, { name }) { calls.push(['rename', id, name]); const t = tokens.find(x => x.id === id); if (!t) throw new Error('no token ' + id); t.name = name; return { name }; },
    async verify(target, value) { calls.push(['verify', value.length]); if (adapter.fail.verify) return { ok: false, detail: 'refused' }; return { ok: true, detail: 'active' }; },
    async remove(target, { id }) { calls.push(['remove', id]); if (adapter.fail.remove) throw new Error(adapter.fail.remove); const i = tokens.findIndex(x => x.id === id); if (i < 0) return { removed: false, reason: 'already-gone' }; tokens.splice(i, 1); return { removed: true }; },
    async revoke(target, { site, fp }) {
      calls.push(['revoke', site, fp]);
      if (adapter.fail.revoke) return { revoked: false, reason: adapter.fail.revoke };
      const t = tokens.find(x => x.name === adapter.nameFor(site, fp));
      if (!t) return { revoked: false, reason: 'not-found' };
      tokens.splice(tokens.indexOf(t), 1);
      return { revoked: true };
    },
    async listOwn(target, site) { const head = prefix + '/' + site + '/'; return tokens.filter(t => t.name.startsWith(head)).map(t => ({ id: t.id, name: t.name, fp: t.name.slice(head.length), created_at: t.created_at })); },
    /* Puts a token at the provider as if a previous run had made it. */
    seed(site, fp, { id = 'seed-' + (++seq), created_at = 0 } = {}) { tokens.push({ id, name: adapter.nameFor(site, fp), created_at, value: nextValue() }); return id; },
  };
  return adapter;
}

export const providerSetOf = (...adapters) => ({ get: id => adapters.find(a => a.id === id) || null, problems: [] });

export function recorder() {
  const lines = [];
  const log = makeLog({ log: line => lines.push(line) }, () => '2026-12-18T00:00:00.000Z');
  return { lines, log, text: () => lines.join('\n'), events: () => lines.map(l => JSON.parse(l).event) };
}

export { fingerprint, DAY, HOUR };
