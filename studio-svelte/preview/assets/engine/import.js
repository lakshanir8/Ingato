/* Import: fill a register that has nothing in it.

   Two file shapes go in, one preview comes out, and nothing is written until the preview has been
   read and accepted:

     const report = preview(csvOrJsonText, { existing: register.keys, now });
     if (report.ok) await commit(report, { has, add });

   What this module will not do: store a key value. A file with a column named value, secret, token,
   key or password is refused whole, with the column named, because the register keeps fingerprints
   and nothing else. A 64-character digest is accepted on the way in and only its first 8 characters
   are kept or shown. Duplicates are found by fingerprint, against the register and inside the file. */

import { fp8 } from './hash.js';

export const IMPORT_LIMITS = { rows: 5000, label: 120, site: 120, note: 500 };

export const FIELDS = {
  site: ['site', 'domain', 'host', 'website'],
  label: ['label', 'name', 'title', 'key'],
  rotate_by: ['rotate_by', 'rotate-by', 'rotateby', 'rotates', 'rotate', 'expires', 'expiry', 'expires_on', 'due'],
  fingerprint: ['fingerprint', 'fp', 'digest', 'sha256'],
  note: ['note', 'notes', 'comment'],
};

/* Columns that must never appear: their presence means the file was exported from a secret store. */
export const SECRET_COLUMNS = ['value', 'secret', 'token', 'key_value', 'apikey', 'api_key', 'password', 'plaintext', 'secret_value'];

export function detectFormat(text, hint) {
  if (hint === 'json' || hint === 'csv') return hint;
  const t = String(text || '').trim();
  if (t.startsWith('[') || t.startsWith('{')) return 'json';
  return 'csv';
}

/* ── CSV ──────────────────────────────────────────────────── */

/* RFC 4180: quoted fields, doubled quotes inside them, CRLF or LF, a BOM tolerated. A stray quote
   does not throw: it becomes an error row, because a half-parsed file is worse than a refused one. */
export function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', inQuotes = false, quotedField = false, line = 1;
  const push = () => { row.push(quotedField ? field : field.trim()); field = ''; quotedField = false; };
  const endRow = () => { push(); rows.push({ line, cells: row }); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else { field += c; if (c === '\n') line++; }
      continue;
    }
    if (c === '"' && field.trim() === '') { inQuotes = true; quotedField = true; field = ''; continue; }
    if (c === ',') { push(); continue; }
    if (c === '\r') continue;
    if (c === '\n') { endRow(); line++; continue; }
    field += c;
  }
  if (field !== '' || row.length) endRow();
  return rows.filter(r => r.cells.some(c => c !== ''));
}

/* ── JSON ─────────────────────────────────────────────────── */

export function parseJson(text) {
  const data = JSON.parse(String(text || ''));
  const list = Array.isArray(data) ? data
    : Array.isArray(data?.keys) ? data.keys
    : Array.isArray(data?.register?.keys) ? data.register.keys
    : Array.isArray(data?.rows) ? data.rows
    : null;
  if (!list) throw new Error('the JSON has no list of keys');
  return list.map((item, i) => ({ line: i + 1, data: item }));
}

/* ── records ──────────────────────────────────────────────── */

function aliasMap(headers) {
  const map = {};
  headers.forEach((h, i) => {
    const k = String(h || '').trim().toLowerCase();
    for (const [field, names] of Object.entries(FIELDS)) if (names.includes(k) && map[field] == null) map[field] = i;
  });
  return map;
}

export function recordsFrom(text, { format, now = Date.now() } = {}) {
  const fmt = detectFormat(text, format);
  if (fmt === 'json') return { format: fmt, records: parseJson(text), secretColumns: [] };

  const rows = parseCsv(text);
  if (!rows.length) return { format: fmt, records: [], secretColumns: [] };
  const header = rows[0].cells.map(c => String(c || '').trim());
  const lower = header.map(h => h.toLowerCase());
  const secretColumns = header.filter((h, i) => SECRET_COLUMNS.includes(lower[i]));
  const map = aliasMap(header);
  const records = rows.slice(1).map(r => {
    const data = {};
    for (const [field, idx] of Object.entries(map)) data[field] = r.cells[idx];
    return { line: r.line, data, cells: r.cells };
  });
  const known = new Set(Object.values(map));
  const ignoredColumns = header.filter((_, i) => !known.has(i));
  return { format: fmt, records, secretColumns, ignoredColumns, header };
}

