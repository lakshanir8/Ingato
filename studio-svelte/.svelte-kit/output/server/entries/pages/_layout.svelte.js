import { s as store_get, W as ensure_array_like, X as head, Y as stringify, Z as slot, u as unsubscribe_stores, p as pop, a as push } from "../../chunks/index.js";
import { p as page } from "../../chunks/stores.js";
import { a as attr } from "../../chunks/attributes.js";
import { e as escape_html } from "../../chunks/escaping.js";
function _layout($$payload, $$props) {
  push();
  var $$store_subs;
  let here;
  const ICON = { system: "device", light: "sun", dark: "moon" };
  const ORDER = [
    "home",
    "create",
    "registry",
    "policy",
    "groups",
    "apis",
    "activity",
    "log",
    "settings"
  ];
  const NAV = {
    home: { label: "My apps", icon: "ic-home", href: "/" },
    create: {
      label: "Create",
      icon: "ic-create",
      href: "/create"
    },
    registry: {
      label: "Register",
      icon: "ic-key",
      href: "/registry"
    },
    policy: {
      label: "Policy",
      icon: "ic-policy",
      href: "/policy"
    },
    groups: {
      label: "Groups",
      icon: "ic-columns",
      href: "/groups"
    },
    apis: { label: "APIs", icon: "ic-tag", href: "/apis" },
    activity: {
      label: "Activity",
      icon: "ic-activity",
      href: "/activity"
    },
    log: {
      label: "Audit log",
      icon: "ic-log",
      href: "/log"
    },
    settings: {
      label: "Configuration",
      icon: "ic-settings",
      href: "/settings"
    }
  };
  let mode = "system";
  let order = ORDER;
  const isOn = (id, path) => id === "home" ? path === "/" : path === NAV[id].href;
  here = store_get($$store_subs ??= {}, "$page", page).url.pathname;
  const each_array = ensure_array_like(order);
  head($$payload, ($$payload2) => {
    $$payload2.out += `<link rel="stylesheet" href="/assets/tokens.css"> <link rel="stylesheet" href="/assets/shell.css">`;
  });
  $$payload.out += `<a class="skip" href="#main">Skip to content</a> <div class="app"><header class="phone-bar"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><circle cx="16" cy="16" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"></circle><path d="M16 3.5v7M16 21.5v7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"></path></svg></span> <span class="brand-name">Ingato<span>+</span></span></a> <button class="icon-btn theme-btn" type="button"${attr("aria-label", "Theme: " + mode)}${attr("title", "Theme: " + mode)}><svg class="ic ic-18" aria-hidden="true"><use${attr("href", "/assets/icons.svg#ic-" + ICON[mode])}></use></svg></button> <button class="avatar-btn" type="button" aria-label="Account menu">L</button></header> <aside class="sidebar" aria-label="Sections"><div class="side-top"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><circle cx="16" cy="16" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"></circle><path d="M16 3.5v7M16 21.5v7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"></path></svg></span> <span class="brand-name">Ingato<span>+</span></span></a></div> <nav class="nav" aria-label="Sections"><p class="nav-group">Sections</p> <!--[-->`;
  for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
    let id = each_array[$$index];
    $$payload.out += `<a${attr("class", `nav-item ${stringify([isOn(id, here) ? "is-on" : ""].filter(Boolean).join(" "))}`)}${attr("href", NAV[id].href)}><svg class="ic" aria-hidden="true"><use${attr("href", "/assets/icons.svg#" + NAV[id].icon)}></use></svg><span>${escape_html(NAV[id].label)}</span></a>`;
  }
  $$payload.out += `<!--]--></nav> <div class="side-foot"><div class="account-row"><button class="icon-btn theme-btn" type="button"${attr("aria-label", "Theme: " + mode)}${attr("title", "Theme: " + mode)}><svg class="ic ic-18" aria-hidden="true"><use${attr("href", "/assets/icons.svg#ic-" + ICON[mode])}></use></svg></button> <button class="account-chip" type="button"><span class="avatar" aria-hidden="true">L</span> <span class="who"><b>Lakshan</b><span>owner</span></span></button></div></div></aside> <main class="main" id="main"><!---->`;
  slot($$payload, $$props, "default", {});
  $$payload.out += `<!----></main></div>`;
  if ($$store_subs) unsubscribe_stores($$store_subs);
  pop();
}
export {
  _layout as default
};
