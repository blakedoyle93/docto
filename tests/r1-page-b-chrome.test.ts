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
async function serve(author: boolean, seed: (dir: string) => void = () => {}): Promise<number> {
  const dir = tmp();
  const file = join(dir, "plan.md");
  writeFileSync(file, CALM_SRC);
  seed(dir);
  const p = port();
  live.push(await startServer({ file, port: p, author, log: () => {} }));
  return p;
}
const dark = async (page: any) => {
  await page.locator("#more-btn").click();
  await page.locator("#theme").click();
  if (await page.locator("#more-pop").isVisible()) await page.keyboard.press("Escape");
};

// One FYI comment by someone else, placed on words of the lede.
const FYI = "ask-20261206T100001-aaaa01";
const seed = (dir: string) => {
  mkdirSync(join(dir, "reviews"), { recursive: true });
  writeFileSync(join(dir, "reviews", `${FYI}.json`), JSON.stringify({ id: FYI, doc: "plan.md", created: "2026-12-06T10:00:00.000Z", reader: "Mara", lens: "po", kind: "comment", text: "Worth knowing: the provider retries.", status: "pending", fyi: true, anchor: { recordId: "s-lede", quote: "12 seconds", prefix: "gives up at ", suffix: " and frees", scope: "term", recordHash: "" } }));
};

// Re-pinned (r2-chrome 7, 56a3229; review-IK F7, P25): the reader page drops the bar's boxed count. Its count is the Menu's
// Comments row (#asks-btn, which opens the same list); with none open that row is hidden as a zero (F9). The chip stays in
// the markup, hidden on a reader's page, and keeps its title for the author's bar.
describe.skipIf(!canRun)("item 4: the reader's comment count in Chrome", () => {
  for (const w of WIDTHS) for (const theme of THEMES) {
    it(`${w}px ${theme}: one FYI comment in the text reads "1 comment" in the Menu; with none the row is hidden`, async () => {
      const p = await serve(false, seed);
      const { ctx, page, problems } = await browser(w);
      try {
        await page.goto(`http://127.0.0.1:${p}/`);
        if (theme === "dark") await dark(page);
        expect(await page.evaluate(() => document.documentElement.dataset.theme ?? "light")).toBe(theme);
        expect(await page.locator(`#q-${FYI}`).count(), "the comment is placed on the page").toBe(1);
        expect(await page.locator("#cm-chip").isVisible(), "no boxed count in a reader's bar").toBe(false);
        await page.locator("#more-btn").click();
        const row = page.locator("#asks-btn");
        await expect.poll(() => row.isVisible()).toBe(true);
        expect((await row.innerText()).replace(/\s+/g, " ").trim()).toBe("1 comment");
        expect(await page.locator("#cm-chip").getAttribute("title")).toBe("1 open comment on this page: 1 FYI");
        const b = await row.boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(await noSideScroll(page)).toBe(true);
        await page.screenshot({ path: join(SHOTS, `4-count-${w}-${theme}.png`) });
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
      // No comments at all: the Comments row is hidden.
      for (const s of live.splice(0)) { s.close(); s.closeAllConnections(); }
      const p2 = await serve(false);
      const second = await browser(w);
      try {
        await second.page.goto(`http://127.0.0.1:${p2}/`);
        await second.page.waitForTimeout(300);
        await second.page.locator("#more-btn").click();
        await second.page.waitForTimeout(150);
        expect(await second.page.locator("#asks-btn").isVisible()).toBe(false);
        if (theme === "light") await second.page.screenshot({ path: join(SHOTS, `4-none-${w}-light.png`) });
      } finally { await second.ctx.close(); }
    }, 60_000);
  }
});

describe.skipIf(!canRun)("item 7: a reader's comment keeps its text in Chrome", () => {
  const TEXT = "Is twelve seconds a provider limit or ours?";
  const compose = async (page: any) => {
    await page.locator('[data-record-id="s-lede"] p').first().selectText();
    await expect.poll(() => page.locator("#ask-pop").isVisible()).toBe(true);
    await page.locator('#ask-pop [data-slot="comment"]').click();
    await expect.poll(() => page.locator("#ask-text").isVisible()).toBe(true);
  };
  for (const w of WIDTHS) for (const theme of THEMES) {
    it(`${w}px ${theme}: typed, sent with no name, left through the comments list: the words are there on return`, async () => {
      const p = await serve(false, seed);
      const { ctx, page, problems } = await browser(w);
      page.setDefaultTimeout(6000);
      try {
        await page.goto(`http://127.0.0.1:${p}/`);
        if (theme === "dark") await dark(page);
        await compose(page);
        expect(await page.locator("#ask-text").inputValue()).toBe("");
        await page.locator("#ask-text").fill(TEXT);
        await page.locator("#ask-more .go").click();
        // No stored name: the name step shows after the send.
        await expect.poll(() => page.locator("#ask-name").isVisible()).toBe(true);
        expect(await page.locator("#ask-text").isVisible()).toBe(false);
        // The reader leaves through the comments list instead of giving a name. Re-pinned (r2-chrome 7): on a reader's page
        // the list opens from the Menu's Comments row. Under 700px the composer's sheet covers the launcher, so the reader
        // shuts the sheet first (listed under "Calls to check"); the draft must survive that too.
        if (w < 700) { await page.keyboard.press("Escape"); await expect.poll(() => page.locator("#ask-pop").isVisible()).toBe(false); }
        await page.locator("#more-btn").click();
        await page.locator("#asks-btn").click();
        await expect.poll(() => page.locator("#asks-panel").isVisible()).toBe(true);
        console.log(`item 7 retest ${w} ${theme}: composer visible behind the list = ${await page.locator("#ask-pop").isVisible()}`);
        await page.locator("#asks-panel .ap-close").click();
        await expect.poll(() => page.locator("#asks-panel").isVisible()).toBe(false);
        // Back on the same words: what was typed is in the field.
        await compose(page);
        expect(await page.locator("#ask-text").inputValue()).toBe(TEXT);
        expect(await page.locator("#ask-more .go").isDisabled()).toBe(false);
        expect(await noSideScroll(page)).toBe(true);
        if (w >= 700) await page.mouse.move(4, 600);
        await page.screenshot({ path: join(SHOTS, `7-draft-back-${w}-${theme}.png`) });
        // Sent with a name: the comment is saved and the draft is gone.
        await page.locator("#ask-more .go").click();
        await page.locator("#ask-name").fill("Mara");
        await page.locator("#ask-who .go").click();
        await expect.poll(() => page.locator(".query").count()).toBe(2);
        await compose(page);
        expect(await page.locator("#ask-text").inputValue()).toBe("");
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
    }, 60_000);
  }
});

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
