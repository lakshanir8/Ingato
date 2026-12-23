/* The phone pill is the only navigation a phone gets: below 1024px the sidebar is hidden and the dock
   is what is left. Its stylesheet scoped the rule to `body > .dock`, but the markup puts the dock
   inside `div.app`, so the selector never matched, the base `.dock{display:none}` won, and a phone had
   no navigation at all. This test compares the selector to the markup's actual parent, which is the
   check that would have caught it. */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const html = read('studio/index.html');
const css = read('studio/assets/shell.css');

const VOID = new Set(['br', 'img', 'input', 'meta', 'link', 'hr', 'use', 'path', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr', 'circle', 'rect', 'line', 'polygon', 'polyline', 'ellipse', 'stop']);
const classOf = (attrs) => (attrs.match(/class="([^"]*)"/) || [, ''])[1];

function enclosing(html, marker) {
  const tag = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g;
  const stack = [];
  let m;
  while ((m = tag.exec(html))) {
    const [, close, name, attrs] = m;
    const n = name.toLowerCase();
    if (close) { if (!VOID.has(n)) stack.pop(); continue; }
    if (attrs.includes(marker)) return { tag: n, class: classOf(attrs), parent: stack[stack.length - 1] || null };
    if (!VOID.has(n) && !attrs.trim().endsWith('/')) stack.push({ tag: n, class: classOf(attrs) });
  }
  return null;
}

describe('the phone pill', () => {
  const dock = enclosing(html, 'id="dock"');

  test('the markup puts the dock inside .app, not directly in body', () => {
    assert.ok(dock, 'the page has a dock');
    assert.ok(dock.parent, 'the dock has a parent');
    assert.match(dock.parent.class, /\bapp\b/);
  });

  test('the rule that shows it is scoped to the parent the markup actually has', () => {
    assert.ok(css.includes('.app > .dock{'), 'the display rule is scoped to .app');
    assert.ok(!css.includes('body > .dock'), 'no rule waits for a body-level dock that the markup never had');
  });

  test('the pill is hidden by default and shown only on the phone breakpoint', () => {
    assert.ok(css.includes('.dock,.dock-scrim,.dock-sheet{display:none}'), 'hidden by default');
    const at = css.indexOf('.app > .dock{');
    const media = css.lastIndexOf('@media', at);
    assert.ok(media > -1 && css.slice(media, at).includes('max-width:1023px'), 'shown inside the phone breakpoint');
  });
});

/* The pill holds three surfaces and a More button, so it cannot hold the whole list. What it must not do
   is reorder what is left: More opens the rest in the same order the rail uses. */
const surfacesIn = (block) => [...block.matchAll(/data-surface="([a-z]+)"/g)].map((m) => m[1]);
const between = (startMarker, endMarker) => {
  const a = html.indexOf(startMarker);
  const b = html.indexOf(endMarker, a);
  return html.slice(a, b);
};

describe('the phone menu', () => {
  const rail = surfacesIn(between('id="rail-nav"', '</nav>'));
  const dockItems = surfacesIn(between('id="dock"', '</nav>'));
  const sheet = surfacesIn(between('id="dock-sheet"', '</div>'));

  test('More opens everything the pill does not hold, in the rail order', () => {
    const expected = rail.filter((s) => !dockItems.includes(s));
    assert.deepEqual(sheet, expected, `sheet ${sheet.join(', ')} vs rail ${expected.join(', ')}`);
  });

  test('nothing is lost between the two menus', () => {
    assert.deepEqual([...dockItems, ...sheet].sort(), [...rail].sort());
  });
});
