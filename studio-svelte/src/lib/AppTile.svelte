<script>
  /* One app, as the launcher draws it: a tile with its logo or monogram, its site and its status.
     Status comes from the register's own clock, never from a stored flag. */
  export let app;
  export let size = 44;
  export let radius = 12;
  const mono = (site) => (site || '?').split('.')[0].slice(0, 2).toUpperCase();
</script>

<a class="app-tile" href="/#registry" style={'--tile-size:' + size + 'px;--tile-radius:' + radius + 'px'}>
  <span class="app-logo" aria-hidden="true">
    {#if app.logo}<img src={app.logo} alt="" />{:else}<span class="app-mono">{mono(app.site)}</span>{/if}
  </span>
  <span class="app-txt">
    <b>{app.site}</b>
    <span>{app.label || 'no label'} · fp {app.fp}</span>
  </span>
  <span class="tile-sub">{app.status}</span>
</a>
