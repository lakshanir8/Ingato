/* Ingato scanner. Finds key-like strings in text and reports ONLY the rule, the line number and the 8-hex fingerprint.
   The matched value is never returned, logged or sent anywhere. It runs in the browser and in scripts/scan.mjs, on your machine,
   so the server never receives a key. Fingerprint = first 8 hex characters of SHA-256 over the UTF-8 bytes of the value. */
export async function fingerprint(value) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return [...new Uint8Array(d)].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
}
const entropy = s => { const f = {}; for (const c of s) f[c] = (f[c] || 0) + 1; return -Object.values(f).reduce((a, n) => a + (n / s.length) * Math.log2(n / s.length), 0); };
/* Each rule: name, pattern, optional group (index of the secret part), optional minimum entropy to cut false hits.
   Rule shapes follow the same ideas as gitleaks (MIT licence, github.com/gitleaks/gitleaks) and detect-secrets (Apache-2.0);
   every pattern here is written for Ingato, no code is copied from those projects. No trufflehog material (AGPL). */
export const RULES = [
  { name: 'aws-access-key-id', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: 'aws-secret-access-key', re: /\baws[_-]?(?:secret[_-]?)?(?:access[_-]?)?key[^\n"']{0,12}?["']([0-9A-Za-z/+]{40})["']/gi, group: 1 },
  { name: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g },
  { name: 'github-fine-grained-pat', re: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { name: 'gitlab-pat', re: /\bglpat-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'stripe-live-key', re: /\b[sr]k_live_[0-9a-zA-Z]{20,}\b/g },
  { name: 'slack-token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { name: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: 'gcp-service-account', re: /"type"\s*:\s*"service_account"/g },
  { name: 'openai-style-api-key', re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g, minEntropy: 3.5 },
  { name: 'npm-access-token', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { name: 'sendgrid-api-key', re: /\bSG\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: 'twilio-api-key', re: /\bSK[0-9a-fA-F]{32}\b/g },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { name: 'private-key-block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY(?: BLOCK)?-----/g },
  { name: 'database-url-with-password', re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:/@]+:[^\s/@]{8,}@[^\s]+/g },
  { name: 'bearer-token', re: /\bBearer\s+([A-Za-z0-9_\-.~+/]{20,}={0,2})\b/g, group: 1, minEntropy: 3.5 },
  { name: 'assigned-secret', re: /\b(?:api[_-]?key|secret|token|passwd|password|auth)[\w-]*\s*[:=]\s*["']([A-Za-z0-9_\-+/=.]{20,})["']/gi, group: 1, minEntropy: 3.5 },
];
/* Returns [{ rule, line, fp }]. A line containing "ingato:ignore" is skipped. Findings are de-duplicated per rule, line and fingerprint. */
export async function scanText(text) {
  const out = [], seen = new Set(), lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]; if (ln.length > 4000 || ln.includes('ingato:ignore')) continue;
    for (const r of RULES) {
      r.re.lastIndex = 0; let m;
      while ((m = r.re.exec(ln))) {
        const v = r.group ? m[r.group] : m[0];
        if (r.minEntropy && entropy(v) < r.minEntropy) continue;
        const fp = await fingerprint(v), id = r.name + ':' + (i + 1) + ':' + fp;
        if (!seen.has(id)) { seen.add(id); out.push({ rule: r.name, line: i + 1, fp }); }
      }
    }
  }
  return out;
}
