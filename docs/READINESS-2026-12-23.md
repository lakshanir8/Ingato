# Ingato+ readiness pass — 23 December 2026

What was checked, what was found, what was changed, and what is still open. Every claim below comes
from a command run against this tree or a request made to the test host at 19:50–19:52 IST on
23 December 2026. Where something was not verified, it says so.

Base: `feat/visual-fix` at `0c84b91`. This pass is the branch `readiness/ingato-plus` on top of it, and
the second commit answers what the first one's deploy proved.

## 1. The standard applied

The rules his agents are held to are the 28 Agentic rules (saved revision v2, 21 Dec 2026), read from
the workboard's own store. `github.com/lakshanir/Directive` and `lakshanir8/Agent-Rules---100-` are both
private and return 404 to the GitHub account this environment holds, so the repository documents
(`SECURITY.md`, `ARCHITECTURE.md`, `CONTRIBUTING.md`) were read as well and are the second half of the
standard. Where the two could disagree, the saved rules win, because those are the ones in force.

## 2. Security

### Fixed

1. **`mysql2` carried a high-severity advisory.** `3.11.3` is inside the affected range (`<=3.24.6`):
   an auth-plugin downgrade that can leak plaintext credentials, and an unbounded zlib inflate.
   Bumped to `3.27.0`; `npm audit` now reports 0 vulnerabilities. The MySQL adapter path is exercised
   only in CI's postgres-mysql job, so this bump is verified there, not here.
2. **The Cloudflare relay failed open on writes.** `sameOrigin()` allows a request that sends neither
   `Origin` nor `Referer`, which is right for a read from a server and wrong for a write: every browser
   sends `Origin` on a non-GET request. A write with no origin is now refused (`relay_origin`, 403).
   Reads are unchanged. Test: *the relay refuses a write with no origin*.
3. **`POST /api/studio/ui` had no origin check at all.** It was the one write in the app without the
   rule every other write follows. It now requires the site's own origin. Verified against a fresh
   SQLite register: no origin 403, foreign origin 403, own origin 200.
4. **`pgk_meta` was never created.** The settings row (name, tile, icon, nav order, theme) is stored in
   `pgk_meta`, and no schema created that table. On a fresh database the save answered `502 could not
   save`, and the read caught the error and answered `source: defaults` — a broken save that looked
   like an empty state. The table is now created in `init()` for SQLite, Postgres and MySQL.
   Test: *the interface settings survive a fresh database*.
5. **No health endpoint existed.** `tools/deploy-test.sh` checked `/auth/health`, which is not a route
   in this app, so the check was answered by the asset layer for an unknown path and could not fail.
   `GET /api/health` now answers `200` with `ok:true` only after querying the register's database, and
   `503` with the reason otherwise. Both deploy scripts require `"ok":true` and print a note when the
   token provider is a mock.
6. **No HSTS.** Added to both `_headers` files (`max-age=31536000`).
7. **The health endpoint did not reach the only host we deploy to.** `studio/worker/test-host.mjs`
   routes by an explicit table, so a handler that Pages picks up from `functions/api/` is unreachable
   on the Worker until it is listed. The first deploy of this pass shipped `/api/health` that way: the
   file existed, and the host answered the path with the app shell (`307` to `/`). `/api/health` is now
   in the table, `/api/diagnostics` was a special case outside the table and moved into it, and a test
   now fails if any file under `functions/api/` has no route. That test caught the diagnostics case
   the moment it was written.
8. **The deploy script lied about its own failure.** It uploaded, then ran its checks, then printed
   "Nothing was deployed" when a check failed, with the upload already live. Both scripts now print
   `FAILED AFTER UPLOAD` with the check that failed, and say the host is serving it. The pre-upload
   refusals keep the old wording, because there the upload really has not happened.
9. **The app-shell fallback returned a redirect instead of the page.** `test-host.mjs` fell back to
   `/index.html`, and the asset layer redirects that path to `/` with a 307, so a deep link and every
   unknown page path answered 307. It now asks for `/`. And an `/api/` path with no handler answers a
   JSON 404 instead of falling into the page fallback, because a caller told "here is the app" cannot
   tell a handled path from an unhandled one. The test's asset stub was answering 200 for every path,
   which is why the bug shipped; it now models the real layer (root 200, everything else 307 to `/`).
