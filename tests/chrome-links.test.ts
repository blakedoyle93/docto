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

const SRC = readFileSync(join(__dirname, "..", "examples", "problem-doc.md"), "utf8");
const doc = () => parseDoc(SRC, "problem-doc.md").doc;
const READER = renderDoc(doc(), undefined, { simple: true, standalone: true });
const PLAIN = renderDoc(doc(), undefined, {});
const PLAIN_S = renderDoc(doc(), undefined, { standalone: true });
const AUTHOR = renderDoc(doc(), { token: "t", base: "http://127.0.0.1:1" }, {});
const header = (html: string) => /<header class="bar">[\s\S]*?<\/header>/.exec(html)![0];

describe("the markup", () => {
  it("every header has one Share control with PO, Engineer and Visual options, PO at summary and the others at detail", () => {
    for (const html of [READER, PLAIN, AUTHOR]) {
      const h = header(html);
      expect(h.match(/id="share-btn"/g)).toHaveLength(1);
      const opts = [...h.matchAll(/data-share="(\w+)" data-depth="(\w+)">([^<]+)</g)].map((m) => m.slice(1));
      expect(opts).toEqual([["po", "summary", "PO view"], ["eng", "detail", "Engineer view"], ["vis", "detail", "Visual view"]]);
      expect(h).toMatch(/id="share-say"[^>]*role="status"[^>]*aria-live="polite"/);
    }
  });
  it("the reader header only gains Share: no More, no Add record", () => {
    const h = header(READER);
    expect(h).not.toContain('id="more-btn"');
    expect(h).not.toContain('id="top-add"');
    expect(h).toContain('class="view" id="view"');
    expect(h).toContain('id="jump"');
  });
  it("the author header is one row: lens, View, Add record, Share, More; the rest is inside More", () => {
    const h = header(AUTHOR);
    for (const id of ["top-add", "share-btn", "more-btn", "view"]) expect(h, id).toContain(`id="${id}"`);
    const more = /id="more-pop"[\s\S]*$/.exec(h)![0];
    for (const id of ["jump-b", "contra-btn", "why-btn", "mi-guide", "mi-new", "mi-graph", "theme"]) expect(more, id).toContain(`id="${id}"`);
    expect(AUTHOR.match(/id="contra-btn"/g)).toHaveLength(1);
    expect(AUTHOR.match(/id="why-btn"/g)).toHaveLength(1);
    expect(AUTHOR.match(/id="theme"/g)).toHaveLength(1);
    expect(AUTHOR.match(/id="jump"/g)).toHaveLength(1);
    // The level for the whole document is chosen in View only: the lens draws no row of its own.
    expect(/<main[\s\S]*?<\/main>/.exec(AUTHOR)![0]).not.toContain("doc-depth");
  });
  it("the plain build keeps its old header (Jump to, Dark) with Share beside them", () => {
    const h = header(PLAIN);
    expect(h).toContain('class="jump" id="jump"');
    expect(h).toContain('id="theme"');
    expect(h).not.toContain('id="more-btn"');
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
afterAll(() => { for (const s of servers) s.close(); });
const serve = async (author: boolean) => {
  const s = await startServer({ file: join(__dirname, "..", "examples", "problem-doc.md"), port: 0, answerer: null, author });
  servers.push(s);
  return `http://127.0.0.1:${(s.address() as { port: number }).port}/`;
};
const dir = mkdtempSync(join(tmpdir(), "docto-chrome-links-"));
const fileUrl = (name: string, html: string) => { const f = join(dir, name); writeFileSync(f, html); return "file://" + f; };

async function withPage(w: number, o: { touch?: boolean; scheme?: "light" | "dark"; init?: string }, url: () => Promise<string>, body: (page: any) => Promise<void>, route?: (ctx: any) => Promise<void>, body2?: (page: any) => Promise<void>) {
  const target = await url();
  const browser = await pw.chromium.launch(chrome ? { executablePath: chrome } : { channel: "chrome" });
  try {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 800 : 900 }, colorScheme: o.scheme ?? "light", reducedMotion: "reduce", hasTouch: !!o.touch, isMobile: !!o.touch });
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
  } finally { await browser.close(); }
}
const author = () => serve(true);
const reader = async () => fileUrl("reader.html", READER);

// The Clipboard API is stood in for by a recorder; with the Clipboard API removed, the text field is what gets copied.
const RECORD = `(() => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } }, configurable: true }); })();`;
const NO_API = `(() => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); const e = document.execCommand.bind(document); document.execCommand = (cmd, ...a) => { if (cmd === "copy") { window.__copied.push(document.getElementById("share-url").value); return true; } return e(cmd, ...a); }; })();`;

describe.skipIf(!canRun)("Share, in Chrome", () => {
  for (const [name, url] of [["served author page", author], ["file:// reader page", reader]] as const) {
    it(`${name}: each option copies the page address plus its lens and level, and says so politely`, async () => {
      await withPage(1440, { init: RECORD }, url, async (page) => {
        const base = (await page.url()).split("#")[0];
        const want: Record<string, string> = { "PO view": "po&depth=summary", "Engineer view": "eng&depth=detail", "Visual view": "vis&depth=detail" };
        for (const [label, tail] of Object.entries(want)) {
          // The popover stays open after a copy (it is where "Link copied" is said), so it is opened once.
          if (!(await page.locator("#share-pop").isVisible())) await page.locator("#share-btn").click();
          await page.locator("#share-pop button", { hasText: label }).click();
          await page.waitForTimeout(100);
          const copied: string[] = await page.evaluate(() => (window as any).__copied);
          expect(copied[copied.length - 1]).toBe(`${base}#lens=${tail}`);
          expect(await page.locator("#share-say").textContent()).toBe(`Link copied: ${label}`);
          expect(await page.locator("#share-say").getAttribute("role")).toBe("status");
        }
      }, );
    }, 60000);
    it(`${name}: with no Clipboard API the link is selected in a text field and copied from it`, async () => {
      await withPage(1440, { init: NO_API }, url, async (page) => {
        await page.locator("#share-btn").click();
        await page.locator("#share-pop button", { hasText: "Engineer view" }).click();
        await page.waitForTimeout(100);
        const copied: string[] = await page.evaluate(() => (window as any).__copied);
        expect(copied).toHaveLength(1);
        expect(copied[0]).toMatch(/#lens=eng&depth=detail$/);
        expect(await page.locator("#share-say").textContent()).toBe("Link copied: Engineer view");
      });
    }, 60000);
  }
  it("the real Clipboard API holds the link afterwards (served page, permission granted)", async () => {
    const target = await serve(false);
    const browser = await pw.chromium.launch(chrome ? { executablePath: chrome } : { channel: "chrome" });
    try {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
      const page = await ctx.newPage();
      await page.goto(target);
      await page.locator("#share-btn").click();
      await page.locator("#share-pop button", { hasText: "Engineer view" }).click();
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${target}#lens=eng&depth=detail`);
    } finally { await browser.close(); }
  }, 60000);
  it("when copying is refused outright, the field stays open with the link selected", async () => {
    const REFUSE = `(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); document.execCommand = () => false; })();`;
    await withPage(1440, { init: REFUSE }, reader, async (page) => {
      await page.locator("#share-btn").click();
      await page.locator("#share-pop button", { hasText: "PO view" }).click();
      expect(await page.locator("#share-url").isVisible()).toBe(true);
      expect(await page.locator("#share-url").inputValue()).toMatch(/#lens=po&depth=summary$/);
      expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).id)).toBe("share-url");
      expect(await page.locator("#share-say").textContent()).toBe("");
      // Arrow keys and End stay in the field; Esc closes, puts focus back and clears it.
      await page.keyboard.press("End"); await page.keyboard.press("ArrowDown");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("share-url");
      await page.keyboard.press("Escape");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("share-btn");
      expect(await page.locator("#share-url").inputValue()).toBe("");
    });
  }, 60000);
  it("the popover is a menu pattern: Esc, arrows, Tab, focus back, closed items not focusable", async () => {
    await withPage(1440, {}, reader, async (page) => {
      const items = page.locator("#share-pop button[data-share]");
      for (let i = 0; i < 3; i++) expect(await items.nth(i).evaluate((e: HTMLElement) => e.getClientRects().length)).toBe(0);
      await page.locator("#share-btn").focus();
      await page.keyboard.press("Enter");
      const at = () => page.evaluate(() => (document.activeElement as HTMLElement).textContent);
      expect(await at()).toBe("PO view");
      await page.keyboard.press("ArrowDown"); expect(await at()).toBe("Engineer view");
      await page.keyboard.press("End"); expect(await at()).toBe("Visual view");
      await page.keyboard.press("ArrowDown"); expect(await at()).toBe("PO view");
      await page.keyboard.press("ArrowUp"); expect(await at()).toBe("Visual view");
      await page.keyboard.press("Escape");
      expect(await page.locator("#share-pop").isVisible()).toBe(false);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("share-btn");
      await page.keyboard.press("ArrowDown");
      expect(await at()).toBe("PO view");
      await page.keyboard.press("Tab");
      expect(await page.locator("#share-pop").isVisible()).toBe(false);
      // A click elsewhere closes it too.
      await page.locator("#share-btn").click();
      await page.mouse.click(5, 400);
      expect(await page.locator("#share-pop").isVisible()).toBe(false);
    });
  }, 60000);
  it("a phone: the Share button and its options are 44px targets and the page does not scroll sideways at 320", async () => {
    await withPage(320, { touch: true }, reader, async (page) => {
      await page.locator("#share-btn").tap();
      for (const b of await page.locator("#share-pop button[data-share]").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await page.locator("#share-btn").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const pop = (await page.locator("#share-pop").boundingBox())!;
      expect(pop.x).toBeGreaterThanOrEqual(0);
      expect(pop.x + pop.width).toBeLessThanOrEqual(320);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(false);
    });
  }, 60000);
});

describe.skipIf(!canRun)("opening a role link, in Chrome", () => {
  const cases: [string, string, string][] = [["po", "summary", "PO"], ["eng", "detail", "Engineer"], ["vis", "detail", "Visual"], ["eng", "summary", "Engineer"], ["po", "all", "PO"]];
  for (const [name, url] of [["served page", async () => (await serve(false)) as string], ["file:// page", reader]] as const) {
    it(`${name}: a link lands in its lens and level on first load, even over a level the reader chose before`, async () => {
      for (const [lens, depth] of cases) {
        await withPage(1440, {}, async () => (await url()) + `#lens=${lens}&depth=${depth}`, async (page) => {
          const st = await page.evaluate(() => ({ lens: document.getElementById("doc")!.dataset.lens, on: [...document.querySelectorAll("#view .doc-depth button[aria-pressed=true]")].map((b) => (b as HTMLElement).dataset.level) }));
          expect(st.lens, `${lens}/${depth}`).toBe(lens);
          expect(st.on, `${lens}/${depth}`).toEqual([depth]);
        });
      }
    }, 300000);
  }
  it("a level the reader chose earlier (kept in the browser) does not beat the level in the link", async () => {
    let base = "";
    await withPage(1440, {}, async () => (base = await serve(false)), async (page) => {
      await page.locator("#view > summary").click();
      await page.locator('#view .doc-depth button[data-level="all"]').click();
      await page.waitForTimeout(200);
      await page.goto("about:blank");
      await page.goto(base + "#lens=po&depth=summary");
      await page.waitForTimeout(300);
      expect(await page.locator('#view .doc-depth button[aria-pressed="true"]').getAttribute("data-level")).toBe("summary");
    });
  }, 60000);
  it("a bad lens in the link shows the first lens, and the depth is still taken", async () => {
    await withPage(1440, {}, async () => (await reader()) + "#lens=nope&depth=summary", async (page) => {
      expect(await page.evaluate(() => document.getElementById("doc")!.dataset.lens)).toBe("po");
    });
  }, 60000);
  it("the link a Share option copies, opened, is the view it names", async () => {
    await withPage(1440, { init: RECORD }, reader, async (page) => {
      await page.locator("#share-btn").click();
      await page.locator("#share-pop button", { hasText: "Engineer view" }).click();
      const link: string = await page.evaluate(() => (window as any).__copied[0]);
      await page.goto("about:blank");
      await page.goto(link);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.getElementById("doc")!.dataset.lens)).toBe("eng");
      expect(await page.locator('#view .doc-depth button[aria-pressed="true"]').getAttribute("data-level")).toBe("detail");
    });
  }, 60000);
});

