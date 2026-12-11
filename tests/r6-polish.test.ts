// Review R6 (docs/research/2026-12-11-iterative-review/review-R6.md), lane r6-polish: one test per item.
import { describe, it, expect, afterAll } from "vitest";
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { renderDoc } from "../src/render.js";
import { parseHtml, type El } from "./fake-dom.js";
import { parseDoc } from "../src/parse.js";
import { collectLibrary } from "../src/library.js";
import { renderLibrary } from "../src/library-view.js";
import { NOW, claim, docSource, put, tempDir } from "./library-fixtures.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const flat = (e: El | null | undefined) => (e?.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const css = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
function loadPlaywright(): any {
  const req = createRequire(import.meta.url);
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
afterAll(async () => { if (canRun) await closeChrome(); });
const pageFile = (name: string, opts: Record<string, unknown> = {}) => {
  const f = join(mkdtempSync(join(tmpdir(), "docto-r6p-")), "p.html");
  writeFileSync(f, renderDoc(example(name), undefined, { standalone: true, ...opts }));
  return f;
};

/** The body of the first `@media (max-width:699px){...}` block, braces balanced. */
const phoneBlock = (s: string) => {
  const at = s.indexOf("@media (max-width:699px){");
  if (at < 0) return "";
  let depth = 0;
  for (let i = s.indexOf("{", at); i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return s.slice(at, i + 1);
  }
  return "";
};

describe("R6-7: library at 390 wraps its filters, Sort on its own line, Needs attention first (P18, P19, P6)", () => {
  const lib = () => {
    const root = tempDir("r6-lib");
    put(root, "a.md", docSource({ title: "Alpha", status: "decided", body: claim("c1", "Unreviewed.", "status=pending") }), "2026-12-05");
    put(root, "b.md", docSource({ title: "Beta", status: "researching" }), "2026-12-05");
    return renderLibrary(collectLibrary(root, { now: NOW }));
  };
  it("Needs attention is the first filter, before the status chips", () => {
    const filt = parseHtml(lib()).querySelector(".lib-filt")!;
    const ids = filt.querySelectorAll("button.fchip").map((b) => b.getAttribute("id") ?? b.getAttribute("data-status"));
    expect(ids[0]).toBe("lib-attn");
  });
  it("under 700px the filter row wraps (no sideways strip) and Sort takes its own line, right aligned", () => {
    const phone = phoneBlock(css(lib()));
    expect(phone).not.toContain("overflow-x:auto");
    expect(phone).not.toContain(".lib-filt .chips{flex-wrap:nowrap}");
    expect(phone).toMatch(/\.lib-sort\{[^}]*flex:1 0 100%;[^}]*justify-content:flex-end/);
  });
});

describe.skipIf(!canRun)("R6-8: the mock frame follows the dark theme; a phone is not offered Desktop (P20)", () => {
  it("dark at 390: the frame's own page is dark, the size switch is hidden and the mock shows Phone", async () => {
    // The page is sent in two parts with a pause before its script, so the mock's frame has loaded before the script
    // wires it (the author page, being heavier, did this about half the time: the frame missed the theme).
    const html = renderDoc(example("why-doctopus"), undefined, { standalone: true });
    const cut = html.lastIndexOf("<script");
    const srv = createServer((_q, r) => { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.write(html.slice(0, cut)); setTimeout(() => r.end(html.slice(cut)), 700); });
    await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
    const port = (srv.address() as { port: number }).port;
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
    const page = await ctx.newPage();
    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.waitForTimeout(1200);
      const frame = page.frames().find((x: any) => x !== page.mainFrame());
      expect(frame, "a mock frame").toBeTruthy();
      expect(await frame.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("dark");
      const out = await page.evaluate(() => {
        const fig = document.querySelector("figure.mock") as HTMLElement;
        const seg = fig.querySelector(".mock-seg") as HTMLElement;
        return { seg: getComputedStyle(seg).display, device: fig.dataset.device };
      });
      expect(out).toEqual({ seg: "none", device: "phone" });
    } finally { await ctx.close(); srv.close(); }
  }, 30000);
});

