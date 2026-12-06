// Wave D item 5: the file stays coherent. check names git conflict markers and both places of a duplicate id,
// generated ids never reuse a number, and rename-id moves a record to another id with everything that names it.
import { describe, it, expect, afterAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { conflictMarkers, nextFreeId, parseDoc } from "../src/parse.js";
import { addText, deleteRecord, renameId, runOp } from "../src/edit.js";
import { buildGraph, danglingRefs } from "../src/graph.js";
import { lintDoc } from "../src/lint.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const made: string[] = [];
const tmp = (name: string) => { const d = mkdtempSync(join(tmpdir(), name)); made.push(d); return d; };
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });

const FM = "---\ntitle: Seats\nsections:\n  - id: a\n    title: A\n  - id: b\n    title: B\n---\n\n";
const DOC = `${FM}:::claim{id=c1 section=a status=approved}
Holds expire, see [the decision](#d1) and [itself](#c1).
:::

:::evidence{id=e1 section=a for=c1 src="log"}
Seen in [c1](#c1).
:::

:::claim{id=c10 section=a}
Not c1: [ten](#c10).
:::

:::decision{id=d1 section=b date=2026-12-01 decided_by=Dana source=verbal}
Keep holds short.
:::

:::decision{id=d2 section=b date=2026-12-02 decided_by=Dana source=verbal supersedes=d1}
Keep them shorter.
:::

:::conflict{id=x1 section=b between="c1,c10"}
They disagree.
:::

:::chart{id=ch1 section=b x=k y=v unit=n caption="C" source=c1}
\`\`\`csv
k,v
a,1
\`\`\`
:::

:::flow{id=f1 section=b caption="F"}
\`\`\`flow
flowchart LR
A[c1 the label] --> B[Pay]
link A c1
link B c10
\`\`\`
:::

:::sequence{id=s1 section=b caption="S"}
\`\`\`sequence
participants A, B
A->>B: c1
link A c1
\`\`\`
:::

:::options{id=o1 section=b}
criteria: effort
A | Short holds | low | decision=d1
B | Long holds | high
:::
`;
const ok = (r: ReturnType<typeof renameId>) => { if (!r.ok) throw new Error(r.errors.join("\n")); return r; };
const edges = (src: string) => buildGraph(parseDoc(src, "d.md").doc).edges.map((e) => `${e.from}>${e.to}:${e.kind}`).sort();

