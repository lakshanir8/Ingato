/* One hash, three callers: the studio in a browser, the Node tests and the CI scanner.
   crypto.subtle is in every browser the studio runs in and in Node 22, so there is no branch and
   no dependency. A fingerprint is sha256(value)[0:8] in lowercase hex: the same eight characters
   the register keeps, which is why a decoy can be watched without keeping its value. */

const enc = new TextEncoder();

export async function sha256Hex(value) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(String(value)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function fingerprint(value) {
  return (await sha256Hex(value)).slice(0, 8);
}

/* A candidate is the matched text with the quotes or whitespace a file wraps it in removed, so the
   same value in JSON, YAML and a .env line hashes to the same eight characters. Only quotes and
   whitespace are stripped: a trailing '=' or '/' is part of a base64 key, not punctuation. */
export function cleanCandidate(s) {
  return String(s ?? '').trim().replace(/^["'`]+/, '').replace(/["'`]+$/, '').trim();
}

export const FP_RE = /^[0-9a-f]{8}$/;
