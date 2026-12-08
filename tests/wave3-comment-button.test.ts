// Wave 3: the hover Comment button sits against the record it comments on, never over the mock rail or another record.
// Real Chrome, 1440 with the mock beside the text and 390 stacked. Shots go to docs/render-check/wave3/.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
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
if (!canRun) console.log("comment button tests skipped: no Playwright");
const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });
const SHOTS = join(__dirname, "..", "docs", "render-check", "wave3");
mkdirSync(SHOTS, { recursive: true });

const OK = "status=approved approved_by=Blake approved_on=2026-12-07";
const SHORT = "The booking form asks for a name, a date and a size, and then sends the request to the studio.";
const LONG = (SHORT + " ").repeat(7);
const SRC = `---
title: Booking
sections:
  - id: s
    title: The booking path
---

:::claim{id=c-one section=s depth=summary ${OK}}
${LONG}
:::

:::mock{id=m1 section=s caption="Book a tattoo" start=form status=pending}
\`\`\`screen form
<h1>Pick a time</h1>
<h2>DATA PATH</h2>
<button data-go="sent">Send request</button>
\`\`\`
\`\`\`screen sent
<h1>Request sent</h1>
<button data-go="form">Back</button>
\`\`\`
:::

:::options{id=o-one section=s depth=summary chosen=B caption="Where the data path lives" ${OK}}
criteria: Screen and data seen together | Names real code | Phone | Effort
A | Scroll the panel to today's trace on press | No, one pushes the other out | No | Poor | S
B | A pane under the device, always in view, listing hops as function, file and payload | Yes | Yes, cited | A sheet at the foot | M to L
C | A third column at 1600px and up only | Yes on a large screen | Yes | None | M
:::

:::claim{id=c-two section=s depth=summary ${OK}}
${SHORT}
:::

:::claim{id=c-three section=s depth=summary ${OK}}
${LONG}${LONG}
:::
`;

async function open(w: number, scheme: "light" | "dark", src = SRC) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-cbtn-")), "d.md");
  writeFileSync(file, src);
  const s = await startServer({ file, port: 0, author: false });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 844 : 900 }, colorScheme: scheme, hasTouch: false, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=eng&depth=all`);
  await page.locator(".mock-frame").first().waitFor();
  await page.waitForTimeout(500);
  if (scheme === "dark") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  return { ctx, page };
}
const box = (page: any, sel: string) => page.evaluate((s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, sel);
const inside = (a: { l: number; t: number; r: number; b: number }, o: { l: number; t: number; r: number; b: number }) => a.l >= o.l - 1 && a.r <= o.r + 1 && a.t >= o.t - 1 && a.b <= o.b + 1;
const meets = (a: { l: number; t: number; r: number; b: number }, o: { l: number; t: number; r: number; b: number }) => a.l < o.r && a.r > o.l && a.t < o.b && a.b > o.t;

describe.skipIf(!canRun)("the hover Comment button stays on its own record", () => {
  for (const [w, scheme] of [[1440, "light"], [1440, "dark"], [390, "light"], [390, "dark"]] as const) {
    it(`${w}px ${scheme}: the hover comment dot of every part sits inside its own record, clear of the mock and the other records`, async () => {
      const { ctx, page } = await open(w, scheme);
      try {
        const ids = ["c-one", "o-one", "c-two", "c-three", "m1"];
        let seen = 0;
        for (const id of ids) {
          const rec = `[data-record-id="${id}"]`;
          const n = await page.locator(`${rec} [data-el]`).count();
          for (let i = 0; i < n; i++) {
            const part = page.locator(`${rec} [data-el]`).nth(i);
            if (!(await part.isVisible())) continue;
            await part.scrollIntoViewIfNeeded();
            await page.mouse.move(2, 300);
            await part.hover({ force: true });
            await page.waitForTimeout(60);
            if (!(await page.locator(".el-dot").isVisible())) continue;
            seen++;
            const b = await box(page, ".el-dot"), r = await box(page, rec);
            expect(inside(b, r), `${id} part ${i}: dot ${JSON.stringify(b)} inside record ${JSON.stringify(r)}`).toBe(true);
            for (const other of ids.filter((x) => x !== id)) {
              const o = await box(page, `[data-record-id="${other}"]`);
              expect(meets(b, o), `${id} part ${i}: dot over ${other}`).toBe(false);
            }
            if (id === "o-one" && i === 0) await page.screenshot({ path: join(SHOTS, `comment-button-${w}-${scheme}.png`) });
          }
        }
        expect(seen, "some part showed the dot").toBeGreaterThan(2);
      } finally { await ctx.close(); }
    }, 90000);
  }
});
