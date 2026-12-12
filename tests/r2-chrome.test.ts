// Lane r2-chrome (review-IK.md F1-F12): the page chrome, the Menu, the outline rail and #r= jumps. One test per item, in real
// Chrome (skipped, and said so, without Playwright). The walk shots are scripts/render-check-r2-chrome.cjs.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { NAV_CSS } from "../src/nav-client.js";
import { AGENT_CSS } from "../src/agent-client.js";
import { CHROME_CSS } from "../src/chrome-client.js";

const SRC = readFileSync(join(__dirname, "..", "examples", "doctopus-research.md"), "utf8");
const render = (author?: boolean) => renderDoc(parseDoc(SRC, "d.md").doc, author ? { token: "t", base: "http://127.0.0.1:1" } : undefined, author ? {} : { standalone: true });
const READER = render();
const AUTHOR = render(true);

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("r2-chrome tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const dir = mkdtempSync(join(tmpdir(), "docto-r2c-"));
let n = 0;
async function open(html: string, w: number, o: { reduced?: boolean; hash?: string; init?: string } = {}) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: w < 700 ? 844 : 900 }, reducedMotion: o.reduced ? "reduce" : "no-preference", hasTouch: w < 700, isMobile: w < 700 });
  const page = await ctx.newPage();
  if (o.init) await page.addInitScript(o.init);
  const f = join(dir, `p-${n++}.html`);
  writeFileSync(f, html);
  await page.goto("file://" + f + (o.hash ?? ""));
  await page.waitForTimeout(400);
  return { ctx, page };
}

