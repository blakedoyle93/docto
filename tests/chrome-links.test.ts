// Share links and the author's calm top bar. The markup checks are plain; the behaviour (a copied link, a link that
// opens in its lens, one row, nothing moves when a menu opens, the keyboard) runs in real Chrome and is skipped, and
// said so, when Playwright or Chrome is not on the machine.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const SRC = readFileSync(join(__dirname, "..", "examples", "problem-doc.md"), "utf8");
const doc = () => parseDoc(SRC, "problem-doc.md").doc;
const READER = renderDoc(doc(), undefined, { simple: true, standalone: true });
const PLAIN = renderDoc(doc(), undefined, {});
const PLAIN_S = renderDoc(doc(), undefined, { standalone: true });
const AUTHOR = renderDoc(doc(), { token: "t", base: "http://127.0.0.1:1" }, {});
const header = (html: string) => /<header class="bar">[\s\S]*?<\/header>/.exec(html)![0];

// The Menu is the floating launcher at the foot of the page, not in the header (tests/launcher.test.ts).
const menuOf = (html: string) => { const i = html.indexOf('id="more"'); return html.slice(i, html.indexOf("<script", i)); };

describe("the markup", () => {
  // Re-pinned (DESIGN.md, The Menu; no lenses or levels): Share is one item, Copy link.
  it("every page has one Share control (inside the Menu) with one Copy link option", () => {
    for (const html of [READER, PLAIN, AUTHOR]) {
      const h = menuOf(html);
      expect(h.match(/id="share-btn"/g)).toHaveLength(1);
      expect(/id="more-pop"[\s\S]*id="share-btn"/.test(h)).toBe(true);
      const opts = [...h.matchAll(/data-share="(\w+)">([^<]+)</g)].map((m) => m.slice(1));
      expect(opts).toEqual([["link", "Copy link"]]);
      expect(h).toMatch(/id="share-say"[^>]*role="status"[^>]*aria-live="polite"/);
    }
  });
  // Re-pinned: no lens in the header and no View in the Menu (simple by default).
  it("the reader header is the wordmark, and the one Menu is the launcher: no Add record, no select", () => {
    expect(header(READER)).not.toContain('id="more-btn"');
    const h = menuOf(READER);
    expect(h).toContain('id="more-btn"');
    expect(h).not.toContain('id="top-add"');
    expect(h).not.toContain("lens-sel");
    expect(h).toContain('id="jump"');
  });
  // Re-pinned (r1-page 5, 529f76a; Why, Contradictions, the graph and View are gone): the author's Menu holds Record feedback,
  // Write a note, Share, Jump to, Guided steps, New doc and Dark.
  it("the author header has no Menu and the launcher is the one Menu, no Add record; Share and everything else is inside the Menu", () => {
    const h = menuOf(AUTHOR);
    expect(h).toContain('id="more-btn"');
    expect(h).not.toContain('id="top-add"');
    const more = /id="more-pop"[\s\S]*$/.exec(h)![0];
    for (const id of ["mi-record", "mi-note", "share-btn", "jump-b", "mi-guide", "mi-new", "theme"]) expect(more, id).toContain(`id="${id}"`);
    expect(header(AUTHOR)).not.toContain('id="more-btn"');
    expect(AUTHOR.match(/id="theme"/g)).toHaveLength(1);
    expect(AUTHOR.match(/id="jump"/g)).toHaveLength(1);
    // The level for the whole document is chosen in the Menu only: the lens draws no row of its own.
    expect(/<main[\s\S]*?<\/main>/.exec(AUTHOR)![0]).not.toContain("doc-depth");
  });
  it("the plain build has the same one Menu (Jump to, Dark and Share inside it)", () => {
    const h = menuOf(PLAIN);
    expect(h).toContain('class="jump" id="jump"');
    expect(h).toContain('id="theme"');
    expect(h).toContain('id="more-btn"');
  });
});

