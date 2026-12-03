import { chromium } from "playwright-core";
const base = process.argv[2] ?? "http://localhost:4182/";
const b = await chromium.launch({ channel: "msedge", headless: true });
const fails = [];
const ok = (c, m) => { console.log(c ? "✔" : "✘", m); if (!c) fails.push(m); };
for (const [w, h] of [[1280, 800], [390, 800]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => m.type() === "error" && /Content Security|Refused/i.test(m.text()) && errs.push(m.text().slice(0, 120)));
  const ov = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await p.goto(base + "#/live", { waitUntil: "networkidle" });
  await p.locator(".side-foot b, .side-foot").first().waitFor({ timeout: 20000 }).catch(() => {});
  ok(await p.getByText("Read-only view").count() > 0, `${w}: live page is read-only`);
  if (w > 800) { ok(await p.locator('.side a[href="#/live/latency"]').count() === 1 && await p.locator('.side a[href="#/live/borrow"]').count() === 0, "live sidebar has only read views"); }
  ok((await ov()) <= 0, `${w}: live no overflow`);
  await p.goto(base + "#/live/latency"); await p.waitForTimeout(800);
  ok(await p.locator(".keepersim").count() === 1, `${w}: keeper sim on live latency`);
  const t0 = await p.locator(".ks-row").nth(1).locator(".ks-time").innerText();
  await p.locator(".keepersim input[type=range]").first().fill("60"); await p.waitForTimeout(200);
  const t1 = await p.locator(".ks-row").nth(1).locator(".ks-time").innerText();
  ok(t0 !== t1, `${w}: slider changes the model (${t0} -> ${t1})`);
  ok((await ov()) <= 0, `${w}: latency no overflow`);
  await p.goto(base + "#/proof"); await p.waitForTimeout(500);
  ok(await p.locator("tbody tr").count() >= 10, `${w}: proof index lists runs`);
  await p.goto(base + "#/proof/4"); await p.waitForTimeout(500);
  ok(await p.locator(".rc-rows li").count() === 8, `${w}: receipt shows 8 transactions`);
  const href = await p.locator(".rc-tx a").first().getAttribute("href");
  ok(/^https:\/\/.+\/tx\/0x[0-9a-f]{64}$/.test(href), `${w}: tx link ${href?.slice(0, 40)}`);
  ok((await ov()) <= 0, `${w}: receipt no overflow`);
  await p.screenshot({ path: `../docs/img/receipt-${w}.png` });
  await p.goto(base + "#/proof/999"); await p.waitForTimeout(300);
  ok(await p.getByText("No receipt for loan #999").count() === 1, `${w}: unknown receipt handled`);
  // demo with a stub wallet that has no tokens
  await ctx.addInitScript(() => { try { localStorage.setItem("tandem:tour-seen", "1"); } catch {} window.ethereum = { request: async ({ method }) => (method === "eth_accounts" || method === "eth_requestAccounts" ? ["0x1111111111111111111111111111111111111111"] : method === "eth_chainId" ? "0x14a34" : null), on() {}, removeListener() {} }; });
  const q = await ctx.newPage(); q.on("pageerror", (e) => errs.push(e.message));
  await q.goto(base + "#/app/demo", { waitUntil: "networkidle" });
  await q.locator(".demo").waitFor({ timeout: 20000 });
  await q.waitForTimeout(1500);
  ok(await q.getByRole("button", { name: /Mint 2 test WETH/ }).count() === 1, `${w}: demo starts at step 1 for an empty wallet`);
  ok((await q.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${w}: demo no overflow`);
  await q.screenshot({ path: `../docs/img/demo-${w}.png` });
  ok(errs.length === 0, `${w}: no page errors ${errs.join("; ")}`);
  await ctx.close();
}
await b.close();
process.exit(fails.length ? 1 : 0);
