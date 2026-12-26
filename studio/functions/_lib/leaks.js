/* Findings and decoys, in the register instead of the tab.
   Two tables, and the same rule the rest of the register keeps: a fingerprint and a place, never a value.
   A finding is (rule, fp, where); seen again in the same place it is one row with a count. A decoy is a
   fingerprint with a label; the value it was made from is never sent here and never stored. */

import { tablesPresent, indexesPresent } from './schema.js';

const T = {
  leaks: `CREATE TABLE IF NOT EXISTS pgk_leaks (
    id TEXT PRIMARY KEY, rule TEXT NOT NULL, fp TEXT NOT NULL, line INTEGER, place TEXT NOT NULL,
    source TEXT, severity TEXT, state TEXT NOT NULL, commit_ref TEXT,
    first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 1)`,
  decoys: `CREATE TABLE IF NOT EXISTS pgk_decoys (
    id TEXT PRIMARY KEY, fp TEXT NOT NULL, label TEXT, site TEXT, state TEXT NOT NULL,
    created INTEGER NOT NULL, retired INTEGER)`,
};

export async function initLeaks(db) {
  /* Same rule as the register: a read path must not spend writes checking that the schema it already
     has is still there. */
  if (await tablesPresent(db, ['pgk_leaks', 'pgk_decoys'])
      && await indexesPresent(db, ['pgk_leaks_open', 'pgk_decoys_fp'])) return;
  for (const s of Object.values(T)) await db.prepare(s).run();
  try { await db.prepare('CREATE UNIQUE INDEX pgk_leaks_open ON pgk_leaks (rule, fp, place, state)').run(); } catch { /* already there */ }
  try { await db.prepare('CREATE UNIQUE INDEX pgk_decoys_fp ON pgk_decoys (fp)').run(); } catch { /* already there */ }
}

const row = (r) => r || null;
const clean = (v, n = 200) => String(v == null ? '' : v).slice(0, n);
const FP = /^[0-9a-f]{8,64}$/i;

/* A finding carries no value, so the only thing worth refusing is a shape that looks like one. */
function findingOf(body) {
  const rule = clean(body.rule, 60), fp = clean(body.fp, 64), place = clean(body.place || body.where, 120);
  if (!rule) throw Object.assign(new Error('rule is required'), { status: 422 });
  if (!FP.test(fp)) throw Object.assign(new Error('fp must be a hex fingerprint'), { status: 422 });
  if (!place) throw Object.assign(new Error('place is required'), { status: 422 });
  const line = Number(body.line);
  return {
    rule, fp, place,
    line: Number.isFinite(line) && line > 0 ? Math.round(line) : null,
    source: clean(body.source || 'paste', 40),
    severity: clean(body.severity || '', 20),
    commit_ref: clean(body.commit || body.commit_ref || '', 64),
  };
}

export async function addFindings(db, now, body) {
  const list = Array.isArray(body.findings) ? body.findings.slice(0, 500) : [body];
  let added = 0, bumped = 0;
  for (const raw of list) {
    const f = findingOf(raw);
    const open = await db.prepare("SELECT id FROM pgk_leaks WHERE rule=? AND fp=? AND place=? AND state='open'")
      .bind(f.rule, f.fp, f.place).first();
    if (open) {
      await db.prepare('UPDATE pgk_leaks SET seen=seen+1, last_seen=? WHERE id=?').bind(now, open.id).run();
      bumped++;
      continue;
    }
    const id = 'lk-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    await db.prepare(`INSERT INTO pgk_leaks (id,rule,fp,line,place,source,severity,state,commit_ref,first_seen,last_seen,seen)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,1)`)
      .bind(id, f.rule, f.fp, f.line, f.place, f.source, f.severity, 'open', f.commit_ref, now, now).run();
    added++;
  }
  return { ok: true, added, bumped };
}

export async function listFindings(db, q = {}) {
  const state = clean(q.state || 'open', 12);
  const where = state === 'all' ? '' : ' WHERE state=?';
  const args = state === 'all' ? [] : [state];
  const rows = await db.prepare(`SELECT id,rule,fp,line,place,source,severity,state,commit_ref,first_seen,last_seen,seen FROM pgk_leaks${where} ORDER BY last_seen DESC LIMIT 500`)
    .bind(...args).all();
  return { ok: true, findings: (rows && rows.results) || [] };
}

export async function resolveFinding(db, now, body) {
  const id = clean(body.id, 40);
  if (!id) throw Object.assign(new Error('id is required'), { status: 422 });
  await db.prepare("UPDATE pgk_leaks SET state=?, last_seen=? WHERE id=?").bind(body.reopen ? 'open' : 'resolved', now, id).run();
  return { ok: true, id, state: body.reopen ? 'open' : 'resolved' };
}

export async function addDecoy(db, now, body) {
  const fp = clean(body.fp, 64), label = clean(body.label, 80), site = clean(body.site, 120);
  if (!FP.test(fp)) throw Object.assign(new Error('fp must be a hex fingerprint'), { status: 422 });
  const have = await db.prepare('SELECT id FROM pgk_decoys WHERE fp=?').bind(fp).first();
  if (have) return { ok: true, id: have.id, existing: true };
  const id = 'dc-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  await db.prepare('INSERT INTO pgk_decoys (id,fp,label,site,state,created) VALUES (?,?,?,?,?,?)')
    .bind(id, fp, label, site, 'planted', now).run();
  return { ok: true, id };
}

export async function listDecoys(db) {
  const rows = await db.prepare('SELECT id,fp,label,site,state,created,retired FROM pgk_decoys ORDER BY created DESC LIMIT 500').all();
  return { ok: true, decoys: (rows && rows.results) || [] };
}

export async function retireDecoy(db, now, body) {
  const id = clean(body.id, 40);
  if (!id) throw Object.assign(new Error('id is required'), { status: 422 });
  await db.prepare("UPDATE pgk_decoys SET state='retired', retired=? WHERE id=?").bind(now, id).run();
  return { ok: true, id, state: 'retired' };
}
