// Click to edit in the author's page: a record's words are edited where they stand, a heading renames its section, and
// nothing else rests on the page (no handles, grips, menus or buttons). The real page script against a real author server.
// The editor has no Save row (r2-editing, 2026-12-11): it saves on blur and on Cmd/Ctrl+Enter, Esc cancels, a risky change
// (approved, has evidence, structured body) shows its words first and waits for Apply, and Delete sits behind "..." and
// writes at once with the Undo toast as the way back.
import { describe, it, expect, afterAll } from "vitest";
import { appendFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { El, FakeStorage } from "./fake-dom.js";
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
  return { box, ta: box.querySelector("textarea")! };
}
/** Cmd+Enter in the box: the keyboard's save. */
const save = (p: GuidePage, ta: El) => p.press(ta, "keydown", { key: "Enter", metaKey: true });
/** "..." then its Delete, from the keyboard (a click with no pointer). */
async function del(p: GuidePage, box: El) {
  await p.press(box.querySelector(".au-more")!);
  await p.press(box.querySelector(".au-menu button")!);
}
// One tab: the page and its reloads share a session storage. The fake DOM has no DOMParser, so the page cannot swap the
// changed part in after a write and loads again instead (auDone); `again` is that load.
const open = async (source = DOC) => { const s = await serveDoc(source); const session = new FakeStorage(); return { s, p: await openPage(s, { guide: false, session }), again: () => openPage(s, { guide: false, session }) }; };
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
  it("Escape closes an unchanged editor at once and sends nothing; focus goes back to the record's body, not its row", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    expect(p.button("Save", a.box)).toBeUndefined();
    const e = await a.ta.fire("keydown", { key: "Escape" });
    expect(e.defaultPrevented).toBe(true);
    expect(editor(p, "c-plain")).toBeNull();
    expect(p.rec("c-plain").classList.contains("au-editing")).toBe(false);
    // The body, not the summary: focusing the summary draws the header row and moves the text under the pointer.
    expect(p.document.activeElement).toBe(p.rec("c-plain").querySelector(":scope > .rbody"));
    expect(edits(p)).toEqual([]);
    expect(s.read()).toBe(before);
  });
  it("with changed text, Escape drops what was typed: nothing is asked, nothing is sent", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "Changed.");
    await p.press(a.ta, "keydown", { key: "Escape" });
    expect(editor(p, "c-plain")).toBeNull();
    expect(p.document.querySelectorAll(".au-discard")).toEqual([]);
    const again = await edit(p, "c-plain");
    expect(again.ta.value).toBe("A seat hold lasts ten minutes.");
    expect(edits(p)).toEqual([]);
    expect(s.read()).toBe(before);
  });
  it("Cmd+Enter writes a plain text change at once, with the base, and the page shows it", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "A seat hold lasts fifteen minutes.");
    await save(p, a.ta);
    expect(edits(p).map((x) => [x.body.op, x.body.dry, typeof x.body.base, x.body.args])).toEqual([["set", false, "string", { id: "c-plain", key: "text", value: "A seat hold lasts fifteen minutes.", raw: "1" }]]);
    expect(s.doc().records.find((r) => r.id === "c-plain")!.body).toBe("A seat hold lasts fifteen minutes.");
    expect(p.reloads).toHaveLength(1);
  });
  it("saving with nothing changed closes the editor and sends nothing", async () => {
    const { p } = await open();
    const a = await edit(p, "c-plain");
    await save(p, a.ta);
    expect(editor(p, "c-plain")).toBeNull();
    expect(edits(p)).toEqual([]);
  });
  it("a claim that has evidence shows the changed words first, and writes only on Apply", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-ev");
    expect(a.box.textContent).not.toContain("Evidence supports this record");
    await p.type(a.ta, "Holds expire early under any load.");
    await save(p, a.ta);
    expect(edits(p).map((x) => x.body.dry)).toEqual([true]);
    expect(a.box.textContent).toContain("Not saved yet.");
    const wd = a.box.querySelector(".au-wdiff")!;
    expect(wd.querySelectorAll("ins").map((x) => x.textContent)).toEqual(["any "]);
    expect(s.read()).toBe(before);
    await p.press(p.button("Apply", a.box));
    expect(s.doc().records.find((r) => r.id === "c-ev")!.body).toBe("Holds expire early under any load.");
    expect(s.doc().records.find((r) => r.id === "e1")!.for).toBe("c-ev");
  });
  it("an approved record goes back to pending, and the preview says so before it is written", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-ok");
    await p.type(a.ta, "Approved text, reworded.");
    await save(p, a.ta);
    expect(a.box.textContent).toContain("Not saved yet. Saving takes its approval off.");
    expect(s.doc().records.find((r) => r.id === "c-ok")!.status).toBe("approved");
    await p.press(p.button("Apply", a.box));
    const rec = s.doc().records.find((r) => r.id === "c-ok")!;
    expect([rec.body, rec.status]).toEqual(["Approved text, reworded.", "pending"]);
  });
  it("Keep approved keeps the approval, and only an approved record's preview offers it", async () => {
    const { s, p } = await open();
    const plain = await edit(p, "c-plain");
    expect((plain.box.querySelector(".au-keep") as El).hidden).toBe(true);
    await p.press(plain.ta, "keydown", { key: "Escape" });
    const a = await edit(p, "c-ok");
    const row = a.box.querySelector(".au-keep") as El;
    const keep = row.querySelector('input[type="checkbox"]') as El & { checked?: boolean };
    expect(row.textContent).toBe("Keep approved");
    // Not offered until there is a change to keep it through.
    expect(row.hidden).toBe(true);
    await p.type(a.ta, "Approved text, typo fixed.");
    await save(p, a.ta);
    expect(row.hidden).toBe(false);
    keep.checked = true;
    await p.press(keep, "change");
    expect(a.box.textContent).toContain("Not saved yet.");
    expect(a.box.textContent).not.toContain("takes its approval off");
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
    await save(p, a.ta);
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
    await save(p, a.ta);
    expect(a.box.querySelector(".au-err")!.textContent).toContain("must not have a line starting with ::");
    expect(s.read()).toBe(before);
    expect(a.ta.value).toContain("smuggled");
  });
});

