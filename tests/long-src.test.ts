// RETEST N9: `add claim --evidence "<400 characters>|text"` took a 400-character source without a word. A source is a
// link, a path or a few words: check now warns on a long one (strict fails), and the add says so as it writes it.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { addText, SRC_LONG } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";

const DOC = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a status=pending}\nOne.\n:::\n";
const long = "word ".repeat(80).trim();
const warned = (src: string) => lintDoc(parseDoc(src, "d.md").doc).filter((w) => w.rule === "src-too-long").map((w) => w.message);

describe("a very long evidence source", () => {
  it("replays N9: add claim --evidence with a 400-character source writes it and says what is wrong with it", () => {
    expect(long.length).toBeGreaterThanOrEqual(399);
    const r = addText("claim", DOC, "d.md", { section: "a", text: "Two.", evidence: `${long}|4 of 10 lost` });
    if (!r.ok) throw new Error(r.errors.join("\n"));
    expect(r.notes).toEqual([`the evidence source is ${long.length} characters: a source is a link, a path in the repo or a few words (${SRC_LONG} characters at most reads well). Put the rest in the evidence text`]);
    expect(warned(r.source)).toHaveLength(1);
    expect(warned(r.source)[0]).toContain(`src is ${long.length} characters`);
  });
  it("add evidence --src goes the same way; a source of ordinary length says nothing", () => {
    const r = addText("evidence", DOC, "d.md", { for: "c1", text: "Seen.", src: long });
    expect(r.ok && r.notes?.length).toBe(1);
    const fine = addText("evidence", DOC, "d.md", { for: "c1", text: "Seen.", src: "x".repeat(SRC_LONG) });
    if (!fine.ok) throw new Error(fine.errors.join("\n"));
    expect(fine.notes).toBeUndefined();
    expect(warned(fine.source)).toEqual([]);
  });
  it("the built CLI prints the note under what it added, and check --strict fails on it", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-src-"));
    writeFileSync(join(dir, "d.md"), DOC);
    const run = (...a: string[]) => spawnSync("node", [resolve("dist/cli.js"), ...a], { cwd: dir, encoding: "utf8", timeout: 15000 });
    const add = run("add", "claim", "d.md", "--section", "a", "--id", "c2", "--text", "Two.", "--evidence", `${long}|4 of 10 lost`);
    expect([add.status, add.stderr]).toEqual([0, ""]);
    expect(add.stdout.split("\n")).toContain(`note: the evidence source is ${long.length} characters: a source is a link, a path in the repo or a few words (${SRC_LONG} characters at most reads well). Put the rest in the evidence text`);
    const check = run("check", "d.md", "--strict");
    expect(check.status).toBe(1);
    expect(check.stdout + check.stderr).toContain(`src is ${long.length} characters`);
    rmSync(dir, { recursive: true, force: true });
  });
});
