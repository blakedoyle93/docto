// Direction A (docs/design/2026-12-07-directions): the palette, and the calm author record. Contrast is worked out from the
// page's own stylesheet; the handle's menu runs the author's real page script in the fake DOM; the layout checks run in
// Chrome (skipped, and said so, when Playwright or Chrome is not on the machine).
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { DARK_PALETTE, LIGHT_PALETTE } from "../src/render.js";
import { El } from "./fake-dom.js";
import { closeAll, openPage, serveDoc, type GuidePage } from "./guide-page.js";

afterAll(closeAll);

const tokens = (block: string) => new Map([...block.matchAll(/(--[a-z0-9-]+):([^;}]+)/g)].map((m) => [m[1]!, m[2]!.trim()]));
const hex = (t: Map<string, string>, v: string): [number, number, number] => {
  const ref = /^var\((--[a-z0-9-]+)\)$/.exec(v);
  if (ref) return hex(t, t.get(ref[1]!)!);
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v);
  if (!m) throw new Error(`not a hex colour: ${v}`);
  return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255) as [number, number, number];
};
const lum = (c: number[]) => { const l = c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!; };
const ratio = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };

describe("direction A palette", () => {
  const themes = { light: tokens(LIGHT_PALETTE), dark: tokens(DARK_PALETTE) };
  it("both themes define every token the page reads", () => {
    for (const t of Object.values(themes)) for (const k of ["--paper", "--surface", "--ink", "--graphite", "--accent", "--warn", "--visual", "--rec-1", "--rec-2", "--rec-3", "--rec-4", "--c1", "--c2", "--c3", "--c4", "--hair", "--hair-soft"]) expect(t.has(k), k).toBe(true);
  });
  it("record colours are --rec-1..--rec-4 only: every --k-* is one of them", () => {
    for (const t of Object.values(themes)) {
      for (const [k, v] of t) if (k.startsWith("--k-")) expect(v, k).toMatch(/^var\(--rec-[1-4]\)$/);
    }
  });
  it.each(["light", "dark"] as const)("%s: text pairs are 4.5:1, chart marks and UI 3:1", (name) => {
    const t = themes[name];
    const c = (k: string) => hex(t, `var(${k})`);
    const low: string[] = [];
    for (const bg of ["--paper", "--surface"]) {
      for (const fg of ["--ink", "--graphite", "--accent", "--warn", "--visual", "--rec-1", "--rec-2", "--rec-3", "--rec-4"]) if (ratio(c(fg), c(bg)) < 4.5) low.push(`${fg} on ${bg} ${ratio(c(fg), c(bg)).toFixed(2)}`);
      for (const fg of ["--c1", "--c2", "--c3", "--c4"]) if (ratio(c(fg), c(bg)) < 3) low.push(`${fg} on ${bg} ${ratio(c(fg), c(bg)).toFixed(2)}`);
    }
    expect(low).toEqual([]);
  });
});

const DOC = `---
title: Calm
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a audience=po,eng depth=detail status=approved}
A seat hold lasts ten minutes. It is a long enough line of text to wrap on a phone and show the body does not move.
:::

:::claim{id=c2 section=a audience=po,eng depth=detail status=pending}
A second claim, still a draft.
:::

:::risk{id=r1 section=a audience=po,eng depth=detail status=pending}
Holds may expire early. See [the claim](#c1).
:::
`;
const open = async () => { const s = await serveDoc(DOC); return { s, p: await openPage(s, { guide: false }) }; };
const handle = (p: GuidePage, id: string) => p.rec(id).querySelector(":scope > summary .au-handle") as El;
const menu = (p: GuidePage, id: string) => p.rec(id).querySelector(":scope > .au-menu") as El;
const item = (p: GuidePage, id: string, text: string) => menu(p, id).querySelectorAll("button").find((b) => b.textContent.replace(/\s+/g, " ").trim().startsWith(text)) as El;

