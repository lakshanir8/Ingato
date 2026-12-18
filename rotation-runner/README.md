# Ingato rotation runner

The job that rotates a site's provider key on schedule, and tells Ingato only the new fingerprint.

Ingato holds fingerprints and dates, never a key. That is why it cannot rotate anything by itself: a rotation needs
the old key and the new one, and Ingato must never see either. This runner is the other half. It holds one provider
credential in its own secret store, mints the replacement, and reports eight hex characters.

## What it never does

- It never sends a key value to Ingato. The register's only input is `sha256(value)[0:8]`, and the request body is
  checked: a field named `key`, `value`, `secret`, `token` or `password` is refused with a 422.
- It never logs a key value. Every line goes through `src/log.mjs`, which drops any line that looks like it carries a
  secret instead of writing it. The only key-shaped thing in a log line is a fingerprint.
- It never writes a key value to storage. There is no database in the runner: a value lives in one function call and
  then only its fingerprint does.
- It never touches a token it did not create. Every name it looks for starts with its own prefix.

## The flow

One cron pass, per configured site:

1. **Read the schedule** from Ingato (`GET /api/runner/schedule`): every key with a rotate-by date, its status from
   the register's clock, and the stop time of a key that is inside an overlap.
2. **Find the live token** at the provider by name. The name is the pointer: `ingato-runner/<site>/<fingerprint>`.
   There is no column in Ingato for a provider id, and no second database to keep in step.
3. **Mint the replacement** with the old token's own policies, name, condition and a future expiry.
4. **Rename it** to carry its new fingerprint, and **verify it** with the provider (`/user/tokens/verify`).
   A key that does not work is never recorded.
5. **Tell Ingato** (`POST /api/runner/rotate`): old fingerprint, new fingerprint, overlap hours.
6. **Ping** the new fingerprint in the register, which proves the register shows it as live.
7. **Wait out the overlap.** A later pass finds the old key past its stop time, deletes the old token at the
   provider, and records the stop in Ingato.

The old key keeps working for the whole overlap, so nothing that uses it breaks at the moment of rotation.

## What it needs from you, and nothing else

1. **Ingato deployed** with one extra environment variable, `PGK_ROTATION_TOKEN_SHA256`, and the
   `/api/runner/` path ungated (this branch's `functions/_middleware.js` already does that; the path carries its
   own bearer token, and the gate is for people, not for a server).
2. **A Cloudflare API token** for the account whose tokens it rotates, with `Account API Tokens Write` and
   `Account API Tokens Read`, scoped to that one account. This is the strongest secret in the system: it can mint a
   token with any permission on the account. Treat it like a root key, not like an app key.
3. **A rotation token** for the runner, which is the only thing Ingato accepts on those four paths.
4. **A site list**: which Ingato site maps to which provider account.
5. **A Worker** to run it on. Free plan, one cron trigger, no database.

No dashboard step, no DNS record, no second credential.

## Set it up

```bash
# 1. Make the rotation token pair. The first line goes to the runner as a secret; the second is the register's env var.
node -e "const c=require('node:crypto');const t=c.randomBytes(32).toString('base64url');console.log(t);console.log(c.createHash('sha256').update(t).digest('hex'))"

# 2. In the Ingato deployment (Cloudflare Pages, Settings, Environment variables):
#    PGK_ROTATION_TOKEN_SHA256 = <the sha256 from step 1>
#    Self-hosted: the same name in .env, see .env.example.

# 3. In the runner directory:
cd rotation-runner
npx wrangler deploy                      # creates the Worker and its hourly trigger
npx wrangler secret put INGATO_ROTATION_TOKEN      # <the token from step 1>
npx wrangler secret put CF_API_TOKEN               # the Cloudflare credential from "What it needs"
#    GitHub App as the second provider:
# npx wrangler secret put GITHUB_APP_ID
# npx wrangler secret put GITHUB_APP_PRIVATE_KEY    # paste the PEM as one value; escaped \n is accepted

# 4. Fill in the site list in wrangler.toml, then deploy again:
#    SITES = '[{"site":"shop.example","provider":"cloudflare","account_id":"031a915f0c89229cace77490743ba4d4"}]'
npx wrangler deploy

# 5. Check it is configured (no secret is echoed, no site list is returned):
curl https://ingato-rotation-runner.<your-subdomain>.workers.dev/health
```

Before the first real rotation, register the site's **current** key in Ingato and name that provider token
`ingato-runner/<site>/<fingerprint>` by hand. The runner only rotates a key it can find by that name; if it cannot
find one it stops and says so instead of minting a second live key.

