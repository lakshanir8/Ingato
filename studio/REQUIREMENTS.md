# Ingato Studio — requirements (working name, not final)

Version 0.1 · 17 December 2026 · for review before screens are finalised
Scope of this stage: **UI/UX only**. No backend is wired. Both surfaces run on sample data and say so.

---

## 1. What this is

One product with two jobs:

| Surface | Job | What it holds |
| --- | --- | --- |
| **Create** (Token Studio) | Turn a plain-words need into a real Cloudflare API token, shown once. | Nothing after the reveal. The value leaves the browser with the person who copied it. |
| **Register** (Ingato) | Keep the record of every token that exists: label, account, scope, rotate-by date, status, tamper-evident log. | An 8-character fingerprint. Never the value. |

They are one product because they answer one question in two halves: *what did I hand out* and *when does it stop working*.

**Non-goals for this stage:** no real token creation, no Ingato calls, no database, no accounts, no team roles, no billing.

---

## 2. Who uses it and what they must never doubt

One owner, on a phone as often as a desktop.

- The value is shown **once** and the screen says so before the copy, not after.
- Nothing is ever labelled "registered" or "active" unless the source said so. Sample data is labelled sample, everywhere it appears.
- A status is a claim about time. It is computed at read time from the rotate-by date, never stored.
- The register never receives a secret. Any field named key, value, secret, token or password is refused.

---

## 3. Information architecture

Four surfaces, one shell.

1. **Create** — Connect → Need → Review → Token → Register
2. **Register** — list, filter, key detail, log
3. **Policy** — the rules, what is never stored, how the log works
4. **Settings** — appearance, register connection, about

Desktop: persistent left rail, content column capped at 900 px.
Phone: sticky top bar, bottom dock with the four items, content full width.
Appearance: System / Light / Dark, persisted, no flash on load, follows OS changes.

---

## 4. Create surface

### 4.1 Step 1, Connect
- Field for a bootstrap token, masked, cleared on demand.
- Copy states plainly that it stays in the tab, travels only through this site's relay to the person's own account, is not logged and not stored.
- "Find my accounts" lists every account the token can see, as name plus id.
- Failure states: no token, token refused, token sees no accounts, relay unreachable. Each says which of those it is.
- "Use sample data" is always available and marks the session as sample from that point on.

### 4.2 Step 2, Need
- One free-text field: what the job is, in plain words.
- Six one-tap presets (Pages deploy, zone analytics, R2 writes, DNS edits, Workers scripts, KV).
- Output: a permission list, each row a permission name, a scope (account or zone) and an effect.

### 4.3 Step 3, Review
- Token name, prefilled from the need, editable. Help text: name it after the job, not the person.
- Permission table, read-only here.
- Rotate by: 30 / 60 / 90 days. 90 is the policy maximum and says so.
- Register as site: lowercase, hostname-shaped. Help text: one live key per site.
- Primary action Create, secondary action Change the job.

### 4.4 Step 4, Token
- The value, monospaced, wrapped, with one Copy action. Copy confirms in a toast.
- A warning above the facts: this is the only time the value is shown.
- Facts: fingerprint, token id, account, expiry, permissions.
- Register strip: not registered → registering → registered, with site and rotate-by date. On failure it shows the reason and keeps the metadata for a retry.
- Actions: Create another, Open the register.

### 4.5 States
Empty, loading (button shows progress, form locked), success, error banner with the source's own message, sample mode badge.

---

## 5. Register surface

### 5.1 Summary
Four figures: active, due soon (inside 14 days), overdue, log chain ok or broken. Counts are computed, not stored.

### 5.2 List
- Filters: All, Due soon, Overdue, Revoked, plus a text filter over site and label.
- Each row: site, status pill, fingerprint, rotate-by date, label.
- Status vocabulary: active, due soon, overdue, retiring, revoked. Colour is never the only signal; the word is always there.
- Empty state: what the register is for and how a key gets in.

### 5.3 Key detail
- Fingerprint, status with days remaining, created, rotate by, source label.
- Actions: Ping, Rotate, Revoke.
  - Ping returns ok or refused with the reason, and says plainly that a fingerprint can only be judged by date.
  - Rotate asks for the overlap (0, 24, 72 hours) and creates a new fingerprint, leaving the old one retiring.
  - Revoke confirms first, then stops the key immediately.
- Log: the last entries for this key, newest first, each with event, time and note.

### 5.4 Log and chain
- Export as JSON.
- Verify chain re-hashes the whole log and reports ok with a row count, or the row where it broke.

---

## 6. Policy surface

- The four rules as facts, not settings: 90-day maximum age, one live key per site, 0–72 hour overlap, 5 pings a minute.
- What is never stored, in one paragraph.
- How the log protects itself, in one paragraph.
- No control on this page can switch a rule off, and the page says so.

---

## 7. Settings surface

- Appearance: System, Light, Dark.
- Register connection: the Ingato address, its state (sample, local, live), and what wiring it needs. Read-only in this stage.
- About: working name, version, the fact that this build carries no backend.

---

## 8. Cross-cutting requirements

**Security**
- PageGate in front of every path, `/api/*` included.
- CSP, frame deny, no referrer, no-store on every response.
- No secret in storage, logs or markup; the bootstrap token lives in memory only.
- No value ever reaches the register, and the payload refuses secret-shaped fields.

**Honesty**
- Sample, local and live are three distinct labels and never borrow each other's words.
- A blocked action says what is missing rather than failing quietly.

**Accessibility and reach**
- Works at 390 px and 1440 px, portrait and landscape.
- Light and dark have equal contrast; targets are at least 44 px on touch.
- Focus states visible, reduced motion respected, headings in order.

**Performance**
- One HTML file, one CSS file, one JS file, no framework, no web fonts, no images beyond inline SVG.
- First paint from cache under a second on a mid-range phone.

---

## 9. Decisions still open (his)

1. The name. "Ingato Studio" is a placeholder and is not printed as final.
2. Whether the merged engine replaces `ingato.pages.dev` or lives beside it.
3. Whether the register writes straight into Ingato once they are one app (no key), or stays a separate service with one agent key.
4. Whether "due soon" should be 14 days (Ingato's current reminder) or something else.
