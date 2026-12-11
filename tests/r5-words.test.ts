// Review R5 (docs/research/2026-12-11-iterative-review/review-R5.md), lane r5-words: one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderDoc, foldRowLabel } from "../src/render.js";
import { parseHtml, type El } from "./fake-dom.js";
import { parseDoc } from "../src/parse.js";
import { READER_CSS } from "../src/reader.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const AUTHOR = { token: "t".repeat(32), base: "b" };
const flat = (e: El | null | undefined) => (e?.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const css = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");

describe("R5-1: reader prose at 390 has the author's right edge (P1, P18)", () => {
  it("no 44px phone gutter on the reader's main, and no figure pulled back into it", () => {
    const s = css(renderDoc(example("doctopus-research")));
    expect(s).not.toContain("html:not([data-author]) main{padding-right");
    expect(READER_CSS).not.toContain("margin-right:-44px");
  });
});

describe("R5-4: a fold holding one record is named by its opening words (P4, P25)", () => {
  it("one record: its title; two or more: the count and kind", () => {
    expect(foldRowLabel(1, 0, ["claim"], "A cached call costs a tenth")).toBe("Details · A cached call costs a tenth");
    expect(foldRowLabel(2, 0, ["claim", "claim"], "ignored")).toBe("Details · 2 more: claims");
  });
  it("the page has no 'Details · 1 more' row, and the label is clamped to one line", () => {
    const html = renderDoc(example("doctopus-research"));
    const rows = parseHtml(html).querySelectorAll("details.fold > summary .fold-l").map(flat);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => /^Details · 1 more/.test(r))).toEqual([]);
    expect(css(html)).toMatch(/\.fold-l\{[^}]*white-space:nowrap;[^}]*text-overflow:ellipsis/);
  });
});
