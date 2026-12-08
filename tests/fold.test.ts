// One view, core model: which records fold (rule F), where they sit, and which summary is drawn.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { foldPlan, sectionOrder, viewTop } from "../src/order.js";
import type { DocRecord } from "../src/records.js";

const recs = (body: string): DocRecord[] => {
  const { doc, errors } = parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n${body}\n`, "t.md");
  expect(errors).toEqual([]);
  return doc.records;
};
const rec = (id: string, attrs = "", type = "claim") => `:::${type}{id=${id} section=s ${attrs}}\nText of ${id}.\n:::`;
const FLOW = `:::flow{id=f1 section=s caption="Flow"}\n\`\`\`flow\nflowchart LR\nA --> B\n\`\`\`\n:::`;
const shape = (items: ReturnType<typeof foldPlan>["items"]) => items.map((i) => (i.kind === "rec" ? i.shown.r.id : `fold(${i.shown.map((s) => s.r.id).join(",")})`));

describe("foldPlan", () => {
  it("a summary lead and three detail claims fold as one run of three", () => {
    const p = foldPlan(recs([rec("lead", "depth=summary"), rec("a"), rec("b"), rec("c")].join("\n\n")));
    expect(shape(p.items)).toEqual(["lead", "fold(a,b,c)"]);
    expect([...p.folded]).toEqual(["a", "b", "c"]);
  });

  it("a text-only section where everything is detail has no front, so nothing folds", () => {
    const p = foldPlan(recs([rec("a"), rec("b"), rec("n1", "", "note")].join("\n\n")));
    expect(shape(p.items)).toEqual(["a", "b", "n1"]);
    expect(p.folded.size).toBe(0);
  });

  it("a drawing is a front: the detail run lands under it", () => {
    const p = foldPlan(recs([rec("a"), FLOW, rec("b")].join("\n\n")));
    expect(shape(p.items)).toEqual(["f1", "fold(a,b)"]);
  });

  it("pending, decision, conflict, risk and visual records never fold, and break the run", () => {
    const body = [
      rec("lead", "depth=summary"),
      rec("a"),
      rec("p1", "status=pending"),
      rec("b"),
      `:::decision{id=d1 section=s depth=appendix}\nWe chose.\n:::`,
      `:::risk{id=k1 section=s depth=appendix}\nA risk.\n:::`,
      `:::conflict{id=x1 section=s between=a,b depth=appendix}\nThey differ.\n:::`,
      FLOW.replace("caption", "depth=appendix caption"),
    ].join("\n\n");
    const p = foldPlan(recs(body));
    expect(shape(p.items)).toEqual(["lead", "f1", "fold(a)", "p1", "fold(b)", "d1", "k1", "x1"]);
    for (const id of ["p1", "d1", "k1", "x1", "f1", "lead"]) expect(p.folded.has(id)).toBe(false);
  });

  it("a record with a pending evidence child stays open", () => {
    const records = recs([rec("lead", "depth=summary"), rec("a"), rec("b"), `:::evidence{id=e1 section=s for=a status=pending}\nSaw it.\n:::`].join("\n\n"));
    const top = records.filter((r) => r.type !== "evidence");
    const children = new Map([["a", records.filter((r) => r.type === "evidence")]]);
    expect(shape(foldPlan(top, children).items)).toEqual(["lead", "a", "fold(b)"]);
    expect(shape(foldPlan(top).items)).toEqual(["lead", "fold(a,b)"]);
  });

  it("F1: collapsed and appendix fold even with no front; the lead and a summary never do", () => {
    const p = foldPlan(recs([rec("a", "visibility=collapsed"), rec("b", "depth=appendix"), rec("c"), rec("lead", "depth=summary visibility=collapsed"), `:::summary{id=sm section=s depth=appendix}\nSum.\n:::`].join("\n\n")));
    expect(p.folded.has("lead")).toBe(false);
    expect(p.folded.has("sm")).toBe(false);
    expect([...p.folded].sort()).toEqual(["a", "b", "c"]);
  });

  it("F3: an engineering-only text record folds, with or without a front; one for po or vis does not", () => {
    const p = foldPlan(recs([rec("a"), rec("eng1", "audience=eng"), rec("both", "audience=eng,vis"), rec("po1", "audience=po")].join("\n\n")));
    expect(shape(p.items)).toEqual(["a", "fold(eng1)", "both", "po1"]);
  });

  it("detail records that are not text-like (a drawing, a decision, a risk) are not caught by F2", () => {
    const p = foldPlan(recs([rec("lead", "depth=summary"), FLOW.replace("caption", "depth=detail caption"), rec("d1", "depth=detail", "decision"), rec("k1", "depth=detail", "risk")].join("\n\n")));
    expect(p.folded.size).toBe(0);
  });
});

describe("sectionOrder and viewTop", () => {
  it("lists the summary, the lead, the drawings, then the rest, each in file order", () => {
    const records = recs([rec("t1"), rec("t2"), FLOW, rec("lead", "depth=summary"), `:::summary{id=sm section=s lens=po depth=detail}\nSum.\n:::`].join("\n\n"));
    const order = sectionOrder(records);
    expect(order.map((x) => x.r.id)).toEqual(["sm", "lead", "f1", "t1", "t2"]);
    expect(order.map((x) => x.group)).toEqual([0, 0, 1, 2, 2]);
  });

  it("draws the po summary of a section, else its first; the others stay in the file", () => {
    const sum = (id: string, lens: string) => `:::summary{id=${id} section=s${lens ? ` lens=${lens}` : ""}}\nSum ${id}.\n:::`;
    expect(viewTop({ title: "T", sections: [], records: recs([sum("e", "eng"), sum("p", "po"), sum("v", "vis")].join("\n\n")) }).visible.map((r) => r.id)).toEqual(["p"]);
    expect(viewTop({ title: "T", sections: [], records: recs([sum("e", "eng"), sum("v", "vis")].join("\n\n")) }).visible.map((r) => r.id)).toEqual(["e"]);
    expect(viewTop({ title: "T", sections: [], records: recs([sum("n", ""), sum("v", "vis")].join("\n\n")) }).visible.map((r) => r.id)).toEqual(["n"]);
  });

  it("an eng-only record is still drawn: audience no longer hides a record, hidden does", () => {
    const records = recs([rec("a", "audience=eng"), rec("h", "visibility=hidden")].join("\n\n"));
    expect(viewTop({ title: "T", sections: [], records }).visible.map((r) => r.id)).toEqual(["a"]);
  });
});
