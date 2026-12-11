// Review R4 (docs/research/2026-12-11-iterative-review/review-R4.md), lane r4-reading: one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const AUTHOR = { token: "t".repeat(32), base: "b" };
const css = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");

describe("R4-11: a labelled record's label row is the toggle, with the shared chevron", () => {
  for (const mode of ["reader", "author"] as const) {
    it(`no bare plus or minus glyph on a record row (${mode})`, () => {
      const s = css(mode === "author" ? renderDoc(example("doctopus-research"), AUTHOR) : renderDoc(example("doctopus-research")));
      expect(s).not.toMatch(/\.rec\[open\]>summary::after\{content:"\\2212"\}/);
      expect(s).not.toMatch(/\.rec>summary::after\{content:"\+"/);
      // The row's one cue is the shared chevron: two borders, right when shut, down when open.
      expect(s).toMatch(/\.rec>summary::after,[^{]*>\.rtitle::after\{content:"";[^}]*border-width:0 1\.5px 1\.5px 0;[^}]*transform:rotate\(-45deg\)/);
      expect(s).toContain(".rec>summary::after{order:2;margin:0 2px}");
      expect(s).toContain(".rec[open]>summary::after,.rec[open]>summary:not(:has(>.slug))>.rtitle::after{transform:rotate(45deg)}");
      // The open labelled row is a 44px target without moving the text.
      expect(s).toContain('.rec:not(.q):not([data-dstate="superseded"])[open]>summary{min-height:44px;margin:-12px 0 calc(var(--s1) - 12px)}');
      // At 1440 it is not drawn at rest (P7).
      expect(s).toContain("@media (min-width:1000px) and (hover:hover){.rec:not(:hover):not(:focus-within)>summary::after,.rec:not(:hover):not(:focus-within)>summary>.rtitle::after{visibility:hidden}}");
    });
  }
});
