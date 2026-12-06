/* TOTP (RFC 6238) and single-use recovery codes, with node:crypto only. */
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const b32encode = buf => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
export const b32decode = s => { let bits = ''; for (const c of s.replace(/[\s=-]/g, '').toUpperCase()) { const v = A.indexOf(c); if (v < 0) throw new Error('bad base32'); bits += v.toString(2).padStart(5, '0'); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
export function hotp(key, counter, digits = 6) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(counter)); const h = createHmac('sha1', key).update(c).digest(), o = h[19] & 15;
  return String(((h[o] & 0x7f) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 10 ** digits).padStart(digits, '0');
}
export const totp = (key, now = Date.now(), step = 30) => hotp(key, Math.floor(now / 1000 / step));
/* Accepts the current code and one step either side (clock drift). Returns the matched step or null. A step can be used once: pass lastStep. */
export function verifyTotp(key, code, now = Date.now(), lastStep = -1, step = 30) {
  if (!/^\d{6}$/.test(String(code || ''))) return null; const cur = Math.floor(now / 1000 / step); let hit = null;
  for (const d of [-1, 0, 1]) { const s = cur + d, ok = timingSafeEqual(Buffer.from(hotp(key, s)), Buffer.from(code)); if (ok && s > lastStep) hit = s; }
  return hit;
}
const norm = c => String(c || '').toLowerCase().replace(/[^a-z0-9]/g, ''), h256 = c => createHash('sha256').update(norm(c)).digest('hex');
export function newRecoveryCodes(n = 8) { return Array.from({ length: n }, () => { const r = randomBytes(5).toString('hex'); return r.slice(0, 5) + '-' + r.slice(5); }); }
export const writeRecoveryFile = (file, codes) => writeFileSync(file, codes.map(h256).join('\n') + '\n', { mode: 0o600 });
/* Returns true and removes the code from the file when it matches. */
export function useRecoveryCode(file, code) {
  if (!file || !existsSync(file) || norm(code).length < 8) return false; const hs = readFileSync(file, 'utf8').split('\n').filter(Boolean), h = h256(code), i = hs.indexOf(h);
  if (i < 0) return false; hs.splice(i, 1); writeFileSync(file, hs.join('\n') + (hs.length ? '\n' : ''), { mode: 0o600 }); return true;
}
export const newSecret = () => b32encode(randomBytes(20));
