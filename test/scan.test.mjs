import './_no-network.mjs';
/* The scanner: every rule fires on its own shape, the value never comes back, and the things that look like keys but are
   not stay out. Fixtures are built at run time from a seeded generator, so no key-shaped literal sits in this file: the
   repository's own secret scan reads this file too, and a fixture that tripped it would be noise in every run. */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { scanText, scanFile, scanReport, entropy, LIMITS, bySeverity, findingKey, RULES } from '../studio/assets/lib/scan.js';
import { generateDecoy } from '../studio/assets/lib/decoy.js';
import { fingerprint } from '../studio/assets/lib/fingerprint.js';

const ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/* xorshift32: a seeded generator, so a fixture is the same string on every run and still looks random to a rule. */
const prng = seed => { let x = seed || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; }; };
const pseudo = (n, seed = 7) => { const r = prng(seed); let o = ''; for (let i = 0; i < n; i++) o += ALPHA[r() % ALPHA.length]; return o; };
const upper = s => s.toUpperCase();
const hexish = (n, seed) => { const r = prng(seed); let o = ''; for (let i = 0; i < n; i++) o += '0123456789abcdef'[r() % 16]; return o; };
const PEM = '-----BEGIN ' + 'RSA PRIVATE KEY-----';

const FIXTURES = {
  'aws-access-key-id': 'AKIA' + upper(pseudo(16, 3)),
  'aws-secret-access-key': 'aws_secret_access_key = "' + pseudo(40, 5) + '"',
  'github-token': 'ghp_' + pseudo(36, 9),
  'github-fine-grained-pat': 'github_pat_' + pseudo(60, 11),
  'gitlab-pat': 'glpat-' + pseudo(20, 23),
  'cloudflare-api-token': 'cloudflare_api_token = "' + pseudo(40, 29) + '"',
  'cloudflare-global-key': 'cloudflare global key ' + hexish(37, 31),
  'stripe-live-key': 'sk_live_' + pseudo(24, 37),
  'stripe-webhook-secret': 'whsec_' + pseudo(32, 41),
  'slack-token': 'xoxb-' + pseudo(20, 47),
  'slack-webhook-url': 'https://hooks.slack.com/services/T' + pseudo(9, 53) + '/B' + pseudo(9, 59) + '/' + pseudo(24, 61),
  'google-api-key': 'AIza' + pseudo(35, 43),
  'gcp-service-account': '"type": "service' + '_account"',
  'anthropic-key': 'sk-ant-' + pseudo(24, 79),
  'openai-style-api-key': 'sk-proj-' + pseudo(24, 83),
  'npm-access-token': 'npm_' + pseudo(36, 89),
  'sendgrid-api-key': 'SG.' + pseudo(22, 97) + '.' + pseudo(43, 101),
  'twilio-api-key': 'SK' + hexish(32, 103),
  'discord-bot-token': 'M' + pseudo(23, 107) + '.' + pseudo(6, 109) + '.' + pseudo(30, 113),
  'telegram-bot-token': '123456789:AA' + pseudo(33, 127),
  'shopify-token': 'shpat_' + hexish(32, 131),
  'digitalocean-token': 'dop_v1_' + hexish(64, 137),
  'huggingface-token': 'hf_' + pseudo(34, 139),
  'jwt': 'eyJ' + pseudo(12, 67) + '.eyJ' + pseudo(12, 71) + '.' + pseudo(24, 73),
  'private-key-block': PEM,
  'database-url-with-password': 'postgres://app:' + pseudo(16, 149) + '@db.prod.internal:5432/app',
  'bearer-token': 'Authorization: Bearer ' + pseudo(24, 173),
  'assigned-secret': 'api_key = "' + pseudo(24, 151) + '"',
};

describe('rules', () => {
  for (const rule of RULES) {
    if (rule.id === 'ingato-decoy') continue;
    test(`fires on its own shape: ${rule.id}`, async () => {
      const fixture = FIXTURES[rule.id];
      assert.ok(fixture, `no fixture for ${rule.id}`);
      const res = await scanText(`first line\n${fixture}\n`);
      const hit = res.find(f => f.rule === rule.id);
      assert.ok(hit, `${rule.id} did not fire on its fixture`);
      assert.equal(hit.line, 2);
      assert.match(hit.fp, /^[0-9a-f]{8}$/);
      assert.equal(hit.severity, rule.severity);
      assert.equal(hit.name, rule.name);
    });
  }

  test('every rule has a fixture except the decoy rule, which needs a generated value', () => {
    const missing = RULES.map(r => r.id).filter(id => id !== 'ingato-decoy' && !FIXTURES[id]);
    assert.deepEqual(missing, []);
  });

  test('rule ids are unique', () => {
    const ids = RULES.map(r => r.id);
    assert.equal(new Set(ids).size, ids.length);
  });
});

