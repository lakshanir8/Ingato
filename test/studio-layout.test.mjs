/* The phone shell is Pocket ID's: a 52px bar with a menu button, and a drawer behind it carrying the
   same two groups the rail carries. It used to be a bottom pill with a More sheet, which is a shape
   the reference does not have. This holds the wiring, not just the markup, because the last fault of
   this kind was a sheet drawn in the right order and wired to nothing.

   It also holds the grouping itself: the rail had no group labels at all, so his items sat in one flat
   list. Pocket ID's navigation is Account and Administration, and the two must agree with the drawer
   surface for surface, in order. */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const html = read('studio/index.html');
const css = read('studio/assets/shell.css');
const app = read('studio/assets/app.js');

const between = (startMarker, endMarker, from = 0) => {
  const a = html.indexOf(startMarker, from);
  const b = html.indexOf(endMarker, a);
  assert.ok(a > -1 && b > a, `${startMarker} is in the markup`);
  return html.slice(a, b);
};
const surfacesIn = (block) => [...block.matchAll(/data-surface="([a-z]+)"/g)].map((m) => m[1]);
const groupsIn = (block) => [...block.matchAll(/class="nav-group">([^<]+)</g)].map((m) => m[1]);

describe('the rail groups', () => {
  const rail = between('id="rail-nav"', '</nav>');

  test('two groups, Pocket ID order: Account first, Administration second', () => {
    assert.deepEqual(groupsIn(rail), ['Account', 'Administration']);
  });

  test('Account holds his account surfaces, and Administration holds the rest in his order', () => {
    const [account, administration] = rail.split('class="nav-group">Administration');
    assert.deepEqual(surfacesIn(account), ['home', 'account', 'activity']);
    assert.deepEqual(surfacesIn(administration),
      ['registry', 'decoys', 'alerts', 'leaks', 'import', 'log', 'policy', 'groups', 'apis', 'settings']);
  });
});

describe('the drawer', () => {
  /* The old line called between() with the same marker twice, which can never satisfy b > a, so this
     whole suite failed at module level while its own tests were fine. The drawer is the nav. */
  const drawer = between('<nav class="drawer"', '</nav>');
  const rail = between('id="rail-nav"', '</nav>');
  /* The drawer also carries a brand link home at the top and the account chip at the bottom, which are
     not navigation rows. Compare the drawer's own nav block, so the test says what it means. */
  const drawerNav = between('<div class="drawer-nav">', '</div>', html.indexOf('id="drawer"'));

  test('it carries every rail surface, in the rail order', () => {
    assert.deepEqual(surfacesIn(drawerNav), surfacesIn(rail));
  });

  test('it carries the same two group labels', () => {
    assert.deepEqual(groupsIn(drawerNav), groupsIn(rail));
  });

  test('it is a dialog with a title and it starts closed', () => {
    assert.ok(drawer.includes('role="dialog"'), 'the panel is a dialog');
    assert.ok(drawer.includes('aria-modal="true"'), 'and a modal one');
    assert.ok(html.includes('id="drawer-title"'), 'it names itself');
    assert.ok(/<nav class="drawer"[^>]*hidden/.test(html), 'it starts hidden');
    assert.ok(/<nav class="drawer"[^>]*aria-hidden="true"/.test(html), 'and says so');
  });

  test('the phone bar opens it and says so', () => {
    const bar = between('class="phone-bar"', '</header>');
    assert.ok(bar.includes('id="drawer-open"'), 'the bar carries the menu button');
    assert.ok(bar.includes('aria-controls="drawer"'), 'the button names the drawer');
    assert.ok(bar.includes('aria-expanded="false"'), 'and starts collapsed');
    assert.ok(bar.includes('icons.svg#ic-menu'), 'with a menu icon');
  });
});

