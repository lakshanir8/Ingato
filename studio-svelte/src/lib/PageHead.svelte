<script>
  /* The page header, once. Every surface states the same three things: what section this is, what it
     says in one line, and a sentence of orientation. The facts on the right are the page's own, so they
     come through a slot and the header does not guess at them. */
  export let eyebrow = '';
  export let title = '';
  export let lede = '';
</script>

<div class="surface-head">
  <div class="head-main">
    {#if eyebrow}<p class="eyebrow">{eyebrow}</p>{/if}
    <h1 class="t-display-m">{title}</h1>
    {#if lede}<p class="lede">{lede}</p>{/if}
  </div>
  <slot name="facts" />
</div>
