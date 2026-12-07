// Critic round 1 on the research skill: speed, special files, plain sources left alone, secrets that must not be
// citable or crackable, duplicate attributes, and messages that say nothing about the machine.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { parseCitation } from "../src/cite-shape.js";
import { citeCheckCmd } from "../src/cite-cli.js";
import { createMcpServer } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
let work: string;
beforeEach(() => { work = realpathSync(mkdtempSync(join(tmpdir(), "docto-citefix-"))); });
afterEach(() => { rmSync(work, { recursive: true, force: true }); });

const head = (repos: string) => `---\ntitle: T\n${repos}sections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=pending}\nHolds.\n:::\n\n`;
const ev = (id: string, src: string, extra = "") => `:::evidence{id=${id} for=c1 section=s status=pending src="${src}"${extra}}\nwhy ${id}\n:::\n\n`;
const run = (f: string, extra: string[] = []) => { let o = ""; const code = citeCheckCmd([f, ...extra], (s) => (o += s), (s) => (o += `ERR ${s}`)); return { code, o }; };

describe("1. cite-check on many citations", () => {
  function bigDoc(n: number): string {
    mkdirSync(join(work, "r"), { recursive: true });
    writeFileSync(join(work, "r", "a.ts"), Array.from({ length: 3000 }, (_, i) => `line ${i}`).join("\n"));
    const f = join(work, `d${n}.md`);
    writeFileSync(f, head("repos:\n  r: ./r\n") + Array.from({ length: n }, (_, i) => ev(`e${i}`, `r:a.ts#L${i + 1}`)).join(""));
    return f;
  }
  const time = (f: string) => { const t = Date.now(); const r = run(f); expect(r.code).toBe(0); expect(r.o).toMatch(/\d+ recorded/); return Date.now() - t; };
  it("records 500 citations well under two seconds", () => { expect(time(bigDoc(500))).toBeLessThan(2000); });
  it("scales no worse than linearly (125 vs 250)", () => {
    time(bigDoc(20));
    const a = Math.max(time(bigDoc(125)), 20);
    const b = time(bigDoc(250));
    expect(b / a).toBeLessThan(3.5);
  });
  it("keeps every record's status and writes both attributes on each", () => {
    const f = bigDoc(30);
    run(f);
    const s = readFileSync(f, "utf8");
    expect(s.match(/cite_hash=/g)).toHaveLength(30);
    expect(s.match(/cite_on=/g)).toHaveLength(30);
    expect(s.match(/status=pending/g)).toHaveLength(31);
    expect(run(f, ["--strict"]).code).toBe(0);
  });
});

describe("2. special files", () => {
  it("refuses a fifo without hanging", () => {
    mkdirSync(join(work, "f"));
    execFileSync("mkfifo", [join(work, "f", "p.ts")]);
    const f = join(work, "d.md");
    writeFileSync(f, head("repos:\n  r: ./f\n") + ev("e1", "r:p.ts#L1"));
    const r = spawnSync("node", [cli, "cite-check", f], { timeout: 8000, encoding: "utf8" });
    expect(r.error).toBeUndefined();
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/refused/);
  });
});

describe("3. plain sources stay plain", () => {
  it("is plain unless #L is followed by a digit", () => {
    for (const s of ["docs/guide.md#Limits", "PLAN.md#Lenses", "Notion:Roadmap.md", "note:v1.2", "reap:src/a.ts", "github.com/o/r/blob/main/a.ts#L10", "github.com/o/r/blob/main/a.ts#L10-L20", "example.com/tree/x/y.ts#L3", "a:b.c/d#Lx"]) expect([s, parseCitation(s).kind]).toEqual([s, "plain"]);
  });
  it("still reads a real citation and a broken one that has #L<digit>", () => {
    expect(parseCitation("Notion:Roadmap.md#L3").kind).toBe("cite");
    expect(parseCitation("reap:src/a.ts#L3x").kind).toBe("bad");
    expect(parseCitation("reap:../a.ts#L3").kind).toBe("bad");
  });
  it("does not warn, and cite-check ignores them", () => {
    const d = parseDoc(head("") + ev("e1", "docs/guide.md#Limits") + ev("e2", "Notion:Roadmap.md") + ev("e3", "github.com/o/r/blob/main/a.ts#L10"), "x.md").doc;
    expect(lintDoc(d).filter((w) => /^cite-/.test(w.rule))).toEqual([]);
    const f = join(work, "d.md");
    writeFileSync(f, head("") + ev("e1", "docs/guide.md#Limits") + ev("e2", "note:v1.2"));
    expect(run(f, ["--strict"]).code).toBe(0);
  });
});

