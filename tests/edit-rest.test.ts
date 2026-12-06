// Wave D item 7: the smaller edit defects from the P1 report. Evidence is added in the order it was written
// (minor 11), a command that changes several things names them all (minor 6), delete says Deleted, and the doc's
// title can be changed (minor 16).
import { describe, it, expect, beforeAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { addText, runOp, setDoc } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
beforeAll(() => {
  const src = join(root, "src");
  const newest = Math.max(...readdirSync(src).filter((f) => f.endsWith(".ts")).map((f) => statSync(join(src, f)).mtimeMs));
  if (!existsSync(cli) || statSync(cli).mtimeMs < newest) spawnSync("npx", ["tsc"], { cwd: root, encoding: "utf8", timeout: 60000 });
}, 120000);
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });

const DOC = "---\ntitle: Seats\nstatus: researching\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a}\nHolds expire.\n:::\n\n:::claim{id=c2 section=a}\nSeats are held.\n:::\n";
const src = (r: ReturnType<typeof runOp>) => { if (!r.ok) throw new Error(r.errors.join("\n")); return r.source; };
const ids = (s: string) => parseDoc(s, "d.md").doc.records.map((r) => r.id);

describe("evidence is added in the order it was written", () => {
  it("replays P1 minor 11: a second add evidence --for lands after the first, and before the next record", () => {
    let s = src(addText("evidence", DOC, "d.md", { for: "c1", text: "First.", src: "log" }));
    s = src(addText("evidence", s, "d.md", { for: "c1", text: "Second.", src: "log" }));
    s = src(addText("evidence", s, "d.md", { for: "c1", text: "Third.", src: "log" }));
    expect(ids(s)).toEqual(["c1", "evidence-a-1", "evidence-a-2", "evidence-a-3", "c2"]);
    // An explicit place still wins.
    s = src(addText("evidence", s, "d.md", { for: "c1", text: "Put first.", src: "log", after: "c1" }));
    expect(ids(s)).toEqual(["c1", "evidence-a-4", "evidence-a-1", "evidence-a-2", "evidence-a-3", "c2"]);
  });
});

describe("the doc's title can be changed", () => {
  const title = (v: string) => { const r = setDoc(DOC, "d.md", { key: "title", value: v }); return r.ok ? parseDoc(r.source, "d.md").doc.title : r.errors[0]; };
  it("replays P1 minor 16: set-doc title= writes a title that reads back as typed, whatever is in it", () => {
    for (const t of ["Seat holds", 'Seats: the "hold" problem', "yes", "#1 [draft] & more", "a: b # c", "It's 100% done", "---"]) expect(title(t)).toBe(t);
    const r = setDoc(DOC, "d.md", { key: "title", value: "Seat holds" });
    expect(r.ok && r.source).toBe(DOC.replace("title: Seats", "title: Seat holds"));
  });
  it("refuses an empty title, more than one line, and one that is too long; nothing else in the frontmatter changes", () => {
    expect(title("  ")).toMatch(/needs a title/);
    expect(title("a\n---\nstatus: shipped")).toMatch(/one line/);
    expect(title("x".repeat(201))).toMatch(/longer than 200/);
    const r = setDoc(DOC, "d.md", { key: "title", value: 'x"\nsections: []' });
    expect(r.ok).toBe(false);
    const folded = DOC.replace("title: Seats", "title: >\n  Seats\n  and holds");
    const f = setDoc(folded, "d.md", { key: "title", value: "New" });
    expect(!f.ok && f.errors[0]).toMatch(/several lines/);
  });
  it("a doc with no title line gets one at the top of the frontmatter", () => {
    const r = setDoc(DOC.replace("title: Seats\n", ""), "d.md", { key: "title", value: "Seats again" });
    expect(r.ok && r.source.startsWith("---\ntitle: Seats again\nstatus: researching\n")).toBe(true);
  });
});

describe("what the commands say", () => {
  it("replays P1 minor 6: set on several records and set-doc with several keys name all of them; delete says Deleted", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-rest-"));
    const f = join(dir, "d.md");
    writeFileSync(f, DOC);
    expect(run("set", f, "c1,c2", "status=pending").stdout).toContain(`Updated ${f} (2 records: c1, c2)`);
    const all = run("set", f, "--all-pending", "status=approved");
    expect(all.stdout).toContain("Set status=approved on 2 pending records");
    expect(all.stdout).toContain(`Updated ${f} (2 records: c1, c2)`);
    const two = run("set-doc", f, "status=decided", "shared=2026-12-04", "title=Seat holds");
    expect(two.stdout).toContain(`Updated ${f} (status, shared, title)`);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc).toMatchObject({ title: "Seat holds", status: "decided", shared: "2026-12-04" });
    const one = run("set", f, "c1", "depth=summary");
    expect(one.stdout).toContain(`Updated ${f} (c1)`);
    const del = run("delete", f, "c2");
    expect(del.stdout).toContain(`Deleted c2 from ${f}`);
    expect(del.stdout).not.toContain("Updated");
    const dry = run("delete", f, "c1", "--dry-run");
    expect(dry.stdout).toContain("dry run:");
    expect(dry.stdout).not.toContain("Deleted");
  });
});
