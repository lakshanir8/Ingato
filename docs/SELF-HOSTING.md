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

**Encrypt the database connection yourself.** The adapter passes the DSN as given and sets no TLS of its
own, so a plain `postgres://` or `mysql://` URL connects in clear text and nothing warns you. Put TLS in
the DSN:

```
PGK_DB=postgres PGK_DB_URL='postgres://user:password@host:5432/pgkeys?sslmode=verify-full'
PGK_DB=mysql    PGK_DB_URL='mysql://user:password@host:3306/pgkeys?ssl={"rejectUnauthorized":true}'
```

On MySQL 8.4 this is not only about eavesdropping. `mysql2` 3.26.0 and later refuse to complete
`caching_sha2_password` authentication over an insecure connection, because a server or a machine in the
middle could otherwise hand over a key of its own and recover the password. Without TLS the connection
fails with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`. The flag that would allow it (`allowPublicKeyRetrieval`)
re-opens exactly that risk, which is why it is not a default here and not something this project sets for
you. A unix socket (`?socketPath=/run/mysqld/mysqld.sock`) is also accepted by `mysql2` and is not a
network path.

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
