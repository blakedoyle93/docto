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
