// Render check for the Doctopus mark and wordmark. Run: npm run build && node scripts/render-check-logo.cjs
// Writes logo-<w>-<scheme>.png (the viewer bar at 390 and 1440) and logo-marks-<scheme>.png
// (favicon at 16px and 4x, header mark at 32px and 4x, on the viewer's own paper colour).
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { LOGO_DARK_CSS, DARK_OUTLINE } = await import(root + "/dist/logo.js");
  const { copyFileSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-logo-"));
  copyFileSync(root + "/examples/doctopus-research.md", dir + "/doc.md");
  const server = await startServer({ file: dir + "/doc.md", port: 4797, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let bad = 0;
  const marks = {};
  for (const [w, h] of [[390, 300], [1440, 300]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:4797/"); await page.waitForTimeout(400);
    const f = await page.evaluate(() => {
      const svg = document.querySelector(".bar .brand .mark svg"), wm = document.querySelector(".bar .brand .wm"), icon = document.querySelector('link[rel=icon]');
      const box = svg ? svg.getBoundingClientRect() : null, wb = wm ? wm.getBoundingClientRect() : null;
      return {
        mark: !!svg && box.width === 32 && box.height === 32 && Number.isInteger(box.x) && Number.isInteger(box.y),
        crisp: !!svg && svg.getAttribute("shape-rendering") === "crispEdges" && svg.getAttribute("viewBox") === "0 0 32 32",
        wordmark: !!wm && wm.textContent === "doctopus" && wb.width > 0 && wb.right <= innerWidth,
        favicon: !!icon && icon.href.startsWith("data:image/svg+xml,") && decodeURIComponent(icon.href).includes('viewBox="0 0 16 16"'),
        title: document.title.endsWith(" · Doctopus"),
        hscroll: document.documentElement.scrollWidth > innerWidth,
        fo: getComputedStyle(svg.querySelector(".fo")).fill,
        icon: icon ? icon.href : "", svg: svg ? svg.outerHTML : "", paper: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color,
      };
    });
    await page.screenshot({ path: `${root}/docs/render-check/logo-${w}-${scheme}.png` });
    const ok = f.mark && f.crisp && f.wordmark && f.favicon && f.title && !f.hscroll;
    console.log(w, scheme, "mark", f.mark, "crisp", f.crisp, "wordmark", f.wordmark, "favicon", f.favicon, "title", f.title, "hscroll", f.hscroll);
    if (!ok) bad++;
    marks[scheme] = f;
    await ctx.close();
  }
  // The marks on their own, at true size and 4x, on the viewer's paper. deviceScaleFactor 1 so a pixel is a pixel.
  for (const scheme of ["light", "dark"]) {
    const f = marks[scheme];
    const ctx = await browser.newContext({ viewport: { width: 420, height: 180 }, colorScheme: scheme, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const big = f.svg.replace("<svg ", '<svg width="128" height="128" ');
    const one = f.svg.replace("<svg ", '<svg width="32" height="32" ');
    await page.setContent(`<style>${LOGO_DARK_CSS}</style><body style="margin:0;padding:24px;background:${f.paper};color:${f.ink};font:12px sans-serif;display:flex;gap:32px;align-items:flex-end">` +
      `<figure style="margin:0"><img id="f16" src="${f.icon}" width="16" height="16" style="display:block"><figcaption>favicon 16</figcaption></figure>` +
      `<figure style="margin:0"><img id="f64" src="${f.icon}" width="64" height="64" style="display:block;image-rendering:pixelated"><figcaption>favicon 4x</figcaption></figure>` +
      `<figure style="margin:0"><span class="mark">${one}</span><figcaption>header 32</figcaption></figure>` +
      `<figure style="margin:0"><span class="mark">${big}</span><figcaption>header 4x</figcaption></figure></body>`);
    await page.waitForTimeout(200);
    const loaded = await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
    const fo = await page.evaluate(() => getComputedStyle(document.querySelector(".mark .fo")).fill);
    const hex = (c) => "#" + c.match(/\d+/g).slice(0, 3).map((n) => (+n).toString(16).padStart(2, "0")).join("").toUpperCase();
    const foOk = scheme === "dark" ? hex(fo) === DARK_OUTLINE : hex(fo) === "#1D2B53";
    const headOk = scheme === "dark" ? hex(f.fo) === DARK_OUTLINE : hex(f.fo) === "#1D2B53";
    console.log("marks", scheme, "outline", hex(fo), foOk, "header outline", hex(f.fo), headOk);
    if (!foOk || !headOk) bad++;
    await page.screenshot({ path: `${root}/docs/render-check/logo-marks-${scheme}.png` });
    console.log("marks", scheme, "favicon loads", loaded);
    if (!loaded) bad++;
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