The token must be created by the credential the runner holds, or renamed by hand to that name, because Cloudflare
does not let a token be renamed by anyone who did not create it.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `INGATO_URL` | none | The register's origin, `https://...` only |
| `INGATO_ROTATION_TOKEN` | none | Secret. The bearer Ingato checks against `PGK_ROTATION_TOKEN_SHA256` |
| `CF_API_TOKEN` | none | Secret. Cloudflare credential, one account, API Tokens Write and Read |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` | none | Secrets. GitHub App, for the github provider only |
| `SITES` | `[]` | `[{"site","provider","account_id"}]` or `{"site","provider","installation_id"}` |
| `LEAD_DAYS` | 14 | Rotate when the rotate-by date is this close. 0 to 89 |
| `OVERLAP_HOURS` | 24 | How long the old key keeps working. 0 to 72, the register's own cap |
| `NAME_PREFIX` | `ingato-runner` | The name convention that points at a fingerprint |
| `ORPHAN_GRACE_HOURS` | 24 | How old an unregistered token of ours must be before a sweep deletes it |

## When a rotation fails halfway

The register is a claim about dates. Only the provider knows whether a token still works. So the runner always
makes the provider true first, and the register second. What that means in each case:

| Where it stopped | What is true afterwards | What happens next | What you may have to do |
|---|---|---|---|
| Before the new token exists (find, mint) | Nothing changed. The old key works. | The next pass tries again. | Fix the credential or the name, nothing else. |
| After mint, before Ingato is told | The new token exists at the provider; the register still has the old key live. | The runner deletes the new token at once. If the Worker died in between, the sweep deletes it after `ORPHAN_GRACE_HOURS`, because it carries the runner's own name and the register does not know its fingerprint. | Nothing, unless the sweep also fails: then delete the `.../pending-*` token by hand. |
| After Ingato is told, before the ping | The rotation is recorded and both tokens are alive for the overlap. | The next pass does not rotate again (an overlap is open) and reports the warning in the log. | Check `/api/state`: the new key should be `active`. If it is not, the register has a problem, not the key. |
| After the overlap, provider delete fails | The register's clock already shows the old key stopped, but the old token still works at the provider. **This is the one state that needs a person.** | Every pass retries the delete and logs `old-key-still-live`. The stop is not recorded until the token is really gone. | Look at the provider's token list for `ingato-runner/<site>/<old fingerprint>`. Delete it, or fix why the credential cannot. |
| After the provider delete, register revoke fails | The old token is gone; the register still lists it with a stop time in the past. | The next pass revokes again (`409 already revoked` counts as done). | Nothing. |

To see the register's own view at any moment:

```bash
curl -H "Authorization: Bearer $INGATO_ROTATION_TOKEN" https://<ingato-origin>/api/runner/schedule
```

Every answer there is a fingerprint, a site and a date. There is no key value to leak.

## Providers

The seam is one file per provider (`src/providers/`), answering `find`, `mint`, `verify`, `remove`, `revoke` and
`listOwn`. `src/rotate.mjs` knows nothing about Cloudflare or GitHub beyond the name it logs.

- **cloudflare** (first): account API tokens. Create with the old policies, rename to the new fingerprint, verify,
  delete the old one after the overlap. Checked against `developers.cloudflare.com/api` on 2026-12-18: there is no
  "roll" endpoint, so a rotation is a create and a delete.
- **github** (second): GitHub App installation tokens, the only GitHub credential an API can mint. A token lives one
  hour, cannot be listed and cannot be revoked by anyone but itself, so `find` answers null, `revoke` answers
  `expires-on-its-own`, and the overlap step is the token's own lifetime. This provider rotates a credential the
  runner's App holds, not a long-lived key a site was given. A fine-grained PAT cannot be rotated by API at all.

## Tests

```bash
npm test              # from the repository root: the register's tests and the runner's
npm run test:runner   # the runner alone
```

The runner's tests use an in-memory register that follows the register's rules and an in-memory provider, plus fake
`api.cloudflare.com` and `api.github.com` responses. They cover: a normal rotation, a register that refuses, a
provider that will not mint, a new key that does not verify, a live key with no matching token, an overlap that has
run out, a provider that will not drop the old token, a second pass during an open overlap, the orphan sweep, and
the rule that no key value reaches a log line.

## Free tier

One Worker, one cron trigger, a handful of fetches per rotation. Nothing here needs a paid feature: no Durable
Objects, no Queues, no KV, no D1. The runner is stateless between passes, which is what makes that possible.

## What it cannot do

- **A renamed token is invisible.** If someone renames a token in the dashboard, the runner cannot find it by
  fingerprint and stops with `no-provider-object` rather than minting a second live key. Rename it back, or rotate
  by hand.
- **It rotates tokens it can create.** A provider that only lets a human mint a key (a fine-grained GitHub PAT, a
  Stripe restricted key) can still be tracked by Ingato, but its rotation stays manual.
- **It does not decide policy.** Lead time, overlap and the 90-day cap come from the register; the runner applies
  them.
- **Not proven against the live Cloudflare API.** Every endpoint was read from the current docs and pinned by tests
  against recorded shapes, but no token was minted on a real account from this branch.
