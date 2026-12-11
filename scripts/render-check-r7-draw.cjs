// Render check for lane r7-draw (drawing leftovers). Run: npm run build && node scripts/render-check-r7-draw.cjs
// Shoots every flow and diagram named in the lane brief at 390 and 1440, light and dark, on reader pages served by
// startServer (ports 5400-5402), and measures what the lane changed: no two arrow labels meet, no label sits on a
// line of its own arrow's lane, a narrow drawing's frame fits it, no sideways scroll, no page errors.
const { chromium } = require("/Users/blakedoyle/tattoo/node_modules/playwright");
const { copyFileSync, mkdtempSync, mkdirSync } = require("fs");
const { tmpdir } = require("os"); const { join } = require("path");
const root = process.cwd();
const out = root + "/docs/render-check/r7-draw/";
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
const DOCS = [
  ["everything", "examples/everything.md", 5400, ["dg-states", "f-offer"]],
  ["research", "examples/doctopus-research.md", 5401, ["d-context", "f-ask"]],
  ["why", "examples/why-doctopus.md", 5402, ["f-review"]],
];

// What the page shows of one drawing: label boxes, the frame, the drawing, the text column.
const measure = (id) => {
  const rec = document.querySelector(`[data-record-id="${id}"]`);
  const fl = [...rec.querySelectorAll(".flowrec>.fl")].find((f) => !f.hasAttribute("hidden"));
  const svg = fl.querySelector("svg");
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, s: e.textContent }; };
  const labels = [...fl.querySelectorAll(".fl-elabel")].map(box);
  const meet = [];
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
    const a = labels[i], b = labels[j];
    if (a.r > b.l + 0.5 && a.l < b.r - 0.5 && a.b > b.t + 0.5 && a.t < b.b - 0.5) meet.push(a.s + " / " + b.s);
  }
  // A lane arrow (one routed down a side: three runs) whose label has a line of the drawing running through its words.
  const onLine = [];
  const paths = [...fl.querySelectorAll(".fl-edge>path:first-child")];
  fl.querySelectorAll(".fl-edge").forEach((g) => {
    const t = g.querySelector(".fl-elabel"), own = g.querySelector("path");
    if (!t || !own || (own.getAttribute("d").match(/L/g) || []).length < 3) return;
    const r = t.getBoundingClientRect(), m = svg.getScreenCTM();
    for (const p of paths) {
      const len = p.getTotalLength();
      for (let k = 0; k <= 400; k++) {
        const q = p.getPointAtLength((len * k) / 400), x = q.x * m.a + m.e, y = q.y * m.d + m.f;
        if (x > r.left + 1 && x < r.right - 1 && y > r.top + 2 && y < r.bottom - 2) { onLine.push(t.textContent); break; }
      }
    }
  });
  const cut = [...fl.querySelectorAll(".fl-node tspan")].filter((t) => t.textContent.endsWith("…")).map((t) => t.textContent);
  // The text measure as a prose record lays it out, and as the frame's own font resolves var(--measure).
  const probe = (host) => { const d = document.createElement("div"); d.style.cssText = "width:var(--measure);height:0"; host.appendChild(d); const w = d.getBoundingClientRect().width; d.remove(); return Math.round(w); };
  const prose = document.querySelector('.rec[data-type="text"]>.rbody') || document.querySelector(".rbody");
  const list = rec.querySelector(".flowrec>.pb-list");
  const fit = rec.querySelector(".flowrec").classList.contains("fl-fit");
  const f = fl.getBoundingClientRect(), col = rec.querySelector(":scope>summary").getBoundingClientRect();
  return { meet, onLine, cut, frame: { l: Math.round(f.left), w: Math.round(f.width), h: Math.round(f.height) }, colL: Math.round(col.left), units: +fl.dataset.w, phone: fl.classList.contains("fl-phone"), scroll: fl.scrollWidth > fl.clientWidth + 1, fit, measureFl: probe(fl), measureProse: prose ? probe(prose) : 0, listW: list ? Math.round(list.getBoundingClientRect().width) : 0 };
};

(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ channel: "chrome" });
  for (const [name, example, port, ids] of DOCS) {
    const dir = mkdtempSync(join(tmpdir(), "docto-r7d-"));
    const file = join(dir, example.split("/").pop());
    copyFileSync(root + "/" + example, file);
    const server = await startServer({ file, port, author: false });
    for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 2, hasTouch: w < 700, isMobile: w < 700 });
      const p = await ctx.newPage();
      const errs = [];
      p.on("pageerror", (e) => errs.push(String(e)));
      p.on("console", (m) => m.type() === "error" && !/404|422|409|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
      await p.goto(`http://127.0.0.1:${port}/`); await p.waitForTimeout(600);
      for (const id of ids) {
        const tag = `${name}-${id}-${w}-${scheme}`;
        await p.evaluate((id) => { location.hash = "#r=" + id; }, id); await p.waitForTimeout(2400);
        const m = await p.evaluate(measure, id);
        if (scheme === "light") console.log("   ", tag, JSON.stringify({ frame: m.frame, colL: m.colL, units: m.units, phone: m.phone, cut: m.cut, fit: m.fit, measureFl: m.measureFl, measureProse: m.measureProse, listW: m.listW }));
        check(tag + " no two arrow labels meet " + JSON.stringify(m.meet), m.meet.length === 0);
        check(tag + " no lane label on a line " + JSON.stringify(m.onLine), m.onLine.length === 0);
        check(tag + " frame starts on the text column", Math.abs(m.frame.l - m.colL) <= 1);
        if (w >= 1100) {
          // A narrow drawing's frame is the text measure (or the drawing, when wider), not the 880px frame; the step list is as wide as the frame.
          if (id === "d-context" || id === "f-ask") check(tag + " narrow drawing's frame fits it: " + m.frame.w + " vs measure " + m.measureProse, m.fit && m.frame.w < 860 && Math.abs(m.frame.w - Math.max(m.measureProse, m.frame.w)) <= 1 && m.frame.w <= Math.max(m.measureProse + 1, m.units * 1.2 + 3));
          check(tag + " frame measure matches the prose measure", Math.abs(m.measureFl - m.measureProse) <= 1);
          check(tag + " step list as wide as the frame", !m.listW || Math.abs(m.listW - m.frame.w) <= 1);
        }
        check(tag + " drawing does not scroll sideways in its frame", !m.scroll || w < 700);
        const rec = p.locator(`[data-record-id="${id}"]`);
        await rec.scrollIntoViewIfNeeded();
        await rec.screenshot({ path: out + tag + ".png" });
        if (w >= 1100) { const y = await rec.evaluate((e) => e.getBoundingClientRect().top + scrollY); await p.evaluate((y) => scrollTo(0, y - 80), y); await p.waitForTimeout(200); await p.screenshot({ path: out + tag + "-page.png" }); }
      }
      check(`${name}-${w}-${scheme} no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
      check(`${name}-${w}-${scheme} no page errors ` + JSON.stringify(errs), errs.length === 0);
      await ctx.close();
    }
    server.close();
  }
  await browser.close();
  console.log(bad ? `${bad} FAIL` : "all ok");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
