// doc: refs. refs="doc:other.md#record-id" names a record in another doc. The shape (pure text), the file read (inside
// the root only, no link out, no secret, capped, never a crash), the quoted block on the page, the drift stamp only a
// person's `docto cite-check` writes, and the MCP side: cite_check reports, nothing an agent calls can set the stamp.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { parseDocRef } from "../src/cite-shape.js";
import { DOC_HASH, DOC_ON, DOC_REFS_MAX, lintDocRefs, loadDocRefs } from "../src/cite-doc.js";
import { citeCheckCmd } from "../src/cite-cli.js";
import { setAttr } from "../src/edit.js";
import { createMcpServer } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { docPass } from "../src/pass.js";

const FM = (title: string) => `---\ntitle: ${title}\nsections:\n  - id: a\n    title: A\n---\n\n`;
const OTHER = `${FM("Holds plan")}:::decision{id=d-renew section=a date=2026-12-01 source=meeting status=approved}\nRenew the hold when bank approval starts.\n\nIt costs one extra call.\n:::\n\n:::claim{id=c-hidden section=a visibility=hidden}\nNot for readers.\n:::\n\n:::claim{id=c-pending section=a status=pending}\nStill being checked.\n:::\n`;
const main = (refs: string, more = "") => `${FM("Checkout")}:::claim{id=c1 section=a refs="${refs}" status=approved approved_by=Blake approved_on=2026-12-01${more}}\nWe follow the holds decision.\n:::\n`;

let work: string;
beforeEach(() => {
  work = realpathSync(mkdtempSync(join(tmpdir(), "docto-docref-")));
  writeFileSync(join(work, "other.md"), OTHER);
});
afterEach(() => rmSync(work, { recursive: true, force: true }));

const put = (refs: string, more = "") => { const f = join(work, "main.md"); writeFileSync(f, main(refs, more)); return f; };
const load = (f: string, opts?: Parameters<typeof loadDocRefs>[2]) => {
  const { doc, errors } = parseDoc(readFileSync(f, "utf8"), f);
  expect(errors).toEqual([]);
  return { doc, loads: loadDocRefs(doc, f, opts) };
};
const one = (f: string, opts?: Parameters<typeof loadDocRefs>[2]) => { const { loads } = load(f, opts); return (loads.get("c1") ?? [])[0]!; };

describe("doc ref: the shape", () => {
  it("reads path#id", () => {
    expect(parseDocRef("other.md#d-renew")).toEqual({ ok: true, path: "other.md", id: "d-renew" });
    expect(parseDocRef("plans/q3/holds.md#c_1")).toEqual({ ok: true, path: "plans/q3/holds.md", id: "c_1" });
    expect(parseDocRef("../a/plan.md#x")).toEqual({ ok: true, path: "../a/plan.md", id: "x" });
  });
  it("refuses what is not a plain relative markdown path and a record id", () => {
    const bad = ["", "other.md", "other.md#", "#d1", "other.md#1bad", "other.md#a b", "other.md#a#b", "other.txt#d1", "/etc/other.md#d1", "~/other.md#d1", "C:/x/other.md#d1", "a\\other.md#d1", "https://x.dev/other.md#d1", "file:other.md#d1", "a//other.md#d1", "./other.md#d1", "a/./other.md#d1", "a/../other.md#d1", "../../../../../other.md#d1", ".git/other.md#d1", "a/.hidden.md#d1", ".ssh/x.md#d1", "credentials.md#d1", "a/secrets.yml/x.md#d1", "a b.md#d1", "a%2e%2e/x.md#d1", "a\u202eb.md#d1", "a\u0000.md#d1", `${"a".repeat(300)}.md#d1`];
    for (const b of bad) expect(parseDocRef(b), JSON.stringify(b)).toMatchObject({ ok: false });
  });
  it("is quick on a very long token", () => {
    for (const ch of ["\n", "\r", "\r\n", "\u2028", "\u2029", " ", "\t", "/", ".", "#"]) {
      const t0 = Date.now();
      expect(parseDocRef(`a${ch.repeat(80_000)}.md#d1`).ok).toBe(false);
      expect(parseDoc(main(`doc:other.md#d1${ch.repeat(80_000)}`), "x.md")).toBeTruthy();
      expect(Date.now() - t0).toBeLessThan(2000);
    }
  });
  it("the parser checks the decoded value", () => {
    const ok = parseDoc(main("doc:other.md#d-renew github:o/r#1"), "x.md");
    expect(ok.errors).toEqual([]);
    expect(ok.doc.records[0]?.refs?.[0]).toMatchObject({ kind: "doc", path: "other.md", id: "d-renew", target: "other.md#d-renew" });
    for (const bad of ["doc:a/&#46;&#46;/b.md#x", "doc:&#47;etc/b.md#x", "doc:b.md", "doc:b.md#&#49;x"]) expect(parseDoc(main(bad), "x.md").errors.length, bad).toBeGreaterThan(0);
  });
  it("a record holds at most 4 doc refs", () => {
    const five = [1, 2, 3, 4, 5].map((n) => `doc:o${n}.md#d1`).join(" ");
    expect(parseDoc(main(five), "x.md").errors.map((e) => e.message).join(" ")).toMatch(/at most 4/);
  });
});

