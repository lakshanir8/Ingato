import { W as ensure_array_like, X as head, p as pop, a as push } from "../../../chunks/index.js";
import { w as when } from "../../../chunks/format.js";
import { e as escape_html } from "../../../chunks/escaping.js";
import { a as attr } from "../../../chunks/attributes.js";
function _page($$payload, $$props) {
  push();
  let shown, today;
  let rows = [];
  let source = "reading the log…";
  let filter = "all";
  const KINDS = [
    ["all", "All"],
    ["create", "Created"],
    ["rotate", "Rotated"],
    ["revoke", "Revoked"],
    ["ping", "Pings"]
  ];
  shown = rows.filter((r) => filter === "all");
  today = rows.filter((r) => new Date(Number(r.ts)).toDateString() === (/* @__PURE__ */ new Date()).toDateString()).length;
  const each_array = ensure_array_like(KINDS);
  const each_array_1 = ensure_array_like(shown);
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Activity · Ingato+</title>`;
  });
  $$payload.out += `<div class="surface-head"><div class="head-main"><p class="eyebrow">Activity</p> <h1 class="t-display-m">What you did, in order.</h1> <p class="lede">Every action you took, newest first. The audit log is the same events kept as a hash chain; this is the human view.</p></div> <div class="head-facts"><div class="head-fact"><b>${escape_html(rows.length || "—")}</b><span>actions</span></div> <div class="head-fact"><b>${escape_html(rows.length ? today : "—")}</b><span>today</span></div></div></div> <div class="card"><div class="card-head"><h2>Actions</h2><span class="card-note">${escape_html(source)}</span></div> <div class="filters"><div class="seg" role="group" aria-label="Filter activity"><!--[-->`;
  for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
    let [id, label] = each_array[$$index];
    $$payload.out += `<button type="button"${attr("class", [filter === id ? "is-on" : ""].filter(Boolean).join(" "))}>${escape_html(label)}</button>`;
  }
  $$payload.out += `<!--]--></div></div> <div class="log">`;
  if (each_array_1.length !== 0) {
    $$payload.out += "<!--[-->";
    for (let $$index_1 = 0, $$length = each_array_1.length; $$index_1 < $$length; $$index_1++) {
      let r = each_array_1[$$index_1];
      $$payload.out += `<div class="logrow"><span class="ev">${escape_html(r.event)}</span> <span>${escape_html(r.site || "")}${escape_html(r.fp ? " · " + r.fp : "")} ${escape_html(r.note || "")}</span> <span class="ts">${escape_html(when(r.ts))}</span></div>`;
    }
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<p class="hint" style="padding:12px 0">${escape_html("The log is not answering, so nothing can be shown.")}</p>`;
  }
  $$payload.out += `<!--]--></div></div>`;
  pop();
}
export {
  _page as default
};
