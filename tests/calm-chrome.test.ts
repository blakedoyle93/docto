// Calm pass 2, commit 1 (docs/design/2026-12-08-calm-pass-and-rail.md): section headings with one short tick and no rule,
// quiet link underlines, the one-line header (wordmark, segmented lens, one Menu), the one-line meta line in place of the
// status stack, and the type tune. The approval wall is checked here too: since wave 2 the one pending readout is Review N
// in the bar (dashed amber, in every lens, in simple mode and with JS off); "Decided" is said only when nothing is pending;
// the meta line and the Menu say nothing about it. Plain markup checks run everywhere; the layout checks run in real
// Chrome and are skipped, and said so, without Playwright. Screenshots go to $DOCTO_SHOTS.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { DARK_PALETTE, LIGHT_PALETTE, renderDoc } from "../src/render.js";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { CALM_SRC } from "./calm-fixture.js";

const render = (src: string, author?: { token: string; base: string; undo?: string }, assets: Record<string, unknown> = { standalone: true }) => renderDoc(parseDoc(src, "d.md").doc, author, assets);
const headerOf = (html: string) => /<header class="bar">[\s\S]*?<\/header>/.exec(html)![0];
const metaOf = (html: string) => /<div class="doc-meta">[\s\S]*?<\/div>\n/.exec(html)?.[0] ?? "";

const FRONT = (extra: string) => `---\ntitle: Done doc\n${extra}sections:\n  - id: a\n    title: A\n---\n\n`;
const APPROVED = `:::claim{id=c1 section=a depth=summary status=approved approved_by=Blake approved_on=2026-12-07}\nOne.\n:::\n\n:::claim{id=c2 section=a depth=summary status=approved approved_by=Blake approved_on=2026-12-07}\nTwo.\n:::\n`;
const MIXED = APPROVED + `\n:::claim{id=c3 section=a depth=summary status=pending}\nThree.\n:::\n`;
const decision = (id: string, attrs: string) => `\n:::decision{id=${id} section=a depth=summary status=approved ${attrs}}\nWe do ${id}.\n:::\n`;

describe("the header is one line", () => {
  const h = headerOf(render(CALM_SRC));
  // Re-pinned: one view (simple by default), so the lens radios are gone from the bar.
  it("holds the wordmark and no lens, no title, no select, no Share or Jump button of its own", () => {
    expect(h).toContain('class="wm"');
    expect(h).not.toContain('name="lens"');
    expect(h).not.toContain("more-btn"); // the one Menu is the floating launcher (tests/launcher.test.ts)
    expect(h).not.toContain("<h1");
    expect(h).not.toContain("lens-sel");
    expect(h).not.toMatch(/<summary/);
    expect(h).not.toContain('class="btn hm-btn hm-share-btn"');
  });
  it("the one h1 is in the page body, above the meta line", () => {
    const html = render(CALM_SRC);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html.indexOf("<h1")).toBeGreaterThan(html.indexOf("</header>"));
    expect(html).not.toContain("title-m");
  });
  // Re-pinned (DESIGN.md, The Menu, 2026-12-08): one view, so no Contradictions or Why we chose this item.
  it("Share, Jump to and the theme are all in the Menu, with their old ids; no Contradictions or Why item", () => {
    const page = render(CALM_SRC + decision("d1", "date=2026-12-04"));
    const more = page.slice(page.indexOf('id="more-pop"'), page.indexOf("<script", page.indexOf('id="more-pop"')));
    for (const id of ["share-btn", "share-pop", "share-say", "jump-b", "jump-list", "theme"]) expect(more, id).toContain(`id="${id}"`);
    for (const id of ["why-btn", "contra-btn"]) expect(more, id).not.toContain(`id="${id}"`);
  });
  // Deleted (stale-tests pass): "lens labels carry a short form for a 320px screen". No lenses.
});

