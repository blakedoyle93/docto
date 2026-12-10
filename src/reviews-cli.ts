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
import { SUGGEST_KINDS, docIdOf, findReview, isDocId, isReviewFileId, loadJobs, loadReviews, patchReview, readReview, reviewsDirOf, updateReview, writeReview, type Review, type Suggestion } from "./reviews.js";
import { SUGGEST_MAX, checkSuggestion, newReviewId, plainName, plainText, suggestionTypeProblem, validateRequest } from "./server.js";
import { runOp } from "./edit.js";
import { elementKeys } from "./elements.js";
import { recordHash } from "./render.js";
import { EXPORT_FORMAT, MAX_PASTE_BYTES, applyImport, cleanLine, exportBlocks, planImport } from "./reviews-import.js";
import { shellWord } from "./setup.js";
import { readCapped } from "./read-capped.js";

export const REVIEWS_HELP = `  ${CMD} reviews list <file.md> [--all]   This doc's open comments and asks, one per line with its id (--all: resolved and discarded too). Reviews of other docs in the folder are never listed
  ${CMD} reviews resolve <file.md> <review-id> [--note T] [--by NAME] [--dry-run]   Mark a comment or ask resolved. --note adds a closing reply first (signed --by, default "author"). The id may be shortened to its ending when that is unique
  ${CMD} reviews import <file.md> (<export.json> | --stdin) [--dry-run] [--force]   Take in comments a reader wrote in the built HTML file (its asks list offers them as a block to copy or a JSON file). The export names its doc and must match this one; every comment is checked against the doc's records first, and none is written if one fails. Refused when no comment matches the doc as it is now (the records changed, or it is another doc of the same name); --force imports anyway, into this doc. Importing the same export twice adds nothing. --stdin reads pasted text instead (a PR or issue comment body, several from gh) and takes every export block out of it, bare or in a fence. Blocks written on another doc are always left out, with --force too (with --stdin, --force only lets in comments on records that changed since): gh pr view 12 --json comments --jq '.comments[].body' | ${CMD} reviews import doc.md --stdin. ${CMD} stores no token: gh does the fetching
  ${CMD} reviews adopt <file.md> [--from <old-doc-id>] [--dry-run]   Re-attach reviews to this doc after it was renamed: --from names the old file name they are filed under (check prints it). With no --from, takes the reviews that have no doc field. Refuses a doc id whose file is still in the folder. Lists every review it moves; --dry-run writes nothing
  ${CMD} reviews reply <file.md> <review-id> --text T [--by NAME] [--dry-run]   Add a reply to the thread; the reader sees it in the viewer. Replying takes it off the check inbox, resolving closes it
  ${CMD} reviews suggest <file.md> <review-id> --text-file F|- [--dry-run]   An agent's answer to an ask: put the record's whole new text on that comment or ask (Simpler, More detail) as one suggestion, written against the record as it reads now; a second call replaces the agent's own waiting one. The doc is not changed and nothing is approved: the author accepts or declines it on the card. Refused on a settled one, an FYI remark, one carrying a reader's suggestion, and for text the doc would not take (a code fence, a line starting ::, HTML, over 8000 characters)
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

export { EXPORT_FORMAT };

/** Comments a reader wrote in the built file and sent over: checked like the server checks a new comment, then written as open reviews of this doc. */
function importCmd(args: string[]): number {
  const p = parse(args, [], ["dry-run", "force", "stdin"]);
  if (typeof p === "string") return err(p), 1;
  const stdin = Boolean(p.f.stdin);
  const [file, fromArg] = p.pos;
  if (!file || (stdin ? p.pos.length !== 1 : !fromArg || p.pos.length !== 2)) return err(`usage: ${CMD} reviews import <file.md> (<export.json> | --stdin) [--dry-run] [--force]`), 1;
  const force = Boolean(p.f.force);
  const doc = loadDoc(file);
  if (!doc) return 1;
  let data: unknown;
  let from = fromArg as string;
  let leftOut = "";
  if (stdin) {
    // Pasted text: a PR or issue comment body (gh prints them), an email. The export blocks are taken out of it.
    from = "the pasted text";
    if (process.stdin.isTTY) return err(`--stdin reads piped text, for example: gh pr view 12 --json comments --jq '.comments[].body' | ${CMD} reviews import ${shellWord(file)} --stdin`), 1;
    const r = readCapped("-", MAX_PASTE_BYTES + 1);
    if ("over" in r) return err(`the pasted text is over ${MAX_PASTE_BYTES.toLocaleString("en-US")} bytes: not read`), 1;
    if ("error" in r) return err(`cannot read stdin: ${r.error}`), 1;
    const blocks = exportBlocks(r.text) as { doc?: unknown; reviews?: unknown }[];
    if (blocks.length === 0) return err(`no ${EXPORT_FORMAT} export block in the pasted text: paste the whole block the page's comments list offers (it starts {"format": "${EXPORT_FORMAT}")`), 1;
    // Only blocks written on this doc, --force or not: --force only lets in comments on records that changed since.
    const me = docIdOf(file);
    const mine = blocks.filter((b) => b.doc === me);
    const others = blocks.length - mine.length;
    if (mine.length === 0) {
      const ids = [...new Set(blocks.map((b) => cleanLine(String(b.doc ?? "(no doc)"), 60)))];
      return err(`the pasted text holds ${blocks.length} export block${blocks.length === 1 ? "" : "s"}, all written on another doc (${ids.slice(0, 5).join(", ")}), not ${cleanLine(me, 80)}: import ${blocks.length === 1 ? "it" : "them"} into the doc ${blocks.length === 1 ? "it was" : "they were"} written on. Nothing imported`), 1;
    } else {
      data = { ...mine[0], doc: (mine[0] as { doc?: unknown }).doc, reviews: mine.flatMap((b) => (Array.isArray(b.reviews) ? b.reviews : [])) };
      if (others) leftOut = `; ${others} block${others === 1 ? "" : "s"} for another doc left out`;
    }
  } else {
    let text: string;
    try {
      text = readFileSync(from, "utf8");
    } catch (e) {
      return err(`Cannot read ${from}: ${(e as Error).message}`), 1;
    }
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
      return err(`${from} is not valid JSON`), 1;
    }
  }
  const plan = planImport(doc, file, data, { force, from });
  if (!plan.ok) {
    for (const e of plan.errors) err(e);
    return 1;
  }
  const { me, total, fresh, dup, stale, theirTitle } = plan;
  const say = (r: Review) => `${label(r.kind)} on ${clean(r.anchor.recordId, 60)}${r.anchor.element ? ` (${clean(r.anchor.element, 60)})` : ""} by ${clean(r.reader, 40)}: ${clean(r.text || r.anchor.quote, 80)}`;
  const skipped = `${dup ? ` (${dup} already imported, skipped)` : ""}${stale && fresh.length ? `; ${stale} of the ${total} ${stale === 1 ? "was" : "were"} written on an earlier version of ${stale === 1 ? "its" : "their"} record` : ""}${leftOut}`;
  if (p.f["dry-run"]) {
    for (const r of fresh) out(`would import: ${say(r)}`);
    return out(`dry run: ${fresh.length} review${fresh.length === 1 ? "" : "s"} for ${me}${skipped}, nothing written`), 0;
  }
  const done = applyImport(file, plan);
  for (const r of fresh.slice(0, done.written)) out(`  ${r.id}  ${say(r)}`);
  if (done.error) return err(`only ${done.written} of ${fresh.length} reviews were written (${done.error}); run the same import again for the rest`), 1;
  out(`Imported ${fresh.length} review${fresh.length === 1 ? "" : "s"} for ${me}${skipped}`);
  return 0;
}

