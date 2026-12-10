// Lane r2-editing (round 2, batches G+H): one test per build item. The real page script against a real author server.
import { describe, it, expect, afterAll } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { wordDiff } from "../src/word-diff.js";
import { El } from "./fake-dom.js";
import { closeAll, openPage, serveDoc, type GuidePage } from "./guide-page.js";

afterAll(closeAll);

const DOC = `---
title: Inline
sections:
  - id: a
    title: Alpha
---

:::claim{id=c-plain section=a audience=po,eng,vis depth=detail status=pending}
A seat hold lasts ten minutes.
:::

:::claim{id=c-ev section=a audience=po,eng,vis depth=detail status=pending}
Holds expire early under load.
:::

:::evidence{id=e1 section=a audience=po,eng,vis depth=detail for=c-ev src="docs/bench.md" status=pending}
The bench shows 4 of 10 holds lost.
:::
`;

const words = (p: GuidePage, id: string) => p.rec(id).querySelector(":scope > .rbody > .body") as El;
const editor = (p: GuidePage, id: string) => p.rec(id).querySelector(":scope > .rbody > .au-inline") as El | null;
async function edit(p: GuidePage, id: string) {
  await words(p, id).fire("click");
  const box = editor(p, id)!;
  return { box, ta: box.querySelector("textarea")! };
}
const open = async (source = DOC) => { const s = await serveDoc(source); return { s, p: await openPage(s, { guide: false }) }; };
const edits = (p: GuidePage) => p.posts("/author/edit");

describe("1. a risky record's preview is its own words, Enter applies, Esc cancels", () => {
  it("wordDiff marks only the changed words, and stays fast on long runs of whitespace", () => {
    expect(wordDiff("Holds expire early under load.", "Holds expire early under any load.")).toEqual([[0, "Holds expire early under "], [1, "any "], [0, "load."]]);
    expect(wordDiff("a b c", "a x c")).toEqual([[0, "a "], [-1, "b"], [1, "x"], [0, " c"]]);
    const t = Date.now();
    for (const ch of ["\n", "\r", "\r\n", " ", " ", " ", "\t"]) wordDiff(ch.repeat(80000) + "a", ch.repeat(80000) + "b" + ch.repeat(80000));
    expect(Date.now() - t).toBeLessThan(2000);
  });
  it("a record with evidence: Cmd+Enter shows struck and underlined words (no source hunk), Enter writes; Esc drops only the preview", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-ev");
    await p.type(a.ta, "Holds expire early under any load.");
    await p.press(a.ta, "keydown", { key: "Enter", metaKey: true });
    expect(edits(p).map((x) => x.body.dry)).toEqual([true]);
    expect(a.box.querySelector(".au-diff")).toBeNull();
    const wd = a.box.querySelector(".au-wdiff")!;
    expect(wd.querySelector("ins")!.textContent).toBe("any ");
    expect(wd.textContent).toBe("Holds expire early under any load.");
    expect(s.read()).toBe(before);
    await p.press(a.ta, "keydown", { key: "Escape" });
    expect(a.box.querySelector(".au-wdiff")).toBeNull();
    expect(editor(p, "c-ev")).not.toBeNull();
    expect(a.ta.value).toBe("Holds expire early under any load.");
    await p.press(a.ta, "keydown", { key: "Enter", metaKey: true });
    await p.press(a.ta, "keydown", { key: "Enter" });
    expect(s.doc().records.find((r) => r.id === "c-ev")!.body).toBe("Holds expire early under any load.");
  });
  it("a plain record saves on blur with no preview", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "A seat hold lasts fifteen minutes.");
    await p.press(a.ta, "focusout", { relatedTarget: p.document.body });
    expect(edits(p).map((x) => x.body.dry)).toEqual([false]);
    expect(s.doc().records.find((r) => r.id === "c-plain")!.body).toBe("A seat hold lasts fifteen minutes.");
  });
});


describe("2. clicking a record does not rewrap its text", () => {
  it("the editor's textarea keeps the paragraph's width: no right padding inside the measure", () => {
    const html = renderDoc(parseDoc(DOC, "d.md").doc, { token: "t", base: "b" });
    expect(html).not.toMatch(/\.au-inline textarea\{padding-right/);
    expect(html).toMatch(/\.au-inline textarea\{display:block;box-sizing:border-box;width:calc\(100% \+ 14px\);[^}]*padding:0 0 0 12px/);
    // No row floor: a two-line claim opens as a two-line box, and fit() sizes it from there.
    expect(html).toContain('"data-au":"inline-text","aria-label":');
    expect(html).not.toContain("Math.max(3,start.split");
  });
});
