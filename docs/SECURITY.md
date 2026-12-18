# Ingato by PageGate: security notes

Written by the author of the code. It is a self-review with tests, not an outside audit.

## 1. Race fix (measured)
Rules that check, then write (one key per site, ping limit, rotate, revoke) used to be beatable by two writers at once.
`test/race.test.mjs` uses two separate connections, like two server processes.

| Database | Before: one-key-per-site beaten | Before: pings allowed (limit 5) | After |
|---|---|---|---|
| SQLite | 20 of 20 rounds | 40 of 40 | 0 of 20, 5 allowed |
| PostgreSQL 17 | 19 of 20 | 39 of 40 | 0 of 20, 5 allowed |
| MySQL 8.4.9 | 20 of 20 | 40 of 40 | 0 of 20, 5 allowed |

The fix is `withLock` in `functions/_lib/core.js`: an INSERT into `pgk_locks` with the lock name as primary key. One insert wins on every database, including Cloudflare D1, which has no multi-statement transactions. A holder that crashes loses the lock after 15 seconds. Reasoned, not tested: a pause longer than 15 s inside one request could let a second writer in.

## 2. Log anchors
The chain catches an edited or deleted row. It does not catch someone who rewrites every row and recomputes every hash (measured: `test/anchor.test.mjs`, the plain check passes after a full rewrite). An anchor is the newest row's number and hash saved somewhere the database owner cannot quietly edit. A later check compares: a rewritten row or a truncated log no longer matches.

- Targets (self-hosted server): `PGK_ANCHOR_FILE` (appends a line) and `PGK_ANCHOR_WEBHOOK_URL` (POST, optional HMAC signature). Both off by default.
- What leaves: service name, seq, row count, head hash, time. No key, fingerprint or site (tested).
- Push now: `POST /api/anchor/push`. Timer: `PGK_ANCHOR_EVERY_MIN`. Check: `GET /api/anchor/check-file`.
- On Cloudflare: `GET /api/anchor` returns the head, and `POST /api/anchor/check` checks a list you give it. Nothing pushes by itself.
- Limit: a file on the same disk, written by the same account, adds little. Use another disk, another machine, or a receiver you control. If the attacker can edit both, nothing helps.

## 3. Authenticator login (self-hosted)
Set `PGK_TOTP_SECRET` (or `_FILE`). Login is then a form: username, password, and a 6-digit code or one recovery code. A signed cookie (HttpOnly, SameSite=Strict, Secure when `PGK_PUBLIC_ORIGIN` is https, 8 hours) keeps you in. Sessions end when the server restarts.

- RFC 4226 and RFC 6238 test vectors pass. The code window is one step either side. A code works once.
- Basic auth is refused in this mode, because it would skip the code (tested).
- Recovery: `node scripts/totp-setup.mjs /path/recovery.txt` makes a new secret and 8 codes, prints them once to your terminal, and stores only hashes. A used code is removed. To recover from a lost phone, use a code, then run the script again. If you lose the phone and the codes, you need access to the host: stop the server, unset `PGK_TOTP_SECRET`, restart with the password only.
- Same lockout as the password: 10 failures, 10 minutes.
- Not tested: a real authenticator app scanning the setup link, and a real HTTPS proxy.
- On Cloudflare, the login is PageGate Auth. Its own authenticator is a PageGate setting, not changed here.

## 4. Review findings and probes
`test/security.test.mjs` (all pass). Probed: path traversal (plain, encoded, raw socket), other methods, bad and oversized bodies, SQL-looking and script-looking input in site, fingerprint and note, key-like field names in any case, `__proto__` in the body, cross-origin and look-alike origins, `X-Forwarded-For` and the lockout, response headers.

Fixed in this pass:
- The page now escapes every value it writes into HTML, including fingerprints, event names and status (these were already limited by the server, so this is defence in depth), and escapes the single quote.
- Added a Content-Security-Policy and other headers to the server and a `_headers` file for Cloudflare Pages. The CSP allows inline script, because the page is one file. Pages `_headers` is not tested on a live deploy.
- The dashboard hash check re-hashed the whole log on every load: 34 requests/s at 1,200 log rows. It now checks only new rows, with a full re-hash every 60 s: about 210 to 300 requests/s. A single edited old row can show up to 60 s late on the dashboard. `/api/log/verify` and the export always re-hash everything.

