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

async function open(w: number, scheme: "light" | "dark", opts: { print?: boolean; src?: string; hash?: string; ctx?: Record<string, unknown> } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-table-")), "d.md");
  writeFileSync(file, opts.src ?? SRC);
  const s = await startServer({ file, port: 0, author: false });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", ...opts.ctx });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/${opts.hash ?? "#lens=po&depth=all"}`);
  await page.waitForTimeout(300);
  if (opts.print) { await page.emulateMedia({ media: "print" }); await page.waitForTimeout(200); }
  return { ctx, page, errs };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: true }) : Promise.resolve();
/** What the reader sees on screen (the region under the sticky bar), not the whole page. */
const view = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name) }) : Promise.resolve();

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
      // Inside the region: the edge fade is a mask, which would cut a ring drawn outside it.
      expect(ring).toEqual({ w: "2px", st: "solid", off: "-2px" });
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
      // Its sort buttons are out of the tab order too: a hidden control never takes focus.
      expect(await page.evaluate(() => [...document.querySelectorAll(".md-table .ts-b")].map((b) => b.getAttribute("tabindex")))).toEqual(["-1", "-1", "-1", "-1"]);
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
        await view(page, `table-sticky-${w}-${scheme}.png`);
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

// Sorting: a header is a button, the rows move, nothing is stored, and the page without script is a plain table.
const SRC_SORT = `---
title: Sort
sections:
  - id: s
    title: Numbers
---

:::claim{id=c-sort section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Bookings by item.

| Item | Bookings | Price | Updated | Share | Note |
|:--|--:|--:|:--|--:|:--|
| Pear | 1,204 | $1,200.50 | 8 Dec 2026 | 45% | b |
| apple | 987 | $900 | 1 Jan 2025 | 9% | |
| Fig | 12,500 | $12 | 15 Mar 2026 | 100% | n/a |
| Date | 3 | $3,000 | 2026-02-03 | 0.5% | x |
| Kiwi | | — | | 12 % | y |
| Plum | 987 | $900 | 3 Mar 2026 | 9% | z |
:::

:::claim{id=c-link section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
A linked header.

| [Item](https://example.com/i) | Qty |
|:--|--:|
| a | 2 |
| b | 1 |
:::

:::claim{id=c-one section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
One row.

| Item | Qty |
|:--|--:|
| a | 2 |
:::

:::claim{id=c-tall section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Thirty rows.

| Name | Qty | Mod | Note |
|:--|--:|--:|:--|
${Array.from({ length: 30 }, (_, i) => TALL_ROW(i + 1)).join("\n")}
:::
`;
const ITEMS = ["Pear", "apple", "Fig", "Date", "Kiwi", "Plum"];
const rowsOf = (page: any, id = "c-sort", col = 0): Promise<string[]> => page.evaluate(([rid, c]: [string, number]) => [...document.querySelectorAll(`[data-record-id="${rid}"] .md-table tbody tr`)].map((tr) => ((tr as HTMLTableRowElement).cells[c] as HTMLElement).textContent!.trim()), [id, col]);
const btn = (page: any, name: string, id = "c-sort") => page.locator(`[data-record-id="${id}"] .md-table thead button`, { hasText: name }).first();
const sortOf = (page: any, id = "c-sort"): Promise<(string | null)[]> => page.evaluate((rid: string) => [...document.querySelectorAll(`[data-record-id="${rid}"] .md-table thead th`)].map((th) => th.getAttribute("aria-sort")), id);

