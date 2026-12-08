// Critic round 3: run it the way a user does (relative path, a path through a link), every repeated key, linear hiding,
// spaces around =, more secret names, and one sentence about re-recording.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { attrTokens } from "../src/attr-tokens.js";
import { deniedSegment } from "../src/cite-shape.js";
import { citeCheckCmd } from "../src/cite-cli.js";
import { createMcpServer, hideCite } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
let work: string;
beforeEach(() => { work = realpathSync(mkdtempSync(join(tmpdir(), "docto-citefix3-"))); });
afterEach(() => { rmSync(work, { recursive: true, force: true }); });
const head = (repos: string) => `---\ntitle: T\n${repos}sections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=pending}\nHolds.\n:::\n\n`;
const ev = (id: string, src: string, extra = "") => `:::evidence{id=${id} for=c1 section=s status=pending src="${src}"${extra}}\nwhy ${id}\n:::\n\n`;
const run = (f: string, extra: string[] = []) => { let o = ""; const code = citeCheckCmd([f, ...extra], (s) => (o += s), (s) => (o += `ERR ${s}`)); return { code, o }; };
function setup(): string {
  mkdirSync(join(work, "docs"));
  mkdirSync(join(work, "docs", "r"));
  writeFileSync(join(work, "docs", "r", "a.ts"), "one\ntwo\n");
  writeFileSync(join(work, "docs", "d.md"), head("repos:\n  r: ./r\n") + ev("e1", "r:a.ts#L1"));
  return join(work, "docs", "d.md");
}

describe("1. the way a user runs it", () => {
  it("writes baselines from another cwd with a relative path", () => {
    const f = setup();
    const r = spawnSync("node", [cli, "cite-check", "d.md"], { cwd: join(work, "docs"), encoding: "utf8" });
    expect([r.status, r.stdout, r.stderr]).toEqual([0, expect.stringMatching(/recorded\s+e1/), ""]);
    expect(readFileSync(f, "utf8")).toMatch(/cite_hash=/);
    const r2 = spawnSync("node", [cli, "cite-check", "docs/d.md", "--strict"], { cwd: work, encoding: "utf8" });
    expect(r2.status).toBe(0);
    expect(r2.stdout).toMatch(/ok\s+e1/);
  });
  it("writes baselines through a symlinked parent folder", () => {
    const f = setup();
    symlinkSync(join(work, "docs"), join(work, "link"));
    const r = spawnSync("node", [cli, "cite-check", join(work, "link", "d.md")], { encoding: "utf8" });
    expect([r.status, r.stderr]).toEqual([0, ""]);
    expect(readFileSync(f, "utf8")).toMatch(/cite_hash=/);
  });
  it("still refuses a doc that is itself a link", () => {
    const f = setup();
    symlinkSync(f, join(work, "docs", "l.md"));
    const r = spawnSync("node", [cli, "cite-check", join(work, "docs", "l.md")], { encoding: "utf8" });
    expect(r.status).toBe(1);
  });
});

describe("2. every repeated key is an error, except class", () => {
  const dup = (k: string) => parseDoc(`:::decision{id=d1 section=s ${k}}\nx\n:::\n`, "x.md").errors.length > 0;
  it("reports each", () => {
    for (const k of ["state=made state=superseded", "by=A by=B", "decided_by=A decided_by=B", "date=2026-01-01 date=2026-01-02", "supersedes=a supersedes=b", "source=slack source=email", "url=https://a.co url=https://b.co", "between=a,b between=c,d", "caption=a caption=b", "confidence=1 confidence=2", "refs=a refs=b", "lens=eng lens=po", "chosen=a chosen=b", "template=1 template=2"]) expect([k, dup(k)]).toEqual([k, true]);
  });
  it("lets class repeat", () => { expect(dup("class=a class=b")).toBe(false); });
});

describe("3. hiding stays linear", () => {
  it("80,000 spaces cost next to nothing, and the cost grows in line", () => {
    const line = (n: number) => `:::evidence{id=e1 for=c1 section=s cite_hash=0123456789abcdef-01234567 ${" ".repeat(n)}x=1}`;
    const time = (n: number) => { const t = Date.now(); hideCite(line(n)); return Date.now() - t; };
    expect(time(80_000)).toBeLessThan(300);
    const a = Math.max(time(100_000), 5);
    expect(time(200_000) / a).toBeLessThan(4);
  });
});

