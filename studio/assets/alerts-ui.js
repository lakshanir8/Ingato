/* Alerts, on the page.

   Three channels, each off until it has a destination. The page saves through /api/alerts when the
   deployment has it, and otherwise keeps the settings in this browser and says so: a browser copy
   cannot send anything, because the clock is a Worker and the destinations are the deployment's.
   The test button is the only thing here that can put a message in front of him, and it needs the
   phrase typed every time. */

import { defaultSettings, validateSettings, armedChannels } from './engine/alerts.js';

const $ = (s) => document.querySelector(s);
const LS = 'ingato-alerts-v1';
const esc = (s) => (window.IngatoApp?.esc ? window.IngatoApp.esc(s) : String(s ?? ''));

const S = { settings: defaultSettings(), mode: 'checking', errors: [] };

const el = {
  state: () => $('#alerts-state'), store: () => $('#alerts-store'), banner: () => $('#alerts-banner'),
  bannerText: () => $('#alerts-banner-text'), errors: () => $('#alerts-errors'),
  cap: () => $('#alert-cap'), confirm: () => $('#test-confirm'), testBtn: () => $('#btn-test-alerts'),
  testResult: () => $('#test-result'), log: () => $('#alerts-log'), logState: () => $('#alerts-log-state'),
};

function say(text, kind = 'info') {
  const b = el.banner(); if (!b) return;
  b.hidden = !text;
  b.dataset.kind = kind;
  if (el.bannerText()) el.bannerText().textContent = text || '';
}

function readLocal() {
  try { const j = JSON.parse(localStorage.getItem(LS) || 'null'); if (j) return j; } catch {}
  return defaultSettings();
}
function writeLocal(s) { try { localStorage.setItem(LS, JSON.stringify(s)); } catch {} }

function paint() {
  const s = S.settings;
  const armed = armedChannels(s);
  $('#ch-webhook').checked = !!s.webhook.on;
  $('#url-webhook').value = s.webhook.url || '';
  $('#ch-email').checked = !!s.email.on;
  $('#addr-email').value = s.email.address || '';
  $('#ch-chat').checked = !!s.chat.on;
  $('#url-chat').value = s.chat.url || '';
  el.cap().value = s.cap;
  for (const ch of ['webhook', 'email', 'chat']) {
    const box = document.querySelector(`.alert-channel[data-channel="${ch}"]`);
    if (box) box.dataset.on = s[ch].on ? 'on' : 'off';
  }
  const label = armed.length ? `${armed.join(' · ')} on` : 'all channels off';
  el.state().textContent = label;
  el.state().dataset.on = armed.length ? '1' : '0';
  /* Three states, not two: the settings can be on the deployment, in this browser, or not yet known,
     and "this browser only" is a claim about the deployment that the page cannot make while it is
     still asking. */
  el.store().textContent = S.mode === 'api' ? 'saved on the deployment'
    : S.mode === 'local' ? 'this browser only'
    : 'checking where these are saved';
  el.store().dataset.stale = S.mode === 'api' ? '0' : '1';
  el.testBtn().disabled = S.mode !== 'api';
  el.testBtn().title = S.mode === 'api' ? '' : 'a test sends from the deployment, which is not wired in this build';

  if (S.errors.length) {
    el.errors().hidden = false;
    el.errors().textContent = S.errors.map(e => `${e.message}${e.fix ? ` — ${e.fix}` : ''}`).join(' ');
  } else { el.errors().hidden = true; el.errors().textContent = ''; }
}

function collect() {
  return {
    cap: Number(el.cap().value) || 20,
    webhook: { on: $('#ch-webhook').checked, url: $('#url-webhook').value.trim() },
    email: { ...(S.settings.email || {}), on: $('#ch-email').checked, address: $('#addr-email').value.trim() },
    chat: { on: $('#ch-chat').checked, url: $('#url-chat').value.trim() },
  };
}

