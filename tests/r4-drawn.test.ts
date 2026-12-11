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

const SRC = readFileSync(join(__dirname, "..", "examples", "doctopus-research.md"), "utf8");
const render = (src: string, author?: boolean) => renderDoc(parseDoc(src, "d.md").doc, author ? { token: "t", base: "http://127.0.0.1:1" } : undefined, author ? {} : { standalone: true });
const READER = render(SRC);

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
});
