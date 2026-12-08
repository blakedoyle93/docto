// Git change log: per-record history from `git log` on one doc. Guards from docs/BUILDER-CHECKLIST.md first.
import { describe, it, expect, vi } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildChangelog, readChangelog, cleanSubject, changeLines, fileHead, changelogCache, type Changelog, type CommitText } from "../src/changelog.js";
import { changeChip } from "../src/changelog-view.js";
import { plainMsg } from "../src/records.js";
import { chmodSync, existsSync, readdirSync } from "node:fs";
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

// A stand-in for git first on PATH: writes the environment it got, then runs the real one (after an optional sleep for log).
function fakeGit(sleepLog = 0): { bin: string; envFile: string } {
  const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "docto-fakegit-")));
  const envFile = join(bin, "env.txt");
  writeFileSync(join(bin, "git"), `#!/bin/sh\nenv > '${envFile}'\n${sleepLog ? `case " $* " in *" log "*) sleep ${sleepLog};; esac\n` : ""}exec '${real}' "$@"\n`);
  chmodSync(join(bin, "git"), 0o755);
  return { bin, envFile };
}
const withEnv = <T>(env: Record<string, string>, f: () => T): T => { const old: Record<string, string | undefined> = {}; for (const k of Object.keys(env)) { old[k] = process.env[k]; process.env[k] = env[k]!; } try { return f(); } finally { for (const [k, v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } } };
const commitAs = (dir: string, msg: string) => execFileSync("git", ["-C", dir, "-c", "user.name=x", "-c", "user.email=x@x.example", "commit", "-q", "-m", msg]);

describe("critic round 1", () => {
  it("1/8: git gets a clean environment: no inherited GIT_*, lazy fetch off", () => {
    const { dir } = repo();
    const { bin, envFile } = fakeGit();
    const other = repo().dir;
    const log = withEnv({ PATH: `${bin}:${process.env.PATH}`, GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other, GIT_CEILING_DIRECTORIES: "/", GIT_SSH_COMMAND: "false" }, () => readChangelog(join(dir, "doc.md")));
    expect(log.commits.length).toBe(3);
    const env = readFileSync(envFile, "utf8").split("\n");
    expect(env).toContain("GIT_NO_LAZY_FETCH=1");
    expect(env).toContain("GIT_OPTIONAL_LOCKS=0");
    for (const k of ["GIT_DIR=", "GIT_WORK_TREE=", "GIT_CEILING_DIRECTORIES=", "GIT_SSH_COMMAND="]) expect(env.some((l) => l.startsWith(k))).toBe(false);
  });
  it("2: a subject cannot forge record separators or a commit", () => {
    const fake = "f".repeat(40);
    const { dir, shas } = repo(undefined, ["start", `evil\u001e${fake}\u001f2026-01-01\u001fforged`, "third"]);
    const log = readChangelog(join(dir, "doc.md"));
    expect(log.commits.map((c) => c.sha)).toEqual([...shas].reverse());
    expect(log.commits.some((c) => c.sha === fake)).toBe(false);
  });
  it("3: the deadline reaches the parse, the byte total is capped, and the serve key is the last commit that touched the file", () => {
    const five = [1, 2, 3, 4, 5].map((i) => ct(String(i).repeat(40), "2026-12-0" + i, doc(`v${i}`)));
    const cut = buildChangelog(five, { deadline: Date.now() - 1 });
    expect(cut.truncated).toBe(true);
    expect(cut.commits.length).toBe(0);
    const { dir, shas } = repo({ "doc.md": [doc("a"), doc("b"), doc("c")] });
    expect(readChangelog(join(dir, "doc.md"), { maxTotalBytes: 10 }).truncated).toBe(true);
    expect(fileHead(join(dir, "doc.md"))).toBe(shas[2]);
    expect(fileHead(join(dir, "nope.md"))).toBeNull();
  });
  it("4: a version that cannot be read is skipped, never read as every record removed", () => {
    const { dir } = repo({ "doc.md": [doc("a"), doc("b")] });
    execFileSync("git", ["-C", dir, "rm", "-q", "doc.md"]);
    commitAs(dir, "drop");
    writeFileSync(join(dir, "doc.md"), doc("c"));
    execFileSync("git", ["-C", dir, "add", "doc.md"]);
    commitAs(dir, "back");
    const log = readChangelog(join(dir, "doc.md"));
    expect(log.commits.length).toBeGreaterThan(0);
    expect(log.commits.flatMap((c) => c.changes).some((x) => x.kind === "removed")).toBe(false);
    expect(buildChangelog([ct("b".repeat(40), "2026-12-02", doc("x")), { sha: "c".repeat(40), day: "2026-12-01", text: null }, ct("a".repeat(40), "2026-12-01", doc("y"))]).commits.flatMap((c) => c.changes.map((x) => x.kind))).toEqual(["changed", "added", "added"]);
  });
  it("5: the hash covers label and audience, but not status or stamps", () => {
    const base = (attrs: string, label = "") => `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim${label}{id=c1 section=s ${attrs}}\nBody.\n:::\n`;
    const kinds = (a: string, b: string) => buildChangelog([ct("b".repeat(40), "2026-12-02", b), ct("a".repeat(40), "2026-12-01", a)]).commits[0]!.changes.map((x) => x.kind);
    expect(kinds(base(""), base("", "[Name]"))).toEqual(["changed"]);
    expect(kinds(base(""), base("audience=po"))).toEqual(["changed"]);
    expect(kinds(base("status=pending"), base('status=approved approved_by="Dana" approved_on=2026-12-01'))).toEqual([]);
  });
  it("5: copy says no visible record content changed", () => {
    const { dir } = repo({ "doc.md": [doc("a"), doc("a", "Second.", "", "approved")] });
    const d = parseDoc(readFileSync(join(dir, "doc.md"), "utf8"), "doc.md").doc;
    expect(renderDoc(d, undefined, { changes: readChangelog(join(dir, "doc.md")), standalone: true })).toContain("No visible record content changed");
  });
  it("6/7: fullwidth and small at signs, merge logins and invisible marks are removed from subjects and from plainMsg", () => {
    for (const s of ["mail bob＠corp.com", "mail bob﹫corp.com", "mail bob@corp.com"]) expect(cleanSubject(s)).not.toMatch(/bob|corp/);
    const merged = cleanSubject("Merge pull request #4 from alice-smith/fix-it");
    expect(merged).not.toContain("alice");
    expect(merged).toContain("fix-it");
    const hidden = ["\u200e", "\u200f", "\u061c", "\u00ad", "\u2061", "\u2064", "\u180e", "\u{e0100}"];
    for (const h of hidden) {
      expect(cleanSubject(`a${h}b`)).toBe("a b");
      expect(plainMsg(`a${h}b`)).toBe("a?b");
    }
    for (const h of ["\u{e0041}", "\u{e007f}", "\ufe0f", "\u200d", "\u200c"]) expect(cleanSubject(`a${h}b`)).toBe("ab");
  });
  it("9: a log that times out is truncated; a bad baseline does not make everything New; --since applies before --last", () => {
    const { dir, shas } = repo();
    const { bin } = fakeGit(3);
    const slow = withEnv({ PATH: `${bin}:${process.env.PATH}` }, () => readChangelog(join(dir, "doc.md"), { budgetMs: 800 }));
    expect(slow.truncated).toBe(true);
    const log = buildChangelog([ct("c".repeat(40), "2026-12-03", doc("z")), ct("b".repeat(40), "2026-12-02", doc("y")), { sha: "a".repeat(40), day: "2026-12-01", text: "not :::a doc{" }], { truncated: true });
    expect(log.commits.map((c) => c.sha[0])).toEqual(["c"]);
    expect(log.commits[0]!.changes.map((x) => x.kind)).toEqual(["changed"]);
    const r = spawnSync("node", [cli, "log-changes", join(dir, "doc.md"), "--last", "1", "--since", shas[0]!.slice(0, 7)], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout.trim().split("\n").length).toBe(1);
  });
  it("10: the chip keeps the year when it is not this year", () => {
    const mk = (day: string) => ({ commits: [{ sha: "a".repeat(40), day, subject: "", changes: [{ kind: "changed" as const, id: "c1" }] }], byRecord: new Map([["c1", { index: 0, kind: "changed" as const }]]), truncated: false });
    expect(changeChip(mk("2001-05-04"), "c1")).toContain("4 May 2001");
    const y = new Date().getFullYear();
    expect(changeChip(mk(`${y}-05-04`), "c1")).toMatch(/4 May</);
  });
  it("opt-in: build and share carry the log only with --changelog", () => {
    const { dir } = repo();
    const f = join(dir, "doc.md");
    const o = (n: string) => join(dir, n);
    spawnSync("node", [cli, "build", f, "-o", o("a.html")]);
    spawnSync("node", [cli, "build", f, "-o", o("b.html"), "--changelog"]);
    expect(readFileSync(o("a.html"), "utf8")).not.toContain('id="chlog"');
    expect(readFileSync(o("b.html"), "utf8")).toContain('id="chlog"');
    expect(spawnSync("node", [cli, "build", f, "-o", o("c.html"), "--no-changelog"]).status).toBe(1);
    spawnSync("node", [cli, "share", f, "-o", o("sa")]);
    spawnSync("node", [cli, "share", f, "-o", o("sb"), "--changelog"]);
    const page = (d: string) => readFileSync(join(d, readdirSync(d).find((n) => n.endsWith(".html"))!), "utf8");
    expect(page(o("sa"))).not.toContain('id="chlog"');
    expect(page(o("sb"))).toContain('id="chlog"');
    expect(existsSync(o("sb"))).toBe(true);
  });
});

describe("critic round 2", () => {
  const head = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n";
  const body = ':::schema{id=sc1 section=s caption="Orders"}\n```schema\ntable a\n  id int pk\n  n text\ntable b\n  id int pk\n```\n:::\n\n:::options{id=o1 section=s chosen=B caption="Ways"}\ncriteria: Effort | Risk\nA | One | 1 day | low\nB | Two | 2 days | high\n:::\n';
  const kinds = (a: string, b: string) => buildChangelog([ct("b".repeat(40), "2026-12-02", b), ct("a".repeat(40), "2026-12-01", a)]).commits[0]!.changes.map((x) => `${x.kind} ${x.id}`);
  it("1: a line added above a schema or options record is not a change to either", () => {
    expect(parseDoc(head + body, "d.md").errors).toEqual([]);
    const note = ":::note{id=n0 section=s}\nAbove.\n:::\n\n";
    expect(parseDoc(head + note + body, "d.md").errors).toEqual([]);
    expect(kinds(head + body, head + note + body)).toEqual(["added n0"]);
    expect(kinds(head + body, head + "\n\n\n\n" + body)).toEqual([]);
  });
  it("2: a cite_state flip or a was stamp alone is not a change", () => {
    const ev = (extra: string) => head + `:::claim{id=c1 section=s}\nA.\n:::\n\n:::evidence{id=e1 for=c1 section=s src="repo:a.ts#L1-L2"${extra}}\nText.\n:::\n`;
    expect(parseDoc(ev(" cite_state=ok"), "d.md").errors).toEqual([]);
    expect(kinds(ev(" cite_state=ok"), ev(" cite_state=drifted"))).toEqual([]);
    expect(kinds(ev(""), ev(" was=x"))).toEqual([]);
  });
  it("3: emoji and joiners survive plainMsg; the subject cleaner keeps a joiner inside a word without a space", () => {
    for (const t of ["We ❤️ checkout", "\u{1f469}‍\u{1f4bb}", "a‌b"]) expect(plainMsg(t)).toBe(t);
    expect(plainMsg("a‮b")).toBe("a?b");
    expect(plainMsg("a­b")).toBe("a?b");
    expect(cleanSubject("ab‍cd")).toBe("abcd");
    expect(cleanSubject("ab‌cd")).toBe("abcd");
    expect(cleanSubject("ab\u{e0041}cd")).toBe("abcd");
    expect(cleanSubject("ab️cd")).toBe("abcd");
    expect(cleanSubject("ab‮cd")).toBe("ab cd");
  });
  it("4: an unreadable version older than the oldest readable one makes the log truncated", () => {
    const log = buildChangelog([ct("c".repeat(40), "2026-12-03", doc("z")), ct("b".repeat(40), "2026-12-02", doc("y")), { sha: "a".repeat(40), day: "2026-12-01", text: null }]);
    expect(log.truncated).toBe(true);
    expect(log.commits.map((c) => c.sha[0])).toEqual(["c"]);
    const mid = buildChangelog([ct("c".repeat(40), "2026-12-03", doc("z")), { sha: "b".repeat(40), day: "2026-12-02", text: null }, ct("a".repeat(40), "2026-12-01", doc("y"))]);
    expect(mid.truncated).toBe(false);
  });
  it("5: serve keeps a complete log until the last commit changes, and never keeps a cut one", () => {
    let calls = 0, head = "a".repeat(40), cut = false;
    const get = changelogCache((): Changelog => { calls++; return { commits: [], byRecord: new Map(), truncated: cut }; }, () => head);
    get("f.md"); get("f.md");
    expect(calls).toBe(1);
    head = "b".repeat(40); get("f.md");
    expect(calls).toBe(2);
    cut = true; head = "c".repeat(40);
    get("f.md"); get("f.md"); get("f.md");
    expect(calls).toBe(5);
    expect(changelogCache(() => EMPTY_LOG, () => null)("f.md")).toBeUndefined();
  });
});
const EMPTY_LOG: Changelog = { commits: [], byRecord: new Map(), truncated: false };