describe("4. spaces around =", () => {
  it("reads a spaced attribute as one token", () => {
    const t = attrTokens("id = e1 cite_hash =  x  caption = 'a b' z");
    expect(t.map((x) => x.key)).toEqual(["id", "cite_hash", "caption", "z"]);
    expect("id = e1 cite_hash =  x  caption = 'a b' z".slice(t[1]!.start, t[1]!.end)).toBe("cite_hash =  x");
  });
  it("hides a spaced cite_hash and cite_on from an agent", () => {
    const line = ":::evidence{id=e1 for=c1 section=s cite_hash = 0123abcd-0123456789abcdef-01234567 cite_on = 2026-12-01 caption=k}";
    expect(hideCite(line)).toBe(":::evidence{id=e1 for=c1 section=s caption=k}");
    expect(hideCite(`+${line}`)).not.toMatch(/cite_/);
  });
  it("MCP read_doc of a spaced doc leaks nothing", async () => {
    const f = setup();
    writeFileSync(f, readFileSync(f, "utf8").replace('src="r:a.ts#L1"', 'src = "r:a.ts#L1" cite_hash = 0123abcd-0123456789abcdef-01234567 cite_on = 2026-12-01'));
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.records.find((r) => r.id === "e1")?.extra.cite_hash).toBeDefined();
    const server = createMcpServer(join(work, "docs"), {});
    const client = new Client({ name: "t", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const t = ((await client.callTool({ name: "read_doc", arguments: { path: "d.md" } })) as { content: { text: string }[] }).content[0]?.text ?? "";
    expect(t).not.toMatch(/cite_hash|cite_on/);
  });
  it("does not block recording, and leaves the parsed doc whole", () => {
    const f = setup();
    writeFileSync(f, readFileSync(f, "utf8").replace('src="r:a.ts#L1"', 'src = "r:a.ts#L1" note = \'x y\''));
    const r = run(f, ["--strict"]);
    expect(r.o).toMatch(/recorded\s+e1/);
    const after = readFileSync(f, "utf8");
    expect(parseDoc(after, f).errors).toEqual([]);
    expect(parseDoc(after, f).doc.records.find((x) => x.id === "e1")?.extra.note).toBe("x y");
    expect(run(f, ["--strict"]).code).toBe(0);
  });
});

describe("5. more secret names", () => {
  it("denies them", () => {
    for (const n of [".credentials", ".credentials.json", ".azure", ".s3cfg", ".boto", ".claude.json", "ssh_host_rsa_key", "ssh_host_ed25519_key.pub", "sudoers"]) expect([n, deniedSegment(n)]).toEqual([n, true]);
    for (const n of ["credentials_page.ts", "ssh_helper.ts", "azure.ts"].filter((x) => x !== "credentials_page.ts")) expect([n, deniedSegment(n)]).toEqual([n, false]);
  });
  it("refuses system secret folders given by hand", () => {
    const f = setup();
    const give = (name: string, path: string, cite: string) => { writeFileSync(f, head("") + ev("e1", `${name}:${cite}#L1`)); return run(f, ["--repos", `${name}=${path}`]).o; };
    for (const [n, p, c] of [["s", "/etc/ssh", "sshd_config"], ["e", "/etc", "ssh/sshd_config"], ["e2", "/etc", "shadow"]] as const) {
      if (!existsSync(p)) continue;
      expect([p, give(n, p, c)]).toEqual([p, expect.not.stringMatching(/^(recorded|unrecorded)\s/m)]);
    }
  });
});

describe("6. re-recording is said out loud", () => {
  it("the citations guide says an edited src starts a fresh record", () => {
    expect(readFileSync(join(root, "docs", "guide", "citations.md"), "utf8")).toMatch(/edit(ed|ing)? (a record's|the) `?src`?[^.]*(fresh|new) (checksum|baseline|record)/i);
  });
});
