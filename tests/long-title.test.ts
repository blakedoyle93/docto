// RETEST N8: a long unbroken title made the sticky header 390 of 450 px tall at 200% zoom. The header shows at most
// two lines of it (the layout is checked in Chrome by scripts/render-check-wavef.cjs); the whole title is the
// header's tooltip, and when the header cuts it the page shows it in full under the header.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { newDoc } from "../src/edit.js";
import { El, parseHtml } from "./fake-dom.js";
import { wholePage } from "./whole-page.js";

const LONG = "A".repeat(200);
const src = (title: string) => { const r = newDoc({ title, sections: ["a:Alpha"] }); if (!r.ok) throw new Error(r.errors.join("\n")); return r.source; };

describe("a long title in the sticky header", () => {
  it("the header heading carries the whole title as its tooltip, and the page body has it in full", () => {
    const { doc } = parseDoc(src(LONG), "d.md");
    const page = parseHtml(/<body>([\s\S]*)<\/body>/.exec(renderDoc(doc))![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));
    const h1 = page.querySelector("header.bar h1")!;
    expect(h1.getAttribute("title")).toBe(LONG);
    expect(h1.textContent).toBe(LONG);
    expect(page.querySelector(".title-m")!.textContent).toBe(LONG);
    // A title with markup in it is text in both places.
    const odd = parseHtml(/<body>([\s\S]*)<\/body>/.exec(renderDoc(parseDoc(src('A "quoted" <b>title</b>'), "d.md").doc))![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));
    expect(odd.querySelector("header.bar h1")!.getAttribute("title")).toBe('A "quoted" <b>title</b>');
    expect(odd.querySelectorAll("header.bar h1 b")).toEqual([]);
  });

  it("the page script shows the full title under the header exactly while the header cuts it, on load and on resize", () => {
    let h1!: El & { scrollHeight?: number; clientHeight?: number };
    const p = wholePage(src(LONG), { before: (env) => { h1 = (env.document as { querySelector(s: string): El }).querySelector(".bar h1"); h1.scrollHeight = 240; h1.clientHeight = 48; } });
    p.flush();
    const cut = () => p.document.body.classList.contains("title-cut");
    expect(cut()).toBe(true);
    // Wider window: the two lines hold it all.
    h1.scrollHeight = 48;
    p.fire("resize"); p.flush();
    expect(cut()).toBe(false);
    h1.scrollHeight = 96;
    p.fire("resize"); p.flush();
    expect(cut()).toBe(true);
    // On a phone the header has no heading (it is not laid out): nothing is marked, the title is under the bar anyway.
    h1.scrollHeight = 0; h1.clientHeight = 0;
    p.fire("resize"); p.flush();
    expect(cut()).toBe(false);
  });
});
