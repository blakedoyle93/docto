// Slice 7: the calm reader view (simple mode) and what author mode keeps.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "examples", "problem-doc.md"), "utf8").replace(/status=approved/, "status=pending");
const d = parseDoc(src, "problem-doc.md").doc;
const simple = renderDoc(d, undefined, { simple: true, standalone: true });
const full = renderDoc(d, undefined, { standalone: true });
const author = renderDoc(d, { token: "t", base: "b" }, { simple: true });

describe("simple mode removes", () => {
  it("confidence rings (the pending mark stays: a reader must see what nobody has approved)", () => {
    expect(full).toContain('class="status status-pending vh"');
    expect(simple).toContain('class="status status-pending vh"');
    expect(simple).not.toMatch(/<span class="conf[ "]/);
    expect(simple).not.toContain('id="pend-btn"');
  });
  it("hover popovers (the pull register and the id tooltip)", () => {
    expect(full).toContain('class="pulls"');
    expect(simple).not.toContain('class="pulls"');
  });
  it("the per-record Comment button; Comment is the only highlight action in both views", () => {
    expect(simple).not.toContain('class="ask-rec"');
    expect(full).toContain('class="ask-rec"');
    for (const page of [simple, full]) {
      expect(page).toContain('data-slot="comment"');
      for (const k of ["clarify", "visualise", "evidence"]) expect(page).not.toContain(`data-slot="${k}"`);
    }
  });
  it("the record graph, contradictions panel and Why we chose this", () => {
    expect(simple).not.toContain('class="graph-panel"');
    expect(simple).not.toContain('class="conns"');
    expect(simple).not.toContain('id="contra-btn"');
    expect(simple).not.toContain('id="why-btn"');
    expect(simple).not.toContain('id="why"');
  });
});

describe("simple mode keeps", () => {
  it("typed records, the lenses, drawings and the decision trail", () => {
    expect(simple).toContain('data-type="problem"');
    expect(simple).toContain('data-type="options"');
    expect(simple).toContain('value="po"');
    expect(simple).toContain('value="eng"');
    if (full.includes('id="trail"')) expect(simple).toContain('id="trail"');
  });
  it("highlight-to-comment: the composer and the page script are still there", () => {
    expect(simple).toContain('id="ask-pop"');
    expect(simple).toContain("function applyAsks");
  });
});

describe("lens and depth are one quiet control", () => {
  it("calm pass 2: the lens is the bar's segmented control and the level is in the Menu; no depth row in the page", () => {
    expect(simple).toContain('id="view"');
    const bar = /<header class="bar">[\s\S]*?<\/header>/.exec(simple)![0];
    expect(bar).toContain('name="lens"');
    expect(simple.match(/<fieldset class="lens">/g)).toHaveLength(1);
    const view = /<div class="view" id="view">([\s\S]*?)<\/div><\/div>/.exec(simple)![1]!;
    expect(view).toContain('data-level="summary"');
    expect(view).not.toContain('name="lens"');
    // The level is in the Menu, which is now the floating launcher outside the bar.
    expect(bar).not.toContain(view);
    const menu = /<div class="hm-pop hm-more-pop" id="more-pop"[\s\S]*$/.exec(simple)![0];
    expect(menu).toContain(view);
    expect(simple.match(/class="doc-depth"/g)).toHaveLength(1);
  });
});

describe("author mode and a bare render keep the full view", () => {
  it("author sees pending, rings, graph and the rest", () => {
    expect(author).toContain('class="status status-pending vh"');
    expect(author).toContain('id="why-btn"');
    // The author has the same level control (in the Menu), for the level only: the lens stays a segmented control in the bar.
    expect(/<div class="view" id="view">[\s\S]*?<\/div><\/div>/.exec(author)![0]).not.toContain("fieldset");
  });
  it("renderDoc without the option is unchanged", () => {
    expect(full).not.toContain('id="view"');
    expect(full).toContain('class="ask-rec"');
  });
});
