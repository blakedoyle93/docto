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
import { DOC_TYPES, INTAKE_LIMITS, addNotes, parseNotes, typeMenu, typedDoc } from "../src/doc-types.js";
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
    expect(added.map((x) => x.type)).toEqual(["claim", "claim", "claim", "claim", "problem", "problem", "claim"]);
    expect(added.every((x) => x.status === "pending")).toBe(true);
    expect(doc.sections.map((s) => s.title).slice(-3)).toEqual(["Pasted notes", "Findings", "What they said"]);
    expect(added.find((x) => x.type === "problem" && x.body.includes("lost my seats"))!.body).toContain("second line");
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
    expect(!long.ok && long.errors[0]).toContain("break it into bullets");
    const heads = parseNotes(Array.from({ length: INTAKE_LIMITS.sections + 1 }, (_, i) => `# H${i}\n- c`).join("\n"));
    expect(!heads.ok && heads.errors.join(" ")).toContain("headings");
  });
  it("a notes set at the record limit files within a few seconds and parses", () => {
    const t0 = Date.now();
    const r = addNotes(BLANK, "t.md", Array.from({ length: INTAKE_LIMITS.records }, (_, i) => `- claim number ${i}`).join("\n"));
    expect(r.ok).toBe(true);
    expect(Date.now() - t0).toBeLessThan(15_000);
  });
  it("markdown in notes does not make the doc fail to build", () => {
    const r = addNotes(BLANK, "t.md", "- see [x](javascript:alert(1))\n");
    if (r.ok) expect(docPass(r.source, "t.md", {}).errors).toEqual([]);
  });
});

describe("docto new --template <type> / --notes / --pick", () => {
  it("writes a type, checks clean, builds, and prints the line to hand to Claude", () => {
    for (const t of DOC_TYPES) {
      const f = join(tmp(), "d.md");
      const r = run(["new", f, "--title", "Seats", "--template", t]);
      expect(r.status).toBe(0);
      expect(r.stdout).toContain("Hand to Claude");
      expect(run(["check", f]).status).toBe(0);
      expect(run(["build", f]).status).toBe(0);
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
    expect(listed.docs).toHaveLength(3);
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
  it("refuses a bad type and an empty title", async () => {
    expect((await call({ path: "a.md", type: "novel", title: "T" })).isError).toBe(true);
    expect((await call({ path: "a.md", type: "technical", title: "  " })).isError).toBe(true);
    expect(existsSync(join(dir, "a.md"))).toBe(false);
  });
});
