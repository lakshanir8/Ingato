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

/* The sheet behind More was drawn in the markup, in the right order, and wired to nothing: nothing
   opened it, and the button carried aria-expanded that could never change. A dialog has three states
   worth checking, so this holds the wiring rather than the markup. */
describe('the More sheet', () => {
  const app = read('studio/assets/app.js');
  const sheetBlock = app.slice(app.indexOf('const btn = $(\'#dock-more\')'), app.indexOf('const btn = $(\'#dock-more\')') + 3000);

  test('the button, the sheet and the scrim are all there', () => {
    for (const id of ['dock-more', 'dock-sheet', 'dock-scrim']) assert.ok(html.includes(`id="${id}"`), id);
  });

  test('the button opens it and the scrim, Escape and a chosen row close it', () => {
    assert.ok(sheetBlock.includes("btn.addEventListener('click'"), 'the button toggles');
    assert.ok(sheetBlock.includes("scrim.addEventListener('click'"), 'the scrim closes');
    assert.ok(sheetBlock.includes("e.key === 'Escape'"), 'Escape closes');
    assert.ok(sheetBlock.includes("closest('.dock-row')"), 'choosing a row closes');
  });

  test('it reports its state and hands the keyboard back', () => {
    assert.ok(sheetBlock.includes("setAttribute('aria-expanded'"), 'the button says whether it is open');
    assert.ok(sheetBlock.includes("setAttribute('aria-hidden'"), 'the sheet says whether it is shown');
    assert.ok(sheetBlock.includes('.focus()'), 'focus moves into the sheet and back');
    assert.ok(sheetBlock.includes("e.key !== 'Tab'") || sheetBlock.includes("e.key === 'Tab'"), 'Tab stays inside');
  });

  test('the page behind it does not scroll', () => {
    assert.ok(css.includes('body.dock-sheet-open{overflow:hidden}'), 'an open sheet owns the scroll');
    assert.ok(sheetBlock.includes('dock-sheet-open'), 'the class is set while open');
  });
});

/* The phone's clearance: the page reserves more at the bottom than the pill's footprint, so at the
   true bottom nothing is permanently underneath it. */
describe('the space under the pill', () => {
  test('the page reserves the pill height plus its gap, and then some', () => {
    const pad = css.match(/\.main\{padding:24px 16px (\d+)px/);
    const pill = css.match(/\.app > \.dock\{[^}]*?height:(\d+)px/);
    const gap = css.match(/\.app > \.dock\{[^}]*?bottom:calc\((\d+)px/);
    assert.ok(pad && pill && gap, 'the three numbers are in the stylesheet');
    const footprint = Number(pill[1]) + Number(gap[1]);
    assert.ok(Number(pad[1]) >= footprint, `padding ${pad[1]}px covers a ${footprint}px pill`);
  });
});

/* The address bar is navigation too: a hash that changes without a reload has to move the page, and
   an unknown one has to land somewhere real instead of hiding every surface. */
describe('the address bar', () => {
  const app = read('studio/assets/app.js');

  test('a changed hash moves the page', () => {
    assert.ok(app.includes("addEventListener('hashchange'"), 'the shell listens for a new hash');
  });

  test('an unknown surface falls back to Home rather than blanking the page', () => {
    assert.ok(app.includes("if (!TITLES[surface]) surface = 'home';"), 'the fallback is in show()');
  });
});
