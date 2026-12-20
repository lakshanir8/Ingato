/* Diagnostics: the questions a person actually asks when something looks wrong, answered by the
   server that would fail, not by the page guessing.

   Every check reports what it asked, whether it worked, how long it took and what to do when it did
   not. Nothing here returns a secret: the rotation token is reported as configured or not, never by
   value, and the register's rows are counted, not listed. */
import * as S from '../_lib/store.js';
import { J, loadSettings, nowOf } from '../_lib/http.js';

const timed = async (fn) => {
  const at = Date.now();
  try {
    const value = await fn();
    return { ok: true, value, ms: Date.now() - at };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), ms: Date.now() - at };
  }
};

export async function onRequest({ request, env }) {
  const db = env && env.DB;
  const now = nowOf(env);
  const checks = [];

  const add = (name, label, r, extra = {}) => checks.push({
    name, label, ok: !!r.ok, ms: r.ms,
    detail: r.ok ? (typeof extra.detail === 'function' ? extra.detail(r.value) : (extra.detail || '')) : (r.error || 'failed'),
    fix: r.ok ? '' : (extra.fix || ''),
  });

  add('database', 'The register database answers', await timed(async () => {
    if (!db) throw new Error('no database is bound to this deployment');
    await S.init(db);
    return Number((await db.prepare('SELECT COUNT(*) AS n FROM pgk_keys').first())?.n || 0);
  }), { detail: n => n + (n === 1 ? ' key on file' : ' keys on file'), fix: 'bind the D1 database as DB in the Pages project, then redeploy' });

  add('register', 'The register answers its own state', await timed(async () => {
    if (!db) throw new Error('no database is bound to this deployment');
    const st = await S.state(db, now);
    return st.counts;
  }), { detail: c => `${c.active} active, ${c.due_soon} due soon, ${c.overdue} overdue`, fix: 'a register that cannot answer its own state is a deployment problem, not a data one' });

  add('chain', 'The audit chain verifies', await timed(async () => {
    if (!db) throw new Error('no database is bound to this deployment');
    const c = await S.verifyChain(db);
    if (!c.ok) throw new Error('the chain does not verify: ' + (c.error || 'a row was changed'));
    return c.count;
  }), { detail: n => n + (n === 1 ? ' row verified' : ' rows verified'), fix: 'an audit chain that does not verify means a log row was edited after it was written' });

  const settings = await timed(() => loadSettings(env));
  const armed = settings.ok && settings.value ? Object.entries(settings.value).filter(([k, v]) => (k === 'webhook' || k === 'email' || k === 'chat') && v && v.on).map(([k]) => k) : [];
  checks.push({
    name: 'alerts', label: 'Alerts are readable', ok: !!settings.ok, ms: settings.ms,
    detail: settings.ok ? (armed.length ? 'armed: ' + armed.join(', ') : 'no channel armed') : (settings.error || 'failed'),
    fix: settings.ok ? '' : 'open Alerts and save a channel; a first read sets up the table',
  });

  const digest = String((env && env.PGK_ROTATION_TOKEN_SHA256) || '').trim();
  checks.push({
    name: 'runner', label: 'The rotation runner may read the schedule',
    ok: /^[0-9a-f]{64}$/i.test(digest), ms: 0,
    detail: /^[0-9a-f]{64}$/i.test(digest) ? 'a runner token is on file (its digest only)' : 'no runner token on file',
    fix: /^[0-9a-f]{64}$/i.test(digest) ? '' : 'set PGK_ROTATION_TOKEN_SHA256 to the sha256 of the runner\'s token',
  });

  /* A binding is not the same thing as a gate: the stub that uses it is shipped or left out at deploy
     time, and no function can see which. So this row reports the binding and says so, rather than
     claiming the site is gated or ungated. */
  const hasGate = !!(env && env.PAGEGATE && typeof env.PAGEGATE.fetch === 'function');
  checks.push({
    name: 'gate', label: 'An access gate binding is configured',
    ok: true, ms: 0,
    detail: hasGate
      ? 'the binding is here; whether the stub ships is decided at deploy time, and test hosts ship without it'
      : 'no binding: every visitor reaches the app, which is right for a test host and wrong for the live one',
    fix: '',
  });

  const failed = checks.filter(c => !c.ok).length;
  return J({ ok: failed === 0, now, failed, checks });
}
