// Render check for reader slice 3b. Run: npm run build && node scripts/render-check-elements.cjs [outDir] [widths,..]
// On a copy of examples/problem-doc.md with the comment fixture from examples/fixtures/problem-doc-reviews/ in its reviews/,
// at each width, light and dark, in the Visual lens:
//   elements-playback-  the flow stepped to step 3 (one arrow lit, the rest dimmed, caption says which step)
//   elements-chart-     the chart with its note flag, the dashed comparison and the fixture's comment badge
//   elements-compose-   the comment dot pressed on another bar: the composer with the anchor chip
//   elements-thread-    the saved thread with its chip, the bar flashed by pressing the chip
// Fails on a page error, sideways scroll, a part outside the page, or a step that does not do what it says.
// Shots go to outDir (default: a temp folder). docs/render-check/ keeps eight of them, two per kind.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = process.cwd();
const outDir = process.argv[2] || path.join(os.tmpdir(), "docto-elements-shots");
const widths = (process.argv[3] || "390,1440").split(",").map(Number);
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docto-el-"));
  fs.copyFileSync(root + "/examples/problem-doc.md", dir + "/problem-doc.md");
  fs.cpSync(root + "/examples/assets", dir + "/assets", { recursive: true });
  const fixtures = root + "/examples/fixtures/problem-doc-reviews";
  const seed = () => {
    fs.rmSync(dir + "/reviews", { recursive: true, force: true });
    fs.mkdirSync(dir + "/reviews");
    for (const f of fs.readdirSync(fixtures)) fs.copyFileSync(path.join(fixtures, f), path.join(dir, "reviews", f));
  };
  const { startServer } = await import(root + "/dist/server.js");
  const port = 4871;
  const server = await startServer({ file: dir + "/problem-doc.md", port, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });

  for (const w of widths) for (const scheme of ["light", "dark"]) {
    seed();
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme });
    // A reader gives a name once before the first comment; here it is already remembered.
    await ctx.addInitScript(() => { try { localStorage.setItem("docto-name", "Mara"); } catch (e) {} });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => m.type() === "error" && !/404|Failed to load resource/.test(m.text()) && errs.push(m.text()));
    const tag = `${w}-${scheme}`;
    const shot = (name) => page.screenshot({ path: `${outDir}/elements-${name}-${tag}.png` });
    const go = async (id) => {
      await page.evaluate((id) => { document.querySelector(`#doc [data-record-id="${id}"]`).scrollIntoView({ block: "start" }); scrollBy(0, -84); }, id);
      await page.waitForTimeout(250);
    };
    await page.goto(`http://127.0.0.1:${port}/#lens=vis`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(500);

    // 1. Playback, mid-run.
    await go("f-checkout");
    const flow = page.locator('#doc [data-record-id="f-checkout"]');
    for (let i = 0; i < 3; i++) await flow.locator(".pb-next").click();
    await page.waitForTimeout(500);
    const pb = await flow.evaluate((rec) => {
      const svg = rec.querySelector(".fl-svg").getBoundingClientRect();
      const now = [...rec.querySelectorAll(".fl-edge.pb-now")];
      const r = now[0] ? now[0].querySelector("path:not(.fl-ehit)").getBoundingClientRect() : null;
      return {
        cap: rec.querySelector(".pb-cap").textContent.replace(/\s+/g, " ").trim(),
        now: now.length, seen: rec.querySelectorAll(".pb-seen").length, icons: rec.querySelectorAll(".fl-ico").length,
        // The lit arrow has been panned into the frame.
        inFrame: r ? r.right > svg.left && r.left < svg.right && r.bottom > svg.top && r.top < svg.bottom : false,
        label: parseFloat(getComputedStyle(rec.querySelector(".fl-node text")).fontSize) * (svg.width / rec.querySelector(".fl-svg").viewBox.baseVal.width),
        dots: rec.querySelectorAll(".pb-dot").length,
      };
    });
    if (!/^Step 3 of \d+/i.test(pb.cap)) bad(tag, "playback caption", JSON.stringify(pb.cap));
    if (pb.now !== 1 || !pb.inFrame) bad(tag, "playback: lit arrows", pb.now, "in frame", pb.inFrame);
    if (pb.icons !== 5) bad(tag, "kind icons", pb.icons);
    // A phone holds a legible scale and pans; a wide frame fits the whole drawing.
    if (pb.label < (w < 700 ? 10 : 7.5)) bad(tag, "flow labels are", pb.label.toFixed(1), "px");
    await shot("playback");

    // 2. The chart: note flag, comparison, the fixture's badge.
    await go("ch-weeks");
    const chart = page.locator('#doc [data-record-id="ch-weeks"]');
    const ch = await chart.evaluate((rec) => {
      const plot = rec.querySelector(".chp-plot").getBoundingClientRect();
      const off = [...rec.querySelectorAll(".chp-bar,.chp-cmp,.chp-flag,.chp-v,.chp-x span,.ch-key li,.ch-notes li,.el-n")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).length;
      const flag = rec.querySelector(".chp-flag").getBoundingClientRect(), bar = rec.querySelector('[data-el="4 Nov"] .chp-bar').getBoundingClientRect();
      const cut = [...rec.querySelectorAll(".chp-x span")].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent);
      return {
        cols: rec.querySelectorAll(".chp-col").length, cmp: rec.querySelectorAll(".chp-cmp").length, flags: rec.querySelectorAll(".chp-flag").length,
        key: [...rec.querySelectorAll(".ch-key li")].map((l) => l.textContent), notes: rec.querySelectorAll(".ch-notes li").length,
        badge: [...rec.querySelectorAll(".el-n")].map((b) => b.closest("[data-el]").getAttribute("data-el") + "=" + b.textContent),
        flagAbove: flag.bottom <= bar.top + 1 && flag.top >= plot.top - 1, off, cut, plotW: plot.width,
        chips: [...rec.querySelectorAll(".query .q-el")].map((c) => c.textContent),
      };
    });
    if (ch.cols !== 8 || ch.cmp !== 8 || ch.flags !== 1 || ch.notes !== 1) bad(tag, "chart parts", JSON.stringify(ch));
    if (ch.key.length !== 2) bad(tag, "legend", JSON.stringify(ch.key));
    if (ch.badge.join() !== "4 Nov=1") bad(tag, "fixture badge", JSON.stringify(ch.badge));
    if (ch.chips.length !== 1 || !/4 Nov/.test(ch.chips[0])) bad(tag, "fixture thread chip", JSON.stringify(ch.chips));
    if (!ch.flagAbove) bad(tag, "the note flag is not above its bar, inside the plot");
    if (ch.off) bad(tag, "chart parts off the page:", ch.off);
    if (ch.cut.length) bad(tag, "x labels cut:", JSON.stringify(ch.cut));
    await shot("chart");

    // 3. Comment on another bar: dot, composer with the chip, the saved thread, the flash.
    const bar = chart.locator('[data-el="18 Nov"]');
    if (w >= 700) await bar.hover(); else await bar.focus();
    await page.waitForTimeout(200);
    const dot = page.locator(".el-dot");
    if (!(await dot.isVisible())) bad(tag, "no comment dot on the bar");
    const tip = await bar.locator(".chp-tip").evaluate((t) => ({ shown: getComputedStyle(t).display !== "none", text: t.textContent, off: t.getBoundingClientRect().right > innerWidth + 1 || t.getBoundingClientRect().left < -1 }));
    if (!tip.shown || !/41 paid orders/.test(tip.text) || !/Refund tickets that week: 5/.test(tip.text) || tip.off) bad(tag, "tooltip", JSON.stringify(tip));
    await dot.click();
    await page.waitForTimeout(150);
    const chip = (await page.locator("#ask-chip").innerText()).trim();
    if (!/^Bar · 18 Nov: 41 /.test(chip)) bad(tag, "composer chip", JSON.stringify(chip));
    await page.fill("#ask-text", "Peak week. Was this the week the big hall opened?");
    const popBox = await page.locator("#ask-pop").boundingBox();
    if (!popBox || popBox.x < 0 || popBox.x + popBox.width > w + 1) bad(tag, "composer off the page", JSON.stringify(popBox));
    await shot("compose");
    await page.locator("#ask-more .go").click();
    await page.waitForFunction(() => document.querySelectorAll('#doc [data-record-id="ch-weeks"] .query').length === 2, null, { timeout: 5000 }).catch(() => bad(tag, "the comment was not saved"));
    const saved = fs.readdirSync(dir + "/reviews").map((f) => JSON.parse(fs.readFileSync(path.join(dir, "reviews", f), "utf8"))).filter((r) => r.anchor.element === "18 Nov");
    if (saved.length !== 1 || saved[0].kind !== "comment" || saved[0].anchor.recordId !== "ch-weeks") bad(tag, "reviews/ holds", JSON.stringify(saved.map((r) => r.anchor)));
    const threadChip = chart.locator(".query button.q-el", { hasText: "18 Nov" });
    await threadChip.scrollIntoViewIfNeeded();
    await threadChip.click();
    await page.waitForTimeout(w >= 700 ? 700 : 900);
    const after = await chart.evaluate((rec) => {
      const el = rec.querySelector('[data-el="18 Nov"]'), r = el.getBoundingClientRect();
      return { flash: el.classList.contains("el-flash"), seen: r.top >= 0 && r.bottom <= innerHeight, badges: [...rec.querySelectorAll(".el-n")].map((b) => b.textContent).join() };
    });
    if (!after.flash || !after.seen) bad(tag, "the chip did not scroll to and flash the bar", JSON.stringify(after));
    if (after.badges !== "1,1") bad(tag, "badges after saving", after.badges);
    await shot("thread");

    // Reload: the thread and badge come back from reviews/.
    await page.reload();
    await page.waitForTimeout(600);
    const back = await page.evaluate(() => ({ cards: document.querySelectorAll('#doc [data-record-id="ch-weeks"] .query .q-el').length, badges: document.querySelectorAll('#doc [data-record-id="ch-weeks"] .el-n').length, hscroll: document.documentElement.scrollWidth > innerWidth }));
    if (back.cards !== 2 || back.badges !== 2) bad(tag, "after reload", JSON.stringify(back));
    if (back.hscroll) bad(tag, "horizontal scroll");
    if (errs.length) bad(tag, "page errors", JSON.stringify(errs));
    console.log(tag, "| playback:", pb.cap, "| chart: cols", ch.cols, "badge", ch.badge.join(), "| saved", saved.length, "| reload cards", back.cards, "errors", errs.length);
    await ctx.close();
  }
  await browser.close();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed ? `${failed} FAILED` : "OK", "shots in", outDir);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
