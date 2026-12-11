// Lane r5-drawn (review-R5.md): one test per item, from the real renderer and the functions the page script inlines.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { flowStripStart, FLOW_PHONE_MIN } from "../src/flow-view.js";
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
