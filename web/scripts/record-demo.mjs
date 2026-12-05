// Records the demo video: drives the real app on the live testnets, scene by scene, timed to the narration.
// A fake browser wallet signs with the testnet key from ../../.env (read locally, never logged).
// Usage: node scripts/record-demo.mjs <scenes.json> <out-dir> [base-url]
// scenes.json: [{ "id": "intro", "duration": 12.3 }, ...]. Writes <out-dir>/screen.webm and <out-dir>/timeline.json.
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, createWalletClient, http, parseGwei } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, unichainSepolia } from "viem/chains";

const [scenesPath, outDir, base = "https://tandem-three-zeta.vercel.app/"] = process.argv.slice(2);
const scenes = Object.fromEntries(JSON.parse(readFileSync(scenesPath, "utf8")).map((s) => [s.id, s]));
const W = 1600, H = 900, GAP = 0.5;
mkdirSync(outDir, { recursive: true });

// ---------------------------------------------------------------- wallet bridge (same as e2e-live.mjs)
const env = Object.fromEntries(readFileSync(new URL("../../.env", import.meta.url), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const account = privateKeyToAccount(env.PRIVATE_KEY.startsWith("0x") ? env.PRIVATE_KEY : `0x${env.PRIVATE_KEY}`);
const lasna = { id: 5318007, name: "Reactive Lasna", nativeCurrency: { name: "lREACT", symbol: "lREACT", decimals: 18 }, rpcUrls: { default: { http: ["https://lasna-rpc.rnk.dev/"] } } };
const chains = { 84532: baseSepolia, 1301: unichainSepolia, 5318007: lasna };
const pub = Object.fromEntries(Object.entries(chains).map(([id, c]) => [id, createPublicClient({ chain: c, transport: http() })]));
const wal = Object.fromEntries(Object.entries(chains).map(([id, c]) => [id, createWalletClient({ account, chain: c, transport: http() })]));
let current = 84532, connected = false;
async function rpc(method, params = []) {
  switch (method) {
    case "eth_accounts": return connected ? [account.address] : [];
    case "eth_requestAccounts": connected = true; return [account.address];
    case "eth_chainId": return "0x" + current.toString(16);
    case "wallet_switchEthereumChain": current = parseInt(params[0].chainId, 16); return null;
    case "wallet_addEthereumChain": current = parseInt(params[0].chainId, 16); return null;
    case "eth_sendTransaction": {
      const t = params[0];
      return wal[current].sendTransaction({ to: t.to, data: t.data, value: t.value ? BigInt(t.value) : undefined, ...(current === 5318007 ? { maxPriorityFeePerGas: parseGwei("1") } : {}) });
    }
    default: return pub[current].request({ method, params });
  }
}

const browser = await chromium.launch({ channel: "msedge", headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: outDir, size: { width: W, height: H } } });
await ctx.exposeFunction("__rpc", rpc);
await ctx.addInitScript(() => {
  try { localStorage.setItem("tandem:tour-seen", "1"); localStorage.removeItem("tandem:disconnected"); } catch {}
  window.ethereum = { request: ({ method, params }) => window.__rpc(method, params ?? []), on() {}, removeListener() {} };
});
// A visible pointer and a click ring, because headless recordings have no cursor.
await ctx.addInitScript(() => {
  const install = () => {
    if (document.getElementById("__cursor")) return;
    const c = document.createElement("div");
    c.id = "__cursor";
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.9L4 20z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none", transform: "translate(-100px,-100px)" });
    document.documentElement.appendChild(c);
    addEventListener("mousemove", (e) => (c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`), true);
    addEventListener("mousedown", (e) => {
      const r = document.createElement("div");
      Object.assign(r.style, { position: "fixed", left: e.clientX - 18 + "px", top: e.clientY - 18 + "px", width: "36px", height: "36px", borderRadius: "50%", border: "3px solid #2f6bff", zIndex: "2147483646", pointerEvents: "none", transition: "transform .45s ease-out, opacity .45s ease-out" });
      document.documentElement.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = "scale(1.8)"; r.style.opacity = "0"; });
      setTimeout(() => r.remove(), 500);
    }, true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", install); else install();
});

const page = await ctx.newPage();
const t0 = Date.now();
const now = () => (Date.now() - t0) / 1000;
const sleep = (s) => page.waitForTimeout(Math.max(0, s * 1000));
const timeline = [];

async function moveTo(locator, { dx = 0.5, dy = 0.5, scroll = true } = {}) {
  await locator.waitFor({ state: "visible", timeout: 120000 });
  if (scroll) await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  await page.mouse.move(b.x + b.width * dx, b.y + b.height * dy, { steps: 24 });
}
async function click(locator, opts) {
  await moveTo(locator, opts);
  await sleep(0.25);
  await page.mouse.down(); await sleep(0.08); await page.mouse.up();
}
async function glide(selector, block = "start") {
  await page.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: "smooth", block: b }), [selector, block]);
  await sleep(1.2);
}
/** Runs a scene; `at(s)` waits until s seconds into the scene's narration. */
async function scene(id, fn) {
  const start = now();
  timeline.push({ id, start });
  const at = (s) => sleep(start + s - now());
  await fn(at);
  await at(scenes[id].duration + GAP);
  console.log(`${id.padEnd(8)} start ${start.toFixed(1)}s  took ${(now() - start).toFixed(1)}s  (voice ${scenes[id].duration}s)`);
}

// ---------------------------------------------------------------- scenes
// Pre-roll: the first second of a recording comes out blank, so warm up here and cut it in editing.
await page.goto(base, { waitUntil: "networkidle" });
await page.addStyleTag({ content: "html{scroll-behavior:smooth}" });
await sleep(2.5);

await scene("intro", async (at) => {
  await page.mouse.move(800, 500, { steps: 10 });
  await at(scenes.intro.duration * 0.55);
  await moveTo(page.locator(".hero h1, h1").first(), { dx: 0.7, dy: 0.8, scroll: false });
});

await scene("loop", async (at) => {
  await glide("#loop");
  await click(page.locator("#loop").getByRole("tab", { name: /liquidat/i }));
  const steps = page.locator("#loop ol.steps > li > button");
  const n = await steps.count();
  for (let i = 0; i < n; i++) {
    await at(1.5 + (i * (scenes.loop.duration - 3)) / n);
    await moveTo(steps.nth(i), { dx: 0.35, scroll: false });
  }
});

await scene("borrow", async (at) => {
  await page.goto(base + "#/app", { waitUntil: "networkidle" });
  await click(page.getByRole("button", { name: "Connect wallet" }).first());
  await page.locator(".side").waitFor({ timeout: 60000 });
  await click(page.locator('.side a[href="#/app/demo"]'));
  await page.getByText("Step 2.").waitFor({ timeout: 60000 });
  await at(4);
  await click(page.getByRole("button", { name: /^Borrow \$90/ }));
  await page.locator(".trace").first().waitFor({ timeout: 60000 });
  await moveTo(page.locator(".trace").first(), { dx: 0.3, dy: 0.2 });
  await page.getByText("Step 3.").waitFor({ timeout: 180000 });
});

await scene("console", async (at) => {
  await click(page.locator('.side a[href="#/app"]'));
  await page.locator(".tiles").first().waitFor({ timeout: 60000 });
  await moveTo(page.locator(".tiles").first(), { dx: 0.4 });
  const radar = page.locator(".radar li").first();
  await radar.waitFor({ timeout: 30000 }).catch(() => {});
  await at(scenes.console.duration * 0.25);
  if (await radar.count()) await moveTo(radar, { dx: 0.5 });
  await at(scenes.console.duration * 0.65);
  await moveTo(page.locator(".chains").first(), { dx: 0.3 });
});

await scene("crash", async (at) => {
  await click(page.locator('.side a[href="#/app/demo"]'));
  await page.getByText("Step 3.").waitFor({ timeout: 60000 });
  await moveTo(page.locator(".demo-body p").first(), { dx: 0.35 });
  await at(2);
  await click(page.getByRole("button", { name: /Set ETH to/ }), {});
  await page.locator(".stopwatch").waitFor({ timeout: 60000 });
  await moveTo(page.locator(".stopwatch"), { dx: 0.9 });
  await page.getByText("Liquidated", { exact: true }).waitFor({ timeout: 180000 });
  await sleep(0.8);
  await moveTo(page.locator(".trace").first(), { dx: 0.5, dy: 0.6 });
});

await scene("risk", async (at) => {
  await click(page.locator('.side a[href="#/app/risk"]'));
  const r = page.locator("input.ruler-input").first();
  await r.waitFor({ state: "visible", timeout: 60000 });
  await r.scrollIntoViewIfNeeded();
  await sleep(0.4);
  const b = await r.boundingBox();
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width * 0.55, y, { steps: 15 });
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.12, y, { steps: 50 });
  await sleep(0.6);
  await page.mouse.move(b.x + b.width * 0.3, y, { steps: 25 });
  await page.mouse.up();
  await at(scenes.risk.duration * 0.6);
  await glide(".tbl.stress", "center");
});

await scene("receipt", async (at) => {
  await page.goto(base + "#/proof/4", { waitUntil: "networkidle" });
  await page.mouse.move(700, 300, { steps: 10 });
  await at(scenes.receipt.duration * 0.3);
  await glide(".rc-sec", "start");
  await moveTo(page.locator(".rc-rows li").nth(2), { dx: 0.2, scroll: false });
  await at(scenes.receipt.duration * 0.7);
  await page.goto(base + "#/proof", { waitUntil: "networkidle" });
  await page.mouse.move(800, 420, { steps: 15 });
});

await scene("keeper", async (at) => {
  await page.goto(base + "#/live/latency", { waitUntil: "networkidle" });
  await glide(".keepersim", "start");
  const range = page.locator(".keepersim input[type=range]").first();
  await click(range, { dx: 0.25 });
  for (let i = 0; i < 25; i++) { await page.keyboard.press("ArrowRight"); await sleep(0.06); }
  await at(scenes.keeper.duration * 0.45);
  const relay = page.locator(".keepersim input[type=range]").nth(1);
  await click(relay, { dx: 0.17 });
  for (let i = 0; i < 20; i++) { await page.keyboard.press("ArrowRight"); await sleep(0.06); }
  await moveTo(page.locator(".ks-row").first(), { dx: 0.4, scroll: false });
});

await scene("safety", async (at) => {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: "html{scroll-behavior:smooth}" });
  await glide("#safety");
  const rows = page.locator(".threats li");
  await moveTo(rows.nth(2), { dx: 0.3 });
  await at(scenes.safety.duration * 0.3);
  await moveTo(rows.nth(3), { dx: 0.3 });
  await at(scenes.safety.duration * 0.5);
  await glide("#tested");
  await page.mouse.move(900, 560, { steps: 20 });
});

await scene("outro", async () => {
  await page.goto(base + "#/live", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.innerHTML = '<b style="font-weight:500">Tandem</b><span style="color:#5fd4e6;font-family:Consolas,monospace">tandem-three-zeta.vercel.app</span><span style="color:#9a9a9a;font-family:Consolas,monospace;font-size:15px">github.com/KingClaszzz/tandem · testnets only</span>';
    Object.assign(d.style, { position: "fixed", left: "0", right: "0", bottom: "0", padding: "22px 40px", display: "flex", gap: "32px", alignItems: "baseline", justifyContent: "center", background: "rgba(0,0,0,.88)", color: "#f2f2f2", fontFamily: "Inter,Segoe UI,sans-serif", fontSize: "22px", zIndex: "2147483600", borderTop: "1px solid #333" });
    document.body.appendChild(d);
  });
  await page.mouse.move(800, 400, { steps: 10 });
});

// ---------------------------------------------------------------- save
const video = page.video();
await ctx.close();
renameSync(await video.path(), join(outDir, "screen.webm"));
writeFileSync(join(outDir, "timeline.json"), JSON.stringify({ total: now(), preroll: timeline[0].start, scenes: timeline }, null, 1));
await browser.close();
console.log("total", now().toFixed(1), "s");