10. **The post-upload check looked once.** `workers.dev` had not switched over two seconds after the
   upload, so the check caught the previous worker's 307 and printed `FAILED AFTER UPLOAD` on a deploy
   that was healthy thirty seconds later. A check that cries wolf teaches everyone to ignore the line
   meant to catch a bad deploy. Both deploy scripts now look ten times across about twenty seconds, ask
   all three questions on every look, and only the last one decides.
11. **A revocation could not carry a reason.** `register` records a free-text note; `revoke` wrote
   `immediate` or `overlap Nh` and ignored one. It now uses the caller's note when given, and the old
   words when not: same field, same column, no change to what is stored. Test: *a revocation can
   carry its reason*.

### Verified as already sound

- **Headers on the live test host** (`curl -sI`): CSP `default-src 'self'; script-src 'self'`, `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`. HSTS was the gap.
- **No inline script** in `studio/index.html` (6 external script tags, 0 inline handlers), so the strict CSP is real.
- **Secrets:** `node scripts/scan.mjs . --history` reports **0 new findings, 17 known** across 140 commits.
  The 17 are in `rotation-runner/test/*` and `test/studio.test.mjs` (fixtures); the decoy list is empty.
- **Runner route:** `/api/runner/schedule` answers `401 runner token required` without the bearer; the
  token is stored only as a SHA-256 and compared in constant time.
- **Ping rate limit:** 5 per minute per key enforced server-side, with noise rows capped at 30/minute.
- **SQL:** every statement is parameterised; the only template interpolation is a `WHERE` clause built
  from fixed strings.
- **Dependencies:** no runtime dependencies; `pg 8.13.1` carries no advisory.

### Left, and why

- **The app has no authentication of its own.** Its security boundary is PageGate, which is his design
  ("PageGate as the only door"). On an ungated test host that means any client that sets the site's own
  `Origin` header can write. Demonstrated: a POST to `/api/registry/register` with the site's origin
  returned 200. Adding a second login inside the app would duplicate PageGate, so it was not added.
  The correct control is that a test host holds nothing real — it held no keys, and the one row this
  pass created was revoked, not deleted. Its log entry reads `revoke · immediate`, because the revoke
  path records the stop and takes no free-text note, so the reason lives here rather than in the
  register: it was `probe.example` / `deadbeef`, written to prove the write path was open and then
  closed again. That a revocation cannot say why is noted below.
- **The live provider path is unexercised.** `CF_PROVIDER=live` with `CF_LIVE_AUTHORISED=1` relays to
  `api.cloudflare.com` with the caller's own bearer. No Cloudflare credential exists in this
  environment, so this is read, not run.
- **The PageGate proxy test is skipped in CI.** `test/pagegate-proxy.test.mjs` needs `PAGEGATE_DIR`
  pointing at a checkout of the PageGate repo; without it the only test that exercises the gate in
  front of the app does not run. Named as a gap; not fixed here because it needs that checkout.

## 3. Anything that reported success without the thing

This was the fault of the day, so it was looked for deliberately.

| Where | What it said | What was true | Now |
| --- | --- | --- | --- |
| `GET /api/registry/mode` | `reachable: true` as a constant | it was only true because `init()` had run; a down store answered 500 instead of an answer | probes the database, answers `reachable:false` with the error, and carries `demo:true` when the provider is a mock |
| `tools/deploy-test.sh` | health check passed | the path did not exist | checks `/api/health`, which queries the database |
| `POST /api/studio/ui` | `502 could not save` | the table was missing on any fresh database | table created; save lands |
| mock provider | mints a token that looks real | nothing real is minted | the page already says "sample data, no real token minted"; `mode` and `health` now carry `demo:true` |
| `GET /api/health`, first deploy | the route existed | the Worker host had no route for it and answered with the app shell, so the endpoint that exists to stop a false green was itself unreachable | in the Worker route table, with a test that fails when a handler has no route |

