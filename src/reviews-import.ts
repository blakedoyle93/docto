// Taking in a comments export a reader sent back: one check shared by `reviews import` and the author page's
// Import comments. Nothing here writes except applyImport, and nothing a file says can set a status, an id, a reply or
// an approval: only the reader, date, kind, lens, anchor and text are read, the rest is filled in here.
import { createHash } from "node:crypto";
import { CMD } from "./brand.js";
import { elementKeys } from "./elements.js";
import type { Doc } from "./records.js";
import { recordHash } from "./render.js";
import { docIdOf, loadReviews, writeReview, type Review } from "./reviews.js";
import { newReviewId, plainText, suggestionTypeProblem, validateRequest } from "./server.js";

export const EXPORT_FORMAT = `${CMD}-reviews`;
export const MAX_IMPORT = 500;
/**
 * The most an import file may be when it arrives over HTTP. 500 comments at their longest (2,000 characters of text,
 * 280 of quote, 64 of prefix and suffix, each up to 4 bytes, plus the names) come to under 5 MB, so a legal export fits.
 */
export const MAX_IMPORT_BYTES = 6 * 1024 * 1024;

/** The most text `reviews import --stdin` reads: room for a full export plus the prose of the comments around it. */
export const MAX_PASTE_BYTES = 2 * MAX_IMPORT_BYTES;

/**
 * Every comments export in a pasted text (a PR or issue comment body, several of them from gh, an email): each JSON
 * object that is a `docto-reviews` export, bare or inside a ``` or ~~~ fence, in the order found, each once. One pass
 * over the text plus one over each fence, no pattern: a stray "{" in the prose cannot hide a fenced block.
 */
export function exportBlocks(text: string): unknown[] {
  const found: unknown[] = [];
  const seen = new Set<string>();
  /** A whole object's text: kept once if it parses as an export. */
  const keep = (slice: string) => {
    if (!slice.includes(EXPORT_FORMAT)) return;
    try {
      const v = JSON.parse(slice) as { format?: unknown };
      if (v && typeof v === "object" && v.format === EXPORT_FORMAT) {
        const key = JSON.stringify(v);
        if (!seen.has(key)) { seen.add(key); found.push(v); }
      }
    } catch { /* not JSON: keep looking after it */ }
  };
  const scan =(from: number, to: number) => {
    let depth = 0, start = -1, inStr = false, esc = false;
    for (let i = from; i < to; i++) {
      const c = text.charCodeAt(i);
      if (depth === 0) { if (c === 123) { depth = 1; start = i; inStr = false; esc = false; } continue; }
      if (inStr) {
        if (esc) esc = false;
        else if (c === 92) esc = true;
        else if (c === 34) inStr = false;
        // A raw line break cannot be inside a JSON string: whatever this was, it is not JSON. Start looking again here.
        else if (c === 10 || c === 13) depth = 0;
        continue;
      }
      if (c === 34) inStr = true;
      else if (c === 123) depth++;
      else if (c === 125 && --depth === 0) keep(text.slice(start, i + 1));
    }
  };
  scan(0, text.length);
  // Each place an export can start ({ then "format", white space between allowed), read on its own from there: a stray
  // "{" or quote in the prose before a bare block cannot hide it. Each read stops at the next such place, so the reads
  // never overlap and the whole is linear.
  const starts: number[] = [];
  for (let k = text.indexOf('"format"'); k >= 0; k = text.indexOf('"format"', k + 8)) {
    let b = k - 1;
    while (b >= 0 && k - b <= 16 && (text[b] === " " || text[b] === "\t" || text[b] === "\n" || text[b] === "\r")) b--;
    if (b >= 0 && text[b] === "{" && starts[starts.length - 1] !== b) starts.push(b);
  }
  for (const [n, s] of starts.entries()) {
    const stop = starts[n + 1] ?? text.length;
    let depth = 0, inStr = false, esc = false;
    for (let i = s; i < stop; i++) {
      const c = text.charCodeAt(i);
      if (inStr) {
        if (esc) esc = false;
        else if (c === 92) esc = true;
        else if (c === 34) inStr = false;
        else if (c === 10 || c === 13) break;
        continue;
      }
      if (c === 34) inStr = true;
      else if (c === 123) depth++;
      else if (c === 125 && --depth === 0) { keep(text.slice(s, i + 1)); break; }
    }
  }
  // Each fence's content on its own, so an open brace or quote in the prose before it does not swallow it.
  let at = 0, fence = "", body = -1;
  while (at <= text.length) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    let s = at;
    while (s < end && (text[s] === " " || text[s] === "\t")) s++;
    const mark = text.startsWith("```", s) ? "```" : text.startsWith("~~~", s) ? "~~~" : "";
    if (fence === "" && mark) { fence = mark; body = end + 1; }
    else if (fence !== "" && mark === fence) { scan(body, at); fence = ""; }
    at = end + 1;
  }
  if (fence !== "" && body < text.length) scan(body, text.length);
  return found;
}

