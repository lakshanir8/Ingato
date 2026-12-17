# Ingato Studio API

The contract the interface calls. Two namespaces, both behind the PageGate middleware, both same
origin. Every write also needs an `Origin` header equal to the site's own origin; a write without one
is refused with 403, and so is a write from another site.

- `/api/registry/*` is the register: keys, status, rotation, revocation, the log.
- `/api/cf/*` is Cloudflare: the documented token API, answered by a mock until the live path is
  authorised. The browser uses the same paths either way.

Errors are `{ ok: false, error: "<one sentence>", code?: <string> }` with 400 (bad body), 403 (origin,
path or authorisation), 404 (unknown), 409 (a rule refused it), 422 (a field is wrong), 429 (rate
limited), 503 (the register could not write, so nothing changed).

## A key, as every endpoint returns it

```json
{
  "id": "k-a1b2c3d4", "site": "ci-deploy-pages", "fp": "a1b2c3d4",
  "label": "CI deploy", "account_id": "031a915f0c89229cace77490743ba4d4",
  "token_id": "ed17574386854bf78a67040be0a770b0", "scope": "Cloudflare Pages:Edit",
  "source": "studio", "created_at": 1766016000000, "rotate_by": 1768608000000,
  "revoked_at": null, "retire_at": null, "replaced_by": null,
  "status": "active", "lifecycle": "active", "due_soon": false,
  "days_left": 30, "days_overdue": 0, "stops_at": null
}
```

`status` is the word to show: `active`, `due_soon`, `overdue`, `retiring`, `revoked`.
`lifecycle` is the state machine under it: `active`, `retiring`, `overdue`, `revoked`. They differ only
in that `due_soon` is an `active` key inside the last 14 days of its window. Both are computed from
the clock on every read; nothing stores a status. A key past its `rotate_by` date is never `active`.

`fp` is the first 8 hex characters of the sha256 of the token value, and it is all the register keeps.
`fp_full` (all 64) is accepted on the way in and never handed back out; it is the identity used for
matching, so two keys can never be silently confused.

## The register

| call | body / query | answer |
| --- | --- | --- |
| `GET /api/registry/mode` | | `{ mode:"ingato", store:"studio", reachable:true, provider:"mock"\|"live"\|"locked", now }` |
| `GET /api/registry/state` | | `{ now, policy, statuses, keys[], counts, reminders[], log[50], chain }` |
| `GET /api/registry/policy` | | `{ policy, facts[5] }` |
| `GET /api/registry/keys/:fp` | | `{ ok, key, log[50] }` for that key and its site |
| `GET /api/registry/log` | `?limit=50&before=<seq>` | `{ ok, count, rows, more }`, newest first |
| `GET /api/registry/log/verify` | | `{ ok, count, head }` or `{ ok:false, brokenAt, reason }` |
| `GET /api/registry/log/export` | `?format=json\|csv` | a file; JSON is the signed envelope |
| `POST /api/registry/log/verify` | `{ anchors }`, `{ rows }` or `{ parts:[{rows}] }` | anchors against this register, or an export checked offline |
| `POST /api/registry/register` | `{ fp \| fp_full, site, label?, account_id?, token_id?, scope?, rotate_by?, note? }` | `{ ok, mode:"ingato", key, rotate_by }` |
| `POST /api/registry/rotate` | `{ fp, new_fp \| new_fp_full, overlap_hours?, rotate_by?, token_id?, label?, scope? }` | `{ ok, mode, old, new, old_stops_at, key }` |
| `POST /api/registry/revoke` | `{ fp, overlap_hours? }` | `{ ok, mode, fp, stops_at, immediate }` |
| `POST /api/registry/ping` | `{ fp }` | `{ ok, status, site, note, warning? }` |
| `POST /api/registry/seed` | | demo data; replaces everything |

`mode` is `ingato` whenever the register answered, which is the value the interface already checks
before it uses the answer instead of its local copy.