describe("4. secrets are not citable or crackable", () => {
  const w = (repos: string, srcs: string[]) => { const f = join(work, "d.md"); writeFileSync(f, head(repos) + srcs.map((s, i) => ev(`e${i + 1}`, s)).join("")); return f; };
  it("refuses a repo that is a .git folder, and secrets inside a repo, by any segment of the real path", () => {
    mkdirSync(join(work, "r", ".ssh"), { recursive: true });
    mkdirSync(join(work, "r", "keys"), { recursive: true });
    mkdirSync(join(work, "r", ".git", "logs"), { recursive: true });
    writeFileSync(join(work, "r", ".ssh", "known_hosts"), "host key\n");
    writeFileSync(join(work, "r", ".ssh", "config"), "Host x\n");
    writeFileSync(join(work, "r", "keys", "id_ed25519"), "k\n");
    writeFileSync(join(work, "r", "server.pem"), "k\n");
    writeFileSync(join(work, "r", ".npmrc"), "t\n");
    writeFileSync(join(work, "r", ".git", "logs", "HEAD"), "x\n");
    writeFileSync(join(work, "r", "ok.ts"), "fine\n");
    symlinkSync(join(work, "r", ".ssh"), join(work, "r", "innocent"));
    const f = w("repos:\n  r: ./r\n  g: ./r/.git\n", ["g:logs/HEAD#L1", "r:.ssh/known_hosts#L1", "r:keys/id_ed25519#L1", "r:server.pem#L1", "r:.npmrc#L1", "r:innocent/config#L1", "r:ok.ts#L1"]);
    const { o } = run(f);
    const lines = o.split("\n").filter((l) => /^\w[\w-]+\s+e\d/.test(l)).map((l) => l.split(/\s+/).slice(0, 2).join(" "));
    expect(lines.map((l) => l.split(" ")[0])).toEqual(["refused", "bad", "bad", "bad", "bad", "refused", "recorded"]);
  });
  it("stores a salted hash: the same lines in two docs do not hash alike, and the salt is not guessable from the text", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "password=hunter2\n");
    const one = w("repos:\n  r: ./r\n", ["r:a.ts#L1"]);
    run(one);
    const a = /cite_hash=(\S+)/.exec(readFileSync(one, "utf8"))?.[1];
    writeFileSync(one, head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1"));
    run(one);
    const b = /cite_hash=(\S+)/.exec(readFileSync(one, "utf8"))?.[1];
    expect(a).toBeDefined();
    expect(a).not.toEqual(b);
    expect(run(one, ["--strict"]).code).toBe(0);
  });
  it("says only 'out of range', with no line count", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "one\ntwo\nthree\n");
    const f = w("repos:\n  r: ./r\n", ["r:a.ts#L40"]);
    const { o, code } = run(f);
    expect(code).toBe(1);
    expect(o).toMatch(/out of range/);
    expect(o).not.toMatch(/\b3 lines|has 3|line count/);
  });
  it("cli: a front matter repo outside the doc's folder needs --repos", () => {
    mkdirSync(join(work, "docs"));
    mkdirSync(join(work, "code"));
    writeFileSync(join(work, "code", "a.ts"), "x\n");
    const f = join(work, "docs", "d.md");
    writeFileSync(f, head("repos:\n  r: ../code\n") + ev("e1", "r:a.ts#L1"));
    const before = readFileSync(f, "utf8");
    const no = run(f);
    expect(no.code).toBe(1);
    expect(no.o).toMatch(/--repos r=/);
    expect(readFileSync(f, "utf8")).toBe(before);
    const yes = run(f, ["--repos", `r=${join(work, "code")}`]);
    expect(yes.code).toBe(0);
    expect(yes.o).toMatch(/recorded/);
  });
  it("cli: a repo that is the home folder in the map is refused", () => {
    const f = join(work, "d.md");
    writeFileSync(f, head(`repos:\n  hm: ${process.env.HOME}\n`) + ev("e1", "hm:.gitconfig#L1"));
    const before = readFileSync(f, "utf8");
    run(f);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
});

