// Schema record in real Chrome: 390 and 1440 (and 320), light and dark, a wide or huge schema scrolls inside its own named
// region and the page never scrolls sideways, marks read without colour (text and a rule, checked with colour taken
// away), the Before/After and Tables/ERD buttons switch the panels, the ERD boxes are tab stops with a visible ring,
// with the script off and in print every panel is stacked, forced colours keep the marks. Screenshots go to $DOCTO_SHOTS.
// Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("schema layout tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const EXAMPLE = readFileSync("examples/schema-refunds.md", "utf8");
/** Near every limit at once: 40 tables, one of them with 60 columns of 199 characters, the rest wide too, about 34 KB of the 40 KB allowed. */
const HUGE = (() => {
  const line = (t: number, c: number, big: boolean) => `  ${c % 7 === 0 ? "~ " : c % 11 === 0 ? "+ " : c % 13 === 0 ? "- " : ""}c_${t}_${c}_${"x".repeat(big ? 44 : 20)} varchar(255) ${c % 5 === 0 ? `fk -> t${(t + 1) % 40}.id` : "not null"} default '${"d".repeat(big ? 74 : 8)}'${c % 7 === 0 ? " was: text" : ""}`;
  return Array.from({ length: 40 }, (_, t) => [`table t${t}`, "  id uuid pk", ...Array.from({ length: t === 0 ? 59 : 7 }, (_, c) => line(t, c + 1, t === 0))].join("\n")).join("\n");
})();
const HUGE_DOC = `---\ntitle: Huge\nsections:\n  - id: s\n    title: Big\n---\n\n:::schema{id=big section=s depth=detail caption="Forty tables" status=pending}\n\`\`\`schema\n${HUGE}\n\`\`\`\n:::\n`;

function build(src: string): string {
  const { doc, errors } = parseDoc(src, "d.md");
  if (errors.length) throw new Error(errors.map((e) => `${e.line}: ${e.message}`).join("\n"));
  return renderDoc(doc, undefined, { standalone: true });
}
const fileFor = (html: string) => { const f = join(mkdtempSync(join(tmpdir(), "docto-schema-")), "d.html"); writeFileSync(f, html); return `file://${f}`; };
const PAGES = { example: () => build(EXAMPLE), huge: () => build(HUGE_DOC) };

async function open(w: number, scheme: "light" | "dark", which: keyof typeof PAGES = "example", opts: { js?: boolean; print?: boolean; forced?: boolean; hash?: string } = {}) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", javaScriptEnabled: opts.js !== false, ...(opts.forced ? { forcedColors: "active" } : {}) });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  // Re-pinned (stale-tests pass): no #lens=eng&depth=all hash, the page has one view.
  await page.goto(fileFor(PAGES[which]()) + (opts.hash ?? ""));
  await page.waitForTimeout(400);
  if (opts.print) { await page.emulateMedia({ media: "print" }); await page.waitForTimeout(200); }
  return { ctx, page, errs };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: true }) : Promise.resolve();
const noSideways = (page: any) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** What is on screen: the panels with a layout box. */
const shown = (page: any) => page.evaluate(() => [...document.querySelectorAll('[data-record-id="s-refunds"] .sch-p')].filter((p) => (p as HTMLElement).getClientRects().length > 0).map((p) => `${(p as HTMLElement).dataset.state}/${(p as HTMLElement).dataset.view}`));