`counts` is `{ total, active, due_soon, overdue, retiring, revoked }`. `chain` is `{ ok, count, head }`,
or `{ ok:false, brokenAt, reason }` when a row no longer hashes to what it says. The dashboard check
re-hashes new rows and the whole chain at least once a minute; `log/verify` always re-hashes
everything.

`register` refuses a body with a field named key, value, secret, token, password, apikey, api_key or
bootstrap (422), a fingerprint that is not 8 or 64 lowercase hex, a site that is not hostname-shaped, a
second live key for a site (409), a fingerprint already on file (409), and a `rotate_by` that is past or
more than 90 days out (422).

`rotate` takes the old fingerprint and the new one, and an overlap of 0 to 72 hours (default 24). The
old key keeps working for the overlap (`retiring`), then stops (`revoked`). It stays a row and stays in
the log: history is not deleted. Rotating a key that is already `retiring` or `revoked` is refused (409).

`revoke` with no overlap stops the key immediately: a ping in the same millisecond is refused.

`ping` answers by date, because the register holds no value: `{ ok:true }` for `active`, `due_soon` and
`retiring`; `{ ok:false, status }` for `overdue`, `revoked` and `unknown`. Five pings a minute per key,
then 429.

## Cloudflare

| call | body | answer |
| --- | --- | --- |
| `GET /api/cf/__ping` | | `{ ok, relay, provider }` |
| `GET /api/cf/accounts` | | `{ success, result:[{id,name}] }` |
| `GET /api/cf/user/tokens/permission_groups` | `?per_page=200` | `{ success, result:[{id,name,scopes,is_selectable}] }` |
| `POST /api/cf/accounts/:id/tokens` | `{ name, policies:[{effect,permission_groups:[{id}],resources}], expires_on? }` | `{ success, result:{ id, name, status, issued_on, expires_on, token_prefix, token_suffix, value } }` |
| `PUT /api/cf/accounts/:id/tokens/:tid/value` | none | `{ success, result:"<new secret>" }` |
| `DELETE /api/cf/accounts/:id/tokens/:tid` | none | `{ success, result:{ id } }` |
| `GET /api/cf/accounts/:id/tokens` | | list, never a secret |
| `GET /api/cf/accounts/:id/tokens/:tid` | | one token, never a secret |
| `GET /api/cf/user/tokens/verify` | bearer | `{ success, result:{ id, status } }` for the caller's own token |

`value` comes back once, on create and on roll. Nothing here stores it, logs it or caches it.

**Roll is single-phase.** Cloudflare documents `PUT .../value` as destructive: the current secret stops
working immediately. So a rotation that must overlap does not roll. It mints a second token with the
same policies, registers the new fingerprint, and deletes the old token when the overlap ends. Roll is
the explicit no-overlap choice.

**The mock.** With `CF_PROVIDER` unset or `mock`, these paths answer from an in-memory mock in
Cloudflare's exact shapes: fake `cfat_` secrets, a 32-hex sample account, permission groups named the
way the presets name them. Any bearer of 20 characters or more is accepted, because the mock cannot
check a credential that belongs to Cloudflare. `user/tokens/verify` only recognises secrets the mock
issued.

**The live path** needs `CF_PROVIDER=live` and `CF_LIVE_AUTHORISED=1` set on the deployment. With
`live` and no authorisation the answer is 403 `live_cloudflare_not_authorised`, not a guess. Live
relays the browser's own `Authorization` header and needs a bootstrap token with Account API Tokens:
Write.

**Two things the interface should take from here.** A Cloudflare account id is 32 hex characters; the
sample id hardcoded in `assets/app.js` is 31, so the relay refuses it, and the id to use is the one
`GET /api/cf/accounts` returns. And a rotation is two calls: mint at `/api/cf`, then `rotate` with the
new digest. If the second call fails, keep the new value and retry; if it had already succeeded, the
retry answers 409 with the fingerprint already on file, which is the safe failure.
