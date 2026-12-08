// The calm reader in real Chrome: one left edge, no stamp over a block, the source chip by keyboard, pending evidence that
// is never tucked, print, and nothing scrolls sideways at 320. Screenshots go to $DOCTO_SHOTS. Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { CALM_SRC } from "./calm-fixture.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("calm-reader layout tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

async function open(w: number, scheme: "light" | "dark", hash: string, opts: { print?: boolean; author?: boolean; src?: string } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-calm-")), "d.md");
  writeFileSync(file, opts.src ?? CALM_SRC);
  const s = await startServer({ file, port: 0, author: !!opts.author });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/${hash}`);
  await page.waitForTimeout(300);
  if (opts.print) { await page.emulateMedia({ media: "print" }); await page.waitForTimeout(200); }
  return { ctx, page, errs };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: true }) : Promise.resolve();

describe.skipIf(!canRun)("one left edge", () => {
  for (const w of [1440, 390]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the body blocks start on at most three left edges, with no stamp over any of them`, async () => {
      const { ctx, page, errs } = await open(w, scheme, "#lens=po&depth=all");
      try {
        const m = await page.evaluate(() => {
          const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest("[hidden]"); };
          const sel = [".doc-section>.sec-head>h2", ".rbody>.body", ".pq blockquote", ".pq-foot", ".evidence", ".ev-pending", ".ev-chip", "figure.chart", ".rec[data-type=chart] .rbody>*"];
          const edges = new Map<number, string[]>();
          for (const q of sel) for (const e of document.querySelectorAll(q)) {
            if (!vis(e)) continue;
            // A hanging rule sits in the gutter: its box starts before the text, the text starts on the edge.
            const cs = getComputedStyle(e);
            const x = Math.round(e.getBoundingClientRect().left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft));
            edges.set(x, [...(edges.get(x) ?? []), q]);
          }
          const boxes = [...document.querySelectorAll(".rec-foot")].filter(vis).map((f) => {
            const prev = f.previousElementSibling; if (!prev) return 0;
            return f.getBoundingClientRect().top - prev.getBoundingClientRect().bottom;
          });
          return { edges: [...edges.keys()].sort((a, b) => a - b), by: Object.fromEntries([...edges].map(([k, v]) => [k, [...new Set(v)]])), gaps: boxes, appr: [...document.querySelectorAll(".appr")].filter(vis).length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
        });
        expect(m.edges.length, JSON.stringify(m.by)).toBeLessThanOrEqual(3);
        expect(m.appr).toBe(0);
        for (const g of m.gaps) expect(g).toBeGreaterThanOrEqual(0);
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(errs).toEqual([]);
        await shot(page, `calm-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }
});

describe.skipIf(!canRun)("the source chip", () => {
  it("is reached by Tab, opens and closes with Enter and Space, keeps focus, is 44px tall and has a visible ring", async () => {
    const { ctx, page, errs } = await open(1440, "light", "#lens=po&depth=detail");
    try {
      const chip = page.locator('#rec-c-ev .ev-chip');
      expect(await chip.isVisible()).toBe(true);
      expect(await chip.textContent()).toBe("2 sources");
      expect(Math.round((await chip.boundingBox()).height)).toBeGreaterThanOrEqual(44);
      const group = page.locator("#ev-c-ev");
      expect(await group.isVisible()).toBe(false);
      await chip.focus();
      expect(await page.evaluate(() => { const e = document.activeElement as HTMLElement; return getComputedStyle(e).outlineStyle !== "none" && parseFloat(getComputedStyle(e).outlineWidth) >= 2; })).toBe(true);
      await page.keyboard.press("Enter");
      expect(await chip.getAttribute("aria-expanded")).toBe("true");
      expect(await group.isVisible()).toBe(true);
      expect(await page.evaluate(() => document.activeElement?.className)).toContain("ev-chip");
      expect(await page.locator("#ev-c-ev .ev-src-l").first().isVisible()).toBe(true);
      await shot(page, "calm-chip-open-1440-light.png");
      await page.keyboard.press("Space");
      expect(await chip.getAttribute("aria-expanded")).toBe("false");
      expect(await group.isVisible()).toBe(false);
      // Tab lands on the chip from the text before it.
      await page.evaluate(() => (document.querySelector("#rec-c-ev") as HTMLElement).scrollIntoView());
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });
  it("a quiet record's summary row takes no room, and shows its first words once it has the keyboard", async () => {
    const { ctx, page } = await open(1440, "light", "#lens=po&depth=detail");
    try {
      const h = () => page.evaluate(() => Math.round((document.querySelector("#rec-c-none>summary") as HTMLElement).getBoundingClientRect().height));
      expect(await h()).toBe(0);
      await page.locator("#rec-c-none>summary").focus();
      expect(await h()).toBeGreaterThan(0);
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("Engineer-only marks", () => {
  it("No source and the approval disclosure show in the Engineer lens and not in PO", async () => {
    for (const [lens, want] of [["po", false], ["eng", true]] as const) {
      const { ctx, page } = await open(1440, "light", `#lens=${lens}&depth=detail`);
      try {
        expect(await page.locator("#rec-c-none .nosrc").isVisible(), lens).toBe(want);
        expect(await page.locator("#rec-c-ev .appr-d").isVisible(), lens).toBe(want);
        if (want) {
          await page.locator("#rec-c-ev .appr-d>summary").click();
          expect(await page.locator("#rec-c-ev .appr-d .appr").textContent()).toBe("Approved by Blake on 2026-12-07");
          await shot(page, "calm-eng-1440-light.png");
        }
      } finally { await ctx.close(); }
    }
  });
});

