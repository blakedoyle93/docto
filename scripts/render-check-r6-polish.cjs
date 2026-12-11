// Render check for lane r6-polish (review-R6.md R6-1 to R6-9).
// Run: npm run build, serve scratch copies (author doctopus-research 5010, reader 5011, author why-doctopus 5012, library of the examples 5013), then
// node scripts/render-check-r6-polish.cjs   Shots in docs/render-check/r6-polish/: 390 and 1440, light and dark.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { mkdirSync } = require("fs");
const out = process.cwd() + "/docs/render-check/r6-polish/";
mkdirSync(out, { recursive: true });
const PAGES = { author: 5010, reader: 5011, why: 5012, library: 5013 };
const SHOTS = [
  // [name, page, selector or "-" for the top, action: "menu" opens the Menu and Share]
  ["top", "library", "-"], ["top", "author", "-"], ["top", "reader", "-"],
  ["mock", "why", ".mock"],                                       // R6-8
  ["related", "author", ".rec[data-type=sequence] .rel.rel-2"],   // R6-1
  ["related-rail", "author", ".rail>.rel.rel-2"],                 // R6-1
  ["launcher", "reader", ".rec[data-type=decision]"],             // R6-9
  ["costs", "author", "#rec-ch-cost"], ["costs", "reader", "#rec-ch-cost"], // R6-2, R6-6
  ["menu", "author", "-", "menu"],                                // R6-3
  ["trail", "author", ".qlog"],                                   // R6-3, R6-4
  ["timeline", "author", ".tlrec"], ["timeline", "reader", ".tlrec"], // R6-4, R6-5
];
(async () => {
  const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let bad = 0;
  for (const [name, page, sel, act] of SHOTS) for (const w of [390, 1440]) for (const scheme of ["light", "dark"]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, colorScheme: scheme, hasTouch: w < 700, isMobile: w < 700 });
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto(`http://127.0.0.1:${PAGES[page]}/`); await p.waitForTimeout(900);
    if (sel !== "-") {
      const ok = await p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.scrollIntoView({ block: "center" }); return true; }, sel);
      if (!ok) { console.log("  FAIL no", sel, page, w); bad++; await ctx.close(); continue; }
      await p.waitForTimeout(500);
    }
    if (act === "menu") { await p.click("#more-btn"); await p.waitForTimeout(300); await p.click("#share-btn"); await p.waitForTimeout(300); }
    const tag = `${name}-${page}-${w}-${scheme}`;
    await p.screenshot({ path: out + tag + ".png" });
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(wide || errs.length ? "  FAIL" : "  ok  ", tag, wide ? "sideways scroll" : "", errs.join(" "));
    if (wide || errs.length) bad++;
    await ctx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
