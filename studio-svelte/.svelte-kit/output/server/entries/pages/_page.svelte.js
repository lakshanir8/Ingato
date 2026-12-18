import { $ as fallback, a0 as bind_props, p as pop, a as push, X as head, W as ensure_array_like } from "../../chunks/index.js";
import { a as attr } from "../../chunks/attributes.js";
import { e as escape_html } from "../../chunks/escaping.js";
function AppTile($$payload, $$props) {
  push();
  let app = $$props["app"];
  let size = fallback($$props["size"], 44);
  let radius = fallback($$props["radius"], 12);
  let placement = fallback($$props["placement"], "start");
  const mono = (site) => {
    const parts = String(site || "?").split(/[.\-]/).filter((p) => p && !/^(demo|test|staging|www|app|dev|example|com|net|io)$/i.test(p));
    const base = parts.length ? parts : String(site || "?").split(/[.\-]/);
    const letters = base.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
    return (letters.length === 1 ? base[0].slice(0, 2).toUpperCase() : letters) || "?";
  };
  $$payload.out += `<a class="app-tile" href="/registry"${attr("style", "--tile-size:" + size + "px;--tile-radius:" + radius + "px")}><span class="app-head"${attr("style", "flex-direction:" + (placement === "top" ? "column" : placement === "end" ? "row-reverse" : "row"))}><span class="app-logo" aria-hidden="true">`;
  if (app.logo) {
    $$payload.out += "<!--[-->";
    $$payload.out += `<img${attr("src", app.logo)} alt="">`;
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<span class="app-mono">${escape_html(mono(app.site))}</span>`;
  }
  $$payload.out += `<!--]--></span> <span class="app-txt"><b${attr("title", app.site)}>${escape_html(app.site)}</b> <span class="app-label">${escape_html(app.label || "no label")}</span> <span class="app-fp">fp ${escape_html(app.fp)}</span></span></span> <span class="tile-sub">${escape_html(app.status.replace("_", " "))}</span></a>`;
  bind_props($$props, { app, size, radius, placement });
  pop();
}
function _page($$payload, $$props) {
  push();
  let ui = {
    tile: { size: 44, radius: 12 },
    icon: { placement: "start" }
  };
  let apps = [];
  let registerState = "reading the register…";
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>My apps · Ingato+</title>`;
    $$payload2.out += `<link rel="stylesheet" href="/assets/app-tile.css">`;
  });
  $$payload.out += `<div class="greet"><div><h1>My apps</h1> <p class="lede">Fingerprints only, status computed from the clock.</p></div> <div class="greet-tools"><button class="btn sq" id="btn-layout" type="button" aria-label="Layout" title="Layout and name"${attr("disabled", true, true)}><svg class="ic ic-18" aria-hidden="true"><use href="/assets/icons.svg#ic-columns"></use></svg></button></div></div> <div class="card"><div class="card-head"><h2>Apps tracked</h2><span class="hint">${escape_html(registerState)}</span></div> `;
  if (apps.length) {
    $$payload.out += "<!--[-->";
    const each_array = ensure_array_like(apps);
    $$payload.out += `<div class="app-grid"><!--[-->`;
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let app = each_array[$$index];
      AppTile($$payload, {
        app,
        size: ui.tile.size,
        radius: ui.tile.radius,
        placement: ui.icon.placement
      });
    }
    $$payload.out += `<!--]--></div>`;
  } else {
    $$payload.out += "<!--[!-->";
    $$payload.out += `<p class="body" style="margin:12px 20px 20px">${escape_html("The register is not answering, so there is nothing to show and nothing to change.")}</p>`;
  }
  $$payload.out += `<!--]--></div> `;
  {
    $$payload.out += "<!--[!-->";
  }
  $$payload.out += `<!--]-->`;
  pop();
}
export {
  _page as default
};
