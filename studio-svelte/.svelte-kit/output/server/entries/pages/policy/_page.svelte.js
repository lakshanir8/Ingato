import { X as head, W as ensure_array_like, p as pop, a as push } from "../../../chunks/index.js";
import { e as escape_html } from "../../../chunks/escaping.js";
function _page($$payload, $$props) {
  push();
  let facts = [];
  let state = "reading the register…";
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Policy · Ingato+</title>`;
  });
  $$payload.out += `<div class="surface-head"><div class="head-main"><p class="eyebrow">Policy</p> <h1 class="t-display-m">The rules are the product.</h1> <p class="lede">Ingato's policy is code, not a setting. Nothing here can be switched off from the interface.</p></div></div> <div class="card"><div class="grid-2"><div class="policy"><span class="p-n">90 days</span><span class="p-l">Maximum key age. A rotate-by date further out is refused.</span></div> <div class="policy"><span class="p-n">One live key</span><span class="p-l">Per site. A second one is refused, even under concurrent writers. Rotate instead.</span></div> <div class="policy"><span class="p-n">0–72 h</span><span class="p-l">Overlap on rotate and revoke, then the old key stops.</span></div> <div class="policy"><span class="p-n">5 / min</span><span class="p-l">Pings per key, then 429. Noise is capped in the log.</span></div></div></div> <div class="card"><div class="card-head"><h2>As the register states it</h2><span class="hint">${escape_html(state)}</span></div> `;
  if (facts.length) {
    $$payload.out += "<!--[-->";
    const each_array = ensure_array_like(facts);
    const each_array_1 = ensure_array_like(facts);
    $$payload.out += `<dl class="facts"><!--[-->`;
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let f = each_array[$$index];
      $$payload.out += `<dt>${escape_html(f.rule)}</dt> <dd>${escape_html(f.value)}</dd>`;
    }
    $$payload.out += `<!--]--></dl> <div class="card-body"><details class="more"><summary>Details</summary> <ul><!--[-->`;
    for (let $$index_1 = 0, $$length = each_array_1.length; $$index_1 < $$length; $$index_1++) {
      let f = each_array_1[$$index_1];
      $$payload.out += `<li><b>${escape_html(f.rule)}</b> — ${escape_html(f.detail)}</li>`;
    }
    $$payload.out += `<!--]--></ul></details></div>`;
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<p class="body" style="margin:12px 20px 20px">${escape_html("The register is not answering, so the rules cannot be read from it. The four numbers above are the policy this build carries.")}</p>`;
  }
  $$payload.out += `<!--]--></div> <div class="card"><div class="card-head"><h2>What is never stored</h2><span class="hint">fingerprints only</span></div> <div class="card-body"><details class="more" open><summary>Details</summary> <p class="body">The register holds an 8-character fingerprint of each key and nothing else. Fields named key, value, secret, token or password are refused at the door. A stolen register gives an attacker nothing to use.</p> <h3 class="sub">Log</h3> <p class="body">Every entry hashes the one before it. Editing or deleting a row breaks the chain, and Verify chain re-hashes the whole log. Anchoring the newest hash outside the database is available on the self-hosted build.</p> <h3 class="sub">Health, honestly</h3> <p class="body">A fingerprint can be judged by date, not by use: the register never holds the value, so it cannot ask Cloudflare whether a token still works. The one real check happens at creation, before the value is dropped. After that, status comes from the rotate-by date.</p></details></div></div>`;
  pop();
}
export {
  _page as default
};
