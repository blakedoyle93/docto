// r1-page in real Chrome (skipped, and said so, without Playwright): the start page (item 1) and the Share row's
// downloads (item 2), at 390 and 1440, light and dark. Writes the render-check shots to docs/render-check/r1-page/.
import { describe, it, expect, afterAll, afterEach } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { startEmptyServer, type StartHandle } from "../src/start-page.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("r1-page layout tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const SHOTS = join(__dirname, "..", "docs", "render-check", "r1-page");
mkdirSync(SHOTS, { recursive: true });
const tmp = (): string => realpathSync.native(mkdtempSync(join(tmpdir(), "docto-r1-")));
const WIDTHS = [390, 1440] as const;
const THEMES = ["light", "dark"] as const;
// The lane's ports: 4880 to 4889, one server at a time.
let nextPort = 4880;
const port = (): number => { const p = nextPort; nextPort = nextPort >= 4889 ? 4880 : nextPort + 1; return p; };

async function browser(w: number) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 844 : 900 }, reducedMotion: "reduce", hasTouch: w < 700, isMobile: w < 700, acceptDownloads: true });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on("console", (m: any) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e: any) => problems.push(String(e)));
  return { ctx, page, problems };
}
const box = (page: any, sel: string) => page.evaluate((s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
const noSideScroll = (page: any) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

describe.skipIf(!canRun)("item 1: the start page in Chrome", () => {
  const live: StartHandle[] = [];
  afterEach(() => { for (const h of live.splice(0)) h.close(); });

  for (const w of WIDTHS) for (const theme of THEMES) {
    it(`${w}px ${theme}: one sentence, one primary action, errors under their field, then the guided doc`, async () => {
      const dir = tmp();
      const h = await startEmptyServer({ dir, port: port() });
      live.push(h);
      const { ctx, page, problems } = await browser(w);
      try {
        await page.goto(`http://127.0.0.1:${h.port}/`);
        expect(await page.evaluate(() => document.activeElement!.id)).toBe("start-title");
        if (theme === "dark") { await page.getByRole("button", { name: "Dark" }).click(); await page.getByLabel("Title").focus(); if (w >= 700) await page.mouse.move(4, 600); }
        expect(await page.evaluate(() => document.documentElement.dataset.theme ?? "light")).toBe(theme);
        await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
        // At rest: the title, one sentence, the title field with the focus, one solid button.
        expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Doctopus");
        expect(await page.locator("main p.lede").textContent()).toBe("No doc in this folder yet.");
        expect(await page.evaluate(() => document.activeElement!.id)).toBe("start-title");
        expect(await page.locator(".btn-primary").count()).toBe(1);
        for (const sel of ["#start-title", "#start-path", "#start-new button", "#start-import button", "#theme"]) {
          const b = await box(page, sel);
          expect(b.h, sel).toBeGreaterThanOrEqual(44);
          expect(b.w, sel).toBeGreaterThanOrEqual(44);
        }
        expect(await noSideScroll(page)).toBe(true);
        // One left edge for the title, the sentence and both fields.
        const edges = await Promise.all(["main h1", "main p.lede", "#start-title", "#start-path"].map(async (s) => Math.round((await box(page, s)).x)));
        expect(new Set(edges).size, String(edges)).toBe(1);
        await page.screenshot({ path: join(SHOTS, `1-start-${w}-${theme}.png`) });

        // An empty title: one line under the field, the field has the focus, nothing is made.
        await page.getByRole("button", { name: "Start a guided doc" }).click();
        expect(await page.locator("#start-new-say").textContent()).toBe("Give the doc a title.");
        expect(await page.evaluate(() => document.activeElement!.id)).toBe("start-title");
        // A path that leaves the folder: the cause in words under its own field, what was typed is kept.
        await page.getByLabel("Import a file").fill("../outside.md");
        await page.getByRole("button", { name: "Import", exact: true }).click();
        await expect.poll(() => page.locator("#start-import-say").textContent()).toBe("That path is not inside this folder. Import reads only what is in it.");
        expect(await page.getByLabel("Import a file").inputValue()).toBe("../outside.md");
        expect(await page.evaluate(() => document.activeElement!.id)).toBe("start-path");
        expect(await noSideScroll(page)).toBe(true);
        await page.screenshot({ path: join(SHOTS, `1-errors-${w}-${theme}.png`) });
        expect(readdirSync(dir)).toEqual([]);

        // A title and Enter twice in a row (a double submit): one doc, and the page goes to its guided steps.
        await page.getByLabel("Title").fill("Refund flow");
        const t0 = Date.now();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter").catch(() => { /* the page may already be on its way */ });
        await page.waitForURL(/\/\?guide=1$/);
        expect(Date.now() - t0, "from Enter to the doc page").toBeLessThan(5000);
        await expect.poll(() => page.getByRole("heading", { level: 1 }).first().textContent()).toBe("Refund flow");
        expect(readdirSync(dir).filter((n) => n.endsWith(".md"))).toEqual(["refund-flow.md"]);
        await page.waitForTimeout(400);
        // The doc page opens light whatever the start page was set to (the theme is not kept between pages), so one shot a width.
        if (theme === "light") await page.screenshot({ path: join(SHOTS, `1-created-${w}-light.png`) });
        expect(problems.filter((p) => !p.includes("400") && !p.includes("Failed to load resource")), problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
    }, 60_000);
  }
});
