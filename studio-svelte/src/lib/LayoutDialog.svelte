<script>
  /* Layout and name: the look of the launcher, edited where it is seen.
     Every control writes to the register through /api/studio/ui and reads back. Anatomy (dialog, ctl
     rows, navlist) is the current build's, carried over rather than reinvented. */
  import { createEventDispatcher } from 'svelte';
  export let ui;
  const dispatch = createEventDispatcher();

  const NAV_LABEL = { home: 'My apps', create: 'Create', registry: 'Register', policy: 'Policy', groups: 'Groups', apis: 'APIs', activity: 'Activity', log: 'Audit log', settings: 'Configuration' };
  let name = ui.name || '';
  let tile = { ...ui.tile };
  let icon = { ...ui.icon };
  let list = { ...ui.list };
  let order = [...(ui.nav.order || [])];
  let busy = false;
  let note = '';

  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const [x] = order.splice(i, 1);
    order.splice(j, 0, x);
    order = [...order];
  }

  async function save() {
    busy = true; note = '';
    try {
      const r = await fetch('/api/studio/ui', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, tile: { size: +tile.size, radius: +tile.radius, gap: +tile.gap }, icon: { size: +icon.size, placement: icon.placement }, list: { columns: +list.columns }, nav: { order } }),
      });
      const b = await r.json().catch(() => null);
      if (!r.ok) throw new Error((b && b.error) || 'the register refused it');
      note = 'Saved to the register';
      dispatch('saved', b.ui);
    } catch (e) {
      note = e.message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="dialog-scrim">
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
    <h2 id="dlg-title">Layout and name</h2>
    <p class="dialog-body">Changes show on the page as you type. Save writes them to the register.</p>

    <div class="ctl"><label for="set-name">Product name</label><input id="set-name" type="text" maxlength="40" bind:value={name} /><span class="unit"></span></div>
    <div class="ctl"><label for="t-size">Tile size</label><input id="t-size" type="number" min="28" max="96" bind:value={tile.size} /><span class="unit">px</span></div>
    <div class="ctl"><label for="t-radius">Tile radius</label><input id="t-radius" type="number" min="0" max="32" bind:value={tile.radius} /><span class="unit">px</span></div>
    <div class="ctl"><label for="t-gap">Tile gap</label><input id="t-gap" type="number" min="0" max="40" bind:value={tile.gap} /><span class="unit">px</span></div>
    <div class="ctl"><label for="i-size">Icon size</label><input id="i-size" type="number" min="12" max="48" bind:value={icon.size} /><span class="unit">px</span></div>
    <div class="ctl">
      <label for="i-place">Icon placement</label>
      <select id="i-place" bind:value={icon.placement}>
        <option value="start">Before the name</option>
        <option value="end">After the name</option>
        <option value="top">Above the name</option>
      </select>
      <span class="unit"></span>
    </div>
    <div class="ctl"><label for="l-cols">List columns</label><input id="l-cols" type="number" min="1" max="8" bind:value={list.columns} /><span class="unit"></span></div>

    <div class="card" id="card-nav">
      <div class="card-head"><h2>Nav order</h2><span class="hint">top to bottom</span></div>
      <ol class="navlist">
        {#each order as id, i}
          <li>
            <span class="nm">{NAV_LABEL[id] || id}</span>
            <button type="button" aria-label={'Move ' + (NAV_LABEL[id] || id) + ' up'} disabled={i === 0} on:click={() => move(i, -1)}>↑</button>
            <button type="button" aria-label={'Move ' + (NAV_LABEL[id] || id) + ' down'} disabled={i === order.length - 1} on:click={() => move(i, 1)}>↓</button>
          </li>
        {/each}
      </ol>
    </div>

    <div class="dialog-actions">
      {#if note}<span class="hint" aria-live="polite">{note}</span>{/if}
      <button class="btn primary" type="button" on:click={save} disabled={busy}>Save layout</button>
      <button class="btn ghost" type="button" on:click={() => dispatch('close')}>Done</button>
    </div>
  </div>
</div>
