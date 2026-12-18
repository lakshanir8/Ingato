/* Ingato scanner. Finds key-like strings in text and reports ONLY the rule, the line number and the 8-hex fingerprint.
   The matched value is never returned, logged or sent anywhere. It runs in the browser (the studio's paste box and file
   picker) and in scripts/scan.mjs on your machine, so a server never receives a key.
   Fingerprint = first 8 hex characters of SHA-256 over the UTF-8 bytes of the value: the same eight characters the
   register keeps, which is why a decoy can be watched without keeping its value.

   Brought across from lib/scan.js on the console branch, rule names, `ingato:ignore` line skip and the `{ rule, line, fp }`
   finding kept as they were. Extended here with: severity and a display name per rule, decoy matching, an allow list, a size
   cap, and the rules the console set was missing (Cloudflare, Stripe webhook, Slack webhook, Shopify, Discord, Telegram,
   DigitalOcean, Hugging Face, and the Ingato decoy namespace). No code is copied from gitleaks (MIT) or detect-secrets
   (Apache-2.0); the rule shapes follow the same ideas. No trufflehog material (AGPL). */

export async function fingerprint(value) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return [...new Uint8Array(d)].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
}
export const entropy = s => { const f = {}; for (const c of s) f[c] = (f[c] || 0) + 1; return -Object.values(f).reduce((a, n) => a + (n / s.length) * Math.log2(n / s.length), 0); };

export const LIMITS = { maxBytes: 2 * 1024 * 1024, maxLineLength: 4000, maxFindings: 500 };

/* Documentation and CI fixtures carry connection strings whose password is literally a word for password. Those are not
   findings; a real password is not spelled "secretpw". */
const DB_PASSWORD_WORDS = /^(?:password|passwd|pass|secret|secretpw|rootpw|testpw|changeme|example|sample|admin|user|demo|pgk|db|test|none|null|empty|todo|xxx+)$/i;

/* Things that look like keys to a rule but are not: documentation, fixtures and placeholders. A false positive costs a
   second of reading; a suppressed real key costs the incident, so this only removes values that say outright they are fake. */
