// Wave E 5 (user testing E1 m1: "each record is rendered 4 times, 2000 records is a 13.7 MB page", slow depth switch).
// A record is in the page once: the first lens in <main>, the other lenses as their own markup around references to
// the records they share with it. A depth click writes only what it changes. Every budget here is a count (bytes,
// copies, DOM writes): nothing is timed.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { AUDIENCES, type Doc as RecDoc } from "../src/records.js";
import { drawLens, renderDoc, renderLens, sameRef } from "../src/render.js";
import { El, parseHtml, type Txt } from "./fake-dom.js";
import { wholePage } from "./whole-page.js";

/** N records over N/20 sections, a mix of types and depths, each in all three lenses: the shape of E1's scale docs. */
export function scaleDoc(n: number): string {
  const secs = Math.max(1, Math.round(n / 20));
  let md = `---\ntitle: Scale ${n}\nsections:\n${Array.from({ length: secs }, (_, i) => `  - id: s${i}\n    title: Section ${i}\n`).join("")}---\n\n`;
  const depths = ["summary", "detail", "detail", "appendix"];
  for (let i = 0; i < n; i++) {
    const t = i % 5 === 3 ? "risk" : i % 5 === 4 ? "decision" : "claim";
    md += `:::${t}{id=r${i} section=s${i % secs} depth=${depths[(i + Math.floor(i / secs)) % 4]} status=approved${t === "decision" ? " date=2026-12-01 source=verbal" : ""}}\nRecord ${i} says that holds expire before the bank approves the payment in week ${i % 52}.\n:::\n\n`;
  }
  return md;
}
const load = (f: string) => readFileSync(`examples/${f}`, "utf8");
const DOCS: [string, string][] = [["problem-doc.md", load("problem-doc.md")], ["doctopus-research.md", load("doctopus-research.md")], ["decision-trail.md", load("decision-trail.md")], ["a generated doc of 120 records", scaleDoc(120)]];
const parse = (src: string): RecDoc => parseDoc(src, "d.md").doc;

