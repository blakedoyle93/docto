// Lane r4-drawn (review-R4.md R4-2, -6, -7, -10, -14, -15 and a DESIGN.md drift): one test per item. Browser items run in real Chrome
// (skipped, and said so, without Playwright). The walk shots are scripts/render-check-r4-drawn.cjs.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { renderLibrary } from "../src/library-view.js";
import { library } from "./library-harness.js";
import { NAV_CSS } from "../src/nav-client.js";

const SRC = readFileSync(join(__dirname, "..", "examples", "doctopus-research.md"), "utf8");
const render = (src: string, author?: boolean) => renderDoc(parseDoc(src, "d.md").doc, author ? { token: "t", base: "http://127.0.0.1:1" } : undefined, author ? {} : { standalone: true });
const READER = render(SRC);
const WHY = readFileSync(join(__dirname, "..", "examples", "why-doctopus.md"), "utf8");
const WHY_READER = render(WHY);

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("r4-drawn browser tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const dir = mkdtempSync(join(tmpdir(), "docto-r4d-"));
let n = 0;
async function open(html: string, w: number, o: { hash?: string } = {}) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 844 : 900 }, hasTouch: w < 700, isMobile: w < 700 });
  const page = await ctx.newPage();
  const f = join(dir, `p-${n++}.html`);
  writeFileSync(f, html);
  await page.goto("file://" + f + (o.hash ?? ""));
  await page.waitForTimeout(400);
  return { ctx, page };
}