describe("git conflict markers", () => {
  const conflicted = `${FM}:::claim{id=c1 section=a}\n<<<<<<< HEAD\nOurs.\n=======\nTheirs.\n>>>>>>> feature/holds\n:::\n`;
  it("check names every marker line and says to run git mergetool", () => {
    const { errors } = parseDoc(conflicted, "d.md");
    expect(errors.map((e) => e.line)).toEqual([11, 13, 15]);
    expect(errors[0]!.message).toMatch(/^git conflict marker "<<<<<<<" on line 11: .*git mergetool/);
    expect(errors[1]!.message).toContain('"=======" on line 13 (the conflict opened on line 11)');
    expect(errors[2]!.message).toContain('">>>>>>>" on line 15');
  });
  it("review 4: a conflict inside a fenced source is flagged too (a flow, a sequence, any fence)", () => {
    const flow = `${FM}:::flow{id=f1 section=a caption="F"}\n\`\`\`flow\nflowchart LR\n<<<<<<< HEAD\nA[Cart] --> B[Pay]\n=======\nA[Cart] --> C[Hold]\n>>>>>>> feature/holds\n\`\`\`\n:::\n`;
    const { errors } = parseDoc(flow, "d.md");
    expect(errors.map((e) => e.line)).toEqual([13, 15, 17]);
    for (const e of errors) expect(e.message).toContain("git mergetool");
    const quoted = `${FM}:::claim{id=c1 section=a}\nHow a conflict looks:\n\n\`\`\`\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> other\n\`\`\`\n:::\n`;
    expect(parseDoc(quoted, "d.md").errors.map((e) => e.line)).toEqual([14, 16, 18]);
    // diff3 style, with the common ancestor in the middle.
    expect(conflictMarkers("<<<<<<< ours\na\n||||||| base\nb\n=======\nc\n>>>>>>> theirs").map((c) => c.line)).toEqual([1, 5, 7]);
  });
  it("review 4: only the whole triple, in order, is a conflict: a lone marker never errors", () => {
    expect(conflictMarkers("Title\n=======\n\ntext")).toEqual([]);
    // Seven levels of quote.
    expect(conflictMarkers(">>>>>>> a deep quote\n\ntext")).toEqual([]);
    expect(conflictMarkers("<<<<<<< not closed\n=======\nno end")).toEqual([]);
    expect(conflictMarkers("=======\n>>>>>>> end without a start")).toEqual([]);
    expect(conflictMarkers(">>>>>>> x\n=======\n<<<<<<< wrong order")).toEqual([]);
    expect(conflictMarkers("a\n<<<<<<<< eight\n=======\n>>>>>>>x")).toEqual([]);
    const quote = `${FM}:::claim{id=c1 section=a}\nTitle\n=======\n\n>>>>>>> quoted seven deep\n:::\n`;
    expect(parseDoc(quote, "d.md").errors.filter((e) => /conflict/.test(e.message))).toEqual([]);
    // Two conflicts, and a stray opener between them that never closes.
    expect(conflictMarkers("<<<<<<< a\n=======\n>>>>>>> b\n<<<<<<< stray\ntext\n<<<<<<< c\n=======\n>>>>>>> d").map((c) => c.line)).toEqual([1, 2, 3, 6, 7, 8]);
  });
  it("at the terminal: check exits 1 with file:line, and an edit refuses to write over it", () => {
    const dir = tmp("docto-conflict-");
    const f = join(dir, "d.md");
    writeFileSync(f, conflicted);
    const c = run("check", f);
    expect(c.status).toBe(1);
    expect(c.stderr + c.stdout).toContain(`${f}:11: git conflict marker`);
    expect(c.stderr + c.stdout).toContain("git mergetool");
    expect(run("add", "claim", f, "--section", "a", "--text", "x").status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(conflicted);
  });
});

describe("duplicate ids", () => {
  const dup = `${FM}:::claim{id=claim-a-2 section=a}\nOne.\n:::\n\n:::claim{id=claim-a-3 section=a}\nOther.\n:::\n\n:::claim{id=claim-a-2 section=a}\nTwo, from the other branch.\n:::\n\n:::evidence{id=e9 section=a for=claim-a-2}\nUnder the second.\n:::\n`;
  it("check names both lines and prints the exact rename-id command, with an id nothing uses", () => {
    const { errors } = parseDoc(dup, "notes/d.md");
    expect(errors).toHaveLength(1);
    expect(errors[0]!.line).toBe(18);
    expect(errors[0]!.message).toContain('duplicate id "claim-a-2": line 10 and line 18 both use it');
    expect(errors[0]!.message).toContain("docto rename-id notes/d.md claim-a-2 claim-a-4 --line 18");
  });
  it("the printed command, run as printed, fixes the file: the second record and the evidence under it take the new id", () => {
    const dir = tmp("docto-dup-");
    const f = join(dir, "d.md");
    writeFileSync(f, dup);
    const c = run("check", f);
    const cmd = /docto (rename-id \S+ \S+ \S+ --line \d+)/.exec(c.stderr + c.stdout)![1]!.split(" ");
    const dry = run(...cmd, "--dry-run");
    expect(dry.status).toBe(0);
    expect(readFileSync(f, "utf8")).toBe(dup);
    expect(dry.stdout).toContain("+:::claim{id=claim-a-4 section=a}");
    expect(run(...cmd).status).toBe(0);
    const { doc, errors } = parseDoc(readFileSync(f, "utf8"), f);
    expect(errors).toEqual([]);
    expect(doc.records.map((r) => `${r.id}${r.for ? ` for ${r.for}` : ""}`)).toEqual(["claim-a-2", "claim-a-3", "claim-a-4", "e9 for claim-a-4"]);
    expect(run("check", f).status).toBe(0);
  });
  it("--line must name a line that opens that id", () => {
    const r = renameId(dup, "d.md", { from: "claim-a-2", to: "z", line: 14 });
    expect(!r.ok && r.errors[0]).toBe("line 14 does not open a record with id claim-a-2 (claim-a-2 opens on line 10 and line 18)");
  });
});

describe("generated ids do not collide", () => {
  it("a numbered id (every type but claim and evidence, which are named from their text) is one past the highest in use: the number of a deleted record is not handed out again", () => {
    let src = FM;
    for (const t of ["one", "two", "three"]) src = (addText("risk", src, "d.md", { section: "a", text: t }) as { source: string }).source;
    expect(parseDoc(src, "d.md").doc.records.map((r) => r.id)).toEqual(["risk-a-1", "risk-a-2", "risk-a-3"]);
    const del = deleteRecord(src, "d.md", { id: "risk-a-2" });
    const next = addText("risk", (del as { source: string }).source, "d.md", { section: "a", text: "four" });
    expect(next.ok && next.id).toBe("risk-a-4");
    const gone = deleteRecord((next as { source: string }).source, "d.md", { id: "risk-a-4" });
    // The highest one deleted: its number is free again only because nothing in the file names it.
    const again = runOp((gone as { source: string }).source, "d.md", "add-risk", { section: "a", text: "five" });
    expect(again.ok && again.id).toBe("risk-a-4");
  });
  it("nextFreeId never returns an id in use", () => {
    expect(nextFreeId("c-2", new Set(["c-1", "c-2", "c-9"]))).toBe("c-10");
    expect(nextFreeId("plain", new Set(["plain"]))).toBe("plain-2");
    expect(nextFreeId("plain", new Set(["plain", "plain-2", "plain-3"]))).toBe("plain-4");
  });
});

describe("rename-id", () => {
  it("repoints everything that names the record, and nothing that only looks like it", () => {
    const r = ok(renameId(DOC, "d.md", { from: "c1", to: "c-holds" }));
    const { doc, errors } = parseDoc(r.source, "d.md");
    expect(errors).toEqual([]);
    expect(edges(r.source)).toEqual(edges(DOC).map((e) => e.replace(/(^|>)c1(?=[>:])/g, "$1c-holds")).sort());
    expect(doc.records.map((x) => x.id)).toEqual(["c-holds", "e1", "c10", "d1", "d2", "x1", "ch1", "f1", "s1", "o1"]);
    expect(r.source).toContain("see [the decision](#d1) and [itself](#c-holds).");
    expect(r.source).toContain(":::evidence{id=e1 section=a for=c-holds src=\"log\"}");
    expect(r.source).toContain('between="c-holds,c10"');
    expect(r.source).toContain("source=c-holds}");
    expect(r.source).toContain("link A c-holds\nlink B c10");
    // Text that is only the same letters stays: a label, a message, another id that starts the same.
    expect(r.source).toContain("A[c1 the label] --> B[Pay]");
    expect(r.source).toContain("A->>B: c1\nlink A c-holds");
    expect(r.source).toContain(":::claim{id=c10 section=a}\nNot c1: [ten](#c10).");
    // An approval is kept: no content changed, only what the record is called.
    expect(doc.records[0]!.status).toBe("approved");
    expect(r.notes?.join()).toMatch(/c1 is now c-holds: \d+ lines that named it now name c-holds/);
  });
  it("a label with braces and id= in it is not taken for the attributes", () => {
    const src = `${FM}:::claim[see {id=c1} here]{id=c1 section=a}\nOne.\n:::\n\n:::evidence[for=c1]{id=e1 section=a for=c1}\nTwo.\n:::\n`;
    const r = ok(renameId(src, "d.md", { from: "c1", to: "c2" }));
    expect(r.source).toContain(":::claim[see {id=c1} here]{id=c2 section=a}");
    expect(r.source).toContain(":::evidence[for=c1]{id=e1 section=a for=c2}");
  });
  it("supersedes and an option row's decision= follow a renamed decision", () => {
    const r = ok(renameId(DOC, "d.md", { from: "d1", to: "dec-short" }));
    expect(r.source).toContain("supersedes=dec-short}");
    expect(r.source).toContain("A | Short holds | low | decision=dec-short");
    expect(r.source).toContain("see [the decision](#dec-short)");
    expect(parseDoc(r.source, "d.md").errors).toEqual([]);
  });
  it("refuses an id in use, a bad id, an unknown record, and its own id; nothing is returned to write", () => {
    const e = (o: { from: string; to: string }) => { const r = renameId(DOC, "d.md", o); return r.ok ? "" : r.errors[0]; };
    expect(e({ from: "c1", to: "c10" })).toBe("cannot rename c1 to c10: a record already has the id c10");
    expect(e({ from: "c1", to: "1 bad" })).toMatch(/is not an id/);
    expect(e({ from: "nope", to: "z" })).toBe('no record "nope"');
    expect(e({ from: "c1", to: "c1" })).toBe("c1 already has that id");
    expect(e({ from: "c1", to: "x}\n:::\n\n:::claim{id=inj section=a" })).toMatch(/is not an id/);
  });
  it("at the terminal: dry run shows the diff and writes nothing; the real run repoints reviews and research jobs too", () => {
    const dir = tmp("docto-rename-");
    const f = join(dir, "d.md");
    writeFileSync(f, DOC);
    mkdirSync(join(dir, "reviews", "jobs"), { recursive: true });
    const review = (id: string, rec: string) => ({ id, kind: "comment", doc: "d.md", created: "2026-12-06T14:02:01Z", reader: "Sam", text: "Why?", status: "pending", anchor: { recordId: rec, recordHash: "h", quote: "", prefix: "", suffix: "", scope: "record" } });
    const a = "ask-20261206T140201-aaaa11", b = "ask-20261206T140202-bbbb22";
    writeFileSync(join(dir, "reviews", `${a}.json`), `${JSON.stringify(review(a, "c1"), null, 2)}\n`);
    writeFileSync(join(dir, "reviews", `${b}.json`), `${JSON.stringify(review(b, "c10"), null, 2)}\n`);
    writeFileSync(join(dir, "reviews", "jobs", "job-1.json"), `${JSON.stringify({ id: "job-1", doc: "d.md", status: "queued", review: a, question: { text: "Why?", recordId: "c1" } }, null, 2)}\n`);
    const bBefore = readFileSync(join(dir, "reviews", `${b}.json`), "utf8");
    const dry = run("rename-id", f, "c1", "c-holds", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("-:::claim{id=c1 section=a status=approved}");
    expect(dry.stdout).toContain("+:::claim{id=c-holds section=a status=approved}");
    expect(dry.stdout).toContain(`would repoint review ${a} to c-holds`);
    expect(dry.stdout).toContain("would repoint research job job-1 to c-holds");
    expect(readFileSync(f, "utf8")).toBe(DOC);
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${a}.json`), "utf8")).anchor.recordId).toBe("c1");
    const real = run("rename-id", f, "c1", "c-holds");
    expect(`${real.status} ${real.stderr}`).toBe("0 ");
    expect(real.stdout).toContain("Repointed 2 review items to c-holds");
    const ra = JSON.parse(readFileSync(join(dir, "reviews", `${a}.json`), "utf8"));
    expect(ra.anchor).toEqual({ ...review(a, "c-holds").anchor });
    expect({ ...ra, anchor: 0 }).toEqual({ ...review(a, "c1"), anchor: 0 });
    expect(JSON.parse(readFileSync(join(dir, "reviews", "jobs", "job-1.json"), "utf8")).question.recordId).toBe("c-holds");
    expect(readFileSync(join(dir, "reviews", `${b}.json`), "utf8")).toBe(bBefore);
    const c = run("check", f, "--strict");
    expect(c.stdout + c.stderr).not.toMatch(/orphan|no record|not a record/);
    // The id is taken now.
    const taken = run("rename-id", f, "c10", "c-holds");
    expect(taken.status).toBe(1);
    expect(taken.stderr).toContain("a record already has the id c-holds");
  });
});

describe("review 2: undo of a rename-id takes the reviews back with the doc", () => {
  const review = (id: string, rec: string) => ({ id, kind: "comment", doc: "d.md", created: "2026-12-06T14:02:01Z", reader: "Sam", text: "Why?", status: "pending", anchor: { recordId: rec, recordHash: "h", quote: "", prefix: "", suffix: "", scope: "record" } });
  const a = "ask-20261206T140201-aaaa11";
  const setup = () => {
    const dir = tmp("docto-rename-undo-");
    const f = join(dir, "d.md");
    writeFileSync(f, DOC);
    mkdirSync(join(dir, "reviews", "jobs"), { recursive: true });
    const ra = join(dir, "reviews", `${a}.json`), job = join(dir, "reviews", "jobs", "job-1.json");
    writeFileSync(ra, `${JSON.stringify(review(a, "c1"), null, 2)}\n`);
    writeFileSync(job, `${JSON.stringify({ id: "job-1", doc: "d.md", status: "queued", review: a, question: { text: "Why?", recordId: "c1" } }, null, 2)}\n`);
    return { dir, f, ra, job, before: { ra: readFileSync(ra, "utf8"), job: readFileSync(job, "utf8") } };
  };
  it("rename, then undo: the doc, the review and the research job are all as they were, and check has nothing to say about them", () => {
    const { f, ra, job, before } = setup();
    expect(run("rename-id", f, "c1", "c-holds").status).toBe(0);
    expect(JSON.parse(readFileSync(ra, "utf8")).anchor.recordId).toBe("c-holds");
    expect(run("undo", f, "--list").stdout).toContain("before: rename-id c-holds  (63 lines, and 2 review files)");
    const dry = run("undo", f, "--dry-run");
    expect(dry.stdout).toContain("would put back 2 review files");
    expect(readFileSync(ra, "utf8")).not.toBe(before.ra);
    const u = run("undo", f);
    expect(`${u.status} ${u.stderr}`).toBe("0 ");
    expect(u.stdout).toContain("Put back 2 review files with it");
    expect(readFileSync(f, "utf8")).toBe(DOC);
    expect(readFileSync(ra, "utf8")).toBe(before.ra);
    expect(readFileSync(job, "utf8")).toBe(before.job);
    const c = run("check", f);
    expect(c.stdout + c.stderr).not.toContain("no longer has");
  });
  it("a review that changed again after the rename stops the whole undo: nothing is written, and the way back is named", () => {
    const { f, ra, job } = setup();
    expect(run("rename-id", f, "c1", "c-holds").status).toBe(0);
    const renamed = readFileSync(f, "utf8");
    const replied = `${JSON.stringify({ ...review(a, "c-holds"), status: "answered" }, null, 2)}\n`;
    writeFileSync(ra, replied);
    const jobNow = readFileSync(job, "utf8");
    const u = run("undo", f);
    expect(u.status).toBe(1);
    expect(u.stderr).toContain(`reviews/${a}.json`);
    expect(u.stderr).toContain("rename-id");
    expect(readFileSync(f, "utf8")).toBe(renamed);
    expect(readFileSync(ra, "utf8")).toBe(replied);
    expect(readFileSync(job, "utf8")).toBe(jobNow);
  });
  it("a kept list that names a file outside reviews/ is refused: undo writes nothing anywhere", () => {
    const { dir, f } = setup();
    expect(run("rename-id", f, "c1", "c-holds").status).toBe(0);
    const renamed = readFileSync(f, "utf8");
    const side = join(dir, ".docto", "undo", "d.md", "0.files.json");
    const list = JSON.parse(readFileSync(side, "utf8"));
    writeFileSync(join(dir, "victim.json"), "{}");
    list[0].path = "../" + dir.split("/").pop() + "/victim.json";
    writeFileSync(side, JSON.stringify(list));
    const u = run("undo", f);
    expect(u.status).toBe(1);
    expect(u.stderr).toContain("not a review file of this doc");
    expect(readFileSync(join(dir, "victim.json"), "utf8")).toBe("{}");
    expect(readFileSync(f, "utf8")).toBe(renamed);
  });
  it("check warns about a comment on a record the doc no longer has (an id renamed by hand), and stops once it is renamed back", () => {
    const { f } = setup();
    writeFileSync(f, DOC.split("c1").join("c-hand"));
    const c = run("check", f);
    expect(c.stdout + c.stderr).toContain(`comment ${a} is on record "c1", which this doc no longer has`);
    expect(run("check", f, "--strict").status).toBe(1);
    expect(run("rename-id", f, "c-hand", "c1").status).toBe(0);
    expect(run("check", f).stdout + run("check", f).stderr).not.toContain("no longer has");
  });
});

describe("review 3: one scan of what names a record, shared by rename-id, the graph and check", () => {
  const example = readFileSync(join(root, "examples", "doctopus-research.md"), "utf8");
  it("rename-id rewrites a link line in a flow inside a mock (examples/doctopus-research.md line 194)", () => {
    expect(example.split("\n")[193]).toBe("  link FS c-store");
    const r = ok(renameId(example, "d.md", { from: "c-store", to: "c-storage" }));
    expect(r.source.split("\n")[193]).toBe("  link FS c-storage");
    expect(r.source).not.toMatch(/\bc-store\b/);
    expect(parseDoc(r.source, "d.md").errors).toEqual([]);
    expect(edges(r.source)).toEqual(edges(example).map((e) => e.replace(/(^|>)c-store(?=[>:])/g, "$1c-storage")).sort());
  });
  it("the graph has the mock's links, so nothing that names a record is invisible to rename-id or delete", () => {
    expect(edges(example)).toContain("m-ask>c-store:link");
    expect(edges(example)).toContain("m-ask>dec-auth:link");
    const del = deleteRecord(example, "d.md", { id: "c-store" });
    expect(!del.ok && del.errors.join("\n")).toContain("m-ask");
  });
  it("check reports what the scan finds dangling: a mock link is an error like a flow's, a dead link in text is a warning", () => {
    const bad = parseDoc(example.replace("  link FS c-store", "  link FS c-gone"), "d.md");
    expect(bad.errors.map((e) => e.message)).toEqual(['m-ask: link "c-gone" is not a record in this doc']);
    const { doc, errors } = parseDoc(`${FM}:::claim{id=c1 section=a}\nSee [the window](#c-nonexistent) and [this one](#c1).\n:::\n`, "d.md");
    expect(errors).toEqual([]);
    expect(lintDoc(doc).filter((w) => w.rule === "link-dead").map((w) => w.message)).toEqual(['c1: the link to #c-nonexistent goes nowhere: no record has that id']);
    expect(danglingRefs(doc)).toEqual([{ from: "c1", to: "c-nonexistent", kind: "ref", line: 10 }]);
  });
});
