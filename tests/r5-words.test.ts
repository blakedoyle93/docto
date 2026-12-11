// Review R5 (docs/research/2026-12-11-iterative-review/review-R5.md), lane r5-words: one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";
import { READER_CSS } from "../src/reader.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const AUTHOR = { token: "t".repeat(32), base: "b" };
const css = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");

describe("R5-1: reader prose at 390 has the author's right edge (P1, P18)", () => {
  it("no 44px phone gutter on the reader's main, and no figure pulled back into it", () => {
    const s = css(renderDoc(example("doctopus-research")));
    expect(s).not.toContain("html:not([data-author]) main{padding-right");
    expect(READER_CSS).not.toContain("margin-right:-44px");
  });
});
