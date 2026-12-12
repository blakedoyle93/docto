// Round 3, drawn records and impact (LEDGER R3-E): one test per item. Rendered HTML parsed into the fake DOM.
import { describe, it, expect } from "vitest";
import { parseFlow, type Flow } from "../src/flow.js";
import { parseSequence, type Sequence } from "../src/sequence.js";
import { FLOW_CSS, flowRecordHtml } from "../src/flow-view.js";
import { SEQ_CSS, sequenceRecordHtml } from "../src/sequence-view.js";
import { PLAYBACK_CSS, flowSteps, sequenceSteps } from "../src/playback.js";
import { parseHtml } from "./fake-dom.js";

const flow = (src: string): Flow => { const r = parseFlow(src); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.flow; };
const seq = (src: string): Sequence => { const r = parseSequence(src); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.seq; };

const CHECKOUT = "flowchart LR\nB[Buyer] -->|picks seats| C[Checkout]\nC -->|holds seats| I[Inventory]\nC --> P[Paywell]\nP -->|asks the bank| K[Bank]\nK -->|approves late| P\nP --> O[Orders]";
const CALLS = "participants Buyer, Checkout, Bank\nBuyer->>Checkout: Pay\nNote over Checkout,Bank: up to 15 minutes\nCheckout->>Bank: Approve?\nBank-->>Checkout: Approved";

