// Review R5 (docs/research/2026-12-11-iterative-review/review-R5.md), lane r5-words: one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { renderDoc, foldRowLabel } from "../src/render.js";
import { parseHtml, type El } from "./fake-dom.js";
import { parseDoc } from "../src/parse.js";
import { READER_CSS } from "../src/reader.js";
import { verifiedLine } from "../src/refresh.js";
import { collectLibrary } from "../src/library.js";
import { renderLibrary } from "../src/library-view.js";
import { NOW, claim, decision, docSource, put, tempDir } from "./library-fixtures.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const AUTHOR = { token: "t".repeat(32), base: "b" };
const flat = (e: El | null | undefined) => (e?.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const css = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");

describe("R5-1: reader prose at 390 has the author's right edge (P1, P18)", () => {
  it("no 44px phone gutter on the reader's main, and no figure pulled back into it", () => {
    const s = css(renderDoc(example("doctopus-research")));
    expect(s).not.toContain("html:not([data-author]) main{padding-right");
    expect(READER_CSS).not.toContain("margin-right:-44px");
  });
});

describe("R5-4: a fold holding one record is named by its opening words (P4, P25)", () => {
  it("one record: its title; two or more: the count and kind", () => {
    expect(foldRowLabel(1, 0, ["claim"], "A cached call costs a tenth")).toBe("Details · A cached call costs a tenth");
    expect(foldRowLabel(2, 0, ["claim", "claim"], "ignored")).toBe("Details · 2 more: claims");
  });
  // Re-pinned (R6-2, 6515438; LEDGER r6-polish): a fold right under a chart that holds only that chart's source keeps the
  // plain row on purpose, so the chart's caption is not repeated. Anywhere else a one-record fold is named by its words.
  it("the page has no 'Details · 1 more' row except right under its chart, and the label is clamped to one line", () => {
    const d = example("doctopus-research");
    const html = renderDoc(d);
    const chartSources = new Set(d.records.map((r) => r.chart?.source).filter(Boolean));
    const folds = parseHtml(html).querySelectorAll("details.fold");
    const rows = folds.map((f) => flat(f.querySelector("summary .fold-l")!));
    expect(rows.length).toBeGreaterThan(0);
    const bare = folds.filter((f, i) => /^Details · 1 more/.test(rows[i]!));
    for (const f of bare) {
      const ids = f.querySelectorAll(".fold-body > .rec").map((e) => e.getAttribute("data-record-id"));
      expect(ids.length, rows[folds.indexOf(f)]).toBe(1);
      expect(chartSources.has(ids[0]!), ids[0]!).toBe(true);
    }
    expect(css(html)).toMatch(/\.fold-l\{[^}]*white-space:nowrap;[^}]*text-overflow:ellipsis/);
    // Cut at the text measure, not the wide row (1440). Re-pinned (R6-2a): the row ends on the text column, --measure itself.
    expect(css(html)).toMatch(/\.fold>summary\{max-width:var\(--measure\)[;}]/);
  });
});

describe("R5-5: the doc check stamp says 'check', never 'review' (P9)", () => {
  const v = { by: "Sam", on: "2026-12-09", until: "2027-03-09" };
  it("header stamp: next check, or check was due once past; one item that never breaks inside at 390", () => {
    expect(verifiedLine(v, "2026-12-11")).toBe("Checked by Sam 9\u00a0Dec\u00a02026, next check 9\u00a0Mar\u00a02027");
    expect(verifiedLine(v, "2027-04-01")).toContain("check was due 9\u00a0Mar\u00a02027");
    const html = renderDoc(example("why-doctopus"), undefined, { today: "2026-12-11" });
    const stamp = parseHtml(html).querySelector("#doc-sl .doc-ver");
    expect(flat(stamp)).toBe("Checked by Sam 9 Dec 2026, next check 9 Mar 2027");
    expect(flat(parseHtml(html).querySelector("#doc-sl"))).not.toMatch(/review by|review was due/i);
    // The slot is the meta row's pattern: a group drops to its own line whole, its dot drawn in the gap before it (never ending a line).
    expect(stamp!.getAttribute("class")).toContain("sl-g");
    expect(css(html)).toMatch(/\.sl-t\{display:flex;flex-wrap:wrap;[^}]*overflow:clip/);
    expect(css(html)).toContain('.sl-g+.sl-g::before{content:"\\00b7" / "";position:absolute;left:-10px}');
  });
  it("library card says Next check; an overdue reason says Check was due", () => {
    const root = tempDir("r5-check");
    put(root, "a.md", docSource({ title: "Alpha", status: "decided", front: "verified_by: Ada\nverified_on: 2026-09-01\nreview_by: 2026-12-01\n", body: claim("c1", "Fine.") }), "2026-12-05");
    put(root, "b.md", docSource({ title: "Beta", status: "decided", front: "verified_by: Ada\nverified_on: 2026-12-01\nreview_by: 2027-03-09\n", body: claim("c1", "Fine.") }), "2026-12-05");
    const html = renderLibrary(collectLibrary(root, { now: NOW }));
    expect(html).toContain("Next check 9 Mar 2027");
    expect(html).toContain("Check was due 1 Dec 2026, checked by Ada");
    expect(html).not.toMatch(/Review by|Review was due|verified by/);
  });
});

