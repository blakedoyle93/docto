// One view, page script: the script parses, carries no lens or depth code, and a jump opens folds and the sources chip.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

const page = (): string => renderDoc(parseDoc(readFileSync("examples/doctopus-research.md", "utf8"), "doctopus-research.md").doc);
const scripts = (html: string): string[] => [...html.matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? "");

describe("page script, one view", () => {
  it("every inline script parses", () => {
    const all = scripts(page());
    expect(all.length).toBeGreaterThan(0);
    for (const s of all) expect(() => new Function(s)).not.toThrow();
  });

  it("carries none of the lens or depth code", () => {
    const js = scripts(page()).join("\n");
    for (const gone of ["applyDepth", "readerDepth", "secPlan", "showLens", "LENSES", "applyLens", "DKEY", "levelOf", "syncDoc"]) expect(js).not.toContain(gone);
    expect(js).not.toContain(".lens input");
  });

  it("a jump opens every ancestor fold and the owner's sources chip", () => {
    const js = scripts(page()).join("\n");
    expect(js).toContain('details.fold');
    expect(js).toContain('classList.contains("evidence")');
  });

  it("print opens every fold and the stylesheet opens them with no script", () => {
    const html = page();
    expect(scripts(html).join("\n")).toContain("details.fold,details.rec");
    expect(html).toContain(".fold::details-content{content-visibility:visible");
  });

  it("the read line and the empty-section count look inside a fold", () => {
    expect(scripts(page()).join("\n")).toContain(":scope > .fold > .fold-body > .rec");
  });
});
