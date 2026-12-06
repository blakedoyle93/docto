// Render check for typed refs. Run: npm run build && node scripts/render-check-refs.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { writeFileSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "loupe-refs-"));
  writeFileSync(dir + "/doc.md", `---
title: Refs check
sections:
  - {id: s, title: Design}
---

:::claim{id=c1 section=s depth=summary refs="github:acme/app#12 github:acme/app@3f9c2ab notion:https://www.notion.so/Cache-design-spec-0123456789abcdef slack:https://acme.slack.com/archives/C01234/p1700000000"}
Reads hit the cache first, so p95 stays under 200 ms.
:::
`);
  const server = await startServer({ file: dir + "/doc.md", port: 4793, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404/.test(m.text()) && errs.push(m.text()));
    await page.goto("http://127.0.0.1:4793/"); await page.waitForTimeout(500);
    const rec = page.locator("details.rec").first();
    if (!(await rec.evaluate(e => e.open))) await rec.locator(":scope > summary").click();
    await page.waitForTimeout(300);
    const n = await page.locator("a.ref").count();
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const rel = await page.locator("a.ref").first().getAttribute("rel");
    await page.screenshot({ path: `${out}refs-${w}-${scheme}.png` });
    console.log(w, scheme, "refs", n, "rel", rel, "hscroll", hscroll, "errors", JSON.stringify(errs));
    if (n !== 4 || hscroll || errs.length || rel !== "noopener noreferrer") bad++;
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
