// Render check for the calm reader. Run: npm run build && node scripts/render-check-calm.cjs
// Serves tests/calm-fixture.ts (a Problem section, a claim with approved and pending evidence, a decision, a risk, a chart)
// at 390 and 1440, light and dark, with the first claim's sources open, and writes docs/render-check/calm-*.png.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { writeFileSync, mkdtempSync, readFileSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const fx = readFileSync(root + "/tests/calm-fixture.ts", "utf8");
  const src = fx.slice(fx.indexOf("`") + 1, fx.lastIndexOf("`")).replace(/\\`/g, "`");
  const dir = mkdtempSync(join(tmpdir(), "docto-calm-"));
  writeFileSync(dir + "/doc.md", src);
  const server = await startServer({ file: dir + "/doc.md", port: 0, answerer: null });
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/#lens=po&depth=detail`);
    await page.waitForTimeout(500);
    await page.locator("#rec-c-ev .ev-chip").click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}calm-${w}-${scheme}.png`, fullPage: true });
    console.log(w, scheme, "hscroll", await page.evaluate(() => document.documentElement.scrollWidth > innerWidth));
    await ctx.close();
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
