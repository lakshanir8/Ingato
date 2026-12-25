/* Ingato Studio — Dec 18 round.
   Everything here is wiring: the launcher, the appearance control, the dialog and menu
   primitives, the logo picker, and the actions that were dead ends before. app.js keeps the
   register rules and the create flow; this file adds the rest and hands renderHome over to the
   launcher. Loaded after app.js, so it uses the globals app.js already defines. */

/* ── dialog: one modal, used by every edit and confirm in the app ────────── */
const DLG = { scrim: null, last: null };
function openDialog({ title, body = '', content = '', actions = [], onClose }) {
  DLG.scrim = DLG.scrim || document.getElementById('dlg-scrim');
  DLG.last = document.activeElement;
  document.getElementById('dlg-title').textContent = title;
  document.getElementById('dlg-body').textContent = body;
  document.getElementById('dlg-content').innerHTML = content;
  const bar = document.getElementById('dlg-actions');
  bar.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (a.kind || 'ghost');
    b.textContent = a.label;
    if (a.disabled) b.disabled = true;
    b.addEventListener('click', () => { if (a.onSelect) a.onSelect(b); });
    bar.append(b);
  }
  DLG.scrim.hidden = false;
  document.body.style.overflow = 'hidden';
  const first = document.querySelector('#dlg-content input, #dlg-content select, #dlg-content textarea, #dlg-actions .btn');
  if (first) first.focus({ preventScroll: true });
  DLG.onClose = onClose;
}
function closeDialog() {
  const scrim = DLG.scrim || document.getElementById('dlg-scrim');
  if (!scrim || scrim.hidden) return;
  scrim.hidden = true;
  document.body.style.overflow = '';
  if (DLG.onClose) { const f = DLG.onClose; DLG.onClose = null; f(); }
  if (DLG.last && DLG.last.focus) DLG.last.focus({ preventScroll: true });
}
{
  const scrim = document.getElementById('dlg-scrim');
  if (scrim) scrim.addEventListener('click', e => { if (e.target.id === 'dlg-scrim') closeDialog(); });
}

/* ── menu: one popover, anchored to the control that opened it ───────────── */
const MENU = { el: null, anchor: null };
function openMenu(anchor, items) {
  MENU.el = MENU.el || document.getElementById('menu');
  MENU.anchor = anchor;
  MENU.el.innerHTML = '';
  for (const it of items) {
    if (it.sep) { const d = document.createElement('div'); d.className = 'menu-sep'; MENU.el.append(d); continue; }
    if (it.head) { const h = document.createElement('div'); h.className = 'menu-head'; h.textContent = it.head; MENU.el.append(h); continue; }
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    if (it.on) b.classList.add('is-on');
    b.innerHTML = (it.icon ? `<svg class="ic ic-18" aria-hidden="true"><use href="/assets/icons.svg#${it.icon}"/></svg>` : '') + `<span>${it.label}</span>`;
    if (it.disabled) b.disabled = true;
    b.addEventListener('click', () => { closeMenu(); if (it.onSelect) it.onSelect(); });
    MENU.el.append(b);
  }
  const r = anchor.getBoundingClientRect();
  MENU.el.hidden = false;
  const w = MENU.el.offsetWidth, h = MENU.el.offsetHeight;
  let left = Math.min(r.left, innerWidth - w - 12);
  let top = r.bottom + 6;
  if (top + h > innerHeight - 12) top = Math.max(12, r.top - h - 6);
  MENU.el.style.left = Math.max(12, left) + 'px';
  MENU.el.style.top = top + 'px';
  if (anchor.setAttribute) anchor.setAttribute('aria-expanded', 'true');
  const first = MENU.el.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}
function closeMenu() {
  if (!MENU.el) MENU.el = document.getElementById('menu');
  if (!MENU.el || MENU.el.hidden) return;
  MENU.el.hidden = true;
  if (MENU.anchor && MENU.anchor.setAttribute) MENU.anchor.setAttribute('aria-expanded', 'false');
  MENU.anchor = null;
}
addEventListener('click', e => {
  if (MENU.el && !MENU.el.hidden && !e.target.closest('#menu') && !e.target.closest('[aria-haspopup="menu"]')) closeMenu();
}, true);
addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (MENU.el && !MENU.el.hidden) { const a = MENU.anchor; closeMenu(); if (a && a.focus) a.focus(); return; }
    if (!document.getElementById('dlg-scrim').hidden) { closeDialog(); }
  }
});
addEventListener('resize', closeMenu);

