// Drawing polish: kind= icons on flow boxes, softer boxes, arrows that do not sit on top of each other, legible scale.
import { describe, it, expect } from "vitest";
import { FLOW_KINDS, parseFlow, type Flow } from "../src/flow.js";
import { layoutFlow } from "../src/flow-layout.js";
import { flowSvg, FLOW_MIN_SCALE, fitBox } from "../src/flow-view.js";
import { parseHtml, Doc, h } from "./fake-dom.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { CHART_SCRIPT } from "../src/chart-view.js";

const flow = (src: string): Flow => {
  const r = parseFlow(src);
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.line}: ${e.message}`).join("; "));
  return r.flow;
};
const SRC = "flowchart LR\nB[Buyer] -->|picks seats| C[Checkout]\nC --> D[Orders]\nC --> Q[Jobs]\nC --> P[Paywell]\nB kind=person\nC kind=service\nD kind=database\nQ kind=queue\nP kind=external";

describe("flow: kind= hints", () => {
  it("the fixed set is person, service, database, queue, external", () => {
    expect([...FLOW_KINDS]).toEqual(["person", "service", "database", "queue", "external"]);
  });
  it("a line NODE kind=K sets the node's kind", () => {
    const f = flow(SRC);
    expect(f.nodes.map((n) => [n.id, n.kind])).toEqual([["B", "person"], ["C", "service"], ["D", "database"], ["Q", "queue"], ["P", "external"]]);
  });
  it("a flow without hints is unchanged: no kind field at all", () => {
    for (const n of flow("flowchart LR\nA --> B").nodes) expect("kind" in n).toBe(false);
  });
  it("a box whose label ends in kind=word is still a box", () => {
    const f = flow("flowchart LR\nX[set kind=premium] --> B\nY(plan kind=free) --> B\nB kind=service");
    expect(f.nodes.map((n) => [n.id, n.label, n.kind])).toEqual([["X", "set kind=premium", undefined], ["B", "B", "service"], ["Y", "plan kind=free", undefined]]);
    // A line that is not a node id followed by kind= is read as any other statement, and fails as one.
    expect(parseFlow("flowchart LR\nA --> B\n9lives kind=person").ok).toBe(false);
  });
  it("an unknown kind is no icon, not an error", () => {
    const f = flow("flowchart LR\nA --> B\nA kind=wizard\nB kind=<img/src=x>");
    for (const n of f.nodes) expect("kind" in n).toBe(false);
    expect(flowSvg(f, "t")).not.toContain("fl-ico");
    expect(flowSvg(f, "t")).not.toContain("<img");
  });
  it("a hint for a node that does not exist is an error on its line", () => {
    const r = parseFlow("flowchart LR\nA --> B\nZ kind=person");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual([{ line: 3, message: 'kind: no node "Z"' }]);
  });
  it("the hint can come before the node, and the last one wins", () => {
    const f = flow("flowchart LR\nA kind=queue\nA kind=person\nA[Buyer] --> B");
    expect(f.nodes[0]).toMatchObject({ id: "A", label: "Buyer", kind: "person" });
  });
  it("a box with a kind is wider, to hold the icon; the text moves right of it", () => {
    const plain = layoutFlow(flow("flowchart LR\nB[Buyer] --> C[Checkout]"));
    const hinted = layoutFlow(flow("flowchart LR\nB[Buyer] --> C[Checkout]\nB kind=person"));
    expect(hinted.nodes[0]!.w).toBe(plain.nodes[0]!.w + 22);
    expect(hinted.nodes[0]!.kind).toBe("person");
    expect(hinted.nodes[1]!.w).toBe(plain.nodes[1]!.w);
    const d = parseHtml(flowSvg(flow(SRC), "t"));
    const icons = d.querySelectorAll(".fl-node .fl-ico");
    expect(icons.map((i) => i.getAttribute("data-kind"))).toEqual(["person", "service", "database", "queue", "external"]);
    for (const i of icons) expect(i.getAttribute("aria-hidden")).toBe("true");
    // Five different drawings.
    expect(new Set(icons.map((i) => i.children.map((c) => `${c.tag}${c.getAttribute("d") ?? c.getAttribute("r") ?? ""}`).join("|"))).size).toBe(5);
    const node = d.querySelector('.fl-node[data-id="B"]')!;
    const box = node.querySelector("rect")!;
    const tx = Number(node.querySelector("tspan")!.getAttribute("x"));
    expect(tx).toBeGreaterThan(Number(box.getAttribute("x")) + Number(box.getAttribute("width")) / 2);
  });
  it("a diamond keeps its corners: no icon in a decision", () => {
    const f = flow("flowchart LR\nA{Paid?} --> B\nA kind=service");
    expect(parseHtml(flowSvg(f, "t")).querySelectorAll(".fl-ico")).toHaveLength(0);
  });
});

describe("print and lens switch", () => {
  it("every chart's data table is opened for print and closed again after, the ones the reader opened left open", () => {
    const document = new Doc();
    const mine = h("details", { class: "ch-data", open: "" }), a = h("details", { class: "ch-data" }), b = h("details", { class: "ch-data" }), other = h("details", { class: "conns" });
    document.body.append(mine, a, b, other);
    for (const d of [mine, a, b, other]) Object.defineProperty(d, "open", { get() { return this.hasAttribute("open"); }, set(v: boolean) { if (v) this.setAttribute("open", ""); else this.removeAttribute("open"); } });
    const on: Record<string, () => void> = {};
    new Function("document", "addEventListener", CHART_SCRIPT)(document, (name: string, fn: () => void) => { on[name] = fn; });
    on.beforeprint!();
    expect([mine, a, b, other].map((d) => d.hasAttribute("open"))).toEqual([true, true, true, false]);
    on.afterprint!();
    expect([mine, a, b, other].map((d) => d.hasAttribute("open"))).toEqual([true, false, false, false]);
  });
  it("the real applyLens ends the old lens's walks and lets go of the comment dot's element before it swaps the drawings", () => {
    const html = renderDoc(parseDoc("---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c section=s}\nHi.\n:::\n", "a.md").doc);
    const at = html.indexOf("function applyLens(to){");
    const src = html.slice(at, html.indexOf("\n}\n", at) + 2);
    expect(src.length).toBeGreaterThan(200);
    // Run the page's own applyLens with every name it uses standing for a recorder.
    const calls: string[] = [];
    const node = (): unknown => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : k === "forEach" ? () => {} : node()), apply: () => node(), set: () => true });
    const scope = new Proxy({}, {
      has: (_t, k) => k !== "applyLens",
      get: (_t, k) => (k === Symbol.unscopables ? undefined : typeof k === "string" && /^(playbackReset|elHide|showLens|wirePlayback|applyAsks)$/.test(k) ? () => { calls.push(k); } : node()),
    });
    new Function("scope", `with(scope){${src};applyLens();}`)(scope);
    expect(calls).toEqual(["playbackReset", "elHide", "showLens", "wirePlayback", "applyAsks"]);
  });
});

describe("flow: softer boxes and arrows that can be read", () => {
  it("boxes have rounded corners", () => {
    const d = parseHtml(flowSvg(flow("flowchart LR\nA[Box] --> B(Round)\nB --> C([Pill])"), "t"));
    const rx = (id: string) => Number(d.querySelector(`.fl-node[data-id="${id}"] rect`)!.getAttribute("rx"));
    expect(rx("A")).toBe(8);
    expect(rx("B")).toBe(14);
    expect(rx("C")).toBe(18);
  });
  it("a there-and-back pair is two separate lines, each label on its own side", () => {
    const L = layoutFlow(flow("flowchart LR\nA[Checkout] -->|asks| B[Paywell]\nB -->|answers| A"));
    const [go, back] = L.edges;
    expect(go!.d).not.toBe(back!.d);
    const ys = (d: string) => d.match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 1);
    // Both horizontal, 12 units apart.
    expect(ys(go!.d)[0]).toBe(ys(go!.d)[1]);
    expect(Math.abs(ys(go!.d)[0]! - ys(back!.d)[0]!)).toBe(12);
    expect(Boolean(go!.below) !== Boolean(back!.below)).toBe(true);
    const d = parseHtml(flowSvg(flow("flowchart LR\nA[Checkout] -->|asks| B[Paywell]\nB -->|answers| A"), "t"));
    const [la, lb] = d.querySelectorAll(".fl-elabel").map((t) => Number(t.getAttribute("y")));
    expect(Math.abs(la! - lb!)).toBeGreaterThanOrEqual(26);
  });
  it("a one-way arrow is not moved", () => {
    const L = layoutFlow(flow("flowchart LR\nA --> B"));
    const n = L.edges[0]!.d.match(/-?[\d.]+/g)!.map(Number);
    expect(n[1]).toBe(n[3]);
    expect(n[1]).toBe(L.nodes[0]!.y + L.nodes[0]!.h / 2);
    expect("below" in L.edges[0]!).toBe(false);
  });
  it("on a phone a flow is never drawn below 0.88 of its size, so its smallest label (12.5px) stays at 11px", () => {
    const g = fitBox(900, 200, 350, 380, FLOW_MIN_SCALE);
    expect(g.s).toBe(0.88);
    expect(12.5 * g.s).toBeGreaterThanOrEqual(11);
  });
});
