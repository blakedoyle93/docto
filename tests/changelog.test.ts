// Git change log: per-record history from `git log` on one doc. Guards from docs/BUILDER-CHECKLIST.md first.
import { describe, it, expect, vi } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildChangelog, readChangelog, cleanSubject, changeLines, type CommitText } from "../src/changelog.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

vi.setConfig({ testTimeout: 30_000 });
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");

const doc = (a: string, b = "Second.", extra = "", status = "pending") => `---
title: T
sections:
  - id: s
    title: S
---

:::claim{id=c1 section=s status=${status}}
${a}
:::

:::claim{id=c2 section=s}
${b}
:::
${extra}`;
const ct = (sha: string, day: string, text: string, subject = "s"): CommitText => ({ sha, day, subject, text });

describe("buildChangelog (pure)", () => {
  it("lists added, changed and removed records with the commit's sha and day, newest commit first", () => {
    const log = buildChangelog([
      ct("c".repeat(40), "2026-12-03", doc("One.", "Two.", `\n:::claim{id=c3 section=s}\nThree.\n:::\n`)),
      ct("b".repeat(40), "2026-12-02", doc("One!").replace(/:::claim\{id=c2[\s\S]*$/, "")),
      ct("a".repeat(40), "2026-12-01", doc("One.", "Two."), "start"),
    ]);
    const flat = log.commits.flatMap((c) => c.changes.map((x) => `${c.sha.slice(0, 1)} ${c.day} ${x.kind} ${x.id}`));
    expect(flat).toEqual(["c 2026-12-03 changed c1", "c 2026-12-03 added c2", "c 2026-12-03 added c3", "b 2026-12-02 changed c1", "b 2026-12-02 removed c2", "a 2026-12-01 added c1", "a 2026-12-01 added c2"]);
    expect(log.byRecord.get("c1")).toEqual({ index: 0, kind: "changed" });
    expect(log.byRecord.get("c3")?.kind).toBe("added");
  });
  it("an approval stamp or status change is not a content change", () => {
    const log = buildChangelog([ct("b".repeat(40), "2026-12-02", doc("One.", "Second.", "", "approved")), ct("a".repeat(40), "2026-12-01", doc("One.", "Second.", "", "pending"))]);
    expect(log.commits[0]?.changes).toEqual([]);
  });
  it("a version that does not parse is skipped, not read as everything removed", () => {
    const log = buildChangelog([ct("c".repeat(40), "2026-12-03", doc("One!", "Second.")), ct("b".repeat(40), "2026-12-02", "not a doc :::claim{"), ct("a".repeat(40), "2026-12-01", doc("One.", "Second."))]);
    expect(log.commits.flatMap((c) => c.changes.map((x) => `${c.sha[0]} ${x.kind} ${x.id}`))).toEqual(["c changed c1", "a added c1", "a added c2"]);
  });
  it("when the history was cut, the oldest commit is the baseline and reports no changes", () => {
    const log = buildChangelog([ct("b".repeat(40), "2026-12-02", doc("One!")), ct("a".repeat(40), "2026-12-01", doc("One."))], { truncated: true });
    expect(log.truncated).toBe(true);
    expect(log.commits.map((c) => c.changes.length)).toEqual([1]);
  });
  it("empty in, empty out", () => { expect(buildChangelog([]).commits).toEqual([]); });
});

describe("cleanSubject: plain text, capped, no emails, no controls", () => {
  it("strips controls and bidi, redacts words with an at sign, caps at 80", () => {
    const s = cleanSubject("fix \u001b[31m\u202e x\u2028y mail bob@corp.com now " + "z".repeat(200));
    expect(s.length).toBeLessThanOrEqual(80);
    expect([...s].some((ch) => { const c = ch.codePointAt(0)!; return c < 32 || (c >= 127 && c <= 159) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0x200b || c === 0xfeff; })).toBe(false);
    expect(s).not.toContain("@");
    expect(s).toContain("fix");
  });
  for (const [name, ch] of [["LF", "\n"], ["CR", "\r"], ["CRLF", "\r\n"], ["LS", "\u2028"], ["PS", "\u2029"], ["space", " "], ["tab", "\t"]] as const) {
    it(`80,000 ${name} stay linear`, () => {
      const t = Date.now();
      cleanSubject(ch.repeat(80_000) + "x@y");
      cleanSubject("a" + ch.repeat(80_000) + "@");
      expect(Date.now() - t).toBeLessThan(2000);
    });
  }
});

/** A real repo in a temp folder; a hostile author email that must never come out. */
function repo(files: Record<string, string[]> = { "doc.md": [doc("One."), doc("One!"), doc("One!", "Two.")] }, subjects: string[] = []): { dir: string; shas: string[] } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-chg-")));
  const g = (...a: string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=Eve Sec", "-c", "user.email=eve.secret@corp.example", "-c", "commit.gpgsign=false", ...a], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_DATE: "2026-12-01T10:00:00Z", GIT_COMMITTER_DATE: "2026-12-01T10:00:00Z" } });
  g("init", "-q");
  const shas: string[] = [];
  const n = Math.max(...Object.values(files).map((v) => v.length));
  for (let i = 0; i < n; i++) {
    for (const [f, vs] of Object.entries(files)) if (vs[i] !== undefined) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), vs[i] as string); g("add", "--", f); }
    g("commit", "-q", "-m", subjects[i] ?? `edit ${i}`);
    shas.push(g("rev-parse", "HEAD").trim());
  }
  return { dir, shas };
}

