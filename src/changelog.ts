// Git change log: what changed in each record of one doc, commit by commit, read from `git log` on the doc file.
// The pure core (buildChangelog) takes commits of [sha, day, doc text] and compares each record's content hash
// (changeHash: everything a reader sees, never status or stamps) with the commit before it. The thin reader
// (readChangelog) asks git for those texts. Read-only: nothing is written to the doc, the repo or the index (no lock,
// no refresh), no author or email is ever asked for, and no failure is an error: no git, no repo, no history is an
// empty log, and a cap or a timeout is a log flagged `truncated`.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, sep } from "node:path";
import { deniedSegment, inSystemSecrets } from "./cite-shape.js";
import { parseDoc } from "./parse.js";
import { isHiddenChar, plainMsg, type DocRecord } from "./records.js";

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
  /** The history was longer than a cap (commits, bytes, time): the oldest version read is only the starting point and is not listed. */
  truncated: boolean;
}
/** `text` is null when that version could not be read (git failed, the file was deleted there): it is skipped. */
export interface CommitText { sha: string; day: string; subject?: string; text: string | null }

export const MAX_COMMITS = 200;
export const MAX_BYTES = 2_000_000;
export const MAX_TOTAL_BYTES = 20_000_000;
export const BUDGET_MS = 10_000;
export const SUBJECT_MAX = 80;
/** The commits the page marks by default. */
export const DEFAULT_RECENT = 5;
export const EMPTY: Changelog = { commits: [], byRecord: new Map(), truncated: false };
const cutLog = (): Changelog => ({ commits: [], byRecord: new Map(), truncated: true });

/**
 * A commit subject as plain text: hidden characters dropped, a word with an at sign (any width, found after NFKC
 * folding) replaced, the login before the slash in a merge's "from login/branch" replaced, capped. One pass, no
 * backtracking pattern.
 */
export function cleanSubject(s: string): string {
  let out = "";
  for (const ch of s.length > 2000 ? s.slice(0, 2000) : s) {
    const c = ch.codePointAt(0) as number;
    // Joiners, variation selectors and tag characters are dropped without a space (a word stays one word); other hidden marks break the word.
    if (c === 0x200c || c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0xe0000 && c <= 0xe007f)) continue;
    out += isHiddenChar(c) ? " " : ch;
  }
  const words: string[] = [];
  for (const w of out.split(" ")) {
    if (w === "") continue;
    if (w.normalize("NFKC").includes("@")) words.push("[email]");
    else if (words[words.length - 1] === "from" && w.includes("/")) words.push(`[user]${w.slice(w.indexOf("/"))}`);
    else words.push(w);
  }
  const joined = words.join(" ");
  return joined.length > SUBJECT_MAX ? `${[...joined].slice(0, SUBJECT_MAX - 1).join("")}…` : joined;
}

const STAMPS = new Set(["approved_by", "approved_on", "cite_hash", "cite_on", "cite_state", "doc-hash", "doc-on", "image-hash", "was"]);
/** What a reader sees of a record: everything but its status, its approval and check stamps, and where it sits in the file. */
export function changeHash(r: DocRecord): string {
  const { status: _status, extra, ...rest } = r;
  const kept: Record<string, string> = {};
  for (const k of Object.keys(extra).sort()) if (!STAMPS.has(k)) kept[k] = extra[k] as string;
  return createHash("sha1").update(JSON.stringify(rest, (k, v) => (k === "line" || k === "endLine" ? undefined : v))).update("\0").update(JSON.stringify(kept)).digest("hex").slice(0, 12);
}

type Hashes = Map<string, { hash: string; order: number }>;
/** Id to content hash of the records a reader sees, or null when this version of the doc does not parse or cannot be read. */
function hashes(text: string | null): Hashes | null {
  if (text === null) return null;
  let parsed;
  try { parsed = parseDoc(text, "doc.md", { budgetMs: 3_000 }); } catch { return null; }
  if (parsed.errors.length) return null;
  const m: Hashes = new Map();
  parsed.doc.records.forEach((r, order) => { if (r.visibility !== "hidden") m.set(r.id, { hash: changeHash(r), order }); });
  return m;
}

/**
 * Per-record changes from commits given newest first. A version that does not parse or could not be read is skipped
 * (it would read as everything removed); a good one is compared with the next good one before it. Versions are read
 * newest first and reading stops at `deadline` (a time in ms), which marks the log truncated. With `truncated`, the
 * oldest good version is only the starting point for the one after it and is not listed.
 */
