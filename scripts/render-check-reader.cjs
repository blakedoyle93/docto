// Reader view render check (slice 3a). Run: npm run build && node scripts/render-check-reader.cjs [outDir] [widths,..]
// For examples/problem-doc.md at each width, light and dark, in the PO, Engineer and Visual lenses, at Summary, Detail and All:
// reader-<lens>-<level>-<w>-<scheme>.png (full page), plus reader-teaser-, reader-contra-, reader-jump- and reader-evidence- shots.
// Checks the read line (one line, right wording, 5 min or less at PO Summary), the teaser, the confidence rings,
// the Contradictions panel and reveal-on-jump, the evidence and "N more" counts. Fails on cropped text, sideways scroll or a page error.
// examples/decision-trail.md is walked too for an open conflict whose two sides the depth hides.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs");
const root = process.cwd();
const outDir = process.argv[2] || "/tmp/sd-shots";
const widths = (process.argv[3] || "390,1440").split(",").map(Number);
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };
const READER = ".slugline,.contra,.doc-meta,#doc .tz,#doc .conf,#doc .ev-chip,#doc .sec-more,#doc .cx-foot";
// Anything in the reader parts that is wider than its box or pokes out of the page. The teaser line is cut on purpose.
const cropped = (sel) => {
  const out = [];
  document.querySelectorAll(sel).forEach(root => [root, ...root.querySelectorAll("*")].forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest("[hidden],.vh")) return;
    if (r.right > innerWidth + 1 || r.left < -1) out.push("off-page " + el.className + " " + Math.round(r.right));
    const meant = el.classList.contains("tz-t") || el.classList.contains("cx-t") || el.classList.contains("src-l") || el.classList.contains("contra");
    if (!meant && getComputedStyle(el).overflow !== "visible" && el.scrollWidth > el.clientWidth + 1) out.push("clipped " + el.tagName + "." + el.className);
  }));
  return out;
};
const inView = (id) => { const el = document.querySelector('#doc [data-record-id="' + id + '"]'); if (!el) return "absent"; const r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > 60 && r.top < innerHeight ? "in" : "out h=" + Math.round(r.height) + " top=" + Math.round(r.top); };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let port = 4860;
  const open = async (page, lens) => {
    await page.goto(`http://127.0.0.1:${port}/#lens=${lens}`); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(400);
  };
  const level = async (page, lv) => { await page.locator(`.doc-depth button[data-level=${lv}]`).click(); await page.waitForTimeout(150); };
  const line = (page) => page.evaluate(() => {
    const p = document.getElementById("slugline"), vis = [...document.querySelectorAll("#readline span")].find(s => s.offsetParent);
    return { text: vis ? vis.textContent : "", h: p.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(p).lineHeight), over: p.scrollWidth > p.clientWidth + 1 };
  });

  // 1. The matrix on the problem doc.
  let server = await startServer({ file: root + "/examples/problem-doc.md", port, answerer: null });
  for (const w of widths) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
    const end = `${w}-${scheme}.png`;
    for (const lens of ["po", "eng", "vis"]) {
      await open(page, lens);
      const mins = {};
      for (const lv of ["summary", "detail", "all"]) {
        await level(page, lv);
        const tag = `${lens}-${lv}`;
        await page.screenshot({ path: `${outDir}/reader-${tag}-${end}`, fullPage: true });
        const l = await line(page);
        const want = w < 700 ? /^\d+ of \d+ blocks, ~\d+ min$/ : /^Showing \d+ of \d+ blocks, about \d+ min$/;
        if (!want.test(l.text)) bad(tag, w, scheme, "read line wording:", JSON.stringify(l.text));
        if (l.h > l.lh * 1.5 + 30 || l.over) bad(tag, w, scheme, "read line wraps or is cut", JSON.stringify(l));
        const [shown, total, min] = (l.text.match(/\d+/g) || []).map(Number);
        const dom = await page.evaluate(() => ({ total: document.querySelectorAll("#doc .rec").length, shown: [...document.querySelectorAll("#doc .rec")].filter(r => { if (r.closest("[hidden]")) return false; for (let p = r.parentElement.closest("details"); p; p = p.parentElement.closest("details")) if (!p.open) return false; return true; }).length }));
        if (shown !== dom.shown || total !== dom.total) bad(tag, w, scheme, "read line says", shown, "of", total, "the page has", dom.shown, "of", dom.total);
        mins[lv] = min;
        const s = await page.evaluate(() => ({
          teased: [...document.querySelectorAll('#doc .rec[data-tzc="1"]')].filter(r => !r.closest("[hidden]")).length,
          teasedHidden: [...document.querySelectorAll('#doc .rec[data-tzc="1"]')].filter(r => !r.closest("[hidden]") && getComputedStyle(r.querySelector(":scope > .rbody > .body")).display !== "none").length,
          foldedKind: [...document.querySelectorAll("#doc .rec[data-tzc]")].map(r => r.dataset.type).filter(t => !["claim", "evidence", "summary"].includes(t)),
          rings: document.querySelectorAll("#doc .rec[data-type=claim] > summary > .conf").length, claims: document.querySelectorAll("#doc .rec[data-type=claim]").length,
          ringText: [...document.querySelectorAll("#doc .conf")].map(c => c.title).filter(t => !/^Confidence [0-5] of 5: /.test(t)),
          tiles: document.querySelectorAll("#doc .tile .ring").length,
          chips: [...document.querySelectorAll("#doc .ev-chip")].filter(c => c.offsetParent).length, more: [...document.querySelectorAll("#doc .sec-more")].filter(c => c.offsetParent).map(c => c.textContent),
          // data-evh="dec" is a depth=detail decision behind its section's "N decisions, latest <date>. Show" line: said, not hidden behind a count.
          mustShow: [...document.querySelectorAll('#doc .rec[data-evh]:not([data-evh="dec"])')].map(r => r.dataset.type).filter(t => ["decision", "risk", "conflict", "problem"].includes(t)),
          hscroll: document.documentElement.scrollWidth > innerWidth,
        }));
        if (lv === "all" && s.teased) bad(tag, w, scheme, "teaser at All:", s.teased);
        if (s.teasedHidden) bad(tag, w, scheme, "a teased record still shows its text");
        if (s.foldedKind.length) bad(tag, w, scheme, "a teaser on", s.foldedKind.join());
        if (s.rings !== s.claims) bad(tag, w, scheme, "rings", s.rings, "claims", s.claims);
        if (s.ringText.length) bad(tag, w, scheme, "ring tooltip", JSON.stringify(s.ringText));
        if (lv !== "summary" && (s.chips || s.more.length)) bad(tag, w, scheme, "a count outside Summary");
        if (s.mustShow.length) bad(tag, w, scheme, "behind a count:", s.mustShow.join());
        if (s.hscroll) bad(tag, w, scheme, "horizontal scroll");
        const crop = await page.evaluate(cropped, READER);
        if (crop.length) bad(tag, w, scheme, "cropped", JSON.stringify(crop.slice(0, 6)));
        console.log("problem", w, scheme, tag, "|", l.text, "| teased", s.teased, "rings", s.rings, "tiles", s.tiles, "evidence chips", s.chips, "more", JSON.stringify(s.more));
      }
      if (lens === "po" && mins.summary > 5) bad("po-summary", w, scheme, "is a", mins.summary, "minute read");
      if (mins.summary > mins.all) bad(lens, w, scheme, "Summary reads longer than All");
    }
    // 2. Teaser: PO at Detail, the long evidence folds behind the figure; the button opens it in place.
    await open(page, "po"); await level(page, "detail");
    const tzId = await page.evaluate(() => { const r = document.querySelector('#doc .rec[data-tzc="1"]'); return r ? r.dataset.recordId : ""; });
    const tz = page.locator(`#doc .rec[data-record-id="${tzId || "none"}"] > .rbody > .tz .tz-btn`).first();
    if (!(await tz.count())) bad("teaser", w, scheme, "no teaser at PO Detail");
    else {
      // Evidence starts as a title row. Opened by script it keeps its teaser; opened by its title row it shows the text (checked last).
      await tz.evaluate(b => { b.closest(".rec").open = true; });
      await tz.scrollIntoViewIfNeeded();
      const label = (await tz.locator(".tz-n").innerText()).trim();
      if (!/^Show \d+ words$/.test(label)) bad("teaser", w, scheme, "label", label);
      const one = await tz.evaluate(b => { const t = b.querySelector(".tz-t"); return { h: b.getBoundingClientRect().height, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) }; });
      if (one.lines !== 1) bad("teaser", w, scheme, "teaser line is", one.lines, "lines");
      if (one.h < 44) bad("teaser", w, scheme, "button is", one.h, "px tall");
      await page.evaluate(() => scrollBy(0, -200));
      await page.screenshot({ path: `${outDir}/reader-teaser-${end}` });
      const before = (await line(page)).text;
      await tz.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(120);
      const st = await tz.evaluate(b => ({ exp: b.getAttribute("aria-expanded"), body: getComputedStyle(document.getElementById(b.getAttribute("aria-controls"))).display, label: b.querySelector(".tz-n").textContent, stored: Object.keys(localStorage).filter(k => /tz|teas/.test(k)) }));
      if (st.exp !== "true" || st.body === "none" || st.label !== "Hide text" || st.stored.length) bad("teaser", w, scheme, "did not open from the keyboard", JSON.stringify(st));
      if ((await line(page)).text === before && w >= 700) console.log("  (read line unchanged by this teaser at", w, ")");
      await page.screenshot({ path: `${outDir}/reader-teaser-open-${end}` });
      await page.keyboard.press("Enter"); await page.waitForTimeout(80);
      if ((await tz.getAttribute("aria-expanded")) !== "false") bad("teaser", w, scheme, "did not close again");
      await tz.evaluate(b => { b.closest(".rec").open = false; });
      await tz.locator("xpath=ancestor::details[1]/summary").click(); await page.waitForTimeout(120);
      const direct = await tz.evaluate(b => ({ open: b.closest(".rec").open, exp: b.getAttribute("aria-expanded") }));
      if (!direct.open || direct.exp !== "true") bad("teaser", w, scheme, "opening the title row left the teaser folded", JSON.stringify(direct));
    }
    // 3. Contradictions: the button, the panel, a row that shows both sides although Summary hides them.
    await open(page, "po"); await level(page, "summary");
    const btn = page.locator("#contra-btn");
    if ((await btn.innerText()).trim() !== "Contradictions (1 settled)") bad("contra", w, scheme, "button reads", await btn.innerText());
    await btn.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(150);
    const pan = await page.evaluate(() => { const c = document.getElementById("contra"), r = c.getBoundingClientRect(); return { hidden: c.hidden, in: r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1, focus: document.activeElement === c, chip: c.querySelector(".cx-chip").textContent, note: (c.querySelector(".cx-note") || {}).textContent || "", count: c.querySelector(".cx-count").textContent }; });
    if (pan.hidden || !pan.in || !pan.focus) bad("contra", w, scheme, "panel", JSON.stringify(pan));
    if (pan.chip !== "Explained" || !pan.note || pan.count !== "0 open of 1") bad("contra", w, scheme, "row", JSON.stringify(pan));
    await page.screenshot({ path: `${outDir}/reader-contra-${end}` });
    const crop = await page.evaluate(cropped, READER);
    if (crop.length) bad("contra", w, scheme, "cropped", JSON.stringify(crop.slice(0, 6)));
    await page.keyboard.press("Escape"); await page.waitForTimeout(80);
    if (!(await page.evaluate(() => document.getElementById("contra").hidden && document.activeElement.id === "contra-btn"))) bad("contra", w, scheme, "Escape did not close the panel and return focus");
    const wasHidden = await page.evaluate(inView, "c-support");
    await btn.click(); await page.locator("#contra .cx-go").first().click(); await page.waitForTimeout(350);
    const jump = await page.evaluate(() => ({ closed: document.getElementById("contra").hidden, flashed: [...document.querySelectorAll("#doc .rec.flash")].map(r => r.dataset.recordId), lens: document.getElementById("doc").dataset.lens, saved: localStorage.getItem("docto-depth:" + document.title.replace(/ · Doctopus$/, "")) }));
    const a = await page.evaluate(inView, "c-support"), b = await page.evaluate(inView, "i-orders");
    if (wasHidden === "in") bad("jump", w, scheme, "c-support was already on screen at Summary, the check proves nothing");
    if (!jump.closed || jump.flashed.join() !== "i-orders,c-support" || a !== "in") bad("jump", w, scheme, "row did not reveal both sides", JSON.stringify(jump), a, b);
    await page.screenshot({ path: `${outDir}/reader-jump-${end}` });
    console.log("problem", w, scheme, "| contra:", pan.count, pan.chip, "| jump: c-support was", wasHidden, "now", a, "flashed", jump.flashed.join("+"), "| errors", errs.length);
    // 4. Evidence count at Summary opens in place.
    await open(page, "po"); await level(page, "summary");
    const chip = page.locator("#doc .ev-chip:visible").first();
    if (!(await chip.count())) bad("evidence", w, scheme, "no evidence count at PO Summary");
    else {
      const label = (await chip.innerText()).trim();
      await chip.scrollIntoViewIfNeeded(); await chip.click(); await page.waitForTimeout(150);
      const ev = await chip.evaluate(c => ({ exp: c.getAttribute("aria-expanded"), shown: [...c.parentElement.querySelectorAll(":scope > .evidence > .rec")].filter(r => r.offsetParent).length, n: parseInt(c.textContent, 10) }));
      if (!/^\d+ EVIDENCE$/i.test(label) || ev.exp !== "true" || ev.shown !== ev.n) bad("evidence", w, scheme, label, JSON.stringify(ev));
      await page.evaluate(() => scrollBy(0, -160));
      await page.screenshot({ path: `${outDir}/reader-evidence-${end}` });
      const capped = await page.evaluate(() => [...document.querySelectorAll("#doc .ev-more")].filter(b => b.offsetParent).length);
      console.log("problem", w, scheme, "| evidence count:", label, "opened", ev.shown, "| Show all buttons", capped);
    }
    if (errs.length) bad("problem", w, scheme, "console errors", JSON.stringify(errs));
    await ctx.close();
  }
  server.close(); port++;

  // 5. An open conflict whose two claims are depth=detail: from PO Summary the row raises that section and flashes both.
  server = await startServer({ file: root + "/examples/decision-trail.md", port, answerer: null });
  for (const w of widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e)));
    await open(page, "po"); await level(page, "summary");
    const l = await line(page);
    if (Number((l.text.match(/\d+/g) || [])[2]) > 5) bad("trail", w, "PO Summary reads", l.text);
    const before = await page.evaluate(inView, "c-hold");
    await page.locator("#contra-btn").click();
    const chip = await page.locator("#contra .cx-chip").first().innerText();
    await page.locator("#contra .cx-go").first().click(); await page.waitForTimeout(350);
    const after = await page.evaluate(inView, "c-hold");
    const st = await page.evaluate(() => ({ flashed: [...document.querySelectorAll("#doc .rec.flash")].map(r => r.dataset.recordId).join(), pressed: [...document.querySelectorAll('#doc .doc-section[data-section="problem"] .depth button[aria-pressed=true]')].map(b => b.dataset.level).join(), other: [...document.querySelectorAll('#doc .doc-section[data-section="options"] .depth button[aria-pressed=true]')].map(b => b.dataset.level).join(), hscroll: document.documentElement.scrollWidth > innerWidth }));
    if (before === "in" || after !== "in" || st.flashed !== "c-hold,c-bank" || st.pressed !== "detail" || st.other !== "summary" || st.hscroll) bad("trail", w, "reveal", before, after, JSON.stringify(st));
    await page.screenshot({ path: `${outDir}/reader-trail-jump-${w}-light.png` });
    // A Connections link to a record the depth hides reveals it too.
    await open(page, "po"); await level(page, "summary");
    const hop = await page.evaluate(() => { const a = [...document.querySelectorAll("#doc .conns a[data-jump], #trail a[data-jump]")].find(x => { const r = document.querySelector('#doc [data-record-id="' + x.dataset.jump + '"]'); return r && r.closest("[hidden]"); }); if (!a) return null; a.closest("details") && (a.closest("details").open = true); a.click(); return a.dataset.jump; });
    await page.waitForTimeout(300);
    const hopNow = hop ? await page.evaluate(inView, hop) : "none";
    if (hop && hopNow !== "in") bad("trail", w, "a hop to hidden record", hop, "left it", hopNow);
    console.log("trail", w, "|", l.text, "| conflict chip:", chip, "| c-hold was", before, "now", after, "flashed", st.flashed, "section level", st.pressed, "| hop to", hop, hopNow, "| errors", errs.length);
    if (errs.length) bad("trail", w, "page errors", JSON.stringify(errs));
    await ctx.close();
  }
  server.close();
  await browser.close();
  if (failed) { console.log(failed + " check(s) failed"); process.exit(1); }
  console.log("reader render check: all passed");
})().catch(e => { console.error(e); process.exit(1); });
