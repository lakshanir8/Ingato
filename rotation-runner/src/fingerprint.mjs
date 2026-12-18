/* Ingato's only currency: sha256(value)[0:8], eight lowercase hex characters. The value is hashed in memory and
   never written anywhere. Short input is refused so a mis-wired field cannot fingerprint something that is not a key. */
const encoder = new TextEncoder();

export async function fingerprint(value) {
  if (typeof value !== 'string' || value.length < 20) throw new Error('refusing to fingerprint a value shorter than 20 characters');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
}