const line = (r: Review) => `${r.id}  ${(r.status === "pending" ? (r.fyi ? "fyi" : "open") : r.status).padEnd(9)}  ${label(r.kind)} on ${clean(r.anchor.recordId, 60)} by ${clean(r.reader, 40) || "no name"}${r.created ? ` (${r.created.slice(0, 10)})` : ""}: ${clean(r.text || r.anchor.quote || "", 80)}${r.suggestion ? ` [suggestion${r.suggestion.by === "agent" ? " by agent" : ""}]` : ""}${r.replies?.length ? ` [${r.replies.length} repl${r.replies.length === 1 ? "y" : "ies"}]` : ""}`;

function list(args: string[]): number {
  const p = parse(args, [], ["all"]);
  if (typeof p === "string") return err(p), 1;
  const file = p.pos[0];
  if (!file || p.pos.length !== 1) return err(`usage: ${CMD} reviews list <file.md> [--all]`), 1;
  if (!docOk(file)) return 1;
  const set = loadReviews(file);
  const shown = listedReviews(set, Boolean(p.f.all));
  for (const r of shown) out(line(r));
  const others = [...set.others.values()].reduce((a, b) => a + b, 0);
  out(`${shown.length} of ${set.mine.length} review${set.mine.length === 1 ? "" : "s"} for ${docIdOf(file)}${p.f.all ? "" : " shown (open only, --all for the rest)"}${others ? `; ${others} belong to other docs` : ""}${set.unassigned.length ? `; ${set.unassigned.length} unassigned` : ""}${set.unreadable.length ? `; ${set.unreadable.length} could not be read (${CMD} check names them)` : ""}`);
  return 0;
}

