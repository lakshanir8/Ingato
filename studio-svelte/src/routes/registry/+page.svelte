<script>
  /* Slice 3: the register itself. Rows are the register's keys, in the register's order of concern:
     overdue first, then due soon, then the rest. Nothing is computed here that the register did not say
     except the status, which is the same rule the register applies, evaluated against the same clock. */
  import { onMount } from 'svelte';
  import { getState } from '$lib/api.js';
  import { day, statusOf, STATUS_LABEL } from '$lib/format.js';

  let keys = [];
  let policy = { maxAgeDays: 90, reminderDays: 14 };
  let now = Date.now();
  let state = 'reading the register…';
  let ok = false;
  let q = '';

  const rank = { overdue: 0, due_soon: 1, active: 2, retiring: 3, revoked: 4 };
  $: rows = keys
    .map(k => ({ ...k, s: k.status === 'retiring' ? 'retiring' : statusOf(k, now, policy) }))
    .filter(k => !q || (k.site + ' ' + (k.label || '') + ' ' + k.fp).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (rank[a.s] ?? 9) - (rank[b.s] ?? 9) || (a.rotate_by || 0) - (b.rotate_by || 0));

  onMount(async () => {
    try {
      const s = await getState();
      keys = (s && s.keys) || [];
      if (s && s.policy) policy = s.policy;
      if (s && s.now) now = s.now;
      ok = true;
      state = keys.length === 1 ? '1 key' : keys.length + ' keys';
    } catch {
      ok = false;
      state = 'register not answering';
    }
  });
</script>

<svelte:head>
  <link rel="stylesheet" href="/assets/tokens.css" />
  <link rel="stylesheet" href="/assets/shell.css" />
  <title>Register · Ingato+</title>
</svelte:head>

<div class="app">
  <aside class="sidebar" aria-label="Sections">
    <div class="side-top">
      <a class="brand" href="/">
        <span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><circle cx="16" cy="16" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M16 3.5v7M16 21.5v7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></span>
        <span class="brand-name">Ingato<span>+</span></span>
      </a>
    </div>
    <nav class="nav">
      <p class="nav-group">Keys</p>
      <a class="nav-item" href="/"><svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-home"/></svg><span>My apps</span></a>
      <a class="nav-item is-on" href="/registry"><svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-key"/></svg><span>Register</span></a>
    </nav>
  </aside>

  <main class="main" id="main">
    <div class="greet">
      <div>
        <h1>Register</h1>
        <p class="lede">Every key you track, its fingerprint, and when it is due.</p>
      </div>
      <div class="greet-tools">
        <label class="search"><svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-search"/></svg><input type="search" placeholder="Search keys…" aria-label="Search keys" bind:value={q} /></label>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h2>Keys</h2><span class="hint">{state}</span></div>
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
        <p class="body" style="margin:12px 20px 20px">{ok ? 'No keys yet. A key is a site with a fingerprint behind it.' : 'The register is not answering, so there is nothing to show.'}</p>
      {/if}
    </div>
  </main>
</div>
