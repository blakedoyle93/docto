// The "Why we chose this" view must not scroll sideways at 320, 390 or 1440, light or dark, however long a word or a
// link in a decision, its source or its evidence is. Runs in real Chrome (skipped, and said so, without Playwright).
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";

const LONG = "https://example.com/a/very/long/path/that/goes/on/and/on/and/on/forever/without/a/break/at/all?x=1234567890123456789012345678901234567890";
const WORD = "hold_renew_on_sca_with_a_really_long_name_that_will_never_wrap_at_all_ever_ok_1234567890";
const SRC = readFileSync(join(__dirname, "..", "examples", "decision-trail.md"), "utf8")
  .replace("Build option B behind the flag hold_renew_on_sca.", `Build option B behind the flag ${WORD} and see ${LONG}.`)
  .replace("Show the expiry reason beside the Seats: released pill, in the same release.", `Show the expiry reason ${WORD}${WORD}.`) +
  `\n:::evidence{id=ev-long section=decisions audience=po,eng,vis depth=detail for=d-flag src="${LONG}" status=approved}\nSee ${LONG}\n:::\n`;

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("why-narrow layout tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(() => { for (const s of servers) s.close(); });

describe.skipIf(!canRun)("Why we chose this, in Chrome", () => {
  for (const w of [320, 390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: no sideways scroll, every item inside the screen`, async () => {
      const file = join(mkdtempSync(join(tmpdir(), "docto-why-")), "d.md");
      writeFileSync(file, SRC);
      const s = await startServer({ file, port: 0, answerer: null, author: true });
      servers.push(s);
      const browser = await pw.chromium.launch(chrome ? { executablePath: chrome } : { channel: "chrome" });
      try {
        const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, colorScheme: scheme, reducedMotion: "reduce" });
        const page = await ctx.newPage();
        const errs: string[] = [];
        page.on("pageerror", (e: Error) => errs.push(String(e)));
        await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=po&view=why`);
        await page.waitForTimeout(300);
        expect(await page.locator("#why").isVisible()).toBe(true);
        expect(await page.locator("#why .why-i").count()).toBeGreaterThan(5);
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, out: [...document.querySelectorAll("#why *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).map((e) => `${e.tagName}.${e.className}`) }));
        expect(m.out).toEqual([]);
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(errs).toEqual([]);
        if (process.env.DOCTO_SHOTS) await page.screenshot({ path: join(process.env.DOCTO_SHOTS, `why-${w}-${scheme}.png`), fullPage: true });
      } finally { await browser.close(); }
    });
  }
});
