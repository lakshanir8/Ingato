/* Import, on the page.

   Paste a file or choose one, preview it, then create. The preview runs on the deployment when it
   is there and in this browser when it is not; both use the same engine, so the preview and the
   write agree. The scan is deployment-only: a browser cannot reach api.cloudflare.com, and the
   endpoint is the only thing that should hold the pasted token. */

import { preview, commit, CSV_TEMPLATE } from './engine/import.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => (window.IngatoApp?.esc ? window.IngatoApp.esc(s) : String(s ?? ''));
const policy = () => window.IngatoApp?.policy?.maxAgeDays ? window.IngatoApp.policy : { maxAgeDays: 90 };

const I = { text: '', format: 'auto', report: null, mode: 'local', scan: null };

const state = () => $('#import-state');

function setState(text, stale) { const s = state(); if (s) { s.textContent = text; s.dataset.stale = stale ? '1' : '0'; } }

function chosenFormat() { return I.format === 'auto' ? undefined : I.format; }

async function doPreview() {
  const text = $('#import-text').value;
  I.text = text;
  if (!text.trim()) { setState('nothing loaded', true); return; }
  $('#import-preview-card').hidden = false;
  $('#import-commit-result').hidden = true;

  let report = null, mode = 'local';
  try {
    const r = await fetch('/api/import/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, format: chosenFormat() }) });
    if (r.ok) { const j = await r.json(); report = j.report; mode = 'api'; }
  } catch {}
  if (!report) {
    report = preview(text, { format: chosenFormat(), existing: window.IngatoApp?.keys || [], now: Date.now(), policy: policy() });
    mode = 'local';
  }
  I.report = report; I.mode = mode;
  render(report, mode);
}

function render(report, mode) {
  const c = report.counts || { rows: 0, create: 0, duplicate: 0, error: 0 };
  setState(`${c.create} to create · ${c.duplicate} already there · ${c.error} to fix`, !report.ok);
  $('#import-summary').textContent = `${c.rows} row${c.rows === 1 ? '' : 's'} · ${report.format || 'auto'}${mode === 'local' ? ' · checked in this browser' : ''}`;

  const verdict = $('#import-verdict');
  if (report.refused) {
    verdict.textContent = `${report.refused.message}. ${report.refused.fix}`;
    verdict.dataset.kind = 'warn';
  } else if (!c.rows) {
    verdict.textContent = 'That file has no rows yet. A header row and at least one key row is what it needs.';
    verdict.dataset.kind = 'info';
  } else if (c.error) {
    verdict.textContent = `Nothing is written while ${c.error === 1 ? 'one row needs' : `${c.error} rows need`} fixing. Each line below says what is wrong and what to change.`;
    verdict.dataset.kind = 'warn';
  } else {
    verdict.textContent = `Ready: ${c.create} key${c.create === 1 ? '' : 's'} would be created${c.duplicate ? `, ${c.duplicate} skipped as already there` : ''}. Nothing has been written yet.`;
    verdict.dataset.kind = 'ok';
  }

  table('#import-create', 'Will be created', ['Site', 'Label', 'Rotate by', 'Fingerprint'], report.create.map(r => [r.site, r.label, new Date(r.rotate_by).toISOString().slice(0, 10), r.fp]));
  table('#import-dupes', 'Already there', ['Line', 'Fingerprint', 'Why'], report.duplicates.map(r => [r.line, r.fp, `${r.reason}${r.existing?.label ? ` (${r.existing.label})` : ''}`]));
  table('#import-errors', 'Needs fixing', ['Line', 'Field', 'What is wrong', 'Fix'], report.errors.map(r => [r.line, r.field, r.message, r.fix]));

  const btn = $('#btn-import-commit');
  btn.disabled = !report.ok;
  btn.textContent = report.ok ? `Create ${c.create} key${c.create === 1 ? '' : 's'}` : 'Create';
}

function table(sel, title, headers, rows) {
  const t = $(sel); if (!t) return;
  if (!rows.length) { t.hidden = true; t.innerHTML = ''; return; }
  t.hidden = false;
  const cols = `cols-${headers.length}`;
  t.innerHTML = `<div class="trow head ${cols}">${headers.map(h => `<span>${esc(h)}</span>`).join('')}</div>`;
  for (const row of rows) {
    const d = document.createElement('div');
    d.className = `trow ${cols}`;
    d.innerHTML = row.map((cell, i) => `<span class="${i === 0 && typeof cell === 'number' ? 'mono' : ''}">${esc(cell)}</span>`).join('');
    t.append(d);
  }
}

async function doCommit() {
  if (!I.report || !I.report.ok) return;
  const btn = $('#btn-import-commit');
  btn.disabled = true;
  const out = $('#import-commit-result');
  out.hidden = false;
  out.textContent = 'Writing…';

  if (I.mode === 'api') {
    const r = await fetch('/api/import/commit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: I.text, format: chosenFormat() }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { out.textContent = j.error || `the register refused (${r.status})`; btn.disabled = false; return; }
    out.textContent = `${j.created.length} created${j.skipped.length ? `, ${j.skipped.length} skipped` : ''}${j.failed.length ? `, ${j.failed.length} failed: ${j.failed[0].error}` : ''}.`;
  } else {
    const app = window.IngatoApp;
    const known = new Set((app?.keys || []).map(k => String(k.fp).toLowerCase()));
    const res = await commit(I.report, {
      has: async fp => known.has(fp),
      add: async rec => { const r = await app.register({ site: rec.site, label: rec.label, rotate_by: rec.rotate_by, fp: rec.fp, note: rec.note }); known.add(rec.fp); return { ok: r?.ok !== false, error: r?.error }; },
    });
    await app?.refresh?.();
    out.textContent = `${res.created.length} created${res.skipped.length ? `, ${res.skipped.length} skipped` : ''}${res.failed.length ? `, ${res.failed.length} failed: ${res.failed[0].error}` : ''}${I.mode === 'local' ? ' in this browser\u2019s copy of the register' : ''}.`;
  }
  btn.disabled = true;
  btn.textContent = 'Created';
  await doPreview();
}

async function doScan() {
  const account = $('#scan-account').value.trim();
  const token = $('#scan-token').value.trim();
  const out = $('#scan-result');
  out.hidden = false;
  out.textContent = 'Reading the token list…';
  $('#btn-scan-add').hidden = true;
  try {
    const r = await fetch('/api/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account_id: account, token }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) { out.textContent = `${j.error || `the scan was refused (${r.status})`}${j.fix ? ` — ${j.fix}` : ''}`; return; }
    I.scan = j;
    out.textContent = `${j.total} token${j.total === 1 ? '' : 's'} · ${j.fresh} not in the register${j.known ? `, ${j.known} already there` : ''}${j.warnings?.length ? ` · ${j.warnings[0].message}` : ''}`;
    table('#scan-table', 'Tokens', ['Label', 'Expires', 'Rotate by', 'Fingerprint'], j.rows.map(r => [r.label, r.expires_on ? new Date(r.expires_on).toISOString().slice(0, 10) : 'never', new Date(r.rotate_by).toISOString().slice(0, 10), r.fingerprint]));
    const btn = $('#btn-scan-add');
    btn.hidden = j.fresh === 0;
    btn.textContent = `Add ${j.fresh} to the register`;
  } catch (err) {
    out.textContent = 'The scan needs the deployment: a page cannot reach api.cloudflare.com.';
  } finally {
    $('#scan-token').value = '';
  }
}

function addScanned() {
  const fresh = (I.scan?.rows || []).filter(r => !r.known);
  if (!fresh.length) return;
  const rows = fresh.map(r => ({ site: r.site, label: r.label, rotate_by: new Date(r.rotate_by).toISOString(), fingerprint: r.fingerprint, note: r.note }));
  $('#import-text').value = JSON.stringify(rows, null, 2);
  I.format = 'json';
  for (const b of document.querySelectorAll('#import-format button')) b.classList.toggle('is-on', b.dataset.format === 'json');
  $('#surface-import').scrollIntoView({ block: 'start' });
  doPreview();
}

function wire() {
  $('#btn-import-preview')?.addEventListener('click', doPreview);
  $('#btn-import-commit')?.addEventListener('click', doCommit);
  $('#btn-import-template')?.addEventListener('click', () => { $('#import-text').value = CSV_TEMPLATE; $('#import-file-name').textContent = 'template'; doPreview(); });
  $('#import-file')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) { setState('that file is over 2 MB', true); return; }
    $('#import-text').value = await f.text();
    $('#import-file-name').textContent = `${f.name} · ${(f.size / 1024).toFixed(0)} KB`;
    doPreview();
  });
  for (const b of document.querySelectorAll('#import-format button')) {
    b.addEventListener('click', () => {
      I.format = b.dataset.format;
      for (const x of document.querySelectorAll('#import-format button')) x.classList.toggle('is-on', x === b);
    });
  }
  $('#btn-scan')?.addEventListener('click', doScan);
  $('#btn-scan-add')?.addEventListener('click', addScanned);
  $('#scan-token-clear')?.addEventListener('click', () => { $('#scan-token').value = ''; });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
else wire();
