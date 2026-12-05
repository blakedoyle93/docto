// Render check for the SupDoc mark. Run: npm run build && node scripts/render-check-logo.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { copyFileSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "supdoc-logo-"));
  copyFileSync(root + "/examples/supdoc-research.md", dir + "/doc.md");
  const server = await startServer({ file: dir + "/doc.md", port: 4797, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let bad = 0;
  for (const [w, h] of [[390, 300], [1440, 300]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:4797/"); await page.waitForTimeout(400);
    const ok = await page.evaluate(() => !!document.querySelector(".bar .mark svg") && !!document.querySelector('link[rel=icon]'));
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await page.screenshot({ path: `${root}/docs/render-check/logo-${w}-${scheme}.png` });
    console.log(w, scheme, "mark", ok, "hscroll", hscroll);
    if (!ok || hscroll) bad++;
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