describe.skipIf(!canRun)("sortable columns in Chrome", () => {
  it("with script off the table is a plain table: no button, no aria-sort, rows as written", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT, ctx: { javaScriptEnabled: false } });
    try {
      expect(await page.locator(".md-table button").count()).toBe(0);
      expect(await page.locator("[aria-sort]").count()).toBe(0);
      expect(await rowsOf(page)).toEqual(ITEMS);
      expect(await page.locator('[data-record-id="c-sort"] .md-table th').count()).toBe(6);
    } finally { await ctx.close(); }
  });

  it("each header with plain text is a button named by its text; a linked header, and a table of one row, are left alone", async () => {
    const { ctx, page, errs } = await open(1440, "light", { src: SRC_SORT });
    try {
      const m = await page.evaluate(() => {
        const names = (id: string) => [...document.querySelectorAll(`[data-record-id="${id}"] .md-table thead th`)].map((th) => { const b = th.querySelector("button"); return b ? { name: b.textContent!.trim(), type: b.getAttribute("type"), th: th.getAttribute("scope"), sort: th.getAttribute("aria-sort") } : null; });
        return { sort: names("c-sort"), link: names("c-link"), one: names("c-one") };
      });
      expect(m.sort.map((x) => x && x.name)).toEqual(["Item", "Bookings", "Price", "Updated", "Share", "Note"]);
      expect(m.sort.every((x) => x && x.type === "button" && x.th === "col" && x.sort === null)).toBe(true);
      expect(await page.evaluate(() => [...document.querySelectorAll('[data-record-id="c-sort"] .ts-b')].every((b) => !b.hasAttribute("tabindex")))).toBe(true);
      expect(m.link[0]).toBeNull();
      expect(m.link[1]).toMatchObject({ name: "Qty" });
      expect(m.one).toEqual([null, null]);
      expect(await page.locator('[data-record-id="c-link"] thead a[href="https://example.com/i"]').count()).toBe(1);
      // A plain header beside a button sits on the same line as its label.
      const mid = await page.evaluate(() => { const c = (e: Element) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }; const t = document.querySelector('[data-record-id="c-link"] thead'); return Math.abs(c(t!.querySelector("a")!) - c(t!.querySelector("button")!)); });
      expect(mid).toBeLessThan(3);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("clicking cycles none, ascending, descending, none; aria-sort is on the one sorted header", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      const b = btn(page, "Bookings");
      await b.click();
      expect(await sortOf(page)).toEqual([null, "ascending", null, null, null, null]);
      expect(await rowsOf(page)).toEqual(["Date", "apple", "Plum", "Pear", "Fig", "Kiwi"]);
      await b.click();
      expect(await sortOf(page)).toEqual([null, "descending", null, null, null, null]);
      expect(await rowsOf(page)).toEqual(["Fig", "Pear", "apple", "Plum", "Date", "Kiwi"]);
      await b.click();
      expect(await sortOf(page)).toEqual([null, null, null, null, null, null]);
      expect(await rowsOf(page)).toEqual(ITEMS);
      // Another column starts at ascending and clears the first.
      await b.click();
      await btn(page, "Price").click();
      expect(await sortOf(page)).toEqual([null, null, "ascending", null, null, null]);
      expect(await rowsOf(page)).toEqual(["Fig", "apple", "Plum", "Pear", "Date", "Kiwi"]);
    } finally { await ctx.close(); }
  });

  it("numbers, dates, text and percent sort as what they are; an empty cell is last either way; ties keep the written order", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      await btn(page, "Item").click();
      expect(await rowsOf(page)).toEqual(["apple", "Date", "Fig", "Kiwi", "Pear", "Plum"]);
      await btn(page, "Updated").click();
      expect(await rowsOf(page)).toEqual(["apple", "Date", "Plum", "Fig", "Pear", "Kiwi"]);
      await btn(page, "Updated").click();
      expect(await rowsOf(page)).toEqual(["Pear", "Fig", "Plum", "Date", "apple", "Kiwi"]);
      await btn(page, "Share").click();
      expect(await rowsOf(page)).toEqual(["Date", "apple", "Plum", "Kiwi", "Pear", "Fig"]);
      await btn(page, "Share").click();
      expect(await rowsOf(page)).toEqual(["Fig", "Pear", "Kiwi", "apple", "Plum", "Date"]);
      // The Note column: empty and n/a are last in both directions.
      await btn(page, "Note").click();
      expect(await rowsOf(page, "c-sort", 5)).toEqual(["b", "x", "y", "z", "", "n/a"]);
      await btn(page, "Note").click();
      expect(await rowsOf(page, "c-sort", 5)).toEqual(["z", "y", "x", "b", "", "n/a"]);
    } finally { await ctx.close(); }
  });

  it("keyboard: Enter and Space sort, focus stays on the button, and the sort is said", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      const b = btn(page, "Bookings");
      await b.focus();
      await page.keyboard.press("Enter");
      expect(await sortOf(page)).toEqual([null, "ascending", null, null, null, null]);
      expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe("Bookings");
      await page.waitForTimeout(120);
      expect(await page.locator("#live").textContent()).toBe("Sorted by Bookings, ascending");
      await page.keyboard.press("Space");
      expect(await sortOf(page)).toEqual([null, "descending", null, null, null, null]);
      await page.waitForTimeout(120);
      expect(await page.locator("#live").textContent()).toBe("Sorted by Bookings, descending");
      await page.keyboard.press("Enter");
      expect(await sortOf(page)).toEqual([null, null, null, null, null, null]);
      await page.waitForTimeout(120);
      expect(await page.locator("#live").textContent()).toBe("Back to the written order");
      // Tab walks the headers in order.
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe("Price");
    } finally { await ctx.close(); }
  });

  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: header buttons are 44px both ways, the ring shows inside the region, the page does not scroll sideways`, async () => {
      const { ctx, page, errs } = await open(w, scheme, { src: SRC_SORT });
      try {
        await btn(page, "Bookings").click();
        await page.keyboard.press("Tab");
        await page.waitForTimeout(100);
        const m = await page.evaluate(() => {
          const reg = document.querySelector('[data-record-id="c-sort"] .md-table') as HTMLElement;
          const boxes = [...reg.querySelectorAll("thead button")].map((b) => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height }; });
          const f = document.activeElement as HTMLElement;
          const cs = getComputedStyle(f);
          const fr = f.getBoundingClientRect(), rr = reg.getBoundingClientRect();
          const ring = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
          const th = reg.querySelector("th") as HTMLElement;
          return { boxes, focus: f.tagName, ow: cs.outlineWidth, os: cs.outlineStyle, oo: cs.outlineOffset, ringInside: fr.left - ring >= rr.left - 0.5 && fr.top - ring >= rr.top - 0.5, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, headH: th.getBoundingClientRect().height, cursor: getComputedStyle(reg.querySelector("thead button")!).cursor, tdSize: getComputedStyle(reg.querySelector("td")!).fontSize };
        });
        expect(m.focus).toBe("BUTTON");
        expect(m.boxes.length).toBe(6);
        for (const b of m.boxes) { expect(b.w).toBeGreaterThanOrEqual(43.5); expect(b.h).toBeGreaterThanOrEqual(43.5); }
        expect(m.ow).toBe("2px"); expect(m.os).toBe("solid"); expect(m.oo).toBe("-2px");
        expect(m.ringInside).toBe(true);
        expect(m.headH).toBeLessThanOrEqual(48);
        expect(m.cursor).toBe("pointer");
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(m.tdSize).toBe("14px");
        expect(errs).toEqual([]);
        await shot(page, `table-sort-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("sorting is reader state: nothing is stored, the address does not change, and a reload puts the rows back", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      const before = await page.evaluate(() => ({ url: location.href, ls: JSON.stringify({ ...localStorage }), ss: JSON.stringify({ ...sessionStorage }), hist: history.length }));
      await btn(page, "Item").click();
      await btn(page, "Item").click();
      expect(await rowsOf(page)).toEqual(["Plum", "Pear", "Kiwi", "Fig", "Date", "apple"]);
      const after = await page.evaluate(() => ({ url: location.href, ls: JSON.stringify({ ...localStorage }), ss: JSON.stringify({ ...sessionStorage }), hist: history.length }));
      expect(after).toEqual(before);
      await page.reload();
      await page.waitForTimeout(300);
      expect(await rowsOf(page)).toEqual(ITEMS);
      expect(await sortOf(page)).toEqual([null, null, null, null, null, null]);
    } finally { await ctx.close(); }
  });

  it("print shows the rows as written, and the sort comes back after", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      await btn(page, "Item").click();
      expect(await rowsOf(page)).toEqual(["apple", "Date", "Fig", "Kiwi", "Pear", "Plum"]);
      await page.emulateMedia({ media: "print" });
      await page.waitForTimeout(150);
      expect(await rowsOf(page)).toEqual(ITEMS);
      const p = await page.evaluate(() => ({ car: getComputedStyle(document.querySelector(".ts-i")!).display, btnH: getComputedStyle(document.querySelector(".md-table thead button")!).minHeight }));
      expect(p.car).toBe("none");
      await page.emulateMedia({ media: "screen" });
      await page.waitForTimeout(150);
      expect(await rowsOf(page)).toEqual(["apple", "Date", "Fig", "Kiwi", "Pear", "Plum"]);
      expect(await sortOf(page)).toEqual(["ascending", null, null, null, null, null]);
    } finally { await ctx.close(); }
  });

  it("a table drawn again (the author page re-renders a body) gets its buttons again, and the sort starts clean", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      await btn(page, "Bookings").click();
      await page.evaluate(() => {
        const reg = document.querySelector('[data-record-id="c-sort"] .md-table') as HTMLElement;
        const fresh = reg.cloneNode(true) as HTMLElement;
        fresh.querySelectorAll("thead th").forEach((th) => { th.removeAttribute("aria-sort"); th.classList.remove("ts-th"); const b = th.querySelector("button"); if (b) { b.querySelector(".ts-i")?.remove(); b.replaceWith(...b.childNodes); } });
        reg.replaceWith(fresh);
      });
      await page.waitForTimeout(200);
      expect(await page.locator('[data-record-id="c-sort"] .md-table thead button').count()).toBe(6);
      expect(await sortOf(page)).toEqual([null, null, null, null, null, null]);
    } finally { await ctx.close(); }
  });

  it("a tall table sorts too, keeps its header at the top of the region, and the region keeps its name and tab stop", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      const reg = page.locator('[data-record-id="c-tall"] .md-table');
      const label = await reg.getAttribute("aria-label");
      await btn(page, "Qty", "c-tall").click();
      await btn(page, "Qty", "c-tall").click();
      expect((await rowsOf(page, "c-tall")).slice(0, 3)).toEqual(["Row 30", "Row 29", "Row 28"]);
      const m = await page.evaluate(async () => {
        const r = document.querySelector('[data-record-id="c-tall"] .md-table') as HTMLElement;
        r.scrollTop = 300;
        await new Promise((x) => setTimeout(x, 100));
        const th = r.querySelector("th") as HTMLElement;
        return { top: th.getBoundingClientRect().top - r.getBoundingClientRect().top, tab: r.getAttribute("tabindex"), label: r.getAttribute("aria-label") };
      });
      expect(Math.abs(m.top)).toBeLessThan(1.5);
      expect(m.tab).toBe("0");
      expect(m.label).toBe(label);
    } finally { await ctx.close(); }
  });

  it("forced colours: the button, the carets and the ring stay visible without a fill", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      await page.emulateMedia({ forcedColors: "active" });
      await btn(page, "Bookings").click();
      await page.keyboard.press("Tab");
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const th = document.querySelectorAll('[data-record-id="c-sort"] thead th')[1] as HTMLElement;
        const up = getComputedStyle(th.querySelector(".ts-i")!, "::before");
        const down = getComputedStyle(th.querySelector(".ts-i")!, "::after");
        const other = getComputedStyle(document.querySelectorAll('[data-record-id="c-sort"] thead .ts-i')[2]!, "::before");
        const f = getComputedStyle(document.activeElement!);
        return { upBg: up.backgroundColor, upVis: up.visibility, downVis: down.visibility, otherBg: other.backgroundColor, otherVis: other.visibility, ow: f.outlineWidth, os: f.outlineStyle, oc: f.outlineColor, fadj: up.forcedColorAdjust };
      });
      expect(m.upBg).not.toBe("rgba(0, 0, 0, 0)");
      expect(m.upVis).toBe("visible");
      expect(m.downVis).toBe("hidden");
      expect(m.otherBg).not.toBe("rgba(0, 0, 0, 0)");
      expect(m.otherVis).toBe("visible");
      expect(m.os).toBe("solid"); expect(m.ow).toBe("2px");
      expect(m.oc).not.toBe("rgba(0, 0, 0, 0)");
    } finally { await ctx.close(); }
  });

  it("reduced motion: the header buttons do not animate", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_SORT });
    try {
      const m = await page.evaluate(() => { const b = document.querySelector(".md-table thead button")!; const c = getComputedStyle(b); const i = getComputedStyle(b.querySelector(".ts-i")!, "::before"); return { b: c.transitionDuration, i: i.transitionDuration, anim: c.animationName }; });
      expect(m.b).toBe("0s");
      expect(m.i).toBe("0s");
      expect(m.anim).toBe("none");
    } finally { await ctx.close(); }
  });
});

