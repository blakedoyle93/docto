// Wave D item 3: the browser's Move up / Move down move among the records as the page lists them. The real author
// script runs on the renderer's own page of a doc with pinned summaries; edits go through runOp as on the server.
// Replays P1 M3 (Move up disabled on the record shown second, Move down an empty diff that "applied").
import { describe, it, expect } from "vitest";
import { askPage } from "./ask-page.js";
import { El } from "./fake-dom.js";
import { previewChange, runOp } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";
import { visibleSiblings } from "../src/order.js";

const DOC = `---
title: Seats
sections:
  - id: risks
    title: Risks
---

:::risk{id=risk-risks-1 section=risks}
Double booking.
:::

:::risk{id=risk-risks-2 section=risks depth=summary}
Stale holds.
:::

:::summary{id=sum-doc section=risks lens=po}
The doc in one line.
:::

:::summary{id=sum-risks section=risks lens=po}
The risks in one line.
:::

:::risk{id=risk-risks-3 section=risks}
Refund storms.
:::

:::impact{id=i1 section=risks who="Buyers" count=3 unit=orders}
:::

:::impact{id=i2 section=risks who="Organisers" count=2 unit=events}
:::

:::flow{id=f1 section=risks caption="Flow"}
\`\`\`flow
flowchart LR
A --> B
\`\`\`
:::
`;

async function page(lens: "po" | "vis" = "po") {
  const state = { src: DOC, writes: 0 };
  const p = await askPage({
    src: DOC, edit: true, lens,
    handler: (url, method, body) => {
      if (method === "GET") return { status: 200, json: { reviews: [], answerer: false } };
      const res = runOp(state.src, "doc.md", body.op, body.args);
      if (!res.ok) return { status: 422, json: { ok: false, errors: res.errors } };
      if (body.dry !== true) { state.src = res.source; state.writes++; }
      return { status: 200, json: { ok: true, id: res.id, diff: previewChange(state.src, res.source), written: body.dry !== true, base: "b" } };
    },
  });
  return { p, state };
}
type P = Awaited<ReturnType<typeof page>>["p"];
const btn = (root: El, text: string) => root.querySelectorAll("button").find((b) => b.textContent === text) as El;
const why = (panel: El) => panel.querySelectorAll("[data-au]").find((e) => e.getAttribute("data-au") === "mv-why") as El;
async function openEdit(p: P, id: string) {
  await p.rec(id).querySelector(".au-btn")!.fire("click");
  return p.rec(id).querySelector(".au-panel")!;
}
/** Ids as the page lists them in the section, top to bottom. */
const onPage = (p: P) => p.main.querySelectorAll(".doc-section [data-record-id]").map((e) => e.getAttribute("data-record-id"));
const listed = (src: string, lens: "po" | "vis" = "po") => visibleSiblings(parseDoc(src, "d.md").doc, lens, "risk-risks-1")!.map((x) => x.r.id);

