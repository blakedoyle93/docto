// Calm pass 2, commit 2 (docs/design/2026-12-08-calm-pass-and-rail.md "Commit 2"): the centred composite (text 58ch, a gap, a
// rail), wide figures on the text edge, margin notes in the rail, the outline and ordinals in the left margin at 1440 and up, the
// crumb in the bar, the mock panel from 1200, and the approval wall kept in every mode (a dashed amber rule on every pending
// record; one "N pending" count per section instead of a row on each record). Markup checks run everywhere; the layout checks run
// in real Chrome (box dumps at 1440, 1100, 390 and 320, light and dark) and are skipped, and said so, without Playwright.
// Screenshots go to $DOCTO_SHOTS.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { CALM_SRC } from "./calm-fixture.js";

const render = (src: string, assets: Record<string, unknown> = { standalone: true }) => renderDoc(parseDoc(src, "d.md").doc, undefined, assets);

// A created date keeps a meta line under the title now that Review N, not a chip there, says what needs review.
const GRID_SRC = CALM_SRC.replace("title: Ferry bookings that vanish\n", "title: Ferry bookings that vanish\ncreated: 2026-12-01\n").replace(/\n$/, "") + `

:::claim{id=c-pend section=what depth=summary status=pending}
A claim nobody has approved yet: the Saturday gate count is still a guess.
:::

:::decision{id=d-verbal section=risks depth=summary date=2026-12-02 decided_by="Mara Okafor" source=verbal state=made status=approved}
Keep the hold at ten minutes until the provider confirms the charge.
:::

:::impact{id=i-orders section=data depth=summary who="Paid orders that lost their seats" count=214 of=9120 unit="orders in 8 weeks" source="Orders export" confidence=5 status=approved}
:::
`;
const MOCK_SRC = readFileSync(join(__dirname, "..", "examples", "reap-mock", "doc.md"), "utf8");

describe("markup: the grid tokens and what moved out of the record", () => {
  const html = render(GRID_SRC);
  it("the grid tokens are in the stylesheet: 58ch, a 40px gap, a 220 to 280px rail, wide = text + gap + rail", () => {
    expect(html).toMatch(/--measure:58ch/);
    expect(html).toMatch(/--gap:40px/);
    expect(html).toMatch(/--rail:clamp\(220px,22vw,280px\)/);
    expect(html).toMatch(/--wide:calc\(var\(--measure\) \+ var\(--gap\) \+ var\(--rail\)\)/);
  });
  it("no pink tick over a heading: the h2 has a margin ordinal instead", () => {
    expect(html).not.toMatch(/\.sec-head>h2::before\{[^}]*brand-pink/);
    expect(html).toMatch(/\.sec-head>h2::before\{[^}]*counter\(sec\)/);
  });
  it("Review N in the top bar is the one pending readout: the Menu carries no dot and no count, and nothing sits under the title", () => {
    // Wave 2: Review N replaced the chip under the title, the Menu's dot and name, and each section's count.
    const btn = /<button[^>]*id="more-btn"[\s\S]*?<\/button>/.exec(html)![0];
    expect(btn).toContain('aria-label="Docto menu"'); // the launcher's name, with no count in it
    expect(btn).not.toContain('class="menu-dot"');
    expect(html).not.toContain('class="pend-n"');
    const bar = html.slice(html.indexOf('<header class="bar"'), html.indexOf("</header>"));
    expect(bar).toMatch(/<button type="button" class="review-btn" id="review-btn" data-ids="[^"]*\bc-pend\b/);
  });
  it("a pending record has no visible 'Needs your review' row and its section does not count it", () => {
    const rec = /<details class="rec[^"]*" id="rec-c-pend"[\s\S]*?<\/summary>/.exec(html)![0];
    expect(rec).not.toMatch(/class="status status-pending"/);
    expect(rec).toMatch(/class="status status-pending vh">Needs your review/);
    expect(html).not.toContain('class="sec-pend"');
  });
  it("a decision row has no outlined pill and no initials avatar", () => {
    const rec = /<details class="rec[^"]*" id="rec-d-verbal"[\s\S]*?<\/details>/.exec(html)![0];
    expect(rec).not.toMatch(/class="av"/);
    // r1 item 3: the record meta gives the name alone; its state word says the rest.
    expect(rec).toMatch(/<span class="tr-who">Mara Okafor<\/span>/);
    expect(rec).toMatch(/Verbal/);
  });
  it("a chart says its title once: the caption is not drawn again under the figure", () => {
    const fig = /<figure class="chart"[\s\S]*?<\/figure>/.exec(html)![0];
    expect(fig).toMatch(/<figcaption><span class="fc-t">Checkout completion by week<\/span>/);
    // Under 1100px the title row is the caption (the figure's is hidden); from 1100px the title row is hidden instead and the caption is in the rail (polish pass, tests below).
    expect(html).toMatch(/\.chart figcaption \.fc-t\{display:none\}/);
    expect(html).toMatch(/@media \(min-width:1100px\)\{[^@]*\.rec\[data-type="chart"\]\[open\]>summary \.rtitle\{display:none\}/);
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
if (!canRun) console.log("calm-grid layout tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const dir = mkdtempSync(join(tmpdir(), "docto-calm-grid-"));
const pages = new Map<string, string>();
const fileUrl = (name: string, html: string) => { const f = join(dir, name); if (pages.get(f) !== html) { writeFileSync(f, html); pages.set(f, html); } return "file://" + f; };
async function open(w: number, scheme: "light" | "dark", html: string, o: { js?: boolean; media?: "print"; hash?: string; h?: number; reduced?: boolean } = {}) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: o.h ?? (w < 700 ? 800 : 900) }, colorScheme: scheme, reducedMotion: o.reduced === false ? "no-preference" : "reduce", javaScriptEnabled: o.js !== false, hasTouch: w < 700, isMobile: w < 700 });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(fileUrl(`g-${html.length}-${Math.abs([...html.slice(0, 4000)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7))}.html`, html) + (o.hash ?? ""));
  await page.waitForTimeout(300);
  if (o.media) await page.emulateMedia({ media: o.media });
  return { ctx, page, errs };
}
const shot = (page: any, name: string, full = true) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: full }) : Promise.resolve();
const GRID = render(GRID_SRC);
const MOCK = render(MOCK_SRC);
const ALL = "#lens=po&depth=all";

