# Installing the register into the Studio build

The register runs on the site's own D1 database. No upstream service, no service token, no second
account. Drop the files in, bind one database, apply one schema file, done.

## Files

From this branch, into the Pages project root (the directory that holds `index.html`, which is
`studio/` in the repo):

| file here | goes to |
| --- | --- |
| `functions/api/registry/[[path]].js` | `functions/api/registry/[[path]].js` |
| `functions/_lib/store.js` | `functions/_lib/store.js` |
| `functions/_lib/policy.js` | `functions/_lib/policy.js` |
| `functions/_lib/chain.js` | `functions/_lib/chain.js` |
| `functions/_lib/http.js` | `functions/_lib/http.js` |
| `functions/_lib/tokens.js` | `functions/_lib/tokens.js` |
| `functions/_lib/cf-mock.js` | `functions/_lib/cf-mock.js` |
| `schema.sql` | `schema.sql` (not served; it is for wrangler) |

`functions/_middleware.js` is already in the build and unchanged. It gates every path, `/api/*`
included, and fails closed: with no `PAGEGATE` binding every request gets 503 by design.

The handler imports only from `../_lib/`, so the set above is self-contained. It uses no Node API
(no `fs`, no `path`, no `process`), no top-level `await`, and only `crypto`, `fetch` and `Response`,
all of which Pages provides.

## Bind the database

`wrangler d1 create ingato-studio` prints a `database_id`. Put this in `wrangler.toml` at the project
root, next to the existing Pages settings:

```toml
name = "test-ingato"
pages_build_output_dir = "."

[[d1_databases]]
binding = "DB"
database_name = "ingato-studio"
database_id = "<the id wrangler printed>"
```

The binding must be named `DB`: that is the name the handler reads as `env.DB`, and with no binding it
answers 503 `no database bound` rather than pretending.

## Apply the schema

```bash
wrangler d1 execute ingato-studio --remote --file=./schema.sql
```

`--local` instead of `--remote` applies it to the local database that `wrangler pages dev` uses. The
file is idempotent: every statement is `IF NOT EXISTS` or `OR IGNORE`, so running it again is safe.

The handler also creates the schema itself on the first request, so applying the file is not strictly
required; it just means the first request does not pay for it.

## Environment

Nothing is required. No `INGATO_URL`, no `INGATO_SERVICE_TOKEN`, no secret of any kind: the register
writes its own database.

Two optional settings, both about Cloudflare, neither needed for the register to work:

| variable | default | what it does |
| --- | --- | --- |
| `CF_PROVIDER` | `mock` | `mock` answers the token endpoints from fixtures; `live` turns on the real relay |
| `CF_LIVE_AUTHORISED` | unset | must be `1` as well for `live`; without it the relay refuses with 403 instead of calling Cloudflare |

## What it replaces

The registry function in the deployed build implements two routes, `mode` and `register`, and
`register` forwards to `ingato.pages.dev` when `INGATO_URL` and `INGATO_SERVICE_TOKEN` are set. This
version implements the whole surface on the local database and forwards nowhere:

| route | |
| --- | --- |
| `GET mode` | `{ mode:"ingato", store:"studio", reachable:true, provider, now }` |
| `GET state` | keys with their status, counts, reminders, the last 50 log rows, the chain check |
| `GET policy` | the rules as data |
| `GET keys/:fp` | one key and its log |
| `GET log` | the log, newest first, paged with `?limit` and `?before` |
| `GET log/verify` | re-hashes the whole chain |
| `GET log/export` | the log as JSON (the signed envelope) or CSV |
| `POST log/verify` | checks anchors, an exported log, or rotated parts of one |
| `POST register` | `{ fp or fp_full, site, label, account_id, token_id, scope, rotate_by, note }` |
| `POST rotate` | `{ fp, new_fp or new_fp_full, overlap_hours, rotate_by }` |
| `POST revoke` | `{ fp, overlap_hours }` |
| `POST ping` | `{ fp }` |
| `POST seed` | demo data; replaces everything |

Every write needs an `Origin` header equal to the site's own origin, and every route runs behind the
gate. `API.md` has the request and response shapes, `BACKEND.md` has the reasoning.
