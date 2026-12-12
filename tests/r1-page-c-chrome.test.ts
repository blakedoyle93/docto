// r1-page items 5 and 6: the Menu in three groups, and a theme that follows the system until the reader picks.
// The page tests need real Chrome (skipped, and said so, without Playwright), at 390 and 1440, light and dark.
// Writes the render-check shots to docs/render-check/r1-page/.
import { describe, it, expect, afterAll, afterEach } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { DARK_PALETTE, THEME_HEAD_SCRIPT, THEME_KEY, renderDoc } from "../src/render.js";
import { renderLibrary } from "../src/library-view.js";
import { collectLibrary } from "../src/library.js";
import { startPageHtml } from "../src/start-page.js";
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
    // Re-pinned (Reader Record, P0-P5 2026-12-11): a reader's feedback group holds Record feedback.
    expect(g[0]!.ids).toEqual(["mi-record"]);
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
        // Re-pinned (U6): where the outline rail shows (1100 and up) Jump to is not in the Menu.
        expect(await page.locator("#jump-b").isVisible(), "Jump to only without the outline rail").toBe(w < 1100);
        for (const id of ["mi-note", "share-btn", ...(w < 1100 ? ["jump-b"] : []), "mi-new", "theme"]) expect((await page.locator(`#${id}`).boundingBox()).height, id).toBeGreaterThanOrEqual(44);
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

