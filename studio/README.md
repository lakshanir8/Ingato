# Ingato Studio

## Shell (17 Dec, latest)

The shell is its own thing now, built to the home-page reference Lakshan sent at 23:47 and corrected at 23:48: a 248px left rail with the mark and a search glyph, nav grouped under Account / Keys / Administration, the active row filled, and the PageGate identity chip pinned at the bottom with the appearance switch. Home is the register: a serif greeting, a one-line question, search plus Create token in the same band, Pinned (three most recent keys) and All keys as a grid. Register, Create, Policy and Settings keep the ledger layout.

Identity is PageGate only. There is no sign-in screen in the studio; the middleware gate is the door, and the role shown in the rail comes from the session. Create, rotate and revoke carry `data-lock` badges (`owner` / `editor`) that name the role the gate requires.

## Design

- **Rail, 900px and up.** 248px wide: the mark and wordmark with a search glyph, then six nav rows in three groups, Account (Home, Create), Keys (Register, with a live count, and Log), Administration (Policy, Settings). The active row is filled, not tinted.
- **Under 900px.** The rail becomes a top bar and the same six items turn into a horizontal row that scrolls sideways. No dock.
- **Home.** A serif greeting (`ui-serif`, New York, Georgia) over a one-line question, search and Create token in the same band, then Pinned (the three most recent keys) and All keys as a grid.
- **Type and surfaces.** SF Pro on a 13px base, panels on hairlines, pill controls, amber eyebrows, tinted status badges. `assets/kit.css` is the base system; `assets/kit-refine.css` is the shell layer on top of it.
- **Identity.** PageGate is the only door. The rail carries the PageGate identity chip (name, `PageGate · owner`) and the System / Light / Dark switch. The gate stub answers 503 when the binding is missing, so no page renders ungated.
- **Words.** Sample, local and live stay separate; a key is never shown as registered unless Ingato said so.

One visual system for the two surfaces Lakshan asked to wire together:

- **Token Studio** — creates a Cloudflare API token from a plain-words need, shows the value once.
- **Ingato** — the register: fingerprint, site, rotate-by date, status from the clock, hash-chained log.

The register never receives the token value. Only `sha256(value)[0:8]` crosses over.

## Files

```
index.html                     one page, six surfaces (Home, Create, Register, Log, Policy, Settings)
assets/kit.css                 base design system: type, colour, controls
assets/kit-refine.css          shell layer: rail, greeting band, pinned and all-keys grid, phone nav
assets/app.js                  flows + the register rules
functions/_middleware.js       PageGate stub (same stub Ingato uses), fails closed
functions/api/cf/[[path]].js   same-origin relay to api.cloudflare.com, allowlisted paths
functions/api/registry/[[path]].js   handoff: Studio -> Ingato (or explicit "not wired")
_headers                       CSP, no-store, frame-deny
```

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
