// Render check for the per-section detail switch. Run: npm run build && node scripts/render-check-depth.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const server = await startServer({ file: root + "/examples/living-doc-research.md", port: 4794, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404/.test(m.text()) && errs.push(m.text()));
    await page.goto("http://127.0.0.1:4794/#lens=eng"); await page.waitForTimeout(600);
    const sec = page.locator(".doc-section:has(.depth)").first();
    const total = await sec.locator(".rec:visible").count();
    await sec.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}depth-all-${w}-${scheme}.png` });
    await sec.locator('.depth button[data-level="summary"]').click();
    const sum = await sec.locator(".rec:visible").count();
    const note = await sec.locator(".depth-note").textContent();
    await page.screenshot({ path: `${out}depth-summary-${w}-${scheme}.png` });
    await page.reload(); await page.waitForTimeout(600);
    const persisted = await page.locator('.doc-section:has(.depth) .depth button[data-level="summary"][aria-pressed="true"]').count();
    await page.locator('.lens input[value="po"]').evaluate(e => (location.hash = "lens=po")); await page.waitForTimeout(400);
    await page.evaluate(() => (location.hash = "lens=eng")); await page.waitForTimeout(400);
    const afterLens = await page.locator('.doc-section:has(.depth) .depth button[data-level="summary"][aria-pressed="true"]').count();
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(w, scheme, "visible all", total, "summary", sum, "note", JSON.stringify(note), "persisted", persisted, "afterLens", afterLens, "hscroll", hscroll, "errors", JSON.stringify(errs));
    if (!(sum < total) || !note || !persisted || !afterLens || hscroll || errs.length) bad++;
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
