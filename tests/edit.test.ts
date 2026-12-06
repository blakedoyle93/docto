import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { addChart, addSection, addSummary } from "../src/edit.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const example = readFileSync(join(root, "examples", "supdoc-research.md"), "utf8");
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

describe("supdoc add (cli)", () => {
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), "supdoc-add-"));
    copyFileSync(join(root, "examples", "supdoc-research.md"), join(dir, "d.md"));
    return join(dir, "d.md");
  };
  const run = (...a: string[]) => spawnSync("node", [cli, "add", ...a], { encoding: "utf8" });
  const base = ["chart", "FILE", "--section", "costs", "--x", "item", "--y", "usd", "--unit", "USD", "--caption", "Cost", "--csv", "item,usd\\nA,1"];
  const withFile = (f: string, extra: string[] = [], args = base) => [...args.map((a) => (a === "FILE" ? f : a)), ...extra];

  it("dry run prints a diff and writes nothing; real run writes", () => {
    const f = setup();
    const before = readFileSync(f, "utf8");
    const dry = run(...withFile(f, ["--dry-run"]));
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/^@@ line \d+, \+\d+ @@/);
    expect(dry.stdout).toMatch(/\+:::chart\{id=chart-costs-1 /);
    expect(readFileSync(f, "utf8")).toBe(before);
    const real = run(...withFile(f));
    expect(real.status).toBe(0);
    expect(readFileSync(f, "utf8")).not.toBe(before);
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8" }).status).toBe(0);
  });
  it("a failing edit exits 1 and leaves the file byte-identical", () => {
    const f = setup();
    const before = readFileSync(f, "utf8");
    const r = run(...withFile(f, [], base.map((a) => (a === "item,usd\\nA,1" ? "item,usd\\nA,x" : a))));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/would break the doc/);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("reports missing and unknown flags", () => {
    const f = setup();
    expect(run("chart", f, "--section", "costs").stderr).toMatch(/needs --x, --y, --unit, --caption/);
    expect(run("chart", f, "--bogus", "1").stderr).toMatch(/unknown flag --bogus/);
    expect(run("nope", f).status).toBe(1);
  });
});
