// Lane r2-editing (round 2, batches G+H): one test per build item. The real page script against a real author server.
import { describe, it, expect, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { wordDiff } from "../src/word-diff.js";
import { runOp } from "../src/edit.js";
import { listUndo, writeWithUndo } from "../src/undo.js";
import { takeVersion, versionsReport } from "../src/versions.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authorScript } from "../src/author-client.js";
import { announceSlack } from "../src/announce.js";
import { ASK_CSS, askHtml, askScript } from "../src/ask-client.js";
import { patchReview, readReview, type Review } from "../src/reviews.js";
import { agentScript } from "../src/agent-client.js";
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

describe("3. the Undo toast speaks plain words; the stored what stays the server's key", () => {
  it("auWhatSay turns each stored what into plain words, with no ids", async () => {
    const js = authorScript();
    const src = js.slice(js.indexOf("function auWhatSay"), js.indexOf("function auUndoBox"));
    const say = new Function(src + "; return auWhatSay;")() as (w: string) => string;
    expect(say("set c-plain (in the browser)")).toBe("Edit saved.");
    expect(say("sign off 38 records (in the browser)")).toBe("Approved 38 records.");
    expect(say("sign off 1 record (in the browser)")).toBe("Approved 1 record.");
    expect(say("delete c-x (in the browser)")).toBe("Deleted.");
    expect(say("3 edits (in the browser)")).toBe("3 edits saved.");
    expect(say("rename section a (in the browser)")).toBe("Section renamed.");
    expect(say("agent wrote c-x")).toBe("The doc changed outside this page.");
    expect(js).toContain('text:"Undo","aria-label":"Undo: "');
    expect(js).not.toContain('text:"Undo last change"');
  });
  it("a plain edit still keeps its copy under the server's key", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-plain");
    await p.type(a.ta, "A seat hold lasts fifteen minutes.");
    await p.press(a.ta, "focusout", { relatedTarget: p.document.body });
    expect(listUndo(s.file)[0]!.what).toBe("set c-plain (in the browser)");
  });
  it("the toast's CSS is one 44px row on the text's edge, no wider than the measure", () => {
    const html = renderDoc(parseDoc(DOC, "d.md").doc, { token: "t", base: "b" });
    expect(html).toMatch(/\.au-undo\{[^}]*left:var\(--toast-x,var\(--edge\)\)[^}]*min-height:44px[^}]*max-width:min\(var\(--measure\)/);
  });
});

describe("4. the editor's controls are named by type and first words, not the record id", () => {
  it("box, text, ... and Delete say 'claim: A seat hold lasts ten minutes.'", async () => {
    const { p } = await open();
    const a = await edit(p, "c-plain");
    const nm = "claim: A seat hold lasts ten minutes.";
    expect(a.box.getAttribute("aria-label")).toBe("Edit " + nm);
    expect(a.ta.getAttribute("aria-label")).toBe("Text of " + nm);
    expect(a.box.querySelector(".au-more")!.getAttribute("aria-label")).toBe("More for " + nm);
    expect(a.box.querySelector(".au-menu button")!.getAttribute("aria-label")).toBe("Delete " + nm);
    for (const el of a.box.querySelectorAll("[aria-label]")) expect(el.getAttribute("aria-label")).not.toContain("c-plain");
  });
});

describe("5. comment marks: outline glyph, count only past one, 'open' in name and label, thread ahead of a chart's key", () => {
  const html = renderDoc(parseDoc(DOC, "d.md").doc, {});
  it("the hover dot and the keyboard button are outline marks on the paper, hidden under an open Menu", () => {
    expect(html).toMatch(/\.el-dot\{position:fixed;[^}]*border:1px solid var\(--hair\);[^}]*background:var\(--paper\);color:var\(--ink\)/);
    expect(html).toMatch(/\.ask-rec\{[^}]*background:var\(--paper\);color:var\(--ink\)/);
    expect(html).toContain("body:has(.hm-pop:not([hidden])) .el-dot{display:none}");
  });
  it("a part's badge is the comment glyph; the number shows only when there is more than one", () => {
    expect(html).toContain("if(n>1)b.append(String(n));");
    expect(html).toMatch(/\.el-n\{[^}]*background:var\(--paper\);color:var\(--ink\)/);
  });
  it("every count says 'open': the chip's name, the outline's and Jump's counts, the section picker", () => {
    for (const gone of ['" need action', '" needs action', '"Nothing needs action', 'need action)"']) expect([gone, html.includes(gone)]).toEqual([gone, false]);
    expect(html).toContain('c.setAttribute("aria-label",k+" open")');
  });
  it("at 390 the whole-record dot sits on the source line; a chart's caption and key give way to the thread", () => {
    expect(html).toContain(':scope > .rbody > .src-wrap, :scope > .rbody > .rec-foot');
    expect(html).toContain('n.style.transform=sh?"translateY("');
  });
});

