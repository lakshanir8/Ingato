<script>
  /* The shell, once, for every surface: the rail on a desk, a bar on a phone, the theme control in
     both places. The nine sections and their order come from the register's own settings row, so a
     nav order changed in Layout and name is the order drawn here. */
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { getUI } from '$lib/api.js';

  const THEMES = ['system', 'light', 'dark'];
  const ICON = { system: 'device', light: 'sun', dark: 'moon' };
  const ORDER = ['home', 'create', 'registry', 'policy', 'groups', 'apis', 'activity', 'log', 'settings'];
  const NAV = {
    home: { label: 'My apps', icon: 'ic-home', href: '/' },
    create: { label: 'Create', icon: 'ic-create', href: '/create' },
    registry: { label: 'Register', icon: 'ic-key', href: '/registry' },
    policy: { label: 'Policy', icon: 'ic-policy', href: '/policy' },
    groups: { label: 'Groups', icon: 'ic-columns', href: '/groups' },
    apis: { label: 'APIs', icon: 'ic-tag', href: '/apis' },
    activity: { label: 'Activity', icon: 'ic-activity', href: '/activity' },
    log: { label: 'Audit log', icon: 'ic-log', href: '/log' },
    settings: { label: 'Configuration', icon: 'ic-settings', href: '/settings' }
  };

  let mode = 'system';
  let order = ORDER;

  function apply(next, save = true) {
    mode = next;
    document.documentElement.dataset.theme = next;
    if (save) {
      try { localStorage.setItem('ingato-theme', next); } catch {}
      /* the one setting the page itself writes to the register */
      fetch('/api/studio/ui', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ theme: next })
      }).catch(() => {});
    }
  }
  const cycle = () => apply(THEMES[(THEMES.indexOf(mode) + 1) % THEMES.length]);

  onMount(async () => {
    let stored = null;
    try { stored = localStorage.getItem('ingato-theme'); } catch {}
    apply(stored && THEMES.includes(stored) ? stored : 'system', false);
    try {
      const j = await getUI();
      if (j && j.ui && j.ui.name) document.title = j.ui.name + ' · Ingato+';
      if (j && j.ui && j.ui.nav && Array.isArray(j.ui.nav.order)) {
        const o = j.ui.nav.order.filter(id => NAV[id]);
        if (o.length === ORDER.length) order = o;
      }
    } catch {}
  });

  $: here = $page.url.pathname;
  const isOn = (id, path) => (id === 'home' ? path === '/' : path === NAV[id].href);
</script>

<svelte:head>
  <link rel="stylesheet" href="/assets/tokens.css" />
  <link rel="stylesheet" href="/assets/shell.css" />
</svelte:head>

<a class="skip" href="#main">Skip to content</a>

<div class="app">
  <header class="phone-bar">
    <a class="brand" href="/">
      <span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><circle cx="16" cy="16" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M16 3.5v7M16 21.5v7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></span>
      <span class="brand-name">Ingato<span>+</span></span>
    </a>
    <button class="icon-btn theme-btn" type="button" on:click={cycle} aria-label={'Theme: ' + mode} title={'Theme: ' + mode}>
      <svg class="ic ic-18" aria-hidden="true"><use href={'/assets/icons.svg#ic-' + ICON[mode]} /></svg>
    </button>
    <button class="avatar-btn" type="button" aria-label="Account menu">L</button>
  </header>

  <aside class="sidebar" aria-label="Sections">
    <div class="side-top">
      <a class="brand" href="/">
        <span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><circle cx="16" cy="16" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M16 3.5v7M16 21.5v7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></span>
        <span class="brand-name">Ingato<span>+</span></span>
      </a>
    </div>
    <nav class="nav" aria-label="Sections">
      <p class="nav-group">Sections</p>
      {#each order as id}
        <a class="nav-item" class:is-on={isOn(id, here)} href={NAV[id].href}>
          <svg class="ic" aria-hidden="true"><use href={'/assets/icons.svg#' + NAV[id].icon} /></svg><span>{NAV[id].label}</span>
        </a>
        {#if id === 'registry'}
          <p class="nav-group">Security</p>
          <a class="nav-item" class:is-on={here === '/leaks'} href="/leaks">
            <svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-search" /></svg><span>Leak scanner</span>
          </a>
          <a class="nav-item" class:is-on={here === '/decoys'} href="/decoys">
            <svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-lock" /></svg><span>Decoy keys</span>
          </a>
        {/if}
      {/each}
    </nav>
    <div class="side-foot">
      <div class="account-row">
        <button class="icon-btn theme-btn" type="button" on:click={cycle} aria-label={'Theme: ' + mode} title={'Theme: ' + mode}>
          <svg class="ic ic-18" aria-hidden="true"><use href={'/assets/icons.svg#ic-' + ICON[mode]} /></svg>
        </button>
        <button class="account-chip" type="button">
          <span class="avatar" aria-hidden="true">L</span>
          <span class="who"><b>Lakshan</b><span>owner</span></span>
        </button>
      </div>
    </div>
  </aside>

  <main class="main" id="main">
    <slot />
  </main>
</div>
