# Ingato Studio

Working name, not final. Two products in one shell: **Token Studio** creates a Cloudflare API
token from a plain-words need and shows the value once; **Ingato** keeps the register
(fingerprint, site, rotate-by date, status from the clock, hash-chained log). The register never
receives the token value — only `sha256(value)[0:8]` crosses over.

The register comes with the backend, not with this build: `functions/api/registry/` answers `mode`
(with the store and the provider it runs on), and takes `register` and `rotate`. This build is the
page and the shell; it calls those endpoints at the same origin and ships none of them. The token
studio has a relay:
`functions/api/cf/` forwards to Cloudflare with the bootstrap token you paste, which lives in the
tab and is never stored. Where neither is configured the page falls back to the register in this
browser and the studio's mock fixtures, and both say so on screen. A rotation is two calls: the
studio mints the replacement, then `/api/registry/rotate` records the new digest; a failed second
call keeps the value on screen and the same button retries it, and a retry after a success answers
`409 already registered`, which counts as done.

## What this build is

A parity rebuild against the measured Pocket ID capture, not against an impression of it. Three
files drove every value:

| file | what it gave |
|---|---|
| `TOKENS.json` | 122 semantic variables per theme (light, dark, system) |
| `icons/INDEX.json` + the icon files | the icon library, 162 entries, 107 observed live and 55 source-only |
| `SCREEN-SPECS.json` / `COMPONENTS.md` | measured boxes and computed styles per screen, the component and state inventory |

Ingato's own values were replaced with these rather than mapped onto them. Ingato keeps its own
content, its six surfaces and its rules.

## Layout: two real layouts, not one squeezed

**Desktop, 900px and up.** A flex row inset 8px with an 8px gutter. Sidebar 256 × `calc(100dvh - 16px)`,
sticky at top 8, radius 30, `bg-sidebar/60` behind a 34px blur, 1px inset hairline, padding
16/12/12. Brand row, three nav groups (Account, Keys, Administration) with 13px/600 labels at
`0 16px 8px`, nav rows 36px tall with radius 12.5 and a 20px icon, the active row filled. Bottom
cluster: appearance switch, identity chip 36px tall, collapse button. Main starts at x272, padding
48/40/80, content column 1120, so the first heading sits at exactly [312, 48].

**Phone, under 900px.** A 52px sticky header (`bg-sidebar`) with the mark, the wordmark and the
identity avatar. Main at 24/16/80. Navigation is a floating bottom pill: inset 14px, 12px above the
safe area, radius 30, `bg-surface-raised`, 1px hairline, a 34px backdrop blur and a tint strong
enough that a row passing under it cannot be read. Four slots, equal width, icon over label:
Home, Create, Register (count on the badge), More. More opens a sheet in the app's own tokens —
Log, Policy, Settings, plus the appearance switch — never a native dialog. Every surface clears the
pill with 148px of bottom padding, and a ground fade sits under the pill's footprint so a row
passing beneath it dissolves into the ground before it reaches the pill's top edge — without it a
row's bottom edge still showed in the 12px band between the pill and the screen edge. The fade is
switched off with the pill (`body.dock-away`) and on any page short enough not to scroll
(`body.no-fade`).

**Pill behaviour.** One switch in `assets/app.js`: `const DOCK_HIDE_ON_SCROLL = true`. With it true
the pill hides on a downward scroll past 6px and returns on any upward scroll; it never hides while
a field has focus, on `focusin`, within 40px of the top, or in a viewport under 480px tall. Set it to
`false` and the pill simply stays put.

## Tokens: copied, not remapped

`assets/tokens.css` carries all 122 semantic variables verbatim for light, dark and system, plus the
font files. Three things are not in the token file and are named in the stylesheet where they are
declared:

