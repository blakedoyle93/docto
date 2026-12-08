import { describe, it, expect, beforeAll } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { MOCK_TEMPLATES, newDoc, runOp, textId, addChart, addDiagram, addFlow, addMock, addSequence, addTimeline, addSection, addSummary, moveRecord, moveSection, setAttr } from "../src/edit.js";
import { approveAll } from "./approve-all.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");

// CLI tests run dist/cli.js. `npm test` runs tsc first; this guard covers a bare `npx vitest` so it never tests stale dist.
beforeAll(() => {
  const src = join(root, "src");
  const newest = Math.max(...readdirSync(src).filter((f) => f.endsWith(".ts")).map((f) => statSync(join(src, f)).mtimeMs));
  if (!existsSync(cli) || statSync(cli).mtimeMs < newest) spawnSync("npx", ["tsc"], { cwd: root, encoding: "utf8", timeout: 15000 });
}, 120000);
const example = readFileSync(join(root, "examples", "doctopus-research.md"), "utf8");
const chart = { section: "costs", x: "item", y: "usd", unit: "USD", caption: "Cost by item", csv: "item,usd\\nModel,4\\nHosting,0" };

const okSrc = (r: ReturnType<typeof addChart>) => {
  if (!r.ok) throw new Error(r.errors.join("|"));
  return r;
};

describe("addChart", () => {
  it("adds a pending chart that parses clean, after the named record", () => {
    const r = okSrc(addChart(example, "d.md", { ...chart, after: "c-cost-company", source: "c-cost-company" }));
    const { doc, errors } = parseDoc(r.source, "d.md");
    expect(errors).toEqual([]);
    const ids = doc.records.map((x) => x.id);
    expect(ids.indexOf("chart-costs-1")).toBe(ids.indexOf("c-cost-company") + 1);
    const c = doc.records.find((x) => x.id === "chart-costs-1");
    expect(c?.status).toBe("pending");
    expect(c?.chart?.rows).toEqual([{ label: "Model", value: 4 }, { label: "Hosting", value: 0 }]);
    expect(r.source.split("\n").length).toBeGreaterThan(example.split("\n").length);
  });
  it("never collides ids", () => {
    const a = okSrc(addChart(example, "d.md", chart));
    const b = okSrc(addChart(a.source, "d.md", chart));
    expect([a.id, b.id]).toEqual(["chart-costs-1", "chart-costs-2"]);
  });
  it("rejects bad csv, unknown section, unknown --after, bad attribute text", () => {
    expect(addChart(example, "d.md", { ...chart, csv: "item,usd\\nModel,abc" }).ok).toBe(false);
    expect(addChart(example, "d.md", { ...chart, section: "nope" })).toEqual({ ok: false, errors: ['section "nope" is not declared in frontmatter'] });
    expect(addChart(example, "d.md", { ...chart, after: "zzz" })).toEqual({ ok: false, errors: ['--after: no record "zzz"'] });
    expect(addChart(example, "d.md", { ...chart, caption: 'say "hi"' }).ok).toBe(false);
    expect(addChart(example, "d.md", { ...chart, source: "missing" }).ok).toBe(false);
  });
  it("refuses a doc that already has errors", () => {
    const r = addChart(example + "\nstray text\n", "d.md", chart);
    expect(r.ok).toBe(false);
  });
  it("keeps CRLF files CRLF", () => {
    const crlf = example.replace(/\n/g, "\r\n");
    const r = okSrc(addChart(crlf, "d.md", chart));
    expect(r.source.replace(/\r\n/g, "").includes("\n")).toBe(false);
  });
});

describe("addSummary", () => {
  it("adds a lens summary", () => {
    const r = okSrc(addSummary(example, "d.md", { section: "costs", lens: "po", text: "Cheap to run.\\nAbout $5 a month." }));
    const s = parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id);
    expect(s?.lens).toBe("po");
    expect(s?.body).toBe("Cheap to run.\nAbout $5 a month.");
  });
  it("takes no lens: the summary is written for po, the one the page draws", () => {
    const r = okSrc(addSummary(example, "d.md", { section: "costs", text: "Cheap to run." }));
    expect(parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id)?.lens).toBe("po");
    expect(runOp(example, "d.md", "add-summary", { section: "costs", text: "Cheap to run." }).ok).toBe(true);
  });
  it("set refuses a bad audience or lens, as it does a bad depth, though the parser would only warn", () => {
    const rec = parseDoc(example, "d.md").doc.records.find((x) => x.type === "claim")!;
    expect(setAttr(example, "d.md", { id: rec.id, key: "audience", value: "boss" }).ok).toBe(false);
    expect(setAttr(example, "d.md", { id: rec.id, key: "audience", value: "po,eng" }).ok).toBe(true);
  });
  it("rejects a bad lens or depth", () => {
    expect(addSummary(example, "d.md", { section: "costs", lens: "ceo", text: "x" }).ok).toBe(false);
    expect(addSummary(example, "d.md", { section: "costs", lens: "po", text: "x", depth: "huge" }).ok).toBe(false);
  });
});

describe("addSection", () => {
  const ids = (src: string) => parseDoc(src, "d.md").doc.sections.map((s) => s.id);
  it("appends and inserts after, touching only the new lines", () => {
    const a = okSrc(addSection(example, "d.md", { id: "next", title: "What is next" }));
    expect(ids(a.source).slice(-1)).toEqual(["next"]);
    const b = okSrc(addSection(example, "d.md", { id: "mid", title: "Mid: point", after: "goals" }));
    expect(ids(b.source).slice(0, 4)).toEqual(["context", "goals", "mid", "design"]);
    const oldLines = example.split("\n");
    const newLines = b.source.split("\n");
    expect(newLines.length).toBe(oldLines.length + 2);
    expect(newLines.filter((l) => !oldLines.includes(l))).toEqual(["  - id: mid", '    title: "Mid: point"']);
  });
  it("rejects duplicates, bad ids and unknown --after", () => {
    expect(addSection(example, "d.md", { id: "goals", title: "x" }).ok).toBe(false);
    expect(addSection(example, "d.md", { id: "1bad", title: "x" }).ok).toBe(false);
    expect(addSection(example, "d.md", { id: "ok", title: "x", after: "nope" }).ok).toBe(false);
  });
});

