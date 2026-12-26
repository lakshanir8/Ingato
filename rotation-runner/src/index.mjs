/* The Worker: one cron trigger runs the pass, and one plain GET answers whether the runner is configured.
   No D1, no KV, no Durable Object: the schedule lives in Ingato, the token names live at the provider, and the
   only thing that has to survive a crash is the order of the steps in rotate.mjs. */
import { readConfig } from './config.mjs';
import { createIngato } from './ingato.mjs';
import { providerSet } from './providers/index.mjs';
import { runOnce } from './rotate.mjs';
import { makeLog } from './log.mjs';

export default {
  async scheduled(controller, env, ctx) {
    const run = pass(env);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(run);
    await run;
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    /* A scheduled job outside Cloudflare drives the pass: this account's free plan has no cron trigger
       left for this Worker, so a GitHub Actions schedule posts here instead. The route is the only way in
       and it needs its own bearer token, which is a secret and is compared through digests. */
    if (request.method === 'POST' && url.pathname === '/run') {
      if (!(await runTokenOk(env, request.headers.get('authorization')))) return json({ ok: false, error: 'run token required' }, 401);
      const summary = await pass(env);
      if (!summary) return json({ ok: false, error: 'the runner is not configured, so nothing ran', problems: readConfig(env).problems }, 503);
      /* Counts only. No key value ever reaches a response, a log line or Ingato. */
      return json({ ok: summary.failed.length === 0, rotated: summary.rotated.length, retired: summary.retired.length, removed: summary.removed.length, warned: summary.warned.length, failed: summary.failed.length });
    }
    if (request.method !== 'GET' || (url.pathname !== '/' && url.pathname !== '/health')) return json({ ok: false, error: 'not found' }, 404);
    const config = readConfig(env);
    /* Configuration only: no site list, no credential, nothing that came from Ingato. */
    return json({ ok: config.problems.length === 0, problems: config.problems, sites: config.sites.length }, config.problems.length ? 503 : 200);
  },
};

export async function pass(env) {
  const log = makeLog();
  const config = readConfig(env);
  if (config.problems.length) { log.error('config-invalid', { problems: config.problems }); return null; }
  const providers = providerSet({ config, env });
  for (const p of providers.problems) log.error('provider-unavailable', p);
  const ingato = createIngato({ baseUrl: config.ingatoUrl, token: config.rotationToken });
  const summary = await runOnce({ config, ingato, providers, now: Date.now(), log });
  log.info('run-done', { rotated: summary.rotated.length, retired: summary.retired.length, removed: summary.removed.length, warned: summary.warned.length, failed: summary.failed.length });
  return summary;
}

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/* Constant time over digests: a wrong token cannot be found by timing, and an unset secret lets nobody in. */
export async function runTokenOk(env, header) {
  const stored = String((env && env.RUNNER_RUN_TOKEN) || '').trim();
  if (stored.length < 20) return false;
  const m = /^Bearer\s+(\S{20,})$/.exec(String(header || ''));
  if (!m) return false;
  const enc = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(stored)));
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(m[1])));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
