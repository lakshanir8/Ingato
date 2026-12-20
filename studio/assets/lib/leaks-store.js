/* Findings, decoys and alerts, in one place, with no backend.
   The studio is a local build: the register it talks to is optional, and so is this store. It keeps its own record in
   localStorage (or in memory when there is no storage, which is what the tests use) and it never keeps a value: a
   finding carries an 8-hex fingerprint, and a decoy is stored without the value it was generated from.
   Field names follow the engine and the CLI: `fp` is the fingerprint, everywhere. */

import { alertsFor } from './watch.js';

export const LEAKS_KEY = 'ingato-studio-leaks-v1';

const blank = () => ({ v: 1, seq: 0, findings: [], decoys: [], alerts: [], last_scan: null });

const sameOpenFinding = (f, rule, fp, where) => f.state === 'open' && f.rule === rule && f.fp === fp && f.where === where;

export function createLeakStore({ storage = null, key = LEAKS_KEY, now = () => Date.now() } = {}) {
  let state = blank();
  let mem = null;

  const readRaw = () => { try { return storage ? storage.getItem(key) : mem; } catch { return null; } };
  function persist() {
    const raw = JSON.stringify(state);
    try { if (storage) storage.setItem(key, raw); else mem = raw; } catch { /* a full quota must not break the page */ }
  }
  function load() {
    const raw = readRaw();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.v === 1) {
        state = { ...blank(), ...parsed };
        state.findings = Array.isArray(parsed.findings) ? parsed.findings : [];
        state.decoys = Array.isArray(parsed.decoys) ? parsed.decoys : [];
        state.alerts = Array.isArray(parsed.alerts) ? parsed.alerts : [];
      }
    } catch { state = blank(); }
  }
  load();

  const nextId = prefix => `${prefix}-${++state.seq}`;

  /* One scan's worth of findings. A finding seen again in the same place is one row with a count, not a second row:
     the list is for deciding, not for keeping a ledger of how often a page was opened. */
  function addScan({ findings = [], where = 'pasted text', source = 'paste', at = now(), decoys = null } = {}) {
    const watched = decoys || state.decoys;
    let added = 0, repeated = 0;
    for (const f of findings) {
      const existing = state.findings.find(x => sameOpenFinding(x, f.rule, f.fp, where));
      if (existing) { existing.count = (existing.count || 1) + 1; existing.last_seen = at; repeated += 1; continue; }
      state.findings.push({
        id: nextId('f'),
        rule: f.rule,
        rule_name: f.name || f.ruleName || f.rule,
        severity: f.severity || 'medium',
        line: f.line ?? null,
        fp: f.fp,
        path: f.file || f.path || '',
        where,
        source,
        decoy: Boolean(f.decoy),
        decoy_id: f.decoyId || null,
        decoy_label: f.decoyLabel || null,
        state: 'open',
        count: 1,
        first_seen: at,
        last_seen: at,
        resolved_at: null,
      });
      added += 1;
    }
    const fresh = alertsFor(findings, watched, { where, at });
    const newAlerts = [];
    for (const a of fresh) {
      const dup = state.alerts.find(x => x.state === 'open' && x.fp === a.fp && x.where === a.where && (x.decoy_id || null) === (a.decoy_id || null));
      if (dup) { dup.count = (dup.count || 1) + 1; dup.last_seen = at; continue; }
      state.alerts.push({ id: nextId('a'), ...a, count: 1, last_seen: at });
      newAlerts.push(state.alerts[state.alerts.length - 1]);
    }
    state.last_scan = { at, where, source, findings: findings.length, added, repeated };
    persist();
    return { added, repeated, alerts: newAlerts, total: findings.length };
  }

  /* the register's rows replace the local ones on load: one record, and it is the register's */
  function hydrate({ findings: fs = null, decoys: ds = null } = {}) {
    if (Array.isArray(fs)) state.findings = fs.map(f => ({ ...f }));
    if (Array.isArray(ds)) state.decoys = ds.map(d => ({ ...d }));
    state.seq = Math.max(state.seq, state.findings.length + state.decoys.length + state.alerts.length);
    persist();
    return { findings: state.findings.length, decoys: state.decoys.length };
  }

  function findings({ state: which = 'open', severity = '', rule = '', q = '' } = {}) {
    const needle = q.trim().toLowerCase();
    return state.findings
      .filter(f => (which === 'all' ? true : f.state === which))
      .filter(f => (severity ? f.severity === severity : true))
      .filter(f => (rule ? f.rule === rule : true))
      .filter(f => !needle || `${f.rule_name} ${f.fp} ${f.where} ${f.path}`.toLowerCase().includes(needle))
      .sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0));
  }

  function resolve(id, at = now()) {
    const f = state.findings.find(x => x.id === id);
    if (!f || f.state === 'resolved') return false;
    f.state = 'resolved'; f.resolved_at = at; persist(); return true;
  }
  function reopen(id) {
    const f = state.findings.find(x => x.id === id);
    if (!f || f.state === 'open') return false;
    f.state = 'open'; f.resolved_at = null; persist(); return true;
  }
  function resolveAll(at = now()) {
    let n = 0;
    for (const f of state.findings) if (f.state === 'open') { f.state = 'resolved'; f.resolved_at = at; n += 1; }
    if (n) persist();
    return n;
  }

  function addDecoy(d) {
    if (!d || !d.fp) throw new Error('A decoy needs a fingerprint');
    if (state.decoys.some(x => x.fp === d.fp)) throw new Error('That decoy is already watched');
    const { value, ...kept } = d;   /* the value is shown once and never kept */
    const row = {
      id: kept.id || `d-${kept.fp}`,
      label: (kept.label || '').trim() || 'unlabelled decoy',
      kind: kept.kind || 'generic',
      fp: kept.fp,
      planted_in: (kept.planted_in || '').trim(),
      version: kept.version || null,
      created_at: kept.created_at || now(),
      status: 'watching',
      retired_at: null,
    };
    state.decoys.push(row);
    persist();
    return row;
  }
  function retireDecoy(id, at = now()) {
    const d = state.decoys.find(x => x.id === id);
    if (!d || d.status === 'retired') return false;
    d.status = 'retired'; d.retired_at = at; persist(); return true;
  }
  const decoys = ({ includeRetired = true } = {}) => state.decoys.filter(d => includeRetired || d.status === 'watching');
  const watchFor = fp => state.decoys.find(d => d.fp === fp) || null;
  /* The shape scanText() wants: { label, fp }. */
  const scanDecoys = () => state.decoys.map(d => ({ label: d.label, fp: d.fp }));

  const alerts = ({ state: which = 'open' } = {}) => state.alerts.filter(a => (which === 'all' ? true : a.state === which)).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  function ackAlert(id) {
    const a = state.alerts.find(x => x.id === id);
    if (!a || a.state === 'ack') return false;
    a.state = 'ack'; a.ack_at = now(); persist(); return true;
  }

  function stats() {
    const open = state.findings.filter(f => f.state === 'open').length;
    const resolved = state.findings.filter(f => f.state === 'resolved').length;
    return {
    hydrate,
      open, resolved,
      decoyHits: state.findings.filter(f => f.state === 'open' && f.decoy).length,
      decoys: state.decoys.filter(d => d.status === 'watching').length,
      alerts: state.alerts.filter(a => a.state === 'open').length,
      lastScan: state.last_scan,
      total: state.findings.length,
    };
  }

  /* A run report from the CI workflow, imported by hand. The workflow cannot reach this browser, so the report is the
     bridge: findings and decoy hits land in the same lists as a paste scan. The report is the CLI's JSON, which carries
     rule, file, line, fp, commit and (when the decoys file named it) a decoy label. */
  function importReport(report, at = now()) {
    const rows = Array.isArray(report) ? report : (report && Array.isArray(report.findings) ? report.findings : null);
    if (!rows) throw new Error('That is not a secret-scan report');
    const decoys = state.decoys.slice();
    for (const f of rows) {
      const label = f.decoyLabel || (f.decoy && f.decoy.label);
      if (label && !decoys.some(d => d.fp === f.fp)) decoys.push({ id: null, label, fp: f.fp });
    }
    const findings = rows.map(f => ({
      rule: f.rule,
      name: f.name || f.ruleName || f.rule,
      severity: f.severity || 'medium',
      line: f.line ?? null,
      fp: f.fp || f.fingerprint,
      file: f.file || f.path || '',
      decoy: Boolean(f.decoy),
      decoyLabel: f.decoyLabel || (f.decoy && f.decoy.label) || null,
      expected: Boolean(f.decoy && f.decoy.expected === true),
    }));
    const where = rows.length && rows[0].commit ? `ci ${String(rows[0].commit).slice(0, 7)}` : 'ci run';
    return addScan({ findings, where, source: 'ci', at, decoys });
  }

  /* The file to commit as .github/secret-scan/decoys.json so the workflow can name a hit and know where it belongs. */
  function exportDecoys() {
    return {
      version: 1,
      generated_at: new Date(now()).toISOString(),
      note: 'Fingerprints of Ingato decoys. A value that matches one of these is a decoy, never a key. planted_in is where the value was put; a hit anywhere else fails the scan.',
      decoys: state.decoys.map(d => ({ label: d.label, fingerprint: d.fp, created_at: new Date(d.created_at).toISOString(), planted_in: d.planted_in || '' })),
    };
  }

  const raw = () => JSON.parse(JSON.stringify(state));
  function clear() { state = blank(); persist(); }

  return { addScan, findings, resolve, reopen, resolveAll, addDecoy, retireDecoy, decoys, scanDecoys, watchFor, alerts, ackAlert, stats, importReport, exportDecoys, raw, clear, hydrate };
}
