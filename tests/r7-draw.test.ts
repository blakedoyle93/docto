// Lane r7-draw (drawing leftovers): one block per item, from the real renderer and the functions the page script inlines.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { El, parseHtml } from "./fake-dom.js";

const page = (f: string) => parseHtml(renderLens(parseDoc(readFileSync(`examples/${f}`, "utf8"), f).doc, "eng"));
const rec = (root: El, id: string) => root.querySelector(`[data-record-id="${id}"]`) as El;
/** A record's two drawings: as written, and the top-to-bottom one a phone (and a frame it suits better) shows. */
const drawings = (f: string, id: string) => {
  const r = rec(page(f), id), wide = r.querySelector(".fl") as El, alt = r.querySelector("template.fl-alt") as El | null;
  return { wide, phone: alt ? ((alt.content as El).querySelector(".fl") as El) : null };
};

type Box = { l: number; r: number; t: number; b: number; s: string };
type Pt = { x: number; y: number };
/** An arrow label's words as the page draws them: centred on x, baseline y, about 6.3px a character at 12.5px (the phone drawing sets 13.75px). */
const labelBoxes = (fl: El): Box[] => {
  const k = fl.classList.contains("fl-phone") ? 13.75 / 12.5 : 1;
  return fl.querySelectorAll("text.fl-elabel").map((t) => {
    const x = Number(t.getAttribute("x")), y = Number(t.getAttribute("y")), half = (t.textContent!.length * 6.3 * k) / 2;
    return { l: x - half, r: x + half, t: y - 11, b: y + 4, s: t.textContent! };
  });
};
const meets = (a: Box, b: Box) => a.r > b.l && a.l < b.r && a.b > b.t && a.t < b.b;
const points = (d: string): Pt[] => [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map((m) => ({ x: +m[1]!, y: +m[2]! }));
/** Does the line from p to q pass through the box (sampled every 2 units)? */
const through = (p: Pt, q: Pt, b: Box) => {
  const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 2));
  for (let k = 0; k <= n; k++) {
    const x = p.x + ((q.x - p.x) * k) / n, y = p.y + ((q.y - p.y) * k) / n;
    if (x > b.l && x < b.r && y > b.t && y < b.b) return true;
  }
  return false;
};
const colliding = (fl: El) => {
  const bs = labelBoxes(fl), out: string[] = [];
  bs.forEach((a, i) => bs.slice(i + 1).forEach((b) => { if (meets(a, b)) out.push(`${a.s} / ${b.s}`); }));
  return out;
};

describe("1. edge labels never overlap each other", () => {
  it("everything.md dg-states on a phone: \"times out\", \"says no\" and \"pays\" each have their own place", () => {
    const { phone } = drawings("everything.md", "dg-states");
    expect(phone).not.toBeNull();
    expect(labelBoxes(phone!).map((b) => b.s).sort()).toEqual(["pays", "says no", "times out"]);
    expect(colliding(phone!)).toEqual([]);
  });
  it("no drawing in the three example docs has two labels that meet, as written or top to bottom", () => {
    const bad: string[] = [];
    for (const [f, ids] of [["everything.md", ["dg-states", "f-offer"]], ["doctopus-research.md", ["d-context", "f-ask"]], ["why-doctopus.md", ["f-review"]]] as const) {
      for (const id of ids) {
        const { wide, phone } = drawings(f, id);
        for (const fl of [wide, phone]) if (fl) bad.push(...colliding(fl).map((s) => `${id}: ${s}`));
      }
    }
    expect(bad).toEqual([]);
  });
  it("a moved label stays off every box", () => {
    const { phone } = drawings("everything.md", "dg-states");
    const boxes = phone!.querySelectorAll(".fl-node").map((n) => {
      const r = n.querySelector("rect");
      if (!r) return null;
      const x = Number(r.getAttribute("x")), y = Number(r.getAttribute("y"));
      return { l: x, r: x + Number(r.getAttribute("width")), t: y, b: y + Number(r.getAttribute("height")), s: "" };
    }).filter((b): b is Box => !!b);
    expect(boxes.length).toBeGreaterThan(0);
    for (const lb of labelBoxes(phone!)) for (const nb of boxes) expect(meets(lb, nb), lb.s).toBe(false);
  });
});

describe("2. a back edge's label keeps clear of its own line", () => {
  /** Labels of arrows routed down a side lane (four points) that a line of the drawing runs through. */
  const onALine = (fl: El) => {
    const edges = fl.querySelectorAll(".fl-edge").map((g) => ({ pts: points((g.querySelector("path") as El).getAttribute("d")!), label: g.querySelector("text.fl-elabel") }));
    const bs = labelBoxes(fl), out: string[] = [];
    for (const e of edges) {
      if (!e.label || e.pts.length < 4) continue;
      const b = bs.find((x) => x.s === e.label!.textContent)!;
      for (const o of edges) for (let k = 1; k < o.pts.length; k++) if (through(o.pts[k - 1]!, o.pts[k]!, b)) out.push(`${b.s} on ${o === e ? "its own line" : "another arrow"}`);
    }
    return [...new Set(out)];
  };
  it("doctopus-research d-context: \"author approves\" sits beside the left lane, not on it", () => {
    const { phone } = drawings("doctopus-research.md", "d-context");
    expect(phone).not.toBeNull();
    const lane = phone!.querySelectorAll(".fl-edge").filter((g) => points((g.querySelector("path") as El).getAttribute("d")!).length === 4 && g.querySelector("text.fl-elabel"));
    expect(lane.length).toBe(1);
    expect(onALine(phone!)).toEqual([]);
  });
  it("the label stays inside the drawing and off every box", () => {
    const { phone } = drawings("doctopus-research.md", "d-context");
    const W = Number(phone!.getAttribute("data-w"));
    const b = labelBoxes(phone!).find((x) => x.s === "author approves")!;
    expect(b.l).toBeGreaterThanOrEqual(0);
    expect(b.r).toBeLessThanOrEqual(W);
    for (const n of phone!.querySelectorAll(".fl-node rect")) {
      const x = Number(n.getAttribute("x")), y = Number(n.getAttribute("y"));
      expect(meets(b, { l: x, r: x + Number(n.getAttribute("width")), t: y, b: y + Number(n.getAttribute("height")), s: "" })).toBe(false);
    }
  });
  it("every lane label in the example docs is off every line", () => {
    const bad: string[] = [];
    for (const [f, ids] of [["everything.md", ["dg-states", "f-offer"]], ["doctopus-research.md", ["d-context", "f-ask"]], ["why-doctopus.md", ["f-review"]]] as const) {
      for (const id of ids) { const { phone } = drawings(f, id); if (phone) bad.push(...onALine(phone).map((s) => `${id}: ${s}`)); }
    }
    expect(bad).toEqual([]);
  });
});

