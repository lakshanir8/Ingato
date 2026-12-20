import { W as ensure_array_like, X as head, p as pop, a as push } from "../../../chunks/index.js";
import { L as ListRow } from "../../../chunks/ListRow.js";
import { P as PageHead } from "../../../chunks/PageHead.js";
import { w as when } from "../../../chunks/format.js";
import { e as escape_html } from "../../../chunks/escaping.js";
import { a as attr } from "../../../chunks/attributes.js";
function _page($$payload, $$props) {
  push();
  let text = "";
  let findings = [];
  let filter = "open";
  let note = "Nothing leaves this page.";
  let busy = false;
  let open = 0;
  let decoyHits = 0;
  let listState = "reading the register…";
  const FILTERS = [
    ["open", "Open"],
    ["resolved", "Resolved"],
    ["decoy", "Decoy hits"],
    ["all", "All"]
  ];
  const each_array = ensure_array_like(FILTERS);
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Leak scanner · Ingato+</title>`;
  });
  PageHead($$payload, {
    eyebrow: "Leak scanner",
    title: "Where a key shows up.",
    lede: "Paste text or pick one file. You get the rule, the line and an 8-character fingerprint. The value is never shown, stored or sent: the scan runs in this tab.",
    $$slots: {
      facts: ($$payload2) => {
        $$payload2.out += `<div class="head-facts" slot="facts"><div class="head-fact"><b>${escape_html(open)}</b><span>open</span></div> <div class="head-fact"><b>${escape_html(decoyHits)}</b><span>decoy hits</span></div></div>`;
      }
    }
  });
  $$payload.out += `<!----> <div class="card"><div class="card-head"><h2>Scan</h2><span class="hint">rules</span></div> <label class="field"><span class="field-label">Text</span> <textarea rows="6" spellcheck="false" placeholder="Paste a config, a log line, a .env file…">`;
  const $$body = escape_html(text);
  if ($$body) {
    $$payload.out += `${$$body}`;
  }
  $$payload.out += `</textarea> <span class="field-help">Up to 2 MB. Line numbers count from the first line of what you paste.</span></label> <div class="row"><button class="btn primary" type="button"${attr("disabled", busy, true)}>Scan text</button> <label class="btn ghost" for="leak-file">Scan a file…</label> <input id="leak-file" type="file" hidden> <button class="btn ghost" type="button">Clear</button></div> <p class="hint" style="padding:0 20px 12px">${escape_html(note)}</p></div> <div class="card"><div class="card-head"><h2>Findings</h2><span class="hint">${escape_html(listState)}</span></div> <div class="filters"><div class="seg" role="group" aria-label="Filter findings"><!--[-->`;
  for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
    let [id, label] = each_array[$$index];
    $$payload.out += `<button type="button"${attr("class", [filter === id ? "is-on" : ""].filter(Boolean).join(" "))}>${escape_html(label)}</button>`;
  }
  $$payload.out += `<!--]--></div></div> `;
  if (findings.length) {
    $$payload.out += "<!--[-->";
    const each_array_1 = ensure_array_like(findings);
    $$payload.out += `<div class="rows"><!--[-->`;
    for (let $$index_1 = 0, $$length = each_array_1.length; $$index_1 < $$length; $$index_1++) {
      let f = each_array_1[$$index_1];
      ListRow($$payload, {
        title: f.rule,
        detail: `fp ${f.fp} · ${f.place || "no place"}${f.line ? " · line " + f.line : ""} · ${when(f.last_seen)}`,
        children: ($$payload2) => {
          if (f.state === "open") {
            $$payload2.out += "<!--[-->";
            $$payload2.out += `<button class="btn ghost" type="button">Mark resolved</button>`;
          } else {
            $$payload2.out += "<!--[!-->";
            $$payload2.out += `<span class="pill"${attr("data-state", f.state)}>${escape_html(f.state)}</span>`;
          }
          $$payload2.out += `<!--]-->`;
        },
        $$slots: { default: true }
      });
    }
    $$payload.out += `<!--]--></div>`;
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<div class="empty"><p class="empty-title">Nothing on file</p> <p class="empty-body">A finding appears here when a scan matches one of the rules. It keeps the rule, the line, the place and the fingerprint, and nothing else.</p></div>`;
  }
  $$payload.out += `<!--]--></div>`;
  pop();
}
export {
  _page as default
};
