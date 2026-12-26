#!/usr/bin/env bash
# Deploy the Ingato+ test build to its named workers.dev host.
#
# His URL rule: production lives on pages.dev, test and demo live on a named workers.dev host, named
# not hashed. So this is one Worker called ingato-test, serving the studio's static assets and the same
# functions/ handlers the Pages build uses, through studio/worker/test-host.mjs.
#
# Guards, the same ones the Pages deploy keeps:
#   * the gate stub is never shipped to a test host (a test host is ungated by not shipping it, never
#     by a switch), so functions/_middleware.js is removed and its absence asserted;
#   * a tree carrying demo/seed data in a .json/.csv/.sql file is refused;
#   * after upload, the host is checked: the app answers HTML and an API path answers JSON.
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${SRC:-$HERE/studio}"
NAME="${NAME:-ingato-test}"
TREE="$(mktemp -d)"
trap 'rm -rf "$TREE"' EXIT

refuse() { echo "REFUSED: $*" >&2; echo "Nothing was deployed." >&2; exit 1; }
# After the upload, "Nothing was deployed" is false. The upload is real and the host is wrong, and
# the message has to say which, or the next person reads it as a clean failure.
failed_after_upload() { echo "FAILED AFTER UPLOAD: $*" >&2; echo "The upload happened and the host is now serving it; the check above is what failed." >&2; exit 1; }

[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || refuse "set CLOUDFLARE_API_TOKEN"
[ -d "$SRC/functions" ] || refuse "no functions/ in $SRC"

mkdir -p "$TREE/public"
cp -r "$SRC/assets" "$TREE/public/"
cp "$SRC/index.html" "$TREE/public/"
[ -f "$SRC/_headers" ] && cp "$SRC/_headers" "$TREE/public/" || true

# the handlers, minus the gate stub
cp -r "$SRC/functions" "$TREE/functions"
rm -f "$TREE/functions/_middleware.js"
[ -f "$TREE/functions/_middleware.js" ] && refuse "the gate stub is still in the tree"

# the handlers import ../../../assets/engine/*.js, so the engine sits at the tree root as well as
# behind the asset binding
cp -r "$SRC/assets" "$TREE/assets"

# demo data must never ship
if find "$TREE/public" -maxdepth 2 -type f \( -name '*.json' -o -name '*.csv' -o -name '*.sql' \) | grep -q .; then
  refuse "the asset tree carries data files; demo data must not reach a host"
fi

sed "s#'../functions/#'./functions/#g" "$SRC/worker/test-host.mjs" > "$TREE/worker.mjs"
# account_id is written into the config on purpose: without it wrangler asks the API for the token's
# memberships first, and a token scoped to Workers/D1 (no User Memberships:Read) fails there with
# "Authentication error" before it ever tries the upload.
ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-31a915f0c89229cace77490743baa4d4}"
cat > "$TREE/wrangler.toml" <<TOML
name = "$NAME"
account_id = "$ACCOUNT_ID"
main = "worker.mjs"
compatibility_date = "2026-12-01"
workers_dev = true

[assets]
directory = "./public"
binding = "ASSETS"

[[d1_databases]]
binding = "DB"
database_name = "ingato-register"
database_id = "017a348a-4a74-4ae9-8696-bf27559c217e"
TOML

echo "tree: functions/ has $(ls "$TREE/functions" | tr '\n' ' ')"
cd "$TREE"
if ! wrangler deploy 2>&1 | tee /tmp/ingato-worker-deploy.log | tail -6; then
  refuse "the upload failed"
fi

URL="https://$NAME.kstudio-logs.workers.dev"

# workers.dev does not switch over the instant the upload returns: a single look two seconds in caught
# the previous worker and reported a healthy deploy as a failure. That teaches everyone to ignore the
# one line meant to catch a bad deploy. Ten looks across about twenty seconds, and only the last one
# decides. Each look asks all three questions, because the page and the API flip at different moments.
LAST=""
check_host() {
  HTML_OK=$(curl -s -o /dev/null -w '%{http_code}' "$URL/" || true)
  [ "$HTML_OK" = "200" ] || { LAST="the host answered $HTML_OK at /"; return 1; }
  JSON_OK=$(curl -s "$URL/api/registry/mode" | head -c 1 || true)
  [ "$JSON_OK" = "{" ] || { LAST="the API path did not answer JSON"; return 1; }
  # The health answer is earned: it queries the register's database. A host that serves the page but
  # cannot reach its store is not a working deploy, and this is the check that says so.
  HEALTH=$(curl -s --max-time 5 "$URL/api/health" || true)
  case "$HEALTH" in
    *'"ok":true'*) return 0 ;;
  esac
  LAST="$URL/api/health answered '$(printf %.120s "$HEALTH")' - the page is up but the register is not"
  return 1
}

TRIES=10
n=1
until check_host; do
  [ "$n" -ge "$TRIES" ] && failed_after_upload "$LAST (after $TRIES tries across about twenty seconds)"
  n=$((n+1))
  sleep 2
done
if [ "$n" -gt 1 ]; then echo "note: the host took $n tries (about $(( (n-1)*2 ))s) to answer the new build"; fi
case "$HEALTH" in
  *'"demo":true'*) echo "note: the token provider is a mock; nothing real is minted on this host" ;;
esac
echo "live and ungated: $URL"
echo "health: $HEALTH"