/* ── appearance: one icon beside the avatar, System still reachable ──────── */
const themeToggles = () => [...document.querySelectorAll('[data-theme-toggle]')];
function resolvedMode() {
  const t = document.documentElement.dataset.theme || 'system';
  if (t === 'light' || t === 'dark') return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function syncThemeUI() {
  const mode = document.documentElement.dataset.theme || 'system';
  for (const b of themeToggles()) {
    b.dataset.mode = mode;
    const label = mode === 'system' ? 'Appearance: System (follows the device)' : `Appearance: ${mode}`;
    b.setAttribute('aria-label', label);
    b.title = mode === 'system' ? 'System, following the device. Tap for light or dark, hold for all three.' : `Tap to switch to ${mode === 'dark' ? 'light' : 'dark'}, hold for System.`;
  }
  for (const b of document.querySelectorAll('[data-theme-set]')) {
    b.classList.toggle('is-on', b.dataset.themeSet === mode);
    b.setAttribute('aria-pressed', String(b.dataset.themeSet === mode));
  }
}
function chooseTheme(t) { setTheme(t); syncThemeUI(); }
function themeMenu(anchor) {
  const mode = document.documentElement.dataset.theme || 'system';
  openMenu(anchor, [
    { head: 'Appearance' },
    { label: 'System', icon: 'ic-device', on: mode === 'system', onSelect: () => chooseTheme('system') },
    { label: 'Light', icon: 'ic-sun', on: mode === 'light', onSelect: () => chooseTheme('light') },
    { label: 'Dark', icon: 'ic-moon', on: mode === 'dark', onSelect: () => chooseTheme('dark') },
  ]);
}
for (const btn of themeToggles()) {
  let hold = null, held = false;
  btn.addEventListener('click', () => {
    if (held) { held = false; return; }          /* the long press already opened the menu */
    const next = resolvedMode() === 'dark' ? 'light' : 'dark';
    chooseTheme(next);
    toast(next === 'dark' ? 'Dark' : 'Light');
  });
  btn.addEventListener('contextmenu', e => { e.preventDefault(); themeMenu(btn); });
  btn.addEventListener('keydown', e => { if (e.key === 'F10' && e.shiftKey) { e.preventDefault(); themeMenu(btn); } });
  btn.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    hold = setTimeout(() => { held = true; themeMenu(btn); }, 520);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
    btn.addEventListener(ev, () => { clearTimeout(hold); });
  }
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncThemeUI);
new MutationObserver(syncThemeUI).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
syncThemeUI();

/* ── sidebar collapse (was a dead control) ───────────────────────────────── */
(() => {
  const btn = document.getElementById('btn-collapse');
  if (!btn) return;
  const set = on => {
    document.body.classList.toggle('rail', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Expand sidebar' : 'Collapse sidebar';
    btn.setAttribute('aria-label', on ? 'Expand sidebar' : 'Collapse sidebar');
    localStorage.setItem('ingato-studio-rail', on ? '1' : '0');
  };
  set(localStorage.getItem('ingato-studio-rail') === '1');
  btn.addEventListener('click', () => set(!document.body.classList.contains('rail')));
})();

/* ── account menu (was a dead control) ───────────────────────────────────── */
for (const btn of document.querySelectorAll('[aria-label="Account menu"]')) {
  btn.addEventListener('click', () => {
    openMenu(btn, [
      { head: 'Signed in through PageGate' },
      { label: 'Lakshan · owner', icon: 'ic-user', disabled: true },
      { sep: true },
      { label: 'Appearance', icon: 'ic-device', onSelect: () => themeMenu(btn) },
      { label: 'Open the register', icon: 'ic-key', onSelect: () => show('registry') },
      { label: 'Settings', icon: 'ic-settings', onSelect: () => show('settings') },
      { sep: true },
      { label: 'Sign out in PageGate', icon: 'ic-lock', disabled: true },
    ]);
  });
}

/* ── apps: the launcher's records, with a logo per app ───────────────────── */
const APPS_KEY = 'ingato-studio-apps-v1';
function seedApps() {
  return REG.keys.map((k, i) => ({
    id: 'app-' + k.fp,
    name: k.site.replace(/\.example$/, '').replace(/[-_.]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    site: k.site,
    fp: k.fp,
    pinned: i < 3,
    logo: null,
    lum: null,
  }));
}
function loadApps() {
  try {
    const raw = localStorage.getItem(APPS_KEY);
    if (raw) { const a = JSON.parse(raw); if (Array.isArray(a)) return a; }
  } catch (e) {}
  return seedApps();
}
let APPS = loadApps();
const saveApps = () => localStorage.setItem(APPS_KEY, JSON.stringify(APPS));

function monogram(name) {
  const words = String(name || '?').trim().split(/[\s._-]+/).filter(Boolean);
  const letters = words.slice(0, 2).map(w => w[0]).join('');
  return (letters || '?').toUpperCase();
}
/* Contrast: average luminance of the logo's visible pixels decides the tile ground, so a
   white logo and a black logo both read. Same idea as the reference's contrast utility. */
function tileStyle(app) {
  if (app.logo && typeof app.lum === 'number') {
    return app.lum > 0.58
      ? 'background:#141414;color:#f5f2ec;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)'
      : 'background:#ffffff;color:#0a0a0a;box-shadow:inset 0 0 0 1px rgba(0,0,0,.10)';
  }
  return '';
}
function logoMarkup(app, big) {
  const style = tileStyle(app);
  const ground = style || 'background:var(--surface-raised);box-shadow:inset 0 0 0 1px var(--border)';
  if (app.logo) return `<span class="app-logo" style="${style}"><img src="${app.logo}" alt=""></span>`;
  return `<span class="app-logo app-mono" style="${style}">${esc(monogram(app.name))}</span>`;
}
function readLogoFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Could not read that file'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not an image'));
      img.onload = () => {
        const size = 128;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d');
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale, h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        const px = ctx.getImageData(0, 0, size, size).data;
        let sum = 0, n = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 32) continue;
          sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
          n++;
        }
        resolve({ data: c.toDataURL('image/png'), lum: n ? sum / n : 0.5 });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

