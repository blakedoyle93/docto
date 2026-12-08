// The confidence ring never implies evidence the reader cannot reach (user testing P3 M2, M5; P2 M8).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderLens } from "../src/render.js";
import { claimConfidence, confidenceHtml, confidenceLabel } from "../src/reader.js";
import { lintDoc } from "../src/lint.js";
import { parseDoc } from "../src/parse.js";
import { setAttr, deleteRecord } from "../src/edit.js";
import { parseHtml, type El } from "./fake-dom.js";
import { honestPage, parse } from "./honest-page.js";

const ring = (root: El, id: string) => root.querySelector(`[data-record-id="${id}"]`)!.children[0]!.querySelector(".conf");
const note = (root: El, id: string) => root.querySelector(`[data-record-id="${id}"]`)!.children[0]!.querySelector(".conf-l");
// Changed with the calm grid (commit 2): the sources chip sits in the record's .rail block (margin notes), not directly under the body.
const chip = (root: El, id: string) => { const body = root.querySelector(`[data-record-id="${id}"]`)!.children.find((c) => c.classList.contains("rbody"))!; const rail = body.children.find((c) => c.classList.contains("rail")); return [...body.children, ...(rail ? rail.children : [])].find((c) => c.classList.contains("ev-chip")) ?? null; };
const lens = (body: string, l: "po" | "eng" | "vis") => parseHtml(renderLens(parse(body), l));
// Changed with the calm reader: the page draws a claim's ring only when it is low (1 or 2) or disputed, so what a ring SAYS
// (its label and its words, unchanged) is read here from the ring itself, one per claim. What the page draws is tested at the end and in tests/calm-reader.test.ts.
const rings = (body: string, l: "po" | "eng" | "vis") => { const d = parse(body); return parseHtml(`<div>${d.records.filter((r) => r.type === "claim").map((r) => `<div data-record-id="${r.id}"><summary>${confidenceHtml(claimConfidence(d, r, l))}</summary></div>`).join("")}</div>`); };

const CLAIM = `:::claim{id=c1 section=s}\nThe hold is too short.\n:::`;
const ev = (id: string, attrs: string, f = "c1") => `:::evidence{id=${id} section=s for=${f} ${attrs}}\nA fact.\n:::`;

describe("(a) the ring counts only the evidence this lens shows", () => {
  const body = [CLAIM, ev("e-eng", "audience=eng src=guide status=approved"), ev("e-hid", "src=x status=approved visibility=hidden")].join("\n\n");
  it("P3 M2 repro: evidence that is eng-only or hidden gives the PO lens an empty ring that says where the evidence is", () => {
    const po = lens(body, "po");
    const r = ring(rings(body, "po"), "c1")!;
    expect(r.getAttribute("data-level")).toBe("0");
    expect(r.querySelector(".ring-v")).toBeNull();
    expect(r.getAttribute("aria-label")).toBe("Confidence 0 of 5: no approved evidence in this lens, +1 hidden in this lens");
    expect(r.getAttribute("title")).toBe(r.getAttribute("aria-label"));
    expect(note(rings(body, "po"), "c1")!.textContent).toBe("No evidence yet in this lens");
    expect(po.querySelector(".conf")).toBeNull();
    // No chip, no evidence under the claim: ring and chip agree that nothing is here.
    expect(chip(po, "c1")).toBeNull();
    expect(po.querySelector('[data-record-id="e-eng"]')).toBeNull();
  });
  it("the Engineer lens, which shows that evidence, draws it", () => {
    const eng = lens(body, "eng");
    const r = ring(rings(body, "eng"), "c1")!;
    expect(r.getAttribute("data-level")).toBe("3");
    expect(r.getAttribute("aria-label")).toBe("Confidence 3 of 5: 1 approved evidence in this lens (1 names a source)");
    expect(note(rings(body, "eng"), "c1")).toBeNull();
    expect(chip(eng, "c1")!.textContent).toBe("1 source");
  });
  it("a hidden record is never counted or mentioned, in any lens", () => {
    for (const l of ["po", "eng", "vis"] as const) expect(lens(body, l).querySelectorAll(".conf").map((c) => c.getAttribute("aria-label")).join(" ")).not.toMatch(/\+2|2 approved/);
    expect(claimConfidence(parse(body), parse(body).records[0]!)).toMatchObject({ evidence: 1, elsewhere: 0 });
  });
  it("the chip counts the ring's approved evidence; the pending ones are their own group beside it, in each lens", () => {
    const b = [CLAIM, ev("e1", "src=a status=approved"), ev("e2", "src=b status=pending"), ev("e3", "audience=eng src=c status=approved"), ev("e4", "audience=eng status=draft")].join("\n\n");
    const d = parse(b);
    for (const [l, ok, pend] of [["po", 1, 1], ["eng", 2, 2]] as const) {
      const c = claimConfidence(d, d.records[0]!, l);
      expect([c.evidence, c.pending], l).toEqual([ok, pend]);
      const root = parseHtml(renderLens(d, l));
      expect(chip(root, "c1")!.textContent, l).toBe(`${ok} ${ok === 1 ? "source" : "sources"}`);
      expect(root.querySelector(".ev-pend-h")!.textContent, l).toBe(`${pend} ${pend === 1 ? "needs" : "need"} your review`);
    }
    expect(ring(rings(b, "po"), "c1")!.getAttribute("aria-label")).toBe("Confidence 3 of 5: 1 approved evidence in this lens (1 names a source), 1 needs your review, +1 hidden in this lens");
    expect(ring(rings(b, "eng"), "c1")!.getAttribute("aria-label")).toBe("Confidence 4 of 5: 2 approved evidence in this lens (2 name a source), 2 need your review");
  });
});

