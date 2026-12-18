/* One pass of the runner. Nothing here holds a key value longer than a function call, and nothing here logs one.

   The order of a rotation is the whole design:
     1. find the live token at the provider by the name that carries its fingerprint
     2. mint the replacement with the same policies           (the value exists only in this function)
     3. name it after its fingerprint                          (the name is the pointer Ingato needs no column for)
     4. verify it at the provider                              (a key that does not work is never recorded)
     5. tell Ingato the old and new fingerprint                (the only thing Ingato ever learns)
     6. ping the new fingerprint                               (proves the register shows it as live)
     7. leave the old token alive for the overlap, then delete it and revoke the old fingerprint

   A failure at 2, 3 or 4 changes nothing in Ingato and the old key keeps working. A failure at 5 deletes the new
   token, so the register and the provider still agree. A failure after 5 keeps both tokens and says so loudly:
   that is the only state a person has to look at, and the register still shows the old key retiring, which is true. */
import { fingerprint } from './fingerprint.mjs';
import { alreadyOnFile, alreadyRevoked } from './ingato.mjs';

const DAY = 864e5;
const LIVE = new Set(['active', 'due_soon', 'overdue']);

export async function runOnce({ config, ingato, providers, now = Date.now(), log }) {
  const summary = { at: new Date(now).toISOString(), rotated: [], retired: [], skipped: [], failed: [], removed: [], warned: [] };

  const sched = await ingato.schedule();
  if (!sched.ok || !sched.body || !Array.isArray(sched.body.keys)) {
    const detail = 'schedule answered ' + sched.status + ': ' + ((sched.body && sched.body.error) || sched.text || 'no body');
    log.error('schedule-failed', { detail });
    summary.failed.push({ site: '*', stage: 'schedule', detail });
    return summary;
  }
  const keys = sched.body.keys;

  for (const { site, target } of config.sites) {
    const adapter = providers.get(target.provider);
    if (!adapter) { summary.skipped.push({ site, why: 'no credential for provider ' + target.provider }); continue; }
    const mine = keys.filter(k => k.site === site);
    const live = mine.find(k => LIVE.has(k.status)) || null;
    /* A key with a stop time and no revoke recorded is either inside its overlap or past it with the provider object
       still to delete. Either way the provider side has to be finished before another rotation starts. */
    const open = mine.filter(k => k.stops_at != null && k.revoked_at == null);
    try {
      for (const key of open) if (key.stops_at <= now) await finishRetire({ adapter, target, ingato, key, site, summary, log });
      const stillOpen = open.some(k => k.stops_at > now);

      const due = !!live && (live.status === 'overdue' || live.status === 'due_soon' || live.rotate_by - now <= config.leadDays * DAY);
      if (!live) summary.skipped.push({ site, why: 'no live key in the register' });
      else if (!due) summary.skipped.push({ site, why: 'next rotation is ' + Math.ceil((live.rotate_by - now) / DAY) + ' days away' });
      else if (stillOpen) summary.skipped.push({ site, why: 'an overlap is still open, so this pass waits for it to finish' });
      else await startRotation({ adapter, target, ingato, config, key: live, site, now, summary, log });

      await sweep({ adapter, target, site, keys: mine, now, grace: config.orphanGraceHours * 3600e3, summary, log });
    } catch (e) {
      log.error('site-failed', { site, detail: e.message });
      summary.failed.push({ site, stage: 'unexpected', detail: e.message });
    }
  }
  return summary;
}

