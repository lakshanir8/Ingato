import { X as head, W as ensure_array_like, p as pop, a as push } from "../../../chunks/index.js";
import { L as ListRow } from "../../../chunks/ListRow.js";
import { P as PageHead } from "../../../chunks/PageHead.js";
import { w as when } from "../../../chunks/format.js";
import { a as attr } from "../../../chunks/attributes.js";
import { e as escape_html } from "../../../chunks/escaping.js";
new TextEncoder();
function _page($$payload, $$props) {
  push();
  let decoys = [];
  let label = "";
  let planted = "";
  let listState = "reading the register…";
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Decoy keys · Ingato+</title>`;
  });
  PageHead($$payload, {
    eyebrow: "Decoy keys",
    title: "A key that only ever proves a leak.",
    lede: "A fingerprint cannot be judged by use, so a decoy is the only way this register can say a key was used by someone else. The value is never valid anywhere: plant it where a real key would never be, and any appearance of it in a scan is a use you did not make.",
    $$slots: {
      facts: ($$payload2) => {
        $$payload2.out += `<div class="head-facts" slot="facts"><div class="head-fact"><b>${escape_html(decoys.filter((d) => d.state !== "retired").length)}</b><span>watching</span></div> <div class="head-fact"><b>0</b><span>alerts</span></div></div>`;
      }
    }
  });
  $$payload.out += `<!----> <div class="card"><div class="card-head"><h2>Generate a decoy</h2><span class="hint">shown once</span></div> <div class="grid-2"><label class="field"><span class="field-label">Label</span> <input type="text" spellcheck="false" placeholder="billing canary"${attr("value", label)}> <span class="field-help">How a hit is named in the alert. Name the place it guards.</span></label> <label class="field"><span class="field-label">Planted in</span> <input type="text" spellcheck="false" placeholder="acme-site/.env.staging"${attr("value", planted)}> <span class="field-help">Where you put it. Optional, and worth recording.</span></label></div> <div class="row"><button class="btn primary" type="button">Generate decoy</button></div> `;
  {
    $$payload.out += "<!--[!-->";
  }
  $$payload.out += `<!--]--> `;
  {
    $$payload.out += "<!--[!-->";
  }
  $$payload.out += `<!--]--></div> <div class="card"><div class="card-head"><h2>Watching</h2><span class="hint">${escape_html(listState)}</span></div> `;
  if (decoys.length) {
    $$payload.out += "<!--[-->";
    const each_array = ensure_array_like(decoys);
    $$payload.out += `<div class="rows"><!--[-->`;
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let d = each_array[$$index];
      ListRow($$payload, {
        title: d.label || "decoy",
        detail: `fp ${d.fp} · ${d.site || "place not recorded"} · ${when(d.created)}`,
        children: ($$payload2) => {
          if (d.state === "retired") {
            $$payload2.out += "<!--[-->";
            $$payload2.out += `<span class="pill" data-state="revoked">retired</span>`;
          } else {
            $$payload2.out += "<!--[!-->";
            $$payload2.out += `<button class="btn ghost" type="button">Retire</button>`;
          }
          $$payload2.out += `<!--]-->`;
        },
        $$slots: { default: true }
      });
    }
    $$payload.out += `<!--]--></div>`;
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<div class="empty"><p class="empty-title">No decoy yet</p> <p class="empty-body">Generate one and put it where a real key would never be: a staging env file, an old config, a shared doc. Nothing else in the register can tell you a key was used; a decoy can.</p></div>`;
  }
  $$payload.out += `<!--]--> <div class="row"><button class="btn ghost" type="button">Export decoys.json</button></div></div>`;
  pop();
}
export {
  _page as default
};