describe('the drawer wiring', () => {
  const block = app.slice(app.indexOf("const btn = $('#drawer-open')"), app.indexOf("const btn = $('#drawer-open')") + 4000);

  test('the button, the drawer, the close button and the scrim are all there', () => {
    for (const id of ['drawer-open', 'drawer', 'drawer-scrim', 'drawer-close']) assert.ok(html.includes(`id="${id}"`), id);
  });

  test('it opens on the button and closes four ways', () => {
    assert.ok(block.includes("btn.addEventListener('click'"), 'the button toggles');
    assert.ok(block.includes("close.addEventListener('click'"), 'the close button closes');
    assert.ok(block.includes("scrim.addEventListener('click'"), 'the scrim closes');
    assert.ok(block.includes("e.key === 'Escape'"), 'Escape closes');
    assert.ok(block.includes("closest('[data-surface]')"), 'choosing a section closes');
  });

  test('it reports its state and hands the keyboard back', () => {
    assert.ok(block.includes("setAttribute('aria-expanded'"), 'the button says whether it is open');
    assert.ok(block.includes("setAttribute('aria-hidden'"), 'the drawer says whether it is shown');
    assert.ok(block.includes('.focus()'), 'focus moves in and back');
    assert.ok(block.includes("e.key !== 'Tab'"), 'Tab stays inside');
  });

  test('the page behind it does not scroll', () => {
    assert.ok(css.includes('body.drawer-open{overflow:hidden}'), 'an open drawer owns the scroll');
    assert.ok(block.includes("classList.add('drawer-open')"), 'the class is set while open');
    assert.ok(block.includes("classList.remove('drawer-open')"), 'and released on close');
  });

  test('a changed hash closes it, so the page and the menu never disagree', () => {
    assert.ok(app.includes('if (closeDrawer) closeDrawer();'), 'show() closes the drawer');
    assert.ok(block.includes('closeDrawer = () => setOpen(false)'), 'and the drawer hands show() that handle');
  });
});

describe('the phone shell is Pocket ID\'s, not a bottom pill', () => {
  test('no dock survives in the markup or the stylesheet', () => {
    assert.ok(!html.includes('id="dock"'), 'no pill in the markup');
    assert.ok(!css.includes('.dock-item'), 'no pill rules in the stylesheet');
  });

  test('the drawer and its scrim are hidden until the phone breakpoint', () => {
    assert.ok(css.includes('.drawer,.drawer-scrim{display:none}'), 'hidden by default');
    const at = css.indexOf('.drawer{display:block');
    const media = css.lastIndexOf('@media', at);
    assert.ok(media > -1 && css.slice(media, at).includes('max-width:1023px'), 'shown inside the phone breakpoint');
  });

  test('the sidebar is the reference shape: full height, hairline edge, no inset card', () => {
    const box = css.match(/\.sidebar\{[^}]*\}/);
    assert.ok(box, 'the sidebar has a rule');
    assert.ok(/height:100dvh/.test(box[0]), 'full height');
    assert.ok(/inset -1px 0 0 var\(--border\)/.test(box[0]), 'a hairline right edge');
    assert.ok(!/border-radius:var\(--radius/.test(box[0]), 'not a rounded card');
    assert.ok(/top:0/.test(box[0]), 'flush to the top');
  });

  test('the sidebar column is exactly the measured width', () => {
    assert.ok(css.includes('.app{display:grid;grid-template-columns:var(--sidebar-w) minmax(0,1fr)'), 'no extra inset column');
  });
});

/* Create is not a rail item in the reference: Pocket ID creates from the list page, with a primary
   button in the page header. Ours keeps the surface and moves the way in. */
describe('create is reached from the Keys header', () => {
  const head = between('id="surface-registry"', 'class="reg-split"');

  test('the Keys page header carries a New key action', () => {
    assert.ok(head.includes('class="head-actions"'), 'the header has an action slot');
    assert.ok(head.includes('data-surface="create"'), 'and it goes to Create');
    assert.ok(/btn btn-primary/.test(head), 'as a primary button');
  });

  test('Create is not in the navigation any more', () => {
    assert.ok(!between('id="rail-nav"', '</nav>').includes('data-surface="create"'), 'not in the rail');
    assert.ok(!between('<nav class="drawer"', '</nav>').includes('data-surface="create"'), 'not in the drawer');
  });
});

/* The address bar is navigation too: a hash that changes without a reload has to move the page, and
   an unknown one has to land somewhere real instead of hiding every surface. */
describe('the address bar', () => {
  test('a changed hash moves the page', () => {
    assert.ok(app.includes("addEventListener('hashchange'"), 'the shell listens for a new hash');
  });

  test('an unknown surface falls back to Home rather than blanking the page', () => {
    assert.ok(app.includes("if (!TITLES[surface]) surface = 'home';"), 'the fallback is in show()');
  });
});
