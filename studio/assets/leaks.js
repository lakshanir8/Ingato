/* Leak scanner and decoy keys: the page half.
   Everything here runs in the tab. The scanner reads text the person gives it and returns findings that carry a rule, a
   line and a fingerprint; the decoy generator makes a value that is never valid anywhere, and the store keeps only its
   fingerprint. Nothing is uploaded, and no value is written to storage, to the DOM after the reveal, or to the console. */

import { scanReport, LIMITS, RULES } from './lib/scan.js';
import { generateDecoy } from './lib/decoy.js';
import { createLeakStore } from './lib/leaks-store.js';
import { createRegisterSync } from './lib/register-sync.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (ts) => new Date(ts).toLocaleString();
const toast = (m) => { if (typeof window.toast === 'function') window.toast(m); };

let storage = null;
try { storage = window.localStorage; } catch { storage = null; }
const store = createLeakStore({ storage });
const sync = createRegisterSync();

/* The register holds the record now; this tab holds a copy so the list can render before it answers.
   If it does not answer, the page says so and keeps working locally rather than claiming a save. */
let REGISTER = { ok: null, error: null };
async function pullRegister() {
  const r = await sync.pull();
  REGISTER = r.ok ? { ok: true, error: null } : { ok: false, error: r.error };
  if (r.ok) { store.hydrate({ findings: r.findings }); renderAll(); }
  if (typeof paintSource === 'function') paintSource();
}
window.LeakRegister = { get state() { return REGISTER; }, pull: pullRegister };

const ui = { filter: 'open', q: '' };
const SEV_CHIP = { critical: 'chip-danger', high: 'chip-danger', medium: 'chip-warn', low: 'chip-quiet' };

/* ── findings ─────────────────────────────────────────────── */
function findingRows() {
  const all = store.findings({ state: ui.filter === 'decoy' ? 'open' : ui.filter, q: ui.q });
  return ui.filter === 'decoy' ? all.filter(f => f.decoy) : all;
}

function renderFindings() {
  const list = $('#leak-list');
  if (!list) return;
  const rows = findingRows();
  const s = store.stats();
  $('#leak-open').textContent = s.open;
  $('#leak-decoys').textContent = s.decoyHits;
  $('#leak-count').textContent = rows.length ? `${rows.length} shown · ${s.open} open · ${s.resolved} resolved` : `${s.open} open · ${s.resolved} resolved`;
  list.innerHTML = rows.map(f => `
    <div class="key" role="listitem" data-finding="${esc(f.id)}">
      <div class="key-top">
        <span class="key-site">${esc(f.rule_name)}</span>
        <span class="chip ${SEV_CHIP[f.severity] || 'chip-quiet'}">${esc(f.severity)}</span>
      </div>
      <div class="key-meta">
        <span class="t-mono">${esc(f.fp)}</span>
        <span>line ${esc(f.line ?? '—')}</span>
        <span>${esc(f.where)}</span>
        ${f.count > 1 ? `<span>seen ${esc(f.count)}×</span>` : ''}
        <span>${esc(when(f.last_seen))}</span>
        ${f.decoy ? `<span class="chip chip-danger">decoy${f.decoy_label ? ' · ' + esc(f.decoy_label) : ''}</span>` : ''}
      </div>
      <div class="row" style="margin-top:10px">
        ${f.state === 'open'
          ? `<button class="btn ghost btn-sm" type="button" data-resolve="${esc(f.id)}">Mark resolved</button>`
          : `<button class="btn ghost btn-sm" type="button" data-reopen="${esc(f.id)}">Reopen</button>`}
      </div>
    </div>`).join('');
  const empty = $('#leak-empty');
  if (empty) empty.hidden = rows.length > 0;
  const allBtn = $('#leak-resolve-all');
  if (allBtn) allBtn.disabled = s.open === 0;
}

/* ── decoys ───────────────────────────────────────────────── */
function renderDecoys() {
  const list = $('#decoy-list');
  if (!list) return;
  const rows = store.decoys();
  list.innerHTML = rows.map(d => `
    <div class="key" role="listitem">
      <div class="key-top">
        <span class="key-site">${esc(d.label)}</span>
        <span class="chip ${d.status === 'watching' ? 'chip-accent' : 'chip-quiet'}">${esc(d.status)}</span>
      </div>
      <div class="key-meta">
        <span class="t-mono">${esc(d.fp)}</span>
        <span>${d.planted_in ? 'planted in ' + esc(d.planted_in) : 'no place recorded'}</span>
        <span>${esc(when(d.created_at))}</span>
      </div>
      ${d.status === 'watching' ? `<div class="row" style="margin-top:10px"><button class="btn ghost btn-sm" type="button" data-retire="${esc(d.id)}">Stop watching</button></div>` : ''}
    </div>`).join('');
  const empty = $('#decoy-empty');
  if (empty) empty.hidden = rows.length > 0;
  const s = store.stats();
  const wf = $('#decoy-watching');
  if (wf) wf.textContent = s.decoys;
  const af = $('#decoy-alerts');
  if (af) af.textContent = s.alerts;
}