export function buildChangelog(commits: CommitText[], opts: { truncated?: boolean; deadline?: number } = {}): Changelog {
  let truncated = !!opts.truncated;
  const good: { c: CommitText; h: Hashes }[] = [];
  let lastGood = -1, stopped = false;
  for (let i = 0; i < commits.length; i++) {
    const c = commits[i] as CommitText;
    if (opts.deadline !== undefined && Date.now() >= opts.deadline) { truncated = true; stopped = true; break; }
    const h = hashes(c.text);
    if (h) { good.push({ c, h }); lastGood = i; }
  }
  // Versions older than the oldest readable one cannot be compared with it: it is the starting point, not "all New".
  if (!stopped && lastGood >= 0 && lastGood < commits.length - 1) truncated = true;
  const out: LogCommit[] = [];
  for (let i = good.length - 1; i >= 0; i--) {
    const { c, h } = good[i] as { c: CommitText; h: Hashes };
    if (truncated && i === good.length - 1) continue;
    const base: Hashes = good[i + 1]?.h ?? new Map();
    const changes: Change[] = [];
    for (const [id, v] of [...h.entries()].sort((a, b) => a[1].order - b[1].order)) {
      const was = base.get(id);
      if (!was) changes.push({ kind: "added", id });
      else if (was.hash !== v.hash) changes.push({ kind: "changed", id });
    }
    for (const id of base.keys()) if (!h.has(id)) changes.push({ kind: "removed", id });
    out.push({ sha: c.sha, day: c.day, subject: cleanSubject(c.subject ?? ""), changes });
  }
  // Built oldest to newest above, so the newest commit is last.
  out.reverse();
  const byRecord = new Map<string, { index: number; kind: "added" | "changed" }>();
  out.forEach((c, index) => { for (const x of c.changes) if (x.kind !== "removed" && !byRecord.has(x.id)) byRecord.set(x.id, { index, kind: x.kind }); });
  return { commits: out, byRecord, truncated };
}

/** One machine line per change: `<sha7> <day> <added|changed|removed> <id>`. */
export function changeLines(log: Changelog): string[] {
  return log.commits.flatMap((c) => c.changes.map((x) => `${c.sha.slice(0, 7)} ${c.day} ${x.kind} ${plainMsg(x.id)}`));
}

export interface ReadOptions { maxCommits?: number; maxBytes?: number; maxTotalBytes?: number; budgetMs?: number }

const GIT = ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "-c", "log.showSignature=false", "-c", "protocol.allow=never", "--literal-pathspecs"];
const SHA = /^[0-9a-f]{40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The environment git runs in: nothing inherited that starts with GIT_ (a GIT_DIR or GIT_WORK_TREE would point it at another repository), and nothing that can fetch, prompt or lock. */
function gitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.toUpperCase().startsWith("GIT_")) env[k] = v;
  return { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" };
}

/** Does a path hold a folder nobody's doc should be read from: a secrets folder, a denied segment, or home and its parents. */
function refusedPlace(real: string): boolean {
  if (inSystemSecrets(real)) return true;
  if (real.split(sep).some((s) => s !== "" && deniedSegment(s))) return true;
  let home: string | undefined;
  try { home = realpathSync.native(homedir()); } catch { home = undefined; }
  const dir = dirname(real);
  return dir === sep || (home !== undefined && (dir === home || home.startsWith(dir + sep)));
}

/** The folder and name of a plain, readable doc file that is fit to read git history for, or null. */
function place(file: string, maxBytes: number): { dir: string; name: string } | null {
  let fd: number | undefined;
  try {
    const real = realpathSync.native(file);
    if (refusedPlace(real)) return null;
    // Look before trusting the name: a pipe, a device, a second name for the file (hard link) or a swapped file is not read.
    fd = openSync(real, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    const st = fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size > maxBytes) return null;
    return { dir: dirname(real), name: basename(real) };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* nothing to do */ }
  }
}

