/* Ingato Studio — one shell, two surfaces.
   Studio: creates a Cloudflare API token through this site's relay (the value never leaves the tab).
   Register: Ingato's rules, verbatim in spirit — POLICY, status() from the clock, one live key per site,
   hash-chained log. In this build the register is a local store; the merged build swaps the store for
   Ingato's functions/_lib/core.js on D1, unchanged. */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
/* Set by the drawer below: show() closes it when the address bar or a link moves the page. */
let closeDrawer = null;

/* ── appearance ───────────────────────────────────────────── */
const THEMES = ['system', 'light', 'dark'];
/* System is the default and stores nothing: a first visit takes the device's own appearance, and
   the CSS follows a live OS change because data-theme="system" resolves through
   prefers-color-scheme. Only an explicit Light or Dark choice is written to storage. */
function setTheme(t, persist = true) {
  if (persist) localStorage.setItem('ingato-studio-theme', t);
  document.documentElement.dataset.theme = t;
  document.documentElement.style.colorScheme = t === 'system' ? 'light dark' : t;
  $$('[data-theme-set]').forEach(b => b.classList.toggle('is-on', b.dataset.themeSet === t));
  markTheme();
}
(function initTheme() {
  const p = new URLSearchParams(location.search).get('theme');
  const stored = localStorage.getItem('ingato-studio-theme');
  const t = p || stored || 'system';
  setTheme(THEMES.includes(t) ? t : 'system', false);
})();
$$('[data-theme-set]').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.themeSet)));
function markTheme(){ const cur = document.documentElement.dataset.theme || 'system';
  $$('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === cur)));
  /* every theme control says which mode it is in: sun, moon, or the device for system */
  $$('.theme-btn use').forEach(use => use.setAttribute('href', '/assets/icons.svg#ic-' + (cur === 'dark' ? 'moon' : cur === 'light' ? 'sun' : 'device')));
  $$('.theme-btn').forEach(btn => { btn.setAttribute('aria-label', 'Theme: ' + cur); btn.title = 'Theme: ' + cur; });
  /* The account page names the mode, and it said "System" whatever was chosen, because nothing wrote
     it: a label that reported the default while the page was dark. */
  const mode = document.getElementById('acc-theme-mode');
  if (mode) mode.textContent = cur === 'dark' ? 'Dark' : cur === 'light' ? 'Light' : 'System';
  const hint = document.getElementById('acc-theme-hint');
  if (hint) hint.textContent = cur === 'system' ? 'follows the device' : 'set by hand, this browser';
}
markTheme();
$$('#theme-cycle, [data-theme-cycle]').forEach(btn => btn.addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme || 'system';
  setTheme(THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]);
}));

/* ── surfaces ─────────────────────────────────────────────── */
const TITLES = { home: 'Home', account: 'My account', activity: 'Activity', create: 'Create', registry: 'Keys', alerts: 'Alerts', import: 'Import', log: 'Audit log', policy: 'Policy', settings: 'Configuration', groups: 'Groups', apis: 'APIs', leaks: 'Leak scanner', decoys: 'Decoy keys' };
/* The product name, in one place: the page title, the brand and the document title all read it here. */
const PRODUCT = 'Ingato+';
function show(surface) {
  /* A hash can name anything, and an unknown one used to hide every surface and leave the page blank.
     Home is the honest fallback. */
  if (!TITLES[surface]) surface = 'home';
  /* The log has a page of its own. It was mapped onto the register surface, so Audit log landed on
     the key list and the log page was markup nothing ever showed. */
  const target = surface;
  $$('.surface').forEach(s => { s.hidden = s.id !== 'surface-' + target; });
  $$('[data-surface]').forEach(b => b.classList.toggle('is-on', b.dataset.surface === surface));
  const tb = $('#tb-title'); if (tb) tb.textContent = TITLES[surface] || PRODUCT;
  document.title = surface === 'home' ? PRODUCT : (TITLES[surface] ? TITLES[surface] + ' · ' + PRODUCT : PRODUCT);
  /* The drawer is a menu, not a page: choosing from it, or landing on a new hash, closes it. */
  if (closeDrawer) closeDrawer();
  window.scrollTo({ top: 0, behavior: 'instant' });
  history.replaceState(null, '', '#' + surface);
  if (surface === 'log') {
    /* The first show() runs at boot, before this file's later bindings (REG among them) exist, so a
       direct read here threw and took the rest of the boot with it: the page then sat on "asking the
       register" and never asked. Guarded, and filled again the moment the register answers. */
    try {
      const e = $('#lf-entries'); if (e) e.textContent = String(REG.log.length);
      const h = $('#lf-head'); if (h) h.textContent = String(REG.head || '').slice(0, 10);
      renderLogList();
      renderLogSource();
    } catch {}
  }
}
$$('[data-surface]').forEach(b => b.addEventListener('click', () => show(b.dataset.surface)));
show((location.hash || '#home').slice(1));
/* The address bar is part of the navigation. A hash that changes without a reload - a typed link, a
   link in the page, a bookmark - moved nothing before this, so the URL named one surface while the
   page showed another. */
addEventListener('hashchange', () => show((location.hash || '#home').slice(1)));
{ const q = new URLSearchParams(location.search); const sc = Number(q.get('scroll') || 0);
  if (sc > 0) setTimeout(() => window.scrollTo(0, sc), 120); }

/* ── the phone drawer ────────────────────────────────────────
   Pocket ID's phone shell is a 52px bar and a drawer behind a menu button, not a bottom pill: one
   navigation, the same two groups the rail carries, reachable with a thumb. The bar button, the
   drawer, its close button and the scrim are all wired here, and the drawer reports its own state. */
