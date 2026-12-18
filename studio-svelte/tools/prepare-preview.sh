#!/bin/sh
# Assemble a test deploy tree from the Svelte build plus the real Functions.
# Run after every `npm run build`: the adapter wipes build/, so the functions and the static assets
# the functions import have to be put back each time.
#
# Facts this script exists to encode:
#  - functions/api/scan imports ../../../assets/engine/cf-scan.js, so assets/engine must ship or the
#    Functions build fails and the site answers HTML where JSON belongs.
#  - functions/_middleware.js is the PageGate stub: production ships it, a test build must not.
#  - wrangler compiles functions from the CURRENT DIRECTORY and writes .wrangler/tmp into it, so run
#    it from inside a fresh tree and throw the tree away afterwards.
set -e
cd "$(dirname "$0")/.."
npm run build
rm -rf preview && mkdir -p preview
cp -a build/. preview/
rm -rf preview/assets && cp -a ../studio/assets preview/assets
cp -a ../studio/functions preview/functions
rm -f preview/functions/_middleware.js
# A deploy tree must never carry demo data: six seeded rows in a live register read as real.
# The seed lives in the local D1, so a tree is clean if it holds no database state and no seed markers.
DEMO='a1b2c3d4|11223344|55667788|0f9e8d7c|99887766|aabbccdd'
if find preview \( -name '*.sqlite' -o -name '*.sqlite3' -o -name '.wrangler' -o -name 'state' \) | grep . ; then
  echo "refusing: database state in the tree (demo rows would ship as real)"; exit 1
fi
if grep -rIl -E "$DEMO" preview --include='*.json' --include='*.sql' --include='*.csv' --include='*.sqlite' 2>/dev/null | grep . ; then
  echo "refusing: demo seed values in the tree"; exit 1
fi
echo "preview tree ready (no stub, no .wrangler, no demo data)"
