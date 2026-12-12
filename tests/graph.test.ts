import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { buildGraph, filterGraph, proseOf } from "../src/graph.js";
import { renderDoc } from "../src/render.js";
import { GRAPH_KIND_TOKEN, GRAPH_SCRIPT, collapseEvidence, graphPanelHtml, shortTitle } from "../src/graph-view.js";

const g = (src: string) => {
  const r = parseDoc(src, "a.md");
  expect(r.errors).toEqual([]);
  return buildGraph(r.doc);
};
const rec = (type: string, id: string, attrs = "", body = "text") => `:::${type}{id=${id} section=s${attrs ? " " + attrs : ""}}\n${body}\n:::\n\n`;
const flow = (id: string, link: string) => `:::flow{id=${id} section=s caption=C}\n\`\`\`flow\nflowchart LR\n A --> B\n link B ${link}\n\`\`\`\n:::\n\n`;
const chart = (id: string, src: string) => `:::chart{id=${id} section=s x=k y=v unit=u caption=C source=${src}}\n\`\`\`csv\nk,v\nA,1\n\`\`\`\n:::\n\n`;

describe("sequence and timeline in the graph", () => {
  const seq = (id: string, link: string) => `:::sequence{id=${id} section=s caption=C}\n\`\`\`sequence\nparticipants A, B\nA->>B: x\nlink B ${link}\n\`\`\`\n:::\n\n`;
  const tl = (id: string) => `:::timeline{id=${id} section=s caption=C}\n\`\`\`timeline\n2026 | A\n\`\`\`\n:::\n\n`;
  it("draws a link edge from a sequence participant link, with caption titles", () => {
    const graph = g(rec("risk", "r1") + seq("q1", "r1") + tl("t1"));
    expect(graph.edges.map((e) => `${e.from}>${e.to}:${e.kind}`)).toEqual(["q1>r1:link"]);
    expect(graph.nodes.map((n) => [n.id, n.type, n.title])).toEqual([["r1", "risk", "text"], ["q1", "sequence", "C"], ["t1", "timeline", "C"]]);
  });
  it("styles sequence and timeline nodes like flow", () => {
    const html = renderDoc(parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n` + rec("risk", "r1") + seq("q1", "r1") + tl("t1"), "a.md").doc);
    expect([GRAPH_KIND_TOKEN.sequence, GRAPH_KIND_TOKEN.timeline]).toEqual([GRAPH_KIND_TOKEN.flow, GRAPH_KIND_TOKEN.flow]);
    expect(html).toContain("gk-sequence");
    expect(html).toContain("gk-timeline");
  });
});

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
    const graph = buildGraph(parseDoc(rec("claim", "c1", "", "[x](#nope) [me](#c1) [r](#r1) [r again](#r1)") + rec("risk", "r1") + rec("answer", "a1", "cites=ghost,c1"), "a.md").doc);
    expect(graph.edges.map((e) => `${e.from}>${e.to}:${e.kind}`)).toEqual(["c1>r1:ref", "a1>c1:cite"]);
  });

  it("is deterministic and independent of attribute order", () => {
    const a = g(rec("claim", "c1") + rec("evidence", "e2", "for=c1") + rec("evidence", "e1", "for=c1"));
    const b = g(rec("claim", "c1") + rec("evidence", "e2", "for=c1 depth=detail audience=eng,po") + rec("evidence", "e1", "audience=eng,po depth=detail for=c1"));
    expect(b.edges).toEqual(a.edges);
    expect(b.nodes.map((n) => n.id)).toEqual(a.nodes.map((n) => n.id));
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
    const { doc } = parseDoc(readFileSync("examples/doctopus-research.md", "utf8"), "x.md");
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

describe("docto graph", () => {
  const cli = join(process.cwd(), "dist", "cli.js");
  const run = (...a: string[]) => spawnSync("node", [cli, "graph", ...a], { encoding: "utf8", timeout: 15000 });
  const file = "examples/doctopus-research.md";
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
    expect(Object.keys(j)).toEqual(["nodes", "edges", "edge_kinds"]);
    expect(j.edges[0]).toHaveProperty("kind");
  });
  it("fails on a missing file, no file, and a broken doc", () => {
    expect(run("nope.md").status).toBe(1);
    expect(run().status).toBe(1);
    expect(run("package.json").status).toBe(1);
  });
});

describe("cites attribute", () => {
  it("is set on answer records only, deduped", () => {
    const r = parseDoc(rec("claim", "c1") + rec("answer", "a1", 'cites="c1, c1 c2"') + rec("claim", "c2", "cites=c1"), "a.md");
    expect(r.errors).toEqual([]);
    expect(r.doc.records.find((x) => x.id === "a1")?.cites).toEqual(["c1", "c2"]);
    expect(r.doc.records.find((x) => x.id === "c2")?.cites).toBeUndefined();
    expect(r.doc.records.find((x) => x.id === "c2")?.extra.cites).toBeUndefined();
  });
  it("errors on a dangling id, not on other types", () => {
    const bad = parseDoc(rec("claim", "c1") + rec("answer", "a1", "cites=c1,ghost"), "a.md");
    expect(bad.errors.map((e) => e.message)).toEqual([expect.stringContaining('"cites" points at unknown id "ghost"')]);
    expect(parseDoc(rec("claim", "c1", "cites=ghost"), "a.md").errors).toEqual([]);
  });
  it("makes no cite edge from a non-answer record", () => {
    expect(g(rec("claim", "c1") + rec("risk", "r1", "cites=c1")).edges).toEqual([]);
  });
});

describe("body refs skip code and images", () => {
  const refs = (body: string) => g(rec("claim", "c1", "", body) + rec("risk", "r1")).edges.length;
  it("finds a plain link", () => expect(refs("[x](#r1)")).toBe(1));
  it("skips backtick and tilde fences, even with a longer closer", () => {
    expect(refs("```\n[x](#r1)\n```")).toBe(0);
    expect(refs("~~~\n[x](#r1)\n~~~")).toBe(0);
    expect(refs("````md\n```\n[x](#r1)\n```\n````")).toBe(0);
    expect(refs("~~~\n[x](#r1)\n~~~\n\nafter [y](#r1)")).toBe(1);
  });
  it("skips indented code blocks but not list continuations", () => {
    expect(refs("Intro\n\n    [x](#r1)")).toBe(0);
    expect(refs("Intro\n\n\t[x](#r1)")).toBe(0);
    expect(refs("- item\n\n    [x](#r1)")).toBe(1);
  });
  it("skips image syntax but not a link around an image", () => {
    expect(refs("![x](#r1)")).toBe(0);
    expect(refs("[![x](a.png)](#r1)")).toBe(1);
  });
  it("proseOf drops inline code", () => expect(proseOf("a `[x](#r1)` b")).not.toContain("#r1"));
});

describe("graph click handler and the hidden-record filter", () => {
  type Fn = (...a: unknown[]) => unknown;
  const load = (findRec: Fn, flashRecord: Fn, say: Fn = () => {}, main: unknown = { addEventListener() {} }) =>
    // The script also listens on the document (Esc and a click outside close the "and N more" list): a stand-in takes those.
    new Function("main", "findRec", "flashRecord", "say", "addEventListener", "document", GRAPH_SCRIPT + "\nreturn {graphClick, graphDepth};")(main, findRec, flashRecord, say, () => {}, { addEventListener() {} }) as {
      graphClick: (e: unknown) => void;
      graphDepth: () => void;
    };
  const click = (href: string, extra: Record<string, unknown> = {}) => {
    const a = { dataset: {} as Record<string, string>, getAttribute: () => href };
    const e = { target: { closest: () => a }, button: 0, prevented: false, preventDefault() { this.prevented = true; }, ...extra };
    return { a, e };
  };

  it("jumps to a record on the page and keeps the hash", () => {
    const flashed: unknown[][] = [];
    const h = load((id) => ({ id }), (...x) => flashed.push(x));
    const { a, e } = click("#c1");
    h.graphClick(e);
    expect(e.prevented).toBe(true);
    expect(flashed).toEqual([["c1", a]]);
  });
  it("hands a record that is not on the page to flashRecord too (it says so), still without a hash change", () => {
    const flashed: unknown[][] = [];
    const h = load(() => null, (...x) => flashed.push(x));
    const { e } = click("#other");
    h.graphClick(e);
    expect(e.prevented).toBe(true);
    expect(flashed[0]?.[0]).toBe("other");
  });
  it("does not throw on a bad escape", () => {
    const said: unknown[] = [], flashed: unknown[] = [];
    const h = load(() => null, (...x) => flashed.push(x), (t) => said.push(t));
    const { e } = click("#%zz");
    expect(() => h.graphClick(e)).not.toThrow();
    expect(e.prevented).toBe(true);
    expect(said).toEqual(["That record is not in this doc"]);
    expect(flashed).toEqual([]);
  });
  it("leaves modified and non-primary clicks to the browser", () => {
    const h = load(() => ({}), () => { throw new Error("flashed"); });
    for (const extra of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) {
      const { e } = click("#c1", extra);
      h.graphClick(e);
      expect(e.prevented).toBe(false);
    }
  });
  it("graphDepth greys out nodes and edges of records that are hidden or not on the page", () => {
    const toggles: Record<string, boolean> = {};
    const node = (id: string) => ({ dataset: { id }, classList: { toggle: (_c: string, on: boolean) => (toggles["n" + id] = on) } });
    const edge = (from: string, to: string) => ({ dataset: { from, to }, classList: { toggle: (_c: string, on: boolean) => (toggles[`e${from}${to}`] = on) } });
    const note = { textContent: "" };
    const panel = {
      querySelectorAll: (sel: string) => (sel === ".fl-node" ? [node("a"), node("b"), node("c")] : [edge("a", "b"), edge("a", "c")]),
      querySelector: () => note,
    };
    const recs: Record<string, unknown> = { a: { closest: () => null }, b: { closest: () => ({}) } };
    const h = load((id) => recs[id as string] ?? null, () => {}, () => {}, { addEventListener() {}, querySelectorAll: () => [panel] });
    h.graphDepth();
    expect(toggles).toEqual({ na: false, nb: true, nc: true, eab: true, eac: true });
    expect(note.textContent).toBe("2 of 3 hidden");
  });
});

describe("record graph drawing", () => {
  const hdr = `---\ntitle: T\nsections:\n  - {id: s, title: S}\n---\n`;
  const build = (src: string) => buildGraph(parseDoc(hdr + src, "a.md").doc);

  it("titles nodes with short words, not ids", () => {
    expect(shortTitle("Lenses may not help real reading, so a gate runs before any AI work is built")).toBe("Lenses may not help real\nreading, so a gate runs…");
    expect(shortTitle("Short one")).toBe("Short one");
    expect(shortTitle("See [the risk](#r1) and `code`")).toBe("See the risk and code");
  });

  it("collapses evidence that only supports a claim into a count, keeps evidence with other links", () => {
    const g = build(rec("claim", "c1") + rec("evidence", "e1", "for=c1") + rec("evidence", "e2", "for=c1") + rec("evidence", "e3", "for=c1", "See [r](#r1).") + rec("risk", "r1") + rec("claim", "c2", "", "[r](#r1)"));
    const { edges, counts } = collapseEvidence(g);
    expect(counts.get("c1")).toBe(2);
    expect(edges.map((e) => `${e.from}>${e.to}`).sort()).toEqual(["c2>r1", "e3>c1", "e3>r1"]);
  });

  it("draws titles and an evidence badge, counts what is drawn, and classes edges by their drawn kind", () => {
    const only = build(rec("claim", "c1") + ["e1", "e2", "e3", "e4"].map((e) => rec("evidence", e, "for=c1")).join(""));
    expect(only.edges.length).toBe(4);
    expect(graphPanelHtml(only, "eng")).toBe("");
    const g = build(
      rec("claim", "c1", "", "Cheap to run [r](#r1) [q](#r2) [t](#r3) [u](#r4).") + ["e1", "e2", "e3"].map((e) => rec("evidence", e, "for=c1")).join("") +
        rec("claim", "c9", "", "Lonely claim") + rec("evidence", "e9", "for=c9") +
        ["r1", "r2", "r3", "r4"].map((r) => rec("risk", r, "", "Risky " + r)).join(""),
    );
    const html = graphPanelHtml(g, "eng");
    expect(html).toContain("Cheap to run");
    expect(html).toContain("3 evidence");
    expect(html).toContain("1 evidence");
    expect(html).toContain("6 records, 4 links");
    expect(html).not.toContain(">e1<");
    expect(html.match(/class="fl-edge fl-dotted ge-ref"/g)?.length).toBe(4);
    expect(html).not.toContain("ge-evidence");
    expect(html).not.toContain("supports");
  });
  it("snake_case words keep their underscores in a title", () => {
    expect(shortTitle("the my_record_id field")).toBe("the my_record_id field");
    expect(shortTitle("_emph_ word")).toBe("emph word");
  });
});