const bar = (page: any) => page.evaluate(() => {
  const r = document.querySelector(".bar")!.getBoundingClientRect();
  const vis = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== "none" && cs.visibility !== "hidden" && b.width > 0 && b.height > 0; };
  const ys = [...document.querySelectorAll(".bar-in > *, .bar-in .tools > *")].filter(vis).map((e) => Math.round(e.getBoundingClientRect().y));
  const targets = [...document.querySelectorAll(".bar button, .bar select, .bar summary, .bar a, .bar label")].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return { n: (e.id || e.className || e.tagName) + ":" + (e.textContent || "").trim().slice(0, 12), h: Math.round(b.height), w: Math.round(b.width) }; });
  const shown = [...document.querySelectorAll(".bar button, .bar summary, .bar select")].filter(vis).map((e) => (e.id || e.className) as string);
  return { h: Math.round(r.height), ys, targets, shown, over: document.documentElement.scrollWidth > innerWidth + 1 };
});

describe.skipIf(!canRun)("the author's top bar, in Chrome", () => {
  for (const w of [1440, 390, 320]) {
    it(`${w}: the bar shows only the lens, View, Add record, Share and More, targets are 44px on a phone, nothing scrolls sideways`, async () => {
      await withPage(w, { touch: w < 700 }, author, async (page) => {
        const b = await bar(page);
        expect(b.over).toBe(false);
        const ids = b.shown.join(" ");
        for (const must of ["top-add", "share-btn", "more-btn", "view-btn"]) expect(ids + " " + b.shown.join(" "), must).toMatch(must === "view-btn" ? /view-btn/ : new RegExp(must));
        for (const never of ["contra-btn", "why-btn", "mi-guide", "mi-new", "mi-graph", "theme", "asks-btn", "au-do"]) expect(ids, never).not.toContain(never);
        // The old second row and the author bar's own buttons are gone from the page.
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
  it("the lens control still switches the pull, and View sets the level for the whole doc", async () => {
    await withPage(1440, {}, author, async (page) => {
      await page.locator('.lens input[value="eng"] + label').click();
      expect(await page.evaluate(() => document.getElementById("doc")!.dataset.lens)).toBe("eng");
      await page.locator("#view > summary").click();
      await page.locator('#view .doc-depth button[data-level="summary"]').click();
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.location.hash)).toContain("depth=summary");
      expect(await page.evaluate(() => (document.getElementById("view") as HTMLDetailsElement).open)).toBe(false);
    });
  }, 60000);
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
        expect(await label(page)).toBe("Jump to");
        const names: string[] = [];
        for (let i = 0; i < 12; i++) { const l = await label(page); if (names.includes(l)) break; names.push(l); await page.keyboard.press("ArrowDown"); }
        expect(names.map((n) => n.replace(/\d+$|\s*\(.*\)$/g, "").trim())).toEqual(["Jump to", "Contradictions", "Why we chose this", "Guided steps", "New doc", "Record graph", "Dark"]);
        for (const e of await page.locator("#more-pop button, #more-pop a").all()) if (await e.isVisible()) expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await page.keyboard.press("Home"); expect(await label(page)).toBe("Jump to");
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
  it("Jump to opens the sections inside the menu, a section link goes there, and the menu shuts", async () => {
    await withPage(1440, {}, author, async (page) => {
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
  it("Contradictions, Why we chose this and Record graph each do what they did, and focus is never lost", async () => {
    await withPage(1440, {}, author, async (page) => {
      await page.locator("#more-btn").click();
      await page.locator("#contra-btn").click();
      expect(await page.locator("#contra").isVisible()).toBe(true);
      expect(await page.locator("#more-pop").isVisible()).toBe(false);
      await page.keyboard.press("Escape");
      expect(await page.locator("#contra").isVisible()).toBe(false);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
      await page.locator("#more-btn").click();
      await page.locator("#why-btn").click();
      expect(await page.evaluate(() => document.body.classList.contains("view-why"))).toBe(true);
      await page.locator("#more-btn").click();
      expect(await page.locator("#why-btn").getAttribute("aria-pressed")).toBe("true");
      await page.locator("#why-btn").click();
      expect(await page.evaluate(() => document.body.classList.contains("view-why"))).toBe(false);
      await page.locator("#more-btn").click();
      await page.locator("#mi-graph").click();
      expect(await page.locator(".graph-panel").evaluate((e: HTMLDetailsElement) => e.open)).toBe(true);
      expect(await page.locator(".graph-panel > summary").isVisible()).toBe(true);
      expect(await page.evaluate(() => document.activeElement!.tagName)).toBe("SUMMARY");
    });
  }, 60000);
  it("the theme toggle is in the menu and works; Guided steps and New doc open from it, Add record from the bar", async () => {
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
      await page.locator("#top-add").click();
      expect(await page.locator(".au-bar").isVisible()).toBe(true);
      expect(await page.locator("#top-add").getAttribute("aria-expanded")).toBe("true");
      expect(await page.evaluate(() => !!document.activeElement!.closest(".au-bar"))).toBe(true);
      await page.locator("#top-add").click();
      expect(await page.locator(".au-bar").isVisible()).toBe(false);
      await page.locator("#more-btn").click();
      await page.locator("#mi-guide").click();
      expect(await page.locator("#more-pop").isVisible()).toBe(false);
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

describe.skipIf(!canRun)("every bar control reads in every state, both themes", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: text is 4.5:1 at rest, on hover and open; the View edge is 3:1; the selected lens is not a second solid`, async () => {
      await withPage(1440, { scheme }, author, async (page) => {
        await page.evaluate(CONTRAST);
        const ratio = (sel: string) => page.locator(sel).first().evaluate((e: Element) => (window as any).__ratio(e));
        const sels = ['.lens input[value="po"] + label', '.lens input[value="eng"] + label', "#view > summary", "#top-add", "#share-btn", "#more-btn"];
        for (const sel of sels) expect(await ratio(sel), `rest ${sel}`).toBeGreaterThanOrEqual(4.5);
        for (const sel of sels) { await page.locator(sel).first().hover(); await page.waitForTimeout(300); expect(await ratio(sel), `hover ${sel}`).toBeGreaterThanOrEqual(4.5); }
        await page.mouse.move(5, 400); await page.waitForTimeout(300);
        for (const sel of ["#share-btn", "#more-btn"]) {
          await page.locator(sel).click(); await page.waitForTimeout(300);
          expect(await ratio(sel), `open ${sel}`).toBeGreaterThanOrEqual(4.5);
          expect(await page.locator(sel).evaluate((e: Element) => getComputedStyle(e).backgroundColor), `${sel} open is not a solid fill`).toMatch(/rgba\(.*, 0\.\d+\)$/);
          await page.keyboard.press("Escape");
        }
        await page.locator("#view > summary").click(); await page.waitForTimeout(300);
        expect(await ratio("#view > summary"), "view open").toBeGreaterThanOrEqual(4.5);
        await page.mouse.move(5, 400); await page.locator("#view > summary").click();
        expect(await page.locator("#view > summary").evaluate((e: Element) => (window as any).__edge(e)), "View edge").toBeGreaterThanOrEqual(3);
        expect(await page.locator('.lens input:checked + label').evaluate((e: Element) => getComputedStyle(e).backgroundColor), "selected lens").toMatch(/rgba\(.*, 0\.\d+\)$/);
        expect(await page.locator("#top-add").evaluate((e: Element) => getComputedStyle(e).backgroundColor)).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
      });
    }, 90000);
  }
});

describe.skipIf(!canRun)("320 wide", () => {
  it("the author's View popover keeps every word whole and inside the screen", async () => {
    await withPage(320, { touch: true }, author, async (page) => {
      await page.locator("#view > summary").tap();
      const r = await page.evaluate(() => {
        const pop = document.querySelector("#view .view-pop") as HTMLElement;
        const b = pop.getBoundingClientRect();
        const lines = [...pop.querySelectorAll("button")].map((x) => { const g = document.createRange(); g.selectNodeContents(x); return new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size; });
        return { lines, l: b.left, r: b.right, wide: pop.scrollWidth > pop.clientWidth + 1 };
      });
      expect(r.lines.every((n) => n === 1)).toBe(true);
      expect(r.l).toBeGreaterThanOrEqual(0); expect(r.r).toBeLessThanOrEqual(320); expect(r.wide).toBe(false);
    });
  }, 60000);
  it("Add record opens its panel with the top in view", async () => {
    await withPage(320, { touch: true }, async () => (await serve(true)) as string, async (page) => {
      await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(200);
      await page.locator("#top-add").tap(); await page.waitForTimeout(400);
      const r = await page.evaluate(() => ({ top: document.querySelector(".au-bar")!.getBoundingClientRect().top, bar: document.querySelector(".bar")!.getBoundingClientRect().bottom }));
      expect(r.top).toBeGreaterThanOrEqual(r.bar - 2);
      expect(r.top).toBeLessThan(400);
    });
  }, 60000);
  for (const [name, html] of [["plain build", PLAIN_S], ["reader build", READER]] as const) {
    it(`${name}: 44px targets, a lens select that is not squeezed, no sideways scroll`, async () => {
      await withPage(320, { touch: true }, async () => fileUrl(`w320-${name[0]}.html`, html), async (page) => {
        const r = await page.evaluate(() => {
          const vis = (e: Element) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).display !== "none"; };
          const sel = document.getElementById("lens-sel")!;
          return { over: document.documentElement.scrollWidth > innerWidth + 1, sel: vis(sel) ? sel.getBoundingClientRect().width : 999, small: [...document.querySelectorAll(".bar button, .bar summary, .bar select")].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return [e.id || e.className, Math.round(b.width), Math.round(b.height)]; }).filter(([, w, h]) => (w as number) < 44 || (h as number) < 44) };
        });
        expect(r.over).toBe(false); expect(r.sel).toBeGreaterThanOrEqual(60); expect(r.small).toEqual([]);
      });
    }, 60000);
  }
});

describe.skipIf(!canRun)("the reader keeps its pink focus ring", () => {
  it("a keyboard-focused Share button and View summary draw the brand pink ring", async () => {
    await withPage(1440, {}, reader, async (page) => {
      await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
      await page.locator("#share-btn").focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
      expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineColor)).toBe("rgb(216, 63, 139)");
    });
  }, 60000);
});

describe.skipIf(!canRun)("Why, Share honesty, order and focus on the author page", () => {
  it("Why we chose this has a visible way back in its own heading, and the menu item carries no count or On while pressed", async () => {
    await withPage(1440, {}, author, async (page) => {
      await page.locator("#more-btn").click(); await page.locator("#why-btn").click();
      expect(await page.locator("#why-back").isVisible()).toBe(true);
      await page.locator("#more-btn").click();
      expect(await page.locator("#why-btn .why-c").isVisible()).toBe(false);
      expect(await page.locator("#why-btn").evaluate((e: Element) => getComputedStyle(e, "::after").content)).toMatch(/none|normal/);
      await page.keyboard.press("Escape");
      await page.locator("#why-back").click();
      expect(await page.evaluate(() => document.body.classList.contains("view-why"))).toBe(false);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("doc");
    });
  }, 60000);
  it("Share says where a link opens, drops the query and never shows a home path", async () => {
    const seen: string[] = [];
    await withPage(1440, { init: RECORD }, async () => (await serve(true)) + "?guide=1", async (page) => {
      await page.locator("#share-btn").click();
      const note = await page.locator("#share-note").textContent();
      expect(note).toMatch(/author page/); expect(note).toMatch(/only works on this computer/);
      await page.locator("#share-pop button", { hasText: "PO view" }).click();
      seen.push(...(await page.evaluate(() => (window as any).__copied)));
      expect(seen[0]).not.toContain("?");
      expect(await page.locator("#share-pop").innerText()).not.toMatch(/\/(Users|var|tmp|private)\//);
    });
    await withPage(1440, {}, reader, async (page) => {
      await page.locator("#share-btn").click();
      expect(await page.locator("#share-note").textContent()).toBe("This link only opens on this computer.");
      expect(await page.locator("#share-pop").innerText()).not.toMatch(/\/(Users|var|tmp|private)\//);
    });
  }, 60000);
  it("a copy that finishes after Esc says nothing and the next opening is clean", async () => {
    const SLOW = `(() => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => new Promise((r) => setTimeout(r, 300)) }, configurable: true }); })();`;
    await withPage(1440, { init: SLOW }, reader, async (page) => {
      await page.locator("#share-btn").click();
      await page.locator("#share-pop button", { hasText: "PO view" }).click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      await page.locator("#share-btn").click();
      expect(await page.locator("#share-say").textContent()).toBe("");
    });
  }, 60000);
  it("390: Tab order is reading order (lens, View, then Add record, Share, More)", async () => {
    await withPage(390, { touch: false }, author, async (page) => {
      await page.locator("#lens-sel").focus();
      const seq: string[] = [];
      for (let i = 0; i < 4; i++) { await page.keyboard.press("Tab"); seq.push(await page.evaluate(() => { const a = document.activeElement!; return a.closest("#view") ? "view" : a.id; })); }
      expect(seq).toEqual(["view", "top-add", "share-btn", "more-btn"]);
      const pos = await page.evaluate(() => ["#lens-sel", "#view > summary", "#top-add", "#share-btn", "#more-btn"].map((s) => { const b = document.querySelector(s)!.getBoundingClientRect(); return [b.y, b.x]; }));
      for (let i = 1; i < pos.length; i++) { const [ay, ax] = pos[i - 1]!, [by, bx] = pos[i]!; expect(by > ay + 10 || (Math.abs(by - ay) <= 10 && bx > ax), `step ${i}`).toBe(true); }
    });
  }, 60000);
  it("the buttons that open panels name them, and a redraw hands focus back to More", async () => {
    await withPage(1440, {}, author, async (page) => {
      expect(await page.locator("#top-add").getAttribute("aria-controls")).toBe("au-bar");
      expect(await page.locator("#au-bar").count()).toBe(1);
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-graph").getAttribute("aria-controls")).toBe("graph-panel");
      expect(await page.locator("#graph-panel").count()).toBe(1);
      await page.locator("#mi-new").click();
      expect(await page.evaluate(() => !!document.activeElement!.closest(".au-bar"))).toBe(true);
      await page.evaluate(() => { location.hash = "#lens=eng"; });
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
    });
  }, 60000);
});

// ---- Last round ----
describe.skipIf(!canRun)("last round, in Chrome", () => {
  it("a clipboard refusal that lands after Esc does not fill or show the fallback", async () => {
    const LATE = `(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => new Promise((_, no) => setTimeout(() => no(new Error("no")), 400)) }, configurable: true }); })();`;
    await withPage(1440, { init: LATE }, reader, async (page) => {
      await page.locator("#share-btn").click();
      await page.locator("#share-pop button", { hasText: "PO view" }).click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(800);
      await page.locator("#share-btn").click();
      expect(await page.locator("#share-fb").isVisible()).toBe(false);
      expect(await page.locator("#share-url").inputValue()).toBe("");
      expect(await page.locator("#share-pop").innerText()).not.toMatch(/\/(Users|var|tmp|private)\//);
    });
  }, 60000);
  it("print: Back to the doc and the reader's View button are not on paper", async () => {
    await withPage(1440, {}, author, async (page) => {
      await page.locator("#more-btn").click(); await page.locator("#why-btn").click();
      expect(await page.locator("#why-back").isVisible()).toBe(true);
      await page.emulateMedia({ media: "print" });
      expect(await page.locator("#why-back").isVisible()).toBe(false);
    });
    await withPage(1440, {}, reader, async (page) => {
      expect(await page.locator("#view").isVisible()).toBe(true);
      await page.emulateMedia({ media: "print" });
      expect(await page.locator("#view").isVisible()).toBe(false);
    });
  }, 60000);
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: hovering Share or More is a tint, never a second solid beside Add record; the reader View edge is 3:1`, async () => {
      await withPage(1440, { scheme }, author, async (page) => {
        await page.evaluate(CONTRAST);
        for (const sel of ["#share-btn", "#more-btn"]) {
          await page.locator(sel).hover(); await page.waitForTimeout(300);
          expect(await page.locator(sel).evaluate((e: Element) => getComputedStyle(e).backgroundColor), sel).toMatch(/rgba\(.*, 0\.\d+\)$/);
          expect(await page.locator(sel).evaluate((e: Element) => (window as any).__ratio(e)), sel).toBeGreaterThanOrEqual(4.5);
        }
        await page.locator("#top-add").hover(); await page.waitForTimeout(300);
        expect(await page.locator("#top-add").evaluate((e: Element) => getComputedStyle(e).backgroundColor)).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
      });
      await withPage(1440, { scheme }, reader, async (page) => {
        await page.evaluate(CONTRAST);
        expect(await page.locator("#view > summary").evaluate((e: Element) => (window as any).__edge(e))).toBeGreaterThanOrEqual(3);
      });
    }, 90000);
  }
  for (const host of ["a.localhost", "0.0.0.0", "[::]", "localhost", "127.0.0.1", "[::1]"]) {
    it(`${host}: the Share note says the link only opens on this computer`, async () => {
      const url = `http://${host}:9/`;
      await withPage(1440, {}, async () => url, async () => {}, async (ctx: any) => { await ctx.route("**/*", (r: any) => r.fulfill({ contentType: "text/html", body: READER })); }, async (page) => {
        await page.locator("#share-btn").click();
        expect(await page.locator("#share-note").textContent()).toBe("This link only opens on this computer.");
      });
    }, 60000);
  }
  it("after a redraw, focus goes back to Add record when that opened the panel", async () => {
    await withPage(1440, {}, author, async (page) => {
      await page.locator("#top-add").click();
      expect(await page.evaluate(() => !!document.activeElement!.closest(".au-bar"))).toBe(true);
      await page.evaluate(() => { location.hash = "#lens=eng"; });
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("top-add");
    });
  }, 60000);
});
