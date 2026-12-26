import { $ as fallback, Z as slot, a0 as bind_props } from "./index.js";
import { e as escape_html } from "./escaping.js";
function ListRow($$payload, $$props) {
  let title = fallback($$props["title"], "");
  let detail = fallback($$props["detail"], "");
  $$payload.out += `<div class="row"><div class="who"><b>${escape_html(title)}</b> <span>${escape_html(detail)}</span></div> <!---->`;
  slot($$payload, $$props, "default", {});
  $$payload.out += `<!----></div>`;
  bind_props($$props, { title, detail });
}
export {
  ListRow as L
};
