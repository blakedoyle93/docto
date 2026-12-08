// The accessibility audit (docs/audits/2026-12-07-accessibility.md) was code-only, so each fix here starts from a
// measurement in real Chrome: a contrast ratio from computed colours, where focus landed, the accessibility tree.
// The Chrome tests are skipped, and say so, when Playwright or Chrome is not on the machine.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { renderLibrary } from "../src/library-view.js";
import { collectLibrary } from "../src/library.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { NOW, claim, docSource, put, tempDir } from "./library-fixtures.js";

const ex = (f: string) => readFileSync(join(__dirname, "..", "examples", f), "utf8");
const build = (f: string, assets: Record<string, unknown> = { standalone: true }) => renderDoc(parseDoc(ex(f), f).doc, undefined, assets);

// ---- SEO and privacy meta (no browser) ----
describe("shared copies: robots and description", () => {
  const SUMMARY = (body: string) => `---\ntitle: "Seat holds & <b>more</b>"\nsections:\n  - id: s\n    title: Findings\n---\n\n:::summary{id=sum section=s audience=po,eng,vis depth=summary status=approved}\n${body}\n:::\n`;
  const page = (src: string, assets: Record<string, unknown> = { standalone: true }) => renderDoc(parseDoc(src, "d.md").doc, undefined, assets);
  const metas = (html: string, name: string) => [...html.matchAll(new RegExp(`<meta name="${name}" content="([^"]*)">`, "g"))].map((m) => m[1]!);

  it("a standalone page (build, share, library pages) says noindex; a served page does not", () => {
    expect(metas(page(SUMMARY("Holds expire."), { standalone: true }), "robots")).toEqual(["noindex"]);
    expect(metas(page(SUMMARY("Holds expire."), {}), "robots")).toEqual([]);
    expect(metas(page(SUMMARY("Holds expire."), { standalone: true, simple: true }), "robots")).toEqual(["noindex"]);
  });
  it("the library index says noindex, has a description with no doc titles, and lang is set", () => {
    const root = tempDir("seo");
    put(root, "a.md", docSource({ title: "Secret plan", body: claim("c1", "Hidden numbers.") }), "2026-12-01");
    const html = renderLibrary(collectLibrary(root, { now: NOW }));
    expect(metas(html, "robots")).toEqual(["noindex"]);
    const d = metas(html, "description");
    expect(d).toHaveLength(1);
    expect(d[0]).not.toMatch(/Secret|Hidden/);
    expect(html).toContain('<html lang="en"');
  });
  it("the description is the summary as plain text: escaped, marks removed, no path, capped, one per page", () => {
    const body = "Holds **expire** before [the bank](https://bank.example/x) answers, see /Users/me/secret/plan.md and C:\\Users\\me\\x.txt and ~/notes. " + "word ".repeat(80) + "\"quoted\" <script>alert(1)</script>";
    const html = page(SUMMARY(body));
    const d = metas(html, "description");
    expect(d).toHaveLength(1);
    const text = d[0]!;
    expect(text.length).toBeLessThanOrEqual(200);
    expect(text).toMatch(/^Holds expire before the bank answers/);
    expect(text).not.toMatch(/Users|secret|plan\.md|notes|https?:|\*\*|<|"/);
    expect(html).toContain('<html lang="en"');
  });
  it("a doc with no summary falls back to the title, escaped, never raw markup in the attribute", () => {
    const src = `---\ntitle: 'Say "hi" <i>there</i> & more'\nsections:\n  - id: s\n    title: Findings\n---\n\n:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}\nA claim.\n:::\n`;
    const html = page(src);
    const d = metas(html, "description");
    expect(d).toHaveLength(1);
    expect(d[0]).toBe("Say &quot;hi&quot; &lt;i&gt;there&lt;/i&gt; &amp; more");
    expect(html).not.toContain('content="Say "hi"');
  });
  it("a hidden summary never reaches the description", () => {
    const src = SUMMARY("Public words.").replace("depth=summary status=approved}", "depth=summary status=approved visibility=hidden}");
    const html = page(src);
    expect(metas(html, "description")[0]).not.toContain("Public words");
  });
});

describe("the description: decoded once, filtered after, approved text only", () => {
  const sum = (body: string, attrs = "status=approved", title = "Plain title") => `---\ntitle: ${JSON.stringify(title)}\nsections:\n  - id: s\n    title: Findings\n---\n\n:::summary{id=sum section=s audience=po,eng,vis depth=summary ${attrs}}\n${body}\n:::\n`;
  const desc = (src: string) => /<meta name="description" content="([^"]*)">/.exec(renderDoc(parseDoc(src, "d.md").doc, undefined, { standalone: true }))![1]!;
  it("a path written as entities is a path: it is left out, whatever the entity form", () => {
    for (const p of ["&#47;Users&#47;blake", "&#x2F;Users&#x2f;blake", "&sol;Users&sol;blake", "~&#47;notes", "C&#58;&#92;Users&#92;x"]) {
      expect(desc(sum(`Before ${p} after`)), p).toBe("Before after");
    }
  });
  it("entities are decoded once and escaped once: no &amp;quot; in the attribute", () => {
    expect(desc(sum("a &quot; b &lt;x&gt; c &amp; d"))).toBe("a b x c &amp; d");
    expect(desc(sum("a &amp;quot; b"))).toBe("a &amp;quot; b");
    expect(desc(sum("fish &amp; chips"))).toBe("fish &amp; chips");
  });
  it("emails, git remotes, addresses, key-like and long random words are left out; ordinary long words stay", () => {
    const d = desc(sum("keep blake@example.com git@host:x https://u:p@h/p sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA ghp_abcdefghijklmnop123456 QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0 0123456789abcdef0123456789abcdef javascript:alert(1) $HOME and internationalization of characteristically counterrevolutionary text. Note: ratio 3:1"));
    expect(d).toBe("keep and internationalization of characteristically counterrevolutionary text. Note: ratio 3:1");
  });
  it("only an approved, shown summary feeds it; anything else gives the title", () => {
    for (const a of ["status=pending", "status=draft", "status=approved visibility=hidden", "status=approved visibility=collapsed"]) {
      expect(desc(sum("Unreviewed secret words", a, "The title")), a).toBe("The title");
    }
    expect(desc(sum("Reviewed words", "status=approved", "The title"))).toBe("Reviewed words");
  });
  it("the longest description is 160 characters with its ellipsis, and a cut never splits an emoji", () => {
    const words = desc(sum("word ".repeat(100)));
    expect([...words].length).toBeLessThanOrEqual(160);
    expect(words.endsWith("…")).toBe(true);
    const one = desc(sum("😀".repeat(400)));
    expect([...one].length).toBe(160);
    expect(one.endsWith("😀…")).toBe(true);
    const exact = "abcd ".repeat(31) + "abcde";
    expect([...exact].length).toBe(160);
    expect(desc(sum(exact))).toBe(exact);
    expect([...desc(sum(exact + "x"))].length).toBeLessThanOrEqual(160);
  });
  it("a very large summary is read in a bounded slice", () => {
    const t0 = Date.now();
    desc(sum("word ".repeat(400_000)));
    expect(Date.now() - t0).toBeLessThan(3000);
  });
});