- **Page ground** `rgb(240,240,240)` / `rgb(26,26,26)`. The token file has no page-background token —
  `--canvas` is the surface colour (white / #111111), and using it as the body ground flattened the
  sidebar in light mode. These are the measured `BODY` background colours from `SCREEN-SPECS`, so the
  archive supplies a value the token file does not contain. No token value is overridden.
- **Fill steps** `--fill-hover` (6%), `--fill-selected` (12%), `--fill-muted` (6%), `--fill-row-hover`
  (4%). The token file expresses these as Tailwind utilities over a colour-mix, not as variables.
- **Dock and sidebar shadows** are the measured `box-shadow` strings from the `ASIDE` and phone
  header boxes.

Nothing else is invented. Type, radii, spacing, colours and control heights all come from the token
file or a measured box, and each non-obvious rule in `shell.css` names the screen it came from.

## Icons

`assets/icons.svg` is a sprite of 32 symbols, each copied byte-for-byte from the icon library apart
from the outer `<svg>` wrapper. No glyph is hand-drawn. Every symbol carries a comment with its
library name, Solar name, evidence class and the product labels the capture attached to it. Eleven
have no observed product label — they are used for the meaning their Solar name states, and
`assets/icons/NOTICE.md` lists them along with the licences (Solar icon set by 480 Design, CC BY 4.0;
Pocket ID, BSD-2-Clause).

## What came straight from the files, and what was constructed

| straight from the files | constructed for Ingato |
|---|---|
| All 122 colour/type/space tokens | The Ingato wordmark and mark |
| Sidebar geometry, radius, blur, hairline, shadows | The four-slot pill and its More sheet (reference uses a drawer) |
| Nav row height, icon size, group label type | The theme switch placement (reference keeps it in Configuration) |
| Display and UI type steps, control heights, radii | The register row layout (reference's API-keys table is 2 columns; Ingato needs fingerprint, rotate-by and scope) |
| Card anatomy (radius 15, `bg-surface`, 1px inset hairline) | The stat strip and the policy blocks |
| Table header 40px on `surface-sunken`, body rows 52px | The log's chain view |
| Button and input anatomy (42px, radius 12.5, 14.93/500) | The relay, the register rules and the sample data |
| Focus ring at 3px | The bottom pill's blur and tint values |

## Wiring, navigation and the token studio (Dec 18, later round)

**Navigation is nine sections, and every one of them opens something real.** My account, My apps,
Activity, Audit log, Configuration (the five the reference keeps), Register, Create, Policy, and
Groups and APIs as honest empty states. Groups and APIs say what they will do and that they are not
built, with no mock data and no fake table. Clients does not get its own entry: our Register is that
page. Users folds into My account while there is one operator.

**The register is wired end to end.** Add a key (site, label, rotate-by date, fingerprint or a
minted one), edit the label and the rotate-by date under the 90-day cap, rotate through the token
studio or rotate the fingerprint alone, revoke with a confirmation, ping, filter by status, search,
export the whole register as JSON, and verify the hash chain. Each of those writes a log entry, and
the audit log filters by event kind.

**The token studio is its own section, on the mock path.** The module's relay
(`functions/api/cf/[[path]].js`) and its local harness (`dev/mock-server.js`, `dev/walkthrough.js`)
ship with the build. No live Cloudflare credential is in this build, so the page answers from the
same fixture shapes in the tab and the section header carries a **Mock Cloudflare** badge that says
so. The moment `/api/cf/__ping` answers as a relay, the badge reads **Live relay** and the same flow
calls Cloudflare through it. Minting registers the fingerprint and the rotate-by date; rotating from
the register opens the studio with the site filled in and retires the old fingerprint after the
overlap you choose.

**Two security surfaces sit under Security in the sidebar.** Leak scanner and Decoy keys, both reachable from the More
sheet on a phone. Neither is in the dock: the dock keeps its four slots.

**Appearance is one icon beside the avatar.** Tap for light or dark, hold (or right-click, or
Shift+F10) for the System / Light / Dark menu. System stays the default and stores nothing. The
segmented control survives on My account for anyone who prefers it, and the More sheet no longer
carries one.

**The launcher is My apps.** Greeting, search, a Pinned row of tiles and an All apps list. Every app
has a name, a site, a pin flag and a logo. The logo picker takes an image, resizes it to 128px,
measures its average luminance and picks the tile ground from it, so a white logo and a black logo
both read; an app with no logo shows a monogram from its name. Logos are stored as data URLs with
the record in this browser. Nothing is fetched from a remote host.

## Appearance: everything auto (Dec 18)

System is the default and the only thing a first visit gets. Nothing is stored, the `html` tag ships
with `data-theme="system"`, and `assets/tokens.css` plus `assets/shell.css` both carry a
`prefers-color-scheme: dark` block for that value, so the first paint already follows the device and
a live OS change re-themes the open page with no reload.

Light and Dark are overrides. Choosing one writes `ingato-studio-theme` to storage, and a small
inline script in the document head applies it before the stylesheets paint, so a returning visitor
never sees the wrong theme first. Choosing System again clears the stored value back to nothing.
`?theme=light|dark` still works for screenshots and does not persist.

## Audited against HIG and Material 3 (Dec 18)

Rules applied, with the page each came from, and what changed:

| Element | Rule | Was | Now |
|---|---|---|---|
| Light page ground and its four surfaces | His design language: light ground is warm white or cream, never plain white; dark is black, not deep green | measured neutral `rgb(240,240,240)`, white cards | cream `#F2EDE5`, warm-white cards `#FDFBF7`, warm sidebar, border and muted ink; dark untouched |
| Filter chips, appearance segments, icon buttons, sidebar rows, ghost buttons, account chip | HIG Buttons: "a button needs a hit region of at least 44x44 pt" | 36-42px boxes | visual size unchanged; a 44x44 hit region added as an overlay |
| Search and filter inputs | HIG Buttons, same 44pt region | 38px tall | 44px from 899px down; desktop keeps the measured 38-40 |
| Dock slots / sheet rows | HIG Buttons | 52px / 46px | already over 44, unchanged |
| Dock badge, step chips, small labels | HIG Typography: iOS minimum text size 11 pt | 10 / 10.5px | 11px |
| Stat numbers on phone | HIG Layout: visual hierarchy, most important first | equal to the page title (29.87px) | 24px, so title > stat > body holds |
| Bottom of the scroll area | HIG Layout: respect system-defined safe areas | flat 148px padding, flat fade | `calc(148px + env(safe-area-inset-bottom))`, fade likewise |
| Horizontal margins at tablet widths | M3 layout: 16dp margins compact, 24dp from medium | 16px at 768 | 24px from 600px up |
| Phone shell breakpoint | M3 breakpoints (compact/medium/expanded) and his "pill under 900px" | pill up to 1023px | pill to 899px, sidebar from 900px |
| More sheet | HIG Sheets: "Support swiping to dismiss a sheet" | scrim tap and Escape only | drag down to dismiss (72px, or a fast flick), verified closing |
| Dock visibility | HIG Tab bars: "Make sure the tab bar is visible when people navigate" | hid on downward scroll | stays visible by default; `DOCK_HIDE_ON_SCROLL` in `assets/app.js` turns the old behaviour back on |
| Sidebar footer identity | HIG Layout: alignment and hierarchy, one mark per thing | a user icon and an avatar next to the same name | one avatar, and the name and role now fit instead of truncating |

What the rules do not settle, left alone: the cream's exact value (any warm white satisfies the rule; this one is `#F2EDE5`); 768px is neither an Apple size class nor an M3 breakpoint, so the 24px margin there follows M3's medium tier; Apple's 49pt tab bar height has no meaning for a floating pill, so the pill keeps its measured 60px; M3's 8dp grid is not imposed on the measured anatomy, which has 36px rows and 13.67px tile gaps; and whether a rail or the pill is right between 900 and 1023px is a product choice, set to his "under 900" line.

## Departures from the reference, named

1. **No hamburger on phone.** Navigation is the pill, so the header carries no menu button.
2. **No sign-in screen, no logout route.** PageGate is the only door; the studio grows no auth of its own.
3. **Bottom padding 148px on phone** instead of 80, so nothing ends under the floating pill or
   inside the fade that sits beneath it (the pill occupies 72px, the fade 124px).
4. **No per-tile overflow menu.** The reference puts a `…` on each app tile; Ingato's tiles open the
   key, and an inert menu would promise actions that do not exist yet.
5. **The More sheet is a sheet, not a drawer.** Asked for explicitly: a popup sheet in both themes.
6. **Eyebrow labels instead of a breadcrumb** on inner surfaces. The reference shows
   `My account › API keys`; Ingato has one level, so a breadcrumb would be decorative.

## Surfaces

Home, Create, Register, Log, Policy, Settings. Register's status is computed from the clock on every
read; the log is hash-chained and re-verified in the browser; Policy states the rules as code.

## PageGate

`functions/_middleware.js` is the same stub Ingato ships, and it covers `/api/*` as well as HTML, so
the relay cannot be reached without passing the gate. The role shown in the sidebar (`owner`) comes
from the gate session. Create, rotate and revoke carry `data-lock` badges naming the role they
require. Nothing here invents a login form.

## Leak scanner and decoy keys (18 Dec)

Two more surfaces, both local to the tab, both free to run.

**Leak scanner.** Paste text or pick one file. It matches 29 key shapes and shows the rule, the line and an 8-character
fingerprint; the value is never shown, stored or sent, and the scan runs in this page. Findings land in a list you can
filter by open, resolved, decoy hits or all, search by rule, fingerprint or place, and mark resolved. A finding seen again
in the same place is one row with a count. The card below the list explains the repository scan: the same rule set runs in
GitHub Actions on every push and once a day, over the working tree and the full history, with a baseline so an old finding
does not fail every run. That workflow cannot reach this page, so it writes `secret-scan-report.json` as an artifact and
the page imports it: findings and decoy hits land in the same lists, with the commit as the place.

**Decoy keys.** A decoy is a value in the reserved namespace `ingato_dcy_…` with a checksum: no provider issues or accepts
that shape, so it can never authenticate anywhere. It is shown once, and the store keeps the fingerprint and never the
value. Plant it where a real key would never be. Any scan that finds it raises an alert with the time, the place it was
seen and the label. `Export decoys.json` writes the fingerprint list to commit as `.github/secret-scan/decoys.json`, which
is what lets the workflow name a hit and know where the decoy belongs.

The rules are in `assets/lib/scan.js`, shared with `scripts/scan.mjs` and the tests, so the page and CI cannot drift apart.
The store (`assets/lib/leaks-store.js`) keeps findings, decoys and alerts in `localStorage`, or in memory when there is no
storage. Neither page calls the engine: this build ships no register functions, so they keep their own record and say so.

## What is real in this build

- The relay contract and its guards (origin, path allowlist, bearer shape).
- Account listing, permission suggestion, token create payload, one-time reveal, fingerprint.
- Ingato's rules re-implemented in `assets/app.js` from `functions/_lib/core.js`: `POLICY`
  (90-day max age, 14-day reminder, 72-hour overlap), `status()` from the clock, one live key per
  site, hash-chained log with `prev`/`hash` and full re-verify.
- The gate stub on every path.

## Where the keys come from

`GET /api/registry/state` is the truth. On boot the page paints "reading the register…" and no key
rows until that answer lands; then every screen that shows a key — Register, the counts, the detail
panel, the audit log, the chain badge, Activity, and the policy numbers — renders the register's own
objects. The browser copy in `localStorage` is a cache, not a source: it is written only after the
register has answered, so a reload with no register still has something honest to show.

Every mutation writes through and then reloads the state: register, rotate, revoke, ping and the
fingerprint-only rotate. A one-minute reconcile re-reads state and re-renders only when the keys or
the chain head changed, so a quiet minute does not repaint anything.

When the register does not answer the page says so in the register header, in a dashed pill reading
`<provider> · studio · cache`, with the register's own sentence in the tooltip, and keeps working on
the cache. With no register behind the deployment at all the line reads `sample register` or
`local register (this browser)`, and the tooltip says the keys live in this browser only.

## The log rows, exactly

A log row in `state.log[]`, in `GET /api/registry/log` (`rows[]`) and in `GET /api/registry/keys/:fp`
(`log[]`) has seven fields and no more: `seq, ts, event, fp, site, note, hash`. `ts` is epoch
milliseconds as a number and is formatted in the browser. `prev` exists only in the export
(`GET /api/registry/log/export?format=json`), whose rows carry eight, and whose envelope is
`{ format, service, canonical, hash, exported_at, count, first_seq, last_seq, first_prev, head, rows }`.
So while a register is behind the page it owns the chain: the page does not recompute hashes or
`prev` on the register's rows, it shows the register's head, and Export asks the register for its own
file. The fingerprint-only rotate is refused while the register is live, because a fingerprint with
no token behind it is not something the register can accept.

## The contract this build codes against

`API.md` in the backend branch is the contract; these are the parts the interface depends on.

- `GET /api/registry/mode` answers `{ mode:"ingato", store:"studio", reachable:true, provider, now }`.
  `provider` is `mock`, `live` or `locked`, and `locked` means the live flag is set without the
  authorisation flag, so it never reads as live. The sidebar line is painted from this answer, never
  from a hardcoded hostname.
- A fingerprint is 8 lowercase hex characters, `sha256(value)[0:8]`, and it is all the register keeps.
  `fp_full` (64) is accepted on the way in and never handed back. No endpoint returns a digest.
- A key carries `status` (`active`, `due_soon`, `overdue`, `retiring`, `revoked`) and `lifecycle`
  (`active`, `retiring`, `overdue`, `revoked`), both computed from the clock on every read.
- A rotation is two calls: mint at `/api/cf`, then `POST /api/registry/rotate` with `fp` (the old
  8-character fingerprint) and `new_fp` (8) or `new_fp_full` (64, preferred), plus
  `overlap_hours` 0 to 72. The answer is `{ ok, mode, old, new, old_stops_at, key }`; `old_stops_at`
  is epoch milliseconds and `key` is the new key. `label`, `scope`, `token_id` and `account_id` are
  optional and inherit from the old key.
- Errors are `{ ok:false, error, code }` with `code` always null, so the page branches on the HTTP
  status and the sentence: 404 unknown fingerprint, 409 already revoked or already on file, 422 a
  field is wrong, 403 a missing or cross-origin `Origin`, 503 the log row failed and the rotation was
  undone. A 409 "already on file" after a retry counts as done; a 503 changes nothing and is safe to
  retry with the value still on screen.
- Every write needs an `Origin` header equal to the site's own origin. A browser sends it; a script
  has to set it.
- A Cloudflare account id is 32 hex characters. The sample id here is the one `GET /api/cf/accounts`
  returns (`031a915f0c89229cace77490743ba4d4`).

## What is stubbed

- The register store is the browser (`localStorage`) until `functions/api/registry/` answers. The
  page reads that answer for its own label, so the sidebar line comes from the register, never from
  a hardcoded hostname.
- The Cloudflare relay is the only path to a real token. With no relay the studio answers from its
  fixtures and the section header carries a **Mock Cloudflare** badge; when `/api/cf/__ping` answers
  the badge reads **Live relay**. Nothing is labelled live that is not.
- The register itself is not in this build. When its calls fail the page keeps working on its own
  copy and says so: "sample register" or "local register (this browser)", and "not registered",
  never "registered".

## What the register needs

Nothing but a database, and the register is not part of this build.

This build ships no register function. A request to `/api/registry/mode`, `/api/registry/state` or any
of the other register paths has no handler here and gets a **404**, not a JSON body. What the page
does with that is the page's own behaviour: it treats it as no register, keeps working on the copy in
this browser, and labels that copy as this browser only.

When the backend's register is deployed beside this build it runs on its own D1 database under the
binding `DB` and needs no secret. If that binding is missing, that handler, not this build, answers
`{ ok:false, mode:"local", reachable:false, error:"no database bound" }`.

There is no environment variable and no secret to set: no service token, no URL, no forwarding to
another deployment.

Two optional variables exist, both for the token studio's Cloudflare path:

- `CF_PROVIDER` is `mock` when unset, or `live`.
- `CF_LIVE_AUTHORISED=1` is what makes `live` actually call Cloudflare. With `live` set and this
  missing the provider reports `locked` and the answer is a 403, never a guess.

## Deploy

```bash
npm i -g wrangler
wrangler pages deploy . --project-name <project> --branch <branch>
```

A branch deploy gives `<branch>.<project>.pages.dev` and leaves production alone. The project needs
the `PAGEGATE` service binding; without it the stub answers 503 by design.

## Files

```
index.html                          one page, six surfaces
assets/tokens.css                   122 semantic vars, light / dark / system, @font-face
assets/shell.css                    component layer, every value traced to a measured box
assets/icons.svg                    32-symbol sprite, byte-for-byte from the library
assets/icons/NOTICE.md              licences, per-symbol provenance, unlabelled glyphs
assets/fonts/                       DM Sans, Young Serif, JetBrains Mono (woff2, latin + latin-ext)
assets/app.js                       flows, register rules, pill behaviour, theme, More sheet
assets/leaks.js                     leak scanner and decoy key pages, wiring and demo routes
assets/lib/scan.js                  the 29 rules, scanText/scanReport, fingerprints only
assets/lib/decoy.js                 decoy value generator, checksum, verify
assets/lib/leaks-store.js           findings, decoys and alerts in localStorage or memory
assets/lib/watch.js                 a decoy hit becomes an alert with time, place and label
assets/lib/fingerprint.js           sha256[0:8], the one hash all of it shares
functions/_middleware.js            PageGate stub, fails closed
functions/api/cf/[[path]].js        same-origin relay to api.cloudflare.com, allowlisted
functions/api/registry/[[path]].js  handoff: Studio -> Ingato, or an explicit "not wired"
_headers                            CSP, no-store, frame-deny
REQUIREMENTS.md                     the brief this build answers, and the open decisions
```

## Reproducing the screenshots

Serve the folder (`python3 -m http.server 8899`) and drive headless Chrome over CDP at
1440×960 and 390×844 with `?theme=light|dark` and `#home|create|registry|log|policy|settings`.
The pill's mid-scroll proof needs a real scroll: step down past the fold, then step back up, so the
hide-on-scroll listener sees both directions.
