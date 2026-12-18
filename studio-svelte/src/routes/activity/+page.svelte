<script>
  /* Slice 5b: Activity. The human view of the audit log: the same rows, newest first, filterable by
     what happened. Nothing is counted here that the log did not record. */
  import { onMount } from 'svelte';
  import { getLog } from '$lib/api.js';
  import { when } from '$lib/format.js';

  let rows = [];
  let ok = false;
  let source = 'reading the log…';
  let filter = 'all';

  const KINDS = [
    ['all', 'All'], ['create', 'Created'], ['rotate', 'Rotated'], ['revoke', 'Revoked'], ['ping', 'Pings']
  ];
  const kindOf = (r) => (r.event === 'registered' ? 'create' : r.event === 'rotated' ? 'rotate' : r.event === 'revoked' ? 'revoke' : r.event === 'ping' ? 'ping' : r.event);

  $: shown = rows.filter(r => filter === 'all' || kindOf(r) === filter);
  $: today = rows.filter(r => new Date(Number(r.ts)).toDateString() === new Date().toDateString()).length;

  onMount(async () => {
    try {
      const j = await getLog(200);
      rows = (j && j.rows) || [];
      ok = true;
      source = rows.length === 1 ? '1 action' : rows.length + ' actions';
    } catch {
      ok = false;
      source = 'log not answering';
    }
  });
</script>

<svelte:head>
  <title>Activity · Ingato+</title>
</svelte:head>

<div class="surface-head">
  <div class="head-main">
    <p class="eyebrow">Activity</p>
    <h1 class="t-display-m">What you did, in order.</h1>
    <p class="lede">Every action you took, newest first. The audit log is the same events kept as a hash chain; this is the human view.</p>
  </div>
  <div class="head-facts">
    <div class="head-fact"><b>{rows.length || '—'}</b><span>actions</span></div>
    <div class="head-fact"><b>{rows.length ? today : '—'}</b><span>today</span></div>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>Actions</h2><span class="card-note">{source}</span></div>
  <div class="filters">
    <div class="seg" role="group" aria-label="Filter activity">
      {#each KINDS as [id, label]}
        <button class:is-on={filter === id} type="button" on:click={() => (filter = id)}>{label}</button>
      {/each}
    </div>
  </div>
  <div class="log">
    {#each shown as r (r.seq)}
      <div class="logrow">
        <span class="ev">{r.event}</span>
        <span>{r.site || ''}{r.fp ? ' · ' + r.fp : ''} {r.note || ''}</span>
        <span class="ts">{when(r.ts)}</span>
      </div>
    {:else}
      <p class="hint" style="padding:12px 0">{ok ? 'Nothing recorded yet.' : 'The log is not answering, so nothing can be shown.'}</p>
    {/each}
  </div>
</div>
