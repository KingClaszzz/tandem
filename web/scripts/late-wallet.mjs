import { chromium } from "playwright-core";
const base = process.argv[2];
const b = await chromium.launch({ channel: "msedge", headless: true });
const ADDR = "0x1111111111111111111111111111111111111111";
const mk = `{ request: async ({ method }) => (method === "eth_accounts" || method === "eth_requestAccounts" ? ["${ADDR}"] : method === "eth_chainId" ? "0x14a34" : null), on() {}, removeListener() {} }`;
let bad = 0;
async function t(name, script, expect) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript("try{localStorage.setItem('tandem:tour-seen','1')}catch{}");
  await ctx.addInitScript(script);
  const p = await ctx.newPage();
  await p.goto(base + "#/app", { waitUntil: "domcontentloaded" });
  let res;
  try { await p.locator(expect).first().waitFor({ timeout: 8000 }); res = "ok"; } catch { res = "FAIL"; }
  const gateFlash = await p.locator(".gate").count();
  console.log(res === "ok" ? "✔" : "✘", name, "| gate visible at end:", gateFlash);
  if (res !== "ok") bad++;
  await ctx.close();
}
await t("wallet injected 1.2 s after load connects by itself", `setTimeout(() => { window.ethereum = ${mk}; window.dispatchEvent(new Event("ethereum#initialized")); }, 1200);`, ".wm-btn");
await t("wallet that only announces via EIP-6963 (no window.ethereum)", `window.addEventListener("eip6963:requestProvider", () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { name: "Test", rdns: "x.test", uuid: "1", icon: "" }, provider: ${mk} } })));`, ".wm-btn");
await t("no wallet at all: gate with a Get a wallet link", ``, ".gate a:has-text('Get a wallet')");
await b.close(); process.exit(bad ? 1 : 0);
