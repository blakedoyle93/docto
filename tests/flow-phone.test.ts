// Wave E 2 (user testing P2 M5: "Flow drawings are unreadable on a phone. At 390 and 320 the flow opens cropped to
// the first two boxes. After Fit the whole thing shows but label text is about 5px tall").
// The drawing a phone gets, its start view and its scale come from the real renderer and the real functions the page
// script inlines (fitBox, startX). Sizes are computed, never timed.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { fitBox, startX, FLOW_MIN_SCALE, FLOW_PHONE_W, FLOW_PHONE_MIN, FLOW_PHONE_LABEL } from "../src/flow-view.js";
import { El, parseHtml } from "./fake-dom.js";
import { wholePage } from "./whole-page.js";

const SMALLEST_LABEL = 12.5; // .fl-elabel, the smallest text a reader has to read in a flow (px at scale 1)
/** The smallest label in this drawing, and the smallest scale the page will draw it at on a phone. */
const small = (fl: El) => (fl.classList.contains("fl-phone") ? FLOW_PHONE_LABEL : SMALLEST_LABEL);
const floor = (fl: El) => Number(fl.getAttribute("data-min")) || FLOW_MIN_SCALE;
const LEGIBLE = 11;
// The width a drawing has inside a record on a phone: the viewport less the page's side padding and the frame's border.
const FRAMES = [[390, 348], [320, 278]] as const;
const num = (e: El, k: string) => Number(e.getAttribute(k));

interface Drawing { doc: string; id: string; wide: El; phone: El }
const drawings: Drawing[] = [];
for (const f of readdirSync("examples").filter((x) => x.endsWith(".md"))) {
  const doc = parseDoc(readFileSync(`examples/${f}`, "utf8"), f).doc;
  for (const fig of parseHtml(renderLens(doc, "eng")).querySelectorAll(".flowrec")) {
    const wide = fig.querySelector(".fl") as El;
    const alt = fig.querySelector("template.fl-alt");
    drawings.push({ doc: f, id: (fig.closest("[data-record-id]") as El).getAttribute("data-record-id")!, wide, phone: alt ? ((alt.content as El).querySelector(".fl") as El) : wide });
  }
}
const view = (fl: El, cw: number) => {
  const W = num(fl, "data-w"), H = num(fl, "data-h");
  const g = fitBox(W, H, cw, Math.max(Number(fl.getAttribute("data-maxh")) || 380, 640), floor(fl));
  const x = startX(W, g.vw, g.x, num(fl, "data-fx"), num(fl, "data-fw"));
  return { W, H, g, x };
};