(() => {
  const btn = $('#drawer-open'), drawer = $('#drawer'), scrim = $('#drawer-scrim'), close = $('#drawer-close');
  if (!btn || !drawer || !scrim || !close) return;
  const panel = drawer.querySelector('.drawer-panel');
  const items = () => [...drawer.querySelectorAll('.drawer-item')];
  let open = false, returnTo = null, hideTimer = 0;

  function setOpen(next) {
    if (next === open) return;
    open = next;
    clearTimeout(hideTimer);
    btn.setAttribute('aria-expanded', String(open));
    drawer.setAttribute('aria-hidden', String(!open));
    if (open) {
      returnTo = document.activeElement;
      drawer.hidden = false; scrim.hidden = false;
      requestAnimationFrame(() => { drawer.classList.add('is-open'); scrim.classList.add('is-open'); });
      document.body.classList.add('drawer-open');
      /* the keyboard lands on the first section, not on the page behind the drawer */
      const first = items()[0] || panel;
      if (first && typeof first.focus === 'function') first.focus();
    } else {
      drawer.classList.remove('is-open'); scrim.classList.remove('is-open');
      document.body.classList.remove('drawer-open');
      /* hidden after the slide, so the drawer is seen closing instead of vanishing */
      hideTimer = setTimeout(() => { if (!open) { drawer.hidden = true; scrim.hidden = true; } }, 300);
      if (returnTo && document.contains(returnTo) && typeof returnTo.focus === 'function') returnTo.focus();
      returnTo = null;
    }
  }
  closeDrawer = () => setOpen(false);

  btn.setAttribute('aria-expanded', 'false');
  drawer.setAttribute('aria-hidden', 'true');
  btn.addEventListener('click', () => setOpen(!open));
  close.addEventListener('click', () => setOpen(false));
  scrim.addEventListener('click', () => setOpen(false));
  /* choosing a section closes the drawer; the [data-surface] listener on the row does the navigation */
  drawer.addEventListener('click', (e) => { if (e.target.closest('[data-surface]')) setOpen(false); });
  addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
    if (e.key !== 'Tab') return;
    const rows = [...items(), close, drawer.querySelector('.drawer-search'), ...drawer.querySelectorAll('.drawer-foot button')].filter(Boolean);
    if (!rows.length) return;
    const first = rows[0], last = rows[rows.length - 1];
    if (!drawer.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  /* a wider window has the rail back, so the drawer is not a place to keep focus in */
  addEventListener('resize', () => { if (open && innerWidth > 1023) setOpen(false); });
})();

/* ── toast ────────────────────────────────────────────────── */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  requestAnimationFrame(() => t.classList.add('is-on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('is-on'); setTimeout(() => (t.hidden = true), 300); }, 2600);
}

/* ── banner ───────────────────────────────────────────────── */
function banner(msg, kind) {
  const b = $('#banner');
  if (!msg) { b.hidden = true; return; }
  b.hidden = false;
  b.className = 'banner' + (kind ? ' ' + kind : '');
  $('#banner-text').textContent = msg;
}
$('#banner-x').addEventListener('click', () => banner(null));

/* ── Ingato rules (mirrors functions/_lib/core.js) ─────────── */
const POLICY = { maxAgeDays: 90, reminderDays: 14, maxOverlapHours: 72, defaultOverlapHours: 24, pingPerMinute: 5 };
const DAY = 864e5;
const GENESIS = '0'.repeat(64);
const activeLike = st => st === 'active' || st === 'due_soon';
const status = (k, now) => {
  /* A key from the register carries its own status and lifecycle, computed from the clock on every
     read there. A cached or local key has neither, so it is derived here from the same timestamps. */
  if (k.status && typeof k.status === 'string') return k.status;
  if (k.revoked_at != null && k.revoked_at <= now) return 'revoked';
  if (k.retire_at != null) return k.retire_at <= now ? 'revoked' : 'retiring';
  if (k.rotate_by <= now) return 'overdue';
  return 'active';
};
const hex = async (s) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
};
const rowHash = (prev, r) => hex([prev, r.ts, r.event, r.fp, r.site, r.note].join('|'));
const fingerprint = async (value) => (await hex(value)).slice(0, 8);

/* ── register store ──────────────────────────────────────── */
const STORE_KEY = 'ingato-studio-register-v1';
let REG = load();
/* Whether the register behind this page is real. It is not when the page is running on sample data;
   every stat, chain badge and live control is gated on this. Declared here because app.js used it
   before anything defined it, which threw at boot and left the home surface unrendered. */
const LIVE = { get on() { return rowsFrom() === 'register'; } };

/* Where the rows on this page came from, and whether the register has answered yet. One derivation
   feeds every sentence that names a source, because those sentences used to be picked by a boolean:
   the Keys card said "local register (this browser)" over rows the server had just sent, and the
   activity card said "sample" over a register's own log. A caption names the register that answered,
   or it says it is still asking. */
const PULL = { state: 'pending' };  /* 'pending' | 'ok' | 'failed' */
function rowsFrom() {
  if (REG.mode === 'sample') return 'sample';
  if (REG.mode === 'ingato') return 'register';
  return 'browser';
}
function renderSource() {
  const el = $('#registry-source'); if (!el) return;
  const from = rowsFrom();
  el.textContent =
    from === 'sample' ? 'sample data, not a register'
    : from === 'register' ? 'the register · ' + location.host
    : PULL.state === 'failed' ? 'register unreachable · showing this browser copy'
    : PULL.state === 'pending' ? 'this browser copy, asking the register'
    : 'this browser copy';
}
function renderLogSource() {
  const el = $('#log-source'); if (!el) return;
  const from = rowsFrom();
  el.textContent =
    from === 'sample' ? 'sample log, not a register'
    : from === 'register' ? 'the register log · ' + location.host
    : 'this browser copy';
}

/* A log row's timestamp, in the reader's own locale. `when()` belongs to the detail renderer's own
   scope, and the global of that name answers with something else entirely, which is why every row
   printed "[object Observable]" where its date belonged. */
function stamp(ts) { const n = Number(ts); return Number.isFinite(n) ? new Date(n).toLocaleString() : ''; }

/* The Audit log surface's own renderer. It lives here, beside REG, because apps.js is a second
   classic script whose functions cannot see this file's top-level bindings: every call from there
   threw and was swallowed by the guard, which is why the log page counted its entries and drew
   none of them. The page's own scope has everything it needs. */
function renderLogList() {
  const list = $('#log-list'); if (!list) return;
  const rows = [...REG.log].sort((a, b) => Number(b.seq) - Number(a.seq));
  if (!rows.length) {
    list.innerHTML = '<p class="hint">No entries yet. Registering a fingerprint writes the first one.</p>';
    return;
  }
  list.innerHTML = rows.map(r => `
    <div class="logrow"><span class="ev">${esc(r.event)}</span><span class="ts">${stamp(r.ts)}</span><span>${esc(r.site || '')} ${r.fp ? '· ' + esc(r.fp) : ''} ${esc(r.note || '')}</span><span class="mono hash">${esc(String(r.hash || '').slice(0, 10))}</span></div>`).join('');
}

function load() {
  try { const r = JSON.parse(localStorage.getItem(STORE_KEY)); if (r && Array.isArray(r.keys)) return r; } catch {}
  /* An empty browser starts empty. It used to start on four demo keys, which every visitor then saw
     as their own register, and which hid the first-run state behind fake data. Sample data now only
     appears where it is asked for by name. */
  return { keys: [], log: [], seq: 0, head: GENESIS, mode: 'empty' };
}
function save() { localStorage.setItem(STORE_KEY, JSON.stringify(REG)); }
function seed() {
  const now = Date.now();
  const keys = [
    { id: 'k-a1b2c3d4', site: 'demo-store.example', fp: 'a1b2c3d4', created_at: now - 80 * DAY, rotate_by: now + 10 * DAY, revoked_at: null, retire_at: null, label: 'storefront deploy', source: 'sample' },
    { id: 'k-0f9e8d7c', site: 'demo-blog.example', fp: '0f9e8d7c', created_at: now - 100 * DAY, rotate_by: now - 10 * DAY, revoked_at: null, retire_at: null, label: 'blog analytics', source: 'sample' },
    { id: 'k-11223344', site: 'demo-docs.example', fp: '11223344', created_at: now - 30 * DAY, rotate_by: now + 60 * DAY, revoked_at: null, retire_at: null, label: 'docs search', source: 'sample' },
    { id: 'k-aabbccdd', site: 'demo-app.example', fp: 'aabbccdd', created_at: now - 2 * 36e5, rotate_by: now + 88 * DAY, revoked_at: null, retire_at: null, label: 'app API', source: 'sample' },
  ];
  const log = [];
  let prev = GENESIS;
  for (const k of keys) {
    const row = { ts: k.created_at, event: 'register', fp: k.fp, site: k.site, note: 'sample' };
    const hash = null; // computed on first verify
    log.push({ seq: log.length + 1, ...row, prev, hash, label: 'sample' });
    prev = hash;
  }
  return { keys, log, seq: log.length, head: GENESIS, mode: 'sample' };
}
async function chainNow() {
  /* recompute the chain after every write, so head/prev stay honest */
  let prev = GENESIS;
  for (const r of REG.log) { r.prev = prev; r.hash = await rowHash(prev, r); prev = r.hash; }
  REG.head = prev;
  save();
}
function append(event, fp, site, note) {
  REG.log.push({ seq: REG.log.length + 1, ts: Date.now(), event, fp, site, note: note || '', label: 'studio' });
}
function appendNoiseLimitOk() { return true; }

/* ── register API (real Ingato when configured, local otherwise) ── */
const API = {
  async mode() {
    try { const r = await fetch('/api/registry/mode', { cache: 'no-store' }); if (r.ok) return await r.json(); } catch {}
    return { mode: 'local', reason: 'no backend' };
  },
  /* What the register holds. The page kept its own copy and never asked, so a register with a key in
     it rendered as "Nothing here yet" with the chain badge reading ok. */
  async state() {
    try {
      const r = await fetch('/api/registry/state', { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      return j && Array.isArray(j.keys) ? j : null;
    } catch { return null; }
  },
  /* A rotation or a revocation made in the page has to reach the register, or the page is showing a
     change the register never heard of: it looked like the key had rotated, and a reload said
     otherwise. Same shape as register: ask the register, fall back to this browser only when there
     is no register answering at all. */
  async rotate(payload) {
    try {
      const r = await fetch('/api/registry/rotate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => null);
      if (j && j.mode === 'ingato') return j;
      if (r.status === 404 || r.status === 405) return null;
      if (j && j.error) return { ok: false, mode: 'ingato', error: j.error };
    } catch {}
    return null;
  },
  async revoke(payload) {
    try {
      const r = await fetch('/api/registry/revoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => null);
      if (j && j.mode === 'ingato') return j;
      if (r.status === 404 || r.status === 405) return null;
      if (j && j.error) return { ok: false, mode: 'ingato', error: j.error };
    } catch {}
    return null;
  },
  async register(payload) {
    try {
      const r = await fetch('/api/registry/register', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (r.ok) { const j = await r.json(); if (j.mode === 'ingato') return j; }
    } catch {}
    return localRegister(payload);
  },
};

async function localRegister({ fp, site, rotate_by, note, label }) {
  const now = Date.now();
  const live = REG.keys.filter(k => k.site === site && status(k, now) !== 'revoked');
  if (live.length) return { ok: false, mode: 'local', error: `One key per site: ${site} already has a live key. Rotate it instead.` };
  if (REG.keys.some(k => k.fp === fp)) return { ok: false, mode: 'local', error: 'Fingerprint already registered' };
  const rotateBy = rotate_by ? Date.parse(rotate_by) : now + POLICY.maxAgeDays * DAY;
  if (!Number.isFinite(rotateBy)) return { ok: false, mode: 'local', error: 'rotate_by must be a date' };
  if (rotateBy <= now) return { ok: false, mode: 'local', error: 'rotate_by must be in the future' };
  if (rotateBy > now + POLICY.maxAgeDays * DAY) return { ok: false, mode: 'local', error: `Max key age policy: rotate_by is more than ${POLICY.maxAgeDays} days away` };
  const key = { id: 'k-' + fp, site, fp, created_at: now, rotate_by: rotateBy, revoked_at: null, retire_at: null, label: label || '', source: 'studio' };
  REG.keys.push(key);
  append('register', fp, site, note || 'rotate-by ' + new Date(rotateBy).toISOString().slice(0, 10));
  await chainNow();
  return { ok: true, mode: 'local', key, log: REG.log.length };
}

/* ── studio state ────────────────────────────────────────── */
const S = { bootstrap: '', accounts: [], account: null, perms: [], need: '', token: null, relay: false };

/* Names are Cloudflare's own permission-group names, because that is what the account
   returns and what the create call has to reference. Edit and Write are the same verb there. */
const PERMISSION_PRESETS = [
  { id: 'deploy-pages', match: /pages|deploy|site|static/i, scope: 'account', groups: ['Pages Read', 'Pages Write'], note: 'Publishes deployments and reads build logs.' },
  { id: 'read-analytics', match: /analytics|stats|traffic|read/i, scope: 'zone', groups: ['Analytics Read', 'Account Analytics Read'], note: 'Reads traffic numbers only. No writes.' },
  { id: 'r2', match: /r2|bucket|object|storage/i, scope: 'account', groups: ['Workers R2 Storage Read', 'Workers R2 Storage Write'], note: 'Reads and writes objects in the account’s buckets.' },
  { id: 'dns', match: /dns|record|domain/i, scope: 'zone', groups: ['DNS Read', 'DNS Write'], note: 'Edits DNS records for the zones you pick.' },
  { id: 'workers', match: /worker|function|script|edge/i, scope: 'account', groups: ['Workers Scripts Read', 'Workers Scripts Write'], note: 'Deploys and edits Worker scripts.' },
  { id: 'kv', match: /kv|key.?value|namespace/i, scope: 'account', groups: ['Workers KV Storage Read', 'Workers KV Storage Write'], note: 'Reads and writes KV namespaces.' },
];

function suggest(need) {
  const hits = PERMISSION_PRESETS.filter(p => p.match.test(need));
  const list = hits.length ? hits : [PERMISSION_PRESETS[0]];
  return list.flatMap(h => h.groups.map(g => ({ group: g, scope: h.scope, note: h.note })));
}

/* ── relay ───────────────────────────────────────────────── */
/* The relay sentence on this surface belongs to apps.js, which also decides whether the build is on
   the mock path. Two writers raced on it and whichever fetch resolved last won. This one records what
   the ping answered and writes no text. */
async function relayPing() {
  try {
    const r = await fetch('/api/cf/__ping', { cache: 'no-store' });
    if (!r.ok) throw new Error('no relay');
    const j = await r.json();
    S.relay = !!j.ok;
  } catch {
    S.relay = false;
  }
}
relayPing();

function relay(path, opts = {}) {
  return fetch('/api/cf/' + path.replace(/^\/+/, ''), {
    ...opts,
    headers: { ...(opts.headers || {}), authorization: 'Bearer ' + S.bootstrap, 'content-type': 'application/json' },
    cache: 'no-store',
  });
}

$('#bootstrap').addEventListener('input', e => { S.bootstrap = e.target.value.trim(); });
$('#bootstrap-clear').addEventListener('click', () => { S.bootstrap = ''; $('#bootstrap').value = ''; });

$('#btn-accounts').addEventListener('click', async () => {
  if (!S.bootstrap) return toast('Paste a bootstrap token first');
  const box = $('#accounts');
  box.hidden = false; box.innerHTML = '<p class="hint">Looking…</p>';
  try {
    const r = await relay('accounts');
    const j = await r.json();
    if (!r.ok) throw new Error(j?.errors?.[0]?.message || 'Cloudflare refused the token');
    S.accounts = j.result || [];
    if (!S.accounts.length) throw new Error('That token sees no accounts');
    box.innerHTML = '';
    S.accounts.forEach(a => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pick';
      b.innerHTML = `<span><strong>${esc(a.name)}</strong><small class="mono">${a.id}</small></span><span class="tag">choose</span>`;
      b.addEventListener('click', () => {
        S.account = a;
        $$('.pick', box).forEach(p => p.classList.remove('is-on'));
        b.classList.add('is-on');
        $('#review-account').textContent = a.name;
        step(2); reveal('#card-need');
        toast('Account selected: ' + a.name);
      });
      box.append(b);
    });
  } catch (e) {
    box.innerHTML = `<p class="hint">${esc(e.message)}. A token needs Account API Tokens: Edit and Account Settings: Read.</p>`;
  }
});

$('#btn-demo').addEventListener('click', () => {
  S.account = { id: '31a915f0c89229cace77490743ba4d4', name: 'Instinct (sample)' };
  S.accounts = [S.account];
  $('#review-account').textContent = S.account.name;
  step(2); reveal('#card-need');
  toast('Sample account. Nothing will be created on Cloudflare.');
});

/* ── steps ───────────────────────────────────────────────── */
function step(n) {
  $$('#steps li').forEach(li => {
    const i = +li.dataset.step;
    li.classList.toggle('is-on', i === n);
    li.classList.toggle('is-done', i < n);
  });
}
function reveal(sel) { $$('#surface-create .card').forEach(c => { if ('#' + c.id !== sel && c.id !== 'card-connect') c.hidden = true; }); $(sel).hidden = false; }

$$('#need-chips .chip').forEach(c => c.addEventListener('click', () => {
  const needs = {
    'deploy-pages': 'Deploy a Pages site from CI and read its build logs',
    'read-analytics': 'Read zone analytics for the last 30 days',
    r2: 'Write uploads to an R2 bucket',
    dns: 'Edit DNS records for one domain',
  };
  $('#need').value = needs[c.dataset.need] || '';
}));

$('#btn-suggest').addEventListener('click', () => {
  S.need = $('#need').value.trim();
  if (!S.need) return toast('Say what the token needs to do');
  S.perms = suggest(S.need);
  renderPerms();
  const slug = S.need.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 3).join('-');
  $('#token-name').value = slug || 'new-token';
  $('#reg-site').value = (slug || 'new-token').slice(0, 40);
  step(3); reveal('#card-review');
});

function renderPerms() {
  const t = $('#perm-table');
  t.innerHTML = '<div class="trow head"><span>Permission</span><span class="scope">Scope</span><span>Effect</span></div>';
  for (const p of S.perms) {
    const row = document.createElement('div');
    row.className = 'trow';
    row.innerHTML = `<span>${esc(p.group)}</span><span class="scope">${esc(p.scope)}</span><span class="tag">allow</span>`;
    t.append(row);
  }
}

$('#btn-back-need').addEventListener('click', () => { step(2); reveal('#card-need'); });

/* ── create ──────────────────────────────────────────────── */
$('#btn-create').addEventListener('click', async () => {
  const name = $('#token-name').value.trim() || 'new-token';
  const days = Number($('#rotate-days').value);
  const site = ($('#reg-site').value.trim() || name).toLowerCase().replace(/[^a-z0-9.-]/g, '-').slice(0, 63);
  const expires_on = new Date(Date.now() + days * DAY).toISOString();

  if (!S.mock && (!S.bootstrap || !S.relay)) return demoToken(name, days, site);

  const btn = $('#btn-create');
  btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const groups = await permissionIds(S.perms.map(p => p.group));
    const resources = {};
    const acctRes = `com.cloudflare.api.account.${S.account.id}`;
    for (const p of S.perms) {
      if (p.scope === 'account') resources[acctRes] = '*';
      else resources['com.cloudflare.api.account.zone.*'] = '*';
    }
    const body = { name, policies: [{ effect: 'allow', resources, permission_groups: groups }], expires_on };
    const r = await relay(`accounts/${S.account.id}/tokens`, { method: 'POST', body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j?.errors?.[0]?.message || 'Cloudflare refused the create');
    const t = j.result;
    const fp = await fingerprint(t.value);
    S.token = { id: t.id, value: t.value, name, site, fp, expires_on: t.expires_on || expires_on, account: S.account };
    showToken();
  } catch (e) {
    toast(e.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Create token';
  }
});

async function permissionIds(names) {
  const r = await relay('user/tokens/permission_groups?per_page=200');
  const j = await r.json();
  const all = (j.result || []).flatMap(g => (g.scopes ? [g] : [g]));
  const norm = n => String(n).toLowerCase()
    .replace(/^cloudflare\s+/, '')
    .replace(/:\s*(edit|write)$/, ' write')
    .replace(/:\s*read$/, ' read')
    .replace(/\s+/g, ' ')
    .trim();
  const byName = new Map(all.map(g => [norm(g.name), g.id]));
  const out = [];
  for (const n of names) {
    const id = byName.get(norm(n));
    if (id) out.push({ id });
  }
  if (!out.length) throw new Error('No matching permission group on that account');
  return out;
}

function demoToken(name, days, site) {
  const fake = 'demo_' + Array.from(crypto.getRandomValues(new Uint8Array(18))).map(b => b.toString(16).padStart(2, '0')).join('');
  fingerprint(fake).then(fp => {
    S.token = { id: 'demo-' + fp, value: fake, name, site, fp, expires_on: new Date(Date.now() + days * DAY).toISOString(), account: S.account || { id: 'sample', name: 'Sample' }, demo: true };
    showToken();
  });
}

async function showToken() {
  const t = S.token;
  $('#token-value').textContent = t.value;
  $('#token-created-at').textContent = t.demo ? 'sample token' : 'created just now';
  $('#token-facts').innerHTML = `
    <dt>Fingerprint</dt><dd class="mono">${t.fp}</dd>
    <dt>Token id</dt><dd class="mono">${esc(t.id)}</dd>
    <dt>Account</dt><dd>${esc(t.account?.name || '—')}</dd>
    <dt>Expires</dt><dd>${new Date(t.expires_on).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</dd>
    <dt>Permissions</dt><dd>${S.perms.map(p => esc(p.group)).join('<br>') || '—'}</dd>`;
  const strip = $('#register-strip'), note = $('#register-note'), btn = $('#btn-register');
  strip.classList.remove('is-ok');
  note.textContent = 'not registered yet';
  btn.disabled = false; btn.textContent = 'Register in Ingato';
  step(4); reveal('#card-token');
  if (t.demo) note.textContent = 'sample token — registering writes to the local register only';
}

$('#btn-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#token-value').textContent); toast('Copied. This is the only copy.'); }
  catch { toast('Select the value and copy it manually'); }
});

$('#btn-register').addEventListener('click', async () => {
  const t = S.token; if (!t) return;
  const btn = $('#btn-register');
  btn.disabled = true; btn.textContent = 'Registering…';
  const res = await API.register({
    fp: t.fp, site: t.site, rotate_by: t.expires_on,
    label: t.name, token_id: t.id, account_id: t.account?.id,
    note: `${t.name} · ${t.account?.name || ''}`.trim(),
  });
  if (res.ok) {
    $('#register-strip').classList.add('is-ok');
    $('#register-note').textContent = `registered · ${t.site} · rotate by ${new Date(t.expires_on).toLocaleDateString()}`;
    btn.textContent = 'Registered';
    toast(res.mode === 'ingato' ? 'Registered in Ingato' : 'Registered in the local register');
    renderRegistry();
  } else {
    btn.disabled = false; btn.textContent = 'Try again';
    toast(res.error || 'Could not register');
    $('#register-note').textContent = res.error || 'registration failed';
  }
});

$('#btn-again').addEventListener('click', () => { step(2); reveal('#card-need'); $('#need').value = ''; });
$('#btn-goto-registry').addEventListener('click', () => show('registry'));

/* ── registry surface ────────────────────────────────────── */
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const fmtDate = ms => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
const daysLeft = (ms, now) => Math.ceil((ms - now) / DAY);

let FILTER = 'all', SEARCH = '';

function matches(k, now) {
  const st = status(k, now);
  const dueSoon = st === 'due_soon' || (st === 'active' && k.rotate_by - now <= POLICY.reminderDays * DAY);
  const f = FILTER === 'all' ? true : FILTER === 'soon' ? dueSoon : FILTER === 'overdue' ? st === 'overdue' : st === 'revoked' || st === 'retiring';
  const q = SEARCH.trim().toLowerCase();
  const s = !q || k.site.includes(q) || (k.label || '').toLowerCase().includes(q) || k.fp.includes(q);
  return f && s;
}

const KEY_ICON = '<svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-key"/></svg>';
function renderHome(keys, counts, now) {
  const pin = $('#home-pinned'), all = $('#home-all');
  if (!pin || !all) return;
  /* An empty register shows the three ways in, not two empty sections. */
  const first = $('#home-first'), pinTitle = $('#home-pinned-title'), allTitle = $('#home-all-title');
  const empty = keys.length === 0;
  if (first) first.hidden = !empty;
  if (pinTitle) pinTitle.hidden = empty;
  if (allTitle) allTitle.hidden = empty;
  const recent = [...keys].sort((a, b) => b.created_at - a.created_at).slice(0, 3);
  pin.innerHTML = '';
  if (recent.length === 0) {
    pin.innerHTML = '';
  }
  for (const k of recent) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pin';
    const st = status(k, now);
    b.innerHTML = `<span class="tile">${KEY_ICON}</span><span class="pin-txt"><b>${esc(k.site)}</b><span>${st === 'active' ? 'rotate by ' + fmtDate(k.rotate_by) : st + ' · was due ' + fmtDate(k.rotate_by)}</span></span>`;
    b.addEventListener('click', () => { show('registry'); openDetail(k); });
    pin.append(b);
  }
  all.innerHTML = '';
  for (const k of keys) {
    const st = status(k, now);
    const soon = st === 'active' && k.rotate_by - now <= POLICY.reminderDays * DAY;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'allkey';
    b.innerHTML = `<span class="tile">${KEY_ICON}</span><span>${esc(k.site)}</span><span class="st ${soon ? 'soon' : st}"></span>`;
    b.addEventListener('click', () => { show('registry'); openDetail(k); });
    all.append(b);
  }
}