/* ── one row ──────────────────────────────────────────────── */

const HEX = /^[0-9a-f]+$/i;

export function parseRotateBy(input, { now = Date.now() } = {}) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, message: 'no rotate-by date', fix: 'add rotate_by as YYYY-MM-DD, or a number of milliseconds' };
  if (/^\d{10,14}$/.test(raw)) return { ok: true, value: Number(raw) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const ms = Date.parse(raw + 'T00:00:00Z');
    if (!Number.isFinite(ms)) return { ok: false, message: `${raw} is not a real date`, fix: 'use a real calendar date as YYYY-MM-DD' };
    /* A date is the day the key must be gone by, so it stops at the end of that day UTC. */
    return { ok: true, value: ms + 864e5 - 1 };
  }
  const ms = Date.parse(raw);
  if (Number.isFinite(ms)) return { ok: true, value: ms };
  return { ok: false, message: `cannot read "${raw}" as a date`, fix: 'write it as YYYY-MM-DD, like 2027-03-01' };
}

export function normaliseRecord(record, { line, now = Date.now(), policy = { maxAgeDays: 90 } } = {}) {
  const data = record || {};
  const out = { line, site: '', label: '', rotate_by: 0, fp: '', note: '' };

  for (const k of Object.keys(data)) {
    if (SECRET_COLUMNS.includes(String(k).toLowerCase())) {
      return { ok: false, error: { line, field: k, message: `the row has a "${k}" column`, fix: 'remove it: Ingato keeps the fingerprint, never the value' } };
    }
  }

  out.site = String(data.site ?? '').trim().slice(0, IMPORT_LIMITS.site);
  if (!out.site) return { ok: false, error: { line, field: 'site', message: 'no site', fix: 'add the site the key belongs to, like app.example.com' } };

  out.label = String(data.label ?? '').trim().slice(0, IMPORT_LIMITS.label);
  if (!out.label) return { ok: false, error: { line, field: 'label', message: 'no label', fix: 'add a label you will recognise, like "Pages deploy token"' } };

  const fpRaw = String(data.fingerprint ?? data.fp ?? '').trim().toLowerCase();
  if (!fpRaw) return { ok: false, error: { line, field: 'fingerprint', message: 'no fingerprint', fix: 'add the 8-character fingerprint (sha256 of the value, first 8 hex characters)' } };
  if (!HEX.test(fpRaw)) return { ok: false, error: { line, field: 'fingerprint', message: `"${fpRaw.slice(0, 12)}" is not hexadecimal`, fix: 'a fingerprint is hex: 0-9 and a-f only' } };
  if (fpRaw.length !== 8 && fpRaw.length !== 64) return { ok: false, error: { line, field: 'fingerprint', message: `a fingerprint is 8 characters, this is ${fpRaw.length}`, fix: 'use the first 8 characters of the sha256, or the whole 64 and it is shortened' } };
  out.fp = fpRaw.slice(0, 8);
  out.truncated = fpRaw.length === 64;

  const rb = parseRotateBy(data.rotate_by, { now });
  if (!rb.ok) return { ok: false, error: { line, field: 'rotate_by', message: rb.message, fix: rb.fix } };
  out.rotate_by = rb.value;
  if (out.rotate_by <= now) return { ok: false, error: { line, field: 'rotate_by', message: 'that date has already passed', fix: 'rotate the key first, or give the date it will be rotated by' } };
  const max = now + policy.maxAgeDays * 864e5;
  if (out.rotate_by > max) return { ok: false, error: { line, field: 'rotate_by', message: `that is more than ${policy.maxAgeDays} days away`, fix: `use a date before ${new Date(max).toISOString().slice(0, 10)}; the register refuses anything older than ${policy.maxAgeDays} days` } };

  out.note = String(data.note ?? '').trim().slice(0, IMPORT_LIMITS.note);
  return { ok: true, candidate: out };
}

/* ── preview ──────────────────────────────────────────────── */

/* Reads the file and says exactly what would happen, with no writes. The shape is what the page
   renders: create, duplicate, error, each with the line it came from and, for an error, the fix. */
