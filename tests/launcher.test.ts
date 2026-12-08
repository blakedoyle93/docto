// The Menu is the floating Docto logo at the bottom right of the page, like a site's chat launcher. Markup checks run
// everywhere; the layout checks run in real Chrome (skipped, and said so, without Playwright) and write the render-check
// shots to docs/render-check/launcher/.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { CALM_SRC } from "./calm-fixture.js";

const render = (author?: { token: string; base: string }) => renderDoc(parseDoc(CALM_SRC, "d.md").doc, author, author ? {} : { standalone: true });
const READER = render();
const AUTHOR = render({ token: "t", base: "http://127.0.0.1:1" });
const headerOf = (html: string) => /<header class="bar">[\s\S]*?<\/header>/.exec(html)![0];

describe("the launcher: markup", () => {
  for (const [name, html] of [["reader", READER], ["author", AUTHOR]] as const) {
    it(`${name}: one launcher button named Docto menu, closed, outside the header, holding the same items`, () => {
      expect(html.match(/id="more-btn"/g)).toHaveLength(1);
      expect(html).toMatch(/<button type="button" class="[^"]*launcher-btn[^"]*" id="more-btn" aria-label="Docto menu" aria-expanded="false" aria-controls="more-pop">/);
      expect(headerOf(html)).not.toContain("more-btn");
      expect(headerOf(html)).toContain('id="review-btn"');
      const pop = html.slice(html.indexOf('id="more-pop"'), html.indexOf('id="more-pop"') + 3000);
      for (const id of ["share-btn", "jump-b", "theme"]) expect(pop, id).toContain(`id="${id}"`);
    });
  }
});

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("launcher layout tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const dir = mkdtempSync(join(tmpdir(), "docto-launcher-"));
const SHOTS = join(__dirname, "..", "docs", "render-check", "launcher");
mkdirSync(SHOTS, { recursive: true });
async function open(html: string, w: number, scheme: "light" | "dark", o: { reduced?: boolean; media?: "print" } = {}) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 800 : 900 }, colorScheme: scheme, reducedMotion: o.reduced === false ? "no-preference" : "reduce", hasTouch: w < 700, isMobile: w < 700 });
  const page = await ctx.newPage();
  const f = join(dir, `p-${html.length}.html`);
  writeFileSync(f, html);
  await page.goto("file://" + f);
  await page.waitForTimeout(300);
  if (o.media) await page.emulateMedia({ media: o.media });
  return { ctx, page };
}
const rect = (page: any, sel: string) => page.evaluate((s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);

describe.skipIf(!canRun)("the launcher in Chrome", () => {
  for (const [name, html] of [["reader", READER], ["author", AUTHOR]] as const) for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${name} ${w}px ${scheme}: fixed bottom right, toggles, opens upward, Escape returns focus, room at the foot, shots`, async () => {
      const { ctx, page } = await open(html, w, scheme);
      try {
        const vh = w < 700 ? 800 : 900;
        const btn = await rect(page, "#more-btn");
        expect(btn.w).toBeGreaterThanOrEqual(44); expect(btn.h).toBeGreaterThanOrEqual(44);
        expect(w - btn.r, "16px from the right edge").toBeCloseTo(16, 0);
        expect(vh - btn.b, "16px from the bottom edge").toBeCloseTo(16, 0);
        // The header keeps no Menu and does not scroll sideways.
        expect(await page.evaluate(() => document.querySelector(".bar #more-btn"))).toBeNull();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: join(SHOTS, `${name}-${w}-${scheme}-closed.png`) });
        // It stays put on scroll, and the page has room under the last line.
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(100);
        expect((await rect(page, "#more-btn")).y).toBeCloseTo(btn.y, 0);
        const room = await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingBottom));
        expect(room).toBeGreaterThanOrEqual(56 + 32);
        await page.screenshot({ path: join(SHOTS, `${name}-${w}-${scheme}-end.png`) });
        await page.evaluate(() => scrollTo(0, 0));
        // Toggle: click opens, click closes, Escape closes and gives the focus back.
        const b = page.locator("#more-btn");
        expect(await b.getAttribute("aria-expanded")).toBe("false");
        await b.click();
        expect(await b.getAttribute("aria-expanded")).toBe("true");
        expect(await page.locator("#more-pop").isVisible()).toBe(true);
        const pop = await rect(page, "#more-pop");
        expect(pop.b, "the popover opens upward, over the button").toBeLessThanOrEqual(btn.y);
        expect(pop.y).toBeGreaterThanOrEqual(0); expect(pop.r).toBeLessThanOrEqual(w);
        await page.screenshot({ path: join(SHOTS, `${name}-${w}-${scheme}-open.png`) });
        await b.click();
        expect(await b.getAttribute("aria-expanded")).toBe("false");
        expect(await page.locator("#more-pop").isVisible()).toBe(false);
        await b.focus(); await page.keyboard.press("Enter");
        expect(await page.locator("#more-pop").isVisible()).toBe(true);
        await page.keyboard.press("Escape");
        expect(await page.locator("#more-pop").isVisible()).toBe(false);
        expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
      } finally { await ctx.close(); }
    }, 60000);
  }
  it("390px reader: the header is one row now the Menu has left it", async () => {
    const { ctx, page } = await open(READER, 390, "light");
    try { expect((await rect(page, ".bar-in")).h).toBeLessThanOrEqual(56); } finally { await ctx.close(); }
  }, 60000);
  it("a slow bob and a hover wiggle, none under reduced motion; hidden in print", async () => {
    const anim = (page: any) => page.evaluate(() => getComputedStyle(document.querySelector("#more-btn .lc-i")!).animationName);
    const moving = await open(READER, 1440, "light", { reduced: false });
    try {
      expect(await anim(moving.page)).toBe("lc-bob");
      await moving.page.locator("#more-btn").hover();
      expect(await anim(moving.page)).toBe("lc-wiggle");
    } finally { await moving.ctx.close(); }
    const still = await open(READER, 1440, "light");
    try {
      expect(await anim(still.page)).toBe("none");
      await still.page.locator("#more-btn").hover();
      expect(await anim(still.page)).toBe("none");
      await still.page.emulateMedia({ media: "print" });
      expect(await still.page.evaluate(() => getComputedStyle(document.getElementById("more")!).display)).toBe("none");
    } finally { await still.ctx.close(); }
  }, 60000);
});
