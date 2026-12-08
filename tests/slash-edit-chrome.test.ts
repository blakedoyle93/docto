// Slash menu, no-reload swaps, undo and redo keys, and Duplicate on the author's page, in real Chrome. Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("slash-edit chrome tests skipped: no Playwright");

const filler = Array.from({ length: 14 }, (_, i) => `:::note{id=n${i} section=a depth=detail status=approved}\nFiller paragraph number ${i} so the page is long enough to scroll, with a few more words to take a line or two of room.\n:::\n`).join("\n");
const SRC = `---
title: Ferry holds
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
---

:::claim{id=c1 section=a depth=detail status=approved approved_by=Ann approved_on=2026-12-01}
A seat hold lasts ten minutes.
:::

${filler}
:::claim{id=c2 section=b depth=detail status=pending}
Holds can be renewed.
:::
`;

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

async function open(w = 1440, scheme: "light" | "dark" = "light") {
  const file = join(mkdtempSync(join(tmpdir(), "docto-slash-")), "d.md");
  writeFileSync(file, SRC);
  const s = await startServer({ file, port: 0, author: true });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=eng&depth=all`);
  await page.waitForTimeout(400);
  const navs: string[] = [];
  page.on("framenavigated", (f: any) => navs.push(f.url()));
  await page.evaluate(() => { (window as any).__same = 1; });
  const doc = () => parseDoc(readFileSync(file, "utf8"), file).doc;
  return { ctx, page, errs, navs, doc, file };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name) }) : Promise.resolve();
const live = (page: any) => page.evaluate(() => document.getElementById("au-live")?.textContent ?? "");

describe.skipIf(!canRun)("slash menu, swaps, undo and redo", () => {
  it("/ on a focused record opens a combobox over a listbox: Text first, type to filter, arrows, Enter, Esc", async () => {
    const { ctx, page, errs } = await open();
    try {
      await page.focus("#rec-c1 > summary");
      await page.keyboard.press("/");
      const m = await page.evaluate(() => {
        const i = document.querySelector('input[data-au="slash"]') as HTMLInputElement;
        const opts = [...document.querySelectorAll('.au-slash [role="option"]')].map((o) => o.textContent!.split("A ")[0]!.slice(0, 12));
        return { role: i.getAttribute("role"), exp: i.getAttribute("aria-expanded"), ctl: document.getElementById(i.getAttribute("aria-controls")!)?.getAttribute("role"), focused: document.activeElement === i, first: document.querySelector('.au-slash [role="option"]')!.textContent, n: opts.length, sel: document.querySelectorAll('.au-slash [aria-selected="true"]').length, ad: i.getAttribute("aria-activedescendant") };
      });
      expect(m).toMatchObject({ role: "combobox", exp: "true", ctl: "listbox", focused: true, sel: 1 });
      expect(m.first).toContain("Text");
      expect(m.n).toBeGreaterThan(10);
      await page.keyboard.press("ArrowDown");
      expect(await page.evaluate(() => (document.querySelector('.au-slash [aria-selected="true"]') as HTMLElement).dataset.kind)).toBe("claim");
      await page.keyboard.type("ris");
      expect(await page.evaluate(() => [...document.querySelectorAll('.au-slash [role="option"]')].map((o) => (o as HTMLElement).dataset.kind))).toEqual(["risk"]);
      await page.keyboard.press("Escape");
      expect(await page.evaluate(() => [!!document.querySelector(".au-slash"), document.activeElement?.tagName, (document.activeElement?.parentElement as HTMLElement).id])).toEqual([false, "SUMMARY", "rec-c1"]);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("add a risk from the menu: preview, apply, no navigation, scroll kept, new record pending and focused, counts updated", async () => {
    const { ctx, page, errs, navs, doc } = await open();
    try {
      await page.evaluate(() => scrollTo(0, 300));
      await page.waitForTimeout(100);
      const y0 = await page.evaluate(() => scrollY);
      const pend0 = await page.evaluate(() => document.querySelector("#review-btn")?.getAttribute("aria-label"));
      await page.focus("#rec-n3 > summary");
      await page.keyboard.press("/");
      await page.keyboard.type("risk");
      await page.keyboard.press("Enter");
      await page.keyboard.type("The ferry may not arrive.");
      await page.keyboard.press("Control+Enter");
      await page.waitForSelector(".au-slashform .au-diff");
      expect(doc().records.some((r) => r.type === "risk")).toBe(false);
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).textContent)).toBe("Apply");
      await page.keyboard.press("Enter");
      await page.waitForSelector('.rec[data-type="risk"]');
      await page.waitForTimeout(200);
      const risk = doc().records.find((r) => r.type === "risk")!;
      expect([risk.status, risk.extra.approved_by, risk.section]).toEqual(["pending", undefined, "a"]);
      const m = await page.evaluate((id: string) => ({
        same: (window as any).__same, y: scrollY, focus: (document.activeElement?.parentElement as HTMLElement | null)?.dataset.recordId,
        pend: document.querySelector("#review-btn")?.getAttribute("aria-label"), form: !!document.querySelector(".au-slashform"),
        after: [...document.querySelectorAll("#doc .doc-section:first-of-type > .rec")].map((r) => (r as HTMLElement).dataset.recordId),
        recs: document.querySelectorAll('[data-record-id="' + id + '"]').length,
      }), risk.id);
      expect(m.same).toBe(1);
      expect(navs).toEqual([]);
      // The new record is brought into view, nothing else moves the page: not back to the top.
      expect(Math.abs(m.y - y0)).toBeLessThan(400);
      expect(m.y).toBeGreaterThan(100);
      expect(await page.evaluate((id: string) => { const r = document.getElementById("rec-" + id)!.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }, risk.id)).toBe(true);
      expect(m.focus).toBe(risk.id);
      expect(m.pend).not.toBe(pend0);
      expect(m.pend).toMatch(/^Review: \d+ records? needs? your review/);
      expect(m.form).toBe(false);
      expect(m.after[m.after.indexOf("n3") + 1]).toBe(risk.id);
      expect(m.recs).toBe(1);
      expect(await live(page)).toContain(`Added ${risk.id}`);
      // The page's own bindings still work on what was swapped: the new record's menu opens.
      await page.click(`#rec-${risk.id} > summary .au-handle`);
      expect(await page.evaluate(() => !!document.querySelector(".au-pop:not([hidden])"))).toBe(true);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("Cmd/Ctrl+Z undoes, Shift+Z redoes, announced; a text field keeps its own undo", async () => {
    const { ctx, page, navs, doc, errs } = await open();
    try {
      await page.evaluate(() => scrollTo(0, 400));
      await page.focus("#rec-n2 > summary");
      await page.keyboard.press("/");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Typed through the menu.");
      await page.keyboard.press("Control+Enter");
      await page.waitForSelector(".au-slashform .au-diff");
      await page.keyboard.press("Enter");
      await page.waitForSelector('.rec[data-type="note"][data-status="pending"]');
      const n = doc().records.length;
      // In a text field: the keys are the field's, nothing is undone.
      await page.click("#rec-c1 > summary .au-handle");
      await page.click('#rec-c1 .au-pop [role="menuitem"]:has-text("Edit")');
      await page.waitForSelector("#rec-c1 .au-inline textarea");
      await page.keyboard.press("Control+z");
      await page.waitForTimeout(300);
      expect(doc().records).toHaveLength(n);
      await page.keyboard.press("Escape");
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      const yU = await page.evaluate(() => scrollY);
      await page.keyboard.press("Control+z");
      await page.waitForFunction(() => !document.querySelector('.rec[data-type="note"][data-status="pending"]'));
      await page.waitForTimeout(100);
      expect(Math.abs((await page.evaluate(() => scrollY)) - yU)).toBeLessThanOrEqual(2);
      expect(doc().records).toHaveLength(n - 1);
      await page.waitForTimeout(100);
      expect(await live(page)).toContain("Undid");
      await page.keyboard.press("Control+Shift+z");
      await page.waitForSelector('.rec[data-type="note"][data-status="pending"]');
      expect(doc().records).toHaveLength(n);
      await page.waitForTimeout(100);
      expect(await live(page)).toContain("Redid");
      await page.keyboard.press("Control+Shift+z");
      await page.waitForTimeout(400);
      expect(await live(page)).toContain("Nothing to redo");
      expect(navs).toEqual([]);
      expect(await page.evaluate(() => (window as any).__same)).toBe(1);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("/ at the start of an empty line in the in-place editor opens the menu; Esc puts the slash in the text", async () => {
    const { ctx, page, errs } = await open();
    try {
      await page.click("#rec-c1 > summary .au-handle");
      await page.click('#rec-c1 .au-pop [role="menuitem"]:has-text("Edit")');
      const ta = "#rec-c1 .au-inline textarea";
      await page.waitForSelector(ta);
      await page.focus(ta);
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.press("/");
      expect(await page.evaluate(() => !!document.querySelector('input[data-au="slash"]'))).toBe(true);
      expect(await page.inputValue(ta)).toBe("A seat hold lasts ten minutes.\n");
      await page.keyboard.type("ci");
      await page.keyboard.press("Escape");
      expect(await page.inputValue(ta)).toBe("A seat hold lasts ten minutes.\n/ci");
      // Not at the start of an empty line: a slash is a slash.
      await page.keyboard.press("/");
      expect(await page.evaluate(() => !!document.querySelector(".au-slash"))).toBe(false);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("Duplicate: preview, apply; a pending copy with a fresh id; the approved original is untouched; no reload", async () => {
    const { ctx, page, navs, doc, errs } = await open();
    try {
      await page.click("#rec-c1 > summary .au-handle");
      await page.click('#rec-c1 .au-pop [role="menuitem"]:has-text("Duplicate")');
      await page.waitForSelector("#rec-c1 [data-au-dup] .au-diff");
      await page.click("#rec-c1 [data-au-dup] .au-go");
      await page.waitForSelector("#rec-c1-copy");
      const copy = doc().records.find((r) => r.id === "c1-copy")!;
      expect([copy.status, copy.extra.approved_by]).toEqual(["pending", undefined]);
      expect(doc().records.find((r) => r.id === "c1")!.status).toBe("approved");
      expect(await page.evaluate(() => [(window as any).__same, document.activeElement?.parentElement?.id])).toEqual([1, "rec-c1-copy"]);
      expect(navs).toEqual([]);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("undo does not bring an approval back: edit approved text, undo with the key, the record is pending", async () => {
    const { ctx, page, doc } = await open();
    try {
      await page.click("#rec-c1 > summary .au-handle");
      await page.click('#rec-c1 .au-pop [role="menuitem"]:has-text("Edit")');
      await page.fill("#rec-c1 .au-inline textarea", "A seat hold lasts twelve minutes.");
      await page.click("#rec-c1 .au-inline .au-go");
      await page.waitForSelector("#rec-c1 .au-inline .au-diff");
      await page.click("#rec-c1 .au-inline .au-row .au-go:has-text('Apply')");
      await page.waitForFunction(() => document.querySelector("#rec-c1 .rbody")?.textContent?.includes("twelve"));
      expect(doc().records.find((r) => r.id === "c1")!.status).toBe("pending");
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await page.keyboard.press("Control+z");
      await page.waitForFunction(() => document.querySelector("#rec-c1 .rbody")?.textContent?.includes("ten minutes"));
      const c1 = doc().records.find((r) => r.id === "c1")!;
      expect([c1.status, c1.extra.approved_by]).toEqual(["pending", undefined]);
    } finally { await ctx.close(); }
  });

  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the menu and its form fit, no sideways scroll`, async () => {
      const { ctx, page } = await open(w, scheme);
      try {
        await page.focus("#rec-c1 > summary");
        await page.keyboard.press("/");
        await page.waitForSelector(".au-slash");
        await shot(page, `slash-menu-${w}-${scheme}.png`);
        const m = await page.evaluate(() => { const r = document.querySelector(".au-slash")!.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth }; });
        expect(m.l).toBeGreaterThanOrEqual(0);
        expect(m.r).toBeLessThanOrEqual(m.vw);
        expect(m.b).toBeLessThanOrEqual(m.vh);
        expect(m.sw).toBeLessThanOrEqual(m.vw);
        await page.keyboard.type("claim");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".au-slashform textarea");
        await page.keyboard.type("Another claim, long enough to wrap on a phone screen for a look.");
        await page.keyboard.press("Control+Enter");
        await page.waitForSelector(".au-slashform .au-diff");
        await shot(page, `slash-form-${w}-${scheme}.png`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      } finally { await ctx.close(); }
    });
  }
});

import { runOp, MOCK_TEMPLATES } from "../src/edit.js";

describe.skipIf(!canRun)("round 2: swaps stay single and in order", () => {
  const withMock = () => {
    const t = Object.values(MOCK_TEMPLATES)[0]!;
    const r = runOp(SRC, "d.md", "add-mock", { section: "b", caption: "Seat picker", start: t.start, body: t.body });
    if (!r.ok) throw new Error(r.errors.join(";"));
    return r.source;
  };
  async function openWith(src: string) {
    const file = join(mkdtempSync(join(tmpdir(), "docto-slash2-")), "d.md");
    writeFileSync(file, src);
    const s = await startServer({ file, port: 0, author: true });
    servers.push(s);
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs: string[] = [];
    page.on("pageerror", (e: Error) => errs.push(String(e)));
    await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=eng&depth=all`);
    await page.waitForTimeout(500);
    return { ctx, page, errs, file, doc: () => parseDoc(readFileSync(file, "utf8"), file).doc };
  }

  it("after many swaps that redraw a mock, no mock listener is added twice", async () => {
    const { ctx, page, errs } = await openWith(withMock());
    try {
      await page.evaluate(() => {
        const w = window as any; w.__n = new WeakMap();
        const add = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (this: any, t: string, f: any, o: any) {
          if (t === "click" && this.matches && this.matches(".mock-trace-close,a.mock-open")) w.__n.set(this, (w.__n.get(this) || 0) + 1);
          return add.call(this, t, f, o);
        } as any;
      });
      await page.focus("#rec-n3 > summary");
      await page.keyboard.press("/");
      await page.keyboard.type("mock");
      await page.keyboard.press("Enter");
      await page.fill(".au-slashform input", "Another mock");
      await page.keyboard.press("Control+Enter");
      await page.waitForSelector(".au-slashform .au-diff");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.querySelectorAll("figure.mock").length === 2);
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Control+z");
        await page.waitForFunction(() => document.querySelectorAll("figure.mock").length === 1);
        await page.keyboard.press("Control+Shift+z");
        await page.waitForFunction(() => document.querySelectorAll("figure.mock").length === 2);
      }
      const m = await page.evaluate(() => {
        const w = window as any;
        const els = [...document.querySelectorAll(".mock-trace-close,a.mock-open")];
        return { counts: els.map((e) => w.__n.get(e) || 0), figs: document.querySelectorAll("figure.mock").length, marked: document.querySelectorAll("figure.mock[data-au-mw]").length };
      });
      expect(m.figs).toBe(2);
      expect(m.marked).toBe(2);
      expect(Math.max(...m.counts)).toBeLessThanOrEqual(1);
      
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("a slow write followed at once by Cmd+Z: the undo waits its turn, the page and file agree, a later edit does not bring the add back", async () => {
    const { ctx, page, doc, errs } = await openWith(SRC);
    try {
      let held = 0;
      await page.route("**/author/edit", async (route: any) => {
        const body = JSON.parse(route.request().postData() || "{}");
        if (body.dry !== true && body.op !== "undo" && !held++) await new Promise((r) => setTimeout(r, 900));
        await route.continue();
      });
      await page.focus("#rec-n3 > summary");
      await page.keyboard.press("/");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Added then undone.");
      await page.keyboard.press("Control+Enter");
      await page.waitForSelector(".au-slashform .au-diff");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(150);
      await page.keyboard.press("Control+z");
      await page.waitForFunction(() => document.getElementById("au-live")?.textContent?.includes("Undid"), null, { timeout: 8000 });
      await page.waitForTimeout(300);
      expect(doc().records.some((r) => r.body.includes("Added then undone."))).toBe(false);
      expect(await page.evaluate(() => document.body.textContent!.includes("Added then undone."))).toBe(false);
      // A body edit now is planned against the page's own base: it lands, and nothing comes back.
      await page.click("#rec-c1 > summary .au-handle");
      await page.click('#rec-c1 .au-pop [role="menuitem"]:has-text("Edit")');
      await page.fill("#rec-c1 .au-inline textarea", "A seat hold lasts eleven minutes.");
      await page.click("#rec-c1 .au-inline .au-go");
      await page.waitForSelector("#rec-c1 .au-inline .au-diff");
      await page.click("#rec-c1 .au-inline .au-row .au-go:has-text('Apply')");
      await page.waitForFunction(() => document.querySelector("#rec-c1 .rbody")?.textContent?.includes("eleven"));
      const d = doc();
      expect(d.records.find((r) => r.id === "c1")!.body).toContain("eleven");
      expect(d.records.some((r) => r.body.includes("Added then undone."))).toBe(false);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });
});
