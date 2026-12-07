/* Shared by the three Ingato redesign demos. Talks to the same /api as the real page. Holds fingerprints only, never a key. */
import { scanText, fingerprint } from '/lib/scan.js';
export { scanText, fingerprint };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const api = async (p, body) => { const r = await fetch('/api/' + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j; };
export const load = async () => { const [state, alerts, decoys] = await Promise.all([api('state'), api('alerts').catch(() => ({ alerts: [], webhook: false })), api('decoys').catch(() => ({ decoys: [] }))]); return { state, alerts: alerts.alerts, webhook: alerts.webhook, decoys: decoys.decoys }; };
export const loadDemo = async () => { await api('seed', {}); try { await api('decoy/add', { site: 'old-wiki.example', fp: 'd0c0ffee', label: 'old wiki page' }); await api('decoy/add', { site: 'backup-env.example', fp: 'badc0de0', label: 'backup .env' }); await api('ping', { fp: 'd0c0ffee' }); } catch {} };
export const dayText = k => k.status === 'overdue' ? Math.abs(k.days_left) + ' days overdue' : k.status === 'revoked' ? 'revoked' : k.days_left + ' days left';
export const pct = k => Math.max(0, Math.min(1, (k.rotate_by - k.created_at) > 0 ? 1 - (k.rotate_by - Date.now()) / (k.rotate_by - k.created_at) : 1));
export const when = t => { const d = Math.round((Date.now() - t) / 864e5); return d <= 0 ? 'today' : d + 'd ago'; };
export const kindText = a => ({ overdue: 'Overdue for rotation', 'due-soon': 'Rotation due soon', 'leak-found': 'Key found in a file', 'decoy-tripped': 'Decoy key was used' }[a.kind] || a.kind);
/* Scan text locally. Only rule, line and fingerprint come back. Then ask the server if a fingerprint is a registered key (fp and rule only). */
export async function scanAndReport(text, report) {
  const found = await scanText(text), out = [];
  for (const f of found) { let m = null; if (report) { try { m = await api('leak/report', { fp: f.fp, rule: f.rule }); } catch {} } out.push({ ...f, matched: !!(m && m.matched), site: m && m.site }); }
  return out;
}
export const importCsv = (csv, dry) => api('import', { csv, dry_run: dry });
export const SAMPLE_CSV = 'site,fp,owner\nshop.example,5e1f00d2,Priya\nmail.example,7a7a7a7a,Ops team\nbad-row.example,nothex,Dev team';
export const FOOT = '© 2026 Lakshan I R · Demo on fake data · No key is ever stored';
export function wire(render) { const go = async () => { try { render(await load()); } catch (e) { document.body.insertAdjacentHTML('afterbegin', '<p style="padding:20px">Could not load: ' + esc(e.message) + '</p>'); } }; window.refresh = go; go(); return go; }
