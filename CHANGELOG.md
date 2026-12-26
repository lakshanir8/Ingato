# Changelog

All notable changes are listed here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Dates are release dates.

## [Unreleased]

### Added
- `rotation-runner/`: a free-tier Cloudflare Worker on a cron trigger that rotates a site's provider key on schedule. It holds one provider credential in its own secret store, mints the replacement with the old token's policies, sends the register only the new 8-character fingerprint, verifies the key at the provider, and deletes the old token after the overlap. Cloudflare account API tokens first; GitHub App installation tokens as the second provider. No database, no KV, no Durable Object.
- The register's four runner paths (`/api/runner/schedule`, `rotate`, `ping`, `revoke`) behind a rotation-only bearer token whose SHA-256 is the only form stored (`PGK_ROTATION_TOKEN_SHA256`). They open nothing else in the API, and `/api/runner/` is the one path the PageGate stub leaves ungated because a server cannot hold a gate session.
- `ARCHITECTURE.md`, `README.md`, `docs/ROADMAP.md` and `docs/COMPARISON.md` say what the runner does and what is still unproven.

### Fixed
- **The address bar did not move the page.** The shell read the hash once at boot and never listened for a
  change, so a typed link, an in-page link or a bookmark that changed only the hash left the URL naming one
  surface while the page showed another. It listens for `hashchange` now, and a hash that names no surface
  falls back to Home instead of hiding every surface and leaving the page blank.
- **The More sheet was drawn and wired to nothing.** The pill holds three surfaces, so the other eleven live
  behind More: the sheet, its scrim and its button were markup with no listener anywhere, so nothing opened it
  and the button's `aria-expanded` could never change. It now opens on the button, closes on the scrim, on Escape
  and on choosing a section, keeps `aria-expanded` and `aria-hidden` true to its state, moves the keyboard to the
  first section on open and back to the button on close, keeps Tab inside it, and stops the page behind it from
  scrolling. `test/studio-layout.test.mjs` holds the wiring.
- **The account page said the theme was System whatever was chosen.** `#acc-theme-mode` and `#acc-theme-hint`
  were static text, so the page reported the default while it was rendering dark. Both are written from the
  current theme now.
- **A class nothing set.** `body.dock-away` was styled but never applied; the ground fade already switches off
  through `no-fade`.
- **The phone's More menu had its own order.** The pill holds Home, Create, Keys and More, so the rest of
  the sections live behind More - and that sheet listed them Groups, APIs, Alerts, Import, My account, Activity,
  Audit log, Policy, Leak scanner, Decoy keys, Configuration, which is not the rail's order. It now opens them in
  the rail's order, and `test/studio-layout.test.mjs` compares the two lists so a phone cannot drift from the
  desktop rail again.
- **A phone had no navigation.** Below 1024px the sidebar is hidden and the bottom pill is the whole
  navigation, but its display rule was scoped to `body > .dock` while the markup puts the dock inside `div.app`.
  The selector never matched, the base `.dock{display:none}` won, and the pill was invisible on every phone and
  tablet width. Scoped to `.app > .dock`, and `test/studio-layout.test.mjs` now compares the selector to the
  markup's actual parent so the two cannot drift apart again.
- **A caption that named the wrong source.** The Keys card said "local register (this browser)" over rows the
  register had just sent: three writers fed one element (the render, a mode probe, and the state pull), so the last
  one to run decided the sentence rather than the state. The caption now comes from one derivation with three states
  (the register and its host, this browser, sample data) plus the pull's own state, so it says "asking the register"
  until the register answers and "register unreachable" when it does not. The activity card had the same fault with
  its own wording: it said "sample" over a register's log whenever no key carried a studio source field. The log card
  and the alerts store line were fixed the same way, and the alerts table no longer reports an unanswered log as
  "nothing sent yet".
- **Two writers raced on the relay label.** `app.js` and `apps.js` both pinged `/api/cf/__ping` and both wrote
  `#relay-state`, so whichever fetch resolved last decided whether the page said "relay offline" or "relay
  reachable". `apps.js` owns the sentence now, because it is also the file that decides whether the build is on the
  mock path.
