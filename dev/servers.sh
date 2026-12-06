#!/usr/bin/env bash
# Dev helper: start throwaway Postgres and MySQL servers on localhost for the tests. Not for production.
# Needs: npm i --no-save embedded-postgres (real Postgres binaries) and a mysqld binary on PATH or MYSQLD=/path/to/mysqld.
set -e
D=${PGK_DEV_DIR:-$HOME/.pgk-dev}; mkdir -p "$D"
PGB=${PGB:-$(ls -d node_modules/@embedded-postgres/*/native/bin 2>/dev/null | head -1)}
MYSQLD=${MYSQLD:-$(command -v mysqld || true)}
case "$1" in
 start)
  if [ -n "$PGB" ]; then
   [ -d "$D/pg" ] || { echo secretpw > "$D/pw"; "$PGB/initdb" -D "$D/pg" -U pgk --pwfile="$D/pw" -A scram-sha-256 >/dev/null; }
   "$PGB/pg_ctl" -D "$D/pg" -o "-p 55432 -k $D" -l "$D/pg.log" -w start >/dev/null 2>&1 || true
   PGPASSWORD=secretpw psql -h 127.0.0.1 -p 55432 -U pgk -d postgres -tc "select 1 from pg_database where datname='pgkeys'" | grep -q 1 || PGPASSWORD=secretpw psql -h 127.0.0.1 -p 55432 -U pgk -d postgres -c "create database pgkeys" >/dev/null
   echo "postgres://pgk:secretpw@127.0.0.1:55432/pgkeys"
  fi
  if [ -n "$MYSQLD" ]; then
   B=$(dirname "$(dirname "$MYSQLD")")
   [ -d "$D/my" ] || { "$MYSQLD" --initialize-insecure --datadir="$D/my" --basedir="$B" >/dev/null 2>&1; }
   "$MYSQLD" --datadir="$D/my" --basedir="$B" --port=33306 --socket="$D/my.sock" --mysqlx=OFF --bind-address=127.0.0.1 >"$D/my.log" 2>&1 &
   for i in $(seq 1 40); do mysql -h127.0.0.1 -P33306 -uroot -e "select 1" >/dev/null 2>&1 && break; sleep 1; done
   mysql -h127.0.0.1 -P33306 -uroot -e "create database if not exists pgkeys; create user if not exists 'pgk'@'%' identified by 'secretpw'; grant all on pgkeys.* to 'pgk'@'%'"
   echo "mysql://pgk:secretpw@127.0.0.1:33306/pgkeys"
  fi;;
 stop) [ -n "$PGB" ] && "$PGB/pg_ctl" -D "$D/pg" stop >/dev/null 2>&1 || true; mysqladmin -h127.0.0.1 -P33306 -uroot shutdown >/dev/null 2>&1 || true;;
esac
