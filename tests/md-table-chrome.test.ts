// Pipe tables in real Chrome: 390 and 1440, light and dark, a wide table scrolls inside its own region and the page does
// not scroll sideways (320 too), the region is reached by Tab with a visible ring, names and roles, print keeps borders.
// Screenshots go to $DOCTO_SHOTS. Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("table layout tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

const WIDE_HEAD = Array.from({ length: 12 }, (_, i) => `Column ${i + 1} heading`);
const wideRow = (r: number) => `| ${WIDE_HEAD.map((_, i) => `r${r}c${i + 1} some longer cell text`).join(" | ")} |`;
const SRC = `---
title: Tables
sections:
  - id: s
    title: Numbers
---

:::claim{id=c-small section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Ferry bookings by week, with a [source](https://example.com/data) and \`a|b\` kept whole:

| Week | Bookings | Refunds | Note |
|:--|--:|--:|:-:|
| 1 | 1,204 | 12 | steady |
| 2 | 1,311 | **31** | peak \\| storm |
| 3 | 987 | 4 | |
:::

:::claim{id=c-wide section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
A wide one.

| ${WIDE_HEAD.join(" | ")} |
|${"---|".repeat(12)}
${[1, 2, 3, 4, 5].map(wideRow).join("\n")}
:::
`;

async function open(w: number, scheme: "light" | "dark", opts: { print?: boolean } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-table-")), "d.md");
  writeFileSync(file, SRC);
  const s = await startServer({ file, port: 0, answerer: null, author: false });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=po&depth=all`);
  await page.waitForTimeout(300);
  if (opts.print) { await page.emulateMedia({ media: "print" }); await page.waitForTimeout(200); }
  return { ctx, page, errs };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: true }) : Promise.resolve();

describe.skipIf(!canRun)("pipe tables in Chrome", () => {
  for (const w of [1440, 390, 320]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: tables draw, the wide one scrolls inside its region, the page does not scroll sideways`, async () => {
      const { ctx, page, errs } = await open(w, scheme);
      try {
        const m = await page.evaluate(() => {
          const regs = [...document.querySelectorAll(".md-table")].map((r) => {
            const t = r.querySelector("table")!;
            const th = r.querySelector("th")!;
            const td = r.querySelector("td")!;
            const rowH = Math.min(...[...r.querySelectorAll("tr")].map((x) => x.getBoundingClientRect().height));
            const ths = getComputedStyle(th);
            return { role: r.getAttribute("role"), tab: r.getAttribute("tabindex"), label: r.getAttribute("aria-label"), cw: r.clientWidth, sw: r.scrollWidth, tw: t.getBoundingClientRect().width, rowH, thWeight: ths.fontWeight, thSize: ths.fontSize, tdSize: getComputedStyle(td).fontSize, tdBorder: getComputedStyle(td).borderBottomWidth, bg: getComputedStyle(td).backgroundColor, scopes: [...r.querySelectorAll("th")].every((h) => h.getAttribute("scope") === "col"), left: r.getBoundingClientRect().left, parentLeft: r.parentElement!.getBoundingClientRect().left };
          });
          const small = document.querySelector('[data-record-id="c-small"] .md-table')!;
          const right = [...small.querySelectorAll("tbody tr:first-child td")].map((c) => getComputedStyle(c).textAlign);
          return { regs, right, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, links: small.parentElement!.querySelectorAll("a[href]").length };
        });
        expect(m.regs.length).toBe(2);
        const [small, wide] = m.regs as any[];
        expect(small.role).toBe("region"); expect(small.tab).toBe("0"); expect(small.label).toBe("Week");
        expect(wide.label).toBe("Column 1 heading");
        expect(small.scopes && wide.scopes).toBe(true);
        expect(Math.round(wide.sw)).toBeGreaterThan(Math.round(wide.cw));
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(small.rowH).toBeGreaterThanOrEqual(24);
        expect(small.tdSize).toBe("14px");
        expect(Number(small.thWeight)).toBeGreaterThanOrEqual(600);
        expect(small.tdBorder).toBe("1px");
        expect(small.bg).toBe("rgba(0, 0, 0, 0)");
        expect(m.right.slice(0, 3)).toEqual(["start", "right", "right"].map((x) => (x === "start" ? "left" : x)));
        expect(m.right[3]).toBe("center");
        expect(Math.abs(small.left - small.parentLeft)).toBeLessThan(1);
        expect(m.links).toBe(1);
        expect(errs).toEqual([]);
        await shot(page, `table-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("Tab reaches each region, a visible ring shows, and the arrow keys scroll the wide one", async () => {
    const { ctx, page } = await open(390, "light");
    try {
      const ids: string[] = [];
      for (let i = 0; i < 40 && ids.length < 2; i++) {
        await page.keyboard.press("Tab");
        const on = await page.evaluate(() => { const a = document.activeElement; return a?.classList.contains("md-table") ? a.getAttribute("aria-label") : null; });
        if (on) ids.push(on);
      }
      expect(ids).toEqual(["Week", "Column 1 heading"]);
      const ring = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement!); return { w: cs.outlineWidth, st: cs.outlineStyle, off: cs.outlineOffset }; });
      expect(ring).toEqual({ w: "2px", st: "solid", off: "2px" });
      const before = await page.evaluate(() => document.activeElement!.scrollLeft);
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.activeElement!.scrollLeft)).toBeGreaterThan(before);
      await shot(page, "table-focus-390-light.png");
    } finally { await ctx.close(); }
  });

  it("print keeps the row borders and shows every column (nothing hides behind a scroll)", async () => {
    const { ctx, page } = await open(1440, "light", { print: true });
    try {
      const m = await page.evaluate(() => {
        const r = document.querySelectorAll(".md-table")[1]!;
        const td = r.querySelector("td")!;
        return { ov: getComputedStyle(r).overflowX, b: getComputedStyle(td).borderBottomWidth, bs: getComputedStyle(td).borderBottomStyle, fits: r.scrollWidth <= r.clientWidth + 1 };
      });
      expect(m.ov).toBe("visible");
      expect(m.b).toBe("1px"); expect(m.bs).toBe("solid");
      expect(m.fits).toBe(true);
    } finally { await ctx.close(); }
  });
});
