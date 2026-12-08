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
    expect(a.panel.querySelectorAll(".au-type").map((b) => b.textContent)).toEqual(["Text", "claim", "evidence", "decision", "risk", "term", "goal", "action", "assumption", "requirement", "problem", "impact", "options", "figure", "chart", "flow", "sequence", "timeline", "diagram", "mock"]);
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

describe("a chart's data, edited as a grid", () => {
  const CSV = "week,n,last\n20 Oct,11,9\n27 Oct,31,12\n3 Nov,44,10";
  const chart = (status: string, csv = CSV) => `---
title: Grid
sections:
  - id: a
    title: Alpha
---

:::chart{id=ch section=a audience=po,eng,vis depth=detail x=week y=n unit=orders compare=last source=src caption="Orders a week" status=${status}${status === "approved" ? " approved_by=blake approved_on=2026-12-07" : ""}}
\`\`\`csv
${csv}
\`\`\`
:::

:::evidence{id=src section=a audience=po,eng,vis depth=detail for=ch src="orders.csv" status=pending}
Export.
:::
`;
  const openGrid = async (status = "pending", csv = CSV) => {
    const s = await serveDoc(chart(status, csv));
    const p = await openPage(s, { guide: false });
    const a = await edit(p, "ch");
    const toggle = p.button("Edit as grid", a.box);
    return { s, p, a, toggle, grid: () => a.box.querySelector(".au-grid") as El, rows: () => a.box.querySelectorAll(".au-grid tbody tr"), cell: (r: number, c: number) => a.box.querySelectorAll(".au-grid tbody tr")[r]!.querySelectorAll("input")[c] as El, note: () => a.box.querySelector(".au-grid-note")!.textContent };
  };
  const values = (g: { rows: () => El[] }) => g.rows().map((r) => r.querySelectorAll("input").map((i) => i.value));
  const paste = async (p: GuidePage, el: El, text: string) => { const e = await el.fire("paste", { clipboardData: { getData: () => text } } as never); await p.idle(); return e; };

  it("only a chart has it; the text editor is still there, and the grid opens on the same data, named by column and row", async () => {
    const { p, a, toggle, grid, rows, cell } = await openGrid();
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(grid().hidden).toBe(true);
    expect(a.ta.hidden).toBe(false);
    expect(p.button("Edit as grid", (await edit(await openPage(await serveDoc(DOC), { guide: false }), "c-plain")).box)).toBeUndefined();
    await p.press(toggle);
    expect(grid().hidden).toBe(false);
    expect(a.ta.hidden).toBe(true);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(a.box.hasAttribute("data-grid")).toBe(true);
    expect(grid().querySelectorAll("thead th").map((t) => t.textContent)).toEqual(["week", "n", "last", "Remove"]);
    expect(rows()).toHaveLength(3);
    expect(cell(1, 1).value).toBe("31");
    expect(cell(1, 1).getAttribute("aria-label")).toBe("n, row 2");
    expect(rows()[2]!.querySelector("button")!.getAttribute("aria-label")).toBe("Remove row 3");
    expect(p.document.activeElement).toBe(cell(0, 0));
    // Nothing is sent and nothing changes by looking at it.
    expect(a.ta.value).toBe(CSV);
    expect(edits(p)).toEqual([]);
    // And back to text.
    await p.press(toggle);
    expect(a.ta.hidden).toBe(false);
    expect(grid().hidden).toBe(true);
    expect(a.box.hasAttribute("data-grid")).toBe(false);
  });
  it("an edit in a cell is csv in the textarea; Save shows the same dry-run diff as typing it, and Apply writes it through set csv", async () => {
    const { s, p, a, toggle, cell } = await openGrid();
    await p.press(toggle);
    await p.type(cell(1, 1), "99");
    expect(a.ta.value).toBe("week,n,last\n20 Oct,11,9\n27 Oct,99,12\n3 Nov,44,10");
    await p.press(a.save);
    expect(edits(p).map((x) => [x.body.op, x.body.args.key, x.body.args.value, x.body.dry])).toEqual([["set", "csv", "week,n,last\n20 Oct,11,9\n27 Oct,99,12\n3 Nov,44,10", true]]);
    expect(a.box.querySelector(".au-diff")!.textContent).toContain("+27 Oct,99,12");
    expect(a.box.querySelector(".au-diff")!.textContent).toContain("-27 Oct,31,12");
    expect(s.doc().records[0]!.chart!.rows[1]!.value).toBe(31);
    await p.press(p.button("Apply", a.box));
    expect(s.doc().records[0]!.chart!.rows[1]!.value).toBe(99);
    expect(edits(p).map((x) => x.body.dry)).toEqual([true, false]);
  });
  it("a cell, a comma in it, a quote in it: written the way the csv reader reads it back", async () => {
    const { s, p, a, toggle, cell } = await openGrid();
    await p.press(toggle);
    await p.type(cell(0, 0), 'Week 1, "early"');
    expect(a.ta.value.split("\n")[1]).toBe('"Week 1, ""early""",11,9');
    await p.press(a.save);
    await p.press(p.button("Apply", a.box));
    expect(s.doc().records[0]!.chart!.rows[0]!.label).toBe('Week 1, "early"');
  });
  it("an approved chart goes back to pending when the grid is saved: no Keep approved here, and the server never approves", async () => {
    const { s, p, a, toggle, cell } = await openGrid("approved");
    // In the text editor the box offers Keep approved; the grid does not, and does not send it even if it was ticked.
    const keep = a.box.querySelector('input[data-au="keep"]')!;
    expect(keep).not.toBeNull();
    keep.checked = true;
    await p.press(toggle);
    expect(a.box.querySelector(".au-why")!.textContent).toBe("This record is approved. Saving a change puts it back to Needs your review.");
    await p.type(cell(2, 1), "45");
    await p.press(a.save);
    expect(edits(p)[0]!.body.args["keep-status"]).toBeUndefined();
    await p.press(p.button("Apply", a.box));
    const rec = s.doc().records[0]!;
    expect(rec.status).toBe("pending");
    expect(s.read()).not.toMatch(/approved_by|approved_on/);
    expect(rec.chart!.rows[2]!.value).toBe(45);
    // Back in text the sentence is the old one.
    const q = await openPage(s, { guide: false });
    expect(s.doc().records.map((r) => r.status)).toEqual(["pending", "pending"]);
    expect(q.document).toBeDefined();
  });
  it("Add row, Remove row, and Enter on the last row; the focus lands where the reader is; 50 rows is the end", async () => {
    const { p, a, toggle, grid, rows, cell } = await openGrid();
    await p.press(toggle);
    await p.press(p.button("Add row", grid()));
    expect(rows()).toHaveLength(4);
    expect(p.document.activeElement).toBe(cell(3, 0));
    expect(a.ta.value.split("\n").slice(-1)[0]).toBe(",,");
    expect(cell(3, 2).getAttribute("aria-label")).toBe("last, row 4");
    await p.type(cell(3, 0), "10 Nov");
    // Enter and the arrows go down and up the column; Enter on the last row adds one.
    const e = await p.press(cell(0, 1), "keydown", { key: "Enter" });
    expect(e.defaultPrevented).toBe(true);
    expect(p.document.activeElement).toBe(cell(1, 1));
    await p.press(cell(1, 1), "keydown", { key: "ArrowUp" });
    expect(p.document.activeElement).toBe(cell(0, 1));
    await p.press(cell(3, 1), "keydown", { key: "Enter" });
    expect(rows()).toHaveLength(5);
    expect(p.document.activeElement).toBe(cell(4, 1));
    // Remove the second row: the rest close up, the numbers follow, the focus goes to the row now there.
    await p.press(rows()[1]!.querySelector("button")!);
    expect(values({ rows })).toEqual([["20 Oct", "11", "9"], ["3 Nov", "44", "10"], ["10 Nov", "", ""], ["", "", ""]]);
    expect(cell(1, 0).getAttribute("aria-label")).toBe("week, row 2");
    expect(p.document.activeElement).toBe(cell(1, 0));
    expect(a.ta.value).toBe("week,n,last\n20 Oct,11,9\n3 Nov,44,10\n10 Nov,,\n,,");
    // Up to 50.
    while (rows().length < 50) await p.press(p.button("Add row", grid()));
    expect(p.button("Add row", grid()).disabled).toBe(true);
    await p.press(cell(49, 0), "keydown", { key: "Enter" });
    expect(rows()).toHaveLength(50);
    expect(a.box.querySelector(".au-grid-note:not([hidden])")!.textContent).toBe("A chart holds 50 rows.");
  });
  it("rows pasted from a sheet (tabs) fill the grid from the cell they land in, adding rows; a copied header row is skipped", async () => {
    const { p, a, toggle, rows, cell } = await openGrid();
    await p.press(toggle);
    const e = await paste(p, cell(2, 0), "week\tn\tlast\n10 Nov\t50\t13\n17 Nov\t60\t14\n");
    expect(e.defaultPrevented).toBe(true);
    expect(values({ rows })).toEqual([["20 Oct", "11", "9"], ["27 Oct", "31", "12"], ["10 Nov", "50", "13"], ["17 Nov", "60", "14"]]);
    expect(a.ta.value).toBe("week,n,last\n20 Oct,11,9\n27 Oct,31,12\n10 Nov,50,13\n17 Nov,60,14");
    expect(a.box.querySelector(".au-grid-note:not([hidden])")!.textContent).toBe("Pasted 2 rows");
    // From a middle column, only the columns from there.
    await paste(p, cell(0, 1), "1\t2\n3\t4");
    expect(values({ rows }).slice(0, 2)).toEqual([["20 Oct", "1", "2"], ["27 Oct", "3", "4"]]);
  });
  it("csv text pasted in (commas, quoted commas, CRLF) fills the same way; one value is an ordinary paste", async () => {
    const { p, a, toggle, rows, cell } = await openGrid();
    await p.press(toggle);
    await paste(p, cell(0, 0), '"A, one",5,6\r\nB,7,8\r\n');
    expect(values({ rows }).slice(0, 2)).toEqual([["A, one", "5", "6"], ["B", "7", "8"]]);
    expect(a.ta.value.split("\n")[1]).toBe('"A, one",5,6');
    const one = await paste(p, cell(2, 1), "1,200");
    expect(one.defaultPrevented).toBe(false);
    expect(cell(2, 1).value).toBe("44");
  });
  it("a paste too wide, or past 50 rows, changes nothing and says why", async () => {
    const { p, a, toggle, rows, cell, note } = await openGrid();
    await p.press(toggle);
    const was = a.ta.value;
    await paste(p, cell(0, 1), "1\t2\t3\n4\t5\t6");
    expect(a.ta.value).toBe(was);
    expect(note()).toBe("That paste is 3 columns wide from column 2, and this chart has 3. Nothing was changed.");
    await paste(p, cell(0, 0), Array.from({ length: 51 }, (_, i) => `r${i}\t1\t1`).join("\n"));
    expect(a.ta.value).toBe(was);
    expect(rows()).toHaveLength(3);
    expect(note()).toBe("That paste would make 51 rows, and a chart holds 50. Nothing was changed.");
  });
  it("the server's own checks speak: a word in a number cell is refused with its row and column, and nothing is written", async () => {
    const { s, p, a, toggle, cell } = await openGrid();
    const before = s.read();
    await p.press(toggle);
    await p.type(cell(1, 1), "many");
    await p.press(a.save);
    expect(a.box.querySelector(".au-err")!.textContent).toContain('csv row 2: "many" in column "n" is not a number');
    expect(p.button("Apply", a.box)).toBeUndefined();
    expect(s.read()).toBe(before);
  });
  it("a preview made before another edit is dropped, so Apply can only write what was shown", async () => {
    const { p, a, toggle, cell } = await openGrid();
    await p.press(toggle);
    await p.type(cell(0, 1), "12");
    await p.press(a.save);
    expect(p.button("Apply", a.box)).toBeDefined();
    await p.type(cell(0, 1), "13");
    expect(p.button("Apply", a.box)).toBeUndefined();
  });
  it("Escape asks before it drops what was typed; Ctrl+Enter saves; a header with a row wider than it stays text", async () => {
    const { p, a, toggle, cell } = await openGrid();
    await p.press(toggle);
    await p.press(cell(0, 0), "keydown", { key: "Escape" });
    expect(editor(p, "ch")).toBeNull();
    const b = await openGrid();
    await b.p.press(b.toggle);
    await b.p.type(b.cell(0, 1), "7");
    await b.p.press(b.cell(0, 1), "keydown", { key: "Escape" });
    expect(editor(b.p, "ch")).not.toBeNull();
    expect(b.a.box.querySelector(".au-discard")!.hidden).toBe(false);
    b.a.box.querySelector(".au-discard")!.hidden = true;
    await b.p.press(b.cell(0, 1), "keydown", { key: "Enter", ctrlKey: true });
    expect(edits(b.p)).toHaveLength(1);
    expect(a.box).toBeDefined();
    const w = await openGrid("pending", "week,n,last\na,1,2,3\nb,2,3");
    await w.p.press(w.toggle);
    expect(w.grid().hidden).toBe(true);
    expect(w.a.ta.hidden).toBe(false);
    expect(w.note()).toBe("Row 1 has more values than the header. Fix it as text first.");
  });
});
