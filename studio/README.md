# Ingato Studio — combined shell (test build)

One visual system for the two surfaces Lakshan asked to wire together:

- **Token Studio** — creates a Cloudflare API token from a plain-words need, shows the value once.
- **Ingato** — the register: fingerprint, site, rotate-by date, status from the clock, hash-chained log.

The register never receives the token value. Only `sha256(value)[0:8]` crosses over.

## Files

```
index.html                     one page, four surfaces (Create, Register, Policy, Settings)
assets/kit.css                 base design system
assets/kit-refine.css          refinement layer: the system the live workboard uses (see Design)
assets/app.js                  flows + the register rules
functions/_middleware.js       PageGate stub (same stub Ingato uses), fails closed
functions/api/cf/[[path]].js   same-origin relay to api.cloudflare.com, allowlisted paths
functions/api/registry/[[path]].js   handoff: Studio -> Ingato (or explicit "not wired")
_headers                       CSP, no-store, frame-deny
```

## Design

The visual system is taken from the live `lakshanworkboard.pages.dev` build (17 Dec 2026), read
from its own CSS rather than imitated: SF Pro on a 13px base, 17px section titles and 26px page
titles, 52px glass toolbar (saturate 1.8 / blur 20), 232px translucent rail (blur 30), panels at
10px radius on a 1px hairline with no drop shadow, 28px pill controls and 7px inputs, 10px
uppercase eyebrows in amber, 11px tinted status badges, 10px uppercase table heads, and the 62px
liquid-glass dock below 900px. `assets/kit-refine.css` holds that layer on top of `kit.css`.

Colour stays Ingato's own: Paper + Royal Blue in light, Canvas + Cornflower in dark, no green.

## What is real in this build

- The relay contract and its guards (origin, path allowlist, bearer shape).
- Account listing, permission suggestion, token create payload, one-time reveal, fingerprint.
- Ingato's rules, re-implemented in `assets/app.js` from `functions/_lib/core.js`: `POLICY`
  (90-day max age, 14-day reminder, 72-hour overlap), `status()` computed from the clock,
  one live key per site, hash-chained log with `prev`/`hash` and a full re-verify.
- The gate stub covers every path, `/api/*` included, so the relay cannot be reached without
  passing PageGate. That is the same stub Ingato ships.

## What is stubbed

- The register store is the browser (`localStorage`), clearly labelled "sample register" /
  "local register". The merged build swaps that store for Ingato's own `core.js` on D1.
- Ingato is not called from here yet. `/api/registry/register` forwards only when
  `INGATO_URL` and `INGATO_SERVICE_TOKEN` are set as Pages secrets; otherwise it answers
  `{mode:"local", reachable:false}` and the page says "not registered", never "registered".

## Wiring Ingato (no new secret for the owner)

1. Create one PageGate **agent key** scoped to Ingato on the shared gate service.
   The gate already accepts `Authorization: Bearer <agent key>` and skips the login form.
2. Store it as `INGATO_SERVICE_TOKEN` on this deployment, plus `INGATO_URL=https://ingato.pages.dev`.
3. This function posts to `/api/register` with `origin: https://ingato.pages.dev` (Ingato's
   same-origin guard) and the agent key. Ingato needs no code change.
4. When the two become one app, delete the proxy and call `register()` in-process. No key at all.

If Ingato does not answer, the answer is `{ok:false, reachable:false}` and the strip reads
"not registered". Nothing is ever shown as registered unless Ingato said so.

## Deploy

```bash
npm i -g wrangler
wrangler pages deploy . --project-name <project> --branch <branch>
```
A branch deploy gives `<branch>.<project>.pages.dev` and leaves the project's production
deployment alone. The project needs the `PAGEGATE` service binding for the gate stub to work;
without it the stub answers 503 by design.

## Screenshots

`/downloads/shots/` — create, review, token, register, registry, key detail and policy, at
390 and 1440, light and dark, taken from a local server with headless Chrome.
