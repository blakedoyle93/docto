// Round 2, drawn records (review-CD-critic.md build list 1-7), in real Chrome against the example docs.
// Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { MOCK_CSS } from "../src/mock-view.js";
import { PLAYBACK_CSS } from "../src/playback.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("r2 drawn-record tests skipped: no Playwright");

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

// The examples are copied, so nothing a page does touches the repo.
let fx = "";
const fixtures = () => { if (!fx) { fx = mkdtempSync(join(tmpdir(), "docto-r2drawn-")); cpSync(join(process.cwd(), "examples"), fx, { recursive: true }); } return fx; };

async function open(doc: string, w: number, opts: { scheme?: "light" | "dark"; author?: boolean; h?: number } = {}) {
  const s = await startServer({ file: join(fixtures(), doc), port: 0, author: !!opts.author });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: opts.h ?? 900 }, colorScheme: opts.scheme ?? "light", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/`, { waitUntil: "load" });
  await page.waitForTimeout(700);
  return { ctx, page, errs };
}

/** "L", "R", "LR" or "": the edges of a frame that show the fade, read from the drawn pseudo-elements, not the attributes. */
const cueOf = (page: any, sel: string) => page.evaluate((q: string) => {
  const f = document.querySelector(q)!, c = f.querySelector(":scope>.fl-cue")!;
  const on = (p: string) => getComputedStyle(c, p).opacity === "1" && parseFloat(getComputedStyle(c, p).width) === 24;
  return (on("::before") ? "L" : "") + (on("::after") ? "R" : "");
}, sel);

describe.skipIf(!canRun)("1. drawn-scroll-cue", () => {
  it("390: a cut drawing fades on each cut edge, the fade goes at the scroll end; schema tables fade right; print has none", async () => {
    // Re-pinned (stale-tests pass): since r3-drawn 2 12b4e51 a flow or diagram under 700px shows its top-to-bottom drawing (fl-narrow), so
    // why-doctopus f-review and doctopus-research d-context now fit at 390. problem-doc f-checkout's narrow drawing is still cut (25px).
    const a = await open("problem-doc.md", 390);
    try {
      const sel = '[data-record-id="f-checkout"] .fl';
      const st = await a.page.evaluate((q: string) => { const f = document.querySelector(q)!; return { cls: f.className, sl: f.scrollLeft, max: f.scrollWidth - f.clientWidth }; }, sel);
      expect(st.cls).toContain("fl-scroll");
      expect(st.max).toBeGreaterThan(0);
      const at = (x: number) => a.page.evaluate(([q, v]: [string, number]) => { const f = document.querySelector(q)!; f.scrollLeft = v; }, [sel, x]);
      await at(st.max / 2); await a.page.waitForTimeout(100);
      expect(await cueOf(a.page, sel)).toBe("LR");
      await at(st.max); await a.page.waitForTimeout(100);
      expect(await cueOf(a.page, sel)).toBe("L");
      await at(0); await a.page.waitForTimeout(100);
      expect(await cueOf(a.page, sel)).toBe("R");
      await a.page.emulateMedia({ media: "print" });
      expect(await a.page.evaluate((q: string) => getComputedStyle(document.querySelector(q)!.querySelector(".fl-cue")!).display, sel)).toBe("none");
      expect(a.errs).toEqual([]);
    } finally { await a.ctx.close(); }

    const b = await open("doctopus-research.md", 390);
    try { expect(await cueOf(b.page, '[data-record-id="d-context"] .fl')).toBe(""); } finally { await b.ctx.close(); }

    const c = await open("schema-refunds.md", 390);
    try {
      const m = await c.page.evaluate(() => { const r = document.querySelector(".sch-reg[data-mr]") as HTMLElement | null; return r ? getComputedStyle(r).maskImage : ""; });
      expect(m).toContain("linear-gradient");
      await c.page.emulateMedia({ media: "print" });
      expect(await c.page.evaluate(() => getComputedStyle(document.querySelector(".sch-reg")!).maskImage)).toBe("none");
    } finally { await c.ctx.close(); }
  });

  it("1440: a drawing that fits its frame has no fade", async () => {
    const a = await open("why-doctopus.md", 1440);
    try { expect(await cueOf(a.page, '[data-record-id="f-review"] .fl')).toBe(""); } finally { await a.ctx.close(); }
  });
});

describe.skipIf(!canRun)("2. mock-side-release", () => {
  it("1440: a section with other drawn records stacks its mock inline after them, they take the wide measure, Present is hidden; a mock with only prose stays sticky", async () => {
    const a = await open("doctopus-research.md", 1440);
    try {
      const g = await a.page.evaluate(() => {
        const o: Record<string, { w: number; top: number; pos: string }> = {};
        for (const id of ["d-context", "f-ask", "s-ask", "d-sequence", "m-ask"]) {
          const e = document.querySelector(`[data-record-id="${id}"]`)!, b = e.getBoundingClientRect();
          o[id] = { w: b.width, top: b.top + scrollY, pos: getComputedStyle(e).position };
        }
        const measure = document.querySelector('[data-record-id="d-context"]')!.closest(".doc-section")!.querySelector(".rec:not([data-type]) .body, .rec[data-type='claim'] .body, .rec .body")!.getBoundingClientRect().width;
        return { o, measure, present: (document.querySelector('[data-record-id="m-ask"] .mock-present') as HTMLElement).hidden, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
      });
      for (const id of ["d-context", "f-ask", "s-ask", "d-sequence"]) {
        expect(g.o[id]!.w).toBeGreaterThan(g.measure + 100);
        expect(g.o[id]!.top).toBeLessThan(g.o["m-ask"]!.top);
      }
      expect(g.o["m-ask"]!.pos).not.toBe("sticky");
      expect(g.present).toBe(true);
      expect(g.sw).toBeLessThanOrEqual(g.cw);
    } finally { await a.ctx.close(); }

    const b = await open("why-doctopus.md", 1440);
    try {
      expect(await b.page.evaluate(() => getComputedStyle(document.querySelector('[data-record-id="m-ask"]')!).position)).toBe("sticky");
    } finally { await b.ctx.close(); }

  });
});

describe.skipIf(!canRun)("3. one-player", () => {
  const SQ = '[data-record-id="s-ask"]';
  it("1440: the sequence's step list is its playback: a pressed row lights its message, arrow keys walk the rows; no strip, dots or prev/next", async () => {
    const a = await open("doctopus-research.md", 1440);
    try {
      const shape = await a.page.evaluate((q: string) => { const r = document.querySelector(q)!; return { list: !!r.querySelector(".pb.pb-list[data-pb=sequence]"), old: r.querySelectorAll(".pb-cap,.pb-bar,.pb-dot,.pb-prev,.pb-next,.hops-alt").length }; }, SQ);
      expect(shape).toEqual({ list: true, old: 0 });
      // Re-pinned (stale-tests pass): since r3-drawn 1 783de8a the step list folds to a closed "Steps · N" row under Play; the reader opens it.
      await a.page.locator(`${SQ} .pb-fold>summary`).click();
      await a.page.locator(`${SQ} .fl-step[data-i="2"]`).click();
      const lit = () => a.page.evaluate((q: string) => { const r = document.querySelector(q)!; return { msg: [...r.querySelectorAll(".sq-msg.pb-now")].map((m) => (m as HTMLElement).dataset.i), cur: (r.querySelector(".fl-step[aria-current=step]") as HTMLElement | null)?.dataset.i }; }, SQ);
      expect(await lit()).toEqual({ msg: ["2"], cur: "2" });
      await a.page.keyboard.press("ArrowDown");
      expect(await lit()).toEqual({ msg: ["3"], cur: "3" });
      await a.page.keyboard.press("ArrowUp"); await a.page.keyboard.press("ArrowUp");
      expect(await lit()).toEqual({ msg: ["1"], cur: "1" });
      expect(a.errs).toEqual([]);
    } finally { await a.ctx.close(); }
  });

  it("390: the list shows with no drawing, and no line starts with a colon", async () => {
    const a = await open("doctopus-research.md", 390);
    try {
      const g = await a.page.evaluate((q: string) => {
        const r = document.querySelector(q)!;
        const list = r.querySelector(".pb-list") as HTMLElement;
        // Every colon sits on the line of the text before it.
        const bad: string[] = [];
        const walk = document.createTreeWalker(list, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const t = n.textContent ?? "";
          for (let k = t.indexOf(":"); k >= 0; k = t.indexOf(":", k + 1)) {
            const rg = document.createRange(); rg.setStart(n, k); rg.setEnd(n, k + 1);
            const c = rg.getBoundingClientRect();
            const prev = document.createRange();
            if (k > 0) { prev.setStart(n, k - 1); prev.setEnd(n, k); } else { const el = n.previousSibling as Element | null; if (!el) continue; prev.selectNode(el); }
            const pr = prev.getClientRects(); const last = pr[pr.length - 1];
            if (last && Math.abs(last.top - c.top) > 4) bad.push(t);
          }
        }
        return { drawing: getComputedStyle(r.querySelector(".sq")!).display, rows: list.querySelectorAll(".fl-step").length, shown: list.getBoundingClientRect().height > 0, bad };
      }, SQ);
      expect(g.drawing).toBe("none");
      expect(g.rows).toBeGreaterThan(1);
      expect(g.shown).toBe(true);
      expect(g.bad).toEqual([]);
    } finally { await a.ctx.close(); }
  });
});

describe("4. drawn-labels, the style sheets", () => {
  it("no uppercase and no letter-spacing around a mock or a player", () => {
    for (const css of [MOCK_CSS, PLAYBACK_CSS]) {
      expect(css).not.toMatch(/uppercase|letter-spacing|small-caps/);
    }
  });
});

describe.skipIf(!canRun)("4. drawn-labels", () => {
  it("the chosen size is a tint with a 3px rule, not a solid; Skip mock is seen only on focus", async () => {
    for (const scheme of ["light", "dark"] as const) {
      const a = await open("reap-mock/doc.md", 390, { scheme });
      try {
        const q = '[data-record-id="m-path"]';
        const g = await a.page.evaluate((r: string) => {
          const on = document.querySelector(`${r} .mock-dev[aria-pressed="true"]`)!, off = document.querySelector(`${r} .mock-dev[aria-pressed="false"]`)!;
          const cs = getComputedStyle(on), paper = getComputedStyle(document.body).backgroundColor;
          const skip = document.querySelector(`${r} .mock-skip`)!.getBoundingClientRect();
          return { shadow: cs.boxShadow, bg: cs.backgroundColor, color: cs.color, offBg: getComputedStyle(off).backgroundColor, paper, skipW: skip.width, tt: getComputedStyle(document.querySelector(`${r} .mock-badge`)!).textTransform };
        }, q);
        expect(g.shadow).toMatch(/inset/);
        expect(g.shadow).toMatch(/-3px/);
        expect(g.bg).not.toBe(g.color);
        expect(g.tt).toBe("none");
        expect(g.skipW).toBeLessThanOrEqual(1);
        await a.page.locator(`${q} .mock-skip`).focus();
        expect(await a.page.evaluate((r: string) => document.querySelector(`${r} .mock-skip`)!.getBoundingClientRect().width, q)).toBeGreaterThan(40);
      } finally { await a.ctx.close(); }
    }
  });
});

describe.skipIf(!canRun)("5. say-once", () => {
  it("390: a drawn record's caption is shown once (the title row) and kept for a screen reader and the ask script; Skip mock lands on after-<id>", async () => {
    const a = await open("doctopus-research.md", 390);
    try {
      const g = await a.page.evaluate(() => {
        const out: Record<string, unknown> = {};
        for (const id of ["d-context", "f-ask", "s-ask", "m-ask"]) {
          const r = document.querySelector(`[data-record-id="${id}"]`)!;
          const fc = r.querySelector(":scope > .rbody > figure > figcaption") as HTMLElement;
          const title = (r.querySelector(":scope > summary .rtitle") as HTMLElement).innerText.trim();
          const cs = getComputedStyle(fc), b = fc.getBoundingClientRect();
          out[id] = { same: fc.textContent!.trim() === title, seen: b.width > 2 && b.height > 2, display: cs.display, hidden: fc.closest("[aria-hidden=true]") !== null };
        }
        // The ask script's text for a diagram: the figcaption right under figure.diagram (ask-client.ts domainNodes).
        out.ask = (document.querySelector('[data-record-id="d-context"] > .rbody > figure.diagram > figcaption') as HTMLElement | null)?.textContent ?? "";
        const live = document.querySelector('[data-record-id="m-ask"] .mock-live')!;
        out.live = { polite: live.getAttribute("aria-live"), seen: live.getBoundingClientRect().height > 2 };
        return out;
      });
      for (const id of ["d-context", "f-ask", "s-ask", "m-ask"]) expect(g[id]).toEqual({ same: true, seen: false, display: "block", hidden: false });
      expect(g.ask).toContain("Records feed lenses");
      expect(g.live).toEqual({ polite: "polite", seen: true }); // r3-polish 4: the step list folds, so the caption says the step

      await a.page.locator('[data-record-id="m-ask"] .mock-skip').focus();
      await a.page.keyboard.press("Enter");
      await a.page.waitForTimeout(150);
      expect(await a.page.evaluate(() => ({ hash: location.hash, target: document.querySelector(":target")?.tagName }))).toEqual({ hash: "#after-m-ask", target: "FIGCAPTION" });
    } finally { await a.ctx.close(); }
  });
});

describe.skipIf(!canRun)("6. schema-390", () => {
  const P = '.sch >.sch-p[data-state="changes"][data-view="tables"]';
  it("390: Changes folds the Change column into the first cell, one line names the unchanged table and links to After; the ERD keeps it", async () => {
    const a = await open("schema-refunds.md", 390);
    try {
      const g = await a.page.evaluate((q: string) => {
        const p = document.querySelector(q)!;
        const vis = (e: Element | null) => !!e && getComputedStyle(e).display !== "none";
        const total = [...p.querySelectorAll("tr")].find((tr) => tr.textContent!.includes("total"))!;
        return {
          head: [...p.querySelectorAll("th")].filter(vis).map((t) => t.textContent),
          first: (total.querySelector("td.sch-n") as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
          rule: getComputedStyle(total.querySelector("td.sch-n")!).borderLeftWidth,
          tables: [...p.querySelectorAll(".sch-t caption .sch-tn")].map((c) => c.textContent),
          same: p.querySelector(".sch-same")?.textContent,
          erd: [...document.querySelectorAll('.sch-p[data-state="changes"][data-view="erd"] .sch-box')].map((b) => (b as HTMLElement).dataset.t),
        };
      }, P);
      expect(g.head).not.toContain("Change");
      expect(g.first).toBe("~ total, changed");
      expect(g.rule).toBe("3px");
      expect(g.tables).not.toContain("customers");
      expect(g.same).toBe("1 table unchanged: customers");
      expect(g.erd).toContain("customers");
      await a.page.locator(`${P} .sch-to`).click();
      expect(await a.page.evaluate(() => [document.querySelector(".sch")!.getAttribute("data-state"), document.querySelector('.sch-b[data-set="state:after"]')!.getAttribute("aria-pressed")])).toEqual(["after", "true"]);
    } finally { await a.ctx.close(); }
  });

  it("1440: the Change column stays a column", async () => {
    const a = await open("schema-refunds.md", 1440);
    try {
      const head = await a.page.evaluate((q: string) => [...document.querySelector(q)!.querySelectorAll("th")].filter((t) => getComputedStyle(t).display !== "none").map((t) => t.textContent), P);
      expect(head).toContain("Change");
      expect(await a.page.evaluate((q: string) => [...document.querySelector(q)!.querySelectorAll(".sch-mi")].every((m) => getComputedStyle(m).display === "none"), P)).toBe(true);
    } finally { await a.ctx.close(); }
  });
});

describe.skipIf(!canRun)("7. sequence-zoom", () => {
  it("1440: hovering the sequence shows its zoom tools over no lane head", async () => {
    const a = await open("doctopus-research.md", 1440);
    try {
      const sel = '[data-record-id="s-ask"] .sq';
      await a.page.locator(`${sel} svg`).hover();
      await a.page.waitForTimeout(250);
      const g = await a.page.evaluate((q: string) => {
        const fl = document.querySelector(q)!;
        const tools = [...fl.querySelectorAll(".fl-tools button")].map((b) => b.getBoundingClientRect());
        const heads = [...fl.querySelectorAll(".sq-part")].map((p) => p.getBoundingClientRect());
        return { shown: getComputedStyle(fl.querySelector(".fl-tools")!).opacity, heads: heads.length, hit: tools.some((t) => heads.some((h) => t.left < h.right && t.right > h.left && t.top < h.bottom && t.bottom > h.top)) };
      }, sel);
      expect(g).toEqual({ shown: "1", heads: 4, hit: false });
    } finally { await a.ctx.close(); }
  });
});