describe("(b) an author's number above the evidence is shown as the author's", () => {
  it("P3 M5 repro: confidence=5 with no evidence reads 'Author-set 5 (no evidence on the page)', dashed, no arc", () => {
    const po = rings(`:::claim{id=c1 section=s confidence=5}\nSure of it.\n:::`, "po");
    const r = ring(po, "c1")!;
    expect(r.getAttribute("aria-label")).toBe("Author-set 5 (no evidence on the page)");
    expect(r.classList.contains("conf-set")).toBe(true);
    expect(r.querySelector(".ring-v")).toBeNull();
    expect(r.querySelector(".conf-n")!.textContent).toBe("5");
    expect(note(po, "c1")!.textContent).toBe("Author-set");
  });
  it("P3 M5 repro: the override survives its evidence being deleted, and then says so", () => {
    let src = `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n${CLAIM}\n\n${ev("e1", "src=a status=approved")}\n`;
    const set = setAttr(src, "t.md", { id: "c1", key: "confidence", value: "5" });
    if (!set.ok) throw new Error(set.errors.join());
    src = set.source;
    const before = parseDoc(src, "t.md").doc;
    expect(confidenceLabel(claimConfidence(before, before.records[0]!, "po"))).toBe("Author-set 5 (the evidence on the page supports 3: 1 approved evidence in this lens (1 names a source))");
    const del = deleteRecord(src, "t.md", { id: "e1" });
    if (!del.ok) throw new Error(del.errors.join());
    const after = parseDoc(del.source, "t.md").doc;
    expect(confidenceLabel(claimConfidence(after, after.records[0]!, "po"))).toBe("Author-set 5 (no evidence on the page)");
    expect(lintDoc(after).filter((w) => w.rule === "confidence-unsupported").map((w) => w.message)).toEqual([
      'c1: confidence=5 is set by hand, but it has no approved evidence; the viewer shows "Author-set 5" with a dashed ring. Add or approve evidence, or take the override off (confidence=)',
    ]);
  });
  it("an override at or below what the evidence supports is a plain ring, and check is quiet", () => {
    const d = parse([`:::claim{id=c1 section=s confidence=2}\nA.\n:::`, ev("e1", "src=a status=approved audience=po,eng,vis")].join("\n\n"));
    const c = claimConfidence(d, d.records[0]!, "po");
    expect(c).toMatchObject({ level: 2, derived: 3, unsupported: false });
    const r = ring(rings(`:::claim{id=c1 section=s confidence=2}\nA.\n:::\n\n${ev("e1", "src=a status=approved audience=po,eng,vis")}`, "po"), "c1")!;
    expect(r.classList.contains("conf-set")).toBe(false);
    expect(r.querySelector(".ring-v")).not.toBeNull();
    expect(lintDoc(d).filter((w) => w.rule === "confidence-unsupported")).toEqual([]);
  });
  it("check asks each lens that shows the claim, as the viewer does: evidence the Visual lens does not show backs nothing there", () => {
    // Evidence defaults to the PO and Engineer lenses; the claim is in all three.
    const d = parse([`:::claim{id=c1 section=s confidence=3}\nA.\n:::`, ev("e1", "src=a status=approved")].join("\n\n"));
    const label = (l: "po" | "eng" | "vis") => ring(rings(`:::claim{id=c1 section=s confidence=3}\nA.\n:::\n\n${ev("e1", "src=a status=approved")}`, l), "c1")!.getAttribute("aria-label");
    expect(label("po")).toBe("Confidence 3 of 5: set by the author (1 approved evidence in this lens (1 names a source))");
    expect(label("vis")).toBe("Author-set 3 (no approved evidence on the page, +1 hidden in this lens)");
    expect(lintDoc(d).filter((w) => w.rule === "confidence-unsupported").map((w) => w.message)).toEqual([
      'c1: confidence=3 is set by hand, but in the vis lens it has no approved evidence (1 only another lens shows); the viewer shows "Author-set 3" with a dashed ring there. Add or approve evidence, give the evidence the claim\'s audience, or take the override off (confidence=)',
    ]);
    // The claim kept to the lenses its evidence is in: every ring a reader meets is backed, and check is quiet.
    const kept = parse([`:::claim{id=c1 section=s confidence=3 audience=po,eng}\nA.\n:::`, ev("e1", "src=a status=approved")].join("\n\n"));
    expect(lintDoc(kept).filter((w) => w.rule === "confidence-unsupported")).toEqual([]);
  });
  it("a dispute the lens does not show takes nothing off its ring", () => {
    const d = parse([`:::claim{id=c1 section=s}\nA.\n:::`, ev("e1", "src=a status=approved"), `:::claim{id=c2 section=s}\nB.\n:::`, `:::conflict{id=x1 section=s between=c1,c2 audience=eng status=approved}\nThey disagree.\n:::`].join("\n\n"));
    expect([claimConfidence(d, d.records[0]!, "po"), claimConfidence(d, d.records[0]!, "eng"), claimConfidence(d, d.records[0]!)].map((c) => [c.derived, c.disputed])).toEqual([[3, 0], [2, 1], [2, 1]]);
  });
  it("a lens that shows no evidence at all draws no empty rings, except on a claim whose evidence another lens holds", () => {
    const vis = rings([CLAIM, ev("e1", "src=a status=approved"), `:::claim{id=c2 section=s}\nB.\n:::`].join("\n\n"), "vis");
    expect(ring(vis, "c2")).toBeNull();
    expect(ring(vis, "c1")!.getAttribute("aria-label")).toBe("Confidence 0 of 5: no approved evidence in this lens, +1 hidden in this lens");
    expect(note(vis, "c1")!.textContent).toBe("No evidence yet in this lens");
  });
  it("pending evidence does not back an override: check warns and counts it", () => {
    const d = parse([`:::claim{id=c1 section=s confidence=4}\nA.\n:::`, ev("e1", "src=a status=pending")].join("\n\n"));
    expect(lintDoc(d).find((w) => w.rule === "confidence-unsupported")!.message).toContain("it has no approved evidence (1 pending review)");
    expect(ring(rings(`:::claim{id=c1 section=s confidence=4}\nA.\n:::\n\n${ev("e1", "src=a status=pending")}`, "po"), "c1")!.getAttribute("aria-label")).toBe("Author-set 4 (no approved evidence on the page, 1 needs your review)");
  });
});

