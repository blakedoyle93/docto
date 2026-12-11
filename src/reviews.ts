// The reviews/ folder next to a doc: which doc a review belongs to, reading the folder without letting one bad file
// hide the rest, and the changes the server and the CLI make to a review. Nothing here rewrites a file it only reads.
import { closeSync, constants as fsConstants, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { restatus, type Reply } from "./answer.js";

/**
 * A proposed edit carried by a comment or an ask: `base` is the record hash it was written against, `before` and `after`
 * plain markdown bodies (a table: the whole pipe table). One object for a reader and for the agent: a reader writes theirs
 * with a new comment; the agent adds one to an open comment or ask (`reviews suggest`, by "agent"), so ask and answer are one thread.
 */
export interface Suggestion {
  v: 1;
  kind: "text" | "table";
  base: string;
  before: string;
  after: string;
  /** "agent" when an agent wrote it as its answer. Absent: the person who wrote the comment. */
  by?: "agent";
}

/** The kinds a suggestion may sit on: a comment (a reader's own, or the agent's answer to it) and the author's Simpler and More detail asks (the agent's answer). */
export const SUGGEST_KINDS: readonly string[] = ["comment", "simpler", "more-detail"];

export interface Review {
  id: string;
  /** The doc this review belongs to: see docIdOf. Absent on files written before reviews were scoped. */
  doc: string;
  created: string;
  reader: string;
  /** Only on reviews written before the one view. New reviews carry none; an old one keeps it as stored. */
  lens?: string;
  kind: string;
  text: string;
  status: string;
  /** A comment that is a remark, not a request: it never counts as open. Absent (the default, and every older file) means it needs action. Only on kind comment. */
  fyi?: boolean;
  /** A proposed change to the record's text (see Suggestion), on the kinds in SUGGEST_KINDS. Accepting it is the author's own action, never an approval. */
  suggestion?: Suggestion;
  outdated?: boolean;
  /** When the thread was last resolved (ISO), stamped by patchReview; taken off when it is reopened. Older files have none. */
  resolved_on?: string;
  /** Who resolved it, when the caller knew (the CLI's and MCP's `by`). The page's PATCH carries no name, so a page resolve has none. */
  resolved_by?: string;
  /** Thread replies from the doc author (or anyone), oldest first. */
  replies?: { ts: string; by: string; text: string; /** HMAC under the listen key, only on a reply the author filed from their own page. */ sig?: string }[];
  /** Proposed records from /ask. Absent on a plain saved ask. */
  reply?: Reply;
  /** Set when an answer was tried and did not arrive: a short code (timeout, provider, job-not-queued, failed). For the author only. */
  answerError?: string;
  /** The id a page gave a comment it kept while the server was away: sending it again with the same id saves nothing new. */
  clientId?: string;
  /** Only on kind "reply": the id of the thread (a note or a walkthrough) the reply answers. Signed with the note. */
  to?: string;
  /** "author" when the note was filed from the author's own page (author token on the POST). `docto listen` reports only these. */
  via?: string;
  /** HMAC of the note under the key in ~/.docto: without a valid one, `via` is only a claim. */
  via_sig?: string;
  /**
   * A comment placed from a reader's recording (Reader Record, pick 2): held until the author keeps or drops it. A held review is
   * kept out of `mine` (ReviewSet.held), so no page, count, inbox, list or build sees it until then.
   */
  held?: boolean;
  /** Where a comment placed from a recording came from: the recording's id and the whole second it was said at. */
  from?: { walkthrough: string; t: number };
  /** Set on a review brought in with `reviews import`: a hash of what was imported, so the same export is not added twice. */
  imported?: string;
  /** Only on the copy the server sends an author: this review has no doc field and the folder holds several docs. */
  unassigned?: boolean;
  anchor: {
    recordId: string;
    quote: string;
    prefix: string;
    suffix: string;
    scope: string;
    recordHash: string;
    /** Key of the element of the record the comment is about (see elements.ts). Absent on a text or whole-record ask. */
    element?: string;
  };
}

/** How an agent signs a reply over MCP: "<name> (agent)". Such a reply does not count as the author's answer. */
export const AGENT_SIGN = " (agent)";
export const isAgentReply = (by: string): boolean => by.endsWith(AGENT_SIGN);

export const REVIEW_STATUSES =["pending", "discarded", "approved", "resolved"] as const;
export const MAX_REPLIES = 200;

function namesIn(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
/** Two names that a case-insensitive disk would call the same file. */
const fold = (s: string) => s.normalize("NFC").toLowerCase();
function sameFile(a: string, b: string): boolean {
  try {
    const x = statSync(a), y = statSync(b);
    return x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

/**
 * The id of a doc, as written in a review's `doc` field: the name of the markdown file as the folder lists it
 * ("problem-doc.md"), not as it was typed. On a disk that ignores case, `ONE.md` typed for `one.md` is the same file
 * and so the same id. This is the one place it is defined. Reviews live in the reviews/ folder beside the doc, so the
 * name is enough to tell two docs in one folder apart. Renaming the doc file leaves its reviews under the old id:
 * `check` says so and `reviews adopt` re-attaches them.
 */
export function docIdOf(file: string): string {
  const base = basename(file);
  const names = namesIn(dirname(file));
  if (names.includes(base)) return base;
  const hits = names.filter((n) => fold(n) === fold(base));
  return hits.length === 1 && sameFile(file, join(dirname(file), hits[0] as string)) ? (hits[0] as string) : base;
}

/** A doc id is a plain file name: no path, no control characters. */
export function isDocId(id: string): boolean {
  return id.length > 0 && id.length <= 255 && id === basename(id) && id !== "." && id !== ".." && !/[\u0000-\u001f\u007f\\/]/.test(id);
}

export function reviewsDirOf(file: string): string {
  return join(dirname(file), "reviews");
}

/** A review file is `<id>.json`, and the id is one the server makes: ask-20261206T140201-a1b2c3. Any other name is not read as a review. */
const FILE_ID = /^ask-\d{8}T\d{6}-[a-z0-9]{4,12}$/;
export function isReviewFileId(id: string): boolean {
  return FILE_ID.test(id);
}

export interface ReviewSet {
  /** This doc's reviews, oldest first. */
  mine: Review[];
  /** Reviews with no doc field, when the folder holds more than one doc: nobody's until the author says. */
  unassigned: Review[];
  /** Other docs' reviews in the same folder, counted per doc id. Never shown, never touched. */
  others: Map<string, number>;
  /** The ids in `others` that name no file in the folder: a doc that was renamed or removed. */
  gone: string[];
  /** Files that are not a review this version can read, each with the reason. */
  unreadable: { name: string; reason: string }[];
  /** This doc's held comments (placed from a reader's recording, not yet kept by the author), oldest first. Never in `mine`. */
  held: Review[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * One review file's content as a Review, or the reason it cannot be one. Missing optional fields get a default,
 * unknown fields are kept, and a field of the wrong type makes the file unreadable rather than half-read.
 */
export function readReview(raw: unknown, id: string): Review | string {
  if (!isObj(raw)) return "not a JSON object";
  if (raw.id !== id) return "the id inside does not match the file name";
  if (typeof raw.kind !== "string" || !raw.kind) return "no kind";
  if (!isObj(raw.anchor)) return "no anchor";
  if (typeof raw.anchor.recordId !== "string" || !raw.anchor.recordId) return "the anchor names no record";
  const text = (o: Record<string, unknown>, k: string, where = ""): string | null => (o[k] === undefined || typeof o[k] === "string" ? null : `${where}${k} is not text`);
  for (const k of ["doc", "created", "reader", "lens", "text", "status", "imported", "answerError", "clientId", "via", "via_sig", "to", "resolved_on", "resolved_by"]) {
    const bad = text(raw, k);
    if (bad) return bad;
  }
  if (raw.fyi !== undefined && typeof raw.fyi !== "boolean") return "fyi is not true or false";
  if (raw.held !== undefined && typeof raw.held !== "boolean") return "held is not true or false";
  if (raw.from !== undefined && !(isObj(raw.from) && typeof raw.from.walkthrough === "string" && typeof raw.from.t === "number" && Number.isFinite(raw.from.t))) return "from has the wrong shape";
  for (const k of ["quote", "prefix", "suffix", "scope", "recordHash", "element"]) {
    const bad = text(raw.anchor, k, "anchor.");
    if (bad) return bad;
  }
  if (raw.suggestion !== undefined) {
    const g = raw.suggestion;
    if (!SUGGEST_KINDS.includes(raw.kind) || !isObj(g) || g.v !== 1 || (g.kind !== "text" && g.kind !== "table") || typeof g.base !== "string" || typeof g.before !== "string" || typeof g.after !== "string" || (g.by !== undefined && g.by !== "agent")) return "suggestion has the wrong shape";
  }
  if (raw.replies !== undefined && !(Array.isArray(raw.replies) && raw.replies.every((r) => isObj(r) && typeof r.text === "string" && (r.by === undefined || typeof r.by === "string") && (r.ts === undefined || typeof r.ts === "string") && (r.sig === undefined || typeof r.sig === "string")))) {
    return "replies is not a list of replies";
  }
  if (raw.reply !== undefined) {
    const rp = raw.reply;
    const ok = isObj(rp) && typeof rp.outcome === "string" && Array.isArray(rp.records) && rp.records.every((x) => isObj(x) && typeof x.type === "string" && typeof x.body === "string" && typeof x.status === "string" && Array.isArray(x.cites) && x.cites.every((c) => typeof c === "string"));
    if (!ok) return "reply has the wrong shape";
  }
  const a = raw.anchor;
  const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
  const quote = s(a.quote);
  const out = {
    ...raw,
    id,
    created: s(raw.created),
    reader: s(raw.reader),
    kind: raw.kind,
    text: s(raw.text),
    // A status this version does not know (an older file's "open", a typo) is an open review, never a new state.
    status: (REVIEW_STATUSES as readonly string[]).includes(s(raw.status)) ? s(raw.status) : "pending",
    anchor: { ...a, recordId: a.recordId, quote, prefix: s(a.prefix), suffix: s(a.suffix), scope: s(a.scope, quote ? "passage" : "record"), recordHash: s(a.recordHash) },
  } as unknown as Review;
  if (raw.replies) out.replies = (raw.replies as Record<string, unknown>[]).map((r) => ({ ...r, ts: s(r.ts), by: s(r.by, "author"), text: r.text as string }));
  // fyi means something on a comment only: on an ask it would hide a question from the author's inbox.
  if (out.kind !== "comment") delete out.fyi;
  return out;
}

/** Markdown files in the folder that look like docs (frontmatter with a title). Used only to decide who an unlabelled review belongs to. */
function docsIn(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names.filter((n) => {
    if (!n.endsWith(".md")) return false;
    try {
      const head = readFileSync(join(dir, n), "utf8").slice(0, 4000).replace(/^\uFEFF/, "");
      const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(head);
      return Boolean(m && /^title:/m.test(m[1] as string));
    } catch {
      return false;
    }
  });
}

/**
 * Everything in reviews/ sorted by whose it is. A review with a `doc` field belongs to that doc and no other.
 * One without belongs to this doc when it is the only doc in the folder, else it is unassigned.
 */
/** How many review files have been read and parsed: lets a test see that an unchanged folder is not read again. */
export const loadStats = { parsed: 0 };

/** What the folder looked like when it was last read: every review file's name, size and time, and the docs beside it. */
function signature(file: string): string {
  const parts: string[] = [];
  const stat = (p: string) => {
    try {
      const s = statSync(p);
      return `${s.size}.${s.mtimeMs}`;
    } catch {
      return "-";
    }
  };
  const dir = reviewsDirOf(file);
  parts.push(stat(dir), stat(dirname(file)));
  for (const n of namesIn(dir).sort()) if (n.endsWith(".json")) parts.push(`${n}:${stat(join(dir, n))}`);
  for (const n of namesIn(dirname(file)).sort()) if (n.endsWith(".md")) parts.push(`${n}:${stat(join(dirname(file), n))}`);
  return parts.join("|");
}
const cache = new Map<string, { sig: string; set: ReviewSet }>();
/**
 * loadReviews for a page load: the folder is listed and its files' sizes and times compared, and only when something
 * changed (a file, the folder, a doc beside it) is anything read again. The result is shared: do not change it.
 */
export function loadReviewsCached(file: string): ReviewSet {
  const sig = signature(file);
  const hit = cache.get(file);
  if (hit && hit.sig === sig) return hit.set;
  const set = loadReviews(file);
  // Kept only if nothing moved while it was being read.
  if (signature(file) === sig) cache.set(file, { sig, set });
  else cache.delete(file);
  return set;
}

/**
 * How much the reviews folder holds: files that are reviews, and bytes of everything directly in it. This doc's held comments (from a
 * reader's recording, not yet kept) are counted apart in `held`, and not in files or bytes: they have their own cap (reader-record.ts HELD_MAX).
 */
export function reviewsFolderSize(file: string): { files: number; bytes: number; held: { files: number; bytes: number } } {
  const dir = reviewsDirOf(file);
  const heldNames = new Set(loadReviewsCached(file).held.map((r) => `${r.id}.json`));
  let files = 0, bytes = 0, hf = 0, hb = 0;
  for (const n of namesIn(dir)) {
    try {
      const s = statSync(join(dir, n));
      if (!s.isFile()) continue;
      if (heldNames.has(n)) { hf++; hb += s.size; continue; }
      bytes += s.size;
      if (n.endsWith(".json")) files++;
    } catch {
      // Gone while we looked.
    }
  }
  return { files, bytes, held: { files: hf, bytes: hb } };
}

export function loadReviews(file: string): ReviewSet {
  const dir = reviewsDirOf(file);
  const me = docIdOf(file);
  const set: ReviewSet = { mine: [], unassigned: [], others: new Map(), gone: [], unreadable: [], held: [] };
  if (!existsSync(dir)) return set;
  const names = namesIn(dirname(file));
  let alone: boolean | null = null;
  for (const n of readdirSync(dir).sort()) {
    if (!n.endsWith(".json")) continue;
    const id = n.slice(0, -5);
    if (!isReviewFileId(id)) {
      set.unreadable.push({ name: n, reason: "the file name is not a review id" });
      continue;
    }
    let raw: unknown;
    loadStats.parsed++;
    try {
      raw = JSON.parse(readFileSync(join(dir, n), "utf8"));
    } catch (e) {
      set.unreadable.push({ name: n, reason: (e as NodeJS.ErrnoException).code ? "cannot be opened" : "not valid JSON" });
      continue;
    }
    const r = readReview(raw, id);
    if (typeof r === "string") {
      set.unreadable.push({ name: n, reason: r });
      continue;
    }
    // A held comment is only ever this doc's, and only in `held`: off every page and count until the author keeps it.
    if (r.held === true) {
      if (r.doc === me || (r.doc && fold(r.doc) === fold(me) && !names.includes(r.doc))) set.held.push(r);
      continue;
    }
    // A doc renamed only in case keeps its reviews: the old spelling is this doc's when it names no other file.
    if (r.doc === me || (r.doc && fold(r.doc) === fold(me) && !names.includes(r.doc))) set.mine.push(r);
    else if (r.doc) set.others.set(r.doc, (set.others.get(r.doc) ?? 0) + 1);
    else {
      if (alone === null) alone = docsIn(dirname(file)).filter((d) => d !== me).length === 0;
      (alone ? set.mine : set.unassigned).push(r);
    }
  }
  const order = (a: Review, b: Review) => (a.created === b.created ? a.id.localeCompare(b.id) : a.created.localeCompare(b.created));
  set.mine.sort(order);
  set.unassigned.sort(order);
  set.held.sort(order);
  const folded = new Set(names.map(fold));
  set.gone = [...set.others.keys()].filter((d) => !folded.has(fold(d))).sort();
  return set;
}

export interface Job {
  id: string;
  status: string;
  recordId: string;
  text: string;
}

/** Research jobs in reviews/jobs that belong to this doc: by their own `doc` field, else by the review they came from. */
export function loadJobs(file: string, set: ReviewSet = loadReviews(file)): Job[] {
  const dir = join(reviewsDirOf(file), "jobs");
  if (!existsSync(dir)) return [];
  const me = docIdOf(file);
  const mine = new Set(set.mine.map((r) => r.id));
  const elsewhere = set.others.size > 0 || set.unassigned.length > 0;
  const out: Job[] = [];
  for (const n of readdirSync(dir).sort()) {
    if (!n.endsWith(".json")) continue;
    let j: unknown;
    try {
      j = JSON.parse(readFileSync(join(dir, n), "utf8"));
    } catch {
      continue;
    }
    if (!isObj(j)) continue;
    // A job that names neither a doc nor a review is this doc's only when nothing in the folder belongs to anyone else.
    const own = typeof j.doc === "string" && j.doc ? j.doc === me : typeof j.review === "string" && j.review ? mine.has(j.review) : !elsewhere;
    if (!own) continue;
    const q = isObj(j.question) ? j.question : {};
    out.push({ id: String(j.id ?? n.slice(0, -5)), status: String(j.status ?? "queued"), recordId: String(q.recordId ?? ""), text: String(q.text ?? "") });
  }
  return out;
}

/** Writes through a temp file and a rename, so a reader never sees half a review. */
export function writeReview(file: string, review: Review): void {
  const dir = reviewsDirOf(file);
  mkdirSync(dir, { recursive: true });
  // A reviews folder that is a link could send the write anywhere: refused. The temp file is created new and never through a link.
  if (lstatSync(dir).isSymbolicLink()) throw new Error("the reviews folder is a symbolic link: not writing into it");
  const target = join(dir, `${review.id}.json`);
  const tmp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  const fd = openSync(tmp, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW, 0o644);
  try { writeSync(fd, `${JSON.stringify(review, null, 2)}\n`); } finally { closeSync(fd); }
  renameSync(tmp, target);
}

export type Found = { ok: true; review: Review } | { ok: false; error: string };

/**
 * One of this doc's reviews (or an unassigned one) by its id, or by the end of its id when that names exactly one.
 * `held`: look among the comments held from a reader's recording instead (the author's keep and drop); without it a held id is named as held.
 */
export function findReview(file: string, id: string, opts: { held?: boolean } = {}): Found {
  const set = loadReviews(file);
  const all = opts.held ? set.held : [...set.mine, ...set.unassigned];
  const exact = all.find((r) => r.id === id);
  if (exact) return { ok: true, review: exact };
  const ends = id.length >= 4 ? all.filter((r) => r.id.endsWith(id)) : [];
  if (ends.length === 1) return { ok: true, review: ends[0] as Review };
  if (ends.length > 1) return { ok: false, error: `"${id}" matches ${ends.length} reviews (${ends.map((r) => r.id).join(", ")}), give the whole id` };
  if (!opts.held && set.held.some((r) => r.id === id)) return { ok: false, error: `${id} is held from a reader's recording: the author keeps or drops it first` };
  const bad = set.unreadable.find((u) => u.name === `${id}.json`);
  if (bad) return { ok: false, error: `${bad.name} could not be read (${bad.reason})` };
  if (existsSync(join(reviewsDirOf(file), `${id}.json`))) return { ok: false, error: `${id} belongs to another doc, not ${docIdOf(file)}` };
  return { ok: false, error: `no review ${id} for ${docIdOf(file)}` };
}

const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const LOCK_WAIT_MS = 4000;
export const LOCK_STALE_MS = 15000;

/**
 * Runs fn while holding this review's lock file (reviews/<id>.lock), so the server and a CLI command, or two CLI
 * commands, cannot both read the review, change it and write it back over each other. A lock left by a process that
 * died is taken over after LOCK_STALE_MS. Waits up to `wait` ms for a live one, then gives up with an error.
 */
export function withReviewLock<T>(file: string, id: string, fn: () => T, wait = LOCK_WAIT_MS): T {
  const dir = reviewsDirOf(file);
  mkdirSync(dir, { recursive: true });
  const lock = join(dir, `${id}.lock`);
  const until = Date.now() + wait;
  for (;;) {
    try {
      const fd = openSync(lock, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      try {
        if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) {
          unlinkSync(lock);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > until) throw new Error(`${id} is being changed by another process, try again`);
      pause(20);
    }
  }
  try {
    return fn();
  } finally {
    try {
      unlinkSync(lock);
    } catch {
      // Already gone.
    }
  }
}

/**
 * The one way a saved review is changed: under its lock, read it again from disk, apply the change to what is there
 * now, write it. A change computed from an older copy can therefore never undo one made in between.
 * `who` says whether an unassigned review may be changed (the author) or only this doc's own.
 */
export function updateReview(file: string, id: string, change: (current: Review) => { ok: true; review: Review } | { ok: false; error: string }, who: "author" | "reader" = "author", wait = LOCK_WAIT_MS, opts: { held?: boolean } = {}): { ok: true; review: Review } | { ok: false; error: string; missing?: true } {
  return withReviewLock(file, id, () => {
    const set = loadReviews(file);
    // `held` (the author's Keep): only a comment still held from a reader's recording. Without it a held one is never reached.
    const current = opts.held ? (who === "author" ? set.held.find((r) => r.id === id) : undefined) : set.mine.find((r) => r.id === id) ?? (who === "author" ? set.unassigned.find((r) => r.id === id) : undefined);
    if (!current) return { ok: false as const, error: "no such review", missing: true as const };
    const next = change(current);
    if (!next.ok) return next;
    writeReview(file, next.review);
    return next;
  }, wait);
}

/**
 * The author's Drop on a comment held from a reader's recording: its file is removed, under its lock. It was never on a page or in a
 * count, so this is not a delete of anyone's comment. Anything not held (a kept one, another doc's) is refused.
 */
export function dropHeld(file: string, id: string, wait = LOCK_WAIT_MS): { ok: true } | { ok: false; error: string; missing?: true } {
  if (!isReviewFileId(id)) return { ok: false, error: "invalid review id" };
  return withReviewLock(file, id, () => {
    if (!loadReviews(file).held.some((r) => r.id === id)) return { ok: false as const, error: "no such held comment", missing: true as const };
    unlinkSync(join(reviewsDirOf(file), `${id}.json`));
    return { ok: true as const };
  }, wait);
}

export interface ReviewPatch {
  status?: string;
  /** true marks a comment FYI; false takes the mark off (the key is removed). Comments only. */
  fyi?: boolean;
  outdated?: boolean;
  reply?: { by: string; text: string };
  /** Who resolves, with status "resolved": kept as resolved_by. */
  resolvedBy?: string;
}

/** The one place a review changes after it is made: status, the outdated mark, a reply on the thread. Returns the new review, or why not. */
export function patchReview(current: Review, patch: ReviewPatch, now = new Date()): { ok: true; review: Review } | { ok: false; error: string } {
  // A suggestion is applied or declined by the author, never approved.
  if (patch.status === "approved" && current.suggestion) return { ok: false, error: "a suggestion cannot be approved: accept or decline it" };
  if (patch.status === "approved" && !current.reply?.records.some((r) => r.status !== "error")) return { ok: false, error: "nothing to approve" };
  if (patch.reply && (current.replies?.length ?? 0) >= MAX_REPLIES) return { ok: false, error: "too many replies" };
  if (patch.fyi !== undefined && current.kind !== "comment") return { ok: false, error: "fyi is only for comments" };
  const { reply, fyi, resolvedBy, ...fields } = patch;
  const { unassigned: _u, fyi: _f, ...kept } = current;
  const updated: Review = { ...kept, ...fields };
  // A resolve says when (and who, when the caller knows), so a resolved thread folds to "Resolved by NAME, DAY". A reopen takes both off.
  if (patch.status !== undefined && patch.status !== current.status) {
    delete updated.resolved_on; delete updated.resolved_by;
    if (patch.status === "resolved") {
      updated.resolved_on = now.toISOString();
      if (resolvedBy) updated.resolved_by = resolvedBy.slice(0, 64);
    }
  }
  // fyi is the one flag here that is not a status: it is set or removed, and nothing else is read from it.
  if (fyi === undefined ? current.fyi === true : fyi) updated.fyi = true;
  if (reply) updated.replies = [...(current.replies ?? []), { ts: now.toISOString(), ...reply }];
  if (updated.reply && (patch.status === "approved" || patch.status === "pending")) {
    updated.reply = { ...updated.reply, records: restatus(updated.reply.records, patch.status === "approved" ? "approved" : "pending") };
  }
  return { ok: true, review: updated };
}

/**
 * The comments a built page carries (read-only): this doc's own reviews as the served page's GET /reviews gives a
 * reader. The reason an answer failed is the author's business, and a comment on a hidden record loses its quoted words.
 */
export function savedForBuild(file: string, doc: { records: { id: string; visibility?: string }[] }, commentsOnly = true): Review[] {
  const shown = new Set(doc.records.filter((r) => r.visibility !== "hidden").map((r) => r.id));
  return loadReviews(file).mine.filter((one) => !commentsOnly || one.kind === "comment").map((one) => {
    const { answerError: _a, via: _v, via_sig: _s, replies, ...r0 } = one as Review & { answerError?: unknown };
    // A reply's signature is the author's proof for `docto listen`: a built page never carries it.
    const r = replies ? { ...r0, replies: replies.map(({ ts, by, text }) => ({ ts, by, text })) } : r0;
    if (shown.has(r.anchor.recordId)) return r as Review;
    const { element: _e, ...anchor } = r.anchor;
    // A hidden record's words are not shown: its suggestion carries them.
    const { suggestion: _g, ...bare } = r;
    return { ...bare, anchor: { ...anchor, quote: "", prefix: "", suffix: "" } } as Review;
  });
}
