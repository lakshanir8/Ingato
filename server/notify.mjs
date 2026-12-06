/* Reminder webhook for the self-hosted server. OFF unless PGK_NOTIFY_WEBHOOK_URL is set. You point it at a receiver you control
   (a Slack or Discord incoming webhook, ntfy, your own script). Each overdue or due-soon key is sent at most once per UTC day.
   Payload: service, a ready-made "text" and "content" line, and for each key: kind, site, fingerprint, days_left. No key value exists to leak.
   PGK_NOTIFY_SECRET adds an HMAC-SHA256 signature header. PGK_NOTIFY_EVERY_MIN sets the check interval (default 60, minimum 5). */
import { createHmac } from 'node:crypto';
import * as C from '../functions/_lib/core.js';
export function createNotifier(env, db, fetchImpl = fetch) {
  const url = env.PGK_NOTIFY_WEBHOOK_URL, secret = env.PGK_NOTIFY_SECRET, every = Math.max(5, Number(env.PGK_NOTIFY_EVERY_MIN || 60)); let timer = null;
  async function tick(now = Date.now()) {
    if (!url) return { sent: 0, note: 'no webhook configured' };
    await C.init(db); const day = new Date(now).toISOString().slice(0, 10), st = await C.state(db, now), fresh = [];
    for (const r of st.reminders) if (!(await db.prepare('SELECT 1 x FROM pgk_notified WHERE k=?').bind(r.fp + ':' + r.kind + ':' + day).first())) fresh.push(r);
    if (!fresh.length) return { sent: 0, note: 'nothing new today' };
    const lines = fresh.map(r => (r.kind === 'overdue' ? 'OVERDUE: ' : 'Rotate soon: ') + r.site + ' (key ' + r.fp + ', ' + (r.kind === 'overdue' ? -r.days_left + ' days past' : r.days_left + ' days left') + ')');
    const body = JSON.stringify({ service: 'ingato', text: lines.join('\n'), content: lines.join('\n'), reminders: fresh.map(r => ({ kind: r.kind, site: r.site, fp: r.fp, days_left: r.days_left })) });
    const headers = { 'content-type': 'application/json' }; if (secret) headers['x-ingato-signature'] = createHmac('sha256', secret).update(body).digest('hex');
    try { const r = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(8000) }); if (!r.ok) return { sent: 0, error: 'HTTP ' + r.status }; }
    catch (e) { return { sent: 0, error: e.name || 'error' }; }
    for (const r of fresh) await db.prepare('INSERT INTO pgk_notified (k,ts) VALUES (?,?)').bind(r.fp + ':' + r.kind + ':' + day, now).run().catch(() => {});
    await db.prepare('DELETE FROM pgk_notified WHERE ts<?').bind(now - 3 * 864e5).run();
    return { sent: fresh.length };
  }
  return { enabled: () => !!url, tick, start() { if (url) { timer = setInterval(() => tick().catch(() => {}), every * 60000); timer.unref(); setTimeout(() => tick().catch(() => {}), 5000).unref(); } }, stop() { if (timer) clearInterval(timer); } };
}