describe("doc ref: reading the other doc", () => {
  it("gives the record's text, its title and the doc's title", () => {
    const l = one(put("doc:other.md#d-renew"));
    expect(l).toMatchObject({ status: "unstamped", path: "other.md", id: "d-renew", docTitle: "Holds plan", type: "decision", review: "approved" });
    expect(l.text).toBe("Renew the hold when bank approval starts.\n\nIt costs one extra call.");
  });
  it("says when the source record is not reviewed", () => {
    expect(one(put("doc:other.md#c-pending")).review).toBe("pending");
  });
  it("a missing file, a missing id and a hidden record are missing, never a throw", () => {
    expect(one(put("doc:gone.md#d1"))).toMatchObject({ status: "missing" });
    expect(one(put("doc:other.md#nope"))).toMatchObject({ status: "missing" });
    const h = one(put("doc:other.md#c-hidden"));
    expect(h.status).toBe("missing");
    expect(h.text).toBeUndefined();
  });
  it("a doc that does not parse is missing", () => {
    writeFileSync(join(work, "broken.md"), `${FM("B")}:::claim{id=x section=nope}\nx\n:::\n`);
    expect(one(put("doc:broken.md#x")).status).toBe("missing");
  });
  it("the doc itself is not a source", () => {
    expect(one(put("doc:main.md#c1")).status).toBe("missing");
  });
  it("never leaves the doc's folder: .., a linked file, a linked folder", () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "docto-out-")));
    try {
      writeFileSync(join(outside, "secret.md"), OTHER);
      mkdirSync(join(work, "sub"));
      writeFileSync(join(work, "sub", "main.md"), main("doc:../other.md#d-renew"));
      // .. out of the doc's own folder: refused with the default root, read when the caller roots the library above it.
      expect(one(join(work, "sub", "main.md")).status).toBe("missing");
      expect(one(join(work, "sub", "main.md"), { root: work }).status).toBe("unstamped");
      symlinkSync(join(outside, "secret.md"), join(work, "link.md"));
      expect(one(put("doc:link.md#d-renew")).status).toBe("missing");
      symlinkSync(outside, join(work, "dir"));
      expect(one(put("doc:dir/secret.md#d-renew")).status).toBe("missing");
      // A link that stays inside is still a link: not followed.
      symlinkSync(join(work, "other.md"), join(work, "inner.md"));
      expect(one(put("doc:inner.md#d-renew")).status).toBe("missing");
    } finally { rmSync(outside, { recursive: true, force: true }); }
  });
  it("refuses a file with a second name (hard link)", () => {
    linkSync(join(work, "other.md"), join(work, "twin.md"));
    expect(one(put("doc:twin.md#d-renew")).status).toBe("missing");
    expect(one(put("doc:other.md#d-renew")).status).toBe("missing");
  });
  it("a pipe does not hang the read", () => {
    const made = spawnSync("mkfifo", [join(work, "pipe.md")]);
    if (made.status !== 0) return;
    const t0 = Date.now();
    expect(one(put("doc:pipe.md#d1")).status).toBe("missing");
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("refuses a file over the size cap and a file that is not text", () => {
    writeFileSync(join(work, "big.md"), `${OTHER}${"x".repeat(2_000_001)}`);
    expect(one(put("doc:big.md#d-renew")).status).toBe("missing");
    writeFileSync(join(work, "bin.md"), Buffer.from([0x23, 0x00, 0x01, 0xff, 0xfe]));
    expect(one(put("doc:bin.md#d1")).status).toBe("missing");
  });
  it("refuses a root that is the home folder or holds secrets above it", () => {
    const home = process.env.HOME;
    try {
      process.env.HOME = work;
      expect(one(put("doc:other.md#d-renew")).status).toBe("missing");
    } finally { process.env.HOME = home; }
    mkdirSync(join(work, ".ssh", "docs"), { recursive: true });
    writeFileSync(join(work, ".ssh", "docs", "other.md"), OTHER);
    writeFileSync(join(work, ".ssh", "docs", "main.md"), main("doc:other.md#d-renew"));
    expect(one(join(work, ".ssh", "docs", "main.md")).status).toBe("missing");
  });
  it("no reason ever holds an absolute path", () => {
    mkdirSync(join(work, "sub"));
    writeFileSync(join(work, "sub", "main.md"), main("doc:../other.md#d-renew doc:gone.md#x doc:../../x.md#y"));
    const { loads } = load(join(work, "sub", "main.md"));
    for (const l of loads.get("c1") ?? []) expect(`${l.why ?? ""}`).not.toContain(work);
  });
  it("reads at most DOC_REFS_MAX refs in one doc", () => {
    const recs = Array.from({ length: DOC_REFS_MAX + 3 }, (_, i) => `:::claim{id=k${i} section=a refs="doc:other.md#d-renew"}\nx\n:::\n`).join("\n");
    const f = join(work, "many.md");
    writeFileSync(f, `${FM("Many")}${recs}`);
    const { doc, loads } = load(f);
    const all = doc.records.flatMap((r) => loads.get(r.id) ?? []);
    expect(all.filter((l) => l.status === "unstamped")).toHaveLength(DOC_REFS_MAX);
    expect(all.filter((l) => l.status === "missing")).toHaveLength(3);
  });
});