function renderAlerts() {
  const list = $('#alert-list');
  if (!list) return;
  const rows = store.alerts();
  list.innerHTML = rows.map(a => `
    <div class="key" role="listitem">
      <div class="key-top">
        <span class="key-site">${esc(a.decoy_label)}</span>
        <span class="chip chip-danger">used</span>
      </div>
      <div class="key-meta">
        <span>${esc(when(a.ts))}</span>
        <span>${esc(a.where)}${a.line ? ` · line ${esc(a.line)}` : ''}</span>
        <span class="t-mono">${esc(a.fp)}</span>
        <span>${esc(a.rule_name)}</span>
        ${a.count > 1 ? `<span>seen ${esc(a.count)}×</span>` : ''}
      </div>
      <div class="row" style="margin-top:10px"><button class="btn ghost btn-sm" type="button" data-ack="${esc(a.id)}">Acknowledge</button></div>
    </div>`).join('');
  const empty = $('#alert-empty');
  if (empty) empty.hidden = rows.length > 0;
}

function renderAll() {
  renderFindings(); renderDecoys(); renderAlerts();
  const s = store.stats();
  const nl = $('#nav-leaks'); if (nl) nl.textContent = s.open;
  const dl = $('#drawer-leaks'); if (dl) dl.textContent = s.open;
  const nd = $('#nav-decoys'); if (nd) nd.textContent = s.alerts;
  const dd = $('#drawer-decoys'); if (dd) dd.textContent = s.alerts;
}

/* ── scan ─────────────────────────────────────────────────── */
let scanning = false;

async function runScan(text, where, source) {
  if (scanning) return;
  if (!text || !text.trim()) return toast('Nothing to scan');
  scanning = true;
  const btn = $('#leak-scan');
  if (btn) { btn.disabled = true; btn.textContent = 'Scanning…'; }
  try {
    const res = await scanReport(text, { decoys: store.scanDecoys() });
    const r = store.addScan({ findings: res.findings, where, source });
    sync.pushFindings(res.findings, where, source).then(x => { if (!x.ok) toast('register did not take the scan: ' + x.error); });
    renderAll();
    const bits = [];
    bits.push(res.findings.length ? `${res.findings.length} finding${res.findings.length === 1 ? '' : 's'}` : 'nothing found');
    if (r.added) bits.push(`${r.added} new`);
    if (r.alerts.length) bits.push(`${r.alerts.length} decoy alert${r.alerts.length === 1 ? '' : 's'}`);
    if (res.truncated) bits.push(`stopped at ${LIMITS.maxFindings}`);
    toast(bits.join(' · '));
    const note = $('#leak-note');
    if (note) note.textContent = `${where} · ${res.lines} lines · ${res.rules} rules · nothing left this page`;
  } catch (e) {
    toast(e.message || 'Scan failed');
  } finally {
    scanning = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Scan text'; }
  }
}

/* ── wiring ───────────────────────────────────────────────── */
const scanBtn = $('#leak-scan');
if (scanBtn) scanBtn.addEventListener('click', () => runScan($('#leak-text').value, 'pasted text', 'paste'));

const fileInput = $('#leak-file');
if (fileInput) fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  if (file.size > LIMITS.maxBytes) return toast(`That file is ${Math.round(file.size / 1024)} KB; the scanner reads up to ${Math.round(LIMITS.maxBytes / 1024)} KB.`);
  runScan(await file.text(), `file: ${file.name}`, 'file');
});

const clearBtn = $('#leak-clear');
if (clearBtn) clearBtn.addEventListener('click', () => { const t = $('#leak-text'); if (t) t.value = ''; });

$$('[data-leak-filter]').forEach(b => b.addEventListener('click', () => {
  ui.filter = b.dataset.leakFilter;
  $$('[data-leak-filter]').forEach(x => x.classList.toggle('is-on', x === b));
  renderFindings();
}));
const search = $('#leak-search');
if (search) search.addEventListener('input', () => { ui.q = search.value; renderFindings(); });

const list = $('#leak-list');
if (list) list.addEventListener('click', (e) => {
  const r = e.target.closest('[data-resolve]'), o = e.target.closest('[data-reopen]');
  if (r) { store.resolve(r.dataset.resolve); sync.resolve(r.dataset.resolve); renderAll(); toast('Marked resolved'); }
  if (o) { store.reopen(o.dataset.reopen); renderAll(); toast('Reopened'); }
});
const resolveAll = $('#leak-resolve-all');
if (resolveAll) resolveAll.addEventListener('click', () => { const n = store.resolveAll(); renderAll(); toast(n ? `${n} marked resolved` : 'Nothing open'); });

