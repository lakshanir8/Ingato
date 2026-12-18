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
