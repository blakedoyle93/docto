// Wave E 3 (user testing P2 M9, E2 M8 and m1): paper gets every record on the page opened, and gets it back as it was.
// The page's own script runs here; what the print stylesheet does to it is measured in Chrome
// (scripts/render-check-wavee.cjs, print), where a stylesheet can be asked what it computed.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { LIGHT_PALETTE, renderDoc } from "../src/render.js";
import { wholePage } from "./whole-page.js";

const HEAD = `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n`;
const SRC = `${HEAD}:::claim{id=c-open section=s}\nOpen on screen.\n:::\n\n:::claim{id=c-shut section=s visibility=collapsed}\nA title row on screen.\n:::\n\n:::claim{id=c-deep section=s depth=appendix visibility=collapsed}\nAn appendix title row.\n:::\n`;

describe("printing opens what is on the page, and closes it again", () => {
  it("E2 m1 repro: a record that is a title row on screen is open on paper, an appendix one too (one view: no level hides it)", () => {
    const p = wholePage(SRC);
    expect([p.rec("c-open")!.open, p.rec("c-shut")!.open, p.rec("c-deep")!.open]).toEqual([true, false, false]);
    expect(p.visible("c-deep")).toBe(true);
    p.fire("beforeprint");
    expect([p.rec("c-open")!.open, p.rec("c-shut")!.open, p.rec("c-deep")!.open]).toEqual([true, true, true]);
    p.fire("afterprint");
    expect([p.rec("c-open")!.open, p.rec("c-shut")!.open, p.rec("c-deep")!.open]).toEqual([true, false, false]);
  });
  it("a record the reader closed themselves is opened for paper and closed again; one they opened stays open", () => {
    const p = wholePage(SRC);
    p.rec("c-open")!.open = false;
    p.fire("beforeprint");
    p.fire("beforeprint"); // Chrome can fire it twice (the dialog, then the job)
    expect(p.rec("c-open")!.open).toBe(true);
    p.fire("afterprint");
    expect(p.rec("c-open")!.open).toBe(false);
    p.rec("c-shut")!.open = true;
    p.fire("beforeprint"); p.fire("afterprint");
    expect(p.rec("c-shut")!.open).toBe(true);
  });
  it("every example: after beforeprint no record on the page is closed", () => {
    for (const f of ["problem-doc.md", "doctopus-research.md", "decision-trail.md"]) {
      const p = wholePage(readFileSync(`examples/${f}`, "utf8"));
      p.fire("beforeprint");
      const shut = p.main.querySelectorAll("details.rec").filter((r) => !r.open && !r.closest("[hidden]")).map((r) => r.getAttribute("data-record-id"));
      expect(shut, f).toEqual([]);
    }
  });
});

describe("the record graph on paper", () => {
  it("P2 M9 repro: page 1 was the record graph. Printing no longer opens it; a reader who has it open keeps it open", () => {
    const p = wholePage(readFileSync("examples/problem-doc.md", "utf8"));
    const panel = p.document.querySelector(".graph-panel") as unknown as { open: boolean };
    expect(panel.open).toBe(false);
    p.fire("beforeprint");
    expect(panel.open, "a closed graph stays closed (the print sheet leaves a closed one out)").toBe(false);
    p.fire("afterprint");
    panel.open = true;
    p.fire("beforeprint"); p.fire("afterprint");
    expect(panel.open).toBe(true);
  });
});

// What paper looks like is asserted in a browser, with the print media emulated: scripts/render-check-wavee.cjs print
// (every palette colour computes to the light one from a dark screen, no control prints, records open, nothing cut,
// links carry their address, breaks). This suite cannot launch a browser (Playwright is not a dependency of the
// package), so what stays here is one tripwire on the sheet's shape, named as that.
describe("the print stylesheet (a tripwire on its shape; the behaviour is in the render check)", () => {
  const html = renderDoc(parseDoc(SRC, "d.md").doc);
  const css = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
  const print = css.slice(css.lastIndexOf("@media print{"));
  it("is the last block in the sheet, so it wins on order, and gives paper every colour the light palette defines", () => {
    expect(css.trimEnd().endsWith(print.trimEnd())).toBe(true);
    const names = [...LIGHT_PALETTE.matchAll(/(--[\w-]+):/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(15);
    // Every variable the dark theme sets is set back.
    const dark = /\[data-theme="dark"\]\{([^}]*)\}/.exec(css)![1]!;
    for (const v of [...dark.matchAll(/(--[\w-]+):/g)].map((m) => m[1]!)) expect(names, v).toContain(v);
    for (const n of names) expect(print.split("}")[0], n).toContain(`${n}:`);
  });
});
