/* A mock of the Cloudflare token API, in Cloudflare's exact response shapes, so the mint and rotate
   flow can be built, tested and demonstrated before the live path is authorised.

   Shapes come from the documented API (read, not guessed):
   - POST /accounts/{id}/tokens returns the token object with `value`, which Cloudflare shows once.
   - PUT  /accounts/{id}/tokens/{tid}/value is "Roll Token": destructive, returns the new secret as a
     bare string in `result`, and the old secret stops working immediately.
   - DELETE /accounts/{id}/tokens/{tid} destroys the token.
   - GET  /accounts/{id}/tokens and .../{tid} never return a secret.
   - GET  /user/tokens/verify answers {result:{id,status}} for the caller's own token.
   - GET  /user/tokens/permission_groups lists {id,name,scopes,is_selectable}.
   Every secret here is fake, is held in memory only, and never touches the database. */

/* A 32-hex account id, which is what Cloudflare uses, and deliberately synthetic ids for everything
   else so nothing here can be mistaken for a real account or a real permission group. */
const ACCOUNT = { id: '031a915f0c89229cace77490743ba4d4', name: 'Instinct (sample)' };
/* The permission groups the interface's six presets name, with the same ids the local harness in
   dev/mock-server.js uses, so a run against this mock and a run against that harness agree. Names are
   Cloudflare's own: "Pages Read", "Pages Write", and so on. */
const A = 'com.cloudflare.api.account', Z = 'com.cloudflare.api.account.zone';
const GROUPS = [
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0b', 'Pages Read', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0c', 'Pages Write', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c07', 'Account Analytics Read', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c29', 'Analytics Read', Z],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c11', 'Workers R2 Storage Read', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c12', 'Workers R2 Storage Write', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c26', 'DNS Read', Z],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c27', 'DNS Write', Z],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0d', 'Workers Scripts Read', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0e', 'Workers Scripts Write', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0f', 'Workers KV Storage Read', A],
  ['a1f0c2e4b3d54a1e9c7f0b2d4e6a8c10', 'Workers KV Storage Write', A],
].map(([id, name, scope]) => ({ id, name, scopes: [scope], is_selectable: true }));

const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const hexId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

const ok = (result, extra = {}) => ({ status: 200, body: { success: true, errors: [], messages: [], result, ...extra } });
const bad = (status, code, message) => ({ status, body: { success: false, errors: [{ code, message }], messages: [], result: null } });

export function createMockCloudflare({ now = () => Date.now() } = {}) {
  const tokens = new Map();      /* id -> record */
  const byValue = new Map();     /* value -> id  */
  const BOOTSTRAP = 'mock-bootstrap-token-0000000000';

  const publicView = t => ({
    id: t.id, name: t.name, status: t.status, issued_on: t.issued_on, expires_on: t.expires_on,
    modified_on: t.modified_on, last_used_on: t.last_used_on, not_before: t.not_before,
    policies: t.policies, token_prefix: 'cfat', token_suffix: t.value.slice(-4),
  });

  function live(value) {
    const id = byValue.get(value);
    if (!id) return null;
    const t = tokens.get(id);
    if (!t || t.status !== 'active') return null;
    if (t.expires_on && Date.parse(t.expires_on) <= now()) { t.status = 'expired'; return null; }
    return t;
  }

  function mint(body) {
    if (!body || typeof body !== 'object') return bad(400, 1000, 'Invalid request body');
    const name = String(body.name || '').trim();
    if (!name || name.length > 120) return bad(400, 1000, 'name is required (1-120 characters)');
    const policies = body.policies;
    if (!Array.isArray(policies) || !policies.length) return bad(400, 1000, 'policies is required');
    for (const p of policies) {
      if (p.effect !== 'allow' && p.effect !== 'deny') return bad(400, 1000, 'policy effect must be allow or deny');
      if (!Array.isArray(p.permission_groups) || !p.permission_groups.length) return bad(400, 1000, 'a policy needs at least one permission group');
      for (const g of p.permission_groups) if (!GROUPS.some(x => x.id === g.id)) return bad(400, 1000, 'unknown permission group ' + g.id);
      if (!p.resources || typeof p.resources !== 'object' || !Object.keys(p.resources).length) return bad(400, 1000, 'a policy needs resources');
    }
    const at = new Date(now()).toISOString();
    const t = {
      id: hexId(), name, status: 'active', policies,
      issued_on: at, modified_on: at, not_before: at,
      expires_on: body.expires_on ? new Date(Date.parse(body.expires_on)).toISOString() : null,
      last_used_on: null, value: 'cfat_' + rand(30),
    };
    tokens.set(t.id, t); byValue.set(t.value, t.id);
    return ok({ ...publicView(t), value: t.value });
  }

  function handle({ method, path, query = '', bearer = '', body }) {
    const parts = path.split('/');
    if (method === 'GET' && path === 'accounts') return ok([ACCOUNT]);
    if (method === 'GET' && path === 'user/tokens/permission_groups') return ok(GROUPS, { result_info: { count: GROUPS.length, page: 1, per_page: 200, total_count: GROUPS.length } });
    if (method === 'GET' && path === 'user/tokens/verify') {
      if (bearer === BOOTSTRAP) return ok({ id: 'mock-bootstrap', status: 'active' });
      const t = live(bearer);
      return t ? ok({ id: t.id, status: 'active' }) : bad(400, 1000, 'Invalid API Token');
    }
    /* Everything below needs a credential, the same way the real API does. The mock cannot check the
       caller's own bootstrap token (it belongs to Cloudflare, not to us), so any credential of a
       plausible shape is accepted here and only the shape is enforced. */
    if (!bearer || bearer.length < 20) return bad(401, 9109, 'Unauthorized');

    if (parts[0] !== 'accounts') return bad(404, 7003, 'No route for the URI');
    if (parts[1] !== ACCOUNT.id) return bad(404, 7004, 'Could not route to /accounts/' + parts[1]);

    if (parts.length === 3 && parts[2] === 'tokens') {
      if (method === 'POST') return mint(body);
      if (method === 'GET') return ok([...tokens.values()].map(publicView), { result_info: { count: tokens.size, page: 1, per_page: 20, total_count: tokens.size } });
    }
    if (parts.length === 4 && parts[2] === 'tokens') {
      const t = tokens.get(parts[3]);
      if (!t) return bad(404, 1005, 'Token not found');
      if (method === 'GET') return ok(publicView(t));
      if (method === 'DELETE') { tokens.delete(t.id); byValue.delete(t.value); return ok({ id: t.id }); }
    }
    if (parts.length === 5 && parts[2] === 'tokens' && parts[4] === 'value' && method === 'PUT') {
      const t = tokens.get(parts[3]);
      if (!t) return bad(404, 1005, 'Token not found');
      byValue.delete(t.value);
      t.value = 'cfat_' + rand(30);
      t.modified_on = new Date(now()).toISOString();
      byValue.set(t.value, t.id);
      return ok(t.value);
    }
    return bad(404, 7003, 'No route for the URI');
  }

  return {
    kind: 'mock',
    handle,
    /* test helpers: nothing in the app calls these */
    reset() { tokens.clear(); byValue.clear(); },
    list() { return [...tokens.values()].map(t => ({ id: t.id, name: t.name, status: t.status, expires_on: t.expires_on })); },
    values() { return [...byValue.keys()]; },
    bootstrap: BOOTSTRAP,
  };
}
