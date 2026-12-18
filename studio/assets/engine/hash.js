/* One hash, in one place.

   sha256(text) as lowercase hex, and its first 8 characters, which is what the register keeps.
   WebCrypto is in the browser and in Node 22 as `globalThis.crypto.subtle`, so the same function
   runs in the page, in a Pages Function and under `node --test` with no dependency. */

const enc = new TextEncoder();

export async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(String(text)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function fp8(text) {
  return (await sha256Hex(text)).slice(0, 8);
}