describe("a flow on a phone", () => {
  it("the examples have flows to check, and the floor is a readable one", () => {
    expect(drawings.length).toBeGreaterThanOrEqual(3);
    expect(SMALLEST_LABEL * FLOW_MIN_SCALE).toBeGreaterThanOrEqual(LEGIBLE);
    expect(FLOW_PHONE_LABEL * FLOW_PHONE_MIN).toBeGreaterThanOrEqual(LEGIBLE);
  });
  it("P2 M5 repro: the checkout flow at 390 opens whole, at a size its labels can be read (it opened cropped to two boxes)", () => {
    const d = drawings.find((x) => x.doc === "problem-doc.md" && x.id === "f-checkout")!;
    const before = view(d.wide, 348);
    expect(before.g.vw, "the left-to-right drawing does not fit a phone at a readable size").toBeLessThan(before.W * 0.6);
    expect(d.phone, "so the page carries a top-to-bottom one for a phone").not.toBe(d.wide);
    const v = view(d.phone, 348);
    expect(v.g.vw).toBeGreaterThanOrEqual(v.W);
    expect(v.g.s * small(d.phone)).toBeGreaterThanOrEqual(LEGIBLE);
  });
  for (const [vp, cw] of FRAMES) {
    it(`every example flow at ${vp}: labels at ${LEGIBLE}px or more, the first box whole, sideways movement only when fitting would go under that`, () => {
      for (const d of drawings) {
        const v = view(d.phone, cw), at = `${d.doc} ${d.id} at ${vp}`;
        expect(v.g.s * small(d.phone), at).toBeGreaterThanOrEqual(LEGIBLE);
        const fx = num(d.phone, "data-fx"), fw = num(d.phone, "data-fw");
        expect(fw, at).toBeGreaterThan(20);
        expect(fx, `${at}: first box starts in view`).toBeGreaterThanOrEqual(v.x);
        expect(fx + fw, `${at}: first box ends in view`).toBeLessThanOrEqual(v.x + v.g.vw);
        // Fits at the floor: then the whole width is in view, and nothing needs moving.
        if (v.W * floor(d.phone) <= cw) expect(v.g.vw, at).toBeGreaterThanOrEqual(v.W);
        // The whole height is in view too, so a finger moving down the page is never caught by the drawing.
        expect(v.g.vh, `${at}: height`).toBeGreaterThanOrEqual(Math.min(v.H, 640 / v.g.s));
      }
    });
  }
  it("a second drawing is carried only where the first cannot fit a phone, and it is the narrower of the two", () => {
    let carried = 0;
    for (const d of drawings) {
      const fits = num(d.wide, "data-w") * FLOW_MIN_SCALE <= FLOW_PHONE_W;
      if (d.phone !== d.wide) { carried++; expect(fits, d.id).toBe(false); expect(num(d.phone, "data-w"), d.id).toBeLessThan(num(d.wide, "data-w")); }
      // Same boxes and arrows, whichever way it is laid out: comments, playback and jumps key on these.
      const keys = (fl: El) => [...fl.querySelectorAll(".fl-node").map((n) => n.getAttribute("data-id")), ...fl.querySelectorAll(".fl-edge").map((e) => `${e.getAttribute("data-from")}>${e.getAttribute("data-to")}`)].sort();
      expect(keys(d.phone), d.id).toEqual(keys(d.wide));
    }
    expect(carried).toBeGreaterThan(0);
  });
  it("startX: centred when everything fits, the first box in view when it does not, never past either edge", () => {
    expect(startX(300, 400, -50, 100, 100)).toBe(-50);
    expect(startX(1000, 400, 0, 12, 150)).toBe(0);
    expect(startX(1000, 400, 0, 500, 150)).toBe(375);
    expect(startX(1000, 400, 0, 900, 90)).toBe(600);
  });
});

describe("the page on a phone uses the phone drawing (the real page script)", () => {
  const src = readFileSync("examples/problem-doc.md", "utf8");
  it("at 390 the flow in the page is the top-to-bottom one, with playback driving it; at 1440 the wide one", async () => {
    const wide = wholePage(src), phone = wholePage(src, { width: 390 });
    const fl = (p: typeof wide) => (p.rec("f-checkout") as El).querySelector(".flowrec > .fl") as El;
    expect(num(fl(phone), "data-w")).toBeLessThan(num(fl(wide), "data-w"));
    expect((phone.rec("f-checkout") as El).querySelectorAll(".flowrec > .fl").length).toBe(1);
    const next = (phone.rec("f-checkout") as El).querySelector(".pb-next");
    await phone.click(next);
    expect(fl(phone).querySelectorAll(".pb-now").length).toBeGreaterThan(0);
  });
  it("the hint is in the drawing's frame, hidden until the page finds the drawing does not fit", () => {
    const p = wholePage(src, { width: 390 });
    const hint = (p.rec("f-checkout") as El).querySelector(".fl > .fl-hint") as El;
    expect(hint.hidden).toBe(true);
    expect(hint.textContent).toMatch(/Drag|pinch/i);
  });
});