describe("5. duplicate attributes", () => {
  it("is a parse error naming the key and the line", () => {
    const d = parseDoc(head("") + ev("e1", "a.ts#L1", " cite_hash=aaaaaaaaaaaaaaaa-aaaaaaaa cite_hash=bbbbbbbbbbbbbbbb-bbbbbbbb"), "x.md");
    expect(d.errors.map((e) => e.message).join("|")).toMatch(/cite_hash.*more than once|more than once.*cite_hash/);
    const s = parseDoc(":::claim{id=c1 section=s status=approved status=pending}\nx\n:::\n", "x.md");
    expect(s.errors.length).toBeGreaterThan(0);
  });
  it("is fine when a value merely contains the word", () => {
    const d = parseDoc(head("") + ev("e1", "see status=x and status=y words"), "x.md");
    expect(d.errors).toEqual([]);
  });
  it("cite-check refuses a doc with a duplicate and records nothing", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "x\n");
    const f = join(work, "d.md");
    const text = head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1", " cite_hash=aaaaaaaaaaaaaaaa-aaaaaaaa cite_hash=bbbbbbbbbbbbbbbb-bbbbbbbb");
    writeFileSync(f, text);
    expect(run(f).code).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(text);
  });
});

describe("7. confined messages say nothing about the machine", () => {
  it("gives the same answer for a missing repo folder, an outside one and a file", async () => {
    const served = join(work, "served");
    mkdirSync(served);
    mkdirSync(join(work, "elsewhere"));
    writeFileSync(join(work, "afile"), "x\n");
    writeFileSync(join(served, "d.md"), head(`repos:\n  gone: ${work}/nope-xyz\n  out: ${work}/elsewhere\n  file: ${work}/afile\n`) + ev("e1", "gone:a.ts#L1") + ev("e2", "out:a.ts#L1") + ev("e3", "file:a.ts#L1"));
    const server = createMcpServer(served, {});
    const client = new Client({ name: "t", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const r = (await client.callTool({ name: "cite_check", arguments: { path: "d.md" } })) as { content: { text: string }[] };
    const j = JSON.parse(r.content[0]?.text ?? "{}");
    const shape = j.citations.map((c: { status: string; detail: string }) => `${c.status}|${c.detail}`);
    expect(new Set(shape).size).toBe(1);
    expect(JSON.stringify(j)).not.toContain(work);
  });
  it("does not echo an operating system error for a missing cited file", async () => {
    const served = join(work, "served");
    mkdirSync(join(served, "r"), { recursive: true });
    writeFileSync(join(served, "r", "a.ts"), "x\n");
    mkdirSync(join(served, "r", "dir"));
    writeFileSync(join(served, "d.md"), head("repos:\n  r: ./r\n") + ev("e1", "r:nope.ts#L1") + ev("e2", "r:dir#L1") + ev("e3", "r:a.ts#L9"));
    const server = createMcpServer(served, {});
    const client = new Client({ name: "t", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const j = JSON.parse(((await client.callTool({ name: "cite_check", arguments: { path: "d.md" } })) as { content: { text: string }[] }).content[0]?.text ?? "{}");
    const d = j.citations.map((c: { detail: string }) => c.detail);
    expect(new Set(d).size).toBe(1);
    expect(JSON.stringify(j)).not.toMatch(/ENOENT|EISDIR|EACCES/);
  });
});

describe("8. absolute repos paths", () => {
  it("lint warns local-path-in-repos", () => {
    const d = parseDoc(head("repos:\n  a: /Users/me/code\n  b: ../ok\n  c: ~/x\n"), "x.md").doc;
    const w = lintDoc(d).filter((x) => x.rule === "local-path-in-repos");
    expect(w).toHaveLength(2);
    expect(w[0]?.message).toMatch(/\ba\b/);
  });
});