function renderRegistry() {
  const now = Date.now();
  const keys = [...REG.keys].sort((a, b) => a.site.localeCompare(b.site));
  const counts = { active: 0, soon: 0, overdue: 0 };
  for (const k of keys) {
    const s = status(k, now);
    if (activeLike(s)) { counts.active++; if (s === 'due_soon' || k.rotate_by - now <= POLICY.reminderDays * DAY) counts.soon++; }
    else if (s === 'overdue') counts.overdue++;
  }
  if (LIVE.on && REG.counts) {
    counts.active = Number(REG.counts.active) || 0;
    counts.soon = Number(REG.counts.due_soon) || 0;
    counts.overdue = Number(REG.counts.overdue) || 0;
  }
  $('#stat-active').textContent = counts.active;
  $('#stat-soon').textContent = counts.soon;
  $('#stat-overdue').textContent = counts.overdue;

  const list = $('#keylist');
  list.innerHTML = '';
  const shown = keys.filter(k => matches(k, now));
  $('#keys-empty').hidden = !(keys.length === 0 || shown.length === 0);
  if (shown.length === 0) {
    $('#keys-empty').querySelector('.empty-title').textContent = keys.length ? 'Nothing matches that filter' : 'Nothing here yet';
  }
  for (const k of shown) {
    const st = status(k, now);
    const dueSoon = st === 'active' && k.rotate_by - now <= POLICY.reminderDays * DAY;
    const b = document.createElement('div');
    b.className = 'key'; b.setAttribute('role', 'listitem'); b.tabIndex = 0;
    b.innerHTML = `
      <span class="key-top"><span class="key-site">${esc(k.site)}</span><span class="pill ${dueSoon ? 'soon' : st}">${dueSoon ? 'due soon' : st}</span></span>
      <span class="key-meta"><span class="mono">${k.fp}</span><span>rotate by ${fmtDate(k.rotate_by)}</span>${k.label ? `<span>${esc(k.label)}</span>` : ''}</span>
      <button class="key-acts" type="button" aria-label="Actions for ${esc(k.site)}" aria-haspopup="menu" data-key-acts="${k.fp}"><svg class="ic ic-18" aria-hidden="true"><use href="/assets/icons.svg#ic-more"/></svg></button>`;
    b.addEventListener('click', e => { if (e.target.closest('.key-acts')) return; openDetail(k); });
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(k); } });
    list.append(b);
  }
  renderHome(keys, counts, now);
  /* Only a page actually running on sample data says so. An empty register is empty, not sample, and
     a register that answered is named as the register rather than as this browser. */
  renderSource();
  { const rs = $('#rail-sample'); if (rs) rs.hidden = rowsFrom() !== 'sample'; }
  const chainPill = $('#stat-chain');
  if (LIVE.on && REG.chain && chainPill) chainPill.textContent = REG.chain.ok ? 'ok' : 'broken';
  else verifyChain(true);
  renderReminders();
  renderFacts();
}

