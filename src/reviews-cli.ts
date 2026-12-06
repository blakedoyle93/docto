// `reviews` subcommands: what the author does to comments and asks from the terminal. Each one works on the reviews of
// the doc it is given and no other doc's, through the same change function the server uses.
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createHash } from "node:crypto";
import { CMD } from "./brand.js";
import { ASK_KINDS } from "./ask-core.js";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";
import { docIdOf, findReview, isDocId, isReviewFileId, loadJobs, loadReviews, patchReview, readReview, reviewsDirOf, updateReview, writeReview, type Review } from "./reviews.js";
import { newReviewId, validateRequest } from "./server.js";
import { elementKeys } from "./elements.js";
import { recordHash } from "./render.js";

export const REVIEWS_HELP = `  ${CMD} reviews list <file.md> [--all]   This doc's open comments and asks, one per line with its id (--all: resolved and discarded too). Reviews of other docs in the folder are never listed
  ${CMD} reviews resolve <file.md> <review-id> [--note T] [--by NAME] [--dry-run]   Mark a comment or ask resolved. --note adds a closing reply first (signed --by, default "author"). The id may be shortened to its ending when that is unique
  ${CMD} reviews import <file.md> <export.json> [--dry-run] [--force]   Take in comments a reader wrote in the built HTML file (its asks list offers them as a block to copy or a JSON file). The export names its doc and must match this one; every comment is checked against the doc's records first, and none is written if one fails. Refused when no comment matches the doc as it is now (the records changed, or it is another doc of the same name); --force imports anyway, into this doc. Importing the same export twice adds nothing
  ${CMD} reviews adopt <file.md> [--from <old-doc-id>] [--dry-run]   Re-attach reviews to this doc after it was renamed: --from names the old file name they are filed under (check prints it). With no --from, takes the reviews that have no doc field. Refuses a doc id whose file is still in the folder. Lists every review it moves; --dry-run writes nothing
  ${CMD} reviews reply <file.md> <review-id> --text T [--by NAME] [--dry-run]   Add a reply to the thread; the reader sees it in the viewer. Replying takes it off the check inbox, resolving closes it
`;

const out = (s: string) => process.stdout.write(`${s}\n`);
const err = (s: string) => process.stderr.write(`${s}\n`);
const clean = (v: string, max: number) => v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const label = (kind: string) => (kind === "simplify" ? "Explain" : (ASK_KINDS.find((k) => k.id === kind)?.label ?? kind));

function parse(args: string[], allowed: string[], bools: string[]): { pos: string[]; f: Record<string, string> } | string {
  const pos: string[] = [];
  const f: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (!a.startsWith("--")) pos.push(a);
    else if (bools.includes(a.slice(2))) f[a.slice(2)] = "1";
    else if (allowed.includes(a.slice(2))) {
      const v = args[++i];
      if (v === undefined) return `${a} needs a value`;
      f[a.slice(2)] = v;
    } else return `unknown flag ${a}`;
  }
  return { pos, f };
}

/** The doc must be a real doc: a typo in the file name should not read as "no reviews". */
function loadDoc(file: string) {
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    err(`Cannot read ${file}: ${(e as Error).message}`);
    return null;
  }
  const { doc, errors } = parseDoc(source, file);
  if (errors.length > 0) {
    for (const e of errors) err(formatError(e));
    return null;
  }
  return doc;
}
const docOk = (file: string) => loadDoc(file) !== null;

export const EXPORT_FORMAT = `${CMD}-reviews`;
const MAX_IMPORT = 500;

