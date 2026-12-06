// Guided authoring in the page (research 12 slice 4): the author's real page script against a real author server.
import { describe, it, expect, afterAll } from "vitest";
import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { listUndo } from "../src/undo.js";
import { GUIDE_STEPS, runBatch, templateDoc } from "../src/guide.js";
import { FakeStorage } from "./fake-dom.js";
import { SKELETON, closeAll, openPage, serveDoc } from "./guide-page.js";

afterAll(closeAll);

describe("the interview", () => {
  it("opens from ?guide=1 on the first step: eight steps, the step's questions, what good looks like", async () => {
    const p = await openPage(await serveDoc());
    // Every reviews call the page makes names the doc the page shows.
    expect(p.sent.filter((x) => x.url === "/reviews").map((x) => x.headers["x-docto-doc"])).toEqual(["d.md"]);
    expect(p.document.documentElement.hasAttribute("data-guide")).toBe(true);
    expect(p.guide().querySelector("nav")!.getAttribute("aria-label")).toBe("Steps");
    expect(p.steps().map((b) => b.querySelector(".gd-sn")!.textContent)).toEqual(["Problem", "Impact", "Audit", "Research", "Options", "Mock", "Decide", "Share"]);
    expect(p.steps().map((b) => b.getAttribute("aria-current"))).toEqual(["step", null, null, null, null, null, null, null]);
    expect(p.guide().querySelectorAll(".gd-q h4").map((h) => h.textContent)).toEqual(GUIDE_STEPS[0]!.slots.map((s, i) => `${i + 1}. ${s.q}`));
    expect(p.guide().querySelector(".gd-good")!.textContent).toContain("What good looks like");
    expect(p.guide().querySelector(".gd-good")!.textContent).toContain(GUIDE_STEPS[0]!.good);
    expect(p.guide().querySelector(".gd-kick")!.textContent).toBe("Step 1 of 8");
  });
  it("is not on the page until asked for; the author bar opens it and Reader view leaves it", async () => {
    const p = await openPage(await serveDoc(), { guide: false });
    expect(p.document.getElementById("guide")).toBeNull();
    await p.button("Guided steps").fire("click");
    expect(p.guide()).not.toBeNull();
    expect(p.document.documentElement.hasAttribute("data-guide")).toBe(true);
    await p.gd("exit").fire("click");
    expect(p.document.getElementById("guide")).toBeNull();
    expect(p.document.documentElement.hasAttribute("data-guide")).toBe(false);
  });
  it("shows every unanswered question as a Not yet researched block, in the form and in the preview, until it is answered", async () => {
    const p = await openPage(await serveDoc());
    expect(p.guide().querySelectorAll(".gd-q").map((q) => q.getAttribute("data-state"))).toEqual(["gap", "gap", "gap", "gap"]);
    expect(p.chip("g-problem-job")).toBe("Not yet researched");
    const gaps = () => p.gd("gaps").querySelectorAll(".gd-gap");
    expect(gaps()).toHaveLength(4);
    expect(gaps()[1]!.textContent).toBe("Not yet researched" + GUIDE_STEPS[0]!.slots[1]!.q);
    expect(p.steps()[0]!.querySelector(".gd-sc")!.textContent).toBe("0/4 · 4 gaps");
    await p.fill(p.field("g-problem-job"), "Buy twelve seats for the team in one checkout.");
    expect(p.chip("g-problem-job")).toBe("Typed, not applied");
    expect(gaps().map((g) => g.getAttribute("data-gap"))).toEqual(["g-problem", "g-problem-steps", "g-problem-cost"]);
    expect(p.steps()[0]!.querySelector(".gd-sc")!.textContent).toBe("0/4 · 3 gaps");
  });
  it("template text is not an answer: it reads as not yet written, counts as a gap and leaves the meter at zero", async () => {
    const tpl = templateDoc("problem", { title: "Seats", now: new Date("2026-12-07T10:00:00Z") });
    if (!tpl.ok) throw new Error("x");
    const s = await serveDoc(tpl.source);
    const p = await openPage(s);
    expect(p.gd("meter").querySelector("b")!.textContent).toBe("0 of 8 steps have a record");
    expect(p.gd("meter").querySelector("small")!.textContent).toContain("Template text does not count");
    expect(p.chip("g-problem")).toBe("Template text, not yet written");
    expect(p.q("g-problem").getAttribute("data-state")).toBe("template");
    // The placeholder is shown as a hint, not as the author's words.
    expect(p.field("g-problem").value).toBe("");
    expect(p.field("g-problem").placeholder).toContain("Replace this with the customer's own words.");
    expect(p.steps()[0]!.querySelector(".gd-sc")!.textContent).toBe("0/4 · 4 gaps");
    expect(p.gd("gaps").querySelectorAll(".gd-gap").map((g) => g.querySelector("b")!.textContent)).toContain("Template text, not yet written");
    // Writing it makes it an answer.
    await p.fill(p.field("g-problem"), "We picked 12 seats and were charged for 1.");
    expect(p.chip("g-problem")).toBe("Edited, not applied");
    await p.press(p.gd("preview-btn"));
    await p.press(p.gd("apply"));
    expect(s.doc().records.find((r) => r.id === "g-problem")!.extra.template).toBeUndefined();
    const again = await openPage(s);
    expect(again.chip("g-problem")).toBe("Saved, pending review");
    expect(again.gd("meter").querySelector("b")!.textContent).toBe("1 of 8 steps have a record");
  });
  it("the meter counts steps that have a record and says it does not measure quality", async () => {
    const s = await serveDoc();
    const p = await openPage(s);
    expect(p.gd("meter").querySelector("b")!.textContent).toBe("0 of 8 steps have a record");
    expect(p.gd("meter").querySelector("progress")!.getAttribute("value")).toBe("0");
    expect(p.gd("meter").querySelector("small")!.textContent).toContain("It does not say whether they are right or enough");
    await p.fill(p.field("g-problem-job"), "Buy twelve seats.");
    await p.press(p.gd("preview-btn"));
    await p.press(p.gd("apply"));
    const again = await openPage(s);
    expect(again.gd("meter").querySelector("b")!.textContent).toBe("1 of 8 steps have a record");
    expect(again.gd("meter").querySelector("progress")!.getAttribute("value")).toBe("1");
  });
});

