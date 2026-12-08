// Click to edit in the author's page: a record's words are edited where they stand, a heading renames its section, and
// nothing else rests on the page (no handles, grips, menus or buttons). The real page script against a real author server.
import { describe, it, expect, afterAll } from "vitest";
import { appendFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { El } from "./fake-dom.js";
import { closeAll, openPage, serveDoc, type GuidePage } from "./guide-page.js";

afterAll(closeAll);

const DOC = `---
title: Inline
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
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

:::claim{id=c-ok section=a audience=po,eng,vis depth=detail status=approved}
Approved text.
:::

:::flow{id=f1 section=b audience=po,eng,vis depth=detail caption="Path" status=pending}
\`\`\`flow
flowchart LR
  A[Client] --> B[Server]
\`\`\`
:::
`;

const words = (p: GuidePage, id: string) => p.rec(id).querySelector(":scope > .rbody > .body") as El;
const editor = (p: GuidePage, id: string) => p.rec(id).querySelector(":scope > .rbody > .au-inline") as El | null;
async function edit(p: GuidePage, id: string) {
  await words(p, id).fire("click");
  const box = editor(p, id)!;
  return { box, ta: box.querySelector("textarea")!, save: p.button("Save", box), cancel: p.button("Cancel", box) };
}
const open = async (source = DOC) => { const s = await serveDoc(source); return { s, p: await openPage(s, { guide: false }) }; };
const edits = (p: GuidePage) => p.posts("/author/edit");

describe("nothing rests on the page but the text itself", () => {
  it("a record has no handle, grip, Edit, Delete or More; a section has no Add or Rename buttons; the bar has no Add record", async () => {
    const { p } = await open();
    expect(p.document.querySelectorAll(".au-handle, .au-grip, .au-ed, .au-rm, .au-btn, .au-add, .au-sec, .au-addrow, .au-pop, .au-slash")).toEqual([]);
    expect(p.document.getElementById("top-add")).toBeNull();
    expect(p.button("Add record")).toBeUndefined();
    expect(edits(p)).toEqual([]);
  });
  it("the page script carries none of the cut features", () => {
    const author = renderDoc(parseDoc(DOC, "d.md").doc, { token: "t", base: "b" });
    for (const gone of ["auHandle", "auGrip", "auPicker", "auSlash", "auDupBox", "auSectionPanel", "auGridInit", "Add to ", "Rename or delete section", "Preview add"]) expect([gone, author.includes(gone)]).toEqual([gone, false]);
    for (const kept of ["auInline", "auEditRec", "auRename", "guideWire"]) expect([kept, author.includes(kept)]).toEqual([kept, true]);
  });
});

describe("click a record's words to edit them in place", () => {
  it("opens the text in a box where the record stands, with the cursor in it, and sends nothing", async () => {
    const { p } = await open();
    const { box, ta } = await edit(p, "c-plain");
    expect(ta.value).toBe("A seat hold lasts ten minutes.");
    expect(p.document.activeElement).toBe(ta);
    expect(p.rec("c-plain").classList.contains("au-editing")).toBe(true);
    // In the record, ahead of its footer.
    expect(box.nextElementSibling!.classList.contains("rec-foot")).toBe(true);
    expect(edits(p)).toEqual([]);
  });
  it("a second click puts the cursor back in the open editor and does not open another", async () => {
    const { p } = await open();
    await edit(p, "c-plain");
    await words(p, "c-plain").fire("click");
    expect(p.rec("c-plain").querySelectorAll(".au-inline")).toHaveLength(1);
  });
  it("a click that ends a text selection (highlighting to ask) is not an edit", async () => {
    // The fake page has a fixed, empty selection: the check is that both click paths ask for it, and that a collapsed one is no selection.
    const js = renderDoc(parseDoc(DOC, "d.md").doc, { token: "t", base: "b" });
    expect(js.match(/if\(auSelected\(\)\)return;/g)).toHaveLength(2);
    expect(js).toContain("s.rangeCount>0&&!s.isCollapsed");
    const { p } = await open();
    await words(p, "c-plain").fire("click");
    expect(editor(p, "c-plain")).not.toBeNull();
  });
  it("a drawing is not edited by clicking it", async () => {
    const { p } = await open();
    await p.rec("f1").querySelector(":scope > .rbody")!.fire("click");
    expect(editor(p, "f1")).toBeNull();
  });
  it("pressing e on a record's row opens the same editor", async () => {
    const { p } = await open();
    const sum = p.rec("c-plain").querySelector(":scope > summary")!;
    await sum.fire("keydown", { key: "e", target: sum });
    expect(editor(p, "c-plain")).not.toBeNull();
  });
  it("Escape and Cancel close an unchanged editor at once and send nothing; focus goes back to the record's row", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    const e = await a.ta.fire("keydown", { key: "Escape" });
    expect(e.defaultPrevented).toBe(true);
    expect(editor(p, "c-plain")).toBeNull();
    expect(p.rec("c-plain").classList.contains("au-editing")).toBe(false);
    expect(p.document.activeElement).toBe(p.rec("c-plain").querySelector(":scope > summary"));
    const b = await edit(p, "c-plain");
    await b.cancel.fire("click");
    expect(editor(p, "c-plain")).toBeNull();
    expect(edits(p)).toEqual([]);
    expect(s.read()).toBe(before);
  });
  it("with changed text, Escape and Cancel ask before discarding, in the editor itself", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "Changed.");
    await a.ta.fire("keydown", { key: "Escape" });
    const ask = () => editor(p, "c-plain")!.querySelector(".au-discard") as El;
    expect(editor(p, "c-plain")).not.toBeNull();
    expect(ask().hidden).toBe(false);
    expect(ask().getAttribute("role")).toBe("alertdialog");
    const keep = ask().querySelectorAll("button").find((x) => x.textContent === "Keep editing") as El;
    const drop = ask().querySelectorAll("button").find((x) => x.textContent === "Discard") as El;
    expect(p.document.activeElement).toBe(keep);
    await keep.fire("click");
    expect(ask().hidden).toBe(true);
    expect(a.ta.value).toBe("Changed.");
    expect(p.document.activeElement).toBe(a.ta);
    await a.cancel.fire("click");
    expect(ask().hidden).toBe(false);
    await keep.fire("keydown", { key: "Escape" });
    expect(ask().hidden).toBe(true);
    expect(editor(p, "c-plain")).not.toBeNull();
    await a.cancel.fire("click");
    await drop.fire("click");
    expect(editor(p, "c-plain")).toBeNull();
    const again = await edit(p, "c-plain");
    expect(again.ta.value).toBe("A seat hold lasts ten minutes.");
    expect(edits(p)).toEqual([]);
    expect(s.read()).toBe(before);
  });
  it("Save writes a plain text change at once, with the base, and reloads", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "A seat hold lasts fifteen minutes.");
    await p.press(a.save);
    expect(edits(p).map((x) => [x.body.op, x.body.dry, typeof x.body.base, x.body.args])).toEqual([["set", false, "string", { id: "c-plain", key: "text", value: "A seat hold lasts fifteen minutes.", raw: "1" }]]);
    expect(s.doc().records.find((r) => r.id === "c-plain")!.body).toBe("A seat hold lasts fifteen minutes.");
    expect(p.reloads).toHaveLength(1);
  });
  it("Save with nothing changed says so and sends nothing", async () => {
    const { p } = await open();
    const a = await edit(p, "c-plain");
    await p.press(a.save);
    expect(a.box.querySelector(".au-note")!.textContent).toBe("Nothing changed.");
    expect(edits(p)).toEqual([]);
  });
  it("a claim that has evidence shows the diff first, and writes only on Apply", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-ev");
    expect(a.box.textContent).not.toContain("Evidence supports this record");
    await p.type(a.ta, "Holds expire early under any load.");
    await p.press(a.save);
    expect(edits(p).map((x) => x.body.dry)).toEqual([true]);
    const diff = a.box.querySelector(".au-diff")!.textContent;
    expect(diff).toContain("-Holds expire early under load.");
    expect(diff).toContain("+Holds expire early under any load.");
    expect(s.read()).toBe(before);
    await p.press(p.button("Apply", a.box));
    expect(s.doc().records.find((r) => r.id === "c-ev")!.body).toBe("Holds expire early under any load.");
    expect(s.doc().records.find((r) => r.id === "e1")!.for).toBe("c-ev");
  });
  it("an approved record goes back to pending, and the diff says so before it is written", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-ok");
    expect(a.box.textContent).toContain("puts it back to Needs your review");
    await p.type(a.ta, "Approved text, reworded.");
    await p.press(a.save);
    expect(a.box.querySelector(".au-diff")!.textContent).toContain("c-ok: was approved, now status=pending");
    expect(s.doc().records.find((r) => r.id === "c-ok")!.status).toBe("approved");
    await p.press(p.button("Apply", a.box));
    const rec = s.doc().records.find((r) => r.id === "c-ok")!;
    expect([rec.body, rec.status]).toEqual(["Approved text, reworded.", "pending"]);
  });
  it("Keep approved keeps the approval, and only an approved record offers it", async () => {
    const { s, p } = await open();
    expect((await edit(p, "c-plain")).box.querySelector('input[type="checkbox"]')).toBeNull();
    const a = await edit(p, "c-ok");
    const keep = a.box.querySelector('input[type="checkbox"]') as El & { checked?: boolean };
    expect(keep.parent!.textContent).toBe("Keep approved");
    keep.checked = true;
    await p.type(a.ta, "Approved text, typo fixed.");
    await p.press(a.save);
    expect(a.box.querySelector(".au-diff")!.textContent).not.toContain("now status=pending");
    await p.press(p.button("Apply", a.box));
    const rec = s.doc().records.find((r) => r.id === "c-ok")!;
    expect([rec.body, rec.status]).toEqual(["Approved text, typo fixed.", "approved"]);
  });
  it("a file that changed under the page is 409: nothing is written and the text stays in the box", async () => {
    const { s, p } = await open();
    appendFileSync(s.file, "\n");
    const changed = s.read();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "A seat hold lasts fifteen minutes.");
    await p.press(a.save);
    expect(a.box.querySelector(".au-err")!.textContent).toContain("the file changed since you loaded it");
    expect(p.button("Reload page", a.box)).toBeDefined();
    expect(a.ta.value).toBe("A seat hold lasts fifteen minutes.");
    expect(s.read()).toBe(changed);
    expect(p.reloads).toEqual([]);
  });
  it("text that would leave its record is refused with the reason and stays in the box", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "ok\n:::\n\n:::decision{id=x section=a}\nsmuggled\n:::");
    await p.press(a.save);
    expect(a.box.querySelector(".au-err")!.textContent).toContain("must not have a line starting with ::");
    expect(s.read()).toBe(before);
    expect(a.ta.value).toContain("smuggled");
  });
});

