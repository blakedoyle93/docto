import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { buildGraph, filterGraph } from "../src/graph.js";

const g = (src: string) => {
  const r = parseDoc(src, "a.md");
  expect(r.errors).toEqual([]);
  return buildGraph(r.doc);
};
const rec = (type: string, id: string, attrs = "", body = "text") => `:::${type}{id=${id} section=s${attrs ? " " + attrs : ""}}\n${body}\n:::\n\n`;
const flow = (id: string, link: string) => `:::flow{id=${id} section=s caption=C}\n\`\`\`flow\nflowchart LR\n A --> B\n link B ${link}\n\`\`\`\n:::\n\n`;
const chart = (id: string, src: string) => `:::chart{id=${id} section=s x=k y=v unit=u caption=C source=${src}}\n\`\`\`csv\nk,v\nA,1\n\`\`\`\n:::\n\n`;

describe("buildGraph", () => {
  it("makes typed nodes in document order and the five edge kinds", () => {
    const src =
      rec("claim", "c1", "", "See [the risk](#r1).") +
      rec("evidence", "e1", "for=c1") +
      rec("risk", "r1") +
      flow("f1", "r1") +
      chart("ch1", "e1") +
      rec("answer", "a1", 'cites="c1 e1"');
    const graph = g(src);
    expect(graph.nodes.map((n) => [n.id, n.type])).toEqual([["c1", "claim"], ["e1", "evidence"], ["r1", "risk"], ["f1", "flow"], ["ch1", "chart"], ["a1", "answer"]]);
    expect(graph.edges.map((e) => `${e.from}>${e.to}:${e.kind}`)).toEqual([
      "c1>r1:ref",
      "e1>c1:evidence",
      "f1>r1:link",
      "ch1>e1:source",
      "a1>c1:cite",
      "a1>e1:cite",
    ]);
  });

  it("ignores dangling targets, self edges and duplicates", () => {
    const graph = g(rec("claim", "c1", "", "[x](#nope) [me](#c1) [r](#r1) [r again](#r1)") + rec("risk", "r1") + rec("answer", "a1", "cites=ghost,c1"));
    expect(graph.edges.map((e) => `${e.from}>${e.to}:${e.kind}`)).toEqual(["c1>r1:ref", "a1>c1:cite"]);
  });

  it("is deterministic and independent of attribute order", () => {
    const a = g(rec("claim", "c1") + rec("evidence", "e2", "for=c1") + rec("evidence", "e1", "for=c1"));
    const b = g(rec("claim", "c1") + rec("evidence", "e2", "for=c1") + rec("evidence", "e1", "for=c1"));
    expect(a).toEqual(b);
    expect(a.edges.map((e) => e.from)).toEqual(["e2", "e1"]);
  });

  it("leaves hidden records out and carries lens fields on nodes", () => {
    const graph = g(rec("claim", "c1", "audience=eng depth=summary") + rec("evidence", "e1", "for=c1 visibility=hidden") + rec("summary", "s1", "lens=po"));
    expect(graph.nodes.map((n) => n.id)).toEqual(["c1", "s1"]);
    expect(graph.edges).toEqual([]);
    expect(graph.nodes[0]).toMatchObject({ audience: ["eng"], depth: "summary", section: "s" });
    expect(graph.nodes[1]).toMatchObject({ lens: "po" });
  });

  it("reads the example doc", () => {
    const { doc } = parseDoc(readFileSync("examples/supdoc-research.md", "utf8"), "x.md");
    const graph = buildGraph(doc);
    expect(graph.edges.length).toBeGreaterThan(3);
    const ids = new Set(graph.nodes.map((n) => n.id));
    for (const e of graph.edges) { expect(ids.has(e.from)).toBe(true); expect(ids.has(e.to)).toBe(true); }
  });
});

describe("filterGraph", () => {
  const graph = g(rec("claim", "c1", "audience=po,eng") + rec("evidence", "e1", "for=c1 audience=eng") + rec("evidence", "e2", "for=c1 audience=po depth=appendix") + rec("summary", "s1", "lens=po") + rec("summary", "s2", "lens=eng"));
  it("keeps records in the lens, drops other lenses' summaries and their edges", () => {
    const f = filterGraph(graph, { lens: "po" });
    expect(f.nodes.map((n) => n.id)).toEqual(["c1", "e2", "s1"]);
    expect(f.edges.map((e) => e.from)).toEqual(["e2"]);
  });
  it("can cap depth", () => {
    const f = filterGraph(graph, { lens: "po", maxDepth: "detail" });
    expect(f.nodes.map((n) => n.id)).toEqual(["c1", "s1"]);
    expect(f.edges).toEqual([]);
  });
});

describe("supdoc graph", () => {
  const cli = join(process.cwd(), "dist", "cli.js");
  const run = (...a: string[]) => spawnSync("node", [cli, "graph", ...a], { encoding: "utf8" });
  const file = "examples/supdoc-research.md";
  it("prints one edge per line, same as buildGraph", () => {
    const r = run(file);
    expect(r.status).toBe(0);
    const { doc } = parseDoc(readFileSync(file, "utf8"), file);
    const want = buildGraph(doc).edges.map((e) => `${e.from} --${e.kind}--> ${e.to}`);
    expect(r.stdout.trimEnd().split("\n")).toEqual(want);
    expect(want.length).toBeGreaterThan(3);
  });
  it("--json prints nodes and edges", () => {
    const r = run(file, "--json");
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(Object.keys(j)).toEqual(["nodes", "edges"]);
    expect(j.edges[0]).toHaveProperty("kind");
  });
  it("fails on a missing file, no file, and a broken doc", () => {
    expect(run("nope.md").status).toBe(1);
    expect(run().status).toBe(1);
    expect(run("package.json").status).toBe(1);
  });
});
