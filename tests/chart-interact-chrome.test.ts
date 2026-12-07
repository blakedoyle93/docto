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
