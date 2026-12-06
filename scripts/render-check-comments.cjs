// Render check for comments plus author reply. Run: npm run build && node scripts/render-check-comments.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { copyFileSync, mkdirSync, rmSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-cc-"));
  copyFileSync(root + "/examples/doctopus-research.md", dir + "/doc.md");
  const server = await startServer({ file: dir + "/doc.md", port: 4792, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    rmSync(dir + "/reviews", { recursive: true, force: true });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    // A reader gives a name once before the first comment; here it is already remembered.
    await ctx.addInitScript(() => { try { localStorage.setItem("docto-name", "Mara"); } catch (e) {} });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404/.test(m.text()) && errs.push(m.text()));
    await page.goto("http://127.0.0.1:4792/"); await page.waitForTimeout(500);
    await page.evaluate(() => {
      const p = document.querySelector(".rec .body p"); const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, Math.min(30, t.length));
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await page.waitForTimeout(700);
    await page.locator('button[data-slot="comment"]').click();
    await page.fill("#ask-text", "Why not keep this per reader instead of per doc?");
    await page.screenshot({ path: `${out}comment-form-${w}-${scheme}.png` });
    await page.locator("#ask-more .go").click();
    await page.waitForSelector(".query .q-reply", { timeout: 5000 });
    await page.locator(".query .q-reply").click();
    await page.fill(".reply-form textarea", "Per doc for now. Per reader needs auth, which is out of scope.\nSee the decision record.");
    await page.screenshot({ path: `${out}comment-reply-${w}-${scheme}.png` });
    await page.locator(".reply-form .go").click();
    await page.waitForSelector(".query .qreply", { timeout: 5000 });
    await page.locator(".q-resolve").click();
    await page.waitForSelector('.query[data-state="resolved"]', { timeout: 5000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}comment-resolved-${w}-${scheme}.png` });
    await page.reload(); await page.waitForTimeout(600);
    const persisted = await page.locator('.query[data-state="resolved"] .qreply').count();
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(w, scheme, "persisted replies", persisted, "hscroll", hscroll, "errors", JSON.stringify(errs));
    if (!persisted || hscroll || errs.length) bad++;
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
