// Drag to reorder and image paste/drop on the author page, in real Chrome at 390 and 1440, light and dark.
// Skipped, and said so, without Playwright. DOCTO_SHOTS=<dir> also writes screenshots.
import { describe, it, expect, afterAll, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync, symlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { tinyPng } from "./png.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("author-drag chrome tests skipped: no Playwright");

const SRC = `---
title: Ferry holds
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
  - id: c
    title: Gamma
---

:::claim{id=c1 section=a depth=detail status=approved approved_by=Ann approved_on=2026-12-01}
A seat hold lasts ten minutes.
:::

:::claim{id=c2 section=a depth=detail status=pending}
Holds can be renewed once.
:::

:::claim{id=c3 section=a depth=detail status=pending}
Renewals reset the timer.
:::

:::claim{id=c4 section=b depth=detail status=pending}
Refunds take three days.
:::

:::claim{id=c5 section=b depth=detail status=pending}
Refunds go to the card.
:::

:::claim{id=c6 section=c depth=detail status=pending}
Gamma holds a single claim.
:::
`;

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

async function open(w = 1440, scheme: "light" | "dark" = "light", touch = false) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-drag-")), "d.md");
  writeFileSync(file, SRC);
  const s = await startServer({ file, port: 0, answerer: null, author: true });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/#lens=eng&depth=all`);
  await page.waitForTimeout(500);
  const navs: string[] = [];
  page.on("framenavigated", (f: any) => navs.push(f.url()));
  const doc = () => parseDoc(readFileSync(file, "utf8"), file).doc;
  const order = () => doc().records.map((r) => `${r.section}:${r.id}`);
  return { ctx, page, errs, navs, doc, file, order };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name) }) : Promise.resolve();
const live = async (page: any) => { await page.waitForTimeout(120); return page.evaluate(() => document.getElementById("au-live")?.textContent ?? ""); };
const grip = (id: string) => `.rec[data-record-id="${id}"] > summary .au-grip`;
const centre = async (page: any, sel: string) => { await page.locator(sel).scrollIntoViewIfNeeded(); const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };

async function dragTo(page: any, from: string, toSel: string, where: "above" | "below") {
  await page.locator(from).scrollIntoViewIfNeeded();
  const g = await page.locator(from).boundingBox();
  const t = await page.locator(toSel).boundingBox();
  const y = where === "above" ? t.y + 4 : t.y + t.height - 4;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 12, { steps: 3 });
  await page.mouse.move(t.x + 40, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}

const rec = (doc: () => any, id: string) => doc().records.find((r: any) => r.id === id);
const b64 = (n = 2) => tinyPng(n, n).toString("base64");
const secGrip = (id: string) => `.doc-section[data-section="${id}"] > .sec-head > .au-grip`;

