/* The only way the runner talks to Ingato. It sends fingerprints, dates and its rotation token. No key value, no
   provider credential, ever. The token opens four paths on the register and nothing else. */

export function createIngato({ baseUrl, token, fetch = globalThis.fetch }) {
  const call = async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(baseUrl + path, {
      method,
      headers: { authorization: 'Bearer ' + token, accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* a non-JSON answer is kept as text */ }
    return { status: res.status, ok: res.ok, body: json, text: text.slice(0, 300) };
  };
  return {
    baseUrl,
    schedule: () => call('/api/runner/schedule'),
    rotate: ({ fp, newFp, overlapHours, note }) => call('/api/runner/rotate', { method: 'POST', body: { fp, new_fp: newFp, overlap_hours: overlapHours, note } }),
    ping: fp => call('/api/runner/ping', { method: 'POST', body: { fp } }),
    revoke: fp => call('/api/runner/revoke', { method: 'POST', body: { fp, overlap_hours: 0 } }),
  };
}

const message = res => String((res && res.body && res.body.error) || '');

/* A retry of a rotate that already landed answers 409 "Fingerprint already registered". That is done, not a failure. */
export const alreadyOnFile = res => !!res && res.status === 409 && /already registered/i.test(message(res));
export const alreadyRevoked = res => !!res && res.status === 409 && /already revoked/i.test(message(res));
