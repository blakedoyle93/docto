// Review R6 (docs/research/2026-12-11-iterative-review/review-R6.md), lane r6-polish: one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderDoc } from "../src/render.js";
import { parseHtml, type El } from "./fake-dom.js";
import { parseDoc } from "../src/parse.js";
import { collectLibrary } from "../src/library.js";
import { renderLibrary } from "../src/library-view.js";
import { NOW, claim, docSource, put, tempDir } from "./library-fixtures.js";

const example = (name: string) => {
  const res = parseDoc(readFileSync(`examples/${name}.md`, "utf8"), `${name}.md`);
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
};
const flat = (e: El | null | undefined) => (e?.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const css = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
/** The body of the first `@media (max-width:699px){...}` block, braces balanced. */
const phoneBlock = (s: string) => {
  const at = s.indexOf("@media (max-width:699px){");
  if (at < 0) return "";
  let depth = 0;
  for (let i = s.indexOf("{", at); i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return s.slice(at, i + 1);
  }
  return "";
};

describe("R6-7: library at 390 wraps its filters, Sort on its own line, Needs attention first (P18, P19, P6)", () => {
  const lib = () => {
    const root = tempDir("r6-lib");
    put(root, "a.md", docSource({ title: "Alpha", status: "decided", body: claim("c1", "Unreviewed.", "status=pending") }), "2026-12-05");
    put(root, "b.md", docSource({ title: "Beta", status: "researching" }), "2026-12-05");
    return renderLibrary(collectLibrary(root, { now: NOW }));
  };
  it("Needs attention is the first filter, before the status chips", () => {
    const filt = parseHtml(lib()).querySelector(".lib-filt")!;
    const ids = filt.querySelectorAll("button.fchip").map((b) => b.getAttribute("id") ?? b.getAttribute("data-status"));
    expect(ids[0]).toBe("lib-attn");
  });
  it("under 700px the filter row wraps (no sideways strip) and Sort takes its own line, right aligned", () => {
    const phone = phoneBlock(css(lib()));
    expect(phone).not.toContain("overflow-x:auto");
    expect(phone).not.toContain(".lib-filt .chips{flex-wrap:nowrap}");
    expect(phone).toMatch(/\.lib-sort\{[^}]*flex:1 0 100%;[^}]*justify-content:flex-end/);
  });
});
