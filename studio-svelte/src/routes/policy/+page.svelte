<script>
  /* Slice 4a: Policy. The four numbers the register enforces, then the same rules as the register
     states them, read from GET /api/registry/policy. Nothing on this surface is a control: the policy
     is code, so there is nothing here to switch off. */
  import { onMount } from 'svelte';
  import { getPolicy } from '$lib/api.js';

  let facts = [];
  let state = 'reading the register…';
  let ok = false;

  onMount(async () => {
    try {
      const j = await getPolicy();
      facts = (j && j.facts) || [];
      ok = true;
      state = facts.length + (facts.length === 1 ? ' rule' : ' rules');
    } catch {
      ok = false;
      state = 'register not answering';
    }
  });
</script>

<svelte:head>
  <title>Policy · Ingato+</title>
</svelte:head>

<div class="surface-head">
  <div class="head-main">
    <p class="eyebrow">Policy</p>
    <h1 class="t-display-m">The rules are the product.</h1>
    <p class="lede">Ingato's policy is code, not a setting. Nothing here can be switched off from the interface.</p>
  </div>
</div>

<div class="card">
  <div class="grid-2">
    <div class="policy"><span class="p-n">90 days</span><span class="p-l">Maximum key age. A rotate-by date further out is refused.</span></div>
    <div class="policy"><span class="p-n">One live key</span><span class="p-l">Per site. A second one is refused, even under concurrent writers. Rotate instead.</span></div>
    <div class="policy"><span class="p-n">0–72 h</span><span class="p-l">Overlap on rotate and revoke, then the old key stops.</span></div>
    <div class="policy"><span class="p-n">5 / min</span><span class="p-l">Pings per key, then 429. Noise is capped in the log.</span></div>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>As the register states it</h2><span class="hint">{state}</span></div>
  {#if facts.length}
    <dl class="facts">
      {#each facts as f}
        <dt>{f.rule}</dt>
        <dd>{f.value}</dd>
      {/each}
    </dl>
    <div class="card-body">
      <details class="more"><summary>Details</summary>
        <ul>
          {#each facts as f}<li><b>{f.rule}</b> — {f.detail}</li>{/each}
        </ul>
      </details>
    </div>
  {:else}
    <p class="body" style="margin:12px 20px 20px">{ok ? 'The register stated no rules.' : 'The register is not answering, so the rules cannot be read from it. The four numbers above are the policy this build carries.'}</p>
  {/if}
</div>

<div class="card">
  <div class="card-head"><h2>What is never stored</h2><span class="hint">fingerprints only</span></div>
  <div class="card-body">
  <details class="more" open><summary>Details</summary>
    <p class="body">The register holds an 8-character fingerprint of each key and nothing else. Fields named key, value, secret, token or password are refused at the door. A stolen register gives an attacker nothing to use.</p>
    <h3 class="sub">Log</h3>
    <p class="body">Every entry hashes the one before it. Editing or deleting a row breaks the chain, and Verify chain re-hashes the whole log. Anchoring the newest hash outside the database is available on the self-hosted build.</p>
    <h3 class="sub">Health, honestly</h3>
    <p class="body">A fingerprint can be judged by date, not by use: the register never holds the value, so it cannot ask Cloudflare whether a token still works. The one real check happens at creation, before the value is dropped. After that, status comes from the rotate-by date.</p>
  </details>
  </div>
</div>
