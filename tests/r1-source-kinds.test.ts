// Round 1 integrations, item 6: a decision taken on a PR, in another doc or on a recording can be logged with a
// truthful source kind. A made-up kind is still refused.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { SOURCE_KINDS } from "../src/records.js";

const cli = join(__dirname, "..", "dist", "cli.js");
const DOC = "---\ntitle: Kinds\ncreated: 2026-12-01\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a status=pending refs=\"github:o/r#1\"}\nOne.\n:::\n";
let dir: string;
const file = () => join(dir, "d.md");
const run = (args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd: dir, env: { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z" } });
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "docto-kinds-")); writeFileSync(file(), DOC); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("decision source kinds", () => {
  it("has github, doc and recording", () => {
    for (const k of ["github", "doc", "recording"]) expect(SOURCE_KINDS).toContain(k);
  });

  it("log --source github --url <PR> is accepted and check raises no decision-no-source", () => {
    const r = run(["log", "d.md", "--text", "Go with B", "--by", "Ann", "--source", "github", "--url", "https://github.com/o/r/pull/9"]);
    expect(r.status, r.stderr).toBe(0);
    const src = readFileSync(file(), "utf8");
    expect(src).toContain("source=github url=https://github.com/o/r/pull/9");
    const c = run(["check", "d.md"]);
    expect(c.status, c.stderr).toBe(0);
    expect(c.stdout + c.stderr).not.toContain("decision-no-source");
    expect(c.stdout + c.stderr).not.toMatch(/invalid source/);
  });

  it("doc and recording parse cleanly in a hand-written record", () => {
    for (const k of ["doc", "recording"]) {
      const md = `${DOC}\n:::decision{id=d1 section=a date=2026-12-02 decided_by=Ann source=${k} status=pending}\nX.\n:::\n`;
      const p = parseDoc(md, file());
      expect(p.errors).toEqual([]);
      expect(p.doc.records.find((r) => r.id === "d1")!.decision!.source).toBe(k);
      expect(lintDoc(p.doc).map((w) => w.rule)).not.toContain("decision-no-source");
    }
  });

  it("a made-up kind is still refused, by log and by the parser", () => {
    const before = readFileSync(file(), "utf8");
    const r = run(["log", "d.md", "--text", "Go", "--by", "Ann", "--source", "loom"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--source must be one of");
    expect(readFileSync(file(), "utf8")).toBe(before);
    const p = parseDoc(`${DOC}\n:::decision{id=d1 section=a date=2026-12-02 decided_by=Ann source=loom status=pending}\nX.\n:::\n`, file());
    expect(p.errors.map((e) => e.message).join("\n")).toContain('invalid source "loom"');
  });

  it("the decision-no-source hint names every kind", () => {
    const p = parseDoc(`${DOC}\n:::decision{id=d1 section=a date=2026-12-02 decided_by=Ann status=pending}\nX.\n:::\n`, file());
    const w = lintDoc(p.doc).find((x) => x.rule === "decision-no-source")!;
    expect(w.message).toContain("github|doc|recording");
  });
});