describe("1. a drawn record's step list folds to Steps · N under its player", () => {
  it("flow and sequence: Play row, then a closed Steps · N fold holding the rows", () => {
    const cases: [string, number][] = [
      [flowRecordHtml(flow(CHECKOUT), "Checkout", "f1"), flowSteps(flow(CHECKOUT)).length],
      [sequenceRecordHtml(seq(CALLS), "Calls", "s1"), sequenceSteps(seq(CALLS)).length],
    ];
    for (const [html, n] of cases) {
      const root = parseHtml(html);
      const pb = root.querySelector(".pb-list")!;
      const kids = pb.children.map((c) => c.tagName.toLowerCase() + "." + c.getAttribute("class"));
      expect(kids.slice(0, 2)).toEqual(["p.pb-head", "details.pb-fold"]);
      const fold = pb.querySelector("details.pb-fold")!;
      expect(fold.hasAttribute("open")).toBe(false);
      expect(fold.querySelector("summary")!.textContent).toBe(`Steps · ${n}`);
      expect(fold.querySelector("ol.fl-steps")).not.toBeNull();
    }
  });
  it("open in print and with script off; a sequence under 480px starts with its list open (it is the only view)", () => {
    expect(PLAYBACK_CSS).toMatch(/@media print,\(scripting:none\)\{[^}]*\.pb-fold::details-content\{content-visibility:visible/);
    expect(PLAYBACK_CSS).toMatch(/@media print,\(scripting:none\)\{[^@]*\.pb-fold>summary\{display:none\}/);
    // 82844d6: under 480px the list is a Steps · N fold too, opened by the page (the reader can close it); the drawing is what CSS hides.
    expect(SEQ_CSS).toMatch(/@media \(max-width:479px\)\{\.seqrec\[data-narrow-list\] \.sq\{display:none\}\}/);
    expect(SEQ_CSS).not.toContain(".pb-fold::details-content");
    expect(SEQ_SCRIPT).toContain('if(matchMedia("(max-width:479px)").matches){const f=fig.querySelector(".pb-fold");if(f)f.open=true;}');
  });
});

import { FLOW_SCRIPT } from "../src/flow-view.js";
import { SEQ_SCRIPT } from "../src/sequence-view.js";
import { PLAYBACK_SCRIPT } from "../src/playback.js";
import type { El } from "./fake-dom.js";

/** A flow record wired in the fake page with the viewport `narrow` (max-width:699px) or not. */
function wired(html: string, narrow: boolean) {
  const root = parseHtml(html);
  const env: Record<string, unknown> = {
    flashRecord: () => {}, reducedMotion: () => true, addEventListener: () => {},
    // The flow script waits on the page's fonts and playback looks the page over: a document with neither is enough here.
    document: { fonts: undefined, querySelectorAll: () => [], addEventListener: () => {} },
    matchMedia: (q: string) => ({ matches: q.includes("699") ? narrow : false, addEventListener() {} }),
    ResizeObserver: class { observe() {} disconnect() {} }, setTimeout: () => 0, clearTimeout: () => {},
  };
  const names = Object.keys(env);
  const api = new Function(...names, `${FLOW_SCRIPT}${SEQ_SCRIPT}${PLAYBACK_SCRIPT}\nreturn {wireFlows,wirePlayback};`)(...names.map((k) => env[k])) as Record<string, (r: El) => void>;
  api.wireFlows!(root); api.wirePlayback!(root);
  return root;
}

describe("2. under 700px a flow record shows its top-to-bottom drawing", () => {
  const html = flowRecordHtml(flow(CHECKOUT), "Checkout", "f1");
  it("narrow: the top-to-bottom drawing is shown with its own arrowhead, the wide one hidden, and playback lights the shown one", () => {
    const root = wired(html, true);
    const fls = root.querySelectorAll(".flowrec > .fl");
    expect(fls.length).toBe(2);
    const shown = fls.filter((f) => !f.hasAttribute("hidden"));
    expect(shown.length).toBe(1);
    expect(shown[0]!.className).toContain("fl-phone");
    const ids = root.querySelectorAll("marker").map((m) => m.getAttribute("id"));
    expect(new Set(ids).size).toBe(ids.length);
    (root.querySelector(".fl-step[data-i=\"1\"]") as El).click();
    expect(shown[0]!.className).toContain("play");
  });
  it("wide: the drawing as written, no copy", () => {
    const root = wired(html, false);
    expect(root.querySelectorAll(".flowrec > .fl").length).toBe(1);
    expect(root.querySelector(".flowrec > .fl")!.className).not.toContain("fl-phone");
  });
});

import * as flowView from "../src/flow-view.js";

describe("3. a flow record is never fitted below its natural size", () => {
  it("no fit scale: a wide frame draws a flow record at 1 (13px labels) and scrolls, starting at the first box", () => {
    expect("FLOW_FIT_SCALE" in flowView).toBe(false);
    expect(flowView.FLOW_READ_SCALE).toBe(1);
    expect(FLOW_SCRIPT).not.toMatch(/Actual size|"Fit"/);
    expect(FLOW_CSS).toMatch(/\.fl-node text\{fill:var\(--ink\);font:600 13px/);
    // 1000 units in an 880px frame at scale 1: the frame scrolls 1000px wide.
    expect(flowView.flowScrollW(1000, 880, flowView.FLOW_READ_SCALE, true)).toBe(1000);
  });
});

import { MOCK_CSS } from "../src/mock-view.js";

describe("4. no side panel with two mocks in a section", () => {
  it("the side-panel section rule refuses a section holding a second mock, and the second-mock stacking rules are gone", () => {
    const side = MOCK_CSS.slice(MOCK_CSS.indexOf("@media (min-width:1200px){"));
    const grid = side.split("\n").find((l) => l.includes("{display:grid;grid-template-columns:minmax(0,var(--measure))"))!;
    expect(grid).toContain(`:not(:has(>.rec[data-type="mock"]:not([hidden]) ~ .rec[data-type="mock"]:not([hidden])))`);
    expect(side).not.toContain(`.rec[data-type="mock"]:not([hidden]) ~ .rec[data-type="mock"]{grid-column:1`);
  });
});

import { impactHtml } from "../src/intake-view.js";
import { parseDoc } from "../src/parse.js";
import { foldRowLabel, renderDoc } from "../src/render.js";

describe("5. the impact ring follows the claim rule", () => {
  const imp = (c: number) => ({ id: "i1", type: "impact", body: "", impact: { who: "Buyers", count: 4, of: 10, unit: "orders", source: "orders export", confidence: c } }) as never;
  it("ring only at 1 or 2 of 5, or when disputed, with the words Confidence N of 5", () => {
    expect(impactHtml(imp(4))).not.toContain("ring");
    expect(impactHtml(imp(3))).not.toContain("ring");
    const low = parseHtml(impactHtml(imp(2)));
    expect(low.querySelector(".tile-f .ring")!.textContent).toBe("Confidence 2 of 5");
    expect(impactHtml(imp(5), () => "", true)).toContain("Confidence 5 of 5");
  });
  it("reader and author pages alike; an open conflict naming the impact shows a high ring", () => {
    const src = [
      "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---", "",
      ':::impact{id=i1 section=s who=Buyers count=4 of=10 unit=orders source="orders export" confidence=2}\n:::', "",
      ':::impact{id=i2 section=s who=Sellers count=3 of=10 unit=shops source="support" confidence=5}\n:::', "",
      ':::impact{id=i3 section=s who=Staff count=2 of=10 unit=people source="hr" confidence=4}\n:::', "",
      ":::conflict{id=x1 section=s between=i2,i3}\nThey disagree.\n:::",
    ].join("\n");
    const parsed = parseDoc(src, "d.md");
    if (parsed.errors.length) throw new Error(JSON.stringify(parsed.errors));
    for (const html of [renderDoc(parsed.doc, undefined, { simple: true } as never), renderDoc(parsed.doc, { token: "t", base: "/" })]) {
      const root = parseHtml(html);
      expect(root.querySelector("#rec-i1 .ring")?.textContent).toBe("Confidence 2 of 5");
      expect(root.querySelector("#rec-i2 .ring")?.textContent).toBe("Confidence 5 of 5");
      expect(root.querySelector("#rec-i3 .ring")?.textContent).toBe("Confidence 4 of 5");
    }
  });
});

describe("6. the fold row counts more detail, not notes", () => {
  const HEAD = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n";
  const rec = (id: string, extra = "") => `:::claim{id=${id} section=s visibility=collapsed${extra}}\nA claim ${id}.\n:::\n`;
  const row = (src: string) => {
    const p = parseDoc(HEAD + ":::claim{id=c0 section=s}\nLead.\n:::\n\n" + src, "d.md");
    if (p.errors.length) throw new Error(JSON.stringify(p.errors));
    return parseHtml(renderDoc(p.doc, { token: "t", base: "/" })).querySelector(".fold-l")?.textContent;
  };
  it("Details · the one record's opening words (R5-4) / · 3 more: claims (R4-13), and · 1 to review", () => {
    expect(row(rec("c1"))).toBe("Details · A claim c1.");
    expect(foldRowLabel(1, 0)).toBe("Details · 1 more");
    expect(row(rec("c1") + "\n" + rec("c2") + "\n" + rec("c3"))).toBe("Details · 3 more: claims");
    expect(foldRowLabel(3, 0)).toBe("Details · 3 more");
    // A run holding a pending record is drawn open and the plan keeps pending records out of folds; the label still words it.
    expect(foldRowLabel(2, 1)).toBe("Details · 2 more · 1 to review");
  });
});
