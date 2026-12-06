// Render check for chart records. Run: npm run build && node scripts/render-check-chart.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { writeFileSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-chart-"));
  const csv = '```csv\nscenario,usd\nPersonal (Haiku),0.11\nPersonal (Sonnet),2\nCompany (Haiku),3\n"Company (Sonnet, cached)",58\n"Company (Sonnet, no cache)",202\n```';
  writeFileSync(dir + "/doc.md", `---\ntitle: Chart check\nsections:\n  - {id: s, title: Costs}\n---\n\n` +
    ["bar", "dot", "line"].map(k => `:::chart{id=ch-${k} section=s depth=summary kind=${k} x=scenario y=usd unit=USD caption="Monthly cost, ${k}"}\n${csv}\n:::\n`).join("\n"));
  const server = await startServer({ file: dir + "/doc.md", port: 4795, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  for (const [w, h] of [[390, 1300], [1440, 1000]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404/.test(m.text()) && errs.push(m.text()));
    await page.goto("http://127.0.0.1:4795/"); await page.waitForTimeout(500);
    for (const d of await page.locator("details.rec").all()) if (!(await d.evaluate(e => e.open))) await d.locator(":scope > summary").click();
    await page.waitForTimeout(300);
    const figs = await page.locator("figure.chart").count();
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await page.screenshot({ path: `${out}chart-${w}-${scheme}.png`, fullPage: true });
    console.log(w, scheme, "charts", figs, "hscroll", hscroll, "errors", JSON.stringify(errs));
    if (figs !== 3 || hscroll || errs.length) bad++;
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
