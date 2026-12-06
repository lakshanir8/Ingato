# Contributing to Ingato

Thanks for looking. Ingato is a small owner-only tracker for key fingerprints, so changes are kept small and tested.

## Set up
You need Node 22.13 or newer.

```
npm ci
npm test
```

`npm run test:all` runs the same tests and also uses real Postgres and MySQL servers if it finds them (see `dev/servers.sh`). Without them it runs on SQLite only and says so at the top.

To run the server: `PGK_PASSWORD='a-long-password-12+' npm start`.

## How to send a change
1. Open an issue first for anything bigger than a small fix.
2. Branch from `main`. Use a short name such as `fix-ping-limit` or `docs-selfhosting`.
3. Keep each pull request to one idea. Small commits with plain messages ("Refuse rotate-by dates over 90 days").
4. Add or update a test when behaviour changes. Say in the pull request how you checked it.
5. Update the README or `docs/` if the change is visible to users.
6. A maintainer reviews and merges. `main` only moves on a release.

## Ground rules
- Never store, log or send a real key value. Only the 8-character fingerprint.
- No secrets, cookies or personal data in commits, tests or screenshots. Use fake data.
- Rules live in `functions/_lib/core.js` and must stay free of Cloudflare code.
- Say what is tested and what is not. "Untested" is a fine answer in the docs.

## Licence
Ingato is GPL-3.0. By sending a change you agree it is released under the same licence.

## Why tests run one file at a time
The test files share one Postgres and one MySQL database, and each file drops and recreates the tables it uses. Run in parallel they wipe each other's data. `npm test` and `npm run test:all` pass `--test-concurrency=1` (added in the "Run test files one at a time" PR). If you run `node --test` yourself, add it.
