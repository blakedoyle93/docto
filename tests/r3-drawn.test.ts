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
  it("open in print and with script off; a sequence under 480px keeps its list open (it is the only view)", () => {
    expect(PLAYBACK_CSS).toMatch(/@media print,\(scripting:none\)\{[^}]*\.pb-fold::details-content\{content-visibility:visible/);
    expect(PLAYBACK_CSS).toMatch(/@media print,\(scripting:none\)\{[^@]*\.pb-fold>summary\{display:none\}/);
    expect(SEQ_CSS).toMatch(/@media \(max-width:479px\)\{[^@]*\.seqrec\[data-narrow-list\] \.pb-fold::details-content\{content-visibility:visible/);
  });
});
