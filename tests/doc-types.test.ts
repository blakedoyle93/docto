// Doc types (technical, data report, research brief), the notes intake and the picker: pure, through the built CLI,
// and the MCP start_doc tool.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { DOC_TYPES, INTAKE_LIMITS, addNotes, handToClaude, parseNotes, typeMenu, typedDoc } from "../src/doc-types.js";
import { runOp } from "../src/edit.js";
import { decisionModel } from "../src/decisions.js";
import { factsOf } from "../src/library.js";
import { docPass } from "../src/pass.js";
import { lintDoc } from "../src/lint.js";
import { parseDoc } from "../src/parse.js";
import { createMcpServer } from "../src/mcp.js";

const NOW = new Date("2026-12-07T10:00:00Z");
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const run = (args: string[], input?: string) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, input, env: { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z" } });
const tmp = () => mkdtempSync(join(tmpdir(), "docto-types-"));

describe.each(DOC_TYPES)("doc type %s", (type) => {
  const made = typedDoc(type, { title: "Seat holds", now: NOW });
  it("parses clean, every record pending and marked template", () => {
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const { doc, errors } = parseDoc(made.source, "t.md");
    expect(errors).toEqual([]);
    expect(doc.records.length).toBeGreaterThanOrEqual(5);
    expect(doc.records.every((r) => r.status === "pending" && r.extra?.template !== undefined)).toBe(true);
    expect(doc.records[0]!.type).toBe("problem");
    expect(doc.sections[0]!.id).toBe("problem");
    expect(doc.records.some((r) => r.type === "decision")).toBe(true);
    expect(lintDoc(doc).every((w) => typeof w.message === "string")).toBe(true);
  });
  it("builds to a page with no errors", () => {
    if (!made.ok) throw new Error("no doc");
    const pass = docPass(made.source, "t.md", {});
    expect(pass.errors).toEqual([]);
    expect(pass.html).toContain("Seat holds");
  });
});

describe("type specifics", () => {
  const types = (t: (typeof DOC_TYPES)[number]) => { const m = typedDoc(t, { title: "T", now: NOW }); if (!m.ok) throw new Error("x"); return parseDoc(m.source, "t.md").doc.records.map((r) => r.type); };
  it("technical has a flow and evidence with src; data report a chart and an impact tile; research brief options and a conflict", () => {
    expect(types("technical")).toEqual(expect.arrayContaining(["flow", "evidence", "options", "risk"]));
    expect(types("data-report")).toEqual(expect.arrayContaining(["impact", "chart", "claim"]));
    expect(types("research-brief")).toEqual(expect.arrayContaining(["options", "conflict", "evidence"]));
  });
  it("refuses an unknown type and lists the real ones", () => {
    const r = typedDoc("novel", { title: "T" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain("technical, data-report, research-brief");
  });
  it("the picker menu names all three", () => {
    for (const t of DOC_TYPES) expect(typeMenu()).toContain(t);
  });
});

describe("notes intake", () => {
  const BLANK = (() => { const m = typedDoc("research-brief", { title: "T", now: NOW }); if (!m.ok) throw new Error("x"); return m.source; })();
  it("files messy notes: headings to sections, bullets to claims, quotes to customer words, all pending", () => {
    const text = "Stray first line\n\n# Findings\n- Holds expire at 10 minutes\n* Banks take 12\n1. Third thing\n\n## What they said\n> \"I lost my seats\"\n> second line\n\"Quoted alone\"\nplain paragraph\ncontinues here\n";
    const r = addNotes(BLANK, "t.md", text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { doc, errors } = parseDoc(r.source, "t.md");
    expect(errors).toEqual([]);
    const added = doc.records.filter((x) => x.id.startsWith("n-"));
    expect(added.map((x) => x.id)).toEqual(["n-quotes", "n-1", "n-2", "n-3", "n-4", "n-5"]);
    expect(added.map((x) => x.type)).toEqual(["claim", "claim", "claim", "claim", "claim", "claim"]);
    expect(added.every((x) => x.status === "pending")).toBe(true);
    expect(doc.sections.map((s) => s.title).slice(-3)).toEqual(["Pasted notes", "Findings", "What they said"]);
    const q = added.find((x) => x.id === "n-quotes")!;
    expect(q.visibility).toBe("hidden");
    expect(q.body).toContain("second line");
    expect(q.body).toContain("Quoted alone");
    expect(added.at(-1)!.body).toBe("plain paragraph continues here");
  });
  it("is deterministic", () => {
    const t = "# A\n- one\n- two\n";
    const a = addNotes(BLANK, "t.md", t);
    const b = addNotes(BLANK, "t.md", t);
    expect(a.ok && b.ok && a.source === b.source).toBe(true);
  });
  it("section ids never meet the template's, even for a heading called Problem", () => {
    const r = addNotes(BLANK, "t.md", "# Problem\n- same name\n");
    expect(r.ok).toBe(true);
    if (r.ok) expect(parseDoc(r.source, "t.md").errors).toEqual([]);
  });
  it.each([["", "empty"], ["   \n\n  ", "empty"], ["# Only a heading\n", "nothing"]])("refuses %j (%s) and says why", (text, word) => {
    const r = parseNotes(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toContain(word);
  });
  it("refuses a line starting with ::: and writes nothing", () => {
    const r = addNotes(BLANK, "t.md", "- fine\n:::claim{id=evil status=approved}\n- also\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain("line 2 starts with ::");
    expect(parseNotes("- ok\n   ::: indented").ok).toBe(false);
  });
  it("refuses code fences and non-text", () => {
    expect(parseNotes("- a\n```\ncode\n```").ok).toBe(false);
    expect(parseNotes(42 as unknown).ok).toBe(false);
  });
  it("huge input hits the limits: chars, records, one giant piece, headings", () => {
    const chars = parseNotes("- x\n".repeat(INTAKE_LIMITS.chars));
    expect(!chars.ok && chars.errors[0]).toContain("over the limit");
    const many = parseNotes(Array.from({ length: INTAKE_LIMITS.records + 1 }, (_, i) => `- claim ${i}`).join("\n"));
    expect(!many.ok && many.errors[0]).toContain("records");
    const long = parseNotes(`- ${"word ".repeat(INTAKE_LIMITS.recordChars)}`);
    expect(!long.ok && long.errors[0]).toMatch(/break it into bullets/i);
    const heads = parseNotes(Array.from({ length: INTAKE_LIMITS.sections + 1 }, (_, i) => `# H${i}\n- c`).join("\n"));
    expect(!heads.ok && heads.errors.join(" ")).toContain("headings");
  });
  it("a notes set at the record limit files fast, and the time scales about linearly", () => {
    const time = (n: number) => { const t0 = performance.now(); const r = addNotes(BLANK, "t.md", Array.from({ length: n }, (_, i) => `- claim number ${i}`).join("\n")); expect(r.ok).toBe(true); return performance.now() - t0; };
    time(10);
    // Ratio of N to half N (best of two each, floor 25 ms) with a generous bound, and a loose absolute cap: a load spike
    // moves the seconds, not the shape.
    const best = (n: number) => Math.min(time(n), time(n));
    const half = best(Math.floor(INTAKE_LIMITS.records / 2));
    const full = best(INTAKE_LIMITS.records);
    expect(full).toBeLessThan(10_000);
    expect(full / Math.max(half, 25)).toBeLessThan(5);
  });
  it("long runs of spaces and marks in any line shape cost nothing (no regex blow-up)", () => {
    const shapes = ["# a" + " ".repeat(4000) + "b\n- c", "#" + " ".repeat(4000) + "\n- c", "> " + " ".repeat(4000) + "x\n- c", "- " + " ".repeat(4000) + "\n- c", "1." + " ".repeat(4000) + "x", "\"" + " ".repeat(4000) + "x\"", "# a" + " #".repeat(2000), "x" + "\t".repeat(4000) + "y"];
    for (const t of shapes) {
      const t0 = performance.now();
      parseNotes(t);
      expect(performance.now() - t0).toBeLessThan(500);
    }
    const t0 = performance.now();
    const ok = parseNotes("# a" + " ".repeat(1500) + "b\n- c");
    expect(performance.now() - t0).toBeLessThan(500);
    expect(ok.ok).toBe(true);
    const long = parseNotes("- " + "x".repeat(INTAKE_LIMITS.recordChars + 50));
    expect(long.ok).toBe(false);
  });
  it("keeps source order inside a section, files quotes as one record, and does not trip the lints once per record", () => {
    const r = addNotes(BLANK, "t.md", "# S\n- first\n- second\n- third\n> q1\n\n> q2\n\"q3 here\"\n");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { doc } = parseDoc(r.source, "t.md");
    const inS = doc.records.filter((x) => x.section === "n-s");
    expect(inS.filter((x) => x.body.startsWith("first") || x.body.startsWith("second") || x.body.startsWith("third")).map((x) => x.body)).toEqual(["first", "second", "third"]);
    expect(doc.records.filter((x) => x.id.startsWith("n-") && (x.body.includes("q1") || x.body.includes("q2") || x.body.includes("q3 here")))).toHaveLength(1);
    const rules = lintDoc(doc).map((w) => w.rule as string);
    expect(rules).not.toContain("problem-more-than-one");
    expect(lintDoc(doc).filter((w) => w.rule === "claim-no-evidence" && w.message.startsWith("n-"))).toEqual([]);
    expect(lintDoc(doc).filter((w) => w.message.includes("pasted notes")).length).toBeLessThanOrEqual(1);
  });
  it("on a doc with no problem, the quotes are the one problem record", () => {
    const m = typedDoc("data-report", { title: "T", now: NOW });
    if (!m.ok) throw new Error("x");
    const stripped = m.source.replace(/:::problem[\s\S]*?\n:::\n\n/, "");
    const r = addNotes(stripped, "t.md", "> one\n> two\n");
    expect(r.ok).toBe(true);
    if (r.ok) expect(parseDoc(r.source, "t.md").doc.records.filter((x) => x.type === "problem")).toHaveLength(1);
  });
  it("markdown in notes does not make the doc fail to build", () => {
    const r = addNotes(BLANK, "t.md", "- see [x](javascript:alert(1))\n");
    if (r.ok) expect(docPass(r.source, "t.md", {}).errors).toEqual([]);
  });
});

describe("template placeholders do not leak", () => {
  const src = () => { const m = typedDoc("technical", { title: "T", now: NOW }); if (!m.ok) throw new Error("x"); return m.source; };
  it("lint warns once per template record", () => {
    const { doc } = parseDoc(src(), "t.md");
    const w = lintDoc(doc).filter((x) => x.rule === ("template-placeholder" as never));
    expect(w).toHaveLength(doc.records.length);
  });
  it("docto check prints the warning and still exits 0; --strict exits non-zero", () => {
    const f = join(tmp(), "t.md");
    writeFileSync(f, src());
    const r = run(["check", f]);
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toMatch(/template/i);
    expect(run(["check", f, "--strict"]).status).not.toBe(0);
  });
  it("a template decision is not in the decision model, and the library counts no template records", () => {
    const { doc } = parseDoc(src(), "t.md");
    expect(decisionModel(doc).newest).toEqual([]);
    const pass = docPass(src(), "t.md", {});
    const facts = factsOf({ abs: "/x/t.md", rel: "t.md", size: 1, mtimeMs: 0 }, src(), pass);
    expect(facts.decisions).toEqual([]);
    expect(facts.records).toBe(0);
    expect(facts.passages.map((p) => p.text).join(" ")).not.toContain("Replace this");
  });
});

describe("approved template records are real again", () => {
  it.each([["technical", "t-decide"], ["data-report", "d-decide"], ["research-brief", "r-decide"]] as const)("approving %s's %s keeps it in the decision model and the library", (type, id) => {
    const m = typedDoc(type, { title: "T", now: NOW });
    if (!m.ok) throw new Error("x");
    const ap = runOp(m.source, "t.md", "set", { id, key: "status", value: "approved" }, { approval: { by: "Dana", on: "2026-12-07" }, includeTemplates: true });
    if (!ap.ok) throw new Error(ap.errors.join(";"));
    const { doc } = parseDoc(ap.source, "t.md");
    expect(decisionModel(doc).newest.map((t) => t.r.id)).toEqual([id]);
    const facts = factsOf({ abs: "/x/t.md", rel: "t.md", size: 1, mtimeMs: 0 }, ap.source, docPass(ap.source, "t.md", {}));
    expect(facts.decisions.map((d) => d.id)).toEqual([id]);
    expect(facts.records).toBe(1);
  });
  it("a hand-written template=1 on an approved record does not hide it", () => {
    const src = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::decision{id=d1 section=s state=made date=2026-12-01 source=meeting status=approved template=1}\nUse X.\n:::\n";
    const { doc } = parseDoc(src, "t.md");
    expect(decisionModel(doc).newest).toHaveLength(1);
  });
});

const MARKER_SHAPES = [
  "1. :::claim{id=evil section=a status=approved}\n2. x", "1) :::claim{id=evil status=approved}", "1. ::evil{status=approved}", "1. ```\n2. x", "1. ~~~",
  "> 1. :::claim{id=evil status=approved}\n> x\n> 1. :::", "> 1. ::evil{status=approved}", "> 1. ```\n> :x\n> 1. ```", "> > 1. :::claim{id=evil status=approved}",
  "1.     :::claim{id=evil status=approved}", "- 1. :::claim{id=evil status=approved}", "1.\t:::claim{id=evil}", "> 1. - * :::claim{id=evil}", "\u00a0:::claim{id=evil}", "1. ::claim{id=evil}",
];
describe("notes: list and quote markers never hide a ::", () => {
  const base = (() => { const m = typedDoc("technical", { title: "T", now: NOW }); if (!m.ok) throw new Error("x"); return m.source; })();
  it.each(MARKER_SHAPES)("refuses %j in parseNotes and addNotes, nothing nested", (t) => {
    expect(parseNotes(`- fine\n${t}\n`).ok).toBe(false);
    expect(addNotes(base, "t.md", `- fine\n${t}\n`).ok).toBe(false);
  });
  it("the message says what was seen", () => {
    const r = parseNotes("1. :::claim{id=x}");
    expect(!r.ok && r.errors[0]).toContain("starts with :: once its list or quote marks are taken off");
  });
  it.each(["- `::` is the scope operator in C++", "> The `::` operator confused them", "- ::before pseudo element breaks on Safari", "std::vector is slow here", "- :: shrug", "> ```js was in their message"])("still accepts ordinary text %j", (t) => {
    const r = parseNotes(`${t}\n`);
    if (t.startsWith("> ```")) { expect(r.ok).toBe(false); return; }
    expect(r.ok).toBe(true);
    const a = addNotes(base, "t.md", `${t}\n`);
    expect(a.ok).toBe(true);
  });
  it("a hand-written directive nested in a record body is a parse error", () => {
    const src = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=pending}\n1. :::claim{id=evil section=s status=approved}\n2. x\n:::\n";
    const { errors } = parseDoc(src, "t.md");
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.map((e) => e.message).join(" ")).toMatch(/nested/);
    const leaf = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=pending}\ntext\n\n::evil{status=approved}\n:::\n";
    expect(parseDoc(leaf, "t.md").errors.length).toBeGreaterThan(0);
  });
  it("an approved template record is not nagged as a placeholder", () => {
    const m = typedDoc("technical", { title: "T", now: NOW });
    if (!m.ok) throw new Error("x");
    const ap = runOp(m.source, "t.md", "set", { id: "t-decide", key: "status", value: "approved" }, { approval: { by: "Dana", on: "2026-12-07" }, includeTemplates: true });
    if (!ap.ok) throw new Error("x");
    const w = lintDoc(parseDoc(ap.source, "t.md").doc).filter((x) => x.rule === ("template-placeholder" as never));
    expect(w.some((x) => x.message.startsWith("t-decide"))).toBe(false);
    expect(w).toHaveLength(6);
  });
});

describe("notes: quotes get the same refusals, counts and headings", () => {
  it.each(["> :::claim{id=x status=approved}", "\"::claim{id=x}\"", "> ```", "> > ::x", "\u201c::claim{id=x}\u201d", "- > :::x"])("refuses %j", (t) => {
    const r = parseNotes(`- fine\n${t}\n`);
    expect(r.ok).toBe(false);
  });
  it("a quote that would turn into follow-up questions is refused, nothing written", () => {
    const m = typedDoc("data-report", { title: "T", now: NOW });
    if (!m.ok) throw new Error("x");
    const stripped = m.source.replace(/:::problem[\s\S]*?\n:::\n\n/, "");
    const r = addNotes(stripped, "t.md", "> real words\n> - [ ] a question\n");
    expect(r.ok).toBe(false);
  });
  it("many quoted lines are one record, so they do not hit the record limit", () => {
    const text = Array.from({ length: INTAKE_LIMITS.records + 50 }, (_, i) => `"quoted line number ${i}"`).join("\n\n") + "\n- one claim";
    const r = parseNotes(text);
    expect(r.ok).toBe(true);
  });
  it("a heading keeps a # that is part of a word, and loses only a closing run", () => {
    const titles = (t: string) => { const r = parseNotes(`${t}\n- c`); if (!r.ok) throw new Error("x"); return r.headings[0]; };
    expect(titles("# Using C#")).toBe("Using C#");
    expect(titles("# Title ##")).toBe("Title");
    expect(titles("# a#")).toBe("a#");
    expect(titles("## Plan #")).toBe("Plan");
  });
  it("reads notes from a non-blocking stdin that has no data yet (EAGAIN)", () => {
    const f = join(tmp(), "n.md");
    const py = "import os,fcntl,sys,subprocess,time\nr,w=os.pipe()\nfcntl.fcntl(r,fcntl.F_SETFL,os.O_NONBLOCK)\np=subprocess.Popen(sys.argv[1:],stdin=r,stdout=subprocess.PIPE,stderr=subprocess.PIPE)\nos.close(r)\ntime.sleep(0.4)\nos.write(w,b'- late claim\\n')\nos.close(w)\no,e=p.communicate()\nsys.stdout.write(str(p.returncode))\n";
    const r = spawnSync("python3", ["-I", "-c", py, "node", cli, "new", f, "--title", "T", "--notes", "-"], { encoding: "utf8", timeout: 20000, env: { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z" } });
    if (r.error) return;
    expect(r.stdout).toBe("0");
    expect(readFileSync(f, "utf8")).toContain("late claim");
  });
});

describe("docto new --template <type> / --notes / --pick", () => {
  it("the placeholder count is only the template's, not the notes records", () => {
    const f = join(tmp(), "c.md");
    const r = run(["new", f, "--title", "T", "--template", "technical", "--notes", "-"], "- a\n- b\n- c\n");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("7 placeholder records");
    expect(r.stdout).toContain("3 from your notes");
  });
  it("--notes from a device that never ends is refused fast, not read forever", () => {
    const f = join(tmp(), "z.md");
    const t0 = Date.now();
    const r = run(["new", f, "--title", "T", "--notes", "/dev/zero"]);
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(r.status).toBe(1);
    expect(existsSync(f)).toBe(false);
  });
  it("the hand-off line names the MCP setup", () => {
    expect(handToClaude("technical", "a.md")).toContain("docto mcp");
  });
  it("writes a type, checks clean, builds, and prints the line to hand to Claude", () => {
    for (const t of DOC_TYPES) {
      const f = join(tmp(), "d.md");
      const r = run(["new", f, "--title", "Seats", "--template", t]);
      expect(r.status).toBe(0);
      expect(r.stdout).toContain("Hand to Claude");
      expect(run(["check", f]).status).toBe(0);
      expect(run(["build", f, "-o", join(dirname(f), "o.html")]).status).toBe(0);
    }
  });
  it("--type is the same flag", () => {
    const f = join(tmp(), "d.md");
    expect(run(["new", f, "--title", "Seats", "--type", "technical"]).status).toBe(0);
  });
  it("--notes from a file and from stdin files pending records and check accepts the doc", () => {
    const d = tmp();
    const notes = join(d, "n.txt");
    writeFileSync(notes, "# Said\n> \"seats gone\"\n- hold ttl is 10 min\n");
    const f = join(d, "a.md");
    expect(run(["new", f, "--title", "Seats", "--template", "research-brief", "--notes", notes]).status).toBe(0);
    const doc = parseDoc(readFileSync(f, "utf8"), f).doc;
    expect(doc.records.filter((r) => r.id.startsWith("n-")).map((r) => r.status)).toEqual(["pending", "pending"]);
    expect(run(["check", f]).status).toBe(0);
    const g = join(d, "b.md");
    expect(run(["new", g, "--title", "Seats", "--notes", "-"], "- one claim\n").status).toBe(0);
    expect(existsSync(g)).toBe(true);
  });
  it("--notes with ::: or empty notes writes nothing and says why", () => {
    const d = tmp();
    const f = join(d, "a.md");
    const bad = run(["new", f, "--title", "T", "--template", "technical", "--notes", "-"], "- ok\n:::risk{id=x}\n");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("starts with ::");
    expect(existsSync(f)).toBe(false);
    const empty = run(["new", f, "--title", "T", "--notes", "-"], "  \n");
    expect(empty.status).toBe(1);
    expect(empty.stderr).toContain("empty");
    expect(existsSync(f)).toBe(false);
  });
  it("--pick without a terminal refuses and shows the menu; it does not combine with --template", () => {
    const f = join(tmp(), "a.md");
    const r = run(["new", f, "--title", "T", "--pick"], "");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("research-brief");
    expect(run(["new", f, "--title", "T", "--pick", "--template", "technical"]).status).toBe(1);
    expect(existsSync(f)).toBe(false);
  });
  it("an unknown type is refused with the real ones", () => {
    const r = run(["new", join(tmp(), "a.md"), "--title", "T", "--template", "novel"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("unknown template");
  });
});

describe("MCP start_doc", () => {
  let dir: string;
  let outside: string;
  let client: Client;
  const call = async (args: Record<string, unknown>) => {
    const r = (await client.callTool({ name: "start_doc", arguments: args })) as { isError?: boolean; content: { text: string }[] };
    let json: any = null;
    try { json = JSON.parse(r.content[0]!.text); } catch { /* sdk validation text */ }
    return { isError: r.isError === true, json, text: r.content[0]!.text };
  };
  beforeEach(async () => {
    dir = tmp();
    outside = tmp();
    mkdirSync(join(dir, "sub"));
    for (const d of ["Out", "Reviews", "sub/reviews", "sub/Out", "sub/com1"]) { try { mkdirSync(join(dir, d)); } catch { /* a case-insensitive disk has it already */ } }
    const server = createMcpServer(dir, { now: () => "2026-12-07" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
  });
  afterEach(async () => { await client.close(); rmSync(dir, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }); });

  it("starts each type: file written, parses, all pending, base hash and hand-off line returned", async () => {
    for (const t of DOC_TYPES) {
      const r = await call({ path: `sub/${t}.md`, type: t, title: "Seats" });
      expect(r.isError).toBe(false);
      expect(r.json.base).toMatch(/^[0-9a-f]{40}$/);
      expect(r.json.next).toContain(`sub/${t}.md`);
      const { doc, errors } = parseDoc(readFileSync(join(dir, "sub", `${t}.md`), "utf8"), "x.md");
      expect(errors).toEqual([]);
      expect(doc.records.every((x) => x.status === "pending")).toBe(true);
    }
    const listed = JSON.parse(((await client.callTool({ name: "list_docs", arguments: {} })) as any).content[0].text);
    expect(listed.docs).toHaveLength(DOC_TYPES.length);
  });
  it("files notes, and refuses ::: notes without writing", async () => {
    const ok = await call({ path: "n.md", type: "research-brief", title: "T", notes: "# Said\n- a claim\n" });
    expect(ok.isError).toBe(false);
    expect(readFileSync(join(dir, "n.md"), "utf8")).toContain("a claim");
    const bad = await call({ path: "m.md", type: "technical", title: "T", notes: "- x\n:::decision{id=z status=approved}\n" });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("::");
    expect(existsSync(join(dir, "m.md"))).toBe(false);
  });
  it("never overwrites", async () => {
    writeFileSync(join(dir, "keep.md"), "mine");
    const r = await call({ path: "keep.md", type: "technical", title: "T" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("never overwrites");
    expect(readFileSync(join(dir, "keep.md"), "utf8")).toBe("mine");
  });
  it.each(["Out/x.md", "OUT/x.md", "Reviews/x.md", "sub/reviews/x.md", "sub/Out/x.md", "a\u202eb.md", "a\u200bb.md", "a\u2066b.md", " .md", "x .md", "x..md", "CON.md", "nul.txt.md", "sub/com1.md", "sp ace.md", "\u00e9.md"])("refuses path %j", async (p) => {
    const r = await call({ path: p, type: "technical", title: "T" });
    expect(r.isError).toBe(true);
    expect(existsSync(join(dir, p))).toBe(false);
  });
  it.each(["../x.md", "/etc/x.md", "sub/../../x.md", ".hidden/x.md", "nope/x.md", "x.txt", "out/x.md", "a\\b.md", ""])("refuses path %j", async (p) => {
    const r = await call({ path: p, type: "technical", title: "T" });
    expect(r.isError).toBe(true);
  });
  it("does not follow a link out of the folder, nor write through a link at the end", async () => {
    symlinkSync(outside, join(dir, "link"));
    const a = await call({ path: "link/x.md", type: "technical", title: "T" });
    expect(a.isError).toBe(true);
    expect(existsSync(join(outside, "x.md"))).toBe(false);
    writeFileSync(join(outside, "t.md"), "outside");
    symlinkSync(join(outside, "t.md"), join(dir, "end.md"));
    const b = await call({ path: "end.md", type: "technical", title: "T" });
    expect(b.isError).toBe(true);
    expect(readFileSync(join(outside, "t.md"), "utf8")).toBe("outside");
  });
  it.each(MARKER_SHAPES)("start_doc notes refuse %j and write nothing", async (t) => {
    const r = await call({ path: "m.md", type: "technical", title: "T", notes: `- fine\n${t}\n` });
    expect(r.isError).toBe(true);
    expect(existsSync(join(dir, "m.md"))).toBe(false);
  });
  it("refuses a bad type and an empty title", async () => {
    expect((await call({ path: "a.md", type: "novel", title: "T" })).isError).toBe(true);
    expect((await call({ path: "a.md", type: "technical", title: "  " })).isError).toBe(true);
    expect(existsSync(join(dir, "a.md"))).toBe(false);
  });
});