describe("answers become pending records, one diff and one write a step", () => {
  it("Preview changes shows one combined diff and writes nothing; Apply writes the step once", async () => {
    const s = await serveDoc();
    const before = s.read();
    const p = await openPage(s);
    await p.fill(p.field("g-problem"), "We picked 12 seats and were charged for 1.");
    await p.fill(p.field("g-problem-job"), "Buy twelve seats for the team in one checkout.");
    expect(p.gd("apply").hidden).toBe(true);
    await p.press(p.gd("preview-btn"));
    const diff = p.gd("result").querySelector(".au-diff")!.textContent;
    expect(diff).toContain("+:::problem{id=g-problem section=problem");
    expect(diff).toContain("+:::goal{id=g-problem-job section=problem");
    expect(p.gd("result").textContent).toContain("Preview only, nothing written yet. 2 edits, applied together");
    expect(s.read()).toBe(before);
    expect(p.gd("apply").hidden).toBe(false);
    await p.press(p.gd("apply"));
    expect(p.reloads).toHaveLength(1);
    expect(s.doc().records.map((r) => [r.id, r.type, r.status, r.section])).toEqual([["g-problem", "problem", "pending", "problem"], ["g-problem-job", "goal", "pending", "problem"]]);
    // One request wrote it, with the base, and one undo copy was kept.
    const writes = p.posts("/author/batch").filter((x) => x.body.dry !== true);
    expect(writes).toHaveLength(1);
    expect(typeof writes[0]!.body.base).toBe("string");
    expect(listUndo(s.file)).toHaveLength(1);
  });
  it("the live preview is the section as the doc's own renderer draws it, with what is typed", async () => {
    const p = await openPage(await serveDoc());
    expect(p.gd("preview").textContent).toContain("No records in this section yet.");
    await p.fill(p.field("g-problem-job"), "Buy **twelve** seats.");
    const rec = p.gd("preview").querySelector('.rec[data-record-id="g-problem-job"]')!;
    expect(rec.getAttribute("data-type")).toBe("goal");
    expect(rec.getAttribute("data-status")).toBe("pending");
    expect(rec.querySelector(".body strong")!.textContent).toBe("twelve");
    // A preview is a dry run with the base: nothing was written by typing.
    expect(p.posts("/author/batch").every((x) => x.body.dry === true && typeof x.body.base === "string")).toBe(true);
  });
  it("a step that is revisited edits the records it made, by id, and never adds a second", async () => {
    const s = await serveDoc();
    const p = await openPage(s);
    await p.fill(p.field("g-problem-job"), "Buy twelve seats.");
    await p.press(p.gd("preview-btn"));
    await p.press(p.gd("apply"));
    const again = await openPage(s);
    expect(again.field("g-problem-job").value).toBe("Buy twelve seats.");
    expect(again.chip("g-problem-job")).toBe("Saved, pending review");
    await again.fill(again.field("g-problem-job"), "Buy twelve seats in one checkout.");
    expect(again.chip("g-problem-job")).toBe("Edited, not applied");
    await again.press(again.gd("preview-btn"));
    const diff = again.gd("result").querySelector(".au-diff")!.textContent;
    expect(diff).toContain("-Buy twelve seats.");
    expect(diff).toContain("+Buy twelve seats in one checkout.");
    await again.press(again.gd("apply"));
    expect(again.posts("/author/batch").at(-1)!.body.ops).toEqual([{ op: "set", args: { id: "g-problem-job", key: "text", value: "Buy twelve seats in one checkout.", raw: "1" } }]);
    expect(s.doc().records.map((r) => [r.id, r.body])).toEqual([["g-problem-job", "Buy twelve seats in one checkout."]]);
  });
  it("an impact is its number and its denominator, and editing it later sets the fields that changed", async () => {
    const s = await serveDoc();
    const p = await openPage(s);
    await p.steps()[1]!.fire("click");
    for (const [f, v] of [["who", "VAT checkouts paid with fewer seats"], ["count", "60"], ["of", "214"], ["unit", "checkouts"], ["source", "impact_q3.sql"]] as const) await p.fill(p.field("g-impact", f), v);
    await p.press(p.gd("preview-btn"));
    await p.press(p.gd("apply"));
    expect(s.doc().records[0]!.impact).toMatchObject({ who: "VAT checkouts paid with fewer seats", count: 60, of: 214, unit: "checkouts", source: "impact_q3.sql" });
    const again = await openPage(s);
    await again.press(again.steps()[1]!);
    expect(again.field("g-impact", "count").value).toBe("60");
    await again.fill(again.field("g-impact", "count"), "300");
    await again.fill(again.field("g-impact", "of"), "400");
    await again.press(again.gd("preview-btn"));
    await again.press(again.gd("apply"));
    expect(s.doc().records.map((r) => [r.id, r.impact!.count, r.impact!.of])).toEqual([["g-impact", 300, 400]]);
  });
  it("a saved optional field can be cleared: the attribute is taken off; an answer's own text cannot be emptied, and the page says what to do", async () => {
    const made = runBatch(SKELETON, "d.md", [
      { op: "add-impact", args: { section: "impact", id: "g-impact", who: "VAT checkouts", count: "60", of: "214", unit: "checkouts", source: "impact_q3.sql" } },
      { op: "add-claim", args: { section: "impact", id: "g-impact-who", text: "EU teams." } },
    ]);
    if (!made.ok) throw new Error("x");
    const s = await serveDoc(made.source);
    const p = await openPage(s);
    await p.press(p.steps()[1]!);
    await p.fill(p.field("g-impact", "of"), "");
    await p.fill(p.field("g-impact", "source"), "");
    expect(p.chip("g-impact")).toBe("Edited, not applied");
    await p.press(p.gd("preview-btn"));
    expect(p.gd("result").querySelector(".au-diff")).not.toBeNull();
    await p.press(p.gd("apply"));
    const imp = s.doc().records.find((r) => r.id === "g-impact")!.impact!;
    expect([imp.count, imp.of, imp.source]).toEqual([60, undefined, undefined]);
    expect(s.read()).not.toMatch(/of=""|source=""/);
    // A required part cannot be emptied: said in words before anything is sent to be written.
    const again = await openPage(s);
    await again.press(again.steps()[1]!);
    const before = s.read();
    await again.fill(again.field("g-impact-who"), "");
    await again.press(again.gd("preview-btn"));
    expect(again.gd("result").textContent).toContain("Which customers, and how valuable are they?: an answer cannot be left empty");
    expect(again.gd("result").textContent).toContain("Delete");
    expect(again.gd("apply").hidden).toBe(true);
    await again.fill(again.field("g-impact", "who"), "");
    await again.press(again.gd("preview-btn"));
    expect(again.gd("result").textContent).toContain("Who is affected cannot be left empty");
    expect(s.read()).toBe(before);
  });
  it("a hidden record under a question's id is named as such, not reported as 'id already used'", async () => {
    const made = runBatch(SKELETON, "d.md", [
      { op: "add-claim", args: { section: "impact", id: "g-impact-who", text: "Hidden for now." } },
      { op: "set", args: { id: "g-impact-who", key: "visibility", value: "hidden" } },
    ]);
    if (!made.ok) throw new Error("x");
    const s = await serveDoc(made.source);
    const p = await openPage(s);
    await p.press(p.steps()[1]!);
    expect(p.chip("g-impact-who")).toBe("Answered by a hidden record");
    expect(p.q("g-impact-who").getAttribute("data-state")).toBe("hidden");
    expect(p.field("g-impact-who").disabled).toBe(true);
    expect(p.q("g-impact-who").querySelector(".gd-hidden")!.textContent).toContain("g-impact-who is in the file but hidden (visibility=hidden)");
    expect(p.q("g-impact-who").querySelector(".gd-hidden")!.textContent).toContain("docto set d.md g-impact-who visibility=shown");
    // The rest of the step still applies, and nothing is tried under the hidden id.
    await p.fill(p.field("g-impact-cost"), "38 tickets.");
    await p.press(p.gd("preview-btn"));
    expect(p.gd("result").querySelector(".au-diff")).not.toBeNull();
    expect(p.gd("result").textContent).not.toContain("already used");
    expect(p.posts("/author/batch").at(-1)!.body.ops.map((o: any) => o.args.id)).toEqual(["g-impact-cost"]);
  });
  it("a doc without the step's section gets it in the same edit", async () => {
    const s = await serveDoc("---\ntitle: Bare\nsections:\n  - id: problem\n    title: Problem\n---\n");
    const p = await openPage(s);
    await p.steps()[2]!.fire("click");
    await p.fill(p.field("g-audit-where"), "In the cart service, on PATCH /cart.");
    await p.press(p.gd("preview-btn"));
    await p.press(p.gd("apply"));
    expect(s.doc().sections.map((x) => x.id)).toEqual(["problem", "audit"]);
    expect(s.doc().records.map((r) => [r.id, r.section])).toEqual([["g-audit-where", "audit"]]);
  });
});

