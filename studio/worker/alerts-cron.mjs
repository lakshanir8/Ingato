/* The clock behind the alerts.

   Pages Functions have no cron, so this Worker is the clock: every fifteen minutes it calls the
   site's own run endpoint with the operator's secret. It holds no keys, no destinations and no
   logic — all of that is in the site, behind D1 — so a Worker that is down sends nothing rather
   than something wrong.

   Deploy (free plan, no card):
     cd studio/worker
     npx wrangler deploy
     npx wrangler secret put ALERTS_CRON_SECRET     # same value as the Pages project's variable
   and set SITE_URL in wrangler.toml to the deployment the register runs on. */

export default {
  async scheduled(event, env, ctx) {
    if (!env.SITE_URL || !env.ALERTS_CRON_SECRET) return;
    const url = String(env.SITE_URL).replace(/\/+$/, '') + '/api/alerts/run';
    ctx.waitUntil(fetch(url, {
      method: 'POST',
      headers: { 'x-ingato-cron': env.ALERTS_CRON_SECRET, accept: 'application/json' },
    }).then(r => r.text()).catch(() => ''));
  },
};
