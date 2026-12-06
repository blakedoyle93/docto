// Problem, impact, options, figure and ticket-ref render check. Run: npm run build && node scripts/render-check-records.cjs [outDir] [widths,..]
// For examples/problem-doc.md at each width, light and dark, in the PO, Engineer and Visual lenses, at Summary, Detail and All:
// records-<lens>-<level>-<w>-<scheme>.png (full page). Then the author toolbar on a throwaway copy: text edit and delete as dry runs.
// Prints layout facts and fails on cropped text, horizontal scroll, a missing image or a dead hotspot.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = process.cwd();
const outDir = process.argv[2] || "/tmp/sd-shots";
const widths = (process.argv[3] || "390,1440").split(",").map(Number);
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };
const BOXES = "#doc .pq,#doc .tiles,#doc .opts-wrap,#doc .fig,#doc .refs";
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let port = 4860;
  // Anything inside a new record that is wider than its box, or pokes out of the page.
  const cropped = (s) => {
    const out = [];
    document.querySelectorAll(s).forEach(root => [root, ...root.querySelectorAll("*")].forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest("[hidden],.vh")) return;
      if (r.right > innerWidth + 1 || r.left < -1) out.push("off-page " + el.tagName + "." + el.className + " " + Math.round(r.right));
      const cs = getComputedStyle(el);
      if (cs.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1) out.push("clipped " + el.tagName + "." + el.className);
    }));
    return out;
  };
  const server = await startServer({ file: root + "/examples/problem-doc.md", port, answerer: null });
  for (const w of widths) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource/.test(m.text()) && errs.push(m.text()));
    for (const lens of ["po", "eng", "vis"]) {
      await page.goto(`http://127.0.0.1:${port}/#lens=${lens}`); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(350);
      for (const level of ["summary", "detail", "all"]) {
        const tag = `${lens}-${level}`, end = `${w}-${scheme}.png`;
        await page.locator(`.doc-depth button[data-level="${level}"]`).click(); await page.waitForTimeout(150);
        await page.screenshot({ path: `${outDir}/records-${tag}-${end}`, fullPage: true });
        const facts = await page.evaluate(() => {
          const vis = (s) => [...document.querySelectorAll(s)].filter(e => e.offsetParent !== null);
          const tiles = vis("#doc .tiles > .rec");
          const row = vis("#doc .tiles")[0];
          const img = vis("#doc .fig-img img")[0];
          return {
            problem: vis("#doc .pq").length, questions: vis("#doc .pq-q").length, tiles: tiles.length,
            tileCols: row ? getComputedStyle(row).gridTemplateColumns.split(" ").length : 0,
            tileHeights: [...new Set(tiles.map(t => Math.round(t.getBoundingClientRect().height)))].join("/"),
            optRows: vis("#doc .opts tbody tr").length, chosen: vis("#doc .opt-on .opt-chosen").map(e => e.textContent).join(), optLinks: vis("#doc a.opt-t").length,
            img: img ? `${Math.round(img.getBoundingClientRect().width)}x${Math.round(img.getBoundingClientRect().height)} natural ${img.naturalWidth}` : "none",
            dots: vis("#doc .hs").length, ticket: vis("#doc .ref-ticket").map(e => e.innerText.replace(/\s+/g, " ")).join(" | "),
            missing: vis("#doc .fig-missing").length, hscroll: document.documentElement.scrollWidth > innerWidth,
          };
        });
        if (facts.hscroll) bad(tag, w, scheme, "horizontal scroll");
        if (facts.missing) bad(tag, w, scheme, "an image was not embedded");
        if (facts.problem !== 1) bad(tag, w, scheme, "problem cards:", facts.problem);
        if (facts.tiles !== 3) bad(tag, w, scheme, "tiles shown:", facts.tiles);
        if (facts.optRows !== 3 || facts.chosen !== "Proposed") bad(tag, w, scheme, "options table:", facts.optRows, facts.chosen);
        if (level !== "summary" && (facts.dots !== 2 || !/^160x160 natural 2$/.test(facts.img))) bad(tag, w, scheme, "figure:", facts.img, "dots", facts.dots);
        if (!/Linear ENG-412 In progress/i.test(facts.ticket)) bad(tag, w, scheme, "ticket chip:", facts.ticket);
        const crop = await page.evaluate(cropped, BOXES);
        if (crop.length) bad(tag, w, scheme, "cropped", JSON.stringify(crop.slice(0, 6)));
        // Hotspot dots sit inside the image and stay tappable.
        if (facts.dots) {
          const dots = await page.evaluate(() => { const b = document.querySelector("#doc .fig-img").getBoundingClientRect(); return [...document.querySelectorAll("#doc .hs")].map(d => { const r = d.getBoundingClientRect(); return { w: r.width, inX: r.left + r.width / 2 >= b.left && r.left + r.width / 2 <= b.right, inY: r.top + r.height / 2 >= b.top && r.top + r.height / 2 <= b.bottom }; }); });
          if (dots.some(d => !d.inX || !d.inY || d.w < 24)) bad(tag, w, scheme, "hotspot out of the image or too small", JSON.stringify(dots));
        }
        console.log(w, scheme, lens, level, JSON.stringify(facts));
      }
      // At All: a dot opens its label, a second press closes it; an option row jumps to its decision.
      const dot = page.locator("#doc .hs").nth(1);
      await dot.scrollIntoViewIfNeeded(); await dot.click();
      const on = await page.evaluate(() => [document.querySelectorAll("#doc .hs")[1].getAttribute("aria-expanded"), document.querySelector("#doc .hs-list li.on")?.textContent]);
      if (on[0] !== "true" || !/Pay button/.test(on[1] || "")) bad(lens, w, scheme, "hotspot did not open its label", JSON.stringify(on));
      await page.locator("#doc .fig").screenshot({ path: `${outDir}/records-${lens}-figure-${w}-${scheme}.png` });
      await dot.click();
      if (await page.locator("#doc .hs-list li.on").count()) bad(lens, w, scheme, "hotspot did not close");
      await page.locator("#doc .tiles").first().screenshot({ path: `${outDir}/records-${lens}-tiles-${w}-${scheme}.png` });
      await page.locator("#doc .rec[data-type=options]").screenshot({ path: `${outDir}/records-${lens}-options-${w}-${scheme}.png` });
      await page.locator("#doc .rec[data-type=problem]").screenshot({ path: `${outDir}/records-${lens}-problem-${w}-${scheme}.png` });
      const link = page.locator('#doc a.opt-t[data-jump="d-renew"]');
      await link.scrollIntoViewIfNeeded(); await link.click(); await page.waitForTimeout(250);
      const jumped = await page.evaluate(() => { const d = document.getElementById("rec-d-renew"); const r = d.getBoundingClientRect(); return d.open && r.top >= 0 && r.top < innerHeight; });
      if (!jumped) bad(lens, w, scheme, "option row did not open its decision");
    }
    if (errs.length) bad(w, scheme, "console errors", JSON.stringify(errs));
    await ctx.close();
  }
  server.close(); port++;

  // Author mode on a throwaway copy: edit a record's text and delete one, each as a dry run with a diff, then Apply.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docto-records-"));
  fs.cpSync(root + "/examples/assets", path.join(dir, "assets"), { recursive: true });
  const copy = path.join(dir, "doc.md");
  for (const w of widths) {
    fs.copyFileSync(root + "/examples/problem-doc.md", copy);
    const srv = await startServer({ file: copy, port, answerer: null, author: true });
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e)));
    await page.goto(`http://127.0.0.1:${port}/#lens=eng`); await page.waitForTimeout(400);
    await page.locator('.doc-depth button[data-level="all"]').click();
    const open = async (id) => { const r = page.locator(`#rec-${id}`); await r.evaluate(d => { d.open = true; }); await r.scrollIntoViewIfNeeded(); await r.locator(":scope > .rbody > .rec-foot .au-btn").click(); await page.waitForTimeout(150); return r.locator(":scope > .rbody > .au-panel"); };
    // Delete a record that others point at: refused, with the dependents named.
    let panel = await open("d-renew");
    await panel.getByRole("button", { name: "Preview delete" }).click(); await page.waitForTimeout(300);
    const refused = await panel.locator(".au-err").innerText().catch(() => "");
    if (!/o-fix \(an option row opens it\)/.test(refused)) bad("author", w, "delete of a linked record was not refused with its dependents:", refused);
    await panel.screenshot({ path: `${outDir}/records-author-delete-refused-${w}.png` });
    // Edit text: diff first, then Apply.
    await page.reload(); await page.waitForTimeout(300); await page.locator('.doc-depth button[data-level="all"]').click();
    panel = await open("r-abuse");
    await panel.locator("textarea").first().fill("A renewed hold could be used to sit on seats.\n\nAllow one renewal per order.");
    await panel.getByRole("button", { name: "Preview text change" }).click(); await page.waitForTimeout(300);
    const diff = await panel.locator(".au-diff").innerText().catch(() => "");
    if (!/\+Allow one renewal per order\./.test(diff)) bad("author", w, "no text diff:", diff);
    if (/Allow one renewal per order\.\n/.test(fs.readFileSync(copy, "utf8"))) bad("author", w, "text written before Apply");
    await panel.screenshot({ path: `${outDir}/records-author-text-${w}.png` });
    await panel.getByRole("button", { name: "Apply" }).click(); await page.waitForTimeout(600);
    if (!/\nAllow one renewal per order\.\n:::/.test(fs.readFileSync(copy, "utf8"))) bad("author", w, "text not written after Apply");
    // Delete a record nothing points at.
    await page.locator('.doc-depth button[data-level="all"]').click();
    panel = await open("r-abuse");
    await panel.getByRole("button", { name: "Preview delete" }).click(); await page.waitForTimeout(300);
    if (!/-:::risk\{id=r-abuse/.test(await panel.locator(".au-diff").innerText().catch(() => ""))) bad("author", w, "no delete diff");
    await panel.getByRole("button", { name: "Apply" }).click(); await page.waitForTimeout(600);
    if (/id=r-abuse/.test(fs.readFileSync(copy, "utf8"))) bad("author", w, "record still in the file after delete");
    const crop = await page.evaluate(cropped, ".au-panel");
    if (crop.length) bad("author", w, "toolbar cropped", JSON.stringify(crop.slice(0, 6)));
    if (errs.length) bad("author", w, "page errors", JSON.stringify(errs));
    console.log("author", w, "refused:", refused.replace(/\s+/g, " ").slice(0, 120));
    await ctx.close(); srv.close(); port++;
  }
  await browser.close();
  console.log(failed ? `${failed} FAILED` : "ALL OK", "shots in", outDir);
  process.exit(failed ? 1 : 0);
})();