describe("doc ref: the page", () => {
  const page = (f: string) => docPass(readFileSync(f, "utf8"), f, { today: "2026-12-10" });
  it("shows the record's text as a quoted block with a chip naming the other doc", () => {
    const p = page(put("doc:other.md#d-renew"));
    expect(p.errors).toEqual([]);
    expect(p.html).toMatch(/<blockquote class="xq-text">[\s\S]*Renew the hold when bank approval starts\.[\s\S]*It costs one extra call\.[\s\S]*<\/blockquote>/);
    expect(p.html).toMatch(/class="xq-doc"[^>]*>Holds plan</);
    expect(p.html).not.toContain("Changed in source");
    expect(p.warnings.filter((w) => w.rule.startsWith("doc-ref"))).toEqual([]);
  });
  it("text from the other doc is escaped and its links are not live", () => {
    writeFileSync(join(work, "x.md"), `${FM("<img src=x onerror=1>")}:::claim{id=x1 section=a}\n<script>alert(1)</script> and [go](#c1) and [out](https://example.com/a)\n:::\n`);
    const p = page(put("doc:x.md#x1"));
    const block = /<figure class="xq[\s\S]*?<\/figure>/.exec(p.html ?? "")?.[0] ?? "";
    expect(block).not.toBe("");
    expect(block).not.toContain("<script>");
    expect(block).not.toContain("<img");
    expect(block).not.toMatch(/href="#c1"/);
  });
  it("a missing record is a warning chip, and check says doc-ref-missing", () => {
    const p = page(put("doc:gone.md#d1"));
    expect(p.html).toMatch(/class="xq xq-missing"/);
    expect(p.warnings.map((w) => w.rule)).toContain("doc-ref-missing");
    expect(p.warnings.find((w) => w.rule === "doc-ref-missing")?.message).not.toContain(work);
  });
});

