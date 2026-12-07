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
