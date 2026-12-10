// r1-page items 5 and 6: the Menu in three groups, and a theme that follows the system until the reader picks.
// The page tests need real Chrome (skipped, and said so, without Playwright), at 390 and 1440, light and dark.
// Writes the render-check shots to docs/render-check/r1-page/.
import { describe, it, expect, afterAll, afterEach } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { guidedDoc } from "../src/guide.js";
import { writeWithUndo } from "../src/undo.js";
import { CALM_SRC } from "./calm-fixture.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("r1-page c layout tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const SHOTS = join(__dirname, "..", "docs", "render-check", "r1-page");
mkdirSync(SHOTS, { recursive: true });
const tmp = (): string => realpathSync.native(mkdtempSync(join(tmpdir(), "docto-r1c-")));
const WIDTHS = [390, 1440] as const;
const THEMES = ["light", "dark"] as const;
// The lane's ports: 4880 to 4889, one server at a time.
let nextPort = 4880;
const port = (): number => { const p = nextPort; nextPort = nextPort >= 4889 ? 4880 : nextPort + 1; return p; };

async function browser(w: number, scheme: "light" | "dark" = "light") {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 844 : 900 }, reducedMotion: "reduce", hasTouch: w < 700, isMobile: w < 700, colorScheme: scheme });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on("console", (m: any) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e: any) => problems.push(String(e)));
  return { ctx, page, problems };
}
const noSideScroll = (page: any) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const live: Server[] = [];
afterEach(() => { for (const s of live.splice(0)) { s.close(); s.closeAllConnections(); } });
async function serve(author: boolean, src: string = CALM_SRC, seed: (dir: string, file: string) => void = () => {}): Promise<{ port: number; file: string }> {
  const dir = tmp();
  const file = join(dir, "plan.md");
  writeFileSync(file, src);
  seed(dir, file);
  const p = port();
  live.push(await startServer({ file, port: p, author, log: () => {} }));
  return { port: p, file };
}

const GUIDED = (() => { const m = guidedDoc({ title: "Seats reset at checkout", now: new Date("2026-12-07T10:00:00Z") }); if (!m.ok) throw new Error("no guided doc"); return m.source; })();
const html = (src: string, author: boolean, undo?: string) => renderDoc(parseDoc(src, "plan.md").doc!, author ? { token: "t", base: "b", ...(undo ? { undo } : {}) } : undefined, {});
/** The Menu's groups as written: each group's name and the ids of the rows in it, in order. */
function groups(page: string): { name: string; ids: string[] }[] {
  const pop = page.slice(page.indexOf('id="more-pop"'), page.indexOf("</div></div></div>", page.indexOf('id="mg-view"')));
  return pop.split('<div class="hm-g"').slice(1).map((g) => ({
    name: /data-g="([a-z]+)"/.exec(g)![1]!,
    ids: [...g.matchAll(/<button[^>]* id="([a-z-]+)"/g)].map((m) => m[1]!),
  }));
}

describe("item 5: the Menu is three groups", () => {
  it("the author's Menu: feedback, doc, view, in that order, each row in its group", () => {
    const g = groups(html(GUIDED, true));
    expect(g.map((x) => x.name)).toEqual(["feedback", "doc", "view"]);
    expect(g[0]!.ids).toEqual(["mi-record", "mi-note", "mi-review", "mi-hist", "mi-signoff", "so-all"]);
    expect(g[1]!.ids).toEqual(["share-btn", "jump-b", "mi-versions", "mi-import", "mi-undo", "mi-guide", "mi-new"]);
    expect(g[2]!.ids).toEqual(["theme"]);
  });

  it("no group has a heading, and the hairline is one CSS rule on a group that follows a shown one", () => {
    const page = html(GUIDED, true);
    expect(page).toContain(".hm-g:not([hidden])~.hm-g{margin-top:6px;padding-top:6px;border-top:1px solid var(--hair)}");
    expect(page.slice(page.indexOf('id="more-pop"'))).not.toMatch(/<h[1-6]|role="separator"|<hr/);
  });

  it("a reader's Menu has the same three groups with its own rows", () => {
    const g = groups(html(CALM_SRC, false));
    expect(g.map((x) => x.name)).toEqual(["feedback", "doc", "view"]);
    expect(g[0]!.ids).toEqual([]);
    expect(g[1]!.ids).toEqual(["share-btn", "jump-b"]);
    expect(g[2]!.ids).toEqual(["theme"]);
  });

  it("Guided steps is hidden for a doc with no guided or template steps left, shown for a guided doc", () => {
    expect(html(CALM_SRC, true)).toContain('<button type="button" class="hm-i" id="mi-guide" hidden>Guided steps</button>');
    expect(html(GUIDED, true)).toContain('<button type="button" class="hm-i" id="mi-guide">Guided steps</button>');
  });

  it("Undo last change is written hidden, whatever the file's undo history says", () => {
    expect(html(CALM_SRC, true, "an edit")).toContain('<button type="button" class="hm-i" id="mi-undo" hidden>Undo last change</button>');
  });
});

