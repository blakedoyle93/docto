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
    expect(full).toContain('class="status status-pending"');
    expect(simple).toContain('class="status status-pending"');
    expect(simple).not.toMatch(/<span class="conf[ "]/);
    expect(simple).not.toContain('id="pend-btn"');
  });
  it("hover popovers (the pull register and the id tooltip)", () => {
    expect(full).toContain('class="pulls"');
    expect(simple).not.toContain('class="pulls"');
  });
  it("Ask-with-AI: the per-record Ask button and every highlight action but Comment", () => {
    expect(simple).not.toContain('class="ask-rec"');
    expect(simple).toContain('data-slot="comment"');
    for (const k of ["clarify", "visualise", "evidence"]) expect(simple).not.toContain(`data-slot="${k}"`);
    expect(full).toContain('data-slot="clarify"');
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
  it("one View menu holds both; no separate lens bar or depth row in the page", () => {
    expect(simple).toContain('id="view"');
    const view = /<details class="view" id="view">([\s\S]*?)<\/details>/.exec(simple)![1]!;
    expect(view).toContain('name="lens"');
    expect(view).toContain('data-level="summary"');
    expect(simple.match(/<fieldset class="lens">/g)).toHaveLength(1);
    expect(simple.match(/class="doc-depth"/g)).toHaveLength(1);
  });
});

describe("author mode and a bare render keep the full view", () => {
  it("author sees pending, rings, graph and the rest", () => {
    expect(author).toContain('class="status status-pending"');
    expect(author).toContain('id="why-btn"');
    // The author has the same View control, for the level only: the lens stays a segmented control in the bar.
    expect(/<details class="view" id="view">[\s\S]*?<\/details>/.exec(author)![0]).not.toContain("fieldset");
  });
  it("renderDoc without the option is unchanged", () => {
    expect(full).not.toContain('id="view"');
    expect(full).toContain('class="ask-rec"');
  });
});
