// `reviews` subcommands: what the author does to comments and asks from the terminal. Each one works on the reviews of
// the doc it is given and no other doc's, through the same change function the server uses.
import { readFileSync } from "node:fs";
import { CMD } from "./brand.js";
import { ASK_KINDS } from "./ask-core.js";
import { parseDoc } from "./parse.js";
import { formatError } from "./records.js";
import { docIdOf, findReview, loadReviews, patchReview, writeReview, type Review } from "./reviews.js";

export const REVIEWS_HELP = `  ${CMD} reviews list <file.md> [--all]   This doc's open comments and asks, one per line with its id (--all: resolved and discarded too). Reviews of other docs in the folder are never listed
  ${CMD} reviews resolve <file.md> <review-id> [--note T] [--by NAME] [--dry-run]   Mark a comment or ask resolved. --note adds a closing reply first (signed --by, default "author"). The id may be shortened to its ending when that is unique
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
function docOk(file: string): boolean {
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    err(`Cannot read ${file}: ${(e as Error).message}`);
    return false;
  }
  const { errors } = parseDoc(source, file);
  if (errors.length > 0) {
    for (const e of errors) err(formatError(e));
    return false;
  }
  return true;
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
  err(`${CMD} reviews needs one of: list, resolve, reply\n${REVIEWS_HELP}`);
  return 1;
}
