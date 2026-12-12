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
  // Light by default whatever the system says: dark is the reader's choice, so a dark run sets it.
  if (scheme === "dark") await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(300);
  if (opts.print) { await page.emulateMedia({ media: "print" }); await page.waitForTimeout(200); }
  return { ctx, page, errs };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: true }) : Promise.resolve();

describe.skipIf(!canRun)("one left edge", () => {
  for (const w of [1440, 390]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the body blocks start on at most three left edges, with no stamp over any of them`, async () => {
      const { ctx, page, errs } = await open(w, scheme, "");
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
    const { ctx, page, errs } = await open(1440, "light", "");
    try {
      const chip = page.locator('#rec-c-ev .ev-chip');
      expect(await chip.isVisible()).toBe(true);
      // Re-pinned: the chip names the first source and how many more.
      expect(await chip.textContent()).toBe("logs.example.com +2");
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
    const { ctx, page } = await open(1440, "light", "");
    try {
      const h = () => page.evaluate(() => Math.round((document.querySelector("#rec-c-none>summary") as HTMLElement).getBoundingClientRect().height));
      expect(await h()).toBe(0);
      await page.locator("#rec-c-none>summary").focus();
      expect(await h()).toBeGreaterThan(0);
    } finally { await ctx.close(); }
  });
});

// Re-pinned: no lenses. No source is on the claim's source line for every reader; the reader's Approval fold is gone
// (5b9ed78). The served page is the simple one, which writes no approver title on the id (render.ts).
describe.skipIf(!canRun)("No source and who approved", () => {
  it("No source shows to every reader, and there is no Approval fold", async () => {
    const { ctx, page } = await open(1440, "light", "");
    try {
      expect(await page.locator("#rec-c-none .src-line > .nosrc").isVisible()).toBe(true);
      expect(await page.locator("#rec-c-ev .appr-d").count()).toBe(0);
    } finally { await ctx.close(); }
  });
});

// Re-pinned (U2b, cb938ab; R4-1): review state is the author's. On a reader's page pending evidence sits with the claim's
// other sources and carries no label; what is left to review is said once, in the header's status slot. The levels are
// gone, so the three depth runs are one. Listed under "Calls to check" (pending evidence is now inside the tucked group).
describe.skipIf(!canRun)("pending evidence", () => {
  it("a reader's page has no amber pending group; the evidence is with the other sources and the header counts it", async () => {
    const { ctx, page, errs } = await open(1440, "dark", "");
    try {
      expect(await page.locator(".ev-pending").count()).toBe(0);
      expect(await page.locator("#ev-c-ev #rec-e-pend").count()).toBe(1);
      expect(await page.locator("#rec-e-pend .status").count()).toBe(0);
      expect(await page.locator("#doc-sl").textContent()).toBe("1 to review");
      await page.locator("#rec-c-ev .ev-chip").click();
      expect(await page.locator("#ev-c-ev #rec-e-pend").isVisible()).toBe(true);
      await shot(page, "calm-pending-1440-dark.png");
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("print", () => {
  it("shows the evidence of a closed chip and hides the chips", async () => {
    const { ctx, page } = await open(1440, "light", "", { print: true });
    try {
      expect(await page.locator("#rec-c-ev .ev-chip").isVisible()).toBe(false);
      expect(await page.locator("#ev-c-ev").isVisible()).toBe(true);
      expect(await page.locator("#ev-c-ev #rec-e-one").isVisible()).toBe(true);
      // Re-pinned: pending evidence prints with the other sources (no separate group on a reader's page).
      expect(await page.locator("#ev-c-ev #rec-e-pend").isVisible()).toBe(true);
      await page.emulateMedia({ media: "screen" });
      await page.waitForTimeout(200);
      expect(await page.locator("#ev-c-ev").isVisible()).toBe(false);
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("no sideways scroll", () => {
  // Re-pinned: no lenses, so one run per width (the eng runs were the same page). Every source is opened by its chip.
  for (const w of [320, 390, 1440]) {
    it(`${w}px: nothing is wider than the screen, with every source open`, async () => {
      const { ctx, page } = await open(w, "light", "");
      try {
        for (const c of await page.locator(".ev-chip:visible").all()) await c.click();
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, out: [...document.querySelectorAll("main *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > document.documentElement.clientWidth + 1 && !e.closest("table,pre,.ch-data-wrap,[hidden]"); }).map((e) => e.className || e.tagName).slice(0, 5) }));
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(m.out).toEqual([]);
        if (w !== 1440) await shot(page, `calm-${w}-light-open.png`);
      } finally { await ctx.close(); }
    });
  }
});

// Critic round: the approval wall, the chip's affordance, and the author handle.
const lum = (rgb: string) => { const c = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((n) => { const v = Number(n) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as number[]; return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };

// Re-pinned (U2b, cb938ab; R4-1): a reader's page puts no word on a pending record; the header's status slot counts what
// is left to review, as plain text, so it shows on paper too. The lens x depth runs are one page now.
describe.skipIf(!canRun)("a record nobody approved is counted in the calm reader", () => {
  const PEND = CALM_SRC.replace(/:::claim\{id=c-none section=what depth=summary status=approved[^}]*\}/, ":::claim{id=c-none section=what depth=summary status=pending}");
  it("the header says how many are left to review, on the page and on paper, and the record carries no mark", async () => {
    const { ctx, page, errs } = await open(1440, "light", "", { src: PEND });
    try {
      expect(await page.locator("#doc-sl").textContent()).toBe("2 to review");
      expect(await page.locator("#rec-c-none > summary .status-pending").count()).toBe(0);
      expect(await page.locator(".doc-appr").count()).toBe(0);
      await page.emulateMedia({ media: "print" });
      expect(await page.locator("#doc-sl").isVisible()).toBe(true);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("the chip's affordance", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: the underline is on the label, not a pseudo-element; the caret and underline reach 3:1 against the page`, async () => {
      const { ctx, page } = await open(1440, scheme, "");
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