/* ── the launcher (Home) ─────────────────────────────────────────────────── */
let APPSEARCH = '';
/* Sort, as the reference has beside its search: name, recently added, status. */
let SORT = 'name';
const SORT_WORDS = { name: 'Name', recent: 'Recent', status: 'Status' };
function sortApps(list) {
  const out = [...list];
  if (SORT === 'recent') out.sort((a, b) => (b.added || 0) - (a.added || 0));
  else if (SORT === 'status') {
    const rank = { overdue: 0, due_soon: 1, active: 2, retiring: 3, revoked: 4 };
    const of = a => { const k = REG.keys.find(x => x.fp === a.fp); return k ? (rank[status(k, Date.now())] ?? 5) : 6; };
    out.sort((a, b) => of(a) - of(b) || a.name.localeCompare(b.name));
  } else out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

function renderLauncher() {
  const pin = document.getElementById('home-pinned');
  const all = document.getElementById('home-all');
  if (!pin || !all) return;
  const q = APPSEARCH.trim().toLowerCase();
  const list = sortApps(APPS.filter(a => !q || a.name.toLowerCase().includes(q) || (a.site || '').toLowerCase().includes(q)));
  /* An empty launcher shows the three ways in, not two empty sections. Decided from the list this
     renderer is about to draw, not from a binding read earlier in the boot. */
  const firstCard = document.getElementById('home-first');
  const pinHead = document.getElementById('home-pinned-title');
  const allHead = document.getElementById('home-all-title');
  const nothing = !list.length && !q;
  /* a marker the deploy check reads, so "is the first run showing" is answered by the page itself */
  document.documentElement.dataset.homeEmpty = String(nothing);
  document.documentElement.dataset.homeApps = String(list.length);
  if (firstCard) firstCard.hidden = !nothing;
  if (pinHead) pinHead.hidden = nothing;
  if (allHead) allHead.hidden = nothing;
  /* nothing to list means no list at all, not an empty one with a placeholder line */
  if (nothing) { pin.innerHTML = ''; all.innerHTML = ''; }
  const pinned = list.filter(a => a.pinned);
  pin.innerHTML = '';
  /* an empty launcher has already been cleared above: do not write a placeholder line back into it */
  if (!pinned.length && !nothing) {
    pin.innerHTML = `<p class="lede">Nothing pinned yet. Use the pin on a tile or in the app menu.</p>`;
  }
  for (const a of pinned) {
    const el = document.createElement('div');
    el.className = 'app-tile';
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.innerHTML = `${logoMarkup(a)}<span class="app-txt"><b>${esc(a.name)}</b><span>${esc(a.site || '')}</span></span>
      <button class="app-pin" type="button" aria-pressed="true" aria-label="Unpin ${esc(a.name)}" title="Unpin"><svg class="ic ic-18" aria-hidden="true"><use href="/assets/icons.svg#ic-check"/></svg></button>`;
    el.addEventListener('click', e => { if (e.target.closest('.app-pin')) return; openAppDialog(a); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAppDialog(a); } });
    el.querySelector('.app-pin').addEventListener('click', () => { a.pinned = false; saveApps(); renderLauncher(); toast('Unpinned'); });
    pin.append(el);
  }
  all.innerHTML = '';
  for (const a of list) {
    const row = document.createElement('div');
    row.className = 'app-row'; row.setAttribute('role', 'button'); row.tabIndex = 0;
    const key = REG.keys.find(k => k.fp === a.fp);
    const st = key ? status(key, Date.now()) : null;
    row.innerHTML = `${logoMarkup(a)}<span class="app-txt"><b>${esc(a.name)}</b><span>${esc(a.site || '')}</span></span>
      <span class="pill ${st === 'active' ? 'active' : st === 'overdue' ? 'overdue' : 'quiet'}">${st || 'no key'}</span>
      <button class="app-pin" type="button" aria-pressed="${a.pinned}" aria-label="${a.pinned ? 'Unpin' : 'Pin'} ${esc(a.name)}" title="${a.pinned ? 'Unpin' : 'Pin'}"><svg class="ic ic-18" aria-hidden="true"><use href="/assets/icons.svg#ic-check"/></svg></button>`;
    row.addEventListener('click', e => { if (e.target.closest('.app-pin')) return; openAppDialog(a); });
    row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAppDialog(a); } });
    row.querySelector('.app-pin').addEventListener('click', () => { a.pinned = !a.pinned; saveApps(); renderLauncher(); toast(a.pinned ? 'Pinned' : 'Unpinned'); });
    all.append(row);
  }
  /* Every other element in this function is guarded; this one was not, and the element is not in
     this build's page, so renderLauncher threw on every registry render and the register drew its
     zeros and stopped. One missing element, and the page reported an empty register. */
  const empty = document.getElementById('apps-empty');
  if (empty) empty.hidden = APPS.length > 0;
  const count = document.getElementById('apps-count');
  if (count) count.textContent = APPS.length ? `${APPS.length}` : '';
  const label = document.getElementById('sort-label');
  if (label) label.textContent = SORT_WORDS[SORT];
}