type GitRun = { ok: true; out: Buffer } | { ok: false; late: boolean };
function runGit(dir: string, args: string[], limit: number, deadline: number): GitRun {
  const left = deadline - Date.now();
  if (left <= 0) return { ok: false, late: true };
  try {
    const out = execFileSync("git", ["-C", dir, ...GIT, ...args], { timeout: Math.min(left, 5_000), maxBuffer: limit, stdio: ["ignore", "pipe", "ignore"], env: gitEnv() });
    return { ok: true, out };
  } catch (e) {
    const x = e as NodeJS.ErrnoException & { signal?: string };
    // A timeout or an answer over the buffer is a cut, not an absence.
    return { ok: false, late: x.code === "ETIMEDOUT" || x.code === "ENOBUFS" || x.signal === "SIGTERM" || Date.now() >= deadline };
  }
}

/**
 * The last commit that touched the doc, or null: a cheap key for a cache of the log (the log only changes when a
 * commit touches the file). Same guards as readChangelog.
 */
export function fileHead(file: string, opts: { maxBytes?: number } = {}): string | null {
  const at = place(file, opts.maxBytes ?? MAX_BYTES);
  if (!at) return null;
  const r = runGit(at.dir, ["log", "-n", "1", "--no-color", "--format=%H", "--", at.name], 1_000, Date.now() + 2_000);
  const sha = r.ok ? r.out.toString("utf8").trim() : "";
  return SHA.test(sha) ? sha : null;
}

/**
 * A cache of the log for a page that is drawn on every load (serve). It reads again only when `headOf` (the last commit
 * touching the file) changes, and never keeps a truncated result: a cap or a timeout may not hold next time.
 */
export function changelogCache(read: (file: string) => Changelog = (f) => readChangelog(f, { budgetMs: 3_000 }), headOf: (file: string) => string | null = fileHead): (file: string) => Changelog | undefined {
  let key = "", kept: Changelog | undefined;
  return (file) => {
    const head = headOf(file);
    if (head === null) return undefined;
    const k = `${file}\0${head}`;
    if (kept && key === k) return kept;
    const log = read(file);
    if (log.truncated) { kept = undefined; return log; }
    key = k; kept = log;
    return log;
  };
}

/**
 * The change log of a doc inside a git repository. Never throws and never reports a path: anything that is not a plain
 * file in a repository with history gives an empty log. At most `maxCommits` commits (200), `maxBytes` a version,
 * `maxTotalBytes` in all (20 MB) and `budgetMs` for the whole read; past a cap, or when git times out, the log says
 * `truncated`.
 */
export function readChangelog(file: string, opts: ReadOptions = {}): Changelog {
  const max = Math.max(1, Math.floor(opts.maxCommits ?? MAX_COMMITS));
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  const maxTotal = opts.maxTotalBytes ?? MAX_TOTAL_BYTES;
  const deadline = Date.now() + (opts.budgetMs ?? BUDGET_MS);
  try {
    const at = place(file, maxBytes);
    if (!at) return EMPTY;
    // One more than the cap: the extra commit is the starting point the oldest listed commit is compared with.
    // -z with %x00 between fields: a subject cannot hold a NUL, so it cannot forge a field or a commit.
    const listed = runGit(at.dir, ["log", "-z", "-n", String(max + 1), "--no-color", "--no-renames", "--format=%H%x00%cs%x00%s", "--", at.name], 4_000_000, deadline);
    if (!listed.ok) return listed.late ? cutLog() : EMPTY;
    const parts = listed.out.toString("utf8").split("\u0000");
    if (parts[parts.length - 1] === "") parts.pop();
    if (parts.length % 3 !== 0) return EMPTY;
    const rows: { sha: string; day: string; subject: string }[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < parts.length; i += 3) {
      const sha = (parts[i] as string).replace(/^\n+/, ""), day = parts[i + 1] as string;
      if (!SHA.test(sha) || !DAY.test(day) || seen.has(sha)) return EMPTY;
      seen.add(sha);
      rows.push({ sha, day, subject: parts[i + 2] as string });
    }
    if (!rows.length) return EMPTY;
    let cut = rows.length > max;
    const texts: CommitText[] = [];
    let total = 0;
    for (const r of rows) {
      if (total >= maxTotal) { cut = true; break; }
      const blob = runGit(at.dir, ["cat-file", "blob", `${r.sha}:./${at.name}`], maxBytes, deadline);
      if (!blob.ok && blob.late) { cut = true; break; }
      if (blob.ok) total += blob.out.length;
      texts.push({ ...r, text: blob.ok ? blob.out.toString("utf8") : null });
    }
    return buildChangelog(texts, { truncated: cut, deadline });
  } catch {
    return EMPTY;
  }
}