/** Comments a reader wrote in the built file and sent over: checked like the server checks a new comment, then written as open reviews of this doc. */
function importCmd(args: string[]): number {
  const p = parse(args, [], ["dry-run", "force"]);
  if (typeof p === "string") return err(p), 1;
  const [file, from] = p.pos;
  if (!file || !from || p.pos.length !== 2) return err(`usage: ${CMD} reviews import <file.md> <export.json> [--dry-run] [--force]`), 1;
  const force = Boolean(p.f.force);
  const doc = loadDoc(file);
  if (!doc) return 1;
  let text: string;
  try {
    text = readFileSync(from, "utf8");
  } catch (e) {
    return err(`Cannot read ${from}: ${(e as Error).message}`), 1;
  }
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return err(`${from} is not valid JSON`), 1;
  }
  const d = data as { format?: unknown; version?: unknown; doc?: unknown; title?: unknown; reviews?: unknown };
  if (typeof data !== "object" || data === null || d.format !== EXPORT_FORMAT) return err(`${from} is not a ${CMD} reviews export (no "format": "${EXPORT_FORMAT}")`), 1;
  if (d.version !== 1) return err(`${from} is a version ${clean(String(d.version), 20)} export; this ${CMD} reads version 1`), 1;
  const me = docIdOf(file);
  const theirTitle = typeof d.title === "string" && d.title ? ` ("${clean(d.title, 80)}")` : "";
  if (d.doc !== me && !force) {
    return err(`this export is for ${clean(String(d.doc ?? "(no doc)"), 80)}${theirTitle}, not ${me} ("${clean(doc.title, 80)}"): import it into the doc it was written on. If this is that doc under a new name, --force imports it here`), 1;
  }
  if (!Array.isArray(d.reviews) || d.reviews.length === 0) return err(`${from} holds no reviews`), 1;
  if (d.reviews.length > MAX_IMPORT) return err(`${from} holds ${d.reviews.length} reviews, more than ${MAX_IMPORT} in one import`), 1;
  const ids = new Set(doc.records.map((r) => r.id));
  const keys = elementKeys(doc);
  const set = loadReviews(file);
  const have = new Set(set.mine.map((r) => r.imported).filter(Boolean));
  const errors: string[] = [];
  const fresh: Review[] = [];
  let dup = 0;
  let matched = 0;
  const hashes = new Map(doc.records.map((r) => [r.id, recordHash(r)]));
  const now = new Date();
  d.reviews.forEach((raw, i) => {
    const c = validateRequest(raw, ids, keys);
    if (!c.ok) {
      errors.push(`review ${i + 1}: ${c.error}`);
      return;
    }
    const given = (raw as { created?: unknown }).created;
    const valid = typeof given === "string" && !Number.isNaN(Date.parse(given));
    // A date from the future (a wrong clock, or a made-up export) is brought back to now.
    const created = valid && Date.parse(given as string) <= now.getTime() ? new Date(given as string).toISOString() : now.toISOString();
    if (hashes.get(c.value.anchor.recordId) === c.value.anchor.recordHash) matched++;
    // What makes it the same comment if the export is imported again: what the file says, never a value filled in
    // here (a date defaulted to "now" would differ on every run). With no date in the file, its place in the file.
    const imported = createHash("sha1").update(JSON.stringify([me, c.value.reader, typeof given === "string" ? given : `#${i}`, c.value.kind, c.value.anchor, c.value.text])).digest("hex").slice(0, 16);
    if (have.has(imported)) {
      dup++;
      return;
    }
    have.add(imported);
    let id = newReviewId(now);
    while (fresh.some((r) => r.id === id) || set.mine.some((r) => r.id === id)) id = newReviewId(now);
    fresh.push({ id, doc: me, created, ...c.value, status: "pending", imported });
  });
  if (errors.length > 0) {
    for (const e of errors) err(e);
    return err(`${errors.length} of ${d.reviews.length} reviews failed the check, nothing imported`), 1;
  }
  const total = d.reviews.length;
  if (matched === 0 && !force) {
    return err(`none of the ${total} review${total === 1 ? "" : "s"} matches ${me} as it is now: every record they point at has changed since they were written, or this export${theirTitle} is from a different doc with the same file name. Nothing imported. --force imports them anyway; they will show as written on an earlier version`), 1;
  }
  const stale = total - matched;
  const say = (r: Review) => `${label(r.kind)} on ${clean(r.anchor.recordId, 60)}${r.anchor.element ? ` (${clean(r.anchor.element, 60)})` : ""} by ${clean(r.reader, 40)}: ${clean(r.text || r.anchor.quote, 80)}`;
  const skipped = `${dup ? ` (${dup} already imported, skipped)` : ""}${stale && fresh.length ? `; ${stale} of the ${total} ${stale === 1 ? "was" : "were"} written on an earlier version of ${stale === 1 ? "its" : "their"} record` : ""}`;
  if (p.f["dry-run"]) {
    for (const r of fresh) out(`would import: ${say(r)}`);
    return out(`dry run: ${fresh.length} review${fresh.length === 1 ? "" : "s"} for ${me}${skipped}, nothing written`), 0;
  }
  for (const r of fresh) writeReview(file, r);
  for (const r of fresh) out(`  ${r.id}  ${say(r)}`);
  out(`Imported ${fresh.length} review${fresh.length === 1 ? "" : "s"} for ${me}${skipped}`);
  return 0;
}

