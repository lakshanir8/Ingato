/* Ingato+ settings: every control here writes through the gate and reads back.

   The rule this file keeps: a control either writes something real or it is not a control. If the
   register cannot be reached, the card says so and its controls are disabled, because a switch that
   only moves on screen would be a lie. Nothing here keeps a value of its own: the register's rows are
   the source, and every save re-reads what it wrote. */
'use strict';

(() => {
  const $ = s => document.querySelector(s);
  const say = (m) => { if (typeof toast === 'function') toast(m); };
  const errText = (e) => (e && e.message) ? e.message : 'the register refused it';

  async function api(path, opts = {}) {
    const r = await fetch(path, {
      cache: 'no-store',
      headers: opts.body ? { 'content-type': 'application/json' } : undefined,
      method: opts.method || 'GET',
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    });
    let j = null;
    try { j = await r.json(); } catch { j = null; }
    if (!r.ok) {
      const e = new Error((j && (j.error || j.message)) || ('HTTP ' + r.status));
      e.status = r.status;
      throw e;
    }
    return j;
  }

  const uiInputs = () => [...document.querySelectorAll('input[data-ui], select[data-ui]')];
  /* nav order is a list, not a text field: the stored order is exactly what the list shows */
  const NAV_LABEL = { home: 'My apps', create: 'Create', registry: 'Register', policy: 'Policy', groups: 'Groups', apis: 'APIs', activity: 'Activity', log: 'Audit log', settings: 'Configuration' };
  const NAV_FALLBACK = ['home', 'create', 'registry', 'policy', 'groups', 'apis', 'activity', 'log', 'settings'];
  let NAV_ORDER = [...NAV_FALLBACK];
  function renderNav() {
    const ol = document.getElementById('set-nav-order');
    if (!ol) return;
    ol.innerHTML = '';
    NAV_ORDER.forEach((id, i) => {
      const li = document.createElement('li');
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = NAV_LABEL[id] || id;
      const up = document.createElement('button'); up.type = 'button'; up.textContent = '\u2191';
      up.setAttribute('aria-label', 'Move ' + (NAV_LABEL[id] || id) + ' up'); up.disabled = i === 0;
      up.addEventListener('click', () => moveNav(i, -1));
      const dn = document.createElement('button'); dn.type = 'button'; dn.textContent = '\u2193';
      dn.setAttribute('aria-label', 'Move ' + (NAV_LABEL[id] || id) + ' down'); dn.disabled = i === NAV_ORDER.length - 1;
      dn.addEventListener('click', () => moveNav(i, 1));
      li.append(nm, up, dn);
      ol.append(li);
    });
  }
  function moveNav(i, d) {
    const j = i + d;
    if (j < 0 || j >= NAV_ORDER.length) return;
    const [x] = NAV_ORDER.splice(i, 1);
    NAV_ORDER.splice(j, 0, x);
    renderNav();
  }
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const setPath = (o, p, v) => {
    const ks = p.split('.');
    let cur = o;
    for (const k of ks.slice(0, -1)) { cur[k] = cur[k] && typeof cur[k] === 'object' ? cur[k] : {}; cur = cur[k]; }
    cur[ks[ks.length - 1]] = v;
  };

  function fillUI(ui) {
    if (!ui) return;
    const name = $('#set-name'); if (name) name.value = ui.name || '';
    const place = $('#set-icon-place');
    if (place && ui.icon && ui.icon.placement) place.value = ui.icon.placement;
    const an = $('#about-name'); if (an) an.textContent = ui.name || 'Ingato+';
    for (const el of uiInputs()) {
      const v = getPath(ui, el.dataset.ui);
      if (v == null) continue;
      el.value = v;
    }
    if (ui.nav && Array.isArray(ui.nav.order)) { NAV_ORDER = [...ui.nav.order]; renderNav(); }
  }

  /* what the inputs currently say, in the shape the API takes */
  function readUI() {
    const out = {};
    if (NAV_ORDER.length) setPath(out, 'nav.order', [...NAV_ORDER]);
    for (const el of uiInputs()) {
      const n = Number(el.value);
      if (!Number.isFinite(n)) continue;
      setPath(out, el.dataset.ui, n);
    }
    /* the one control that is a word, not a number, and the API takes it by name */
    const place = ($('#set-icon-place') || {}).value;
    if (place) setPath(out, 'icon.placement', place);
    return out;
  }

  /* the page answers a change before it is saved, so the numbers mean something while you type */
  function preview() {
    const live = readUI();
    if (live.tile) document.documentElement.style.setProperty('--tile-size', (live.tile.size || 44) + 'px');
    if (live.tile && live.tile.radius != null) document.documentElement.style.setProperty('--tile-radius', live.tile.radius + 'px');
    if (live.tile && live.tile.gap != null) document.documentElement.style.setProperty('--tile-gap', live.tile.gap + 'px');
    if (live.icon && live.icon.size) document.documentElement.style.setProperty('--icon-size', live.icon.size + 'px');
    const place = ($('#set-icon-place') || {}).value;
    if (place) document.documentElement.style.setProperty('--icon-placement', place === 'end' ? 'row-reverse' : place === 'top' ? 'column' : 'row');
    if (live.list && live.list.columns) document.documentElement.style.setProperty('--list-columns', String(live.list.columns));
  }

  function setCardsEnabled(on, why) {
    for (const id of ['save-name', 'save-layout', 'reset-layout', 'settings-add-app']) {
      const b = document.getElementById(id);
      if (b) { b.disabled = !on; if (!on) b.title = why || ''; }
    }
    for (const el of uiInputs()) el.disabled = !on;
  }

  /* ── Studio: name and layout ───────────────────────────────────────────── */
  let UInow = null;

  async function loadStudio() {
    const state = $('#studio-state');
    try {
      const j = await api('/api/studio/ui');
      UInow = j.ui || null;
      fillUI(UInow);
      if (state) state.textContent = j.source === 'register' ? 'from the register' : 'defaults, nothing saved yet';
      setCardsEnabled(true);
    } catch (e) {
      if (state) state.textContent = 'register not answering';
      setCardsEnabled(false, 'the register is not answering');
      const note = $('#layout-note');
      if (note) note.textContent = 'The register is not answering, so these controls are disabled: saving would write nowhere.';
    }
  }

  async function saveUI(patch, okMessage) {
    try {
      const j = await api('/api/studio/ui', { method: 'POST', body: patch });
      UInow = j.ui || UInow;
      fillUI(UInow);
      if (typeof applyUI === 'function') applyUI(UInow);
      const state = $('#studio-state'); if (state) state.textContent = 'from the register';
      say(okMessage);
      return true;
    } catch (e) {
      say(errText(e));
      return false;
    }
  }

  const saveName = $('#save-name');
  if (saveName) saveName.addEventListener('click', async () => {
    const v = ($('#set-name') || {}).value || '';
    if (!v.trim()) return say('a name is needed');
    await saveUI({ name: v.trim() }, 'Name saved');
  });

  const saveLayout = $('#save-layout');
  if (saveLayout) saveLayout.addEventListener('click', async () => {
    const patch = readUI();
    if (!patch.tile && !patch.icon && !patch.list && !patch.nav) return say('nothing to save');
    await saveUI(patch, 'Layout saved');
  });

  const resetLayout = $('#reset-layout');
  if (resetLayout) resetLayout.addEventListener('click', async () => {
    await loadStudio();
    if (typeof applyUI === 'function' && UInow) applyUI(UInow);
    preview();
    say('Back to the saved values');
  });

  for (const el of uiInputs()) {
    el.addEventListener('input', preview);
    el.addEventListener('change', preview);
  }

  /* ── Apps: the register's keys, add and remove ─────────────────────────── */
  let APPS_LIVE = false;

  function renderApps(keys) {
    const box = $('#settings-apps');
    const state = $('#apps-state');
    if (!box) return;
    if (state) state.textContent = keys.length === 1 ? '1 app' : keys.length + ' apps';
    if (!keys.length) {
      box.innerHTML = '<p class="body" style="margin:12px 20px 0">No apps yet. An app is a site with a key behind it.</p>';
      return;
    }
    box.innerHTML = '';
    for (const k of keys) {
      const row = document.createElement('div');
      row.className = 'appline';
      const who = document.createElement('div');
      who.className = 'who';
      const b = document.createElement('b'); b.textContent = k.site;
      const s = document.createElement('span');
      s.textContent = [k.label || 'no label', 'fp ' + k.fp, k.status].filter(Boolean).join(' · ');
      who.append(b, s);
      const rm = document.createElement('button');
      rm.className = 'btn ghost';
      rm.type = 'button';
      rm.textContent = k.status === 'revoked' ? 'Revoked' : 'Remove';
      rm.disabled = k.status === 'revoked';
      rm.addEventListener('click', () => confirmRemove(k));
      row.append(who, rm);
      box.append(row);
    }
  }

  function confirmRemove(k) {
    if (typeof openDialog !== 'function') return;
    openDialog({
      title: 'Revoke the key for ' + k.site + '?',
      body: 'The key stops working and the register keeps the row and the log entry, marked revoked. This cannot be undone from here; a new key means a new token.',
      actions: [
        { label: 'Keep it', kind: 'btn ghost' },
        { label: 'Revoke', kind: 'btn danger', onSelect: async () => {
          try {
            await api('/api/registry/revoke', { method: 'POST', body: { fp: k.fp, note: 'revoked from settings' } });
            say('Revoked ' + k.site);
            await loadApps();
          } catch (e) { say(errText(e)); }
        } },
      ],
    });
  }

  async function loadApps() {
    try {
      const j = await api('/api/registry/state');
      APPS_LIVE = true;
      renderApps((j.keys || []).filter(k => k.status !== 'revoked' || true));
      setCardsEnabled(true);
    } catch (e) {
      APPS_LIVE = false;
      const state = $('#apps-state');
      if (state) state.textContent = 'register not answering';
      const box = $('#settings-apps');
      if (box) box.innerHTML = '<p class="body" style="margin:12px 20px 0">The register is not answering, so there is nothing to list and nothing to remove.</p>';
      const add = $('#settings-add-app'); if (add) add.disabled = true;
    }
  }

  const addApp = $('#settings-add-app');
  if (addApp) addApp.addEventListener('click', () => {
    if (typeof show === 'function') show('create');
    say('The token studio makes the key; the app appears here once it is registered');
  });

  /* ── Policy: the one number that is a setting ──────────────────────────── */
  async function loadPolicy() {
    const state = $('#policy-state');
    const input = $('#policy-max');
    try {
      const j = await api('/api/registry/policy');
      const pol = j.policy || {};
      if (input) input.textContent = pol.maxAgeDays == null ? '—' : pol.maxAgeDays + ' days';
      if (state) state.textContent = 'from the register';
      const note = $('#policy-note');
      if (note) note.textContent = 'The number the register checks a new key against. 1 to 365 days. Due soon is ' + (pol.reminderDays == null ? 14 : pol.reminderDays) + ' days before the rotate-by date.';
    } catch (e) {
      if (state) state.textContent = 'register not answering';
      if (input) input.textContent = '—';
      const note = $('#policy-note');
      if (note) note.textContent = 'The register is not answering, so the limit cannot be read or changed.';
    }
  }

  /* There is no save for the maximum key age: the policy is code. The number is read from
     GET /api/registry/policy and shown, and an endpoint to change it is an open question. */

  /* ── Look: name and layout, opened from the launcher where it is seen ──── */
  const layoutBtn = $('#btn-layout');
  if (layoutBtn) layoutBtn.addEventListener('click', () => {
    const tools = $('#layout-tools');
    if (!tools || typeof openDialog !== 'function') return;
    openDialog({
      title: 'Layout and name',
      body: 'Changes show on the page as you type. Save writes them to the register.',
      content: '',
      actions: [{ label: 'Done', kind: 'btn primary' }],
    });
    const host = document.getElementById('dlg-content');
    if (host && !host.contains(tools)) host.append(tools);
    tools.hidden = false;
    if (!NAV_ORDER.length) NAV_ORDER = [...NAV_FALLBACK];
    renderNav();
    loadStudio();
  });

  /* ── start ─────────────────────────────────────────────────────────────── */
  /* ── diagnostics ───────────────────────────────────────────────────────── */
  /* The server answers each check itself, so a green row here means the thing behind it answered, not
     that the page thinks it should have. */
  async function loadDiagnostics() {
    const box = document.getElementById('diag-list');
    const state = document.getElementById('diag-state');
    if (!box) return;
    if (state) state.textContent = 'checking';
    let data = null;
    try { data = await api('/api/diagnostics'); }
    catch (e) {
      box.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'body';
      p.textContent = 'The checks could not run: ' + errText(e);
      box.append(p);
      if (state) state.textContent = 'unreachable';
      return;
    }
    box.innerHTML = '';
    for (const c of (data.checks || [])) {
      const row = document.createElement('div');
      row.className = 'fact-row';
      const name = document.createElement('span');
      name.className = 'fact-name';
      name.textContent = c.label || c.name;
      const value = document.createElement('span');
      value.className = 'fact-value';
      value.textContent = (c.ok ? 'ok' : 'failed') + (c.ms ? ' · ' + c.ms + ' ms' : '') + (c.detail ? ' · ' + c.detail : '');
      row.append(name, value);
      if (!c.ok && c.fix) {
        const fix = document.createElement('span');
        fix.className = 'fact-fix';
        fix.textContent = c.fix;
        row.append(fix);
      }
      box.append(row);
    }
    if (state) state.textContent = data.failed ? data.failed + ' failing' : 'all clear';
  }

  function start() {
    loadStudio();
    loadApps();
    loadPolicy();
    loadDiagnostics();
    const run = document.getElementById('diag-run');
    if (run) run.addEventListener('click', loadDiagnostics);
    /* roles and alerts are values on purpose: no control exists until there is something to write */
    const owner = $('#role-owner');
    if (owner) owner.textContent = 'the PageGate operator · you';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