Fixed in the second pass (measured):
- Log growth by ping spam: rate-limited pings and pings for unknown keys are capped at 30 rows a minute, then one `log-throttled` row. 600 spam pings in a minute now make 37 rows. In the load run the log went from 1,200 rows to about 513 for the same traffic. Real pings of registered keys are still logged.
- Lock lease running out: `register` re-checks after writing and removes its own key if a second live key appeared. With the lock removed, 0 of 20 rounds ended with two live keys on all three databases. Cost: when two writers collide with no lock, both can be refused (16 to 20 of 20 rounds), so the user retries. Rotate and revoke have no post-write check; this stays reasoned, not tested.
- Lockout behind a proxy: set `PGK_TRUST_PROXY=1` only if a proxy you run sets X-Forwarded-For. The last entry is used, so each client has its own counter (tested).
- Local D1 run: the Cloudflare function ran under `wrangler pages dev` with a local D1 (workerd). 200 registers, 1,000 pings, 300 state loads: 0 errors, exactly 250 pings allowed, chain intact. It is not Cloudflare's real D1, and the PageGate gate was removed for that run.
- UI smoke 9 of 9 on SQLite, PostgreSQL and MySQL.

Known and not fixed:
- Basic-auth mode sends the password on every request. Use HTTPS, or the authenticator login.
- Rotate and revoke rely on the lock only (no post-write check).
- No audit by anyone else. No real phone, real HTTPS proxy, or real authenticator app test.

## 5. Load test (measured, one machine, `dev/load.mjs`; first run, before the log cap)
Server and test client on the same laptop-class box, 200 sites, 1,000 pings, 300 state loads. 0 errors on any run. Hash chain intact after the run on all three databases (1,200 rows).

| Database | Register | Ping (c=20) | State load (before, after fix) |
|---|---|---|---|
| SQLite | 320/s | 505/s | 34/s, 303/s |
| PostgreSQL 17 | 308/s | 487/s | 36/s, 272/s |
| MySQL 8.4.9 | 221/s | 298/s | 33/s, 212/s |

These are localhost numbers with no network and no TLS. They show no collapse and no lost rows, not what a public site would do. Cloudflare D1 was not load tested.

## 9. Leak scanner and decoy keys

**The scanner never holds a key.** `scanText()` matches, hashes and drops the text inside one function; findings carry
`{ rule, line, fp, name, severity, decoy }` and no field is copied from the match. Tested: the serialized findings do not
contain the value or a prefix of it (`test/scan.test.mjs`). The CLI prints the same fields, the report file holds the same
fields, and the baseline holds rule + fingerprint + file. A report is safe to attach to a run.

**Where the text goes.** Nowhere. The studio scans in the tab; `scripts/scan.mjs` reads files on the machine it runs on.
The only network call either makes is optional: `--report URL` posts `{ fp, rule }` (no path, no value) to your own
Ingato's `POST /api/leak/report`, which answers `matched:false` for a fingerprint it does not know.

**Decoys are inert by construction.** The value lives in a reserved namespace (`ingato_dcy_` + 32 base32 characters + a
4-character checksum over the payload). No provider issues or accepts that shape, so it cannot authenticate anywhere even
by accident; the checksum lets the scanner tell our decoy from a random string with the same prefix. The trade-off is
named in `docs/LEAKS.md`: a decoy is recognisable to someone who reads it, and that is the price of guaranteeing it is
inert. A decoy is not a key and unlocks nothing, and its value is never stored: the studio keeps `sha256(value)[0:8]`.

**A decoy ping is indistinguishable from an unknown key.** Same fields, same answer (`test/decoys.test.mjs`), so a thief
learns nothing from the response while the owner gets a `decoy-tripped` log row and an alert. The trip is a noise event:
capped at 30 rows a minute with the other ping noise, so a script cannot grow the log without limit.

**Leak reports cannot flood the log.** One `leak-found` row per key per 10 minutes, whatever the caller sends.

**The workflow.** `.github/workflows/secret-scan.yml` runs the same rules over the working tree and the full history with
`contents: read`. It needs no secret, no npm install and no third-party action beyond checkout and the artifact upload.

**What this does not protect.** A scanner cannot tell a live key from a dead one. A decoy proves a use only where
something scans: the paste box, the file you pick, and the workflow in your repository. Nothing watches the internet for
it. And a secret split across two lines, or inside an image or an archive, is not found.