describe("nothing typed is lost", () => {
  it("Skip, Back and a reload keep the text and the step", async () => {
    const s = await serveDoc();
    const session = new FakeStorage();
    const p = await openPage(s, { session });
    expect(p.gd("next").textContent).toBe("Skip");
    await p.fill(p.field("g-problem-job"), "Buy twelve seats.");
    expect(p.gd("next").textContent).toBe("Skip");
    await p.gd("next").fire("click");
    expect(p.guide().querySelector(".gd-kick")!.textContent).toBe("Step 2 of 8");
    expect(p.gd("back").disabled).toBe(false);
    await p.fill(p.field("g-impact-who"), "EU teams of 8 to 30.");
    await p.gd("back").fire("click");
    expect(p.field("g-problem-job").value).toBe("Buy twelve seats.");
    expect(p.gd("next").textContent).toBe("Next: Impact");
    expect(p.gd("back").disabled).toBe(true);
    await p.gd("next").fire("click");
    expect(p.field("g-impact-who").value).toBe("EU teams of 8 to 30.");
    // The tab is reloaded: same session storage, a page built again from the file.
    const again = await openPage(s, { session, guide: false });
    expect(again.guide().querySelector(".gd-kick")!.textContent).toBe("Step 2 of 8");
    expect(again.field("g-impact-who").value).toBe("EU teams of 8 to 30.");
    await again.steps()[0]!.fire("click");
    expect(again.field("g-problem-job").value).toBe("Buy twelve seats.");
    // Nothing was written by any of it.
    expect(s.doc().records).toEqual([]);
  });
  it("a file that changed under the page gives 409, writes nothing and keeps the typed text across the reload", async () => {
    const s = await serveDoc();
    const session = new FakeStorage();
    const p = await openPage(s, { session });
    await p.fill(p.field("g-problem-job"), "Buy twelve seats.");
    await p.press(p.gd("preview-btn"));
    appendFileSync(s.file, "\n");
    const changed = s.read();
    await p.press(p.gd("apply"));
    expect(p.gd("result").querySelector(".au-err")!.textContent).toContain("the file changed since you loaded it");
    expect(p.gd("result").textContent).toContain("What you typed is kept");
    expect(s.read()).toBe(changed);
    expect(p.field("g-problem-job").value).toBe("Buy twelve seats.");
    await p.button("Reload page", p.gd("result")).fire("click");
    expect(p.reloads).toHaveLength(1);
    const again = await openPage(s, { session, guide: false });
    expect(again.field("g-problem-job").value).toBe("Buy twelve seats.");
    await again.press(again.gd("preview-btn"));
    await again.press(again.gd("apply"));
    expect(s.doc().records.map((r) => r.body)).toEqual(["Buy twelve seats."]);
  });
  it("text that would break out of its record is refused with the reason, and stays in the box", async () => {
    const s = await serveDoc();
    const before = s.read();
    const p = await openPage(s);
    await p.fill(p.field("g-problem-job"), "ok\n:::\n\n:::decision{id=x section=problem}\nsmuggled\n:::");
    await p.press(p.gd("preview-btn"));
    expect(p.gd("result").querySelector(".au-err")!.textContent).toContain("::");
    expect(p.gd("apply").hidden).toBe(true);
    expect(s.read()).toBe(before);
    expect(p.field("g-problem-job").value).toContain("smuggled");
  });
});