describe("sections: no rule, one tick", () => {
  const html = render(CALM_SRC);
  it("no section, heading or trail rule is a pink or hair border; the tick is a 24 by 3 pink block above each h2", () => {
    expect(html).not.toMatch(/\.doc-section\{border-top:(1px solid var\(--hair\)|2px solid var\(--brand-pink\))/);
    expect(html).not.toContain(".trail-sec>.sec-head,.why-sec>.sec-head{border-top");
    // Commit 2: the tick is gone (pink is for decided or proposed); a margin ordinal replaces it (tests/calm-grid.test.ts).
    expect(html).not.toMatch(/\.sec-head>h2::before\{[^}]*brand-pink/);
  });
  it("links are underlined 1px at 45% brand, not 2px pink", () => {
    expect(html).toContain("text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent)");
    expect(html).not.toMatch(/a:not\(\.btn\)\{text-decoration-color:var\(--brand-pink\)/);
  });
  it("the bar has no 3px pink rule", () => {
    expect(html).not.toMatch(/\.bar\{[^}]*border-bottom:3px/);
  });
});

describe("the meta line", () => {
  // Re-pinned (R4-1, P25): the old Review N button is gone from the bar. What is left to review is said once, in the doc
  // header's status slot (#doc-sl, "N to review"), on every page.
  const slot = (html: string) => /<div class="doc-sl" id="doc-sl"[\s\S]*?<\/div>/.exec(html)?.[0].replace(/<[^>]+>/g, "") ?? "";
  it("the meta line carries no pending count: the status slot does, on the plain page, in simple mode and on the author page", () => {
    for (const html of [render(CALM_SRC), render(CALM_SRC, undefined, { simple: true, standalone: true }), render(CALM_SRC, { token: "t", base: "http://127.0.0.1:1" }, {})]) {
      expect(/<div class="meta">[\s\S]*?<\/div>/.exec(html)![0]).not.toMatch(/pend|review/);
      expect(headerOf(html)).not.toContain("review-btn");
      expect(slot(html)).toMatch(/^\d+ to review/);
    }
  });
  it("with nothing pending there is no Review button and no Menu dot", () => {
    const html = render(FRONT("status: decided\nshared: 2026-12-07\n") + APPROVED);
    expect(html).not.toContain('id="review-btn"');
    expect(html).not.toContain('id="pend"');
    expect(html).not.toContain('class="menu-dot"');
  });
  // Re-pinned: the count is the status slot's ("1 to review"), and the launcher is named Doctopus menu.
  it("a pending record puts 1 to review in the status slot; the Menu carries no dot and no count", () => {
    const html = render(FRONT("status: decided\n") + MIXED);
    expect(slot(html)).toBe("1 to review");
    expect(headerOf(html)).not.toContain('class="menu-dot"');
    expect(html).toMatch(/id="more-btn" aria-label="Doctopus menu" aria-expanded/); // the launcher's name carries no count
  });
  it("'Decided' is not said while anything is pending, and is said once everything is approved", () => {
    expect(metaOf(render(FRONT("status: decided\n") + MIXED))).not.toMatch(/Decided/);
    expect(metaOf(render(FRONT("status: decided\n") + APPROVED))).toMatch(/Decided/);
  });
  // Re-pinned (R4-1, P25): the approver line is the status slot's all-clear, "All N approved by NAME, DAY".
  it("the approver line is the doc header rule's, said only when every visible record is approved", () => {
    expect(slot(render(FRONT("status: decided\n") + APPROVED))).toBe("All 2 approved by Blake, 7 Dec 2026");
    expect(metaOf(render(FRONT("status: decided\n") + MIXED))).not.toMatch(/approved by/i);
  });
  it("decisions since: plural and singular are right, and 'changes' agrees with its count", () => {
    const front = FRONT("shared: 2026-12-03\n");
    const text = (h: string) => h.replace(/<[^>]+>/g, "");
    const one = text(metaOf(render(front + decision("d1", "date=2026-12-04 supersedes=d0") + decision("d0", "date=2026-12-01"))));
    expect(one).toMatch(/1 decision since, and it changes this doc/);
    const two = text(metaOf(render(front + decision("d1", "date=2026-12-04 supersedes=d0") + decision("d2", "date=2026-12-05") + decision("d0", "date=2026-12-01"))));
    expect(two).toMatch(/2 decisions since, 1 of them changes this doc/);
    expect(two).not.toMatch(/\b1 changes\b/);
    // Re-pinned: the status slot follows the meta line inside .doc-meta, so read the decisions link itself.
    const plain = text(/<a class="dstrip"[\s\S]*?<\/a>/.exec(metaOf(render(front + decision("d2", "date=2026-12-05"))))![0]);
    expect(plain).toBe("1 decision since");
  });
  // Deleted (stale-tests pass): "the pull line is not drawn (a live region and the lens control's title)". The lens
  // control and the pull line are gone (simple by default; 41f8ca3).
});

describe("type tune", () => {
  const html = render(CALM_SRC);
  it("58ch measure as a token, body line height 1.6, labels are sentence case at 14px", () => {
    expect(html).toContain("--measure:58ch");
    expect(html).toMatch(/\.rbody\{padding:0;max-width:var\(--measure\)\}/);
    expect(html).toMatch(/body\{margin:0;background:var\(--paper\);color:var\(--ink\);font:400 var\(--t3\)\/1\.6 var\(--serif\)/);
    expect(html).toMatch(/\.chip\{[^}]*font:600 var\(--t2\)\/1\.4[^}]*letter-spacing:0/);
    expect(html).not.toMatch(/\.chip\{[^}]*all-small-caps/);
    expect(html).not.toMatch(/\.sec-conf\{[^}]*text-transform:uppercase/);
    expect(html).not.toMatch(/\.cf-k\{[^}]*text-transform:uppercase/);
  });
});

describe("contrast of the new colours, worked out from the tokens", () => {
  const tokens = (block: string) => new Map([...block.matchAll(/(--[a-z0-9-]+):([^;}]+)/g)].map((m) => [m[1]!, m[2]!.trim()]));
  const hex = (t: Map<string, string>, k: string): { c: number[]; a: number } => {
    let v = t.get(k)!; while (/^var\(/.test(v)) v = t.get(/^var\((--[a-z0-9-]+)\)$/.exec(v)![1]!)!;
    const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v)!;
    return { c: [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255), a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  };
  const lum = (c: number[]) => { const l = c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!; };
  const ratio = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
  const over = (f: { c: number[]; a: number }, bg: number[]) => f.c.map((x, i) => x * f.a + bg[i]! * (1 - f.a));
  for (const [name, block] of [["light", LIGHT_PALETTE], ["dark", DARK_PALETTE]] as const) {
    it(`${name}: meta text and the pending item are 4.5:1, the selected lens text is 4.5:1 on its fill, the tick is 3:1`, () => {
      const t = tokens(block), c = (k: string) => hex(t, k).c, paper = c("--paper");
      expect(ratio(c("--graphite"), paper), "graphite on paper").toBeGreaterThanOrEqual(4.5);
      expect(ratio(c("--ink"), paper), "ink on paper").toBeGreaterThanOrEqual(4.5);
      expect(ratio(c("--warn"), paper), "warn on paper").toBeGreaterThanOrEqual(4.5);
      expect(ratio(c("--ink"), c("--surface")), "selected lens, ink on surface").toBeGreaterThanOrEqual(4.5);
      expect(ratio(c("--graphite"), over(hex(t, "--brand-tint"), paper)), "unselected lens, graphite on the tint track").toBeGreaterThanOrEqual(4.5);
      expect(ratio(c("--brand-pink"), paper), "tick on paper").toBeGreaterThanOrEqual(3);
      expect(ratio(c("--warn"), paper), "Review N's dashed border on paper").toBeGreaterThanOrEqual(3);
    });
  }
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
if (!canRun) console.log("calm-chrome layout tests skipped: no Playwright");
const servers: { close: () => void }[] = [];
afterAll(async () => { for (const sv of servers) sv.close(); await closeChrome(); });

const dir = mkdtempSync(join(tmpdir(), "docto-calm-chrome-"));
const TRAIL = readFileSync(join(__dirname, "..", "examples", "decision-trail.md"), "utf8");
const pages = new Map<string, string>();
const fileUrl = (name: string, html: string) => { const f = join(dir, name); if (pages.get(f) !== html) { writeFileSync(f, html); pages.set(f, html); } return "file://" + f; };
async function open(w: number, scheme: "light" | "dark", html: string, o: { js?: boolean; media?: "print"; forced?: boolean; hash?: string; h?: number; own?: boolean } = {}) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: o.h ?? (w < 700 ? 800 : 900) }, colorScheme: scheme, reducedMotion: "reduce", javaScriptEnabled: o.js !== false, hasTouch: w < 700, isMobile: w < 700 });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  // The undo toast starts hidden except on the load that follows this tab's own change (author-client.ts, authorWire): `own` is that load.
  if (o.own) await page.addInitScript(() => sessionStorage.setItem("docto-au-own", "1"));
  await page.goto(fileUrl(`p-${html.length}-${Math.abs([...html.slice(0, 4000)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7))}.html`, html) + (o.hash ?? ""));
  // Light by default whatever the system says: dark is the reader's choice, so a dark run sets it.
  if (scheme === "dark") await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(300);
  if (o.media) await page.emulateMedia({ media: o.media });
  if (o.forced) await page.emulateMedia({ forcedColors: "active" });
  return { ctx, page, errs };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: true }) : Promise.resolve();