// ---- Real Chrome ----
const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("chrome-links layout tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });
const serve = async (author: boolean) => {
  const s = await startServer({ file: join(__dirname, "..", "examples", "problem-doc.md"), port: 0, author });
  servers.push(s);
  return `http://127.0.0.1:${(s.address() as { port: number }).port}/`;
};
const dir = mkdtempSync(join(tmpdir(), "docto-chrome-links-"));
const fileUrl = (name: string, html: string) => { const f = join(dir, name); writeFileSync(f, html); return "file://" + f; };

async function withPage(w: number, o: { touch?: boolean; scheme?: "light" | "dark"; init?: string }, url: () => Promise<string>, body: (page: any) => Promise<void>, route?: (ctx: any) => Promise<void>, body2?: (page: any) => Promise<void>) {
  const target = await url();
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 800 : 900 }, colorScheme: o.scheme ?? "light", reducedMotion: "reduce", hasTouch: !!o.touch, isMobile: !!o.touch });
  try {
    if (o.init) await ctx.addInitScript(o.init);
    if (route) await route(ctx);
    const page = await ctx.newPage();
    const errs: string[] = [];
    page.on("pageerror", (e: Error) => errs.push(String(e)));
    await page.goto(target);
    if (!route) { await page.evaluate(() => { try { localStorage.clear(); } catch { /* file:// may refuse */ } }); await page.goto(target); }
    await page.waitForTimeout(400);
    await (body2 ?? body)(page);
    expect(errs).toEqual([]);
  } finally { await ctx.close(); }
}
const author = () => serve(true);
const reader = async () => fileUrl("reader.html", READER);
// Calm pass 2: Share is inside the one Menu. Open the Menu if it is shut, then Share's options if they are shut.
async function openShare(page: any, tap = false) {
  const go = (sel: string) => (tap ? page.locator(sel).tap() : page.locator(sel).click());
  if (!(await page.locator("#more-pop").isVisible())) await go("#more-btn");
  if (!(await page.locator("#share-pop").isVisible())) await go("#share-btn");
}

// The Clipboard API is stood in for by a recorder; with the Clipboard API removed, the text field is what gets copied.
const RECORD = `(() => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } }, configurable: true }); })();`;
const NO_API = `(() => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); const e = document.execCommand.bind(document); document.execCommand = (cmd, ...a) => { if (cmd === "copy") { window.__copied.push(document.getElementById("share-url").value); return true; } return e(cmd, ...a); }; })();`;

