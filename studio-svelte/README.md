# Ingato+ on SvelteKit (the port)

This is the port, in slices. It is **not** what the test host serves yet: `studio/` still builds the
deployed assets, and this folder builds static files that will replace them when every slice is in.

**Why static.** `@sveltejs/adapter-static` writes plain files. `adapter-cloudflare` would emit a Worker at
`functions/[[path]].js`, which would collide with the register, the relay and the PageGate stub. With
static output, `functions/`, the register routes, `/robots.txt` and `/_headers` stay byte-identical.

**Slices** (each one keeps the suite green and changes no API path):
1. shell and theme (this one)
2. My apps and the Layout dialog
3. Registry
4. Policy and Groups
5. APIs, Activity and the log
6. Settings
7. leak scanner and decoy keys


## Build notes (the things that fail silently)

- `functions/api/scan/[[path]].js` imports `assets/engine/cf-scan.js`, so a deploy tree must carry
  `assets/engine` as well as the css and icons. Without it the Functions build fails and the site answers
  HTML where JSON belongs.
- `functions/_middleware.js` is the PageGate stub. Production ships it; a test build must not, or the test
  host is gated.
- Wrangler compiles `functions/` from the **current directory** and writes `.wrangler/tmp/` into it. Run it
  from inside a freshly assembled tree and throw the tree away afterwards, or the next deploy uploads the
  previous run's leftovers as site assets.
- `npm run build` wipes `build/`, so functions and `assets/` have to be put back after every build.
  `tools/prepare-preview.sh` does all of the above and refuses to continue if a stub or `.wrangler` is in
  the tree.

**Building.** `npm install && npm run build` writes to `build/`. Copy `build/` over `studio/`'s static
assets, keep `studio/functions/`, and deploy with the procedure in `docs/STUDIO.md` (fresh copy, no
`.wrangler`, stub only on production).

**What must not change:** the design. Tokens, type, spacing, icons and component anatomy come from the
reference; where the port forces a visual change, it is listed in the slice's commit message rather than
made silently.
