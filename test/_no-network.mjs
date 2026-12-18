/* A test run must never reach a real host. Every handler that resolves the register by URL would
   otherwise call whatever origin the fixture carries - and once that origin is a live deployment, a
   test can write real rows. This wraps fetch for the whole file: a non-local host is reported loudly
   and fails the run, even when the handler swallows the error. */
const realFetch = globalThis.fetch;
const LOCAL = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : (input && input.url) || '';
  let host = '';
  try { host = new URL(url).hostname; } catch { host = ''; }
  if (!LOCAL.has(host)) {
    const line = 'A TEST REACHED A NON-LOCAL HOST: ' + host + ' (' + url + '). Point the handler at a closed local port instead.';
    console.error('\n' + line + '\n');
    process.exitCode = 1;
    throw new Error(line);
  }
  return realFetch(input, init);
};
