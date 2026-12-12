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
  it("confidence rings; and no reader page carries the pending mark (review state is the author's, U2b)", () => {
    expect(full).not.toContain('class="status status-pending');
    expect(simple).not.toContain('class="status status-pending');
    expect(simple).not.toMatch(/<span class="conf[ "]/);
    expect(simple).not.toContain('id="pend-btn"');
  });
  it("hover popovers: the pull register left every view with the one draw (7230697)", () => {
    for (const page of [simple, full, author]) expect(page).not.toContain('class="pulls"');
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
  it("typed records, drawings and the decision trail; there is no lens control to keep", () => {
    expect(simple).toContain('data-type="problem"');
    expect(simple).toContain('data-type="options"');
    expect(simple).not.toContain('name="lens"');
    if (full.includes('id="trail"')) expect(simple).toContain('id="trail"');
  });
  it("highlight-to-comment: the composer and the page script are still there", () => {
    expect(simple).toContain('id="ask-pop"');
    expect(simple).toContain("function applyAsks");
  });
});

describe("author mode and a bare render keep the full view", () => {
  it("author sees pending, rings, graph and the rest", () => {
    expect(author).toContain('class="status status-pending vh"');
    // The Why view is in the page (opened from its address, #view=why); its bar button and the level control are gone.
    expect(author).toContain('id="why"');
    expect(author).toContain('class="graph-panel"');
    expect(author).not.toContain('id="view"');
  });
  it("renderDoc without the option is unchanged", () => {
    expect(full).not.toContain('id="view"');
    expect(full).toContain('class="ask-rec"');
  });
});