describe.skipIf(!canRun)("Share, in Chrome", () => {
  // Re-pinned (review-J J11): on a local server Copy link reaches no one, so it is not offered and Share is the downloads.
  it("served author page: no Copy link and no note; Share is the page, Markdown and the zip", async () => {
    await withPage(1440, { init: RECORD }, author, async (page) => {
      await openShare(page);
      expect(await page.locator('#share-pop [data-share="link"]').isVisible()).toBe(false);
      expect(await page.locator("#share-note").isVisible()).toBe(false);
      expect((await page.locator("#share-pop a[data-dl]").allTextContents())).toEqual(["Web page", "Markdown file", "Zip with comments"]);
    });
  }, 60000);
  // Re-pinned (no lenses or levels): Copy link copies this page's address, with no view in it.
  it("file:// reader page: Copy link copies the page address and says so politely", async () => {
    await withPage(1440, { init: RECORD }, reader, async (page) => {
      const base = (await page.url()).split("#")[0];
      await openShare(page);
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      await page.waitForTimeout(100);
      const copied: string[] = await page.evaluate(() => (window as any).__copied);
      expect(copied).toEqual([base]);
      expect(await page.locator("#share-say").textContent()).toBe("Link copied");
      expect(await page.locator("#share-say").getAttribute("role")).toBe("status");
    });
  }, 60000);
  it("file:// reader page: with no Clipboard API the link is selected in a text field and copied from it", async () => {
    await withPage(1440, { init: NO_API }, reader, async (page) => {
      await openShare(page);
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      await page.waitForTimeout(100);
      const copied: string[] = await page.evaluate(() => (window as any).__copied);
      expect(copied).toEqual([(await page.url()).split("#")[0]]);
      expect(await page.locator("#share-say").textContent()).toBe("Link copied");
    });
  }, 60000);
  // Re-pinned: a served page offers no Copy link (J11), so the real clipboard is checked on the file:// page.
  it("the real Clipboard API holds the link afterwards (file:// page, permission granted)", async () => {
    const target = await reader();
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
    try {
      const page = await ctx.newPage();
      await page.goto(target);
      await openShare(page);
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(target);
    } finally { await ctx.close(); }
  }, 60000);
  it("when copying is refused outright, the field stays open with the link selected", async () => {
    const REFUSE = `(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); document.execCommand = () => false; })();`;
    await withPage(1440, { init: REFUSE }, reader, async (page) => {
      await openShare(page);
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      expect(await page.locator("#share-url").isVisible()).toBe(true);
      expect(await page.locator("#share-url").inputValue()).toMatch(/reader\.html$/);
      expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).id)).toBe("share-url");
      expect(await page.locator("#share-say").textContent()).toBe("");
      // Arrow keys and End stay in the field; Esc closes, puts focus back and clears it.
      await page.keyboard.press("End"); await page.keyboard.press("ArrowDown");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("share-url");
      await page.keyboard.press("Escape");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
      expect(await page.locator("#share-url").inputValue()).toBe("");
    });
  }, 60000);
  it("the Menu is a menu pattern: Esc, arrows, Tab, focus back, closed items not focusable, Share's options inline", async () => {
    await withPage(1440, {}, reader, async (page) => {
      const items = page.locator("#share-pop button[data-share]");
      expect(await items.count()).toBe(1);
      expect(await items.first().evaluate((e: HTMLElement) => e.getClientRects().length)).toBe(0);
      await page.locator("#more-btn").focus();
      await page.keyboard.press("Enter");
      const at = () => page.evaluate(() => (document.activeElement as HTMLElement).textContent);
      // Re-pinned (r1-page 5; R5 menu first): a reader's Menu opens on Record feedback, then Share, which holds Copy link.
      expect(await at()).toMatch(/^Record feedback/);
      await page.keyboard.press("ArrowDown");
      expect(await at()).toBe("Share");
      await page.keyboard.press("Enter");
      expect(await page.locator("#share-btn").getAttribute("aria-expanded")).toBe("true");
      await page.keyboard.press("ArrowDown"); expect(await at()).toBe("Copy link");
      await page.keyboard.press("ArrowUp"); expect(await at()).toBe("Share");
      await page.keyboard.press("Escape");
      expect(await page.locator("#more-pop").isVisible()).toBe(false);
      expect(await page.locator("#share-btn").getAttribute("aria-expanded")).toBe("false");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
      await page.keyboard.press("ArrowDown");
      expect(await page.locator("#more-pop").isVisible()).toBe(true);
      await page.keyboard.press("Tab");
      expect(await page.locator("#more-pop").isVisible()).toBe(false);
      // A click elsewhere closes it too.
      await page.locator("#more-btn").click();
      await page.mouse.click(5, 400);
      expect(await page.locator("#more-pop").isVisible()).toBe(false);
    });
  }, 60000);
  it("a phone: the Share button and its options are 44px targets and the page does not scroll sideways at 320", async () => {
    await withPage(320, { touch: true }, reader, async (page) => {
      await openShare(page, true);
      for (const b of await page.locator("#share-pop button[data-share]").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await page.locator("#share-btn").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const pop = (await page.locator("#share-pop").boundingBox())!;
      expect(pop.x).toBeGreaterThanOrEqual(0);
      expect(pop.x + pop.width).toBeLessThanOrEqual(320);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(false);
    });
  }, 60000);
});

// Deleted (stale-tests pass): "opening a role link, in Chrome" (5 tests). #lens= and depth= links are gone with the lenses and
// levels; Copy link copies the page address (above).

const bar = (page: any) => page.evaluate(() => {
  const r = document.querySelector(".bar")!.getBoundingClientRect();
  const vis = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== "none" && cs.visibility !== "hidden" && b.width > 0 && b.height > 0; };
  const ys = [...document.querySelectorAll(".bar-in > *, .bar-in .tools > *")].filter(vis).map((e) => Math.round(e.getBoundingClientRect().y));
  const targets = [...document.querySelectorAll(".bar button, .bar select, .bar summary, .bar a, .bar label")].filter(vis).map((e) => { const b = e.getBoundingClientRect(); const hit = e.tagName === "LABEL" ? 12 : 0; /* a lens segment is 32px to see and 44px to hit (::before inset -6px) */ return { n: (e.id || e.className || e.tagName) + ":" + (e.textContent || "").trim().slice(0, 12), h: Math.round(b.height) + hit, w: Math.round(b.width) }; });
  const shown = [...document.querySelectorAll(".bar button, .bar summary, .bar select")].filter(vis).map((e) => (e.id || e.className) as string);
  return { h: Math.round(r.height), ys, targets, shown, over: document.documentElement.scrollWidth > innerWidth + 1 };
});

