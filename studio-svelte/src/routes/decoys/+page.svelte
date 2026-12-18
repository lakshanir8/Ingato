<script>
  /* Slice 7b: decoy keys. The value is generated in this tab and shown once; the register keeps the
     fingerprint and nothing else. A decoy is the only way this register can say a key was used by
     someone else, because a fingerprint can be judged by date but not by use. */
  import { onMount } from 'svelte';
  import { getDecoys, addDecoy, removeDecoy } from '$lib/api.js';
  import { generateDecoy } from '$lib/scanner/decoy.js';
  import { when } from '$lib/format.js';

  let decoys = [];
  let label = '';
  let planted = '';
  let shown = null;
  let note = '';
  let listState = 'reading the register…';

  async function load() {
    try {
      const j = await getDecoys();
      decoys = (j && j.decoys) || [];
      listState = decoys.length === 1 ? '1 watching' : decoys.length + ' watching';
    } catch {
      listState = 'register not answering';
    }
  }

  async function generate() {
    note = 'Generating…';
    try {
      const d = await generateDecoy({ label: label || 'decoy' });
      await addDecoy({ fp: d.fp, label: label || 'decoy', site: planted || '' });
      shown = { value: d.value, fp: d.fp };
      note = 'Recorded. This is the only time the value is shown.';
      label = '';
      planted = '';
      await load();
    } catch (e) {
      note = e.message;
    }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(shown.value); note = 'Copied.'; } catch { note = 'Copy by hand: the browser refused the clipboard.'; }
  }

  async function retire(id) {
    try { await removeDecoy(id); await load(); } catch (e) { note = e.message; }
  }

  function exportJson() {
    const body = JSON.stringify({ version: 'ingato-decoys-v1', decoys: decoys.map(d => ({ fp: d.fp, label: d.label, site: d.site, created: d.created })) }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    a.download = 'decoys.json';
    a.click();
  }

  onMount(load);
</script>

<svelte:head>
  <title>Decoy keys · Ingato+</title>
</svelte:head>

<div class="surface-head">
  <div class="head-main">
    <p class="eyebrow">Decoy keys</p>
    <h1 class="t-display-m">A key that only ever proves a leak.</h1>
    <p class="lede">A fingerprint cannot be judged by use, so a decoy is the only way this register can say a key was used by someone else. The value is never valid anywhere: plant it where a real key would never be, and any appearance of it in a scan is a use you did not make.</p>
  </div>
  <div class="head-facts">
    <div class="head-fact"><b>{decoys.filter(d => d.state !== 'retired').length}</b><span>watching</span></div>
    <div class="head-fact"><b>0</b><span>alerts</span></div>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>Generate a decoy</h2><span class="hint">shown once</span></div>
  <div class="grid-2">
    <label class="field">
      <span class="field-label">Label</span>
      <input type="text" spellcheck="false" placeholder="billing canary" bind:value={label} />
      <span class="field-help">How a hit is named in the alert. Name the place it guards.</span>
    </label>
    <label class="field">
      <span class="field-label">Planted in</span>
      <input type="text" spellcheck="false" placeholder="acme-site/.env.staging" bind:value={planted} />
      <span class="field-help">Where you put it. Optional, and worth recording.</span>
    </label>
  </div>
  <div class="row">
    <button class="btn primary" type="button" on:click={generate}>Generate decoy</button>
  </div>
  {#if shown}
    <div class="card-body">
      <div class="secret"><code>{shown.value}</code><button class="btn primary" type="button" on:click={copy}>Copy</button></div>
      <p class="warn">This is the only time the value is shown. Ingato keeps the fingerprint, never the value, so a lost decoy is replaced rather than recovered.</p>
      <dl class="facts">
        <dt>Fingerprint</dt><dd class="t-mono">{shown.fp}</dd>
      </dl>
    </div>
  {/if}
  {#if note}<p class="hint" style="padding:0 20px 12px">{note}</p>{/if}
</div>

<div class="card">
  <div class="card-head"><h2>Watching</h2><span class="hint">{listState}</span></div>
  {#if decoys.length}
    <div class="rows">
      {#each decoys as d (d.id)}
        <div class="row">
          <div class="who">
            <b>{d.label || 'decoy'}</b>
            <span>fp {d.fp} · {d.site || 'place not recorded'} · {when(d.created)}</span>
          </div>
          {#if d.state === 'retired'}
            <span class="pill" data-state="revoked">retired</span>
          {:else}
            <button class="btn ghost" type="button" on:click={() => retire(d.id)}>Retire</button>
          {/if}
        </div>
      {/each}
    </div>
  {:else}
    <div class="empty">
      <p class="empty-title">No decoy yet</p>
      <p class="empty-body">Generate one and put it where a real key would never be: a staging env file, an old config, a shared doc. Nothing else in the register can tell you a key was used; a decoy can.</p>
    </div>
  {/if}
  <div class="row">
    <button class="btn ghost" type="button" on:click={exportJson}>Export decoys.json</button>
  </div>
</div>

<style>
  /* a date that ends in an ellipsis reads as a whole date and is not one. The detail line wraps
     instead, so the label, the fingerprint, the place and the time are all readable at phone width. */
  :global(.row .who span){ white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere; }
</style>
