#!/usr/bin/env bash
# Smoke test for the Docker image. Usage: dev/docker-smoke.sh BASE_URL PASSWORD
# Checks: the page loads, the API refuses without login, login works, state comes back with an intact chain.
set -euo pipefail
BASE=${1:?base url}; PW=${2:?password}; O=http://localhost:8787
for i in $(seq 1 30); do [ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/" 2>/dev/null)" != 000 ] && break; [ "$i" = 30 ] && { echo "server did not come up"; exit 1; }; sleep 1; done
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
[ "$(code "$BASE/api/state")" = 401 ] || { echo "FAIL: api open without login"; exit 1; }
JAR=$(mktemp)
[ "$(code -c "$JAR" -H "Origin: $O" --data-urlencode user=owner --data-urlencode "password=$PW" "$BASE/login")" = 303 ] || { echo "FAIL: login"; exit 1; }
curl -fsS -b "$JAR" "$BASE/api/state" | python3 -c 'import sys,json; s=json.load(sys.stdin); assert s["chain"]["ok"] is True, s; print("state ok, chain ok, keys:", len(s["keys"]))'
echo "docker smoke passed on $BASE"