describe("(c) a doc with no evidence records draws no rings", () => {
  it("P2 M8 repro: thirty claims and no evidence means no ring anywhere", () => {
    const body = Array.from({ length: 30 }, (_, i) => `:::claim{id=c${i} section=s status=pending}\nClaim ${i}.\n:::`).join("\n\n");
    const po = lens(body, "po");
    expect(po.querySelectorAll(".rec")).toHaveLength(30);
    expect(po.querySelectorAll(".conf")).toHaveLength(0);
    expect(po.querySelectorAll(".conf-l")).toHaveLength(0);
  });
  it("hidden evidence does not bring the rings back", () => {
    const po = lens([CLAIM, ev("e1", "src=a status=approved visibility=hidden")].join("\n\n"), "po");
    expect(po.querySelectorAll(".conf")).toHaveLength(0);
  });
});

describe("(d) an empty ring says why in words on the page", () => {
  const other = `:::claim{id=c2 section=s}\nOther.\n:::\n\n${ev("e9", "src=a status=approved", "c2")}`;
  it("no evidence: 'No evidence yet in this lens'", () => {
    const po = rings([CLAIM, other].join("\n\n"), "po");
    expect(ring(po, "c1")!.getAttribute("data-level")).toBe("0");
    expect(note(po, "c1")!.textContent).toBe("No evidence yet in this lens");
    expect(note(po, "c2")).toBeNull();
  });
  it("evidence that nobody approved: 'Evidence needs your review'", () => {
    const po = rings([CLAIM, ev("e1", "src=a status=pending"), other].join("\n\n"), "po");
    expect(note(po, "c1")!.textContent).toBe("Evidence needs your review");
    expect(ring(po, "c1")!.getAttribute("aria-label")).toBe("Confidence 0 of 5: no approved evidence in this lens, 1 needs your review");
  });
  it("the page draws no ring for a claim with nothing behind it (the Engineer lens says No source instead), at every level", async () => {
    // Three depths in the section, so the Summary / Detail / All switch is there and each state is walked.
    const p = honestPage(parse([CLAIM.replace("section=s", "section=s depth=summary"), other, `:::claim{id=c4 section=s depth=detail}\nDetail.\n:::`, `:::claim{id=c5 section=s depth=appendix}\nAppendix.\n:::`].join("\n\n")));
    expect(p.main.querySelector(".doc-depth")).not.toBeNull();
    for (const lv of ["summary", "detail", "all"] as const) {
      await p.level(lv);
      expect(p.shown(), lv).toContain("c1");
      expect(p.main.querySelectorAll(".conf"), lv).toHaveLength(0);
      expect(p.main.querySelectorAll(".conf-l"), lv).toHaveLength(0);
    }
    expect(p.shown()).toContain("c5");
  });
});

describe("the examples carry no unsupported override", () => {
  it("check has nothing to say about confidence on them", () => {
    for (const f of ["problem-doc", "decision-trail", "doctopus-research"]) {
      const d = parseDoc(readFileSync(`examples/${f}.md`, "utf8"), `${f}.md`).doc;
      expect(lintDoc(d).filter((w) => w.rule === "confidence-unsupported"), f).toEqual([]);
    }
  });
});
