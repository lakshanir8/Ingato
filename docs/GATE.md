# The gate: how PageGate Auth works, and how to gate a self-hosted copy

Facts below come from the PageGate repo (`PAGEGATE-AUTH.md` and `pagegate-auth/gate.js`, 780 lines, plus `pagegate-auth/adapters/`). I read them and ran its own tests (60 of 60 passed on this machine). Where something is my own reasoning it says so.

## 1. What PageGate Auth is
One file, `gate.js`, that runs before your site. It exports one call: `gateFetch(request, env, next)`.
- If the visitor is allowed, it calls `next()` (your page or API) and adds its cookies to the answer.
- If not, it answers itself: the entry page (browsers), a 403 JSON (API calls), a 429 (locked out) or a 503 (broken setup).
On Cloudflare it is the Pages middleware. A tiny stub in each site forwards every request to one shared gate service. That is how this preview is protected.

## 2. A request, step by step
1. The request arrives. The gate checks the path first, on every path. There is no "public by default" page, apart from the few the site lists as ungated.
2. It looks for a signed session cookie. A good one means the visitor passes.
3. No session: it looks for a device cookie (30 days) and an agent key (Bearer header).
4. Otherwise: the entry page, with a code box. The visitor types the code, the form posts to `/auth/login`.
5. The login first counts the attempt against the lockout, then checks the code. Wrong code: back to the entry page. Right code: session and device cookies are set.
6. If the owner has the authenticator turned on, a right code leads to a second page first (see section 6).

## 3. Roles and codes
- A role is a name, a secret, and an access level. Defaults: `admin` (write) and `view` (read only, GET and HEAD).
- A secret is a 6-digit code or a passphrase up to 1024 characters. All roles must differ from each other.
- Secrets live only in environment secrets, never in code.
- Every role is checked on every attempt, with a constant-time compare, so timing does not reveal which one was close.

## 4. Cookies and sessions
- A session lasts 30 minutes, a device cookie 30 days. Both are signed with HMAC-SHA256 using `GATE_SESSION_SECRET` (32+ characters, random, per site) and carry the role and an expiry.
- Cookie names start with `__Host-`. The browser then insists on Secure, Path=/ and no Domain, so a sibling subdomain cannot plant or replace them. Cookies are HttpOnly and SameSite=Lax.
- A forged, edited, expired or other-site cookie fails.
- Login and logout posts must come from the same origin. Login bodies are capped at 8 KB.
- Fail closed: a missing, duplicated or too-long secret, or a session secret under 32 characters, gives 503, never an open page.

## 5. Lockout
- 5 attempts per IP and 40 in total, per 15 minutes. The attempt is counted before the code is checked. Counters are stored durably (table `gate_attempts`).
- If the counter store is down, or there is no client IP, it fails closed.
- Agent keys skip the login form and the lockout. Existing device cookies keep working during a lockout.

## 6. Authenticator (TOTP) and reset
- Optional, owner role only. A right code leads to a 5-minute pending cookie and a page asking for the 6-digit authenticator code (RFC 6238: SHA-1, 30 seconds, 6 digits, one step either side), or a backup code.
- A used code step cannot be used twice (table `gate_used`). Backup codes are kept only as SHA-256 hashes and each works once.
- Second-step tries share the login lockout.
- From the browser: `/auth/2fa` offers Enable or Skip. Enable shows a QR code and 8 backup codes once and only turns on after a right 6-digit code. The TOTP secret is stored sealed (AES-GCM, key derived from the session secret).
- Reset (`/auth/reset`): one unused backup code, then a new owner code, then a new authenticator. Nothing changes until the new code is confirmed, and then every older session stops working. The new owner code is stored as PBKDF2-SHA-256 (100,000 rounds, salted).
- Honest limits from its own docs: a revoked session can stay valid up to 5 seconds on other servers (cache), and backup codes and the owner hash are only as safe as the database holding them. Rotating the session secret makes the sealed TOTP secret unreadable (login answers 503 until reset).
- **Right now this preview's owner login has no authenticator step.** I saw the login go straight in. Turning it on is a change to the shared gate, which I did not make.

