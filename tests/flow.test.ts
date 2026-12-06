import { describe, it, expect } from "vitest";
import { parseFlow, type Flow } from "../src/flow.js";

const ok = (src: string): Flow => {
  const r = parseFlow(src);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.flow;
};
const errs = (src: string) => {
  const r = parseFlow(src);
  return r.ok ? [] : r.errors.map((e) => `${e.line}: ${e.message}`);
};

describe("parseFlow", () => {
  it("parses direction, shapes and chained edges", () => {
    const f = ok(`flowchart TD\nA[Box] --> B(Round) --> C{Pick}\nC -->|yes| D([Pill])\nC -.-> E\nE ==> A\nE --- D`);
    expect(f.dir).toBe("TD");
    expect(f.nodes.map((n) => `${n.id}:${n.shape}:${n.label}`)).toEqual(["A:box:Box", "B:round:Round", "C:diamond:Pick", "D:pill:Pill", "E:box:E"]);
    expect(f.edges.map((e) => `${e.from}>${e.to}:${e.style}:${e.label ?? ""}`)).toEqual([
      "A>B:solid:", "B>C:solid:", "C>D:solid:yes", "C>E:dotted:", "E>A:thick:", "E>D:open:",
    ]);
  });
  it("accepts graph head, comments, quoted labels with brackets", () => {
    const f = ok(`%% c\ngraph LR\nA["a [x] b"] --> B`);
    expect(f.nodes[0]?.label).toBe("a [x] b");
  });
  it("lets a later definition name a bare node, rejects a conflicting one", () => {
    expect(ok(`flowchart LR\nA --> B\nA[Start]`).nodes[0]?.label).toBe("Start");
    expect(errs(`flowchart LR\nA[One] --> B\nA[Two] --> B`)).toEqual(["3: A is defined twice with different labels"]);
  });
  it("parses nested subgraphs and assigns groups", () => {
    const f = ok(`flowchart LR\nsubgraph srv [Server]\nA --> B\nsubgraph db [Data]\nC\nend\nend\nB --> C\nX --> A`);
    expect(f.groups).toEqual([
      { id: "srv", title: "Server", line: 2 },
      { id: "db", title: "Data", parent: "srv", line: 4 },
    ]);
    expect(Object.fromEntries(f.nodes.map((n) => [n.id, n.group ?? null]))).toEqual({ A: "srv", B: "srv", C: "db", X: null });
  });
  it("derives a group id from a plain title", () => {
    expect(ok(`flowchart LR\nsubgraph The Edge\nA --> B\nend`).groups[0]?.id).toBe("the-edge");
  });
  it("parses link lines", () => {
    expect(ok(`flowchart LR\nA --> B\nlink A c-store`).links).toEqual({ A: "c-store" });
    expect(errs(`flowchart LR\nA --> B\nlink Z c-store`)).toEqual(['3: link: no node "Z"']);
  });
  it("reports line-numbered errors, several at once", () => {
    expect(errs(`flowchart LR\nA[open --> B\nA --x B\nclick A foo`)).toEqual([
      '2: missing "]"',
      "3: unsupported edge at \"--x B\", use -->, ---, -.-> or ==>",
      '4: "click" is not supported, use "link NODE record-id" for click-through',
    ]);
  });
  it("rejects a bad head, unclosed or stray blocks, no edges, html, reserved id", () => {
    expect(errs(`A --> B`)[0]).toMatch(/^1: start with/);
    expect(errs(`flowchart XX\nA --> B`)).toEqual(['1: unknown direction "XX"']);
    expect(errs(`flowchart LR\nsubgraph s [S]\nA --> B`)).toEqual(['3: subgraph "s" is not closed with "end"']);
    expect(errs(`flowchart LR\nA --> B\nend`)).toEqual(['3: "end" without "subgraph"']);
    expect(errs(`flowchart LR\nA`)).toEqual(["1: no edges, add at least one A --> B"]);
    expect(errs(`flowchart LR\nA[<b>x</b>] --> B`)).toEqual(["2: label of A: html is not allowed"]);
    expect(errs(`flowchart LR\nend --> B`)).toEqual(['2: "end" is reserved, pick another node id']);
    expect(errs(``)).toEqual(['1: empty, start with "flowchart LR"']);
  });
  it("enforces the node limit", () => {
    const body = Array.from({ length: 61 }, (_, i) => `N${i} --> N${i + 1}`).join("\n");
    expect(errs(`flowchart LR\n${body}`).join("|")).toMatch(/62 nodes, the limit is 60/);
  });

  it("reads edges written without spaces and keeps hyphens inside ids", () => {
    const r = parseFlow("flowchart LR\nA-->B\nB-.->c-d\nc-d==>E\nE---F");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.flow.nodes.map((n) => n.id)).toEqual(["A", "B", "c-d", "E", "F"]);
    expect(r.flow.edges.map((e) => e.style)).toEqual(["solid", "dotted", "thick", "open"]);
  });
});
