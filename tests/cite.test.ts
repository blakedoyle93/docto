// Code citations: the shape of a src, the file checks (escape, links, ranges), drift after the code changes, the
// cite-check command, the MCP cite_check tool's confinement, lint, and the reader's words.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CITE_MAX_LINES, citationText, citationWords, parseCitation } from "../src/cite-shape.js";
import { checkCites, readCited, repoResolver } from "../src/cite.js";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { evidenceSourceHtml } from "../src/reader.js";
import { createMcpServer } from "../src/mcp.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const cite = (s: string) => parseCitation(s);

describe("citation shape", () => {
  it("reads repo:path#L10-L24 and the forms around it", () => {
    expect(cite("reap:src/holds/ttl.ts#L10-L24")).toEqual({ kind: "cite", cite: { repo: "reap", path: "src/holds/ttl.ts", start: 10, end: 24 } });
    expect(cite("reap:src/a.ts#L7")).toEqual({ kind: "cite", cite: { repo: "reap", path: "src/a.ts", start: 7, end: 7 } });
    expect(cite("src/a.ts#L7-12")).toEqual({ kind: "cite", cite: { path: "src/a.ts", start: 7, end: 12 } });
    expect(cite("web:app/(shop)/[id]/page.tsx#L1-L2").kind).toBe("cite");
  });
  it("leaves every existing src form alone", () => {
    for (const s of ["", "https://github.com/a/b/blob/main/x.ts#L10-L20", "mailto:a@b.co", "src/inventory/lock.ts:88-104", "lock.ts:12", "docs/PLAN.md", "slack thread with Dana, 12 Nov", "see pricing page #Launch", "/Users/me/a.ts#L3", "~/a.ts#L3", "C:\\a\\b.ts#L3", "javascript:alert(1)#L1", "file:///etc/passwd#L1", "notion:abc123"]) expect([s, cite(s).kind]).toEqual([s, "plain"]);
  });
  it("calls a malformed citation bad, with a reason", () => {
    const bad: [string, RegExp][] = [
      ["reap:src/a.ts", /needs lines/], ["reap:src/a.ts#L", /line part/], ["reap:src/a.ts#Lx", /line part/], ["reap:src/a.ts#L10-", /line part/],
      ["reap:src/a.ts#L0", /from 1/], ["reap:src/a.ts#L9-L3", /ends before/], ["reap:src/a.ts#L1-L99999999", /seven digits/],
      [`reap:src/a.ts#L1-L${CITE_MAX_LINES + 1}`, /more than/], ["reap:../x.ts#L1", /no \. or \.\./], ["reap:src/../../x.ts#L1", /no \. or \.\./], ["reap:src//x.ts#L1", /empty part/],
      ["reap:src\\x.ts#L1", /character/], ["reap:src/x%2e.ts#L1", /character/], ["reap:.git/config#L1", /git or environment/], ["reap:app/.env.local#L1", /git or environment/],
      ["reap:src/a b.ts#L1", /character/], ["reap:src/\u0000x.ts#L1", /character/], ["reap:src/x.ts#L1#L2", /line part|character/], ["src/a.ts:12#L3", /character/],
    ];
    for (const [s, why] of bad) { const r = cite(s); expect([s, r.kind, r.kind === "bad" ? why.test(r.why) : null]).toEqual([s, "bad", true]); }
    expect(cite(`reap:${"a/".repeat(200)}x.ts#L1`).kind).toBe("bad");
  });
  it("takes the largest allowed range and no more", () => {
    expect(cite(`r:a.ts#L1-L${CITE_MAX_LINES}`).kind).toBe("cite");
    expect(cite(`r:a.ts#L5000-L${4999 + CITE_MAX_LINES}`).kind).toBe("cite");
  });
  it("stays linear on hostile text", () => {
    const t0 = Date.now();
    for (const s of ["a:".repeat(500_000), "#L".repeat(500_000), `reap:${"a".repeat(1_000_000)}#L1`, ` ${"\t".repeat(1_000_000)}a#L1`, `${"/".repeat(1_000_000)}`, "r:" + "#L1-".repeat(250_000), "[".repeat(1_000_000) + "#L1"]) cite(s);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it("round trips to canonical text and to words", () => {
    const p = cite("reap:src/a.ts#L7-L7");
    expect(p.kind === "cite" && citationText(p.cite)).toBe("reap:src/a.ts#L7");
    const q = cite("reap:src/a.ts#L10-L24");
    expect(q.kind === "cite" && citationWords(q.cite)).toBe("reap, src/a.ts, lines 10 to 24");
  });
  it("shows a citation as words in the evidence source line, and a plain path as before", () => {
    expect(evidenceSourceHtml("reap:src/a.ts#L10-L24")).toContain("reap, src/a.ts, lines 10 to 24");
    expect(evidenceSourceHtml("src/a.ts:12")).toContain("src/a.ts:12");
    expect(evidenceSourceHtml("reap:<img src=x onerror=1>#L1")).not.toContain("<img");
  });
});

let work: string;
let repo: string;
let outside: string;
const LINES = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n") + "\n";
const doc = (repos: string | null, evidence: string[]) => `---\ntitle: T\nsections:\n  - id: s\n    title: S\n${repos ?? ""}---\n\n:::claim{id=c1 section=s status=pending}\nHolds expire.\n:::\n\n${evidence.map((src, i) => `:::evidence{id=e${i + 1} for=c1 section=s status=pending src="${src}"}\nwhy\n:::\n`).join("\n")}`;
beforeEach(() => {
  work = realpathSync(mkdtempSync(join(tmpdir(), "docto-cite-")));
  repo = join(work, "reap");
  outside = realpathSync(mkdtempSync(join(tmpdir(), "docto-cite-out-")));
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src", "a.ts"), LINES);
  writeFileSync(join(outside, "secret.txt"), "secret\n");
});
afterEach(() => { rmSync(work, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }); });

describe("reading the cited lines", () => {
  const c = (path: string, start = 1, end = 2) => ({ path, start, end });
  it("hashes the lines and ignores trailing spaces and CRLF", () => {
    const a = readCited(repo, c("src/a.ts", 3, 5));
    expect(a.ok && a.hash).toMatch(/^[0-9a-f]{16}$/);
    writeFileSync(join(repo, "src", "b.ts"), LINES.replace(/\n/g, "  \r\n"));
    const b = readCited(repo, c("src/b.ts", 3, 5));
    expect(b).toEqual(a);
  });
  it("says missing, out of range, and not a file", () => {
    expect(readCited(repo, c("src/nope.ts"))).toMatchObject({ ok: false, status: "missing" });
    expect(readCited(repo, c("src/a.ts", 25, 31))).toMatchObject({ ok: false, status: "out-of-range" });
    expect(readCited(repo, c("src/a.ts", 29, 30)).ok).toBe(true);
    expect(readCited(repo, c("src"))).toMatchObject({ ok: false, status: "refused" });
  });
  it("refuses a file symlink and a folder symlink that leave the repo, and a link to the root", () => {
    symlinkSync(join(outside, "secret.txt"), join(repo, "src", "link.txt"));
    symlinkSync(outside, join(repo, "linked"));
    symlinkSync(repo, join(repo, "self"));
    expect(readCited(repo, c("src/link.txt", 1, 1))).toMatchObject({ ok: false, status: "refused" });
    expect(readCited(repo, c("linked/secret.txt", 1, 1))).toMatchObject({ ok: false, status: "refused" });
    expect(readCited(repo, c("self", 1, 1))).toMatchObject({ ok: false, status: "refused" });
  });
  it("follows a link that stays inside the repo", () => {
    symlinkSync(join(repo, "src", "a.ts"), join(repo, "src", "same.ts"));
    expect(readCited(repo, c("src/same.ts", 1, 2)).ok).toBe(true);
  });
  it("refuses a binary file and a file over the size cap", () => {
    writeFileSync(join(repo, "bin.dat"), Buffer.from([1, 2, 0, 3]));
    expect(readCited(repo, c("bin.dat", 1, 1))).toMatchObject({ ok: false, status: "refused" });
    writeFileSync(join(repo, "big.txt"), Buffer.alloc(2 * 1024 * 1024 + 1, 97));
    expect(readCited(repo, c("big.txt", 1, 1))).toMatchObject({ ok: false, status: "refused" });
  });
});

describe("drift", () => {
  it("records on the first check and reports the change on a later one", () => {
    const f = join(work, "holds.md");
    writeFileSync(f, doc("repos:\n  reap: ./reap\n", ["reap:src/a.ts#L3-L5"]));
    const run = (extra: string[] = []) => spawnSync("node", [cli, "cite-check", f, ...extra], { encoding: "utf8" });
    const first = run();
    expect(first.status).toBe(0);
    expect(first.stdout).toMatch(/recorded\s+e1/);
    const written = readFileSync(f, "utf8");
    expect(written).toMatch(/cite_hash=[0-9a-f]{16}-[0-9a-f]{8}/);
    expect(written).toMatch(/cite_on=\d{4}-\d{2}-\d{2}/);
    expect(written).toContain("status=pending");
    const same = run(["--strict"]);
    expect(same.status).toBe(0);
    expect(same.stdout).toMatch(/ok\s+e1/);
    // the cited lines change
    writeFileSync(join(repo, "src", "a.ts"), LINES.replace("line 4", "line four"));
    const drift = run();
    expect(drift.status).toBe(0);
    expect(drift.stdout).toMatch(/drifted\s+e1/);
    expect(run(["--strict"]).status).toBe(1);
    // lines outside the citation changing is no drift
    writeFileSync(join(repo, "src", "a.ts"), LINES.replace("line 20", "other"));
    expect(run(["--strict"]).status).toBe(0);
    // the file shrinks below the range: broken, fails without --strict
    writeFileSync(join(repo, "src", "a.ts"), "one\n");
    expect(run().status).toBe(1);
  });
  it("does not carry a record over to a different citation", () => {
    const f = join(work, "holds.md");
    writeFileSync(f, doc("repos:\n  reap: ./reap\n", ["reap:src/a.ts#L3-L5"]));
    spawnSync("node", [cli, "cite-check", f], { encoding: "utf8" });
    writeFileSync(f, readFileSync(f, "utf8").replace("#L3-L5", "#L8-L9"));
    const r = spawnSync("node", [cli, "cite-check", f, "--strict"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/recorded\s+e1/);
  });
  it("does not unapprove an approved record by recording", () => {
    const f = join(work, "holds.md");
    writeFileSync(f, doc("repos:\n  reap: ./reap\n", ["reap:src/a.ts#L3"]).replace("e1 for=c1 section=s status=pending", "e1 for=c1 section=s status=approved approved_by=Dana approved_on=2026-12-01"));
    spawnSync("node", [cli, "cite-check", f], { encoding: "utf8" });
    const after = readFileSync(f, "utf8");
    expect(after).toMatch(/status=approved approved_by=Dana approved_on=2026-12-01/);
    expect(after).toMatch(/cite_hash=/);
  });
  it("dry run writes nothing", () => {
    const f = join(work, "holds.md");
    const before = doc("repos:\n  reap: ./reap\n", ["reap:src/a.ts#L3"]);
    writeFileSync(f, before);
    const r = spawnSync("node", [cli, "cite-check", f, "--dry-run"], { encoding: "utf8" });
    expect(r.stdout).toMatch(/dry run/);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("takes --repos for a repo the doc does not map, several after one flag", () => {
    const f = join(work, "holds.md");
    writeFileSync(f, doc(null, ["reap:src/a.ts#L3", "other:x.ts#L1"]));
    const r = spawnSync("node", [cli, "cite-check", f, "--repos", `reap=${repo}`, `other=${outside}`, "--strict"], { encoding: "utf8" });
    expect(r.stdout).toMatch(/recorded\s+e1/);
    expect(r.stdout).toMatch(/missing\s+e2/);
    const none = spawnSync("node", [cli, "cite-check", f, "--strict"], { encoding: "utf8" });
    expect(none.status).toBe(1);
    expect(none.stdout).toMatch(/unmapped\s+e1/);
    const bad = spawnSync("node", [cli, "cite-check", f, "--repos", "a/b=x"], { encoding: "utf8" });
    expect(bad.status).toBe(1);
  });
  it("is read-only for a citation it cannot resolve: nothing is recorded", () => {
    const f = join(work, "holds.md");
    const before = doc(null, ["nope:src/a.ts#L3"]);
    writeFileSync(f, before);
    spawnSync("node", [cli, "cite-check", f], { encoding: "utf8" });
    expect(readFileSync(f, "utf8")).toBe(before);
  });
});

describe("resolving repos", () => {
  const d = (src: string[], repos: string) => parseDoc(doc(repos, src), "x.md").doc;
  it("uses the sole repo for an unqualified citation, and refuses to guess among several", () => {
    const one = checkCites(d(["src/a.ts#L1"], "repos:\n  reap: ./reap\n"), repoResolver({ map: { reap: "./reap" }, baseDir: work }));
    expect(one.results[0]?.status).toBe("unrecorded");
    const two = checkCites(d(["src/a.ts#L1"], ""), repoResolver({ map: { a: "./reap", b: "./reap" }, baseDir: work }));
    expect(two.results[0]?.status).toBe("unresolved");
  });
  it("does not let a name like constructor or __proto__ find anything", () => {
    const r = repoResolver({ map: { reap: "./reap" }, baseDir: work });
    expect(r("constructor")).toMatchObject({ ok: false, status: "unmapped" });
    expect(r("toString")).toMatchObject({ ok: false, status: "unmapped" });
  });
  it("applies the confine list", () => {
    const r = repoResolver({ map: { out: outside, reap: "./reap" }, baseDir: work, confine: [work] });
    expect(r("out")).toMatchObject({ ok: false, status: "refused" });
    expect(r("reap").ok).toBe(true);
  });
  it("front matter repos: bad entries are warned about and dropped", () => {
    const p = parseDoc(doc("repos:\n  good: ./g\n  bad/name: ./x\n  empty: ''\n  __proto__: x\n", []), "x.md").doc;
    expect(p.repos).toEqual({ good: "./g" });
    expect(lintDoc(p).filter((w) => w.rule === "frontmatter-bad-value")).toHaveLength(3);
    expect(parseDoc(doc("repos: nope\n", []), "x.md").doc.repos).toBeUndefined();
  });
});

describe("lint", () => {
  const rules = (src: string[], repos: string | null) => lintDoc(parseDoc(doc(repos, src), "x.md").doc).filter((w) => /^cite-/.test(w.rule)).map((w) => w.rule);
  it("warns on a malformed citation and on an unmapped repo", () => {
    expect(rules(["reap:src/a.ts"], "repos:\n  reap: ./reap\n")).toEqual(["cite-bad-shape"]);
    expect(rules(["reap:../a.ts#L1"], "repos:\n  reap: ./reap\n")).toEqual(["cite-bad-shape"]);
    expect(rules(["web:src/a.ts#L1"], "repos:\n  reap: ./reap\n")).toEqual(["cite-unmapped-repo"]);
    expect(rules(["reap:src/a.ts#L1-L3"], null)).toEqual(["cite-unmapped-repo"]);
  });
  it("is quiet for a good citation, a link, words and an unqualified citation", () => {
    expect(rules(["reap:src/a.ts#L1-L3", "src/a.ts#L4", "https://example.com/x#L3", "src/a.ts:12", "a call with Dana"], "repos:\n  reap: ./reap\n")).toEqual([]);
  });
  it("keeps claim-no-evidence", () => {
    const w = lintDoc(parseDoc(":::claim{id=c1 section=s}\nx\n:::\n", "x.md").doc);
    expect(w.map((x) => x.rule)).toEqual(["claim-no-evidence"]);
  });
});

describe("MCP cite_check", () => {
  let client: Client;
  async function connect(opts: { repoRoots?: string[] } = {}) {
    const server = createMcpServer(work, { approvedBy: () => "Dana", now: () => "2026-12-07", ...opts });
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
  }
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    let json: any = null;
    try { json = JSON.parse(r.content[0]?.text ?? ""); } catch { /* sdk message */ }
    return { isError: r.isError === true, json };
  };
  it("is listed and read-only", async () => {
    await connect();
    const t = (await client.listTools()).tools.find((x) => x.name === "cite_check");
    expect(t?.annotations?.readOnlyHint).toBe(true);
  });
  it("checks a repo inside the folder, writes nothing, and reports recorded drift", async () => {
    const f = join(work, "holds.md");
    writeFileSync(f, doc("repos:\n  reap: ./reap\n", ["reap:src/a.ts#L3-L5"]));
    await connect();
    const a = await call("cite_check", { path: "holds.md" });
    expect(a.json.citations[0]).toMatchObject({ id: "e1", status: "unrecorded" });
    expect(readFileSync(f, "utf8")).toBe(doc("repos:\n  reap: ./reap\n", ["reap:src/a.ts#L3-L5"]));
    spawnSync("node", [cli, "cite-check", f], { encoding: "utf8" });
    writeFileSync(join(repo, "src", "a.ts"), LINES.replace("line 4", "changed"));
    const b = await call("cite_check", { path: "holds.md" });
    expect(b.json.citations[0].status).toBe("drifted");
    expect(b.json.summary.drifted).toBe(1);
  });
  it("refuses a repo mapped outside the folder, absolute or relative, unless allowed at start", async () => {
    for (const where of [outside, "../" + outside.split("/").pop()]) {
      writeFileSync(join(work, "x.md"), doc(`repos:\n  out: ${where}\n`, ["out:secret.txt#L1"]));
      await connect();
      const r = await call("cite_check", { path: "x.md" });
      expect([where, r.json.citations[0].status]).toEqual([where, "refused"]);
    }
    await connect({ repoRoots: [outside] });
    expect((await call("cite_check", { path: "x.md" })).json.citations[0].status).toBe("unrecorded");
  });
  it("lets an allowed root through", async () => {
    writeFileSync(join(work, "x.md"), doc(`repos:\n  out: ${outside}\n`, ["out:secret.txt#L1"]));
    await connect({ repoRoots: [outside] });
    expect((await call("cite_check", { path: "x.md" })).json.citations[0].status).toBe("unrecorded");
  });
  it("takes no repo path from the agent, and keeps the doc path wall", async () => {
    await connect();
    for (const p of ["../x.md", "/etc/passwd", ".hidden.md", "nope.md"]) expect((await call("cite_check", { path: p })).isError).toBe(true);
    const extra = await call("cite_check", { path: "x.md", repos: { out: outside } } as never);
    expect(JSON.stringify(extra.json ?? {})).not.toContain("secret");
  });
  it("does not follow a link out of the repo", async () => {
    symlinkSync(join(outside, "secret.txt"), join(repo, "src", "link.txt"));
    writeFileSync(join(work, "x.md"), doc("repos:\n  reap: ./reap\n", ["reap:src/link.txt#L1"]));
    await connect();
    expect((await call("cite_check", { path: "x.md" })).json.citations[0].status).toBe("refused");
  });
  it("an agent cannot write the recorded hash: set_record and add_record refuse or ignore it", async () => {
    const f = join(work, "holds.md");
    writeFileSync(f, doc("repos:\n  reap: ./reap\n", ["reap:src/a.ts#L3-L5"]));
    await connect();
    const base = (await call("read_doc", { path: "holds.md" })).json.base;
    const s = await call("set_record", { path: "holds.md", id: "e1", key: "cite_hash", value: "0123456789abcdef-01234567", base });
    expect(s.isError).toBe(true);
    const s2 = await call("set_record", { path: "holds.md", id: "e1", key: "cite_on", value: "2026-12-07", base });
    expect(s2.isError).toBe(true);
    const a = await call("add_record", { path: "holds.md", type: "evidence", args: { for: "c1", text: "more", src: "reap:src/a.ts#L1", cite_hash: "0123456789abcdef-01234567", cite_on: "2026-12-07" }, base });
    expect(a.isError).toBe(false);
    expect(readFileSync(f, "utf8")).not.toContain("cite_hash");
  });
});