describe("R6-1: two related records show both links, no control; 'and N more' from three up (P4, P6)", () => {
  it("no 'and 1 more' on the page; the two-item rows carry both links, one per line", () => {
    const html = renderDoc(example("doctopus-research"));
    const doc = parseHtml(html);
    const more = doc.querySelectorAll(".rel-more > summary").map(flat);
    expect(more.filter((t) => t === "and 1 more")).toEqual([]);
    expect(more.length, "'and N more' stays from three up").toBeGreaterThan(0);
    const two = doc.querySelectorAll(".rel.rel-2");
    expect(two.length).toBeGreaterThan(0);
    for (const r of two) {
      expect(r.querySelectorAll(".rel-r").length).toBe(2);
      expect(r.querySelector(".rel-more")).toBeNull();
    }
    expect(css(html)).toMatch(/\.rail>\.rel\.rel-2\{height:auto/);
  });
});

describe.skipIf(!canRun)("R6-9: at 390 the tucked launcher stays clear of the text column, with a 44px hit area (P18)", () => {
  it("tucked: the mark starts right of the 20px page margin; the button keeps 44px on screen", async () => {
    const f = pageFile("doctopus-research");
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    try {
      await page.goto(`file://${f}`);
      await page.waitForTimeout(800);
      const m = await page.evaluate(() => {
        const h = document.getElementById("more")!;
        const b = h.querySelector(".launcher-btn")!.getBoundingClientRect(), i = h.querySelector(".lc-i")!.getBoundingClientRect();
        const text = document.querySelector("main .rec .body, main .rec p")!.getBoundingClientRect();
        return { tuck: h.hasAttribute("data-tuck"), icon: i.left, textRight: text.right, hitW: Math.min(innerWidth, b.right) - b.left, hitH: b.height };
      });
      expect(m.tuck).toBe(true);
      expect(m.icon, "mark clear of the text column").toBeGreaterThanOrEqual(m.textRight);
      expect(m.hitW).toBeGreaterThanOrEqual(44);
      expect(m.hitH).toBeGreaterThanOrEqual(44);
    } finally { await ctx.close(); }
  }, 30000);
});

describe("R6-2: one-record fold row stays inside the measure; under its chart it does not repeat the chart's source (P1, P2, P25)", () => {
  it("the row is clamped in the body's 17px 400, where the text column's 58ch resolves (not 17/14 of 58ch at 14px 500)", () => {
    const s = css(renderDoc(example("doctopus-research")));
    expect(s).toMatch(/\.fold>summary\{max-width:var\(--measure\);font-size:var\(--t3\);font-weight:400\}/);
    expect(s).toMatch(/\.fold-l\{[^}]*font-size:var\(--t2\)/);
  });
  it("a fold right under a chart, holding only that chart's source, keeps the plain row", () => {
    const d = example("doctopus-research");
    const doc = parseHtml(renderDoc(d));
    let checked = 0;
    for (const chart of d.records.filter((r) => r.type === "chart" && r.chart?.source)) {
      const fig = doc.querySelector(`#rec-${chart.id}`);
      let next = fig?.nextElementSibling;
      while (next && next.tagName !== "DETAILS" && !next.classList.contains("rec")) next = next.nextElementSibling;
      if (!next || !next.classList.contains("fold")) continue;
      const inside = next.querySelectorAll(".fold-body > .rec");
      if (inside.length !== 1 || inside[0]!.getAttribute("id") !== `rec-${chart.chart!.source}`) continue;
      checked++;
      expect(flat(next.querySelector(".fold-l"))).toMatch(/^Details · 1 more/);
    }
    expect(checked, "the Costs chart and its source fold").toBeGreaterThan(0);
  });
});

describe("R6-3: Menu fold rows and 'Log a decision' use the shared chevron, never a bare + (P2, P9)", () => {
  it("no '+' or minus drawn as generated content on those rows; the chevron is two borders", async () => {
    const { CHROME_CSS } = await import("../src/chrome-client.js");
    const { AUTHOR_CSS } = await import("../src/author-client.js");
    const { READER_CSS } = await import("../src/reader.js");
    expect(CHROME_CSS).not.toMatch(/content:"\+"|content:"\\\\2212"/);
    expect(AUTHOR_CSS).not.toMatch(/\.qlog>summary::before\{content:"\+"/);
    expect(CHROME_CSS).toMatch(/\.jump-b::after,\.hm-share-btn::after,\.so-b::after\{content:"";[^}]*border-width:0 1\.5px 1\.5px 0;[^}]*transform:rotate\(-45deg\)/);
    expect(READER_CSS).toMatch(/:is\([^)]*\.qlog>summary[^)]*\)::before\{content:""/);
  });
});

