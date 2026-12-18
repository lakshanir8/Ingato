/* Cloudflare account API tokens.
   create  POST   /accounts/{account_id}/tokens        -> result.value, result.id (the value is shown once)
   read    GET    /accounts/{account_id}/tokens/{id}
   rename  PUT    /accounts/{account_id}/tokens/{id}   (name and policies are both required)
   list    GET    /accounts/{account_id}/tokens?per_page=50&page=n
   delete  DELETE /accounts/{account_id}/tokens/{id}
   verify  GET    /user/tokens/verify                  (with the token under test, not with this credential)
   Checked against developers.cloudflare.com/api on 2026-12-18. There is no "roll" endpoint; a rotation is a
   create with the old token's policies, then a delete of the old token after the overlap.

   The credential this adapter runs on can mint a token with any permission on the account, so it is the strongest
   secret in the system. Scope it to one account, give it Account API Tokens Write and Read and nothing else, and
   treat it like a root key: it is the one thing worth stealing. */
const API = 'https://api.cloudflare.com/client/v4';

export function cloudflareProvider({ env, fetch = globalThis.fetch, prefix = 'ingato-runner', now = () => Date.now() }) {
  const token = String((env && env.CF_API_TOKEN) || '').trim();
  if (!token) throw new Error('CF_API_TOKEN is not set');

  const call = async (method, path, body) => {
    const res = await fetch(API + path, {
      method,
      headers: { authorization: 'Bearer ' + token, accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json = null;
    try { json = await res.json(); } catch { /* an empty body is a failure below */ }
    if (!res.ok || !json || json.success === false) {
      const first = json && Array.isArray(json.errors) ? json.errors[0] : null;
      const err = new Error('cloudflare ' + method + ' ' + path.split('?')[0] + ': ' + ((first && first.message) || 'HTTP ' + res.status));
      err.status = res.status;
      throw err;
    }
    return json.result;
  };

  const nameFor = (site, fp) => prefix + '/' + site + '/' + fp;
  const head = site => prefix + '/' + site + '/';
  const fpFromName = (site, name) => (typeof name === 'string' && name.startsWith(head(site)) ? name.slice(head(site).length) : null);

  const pages = async accountId => {
    const out = [];
    for (let page = 1; page <= 10; page++) {
      const rows = (await call('GET', '/accounts/' + accountId + '/tokens?per_page=50&page=' + page)) || [];
      out.push(...rows);
      if (rows.length < 50) break;
    }
    return out;
  };

  /* Only what a replacement needs: the same effect, permission groups and resources, plus any condition. The
     policy `id` and the permission-group `meta`/`name` are the old token's own and are not sent back. */
  const definitionOf = t => ({
    policies: (t.policies || []).map(p => ({
      effect: p.effect,
      permission_groups: (p.permission_groups || []).map(g => ({ id: g.id })),
      resources: p.resources,
    })),
    condition: t.condition || null,
    expires_on: t.expires_on || null,
  });

  const find = async (target, { site, fp }) => {
    const want = nameFor(site, fp);
    const hit = (await pages(target.accountId)).find(t => t.name === want);
    if (!hit) return null;
    const full = await call('GET', '/accounts/' + target.accountId + '/tokens/' + hit.id);
    return { id: full.id, name: full.name, definition: definitionOf(full) };
  };

  const remove = async (target, { id }) => {
    try { await call('DELETE', '/accounts/' + target.accountId + '/tokens/' + id); return { removed: true }; }
    catch (e) { if (e.status === 404) return { removed: false, reason: 'already-gone' }; throw e; }
  };

  return {
    id: 'cloudflare',
    needsLookup: true,
    nameFor,

    find,

    /* Creates the replacement with the old token's own policies. It is named with a provisional suffix and
       renamed once its fingerprint is known, so the name always points at the fingerprint Ingato holds. */
    async mint(target, { site, from }) {
      if (!from || !from.definition || !from.definition.policies.length) throw new Error('cloudflare: no policies to copy from the old token, so nothing was created');
      const body = { name: head(site) + 'pending-' + now(), policies: from.definition.policies };
      if (from.definition.condition) body.condition = from.definition.condition;
      const expiry = from.definition.expires_on ? Date.parse(from.definition.expires_on) : NaN;
      if (Number.isFinite(expiry) && expiry > now()) body.expires_on = from.definition.expires_on; /* a dead expiry is not copied */
      const made = await call('POST', '/accounts/' + target.accountId + '/tokens', body);
      if (!made || !made.value) throw new Error('cloudflare: the create answer carried no token value');
      return { value: made.value, id: made.id, name: made.name, definition: definitionOf(made) };
    },

    async rename(target, id, { name, definition }) {
      if (!definition || !definition.policies || !definition.policies.length) throw new Error('cloudflare: a rename needs the token policies');
      await call('PUT', '/accounts/' + target.accountId + '/tokens/' + id, { name, policies: definition.policies });
      return { name };
    },

    async verify(target, value) {
      const res = await fetch(API + '/user/tokens/verify', { headers: { authorization: 'Bearer ' + value, accept: 'application/json' } });
      let json = null;
      try { json = await res.json(); } catch { /* status stays unknown */ }
      const status = json && json.result && json.result.status;
      return { ok: res.ok && status === 'active', detail: status || ('HTTP ' + res.status) };
    },

    remove,

    async revoke(target, { site, fp }) {
      const found = await find(target, { site, fp });
      if (!found) return { revoked: false, reason: 'not-found' };
      const r = await remove(target, { id: found.id });
      return { revoked: true, note: r.removed ? 'deleted' : 'already gone' };
    },

    async listOwn(target, site) {
      const rows = await pages(target.accountId);
      return rows
        .map(t => ({ id: t.id, name: t.name, fp: fpFromName(site, t.name), created_at: Date.parse(t.created_at || '') || 0 }))
        .filter(t => t.fp && /^[0-9a-f]{8}$/.test(t.fp));
    },
  };
}
