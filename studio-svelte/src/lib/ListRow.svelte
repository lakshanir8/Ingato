<script>
  /* One row of a list: a name, a detail line, and whatever action the page gives it. The markup is the
     sheet's own .row / .who / b / span, unchanged, so nothing that was verified moves. */
  export let title = '';
  export let detail = '';
</script>

<div class="row">
  <div class="who">
    <b>{title}</b>
    <span>{detail}</span>
  </div>
  <slot />
</div>

<style>
  /* A detail line that ends in an ellipsis reads as complete and is not: it hides the fingerprint and
     the date. Every row wraps instead, at any width, so nothing in a row is ever half-shown. */
  :global(.row .who span){ white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere; }
</style>
