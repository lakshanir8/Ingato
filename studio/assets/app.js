/* Ingato Studio — one shell, two surfaces.
   Studio: creates a Cloudflare API token through this site's relay (the value never leaves the tab).
   Register: Ingato's rules, verbatim in spirit — POLICY, status() from the clock, one live key per site,
   hash-chained log. In this build the register is a local store; the merged build swaps the store for
   Ingato's functions/_lib/core.js on D1, unchanged. */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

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
}
(function initTheme() {
  const p = new URLSearchParams(location.search).get('theme');
  const stored = localStorage.getItem('ingato-studio-theme');
  const t = p || stored || 'system';
  setTheme(THEMES.includes(t) ? t : 'system', false);
})();
$$('[data-theme-set]').forEach(b => b.addEventListener('click', () => { setTheme(b.dataset.themeSet); markTheme(); }));
function markTheme(){ const cur = document.documentElement.dataset.theme || 'system';
  $$('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === cur))); }
markTheme();
const _tc = $('#theme-cycle');
if (_tc) _tc.addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme || 'system';
  setTheme(THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]);
});

/* ── surfaces ─────────────────────────────────────────────── */
const TITLES = { home: 'My apps', account: 'My account', activity: 'Activity', create: 'Create', registry: 'Register', alerts: 'Alerts', import: 'Import', log: 'Audit log', policy: 'Policy', settings: 'Configuration', groups: 'Groups', apis: 'APIs' };
function show(surface) {
  $$('.surface').forEach(s => { s.hidden = s.id !== 'surface-' + surface; });
  $$('[data-surface]').forEach(b => b.classList.toggle('is-on', b.dataset.surface === surface));
  const tb = $('#tb-title'); if (tb) tb.textContent = TITLES[surface] || 'Ingato Studio';
  const dock = $('#dock');
  if (dock) {
    /* four slots: Home, Create, Register, More — Log, Policy and Settings live behind More */
    const slot = { home: 0, create: 1, registry: 2, alerts: 3, import: 3, account: 3, activity: 3, log: 3, policy: 3, settings: 3, groups: 3, apis: 3 }[surface];
    if (slot >= 0) dock.style.setProperty('--i', slot);
    [...dock.querySelectorAll('.dock-item')].forEach((b, i) => b.classList.toggle('is-on', i === slot));
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
  history.replaceState(null, '', '#' + surface);
  if (typeof syncFade === 'function') setTimeout(syncFade, 0);
}
$$('[data-surface]').forEach(b => b.addEventListener('click', () => show(b.dataset.surface)));
show((location.hash || '#home').slice(1));
{ const q = new URLSearchParams(location.search); const sc = Number(q.get('scroll') || 0);
  if (sc > 0) setTimeout(() => window.scrollTo(0, sc), 120); }

/* ── the phone ground fade under the pill only exists on a page that scrolls ── */
function syncFade() {
  const sc = document.scrollingElement;
  document.body.classList.toggle('no-fade', !sc || sc.scrollHeight <= innerHeight + 8);
}
addEventListener('resize', syncFade);
setTimeout(syncFade, 80);

/* ── dock: hide on scroll down, return on any upward scroll ──
   One switch. It now defaults to false because HIG tab bars say "Make sure the tab bar is
   visible when people navigate to different sections of your app. If you hide the tab bar,
   people can forget which area of the app they're in." Set it to true to get the
   hide-on-scroll behaviour back; nothing else changes. */
const DOCK_HIDE_ON_SCROLL = false;
(() => {
  const dock = $('#dock');
  if (!dock || !DOCK_HIDE_ON_SCROLL) return;
  let last = window.scrollY, hidden = false;
  const typing = () => {
    const a = document.activeElement;
    return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  };
  const show = () => { if (hidden) { dock.classList.remove('is-hidden'); document.body.classList.remove('dock-away'); hidden = false; } };
  const hide = () => { if (!hidden) { dock.classList.add('is-hidden'); document.body.classList.add('dock-away'); hidden = true; } };
  /* Direction is taken from each scroll event's own delta, not from a value read
     inside a rAF: a jump (anchor, restored scroll, script) can fire two events
     before the frame runs, and reading scrollY there made a downward jump followed
     by an upward one stay hidden. */
  addEventListener('scroll', () => {
    const y = window.scrollY, d = y - last;
    last = y;
    if (Math.abs(d) < 6) return;
    if (typing() || y < 40) { show(); return; }
    if (d > 0) hide(); else show();
  }, { passive: true });
  addEventListener('focusin', show);
  addEventListener('resize', () => { if (window.innerHeight < 480) show(); });
})();

/* ── More sheet: Log, Policy, Settings behind the pill's fourth slot ── */
(() => {
  const dock = $('#dock'), more = $('#dock-more'), sheet = $('#dock-sheet'), scrim = $('#dock-scrim');
  if (!dock || !more || !sheet || !scrim) return;
  const rows = [...sheet.querySelectorAll('.dock-row')];
  const isOpen = () => !sheet.hidden;
  function open() {
    sheet.hidden = false; scrim.hidden = false;
    requestAnimationFrame(() => { sheet.classList.add('is-open'); scrim.classList.add('is-open'); });
    more.setAttribute('aria-expanded', 'true');
    dock.classList.remove('is-hidden');
    const panel = sheet.querySelector('.dock-sheet-panel');
    if (panel) panel.focus({ preventScroll: true });
  }
  function close(refocus) {
    sheet.classList.remove('is-open'); scrim.classList.remove('is-open');
    more.setAttribute('aria-expanded', 'false');
    setTimeout(() => { sheet.hidden = true; scrim.hidden = true; }, 180);
    if (refocus) more.focus({ preventScroll: true });
  }
  more.addEventListener('click', () => { isOpen() ? close(true) : open(); });
  scrim.addEventListener('click', () => close(true));
  rows.forEach(r => r.addEventListener('click', () => { show(r.dataset.surface); close(false); }));
  addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) { e.preventDefault(); close(true); } });
  /* a tap outside the sheet panel, inside the sheet box, closes it too */
  sheet.addEventListener('click', e => { if (e.target === sheet) close(true); });

  /* HIG sheets: "Support swiping to dismiss a sheet. People expect to swipe vertically to
     dismiss a sheet instead of tapping a dismiss button." A downward drag on the panel follows
     the finger and closes past 72px, or on a short fast flick; anything less springs back. */
  const panel = sheet.querySelector('.dock-sheet-panel');
  if (panel) {
    let y0 = null, dy = 0, t0 = 0, dragged = false;
    const setY = v => { sheet.style.transition = 'none'; sheet.style.transform = `translateY(${Math.max(0, v)}px)`; };
    const reset = () => { sheet.style.transition = ''; sheet.style.transform = ''; };
    panel.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;      /* a mouse drags selections, not sheets */
      y0 = e.clientY; dy = 0; dragged = false; t0 = Date.now();
    });
    addEventListener('pointermove', e => {
      if (y0 === null) return;
      dy = e.clientY - y0;
      if (dy > 8) dragged = true;
      if (dragged) setY(dy);
    }, { passive: true });
    const endDrag = () => {
      if (y0 === null) return;
      const fast = dy > 24 && Date.now() - t0 < 260;
      y0 = null;
      if (dy > 72 || fast) { reset(); close(true); }
      else reset();
      if (dragged) {           /* a drag must not also activate the row under the finger */
        panel.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
      }
      dy = 0; dragged = false;
    };
    addEventListener('pointerup', endDrag);
    addEventListener('pointercancel', endDrag);
  }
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
const status = (k, now) => {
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

function load() {
  try { const r = JSON.parse(localStorage.getItem(STORE_KEY)); if (r && Array.isArray(r.keys)) return r; } catch {}
  return seed();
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
  /* When a register is behind this page it owns the chain: its rows carry seq, ts, event, fp, site,
     note and hash, with no prev (prev exists only in the export), and its head is the truth. */
  if (LIVE.on) { save(); return; }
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
  /* A rotation is two calls: the studio mints the replacement, then this posts the new digest.
     If this call fails the value is still on screen and the same button retries it; a retry after
     a success answers 409 already registered, which is the safe outcome and is treated as done. */
  async rotate(p) {
    /* Body: fp is the 8-character display fingerprint of the OLD key; the new side is new_fp (8) or
       new_fp_full (64, preferred). label, scope, token_id and account_id are optional and inherit.
       Answer: { ok, mode, old, new, old_stops_at, key }. code is always null, so branch on status
       and on the text: 404 unknown fingerprint, 409 already revoked or already on file, 422 a field
       is wrong, 403 origin, 503 the log row failed and the rotation was undone. */
    let r, raw;
    try {
      r = await fetch('/api/registry/rotate', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p),
      });
      raw = await r.text();
    } catch { return { ok: false, offline: true, mode: 'local', error: 'no backend' }; }
    let j = null; try { j = JSON.parse(raw); } catch { j = null; }
    if (!j) return { ok: false, offline: true, mode: 'local', error: 'no backend' };
    if (r.ok) return { ok: true, mode: 'ingato', ...j };
    const msg = j.error || `rotate refused (${r.status})`;
    if (r.status === 404 && /not found/i.test(msg)) return { ok: false, offline: true, mode: 'local', error: 'no backend' };
    if (r.status === 409 && /already (on file|registered)/i.test(msg)) return { ...j, ok: true, mode: 'ingato', already: true };
    return { ok: false, mode: 'ingato', status: r.status, error: msg };
  },
  /* The register's own view: { now, policy, statuses, keys, counts, reminders, log, chain }.
     Anything that is not that shape means there is no register behind this deployment. */
  async state() {
    let r, raw;
    try { r = await fetch('/api/registry/state', { cache: 'no-store' }); raw = await r.text(); }
    catch { return { ok: false, offline: true, error: 'no register connected' }; }
    let j = null; try { j = JSON.parse(raw); } catch { j = null; }
    if (!j || !Array.isArray(j.keys)) return { ok: false, offline: true, error: (j && j.error) || 'no register connected' };
    if (!r.ok) return { ok: false, status: r.status, error: j.error || 'state refused' };
    return { ok: true, state: j };
  },
  async ping(fp) {
    try {
      const r = await fetch('/api/registry/ping', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fp }) });
      const j = await r.json().catch(() => ({}));
      return { ...j, ok: r.ok && j.ok !== false, status: j.status, http: r.status };
    } catch { return { ok: false, error: 'no register connected' }; }
  },
  async chain() {
    try {
      const r = await fetch('/api/registry/log/verify', { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      return { ...j, http: r.status };
    } catch { return { ok: false, error: 'no register connected' }; }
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

/* ── the register is the truth, the browser copy is its cache ── */
const LIVE = { on: false, reason: 'reading the register', at: 0 };

function adoptState(st) {
  const keys = (st.keys || []).map(k => ({ ...k,
    rotate_by: Number(k.rotate_by) || 0, created_at: Number(k.created_at) || 0,
    revoked_at: k.revoked_at ?? null, retire_at: k.retire_at ?? null, replaced_by: k.replaced_by ?? null }));
  REG.keys = keys;
  if (Array.isArray(st.log) && st.log.length) {
    /* Seven fields, exactly: seq, ts, event, fp, site, note, hash. ts is epoch milliseconds. */
    REG.log = st.log.slice()
      .sort((a, b) => (a.seq || 0) - (b.seq || 0))
      .map(r => ({ seq: r.seq, ts: Number(r.ts) || 0, event: r.event, fp: r.fp, site: r.site,
                   note: r.note || '', hash: r.hash }));
  }
  REG.mode = 'ingato';
  REG.counts = st.counts || null;
  REG.chain = st.chain || null;
  REG.policy = st.policy || null;
  REG.serverNow = Number(st.now) || Date.now();
  if (st.chain && st.chain.head) REG.head = st.chain.head;
  LIVE.on = true; LIVE.reason = ''; LIVE.at = Date.now();
  save();   /* the browser copy is now a cache of what the register said */
}

function sigOf() {
  return (REG.keys || []).map(k => [k.fp, k.revoked_at || 0, k.retire_at || 0, k.rotate_by || 0].join(':')).join('|')
    + '#' + (REG.head || '');
}

async function refresh() {
  const r = await API.state();
  if (r.ok) adoptState(r.state);
  else { LIVE.on = false; LIVE.reason = r.error || 'register unreachable'; }
  paintSource(); renderRegistry(); renderLog();
  return r;
}

function startReconcile() {
  if (startReconcile.timer) clearInterval(startReconcile.timer);
  startReconcile.timer = setInterval(async () => {
    if (document.hidden) return;
    const before = sigOf();
    const r = await API.state();
    if (r.ok) {
      adoptState(r.state);
      if (sigOf() !== before) { paintSource(); renderRegistry(); renderLog(); }  /* only when it changed */
      else paintSource();
    } else if (LIVE.on) {
      LIVE.on = false; LIVE.reason = r.error || 'register unreachable'; paintSource();
    }
  }, 60000);
}

function paintSource(sample) {
  const el = $('#registry-source'); if (!el) return;
  const local = sample === undefined
    ? (REG.mode === 'sample' || !REG.keys.some(k => k.source === 'studio'))
    : sample;
  if (MODE && MODE.mode === 'ingato' && MODE.reachable !== false) {
    /* provider is mock, live or locked: locked is the live flag set without the authorisation flag,
       so it must never read as live. */
    const p = MODE.provider === 'live' ? 'live' : MODE.provider === 'locked' ? 'locked' : 'mock';
    el.textContent = [p, MODE.store].filter(Boolean).join(' · ') + (LIVE.on ? '' : ' · cache');
    el.dataset.stale = LIVE.on ? '0' : '1';
    el.title = LIVE.on ? 'Read from the register just now' : 'The register did not answer: ' + (LIVE.reason || 'unreachable') + '. This is the cached copy in this browser.';
  } else {
    el.textContent = local ? 'sample register' : 'local register (this browser)';
    el.dataset.stale = '0';
    el.title = 'No register behind this deployment. Keys live in this browser only.';
  }
}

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

async function applyRotate(rot, t, res) {
  const now = Date.now();
  const newFp = res.new || t.fp;
  const old = REG.keys.find(x => x.fp === rot.old);
  /* old_stops_at is the register's own answer in epoch ms; the local estimate only stands in when
     there was no register to ask. */
  const stops = Number.isFinite(res.old_stops_at) ? res.old_stops_at : now + (rot.overlapHours || 0) * 36e5;
  if (old) { old.retire_at = stops; old.replaced_by = newFp; }
  if (res.key && res.key.fp) {
    if (!REG.keys.some(x => x.fp === res.key.fp)) REG.keys.push({ ...res.key, source: res.key.source || 'studio' });
  } else if (!REG.keys.some(x => x.fp === newFp)) {
    REG.keys.push({ id: 'k-' + newFp, site: t.site, fp: newFp, created_at: now,
      rotate_by: Date.parse(t.expires_on) || now + POLICY.maxAgeDays * DAY,
      revoked_at: null, retire_at: null, label: t.name || (old && old.label) || '', source: 'studio' });
  }
  append('rotate', newFp, t.site, `replaces ${rot.old}; old key works for ${rot.overlapHours || 0}h`);
  await chainNow();
}

/* ── studio state ────────────────────────────────────────── */
const S = { bootstrap: '', accounts: [], account: null, perms: [], need: '', token: null, relay: false };
/* Cloudflare account ids are 32 hex characters and the relay refuses anything else. This is the
   sample account the mock's GET /api/cf/accounts returns; a real one replaces it on connect. */
const SAMPLE_ACCOUNT = '031a915f0c89229cace77490743ba4d4';
let ROT = null;
let MODE = null;   /* the register's own answer: mode, store, provider */   /* set while a rotation is in flight: the key being replaced and its overlap */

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
async function relayPing() {
  const el = $('#relay-state');
  try {
    const r = await fetch('/api/cf/__ping', { cache: 'no-store' });
    if (!r.ok) throw new Error('no relay');
    const j = await r.json();
    S.relay = !!j.ok;
    el.textContent = 'relay: ' + (j.relay || 'ok');
  } catch {
    S.relay = false;
    el.textContent = 'relay offline — sample mode';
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
  S.account = { id: SAMPLE_ACCOUNT, name: 'Instinct (sample)' };
  S.accounts = [S.account];
  $('#review-account').textContent = S.account.name;
  step(2); reveal('#card-need');
  toast('Sample account. Nothing will be created on Cloudflare.');
});

/* ── steps ───────────────────────────────────────────────── */
function step(n) {
  const head = $('#surface-create .surface-head');
  if (head) head.classList.toggle('is-compact', n > 1);
  $$('#steps li').forEach(li => {
    const i = +li.dataset.step;
    li.classList.toggle('is-on', i === n);
    li.classList.toggle('is-done', i < n);
  });
}
function reveal(sel) { $$('#surface-create .card').forEach(c => { c.hidden = '#' + c.id !== sel; }); }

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
    S.token = { id: 'demo-' + fp, value: fake, name, site, fp, expires_on: new Date(Date.now() + days * DAY).toISOString(), account: S.account || { id: SAMPLE_ACCOUNT, name: 'Sample' }, demo: true };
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
  btn.disabled = false;
  btn.textContent = ROT ? 'Rotate in the register' : 'Register in Ingato';
  if (ROT) note.textContent = `replacement for ${ROT.old} — not registered yet`;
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
  const wasRot = ROT ? { ...ROT } : null;
  const payload = {
    fp: t.fp, site: t.site, rotate_by: t.expires_on,
    label: t.name, token_id: t.id, account_id: t.account?.id,
    scope: S.perms.map(p => p.group).join(', ').slice(0, 120),
    note: `${t.name} · ${t.account?.name || ''}`.trim(),
  };
  const full = await hex(t.value);
  const res = wasRot
    ? await API.rotate({ fp: wasRot.old, new_fp: t.fp, new_fp_full: full,
        overlap_hours: wasRot.overlapHours, rotate_by: t.expires_on,
        label: t.name, scope: S.perms.map(p => p.group).join(', ').slice(0, 120),
        token_id: t.id, account_id: t.account?.id })
    : await API.register({ ...payload, fp_full: full });
  const local = wasRot && !res.ok && res.offline;
  if ((res.ok || local) && wasRot) { await applyRotate(wasRot, t, res); ROT = null; $('#rotate-banner').hidden = true; }
  if (res.ok || local) {
    $('#register-strip').classList.add('is-ok');
    $('#register-note').textContent = wasRot
      ? `rotated · ${t.site} · ${wasRot.old} retires in ${wasRot.overlapHours} h`
      : `registered · ${t.site} · rotate by ${new Date(t.expires_on).toLocaleDateString()}`;
    btn.textContent = wasRot ? 'Rotated' : 'Registered';
    toast(res.already ? 'Already registered. Nothing to retry.'
      : local ? 'Rotated in the local register. Ingato is not wired to this deployment.'
      : wasRot ? 'Rotated. The old fingerprint is retiring.'
      : res.mode === 'ingato' ? 'Registered in Ingato' : 'Registered in the local register');
    renderRegistry();
    await refresh();
    if (typeof afterRegister === 'function') afterRegister(t);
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
const when = ts => new Date(typeof ts === 'number' ? ts : (Date.parse(ts) || 0)).toLocaleString();
const fmtDate = ms => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
const daysLeft = (ms, now) => Math.ceil((ms - now) / DAY);

let FILTER = 'all', SEARCH = '';

function matches(k, now) {
  const st = status(k, now);
  const dueSoon = st === 'active' && k.rotate_by - now <= POLICY.reminderDays * DAY;
  const f = FILTER === 'all' ? true : FILTER === 'soon' ? dueSoon : FILTER === 'overdue' ? st === 'overdue' : st === 'revoked' || st === 'retiring';
  const q = SEARCH.trim().toLowerCase();
  const s = !q || k.site.includes(q) || (k.label || '').toLowerCase().includes(q) || k.fp.includes(q);
  return f && s;
}

function renderLog() {
  const list = $('#log-list'); if (!list) return;
  const rows = [...REG.log].sort((a, b) => b.seq - a.seq);
  list.innerHTML = rows.map(r => `
    <div class="logrow"><span class="ev">${esc(r.event)}</span><span class="ts">${when(r.ts)}</span><span>${esc(r.site || '')} ${r.fp ? '· ' + esc(r.fp) : ''} ${esc(r.note || '')}</span><span class="mono hash">${esc(String(r.hash || '').slice(0, 10))}</span></div>`).join('')
    || '<p class="hint">No entries yet. Registering a fingerprint writes the first one.</p>';
  const le = $('#lf-entries'), lh = $('#lf-head');
  if (le) le.textContent = REG.log.length;
  if (lh) lh.textContent = String(REG.head || '').slice(0, 6);
  const ls = $('#log-source');
  if (ls) ls.textContent = (REG.mode === 'sample' || !REG.keys.some(k => k.source === 'studio')) ? 'sample log' : 'local log (this browser)';
}

const KEY_ICON = '<svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-key"/></svg>';
function renderHome(keys, counts, now) {
  const pin = $('#home-pinned'), all = $('#home-all');
  if (!pin || !all) return;
  const recent = [...keys].sort((a, b) => b.created_at - a.created_at).slice(0, 3);
  pin.innerHTML = '';
  if (recent.length === 0) {
    pin.innerHTML = '<p class="lede">No keys yet. Create one to see it pinned here.</p>';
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
    if (s === 'active') { counts.active++; if (k.rotate_by - now <= POLICY.reminderDays * DAY) counts.soon++; }
    else if (s === 'overdue') counts.overdue++;
  }
  const nc = $('#nav-count'); if (nc) nc.textContent = keys.length;
  const dc = $('#dock-count'); if (dc) dc.textContent = keys.length;
  const hk = $('#hf-keys'), hs = $('#hf-soon');
  if (hk) hk.textContent = keys.length;
  if (hs) hs.textContent = counts.soon + counts.overdue;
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
  renderLog();
  const sample = REG.mode === 'sample' || !REG.keys.some(k => k.source === 'studio');
  paintSource(sample);
  { const rs = $('#rail-sample'); if (rs) rs.hidden = !sample; }
  $('#settings-register-state').textContent = sample ? 'sample' : 'local';
  $('#settings-register-mode').textContent = sample
    ? 'Sample data in this browser. No backend is wired in this build.'
    : 'Local register in this browser. No backend is wired in this build.';
  verifyChain(true);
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

function openDetail(k) {
  const now = Date.now();
  $('#detail').hidden = false;
  $('#detail-title').textContent = k.site;
  $('#detail-facts').innerHTML = `
    <dt>Fingerprint</dt><dd class="mono">${k.fp}</dd>
    <dt>Status</dt><dd>${status(k, now)} · ${daysLeft(k.rotate_by, now)} days to rotate-by</dd>
    <dt>Created</dt><dd>${fmtDate(k.created_at)}</dd>
    <dt>Rotate by</dt><dd>${fmtDate(k.rotate_by)}</dd>
    <dt>Source</dt><dd>${esc(k.label || k.source || 'studio')}</dd>`;
  const log = REG.log.filter(r => r.fp === k.fp || r.site === k.site).slice(-12).reverse();
  $('#detail-log').innerHTML = log.map(r => `
    <div class="logrow"><span class="ev">${esc(r.event)}</span><span class="ts">${when(r.ts)}</span><span>${esc(r.note || '')}</span></div>`).join('') || '<p class="hint">No entries.</p>';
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
  if (LIVE.on) {
    const pr = await API.ping(k.fp);
    renderRegistry(); openDetail(k);
    $('#ping-result').textContent = pr.ok
      ? `Ping ok · ${pr.status || 'active'}${pr.site ? ' · ' + pr.site : ''}. The register answered by date; it holds no value.`
      : `Ping refused · ${pr.status || pr.error}. Rotate the key before it is used again.`;
    return;
  }
  const answer = ok
    ? `Ping ok · ${s}. Fingerprint on file, value not held — the register can only answer by date.`
    : `Ping refused · ${s}. Rotate the key before it is used again.`;
  renderRegistry(); openDetail(k);
  $('#ping-result').textContent = answer;   /* after the re-render, which clears it */
});

$('#btn-rotate').addEventListener('click', () => { $('#revoke-panel').hidden = true; $('#rotate-panel').hidden = false; });

$('#btn-rotate-studio').addEventListener('click', () => {
  const fp = $('#detail').dataset.fp;
  const k = REG.keys.find(x => x.fp === fp); if (!k) return;
  const now = Date.now();
  if (['revoked', 'retiring'].includes(status(k, now))) return toast('Key is already ' + status(k, now));
  ROT = { old: fp, site: k.site, label: k.label || k.site, overlapHours: Number($('#overlap').value) };
  $('#rotate-panel').hidden = true;
  show('create');
  $('#rotate-banner').hidden = false;
  $('#rotate-banner-text').textContent =
    `Rotating ${fp} on ${k.site}. Mint the replacement below, then register it: ${fp} keeps working for ${ROT.overlapHours} h after that and then stops.`;
  $('#need').value = k.label || k.site;
  $('#token-name').value = k.label || k.site;
  $('#reg-site').value = k.site;
  step(1); reveal('#card-connect');
});
$('#btn-rotate-cancel').addEventListener('click', () => { $('#rotate-panel').hidden = true; });

$('#btn-rotate-confirm').addEventListener('click', async () => {
  const fp = $('#detail').dataset.fp;
  const k = REG.keys.find(x => x.fp === fp); if (!k) return;
  const now = Date.now();
  if (['revoked', 'retiring'].includes(status(k, now))) return toast('Key is already ' + status(k, now));
  if (LIVE.on) return toast('The register is live: rotate through the studio so the register sees the new key.');
  const overlapHours = Number($('#overlap').value);
  const newFp = Array.from(crypto.getRandomValues(new Uint8Array(4))).map(b => b.toString(16).padStart(2, '0')).join('');
  const retire = now + overlapHours * 36e5;
  k.retire_at = retire; k.replaced_by = newFp;
  REG.keys.push({ id: 'k-' + newFp, site: k.site, fp: newFp, created_at: now, rotate_by: now + POLICY.maxAgeDays * DAY, revoked_at: null, retire_at: null, label: k.label, source: 'studio' });
  append('rotate', newFp, k.site, `replaces ${fp}; old key works for ${overlapHours}h`);
  await chainNow();
  toast(overlapHours ? `Rotated. Old key stops in ${overlapHours} h.` : 'Rotated. Old key stops now.');
  renderRegistry();
  await refresh(); openDetail(k);
});

$('#btn-revoke').addEventListener('click', () => { $('#rotate-panel').hidden = true; $('#revoke-panel').hidden = false; });
$('#btn-revoke-cancel').addEventListener('click', () => { $('#revoke-panel').hidden = true; });

$('#btn-revoke-confirm').addEventListener('click', async () => {
  const fp = $('#detail').dataset.fp;
  const k = REG.keys.find(x => x.fp === fp); if (!k) return;
  const now = Date.now();
  if (status(k, now) === 'revoked') return toast('Already revoked');
  k.revoked_at = now; k.retire_at = now;
  append('revoke', fp, k.site, 'immediate');
  await chainNow();
  toast('Revoked.');
  renderRegistry();
  await refresh(); openDetail(k);
});

async function verifyChain(quiet) {
  if (LIVE.on) {
    const c = await API.chain();
    $('#stat-chain').textContent = c.ok ? 'ok' : 'broken';
    if (!quiet) toast(c.ok ? `Chain ok · ${c.count} rows, verified by the register` : `Chain broken at row ${c.brokenAt ?? '?'}${c.reason ? ' · ' + c.reason : ''}`);
    return;
  }
  let prev = GENESIS, broken = null;
  for (const r of REG.log) {
    const h = await rowHash(prev, r);
    if (r.hash && r.hash !== h) { broken = r.seq; break; }
    prev = h;
  }
  const ok = !broken;
  $('#stat-chain').textContent = ok ? 'ok' : 'broken';
  if (!quiet) toast(ok ? `Chain ok · ${REG.log.length} rows` : `Chain broken at row ${broken}`);
}

$('#btn-verify').addEventListener('click', () => verifyChain(false));
const _ex2 = $('#btn-export-2');
if (_ex2) _ex2.addEventListener('click', () => $('#btn-export').click());
$('#btn-export').addEventListener('click', () => {
  if (LIVE.on) { location.href = '/api/registry/log/export?format=json'; return; }
  const blob = new Blob([JSON.stringify({ keys: REG.keys, log: REG.log, head: REG.head }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'ingato-log.json'; a.click();
  URL.revokeObjectURL(a.href);
});

/* ── deep links used for review shots and demos ──────────── */
(async function demoRoute() {
  const view = new URLSearchParams(location.search).get('demo');
  if (!view) return;
  S.account = { id: SAMPLE_ACCOUNT, name: 'Instinct (sample)' };
  $('#review-account').textContent = S.account.name;
  step(2); reveal('#card-need');
  $('#need').value = 'Deploy a Pages site from CI and read its build logs';
  if (view === 'need') return;
  $('#btn-suggest').click();
  if (view === 'review') return;
  await demoToken('ci-deploy-pages', 90, 'ci-deploy-pages');
  if (view === 'token') return;
  if (view === 'registered') { await new Promise(r => setTimeout(r, 60)); $('#btn-register').click(); }
  if (view === 'detail') { show('registry'); await new Promise(r => setTimeout(r, 80)); document.querySelector('#keylist .key')?.click(); }
  if (view === 'rotate') { show('registry'); await new Promise(r => setTimeout(r, 80)); document.querySelector('#keylist .key')?.click(); $('#btn-rotate').click(); }
  if (view === 'revoke') { show('registry'); await new Promise(r => setTimeout(r, 80)); document.querySelector('#keylist .key')?.click(); $('#btn-revoke').click(); }
  if (view === 'empty') { REG = { keys: [], log: [], seq: 0, head: GENESIS, mode: 'sample' }; save(); renderRegistry(); show('registry'); }
  if (view === 'error') { banner('Cloudflare refused the create: 9109 Unauthorized. Check that the bootstrap token still has Account API Tokens: Edit.', 'error'); }
})();

/* ── boot ────────────────────────────────────────────────── */
const hostEl = $('#foot-host'); if (hostEl) hostEl.textContent = location.host;

async function boot() {
  /* Nothing claims to be a key until the register has answered. */
  const src = $('#registry-source');
  if (src) { src.textContent = 'reading the register…'; src.dataset.stale = '1'; }
  const kl = $('#keylist');
  if (kl) kl.innerHTML = '<p class="hint" id="keys-loading">Reading the register…</p>';
  const [m, st] = await Promise.all([API.mode(), API.state()]);
  MODE = m;
  if (st.ok) adoptState(st.state);
  else { LIVE.on = false; LIVE.reason = st.error || 'register unreachable'; }
  await chainNow();
  paintSource(); renderRegistry(); renderLog();
  startReconcile();
}
boot();

/* -- the two newer surfaces are modules; this is the only door they need --
   Alerts and Import read the register, add a key through the same path the Create screen uses, and
   ask for a repaint after a write. Nothing else of this file is exposed. */
window.IngatoApp = {
  get keys() { return REG.keys || []; },
  get live() { return LIVE.on; },
  get policy() { return REG.policy || POLICY; },
  register: (payload) => API.register(payload),
  refresh: () => refresh(),
  toast, esc, day: DAY,
};
