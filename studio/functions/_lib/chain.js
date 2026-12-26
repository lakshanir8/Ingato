/* The hash chain. One row per event; each row commits to the row before it, so an edit to any row
   breaks every row after it, and the head hash is the whole history in one value.

   What this takes from Vault and OpenBao, and what it does not:
   - Their audit log is one self-contained JSON line per request; it is NOT chained. What they rely
     on instead is a keyed HMAC of sensitive values (so a value can be checked without being stored),
     several devices whose copies can be compared, and fail-closed writes. We keep the fail-closed
     write and the second copy (the anchor), and we keep the "digest, never the value" property.
   - Their file device has no rotation of its own: it re-opens on SIGHUP and hands rotation to
     logrotate. A chain breaks at a file boundary unless the next file says where the last one
     stopped, so an export records first_seq, last_seq, first_prev and the head hash, and verifyParts
     checks the seam. That is the property they get for free from independent lines, made explicit.
   - Re-enabling a Vault audit device at the same path mints a new salt, and every old entry becomes
     unverifiable. That is the failure this format guards against: the canonical string and the hash
     algorithm are named in the export, so a future change cannot silently orphan old rows. */
export const GENESIS = '0'.repeat(64);
export const LOG_FORMAT = 'ingato-log/1';
export const CANONICAL = 'prev|ts|event|fp|site|note';
export const HASH = 'sha256';

export async function hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function rowHash(prev, r) {
  return hex([prev, r.ts, r.event, r.fp, r.site, r.note].join('|'));
}

/* Verify a run of rows: sequence contiguous, prev linked, hash matching the content. A run that
   starts at seq 1 must start at genesis; any other run is trusted to start where it says and its
   seam is checked by verifyParts. */
export async function verifyRows(rows, opts = {}) {
  const n = rows.length;
  if (!n) return { ok: true, count: 0, first_seq: null, last_seq: null, head: opts.start || GENESIS };
  let prev = opts.start != null ? opts.start : (Number(rows[0].seq) === 1 ? GENESIS : rows[0].prev);
  let seq = Number(rows[0].seq);
  for (const r of rows) {
    if (Number(r.seq) !== seq) return { ok: false, count: n, brokenAt: Number(r.seq), reason: 'the sequence has a gap at row ' + r.seq };
    if (r.prev !== prev) return { ok: false, count: n, brokenAt: Number(r.seq), reason: 'row ' + r.seq + ' does not point at the row before it' };
    const h = await rowHash(prev, r);
    if (r.hash !== h) return { ok: false, count: n, brokenAt: Number(r.seq), reason: 'row ' + r.seq + ' does not hash to what it says' };
    prev = h;
    seq++;
  }
  return { ok: true, count: n, first_seq: Number(rows[0].seq), last_seq: Number(rows[rows.length - 1].seq), head: prev };
}

/* Verify an export that was rotated into several files. Each part must verify on its own and must
   continue exactly where the previous part stopped: same next seq, and a prev equal to the previous
   part's head hash. */
export async function verifyParts(parts) {
  if (!Array.isArray(parts) || !parts.length) return { ok: false, reason: 'no parts supplied' };
  const seams = [];
  let expectedPrev = null, expectedSeq = null, total = 0;
  for (let i = 0; i < parts.length; i++) {
    const rows = Array.isArray(parts[i]) ? parts[i] : parts[i] && parts[i].rows;
    if (!Array.isArray(rows) || !rows.length) return { ok: false, reason: 'part ' + (i + 1) + ' has no rows', seams };
    if (expectedPrev != null) {
      const first = rows[0];
      const ok = first.prev === expectedPrev && Number(first.seq) === expectedSeq;
      seams.push({ part: i + 1, ok, expected_seq: expectedSeq, got_seq: Number(first.seq) });
      if (!ok) return { ok: false, count: total, brokenAt: Number(first.seq), reason: 'part ' + (i + 1) + ' does not continue part ' + i, seams };
    }
    const v = await verifyRows(rows);
    if (!v.ok) return { ...v, part: i + 1, seams };
    total += v.count;
    expectedPrev = v.head;
    expectedSeq = v.last_seq + 1;
  }
  return { ok: true, count: total, parts: parts.length, seams, head: expectedPrev };
}

export function envelope(rows, meta = {}) {
  const last = rows.length ? rows[rows.length - 1] : null;
  return {
    format: LOG_FORMAT,
    service: 'ingato-studio',
    canonical: CANONICAL,
    hash: HASH,
    exported_at: new Date(meta.now == null ? Date.now() : meta.now).toISOString(),
    count: rows.length,
    first_seq: rows.length ? Number(rows[0].seq) : null,
    last_seq: last ? Number(last.seq) : null,
    first_prev: rows.length ? rows[0].prev : GENESIS,
    head: meta.head || (last ? { seq: Number(last.seq), hash: last.hash } : { seq: 0, hash: GENESIS }),
    rows,
  };
}
