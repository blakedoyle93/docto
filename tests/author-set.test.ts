// Wave D item 1, browser side: the Edit panel's "Set a field" menu offers every field the record's type takes and
// sends it as a dry run first. The real author script runs against the renderer's own page; the "server" is runOp.
import { describe, it, expect } from "vitest";
import { askPage } from "./ask-page.js";
import { El } from "./fake-dom.js";
import { previewChange, runOp, settableKeys } from "../src/edit.js";
import { SET_MENU } from "../src/author-client.js";
import { parseDoc } from "../src/parse.js";

const DOC = `---
title: Seats
sections:
  - id: s
    title: Section
---

:::impact{id=i1 section=s depth=summary who="Organisers hit" count=37 of=412 unit=organisers status=approved}
:::

:::claim{id=c1 section=s depth=summary}
Holds expire.
:::

:::flow{id=f1 section=s depth=summary caption="Checkout" status=approved}
\`\`\`flow
flowchart LR
A[Cart] -->|pay| B[Paymnet]
link B c1
\`\`\`
:::
`;

/** A page whose edits go to the real edit functions, as the server's /author/edit does. */
async function page() {
  const state = { src: DOC, writes: 0 };
  const p = await askPage({
    src: DOC, edit: true,
    handler: (url, method, body) => {
      if (method === "GET") return { status: 200, json: { reviews: [], answerer: false } };
      if (url !== "/author/edit") return { status: 404, json: {} };
      const res = runOp(state.src, "doc.md", body.op, body.args);
      if (!res.ok) return { status: 422, json: { ok: false, errors: res.errors } };
      const diff = previewChange(state.src, res.source) + (res.notes?.length ? `\n${res.notes.join("\n")}` : "");
      if (body.dry !== true) { state.src = res.source; state.writes++; }
      return { status: 200, json: { ok: true, id: res.id, diff, written: body.dry !== true, base: "b" } };
    },
  });
  return { p, state };
}
const btn = (root: El, text: string) => root.querySelectorAll("button").find((b) => b.textContent === text) as El;
const byAu = (root: El, name: string) => root.querySelectorAll("[data-au]").find((e) => e.getAttribute("data-au") === name) as El;
async function openEdit(p: Awaited<ReturnType<typeof page>>["p"], id: string) {
  await p.rec(id).querySelector(".au-btn")!.fire("click");
  return p.rec(id).querySelector(".au-panel")!;
}
async function choose(panel: El, key: string) {
  const sel = byAu(panel, "set-key");
  sel.value = key;
  await sel.fire("change");
  return byAu(panel, "set-value");
}

describe("the Set menu", () => {
  it("offers the fields set takes for that record type, less the ones the panel has its own control for", async () => {
    const { p } = await page();
    const panel = await openEdit(p, "i1");
    const offered = byAu(panel, "set-key").querySelectorAll("option").map((o) => o.getAttribute("value")).filter(Boolean);
    expect(offered).toEqual(SET_MENU.impact);
    expect(offered).toEqual(expect.arrayContaining(["who", "count", "of", "unit", "source", "section"]));
    for (const k of offered) expect(settableKeys("impact")).toContain(k);
    const flow = await openEdit(p, "f1");
    expect(byAu(flow, "set-key").querySelectorAll("option").map((o) => o.getAttribute("value"))).toContain("source");
  });
  it("starts from the value as it stands, previews a diff with the approval note, and writes only on Apply", async () => {
    const { p, state } = await page();
    const panel = await openEdit(p, "i1");
    const input = await choose(panel, "count");
    expect(input.value).toBe("37");
    await p.type(input, "215");
    await p.press(btn(panel, "Preview set"));
    const diff = panel.querySelector(".au-diff")!.textContent;
    expect(diff).toContain("count=215");
    expect(diff).toContain("i1: was approved, now status=pending (its count changed after approval)");
    expect(state.writes).toBe(0);
    await p.press(btn(panel, "Apply"));
    expect(state.writes).toBe(1);
    expect(p.reloads).toHaveLength(1);
    expect(parseDoc(state.src, "doc.md").doc.records.find((r) => r.id === "i1")?.impact?.count).toBe(215);
  });
  it("a flow's source opens in a text area with the source as written; a refused value shows the reason and writes nothing", async () => {
    const { p, state } = await page();
    const panel = await openEdit(p, "f1");
    const input = await choose(panel, "source");
    expect(input.tag).toBe("textarea");
    expect(input.value).toBe("flowchart LR\nA[Cart] -->|pay| B[Paymnet]\nlink B c1");
    await p.type(input, "flowchart LR\nA[Cart] -->|pay| B[Payment]\nlink B gone");
    await p.press(btn(panel, "Preview set"));
    expect(panel.querySelector(".au-err")!.textContent).toContain('flow: link "gone" is not a record in this doc');
    expect(btn(panel, "Apply").disabled).toBe(true);
    await p.type(input, "flowchart LR\nA[Cart] -->|pay| B[Payment]\nlink B c1");
    await p.press(btn(panel, "Preview set"));
    expect(panel.querySelector(".au-diff")!.textContent).toContain("+A[Cart] -->|pay| B[Payment]");
    await p.press(btn(panel, "Apply"));
    expect(parseDoc(state.src, "doc.md").doc.records.find((r) => r.id === "f1")?.flow?.nodes.map((n) => n.label)).toEqual(["Cart", "Payment"]);
    expect(state.writes).toBe(1);
  });
  it("Keep approved carries to a Set, and an unchanged value sends nothing", async () => {
    const { p, state } = await page();
    const panel = await openEdit(p, "i1");
    const input = await choose(panel, "unit");
    await p.press(btn(panel, "Preview set"));
    expect(panel.querySelector(".au-note")!.textContent).toBe("The value is unchanged.");
    expect(p.sent.filter((s) => s.method !== "GET")).toEqual([]);
    const keep = byAu(panel, "keep");
    keep.checked = true;
    await p.type(input, "accounts");
    await p.press(btn(panel, "Preview set"));
    expect(p.sent.filter((s) => s.method !== "GET").at(-1)!.body.args).toEqual({ id: "i1", key: "unit", value: "accounts", raw: "1", "keep-status": "1" });
    await p.press(btn(panel, "Apply"));
    expect(parseDoc(state.src, "doc.md").doc.records.find((r) => r.id === "i1")).toMatchObject({ status: "approved", impact: { unit: "accounts" } });
  });
});