describe("Delete, offered only while a record is open for editing", () => {
  it("is behind the ... in the open editor, and nowhere else", async () => {
    const { p } = await open();
    expect(p.document.querySelectorAll(".au-more, .au-menu")).toEqual([]);
    const a = await edit(p, "c-plain");
    expect((a.box.querySelector(".au-menu") as El).hidden).toBe(true);
    await p.press(a.box.querySelector(".au-more")!);
    expect(a.box.querySelector(".au-menu button")!.textContent).toBe("Delete claim");
  });
  it("refuses while its own evidence depends on it, in plain words, and offers to delete it with its sources", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-ev");
    await del(p, a.box);
    await p.idle();
    const said = a.box.querySelector(".au-refused")!;
    expect(said.textContent).toContain("This claim has 1 source.");
    // No ids in what is said (P22).
    expect(said.textContent).not.toMatch(/c-ev|e1/);
    expect(s.read()).toBe(before);
    await p.press(p.button("Delete with its sources", a.box));
    expect(s.doc().records.map((r) => r.id)).toEqual(["c-plain", "c-ok", "f1"]);
  });
  it("deletes at once, with no preview: the Undo toast is the way back", async () => {
    const { s, p, again } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    await del(p, a.box);
    expect(s.doc().records.map((r) => r.id)).toEqual(["c-ev", "e1", "c-ok", "f1"]);
    expect(edits(p).map((x) => [x.body.op, x.body.dry, typeof x.body.base])).toEqual([["delete", false, "string"]]);
    const q = await again();
    const toast = q.document.querySelector(".au-undo") as El;
    // After a load the toast is worded from the kept copy's name ("Deleted."); swapped in place it says "Claim deleted.".
    expect(toast.querySelector(".au-why")!.textContent).toBe("Deleted.");
    // A change this load did not make is shown before it is undone.
    await q.press(q.button("Undo", toast));
    expect(toast.querySelector(".au-diff")!.textContent).toContain("+A seat hold lasts ten minutes.");
    await q.press(q.button("Apply", toast));
    expect(s.read()).toBe(before);
  });
});

describe("Undo", () => {
  it("puts back what an inline edit changed, from the kept copy", async () => {
    const { s, p, again } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "A seat hold lasts fifteen minutes.");
    await save(p, a.ta);
    expect(s.read()).not.toBe(before);
    const q = await again();
    const toast = q.document.querySelector(".au-undo") as El;
    expect(toast.querySelector(".au-why")!.textContent).toBe("Edit saved.");
    await q.press(q.button("Undo", toast));
    expect(toast.querySelector(".au-diff")!.textContent).toContain("+A seat hold lasts ten minutes.");
    await q.press(q.button("Apply", toast));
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