describe.skipIf(!canRun)("r4-drawn in Chrome", () => {
  it("R4-2: a jump made while a record jump still holds the rail replaces the hold; a rail click always moves the mark", async () => {
    const { ctx, page } = await open(READER, 1440);
    try {
      const rail = () => page.evaluate(() => (document.querySelector("#outline-list a[aria-current]") || { textContent: "" }).textContent);
      const crumb = () => page.evaluate(() => document.querySelector(".bar .crumb")!.textContent);
      // A record jump, then the trail by address before the record's glide has settled (the hold is not armed yet).
      await page.evaluate(() => { location.hash = "#rec-f-ask"; }); await page.waitForTimeout(150);
      expect(await rail(), "the record's own section").toBe("Design overview");
      await page.evaluate(() => { location.hash = "#t=trail"; }); await page.waitForTimeout(1800);
      expect(await rail(), "a hash jump to the trail moves the rail").toBe("Decisions since this doc");
      expect(await crumb()).toMatch(/Decisions since this doc$/);
      // Same again, but the second jump is the rail's own row 9.
      await page.evaluate(() => { location.hash = "#r=f-ask"; }); await page.waitForTimeout(150);
      await page.click("#outline-list li:nth-child(9) a"); await page.waitForTimeout(1800);
      expect(await rail(), "rail row 9 moves the rail").toBe("Decisions since this doc");
      // And a rail click on a section after a record jump.
      await page.evaluate(() => { location.hash = "#r=f-ask"; }); await page.waitForTimeout(150);
      await page.click("#outline-list li:nth-child(6) a"); await page.waitForTimeout(1800);
      expect(await rail(), "rail row 6 moves the rail").toBe("Costs");
      expect(await crumb()).toMatch(/Costs$/);
    } finally { await ctx.close(); }
  });

  it("R4-14: the arrival ring on a flow, sequence or diagram sits on the drawing's frame with no fill; a drawn record's box has no fill; a prose record keeps its box and tint", async () => {
    const { ctx, page } = await open(READER, 1440, { hash: "#r=f-ask" });
    try {
      await page.waitForTimeout(300);
      const flow = await page.evaluate(() => {
        const rec = document.getElementById("rec-f-ask")!, fl = rec.querySelector(".fl") as HTMLElement, b = getComputedStyle(rec, "::before"), c = getComputedStyle(fl);
        return { before: b.content, outline: c.outlineStyle + " " + c.outlineWidth, color: c.outlineColor };
      });
      expect(flow.before, "no record-wide box on a flow").toBe("none");
      expect(flow.outline, "the ring is on the frame").toBe("solid 2px");
      for (const [hash, id] of [["#r=s-ask", "rec-s-ask"], ["#r=d-context", "rec-d-context"]]) {
        await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(900);
        const o = await page.evaluate((id) => { const rec = document.getElementById(id)!; return getComputedStyle(rec, "::before").content + "|" + getComputedStyle(rec.querySelector(".fl")!).outlineWidth; }, id);
        expect(o, id).toBe("none|2px");
      }
      // A chart (its figure spans the record) keeps the record box, without the tint.
      await page.evaluate(() => { location.hash = "#r=ch-cost"; }); await page.waitForTimeout(300);
      const chart = await page.evaluate(() => { const b = getComputedStyle(document.getElementById("rec-ch-cost")!, "::before"); return { w: b.borderTopWidth, anim: b.animationName, bg: b.backgroundColor }; });
      expect(chart.w).toBe("2px");
      expect(chart.anim, "no tint on a drawn record").toBe("none");
      expect(chart.bg).toBe("rgba(0, 0, 0, 0)");
      // A prose record is unchanged: box and tint.
      const claim = await page.evaluate(() => document.querySelector(".rec[data-type=claim]")!.id.slice(4));
      await page.evaluate((id) => { location.hash = "#r=" + id; }, claim); await page.waitForTimeout(200);
      const pr = await page.evaluate((id) => { const b = getComputedStyle(document.getElementById("rec-" + id)!, "::before"); return b.borderTopWidth + "|" + b.animationName; }, claim);
      expect(pr).toBe("2px|jf-tint");
    } finally { await ctx.close(); }
  });

  it("R4-7: every edge label has a paper knockout behind it that covers its words; a long box label wraps to two lines instead of being cut", async () => {
    const fig = WHY_READER.slice(WHY_READER.indexOf('id="rec-f-review"'));
    const svg = fig.slice(0, fig.indexOf("</figure>"));
    const labels = svg.match(/<text class="fl-elabel"/g) ?? [];
    expect(labels.length).toBeGreaterThan(0);
    expect((svg.match(/<rect class="fl-eknock"[^>]*\/><text class="fl-elabel"/g) ?? []).length, "a knockout right before each label").toBe(labels.length);
    expect(svg).toContain(">Plan: what I noticed,</tspan>");
    expect(svg).toContain(">what I'd change</tspan>");
    expect(svg).not.toMatch(/Plan: what I noticed, what …/);
    // The box still names itself in one line for a screen reader.
    expect(svg).not.toContain("noticed,, what");
    const { ctx, page } = await open(WHY_READER, 1440, { hash: "#r=f-review" });
    try {
      await page.waitForTimeout(400);
      const miss = await page.evaluate(() => [...document.querySelectorAll("#rec-f-review .fl-elabel")].filter((t) => {
        const k = t.previousElementSibling as SVGGraphicsElement, a = (t as SVGGraphicsElement).getBBox(), b = k.getBBox();
        return !(b.x <= a.x && b.y <= a.y && b.x + b.width >= a.x + a.width && b.y + b.height >= a.y + a.height && getComputedStyle(k).fill !== "none");
      }).map((t) => t.textContent));
      expect(miss, "labels whose knockout does not cover them").toEqual([]);
    } finally { await ctx.close(); }
  });

  it("R4-6: at 390 every chart x label shows whole (up to three lines), so the two Company (Sonnet, ...) bars can be told apart; 1440 keeps two", async () => {
    const { ctx, page } = await open(READER, 390, { hash: "#r=ch-cost" });
    try {
      await page.waitForTimeout(300);
      const xs = await page.evaluate(() => [...document.querySelectorAll("#rec-ch-cost .chp-x>span")].map((s) => ({ t: s.textContent, cut: s.scrollHeight > s.clientHeight + 1, clamp: getComputedStyle(s).webkitLineClamp })));
      expect(xs.length).toBe(5);
      expect(xs.filter((x) => x.cut).map((x) => x.t), "labels cut at 390").toEqual([]);
      expect(xs[0]!.clamp).toBe("3");
    } finally { await ctx.close(); }
    const wide = await open(READER, 1440, { hash: "#r=ch-cost" });
    try {
      expect(await wide.page.evaluate(() => getComputedStyle(document.querySelector("#rec-ch-cost .chp-x>span")!).webkitLineClamp)).toBe("2");
    } finally { await wide.ctx.close(); }
  });

  it("R4-10: a library card says the doc's stage as a dot and a word (as the doc header does), not a chip; chips are kept for decision state, solid made and dashed proposed, in both themes", async () => {
    const html = renderLibrary(library());
    expect(html).not.toMatch(/class="st st-(researching|decided|built|shipped|archived)"/);
    expect(html).toContain('<span class="stg stg-decided"><i aria-hidden="true"></i>Decided</span>');
    expect(html).toContain('<span class="ds ds-made">Made</span>');
    expect(html).toContain('<span class="ds ds-proposed">Proposed</span>');
    for (const scheme of ["light", "dark"] as const) {
      const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 }, colorScheme: scheme });
      const page = await ctx.newPage();
      try {
        const f = join(dir, `lib-${n++}.html`); writeFileSync(f, html);
        await page.goto("file://" + f); await page.waitForTimeout(200);
        const st = await page.evaluate(() => {
          const c = (sel: string) => getComputedStyle(document.querySelector(sel)!);
          const dot = getComputedStyle(document.querySelector(".stg-decided i")!);
          return { stgBorder: c(".stg-decided").borderTopStyle, stgBg: c(".stg-decided").backgroundColor, dot: dot.width + " " + dot.borderRadius, made: c(".ds-made").backgroundColor, madeB: c(".ds-made").borderTopStyle, prop: c(".ds-proposed").borderTopStyle, pend: c(".pend").borderTopStyle, trv: c(".trv").borderTopStyle };
        });
        expect(st.stgBorder, scheme).toBe("none");
        expect(st.stgBg, scheme).toBe("rgba(0, 0, 0, 0)");
        expect(st.dot, scheme).toBe("8px 50%");
        expect(st.made, `${scheme}: made is solid`).not.toBe("rgba(0, 0, 0, 0)");
        expect(st.prop, scheme).toBe("dashed");
        expect([st.pend, st.trv], `${scheme}: review counts are words, not chips`).toEqual(["none", "none"]);
      } finally { await ctx.close(); }
    }
  });

  it("R4-15: the library's theme switch is a quiet 14px text control with no border, still a 44px target", async () => {
    const html = renderLibrary(library());
    for (const w of [390, 1440]) {
      const { ctx, page } = await open(html, w);
      try {
        const t = await page.evaluate(() => { const b = document.getElementById("theme")!, c = getComputedStyle(b), r = b.getBoundingClientRect(); return { border: c.borderTopStyle, size: c.fontSize, weight: c.fontWeight, bg: c.backgroundColor, h: Math.round(r.height), w: Math.round(r.width) }; });
        expect(t.border, `${w}`).toBe("none");
        expect(t.size).toBe("14px");
        expect(t.bg).toBe("rgba(0, 0, 0, 0)");
        expect(t.h).toBeGreaterThanOrEqual(44);
        expect(t.w).toBeGreaterThanOrEqual(44);
      } finally { await ctx.close(); }
    }
  });

  it("DESIGN.md:9 drift: the dead-link note's Dismiss has no letter tracking", () => {
    const rule = NAV_CSS.slice(NAV_CSS.indexOf(".nn-x{"), NAV_CSS.indexOf("}", NAV_CSS.indexOf(".nn-x{")));
    expect(rule.length).toBeGreaterThan(6);
    expect(rule).not.toContain("letter-spacing");
  });
});
