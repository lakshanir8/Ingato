<script>
  /* Create: the handoff. Making a token is the token studio's job - it talks to Cloudflare through the
     relay, creates the token and shows the value once. This shell carries the register, which keeps the
     fingerprint and never the value. So this page says that plainly and points at the two real actions
     that exist here today. */
</script>

<svelte:head>
  <title>Create · Ingato+</title>
</svelte:head>

<div class="surface-head">
  <div class="head-main">
    <p class="eyebrow">Create</p>
    <h1 class="t-display-m">A token, made once, remembered by fingerprint.</h1>
    <p class="lede">Making a token belongs to the token studio: it works out what a job needs, creates the token on your Cloudflare account and shows the value once. This shell keeps the register. The value is never stored here.</p>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>Where this goes</h2><span class="hint">two paths</span></div>
  <div class="rows">
    <div class="row">
      <div class="who">
        <b>Make a new token</b>
        <span>The studio's four steps: connect with a bootstrap token, say what the job needs, review the permissions and the rotate-by date, then take the value once.</span>
      </div>
      <span class="pill" data-state="retiring">studio, not carried yet</span>
    </div>
    <div class="row">
      <div class="who">
        <b>Track a token you already made</b>
        <span>Register its fingerprint, its site and its rotate-by date. The register keeps those and nothing else.</span>
      </div>
      <a class="btn ghost" href="/registry">Open the register</a>
    </div>
  </div>
</div>

<div class="card">
  <div class="card-head"><h2>The studio's steps</h2><span class="hint">when it lands here</span></div>
  <dl class="facts">
    <dt>1 Connect</dt><dd>a bootstrap token with Account API Tokens: Edit, held in the tab and sent only to your own account through this site's relay</dd>
    <dt>2 Need</dt><dd>the job in plain words, turned into a permission set you can read before anything is created</dd>
    <dt>3 Review</dt><dd>token name, account, permissions and the rotate-by date, all shown before the token exists</dd>
    <dt>4 Token</dt><dd>the value shown once, its fingerprint written to the register, the value dropped</dd>
  </dl>
  <details class="more"><summary>Details</summary>
    <p class="body">The studio is the one part of this app that holds a secret, and only for as long as it takes to hand it over once. Nothing about it is in this build yet: the shell, the register, the log, the scanner and the decoys are. Until it is carried over, a token made in the Cloudflare dashboard is tracked here by its fingerprint, which is all the register ever needs.</p>
  </details>
</div>