Still open: a key row created from a mock-provider token is stored with `source: 'studio'`, the same as
a real one. Changing that changes stored data semantics and the row label, so it is proposed rather
than done.

`/api/diagnostics` was checked for the same fault: every check queries something real, and the gate row
says explicitly that a binding is not a gate.

## 4. The suite

`npm test` on this branch: **295 tests, 294 pass, 0 fail, 1 skipped** (node 22.24).

**The skip is the gap, and it is the gate.** `test/pagegate-proxy.test.mjs` is the only test that puts
PageGate in front of this app (anonymous blocked, login opens page and API, view role cannot write),
and it is skipped whenever `PAGEGATE_DIR` is unset, which is every run here and in CI. So read the 294
passing as "the app is covered", never as "the gate is covered": the gate is the security boundary and
no automated test in this repository exercises it.

## 5. Rules audit

Applicable rules, and what this pass did:

- **Honesty 1 (no guesses):** every statement here is from a run or a fetch; unverified items are labelled.
- **Honesty 2 (walkthrough before "completed"):** not done for the new build. The walkthrough of the
  branch was the 22 Dec one; a fresh one belongs after the deploy.
- **Honesty 4 (no mimics, no fake results):** three found and fixed (section 3), one left and named.
- **Builds 1 (test build first, production on his word):** production untouched, gate untouched.
- **Builds 2 (commit before deploy):** the deploy follows this commit; nothing was deployed from here.
- **Builds 5 (versioning):** CHANGELOG `[Unreleased]` updated; no release number claimed.
- **Builds 6 (free and open source):** no paid dependency added; `mysql2` is MIT.
- **Builds 7 (branches for work, main for release):** branch `readiness/ingato-plus`, `main` untouched.
- **Design 4 (system default, one toggle):** the theme default is `system` in the server-side defaults.
- **Communication 6 (records are never deleted):** the probe row was revoked with a note, not deleted.
- **Logging 1 (append-only log):** the register's log is hash-chained and `verifyChain` passes on the
  live test host; this pass adds no row that edits or deletes one.
- Not applicable: money and approvals (1–5), images (Honesty 3), coming-soon page (Builds 3), lock
  working code (Builds 4), design language 1–3 and 5 (no visual change made this pass), Communication
  1–5 (no email, no screenshots owed yet, no credential in any message).

## 5a. What the register holds tonight

`/api/health` reports `keys: 1` on the test host. That one row is this pass's own probe,
`probe.example` / `deadbeef`, written to prove the write path was open on an ungated host and revoked
immediately after. It is not a real key, and there are no other keys on that register. A future reading
of `keys: 1` should be read as one revoked probe row, not as one site's key.

## 6. What the deploy must prove

After `tools/deploy-worker-test.sh` runs on this commit:

1. `GET /api/health` answers `200` with `"ok":true` and the same commit's code.
2. `GET /api/registry/mode` answers `reachable:true`, `demo:true`.
3. `GET /api/registry/state` counts the register (one revoked probe row, no real keys).
4. The new code is live. `demo` in `mode` exists only in this pass, so it proves the first commit;
   `/api/health` answering `200` with `ok:true` proves the second, because before it the host answered
   that path with the app shell. An `index.html` hash would pass trivially: this pass does not change
   the page.
5. The failure case, tested rather than assumed: with the database unbound, or a database that throws,
   `/api/health` answers `503` with `ok:false` and the reason. Covered by *`/api/health` fails loudly
   when the register cannot answer* against the Worker's own dispatch.

## 7. The navigation, corrected

He opened the test host at 19:58 and asked where Home was. The rail was My account, My apps, Create,
Register, Alerts, Import, Policy, Leak scanner, Decoy keys, Groups, APIs, Activity, Audit log,
Configuration: four group headings over an order he had not asked for, and no Home entry on desktop at
all. His Dec 8 list is Overview, Keys, Decoy keys, Alerts, Leak scanner, Import, Audit log, Policy,
Test a key, and the rail matched none of it.

