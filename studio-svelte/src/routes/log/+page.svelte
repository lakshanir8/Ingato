<script>
  import PageHead from '$lib/PageHead.svelte';
  /* Slice 5c: the audit log. Each entry hashes the one before it. This page reads the chain and shows
     the newest hash, and it can re-hash the whole log to prove the chain still holds. */
  import { onMount } from 'svelte';
  import { verifyChain } from '$lib/api.js';
  import { registerLog } from '$lib/register.js';
  import { when } from '$lib/format.js';

  let rows = [];
  let ok = false;
  let source = 'reading the log…';
  let head = '—';
  let verdict = '';
  let checking = false;

  async function verify() {
    checking = true;
    verdict = '';
    try {
      const j = await verifyChain();
      verdict = j && j.ok ? 'Chain ok · ' + (j.rows ?? rows.length) + ' rows' : 'Chain broken' + (j && j.broken ? ' at row ' + j.broken : '');
    } catch (e) {
      verdict = 'Could not verify: ' + e.message;
    } finally {
      checking = false;
    }
  }

  onMount(async () => {
    try {
      const j = await registerLog();
      rows = (j && j.rows) || [];
      ok = true;
      head = rows.length ? String(rows[0].hash || '').slice(0, 10) : '—';
      source = rows.length === 1 ? '1 entry' : rows.length + ' entries';
    } catch {
      ok = false;
      source = 'log not answering';
    }
  });
</script>

<svelte:head>
  <title>Audit log · Ingato+</title>
</svelte:head>

<PageHead eyebrow="Ingato log" title="Every change, in order." lede="Each entry hashes the one before it. The register is append-only here: nothing is edited or deleted, so a broken chain means the file was touched outside this page.">
  <div class="head-facts" slot="facts">
    <div class="head-fact"><b>{rows.length || '—'}</b><span>entries</span></div>
    <div class="head-fact"><b>{head}</b><span>head</span></div>
  </div>
</PageHead>

<div class="card">
  <div class="card-head"><h2>Chain</h2><span class="card-note">{verdict || source}</span></div>
  <div class="log">
    {#each rows as r (r.seq)}
      <div class="logrow">
        <span class="ev">{r.event}</span>
        <span>{r.site || ''}{r.fp ? ' · ' + r.fp : ''} {r.note || ''} <span class="ts">{when(r.ts)}</span></span>
        <span class="mono hash">{String(r.hash || '').slice(0, 10)}</span>
      </div>
    {:else}
      <p class="hint" style="padding:12px 0">{ok ? 'No entries yet.' : 'The log is not answering, so the chain cannot be read.'}</p>
    {/each}
  </div>
  <div class="row-actions">
    <button class="btn ghost" type="button" on:click={verify} disabled={checking}>{checking ? 'Verifying…' : 'Verify chain'}</button>
    <a class="btn ghost" href="/api/registry/log/export" download>Export log (JSON)</a>
  </div>
</div>
