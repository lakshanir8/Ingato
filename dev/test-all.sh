#!/usr/bin/env bash
# Runs every test on SQLite, then on real Postgres and MySQL servers started just for the run (and stopped after).
# Skips a database if its server binary is not found. SQLite needs nothing.
cd "$(dirname "$0")/.."
URLS=$(./dev/servers.sh start 2>/dev/null)
export PGK_TEST_PG=$(echo "$URLS" | grep '^postgres' || true) PGK_TEST_MYSQL=$(echo "$URLS" | grep '^mysql' || true)
[ -z "$PGK_TEST_PG" ] && unset PGK_TEST_PG; [ -z "$PGK_TEST_MYSQL" ] && unset PGK_TEST_MYSQL
echo "databases under test: sqlite ${PGK_TEST_PG:+postgres }${PGK_TEST_MYSQL:+mysql}"
node --test test/*.test.mjs; rc=$?
./dev/servers.sh stop; exit $rc
