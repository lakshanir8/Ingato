# Ingato by PageGate vs the tools we looked at

Read from each project's README, docs and pricing page. None of them was installed or run. "Not stated" means I did not find it in what I read, not that it is absent.

**Biggest difference:** Ingato stores only key fingerprints and dates. It never holds a key. Vault, Doppler, AWS, Keyflare and cf-d1-vault store the secret itself. AuthCell issues and checks API keys. TokenTimer tracks expiry of tokens and certificates, closest to Ingato's job. So Ingato is smaller and safer to leak, and does less.

| | Ingato by PageGate | TokenTimer Core | Keyflare | AuthCell | cf-d1-vault | HashiCorp Vault | Doppler | AWS Secrets Manager |
|---|---|---|---|---|---|---|---|---|
| What it holds | Fingerprints, rotate-by dates, log | Expiry data for tokens, certs, secrets, licences | Encrypted secrets | Hashed API keys it issues | Encrypted credentials, scoped grants | Secrets, dynamic credentials | Secrets | Secrets |
| Language | JavaScript (ES modules), no framework | JavaScript | TypeScript | Go (clients in Node and Python) | TypeScript | Go | Not stated | Not stated (managed) |
| Database | D1, SQLite, PostgreSQL, MySQL | PostgreSQL | D1 | PostgreSQL | D1 | Not read | Not stated | Managed |
| Hosting | Cloudflare Pages, or one Node process | Docker Compose, Kubernetes (Helm) | One Cloudflare Worker | One binary, Docker | Cloudflare Worker | Self-managed or HashiCorp cloud | SaaS | AWS only |
| Login / auth | PageGate Auth on Cloudflare. Self-hosted: password plus authenticator and recovery codes | Accounts, invitations, OIDC or SAML SSO | CLI with master key | Admin bearer token | Bearer tokens, human unlock grants | Not read | SAML SSO listed (plan not mapped) | AWS IAM |
| Roles / teams | None (one owner) | Workspace roles | Not stated | Not stated | Not stated | Not read | Per-seat teams | IAM |
| Rotation | Manual: you register the new fingerprint | Reminders and imports. Certificate automation | Not stated | Rotate and revoke keys it issued | Not stated | Dynamic secrets | Automatic and API-based rotation | Built-in rotation |
| Alerts | Shown on the page only | Email and other channels (SMTP, webhooks) | Not stated | Not stated | Not stated | Not read | Not read | Not read |
| Tamper-evident log | Yes: hash chain plus external anchors | Event log, JSON and CSV export | Not stated | Audit log and usage log | Not stated | Not read | Not read | Not read |
| Tests I could see | 67 passing (3 databases, race, anchor, auth, security probes) | Automated tests exist, counts not read | Not stated | Not stated | Not stated | Not read | n/a | n/a |
| Licence | GPL-3.0 | AGPL-3.0, commercial licence offered | MIT | Apache-2.0 | MIT | Business Source Licence (since 1.15) | Proprietary | Proprietary |
| Cost | Free on Cloudflare free tier or your own box | Free self-hosted | Free (your Cloudflare account) | Free (you run Postgres) | Free (Cloudflare Workers Free) | Free self-hosted with licence limits | Free for 3 users, paid per extra user | $0.40 per secret per month plus API calls |

## Where Ingato is behind
1. No alerts leave the page. TokenTimer sends them.
2. No teams or roles. TokenTimer has workspaces and SSO.
3. No automatic rotation. Doppler, Vault and AWS have it.
4. Self-review only, no outside audit, no real phone test.
5. Smallest code base: about 425 lines of backend and a 179-line page. Easy to read, but fewer features.

## Where it is ahead or different
1. Never holds a key, so there is nothing to steal from its database.
2. Runs on four databases with the same tests, and on free Cloudflare or a plain Node process.
3. External log anchors catch a full chain rewrite. I did not find an equivalent in the READMEs I read.
4. Hard rules in code: 90-day cap, one live key per site, overlap on rotate and revoke, race-proof.


## Added comparisons (read from repo pages, none run)
| Project | Licence | Stack | Stars (read 2026-12-06) | Difference |
|---|---|---|---|---|
| Infisical | Other (mixed, check repo) | Go/TypeScript | 32248 | Full secrets manager with rotation and dynamic secrets. Stores secrets; Ingato does not. |
| OpenBao | MPL-2.0 | Go | 9470 | Open Vault fork. Server you operate, stores secrets. |
| Passbolt | AGPL-3.0 | PHP/CakePHP | 6245 | Team password manager, yearly audit stated in its README. Ingato has no audit. |

None of these were installed or benchmarked. They solve storing and sharing secrets, a different job from tracking key age and expiry.

## Sources (opened)
- https://github.com/tokentimerch/tokentimer-core and its docs/AUTHENTICATION.md and docs/CONFIGURATION.md on raw.githubusercontent.com
- https://github.com/keyflare-labs/keyflare
- https://github.com/TheLabvent/authcell
- https://github.com/0xSatwik/cf-d1-vault
- https://github.com/hashicorp/vault and https://raw.githubusercontent.com/hashicorp/vault/main/LICENSE
- https://www.doppler.com/pricing and https://docs.doppler.com/docs/secrets-rotation
- https://aws.amazon.com/secrets-manager/pricing/ and https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotating-secrets.html
- https://github.com/Infisical/infisical, https://github.com/openbao/openbao, https://github.com/passbolt/passbolt_api