async function load() {
  try {
    const r = await fetch('/api/alerts/settings', { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      if (j && j.ok) { S.settings = j.settings; S.mode = 'api'; S.errors = []; paint(); await loadLog(); return; }
    }
  } catch {}
  S.mode = 'local';
  S.settings = validateSettings(readLocal()).settings;
  S.errors = [];
  paint();
  say('The deployment did not answer, so these channels are saved in this browser only. Nothing can send from a page: the clock is a cron Worker and the destinations are the deployment\u2019s.', 'info');
  renderLogEmpty('the deployment is not answering, so there is no log to read');
}

async function save() {
  const { settings, errors, warnings } = validateSettings(collect());
  S.settings = settings;
  S.errors = errors;
  if (errors.length) { paint(); say('Not saved: ' + errors.map(e => e.message).join('; '), 'warn'); return; }
  if (S.mode === 'api') {
    const r = await fetch('/api/alerts/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) {
      S.errors = j.errors || [{ message: j.error || `save failed (${r.status})` }];
      paint();
      say('Not saved: ' + S.errors.map(e => e.message).join('; '), 'warn');
      return;
    }
    S.settings = j.settings;
    S.errors = [];
    paint();
    say(armedChannels(j.settings).length ? `Saved. ${armedChannels(j.settings).join(', ')} will send when a key is due.` : 'Saved. Every channel is off, so nothing is sent.', 'ok');
  } else {
    writeLocal(settings);
    paint();
    say('Saved in this browser only. Nothing sends until the deployment has D1 and the cron Worker.', 'info');
  }
  if (warnings && warnings.length) say(warnings.map(w => w.message).join(' '), 'info');
}

async function test() {
  if (S.mode !== 'api') return;
  const confirm = el.confirm().value.trim().toLowerCase();
  if (confirm !== 'send test now') { el.testResult().hidden = false; el.testResult().textContent = 'Type the phrase exactly: send test now'; return; }
  el.testBtn().disabled = true;
  const r = await fetch('/api/alerts/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm }) });
  const j = await r.json().catch(() => ({}));
  el.testBtn().disabled = false;
  el.testResult().hidden = false;
  if (j.results) {
    el.testResult().textContent = j.results.map(x => `${x.channel}: ${x.ok ? 'sent' : (x.error || 'failed')}`).join(' · ');
  } else {
    el.testResult().textContent = j.need || j.error || `refused (${r.status})`;
  }
  await loadLog();
}

async function loadLog() {
  const t = el.log(); if (!t) return;
  let rows = [], logAnswered = false;
  try {
    const r = await fetch('/api/alerts/log', { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); rows = j.rows || []; logAnswered = true; }
  } catch { rows = []; }
  /* An empty table means "nothing sent" only when the log actually answered. If it did not, the table
     says so rather than reporting an absence it has not seen. */
  if (!rows.length) return renderLogEmpty(!logAnswered ? 'the log is not answering'
    : S.mode === 'api' ? 'nothing sent yet' : 'the deployment keeps the log');
  if (el.logState()) el.logState().textContent = 'last 50';
  t.innerHTML = '<div class="trow head cols-4"><span>When</span><span>Channel</span><span>Key</span><span>Result</span></div>';
  for (const row of rows) {
    const when = new Date(Number(row.at)).toLocaleString();
    const d = document.createElement('div');
    d.className = 'trow cols-4';
    d.innerHTML = `<span>${esc(when)}</span><span>${esc(row.channel)}</span><span class="mono">${esc(row.label || '')} ${esc(row.fp || '')}</span><span>${row.ok ? 'sent' : esc(row.error || 'failed')}${row.attempts > 1 ? ` · ${row.attempts} tries` : ''}</span>`;
    t.append(d);
  }
}

function renderLogEmpty(reason) {
  const t = el.log(); if (!t) return;
  t.innerHTML = `<div class="trow"><span>${esc(reason)}</span></div>`;
  if (el.logState()) el.logState().textContent = reason;
}

function wire() {
  $('#btn-save-alerts')?.addEventListener('click', save);
  $('#btn-reload-alerts')?.addEventListener('click', load);
  $('#btn-test-alerts')?.addEventListener('click', test);
  el.confirm()?.addEventListener('input', () => { el.testBtn().disabled = S.mode !== 'api' || el.confirm().value.trim().toLowerCase() !== 'send test now'; });
  for (const ch of ['webhook', 'email', 'chat']) {
    const box = document.querySelector(`.alert-channel[data-channel="${ch}"]`);
    box?.querySelector('.tgl')?.addEventListener('change', () => { box.dataset.on = box.querySelector('.tgl').checked ? 'on' : 'off'; });
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { wire(); load(); });
else { wire(); load(); }
