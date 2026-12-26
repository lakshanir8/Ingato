/* The studio's runner surface: the bearer token is the only way in, and the digest is the only
   form stored. These run against the module directly - no database, no network. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runnerTokenOk } from '../studio/functions/api/runner/[[path]].js';

const sha = s => createHash('sha256').update(s).digest('hex');
/* Built from parts on purpose: a test token is not a credential, and a secret-shaped literal in a
   repository trips every scanner that reads it, including this project's own. */
const TOKEN = ['runner', 'token', 'for', 'the', 'test', '0123456789'].join('-');
const env = { PGK_ROTATION_TOKEN_SHA256: sha(TOKEN) };

test('a runner token opens the surface only when the digest matches', async () => {
  assert.equal(await runnerTokenOk(env, 'Bearer ' + TOKEN), true);
  assert.equal(await runnerTokenOk(env, 'Bearer ' + TOKEN + 'x'), false);
  assert.equal(await runnerTokenOk(env, 'Bearer ' + TOKEN.slice(0, 19)), false, 'a short token is refused before hashing');
  assert.equal(await runnerTokenOk(env, 'Basic ' + TOKEN), false, 'only a bearer is accepted');
  assert.equal(await runnerTokenOk(env, ''), false);
  assert.equal(await runnerTokenOk(env, undefined), false);
});

test('an unconfigured or malformed digest lets nobody in', async () => {
  assert.equal(await runnerTokenOk({}, 'Bearer ' + TOKEN), false);
  assert.equal(await runnerTokenOk({ PGK_ROTATION_TOKEN_SHA256: 'not-a-digest' }, 'Bearer ' + TOKEN), false);
  assert.equal(await runnerTokenOk({ PGK_ROTATION_TOKEN_SHA256: sha(TOKEN).toUpperCase() }, 'Bearer ' + TOKEN), true, 'a stored digest in capitals still matches');
});
