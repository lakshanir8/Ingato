import { W as ensure_array_like, X as head, p as pop, a as push } from "../../../chunks/index.js";
import { w as when } from "../../../chunks/format.js";
import { e as escape_html } from "../../../chunks/escaping.js";
import { a as attr } from "../../../chunks/attributes.js";
function _page($$payload, $$props) {
  push();
  let rows = [];
  let source = "reading the log…";
  let head$1 = "—";
  let checking = false;
  const each_array = ensure_array_like(rows);
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Audit log · Ingato+</title>`;
  });
  $$payload.out += `<div class="surface-head"><div class="head-main"><p class="eyebrow">Ingato log</p> <h1 class="t-display-m">Every change, in order.</h1> <p class="lede">Each entry hashes the one before it. The register is append-only here: nothing is edited or deleted, so a broken chain means the file was touched outside this page.</p></div> <div class="head-facts"><div class="head-fact"><b>${escape_html(rows.length || "—")}</b><span>entries</span></div> <div class="head-fact"><b>${escape_html(head$1)}</b><span>head</span></div></div></div> <div class="card"><div class="card-head"><h2>Chain</h2><span class="card-note">${escape_html(source)}</span></div> <div class="log">`;
  if (each_array.length !== 0) {
    $$payload.out += "<!--[-->";
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let r = each_array[$$index];
      $$payload.out += `<div class="logrow"><span class="ev">${escape_html(r.event)}</span> <span>${escape_html(r.site || "")}${escape_html(r.fp ? " · " + r.fp : "")} ${escape_html(r.note || "")} <span class="ts">${escape_html(when(r.ts))}</span></span> <span class="mono hash">${escape_html(String(r.hash || "").slice(0, 10))}</span></div>`;
    }
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<p class="hint" style="padding:12px 0">${escape_html("The log is not answering, so the chain cannot be read.")}</p>`;
  }
  $$payload.out += `<!--]--></div> <div class="row-actions"><button class="btn ghost" type="button"${attr("disabled", checking, true)}>${escape_html("Verify chain")}</button> <a class="btn ghost" href="/api/registry/log/export" download="">Export log (JSON)</a></div></div>`;
  pop();
}
export {
  _page as default
};
