// Small things that got in the way while writing a real doc with the CLI. One describe per fix.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const HEAD = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n  - id: b\n    title: B\n---\n\n";
const BASE = HEAD + ':::claim{id=c1 section=a refs="github:a/b#1"}\nOne.\n:::\n\n:::claim{id=c2 section=a refs="github:a/b#2"}\nTwo.\n:::\n\n:::claim{id=c3 section=b refs="github:a/b#3"}\nThree.\n:::\n';
const tmp = (src = BASE) => {
  const f = join(mkdtempSync(join(tmpdir(), "loupe-friction-")), "d.md");
  writeFileSync(f, src);
  return f;
};
const run = (args: string[], env: Record<string, string> = {}) => spawnSync("node", [cli, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
const recs = (f: string) => parseDoc(readFileSync(f, "utf8"), f).doc.records;
const help = () => run(["--help"]).stdout;

describe("log --state, add conflict --after/--section, and --between naming the missing id", () => {
  it("log --state proposed records an option that is not decided yet, and a bad state is refused", () => {
    const f = tmp();
    const r = run(["log", f, "--text", "Renew the hold.", "--by", "Mara Okafor", "--state", "proposed", "--section", "b", "--id", "d-renew"], { LOUPE_NOW: "2026-12-04T10:00:00Z" });
    expect(r.status, r.stderr).toBe(0);
    const d = recs(f).find((x) => x.id === "d-renew")!;
    expect([d.type, d.section, d.decision!.state, d.decision!.date]).toEqual(["decision", "b", "proposed", "2026-12-04"]);
    const before = readFileSync(f, "utf8");
    const bad = run(["log", f, "--text", "X.", "--by", "Mara", "--state", "maybe"]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("proposed, made, superseded, rejected");
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(help()).toMatch(/loupe log <file\.md> [^\n]*\[--state proposed\|made\|rejected\]/);
  });

  it("add conflict lands after a record or in a named section", () => {
    const f = tmp();
    expect(run(["add", "conflict", f, "--between", "c1,c3", "--text", "They disagree.", "--after", "c1", "--id", "x1"]).status).toBe(0);
    expect(recs(f).map((r) => r.id)).toEqual(["c1", "x1", "c2", "c3"]);
    expect(run(["add", "conflict", f, "--between", "c1,c2", "--text", "So do these.", "--section", "b", "--id", "x2"]).status).toBe(0);
    expect(recs(f).find((r) => r.id === "x2")!.section).toBe("b");
    expect(help()).toMatch(/loupe add conflict <file\.md> [^\n]*\[--section S\] \[--after ID \| --first\]/);
  });

  it("--between says which id is missing", () => {
    const f = tmp();
    const r = run(["add", "conflict", f, "--between", "c1,nope", "--text", "X."]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('--between: no record "nope"');
    expect(r.stderr).not.toContain('"c1"');
    expect(readFileSync(f, "utf8")).toBe(BASE);
  });
});

describe("--supersedes also marks the older decision superseded, in the same write", () => {
  const DEC = BASE + "\n:::decision{id=d-old section=b date=2026-12-01 decided_by=\"Mara Okafor\" source=meeting}\nHolds last ten minutes.\n:::\n";
  const state = (f: string, id: string) => recs(f).find((r) => r.id === id)!.decision!.state;

  it("log --supersedes: one dry run shows both lines, one write changes both", () => {
    const f = tmp(DEC);
    const args = ["log", f, "--text", "Holds last twenty minutes.", "--by", "Mara Okafor", "--date", "2026-12-03", "--supersedes", "d-old", "--id", "d-new"];
    const dry = run([...args, "--dry-run"]);
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toMatch(/\+:::decision\{id=d-old [^\n]*state=superseded/);
    expect(dry.stdout).toMatch(/\+:::decision\{id=d-new [^\n]*supersedes=d-old/);
    expect(readFileSync(f, "utf8")).toBe(DEC);
    expect(run(args).status).toBe(0);
    expect([state(f, "d-old"), state(f, "d-new")]).toEqual(["superseded", "made"]);
    expect(readFileSync(f, "utf8")).toContain(':::decision{id=d-old section=b date=2026-12-01 decided_by="Mara Okafor" source=meeting state=superseded}');
    expect(run(["check", f, "--strict"]).status).toBe(0);
  });

  it("add decision --supersedes and the log-decision op do the same", async () => {
    const { addText, runOp } = await import("../src/edit.js");
    const a = addText("decision", DEC, "d.md", { section: "b", text: "Twenty.", date: "2026-12-03", by: "Mara", source: "verbal", supersedes: "d-old", id: "d-new" });
    if (!a.ok) throw new Error(a.errors.join("|"));
    expect(parseDoc(a.source, "d.md").doc.records.find((r) => r.id === "d-old")!.decision!.state).toBe("superseded");
    const b = runOp(DEC, "d.md", "log-decision", { text: "Twenty.", by: "Mara", supersedes: "d-old" });
    if (!b.ok) throw new Error(b.errors.join("|"));
    expect(b.source).toContain("source=meeting state=superseded}");
  });

  it("a proposed decision does not strike the older one; making it later does", () => {
    const f = tmp(DEC);
    expect(run(["log", f, "--text", "Maybe twenty.", "--by", "Mara", "--state", "proposed", "--supersedes", "d-old", "--id", "d-new"]).status).toBe(0);
    expect(state(f, "d-old")).toBe("made");
    expect(run(["set", f, "d-new", "state=made"]).status).toBe(0);
    expect(state(f, "d-old")).toBe("superseded");
  });

  it("set supersedes= marks the older one too, and a bad target writes nothing", () => {
    const two = DEC + "\n:::decision{id=d-new section=b date=2026-12-03 decided_by=Mara source=verbal}\nTwenty.\n:::\n";
    const f = tmp(two);
    const dry = run(["set", f, "d-new", "supersedes=d-old", "--dry-run"]);
    expect(dry.stdout).toMatch(/\+:::decision\{id=d-old [^\n]*state=superseded/);
    expect(readFileSync(f, "utf8")).toBe(two);
    expect(run(["set", f, "d-new", "supersedes=d-old"]).status).toBe(0);
    expect([state(f, "d-old"), state(f, "d-new")]).toEqual(["superseded", "made"]);
    const g = tmp(two);
    expect(run(["set", g, "d-new", "supersedes=c1"]).status).toBe(1);
    expect(run(["set", g, "d-new", "supersedes=d-new"]).status).toBe(1);
    expect(readFileSync(g, "utf8")).toBe(two);
  });
});

describe("loupe new stamps created: today", () => {
  it("writes created from the clock, so 'since this doc' works from the first decision", async () => {
    const { newDoc } = await import("../src/edit.js");
    const r = newDoc({ title: "Seat holds", sections: ["a:A"], now: new Date("2026-12-04T12:00:00Z") });
    if (!r.ok) throw new Error(r.errors.join("|"));
    expect(r.source).toBe("---\ntitle: Seat holds\ncreated: 2026-12-04\nsections:\n  - id: a\n    title: A\n---\n");
    expect(parseDoc(r.source, "d.md").doc.created).toBe("2026-12-04");
    const live = newDoc({ title: "T", sections: [] });
    expect(live.ok && /\ncreated: \d{4}-\d{2}-\d{2}\n/.test(live.source)).toBe(true);
  });

  it("the CLI takes the clock from LOUPE_NOW, shows the line in a dry run, and check --strict passes", () => {
    const f = join(mkdtempSync(join(tmpdir(), "loupe-new-")), "d.md");
    const dry = run(["new", f, "--title", "Seat holds", "--section", "a:A", "--dry-run"], { LOUPE_NOW: "2026-12-04T10:00:00Z" });
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain("created: 2026-12-04");
    expect(run(["new", f, "--title", "Seat holds", "--section", "a:A"], { LOUPE_NOW: "2026-12-04T10:00:00Z" }).status).toBe(0);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.created).toBe("2026-12-04");
    expect(run(["check", f, "--strict"]).status).toBe(0);
    expect(help()).toMatch(/loupe new <file\.md>[^\n]*created: today/);
  });
});

describe("a flow may link its nodes to records in any section", () => {
  it("add flow with links into another section passes check --strict", () => {
    const f = tmp();
    const r = run(["add", "flow", f, "--section", "a", "--caption", "How it goes", "--source", "flowchart LR\\nA[Start] --> B[End]\\nlink A c1\\nlink B c3", "--id", "f1"]);
    expect(r.status, r.stderr).toBe(0);
    expect(recs(f).find((x) => x.id === "f1")!.flow!.links).toEqual({ A: "c1", B: "c3" });
    const strict = run(["check", f, "--strict"]);
    expect(strict.status, strict.stdout).toBe(0);
    expect(strict.stdout).not.toContain("warning");
    // A link to a record that is not there is still an error, and nothing is written.
    const before = readFileSync(f, "utf8");
    expect(run(["add", "flow", f, "--section", "a", "--caption", "Bad", "--source", "flowchart LR\\nA --> B\\nlink A nope"]).status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
});
