import { X as head } from "../../../chunks/index.js";
function _page($$payload) {
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>APIs · Ingato+</title>`;
  });
  $$payload.out += `<div class="surface-head"><div class="head-main"><p class="eyebrow">APIs</p> <h1 class="t-display-m">Not built yet.</h1> <p class="lede">This section will list the endpoints the studio exposes for other tools. There are none to list: the only routes that exist are PageGate's gate and the Cloudflare relay, and neither is a public API.</p></div></div> <div class="card"><div class="empty"><p class="empty-title">No endpoints yet</p> <p class="empty-body">When the register gets a documented endpoint for other tools, it is listed here with its method, its scopes and a sample call. Until then, keys are registered through this interface only.</p> <a class="btn ghost" href="/settings">See what is wired</a></div></div>`;
}
export {
  _page as default
};
