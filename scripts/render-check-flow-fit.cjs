// Render check: a wide flow record opens fitted in a wide frame, Actual size and back, zoom/pan still work.
// Run: npm run build && node scripts/render-check-flow-fit.cjs [tag]   (tag names the shots, e.g. before / after)
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
const tag = process.argv[2] || "after";
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, cpSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-flowfit-"));
  cpSync(root + "/examples/reap-mock", dir, { recursive: true });
  // A second, wider flow: 9 boxes left to right (too wide even at the 0.72 floor in a 1440 frame).
  const nine = `\n:::flow{id=f-nine section=journey audience=po,eng,vis depth=detail caption="Nine steps left to right"}\n\`\`\`flow\nflowchart LR\n  A[Open] --> B[Search] --> C[Pick] --> D[Form] --> E[Send] --> F[Accept] --> G[Deposit] --> H[Paid] --> I[Booked]\n\`\`\`\n:::\n`;
  // One that fits whole when fitted at 1440 but not at the readable size: 6 boxes.
  const six = `\n:::flow{id=f-six section=journey audience=po,eng,vis depth=detail caption="Six steps left to right"}\n\`\`\`flow\nflowchart LR\n  A[Open] --> B[Search] --> C[Pick] --> D[Form] --> E[Send] --> F[Paid]\n\`\`\`\n:::\n`;
  const src = readFileSync(dir + "/doc.md", "utf8");
  writeFileSync(dir + "/doc.md", src.replace(/\n:::mock\{id=m-path/, nine + six + "\n:::mock{id=m-path"));
  const port = 4881;
  const server = await startServer({ file: dir + "/doc.md", port });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/flow-fit/";
  mkdirSync(out, { recursive: true });
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  const state = (fl) => fl.evaluate(f => { const s = f.querySelector("svg"), vb = s.getAttribute("viewBox").split(" ").map(Number), r = s.getBoundingClientRect();
    return { frame: f.clientWidth, svgW: Math.round(r.width), scroll: f.classList.contains("fl-scroll"), scrollLeft: f.scrollLeft, W: +f.dataset.w, vb, scale: +(r.width / vb[2]).toFixed(3), btn: f.querySelector('[data-z="reset"]').textContent, label: f.querySelector('[data-z="reset"]').getAttribute("aria-label") }; });
  for (const w of [1440, 390]) {
    console.log(w);
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
    await page.goto(`http://127.0.0.1:${port}/`); await page.waitForTimeout(700);
    for (const id of ["f-path", "f-nine", "f-six"]) {
      const rec = page.locator(`details[data-record-id="${id}"]`);
      if (!(await rec.evaluate(e => e.open))) await rec.locator(":scope > summary").click();
      await rec.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
      const fl = rec.locator(".fl:not(.fl-phone)").first();
      const visible = await fl.isVisible();
      const flv = visible ? fl : rec.locator(".fl.fl-phone").first();
      const s0 = await state(flv);
      console.log("   ", id, JSON.stringify(s0));
      await flv.hover({ position: { x: 4, y: 4 } });
      await rec.screenshot({ path: `${out}${tag}-${id}-${w}.png` });
      if (tag === "before") continue;
      if (w >= 600) {
        // Actual size is the readable size the record had before: 0.88 in a frame under 600px (1440 with the margin), else 0.96.
        const READ = s0.frame < 600 ? 0.88 : 0.96;
        if (s0.W * READ <= s0.frame + 1) { check(`${id} fits at the readable size: no toggle (${s0.btn})`, /%$/.test(s0.btn)); continue; }
        const fitS = Math.max(0.72, Math.min(READ, s0.frame / s0.W));
        check(`${id} opens at the fit scale ${fitS.toFixed(3)} (got ${s0.scale})`, Math.abs(s0.scale - fitS) < 0.02);
        if (s0.frame / s0.W >= 0.72) check(`${id} whole width shows, no sideways scroll`, !s0.scroll && s0.vb[0] <= 0.5 && s0.vb[2] >= s0.W - 1);
        else check(`${id} too wide at 0.72 keeps 0.72 and scrolls`, s0.scroll);
        check(`${id} button reads Actual size`, s0.btn === "Actual size");
        await flv.locator('[data-z="reset"]').click(); await page.waitForTimeout(250);
        const s1 = await state(flv);
        console.log("    actual", JSON.stringify(s1));
        check(`${id} Actual size is ${READ} and scrolls sideways (${s1.scale})`, Math.abs(s1.scale - READ) < 0.02 && s1.scroll);
        check(`${id} button now reads Fit`, s1.btn === "Fit");
        await flv.hover({ position: { x: 4, y: 4 } });
        await rec.screenshot({ path: `${out}${tag}-${id}-${w}-actual.png` });
        // Zoom in from Actual size: percent shows, reset comes back to Actual size.
        await flv.locator('[data-z="in"]').click(); await page.waitForTimeout(250);
        const s2 = await state(flv);
        check(`${id} zoom in works (${s2.btn})`, s2.vb[2] < s1.vb[2] - 1 && /%$/.test(s2.btn));
        // Drag from a spot on the drawing's background (a press on a box does not drag).
        const pt = await flv.evaluate(f => { const r = f.getBoundingClientRect(); for (let y = r.top + 50; y < r.bottom - 10; y += 7) for (let x = r.left + 100; x < r.right - 100; x += 11) { const e = document.elementFromPoint(x, y); if (e && e.closest("svg") && !e.closest(".fl-node,.fl-gtoggle,.fl-edge")) return { x, y }; } return null; });
        await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.move(pt.x - 80, pt.y, { steps: 4 }); await page.mouse.up();
        const s3 = await state(flv);
        check(`${id} drag pans`, Math.abs(s3.vb[0] - s2.vb[0]) > 5);
        await flv.locator('[data-z="reset"]').click(); await page.waitForTimeout(250);
        const s4 = await state(flv);
        check(`${id} reset goes back to Actual size`, Math.abs(s4.scale - READ) < 0.02 && s4.btn === "Fit");
        await flv.locator('[data-z="reset"]').click(); await page.waitForTimeout(250);
        const s5 = await state(flv);
        check(`${id} Fit again`, Math.abs(s5.scale - s0.scale) < 0.02 && s5.btn === "Actual size" && s5.scroll === s0.scroll);
        await flv.locator('[data-z="out"]').click(); await page.waitForTimeout(250);
        const s6 = await state(flv);
        check(`${id} zoom out from Fit works (${s6.btn})`, s6.vb[2] > s5.vb[2] + 1 && /%$/.test(s6.btn));
        await flv.locator('[data-z="reset"]').click(); await page.waitForTimeout(250);
        check(`${id} reset from zoomed Fit goes back to Fit`, (await state(flv)).btn === "Actual size");
      } else {
        check(`${id} phone shows the top-to-bottom drawing or the strip, button is a percent`, /%$/.test(s0.btn));
      }
    }
    // Non-record flows (mock trace panels) keep the percent button.
    const others = await page.locator(".fl").evaluateAll(fs => fs.filter(f => !(f.parentElement && f.parentElement.classList.contains("flowrec")) && f.getBoundingClientRect().width).map(f => f.querySelector('[data-z="reset"]').textContent));
    if (tag !== "before") check("non-record flows keep the percent " + JSON.stringify(others), others.every(t => /%$/.test(t)));
    check("console clean " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(bad ? `${bad} FAILED` : "all ok");
  process.exit(bad ? 1 : 0);
})();
