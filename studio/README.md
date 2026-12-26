# Ingato+

## Shell (17 Dec, latest)
Two products in one shell: **Token Studio** creates a Cloudflare API
token from a plain-words need and shows the value once; **Ingato** keeps the register
(fingerprint, site, rotate-by date, status from the clock, hash-chained log). The register never
receives the token value — only `sha256(value)[0:8]` crosses over.
The shell is its own thing now, built to the home-page reference Lakshan sent at 23:47 and corrected at 23:48: a 248px left rail with the mark and a search glyph, nav grouped under Account / Keys / Administration, the active row filled, and the PageGate identity chip pinned at the bottom with the appearance switch. Home is the register: a serif greeting, a one-line question, search plus Create token in the same band, Pinned (three most recent keys) and All keys as a grid. Register, Create, Policy and Settings keep the ledger layout.

Identity is PageGate only. There is no sign-in screen in the studio; the middleware gate is the door, and the role shown in the rail comes from the session. Create, rotate and revoke carry `data-lock` badges (`owner` / `editor`) that name the role the gate requires. — combined shell (test build)

One visual system for the two surfaces Lakshan asked to wire together:

- **Token Studio** — creates a Cloudflare API token from a plain-words need, shows the value once.
- **Ingato** — the register: fingerprint, site, rotate-by date, status from the clock, hash-chained log.

The register never receives the token value. Only `sha256(value)[0:8]` crosses over.

## Files

```
index.html                     one page, three surfaces (Create, Register, Policy)
assets/kit.css                 the design system: iOS 27 / macOS 27 conventions
assets/app.js                  flows + the register rules
functions/_middleware.js       PageGate stub (same stub Ingato uses), fails closed
functions/api/cf/[[path]].js   same-origin relay to api.cloudflare.com, allowlisted paths
functions/api/registry/[[path]].js   handoff: Studio -> Ingato (or explicit "not wired")
_headers                       CSP, no-store, frame-deny
```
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

Home, Create, Register, Alerts, Import, Log, Policy, Settings. Register's status is computed from the
clock on every read; the log is hash-chained and re-verified in the browser; Policy states the rules
as code. Alerts and Import are the two gaps that mattered most: a warning that leaves the page, and
a way to fill an empty register.

## Alerts that leave the page (Dec 18, later round)

The register only warns when it is opened, so a key can go overdue unread. **Alerts** is the way out:
a webhook, an email, and a chat webhook URL you supply. Every channel is off until it has a
destination, and a switch with no destination is stored as off rather than trusted.

**The flow.** `studio/worker/` is a cron Worker (free plan, every 15 minutes) that calls
`POST /api/alerts/run` with the operator's secret. That handler reads the register, takes the keys
that are overdue or inside the 14-day reminder window, and sends one message per key per armed
channel. A message names the key by **label and 8-character fingerprint** and carries the rotate-by
date and the days left. There is no value to leak: the register never held one.

**Four gates, in order.**

1. A channel sends only when it is switched on **and** has a destination. `validateSettings` turns a
   destination-less switch back off and reports it, so no code path can send to nothing.
2. `POST /api/alerts/test` needs the body to carry `"confirm":"send test now"`, every time. A test is
   a real message, so it needs a real yes.
3. `POST /api/alerts/run` needs `x-ingato-cron` equal to `ALERTS_CRON_SECRET` **and** `ALERTS_LIVE=1`.
4. `runAlerts` refuses unless the caller passes `allowSend: true`, which only the run endpoint does.

Nothing in this build sends a message on its own: there is no destination until you set one, no
schedule until you deploy the Worker, and no armed deployment until you set `ALERTS_LIVE`.

**Caps, gaps and retries.** 20 alerts a day across all channels (settable 1-200), one alert per key
and kind inside a 20-hour gap, and three tries per send with 1s / 5s / 25s backoff. A retry happens
on a network error, a 429 (honouring `Retry-After` up to 60s) and a 5xx. A 400 or a 401 is final:
sending the same bad request again cannot fix a wrong URL or a rejected key. The gap is written once
per key and kind, so a channel that is down does not become a loop on the next run.

**Free tier.** D1 free (the settings, the log and the gap), Workers cron on the free plan, and email
through a provider's free tier — Resend (3,000 a month, 100 a day) or Brevo (300 a day). Cloudflare
Email Routing can receive mail but cannot send it, which is why email goes through a provider's HTTP
API and not through the account.

### Setting it up, free plan

1. **Bind the database.** Pages project → Settings → Functions → D1 database bindings → add `DB`.
   The three tables (`alert_settings`, `alert_log`, `alert_sent`) are created on first use.
2. **Set the secrets and variables** on the Pages project:
   `ALERTS_EMAIL_KEY` (the provider's API key, secret), `ALERTS_CRON_SECRET` (any long random
   string, secret), `ALERTS_LIVE=1` (a plain variable, and the switch that arms the schedule).