describe.skipIf(!canRun)("item 4b: the FYI pill on a placed comment is one line", () => {
  const FYI = "ask-20261206T100001-aaaa01";
  const seed = (dir: string) => {
    mkdirSync(join(dir, "reviews"), { recursive: true });
    writeFileSync(join(dir, "reviews", `${FYI}.json`), JSON.stringify({ id: FYI, doc: "plan.md", created: "2026-12-06T10:00:00.000Z", reader: "Mara", lens: "po", kind: "comment", text: "Worth knowing: the provider retries.", status: "pending", fyi: true, anchor: { recordId: "s-lede", quote: "12 seconds", prefix: "gives up at ", suffix: " and frees", scope: "term", recordHash: "" } }));
  };
  for (const w of WIDTHS) for (const theme of THEMES) {
    it(`${w}px ${theme}: "FYI" sits on one line, as tall as one line of its type`, async () => {
      const s = await serve(false, CALM_SRC, seed);
      const { ctx, page, problems } = await browser(w, theme);
      page.setDefaultTimeout(6000);
      try {
        await page.goto(`http://127.0.0.1:${s.port}/`);
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
        const pill = page.locator(`#q-${FYI} .ai-fyi`).first();
        await expect.poll(() => pill.isVisible()).toBe(true);
        expect((await pill.innerText()).trim()).toBe("FYI");
        const b = await pill.boundingBox();
        expect(b.height, "one line of 12px type and its border").toBeLessThanOrEqual(22);
        expect(b.width).toBeGreaterThan(b.height);
        expect(await noSideScroll(page)).toBe(true);
        if (w >= 700) await page.mouse.move(4, 600);
        await page.screenshot({ path: join(SHOTS, `4b-fyi-pill-${w}-${theme}.png`) });
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
    }, 60_000);
  }
});

const DARK_PAPER = "rgb(17, 24, 53)", LIGHT_PAPER = "rgb(251, 251, 250)";
const sha = (s: string) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
const libraryHtml = () => renderLibrary(collectLibrary(tmp(), { now: new Date("2026-12-11T10:00:00Z") }));

describe("item 6: the theme follows the system until the reader picks", () => {
  const pages: [string, () => string][] = [
    ["a doc page", () => html(CALM_SRC, false)],
    ["the author's page", () => html(CALM_SRC, true)],
    ["a built page", () => renderDoc(parseDoc(CALM_SRC, "plan.md").doc!, undefined, { standalone: true, simple: true })],
    ["the library", libraryHtml],
    ["the start page", () => startPageHtml("ab12")],
  ];
  for (const [name, make] of pages) {
    it(`${name}: the dark palette under prefers-color-scheme while nothing is picked, a head script before the styles, named in the policy`, () => {
      const page = make();
      expect(page).toContain(`@media (prefers-color-scheme:dark){:root:not([data-theme]){${DARK_PALETTE}}}`);
      const at = page.indexOf(`<script>${THEME_HEAD_SCRIPT}</script>`);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(page.indexOf("<style>"));
      expect(at).toBeLessThan(page.indexOf("</head>"));
      const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)![1]!;
      expect(policy).toContain(sha(THEME_HEAD_SCRIPT));
      expect(policy).not.toContain("unsafe-inline' 'sha");
      expect(page).not.toContain("Light by default");
    });
  }

  it("one storage key, read in a try; the head script holds nothing a doc could write", () => {
    expect(THEME_KEY).toBe("docto-theme");
    expect(THEME_HEAD_SCRIPT).toContain(`try{t=localStorage.getItem("docto-theme");}catch(e){}`);
    expect(THEME_HEAD_SCRIPT).not.toMatch(/[<`]/);
  });

  it("print stays light whatever the theme", () => {
    expect(html(CALM_SRC, false)).toMatch(/@media print\{[\s\S]*:root:root,:root:root\[data-theme\]\{color-scheme:light/);
  });
});

describe.skipIf(!canRun)("item 6: the theme in Chrome", () => {
  const look = (page: any) => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, paper: getComputedStyle(document.body).backgroundColor, label: (document.getElementById("theme") as HTMLElement).textContent, stored: localStorage.getItem("docto-theme") }));
  const pick = async (page: any) => {
    await page.locator("#more-btn").click();
    await page.locator("#theme").click();
    if (await page.locator("#more-pop").isVisible()) await page.keyboard.press("Escape");
  };
  for (const w of WIDTHS) {
    it(`${w}px: system dark and no pick paints dark first; Light is picked, kept over a reload; the system no longer moves it`, async () => {
      const s = await serve(false);
      // Script off: the stylesheet alone follows the system, so the first paint is dark before any script runs.
      const { ctx: bare } = await chromeContext(pw, chrome, { viewport: { width: w, height: 844 }, colorScheme: "dark", javaScriptEnabled: false });
      try {
        const p0 = await bare.newPage();
        await p0.goto(`http://127.0.0.1:${s.port}/`);
        expect(await p0.locator("body").evaluate((b: HTMLElement) => getComputedStyle(b).backgroundColor)).toBe(DARK_PAPER);
        await p0.screenshot({ path: join(SHOTS, `6-system-dark-no-script-${w}-dark.png`) });
      } finally { await bare.close(); }
      const { ctx, page, problems } = await browser(w, "dark");
      page.setDefaultTimeout(6000);
      try {
        // The first paint, before the page's own script has run: the head script has set the theme already.
        await page.goto(`http://127.0.0.1:${s.port}/`, { waitUntil: "commit" });
        await page.waitForSelector("body");
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
        await page.waitForLoadState("load");
        expect(await look(page)).toEqual({ theme: "dark", paper: DARK_PAPER, label: "Light", stored: null });
        if (w >= 700) await page.mouse.move(4, 600);
        await page.screenshot({ path: join(SHOTS, `6-system-dark-first-paint-${w}-dark.png`) });
        await pick(page);
        expect(await look(page)).toEqual({ theme: "light", paper: LIGHT_PAPER, label: "Dark", stored: "light" });
        await page.reload();
        expect(await look(page)).toEqual({ theme: "light", paper: LIGHT_PAPER, label: "Dark", stored: "light" });
        await page.screenshot({ path: join(SHOTS, `6-picked-light-kept-${w}-light.png`) });
        await page.emulateMedia({ colorScheme: "light" });
        await page.emulateMedia({ colorScheme: "dark" });
        expect((await look(page)).theme).toBe("light");
        expect(await noSideScroll(page)).toBe(true);
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
    }, 60_000);

    it(`${w}px: system light and no pick is light and follows the system live; a pick on a built page holds on the library beside it`, async () => {
      const doc = renderDoc(parseDoc(CALM_SRC, "plan.md").doc!, undefined, { standalone: true, simple: true });
      const lib = libraryHtml();
      const p = port();
      const sv = createServer((q, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(q.url === "/index.html" ? lib : doc); });
      await new Promise<void>((r) => sv.listen(p, "127.0.0.1", () => r()));
      live.push(sv);
      const { ctx, page, problems } = await browser(w, "light");
      page.setDefaultTimeout(6000);
      try {
        await page.goto(`http://127.0.0.1:${p}/plan.html`);
        expect(await look(page)).toEqual({ theme: "light", paper: LIGHT_PAPER, label: "Dark", stored: null });
        // Nothing picked: the page moves with the system while it is open.
        await page.emulateMedia({ colorScheme: "dark" });
        await expect.poll(() => look(page)).toEqual({ theme: "dark", paper: DARK_PAPER, label: "Light", stored: null });
        await page.emulateMedia({ colorScheme: "light" });
        await expect.poll(async () => (await look(page)).theme).toBe("light");
        await page.screenshot({ path: join(SHOTS, `6-system-light-${w}-light.png`) });
        await pick(page);
        expect(await look(page)).toEqual({ theme: "dark", paper: DARK_PAPER, label: "Light", stored: "dark" });
        await page.reload();
        expect(await look(page)).toEqual({ theme: "dark", paper: DARK_PAPER, label: "Light", stored: "dark" });
        if (w >= 700) await page.mouse.move(4, 600);
        await page.screenshot({ path: join(SHOTS, `6-picked-dark-kept-${w}-dark.png`) });
        // The library built beside it: the same pick, and its own button says so.
        await page.goto(`http://127.0.0.1:${p}/index.html`);
        expect(await look(page)).toEqual({ theme: "dark", paper: DARK_PAPER, label: "Light", stored: "dark" });
        await page.screenshot({ path: join(SHOTS, `6-library-${w}-dark.png`) });
        await page.locator("#theme").click();
        expect(await look(page)).toEqual({ theme: "light", paper: LIGHT_PAPER, label: "Dark", stored: "light" });
        await page.screenshot({ path: join(SHOTS, `6-library-${w}-light.png`) });
        // Print is light, whatever is picked.
        await page.locator("#theme").click();
        await page.emulateMedia({ media: "print" });
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ink").trim())).toBe("#141A38");
        expect(problems, problems.join("\n")).toEqual([]);
      } finally { await ctx.close(); }
    }, 60_000);
  }
});
