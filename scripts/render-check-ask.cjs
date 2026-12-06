const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const path = process.cwd();
(async () => {
  const { startServer } = await import(path + "/dist/server.js");
  const { copyFileSync, mkdirSync, rmSync } = require("fs");
  const dir = "/private/tmp/claude-501/s/791626511850/scratchpad/doc4";
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  copyFileSync(path + "/examples/doctopus-research.md", dir + "/doc.md");
  const usage = { input: 100, cacheRead: 0, cacheWrite: 0, output: 50 };
  const answerer = { async answer() { return { model: "stub", usage, text: JSON.stringify({ outcome: "answered", records: [
    { type: "claim", body: "A lens is a preset filter over records, so a reader can switch without losing anything.", cites: ["t-lens", "c-problem", "bogus-id"] },
    { type: "claim", body: "Uncited extra point to show the flagged state.", cites: [] } ] }) }; } };
  const server = await startServer({ file: dir + "/doc.md", port: 4791, answerer });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = path + "/docs/render-check/";
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    // fresh reviews each run
    rmSync(dir + "/reviews", { recursive: true, force: true });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    // A reader gives a name once before the first comment; here it is already remembered.
    await ctx.addInitScript(() => { try { localStorage.setItem("docto-name", "Mara"); } catch (e) {} });
    const page = await ctx.newPage();
    const errs = []; page.on("console", m => m.type() === "error" && errs.push(m.text())); page.on("pageerror", e => errs.push(String(e)));
    await page.goto("http://127.0.0.1:4791/");
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => {
      const p = document.querySelector('[data-record-id="g-ask"] p, #g-ask p, .rec p');
      const r = document.createRange(); const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
      r.setStart(t, 0); r.setEnd(t, Math.min(30, t.length));
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      return p.closest("[id]")?.id;
    });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}ask4-popup-${w}-${scheme}.png` });
    const slot = page.locator('button[data-slot="clarify"]');
    console.log(w, scheme, "rec", info, "slot visible", await slot.isVisible());
    await slot.click();
    await page.waitForSelector(".query .reply", { timeout: 5000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}ask4-reply-${w}-${scheme}.png` });
    await page.locator(".query .cite").first().click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}ask4-cite-${w}-${scheme}.png` });
    await page.locator(".q-approve").click();
    await page.waitForSelector('.query[data-state="approved"]', { timeout: 5000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}ask4-approved-${w}-${scheme}.png` });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(w, scheme, "hscroll", overflow, "errors", JSON.stringify(errs));
    await ctx.close();
  }
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