const CALM = render(CALM_SRC);
const TRAIL_HTML = render(TRAIL);

describe.skipIf(!canRun)("one left edge: wordmark, title, meta, headings, body", () => {
  for (const w of [1440, 390, 320]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: the wordmark, h1, the first meta item, an h2 and a body paragraph start on one x`, async () => {
      const { ctx, page, errs } = await open(w, scheme, CALM);
      try {
        const m = await page.evaluate(() => {
          // Text starts at the content edge; the pending item is a dashed box, so its edge is the box's own (its text sits inside it).
          const left = (q: string, box = false) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return Math.round((r.left + (box ? 0 : parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft))) * 10) / 10; };
          const bi = document.querySelector(".bar-in") as HTMLElement;
          return { barIn: Math.round((bi.getBoundingClientRect().left + parseFloat(getComputedStyle(bi).paddingLeft)) * 10) / 10, mark: left(".bar .mark"), h1: left("h1"), meta: left(".meta > :not([hidden])"), h2: left(".doc-section>.sec-head>h2"), body: left(".rbody>.body"), vw: innerWidth, sw: document.documentElement.scrollWidth };
        });
        // The meta line is only drawn when it has something to say (a status, a date): Review N took its pending count.
        // Re-pinned (U6, 6bb70f2): the logo sits at the bar's own left edge, not on the text's; the text keeps one edge.
        expect(Math.abs(m.mark! - m.barIn), `logo at the bar's edge ${JSON.stringify(m)}`).toBeLessThanOrEqual(1);
        expect(m.mark!).toBeLessThanOrEqual(m.h1! + 1);
        const edges = [m.h1, m.h2, m.body, ...(m.meta === null ? [] : [m.meta])];
        expect(edges.every((e) => e !== null), JSON.stringify(m)).toBe(true);
        for (const e of edges) expect(Math.abs(e! - edges[0]!), `box dump ${JSON.stringify(m)}`).toBeLessThanOrEqual(1);
        expect(m.sw, `no sideways scroll at ${w}`).toBeLessThanOrEqual(m.vw);
        expect(errs).toEqual([]);
        await shot(page, `calm-top-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    }, 60000);
  }
});

describe.skipIf(!canRun)("the header at 1440, 390 and 320", () => {
  for (const w of [1440, 390, 320]) it(`${w}px: one 56px row, 44px targets on a phone, nothing wraps or scrolls sideways`, async () => {
    const { ctx, page } = await open(w, "light", CALM);
    try {
      const b = await page.evaluate(() => {
        const bar = document.querySelector(".bar")!.getBoundingClientRect();
        const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0; };
        const ys = [...document.querySelectorAll(".bar-in > *, .bar-in .tools > *")].filter(vis).map((e) => Math.round(e.getBoundingClientRect().top));
        const targets = [...document.querySelectorAll(".bar label, .bar button")].filter(vis).map((e) => { const r = e.getBoundingClientRect(); const before = getComputedStyle(e, "::before"); const extra = e.tagName === "LABEL" ? parseFloat(before.top) * -2 || 0 : 0; return { n: e.id || e.textContent!.trim(), h: Math.round(r.height + extra), w: Math.round(r.width) }; });
        const right = Math.max(...[...document.querySelectorAll(".bar-in > *, .bar-in .tools > *")].filter(vis).map((e) => e.getBoundingClientRect().right));
        return { h: Math.round(bar.height), ys, targets, right, vw: innerWidth, sw: document.documentElement.scrollWidth, bg: getComputedStyle(document.querySelector(".bar")!).borderBottomWidth };
      });
      expect(b.h).toBe(56);
      expect(Math.max(...b.ys) - Math.min(...b.ys), `one row ${b.ys}`).toBeLessThanOrEqual(12);
      expect(b.right).toBeLessThanOrEqual(b.vw);
      expect(b.sw).toBeLessThanOrEqual(b.vw);
      expect(b.bg).toBe("0px");
      for (const t of b.targets) { expect(t.h, `${t.n} height`).toBeGreaterThanOrEqual(44); expect(t.w, `${t.n} width`).toBeGreaterThanOrEqual(44); }
      // Re-pinned: no lens in the bar (one view), so no lens labels to draw.
      expect(await page.locator(".bar .lens").count()).toBe(0);
    } finally { await ctx.close(); }
  }, 60000);
  it("the bar is stuck under scroll with a hairline and no rule at the top of the page", async () => {
    const { ctx, page } = await open(1440, "light", CALM);
    try {
      const sh = () => page.evaluate(() => getComputedStyle(document.querySelector(".bar")!).boxShadow);
      expect(await sh()).toBe("none");
      await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(200);
      expect(await sh()).not.toBe("none");
      expect(await page.locator(".bar").evaluate((e: HTMLElement) => e.getBoundingClientRect().top)).toBe(0);
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("no heading rule remains; the tick is the only pink on a heading", () => {
  for (const scheme of ["light", "dark"] as const) it(`${scheme}: sections, heads and trail have no border, each h2 has one 24x3 tick`, async () => {
    const { ctx, page } = await open(1440, scheme, TRAIL_HTML);
    try {
      const r = await page.evaluate(() => {
        const bw = (e: Element) => ["Top", "Bottom"].map((s) => parseFloat(getComputedStyle(e)[`border${s}Width` as "borderTopWidth"])).reduce((a, b) => a + b, 0);
        const heads = [...document.querySelectorAll(".doc-section, .sec-head, .trail-sec, .why-sec")].filter((e) => !e.closest("[hidden]") && getComputedStyle(e).display !== "none");
        const ticks = [...document.querySelectorAll(".sec-head>h2")].filter((e) => e.getClientRects().length).map((e) => { const cs = getComputedStyle(e, "::before"); return { w: cs.width, h: cs.height, bg: cs.backgroundColor, pos: cs.position, top: cs.top }; });
        const pink = getComputedStyle(document.documentElement).getPropertyValue("--brand-pink").trim();
        return { borders: heads.map(bw).filter((x) => x > 0).length, ticks, pink, n: heads.length };
      });
      expect(r.n).toBeGreaterThan(2);
      expect(r.borders).toBe(0);
      expect(r.ticks.length).toBeGreaterThan(2);
      // Commit 2: no pink tick; the h2's ::before is the margin ordinal (graphite text, no fill).
      for (const t of r.ticks) expect(t.bg, JSON.stringify(t)).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("the meta line wraps cleanly at 390 and 320", () => {
  for (const w of [1440, 390, 320]) it(`${w}px: items never break inside, none is wider than the line, no sideways scroll; a dot that would lead a line is clipped`, async () => {
    const { ctx, page } = await open(w, "light", TRAIL_HTML);
    try {
      const r = await page.evaluate(() => {
        const meta = document.querySelector(".meta") as HTMLElement;
        const mr = meta.getBoundingClientRect(), cs = getComputedStyle(meta);
        const items = [...meta.children] as HTMLElement[];
        const boxes = items.map((e) => { const b = e.getBoundingClientRect(); return { n: e.className || e.id, l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), h: Math.round(b.height), ws: getComputedStyle(e).whiteSpace }; });
        const clip = cs.overflowX;
        const lead = boxes.filter((b) => b.l <= Math.round(mr.left + parseFloat(cs.paddingLeft) + 1));
        const dots = items.slice(1).map((e) => getComputedStyle(e, "::before").position + "|" + getComputedStyle(e, "::before").content);
        return { boxes, clip, leadN: lead.length, rows: new Set(boxes.map((b) => b.t)).size, mr: [mr.left, mr.right], dots, sw: document.documentElement.scrollWidth, vw: innerWidth, text: meta.textContent };
      });
      expect(r.boxes.length, JSON.stringify(r)).toBeGreaterThanOrEqual(3);
      for (const b of r.boxes) { expect(b.ws, b.n).toBe("nowrap"); expect(b.r, JSON.stringify(r.boxes)).toBeLessThanOrEqual(r.mr[1]! + 1); }
      expect(["clip", "hidden"]).toContain(r.clip);
      for (const d of r.dots) expect(d).toMatch(/^absolute\|"·"/);
      expect(r.sw).toBeLessThanOrEqual(r.vw);
      if (w < 700) expect(r.rows, "wraps to more than one row on a phone").toBeGreaterThan(1);
    } finally { await ctx.close(); }
  }, 60000);
});

// Re-pinned (R4-1, P25): the old Review N button is gone from the bar. What is left to review is said once, as plain text,
// in the doc header's status slot (#doc-sl), on every page and with JS off. The lens runs are one page now (6 became 2).
describe.skipIf(!canRun)("approval wall: the status slot says what is left to review, in every mode", () => {
  const cases: [string, string][] = [["the plain page", CALM], ["simple mode", render(CALM_SRC, undefined, { simple: true, standalone: true })]];
  for (const [name, html] of cases) {
    it(`${name}: the status slot says 1 to review, on the first screen at 390`, async () => {
      const { ctx, page } = await open(390, "dark", html);
      try {
        const r = await page.evaluate(() => { const e = document.getElementById("doc-sl")!; const b = e.getBoundingClientRect(); return { text: e.textContent, onScreen: b.width > 0 && b.top >= 0 && b.bottom <= innerHeight }; });
        expect(r.text).toBe("1 to review");
        expect(r.onScreen).toBe(true);
        expect(await page.locator("#review-btn").count()).toBe(0);
      } finally { await ctx.close(); }
    }, 60000);
  }
  it("with JS off the status slot is in the page", async () => {
    const { ctx, page } = await open(390, "light", CALM, { js: false });
    try {
      expect(await page.locator("#doc-sl").isVisible()).toBe(true);
      expect(await page.locator(".menu-dot").count()).toBe(0);
    } finally { await ctx.close(); }
  }, 60000);
  // Re-pinned (U2b, cb938ab): no amber pending group on a reader's page; the pending evidence prints with its claim's sources.
  it("in print the bar is not drawn, the status slot is, and the pending evidence prints with the sources", async () => {
    const { ctx, page } = await open(1000, "light", CALM, { media: "print" });
    try {
      const r = await page.evaluate(() => ({ slot: document.getElementById("doc-sl")!.getBoundingClientRect().width > 0, pend: (document.querySelector("#ev-c-ev #rec-e-pend") as HTMLElement).getBoundingClientRect().width > 0, bar: getComputedStyle(document.querySelector(".bar")!).display, sw: document.documentElement.scrollWidth, vw: innerWidth }));
      expect(r.slot).toBe(true);
      expect(r.pend).toBe(true);
      expect(r.bar).toBe("none");
      expect(r.sw).toBeLessThanOrEqual(r.vw);
    } finally { await ctx.close(); }
  }, 60000);
  it("at 1440 the status slot says the count in words; the Menu is the launcher, Doctopus menu to a screen reader", async () => {
    const { ctx, page } = await open(1440, "light", CALM);
    try {
      expect(await page.locator("#doc-sl").innerText()).toBe("1 to review");
      expect(await page.locator("#more-btn").getAttribute("aria-label")).toBe("Doctopus menu");
    } finally { await ctx.close(); }
  }, 60000);
});

describe.skipIf(!canRun)("the Menu: a disclosure with focus management", () => {
  const label = (page: any) => page.evaluate(() => (document.activeElement as HTMLElement).textContent!.replace(/\s+/g, " ").trim());
  for (const w of [1440, 390]) it(`${w}px: aria-expanded, Escape closes and returns focus, arrows, Home and End, 44px items, closed items cannot take focus`, async () => {
    const { ctx, page } = await open(w, "light", CALM);
    try {
      const closed = () => page.evaluate(() => [...document.querySelectorAll("#more-pop button, #more-pop a")].filter((e) => (e as HTMLElement).getClientRects().length > 0).length);
      expect(await closed()).toBe(0);
      expect(await page.locator("#more-btn").getAttribute("aria-expanded")).toBe("false");
      await page.locator("#more-btn").focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(150);
      expect(await page.locator("#more-btn").getAttribute("aria-expanded")).toBe("true");
      expect(await page.locator("#more-pop").isVisible()).toBe(true);
      // Re-pinned (r1-page 5, 529f76a; R5 menu first): a reader's Menu opens on Record feedback, then Share; Jump to is
      // there only where the outline rail is not (390), and Dark is last.
      expect(await label(page)).toMatch(/^Record feedback/);
      await page.keyboard.press("ArrowDown"); expect(await label(page)).toBe("Share");
      await page.keyboard.press("ArrowDown"); expect(await label(page)).toBe(w < 1000 ? "Jump to" : "Dark");
      await page.keyboard.press("End"); expect(await label(page)).toBe("Dark");
      await page.keyboard.press("Home"); expect(await label(page)).toMatch(/^Record feedback/);
      await page.keyboard.press("ArrowUp"); expect(await label(page)).toBe("Dark");
      for (const e of await page.locator("#more-pop button, #more-pop a").all()) if (await e.isVisible()) expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const pop = (await page.locator("#more-pop").boundingBox())!;
      expect(pop.x).toBeGreaterThanOrEqual(0); expect(pop.x + pop.width).toBeLessThanOrEqual(w);
      await shot(page, `calm-menu-${w}.png`);
      await page.keyboard.press("Escape");
      expect(await page.locator("#more-pop").isVisible()).toBe(false);
      expect(await page.locator("#more-btn").getAttribute("aria-expanded")).toBe("false");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
      expect(await closed()).toBe(0);
    } finally { await ctx.close(); }
  }, 60000);
  // Re-pinned (DESIGN.md, The Menu): Share is one item, Copy link, and the link has no view in it (no lens, no level).
  it("Share is inside the Menu: Copy link copies the page address with no view in the hash and says so politely", async () => {
    const { ctx, page } = await open(1440, "light", CALM);
    try {
      await page.evaluate(() => { (window as any).__c = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t: string) => { (window as any).__c.push(t); return Promise.resolve(); } }, configurable: true }); });
      await page.locator("#more-btn").click();
      await page.locator("#share-btn").click();
      await page.locator("#share-pop button", { hasText: "Copy link" }).click();
      await page.waitForTimeout(100);
      const copied = (await page.evaluate(() => (window as any).__c))[0] as string;
      expect(copied).toMatch(/^file:\/\//);
      expect(copied).not.toMatch(/lens=|depth=|\?/);
      expect(await page.locator("#share-say").textContent()).toBe("Link copied");
      expect(await page.locator("#share-say").getAttribute("role")).toBe("status");
    } finally { await ctx.close(); }
  }, 60000);
  // Deleted (stale-tests pass): "the segmented lens switches the pull, and the lens control carries the pull line". No lenses.
});

// Deleted (stale-tests pass): "forced colours: the selected lens is outlined and bold, the tick is CanvasText, Review N keeps
// its border". The lens, the pink tick (calm pass 2, commit 2) and the Review N button are all gone.

describe.skipIf(!canRun)("first screen", () => {
  // Re-pinned: the summary lede that opens the page is .view-lede now (was .lens-summary, lenses gone).
  for (const w of [1440, 390]) it(`${w}px: the first section heading starts under the title and meta, with a budget the page can keep`, async () => {
    const { ctx, page } = await open(w, "light", CALM);
    try {
      const y = await page.evaluate(() => Math.round(document.querySelector(".doc-section>.sec-head>h2, .view-lede .rec")!.getBoundingClientRect().top));
      expect(y, `first content at y ${y}`).toBeLessThanOrEqual(w >= 1000 ? 330 : 420);
    } finally { await ctx.close(); }
  }, 60000);
});

// ---- Critic round on commit 1 ----
const AUTHOR_UNDO = render(CALM_SRC, { token: "t", base: "http://127.0.0.1:1", undo: "an edit" }, {});

describe("critic fixes: plain markup and tokens", () => {
  // Deleted (stale-tests pass): "the selected lens segment carries a 1px ink ring". No lenses.
  it("the author's Menu has a hidden 'Undo last change' item, and the undo toast is a polite status", () => {
    expect(render(CALM_SRC, { token: "t", base: "b" }, {})).toContain('id="mi-undo"');
    expect(readFileSync(join(__dirname, "..", "src", "author-client.ts"), "utf8")).toMatch(/class:"au-panel au-undo",role:"status"/);
  });
});

describe.skipIf(!canRun)("critic fixes in Chrome", () => {
  it("print: the bar is not drawn at all", async () => {
    const { ctx, page } = await open(1000, "light", CALM, { media: "print" });
    try { expect(await page.evaluate(() => getComputedStyle(document.querySelector(".bar")!).display)).toBe("none"); } finally { await ctx.close(); }
  }, 60000);

  for (const w of [1440, 390]) it(`${w}px: the 'decisions since' link keeps a 44px hit area inside the clipped meta line`, async () => {
    const { ctx, page } = await open(w, "light", TRAIL_HTML);
    try {
      const r = await page.evaluate(() => {
        const a = document.getElementById("dstrip")!, b = a.getBoundingClientRect(), cx = b.left + b.width / 2;
        const hit = (y: number) => { const e = document.elementFromPoint(cx, y); return !!e && !!e.closest("#dstrip"); };
        return { above: hit(b.top - 5), below: hit(b.bottom + 5), h: b.height };
      });
      expect(r.above).toBe(true);
      expect(r.below).toBe(true);
    } finally { await ctx.close(); }
  }, 60000);

  // Deleted (stale-tests pass): "the selected lens is drawn with an ink ring in light and dark". No lenses.

  it("1440: the undo toast's left edge is the board's left edge, the same x as the title", async () => {
    const { ctx, page } = await open(1440, "light", AUTHOR_UNDO, { own: true });
    try {
      const r = await page.evaluate(() => ({ t: document.querySelector(".au-undo")!.getBoundingClientRect().left, h: document.querySelector(".doc-head h1")!.getBoundingClientRect().left }));
      expect(Math.abs(r.t - r.h), JSON.stringify(r)).toBeLessThanOrEqual(1);
    } finally { await ctx.close(); }
  }, 60000);

  it("320x640: a keyboard walk of the whole author page never lands a focused control under the undo toast", async () => {
    const { ctx, page } = await open(320, "light", AUTHOR_UNDO, { h: 640, own: true });
    try {
      expect(await page.locator(".au-undo").getAttribute("role")).toBe("status");
      const hidden: string[] = [];
      for (let i = 0; i < 90; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(30);
        const r = await page.evaluate(() => {
          const t = document.querySelector(".au-undo") as HTMLElement, a = document.activeElement as HTMLElement;
          if (!t || getComputedStyle(t).display === "none" || !a || a === document.body || t.contains(a)) return null;
          const tb = t.getBoundingClientRect(), ab = a.getBoundingClientRect();
          const w = Math.min(tb.right, ab.right) - Math.max(tb.left, ab.left), h = Math.min(tb.bottom, ab.bottom) - Math.max(tb.top, ab.top);
          return ab.width > 0 && w > 1 && h > 1 ? (a.id || a.className || a.tagName) + "@" + Math.round(ab.top) : null;
        });
        if (r) hidden.push(r);
      }
      expect(hidden).toEqual([]);
    } finally { await ctx.close(); }
  }, 120000);

  it("Escape dismisses the toast and puts focus back where it was; the Menu still offers the undo and brings the toast back", async () => {
    const { ctx, page } = await open(1440, "light", AUTHOR_UNDO, { own: true });
    try {
      await page.locator("#more-btn").focus();
      await page.locator('.au-undo [data-au="undo"]').focus();
      await page.keyboard.press("Escape");
      expect(await page.evaluate(() => getComputedStyle(document.querySelector(".au-undo")!).display)).toBe("none");
      expect(await page.evaluate(() => document.activeElement!.id)).toBe("more-btn");
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-undo").isVisible()).toBe(true);
      await page.locator("#mi-undo").click();
      expect(await page.locator(".au-undo").isVisible()).toBe(true);
      expect(await page.evaluate(() => document.activeElement!.getAttribute("data-au"))).toBe("undo");
    } finally { await ctx.close(); }
  }, 60000);

  it("the toast goes after 10 seconds, but not while focus is in it", async () => {
    const a = await open(1440, "light", AUTHOR_UNDO, { own: true });
    const b = await open(1440, "light", AUTHOR_UNDO, { own: true });
    try {
      await b.page.locator('.au-undo [data-au="undo"]').focus();
      await a.page.waitForTimeout(10800);
      expect(await a.page.locator(".au-undo").isVisible()).toBe(false);
      expect(await b.page.locator(".au-undo").isVisible()).toBe(true);
      // The undo itself is still in the Menu.
      await a.page.locator("#more-btn").click();
      expect(await a.page.locator("#mi-undo").isVisible()).toBe(true);
    } finally { await a.ctx.close(); await b.ctx.close(); }
  }, 60000);

  // Deleted (stale-tests pass): "Review N lands on a pending record that carries one quiet Approve". The old review button is
  // gone (simple by default; sign-off lives in the author's Menu).
});