describe("6. one disclosure glyph; Show less only where text was cut", () => {
  const html = renderDoc(parseDoc(DOC, "d.md").doc, {});
  it("one chevron rule for source chips, folds and a chart's data table; no triangle character left", () => {
    // The one rule grew to every fold row (r3-polish 3, 2e049c2): step, timeline and question-log folds share it.
    expect(html).toContain(":is(.ev-chip,.fold>summary,.rec .ch-data>summary,.pb-fold>summary,.tl-d>summary,.qlog>summary)::before{");
    expect(html).not.toContain('.ev-chip::before{content:"\\25B8"');
    expect(html).not.toMatch(/\.fold>summary::before\{content/);
  });
  it("a jump uncaps a record only when its text is cut, and the button sits on the left edge at its own width", () => {
    expect(html).toContain('if(bd&&(bd.scrollHeight||0)>(bd.clientHeight||0)+2){rec.setAttribute("data-uncap","1")');
    expect(html).toMatch(/\.ev-more\{display:block;justify-self:start;width:fit-content;text-align:left/);
  });
});

describe("7. 'approved' is the one review word on the author side", () => {
  it("the share message says approved, and does not repeat the status line's 'All records approved'", () => {
    const all = parseDoc(DOC.replace(/status=pending/g, "status=approved"), "d.md").doc;
    const msg = announceSlack(all);
    expect(msg).toContain("All 3 records approved");
    expect(msg.match(/approved/gi)!.length).toBe(1);
    expect(announceSlack(parseDoc(DOC, "d.md").doc)).toContain("3 of 3 records not approved yet");
  });
  it("the page script has no 'signed off' words left", () => {
    expect(authorScript()).not.toMatch(/signed it off|signs it off/);
  });
});

describe("8. docs match the page; dead pending rules are gone", () => {
  const html = renderDoc(parseDoc(DOC, "d.md").doc, {});
  it("no forced-colours, print or section-count rule for the removed dashed amber mark", () => {
    expect(html).not.toContain('.rec[data-status="pending"]{border-left-color:CanvasText}');
    expect(html).not.toContain('.rec[data-status="pending"]{print-color-adjust:exact');
    expect(html).not.toContain(".sec-pend{");
  });
  it("DESIGN.md and PLAN.md say the rule was removed and use 'approved'", () => {
    const design = readFileSync(new URL("../DESIGN.md", import.meta.url), "utf8");
    const plan = readFileSync(new URL("../docs/PLAN.md", import.meta.url), "utf8");
    expect(design).toContain("The dashed amber gutter rule was removed on purpose");
    expect(design).not.toContain("it carries a dashed amber 2px rule hanging in the left gutter");
    expect(plan).toContain('The Menu has one row "N of M approved"');
    expect(plan).not.toContain("N not signed off");
  });
});

describe("9. the ... menu's Delete: quiet popover, red words that say what goes, no underline or fill at rest", () => {
  it("reads 'Delete claim', and a pointer click does not move focus onto it", async () => {
    const { p } = await open();
    const a = await edit(p, "c-plain");
    const more = a.box.querySelector(".au-more")!;
    await p.press(more, "click", { detail: 1 });
    const del = a.box.querySelector(".au-menu button")!;
    expect(del.textContent).toBe("Delete claim");
    expect(p.document.activeElement).not.toBe(del);
  });
  it("no underline at rest; the ring only on keyboard focus", () => {
    const html = renderDoc(parseDoc(DOC, "d.md").doc, { token: "t", base: "b" });
    expect(html).toMatch(/\.au-inline \.au-menu button\{[^}]*text-decoration:none/);
    expect(html).toMatch(/\.au-inline \.au-menu\{[^}]*border:1px solid var\(--hair\)/);
    expect(html).not.toMatch(/\.au-inline \.au-menu button:hover,\.au-inline \.au-menu button:focus-visible\{[^}]*underline/);
  });
});

describe("10. one highlight action: no Ask, a question is a comment", () => {
  it("no Ask button on the author, reader or static row; Comment stays, and its box ticks itself on '?'", () => {
    for (const a of [true, false]) expect(askHtml(a)).not.toContain('data-slot="ask"');
    expect(askHtml(false)).toContain('data-slot="comment"');
    const html = renderDoc(parseDoc(DOC, "d.md").doc, { token: "t", base: "b" });
    expect(html).not.toContain("function showAsk");
    expect(html).toContain('if(moreMode==="comment"&&!needsTouched&&!needsBox.checked&&moreText.value.includes("?")){needsBox.checked=true;}');
  });
});

describe("11. no approval stamp on a record; the author's ... menu says it once", () => {
  const APPROVED = DOC.replace("id=c-plain section=a audience=po,eng,vis depth=detail status=pending", "id=c-plain section=a audience=po,eng,vis depth=detail status=approved approved_by=\"Dana Lee\" approved_on=2026-12-07");
  it("the reader page has no Approval fold and no visible stamp; the id's title keeps it", () => {
    const html = renderDoc(parseDoc(APPROVED, "d.md").doc, undefined, { standalone: true });
    expect(html).not.toContain('class="appr-d"');
    expect(html).not.toContain(">Approved by Dana Lee on 2026-12-07<");
    expect(html).toContain('title="Approved by Dana Lee on 2026-12-07"');
  });
  it("the author page keeps the node hidden, and the ... menu words it as the header does: 'Approved by Dana Lee, 7 Dec 2026'", () => {
    const html = renderDoc(parseDoc(APPROVED, "d.md").doc, { token: "t", base: "b" });
    expect(html).toContain('<span class="appr" hidden>Approved by Dana Lee on 2026-12-07</span>');
    const js = authorScript();
    const src = js.slice(js.indexOf("function auApprLine"), js.indexOf("function auInline("));
    const line = new Function(src + "; return auApprLine;")() as (rec: unknown) => string;
    const rec = (t: string) => ({ querySelector: () => ({ textContent: t }) });
    expect(line(rec("Approved by Dana Lee on 2026-12-07"))).toBe("Approved by Dana Lee, 7 Dec 2026");
    expect(line(rec("Approved on 2026-12-07"))).toBe("Approved 7 Dec 2026");
    expect(line(rec("Approved by Dana"))).toBe("Approved by Dana");
    expect(js).toContain('if(ap)menu.append(auEl("p",{class:"au-appr",text:ap}));\n  menu.append(del);');
  });
  it("the author's header says who approved once, as the reader's does", () => {
    const all = DOC.replace(/status=pending/g, 'status=approved approved_by="Dana Lee" approved_on=2026-12-07');
    const html = renderDoc(parseDoc(all, "d.md").doc, { token: "t", base: "b" });
    // R4-1 (12656dc): the one approver folds into the status slot's count, the same line on both pages.
    expect(html).toContain('<span class="sl-p">All 3 approved by Dana Lee, 7 Dec 2026</span>');
    expect(renderDoc(parseDoc(all, "d.md").doc, {})).toContain('<span class="sl-p">All 3 approved by Dana Lee, 7 Dec 2026</span>');
  });
});

describe("12. 'N to review' leaves out the author's own approvals and edits", () => {
  const js = agentScript();
  const src = js.slice(js.indexOf("function agReviewN"), js.indexOf("// What the pill says now"));
  const n = (auVer: unknown, items: number, queue = false, marks = 0) =>
    (new Function("auVer", "auVerItems", "auQueueOn", "auMarkItems", src + "; return agReviewN();"))(auVer, () => new Array(items).fill({}), () => queue, () => new Array(marks).fill({})) as number;
  it("38 changes the page itself made (Approve all) are 0 to review; 3 from outside are 3", () => {
    expect(n({ ref: { who: "page" } }, 38)).toBe(0);
    expect(n({ ref: { who: "outside" } }, 3)).toBe(3);
  });
  it("a report asked for right after the page's own write (before the watcher has seen it) says the page wrote it", () => {
    const dir = mkdtempSync(join(tmpdir(), "r2e-ver-"));
    const file = join(dir, "d.md");
    writeFileSync(file, DOC);
    takeVersion(file, DOC, "outside");
    const after = DOC.replace(/status=pending/g, "status=approved");
    writeWithUndo(file, DOC, after, "sign off 3 records (in the browser)");
    expect(versionsReport(file, after, null).ref!.who).toBe("page");
    const outside = after + "\n";
    writeFileSync(file, outside);
    expect(versionsReport(file, outside, null).ref!.who).toBe("outside");
  });
  it("the queue (an agent's review, records changed since approved) is counted as before", () => {
    expect(n({ ref: { who: "page" }, review: true }, 5, true, 2)).toBe(2);
  });
});

describe("14. a resolved thread folds to one line: 'Resolved by NAME, DAY'", () => {
  const base = { id: "r1", doc: "d", created: "2026-12-01T10:00:00Z", reader: "Mara", kind: "comment", text: "Why?", status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } } as unknown as Review;
  it("a resolve stamps when (and who, when the caller knows); a reopen takes both off", () => {
    const at = new Date("2026-12-11T09:00:00Z");
    const done = patchReview(base, { status: "resolved", resolvedBy: "Sam" }, at);
    expect(done.ok && [done.review.resolved_on, done.review.resolved_by]).toEqual(["2026-12-11T09:00:00.000Z", "Sam"]);
    const page = patchReview(base, { status: "resolved" }, at);
    expect(page.ok && [page.review.resolved_on, page.review.resolved_by]).toEqual(["2026-12-11T09:00:00.000Z", undefined]);
    const back = patchReview((done as { review: Review }).review, { status: "pending" }, at);
    expect(back.ok && [back.review.resolved_on, back.review.resolved_by]).toEqual([undefined, undefined]);
    expect(readReview({ ...base, resolved_on: 5 }, "r1")).toBe("resolved_on is not text");
  });
  it("the card's one line says who and when; the thread opens on a click (CSS hides the rest only while closed)", () => {
    const js = askScript();
    const src = js.slice(js.indexOf("function resolvedLine"), js.indexOf("function cardState"));
    const line = new Function(src + "; return resolvedLine;")() as (a: unknown) => string;
    const y = new Date().getFullYear();
    expect(line({ resolved_by: "Sam", resolved_on: `${y}-12-11T09:00:00Z` })).toBe("Resolved by Sam, 11 Dec");
    expect(line({ resolved_on: `${y}-12-11T09:00:00Z` })).toBe("Resolved 11 Dec");
    expect(line({ resolved_by: "Sam", resolved_on: "2025-03-02T09:00:00Z" })).toBe("Resolved by Sam, 2 Mar 2025");
    expect(line({})).toBe("Resolved");
    const css = ASK_CSS;
    expect(css).toContain('.query[data-state="resolved"][data-open="0"] .q-tg>:not(.q-tick,.q-res){display:none}');
    expect(css).toContain('.query[data-state="resolved"][data-open="1"] .q-res{display:none}');
  });
});

describe("15. a refused delete in plain words, with one action: Delete with its sources", () => {
  it("edit.ts: with-evidence deletes the record and its evidence in one write; refused when anything else points at either", () => {
    const one = runOp(DOC, "d.md", "delete", { id: "c-ev", "with-evidence": "1" });
    expect(one.ok).toBe(true);
    const left = parseDoc((one as { source: string }).source, "d.md").doc.records.map((r) => r.id);
    expect(left).toEqual(["c-plain"]);
    expect(runOp(DOC, "d.md", "delete", { id: "c-ev" }).ok).toBe(false);
    const linked = DOC.replace("A seat hold lasts ten minutes.", "A seat hold lasts ten minutes, see [this](#c-ev).");
    expect(runOp(linked, "d.md", "delete", { id: "c-ev", "with-evidence": "1" }).ok).toBe(false);
    const evLinked = DOC.replace("A seat hold lasts ten minutes.", "A seat hold lasts ten minutes, see [bench](#e1).");
    expect(runOp(evLinked, "d.md", "delete", { id: "c-ev", "with-evidence": "1" }).ok).toBe(false);
    const att = runOp(DOC, "d.md", "delete", { id: "c-ev", "with-evidence": "1" }, { attached: (id: string) => (id === "e1" ? ["comment r1"] : []) });
    expect(att.ok).toBe(false);
  });
  it("the page says 'This claim has 1 source.' (no ids, no red box), and its one button deletes both in one write", async () => {
    const { s, p } = await open();
    const a = await edit(p, "c-ev");
    await p.press(a.box.querySelector(".au-menu button")!, "click");
    const said = a.box.querySelector(".au-refused")!;
    expect(a.box.querySelector(".au-err")).toBeNull();
    expect(said.querySelector(".au-note")!.textContent).toBe("This claim has 1 source.");
    expect(said.textContent).not.toContain("e1");
    const go = said.querySelector("button.au-delall")!;
    expect(go.textContent).toBe("Delete with its sources");
    await p.press(go, "click");
    expect(s.doc().records.map((r) => r.id)).toEqual(["c-plain"]);
    expect(listUndo(s.file).length).toBe(1);
    expect(edits(p).filter((x) => !x.body.dry).map((x) => [x.body.op, x.body.args])).toEqual([["delete", { id: "c-ev" }], ["delete", { id: "c-ev", "with-evidence": "1" }]]);
  });
});
