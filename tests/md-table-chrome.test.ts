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

const LEAD_ROW = (i: number) => `| L${i}a long first cell text | L${i}b long second cell text | L${i}c long third cell text | L${i}d long fourth cell text |`;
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

const SRC2 = SRC + `
:::claim{id=c-dup section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Same header again.

| Week | Bookings | Refunds | Note |
|:--|--:|--:|:-:|
| 4 | 1 | 1 | x |
:::
`;
const SRC_LEAD = `---
title: Lead
sections:
  - id: s
    title: Numbers
---

:::claim{id=s-lead section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
${"A long lead sentence that fills the clamp with many words in a row. ".repeat(12)}

| Lead one | Lead two | Lead three | Lead four |
|---|---|---|---|
${[1, 2, 3].map(LEAD_ROW).join("\n")}
:::
`;

const TALL_ROW = (i: number) => `| Row ${i} | ${i * 7} | ${i % 5} | note ${i} |`;
const WIDE_TALL_ROW = (r: number) => `| ${WIDE_HEAD.map((_, i) => `r${r}c${i + 1} some longer cell text`).join(" | ")} |`;
const SRC_TALL = `---
title: Tall
sections:
  - id: s
    title: Numbers
---

:::claim{id=c-tall section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Thirty rows.

| Name | Qty | Mod | Note |
|:--|--:|--:|:--|
${Array.from({ length: 30 }, (_, i) => TALL_ROW(i + 1)).join("\n")}
:::

:::claim{id=c-short section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Twelve rows.

| Name | Qty | Mod | Note |
|:--|--:|--:|:--|
${Array.from({ length: 12 }, (_, i) => TALL_ROW(i + 1)).join("\n")}
:::

:::claim{id=c-wtall section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Wide and tall.

| ${WIDE_HEAD.join(" | ")} |
|${"---|".repeat(12)}
${Array.from({ length: 20 }, (_, i) => WIDE_TALL_ROW(i + 1)).join("\n")}
:::
`;