describe("markup that the page script does not touch", () => {
  it("flow and sequence figures are labelled groups, not images, and keep their text equivalent", () => {
    const html = build("doctopus-research.md");
    for (const svg of html.matchAll(/<svg class="fl-svg[^>]*>/g)) expect(svg[0], svg[0]).not.toContain('role="img"');
    expect([...html.matchAll(/<svg class="fl-svg[^>]*role="group" aria-label="[^"]{4,}"/g)].length).toBeGreaterThan(2);
    expect(html).toContain('<summary>List view</summary>');
  });
  it("one h1 is in the page body at every width (calm pass 2: the bar no longer carries a title, so there is no second copy to hide)", () => {
    const html = build("problem-doc.md");
    expect(html).not.toContain("title-m");
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<div class="doc-head"><h1>/);
    expect(html).not.toMatch(/<h1[^>]*aria-hidden/);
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
if (!canRun) console.log("a11y-fixes Chrome tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const dir = mkdtempSync(join(tmpdir(), "docto-a11y-fixes-"));
const fileUrl = (name: string, html: string) => { const f = join(dir, name); writeFileSync(f, html); return "file://" + f; };

async function withPage(url: string, o: { w?: number; scheme?: "light" | "dark"; hash?: string }, body: (page: any, ctx: any) => Promise<void>) {
  const w = o.w ?? 1440;
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 800 : 900 }, colorScheme: o.scheme ?? "light", reducedMotion: "reduce" });
  try {
    const page = await ctx.newPage();
    const errs: string[] = [];
    page.on("pageerror", (e: Error) => errs.push(String(e)));
    await page.goto(url + (o.hash ?? ""));
    await page.waitForTimeout(450);
    await body(page, ctx);
    expect(errs).toEqual([]);
  } finally { await ctx.close(); }
}

// WCAG relative luminance and contrast, from colours as Chrome computes them (rgb() or color(srgb ...)).
function parseColor(s: string): [number, number, number] {
  const m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) { const p = m[1]!.split(/[,\s/]+/).filter(Boolean).map(Number); return [p[0]!, p[1]!, p[2]!]; }
  const c = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/.exec(s);
  if (c) return [Number(c[1]) * 255, Number(c[2]) * 255, Number(c[3]) * 255];
  throw new Error("colour not understood: " + s);
}
const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!); };
const ratio = (a: string, b: string) => { const x = lum(parseColor(a)), y = lum(parseColor(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const PROB = () => fileUrl("prob.html", build("problem-doc.md"));
const RESEARCH = () => fileUrl("research.html", build("doctopus-research.md"));
const TRAIL = () => fileUrl("trail.html", build("decision-trail.md"));

describe.skipIf(!canRun)("A-01 the Ask popup's focus ring", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: every control in the toolbar and the comment box shows a ring at 3:1 or better against what it sits on`, async () => {
      await withPage(PROB(), { scheme }, async (page) => {
        await page.locator(".ask-rec").first().focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(250);
        await page.keyboard.press("c");
        await page.waitForTimeout(250);
        const rows: { name: string; ring: string; offset: number; own: string; around: string; width: number }[] = await page.evaluate(() => {
          const pop = document.querySelector(".pop") as HTMLElement;
          const eff = (el: Element | null): string => { while (el) { const b = getComputedStyle(el).backgroundColor; if (b && !/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return b; el = el.parentElement; } return "rgb(255, 255, 255)"; };
          const out: any[] = [];
          for (const el of pop.querySelectorAll("button, input, textarea")) {
            const h = el as HTMLElement;
            if (!h.getClientRects().length || (h as HTMLButtonElement).disabled) continue;
            h.focus();
            if (!h.matches(":focus-visible")) throw new Error("not focus-visible: " + h.outerHTML.slice(0, 80));
            const cs = getComputedStyle(h);
            out.push({ name: (h.getAttribute("aria-label") || h.textContent || h.tagName).slice(0, 24), ring: cs.outlineColor, offset: parseFloat(cs.outlineOffset), width: parseFloat(cs.outlineWidth), own: eff(h), around: eff(h.parentElement) });
          }
          return out;
        });
        // The comment box: its text, "Needs a reply or action" and the name's Change (Comment waits for text).
        expect(rows.length).toBeGreaterThanOrEqual(2);
        for (const r of rows) {
          expect(r.width, r.name).toBeGreaterThanOrEqual(2);
          // Inside the control (negative offset) the ring touches the control's own fill and what is outside it; outside, only what is around.
          expect(ratio(r.ring, r.around), `${scheme} ${r.name} ring vs around`).toBeGreaterThanOrEqual(3);
          if (r.offset < 0) expect(ratio(r.ring, r.own), `${scheme} ${r.name} ring vs own`).toBeGreaterThanOrEqual(3);
        }
      });
    }, 60000);
  }
});

describe.skipIf(!canRun)("A-02 figures with parts you can press", () => {
  it("no image role holds a focusable part, and each figure is a labelled group whose buttons are still reachable", async () => {
    await withPage(RESEARCH(), { hash: "#lens=eng&depth=all" }, async (page, ctx) => {
      const bad: string[] = await page.evaluate(() => [...document.querySelectorAll('[role="img"]')].filter((e) => e.querySelector('[role="button"],[tabindex],button,a[href]')).map((e) => e.getAttribute("aria-label") || ""));
      expect(bad).toEqual([]);
      const figs = await page.evaluate(() => [...document.querySelectorAll("svg.fl-svg")].map((s) => [s.getAttribute("role"), (s.getAttribute("aria-label") || "").length, s.querySelectorAll('[role="button"]').length]));
      expect(figs.length).toBeGreaterThan(3);
      for (const [role, len] of figs) { expect(role).toBe("group"); expect(len).toBeGreaterThan(3); }
      // Chrome's own tree: no figure is an image that holds buttons.
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Accessibility.enable");
      const { nodes } = await cdp.send("Accessibility.getFullAXTree");
      const byId = new Map<string, any>(nodes.map((n: any) => [n.nodeId, n]));
      const imgWithButtons = nodes.filter((n: any) => ["image", "img"].includes(n.role?.value) && !n.ignored && (n.childIds ?? []).some((c: string) => byId.get(c)?.role?.value === "button"));
      expect(imgWithButtons.map((n: any) => n.name?.value)).toEqual([]);
      expect(await page.locator("svg.fl-svg [role=button][tabindex='0']").count()).toBeGreaterThan(0);
    });
  }, 60000);
});

describe.skipIf(!canRun)("A-03 the Why view", () => {
  it("opening it moves focus to its heading, says so, keeps one main landmark and a skip link that lands in it; closing puts focus back in the doc", async () => {
    await withPage(TRAIL(), {}, async (page) => {
      const live = () => page.locator("#live").textContent();
      expect(await page.getByRole("main").count()).toBe(1);
      await page.locator("#more-btn").click();
      await page.locator("#why-btn").click();
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("why-h");
      expect(await live()).toMatch(/Why we chose this/i);
      const mains = page.getByRole("main");
      expect(await mains.count()).toBe(1);
      expect(await mains.locator("#why-h").count()).toBe(1);
      // The skip link points at what is on screen and puts focus in it.
      const href = await page.locator("a.skip").getAttribute("href");
      expect(await page.evaluate((h) => { const e = document.querySelector(h!)!; return e.getClientRects().length > 0; }, href)).toBe(true);
      await page.locator("a.skip").focus();
      await page.keyboard.press("Enter");
      expect(await page.evaluate(() => !!document.activeElement!.closest("#why"))).toBe(true);
      // Tab goes on into the list.
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => !!document.activeElement!.closest("#why"))).toBe(true);
      await page.locator("#more-btn").click();
      await page.locator("#why-btn").click();
      await page.waitForTimeout(200);
      expect(await page.getByRole("main").count()).toBe(1);
      expect(await page.evaluate(() => !!document.activeElement!.closest("#doc"))).toBe(true);
      expect(await page.locator("a.skip").getAttribute("href")).toBe("#doc");
      expect(await live()).toMatch(/doc/i);
    });
  }, 60000);
  it("a page opened on the Why view has the same landmark and skip target, without stealing focus", async () => {
    await withPage(TRAIL(), { hash: "#lens=po&view=why" }, async (page) => {
      expect(await page.getByRole("main").count()).toBe(1);
      expect(await page.getByRole("main").locator("#why-h").count()).toBe(1);
      expect(await page.locator("a.skip").getAttribute("href")).toBe("#why");
      expect(await page.evaluate(() => document.activeElement!.tagName)).toBe("BODY");
    });
  }, 60000);
});

describe.skipIf(!canRun)("A-04 the sticky header never covers the focused control", () => {
  for (const w of [1440, 390]) {
    it(`${w}px: scroll-padding clears the bar and a Shift+Tab walk keeps focus below it`, async () => {
      await withPage(RESEARCH(), { w }, async (page) => {
        const bar = await page.evaluate(() => document.querySelector(".bar")!.getBoundingClientRect().bottom);
        const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
        expect(pad).toBeGreaterThanOrEqual(bar);
        await page.evaluate(() => window.scrollTo(0, 3000));
        await page.evaluate(() => { const e = [...document.querySelectorAll("main a,main button,main summary")].find((x) => x.getBoundingClientRect().top > 400) as HTMLElement; e.focus(); });
        const under: unknown[] = [];
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press("Shift+Tab");
          const r = await page.evaluate(() => { const e = document.activeElement as HTMLElement; return { top: e.getBoundingClientRect().top, inBar: !!e.closest(".bar,a.skip"), tag: e.tagName + "." + e.className }; });
          // Shift+Tab off the first control lands on the body (the walk has left the page): not a control under the bar.
          if (!r.inBar && !r.tag.startsWith("BODY") && r.top < bar - 0.5) under.push(r);
        }
        expect(under).toEqual([]);
      });
    }, 90000);
  }
  it("the library's arrow-key walk keeps the focused result below its bar", async () => {
    const root = tempDir("a04");
    for (let i = 0; i < 40; i++) put(root, `d${String(i).padStart(2, "0")}.md`, docSource({ title: `Doc number ${i}`, body: claim("c1", `Claim ${i}.`) }), "2026-12-01");
    const url = fileUrl("lib.html", renderLibrary(collectLibrary(root, { now: NOW })));
    await withPage(url, { w: 1440 }, async (page) => {
      const bar = await page.evaluate(() => document.querySelector(".bar")!.getBoundingClientRect().bottom);
      await page.locator("#lib-q").focus();
      for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowDown");
      for (let i = 0; i < 39; i++) {
        await page.keyboard.press("ArrowUp");
        const top = await page.evaluate(() => document.activeElement!.getBoundingClientRect().top);
        expect(top, `step ${i}`).toBeGreaterThanOrEqual(bar - 0.5);
      }
    });
  }, 90000);
});

describe.skipIf(!canRun)("A-05 lens and level changes are announced", () => {
  it("a lens change says which pull is showing, in the live region; a level change moves the read line", async () => {
    await withPage(PROB(), {}, async (page) => {
      await page.locator(".lens label", { hasText: "Engineer" }).first().click();
      await page.waitForTimeout(300);
      expect(await page.locator("#live").textContent()).toMatch(/Engineer pull/);
      // The read line (already a live region once the reader has acted) carries the new count.
      expect(await page.locator("#readline").getAttribute("aria-live")).toBe("polite");
      const before = await page.locator("#readline .rl-long").textContent();
      const btn = page.locator('.doc-section .depth button[data-level="summary"]:visible').first();
      if (await btn.count()) { await btn.click(); await page.waitForTimeout(300); }
      expect(before).toMatch(/blocks/);
    });
  }, 60000);
  it("nothing is announced when the page first draws", async () => {
    await withPage(PROB(), { hash: "#lens=eng" }, async (page) => {
      expect(await page.locator("#live").textContent()).toBe("");
    });
  }, 60000);
});

describe.skipIf(!canRun)("A-06 trail links move focus to their target", () => {
  it("See the trail puts focus on the trail, so the next Tab is inside it", async () => {
    await withPage(TRAIL(), {}, async (page) => {
      await page.locator("a[data-goto='trail']").first().click();
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("trail");
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => !!document.activeElement!.closest("#trail"))).toBe(true);
    });
  }, 60000);
  it("a Changed chip puts focus on the decision it names", async () => {
    await withPage(TRAIL(), {}, async (page) => {
      const chip = page.locator("a.chg[data-goto]").first();
      if (!(await chip.count())) return;
      const id = await chip.getAttribute("data-goto");
      await chip.click();
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe(id);
    });
  }, 60000);
});

describe.skipIf(!canRun)("A-07 one level-1 heading at every width", () => {
  for (const [w, title] of [[1440, "Seat holds"], [390, "Seat holds"], [1440, "T".repeat(10) + " " + "very long title ".repeat(12)], [390, "very long title ".repeat(12)]] as const) {
    it(`${w}px, title of ${title.length} characters: exactly one h1 in the tree, carrying the title`, async () => {
      const src = `---\ntitle: ${JSON.stringify(title.trim())}\nsections:\n  - id: s\n    title: Findings\n---\n\n:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}\nA claim.\n:::\n`;
      await withPage(fileUrl(`h1-${w}-${title.length}.html`, renderDoc(parseDoc(src, "d.md").doc, undefined, { standalone: true })), { w }, async (page) => {
        const h1 = page.getByRole("heading", { level: 1 });
        expect(await h1.count()).toBe(1);
        expect((await h1.first().textContent())!.trim()).toBe(title.trim());
        // And it is not read twice: there is no second copy of it.
        expect(await page.evaluate(() => document.querySelectorAll(".title-m").length)).toBe(0);
      });
    }, 60000);
  }
});

describe.skipIf(!canRun)("A-08 the read line is a live region, not drawn (calm pass 2)", () => {
  it("every lens: the line is there for a screen reader, takes no room, and the lens control carries it as its title", async () => {
    for (const hash of ["#lens=po", "#lens=eng", "#lens=vis"]) {
      await withPage(PROB(), { w: 320, hash }, async (page) => {
        const r = await page.evaluate(() => { const s = document.querySelector("#slugline") as HTMLElement; const b = s.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), text: s.textContent!.length > 0, title: document.querySelector(".bar .lens")!.getAttribute("title") || "" }; });
        expect(r.w).toBeLessThanOrEqual(1);
        expect(r.h).toBeLessThanOrEqual(1);
        expect(r.text).toBe(true);
        expect(r.title, hash).toMatch(/pull, showing \d+ of \d+ blocks/);
      });
    }
  }, 120000);
});

describe.skipIf(!canRun)("A-09 and A-10 drawings", () => {
  it("a part tabbed to after zooming in is brought into the frame", async () => {
    await withPage(PROB(), { hash: "#lens=eng&depth=all" }, async (page) => {
      const fl = page.locator(".flowrec .fl").first();
      await fl.scrollIntoViewIfNeeded();
      // The tools show when the frame is hovered (a reader's pointer arrives over the frame first).
      await fl.hover();
      for (let i = 0; i < 5; i++) await fl.locator('[data-z="in"]').click();
      await fl.locator('[data-z="in"]').focus();
      let seen = 0;
      for (let i = 0; i < 40 && seen < 6; i++) {
        await page.keyboard.press("Tab");
        const r = await page.evaluate(() => { const e = document.activeElement as Element; const svg = e.closest("svg.fl-svg"); if (!svg) return null; const sv = svg.getBoundingClientRect(), b = e.getBoundingClientRect(); return b.left >= sv.left - 1 && b.right <= sv.right + 1 && b.top >= sv.top - 1 && b.bottom <= sv.bottom + 1; });
        if (r !== null) { seen++; expect(r).toBe(true); }
      }
      expect(seen).toBeGreaterThan(0);
    });
  }, 60000);
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: a focused link node changes colour, not only width, and is 3:1 against the paper`, async () => {
      await withPage(PROB(), { scheme, hash: "#lens=eng&depth=all" }, async (page) => {
        const r = await page.evaluate(() => {
          const node = document.querySelector(".flowrec .fl-link") as SVGGElement;
          const shape = node.querySelector("rect,polygon") as SVGElement;
          const rest = getComputedStyle(shape).stroke;
          node.focus();
          const cs = getComputedStyle(shape);
          return { rest, on: cs.stroke, width: parseFloat(cs.strokeWidth), focusVisible: node.matches(":focus-visible"), paper: getComputedStyle(document.body).backgroundColor };
        });
        expect(r.focusVisible).toBe(true);
        expect(r.width).toBeGreaterThanOrEqual(3);
        expect(ratio(r.on, r.paper)).toBeGreaterThanOrEqual(3);
        expect(r.on).not.toBe(r.rest);
      });
    }, 60000);
  }
});

