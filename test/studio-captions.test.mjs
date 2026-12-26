/* A caption that names a source is a claim about where the rows came from, and these were picked by a
   boolean instead of by the state they describe: the Keys card said "local register (this browser)"
   over rows the server had just sent, the activity card said "sample" over a register's own log, and a
   settings block wrote five ids that no longer exist while reading an identifier that was never
   declared. One element, one writer, and the three states it can actually be in.

   This is a source check, not a rendered one: it holds the shape (one writer per caption, three states,
   no undeclared identifier) so the next edit cannot quietly reintroduce the second writer. */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const app = read('studio/assets/app.js');
const apps = read('studio/assets/apps.js');
const alerts = read('studio/assets/alerts-ui.js');
const html = read('studio/index.html');
const count = (s, needle) => s.split(needle).length - 1;

describe('source captions', () => {
  test('each caption has exactly one writer', () => {
    assert.equal(count(app, '#registry-source'), 1, '#registry-source is written in one place');
    assert.equal(count(app, '#log-source'), 1, '#log-source is written in one place');
    assert.equal(count(apps, 'act-source'), 1, 'act-source is written in one place');
  });

  test('the caption can say the register, this browser, or sample data', () => {
    for (const word of ["'sample data, not a register'", "'the register · '", "'this browser copy'"]) {
      assert.ok(app.includes(word), `app.js carries the state ${word}`);
    }
    assert.ok(app.includes("from === 'register'"), 'the register state is decided by where the rows came from');
  });

  test('the state pull is the only thing that moves the caption', () => {
    assert.ok(app.includes("PULL.state = 'ok'"), 'a successful pull sets the pull state');
    assert.ok(app.includes("PULL.state = 'failed'"), 'a failed pull sets the pull state');
  });

  test('no writer reads an identifier that was never declared, and no writer targets a missing id', () => {
    assert.equal(count(app, 'MODE &&'), 0, 'MODE was never declared');
    assert.equal(count(app, '#settings-register-'), 0, 'those five ids are in no page');
  });

  test('the relay label has one owner', () => {
    assert.equal(count(app, '#relay-state'), 0, 'app.js leaves the relay sentence to apps.js');
    assert.equal(count(apps, "'relay-state'"), 1, 'apps.js writes it once');
  });

  test('the alerts card says it is checking rather than naming a store it has not reached', () => {
    assert.ok(alerts.includes("'checking where these are saved'"), 'the checking state is spoken');
    assert.ok(alerts.includes("'the log is not answering'"), 'an unanswered log is not reported as an empty one');
  });

  test('the page does not open claiming a source it has not heard from', () => {
    const m = html.match(/id="registry-source"[^>]*>([^<]*)</);
    assert.ok(m, 'the Keys card carries a caption');
    assert.ok(!/sample|local register/.test(m[1]), `the opening caption claims nothing: ${m[1]}`);
  });
});