describe("sources for a step", () => {
  it("a pasted Slack thread becomes the problem's excerpt, with the link read as its source", async () => {
    const s = await serveDoc();
    const p = await openPage(s);
    await p.fill(p.gd("src-text"), "https://acme.slack.com/archives/C1/p170\nWe picked 12 seats and <@U123> says we were charged for 1.");
    await p.press(p.gd("src-add"));
    expect(p.field("g-problem").value).toBe("We picked 12 seats and <@U123> says we were charged for 1.");
    expect(p.field("g-problem", "url").value).toBe("https://acme.slack.com/archives/C1/p170");
    await p.press(p.gd("preview-btn"));
    await p.press(p.gd("apply"));
    const rec = s.doc().records[0]!;
    expect([rec.id, rec.type, rec.status]).toEqual(["g-problem", "problem", "pending"]);
    expect(rec.problem).toMatchObject({ source: "slack", url: "https://acme.slack.com/archives/C1/p170", quote: "We picked 12 seats and <@U123> says we were charged for 1." });
  });
  it("pasted text with a link or a path is saved as evidence for the answer it supports", async () => {
    const s = await serveDoc();
    const session = new FakeStorage();
    const p = await openPage(s, { session });
    await p.steps()[1]!.fire("click");
    await p.press(p.gd("src-add"));
    expect(p.gd("src-note").textContent).toContain("Answer one of the questions above first");
    await p.fill(p.field("g-impact-who"), "Almost all are EU teams of 8 to 30 people.");
    await p.fill(p.gd("src-text"), "Helpdesk tag seat-mismatch: 38 tickets.");
    await p.fill(p.gd("src-link"), "exports/helpdesk.csv");
    await p.press(p.gd("src-add"));
    expect(p.gd("src-list").querySelectorAll("li").map((l) => l.getAttribute("data-src"))).toEqual(["pending"]);
    await p.press(p.gd("preview-btn"));
    await p.press(p.gd("apply"));
    expect(s.doc().records.map((r) => [r.type, r.for ?? "", r.extra.src ?? "", r.body, r.status])).toEqual([
      ["claim", "", "", "Almost all are EU teams of 8 to 30 people.", "pending"],
      ["evidence", "g-impact-who", "exports/helpdesk.csv", "Helpdesk tag seat-mismatch: 38 tickets.", "pending"],
    ]);
    // The same tab after the reload: what was applied is no longer kept as typed, so applying again cannot add it twice.
    const again = await openPage(s, { session });
    expect(again.gd("src-list").querySelectorAll("li").map((l) => l.getAttribute("data-src"))).toEqual(["saved"]);
    expect(again.chip("g-impact-who")).toBe("Saved, pending review");
    await again.press(again.gd("preview-btn"));
    expect(again.gd("result").textContent).toContain("Nothing to apply");
    expect(again.gd("apply").hidden).toBe(true);
    expect(s.doc().records.filter((r) => r.type === "evidence")).toHaveLength(1);
  });
  it("the meter is the server's count: a draft record and text only typed here do not move it", async () => {
    const made = runBatch(SKELETON, "d.md", [{ op: "add-claim", args: { section: "audit", id: "a1", text: "x" } }, { op: "set", args: { id: "a1", key: "status", value: "draft" } }]);
    if (!made.ok) throw new Error("x");
    const p = await openPage(await serveDoc(made.source));
    expect(p.gd("meter").querySelector("b")!.textContent).toBe("0 of 8 steps have a record");
    await p.fill(p.field("g-problem-job"), "Buy twelve seats.");
    expect(p.gd("meter").querySelector("b")!.textContent).toBe("0 of 8 steps have a record");
  });
  it("a source whose address the URL policy refuses is not written, and the step's text stays", async () => {
    const s = await serveDoc();
    const before = s.read();
    const p = await openPage(s);
    await p.steps()[1]!.fire("click");
    await p.fill(p.field("g-impact-who"), "EU teams.");
    await p.fill(p.gd("src-text"), "See this.");
    await p.fill(p.gd("src-link"), "javascript:alert(1)");
    await p.press(p.gd("src-add"));
    await p.press(p.gd("preview-btn"));
    expect(p.gd("result").querySelector(".au-err")!.textContent).toContain("javascript: address is not allowed");
    expect(s.read()).toBe(before);
    expect(p.field("g-impact-who").value).toBe("EU teams.");
  });
  it("a dropped file is never read or sent: its name becomes a path next to the doc", async () => {
    const p = await openPage(await serveDoc());
    const sentBefore = p.sent.length;
    let read = 0;
    const file = { name: "export-q3.csv", get size() { read++; return 1; }, text: async () => { read++; return "secret"; }, arrayBuffer: async () => { read++; return new ArrayBuffer(0); } };
    const e = await p.press(p.gd("sources"), "drop", { dataTransfer: { files: [file] } } as never);
    expect(e.defaultPrevented).toBe(true);
    expect(p.gd("src-link").value).toBe("export-q3.csv");
    expect(p.gd("src-note").textContent).toContain("Nothing was read or uploaded");
    expect(read).toBe(0);
    expect(p.sent.length).toBe(sentBefore);
  });
  it("dragging text (not a file) over the sources box is left to the browser, so it can be dropped into a field", async () => {
    const p = await openPage(await serveDoc());
    const text = { files: [], types: ["text/plain"] };
    expect((await p.press(p.gd("sources"), "dragover", { dataTransfer: text } as never)).defaultPrevented).toBe(false);
    expect((await p.press(p.gd("sources"), "drop", { dataTransfer: text } as never)).defaultPrevented).toBe(false);
    expect(p.gd("sources").hasAttribute("data-over")).toBe(false);
    expect((await p.press(p.gd("sources"), "dragover", { dataTransfer: { files: [], types: ["Files"] } } as never)).defaultPrevented).toBe(true);
  });
  it("says so when the browser cannot keep the typed text, instead of losing it silently", async () => {
    class Full extends FakeStorage { setItem(): void { throw new Error("QuotaExceededError"); } }
    const p = await openPage(await serveDoc(), { session: new Full() });
    await p.fill(p.field("g-problem-job"), "Buy twelve seats.");
    const warn = p.guide().querySelector(".gd-nokeep") as any;
    expect(warn.hidden).toBe(false);
    expect(warn.getAttribute("role")).toBe("alert");
    expect(warn.textContent).toContain("could not keep your text");
    expect(warn.textContent).toContain("copy it");
  });
});