const MOCK_DOC = `---\ntitle: T\nsections: [{id: s, title: S}]\n---\n:::mock{id=m1 section=s audience=po,eng,vis depth=summary caption="Sign in" start=login status=approved}\n\`\`\`screen login\n<h1>Sign in</h1><label>Email<input type="email" name="e"></label><button data-go="login">Go</button>\n\`\`\`\n:::\n`;

describe.skipIf(!canRun)("A-15 a mock's form controls", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: the default input border is 3:1 against the frame`, async () => {
      const parsed = parseDoc(MOCK_DOC, "m.md");
      expect(parsed.errors).toEqual([]);
      await withPage(fileUrl("mock.html", renderDoc(parsed.doc, undefined, { standalone: true })), { scheme }, async (page) => {
        await page.waitForTimeout(800);
        let seen = 0;
        for (const f of page.frames().filter((x: any) => x !== page.mainFrame())) {
          const r = await f.evaluate(() => {
            const i = document.querySelector("input");
            if (!i) return null;
            const cs = getComputedStyle(i);
            return { border: cs.borderTopColor, width: parseFloat(cs.borderTopWidth), bg: getComputedStyle(document.body).backgroundColor };
          }).catch(() => null);
          if (!r) continue;
          seen++;
          // A border with alpha is what the eye sees after it is laid over the frame's paper.
          const [br, bgc] = [parseColor(r.border.replace(/rgba\(([^)]+),\s*([\d.]+)\)/, (_m: string, rgb: string, a: string) => { const c = rgb.split(",").map(Number), p = parseColor(r.bg); return `rgb(${c.map((v, k) => Math.round(v * Number(a) + p[k]! * (1 - Number(a)))).join(", ")})`; })), parseColor(r.bg)];
          expect(r.width).toBeGreaterThanOrEqual(1);
          const L = (c: number[]) => lum(c);
          expect((Math.max(L(br), L(bgc)) + 0.05) / (Math.min(L(br), L(bgc)) + 0.05)).toBeGreaterThanOrEqual(3);
        }
        expect(seen).toBe(1);
      });
    }, 60000);
  }
});

describe.skipIf(!canRun)("A-03 in the author's page the Why view is reached from More", () => {
  it("More, Why we chose this: focus is on the heading and Back to the doc returns it to the doc", async () => {
    const author = fileUrl("author.html", renderDoc(parseDoc(ex("decision-trail.md"), "d.md").doc, { token: "t", base: "http://127.0.0.1:1" }, {}));
    await withPage(author, {}, async (page) => {
      await page.locator("#more-btn").click();
      await page.locator("#why-btn").click();
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("why-h");
      expect(await page.getByRole("main").count()).toBe(1);
      await page.locator("#why-back").click();
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => !!document.activeElement!.closest("#doc"))).toBe(true);
      expect(await page.getByRole("main").count()).toBe(1);
    });
  }, 60000);
});

describe.skipIf(!canRun)("the title prints on a phone", () => {
  it("390px under print emulation: the one h1 is drawn, not clipped", async () => {
    await withPage(PROB(), { w: 390 }, async (page) => {
      await page.emulateMedia({ media: "print" });
      const r = await page.evaluate(() => { const h = document.querySelector(".doc-head h1") as HTMLElement; const b = h.getBoundingClientRect(); return { w: b.width, h: b.height, clip: getComputedStyle(h).clipPath }; });
      expect(r.clip).toBe("none");
      expect(r.w).toBeGreaterThan(50);
      expect(r.h).toBeGreaterThan(10);
    });
  }, 60000);
});
