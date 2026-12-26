/* Alerts: settings, one confirmed test, and the run a cron calls.

   Three gates stand between this code and a message in his inbox:
   1. a channel is armed only when it is switched on AND has a destination;
   2. a run only happens with allowSend, which only the cron path passes, and that path also needs
      ALERTS_LIVE=1 and the operator's own secret in the header;
   3. a test send needs the request body to carry the confirmation phrase.
   Nothing here sends during a build unless the operator asks for it by name. */

import { defaultSettings, validateSettings, runAlerts, deliver, armedChannels, buildAlert, LIMITS } from '../../../assets/engine/alerts.js';
import { fp8 } from '../../../assets/engine/hash.js';
import { json, fail, originOk, readJson, ensureSchema, loadSettings, saveSettings, storeFor, registerState, NO_DB } from '../../_lib/http.js';

const TEST_CONFIRM = 'send test now';

export async function onRequest({ request, env, params }) {
  const parts = (Array.isArray(params.path) ? params.path : [params.path || '']).filter(Boolean);
  const route = parts.join('/');
  const method = request.method.toUpperCase();

  if (!env || !env.DB) return fail(NO_DB, 503, { fix: 'bind the D1 database as DB; alerts cannot store a destination or a cap without it' });

  try {
    if (route === 'settings' && method === 'GET') {
      /* The table is created on first use. A read that came before any write answered
         "no such table: alert_settings", which a first-time visitor would see as a broken page. */
      await ensureSchema(env);
      const stored = await loadSettings(env);
      const { settings, errors, warnings } = validateSettings(stored || defaultSettings());
      return json({ ok: true, settings: publicSettings(settings), errors, warnings, armed: armedChannels(settings), limits: { maxPerDay: LIMITS.maxPerDay, gapHours: LIMITS.gapHours, attempts: LIMITS.attempts } });
    }

    if (route === 'settings' && (method === 'PUT' || method === 'POST')) {
      if (!originOk(request)) return fail('origin', 403, { fix: 'save from the page itself; the Origin header must match this site' });
      const body = await readJson(request);
      const { ok, settings, errors, warnings } = validateSettings(body.settings || body);
      if (!ok) return json({ ok: false, error: 'settings not saved', errors, warnings, settings: publicSettings(settings) }, 422);
      await ensureSchema(env);
      await saveSettings(env, settings);
      return json({ ok: true, settings: publicSettings(settings), warnings, armed: armedChannels(settings) });
    }

    if (route === 'test' && method === 'POST') {
      if (!originOk(request)) return fail('origin', 403);
      const body = await readJson(request);
      if (String(body.confirm || '').trim().toLowerCase() !== TEST_CONFIRM) {
        return json({ ok: false, error: 'not sent', need: `type "${TEST_CONFIRM}" to send a real message`, fix: 'a test leaves the page, so it needs your word every time' }, 428);
      }
      const stored = (await loadSettings(env)) || defaultSettings();
      const { settings, errors } = validateSettings(stored);
      if (errors.length) return json({ ok: false, error: 'settings are not valid', errors }, 422);
      const armed = armedChannels(settings);
      if (!armed.length) return fail('no channel has a destination', 422, { fix: 'set a destination on one channel and switch it on' });

      const testKey = { fp: await fp8('ingato-test-' + Date.now()), label: 'Test alert', site: 'ingato', rotate_by: Date.now() + 3 * 864e5 };
      const payload = buildAlert(testKey, 'due_soon', Date.now());
      const results = [];
      for (const channel of armed) results.push(await deliver(channel, settings, payload, { env }));
      const anyOk = results.some(r => r.ok);
      const store = storeFor(env);
      for (const r of results) await store.record({ at: Date.now(), channel: r.channel, fp: testKey.fp, label: testKey.label, site: testKey.site, kind: 'test', ok: r.ok, status: r.status, attempts: r.attempts, error: r.error || '' });
      return json({ ok: anyOk, results }, anyOk ? 200 : 502);
    }

    if (route === 'run' && method === 'POST') {
      const secret = String(env.ALERTS_CRON_SECRET || '');
      if (!secret || request.headers.get('x-ingato-cron') !== secret) return fail('cron secret', 403);
      if (String(env.ALERTS_LIVE || '') !== '1') return fail('alerts are not armed on this deployment', 409, { fix: 'set ALERTS_LIVE=1 only when you want the schedule to send' });
      const stored = (await loadSettings(env)) || defaultSettings();
      const reg = await registerState(request, env);
      if (!reg.ok) return fail('no register to read: ' + reg.error, 503);
      const report = await runAlerts({ keys: reg.keys, settings: stored, store: storeFor(env), env, allowSend: true });
      return json({ ok: true, report });
    }

    if (route === 'log' && method === 'GET') {
      await ensureSchema(env);
      const rows = await storeFor(env).recent(50);
      return json({ ok: true, rows });
    }

    return fail('unknown route', 404, { routes: ['GET settings', 'POST settings', 'POST test', 'POST run', 'GET log'] });
  } catch (err) {
    return fail(String(err && err.message || err), 500);
  }
}

/* The provider key lives in the environment, so it is not part of the settings document and never
   appears in this answer. */
function publicSettings(s) { return s; }
