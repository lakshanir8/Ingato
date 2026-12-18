<script>
  /* One app, as the launcher draws it: monogram or logo, site, label, fingerprint, and the status the
     register computed from the clock. */
  export let app;
  export let size = 44;
  export let radius = 12;
  /* the monogram names the site, not the word "demo": skip a leading demo/test/staging part and take
     the first letter of the two most meaningful parts, so six sites do not all read the same */
  const mono = (site) => {
    const parts = String(site || '?').split(/[.\-]/).filter(p => p && !/^(demo|test|staging|www|app|dev|example|com|net|io)$/i.test(p));
    const base = parts.length ? parts : String(site || '?').split(/[.\-]/);
    const letters = base.slice(0, 2).map(p => p[0]).join('').toUpperCase();
    return (letters.length === 1 ? base[0].slice(0, 2).toUpperCase() : letters) || '?';
  };
</script>

<a class="app-tile" href="/registry" style={'--tile-size:' + size + 'px;--tile-radius:' + radius + 'px'}>
  <span class="app-logo" aria-hidden="true">
    {#if app.logo}<img src={app.logo} alt="" />{:else}<span class="app-mono">{mono(app.site)}</span>{/if}
  </span>
  <span class="app-txt">
    <b title={app.site}>{app.site}</b>
    <span class="app-label">{app.label || 'no label'}</span>
    <span class="app-fp">fp {app.fp}</span>
  </span>
  <span class="tile-sub">{app.status.replace('_', ' ')}</span>
</a>
