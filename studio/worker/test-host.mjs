/* The Ingato+ test host, as one Worker.

   His URL rule: production lives on pages.dev, test and demo live on a named workers.dev host. Pages
   deploys a functions/ directory for us; a Worker has to route by hand, so this file is that routing
   and nothing else. It imports the same handler modules the Pages build uses, so the two hosts cannot
   drift apart in behaviour.

   No gate stub is imported here. A test host is ungated by not shipping the gate, never by a switch. */

import * as registry from '../functions/api/registry/[[path]].js';
import * as alerts from '../functions/api/alerts/[[path]].js';
import * as imports from '../functions/api/import/[[path]].js';
import * as cf from '../functions/api/cf/[[path]].js';
import * as scan from '../functions/api/scan/[[path]].js';
import * as studio from '../functions/api/studio/[[path]].js';
import * as runner from '../functions/api/runner/[[path]].js';
import * as diagnostics from '../functions/api/diagnostics.js';
import * as health from '../functions/api/health.js';

/* Longest prefix first: /api/runner must win over a bare /api.
   Every handler the Pages build routes automatically has to be listed here by hand. A new file under
   functions/api/ is reachable on Pages the moment it exists and unreachable on this host until it is
   added below, which is how /api/health first shipped to a host that answered it with the app shell. */
export const ROUTES = [
  ['/api/health', health],
  ['/api/diagnostics', diagnostics],
  ['/api/registry', registry],
  ['/api/alerts', alerts],
  ['/api/import', imports],
  ['/api/cf', cf],
  ['/api/scan', scan],
  ['/api/studio', studio],
  ['/api/runner', runner],
];

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    for (const [prefix, mod] of ROUTES) {
      if (path === prefix || path.startsWith(prefix + '/')) {
        const rest = path.slice(prefix.length).replace(/^\/+/, '');
        const params = { path: rest ? rest.split('/') : [] };
        return mod.onRequest({ request, env, params, next: () => env.ASSETS.fetch(request), data: {} });
      }
    }

    /* An API path with no handler is a 404 in JSON. Answering it with the app shell, or with a redirect
       to one, tells a caller its path was handled when it was not, which is how /api/zzz came back 307. */
    if (path === '/api' || path.startsWith('/api/')) {
      return json({ ok: false, error: 'not found', path }, 404);
    }

    /* Anything that is not an API path is a static asset. A path with no file behind it gets the app
       shell, the way a Pages site falls back to index.html, so a deep link still opens the app. */
    const asset = await env.ASSETS.fetch(request);
    const looksLikeFile = /\.[a-z0-9]+$/i.test(path);
    /* A real file is served as it is. A miss, or the redirect the asset layer gives a directory path,
       gets the app shell, so a pasted URL opens the app instead of a 307. */
    const usable = asset.status !== 404 && !(asset.status >= 300 && asset.status < 400);
    if (looksLikeFile || usable) return asset;
    /* '/' rather than '/index.html': the asset layer redirects the file path to the root with a 307, so
       asking for the file by name returns the redirect instead of the page. */
    return env.ASSETS.fetch(new Request(new URL('/', url), request));
  },
};
