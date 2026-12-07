// RETEST N8: a long unbroken title made the sticky header 390 of 450 px tall at 200% zoom. Calm pass 2: the title is no
// longer in the bar at all (the bar is one 56px row whatever the title), it is the page's one h1 in the body, set in
// full and wrapped (the layout is checked in Chrome in tests/calm-chrome.test.ts and a11y-fixes.test.ts).
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { newDoc } from "../src/edit.js";
import { parseHtml } from "./fake-dom.js";

const LONG = "A".repeat(200);
const src = (title: string) => { const r = newDoc({ title, sections: ["a:Alpha"] }); if (!r.ok) throw new Error(r.errors.join("\n")); return r.source; };
const body = (title: string) => parseHtml(/<body>([\s\S]*)<\/body>/.exec(renderDoc(parseDoc(src(title), "d.md").doc))![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));

describe("a long title", () => {
  it("is in the page body in full, once, and not in the bar", () => {
    const page = body(LONG);
    expect(page.querySelector("header.bar h1")).toBeNull();
    expect(page.querySelector(".doc-head h1")!.textContent).toBe(LONG);
    expect(page.querySelectorAll("h1")).toHaveLength(1);
    expect(page.querySelector(".title-m")).toBeNull();
  });
  it("a title with markup in it is text", () => {
    const odd = body('A "quoted" <b>title</b>');
    expect(odd.querySelector(".doc-head h1")!.textContent).toBe('A "quoted" <b>title</b>');
    expect(odd.querySelectorAll(".doc-head h1 b")).toEqual([]);
  });
});
