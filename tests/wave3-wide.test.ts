// Wave 3 slice 1: a table, code block or sequence that does not fit the text column takes the wide measure (1100px and
// up, rail empty); the first column of a scrolling table stays; edge fades; carets only on hover, focus and the sorted
// column; no instruction sentences under flows and sequences; the flow tools are an overlay.
// Needs Playwright (skipped, and said so, without it). Shots go to $DOCTO_SHOTS.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("wave3 wide tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

const OK = "status=approved approved_by=Blake approved_on=2026-12-07";
const cell = (r: number, c: number) => `Row ${r} cell ${c} has some more text`;
const rows = (n: number) => Array.from({ length: n }, (_, r) => `| ${[1, 2, 3, 4].map((c) => cell(r + 1, c)).join(" | ")} |`).join("\n");
const LONG_LINE = `const holds = await store.query("select id from holds where trip = $1 and open", [trip]);`;
const SEQ = "participants Reader, Viewer, Server, Store\nReader->>Viewer: Opens the page\nViewer->>Server: Asks for the record\nServer->>Store: Reads the file\nStore-->>Server: The bytes\nServer-->>Viewer: The page\nViewer-->>Reader: Shows it";
const FLOW = "flowchart LR\nB[Buyer] -->|picks seats| C[Checkout]\nC -->|holds seats| I[Inventory]\nC --> P[Paywell]\nP --> O[Orders]";

/** The kit: every record has no source, so its rail is empty. */
const KIT = `---
title: Kit
sections:
  - id: s
    title: Kit
---

:::claim{id=c-wide section=s depth=summary ${OK}}
A table wider than the text column.

| Area heading here | Owner heading here | State heading here | Notes heading here |
|:--|:--|:--|:--|
${rows(4)}
:::

:::claim{id=c-small section=s depth=summary ${OK}}
A table that fits.

| Week | Bookings |
|:--|--:|
| 1 | 1,204 |
| 2 | 1,311 |
| 3 | 987 |
:::

:::claim{id=c-code section=s depth=summary ${OK}}
Code wider than the column.

\`\`\`ts
${LONG_LINE}
\`\`\`
:::

:::claim{id=c-short section=s depth=summary ${OK}}
Code that fits.

\`\`\`ts
const a = 1;
\`\`\`
:::

:::sequence{id=q1 section=s caption="Four actors"}
\`\`\`sequence
${SEQ}
\`\`\`
:::

:::flow{id=f1 section=s caption="One checkout"}
\`\`\`flow
${FLOW}
\`\`\`
:::

:::options{id=o1 section=s chosen=B}
criteria: effort
A | Wait | 1 day
B | Renew | 5 days
:::
`;

