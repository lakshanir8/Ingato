/* People, and the forge.

   The gate in front of this site is one shared access code: it decides whether the door opens and
   knows nothing about who came through. So the studio keeps its own people, its own sign-in and its
   own sessions, and a role belongs to one person. This file is the whole of that interface, plus the
   one form that mints a key on this server.

   Every call here goes through the same routes a script would use: /api/studio/session,
   /api/studio/users, /api/studio/forge. Nothing is done in the page that the server does not decide. */
'use strict';

(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const body = $('#people-body');
  if (!body) return;

  const ROLES = ['owner', 'editor', 'viewer'];
  const RANK = { owner: 3, editor: 2, viewer: 1 };
  const state = { me: null, setup: false, users: [], error: '' };

  async function api(path, { method = 'GET', body: payload } = {}) {
    try {
      const r = await fetch('/api/studio/' + path, {
        method,
        headers: payload ? { 'content-type': 'application/json' } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
        credentials: 'same-origin',
      });
      const j = await r.json().catch(() => null);
      return { status: r.status, json: j || {} };
    } catch {
      return { status: 0, json: { error: 'the studio is not answering' } };
    }
  }

  function say(text, kind) {
    const el = $('#people-flash');
    if (!el) return;
    el.textContent = text;
    el.className = 'hint' + (kind === 'bad' ? ' warn' : '');
    el.hidden = !text;
  }

  function signInCard() {
    const setup = state.setup;
    return `
      <div class="card">
        <div class="card-head"><h2>${setup ? 'Set up the first owner' : 'Sign in'}</h2><span class="card-note">${setup ? 'this studio has nobody in it yet' : 'roles belong to a person'}</span></div>
        <p class="body">${setup
          ? 'The first person to sign in on an empty studio becomes its owner. There is no setup code to keep anywhere: the first account is the one you make now.'
          : 'Writes to the register belong to a person with a role. Reading stays open behind the gate.'}</p>
        <div class="grid-2">
          <label class="field"><span class="field-label">Name</span><input id="who-name" autocomplete="username" spellcheck="false" placeholder="lakshan"></label>
          <label class="field"><span class="field-label">Password</span><input id="who-pass" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" placeholder="${setup ? 'at least 10 characters' : ''}"></label>
        </div>
        <div class="row"><button class="btn primary" id="who-go" type="button">${setup ? 'Create the owner' : 'Sign in'}</button><span class="hint" id="people-flash" hidden></span></div>
      </div>`;
  }

  function userRow(u) {
    const mine = state.me && state.me.id === u.id;
    const canEdit = state.me && state.me.role === 'owner';
    const options = ROLES.map((r) => `<option value="${r}"${r === u.role ? ' selected' : ''}>${r}</option>`).join('');
    return `
      <div class="key" role="listitem">
        <div>
          <b>${esc(u.name)}${mine ? ' <span class="hint">· you</span>' : ''}</b>
          <span class="hint">joined ${new Date(u.created_at).toLocaleDateString()}</span>
        </div>
        ${canEdit
          ? `<select class="select role-select" data-user="${esc(u.id)}" aria-label="Role for ${esc(u.name)}">${options}</select>`
          : `<span class="pill">${esc(u.role)}</span>`}
      </div>`;
  }

  function signedInCard() {
    const me = state.me;
    const canEdit = me.role === 'owner';
    return `
      <div class="card">
        <div class="card-head"><h2>Signed in</h2><span class="card-note">${esc(me.name)} · ${esc(me.role)}</span></div>
        <p class="body">${me.role === 'owner'
          ? 'You can do everything here, including what everyone else may do.'
          : me.role === 'editor'
            ? 'You can mint, register, rotate, revoke, import and plant decoys. Only an owner manages people.'
            : 'You can read the register. Minting and every other write needs an editor or an owner.'}</p>
        <div class="row"><button class="btn ghost" id="who-out" type="button">Sign out</button><span class="hint" id="people-flash" hidden></span></div>
      </div>
      ${canEdit ? `
      <div class="card">
        <div class="card-head"><h2>People</h2><span class="card-note">${state.users.length} in this studio</span></div>
        <div class="keylist" role="list">${state.users.map(userRow).join('')}</div>
        <div class="grid-2" style="margin-top:16px">
          <label class="field"><span class="field-label">Add a person</span><input id="new-name" placeholder="name" autocomplete="off" spellcheck="false"></label>
          <label class="field"><span class="field-label">Their password</span><input id="new-pass" type="password" autocomplete="new-password" placeholder="at least 10 characters"></label>
          <label class="field"><span class="field-label">Role</span><select id="new-role" class="select"><option value="editor">editor</option><option value="viewer" selected>viewer</option><option value="owner">owner</option></select></label>
          <label class="field"><span class="field-label">&nbsp;</span><button class="btn" id="new-go" type="button">Add them</button></label>
        </div>
      </div>` : ''}`;
  }

  function render() {
    if (state.me) body.innerHTML = signedInCard();
    else body.innerHTML = signInCard();
    wire();
  }

  function wire() {
    const go = $('#who-go');
    if (go) go.addEventListener('click', async () => {
      const name = ($('#who-name').value || '').trim();
      const password = $('#who-pass').value || '';
      go.disabled = true;
      const r = await api('session', { method: 'POST', body: { name, password } });
      go.disabled = false;
      if (r.status !== 200 && r.status !== 201) return say(r.json.error || 'could not sign in', 'bad');
      await load();
    });
    const out = $('#who-out');
    if (out) out.addEventListener('click', async () => {
      await api('session', { method: 'DELETE' });
      state.me = null; state.users = [];
      await load();
    });
    for (const sel of body.querySelectorAll('.role-select')) {
      sel.addEventListener('change', async () => {
        const r = await api('users', { method: 'POST', body: { action: 'role', id: sel.dataset.user, role: sel.value } });
        if (r.status !== 200) { say(r.json.error || 'the change was refused', 'bad'); await load(); return; }
        say('role changed for ' + (r.json.user && r.json.user.name), 'ok');
        await load();
      });
    }
    const add = $('#new-go');
    if (add) add.addEventListener('click', async () => {
      const name = ($('#new-name').value || '').trim();
      const password = $('#new-pass').value || '';
      const role = $('#new-role').value;
      add.disabled = true;
      const r = await api('users', { method: 'POST', body: { action: 'create', name, password, role } });
      add.disabled = false;
      if (r.status !== 201) return say(r.json.error || 'could not add them', 'bad');
      await load();
    });
  }

  async function load() {
    const s = await api('session');
    state.me = s.json.user || null;
    state.setup = !!s.json.setup;
    if (state.me && state.me.role === 'owner') {
      const list = await api('users');
      state.users = list.status === 200 ? list.json.users : [];
    } else {
      state.users = [];
    }
    render();
  }

  /* ── the forge ─────────────────────────────────────────────────────────── */
  const go = $('#mint-go');
  if (go) go.addEventListener('click', async () => {
    const site = ($('#mint-site').value || '').trim().toLowerCase();
    const label = ($('#mint-label').value || '').trim();
    const days = Number($('#mint-days').value || 30);
    const scope = ($('#mint-scope').value || '').trim();
    const note = $('#mint-result');
    if (!site) { note.textContent = 'a site is required: one live key per site'; return; }
    go.disabled = true;
    const r = await api('forge', { method: 'POST', body: { site, label, scope, rotate_by: Date.now() + days * 864e5 } });
    go.disabled = false;
    if (r.status !== 201) {
      note.textContent = r.json.error || 'the mint was refused';
      if (r.json.code === 'sign_in') note.textContent = 'sign in first: minting is a write';
      return;
    }
    note.textContent = 'minted · fingerprint ' + r.json.fp;
    $('#mint-value').textContent = r.json.key;
    $('#mint-out').hidden = false;
    $('#mint-warn').hidden = false;
    const copy = $('#mint-copy');
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(r.json.key); copy.textContent = 'Copied'; }
      catch { copy.textContent = 'Select and copy'; }
    }, { once: true });
  });

  load();
  addEventListener('hashchange', () => { if (location.hash === '#groups') load(); });
})();
