// Chart interaction in real Chrome: the legend toggle, the pinned tooltip, the jump to the data table, stacked and
// area charts. Keyboard and pointer, 390 and 1440, light and dark. Screenshots go to $DOCTO_SHOTS when it is set.
// Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

export const SRC = `---
title: Chart interaction
sections:
  - id: s
    title: Orders
---

:::chart{id=ch-bar section=s depth=detail x=week y=orders unit=orders compare=last compare-label="Last year" overlay=rate overlay-label="Refund rate" overlay-unit=% source=src caption="Orders a week" status=approved}
\`\`\`csv
week,orders,last,rate
20 Oct,110,90,1.5
27 Oct,310,120,4
3 Nov,440,100,5.25
10 Nov,380,210,3
17 Nov,520,260,2.5
\`\`\`
\`\`\`annotations
27 Oct | Bank mandate goes live
\`\`\`
:::

:::chart{id=ch-line section=s depth=detail kind=line x=week y=orders unit=orders compare=last compare-label="Last year" caption="Orders, as a line" status=approved}
\`\`\`csv
week,orders,last
20 Oct,110,90
27 Oct,310,120
3 Nov,440,100
10 Nov,380,210
\`\`\`
:::

:::chart{id=ch-rows section=s depth=detail x=team y=score unit=points compare=last compare-label="Last quarter" caption="Score by team" status=approved}
\`\`\`csv
team,score,last
${Array.from({ length: 14 }, (_, i) => `Team ${i + 1},${10 + ((i * 7) % 40)},${5 + ((i * 5) % 30)}`).join("\n")}
\`\`\`
:::

:::evidence{id=src section=s for=ch-bar src="orders.csv"}
Export.
:::
`;

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("chart interaction tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

/** Serve `src` and open it at `w` wide; the caller closes the context. */
export async function open(src: string, w: number, scheme: "light" | "dark" = "light", extra: Record<string, unknown> = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-chart-i-")), "d.md");
  writeFileSync(file, src);
  const s = await startServer({ file, port: 0, answerer: null, author: true });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, ...extra });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=eng`);
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}

describe("fixture", () => {
  it("parses", () => { expect(parseDoc(SRC, "c.md").errors).toEqual([]); });
});

describe.skipIf(!canRun)("legend toggle, in Chrome", () => {
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: a click, Enter and Space hide and show a series; hidden marks take no room and nothing moves`, async () => {
      const { ctx, page, errs } = await open(SRC, w, scheme);
      try {
        const fig = page.locator("#rec-ch-bar figure.chart");
        const box = async () => fig.evaluate((f: Element) => { const r = f.getBoundingClientRect(); return [Math.round(r.height), Math.round(f.querySelector(".chp-plot")!.getBoundingClientRect().height)]; });
        const before = await box();
        const btn = (s: string) => fig.locator(`.ch-key button[data-ser="${s}"]`);
        expect(await btn("c").getAttribute("aria-pressed")).toBe("true");
        // Pointer.
        await btn("c").click();
        expect(await btn("c").getAttribute("aria-pressed")).toBe("false");
        expect(await fig.locator(".chp-cmp").first().isVisible()).toBe(false);
        expect(await fig.locator(".chp-bar").first().isVisible()).toBe(true);
        // Keyboard: focus the overlay entry, Enter hides, Space shows.
        await btn("o").focus();
        await page.keyboard.press("Enter");
        expect(await btn("o").getAttribute("aria-pressed")).toBe("false");
        expect(await fig.locator(".chp-ov").first().isVisible()).toBe(false);
        expect(await fig.locator(".chp-ax2").isVisible()).toBe(false);
        // The tooltip of a column no longer lists a hidden series.
        await fig.locator(".chp-col").nth(1).hover();
        const tip = await fig.locator(".chp-col").nth(1).locator(".chp-tip").innerText();
        expect(tip).toContain("310 orders");
        expect(tip).not.toContain("Last year");
        expect(tip).not.toContain("Refund rate");
        await page.keyboard.press("Space");
        expect(await btn("o").getAttribute("aria-pressed")).toBe("true");
        expect(await fig.locator(".chp-ov").first().isVisible()).toBe(true);
        await btn("c").click();
        expect(await fig.locator(".chp-cmp").first().isVisible()).toBe(true);
        // The chart did not change size while series came and went.
        expect(await box()).toEqual(before);
        // The last series on show stays on show.
        await btn("c").click();
        await btn("o").click();
        await btn("m").click({ force: true });
        expect(await btn("m").getAttribute("aria-pressed")).toBe("true");
        expect(await btn("m").getAttribute("aria-disabled")).toBe("true");
        // Every target is 44px on a phone.
        if (w < 700) for (const b of await fig.locator(".ch-key button").all()) { const r = await b.boundingBox(); expect(r!.height).toBeGreaterThanOrEqual(43.5); expect(r!.width).toBeGreaterThanOrEqual(43.5); }
        // A line chart: the hidden series' polyline goes, the data table keeps every number.
        const line = page.locator("#rec-ch-line figure.chart");
        await line.locator('.ch-key button[data-ser="c"]').click();
        expect(await line.locator(".chp-l-cmp").count()).toBe(1);
        expect(await line.locator(".chp-l-cmp").evaluate((e: Element) => getComputedStyle(e).display)).toBe("none");
        await line.locator("details.ch-data > summary").click();
        expect(await line.locator("details.ch-data thead th").allInnerTexts()).toContain("Last year (orders)");
        // The row layout (more than 12 bars): the comparison outline goes, its place stays.
        const rows = page.locator("#rec-ch-rows figure.chart");
        const h0 = await rows.evaluate((f: Element) => f.getBoundingClientRect().height);
        await rows.locator('.ch-key button[data-ser="m"]').click();
        expect(await rows.locator(".ch-val").first().evaluate((e: Element) => getComputedStyle(e).visibility)).toBe("hidden");
        expect(await rows.locator(".ch-bar").first().evaluate((e: Element) => getComputedStyle(e).display)).toBe("none");
        await rows.locator('.ch-key button[data-ser="m"]').click();
        await rows.locator('.ch-key button[data-ser="c"]').click();
        expect(await rows.locator(".ch-cmp").first().evaluate((e: Element) => getComputedStyle(e).display)).toBe("none");
        expect(await rows.evaluate((f: Element) => f.getBoundingClientRect().height)).toBe(h0);
        // Nothing is stored: a reload shows every series again.
        await page.reload();
        await page.waitForTimeout(200);
        expect(await page.locator('#rec-ch-bar .ch-key button[aria-pressed="false"]').count()).toBe(0);
        expect(errs).toEqual([]);
        if (process.env.DOCTO_SHOTS) {
          await page.locator('#rec-ch-bar .ch-key button[data-ser="c"]').click();
          await page.screenshot({ path: join(process.env.DOCTO_SHOTS, `chart-legend-${w}-${scheme}.png`), fullPage: true });
        }
      } finally { await ctx.close(); }
    });
  }
});

