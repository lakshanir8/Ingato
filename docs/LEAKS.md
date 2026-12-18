# Leak scanner and decoy keys

Two things a fingerprint cannot do on its own: tell you that a key was used, and tell you that a key has leaked.
This page is the contract for both, as built on `feat/leak-decoy`.

## 1. What the scanner reports, and what it never reports

A finding is `{ rule, line, fp, name, severity, decoy }`. `fp` is `sha256(value)[0:8]` in lowercase hex: the same eight
characters the register keeps for a real key, which is why a decoy can be watched without keeping its value.

- **Never** the value, a prefix of it, its length, or a hash that could be reversed to it.
- The matched text is read, hashed and dropped inside `scanText()`. The function builds new objects and copies no field
  from the match, so there is no path by which a caller is handed the key. `test/scan.test.mjs` asserts the serialized
  findings do not contain the value.
- A line containing `ingato:ignore` is skipped. A line over 4000 characters is skipped, so a minified bundle cannot stall
  the page.
- Input over 2 MB is refused rather than silently truncated. One scan stops at 500 findings and says so.

## 2. The rules

29 rules in `studio/assets/lib/scan.js`, shared by the studio, the CLI and the tests, so a rule added there is enforced
everywhere in the same commit.

| Group | Rules |
| --- | --- |
| Cloud | AWS access key ID, AWS secret access key, Cloudflare API token, Cloudflare global key, DigitalOcean, Google API key, Google service account file |
| Code hosts | GitHub token, GitHub fine-grained token, GitLab PAT, npm token |
| Payments and mail | Stripe secret key, Stripe webhook secret, SendGrid, Shopify |
| Chat and bots | Slack token, Slack webhook URL, Discord bot token, Telegram bot token, Twilio |
| AI providers | OpenAI-style key, Anthropic key, Hugging Face |
| Generic | JSON Web Token, private key block, database URL with a password, bearer token, secret in an assignment |
| Ours | `ingato-decoy`: the reserved decoy namespace |

Each rule carries a severity, which is what a hit means rather than how sure the regex is. Two rules have an entropy floor
and the assignment rule needs a quoted value of 20 characters or more, because those shapes cannot be specific enough on
their own. Placeholders (`example`, `sample`, `changeme`, `your_…`, `<…>`, `${…}`, a run of one character) are not
findings: a false positive costs a second of reading, a suppressed real key costs the incident, so the list only removes
values that say outright they are fake.

What it does not do: it cannot tell a live key from a dead one, it does not look inside images, archives or binaries, and
a secret split across two lines is not found.

## 3. In the studio

Two surfaces, both local to the tab: **Leak scanner** and **Decoy keys**.

- Paste text, or pick one file (read in the tab, never uploaded).
- Findings list: filter by open / resolved / decoy hits / all, search by rule, fingerprint or place, and mark resolved.
  A finding seen again in the same place is one row with a count, not a second row.
- Import a run report: the workflow's `secret-scan-report.json` lands in the same list, with the commit as the place.
- The store is `localStorage` (`ingato-studio-leaks-v1`), or memory when there is no storage. No backend is required.

## 4. In the repository, for free

`.github/workflows/secret-scan.yml` runs on every push, once a day at 03:17 UTC, and on demand. Scope is deliberate:

| Trigger | Command | What it reads |
| --- | --- | --- |
| push, manual | `node scripts/scan.mjs . --history` | the working tree and the history of the branch being built |
| schedule | `node scripts/scan.mjs . --history --all-refs` | the working tree and every ref in the repository |

A push judges the branch it is building. The repo-wide sweep is the daily run, so a leak on a quiet branch is found there
and does not fail someone else's pull request. `--all-refs` is available by hand for the same sweep.

No `npm ci`, no third-party action beyond checkout and the artifact upload, so it fits the public-repo free tier. When a
run fails, the report is printed to the log and each new finding is also an annotation on the run page (rule, file, line,
fingerprint), so a red run says what it found without anyone needing the log.

```bash
node scripts/scan.mjs .                              # the working tree
node scripts/scan.mjs . --history                    # this branch's commits, with the commit and file
node scripts/scan.mjs . --history --all-refs         # every branch, every commit
node scripts/scan.mjs . --history --all-refs --update-baseline   # accept what is in the repository now
```