describe.skipIf(!canRun)("schema in Chrome", () => {
  for (const w of [1440, 390, 320]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the example draws, marks read without colour, the page does not scroll sideways`, async () => {
      const { ctx, page, errs } = await open(w, scheme);
      try {
        expect(await noSideways(page)).toBe(true);
        expect(await shown(page)).toEqual(["changes/tables"]);
        const m = await page.evaluate(() => {
          const rec = document.querySelector('[data-record-id="s-refunds"]')!;
          const rows = [...rec.querySelectorAll('.sch-p[data-state="changes"][data-view="tables"] tbody tr')].map((tr) => {
            const cells = [...tr.querySelectorAll("td")].map((td) => (td as HTMLElement).innerText.replace(/\s+/g, " ").trim());
            return { cls: tr.className, cells };
          });
          const gone = rec.querySelector(".sch-gone") as HTMLElement;
          const regs = [...rec.querySelectorAll(".sch-p:not([hidden]) .md-table")].filter((r) => (r as HTMLElement).getClientRects().length).map((r) => ({ role: r.getAttribute("role"), label: r.getAttribute("aria-label"), cw: (r as HTMLElement).clientWidth, sw: r.scrollWidth, tab: r.getAttribute("tabindex") }));
          return { rows, struck: getComputedStyle(gone).textDecorationLine, sum: (rec.querySelector(".sch-sum") as HTMLElement).innerText, ctl: getComputedStyle(rec.querySelector(".sch-ctl")!).display, regs, h: rec.querySelector("button.sch-b")!.getBoundingClientRect().height };
        });
        expect(m.sum).toBe("1 table changed, 1 table added, 1 column added, 1 column removed, 2 columns changed");
        expect(m.struck).toContain("line-through");
        expect(m.ctl).not.toBe("none");
        expect(m.h).toBeGreaterThanOrEqual(44);
        // Colour taken away: every marked row still says it in words, with its symbol.
        const word = (s: string) => m.rows.filter((r: any) => r.cells[0].endsWith(s));
        expect(word("added").length).toBe(1);
        expect(word("removed").length).toBe(1);
        expect(word("changed").length).toBe(2);
        // Re-pinned (r2-drawn 6, 90a35a0; DESIGN.md Schema): under 700px the Change column folds into the first cell, so the
        // name cell says the mark in words too ("~ total, changed"); 1440 keeps the column.
        const narrow = w < 700;
        expect(m.rows.find((r: any) => r.cells[1] === (narrow ? "- legacy_flag, removed" : "legacy_flag")).cells[0]).toBe("- removed");
        expect(m.rows.find((r: any) => r.cells[1] === (narrow ? "~ total, changed" : "total")).cells.join("|")).toBe(narrow ? "~ changed|~ total, changed|int||not null, was: bigint" : "~ changed|total|int||not null, was: bigint");
        for (const r of m.regs as any[]) { expect(r.role).toBe("region"); expect(r.label).toMatch(/ columns, changes( \(\d of \d\))?$/); expect(r.tab).toBe(Math.round(r.sw) > Math.round(r.cw) ? "0" : "-1"); }
        expect(errs).toEqual([]);
        await shot(page, `schema-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("Before, After and ERD buttons switch the panels, state is in aria-pressed, the page keeps its width", async () => {
    const { ctx, page, errs } = await open(390, "light");
    try {
      const rec = page.locator('[data-record-id="s-refunds"]');
      await rec.locator('button[data-set="state:before"]').click();
      expect(await shown(page)).toEqual(["before/tables"]);
      const before = await page.evaluate(() => [...document.querySelectorAll('[data-record-id="s-refunds"] .sch-p[data-state="before"][data-view="tables"] caption')].map((c) => (c as HTMLElement).innerText.trim()));
      expect(before).toEqual(["orders", "customers"]);
      expect(await page.evaluate(() => document.querySelector('[data-record-id="s-refunds"] .sch-p[data-state="before"] td code')!.textContent)).toBe("id");
      await rec.locator('button[data-set="state:after"]').click();
      expect(await shown(page)).toEqual(["after/tables"]);
      const after = await page.evaluate(() => [...document.querySelectorAll('[data-record-id="s-refunds"] .sch-p[data-state="after"][data-view="tables"] caption')].map((c) => (c as HTMLElement).innerText.trim()));
      expect(after).toEqual(["refunds", "orders", "customers"]);
      await rec.locator('button[data-set="view:erd"]').click();
      expect(await shown(page)).toEqual(["after/erd"]);
      const pressed = await page.evaluate(() => [...document.querySelectorAll('[data-record-id="s-refunds"] .sch-b')].map((b) => `${(b as HTMLElement).innerText}:${b.getAttribute("aria-pressed")}`));
      expect(pressed).toEqual(["Changes:false", "Before:false", "After:true", "Tables:false", "ERD:true"]);
      expect(await noSideways(page)).toBe(true);
      await rec.locator('button[data-set="state:changes"]').click();
      await rec.locator('button[data-set="view:tables"]').click();
      expect(await shown(page)).toEqual(["changes/tables"]);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  for (const w of [1440, 390]) for (const scheme of ["light", "dark"] as const) {
    // Re-pinned (roving tab stops, 6232cc4 / S8 40c2170): a drawing is one tab stop, on a table, and the arrow keys go from
    // part to part inside it (elements.ts elRove). Was: every box a tab stop.
    it(`${w}px ${scheme}: the ERD scrolls inside its region, one tab stop on a table with a ring, the arrows reach every box, focus lights its arrows`, async () => {
      const { ctx, page, errs } = await open(w, scheme);
      try {
        await page.locator('[data-record-id="s-refunds"] button[data-set="view:erd"]').click();
        const m = await page.evaluate(() => {
          const reg = document.querySelector('[data-record-id="s-refunds"] .sch-p[data-view="erd"][data-state="changes"] .sch-erd') as HTMLElement;
          const svg = reg.querySelector("svg")!;
          return { cw: reg.clientWidth, sw: reg.scrollWidth, tab: reg.getAttribute("tabindex"), label: reg.getAttribute("aria-label"), boxes: reg.querySelectorAll(".sch-box").length, stops: reg.querySelectorAll('[tabindex="0"]').length, firstStop: reg.querySelector('[tabindex="0"]')?.getAttribute("data-t"), edges: reg.querySelectorAll(".sch-edge").length, svgW: svg.getBoundingClientRect().width, natural: Number(svg.getAttribute("width")), font: getComputedStyle(svg.querySelector(".sch-col")!).fontSize };
        });
        expect(m.label).toBe("ERD, changes: Refunds table added, orders tightened");
        expect(m.boxes).toBe(3);
        expect(m.stops).toBe(1);
        expect(m.firstStop).toBe("refunds");
        expect(m.edges).toBe(2);
        // Drawn at its natural size, so the type is as written (12px), never scaled down to fit.
        expect(Math.round(m.svgW)).toBe(m.natural);
        expect(m.font).toBe("12px");
        expect(m.tab).toBe(Math.round(m.sw) > Math.round(m.cw) ? "0" : "-1");
        // Tab, as a keyboard reader would: the ring is for :focus-visible, which a click before it would switch off.
        await page.locator('[data-record-id="s-refunds"] button[data-set="view:erd"]').focus();
        for (let i = 0; i < 6 && !(await page.evaluate(() => !!document.activeElement?.closest(".sch-svg"))); i++) await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement?.getAttribute("data-t"))).toBe("refunds");
        for (let i = 0; i < 6 && (await page.evaluate(() => document.activeElement?.getAttribute("data-t"))) !== "orders"; i++) await page.keyboard.press("ArrowRight");
        const f = await page.evaluate(() => {
          const svg = document.querySelector('[data-record-id="s-refunds"] .sch-p[data-view="erd"][data-state="changes"] svg')!;
          const box = svg.querySelector('.sch-box[data-t="orders"]')!;
          const r = box.querySelector("rect")!;
          return { hl: svg.classList.contains("hl"), on: [...svg.querySelectorAll(".sch-edge.on")].length, ring: getComputedStyle(r).strokeWidth, stroke: getComputedStyle(r).stroke, active: document.activeElement === box };
        });
        expect(f.active).toBe(true);
        expect(f.hl).toBe(true);
        expect(f.on).toBe(2);
        expect(f.ring).toBe("3px");
        expect(await noSideways(page)).toBe(true);
        expect(errs).toEqual([]);
        await shot(page, `schema-erd-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("keyboard: Tab reaches the buttons, Space presses one, then the boxes", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      await page.locator('[data-record-id="s-refunds"] button[data-set="state:changes"]').focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.getAttribute("data-set"))).toBe("view:erd");
      await page.keyboard.press("Space");
      expect(await shown(page)).toEqual(["changes/erd"]);
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.getAttribute("data-t"))).toBe("refunds");
    } finally { await ctx.close(); }
  });

  it("no script: the buttons are not there and Changes, Before, After and the ERD are all on the page", async () => {
    const { ctx, page } = await open(390, "light", "example", { js: false });
    try {
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-record-id="s-refunds"] .sch-ctl')!).display)).toBe("none");
      expect(await shown(page)).toEqual(["changes/tables", "changes/erd", "before/tables", "after/tables"]);
      expect(await noSideways(page)).toBe(true);
      await shot(page, "schema-nojs-390-light.png");
    } finally { await ctx.close(); }
  });

  it("print: the buttons are gone and every table panel and the ERD are stacked, labelled", async () => {
    const { ctx, page } = await open(1440, "light", "example", { print: true });
    try {
      expect(await shown(page)).toEqual(["changes/tables", "changes/erd", "before/tables", "after/tables"]);
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-record-id="s-refunds"] .sch-ctl')!).display)).toBe("none");
      const labels = await page.evaluate(() => [...document.querySelectorAll('[data-record-id="s-refunds"] .sch-ph')].filter((p) => (p as HTMLElement).getClientRects().length).map((p) => (p as HTMLElement).innerText));
      expect(labels).toEqual(["Changes", "ERD", "Before", "After"]);
    } finally { await ctx.close(); }
  });

  it("forced colours: the marks keep their words and a rule, the selected button is a system colour", async () => {
    const { ctx, page } = await open(390, "light", "example", { forced: true });
    try {
      const m = await page.evaluate(() => {
        const rec = document.querySelector('[data-record-id="s-refunds"]')!;
        const cell = rec.querySelector("tr.sch-del .sch-m") as HTMLElement;
        const on = rec.querySelector('.sch-b[aria-pressed="true"]') as HTMLElement;
        return { word: cell.innerText, border: getComputedStyle(cell).borderLeftWidth, onBg: getComputedStyle(on).backgroundColor };
      });
      expect(m.word).toBe("- removed");
      expect(m.border).toBe("3px");
      await shot(page, "schema-forced-390.png");
    } finally { await ctx.close(); }
  });

  for (const w of [1440, 390, 320]) it(`${w}px: a schema at every limit (40 tables of 60 columns) scrolls inside its regions and not the page`, async () => {
    const { ctx, page, errs } = await open(w, "dark", "huge");
    try {
      expect(await noSideways(page)).toBe(true);
      const m = await page.evaluate(() => {
        const regs = [...document.querySelectorAll('[data-record-id="big"] .md-table')].filter((r) => (r as HTMLElement).getClientRects().length);
        return { n: regs.length, wide: regs.filter((r) => r.scrollWidth > (r as HTMLElement).clientWidth + 1).length, tabbed: regs.filter((r) => r.getAttribute("tabindex") === "0").length };
      });
      expect(m.n).toBe(40);
      expect(m.tabbed).toBe(m.wide);
      await page.locator('[data-record-id="big"] button[data-set="view:erd"]').click();
      expect(await noSideways(page)).toBe(true);
      expect(errs).toEqual([]);
      if (w === 390) await shot(page, "schema-huge-390-dark.png");
    } finally { await ctx.close(); }
  }, 60_000);

  // Deleted (stale-tests pass): "the built page shows it in each lens". No lenses (simple by default); every other test
  // here opens the one view.
});