- **A settings block wrote five ids that are in no page.** `#settings-register-state`, `-url`, `-store`, `-mode` and
  `-chain` exist nowhere in the markup, and the block read `MODE`, an identifier never declared anywhere in the
  build: if that card ever came back, the first render would throw a `ReferenceError` and take the chain pill, the
  reminders and the facts down with it. Removed. The settings card that does exist (`settings.js`) reads the
  register and says "register not answering" when it cannot.
- **A sentence about a capability the build does not have.** The appearance card said the theme choice "follows you
  to another browser"; it is stored in this browser's `localStorage` and nowhere else. It now says so.
- **A status that could not fail.** `GET /api/registry/mode` answered `reachable: true` as a constant, and the deploy scripts asked `/auth/health`, a path this app does not have, so both could pass with no register behind them. `mode` now asks the database and reports what it answered, `GET /api/health` is new and answers `200` only after querying the register (`503` with the reason otherwise), and both deploy scripts require `"ok":true`. `mode` and `health` carry `demo:true` when the token provider is the mock.
- **`pgk_meta` was never created.** The interface settings row lives in a table no schema made, so on a fresh database the save answered `502 could not save` and the read answered `source: defaults`. Created in `init()` for SQLite, Postgres and MySQL.
- **The Cloudflare relay failed open on writes.** A write with no `Origin` header is now refused; reads are unchanged, so a server-side caller with no origin to send still works.
- **`POST /api/studio/ui`** now needs the site's own origin, like every other write in the app.
- **`mysql2` 3.11.3 to 3.27.0.** The pinned version was inside a high-severity advisory range (auth-plugin downgrade, unbounded zlib inflate). `npm audit` reports 0.
- **HSTS** added to both `_headers` files.
- **The chain pill said broken while the chain verified.** The page never kept the register's own chain answer, so it
  fell through to a local walk over rows that arrive newest first: the walk began at the newest row, mismatched on the
  first step, and the pill read `broken` while `/api/registry/state` said `ok`. The pill now reports the server's
  answer, and the local fallback sorts by seq before walking.
- **Elements that rendered a plausible value because nothing wrote them.** `#hf-keys` and `#hf-soon` were literal
  dashes, and `#nav-count` and `#dock-count` were a static zero, so the Keys page said "keys —" with a key in the
  register and a badge that was never a count. All four are computed on every render now, and `#foot-host` names the
  host the page is actually on instead of "this host". Every id left in the page is a container, an aria anchor, an
  input or a static label: checked by scanning the markup for placeholder text and finding none.
- **The register drew its zeros and stopped.** `renderLauncher` sets `.hidden` on `#apps-empty`, which is not in
  this build's page, and it was the one element in that function without a guard. Every registry render threw there,
  so the Keys page showed `— keys` and `0 active` even with a key in the register. Guarded.
- **CI: the MySQL suite could not authenticate.** `mysql2` 3.26.0 and later refuse `caching_sha2_password` full auth
  over an insecure connection (`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`), which is the fix for a real advisory. The CI
  DSN now carries `allowPublicKeyRetrieval=true` on the throwaway loopback service container only, with the reasoning
  in the workflow; it is deliberately not a default in the adapter. `docs/SELF-HOSTING.md` now documents TLS for both
  databases, because the adapter sets none of its own.
- **Audit log landed on the key list.** `show('log')` mapped the log onto the register surface, so the menu item
  opened the keys page and the log page (`#surface-log`, a complete page with the chain and the export) was
  markup nothing ever showed. It shows its own page now, with its entry count and head hash filled from the log.
- **The register page never read the register.** The shell wrote to `/api/registry/register` but never asked for
  `/api/registry/state`, so a register holding a key rendered as "Nothing here yet" with the chain badge reading
  ok. It adopts the register on load; an unreachable register now says so instead of looking empty.
- **"live · ingato.pages.dev" was hardcoded** on the test host. It names the host the page is actually on.
- Tests: *the relay refuses a write with no origin*, *a status answer that can fail*, *the interface settings survive a fresh database*.
- **`/api/health` did not reach the Worker host.** `studio/worker/test-host.mjs` routes by an explicit table, so a
  handler that Pages routes from `functions/api/` is unreachable there until it is listed; the first deploy of this
  pass answered `/api/health` with the app shell. It is in the table now, `/api/diagnostics` moved out of its special
  case into the same table, and `test/worker-routes.test.mjs` fails if any handler has no route.