export const cleanLine =(v: string, max: number) => v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export type ImportPlan =
  | { ok: false; errors: string[]; /** true when a flag could still import it (a wrong doc, or no comment that matches). */ force?: boolean }
  | { ok: true; me: string; total: number; fresh: Review[]; dup: number; stale: number; theirTitle: string; /** Asks and other kinds left out when only comments are taken in. */ skipped: number };

/**
 * Check an export against a doc without writing. `from` names the file in messages ("the file" over HTTP). Every
 * comment goes through the same check a new comment gets; one failure means none is imported.
 */
export function planImport(doc: Doc, file: string, data: unknown, opts: { force?: boolean; from: string; /** Take in only kind "comment" (a reader file from the page); the CLI keeps every kind. */ commentsOnly?: boolean }): ImportPlan {
  const { from } = opts;
  const force = Boolean(opts.force);
  const d = data as { format?: unknown; version?: unknown; doc?: unknown; title?: unknown; reviews?: unknown };
  if (typeof data !== "object" || data === null || d.format !== EXPORT_FORMAT) return { ok: false, errors: [`${from} is not a ${CMD} reviews export (no "format": "${EXPORT_FORMAT}")`] };
  if (d.version !== 1) return { ok: false, errors: [`${from} is a version ${cleanLine(String(d.version), 20)} export; this ${CMD} reads version 1`] };
  const me = docIdOf(file);
  const theirTitle = typeof d.title === "string" && d.title ? ` ("${cleanLine(d.title, 80)}")` : "";
  if (d.doc !== me && !force) {
    return { ok: false, force: true, errors: [`this export is for ${cleanLine(String(d.doc ?? "(no doc)"), 80)}${theirTitle}, not ${me} ("${cleanLine(doc.title, 80)}"): import it into the doc it was written on. If this is that doc under a new name, --force imports it here`] };
  }
  if (!Array.isArray(d.reviews) || d.reviews.length === 0) return { ok: false, errors: [`${from} holds no reviews`] };
  if (d.reviews.length > MAX_IMPORT) return { ok: false, errors: [`${from} holds ${d.reviews.length} reviews, more than ${MAX_IMPORT} in one import`] };
  const ids = new Set(doc.records.map((r) => r.id));
  const keys = elementKeys(doc);
  const set = loadReviews(file);
  const have = new Set(set.mine.map((r) => r.imported).filter(Boolean));
  const errors: string[] = [];
  const fresh: Review[] = [];
  let dup = 0;
  let matched = 0;
  let skipped = 0;
  const hashes = new Map(doc.records.map((r) => [r.id, recordHash(r)]));
  const now = new Date();
  d.reviews.forEach((raw, i) => {
    const c = validateRequest(raw, ids, keys);
    if (!c.ok) {
      errors.push(`review ${i + 1}: ${c.error}`);
      return;
    }
    if (c.value.suggestion) {
      const typeBad = suggestionTypeProblem(doc.records.find((r) => r.id === c.value.anchor.recordId));
      if (typeBad) {
        errors.push(`review ${i + 1}: ${typeBad}`);
        return;
      }
    }
    const given = (raw as { created?: unknown }).created;
    const valid = typeof given === "string" && !Number.isNaN(Date.parse(given));
    // A date from the future (a wrong clock, or a made-up export) is brought back to now.
    const created = valid && Date.parse(given as string) <= now.getTime() ? new Date(given as string).toISOString() : now.toISOString();
    if (opts.commentsOnly && c.value.kind !== "comment") {
      skipped++;
      return;
    }
    // A comment with no recordHash (a Slack reply, a note filed by an agent) was written on no one version of its record:
    // it is unversioned, so it matches as it is and is never "written on an earlier version".
    const h = c.value.anchor.recordHash;
    if (h === "" || hashes.get(c.value.anchor.recordId) === h) matched++;
    // Text shown to other people loses control and direction characters (a new line and a tab stay).
    const v = c.value;
    const value = { ...v, text: plainText(v.text), anchor: { ...v.anchor, quote: plainText(v.anchor.quote), prefix: plainText(v.anchor.prefix), suffix: plainText(v.anchor.suffix) } };
    // What makes it the same comment if the file is imported again: the value that is stored (cleaned text, the date as
    // ISO). With no date the key is the reader, anchor and words, never the place in the file. The older key (what the
    // file said, with its place in the file for a missing date) is still checked so an earlier import is not repeated.
    const iso = valid ? new Date(given as string).toISOString() : "";
    const sha = (parts: unknown[]) => createHash("sha1").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
    // A suggestion is part of what the comment is: two comments that differ only in it are not the same comment.
    const imported = sha(["v2", me, value.reader, iso, value.kind, value.anchor, value.text, ...(value.suggestion ? [value.suggestion] : [])]);
    const legacy = sha([me, v.reader, typeof given === "string" ? given : `#${i}`, v.kind, v.anchor, v.text]);
    if (have.has(imported) || have.has(legacy)) {
      dup++;
      return;
    }
    have.add(imported);
    let id = newReviewId(now);
    while (fresh.some((r) => r.id === id) || set.mine.some((r) => r.id === id)) id = newReviewId(now);
    // The id the writer's browser gave the comment is kept, so a page can tell its own copy from the imported one.
    const cid = (raw as { clientId?: unknown }).clientId;
    const clientId = typeof cid === "string" && /^[a-z0-9-]{1,64}$/.test(cid) ? cid : undefined;
    fresh.push({ id, doc: me, created, ...value, status: "pending", imported, ...(clientId ? { clientId } : {}) });
  });
  if (errors.length > 0) return { ok: false, errors: [...errors, `${errors.length} of ${d.reviews.length} reviews failed the check, nothing imported`] };
  const total = d.reviews.length;
  if (matched === 0 && !force) {
    return { ok: false, force: true, errors: [`none of the ${total} review${total === 1 ? "" : "s"} matches ${me} as it is now: every record they point at has changed since they were written, or this export${theirTitle} is from a different doc with the same file name. Nothing imported. --force imports them anyway; they will show as written on an earlier version`] };
  }
  return { ok: true, me, total, fresh, dup, stale: total - skipped - matched, theirTitle, skipped };
}

/**
 * Write a checked plan: one file per comment, each through a temp file and a rename. Each file is whole or absent but
 * the batch is not atomic: on a failure it says how many were written, and importing the file again adds the rest
 * (the ones already written are skipped as duplicates).
 */
export function applyImport(file: string, plan: Extract<ImportPlan, { ok: true }>, write: (file: string, r: Review) => void = writeReview): { written: number; error?: string } {
  let written = 0;
  for (const r of plan.fresh) {
    try { write(file, r); } catch (e) { return { written, error: (e as Error).message.replace(/\/[^\s:]*/g, "[path]").slice(0, 160) }; }
    written++;
  }
  return { written };
}