describe("the record handle (author view)", () => {
  it("every record has one handle with an accessible name, closed at first", async () => {
    const { p } = await open();
    for (const id of ["c1", "c2", "r1"]) {
      const h = handle(p, id);
      expect(h, id).toBeTruthy();
      expect(h.getAttribute("aria-label")).toBe(`Actions for ${id}`);
      expect([h.getAttribute("aria-haspopup"), h.getAttribute("aria-expanded")]).toEqual(["menu", "false"]);
      expect(menu(p, id).hidden).toBe(true);
      expect(menu(p, id).getAttribute("role")).toBe("menu");
    }
  });
  it("opens a menu: Approve only on a draft, then Edit, Move up, Move down, Set depth and audience, Connections (when there are any), Ask, Delete", async () => {
    const { p } = await open();
    await p.press(handle(p, "c2"));
    expect(handle(p, "c2").getAttribute("aria-expanded")).toBe("true");
    const names = (id: string) => menu(p, id).querySelectorAll('[role="menuitem"]').map((b) => b.textContent.replace(/\s+/g, " ").trim());
    expect(names("c2").map((n) => n.split(" ")[0])).toEqual(["Approve", "Edit", "Move", "Move", "Set", "Ask", "Delete"]);
    await p.press(handle(p, "r1"));
    expect(names("r1").some((n) => n.startsWith("Connections"))).toBe(true);
    await p.press(handle(p, "c1"));
    expect(menu(p, "c2").hidden).toBe(true);
    expect(menu(p, "c1").querySelectorAll('[role="menuitem"]').some((b) => b.textContent.startsWith("Approve"))).toBe(false);
  });
  it("Escape closes it and puts focus back on the handle", async () => {
    const { p } = await open();
    await p.press(handle(p, "c1"));
    await p.press(menu(p, "c1"), "keydown", { key: "Escape" });
    expect(menu(p, "c1").hidden).toBe(true);
    expect(p.document.activeElement).toBe(handle(p, "c1"));
  });
  it("Approve previews the status change, and Apply writes who and when", async () => {
    const { s, p } = await open();
    await p.press(handle(p, "c2"));
    await p.press(item(p, "c2", "Approve"));
    const panel = p.rec("c2").querySelector(".au-panel")!;
    expect(panel.querySelector(".au-diff")!.textContent).toContain("+:::claim{id=c2");
    expect(s.doc().records.find((r) => r.id === "c2")!.status).toBe("pending");
    await p.press(p.button("Apply", panel));
    expect(s.doc().records.find((r) => r.id === "c2")!.status).toBe("approved");
  });
  it("Edit opens the record's text in place, Delete previews the delete", async () => {
    const { p } = await open();
    await p.press(handle(p, "c1")); await p.press(item(p, "c1", "Edit"));
    expect(p.rec("c1").querySelector(":scope > .rbody > .au-inline textarea")).toBeTruthy();
    expect(menu(p, "c1").hidden).toBe(true);
    await p.press(handle(p, "r1")); await p.press(item(p, "r1", "Delete"));
    expect(p.rec("r1").querySelector(":scope > .rbody > .au-inline .au-diff")!.textContent).toContain("-Holds may expire early.");
  });
  it("Move down, and Set depth and audience, open the panel and preview", async () => {
    const { p } = await open();
    await p.press(handle(p, "c1")); await p.press(item(p, "c1", "Move down"));
    expect(p.rec("c1").querySelector(".au-panel .au-diff")!.textContent).toContain("c1");
    await p.press(handle(p, "r1")); await p.press(item(p, "r1", "Set depth"));
    expect(p.rec("r1").querySelector(".au-panel")).toBeTruthy();
    expect(menu(p, "r1").querySelector('[role="menuitem"] small')).toBeTruthy();
  });
  it("Connections opens the record's connections", async () => {
    const { p } = await open();
    await p.press(handle(p, "r1")); await p.press(item(p, "r1", "Connections"));
    const c = p.rec("r1").querySelector(".conns");
    expect(c && c.hasAttribute("open")).toBe(true);
  });
});

// Real layout, in Chrome.
const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("look-a layout tests skipped: no Playwright");