/* generate */
const genBtn = $('#decoy-generate');
if (genBtn) genBtn.addEventListener('click', async () => {
  const label = ($('#decoy-label')?.value || '').trim();
  const planted = ($('#decoy-planted')?.value || '').trim();
  if (!label) return toast('Give the decoy a label first: it is how a hit is named');
  genBtn.disabled = true;
  try {
    const d = await generateDecoy({ label });
    store.addDecoy({ ...d, planted_in: planted });
    sync.addDecoy({ ...d, planted_in: planted });
    const out = $('#decoy-out');
    if (out) {
      out.hidden = false;
      $('#decoy-value').textContent = d.value;
      $('#decoy-facts').innerHTML = `
        <dt>Label</dt><dd>${esc(d.label)}</dd>
        <dt>Fingerprint</dt><dd class="t-mono">${esc(d.fp)}</dd>
        <dt>Planted in</dt><dd>${esc(planted || 'not recorded')}</dd>
        <dt>Created</dt><dd>${esc(when(d.created_at))}</dd>`;
    }
    $('#decoy-label').value = '';
    $('#decoy-planted').value = '';
    renderAll();
    toast('Decoy generated. Copy it now: the value is not stored.');
  } finally { genBtn.disabled = false; }
});

const copyBtn = $('#decoy-copy');
if (copyBtn) copyBtn.addEventListener('click', async () => {
  const v = $('#decoy-value')?.textContent || '';
  try { await navigator.clipboard.writeText(v); toast('Copied'); } catch { toast('Copy failed: select the value and copy it'); }
});

const decoyList = $('#decoy-list');
if (decoyList) decoyList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-retire]');
  if (!b) return;
  store.retireDecoy(b.dataset.retire);
  sync.retireDecoy(b.dataset.retire);
  renderAll();
  toast('Stopped watching. Past alerts stay.');
});

const alertList = $('#alert-list');
if (alertList) alertList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ack]');
  if (!b) return;
  store.ackAlert(b.dataset.ack);
  renderAll();
});

const exportBtn = $('#decoy-export');
if (exportBtn) exportBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(store.exportDecoys(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'decoys.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Saved decoys.json. Commit it as .github/secret-scan/decoys.json so the workflow can name a hit.');
});

const importInput = $('#leak-import');
if (importInput) importInput.addEventListener('change', async () => {
  const file = importInput.files && importInput.files[0];
  importInput.value = '';
  if (!file) return;
  try {
    const report = JSON.parse(await file.text());
    const r = store.importReport(report);
    renderAll();
    toast(`Imported ${r.total} finding${r.total === 1 ? '' : 's'} · ${r.added} new · ${r.alerts.length} decoy alert${r.alerts.length === 1 ? '' : 's'}`);
  } catch (e) {
    toast(e.message || 'That file is not a secret-scan report');
  }
});

const rulesHint = $('#leak-rules');
if (rulesHint) rulesHint.textContent = `${RULES.length} rules`;

renderAll();

/* ── review shots and demos ───────────────────────────────
   ?demo=leaks fills the scanner with a generated sample; ?demo=decoys generates a decoy and shows what a hit looks like.
   Both build their values at run time, so no fixture secret is in the repository. */
(function demo() {
  const view = new URLSearchParams(location.search).get('demo');
  if (view !== 'leaks' && view !== 'decoys') return;
  const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n))).map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');
  (async () => {
    if (view === 'leaks') {
      const text = [
        '# .env.production',
        `CF_API_TOKEN=${rand(40)}`,
        `GITHUB_TOKEN=ghp_${rand(36)}`,
        `DATABASE_URL=postgres://app:${rand(18)}@db.prod.internal:5432/app`,
        '-----BEGIN ' + 'RSA PRIVATE KEY-----',
        `stripe = sk_live_${rand(24)}`,
      ].join('\n');
      const t = $('#leak-text');
      if (t) t.value = text;
      await runScan(text, 'pasted text', 'paste');
    } else {
      const d = await generateDecoy({ label: 'billing canary' });
      store.addDecoy({ ...d, planted_in: 'acme-site/.env.staging' });
      await runScan(`STRIPE_KEY=${d.value}\nDEPLOY_TOKEN=${d.value}`, 'ci 4f2a91c', 'ci');
      const out = $('#decoy-out');
      if (out) {
        out.hidden = false;
        $('#decoy-value').textContent = d.value;
        $('#decoy-facts').innerHTML = `<dt>Label</dt><dd>${esc(d.label)}</dd><dt>Fingerprint</dt><dd class="t-mono">${esc(d.fp)}</dd><dt>Planted in</dt><dd>acme-site/.env.staging</dd><dt>Created</dt><dd>${esc(when(d.created_at))}</dd>`;
      }
    }
    renderAll();
    const btn = document.querySelector(`[data-surface="${view}"]`);
    if (btn) btn.click();
  })();
})();

/* ask the register for the record once the page is built */
pullRegister();
