# Self-hosting

## 1. SQLite on your own PC or a VPS (simplest)
```
git clone <this repo> && cd ingato
npm ci
export PGK_PASSWORD='a-long-password-12+'
npm start
```
Open http://127.0.0.1:8787 and sign in as `owner` with that password. Data is the file `./data/ingato.db`. Back it up by copying the file while the server is stopped, or with `sqlite3 data/ingato.db ".backup backup.db"`.
Tested: yes, on Node 22.23.5 (login, lockout, API, ping limit, export).

## 2. With Postgres or MySQL
```
PGK_DB=postgres PGK_DB_URL='postgres://user:password@host:5432/pgkeys' PGK_PASSWORD=... npm start
PGK_DB=mysql    PGK_DB_URL='mysql://user:password@host:3306/pgkeys'    PGK_PASSWORD=... npm start
```
Create the empty database and a user first. The tables are created on first request. Tested on PostgreSQL 17 and MySQL 8.4.9.

## 3. Docker
`Dockerfile` and `docker-compose.yml` are written but were **not built or run**. Treat them as a starting point and check them.

## 4. Exposing it
The built-in login is HTTP Basic: the password travels with every request. Run it behind an HTTPS reverse proxy (Caddy or nginx), keep `PGK_HOST=127.0.0.1` so only the proxy reaches it, and set `PGK_PUBLIC_ORIGIN` to the address people type (the server refuses a POST whose Origin header does not match it).
The server will not start without a password of 12 or more characters. It locks out an address for 10 minutes after 10 wrong logins. There is no second step. For the full PageGate login (codes, authenticator, reset), see [GATE.md](GATE.md).

## Settings
| Variable | Meaning |
| --- | --- |
| PGK_PASSWORD or PGK_PASSWORD_FILE | owner password (12+ characters) |
| PGK_USER | login name, default `owner` |
| PGK_HOST, PGK_PORT | listen address, default 127.0.0.1:8787 |
| PGK_PUBLIC_ORIGIN | the address people use, default from the Host header |
| PGK_DB, PGK_DB_URL, PGK_SQLITE_FILE | database choice |
| PGK_ALLOW_NO_AUTH=1 | no login, only allowed on localhost. Use it only behind a gate such as the PageGate proxy. |

## Read-only login and ping token
- `PGK_VIEWER_PASSWORD` (12 or more characters) adds a second login, user `viewer`, that can read keys and the log but cannot add, rotate, revoke, ping or anchor. It works in Basic mode. It is not available with the authenticator login.
- `PGK_PING_TOKEN` (24 or more characters) lets a script call `POST /api/ping` and nothing else. It cannot read state or change keys. Use it from cron or a deploy script:

```
INGATO_PING_TOKEN=... node scripts/ingato-ping.mjs --url https://ingato.example.com --fp a1b2c3d4
```
Exit codes: 0 active, 3 still works but retiring (message on stderr), 1 not allowed, 2 could not ask. Prefer `--token-file` over the environment on shared machines. The usual 5 pings a minute per key still applies.

## Reminders by webhook
Set `PGK_NOTIFY_WEBHOOK_URL` and the server posts overdue and due-soon keys to it, at most once per key per UTC day, checking every `PGK_NOTIFY_EVERY_MIN` minutes (default 60). The JSON has `text` and `content` (ready for Slack and Discord incoming webhooks) and a `reminders` list with kind, site, fingerprint and days left. Nothing is sent unless you set the URL. If the receiver is down or answers with an error, nothing is marked as sent and the next check tries again. Email and WhatsApp are not built in: use a receiver that forwards to them.
