/* Every line the runner writes goes through here. A line that looks like it carries a secret is dropped instead of
   written, so a bug cannot put a key value in the log. The only key-shaped thing that is logged is an 8-hex
   fingerprint, which is exactly what Ingato already stores. */

const SECRET_SHAPED = /(?:[A-Za-z0-9_\-]{40,}|-----BEGIN |Bearer\s+\S{8,})/;

export function makeLog(sink = console, clock = () => new Date().toISOString()) {
  const write = (level, event, fields = {}) => {
    let text;
    try { text = JSON.stringify({ at: clock(), level, event, ...fields }); }
    catch { text = JSON.stringify({ level, event, note: 'fields could not be serialised' }); }
    if (SECRET_SHAPED.test(text)) { sink.log(JSON.stringify({ level: 'error', event: 'log-refused', note: 'a field looked like a secret, so the line was dropped' })); return; }
    sink.log(text);
  };
  return { info: (event, fields) => write('info', event, fields), warn: (event, fields) => write('warn', event, fields), error: (event, fields) => write('error', event, fields) };
}

export const looksSecretShaped = text => SECRET_SHAPED.test(String(text));
