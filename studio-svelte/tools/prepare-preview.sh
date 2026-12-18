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
echo "preview tree ready"
