/* The register is where findings and decoys live now. This is the only file that talks to it, so the
   scanner page never invents a second record: it pulls what the register holds on load and pushes
   every change back. If the register is not answering, `ok` is false and the page says so instead of
   pretending the work was saved. Nothing here ever carries a value: a finding is rule, fingerprint,
   line and place; a decoy is a fingerprint and a label. */

const JSONH = { 'content-type': 'application/json' };

export function createRegisterSync({ fetch: f = (typeof fetch === 'function' ? fetch.bind(globalThis) : null), base = '' } = {}) {
  const call = async (path, opts = {}) => {
    if (!f) return { ok: false, error: 'no fetch' };
    try {
      const r = await f(base + path, { cache: 'no-store', credentials: 'same-origin', headers: opts.body ? JSONH : undefined, method: opts.method || 'GET', body: opts.body ? JSON.stringify(opts.body) : undefined });
      const j = await r.json().catch(() => null);
      if (!r.ok) return { ok: false, status: r.status, error: (j && (j.error || j.message)) || ('HTTP ' + r.status) };
      return { ok: true, ...(j || {}) };
    } catch (e) { return { ok: false, error: (e && e.message) || 'register unreachable' }; }
  };

  /* what the register holds, in the shape the page already renders */
  async function pull() {
    const [leaks, decoys] = await Promise.all([call('/api/registry/leaks?state=all'), call('/api/registry/decoys')]);
    if (!leaks.ok) return { ok: false, error: leaks.error };
    const findings = (leaks.findings || []).map(r => ({
      id: r.id, rule: r.rule, rule_name: r.rule, severity: r.severity || 'medium',
      line: r.line, fp: r.fp, path: '', where: r.place, source: r.source || 'register',
      decoy: false, decoy_id: null, decoy_label: null, state: r.state,
      count: r.seen || 1, first_seen: r.first_seen, last_seen: r.last_seen, resolved_at: null,
    }));
    return { ok: true, findings, decoys: decoys.ok ? (decoys.decoys || []) : [] };
  }

  const pushFindings = (list, where, source) => call('/api/registry/leaks/add', {
    method: 'POST',
    body: { findings: (list || []).map(x => ({ rule: x.rule, fp: x.fp, line: x.line, place: where, source, severity: x.severity })) },
  });
  const resolve = (id, reopen = false) => call('/api/registry/leaks/resolve', { method: 'POST', body: { id, reopen } });
  const addDecoy = (d) => call('/api/registry/decoys/add', { method: 'POST', body: { fp: d.fp, label: d.label || '', site: d.planted_in || d.site || '' } });
  const retireDecoy = (id) => call('/api/registry/decoys/remove', { method: 'POST', body: { id } });

  return { pull, pushFindings, resolve, addDecoy, retireDecoy };
}
