// Screenshots the three mocks at 390 and 1440, light and dark, into ./shots/.
// Run from the repo root:  node docs/design/2026-12-07-directions/shoot.cjs
// Needs the same playwright the render-check scripts use. Serves the repo root on a random local port
// so the logo path (../../logo/doctopus.svg) resolves.
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../../..");
const out = path.join(__dirname, "shots");
fs.mkdirSync(out, { recursive: true });
const types = { ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
server.listen(0, async () => {
  const port = server.address().port;
  const { chromium } = require("playwright");
  const browser = await chromium.launch({ channel: "chrome" });
  const mocks = ["a-night-shift-paper", "b-arcade-ledger", "c-field-notes"];
  for (const m of mocks) for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/docs/design/2026-12-07-directions/${m}.html`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(out, `${m}-${w}-${scheme}.png`), fullPage: true });
    await ctx.close();
  }
  // hover no-shift check: the body paragraph box must not move when the pointer is over the record
  for (const m of mocks) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/docs/design/2026-12-07-directions/${m}.html`);
    const rec = page.locator('.rec[data-type="problem"] .rbody').first();
    const a = await rec.boundingBox();
    await page.locator('.rec[data-type="problem"]').first().hover();
    const b = await rec.boundingBox();
    console.log(m, "shift px:", Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height));
    await ctx.close();
  }
  await browser.close();
  server.close();
});