3. **Deploy the clock:** `cd studio/worker && npx wrangler deploy`, then
   `npx wrangler secret put ALERTS_CRON_SECRET` with the same value, and set `SITE_URL` in
   `wrangler.toml` to the deployment that holds the register.
4. Open **Alerts**, set a destination, switch that channel on, save, then send one test by typing
   `send test now`.

### When something goes wrong

Every refusal carries a sentence and, in the API answer, a `fix`. The ones you are likely to meet:

| What you see | What it means | The fix |
| --- | --- | --- |
| `no database bound` (503) | the Pages project has no D1 binding called `DB` | add the binding, then reload |
| `origin` (403) | the save did not come from this site's own page | save from the Alerts screen, not from a script |
| `a webhook switch with no URL stays off` | you switched a channel on with no destination | paste the destination first, then switch it on |
| `the webhook URL must be https` | the URL is `http://` | use the https address; an alert is not sent in the clear |
| `that is not an email address` | the address has no `@` or no domain | one address, like `you@example.com` |
| `not sent` (428) with `need` | the confirmation phrase was missing | type `send test now` and press the button again |
| `no provider key in ALERTS_EMAIL_KEY` | email is armed but the deployment has no provider key | `wrangler pages secret put ALERTS_EMAIL_KEY` |
| `cron secret` (403) | the Worker's header does not match `ALERTS_CRON_SECRET` | set the same value in both places |
| `alerts are not armed on this deployment` (409) | `ALERTS_LIVE` is not `1` | set it when you want the schedule to send |
| a delivery row with `HTTP 404` or `HTTP 401` | the destination refused the message | check the webhook URL or the provider key; the log keeps the attempt |
| `settings are not valid` in a run | a channel was left half-configured | open Alerts, fix the channel, save |

**Not built:** SMS, push notifications, a per-channel cap, or a digest. One shared cap, one message
per key per channel, and a test send does not count against the cap.

## Import (Dec 18, later round)

A register with no import stays empty. **Import** takes a CSV or a JSON file, shows exactly what
would be created, and writes nothing until you have read it.

**The flow.** Paste the file or choose it (2 MB limit), pick Auto, CSV or JSON, and press **Preview**.
The preview runs on the deployment when it is there and in this browser when it is not — the same
engine either way, so the preview and the write cannot disagree. Press **Create N keys** to write.
The commit endpoint re-runs the same preview on the server against the register as it is at that
moment, so a key added in another tab between the two clicks is skipped rather than doubled.

**What a row is.** `site`, `label`, `rotate_by` (YYYY-MM-DD or epoch milliseconds) and `fingerprint`
(8 hex characters, or the full 64 and it is shortened). `note` is optional. JSON takes an array of
objects, `{"keys":[...]}` or `{"register":{"keys":[...]}}`. CSV needs a header row; unused columns
are ignored with a warning.

**What import never does.**

- **No value.** A file with a column named `value`, `secret`, `token`, `key`, `password` or
  `plaintext` is refused **whole**, with the column named, because the register keeps fingerprints
  and a file carrying values came from a secret store.
- **No duplicate.** A fingerprint already in the register is skipped, and so is a repeat inside the
  same file (the row says which line it repeats).
- **No silent write.** Preview first; the write re-checks every fingerprint.
- **No quiet clamp.** A rotate-by date past the 90-day policy is an error naming the latest allowed
  date, not a shortened date.

**The account scan** lists a Cloudflare account's API tokens and their expiry so an empty register
fills in one step. Paste the account id and a token with **API Tokens: Read**; the endpoint issues
exactly one `GET /accounts/{id}/tokens`, keeps the token's name, its expiry and the first 8
characters of the sha256 of its token id, and drops the pasted token. `assertReadOnly` refuses any
other method or path, so a scan cannot create, rotate or revoke anything. Cloudflare never returns a
token's value in that list — the value exists only in the response that created it — so there is
nothing to store even by accident. A token that never expires gets the 90-day policy as its
rotate-by date, with a warning that says so.

### When something goes wrong

| What you see | What it means | The fix |
| --- | --- | --- |
| `the file has a column named "value"` | the file was exported from a secret store | remove that column, then preview again |
| `no fingerprint` / `not hexadecimal` | the fingerprint column is empty or has letters past `f` | put the first 8 characters of the sha256 |
| `a fingerprint is 8 characters, this is 12` | the column holds something else | 8 characters, or the whole 64 |
| `no rotate-by date` | the cell is empty | write `YYYY-MM-DD` |
| `that date has already passed` | the key is already overdue | rotate it first, or give the date it will be rotated by |
| `that is more than 90 days away` | the date breaks the register's own rule | use a date before the one the error names |
| `repeats line 4 in this file` | two rows share a fingerprint | keep one; the other is skipped, not an error |
| `the file is empty` (422) | nothing was pasted | choose the file or paste its text |
| `no register to write to` (503) | the preview worked but there is nowhere to write | deploy the register beside this build, or point `REGISTER_URL` at it |
| `the token needs API Tokens: Read` (403) | the pasted token cannot list tokens | create one with that single permission |
| `a Cloudflare account id is 32 hex characters` | the id is short or has the wrong characters | copy the 32-character id from the dashboard URL |
| `This build has no deployment behind it` | the page is served without its functions | use the deployed branch; the browser copy still previews |

