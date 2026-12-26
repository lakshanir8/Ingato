import { X as head, W as ensure_array_like, p as pop, a as push } from "../../../chunks/index.js";
import { s as statusOf, d as day, S as STATUS_LABEL } from "../../../chunks/format.js";
import { e as escape_html } from "../../../chunks/escaping.js";
import { a as attr } from "../../../chunks/attributes.js";
function _page($$payload, $$props) {
  push();
  let rows;
  let keys = [];
  let policyState = "reading the register…";
  let appsState = "reading the register…";
  let now = Date.now();
  rows = keys.map((k) => ({
    ...k,
    s: k.status === "retiring" ? "retiring" : statusOf(k, now, {})
  }));
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Configuration · Ingato+</title>`;
  });
  $$payload.out += `<div class="surface-head"><div class="head-main"><p class="eyebrow">Configuration</p> <h1 class="t-display-m">The rules, and nothing else.</h1></div></div> <div class="card"><div class="card-head"><h2>Keys</h2><span class="hint">${escape_html(policyState)}</span></div> <dl class="facts"><dt>Maximum key age</dt><dd>${escape_html("—")}</dd> <dt>Due soon</dt><dd>${escape_html("—")}</dd> <dt>Rotation overlap</dt><dd>${escape_html("—")}</dd></dl> <details class="more"><summary>Details</summary> <p class="body">These are the numbers the register checks a new key against, read from GET /api/registry/policy. They are code, not a setting, so there is no control here to change them: a rotate-by date further out than the maximum is refused at the door.</p></details></div> <div class="card"><div class="card-head"><h2>Warnings</h2><span class="hint">off</span></div> <div class="ctl"><label for="set-alert">Warning goes to</label> <input id="set-alert" type="text" placeholder="not connected" disabled aria-disabled="true" aria-describedby="alert-note"> <span class="unit"></span></div> <p class="field-help" id="alert-note">Not connected yet.</p> <details class="more"><summary>Details</summary> <p class="body">Nothing is stored here and no warning is sent until the alerts channel has a destination. When it does, this is where the address goes and this field becomes a control.</p></details></div> <div class="card"><div class="card-head"><h2>Apps tracked</h2><span class="hint">${escape_html(appsState)}</span></div> `;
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
    $$payload.out += `<p class="body" style="margin:12px 20px 20px">${escape_html("No apps yet. An app is a site with a key behind it.")}</p>`;
  }
  $$payload.out += `<!--]--> <div class="row"><a class="btn ghost" href="/registry">Open the register</a></div></div> <div class="card"><div class="card-head"><h2>Who may rotate</h2><span class="hint">the gate decides today</span></div> <dl class="facts"><dt>Owner</dt><dd>you, through PageGate</dd> <dt>Editor</dt><dd>roles are not built yet</dd> <dt>Viewer</dt><dd>roles are not built yet</dd> <dt>Rotation token</dt><dd>roles are not built yet</dd></dl> <details class="more"><summary>Details</summary> <p class="body">Today the gate is the only thing deciding who may create, rotate and revoke, and a key carries no role of its own. When roles land: an editor may create and register, a viewer may read the register and the log, and a rotation token may rotate one site and nothing else. The control appears here then and writes to the register.</p></details></div>`;
  pop();
}
export {
  _page as default
};
