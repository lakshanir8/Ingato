import './_no-network.mjs';
/* A signed-in person for the HTTP tests.

   Writes to the register belong to someone with a role, so every test that writes has to be someone.
   This creates the first owner through the studio's own session route — the same door a person uses —
   and hands back the cookie header to send with each request. No test gets a bypass: if the sign-in
   stops working, every write test fails, which is the point. */
import { randomUUID } from 'node:crypto';
import { onRequest as studio } from '../studio/functions/api/studio/[[path]].js';

/* The password is made at run time, not written here: a literal next to the word password is
   indistinguishable from a real one to a scanner, and a scanner that learns to ignore this shape is a
   scanner that will ignore a real one later. */
export const OWNER = { name: 'owner', password: 'test-' + randomUUID() };

export async function signIn(env, { name, password } = OWNER, base = 'https://studio.example') {
  const req = new Request(base + '/api/studio/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ name, password }),
  });
  const res = await studio({ request: req, env, params: { path: ['session'] } });
  if (res.status !== 200 && res.status !== 201) throw new Error('sign-in failed: ' + res.status + ' ' + await res.text());
  const set = res.headers.get('set-cookie') || '';
  const cookie = set.split(';')[0];
  if (!cookie.startsWith('pgk_session=')) throw new Error('no session cookie: ' + set);
  return cookie;
}

/* A second person, created by the owner, and signed in. Used to prove that a role change reaches one
   account and not the other. */
export async function addUser(env, cookie, { name, password, role }, base = 'https://studio.example') {
  const req = new Request(base + '/api/studio/users', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie },
    body: JSON.stringify({ action: 'create', name, password, role }),
  });
  const res = await studio({ request: req, env, params: { path: ['users'] } });
  if (res.status !== 201) throw new Error('create user failed: ' + res.status + ' ' + await res.text());
  return signIn(env, { name, password }, base);
}
