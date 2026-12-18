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