describe.skipIf(!canRun)("the author's top bar, in Chrome", () => {
  for (const w of [1440, 390, 320]) {
    it(`${w}: the bar shows no Menu (the Menu is the launcher), targets are 44px on a phone, nothing scrolls sideways`, async () => {
      await withPage(w, { touch: w < 700 }, author, async (page) => {
        const b = await bar(page);
        expect(b.over).toBe(false);
        const ids = b.shown.join(" ");
        expect(ids).not.toMatch(/more-btn/);
        expect(await page.locator("#more-btn").isVisible()).toBe(true);
        for (const never of ["top-add", "share-btn", "view-btn", "contra-btn", "why-btn", "mi-guide", "mi-new", "mi-graph", "theme", "asks-btn", "au-do"]) expect(ids, never).not.toContain(never);
        expect(await page.locator(".au-bar").isVisible()).toBe(false);
        expect(await page.locator("main .doc-depth").count()).toBe(0);
        expect(await page.locator(".graph-panel > summary:visible").count()).toBe(0);
        if (w >= 1000) expect(b.h, `one row: ${b.ys}`).toBeLessThan(80);
        else expect(b.h, "a phone's bar is two short rows").toBeLessThan(140);
        if (w < 700) for (const t of b.targets) expect(t.h, t.n).toBeGreaterThanOrEqual(44);
      });
    }, 60000);
  }
  it("light and dark both draw the bar without a page error", async () => {
    for (const scheme of ["light", "dark"] as const) await withPage(1440, { scheme }, author, async (page) => { expect((await bar(page)).over).toBe(false); });
  }, 60000);
  // Deleted (stale-tests pass): "the lens control still switches the pull, and the Menu's level sets it". No lenses or levels.
});