const line = (r: Review) => `${r.id}  ${(r.status === "pending" ? "open" : r.status).padEnd(9)}  ${label(r.kind)} on ${clean(r.anchor.recordId, 60)} by ${clean(r.reader, 40) || "no name"}${r.created ? ` (${r.created.slice(0, 10)})` : ""}: ${clean(r.text || r.anchor.quote || "", 80)}${r.replies?.length ? ` [${r.replies.length} repl${r.replies.length === 1 ? "y" : "ies"}]` : ""}`;

function list(args: string[]): number {
  const p = parse(args, [], ["all"]);
  if (typeof p === "string") return err(p), 1;
  const file = p.pos[0];
  if (!file || p.pos.length !== 1) return err(`usage: ${CMD} reviews list <file.md> [--all]`), 1;
  if (!docOk(file)) return 1;
  const set = loadReviews(file);
  const shown = set.mine.filter((r) => p.f.all || (r.status !== "resolved" && r.status !== "discarded" && r.status !== "approved"));
  for (const r of shown) out(line(r));
  const others = [...set.others.values()].reduce((a, b) => a + b, 0);
  out(`${shown.length} of ${set.mine.length} review${set.mine.length === 1 ? "" : "s"} for ${docIdOf(file)}${p.f.all ? "" : " shown (open only, --all for the rest)"}${others ? `; ${others} belong to other docs` : ""}${set.unassigned.length ? `; ${set.unassigned.length} unassigned` : ""}${set.unreadable.length ? `; ${set.unreadable.length} could not be read (${CMD} check names them)` : ""}`);
  return 0;
}

function change(verb: "resolve" | "reply", args: string[]): number {
  const p = parse(args, verb === "resolve" ? ["note", "by"] : ["text", "by"], ["dry-run"]);
  if (typeof p === "string") return err(p), 1;
  const [file, id] = p.pos;
  const usage = verb === "resolve" ? `usage: ${CMD} reviews resolve <file.md> <review-id> [--note T] [--by NAME] [--dry-run]` : `usage: ${CMD} reviews reply <file.md> <review-id> --text T [--by NAME] [--dry-run]`;
  if (!file || !id || p.pos.length !== 2) return err(usage), 1;
  const said = (verb === "resolve" ? p.f.note : p.f.text)?.trim();
  if (verb === "reply" && !said) return err(`${CMD} reviews reply needs --text`), 1;
  if (said !== undefined && said.length > 2000) return err("the text is longer than 2000 characters"), 1;
  const by = (p.f.by ?? "").trim().slice(0, 64) || "author";
  if (!docOk(file)) return 1;
  const found = findReview(file, id);
  if (!found.ok) return err(found.error), 1;
  if (verb === "resolve" && found.review.status === "resolved" && !said) return out(`${found.review.id} is already resolved, no change`), 0;
  // The change, applied to whatever copy of the review it is given: the one just found for a dry run, the one on disk
  // under the lock for the real thing.
  const apply = (start: Review): { ok: true; review: Review } | { ok: false; error: string } => {
    let cur = start;
    if (said) {
      const next = patchReview(cur, { reply: { by, text: said } });
      if (!next.ok) return next;
      cur = next.review;
    }
    if (verb === "resolve") {
      const next = patchReview(cur, { status: "resolved" });
      if (!next.ok) return next;
      cur = next.review;
    }
    return { ok: true, review: cur };
  };
  const planned = apply(found.review);
  if (!planned.ok) return err(planned.error), 1;
  let r = planned.review;
  const what = `${label(r.kind)} on ${clean(r.anchor.recordId, 60)} by ${clean(r.reader, 40) || "no name"}: ${clean(r.text || r.anchor.quote || "", 80)}`;
  const did = verb === "resolve" ? `${said ? `reply as ${by}, then ` : ""}resolve` : `reply as ${by}`;
  if (p.f["dry-run"]) return out(`dry run: would ${did} ${r.id} (${what}); nothing written`), 0;
  try {
    const done = updateReview(file, found.review.id, apply);
    if (!done.ok) return err(done.error), 1;
    r = done.review;
  } catch (e) {
    return err((e as Error).message), 1;
  }
  out(`${verb === "resolve" ? "Resolved" : "Replied to"} ${r.id} (${what})${verb === "resolve" && said ? `, with a note from ${by}` : verb === "reply" ? ` as ${by}` : ""}`);
  return 0;
}

