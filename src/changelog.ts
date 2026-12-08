// Git change log: what changed in each record of one doc, commit by commit, read from `git log` on the doc file.
// The pure core (buildChangelog) takes commits of [sha, day, doc text] and compares each record's content hash
// (recordHash, the one the page and comment anchors use) with the commit before it. The thin reader (readChangelog)
// asks git for those texts. Read-only: nothing is written to the doc, the repo or the index (no lock, no refresh),
// no author or email is ever asked for, and no failure is an error: no git, no repo, no history is an empty log.
import { execFileSync } from "node:child_process";
import { closeSync, constants, fstatSync, openSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, sep } from "node:path";
import { deniedSegment, inSystemSecrets } from "./cite-shape.js";
import { parseDoc } from "./parse.js";
import { recordHash } from "./render.js";

export type ChangeKind = "added" | "changed" | "removed";
export interface Change { kind: ChangeKind; id: string }
export interface LogCommit {
  /** Full 40-hex sha. The page and the command show the first 7. */
  sha: string;
  /** YYYY-MM-DD, the commit's own day. */
  day: string;
  /** Plain text, at most SUBJECT_MAX characters, controls and email-like words removed. Never an author. */
  subject: string;
  changes: Change[];
}
export interface Changelog {
  /** Newest first. */
  commits: LogCommit[];
  /** Each record's newest add or change: the index into `commits` (0 is the newest commit). Removed records are not here. */
  byRecord: Map<string, { index: number; kind: "added" | "changed" }>;
  /** The history was longer than the cap (or the time ran out): the oldest commit read is only the starting point and is not listed. */
  truncated: boolean;
}
export interface CommitText { sha: string; day: string; subject?: string; text: string }

export const MAX_COMMITS = 200;
export const MAX_BYTES = 2_000_000;
export const BUDGET_MS = 10_000;
export const SUBJECT_MAX = 80;
/** The commits the page marks by default. */
export const DEFAULT_RECENT = 5;
export const EMPTY: Changelog = { commits: [], byRecord: new Map(), truncated: false };

/** A commit subject as plain text: control, bidi and zero-width characters dropped, a word with an at sign replaced (an address), capped. One pass, no backtracking pattern. */
export function cleanSubject(s: string): string {
  let out = "";
  for (const ch of s.length > 2000 ? s.slice(0, 2000) : s) {
    const c = ch.codePointAt(0) as number;
    const bad = c < 32 || (c >= 127 && c <= 159) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0x200b || c === 0x200c || c === 0x200d || c === 0x2060 || c === 0xfeff;
    out += bad ? " " : ch;
  }
  const words: string[] = [];
  for (const w of out.split(" ")) if (w !== "") words.push(w.includes("@") ? "[email]" : w);
  const joined = words.join(" ");
  return joined.length > SUBJECT_MAX ? `${[...joined].slice(0, SUBJECT_MAX - 1).join("")}…` : joined;
}

/** Id to content hash of the records a reader sees, or null when this version of the doc does not parse. */
function hashes(text: string): Map<string, { hash: string; order: number }> | null {
  let parsed;
  try { parsed = parseDoc(text, "doc.md", { budgetMs: 3_000 }); } catch { return null; }
  if (parsed.errors.length) return null;
  const m = new Map<string, { hash: string; order: number }>();
  parsed.doc.records.forEach((r, order) => { if (r.visibility !== "hidden") m.set(r.id, { hash: recordHash(r), order }); });
  return m;
}

/**
 * Per-record changes from commits given newest first. A version that does not parse is skipped (it would read as
 * everything removed); the next good one is compared with the last good one. With `truncated`, the last commit given is
 * only the starting point for the one before it and is not listed.
 */
export function buildChangelog(commits: CommitText[], opts: { truncated?: boolean } = {}): Changelog {
  const truncated = !!opts.truncated;
  const parsed = commits.map((c) => ({ c, h: hashes(c.text) }));
  const out: LogCommit[] = [];
  // Walk oldest to newest so each good version is compared with the last good one before it.
  let prev: Map<string, { hash: string; order: number }> | null = null;
  const lastIdx = commits.length - 1;
  for (let i = lastIdx; i >= 0; i--) {
    const { c, h } = parsed[i] as { c: CommitText; h: Map<string, { hash: string; order: number }> | null };
    if (!h) continue;
    const base = prev ?? new Map();
    const changes: Change[] = [];
    const now = [...h.entries()].sort((a, b) => a[1].order - b[1].order);
    for (const [id, v] of now) {
      const was = base.get(id);
      if (!was) changes.push({ kind: "added", id });
      else if (was.hash !== v.hash) changes.push({ kind: "changed", id });
    }
    for (const id of base.keys()) if (!h.has(id)) changes.push({ kind: "removed", id });
    prev = h;
    if (truncated && i === lastIdx) continue;
    out.push({ sha: c.sha, day: c.day, subject: cleanSubject(c.subject ?? ""), changes });
  }
  out.reverse();
  const byRecord = new Map<string, { index: number; kind: "added" | "changed" }>();
  out.forEach((c, index) => { for (const x of c.changes) if (x.kind !== "removed" && !byRecord.has(x.id)) byRecord.set(x.id, { index, kind: x.kind }); });
  return { commits: out, byRecord, truncated };
}

