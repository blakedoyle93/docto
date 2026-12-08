// Critic round 2 on the research skill: honest wording about the checksum, MCP never shows cite_*, valid attribute
// quoting, clean error text, secret folders above a repo, narrow id_ rule, old baselines, a racing edit, line endings.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { citeCheckCmd } from "../src/cite-cli.js";
import { deniedSegment } from "../src/cite-shape.js";
import { createMcpServer } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { docPass } from "../src/pass.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
let work: string;
beforeEach(() => { work = realpathSync(mkdtempSync(join(tmpdir(), "docto-citefix2-"))); });
afterEach(() => { rmSync(work, { recursive: true, force: true }); });
const head = (repos: string) => `---\ntitle: T\n${repos}sections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=pending}\nHolds.\n:::\n\n`;
const ev = (id: string, src: string, extra = "") => `:::evidence{id=${id} for=c1 section=s status=pending src="${src}"${extra}}\nwhy ${id}\n:::\n\n`;
const run = (f: string, extra: string[] = [], hook?: () => void) => { let o = ""; const code = citeCheckCmd([f, ...extra], (s) => (o += s), (s) => (o += `ERR ${s}`), hook ? { beforeWrite: hook } : undefined); return { code, o }; };
const sha = (t: string) => createHash("sha1").update(t).digest("hex");
async function connect(dir: string, opts: Record<string, unknown> = {}) {
  const server = createMcpServer(dir, opts);
  const client = new Client({ name: "t", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return async (name: string, args: Record<string, unknown>) => (((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0]?.text ?? "");
}
function recordedDoc(): { f: string; dir: string } {
  mkdirSync(join(work, "r"));
  writeFileSync(join(work, "r", "a.ts"), "one\ntwo\nthree\n");
  const f = join(work, "d.md");
  writeFileSync(f, head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1-L2"));
  run(f);
  expect(readFileSync(f, "utf8")).toMatch(/cite_hash=/);
  return { f, dir: work };
}

describe("1. the stored value is a drift checksum, and nobody else sees it", () => {
  it("says nothing in the docs or the code about it being uncrackable", () => {
    for (const p of ["README.md", "docs/guide/citations.md", "docs/guide/mcp.md", "docs/PLAN.md", "skills/doctopus-research/SKILL.md", "skills/doctopus/SKILL.md", "src/cite.ts", "src/cite-cli.ts"]) {
      const t = readFileSync(join(root, p), "utf8");
      expect([p, /low-entropy|cannot be guessed|cannot guess|so a .{0,40}cannot/i.test(t)]).toEqual([p, false]);
    }
  });
  it("never puts cite_hash or cite_on in any MCP answer", async () => {
    const { f } = recordedDoc();
    writeFileSync(f, readFileSync(f, "utf8") + ev("e2", "r:a.ts#L3"));
    const real = readFileSync(f, "utf8");
    const call = await connect(work);
    const rd = JSON.parse(await call("read_doc", { path: "d.md" }));
    expect(rd.source).not.toMatch(/cite_hash|cite_on/);
    expect(rd.base).toBe(sha(real));
    expect(await call("outline", { path: "d.md" })).not.toMatch(/cite_hash|cite_on/);
    expect(await call("check", { path: "d.md" })).not.toMatch(/cite_hash|cite_on/);
    const cc = JSON.parse(await call("cite_check", { path: "d.md" }));
    expect(JSON.stringify(cc.citations)).not.toMatch(/cite_hash|cite_on|[0-9a-f]{16}|\d{4}-\d{2}-\d{2}/);
    const dry = await call("dry_run_diff", { path: "d.md", op: "add", args: { type: "claim", section: "s", text: "More." }, base: rd.base });
    expect(dry).not.toMatch(/cite_hash|cite_on/);
    const wr = await call("add_record", { path: "d.md", type: "claim", args: { section: "s", text: "Another." }, base: rd.base });
    expect(wr).not.toMatch(/cite_hash|cite_on/);
    const set = JSON.parse(await call("read_doc", { path: "d.md" }));
    const s2 = await call("set_record", { path: "d.md", id: "e1", key: "caption", value: "A caption", base: set.base });
    expect(s2).not.toMatch(/cite_hash|cite_on/);
    expect(readFileSync(f, "utf8")).toMatch(/cite_hash=/);
  });
  it("keeps them out of the built page and the shared folder", () => {
    const { f } = recordedDoc();
    const pass = docPass(readFileSync(f, "utf8"), f);
    expect(pass.html).not.toMatch(/cite_hash|cite_on/);
    const outDir = join(work, "shared");
    const r = spawnSync("node", [cli, "share", f, "--out", outDir], { encoding: "utf8" });
    const g = spawnSync("grep", ["-rlE", "cite_hash|cite_on", outDir], { encoding: "utf8" });
    expect([r.status === 0 || r.status === 1, g.stdout]).toEqual([true, ""]);
  });
});

describe("2. attribute quoting the markdown reader accepts", () => {
  const ok = (text: string) => parseDoc(text, "x.md").errors.map((e) => e.message);
  it("accepts single quotes, labels with braces and repeated class", () => {
    expect(ok(head("") + ev("e1", "x.ts#L1").replace('src="x.ts#L1"', "src='see id=7 for details'"))).toEqual([]);
    expect(ok(":::claim{id=c1 section=s title='a b=1 b=2'}\nx\n:::\n")).toEqual([]);
    expect(ok(":::claim[note {k=1 k=2}]{id=c1 section=s}\nx\n:::\n")).toEqual([]);
    expect(ok(":::claim{id=c1 section=s class=a class=b}\nx\n:::\n")).toEqual([]);
  });
  it("still refuses a parser-read key twice, with clean text", () => {
    for (const k of ["status=approved status=pending", "section=a section=b", "cite_hash=aaaaaaaa-aaaaaaaaaaaaaaaa-aaaaaaaa cite_hash=bbbbbbbb-bbbbbbbbbbbbbbbb-bbbbbbbb", "approved_by=A approved_by=B"]) {
      expect([k, ok(`:::claim{id=c1 section=s ${k}}\nx\n:::\n`).length > 0]).toEqual([k, true]);
    }
  });
  it("cite-check records on a record whose label holds braces, and on one with single quotes", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "one\ntwo\n");
    const f = join(work, "d.md");
    writeFileSync(f, head("repos:\n  r: ./r\n") + `:::evidence[note {k=1 k=2}]{id=e1 for=c1 section=s status=pending src='r:a.ts#L1' caption='x y=1'}\nwhy\n:::\n`);
    const r = run(f, ["--strict"]);
    expect(r.o).toMatch(/recorded\s+e1/);
    const after = readFileSync(f, "utf8");
    expect(after).toContain("[note {k=1 k=2}]");
    expect(after).toMatch(/caption='x y=1' cite_hash=[0-9a-f-]+ cite_on=/);
    expect(parseDoc(after, f).errors).toEqual([]);
    expect(run(f, ["--strict"]).code).toBe(0);
  });
  it("an imported doc with such text parses", () => {
    const md = join(work, "in.md");
    writeFileSync(md, "# Spec\n\n- the {k=1 k=2} setting, and b=1 b=2, and src='a id=1 id=2'\n- :::evidence{id=x id=y}\n\n> they said {status=approved status=pending}\n");
    const out = join(work, "out.md");
    const r = spawnSync("node", [cli, "import", md, "--out", out], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(parseDoc(readFileSync(out, "utf8"), out).errors).toEqual([]);
  });
});

describe("3. messages that echo a doc value carry no control characters", () => {
  it("docto check prints no escape sequence for a hostile record type, id or key", () => {
    const f = join(work, "d.md");
    writeFileSync(f, `---\ntitle: T\n---\n\n:::\u001b]0;pwned\u0007thing{id=e1 section=s}\nx\n:::\n\n:::claim{id=c\u001b[31m2 section=s status=approved status=pending}\nx\n:::\n`);
    const r = spawnSync("node", [cli, "check", f], { encoding: "utf8" });
    const all = r.stdout + r.stderr;
    expect(all.length).toBeGreaterThan(0);
    // eslint-disable-next-line no-control-regex
    expect(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(all)).toBe(false);
  });
});

describe("4. secret folders above the repo, a narrower id_ rule", () => {
  const w = (repos: string, srcs: string[]) => { const f = join(work, "d.md"); writeFileSync(f, head(repos) + srcs.map((s, i) => ev(`e${i + 1}`, s)).join("")); return f; };
  it("refuses a repo mapped below .git, .aws or .config inside the doc's folder", () => {
    for (const d of ["r/.git/logs", ".aws/sso", ".config/gcloud", ".terraform.d/plugins"]) mkdirSync(join(work, d), { recursive: true });
    for (const d of ["r/.git/logs", ".aws/sso", ".config/gcloud", ".terraform.d/plugins"]) writeFileSync(join(work, d, "x.txt"), "secret\n");
    const f = w("repos:\n  g: ./r/.git/logs\n  a: ./.aws/sso\n  c: ./.config/gcloud\n  t: ./.terraform.d/plugins\n", ["g:x.txt#L1", "a:x.txt#L1", "c:x.txt#L1", "t:x.txt#L1"]);
    const before = readFileSync(f, "utf8");
    const { o } = run(f);
    expect(o.match(/^refused\s/gm)).toHaveLength(4);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("applies the same wall to MCP, relative to the served folder", async () => {
    mkdirSync(join(work, ".aws", "sso"), { recursive: true });
    writeFileSync(join(work, ".aws", "sso", "x.txt"), "secret\n");
    writeFileSync(join(work, "d.md"), head("repos:\n  a: ./.aws/sso\n") + ev("e1", "a:x.txt#L1"));
    const call = await connect(work);
    expect(JSON.parse(await call("cite_check", { path: "d.md" })).citations[0].status).toBe("refused");
  });
  it("refuses a --repos path under the home folder's secret directories", () => {
    const home = join(work, "home");
    mkdirSync(join(home, ".kube", "cache"), { recursive: true });
    writeFileSync(join(home, ".kube", "cache", "x.txt"), "secret\n");
    const f = w("", ["k:x.txt#L1"]);
    const old = process.env.HOME;
    process.env.HOME = home;
    try { expect(run(f, ["--repos", `k=${join(home, ".kube", "cache")}`]).o).toMatch(/^refused\s/m); } finally { process.env.HOME = old; }
  });
  it("names more secret files", () => {
    for (const n of [".config", "credentials.toml", "application_default_credentials.json", ".vault-token", ".pgpass", "kubeconfig", ".terraform.d", "id_rsa", "id_ed25519.pub", ".kube", ".docker"]) expect([n, deniedSegment(n)]).toEqual([n, true]);
  });
  it("leaves ordinary id_ names alone", () => {
    for (const n of ["id_map.ts", "id_utils.py", "idle.ts", "id_.txt"]) expect([n, deniedSegment(n)]).toEqual([n, false]);
  });
});

describe("7. a baseline from the first version", () => {
  it("is reported, not overwritten", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "one\ntwo\n");
    const f = join(work, "d.md");
    const text = head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1", " cite_hash=0123456789abcdef-01234567 cite_on=2026-12-01");
    writeFileSync(f, text);
    const r = run(f, ["--strict"]);
    expect(r.o).toMatch(/old-format\s+e1/);
    expect(r.o).toMatch(/delete cite_hash and cite_on/);
    expect(r.code).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(text);
  });
});

describe("8. an edit made while cite-check runs is not overwritten", () => {
  it("refuses to write and says so", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "one\ntwo\n");
    const f = join(work, "d.md");
    writeFileSync(f, head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1"));
    const edited = readFileSync(f, "utf8") + "\n<!-- someone else -->\n";
    const r = run(f, [], () => writeFileSync(f, edited));
    expect(r.code).toBe(1);
    expect(r.o).toMatch(/changed while/);
    expect(readFileSync(f, "utf8")).toBe(edited);
  });
  it("refuses when the file was replaced by another file", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "one\ntwo\n");
    const f = join(work, "d.md");
    const text = head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1");
    writeFileSync(f, text);
    const r = run(f, [], () => { rmSync(f); writeFileSync(f, text); });
    expect(r.code).toBe(1);
    expect(r.o).toMatch(/changed while/);
    expect(statSync(f).isFile()).toBe(true);
  });
});

describe("9. line endings stay as they were", () => {
  it("changes only the opening lines of the cited records", () => {
    mkdirSync(join(work, "r"));
    writeFileSync(join(work, "r", "a.ts"), "one\ntwo\n");
    const f = join(work, "d.md");
    const mixed = (head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1") + ev("e2", "r:a.ts#L2")).split("\n").map((l, i) => (i % 3 === 0 ? `${l}\r` : l)).join("\n");
    writeFileSync(f, mixed);
    expect(run(f).code).toBe(0);
    const after = readFileSync(f, "utf8");
    const stripped = after.replace(/ cite_hash=[0-9a-f-]+/g, "").replace(/ cite_on=[\d-]+/g, "").replace(/ cite_state=\w+/g, "");
    expect(stripped).toBe(mixed);
    expect(after).not.toBe(mixed);
  });
});

describe("6. the line-range leak is documented", () => {
  it("PLAN.md says an MCP answer inside the allowed roots can reveal how long a file is", () => {
    expect(readFileSync(join(root, "docs", "PLAN.md"), "utf8")).toMatch(/can reveal how many lines/);
  });
});

void symlinkSync;