describe.skipIf(!canRun)("the More menu, in Chrome", () => {
  const rects = (page: any) => page.evaluate(() => {
    const out: number[] = [];
    for (const e of document.querySelectorAll(".bar, .bar-in > *, .bar .tools > *, #slugline, main > *")) { const r = e.getBoundingClientRect(); out.push(r.x, r.y + scrollY, r.width, r.height); }
    out.push(document.documentElement.scrollHeight, document.documentElement.scrollWidth);
    return out;
  });
  const closed = (page: any) => page.evaluate(() => [...document.querySelectorAll("#more-pop button, #more-pop a")].filter((e) => (e as HTMLElement).getClientRects().length > 0).length);
  const label = (page: any) => page.evaluate(() => (document.activeElement as HTMLElement).textContent!.replace(/\s+/g, " ").trim());
  for (const w of [1440, 390]) {
    it(`${w}: opening it moves nothing by 0.5px; closed, none of its items can take focus; Esc, arrows and Tab behave`, async () => {
      await withPage(w, {}, author, async (page) => {
        expect(await closed(page)).toBe(0);
        const before = await rects(page);
        await page.locator("#more-btn").focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(200);
        expect(await page.locator("#more-pop").isVisible()).toBe(true);
        expect(await page.locator("#more-btn").getAttribute("aria-expanded")).toBe("true");
        const open = await rects(page);
        before.forEach((v, i) => expect(Math.abs(v - open[i]!), `box ${i}`).toBeLessThan(0.5));
        // Keyboard entry lands on the first item; the items are in the order the brief names.
        // Re-pinned (r1-page 5, 529f76a): three groups, feedback first. Jump to is there only where the outline rail is not (390);
        // Guided steps only while the steps have something left to ask (none here); Import comments shows on a served author page.
        expect(await label(page)).toMatch(/^Record feedback/);
        const names: string[] = [];
        for (let i = 0; i < 16; i++) { const l = await label(page); if (names.includes(l)) break; names.push(l); await page.keyboard.press("ArrowDown"); }
        expect(names.map((n) => (n.startsWith("Record feedback") ? "Record feedback" : n))).toEqual(["Record feedback", "Write a note", "Share", ...(w < 1000 ? ["Jump to"] : []), "Import comments", "New doc", "Dark"]);
        for (const e of await page.locator("#more-pop button, #more-pop a").all()) if (await e.isVisible()) expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await page.keyboard.press("Home"); expect(await label(page)).toMatch(/^Record feedback/);
        await page.keyboard.press("End"); expect(await label(page)).toBe("Dark");
        await page.keyboard.press("Escape");
        expect(await page.locator("#more-pop").isVisible()).toBe(false);
        expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
        expect(await closed(page)).toBe(0);
        const after = await rects(page);
        before.forEach((v, i) => expect(Math.abs(v - after[i]!), `closed box ${i}`).toBeLessThan(0.5));
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Tab");
        expect(await page.locator("#more-pop").isVisible()).toBe(false);
      });
    }, 60000);
  }
  // Re-pinned (U6): at 1440 the outline rail is the way to a section and Jump to is not in the Menu; it is at 390.
  it("390: Jump to opens the sections inside the menu, a section link goes there, and the menu shuts", async () => {
    await withPage(390, {}, author, async (page) => {
      await page.locator("#more-btn").click();
      expect(await page.locator("#jump-pop").isVisible()).toBe(false);
      await page.locator("#jump-b").click();
      expect(await page.locator("#jump-pop").isVisible()).toBe(true);
      expect(await page.locator("#jump-b").getAttribute("aria-expanded")).toBe("true");
      const link = page.locator("#jump-list a").nth(1);
      const title = (await link.textContent())!;
      await link.click();
      await page.waitForTimeout(400);
      expect(await page.locator("#more-pop").isVisible()).toBe(false);
      expect(await page.evaluate(() => document.activeElement!.tagName)).toBe("H2");
      expect(await page.evaluate(() => document.activeElement!.textContent)).toBe(title);
    });
  }, 60000);
  // Deleted (stale-tests pass): "Contradictions, Why we chose this and Record graph each do what they did". All three left the Menu.
  // Re-pinned: Guided steps is in the Menu only while the steps have something left to ask (author-client.ts); this doc has none.
  it("the theme toggle is in the menu and works; New doc opens from it; Guided steps is not offered with nothing left to ask", async () => {
    await withPage(1440, {}, author, async (page) => {
      await page.locator("#more-btn").click();
      await page.locator("#theme").click();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
      await page.locator("#more-btn").click();
      expect(await page.locator("#theme").textContent()).toBe("Light");
      await page.locator("#mi-new").click();
      expect(await page.locator(".au-bar").isVisible()).toBe(true);
      expect(await page.locator("#mi-new").getAttribute("aria-expanded")).toBe("true");
      await page.locator(".au-bar .au-barx").click();
      expect(await page.locator(".au-bar").isVisible()).toBe(false);
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-guide").isVisible()).toBe(false);
    });
  }, 60000);
});

// ---- Critic round: states, 320, Why, Share honesty, tab order ----
const CONTRAST = `(() => {
  const rgba = (c) => { const m = c.match(/[\\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] === 1) break; } } let base = [255, 255, 255, 1]; for (const c of layers.reverse()) base = [0, 1, 2].map((i) => c[i] * c[3] + base[i] * (1 - c[3])).concat([1]); return base; };
  window.__ratio = (el) => { const bg = bgOf(el); const fg = rgba(getComputedStyle(el).color); const f = [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])); const a = L(f), b = L(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  window.__edge = (el) => { const bg = bgOf(el.parentElement); const c = rgba(getComputedStyle(el).borderTopColor); const f = [0, 1, 2].map((i) => c[i] * c[3] + bg[i] * (1 - c[3])); const a = L(f), b = L(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
})();`;