/** The reviews `reviews list` shows: this doc's own, open ones only unless `all`. Shared with the MCP list_comments tool. */
export function listedReviews(set: ReturnType<typeof loadReviews>, all: boolean): Review[] {
  // A reply typed in the agent thread (kind reply) is part of that thread, not a request of its own: it is listed only with --all.
  return set.mine.filter((r) => all || (r.kind !== "reply" && r.status !== "resolved" && r.status !== "discarded" && r.status !== "approved"));
}

export type ReviewAction = { ok: true; review: Review; what: string; did: string; written: boolean; /** Already resolved and nothing to add. */ unchanged?: true } | { ok: false; error: string };

/**
 * Reply to or resolve one of this doc's reviews: the one write path `reviews reply`, `reviews resolve` and the MCP
 * reply_comment and resolve_comment tools share. Text and name lose control and direction characters before they are
 * stored. It never approves: the only status it writes is resolved.
 */
export function actOnReview(file: string, verb: "resolve" | "reply", id: string, o: { text?: string; by: string; dry?: boolean }): ReviewAction {
  const said = o.text === undefined ? undefined : plainText(o.text);
  if (verb === "reply" && !said) return { ok: false, error: "a reply needs text" };
  if (said !== undefined && said.length > 2000) return { ok: false, error: "the text is longer than 2000 characters" };
  const by = plainName(o.by).slice(0, 64) || "author";
  const found = findReview(file, id);
  if (!found.ok) return found;
  const describe = (r: Review) => { const said = clean(r.text || r.anchor.quote || "", 80); return `${label(r.kind)} on ${clean(r.anchor.recordId, 60)} by ${clean(r.reader, 40) || "no name"}${said ? `: ${said}` : ""}`; };
  if (verb === "resolve" && found.review.status === "resolved" && !said) return { ok: true, review: found.review, what: describe(found.review), did: "nothing", written: false, unchanged: true };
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
      const next = patchReview(cur, { status: "resolved", resolvedBy: by });
      if (!next.ok) return next;
      cur = next.review;
    }
    return { ok: true, review: cur };
  };
  const planned = apply(found.review);
  if (!planned.ok) return planned;
  const did = verb === "resolve" ? `${said ? `reply as ${by}, then ` : ""}resolve` : `reply as ${by}`;
  if (o.dry) return { ok: true, review: planned.review, what: describe(planned.review), did, written: false };
  const done = updateReview(file, found.review.id, apply);
  if (!done.ok) return done;
  return { ok: true, review: done.review, what: describe(done.review), did, written: true };
}

export type SuggestAction = { ok: true; review: Review; what: string; record: string; words: { before: number; after: number }; written: boolean } | { ok: false; error: string };

/**
 * The agent's answer to an ask, as a suggestion on that same card: the one write path `reviews suggest` and the MCP
 * suggest_comment tool share. `text` is the record's whole new body. It is checked like a reader's suggestion
 * (checkSuggestion), against the record as it reads now (base = its hash now, before = its body now), and tried as the
 * edit Accept would make, so a text the doc would refuse is refused here. It writes the review file and nothing else:
 * never the doc, never a status. Accept or Decline is the author's own act on the page.
 */
