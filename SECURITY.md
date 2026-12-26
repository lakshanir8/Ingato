# Security policy

Report a vulnerability through GitHub's private vulnerability reporting (the Security tab of this repository). Please do not open a public issue.

Supported: the latest commit on `main`. There are no releases yet.

The design, the measured results and the known gaps are in `docs/SECURITY.md`. It is a self-review. There has been no outside audit.

## The studio

The studio adds a browser surface to the register, and it keeps the register's rule: **no key value is
ever stored, shown, logged or sent.** What that means concretely:

- **Fingerprints only.** A key is an 8-character `sha256` prefix. The scanner refuses input that is not a
  hex fingerprint, so a value cannot be written by accident; the studio UI route refuses token-shaped field
  names outright; the relay forwards the caller's Authorization header in memory and never stores it.
- **Same-origin writes.** Every register write requires an `Origin` header equal to the site's own origin.
  That is not authentication, the gate is; it stops another site's page posting here with a visitor's
  cookies.
- **The gate fails closed.** `studio/functions/_middleware.js` forwards every request to the PageGate
  service through the `PAGEGATE` binding. A missing binding, an error or an unexpected answer returns 503,
  never the page. There is no bypass flag in the code, and test builds are ungated by not shipping the stub
  rather than by switching one off.
- **No value in any log.** Findings carry rule, line and fingerprint; decoys carry a fingerprint and a
  label; alerts carry a label and a fingerprint. The audit log holds fingerprints and state changes.
- **Findings and decoys are the register's record.** The browser keeps a copy for first paint only, and if
  the register does not answer the page says so rather than presenting a stale list as the truth.
- **Scanning is a gate, not a wall.** The same rule set runs in the page, in `scripts/scan.mjs` and in CI.
  A new finding fails the build; a genuine fixture is baselined explicitly with `--update-baseline`, and a
  real finding is removed from the code, never baselined.