describe("3. a narrow drawing's frame fits it, from the text measure up", () => {
  it("flowFitW: a wide frame holding a narrower drawing fits it (plus the 1px border each side)", async () => {
    const { flowFitW } = await import("../src/flow-view.js");
    expect(flowFitW(880, 280, 1, 0)).toBe(282);
    expect(flowFitW(880, 233.4, 1.2, 0)).toBe(Math.ceil(233.4 * 1.2) + 2);
  });
  it("a drawing as wide as the frame, a strip that scrolls, or a narrow frame keep the frame as it is", async () => {
    const { flowFitW } = await import("../src/flow-view.js");
    expect(flowFitW(880, 880, 1, 0)).toBe(0);
    expect(flowFitW(880, 879, 1, 0)).toBe(0);
    expect(flowFitW(880, 1400, 1, 1400)).toBe(0);
    expect(flowFitW(350, 200, 1, 0)).toBe(0);
  });
  it("the page script carries the fit, and the style sheet holds the frame to max(fit, measure)", async () => {
    const { FLOW_SCRIPT, FLOW_CSS } = await import("../src/flow-view.js");
    expect(FLOW_SCRIPT).toContain("function flowFitW(");
    expect(FLOW_SCRIPT).toContain('"fl-swap"');
    expect(FLOW_SCRIPT).toMatch(/addEventListener\("fl-swap"/);
    expect(FLOW_CSS).toContain(".flowrec.fl-fit>.fl,.flowrec.fl-fit>.pb-list{max-width:max(var(--fl-fit),var(--measure))}");
  });
});

describe("4. a long box label wraps, then the box grows to 280, then it is cut", () => {
  const LONG = "flowchart LR\nA[Supercalifragilisticexpialidocious] --> B[Reviewer confirms every source cited in the body]\nB --> C[The author reads every comment the reader left, then answers each in the body]";
  const lay = async () => {
    const { parseFlow } = await import("../src/flow.js");
    const { layoutFlow } = await import("../src/flow-layout.js");
    const { flowRecordHtml } = await import("../src/flow-view.js");
    const r = parseFlow(LONG);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    return { svg: flowRecordHtml(r.flow, "Long labels", "long"), boxes: layoutFlow(r.flow, false, true).nodes };
  };
  it("a 34-character word is drawn whole in a box up to 280 wide", async () => {
    const { svg, boxes } = await lay();
    expect(svg).toContain(">Supercalifragilisticexpialidocious</tspan>");
    const a = boxes.find((n) => n.id === "A")!;
    expect(a.w).toBeGreaterThan(210);
    expect(a.w).toBeLessThanOrEqual(280);
  });
  it("a label past one line wraps to two before anything is cut", async () => {
    const { svg } = await lay();
    expect(svg).toContain(">Reviewer confirms every</tspan>");
    expect(svg).toContain(">source cited in the body</tspan>");
  });
  it("only a line still past 34 characters after the wrap is cut, and no box is wider than 280", async () => {
    const { svg, boxes } = await lay();
    const lines = [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1]!);
    const cut = lines.filter((l) => l.endsWith("…"));
    expect(cut.length).toBeGreaterThan(0);
    for (const l of cut) expect(l.length).toBe(34);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(34);
    for (const n of boxes) expect(n.w).toBeLessThanOrEqual(280);
  });
});

describe("r7-draw follow-ups", () => {
  it("an up-and-down there-and-back pair's label sits beside its own line, crossing neither line", () => {
    const { wide, phone } = drawings("doctopus-research.md", "f-ask");
    for (const fl of [wide, phone].filter((x): x is El => !!x)) {
      const edges = fl.querySelectorAll(".fl-edge").map((g) => ({ pts: points((g.querySelector("path") as El).getAttribute("d")!), label: g.querySelector("text.fl-elabel") }));
      const lab = labelBoxes(fl).find((b) => b.s === "no, once")!;
      expect(lab).toBeTruthy();
      const crossed = edges.filter((e) => e.pts.slice(1).some((q, k) => through(e.pts[k]!, q, lab)));
      expect(crossed.length).toBe(0);
    }
  });
  it("a summary the jump focused draws no focus ring of its own once the arrival box has gone", async () => {
    const { NAV_CSS } = await import("../src/nav-client.js");
    expect(NAV_CSS).toContain(".rec>summary:is(.jf,.jd){outline:none}");
  });
});
