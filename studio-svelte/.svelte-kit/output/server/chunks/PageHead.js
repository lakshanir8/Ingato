import { $ as fallback, Z as slot, a0 as bind_props } from "./index.js";
import { e as escape_html } from "./escaping.js";
function PageHead($$payload, $$props) {
  let eyebrow = fallback($$props["eyebrow"], "");
  let title = fallback($$props["title"], "");
  let lede = fallback($$props["lede"], "");
  $$payload.out += `<div class="surface-head"><div class="head-main">`;
  if (eyebrow) {
    $$payload.out += "<!--[-->";
    $$payload.out += `<p class="eyebrow">${escape_html(eyebrow)}</p>`;
  } else {
    $$payload.out += "<!--[!-->";
  }
  $$payload.out += `<!--]--> <h1 class="t-display-m">${escape_html(title)}</h1> `;
  if (lede) {
    $$payload.out += "<!--[-->";
    $$payload.out += `<p class="lede">${escape_html(lede)}</p>`;
  } else {
    $$payload.out += "<!--[!-->";
  }
  $$payload.out += `<!--]--></div> <!---->`;
  slot($$payload, $$props, "facts", {});
  $$payload.out += `<!----></div>`;
  bind_props($$props, { eyebrow, title, lede });
}
export {
  PageHead as P
};
