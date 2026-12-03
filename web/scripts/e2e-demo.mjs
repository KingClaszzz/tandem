// (demo page variant) End-to-end test of the dashboard against the live testnets. A fake browser wallet signs with the
// testnet key from ../../.env (read locally, never logged). Runs: connect -> borrow -> crash -> reset.
// Usage: node scripts/e2e-live.mjs [base-url] [out-dir]
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseGwei } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, unichainSepolia } from "viem/chains";

const [base = "http://localhost:4181/", out = "shots"] = process.argv.slice(2);
const env = Object.fromEntries(
  readFileSync(new URL("../../.env", import.meta.url), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const pk = env.PRIVATE_KEY.startsWith("0x") ? env.PRIVATE_KEY : `0x${env.PRIVATE_KEY}`;
const account = privateKeyToAccount(pk);
const lasna = { id: 5318007, name: "Reactive Lasna", nativeCurrency: { name: "lREACT", symbol: "lREACT", decimals: 18 }, rpcUrls: { default: { http: ["https://lasna-rpc.rnk.dev/"] } } };
const chains = { 84532: baseSepolia, 1301: unichainSepolia, 5318007: lasna };
const pub = Object.fromEntries(Object.entries(chains).map(([id, c]) => [id, createPublicClient({ chain: c, transport: http() })]));
const wal = Object.fromEntries(Object.entries(chains).map(([id, c]) => [id, createWalletClient({ account, chain: c, transport: http() })]));

let current = 84532, connected = false;
const sent = [];
async function rpc(method, params = []) {
  switch (method) {
    case "eth_accounts": return connected ? [account.address] : [];
    case "eth_requestAccounts": connected = true; return [account.address];
    case "eth_chainId": return "0x" + current.toString(16);
    case "wallet_switchEthereumChain": {
      const id = parseInt(params[0].chainId, 16);
      if (!chains[id]) throw Object.assign(new Error("unknown chain"), { code: 4902 });
      current = id;
      return null;
    }
    case "wallet_addEthereumChain": current = parseInt(params[0].chainId, 16); return null;
    case "eth_sendTransaction": {
      const t = params[0];
      const hash = await wal[current].sendTransaction({
        to: t.to, data: t.data, value: t.value ? BigInt(t.value) : undefined,
        ...(current === 5318007 ? { maxPriorityFeePerGas: parseGwei("1") } : {}),
      });
      sent.push({ chain: current, hash });
      return hash;
    }
    default: return pub[current].request({ method, params });
  }
}

const browser = await chromium.launch({ channel: "msedge", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.exposeFunction("__rpc", rpc);
await ctx.addInitScript("try{localStorage.setItem('tandem:tour-seen','1')}catch{}");
await ctx.addInitScript(() => {
  window.ethereum = { request: ({ method, params }) => window.__rpc(method, params ?? []), on() {}, removeListener() {} };
});
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
const step = (s) => console.log("•", s);
const go = (v) => page.evaluate((v) => { location.hash = `#/app/${v}`; }, v);

try {
  await page.goto(base + "#/app/demo", { waitUntil: "networkidle" });
  await page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
  step("connect through the gate");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.locator(".demo").waitFor({ timeout: 30000 });
  await page.locator(".demo-body h2").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  const txt = async () => (await page.locator(".demo-body").innerText()).replace(/\s+/g, " ").slice(0, 90);
  console.log("  at:", await txt());
  if (/Step 1/.test(await txt())) { step("mint"); await page.getByRole("button", { name: /Mint 2 test WETH/ }).click(); await page.getByText("Step 2.").waitFor({ timeout: 90000 }); }
  if (!/Step 3/.test(await txt())) {
    step("borrow");
    await page.getByRole("button", { name: /^Borrow \$90/ }).click();
  }
  await page.getByText("Step 3.").waitFor({ timeout: 150000 });
  console.log("  at:", await txt());
  step("crash the price (stopwatch)");
  await page.getByRole("button", { name: /Set ETH to/ }).click({ timeout: 60000 });
  await page.getByText("Liquidated", { exact: true }).waitFor({ timeout: 150000 });
  console.log("  result:", await page.locator(".stopwatch").innerText(), "|", await txt());
  await page.screenshot({ path: `${out}/e2e-demo-done.png` });
  step("set the price back");
  await page.getByRole("button", { name: /Set the price back to/ }).click({ timeout: 60000 });
  await page.waitForTimeout(8000);
  console.log("  banner:", (await page.locator(".banner[role=alert]").allInnerTexts()).join(" | ") || "none");
  console.log("  txs:", sent.length, "| console errors:", errors.length, errors.slice(0, 3));
} catch (e) {
  console.log("FAIL", String(e.message).slice(0, 200));
  await page.screenshot({ path: `${out}/e2e-demo-fail.png` }).catch(() => {});
  console.log("  txs:", sent.length, errors.slice(0, 3));
  process.exitCode = 1;
}
await browser.close();