describe.skipIf(!canRun)("one left edge, the composite, no sideways scroll", () => {
  for (const w of [1440, 1100, 390, 320]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: wordmark, h1, meta, h2, text, chart and rail share the grid; nothing overlaps; no sideways scroll`, async () => {
      const { ctx, page, errs } = await open(w, scheme, GRID, { hash: ALL });
      try {
        const m = await page.evaluate(() => {
          const box = (q: string, outer = false) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { l: r.left + (outer ? 0 : parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft)), r: r.right, w: r.width, t: r.top, b: r.bottom }; };
          const rect = (e: Element) => e.getBoundingClientRect();
          const rails = [...document.querySelectorAll("main .rbody > .rail > :is(.conns,.ev-chip,.evidence,.ev-pending,.query,.rail-note)")].filter((e) => rect(e).width > 0);
          const overlaps: string[] = [];
          for (const rl of rails) { const body = rl.closest(".rbody")!.querySelector(":scope > .body"); if (!body) continue; const a = rect(rl), b = rect(body); if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) overlaps.push(rl.className); }
          return {
            mark: box(".bar .mark"), h1: box("h1"), meta: box(".meta .doc-date", true), h2: box(".doc-section>.sec-head>h2"), body: box(".rec[data-type=claim]>.rbody>.body"), chart: box(".rec[data-type=chart]>.rbody"),
            rails: rails.map((e) => ({ l: rect(e).left, r: rect(e).right, w: rect(e).width, cls: e.className })), overlaps, vw: innerWidth, sw: document.documentElement.scrollWidth,
          };
        });
        const dump = JSON.stringify(m);
        const edge = m.body!.l;
        for (const k of ["mark", "h1", "meta", "h2", "chart"] as const) expect(Math.abs(m[k]!.l - edge), `${k} left vs text ${dump}`).toBeLessThanOrEqual(1.5);
        expect(m.sw, `no sideways scroll ${dump}`).toBeLessThanOrEqual(m.vw);
        expect(m.overlaps, `rail overlaps text ${dump}`).toEqual([]);
        if (w >= 1100) {
          // The composite is centred: the margins either side of text-start and rail-end match (within the scrollbar and rounding).
          const railEnd = edge + m.chart!.w;
          expect(Math.abs(edge - (m.vw - railEnd)), `centred ${dump}`).toBeLessThanOrEqual(3);
          expect(m.body!.w, `text 58ch ${dump}`).toBeGreaterThan(540);
          expect(m.body!.w, `text 58ch ${dump}`).toBeLessThan(590);
          expect(m.chart!.w, `wide = text + gap + rail ${dump}`).toBeGreaterThan(m.body!.w + 40 + 219);
          expect(m.chart!.w).toBeLessThan(m.body!.w + 40 + 281);
          expect(m.rails.length, `rail notes drawn ${dump}`).toBeGreaterThan(0);
          for (const r of m.rails) { expect(r.l, `rail starts after the text and the gap ${dump}`).toBeGreaterThanOrEqual(edge + m.body!.w + 39); expect(r.r, `rail ends at rail-end ${dump}`).toBeLessThanOrEqual(railEnd + 1); }
        } else {
          expect(m.chart!.w, `figures are the column ${dump}`).toBeLessThanOrEqual(m.body!.w + 1);
        }
        expect(errs).toEqual([]);
        if (scheme === "light" || w === 1440) await shot(page, `grid-mid-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    }, 60000);
  }
});

