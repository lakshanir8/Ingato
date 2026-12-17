/* Placeholder for the register API.

   The real handler ships with the backend branch: it runs on this deployment's own D1 database
   (binding DB) and needs no secret. This file exists only so the path is occupied on a branch that
   does not carry the backend yet, and it answers exactly what the real handler answers without a
   database bound, so nothing here can claim a key was registered when it was not.

   There is no forwarding to another deployment and no environment variable in this file. */
const J = (o, s) => new Response(JSON.stringify(o), {
  status: s,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

export async function onRequest() {
  return J({ ok: false, mode: 'local', reachable: false, error: 'no database bound' }, 503);
}