function atomicWrite(target: string, text: string): void {
  const tmp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, text, { flag: "wx" });
  renameSync(tmp, target);
}

/** Re-files reviews under this doc: those of a doc id whose file is gone (a rename), or those with no doc field. */
/**
 * What rename-id changes in reviews/: every review of this doc anchored to the record, and every research job of
 * this doc asked about it, with the record id changed and the rest of the file as it was on disk.
 */
export function reviewRenames(file: string, from: string, to: string): { path: string; before: string; after: string; what: string }[] {
  const dir = reviewsDirOf(file);
  const set = loadReviews(file);
  const mine = new Set(set.mine.map((r) => r.id));
  const out: { path: string; before: string; after: string; what: string }[] = [];
  const each = (d: string, fn: (name: string, raw: Record<string, unknown>) => Record<string, unknown> | null, what: string) => {
    for (const n of existsSync(d) ? readdirSync(d).sort() : []) {
      if (!n.endsWith(".json")) continue;
      try {
        const before = readFileSync(join(d, n), "utf8");
        const raw = JSON.parse(before) as Record<string, unknown>;
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const next = fn(n.slice(0, -5), raw);
        if (next) out.push({ path: join(d, n), before, after: `${JSON.stringify(next, null, 2)}\n`, what: `${what} ${clean(n.slice(0, -5), 60)}` });
      } catch {
        // Not a file this version can read: left as it is.
      }
    }
  };
  each(dir, (id, raw) => {
    if (!isReviewFileId(id) || !mine.has(id)) return null;
    const a = raw.anchor as Record<string, unknown> | undefined;
    return a && typeof a === "object" && a.recordId === from ? { ...raw, anchor: { ...a, recordId: to } } : null;
  }, "review");
  const jobs = new Set(loadJobs(file, set).filter((j) => j.recordId === from).map((j) => j.id));
  each(join(dir, "jobs"), (name, raw) => {
    const q = raw.question as Record<string, unknown> | undefined;
    if (!jobs.has(String(raw.id ?? name)) || !q || typeof q !== "object" || q.recordId !== from) return null;
    return { ...raw, question: { ...q, recordId: to } };
  }, "research job");
  return out;
}

/** Write a set of files, or none: if one write fails, those already written are put back. Returns the error, or null. */
export function writeAll(files: { path: string; before: string; after: string }[]): string | null {
  const done: { path: string; before: string }[] = [];
  try {
    for (const f of files) { atomicWrite(f.path, f.after); done.push(f); }
    return null;
  } catch (e) {
    for (const d of done) { try { atomicWrite(d.path, d.before); } catch { err(`could not put back ${d.path}`); } }
    return (e as Error).message;
  }
}