/* The sort control beside the search. */
(function wireSort() {
  const btn = document.getElementById('btn-sort');
  if (!btn) return;
  btn.addEventListener('click', () => {
    openMenu(btn, Object.keys(SORT_WORDS).map(k => ({
      label: SORT_WORDS[k] + (SORT === k ? ' ✓' : ''),
      onSelect: () => { SORT = k; renderLauncher(); },
    })));
  });
})();
window.renderHome = renderLauncher;

/* ── app dialog: name, site, logo, pin, delete ───────────────────────────── */
function openAppDialog(app) {
  const isNew = !app;
  const draft = app ? { ...app } : { id: 'app-' + Math.random().toString(36).slice(2, 9), name: '', site: '', fp: '', pinned: false, logo: null, lum: null };
  const content = `
    <div class="logo-drop">
      <span id="draft-logo">${logoMarkup(draft)}</span>
      <div class="logo-actions">
        <label class="btn ghost" for="logo-input">${draft.logo ? 'Replace image' : 'Choose image'}</label>
        <input id="logo-input" type="file" accept="image/*" hidden>
        <button class="btn ghost" id="logo-clear" type="button" ${draft.logo ? '' : 'disabled'}>Remove</button>
      </div>
    </div>
    <label class="field"><span class="field-label">Name</span><input id="app-name" type="text" value="${esc(draft.name)}" placeholder="Storefront"></label>
    <label class="field"><span class="field-label">Site</span><input id="app-site" type="text" value="${esc(draft.site || '')}" placeholder="shop.example" spellcheck="false"></label>
    <div class="setting-row" style="margin-top:12px">
      <button class="switch" id="app-pin-switch" type="button" role="switch" aria-checked="${draft.pinned}" aria-label="Pin this app"></button>
      <span class="field-help">Show it in the Pinned row on the launcher.</span>
    </div>
    <p class="field-help" style="margin-top:12px">The logo is stored with this record in this browser only. Nothing is fetched from the network.</p>`;
  const actions = [
    ...(isNew ? [] : [{ label: 'Delete', kind: 'btn danger', onSelect: () => { closeDialog(); confirmDeleteApp(draft); } }]),
    { label: 'Cancel', onSelect: closeDialog },
    { label: isNew ? 'Add app' : 'Save', kind: 'primary', onSelect: () => saveAppDraft(draft, isNew) },
  ];
  openDialog({ title: isNew ? 'Add an app' : 'Edit app', body: isNew ? 'An app is a site with a key behind it.' : 'Rename it, swap its logo, pin it or remove it.', content, actions });
  const refresh = () => {
    document.getElementById('draft-logo').innerHTML = logoMarkup(draft);
    document.getElementById('logo-clear').disabled = !draft.logo;
  };
  (document.getElementById('logo-input') || { addEventListener() {} }).addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) { toast('That image is over 4 MB'); return; }
    try {
      const out = await readLogoFile(f);
      if (out.data.length > 200000) { toast('That image is too detailed once resized; try a simpler one'); return; }
      draft.logo = out.data; draft.lum = out.lum; refresh();
    } catch (err) { toast(err.message || 'Could not read that image'); }
  });
  (document.getElementById('logo-clear') || { addEventListener() {} }).addEventListener('click', () => { draft.logo = null; draft.lum = null; refresh(); });
  (document.getElementById('app-pin-switch') || { addEventListener() {} }).addEventListener('click', e => {
    draft.pinned = !draft.pinned;
    e.currentTarget.setAttribute('aria-checked', String(draft.pinned));
  });
  (document.getElementById('app-name') || { addEventListener() {} }).addEventListener('input', e => { draft.name = e.target.value; });
  (document.getElementById('app-site') || { addEventListener() {} }).addEventListener('input', e => { draft.site = e.target.value; });
}
function saveAppDraft(draft, isNew) {
  const name = (document.getElementById('app-name').value || '').trim();
  const site = (document.getElementById('app-site').value || '').trim();
  if (!name) { toast('Give the app a name'); return; }
  if (site && APPS.some(a => a.site === site && a.id !== draft.id)) { toast('That site already has an app'); return; }
  draft.name = name; draft.site = site;
  if (isNew) { draft.added = Date.now(); APPS.push(draft); }
  else { const i = APPS.findIndex(a => a.id === draft.id); if (i >= 0) APPS[i] = draft; }
  saveApps(); closeDialog(); renderLauncher(); toast(isNew ? 'App added' : 'Saved');
}
function confirmDeleteApp(app) {
  openDialog({
    title: `Remove ${app.name}?`,
    body: 'The app leaves the launcher. Its key stays in the register, and the log keeps every entry.',
    actions: [
      { label: 'Keep it', onSelect: closeDialog },
      { label: 'Remove', kind: 'btn danger', onSelect: () => { APPS = APPS.filter(a => a.id !== app.id); saveApps(); closeDialog(); renderLauncher(); toast('App removed'); } },
    ],
  });
}
(document.getElementById('btn-add-app') || { addEventListener() {} }).addEventListener('click', () => openAppDialog(null));
(document.getElementById('btn-add-app-2') || { addEventListener() {} }).addEventListener('click', () => openAppDialog(null));

