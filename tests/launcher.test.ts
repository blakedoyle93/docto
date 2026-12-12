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
import { CHROME_CSS } from "../src/chrome-client.js";

const render = (author?: { token: string; base: string }) => renderDoc(parseDoc(CALM_SRC, "d.md").doc, author, author ? {} : { standalone: true });
const READER = render();
const AUTHOR = render({ token: "t", base: "http://127.0.0.1:1" });
const headerOf = (html: string) => /<header class="bar">[\s\S]*?<\/header>/.exec(html)![0];

describe("the launcher: markup", () => {
  for (const [name, html] of [["reader", READER], ["author", AUTHOR]] as const) {
    // Re-pinned: the visible name is Doctopus (the CLI stays docto), and the header's old review button is gone.
    it(`${name}: one launcher button named Doctopus menu, closed, outside the header, holding the same items`, () => {
      expect(html.match(/id="more-btn"/g)).toHaveLength(1);
      expect(html).toMatch(/<button type="button" class="[^"]*launcher-btn[^"]*" id="more-btn" aria-label="Doctopus menu" aria-expanded="false" aria-controls="more-pop">/);
      expect(headerOf(html)).not.toContain("more-btn");
      expect(headerOf(html)).not.toContain('id="review-btn"');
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
        // Under 700px the rest state is the phone tuck (r2-chrome F1). Re-pinned (R6-9): it slides 44px past the 16px inset.
        expect(w - btn.r, "16px from the right edge").toBeCloseTo(w < 700 ? 16 - 44 : 16, 0);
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
  const mark = (page: any, prop: string) => page.evaluate((p: string) => (getComputedStyle(document.querySelector("#more-btn .lc-i")!) as any)[p], prop);
  it("the logo alone: no border, background or shadow on the button; a 44px mark (36px on a phone) with a paper edge and one ground shadow", async () => {
    for (const [w, size] of [[1440, 44], [390, 36]] as const) {
      const { ctx, page } = await open(READER, w, "light");
      try {
        const cs = await page.evaluate(() => { const c = getComputedStyle(document.getElementById("more-btn")!); return { b: c.borderTopWidth, s: c.boxShadow, bg: c.backgroundColor, bi: c.backgroundImage }; });
        expect(cs).toEqual({ b: "0px", s: "none", bg: "rgba(0, 0, 0, 0)", bi: "none" });
        const r = await rect(page, "#more-btn .lc-i");
        expect(r.w).toBe(size); expect(r.h).toBe(size);
        const f = await mark(page, "filter");
        expect((f.match(/drop-shadow/g) || []).length, "four paper edges and one ground shadow").toBe(5);
        // Hover does not bring a fill back (the open state in chrome-links is the mark held large, not a tint).
        await page.locator("#more-btn").hover({ force: true });
        expect(await page.evaluate(() => getComputedStyle(document.getElementById("more-btn")!).backgroundImage)).toBe("none");
      } finally { await ctx.close(); }
    }
  }, 60000);
  it("idle: one slow float and one hop after load, on their own properties, then still (P21); hover grows and tilts; open holds still", async () => {
    const { ctx, page } = await open(READER, 1440, "light", { reduced: false });
    try {
      expect(await mark(page, "animationName")).toBe("lc-float, lc-hop");
      expect(await mark(page, "animationDuration")).toBe("6s, 1.1s");
      expect(await mark(page, "animationIterationCount")).toBe("1, 1");
      await page.locator("#more-btn").hover();
      await page.waitForTimeout(400);
      expect(await mark(page, "transform"), "scale 1.18 and -6deg").toMatch(/^matrix\(1\.17\d*, -0\.12\d*, 0\.12\d*, 1\.17\d*/);
      expect(await mark(page, "animationPlayState")).toBe("paused");
      await page.locator("#more-btn").click();
      await page.mouse.move(5, 5);
      await page.waitForTimeout(400);
      expect(await mark(page, "animationPlayState"), "open pauses the run, so closing does not replay it").toBe("paused");
      expect(await mark(page, "transform"), "open: held at 1.1").toBe("matrix(1.1, 0, 0, 1.1, 0, 0)");
      const spark = await page.evaluate(() => getComputedStyle(document.getElementById("more-btn")!, "::before").animationName);
      expect(spark).toBe("none");
    } finally { await ctx.close(); }
  }, 60000);
  it("hover and focus show two four-point sparkles in brand colours, once", async () => {
    const { ctx, page } = await open(READER, 1440, "light", { reduced: false });
    try {
      const sp = () => page.evaluate(() => ["::before", "::after"].map((p) => { const c = getComputedStyle(document.getElementById("more-btn")!, p); return { n: c.animationName, i: c.animationIterationCount, bg: c.backgroundColor, clip: c.clipPath !== "none" }; }));
      expect((await sp()).map((s) => s.n)).toEqual(["none", "none"]);
      await page.locator("#more-btn").hover();
      const on = await sp();
      expect(on.map((s) => s.n)).toEqual(["lc-spark", "lc-spark"]);
      expect(on.map((s) => s.i)).toEqual(["1", "1"]);
      expect(on.every((s) => s.clip)).toBe(true);
      expect(on[0].bg).toBe("rgb(216, 63, 139)"); // --brand-pink
      expect(on[1].bg).toBe("rgb(29, 43, 83)"); // --brand
    } finally { await ctx.close(); }
  }, 60000);
  it("reduced motion: nothing animates or transitions; the sparkles show still on hover; no tuck", async () => {
    const { ctx, page } = await open(READER, 1440, "light");
    try {
      expect(await mark(page, "animationName")).toBe("none");
      expect(await mark(page, "transitionDuration")).toBe("0s");
      await page.locator("#more-btn").hover();
      expect(await mark(page, "transform")).toBe("none");
      expect(await page.evaluate(() => ["::before", "::after"].map((p) => { const c = getComputedStyle(document.getElementById("more-btn")!, p); return c.content + "/" + c.opacity + "/" + c.animationName; }))).toEqual(['""/1/none', '""/1/none']);
    } finally { await ctx.close(); }
    const ph = await open(READER, 390, "light");
    try {
      await ph.page.evaluate(() => scrollTo(0, 600)); await ph.page.waitForTimeout(250);
      // Reduced motion keeps the phone tuck's place (r2-chrome F1) and drops the slide.
      expect(await ph.page.evaluate(() => { const c = getComputedStyle(document.getElementById("more")!); return c.translate + "|" + c.transitionDuration; })).toBe("44px|0s");
    } finally { await ph.ctx.close(); }
  }, 60000);
  // Re-pinned (R6-9): the tuck is 44px, not 55%, so the visible part stays inside the page margin.
  it("phone tuck: at rest 44px off the right edge at 70% opacity (r2-chrome F1, R6-9), out at once on scroll up, tucked again on scroll down", async () => {
    const { ctx, page } = await open(READER, 390, "light", { reduced: false });
    try {
      const st = () => page.evaluate(() => { const e = document.getElementById("more")!, c = getComputedStyle(e); return { tuck: e.hasAttribute("data-tuck"), t: c.translate, o: c.opacity }; });
      expect(await st()).toEqual({ tuck: true, t: "44px", o: "0.7" });
      await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(700);
      expect((await st()).tuck, "still tucked after scrolling stops").toBe(true);
      // R5-9: the browser's own scrolling never brings it out; only scrolling after the reader's first wheel, touch, key or press does.
      await page.evaluate(() => scrollTo(0, 400)); await page.waitForTimeout(250);
      expect((await st()).tuck, "an unarmed scroll up keeps it tucked").toBe(true);
      await page.evaluate(() => { dispatchEvent(new WheelEvent("wheel", { deltaY: 1 })); scrollTo(0, 500); }); await page.waitForTimeout(250);
      await page.evaluate(() => scrollTo(0, 400)); await page.waitForTimeout(250);
      expect((await st()).tuck, "scroll up brings it out at once").toBe(false);
      await page.evaluate(() => scrollTo(0, 1000)); await page.waitForTimeout(300);
      expect((await st()).tuck).toBe(true);
      await page.screenshot({ path: join(SHOTS, "wave3-tuck-ref.png") });
    } finally { await ctx.close(); }
    const desk = await open(READER, 1440, "light", { reduced: false });
    try {
      await desk.page.evaluate(() => scrollTo(0, 800)); await desk.page.waitForTimeout(300);
      expect(await desk.page.evaluate(() => document.getElementById("more")!.hasAttribute("data-tuck")), "desktop never tucks").toBe(false);
      await desk.page.emulateMedia({ media: "print" });
      expect(await desk.page.evaluate(() => getComputedStyle(document.getElementById("more")!).display)).toBe("none");
    } finally { await desk.ctx.close(); }
  }, 60000);
  it("sparkle colours are brand tokens, never accent, wash, warn or hatch", () => {
    const css = CHROME_CSS.slice(CHROME_CSS.indexOf(".launcher-btn::before"), CHROME_CSS.indexOf("@keyframes lc-spark"));
    expect(css).toContain("var(--brand-pink)"); expect(css).toContain("var(--brand)");
    expect(css).not.toMatch(/--accent|--wash|--warn|--hatch/);
  });
});
