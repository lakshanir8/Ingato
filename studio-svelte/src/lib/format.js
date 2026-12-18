/* Dates and status in one place, so every surface says the same thing the register says. */
export const DAY = 864e5;
export const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '—');
export function statusOf(key, now = Date.now(), policy = { maxAgeDays: 90, reminderDays: 14 }) {
  if (key.status === 'revoked') return 'revoked';
  if (!key.rotate_by) return 'active';
  if (key.rotate_by < now) return 'overdue';
  if (key.rotate_by - now <= policy.reminderDays * DAY) return 'due_soon';
  return 'active';
}
export const STATUS_LABEL = { active: 'Active', due_soon: 'Due soon', overdue: 'Overdue', revoked: 'Revoked', retiring: 'Retiring' };
export const when = (ms) => (ms ? new Date(Number(ms)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
