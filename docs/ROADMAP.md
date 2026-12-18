# Roadmap and known gaps

Each item here is something that is not built or not proven. They are the issues to open.

## Not proven yet
1. Real phone test (checklist in `docs/PHONE-TEST.md`).
2. Real authenticator app and real HTTPS proxy with the authenticator login.
3. Real Cloudflare D1 load test. Only a local D1 emulation was run.
4. Docker image build and run. The Dockerfile and compose file are written, not built.
5. Supabase and MariaDB. Only plain PostgreSQL 17 and MySQL 8.4 were tested.
6. GitHub Actions run (workflow added, not yet run on GitHub).
7. Outside security review.

## Not built
1. Roles beyond the single owner (no viewer or editor role, no per-site access).
2. Email and WhatsApp reminders built in.
3. Automatic rotation against a live provider. `rotation-runner/` is written and tested against the documented API shapes, but no token has been minted on a real account from it yet, and it has never run on a schedule.
4. Certificate and expiry tracking beyond fingerprints.
5. Rotate and revoke have no post-write check, only the lock.
6. Authenticator login on Cloudflare (PageGate Auth owns login there).
7. Anchor push on Cloudflare (no timers in Pages Functions).

## Open questions

- **Is the maximum key age editable?** It is a constant in the policy module today, and the Policy page
  states that the policy is code rather than a setting. The old Configuration page offered a number box
  and a Save that posted to a route with no handler, so the control always failed; it is gone, and the
  number is shown as a value read from the register. Making it editable is a decision, not a bug fix: it
  needs a stored row, a write endpoint with the same gate and origin rules as every other write, and a
  change to the sentence on the Policy page. Not built until the owner asks for it.

## The gate stub shipped to the test host, 19 Dec 2026

What happened: the change that removed the dead Maximum key age control was deployed to the test host
from a tree assembled by hand. The tree carried `functions/_middleware.js`, the PageGate stub, and only
the copy at the root was stripped. The deploy therefore shipped the stub, and every route on the test
host answered the gate JSON instead of the app for about a minute, until the stub was removed from the
tree and the site redeployed.

What fixed it: `tools/deploy-test.sh`. It copies `studio/` into a throwaway tree, removes the gate stub
by name, then refuses - exits non-zero, deploys nothing - if a `_middleware.js`, a `_worker.js`, a
`.wrangler` directory or demo seed data in a data file is still in the tree. After the upload it checks
the host itself: `/auth/health` must answer the app's HTML, and `/api/registry/mode` must answer JSON.
A deploy that cannot pass those two checks is not reported as live.

The rule it enforces, stated once: a test page is ungated because the stub is not in the tree, never
because a flag turns the gate off. There is no bypass flag inside the stub, and there will not be one.
