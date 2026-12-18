<script>
  /* First slice: the shell and the theme control, ported from studio/assets/app.js.
     One button cycles system, light and dark, and its icon follows the mode. */
  import { onMount } from 'svelte';
  const THEMES = ['system', 'light', 'dark'];
  let mode = 'system';
  const ICON = { system: 'device', light: 'sun', dark: 'moon' };

  function apply(next, save = true) {
    mode = next;
    document.documentElement.dataset.theme = next;
    if (save) { try { localStorage.setItem('ingato-theme', next); } catch {} }
  }
  function cycle() { apply(THEMES[(THEMES.indexOf(mode) + 1) % THEMES.length]); }

  onMount(() => {
    let stored = null;
    try { stored = localStorage.getItem('ingato-theme'); } catch {}
    apply(stored && THEMES.includes(stored) ? stored : 'system', false);
  });
</script>

<svelte:head>
  <link rel="stylesheet" href="/assets/tokens.css" />
  <link rel="stylesheet" href="/assets/shell.css" />
</svelte:head>

<aside class="sidebar" aria-label="Sections">
  <div class="side-top">
    <a class="brand" href="/">
      <span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><circle cx="16" cy="16" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M16 3.5v7M16 21.5v7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></span>
      <span class="brand-name">Ingato<span>+</span></span>
    </a>
  </div>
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
  <p class="eyebrow">Settings</p>
  <h1 class="t-display-m">The rules,<br />and nothing else.</h1>
</main>