- **The deploy scripts said "Nothing was deployed" after an upload that had happened.** A check that fails after
  the upload now prints `FAILED AFTER UPLOAD` and says the host is serving it.
- **`revoke` takes an optional note**, so a revocation can say why. No note keeps the old words (`immediate`).
- **The app-shell fallback asked for `/index.html`**, which the asset layer redirects to `/` with a 307, so a deep
  link and every unknown page path answered 307 instead of the app. It asks for `/` now, and an `/api/` path with
  no handler answers a JSON 404 rather than falling into the page fallback.
- **The post-upload check looked once, two seconds in**, and reported a healthy deploy as a failure while
  workers.dev was still switching over. Both deploy scripts now look ten times across about twenty seconds and
  only the last look decides.

### Changed
- `revoke` now records the stop for a key the clock has already stopped (its rotate-by overlap has run out) instead of answering `409 already revoked`. A key that was revoked before is still refused. This is what lets the runner retire a key for good; without it the row would stay in the schedule for ever.
- **Leak scanner.** Paste text or pick one file in the studio: 29 key shapes, and every finding is the rule, the line and `sha256(value)[0:8]`. The value is never shown, stored or sent. Findings list with filter, search and mark-resolved.
- **Repository scan on the free tier.** `.github/workflows/secret-scan.yml` runs `scripts/scan.mjs` on every push and daily over the working tree and the full history, with `.ingato-baseline.json` so an old finding does not fail every run. `--out` writes a report of fingerprints, importable into the studio page.
- **Decoy keys.** A generator for values that are never valid anywhere (`ingato_dcy_…` with a checksum), a watch by fingerprint, and an alert with the time, the place it was seen and the label. The engine plants, lists and removes decoys, answers a decoy ping exactly like an unknown key, logs `decoy-tripped`, and sends it through the same webhook as an overdue key.
- **Alerts for leaks and decoys.** `functions/_lib/alerts.js` (webhook, optional HMAC) with `leak-found` and `decoy-tripped` kinds, plus `GET /api/alerts` and `POST /api/alerts/run`.
- `POST /api/leak/report` with a 10-minute flood guard, and `POST /api/decoy/add`, `POST /api/decoy/remove`, `GET /api/decoys`.
- 96 new tests: `test/scan`, `test/scanner`, `test/decoy`, `test/leaks-store`, `test/decoys`.
- Docs: [LEAKS](docs/LEAKS.md).

### Changed
- **The left navigation is his order, his words, Home first.** The rail now reads Home, Keys, Decoy keys, Alerts,
  Leak scanner, Import, Audit log, Policy, then the surfaces his Dec 8 list did not name (Create, My account, Groups,
  APIs, Activity, Configuration) in their existing order. `Register` is `Keys` in the rail, in the phone dock and in
  the page title, so one surface has one word. No route, icon or destination changed; the group headings went,
  because a flat order is what his list describes. His list names one item with nothing behind it: `Test a key` is the
  Ping inside a key's detail, not a page, so it is not a nav entry.

### Brought across
- The scanner, the CLI with `--history` and its baseline, the decoy table and endpoints, `decoy-tripped`, `leak/report`
  and the alert sender come from the earlier console branch (`ui/console`, commits 06f8862 and 5b7bfd2). They were adapted
  to this branch's core rather than copied: one rule set in `studio/assets/lib/scan.js`, history findings name their
  commit and file, and decoys are understood by the CLI. See the PR description for the file-by-file split.
## [0.1.0] - 2026-12-06
First source drop. Preview, fake data only.

### Added
- Key tracker for 8-character fingerprints: rotate-by date, 90 day maximum, one live key per site, overdue keys denied, ping limit of 5 per minute.
- Rotate and revoke with 0 to 72 hours of overlap.
- Audit log where each row hashes the one before it, with JSON and CSV export and a chain check.
- Cloudflare Pages version (`functions/`) and a Node server (`server/`) with SQLite, Postgres and MySQL adapters.
- Owner login with optional authenticator code, and optional anchors of the log head to a file or webhook.
- Tests for rules, security, race conditions, anchors, auth and the server. Docs for the gate, databases, self-hosting and security.

### Known gaps
- Docker files are written but not built.
- Postgres and MySQL runs are not verified in CI.
- Authenticator login is untested with a real authenticator app and real HTTPS.
