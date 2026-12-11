// Render check for lane r4-reading (review-R4.md R4-11, R4-12, sequence fold, reader selection row).
// Run: npm run build && node scripts/render-check-r4-reading.cjs <item> [item...]   (servers: author 4980, reader 4981 on scratch copies)
// Each item walks 390 and 1440, light and dark, author and reader. Shots in docs/render-check/r4-reading/.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { mkdirSync } = require("fs");
const out = process.cwd() + "/docs/render-check/r4-reading/";
mkdirSync(out, { recursive: true });
const A = +(process.env.A || 4980), R = +(process.env.R || 4981);
const VIEWS = [[390, 844], [1440, 900]];
const ITEMS = {
  // R4-11: the label row of a labelled record (risk), at rest and on hover at 1440.
  label: { sel: '.rec[data-type="risk"]', hover: true },
  // R4-12: Play on the Steps row of a drawing.
  play: { sel: ".flowrec>.pb-list", click: ".flowrec>.pb-list .pb-play" },
  // Sequence step list folded.
  seq: { sel: '.seqrec>.pb-list', click: '.seqrec>.pb-list .pb-fold>summary' },
  // Tracking leftovers: the timeline date.
  tl: { sel: '.tl-date' },
  // Reader selection row.
  select: { sel: ".rec.type-claim .body p", select: true },
};
(async () => {
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let bad = 0;
  for (const name of process.argv.slice(2)) {
    const it = ITEMS[name];
    for (const [w, h] of VIEWS) for (const scheme of ["light", "dark"]) for (const [who, port] of [["author", A], ["reader", R]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: w < 700, isMobile: w < 700 });
      const p = await ctx.newPage();
      const errs = [];
      p.on("pageerror", (e) => errs.push(String(e)));
      await p.goto(`http://127.0.0.1:${port}/`); await p.waitForTimeout(700);
      const ok = await p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.scrollIntoView({ block: "center" }); return true; }, it.sel);
      if (!ok) { console.log("  FAIL", name, who, w, scheme, "no", it.sel); bad++; await ctx.close(); continue; }
      await p.waitForTimeout(300);
      if (it.select) {
        await p.evaluate((s) => { const e = document.querySelector(s); const r = document.createRange(); const t = e.firstChild; r.setStart(t, 0); r.setEnd(t, Math.min(40, t.length)); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); document.dispatchEvent(new Event("selectionchange")); e.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); }, it.sel);
        await p.waitForTimeout(500);
      }
      const tag = `${name}-${who}-${w}-${scheme}`;
      await p.screenshot({ path: out + tag + ".png" });
      if (it.click) { await p.click(it.click); await p.waitForTimeout(2000); await p.screenshot({ path: out + tag + "-pressed.png" }); }
      if (it.hover && w >= 1000) { await p.hover(it.sel); await p.waitForTimeout(200); await p.screenshot({ path: out + tag + "-hover.png" }); }
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      console.log(wide || errs.length ? "  FAIL" : "  ok  ", tag, wide ? "sideways scroll" : "", errs.join(" "));
      if (wide || errs.length) bad++;
      await ctx.close();
    }
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