/* ── register: add, edit, row actions (rotate and revoke already existed) ── */
function addKeyDialog() {
  const today = new Date();
  const def = new Date(Date.now() + POLICY.maxAgeDays * DAY);
  const iso = d => d.toISOString().slice(0, 10);
  openDialog({
    title: 'Add a key to the register',
    body: 'The register keeps the fingerprint, the site and the rotate-by date. The value itself never lands here.',
    content: `
      <label class="field"><span class="field-label">Site</span><input id="k-site" type="text" placeholder="shop.example" spellcheck="false"></label>
      <label class="field"><span class="field-label">Label</span><input id="k-label" type="text" placeholder="storefront deploy" spellcheck="false"></label>
      <label class="field"><span class="field-label">Rotate by</span><input id="k-rotate" type="date" value="${iso(def)}" max="${iso(new Date(Date.now() + POLICY.maxAgeDays * DAY))}"></label>
      <label class="field"><span class="field-label">Fingerprint</span><input id="k-fp" type="text" maxlength="8" placeholder="8 hex characters, or leave blank to mint one" spellcheck="false"></label>
      <p class="field-help">A fingerprint is the first 8 characters of the key's SHA-256. Minting one here writes a fresh random fingerprint, not a real token.</p>`,
    actions: [
      { label: 'Cancel', onSelect: closeDialog },
      { label: 'Add key', kind: 'primary', onSelect: async () => {
        const site = document.getElementById('k-site').value.trim();
        const label = document.getElementById('k-label').value.trim();
        const rotate = document.getElementById('k-rotate').value;
        let fp = document.getElementById('k-fp').value.trim().toLowerCase();
        if (!site) { toast('A site is required'); return; }
        if (fp && !/^[0-9a-f]{8}$/.test(fp)) { toast('A fingerprint is 8 hex characters'); return; }
        if (!fp) fp = await fingerprint(String(Math.random()) + Date.now());
        const res = await API.register({ fp, site, rotate_by: rotate, label, note: label || 'added by hand' });
        if (!res.ok) { toast(res.error || 'Could not add that key'); return; }
        closeDialog(); renderRegistry(); toast('Key added');
      } },
    ],
  });
}
function editKeyDialog(k) {
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  openDialog({
    title: `Edit ${k.site}`,
    body: 'The fingerprint cannot change. Rotate the key instead; that registers a new one and retires this.',
    content: `
      <label class="field"><span class="field-label">Label</span><input id="e-label" type="text" value="${esc(k.label || '')}" spellcheck="false"></label>
      <label class="field"><span class="field-label">Rotate by</span><input id="e-rotate" type="date" value="${iso(k.rotate_by)}" max="${iso(Date.now() + POLICY.maxAgeDays * DAY)}"></label>
      <p class="field-help">Policy caps this at ${POLICY.maxAgeDays} days from today.</p>`,
    actions: [
      { label: 'Cancel', onSelect: closeDialog },
      { label: 'Save', kind: 'primary', onSelect: async () => {
        const label = document.getElementById('e-label').value.trim();
        const rotate = Date.parse(document.getElementById('e-rotate').value);
        const now = Date.now();
        if (!Number.isFinite(rotate)) { toast('Pick a rotate-by date'); return; }
        if (rotate > now + POLICY.maxAgeDays * DAY) { toast(`Policy: no further than ${POLICY.maxAgeDays} days out`); return; }
        k.label = label; k.rotate_by = rotate;
        append('edit', k.fp, k.site, `rotate-by ${new Date(rotate).toISOString().slice(0, 10)}`);
        await chainNow(); closeDialog(); renderRegistry(); toast('Saved');
      } },
    ],
  });
}
function keyActions(anchor, k) {
  const now = Date.now();
  const st = status(k, now);
  openMenu(anchor, [
    { head: k.site },
    { label: 'Open', icon: 'ic-key', onSelect: () => openDetail(k) },
    { label: 'Edit label and date', icon: 'ic-tag', onSelect: () => editKeyDialog(k) },
    { label: 'Copy fingerprint', icon: 'ic-copy', onSelect: async () => {
      try { await navigator.clipboard.writeText(k.fp); toast('Fingerprint copied'); } catch { toast(k.fp); }
    } },
    { sep: true },
    { label: 'Rotate', icon: 'ic-refresh', onSelect: () => { openDetail(k); document.getElementById('btn-rotate').click(); } },
    { label: st === 'revoked' ? 'Already revoked' : 'Revoke', icon: 'ic-lock', disabled: st === 'revoked', onSelect: () => { openDetail(k); document.getElementById('btn-revoke').click(); } },
  ]);
}
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-key-acts]');
  if (!btn) return;
  e.stopPropagation();
  const k = REG.keys.find(x => x.fp === btn.dataset.keyActs);
  if (k) keyActions(btn, k);
});
(document.getElementById('btn-add-key') || { addEventListener() {} }).addEventListener('click', addKeyDialog);