// Review of wave E, should-fix 4: a pinch zoomed about the centre of the view, not about the fingers, and a zoomed
// drawing could not be moved with one finger (the browser took the gesture to scroll the page). The real page script,
// laid out at 320 (the drawing's box is given, as a browser would measure it), driven with pointer events.
describe("pinch and pan on a phone (the real page script, synthetic pointers)", () => {
  const src = readFileSync("examples/problem-doc.md", "utf8");
  const BOX = { left: 21, top: 300, width: 278 };
  const laidOut = () => {
    const seen: (() => void)[] = [];
    const p = wholePage(src, { width: 320, before: (env) => { env.ResizeObserver = class { constructor(cb: () => void) { seen.push(cb); } observe() {} disconnect() {} }; } });
    const fl = (p.rec("f-checkout") as El).querySelector(".flowrec > .fl") as El;
    const svg = fl.querySelector("svg.fl-svg") as El;
    const W = num(fl, "data-w"), H = num(fl, "data-h");
    const g = fitBox(W, H, BOX.width, Math.max(num(fl, "data-maxh") || 380, 640), floor(fl));
    svg.box = { left: BOX.left, top: BOX.top, width: BOX.width, height: g.boxH, right: BOX.left + BOX.width, bottom: BOX.top + g.boxH };
    for (const cb of seen) cb();
    const vb = () => { const [x, y, w, h] = (svg.getAttribute("viewBox") as string).split(" ").map(Number) as [number, number, number, number]; return { x, y, w, h }; };
    /** The point of the drawing under a point of the screen. */
    const under = (cx: number, cy: number) => { const v = vb(); return { x: v.x + ((cx - BOX.left) / BOX.width) * v.w, y: v.y + ((cy - BOX.top) / g.boxH) * v.h }; };
    const ptr = (type: string, id: number, x: number, y: number) => svg.fire(type, { pointerId: id, clientX: x, clientY: y, target: svg } as never);
    return { p, fl, svg, g, vb, under, ptr, touch: () => (svg.style as { touchAction?: string }).touchAction || "" };
  };
  it("at 320 the drawing does not fit its frame and the hint says so", () => {
    const { fl, g, vb } = laidOut();
    expect(fl.classList.contains("fl-phone")).toBe(true);
    expect(g.vw).toBeLessThan(num(fl, "data-w") - 1);
    expect((fl.querySelector(".fl-hint") as El).hidden).toBe(false);
    expect(vb().w).toBeCloseTo(g.vw, 3);
  });
  it("before any zoom the drawing leaves the page's scroll alone (no touch-action of its own)", () => {
    expect(laidOut().touch()).toBe("");
  });
  it("two fingers spreading zoom about the point between them: what was under it stays under it", async () => {
    const { vb, under, ptr, touch } = laidOut();
    // Off centre on purpose: a quarter in from the left, low in the frame.
    const mid = { x: BOX.left + 70, y: BOX.top + 250 };
    const w0 = vb().w, held = under(mid.x, mid.y);
    await ptr("pointerdown", 1, mid.x - 20, mid.y);
    await ptr("pointerdown", 2, mid.x + 20, mid.y);
    await ptr("pointermove", 1, mid.x - 40, mid.y);
    await ptr("pointermove", 2, mid.x + 40, mid.y);
    expect(vb().w).toBeCloseTo(w0 / 2, 3);
    const now = under(mid.x, mid.y);
    expect([now.x, now.y].map((n) => +n.toFixed(2))).toEqual([held.x, held.y].map((n) => +n.toFixed(2)));
    expect(touch()).toBe("none");
  });
  it("zoomed, one finger moves the drawing both ways; at Fit the page scrolls under a finger again", async () => {
    const { fl, vb, ptr, touch } = laidOut();
    await ptr("pointerdown", 1, 100, 500); await ptr("pointerdown", 2, 140, 500);
    await ptr("pointermove", 1, 80, 500); await ptr("pointermove", 2, 160, 500);
    await ptr("pointerup", 1, 80, 500); await ptr("pointerup", 2, 160, 500);
    expect(touch()).toBe("none");
    const a = vb(), k = a.w / BOX.width;
    await ptr("pointerdown", 1, 150, 500);
    await ptr("pointermove", 1, 120, 460);
    await ptr("pointerup", 1, 120, 460);
    const b = vb();
    expect([+(b.x - a.x).toFixed(3), +(b.y - a.y).toFixed(3), b.w]).toEqual([+(30 * k).toFixed(3), +(40 * k).toFixed(3), a.w]);
    await (fl.querySelector('.fl-tools [data-z="fit"]') as El).fire("click");
    expect(touch()).toBe("");
    // Pinched back out past the start view is not zoomed either.
    await (fl.querySelector('.fl-tools [data-z="in"]') as El).fire("click");
    await (fl.querySelector('.fl-tools [data-z="in"]') as El).fire("click");
    expect(touch()).toBe("none");
    for (let i = 0; i < 6; i++) await (fl.querySelector('.fl-tools [data-z="out"]') as El).fire("click");
    expect(touch()).toBe("");
  });
  it("two fingers moving together carry the drawing with them", async () => {
    const { vb, ptr } = laidOut();
    await ptr("pointerdown", 1, 100, 500); await ptr("pointerdown", 2, 140, 500);
    const a = vb(), k = a.w / BOX.width;
    await ptr("pointermove", 1, 110, 520); await ptr("pointermove", 2, 150, 520);
    const b = vb();
    // Both fingers went 10 right and 20 down: the same size, and the drawing went with them.
    expect([+b.w.toFixed(3), +(a.x - b.x).toFixed(3), +(a.y - b.y).toFixed(3)]).toEqual([+a.w.toFixed(3), +(10 * k).toFixed(3), +(20 * k).toFixed(3)]);
  });
});

