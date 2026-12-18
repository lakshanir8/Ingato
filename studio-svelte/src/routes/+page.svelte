<script>
  /* Slice 2: My apps and the Layout dialog. Tiles are the register's keys; the layout is the
     register's row. If the register does not answer, the page says so and the Layout control stays
     disabled rather than pretending. The rail, the phone bar and the theme control live in the
     layout, once, for every surface. */
  import { onMount } from 'svelte';
  import { getUI, getState } from '$lib/api.js';
  import LayoutDialog from '$lib/LayoutDialog.svelte';
  import AppTile from '$lib/AppTile.svelte';

  let ui = { name: 'Ingato+', tile: { size: 44, radius: 12, gap: 12 }, icon: { size: 20, placement: 'start' }, list: { columns: 4 }, nav: { order: ['home', 'create', 'registry', 'policy', 'groups', 'apis', 'activity', 'log', 'settings'] } };
  let apps = [];
  let registerState = 'reading the register…';
  let registerOk = false;
  let dialog = false;

  function paintLayout(u) {
    const r = document.documentElement.style;
    if (u.tile) { r.setProperty('--tile-size', u.tile.size + 'px'); r.setProperty('--tile-radius', u.tile.radius + 'px'); r.setProperty('--tile-gap', u.tile.gap + 'px'); }
    if (u.icon) { r.setProperty('--icon-size', u.icon.size + 'px'); r.setProperty('--icon-placement', u.icon.placement === 'end' ? 'row-reverse' : u.icon.placement === 'top' ? 'column' : 'row'); }
    if (u.list) r.setProperty('--list-columns', String(u.list.columns));
  }

  onMount(async () => {
    try {
      const j = await getUI();
      if (j && j.ui) { ui = { ...ui, ...j.ui }; paintLayout(ui); }
    } catch {}
    try {
      const s = await getState();
      apps = (s && s.keys) || [];
      registerOk = true;
      registerState = apps.length === 1 ? '1 app' : apps.length + ' apps';
    } catch (e) {
      registerOk = false;
      registerState = 'register not answering';
    }
  });
</script>

<svelte:head>
  <link rel="stylesheet" href="/assets/app-tile.css" />
  <title>My apps · Ingato+</title>
</svelte:head>

<div class="greet">
  <div>
    <h1>My apps</h1>
    <p class="lede">Fingerprints only, status computed from the clock.</p>
  </div>
  <div class="greet-tools">
    <button class="btn sq" id="btn-layout" type="button" aria-label="Layout" title="Layout and name" disabled={!registerOk} on:click={() => (dialog = true)}>
      <svg class="ic ic-18" aria-hidden="true"><use href="/assets/icons.svg#ic-columns" /></svg>
    </button>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>Apps tracked</h2><span class="hint">{registerState}</span></div>
  {#if apps.length}
    <div class="app-grid">
      {#each apps as app (app.fp)}
        <AppTile {app} size={ui.tile.size} radius={ui.tile.radius} placement={ui.icon.placement} />
      {/each}
    </div>
  {:else}
    <p class="body" style="margin:12px 20px 20px">{registerOk ? 'No apps yet. An app is a site with a key behind it.' : 'The register is not answering, so there is nothing to show and nothing to change.'}</p>
  {/if}
</div>

{#if dialog}
  <LayoutDialog {ui} on:close={() => (dialog = false)} on:saved={(e) => { ui = { ...ui, ...e.detail }; paintLayout(ui); }} />
{/if}
