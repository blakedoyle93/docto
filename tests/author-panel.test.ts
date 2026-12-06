// RETEST N1: the author's More panel showed two boxes both labelled "TEXT" once "Add after this record: claim" was
// chosen, and an empty add answered "add-claim needs text". One name per field, a missing field is asked for in plain
// words before anything is sent, and the 409 "Reload page" path keeps what was typed (here against the real server).
import { describe, it, expect, afterAll } from "vitest";
import { appendFileSync } from "node:fs";
import { El, FakeStorage } from "./fake-dom.js";
import { closeAll, openPage, serveDoc, type GuidePage } from "./guide-page.js";

afterAll(closeAll);

const DOC = `---
title: Panel
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a audience=po,eng,vis depth=detail status=pending}
A seat hold lasts ten minutes.
:::

:::risk{id=r1 section=a audience=po,eng,vis depth=detail status=pending}
Holds may expire early.
:::
`;
const KINDS = ["chart", "diagram", "flow", "sequence", "timeline", "mock", "summary", "claim", "evidence", "decision", "risk", "term", "goal", "conflict", "problem", "impact", "options", "figure"];

async function more(p: GuidePage, id: string) {
  await p.rec(id).querySelector(":scope > .rbody > .rec-foot > .au-btn")!.fire("click");
  const panel = p.rec(id).querySelector(".au-panel")!;
  const kind = panel.querySelectorAll("select").find((s) => s.getAttribute("data-au") === "kind")!;
  const pick = async (k: string) => { kind.value = k; await kind.fire("change"); };
  const fields = () => panel.querySelectorAll("[data-au]").find((e) => e.getAttribute("data-au") === "fields")!.querySelectorAll("input,textarea,select");
  return { panel, kind, pick, fields };
}
/** A label's own words, without the value of the control inside it. */
const labels = (root: El) => root.querySelectorAll("label").map((l) => l.kids.filter((n) => !(n instanceof El)).map((n) => n.textContent).join("").trim()).filter(Boolean);
const edits = (p: GuidePage) => p.posts("/author/edit");

describe("the More panel names every field once", () => {
  it("replays N1: the new record's text and this record's text have different names, for every text kind", async () => {
    const p = await openPage(await serveDoc(DOC), { guide: false });
    const m = await more(p, "c1");
    for (const k of ["claim", "evidence", "risk", "term", "goal", "summary"]) {
      await m.pick(k);
      const all = labels(m.panel);
      expect(all, k).toContain(`New ${k} text`);
      expect(all, k).toContain("Edit this claim's text");
      expect(all.filter((l) => l === "Text"), k).toEqual([]);
      expect(new Set(all).size, `${k}: ${all.join(" | ")}`).toBe(all.length);
    }
    // On a risk the record's own box says risk.
    expect(labels((await more(p, "r1")).panel)).toContain("Edit this risk's text");
  });
});

describe("a missing field is asked for in plain words, before anything is sent", () => {
  it("replays N1: Preview add with no text says 'Write the claim text first', sends nothing and puts the cursor there", async () => {
    const p = await openPage(await serveDoc(DOC), { guide: false });
    const m = await more(p, "c1");
    await m.pick("claim");
    await p.press(p.button("Preview add", m.panel));
    const err = m.panel.querySelector(".au-err")!;
    expect(err.textContent).toBe("Write the claim text first.");
    expect(err.getAttribute("role")).toBe("alert");
    expect(edits(p)).toEqual([]);
    expect(p.document.activeElement).toBe(m.fields()[0]);
    // Only white space is still nothing.
    await p.type(m.fields()[0]!, "   ");
    await p.press(p.button("Preview add", m.panel));
    expect(edits(p)).toEqual([]);
    // With text it goes to the server as before.
    await p.type(m.fields()[0]!, "Holds are renewed on activity.");
    await p.press(p.button("Preview add", m.panel));
    expect(edits(p).map((x) => [x.body.op, x.body.dry])).toEqual([["add-claim", true]]);
    expect(m.panel.querySelector(".au-err")).toBeNull();
  });
  it("every kind of record: an empty form names a field in words, never an op name, and sends nothing", async () => {
    const p = await openPage(await serveDoc(DOC), { guide: false });
    const m = await more(p, "c1");
    const said: string[] = [];
    for (const k of KINDS) {
      await m.pick(k);
      await p.press(p.button("Preview add", m.panel));
      const t = m.panel.querySelector(".au-err")?.textContent ?? `${k}: no message`;
      said.push(t);
      expect(t, k).not.toMatch(/add-|needs|args|undefined/);
      expect(t, k).toMatch(/ first\.$/);
    }
    expect(edits(p)).toEqual([]);
    expect(said.slice(7, 10)).toEqual(["Write the claim text first.", "Write the evidence text first.", "Write what was decided first."]);
  });
  it("the section's own picker asks the same way", async () => {
    const p = await openPage(await serveDoc(DOC), { guide: false });
    const sec = p.document.querySelector(".doc-section")!;
    await sec.querySelector(".au-add")!.fire("click");
    const pick = sec.querySelector(".au-pick")!;
    await pick.querySelectorAll("button").find((b) => b.getAttribute("data-kind") === "impact")!.fire("click");
    await p.press(p.button("Preview add", pick));
    expect(pick.querySelector(".au-err")!.textContent).toBe("Say who is affected first.");
    expect(edits(p)).toEqual([]);
  });
});

describe("409: the file changed under the page", () => {
  it("one click reloads and the typed text is back in the same form, against the real server", async () => {
    const s = await serveDoc(DOC);
    const session = new FakeStorage();
    const p = await openPage(s, { guide: false, session });
    const m = await more(p, "c1");
    await m.pick("claim");
    await p.type(m.fields()[0]!, "Typed before the file changed.");
    appendFileSync(s.file, "\n:::term{id=t-late section=a status=pending}\nAdded by someone else.\n:::\n");
    await p.press(p.button("Preview add", m.panel));
    const err = m.panel.querySelector(".au-err")!;
    expect(err.textContent).toContain("the file changed since you loaded it");
    expect(err.textContent).toContain("Reloading keeps what you typed.");
    await p.button("Reload page", m.panel).fire("click");
    expect(p.reloads).toHaveLength(1);
    // The page loads again from the server, with the tab's session storage.
    const again = await openPage(s, { guide: false, session });
    const back = again.rec("c1").querySelector(".au-panel")!;
    expect(back).not.toBeNull();
    const fields = back.querySelectorAll("[data-au]").find((e) => e.getAttribute("data-au") === "fields")!.querySelectorAll("input,textarea,select");
    expect(back.querySelectorAll("select").find((x) => x.getAttribute("data-au") === "kind")!.value).toBe("claim");
    expect(fields[0]!.value).toBe("Typed before the file changed.");
    expect(again.posts("/author/edit")).toEqual([]);
    // Against the new file the same text now previews and applies.
    await again.press(again.button("Preview add", back));
    await again.press(again.button("Apply", back));
    expect(s.doc().records.map((r) => r.body)).toContain("Typed before the file changed.");
    expect(s.doc().records.map((r) => r.id)).toContain("t-late");
  });
});