describe("Delete, offered only while a record is open for editing", () => {
  it("refuses while another record depends on it, and names the dependents", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-ev");
    await p.press(p.button("Delete", a.box));
    expect(a.box.querySelector(".au-err")!.textContent).toContain("cannot delete c-ev: 1 record links to it");
    expect(a.box.querySelector(".au-err")!.textContent).toContain("e1 (evidence for it)");
    expect(s.read()).toBe(before);
  });
  it("shows what goes, and deletes on Apply", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-plain");
    await p.press(p.button("Delete", a.box));
    expect(a.box.querySelector(".au-diff")!.textContent).toContain("-A seat hold lasts ten minutes.");
    expect(s.doc().records.some((r) => r.id === "c-plain")).toBe(true);
    await p.press(p.button("Apply", a.box));
    expect(s.doc().records.map((r) => r.id)).toEqual(["c-ev", "e1", "c-ok", "f1"]);
    expect(edits(p).map((x) => [x.body.op, x.body.dry, typeof x.body.base])).toEqual([["delete", true, "string"], ["delete", false, "string"]]);
  });
});

describe("Undo", () => {
  it("puts back what an inline edit changed, from the kept copy", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "A seat hold lasts fifteen minutes.");
    await p.press(a.save);
    const q = await openPage(s, { guide: false });
    const undo = q.main.querySelector(".au-undo")!;
    expect(undo.textContent).toContain("Last change: set c-plain (in the browser).");
    await q.press(q.button("Undo last change", undo));
    expect(undo.querySelector(".au-diff")!.textContent).toContain("+A seat hold lasts ten minutes.");
    await q.press(q.button("Apply", undo));
    expect(s.read()).toBe(before);
  });
});

describe("the reader's page", () => {
  it("has no editing at all, and a built page carries none of the author's script", async () => {
    const s = await serveDoc(DOC, { author: false });
    const p = await openPage(s, { author: false, guide: false });
    expect(p.main.querySelectorAll(".au-ren, .au-inline, .au-bar")).toEqual([]);
    await words(p, "c-plain").fire("click");
    expect(editor(p, "c-plain")).toBeNull();
    const { doc } = parseDoc(DOC, "d.md");
    const reader = renderDoc(doc);
    const author = renderDoc(doc, { token: "t", base: "b" });
    for (const name of ["guideWire", "auInline", "auRename", "docto-guide", "/author/batch"]) expect([name, reader.includes(name), author.includes(name)]).toEqual([name, false, true]);
  });
});
