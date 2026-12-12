// Review R4 (docs/research/2026-12-11-iterative-review/review-R4.md), lane r4-records: one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { foldRowLabel, renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";
import { statusCounts } from "../src/po-kit-view.js";
import { parseHtml, type El } from "./fake-dom.js";
import { parse } from "./honest-page.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const AUTHOR = { token: "t".repeat(32), base: "b" };
const flat = (e: El | null | undefined) => (e?.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

describe("R4-1: one status slot under the meta row, one vocabulary", () => {
  const head = (html: string) => {
    const root = parseHtml(html);
    const meta = root.querySelector(".doc-meta")!;
    return { root, meta, kids: meta.kids.filter((k): k is El => typeof (k as El).tagName === "string"), slot: root.querySelector("#doc-sl") };
  };
  for (const mode of ["reader", "author"] as const) {
    it(`a verified doc with records to review (${mode})`, () => {
      const doc = example("why-doctopus");
      const n = statusCounts(doc).pending;
      expect(n).toBeGreaterThan(0);
      const { root, meta, kids, slot } = head(mode === "author" ? renderDoc(doc, AUTHOR) : renderDoc(doc));
      // The slot sits inside the header group, right under the meta row.
      expect(slot).not.toBeNull();
      const i = kids.findIndex((k) => k.classList.contains("meta"));
      expect(kids[i + 1]).toBe(slot);
      expect(meta.contains(slot!)).toBe(true);
      const t = flat(slot);
      expect(t).toContain(`${n} to review`);
      // R5-5: the doc check stamp says check, never review.
      expect(t).toContain("Checked by Sam 9 Dec 2026, next check 9 Mar 2027");
      // The doc-level stamp never reads as record approval.
      expect(flat(root)).not.toMatch(/Verified by/);
    });
    it(`an all-approved doc says it in the same place and words (${mode})`, () => {
      const doc = example("doctopus-research");
      const c = statusCounts(doc);
      expect(c.pending).toBe(0);
      const { root, kids, slot } = head(mode === "author" ? renderDoc(doc, AUTHOR) : renderDoc(doc));
      const i = kids.findIndex((k) => k.classList.contains("meta"));
      expect(kids[i + 1]).toBe(slot);
      expect(flat(slot)).toMatch(new RegExp(`^All ${c.records} approved`));
      expect(flat(root)).not.toContain("All records approved");
    });
  }
  it("a past review day says so in the stamp, with one approver folded into the all-clear", () => {
    const doc = parse(":::claim{id=c-a section=s status=approved approved_by=Ana approved_on=2026-12-02}\nA.\n:::", "verified_by: Sam\nverified_on: 2026-01-01\nreview_by: 2026-02-01\nsections:\n  - id: s\n    title: S\n");
    const { root, slot } = head(renderDoc(doc, undefined, { today: "2026-12-11" }));
    expect(flat(slot)).toBe("All 1 approved by Ana, 2 Dec 2026 Checked by Sam 1 Jan 2026, check was due 1 Feb 2026");
    expect(root.querySelector(".doc-appr")).toBeNull();
  });
});

describe("R4-3: a superseded decision rests as one line", () => {
  for (const mode of ["reader", "author"] as const) {
    it(`struck title, "Superseded <day>", a link to the replacement; the body folds (${mode})`, () => {
      const root = parseHtml(mode === "author" ? renderDoc(example("doctopus-research"), AUTHOR) : renderDoc(example("doctopus-research")));
      const rec = root.querySelector("#rec-dec-auth")!;
      expect(rec.getAttribute("data-dstate")).toBe("superseded");
      expect(rec.hasAttribute("open")).toBe(false);
      const sum = rec.querySelector("summary")!;
      expect(sum.querySelector(".rtitle s, s.rtitle, .rtitle")!.textContent).toBe("Auth strategy");
      expect(flat(sum.querySelector(".sup-w"))).toBe("Superseded 6 Dec");
      const to = sum.querySelector(".sup-to a")!;
      expect(to.getAttribute("href")).toBe("#trail:dec-comments-first");
      // Said once, on the line: no Changed chip above it, and the folded meta line does not repeat the state or the replacement.
      expect(sum.querySelector(".chg")).toBeNull();
      const meta = flat(rec.querySelector(".rbody .dec-meta"));
      expect(meta).not.toContain("Superseded");
      expect(meta).not.toContain("Replaced by");
      expect(meta).toContain("5 Dec 2026");
    });
  }
});

describe("R4-4: the trail says a shared decider and source once, and a day once per run", () => {
  for (const mode of ["reader", "author"] as const) {
    it(`one line under the heading, no per-row Blake · Verbal, one date per same-day run (${mode})`, () => {
      const root = parseHtml(mode === "author" ? renderDoc(example("doctopus-research"), AUTHOR) : renderDoc(example("doctopus-research")));
      const trail = root.querySelector("#trail")!;
      expect(flat(trail.querySelector(".tr-all"))).toBe("All decided by Blake, verbal");
      expect(trail.querySelectorAll(".tr-who").length).toBe(0);
      expect(trail.querySelectorAll("span.src-chip").length).toBe(0);
      const times = trail.querySelectorAll(".tr time");
      let prev = "";
      let shown = 0;
      for (const t of times) {
        const d = t.getAttribute("datetime")!;
        expect(t.classList.contains("tr-same")).toBe(d === prev);
        if (d !== prev) shown++;
        prev = d;
      }
      expect(shown).toBeLessThan(times.length);
      // The record meta in section 7 is the record's own provenance and stays.
      expect(flat(root.querySelector("#rec-dec-viewer .dec-meta, #rec-dec-viewer .rmeta"))).toContain("Blake");
    });
  }
  it("rows that differ keep their decider and source", () => {
    const doc = parse(
      ":::decision{id=d-a section=s status=approved date=2026-12-02 decided_by=Ana source=verbal}\nA.\n:::\n\n:::decision{id=d-b section=s status=approved date=2026-12-03 decided_by=Sam source=slack}\nB.\n:::",
      "created: 2026-12-01\nsections:\n  - id: s\n    title: S\n",
    );
    const trail = parseHtml(renderDoc(doc)).querySelector("#trail")!;
    expect(trail.querySelector(".tr-all")).toBeNull();
    expect(trail.querySelectorAll(".tr-who").length).toBe(2);
    expect(trail.querySelectorAll(".src-k").length).toBe(2);
  });
});

describe("R4-5: fallback trail titles are regular weight and clamped", () => {
  it("only real titles are bold; a first-sentence title is marked and clamped to 1 line (2 under 700px)", () => {
    const html = renderDoc(example("doctopus-research"));
    const trail = parseHtml(html).querySelector("#trail")!;
    const links = trail.querySelectorAll(".tr-t-a");
    const viewer = links.find((a) => flat(a) === "Viewer stack")!;
    expect(viewer.classList.contains("tr-auto")).toBe(false);
    const auto = links.filter((a) => a.classList.contains("tr-auto"));
    expect(auto.length).toBeGreaterThan(0);
    expect(auto.every((a) => flat(a).length > 40)).toBe(true);
    const css = html.replace(/\s+/g, "");
    expect(css).toMatch(/\.tr-t-a\.tr-auto\{font-weight:400\}/);
    // The clamp sits on an inner span so the link keeps its phone tap padding.
    expect(css).toMatch(/\.tr-auto\.tr-cl\{display:-webkit-box;[^}]*-webkit-line-clamp:1/);
    expect(css).toMatch(/@media\(max-width:699px\)\{[^@]*\.tr-auto\.tr-cl\{-webkit-line-clamp:2/);
    expect(auto.every((a) => a.querySelector(".tr-cl") !== null)).toBe(true);
  });
});

describe("R4-8: one dot code on the trail and the timeline", () => {
  const css = (html: string) => html.replace(/\s+/g, "");
  it("trail: filled = holds now (made), hollow = superseded, rejected or proposed, and every hollow row says its word", () => {
    const html = renderDoc(example("doctopus-research"), undefined, { today: "2026-12-11" });
    const c = css(html);
    // One fill rule for what holds, one hollow rule for what does not; no fills by position (before the doc, replaces, changes).
    expect(c).toMatch(/\.tr-b::before\{[^}]*background:var\(--ink\)/);
    expect(c).toMatch(/\.tr:is\(\[data-state="superseded"\],\[data-state="rejected"\],\[data-state="proposed"\]\)\.tr-b::before\{background:var\(--paper\)/);
    expect(c).not.toMatch(/\.tr-before\.tr-b::before/);
    expect(c).not.toMatch(/\.tr\[data-changes\]\.tr-b::before/);
    const words: Record<string, string> = { superseded: "Superseded", rejected: "Rejected", proposed: "Proposed" };
    for (const row of parseHtml(html).querySelectorAll("#trail .tr")) {
      const s = row.getAttribute("data-state");
      if (s && words[s]) expect(flat(row)).toContain(words[s]);
    }
  });
  it("timeline: the stage that holds today is filled; done and not-yet rows are hollow and say so", () => {
    const html = renderDoc(example("doctopus-research"), undefined, { today: "2026-12-11" });
    const rows = parseHtml(html).querySelectorAll(".tl-row");
    expect(rows.map((r) => r.getAttribute("data-when"))).toEqual(["done", "now", "next"]);
    expect(rows.map((r) => flat(r.querySelector(".tl-st")))).toEqual(["Done", "Now", "Not yet"]);
    const c = css(html);
    // R6-4: the timeline takes the trail's anatomy, so the dot is on the row's body and filled in ink.
    expect(c).toMatch(/\.tl-row\[data-when="now"\]\.tl-b::before\{background:var\(--ink\)/);
    expect(c).not.toMatch(/\.tl-row:last-child::before\{background/);
  });
});

describe("R4-9: a timeline row is its own fold, no boxed Details button", () => {
  it("each row with text is a details whose summary is the label; no tl-toggle button", () => {
    const html = renderDoc(example("doctopus-research"), undefined, { today: "2026-12-11" });
    const tl = parseHtml(html).querySelector(".tlrec")!;
    expect(tl.querySelectorAll("button").length).toBe(0);
    expect(html).not.toContain("tl-toggle");
    const rows = tl.querySelectorAll(".tl-row");
    for (const row of rows) {
      const d = row.querySelector("details.tl-d")!;
      expect(d).not.toBeNull();
      expect(d.hasAttribute("open")).toBe(false);
      expect(d.querySelector("summary .tl-label")).not.toBeNull();
      expect(flat(d.querySelector(".tl-text")).length).toBeGreaterThan(0);
    }
    // R6-4: the title, then its state word under it, both in the row's summary.
    expect(flat(rows[0]!.querySelector("summary .tl-label"))).toBe("Research and plan drafted");
    expect(flat(rows[0]!.querySelector("summary"))).toBe("Research and plan draftedDone");
    // Same quiet chevron as every other fold row.
    expect(html.replace(/\s+/g, "")).toMatch(/:is\([^)]*\.tl-d>summary[^)]*\)::before\{content:"";[^}]*border-width:01\.5px1\.5px0/);
  });
});

describe("R4-13: a fold row names its kind when the fold holds one kind", () => {
  it("one kind appends it, plural when more than one; mixed stays as it was", () => {
    expect(foldRowLabel(1, 0, ["evidence"])).toBe("Details · 1 more: evidence");
    expect(foldRowLabel(2, 0, ["risk", "risk"])).toBe("Details · 2 more: risks");
    expect(foldRowLabel(3, 0, ["evidence", "evidence", "evidence"])).toBe("Details · 3 more: evidence");
    expect(foldRowLabel(2, 1, ["term", "term"])).toBe("Details · 2 more: terms · 1 to review");
    expect(foldRowLabel(2, 0, ["term", "risk"])).toBe("Details · 2 more");
    expect(foldRowLabel(2, 0)).toBe("Details · 2 more");
  });
  it("the page's fold rows say the kind", () => {
    const html = renderDoc(example("doctopus-research"), undefined, { today: "2026-12-11" });
    const rows = parseHtml(html).querySelectorAll("details.fold > summary .fold-l").map(flat);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => /^Details · \d+ more: [a-z]+/.test(r))).toBe(true);
  });
});