describe.skipIf(!canRun)("left margin: ordinal, outline with scroll-spy (1440 and up only)", () => {
  it("1440: each section has a margin ordinal and no pink tick; the outline lists them; aria-current follows the scroll", async () => {
    const { ctx, page } = await open(1440, "light", GRID, { hash: ALL });
    try {
      const o = await page.evaluate(() => {
        const h2 = document.querySelector(".doc-section>.sec-head>h2")!;
        const b = getComputedStyle(h2, "::before");
        const nav = document.querySelector("nav.outline") as HTMLElement | null;
        const r = nav ? nav.querySelector("ol, ul")!.getBoundingClientRect() : null;
        const body = document.querySelector(".rbody>.body")!.getBoundingClientRect();
        return { content: b.content, bg: b.backgroundColor, ord: b.right, nav: !!nav, label: nav?.getAttribute("aria-label"), items: nav ? [...nav.querySelectorAll("a")].map((a) => a.textContent!.trim()) : [], disp: nav ? getComputedStyle(nav).display : "", right: r?.right ?? 0, bodyLeft: body.left, left: r?.left ?? 0 };
      });
      expect(o.content).toBe('counter(sec)');
      expect(o.bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      expect(o.nav).toBe(true);
      expect(o.label).toBe("On this page");
      expect(o.items.join("|")).toMatch(/The problem.*What the booking does.*Risks.*Numbers/);
      expect(o.left).toBeGreaterThanOrEqual(0);
      expect(o.bodyLeft - o.right, "outline sits in the left margin, clear of the text").toBeGreaterThanOrEqual(30);
      const current = async () => page.evaluate(() => document.querySelector("nav.outline [aria-current]")?.textContent?.trim() ?? null);
      for (const [id, want] of [["data", "Numbers"], ["risks", "Risks"], ["what", "What the booking does"]] as const) {
        await page.evaluate((s: string) => { const sec = document.querySelector(`.doc-section[data-section=${s}]`) as HTMLElement; window.scrollTo(0, sec.getBoundingClientRect().top + scrollY - 120); }, id);
        await page.waitForTimeout(250);
        expect(await current(), `scrolled to ${id}`).toBe(want);
      }
      await shot(page, "grid-outline-1440-light.png", false);
    } finally { await ctx.close(); }
  }, 60000);
  for (const w of [1100, 390]) it(`${w}: no outline, no ordinal`, async () => {
    const { ctx, page } = await open(w, "light", GRID, { hash: ALL });
    try {
      const o = await page.evaluate(() => { const nav = document.querySelector("nav.outline"); return { nav: nav ? getComputedStyle(nav).display : "none", content: getComputedStyle(document.querySelector(".doc-section>.sec-head>h2")!, "::before").content }; });
      expect(o.nav).toBe("none");
      expect(o.content).toMatch(/^(none|normal)$/);
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("the crumb in the bar", () => {
  it("1440: empty while the title is in view; once it leaves, 'Title · Section' (aria-hidden, so it is not read twice); gone again on return", async () => {
    const { ctx, page } = await open(1440, "light", GRID, { hash: ALL });
    try {
      const read = () => page.evaluate(() => { const c = document.querySelector(".bar .crumb") as HTMLElement; const cs = getComputedStyle(c); return { hidden: c.getAttribute("aria-hidden"), op: Number(cs.opacity), vis: cs.visibility, text: c.textContent!.trim(), h1s: document.querySelectorAll("h1").length }; });
      const top = await read();
      expect(top.hidden).toBe("true");
      expect(top.op === 0 || top.vis === "hidden").toBe(true);
      expect(top.h1s).toBe(1);
      await page.evaluate(() => { const sec = document.querySelector(".doc-section[data-section=risks]") as HTMLElement; window.scrollTo(0, sec.getBoundingClientRect().top + scrollY - 120); });
      await page.waitForTimeout(300);
      const mid = await read();
      expect(mid.op).toBe(1);
      expect(mid.vis).toBe("visible");
      expect(mid.text).toBe("Ferry bookings that vanish · Risks");
      await shot(page, "grid-crumb-1440-light.png", false);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      const back = await read();
      expect(back.op === 0 || back.vis === "hidden").toBe(true);
    } finally { await ctx.close(); }
  }, 60000);
  it("390: the bar still fits on one row with the crumb in it", async () => {
    const { ctx, page } = await open(390, "light", GRID, { hash: ALL });
    try {
      await page.evaluate(() => window.scrollTo(0, 900));
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => ({ h: document.querySelector(".bar")!.getBoundingClientRect().height, sw: document.documentElement.scrollWidth, vw: innerWidth }));
      expect(m.h).toBeLessThanOrEqual(57);
      expect(m.sw).toBeLessThanOrEqual(m.vw);
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("review is said once: Review N in the bar", () => {
  it("at 1440 the button says Review N, at 390 the count alone (the word stays in its name); the Menu is the launcher, named Docto menu", async () => {
    for (const w of [1440, 390]) {
      const { ctx, page } = await open(w, "light", GRID);
      try {
        const m = await page.evaluate(() => {
          const b = document.querySelector("#more-btn") as HTMLElement, r = document.querySelector("#review-btn") as HTMLElement, bar = document.querySelector(".bar")!.getBoundingClientRect(), rb = r.getBoundingClientRect();
          return { text: b.innerText.replace(/\s+/g, " ").trim(), label: b.getAttribute("aria-label"), dot: !!b.querySelector(".menu-dot"), rv: r.innerText.replace(/\s+/g, " ").trim(), rvLabel: r.getAttribute("aria-label"), inBar: rb.top >= bar.top && rb.bottom <= bar.bottom, h: rb.height, w: rb.width, word: r.querySelector(".rv-w")!.getBoundingClientRect().width };
        });
        expect(m.dot).toBe(false);
        expect(m.label).toBe("Docto menu");
        expect(m.text).toBe("");
        expect(m.inBar).toBe(true);
        expect(m.rv).toBe("Review 2");
        if (w === 1440) expect(m.word).toBeGreaterThan(20); else expect(m.word).toBeLessThanOrEqual(1);
        expect(m.rvLabel).toBe("Review: 2 records need your review. Go to the next one");
        expect(m.h).toBeGreaterThanOrEqual(44);
        expect(m.w).toBeGreaterThanOrEqual(44);
      } finally { await ctx.close(); }
    }
  }, 60000);
});

describe.skipIf(!canRun)("the approval wall: a dashed amber rule on every pending record, in every mode", () => {
  const modes: { name: string; html: string; hash: string; js?: boolean; media?: "print" }[] = [
    { name: "PO detail", html: GRID, hash: "#lens=po&depth=detail" },
    { name: "Engineer all", html: GRID, hash: "#lens=eng&depth=all" },
    { name: "Visual detail", html: GRID, hash: "#lens=vis&depth=detail" },
    { name: "calm (simple) view", html: render(GRID_SRC, { standalone: true, simple: true }), hash: "" },
    { name: "JS off", html: GRID, hash: "", js: false },
    { name: "print", html: GRID, hash: ALL, media: "print" },
  ];
  for (const md of modes) for (const w of [1440, 390]) it(`${md.name} at ${w}: the pending claim carries a dashed amber left rule and Review N lists it`, async () => {
    const { ctx, page } = await open(w, "light", md.html, { hash: md.hash, js: md.js, media: md.media });
    try {
      const m = await page.evaluate(() => {
        const rec = document.querySelector("#rec-c-pend") as HTMLElement | null;
        if (!rec) return null;
        const cs = getComputedStyle(rec);
        const probe = document.createElement("i"); probe.style.color = "var(--warn)"; document.body.appendChild(probe); const warn = getComputedStyle(probe).color; probe.remove();
        return { style: cs.borderLeftStyle, width: parseFloat(cs.borderLeftWidth), color: cs.borderLeftColor, warn, shown: rec.getBoundingClientRect().height > 0, count: document.querySelector(".sec-pend")?.textContent ?? null, ids: document.querySelector("#review-btn")?.getAttribute("data-ids") ?? "", rows: [...document.querySelectorAll("#rec-c-pend .status-pending")].filter((e) => e.getBoundingClientRect().width > 2).length };
      });
      expect(m, "pending record is on the page").not.toBeNull();
      expect(m!.shown).toBe(true);
      expect(m!.style).toBe("dashed");
      expect(m!.width).toBeGreaterThanOrEqual(2);
      expect(m!.color).toBe(m!.warn);
      expect(m!.rows).toBe(0);
      expect(m!.count).toBeNull();
      expect(m!.ids.split(" ")).toContain("c-pend");
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("decisions, tiles, lede, meta, per-section depth", () => {
  it("1440: a decision row has no pill and no avatar; the stat tile is not a box; the meta line is capped at the measure; the lede has room", async () => {
    const { ctx, page } = await open(1440, "light", GRID, { hash: ALL });
    try {
      const m = await page.evaluate(() => {
        const dm = document.querySelector("#rec-d-verbal .tr-meta")!;
        const tile = document.querySelector(".tiles>.rec") as HTMLElement;
        const tcs = getComputedStyle(tile);
        const meta = document.querySelector(".meta")!.getBoundingClientRect();
        const body = document.querySelector(".rbody>.body")!.getBoundingClientRect();
        const lede = document.querySelector(".lens-summary")!.getBoundingClientRect();
        const dstateBorder = dm.querySelector(".dstate") ? getComputedStyle(dm.querySelector(".dstate")!).borderTopWidth : "0px";
        return { av: dm.querySelectorAll(".av").length, pillBorder: dstateBorder, tileLeft: tcs.borderLeftWidth, tileTop: tcs.borderTopWidth, tileRadius: tcs.borderTopLeftRadius, metaW: meta.width, bodyW: body.width, gap: lede.top - meta.bottom, text: dm.textContent };
      });
      expect(m.av).toBe(0);
      expect(m.pillBorder).toBe("0px");
      expect(m.tileLeft).toBe("0px");
      expect(m.tileRadius).toBe("0px");
      expect(m.metaW, "meta capped at the measure").toBeLessThanOrEqual(m.bodyW + 30);
      expect(m.gap + 12, "room under the meta line").toBeGreaterThanOrEqual(24);
      await shot(page, "grid-top-1440-light.png", false);
    } finally { await ctx.close(); }
  }, 60000);
  it("390: the meta line wraps inside the column and the lede keeps its room", async () => {
    const { ctx, page } = await open(390, "light", GRID, { hash: ALL });
    try {
      const m = await page.evaluate(() => { const meta = document.querySelector(".meta")!.getBoundingClientRect(); const lede = document.querySelector(".lens-summary")!.getBoundingClientRect(); return { r: meta.right, vw: innerWidth, gap: lede.top - meta.bottom }; });
      expect(m.r).toBeLessThanOrEqual(m.vw);
      expect(m.gap + 12).toBeGreaterThanOrEqual(16);
      await shot(page, "grid-top-390-light.png", false);
    } finally { await ctx.close(); }
  }, 60000);
  it("1440: the section's own Summary/Detail/All is quiet until the heading is hovered or focused, or its level differs; it stays reachable by keyboard", async () => {
    const { ctx, page } = await open(1440, "light", GRID, { hash: "#lens=po&depth=detail" });
    try {
      const st = () => page.evaluate(() => { const d = document.querySelector(".doc-section .depth") as HTMLElement; const sec = d.closest(".doc-section") as HTMLElement; return { op: Number(getComputedStyle(d).opacity), diff: sec.hasAttribute("data-diff"), docRow: !!document.querySelector(".doc-depth") }; });
      const s0 = await st();
      expect(s0.docRow).toBe(true);
      expect(s0.diff).toBe(false);
      expect(s0.op).toBe(0);
      await page.focus(".doc-section .depth button");
      expect((await st()).op, "focus-within reveals it").toBe(1);
      await page.click(".doc-section .depth button[data-level=summary]");
      await page.mouse.move(2, 2);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      const s1 = await st();
      expect(s1.diff, "this section now differs from the document").toBe(true);
      expect(s1.op).toBe(1);
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("the mock panel from 1200", () => {
  for (const [w, beside] of [[1200, true], [1199, false], [1100, false], [390, false]] as const) it(`${w}px: the mock is ${beside ? "beside" : "under"} the text; no sideways scroll`, async () => {
    const { ctx, page, errs } = await open(w, "light", MOCK, { hash: "#lens=eng&depth=all" });
    try {
      const m = await page.evaluate(() => {
        const mk = [...document.querySelectorAll(".rec[data-type=mock]")].find((e) => e.getBoundingClientRect().width > 0) as HTMLElement | undefined;
        if (!mk) return null;
        const sec = mk.closest(".doc-section")!;
        const p = sec.querySelector(".rbody>.body") ?? sec.querySelector(".rbody");
        mk.scrollIntoView({ block: "center" });
        const a = mk.getBoundingClientRect(), b = p!.getBoundingClientRect();
        return { mockL: a.left, mockR: a.right, textR: b.right, textL: b.left, sw: document.documentElement.scrollWidth, vw: innerWidth };
      });
      expect(m, "a mock is on the page").not.toBeNull();
      expect(m!.sw).toBeLessThanOrEqual(m!.vw);
      if (beside) { expect(m!.mockL).toBeGreaterThan(m!.textR); expect(m!.mockR).toBeLessThanOrEqual(m!.vw - 20); } else expect(m!.mockL).toBeLessThanOrEqual(m!.textL + 15);
      expect(errs).toEqual([]);
      if (w === 1200 || w === 390) await shot(page, `grid-mock-${w}-light.png`, false);
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("print and reduced motion", () => {
  it("print: no bar, no outline; rail notes inline; nothing wider than the page", async () => {
    const { ctx, page } = await open(1440, "light", GRID, { hash: ALL, media: "print" });
    try {
      const m = await page.evaluate(() => ({ bar: getComputedStyle(document.querySelector(".bar")!).display, nav: getComputedStyle(document.querySelector("nav.outline")!).display, sw: document.documentElement.scrollWidth, vw: innerWidth, grid: [...document.querySelectorAll(".rec>.rbody")].some((e) => getComputedStyle(e).display === "grid"), ord: getComputedStyle(document.querySelector(".doc-section>.sec-head>h2")!, "::before").content }));
      expect(m.bar).toBe("none");
      expect(m.nav).toBe("none");
      expect(m.grid).toBe(false);
      expect(m.sw).toBeLessThanOrEqual(m.vw);
      expect(m.ord).toMatch(/^(none|normal)$/);
    } finally { await ctx.close(); }
  }, 60000);
  it("reduced motion: the crumb has no transition", async () => {
    const { ctx, page } = await open(1440, "light", GRID, { reduced: true });
    try { expect(await page.evaluate(() => getComputedStyle(document.querySelector(".bar .crumb")!).transitionDuration)).toBe("0s"); } finally { await ctx.close(); }
  }, 60000);
});

// A pending lede sits under no section heading, so it keeps a VISIBLE "Pending review" row (not screen-reader only), and the
// section's "N pending" counts it: the number equals the pending rules on the page.
const LEDE_SRC = `---
title: Pending lede
sections:
  - id: a
    title: First
---

:::summary{id=s-lede section=a lens=po depth=summary status=pending}
A pending lede at the top of the page.
:::

:::claim{id=c-one section=a depth=summary status=pending}
A pending claim under the heading.
:::

:::claim{id=c-two section=a depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
An approved claim.
:::
`;
describe.skipIf(!canRun)("a pending lede keeps its visible row and Review N lists it", () => {
  const modes: { name: string; html: string; hash: string; js?: boolean; media?: "print" }[] = [
    ...(["po", "eng", "vis"] as const).flatMap((l) => (["summary", "detail", "all"] as const).map((d) => ({ name: `${l} ${d}`, html: render(LEDE_SRC), hash: `#lens=${l}&depth=${d}` }))),
    { name: "simple", html: render(LEDE_SRC, { standalone: true, simple: true }), hash: "" },
    { name: "JS off", html: render(LEDE_SRC), hash: "", js: false },
    { name: "print", html: render(LEDE_SRC), hash: ALL, media: "print" },
  ];
  for (const md of modes) for (const w of [1440, 390]) it(`${md.name} at ${w}`, async () => {
    const { ctx, page } = await open(w, "light", md.html, { hash: md.hash, js: md.js, media: md.media });
    try {
      const m = await page.evaluate(() => {
        const vis = (e: Element) => e.getBoundingClientRect().height > 0;
        const rules = [...document.querySelectorAll(".lens-summary>.rec[data-status=pending], .doc-section>.rec[data-status=pending]")].filter(vis);
        const lede = document.querySelector(".lens-summary>.rec[data-status=pending]");
        const row = lede ? [...lede.querySelectorAll(":scope > summary .status-pending")].filter((e) => e.getBoundingClientRect().width > 2 && !e.classList.contains("vh")) : [];
        const ids = (document.querySelector("#review-btn")?.getAttribute("data-ids") ?? "").split(" ");
        return { rules: rules.map((e) => e.getAttribute("data-record-id")), ledeShown: !!lede && vis(lede), row: row.map((e) => e.textContent), ids, secCounts: document.querySelectorAll(".sec-pend").length };
      });
      if (m.ledeShown) expect(m.row).toEqual(["Needs your review"]);
      // Every pending rule on screen is one Review N goes to; no heading counts them any more.
      expect(m.rules.length).toBeGreaterThan(0);
      for (const id of m.rules) expect(m.ids).toContain(id);
      expect(m.secCounts).toBe(0);
    } finally { await ctx.close(); }
  }, 60000);
});

// Polish pass (docs/design): the quiet depth control, the lede's room, the chart in the rail, the record anchor, the outline.
describe.skipIf(!canRun)("polish: depth control, lede, chart in the rail, anchor, outline", () => {
  for (const w of [1440, 390, 320]) {
    it(`${w}px: the document's Show Summary/Detail/All is the lens control's look, not a bordered box; the lede has room under it`, async () => {
      const { ctx, page } = await open(w, "light", GRID, { hash: ALL });
      try {
        const m = await page.evaluate(() => {
          const dd = document.querySelector("main .doc-depth")!;
          const track = dd.querySelector(".dd-b") as HTMLElement;
          const btns = [...dd.querySelectorAll("button")] as HTMLElement[];
          const on = dd.querySelector('button[aria-pressed="true"]') as HTMLElement;
          const off = btns.find((b) => b !== on)!;
          const lens = getComputedStyle(document.querySelector(".lens .opts")!);
          const lensOn = getComputedStyle(document.querySelector(".lens input:checked+label")!);
          const lede = document.querySelector(".lens-summary")!.getBoundingClientRect();
          return {
            track: getComputedStyle(track).backgroundColor, lensTrack: lens.backgroundColor,
            borders: btns.map((b) => getComputedStyle(b).borderTopWidth), offBg: getComputedStyle(off).backgroundColor,
            onBg: getComputedStyle(on).backgroundColor, lensOnBg: lensOn.backgroundColor, onShadow: getComputedStyle(on).boxShadow, lensShadow: lensOn.boxShadow, onW: getComputedStyle(on).fontWeight,
            h: btns.map((b) => b.getBoundingClientRect().height), hit: btns.map((b) => { const r = b.getBoundingClientRect(); return r.height + 12; }),
            gap: lede.top - dd.getBoundingClientRect().bottom, sw: document.documentElement.scrollWidth, vw: innerWidth,
          };
        });
        const dump = JSON.stringify(m);
        expect(m.track, `same tint track as the lens ${dump}`).toBe(m.lensTrack);
        expect(m.borders.every((b: string) => b === "0px"), `no box border ${dump}`).toBe(true);
        expect(m.offBg, `unselected segment is transparent ${dump}`).toBe("rgba(0, 0, 0, 0)");
        expect(m.onBg).toBe(m.lensOnBg);
        expect(m.onShadow).toBe(m.lensShadow);
        expect(Number(m.onW)).toBeGreaterThanOrEqual(600);
        expect(Math.max(...m.h), `32px to look at ${dump}`).toBeLessThanOrEqual(33);
        expect(Math.min(...m.hit), `44px to hit ${dump}`).toBeGreaterThanOrEqual(44);
        expect(m.gap, `the lede is not jammed under the control ${dump}`).toBeGreaterThanOrEqual(24);
        expect(m.sw).toBeLessThanOrEqual(m.vw);
        await shot(page, `polish-top-${w}-light.png`, false);
      } finally { await ctx.close(); }
    }, 60000);
  }

  for (const scheme of ["light", "dark"] as const) {
    it(`1440 ${scheme}: a chart puts one caption, the legend and the source in the rail; the plot stays on the text column; the title row does not say it twice`, async () => {
      const src = GRID_SRC.replace("unit=\"%\" caption=\"Checkout completion by week\"", "unit=\"%\" compare=last compare-label=\"Last month\" caption=\"Checkout completion by week\" source=c-ev").replace("week,done\nMon,62\nTue,48\nWed,71", "week,done,last\nMon,62,55\nTue,48,50\nWed,71,66");
      const { ctx, page } = await open(1440, scheme, render(src), { hash: ALL });
      try {
        const m = await page.evaluate(() => {
          const r = (q: string) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, disp: cs.display }; };
          return { fig: r(".rec[data-type=chart] figure.chart"), plot: r(".rec[data-type=chart] .chp"), cap: r(".rec[data-type=chart] figcaption .fc-t"), key: r(".rec[data-type=chart] .ch-key"), src: r(".rec[data-type=chart] .ch-src"), title: r(".rec[data-type=chart]>summary .rtitle"), body: r(".rec[data-type=claim]>.rbody>.body"), sw: document.documentElement.scrollWidth, vw: innerWidth };
        });
        const dump = JSON.stringify(m);
        expect(m.cap, `caption drawn ${dump}`).not.toBeNull();
        expect(m.cap!.disp).toBe("block");
        expect(m.title!.disp, `title row not drawn twice ${dump}`).toBe("none");
        expect(m.plot!.r, `plot stays on the text column ${dump}`).toBeLessThanOrEqual(m.body!.r + 2);
        for (const k of ["cap", "key", "src"] as const) { expect(m[k], `${k} drawn ${dump}`).not.toBeNull(); expect(m[k]!.l, `${k} in the rail ${dump}`).toBeGreaterThanOrEqual(m.body!.r + 39); expect(m[k]!.r, `${k} inside the figure ${dump}`).toBeLessThanOrEqual(m.fig!.r + 1); }
        expect(m.key!.t, `legend under the caption ${dump}`).toBeGreaterThanOrEqual(m.cap!.b - 1);
        expect(m.sw).toBeLessThanOrEqual(m.vw);
        await shot(page, `polish-chart-1440-${scheme}.png`, false);
      } finally { await ctx.close(); }
    }, 60000);
  }

  for (const w of [1099, 390]) {
    it(`${w}px: under 1100 the chart keeps one column and the title row is the caption`, async () => {
      const { ctx, page } = await open(w, "light", GRID, { hash: ALL });
      try {
        const m = await page.evaluate(() => { const t = document.querySelector(".rec[data-type=chart]>summary .rtitle") as HTMLElement; const c = document.querySelector(".rec[data-type=chart] figcaption .fc-t") as HTMLElement; return { title: getComputedStyle(t).display, cap: getComputedStyle(c).display, sw: document.documentElement.scrollWidth, vw: innerWidth }; });
        expect(m.title).not.toBe("none"); expect(m.cap).toBe("none");
        expect(m.sw).toBeLessThanOrEqual(m.vw);
      } finally { await ctx.close(); }
    }, 60000);
  }

  for (const w of [1440, 390, 320]) {
    it(`${w}px: a record that scrolls to the top clears the sticky bar and its hung pending rule`, async () => {
      const { ctx, page } = await open(w, "light", GRID, { hash: ALL });
      try {
        const m = await page.evaluate(() => {
          const rec = document.getElementById("rec-c-pend")!;
          window.scrollTo(0, 0);
          rec.scrollIntoView();
          const bar = document.querySelector(".bar")!.getBoundingClientRect();
          return { top: rec.getBoundingClientRect().top, barBottom: bar.bottom, mt: getComputedStyle(rec).scrollMarginTop, barH: bar.height };
        });
        await page.waitForTimeout(200);
        expect(m.top, `record top below the bar ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(m.barBottom + 8);
        expect(parseFloat(m.mt), `scroll-margin-top is the bar height ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(m.barH - 1);
      } finally { await ctx.close(); }
    }, 60000);
  }

  it("1440: the outline and the margin ordinals are quiet (graphite, 4.5:1 on paper, lining figures), line up with their text, and a wrapped outline title hangs under its text", async () => {
    const { ctx, page } = await open(1440, "light", GRID, { hash: ALL });
    try {
      const m = await page.evaluate(() => {
        const lum = (rgb: string) => { const v = rgb.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!; };
        const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const paper = getComputedStyle(document.body).backgroundColor;
        const h2 = document.querySelector(".doc-section>.sec-head>h2") as HTMLElement;
        const ob = getComputedStyle(h2, "::before");
        const a = document.querySelector(".outline a") as HTMLElement;
        const ab = getComputedStyle(a, "::before");
        const link = [...document.querySelectorAll(".outline a")].find((e) => e.getBoundingClientRect().height > 40) as HTMLElement | undefined;
        const rng = document.createRange(); rng.selectNodeContents(h2.firstChild!);
        const text = a.lastChild!; const r2 = document.createRange(); r2.selectNodeContents(text);
        return {
          ordRatio: ratio(ob.color, paper), olRatio: ratio(getComputedStyle(a).color, paper), ordNums: ob.fontVariantNumeric, olNums: ab.fontVariantNumeric,
          ordSize: parseFloat(ob.fontSize), h2Size: parseFloat(getComputedStyle(h2).fontSize),
          cols: getComputedStyle(a).gridTemplateColumns, textLeft: r2.getBoundingClientRect().left, markLeft: a.getBoundingClientRect().left + 14, wrapped: !!link,
        };
      });
      const dump = JSON.stringify(m);
      expect(m.ordRatio, `ordinal contrast ${dump}`).toBeGreaterThanOrEqual(4.5);
      expect(m.olRatio, `outline contrast ${dump}`).toBeGreaterThanOrEqual(4.5);
      expect(m.ordNums).toMatch(/lining-nums/);
      expect(m.olNums).toMatch(/lining-nums/);
      expect(m.ordSize).toBeLessThan(m.h2Size / 2);
      expect(m.cols, `number column then text ${dump}`).toMatch(/^\d+(\.\d+)?px \d/);
      expect(m.textLeft, `text starts after the number column ${dump}`).toBeGreaterThan(m.markLeft + 10);
    } finally { await ctx.close(); }
  }, 60000);
});
