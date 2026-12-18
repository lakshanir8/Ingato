#!/usr/bin/env bash
# Runs every test on SQLite, then on Postgres and MySQL.
# Local use: starts throwaway servers on localhost (dev/servers.sh) and stops them after. Skips a database whose server binary is not found.
# CI use: if PGK_TEST_PG and/or PGK_TEST_MYSQL are already set (service containers), those are used and nothing is started.
cd "$(dirname "$0")/.."
STARTED=0
if [ -z "$PGK_TEST_PG" ] && [ -z "$PGK_TEST_MYSQL" ]; then
  URLS=$(./dev/servers.sh start 2>/dev/null); STARTED=1
  export PGK_TEST_PG=$(echo "$URLS" | grep '^postgres' || true) PGK_TEST_MYSQL=$(echo "$URLS" | grep '^mysql' || true)
fi
[ -z "$PGK_TEST_PG" ] && unset PGK_TEST_PG; [ -z "$PGK_TEST_MYSQL" ] && unset PGK_TEST_MYSQL
echo "databases under test: sqlite ${PGK_TEST_PG:+postgres }${PGK_TEST_MYSQL:+mysql}"
# One test file at a time: the files share one Postgres and one MySQL database and each file resets its tables.
node --test --test-concurrency=1 test/*.test.mjs rotation-runner/test/*.test.mjs; rc=$?
[ "$STARTED" = 1 ] && ./dev/servers.sh stop
exit $rc