export function preview(text, { format, existing = [], now = Date.now(), policy = { maxAgeDays: 90 } } = {}) {
  const report = { ok: false, format: detectFormat(text, format), counts: { rows: 0, create: 0, duplicate: 0, error: 0 }, create: [], duplicates: [], errors: [], warnings: [], refused: null };

  let parsed;
  try { parsed = recordsFrom(text, { format: report.format, now }); }
  catch (err) {
    report.refused = { reason: 'unreadable', message: String(err && err.message || err), fix: report.format === 'json' ? 'the file must be a JSON array of objects, or {"keys":[...]}' : 'the file must be CSV with a header row' };
    return report;
  }
  report.format = parsed.format;

  if (parsed.secretColumns && parsed.secretColumns.length) {
    report.refused = {
      reason: 'secret column',
      message: `the file has a column named ${parsed.secretColumns.map(c => `"${c}"`).join(', ')}`,
      fix: 'remove that column and re-export: Ingato keeps the fingerprint only, so a file carrying values is refused whole',
    };
    return report;
  }
  if (parsed.records.length > IMPORT_LIMITS.rows) {
    report.refused = { reason: 'too many rows', message: `${parsed.records.length} rows is over the ${IMPORT_LIMITS.rows} row limit`, fix: 'split the file and import it in parts' };
    return report;
  }
  report.warnings = (parsed.ignoredColumns || []).map(c => ({ field: c, message: `column "${c}" is not used by the register and is ignored` }));
  report.counts.rows = parsed.records.length;

  const byFp = new Map();
  for (const k of existing) {
    const fp = String(k?.fp || '').toLowerCase();
    if (fp) byFp.set(fp, k);
  }
  const seen = new Map();

  for (const rec of parsed.records) {
    const res = normaliseRecord(rec.data, { line: rec.line, now, policy });
    if (!res.ok) { report.errors.push(res.error); continue; }
    const c = res.candidate;
    const hit = byFp.get(c.fp);
    if (hit) {
      report.duplicates.push({ line: c.line, fp: c.fp, label: c.label, site: c.site, reason: 'already in the register', existing: { label: hit.label || '', site: hit.site || '' } });
      continue;
    }
    if (seen.has(c.fp)) {
      report.duplicates.push({ line: c.line, fp: c.fp, label: c.label, site: c.site, reason: `repeats line ${seen.get(c.fp)} in this file` });
      continue;
    }
    seen.set(c.fp, c.line);
    report.create.push({ line: c.line, site: c.site, label: c.label, rotate_by: c.rotate_by, fp: c.fp, note: c.note, truncated: !!c.truncated });
  }

  report.counts.create = report.create.length;
  report.counts.duplicate = report.duplicates.length;
  report.counts.error = report.errors.length;
  report.ok = report.errors.length === 0 && report.create.length > 0;
  return report;
}

/* ── commit ───────────────────────────────────────────────── */

/* Writes only what the preview listed as create, and re-checks each fingerprint against the
   register at the moment of writing, so a key added in another tab between preview and commit is
   skipped rather than doubled. `add` is the only writer and receives no value, ever. */
export async function commit(report, { has = async () => false, add = async () => ({ ok: true }) } = {}) {
  const out = { created: [], skipped: [], failed: [] };
  if (!report || !report.ok) { out.failed.push({ line: 0, fp: '', error: 'nothing to commit: the preview has errors or nothing to create' }); return out; }
  for (const row of report.create) {
    try {
      if (await has(row.fp)) { out.skipped.push({ ...row, reason: 'already in the register' }); continue; }
      const res = await add({ site: row.site, label: row.label, rotate_by: row.rotate_by, fp: row.fp, note: row.note });
      if (res && res.ok === false) out.failed.push({ line: row.line, fp: row.fp, error: res.error || 'refused by the register' });
      else out.created.push({ line: row.line, fp: row.fp, label: row.label });
    } catch (err) {
      out.failed.push({ line: row.line, fp: row.fp, error: String(err && err.message || err) });
    }
  }
  return out;
}

/* The template the page offers when the file is empty or wrong: two rows, one per shape. */
export const CSV_TEMPLATE = 'site,label,rotate_by,fingerprint\napp.example.com,Pages deploy token,2027-01-31,3f9a1c2d\napi.example.com,Worker secret,2027-02-15,7b2e4d10\n';
export const JSON_TEMPLATE = JSON.stringify([{ site: 'app.example.com', label: 'Pages deploy token', rotate_by: '2027-01-31', fingerprint: '3f9a1c2d' }], null, 2);