describe("Draft with my AI is opt-in", () => {
  it("is not on the page without --instruct", async () => {
    const p = await openPage(await serveDoc());
    expect(p.gd("ai")).toBeUndefined();
    expect(p.button("Draft with my AI")).toBeUndefined();
  });
  it("says what it costs before anything is sent, and its draft is a diff the author applies", async () => {
    const s = await serveDoc(undefined, { reply: () => JSON.stringify([{ op: "add-claim", args: { section: "impact", id: "g-impact-who", text: "Mostly EU teams of 8 to 30." } }]) });
    const before = s.read();
    const p = await openPage(s);
    await p.steps()[1]!.fire("click");
    await p.idle();
    await p.fill(p.field("g-impact-who"), "eu teams 8-30");
    expect(p.gd("ai-warn").hidden).toBe(true);
    await p.press(p.gd("ai-open"));
    expect(p.gd("ai-warn").hidden).toBe(false);
    expect(p.gd("ai-warn").textContent).toMatch(/This uses your signed-in claude CLI, about [\d,]+00 tokens\./);
    expect(p.gd("ai-warn").textContent).toContain("Nothing is written");
    expect(p.posts("/author/draft")).toEqual([]);
    expect(s.calls).toEqual([]);
    await p.press(p.gd("ai-run"));
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]).toContain("eu teams 8-30");
    expect(p.gd("result").textContent).toContain("Drafted by your AI");
    expect(p.gd("result").querySelector(".au-diff")!.textContent).toContain("+Mostly EU teams of 8 to 30.");
    expect(s.read()).toBe(before);
    await p.press(p.gd("apply"));
    expect(s.doc().records.map((r) => [r.id, r.body, r.status])).toEqual([["g-impact-who", "Mostly EU teams of 8 to 30.", "pending"]]);
    // The rough notes it was drafted from are not left behind as a pending edit of the new record.
    const again = await openPage(s);
    await again.press(again.steps()[1]!);
    expect(again.chip("g-impact-who")).toBe("Saved, pending review");
  });
});