/* ── log: filters, export and verify, on both surfaces ───────────────────── */
let LOGFILTER = 'all';
const LOG_GROUPS = {
  create: ['register', 'create'],
  rotate: ['rotate'],
  revoke: ['revoke'],
  ping: ['ping-ok', 'ping-denied'],
};
function logRows() {
  const rows = [...REG.log].sort((a, b) => b.seq - a.seq);
  if (LOGFILTER === 'all') return rows;
  const want = LOG_GROUPS[LOGFILTER] || [];
  return rows.filter(r => want.some(w => String(r.event).startsWith(w)));
}
/* app.js may not define renderLog in this build; wrapping an undefined name aborted the script. */
const _renderLog = typeof renderLog === 'function' ? renderLog : function () {};
renderLog = function () {
  _renderLog();
  const list = document.getElementById('log-list');
  if (!list) return;
  const rows = logRows();
  if (!rows.length) {
    list.innerHTML = `<p class="hint">${LOGFILTER === 'all' ? 'No entries yet. Registering a fingerprint writes the first one.' : 'No entries of that kind yet.'}</p>`;
    return;
  }
  list.innerHTML = rows.map(r => `
    <div class="logrow"><span class="ev">${esc(r.event)}</span><span class="ts">${new Date(r.ts).toLocaleString()}</span><span>${esc(r.site || '')} ${r.fp ? '· ' + esc(r.fp) : ''} ${esc(r.note || '')}</span><span class="mono hash">${esc(String(r.hash || '').slice(0, 10))}</span></div>`).join('');
};
for (const b of document.querySelectorAll('#log-seg button')) {
  b.addEventListener('click', () => {
    LOGFILTER = b.dataset.log;
    for (const x of document.querySelectorAll('#log-seg button')) x.classList.toggle('is-on', x === b);
    renderLog();
  });
}
function exportAll() {
  const payload = {
    exported_at: new Date().toISOString(),
    app: 'Ingato+',
    /* The export names the register that answered, instead of calling every build a sample. A file
       that says "sample build" over a live register is a file nobody can trust later. */
    register: {
      host: location.host,
      mode: REG.mode,
      source: REG.mode === 'ingato' ? 'the register' : REG.mode === 'sample' ? 'sample data' : 'this browser',
      chain: REG.chain || null,
      keys: REG.keys, log: REG.log, head: REG.head,
    },
    apps: APPS,
    policy: POLICY,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ingato-studio-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Exported');
}
async function verifyNow() {
  const ok = await verifyChain(false);
  toast(ok === false ? 'Chain broken — see the log' : 'Chain intact');
}
for (const id of ['btn-export', 'btn-export-2', 'btn-settings-export']) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', exportAll);
}
for (const id of ['btn-verify', 'btn-verify-2']) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', verifyNow);
}

/* ── policy: the numbers on the page come from the code that enforces them ─ */
function bindPolicy() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('pol-age', `${POLICY.maxAgeDays} days`);
  set('pol-overlap', `0–${POLICY.maxOverlapHours} h`);
  set('pol-ping', `${POLICY.pingPerMinute} / min`);
  const sw = document.getElementById('sw-remind');
  const label = document.getElementById('sw-remind-label');
  const on = POLICY.reminderDays > 0;
  if (sw) sw.setAttribute('aria-checked', String(on));
  if (label) label.textContent = on
    ? `Due soon starts ${POLICY.reminderDays} days before the rotate-by date.`
    : 'No due-soon warning. Keys only show as active, overdue or revoked.';
}
(document.getElementById('sw-remind') || { addEventListener() {} }).addEventListener('click', e => {
  POLICY.reminderDays = POLICY.reminderDays > 0 ? 0 : 14;
  e.currentTarget.setAttribute('aria-checked', String(POLICY.reminderDays > 0));
  localStorage.setItem('ingato-studio-reminder', String(POLICY.reminderDays));
  bindPolicy(); renderRegistry(); toast(POLICY.reminderDays ? 'Reminders on, 14 days' : 'Reminders off');
});
const savedReminder = localStorage.getItem('ingato-studio-reminder');
if (savedReminder !== null) POLICY.reminderDays = Number(savedReminder) || 0;
bindPolicy();

/* ── configuration: reset to sample data ────────────────────────────────── */
(document.getElementById('btn-settings-reset') || { addEventListener() {} }).addEventListener('click', () => {
  openDialog({
    title: 'Clear this browser\'s copy?',
    body: 'This browser forgets its cached copy of the register, the apps and their logos, then reloads and asks the register again. The register\'s database is not touched.',
    actions: [
      { label: 'Cancel', onSelect: closeDialog },
      { label: 'Clear', kind: 'btn danger', onSelect: () => {
        localStorage.removeItem('ingato-studio-register-v1');
        localStorage.removeItem(APPS_KEY);
        localStorage.removeItem('ingato.logos.v1');
        closeDialog();
        location.reload();
      } },
    ],
  });
});