describe.skipIf(!canRun)("r2-chrome in Chrome", () => {
  // Re-pinned (R6-9, b550716): the tuck is 44px, not 55%; harness (R5-9): a wheel arms the scroll-up that brings it out.
  it("F1: under 700px the launcher rests tucked; it comes out on scroll up, focus, an open Menu and data-pill, and tucks again on scroll down", async () => {
    const { ctx, page } = await open(READER, 390);
    try {
      const st = () => page.evaluate(() => { const c = getComputedStyle(document.getElementById("more")!); return c.translate + "|" + c.opacity; });
      expect(await st(), "at rest on load").toBe("44px|0.7");
      await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(700);
      expect(await st(), "after scrolling down and stopping").toBe("44px|0.7");
      // R5-9: the browser's own scrolling never brings it out; a scroll after the reader's first wheel, touch, key or press does.
      await page.evaluate(() => scrollTo(0, 700)); await page.waitForTimeout(700);
      expect(await st(), "an unarmed scroll up keeps it tucked").toBe("44px|0.7");
      await page.evaluate(() => { dispatchEvent(new WheelEvent("wheel", { deltaY: 1 })); scrollTo(0, 500); }); await page.waitForTimeout(700);
      expect(await st(), "scroll up brings it out").toBe("none|1");
      await page.evaluate(() => scrollTo(0, 1200)); await page.waitForTimeout(400);
      expect(await st(), "scroll down tucks it").toBe("44px|0.7");
      await page.focus("#more-btn"); await page.waitForTimeout(300);
      expect(await st(), "focus brings it out").toBe("none|1");
      await page.evaluate(() => (document.activeElement as HTMLElement).blur()); await page.waitForTimeout(300);
      await page.evaluate(() => document.getElementById("more")!.setAttribute("data-pill", "")); await page.waitForTimeout(300);
      expect(await st(), "data-pill keeps it out").toBe("none|1");
      await page.evaluate(() => document.getElementById("more")!.removeAttribute("data-pill"));
      await page.click("#more-btn", { position: { x: 10, y: 28 } }); await page.waitForTimeout(300);
      expect(await page.getAttribute("#more-btn", "aria-expanded"), "a tap on the tucked edge opens the Menu").toBe("true");
      expect(await st(), "open Menu: out").toBe("none|1");
    } finally { await ctx.close(); }
    const rm = await open(READER, 390, { reduced: true });
    try {
      expect(await rm.page.evaluate(() => { const c = getComputedStyle(document.getElementById("more")!); return c.translate + "|" + c.transitionDuration; }), "reduced motion: same place, no slide").toBe("44px|0s");
    } finally { await rm.ctx.close(); }
    const desk = await open(READER, 1440);
    try {
      await desk.page.evaluate(() => scrollTo(0, 800)); await desk.page.waitForTimeout(300);
      expect(await desk.page.evaluate(() => getComputedStyle(document.getElementById("more")!).translate), "1440 never tucks").toBe("none");
    } finally { await desk.ctx.close(); }
  }, 90000);
  it("F2: after a #r= jump the rail and the crumb name the target's own section, until the reader scrolls", async () => {
    for (const w of [1440, 390]) {
      const { ctx, page } = await open(READER, w, { hash: "#r=c-cost-personal" });
      try {
        await page.waitForTimeout(600);
        const cur = () => page.evaluate(() => ({ sec: document.querySelector("[data-section=costs]")!.hasAttribute("data-cur"), rail: (document.querySelector("#outline-list a[aria-current]") || { textContent: "" }).textContent, crumb: document.querySelector(".bar .crumb")!.textContent }));
        const at = await cur();
        expect(at.sec, `${w}: the record's section is current`).toBe(true);
        expect(at.crumb, `${w}: the crumb names it`).toMatch(/Costs$/);
        if (w === 1440) expect(at.rail).toMatch(/Costs/);
        // The next scroll the reader makes hands the mark back to the spy.
        await page.mouse.wheel(0, -600); await page.waitForTimeout(500);
        expect((await cur()).sec, `${w}: a scroll up hands it back`).toBe(false);
      } finally { await ctx.close(); }
    }
  }, 90000);
  it("F3: the arrival box stays on a pasted #r= record at every width until the next click or scroll; the tint hugs the box", async () => {
    for (const w of [1440, 390]) {
      const { ctx, page } = await open(READER, w, { hash: "#r=c-cost-personal" });
      try {
        const box = () => page.evaluate(() => { const r = document.querySelector('[data-record-id="c-cost-personal"]')!, c = getComputedStyle(r, "::before"); return { on: c.content !== "none" && c.borderTopWidth === "2px", w: parseFloat(c.width), bg: getComputedStyle(r).backgroundColor }; });
        await page.waitForTimeout(2600);
        const b = await box();
        expect(b.on, `${w}: still boxed after the flash`).toBe(true);
        const measure = await page.evaluate(() => { const r = document.querySelector('[data-record-id="c-cost-personal"]')!; const p = document.createElement("div"); p.style.width = "var(--measure)"; r.appendChild(p); const x = p.getBoundingClientRect().width; p.remove(); return x; });
        expect(b.w, `${w}: box is the measure`).toBeLessThanOrEqual(measure + 17);
        await page.mouse.click(5, 300); await page.waitForTimeout(200);
        expect((await box()).on, `${w}: a click clears it`).toBe(false);
      } finally { await ctx.close(); }
    }
    const { ctx, page } = await open(READER, 1440, { hash: "#r=c-cost-personal" });
    try {
      await page.waitForTimeout(1200);
      const flash = await page.evaluate(() => { const r = document.querySelector('[data-record-id="c-cost-personal"]')!; return { bg: getComputedStyle(r).backgroundColor, tint: getComputedStyle(r, "::before").backgroundColor }; });
      expect(flash.bg, "no full-width tint on the record").toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      await page.mouse.move(700, 450); await page.mouse.wheel(0, 300); await page.waitForTimeout(400);
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-record-id="c-cost-personal"]')!, "::before").content), "a scroll clears it").toBe("none");
    } finally { await ctx.close(); }
  }, 90000);
  it("F4: a jump farther than 2 viewports lands at once; a near one still glides", async () => {
    const { ctx, page } = await open(READER, 1440);
    try {
      const dist = () => page.evaluate(() => { const r = document.querySelector('[data-record-id="r-lenses"]')!.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - innerHeight / 2); });
      await page.evaluate(() => { location.hash = "#r=r-lenses"; }); await page.waitForTimeout(80);
      expect(await dist(), "far: centred within 80ms").toBeLessThan(60);
      await page.evaluate(() => { const y = scrollY; location.hash = "#r=r-conf"; (window as any).__y = y; }); await page.waitForTimeout(30);
      const moved = await page.evaluate(() => Math.abs(scrollY - (window as any).__y));
      const goal = await page.evaluate(() => { const r = document.querySelector('[data-record-id="r-conf"]')!.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - innerHeight / 2); });
      expect(moved + goal > 0 && goal > 1, "near: still on its way after 30ms (smooth)").toBe(true);
    } finally { await ctx.close(); }
  }, 60000);
  it("F5: Menu folds open one at a time", async () => {
    const { ctx, page } = await open(AUTHOR, 1100);
    try {
      const openFolds = () => page.evaluate(() => [...document.querySelectorAll("#more-pop .jump-b,#more-pop .hm-share-btn,#more-pop .so-b")].filter((b) => b.getAttribute("aria-expanded") === "true").map((b) => b.id));
      await page.click("#more-btn"); await page.waitForTimeout(150);
      await page.click("#share-btn"); await page.waitForTimeout(100);
      expect(await openFolds()).toEqual(["share-btn"]);
      await page.click("#jump-b"); await page.waitForTimeout(100);
      expect(await openFolds(), "Jump to closes Share").toEqual(["jump-b"]);
      expect(await page.isHidden("#share-pop")).toBe(true);
      await page.click("#mi-note"); await page.waitForTimeout(100);
      expect(await openFolds(), "Write a note closes Jump to").toEqual(["mi-note"]);
      await page.click("#mi-note"); await page.waitForTimeout(100);
      expect(await openFolds(), "a fold still closes itself").toEqual([]);
    } finally { await ctx.close(); }
  }, 60000);
  it("F6: Menu Jump to carries the rail's numbers and current mark, and is hidden while the rail shows", async () => {
    const { ctx, page } = await open(READER, 1440);
    try {
      await page.click("#more-btn"); await page.waitForTimeout(150);
      expect(await page.isVisible("#jump-b"), "1440, rail open: no Jump to").toBe(false);
      await page.click("#more-btn"); await page.click("#outline-tog"); await page.waitForTimeout(100);
      await page.evaluate(() => document.querySelector('[data-section="costs"]')!.scrollIntoView()); await page.waitForTimeout(300);
      await page.click("#more-btn"); await page.waitForTimeout(150);
      expect(await page.isVisible("#jump-b"), "rail folded: Jump to is back").toBe(true);
      await page.click("#jump-b"); await page.waitForTimeout(100);
      const row = await page.evaluate(() => { const a = [...document.querySelectorAll("#jump-list a")]; const cur = a.find((x) => x.hasAttribute("aria-current")); return { n: getComputedStyle(a[5], "::before").content, cur: cur ? cur.textContent : null }; });
      expect(row.n, "numbered like the rail").toBe("counter(jl)");
      expect(row.cur, "current section marked").toMatch(/^Costs/);
    } finally { await ctx.close(); }
    const ph = await open(READER, 390);
    try {
      await ph.page.click("#more-btn"); await ph.page.waitForTimeout(150);
      expect(await ph.page.isVisible("#jump-b"), "390: Jump to stays").toBe(true);
    } finally { await ph.ctx.close(); }
  }, 60000);
  it("F7: the reader page has no boxed comment count in the bar (the Menu row opens the same list); the author's stays", async () => {
    for (const [html, want] of [[READER, "none"], [AUTHOR, "inline-flex|flex|inline-block|block"]] as const) {
      const { ctx, page } = await open(html, 1440);
      try {
        const d = await page.evaluate(() => { const c = document.getElementById("cm-chip")!; c.hidden = false; c.removeAttribute("data-zero"); return getComputedStyle(c).display; });
        expect(d).toMatch(new RegExp("^(" + want + ")$"));
      } finally { await ctx.close(); }
    }
  }, 60000);
  it("F8: a rail the reader hid stays hidden after a reload (stored like the theme); showing it again clears the pick", async () => {
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();
      const f = join(dir, "f8.html"); writeFileSync(f, READER);
      await page.goto("file://" + f); await page.waitForTimeout(300);
      const off = () => page.evaluate(() => document.querySelector("nav.outline")!.hasAttribute("data-off"));
      expect(await off()).toBe(false);
      await page.click("#outline-tog"); expect(await off()).toBe(true);
      await page.reload(); await page.waitForTimeout(300);
      expect(await off(), "still hidden after reload").toBe(true);
      expect(await page.getAttribute("#outline-tog", "aria-expanded")).toBe("false");
      await page.click("#outline-tog"); await page.reload(); await page.waitForTimeout(300);
      expect(await off(), "shown again, stays shown").toBe(false);
    } finally { await ctx.close(); }
  }, 60000);
  it("F9, F10, F12: no Comments row at zero; the dead-link note goes on the next scroll, fading; one focus ring colour in the chrome", async () => {
    const { ctx, page } = await open(AUTHOR, 1100);
    try {
      await page.evaluate(() => { const b = document.getElementById("asks-btn")!; b.hidden = false; b.textContent = "Comments"; b.setAttribute("aria-label", "Comments, none open, show the list"); });
      await page.click("#more-btn"); await page.waitForTimeout(150);
      expect(await page.isVisible("#asks-btn"), "F9: no Comments row with none open").toBe(false);
      await page.evaluate(() => { const b = document.getElementById("asks-btn")!; b.textContent = "2 open comments"; b.setAttribute("aria-label", "2 open comments, show the list"); });
      await page.waitForTimeout(100);
      expect(await page.isVisible("#asks-btn"), "F9: back with one open").toBe(true);
    } finally { await ctx.close(); }
    const dl = await open(READER, 1440, { hash: "#r=d-nope" });
    try {
      expect(await dl.page.isVisible("#nav-note"), "F10: the note shows").toBe(true);
      expect(await dl.page.evaluate(() => getComputedStyle(document.getElementById("nav-note")!).transitionProperty), "F10: it fades").toMatch(/opacity/);
      await dl.page.waitForTimeout(500);
      await dl.page.mouse.move(700, 400); await dl.page.mouse.wheel(0, 300); await dl.page.waitForTimeout(400);
      expect(await dl.page.isVisible("#nav-note"), "F10: the next scroll closes it").toBe(false);
    } finally { await dl.ctx.close(); }
    for (const [name, css] of [["nav", NAV_CSS], ["agent", AGENT_CSS], ["chrome", CHROME_CSS]] as const) {
      expect(css, `F12: ${name} rings`).not.toMatch(/outline:2px solid var\(--blue\)/);
    }
  }, 60000);
});