**Not built:** an undo for an import, a per-row edit before writing, or a scan of more than one
account at a time. A wrong row is fixed in the register, where every write is in the audit log.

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
- Ingato's rules, re-implemented in `assets/app.js` from `functions/_lib/core.js`: `POLICY`
  (90-day max age, 14-day reminder, 72-hour overlap), `status()` computed from the clock,
  one live key per site, hash-chained log with `prev`/`hash` and a full re-verify.
- The gate stub covers every path, `/api/*` included, so the relay cannot be reached without
  passing PageGate. That is the same stub Ingato ships.
- Ingato's rules re-implemented in `assets/app.js` from `functions/_lib/core.js`: `POLICY`
  (90-day max age, 14-day reminder, 72-hour overlap), `status()` from the clock, one live key per
  site, hash-chained log with `prev`/`hash` and full re-verify.
- The gate stub on every path.
- The alert engine and its API: settings validation, the four send gates, retries with backoff, the
  daily cap and the 20-hour gap. 24 tests cover them (16 engine, 8 endpoint).
- The import engine and its API: CSV and JSON parsing, per-row errors with fixes, duplicate detection
  by fingerprint, and the commit that re-checks at write time. 17 tests cover them.
- The read-only scan: one GET, the expiry mapping, the never-expires and past-90-days warnings, and a
  second scan finding the same fingerprints. 10 tests cover it (8 engine, 2 endpoint).
- The clock: `studio/worker/`, a cron Worker with no keys and no logic of its own.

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
## Files

```
index.html                          one page, six surfaces
assets/tokens.css                   122 semantic vars, light / dark / system, @font-face
assets/shell.css                    component layer, every value traced to a measured box
assets/icons.svg                    32-symbol sprite, byte-for-byte from the library
assets/icons/NOTICE.md              licences, per-symbol provenance, unlabelled glyphs
assets/fonts/                       DM Sans, Young Serif, JetBrains Mono (woff2, latin + latin-ext)
assets/app.js                       flows, register rules, pill behaviour, theme, More sheet
assets/alerts-ui.js                 the Alerts screen: channels, save, one confirmed test, log
assets/import-ui.js                 the Import screen: preview, create, account scan
assets/engine/alerts.js             channels, due keys, retries, caps, fingerprint-only payloads
assets/engine/import.js             CSV and JSON parse, per-row validation, preview, commit
assets/engine/cf-scan.js            read-only token scan: one GET, name + expiry + fingerprint
assets/engine/hash.js               sha256 and the 8-character fingerprint
assets/leaks.js                     leak scanner and decoy key pages, wiring and demo routes
assets/lib/scan.js                  the 29 rules, scanText/scanReport, fingerprints only
assets/lib/decoy.js                 decoy value generator, checksum, verify
assets/lib/leaks-store.js           findings, decoys and alerts in localStorage or memory
assets/lib/watch.js                 a decoy hit becomes an alert with time, place and label
assets/lib/fingerprint.js           sha256[0:8], the one hash all of it shares
functions/_middleware.js            PageGate stub, fails closed
functions/api/cf/[[path]].js        same-origin relay to api.cloudflare.com, allowlisted
functions/api/alerts/[[path]].js    settings, one confirmed test, the cron run, the log
functions/api/import/[[path]].js    preview and commit, both from the same file text
functions/api/scan/[[path]].js      one GET to the token list, nothing else
functions/_lib/http.js              JSON answers, the origin check, the D1 store, register calls
dev/alert-api.mjs                   both APIs on memory, so the pages can be driven without a deploy
worker/alerts-cron.mjs              the free-tier clock: calls /api/alerts/run every 15 minutes
worker/wrangler.toml                its cron trigger and SITE_URL
functions/api/registry/[[path]].js  handoff: Studio -> Ingato, or an explicit "not wired"
_headers                            CSP, no-store, frame-deny
REQUIREMENTS.md                     the brief this build answers, and the open decisions
```

## Reproducing the screenshots

Serve the folder (`python3 -m http.server 8899`) and drive headless Chrome over CDP at
1440×960 and 390×844 with `?theme=light|dark` and `#home|create|registry|log|policy|settings`.
The pill's mid-scroll proof needs a real scroll: step down past the fold, then step back up, so the
hide-on-scroll listener sees both directions.

To drive Alerts and Import against their real handlers without a deployment, run
`node dev/alert-api.mjs` and open `http://127.0.0.1:8910/#alerts` or `#import`. The harness keeps
the database in memory, answers every webhook with a 200 and fakes the Cloudflare token list; it
writes nothing, sends nothing and forgets everything on exit. It is a dev tool, not deployed.