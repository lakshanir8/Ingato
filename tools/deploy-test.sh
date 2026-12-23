#!/bin/sh
# Deploy the studio to the test host, and refuse to ship anything that would gate it.
#
# The rule this enforces: a test page is ungated because the stub is NOT in the tree, never because a
# flag turns the gate off. A tree that still carries functions/_middleware.js, a service-worker stub, a
# .wrangler directory, a database file or demo seed data is refused, and the deploy does not happen.
#
# After the upload it checks the host: /auth/health must answer the app's HTML (a gated host answers
# gate JSON there) and /api/registry/mode must answer JSON, which is how we know Functions shipped.
set -eu
PROJECT=${PROJECT:-test-ingato}
ACCOUNT=${ACCOUNT:-31a915f0c89229cace77490743baa4d4}
TREE=$(mktemp -d)
trap 'rm -rf "$TREE"' EXIT

cp -r studio/. "$TREE"/
cd "$TREE"
rm -rf .wrangler node_modules
# The gate stub is the live site's gate. It is deliberately NOT part of a test deploy: the stub is
# removed by name here, and the guard below then refuses if any copy of it is still in the tree.
rm -f functions/_middleware.js
find . -name '.wrangler' -type d -prune -exec rm -rf {} + 2>/dev/null || true
find . -name '*.sqlite*' -delete 2>/dev/null || true
find . -name '*.db' -delete 2>/dev/null || true

refuse() { echo "REFUSED: $1" >&2; echo "Nothing was deployed." >&2; exit 1; }
failed_after_upload() { echo "FAILED AFTER UPLOAD: $1" >&2; echo "The upload happened and the host is now serving it; the check above is what failed." >&2; exit 1; }
if [ -f functions/_middleware.js ]; then refuse "functions/_middleware.js is still in the tree; that is the gate stub and a test host must not ship it"; fi
if [ -f functions/_worker.js ] || [ -f _worker.js ]; then refuse "a worker stub is in the tree; it would ship with the site"; fi
if [ -f _middleware.js ]; then refuse "_middleware.js is in the tree"; fi
if [ -d .wrangler ]; then refuse ".wrangler is in the tree"; fi
# The seed phrase lives in the app's own source (it is what the seed writes), so this looks only at
# data files: a checked-in database, a dumped JSON row set, a CSV.
if grep -rl --include='*.json' --include='*.csv' --include='*.sql' "fake demo data loaded" . >/dev/null 2>&1; then refuse "the tree carries demo seed data"; fi

echo "tree is clean: functions/ has $(ls functions | tr '\n' ' ')"
: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN}"
OUT=$(CLOUDFLARE_ACCOUNT_ID="$ACCOUNT" wrangler pages deploy . --project-name "$PROJECT" --branch main --commit-dirty=true 2>&1) || { echo "$OUT"; refuse "the upload failed"; }
echo "$OUT" | tail -3
URL=$(echo "$OUT" | sed -n 's/.*https:\/\/\([a-z0-9]*\)\.'"$PROJECT"'\.pages\.dev.*/\1/p' | tail -1)
[ -n "$URL" ] || refuse "the upload printed no deployment host"
HOST="https://$URL.$PROJECT.pages.dev"

# /api/health, not /auth/health: there is no /auth/ route in this app, so the old check was answered by
# the asset layer for an unknown path and could not fail. This one queries the register's database.
# Same retry window as the worker deploy: a new deployment takes a few seconds to answer, and a single
# early look reports a healthy deploy as a failure.
LAST=""
check_health() {
  HEALTH=$(curl -s --max-time 5 "$HOST/api/health" || true)
  case "$HEALTH" in
    *'"ok":true'*) return 0 ;;
  esac
  LAST="$HOST/api/health answered '$(printf %.120s "$HEALTH")' - the site is up but the register is not"
  return 1
}
TRIES=10
n=1
until check_health; do
  [ "$n" -ge "$TRIES" ] && failed_after_upload "$LAST (after $TRIES tries across about twenty seconds)"
  n=$((n+1))
  sleep 2
done
MODE=$(curl -s --max-time 15 "$HOST/api/registry/mode" || true)
case "$MODE" in
  *'"mode"'*) : ;;
  *) failed_after_upload "$HOST/api/registry/mode answered '$(printf %.60s "$MODE")' - Functions did not ship" ;;
esac
echo "live and ungated: $HOST"
