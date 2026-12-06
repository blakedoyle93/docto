// Render check for mock records. Run: npm run build && node scripts/render-check-mock.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { copyFileSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-mock-"));
  copyFileSync(root + "/examples/doctopus-research.md", dir + "/doc.md");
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
    if (!(await rec.evaluate(e => e.open))) await rec.locator(":scope > summary").click();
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
    check("flow svg drawn with 4 nodes", (await page.locator(".mock-trace .fl-node").count()) === 4);
    const boxes = await page.locator(".mock-trace .fl-node").evaluateAll(ns => ns.map(n => { const b = n.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }));
    check("nodes have size", boxes.every(b => b[2] > 20 && b[3] > 10));
    await page.locator('.mock-trace .fl-node[data-id="UI"]').hover();
    check("hover dims non-neighbours", (await page.locator(".mock-trace .fl.hl").count()) === 1 && (await page.locator(".mock-trace .fl-node.on").count()) === 2);
    const vbOf = () => page.locator(".mock-trace svg").getAttribute("viewBox");
    const vb0 = await vbOf();
    await page.locator('.mock-trace [data-z="in"]').click();
    check("zoom in changes viewBox", (await vbOf()) !== vb0);
    await page.locator('.mock-trace [data-z="fit"]').click();
    const fitW = +(await vbOf()).split(" ")[2], svgW = await page.locator(".mock-trace svg").evaluate(e => e.getBoundingClientRect().width);
    const gw = +(await page.locator(".mock-trace .fl").getAttribute("data-w"));
    check("fit shows whole graph", fitW >= gw - 1);
    check("start scale readable (>=0.6 px per unit, the flow minimum)", +vb0.split(" ")[2] <= svgW / 0.6 + 1);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: `${out}mock-${w}-${scheme}-2-trace.png`, fullPage: false });
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    check("no horizontal scroll", !hscroll);
    await page.keyboard.press("Escape");
    check("Esc closes trace", await page.locator(".mock-trace").isHidden());
    // hop link jumps to a record
    await fl.getByRole("button", { name: "Back to reading" }).click();
    await fl.getByRole("button", { name: "Ask about selection" }).click();
    await fl.getByRole("button", { name: "Send" }).click(); await page.waitForTimeout(200);
    await page.locator('.mock-trace .fl-node[data-jump="dec-auth"]').focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
    check("flow node Enter flashes record", (await page.locator(".rec.flash").count()) === 1);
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
  // print media: flat screens, one after another, each captioned; iframe, bar and trace panel gone
  console.log("print");
  for (const [w, h] of [[390, 900], [1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:4796/"); await page.waitForTimeout(600);
    const rec = page.locator('details[data-record-id="m-ask"]');
    if (!(await rec.evaluate(e => e.open))) await rec.locator(":scope > summary").click();
    await page.emulateMedia({ media: "print" });
    const fig = page.locator("figure.mock").first();
    await fig.scrollIntoViewIfNeeded();
    const n = await page.locator("figure.mock .mock-flat-screen").count();
    const caps = await page.locator("figure.mock .mock-flat-screen figcaption").allInnerTexts();
    check(`print ${w}: ${n} captioned screens ${JSON.stringify(caps)}`, n >= 2 && caps.every(c => /^screen: \S+/i.test(c)));
    check(`print ${w}: iframe hidden`, await page.locator("figure.mock iframe").first().isHidden());
    check(`print ${w}: flat screens visible with real size`, (await page.locator("figure.mock .mock-flat-shadow").evaluateAll(ns => ns.every(n => { const b = n.getBoundingClientRect(); return b.width > 100 && b.height > 40; }))));
    const shadowText = await page.locator("figure.mock .mock-flat-shadow").evaluateAll(ns => ns.map(n => n.shadowRoot ? n.shadowRoot.textContent.length : -1));
    check(`print ${w}: shadow roots attached with content ${JSON.stringify(shadowText)}`, shadowText.every(l => l > 20));
    check(`print ${w}: no horizontal scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await fig.screenshot({ path: `${out}mock-${w}-print.png` });
    await page.emulateMedia({ media: "screen" });
    check(`screen ${w}: flat view hidden again`, await page.locator("figure.mock .mock-flat").first().isHidden());
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
