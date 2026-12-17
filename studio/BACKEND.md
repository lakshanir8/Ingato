# Ingato Studio backend

What is behind the interface, why it is built this way, and where each claim is proved by a test that
runs.

```
studio/functions/_lib/policy.js    the rules and the clock: status, counts, reminders
studio/functions/_lib/chain.js     the hash chain: row hash, verify, verify across rotated parts, export envelope
studio/functions/_lib/store.js     the register: register, rotate, revoke, ping, state, detail, log, export, seed
studio/functions/_lib/cf-mock.js   the Cloudflare token API, in Cloudflare's shapes, fake secrets only
studio/functions/_lib/tokens.js    the provider: mock, or live behind an explicit authorisation flag
studio/functions/_lib/http.js      JSON responses, body parsing, origin checks, the clock seam
studio/functions/api/registry/[[path]].js   the register API the interface calls
studio/functions/api/cf/[[path]].js         the relay the browser uses for Cloudflare, mock or live
studio/functions/_middleware.js             PageGate stub, unchanged, covers /api/* as well as the page
```

`API.md` is the contract. This file is the reasoning.

## One register, not two

The Studio writes the same `pgk_*` tables Ingato's core already uses, with the same canonical row
string and the same sha256 chain. A row written by either verifies under the other, and
`test/studio-parity.test.mjs` holds that: the Studio registers a key and Ingato's core verifies the
chain and reads the key, then the core registers one and the Studio reads it, and the two status
functions are compared over every state and boundary. So the question of whether the register writes
in-process or through a PageGate agent key has a cheap answer if he wants it: in-process, one register,
no key. That is his decision, not mine; the wiring is there either way, and the separate-service path
in `api/registry` still works.

The extra columns (label, account, token id, scope, the full digest) are added to the existing table
in place, on first use, so an existing Ingato database upgrades itself and the older deployment keeps
working against the same rows.

## The rules, and where they come from

| rule | value | where it comes from |
| --- | --- | --- |
| Maximum key age | 90 days, refused beyond, never clamped | OpenBao's explicit max TTL: a hard cap no renewal passes |
| Due soon | last 14 days of the window | a read-time projection of the same expiry, never stored |
| Overlap on rotate | 0 to 72 hours, default 24 | Infisical's dual-phase rotation: new credential active, old still valid, old revoked when the overlap ends |
| Revoke | immediate unless an overlap is given | OpenBao: revoking a token invalidates it at once and the record stays |
| One live key per site | enforced under a lock | the register's own rule, kept |
| Ping | 5 a minute per key, then 429 | the register's own rule, kept |

Status is computed on every read from `created_at`, `rotate_by`, `retire_at` and `revoked_at`. There is
no status column, and `test/studio.test.mjs` asserts that. `active` is the only outcome that is not the
consequence of a date having passed, which is what makes an overdue key impossible to render as active.

## The log

One row per event: `seq, ts, event, fp, site, note, prev, hash`, where `hash = sha256(prev|ts|event|fp|site|note)`.
Editing any row breaks that row and every row after it.

Three things were taken from Vault and OpenBao, and one thing was added because they do not have it.

- **Not copied: chaining.** Neither Vault nor OpenBao chains its audit log; each line is independent.
  What they rely on is a keyed HMAC of sensitive values, several devices whose copies can be compared,
  and fail-closed writes. We keep the last two and the digest-not-value property.
- **Rotation without breaking verification.** Their file device has no rotation of its own: it re-opens
  on SIGHUP and logrotate does the rest, and nothing breaks because lines are independent. A chain does
  break at a file boundary, so an export records `first_seq`, `last_seq`, `first_prev` and the head
  hash, and `POST /api/registry/log/verify` accepts several parts and checks the seam: the next part
  must start at the next sequence number with `prev` equal to the previous part's head hash. A missing
  middle and an edited part both fail, and both are tested.
- **The salt trap.** Re-enabling a Vault audit device at the same path mints a new salt and every old
  entry becomes unverifiable. The export names its format, its canonical string and its hash algorithm
  (`ingato-log/1`, `prev|ts|event|fp|site|note`, `sha256`) so a future change cannot silently orphan
  rows.
- **Added: anchors.** The head's seq and hash kept outside the database (a file on another disk, a
  webhook, a note). Rewriting the whole chain and recomputing every hash is then still caught, because
  the rewritten row at the anchored seq no longer has the anchored hash. Tested, including the full
  rewrite.