describe("R5-6: record type labels (Term, Risk, Proposed) drop the bullet (P3, P9)", () => {
  for (const mode of ["reader", "author"] as const) {
    it(`no dot before a .chip label (${mode})`, () => {
      const s = css(mode === "author" ? renderDoc(example("doctopus-research"), AUTHOR) : renderDoc(example("doctopus-research")));
      expect(s).not.toMatch(/\.chip::before\{content:""/);
      expect(s).toMatch(/\.chip\{display:inline-flex;/);
    });
  }
});

describe("R5-7: trail state words sit under the title; one replacement said once (P2, P25)", () => {
  const trail = () => parseHtml(renderDoc(example("doctopus-research"))).querySelector("#trail")!;
  const rows = () => trail().querySelectorAll("li.tr[data-decision]");
  it("no state word above a title: a proposed row says Proposed in its meta line, under the title", () => {
    const t = trail();
    expect(t.querySelectorAll(".tr-k")).toHaveLength(0);
    const prop = rows().find((r) => r.getAttribute("data-state") === "proposed")!;
    const b = prop.querySelector(".tr-b")!;
    const kids = b.kids.filter((k): k is El => typeof (k as El).tagName === "string");
    expect(kids[0]!.getAttribute("class")).toContain("tr-t");
    expect(flat(prop.querySelector(".tr-meta"))).toContain("Proposed");
  });
  it("the superseded row is the one-liner: struck title, 'Superseded 6 Dec', arrow link; no second Superseded", () => {
    const sup = rows().find((r) => r.getAttribute("data-state") === "superseded")!;
    const line = sup.querySelector(".tr-t")!;
    expect(line.querySelector("s")).not.toBeNull();
    expect(flat(line.querySelector(".sup-w"))).toBe("Superseded 6 Dec");
    expect(line.querySelector(".sup-to a")).not.toBeNull();
    expect(flat(sup).match(/Superseded/g)).toHaveLength(1);
  });
  it("the replacing row drops 'Replaces ...' on the trail", () => {
    const rep = rows().find((r) => r.getAttribute("data-replaces") !== null)!;
    expect(rep).toBeTruthy();
    expect(rep.querySelector(".tr-was")).toBeNull();
    expect(flat(rep)).not.toMatch(/Replaces/);
  });
});

describe("R5-8: library card says To review once; meta dots never end a line (P25, P9, P2)", () => {
  const lib = () => {
    const root = tempDir("r5-card");
    put(root, "a.md", docSource({ title: "Alpha", status: "researching", front: "shared: 2026-12-02\nverified_by: Ada\nverified_on: 2026-12-01\nreview_by: 2027-03-09\n",
      body: claim("c1", "Unreviewed.", "status=pending") + decision("d1", "Build it.", "status=pending date=2026-12-03 source=verbal state=made") }), "2026-12-05");
    return renderLibrary(collectLibrary(root, { now: NOW }));
  };
  it("a card whose count says records are to review has no decision To review word", () => {
    const card = parseHtml(lib()).querySelector(".card")!;
    expect(flat(card.querySelector(".card-n"))).toMatch(/to review/);
    expect(card.querySelector(".card-d .pend")).toBeNull();
    expect(flat(card.querySelector(".card-d"))).not.toMatch(/To review/);
  });
  it("the Decisions view keeps To review (no count there)", () => {
    expect(parseHtml(lib()).querySelector(".dec .pend")).not.toBeNull();
  });
  it("card meta items are the header's pattern: nowrap items, the dot drawn in the gap before each", () => {
    const html = lib();
    const dt = parseHtml(html).querySelector(".card-dt")!;
    expect(dt.textContent).not.toContain("\u00b7");
    const s = css(html);
    expect(s).toMatch(/\.card-m\{display:flex;flex-wrap:wrap;[^}]*overflow:clip/);
    expect(s).toContain(".card-dt{display:contents}");
    expect(s).toMatch(/\.card-dt>span\{position:relative;white-space:nowrap\}/);
    expect(s).toMatch(/\.card-dt>span\+span::before[^{]*\{content:"\\00b7" \/ "";position:absolute;left:-10px/);
  });
});

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
afterAll(async () => { if (canRun) await closeChrome(); });

describe.skipIf(!canRun)("R5-9: the launcher starts tucked on every load and ignores scroll until the first user input (P18)", () => {
  it("390, loaded at a section hash: tucked; a scroll with no input keeps it tucked; a wheel up after input brings it out", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-r5w-"));
    const f = join(dir, "p.html");
    writeFileSync(f, renderDoc(example("doctopus-research"), undefined, { standalone: true }));
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
    const page = await ctx.newPage();
    try {
      const tucked = () => page.evaluate(() => document.getElementById("more")!.hasAttribute("data-tuck"));
      await page.goto(`file://${f}#sec-6`);
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => scrollY), "the hash scrolled the page").toBeGreaterThan(1000);
      expect(await tucked(), "tucked after a hash load").toBe(true);
      // The browser's own scrolling (restore, hash, arrival) is not the reader: it moves nothing.
      await page.evaluate(() => scrollBy(0, -300)); await page.waitForTimeout(250);
      expect(await tucked(), "a scroll up with no input keeps it tucked").toBe(true);
      await page.mouse.move(200, 400);
      await page.mouse.wheel(0, -400); await page.waitForTimeout(400);
      expect(await tucked(), "a wheel up after input brings it out").toBe(false);
    } finally { await ctx.close(); }
  }, 30000);
});

describe("R5-10: an opened superseded decision's body is graphite, not struck; the strike stays on the title (P1, P11)", () => {
  it("strike on the title only", () => {
    const s = css(renderDoc(example("doctopus-research")));
    expect(s).not.toMatch(/\.rec\[data-dstate="superseded"\]>\.rbody>\.body\{[^}]*line-through/);
    expect(s).not.toMatch(/,\.rec\[data-dstate="superseded"\]>\.rbody>\.body\{text-decoration:line-through/);
    expect(s).toMatch(/\.rec\[data-dstate="superseded"\]>summary \.rtitle\{text-decoration:line-through;/);
    expect(s).toMatch(/\.rec\[data-dstate="superseded"\]>\.rbody>\.body\{color:var\(--graphite\)\}/);
  });
});

describe("R5-12 rest: small drift items", () => {
  it("no hidden 'Showing N of M blocks' line after the header (the status slot and meta row already say it)", async () => {
    const { READ_JS } = await import("../src/reader.js");
    for (const html of [renderDoc(example("doctopus-research")), renderDoc(example("doctopus-research"), AUTHOR)]) {
      expect(html).not.toContain('id="readline"');
      expect(html).not.toContain('id="slugline"');
    }
    expect(READ_JS).not.toContain("Showing \"+c.shown");
  });
  it("library header rule is a hairline, not brand pink (pink means Decided on the card below)", () => {
    const root = tempDir("r5-bar");
    put(root, "a.md", docSource({ title: "Alpha", body: claim("c1", "Fine.") }), "2026-12-05");
    const s = css(renderLibrary(collectLibrary(root, { now: NOW })));
    expect(s).not.toMatch(/\.bar\{[^}]*border-bottom:3px solid var\(--brand-pink\)/);
    expect(s).toMatch(/\.bar\{[^}]*border-bottom:1px solid var\(--hair\)/);
  });
  it("DESIGN.md lets the superseded one-liner take two lines on a phone", () => {
    const d = readFileSync("DESIGN.md", "utf8");
    expect(d).not.toContain("(each cut with an ellipsis, never wrapped)");
    expect(d).toMatch(/Superseded decision[^\n]*under 700px[^\n]*two lines/);
  });
});
