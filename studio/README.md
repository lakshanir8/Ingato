# Ingato Studio

## Shell (17 Dec, latest)

The shell replicates the home-page reference Lakshan sent at 23:47, with the 23:48 correction: PageGate is the only door and the studio has no sign-in screen of its own. A rail at 22.5% of the width (297px of 1320) with its own lighter ground holds the mark and a search glyph, six nav rows in three groups, the active row filled, and the PageGate identity chip pinned at the bottom with the appearance switch. The main panel sits one step above the ground on a hairline, with a serif greeting, one muted question line, a search field and a square create button in the same band, then Pinned (three keys) and All keys as a three-column grid. Register, Create, Log, Policy and Settings keep the ledger layout inside the same panel.

The palette is a neutral system: near-black ground, rail and panel one step apart, hairlines at 8% white, no gradients and no shadows. Light is that system inverted. Royal Blue and Cornflower are not used in the UI.

Identity is PageGate only. There is no sign-in screen in the studio; the middleware gate is the door, and the role shown in the rail comes from the session. Create, rotate and revoke carry `data-lock` badges (`owner` / `editor`) that name the role the gate requires.

## Design

- **Rail, 900px and up.** 22.5% of the width (297px of 1320), its own lighter ground: the mark and wordmark with a search glyph on one row, then six nav rows in three groups, Account (Home, Create), Keys (Register, with a live count, and Log), Administration (Policy, Settings), 34px above each group label. The active row is a filled rounded rectangle. The identity chip sits at the bottom with a round avatar, the name, the muted role line and a sign-out glyph.
- **Under 900px.** The two-row phone bar is gone. One sticky row holds the brand and the search glyph; navigation is a floating bottom pill: inset 14px from the sides and 12px from the bottom plus the safe area, full pill radius, translucent with a backdrop blur, one hairline border, near-opaque (98.5%) so key rows passing under it cannot be read. Four slots only, equal width, icon over a small label, with a filled tint that slides to the active slot: Home, Create, Register (its count rides the badge) and More. Log, Policy and Settings live behind More, which opens a bottom sheet in the app's own surface tokens, not a browser dialog: same panel ground, hairline, 16px radius, 46px rows with the glyph, the label and a muted descriptor, and a scrim that closes on tap or Escape. The More slot reads as pressed while its sheet is open, and a surface opened from the sheet keeps More tinted. Every surface clears the pill with 100px of bottom padding plus the safe area, so nothing ends underneath it.
- **Pill scroll behaviour.** One switch in `assets/app.js`: `const DOCK_HIDE_ON_SCROLL = true`. With it true the pill hides on a downward scroll past 6px and returns on any upward scroll. It never hides while a field has focus or the keyboard is up (a focused input, textarea, select or contenteditable keeps it visible), it returns on `focusin`, and it stays visible while the page is within 40px of the top.
- **Home.** A serif greeting (`ui-serif`, New York, Georgia) at 44px on a 1320 viewport, one muted question line, search and the square create button in the same band, then Pinned (three keys, 210x128, 44px tile) and All keys as three columns of 26px tile plus name with a status dot.
- **Type and surfaces.** Serif only for the greeting and surface headings; everything else sans at 13 to 15px, bold only on names and section labels. Panels on hairlines, 12 to 14px radii, no shadows. `assets/kit.css` is the base system, `assets/kit-refine.css` is the shell layer, and `assets/kit-reference.css` carries the neutral token set and the exact reference shell, loaded last.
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
assets/kit-reference.css       neutral token set and the exact reference shell, loaded last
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
