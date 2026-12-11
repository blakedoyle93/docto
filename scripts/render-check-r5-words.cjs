// Render check for lane r5-words (review-R5.md R5-1, 4-10, 12).
// Run: npm run build, serve scratch copies (author doctopus-research 5000, reader 5001, author why-doctopus 5002, library 5003), then
// node scripts/render-check-r5-words.cjs   Shots in docs/render-check/r5-words/: 390 and 1440, light and dark.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { mkdirSync } = require("fs");
const out = process.cwd() + "/docs/render-check/r5-words/";
mkdirSync(out, { recursive: true });
const PAGES = { author: 5000, reader: 5001, why: 5002, library: 5003 };
const SHOTS = [
  // [name, page, selector or "-" for the top, open the superseded record?]
  ["top", "reader", "-"], ["top", "author", "-"], ["top", "why", "-"], ["top", "library", "-"],
  ["fold", "reader", "details.fold"],
  ["decisions", "reader", '.rec[data-dstate="superseded"]'],
  ["decisions-open", "author", '.rec[data-dstate="superseded"]', true],
  ["trail", "reader", "#trail"], ["trail", "author", "#trail"],
  ["labels", "author", '.rec[data-type="term"]'],
];
(async () => {
  const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let bad = 0;
  for (const [name, page, sel, open] of SHOTS) for (const w of [390, 1440]) for (const scheme of ["light", "dark"]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, colorScheme: scheme, hasTouch: w < 700, isMobile: w < 700 });
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto(`http://127.0.0.1:${PAGES[page]}/`); await p.waitForTimeout(800);
    if (sel !== "-") {
      const ok = await p.evaluate(([s, o]) => { const e = document.querySelector(s); if (!e) return false; if (o) e.open = true; e.scrollIntoView({ block: "center" }); return true; }, [sel, !!open]);
      if (!ok) { console.log("  FAIL no", sel, page); bad++; await ctx.close(); continue; }
      await p.waitForTimeout(400);
    }
    const tag = `${name}-${page}-${w}-${scheme}`;
    await p.screenshot({ path: out + tag + ".png" });
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(wide || errs.length ? "  FAIL" : "  ok  ", tag, wide ? "sideways scroll" : "", errs.join(" "));
    if (wide || errs.length) bad++;
    await ctx.close();
  }
  // R5-9: a 390 load at a section hash, 8s with no input: the launcher rests tucked.
  for (const page of ["why", "reader"]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
    const p = await ctx.newPage(); await p.goto(`http://127.0.0.1:${PAGES[page]}/#sec-3`); await p.waitForTimeout(8000);
    const tuck = await p.evaluate(() => document.getElementById("more").hasAttribute("data-tuck"));
    await p.screenshot({ path: out + `launcher-hash-${page}-390-dark.png` });
    console.log(tuck ? "  ok  " : "  FAIL", `launcher-hash-${page}-390-dark`, tuck ? "tucked" : "NOT tucked"); if (!tuck) bad++;
    await ctx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