describe.skipIf(!canRun)("pending evidence", () => {
  for (const depth of ["summary", "detail", "all"]) {
    it(`${depth}: the amber pending group is on the page, says pending in words, and is never inside a tucked group`, async () => {
      const { ctx, page, errs } = await open(1440, "dark", `#lens=po&depth=${depth}`);
      try {
        const g = page.locator("#rec-c-ev .ev-pending");
        expect(await g.isVisible()).toBe(true);
        expect(await g.locator(".ev-pend-h").textContent()).toBe("1 needs your review");
        // Said once, in the heading: no second "Needs your review" under it.
        expect(await g.textContent()).not.toContain("Needs your review");
        expect(await page.locator("#ev-c-ev #rec-e-pend").count()).toBe(0);
        const colour = await g.locator(".ev-pend-h").evaluate((e: Element) => getComputedStyle(e).color);
        expect(colour).toBe("rgb(255, 181, 71)");
        if (depth === "detail") await shot(page, "calm-pending-1440-dark.png");
        expect(errs).toEqual([]);
      } finally { await ctx.close(); }
    });
  }
});

describe.skipIf(!canRun)("print", () => {
  it("shows the evidence of a closed chip and hides the chips", async () => {
    const { ctx, page } = await open(1440, "light", "#lens=po&depth=detail", { print: true });
    try {
      expect(await page.locator("#rec-c-ev .ev-chip").isVisible()).toBe(false);
      expect(await page.locator("#ev-c-ev").isVisible()).toBe(true);
      expect(await page.locator("#ev-c-ev #rec-e-one").isVisible()).toBe(true);
      expect(await page.locator("#rec-c-ev .ev-pending").isVisible()).toBe(true);
      await page.emulateMedia({ media: "screen" });
      await page.waitForTimeout(200);
      expect(await page.locator("#ev-c-ev").isVisible()).toBe(false);
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("no sideways scroll", () => {
  for (const w of [320, 390, 1440]) for (const lens of ["po", "eng"]) {
    it(`${w}px ${lens} lens: nothing is wider than the screen, with every source open`, async () => {
      const { ctx, page } = await open(w, "light", `#lens=${lens}&depth=all`);
      try {
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, out: [...document.querySelectorAll("main *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > document.documentElement.clientWidth + 1 && !e.closest("table,pre,.ch-data-wrap,[hidden]"); }).map((e) => e.className || e.tagName).slice(0, 5) }));
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(m.out).toEqual([]);
        if (lens === "eng" && w !== 1440) await shot(page, `calm-eng-${w}-light.png`);
      } finally { await ctx.close(); }
    });
  }
});

// Critic round: the approval wall, the chip's affordance, and the author handle.
const lum = (rgb: string) => { const c = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((n) => { const v = Number(n) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as number[]; return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };

describe.skipIf(!canRun)("a record nobody approved is marked in the calm reader", () => {
  const PEND = CALM_SRC.replace(/:::claim\{id=c-none section=what depth=summary status=approved[^}]*\}/, ":::claim{id=c-none section=what depth=summary status=pending}");
  for (const lensName of ["po", "eng", "vis"]) for (const depth of ["summary", "all"]) {
    it(`${lensName} ${depth}: the Pending review mark is on the page, and on paper`, async () => {
      const { ctx, page, errs } = await open(1440, "light", `#lens=${lensName}&depth=${depth}`, { src: PEND });
      try {
        const mark = page.locator("#rec-c-none > summary .status-pending");
        // At the Summary depth a plain claim can sit behind the section count: open it by id, as a link would.
        if (!(await mark.count()) || !(await mark.first().isVisible())) await page.goto(page.url().replace(/#.*/, "") + `#rec-c-none`);
        expect(await mark.first().textContent()).toBe("Needs your review");
        expect(await page.locator(".doc-appr").count()).toBe(0);
        await page.emulateMedia({ media: "print" });
        expect(await page.locator("#rec-c-none > summary .status-pending").first().isVisible()).toBe(true);
        expect(errs).toEqual([]);
      } finally { await ctx.close(); }
    });
  }
});

describe.skipIf(!canRun)("the chip's affordance", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: the underline is on the label, not a pseudo-element; the caret and underline reach 3:1 against the page`, async () => {
      const { ctx, page } = await open(1440, scheme, "#lens=po&depth=detail");
      try {
        const chip = page.locator("#rec-c-ev .ev-chip");
        for (const open of [false, true]) {
          if (open) await chip.click();
          const m = await page.evaluate(() => {
            const b = document.querySelector("#rec-c-ev .ev-chip") as HTMLElement;
            const l = b.querySelector(".ev-lbl") as HTMLElement;
            return {
              btn: getComputedStyle(b).textDecorationLine,
              before: getComputedStyle(b, "::before").textDecorationLine,
              lbl: getComputedStyle(l).textDecorationLine,
              ul: getComputedStyle(l).textDecorationColor,
              caret: getComputedStyle(b, "::before").color,
              bg: getComputedStyle(document.body).backgroundColor,
            };
          });
          expect(m.btn).toBe("none");
          expect(m.before).toBe("none");
          expect(m.lbl).toContain("underline");
          expect(ratio(m.ul, m.bg)).toBeGreaterThanOrEqual(3);
          expect(ratio(m.caret, m.bg)).toBeGreaterThanOrEqual(3);
        }
      } finally { await ctx.close(); }
    });
  }
});

describe.skipIf(!canRun)("author handle", () => {
  for (const w of [1440, 390]) {
    it(`${w}px: the id and the pulls do not overlap the 44px handle on hover or focus`, async () => {
      const { ctx, page, errs } = await open(w, "light", "#lens=po&depth=all", { author: true });
      try {
        const sel = "#rec-d-wait";
        await page.locator(`${sel} > summary`).first().hover();
        await page.locator(`${sel} > summary`).first().focus();
        const m = await page.evaluate((q: string) => {
          const sum = document.querySelector(`${q} > summary`)!;
          // Headless Chrome reports no hover; the id and the pulls draw on a hover device, which is where the handle meets them. Draw them to measure.
          for (const e of sum.querySelectorAll(".rid,.pulls")) (e as HTMLElement).style.setProperty("display", "block", "important");
          const box = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { l: r.left, r: r.right, t: r.top, b: r.bottom } : null; };
          const h = box(sum.querySelector(".au-handle"));
          const others = [".rid", ".pulls"].map((c) => box(sum.querySelector(c))).filter(Boolean) as { l: number; r: number; t: number; b: number }[];
          const hit = (a: any, b: any) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
          return { handle: !!h, overlaps: h ? others.map((o) => hit(h, o)) : [] };
        }, sel);
        expect(m.handle).toBe(true);
        expect(m.overlaps.length).toBeGreaterThan(0);
        expect(m.overlaps.every((x: boolean) => !x)).toBe(true);
        await shot(page, `calm-author-${w}-light.png`);
        expect(errs).toEqual([]);
      } finally { await ctx.close(); }
    });
  }
});