describe('the value never comes back', () => {
  test('no finding field contains the matched value', async () => {
    const secret = 'ghp_' + pseudo(36, 211);
    const res = await scanText(`token: ${secret}\n`);
    assert.ok(res.length >= 1);
    const serialized = JSON.stringify(res);
    assert.ok(!serialized.includes(secret));
    assert.ok(!serialized.includes(secret.slice(0, 12)));
    const expected = await fingerprint(secret);
    assert.ok(res.some(f => f.fp === expected));
  });

  test('the fingerprint is the first 8 hex of SHA-256, the same characters the register keeps', async () => {
    const value = 'sk_live_' + pseudo(24, 223);
    const { createHash } = await import('node:crypto');
    const expected = createHash('sha256').update(value).digest('hex').slice(0, 8);
    const res = await scanText(value);
    assert.equal(res[0].fp, expected);
    assert.equal(res[0].fp, await fingerprint(value));
  });

  test('a finding carries rule, line and fp, and adds only name, severity and decoy', async () => {
    const res = await scanText('AKIA' + upper(pseudo(16, 239)));
    assert.deepEqual(Object.keys(res[0]).sort(), ['decoy', 'fp', 'line', 'name', 'rule', 'severity']);
  });
});

describe('what stays out', () => {
  test('placeholders are not findings', async () => {
    const text = [
      'api_key = "your_api_key_here_123456"',
      'token = "placeholder-value-for-docs"',
      'secret = "aaaaaaaaaaaaaaaaaaaaaaaa"',
      'password = "changeme-changeme-changeme"',
    ].join('\n');
    assert.deepEqual(await scanText(text), []);
  });

  test('a documentation connection string with a word for a password is not a finding', async () => {
    assert.deepEqual(await scanText('PGK_TEST_PG: postgres://pgk:secretpw@127.0.0.1:5432/pgkeys'), []);
  });

  test('ingato:ignore skips the line it is on', async () => {
    const secret = 'ghp_' + pseudo(36, 227);
    const res = await scanText(`${secret} # ingato:ignore\n${secret}\n`);
    assert.equal(res.length, 1);
    assert.equal(res[0].line, 2);
  });

  test('an allow entry naming a fingerprint keeps that one value out', async () => {
    const secret = 'ghp_' + pseudo(36, 229);
    assert.deepEqual(await scanText(secret, { allow: [{ fingerprint: await fingerprint(secret) }] }), []);
  });

  test('an allow entry naming a path keeps that file out', async () => {
    const secret = 'ghp_' + pseudo(36, 233);
    assert.deepEqual(await scanFile('studio/dev/fixtures/keys.txt', secret, { allow: ['studio/dev/fixtures/'] }), []);
  });

  test('plain text is not a finding', async () => {
    assert.deepEqual(await scanText('hello world, nothing here at all'), []);
  });
});

describe('limits and shape', () => {
  test('text over the size cap is refused instead of truncated silently', async () => {
    await assert.rejects(() => scanReport('a'.repeat(LIMITS.maxBytes + 1)), /KB/);
  });

  test('the cap stops the scan and says so', async () => {
    const line = 'ghp_' + pseudo(36, 241);
    const res = await scanReport(Array.from({ length: 12 }, () => line).join('\n'), { max: 3 });
    assert.equal(res.findings.length, 3);
    assert.equal(res.truncated, true);
  });

  test('the same rule, line and fingerprint is reported once', async () => {
    const line = 'ghp_' + pseudo(36, 251);
    assert.equal((await scanText(`${line} ${line}`)).length, 1);
  });

  test('a very long line is skipped, so a minified bundle cannot stall the page', async () => {
    const long = 'x'.repeat(LIMITS.maxLineLength + 1) + ' ghp_' + pseudo(36, 257);
    assert.deepEqual(await scanText(long), []);
  });

  test('entropy separates a key from a checksum', () => {
    assert.ok(entropy('a1B2c3D4e5F6g7H8i9J0') > entropy('abababababababababab'));
  });

  test('bySeverity counts what a person would triage', async () => {
    const res = await scanText(['AKIA' + upper(pseudo(16, 263)), 'hf_' + pseudo(34, 269)].join('\n'));
    const counts = bySeverity(res);
    assert.equal(counts.high + counts.medium + counts.critical, res.length);
  });

  test('findingKey is stable for the same place and value', () => {
    const a = { rule: 'r', fp: 'abcdef01', file: 'a.txt', line: 3 };
    assert.equal(findingKey(a), findingKey({ ...a }));
    assert.notEqual(findingKey(a), findingKey({ ...a, file: 'b.txt' }));
  });
});

describe('decoys inside a scan', () => {
  test('a decoy is named, and an unregistered decoy is still caught', async () => {
    const d = await generateDecoy({ label: 'staging canary' });
    const registered = await scanText(`KEY=${d.value}`, { decoys: [{ label: d.label, fp: d.fp }] });
    assert.equal(registered.length, 1);
    assert.equal(registered[0].rule, 'ingato-decoy');
    assert.equal(registered[0].decoy, true);
    assert.equal(registered[0].decoyLabel, 'staging canary');

    const unknown = await scanText(`KEY=${d.value}`);
    assert.equal(unknown.length, 1);
    assert.equal(unknown[0].decoy, true);
    assert.equal(unknown[0].decoyLabel, undefined);
  });

  test('a decoy inside a quoted assignment is still one finding, not two', async () => {
    const d = await generateDecoy({ label: 'canary' });
    const res = await scanText(`STRIPE_KEY="${d.value}"`);
    assert.equal(res.length, 1);
    assert.equal(res[0].rule, 'ingato-decoy');
  });
});
