# His asks, one by one — 26 December 2026

The 9 December check counted **24 requirements** and recorded "not all fulfilled". That original
24-item list is not in the repo, in memory or in any transcript I can reach, so this is the asks as
they are recorded — his purpose statement, the Dec 8–9 console redesign, the Dec 17 requirements
file and the todo's own wording — re-checked one at a time against the build.

Method: the studio's own Cloudflare Functions run in Node over SQLite (the same handlers, the same
static tree), driven in Chrome at 1440×900 and 390×844. The register held seven keys — six sample
rows and one registered through `POST /api/registry/register` — plus the seeded hash chain. Nothing
here was judged on the production D1, which is over its free-tier daily row-read limit until 05:30
IST; the host's own `/api/health` says so.

## Fulfilled, with proof

| # | Ask | Proof |
| --- | --- | --- |
| 1 | Console shell, left rail, grouped sections | `ui/d4-registry.png` — rail with Account and Administration, 14 surfaces reachable |
| 2 | **No green anywhere** | `ui/d4-registry.png` — the active chip is the blue accent. Three rules still read `--success-*` until this pass (`.st.active`, `.pill.active`, `.tag`); they now read the accent, and `grep -c success studio/assets/shell.css` is 0 |
| 3 | Home / overview | `ui/d2-home.png` |
| 4 | Keys list with counts, filters, search | `ui/d4-registry.png` — 6 keys, 2 active / 1 due soon / 1 overdue, filters All/Due soon/Overdue/Revoked, filter box |
| 5 | Status computed from the clock, never stored | Same shot: statuses differ per row from their own rotate-by dates; `state` returns them computed |
| 6 | Hash-chained log, append-only | `ui/d3-log.png` — 8 entries, each with its hash; `GET /api/registry/log/verify` answers `{ok:true,count:8,head:…}` |
| 7 | Audit log page | Fixed in this pass: the surface drew nothing (its renderer lived in a second script that cannot see this file's bindings) and printed `[object Observable]` where each date belonged. Now 8 rows with real dates, site, fingerprint, note and hash |
| 8 | Log export | Export log (JSON) on the Keys and Audit log surfaces, `GET /api/registry/log/export` behind it |
| 9 | Policy page | `ui/d3-policy.png` — 90 days, one live key, 0–72h overlap, 5 pings/min, and the three paragraphs on what is never stored |
| 10 | Alerts: webhook, email, chat, daily cap, all off by default | `ui/d3-alerts.png` — three channels, cap field, "all channels off" |
| 11 | Leak scanner surface: paste text or pick a file, rule + line + 8-char fingerprint, 29 rules | `ui/d3-leaks.png` |
| 12 | Leak scanner engine | `node scripts/scan.mjs /tmp/leaktest.env` → `cloudflare-api-token fp 86cd2d2a`, `slack-token fp 9787577e` |
| 13 | GitHub Actions: CI, rotation, secret scan | `.github/workflows/ci.yml`, `rotation.yml`, `secret-scan.yml` |
| 14 | Suite stays green | `npm test` → 316 pass, 0 fail, 1 skipped, after every change in this pass |
| 15 | Register export (his "secure backup") | One control, one file: keys, log, head, mode, chain state and the policy, named with the host that answered. It used to be bound twice — a log-only file from app.js and a fuller one from apps.js — so one click downloaded two different files, and the fuller one labelled every build "sample". Both fixed; the button now says "Export register (JSON)". The file was then opened: `ingato-studio-2026-12-25.json`, app "Ingato+", host and mode of the register that answered, 6 keys, 8 log rows, chain ok, policy 90 days, and every long string in it is a log hash — nothing token-shaped and unexplained |
| 16 | Key detail: ping, rotate, revoke | Driven in Chrome on a seeded register. Ping on an active key answers "Ping ok · active. Fingerprint on file, value not held"; rotate registers a new fingerprint and retires the old one after the overlap; revoke stops the key. The register's own state afterwards: 7 keys, retiring 2, revoked 2, newest log entries `rotate 29979299 replaces 11223344` then `revoke 29979299 immediate`. Before this pass those two buttons changed only the browser's copy, so a reload undid the rotation |
| 17 | Decoy keys | Driven in Chrome. Generate without a label is refused with "Give the decoy a label first: it is how a hit is named"; with one, a 48-character value is shown once, its fingerprint `6ed65f53` is recorded, it appears under Watching with Stop watching, and the register's own `/api/registry/decoys` lists it as planted. Screenshot `ui/dC-decoys.png` |
| 18 | Import | Driven in Chrome. Two pasted CSV rows → preview says "2 rows · csv, Ready: 2 keys would be created. Nothing has been written yet", the table lists both, Create writes them and answers "2 created"; the register then holds proof-a.example and proof-b.example. Screenshot `ui/dB-import-done.png` |
| 19 | In-browser scan, driven by hand | `ui/d6-leaks-scan.png` — three lines typed into the box, Scan text pressed in a real Chrome: 29 rules ran, one finding came back (Slack token, high) with its 8-character fingerprint, line 3, source "pasted text", timestamp and Mark resolved. The Cloudflare rule needs the word "token" in the key name, so a bare `cf=` line is rightly not a finding; AWS's published example key is skipped by the example allowlist at `scan.js:28` |
| 20 | Configuration screen | `ui/d2-settings.png` — maximum key age read from the register (90 days), the pointer to Alerts for warnings, and the tracked apps list with each fingerprint and status |
| 21 | Owner-only door | `ingato.pages.dev` answers 403 gate JSON on every path but `/robots.txt` (`x-pagegate-version: 4.6.9`) |

## Not fulfilled, and why

| # | Ask | Why not |
| --- | --- | --- |
| 22 | **The token forge, end to end** | The test host runs `provider:"mock", demo:true` and the Create surface says "mock path · no relay configured". It cannot mint a real token, so no mint is shown or claimed. A real bootstrap token in the browser would exercise `functions/api/cf/`, but nothing in this build can prove the round trip without one |
| 23 | **Team roles (owner / editor / viewer)** | No role surface in the studio. The roles were built on the PageGate identity branch, not in this shell |


## Unverified in this pass, and named rather than assumed

- **Alert delivery**: no channel is on and no provider key is set, so nothing was sent.
- **Auto-rotation, end to end**: the runner's own suite passes (48 tests, 0 fail), Worker
  `ingato-rotation-runner` is deployed on the account (20 Dec) and `rotation.yml` posts to it hourly at
  17 past, carrying no key and no credential in the repo. What was not exercised is a real pass against
  a real provider: that needs `vars.ROTATION_RUNNER_URL` and `secrets.ROTATION_RUN_TOKEN` set on the
  repository and a provider credential inside the runner, none of which I set.

- **Phone widths**: 390px shots for Home, Keys and Audit log exist; Home was read, the other two
  were not.
- **The AWS example key** (`AKIAIOSFODNN7EXAMPLE`) is not flagged, and that is by design: the
  scanner's allowlist skips strings containing "example" (`studio/assets/lib/scan.js:28`). Checked,
  not a gap.

## On the real host, 26 December 05:45–05:49 IST

The D1 row-read cap reset at 05:30 IST, `/api/health` answered `ok:true, store:"d1"`, and the head
was deployed twice: 0f2cc75 as version `09c4a9a3`, then 3bf83f1 as version `7a23ac78`. After each
upload the deployed `/` was byte-identical to `studio/index.html` and every `assets/*.js` and `*.css`
matched the committed tree — 0 mismatches.

Judged from the live pixels: Keys (3 keys, counts 1 active / 1 due soon / 0 overdue, caption naming
the host, tags not pills, blue not green), Audit log (4 entries with real timestamps and hashes,
chain head), and the phone at 390 (52px bar, stats grid, filters, rows). Two rows were registered on
the test host to make those screens real — `testhost-active.example` and `testhost-due.example`,
labelled "test host check", nothing deleted or seeded.

## What this pass changed

- `studio/assets/app.js`: the Audit log renders. Its own renderer, in this file's scope; the log
  surface's boot branch is guarded so a first paint cannot kill the boot; dates print through a real
  formatter.
- `studio/assets/shell.css`: the three `--success-*` reads became the accent, so no green is left.
- `studio/assets/apps.js` and `studio/index.html`: one export binding, one file, named for the
  register that answered, labelled "Export register (JSON)".
- `studio/assets/app.js`: rotate and revoke now write to the register when one answers (they were
  browser-only), the detail panel opens on the rotated key, and its status line prints a real date
  instead of `[object Observable]`.
- `test/auth.test.mjs`: the session-cookie tamper is deterministic (it was a 1-in-256 coin flip that
  failed the postgres-mysql CI job while the code was correct); a forged signature is now a second
  case. CI at 5a97811: sqlite and postgres-mysql both green, 403 tests / 402 pass / 0 fail / 1
  skipped across sqlite, postgres and mysql.
- `docs/PARITY.md`: the reference measured from Pocket ID v3.4.0 and the shell values applied.
