// One view, S3a: the page is drawn once. No lens templates, no radios, no detail switch; a run of folded records is one
// closed <details class="fold">; mocks are live; only the po summary of a section is drawn.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderSection } from "../src/render.js";
import { El, parseHtml } from "./fake-dom.js";

const build = (body: string, assets = {}) => {
  const { doc, errors } = parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n  - id: t\n    title: Second\n---\n\n${body}\n`, "t.md");
  expect(errors).toEqual([]);
  return { doc, html: renderDoc(doc, undefined, assets) };
};
const rec = (id: string, attrs = "", type = "claim", sec = "s") => `:::${type}{id=${id} section=${sec} ${attrs}}\nText of ${id} that is a sentence.\n:::`;
const FLOW = `:::flow{id=f1 section=s caption="Flow"}\n\`\`\`flow\nflowchart LR\nA --> B\n\`\`\`\n:::`;
const MOCK = `:::mock{id=m1 section=s audience=vis caption="Mock" start=a}\n\`\`\`screen a\n<h1>Hello</h1>\n\`\`\`\n:::`;
/** The markup of the page: the body without its script. */
const markup = (html: string) => html.slice(html.indexOf("<body"), html.indexOf('<script type="module">'));
const main = (html: string): El => parseHtml(html).querySelector("main") as El;
const folds = (m: El) => m.querySelectorAll("details.fold");

describe("the page is drawn once", () => {
  it("has no lens template, lens radio, detail switch, pull register or View menu", () => {
    const { html } = build([rec("lead", "depth=summary"), rec("a"), rec("b", "depth=appendix audience=eng"), FLOW].join("\n\n"));
    expect(html).not.toContain('<template id="lens-');
    const m = markup(html);
    expect(m).not.toContain('name="lens"');
    expect(m).not.toContain("data-lens=");
    expect(m).not.toContain('class="depth"');
    expect(m).not.toContain("doc-depth");
    expect(m).not.toContain("pulls");
    expect(m).not.toContain('id="view"');
  });

  it("draws every record once", () => {
    const { html } = build([rec("lead", "depth=summary"), rec("a"), rec("b", "audience=eng"), rec("c", "audience=vis")].join("\n\n"));
    for (const id of ["lead", "a", "b", "c"]) expect(html.split(`data-record-id="${id}"`).length - 1, id).toBe(1);
  });

  it("draws a mock live, whatever its audience, with no stand-in card", () => {
    const { html } = build(MOCK);
    expect(html).toContain('class="mock-frame"');
    expect(html).not.toContain("mock-ph");
    expect(html).not.toContain("Open the live mock");
  });

  it("draws only the po summary of a section, and the doc lede once", () => {
    const sum = (id: string, lens: string, sec: string) => `:::summary{id=${id} section=${sec} lens=${lens}}\nSummary ${id} for ${lens}.\n:::`;
    const { html } = build([sum("s-eng", "eng", "s"), sum("s-po", "po", "s"), sum("t-vis", "vis", "t"), rec("a", "", "claim", "t")].join("\n\n"));
    expect(html).toContain('data-record-id="s-po"');
    expect(html).not.toContain('data-record-id="s-eng"');
    // A section with no po summary draws its first one.
    expect(html).toContain('data-record-id="t-vis"');
  });
});

describe("folds", () => {
  it("a detail run after a visual is one closed fold, labelled Details with its count and, when one kind, the kind (R4-13)", () => {
    const { html } = build([FLOW, rec("a"), rec("b"), rec("c")].join("\n\n"));
    const m = main(html);
    const f = folds(m);
    expect(f.length).toBe(1);
    expect(f[0]!.open).toBe(false);
    expect(f[0]!.querySelector("summary")!.textContent).toBe("Details · 3 more: claims");
    expect(f[0]!.querySelectorAll(".rec").map((r) => r.getAttribute("data-record-id"))).toEqual(["a", "b", "c"]);
    // The drawing comes before the fold in the section.
    const sec = m.querySelector(".doc-section") as El;
    const order = sec.querySelectorAll(".rec, details.fold").map((e) => e.getAttribute("data-record-id") ?? "fold");
    expect(order.indexOf("f1")).toBeLessThan(order.indexOf("fold"));
  });

  it("a single folded record is named by its opening words (R5-4), never as a 'note' (R3-E F15: note is a record type)", () => {
    const { html } = build([FLOW, rec("a")].join("\n\n"));
    expect(folds(main(html))[0]!.querySelector("summary")!.textContent).toBe("Details · Text of a that is a sentence.");
  });

  it("a pending record is never inside a closed fold, and splits the run", () => {
    const { html } = build([FLOW, rec("a"), rec("p", "status=pending"), rec("b")].join("\n\n"));
    const m = main(html);
    for (const f of folds(m)) {
      if (!f.open) expect(f.querySelectorAll('[data-status="pending"]'), "pending in a closed fold").toEqual([]);
    }
    expect(folds(m).length).toBe(2);
    const p = m.querySelector('[data-record-id="p"]') as El;
    expect(p.closest("details.fold")).toBeNull();
  });

  it("a section with no front shows its detail text open", () => {
    const { html } = build([rec("a"), rec("b")].join("\n\n"));
    expect(folds(main(html))).toEqual([]);
  });

  it("an engineering-only doc still shows its records, folded behind a drawing", () => {
    const { html } = build([FLOW.replace("caption", "audience=eng caption"), rec("a", "audience=eng"), rec("b", "audience=eng")].join("\n\n"));
    const m = main(html);
    expect(m.querySelector('[data-record-id="a"]')).not.toBeNull();
    expect(m.querySelector('[data-record-id="b"]')).not.toBeNull();
    expect((m.querySelector('[data-record-id="a"]') as El).closest("details.fold")).not.toBeNull();
  });

  it("depth=appendix and visibility=collapsed fold; a decision never does", () => {
    const { html } = build([rec("lead", "depth=summary"), rec("x", "depth=appendix"), `:::decision{id=d1 section=s depth=appendix date=2026-12-01 source=verbal}\nWe chose.\n:::`].join("\n\n"));
    const m = main(html);
    expect((m.querySelector('[data-record-id="x"]') as El).closest("details.fold")).not.toBeNull();
    expect((m.querySelector('[data-record-id="d1"]') as El).closest("details.fold")).toBeNull();
  });

  it("the folded markup is native <details>, so it works with script off", () => {
    const { html } = build([FLOW, rec("a")].join("\n\n"));
    expect(html).toMatch(/<details class="fold"><summary>/);
    expect(html).toContain("content-visibility:visible");
  });

  it("a section preview draws the section's folds too", () => {
    const { doc } = build([FLOW, rec("a")].join("\n\n"));
    const out = renderSection(doc, "s");
    expect(out).toContain('<details class="fold">');
    expect(out).not.toContain('data-section="t"');
  });
});

describe("what only an engineer used to see stays, as part of the record", () => {
  it("an approved record carries no approval stamp in its body (r2-editing 11): who approved is the id's tooltip; a claim with no source says so", () => {
    const { html } = build(`:::claim{id=c1 section=s status=approved approved_by="Dana Lee" approved_on=2026-12-07}\nA claim with nothing under it.\n:::`);
    expect(html).toContain('class="nosrc">No source<');
    expect(html).not.toContain('class="appr-d"');
    expect(html).toContain('<span class="rid" title="Approved by Dana Lee on 2026-12-07">c1</span>');
  });
});
