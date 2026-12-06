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
