#!/usr/bin/env bash
# Smoke test for the Docker image. Usage: dev/docker-smoke.sh BASE_URL PASSWORD
# Checks: the page loads, the API refuses without login, basic-auth login works, state comes back with an intact chain.
set -euo pipefail
BASE=${1:?base url}; PW=${2:?password}
for i in $(seq 1 30); do [ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/" 2>/dev/null)" != 000 ] && break; [ "$i" = 30 ] && { echo "server did not come up"; exit 1; }; sleep 1; done
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
[ "$(code "$BASE/api/state")" = 401 ] || { echo "FAIL: api open without login"; exit 1; }
# Without an authenticator secret the server uses HTTP Basic auth (no /login form).
# The database may need a few seconds after the server starts, so retry the first authenticated call.
for i in $(seq 1 30); do C=$(code -u "owner:$PW" "$BASE/api/state"); [ "$C" = 200 ] && break; sleep 2; done
[ "$C" = 200 ] || { echo "FAIL: basic auth login, last status $C"; curl -s -u "owner:$PW" "$BASE/api/state" | head -c 300; echo; exit 1; }
[ "$(code -u "owner:wrong-password-xx" "$BASE/api/state")" = 401 ] || { echo "FAIL: wrong password accepted"; exit 1; }
curl -fsS -u "owner:$PW" "$BASE/api/state" | python3 -c 'import sys,json; s=json.load(sys.stdin); assert s["chain"]["ok"] is True, s; print("state ok, chain ok, keys:", len(s["keys"]))'
echo "docker smoke passed on $BASE"
