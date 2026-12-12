// Wave F merged with slices 4 and 6: section rename and delete, rename-id and approval stamps on a guided doc
// (fixed g-* ids, steps keyed on section ids), and the library and share built from the result.
import { describe, it, expect, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { completeness, guidedDoc } from "../src/guide.js";
import { addText, deleteSection, renameId, renameSection, setAttr, type EditResult } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";
import { approveAll } from "./approve-all.js";

vi.setConfig({ testTimeout: 60_000 });
const ok = (r: EditResult) => { if (!r.ok) throw new Error(r.errors.join("\n")); return r; };
const doc = (s: string) => { const p = parseDoc(s, "g.md"); expect(p.errors).toEqual([]); return p.doc; };
// The skeleton with one guided answer in it, as the guided step writes it: a fixed id, in the step's own section.
const SKEL = ok(addText("claim", ok(guidedDoc({ title: "Seats reset at checkout", now: new Date("2026-12-07T10:00:00Z") })).source, "g.md", { section: "problem", id: "g-problem-steps", text: "The seats were gone when the bank answered." })).source;

describe("wave F edits on a guided doc", () => {
  it("a new title for a guided section keeps its step; a new id takes its records out of that step and nothing else", () => {
    const first = doc(SKEL).records.find((r) => r.id.startsWith("g-"))!;
    const filled = ok(setAttr(SKEL, "g.md", { id: first.id, key: "status", value: "approved", approval: { by: "Dana", on: "2026-12-07" } })).source;
    const before = completeness(doc(filled));
    const titled = ok(renameSection(filled, "g.md", { id: first.section, to: first.section, title: "What went wrong" }));
    expect(completeness(doc(titled.source))).toEqual(before);
    const moved = ok(renameSection(filled, "g.md", { id: first.section, to: "trouble" }));
    const after = completeness(doc(moved.source));
    expect(doc(moved.source).records.map((r) => r.id)).toEqual(doc(filled).records.map((r) => r.id));
    expect(after.steps.filter((s) => s.id !== first.section)).toEqual(before.steps.filter((s) => s.id !== first.section));
    expect(after.steps.find((s) => s.id === first.section)!.records).toBe(0);
    // The approval and who gave it travel with the record.
    expect(doc(moved.source).records.find((r) => r.id === first.id)!.extra).toMatchObject({ approved_by: "Dana", approved_on: "2026-12-07" });
  });

  it("a fixed g- id can be renamed and a guided section deleted with its records moved: the doc still parses", () => {
    const d = doc(SKEL), first = d.records.find((r) => r.id.startsWith("g-"))!;
    const renamed = ok(renameId(SKEL, "g.md", { from: first.id, to: "my-problem" }));
    expect(doc(renamed.source).records.map((r) => r.id)).toContain("my-problem");
    const [a, b] = d.sections.map((s) => s.id) as [string, string];
    const gone = ok(deleteSection(renamed.source, "g.md", { id: a, moveTo: b }));
    expect(doc(gone.source).sections.map((s) => s.id)).not.toContain(a);
    expect(doc(gone.source).records.length).toBe(d.records.length);
  });

  it("the built CLI: library and share take a doc whose section and id were renamed and whose records carry approval stamps", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-wfm-"));
    const run = (...a: string[]) => spawnSync("node", [resolve("dist/cli.js"), ...a], { cwd: dir, encoding: "utf8", timeout: 20000, env: { ...process.env, USER: "robin", GIT_CONFIG_GLOBAL: join(dir, ".none"), GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: dir } });
    writeFileSync(join(dir, "g.md"), SKEL);
    const d = doc(SKEL), first = d.records.find((r) => r.id.startsWith("g-"))!;
    const ap = approveAll(run, "g.md", "--by", "Dana Lee");
    expect([ap.status, ap.stderr]).toEqual([0, ""]);
    for (const args of [["rename-section", "g.md", first.section, "trouble"], ["rename-id", "g.md", first.id, "my-problem"]]) {
      const r = run(...args);
      expect([args.join(" "), r.status, r.stderr]).toEqual([args.join(" "), 0, ""]);
    }
    const lib = run("library", ".", "-o", "out/library");
    expect([lib.status, lib.stderr]).toEqual([0, ""]);
    const index = readFileSync(join(dir, "out", "library", "index.html"), "utf8");
    expect(index).toContain("Seats reset at checkout");
    // Who approved is not part of what the library lists or searches.
    expect(index).not.toContain("approved_by");
    const share = run("share", "g.md");
    expect(share.status, share.stderr).toBe(0);
    const exported = readFileSync(join(dir, "out", "share", "g", "reviews-export.json"), "utf8");
    expect(() => JSON.parse(exported)).not.toThrow();
    expect(exported).not.toContain("Dana Lee");
    expect(readFileSync(join(dir, "out", "share", "g", "index.html"), "utf8")).toMatch(/<span class="sl-p">All \d+ approved by Dana Lee, \d+ [A-Z][a-z]{2} \d{4}<\/span>/); // R4-1: the reader page says the approver once, in the status slot
    rmSync(dir, { recursive: true, force: true });
  });
});
