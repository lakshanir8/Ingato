import { X as head } from "../../../chunks/index.js";
function _page($$payload) {
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Groups · Ingato+</title>`;
  });
  $$payload.out += `<div class="surface-head"><div class="head-main"><p class="eyebrow">Groups</p> <h1 class="t-display-m">Not built yet.</h1> <p class="lede">A group is a set of people who share keys to the same sites. Nothing in this build needs one: every key belongs to one site and one operator.</p></div></div> <div class="card"><div class="empty"><p class="empty-title">Groups arrives with shared keys</p> <p class="empty-body">When more than one person has to reach the same sites, a group becomes the thing that holds the membership and the keys rotate against it. Until then the register is the whole picture, and it is one page per site.</p> <a class="btn primary" href="/registry">Open the register</a></div></div>`;
}
export {
  _page as default
};