async function startRotation({ adapter, target, ingato, config, key, site, now, summary, log }) {
  const from = adapter.needsLookup ? await adapter.find(target, { site, fp: key.fp }) : null;
  if (adapter.needsLookup && !from) {
    const detail = 'no ' + target.provider + ' token named ' + adapter.nameFor(site, key.fp) + ', so nothing was changed';
    log.error('no-provider-object', { site, fp: key.fp, detail });
    summary.failed.push({ site, stage: 'find', detail });
    return;
  }

  const minted = await adapter.mint(target, { site, from });
  let fp = null;
  try {
    fp = await fingerprint(minted.value);
    if (adapter.rename && minted.id) {
      const definition = minted.definition && minted.definition.policies && minted.definition.policies.length ? minted.definition : (from && from.definition);
      await adapter.rename(target, minted.id, { name: adapter.nameFor(site, fp), definition });
    }
    const check = await adapter.verify(target, minted.value);
    if (!check.ok) throw new Error('the new key does not work at ' + target.provider + ': ' + check.detail);
    const rot = await ingato.rotate({ fp: key.fp, newFp: fp, overlapHours: config.overlapHours, note: 'rotation runner: ' + target.provider });
    if (!rot.ok && !alreadyOnFile(rot)) throw new Error('Ingato refused the rotation: ' + rot.status + ' ' + ((rot.body && rot.body.error) || rot.text));
  } catch (e) {
    await compensate({ adapter, target, minted, site, log });
    log.error('rotation-failed', { site, old: key.fp, detail: e.message });
    summary.failed.push({ site, stage: 'rotate', detail: e.message });
    return;
  }

  const ping = await ingato.ping(fp);
  const pingOk = ping.ok && ping.body && ping.body.ok !== false;
  if (!pingOk) {
    log.warn('ping-not-ok', { site, fp, detail: (ping.body && (ping.body.error || ping.body.status)) || 'HTTP ' + ping.status });
    summary.warned.push({ site, fp, why: 'the register does not show the new key as live' });
  }
  log.info('rotated', { site, old: key.fp, fp, provider: target.provider, overlap_hours: config.overlapHours, ping: pingOk ? 'ok' : 'not-ok' });
  summary.rotated.push({ site, old: key.fp, fp });
}

/* The new key is removed before Ingato is told, so a failed rotation leaves one key at the provider and the same
   key in the register. A provider that cannot delete (GitHub installation tokens) expires within the hour. */
async function compensate({ adapter, target, minted, site, log }) {
  if (!minted || !minted.id || typeof adapter.remove !== 'function') {
    log.warn('new-key-left-to-expire', { site, detail: minted && minted.expires_at ? 'it expires at ' + minted.expires_at : 'the provider cannot delete it' });
    return;
  }
  try { const r = await adapter.remove(target, { id: minted.id }); log.info('compensated', { site, removed: !!r.removed }); }
  catch (e) { log.error('compensation-failed', { site, detail: e.message }); }
}

/* The overlap has run out. The provider goes first: if the delete fails, the register keeps the old key retiring,
   which is still the truth. Only when the old key is really gone does Ingato stop it. */
async function finishRetire({ adapter, target, ingato, key, site, summary, log }) {
  const r = await adapter.revoke(target, { site, fp: key.fp });
  const clear = r.revoked || r.reason === 'expires-on-its-own' || r.reason === 'not-found';
  if (!clear) {
    const detail = 'the provider still has the old key (' + (r.reason || 'unknown') + '), so the register keeps it retiring';
    log.error('old-key-still-live', { site, fp: key.fp, detail });
    summary.failed.push({ site, stage: 'revoke', detail });
    return;
  }
  if (r.reason === 'not-found') log.warn('old-key-already-gone', { site, fp: key.fp, detail: 'no token named ' + adapter.nameFor(site, key.fp) + ' at the provider, so only the register is left to record' });
  const res = await ingato.revoke(key.fp);
  if (!res.ok && !alreadyRevoked(res)) {
    const detail = 'the old key is gone at the provider but Ingato refused the revoke: ' + res.status + ' ' + ((res.body && res.body.error) || res.text);
    log.error('register-revoke-failed', { site, fp: key.fp, detail });
    summary.failed.push({ site, stage: 'register-revoke', detail });
    return;
  }
  log.info('retired', { site, fp: key.fp, provider: target.provider, how: r.revoked ? 'deleted' : (r.reason || 'gone') });
  summary.retired.push({ site, fp: key.fp });
}

/* Only tokens carrying this runner's own name for this site, older than the grace, and not a fingerprint the
   register still tracks. Anything else at the provider is left alone. */
async function sweep({ adapter, target, site, keys, now, grace, summary, log }) {
  if (typeof adapter.listOwn !== 'function') return;
  const own = await adapter.listOwn(target, site);
  const keep = new Set(keys.map(k => k.fp));
  for (const t of own) {
    if (!t.fp || keep.has(t.fp) || now - (t.created_at || 0) < grace) continue;
    try { const r = await adapter.remove(target, { id: t.id }); log.warn('orphan-removed', { site, fp: t.fp, removed: !!r.removed }); summary.removed.push({ site, fp: t.fp }); }
    catch (e) { log.error('orphan-remove-failed', { site, fp: t.fp, detail: e.message }); summary.failed.push({ site, stage: 'sweep', detail: e.message }); }
  }
}
