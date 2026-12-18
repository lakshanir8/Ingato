/* Same-origin calls to the register, exactly the paths the current build uses.
   Nothing here invents a route: /api/registry/* for keys, /api/studio/* for the interface's state. */
const JSONH = { 'content-type': 'application/json' };

async function call(path, { method = 'GET', body } = {}) {
  const r = await fetch(path, {
    cache: 'no-store', credentials: 'same-origin', method,
    headers: body ? JSONH : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const e = new Error((j && (j.error || j.message)) || ('HTTP ' + r.status));
    e.status = r.status;
    throw e;
  }
  return j;
}

export const getUI = () => call('/api/studio/ui');
export const saveUI = (patch) => call('/api/studio/ui', { method: 'POST', body: patch });
export const getState = () => call('/api/registry/state');
export const getPolicy = () => call('/api/registry/policy');
export const getLog = (limit = 100) => call('/api/registry/log?limit=' + limit);
export const verifyChain = () => call('/api/registry/log/verify');
export const getLeaks = (state = 'open') => call('/api/registry/leaks?state=' + encodeURIComponent(state));
export const addLeaks = (findings) => call('/api/registry/leaks/add', { method: 'POST', body: { findings } });
export const resolveLeak = (id, reopen = false) => call('/api/registry/leaks/resolve', { method: 'POST', body: { id, reopen } });
export const getDecoys = () => call('/api/registry/decoys');
export const addDecoy = (d) => call('/api/registry/decoys/add', { method: 'POST', body: d });
export const removeDecoy = (id) => call('/api/registry/decoys/remove', { method: 'POST', body: { id } });
