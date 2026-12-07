// Screenshots the round-2 mocks at 390 and 1440, light and dark, into ./shots/, and prints three checks
// per mock: fonts actually loaded, horizontal overflow at 390, and body shift when the handle appears.
// Run: NODE_PATH=$(npm root -g) node docs/design/2026-12-07-round2/shoot.cjs [d1 d2 ...]
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const out = path.join(__dirname, "shots");
fs.mkdirSync(out, { recursive: true });
const want = process.argv.slice(2);
const mocks = fs.readdirSync(__dirname).filter((f) => /^d\d-.*\.html$/.test(f)).map((f) => f.replace(".html", "")).filter((m) => !want.length || want.includes(m.slice(0, 2)));
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  for (const m of mocks) {
    const url = "file://" + path.join(__dirname, m + ".html");
    for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: w === 390 ? 2 : 1 });
      const page = await ctx.newPage();
      await page.goto(url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(out, `${m}-${w}-${scheme}.png`), fullPage: true });
      if (scheme === "light") {
        const info = await page.evaluate(() => ({
          fonts: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")).filter((v, i, a) => a.indexOf(v) === i),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }));
        // page coordinates, so scrolling to reach the record does not count as a shift
        const box = () => page.evaluate(() => { const r = document.querySelector('.rec[data-type="quote"] .rbody').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; });
        const a = await box();
        await page.locator('.rec[data-type="quote"]').hover();
        const b = await box();
        console.log(m, w, "fonts:", info.fonts.join(", ") || "NONE", "| overflow px:", info.overflow, "| hover shift px:", Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height));
      }
      await ctx.close();
    }
  }
  await browser.close();
})();
