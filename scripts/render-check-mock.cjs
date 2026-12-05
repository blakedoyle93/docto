// Render check for mock records. Run: npm run build && node scripts/render-check-mock.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { copyFileSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "supdoc-mock-"));
  copyFileSync(root + "/examples/supdoc-research.md", dir + "/doc.md");
  const server = await startServer({ file: dir + "/doc.md", port: 4796, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  for (const [w, h] of [[390, 900], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    console.log(w, scheme);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|violates the following Content Security Policy/.test(m.text()) && errs.push(m.text()));
    await page.goto("http://127.0.0.1:4796/"); await page.waitForTimeout(600);
    const rec = page.locator('details[data-record-id="m-ask"]');
    if (!(await rec.evaluate(e => e.open))) await rec.locator("summary").click();
    await rec.scrollIntoViewIfNeeded();
    const fl = page.frameLocator("figure.mock iframe");
    await fl.locator("h1").first().waitFor();
    check("start screen visible", await fl.getByRole("heading", { name: "Design overview" }).isVisible());
    await page.screenshot({ path: `${out}mock-${w}-${scheme}-1-start.png`, fullPage: false });
    await fl.getByRole("button", { name: "Ask about selection" }).click();
    check("go -> ask screen", await fl.getByRole("heading", { name: "Ask" }).isVisible());
    check("focus on new h1", await fl.locator("h1:visible").evaluate(e => e === e.ownerDocument.activeElement));
    check("trace closed before send", await page.locator(".mock-trace").isHidden());
    await fl.getByRole("button", { name: "Send" }).click();
    await page.waitForTimeout(200);
    check("sent screen visible", await fl.getByRole("heading", { name: "Saved" }).isVisible());
    check("trace opened", await page.locator(".mock-trace").isVisible());
    check("trace has 3 hops", (await page.locator(".mock-trace .hops li").count()) === 3);
    await page.locator(".mock-trace").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}mock-${w}-${scheme}-2-trace.png`, fullPage: false });
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    check("no horizontal scroll", !hscroll);
    await page.keyboard.press("Escape");
    check("Esc closes trace", await page.locator(".mock-trace").isHidden());
    // hop link jumps to a record
    await fl.getByRole("button", { name: "Back to reading" }).click();
    await fl.getByRole("button", { name: "Ask about selection" }).click();
    await fl.getByRole("button", { name: "Send" }).click(); await page.waitForTimeout(200);
    await page.locator('.hop-link[data-jump="dec-auth"]').click(); await page.waitForTimeout(300);
    check("hop link flashes record", (await page.locator(".rec.flash").count()) === 1);
    // security
    const frame = page.frames().find(f => f !== page.mainFrame() && f.url() === "about:srcdoc");
    const r = await frame.evaluate(() => {
      const s = document.createElement("script"); s.textContent = "window.__ran=1"; document.body.appendChild(s);
      let access = "ok"; try { void parent.document.title; } catch (e) { access = "blocked"; }
      return { ran: window.__ran === 1, access };
    });
    check("injected script blocked by CSP", !r.ran);
    check("parent.document blocked", r.access === "blocked");
    await page.locator(".mock-trace-close").click();
    await page.evaluate(() => window.postMessage({ k: "sends", id: "t-ask" }, "*"));
    await page.waitForTimeout(200);
    check("forged message ignored", await page.locator(".mock-trace").isHidden());
    check("no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
