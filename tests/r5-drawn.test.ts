// Lane r5-drawn (review-R5.md): one test per item, from the real renderer and the functions the page script inlines.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { flowStripStart, flowWideSwap, FLOW_PHONE_MIN } from "../src/flow-view.js";
import { GRAPH_CSS } from "../src/graph-view.js";
import { TIMELINE_CSS } from "../src/timeline-view.js";
import { El, parseHtml } from "./fake-dom.js";

const page = (f: string) => parseHtml(renderLens(parseDoc(readFileSync(`examples/${f}`, "utf8"), f).doc, "eng"));
const rec = (root: El, id: string) => root.querySelector(`[data-record-id="${id}"]`) as El;
const num = (e: El, k: string) => Number(e.getAttribute(k));

// The frame a flow record's drawing has at 390, measured on the page (clientWidth of .fl).
const FRAME_390 = 333;

describe("R5-2: a two-root flow at 390 rests at its left edge, first box in view", () => {
  it("why-doctopus f-review: the phone drawing fits the 390 frame at its floor scale, so nothing is cut", () => {
    const alt = rec(page("why-doctopus.md"), "f-review").querySelector("template.fl-alt") as El;
    const phone = (alt.content as El).querySelector(".fl") as El;
    expect(num(phone, "data-w") * FLOW_PHONE_MIN).toBeLessThanOrEqual(FRAME_390);
  });
  it("a strip whose first box starts in view opens at scrollLeft 0, not centred on it", () => {
    // First box from 262 to 471 units at 0.8: 210 to 377px in a 333px frame. Part of it shows from 0.
    expect(flowStripStart(390, 333, 262, 209, 0.8, [[13, 180], [210, 377]])).toBe(0);
  });
});

// The frame a flow record's drawing has at 1440, measured on the page.
const FRAME_1440 = 878;
const drawings = (f: string, id: string) => {
  const r = rec(page(f), id), wide = r.querySelector(".fl") as El, alt = r.querySelector("template.fl-alt") as El | null;
  return { wide, phone: alt ? ((alt.content as El).querySelector(".fl") as El) : null };
};

describe("R5-13: at 1440 a flow wider than its frame shows whole at rest", () => {
  it("doctopus-research f-ask: past the 1440 frame as written, so the page shows its top-to-bottom drawing, which fits", () => {
    const { wide, phone } = drawings("doctopus-research.md", "f-ask");
    expect(phone).not.toBeNull();
    expect(flowWideSwap(FRAME_1440, num(wide, "data-w"), num(phone!, "data-w"), num(phone!, "data-h"))).toBe(true);
  });
  it("a flow that fits its frame as written keeps it", () => {
    expect(flowWideSwap(FRAME_1440, 800, 300, 700)).toBe(false);
  });
  it("a top-to-bottom drawing too tall to show whole is not swapped in", () => {
    expect(flowWideSwap(FRAME_1440, 1418, 300, 1400)).toBe(false);
  });
});

describe("R5-3: flow and sequence records draw their title row, once", () => {
  for (const id of ["f-ask", "s-ask"]) {
    it(`${id}: the title row shows the caption (not a quiet record), and the figcaption stays for a screen reader only`, () => {
      const r = rec(page("doctopus-research.md"), id);
      expect(r.classList.contains("q")).toBe(false);
      const t = r.querySelector(":scope > summary > .rtitle") as El;
      expect(t.classList.contains("auto")).toBe(false);
      const fc = r.querySelector("figcaption") as El;
      expect(t.textContent).toBe(fc.textContent);
      expect(fc.classList.contains("vh")).toBe(true);
    });
  }
});

describe("R5-11: the related-records fold under a drawing is words, not a pill", () => {
  it("why-doctopus f-review: the summary reads \"and 2 more\", keeps its accessible name, and is not a filled round chip", () => {
    const m = rec(page("why-doctopus.md"), "f-review").querySelector(".rel-more > summary") as El;
    expect(m.textContent!.trim()).toBe("and 2 more");
    expect(m.getAttribute("aria-label")).toBe("2 more related records");
    const rule = GRAPH_CSS.slice(GRAPH_CSS.indexOf(".rel-more>summary{"), GRAPH_CSS.indexOf("}", GRAPH_CSS.indexOf(".rel-more>summary{")));
    expect(rule).not.toContain("--round");
    expect(rule).not.toContain("background:var(--brand-tint)");
    expect(rule).toContain("var(--t2)");
    // The shared fold chevron: a 7px graphite mark drawn with two borders, right when shut, down when open.
    expect(GRAPH_CSS).toContain(".rel-more>summary::after{");
    expect(GRAPH_CSS).toContain(".rel-more[open]>summary::after{transform:rotate(45deg)}");
  });
});

describe("R5-12: timeline caption, hover and opened body sit on their edges", () => {
  it("the caption sits on the text edge (the figure has no pad to pull back over)", () => {
    // Re-pinned in r7-draw: R6-4 (3e8f383) took the figure's 6px pad away, so the caption needs no pull-back.
    expect(TIMELINE_CSS).toContain(".tlrec figcaption{margin:8px 0 0;");
  });
  it("hovering a row tints nothing (the elements.ts part tint is overridden with higher specificity)", () => {
    expect(TIMELINE_CSS).toContain(".tl>.tl-row[data-el]:hover{background-color:transparent}");
  });
  it("an opened row's text starts under its title, past the chevron and the gap", () => {
    // Re-pinned in r7-draw: R6-4 (3e8f383) moved the state word under the title, indented with it.
    expect(TIMELINE_CSS).toContain(".tl-d>.tl-text,.tl-d>summary>.tl-st,.tl-main>.tl-label,.tl-main>.tl-st,.tl-main>.tl-text{padding-left:calc(9px + var(--s1) + var(--s2))}");
  });
});
