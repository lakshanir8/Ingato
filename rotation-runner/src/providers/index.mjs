/* The provider seam. A new provider is one file that answers find, mint, verify, remove, revoke and listOwn, plus
   one line here; the rotation itself (rotate.mjs) never learns a provider's name except to say it in a log line.

   Every adapter answers the same shape:
     needsLookup  true when the provider can list its own objects, so the runner looks the old one up by name
     nameFor(site, fp)     the name convention that points at a fingerprint
     find(target, {site, fp})      -> { id, name, definition } | null
     mint(target, { site, from })  -> { value, id, name, definition? , expires_at? }   value stays in memory
     rename(target, id, { name, definition })   optional
     verify(target, value)         -> { ok, detail }
     remove(target, { id })        -> { removed, reason? }
     revoke(target, { site, fp })  -> { revoked, reason?, expires_at? }
     listOwn(target, site)         -> [{ id, name, fp, created_at }]
*/
import { cloudflareProvider } from './cloudflare.mjs';
import { githubProvider } from './github.mjs';

export const PROVIDERS = { cloudflare: cloudflareProvider, github: githubProvider };

/* Builds the adapters the config asks for. A provider whose credential is missing is reported, and its sites are
   skipped, rather than the whole run failing. */
export function providerSet({ config, env, fetch = globalThis.fetch, now = () => Date.now() }) {
  const made = new Map();
  const problems = [];
  for (const { target } of config.sites) {
    if (made.has(target.provider) || problems.some(p => p.provider === target.provider)) continue;
    try { made.set(target.provider, PROVIDERS[target.provider]({ env, fetch, prefix: config.namePrefix, now })); }
    catch (e) { problems.push({ provider: target.provider, error: e.message }); }
  }
  return { get: id => made.get(id) || null, problems };
}
