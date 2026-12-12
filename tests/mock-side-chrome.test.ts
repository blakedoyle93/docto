// A mock beside the doc, in real Chrome: sticky side panel at 1200 and up, stacked and fitted below, a step list the
// text and the screen share, step links, Present, Play/Pause/Step with a dot and a payload, reduced motion, the device
// toggle, focus order, print, hostile text. Screenshots go to $DOCTO_SHOTS. Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("mock side-panel tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

const LONG = "The booking form asks for a name, a date and a size, and then sends the request to the studio. ".repeat(7);
const OK = "status=approved approved_by=Blake approved_on=2026-12-07";
const FLOW = (label: string) => `flowchart LR
  UI["Form"] -->|${label}| GW[Gateway]
  GW -->|bearer check| AU[Auth service]
  AU --> DB([bookings table])
  DB -->|row id| OK[Return 201]`;
const mock = (o: { attrs?: string; h1?: string; label?: string } = {}) => `:::mock{id=m1 section=s caption="Book a tattoo" start=form status=pending${o.attrs ?? ""}}
\`\`\`screen form
<h1>${o.h1 ?? "Pick a time"}</h1>
<label>Name <input type="text" name="n"></label>
<button data-go="sent" data-sends="t-send">Send request</button>
\`\`\`
\`\`\`screen sent
<h1>Request sent</h1>
<p>The studio replies within a day.</p>
<button data-go="form">Back</button>
\`\`\`
\`\`\`flow t-send
${FLOW(o.label ?? "name, date, size")}
\`\`\`
:::
`;
const src = (o: { attrs?: string; h1?: string; label?: string; links?: boolean } = {}) => `---
title: Booking
sections:
  - id: s
    title: The booking path
---

:::claim{id=c-intro section=s depth=summary ${OK}}
${LONG}
:::

:::claim{id=c-one section=s depth=summary ${OK}}
${o.links === false ? "No links here." : "Start at the form: [see step 1](#m1.1). "}${LONG}
:::

${mock(o)}
:::claim{id=c-two section=s depth=summary ${OK}}
${o.links === false ? "None." : "When she presses send the screen changes: [see step 2](#m1.sent). "}${LONG}
:::

:::claim{id=c-three section=s depth=summary ${OK}}
${LONG}${LONG}
:::

:::claim{id=c-four section=s depth=summary ${OK}}
${LONG}${LONG}
:::
`;