// Review of wave E, nit: on A4 a wide flow's labels were under 6pt (5.1pt and 4.7pt in the examples). Where the flow
// carries its top-to-bottom drawing, paper gets that one; the sizes on paper are measured in the render check.
describe("a wide flow on paper (the real page script)", () => {
  const src = readFileSync("examples/problem-doc.md", "utf8");
  const frames = (p: ReturnType<typeof wholePage>) => (p.rec("f-checkout") as El).querySelector(".flowrec")!.children.filter((c) => c.classList.contains("fl")).map((c) => [num(c, "data-w") > 1000 ? "wide" : "narrow", c.classList.contains("fl-paper"), c.classList.contains("fl-off-paper")]);
  it("printing puts the top-to-bottom drawing beside the wide one and takes the wide one off the paper; afterwards the page is as it was", () => {
    const p = wholePage(src);
    expect(frames(p)).toEqual([["wide", false, false]]);
    p.fire("beforeprint");
    expect(frames(p)).toEqual([["wide", false, true], ["narrow", true, false]]);
    // The copy's arrows point at an arrowhead of its own (the wide drawing's is off the paper with it).
    const [wide, paper] = (p.rec("f-checkout") as El).querySelector(".flowrec")!.children.filter((c) => c.classList.contains("fl")) as [El, El];
    const head = (fl: El) => (fl.querySelector("marker") as El).getAttribute("id");
    expect(head(paper)).not.toBe(head(wide));
    expect([...new Set(paper.querySelectorAll("[marker-end]").map((e) => e.getAttribute("marker-end")))]).toEqual([`url(#${head(paper)})`]);
    p.fire("beforeprint");
    expect(frames(p).length).toBe(2);
    p.fire("afterprint");
    expect(frames(p)).toEqual([["wide", false, false]]);
  });
  it("a phone already shows the top-to-bottom drawing: printing changes nothing", () => {
    const p = wholePage(src, { width: 390 });
    const before = frames(p);
    p.fire("beforeprint");
    expect(frames(p)).toEqual(before);
    expect(before).toEqual([["narrow", false, false]]);
  });
});

describe("the top-to-bottom drawing is tight, so its arrows and their labels are drawn over the boxes", () => {
  it("in every phone drawing each label comes after every box in the drawing order; the wide drawing keeps boxes on top", () => {
    const order = (fl: El) => (fl.querySelector("svg") as El).children.filter((c) => /fl-(edge|node)/.test(c.getAttribute("class") || "")).map((c) => (c.classList.contains("fl-node") ? "n" : "e")).join("");
    const withPhone = drawings.filter((d) => d.phone !== d.wide);
    expect(withPhone.length).toBeGreaterThan(1);
    for (const d of withPhone) {
      expect(order(d.phone), d.id).toMatch(/^n+e+$/);
      expect(order(d.wide), d.id).toMatch(/^e+n+$/);
    }
  });
});
