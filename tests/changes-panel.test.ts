// S15b: the Changes item in the Menu is in the author page (hidden until there is something) and in no reader page.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { CALM_SRC } from "./calm-fixture.js";

const render = (author?: { token: string; base: string }) => renderDoc(parseDoc(CALM_SRC, "d.md").doc, author, { standalone: true });

describe("changes panel", () => {
  it("the author page has a hidden mi-versions item, readers have none", () => {
    expect(render({ token: "t", base: "b" })).toMatch(/id="mi-versions" hidden>Changes</);
    expect(render()).not.toContain("mi-versions");
  });
  it("S15c: rows fold open in place, no Show button, the head carries aria-expanded", () => {
    const page = render({ token: "t", base: "b" });
    expect(page).not.toContain('text:"Show"');
    expect(page).toContain("au-chead");
    expect(page).toMatch(/au-chead[^\n]*"aria-expanded"/);
  });
});
