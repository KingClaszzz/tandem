// Visits every route, clicks nothing, and checks: page errors, CSP violations, internal links that lead nowhere, and overflow.
import { chromium } from "playwright-core";
const base = process.argv[2];
const b = await chromium.launch({ channel: "msedge", headless: true });
const stub = `try{localStorage.setItem('tandem:tour-seen','1')}catch{}; window.ethereum = { request: async ({ method }) => (method === "eth_accounts" || method === "eth_requestAccounts" ? ["0x1111111111111111111111111111111111111111"] : method === "eth_chainId" ? "0x14a34" : null), on() {}, removeListener() {} };`;
const views = ["", "/demo", "/borrow", "/positions", "/risk", "/latency", "/activity", "/system"];
const routes = [["#/", false], ["#/guide", false], ["#/proof", false], ["#/proof/4", false], ["#/proof/18", false],
  ...["", "/risk", "/latency", "/activity", "/system"].map((v) => [`#/live${v}`, false]), ...views.map((v) => [`#/app${v}`, true])];
let bad = 0;
const links = new Set();
for (const w of [1280, 390]) {
  for (const [r, wallet] of routes) {
    const ctx = await b.newContext({ viewport: { width: w, height: 850 } });
    if (wallet) await ctx.addInitScript(stub);
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
    p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 120)));
    await p.goto(base + r, { waitUntil: "networkidle" });
    await p.waitForTimeout(wallet ? 4000 : 1500);
    const info = await p.evaluate(() => ({
      over: document.documentElement.scrollWidth - innerWidth,
      alerts: [...document.querySelectorAll(".banner.bad, [role=alert]")].map((e) => e.textContent.trim().slice(0, 100)),
      hrefs: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
      crash: Boolean(document.querySelector(".crash")),
      text: document.body.innerText.length,
    }));
    info.hrefs.forEach((h) => links.add(h));
    const problems = [...errs, ...info.alerts, info.over > 0 ? `overflow ${info.over}px` : "", info.crash ? "error boundary" : "", info.text < 200 ? "almost empty page" : ""].filter(Boolean);
    if (problems.length) { bad++; console.log("✘", w, r, problems.join(" | ")); }
    await ctx.close();
  }
}
// internal anchors: in-page ids must exist on the landing, hash routes must be known
const ctx = await b.newContext(); const p = await ctx.newPage(); await p.goto(base, { waitUntil: "networkidle" });
const ids = await p.evaluate(() => [...document.querySelectorAll("[id]")].map((e) => e.id));
for (const h of links) {
  if (h.startsWith("#/")) { if (!/^#\/(app|live|proof|guide)?(\/[a-z0-9]*)?$/.test(h)) { bad++; console.log("✘ unknown route", h); } }
  else if (h.startsWith("#")) { if (h.length > 1 && !ids.includes(h.slice(1))) { bad++; console.log("✘ in-page anchor without target", h); } }
}
const ext = [...links].filter((h) => /^https?:/.test(h));
console.log(`checked ${routes.length * 2} page loads, ${links.size} distinct links (${ext.length} external)`);
console.log(bad ? `${bad} problems` : "no problems");
await b.close();