The rail now reads, in this order: **Home, Keys, Decoy keys, Alerts, Leak scanner, Import, Audit log,
Policy**, then the surfaces his list did not name (Create, My account, Groups, APIs, Activity,
Configuration) in the order they already had. `Register` is `Keys` in the rail, in the phone dock and in
the page title, so one surface has one word. No route, icon, destination or count badge changed. The
group headings went: his list is one flat order, and a heading over Home would have repeated the fault.

One item in his list has nothing behind it. `Test a key` is the Ping inside a key's detail, not a page,
so it is not a nav entry. Making it one would be a new route, which is his call, not this pass's.

This pass did not change the navigation before that: `git diff 0c84b91..a204a17 -- studio/index.html
studio/assets/app.js` is empty, so the order he saw had been wrong since the shell was built, and
tonight is when he first looked at it.

## 8. What the click-through found

Checking that each menu item lands on its surface, rather than trusting that it reads right:

- **Audit log opened the key list.** `show('log')` mapped `log` onto the `registry` surface, so the log
  page (`#surface-log`, a complete page with the chain and the export) was markup nothing showed. It now
  shows its own page, with its entry count and head hash filled from the log.
- **The register page never read the register.** The shell wrote to `/api/registry/register` and never
  asked for `/api/registry/state`, so the test host rendered "Nothing here yet", 0 active / 0 overdue and
  a chain badge reading `ok`, while the API on the same host held one revoked key and a two-row log. The
  page adopts the register on load now, and an unreachable register reads as unreachable rather than as
  an empty one. This is the same fault as the rest of this document: a screen reporting success while the
  thing it describes is absent.
- **`live · ingato.pages.dev` was hardcoded** on the test host, naming production from a workers.dev
  host. It names the host the page is on.
- The other seven items in his part of the list land on their own surface, and the rail order matches the
  file exactly, Home first, with no group heading left anywhere.

## 9. Does the self-hosted database connection use TLS?

Short answer: not by default, and nothing enforces it. The adapters pass `PGK_DB_URL` to `pg` or
`mysql2` as given and set no TLS of their own; `adapters/postgres.mjs` accepts an `ssl` option that
`adapters/index.mjs` never passes, and `adapters/mysql.mjs` has no such option at all. So:

- **Cloudflare/D1 (what production runs today):** the connection to D1 is Cloudflare's own, over TLS,
  and is not this question.
- **Self-hosted Postgres:** TLS only if the DSN says so. `?sslmode=verify-full` gives a verified TLS
  connection (`pg-connection-string` maps it to `ssl: {}`, verified); a bare `postgres://` is plaintext
  and silent about it.
- **Self-hosted MySQL:** TLS only if the DSN says so, as `?ssl={"rejectUnauthorized":true}`. `?ssl=true`
  throws (`SSL profile must be an object`), which is a sharp edge worth knowing. A bare `mysql://` is
  plaintext.
- **What protects a plaintext DSN:** the network, and nothing else. There is no warning, no refusal and
  no documentation until now; `docs/SELF-HOSTING.md` now states the two TLS DSN forms and says the
  default is clear text.

One consequence of the `mysql2` bump that matters to self-hosters rather than to CI: on MySQL 8.4 with
`caching_sha2_password`, a plaintext connection now fails at authentication with
`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` (the guard arrived in 3.26.0: absent in 3.25.0, present in 3.26.0, checked
against the published tarballs) rather than silently sending a password a rogue server could ask for.
The honest routes are TLS in the DSN or a unix socket. `allowPublicKeyRetrieval` is set in the CI
workflow only, on a loopback service container inside a throwaway job, with the reasoning written next to
it; it is deliberately not a default in the adapter, because a deployment that inherited it would take
back the risk the advisory was about.

Proposed, not done: a `PGK_DB_SSL` setting (or honouring `sslmode` for MySQL) so a deployment can turn
TLS on without hand-writing a DSN, and a startup refusal when `PGK_DB` is postgres or mysql and the DSN
carries no TLS and the host is not loopback. That is a behaviour change and it is his call.
