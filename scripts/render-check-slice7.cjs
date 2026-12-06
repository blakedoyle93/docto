// Slice 7 render check. Run: npm run build && node scripts/render-check-slice7.cjs [outDir]
// The calm default view and the author view of examples/problem-doc.md at 390 and 1440, light:
// slice7-default-<w>.png, slice7-default-menu-<w>.png (the View menu open), slice7-author-<w>.png.
// Fails on a page error, sideways scroll, or anything the calm view should not draw.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs");
const root = process.cwd();
const outDir = process.argv[2] || root + "/docs/render-check";
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let port = 4880;
  for (const author of [false, true]) {
    const server = await startServer({ file: root + "/examples/problem-doc.md", port: port++, answerer: null, author });
    const p = server.address().port;
    for (const w of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: "light", reducedMotion: "reduce" })).newPage();
      const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
      await page.goto(`http://127.0.0.1:${p}/${author ? "" : ""}`);
      await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(500);
      const tag = author ? "author" : "default";
      await page.screenshot({ path: `${outDir}/slice7-${tag}-${w}.png`, fullPage: true });
      const o = await page.evaluate(() => ({
        over: document.documentElement.scrollWidth > innerWidth + 1,
        pend: document.querySelectorAll(".rec>summary .status").length, conf: document.querySelectorAll(".conf").length,
        graph: document.querySelectorAll(".graph-panel").length, why: !!document.getElementById("why-btn"), ask: document.querySelectorAll(".ask-rec").length,
        view: !!document.getElementById("view"), lensBar: [...document.querySelectorAll("fieldset.lens")].some((f) => f.offsetParent && !f.closest("#view")),
      }));
      if (o.over) bad(tag, w, "sideways scroll");
      if (!author && (o.pend || o.conf || o.graph || o.why || o.ask || !o.view)) bad(tag, w, "calm view draws author parts", JSON.stringify(o));
      if (author && (!o.pend && !o.ask)) bad(tag, w, "author view lost its parts", JSON.stringify(o));
      if (!author) {
        await page.locator("#view > summary").click(); await page.waitForTimeout(150);
        await page.screenshot({ path: `${outDir}/slice7-default-menu-${w}.png` });
        await page.locator('#view .doc-depth button[data-level="summary"]').click();
        await page.locator('#view input[value="eng"] + label').click(); await page.waitForTimeout(300);
        if (!(await page.evaluate(() => document.getElementById("doc").dataset.lens === "eng"))) bad(w, "View menu did not switch the lens");
      }
      if (errs.length) bad(tag, w, "page errors", errs.join(" | "));
      await page.context().close();
    }
    server.close();
  }
  await browser.close();
  console.log(failed ? `${failed} failure(s)` : "slice 7 render check: ok");
  process.exit(failed ? 1 : 0);
})();