// Re-pinned: the bar's lens is gone (no lenses); the controls a reader reads are the Menu's items now. The open Menu is the mark.
describe.skipIf(!canRun)("every Menu control reads in every state, both themes", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: Menu item text is 4.5:1 at rest and on hover; the open Menu is the mark held large, no fill`, async () => {
      await withPage(1440, { scheme }, author, async (page) => {
        await page.evaluate(CONTRAST);
        await page.locator("#more-btn").click(); await page.waitForTimeout(300);
        expect(await page.locator("#more-btn").evaluate((e: Element) => getComputedStyle(e).backgroundImage), "open Menu is the mark held large, no fill").toBe("none");
        const ratio = (sel: string) => page.locator(sel).first().evaluate((e: Element) => (window as any).__ratio(e));
        const sels = [".hm-rec-t", "#mi-note", "#share-btn", "#mi-new", "#theme"];
        for (const sel of sels) expect(await ratio(sel), `rest ${sel}`).toBeGreaterThanOrEqual(4.5);
        for (const sel of sels) { await page.locator(sel).first().hover(); await page.waitForTimeout(300); expect(await ratio(sel), `hover ${sel}`).toBeGreaterThanOrEqual(4.5); }
        await page.keyboard.press("Escape");
      });
    }, 90000);
  }
});

describe.skipIf(!canRun)("320 wide", () => {
  // Re-pinned: the level buttons are gone; every one-line item (all but Record feedback's two-line row) keeps its words on one line.
  it("the author's Menu keeps every word whole and inside the screen", async () => {
    await withPage(320, { touch: true }, author, async (page) => {
      await page.locator("#more-btn").tap();
      const r = await page.evaluate(() => {
        const pop = document.querySelector("#more-pop") as HTMLElement;
        const b = pop.getBoundingClientRect();
        const items = [...pop.querySelectorAll(":scope .hm-i:not(.hm-rec)")].filter((x) => x.getClientRects().length > 0);
        const lines = items.map((x) => { const g = document.createRange(); g.selectNodeContents(x); return new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size; });
        return { lines, n: lines.length, l: b.left, r: b.right, wide: pop.scrollWidth > pop.clientWidth + 1 };
      });
      expect(r.n).toBeGreaterThanOrEqual(4);
      expect(r.lines.every((n) => n === 1), JSON.stringify(r)).toBe(true);
      expect(r.l).toBeGreaterThanOrEqual(0); expect(r.r).toBeLessThanOrEqual(320); expect(r.wide).toBe(false);
    });
  }, 60000);
  for (const [name, html] of [["plain build", PLAIN_S], ["reader build", READER]] as const) {
    // Re-pinned: no lens in the bar.
    it(`${name}: 44px targets, no sideways scroll`, async () => {
      await withPage(320, { touch: true }, async () => fileUrl(`w320-${name[0]}.html`, html), async (page) => {
        const r = await page.evaluate(() => {
          const vis = (e: Element) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).display !== "none"; };
          return { over: document.documentElement.scrollWidth > innerWidth + 1, small: [...document.querySelectorAll(".bar button")].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return [e.id || e.className, Math.round(b.width), Math.round(b.height)]; }).filter(([, w, h]) => (w as number) < 44 || (h as number) < 44) };
        });
        expect(r.over).toBe(false); expect(r.small).toEqual([]);
      });
    }, 60000);
  }
});

describe.skipIf(!canRun)("the reader keeps its pink focus ring", () => {
  it("a keyboard-focused Menu button draws the brand pink ring", async () => {
    await withPage(1440, {}, reader, async (page) => {
      await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
      await page.locator("#more-btn").focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
      expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineColor)).toBe("rgb(216, 63, 139)");
    });
  }, 60000);
});

describe.skipIf(!canRun)("Share honesty, order and focus on the author page", () => {
  // Deleted (stale-tests pass): "Why we chose this has a visible way back in its own heading". The Why view is gone.
  // Re-pinned (review-J J11): a served author page offers no Copy link and needs no caption; a file:// page says the link only
  // opens on this computer, and the link it copies has no query.
  it("Share says where a link opens, drops the query and never shows a home path", async () => {
    await withPage(1440, { init: RECORD }, async () => (await serve(true)) + "?guide=1", async (page) => {
      await openShare(page);
      expect(await page.locator("#share-note").isVisible()).toBe(false);
      expect(await page.locator('#share-pop [data-share="link"]').isVisible()).toBe(false);
      expect(await page.locator("#share-pop").innerText()).not.toMatch(/\/(Users|var|tmp|private)\//);
    });
    await withPage(1440, { init: RECORD }, async () => (await reader()) + "?guide=1", async (page) => {
      await openShare(page);
      expect(await page.locator("#share-note").textContent()).toBe("This link only opens on this computer.");
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      await page.waitForTimeout(100);
      const seen: string[] = await page.evaluate(() => (window as any).__copied);
      expect(seen).toHaveLength(1);
      expect(seen[0]).not.toContain("?");
      expect(await page.locator("#share-pop").innerText()).not.toMatch(/\/(Users|var|tmp|private)\//);
    });
  }, 60000);
  it("a copy that finishes after Esc says nothing and the next opening is clean", async () => {
    const SLOW = `(() => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => new Promise((r) => setTimeout(r, 300)) }, configurable: true }); })();`;
    await withPage(1440, { init: SLOW }, reader, async (page) => {
      await openShare(page);
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      await openShare(page);
      expect(await page.locator("#share-say").textContent()).toBe("");
    });
  }, 60000);
  // Re-pinned: the lens is gone, so the header holds no control before the comments count; what stays is that the launcher
  // is last in the page, as it is last on screen.
  it("390: the launcher is last in the page, as it is last on screen", async () => {
    await withPage(390, { touch: false }, author, async (page) => {
      expect(await page.evaluate(() => !!(document.querySelector("main")!.compareDocumentPosition(document.getElementById("more-btn")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
      const b = (await page.locator("#more-btn").boundingBox())!;
      expect(b.y + b.height).toBeGreaterThan(800 / 2);
    });
  }, 60000);
  // Re-pinned: Record graph left the Menu, and a #lens= hash no longer redraws the page; New doc still names its panel and
  // puts focus in it.
  it("the button that opens a panel names it, and focus goes into the panel", async () => {
    await withPage(1440, {}, author, async (page) => {
      expect(await page.locator("#au-bar").count()).toBe(1);
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-new").getAttribute("aria-controls")).toBe("au-bar");
      await page.locator("#mi-new").click();
      expect(await page.evaluate(() => !!document.activeElement!.closest(".au-bar"))).toBe(true);
    });
  }, 60000);
});

// ---- Last round ----
describe.skipIf(!canRun)("last round, in Chrome", () => {
  it("a clipboard refusal that lands after Esc does not fill or show the fallback", async () => {
    const LATE = `(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => new Promise((_, no) => setTimeout(() => no(new Error("no")), 400)) }, configurable: true }); })();`;
    await withPage(1440, { init: LATE }, reader, async (page) => {
      await openShare(page);
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(800);
      await openShare(page);
      expect(await page.locator("#share-fb").isVisible()).toBe(false);
      expect(await page.locator("#share-url").inputValue()).toBe("");
      expect(await page.locator("#share-pop").innerText()).not.toMatch(/\/(Users|var|tmp|private)\//);
    });
  }, 60000);
  // Re-pinned: the Why view and its Back to the doc are gone; the reader's launcher is still off paper.
  it("print: the reader's Menu launcher is not on paper", async () => {
    await withPage(1440, {}, reader, async (page) => {
      expect(await page.locator("#more-btn").isVisible()).toBe(true);
      await page.emulateMedia({ media: "print" });
      expect(await page.locator("#more-btn").isVisible()).toBe(false);
    });
  }, 60000);
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: hovering the Menu brings back no fill, border or shadow`, async () => {
      await withPage(1440, { scheme }, author, async (page) => {
        await page.evaluate(CONTRAST);
        await page.locator("#more-btn").hover(); await page.waitForTimeout(300);
        expect(await page.locator("#more-btn").evaluate((e: Element) => { const c = getComputedStyle(e); return [c.backgroundImage, c.backgroundColor, c.borderTopWidth, c.boxShadow].join("|"); })).toBe("none|rgba(0, 0, 0, 0)|0px|none");
      });
    }, 90000);
  }
  for (const host of ["a.localhost", "0.0.0.0", "[::]", "localhost", "127.0.0.1", "[::1]"]) {
    it(`${host}: the Share note says the link only opens on this computer`, async () => {
      const url = `http://${host}:9/`;
      await withPage(1440, {}, async () => url, async () => {}, async (ctx: any) => { await ctx.route("**/*", (r: any) => r.fulfill({ contentType: "text/html", body: READER })); }, async (page) => {
        await openShare(page);
        expect(await page.locator("#share-note").textContent()).toBe("This link only opens on this computer.");
      });
    }, 60000);
  }
});