export function suggestOnReview(file: string, id: string, text: string, o: { dry?: boolean } = {}): SuggestAction {
  const found = findReview(file, id);
  if (!found.ok) return found;
  const describe = (r: Review) => { const said = clean(r.text || r.anchor.quote || "", 80); return `${label(r.kind)} on ${clean(r.anchor.recordId, 60)} by ${clean(r.reader, 40) || "no name"}${said ? `: ${said}` : ""}`; };
  // Whether this review can take a suggestion, asked of the copy found now and again of the one on disk under the lock.
  const open = (r: Review): string | null => {
    if (!SUGGEST_KINDS.includes(r.kind)) return "a suggestion goes on a comment or a Simpler or More detail ask";
    if (r.status !== "pending") return `${r.id} is ${r.status}: a suggestion goes on an open comment or ask`;
    // The agent may put a new text in place of its own waiting one (the author replied asking for another); never over a reader's.
    if (r.suggestion && r.suggestion.by !== "agent") return `${r.id} already carries a reader's suggestion: the author accepts or declines it on the page`;
    if (r.fyi) return "that comment is a remark (FYI): a suggestion goes on one that asks for action";
    if (r.anchor.element) return "that comment is on a part of a drawing: a suggestion can only change a text record";
    return null;
  };
  // Only a review of this doc: one with no doc field can never be accepted from this doc's page.
  if (found.review.doc !== docIdOf(file)) return { ok: false, error: `${found.review.id} is not a review of this doc` };
  const shut = open(found.review);
  if (shut) return { ok: false, error: shut };
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch {
    return { ok: false, error: "the doc could not be read" };
  }
  const { doc, errors } = parseDoc(source, file);
  if (errors.length > 0) return { ok: false, error: `the doc has errors, fix them first: ${errors.map(formatError).join("; ")}` };
  const rec = doc.records.find((r) => r.id === found.review.anchor.recordId);
  const typeBad = suggestionTypeProblem(rec);
  if (typeBad || !rec) return { ok: false, error: typeBad ?? "that record is not in this doc" };
  // The page shows no suggestion on a hidden record (its words are the record's), so one could never be accepted.
  if (rec.visibility === "hidden") return { ok: false, error: "that record is hidden: a suggestion on it would not be shown" };
  const nl = (s: string) => s.replace(/\r\n/g, "\n");
  const base = recordHash(rec);
  const before = nl(rec.body).trim();
  const checked = checkSuggestion({ v: 1, kind: "text", base, before, after: nl(text).trim() }, base);
  if (!checked.ok) return { ok: false, error: checked.error.replace("suggestion.after", "the text").replace("suggestion.before", "the record's text") };
  // The edit Accept would run, planned and thrown away: what the doc would refuse (a ::: line, a link the URL policy refuses) is refused now.
  const tried = runOp(source, file, "set", { id: rec.id, key: "text", value: checked.value.after, raw: "1" }, {});
  if (!tried.ok) return { ok: false, error: `the doc would not take that text: ${tried.errors.join("; ")}` };
  if (tried.source === source) return { ok: false, error: "suggestion changes nothing" };
  const suggestion: Suggestion = { ...checked.value, by: "agent" };
  const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
  const words = { before: count(before), after: count(checked.value.after) };
  const record = clean(rec.id, 60);
  if (o.dry) return { ok: true, review: { ...found.review, suggestion }, what: describe(found.review), record, words, written: false };
  const done = updateReview(file, found.review.id, (cur) => {
    const no = open(cur);
    return no ? { ok: false, error: no } : { ok: true, review: { ...cur, suggestion } };
  }, "reader");
  if (!done.ok) return done;
  return { ok: true, review: done.review, what: describe(done.review), record, words, written: true };
}

function suggest(args: string[]): number {
  const p = parse(args, ["text-file"], ["dry-run"]);
  if (typeof p === "string") return err(p), 1;
  const [file, id] = p.pos;
  const from = p.f["text-file"];
  if (!file || !id || p.pos.length !== 2 || !from) return err(`usage: ${CMD} reviews suggest <file.md> <review-id> --text-file F|- [--dry-run]`), 1;
  if (from === "-" && process.stdin.isTTY) return err(`--text-file - reads stdin, and stdin is a terminal here: pipe the text in (cat new.txt | ${CMD} reviews suggest ...) or give a file path`), 1;
  // Read before the doc: four bytes a character at most, so anything longer is over the limit whatever it holds.
  const r = readCapped(from, SUGGEST_MAX * 4 + 1);
  if ("over" in r) return err(`the text is longer than ${SUGGEST_MAX} characters`), 1;
  if ("error" in r) return err(`cannot read the text: ${clean(r.error, 200)}`), 1;
  if (!docOk(file)) return 1;
  let res: SuggestAction;
  try {
    res = suggestOnReview(file, id, r.text.replace(/^﻿/, ""), { dry: Boolean(p.f["dry-run"]) });
  } catch (e) {
    return err(clean((e as Error).message, 300)), 1;
  }
  if (!res.ok) return err(clean(res.error, 600)), 1;
  const said = `a new text for ${res.record} (${res.words.before} word${res.words.before === 1 ? "" : "s"} now, ${res.words.after} suggested) on ${res.review.id} (${res.what})`;
  if (!res.written) return out(`dry run: would suggest ${said}; nothing written`), 0;
  out(`Suggested ${said}. The doc is not changed: the author accepts or declines it on the page`);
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
  if (!docOk(file)) return 1;
  let res: ReviewAction;
  try {
    res = actOnReview(file, verb, id, { ...(said ? { text: said } : {}), by: p.f.by ?? "", dry: Boolean(p.f["dry-run"]) });
  } catch (e) {
    return err((e as Error).message), 1;
  }
  if (!res.ok) return err(res.error), 1;
  const r = res.review;
  if (res.unchanged) return out(`${r.id} is already resolved, no change`), 0;
  if (!res.written) return out(`dry run: would ${res.did} ${r.id} (${res.what}); nothing written`), 0;
  const by = plainName(p.f.by ?? "").slice(0, 64) || "author";
  out(`${verb === "resolve" ? "Resolved" : "Replied to"} ${r.id} (${res.what})${verb === "resolve" && said ? `, with a note from ${by}` : verb === "reply" ? ` as ${by}` : ""}`);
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
  if (sub === "suggest") return suggest(args.slice(1));
  if (sub === "import") return importCmd(args.slice(1));
  if (sub === "adopt") return adopt(args.slice(1));
  err(`${CMD} reviews needs one of: list, resolve, reply, suggest, import, adopt\n${REVIEWS_HELP}`);
  return 1;
}