describe("R6-4: the timeline takes the trail's anatomy; one hollow-dot stroke (P2, P3)", () => {
  it("each row: date column, then the dot and title, the state word under the title", () => {
    const doc = parseHtml(renderDoc(example("doctopus-research")));
    const rows = doc.querySelectorAll(".tl > .tl-row");
    expect(rows.length).toBe(3);
    for (const r of rows) {
      const kids = r.children;
      expect(kids[0]!.tagName).toBe("TIME");
      expect(kids[1]!.classList.contains("tl-b")).toBe(true);
      const b = kids[1]!;
      // the title (label or its fold) first, then the state word
      expect(b.children[0]!.classList.contains("tl-main")).toBe(true);
      expect(b.querySelector(".tl-st")).not.toBeNull();
    }
    expect(flat(rows[0]!.querySelector("time"))).toBe("5 Dec 2026");
    expect(rows[0]!.querySelector("time .tl-y")).not.toBeNull();
  });
  it("the timeline grid and dot match the trail's (56px date column, 13px dot, 2px stroke); the trail's proposed dot is not thinner", async () => {
    const { TIMELINE_CSS } = await import("../src/timeline-view.js");
    const s = css(renderDoc(example("doctopus-research")));
    expect(TIMELINE_CSS).toMatch(/\.tl-row\{[^}]*grid-template-columns:56px minmax\(0,1fr\)/);
    expect(TIMELINE_CSS).toMatch(/\.tl-b::before\{[^}]*width:13px;height:13px;[^}]*border:2px solid/);
    expect(s).not.toMatch(/\.tr\[data-state="proposed"\] \.tr-b::before\{[^}]*border-width:1\.5px/);
  });
});

describe("R6-5: a decision statement starts on the text edge, its pink rule hangs in the gutter (P2, P1 at 390)", () => {
  it("the statement is pulled back over its own padding, so the words keep the edge and the rule sits left of it", () => {
    const s = css(renderDoc(example("doctopus-research")));
    const rule = s.match(/\.rec\[data-type="decision"\]:not\(\[data-dstate="rejected"\]\):not\(\[data-dstate="superseded"\]\)>\.rbody>\.body>p:first-child\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("margin-left:-15px");
    expect(rule).toContain("padding-left:12px");
    expect(rule).toContain("border-left:3px solid var(--accent)");
    expect(rule).not.toContain("box-shadow");
  });
});

describe.skipIf(!canRun)("R6-6: one fold-row text style: source chip, Data table and Details rows alike (P2, P3)", () => {
  it("at 1440: 14px, weight 400, graphite on all three", async () => {
    const f = pageFile("doctopus-research");
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      await page.goto(`file://${f}`);
      await page.waitForTimeout(600);
      const st = await page.evaluate(() => ["#rec-ch-cost .ch-data>summary", "details.fold>summary .fold-l", ".ev-chip:not([hidden]) .ev-lbl"].map((s) => {
        const e = document.querySelector(s);
        if (!e) return s + " missing";
        const c = getComputedStyle(e);
        return `${c.fontSize} ${c.fontWeight} ${c.color}`;
      }));
      expect(st[0]).toMatch(/^14px 400 /);
      expect(new Set(st).size, st.join(" | ")).toBe(1);
      // and the words start at one x after the shared chevron
      const xs = await page.evaluate(() => ["#rec-ch-cost .ch-data>summary", "details.fold>summary .fold-l", ".ev-chip:not([hidden]) .ev-lbl"].map((s) => {
        const e = document.querySelector(s)!; const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getClientRects()[0]!.left);
      }));
      expect(new Set(xs).size, xs.join(" ")).toBe(1);
    } finally { await ctx.close(); }
  }, 30000);
});