const PLACEHOLDERS = [
  /example/i, /sample/i, /placeholder/i, /dummy/i, /changeme/i, /change_me/i, /redacted/i,
  /your[_-]/i, /not[_-]?a[_-]?real/i, /fake/i, /mock/i,
  /\$\{/, /\{\{/, /<[^>]{2,}>/, /\.\.\./,
];
const looksPlaceholder = v => !v || v.length < 8 || /(.)\1{9,}/.test(v) || /^0+$|^1+$/.test(v) || PLACEHOLDERS.some(re => re.test(v));

/* Each rule: id (stable, what the baseline and the report carry), name (what a person reads), severity, pattern, optional
   group (index of the secret part), optional minimum entropy to cut false hits, optional check() for a rule whose regex
   cannot be specific enough on its own. Severity is what a hit means, not how sure the regex is. */
export const RULES = [
  { id: 'ingato-decoy', name: 'Ingato decoy key', severity: 'critical', decoy: true, re: /\bingato_dcy_[a-z2-7]{32}\.[a-z2-7]{4}\b/g },
  { id: 'aws-access-key-id', name: 'AWS access key ID', severity: 'high', re: /\b(?:AKIA|ASIA|ABIA|ACCA|AGPA|AIDA|AIPA|ANPA|ANVA|AROA|APKA)[0-9A-Z]{16}\b/g },
  { id: 'aws-secret-access-key', name: 'AWS secret access key', severity: 'high', group: 1, re: /\baws[_-]?(?:secret[_-]?)?(?:access[_-]?)?key[^\n"']{0,12}?["']([0-9A-Za-z/+]{40})["']/gi },
  { id: 'github-token', name: 'GitHub token', severity: 'high', re: /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g },
  { id: 'github-fine-grained-pat', name: 'GitHub fine-grained token', severity: 'high', re: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { id: 'gitlab-pat', name: 'GitLab personal access token', severity: 'high', re: /\bglpat-[A-Za-z0-9_-]{20,}\b/g },
  { id: 'cloudflare-api-token', name: 'Cloudflare API token', severity: 'high', group: 1, re: /(?:cloudflare|cf)[_\- ]{0,2}(?:api[_\- ]{0,2})?token\s*[:=]\s*["']?([A-Za-z0-9_-]{40})["']?/gi },
  { id: 'cloudflare-global-key', name: 'Cloudflare global API key', severity: 'high', group: 1, minEntropy: 3.2, re: /cloudflare[^\n]{0,60}?\b([0-9a-f]{37})\b/gi },
  { id: 'stripe-live-key', name: 'Stripe secret key', severity: 'high', re: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{20,}\b/g },
  { id: 'stripe-webhook-secret', name: 'Stripe webhook secret', severity: 'high', re: /\bwhsec_[0-9A-Za-z]{32,}\b/g },
  { id: 'slack-token', name: 'Slack token', severity: 'high', re: /\bxox[abposr]-[0-9A-Za-z-]{10,60}\b/g },
  { id: 'slack-webhook-url', name: 'Slack incoming webhook', severity: 'high', re: /https:\/\/hooks\.slack\.com\/services\/T[0-9A-Za-z_]{6,}\/B[0-9A-Za-z_]{6,}\/[0-9A-Za-z]{20,}/g },
  { id: 'google-api-key', name: 'Google API key', severity: 'high', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: 'gcp-service-account', name: 'Google service account file', severity: 'high', re: /"type"\s*:\s*"service_account"/g },
  { id: 'anthropic-key', name: 'Anthropic API key', severity: 'high', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { id: 'openai-style-api-key', name: 'OpenAI-style API key', severity: 'high', minEntropy: 3.5, re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\b/g },
  { id: 'npm-access-token', name: 'npm token', severity: 'high', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { id: 'sendgrid-api-key', name: 'SendGrid API key', severity: 'high', re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g },
  { id: 'twilio-api-key', name: 'Twilio API key', severity: 'high', re: /\bSK[0-9a-fA-F]{32}\b/g },
  { id: 'discord-bot-token', name: 'Discord bot token', severity: 'high', re: /\b[MN][A-Za-z0-9]{23}\.[\w-]{6}\.[\w-]{27,38}\b/g },
  { id: 'telegram-bot-token', name: 'Telegram bot token', severity: 'high', re: /\b\d{8,10}:AA[0-9A-Za-z_-]{33}\b/g },
  { id: 'shopify-token', name: 'Shopify access token', severity: 'high', re: /\bshp(?:at|ca|pa|ss)_[0-9a-fA-F]{32}\b/g },
  { id: 'digitalocean-token', name: 'DigitalOcean token', severity: 'high', re: /\bdop_v1_[0-9a-f]{64}\b/g },
  { id: 'huggingface-token', name: 'Hugging Face token', severity: 'medium', re: /\bhf_[A-Za-z0-9]{34}\b/g },
  { id: 'jwt', name: 'JSON Web Token', severity: 'medium', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { id: 'private-key-block', name: 'Private key block', severity: 'high', re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY(?: BLOCK)?-----/g },
  {
    id: 'database-url-with-password', name: 'Database URL with a password', severity: 'high',
    re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqp|mssql):\/\/[^\s:/@]+:[^\s/@]{8,}@[^\s/"'#?]+/g,
    check: v => { const m = /:\/\/([^:/@]+):([^@/]+)@/.exec(v); return !(m && DB_PASSWORD_WORDS.test(m[2])); },
  },
  { id: 'bearer-token', name: 'Bearer token', severity: 'medium', group: 1, minEntropy: 3.5, re: /\bBearer\s+([A-Za-z0-9_\-.~+/]{20,}={0,2})\b/g },
  { id: 'assigned-secret', name: 'Secret in an assignment', severity: 'medium', group: 1, minEntropy: 3.5, re: /\b(?:api[_-]?key|apikey|secret|token|passwd|password|auth)[\w-]*\s*[:=]\s*["']([A-Za-z0-9_\-+/=.]{20,})["']/gi },
];

export const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

/* A line can opt out with a comment: `ingato:ignore` anywhere on it. Same word the console build used. */
const IGNORE = /ingato:ignore/;

function allowedByPath(path, allow) {
  if (!path) return false;
  return allow.some(a => typeof a === 'string' ? a.length > 0 && path.includes(a) : a instanceof RegExp ? a.test(path) : false);
}
const allowedByFingerprint = (fp, allow) => allow.some(a => a && typeof a === 'object' && a.fingerprint === fp);

/* Returns [{ rule, line, fp, name, severity, decoy }]. A line containing "ingato:ignore" is skipped. Findings are
   de-duplicated per rule, line and fingerprint.
   opts: path (the file, '' for pasted text), allow (paths, RegExps, or { fingerprint }), decoys ([{ label, fp }]), max. */
export async function scanText(text, opts = {}) {
  const { path = '', allow = [], decoys = [], max = LIMITS.maxFindings } = opts;
  const source = String(text ?? '');
  const decoyByFp = new Map((decoys || []).filter(d => d && d.fp).map(d => [d.fp, d]));
  const out = [], seen = new Set(), lines = source.split(/\r?\n/);
  if (allowedByPath(path, allow)) return out;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (ln.length > LIMITS.maxLineLength || IGNORE.test(ln)) continue;
    for (const r of RULES) {
      r.re.lastIndex = 0; let m;
      while ((m = r.re.exec(ln))) {
        const v = (r.group ? m[r.group] : m[0]) ?? '';
        if (looksPlaceholder(v)) continue;
        if (r.minEntropy && entropy(v) < r.minEntropy) continue;
        if (typeof r.check === 'function' && !r.check(v)) continue;
        const fp = await fingerprint(v);
        if (allowedByFingerprint(fp, allow)) continue;
        const id = r.id + ':' + (i + 1) + ':' + fp;
        if (seen.has(id)) continue;
        seen.add(id);
        const d = decoyByFp.get(fp);
        out.push({
          rule: r.id,
          line: i + 1,
          fp,
          name: r.name,
          severity: r.severity,
          decoy: r.decoy === true || Boolean(d),
          ...(d ? { decoyLabel: d.label || 'unlabelled decoy' } : {}),
        });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}

export function scanFile(name, text, opts = {}) { return scanText(text, { ...opts, path: name }); }

/* The same scan with the counts the pages and the CLI print. scanText stays the array its callers already expect. */
export async function scanReport(text, opts = {}) {
  const source = String(text ?? '');
  const bytes = new TextEncoder().encode(source).length;
  if (bytes > LIMITS.maxBytes) throw new Error(`That is ${Math.round(bytes / 1024)} KB; the scanner reads up to ${Math.round(LIMITS.maxBytes / 1024)} KB at a time.`);
  const findings = await scanText(source, opts);
  return {
    findings,
    bytes,
    lines: source.split(/\r?\n/).length,
    rules: RULES.length,
    truncated: findings.length >= (opts.max ?? LIMITS.maxFindings),
  };
}

export const bySeverity = findings => findings.reduce((a, f) => (a[f.severity] = (a[f.severity] || 0) + 1, a), { critical: 0, high: 0, medium: 0, low: 0 });
export const findingKey = f => `${f.rule}:${f.fp}:${f.file || f.path || ''}:${f.line || 0}`;
