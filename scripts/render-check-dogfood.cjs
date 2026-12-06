// Dogfood render check for docs/doctopus/authoring.md. Run: npm run build && node scripts/render-check-dogfood.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const server = await startServer({ file: root + "/docs/doctopus/authoring.md", port: 4797, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
    for (const lens of ["po", "eng", "vis"]) {
      for (const level of ["summary", "detail", "all"]) {
        const t0 = Date.now();
        await page.goto("http://127.0.0.1:4797/#lens=" + lens); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(500);
        for (const b of await page.locator(`.depth button[data-level="${level}"]`).all()) if (await b.isVisible()) await b.click();
        await page.waitForTimeout(200);
        const vis = await page.locator(".rec:visible").count();
        const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.screenshot({ path: `${out}dogfood-${lens}-${level}-${w}-${scheme}.png`, fullPage: true });
        console.log(w, scheme, lens, level, "visible recs", vis, "hscroll", hscroll, "height", height, "ms", Date.now() - t0);
      }
      await page.goto("http://127.0.0.1:4797/#lens=" + lens); await page.waitForTimeout(500);
      const panel = page.locator(".graph-panel");
      if (await panel.count()) {
        if (!(await panel.evaluate(e => e.open))) await panel.locator(":scope > summary").click();
        await page.waitForTimeout(300);
        await panel.screenshot({ path: `${out}dogfood-graph-${lens}-${w}-${scheme}.png` });
        console.log(w, scheme, lens, "graph panel shot");
      } else console.log(w, scheme, lens, "no graph panel");
    }
    console.log(w, scheme, "errors", JSON.stringify(errs));
    await ctx.close();
  }
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
