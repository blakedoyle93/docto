// The reviews/ folder next to a doc: which doc a review belongs to, reading the folder without letting one bad file
// hide the rest, and the changes the server and the CLI make to a review. Nothing here rewrites a file it only reads.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { restatus, type Reply } from "./answer.js";

export interface Review {
  id: string;
  /** The doc this review belongs to: see docIdOf. Absent on files written before reviews were scoped. */
  doc: string;
  created: string;
  reader: string;
  lens: string;
  kind: string;
  text: string;
  status: string;
  outdated?: boolean;
  /** Thread replies from the doc author (or anyone), oldest first. */
  replies?: { ts: string; by: string; text: string }[];
  /** Proposed records from /ask. Absent on a plain saved ask. */
  reply?: Reply;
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

export const REVIEW_STATUSES = ["pending", "discarded", "approved", "resolved"] as const;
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
  for (const k of ["doc", "created", "reader", "lens", "text", "status", "imported"]) {
    const bad = text(raw, k);
    if (bad) return bad;
  }
  for (const k of ["quote", "prefix", "suffix", "scope", "recordHash", "element"]) {
    const bad = text(raw.anchor, k, "anchor.");
    if (bad) return bad;
  }
  if (raw.replies !== undefined && !(Array.isArray(raw.replies) && raw.replies.every((r) => isObj(r) && typeof r.text === "string" && (r.by === undefined || typeof r.by === "string") && (r.ts === undefined || typeof r.ts === "string")))) {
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
    lens: s(raw.lens),
    kind: raw.kind,
    text: s(raw.text),
    status: s(raw.status, "pending"),
    anchor: { ...a, recordId: a.recordId, quote, prefix: s(a.prefix), suffix: s(a.suffix), scope: s(a.scope, quote ? "passage" : "record"), recordHash: s(a.recordHash) },
  } as unknown as Review;
  if (raw.replies) out.replies = (raw.replies as Record<string, unknown>[]).map((r) => ({ ...r, ts: s(r.ts), by: s(r.by, "author"), text: r.text as string }));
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
export function loadReviews(file: string): ReviewSet {
  const dir = reviewsDirOf(file);
  const me = docIdOf(file);
  const set: ReviewSet = { mine: [], unassigned: [], others: new Map(), gone: [], unreadable: [] };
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
  const target = join(dir, `${review.id}.json`);
  const tmp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(review, null, 2)}\n`, { flag: "wx" });
  renameSync(tmp, target);
}

export type Found = { ok: true; review: Review } | { ok: false; error: string };

/** One of this doc's reviews (or an unassigned one) by its id, or by the end of its id when that names exactly one. */
export function findReview(file: string, id: string): Found {
  const set = loadReviews(file);
  const all = [...set.mine, ...set.unassigned];
  const exact = all.find((r) => r.id === id);
  if (exact) return { ok: true, review: exact };
  const ends = id.length >= 4 ? all.filter((r) => r.id.endsWith(id)) : [];
  if (ends.length === 1) return { ok: true, review: ends[0] as Review };
  if (ends.length > 1) return { ok: false, error: `"${id}" matches ${ends.length} reviews (${ends.map((r) => r.id).join(", ")}), give the whole id` };
  const bad = set.unreadable.find((u) => u.name === `${id}.json`);
  if (bad) return { ok: false, error: `${bad.name} could not be read (${bad.reason})` };
  if (existsSync(join(reviewsDirOf(file), `${id}.json`))) return { ok: false, error: `${id} belongs to another doc, not ${docIdOf(file)}` };
  return { ok: false, error: `no review ${id} for ${docIdOf(file)}` };
}

export interface ReviewPatch {
  status?: string;
  outdated?: boolean;
  reply?: { by: string; text: string };
}

/** The one place a review changes after it is made: status, the outdated mark, a reply on the thread. Returns the new review, or why not. */
export function patchReview(current: Review, patch: ReviewPatch, now = new Date()): { ok: true; review: Review } | { ok: false; error: string } {
  if (patch.status === "approved" && !current.reply?.records.some((r) => r.status !== "error")) return { ok: false, error: "nothing to approve" };
  if (patch.reply && (current.replies?.length ?? 0) >= MAX_REPLIES) return { ok: false, error: "too many replies" };
  const { reply, ...fields } = patch;
  const { unassigned: _u, ...kept } = current;
  const updated: Review = { ...kept, ...fields };
  if (reply) updated.replies = [...(current.replies ?? []), { ts: now.toISOString(), ...reply }];
  if (updated.reply && (patch.status === "approved" || patch.status === "pending")) {
    updated.reply = { ...updated.reply, records: restatus(updated.reply.records, patch.status === "approved" ? "approved" : "pending") };
  }
  return { ok: true, review: updated };
}