describe("doc ref: drift", () => {
  const run = (f: string, ...flags: string[]) => { let out = ""; let err = ""; const code = citeCheckCmd([f, ...flags], (s) => { out += s; }, (s) => { err += s; }); return { code, out, err }; };
  const rec = (f: string) => parseDoc(readFileSync(f, "utf8"), f).doc.records[0]!;
  it("a person's cite-check stamps doc-hash and doc-on, and the approval stays", () => {
    const f = put("doc:other.md#d-renew");
    const r = run(f);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/recorded\s+c1\s+doc:other\.md#d-renew/);
    const c = rec(f);
    expect(c.extra[DOC_HASH]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{16}-[0-9a-f]{8}$/);
    expect(c.extra[DOC_ON]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(c.status).toBe("approved");
    expect(c.extra.approved_by).toBe("Blake");
    expect(one(f).status).toBe("ok");
    const before = readFileSync(f, "utf8");
    expect(run(f).out).toMatch(/ok\s+c1/);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("--dry-run writes nothing", () => {
    const f = put("doc:other.md#d-renew");
    const before = readFileSync(f, "utf8");
    run(f, "--dry-run");
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("a change in the source is drift: the page flags it and check warns", () => {
    const f = put("doc:other.md#d-renew");
    run(f);
    writeFileSync(join(work, "other.md"), OTHER.replace("one extra call", "two extra calls"));
    expect(one(f).status).toBe("drifted");
    const p = docPass(readFileSync(f, "utf8"), f, { today: "2026-12-10" });
    expect(p.html).toContain("Changed in source");
    expect(p.html).toContain("two extra calls");
    expect(p.warnings.map((w) => w.rule)).toContain("doc-ref-drift");
    const r = run(f);
    expect(r.out).toMatch(/drifted\s+c1/);
    expect(r.code).toBe(0);
    expect(run(f, "--strict").code).toBe(1);
    // The stamp is not replaced behind the person's back.
    expect(one(f).status).toBe("drifted");
  });
  it("whitespace at line ends and CRLF are not a change", () => {
    const f = put("doc:other.md#d-renew");
    run(f);
    writeFileSync(join(work, "other.md"), OTHER.replace("starts.\n", "starts.  \r\n"));
    expect(one(f).status).toBe("ok");
  });
  it("a stamp is for one ref: pointing the record elsewhere starts again", () => {
    const f = put("doc:other.md#d-renew");
    run(f);
    const stamped = readFileSync(f, "utf8");
    writeFileSync(f, stamped.replace("other.md#d-renew", "other.md#c-pending"));
    expect(one(f).status).toBe("unstamped");
  });
  it("a missing record fails the run and is not stamped", () => {
    const f = put("doc:gone.md#d1");
    const r = run(f);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/missing\s+c1/);
    expect(rec(f).extra[DOC_HASH]).toBeUndefined();
  });
  it("a made-up stamp is not ok", () => {
    for (const fake of ["deadbeef", "00000000-0000000000000000-00000000", "x"]) expect(one(put("doc:other.md#d-renew", ` doc-hash="${fake}" doc-on=2026-12-01`)).status, fake).not.toBe("ok");
  });
  it("lintDocRefs names the record", () => {
    const f = put("doc:gone.md#d1");
    const { doc, loads } = load(f);
    expect(lintDocRefs(doc, loads)[0]).toMatchObject({ rule: "doc-ref-missing", line: doc.records[0]!.line });
  });
});

describe("doc refs and approval", () => {
  const FILE = "/tmp/main.md";
  it("adding or changing a doc: ref takes the approval back; a plain link ref does not", () => {
    const src = main("ticket:linear:ENG-1@https://linear.app/x/issue/ENG-1");
    const link = setAttr(src, FILE, { id: "c1", key: "refs", value: "ticket:linear:ENG-2@https://linear.app/x/issue/ENG-2" });
    expect(link.ok && parseDoc(link.source, FILE).doc.records[0]?.status).toBe("approved");
    const quote = setAttr(src, FILE, { id: "c1", key: "refs", value: "doc:other.md#d-renew" });
    expect(quote.ok && parseDoc(quote.source, FILE).doc.records[0]?.status).toBe("pending");
    const moved = setAttr(main("doc:other.md#d-renew"), FILE, { id: "c1", key: "refs", value: "doc:other.md#c-pending" });
    expect(moved.ok && parseDoc(moved.source, FILE).doc.records[0]?.status).toBe("pending");
  });
});

describe("doc ref: agents cannot stamp", () => {
  it("set refuses doc-hash and doc-on", () => {
    const src = main("doc:other.md#d-renew");
    for (const key of [DOC_HASH, DOC_ON]) expect(setAttr(src, join(work, "main.md"), { id: "c1", key, value: "2026-12-10" }).ok, key).toBe(false);
  });

  let client: Client;
  async function connect() {
    const server = createMcpServer(work, { approvedBy: () => "Dana", now: () => "2026-12-10" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
  }
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    let json: any = null;
    try { json = JSON.parse(r.content[0]?.text ?? ""); } catch { /* sdk message */ }
    return { isError: r.isError === true, json, text: r.content[0]?.text ?? "" };
  };
  it("MCP cite_check reports doc refs and writes nothing", async () => {
    const f = put("doc:other.md#d-renew doc:gone.md#x");
    const before = readFileSync(f, "utf8");
    await connect();
    const a = await call("cite_check", { path: "main.md" });
    expect(a.isError).toBe(false);
    expect(a.json.doc_refs).toEqual([expect.objectContaining({ id: "c1", ref: "doc:other.md#d-renew", status: "unstamped" }), expect.objectContaining({ id: "c1", ref: "doc:gone.md#x", status: "missing" })]);
    expect(a.text).not.toContain(work);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("MCP set_record and batch_edit cannot write a stamp", async () => {
    const f = put("doc:other.md#d-renew");
    const before = readFileSync(f, "utf8");
    await connect();
    const base = (await call("read_doc", { path: "main.md" })).json.base as string;
    expect(base).toBeTruthy();
    for (const key of [DOC_HASH, DOC_ON]) {
      const a = await call("set_record", { path: "main.md", id: "c1", key, value: "2026-12-10", base });
      expect(a.isError, key).toBe(true);
      expect(a.text, key).toMatch(/no such field/);
      const b = await call("batch_edit", { path: "main.md", ops: [{ op: "set", args: { id: "c1", key, value: "2026-12-10" } }], base });
      expect(b.isError, key).toBe(true);
      expect(b.text, key).toMatch(/no such field/);
    }
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("an MCP edit of a stamped record leaves the stamp as it was, and the agent is not shown it", async () => {
    const f = put("doc:other.md#d-renew");
    citeCheckCmd([f], () => {}, () => {});
    const stamp = parseDoc(readFileSync(f, "utf8"), f).doc.records[0]!.extra[DOC_HASH];
    expect(stamp).toBeTruthy();
    await connect();
    const read = await call("read_doc", { path: "main.md" });
    expect(read.text).not.toContain(stamp);
    const r = await call("set_record", { path: "main.md", id: "c1", key: "refs-checked", value: "2026-12-10", base: read.json.base });
    expect(r.text).toMatch(/"written": true/);
    expect(r.text).not.toContain(stamp);
    const after = parseDoc(readFileSync(f, "utf8"), f).doc.records[0]!;
    expect(after.extra[DOC_HASH]).toBe(stamp);
    expect(after.status).toBe("approved");
  });
});
