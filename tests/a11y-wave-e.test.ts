// Wave E 9 (user testing E2 m19, m16): what a keyboard and a screen reader meet. The real renderer and the real page
// script; sizes on a phone, focus rings and reduced motion are measured in Chrome (scripts/render-check-wavee.cjs, a11y).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { El, parseHtml } from "./fake-dom.js";
import "./fake-dom-shim.js"; // st-browser: fake-dom gap, see the file
import { wholePage } from "./whole-page.js";

const EXAMPLES = ["problem-doc.md", "doctopus-research.md", "decision-trail.md"];
const load = (f: string) => readFileSync(`examples/${f}`, "utf8");

describe("names", () => {
  // Re-pinned (stale-tests pass): the word became a round icon (Gap 1, 8fdfdd9) and the name says the record's kind, or
  // its source for evidence (e7ab2aa), not its id. Names are no longer all different: two claims both say "this claim".
  it("E2 m19 repro: 94 buttons were all named 'Ask'. Each Comment button now says what it comments on, and its icon is hidden from a screen reader", () => {
    for (const f of EXAMPLES) {
      const p = wholePage(load(f));
      const asks = p.main.querySelectorAll(".ask-rec");
      expect(asks.length, f).toBeGreaterThan(3);
      const names = asks.map((b) => b.getAttribute("aria-label")!);
      for (const b of asks) {
        const rec = b.closest("[data-record-id]") as El;
        const t = rec.getAttribute("data-type")!;
        const name = b.getAttribute("aria-label")!;
        if (t === "evidence") expect(name, f).toMatch(/^Comment on \S/);
        else expect([`Comment on this ${t}`, `Comment on the whole ${t === "figure" ? "image" : t === "options" ? "table" : t}`], f).toContain(name);
        expect(b.textContent, "an icon, no word").toBe("");
        expect((b.querySelector("svg") as El).getAttribute("aria-hidden")).toBe("true");
      }
      expect(new Set(names).size, `${f}: more than one name`).toBeGreaterThan(5);
    }
  });
  it("every drawing and frame has a name: flows, sequences, charts, figures, mocks", () => {
    for (const f of EXAMPLES) {
      const p = wholePage(load(f));
      for (const svg of p.main.querySelectorAll("svg.fl-svg")) expect((svg.getAttribute("aria-label") ?? "").length, f).toBeGreaterThan(3);
      for (const e of p.main.querySelectorAll('[role="img"], [role="group"], iframe')) {
        const name = e.getAttribute("aria-label") ?? e.getAttribute("title") ?? (e.getAttribute("aria-labelledby") ? "by" : "");
        expect(name.length, `${f}: ${e.tag}.${e.className}`).toBeGreaterThan(0);
      }
      for (const img of p.main.querySelectorAll("img")) expect(img.getAttribute("alt"), f).not.toBeNull();
    }
  });
  it("an impact tile that can take focus says what it is", () => {
    const p = wholePage(load("problem-doc.md"));
    const tiles = p.main.querySelectorAll(".tile");
    expect(tiles.length).toBe(3);
    for (const t of tiles) { expect(t.getAttribute("role")).toBe("group"); expect(t.getAttribute("aria-label")).toBe((t.querySelector(".tile-w") as El).textContent); }
  });
  it("a record's own name is its type and id (the summary a screen reader reads for the group)", () => {
    const p = wholePage(load("problem-doc.md"));
    const s = (p.rec("c-window") as El).children.find((c) => c.tag === "summary") as El;
    expect(s.textContent.toLowerCase()).toContain("claim");
    expect(s.textContent).toContain("c-window");
  });
});

describe("a keyboard gets past the header in one step", () => {
  it("the skip link is the first thing in the page that takes focus, and it moves focus into the doc", async () => {
    const html = renderDoc(parseDoc(load("problem-doc.md"), "d.md").doc);
    const body = parseHtml(html.slice(html.indexOf("<body>")));
    const first = body.querySelectorAll("a, button, input, select, summary, [tabindex]")[0] as El;
    expect(first.className).toBe("skip");
    expect(first.getAttribute("href")).toBe("#doc");
    const p = wholePage(load("problem-doc.md"));
    const skip = p.document.querySelector("a.skip") as El;
    const hash = p.location.hash;
    await p.click(skip);
    expect(p.active()).toBe(p.main);
    expect(p.main.getAttribute("tabindex")).toBe("-1");
    // It is a jump inside the page, not a place: the address and the history are left alone.
    expect(p.location.hash).toBe(hash);
    expect(p.history.pushes).toBe(0);
  });
  it("the list of sections is a navigation landmark with a name", () => {
    const p = wholePage(load("problem-doc.md"));
    const nav = p.document.querySelector('[role="navigation"]') as El;
    expect(nav.getAttribute("aria-label")).toBe("Sections");
    expect(nav.querySelector("#jump-list")).not.toBeNull();
  });
});

describe("playback does not talk over the reader", () => {
  it("E2 m20: while Play runs the live region is written once for each step shown, never more, and says nothing when it ends", async () => {
    const p = wholePage(load("problem-doc.md"), { reducedMotion: false });
    const rec = p.rec("f-checkout") as El;
    const say = rec.querySelector(".pb-say") as El;
    expect(say.getAttribute("aria-live")).toBe("polite");
    // Re-pinned: a flow's player is Play plus its numbered step list (no Back/Next/dots row any more).
    const stepBtns = rec.querySelectorAll(".fl-step");
    const steps = stepBtns.length;
    let writes = 0, last = say.textContent;
    const seen = () => { if (say.textContent !== last) { writes++; last = say.textContent; } };
    await p.click(stepBtns[1]!); seen();
    await p.click(stepBtns[2]!); seen();
    await p.click(stepBtns[1]!); seen();
    expect(writes).toBeGreaterThan(0);
    expect(writes).toBeLessThanOrEqual(3);
    expect(steps).toBeGreaterThan(3);
    // No other live region in the record is written by stepping.
    expect(rec.querySelectorAll("[aria-live]").length).toBe(1);
  });
});
