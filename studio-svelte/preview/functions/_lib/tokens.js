/* The Cloudflare provider, behind one interface with two implementations: a mock that answers in
   Cloudflare's documented shapes, and the live API. The browser always calls the same paths, so the
   interface is written once and the flow that runs against the mock is the flow that will run live.

   The live path stays shut until it is authorised: CF_PROVIDER=live AND CF_LIVE_AUTHORISED=1, both
   set by whoever deploys. Anything else is the mock, or an explicit refusal. The bootstrap credential
   is the owner's own, travels in the Authorization header from the browser, and is never stored,
   logged or cached here. */
import { createMockCloudflare } from './cf-mock.js';

export const mock = createMockCloudflare();

/* Only these paths are reachable, mock or live. The roll path (PUT .../value) and DELETE were missing
   from the first relay, which made rotation impossible through it. */
export const ALLOW = [
  /^accounts$/,
  /^accounts\/[0-9a-f]{32}\/tokens$/,
  /^accounts\/[0-9a-f]{32}\/tokens\/[A-Za-z0-9_-]+$/,
  /^accounts\/[0-9a-f]{32}\/tokens\/[A-Za-z0-9_-]+\/value$/,
  /^user\/tokens\/verify$/,
  /^user\/tokens\/permission_groups(\?.*)?$/,
];

const LIVE_BASE = 'https://api.cloudflare.com/client/v4/';

async function liveHandle({ method, path, query = '', bearer, body }) {
  const headers = { authorization: 'Bearer ' + bearer, accept: 'application/json' };
  if (body != null) headers['content-type'] = 'application/json';
  try {
    const up = await fetch(LIVE_BASE + path + query, {
      method, headers,
      body: body == null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const text = await up.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = { success: up.ok, errors: [{ code: 0, message: 'Cloudflare did not answer with JSON' }], messages: [], result: null }; }
    return { status: up.status, body: parsed };
  } catch (e) {
    return { status: 502, body: { success: false, errors: [{ code: 0, message: 'Cloudflare did not answer: ' + (e.name || 'network error') }], messages: [], result: null } };
  }
}

export function cfProvider(env = {}) {
  const want = String(env.CF_PROVIDER || 'mock').toLowerCase();
  if (want === 'mock') return { kind: 'mock', handle: args => mock.handle(args) };
  if (want === 'live') {
    if (String(env.CF_LIVE_AUTHORISED || '') !== '1') return { kind: 'locked', reason: 'live_not_authorised' };
    return { kind: 'live', handle: liveHandle };
  }
  return { kind: 'locked', reason: 'unknown_provider' };
}
