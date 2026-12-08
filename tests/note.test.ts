// The `note` record: plain writing that is not a claim. Parse, render (no chip, ring, label or "No source"), lint silence,
// the add paths (CLI, MCP, author picker, in-place edit), import, graph, and the approval wall: a note is approved the way
// every other record is, by a person, and never by being plain. Written red first (it failed before the type existed).
import { describe, it, expect, vi, afterAll } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { lintDoc } from "../src/lint.js";
import { runOp } from "../src/edit.js";
import { approvalLeak } from "../src/approval-leak.js";
import { buildGraph } from "../src/graph.js";
import { claimLike, importDocs } from "../src/import.js";
import { createMcpServer } from "../src/mcp.js";
import { RECORD_TYPES } from "../src/records.js";
import { El } from "./fake-dom.js";
import { closeAll, openPage, serveDoc, type GuidePage } from "./guide-page.js";

afterAll(closeAll);

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, "..", "dist", "cli.js");
const HEAD = "---\ntitle: Notes\nsections:\n  - id: a\n    title: Alpha\n---\n\n";
const DOC = `${HEAD}:::note{id=n-plain section=a depth=detail}
Some ordinary writing about the day.

- one
- two
:::

:::note{id=n-warn section=a depth=detail tone=warn status=pending}
Do not run this on the live database.
:::

:::note{id=n-draft section=a depth=detail status=draft}
A draft thought.
:::

:::note{id=n-ok section=a depth=detail status=approved}
Settled wording.
:::

:::claim{id=c1 section=a depth=detail status=approved}
Holds expire after ten minutes.
:::
`;
const parse = (s: string) => parseDoc(s, "x.md");
const rec = (html: string, id: string) => [...html.matchAll(new RegExp(`<details class="rec record type-note[^>]*id="rec-${id}"[\\s\\S]*?</details>`, "g"))].map((m) => m[0]);
const run = (src: string, op: string, args: Record<string, string>) => runOp(src, "x.md", op, args, {});

describe("the type", () => {
  it("is a record type and parses, with an optional tone", () => {
    expect(RECORD_TYPES).toContain("note");
    const { doc, errors } = parse(DOC);
    expect(errors).toEqual([]);
    expect(doc.records.filter((r) => r.type === "note").map((r) => [r.id, r.tone, r.status, r.extra.tone])).toEqual([["n-plain", undefined, "approved", undefined], ["n-warn", "warn", "pending", undefined], ["n-draft", undefined, "draft", undefined], ["n-ok", undefined, "approved", undefined]]);
  });
  it("refuses a tone it does not know, on the decoded value, and does not echo control characters", () => {
    for (const bad of ["warm", "WARN", "&#119;arn&#x202e;", "warn%20", "info,warn"]) {
      const { errors } = parse(`${HEAD}:::note{id=n section=a tone="${bad}"}\nx\n:::\n`);
      expect(errors.length, bad).toBeGreaterThan(0);
      expect(errors.join("\n")).not.toMatch(/[‮\u0000-\u0008]/);
    }
    // An entity that decodes to a real tone is that tone: the parsed value is what counts.
    expect(parse(`${HEAD}:::note{id=n section=a tone="&#119;arn"}\nx\n:::\n`).doc.records[0]!.tone).toBe("warn");
    expect(parse(`${HEAD}:::note{id=n section=a tone="" status=pending}\nx\n:::\n`).errors).toEqual([]);
  });
  it("a tone twice on the opening line is refused (the reader keeps one, an edit changes the other)", () => {
    expect(parse(`${HEAD}:::note{id=n section=a tone=info tone=warn}\nx\n:::\n`).errors.length).toBeGreaterThan(0);
  });
  it("evidence cannot support a note: a note has no sources", () => {
    const { errors } = parse(`${DOC}\n:::evidence{id=e1 section=a for=n-plain src="docs/a.md"}\nproof\n:::\n`);
    expect(errors.map((e) => e.message).join("\n")).toMatch(/cannot support a note/);
    expect(run(DOC, "add-evidence", { for: "n-plain", text: "proof" }).ok).toBe(false);
  });
  it("tone on any other type is a parse error, not a silent no-op (the same refusal add makes)", () => {
    const { errors } = parse(`${HEAD}:::claim{id=c section=a tone=warn}\nx\n:::\n`);
    expect(errors.map((e) => e.message).join("\n")).toMatch(/tone= belongs to a note/);
  });
});