/* ── activity: the person-facing view of the same events ─────────────────── */
let ACTFILTER = 'all';
function renderActivity() {
  const list = document.getElementById('act-list');
  if (!list) return;
  const rows = [...REG.log].sort((a, b) => b.ts - a.ts);
  const want = ACTFILTER === 'all' ? null : LOG_GROUPS[ACTFILTER] || [];
  const shown = want ? rows.filter(r => want.some(w => String(r.event).startsWith(w))) : rows;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const ac = document.getElementById('act-count'), at = document.getElementById('act-today');
  if (ac) ac.textContent = rows.length;
  if (at) at.textContent = rows.filter(r => r.ts >= today.getTime()).length;
  const src = document.getElementById('act-source');
  /* Same three states as the Keys card. These rows are the register's log, this browser's copy, or
     sample data; the caption says which, instead of guessing "sample" from whether any key carries a
     studio source field. */
  if (src) src.textContent = REG.mode === 'ingato' ? 'the register · ' + location.host
    : REG.mode === 'sample' ? 'sample data' : 'this browser';
  if (!shown.length) { list.innerHTML = '<p class="hint">Nothing of that kind yet.</p>'; return; }
  list.innerHTML = shown.map(r => `
    <div class="logrow"><span class="ev">${esc(r.event)}</span><span class="ts">${new Date(r.ts).toLocaleString()}</span><span>${esc(r.site || '')} ${r.fp ? '· ' + esc(r.fp) : ''} ${esc(r.note || '')}</span></div>`).join('');
}
for (const b of document.querySelectorAll('#act-seg button')) {
  b.addEventListener('click', () => {
    ACTFILTER = b.dataset.act;
    for (const x of document.querySelectorAll('#act-seg button')) x.classList.toggle('is-on', x === b);
    renderActivity();
  });
}

/* every register change refreshes the launcher and the activity feed too */
/* app.js owns renderRegistry. Reassigning it aborts this whole script when the binding is not
   writable, which is what left the launcher and the first-run card unrendered. Wrap the hand-over and
   keep going either way: the launcher still renders on its own at boot. */
try {
  const _renderRegistry = renderRegistry;
  renderRegistry = function () { _renderRegistry(); renderLauncher(); renderActivity(); };
} catch (e) {
  window.__registryHookErr = String(e && e.message || e);
}

/* the account page's appearance control behaves like the one on Configuration */
for (const b of document.querySelectorAll('#theme-seg-account button, #theme-seg button')) {
  b.addEventListener('click', () => chooseTheme(b.dataset.themeSet));
}

/* boot: first paint of every dynamic surface */
try {
  renderRegistry();
  renderLauncher();
  renderActivity();
  syncThemeUI();
} catch (e) {
  window.__bootErr = String(e && e.stack || e);
  console.error('studio boot', e);
}

/* ══ Cloudflare token studio: the mock path ═══════════════════════════════
   The module ships a relay (functions/api/cf/[[path]].js) and a local mock server
   (dev/mock-server.js). No live Cloudflare credential goes into this build, so the page runs
   against the same fixture shapes the mock server returns, in the tab, and says so on screen.
   The relay is used instead the moment /api/cf/__ping answers as a relay. */
