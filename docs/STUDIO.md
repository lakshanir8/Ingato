# The studio, on Cloudflare Pages

The studio is the interface in `studio/`. It is a static page plus Pages Functions: no build step, no
framework, no Node on the host. It reads and writes the register through its own routes and it never
holds a key value.

## What is where

```
studio/index.html                   one page, every surface, one dialog shell
studio/assets/tokens.css            colour, type and spacing tokens (light, dark, system)
studio/assets/shell.css             the component layer; every value comes from a measured box
studio/assets/app.js                shell: theme, surfaces, the register's rules in the page
studio/assets/apps.js               the launcher, dialogs, the app list
studio/assets/settings.js           settings: name, layout, policy, apps, roles
studio/assets/alerts-ui.js          alerts surface
studio/assets/import-ui.js          import surface
studio/assets/leaks.js              leak scanner and decoy keys
studio/assets/lib/scan.js           the 29 rules; the same file the CLI and CI use
studio/assets/lib/register-sync.js  the only file that talks to the register about findings and decoys
studio/functions/_middleware.js     PageGate stub; fails closed (production only)
studio/functions/api/registry/      the register: state, register, rotate, revoke, ping, leaks, decoys
studio/functions/api/studio/        the interface's own settings (name, layout) and site logos
studio/functions/api/cf/            same-origin relay to api.cloudflare.com, provider-aware
studio/functions/api/alerts/        alert channels, one confirmed test, the cron run, the log
studio/functions/api/import/        import preview and commit
studio/functions/api/scan/          one read-only GET to the token list
studio/functions/_lib/              store, policy, chain, tokens, leaks, http
```

## The rule that shapes everything

**No key value is ever stored, shown, logged or sent.** The register holds a fingerprint: the first
eight hex characters of `sha256(value)`. Everything else on every screen is a label, a date, a status or
a count. The scanner refuses anything that is not a hex fingerprint, so a value cannot arrive by
accident, and the API refuses token-shaped field names outright.

## What the register answers

- `mode: "ingato"` means a database is bound and the register is the record.
- With no database the interface says so and disables its controls. A control that cannot write is not
  shown as a control.

## Deploying (this is the part that has bitten us)

Run wrangler **from inside the tree**:

```bash
cd studio                    # the folder that holds index.html and functions/
wrangler pages deploy . --project-name <project> --branch main
```

`wrangler pages deploy <dir>` with a `wrangler.toml` in that directory ships assets only: no Functions
bundle, no register, no gate. Check after every deploy:

```bash
curl -s https://<host>/api/registry/mode    # JSON, not 403 or 404
curl -s https://<host>/robots.txt           # carries the build stamp
```

## The gate

Production ships `studio/functions/_middleware.js`, the PageGate stub, bound to the shared gate service
through the `PAGEGATE` binding. It fails closed: a missing binding, an error, or an unexpected answer
means a 503, never the page. There is no bypass flag in the code, on purpose.

Test builds are ungated, because only live pages carry the gate. That is done by **not shipping the
stub**, never by adding a switch:

```bash
rsync -a studio/ /tmp/preview/
rm /tmp/preview/functions/_middleware.js      # a test build has no gate at all
wrangler pages deploy /tmp/preview --project-name <test-project> --branch main
```

## Recovery

| Symptom | Cause | Fix |
| --- | --- | --- |
| Page renders unstyled | the stylesheet link names a file that is not in the tree | `curl -I https://host/assets/tokens.css`; the page links `tokens.css` then `shell.css` |
| Everything 403 with `x-pagegate-version` | the stub is in that deployment | check `functions/_middleware.js` in the tree you deployed |
| Everything 503 | a build that ships the stub has no `PAGEGATE` binding | bind it, or deploy a tree without the stub for a test host |
| Settings controls disabled | no `DB` binding, so the register cannot answer | bind D1; the page says "register not answering" |
| `/api/registry/*` 404 | Functions bundle not uploaded | deploy from inside the tree, check `/api/registry/mode` |
| An empty panel or bar on screen | an element that should be hidden is not | every hidden element is `[hidden]`, and the stylesheet forces `display:none` for it |