/* The headline facts and the two badges. They were literal dashes and a static zero: nothing wrote
   them, so the page said "keys —" with a key in the register, and a badge of 0 that was never a count. */
function renderFacts() {
  const total = Number((REG.counts && REG.counts.total) ?? REG.keys.length);
  const soon = Number((REG.counts && REG.counts.due_soon) ?? 0);
  const hfKeys = $('#hf-keys'); if (hfKeys) hfKeys.textContent = String(total);
  const hfSoon = $('#hf-soon'); if (hfSoon) hfSoon.textContent = String(soon);
  const navCount = $('#nav-count'); if (navCount) navCount.textContent = String(total);
  const drawerCount = $('#drawer-count'); if (drawerCount) drawerCount.textContent = String(total);
}

$$('#filter-seg button').forEach(b => b.addEventListener('click', () => {
  FILTER = b.dataset.filter;
  $$('#filter-seg button').forEach(x => x.classList.toggle('is-on', x === b));
  renderRegistry();
}));
const _hs = $('#home-search');
if (_hs) _hs.addEventListener('keydown', e => { if (e.key === 'Enter') { SEARCH = _hs.value; const rs = $('#search'); if (rs) rs.value = _hs.value; show('registry'); renderRegistry(); } });
$('#search').addEventListener('input', e => { SEARCH = e.target.value; renderRegistry(); });
$$('[data-goto]').forEach(b => b.addEventListener('click', () => show(b.dataset.goto)));
$$('.rail-search').forEach(b => b.addEventListener('click', () => { show('registry'); setTimeout(() => $('#search')?.focus(), 60); }));
$('#btn-empty-create').addEventListener('click', () => show('create'));

