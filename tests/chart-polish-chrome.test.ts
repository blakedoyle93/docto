// A percent axis and a sample size under each label, drawn in real Chrome: nothing scrolls sideways at 320, 390 or
// 1440, light or dark, labels and n do not run into each other, and the screenshots go to $DOCTO_SHOTS.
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

const weeks = Array.from({ length: 12 }, (_, i) => `W${i + 1}`);
const rows14 = Array.from({ length: 14 }, (_, i) => `Team ${i + 1},${(i * 7) % 101},${i % 3 === 0 ? 12 : 40 + i * 11}`).join("\n");
const SRC = `---
title: Chart check
sections:
  - id: s
    title: Rates
---

:::chart{id=ch-bar section=s depth=detail x=week y=done unit="%" compare=last compare-label="Last quarter" min-n=30 caption="Checkout completion by week" status=approved}
\`\`\`csv
week,done,last,n
Mon,62,55,420
Tue,48,51,18
Wed,71,60,1234
Thu,100,80,35
Fri,0,12,9
Sat,33,,
\`\`\`
:::

:::chart{id=ch-line section=s depth=detail kind=line x=week y=rate unit=percent overlay=cost overlay-label="Cost" overlay-unit=GBP min-n=30 caption="Refund rate by week" status=approved}
\`\`\`csv
week,rate,cost,n
${weeks.map((w, i) => `${w},${(i * 9) % 60},${100 + i * 13},${i % 4 === 0 ? 12 : 100 + i * 17}`).join("\n")}
\`\`\`
:::

:::chart{id=ch-dot section=s depth=detail kind=dot x=seg y=pct unit="%" n=size min-n=100 caption="Share by segment" status=approved}
\`\`\`csv
seg,pct,size
"New <b>&amp; returning",12,500
Long segment name that goes on,88,40
Mid,50,
Edge,5,100
Top,95,2000
\`\`\`
:::

:::chart{id=ch-rows section=s depth=detail x=team y=score unit="%" n=size min-n=30 caption="Score by team" status=approved}
\`\`\`csv
team,score,size
${rows14}
\`\`\`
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
if (!canRun) console.log("chart-polish layout tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

describe("chart fixture", () => {
  it("parses", () => { expect(parseDoc(SRC, "c.md").errors).toEqual([]); });
});

describe.skipIf(!canRun)("percent axis and n, in Chrome", () => {
  for (const w of [320, 390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: no sideways scroll, ticks and labels apart, nothing off the screen`, async () => {
      const file = join(mkdtempSync(join(tmpdir(), "docto-chart-")), "d.md");
      writeFileSync(file, SRC);
      const s = await startServer({ file, port: 0, answerer: null, author: true });
      servers.push(s);
      const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce" });
      try {
        const page = await ctx.newPage();
        const errs: string[] = [];
        page.on("pageerror", (e: Error) => errs.push(String(e)));
        await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=eng`);
        await page.waitForTimeout(300);
        expect(await page.locator("figure.chart").count()).toBe(4);
        const m = await page.evaluate(() => {
          const rect = (e: Element) => e.getBoundingClientRect();
          const inter = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          const clash: string[] = [];
          for (const fig of document.querySelectorAll("figure.chart")) {
            // Axis ticks, x labels and the n lines are each a row of boxes that must not overlap one another.
            for (const sel of [".chp-ax-pct>span", ".chp-x>span", ".chp-xn"]) {
              const list = [...fig.querySelectorAll(sel)].filter((e) => rect(e).width > 0).map(rect);
              for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (inter(list[i]!, list[j]!)) clash.push(`${sel} ${i}/${j}`);
            }
            // A tick that wraps (its column has no width) is as bad as one that overlaps.
            for (const t of fig.querySelectorAll(".chp-ax-pct>span")) if (rect(t).height > 14 || rect(t).width < 14) clash.push(`tick wraps: ${t.textContent}`);
            // An n line cut off by its column is a number the reader cannot read.
            for (const n of fig.querySelectorAll(".chp-xn")) if (n.scrollWidth > n.clientWidth + 1) clash.push(`n cut: ${n.textContent}`);
          }
          const pctTicks = [...document.querySelectorAll("#rec-ch-bar .chp-ax-pct>span")].map((e) => e.textContent);
          const out = [...document.querySelectorAll("figure.chart *")].filter((e) => rect(e).right > document.documentElement.clientWidth + 1 && !e.closest(".ch-data-wrap, .chp-tip")).map((e) => e.className || e.tagName).slice(0, 5);
          return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, clash, pctTicks, out, hatched: document.querySelectorAll(".lown").length };
        });
        expect(m.pctTicks).toEqual(["100%", "75%", "50%", "25%", "0%"]);
        expect(m.clash).toEqual([]);
        expect(m.out).toEqual([]);
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(m.hatched).toBeGreaterThan(5);
        expect(errs).toEqual([]);
        if (process.env.DOCTO_SHOTS) await page.screenshot({ path: join(process.env.DOCTO_SHOTS, `chart-pct-n-${w}-${scheme}.png`), fullPage: true });
      } finally { await ctx.close(); }
    });
  }
});