async function open(w: number, scheme: "light" | "dark", opts: { print?: boolean; src?: string; hash?: string } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-table-")), "d.md");
  writeFileSync(file, opts.src ?? SRC);
  const s = await startServer({ file, port: 0, answerer: null, author: false });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/${opts.hash ?? "#lens=po&depth=all"}`);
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
        expect(small.role).toBe("region"); expect(small.label).toBe("Table: Week, Bookings, Refunds, Note");
        expect(wide.label.startsWith("Table: Column 1 heading, Column 2 heading")).toBe(true);
        expect(wide.label.length).toBeLessThanOrEqual(81);
        // Only a table that really scrolls is a tab stop.
        expect(wide.tab).toBe("0");
        expect(small.tab).toBe(Math.round(small.sw) > Math.round(small.cw) ? "0" : "-1");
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

  it("Tab reaches only the table that scrolls, a visible ring shows, and the arrow keys scroll it", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      expect(await page.evaluate(() => [...document.querySelectorAll(".md-table")].map((r) => r.getAttribute("tabindex")))).toEqual(["-1", "0"]);
      const names: string[] = [];
      for (let i = 0; i < 40 && names.length < 1; i++) {
        await page.keyboard.press("Tab");
        const on = await page.evaluate(() => { const a = document.activeElement; return a?.classList.contains("md-table") ? a.getAttribute("aria-label") : null; });
        if (on) names.push(on);
      }
      expect(names[0]).toMatch(/^Table: Column 1 heading/);
      const ring = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement!); return { w: cs.outlineWidth, st: cs.outlineStyle, off: cs.outlineOffset }; });
      expect(ring).toEqual({ w: "2px", st: "solid", off: "2px" });
      const before = await page.evaluate(() => document.activeElement!.scrollLeft);
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.activeElement!.scrollLeft)).toBeGreaterThan(before);
      await shot(page, "table-focus-1440-light.png");
    } finally { await ctx.close(); }
  });

  it("390px: the focus ring shows on the scrolling table and a table that stops overflowing after a resize is no tab stop", async () => {
    const { ctx, page } = await open(390, "light");
    try {
      await page.locator(".md-table").nth(1).focus();
      await shot(page, "table-focus-390-light.png");
      await page.addStyleTag({ content: ".md-table th:nth-child(n+3),.md-table td:nth-child(n+3){display:none!important}" });
      await page.setViewportSize({ width: 391, height: 900 });
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => [...document.querySelectorAll(".md-table")].map((r) => r.getAttribute("tabindex")))).toEqual(["-1", "-1"]);
    } finally { await ctx.close(); }
  });

  it("two tables with one name are told apart: (1 of 2), (2 of 2)", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC2 });
    try {
      const names = await page.evaluate(() => [...document.querySelectorAll(".md-table")].map((r) => r.getAttribute("aria-label")));
      expect(names[0]).toBe("Table: Week, Bookings, Refunds, Note (1 of 2)");
      expect(names[2]).toBe("Table: Week, Bookings, Refunds, Note (2 of 2)");
      expect(names[1]).not.toMatch(/of/);
    } finally { await ctx.close(); }
  });

  it("a table inside a cut-off Summary lead never takes focus while it is hidden, and and the page does not scroll its lead", async () => {
    const { ctx, page } = await open(390, "light", { src: SRC_LEAD, hash: "#lens=po&depth=summary" });
    try {
      const st = await page.evaluate(() => {
        const r = document.querySelector(".md-table")!;
        const c = r.closest(".rbody>.body")!;
        return { clipped: c.scrollHeight > c.clientHeight + 1, over: r.scrollWidth > r.clientWidth + 1, tab: r.getAttribute("tabindex"), lead: !!r.closest("[data-lead]") };
      });
      expect(st.lead).toBe(true);
      expect(st.clipped).toBe(true);
      expect(st.over).toBe(true);
      expect(st.tab).toBe("-1");
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement?.classList.contains("md-table"))).toBe(false);
      }
      expect(await page.evaluate(() => document.querySelector(".md-table")!.closest(".rbody>.body")!.scrollTop)).toBe(0);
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

describe.skipIf(!canRun)("tall tables: sticky header", () => {
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the region is capped under the bar, the header stays at its top while the rows scroll`, async () => {
      const { ctx, page, errs } = await open(w, scheme, { src: SRC_TALL });
      try {
        const m = await page.evaluate(async () => {
          const reg = document.querySelector('[data-record-id="c-tall"] .md-table') as HTMLElement;
          const short = document.querySelector('[data-record-id="c-short"] .md-table') as HTMLElement;
          const bar = document.querySelector(".bar") as HTMLElement;
          reg.scrollIntoView({ block: "start" });
          await new Promise((r) => setTimeout(r, 200));
          const rg = reg.getBoundingClientRect();
          const th = reg.querySelector("th") as HTMLElement;
          const cs = getComputedStyle(reg);
          const ths = getComputedStyle(th);
          const before = th.getBoundingClientRect().top - rg.top;
          reg.scrollTop = 400;
          await new Promise((r) => setTimeout(r, 100));
          const first = reg.querySelector("tbody tr") as HTMLElement;
          return {
            cls: reg.className, shortCls: short.className,
            overflowY: cs.overflowY, maxH: parseFloat(cs.maxHeight), h: rg.height, scrollH: reg.scrollHeight, clientH: reg.clientHeight,
            top: rg.top, bottom: rg.bottom, barBottom: bar.getBoundingClientRect().bottom, vh: innerHeight,
            pos: ths.position, bg: ths.backgroundColor, thTopBefore: before, thTopAfter: th.getBoundingClientRect().top - reg.getBoundingClientRect().top,
            firstRowAbove: first.getBoundingClientRect().bottom <= reg.getBoundingClientRect().top + th.getBoundingClientRect().height + 1,
            scrolled: reg.scrollTop,
            tab: reg.getAttribute("tabindex"), shortOverflowY: getComputedStyle(short).overflowY, shortMax: getComputedStyle(short).maxHeight, shortScrolls: short.scrollHeight > short.clientHeight + 1,
            thBorder: ths.borderBottomWidth, label: reg.getAttribute("aria-label"),
          };
        });
        expect(m.cls).toContain("md-tall");
        expect(m.shortCls).not.toContain("md-tall");
        expect(m.overflowY).toBe("auto");
        expect(m.maxH).toBeLessThanOrEqual(m.vh * 0.7 + 1);
        expect(m.scrollH).toBeGreaterThan(m.clientH + 1);
        // The whole region fits between the bar and the foot of the screen: its header is never under the bar.
        expect(m.top).toBeGreaterThanOrEqual(m.barBottom - 1);
        expect(m.bottom).toBeLessThanOrEqual(m.vh + 1);
        expect(m.pos).toBe("sticky");
        expect(m.bg).not.toBe("rgba(0, 0, 0, 0)");
        expect(m.scrolled).toBeGreaterThan(100);
        expect(Math.abs(m.thTopBefore)).toBeLessThan(1.5);
        expect(Math.abs(m.thTopAfter)).toBeLessThan(1.5);
        expect(m.firstRowAbove).toBe(true);
        // It scrolls, so a keyboard can reach it, and it is named.
        expect(m.tab).toBe("0");
        expect(m.label).toMatch(/^Table: Name, Qty/);
        // Twelve rows is the plain region.
        expect(m.shortMax).toBe("none");
        expect(m.shortScrolls).toBe(false);
        expect(m.thBorder).toBe("1px");
        expect(errs).toEqual([]);
        await shot(page, `table-sticky-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("a wide and tall table still scrolls sideways, and the header keeps its place at both scrolls", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TALL });
    try {
      const m = await page.evaluate(async () => {
        const reg = document.querySelector('[data-record-id="c-wtall"] .md-table') as HTMLElement;
        reg.scrollIntoView({ block: "start" });
        await new Promise((r) => setTimeout(r, 150));
        reg.scrollLeft = 300; reg.scrollTop = 200;
        await new Promise((r) => setTimeout(r, 100));
        const th = reg.querySelector("th") as HTMLElement;
        return { sw: reg.scrollWidth > reg.clientWidth + 1, left: reg.scrollLeft, top: reg.scrollTop, thTop: th.getBoundingClientRect().top - reg.getBoundingClientRect().top, thBottom: th.getBoundingClientRect().bottom, rowTop: (reg.querySelector("tbody tr") as HTMLElement).getBoundingClientRect().top, tab: reg.getAttribute("tabindex") };
      });
      expect(m.sw).toBe(true);
      expect(m.left).toBeGreaterThan(100);
      expect(m.top).toBeGreaterThan(100);
      expect(Math.abs(m.thTop)).toBeLessThan(1.5);
      expect(m.tab).toBe("0");
    } finally { await ctx.close(); }
  });

  it("Tab reaches a table that only scrolls up and down, a ring shows, and the arrow keys scroll it", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TALL });
    try {
      const names: string[] = [];
      for (let i = 0; i < 40 && names.length < 1; i++) {
        await page.keyboard.press("Tab");
        const on = await page.evaluate(() => { const a = document.activeElement; return a?.classList.contains("md-table") ? a.getAttribute("aria-label") : null; });
        if (on) names.push(on);
      }
      expect(names[0]).toMatch(/^Table: Name, Qty/);
      const before = await page.evaluate(() => document.activeElement!.scrollTop);
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.activeElement!.scrollTop)).toBeGreaterThan(before);
    } finally { await ctx.close(); }
  });

  it("print: no height cap, no sticky header, every row on the page", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TALL, print: true });
    try {
      const m = await page.evaluate(() => {
        const reg = document.querySelector('[data-record-id="c-tall"] .md-table') as HTMLElement;
        const th = reg.querySelector("th") as HTMLElement;
        return { max: getComputedStyle(reg).maxHeight, ov: getComputedStyle(reg).overflowY, pos: getComputedStyle(th).position, fits: reg.scrollHeight <= reg.clientHeight + 1, head: getComputedStyle(reg.querySelector("thead")!).display };
      });
      expect(m).toEqual({ max: "none", ov: "visible", pos: "static", fits: true, head: "table-header-group" });
    } finally { await ctx.close(); }
  });

  it("forced colours: the sticky header keeps an opaque page-colour fill and its rule", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TALL });
    try {
      await page.emulateMedia({ forcedColors: "active" });
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const th = document.querySelector('[data-record-id="c-tall"] .md-table th') as HTMLElement;
        const cs = getComputedStyle(th);
        return { bg: cs.backgroundColor, pos: cs.position, rule: cs.borderBottomStyle, ruleW: cs.borderBottomWidth, ruleC: cs.borderBottomColor };
      });
      expect(m.pos).toBe("sticky");
      expect(m.bg).not.toBe("rgba(0, 0, 0, 0)");
      expect(m.rule).toBe("solid");
      expect(m.ruleC).not.toBe("rgba(0, 0, 0, 0)");
    } finally { await ctx.close(); }
  });
});
