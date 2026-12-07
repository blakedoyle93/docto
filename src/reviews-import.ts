// Taking in a comments export a reader sent back: one check shared by `reviews import` and the author page's
// Import comments. Nothing here writes except applyImport, and nothing a file says can set a status, an id, a reply or
// an approval: only the reader, date, kind, lens, anchor and text are read, the rest is filled in here.
import { createHash } from "node:crypto";
import { CMD } from "./brand.js";
import { elementKeys } from "./elements.js";
import type { Doc } from "./records.js";
import { recordHash } from "./render.js";
import { docIdOf, loadReviews, writeReview, type Review } from "./reviews.js";
import { newReviewId, plainText, validateRequest } from "./server.js";

export const EXPORT_FORMAT = `${CMD}-reviews`;
export const MAX_IMPORT = 500;
/** The most an import file may be when it arrives over HTTP: 500 comments at their longest fit well inside. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export const cleanLine = (v: string, max: number) => v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export type ImportPlan =
  | { ok: false; errors: string[]; /** true when a flag could still import it (a wrong doc, or no comment that matches). */ force?: boolean }
  | { ok: true; me: string; total: number; fresh: Review[]; dup: number; stale: number; theirTitle: string };

/**
 * Check an export against a doc without writing. `from` names the file in messages ("the file" over HTTP). Every
 * comment goes through the same check a new comment gets; one failure means none is imported.
 */
export function planImport(doc: Doc, file: string, data: unknown, opts: { force?: boolean; from: string }): ImportPlan {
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
    // Text shown to other people loses control and direction characters (a new line and a tab stay).
    const v = c.value;
    const value = { ...v, text: plainText(v.text), anchor: { ...v.anchor, quote: plainText(v.anchor.quote), prefix: plainText(v.anchor.prefix), suffix: plainText(v.anchor.suffix) } };
    fresh.push({ id, doc: me, created, ...value, status: "pending", imported });
  });
  if (errors.length > 0) return { ok: false, errors: [...errors, `${errors.length} of ${d.reviews.length} reviews failed the check, nothing imported`] };
  const total = d.reviews.length;
  if (matched === 0 && !force) {
    return { ok: false, force: true, errors: [`none of the ${total} review${total === 1 ? "" : "s"} matches ${me} as it is now: every record they point at has changed since they were written, or this export${theirTitle} is from a different doc with the same file name. Nothing imported. --force imports them anyway; they will show as written on an earlier version`] };
  }
  return { ok: true, me, total, fresh, dup, stale: total - matched, theirTitle };
}

/** Write a checked plan: one file per comment, each through a temp file and a rename. */
export function applyImport(file: string, plan: Extract<ImportPlan, { ok: true }>): void {
  for (const r of plan.fresh) writeReview(file, r);
}