describe.skipIf(!canRun)("drag to reorder", () => {
  for (const [w, scheme] of [[1440, "light"], [1440, "dark"], [390, "light"], [390, "dark"]] as const) {
    it(`pointer: within a section, across sections; no reload; approval kept; undo is one step (${w} ${scheme})`, async () => {
      const { ctx, page, errs, navs, order, doc } = await open(w, scheme);
      try {
        await page.evaluate(() => { (window as any).__same = 1; });
        const n0 = navs.length;
        await page.locator(grip("c1")).scrollIntoViewIfNeeded();
        await shot(page, `drag-${w}-${scheme}-rest.png`);
        await dragTo(page, grip("c1"), '.rec[data-record-id="c3"]', "below");
        expect(order().slice(0, 3)).toEqual(["a:c2", "a:c3", "a:c1"]);
        expect(rec(doc, "c1").status).toBe("approved");
        expect(rec(doc, "c1").extra?.approved_by).toBe("Ann");
        await dragTo(page, grip("c2"), '.rec[data-record-id="c4"]', "above");
        const o = order();
        expect(o.includes("a:c2")).toBe(false);
        expect(o.indexOf("b:c2")).toBeGreaterThanOrEqual(0);
        expect(o.indexOf("b:c2")).toBeLessThan(o.indexOf("b:c4"));
        expect(rec(doc, "c2").status).toBe("pending");
        expect(await page.evaluate(() => (window as any).__same)).toBe(1);
        expect(navs.length).toBe(n0);
        expect(await live(page)).toMatch(/^Moved c2 to position 1 of 3 in Beta/);
        // The page shows c2 under Beta, and the grip is where focus went.
        expect(await page.evaluate(() => document.querySelector('.doc-section[data-section="b"] .rec[data-record-id="c2"]') !== null)).toBe(true);
        expect(await page.evaluate(() => document.activeElement?.classList.contains("au-grip"))).toBe(true);
        await shot(page, `drag-${w}-${scheme}-after.png`);
        // One undo step per drop: two undos return the file to where it began.
        await page.keyboard.press("Control+z"); await page.waitForTimeout(400);
        expect(order().slice(0, 3)).toEqual(["a:c2", "a:c3", "a:c1"]);
        await page.keyboard.press("Control+z"); await page.waitForTimeout(400);
        expect(order()).toEqual(["a:c1", "a:c2", "a:c3", "b:c4", "b:c5", "c:c6"]);
        expect(errs).toEqual([]);
      } finally { await ctx.close(); }
    });
  }

  it("pointer: a section by its grip (1440)", async () => {
    const { ctx, page, errs, doc } = await open(1440, "light");
    try {
      await page.locator(secGrip("c")).scrollIntoViewIfNeeded();
      const g = await page.locator(secGrip("c")).boundingBox();
      const a = await page.locator('.doc-section[data-section="a"]').boundingBox();
      if (a.y < 60 || a.y > 850) return;
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
      await page.mouse.down();
      await page.mouse.move(g.x + g.width / 2, g.y + 20, { steps: 3 });
      await page.mouse.move(a.x + 40, a.y + 6, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(500);
      expect(doc().sections.map((s: any) => s.id)).toEqual(["c", "a", "b"]);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("keyboard: Space lifts, arrows move across a section edge, Space drops; announcements; Escape cancels", async () => {
    const { ctx, page, order, doc, navs } = await open(1440, "light");
    try {
      await page.focus(grip("c3"));
      await page.keyboard.press("Space");
      expect(await live(page)).toMatch(/Lifted c3\. Position 3 of 3 in Alpha\. Arrow keys move it, Space drops it, Escape cancels/);
      expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-pressed"))).toBe("true");
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(80);
      expect(await live(page)).toMatch(/Position 1 of 3 in Beta/);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(80);
      expect(await live(page)).toBe("Cancelled. c3 stays where it was.");
      expect(order()).toEqual(["a:c1", "a:c2", "a:c3", "b:c4", "b:c5", "c:c6"]);
      expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-pressed"))).toBe("false");
      // Lift again, go to Beta position 2, drop.
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(80);
      expect(await live(page)).toMatch(/Position 2 of 3 in Beta/);
      await page.keyboard.press("Space");
      await page.waitForTimeout(600);
      expect(order()).toEqual(["a:c1", "a:c2", "b:c4", "b:c3", "b:c5", "c:c6"]);
      expect(await live(page)).toMatch(/^Moved c3 to position 2 of 3 in Beta/);
      expect(rec(doc, "c3").status).toBe("pending");
      expect(await page.evaluate(() => document.activeElement?.classList.contains("au-grip"))).toBe(true);
      expect(navs.length).toBe(0);
      // A section by keyboard: Alpha down one.
      await page.focus(secGrip("a"));
      await page.keyboard.press("Space"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Space");
      await page.waitForTimeout(600);
      expect(doc().sections.map((s: any) => s.id)).toEqual(["b", "a", "c"]);
    } finally { await ctx.close(); }
  });

  it("a drop on a pinned or hidden target is refused with a message and writes nothing", async () => {
    const { ctx, page, order, file } = await open(1440, "light");
    try {
      const before = readFileSync(file, "utf8");
      const msg = await page.evaluate(() => {
        const sec = document.querySelector('.doc-section[data-section="a"]') as HTMLElement;
        const el = document.querySelector('.rec[data-record-id="c2"]') as HTMLElement;
        const rs = [...sec.querySelectorAll(":scope > .rec")].filter((r) => r !== el) as HTMLElement[];
        rs[0]!.dataset.mv = "0";
        const pinned = (globalThis as any).__au.dropWhy({ kind: "rec", el, id: "c2" }, { sec, p: 0, rs });
        rs[0]!.dataset.mv = "1";
        el.dataset.mv = "0";
        const locked = (globalThis as any).__au.dropWhy({ kind: "rec", el, id: "c2" }, { sec, p: 1, rs });
        el.dataset.mv = "1";
        sec.hidden = true;
        const hidden = (globalThis as any).__au.dropWhy({ kind: "rec", el, id: "c2" }, { sec, p: 0, rs });
        sec.hidden = false;
        return { pinned, locked, hidden };
      });
      expect(msg.pinned).toMatch(/pinned record/);
      expect(msg.locked).toMatch(/c2 is pinned at the top/);
      expect(msg.hidden).toMatch(/hidden/);
      expect(readFileSync(file, "utf8")).toBe(before);
      expect(order().length).toBe(6);
    } finally { await ctx.close(); }
  });

  it("an Escape during a pointer drag cancels it and nothing is written", async () => {
    const { ctx, page, file } = await open(1440, "light");
    try {
      const before = readFileSync(file, "utf8");
      await page.locator(grip("c1")).scrollIntoViewIfNeeded();
      const g = await page.locator(grip("c1")).boundingBox();
      const t = await page.locator('.rec[data-record-id="c3"]').boundingBox();
      await page.mouse.move(g.x + 20, g.y + 20); await page.mouse.down();
      await page.mouse.move(g.x + 20, g.y + 40, { steps: 3 });
      await page.mouse.move(t.x + 40, t.y + t.height - 4, { steps: 6 });
      await shot(page, "drag-1440-dragging.png");
      expect(await page.evaluate(() => !document.getElementById("au-drop")!.hidden)).toBe(true);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await page.waitForTimeout(300);
      expect(readFileSync(file, "utf8")).toBe(before);
      expect(await page.evaluate(() => document.getElementById("au-drop")!.hidden)).toBe(true);
      expect(await live(page)).toBe("Cancelled. c1 stays where it was.");
    } finally { await ctx.close(); }
  });

  it("grips are 44px on a phone, and a touch drag works", async () => {
    const { ctx, page, order, errs } = await open(390, "light", true);
    try {
      const sz = await page.evaluate(() => [...document.querySelectorAll(".au-grip")].map((g) => { const b = g.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height), getComputedStyle(g).opacity]; }));
      expect(sz.length).toBeGreaterThan(6);
      for (const [wd, ht, op] of sz as [number, number, string][]) { expect(wd).toBeGreaterThanOrEqual(44); expect(ht).toBeGreaterThanOrEqual(44); expect(Number(op)).toBeGreaterThan(0.5); }
      expect(await page.evaluate(() => getComputedStyle(document.querySelector(".au-grip")!).touchAction)).toBe("none");
      await page.locator(grip("c1")).scrollIntoViewIfNeeded();
      await shot(page, "drag-390-touch-grips.png");
      const g = await page.locator(grip("c1")).boundingBox();
      const t = await page.locator('.rec[data-record-id="c3"]').boundingBox();
      const cdp = await ctx.newCDPSession(page);
      const pt = (x: number, y: number) => [{ x, y, id: 1 }];
      const sx = g.x + g.width / 2, sy = g.y + g.height / 2, ey = t.y + t.height - 4;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(sx, sy) });
      for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(sx, sy + ((ey - sy) * i) / 10) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(600);
      expect(order().slice(0, 3)).toEqual(["a:c2", "a:c3", "a:c1"]);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("two drops in a row: the second waits for the first, and the file ends consistent", async () => {
    const { ctx, page, order } = await open(1440, "light");
    try {
      await page.locator(grip("c1")).scrollIntoViewIfNeeded();
      await dragTo(page, grip("c1"), '.rec[data-record-id="c3"]', "below");
      await dragTo(page, grip("c5"), '.rec[data-record-id="c4"]', "above");
      expect(order()).toEqual(["a:c2", "a:c3", "a:c1", "b:c5", "b:c4", "c:c6"]);
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("image paste and drop", () => {
  const send = (page: any, kind: "paste" | "drop", sel: string, bytes: string, name = "shot.png", type = "image/png") => page.evaluate(([kind, sel, bytes, name, type]: string[]) => {
    const u = Uint8Array.from(atob(bytes!), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([u], name!, { type }));
    const el = document.querySelector(sel!) as HTMLElement;
    if (kind === "paste") { (el as any).focus?.(); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }
    else { el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); }
  }, [kind, sel, bytes, name, type]);

  for (const [w, scheme] of [[1440, "light"], [1440, "dark"], [390, "light"], [390, "dark"]] as const) {
    it(`drop on a section: alt is required, a pending figure with a hashed asset, no reload, undo (${w} ${scheme})`, async () => {
      const { ctx, page, errs, navs, doc, file } = await open(w, scheme);
      try {
        await page.evaluate(() => { (window as any).__same = 1; });
        const n0 = navs.length;
        await send(page, "drop", '.doc-section[data-section="b"] .rec[data-record-id="c4"] > summary', b64(), "C:\\Users\\blake\\secret name.png");
        await page.waitForSelector(".au-imgform");
        expect(await page.locator('.au-imgform button:has-text("Add figure")').isDisabled()).toBe(true);
        await shot(page, `image-${w}-${scheme}-form.png`);
        await page.fill('.au-imgform input[data-au="img-alt"]', "The hold screen");
        await page.fill('.au-imgform input[data-au="img-cap"]', "Hold timer");
        await page.click('.au-imgform button:has-text("Add figure")');
        await page.waitForSelector(".au-imgform", { state: "detached" });
        await page.waitForTimeout(300);
        const fig = doc().records.find((r: any) => r.type === "figure");
        expect(fig.status).toBe("pending");
        expect(fig.section).toBe("b");
        expect(fig.figure.alt).toBe("The hold screen");
        expect(fig.figure.src).toMatch(/^assets\/[0-9a-f]{16}\.png$/);
        const text = readFileSync(file, "utf8");
        expect(text).not.toMatch(/secret|blake|Users/);
        expect(doc().records.map((r: any) => r.id).indexOf(fig.id)).toBe(doc().records.map((r: any) => r.id).indexOf("c4") + 1);
        expect(await page.evaluate(() => (window as any).__same)).toBe(1);
        expect(navs.length).toBe(n0);
        expect(await page.evaluate(() => !!document.querySelector('.rec[data-type="figure"] img[src^="data:image/png"]'))).toBe(true);
        expect(await live(page)).toMatch(/^Added figure-b-1, pending review/);
        await shot(page, `image-${w}-${scheme}-added.png`);
        await page.keyboard.press("Control+z"); await page.waitForTimeout(500);
        expect(doc().records.some((r: any) => r.type === "figure")).toBe(false);
        expect(readdirSync(join(file, "..", "assets")).length).toBe(1);
        expect(errs).toEqual([]);
      } finally { await ctx.close(); }
    });
  }

  it("paste with focus on a record goes in that record's section, after it; Escape closes the form", async () => {
    const { ctx, page, doc } = await open(1440, "light");
    try {
      await page.focus('.rec[data-record-id="c2"] > summary');
      await send(page, "paste", '.rec[data-record-id="c2"] > summary', b64(3));
      await page.waitForSelector(".au-imgform");
      expect(await page.evaluate(() => document.activeElement?.getAttribute("data-au"))).toBe("img-alt");
      await page.keyboard.press("Escape");
      expect(await page.locator(".au-imgform").count()).toBe(0);
      await send(page, "paste", '.rec[data-record-id="c2"] > summary', b64(3));
      await page.fill('.au-imgform input[data-au="img-alt"]', "Renewal screen");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(600);
      const ids = doc().records.map((r: any) => r.id);
      expect(ids.indexOf("figure-a-1")).toBe(ids.indexOf("c2") + 1);
    } finally { await ctx.close(); }
  });

  it("a paste into a text field is left alone", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      await page.evaluate(() => { const i = document.createElement("textarea"); i.id = "tmp"; document.body.append(i); });
      await send(page, "paste", "#tmp", b64());
      expect(await page.locator(".au-imgform").count()).toBe(0);
    } finally { await ctx.close(); }
  });

  it("hostile files dropped: the server's refusal is shown in the form and nothing is written", async () => {
    const { ctx, page, file } = await open(1440, "light");
    try {
      const before = readFileSync(file, "utf8");
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString("base64");
      await send(page, "drop", '.doc-section[data-section="a"] .rec[data-record-id="c1"] > summary', svg, "x.png", "image/png");
      await page.fill('.au-imgform input[data-au="img-alt"]', "Looks fine");
      await page.click('.au-imgform button:has-text("Add figure")');
      await page.waitForSelector(".au-imgform .au-err");
      expect(await page.locator(".au-imgform .au-err").innerText()).toMatch(/not a PNG, JPEG, WebP or GIF/);
      expect(readFileSync(file, "utf8")).toBe(before);
      expect(existsSync(join(file, "..", "assets"))).toBe(false);
      await shot(page, "image-refused.png");
    } finally { await ctx.close(); }
  });

  it("a drop outside any section is refused with a message", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      await send(page, "drop", "h1", b64());
      expect(await page.locator(".au-imgform").count()).toBe(0);
      expect(await live(page)).toMatch(/Drop the image on a section/);
    } finally { await ctx.close(); }
  });
});
