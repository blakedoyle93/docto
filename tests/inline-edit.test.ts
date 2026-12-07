// Inline editing in the author's page (research 12 slice 5): edit a record's text where it stands, add a record from
// a picker per section, delete, undo. The real page script against a real author server.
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

const foot = (p: GuidePage, id: string, cls: string) => p.rec(id).querySelector(`:scope > .rbody > .rec-foot > .${cls}`) as El;
const editor = (p: GuidePage, id: string) => p.rec(id).querySelector(":scope > .rbody > .au-inline") as El | null;
async function edit(p: GuidePage, id: string) {
  await foot(p, id, "au-ed").fire("click");
  const box = editor(p, id)!;
  return { box, ta: box.querySelector("textarea")!, save: p.button("Save", box), cancel: p.button("Cancel", box) };
}
const open = async (source = DOC) => { const s = await serveDoc(source); return { s, p: await openPage(s, { guide: false }) }; };
const edits = (p: GuidePage) => p.posts("/author/edit");

describe("Edit: a record's text, in place", () => {
  it("every record has an Edit button that opens its text in a box where the record stands", async () => {
    const { p } = await open();
    for (const id of ["c-plain", "c-ev", "e1", "c-ok", "f1"]) expect([id, foot(p, id, "au-ed").textContent, foot(p, id, "au-ed").getAttribute("aria-label")]).toEqual([id, "Edit", `Edit ${id}`]);
    const { box, ta } = await edit(p, "c-plain");
    expect(ta.value).toBe("A seat hold lasts ten minutes.");
    expect(p.document.activeElement).toBe(ta);
    expect(p.rec("c-plain").classList.contains("au-editing")).toBe(true);
    expect(foot(p, "c-plain", "au-ed").getAttribute("aria-expanded")).toBe("true");
    // In the record, ahead of its footer.
    expect(box.nextElementSibling!.classList.contains("rec-foot")).toBe(true);
    expect(edits(p)).toEqual([]);
  });
  it("Escape and Cancel close an unchanged editor at once and send nothing", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await edit(p, "c-plain");
    const e = await a.ta.fire("keydown", { key: "Escape" });
    expect(e.defaultPrevented).toBe(true);
    expect(editor(p, "c-plain")).toBeNull();
    expect(p.rec("c-plain").classList.contains("au-editing")).toBe(false);
    // The Edit link is not drawn in the author view; focus goes back to the record's handle.
    expect(p.document.activeElement).toBe(p.rec("c-plain").querySelector(":scope > summary .au-handle"));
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
    expect(ask().textContent).toContain("Discard what you typed?");
    const keep = ask().querySelectorAll("button").find((x) => x.textContent === "Keep editing") as El;
    const drop = ask().querySelectorAll("button").find((x) => x.textContent === "Discard") as El;
    expect(p.document.activeElement).toBe(keep);
    // Keep editing: the text is still there and focus is back in it.
    await keep.fire("click");
    expect(ask().hidden).toBe(true);
    expect(a.ta.value).toBe("Changed.");
    expect(p.document.activeElement).toBe(a.ta);
    // Escape on the question is "keep editing" too: two presses never lose text.
    await a.cancel.fire("click");
    expect(ask().hidden).toBe(false);
    await keep.fire("keydown", { key: "Escape" });
    expect(ask().hidden).toBe(true);
    expect(editor(p, "c-plain")).not.toBeNull();
    // The Edit button again asks as well, and Discard closes.
    await foot(p, "c-plain", "au-ed").fire("click");
    expect(ask().hidden).toBe(false);
    await drop.fire("click");
    expect(editor(p, "c-plain")).toBeNull();
    // The Edit link is not drawn in the author view; focus goes back to the record's handle.
    expect(p.document.activeElement).toBe(p.rec("c-plain").querySelector(":scope > summary .au-handle"));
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
    expect(a.box.textContent).toContain("Evidence supports this record");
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
    expect(a.box.textContent).toContain("puts it back to Pending review");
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
  it("a drawing's Edit is its source, checked like the add command", async () => {
    const { s, p } = await open();
    const a = await edit(p, "f1");
    expect(a.box.classList.contains("au-mono")).toBe(true);
    expect(a.ta.value).toBe("flowchart LR\n  A[Client] --> B[Server]");
    await p.type(a.ta, "flowchart LR\n  A[Client] --> B[API]");
    await p.press(a.save);
    expect(edits(p).map((x) => [x.body.args.key, x.body.dry])).toEqual([["source", true]]);
    await p.press(p.button("Apply", a.box));
    expect(s.doc().records.find((r) => r.id === "f1")!.flowSource).toContain("B[API]");
    const q = await openPage(s, { guide: false });
    const b = await edit(q, "f1");
    await q.type(b.ta, "not a flow");
    await q.press(b.save);
    expect(b.box.querySelector(".au-err")).not.toBeNull();
    expect(s.doc().records.find((r) => r.id === "f1")!.flowSource).toContain("B[API]");
  });
});

describe("Delete", () => {
  it("refuses while another record depends on it, and names the dependents", async () => {
    const { s, p } = await open();
    const before = s.read();
    await p.press(foot(p, "c-ev", "au-rm"));
    const box = p.rec("c-ev").querySelector(":scope > .rbody > .au-inline")!;
    expect(box.querySelector(".au-err")!.textContent).toContain("cannot delete c-ev: 1 record links to it");
    expect(box.querySelector(".au-err")!.textContent).toContain("e1 (evidence for it)");
    expect(p.button("Apply", box)).toBeUndefined();
    expect(s.read()).toBe(before);
  });
  it("shows what goes, and deletes on Apply", async () => {
    const { s, p } = await open();
    await p.press(foot(p, "c-plain", "au-rm"));
    const box = p.rec("c-plain").querySelector(":scope > .rbody > .au-inline")!;
    expect(box.querySelector(".au-diff")!.textContent).toContain("-A seat hold lasts ten minutes.");
    expect(s.doc().records.some((r) => r.id === "c-plain")).toBe(true);
    await p.press(p.button("Apply", box));
    expect(s.doc().records.map((r) => r.id)).toEqual(["c-ev", "e1", "c-ok", "f1"]);
    expect(edits(p).map((x) => [x.body.op, x.body.dry, typeof x.body.base])).toEqual([["delete", true, "string"], ["delete", false, "string"]]);
  });
});

describe("Add: a record picker for each section", () => {
  const picker = async (p: GuidePage, section: string) => {
    const sec = p.main.querySelectorAll(".doc-section").find((x) => x.getAttribute("data-section") === section)!;
    await sec.querySelector(".au-add")!.fire("click");
    const panel = sec.querySelector(".au-pick")!;
    const pick = async (kind: string) => { await panel.querySelectorAll(".au-type").find((b) => b.getAttribute("data-kind") === kind)!.fire("click"); };
    const fields = () => panel.querySelectorAll("[data-au]").find((x) => x.getAttribute("data-au") === "fields")!.querySelectorAll("input,textarea,select");
    return { sec, panel, pick, fields };
  };
  it("offers every record type, and the fields of the one picked", async () => {
    const { p } = await open();
    const a = await picker(p, "a");
    expect(a.sec.querySelector(".au-add")!.textContent).toBe("Add to Alpha");
    expect(a.panel.querySelectorAll(".au-type").map((b) => b.textContent)).toEqual(["Text", "claim", "evidence", "decision", "risk", "term", "goal", "problem", "impact", "options", "figure", "chart", "flow", "sequence", "timeline", "diagram", "mock"]);
    await a.pick("flow");
    expect(a.panel.querySelectorAll(".au-type").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent)).toEqual(["flow"]);
    expect(a.fields().map((f) => f.tagName)).toEqual(["INPUT", "TEXTAREA"]);
    expect(a.fields()[1]!.parent!.textContent).toContain("Flow source");
    await a.pick("evidence");
    // In a section, evidence has to say what it supports: the section's claims and decisions.
    const sel = a.fields().find((f) => f.tagName === "SELECT")!;
    expect(sel.querySelectorAll("option").map((o) => o.getAttribute("value"))).toEqual(["c-plain", "c-ev", "c-ok"]);
  });
  it("previews the new record, then adds it at the end of that section as pending", async () => {
    const { s, p } = await open();
    const before = s.read();
    const a = await picker(p, "a");
    await a.pick("risk");
    await p.type(a.fields()[0]!, "The bank may change its hold window.");
    await p.press(p.button("Preview add", a.panel));
    expect(a.panel.querySelector(".au-diff")!.textContent).toContain("+The bank may change its hold window.");
    expect(s.read()).toBe(before);
    await p.press(p.button("Apply", a.panel));
    const recs = s.doc().records.filter((r) => r.section === "a");
    expect([recs.at(-1)!.type, recs.at(-1)!.body, recs.at(-1)!.status]).toEqual(["risk", "The bank may change its hold window.", "pending"]);
    expect(edits(p).map((x) => [x.body.op, x.body.dry, typeof x.body.base])).toEqual([["add-risk", true, "string"], ["add-risk", false, "string"]]);
  });
  it("a drawing's source is checked before anything is written", async () => {
    const { s, p } = await open();
    const before = s.read();
    const b = await picker(p, "b");
    await b.pick("sequence");
    await p.type(b.fields()[0]!, "Calls");
    await p.type(b.fields()[1]!, "participants A, B\nA->>B: hello\n:::\n:::claim{id=x section=b}");
    await p.press(p.button("Preview add", b.panel));
    expect(b.panel.querySelector(".au-err")).not.toBeNull();
    expect(p.button("Apply", b.panel)).toBeUndefined();
    expect(s.read()).toBe(before);
    await p.type(b.fields()[1]!, "participants A, B\nA->>B: hello");
    await p.press(p.button("Preview add", b.panel));
    await p.press(p.button("Apply", b.panel));
    expect(s.doc().records.at(-1)!.type).toBe("sequence");
  });
  it("the author bar adds to any section, one with no records too", async () => {
    const s = await serveDoc("---\ntitle: Empty\nsections:\n  - id: a\n    title: Alpha\n  - id: z\n    title: Zed\n---\n");
    const p = await openPage(s, { guide: false });
    await p.button("Add record").fire("click");
    const bar = p.main.querySelector(".au-bar")!;
    const sel = bar.querySelectorAll("select").find((x) => x.getAttribute("data-au") === "add-section")!;
    expect(sel.querySelectorAll("option").map((o) => o.getAttribute("value"))).toEqual(["a", "z"]);
    sel.value = "z";
    await sel.fire("change");
    const panel = bar.querySelector(".au-pick")!;
    await panel.querySelectorAll(".au-type").find((b) => b.getAttribute("data-kind") === "claim")!.fire("click");
    await p.type(panel.querySelector("textarea")!, "First words.");
    await p.press(p.button("Preview add", panel));
    await p.press(p.button("Apply", panel));
    expect(s.doc().records.map((r) => [r.type, r.section, r.body])).toEqual([["claim", "z", "First words."]]);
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
  it("has no Edit, Delete or Add, and a built page carries none of the author's script", async () => {
    const s = await serveDoc(DOC, { author: false });
    const p = await openPage(s, { author: false, guide: false });
    expect(p.main.querySelectorAll(".au-ed, .au-rm, .au-add, .au-bar, .au-btn")).toEqual([]);
    const { doc } = parseDoc(DOC, "d.md");
    const reader = renderDoc(doc);
    const author = renderDoc(doc, { token: "t", base: "b" });
    for (const name of ["guideWire", "auInline", "auPicker", "docto-guide", "/author/batch"]) expect([name, reader.includes(name), author.includes(name)]).toEqual([name, false, true]);
  });
});
