/* The watch. A decoy proves a use only where something looks: every finding whose fingerprint is a
   watched decoy becomes an alert carrying the time, the place it was seen and the decoy's label.
   A decoy-shaped value that is not in the registry is an alert too, labelled as unknown, because a
   decoy from another install is still a decoy and still not a key anyone here planted. */

export function decoyIndex(decoys = []) {
  return new Map(decoys.filter(d => d && d.fp).map(d => [d.fp, d]));
}

export function alertsFor(findings = [], decoys = [], { where = 'unknown', at = Date.now() } = {}) {
  const byFp = decoyIndex(decoys);
  const out = [];
  for (const f of findings) {
    if (f.expected === true) continue;   /* a decoy found exactly where it was planted */
    const d = byFp.get(f.fp);
    if (!d && !f.decoy) continue;
    out.push({
      decoy_id: d ? d.id : null,
      decoy_label: d ? (d.label || 'unlabelled decoy') : 'unknown decoy',
      fp: f.fp,
      rule: f.rule,
      rule_name: f.ruleName || f.rule,
      where,
      line: f.line ?? null,
      ts: at,
      state: 'open',
    });
  }
  return out;
}

/* The line a person reads: what happened, when, where, and which decoy. */
export function describeAlert(a) {
  const when = new Date(a.ts).toLocaleString();
  return `${a.decoy_label} was seen in ${a.where} at ${when}${a.line ? ` (line ${a.line})` : ''}.`;
}