describe("item 10: a source's controls are named for its source", () => {
  const WHY = renderDoc(parseDoc(readFileSync(join(__dirname, "..", "examples", "why-doctopus.md"), "utf8"), "w.md").doc, undefined, { standalone: true });
  it("two sources with one name get numbered labels; a lone source its name; no record has two 'Comment on this evidence'", () => {
    const rec = (id: string) => { const i = WHY.indexOf(`data-record-id="${id}"`); return WHY.slice(i, WHY.indexOf("</details>", i)); };
    expect(rec("e-stale-1")).toContain('aria-label="Comment on Hacker News 1"');
    expect(rec("e-stale-2")).toContain('aria-label="Comment on Hacker News 2"');
    expect(rec("e-stale-2")).toContain('data-of="Hacker News 2" aria-label="Show all of Hacker News 2"');
    expect(rec("e-plan-1")).toContain('aria-label="Comment on runner.ts"');
    expect(WHY).not.toContain('aria-label="Comment on this evidence"');
  });
});

describe("item 11: drift against DESIGN.md", () => {
  it("the Caution label is sentence case with no tracking", () => {
    const rule = /\.rec\[data-type="note"\]\[data-tone="warn"\]>\.rbody>\.body::before\{[^}]*\}/.exec(READER)?.[0] ?? "";
    expect(rule).toContain('content:"Caution"');
    expect(rule).not.toMatch(/letter-spacing|text-transform/);
  });
  it("schema Notes 'was:' reads one space either side of the old type", () => {
    const SCH = renderDoc(parseDoc(readFileSync(join(__dirname, "..", "examples", "schema-refunds.md"), "utf8"), "s.md").doc, undefined, { standalone: true });
    expect(SCH).toContain('was: <code class="sch-was">bigint</code>');
    expect(SCH).toMatch(/\.sch-t td code\.sch-was\{padding-inline:0\}/);
  });
  it("the dead 'More in this section' button is gone: nothing in the page script unhides it", () => {
    expect(READER).not.toContain("sec-more");
    expect(AUTHOR).not.toContain("sec-more");
  });
});