/** One machine line per change: `<sha7> <day> <added|changed|removed> <id>`. */
export function changeLines(log: Changelog): string[] {
  const clean = (s: string) => [...s].map((ch) => { const c = ch.codePointAt(0) as number; return c <= 32 || (c >= 127 && c <= 159) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0x200b || c === 0xfeff ? "?" : ch; }).join("");
  return log.commits.flatMap((c) => c.changes.map((x) => `${c.sha.slice(0, 7)} ${c.day} ${x.kind} ${clean(x.id)}`));
}

export interface ReadOptions { maxCommits?: number; maxBytes?: number; budgetMs?: number }

const GIT = ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "-c", "log.showSignature=false", "--literal-pathspecs"];
const SHA = /^[0-9a-f]{40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Does a path hold a folder nobody's doc should be read from: a secrets folder, a denied segment, or home and its parents. */
function refusedPlace(real: string): boolean {
  if (inSystemSecrets(real)) return true;
  if (real.split(sep).some((s) => s !== "" && deniedSegment(s))) return true;
  let home: string | undefined;
  try { home = realpathSync.native(homedir()); } catch { home = undefined; }
  const dir = dirname(real);
  return dir === sep || (home !== undefined && (dir === home || home.startsWith(dir + sep)));
}

/**
 * The change log of a doc inside a git repository. Never throws and never reports a path: anything that is not a plain
 * file in a repository with history gives an empty log. At most `maxCommits` commits (200), `maxBytes` per version, and
 * `budgetMs` for the whole read; past a cap the log says `truncated`.
 */
export function readChangelog(file: string, opts: ReadOptions = {}): Changelog {
  const max = Math.max(1, Math.floor(opts.maxCommits ?? MAX_COMMITS));
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  const deadline = Date.now() + (opts.budgetMs ?? BUDGET_MS);
  let fd: number | undefined;
  let late = false;
  try {
    const real = realpathSync.native(file);
    if (refusedPlace(real)) return EMPTY;
    // Look before trusting the name: a pipe, a device, a second name for the file (hard link) or a swapped file is not read.
    fd = openSync(real, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    const st = fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size > maxBytes) return EMPTY;
    const dir = dirname(real), name = basename(real);
    const git = (args: string[], limit: number): Buffer | null => {
      const left = deadline - Date.now();
      if (left <= 0) { late = true; return null; }
      try {
        return execFileSync("git", ["-C", dir, ...GIT, ...args], { timeout: Math.min(left, 5_000), maxBuffer: limit, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" } });
      } catch { return null; }
    };
    // One more than the cap: the extra commit is the starting point the oldest listed commit is compared with.
    const listed = git(["log", "-n", String(max + 1), "--no-color", "--no-renames", "--format=%H%x1f%cs%x1f%s%x1e", "--", name], 4_000_000);
    if (!listed) return late ? { commits: [], byRecord: new Map(), truncated: true } : EMPTY;
    const rows: { sha: string; day: string; subject: string }[] = [];
    for (const rec of listed.toString("utf8").split("\u001e")) {
      const [sha, day, ...rest] = rec.replace(/^\n+/, "").split("\u001f");
      if (sha !== undefined && SHA.test(sha) && day !== undefined && DAY.test(day)) rows.push({ sha, day, subject: rest.join(" ") });
    }
    if (!rows.length) return EMPTY;
    let cut = rows.length > max;
    const texts: CommitText[] = [];
    for (const r of rows) {
      const blob = git(["cat-file", "blob", `${r.sha}:./${name}`], maxBytes);
      if (late && !blob) { cut = true; break; }
      texts.push({ ...r, text: blob ? blob.toString("utf8") : "" });
    }
    if (texts.length < rows.length) cut = true;
    return buildChangelog(texts, { truncated: cut });
  } catch {
    return EMPTY;
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* nothing to do */ }
  }
}