## 7. Where it keeps state
Three small tables, created on first use: `gate_attempts` (lockout), `gate_used` (one-time codes), `gate_owner` (2FA choice, sealed secret, backup hashes, reset data). On Cloudflare that is a D1 database. Without a database it still works but lockout counters live in one server's memory and backup codes are refused.

## 8. It already runs outside Cloudflare
The repo ships `pagegate-auth/adapters/`:
- `node.js` and `proxy.mjs`: a standalone reverse proxy and an Express/plain-http middleware (Node 22+).
- `sqlite-store.js`: a D1-shaped store on SQLite, so lockout, backup codes and the browser 2FA pages work with no Cloudflare.
- `hono.js`, `bun.js`, `common.js`, and snippets for Next, Astro and SvelteKit. The README of those snippets says they were **not run** against real apps.
So the answer to "how do I gate a self-hosted copy" is mostly: use it.

## 9. Three ways to gate this self-hosted server
**A. PageGate's proxy in front (recommended, tested).**
```
# 1. this server, no login of its own, localhost only
PGK_ALLOW_NO_AUTH=1 PGK_HOST=127.0.0.1 PGK_PORT=8787 PGK_PUBLIC_ORIGIN=https://keys.example.com npm start
# 2. the PageGate proxy in front, from a PageGate checkout
GATE_UPSTREAM=http://127.0.0.1:8787 GATE_ADMIN_PIN=... GATE_VIEW_PIN=... GATE_SESSION_SECRET=... \
GATE_PUBLIC_ORIGIN=https://keys.example.com GATE_TRUST_PROXY=1 PORT=8788 node pagegate-auth/adapters/proxy.mjs
# 3. your HTTPS proxy (Caddy or nginx) sends the public address to port 8788 and overwrites X-Forwarded-For
```
`test/pagegate-proxy.test.mjs` checks this (run with `PAGEGATE_DIR=/path/to/pagegate`). Result: anonymous page and API get 403, the admin code opens the page and API and can write, the view code can read but its write gets 403, a wrong code gets nothing. `PGK_PUBLIC_ORIGIN` must equal the address in `GATE_PUBLIC_ORIGIN`, or writes fail with 403 (found by the test). Not tested: HTTPS, a real reverse proxy, the 2FA pages in this setup, and a phone.
Anyone who can reach port 8787 directly skips the gate, so keep it on 127.0.0.1 or a private network.

**B. The built-in owner login (shipped, simplest).** HTTP Basic with one password, a 10-failure lockout per address, no authenticator, no reset. Fine for a private network or behind HTTPS on a small setup. Tested.

**C. Build a gate from scratch (only if A does not fit).** Minimum, in order of importance (my own list, derived from section 2 to 7, not tested):
1. Check every path on the server, not in the page. Fail closed on any error.
2. One secret from the environment, compared in constant time. Count failures before checking.
3. A signed session cookie: HMAC over role and expiry, HttpOnly, Secure, SameSite, short life. Never store the secret in the cookie.
4. A lockout that survives restarts (a small table), per IP and global, failing closed.
5. Same-origin check on every POST, including login and logout.
6. An authenticator step (RFC 6238 is about 40 lines with Web Crypto), with one-time backup codes stored as hashes, and no reuse of a used step.
7. A reset path that needs a backup code, and that ends all older sessions.
8. Tests for each rule, with a wrong cookie, an old cookie, a replayed code, a locked-out address and a failing store.
Effort: about 2 to 3 days to match PageGate's behaviour, and it would duplicate a tested 780-line file. I would not do it unless the licence or the stack rules out option A.

## 10. What was tested and what was only reasoned
Tested: PageGate's own 60 tests; the proxy-in-front recipe on localhost (section 9A); the built-in login (section 9B).
Reasoned only: section 9C; HTTPS and reverse proxy behaviour; the 2FA pages with this app; Docker.