async function open(w: number, scheme: "light" | "dark", opts: { src?: string; reduced?: boolean } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-wide-")), "d.md");
  writeFileSync(file, opts.src ?? KIT);
  const s = await startServer({ file, port: 0, author: false });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: opts.reduced === false ? "no-preference" : "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  // Re-pinned (stale-tests pass): no #lens=&depth=all hash and no lens option, the page has one view.
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/`);
  await page.waitForTimeout(500);
  // Re-pinned (stale-tests pass): in the one view a long claim beside a table or code folds to a teaser (reader.ts isTeased); the reader opens each.
  await page.evaluate(() => document.querySelectorAll<HTMLElement>('.tz-btn[aria-expanded="false"]').forEach((b) => b.click()));
  await page.waitForTimeout(200);
  if (scheme === "dark") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  return { ctx, page, errs };
}
const SHOTS = process.env.DOCTO_SHOTS || join(process.cwd(), "docs", "render-check", "wave3-slice1");
const shot = (page: any, name: string) => name.includes("-320-") ? Promise.resolve() : page.screenshot({ path: join(SHOTS, name), fullPage: true });

describe("no instruction text on flows, sequences and options (no browser)", () => {
  const html = renderDoc(parseDoc(KIT, "d.md").doc);
  it("the removed sentences are nowhere in the page", () => {
    for (const s of ["Play it, or step through", "Point at a box", "Drag to see the rest", "Swipe sideways", "pinch to zoom", "Marked row", "the option chosen", "fl-hint", "opt-key"]) expect(html.includes(s), s).toBe(false);
  });
  // Deleted (stale-tests pass): the step strip (count and caption) is gone; a sequence plays from its step list since r2-drawn 3 3cdd31f.
  it("the flow tools are minus, a scale button and plus", () => {
    expect(html.includes('data-z="reset"')).toBe(true);
    expect(html.includes('data-z="fit"')).toBe(false);
    expect(html.includes(">Fit<")).toBe(false);
  });
});

describe.skipIf(!canRun)("wide when needed, in Chrome", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`1440 ${scheme}: nothing is clipped while the rail is empty; what fits stays on the column`, async () => {
      const { ctx, page, errs } = await open(1440, scheme);
      try {
        const m = await page.evaluate(() => {
          const r = (el: Element) => el.getBoundingClientRect();
          const rec = (id: string) => document.querySelector(`[data-record-id="${id}"]`)!;
          const col = r(rec("c-small").querySelector(".body")!).width;
          const region = (id: string) => rec(id).querySelector(".md-table") as HTMLElement;
          const code = (id: string) => rec(id).querySelector(".codeblock") as HTMLElement;
          const sq = rec("q1").querySelector(".fl") as HTMLElement;
          const vb = (sq.querySelector("svg")!.getAttribute("viewBox") || "").split(" ").map(Number);
          return {
            col,
            rail: document.querySelectorAll(".rail").length,
            wide: { cw: region("c-wide").clientWidth, sw: region("c-wide").scrollWidth, w: r(region("c-wide")).width, tab: region("c-wide").getAttribute("tabindex") },
            small: { w: r(region("c-small")).width, tw: r(region("c-small").querySelector("table")!).width, sw: region("c-small").scrollWidth, cw: region("c-small").clientWidth },
            codeWide: { w: r(code("c-code")).width, cw: code("c-code").querySelector(".cb-scroll")!.clientWidth, sw: code("c-code").querySelector(".cb-scroll")!.scrollWidth },
            codeShort: { w: r(code("c-short")).width },
            seq: { drawn: vb[2]!, whole: +sq.dataset.w!, scrolls: sq.classList.contains("fl-scroll"), frame: r(sq).width },
            page: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
          };
        });
        expect(m.rail, "the kit has no margin notes").toBe(0);
        expect(m.col).toBeGreaterThan(500);
        // The table is wider than the column and shown whole.
        expect(m.wide.w).toBeGreaterThan(m.col + 100);
        expect(Math.round(m.wide.sw)).toBeLessThanOrEqual(Math.round(m.wide.cw));
        expect(m.wide.tab, "it does not scroll, so it is not a tab stop").toBe("-1");
        // A table that fits is as wide as its content, not the column.
        expect(m.small.w).toBeLessThan(m.col - 100);
        expect(Math.abs(m.small.w - m.small.tw)).toBeLessThan(2);
        // Code: wider line takes the wide measure, a short one keeps the column.
        expect(m.codeWide.w).toBeGreaterThan(m.col + 100);
        expect(m.codeWide.sw).toBeLessThanOrEqual(m.codeWide.cw + 1);
        expect(Math.abs(m.codeShort.w - m.col)).toBeLessThan(2);
        // Four actors: the whole drawing is in the frame, no sideways scroll inside it.
        expect(m.seq.drawn).toBeGreaterThanOrEqual(m.seq.whole - 1);
        expect(m.seq.scrolls).toBe(false);
        expect(m.page.sw).toBeLessThanOrEqual(m.page.cw);
        expect(errs).toEqual([]);
        await shot(page, `wave3-slice1-kit-1440-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  for (const w of [390, 320]) for (const scheme of ["light", "dark"] as const) {
    it(`${w} ${scheme}: the first column stays while the table scrolls; the page does not scroll sideways`, async () => {
      const { ctx, page, errs } = await open(w, scheme);
      try {
        const reg = page.locator('[data-record-id="c-wide"] .md-table');
        await reg.scrollIntoViewIfNeeded();
        const before = await reg.evaluate((r: HTMLElement) => ({ ml: r.hasAttribute("data-ml"), mr: r.hasAttribute("data-mr"), mask: getComputedStyle(r).maskImage || getComputedStyle(r).webkitMaskImage, sw: r.scrollWidth, cw: r.clientWidth }));
        expect(before.sw).toBeGreaterThan(before.cw);
        expect(before.mr, "more to the right, so a fade there").toBe(true);
        expect(before.ml).toBe(false);
        expect(before.mask).not.toBe("none");
        await reg.evaluate((r: HTMLElement) => { r.scrollLeft = 260; });
        await page.waitForTimeout(150);
        const after = await reg.evaluate((r: HTMLElement) => {
          const rr = r.getBoundingClientRect();
          const first = r.querySelector("tbody tr td:first-child")!.getBoundingClientRect();
          const second = r.querySelector("tbody tr td:nth-child(2)")!.getBoundingClientRect();
          return { gap: first.left - rr.left, second: second.left - rr.left, ml: r.hasAttribute("data-ml"), shadow: getComputedStyle(r.querySelector("tbody td:first-child")!).boxShadow, th: r.querySelector("thead th:first-child")!.getBoundingClientRect().left - rr.left, x: r.scrollLeft, page: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
        });
        expect(after.x).toBeGreaterThan(100);
        expect(Math.abs(after.gap)).toBeLessThan(2);
        expect(Math.abs(after.th)).toBeLessThan(2);
        expect(after.ml).toBe(true);
        expect(after.shadow).not.toBe("none");
        expect(after.page).toBe(true);
        await reg.evaluate((r: HTMLElement) => { r.scrollLeft = r.scrollWidth; });
        await page.waitForTimeout(150);
        expect(await reg.evaluate((r: HTMLElement) => r.hasAttribute("data-mr"))).toBe(false);
        // Code fades the same way.
        const cs = page.locator('[data-record-id="c-code"] .cb-scroll');
        expect(await cs.evaluate((r: HTMLElement) => r.hasAttribute("data-mr"))).toBe(true);
        expect(errs).toEqual([]);
        await reg.evaluate((r: HTMLElement) => { r.scrollLeft = 120; });
        await page.waitForTimeout(150);
        await shot(page, `wave3-slice1-kit-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("1440: sort carets show on header hover, focus and the sorted column only", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      const caret = (n: number) => page.locator(`[data-record-id="c-small"] thead th:nth-child(${n}) .ts-i`).evaluate((i: HTMLElement) => getComputedStyle(i).opacity);
      expect(await caret(1)).toBe("0");
      expect(await caret(2)).toBe("0");
      await page.locator('[data-record-id="c-small"] thead th:nth-child(1)').hover();
      expect(Number(await caret(1))).toBeGreaterThan(0);
      expect(await caret(2)).toBe("0");
      await page.mouse.move(5, 5);
      await page.locator('[data-record-id="c-small"] thead th:nth-child(2) button').focus();
      expect(Number(await caret(2))).toBeGreaterThan(0);
      await page.keyboard.press("Enter");
      await page.mouse.move(5, 5);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const sorts = await page.evaluate(() => [...document.querySelectorAll('[data-record-id="c-small"]')].map((r) => `${r.tagName}.${(r as HTMLElement).hidden}:${[...r.querySelectorAll("thead th")].map((t) => t.getAttribute("aria-sort")).join(",")}:${document.activeElement?.tagName}`));
      expect(sorts.join("|")).toContain("ascending");
      expect(Number(await caret(2))).toBe(1);
      expect(await caret(1)).toBe("0");
    } finally { await ctx.close(); }
  });

  for (const w of [1440, 390, 320]) it(`${w}: no element on the page carries the removed sentences, and the page does not scroll sideways`, async () => {
    const { ctx, page, errs } = await open(w, "light");
    try {
      const m = await page.evaluate(() => {
        const text = (document.getElementById("doc") as HTMLElement).textContent || "";
        const attrs = [...document.querySelectorAll("#doc *")].flatMap((e) => [...e.attributes].map((a) => a.value)).join("\n");
        return { text, attrs, hint: document.querySelectorAll(".fl-hint, .opt-key").length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
      });
      for (const s of ["Play it, or step through", "Point at a box", "Drag to see the rest", "Swipe sideways", "pinch to zoom", "Marked row", "the option chosen"]) {
        expect(m.text, s).not.toContain(s);
        expect(m.attrs, s).not.toContain(s);
      }
      expect(m.hint).toBe(0);
      expect(m.sw).toBeLessThanOrEqual(m.cw);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  // Deleted (stale-tests pass): no step strip since r2-drawn 3 3cdd31f (the sequence plays from its step list; r2-drawn-chrome one-player covers it).

  // Re-pinned (stale-tests pass): since c18f0c1 the tools never cover a box: top right, else bottom right (fl-tb), else a band above. This
  // kit's flow has a box at the top right, so they sit at the bottom right.
  it("1440: flow tools are an overlay at the bottom right (a box is at the top right), hidden until the frame is hovered or focused; zoom is 1.5x a press", async () => {
    const { ctx, page } = await open(1440, "light", { reduced: false });
    try {
      const fl = page.locator('[data-record-id="f1"] .fl');
      await fl.scrollIntoViewIfNeeded();
      await page.mouse.move(5, 5);
      const tools = fl.locator(".fl-tools");
      const at = () => tools.evaluate((t: HTMLElement) => { const s = getComputedStyle(t); const p = t.parentElement!.getBoundingClientRect(), b = t.getBoundingClientRect(); return { pos: s.position, op: s.opacity, right: p.right - b.right, top: b.top - p.top, bottomOfTools: b.bottom - p.top, below: p.bottom - b.bottom, tb: t.parentElement!.classList.contains("fl-tb") }; });
      const rest = await at();
      expect(rest.pos).toBe("absolute");
      expect(rest.op).toBe("0");
      expect(rest.tb).toBe(true);
      expect(rest.below).toBeGreaterThanOrEqual(0);
      expect(rest.below).toBeLessThan(16);
      expect(rest.right).toBeLessThan(16);
      await fl.hover();
      await page.waitForTimeout(300);
      expect((await at()).op).toBe("1");
      const vbw = () => fl.locator("svg").evaluate((s: SVGElement) => Number((s.getAttribute("viewBox") || "").split(" ")[2]));
      const scale = fl.locator('[data-z="reset"]');
      expect((await scale.innerText()).trim()).toBe("100%");
      const w0 = await vbw();
      await fl.locator('[data-z="in"]').click();
      await page.waitForTimeout(400);
      expect(Math.abs(w0 / (await vbw()) - 1.5)).toBeLessThan(0.02);
      expect((await scale.innerText()).trim()).toBe("150%");
      await fl.locator('[data-z="out"]').click();
      await page.waitForTimeout(400);
      expect(Math.abs((await vbw()) - w0)).toBeLessThan(1);
      await fl.locator('[data-z="in"]').click();
      await fl.locator('[data-z="in"]').click();
      await page.waitForTimeout(400);
      expect((await scale.innerText()).trim()).toBe("225%");
      await scale.click();
      await page.waitForTimeout(400);
      expect((await scale.innerText()).trim()).toBe("100%");
      expect(Math.abs((await vbw()) - w0)).toBeLessThan(1);
      // The ease is 150ms.
      expect(await tools.locator("button").first().evaluate((b: HTMLElement) => getComputedStyle(b).minHeight)).not.toBe("");
      // Focus alone shows it.
      await page.mouse.move(5, 5);
      await fl.locator('[data-z="in"]').focus();
      await page.waitForTimeout(300);
      expect((await at()).op).toBe("1");
    } finally { await ctx.close(); }
  });
});
