// Render check for standalone flow records. Run: npm run build && node scripts/render-check-flow.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { copyFileSync, mkdtempSync, mkdirSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "supdoc-flow-"));
  copyFileSync(root + "/examples/supdoc-research.md", dir + "/doc.md");
  const server = await startServer({ file: dir + "/doc.md", port: 4797, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  mkdirSync(out, { recursive: true });
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  const open = async (page) => {
    await page.goto("http://127.0.0.1:4797/#lens=eng"); await page.waitForTimeout(600);
    const rec = page.locator('details[data-record-id="f-ask"]');
    if (!(await rec.evaluate(e => e.open))) await rec.locator(":scope > summary").click();
    await rec.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    return rec;
  };
  for (const [w, h] of [[390, 900], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    console.log(w, scheme);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|violates the following Content Security Policy/.test(m.text()) && errs.push(m.text()));
    const rec = await open(page);
    const fl = rec.locator(".fl");
    check("flow svg drawn with 8 nodes", (await fl.locator(".fl-node").count()) === 8);
    const boxes = await fl.locator(".fl-node").evaluateAll(ns => ns.map(n => { const b = n.getBoundingClientRect(); return [b.width, b.height]; }));
    check("nodes have size", boxes.every(b => b[0] > 20 && b[1] > 10));
    const vb0 = await fl.locator("svg").getAttribute("viewBox");
    const svgW = await fl.locator("svg").evaluate(e => e.getBoundingClientRect().width);
    check("start scale readable (>=0.7 px per unit)", +vb0.split(" ")[2] <= svgW / 0.7 + 1);
    await page.screenshot({ path: `${out}flow-${w}-${scheme}-1-start.png` });
    // At 390 the readable start view is a window onto the graph, so fit first to reach every node.
    await fl.locator('[data-z="fit"]').click();
    // neighbour highlight: click pins, click again clears
    await fl.locator('.fl-node[data-id="M"]').click();
    const onIds = await fl.locator(".fl-node.on").evaluateAll(ns => ns.map(n => n.dataset.id));
    check("click pins neighbour highlight " + JSON.stringify(onIds), (await fl.evaluate(e => e.classList.contains("hl"))) && onIds.length === 3);
    await page.mouse.move(0, 0);
    check("pin survives pointer leaving", (await fl.locator(".fl-node.on").count()) === 3);
    await page.screenshot({ path: `${out}flow-${w}-${scheme}-2-highlight.png` });
    await fl.locator('.fl-node[data-id="M"]').click();
    check("second click clears", !(await fl.evaluate(e => e.classList.contains("hl"))));
    // zoom
    const vbFit = await fl.locator("svg").getAttribute("viewBox");
    await fl.locator('[data-z="in"]').click();
    check("zoom in changes viewBox", (await fl.locator("svg").getAttribute("viewBox")) !== vbFit);
    await fl.locator('[data-z="fit"]').click();
    const fitW = +(await fl.locator("svg").getAttribute("viewBox")).split(" ")[2];
    check("fit shows whole graph", fitW >= +(await fl.getAttribute("data-w")) - 1);
    // collapse group
    const toggle = fl.locator(".fl-gtoggle");
    await toggle.click();
    check("collapse hides 4 grouped nodes", (await fl.locator(".fl-node.gone").count()) === 4);
    check("collapse sets aria-expanded=false", (await toggle.getAttribute("aria-expanded")) === "false");
    await page.screenshot({ path: `${out}flow-${w}-${scheme}-3-collapsed.png` });
    await toggle.focus(); await page.keyboard.press("Enter");
    check("Enter on header expands again", (await fl.locator(".fl-node.gone").count()) === 0 && (await toggle.getAttribute("aria-expanded")) === "true");
    // link node jumps to record
    await fl.locator('.fl-node[data-jump="c-visibility"]').focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
    check("link node Enter flashes record", (await page.locator('.rec.flash[data-record-id="c-visibility"]').count()) === 1);
    // list view
    await rec.locator(".hops-alt summary").click();
    check("list view lists 8 edges", (await rec.locator(".hops li").count()) === 8);
    check("list view has link buttons", (await rec.locator(".hops .hop-link").count()) === 4);
    await rec.locator(".hops .hop-link").first().click(); await page.waitForTimeout(300);
    check("list view link button flashes record", (await page.locator(".rec.flash").count()) >= 1);
    check("no horizontal scroll", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    check("no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  // print: whole drawing, tools hidden, no clipping
  console.log("print");
  for (const [w, h] of [[390, 900], [1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
    const page = await ctx.newPage();
    const rec = await open(page);
    await page.emulateMedia({ media: "print" });
    const fl = rec.locator(".fl");
    await fl.scrollIntoViewIfNeeded();
    check(`print ${w}: tools hidden`, await fl.locator(".fl-tools").isHidden());
    const r = await fl.locator("svg").evaluate(e => { const b = e.getBoundingClientRect(); const vb = e.viewBox.baseVal; return { w: b.width, h: b.height, vbw: vb.width, vbh: vb.height, ratio: (vb.width / vb.height) / (b.width / b.height) }; });
    const dw = +(await fl.getAttribute("data-w")), dh = +(await fl.getAttribute("data-h"));
    check(`print ${w}: whole drawing, static viewBox ${JSON.stringify(r)}`, r.h > 40 && Math.abs(r.ratio - 1) < 0.05 && r.vbw === dw && r.vbh === dh);
    check(`print ${w}: no horizontal scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await fl.screenshot({ path: `${out}flow-${w}-print.png` });
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
