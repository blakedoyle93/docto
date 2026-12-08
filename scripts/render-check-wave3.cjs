// Render check for Wave 3 (edit chrome cut). Run: npm run build && node scripts/render-check-wave3.cjs
// Serves two examples in author mode at 390 and 1440, light and dark, then clicks body text to open the inline editor.
// Writes docs/render-check/wave3-calm/*.png and fails if handles, the add row, the lens hint or a page error come back.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { readFileSync, writeFileSync, mkdtempSync, mkdirSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const out = root + "/docs/render-check/wave3-calm/";
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  for (const name of ["problem-doc", "doctopus-research"]) {
    const dir = mkdtempSync(join(tmpdir(), "docto-w3-"));
    const file = dir + "/doc.md";
    // One record goes back to pending so Review N has somewhere to land.
    writeFileSync(file, readFileSync(root + `/examples/${name}.md`, "utf8").replace(/status=approved( approved_by=\S+)?( approved_on=\S+)?/, "status=pending"));
    const server = await startServer({ file, port: 0, author: true });
    const port = server.address().port;
    for (const w of [390, 1440]) for (const scheme of ["light", "dark"]) {
      const tag = `${name} ${w} ${scheme}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: scheme, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
      await page.goto(`http://127.0.0.1:${port}/`); await page.waitForTimeout(600);
      check(`${tag} no handles, add row or hint`, (await page.locator(".au-handle, .au-addrow, .top-add, #lens-help").count()) === 0);
      check(`${tag} no horizontal scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
      await page.screenshot({ path: `${out}${name}-${w}-${scheme}.png`, fullPage: true });
      if (await page.locator("#review-btn").count()) {
        await page.locator("#review-btn").click(); await page.waitForTimeout(400);
        check(`${tag} Review N shows one Approve`, (await page.locator('[data-au="approve"]').count()) === 1);
        await page.screenshot({ path: `${out}${name}-${w}-${scheme}-approve.png` });
      }
      if (scheme === "light") {
        const para = page.locator("details.rec[open] .rbody .body p").first();
        if (await para.count()) {
          await para.scrollIntoViewIfNeeded(); await para.click(); await page.waitForTimeout(300);
          check(`${tag} click text opens editor`, (await page.locator(".au-inline textarea").count()) > 0);
          await page.screenshot({ path: `${out}${name}-${w}-edit.png` });
        }
      }
      check(`${tag} no page errors`, errs.length === 0 || (console.log(errs), false));
      await ctx.close();
    }
    server.close();
  }
  await browser.close();
  console.log(bad ? `${bad} failed` : "all ok");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
