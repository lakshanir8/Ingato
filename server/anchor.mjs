/* Anchoring for the self-hosted server. Sends or writes ONLY: service name, seq, count, head hash, time. Never a key, fingerprint or site.
   OFF unless you set a target. Targets: PGK_ANCHOR_FILE (append a line to a file, ideally on another disk or a synced folder)
   and PGK_ANCHOR_WEBHOOK_URL (POST JSON; optional PGK_ANCHOR_SECRET adds an HMAC-SHA256 signature header).
   PGK_ANCHOR_EVERY_MIN > 0 anchors on a timer, only when the log head changed. Nothing here emails or messages anyone. */
import { appendFileSync, readFileSync, existsSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import * as C from '../functions/_lib/core.js';
export function createAnchorer(env, db, fetchImpl = fetch) {
  const file = env.PGK_ANCHOR_FILE, url = env.PGK_ANCHOR_WEBHOOK_URL, secret = env.PGK_ANCHOR_SECRET, every = Number(env.PGK_ANCHOR_EVERY_MIN || 0);
  let lastSeq = -1, timer = null;
  const enabled = () => !!(file || url);
  async function anchorNow(force = false) {
    if (!enabled()) return { sent: [], note: 'no anchor target configured' };
    await C.init(db);
    const h = await C.head(db); if (!force && h.seq === lastSeq) return { sent: [], note: 'head unchanged' };
    const rec = { service: 'ingato', seq: h.seq, count: h.count, hash: h.hash, ts: new Date().toISOString() }, line = JSON.stringify(rec), sent = [], errors = [];
    if (file) { try { appendFileSync(file, line + '\n'); sent.push('file'); } catch (e) { errors.push('file: ' + e.code); } }
    if (url) {
      try {
        const headers = { 'content-type': 'application/json' }; if (secret) headers['x-ingato-signature'] = createHmac('sha256', secret).update(line).digest('hex');
        const r = await fetchImpl(url, { method: 'POST', headers, body: line, signal: AbortSignal.timeout(8000) });
        if (r.ok) sent.push('webhook'); else errors.push('webhook: HTTP ' + r.status);
      } catch (e) { errors.push('webhook: ' + (e.name || 'error')); }
    }
    if (sent.length) lastSeq = h.seq;
    return { anchor: rec, sent, errors };
  }
  const fromFile = () => (file && existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { const o = JSON.parse(l); return [{ seq: o.seq, hash: o.hash }]; } catch { return []; } }) : []);
  return {
    enabled, anchorNow, targets: () => ({ file: !!file, webhook: !!url, every_min: every }),
    checkFile: async () => (file ? C.checkAnchors(db, fromFile()) : { ok: false, problems: [{ problem: 'PGK_ANCHOR_FILE not set' }] }),
    start() { if (every > 0 && enabled()) { timer = setInterval(() => anchorNow().catch(() => {}), every * 60000); timer.unref(); } },
    stop() { if (timer) clearInterval(timer); },
  };
}