async function open(w: number, scheme: "light" | "dark", opts: { reduced?: boolean; print?: boolean; s?: string; h?: number } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-mockside-")), "d.md");
  writeFileSync(file, opts.s ?? src());
  const s = await startServer({ file, port: 0, author: false });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: opts.h ?? 900 }, colorScheme: scheme, reducedMotion: opts.reduced ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  page.on("console", (m: any) => { if (m.type() === "error") errs.push(m.text()); });
  // Re-pinned (stale-tests pass): there is no #lens=eng&depth=all any more (one view), and in the one view long text beside
  // a drawing folds to a teaser (reader.ts isTeased). The reader opens each one, which shows the prose as All used to.
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/`);
  await page.locator(".mock-frame").first().waitFor();
  await page.evaluate(() => document.querySelectorAll<HTMLElement>('.tz-btn[aria-expanded="false"]').forEach((b) => b.click()));
  // Re-pinned (stale-tests pass): since r3-drawn 1 783de8a the step list folds to a closed "Steps · N" row under the drawing; the reader opens it.
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.pb-fold:not([open])").forEach((d) => { d.open = true; }));
  await page.frameLocator(".mock-frame").first().locator("h1:visible").waitFor();
  await page.waitForTimeout(400);
  if (opts.print) { await page.emulateMedia({ media: "print" }); await page.waitForTimeout(200); }
  return { ctx, page, errs };
}
const shot = (page: any, name: string, full = false) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: full }) : Promise.resolve();
const docH = (page: any) => page.evaluate(() => document.documentElement.scrollHeight);
const live = (page: any) => page.locator(".mock-live").textContent();
// Blake's walkthrough (04:45): a button that sends opened its trace by scrolling the panel, and the screen he pressed
// jumped away. Now nothing scrolls; the reader scrolls the panel down to the trace, as this does after checking.
const send = async (page: any) => {
  const at = () => page.evaluate(() => [scrollY, document.querySelector(".mock-frame")!.closest(".rec")!.scrollTop]);
  const before = await at();
  await page.frameLocator(".mock-frame").getByRole("button", { name: "Send request" }).click();
  await page.waitForTimeout(300);
  expect(await at()).toEqual(before);
  await page.evaluate(() => { const t = document.querySelector(".mock-trace")!, r = t.closest(".rec")!; r.scrollTop += t.getBoundingClientRect().top - r.getBoundingClientRect().top - 8; });
  await page.waitForTimeout(100);
};
const frameH1 = (page: any) => page.frameLocator(".mock-frame").locator("h1:visible").innerText();

describe.skipIf(!canRun)("mock beside the doc, desktop", () => {
  for (const w of [1440, 1200]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: a sticky side panel next to the prose, one left edge, the measure kept, in view while the prose scrolls`, async () => {
      const { ctx, page, errs } = await open(w, scheme);
      try {
        const g = await page.evaluate(() => {
          const r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
          const mk = r('[data-record-id="m1"]'), c1 = r('[data-record-id="c-one"] .body'), head = r(".sec-head h2"), c2 = r('[data-record-id="c-two"] .body');
          return { mockLeft: mk.left, mockW: mk.width, proseLeft: c1.left, proseW: c1.width, headLeft: head.left, c2Left: c2.left, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, pos: getComputedStyle(document.querySelector('[data-record-id="m1"]')!).position };
        });
        expect(g.pos).toBe("sticky");
        expect(g.mockLeft).toBeGreaterThan(g.proseLeft + g.proseW);
        expect(Math.abs(g.proseLeft - g.headLeft)).toBeLessThan(1);
        expect(Math.abs(g.c2Left - g.proseLeft)).toBeLessThan(1);
        expect(g.proseW).toBeLessThanOrEqual(640);
        expect(g.sw).toBeLessThanOrEqual(g.cw);
        // Scroll the prose: the panel stays on screen and below the bar.
        const barH = await page.evaluate(() => (document.querySelector("header") as HTMLElement).getBoundingClientRect().bottom);
        const mk0 = await page.evaluate(() => document.querySelector('[data-record-id="m1"]')!.getBoundingClientRect().top);
        await page.evaluate((y: number) => window.scrollBy(0, y), 700);
        await page.waitForTimeout(150);
        const now = await page.evaluate(() => { const b = document.querySelector('[data-record-id="m1"]')!.getBoundingClientRect(); const f = document.querySelector(".mock-frame")!.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, ftop: f.top, fbottom: f.bottom, vh: innerHeight }; });
        expect(now.top).toBeGreaterThanOrEqual(barH - 1);
        expect(now.top).toBeLessThan(barH + 60);
        expect(now.ftop).toBeGreaterThan(0);
        expect(now.fbottom).toBeLessThan(now.vh);
        expect(mk0).toBeDefined();
        expect(errs).toEqual([]);
        await shot(page, `mock-side-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("1199px: stacked, the mock keeps the prose's left edge and is not sticky", async () => {
    const { ctx, page } = await open(1199, "light");
    try {
      const g = await page.evaluate(() => ({ pos: getComputedStyle(document.querySelector('[data-record-id="m1"]')!).position, mk: document.querySelector('[data-record-id="m1"]')!.getBoundingClientRect().left, pr: document.querySelector('[data-record-id="c-one"] .body')!.getBoundingClientRect().left }));
      expect(g.pos).not.toBe("sticky");
      expect(Math.abs(g.mk - g.pr)).toBeLessThan(16); // a pending record hangs its dashed rule 14px into the gutter
    } finally { await ctx.close(); }
  });

  it("1440px: opening the trace does not make the page taller, the trace scrolls inside the panel and shows a payload", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      const before = await docH(page);
      await page.frameLocator(".mock-frame").getByRole("button", { name: "Send request" }).click();
      await page.waitForTimeout(300);
      expect(await page.locator(".mock-trace").isVisible()).toBe(true);
      expect(Math.abs((await docH(page)) - before)).toBeLessThanOrEqual(1);
      const inPanel = await page.evaluate(() => {
        const rec = document.querySelector('[data-record-id="m1"]') as HTMLElement, t = document.querySelector(".mock-trace")!.getBoundingClientRect(), r = rec.getBoundingClientRect();
        return { overflowY: getComputedStyle(rec).overflowY, scrolls: rec.scrollHeight > rec.clientHeight, tTop: t.top, tBottom: t.bottom, rTop: r.top, rBottom: r.bottom };
      });
      expect(inPanel.overflowY).toBe("auto");
      expect(inPanel.tTop).toBeGreaterThanOrEqual(inPanel.rTop - 1);
      expect(inPanel.tBottom).toBeGreaterThan(inPanel.rTop);
      expect(await page.evaluate(() => document.activeElement?.classList.contains("mock-trace"))).toBe(true);
      await shot(page, "mock-side-trace-1440-light.png");
    } finally { await ctx.close(); }
  });

  it("a step button, a link by number and a link by screen id move the mock; the caption and the frame title say which", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      expect(await live(page)).toBe("Step 1 of 2 Pick a time");
      // The step list sits at the foot of a 900px screen in the shorter bar: bring it to the middle so the click is on it, not under the screen edge.
      await page.locator(".mock-step").nth(1).scrollIntoViewIfNeeded();
      await page.evaluate(() => (document.querySelectorAll(".mock-step")[1] as HTMLElement).scrollIntoView({ block: "center" }));
      await page.locator(".mock-step").nth(1).click();
      expect(await frameH1(page)).toBe("Request sent");
      expect(await page.locator(".mock-step").nth(1).getAttribute("aria-current")).toBe("step");
      expect(await page.locator(".mock-step").nth(0).getAttribute("aria-current")).toBeNull();
      expect(await live(page)).toMatch(/Step 2 of 2/);
      expect(await page.locator(".mock-frame").getAttribute("title")).toMatch(/^Book a tattoo\. Mock, step 2 of 2: Request sent$/);
      await page.locator('[data-record-id="c-one"] a[href="#m1.1"]').scrollIntoViewIfNeeded();
      const y = await page.evaluate(() => scrollY);
      await page.locator('[data-record-id="c-one"] a[href="#m1.1"]').click();
      expect(await frameH1(page)).toBe("Pick a time");
      expect(await live(page)).toMatch(/Step 1 of 2/);
      await page.locator('[data-record-id="c-two"] a[href="#m1.sent"]').click();
      expect(await frameH1(page)).toBe("Request sent");
      expect(await page.locator(".mock-step").nth(1).getAttribute("aria-current")).toBe("step");
      // The page did not jump to the mock: it is already beside the text.
      expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(400);
      // The frame's own button moves the step list too.
      await page.frameLocator(".mock-frame").getByRole("button", { name: "Back" }).click();
      expect(await page.locator(".mock-step").nth(0).getAttribute("aria-current")).toBe("step");
      expect(await live(page)).toMatch(/Step 1 of 2/);
    } finally { await ctx.close(); }
  });

  it("a link works from the keyboard (Enter), and the caption is a polite live region", async () => {
    const { ctx, page } = await open(1440, "dark");
    try {
      expect(await page.locator(".mock-live").getAttribute("aria-live")).toBe("polite");
      await page.locator('[data-record-id="c-two"] a[href="#m1.2"], [data-record-id="c-two"] a[href="#m1.sent"]').first().focus();
      await page.keyboard.press("Enter");
      expect(await frameH1(page)).toBe("Request sent");
      expect(await page.evaluate(() => document.activeElement?.getAttribute("href"))).toBe("#m1.sent");
    } finally { await ctx.close(); }
  });

  it("Present is hidden when no text names a step; on, scrolling to a paragraph that names one moves the mock", async () => {
    const none = await open(1440, "light", { s: src({ links: false }) });
    try { expect(await none.page.locator(".mock-present").isHidden()).toBe(true); } finally { await none.ctx.close(); }
    const { ctx, page } = await open(1440, "light");
    try {
      expect(await page.locator(".mock-present").isVisible()).toBe(true);
      expect(await page.locator(".mock-present").getAttribute("aria-pressed")).toBe("false");
      // Off: scrolling to the second link changes nothing.
      await page.locator('[data-record-id="c-two"] .body').scrollIntoViewIfNeeded();
      await page.evaluate(() => document.querySelector('[data-record-id="c-two"] .body')!.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(300);
      expect(await frameH1(page)).toBe("Pick a time");
      await page.locator(".mock-present").click();
      expect(await page.locator(".mock-present").getAttribute("aria-pressed")).toBe("true");
      await page.evaluate(() => document.querySelector('[data-record-id="c-one"] .body')!.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(400);
      expect(await frameH1(page)).toBe("Pick a time");
      await page.evaluate(() => document.querySelector('[data-record-id="c-two"] .body')!.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(500);
      expect(await frameH1(page)).toBe("Request sent");
      expect(await live(page)).toMatch(/Step 2 of 2/);
      await shot(page, "mock-side-present-1440-light.png");
    } finally { await ctx.close(); }
  });

  it("the trace plays: Play, Pause, Step, a dot on the hop, the payload on the hop, a live caption", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      await send(page);
      const pb = page.locator(".mock-trace .pb");
      expect(await pb.locator(".pb-k").innerText()).toMatch(/steps/i);
      await pb.locator(".pb-next").click();
      expect(await pb.locator(".pb-k").innerText()).toMatch(/Step 1 of/i);
      await pb.locator(".pb-next").click();
      await page.waitForTimeout(900);
      expect(await pb.locator(".pb-k").innerText()).toMatch(/Step 2 of/i);
      expect(await page.locator(".mock-trace .mock-dot").count()).toBe(1);
      expect(await page.locator(".mock-payload").innerText()).toBe("name, date, size");
      expect(await page.locator(".mock-payload").isVisible()).toBe(true);
      expect(await pb.locator(".pb-say").innerText()).toMatch(/Form → Gateway: name, date, size/);
      await shot(page, "mock-side-play-1440-light.png");
      // Play runs on its own, Pause holds.
      await pb.locator(".pb-play").click();
      expect(await pb.locator(".pb-play").getAttribute("aria-pressed")).toBe("true");
      await page.waitForTimeout(2200);
      const at = await pb.locator(".pb-k").innerText();
      await pb.locator(".pb-play").click();
      expect(await pb.locator(".pb-play").getAttribute("aria-pressed")).toBe("false");
      await page.waitForTimeout(2000);
      expect(await pb.locator(".pb-k").innerText()).toBe(at);
      // Moving to another screen stops and closes the trace.
      await page.locator(".mock-step").nth(0).click();
      expect(await page.locator(".mock-trace").isHidden()).toBe(true);
    } finally { await ctx.close(); }
  });

  it("reduced motion: no Play button, the dot sits at the end of the hop and does not move, the step buttons work", async () => {
    const { ctx, page } = await open(1440, "light", { reduced: true });
    try {
      await send(page);
      const pb = page.locator(".mock-trace .pb");
      expect(await pb.locator(".pb-play").isHidden()).toBe(true);
      await pb.locator(".pb-next").click();
      await pb.locator(".pb-next").click();
      const a = await page.locator(".mock-dot").evaluate((e: Element) => [e.getAttribute("cx"), e.getAttribute("cy")]);
      await page.waitForTimeout(500);
      const b = await page.locator(".mock-dot").evaluate((e: Element) => [e.getAttribute("cx"), e.getAttribute("cy")]);
      expect(a).toEqual(b);
      expect(await page.locator(".mock-payload").innerText()).toBe("name, date, size");
      // Nothing in the mock's own chrome animates.
      expect(await page.evaluate(() => [...document.querySelectorAll(".mock *")].filter((e) => getComputedStyle(e).animationName !== "none").length)).toBe(0);
    } finally { await ctx.close(); }
  });

  it("phone and desktop: phone is 390 wide, desktop is a 1024 screen scaled to the panel, and device= sets the start", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      const size = () => page.evaluate(() => { const f = document.querySelector(".mock-frame") as HTMLElement, w = document.querySelector(".mock-screen")!.getBoundingClientRect(); return { fw: f.getBoundingClientRect().width, w: w.width, h: w.height, tf: f.style.transform, dev: document.querySelector("figure.mock")!.getAttribute("data-device"), lw: f.style.width }; });
      const p = await size();
      expect(p.dev).toBe("phone");
      expect(p.w).toBeGreaterThan(300); expect(p.w).toBeLessThanOrEqual(392);
      expect(p.h).toBeGreaterThanOrEqual(360);
      await page.locator('.mock-dev[data-d="desktop"]').click();
      const d = await size();
      expect(d.dev).toBe("desktop");
      expect(d.lw).toBe("1024px");
      expect(d.tf).toMatch(/scale\(/);
      expect(d.w).toBeGreaterThan(p.w);
      expect(d.fw).toBeLessThanOrEqual(d.w + 1);
      expect(await page.locator('.mock-dev[data-d="desktop"]').getAttribute("aria-pressed")).toBe("true");
      expect(await page.locator('.mock-dev[data-d="phone"]').getAttribute("aria-pressed")).toBe("false");
      await shot(page, "mock-side-desktop-1440-light.png");
      await page.locator('.mock-dev[data-d="phone"]').click();
      expect((await size()).lw).toBe("100%");
    } finally { await ctx.close(); }
    const start = await open(1440, "light", { s: src({ attrs: " device=desktop" }) });
    try { expect(await start.page.locator("figure.mock").getAttribute("data-device")).toBe("desktop"); expect(await start.page.locator('.mock-dev[data-d="desktop"]').getAttribute("aria-pressed")).toBe("true"); } finally { await start.ctx.close(); }
  });

  it("focus order: size, Present, Skip, the frame, the Steps fold, then the steps; a reader sees no review mark on the pending mock", async () => {
    const { ctx, page } = await open(1440, "light");
    try {
      await page.locator('.mock-dev[data-d="phone"]').focus();
      const seen: string[] = [];
      // Tab walks the controls inside the frame (a field and a button) before it leaves it: those count as one stop here.
      for (let i = 0; i < 10; i++) {
        seen.push(await page.evaluate(() => { const a = document.activeElement as HTMLElement; return a.tagName === "IFRAME" ? "frame" : [...a.classList].find((c) => c.startsWith("mock-")) ?? a.tagName; }));
        await page.keyboard.press("Tab");
      }
      const order = seen.filter((x, i) => x !== seen[i - 1]);
      // Re-pinned (stale-tests pass): since r3-drawn 1 783de8a the steps sit in a "Steps · N" fold, so its summary is the stop before them.
      expect(order.slice(0, 6)).toEqual(["mock-dev", "mock-present", "mock-skip", "frame", "SUMMARY", "mock-step"]);
      // Re-pinned (stale-tests pass): this is a reader's page (author: false), and since U2b a reader sees no review word on a pending
      // record (render.ts pendMark is author-only). The record keeps its pending status in the markup.
      const mark = await page.evaluate(() => { const r = document.querySelector('[data-record-id="m1"]') as HTMLElement; return { t: r.innerText.toLowerCase(), st: r.dataset.status }; });
      expect(mark.st).toBe("pending");
      expect(mark.t).not.toMatch(/needs your review|not approved yet|not reviewed yet/);
    } finally { await ctx.close(); }
  });

  it("print: the first screen and the numbered step list, no frame", async () => {
    const { ctx, page } = await open(1440, "light", { print: true });
    try {
      const m = await page.evaluate(() => ({
        flat: [...document.querySelectorAll(".mock-flat-screen")].map((e) => getComputedStyle(e).display),
        steps: [...document.querySelectorAll(".mock-step")].map((e) => (e as HTMLElement).innerText.replace(/\s+/g, " ").trim()),
        frame: getComputedStyle(document.querySelector(".mock-device")!).display,
        stepsDisplay: getComputedStyle(document.querySelector(".mock-steps")!).display,
      }));
      expect(m.flat).toEqual(["block", "none"]);
      expect(m.steps).toEqual(["1 Pick a time", "2 Request sent"]);
      expect(m.frame).toBe("none");
      expect(m.stepsDisplay).not.toBe("none");
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("mock beside the doc, phones", () => {
  for (const w of [390, 320]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: stacked, the device fits the width, no sideways scroll, the trace is capped, no Desktop switch`, async () => {
      const { ctx, page, errs } = await open(w, scheme);
      try {
        const g = await page.evaluate(() => {
          const d = document.querySelector(".mock-device")!.getBoundingClientRect(), p = document.querySelector('[data-record-id="c-one"] .body')!.getBoundingClientRect();
          return { dl: d.left, dr: d.right, dw: d.width, pl: p.left, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, pos: getComputedStyle(document.querySelector('[data-record-id="m1"]')!).position, fw: document.querySelector(".mock-frame")!.getBoundingClientRect().width };
        });
        expect(g.sw).toBeLessThanOrEqual(g.cw);
        expect(g.dl).toBeGreaterThanOrEqual(0);
        expect(g.dr).toBeLessThanOrEqual(g.cw);
        expect(g.dw).toBeLessThanOrEqual(414);
        expect(g.fw).toBeLessThanOrEqual(g.dw);
        expect(g.pos).not.toBe("sticky");
        await page.locator("figure.mock").scrollIntoViewIfNeeded();
        await page.frameLocator(".mock-frame").getByRole("button", { name: "Send request" }).click();
        await page.waitForTimeout(300);
        const t = await page.evaluate(() => ({ h: document.querySelector(".mock-trace")!.getBoundingClientRect().height, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vh: innerHeight }));
        expect(t.h).toBeLessThanOrEqual(t.vh * 0.7 + 2);
        expect(t.sw).toBeLessThanOrEqual(t.cw);
        // Re-pinned (stale-tests pass): since R6-8 2d9ec04 there is no Desktop offer under 700px; the size switch is hidden, the phone stays.
        expect(await page.locator(".mock-seg").isVisible()).toBe(false);
        expect(await page.locator("figure.mock").getAttribute("data-device")).toBe("phone");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        expect(errs).toEqual([]);
        await shot(page, `mock-side-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }
});

describe.skipIf(!canRun)("mock beside the doc, hostile text", () => {
  // The flow parser caps a label at 80 characters; one long unbroken word is the worst case for the layout.
  const HUGE = "W".repeat(80);
  const hostile = src({ h1: "&lt;script&gt;alert(1)&lt;/script&gt; &#x202E;gnp &amp;lt;b&amp;gt; ‮bidi​zw\u0007", label: HUGE, links: true });
  it("entities, control and bidi characters in a heading and a huge payload label stay text, in the page and the layout", async () => {
    const { ctx, page, errs } = await open(1440, "light", { s: hostile });
    try {
      const names = await page.evaluate(() => ({ step: (document.querySelector(".mock-step") as HTMLElement).innerText, live: (document.querySelector(".mock-live") as HTMLElement).innerText, title: document.querySelector(".mock-frame")!.getAttribute("title"), scripts: document.querySelectorAll(".mock-steps script, .mock-live script, .mock-live img, .mock-steps img").length }));
      expect(names.scripts).toBe(0);
      expect(names.step).toContain("<script>alert(1)</script>");
      expect(names.step).toContain("&#x202E;gnp");
      expect(names.step + names.live + names.title).not.toMatch(/[‮​\u0007]/);
      await send(page);
      const pb = page.locator(".mock-trace .pb");
      await pb.locator(".pb-next").click();
      await pb.locator(".pb-next").click();
      await page.waitForTimeout(900);
      const chip = await page.evaluate(() => { const c = document.querySelector(".mock-payload") as HTMLElement; return { h: c.getBoundingClientRect().height, w: c.getBoundingClientRect().width, text: c.textContent!.length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, panel: document.querySelector('[data-record-id="m1"]')!.getBoundingClientRect().right }; });
      expect(chip.text).toBe(80);
      expect(chip.h).toBeLessThan(140);
      expect(chip.sw).toBeLessThanOrEqual(chip.cw);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });
});

describe.skipIf(!canRun)("mock beside the doc, review round", () => {
  const two = () => { const a = src(); return a.replace(":::claim{id=c-three", mock().replace("id=m1", "id=m2").replace('caption="Book a tattoo"', 'caption="Cancel a booking"') + "\n:::claim{id=c-three"); };
  // Re-pinned (stale-tests pass): since r3-drawn 4 8716f93 a second mock in a section sends the first back inline too (DESIGN.md: no two phones
  // in one viewport); both stack in the prose column where the author put them.
  it("1440px: two mocks in one section do not overlap, both stack in the prose column in order, neither is sticky, each answers a click", async () => {
    const { ctx, page } = await open(1440, "light", { s: two() });
    try {
      const g = await page.evaluate(() => {
        const r = (id: string) => document.querySelector(`[data-record-id="${id}"]`)!.getBoundingClientRect();
        const a = r("m1"), b = r("m2"), p = r("c-one");
        const pos = (id: string) => getComputedStyle(document.querySelector(`[data-record-id="${id}"]`)!).position;
        return { a: [a.left, a.top, a.right, a.bottom], b: [b.left, b.top, b.right, b.bottom], pl: p.left, pr: p.right, pos1: pos("m1"), pos2: pos("m2") };
      });
      const [al, at, ar, ab] = g.a as number[], [bl, bt, br, bb] = g.b as number[];
      const overlap = !(ar <= bl || br <= al || ab <= bt || bb <= at);
      expect(overlap).toBe(false);
      expect(Math.abs(al - g.pl)).toBeLessThan(16);
      expect(Math.abs(bl - g.pl)).toBeLessThan(16);
      expect(ab).toBeLessThanOrEqual(bt);
      expect(g.pos1).not.toBe("sticky");
      expect(g.pos2).not.toBe("sticky");
      // Each one answers: the second's own frame and step list.
      await page.locator('[data-record-id="m2"]').scrollIntoViewIfNeeded();
      await page.locator('[data-record-id="m2"] .mock-step').nth(1).click();
      expect(await page.frameLocator('[data-record-id="m2"] .mock-frame').locator("h1:visible").innerText()).toBe("Request sent");
      expect(await page.frameLocator('[data-record-id="m1"] .mock-frame').locator("h1:visible").innerText()).toBe("Pick a time");
      await page.frameLocator('[data-record-id="m2"] .mock-frame').getByRole("button", { name: "Back" }).click();
      await page.frameLocator('[data-record-id="m2"] .mock-frame').getByRole("button", { name: "Send request" }).click();
      await page.waitForTimeout(300);
      expect(await page.locator('[data-record-id="m2"] .mock-trace').isVisible()).toBe(true);
      expect(await page.locator('[data-record-id="m1"] .mock-trace').isHidden()).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await shot(page, "mock-side-two-1440-light.png", true);
    } finally { await ctx.close(); }
  });

  for (const h of [900, 800, 500]) {
    it(`1440x${h}: the sticky panel's bottom is inside the window`, async () => {
      const { ctx, page } = await open(1440, "light", { h });
      try {
        await page.evaluate(() => window.scrollBy(0, 500));
        await page.waitForTimeout(200);
        const m = await page.evaluate(() => { const b = document.querySelector('[data-record-id="m1"]')!.getBoundingClientRect(); const bar = (document.querySelector(".bar") as HTMLElement).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, vh: innerHeight, bar: bar.bottom, cssBar: getComputedStyle(document.documentElement).getPropertyValue("--bar-h") }; });
        expect(m.bottom).toBeLessThanOrEqual(m.vh);
        expect(m.top).toBeGreaterThanOrEqual(m.bar - 1);
        expect(parseInt(m.cssBar)).toBe(Math.round(m.bar));
      } finally { await ctx.close(); }
    });
  }

  it("a percent-encoded step in a link is not read as a step: the mock does not move", async () => {
    const s = src().replace("[see step 1](#m1.1)", "[see step 1](#m1.1) [odd](#m1.%32)");
    // The parser refuses it; the page script must agree, so build the page from a source without it and add the link by hand.
    const { ctx, page } = await open(1440, "light");
    try {
      expect(s).toContain("%32");
      await page.evaluate(() => { const a = document.createElement("a"); a.href = "#m1.%32"; a.id = "odd"; a.textContent = "odd"; document.querySelector('[data-record-id="c-one"] .body')!.append(a); });
      await page.locator("#odd").click();
      expect(await page.frameLocator(".mock-frame").locator("h1:visible").innerText()).toBe("Pick a time");
    } finally { await ctx.close(); }
  });

  it("the payload chip drops control and bidi characters", async () => {
    const { ctx, page } = await open(1440, "light", { s: src({ label: "pay\u202Eload\u200Bzw\u0007x" }) });
    try {
      await send(page);
      const pb = page.locator(".mock-trace .pb");
      await pb.locator(".pb-next").click();
      await pb.locator(".pb-next").click();
      await page.waitForTimeout(900);
      const t = await page.locator(".mock-payload").textContent();
      expect(t).toBe("payloadzwx");
    } finally { await ctx.close(); }
  });
});