function adopt(args: string[]): number {
  const p = parse(args, ["from"], ["dry-run"]);
  if (typeof p === "string") return err(p), 1;
  const file = p.pos[0];
  if (!file || p.pos.length !== 1) return err(`usage: ${CMD} reviews adopt <file.md> [--from <old-doc-id>] [--dry-run]`), 1;
  const doc = loadDoc(file);
  if (!doc) return 1;
  const me = docIdOf(file);
  const from = p.f.from;
  const dir = reviewsDirOf(file);
  const set = loadReviews(file);
  if (from !== undefined) {
    if (!isDocId(from)) return err(`${clean(from, 80)} is not a doc id: give the old file name, such as old-name.md`), 1;
    if (from === me) return err(`the reviews filed under ${me} are already this doc's`), 1;
    if (!set.others.has(from)) {
      const ids = [...set.others.keys()].map((d) => clean(d, 60));
      return err(`no reviews are filed under ${from}${ids.length ? ` (other doc ids here: ${ids.join(", ")})` : ""}`), 1;
    }
    if (!set.gone.includes(from)) return err(`${from} is still a doc in this folder; its reviews stay with it`), 1;
  }
  // Read the files themselves: what is rewritten is exactly what is on disk, with the doc field changed.
  const moving: { path: string; before: string; review: Review; raw: Record<string, unknown> }[] = [];
  for (const n of existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!n.endsWith(".json") || !isReviewFileId(n.slice(0, -5))) continue;
    let before: string, raw: Record<string, unknown>;
    try {
      before = readFileSync(join(dir, n), "utf8");
      raw = JSON.parse(before) as Record<string, unknown>;
    } catch {
      continue;
    }
    const r = readReview(raw, n.slice(0, -5));
    if (typeof r === "string") continue;
    if (from === undefined ? !r.doc && set.unassigned.some((u) => u.id === r.id) : r.doc === from) moving.push({ path: join(dir, n), before, review: r, raw });
  }
  const source = from ?? "(no doc)";
  if (moving.length === 0) return out(`Nothing to adopt: no reviews ${from === undefined ? "without a doc field are unassigned" : `are filed under ${from}`} for ${me}`), 0;
  const ids = new Set(doc.records.map((r) => r.id));
  const strangers = moving.filter((m) => !ids.has(m.review.anchor.recordId));
  if (strangers.length === moving.length) {
    return err(`none of the ${moving.length} review${moving.length === 1 ? "" : "s"} filed under ${source} points at a record of ${me}: this does not look like the same doc, nothing adopted`), 1;
  }
  const jobs: { path: string; before: string; raw: Record<string, unknown> }[] = [];
  const jobsDir = join(dir, "jobs");
  if (from !== undefined && existsSync(jobsDir)) {
    for (const n of readdirSync(jobsDir).sort()) {
      if (!n.endsWith(".json")) continue;
      try {
        const before = readFileSync(join(jobsDir, n), "utf8");
        const raw = JSON.parse(before) as Record<string, unknown>;
        if (raw && typeof raw === "object" && raw.doc === from) jobs.push({ path: join(jobsDir, n), before, raw });
      } catch {
        // Not a job this version can read: left as it is.
      }
    }
  }
  const say = (m: (typeof moving)[number]) => `${m.review.id}  ${label(m.review.kind)} on ${clean(m.review.anchor.recordId, 60)} by ${clean(m.review.reader, 40) || "no name"}: ${clean(m.review.text || m.review.anchor.quote, 80)}${ids.has(m.review.anchor.recordId) ? "" : ` (this doc has no record ${clean(m.review.anchor.recordId, 60)})`}`;
  const count = `${moving.length} review${moving.length === 1 ? "" : "s"}${jobs.length ? ` and ${jobs.length} research job${jobs.length === 1 ? "" : "s"}` : ""}`;
  if (p.f["dry-run"]) {
    for (const m of moving) out(`would adopt: ${say(m)}`);
    return out(`dry run: ${count} would move from ${source} to ${me}, nothing written`), 0;
  }
  // All or nothing: if a write fails, what was already written is put back as it was.
  const done: { path: string; before: string }[] = [];
  try {
    for (const m of moving) {
      atomicWrite(m.path, `${JSON.stringify({ ...m.raw, doc: me, ...(from !== undefined ? { adoptedFrom: from } : {}) }, null, 2)}\n`);
      done.push(m);
    }
    for (const j of jobs) {
      atomicWrite(j.path, `${JSON.stringify({ ...j.raw, doc: me }, null, 2)}\n`);
      done.push(j);
    }
  } catch (e) {
    for (const d of done) {
      try {
        atomicWrite(d.path, d.before);
      } catch {
        err(`could not put back ${d.path}`);
      }
    }
    return err(`adopt failed and was undone: ${(e as Error).message}`), 1;
  }
  for (const m of moving) out(`  ${say(m)}`);
  out(`Adopted ${count} from ${source} into ${me}${strangers.length ? ` (${strangers.length} point${strangers.length === 1 ? "s" : ""} at a record this doc does not have)` : ""}`);
  return 0;
}

export function reviewsCmd(args: string[]): number {
  const sub = args[0];
  if (sub === "list") return list(args.slice(1));
  if (sub === "resolve" || sub === "reply") return change(sub, args.slice(1));
  if (sub === "import") return importCmd(args.slice(1));
  if (sub === "adopt") return adopt(args.slice(1));
  err(`${CMD} reviews needs one of: list, resolve, reply, import, adopt\n${REVIEWS_HELP}`);
  return 1;
}