describe("docto add (cli)", () => {
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-add-"));
    copyFileSync(join(root, "examples", "doctopus-research.md"), join(dir, "d.md"));
    return join(dir, "d.md");
  };
  const run = (...a: string[]) => spawnSync("node", [cli, "add", ...a], { encoding: "utf8", timeout: 15000 });
  const base = ["chart", "FILE", "--section", "costs", "--x", "item", "--y", "usd", "--unit", "USD", "--caption", "Cost", "--csv", "item,usd\\nA,1"];
  const withFile = (f: string, extra: string[] = [], args = base) => [...args.map((a) => (a === "FILE" ? f : a)), ...extra];

  it("dry run prints a diff and writes nothing; real run writes", () => {
    const f = setup();
    const before = readFileSync(f, "utf8");
    const dry = run(...withFile(f, ["--dry-run"]));
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/^@@ line \d+, -0 \+\d+ @@/);
    expect(dry.stdout).toMatch(/\+:::chart\{id=chart-costs-1 /);
    expect(readFileSync(f, "utf8")).toBe(before);
    const real = run(...withFile(f));
    expect(real.status).toBe(0);
    expect(readFileSync(f, "utf8")).not.toBe(before);
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
  });
  it("a failing edit exits 1 and leaves the file byte-identical", () => {
    const f = setup();
    const before = readFileSync(f, "utf8");
    const r = run(...withFile(f, [], base.map((a) => (a === "item,usd\\nA,1" ? "item,usd\\nA,x" : a))));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/would break the doc/);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("move and set via the cli", () => {
    const f = setup();
    const before = readFileSync(f, "utf8");
    const id = parseDoc(before, f).doc.records.find((r) => r.depth === "detail")!.id;
    expect(spawnSync("node", [cli, "set", f, id, "depth=bogus"], { encoding: "utf8", timeout: 15000 }).status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(before);
    const dry = spawnSync("node", [cli, "set", f, id, "depth=summary", "status=draft", "--dry-run"], { encoding: "utf8", timeout: 15000 });
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/^@@ line \d+, -1 \+1 @@/);
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(spawnSync("node", [cli, "set", f, id, "depth=summary", "status=draft"], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    expect(spawnSync("node", [cli, "move", "section", f, "risks", "--first"], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
  });
  it("reports missing and unknown flags", () => {
    const f = setup();
    expect(run("chart", f, "--section", "costs").stderr).toMatch(/needs --x, --y, --unit, --caption/);
    expect(run("chart", f, "--bogus", "1").stderr).toMatch(/unknown flag --bogus/);
    expect(run("nope", f).status).toBe(1);
  });
});

describe("moveRecord", () => {
  const recs = parseDoc(example, "d.md").doc.records;
  const costs = recs.filter((r) => r.section === "costs").map((r) => r.id);
  const [a, b] = costs as [string, string];
  const last = recs[recs.length - 1]!.id;

  it("moves a record and moving it back is byte-identical", () => {
    const orderBefore = recs.map((r) => r.id);
    const m = okSrc(moveRecord(example, "d.md", { id: a, after: last }));
    const ids = parseDoc(m.source, "d.md").doc.records.map((r) => r.id);
    // The record lands after the last one; evidence written straight under it travels with it.
    expect(ids.indexOf(a)).toBeGreaterThan(ids.indexOf(last));
    expect(ids.length).toBe(orderBefore.length);
    // Back in front of the record of its own section that followed it (a record takes the section it lands in).
    const back = okSrc(moveRecord(m.source, "d.md", { id: a, before: costs[2] as string }));
    expect(back.source).toBe(example);
  });
  it("moves before an anchor", () => {
    const m = okSrc(moveRecord(example, "d.md", { id: b, before: a }));
    const ids = parseDoc(m.source, "d.md").doc.records.map((r) => r.id);
    expect(ids.indexOf(b)).toBe(ids.indexOf(a) - 1);
  });
  it("re-homes with --section and rewrites section=", () => {
    const m = okSrc(moveRecord(example, "d.md", { id: a, section: "risks" }));
    const moved = parseDoc(m.source, "d.md").doc.records.find((r) => r.id === a);
    expect(moved?.section).toBe("risks");
  });
  it("rejects self-anchor, unknown ids, no target", () => {
    expect(moveRecord(example, "d.md", { id: a, after: a }).ok).toBe(false);
    expect(moveRecord(example, "d.md", { id: "zzz", after: a }).ok).toBe(false);
    expect(moveRecord(example, "d.md", { id: a, after: "zzz" }).ok).toBe(false);
    expect(moveRecord(example, "d.md", { id: a }).ok).toBe(false);
    expect(moveRecord(example, "d.md", { id: a, section: "nope" }).ok).toBe(false);
  });
});

describe("moveSection", () => {
  const ids = (src: string) => parseDoc(src, "d.md").doc.sections.map((s) => s.id);
  it("reorders and only the sections lines change", () => {
    const orig = ids(example);
    const m = okSrc(moveSection(example, "d.md", { id: "risks", before: "goals" }));
    expect(ids(m.source)).toEqual(["context", "risks", ...orig.filter((x) => x !== "context" && x !== "risks")]);
    const oldL = example.split("\n");
    const newL = m.source.split("\n");
    expect(newL.length).toBe(oldL.length);
    const changed = newL.filter((l, i) => l !== oldL[i]).length;
    expect(changed).toBeLessThanOrEqual(orig.length * 2);
    expect(newL.slice(newL.indexOf("---", 1))).toEqual(oldL.slice(oldL.indexOf("---", 1)));
  });
  it("first, last, after, and round trip", () => {
    const orig = ids(example);
    expect(ids(okSrc(moveSection(example, "d.md", { id: "costs", first: true })).source)[0]).toBe("costs");
    expect(ids(okSrc(moveSection(example, "d.md", { id: "context", last: true })).source).slice(-1)).toEqual(["context"]);
    const m = okSrc(moveSection(example, "d.md", { id: "context", after: "goals" }));
    const back = okSrc(moveSection(m.source, "d.md", { id: "context", first: true }));
    expect(back.source).toBe(example);
    expect(ids(back.source)).toEqual(orig);
  });
  it("rejects bad input", () => {
    expect(moveSection(example, "d.md", { id: "context" }).ok).toBe(false);
    expect(moveSection(example, "d.md", { id: "nope", first: true }).ok).toBe(false);
    expect(moveSection(example, "d.md", { id: "context", before: "context" }).ok).toBe(false);
    expect(moveSection(example, "d.md", { id: "context", first: true, last: true }).ok).toBe(false);
  });
});

describe("setAttr", () => {
  const target = parseDoc(example, "d.md").doc.records.find((r) => r.depth === "detail")!.id;
  it("changes an existing attribute and adds a missing one", () => {
    const a = okSrc(setAttr(example, "d.md", { id: target, key: "depth", value: "summary" }));
    expect(parseDoc(a.source, "d.md").doc.records.find((r) => r.id === target)?.depth).toBe("summary");
    const b = okSrc(setAttr(example, "d.md", { id: target, key: "status", value: "draft" }));
    expect(parseDoc(b.source, "d.md").doc.records.find((r) => r.id === target)?.status).toBe("draft");
    expect(b.source.split("\n").length).toBe(example.split("\n").length);
  });
  it("changes exactly one line", () => {
    const a = okSrc(setAttr(example, "d.md", { id: target, key: "audience", value: "po" }));
    const oldL = example.split("\n");
    expect(a.source.split("\n").filter((l, i) => l !== oldL[i]).length).toBe(1);
  });
  it("rejects a bad value with the parser's message, an unknown key, an unknown id", () => {
    const bad = setAttr(example, "d.md", { id: target, key: "depth", value: "bogus" });
    expect(bad.ok === false && bad.errors.join("\n")).toMatch(/invalid depth "bogus" \(use summary, detail, appendix\)/);
    expect(setAttr(example, "d.md", { id: target, key: "id", value: "x" }).ok).toBe(false);
    expect(setAttr(example, "d.md", { id: "zzz", key: "depth", value: "summary" }).ok).toBe(false);
  });
});

describe("addDiagram and addMock", () => {
  it("adds a valid mermaid diagram, pending", () => {
    const r = okSrc(addDiagram(example, "d.md", { section: "design", caption: "Flow", source: "flowchart LR\\nA[Reader] --> B[Viewer]" }));
    const d = parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id);
    expect(d?.mermaid).toBe("flowchart LR\nA[Reader] --> B[Viewer]");
    expect(d?.status).toBe("pending");
  });
  it("rejects invalid mermaid with a line number before writing", () => {
    const r = addDiagram(example, "d.md", { section: "design", caption: "x", source: "graph sideways\\nA-->B" });
    expect(r.ok === false && r.errors[0]).toMatch(/^diagram: line 1/);
    expect(addDiagram(example, "d.md", { section: "design", caption: "x", source: "flowchart LR\\nclick A foo" }).ok).toBe(false);
  });
  it("adds the login mock template, which parses with 2 screens and 1 trace", () => {
    const t = MOCK_TEMPLATES.login!;
    const r = okSrc(addMock(example, "d.md", { section: "design", caption: "Sign in", start: t.start, body: t.body }));
    const m = parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id)?.mock;
    expect(m?.screens.length).toBe(2);
    expect(m?.traces.length).toBe(1);
  });
  it("rejects a mock with a script or a dangling data-go", () => {
    const body = "```screen a\n<h1>x</h1><script>1</script>\n```";
    const r = addMock(example, "d.md", { section: "design", caption: "x", start: "a", body });
    expect(r.ok === false && r.errors.join("\n")).toMatch(/<script> is not allowed/);
    const dangling = "```screen a\n<h1>x</h1><button data-go=\"zz\">go</button>\n```";
    expect(addMock(example, "d.md", { section: "design", caption: "x", start: "a", body: dangling }).ok).toBe(false);
  });
});

describe("addFlow", () => {
  const src = "flowchart LR\\n  A[Client] -->|GET| B[Cache]\\n  B --> C[Store]\\n  link C c-store";
  it("adds a flow record, pending, that parses with the link", () => {
    const r = okSrc(addFlow(example, "d.md", { section: "design", caption: "Read path", source: src, after: "c-store" }));
    const rec = parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id);
    expect(rec?.type).toBe("flow");
    expect(rec?.status).toBe("pending");
    expect(rec?.flow?.links).toEqual({ C: "c-store" });
    expect(r.id).toMatch(/^flow-design-/);
  });
  it("rejects a bad flow with a line number, a link to no record, and does not write", () => {
    const bad = addFlow(example, "d.md", { section: "design", caption: "x", source: "flowchart LR\\nA --> B\\nclick A foo" });
    expect(bad.ok === false && bad.errors[0]).toMatch(/^flow: line 3/);
    const dangling = addFlow(example, "d.md", { section: "design", caption: "x", source: "flowchart LR\\nA --> B\\nlink A nope" });
    expect(dangling.ok === false && dangling.errors.join("\n")).toMatch(/link "nope" is not a record/);
    expect(addFlow(example, "d.md", { section: "design", caption: "x", source: "```\\nflowchart LR" }).ok).toBe(false);
  });
  it("runOp add-flow works, needs its args, and accepts first", () => {
    const first = runOp(example, "d.md", "add-flow", { section: "design", caption: "Top", source: "flowchart LR\\nA-->B", first: "1" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const ids = parseDoc(first.source, "d.md").doc.records.filter((r) => r.section === "design").map((r) => r.id);
    expect(ids[0]).toBe(first.id);
    const missing = runOp(example, "d.md", "add-flow", { section: "design", caption: "x" });
    expect(missing.ok === false && missing.errors[0]).toMatch(/add-flow needs source/);
  });
  it("cli: --dry-run prints a diff, --source-file works, a bad flow exits 1 and leaves the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-flow-"));
    const f = join(dir, "d.md");
    copyFileSync(join(root, "examples", "doctopus-research.md"), f);
    const before = readFileSync(f, "utf8");
    const run = (...a: string[]) => spawnSync("node", [cli, "add", "flow", f, ...a], { encoding: "utf8", timeout: 15000 });
    const dry = run("--section", "design", "--caption", "C", "--source", "flowchart LR\\nA-->B", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/\+:::flow\{id=flow-design-1 /);
    expect(readFileSync(f, "utf8")).toBe(before);
    writeFileSync(join(dir, "f.txt"), "flowchart TD\n  X --> Y\n");
    expect(run("--section", "design", "--caption", "C", "--source-file", join(dir, "f.txt"), "--id", "my-flow").status).toBe(0);
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    expect(readFileSync(f, "utf8")).toContain(":::flow{id=my-flow ");
    const after = readFileSync(f, "utf8");
    const bad = run("--section", "design", "--caption", "C", "--source", "flowchart LR\\nA-->B\\nclick A x");
    expect(bad.status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(after);
    expect(run("--section", "design", "--source", "flowchart LR\\nA-->B").status).toBe(1);
  });
});

describe("skill matches the cli", () => {
  it("every command the skill names is in --help", () => {
    const skill = readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8");
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout;
    const named = [...skill.matchAll(/`((?:add|move|set-doc|set|graph|new|log|delete)(?: (?:chart|diagram|flow|sequence|timeline|mock|summary|section|claim|evidence|decision|conflict|risk|term|goal|problem|impact|options|figure))?)[ `:]/g)].map((m) => m[1] as string);
    expect(named.length).toBeGreaterThan(5);
    for (const n of ["log", "set-doc", "add conflict"]) expect(named, n).toContain(n);
    for (const n of new Set(named)) expect(help, n).toContain(`docto ${n}`);
  });
});

describe("first: top of section", () => {
  it("add-summary with first goes before the first record of the section and the file stays valid", () => {
    const src = readFileSync("examples/doctopus-research.md", "utf8");
    const { doc } = parseDoc(src, "x.md");
    const sec = doc.sections[0].id;
    const firstRec = doc.records.find((r) => r.section === sec)!;
    const res = runOp(src, "x.md", "add-summary", { section: sec, lens: "po", text: "Lead.", first: "1" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const after = parseDoc(res.source, "x.md");
    expect(after.errors).toHaveLength(0);
    const ids = after.doc.records.filter((r) => r.section === sec).map((r) => r.id);
    expect(ids[0]).toBe(res.id);
    expect(ids[1]).toBe(firstRec.id);
  });
  it("an explicit after wins over first, and move-section keeps its own first", () => {
    const src = readFileSync("examples/doctopus-research.md", "utf8");
    const { doc } = parseDoc(src, "x.md");
    const r0 = doc.records[0];
    const res = runOp(src, "x.md", "add-summary", { section: r0.section, lens: "po", text: "T.", after: r0.id, first: "1" });
    expect(res.ok).toBe(true);
    const mv = runOp(src, "x.md", "move-section", { id: doc.sections[1].id, first: "1" });
    expect(mv.ok).toBe(true);
  });
});

describe("addSequence", () => {
  const src = "participants Reader, Viewer\\nReader->>Viewer: open\\nViewer-->>Reader: page\\nNote over Viewer: cached\\nlink Viewer c-store";
  it("adds a pending sequence record that parses with the link", () => {
    const r = okSrc(addSequence(example, "d.md", { section: "design", caption: "Open", source: src, after: "c-store" }));
    const rec = parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id);
    expect(rec?.type).toBe("sequence");
    expect(rec?.status).toBe("pending");
    expect(rec?.sequence?.links).toEqual({ Viewer: "c-store" });
    expect(r.id).toMatch(/^sequence-design-/);
  });
  it("rejects bad input with a line number, a dangling link, fences, and a bad depth", () => {
    const bad = addSequence(example, "d.md", { section: "design", caption: "x", source: "participants A, B\\nA->>Z: hi" });
    expect(bad.ok === false && bad.errors[0]).toMatch(/^sequence: line 2: message: no participant "Z"/);
    const dangling = addSequence(example, "d.md", { section: "design", caption: "x", source: "participants A, B\\nA->>B: hi\\nlink A nope" });
    expect(dangling.ok === false && dangling.errors.join("\n")).toMatch(/link "nope" is not a record/);
    expect(addSequence(example, "d.md", { section: "design", caption: "x", source: "```\\nparticipants A, B" }).ok).toBe(false);
    expect(addSequence(example, "d.md", { section: "design", caption: "x", source: "participants A, B\\nA->>B: hi", depth: "deep" }).ok).toBe(false);
  });
  it("runOp add-sequence needs its args and accepts first", () => {
    const first = runOp(example, "d.md", "add-sequence", { section: "design", caption: "Top", source: "participants A, B\\nA->>B: x", first: "1" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const ids = parseDoc(first.source, "d.md").doc.records.filter((r) => r.section === "design").map((r) => r.id);
    expect(ids[0]).toBe(first.id);
    const missing = runOp(example, "d.md", "add-sequence", { section: "design", caption: "x" });
    expect(missing.ok === false && missing.errors[0]).toMatch(/add-sequence needs source/);
  });
});

describe("addTimeline", () => {
  const src = "2026-03 | Launch | Went live\\n2025 | Idea";
  it("adds a pending timeline record with sorted rows", () => {
    const r = okSrc(addTimeline(example, "d.md", { section: "decisions", caption: "Dates", source: src }));
    const rec = parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id);
    expect(rec?.type).toBe("timeline");
    expect(rec?.status).toBe("pending");
    expect(rec?.timeline?.rows.map((x) => x.label)).toEqual(["Idea", "Launch"]);
    expect(r.id).toMatch(/^timeline-decisions-/);
  });
  it("rejects a bad row with a line number, and fences", () => {
    const bad = addTimeline(example, "d.md", { section: "design", caption: "x", source: "2026 | A\\nsoon | B" });
    expect(bad.ok === false && bad.errors[0]).toMatch(/^timeline: line 2: "soon" is not a date/);
    expect(addTimeline(example, "d.md", { section: "design", caption: "x", source: "```\\n2026 | A" }).ok).toBe(false);
  });
  it("runOp add-timeline accepts first", () => {
    const first = runOp(example, "d.md", "add-timeline", { section: "design", caption: "Top", source: "2026 | A", first: "1" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(parseDoc(first.source, "d.md").doc.records.filter((r) => r.section === "design")[0]?.id).toBe(first.id);
  });
});

describe("cli add sequence and timeline", () => {
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-st-"));
    const f = join(dir, "d.md");
    copyFileSync(join(root, "examples", "doctopus-research.md"), f);
    return { dir, f };
  };
  it("dry-run prints a diff and writes nothing, a real run passes check, a bad source exits 1", () => {
    const { dir, f } = setup();
    const before = readFileSync(f, "utf8");
    const run = (kind: string, ...a: string[]) => spawnSync("node", [cli, "add", kind, f, ...a], { encoding: "utf8", timeout: 15000 });
    const dry = run("sequence", "--section", "design", "--caption", "C", "--source", "participants A, B\\nA->>B: x", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/\+:::sequence\{id=sequence-design-1 /);
    expect(readFileSync(f, "utf8")).toBe(before);
    writeFileSync(join(dir, "t.txt"), "2026-01 | Start\n2026-02 | Next | more\n");
    expect(run("timeline", "--section", "decisions", "--caption", "C", "--source-file", join(dir, "t.txt"), "--id", "my-tl").status).toBe(0);
    expect(readFileSync(f, "utf8")).toContain(":::timeline{id=my-tl ");
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    const after = readFileSync(f, "utf8");
    const bad = run("sequence", "--section", "design", "--caption", "C", "--source", "participants A, B\\nA->>C: x");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/sequence: line 2: message: no participant "C"/);
    expect(run("timeline", "--section", "design", "--source", "2026 | A").status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(after);
  });
});

describe("add-claim, add-evidence, add-decision, add-risk, add-term, add-goal", () => {
  const TYPES = ["claim", "decision", "risk", "term", "goal"] as const;
  const count = () => parseDoc(example, "d.md").doc.records.length;
  it("each type adds one pending detail record that parses clean, with a generated id", () => {
    for (const t of TYPES) {
      const res = runOp(example, "d.md", `add-${t}`, { section: "costs", text: `A ${t} body.` });
      expect(res.ok, t).toBe(true);
      if (!res.ok) continue;
      // A claim is named from its text (tests/hash-ids.test.ts); the rest are numbered.
      expect(res.id).toBe(t === "claim" ? textId("claim", "costs", "A claim body.", new Set()) : `${t}-costs-1`);
      const { doc, errors } = parseDoc(res.source, "d.md");
      expect(errors).toEqual([]);
      const r = doc.records.find((x) => x.id === res.id)!;
      expect(r.type).toBe(t);
      expect(r.status).toBe("pending");
      expect(r.depth).toBe("detail");
      expect(r.body).toBe(`A ${t} body.`);
    }
  });
  it("ids never collide, first places the record, explicit id and depth are honoured", () => {
    const a = runOp(example, "d.md", "add-claim", { section: "costs", text: "One." });
    if (!a.ok) throw new Error("x");
    const b = runOp(a.source, "d.md", "add-claim", { section: "costs", text: "Two.", first: "1", depth: "summary", id: "lead" });
    if (!b.ok) throw new Error(b.errors.join());
    const ids = parseDoc(b.source, "d.md").doc.records.filter((r) => r.section === "costs").map((r) => r.id);
    expect(ids[0]).toBe("lead");
    const c = runOp(b.source, "d.md", "add-claim", { section: "costs", text: "Three." });
    expect(c.ok && c.id).toBe(textId("claim", "costs", "Three.", new Set()));
    expect(c.ok && c.id).not.toBe(a.id);
    expect(parseDoc(b.source, "d.md").doc.records.find((r) => r.id === "lead")?.depth).toBe("summary");
  });
  it("add-evidence needs for, defaults section and position from the claim, and takes src", () => {
    const res = runOp(example, "d.md", "add-evidence", { for: "c-cost-company", text: "Priced at 4 USD.", src: "docs/a.md:12, 'x'" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { doc, errors } = parseDoc(res.source, "d.md");
    expect(errors).toEqual([]);
    const claim = doc.records.find((r) => r.id === "c-cost-company")!;
    const ev = doc.records.find((r) => r.id === res.id)!;
    expect(ev.for).toBe("c-cost-company");
    expect(ev.section).toBe(claim.section);
    expect(ev.extra.src).toBe("docs/a.md:12, 'x'");
    const ids = doc.records.map((r) => r.id);
    // After the claim and the evidence already under it (wave D: the order written is the order read).
    const under = doc.records.filter((r, i) => i > ids.indexOf("c-cost-company") && i < ids.indexOf(res.id));
    expect(under.every((r) => r.type === "evidence" && r.for === "c-cost-company")).toBe(true);
    expect(doc.records[ids.indexOf(res.id) + 1]?.for).not.toBe("c-cost-company");
    const bad = runOp(example, "d.md", "add-evidence", { text: "x" });
    expect(bad.ok === false && bad.errors[0]).toMatch(/needs for/);
    expect(runOp(example, "d.md", "add-evidence", { for: "nope", text: "x" }).ok).toBe(false);
  });
  it("add-claim with evidence writes both records in one edit", () => {
    const res = runOp(example, "d.md", "add-claim", { section: "costs", text: "Hosting is free.", evidence: "pricing page|Free tier, 0 USD." });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { doc, errors } = parseDoc(res.source, "d.md");
    expect(errors).toEqual([]);
    expect(doc.records.length).toBe(count() + 2);
    const ev = doc.records.find((r) => r.type === "evidence" && r.for === res.id)!;
    expect(ev.body).toBe("Free tier, 0 USD.");
    expect(ev.extra.src).toBe("pricing page");
    expect(runOp(example, "d.md", "add-claim", { section: "costs", text: "x", evidence: "no pipe here" }).ok).toBe(false);
    expect(runOp(example, "d.md", "add-decision", { section: "costs", text: "x", evidence: "a|b" }).ok).toBe(false);
  });
  it("refuses bad input and writes nothing", () => {
    const e = (args: Record<string, string>) => runOp(example, "d.md", "add-claim", { section: "costs", text: "ok", ...args });
    expect(e({ section: "nope" }).ok).toBe(false);
    expect(e({ text: "   " }).ok).toBe(false);
    expect(e({ depth: "huge" }).ok).toBe(false);
    expect(e({ audience: "po,boss" }).ok).toBe(false);
    expect(e({ id: "bad id}" }).ok).toBe(false);
    expect(e({ id: "c-cost-company" }).ok).toBe(false);
    expect(e({ after: "ghost" }).ok).toBe(false);
    expect(e({ src: "x" }).ok).toBe(false);
  });
  it("hostile text: block fences, directives and unbalanced code fences are refused, nothing is written", () => {
    const hostile = [
      "fine\n:::\n:::claim{id=evil section=costs}\npwned\n:::",
      ":::claim{id=evil2 section=costs}",
      "line\n  ::: \nmore",
      "```\nopen fence never closed",
      "text\n::note{a=b}\nmore",
    ];
    for (const text of hostile) {
      for (const args of [{ text: text.replace(/\n/g, "\\n") }, { text, raw: "1" }]) {
        const res = runOp(example, "d.md", "add-claim", { section: "costs", ...args });
        expect(res.ok, text).toBe(false);
        if (!res.ok) expect(res.errors.join(" "), text).toMatch(/line starting with ::|unclosed code fence/);
      }
    }
  });
  it("hostile src and evidence: quotes and newlines are refused, braces and shell text are stored verbatim", () => {
    for (const src of ['a"b', "a\nb", 'x" id=evil']) {
      const res = runOp(example, "d.md", "add-claim", { section: "costs", text: "T.", evidence: `${src}|body` });
      expect(res.ok, src).toBe(false);
      if (!res.ok) expect(res.errors.join(" "), src).toMatch(/quotes and newlines|control characters/);
    }
    for (const src of ["a}b{c", "$(rm -rf)"]) {
      const res = runOp(example, "d.md", "add-claim", { section: "costs", text: "T.", evidence: `${src}|body` });
      expect(res.ok, src).toBe(true);
      if (!res.ok) continue;
      const { doc, errors } = parseDoc(res.source, "d.md");
      expect(errors).toEqual([]);
      expect(doc.records.length).toBe(count() + 2);
      expect(doc.records.find((r) => r.type === "evidence" && r.for === res.id)?.extra.src).toBe(src);
    }
  });
  it("a CRLF doc takes multi-line text and evidence", () => {
    const crlf = example.replace(/\n/g, "\r\n");
    const res = runOp(crlf, "d.md", "add-claim", { section: "costs", text: "a\\nb", evidence: "src|x\\ny" });
    expect(res.ok, res.ok ? "" : res.errors.join("|")).toBe(true);
    if (!res.ok) return;
    const { doc, errors } = parseDoc(res.source, "d.md");
    expect(errors).toEqual([]);
    expect(doc.records.find((r) => r.id === res.id)?.body.replace(/\r\n/g, "\n")).toBe("a\nb");
    const raw = runOp(crlf, "d.md", "add-claim", { section: "costs", text: "c\nd", raw: "1" });
    expect(raw.ok).toBe(true);
  });
  it("evidence text unescapes \\n even with raw, and raw/first parse false, 0 and empty as off", () => {
    const res = runOp(example, "d.md", "add-claim", { section: "costs", text: "lit\\nera", raw: "1", evidence: "s|a\\nb" });
    if (!res.ok) throw new Error(res.errors.join());
    const recs = parseDoc(res.source, "d.md").doc.records;
    expect(recs.find((r) => r.id === res.id)?.body).toBe("lit\\nera");
    expect(recs.find((r) => r.type === "evidence" && r.for === res.id)?.body).toBe("a\nb");
    for (const v of ["false", "0", ""]) {
      const r = runOp(example, "d.md", "add-claim", { section: "costs", text: "x\\ny", raw: v, first: v });
      if (!r.ok) throw new Error(r.errors.join());
      const after = parseDoc(r.source, "d.md").doc.records.filter((x) => x.section === "costs");
      expect(after[0]?.id).not.toBe(r.id);
      expect(after.find((x) => x.id === r.id)?.body).toBe("x\ny");
    }
  });
  it("add-evidence must support a claim, a decision or an assumption", () => {
    const dec = runOp(example, "d.md", "add-risk", { section: "costs", text: "D.", id: "dd" });
    if (!dec.ok) throw new Error("x");
    const r = runOp(dec.source, "d.md", "add-evidence", { for: "dd", text: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/must support a claim, a decision or an assumption/);
  });
  it("cli: add claim --dry-run, --text-file keeps a literal backslash-n, --evidence, add summary --text-file", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-claim-"));
    const f = join(dir, "d.md");
    copyFileSync(join(root, "examples", "doctopus-research.md"), f);
    const before = readFileSync(f, "utf8");
    const run = (...a: string[]) => spawnSync("node", [cli, "add", ...a], { encoding: "utf8", timeout: 15000 });
    const dry = run("claim", f, "--section", "costs", "--text", "Cheap.", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain(`+:::claim{id=${textId("claim", "costs", "Cheap.", new Set())} `);
    expect(readFileSync(f, "utf8")).toBe(before);
    writeFileSync(join(dir, "t.txt"), "Path is C:\\new\\n and a second line.\n\nPara two.\n");
    expect(run("claim", f, "--section", "costs", "--text-file", join(dir, "t.txt"), "--id", "from-file").status).toBe(0);
    const rec = parseDoc(readFileSync(f, "utf8"), f).doc.records.find((r) => r.id === "from-file")!;
    expect(rec.body).toBe("Path is C:\\new\\n and a second line.\n\nPara two.");
    expect(run("claim", f, "--section", "costs", "--text", "Lead.", "--first", "--evidence", "src|Because.").status).toBe(0);
    expect(run("summary", f, "--section", "costs", "--lens", "po", "--text-file", join(dir, "t.txt")).status).toBe(0);
    expect(run("evidence", f, "--for", "from-file", "--text", "Proof.", "--src", "a.md").status).toBe(0);
    expect(run("claim", f, "--section", "costs", "--text", "x", "--first", "--after", "from-file").status).toBe(1);
    expect(run("claim", f, "--section", "costs", "--text", "x", "--text-file", join(dir, "t.txt")).status).toBe(1);
    expect(run("risk", f, "--section", "costs").status).toBe(1);
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
  });
});

describe("newDoc and docto new", () => {
  it("builds a valid doc with ordered sections, quoting hostile titles", () => {
    const r = newDoc({ title: "Plan: Q1 #1 \"big\"", sections: ["intro:Introduction", "why:Why: the reason", "n:yes", "y:2026"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { doc, errors } = parseDoc(r.source, "n.md");
    expect(errors).toEqual([]);
    expect(doc.title).toBe("Plan: Q1 #1 \"big\"");
    expect(doc.sections).toEqual([{ id: "intro", title: "Introduction" }, { id: "why", title: "Why: the reason" }, { id: "n", title: "yes" }, { id: "y", title: "2026" }]);
  });
  it("refuses empty or hostile input", () => {
    expect(newDoc({ title: "", sections: [] }).ok).toBe(false);
    expect(newDoc({ title: "a\nb", sections: [] }).ok).toBe(false);
    expect(newDoc({ title: "T", sections: ["nocolon"] }).ok).toBe(false);
    expect(newDoc({ title: "T", sections: ["bad id:X"] }).ok).toBe(false);
    expect(newDoc({ title: "T", sections: ["a:X", "a:Y"] }).ok).toBe(false);
    expect(newDoc({ title: "T", sections: ["a:"] }).ok).toBe(false);
    expect(newDoc({ title: "T", sections: ["a:X\n  - id: evil"] }).ok).toBe(false);
  });
  it("a doc with no sections is valid and the first add section works on it", () => {
    const r = newDoc({ title: "Empty", sections: [] });
    if (!r.ok) throw new Error("x");
    expect(parseDoc(r.source, "n.md").errors).toEqual([]);
    const s = addSection(r.source, "n.md", { id: "one", title: "One" });
    expect(s.ok).toBe(true);
    if (s.ok) expect(parseDoc(s.source, "n.md").doc.sections).toEqual([{ id: "one", title: "One" }]);
  });
  it("cli: creates the file, check passes, refuses to overwrite, dry-run writes nothing", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-new-"));
    const f = join(dir, "n.md");
    const run = (...a: string[]) => spawnSync("node", [cli, "new", ...a], { encoding: "utf8", timeout: 15000 });
    expect(run(f, "--title", "T", "--section", "a:A", "--section", "b:B", "--dry-run").status).toBe(0);
    expect(existsSync(f)).toBe(false);
    expect(run(f, "--title", "T", "--section", "a:A", "--section", "b:B").status).toBe(0);
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    const before = readFileSync(f, "utf8");
    const again = run(f, "--title", "Other", "--section", "z:Z");
    expect(again.status).toBe(1);
    expect(again.stderr).toMatch(/already exists/);
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(run(join(dir, "m.md")).status).toBe(1);
    expect(run(join(dir, "m.md"), "--title", "T", "--section", "bad").status).toBe(1);
    expect(existsSync(join(dir, "m.md"))).toBe(false);
  });
});

describe("depth defaults and batch set", () => {
  it("chart, diagram, flow, sequence, timeline, mock and the text types all default to depth=detail; summary stays summary", () => {
    const depthOf = (op: string, args: Record<string, string>) => {
      const r = runOp(example, "d.md", op, { section: "costs", ...args });
      if (!r.ok) throw new Error(`${op}: ${r.errors.join("|")}`);
      return parseDoc(r.source, "d.md").doc.records.find((x) => x.id === r.id)?.depth;
    };
    expect(depthOf("add-chart", { x: "item", y: "usd", unit: "USD", caption: "c", csv: "item,usd\\nA,1" })).toBe("detail");
    expect(depthOf("add-diagram", { caption: "c", source: "flowchart LR\\nA-->B" })).toBe("detail");
    expect(depthOf("add-flow", { caption: "c", source: "flowchart LR\\nA-->B" })).toBe("detail");
    expect(depthOf("add-claim", { text: "t" })).toBe("detail");
    expect(depthOf("add-summary", { lens: "po", text: "t" })).toBe("summary");
    expect(depthOf("add-chart", { x: "item", y: "usd", unit: "USD", caption: "c", csv: "item,usd\\nA,1", depth: "summary" })).toBe("summary");
  });
  it("--help says what the default depth is", () => {
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout;
    expect(help).toMatch(/depth=detail/);
  });
  const setup = () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-set-")), "d.md");
    copyFileSync(join(root, "examples", "doctopus-research.md"), f);
    return f;
  };
  const set = (...a: string[]) => spawnSync("node", [cli, "set", ...a], { encoding: "utf8", timeout: 15000 });
  it("set takes several ids (--id a,b,c or a comma list) and several key=value pairs in one call", () => {
    const f = setup();
    const recs = parseDoc(readFileSync(f, "utf8"), f).doc.records;
    const [a, b, c] = recs.slice(0, 3).map((r) => r.id) as [string, string, string];
    expect(set(f, "--id", `${a},${b},${c}`, "depth=appendix", "audience=po").status).toBe(0);
    for (const r of parseDoc(readFileSync(f, "utf8"), f).doc.records.filter((r) => [a, b, c].includes(r.id))) {
      expect(r.depth).toBe("appendix");
      expect(r.audience).toEqual(["po"]);
    }
    expect(set(f, `${a},${b}`, "depth=summary").status).toBe(0);
    expect(set(f, a, "depth=detail", "status=draft").status).toBe(0);
    const after = parseDoc(readFileSync(f, "utf8"), f).doc.records;
    expect(after.find((r) => r.id === a)?.depth).toBe("detail");
    expect(after.find((r) => r.id === b)?.depth).toBe("summary");
    expect(after.find((r) => r.id === c)?.depth).toBe("appendix");
  });
  it("set with a bad id, bad value or an empty id writes nothing", () => {
    const f = setup();
    const before = readFileSync(f, "utf8");
    const a = parseDoc(before, f).doc.records[0]!.id;
    expect(set(f, "--id", `${a},ghost`, "depth=summary").status).toBe(1);
    expect(set(f, "--id", `${a},`, "depth=summary").status).toBe(1);
    expect(set(f, "--id", a, "depth=bogus").status).toBe(1);
    expect(set(f, "--id", a, "depth=summary", "--dry-run").status).toBe(0);
    expect(set(f, "--id", a).status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("approve --all-pending approves every pending record and only those; set --all-pending status=approved is refused", () => {
    const f = setup();
    for (const t of ["one", "two"]) expect(spawnSync("node", [cli, "add", "claim", f, "--section", "costs", "--text", t], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    const pendingBefore = parseDoc(readFileSync(f, "utf8"), f).doc.records.filter((r) => r.status === "pending").map((r) => r.id);
    expect(pendingBefore.length).toBeGreaterThanOrEqual(2);
    const draftId = parseDoc(readFileSync(f, "utf8"), f).doc.records.find((r) => r.status === "approved")!.id;
    expect(set(f, draftId, "status=draft").status).toBe(0);
    const dry = set(f, "--all-pending", "status=approved", "--dry-run");
    expect(dry.status).toBe(1);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.records.filter((r) => r.status === "pending").length).toBe(pendingBefore.length);
    const run = approveAll((...a) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 }), f);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(`${pendingBefore.length}`);
    const after = parseDoc(readFileSync(f, "utf8"), f).doc.records;
    expect(after.filter((r) => r.status === "pending")).toHaveLength(0);
    expect(after.find((r) => r.id === draftId)?.status).toBe("draft");
    const none = spawnSync("node", [cli, "approve", f, "--all-pending"], { encoding: "utf8", timeout: 15000 });
    expect(none.status).toBe(0);
    expect(none.stdout).toMatch(/nothing is pending/);
    expect(set(f, "--all-pending", "status=approved", "someid").status).toBe(1);
    expect(set(f, "--all-pending").status).toBe(1);
  });
});

describe("authoring end to end with only CLI commands", () => {
  it("builds a small doc from nothing: new, add section, add claim with evidence, decision, risk, term, goal, summary, batch set, check --strict, build", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-e2e-"));
    const f = join(dir, "doc.md");
    const sd = (...a: string[]) => {
      const r = spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
      if (r.status !== 0) throw new Error(`docto ${a.join(" ")}: ${r.stderr}`);
      return r.stdout;
    };
    writeFileSync(join(dir, "body.txt"), "Reads are cached for 60 s.\n\n- hit: return\n- miss: load\n");
    sd("new", f, "--title", "Cache rollout", "--section", "rec:Recommendation");
    sd("add", "section", f, "--id", "risks", "--title", "Risks");
    sd("add", "claim", f, "--section", "rec", "--text", "Ship the cache behind a flag.", "--depth", "summary", "--id", "c-ship", "--evidence", "load test|p95 fell from 300 ms to 90 ms");
    sd("add", "claim", f, "--section", "rec", "--text-file", join(dir, "body.txt"), "--id", "claim-rec-1");
    sd("add", "evidence", f, "--for", "claim-rec-1", "--text", "Config doc, section 2.", "--src", "docs/cache.md#ttl");
    sd("add", "decision", f, "--section", "rec", "--text", "Use a 60 s TTL.", "--date", "2026-12-05", "--source", "verbal", "--by", "Blake");
    sd("add", "term", f, "--section", "rec", "--text", "TTL: how long an entry lives.");
    sd("add", "goal", f, "--section", "rec", "--text", "Cut p95 below 100 ms.", "--first");
    sd("add", "risk", f, "--section", "risks", "--text", "Stale reads for up to 60 s.");
    sd("add", "summary", f, "--section", "rec", "--lens", "po", "--text", "A cache makes reads fast.", "--first");
    approveAll((...a) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 }), f);
    const { doc, errors } = parseDoc(readFileSync(f, "utf8"), f);
    expect(errors).toEqual([]);
    expect(doc.records.map((r) => r.type).sort()).toEqual(["claim", "claim", "decision", "evidence", "evidence", "goal", "risk", "summary", "term"]);
    expect(doc.records.every((r) => r.status === "approved")).toBe(true);
    expect(doc.records.find((r) => r.id === "claim-rec-1")?.body).toContain("- miss: load");
    expect(sd("check", f, "--strict")).toMatch(/OK: 9 records in 2 sections/);
    sd("build", f, "-o", join(dir, "out.html"));
    expect(readFileSync(join(dir, "out.html"), "utf8")).toContain("Cache rollout");
  });
});

describe("partial failures leave the file byte-identical", () => {
  const setup = () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-pf-")), "d.md");
    copyFileSync(join(root, "examples", "doctopus-research.md"), f);
    return f;
  };
  const sd = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
  it("set with a bad id as the last of several ids writes nothing", () => {
    const f = setup();
    const before = readFileSync(f, "utf8");
    const [a, b] = parseDoc(before, f).doc.records.map((r) => r.id) as [string, string];
    const r = sd("set", f, "--id", `${a},${b},ghost`, "depth=appendix");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/ghost/);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("set --all-pending where the second key is invalid writes nothing", () => {
    const f = setup();
    expect(sd("add", "claim", f, "--section", "costs", "--text", "p1").status).toBe(0);
    expect(sd("add", "claim", f, "--section", "costs", "--text", "p2").status).toBe(0);
    const before = readFileSync(f, "utf8");
    const r = sd("set", f, "--all-pending", "depth=summary", "status=bogus");
    expect(r.status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(parseDoc(before, f).doc.records.filter((x) => x.status === "pending")).toHaveLength(2);
  });
});