// Totals row: the last row, when its first cell says Total or Totals, is a tfoot: pinned at the foot of a tall region, never sorted.
const SRC_TOTAL = `---
title: Totals
sections:
  - id: s
    title: Numbers
---

:::claim{id=c-tt section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Twenty rows and a total.

| Name | Qty | Price |
|:--|--:|--:|
${Array.from({ length: 20 }, (_, i) => `| Row ${i + 1} | ${(i * 7) % 23} | $${(i * 13) % 31} |`).join("\n")}
| **Total** | 999 | $1,000 |
:::

:::claim{id=c-ts section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
Four rows and a total.

| Name | Qty | Price |
|:--|--:|--:|
| b | 2 | $2 |
| a | 1 | $1 |
| c | 3 | $3 |
| d | 4 | $4 |
| Totals | 10 | $10 |
:::
`;
const tailOf = (page: any, id: string): Promise<{ body: string[]; foot: string[] }> => page.evaluate((rid: string) => { const t = document.querySelector(`[data-record-id="${rid}"] .md-table table`) as HTMLTableElement; return { body: [...t.tBodies[0]!.rows].map((r) => r.cells[0]!.textContent!.trim()), foot: t.tFoot ? [...t.tFoot.rows].map((r) => r.cells[0]!.textContent!.trim()) : [] }; }, id);