describe("keyboard and phone", () => {
  it("arrow keys move along the steps, and opening a step puts focus on its heading", async () => {
    const p = await openPage(await serveDoc());
    const e = await p.steps()[0]!.fire("keydown", { key: "ArrowDown" });
    expect(e.defaultPrevented).toBe(true);
    expect(p.document.activeElement).toBe(p.steps()[1]);
    await p.steps()[1]!.fire("keydown", { key: "ArrowLeft" });
    expect(p.document.activeElement).toBe(p.steps()[0]);
    await p.steps()[3]!.fire("click");
    expect(p.document.activeElement!.tagName).toBe("H3");
    expect(p.document.activeElement!.textContent).toBe("Research");
  });
  it("on a phone the questions and the preview take turns, and the choice is kept", async () => {
    const s = await serveDoc();
    const session = new FakeStorage();
    const p = await openPage(s, { width: 390, session });
    expect(p.guide().getAttribute("data-tab")).toBe("q");
    expect(p.gd("tab-q").getAttribute("aria-pressed")).toBe("true");
    await p.gd("tab-p").fire("click");
    expect(p.guide().getAttribute("data-tab")).toBe("p");
    expect(p.gd("tab-p").getAttribute("aria-pressed")).toBe("true");
    expect((await openPage(s, { width: 390, session, guide: false })).guide().getAttribute("data-tab")).toBe("p");
  });
});

