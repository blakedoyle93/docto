// r1-page items 3, 4 and 7 in real Chrome (skipped, and said so, without Playwright), at 390 and 1440, light and dark.
// Writes the render-check shots to docs/render-check/r1-page/.
import { describe, it, expect, afterAll, afterEach } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { startServer } from "../src/server.js";
import { CALM_SRC } from "./calm-fixture.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("r1-page b layout tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const SHOTS = join(__dirname, "..", "docs", "render-check", "r1-page");
mkdirSync(SHOTS, { recursive: true });
const tmp = (): string => realpathSync.native(mkdtempSync(join(tmpdir(), "docto-r1b-")));
const WIDTHS = [390, 1440] as const;
const THEMES = ["light", "dark"] as const;
// The lane's ports: 4880 to 4889, one server at a time.
let nextPort = 4880;
const port = (): number => { const p = nextPort; nextPort = nextPort >= 4889 ? 4880 : nextPort + 1; return p; };

async function browser(w: number) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 844 : 900 }, reducedMotion: "reduce", hasTouch: w < 700, isMobile: w < 700 });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on("console", (m: any) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e: any) => problems.push(String(e)));
  return { ctx, page, problems };
}
const noSideScroll = (page: any) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const live: Server[] = [];
afterEach(() => { for (const s of live.splice(0)) { s.close(); s.closeAllConnections(); } });
async function serve(author: boolean): Promise<number> {
  const dir = tmp();
  const file = join(dir, "plan.md");
  writeFileSync(file, CALM_SRC);
  const p = port();
  live.push(await startServer({ file, port: p, author, log: () => {} }));
  return p;
}
const dark = async (page: any) => {
  await page.locator("#more-btn").click();
  await page.locator("#theme").click();
  if (await page.locator("#more-pop").isVisible()) await page.keyboard.press("Escape");
};

describe.skipIf(!canRun)("item 3: the Menu's approved row in Chrome", () => {
  for (const w of WIDTHS) for (const theme of THEMES) {
    it(`${w}px ${theme}: "N of M approved" opens a list with Approve all N`, async () => {
      const p = await serve(true);
      const { ctx, page, problems } = await browser(w);
      try {
        await page.goto(`http://127.0.0.1:${p}/`);
        if (theme === "dark") await dark(page);
        expect(await page.evaluate(() => document.documentElement.dataset.theme ?? "light")).toBe(theme);
        if (!(await page.locator("#more-pop").isVisible())) await page.locator("#more-btn").click();
        const row = page.locator("#mi-signoff");
        expect(await row.textContent()).toMatch(/^\d+ of \d+ approved$/);
        await row.click();
        await expect.poll(() => page.locator("#so-all").textContent()).toMatch(/^Approve all \d+$/);
        expect(await page.locator("#so-pop").getAttribute("aria-label")).toBe("Not approved");
        expect(await page.locator("#more-pop").innerText()).not.toMatch(/sign(ed)? off|reviewed/i);
        expect(await noSideScroll(page)).toBe(true);
        if (w >= 700) await page.mouse.move(4, 300);
        await page.screenshot({ path: join(SHOTS, `3-approved-${w}-${theme}.png`) });
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
    }, 60_000);
  }
});
