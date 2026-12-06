// Render check for the record graph panel. Run: npm run build && node scripts/render-check-graph.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { copyFileSync, mkdtempSync, mkdirSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-graph-"));
  copyFileSync(root + "/examples/doctopus-research.md", dir + "/doc.md");
  const server = await startServer({ file: dir + "/doc.md", port: 4798, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  mkdirSync(out, { recursive: true });
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  const open = async (page, lens = "eng") => {
    await page.goto("http://127.0.0.1:4798/#lens=" + lens); await page.waitForTimeout(600);
    const panel = page.locator(".graph-panel");
    if (await panel.count()) {
      if (!(await panel.evaluate(e => e.open))) await panel.locator(":scope > summary").click();
      await panel.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
    }
    return panel;
  };
  for (const [w, h] of [[390, 900], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    console.log(w, scheme);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|violates the following Content Security Policy/.test(m.text()) && errs.push(m.text()));
    const panel = await open(page);
    check("panel is in the engineer lens", (await panel.count()) === 1);
    const fl = panel.locator(".fl");
    const nodes = await fl.locator(".fl-node").count();
    check("graph draws only connected records (" + nodes + " nodes)", nodes >= 5 && nodes < 42);
    const vb0 = await fl.locator("svg").getAttribute("viewBox");
    const svgW = await fl.locator("svg").evaluate(e => e.getBoundingClientRect().width);
    const dW = +(await fl.getAttribute("data-w"));
    check("start scale readable (>=0.6 px per unit)", +vb0.split(" ")[2] <= svgW / 0.6 + 1);
    const nodeRight = await fl.locator(".fl-node").evaluateAll(ns => Math.max(...ns.map(n => n.getBoundingClientRect().right)));
    const boxRight = await fl.evaluate(e => e.getBoundingClientRect().right);
    if (+vb0.split(" ")[2] >= dW - 1) check("start view shows the whole graph", nodeRight <= boxRight + 1);
    else check("start view holds legible scale at narrow width (pan for the rest)", w < 700);
    const kinds = await fl.locator(".fl-node").evaluateAll(ns => [...new Set(ns.map(n => [...n.classList].find(c => c.startsWith("gk-"))))]);
    check("nodes coloured by type " + JSON.stringify(kinds), kinds.length >= 2 && kinds.every(Boolean));
    const fills = await fl.locator(".fl-node rect").evaluateAll(rs => new Set(rs.map(r => getComputedStyle(r).stroke)).size);
    check("different types get different strokes", fills >= 2);
    await page.screenshot({ path: `${out}graph-${w}-${scheme}-1-start.png` });
    await fl.locator('[data-z="fit"]').click();
    await page.screenshot({ path: `${out}graph-${w}-${scheme}-2-fit.png` });
    // click a node: flashes and scrolls to the record
    const target = await fl.locator(".fl-node").first().getAttribute("data-id");
    await fl.locator(".fl-node").first().click(); await page.waitForTimeout(300);
    check("node click flashes record " + target, (await page.locator(`.rec.flash[data-record-id="${target}"]`).count()) === 1);
    check("record is in view after click", await page.locator(`.rec[data-record-id="${target}"]`).evaluate(e => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }));
    // connections list on a record, jump without changing the lens
    const rec = page.locator('details[data-record-id="c-visibility"]');
    await rec.scrollIntoViewIfNeeded();
    const conns = rec.locator(":scope > .rbody > .conns");
    check("record has a Connections list", (await conns.count()) === 1);
    await rec.locator(":scope > summary").click().catch(() => {});
    if (!(await rec.evaluate(e => e.open))) await rec.evaluate(e => { e.open = true; });
    if (!(await conns.evaluate(e => e.open))) await conns.locator(":scope > summary").click();
    check("connections list has items", (await conns.locator("li").count()) >= 1);
    await page.screenshot({ path: `${out}graph-${w}-${scheme}-3-connections.png` });
    await conns.locator("a").first().click(); await page.waitForTimeout(300);
    // Since wave E 1 the address also carries the level and the record the link went to.
    check("connection link keeps the lens", /#lens=eng&depth=\w+&r=[\w-]+$/.test(page.url()));
    check("connection link flashes its record", (await page.locator(".rec.flash").count()) >= 1);
    // depth filter: Summary hides detail records and their graph nodes
    await panel.scrollIntoViewIfNeeded();
    const sec = page.locator('.doc-section:has(.depth)').first();
    const secId = await sec.getAttribute("data-section");
    await sec.locator('.depth button[data-level="summary"]').click();
    const gone = await fl.locator(".fl-node.dgone").count();
    const hiddenRecs = await page.locator(`.doc-section[data-section="${secId}"] .rec[hidden]`).count();
    check(`depth Summary hides graph nodes (${gone}) when it hides records (${hiddenRecs})`, hiddenRecs > 0 ? gone > 0 : true);
    check("hidden note shown", gone === 0 || (await panel.locator(".gp-hidden").innerText()).includes("hidden"));
    await page.screenshot({ path: `${out}graph-${w}-${scheme}-4-depth.png` });
    await sec.locator('.depth button[data-level="all"]').click();
    check("depth All brings them back", (await fl.locator(".fl-node.dgone").count()) === 0);
    check("no horizontal scroll", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    check("no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  // lens with fewer than 4 links has no panel
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await open(page, "vis");
    check("visual lens (1 link) has no panel", (await page.locator(".graph-panel").count()) === 0);
    await ctx.close();
  }
  // no JS: Connections list and links are plain HTML
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
    const page = await ctx.newPage();
    // Without JS the page shows the first lens (PO).
    await page.goto("http://127.0.0.1:4798/");
    const conns = page.locator(".rec .conns").first();
    check("no-JS: connections list in the HTML", (await conns.locator("li").count()) >= 1);
    check("no-JS: links point at record anchors", (await conns.locator("a").first().getAttribute("href")).startsWith("#rec-"));
    // The first lens (PO) of the example has too few links for a panel, so read the Engineer lens markup as served.
    check("no-JS: graph panel is plain details with a drawing", (await page.evaluate(() => document.getElementById("lens-eng").content.querySelectorAll("details.graph-panel .fl-svg").length)) === 1);
    await ctx.close();
  }
  // print: a panel the reader has open prints whole and static; a closed one is left out (wave E 3: paper starts with the problem)
  console.log("print");
  for (const [w, h] of [[390, 900], [1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
    const page = await ctx.newPage();
    const panel = await open(page);
    await panel.evaluate(e => { e.open = false; });
    await page.emulateMedia({ media: "print" });
    check(`print ${w}: a closed panel is not printed`, await panel.isHidden());
    await page.emulateMedia({ media: "screen" });
    await panel.evaluate(e => { e.open = true; });
    await page.emulateMedia({ media: "print" });
    const fl = panel.locator(".fl");
    await fl.scrollIntoViewIfNeeded();
    check(`print ${w}: tools hidden`, await fl.locator(".fl-tools").isHidden());
    const r = await fl.locator("svg").evaluate(e => { const b = e.getBoundingClientRect(); const vb = e.viewBox.baseVal; return { w: b.width, h: b.height, vbw: vb.width, vbh: vb.height, ratio: (vb.width / vb.height) / (b.width / b.height) }; });
    const dw = +(await fl.getAttribute("data-w")), dh = +(await fl.getAttribute("data-h"));
    check(`print ${w}: whole drawing, static viewBox ${JSON.stringify(r)}`, r.h > 40 && Math.abs(r.ratio - 1) < 0.05 && r.vbw === dw && r.vbh === dh);
    check(`print ${w}: no horizontal scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await panel.screenshot({ path: `${out}graph-${w}-print.png` });
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