/** A tree as text: tag, attributes in name order, children. Image bytes are left out (a lens names its images; the page fills them in). */
function shape(e: El | Txt, skip: (e: El) => boolean = () => false): string {
  if (!(e instanceof El)) return JSON.stringify(e.textContent);
  if (skip(e)) return "";
  const attrs = Object.entries(e.attrs).filter(([k]) => !(e.tag === "img" && k === "src")).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(" ");
  const inner = (e.tag === "template" ? (e.content as El).kids : e.kids).map((k) => shape(k, skip)).join("");
  return `<${e.tag} ${attrs}>${inner}</${e.tag}>`;
}
/** Main's own children: the line breaks the file has between them, and the store of image bytes, are not part of a lens. */
const mainShape = (p: { main: El }) => steady(p.main.kids.filter((k) => (k instanceof El ? !/-figs$/.test(k.id) : k.textContent.trim() !== "")).map((k) => shape(k)).join(""));
// A mock frame carries a one-time value in its own policy, new on every draw: it is not part of what a lens says.
const steady = (s: string) => s.replace(/nonce-[\w+/=-]+/g, "nonce-X").replace(/nonce=(\\*")[\w+/=-]+/g, "nonce=$1X");

describe("a lens rebuilt by the page is, node for node, the lens the renderer draws", () => {
  for (const [name, src] of DOCS) {
    it(`${name}: all three lenses, the first one redrawn from the copy the page keeps`, () => {
      const doc = parse(src);
      const p = wholePage(src);
      for (const l of [...AUDIENCES, AUDIENCES[0]!]) {
        p.api.showLens(l);
        const want = parseHtml(renderLens(doc, l, { figureRefs: true }));
        expect(mainShape(p), `${name} ${l}`).toBe(mainShape({ main: want }));
        expect(p.main.querySelectorAll("[data-same]"), l).toEqual([]);
      }
    });
  }
});

describe("what a reader sees is what a reader saw: every lens at every level, beside the page laid out the old way", () => {
  for (const [name, src] of DOCS) {
    it(name, async () => {
      const now = wholePage(src), then = wholePage(src, { legacy: true });
      let compared = 0;
      for (const l of AUDIENCES) {
        await now.setLens(l); await then.setLens(l);
        for (const lv of ["summary", "detail", "all"]) {
          if (now.main.querySelector(".doc-depth")) { await now.level(lv); await then.level(lv); }
          const a = steady(now.text()), b = steady(then.text());
          expect(a.length, `${name} ${l} ${lv}`).toBeGreaterThan(40);
          expect(a, `${name} ${l} ${lv}: visible text`).toBe(b);
          expect(now.shown(), `${name} ${l} ${lv}: records on the page`).toEqual(then.shown());
          const open = (p: typeof now) => p.main.querySelectorAll(".rec").filter((r) => r.open).map((r) => r.getAttribute("data-record-id"));
          expect(open(now), `${name} ${l} ${lv}: open records`).toEqual(open(then));
          expect(mainShape(now), `${name} ${l} ${lv}: the whole of main`).toBe(mainShape(then));
          compared++;
        }
      }
      expect(compared).toBe(9);
      expect((now.document.getElementById("readline") as El).textContent).toBe((then.document.getElementById("readline") as El).textContent);
    });
  }
});

describe("a record is in the page once", () => {
  const count = (html: string, id: string) => html.split(`data-record-id="${id}"`).length - 1;
  it("E1 m1 repro: a doc whose records are in all three lenses holds each one once (it was four times)", () => {
    const html = renderDoc(parse(scaleDoc(120)));
    for (const id of ["r0", "r7", "r119"]) expect([id, count(html, id)]).toEqual([id, 1]);
    expect(html.split("<details class=\"rec ").length - 1).toBe(120);
    // The other two lenses name it; the first lens's template is empty, to be filled from <main> by the page.
    expect(html.split(`data-same="r7"`).length - 1).toBe(2);
    expect(html).toContain('<template id="lens-po"></template>');
  });
  it("the examples: a record is written once for each different way a lens draws it, never more", () => {
    for (const [name, src] of DOCS.slice(0, 3)) {
      const doc = parse(src), html = renderDoc(doc);
      const lenses = AUDIENCES.map((l) => drawLens(doc, l, { figureRefs: true }).drawn);
      let shared = 0;
      for (const r of doc.records.filter((x) => x.visibility !== "hidden")) {
        // A mock is new on every draw (its frame's one-time value), so each lens that shows one writes its own.
        const ways = r.type === "mock" ? r.audience.length : new Set(lenses.map((d) => d.get(r.id)).filter((k) => k !== undefined)).size;
        expect(count(html, r.id), `${name} ${r.id}`).toBe(ways);
        if (r.audience.length > ways) shared++;
      }
      expect(shared, name).toBeGreaterThan(8);
    }
  });
  it("page size, in bytes: what a record adds is about one copy of it (it was four)", () => {
    const size = (n: number) => Buffer.byteLength(renderDoc(parse(scaleDoc(n))));
    const one = (n: number) => Buffer.byteLength(renderLens(parse(scaleDoc(n)), "po")) / n;
    const s100 = size(100), s500 = size(500);
    const perRecord = (s500 - s100) / 400;
    // One copy in <main>, two short references, and nothing else that grows with the doc.
    // One copy in <main> and two short references. (A decision is also a line on the trail, outside the lenses: a fifth of these records.)
    const copy = one(500), ref = sameRef("r499", 1).length;
    expect(perRecord).toBeGreaterThan(copy);
    expect(perRecord).toBeLessThan(1.5 * copy + 2 * ref);
    // Measured on main before this change (same generator): 789,021 bytes at 100 records and 2,633,808 at 500.
    // 0.71, was 0.7: the mock side panel (step list, Present, device toggle, trace playback, dot) added about 11 KB of fixed script and CSS.
    // 0.72, was 0.71: the code block stylesheet and its Copy and scroll script (about 6 KB, fixed).
    // 0.73, was 0.72: the schema record stylesheet and its switch script (about 3 KB, fixed).
    // 0.74, was 0.73: the rail wrapper, outline, crumb and margin ordinal script and CSS (fixed cost).
    // 0.76 (tables), was 0.74: the table sort script (key and order functions, header buttons, print) and its CSS, about 10 KB, fixed.
    // 0.76 (charts), was 0.74: the chart legend toggle, pinned tooltip and stacked and area drawing (about 12 KB of fixed script and CSS).
    // 0.77, was 0.76: both together measure 0.764 (tables and charts each raised it alone).
    // 0.80, was 0.77: the comments inbox (top-bar count, filters, threads read in the panel, reply box, FYI flag): about 20 KB of fixed script and CSS, measured 0.793.
    expect(s100).toBeLessThan(789021 * 0.80);
    // 0.46, was 0.45: the page script and CSS grew by a fixed amount (tables, notes, comment import, calm reader). The per-record check above is the one that guards growth with the doc.
    // 0.47, was 0.46: the code block and schema stylesheets and scripts (about 9 KB, fixed), merged with the calm header.
    // 0.475, was 0.47: the table sort and chart interaction script and CSS (about 22 KB, fixed), measured 0.472.
    // 0.485, was 0.475: the same inbox script and CSS, measured 0.481.
    expect(s500).toBeLessThan(2633808 * 0.485);
  });
  it("a doc cannot write a reference of its own: the text of one in a body stays text", () => {
    const src = `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s}\nFirst.\n:::\n\n:::claim{id=c2 section=s audience=eng}\nSee <i hidden data-same="c1" data-mv="1"></i> here.\n:::\n`;
    const html = renderDoc(parse(src));
    const p = wholePage(src, { hash: "#lens=eng" });
    expect(p.main.querySelectorAll("[data-record-id]").map((r) => r.getAttribute("data-record-id"))).toEqual(["c1", "c2"]);
    expect(p.rec("c2")!.querySelectorAll("[data-record-id]")).toEqual([]);
    expect(html.split('<i hidden data-same="c1"').length - 1).toBe(2);
  });
});

describe("a depth click writes only what it changes (DOM writes counted, not timed)", () => {
  const src = scaleDoc(400);
  // Records in the doc by depth: a quarter summary, half detail, a quarter appendix.
  it("E1 repro, as a count: Detail to Summary on 400 records", async () => {
    const p = wholePage(src);
    const before = new Set(p.shown());
    El.writes = 0;
    await p.level("summary");
    const writes = El.writes;
    const after = new Set(p.shown());
    const changed = [...before].filter((id) => !after.has(id)).length + [...after].filter((id) => !before.has(id)).length;
    expect(changed).toBeGreaterThan(150);
    const sections = p.main.querySelectorAll(".doc-section").length;
    // A few writes for each record that comes or goes (hidden, the count it waits behind, the lead mark) and a few
    // for each section's own controls. Before this change it was 3,663 writes at 500 records, whatever the click changed.
    expect(writes).toBeLessThanOrEqual(3 * changed + 12 * sections + 40);
    expect(writes).toBeGreaterThanOrEqual(changed);
  });
  it("the same level again writes next to nothing, on any size of doc", async () => {
    const p = wholePage(src);
    await p.level("summary");
    El.writes = 0;
    await p.level("summary");
    expect(El.writes).toBeLessThanOrEqual(12);
    const small = wholePage(scaleDoc(40));
    await small.level("summary");
    El.writes = 0;
    await small.level("summary");
    expect(El.writes).toBeLessThanOrEqual(12);
  });
  it("one section's own switch leaves every other section's records alone", async () => {
    const p = wholePage(src);
    const sec = p.main.querySelectorAll(".doc-section")[3] as El;
    const mine = sec.querySelectorAll(".rec").length;
    El.writes = 0;
    await p.click(sec.querySelector('.depth button[data-level="summary"]'));
    expect(El.writes).toBeLessThanOrEqual(3 * mine + 40);
  });
  it("opening every record at All is one write a record that was closed, and no more on the way back", async () => {
    const p = wholePage(src);
    El.writes = 0;
    await p.level("all");
    const toAll = El.writes;
    const appendix = p.main.querySelectorAll('.rec[data-depth="appendix"]').length;
    expect(toAll).toBeLessThanOrEqual(3 * appendix + 12 * p.main.querySelectorAll(".doc-section").length + 40);
  });
});
