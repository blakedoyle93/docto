// Reader polish render check. Run: npm run build && node scripts/render-check-polish.cjs [outDir] [lens,..] [widths,..]
// Writes polish-<doc>-<lens>-<level>-<w>-<scheme>.png for authoring.md and doctopus-research.md. Also prints layout facts.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
const outDir = process.argv[2] || "/tmp/sd-shots";
const lenses = (process.argv[3] || "po,eng,vis").split(",");
const widths = (process.argv[4] || "390,1440").split(",").map(Number);
const docs = [["authoring", "/docs/doctopus/authoring.md"], ["research", "/examples/doctopus-research.md"]];
(async () => {
  require("node:fs").mkdirSync(outDir, { recursive: true });
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let port = Number(process.env.DOCTO_CHECK_PORT) || 4810; // DOCTO_CHECK_PORT moves the range when another server holds it
  for (const [name, file] of docs) {
    const server = await startServer({ file: root + file, port: port, answerer: null });
    for (const w of widths) for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme });
      const page = await ctx.newPage();
      const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
      for (const lens of lenses) for (const level of ["summary", "detail", "all"]) {
        await page.goto(`http://127.0.0.1:${port}/#lens=${lens}`); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(400);
        const dd = page.locator(`.doc-depth button[data-level="${level}"]`);
        if (await dd.count()) await dd.first().click(); else for (const b of await page.locator(`.depth button[data-level="${level}"]`).all()) if (await b.isVisible()) await b.click();
        await page.waitForTimeout(150);
        const vis = await page.locator(".rec:visible").count();
        const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        const hdr = await page.evaluate(() => document.querySelector(".bar").getBoundingClientRect().height);
        await page.screenshot({ path: `${outDir}/polish-${name}-${lens}-${level}-${w}-${scheme}.png`, fullPage: true });
        console.log(name, w, scheme, lens, level, "recs", vis, "hscroll", hscroll, "height", height, "bar", hdr);
      }
      console.log(name, w, scheme, "errors", JSON.stringify(errs));
      await ctx.close();
    }
    server.close(); port++;
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
