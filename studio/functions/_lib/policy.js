/* Ingato Studio policy: every rule in one place, read by the API, the tests and the Policy surface.
   Nothing here stores a status. A status is a claim about time, so it is computed from the clock on
   every read, and 'active' is the only outcome that is not the consequence of a date having passed.

   Where the numbers come from:
   - maxAgeDays is OpenBao's "explicit max TTL": a hard cap no renewal can pass. A rotate-by date
     further out than now + maxAgeDays is refused, never clamped, so the register cannot hold a key
     that outlives the policy.
   - reminderDays is a read-time projection of the same TTL (Infisical calls the state "inactive";
     we call it "due soon" while the key is still valid).
   - maxOverlapHours bounds the grace window on rotate. Infisical's dual-phase rotation is the model:
     new credential active, old one still valid, old one revoked when the overlap ends. */
export const POLICY = Object.freeze({
  maxAgeDays: 90,
  reminderDays: 14,
  maxOverlapHours: 72,
  defaultOverlapHours: 24,
  pingPerMinute: 5,
});

export const DAY = 864e5;
export const HOUR = 36e5;

/* Display vocabulary, in the order the register shows it. 'due_soon' is a projection of 'active';
   'retiring' is a key that has been replaced but is still inside its overlap. */
export const STATUSES = Object.freeze(['active', 'due_soon', 'overdue', 'retiring', 'revoked']);

/* The state machine. Order matters: revocation wins, then the overlap window, then the rotate-by
   date, and only then can a key be active. A key past its date cannot fall through to 'active'. */
export function lifecycle(k, now) {
  if (k.revoked_at != null && k.revoked_at <= now) return 'revoked';
  if (k.retire_at != null) return k.retire_at <= now ? 'revoked' : 'retiring';
  if (k.rotate_by <= now) return 'overdue';
  return 'active';
}

/* Everything the interface may show about a key's time, computed once, on the server. */
export function describe(k, now) {
  const state = lifecycle(k, now);
  const msLeft = k.rotate_by - now;
  const dueSoon = state === 'active' && msLeft <= POLICY.reminderDays * DAY;
  return {
    status: dueSoon ? 'due_soon' : state,
    lifecycle: state,
    due_soon: dueSoon,
    days_left: Math.ceil(msLeft / DAY),
    days_overdue: state === 'overdue' ? Math.ceil((now - k.rotate_by) / DAY) : 0,
    stops_at: k.retire_at == null ? null : Number(k.retire_at),
    stops_in_ms: k.retire_at == null ? null : Math.max(0, Number(k.retire_at) - now),
  };
}

export function counts(keys, now) {
  const c = { total: keys.length, active: 0, due_soon: 0, overdue: 0, retiring: 0, revoked: 0 };
  for (const k of keys) c[describe(k, now).status]++;
  return c;
}

export function reminders(keys, now) {
  const out = [];
  for (const k of keys) {
    const d = describe(k, now);
    if (d.status === 'overdue') out.push({ fp: k.fp, site: k.site, kind: 'overdue', days_overdue: d.days_overdue });
    else if (d.status === 'due_soon') out.push({ fp: k.fp, site: k.site, kind: 'due-soon', days_left: d.days_left });
    else if (d.status === 'retiring') out.push({ fp: k.fp, site: k.site, kind: 'retiring', stops_in_ms: d.stops_in_ms });
  }
  return out;
}

/* The Policy surface states the rules as facts. No control on that page can switch one off. */
export const POLICY_FACTS = Object.freeze([
  { rule: 'Maximum key age', value: POLICY.maxAgeDays + ' days', detail: 'A rotate-by date further out is refused. The date is the key\'s expiry, and the register will not hold a key that outlives the policy.' },
  { rule: 'One live key per site', value: 'enforced', detail: 'A site with a key that is not revoked cannot take a second one. Rotate replaces it instead, so the old fingerprint stays in the log as history.' },
  { rule: 'Rotation overlap', value: '0 to ' + POLICY.maxOverlapHours + ' hours', detail: 'The replaced key keeps working for the overlap you choose, then stops. The default is ' + POLICY.defaultOverlapHours + ' hours.' },
  { rule: 'Ping rate', value: POLICY.pingPerMinute + ' per minute per key', detail: 'A ping answers from the date and the register. A fingerprint can be judged by date; it cannot prove the value still works.' },
  { rule: 'Due soon', value: POLICY.reminderDays + ' days before the rotate-by date', detail: 'Computed from the same expiry on every read, never stored.' },
]);
