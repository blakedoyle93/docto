// Render check for sequence and timeline records. Run: npm run build && node scripts/render-check-sequence.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { mkdtempSync, mkdirSync, readFileSync, writeFileSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-seq-"));
  // A stress sequence (8 participants, long labels, a note over two lanes) goes in front of c-lens.
  const long = "Validate the signed token against the key set and refuse any stale session now";
  const stress = `\n:::sequence{id=s-stress section=design audience=eng,vis depth=detail caption="Stress: 8 lanes, long labels"}\n\`\`\`sequence\nparticipants Browser, Edge, Gateway, Auth, Cache, Orders, Billing, Ledger\nBrowser->>Edge: ${long}\nEdge->>Gateway: forward\nGateway->>Auth: ${long}\nAuth-->>Gateway: ok\nGateway->>Orders: create order\nNote over Orders,Billing: Orders waits for Billing to confirm "hold" & release\nOrders->>Billing: hold funds\nBilling->>Ledger: write a pending entry\nLedger-->>Billing: id\nBilling-->>Orders: held\nOrders->>Cache: warm\nOrders-->>Gateway: 201\nGateway-->>Edge: 201\nEdge-->>Browser: ${long}\nlink Ledger c-visibility\n\`\`\`\n:::\n`;
  const src = readFileSync(root + "/examples/doctopus-research.md", "utf8");
  writeFileSync(dir + "/doc.md", src.replace(/\n:::claim\{id=c-lens /, stress + "\n:::claim{id=c-lens "));
  const server = await startServer({ file: dir + "/doc.md", port: 4798, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  mkdirSync(out, { recursive: true });
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  const openRec = async (page, id) => {
    const rec = page.locator(`details[data-record-id="${id}"]`);
    if (!(await rec.evaluate(e => e.open))) await rec.locator(":scope > summary").click();
    await rec.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    return rec;
  };
  const load = async (page) => { await page.goto("http://127.0.0.1:4798/#lens=eng"); await page.waitForTimeout(600); };
  const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  for (const [w, h] of [[390, 900], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    console.log(w, scheme);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|violates the following Content Security Policy/.test(m.text()) && errs.push(m.text()));
    await load(page);

    // ---- sequence
    const rec = await openRec(page, "s-ask");
    const sq = rec.locator(".sq");
    await openRec(page, "s-stress");
    const markers = await page.locator("marker[id^=sq-arrow]").evaluateAll(ms => ms.map(m => m.id));
    check("each sequence has a unique arrow marker " + JSON.stringify(markers), markers.length >= 2 && new Set(markers).size === markers.length);
    const arrowOk = await sq.locator(".sq-msg line").first().evaluate(p => { const m = /url\(#([^)]+)\)/.exec(p.getAttribute("marker-end")); const el = m && document.getElementById(m[1]); return !!el && el.closest("svg") === p.closest("svg"); });
    check("arrowheads resolve inside their own SVG", arrowOk);
    check("6 messages, 4 participants, 1 note", (await sq.locator(".sq-msg").count()) === 6 && (await sq.locator(".sq-part").count()) === 4 && (await sq.locator(".sq-note").count()) === 1);
    // Under 480px the record shows its step list instead of the drawing (data-narrow-list), so the drawing checks do not apply.
    const drawn = await sq.isVisible();
    if (!drawn) check("narrow: the step list is open in place of the drawing", w < 480 && (await rec.locator(".hops li").count()) === 7 && await rec.locator(".hops li").first().isVisible());
    if (drawn) {
      const vb0 = await sq.locator("svg").getAttribute("viewBox");
      const svgW = await sq.locator("svg").evaluate(e => e.getBoundingClientRect().width);
      const dW = +(await sq.getAttribute("data-w"));
      check("start scale readable (>=0.85 px per unit)", +vb0.split(" ")[2] <= svgW / 0.85 + 1);
      if (+vb0.split(" ")[2] >= dW - 1) {
        const right = await sq.locator(".sq-part").evaluateAll(ns => Math.max(...ns.map(n => n.getBoundingClientRect().right)));
        check("start view shows every lane", right <= (await sq.evaluate(e => e.getBoundingClientRect().right)) + 1);
      } else check("narrow start holds legible scale (pan for the rest)", w < 700);
      await page.screenshot({ path: `${out}sequence-${w}-${scheme}-1-start.png` });
      await sq.locator('[data-z="fit"]').click();
      await sq.locator(".sq-msg").nth(1).click();
      check("click pins message highlight", (await sq.evaluate(e => e.classList.contains("hl"))) && (await sq.locator(".sq-msg.on").count()) === 1 && (await sq.locator(".sq-part.on").count()) === 2);
      check("pressed state set", (await sq.locator(".sq-msg.on").getAttribute("aria-pressed")) === "true");
      await page.mouse.move(0, 0);
      check("pin survives pointer leaving", (await sq.locator(".sq-msg.on").count()) === 1);
      await page.screenshot({ path: `${out}sequence-${w}-${scheme}-2-highlight.png` });
      await sq.locator(".sq-msg").nth(1).click();
      check("second click clears", !(await sq.evaluate(e => e.classList.contains("hl"))));
      await sq.locator(".sq-msg").nth(2).focus(); await page.keyboard.press("Enter");
      check("Enter on a message pins it", (await sq.locator(".sq-msg.on").count()) === 1);
      await page.keyboard.press("Enter");
      const vbFit = await sq.locator("svg").getAttribute("viewBox");
      await sq.locator('[data-z="in"]').click();
      check("zoom in changes viewBox", (await sq.locator("svg").getAttribute("viewBox")) !== vbFit);
      await sq.locator('[data-z="fit"]').click();
      check("fit shows whole drawing", +(await sq.locator("svg").getAttribute("viewBox")).split(" ")[2] >= dW - 1);
      await page.screenshot({ path: `${out}sequence-${w}-${scheme}-3-fit.png` });
      await sq.locator('.sq-part[data-jump="c-visibility"]').focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
      check("linked participant Enter flashes record", (await page.locator('.rec.flash[data-record-id="c-visibility"]').count()) === 1);
    }
    if (drawn) await rec.locator(".hops-alt summary").click();
    check("list view lists 7 steps", (await rec.locator(".hops li").count()) === 7);
    await rec.locator(".hops .hop-link").first().click(); await page.waitForTimeout(300);
    check("list view link button flashes record", (await page.locator(".rec.flash").count()) >= 1);
    await rec.screenshot({ path: `${out}sequence-${w}-${scheme}-4-record.png` });
    // stress record: nothing is cut off by its own lane label wrapping
    const st = page.locator('details[data-record-id="s-stress"] .sq');
    if (drawn) {
      await st.scrollIntoViewIfNeeded();
      await st.locator('[data-z="fit"]').click();
      const overflow = await st.locator("svg").evaluate(s => { const vb = s.viewBox.baseVal; return [...s.querySelectorAll(".sq-label tspan,.sq-note tspan")].filter(t => { const b = t.getBBox(); return b.x < -1 || b.x + b.width > vb.width + 1; }).length; });
      check("stress: no label text outside the drawing", overflow === 0);
      const clip = await st.locator("svg").evaluate(s => { const a = s.getBoundingClientRect(); return [...s.querySelectorAll(".sq-label")].filter(t => { const b = t.getBoundingClientRect(); return b.left < a.left - 1 || b.right > a.right + 1; }).length; });
      check("stress: no label clipped by the box at Fit", clip === 0);
      await page.screenshot({ path: `${out}sequence-${w}-${scheme}-5-stress-fit.png` });
    }

    // ---- timeline
    const tl = await openRec(page, "tl-build");
    const dates = await tl.locator(".tl-date").evaluateAll(ns => ns.map(n => n.getAttribute("datetime")));
    check("timeline rows sorted oldest first " + JSON.stringify(dates), JSON.stringify(dates) === JSON.stringify(["2026-12-05", "2026-12-06", "2027"]));
    check("text collapsed at depth=detail", (await tl.locator(".tl-text:visible").count()) === 0 && (await tl.locator(".tl-toggle").count()) === 3);
    await page.screenshot({ path: `${out}timeline-${w}-${scheme}-1-collapsed.png` });
    await tl.locator(".tl-toggle").first().click();
    check("Details opens that row", (await tl.locator(".tl-text:visible").count()) === 1 && (await tl.locator(".tl-toggle").first().getAttribute("aria-expanded")) === "true");
    await tl.locator(".tl-toggle").nth(1).click(); await tl.locator(".tl-toggle").nth(2).click();
    await tl.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}timeline-${w}-${scheme}-2-open.png` });
    const rowsFit = await tl.locator(".tl-row").evaluateAll(ns => ns.every(n => n.getBoundingClientRect().right <= innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1));
    check("timeline rows fit the viewport", rowsFit);
    await tl.locator(".tl-toggle").first().click();
    check("toggle closes again", (await tl.locator(".tl-text:visible").count()) === 2);
    check("no horizontal scroll", await noHScroll(page));
    check("no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }

  // print: whole drawing, tools hidden, every timeline text shown
  console.log("print");
  for (const [w, h] of [[390, 900], [1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
    const page = await ctx.newPage();
    await load(page);
    const rec = await openRec(page, "s-ask");
    const tl = await openRec(page, "tl-build");
    await page.emulateMedia({ media: "print" });
    const sq = rec.locator(".sq");
    await sq.scrollIntoViewIfNeeded();
    check(`print ${w}: tools hidden`, await sq.locator(".fl-tools").isHidden());
    const r = await sq.locator("svg").evaluate(e => { const b = e.getBoundingClientRect(); const vb = e.viewBox.baseVal; return { h: b.height, vbw: vb.width, vbh: vb.height, ratio: (vb.width / vb.height) / (b.width / b.height) }; });
    const dw = +(await sq.getAttribute("data-w")), dh = +(await sq.getAttribute("data-h"));
    check(`print ${w}: whole drawing, static viewBox ${JSON.stringify(r)}`, r.h > 40 && Math.abs(r.ratio - 1) < 0.05 && r.vbw === dw && r.vbh === dh);
    check(`print ${w}: no horizontal scroll`, await noHScroll(page));
    await sq.screenshot({ path: `${out}sequence-${w}-print.png` });
    await tl.scrollIntoViewIfNeeded();
    check(`print ${w}: timeline shows all 3 row texts, toggles hidden`, (await tl.locator(".tl-text:visible").count()) === 3 && (await tl.locator(".tl-toggle:visible").count()) === 0);
    await tl.screenshot({ path: `${out}timeline-${w}-print.png` });
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
