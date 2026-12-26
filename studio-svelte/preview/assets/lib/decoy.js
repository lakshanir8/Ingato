/* Decoy keys. A decoy is a value that is never valid anywhere, because no system issues it and the
   namespace it lives in is reserved for this product. Its only job is to be used: if it ever turns up
   in a scan, someone copied it out of where it was planted.
   The value is shown once, like a real key. Ingato keeps the fingerprint and never the value, so a
   decoy can be watched with exactly the same eight characters a real key is watched with. */

import { fingerprint, sha256Hex } from './fingerprint.js';

export const DECOY_VERSION = 'ingato-decoy-v1';
export const DECOY_PREFIX = 'ingato_dcy_';
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
export const DECOY_RE = /^ingato_dcy_([a-z2-7]{32})\.([a-z2-7]{4})$/;

/* RFC 4648 base32, lowercase, no padding: 32 characters from 20 random bytes. */
export function base32(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

async function checkOf(payload) {
  return base32(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${DECOY_VERSION}|${payload}`))).slice(0, 3)).slice(0, 4);
}

/* Why this can never be a working key anywhere:
   - the prefix `ingato_dcy_` is this product's own namespace, and no provider, SDK or gateway
     accepts it, so the value cannot authenticate to anything even by accident;
   - the four characters after the dot are a checksum over the payload, so the scanner can tell an
     Ingato decoy from a random string that happens to start the same way;
   - the payload is 100 bits from the platform CSPRNG, so two decoys never collide.
   The trade-off is stated in the README: a decoy is recognisable to someone who reads it, and that
   is the price of guaranteeing it is inert. */
export async function generateDecoy({ label = '', kind = 'generic', now = Date.now(), bytes = 20 } = {}) {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  const payload = base32(raw).slice(0, 32);
  const check = await checkOf(payload);
  const value = `${DECOY_PREFIX}${payload}.${check}`;
  const fp = await fingerprint(value);
  return { id: `d-${fp}`, value, fp, payload, check, label, kind, created_at: now, version: DECOY_VERSION };
}

export async function verifyDecoy(value) {
  const m = DECOY_RE.exec(String(value ?? '').trim());
  if (!m) return { ok: false, reason: 'not an Ingato decoy shape' };
  const check = await checkOf(m[1]);
  if (check !== m[2]) return { ok: false, reason: 'checksum does not match' };
  return { ok: true, payload: m[1] };
}

export function isDecoyShape(value) {
  return DECOY_RE.test(String(value ?? '').trim());
}

/* What the store is allowed to keep: everything except the value. */
export function publicDecoy(d) {
  if (!d) return null;
  const { value, ...rest } = d;
  return rest;
}

export async function fingerprintOfDecoyValue(value) {
  return fingerprint(String(value ?? '').trim());
}