describe.skipIf(!canRun)("item 5: the grouped Menu in Chrome", () => {
  // What a hairline looks like from outside: the groups that are shown, and which of them has a top border.
  const shown = (page: any) => page.evaluate(() => [...document.querySelectorAll("#more-pop .hm-g")].filter((g) => (g as HTMLElement).getClientRects().length > 0).map((g) => ({ name: g.getAttribute("data-g"), rule: parseFloat(getComputedStyle(g).borderTopWidth) })));
  // Opens the Menu in the theme asked for (the reader's own pick: the Menu's last row, which closes it).
  const openMenu = async (page: any, theme: string) => {
    await page.locator("#more-btn").click();
    if (theme === "dark") { await page.locator("#theme").click(); await page.locator("#more-btn").click(); }
    expect(await page.evaluate(() => document.documentElement.dataset.theme ?? "light")).toBe(theme);
  };
  for (const w of WIDTHS) for (const theme of THEMES) {
    it(`${w}px ${theme}: author Menu, three groups, two hairlines, no Undo on a fresh load, no Guided steps`, async () => {
      // The file was edited before this visit: the server knows an undo.
      const s = await serve(true, CALM_SRC, (_d, file) => { writeWithUndo(file, CALM_SRC, CALM_SRC.replace("Third Saturday running", "Fourth Saturday running"), "an earlier edit"); });
      const { ctx, page, problems } = await browser(w);
      page.setDefaultTimeout(6000);
      try {
        await page.goto(`http://127.0.0.1:${s.port}/`);
        expect(await page.locator('meta[name$="-undo"]').count(), "the server offers an undo").toBe(1);
        await openMenu(page, theme);
        await expect.poll(() => page.locator("#more-pop").isVisible()).toBe(true);
        expect(await shown(page)).toEqual([{ name: "feedback", rule: 0 }, { name: "doc", rule: 1 }, { name: "view", rule: 1 }]);
        expect(await page.locator("#mi-undo").isVisible(), "nothing was changed on this visit").toBe(false);
        expect(await page.locator("#mi-guide").isVisible()).toBe(false);
        expect(await page.locator("#mi-new").isVisible()).toBe(true);
        for (const id of ["mi-note", "share-btn", "jump-b", "mi-new", "theme"]) expect((await page.locator(`#${id}`).boundingBox()).height, id).toBeGreaterThanOrEqual(44);
        // At 390 the open menu leaves page text to its left.
        const pop = await page.locator("#more-pop").boundingBox();
        expect(pop.x).toBeGreaterThanOrEqual(w < 700 ? 90 : 8);
        expect(await noSideScroll(page)).toBe(true);
        if (w >= 700) await page.mouse.move(4, 300);
        await page.screenshot({ path: join(SHOTS, `5-menu-author-${w}-${theme}.png`) });
        // Arrows walk the shown rows only; Escape puts focus back on the launcher.
        await page.locator("#mi-record").focus();
        const seen: string[] = [];
        for (let i = 0; i < 12; i++) { await page.keyboard.press("ArrowDown"); seen.push(await page.evaluate(() => document.activeElement!.id)); }
        expect(seen).not.toContain("mi-undo");
        expect(seen).not.toContain("mi-guide");
        expect(seen).toContain("theme");
        expect(seen[seen.indexOf("theme") + 1]).toBe("mi-record");
        expect(await page.evaluate(() => { const c = getComputedStyle(document.activeElement!); return c.outlineStyle + " " + c.outlineWidth; })).toBe("solid 2px");
        await page.keyboard.press("Escape");
        expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
        // The file changes while this tab has it open: now there is something to undo on this visit.
        const cur = readFileSync(s.file, "utf8");
        writeWithUndo(s.file, cur, cur.replace("Fourth Saturday running", "Fifth Saturday running"), "an edit");
        await expect.poll(() => page.locator('[data-record-id="p-seats"]').innerText(), { timeout: 8000 }).toContain("Fifth Saturday");
        await page.locator("#more-btn").click();
        await expect.poll(() => page.locator("#mi-undo").isVisible()).toBe(true);
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
    }, 60_000);

    it(`${w}px ${theme}: reader Menu, the empty first group and its hairline are not shown; a guided doc's author sees Guided steps`, async () => {
      const s = await serve(false);
      const { ctx, page, problems } = await browser(w);
      page.setDefaultTimeout(6000);
      try {
        await page.goto(`http://127.0.0.1:${s.port}/`);
        await openMenu(page, theme);
        await expect.poll(() => page.locator("#more-pop").isVisible()).toBe(true);
        // With no comment on the page the reader has no feedback row: the first group and its hairline are gone.
        const first = await shown(page);
        expect(first[0]!.rule, "the first shown group has no hairline over it").toBe(0);
        expect(first.slice(1).every((g: any) => g.rule === 1)).toBe(true);
        expect(first.map((g: any) => g.name).slice(-2)).toEqual(["doc", "view"]);
        expect(await noSideScroll(page)).toBe(true);
        if (w >= 700) await page.mouse.move(4, 300);
        await page.screenshot({ path: join(SHOTS, `5-menu-reader-${w}-${theme}.png`) });
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
      for (const x of live.splice(0)) { x.close(); x.closeAllConnections(); }
      if (theme !== "light") return;
      const g = await serve(true, GUIDED);
      const second = await browser(w);
      try {
        await second.page.goto(`http://127.0.0.1:${g.port}/`);
        await second.page.locator("#more-btn").click();
        await expect.poll(() => second.page.locator("#mi-guide").isVisible()).toBe(true);
        await second.page.screenshot({ path: join(SHOTS, `5-menu-guided-${w}-light.png`) });
      } finally { await second.ctx.close(); }
    }, 60_000);
  }
});
