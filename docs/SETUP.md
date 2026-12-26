# Setting each feature up, and getting it back when it breaks

Each section says what it needs, how to set it up, how to prove it works, and what to do when it does
not. Nothing here needs a paid plan.

## Register (the keys themselves)

**Needs:** a D1 database bound as `DB`.
**Setup:** create the database, bind it to the Pages project as `DB`, deploy. The schema creates itself
on the first request (`init` in `studio/functions/_lib/store.js`).
**Prove it:** `GET /api/registry/mode` answers `{"mode":"ingato","store":"studio","reachable":true}` and
`GET /api/registry/state` returns keys, log and chain head.
**When it breaks:** `{"error":"no database bound"}` means the binding is missing or the deploy shipped
without Functions. A 403 means the gate is in front and this visitor has no session. If the chain reports
`ok:false`, `GET /api/registry/log/verify` names the first broken row; never edit rows by hand, restore
from `GET /api/registry/log/export?format=json`.

## Settings and layout

**Needs:** the register. **Setup:** nothing; `GET /api/studio/ui` answers defaults until the first save.
**Writes:** `POST /api/studio/ui` takes `name`, `tagline`, `tile{size,radius,gap}`, `icon{size,placement}`,
`list{columns}` and `nav{order}`, each range-checked, and refuses anything else. The layout lives in the
register (`pgk_meta`, key `studio-ui`), so it follows the account, not the device.
**Prove it:** change the tile size, Save, reload; the number comes back from the register.
**When it breaks:** disabled controls mean the register is not answering; a 422 names the field and its
range. The Layout dialog opens from the Layout button on My apps.

## Alerts

**Needs:** a destination (webhook, email or chat webhook) and, for scheduled checks, `studio/worker/`.
**Setup:** set the channel with `POST /api/alerts/settings`, then send one confirmed test with
`POST /api/alerts/test`. Four send gates apply and a 20/day cap holds; messages carry the label and the
8-character fingerprint only.
**Prove it:** the test arrives and `GET /api/alerts/log` shows it.
**When it breaks:** a silent channel is usually the cap or a gate refusing; the log says which, and failed
sends are logged with the reason rather than retried forever.

## Import

**Needs:** the register. **Setup:** none; the file is parsed in the page, previewed, then committed with
`POST /api/import/commit`.
**Rules:** duplicates are detected by fingerprint, and a file carrying a value column is refused outright
rather than half-imported.
**Prove it:** the preview shows counts and the commit writes rows plus a log entry.
**When it breaks:** "value column" means the file carries something key-shaped; remove the column at the
source and re-export rather than editing rows after import.

## Leak scanner

**Needs:** nothing to scan (it runs in the page); the register to keep findings.
**Setup:** none. **Routes:** `GET/POST /api/registry/leaks`, `leaks/add`, `leaks/resolve`.
**The rules** are `studio/assets/lib/scan.js`, shared by the page, `scripts/scan.mjs` and CI, so the three
cannot drift.
**Prove it:** paste a known-shaped fake key; you get rule, line and an 8-character fingerprint.
**When it breaks:** findings that do not appear for everyone mean the register is not answering and the
page is on its local copy; check `GET /api/registry/leaks`. In CI a new finding fails the job on purpose:
fix the code, or baseline a genuine fixture with `--update-baseline` and say why in the commit.

## Decoy keys

**Needs:** the register. **Setup:** none. A decoy is a value in the reserved `ingato_dcy_` namespace with a
checksum, so no provider can accept it; the register keeps the fingerprint and the label, never the value.
**Routes:** `decoys`, `decoys/add`, `decoys/remove`.
**Prove it:** plant one, scan it, and an alert appears with time, place and label.
**When it breaks:** a decoy that never fires is usually planted where nothing scans; add the path to the
workflow's scan roots. Retiring keeps the row, so history stays readable.

## Rotation runner

**Needs:** a Cloudflare Worker with a cron trigger, one provider credential, and a rotation-only bearer for
the register. **Setup:** see `rotation-runner/README.md`; set `PROVIDER`, `PROVIDER_TOKEN`, `INGATO_URL` and
`ROTATION_TOKEN` as secrets, deploy, enable the hourly trigger.
**The rule:** the runner holds the provider credential and the register holds only the fingerprint. Provider
first, then register: if the register refuses, the runner stops rather than rotating twice.
**Prove it:** `POST /api/runner/schedule` with the bearer, then a cron tick; `GET /api/registry/state` shows
the new fingerprint and the log entry.
**When it breaks:** 401 means the bearer is wrong or revoked; 409 means another rotation is in flight; a
provider error leaves the register untouched, so nothing needs undoing.
