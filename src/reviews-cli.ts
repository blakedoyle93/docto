// `reviews` subcommands: what the author does to comments and asks from the terminal. Each one works on the reviews of
// the doc it is given and no other doc's, through the same change function the server uses.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { CMD } from "./brand.js";
import { ASK_KINDS } from "./ask-core.js";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";
import { docIdOf, findReview, loadReviews, patchReview, writeReview, type Review } from "./reviews.js";
import { newReviewId, validateRequest } from "./server.js";
import { elementKeys } from "./elements.js";

export const REVIEWS_HELP = `  ${CMD} reviews list <file.md> [--all]   This doc's open comments and asks, one per line with its id (--all: resolved and discarded too). Reviews of other docs in the folder are never listed
  ${CMD} reviews resolve <file.md> <review-id> [--note T] [--by NAME] [--dry-run]   Mark a comment or ask resolved. --note adds a closing reply first (signed --by, default "author"). The id may be shortened to its ending when that is unique
  ${CMD} reviews import <file.md> <export.json> [--dry-run]   Take in comments a reader wrote in the built HTML file (its asks list offers them as a block to copy or a JSON file). The export names its doc and must match this one; every comment is checked against the doc's records first, and none is written if one fails. Importing the same export twice adds nothing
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
  const p = parse(args, [], ["dry-run"]);
  if (typeof p === "string") return err(p), 1;
  const [file, from] = p.pos;
  if (!file || !from || p.pos.length !== 2) return err(`usage: ${CMD} reviews import <file.md> <export.json> [--dry-run]`), 1;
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
  const d = data as { format?: unknown; version?: unknown; doc?: unknown; reviews?: unknown };
  if (typeof data !== "object" || data === null || d.format !== EXPORT_FORMAT) return err(`${from} is not a ${CMD} reviews export (no "format": "${EXPORT_FORMAT}")`), 1;
  if (d.version !== 1) return err(`${from} is a version ${clean(String(d.version), 20)} export; this ${CMD} reads version 1`), 1;
  const me = docIdOf(file);
  if (d.doc !== me) return err(`this export is for ${clean(String(d.doc ?? "(no doc)"), 80)}, not ${me}: import it into the doc it was written on`), 1;
  if (!Array.isArray(d.reviews) || d.reviews.length === 0) return err(`${from} holds no reviews`), 1;
  if (d.reviews.length > MAX_IMPORT) return err(`${from} holds ${d.reviews.length} reviews, more than ${MAX_IMPORT} in one import`), 1;
  const ids = new Set(doc.records.map((r) => r.id));
  const keys = elementKeys(doc);
  const set = loadReviews(file);
  const have = new Set(set.mine.map((r) => r.imported).filter(Boolean));
  const errors: string[] = [];
  const fresh: Review[] = [];
  let dup = 0;
  const now = new Date();
  d.reviews.forEach((raw, i) => {
    const c = validateRequest(raw, ids, keys);
    if (!c.ok) {
      errors.push(`review ${i + 1}: ${c.error}`);
      return;
    }
    const given = (raw as { created?: unknown }).created;
    const created = typeof given === "string" && !Number.isNaN(Date.parse(given)) ? new Date(given).toISOString() : now.toISOString();
    // What makes it the same comment if the export is imported again.
    const imported = createHash("sha1").update(JSON.stringify([me, c.value.reader, created, c.value.kind, c.value.anchor, c.value.text])).digest("hex").slice(0, 16);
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
  const say = (r: Review) => `${label(r.kind)} on ${clean(r.anchor.recordId, 60)}${r.anchor.element ? ` (${clean(r.anchor.element, 60)})` : ""} by ${clean(r.reader, 40)}: ${clean(r.text || r.anchor.quote, 80)}`;
  const skipped = dup ? ` (${dup} already imported, skipped)` : "";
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
  let r = found.review;
  if (verb === "resolve" && r.status === "resolved" && !said) return out(`${r.id} is already resolved, no change`), 0;
  if (said) {
    const next = patchReview(r, { reply: { by, text: said } });
    if (!next.ok) return err(next.error), 1;
    r = next.review;
  }
  if (verb === "resolve") {
    const next = patchReview(r, { status: "resolved" });
    if (!next.ok) return err(next.error), 1;
    r = next.review;
  }
  const what = `${label(r.kind)} on ${clean(r.anchor.recordId, 60)} by ${clean(r.reader, 40) || "no name"}: ${clean(r.text || r.anchor.quote || "", 80)}`;
  const did = verb === "resolve" ? `${said ? `reply as ${by}, then ` : ""}resolve` : `reply as ${by}`;
  if (p.f["dry-run"]) return out(`dry run: would ${did} ${r.id} (${what}); nothing written`), 0;
  writeReview(file, r);
  out(`${verb === "resolve" ? "Resolved" : "Replied to"} ${r.id} (${what})${verb === "resolve" && said ? `, with a note from ${by}` : verb === "reply" ? ` as ${by}` : ""}`);
  return 0;
}

export function reviewsCmd(args: string[]): number {
  const sub = args[0];
  if (sub === "list") return list(args.slice(1));
  if (sub === "resolve" || sub === "reply") return change(sub, args.slice(1));
  if (sub === "import") return importCmd(args.slice(1));
  err(`${CMD} reviews needs one of: list, resolve, reply, import\n${REVIEWS_HELP}`);
  return 1;
}