describe.skipIf(!canRun)("item 12: the launcher moves once after load, then is still (P21, ledger R3-E)", () => {
  it("float and hop each play once and are done in the first seconds; opening and closing the Menu does not replay them", async () => {
    const { ctx, page } = await open(READER, 1440);
    try {
      const timing = () => page.evaluate(() => document.querySelector("#more-btn .lc-i")!.getAnimations().filter((a) => "animationName" in a).map((a) => { const t = a.effect!.getComputedTiming(); return { name: (a as CSSAnimation).animationName, iter: t.iterations, end: t.endTime }; }));
      const t = await timing();
      expect(t.map((x) => x.name)).toEqual(["lc-float", "lc-hop"]);
      for (const x of t) { expect(x.iter, x.name).toBe(1); expect(Number(x.end), x.name).toBeLessThanOrEqual(6000); }
      // The float ends where it started, so nothing snaps when it stops.
      const kf = await page.evaluate(() => { const a = document.querySelector("#more-btn .lc-i")!.getAnimations()[0]; const k = (a.effect as KeyframeEffect).getKeyframes(); return [k[0], k[k.length - 1]].map((f: any) => [f.translate, f.rotate].join("|")); });
      expect(kf[0]).toBe(kf[1]);
      expect(kf[0]).toMatch(/^0px( 0px)?\|0deg$/);
      await page.locator("#more-btn").click(); await page.waitForTimeout(200);
      await page.keyboard.press("Escape"); await page.waitForTimeout(200);
      const after = await page.evaluate(() => document.querySelector("#more-btn .lc-i")!.getAnimations().filter((a) => "animationName" in a).map((a) => Number(a.currentTime)));
      expect(after.every((c) => c > 300), "closing the Menu resumes the same run, it does not restart it " + JSON.stringify(after)).toBe(true);
    } finally { await ctx.close(); }
  }, 30000);
});

export { AUTHOR };
