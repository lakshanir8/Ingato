<script>
  /* Slice 6: Configuration. What is wired, read from the register rather than typed into it.
     The maximum key age is a value, not a control: the policy is code, and the Policy page says so.
     The warning destination stays a disabled field with the honest line under it until alerts have
     somewhere to send. */
  import { onMount } from 'svelte';
  import { getPolicy, getState } from '$lib/api.js';
  import { day, statusOf, STATUS_LABEL } from '$lib/format.js';

  let policy = null;
  let keys = [];
  let policyState = 'reading the register…';
  let appsState = 'reading the register…';
  let now = Date.now();

  onMount(async () => {
    try {
      const j = await getPolicy();
      policy = (j && j.policy) || null;
      policyState = policy ? 'from the register' : 'the register stated no policy';
    } catch {
      policyState = 'register not answering';
    }
    try {
      const s = await getState();
      keys = (s && s.keys) || [];
      if (s && s.now) now = s.now;
      appsState = keys.length === 1 ? '1 app' : keys.length + ' apps';
    } catch {
      appsState = 'register not answering';
    }
  });

  $: rows = keys.map(k => ({ ...k, s: k.status === 'retiring' ? 'retiring' : statusOf(k, now, policy || {}) }));
</script>

<svelte:head>
  <title>Configuration · Ingato+</title>
</svelte:head>

<div class="surface-head">
  <div class="head-main">
    <p class="eyebrow">Configuration</p>
    <h1 class="t-display-m">The rules, and nothing else.</h1>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>Keys</h2><span class="hint">{policyState}</span></div>
  <dl class="facts">
    <dt>Maximum key age</dt><dd>{policy ? policy.maxAgeDays + ' days' : '—'}</dd>
    <dt>Due soon</dt><dd>{policy ? policy.reminderDays + ' days before the rotate-by date' : '—'}</dd>
    <dt>Rotation overlap</dt><dd>{policy ? '0 to ' + policy.maxOverlapHours + ' hours' : '—'}</dd>
  </dl>
  <details class="more"><summary>Details</summary>
    <p class="body">These are the numbers the register checks a new key against, read from GET /api/registry/policy. They are code, not a setting, so there is no control here to change them: a rotate-by date further out than the maximum is refused at the door.</p>
  </details>
</div>

<div class="card">
  <div class="card-head"><h2>Warnings</h2><span class="hint">off</span></div>
  <div class="ctl">
    <label for="set-alert">Warning goes to</label>
    <input id="set-alert" type="text" placeholder="not connected" disabled aria-disabled="true" aria-describedby="alert-note" />
    <span class="unit"></span>
  </div>
  <p class="field-help" id="alert-note">Not connected yet.</p>
  <details class="more"><summary>Details</summary>
    <p class="body">Nothing is stored here and no warning is sent until the alerts channel has a destination. When it does, this is where the address goes and this field becomes a control.</p>
  </details>
</div>

<div class="card">
  <div class="card-head"><h2>Apps tracked</h2><span class="hint">{appsState}</span></div>
  {#if rows.length}
    <div class="rows">
      {#each rows as k (k.fp)}
        <div class="row">
          <div class="who">
            <b>{k.site}</b>
            <span>{k.label || 'no label'} · fp {k.fp} · rotates {day(k.rotate_by)}</span>
          </div>
          <span class="pill" data-state={k.s}>{STATUS_LABEL[k.s] || k.s}</span>
        </div>
      {/each}
    </div>
  {:else}
    <p class="body" style="margin:12px 20px 20px">{appsState === 'register not answering' ? 'The register is not answering, so there is nothing to list.' : 'No apps yet. An app is a site with a key behind it.'}</p>
  {/if}
  <div class="row"><a class="btn ghost" href="/registry">Open the register</a></div>
</div>

<div class="card">
  <div class="card-head"><h2>Who may rotate</h2><span class="hint">the gate decides today</span></div>
  <dl class="facts">
    <dt>Owner</dt><dd>you, through PageGate</dd>
    <dt>Editor</dt><dd>roles are not built yet</dd>
    <dt>Viewer</dt><dd>roles are not built yet</dd>
    <dt>Rotation token</dt><dd>roles are not built yet</dd>
  </dl>
  <details class="more"><summary>Details</summary>
    <p class="body">Today the gate is the only thing deciding who may create, rotate and revoke, and a key carries no role of its own. When roles land: an editor may create and register, a viewer may read the register and the log, and a rotation token may rotate one site and nothing else. The control appears here then and writes to the register.</p>
  </details>
</div>