describe.skipIf(!canRun)("pinned tooltip and jump to the data table, in Chrome", () => {
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: click, Enter and Esc; the pin moves nothing; the row is found and flashed`, async () => {
      const { ctx, page, errs } = await open(SRC, w, scheme);
      try {
        const fig = page.locator("#rec-ch-bar figure.chart");
        const col = (i: number) => fig.locator(".chp-col").nth(i);
        const shown = (i: number) => col(i).locator(".chp-tip").evaluate((t: Element) => getComputedStyle(t).display !== "none");
        const plot = () => fig.locator(".chp-plot").evaluate((p: Element) => { const r = p.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height), Math.round(r.left), Math.round(r.width)]; });
        expect(await shown(1)).toBe(false);
        const before = await plot();
        // A click pins the tooltip, opens the data table and flashes this bar's row, which is on screen.
        await col(1).click();
        expect(await col(1).getAttribute("class")).toContain("ch-pin");
        expect(await shown(1)).toBe(true);
        expect(await fig.locator("details.ch-data").evaluate((d: HTMLDetailsElement) => d.open)).toBe(true);
        const row = fig.locator('.ch-data tr[data-ci="1"]');
        expect(await row.getAttribute("class")).toContain("el-flash");
        expect(await row.innerText()).toContain("27 Oct");
        await page.waitForTimeout(700);
        expect(await row.evaluate((r: Element) => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })).toBe(true);
        // The plot did not move or change size.
        expect(await plot()).toEqual(before);
        // Moving the pointer away keeps the pin; hovering another bar shows its tooltip as well.
        await page.mouse.move(2, 2);
        expect(await shown(1)).toBe(true);
        await col(3).hover();
        expect(await shown(3)).toBe(true);
        expect(await shown(1)).toBe(true);
        // Esc lets go (the pointer is on another bar, so only that one stays open); a second press dismisses it too.
        await page.keyboard.press("Escape");
        expect(await col(1).getAttribute("class")).not.toContain("ch-pin");
        expect(await shown(1)).toBe(false);
        expect(await shown(3)).toBe(false);
        await page.mouse.move(2, 2);
        // Keyboard: Tab into the plot, Enter pins, the focus stays on the bar, an arrow moves on, Esc lets go.
        await col(0).focus();
        await page.keyboard.press("ArrowRight");
        expect(await col(1).evaluate((e: Element) => e === document.activeElement)).toBe(true);
        expect(await shown(1)).toBe(true);
        await page.keyboard.press("Enter");
        expect(await col(1).getAttribute("class")).toContain("ch-pin");
        await page.keyboard.press("ArrowRight");
        expect(await col(2).evaluate((e: Element) => e === document.activeElement)).toBe(true);
        expect(await shown(1)).toBe(true);
        await page.keyboard.press("Space");
        expect(await fig.locator(".ch-pin").count()).toBe(1);
        expect(await col(2).getAttribute("class")).toContain("ch-pin");
        expect(await col(2).evaluate((e: Element) => e === document.activeElement)).toBe(true);
        await page.keyboard.press("Escape");
        expect(await fig.locator(".ch-pin").count()).toBe(0);
        // Esc dismisses the tooltip focus opened, and it stays gone until focus moves.
        expect(await shown(2)).toBe(false);
        await page.keyboard.press("ArrowLeft");
        expect(await shown(1)).toBe(true);
        // Click elsewhere lets go.
        await col(0).click();
        expect(await fig.locator(".ch-pin").count()).toBe(1);
        await page.mouse.click(2, 300);
        expect(await fig.locator(".ch-pin").count()).toBe(0);
        // The flash goes by itself and the legend does not pin.
        await page.waitForTimeout(2000);
        expect(await fig.locator(".el-flash").count()).toBe(0);
        await fig.locator('.ch-key button[data-ser="c"]').click();
        expect(await fig.locator(".ch-pin").count()).toBe(0);
        // The long layout: a click flashes the data row, nothing is pinned.
        const rows = page.locator("#rec-ch-rows figure.chart");
        await rows.locator(".ch-row").nth(5).click();
        expect(await rows.locator(".ch-pin").count()).toBe(0);
        expect(await rows.locator('.ch-data tr[data-ci="5"]').getAttribute("class")).toContain("el-flash");
        expect(errs).toEqual([]);
        if (process.env.DOCTO_SHOTS) {
          await col(2).click();
          await page.waitForTimeout(150);
          await fig.scrollIntoViewIfNeeded();
          await page.screenshot({ path: join(process.env.DOCTO_SHOTS, `chart-pin-${w}-${scheme}.png`), fullPage: false });
        }
      } finally { await ctx.close(); }
    });
  }

  it("a tap pins, a tap elsewhere lets go (touch)", async () => {
    const { ctx, page, errs } = await open(SRC, 390, "light", { hasTouch: true, isMobile: true });
    try {
      const fig = page.locator("#rec-ch-bar figure.chart");
      await fig.locator(".chp-col").nth(2).tap();
      expect(await fig.locator(".ch-pin").count()).toBe(1);
      expect(await fig.locator(".chp-col").nth(2).locator(".chp-tip").evaluate((t: Element) => getComputedStyle(t).display)).toBe("block");
      await fig.locator(".chp-col").nth(0).tap();
      expect(await fig.locator(".ch-pin").getAttribute("data-ci")).toBe("0");
      await page.locator("h1").tap();
      expect(await fig.locator(".ch-pin").count()).toBe(0);
      // Legend targets are 44px.
      for (const b of await fig.locator(".ch-key button").all()) { const r = await b.boundingBox(); expect(r!.height).toBeGreaterThanOrEqual(43.5); }
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("forced colours: a pinned bar and a hidden series still show their state; print shows every series and no pin", async () => {
    const { ctx, page } = await open(SRC, 1440, "light", { forcedColors: "active" });
    try {
      const fig = page.locator("#rec-ch-bar figure.chart");
      await fig.locator('.ch-key button[data-ser="c"]').click();
      await fig.locator(".chp-col").nth(1).click();
      // Struck-through name and a faded swatch say "hidden" without colour.
      expect(await fig.locator('.ch-key button[data-ser="c"] > span').evaluate((e: Element) => getComputedStyle(e).textDecorationLine)).toBe("line-through");
      expect(await fig.locator('.ch-key button[data-ser="c"] > i').evaluate((e: Element) => getComputedStyle(e).opacity)).toBe("0.4");
      // The pin is outlined in a system colour (the inset shadow is dropped in forced colours).
      expect(await fig.locator(".chp-col").nth(1).evaluate((e: Element) => getComputedStyle(e).outlineStyle)).not.toBe("none");
    } finally { await ctx.close(); }
    const p2 = await open(SRC, 1440, "light");
    try {
      const fig = p2.page.locator("#rec-ch-bar figure.chart");
      await fig.locator('.ch-key button[data-ser="c"]').click();
      await fig.locator(".chp-col").nth(1).click();
      await p2.page.emulateMedia({ media: "print" });
      expect(await fig.locator(".chp-cmp").first().evaluate((e: Element) => getComputedStyle(e).display)).toBe("block");
      expect(await fig.locator(".chp-col").nth(1).evaluate((e: Element) => getComputedStyle(e).boxShadow)).toBe("none");
      expect(await fig.locator(".chp-col").nth(1).locator(".chp-tip").evaluate((e: Element) => getComputedStyle(e).display)).toBe("none");
    } finally { await p2.ctx.close(); }
  });
});

export const STACK_SRC = `---
title: Stacked and area
sections:
  - id: s
    title: Orders by channel
---

:::chart{id=st-bar section=s depth=detail kind=stacked x=week y=web unit=orders series="app,store,phone" source=src caption="Orders a week by channel" status=approved}
\`\`\`csv
week,web,app,store,phone
20 Oct,110,50,20,10
27 Oct,310,80,,30
3 Nov,240,120,40,15
10 Nov,180,150,60,25
17 Nov,220,210,80,40
\`\`\`
\`\`\`annotations
27 Oct | Bank mandate goes live
\`\`\`
:::

:::chart{id=st-area section=s depth=detail kind=area x=week y=web unit=orders series="app,store" caption="Orders a week, as an area" status=approved}
\`\`\`csv
week,web,app,store
W1,110,50,20
W2,310,80,30
W3,240,120,40
W4,180,150,60
W5,220,210,80
W6,260,230,90
W7,300,240,70
W8,280,250,60
\`\`\`
:::

:::chart{id=st-pct section=s depth=detail kind=stacked x=team y=done unit="%" series="doing,todo" n=size min-n=30 caption="Work by state" status=approved}
\`\`\`csv
team,done,doing,todo,size
Core,50,30,20,120
Web,20,30,50,18
Pay,70,10,20,60
\`\`\`
:::

:::chart{id=st-rows section=s depth=detail kind=stacked x=team y=a unit=points series="b,c" caption="Points by team" status=approved}
\`\`\`csv
team,a,b,c
Team 1,10,5,3
Team 2,12,4,
Team 3,8,9,1
Team 4,15,2,2
Team 5,9,9,9
Team 6,3,3,3
Team 7,20,1,1
Team 8,11,6,2
Team 9,7,7,7
Team 10,6,2,12
Team 11,14,3,3
Team 12,9,4,5
Team 13,10,10,2
Team 14,5,5,5
\`\`\`
:::

:::chart{id=st-one section=s depth=detail kind=area x=week y=orders unit=orders overlay=rate overlay-label=Refunds overlay-unit="%" caption="Orders as one area" status=approved}
\`\`\`csv
week,orders,rate
W1,110,1.5
W2,310,4
W3,240,3
W4,180,2
W5,220,2.5
\`\`\`
:::

:::evidence{id=src section=s for=st-bar src="orders.csv"}
Export.
:::
`;

describe("stack fixture", () => {
  it("parses", () => { expect(parseDoc(STACK_SRC, "c.md").errors).toEqual([]); });
});

describe.skipIf(!canRun)("stacked and area charts, in Chrome", () => {
  for (const w of [320, 390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: nothing scrolls sideways, layers stack up to their total, a hidden layer goes and the chart stays put`, async () => {
      const { ctx, page, errs } = await open(STACK_SRC, w, scheme, { reducedMotion: "reduce" });
      try {
        expect(await page.locator("figure.chart").count()).toBe(5);
        const m = await page.evaluate(() => {
          const out = [...document.querySelectorAll("figure.chart *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && !e.closest(".ch-data-wrap, .chp-tip")).map((e) => e.className || e.tagName).slice(0, 5);
          return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, out };
        });
        expect(m.out).toEqual([]);
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        // Layers: the stacked bar's second layer starts where the first ends, and the stack's top is at its total.
        const fig = page.locator("#rec-st-bar figure.chart");
        const col = fig.locator(".chp-col").nth(2);
        const boxes = await col.locator(".chp-seg").evaluateAll((l: Element[]) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top * 10) / 10, Math.round(r.bottom * 10) / 10]; }));
        expect(boxes).toHaveLength(4);
        for (let i = 1; i < boxes.length; i++) expect(Math.abs(boxes[i]![1]! - boxes[i - 1]![0]!)).toBeLessThan(0.6);
        // The total label sits above the stack's top, not on it.
        const v = await col.locator(".chp-v").evaluate((e: Element) => e.getBoundingClientRect().bottom);
        expect(v).toBeLessThanOrEqual(boxes[3]![0]! + 1);
        // Hide a layer: its boxes go, the layers left close up from the floor, and the total counts only what is on
        // (walkthrough 2026-12-08: a hidden layer left a hole). The chart does not change size.
        const h0 = await fig.evaluate((f: Element) => Math.round(f.getBoundingClientRect().height));
        await fig.locator('.ch-key button[data-ser="s1"]').click();
        expect(await col.locator(".chp-seg").evaluateAll((l: Element[]) => l.map((e) => getComputedStyle(e).display))).toEqual(["block", "none", "block", "block"]);
        const left = (await col.locator(".chp-seg").evaluateAll((l: Element[]) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top * 10) / 10, Math.round(r.bottom * 10) / 10]; }))).filter((_, i) => i !== 1);
        for (let i = 1; i < left.length; i++) expect(Math.abs(left[i]![1]! - left[i - 1]![0]!)).toBeLessThan(0.6);
        expect(await col.locator(".chp-v").evaluate((e: Element) => getComputedStyle(e).visibility)).toBe("visible");
        expect(await col.locator(".chp-v").innerText()).toBe("295");
        expect(await col.locator(".chp-v").evaluate((e: Element) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(left[2]![0]! + 1);
        await col.hover();
        const tip = await col.locator(".chp-tip").innerText();
        expect(tip).toMatch(/Total 295\b/);
        expect(tip).toContain("web:");
        expect(tip).not.toContain("app:");
        expect(await fig.evaluate((f: Element) => Math.round(f.getBoundingClientRect().height))).toBe(h0);
        // The area chart: its layers are hidden the same way, the lines with them.
        const area = page.locator("#rec-st-area figure.chart");
        await area.locator('.ch-key button[data-ser="s2"]').click();
        expect(await area.locator(".chp-area").nth(2).evaluate((e: Element) => getComputedStyle(e).display)).toBe("none");
        expect(await area.locator(".chp-l-s2").evaluate((e: Element) => getComputedStyle(e).display)).toBe("none");
        expect(await area.locator(".chp-area").nth(1).evaluate((e: Element) => getComputedStyle(e).display)).toBe("block");
        // The rows layout: a layer's boxes go, the row keeps its place.
        const rows = page.locator("#rec-st-rows figure.chart");
        const r0 = await rows.evaluate((f: Element) => Math.round(f.getBoundingClientRect().height));
        await rows.locator('.ch-key button[data-ser="s1"]').click();
        expect(await rows.locator(".ch-seg.chs-1").first().evaluate((e: Element) => getComputedStyle(e).display)).toBe("none");
        expect(await rows.evaluate((f: Element) => Math.round(f.getBoundingClientRect().height))).toBe(r0);
        // A bar is still pinned and jumped to with the same press, and its table row says the layers and the total.
        await col.click();
        const row = fig.locator('.ch-data tr[data-ci="2"]');
        expect((await row.innerText()).replace(/\s+/g, " ").trim()).toBe("3 Nov 240 120 40 15 415");
        // 1 and 2 layers of the % stack stay inside the plot (100% at the top, never above it).
        const pct = page.locator("#rec-st-pct figure.chart");
        const top = await pct.locator(".chp-plot").evaluate((p: Element) => p.getBoundingClientRect().top + 46);
        for (const t of await pct.locator(".chp-col").all()) {
          const first = await t.locator(".chp-seg").first().evaluate((e: Element) => e.getBoundingClientRect().bottom);
          const last = await t.locator(".chp-seg").last().evaluate((e: Element) => e.getBoundingClientRect().top);
          expect(last).toBeGreaterThanOrEqual(top - 1);
          expect(first).toBeGreaterThan(last);
        }
        expect(errs).toEqual([]);
        if (process.env.DOCTO_SHOTS) {
          await page.reload();
          await page.waitForTimeout(300);
          await page.locator('#rec-st-bar .ch-key button[data-ser="s2"]').click();
          await page.screenshot({ path: join(process.env.DOCTO_SHOTS, `chart-stack-${w}-${scheme}.png`), fullPage: true });
        }
      } finally { await ctx.close(); }
    });
  }

  it("forced colours: each layer has its own system colour and a pattern; print keeps every layer on paper", async () => {
    const { ctx, page } = await open(STACK_SRC, 1440, "light", { forcedColors: "active" });
    try {
      const col = page.locator("#rec-st-bar .chp-col").nth(2);
      const fills = await col.locator(".chp-seg").evaluateAll((l: Element[]) => l.map((e) => getComputedStyle(e).backgroundColor));
      expect(new Set(fills).size).toBe(4);
      const area = await page.locator("#rec-st-area .chp-area").first().evaluate((e: Element) => getComputedStyle(e).backgroundColor);
      expect(area).not.toBe("rgba(0, 0, 0, 0)");
    } finally { await ctx.close(); }
    const p2 = await open(STACK_SRC, 1440, "light");
    try {
      await p2.page.locator('#rec-st-bar .ch-key button[data-ser="s1"]').click();
      await p2.page.emulateMedia({ media: "print" });
      const col = p2.page.locator("#rec-st-bar .chp-col").nth(2);
      expect(await col.locator(".chp-seg").evaluateAll((l: Element[]) => l.map((e) => getComputedStyle(e).display))).toEqual(["block", "block", "block", "block"]);
      expect(await col.locator(".chp-v").evaluate((e: Element) => getComputedStyle(e).visibility)).toBe("visible");
    } finally { await p2.ctx.close(); }
  });
});

describe.skipIf(!canRun)("chart data grid, in Chrome", () => {
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the grid fits the page, targets are 44px, a real paste fills it, Save shows the diff`, async () => {
      const { ctx, page, errs } = await open(SRC, w, scheme, { reducedMotion: "reduce" });
      try {
        const rec = page.locator("#rec-ch-bar");
        await rec.locator(":scope > summary .au-handle").click();
        await page.locator(".au-pop:not([hidden]) .au-mi").filter({ hasText: /^Edit/ }).first().click();
        await rec.locator("button.au-grid-toggle").click();
        const grid = rec.locator(".au-grid");
        expect(await grid.isVisible()).toBe(true);
        expect(await rec.locator("textarea").first().isVisible()).toBe(false);
        // Header, five rows of four columns, and nothing makes the page scroll sideways.
        expect(await grid.locator("thead th").allInnerTexts()).toEqual(["week", "orders", "last", "rate", "Remove"]);
        expect(await grid.locator("tbody tr").count()).toBe(5);
        const sizes = await grid.evaluate((g: Element) => [...g.querySelectorAll("input, button")].map((e) => { const r = e.getBoundingClientRect(); return [r.height, r.width]; }));
        for (const [h] of sizes!) expect(h).toBeGreaterThanOrEqual(43.5);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        // Keyboard: Enter goes down a column, an edit is csv in the (hidden) text.
        const first = grid.locator("tbody tr").nth(0).locator("input").nth(1);
        await first.focus();
        await page.keyboard.press("Enter");
        expect(await grid.locator("tbody tr").nth(1).locator("input").nth(1).evaluate((e: Element) => e === document.activeElement)).toBe(true);
        await page.keyboard.type("999");
        expect(await rec.locator("textarea").first().inputValue()).toContain("27 Oct,999,120,4");
        // A real paste event with tab separated rows, as a spreadsheet puts them on the clipboard.
        await grid.locator("tbody tr").nth(4).locator("input").nth(0).focus();
        await page.evaluate(() => {
          const dt = new DataTransfer();
          dt.setData("text/plain", "17 Nov\t1\t2\t3\n24 Nov\t4\t5\t6\n");
          document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
        });
        expect(await grid.locator("tbody tr").count()).toBe(6);
        expect(await grid.locator("tbody tr").nth(5).locator("input").nth(3).inputValue()).toBe("6");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        // Save: a dry-run diff, then nothing is written until Apply.
        await rec.locator("button.au-go", { hasText: "Save" }).click();
        await rec.locator(".au-diff").waitFor();
        expect(await rec.locator(".au-diff").innerText()).toContain("24 Nov,4,5,6");
        expect(await rec.locator("button", { hasText: "Apply" }).count()).toBe(1);
        expect(errs).toEqual([]);
        if (process.env.DOCTO_SHOTS) {
          await rec.scrollIntoViewIfNeeded();
          await rec.screenshot({ path: join(process.env.DOCTO_SHOTS, `chart-grid-${w}-${scheme}.png`) });
        }
      } finally { await ctx.close(); }
    });
  }
});
