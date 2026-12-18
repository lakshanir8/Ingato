<script>
  import PageHead from '$lib/PageHead.svelte';
  /* Slice 5a: APIs. There are none, and the page says so with the reason, rather than showing an
     empty table that reads like a broken one. */
</script>

<svelte:head>
  <title>APIs · Ingato+</title>
</svelte:head>

<PageHead eyebrow="APIs" title="Not built yet." lede="This section will list the endpoints the studio exposes for other tools. There are none to list: the only routes that exist are PageGate's gate and the Cloudflare relay, and neither is a public API."></PageHead>

<div class="card">
  <div class="empty">
    <p class="empty-title">No endpoints yet</p>
    <p class="empty-body">When the register gets a documented endpoint for other tools, it is listed here with its method, its scopes and a sample call. Until then, keys are registered through this interface only.</p>
    <a class="btn ghost" href="/settings">See what is wired</a>
  </div>
</div>