const MOCK_GROUPS = [
  ['Account Settings Read', 'account'], ['Account Settings Write', 'account'],
  ['Account API Tokens Read', 'account'], ['Account API Tokens Write', 'account'],
  ['Account Members Read', 'account'], ['Account Analytics Read', 'account'],
  ['D1 Read', 'account'], ['D1 Write', 'account'],
  ['Pages Read', 'account'], ['Pages Write', 'account'],
  ['Workers Scripts Read', 'account'], ['Workers Scripts Write', 'account'],
  ['Workers KV Storage Read', 'account'], ['Workers KV Storage Write', 'account'],
  ['Workers R2 Storage Read', 'account'], ['Workers R2 Storage Write', 'account'],
  ['Workers Tail Read', 'account'], ['Logs Read', 'account'], ['Logpush Read', 'account'],
  ['Cloudflare Tunnel Read', 'account'], ['Cloudflare Tunnel Write', 'account'],
  ['Turnstile Read', 'account'], ['Turnstile Write', 'account'],
  ['Images Read', 'account'], ['Images Write', 'account'],
  ['Zone Read', 'zone'], ['Zone Settings Read', 'zone'], ['Zone Settings Write', 'zone'],
  ['DNS Read', 'zone'], ['DNS Write', 'zone'],
  ['Cache Purge', 'zone'], ['Analytics Read', 'zone'],
  ['SSL and Certificates Read', 'zone'], ['Page Rules Read', 'zone'],
].map(([name, scope], i) => ({
  id: 'a1f0c2e4b3d54a1e9c7f0b2d4e6a8c' + String(i).padStart(2, '0'),
  name,
  scopes: scope === 'zone' ? ['com.cloudflare.api.account.zone'] : ['com.cloudflare.api.account'],
  description: name,
}));
const MOCK_ACCOUNTS = [
  { id: '31a915f0c89229cace77490743baa4d4', name: 'Lakshan Instinct (mock)', type: 'standard' },
  { id: '4fcd77125af1d817e6b9a65cb3c60c38', name: 'Shemford (mock)', type: 'standard' },
];
const MOCK_ZONES = [
  { id: '0f2b7c1d4e6a8b9c0d1e2f3a4b5c6d7e', name: 'lakshandevstudio.in', status: 'active', account: { id: MOCK_ACCOUNTS[0].id } },
  { id: '1a2b3c4d5e6f708192a3b4c5d6e7f809', name: 'shemfordvnb.com', status: 'active', account: { id: MOCK_ACCOUNTS[1].id } },
];
const mockJson = (obj, status = 200) => ({ ok: status < 400, status, async json() { return obj; } });
const mockOk = result => mockJson({ success: true, errors: [], messages: [], result });
function mockRelay(path, opts = {}) {
  const p = String(path).replace(/^\/+/, '');
  if (p === '__ping') return mockJson({ ok: true, relay: 'mock' });
  if (p === 'user/tokens/verify') return mockOk({ id: 'mock-bootstrap', status: 'active' });
  if (p === 'accounts') return mockOk(MOCK_ACCOUNTS);
  if (/^(accounts\/[^/]+|user)\/tokens\/permission_groups/.test(p)) return mockOk(MOCK_GROUPS);
  if (p === 'zones') return mockOk(MOCK_ZONES);
  if (/^accounts\/[^/]+\/tokens$/.test(p) && (opts.method || '').toUpperCase() === 'POST') {
    let body = {};
    try { body = JSON.parse(opts.body || '{}'); } catch (e) {}
    if (!body.name || !Array.isArray(body.policies) || !body.policies.length) {
      return mockJson({ success: false, errors: [{ code: 1000, message: 'Invalid token request' }], result: null }, 400);
    }
    return mockOk({
      id: 'mock-' + Math.random().toString(16).slice(2, 10),
      name: body.name,
      value: 'MOCKTOKENVALUE' + Math.random().toString(16).slice(2).padEnd(32, '0').slice(0, 32),
      status: 'active',
      policies: body.policies,
      expires_on: body.expires_on || null,
      issued_on: new Date().toISOString(),
    });
  }
  return mockJson({ success: false, errors: [{ code: 404, message: 'mock: no route ' + p }], result: null }, 404);
}
const _relay = relay;
S.mock = true;
relay = function (path, opts) { return S.mock ? Promise.resolve(mockRelay(path, opts)) : _relay(path, opts); };

/* The badge tells the truth about which path is live. */
function markPath() {
  const badge = document.getElementById('path-badge');
  if (!badge) return;
  badge.textContent = S.mock ? 'Mock Cloudflare' : 'Live relay';
  badge.className = 'chip ' + (S.mock ? 'chip-quiet' : 'chip-ok');
  badge.title = S.mock
    ? 'No Cloudflare credential in this build. Every account, permission group and token on this screen is a fixture, and the token value is fake.'
    : 'Calls go through the relay at /api/cf and use the bootstrap token you paste. Nothing is stored.';
}
(async () => {
  try {
    const r = await fetch('/api/cf/__ping', { cache: 'no-store' });
    const j = await r.json();
    S.mock = !(r.ok && j && j.relay);
  } catch (e) { S.mock = true; }
  markPath();
  const st = document.getElementById('relay-state');
  if (st) st.textContent = S.mock ? 'mock path · no relay configured' : 'relay reachable';
})();
markPath();

/* ── rotating a key goes through the same token flow ─────────────────────── */
S.rotating = null;
function rotateInStudio(k) {
  S.rotating = { fp: k.fp, site: k.site, overlap: Number(document.getElementById('overlap').value || POLICY.defaultOverlapHours) };
  closeDialog();
  show('create');
  const need = document.getElementById('need');
  if (need) need.value = `Rotate the key for ${k.site} and keep the same permissions`;
  const site = document.getElementById('reg-site');
  if (site) site.value = k.site;
  const note = document.getElementById('rotate-banner');
  if (note) {
    note.hidden = false;
    const txt = document.getElementById('rotate-banner-text');
    if (txt) txt.innerHTML = `Rotating <strong>${esc(k.site)}</strong> · the old fingerprint <span class="mono">${esc(k.fp)}</span> retires after ${S.rotating.overlap}h once the new one is registered.`;
  }
  toast('Describe the job, then create the replacement token');
}
function afterRegister(t) {
  const rot = S.rotating;
  if (!rot) return;
  const old = REG.keys.find(k => k.fp === rot.fp);
  if (old && old.site === t.site) {
    old.retire_at = Date.now() + rot.overlap * 36e5;
    append('rotate', old.fp, old.site, `replaced by ${t.fp} · old retires in ${rot.overlap}h`);
    chainNow().then(() => { renderRegistry(); toast('Old fingerprint retires in ' + rot.overlap + 'h'); });
  }
  S.rotating = null;
  const note = document.getElementById('rotate-banner');
  if (note) note.hidden = true;
}
window.afterRegister = afterRegister;
const rotBtn = document.getElementById('btn-rotate-studio');
if (rotBtn) rotBtn.addEventListener('click', () => {
  const fp = document.getElementById('detail').dataset.fp;
  const k = REG.keys.find(x => x.fp === fp);
  if (k) rotateInStudio(k);
});