describe("New doc from the author bar", () => {
  it("writes a guided skeleton next to the doc and opens the interview on it", async () => {
    const s = await serveDoc();
    const p = await openPage(s, { guide: false });
    await p.button("New doc").fire("click");
    const box = p.main.querySelectorAll(".au-panel").find((e) => e.getAttribute("data-au") === "new-doc")!;
    const input = (n: string) => box.querySelectorAll("input").find((i) => i.getAttribute("data-au") === n)!;
    await p.type(input("new-title"), "Holds expire early!");
    expect(input("new-name").value).toBe("holds-expire-early.md");
    await p.press(p.button("Create and start the interview", box));
    expect(p.assigned).toEqual(["/?guide=1"]);
    expect(existsSync(join(s.dir, "holds-expire-early.md"))).toBe(true);
    // The same name again is refused, and says so.
    const q = await openPage(s, { guide: false });
    await q.button("New doc").fire("click");
    const box2 = q.main.querySelectorAll(".au-panel").find((e) => e.getAttribute("data-au") === "new-doc")!;
    await q.type(box2.querySelectorAll("input")[0]!, "Holds expire early!");
    await q.press(q.button("Create and start the interview", box2));
    expect(box2.querySelector(".au-err")!.textContent).toContain("already exists");
    expect(q.assigned).toEqual([]);
  });
});

describe("the reader's page", () => {
  it("has none of it: no guide, no bar, even when the address asks", async () => {
    const s = await serveDoc(undefined, { author: false });
    const p = await openPage(s, { author: false });
    expect(p.document.getElementById("guide")).toBeNull();
    expect(p.document.documentElement.hasAttribute("data-guide")).toBe(false);
    expect(p.button("Guided steps")).toBeUndefined();
    expect(p.button("New doc")).toBeUndefined();
    expect(p.sent.filter((x) => x.url.startsWith("/author/"))).toEqual([]);
  });
});
