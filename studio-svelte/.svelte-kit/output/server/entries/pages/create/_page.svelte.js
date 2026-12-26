import { X as head } from "../../../chunks/index.js";
import { L as ListRow } from "../../../chunks/ListRow.js";
import { P as PageHead } from "../../../chunks/PageHead.js";
function _page($$payload) {
  head($$payload, ($$payload2) => {
    $$payload2.title = `<title>Create · Ingato+</title>`;
  });
  PageHead($$payload, {
    eyebrow: "Create",
    title: "A token, made once, remembered by fingerprint.",
    lede: "Making a token belongs to the token studio: it works out what a job needs, creates the token on your Cloudflare account and shows the value once. This shell keeps the register. The value is never stored here."
  });
  $$payload.out += `<!----> <div class="card"><div class="card-head"><h2>Where this goes</h2><span class="hint">two paths</span></div> <div class="rows">`;
  ListRow($$payload, {
    title: "Make a new token",
    detail: "The studio's four steps: connect with a bootstrap token, say what the job needs, review the permissions and the rotate-by date, then take the value once.",
    children: ($$payload2) => {
      $$payload2.out += `<span class="pill" data-state="retiring">studio, not carried yet</span>`;
    },
    $$slots: { default: true }
  });
  $$payload.out += `<!----> `;
  ListRow($$payload, {
    title: "Track a token you already made",
    detail: "Register its fingerprint, its site and its rotate-by date. The register keeps those and nothing else.",
    children: ($$payload2) => {
      $$payload2.out += `<a class="btn ghost" href="/registry">Open the register</a>`;
    },
    $$slots: { default: true }
  });
  $$payload.out += `<!----></div></div> <div class="card"><div class="card-head"><h2>The studio's steps</h2><span class="hint">when it lands here</span></div> <dl class="facts"><dt>1 Connect</dt><dd>a bootstrap token with Account API Tokens: Edit, held in the tab and sent only to your own account through this site's relay</dd> <dt>2 Need</dt><dd>the job in plain words, turned into a permission set you can read before anything is created</dd> <dt>3 Review</dt><dd>token name, account, permissions and the rotate-by date, all shown before the token exists</dd> <dt>4 Token</dt><dd>the value shown once, its fingerprint written to the register, the value dropped</dd></dl> <details class="more"><summary>Details</summary> <p class="body">The studio is the one part of this app that holds a secret, and only for as long as it takes to hand it over once. Nothing about it is in this build yet: the shell, the register, the log, the scanner and the decoys are. Until it is carried over, a token made in the Cloudflare dashboard is tracked here by its fingerprint, which is all the register ever needs.</p></details></div>`;
}
export {
  _page as default
};
