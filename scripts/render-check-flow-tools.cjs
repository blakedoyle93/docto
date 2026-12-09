// Render check: a flow drawing's zoom tools (-, scale, +) never cover a box. Each flow is hovered at 1440 and 390,
// in Fit and Actual size where it has both, and the tools' rect is checked against every box (in a scrolling strip,
// against every box's height band: the strip scrolls each box under the sticky tools in turn).
// Run: npm run build && node scripts/render-check-flow-tools.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, cpSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-flowtools-"));
  cpSync(root + "/examples/reap-mock", dir, { recursive: true });
  const nine = `\n:::flow{id=f-nine section=journey audience=po,eng,vis depth=detail caption="Nine steps left to right"}\n\`\`\`flow\nflowchart LR\n  A[Open] --> B[Search] --> C[Pick] --> D[Form] --> E[Send] --> F[Accept] --> G[Deposit] --> H[Paid] --> I[Booked]\n\`\`\`\n:::\n`;
  const six = `\n:::flow{id=f-six section=journey audience=po,eng,vis depth=detail caption="Six steps left to right"}\n\`\`\`flow\nflowchart LR\n  A[Open] --> B[Search] --> C[Pick] --> D[Form] --> E[Send] --> F[Paid]\n\`\`\`\n:::\n`;
  const src = readFileSync(dir + "/doc.md", "utf8");
  writeFileSync(dir + "/doc.md", src.replace(/\n:::mock\{id=m-path/, nine + six + "\n:::mock{id=m-path"));
  const port = 4890;
  const server = await startServer({ file: dir + "/doc.md", port });
  // The record graph (a flow that is not a record) shows in the author's view of a doc with linked records.
  const gdir = mkdtempSync(join(tmpdir(), "docto-flowtools-g-"));
  cpSync(root + "/examples/doctopus-research.md", gdir + "/doc.md");
  const gserver = await startServer({ file: gdir + "/doc.md", port: port + 1, author: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/flow-tools/";
  mkdirSync(out, { recursive: true });
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  const corners = [];
  // Where the tools sit and whether any box is under them.
  const probe = (fl) => fl.evaluate(f => {
    const strip = f.classList.contains("fl-scroll");
    let l = 1 / 0, t = 1 / 0, r = -1 / 0, b = -1 / 0;
    f.querySelectorAll(".fl-tools button").forEach(x => { const q = x.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); });
    const hits = [...f.querySelectorAll(".fl-node")].map(n => [n.dataset.id, n.getBoundingClientRect()]).filter(([, q]) => q.width && q.height && (strip || (q.left < r && q.right > l)) && q.top < b && q.bottom > t).map(([id]) => id);
    const fr = f.getBoundingClientRect();
    const corner = f.classList.contains("fl-band") ? "top band" : f.classList.contains("fl-tb") ? "bottom right" : "top right";
    return { corner, strip, hits, shown: getComputedStyle(f.querySelector(".fl-tools")).opacity, btn: f.querySelector('[data-z="reset"]').textContent, inFrame: t >= fr.top && b <= fr.bottom && r <= fr.right + 0.5 };
  });
  const look = async (page, fl, shotEl, name, w) => {
    await fl.hover({ position: { x: 4, y: 4 } }); await page.waitForTimeout(200);
    const p = await probe(fl);
    console.log("   ", name, JSON.stringify(p));
    check(`${name} ${w}: tools shown on hover`, p.shown === "1");
    check(`${name} ${w}: tools inside the frame`, p.inFrame);
    check(`${name} ${w} [${p.btn}]: tools cover no box (${p.corner}${p.strip ? ", strip" : ""}) ${JSON.stringify(p.hits)}`, p.hits.length === 0);
    corners.push(`${name} ${w}${p.btn === "Actual size" ? " Fit" : p.btn === "Fit" ? " Actual size" : ""}: ${p.corner}${p.strip ? " (strip)" : ""}`);
    await shotEl.screenshot({ path: `${out}${name}-${w}${p.btn === "Actual size" ? "-fit" : p.btn === "Fit" ? "-actual" : ""}.png` });
  };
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
      const wide = rec.locator(".fl:not(.fl-phone)").first();
      const fl = (await wide.isVisible()) ? wide : rec.locator(".fl.fl-phone").first();
      await look(page, fl, rec, id, w);
      const btn = await fl.locator('[data-z="reset"]').textContent();
      if (btn === "Actual size" || btn === "Fit") {
        await fl.locator('[data-z="reset"]').click(); await page.waitForTimeout(250);
        await look(page, fl, rec, id, w);
        await fl.locator('[data-z="reset"]').click(); await page.waitForTimeout(250);
        await look(page, fl, rec, id, w);
      }
    }
    // A mock's trace panel: open each trace the page holds by the message a press in the mock sends.
    const traces = await page.evaluate(() => [...document.querySelectorAll("figure.mock template[data-trace]")].map(t => t.dataset.trace));
    check(`${w}: page has a mock trace to open (${traces.length})`, traces.length > 0);
    for (const tid of traces.slice(0, 2)) {
      await page.evaluate((tid) => { const t = document.querySelector(`figure.mock template[data-trace="${CSS.escape(tid)}"]`); const fig = t.closest("figure.mock"); const d = fig.closest("details"); if (d) d.open = true; fig._mock.onMsg({ k: "sends", id: tid }); }, tid);
      await page.waitForTimeout(300);
      const panel = page.locator(".mock-trace:not([hidden])").first();
      await panel.scrollIntoViewIfNeeded();
      await look(page, panel.locator(".fl").first(), panel, "trace-" + tid.replace(/[^\w-]/g, ""), w);
    }
    // The record graph: a flow that is not a record.
    await page.goto(`http://127.0.0.1:${port + 1}/`); await page.waitForTimeout(700);
    const gp = page.locator(".graph-panel");
    if (await gp.count()) {
      await gp.evaluate(e => { e.open = true; });
      await page.waitForTimeout(400); await gp.scrollIntoViewIfNeeded();
      await look(page, gp.locator(".fl").first(), gp, "graph", w);
    } else check(`${w}: record graph panel on the page`, false);
    check(`${w}: console clean ${JSON.stringify(errs)}`, errs.length === 0);
    await ctx.close();
  }
  await browser.close(); server.close(); gserver.close();
  console.log("corners:\n  " + corners.join("\n  "));
  console.log(bad ? `${bad} FAILED` : "all ok");
  process.exit(bad ? 1 : 0);
})();
