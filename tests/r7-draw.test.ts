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