describe("readChangelog (git, read-only)", () => {
  it("reads per-record history from a real repo and never returns an author", () => {
    const { dir, shas } = repo(undefined, ["start", "fix <b>one</b> for bob@corp.com", "add two"]);
    const log = readChangelog(join(dir, "doc.md"));
    expect(log.commits.map((c) => c.sha)).toEqual([...shas].reverse());
    expect(JSON.stringify(log)).not.toMatch(/eve|secret|corp\.example|bob@/i);
    expect(log.commits[1]?.changes).toEqual([{ kind: "changed", id: "c1" }]);
    expect(log.commits[0]?.changes).toEqual([{ kind: "changed", id: "c2" }]);
    expect(log.commits[0]?.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("no git, not a repo, a missing file or an untracked file: an empty log, never a throw", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-nogit-")));
    writeFileSync(join(dir, "d.md"), doc("x"));
    for (const f of [join(dir, "d.md"), join(dir, "nope.md"), dir]) expect(readChangelog(f).commits).toEqual([]);
    const { dir: r } = repo();
    writeFileSync(join(r, "new.md"), doc("untracked"));
    expect(readChangelog(join(r, "new.md")).commits).toEqual([]);
    const old = process.env.PATH; process.env.PATH = "/nonexistent";
    try { expect(readChangelog(join(r, "doc.md")).commits).toEqual([]); } finally { process.env.PATH = old; }
  });
  it("caps the commits and says the history was cut", () => {
    const { dir } = repo({ "doc.md": [1, 2, 3, 4, 5, 6].map((i) => doc(`v${i}`)) });
    const log = readChangelog(join(dir, "doc.md"), { maxCommits: 3 });
    expect(log.commits.length).toBe(3);
    expect(log.truncated).toBe(true);
    expect(log.commits[2]?.changes).toEqual([{ kind: "changed", id: "c1" }]);
  });
  it("refuses a file over the size cap and a doc under a denied folder (empty, no throw)", () => {
    const { dir } = repo({ "doc.md": [doc("a"), doc("b")], ".ssh/d.md": [doc("a"), doc("b")] });
    expect(readChangelog(join(dir, "doc.md"), { maxBytes: 20 }).commits).toEqual([]);
    expect(readChangelog(join(dir, ".ssh", "d.md")).commits).toEqual([]);
  });
  it("a file name with a dash, spaces or shell characters goes through argv untouched", () => {
    const n = "-x $(touch pwned) `id`;.md";
    const { dir } = repo({ [n]: [doc("a"), doc("b")] });
    const log = readChangelog(join(dir, n));
    expect(log.commits.length).toBe(2);
    expect(() => statSync(join(dir, "pwned"))).toThrow();
    expect(() => statSync(join(process.cwd(), "pwned"))).toThrow();
  });
  it("a FIFO in place of the doc does not hang", () => {
    const { dir } = repo();
    const p = join(dir, "pipe.md");
    execFileSync("mkfifo", [p]);
    expect(readChangelog(p).commits).toEqual([]);
  });
  it("a doc reached through a link is read as the real file, and nothing is written", () => {
    const { dir } = repo();
    const other = realpathSync(mkdtempSync(join(tmpdir(), "docto-lnk-")));
    symlinkSync(join(dir, "doc.md"), join(other, "l.md"));
    const before = statSync(join(dir, "doc.md")).mtimeMs, bytes = readFileSync(join(dir, "doc.md"), "utf8");
    const log = readChangelog(join(other, "l.md"));
    expect(log.commits.length).toBe(3);
    expect(statSync(join(dir, "doc.md")).mtimeMs).toBe(before);
    expect(readFileSync(join(dir, "doc.md"), "utf8")).toBe(bytes);
    expect(execFileSync("git", ["-C", dir, "status", "--porcelain"], { encoding: "utf8" })).toBe("");
  });
  it("a run past the time budget returns what it has, flagged cut", () => {
    const { dir } = repo({ "doc.md": [1, 2, 3, 4].map((i) => doc(`v${i}`)) });
    const log = readChangelog(join(dir, "doc.md"), { budgetMs: 0 });
    expect(log.truncated).toBe(true);
  });
});

describe("the page", () => {
  const { dir } = repo(undefined, ["start", "<img src=x onerror=alert(1)> and a very long " + "w".repeat(300), "third"]);
  const log = readChangelog(join(dir, "doc.md"));
  const d = parseDoc(readFileSync(join(dir, "doc.md"), "utf8"), "doc.md").doc;
  const html = renderDoc(d, undefined, { changes: log, standalone: true });
  it("shows a chip on a changed record and a panel of commits with short sha, day and subject", () => {
    expect(html).toContain('class="chgl');
    expect(html).toContain('id="chlog"');
    expect(html).toContain(log.commits[0]?.sha.slice(0, 7) as string);
  });
  it("escapes the subject, caps its length, and carries no author or email", () => {
    expect(html).not.toContain("<img src=x");
    expect(html).not.toMatch(/eve\.secret|Eve Sec|corp\.example/);
    expect(html).not.toContain("w".repeat(100));
  });
  it("is hidden in print, and a page with no log has neither chip nor panel", () => {
    expect(html).toMatch(/@media print\{[^}]*\.chlog/);
    const bare = renderDoc(d, undefined, { standalone: true });
    expect(bare).not.toContain('id="chlog"');
    expect(bare).not.toContain('class="chgl');
  });
  it("renders nothing for an empty log", () => {
    expect(renderDoc(d, undefined, { changes: { commits: [], byRecord: new Map(), truncated: false }, standalone: true })).not.toContain('id="chlog"');
  });
});

describe("docto log-changes", () => {
  const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8" });
  it("prints one machine line per change on stdout; the human list is on stderr; the doc is untouched", () => {
    const { dir } = repo(undefined, ["start", "second", "third"]);
    const f = join(dir, "doc.md");
    const before = readFileSync(f, "utf8");
    const r = run("log-changes", f);
    expect(r.status).toBe(0);
    const lines = r.stdout.trim().split("\n");
    expect(lines.length).toBe(4);
    for (const l of lines) expect(l).toMatch(/^[0-9a-f]{7} \d{4}-\d{2}-\d{2} (added|changed|removed) \S+$/);
    expect(r.stderr).toContain("third");
    expect(r.stdout + r.stderr).not.toMatch(/eve|secret|corp\.example/i);
    expect(r.stdout + r.stderr).not.toContain(dir);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("--last N and --since SHA narrow it; an empty log is exit 0 with nothing on stdout", () => {
    const { dir, shas } = repo();
    const f = join(dir, "doc.md");
    expect(run("log-changes", f, "--last", "1").stdout.trim().split("\n").length).toBe(1);
    expect(run("log-changes", f, "--since", shas[1]!.slice(0, 7)).stdout.trim().split("\n").length).toBe(1);
    const nogit = join(realpathSync(mkdtempSync(join(tmpdir(), "docto-ng-"))), "d.md");
    writeFileSync(nogit, doc("a"));
    const r = run("log-changes", nogit);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
    expect(run("log-changes", f, "--since", "zzzz").status).toBe(1);
    expect(run("log-changes", f, "--bogus", "1").status).toBe(1);
  });
  it("changeLines is pure", () => {
    expect(changeLines(buildChangelog([ct("a".repeat(40), "2026-12-01", doc("a"))]))).toEqual(["aaaaaaa 2026-12-01 added c1", "aaaaaaa 2026-12-01 added c2"]);
  });
});