- **Fail-closed.** A write whose log row cannot be written is undone and reported as failed, so the
  register never reports a change the log does not carry. Tested with a database whose log insert
  throws: the key is not left behind and the request fails with 503.

The dashboard check (`state.chain`) re-hashes new rows and the whole chain at least once a minute; the
explicit verify always re-hashes everything. The window is deliberate and tested.

## Fingerprints

`fp` is `sha256(value)[0:8]`, the display form. `fp_full` is all 64 characters, accepted on the way in,
used as the identity for matching, never returned. That is OpenSSH's split (a full digest is what a key
revocation list matches on; the short form is for people), and it means a collision cannot merge two
keys: the unique index refuses the second one.

Unkeyed sha256 is deliberate. Vault hashes secrets it has already seen, with a keyed HMAC and a salt.
We never see the value, so the digest is computed where the value is, in the browser. For a Cloudflare
token (30 random bytes, `cfat_` prefixed) there is no dictionary to run, and a keyed hash would require
the server to hold the key or the value, which is worse on both counts.

## The Cloudflare flow

Mint, register, rotate, revoke, all against the documented API: `POST /accounts/{id}/tokens`,
`PUT /accounts/{id}/tokens/{tid}/value` (roll), `DELETE /accounts/{id}/tokens/{tid}`,
`GET /user/tokens/verify`, `GET /user/tokens/permission_groups`. The first relay was missing the roll
path and DELETE, so rotation was impossible through it; both are in the allowlist now.

Roll is documented as destructive, so it is the no-overlap choice. Rotation with an overlap mints a
second token with the same policies and deletes the old one when the overlap ends, which is what
Infisical does for API-key providers including Cloudflare.

The mock answers in Cloudflare's exact shapes, including `result` as a bare string on roll, `cfat_`
prefixes and the 9109 Unauthorized error, so the flow that runs against it is the flow that will run
live. The live path is off unless `CF_PROVIDER=live` and `CF_LIVE_AUTHORISED=1` are both set; with
`live` and no authorisation it refuses rather than guessing.

Nothing stores a secret, and that is tested rather than claimed: after a mint and a register, every
column of every table is searched for the token value and must not contain it, and the register's
responses must not contain it either.

## The four checks

| check | test |
| --- | --- |
| A tampered log entry fails verification | `studio.test.mjs` proof 1: edits a row, the chain fails and names the row; the export fails offline too. A second test recomputes every hash and is caught by the anchor |
| An overdue key never renders as active | `studio.test.mjs` proof 2: sweeps the clock every 6 hours from issue to 40 days past the date, asserting `overdue` and never `active`; the boundary itself is overdue; counts, reminders and ping agree |
| A revoked key fails immediately | `studio.test.mjs` proof 3: ping in the same millisecond is refused with `revoked`; revoking twice is 409; the site can take a new key |
| A rotation makes a new fingerprint and keeps the old one as history | `studio.test.mjs` proof 4: new fingerprint, old `retiring` then `revoked`, old row and old registration still in the log, chain verifies over all of it |

All four also run through HTTP in `studio-api.test.mjs`, which is the path the interface uses.

## Running it

```bash
npm test                                   # sqlite, every suite
PGK_TEST_PG=postgres://... npm test        # adds Postgres
PGK_TEST_MYSQL=mysql://... npm test        # adds MySQL
./dev/test-all.sh                          # starts throwaway servers for both, if installed
```

The Studio suites are `test/studio.test.mjs` (rules, clock, chain, the four proofs, on all three
databases), `test/studio-api.test.mjs` (HTTP, the mock token flow, the gate) and
`test/studio-parity.test.mjs` (one register, two entry points).

## Not built, on purpose

- No login of its own. PageGate is the only door, and the middleware covers `/api/*` as well as the
  page, so the register cannot be reached without passing the gate.
- No team roles. The role shown in the sidebar comes from the gate session; the register does not
  invent a second permission system.
- No live Cloudflare call until it is authorised.
- No renewal. A token either still exists or does not; rotate replaces, it does not extend.
- No attempt to reconcile a token deleted at Cloudflare behind the register's back. That is a drift
  check worth having, and it needs a design decision first: whether the register may delete a token it
  did not create.
