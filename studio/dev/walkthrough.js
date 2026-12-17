/**
 * Walkthrough test: drives the real page in real Chrome against the mock relay,
 * takes screenshots at 1440 and 390, and checks the request the page sent.
 *
 *   node dev/mock-server.js &        (or start it separately)
 *   node dev/walkthrough.js
 */
const puppeteer = require("/tmp/pptest/node_modules/puppeteer-core");
const fs = require("fs");
const path = require("path");

const BASE = process.env.BASE || "http://localhost:8788";
const TOKEN = "MOCKTOKEN0123456789abcdefghijklmnopqrstuv";
const SHOTS = path.resolve(__dirname, "..", "shots");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickEl(page, sel) {
  const el = await page.$(sel);
  if (!el) throw new Error("missing " + sel);
  await el.evaluate((n) => n.scrollIntoView({ block: "center" }));
  await sleep(150);
  await el.click();
}

async function shot(page, name, opts) {
  const file = path.join(SHOTS, name + ".png");
  await page.screenshot(Object.assign({ path: file }, opts || {}));
  return file;
}
async function shotEl(page, sel, name) {
  const el = await page.$(sel);
  if (!el) throw new Error("missing element " + sel);
  const file = path.join(SHOTS, name + ".png");
  await el.screenshot({ path: file });
  return file;
}

async function run(width, height, tag, deep) {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--force-device-scale-factor=1"]
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await fetch(BASE + "/__mock/reset");
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.waitForSelector("#step-1");

  const out = [];
  out.push(await shot(page, tag + "-01-connect"));

  await page.type("#bootstrap", TOKEN);
  await page.click("#verify");
  await page.waitForSelector("#accounts .pick", { timeout: 8000 });
  out.push(await shot(page, tag + "-02-accounts"));

  // pick the first account
  const picks = await page.$$("#accounts .pick");
  await picks[0].click();
  await page.waitForSelector("#presets .chip", { timeout: 8000 });
  await sleep(400);

  // preset: D1 read + write
  const chips = await page.$$("#presets .chip");
  await chips[1].click();
  await page.waitForSelector("#selected .pgroup", { timeout: 8000 });
  await sleep(500);
  out.push(await shotEl(page, "#step-3", tag + "-03-need"));
  out.push(await shotEl(page, "#step-4", tag + "-04-permissions"));
  out.push(await shotEl(page, "#step-5", tag + "-05-scope"));
  out.push(await shotEl(page, "#step-6", tag + "-06-review"));

  // create
  await clickEl(page, "#create");
  try {
    await page.waitForFunction(() => document.querySelector("#secret").textContent.trim().length > 10, { timeout: 8000 });
  } catch (e) {
    const rev = await page.$eval("#review", (n) => n.innerText);
    const dis = await page.$eval("#create", (n) => n.disabled);
    throw new Error("create did not return a token. disabled=" + dis + " review=" + rev.slice(0, 400));
  }
  await sleep(600);
  out.push(await shotEl(page, "#step-7", tag + "-07-token"));
  const secret = await page.$eval("#secret", (n) => n.textContent.trim());
  const meta = await page.$eval("#created-meta", (n) => n.textContent.trim());

  if (deep) {
    // the sticky header repeats mid-image in a full-page capture; park it for the shot
    await page.$eval(".top", (n) => { n.style.position = "static"; });
    out.push(await shot(page, tag + "-08-full", { fullPage: true }));
    // dark theme: auto -> light -> dark
    await page.click("#theme-btn");
    await page.click("#theme-btn");
    await sleep(250);
    out.push(await shot(page, tag + "-10-dark", { fullPage: true }));
  }

  // download works?
  let downloaded = null;
  try {
    const client = await page.createCDPSession();
    await client.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: "/tmp/ts-dl" }).catch(() => {});
  } catch (e) {}

  // error path: bootstrap token without token-management permission
  await fetch(BASE + "/__mock/scenario?name=no-token-perm");
  const p2 = await browser.newPage();
  const errs2 = [];
  p2.on("pageerror", (e) => errs2.push(e.message));
  await p2.setViewport({ width, height, deviceScaleFactor: 1 });
  await p2.goto(BASE + "/", { waitUntil: "networkidle0" });
  await p2.type("#bootstrap", TOKEN);
  await p2.click("#verify");
  await p2.waitForSelector("#accounts .pick", { timeout: 8000 });
  const picks2 = await p2.$$("#accounts .pick");
  await picks2[0].click();
  await p2.waitForSelector("#perm-results .banner", { timeout: 8000 });
  await sleep(300);
  out.push(await shotEl(p2, "#step-3", tag + "-09-missing-permission"));
  const errText = await p2.$eval("#perm-results", (n) => n.innerText.replace(/\s+/g, " ").slice(0, 300));

  await browser.close();
  return { out, errors: errors.concat(errs2), secret, meta, errText };
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const desk = await run(1440, 1000, "1440", true);
  const phone = await run(390, 844, "390", true);

  const log = await (await fetch(BASE + "/__mock/log")).json();
  const post = log.log.filter((r) => r.method === "POST");
  console.log(JSON.stringify({
    screenshots: desk.out.length + phone.out.length,
    pageErrors: desk.errors.concat(phone.errors),
    secretShown: desk.secret.slice(0, 18) + "…",
    createdMeta: desk.meta,
    errorStateText: desk.errText,
    createRequests: post.length,
    createBody: post.length ? post[post.length - 1].body : null,
    verifyCalls: log.log.filter((r) => r.path === "/user/tokens/verify").length,
    accountsCalls: log.log.filter((r) => r.path === "/accounts").length,
    permGroupCalls: log.log.filter((r) => /permission_groups/.test(r.path)).length
  }, null, 2));
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
