/* GitHub App installation tokens: the only GitHub credential an API can mint.
   create  POST   /app/installations/{installation_id}/access_tokens   (authenticated with a JWT signed by the App)
   verify  GET    /installation/repositories                            (authenticated with the token under test)
   Checked against docs.github.com/en/rest on 2026-12-18.

   Two limits are real and are reported rather than papered over:
   - A token lives one hour and cannot be listed, so there is no old token to look up and no overlap to manage.
     The old token dies on its own, which is what revoke() answers.
   - GitHub gives no way to revoke a token you are not holding, so a failed rotation leaves a token that expires
     within the hour. The runner says so in the log instead of pretending it deleted it. */
const API = 'https://api.github.com';

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = o => b64url(new TextEncoder().encode(JSON.stringify(o)));

function pemToDer(pem) {
  const body = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const raw = atob(body);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

export function githubProvider({ env, fetch = globalThis.fetch, now = () => Date.now() }) {
  const appId = String((env && env.GITHUB_APP_ID) || '').trim();
  const pem = String((env && env.GITHUB_APP_PRIVATE_KEY) || '').replace(/\\n/g, '\n').trim();
  if (!appId || !pem) throw new Error('GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY are both needed');

  let importing = null;
  const key = () => (importing = importing || crypto.subtle.importKey('pkcs8', pemToDer(pem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']));

  async function appJwt() {
    const at = Math.floor(now() / 1000);
    const head = b64urlJson({ alg: 'RS256', typ: 'JWT' });
    const claims = b64urlJson({ iat: at - 60, exp: at + 540, iss: appId });
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await key(), new TextEncoder().encode(head + '.' + claims)));
    return head + '.' + claims + '.' + b64url(sig);
  }

  const headers = (authorization, accept = 'application/vnd.github+json') => ({ authorization: 'Bearer ' + authorization, accept, 'x-github-api-version': '2022-11-28', 'content-type': 'application/json' });

  return {
    id: 'github',
    needsLookup: false, /* GitHub cannot list installation tokens, so there is nothing to look up */
    nameFor: () => null,

    async find() { return null; },

    async mint(target, { site }) {
      const res = await fetch(API + '/app/installations/' + target.installationId + '/access_tokens', { method: 'POST', headers: headers(await appJwt()), body: JSON.stringify({}) });
      let json = null;
      try { json = await res.json(); } catch { /* failure below */ }
      if (!res.ok || !json || !json.token) throw new Error('github: could not mint an installation token for ' + site + ': ' + ((json && json.message) || 'HTTP ' + res.status));
      return { value: json.token, id: null, name: null, expires_at: json.expires_at || null };
    },

    async verify(target, value) {
      const res = await fetch(API + '/installation/repositories?per_page=1', { headers: headers(value) });
      return { ok: res.ok, detail: res.ok ? 'installation token accepted' : 'HTTP ' + res.status };
    },

    async remove() { return { removed: false, reason: 'expires-on-its-own' }; },

    async revoke() { return { revoked: false, reason: 'expires-on-its-own' }; },

    async listOwn() { return []; },
  };
}