- **Baseline.** `.ingato-baseline.json` lists `{ rule, fp, file }` for findings that were already there. Matching is on
  **rule and fingerprint only**: the file is recorded for reading, not for matching, so a rename, a copied fixture or the
  same value on another branch cannot resurrect an accepted finding, and an edit above it cannot either. This repository's
  baseline holds nine key-shaped values, all test fixtures: three from older branches (`test/studio.test.mjs`,
  `test/features.test.mjs`, `test/roles.test.mjs`) and six from the sibling `feat/rotation-runner` branch's tests. None is
  in the working tree, and none is a key.
- **Exit codes.** 0 clean or fully baselined, 1 something new, 2 a usage error.
- **Report.** `--out` writes the whole run as JSON: rule, name, severity, file, line, `fp`, commit, baselined, and the
  decoy label when the decoys file named it. Fingerprints only, so a report is safe to attach to a run and safe to import.
- **Summary.** When `GITHUB_STEP_SUMMARY` is set, a markdown table is appended to the job summary.

## 5. Decoy keys

A decoy is a value that is never valid anywhere. Not "unlikely to be valid": never, by construction.

```
ingato_dcy_<32 base32 characters>.<4 character checksum>
```

- The prefix is this product's own namespace. No provider, SDK or gateway issues or accepts it, so the value cannot
  authenticate to anything even by accident.
- The four characters after the dot are `base32(sha256("ingato-decoy-v1|" + payload)[0:3])[0:4]`, so the scanner can tell
  an Ingato decoy from a random string that starts the same way.
- The payload is 100 bits from the platform CSPRNG: two decoys never collide.
- The trade-off, stated plainly: anyone who reads a decoy can see it is one. That is the price of guaranteeing it is
  inert, and it is why a decoy guards a place rather than an account.

The value is shown once, like a real key. Ingato keeps the fingerprint and never the value, so a lost decoy is replaced
rather than recovered.

### The watch

- **In the studio:** any scan that finds a watched decoy raises an alert with the time, the place it was seen and the
  label. A decoy-shaped value that is not in the registry alerts too, labelled unknown, because a decoy from another
  install is still not a key anyone here planted. Retiring a decoy stops it counting as watched; its value is still not a
  key, so a hit on it still alerts.
- **In the engine:** `POST /api/decoy/add` plants a fingerprint, `GET /api/decoys` lists them, `POST /api/decoy/remove`
  removes one. A ping of a decoy answers exactly like a ping of an unknown key, so a thief learns nothing, while the owner
  gets a `decoy-tripped` log row and an alert through the same webhook as an overdue key.
- **In the workflow:** `.github/secret-scan/decoys.json` carries `{ label, fingerprint, planted_in }`. A hit at
  `planted_in` is expected and does not fail; a hit anywhere else fails the run and is named in the summary.

Export the file from the studio's Decoy keys page and commit it.

## 6. Alerts

`functions/_lib/alerts.js` posts JSON to `PGK_ALERT_WEBHOOK_URL` (https only, http only to localhost), optionally signed
with `PGK_ALERT_SECRET` as `x-ingato-signature` (HMAC-SHA256 over the body). Kinds: `due-soon`, `overdue`, `leak-found`,
`decoy-tripped`. A message carries the kind, site, fingerprint, an owner label when the register has one, days left, the
sentence to read and the time. Never a key. An alert is marked sent only after the webhook accepted it, so a failure is
retried on the next run. `GET /api/alerts` lists what is pending; `POST /api/alerts/run` sends, or answers a dry run when
no webhook is configured.

## 7. What is not built

- The studio's two pages are local: they do not call the engine. The studio build ships no register functions (see
  `studio/README.md`), so the pages keep their own store and the two halves meet through the fingerprint contract:
  the same eight characters, the same rule names, the same decoy namespace.
- No scheduled alert runner on Cloudflare. The self-hosted server has a timer; on Pages, `POST /api/alerts/run` has to be
  called by something (a cron Worker, a scheduled job).
- No decoy that phones home by itself. Detection is a scan, not a beacon.