describe.skipIf(!canRun)("calm author record, in Chrome", () => {
  for (const w of [390, 1440]) {
    it(`${w}: hover and focus change no box by 0.5px, and at rest only the label and the Draft mark show`, async () => {
      const s = await serveDoc(DOC);
      const browser = await pw.chromium.launch(chrome ? { executablePath: chrome } : { channel: "chrome" });
      try {
        const page = await (await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: "light", reducedMotion: "reduce", hasTouch: false })).newPage();
        await page.goto(`http://127.0.0.1:${s.port}/`);
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        await page.waitForTimeout(400);
        const snap = () => page.evaluate(() => {
          const out: Record<string, number[]> = {};
          for (const el of document.querySelectorAll(".rec")) {
            const parts = [el, ...el.querySelectorAll(":scope > summary, :scope > summary *, :scope > .rbody > .body, :scope > .rbody > .body *")];
            out[(el as HTMLElement).dataset.recordId!] = parts.flatMap((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
          }
          return out;
        });
        const same = (a: Record<string, number[]>, b: Record<string, number[]>) => { for (const id of Object.keys(a)) { expect(b[id]!.length, id).toBe(a[id]!.length); a[id]!.forEach((v, i) => expect(Math.abs(v - b[id]![i]!), `${id}#${i}`).toBeLessThan(0.5)); } };
        const rest = await snap();
        // At rest: visible extras. A control counts when it is drawn (not display:none) and not transparent.
        const visible = await page.evaluate(() => {
          const shown = (e: Element) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05 && r.width > 0 && r.height > 0; };
          const c2 = document.querySelector('.rec[data-record-id="c2"]')!;
          return {
            handle: [...document.querySelectorAll(".au-handle")].map((e) => [shown(e), getComputedStyle(e).opacity]),
            extras: [...document.querySelectorAll(".rec .rid, .rec .pulls, .rec .appr, .rec .au-btn, .rec .au-ed, .rec .au-rm, .rec .ask-rec, .rec .conns, .rec>summary::after")].filter(shown).map((e) => e.className),
            chipFilled: [...document.querySelectorAll(".rec>summary .chip")].some((e) => { const bg = getComputedStyle(e).backgroundColor; return bg !== "rgba(0, 0, 0, 0)" && shown(e); }),
            draft: shown(c2.querySelector(".status")!) && /draft|pending/i.test(c2.querySelector(".status")!.textContent!),
            approvedMark: [...document.querySelectorAll('.rec[data-status="approved"] .status')].some(shown),
          };
        });
        expect(visible.handle.every(([sh]) => sh === false)).toBe(true);
        expect(visible.extras).toEqual([]);
        expect(visible.chipFilled).toBe(false);
        expect(visible.draft).toBe(true);
        expect(visible.approvedMark).toBe(false);
        for (const id of ["c1", "c2", "r1"]) {
          await page.locator(`.rec[data-record-id="${id}"] .rbody`).hover();
          await page.waitForTimeout(250);
          same(rest, await snap());
          const op = await page.locator(`.rec[data-record-id="${id}"] .au-handle`).evaluate((e: Element) => Number(getComputedStyle(e).opacity));
          expect(op, `${id} handle shows on hover`).toBeGreaterThan(0.95);
          const box = await page.locator(`.rec[data-record-id="${id}"] .au-handle`).boundingBox();
          expect(box!.width, "44px hit area").toBeGreaterThanOrEqual(44);
          expect(box!.height).toBeGreaterThanOrEqual(44);
        }
        await page.mouse.move(0, 0);
        await page.locator('.rec[data-record-id="c1"] .au-handle').focus();
        await page.waitForTimeout(250);
        same(rest, await snap());
        // Opening the menu is a popover: nothing under it moves.
        await page.keyboard.press("Enter");
        await page.waitForTimeout(250);
        expect(await page.locator('.rec[data-record-id="c1"] .au-menu').isVisible()).toBe(true);
        const open = await snap();
        for (const id of Object.keys(rest)) rest[id]!.forEach((v, i) => expect(Math.abs(v - open[id]![i]!), `menu ${id}#${i}`).toBeLessThan(0.5));
        await page.keyboard.press("Escape");
        expect(await page.evaluate(() => document.activeElement?.className)).toContain("au-handle");
      } finally { await browser.close(); }
    }, 60000);
  }
});