function fmtSpan(ms) {
  if (!Number.isFinite(ms)) return '';
  const h = Math.max(0, Math.round(ms / 36e5));
  return h >= 48 ? `${Math.round(h / 24)} days` : `${h} h`;
}

function renderReminders() {
  const el = $('#reminders'); if (!el) return;
  const list = (REG.reminders || []).filter(r => r && r.kind);
  if (!LIVE.on || !list.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = list.slice(0, 5).map(r => {
    const kind = String(r.kind);
    const word = kind === 'retiring' ? 'retiring' : kind === 'overdue' ? 'overdue' : 'due soon';
    const when = kind === 'retiring' ? `stops in ${fmtSpan(r.stops_in_ms)}`
      : kind === 'overdue' ? 'past its rotate-by date' : `due in ${fmtSpan(r.due_in_ms)}`;
    return `<button class="reminder" type="button" data-fp="${esc(r.fp)}"><span class="pill ${kind === 'retiring' ? 'retiring' : kind === 'overdue' ? 'overdue' : 'soon'}">${word}</span><span class="r-site">${esc(r.site || '')}</span><span class="mono">${esc(r.fp)}</span><span class="hint">${when}</span></button>`;
  }).join('');
  el.querySelectorAll('.reminder').forEach(b => b.addEventListener('click', () => {
    const k = REG.keys.find(x => x.fp === b.dataset.fp);
    if (k) { show('registry'); openDetail(k); }
  }));
}

function openDetail(k) {
  const now = Date.now();
  $('#detail').hidden = false;
  $('#detail-title').textContent = k.site;
  const st = status(k, now);
  /* A retiring key is judged by when it stops, not by its rotate-by date, and a replaced key says
     which fingerprint replaced it. Both come from the register. */
  const stops = k.stops_at ?? k.retire_at ?? null;
  /* stamp(), not when(): when() is a local helper of another renderer and the global of that name
     answers with an object, which is how a revoked key came to read "stopped [object Observable]". */
  const statusLine = st === 'retiring' && stops ? `retiring · stops ${stamp(stops)}`
    : st === 'revoked' && stops ? `revoked · stopped ${stamp(stops)}`
    : `${st} · ${daysLeft(k.rotate_by, now)} days to rotate-by`;
  $('#detail-facts').innerHTML = `
    <dt>Fingerprint</dt><dd class="mono">${k.fp}</dd>
    <dt>Status</dt><dd>${statusLine}</dd>
    <dt>Created</dt><dd>${fmtDate(k.created_at)}</dd>
    <dt>Rotate by</dt><dd>${fmtDate(k.rotate_by)}</dd>
    ${k.replaced_by ? `<dt>Replaced by</dt><dd class="mono">${esc(k.replaced_by)}</dd>` : ''}
    <dt>Source</dt><dd>${esc(k.label || k.source || 'studio')}</dd>`;
  const log = REG.log.filter(r => r.fp === k.fp || r.site === k.site).slice(-12).reverse();
  $('#detail-log').innerHTML = log.map(r => `
    <div class="logrow"><span class="ev">${esc(r.event)}</span><span class="ts">${stamp(r.ts)}</span><span>${esc(r.note || '')}</span></div>`).join('') || '<p class="hint">No entries.</p>';
  $('#detail').dataset.fp = k.fp;
  $('#ping-result').textContent = '';
  $('#rotate-panel').hidden = true;
  $('#revoke-panel').hidden = true;
  $('#detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

$('#detail-close').addEventListener('click', () => { $('#detail').hidden = true; });

$('#btn-ping').addEventListener('click', async () => {
  const fp = $('#detail').dataset.fp;
  const k = REG.keys.find(x => x.fp === fp); if (!k) return;
  const now = Date.now();
  const s = status(k, now);
  const ok = s === 'active' || s === 'retiring';
  append(ok ? 'ping-ok' : 'ping-denied', fp, k.site, s);
  await chainNow();
  const answer = ok
    ? `Ping ok · ${s}. Fingerprint on file, value not held — the register can only answer by date.`
    : `Ping refused · ${s}. Rotate the key before it is used again.`;
  renderRegistry(); openDetail(k);
  $('#ping-result').textContent = answer;   /* after the re-render, which clears it */
});

$('#btn-rotate').addEventListener('click', () => { $('#revoke-panel').hidden = true; $('#rotate-panel').hidden = false; });
$('#btn-rotate-cancel').addEventListener('click', () => { $('#rotate-panel').hidden = true; });

$('#btn-rotate-confirm').addEventListener('click', async () => {
  const fp = $('#detail').dataset.fp;
  const k = REG.keys.find(x => x.fp === fp); if (!k) return;
  const now = Date.now();
  if (['revoked', 'retiring'].includes(status(k, now))) return toast('Key is already ' + status(k, now));
  const overlapHours = Number($('#overlap').value);
  const newFp = Array.from(crypto.getRandomValues(new Uint8Array(4))).map(b => b.toString(16).padStart(2, '0')).join('');
  /* The register is the record. If it answers, its rotation is the one that happened. */
  const reg = await API.rotate({ fp, new_fp: newFp, overlap_hours: overlapHours });
  if (reg) {
    if (!reg.ok) return toast(reg.error || 'the register refused the rotation');
    await pullState();
    $('#rotate-panel').hidden = true;
    toast(overlapHours ? `Rotated in the register. Old key stops in ${overlapHours} h.` : 'Rotated in the register.');
    renderRegistry(); openDetail(REG.keys.find(x => x.fp === newFp) || newFp);
    return;
  }
  const retire = now + overlapHours * 36e5;
  k.retire_at = retire; k.replaced_by = newFp;
  REG.keys.push({ id: 'k-' + newFp, site: k.site, fp: newFp, created_at: now, rotate_by: now + POLICY.maxAgeDays * DAY, revoked_at: null, retire_at: null, label: k.label, source: 'studio' });
  append('rotate', newFp, k.site, `replaces ${fp}; old key works for ${overlapHours}h`);
  await chainNow();
  toast(overlapHours ? `Rotated. Old key stops in ${overlapHours} h.` : 'Rotated. Old key stops now.');
  renderRegistry(); openDetail(k);
});

$('#btn-revoke').addEventListener('click', () => { $('#rotate-panel').hidden = true; $('#revoke-panel').hidden = false; });
$('#btn-revoke-cancel').addEventListener('click', () => { $('#revoke-panel').hidden = true; });

$('#btn-revoke-confirm').addEventListener('click', async () => {
  const fp = $('#detail').dataset.fp;
  const k = REG.keys.find(x => x.fp === fp); if (!k) return;
  const now = Date.now();
  if (status(k, now) === 'revoked') return toast('Already revoked');
  const reg = await API.revoke({ fp, overlap_hours: 0 });
  if (reg) {
    if (!reg.ok) return toast(reg.error || 'the register refused the revocation');
    await pullState();
    $('#revoke-panel').hidden = true;
    toast('Revoked in the register.');
    renderRegistry(); openDetail(REG.keys.find(x => x.fp === fp) || fp);
    return;
  }
  k.revoked_at = now; k.retire_at = now;
  append('revoke', fp, k.site, 'immediate');
  await chainNow();
  toast('Revoked.');
  renderRegistry(); openDetail(k);
});

async function verifyChain(quiet) {
  const pill = $('#stat-chain');
  /* When the register has answered for its own chain, that answer is the one to show. The page used
     to ignore it and recompute locally over rows that arrive newest first, so the walk started at the
     newest row, mismatched immediately, and the pill read "broken" while the server said ok. */
  if (REG.chain && typeof REG.chain.ok === 'boolean') {
    if (pill) pill.textContent = REG.chain.ok ? 'ok' : 'broken';
    if (!quiet) toast(REG.chain.ok ? `Chain ok · ${REG.chain.count} rows` : 'Chain broken at row ' + (REG.chain.brokenAt ?? '?'));
    return;
  }
  /* A local walk is the fallback for a browser copy, and it has to run oldest first. */
  const rows = [...REG.log].sort((a, b) => Number(a.seq) - Number(b.seq));
  let prev = GENESIS, broken = null;
  for (const r of rows) {
    const h = await rowHash(prev, r);
    if (r.hash && r.hash !== h) { broken = r.seq; break; }
    prev = h;
  }
  const ok = !broken;
  if (pill) pill.textContent = ok ? 'ok' : 'broken';
  if (!quiet) toast(ok ? `Chain ok · ${rows.length} rows` : `Chain broken at row ${broken}`);
}

$('#btn-verify').addEventListener('click', () => verifyChain(false));
/* Export is bound once, in apps.js: it writes the whole register — keys, log, head, mode, policy —
   and names the register that answered. This file used to bind the same button to a log-only file,
   so one click downloaded two different exports. */


/* ── boot ────────────────────────────────────────────────── */
{ const fh = $('#foot-host'); if (fh) fh.textContent = location.host; }
chainNow().then(() => renderRegistry());
/* The register is the source of keys; this page's copy is a cache of it. Adopt what it answers, so a
   key registered elsewhere shows here, and an unreachable register reads as unreachable rather than
   as an empty one. */
async function pullState() {
  const st = await API.state();
  /* The pull is the only thing that decides whether these rows are the register's or this browser's,
     so it is the only thing that moves the caption. */
  if (!st) { PULL.state = 'failed'; renderSource(); renderLogSource(); return false; }
  PULL.state = 'ok';
  REG = {
    keys: st.keys, log: st.log || [], seq: (st.log || []).length,
    head: (st.log && st.log[0] && st.log[0].hash) || GENESIS,
    mode: 'ingato', counts: st.counts || null, policy: st.policy || null,
    /* The server verifies its own chain and says so here. Keeping that answer is the difference
       between the pill reporting the register's chain and the page guessing at it. */
    chain: st.chain && typeof st.chain.ok === 'boolean' ? st.chain : null,
  };
  save();
  renderRegistry();
  try { renderLogList(); } catch {}
  renderLogSource();
  const e = $('#lf-entries'); if (e) e.textContent = String(REG.log.length);
  const h = $('#lf-head'); if (h) h.textContent = String(REG.head || '').slice(0, 10);
  return true;
}
pullState();

/* -- the two module surfaces (alerts, import) take four things from this file and nothing else, so
   neither of them can reach into the register directly: they ask the same API this shell uses. -- */
window.IngatoApp = { esc, policy: POLICY, toast, day: DAY };

/* -- the module surfaces (alerts, import, leaks) take four things from this file and nothing else,
   so none of them reaches into the register directly: they ask the same API this shell uses. -- */
window.IngatoApp = { esc, policy: POLICY, toast, day: DAY };
