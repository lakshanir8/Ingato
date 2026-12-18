const DAY = 864e5;
const day = (ms) => ms ? new Date(ms).toISOString().slice(0, 10) : "—";
function statusOf(key, now = Date.now(), policy = { maxAgeDays: 90, reminderDays: 14 }) {
  if (key.status === "revoked") return "revoked";
  if (!key.rotate_by) return "active";
  if (key.rotate_by < now) return "overdue";
  if (key.rotate_by - now <= policy.reminderDays * DAY) return "due_soon";
  return "active";
}
const STATUS_LABEL = { active: "Active", due_soon: "Due soon", overdue: "Overdue", revoked: "Revoked", retiring: "Retiring" };
const when = (ms) => ms ? new Date(Number(ms)).toLocaleString(void 0, { dateStyle: "medium", timeStyle: "short" }) : "—";
export {
  STATUS_LABEL as S,
  day as d,
  statusOf as s,
  when as w
};