describe("Move up / Move down on a doc with pinned summaries", () => {
  it("the page lists the section summary and the depth=summary record first, whatever the file order", async () => {
    const { p } = await page();
    expect(onPage(p)).toEqual(["sum-risks", "risk-risks-2", "risk-risks-1", "risk-risks-3", "i1", "i2", "f1"]);
    expect(onPage(p)).toEqual(listed(DOC));
  });
  it("replays P1 M3: the pinned record's buttons are off, with the reason on the panel", async () => {
    const { p } = await page();
    const panel = await openEdit(p, "risk-risks-2");
    expect(btn(panel, "Move up").disabled).toBe(true);
    expect(btn(panel, "Move down").disabled).toBe(true);
    expect(why(panel).hidden).toBe(false);
    expect(why(panel).textContent).toContain("The page pins this record at the top of its section");
    expect(btn(panel, "Move down").getAttribute("title")).toContain("Change its depth to move it");
    const sum = await openEdit(p, "sum-risks");
    expect(btn(sum, "Move down").disabled).toBe(true);
  });
  it("the first free record cannot go above the pinned one; down moves it one place on the page", async () => {
    const { p, state } = await page();
    const panel = await openEdit(p, "risk-risks-1");
    expect(btn(panel, "Move up").disabled).toBe(true);
    expect(why(panel).textContent).toBe("Up: The record above is pinned at the top of its section.");
    expect(btn(panel, "Move down").disabled).toBe(false);
    await p.press(btn(panel, "Move down"));
    expect(p.sent.at(-1)!.body).toMatchObject({ op: "move-visible", args: { id: "risk-risks-1", dir: "down", lens: "po", over: "risk-risks-3" }, dry: true });
    const diff = panel.querySelector(".au-diff")!.textContent;
    expect(diff).not.toMatch(/-0 \+0/);
    expect(diff).toContain(":::risk{id=risk-risks-1");
    expect(state.writes).toBe(0);
    await p.press(btn(panel, "Apply"));
    expect(state.writes).toBe(1);
    expect(listed(state.src)).toEqual(["sum-risks", "risk-risks-2", "risk-risks-3", "risk-risks-1", "i1", "i2", "f1"]);
  });
  it("every enabled button, pressed and applied, moves the record exactly one place on the page; every disabled one has a reason", async () => {
    const ids = listed(DOC);
    let pressed = 0;
    for (const id of ids) for (const dir of ["Move up", "Move down"] as const) {
      const { p, state } = await page();
      const panel = await openEdit(p, id);
      const b = btn(panel, dir);
      if (b.disabled) { expect(`${id} ${dir}: ${b.getAttribute("title") ?? ""}`).toMatch(/: \S/); continue; }
      await p.press(b);
      expect(`${id} ${dir}: ${panel.querySelector(".au-err")?.textContent ?? ""}`).toBe(`${id} ${dir}: `);
      await p.press(btn(panel, "Apply"));
      const want = [...ids];
      const i = want.indexOf(id);
      want.splice(i, 1);
      want.splice(dir === "Move up" ? i - 1 : i + 1, 0, id);
      expect(listed(state.src)).toEqual(want);
      pressed++;
    }
    // risk-risks-1 down; risk-risks-3 up, down; i1 up, down; i2 up, down; f1 up.
    expect(pressed).toBe(8);
  });
  it("a stat tile in a row of tiles moves among the section's records, not only inside its row", async () => {
    const { p, state } = await page();
    const panel = await openEdit(p, "i1");
    await p.press(btn(panel, "Move up"));
    expect(p.sent.at(-1)!.body.args).toMatchObject({ id: "i1", dir: "up", over: "risk-risks-3" });
    await p.press(btn(panel, "Apply"));
    expect(listed(state.src)).toEqual(["sum-risks", "risk-risks-2", "risk-risks-1", "i1", "risk-risks-3", "i2", "f1"]);
  });
  it("a record folded away by the depth level is skipped: the move is past the nearest record on screen", async () => {
    const { p } = await page();
    p.rec("risk-risks-3").hidden = true;
    const panel = await openEdit(p, "i1");
    await p.press(btn(panel, "Move up"));
    expect(p.sent.at(-1)!.body.args).toMatchObject({ id: "i1", dir: "up", over: "risk-risks-1" });
    expect(panel.querySelector(".au-diff")).not.toBeNull();
  });
  it("Visual lens: drawings are listed first, and the last drawing cannot move down into the text", async () => {
    const { p, state } = await page("vis");
    expect(onPage(p)).toEqual(["i1", "i2", "f1", "risk-risks-2", "risk-risks-1", "risk-risks-3"]);
    const flow = await openEdit(p, "f1");
    expect(btn(flow, "Move down").disabled).toBe(true);
    expect(why(flow).textContent).toContain("pinned at the top");
    const text = await openEdit(p, "risk-risks-3");
    expect(btn(text, "Move down").disabled).toBe(true);
    await p.press(btn(flow, "Move up"));
    expect(p.sent.at(-1)!.body.args).toMatchObject({ id: "f1", dir: "up", lens: "vis", over: "i2" });
    await p.press(btn(flow, "Apply"));
    expect(listed(state.src, "vis")).toEqual(["i1", "f1", "i2", "risk-risks-2", "risk-risks-1", "risk-risks-3"]);
  });
});
