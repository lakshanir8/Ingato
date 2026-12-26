import { X as head, W as ensure_array_like, p as pop, a as push } from "../../../chunks/index.js";
import { s as statusOf, d as day, S as STATUS_LABEL } from "../../../chunks/format.js";
import { a as attr } from "../../../chunks/attributes.js";
import { e as escape_html } from "../../../chunks/escaping.js";
function _page($$payload, $$props) {
  push();
  let rows;
  let keys = [];
  let policy = { reminderDays: 14 };
  let now = Date.now();
  let state = "reading the register…";
  let q = "";
  const rank = {
    overdue: 0,
    due_soon: 1,
    active: 2,
    retiring: 3,
    revoked: 4
  };
  rows = keys.map((k) => ({
    ...k,
    s: k.status === "retiring" ? "retiring" : statusOf(k, now, policy)
  })).filter((k) => !q).sort((a, b) => (rank[a.s] ?? 9) - (rank[b.s] ?? 9) || (a.rotate_by || 0) - (b.rotate_by || 0));
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Register · Ingato+</title>`;
  });
  $$payload.out += `<div class="greet"><div><h1>Register</h1> <p class="lede">Every key you track, its fingerprint, and when it is due.</p></div> <div class="greet-tools"><label class="search"><svg class="ic" aria-hidden="true"><use href="/assets/icons.svg#ic-search"></use></svg><input type="search" placeholder="Search keys…" aria-label="Search keys"${attr("value", q)}></label></div></div> <div class="card"><div class="card-head"><h2>Keys</h2><span class="hint">${escape_html(state)}</span></div> `;
  if (rows.length) {
    $$payload.out += "<!--[-->";
    const each_array = ensure_array_like(rows);
    $$payload.out += `<div class="rows"><!--[-->`;
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let k = each_array[$$index];
      $$payload.out += `<div class="row"><div class="who"><b>${escape_html(k.site)}</b> <span>${escape_html(k.label || "no label")} · fp ${escape_html(k.fp)} · rotates ${escape_html(day(k.rotate_by))}</span></div> <span class="pill"${attr("data-state", k.s)}>${escape_html(STATUS_LABEL[k.s] || k.s)}</span></div>`;
    }
    $$payload.out += `<!--]--></div>`;
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<p class="body" style="margin:12px 20px 20px">${escape_html("The register is not answering, so there is nothing to show.")}</p>`;
  }
  $$payload.out += `<!--]--></div>`;
  pop();
}
export {
  _page as default
};