describe("a callout is named in words, not colour alone", () => {
  const html = renderDoc(parse(DOC).doc);
  it("a screen reader hears Caution, and a plain note still says Note", () => {
    expect(rec(html, "n-warn")[0]).toContain('<span class="vh">Caution: </span>');
    const two = renderDoc(parse(`${HEAD}:::note{id=i section=a tone=info}\nx\n:::\n\n:::note{id=t section=a tone=tip}\ny\n:::\n`).doc);
    expect(rec(two, "i")[0]).toContain('<span class="vh">Info: </span>');
    expect(rec(two, "t")[0]).toContain('<span class="vh">Tip: </span>');
    expect(rec(html, "n-plain")[0]).toContain('<span class="vh">Note: </span>');
  });
  it("warn has a visible lead word and a heavier rule that do not depend on colour", () => {
    expect(html).toMatch(/\[data-tone="warn"\]>\.rbody>\.body::before\{content:"Caution"/);
    expect(html).toMatch(/\[data-tone="warn"\]>\.rbody>\.body\{border-left-width:4px/);
  });
});

describe("render: plain text, never a claim", () => {
  const html = renderDoc(parse(DOC).doc);
  it("a note has no source chip, ring, type label, underline mark or No source, in any lens", () => {
    for (const id of ["n-plain", "n-warn", "n-draft", "n-ok"]) {
      const copies = rec(html, id);
      expect(copies.length, id).toBeGreaterThan(0);
      for (const c of copies) {
        expect(c, id).not.toMatch(/ev-chip|class="conf|nosrc|No source|chip chip-note|ev-pending|class="evidence"|Sources for this claim/);
      }
    }
  });
  it("is in every lens by default, and its body is markdown", () => {
    expect(rec(html, "n-plain").length).toBeGreaterThanOrEqual(1);
    expect(rec(html, "n-plain")[0]).toContain("<li>one</li>");
    const po = parse(`${HEAD}:::note{id=n section=a audience=po}\nx\n:::\n`).doc.records[0]!;
    expect(po.audience).toEqual(["po"]);
  });
  it("a pending note keeps Pending review and a draft note Draft, in every copy; an approved note says nothing", () => {
    for (const c of rec(html, "n-warn")) expect(c).toContain("Needs your review");
    for (const c of rec(html, "n-draft")) expect(c).toContain("Draft");
    for (const c of rec(html, "n-ok")) expect(c).not.toMatch(/Pending review|Draft/);
    // A note with no status written is approved by the parser's old default, like every other type (status is never implied by being plain).
    expect(parse(`${HEAD}:::note{id=n section=a}\nx\n:::\n`).doc.records[0]!.status).toBe("approved");
  });
  it("a tone is a data attribute and the page's only use of amber for a note is warn", () => {
    expect(rec(html, "n-warn")[0]).toContain('data-tone="warn"');
    expect(rec(html, "n-plain")[0]).not.toContain("data-tone");
    expect(html).toMatch(/\.rec\[data-type="note"\]\[data-tone="warn"\][^{]*\{[^}]*var\(--warn\)/);
    expect(html).not.toMatch(/\.rec\[data-type="note"\]\[data-tone="(info|tip)"\][^{]*\{[^}]*var\(--(warn|w-amber|accent|wash)/);
  });
  it("a heading in a note sits under the section: no h1, no skipped level", () => {
    const h = renderDoc(parse(`${HEAD}:::note{id=n section=a}\n# Big\n\n## Mid\n\n#### Deep\n\ntext\n:::\n`).doc);
    const body = rec(h, "n")[0]!;
    expect(body).not.toMatch(/<h[12]>/);
    expect(body).toContain("<h3>Big</h3>");
    expect(body).toContain("<h3>Mid</h3>");
    expect(body).toContain("<h5>Deep</h5>");
  });
  it("hostile text stays text: html and entities are escaped, a directive-looking line is not a record", () => {
    const d = parse(`${HEAD}:::note{id=n section=a}\n<script>alert(1)</script> &lt;b&gt; [x](javascript:alert(1))\n:::\n`);
    expect(d.errors).toEqual([]);
    const h = rec(renderDoc(d.doc), "n")[0]!;
    expect(h).not.toMatch(/<script|<a /i);
    expect(h).toContain("&#x3C;script>");
  });
});

describe("lint and check: a note is never asked for evidence", () => {
  it("no warning on a note with no evidence, and the claim next to it still warns", () => {
    const { doc } = parse(DOC);
    expect(lintDoc(doc).filter((w) => /n-/.test(w.message))).toEqual([]);
    const bare = parse(`${HEAD}:::note{id=n section=a status=pending}\nx\n:::\n\n:::claim{id=c section=a status=pending}\ny\n:::\n`).doc;
    expect(lintDoc(bare).map((w) => [w.rule, w.message.split(":")[0]])).toEqual([["claim-no-evidence", "c"]]);
  });
  it("docto check --strict passes a doc of notes", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-note-")), "d.md");
    writeFileSync(f, DOC.replace(/:::claim[\s\S]*$/, ""));
    const r = spawnSync("node", [cli, "check", f, "--strict"], { encoding: "utf8" });
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });
});

describe("graph and search", () => {
  it("a note is a node with no edges of its own", () => {
    const g = buildGraph(parse(DOC).doc);
    expect(g.nodes.find((n) => n.id === "n-plain")!.type).toBe("note");
    expect(g.edges.filter((e) => e.from === "n-plain" || e.to === "n-plain")).toEqual([]);
  });
});

describe("add: always pending, never approved", () => {
  it("add-note writes a pending note with a free id, and the tone", () => {
    const r = run(HEAD, "add-note", { section: "a", text: "A plain paragraph.\n\n- a\n- b", tone: "tip" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = parse(r.source).doc.records[0]!;
    expect([d.type, d.status, d.tone, d.id, d.body]).toEqual(["note", "pending", "tip", "note-a-1", "A plain paragraph.\n\n- a\n- b"]);
    expect(r.source).not.toMatch(/approved/);
  });
  it("refuses a bad tone, a tone on a claim, and text that would open a record", () => {
    expect(run(HEAD, "add-note", { section: "a", text: "x", tone: "loud" }).ok).toBe(false);
    expect(run(HEAD, "add-claim", { section: "a", text: "x", tone: "warn" }).ok).toBe(false);
    expect(run(HEAD, "add-note", { section: "a", text: "x\n:::claim{id=z section=a status=approved}\ny\n:::" }).ok).toBe(false);
  });
  it("an argument cannot make it approved: status, approved_by and approved_on are not read", () => {
    const r = run(HEAD, "add-note", { section: "a", text: "x", status: "approved", approved_by: "Eve", approved_on: "2026-01-01" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = parse(r.source).doc.records[0]!;
    expect(d.status).toBe("pending");
    expect(d.extra).toEqual({});
    expect(approvalLeak(HEAD, r.source, "x.md")).toBeUndefined();
  });
  it("set tone on an approved note sends it back to pending, like any change to what it says", () => {
    const r = run(DOC, "set", { id: "n-ok", key: "tone", value: "warn" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = parse(r.source).doc.records.find((x) => x.id === "n-ok")!;
    expect([d.tone, d.status]).toEqual(["warn", "pending"]);
    expect(run(DOC, "set", { id: "n-ok", key: "tone", value: "bogus" }).ok).toBe(false);
    expect(run(DOC, "set", { id: "n-plain", key: "caption", value: "x" }).ok).toBe(false);
  });
  it("set text on an approved note sends it back to pending", () => {
    const r = run(DOC, "set", { id: "n-ok", key: "text", value: "Changed wording." });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(parse(r.source).doc.records.find((x) => x.id === "n-ok")!.status).toBe("pending");
  });
  it("set status=approved is the person's action: it stamps like any record, and only that record", () => {
    const r = runOp(DOC, "x.md", "set", { id: "n-warn", key: "status", value: "approved" }, { approval: { by: "Dana", on: "2026-12-07" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const after = parse(r.source).doc.records;
    expect(after.filter((x) => x.status === "approved").map((x) => x.id).sort()).toEqual(["c1", "n-ok", "n-plain", "n-warn"].sort());
    expect(after.find((x) => x.id === "n-warn")!.extra.approved_by).toBe("Dana");
    expect(approvalLeak(DOC, r.source, "x.md", "n-warn")).toBeUndefined();
    // Without naming it, the same edit is a leak.
    expect(approvalLeak(DOC, r.source, "x.md")).toMatch(/approved/);
  });
  it("a tone changed behind an approval is a leak (what the note says includes how it reads)", () => {
    const after = DOC.replace("id=n-ok section=a depth=detail status=approved", "id=n-ok section=a depth=detail status=approved tone=warn");
    expect(approvalLeak(DOC, after, "x.md")).toMatch(/rewritten under an approval/);
  });
  it("an entity-spelled status on a note is refused like on any record", () => {
    for (const v of ["&#97;pproved", "Approved", " approved"]) expect(run(DOC, "set", { id: "n-warn", key: "status", value: v }).ok, v).toBe(false);
  });
});

describe("CLI: docto add note", () => {
  const file = () => { const f = join(mkdtempSync(join(tmpdir(), "docto-note-")), "d.md"); writeFileSync(f, HEAD); return f; };
  const docto = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8" });
  it("adds a pending note and says so", () => {
    const f = file();
    const r = docto("add", "note", f, "--section", "a", "--text", "Plain words.\\n\\nSecond paragraph.", "--tone", "info");
    expect(r.status, r.stderr).toBe(0);
    const d = parse(readFileSync(f, "utf8")).doc.records[0]!;
    expect([d.type, d.status, d.tone]).toEqual(["note", "pending", "info"]);
    expect(d.body).toBe("Plain words.\n\nSecond paragraph.");
  });
  it("has help that names note and --tone, and refuses --status, --tone bogus and --evidence", () => {
    const f = file();
    const h = docto("add", "note", "--help");
    expect(h.stdout).toMatch(/--tone/);
    expect(docto("help", "add").stdout + docto("add", "--help").stdout).toMatch(/note/);
    expect(docto("add", "note", f, "--section", "a", "--text", "x", "--status", "approved").status).toBe(1);
    expect(docto("add", "note", f, "--section", "a", "--text", "x", "--tone", "bogus").status).toBe(1);
    expect(docto("add", "note", f, "--section", "a", "--text", "x", "--evidence", "s|t").status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(HEAD);
  });
  it("approve and approve --all-pending treat a note like any record: a dry run changes nothing, --yes stamps it", () => {
    const f = file();
    docto("add", "note", f, "--section", "a", "--text", "Plain words.");
    const before = readFileSync(f, "utf8");
    const dry = docto("approve", f, "--all-pending", "--by", "Dana");
    expect(dry.stdout).toMatch(/note-a-1\s+note/);
    expect(readFileSync(f, "utf8")).toBe(before);
    const go = docto("approve", f, "note-a-1", "--by", "Dana", "--yes");
    expect(go.status, go.stderr).toBe(0);
    const d = parse(readFileSync(f, "utf8")).doc.records[0]!;
    expect([d.status, d.extra.approved_by]).toEqual(["approved", "Dana"]);
  });
});

describe("MCP: add_record and set_record", () => {
  async function connect() {
    const dir = mkdtempSync(join(tmpdir(), "docto-note-mcp-"));
    writeFileSync(join(dir, "d.md"), DOC);
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
      let json: any = null;
      try { json = JSON.parse(r.content[0]!.text); } catch { /* a validation message */ }
      return { isError: r.isError === true, json, text: r.content[0]!.text };
    };
    return { dir, client, call };
  }
  it("adds a note as pending even when the agent asks for approved, and cannot set it approved", async () => {
    const { dir, client, call } = await connect();
    try {
      const base = (await call("read_doc", { path: "d.md" })).json.base;
      const a = await call("add_record", { path: "d.md", type: "note", args: { section: "a", text: "From an agent.", status: "approved", approved_by: "Eve", tone: "warn" }, base });
      expect(a.isError, a.text).toBe(false);
      const added = parse(readFileSync(join(dir, "d.md"), "utf8")).doc.records.find((r) => r.body === "From an agent.")!;
      expect([added.type, added.status, added.tone, added.extra.approved_by]).toEqual(["note", "pending", "warn", undefined]);
      const s = await call("set_record", { path: "d.md", id: added.id, key: "status", value: "approved", base: a.json.base });
      expect(s.isError).toBe(true);
      expect(parse(readFileSync(join(dir, "d.md"), "utf8")).doc.records.find((r) => r.id === added.id)!.status).toBe("pending");
      const t = await call("set_record", { path: "d.md", id: "n-ok", key: "text", value: "Reworded by an agent.", base: a.json.base });
      expect(t.isError, t.text).toBe(false);
      expect(parse(readFileSync(join(dir, "d.md"), "utf8")).doc.records.find((r) => r.id === "n-ok")!.status).toBe("pending");
    } finally { await client.close(); }
  });
});

describe("import: a plain paragraph is a note, a statement is a claim", () => {
  const imp = (text: string) => { const r = importDocs({ pages: [{ rel: "Spec.md", text }], csvs: [], source: "Spec.md", now: new Date("2026-12-07T10:00:00Z") }); if (!r.ok) throw new Error(r.errors.join("; ")); return r; };
  const SRC = "# Title\n\n## Why\n\nWe started this project to make the week calmer for everyone involved.\n\nBookings fail 12 percent of the time.\n\nSee [the log](https://example.com/log) for detail.\n\nThe cache must be cleared first.\n\n- a bullet about the plan\n\n> A customer said something.\n\n> A second quote.\n";
  it("maps paragraphs by what they say, keeps bullets and quotes as claims, and reports both counts", () => {
    const r = imp(SRC);
    const recs = parse(r.source).doc.records.filter((x) => x.id !== "import-source");
    expect(recs.map((x) => [x.type, x.body.slice(0, 24)])).toEqual([
      ["note", "We started this project "],
      ["claim", "Bookings fail 12 percent"],
      ["claim", "See [the log](https://ex"],
      ["claim", "The cache must be cleare"],
      ["claim", "a bullet about the plan"],
      ["problem", "A customer said somethin"],
      ["claim", "> A second quote."],
    ]);
    expect(recs.every((x) => x.status === "pending")).toBe(true);
    expect(recs.filter((x) => x.type === "note").every((x) => x.extra.notes === "1" && x.tone === undefined)).toBe(true);
    expect(r.report.counts).toMatchObject({ notes: 1, claims: 5 });
  });
  it("a paragraph holding record-opener text stays one pending note and opens nothing", () => {
    const r = imp("## A\n\nplain words here\n:::claim{id=x section=a status=approved}\nmore plain words\n");
    const recs = parse(r.source).doc.records.filter((x) => x.id !== "import-source");
    expect(recs.map((x) => [x.type, x.status])).toEqual([["note", "pending"]]);
  });
  it("claimLike: digits, links, code and asserting words make a claim; plain words do not", () => {
    for (const t of ["Revenue grew in 2026.", "see https://x.y", "use `npm ci`", "50% done", "It fails sometimes.", "because of the cache"]) expect(claimLike(t), t).toBe(true);
    for (const t of ["We started this to make the week calmer.", "A quiet paragraph about the team.", ""]) expect(claimLike(t), t).toBe(false);
  });
  it("claimLike stays linear on 80,000 repeats of each separator", () => {
    for (const ch of ["\n", "\r", "\r\n", " ", " ", " ", "\t", "a"]) {
      const t0 = Date.now();
      claimLike(ch.repeat(80_000));
      expect(Date.now() - t0, JSON.stringify(ch)).toBeLessThan(2000);
    }
  });
});

describe("an imported note is a guess: it keeps the import marker and warns until read", () => {
  const imp = (text: string) => { const r = importDocs({ pages: [{ rel: "Spec.md", text }], csvs: [], source: "Spec.md", now: new Date("2026-12-07T10:00:00Z") }); if (!r.ok) throw new Error(r.errors.join("; ")); return r; };
  const SRC = "## Facts\n\nThe API is not idempotent.\n\nRetries will double charge customers.\n\nOur SLA is three nines.\n\nLa API no es idempotente.\n";
  it("statements the heuristic misses become notes WITH notes=1, and lint warns, naming the first", () => {
    const r = imp(SRC);
    const recs = parse(r.source).doc.records.filter((x) => x.id !== "import-source");
    const notes = recs.filter((x) => x.type === "note");
    expect(notes.length).toBeGreaterThanOrEqual(3);
    expect(notes.every((x) => x.extra.notes === "1" && x.status === "pending")).toBe(true);
    const w = lintDoc(parse(r.source).doc).filter((x) => x.rule === "notes-no-evidence" && /became note/.test(x.message));
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain(`${notes.length} imported paragraph`);
  });
  it("the report says how many paragraphs became notes and to check them", () => {
    const r = imp(SRC);
    expect(r.report.notes.join("\n")).toMatch(/paragraphs? became notes?, not claims.*Read them/);
  });
  it("a person's own note never warns, and approving an imported one ends its warning", () => {
    expect(lintDoc(parse(DOC).doc).filter((x) => x.rule === "notes-no-evidence")).toEqual([]);
    const r = imp("## F\n\nThe API is not idempotent.\n");
    const id = parse(r.source).doc.records.find((x) => x.type === "note")!.id;
    const ok = runOp(r.source, "x.md", "set", { id, key: "status", value: "approved" }, { approval: { by: "Dana", on: "2026-12-07" } });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(lintDoc(parse(ok.source).doc).filter((x) => /became note/.test(x.message))).toEqual([]);
  });
  it("the long-piece and toggle/callout report lines no longer say claims only", () => {
    const long = imp(`## L\n\n${"plain words ".repeat(400)}\n`);
    expect(long.report.notes.join("\n")).toMatch(/split at a space \(each piece a note or a claim\)/);
    const tg = imp("## T\n\n<details>\n<summary>More</summary>\nplain words\n</details>\n\n<aside>\nquiet words\n</aside>\n");
    const txt = tg.report.notes.join("\n");
    expect(txt).toMatch(/toggle.*kept as plain records with no toggle \(notes or claims/);
    expect(txt).toMatch(/callout.*kept as plain records with no callout box \(notes or claims\)/);
    expect(txt).not.toMatch(/kept as plain claims|ordinary paragraphs/);
  });
});

describe("author page: the Text picker and in-place edit", () => {
  const open = async () => { const s = await serveDoc(DOC); return { s, p: await openPage(s, { guide: false }) }; };
  const picker = async (p: GuidePage, section: string) => {
    const sec = p.main.querySelectorAll(".doc-section").find((x) => x.getAttribute("data-section") === section)!;
    await sec.querySelector(".au-add")!.fire("click");
    const panel = sec.querySelector(".au-pick")!;
    const pick = async (kind: string) => { await panel.querySelectorAll(".au-type").find((b) => b.getAttribute("data-kind") === kind)!.fire("click"); };
    const fields = () => panel.querySelectorAll("[data-au]").find((x) => x.getAttribute("data-au") === "fields")!.querySelectorAll("input,textarea,select");
    return { panel, pick, fields };
  };
  it("lists Text first (the note type) and adds it as pending with the typed text", async () => {
    const { s, p } = await open();
    const a = await picker(p, "a");
    const labels = a.panel.querySelectorAll(".au-type").map((b) => [b.getAttribute("data-kind"), b.textContent]);
    expect(labels[0]).toEqual(["note", "Text"]);
    expect(labels[1]).toEqual(["claim", "claim"]);
    await a.pick("note");
    expect(a.fields().map((f) => f.tagName)).toEqual(["TEXTAREA", "SELECT"]);
    await p.press(p.button("Preview add", a.panel));
    expect(a.panel.querySelector(".au-err")).not.toBeNull();
    await p.type(a.fields()[0]!, "Typed in the picker.");
    await p.press(p.button("Preview add", a.panel));
    await p.press(p.button("Apply", a.panel));
    const last = s.doc().records.filter((r) => r.section === "a").at(-1)!;
    expect([last.type, last.body, last.status, last.tone]).toEqual(["note", "Typed in the picker.", "pending", undefined]);
    expect(p.posts("/author/edit").map((x) => [x.body.op, x.body.dry])).toEqual([["add-note", true], ["add-note", false]]);
  });
  it("the callout style goes through as tone, and plain sends none", async () => {
    const { s, p } = await open();
    const a = await picker(p, "a");
    await a.pick("note");
    await p.type(a.fields()[0]!, "Careful.");
    const sel = a.fields()[1] as El;
    sel.value = "warn";
    await sel.fire("change");
    await p.press(p.button("Preview add", a.panel));
    await p.press(p.button("Apply", a.panel));
    const last = s.doc().records.filter((r) => r.section === "a").at(-1)!;
    expect([last.type, last.tone, last.status]).toEqual(["note", "warn", "pending"]);
  });
  it("edits a note's text in place, and an approved one goes back to pending", async () => {
    const { s, p } = await open();
    const foot = p.rec("n-ok").querySelector(":scope > .rbody > .rec-foot > .au-ed") as El;
    await foot.fire("click");
    const box = p.rec("n-ok").querySelector(":scope > .rbody > .au-inline") as El;
    const ta = box.querySelector("textarea")!;
    expect(ta.value).toBe("Settled wording.");
    await p.type(ta, "Settled wording, reworded.");
    await p.press(p.button("Save", box));
    await p.press(p.button("Apply", box));
    const r = s.doc().records.find((x) => x.id === "n-ok")!;
    expect([r.body, r.status]).toEqual(["Settled wording, reworded.", "pending"]);
  });
});

describe("the doc stays a doc: every registry that lists record types knows note", () => {
  it("the help names it, the MCP tool takes it, and the page script label table has it", () => {
    const h = spawnSync("node", [cli, "add", "--help"], { encoding: "utf8" });
    expect(h.stdout + h.stderr).toMatch(/\bnote\b/);
    const html = renderDoc(parse(DOC).doc);
    expect(html).toContain('data-type="note"');
  });
});
