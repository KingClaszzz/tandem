import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "msedge", headless: true });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.addInitScript(() => { window.ethereum = { request: async ({ method }) => (method === "eth_accounts" || method === "eth_requestAccounts" ? ["0x1111111111111111111111111111111111111111"] : method === "eth_chainId" ? "0x14a34" : null), on() {}, removeListener() {} }; });
const p = await ctx.newPage();
await p.goto(process.argv[2], { waitUntil: "networkidle" });
await p.locator(".tour-card").waitFor();
for (let i = 1; i <= 5; i++) {
  await p.waitForTimeout(500);
  const hole = await p.locator(".tour-hole").boundingBox();
  const card = await p.locator(".tour-card").boundingBox();
  const target = await p.evaluate((i) => { const s = [".side nav", ".side-foot", ".chains", ".dash-head > div", ".wmenu"][i - 1]; const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, i);
  const aligned = Math.abs(hole.x + 6 - target.x) < 3 && Math.abs(hole.y + 6 - target.y) < 3;
  const inView = card.x >= 0 && card.y >= 0 && card.x + card.width <= 1280 && card.y + card.height <= 800;
  console.log(i, aligned ? "aligned" : "MISALIGNED", inView ? "card in view" : "CARD OFF", JSON.stringify(hole));
  await p.screenshot({ path: `../docs/img/tour-step${i}.png` });
  await p.getByRole("button", { name: i < 5 ? "Next" : "Done" }).click();
}
await b.close();
