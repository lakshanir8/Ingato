/**
 * Local test harness for Token Studio (not part of the deployed site).
 *
 *   node dev/mock-server.js            -> http://localhost:8788
 *
 * Serves the static files, implements the relay's contract at /api/cf/* with
 * fixtures shaped like the real Cloudflare API, and records every request so
 * the walkthrough can prove what the page sent.
 *
 * Test hooks:
 *   GET  /__mock/scenario?name=ok|no-token-perm|create-denied|bad-token
 *   GET  /__mock/log      -> recorded requests (tokens masked)
 *   GET  /__mock/reset
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const PORT = process.env.PORT || 8788;
const MOCK_TOKEN = "MOCKTOKEN0123456789abcdefghijklmnopqrstuv";

let scenario = "ok";
let log = [];

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8"
};

function pg(id, name, scopes, description) {
  return { id, name, scopes, description };
}

const ACCOUNT = "com.cloudflare.api.account";
const ZONE = "com.cloudflare.api.account.zone";

const GROUPS = [
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c01", "Account Settings Read", [ACCOUNT], "Read account settings"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c02", "Account Settings Write", [ACCOUNT], "Edit account settings"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c03", "Account API Tokens Read", [ACCOUNT], "Read account API tokens"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c04", "Account API Tokens Write", [ACCOUNT], "Create and revoke account API tokens"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c05", "Account Members Read", [ACCOUNT], "Read account members"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c06", "Account Members Write", [ACCOUNT], "Invite and remove members"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c07", "Account Analytics Read", [ACCOUNT], "Read account analytics"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c08", "Billing Read", [ACCOUNT], "Read billing profile and invoices"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c09", "D1 Read", [ACCOUNT], "Read D1 databases and run read queries"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0a", "D1 Write", [ACCOUNT], "Create databases and write rows in D1"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0b", "Pages Read", [ACCOUNT], "Read Pages projects and deployments"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0c", "Pages Write", [ACCOUNT], "Create Pages projects and deployments"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0d", "Workers Scripts Read", [ACCOUNT], "Read Worker scripts and settings"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0e", "Workers Scripts Write", [ACCOUNT], "Upload and edit Worker scripts"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c0f", "Workers KV Storage Read", [ACCOUNT], "Read KV namespaces and keys"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c10", "Workers KV Storage Write", [ACCOUNT], "Write KV namespaces and keys"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c11", "Workers R2 Storage Read", [ACCOUNT], "Read R2 buckets and objects"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c12", "Workers R2 Storage Write", [ACCOUNT], "Write R2 buckets and objects"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c13", "Workers Tail Read", [ACCOUNT], "Read Worker tail logs"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c14", "Logs Read", [ACCOUNT], "Read request logs"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c15", "Logpush Read", [ACCOUNT], "Read Logpush jobs"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c16", "Cloudflare Tunnel Read", [ACCOUNT], "Read tunnels"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c17", "Cloudflare Tunnel Write", [ACCOUNT], "Create and edit tunnels"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c18", "Turnstile Read", [ACCOUNT], "Read Turnstile widgets"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c19", "Turnstile Write", [ACCOUNT], "Create and edit Turnstile widgets"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c1a", "Images Read", [ACCOUNT], "Read Cloudflare Images"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c1b", "Images Write", [ACCOUNT], "Upload and delete images"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c1c", "Stream Read", [ACCOUNT], "Read Stream videos"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c1d", "Stream Write", [ACCOUNT], "Upload and edit Stream videos"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c1e", "Email Routing Rules Read", [ACCOUNT], "Read email routing rules"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c1f", "Email Routing Rules Write", [ACCOUNT], "Edit email routing rules"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c20", "Access: Apps and Policies Read", [ACCOUNT], "Read Access applications and policies"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c21", "Access: Apps and Policies Write", [ACCOUNT], "Edit Access applications and policies"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c22", "Load Balancing: Monitors and Pools Read", [ACCOUNT], "Read load balancer pools"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c23", "Zone Read", [ZONE], "Read zones"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c24", "Zone Settings Read", [ZONE], "Read zone settings"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c25", "Zone Settings Write", [ZONE], "Edit zone settings"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c26", "DNS Read", [ZONE], "Read DNS records"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c27", "DNS Write", [ZONE], "Edit DNS records"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c28", "Cache Purge", [ZONE], "Purge cached content"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c29", "Analytics Read", [ZONE], "Read zone analytics"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c2a", "SSL and Certificates Read", [ZONE], "Read SSL settings and certificates"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c2b", "SSL and Certificates Write", [ZONE], "Edit SSL settings and certificates"),
  pg("a1f0c2e4b3d54a1e9c7f0b2d4e6a8c2c", "Page Rules Read", [ZONE], "Read page rules")
];

const ACCOUNTS = [
  { id: "31a915f0c89229cace77490743baa4d4", name: "Lakshan Instinct", type: "standard" },
  { id: "4fcd77125af1d817e6b9a65cb3c60c38", name: "Shemford", type: "standard" }
];

const ZONES = [
  { id: "0f2b7c1d4e6a8b9c0d1e2f3a4b5c6d7e", name: "lakshandevstudio.in", status: "active", account: { id: ACCOUNTS[0].id, name: ACCOUNTS[0].name } },
  { id: "1a2b3c4d5e6f708192a3b4c5d6e7f809", name: "shemfordvnb.com", status: "active", account: { id: ACCOUNTS[1].id, name: ACCOUNTS[1].name } }
];

function send(res, status, obj, extra) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-request-id": crypto.randomUUID()
  }, extra || {}));
  res.end(body);
}

function fail(res, status, code, message) {
  send(res, status, { success: false, errors: [{ code, message }], messages: [], result: null });
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
  });
}

function record(entry) {
  log.push(Object.assign({ at: new Date().toISOString() }, entry));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost:" + PORT);
  const p = url.pathname;

  // ---- test hooks -------------------------------------------------------
  if (p === "/__mock/scenario") {
    scenario = url.searchParams.get("name") || "ok";
    return send(res, 200, { scenario });
  }
  if (p === "/__mock/log") return send(res, 200, { log });
  if (p === "/__mock/reset") { log = []; scenario = "ok"; return send(res, 200, { ok: true }); }

  // ---- relay contract ---------------------------------------------------
  if (p.startsWith("/api/cf/")) {
    const apiPath = p.slice("/api/cf".length);
    const auth = req.headers.authorization || "";
    const body = req.method === "POST" ? await readBody(req) : "";
    record({
      method: req.method,
      path: apiPath,
      scenario,
      authOk: auth === "Bearer " + MOCK_TOKEN,
      tokenSeen: auth ? "masked:" + auth.slice(7, 11) + "…" : null,
      body: body ? JSON.parse(body) : null
    });

    if (apiPath === "/__ping") return send(res, 200, { ok: true, relay: "mock" });

    if (scenario === "bad-token") return fail(res, 401, 1000, "Invalid API Token");
    if (auth !== "Bearer " + MOCK_TOKEN) return fail(res, 401, 1000, "Invalid API Token");

    if (apiPath === "/user/tokens/verify") {
      return send(res, 200, {
        success: true, errors: [], messages: [],
        result: { id: "mock-bootstrap-id", status: "active", not_before: "2026-12-01T00:00:00Z", expires_on: null }
      });
    }

    if (apiPath === "/accounts") {
      return send(res, 200, { success: true, errors: [], messages: [], result: ACCOUNTS, result_info: { count: ACCOUNTS.length, page: 1, per_page: 50, total_count: ACCOUNTS.length } });
    }

    if (/^\/accounts\/[^/]+\/tokens\/permission_groups$/.test(apiPath)) {
      if (scenario === "no-token-perm") return fail(res, 403, 9109, "Unauthorized to access requested resource");
      return send(res, 200, { success: true, errors: [], messages: [], result: GROUPS, result_info: { count: GROUPS.length, page: 1, per_page: 200, total_count: GROUPS.length } });
    }

    if (apiPath === "/zones") {
      return send(res, 200, { success: true, errors: [], messages: [], result: ZONES, result_info: { count: ZONES.length, page: 1, per_page: 50, total_count: ZONES.length } });
    }

    if (req.method === "POST" && /^\/accounts\/[^/]+\/tokens$/.test(apiPath)) {
      if (scenario === "create-denied") return fail(res, 403, 9109, "Unauthorized to access requested resource");
      let payload;
      try { payload = JSON.parse(body); } catch (e) { return fail(res, 400, 1000, "Invalid JSON body"); }
      if (!payload.name || !Array.isArray(payload.policies) || !payload.policies.length) {
        return fail(res, 400, 1000, "Invalid token request");
      }
      const id = crypto.randomBytes(16).toString("hex");
      return send(res, 200, {
        success: true, errors: [], messages: [],
        result: {
          id,
          name: payload.name,
          value: "MOCKTOKENVALUE" + crypto.randomBytes(16).toString("hex"),
          status: "active",
          policies: payload.policies,
          expires_on: payload.expires_on || null,
          issued_on: new Date().toISOString(),
          modified_on: new Date().toISOString()
        }
      });
    }

    return fail(res, 404, "mock_404", "No mock route for " + req.method + " " + apiPath);
  }

  // ---- static -----------------------------------------------------------
  let file = path.join(ROOT, p === "/" ? "index.html" : p);
  if (!file.startsWith(ROOT)) return send(res, 403, { error: "forbidden" });
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("not found: " + p);
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log("Token Studio mock running on http://localhost:" + PORT);
  console.log("mock token: " + MOCK_TOKEN);
});