describe.skipIf(!canRun)("totals row in Chrome", () => {
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the totals row stays pinned at the foot of the scroll region, and the header at the top`, async () => {
      const { ctx, page, errs } = await open(w, scheme, { src: SRC_TOTAL });
      try {
        const m = await page.evaluate(async () => {
          const reg = document.querySelector('[data-record-id="c-tt"] .md-table') as HTMLElement;
          reg.scrollIntoView({ block: "start" });
          await new Promise((r) => setTimeout(r, 150));
          const td = reg.querySelector("tfoot td") as HTMLElement;
          const gap = () => reg.getBoundingClientRect().top + reg.clientHeight - td.getBoundingClientRect().bottom;
          const at0 = { gap: gap(), scrolls: reg.scrollHeight > reg.clientHeight + 1 };
          reg.scrollTop = 200;
          await new Promise((r) => setTimeout(r, 80));
          const mid = gap();
          reg.scrollTop = reg.scrollHeight;
          await new Promise((r) => setTimeout(r, 80));
          const end = gap();
          const cs = getComputedStyle(td);
          const th = reg.querySelector("th") as HTMLElement;
          return { at0, mid, end, pos: cs.position, bg: cs.backgroundColor, topW: cs.borderTopWidth, topS: cs.borderTopStyle, weight: cs.fontWeight, thTop: th.getBoundingClientRect().top - reg.getBoundingClientRect().top, tab: reg.getAttribute("tabindex"), last: (reg.querySelector("tfoot tr") as HTMLElement).getBoundingClientRect().height };
        });
        expect(m.at0.scrolls).toBe(true);
        expect(Math.abs(m.at0.gap)).toBeLessThan(1.5);
        expect(Math.abs(m.mid)).toBeLessThan(1.5);
        expect(Math.abs(m.end)).toBeLessThan(1.5);
        expect(m.pos).toBe("sticky");
        expect(m.bg).not.toBe("rgba(0, 0, 0, 0)");
        expect(m.topW).toBe("1px"); expect(m.topS).toBe("solid");
        expect(Number(m.weight)).toBeGreaterThanOrEqual(600);
        expect(Math.abs(m.thTop)).toBeLessThan(1.5);
        expect(m.tab).toBe("0");
        expect(m.last).toBeGreaterThanOrEqual(24);
        expect(errs).toEqual([]);
        await page.evaluate(() => { (document.querySelector('[data-record-id="c-tt"] .md-table') as HTMLElement).scrollTop = 150; });
        await page.waitForTimeout(100);
        await view(page, `table-totals-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("a short table: the totals row is the last row, in the foot, nothing sticky about it", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TOTAL });
    try {
      const m = await page.evaluate(() => { const r = document.querySelector('[data-record-id="c-ts"] .md-table') as HTMLElement; const td = r.querySelector("tfoot td") as HTMLElement; const rows = [...r.querySelectorAll("tr")]; return { pos: getComputedStyle(td).position, last: rows[rows.length - 1]!.contains(td), cls: r.className }; });
      expect(m).toEqual({ pos: "static", last: true, cls: "md-table" });
    } finally { await ctx.close(); }
  });

  it("sorting never moves it: it is the last row, ascending, descending and back, and the rows above sort without it", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TOTAL });
    try {
      const sorts = async (id: string, name: string) => { await btn(page, name, id).click(); return tailOf(page, id); };
      expect(await sorts("c-ts", "Qty")).toEqual({ body: ["a", "b", "c", "d"], foot: ["Totals"] });
      expect(await sorts("c-ts", "Qty")).toEqual({ body: ["d", "c", "b", "a"], foot: ["Totals"] });
      expect(await sorts("c-ts", "Name")).toEqual({ body: ["a", "b", "c", "d"], foot: ["Totals"] });
      await btn(page, "Name", "c-ts").click();
      expect(await tailOf(page, "c-ts")).toEqual({ body: ["d", "c", "b", "a"], foot: ["Totals"] });
      await btn(page, "Name", "c-ts").click();
      expect(await tailOf(page, "c-ts")).toEqual({ body: ["b", "a", "c", "d"], foot: ["Totals"] });
      // A column where the total would sort first (999 is the biggest) or last.
      const t = await sorts("c-tt", "Price");
      expect(t.foot).toEqual(["Total"]);
      expect(t.body.length).toBe(20);
      expect(t.body).not.toContain("Total");
      expect((await sorts("c-tt", "Price")).foot).toEqual(["Total"]);
    } finally { await ctx.close(); }
  });

  it("with script off the totals row is still the last row, in the foot", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TOTAL, ctx: { javaScriptEnabled: false } });
    try {
      expect(await tailOf(page, "c-ts")).toEqual({ body: ["b", "a", "c", "d"], foot: ["Totals"] });
      expect(await page.locator("tfoot button").count()).toBe(0);
    } finally { await ctx.close(); }
  });

  it("print: the totals row is drawn once, after the last row, not repeated on each page; sorted or not", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TOTAL });
    try {
      await btn(page, "Qty", "c-ts").click();
      await btn(page, "Qty", "c-ts").click();
      await page.emulateMedia({ media: "print" });
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => { const r = document.querySelector('[data-record-id="c-ts"] .md-table') as HTMLElement; const t = r.querySelector("table") as HTMLTableElement; const td = r.querySelector("tfoot td") as HTMLElement; const tall = document.querySelector('[data-record-id="c-tt"] tfoot td') as HTMLElement; return { disp: getComputedStyle(t.tFoot!).display, pos: getComputedStyle(tall).position, rows: [...t.rows].map((x) => x.cells[0]!.textContent!.trim()), bt: getComputedStyle(td).borderTopColor }; });
      expect(m.disp).toBe("table-row-group");
      expect(m.pos).toBe("static");
      expect(m.rows).toEqual(["Name", "b", "a", "c", "d", "Totals"]);
      expect(m.bt).toBe("rgb(0, 0, 0)");
    } finally { await ctx.close(); }
  });

  it("forced colours: the pinned totals row keeps an opaque page-colour fill and its rule", async () => {
    const { ctx, page } = await open(1440, "light", { src: SRC_TOTAL });
    try {
      await page.emulateMedia({ forcedColors: "active" });
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('[data-record-id="c-tt"] tfoot td')!); return { pos: cs.position, bg: cs.backgroundColor, s: cs.borderTopStyle, c: cs.borderTopColor }; });
      expect(m.pos).toBe("sticky");
      expect(m.bg).not.toBe("rgba(0, 0, 0, 0)");
      expect(m.s).toBe("solid");
      expect(m.c).not.toBe("rgba(0, 0, 0, 0)");
    } finally { await ctx.close(); }
  });
});
