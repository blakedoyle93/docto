// Deterministic doc edits: insert records, add sections. Pure text in, text out; every edit is
// re-parsed before it is returned, so a result that would fail `docto check` is never produced.
import { attrBraces, attrTokens } from "./attr-tokens.js";
import { validateDiagram } from "./answer.js";
import { nextFreeId, parseDoc } from "./parse.js";
import { targets } from "./graph.js";
import { parseFlow } from "./flow.js";
import { parseSequence } from "./sequence.js";
import { parseTimeline } from "./timeline.js";
import { hiddenChar, parseSchema } from "./schema.js";
import { isPlaceholder, plainMsg, ACTION_STATES, ASSUMPTION_STATES, REQ_PRIORITIES, REQ_STATES, STATUSES, AUDIENCES, DECISION_STATES, DEPTHS, DOC_STATUSES, NOTE_TONES, PROBLEM_SOURCES, SOURCE_KINDS, VERIFY_KEYS, type Audience, type DocRecord, type RecordType } from "./records.js";
import { badName, decisionModel, detectSource, isDate, sourceUrl, today } from "./decisions.js";
import { PROBLEM_QUESTIONS_MAX, QUESTION_MAX, parseFigure, parseImpact, parseOptions, parseProblem } from "./intake.js";
import { CMD, NAME } from "./brand.js";
import { DIRECTIVE_CLOSE, fenceMap } from "./fences.js";
import { refusedScheme } from "./url-policy.js";
import { visibleSiblings, type Shown } from "./order.js";
import { SRC_LONG, srcTooLong } from "./src-limit.js";
import { APPROVED_BY, APPROVED_ON, type Approval } from "./approval.js";
import { approvalLeak, docRefs, says, verifiedLeak } from "./approval-leak.js";
import { IMAGE_HASH, imageStamp, loadFigureSet, type FigureSet } from "./figure.js";

export type EditResult = { ok: true; source: string; id: string; at: number; /** Things the edit did that the author did not ask for by name (an approval taken back). Printed by the CLI, dry run or not. */ notes?: string[] } | { ok: false; errors: string[] };

const ID = /^[A-Za-z][\w-]*$/;
/** The first line of a doc with frontmatter, with or without a byte-order mark before it. */
const isFrontmatterOpen = (line: string | undefined) => line === "---" || line === "\uFEFF---";
const eol = (src: string) => (src.includes("\r\n") ? "\r\n" : "\n");
const fail = (...errors: string[]): EditResult => ({ ok: false, errors });

/** `k=v`, quoted when the value needs it. Returns null for values that cannot be quoted. */
function attr(k: string, v: string): string | null {
  if (v.includes('"') || v.includes("\n")) return null;
  return /^[\w.,:@/#-]+$/.test(v) ? `${k}=${v}` : `${k}="${v}"`;
}

function attrs(pairs: [string, string | undefined][]): { text: string } | { error: string } {
  const out: string[] = [];
  for (const [k, v] of pairs) {
    if (v === undefined || v === "") continue;
    const a = attr(k, v);
    if (a === null) return { error: `${k}: quotes and newlines are not allowed in an attribute` };
    out.push(a);
  }
  return { text: out.join(" ") };
}

/**
 * A new id: one past the highest number in use for this prefix and section. A gap left by a deleted record is not
 * filled, so an id that a review, a link in another branch or a reader's bookmark still names is not handed out again.
 */
function freeId(prefix: string, section: string, taken: Set<string>): string {
  const stem = `${prefix}-${section}`;
  return taken.has(`${stem}-1`) || [...taken].some((t) => t.startsWith(`${stem}-`) && /^\d{1,9}$/.test(t.slice(stem.length + 1))) ? nextFreeId(`${stem}-1`, taken) : `${stem}-1`;
}

/** Text as it is compared and hashed for an id: trimmed, runs of white space as one space. */
const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/** FNV-1a over the text's UTF-16 units, 32 bits. Not a secret, only a short stable name for a text. */
function fnv(text: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * The id a claim or evidence gets from what it says: prefix-section-xxxx, a letter then three base-36 characters of a
 * hash of the text (about 1.2 million possible). Two authors who add different texts on two branches almost always
 * get different ids, and git merges both; the rare clash is a duplicate id, which check reports with the rename-id
 * that fixes it. If the four characters are in use in this doc (by another text) the id grows by a character until it is free.
 */
export function textId(prefix: string, section: string, text: string, taken: ReadonlySet<string>): string {
  const t = squash(text);
  const a = fnv(t, 2166136261);
  const b = fnv(t, a ^ 0x9e3779b9);
  // Low digits first: every one of them takes all 36 values (the top digit of a 32-bit number in base 36 is 0 or 1).
  // The letter comes from the second hash, so it is independent of them: 26 x 36^3, about 1.2 million ids of four characters.
  const low = (n: number) => [...n.toString(36).padStart(7, "0")].reverse().join("").slice(0, 6);
  const chars = "abcdefghijklmnopqrstuvwxyz"[b % 26] + low(a) + low(Math.floor(b / 26));
  for (let n = 4; n <= chars.length; n++) {
    const id = `${prefix}-${section}-${chars.slice(0, n)}`;
    if (!taken.has(id)) return id;
  }
  return nextFreeId(`${prefix}-${section}-${chars}-1`, taken);
}

function load(src: string, file: string) {
  const { doc, errors } = parseDoc(src, file);
  return { doc, errors: errors.map((e) => `${e.file}:${e.line}: ${e.message}`) };
}

/** Insert a finished block into the file after record `after`, else at the end of `section`. */
/** Sentinel for `after`: put the block before the first record of the section. runOp sets it from the `first` arg. */
export const FIRST = "@first";

/**
 * The last word on every insert, whatever the op: the edit added exactly one record, the one it was asked for, of the
 * type it was asked for, and every record that was there is still there in the same order. A body that closes its own
 * block and opens another (a stray ::: followed by :::decision{...}) fails here even if a guard upstream missed it.
 */
function oneRecordAdded(before: { records: DocRecord[] }, after: { records: DocRecord[] }, newId: string, block: string[]): string | null {
  const type = /^:::([a-z]+)/.exec(block[0] ?? "")?.[1];
  const rec = after.records.find((r) => r.id === newId);
  const rest = after.records.filter((r) => r.id !== newId);
  const same = rest.length === before.records.length && rest.every((r, i) => r.id === before.records[i]?.id && r.type === before.records[i]?.type && r.status === before.records[i]?.status);
  if (!rec || rec.type !== type || after.records.length !== before.records.length + 1 || !same) {
    return "the text would not stay inside its record (check for stray ::: or code fences), nothing written";
  }
  return null;
}

function insertBlock(src: string, file: string, section: string, after: string | undefined, block: string[], newId: string): EditResult {
  const { doc, errors } = load(src, file);
  if (errors.length) return fail("fix these first:", ...errors);
  if (!doc.sections.some((s) => s.id === section)) return fail(`section "${section}" is not declared in frontmatter`);
  let anchor: DocRecord | undefined;
  const head = after === FIRST ? doc.records.find((r) => r.section === section) : undefined;
  if (head) {
    const nl = eol(src);
    const lines = src.split(/\r?\n/);
    if (lines[lines.length - 1] === "") lines.pop();
    const at = head.line - 1;
    lines.splice(at, 0, ...block, "");
    const next = lines.join(nl) + nl;
    const check = load(next, file);
    if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
    const escaped = oneRecordAdded(doc, check.doc, newId, block);
    if (escaped) return fail(escaped);
    return { ok: true, source: next, id: newId, at: at + 1 };
  }
  if (after === FIRST) after = undefined;
  if (after !== undefined) {
    anchor = doc.records.find((r) => r.id === after);
    if (!anchor) return fail(`--after: no record "${after}"`);
  } else {
    const inSection = doc.records.filter((r) => r.section === section);
    anchor = inSection[inSection.length - 1] ?? doc.records[doc.records.length - 1];
  }
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  const at = anchor ? anchor.endLine : lines.length;
  lines.splice(at, 0, "", ...block);
  const next = lines.join(nl) + nl;
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  const escaped = oneRecordAdded(doc, check.doc, newId, block);
  if (escaped) return fail(escaped);
  return { ok: true, source: next, id: newId, at: at + 2 };
}

export interface AddChart {
  section: string; after?: string; id?: string; kind?: string; x: string; y: string; unit: string;
  caption: string; csv: string; source?: string; depth?: string; audience?: string;
  /** A second series in the same csv, drawn behind the first; and a second y series on its own scale. */
  compare?: string; compareLabel?: string; overlay?: string; overlayLabel?: string; overlayUnit?: string;
  /** The sample-size column (a column called n is read without it) and the n under which a row is flagged. */
  n?: string; minN?: string;
  /** kind=stacked or kind=area: the columns stacked on y, comma separated (`series=a,b`), same unit. */
  series?: string;
  /** Notes on rows, `x-label | text`, rows separated by \n. */
  annotations?: string;
}

export function addChart(src: string, file: string, o: AddChart): EditResult {
  const { doc } = load(src, file);
  const id = o.id ?? freeId("chart", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([
    ["id", id], ["section", o.section], ["audience", o.audience], ["depth", o.depth ?? "detail"],
    ["kind", o.kind ?? "bar"], ["x", o.x], ["y", o.y], ["unit", o.unit],
    ["compare", o.compare], ["compare-label", o.compareLabel], ["overlay", o.overlay], ["overlay-label", o.overlayLabel], ["overlay-unit", o.overlayUnit], ["n", o.n], ["min-n", o.minN], ["series", o.series],
    ["source", o.source], ["caption", o.caption], ["status", "pending"],
  ]);
  if ("error" in a) return fail(a.error);
  const csv = o.csv.replace(/\\n/g, "\n").trim();
  if (csv.includes("```") || COLON_LINE.test(csv)) return fail("csv must not contain code fences or a line starting with ::");
  const notes = (o.annotations ?? "").replace(/\\n/g, "\n").trim();
  if (notes.includes("```") || /^:::/m.test(notes)) return fail("annotations must not contain code fences or :::");
  return insertBlock(src, file, o.section, o.after, [`:::chart{${a.text}}`, "```csv", ...csv.split("\n"), "```", ...(notes ? ["```annotations", ...notes.split("\n"), "```"] : []), ":::"], id);
}

export interface AddSummary { section: string; after?: string; id?: string; text: string; depth?: string; raw?: boolean }

export function addSummary(src: string, file: string, o: AddSummary): EditResult {
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  if (!o.text.trim()) return fail("--text is empty");
  const { doc } = load(src, file);
  const id = o.id ?? freeId("sum", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["depth", o.depth ?? "summary"], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const text = (o.raw ? o.text.replace(/\r\n/g, "\n") : o.text.replace(/\\n/g, "\n")).trim();
  const bad = unsafeText(text);
  if (bad) return fail(bad);
  return insertBlock(src, file, o.section, o.after, [`:::summary{${a.text}}`, ...text.split("\n"), ":::"], id);
}

/**
 * A body line that starts with `::` would close or open a record block, unless it sits inside a code fence, where the
 * parser reads it as content (fences.ts: both sides use the same scanner). The caller's re-parse has the last word.
 */
/** Why a src (where evidence comes from) may not be written, or null: the central URL policy's word on its scheme. */
export { SRC_LONG };

function badSrc(src: string | undefined): string | null {
  const scheme = src === undefined ? null : refusedScheme(src);
  return scheme ? `src: a ${scheme}: address is not allowed. Give an https link, a path in the repo (src/holds/ttl.ts:42) or plain words` : null;
}

function unsafeText(text: string): string | null {
  const lines = text.split("\n");
  const { inside, open } = fenceMap(lines);
  if (open) return "text has an unclosed code fence";
  if (lines.some((l, i) => !inside[i] && /^\s*::/.test(l))) return "text must not have a line starting with :: outside a code fence (it would close or open a record block)";
  return null;
}

/**
 * A line that starts with :: (after any whitespace but a line break): the text could close or open a record block.
 * No `m` flag: with it ^ matches after U+2028 and U+2029, which \s also matches, and a run of them was quadratic. A line
 * break here is \n, \r, U+2028 or U+2029, as the flag meant; a start is tried only at one, so the scan is linear.
 */
export const COLON_LINE = /(?:^|[\n\r\u2028\u2029])[^\S\n\r\u2028\u2029]*::/;

/** C0 and C1 control characters (and DEL): never in a source; in text only a tab and a newline are fine. */
const CONTROL_SRC_RE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
/** One check for every source-like value: control and direction characters (a newline is caught by attr()) and the invisible ones the schema parser also refuses. */
const CONTROL_SRC = { test: (s: string): boolean => CONTROL_SRC_RE.test(s) || hiddenChar(s) };
const CONTROL_TEXT = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;

/** The most records one answer may cite. */
export const MAX_CITES = 12;
export const TEXT_TYPES = ["note", "claim", "evidence", "decision", "risk", "term", "goal", "action", "assumption", "requirement", "answer"] as const;
export type TextType = (typeof TEXT_TYPES)[number];

export interface AddText {
  section?: string; after?: string; id?: string; text: string; depth?: string; audience?: string;
  /** Evidence only: the claim it supports. */
  for?: string;
  /** Evidence only: free-text source. */
  src?: string;
  /** Claim only: `src|text`, writes an evidence record right after the claim in the same edit. */
  evidence?: string;
  /** Claim only: the same pair as two values (a source that holds a | goes here). Give both, and not evidence. */
  evidenceSource?: string; evidenceText?: string;
  /** Text is taken as written (from a file): no `\n` unescaping. */
  raw?: boolean;
  /** Answer only: the ids of the records it relies on (`cites=`), space or comma separated. */
  cites?: string;
  /** Note only: `info`, `warn` or `tip` makes it a callout. */
  tone?: string;
  /** Decision only. `by` is written as decided_by. */
  date?: string; by?: string; state?: string; source?: string; url?: string; supersedes?: string;
  /** Action only: who owns it, and the day it is due. */
  owner?: string; due?: string;
  /** Requirement only: must, should or could. */
  priority?: string;
}

const DECISION_FIELDS = ["date", "by", "state", "source", "url", "supersedes"] as const;
/** The PO kit: the state words each type takes (the parser reads the same lists), and the order they are written in. */
const KIT_STATES: Partial<Record<TextType, readonly string[]>> = { action: ACTION_STATES, assumption: ASSUMPTION_STATES, requirement: REQ_STATES };

/** Check the PO kit fields of an add before anything is written. Returns the attribute pairs or an error. */
function kitAttrs(type: TextType, o: AddText): [string, string | undefined][] | string {
  const states = KIT_STATES[type];
  if (o.state !== undefined && states && !states.includes(o.state)) return `--state must be one of ${states.join(", ")}`;
  if (type === "action") {
    if (o.due !== undefined && !isDate(o.due)) return `--due "${plainMsg(o.due).slice(0, 40)}" is not a real date written YYYY-MM-DD`;
    if (o.owner !== undefined) {
      const bad = badName(o.owner);
      if (bad) return `--owner ${bad}`;
    }
    return [["owner", o.owner], ["due", o.due], ["state", o.state]];
  }
  if (type === "requirement") {
    if (o.priority !== undefined && !(REQ_PRIORITIES as readonly string[]).includes(o.priority)) return `--priority must be one of ${REQ_PRIORITIES.join(", ")}`;
    return [["priority", o.priority], ["state", o.state]];
  }
  if (type === "assumption") return [["state", o.state]];
  return [];
}

/** Check the decision fields before anything is written. Returns the attribute pairs or an error. */
function decisionAttrs(o: AddText, doc: { records: DocRecord[] }): [string, string | undefined][] | string {
  if (o.date !== undefined && !isDate(o.date)) return `--date "${o.date}" is not a real date written YYYY-MM-DD`;
  if (o.by !== undefined) {
    const bad = badName(o.by);
    if (bad) return `--by ${bad}`;
  }
  if (o.state !== undefined && !(DECISION_STATES as readonly string[]).includes(o.state)) return `--state must be one of ${DECISION_STATES.join(", ")}`;
  let source = o.source;
  let url = o.url;
  if (url !== undefined) {
    const u = sourceUrl(url);
    if ("error" in u) return `--url ${u.error}`;
    url = u.href;
    source ??= detectSource(url) ?? undefined;
    if (source === undefined) return `--url needs --source (${SOURCE_KINDS.join(", ")}): the link's host is not one ${NAME} recognises`;
  }
  if (source !== undefined && !(SOURCE_KINDS as readonly string[]).includes(source)) return `--source must be one of ${SOURCE_KINDS.join(", ")}`;
  if (o.supersedes !== undefined) {
    const t = doc.records.find((r) => r.id === o.supersedes);
    if (!t) return `--supersedes: no record "${o.supersedes}"`;
    if (t.type !== "decision") return `--supersedes: "${o.supersedes}" is a ${t.type}, it must be a decision`;
  }
  return [["date", o.date], ["decided_by", o.by], ["state", o.state], ["source", source], ["url", url], ["supersedes", o.supersedes]];
}

/**
 * state=superseded is derived, in the same edit, so the file says what the viewer shows: an older made decision is
 * superseded exactly while a made decision supersedes it. Compared before and after, so deleting, repointing or
 * un-making the newer decision restores the older one, and a hand-written superseded with no link is left alone.
 */
function syncSuperseded(before: string, res: EditResult, file: string): EditResult {
  if (!res.ok) return res;
  // Ids named by a decision that was really taken (made, or made and later superseded itself) and approved. A proposal or a rejection strikes nothing.
  const struck = (src: string) => {
    const out = new Set<string>();
    for (const r of load(src, file).doc.records) {
      const d = r.decision;
      // And approved: a decision still pending review strikes nothing, the same rule pending evidence follows.
      if (r.type === "decision" && r.status === "approved" && d?.supersedes && (d.state === "made" || d.state === "superseded")) out.add(d.supersedes);
    }
    return out;
  };
  const was = struck(before);
  const now = struck(res.source);
  let source = res.source;
  for (const r of load(res.source, file).doc.records) {
    if (r.type !== "decision") continue;
    const st = r.decision?.state ?? "made";
    // Only a made decision is struck; only one this link struck is restored. Proposed and rejected are never touched.
    const want = now.has(r.id) && st === "made" ? "superseded" : was.has(r.id) && !now.has(r.id) && st === "superseded" ? "made" : null;
    if (!want) continue;
    const m = setAttr(source, file, { id: r.id, key: "state", value: want, noSync: true });
    if (!m.ok) return m;
    source = m.source;
  }
  return { ...res, source };
}

/** Attributes that only place a record (which lens, how deep, where): changing one does not change what was approved. */
/** Written on a conflict whose approval an edit took back (was=approved): see dropApproval and counted. Not settable by hand. */
const WAS = "was";
const PLACEMENT_KEYS = ["audience", "depth", "visibility", "section", "lens"];

/**
 * An approval is of what the record said when it was approved. When an edit changes an approved record's text or any
 * attribute that carries content, the record goes back to status=pending in the same edit, and the result says so.
 * `keep`: the author passed --keep-status. Changing status itself, or only where a record is placed, takes nothing back.
 */
/** Keys that file a record without changing what it states: a date, a ticket's state, the links beside it. */
const METADATA_KEYS = ["date", "ticket-status", "refs", "refs-checked"];
/** True when setting `key` on a record of this type leaves its approval alone. */
export function keepsApproval(type: RecordType, key: string): boolean {
  if (key === "status" || PLACEMENT_KEYS.includes(key) || METADATA_KEYS.includes(key)) return true;
  // A still's day files the figure; the image (src) and the design link readers are sent to (url) are what was approved.
  if (type === "figure" && key === "captured") return true;
  // A caption on a decision or a claim is a label beside the statement, not the statement.
  if (key === "caption" && (type === "decision" || type === "claim")) return true;
  // resolved and note are the conflict's own status: closing a dispute is not rewriting it.
  return type === "conflict" && (key === "resolved" || key === "note");
}

function dropApproval(before: string, res: EditResult, file: string, o: { id: string; what: string; keep?: boolean | undefined }): EditResult {
  if (!res.ok || o.keep || res.source === before) return res;
  const old = load(before, file).doc;
  const was = old.records.find((r) => r.id === o.id);
  if (!was || was.status !== "approved") return res;
  const written = /[{\s]status=/.test(before.split(/\r?\n/)[was.line - 1] ?? "");
  let back = setAttr(res.source, file, { id: o.id, key: "status", value: "pending" });
  if (!back.ok) return back;
  const stamp = [was.extra?.[APPROVED_BY], was.extra?.[APPROVED_ON]].filter((x): x is string => !!x);
  const notes = [...(res.notes ?? []), `${o.id}: was approved${written ? "" : " (no status written)"}, now status=pending (its ${o.what} changed after approval). Approve it again once checked, or pass --keep-status to keep the approval${stamp.length ? `. Its ${APPROVED_BY} and ${APPROVED_ON} (${stamp.join(", ")}) were taken off` : ""}`];
  if (was.type === "conflict") {
    // An open dispute that was approved keeps lowering the rings while its new wording waits for review.
    back = setAttr(back.source, file, { id: o.id, key: WAS, value: "approved", noSync: true });
    if (!back.ok) return back;
    notes.push(`${o.id}: still counts as an open contradiction until it is approved again or resolved`);
  }
  const target = was.decision?.supersedes;
  if (was.type === "decision" && target && decisionModel(old).items.find((t) => t.r.id === target)?.replacedBy?.id === o.id) {
    notes.push(`${o.id}: ${target} is no longer struck through, because ${o.id}, which supersedes it, is pending again`);
  }
  return { ...res, source: back.source, notes };
}

/** claim, evidence, decision, risk, term, goal: one text record, defaults depth=detail, status=pending. */
export function addText(type: TextType, src: string, file: string, o: AddText): EditResult {
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  if (o.audience !== undefined) {
    const parts = o.audience.split(",");
    if (parts.some((p) => !(AUDIENCES as readonly string[]).includes(p))) return fail(`--audience must be ${AUDIENCES.join(", ")}, comma separated`);
  }
  if (o.src !== undefined && type !== "evidence") return fail("--src only applies to evidence");
  const srcBad = badSrc(o.src);
  if (srcBad) return fail(srcBad);
  if (o.for !== undefined && type !== "evidence") return fail("--for only applies to evidence");
  if (o.cites !== undefined && type !== "answer") return fail("--cites only applies to answer");
  if (o.tone !== undefined && type !== "note") return fail("--tone only applies to note");
  if (o.tone !== undefined && !(NOTE_TONES as readonly string[]).includes(o.tone)) return fail(`--tone must be one of ${NOTE_TONES.join(", ")}`);
  if ((o.evidence !== undefined || o.evidenceSource !== undefined || o.evidenceText !== undefined) && type !== "claim") return fail("--evidence only applies to claim");
  if (o.evidence !== undefined && (o.evidenceSource !== undefined || o.evidenceText !== undefined)) return fail("give --evidence \"source|text\", or --evidence-source with --evidence-text, not both");
  if ((o.evidenceSource === undefined) !== (o.evidenceText === undefined)) return fail("--evidence-source and --evidence-text go together: give both");
  if (type !== "decision") for (const k of DECISION_FIELDS) if (o[k] !== undefined && !(k === "state" && KIT_STATES[type])) return fail(`--${k} only applies to decision`);
  if (type !== "action") for (const k of ["owner", "due"] as const) if (o[k] !== undefined) return fail(`--${k} only applies to action`);
  if (type !== "requirement" && o.priority !== undefined) return fail("--priority only applies to requirement");
  const kit = kitAttrs(type, o);
  if (typeof kit === "string") return fail(kit);
  const text = (o.raw ? o.text.replace(/\r\n/g, "\n") : o.text.replace(/\\n/g, "\n")).trim();
  if (!text) return fail("--text is empty");
  const bad = unsafeText(text);
  if (bad) return fail(bad);
  if (type === "evidence" && (CONTROL_TEXT.test(text) || (o.src !== undefined && CONTROL_SRC.test(o.src)))) return fail("control characters are not allowed in evidence (a tab or newline is fine in the text only)");
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  let section = o.section;
  let after = o.after;
  if (type === "evidence") {
    if (!o.for) return fail("add-evidence needs for (the claim or decision id)");
    const target = doc.records.find((r) => r.id === o.for);
    if (!target) return fail(`--for: no record "${o.for}"`);
    if (target.type !== "claim" && target.type !== "decision" && target.type !== "assumption") return fail(`--for: "${o.for}" is a ${target.type}, evidence must support a claim, a decision or an assumption`);
    section ??= target.section;
    if (after === undefined) {
      // After the evidence already written straight under the target: the second piece reads second.
      after = target.id;
      for (let i = doc.records.indexOf(target) + 1; i < doc.records.length; i++) {
        const r = doc.records[i] as DocRecord;
        if (r.type !== "evidence" || r.for !== target.id) break;
        after = r.id;
      }
    }
  }
  if (!section) return fail(`add-${type} needs section`);
  let pair: { src: string; text: string } | undefined;
  if (o.evidence !== undefined || o.evidenceSource !== undefined) {
    const split = o.evidenceSource !== undefined;
    const i = (o.evidence ?? "").indexOf("|");
    const es = split ? (o.evidenceSource as string).trim() : i < 0 ? "" : (o.evidence as string).slice(0, i).trim();
    const et = (split ? (o.evidenceText as string) : i < 0 ? "" : (o.evidence as string).slice(i + 1)).replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
    if (!es || !et) return fail(split ? "--evidence-source and --evidence-text must both be non-empty" : '--evidence must be "source|text", both parts non-empty');
    const eb = unsafeText(et);
    if (eb) return fail(`--evidence: ${eb}`);
    const sb = badSrc(es);
    if (sb) return fail(`--evidence: ${sb}`);
    if (CONTROL_SRC.test(es) || CONTROL_TEXT.test(et)) return fail("--evidence: control characters are not allowed (a tab or newline is fine in the text only)");
    pair = { src: es, text: et };
  }
  const taken = new Set(doc.records.map((r) => r.id));
  // A claim's or evidence's id comes from its text (evidence: and what it is for), so two branches hand out the same one only for the same text (or, about once in a million pairs, by chance: check then names both).
  const hashed = type === "claim" || type === "evidence";
  const seedText = type === "evidence" ? `${text}\n${o.for}` : text;
  if (hashed && o.id === undefined) {
    const same = doc.records.find((r) => r.id === textId(type, section, seedText, new Set()));
    if (same && same.type === type && squash(same.body) === squash(text)) return fail(`this ${type} is already in the doc as ${same.id} (the same text). To add it a second time give it an id of its own: --id`);
  }
  const id = o.id ?? (hashed ? textId(type, section, seedText, taken) : freeId(type, section, taken));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  if (taken.has(id)) return fail(`id "${id}" is already used`);
  const dec = type === "decision" ? decisionAttrs(o, doc) : [];
  if (typeof dec === "string") return fail(dec);
  let cites: string | undefined;
  if (o.cites !== undefined) {
    const ids = [...new Set(o.cites.split(/[\s,]+/).filter(Boolean))];
    const known = new Set(doc.records.map((r) => r.id));
    if (ids.length > MAX_CITES) return fail(`--cites: ${ids.length} ids, the most one answer cites is ${MAX_CITES}`);
    const gone = ids.filter((c) => !known.has(c));
    if (gone.length) return fail(`--cites: no record "${gone[0]}"`);
    cites = ids.join(" ") || undefined;
  }
  const a = attrs([
    ["id", id], ["section", section], ["audience", o.audience], ["depth", o.depth ?? "detail"],
    ...(type === "evidence" ? ([["for", o.for], ["src", o.src]] as [string, string | undefined][]) : []),
    ...(type === "answer" ? ([["cites", cites]] as [string, string | undefined][]) : []),
    ...(type === "note" ? ([["tone", o.tone]] as [string, string | undefined][]) : []),
    ...dec,
    ...kit,
    ["status", "pending"],
  ]);
  if ("error" in a) return fail(a.error);
  const res = insertBlock(src, file, section, after, [`:::${type}{${a.text}}`, ...text.split("\n"), ":::"], id);
  if (!res.ok) return res;
  let next = res.source;
  let added = 1;
  let at = res.at;
  if (pair) {
    taken.add(id);
    const eid = textId("evidence", section, `${pair.text}\n${id}`, taken);
    const ea = attrs([["id", eid], ["section", section], ["audience", o.audience], ["depth", o.depth ?? "detail"], ["for", id], ["src", pair.src], ["status", "pending"]]);
    if ("error" in ea) return fail(`--evidence: ${ea.error}`);
    const r2 = insertBlock(next, file, section, id, [`:::evidence{${ea.text}}`, ...pair.text.split("\n"), ":::"], eid);
    if (!r2.ok) return r2;
    next = r2.source;
    added = 2;
    at = res.at;
  }
  // The re-parse already passed; also prove the text stayed inside its own record.
  const after2 = load(next, file);
  const rec = after2.doc.records.find((r) => r.id === id);
  if (after2.doc.records.length !== doc.records.length + added || !rec || rec.type !== type || rec.body.replace(/\r\n/g, "\n") !== text) {
    return fail("the text would not stay inside its record (check for stray ::: or code fences), nothing written");
  }
  if (type === "evidence" && o.src !== undefined && rec.extra.src !== o.src) return fail("the src would not stay inside its attribute, nothing written");
  if (type === "decision") {
    const want = Object.fromEntries(dec.filter(([, v]) => v !== undefined && v !== "")) as Record<string, string>;
    const got = rec.decision;
    const same = got && got.date === want.date && got.by === want.decided_by && got.state === (want.state ?? "made") && got.source === want.source && got.url === want.url && got.supersedes === want.supersedes;
    if (!same || Object.keys(rec.extra).length) return fail("a decision field would not stay inside its attribute, nothing written");
  }
  if (type === "action" || type === "assumption" || type === "requirement") {
    const k = rec.action ?? rec.assumption ?? rec.requirement;
    const want = Object.fromEntries(kit.filter(([, v]) => v !== undefined && v !== "")) as Record<string, string>;
    const got = rec.action ? { owner: rec.action.owner, due: rec.action.due, state: rec.action.state } : rec.assumption ? { state: rec.assumption.state } : { priority: rec.requirement?.priority, state: rec.requirement?.state };
    const same = !!k && Object.entries(got).every(([key, v]) => (v ?? undefined) === (want[key] ?? (key === "state" ? (type === "assumption" ? "unchecked" : "open") : undefined)));
    if (!same || Object.keys(rec.extra).length) return fail(`a ${type} field would not stay inside its attribute, nothing written`);
  }
  if (pair) {
    const ev = after2.doc.records.find((r) => r.type === "evidence" && r.for === id);
    if (!ev || ev.body.replace(/\r\n/g, "\n") !== pair.text || ev.extra.src !== pair.src) return fail("the evidence would not stay inside its record, nothing written");
  }
  const longSrc = [pair?.src, type === "evidence" ? o.src : undefined].find(srcTooLong);
  const done: EditResult = { ok: true, source: next, id, at, ...(longSrc ? { notes: [`the evidence source is ${longSrc.length} characters: a source is a link, a path in the repo or a few words (${SRC_LONG} characters at most reads well). Put the rest in the evidence text`] } : {}) };
  return type === "decision" ? syncSuperseded(src, done, file) : done;
}

export interface LogDecision { text: string; by: string; date?: string; source?: string; url?: string; supersedes?: string; section?: string; id?: string; state?: string; raw?: boolean; /** The clock, for tests. */ now?: Date }

/**
 * The quick-log: a decision taken after the doc was written. Date defaults to today, state to made, source to the
 * link's kind or verbal. Section: the one given, else the superseded decision's, else a section with id "decisions",
 * else the last decision's, else the last section.
 */
export function logDecision(src: string, file: string, o: LogDecision): EditResult {
  if (!o.by) return fail("log needs --by (who decided)");
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const decisions = doc.records.filter((r) => r.type === "decision");
  const section =
    o.section ??
    (o.supersedes !== undefined ? doc.records.find((r) => r.id === o.supersedes)?.section : undefined) ??
    doc.sections.find((s) => s.id === "decisions")?.id ??
    decisions[decisions.length - 1]?.section ??
    doc.sections[doc.sections.length - 1]?.id;
  if (!section) return fail(`the doc has no sections, add one first (${CMD} add section)`);
  const opt = <T extends object>(x: T) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as T;
  return addText("decision", src, file, opt({
    section, text: o.text, id: o.id, by: o.by, date: o.date ?? today(o.now instanceof Date ? o.now : undefined), state: o.state ?? "made",
    source: o.source ?? (o.url === undefined ? "verbal" : undefined), url: o.url, supersedes: o.supersedes, raw: o.raw,
  }));
}

export interface AddConflict { between: string; text: string; section?: string; after?: string; id?: string; depth?: string; audience?: string; raw?: boolean }

/** A conflict between two records: `between` is "id-a,id-b". Section defaults to the first record's. */
export function addConflict(src: string, file: string, o: AddConflict): EditResult {
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  if (o.audience !== undefined && o.audience.split(",").some((p) => !(AUDIENCES as readonly string[]).includes(p))) return fail(`--audience must be ${AUDIENCES.join(", ")}, comma separated`);
  const text = (o.raw ? o.text.replace(/\r\n/g, "\n") : o.text.replace(/\\n/g, "\n")).trim();
  if (!text) return fail("--text is empty");
  const bad = unsafeText(text);
  if (bad) return fail(bad);
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const ids = o.between.split(",").map((s) => s.trim());
  if (ids.length !== 2 || ids.some((x) => !x)) return fail("--between needs two record ids, comma separated (a,b)");
  if (ids[0] === ids[1]) return fail("--between names the same record twice");
  const sides = ids.map((x) => doc.records.find((r) => r.id === x));
  for (const [i, s] of sides.entries()) {
    if (!s) return fail(`--between: no record "${ids[i]}"`);
    if (s.visibility === "hidden") return fail(`--between: "${ids[i]}" is hidden, a hidden record cannot be one side of a conflict`);
  }
  const section = o.section ?? (sides[0] as DocRecord).section;
  const taken = new Set(doc.records.map((r) => r.id));
  const id = o.id ?? freeId("conflict", section, taken);
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  if (taken.has(id)) return fail(`id "${id}" is already used`);
  const a = attrs([["id", id], ["section", section], ["audience", o.audience], ["depth", o.depth ?? "detail"], ["between", ids.join(",")], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const res = insertBlock(src, file, section, o.after, [`:::conflict{${a.text}}`, ...text.split("\n"), ":::"], id);
  if (!res.ok) return res;
  const after = load(res.source, file);
  const rec = after.doc.records.find((r) => r.id === id);
  if (after.doc.records.length !== doc.records.length + 1 || !rec || rec.type !== "conflict" || rec.body.replace(/\r\n/g, "\n") !== text || rec.between?.join(",") !== ids.join(",")) {
    return fail("the text would not stay inside its record (check for stray ::: or code fences), nothing written");
  }
  return res;
}

/** Shared checks for the intake records: depth, audience, id. Returns an error message or null. */
function commonBad(o: { depth?: string; audience?: string }): string | null {
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return `--depth must be one of ${DEPTHS.join(", ")}`;
  if (o.audience !== undefined && o.audience.split(",").some((p) => !(AUDIENCES as readonly string[]).includes(p))) return `--audience must be ${AUDIENCES.join(", ")}, comma separated`;
  return null;
}

/** Text typed by the author, as lines: `\n` is a newline unless the text came from a file. */
const typed = (s: string, raw?: boolean) => (raw ? s.replace(/\r\n/g, "\n") : s.replace(/\\n/g, "\n")).trim();

export interface AddProblem {
  section: string; text: string; source: string; url?: string; from?: string; date?: string;
  /** Follow-up questions, one per line. */
  questions?: string;
  after?: string; id?: string; depth?: string; audience?: string; raw?: boolean;
}

/**
 * The customer's words that start the doc. Lands first in its section unless `after` says otherwise, at depth=summary
 * (it is the lead). The quote is kept as written and shown as text, never as markdown.
 */
export function addProblem(src: string, file: string, o: AddProblem): EditResult {
  const cb = commonBad(o);
  if (cb) return fail(cb);
  if (!(PROBLEM_SOURCES as readonly string[]).includes(o.source)) return fail(`--source must be one of ${PROBLEM_SOURCES.join(", ")}`);
  const text = typed(o.text, o.raw).replace(/\n{3,}/g, "\n\n");
  if (!text) return fail("--text is empty");
  const bad = unsafeText(text);
  if (bad) return fail(bad);
  const questions = (o.questions === undefined ? [] : typed(o.questions, o.raw).split("\n")).map((q) => q.trim()).filter(Boolean);
  if (questions.length > PROBLEM_QUESTIONS_MAX) return fail(`${questions.length} follow-up questions, the limit is ${PROBLEM_QUESTIONS_MAX}`);
  for (const q of questions) if (q.length > QUESTION_MAX) return fail(`a follow-up question is over ${QUESTION_MAX} characters`);
  const body = questions.length ? `${text}\n\n${questions.map((q) => `- [ ] ${q}`).join("\n")}` : text;
  const pre = parseProblem(Object.fromEntries(Object.entries({ source: o.source, url: o.url, from: o.from, date: o.date }).filter(([, v]) => v !== undefined)) as Record<string, string>, body);
  if (pre.errors.length || !pre.data) return fail(...pre.errors.map((e) => e.message.replace(/^(url|from|date) /, "--$1 ")));
  if (pre.data.quote !== text) return fail("a line of the text reads as a follow-up question (- [ ] ...), pass those as questions instead");
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const taken = new Set(doc.records.map((r) => r.id));
  const id = o.id ?? freeId("problem", o.section, taken);
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  if (taken.has(id)) return fail(`id "${id}" is already used`);
  const a = attrs([["id", id], ["section", o.section], ["audience", o.audience], ["depth", o.depth ?? "summary"], ["source", o.source], ["url", pre.data.url], ["from", o.from], ["date", o.date], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const res = insertBlock(src, file, o.section, o.after ?? FIRST, [`:::problem{${a.text}}`, ...body.split("\n"), ":::"], id);
  if (!res.ok) return res;
  const back = load(res.source, file).doc;
  const rec = back.records.find((r) => r.id === id);
  if (back.records.length !== doc.records.length + 1 || !rec || rec.type !== "problem" || JSON.stringify(rec.problem) !== JSON.stringify(pre.data) || Object.keys(rec.extra).length) {
    return fail("the text would not stay inside its record (check for stray ::: or code fences), nothing written");
  }
  return res;
}

const defined = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Record<string, string>;

export interface AddImpact {
  section: string; who: string; count: string; of?: string; unit: string; source?: string; confidence?: string;
  /** Optional short note under the number. */
  text?: string;
  after?: string; id?: string; depth?: string; audience?: string; raw?: boolean;
}

/** A stat tile: who is affected, how many (of how many), the unit, where the number comes from, how sure (1 to 5). */
export function addImpact(src: string, file: string, o: AddImpact): EditResult {
  const cb = commonBad(o);
  if (cb) return fail(cb);
  for (const k of ["who", "unit", "count"] as const) if (!o[k].trim()) return fail(`--${k} is empty`);
  const text = o.text === undefined ? "" : typed(o.text, o.raw);
  const bad = unsafeText(text);
  if (bad) return fail(bad);
  const given = defined({ who: o.who, count: o.count, of: o.of, unit: o.unit, source: o.source, confidence: o.confidence });
  const pre = parseImpact(given, text);
  if (pre.errors.length || !pre.data) return fail(...pre.errors.map((e) => e.message));
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const taken = new Set(doc.records.map((r) => r.id));
  const id = o.id ?? freeId("impact", o.section, taken);
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  if (taken.has(id)) return fail(`id "${id}" is already used`);
  const a = attrs([["id", id], ["section", o.section], ["audience", o.audience], ["depth", o.depth ?? "detail"], ["who", o.who], ["count", o.count], ["of", o.of], ["unit", o.unit], ["source", o.source], ["confidence", o.confidence], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const res = insertBlock(src, file, o.section, o.after, [`:::impact{${a.text}}`, ...(text ? text.split("\n") : []), ":::"], id);
  if (!res.ok) return res;
  const back = load(res.source, file).doc;
  const rec = back.records.find((r) => r.id === id);
  if (back.records.length !== doc.records.length + 1 || !rec || rec.type !== "impact" || JSON.stringify(rec.impact) !== JSON.stringify(pre.data) || rec.body.replace(/\r\n/g, "\n") !== text || Object.keys(rec.extra).length) {
    return fail("a value would not stay inside its record (check for stray ::: or code fences), nothing written");
  }
  return res;
}

export interface AddOptions {
  section: string;
  /** `effort | risk | undo`. */
  criteria: string;
  /** One row per line: `KEY | Title | value | value | value`, optionally ending `| decision=<id>`. */
  rows: string;
  chosen?: string; caption?: string;
  after?: string; id?: string; depth?: string; audience?: string; raw?: boolean;
}

/** 2 to 4 options compared on shared criteria. No date and no source: an option is not a decision yet. */
/** An option row names a decision that is not in the doc: say which id, and the two ways out. */
export function missingDecision(row: string, id: string): string {
  return `row ${row}: decision "${id}" is not in this doc yet. Log it first (${CMD} log <file.md> --text "..." --by NAME --id ${id}), then add the options; or leave "decision=${id}" off this row and add it later with set rows=`;
}

export function addOptions(src: string, file: string, o: AddOptions): EditResult {
  const cb = commonBad(o);
  if (cb) return fail(cb);
  const criteria = o.criteria.trim().replace(/^criteria\s*:/i, "").trim();
  if (/[\r\n]/.test(criteria)) return fail("--criteria must be one line (a newline was found)");
  const rowLines = typed(o.rows, o.raw).split("\n").map((l) => l.trim()).filter(Boolean);
  const body = [`criteria: ${criteria.split("|").map((c) => c.trim()).join(" | ")}`, ...rowLines.map((l) => l.split("|").map((c) => c.trim()).join(" | "))].join("\n");
  const pre = parseOptions(defined({ chosen: o.chosen }), body);
  if (pre.errors.length || !pre.data) return fail(...pre.errors.map((e) => e.message));
  const bad = unsafeText(body);
  if (bad) return fail(bad);
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  for (const row of pre.data.rows) {
    if (row.decision === undefined) continue;
    const t = doc.records.find((r) => r.id === row.decision);
    if (!t) return fail(missingDecision(row.key, row.decision));
    if (t.type !== "decision") return fail(`row ${row.key}: decision "${row.decision}" is a ${t.type}, it must be a decision`);
  }
  const taken = new Set(doc.records.map((r) => r.id));
  const id = o.id ?? freeId("options", o.section, taken);
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  if (taken.has(id)) return fail(`id "${id}" is already used`);
  const a = attrs([["id", id], ["section", o.section], ["audience", o.audience], ["depth", o.depth ?? "detail"], ["chosen", o.chosen], ["caption", o.caption], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const res = insertBlock(src, file, o.section, o.after, [`:::options{${a.text}}`, ...body.split("\n"), ":::"], id);
  if (!res.ok) return res;
  const back = load(res.source, file).doc;
  const rec = back.records.find((r) => r.id === id);
  const flat = (d: { criteria: string[]; rows: { key: string; title: string; values: string[]; decision?: string }[]; chosen?: string } | undefined) =>
    JSON.stringify(d && [d.criteria, d.chosen ?? "", d.rows.map((r) => [r.key, r.title, r.values, r.decision ?? ""])]);
  if (back.records.length !== doc.records.length + 1 || !rec || rec.type !== "options" || flat(rec.options) !== flat(pre.data) || (rec.caption ?? "") !== (o.caption ?? "") || Object.keys(rec.extra).length) {
    return fail("a value would not stay inside its record (check for stray ::: or code fences), nothing written");
  }
  return res;
}

export interface AddFigure {
  section: string;
  /** Path of a raster image next to the doc, relative to the doc's directory. This function never reads or copies it. */
  src: string;
  alt: string;
  caption?: string;
  /** One hotspot per line: `x,y,label`, x and y in percent. */
  hotspots?: string;
  /** A dated still: the day it was captured (YYYY-MM-DD) and an https link to the design. */
  captured?: string;
  url?: string;
  after?: string; id?: string; depth?: string; audience?: string; raw?: boolean;
}

/** An image next to the doc, with alt text, an optional caption and up to 12 numbered hotspots. */
export function addFigure(src: string, file: string, o: AddFigure): EditResult {
  const cb = commonBad(o);
  if (cb) return fail(cb);
  if (!o.alt.trim()) return fail("--alt is empty: say what the image shows");
  const body = (o.hotspots === undefined ? [] : typed(o.hotspots, o.raw).split("\n")).map((l) => l.trim()).filter(Boolean).join("\n");
  const pre = parseFigure(defined({ src: o.src, alt: o.alt, caption: o.caption, captured: o.captured, url: o.url }), body);
  if (pre.errors.length || !pre.data) return fail(...pre.errors.map((e) => e.message));
  const bad = unsafeText(body);
  if (bad) return fail(bad);
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const taken = new Set(doc.records.map((r) => r.id));
  const id = o.id ?? freeId("figure", o.section, taken);
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  if (taken.has(id)) return fail(`id "${id}" is already used`);
  const a = attrs([["id", id], ["section", o.section], ["audience", o.audience], ["depth", o.depth ?? "detail"], ["src", o.src], ["alt", o.alt], ["caption", o.caption], ["captured", o.captured], ["url", o.url], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const res = insertBlock(src, file, o.section, o.after, [`:::figure{${a.text}}`, ...(body ? body.split("\n") : []), ":::"], id);
  if (!res.ok) return res;
  const back = load(res.source, file).doc;
  const rec = back.records.find((r) => r.id === id);
  if (back.records.length !== doc.records.length + 1 || !rec || rec.type !== "figure" || JSON.stringify(rec.figure) !== JSON.stringify(pre.data) || (rec.caption ?? "") !== (o.caption ?? "") || Object.keys(rec.extra).length) {
    return fail("a value would not stay inside its record (check for stray ::: or code fences), nothing written");
  }
  return res;
}

export interface AddDiagram { section: string; after?: string; id?: string; caption: string; source: string; depth?: string }

export function addDiagram(src: string, file: string, o: AddDiagram): EditResult {
  const mermaid = o.source.replace(/\\n/g, "\n").trim();
  const bad = validateDiagram(mermaid) ?? (COLON_LINE.test(mermaid) ? "source must not have a line starting with ::" : null);
  if (bad) return fail(`diagram: ${bad}`);
  const { doc } = load(src, file);
  const id = o.id ?? freeId("diagram", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["depth", o.depth ?? "detail"], ["caption", o.caption], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  return insertBlock(src, file, o.section, o.after, [`:::diagram{${a.text}}`, "```mermaid", ...mermaid.split("\n"), "```", ":::"], id);
}

export interface AddFlow { section: string; after?: string; id?: string; caption: string; source: string; depth?: string }

/** A standalone flow record: one ```flow fence in the src/flow.ts subset. `\n` in source means a newline. */
export function addFlow(src: string, file: string, o: AddFlow): EditResult {
  const text = o.source.replace(/\\n/g, "\n").trim();
  if (text.includes("```") || COLON_LINE.test(text)) return fail("flow: source must not contain code fences or a line starting with ::");
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  const res = parseFlow(text);
  if (!res.ok) return fail(...res.errors.map((e) => `flow: line ${e.line}: ${e.message}`));
  const { doc } = load(src, file);
  const taken = new Set(doc.records.map((r) => r.id));
  for (const t of Object.values(res.flow.links)) if (!taken.has(t)) return fail(`flow: link "${t}" is not a record in this doc`);
  const id = o.id ?? freeId("flow", o.section, taken);
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["depth", o.depth ?? "detail"], ["caption", o.caption], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  return insertBlock(src, file, o.section, o.after, [`:::flow{${a.text}}`, "```flow", ...text.split("\n"), "```", ":::"], id);
}

export interface AddSequence { section: string; after?: string; id?: string; caption: string; source: string; depth?: string }

/** A standalone sequence record: one ```sequence fence in the src/sequence.ts subset. `\n` in source means a newline. */
export function addSequence(src: string, file: string, o: AddSequence): EditResult {
  const text = o.source.replace(/\\n/g, "\n").trim();
  if (text.includes("```") || COLON_LINE.test(text)) return fail("sequence: source must not contain code fences or a line starting with ::");
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  const res = parseSequence(text);
  if (!res.ok) return fail(...res.errors.map((e) => `sequence: line ${e.line}: ${e.message}`));
  const { doc } = load(src, file);
  const taken = new Set(doc.records.map((r) => r.id));
  for (const t of Object.values(res.seq.links)) if (!taken.has(t)) return fail(`sequence: link "${t}" is not a record in this doc`);
  const id = o.id ?? freeId("sequence", o.section, taken);
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["depth", o.depth ?? "detail"], ["caption", o.caption], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  return insertBlock(src, file, o.section, o.after, [`:::sequence{${a.text}}`, "```sequence", ...text.split("\n"), "```", ":::"], id);
}

export interface AddSchema { section: string; after?: string; id?: string; caption: string; source: string; migration?: string; depth?: string }

/** A standalone schema record: one ```schema fence in the src/schema.ts subset. `\n` in source means a newline. Always pending: a person approves it. */
export function addSchema(src: string, file: string, o: AddSchema): EditResult {
  const text = o.source.replace(/\\n/g, "\n").trim();
  if (text.includes("```") || text.includes("~~~") || COLON_LINE.test(text)) return fail("schema: source must not contain code fences or a line starting with ::");
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  const res = parseSchema(text);
  if (!res.ok) return fail(...res.errors.map((e) => `schema: line ${e.line}: ${e.message}`));
  const migration = o.migration?.trim();
  if (migration !== undefined && migration !== "") {
    if (migration.length > 300 || CONTROL_SRC.test(migration)) return fail("migration: a repo citation like repo:db/migrate/2026_add_refunds.sql#L10-L24, a link or a few words, with no control characters");
    const bad = badSrc(migration);
    if (bad) return fail(bad.replace(/^src:/, "migration:"));
  }
  const { doc } = load(src, file);
  const id = o.id ?? freeId("schema", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["depth", o.depth ?? "detail"], ["caption", o.caption], ["migration", migration], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const done = insertBlock(src, file, o.section, o.after, [`:::schema{${a.text}}`, "```schema", ...text.split("\n"), "```", ":::"], id);
  if (done.ok && migration && parseDoc(done.source, file).doc.records.find((r) => r.id === id)?.extra.migration !== migration) return fail("the migration would not stay inside its attribute, nothing written");
  return done;
}

export interface AddTimeline { section: string; after?: string; id?: string; caption: string; source: string; depth?: string }

/** A standalone timeline record: one ```timeline fence of `date | label | text` rows. `\n` in source means a newline. */
export function addTimeline(src: string, file: string, o: AddTimeline): EditResult {
  const text = o.source.replace(/\\n/g, "\n").trim();
  if (text.includes("```") || COLON_LINE.test(text)) return fail("timeline: source must not contain code fences or a line starting with ::");
  if (o.depth !== undefined && !(DEPTHS as readonly string[]).includes(o.depth)) return fail(`--depth must be one of ${DEPTHS.join(", ")}`);
  const res = parseTimeline(text);
  if (!res.ok) return fail(...res.errors.map((e) => `timeline: line ${e.line}: ${e.message}`));
  const { doc } = load(src, file);
  const id = o.id ?? freeId("timeline", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["depth", o.depth ?? "detail"], ["caption", o.caption], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  return insertBlock(src, file, o.section, o.after, [`:::timeline{${a.text}}`, "```timeline", ...text.split("\n"), "```", ":::"], id);
}

/** Built-in mock bodies. `login` is the worked example from research 10. */
export const MOCK_TEMPLATES: Record<string, { start: string; body: string }> = {
  login: {
    start: "login",
    body: [
      "```screen login",
      "<h1>Sign in</h1>",
      '<label>Email <input type="email" name="email"></label>',
      '<label>Password <input type="password" name="pw"></label>',
      '<button data-go="home" data-sends="t-login">Sign in</button>',
      "```",
      "```screen home",
      "<h1>Dashboard</h1>",
      "<p>Welcome back.</p>",
      '<button data-go="login">Sign out</button>',
      "```",
      "```flow t-login",
      "flowchart LR",
      '  UI["POST /login {email, pw}"] --> GW[API gateway]',
      "  GW -->|bearer check| AU[Auth service]",
      "  AU --> CA{Session cache}",
      "  CA -->|miss| DB([users table])",
      "  CA -->|hit| OK[Return 200 + session]",
      "  DB --> OK",
      "```",
    ].join("\n"),
  },
};

export interface AddMock { section: string; after?: string; id?: string; caption: string; start: string; body: string; depth?: string }

/** `body` is the raw ```screen / ```flow fences. The parser checks every screen and trace before anything is written. */
export function addMock(src: string, file: string, o: AddMock): EditResult {
  const { doc } = load(src, file);
  const id = o.id ?? freeId("mock", o.section, new Set(doc.records.map((r) => r.id)));
  if (!ID.test(id)) return fail(`bad id "${id}"`);
  const a = attrs([["id", id], ["section", o.section], ["depth", o.depth ?? "detail"], ["start", o.start], ["caption", o.caption], ["status", "pending"]]);
  if ("error" in a) return fail(a.error);
  const body = o.body.replace(/\r\n/g, "\n").trim();
  const bad = unsafeText(body);
  if (bad) return fail(`body: ${bad.replace(/^text /, "")}`);
  return insertBlock(src, file, o.section, o.after, [`:::mock{${a.text}}`, ...body.split("\n"), ":::"], id);
}

export interface AddSection { id: string; title: string; after?: string }

interface SecRange { lines: string[]; nl: string; starts: number[]; listEnd: number }

/** Locate the block-style `sections:` list in frontmatter. Returns an error string when unsupported. */
function sectionRange(src: string): SecRange | string {
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (!isFrontmatterOpen(lines[0])) return "doc has no frontmatter, so no sections list";
  const end = lines.indexOf("---", 1);
  const head = lines.findIndex((l, i) => i > 0 && i < end && /^sections:\s*$/.test(l));
  if (head < 0) return 'frontmatter has no block-style "sections:" list (flow style is not supported)';
  const starts: number[] = [];
  let listEnd = head + 1;
  for (let i = head + 1; i < end; i++) {
    const l = lines[i] as string;
    if (/^\s*- /.test(l)) { starts.push(i); listEnd = i + 1; }
    else if (/^\s+\S/.test(l)) listEnd = i + 1;
    else break;
  }
  if (!starts.length) return "sections list is empty or not block style";
  return { lines, nl, starts, listEnd };
}

/** A YAML scalar that always reads back as the same string: plain only when it is plainly text. */
function yamlText(s: string): string {
  const plain = /^[A-Za-z][A-Za-z0-9 ,.()'/-]*$/.test(s) && !/\s$/.test(s) && !/^(true|false|yes|no|on|off|null|y|n)$/i.test(s);
  return plain ? s : JSON.stringify(s);
}

/** `sections: []` or a bare `sections:` with no entries below it: the list a new doc starts with. */
function emptySections(src: string): { at: number; nl: string } | null {
  const lines = src.split(/\r?\n/);
  if (!isFrontmatterOpen(lines[0])) return null;
  const end = lines.indexOf("---", 1);
  const at = lines.findIndex((l, i) => i > 0 && i < end && /^sections:\s*(\[\s*\])?\s*$/.test(l));
  if (at < 0) return null;
  if (/^\s+(- |\S)/.test(lines[at + 1] ?? "") && at + 1 < end) return null;
  return { at, nl: eol(src) };
}

const SECTION_SPEC = /^([A-Za-z][\w-]*):(.*)$/;

/** A new doc: frontmatter only. With no sections it holds `sections: []`, which `check` accepts and `add section` fills. */
export function newDoc(o: { title: string; sections: string[]; /** The doc type it starts from (frontmatter `type:`): the registry in doc-types.ts says which counts its status line shows. */ type?: string; /** The clock, for tests. */ now?: Date }): EditResult {
  const title = o.title.trim();
  if (!title) return fail("--title is empty");
  if (/[\r\n\u2028\u2029]/.test(title)) return fail("--title has a newline");
  const secs: { id: string; title: string }[] = [];
  for (const spec of o.sections) {
    const m = SECTION_SPEC.exec(spec);
    if (!m) return fail(`--section "${spec}" must be id:Title (id starts with a letter, then letters, digits, _ or -)`);
    const t = (m[2] as string).trim();
    if (!t) return fail(`--section "${spec}" has an empty title`);
    if (/[\r\n\u2028\u2029]/.test(t)) return fail(`--section "${m[1]}" title has a newline`);
    if (secs.some((s) => s.id === m[1])) return fail(`section "${m[1]}" is given twice`);
    secs.push({ id: m[1] as string, title: t });
  }
  // created: is what "since this doc" in the decision trail counts from.
  const lines = ["---", `title: ${yamlText(title)}`, `created: ${today(o.now)}`];
  if (o.type !== undefined) {
    if (!/^[a-z][a-z-]{0,30}$/.test(o.type)) return fail("the doc type must be lowercase letters and dashes");
    lines.push(`type: ${o.type}`);
  }
  if (secs.length) {
    lines.push("sections:");
    for (const s of secs) lines.push(`  - id: ${s.id}`, `    title: ${yamlText(s.title)}`);
  } else lines.push("sections: []");
  lines.push("---", "");
  const source = lines.join("\n");
  const { doc, errors } = load(source, "new.md");
  if (errors.length) return fail("the new doc would not parse, nothing written:", ...errors);
  if (doc.title !== title || doc.sections.length !== secs.length || doc.sections.some((s, i) => s.id !== secs[i]?.id || s.title !== secs[i]?.title)) {
    return fail("the title or a section title would not read back unchanged, nothing written");
  }
  return { ok: true, source, id: secs[0]?.id ?? "", at: 1 };
}

/** Add an entry to the frontmatter `sections` list (block style only). Touches no other line. */
export function addSection(src: string, file: string, o: AddSection): EditResult {
  if (!ID.test(o.id)) return fail(`bad section id "${o.id}"`);
  if (!o.title.trim() || /[\r\n]/.test(o.title)) return fail("--title is empty or has a newline");
  const before = load(src, file);
  if (before.errors.length) return fail("fix these first:", ...before.errors);
  if (before.doc.sections.some((s) => s.id === o.id)) return fail(`section "${o.id}" already exists`);
  const empty = emptySections(src);
  if (empty) {
    if (o.after !== undefined) return fail(`--after: no section "${o.after}"`);
    const lines = src.split(/\r?\n/);
    lines.splice(empty.at, 1, "sections:", `  - id: ${o.id}`, `    title: ${yamlText(o.title)}`);
    const next = lines.join(empty.nl);
    const check = load(next, file);
    if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
    return { ok: true, source: next, id: o.id, at: empty.at + 2 };
  }
  const r = sectionRange(src);
  if (typeof r === "string") return fail(r);
  const { lines, nl, starts, listEnd } = r;
  let at = listEnd;
  if (o.after !== undefined) {
    const idx = before.doc.sections.findIndex((s) => s.id === o.after);
    if (idx < 0) return fail(`--after: no section "${o.after}"`);
    at = starts[idx + 1] ?? listEnd;
  }
  const indent = /^(\s*)- /.exec(lines[starts[0] as number] as string)?.[1] ?? "  ";
  const title = yamlText(o.title);
  lines.splice(at, 0, `${indent}- id: ${o.id}`, `${indent}  title: ${title}`);
  const next = lines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  return { ok: true, source: next, id: o.id, at: at + 1 };
}

export interface MoveSection { id: string; before?: string; after?: string; first?: boolean; last?: boolean }

/** Reorder the frontmatter `sections` list. Moves whole entries, touches no other line. */
export function moveSection(src: string, file: string, o: MoveSection): EditResult {
  const modes = [o.before, o.after, o.first, o.last].filter((x) => x !== undefined && x !== false);
  if (modes.length !== 1) return fail("give exactly one of --before, --after, --first, --last");
  const before = load(src, file);
  if (before.errors.length) return fail("fix these first:", ...before.errors);
  const secs = before.doc.sections.map((s) => s.id);
  const from = secs.indexOf(o.id);
  if (from < 0) return fail(`no section "${o.id}"`);
  const anchorId = o.before ?? o.after;
  if (anchorId !== undefined && (!secs.includes(anchorId) || anchorId === o.id)) return fail(`bad anchor section "${anchorId}"`);
  const r = sectionRange(src);
  if (typeof r === "string") return fail(r);
  const { lines, nl, starts, listEnd } = r;
  const range = (i: number): [number, number] => [starts[i] as number, starts[i + 1] ?? listEnd];
  const chunks = secs.map((_, i) => lines.slice(...range(i)));
  const [moved] = chunks.splice(from, 1);
  const rest = secs.filter((id) => id !== o.id);
  let to: number;
  if (o.first) to = 0;
  else if (o.last) to = rest.length;
  else to = rest.indexOf(anchorId as string) + (o.after !== undefined ? 1 : 0);
  chunks.splice(to, 0, moved as string[]);
  const next = [...lines.slice(0, starts[0]), ...chunks.flat(), ...lines.slice(listEnd)].join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  return { ok: true, source: next, id: o.id, at: (starts[0] as number) + 1 };
}

export interface MoveRecord { id: string; before?: string; after?: string; section?: string; first?: boolean; last?: boolean }

const sectionList = (doc: { sections: { id: string; title: string }[] }) => doc.sections.map((s) => (s.title && s.title !== s.id ? `${s.id} (${s.title})` : s.id)).join(", ") || "(none)";

/** The record and the evidence written straight under it: one block in the file, moved as one. */
function familyEnd(records: DocRecord[], rec: DocRecord): DocRecord {
  let last = rec;
  if (rec.type === "evidence") return last;
  for (let i = records.indexOf(rec) + 1; i < records.length; i++) {
    const r = records[i] as DocRecord;
    if (r.type !== "evidence" || r.for !== rec.id) break;
    last = r;
  }
  return last;
}

/**
 * Move a record: cut its block and paste it before or after another record, or first or last in a section. The record
 * takes the section it lands in (section= is rewritten in the same edit), so the file and the page agree. Evidence
 * written straight under the record travels with it; its other evidence in the old section is re-homed too.
 * Nothing but placement changes: an approval stays.
 */
export function moveRecord(src: string, file: string, o: MoveRecord): EditResult {
  const places = [o.before !== undefined, o.after !== undefined, !!o.first, !!o.last].filter(Boolean).length;
  if (places > 1) return fail("give one of --before, --after, --first, --last");
  if (places === 0 && o.section === undefined) return fail("give --after, --before, --section, --first or --last");
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const rec = doc.records.find((r) => r.id === o.id);
  if (!rec) return fail(`no record "${o.id}"`);
  if (o.section !== undefined && !doc.sections.some((s) => s.id === o.section)) return fail(`no section "${o.section}". Sections: ${sectionList(doc)}`);
  const end = familyEnd(doc.records, rec);
  const from = doc.records.indexOf(rec);
  const family = doc.records.slice(from, doc.records.indexOf(end) + 1);
  const others = doc.records.filter((r) => !family.includes(r));
  const anchorId = o.before ?? o.after;
  let anchor: DocRecord | undefined;
  let before = o.before !== undefined;
  let section: string;
  if (anchorId !== undefined) {
    if (anchorId === o.id) return fail("cannot move a record relative to itself");
    anchor = doc.records.find((r) => r.id === anchorId);
    if (!anchor) return fail(`no record "${anchorId}"`);
    if (family.includes(anchor)) return fail(`cannot move ${o.id} relative to ${anchorId}: that is its own evidence, which moves with it`);
    section = anchor.section;
    if (o.section !== undefined && o.section !== section) return fail(`${anchorId} is in section "${section}", not "${o.section}": leave --section out (the record takes the section it lands in), or name a record of "${o.section}"`);
  } else {
    section = o.section ?? rec.section;
    const inSec = others.filter((r) => r.section === section);
    if (inSec.length) {
      before = !!o.first;
      anchor = before ? inSec[0] : inSec[inSec.length - 1];
    } else {
      // An empty section: the block goes where that section's records would sit, after the nearest earlier section that has any.
      const order = doc.sections.map((s) => s.id);
      const at = order.indexOf(section);
      const earlier = [...others].reverse().find((r) => order.indexOf(r.section) >= 0 && order.indexOf(r.section) < at);
      const later = others.find((r) => order.indexOf(r.section) > at);
      anchor = earlier ?? later;
      before = !earlier;
    }
  }
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  const s0 = rec.line - 1;
  const e0 = end.endLine - 1;
  const block = lines.slice(s0, e0 + 1);
  const rehome = (line: string): string | null => {
    const m = /(\bsection=)("[^"]*"|[^\s}]+)/.exec(line);
    if (!m) return null;
    return line.replace(m[0], `${m[1]}${attr("x", section)?.slice(2) ?? ""}`);
  };
  const moved = section !== rec.section;
  if (moved) {
    for (const r of family) {
      if (r !== rec && r.section !== rec.section) continue;
      const i = r.line - 1 - s0;
      const next = rehome(block[i] as string);
      if (next === null) return fail(`cannot find section= on the opening line of ${r.id}`);
      block[i] = next;
    }
    // Evidence for it written elsewhere in the old section is drawn under it wherever it goes: it takes the new section too.
    if (rec.type !== "evidence") for (const r of others) {
      if (r.type !== "evidence" || r.for !== rec.id || r.section !== rec.section) continue;
      const next = rehome(lines[r.line - 1] as string);
      if (next === null) return fail(`cannot find section= on the opening line of ${r.id}`);
      lines[r.line - 1] = next;
    }
  }
  if (anchor) {
    // Remove the block plus one neighbouring blank line.
    let cutStart = s0;
    let cutEnd = e0;
    if (lines[e0 + 1] === "") cutEnd = e0 + 1;
    else if (s0 > 0 && lines[s0 - 1] === "") cutStart = s0 - 1;
    const removed = cutEnd - cutStart + 1;
    lines.splice(cutStart, removed);
    const shift = (n: number) => (n > e0 ? n - removed : n);
    // After a record means after the evidence written under it, unless this is evidence for that same record.
    const tail = rec.type === "evidence" && rec.for === anchor.id ? anchor : familyEnd(doc.records, anchor);
    if (before) lines.splice(shift(anchor.line - 1), 0, ...block, "");
    else lines.splice(shift(tail.endLine - 1) + 1, 0, "", ...block);
  } else lines.splice(s0, block.length, ...block);
  const next = lines.join(nl) + nl;
  if (next === src || next === `${src}${nl}`) return { ok: true, source: src, id: o.id, at: rec.line, notes: [`${o.id} is already there: nothing moved`] };
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  // A move changes where records are, never what they are.
  const key = (r: DocRecord) => `${r.id}\0${r.type}\0${r.status}\0${r.body}`;
  if (check.doc.records.length !== doc.records.length || [...check.doc.records].map(key).sort().join("\n") !== [...doc.records].map(key).sort().join("\n")) return fail("the move would change a record, nothing written");
  const at = check.doc.records.find((r) => r.id === o.id)?.line ?? 0;
  const follow = moved ? doc.records.filter((r) => r !== rec && r.type === "evidence" && r.for === rec.id && r.section === rec.section).map((r) => r.id) : [];
  return { ok: true, source: next, id: o.id, at, ...(moved ? { notes: [`${o.id}: section ${rec.section} -> ${section}${follow.length ? ` (with its evidence ${follow.join(", ")})` : ""}`] } : {}) };
}

/**
 * The author's Move up / Move down: move a record past the one shown above or below it on the page (`over`, or the
 * nearest one when not given). The page does not list records in file order (order.ts), so the edit is accepted only
 * when the list the page then shows is the one asked for; otherwise it says why the record cannot move there.
 * `lens` is accepted and ignored: older clients still send one.
 */
export function moveVisible(src: string, file: string, o: { id: string; dir: string; lens?: string; over?: string }): EditResult {
  if (o.dir !== "up" && o.dir !== "down") return fail('dir must be "up" or "down"');
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  if (!loaded.doc.records.some((r) => r.id === o.id)) return fail(`no record "${o.id}"`);
  const list = visibleSiblings(loaded.doc, o.id);
  if (!list) return fail(`${o.id} is not shown on the page`);
  const ids = list.map((x) => x.r.id);
  const i = ids.indexOf(o.id);
  const me = list[i] as Shown;
  const up = o.dir === "up";
  if (me.group === 0) return fail(`${o.id} cannot be moved ${o.dir} here: ${me.pin ?? "the page pins it"}. Change its depth (or type) first`);
  const j = o.over === undefined ? (up ? i - 1 : i + 1) : ids.indexOf(o.over);
  if (o.over !== undefined && (j < 0 || (up ? j >= i : j <= i))) return fail(`${o.over} is not ${up ? "above" : "below"} ${o.id} in this list`);
  if (j < 0 || j >= list.length) return fail(`${o.id} is already ${up ? "first" : "last"} in this list`);
  const crossed = up ? list.slice(j, i) : list.slice(i + 1, j + 1);
  const wall = (up ? [...crossed].reverse() : crossed).find((x) => x.group !== me.group);
  if (wall) return fail(wall.group === 0 ? `${o.id} cannot move ${up ? "above" : "below"} ${wall.r.id}: ${wall.pin ?? "the page pins it"}` : `${o.id} cannot move ${up ? "above" : "below"} ${wall.r.id}: drawings are listed before text`);
  const want = [...ids];
  want.splice(i, 1);
  want.splice(j, 0, o.id);
  const target = ids[j] as string;
  const shows = (res: EditResult) => res.ok && (visibleSiblings(load(res.source, file).doc, o.id)?.map((x) => x.r.id) ?? []).join("\n") === want.join("\n");
  const res = moveRecord(src, file, up ? { id: o.id, before: target } : { id: o.id, after: target });
  if (shows(res)) return res;
  // The same swap, made by moving the neighbour instead: for when moving this record would put it ahead of the section's lead.
  if (crossed.length === 1) {
    const other = moveRecord(src, file, up ? { id: target, after: o.id } : { id: target, before: o.id });
    if (shows(other) && other.ok) return { ...other, id: o.id };
  }
  if (!res.ok) return res;
  return fail(`moving ${o.id} ${o.dir} in the file would not show it ${o.dir} on the page (the page lists a section's summary and its first depth=summary record first). Change its depth, or place it with move --before / --after`);
}

const COMMON_KEYS = ["audience", "depth", "visibility", "status", "section", "refs", "ticket-status", "refs-checked"] as const;
const DECISION_KEYS = ["date", "decided_by", "state", "source", "url", "supersedes"] as const;
/** Keys that replace (part of) a record's body, not an attribute. From the browser they need the base hash, like text. */
export const BODY_KEYS: readonly string[] = ["text", "source", "csv", "annotations", "body", "criteria", "rows", "hotspots"];
/** What `set` can change, per record type: every field an add command writes. The error, the help and the browser's Set menu all read this table. */
const TYPE_SET_KEYS: Record<RecordType, readonly string[]> = {
  problem: ["source", "url", "from", "date", "text"],
  impact: ["who", "count", "of", "unit", "source", "confidence", "text"],
  claim: ["caption", "confidence", "text"],
  evidence: ["for", "src", "caption", "text"],
  decision: ["caption", ...DECISION_KEYS, "text"],
  options: ["caption", "chosen", "criteria", "rows", "text"],
  figure: ["src", "alt", "caption", "captured", "url", "hotspots", "text"],
  conflict: ["between", "resolved", "note", "caption", "text"],
  note: ["tone", "text"],
  risk: ["caption", "text"],
  term: ["caption", "text"],
  goal: ["caption", "text"],
  action: ["owner", "due", "state", "text"],
  assumption: ["state", "text"],
  requirement: ["priority", "state", "text"],
  diagram: ["caption", "source"],
  flow: ["caption", "source"],
  sequence: ["caption", "source"],
  timeline: ["caption", "source"],
  schema: ["caption", "migration", "source"],
  chart: ["caption", "kind", "x", "y", "unit", "source", "compare", "compare-label", "overlay", "overlay-label", "overlay-unit", "n", "min-n", "series", "csv", "annotations"],
  mock: ["caption", "start", "body"],
  summary: ["lens", "caption", "text"],
  answer: ["caption", "text"],
};
/** Every key `set` takes on a record of this type, placement and review keys first. */
export function settableKeys(type: RecordType): string[] {
  return [...COMMON_KEYS, ...TYPE_SET_KEYS[type]];
}
/** One line per record type, for --help and for a refusal. */
export function settableHelp(): string[] {
  const types = Object.keys(TYPE_SET_KEYS) as RecordType[];
  return [`every record: ${COMMON_KEYS.join(", ")}`, ...types.map((t) => `${t}: ${TYPE_SET_KEYS[t].join(", ")}`)];
}
const an = (type: string) => `${/^[aeio]/.test(type) ? "an" : "a"} ${type}`;
/** Keys whose value the parser would quietly default when empty: an empty value is refused, not written. */
const NEVER_EMPTY = ["audience", "depth", "visibility", "status", "section", "lens", "for", "between"];

/** A record's values as `set` would take them back: what the browser's Set menu and `edit` start from. */
export function currentValues(r: DocRecord): Record<string, string> {
  const o: Record<string, string | undefined> = { section: r.section, caption: r.caption, lens: r.lens, for: r.for, "refs-checked": r.refsChecked };
  if (r.type === "evidence") o.src = r.extra.src;
  if (r.tone) o.tone = r.tone;
  if (r.decision) Object.assign(o, { date: r.decision.date, decided_by: r.decision.by, state: r.decision.state, source: r.decision.source, url: r.decision.url, supersedes: r.decision.supersedes });
  if (r.problem) Object.assign(o, { source: r.problem.source, url: r.problem.url, from: r.problem.from, date: r.problem.date });
  if (r.impact) Object.assign(o, { who: r.impact.who, count: String(r.impact.count), of: r.impact.of === undefined ? undefined : String(r.impact.of), unit: r.impact.unit, source: r.impact.source });
  if (r.figure) Object.assign(o, { src: r.figure.src, alt: r.figure.alt, captured: r.figure.captured, url: r.figure.url, hotspots: r.figure.hotspots.map((h) => `${h.x},${h.y},${h.label}`).join("\n") });
  if (r.options) Object.assign(o, { chosen: r.options.chosen, criteria: r.options.criteria.join(" | "), rows: r.options.rows.map((x) => [x.key, x.title, ...x.values, ...(x.decision ? [`decision=${x.decision}`] : [])].join(" | ")).join("\n") });
  if (r.conflict) Object.assign(o, { between: r.between?.join(","), resolved: r.conflict.state, note: r.conflict.note });
  if (r.action) Object.assign(o, { owner: r.action.owner, due: r.action.due, state: r.action.state });
  if (r.assumption) o.state = r.assumption.state;
  if (r.requirement) Object.assign(o, { priority: r.requirement.priority, state: r.requirement.state });
  if (r.chart) Object.assign(o, { kind: r.chart.kind, x: r.chart.x, y: r.chart.y, unit: r.chart.unit, source: r.chart.source, compare: r.chart.compare?.column, overlay: r.chart.overlay?.column, n: r.chart.n?.column, series: r.chart.series?.map((s) => s.column).join(","), "min-n": r.chart.n?.min === undefined ? undefined : String(r.chart.n.min), annotations: (r.chart.annotations ?? []).map((n) => `${n.label.replace(/\|/g, "\\|")} | ${n.text}`).join("\n") });
  if (r.type === "mock") Object.assign(o, { start: r.mock?.start, body: r.body });
  const fenced = r.flowSource ?? r.sequenceSource ?? r.timelineSource ?? r.schemaSource ?? r.mermaid;
  if (r.type === "schema" && r.extra.migration) o.migration = r.extra.migration;
  if (fenced !== undefined && r.type !== "chart") o.source = fenced;
  if (r.type === "chart") o.csv = r.chartSource;
  const keys = new Set(settableKeys(r.type));
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && v !== "" && keys.has(k))) as Record<string, string>;
}

/** Set one attribute on a record's opening line, or one part of its body (BODY_KEYS). The parser validates the value. */
/** Written by `new --template` on a placeholder record (template=1): it holds template text nobody has written yet. Not settable by hand; the first content edit takes it off. */
export const TEMPLATE = "template";
type SetArgs = { id: string; key: string; value: string; /** body keys only: take the value as typed, \\n stays two characters. */ raw?: boolean; /** Internal: do not derive superseded states, and leave the approval alone. */ noSync?: boolean; /** --keep-status: an approved record stays approved though its content changed. */ keepStatus?: boolean; /** With status=approved: who approves and on which day, written beside the status. */ approval?: Approval | undefined; /** With status=approved: approve template text nobody has written too. Only the CLI sets it, on a person's flag; no server tool or op does. */ includeTemplates?: boolean; /** With status=approved on a figure: the loads the page (and its base) were made from, so the stamp is for those bytes. Read now when absent. */ figures?: FigureSet };

/** Mark a record as template text (for the template writer only). */
export function markTemplate(src: string, file: string, id: string): EditResult {
  return setAttrCore(src, file, { id, key: TEMPLATE, value: "1", noSync: true });
}

export function setAttr(src: string, file: string, o: SetArgs): EditResult {
  const res = setAttrCore(src, file, o);
  if (!res.ok || o.noSync || res.source === src || o.key === "status" || PLACEMENT_KEYS.includes(o.key)) return res;
  // The first edit of what a template record says makes it the author's: the template mark goes in the same edit.
  const was = load(src, file).doc.records.find((r) => r.id === o.id);
  if (was?.extra?.[TEMPLATE] === undefined) return res;
  const off = setAttrCore(res.source, file, { id: o.id, key: TEMPLATE, value: "", noSync: true });
  return off.ok ? { ...res, source: off.source } : off;
}

function setAttrCore(src: string, file: string, o: SetArgs): EditResult {
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const rec = loaded.doc.records.find((r) => r.id === o.id);
  if (!rec) return fail(`no record "${o.id}"`);
  // A chart's notes are its annotations: note= says so in the one word a conflict already uses for its own.
  if (rec.type === "chart" && o.key === "note") return setAttrCore(src, file, { ...o, key: "annotations" });
  // status is exactly one of the three words: any spelling the parser would decode (&#97;, &amp;, a backslash), another case or a space is refused, so no check on "approved" can be walked around.
  if (o.key === "status" && !(STATUSES as readonly string[]).includes(o.value)) return fail(`status must be exactly one of ${STATUSES.join(", ")}`);
  if ((o.key === APPROVED_BY || o.key === APPROVED_ON || o.key === TEMPLATE) && !o.noSync && /[&\\]/.test(o.value)) return fail(`${o.key} cannot hold & or a backslash`);
  if (o.key === "status" && o.value === "approved" && !o.noSync && isPlaceholder(rec) && !o.includeTemplates) return fail(`${o.id} is template text nobody has written yet: replace it first. A person can approve it anyway from the command line with --include-templates`);
  const internal = (o.key === WAS || o.key === TEMPLATE || o.key === APPROVED_BY || o.key === APPROVED_ON || o.key === IMAGE_HASH || ((o.key === "cite_hash" || o.key === "cite_on") && (rec.type === "evidence" || rec.type === "schema"))) && o.noSync;
  if (o.key === "status" && o.value === "approved" && o.approval && !isDate(o.approval.on)) return fail(`${APPROVED_ON} must be a day, YYYY-MM-DD`);
  if (!internal && !settableKeys(rec.type).includes(o.key)) {
    const owners = (Object.keys(TYPE_SET_KEYS) as RecordType[]).filter((t) => t !== "answer" && TYPE_SET_KEYS[t].includes(o.key));
    const takes = `${an(rec.type)[0]?.toUpperCase()}${an(rec.type).slice(1)} takes: ${settableKeys(rec.type).join(", ")}`;
    if (o.key === "text") return fail(`cannot set text on ${o.id}: ${an(rec.type)} holds a fenced source, not text (set ${rec.type === "chart" ? "csv" : rec.type === "mock" ? "body" : "source"}=, or ${CMD} edit <file> ${o.id}). ${takes}`);
    if (owners.length) return fail(`cannot set "${o.key}" on ${o.id}: it is ${an(rec.type)}, and ${o.key} belongs to ${owners.length > 10 ? "other record types" : owners.map(an).join(" or ")}. ${takes}`);
    return fail(`cannot set "${o.key}" on ${o.id}: ${an(rec.type)} has no such field. ${takes}`);
  }
  if (BODY_KEYS.includes(o.key) && !(o.key === "source" && (rec.type === "chart" || !FENCE_LANG[rec.type]))) {
    const body = { id: o.id, ...(o.raw ? { raw: true } : {}), ...(o.keepStatus ? { keepStatus: true } : {}) };
    if (o.key === "text") return setText(src, file, { ...body, text: o.value });
    return setBodyPart(src, file, { ...body, key: o.key, value: o.value });
  }
  if (o.value === "" && NEVER_EMPTY.includes(o.key)) return fail(`${o.key} needs a value (${o.key}= with nothing after it would leave ${o.id} without one)`);
  // The parser now reads an unknown audience, depth or lens as its default with a warning, so a bad value is refused here, where a person is typing it.
  if (o.key === "depth" && !(DEPTHS as readonly string[]).includes(o.value)) return fail(`invalid depth "${o.value}" (use ${DEPTHS.join(", ")})`);
  if (o.key === "audience" && (o.value.split(",").map((x) => x.trim()).filter(Boolean).some((x) => !(AUDIENCES as readonly string[]).includes(x)) || !o.value.trim())) return fail(`invalid audience "${o.value}" (use ${AUDIENCES.join(", ")}, comma separated)`);
  if (o.key === "lens" && !(AUDIENCES as readonly string[]).includes(o.value)) return fail(`invalid lens "${o.value}" (use ${AUDIENCES.join(", ")})`);
  const a = attr(o.key, o.value);
  if (a === null) return fail("quotes and newlines are not allowed in a value");
  if (o.key === "src" && rec.type === "evidence") {
    const sb = badSrc(o.value);
    if (sb) return fail(sb);
    if (CONTROL_SRC.test(o.value)) return fail("src: control characters are not allowed");
  }
  if (o.key === "migration" && rec.type === "schema") {
    const mb = badSrc(o.value);
    if (mb) return fail(mb.replace(/^src:/, "migration:"));
    if (CONTROL_SRC.test(o.value) || o.value.length > 300) return fail("migration: control characters are not allowed, and at most 300 characters");
  }
  if (o.key === "for") {
    const t = loaded.doc.records.find((r) => r.id === o.value);
    if (!t) return fail(`for: no record "${o.value}"`);
    if (t.type !== "claim" && t.type !== "decision" && t.type !== "assumption") return fail(`for: "${o.value}" is ${an(t.type)}, evidence must support a claim, a decision or an assumption`);
  }
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  const first = lines[rec.line - 1] as string;
  const open = first.indexOf("{");
  const close = first.lastIndexOf("}");
  if (open < 0 || close < open) return fail(`cannot find attributes on the opening line of ${o.id}`);
  const inner = first.slice(open + 1, close);
  // The attributes are read as tokens (key=value, a value in quotes or not), never by a pattern run over the whole line:
  // a quoted value that holds "refs=" is a value, not a second refs attribute.
  const toks = attrTokens(inner);
  const hit = toks.find((t) => t.key === o.key);
  // key= with no value takes the attribute off: it is not left behind as key="". The parser says so when the record needs it.
  const drop = o.value === "";
  const innerNext = drop ? (hit ? `${inner.slice(0, hit.start).replace(/\s+$/, "")}${inner.slice(hit.end)}`.trim() : inner) : hit ? `${inner.slice(0, hit.start)}${a}${inner.slice(hit.end)}` : `${inner} ${a}`;
  lines[rec.line - 1] = `${first.slice(0, open + 1)}${innerNext}${first.slice(close)}`;
  const next = lines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  if (!sameRecords(loaded.doc, check.doc)) return fail("the value would not stay inside its attribute, nothing written");
  // No record's status changes but the one `set status` names: a lost status= would read as approved.
  if (!check.doc.records.every((r, i) => r.status === loaded.doc.records[i]?.status || (o.key === "status" && r.id === o.id))) return fail("the edit would change a record's status, nothing written");
  let done: EditResult = { ok: true, source: next, id: o.id, at: rec.line };
  if (o.noSync) return done;
  // An explicit status on a conflict settles the question the was= mark kept open.
  if (o.key === "status" && rec.extra?.[WAS] !== undefined) done = setAttr(next, file, { id: o.id, key: WAS, value: "", noSync: true });
  if (!done.ok) return done;
  // Who approved and when goes with the approval: written with it, taken off when the status becomes anything else.
  if (o.key === "status") {
    const stamp = o.value === "approved" ? o.approval : undefined;
    if (o.value !== "approved" || stamp) {
      // A figure is approved for the image the page shows now: a checksum of those bytes goes with the stamp (figure.ts), and off with it.
      // One whose image is not on show is refused: nobody saw it, so there is nothing to approve.
      let image = "";
      if (stamp && rec.type === "figure") {
        const given = o.figures?.get(rec.id);
        const set = given && given.src === rec.figure?.src ? (o.figures as FigureSet) : loadFigureSet(loaded.doc, file);
        const st = rec.figure ? imageStamp(set, rec.id) : { ok: false as const, error: `${o.id} names no image` };
        if (!st.ok) return fail(`${o.id} cannot be approved: its image is not on the page (${st.error}). Fix the file, then look at it and approve it`);
        image = st.stamp;
      }
      for (const [k, v] of [[APPROVED_BY, stamp?.by ?? ""], [APPROVED_ON, stamp?.on ?? ""], [IMAGE_HASH, image]] as const) {
        if (v === (rec.extra?.[k] ?? "")) continue;
        done = setAttrCore(done.source, file, { id: o.id, key: k, value: v, noSync: true });
        if (!done.ok) return done;
      }
    }
  }
  // A decision's approval decides whether it strikes the one it supersedes, so status is synced like state.
  const synced = rec.type === "decision" && (o.key === "supersedes" || o.key === "state" || o.key === "status") ? syncSuperseded(src, done, file) : done;
  // refs files a record, except a `doc:` ref: it draws another doc's words inside this one, so adding or changing one voids the approval.
  return keepsApproval(rec.type, o.key) && !(o.key === "refs" && quotesChanged(src, synced, file, o.id)) ? synced : dropApproval(src, synced, file, { id: o.id, what: o.key, keep: o.keepStatus });
}

/** True when the record's `doc:` refs differ between `before` and the edit's result. */
function quotesChanged(before: string, res: EditResult, file: string, id: string): boolean {
  if (!res.ok) return false;
  const a = load(before, file).doc.records.find((r) => r.id === id);
  const b = load(res.source, file).doc.records.find((r) => r.id === id);
  return JSON.stringify(a ? docRefs(a) : []) !== JSON.stringify(b ? docRefs(b) : []);
}

/** The keys `set` writes to a chart: what setChart takes together. `note` is the chart's annotations. */
export const CHART_KEYS: readonly string[] = [...TYPE_SET_KEYS.chart, "note"];

/**
 * Several chart keys in ONE edit, checked once on the result: x=, y= and csv= together are valid when the new columns
 * are in the new csv, though neither key is valid beside the old one. The same guards as a key at a time (attribute
 * quoting, no fences or :: lines in a body part, the whole doc parsed again, nothing outside the chart may change).
 * A later pair for the same key wins. `raw` names the keys whose value was read from a file: taken as written.
 */
export function setChart(src: string, file: string, o: { id: string; pairs: [string, string][]; raw?: ReadonlySet<string>; keepStatus?: boolean }): EditResult {
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const rec = loaded.doc.records.find((r) => r.id === o.id);
  if (!rec) return fail(`no record "${o.id}"`);
  if (rec.type !== "chart") return fail(`${o.id} is ${an(rec.type)}, not a chart`);
  const last = new Map<string, string>();
  for (const [k0, v] of o.pairs) {
    const k = k0 === "note" ? "annotations" : k0;
    if (k0 === "note" && o.pairs.some(([x]) => x === "annotations")) return fail("note= is the chart's annotations=: give one of them, not both");
    if (!CHART_KEYS.includes(k0)) return fail(`cannot set "${k0}" on ${o.id}: a chart takes: ${settableKeys("chart").join(", ")}`);
    last.set(k, v);
  }
  const nl = eol(src);
  let lines = src.split(/\r?\n/);
  let endLine = rec.endLine;
  // The opening line's attributes, one token edit at a time, nothing checked until the end.
  const first = lines[rec.line - 1] as string;
  const open = first.indexOf("{");
  const close = first.lastIndexOf("}");
  if (open < 0 || close < open) return fail(`cannot find attributes on the opening line of ${o.id}`);
  let inner = first.slice(open + 1, close);
  for (const [k, v] of last) {
    if (k === "csv" || k === "annotations") continue;
    const a = attr(k, v);
    if (a === null) return fail("quotes and newlines are not allowed in a value");
    const hit = attrTokens(inner).find((t) => t.key === k);
    inner = v === "" ? (hit ? `${inner.slice(0, hit.start).replace(/\s+$/, "")}${inner.slice(hit.end)}`.trim() : inner) : hit ? `${inner.slice(0, hit.start)}${a}${inner.slice(hit.end)}` : `${inner} ${a}`;
  }
  lines[rec.line - 1] = `${first.slice(0, open + 1)}${inner}${first.slice(close)}`;
  if (!/^:::\s*$/.test(lines[endLine - 1] ?? "")) return fail(`cannot find the closing ::: of ${o.id}`);
  // The two body parts: each is a fence inside the record. The record's end moves by what each one adds or takes away.
  for (const k of ["csv", "annotations"] as const) {
    if (!last.has(k)) continue;
    const text = typed(last.get(k) as string, o.raw?.has(k));
    if (text.includes("```") || text.includes("~~~") || COLON_LINE.test(text)) return fail(`${k} must not contain code fences or a line starting with ::`);
    if (!text && k === "csv") return fail("csv is empty");
    const at = fenceRange(lines, { ...rec, endLine } as DocRecord, k);
    const before = lines.length;
    if (at) lines = text ? [...lines.slice(0, at.open + 1), ...text.split("\n"), ...lines.slice(at.close)] : [...lines.slice(0, at.open), ...lines.slice(at.close + 1)];
    else if (k === "annotations") {
      if (!text) return fail(`${o.id} has no annotations to remove`);
      lines = [...lines.slice(0, endLine - 1), "```annotations", ...text.split("\n"), "```", ...lines.slice(endLine - 1)];
    } else return fail(`cannot find the \`\`\`csv block of ${o.id}`);
    endLine += lines.length - before;
  }
  const next = lines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  const back = check.doc.records.find((r) => r.id === o.id);
  const othersSame = sameRecords(loaded.doc, check.doc) && check.doc.records.every((r, i) => r.id === o.id || (r.body === loaded.doc.records[i]?.body && r.status === loaded.doc.records[i]?.status));
  if (!back?.chart || !othersSame || back.status !== rec.status) return fail("the value would not stay inside its chart (check for stray ::: or code fences), nothing written");
  let done: EditResult = { ok: true, source: next, id: o.id, at: rec.line };
  // The first edit of a placeholder's content makes it the author's, as it does key by key.
  if (rec.extra?.[TEMPLATE] !== undefined) {
    const off = setAttrCore(next, file, { id: o.id, key: TEMPLATE, value: "", noSync: true });
    if (!off.ok) return off;
    done = { ...done, source: off.source };
  }
  return dropApproval(src, done, file, { id: o.id, what: [...last.keys()].join(", "), keep: o.keepStatus });
}

/** The same records in the same order, each of the same type: what every edit of one record must leave true. */
function sameRecords(a: { records: DocRecord[] }, b: { records: DocRecord[] }): boolean {
  return a.records.length === b.records.length && a.records.every((r, i) => r.id === b.records[i]?.id && r.type === b.records[i]?.type);
}

/** Records whose body is one fenced source: the fence's language, and the key that replaces it. */
const FENCE_LANG: Record<string, string> = { diagram: "mermaid", flow: "flow", sequence: "sequence", timeline: "timeline", schema: "schema", chart: "csv" };

/** 0-based line indexes of a fence's opening and closing lines inside a record, or null. */
function fenceRange(lines: readonly string[], rec: DocRecord, lang: string): { open: number; close: number } | null {
  for (let i = rec.line; i < rec.endLine - 1; i++) {
    const m = /^ {0,3}(`{3,}|~{3,})\s*([\w-]+)?\s*$/.exec(lines[i] ?? "");
    if (!m) continue;
    const mark = m[1] as string;
    let j = i + 1;
    while (j < rec.endLine - 1 && !new RegExp(`^ {0,3}\\${mark[0]}{${mark.length},}\\s*$`).test(lines[j] ?? "")) j++;
    if (j >= rec.endLine - 1) return null;
    if (m[2] === lang) return { open: i, close: j };
    i = j;
  }
  return null;
}

/**
 * Replace one part of a record's body: the fenced source of a flow, sequence, timeline or diagram (source), a chart's
 * rows (csv) or notes (annotations), a mock's screens (body), an options table's criteria or rows, a figure's hotspots.
 * The value passes the same checks as the add command, then the whole doc is parsed again before anything is returned.
 */
function setBodyPart(src: string, file: string, o: { id: string; key: string; value: string; raw?: boolean; keepStatus?: boolean }): EditResult {
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const rec = doc.records.find((r) => r.id === o.id);
  if (!rec) return fail(`no record "${o.id}"`);
  const text = typed(o.value, o.raw);
  const keep = o.keepStatus ? { keepStatus: true } : {};
  if (rec.type === "options" && rec.options) {
    const cur = currentValues(rec);
    const criteria = o.key === "criteria" ? text.replace(/^criteria\s*:/i, "").trim() : (cur.criteria ?? "");
    if (/\n/.test(criteria)) return fail("criteria must be one line (a newline was found)");
    const rows = (o.key === "rows" ? text : (cur.rows ?? "")).split("\n").map((l) => l.trim()).filter(Boolean);
    const body = [`criteria: ${criteria.split("|").map((c) => c.trim()).join(" | ")}`, ...rows.map((l) => l.split("|").map((c) => c.trim()).join(" | "))].join("\n");
    // A row that names a decision the doc does not have: the id and the way out, before the parser's own words.
    const pre = parseOptions(defined({ chosen: rec.options.chosen }), body);
    for (const row of pre.data?.rows ?? []) if (row.decision !== undefined && !doc.records.some((r) => r.id === row.decision)) return fail(missingDecision(row.key, row.decision));
    return setText(src, file, { id: o.id, text: body, raw: true, what: o.key, ...keep });
  }
  if (rec.type === "figure") return setText(src, file, { id: o.id, text: text.split("\n").map((l) => l.trim()).filter(Boolean).join("\n"), raw: true, what: o.key, ...keep });
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (!/^:::\s*$/.test(lines[rec.endLine - 1] ?? "")) return fail(`cannot find the closing ::: of ${o.id}`);
  let nextLines: string[];
  if (rec.type === "mock") {
    if (!text) return fail("body is empty");
    const bad = unsafeText(text);
    if (bad) return fail(`body: ${bad.replace(/^text /, "")}`);
    nextLines = [...lines.slice(0, rec.line), ...text.split("\n"), ...lines.slice(rec.endLine - 1)];
  } else {
    const lang = o.key === "annotations" ? "annotations" : (FENCE_LANG[rec.type] as string);
    if (text.includes("```") || text.includes("~~~") || COLON_LINE.test(text)) return fail(`${o.key} must not contain code fences or a line starting with ::`);
    if (!text && o.key !== "annotations") return fail(`${o.key} is empty`);
    const say = (errors: { line: number; message: string }[]) => fail(...errors.map((e) => `${rec.type}: line ${e.line}: ${e.message}`));
    const known = new Set(doc.records.map((r) => r.id));
    const linksOk = (links: Record<string, string>) => Object.values(links).find((t) => !known.has(t));
    if (rec.type === "flow") {
      const res = parseFlow(text);
      if (!res.ok) return say(res.errors);
      const lost = linksOk(res.flow.links);
      if (lost !== undefined) return fail(`flow: link "${lost}" is not a record in this doc`);
    } else if (rec.type === "sequence") {
      const res = parseSequence(text);
      if (!res.ok) return say(res.errors);
      const lost = linksOk(res.seq.links);
      if (lost !== undefined) return fail(`sequence: link "${lost}" is not a record in this doc`);
    } else if (rec.type === "timeline") {
      const res = parseTimeline(text);
      if (!res.ok) return say(res.errors);
    } else if (rec.type === "schema") {
      const res = parseSchema(text);
      if (!res.ok) return say(res.errors);
    } else if (rec.type === "diagram") {
      const bad = validateDiagram(text);
      if (bad) return fail(`diagram: ${bad}`);
    }
    const at = fenceRange(lines, rec, lang);
    if (at) nextLines = text ? [...lines.slice(0, at.open + 1), ...text.split("\n"), ...lines.slice(at.close)] : [...lines.slice(0, at.open), ...lines.slice(at.close + 1)];
    else if (o.key === "annotations") {
      if (!text) return fail(`${o.id} has no annotations to remove`);
      nextLines = [...lines.slice(0, rec.endLine - 1), "```annotations", ...text.split("\n"), "```", ...lines.slice(rec.endLine - 1)];
    } else return fail(`cannot find the \`\`\`${lang} block of ${o.id}`);
  }
  const next = nextLines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  const back = check.doc.records.find((r) => r.id === o.id);
  const othersSame = sameRecords(doc, check.doc) && check.doc.records.every((r, i) => r.id === o.id || (r.body === doc.records[i]?.body && r.status === doc.records[i]?.status));
  const got = back && (back.flowSource ?? back.sequenceSource ?? back.timelineSource ?? back.schemaSource ?? back.mermaid);
  const landed = !!back && (rec.type === "mock" ? back.body.replace(/\r\n/g, "\n") === text : rec.type === "chart" ? !!back.chart : (got ?? "").replace(/\r\n/g, "\n") === text);
  if (!back || !othersSame || !landed) return fail(`the ${o.key} would not stay inside its record (check for stray ::: or code fences), nothing written`);
  return dropApproval(src, { ok: true, source: next, id: o.id, at: rec.line }, file, { id: o.id, what: o.key, keep: o.keepStatus });
}

/** What `edit` opens in the author's editor for a record: the key it is written back through, and the text as it stands. */
export function editableText(src: string, file: string, id: string): { ok: true; key: string; text: string; type: RecordType } | { ok: false; errors: string[] } {
  const loaded = load(src, file);
  if (loaded.errors.length) return { ok: false, errors: ["fix these first:", ...loaded.errors] };
  const rec = loaded.doc.records.find((r) => r.id === id);
  if (!rec) return { ok: false, errors: [`no record "${id}"`] };
  const lines = src.split(/\r?\n/);
  const lang = FENCE_LANG[rec.type];
  if (lang) {
    const f = fenceRange(lines, rec, lang);
    if (!f) return { ok: false, errors: [`cannot find the \`\`\`${lang} block of ${id}`] };
    return { ok: true, key: rec.type === "chart" ? "csv" : "source", text: lines.slice(f.open + 1, f.close).join("\n"), type: rec.type };
  }
  const body = lines.slice(rec.line, rec.endLine - 1).join("\n");
  if (rec.type === "mock") return { ok: true, key: "body", text: body, type: rec.type };
  if (rec.type === "figure") return { ok: true, key: "hotspots", text: body, type: rec.type };
  if (rec.type === "options") return { ok: true, key: "rows", text: currentValues(rec).rows ?? "", type: rec.type };
  return { ok: true, key: "text", text: body, type: rec.type };
}

/** Records whose body may be empty. */
const BODY_OPTIONAL = ["impact", "figure"];

/** Replace a record's body. The opening line and every other record stay as they are; the parser has the last word. */
export function setText(src: string, file: string, o: { id: string; text: string; raw?: boolean; keepStatus?: boolean; /** What the note calls the change (default text). */ what?: string }): EditResult {
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const rec = loaded.doc.records.find((r) => r.id === o.id);
  if (!rec) return fail(`no record "${o.id}"`);
  if (!settableKeys(rec.type).includes(o.what ?? "text")) return setAttr(src, file, { id: o.id, key: "text", value: o.text });
  const text = typed(o.text, o.raw);
  if (!text && !BODY_OPTIONAL.includes(rec.type)) return fail(`${o.what ?? "text"} is empty`);
  const bad = unsafeText(text);
  if (bad) return fail(bad);
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (!/^:::\s*$/.test(lines[rec.endLine - 1] ?? "")) return fail(`cannot find the closing ::: of ${o.id}`);
  const next = [...lines.slice(0, rec.line), ...(text ? text.split("\n") : []), ...lines.slice(rec.endLine - 1)].join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  const back = check.doc.records.find((r) => r.id === o.id);
  const sameOthers = check.doc.records.map((r) => r.id).join("\n") === loaded.doc.records.map((r) => r.id).join("\n");
  const structured = !!back && (back.problem || back.impact || back.options || back.figure);
  if (!back || back.type !== rec.type || !sameOthers || (!structured && back.body.replace(/\r\n/g, "\n") !== text)) {
    return fail("the text would not stay inside its record (check for stray ::: or code fences), nothing written");
  }
  return dropApproval(src, { ok: true, source: next, id: o.id, at: rec.line }, file, { id: o.id, what: o.what ?? "text", keep: o.keepStatus });
}

const LINK_WORDS: Record<string, string> = {
  ref: "links to it in its text", evidence: "evidence for it", link: "a node links to it", source: "a chart drawn from it",
  cite: "cites it", conflict: "conflict naming it", supersedes: "supersedes it",
};

/**
 * Delete one record. Refused while any other record points at it (evidence, a conflict side, a superseding decision,
 * an option row, a flow or sequence node, a chart source, a citation, a link in text): the caller is told which.
 * There is no force: delete or repoint the dependents first.
 */
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Attributes on an opening line that hold record ids (comma-separated where there are several). */
const ID_ATTRS = ["for", "supersedes", "between", "cites"];

/** Where the attributes of an opening line start: the { after the name and an optional [label], or -1. */
const braceAt = (line: string): number => { const m = /^ {0,3}:{3,}[A-Za-z]+(?:\[[^\]]*\])?\{/.exec(line); return m ? m[0].length - 1 : -1; };

/** One opening line with `id=` or an id-holding attribute changed from one id to another. Quoted and bare values both. */
function renameInOpening(line: string, from: string, to: string, o: { own: boolean; chart: boolean }): string {
  const brace = braceAt(line);
  if (brace < 0) return line;
  const keys = [...(o.own ? ["id"] : []), ...ID_ATTRS, ...(o.chart ? ["source"] : [])];
  const re = new RegExp(`(^|[\\s{])(${keys.join("|")})=(?:"([^"]*)"|([^\\s}"]*))`, "g");
  return line.slice(0, brace) + line.slice(brace).replace(re, (m, pre: string, key: string, q: string | undefined, bare: string | undefined) => {
    const v = q ?? bare ?? "";
    if (key === "id" && !o.own) return m;
    const next = v.split(",").map((x) => (x.trim() === from ? x.replace(from, to) : x)).join(",");
    return next === v ? m : `${pre}${key}=${q !== undefined ? `"${next}"` : next}`;
  });
}

/**
 * Give a record another id and repoint everything in the file that names it: evidence `for=`, `supersedes=`,
 * `between=`, `cites=`, a chart's `source=`, `link` lines in flows and sequences, an option row's `decision=`, a
 * mock's data-sends, and [text](#id) links in bodies. The links after are the links before with the one id changed,
 * or nothing is written. With `line`, only the block that opens on that line is renamed (and the evidence written
 * straight under it): the way out of a duplicate id, where the other record keeps the id and everything that names it.
 */
export function renameId(src: string, file: string, o: { from: string; to: string; line?: number }): EditResult {
  if (!ID.test(o.to)) return fail(`"${o.to}" is not an id: letters, digits, _ or -, starting with a letter`);
  if (o.from === o.to) return fail(`${o.from} already has that id`);
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  const { inside } = fenceMap(lines);
  const opening = (l: string) => /^ {0,3}:{3,}[A-Za-z]+(?:\[[^\]]*\])?\{/.test(l);
  const idOf = (l: string) => /[\s{]id=(?:"([^"]*)"|([^\s}"]*))/.exec(l.slice(Math.max(0, braceAt(l))));
  const allIds = new Set<string>();
  lines.forEach((l, i) => { if (!inside[i] && opening(l)) { const m = idOf(l); if (m) allIds.add((m[1] ?? m[2]) as string); } });
  if (allIds.has(o.to)) return fail(`cannot rename ${o.from} to ${o.to}: a record already has the id ${o.to}`);

  if (o.line !== undefined) {
    const at = o.line - 1;
    const l = lines[at];
    const own = l !== undefined && !inside[at] && opening(l) ? idOf(l) : null;
    if (!own || (own[1] ?? own[2]) !== o.from) {
      const where = lines.flatMap((x, i) => (!inside[i] && opening(x) && ((idOf(x)?.[1] ?? idOf(x)?.[2]) === o.from) ? [i + 1] : []));
      return fail(`line ${o.line} does not open a record with id ${o.from}${where.length ? ` (${o.from} opens on line ${where.join(" and line ")})` : ""}`);
    }
    const before = parseDoc(src, file).errors.map((e) => e.message);
    lines[at] = renameInOpening(l as string, o.from, o.to, { own: true, chart: false });
    // Evidence written straight under the renamed block goes with it.
    const carried: string[] = [];
    let seenClose = false;
    for (let i = at + 1; i < lines.length; i++) {
      const x = lines[i] as string;
      if (inside[i]) continue;
      if (!seenClose) { if (DIRECTIVE_CLOSE.test(x)) seenClose = true; continue; }
      if (x.trim() === "") continue;
      if (!opening(x) || !/^ {0,3}:{3,}evidence\b/.test(x)) break;
      const next = renameInOpening(x, o.from, o.to, { own: false, chart: false });
      if (next === x) break;
      lines[i] = next;
      carried.push(((idOf(x)?.[1] ?? idOf(x)?.[2]) as string) ?? "evidence");
      seenClose = false;
    }
    const next = lines.join(nl);
    const after = parseDoc(next, file);
    const fresh = after.errors.filter((e) => !before.some((b) => b.replace(/line \d+/g, "") === e.message.replace(/line \d+/g, "")));
    if (fresh.length) return fail("the rename would break the doc, nothing written:", ...fresh.map((e) => `${e.file}:${e.line}: ${e.message}`));
    if (after.errors.some((e) => e.message.startsWith(`duplicate id "${o.from}"`))) return fail(`${o.from} would still be used twice, nothing written`);
    return { ok: true, source: next, id: o.to, at: o.line, notes: [`${o.from} on line ${o.line} is now ${o.to}${carried.length ? ` (with its evidence ${carried.join(", ")})` : ""}. Links that name ${o.from} still point at the other record`, ...(after.errors.length ? [`${after.errors.length} other error${after.errors.length === 1 ? "" : "s"} left: run check`] : [])] };
  }

  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first (for an id used twice, add --line N to rename the block that opens on line N):", ...loaded.errors);
  const { doc } = loaded;
  const rec = doc.records.find((r) => r.id === o.from);
  if (!rec) return fail(`no record "${o.from}"`);
  const F = escRe(o.from);
  const linkLine = new RegExp(`^(\\s*link\\s+\\S+\\s+)${F}(\\s*)$`);
  const decisionCell = new RegExp(`(\\|\\s*decision=)${F}(\\s*)$`);
  const sends = new RegExp(`(data-sends\\s*=\\s*["'])${F}(["'])`, "g");
  const bodyLink = new RegExp(`\\]\\(#${F}\\)`, "g");
  let changed = 0;
  for (const r of doc.records) {
    const own = r.id === o.from;
    if (!own && !targets(r).some(([, t]) => t === o.from)) continue;
    const open = r.line - 1;
    const first = renameInOpening(lines[open] as string, o.from, o.to, { own, chart: r.type === "chart" });
    if (first !== lines[open]) { lines[open] = first; changed++; }
    for (let i = open + 1; i < r.endLine - 1; i++) {
      const x = lines[i] as string;
      let y = x;
      if (inside[i]) {
        if (r.type === "flow" || r.type === "sequence" || r.type === "mock") y = y.replace(linkLine, `$1${o.to}$2`);
        if (r.type === "mock") y = y.replace(sends, `$1${o.to}$2`);
      } else {
        if (r.type === "options") y = y.replace(decisionCell, `$1${o.to}$2`);
        y = y.replace(bodyLink, `](#${o.to})`);
      }
      if (y !== x) { lines[i] = y; changed++; }
    }
  }
  const next = lines.join(nl);
  const after = load(next, file);
  if (after.errors.length) return fail("the rename would break the doc, nothing written:", ...after.errors);
  const re = (id: string) => (id === o.from ? o.to : id);
  const shape = (d: { records: DocRecord[] }, map: (id: string) => string) => d.records.map((r) => `${map(r.id)} ${r.type} ${r.section} ${r.status} ${targets(r).map(([k, t]) => `${k}>${map(t)}`).sort().join(",")}`).join("\n");
  if (shape(doc, re) !== shape(after.doc, (id) => id)) return fail(`renaming ${o.from} would change what links to what, nothing written (a link to it is written in a way this command does not rewrite: change it by hand)`);
  const refs = changed - 1;
  return { ok: true, source: next, id: o.to, at: rec.line, notes: [`${o.from} is now ${o.to}${refs > 0 ? `: ${refs} line${refs === 1 ? "" : "s"} that named it now name${refs === 1 ? "s" : ""} ${o.to}` : ""}`] };
}

/** One opening line with section= changed from one section to another (quoted or bare), or the line as it was. */
function sectionInOpening(line: string, from: string, to: string): string {
  const brace = braceAt(line);
  if (brace < 0) return line;
  return line.slice(0, brace) + line.slice(brace).replace(/(^|[\s{])section=(?:"([^"]*)"|([^\s}"]*))/, (m, pre: string, q: string | undefined, bare: string | undefined) => ((q ?? bare) === from ? `${pre}section=${q !== undefined ? `"${to}"` : to}` : m));
}

/** section= rewritten on the opening line of every record of `from`. Returns how many, or the record whose line would not take it. */
function rehome(lines: string[], doc: { records: DocRecord[] }, from: string, to: string): number | string {
  let n = 0;
  for (const r of doc.records) {
    if (r.section !== from) continue;
    const next = sectionInOpening(lines[r.line - 1] as string, from, to);
    if (next === lines[r.line - 1]) return r.id;
    lines[r.line - 1] = next;
    n++;
  }
  return n;
}

/**
 * Give a section another id, another title, or both: its entry in the frontmatter and section= on every record in it,
 * in one edit. Where a record is filed is placement, so approvals are kept. The records after are the records before
 * with the one section changed, or nothing is written.
 */
export function renameSection(src: string, file: string, o: { id: string; to: string; title?: string }): EditResult {
  if (!ID.test(o.to)) return fail(`"${o.to}" is not a section id: letters, digits, _ or -, starting with a letter`);
  const title = o.title?.trim();
  if (o.title !== undefined && (!title || /[\r\n\u2028\u2029]/.test(o.title))) return fail("the title is empty or has a newline");
  const before = load(src, file);
  if (before.errors.length) return fail("fix these first:", ...before.errors);
  const { doc } = before;
  const idx = doc.sections.findIndex((x) => x.id === o.id);
  if (idx < 0) return fail(`no section "${o.id}". Sections: ${sectionList(doc)}`);
  if (o.to === o.id && title === undefined) return fail(`section ${o.id} already has that id: give a new id, or --title to change its title`);
  if (o.to !== o.id && doc.sections.some((x) => x.id === o.to)) return fail(`cannot rename section ${o.id} to ${o.to}: a section already has the id ${o.to}`);
  const r = sectionRange(src);
  if (typeof r === "string") return fail(r);
  const { lines, nl, starts, listEnd } = r;
  const byHand = `the section ${o.id} is written in the frontmatter in a way this command does not rewrite: change it by hand`;
  const from = starts[idx] as number;
  const end = starts[idx + 1] ?? listEnd;
  let idAt = -1;
  let titleAt = -1;
  for (let i = from; i < end; i++) {
    if (idAt < 0 && /^\s*(?:-\s+)?id:\s/.test(lines[i] as string)) idAt = i;
    if (titleAt < 0 && /^\s*(?:-\s+)?title:\s/.test(lines[i] as string)) titleAt = i;
  }
  if (idAt < 0 || (title !== undefined && titleAt < 0)) return fail(byHand);
  lines[idAt] = (lines[idAt] as string).replace(/^(\s*(?:-\s+)?id:\s+).*$/, `$1${o.to}`);
  if (title !== undefined) lines[titleAt] = (lines[titleAt] as string).replace(/^(\s*(?:-\s+)?title:\s+).*$/, (_m, pre: string) => `${pre}${yamlText(title)}`);
  const moved = o.to === o.id ? 0 : rehome(lines, doc, o.id, o.to);
  if (typeof moved === "string") return fail(`section= on ${moved} is written in a way this command does not rewrite: change it by hand`);
  const next = lines.join(nl);
  const after = load(next, file);
  if (after.errors.length) return fail("the rename would break the doc, nothing written:", ...after.errors);
  const want = doc.sections.map((x) => (x.id === o.id ? `${o.to}\n${title ?? x.title}` : `${x.id}\n${x.title}`)).join("\n");
  const recs = (d: { records: DocRecord[] }, map: (x: string) => string) => d.records.map((x) => `${x.id} ${x.type} ${map(x.section)} ${x.status}`).join("\n");
  if (after.doc.sections.map((x) => `${x.id}\n${x.title}`).join("\n") !== want || recs(doc, (x) => (x === o.id ? o.to : x)) !== recs(after.doc, (x) => x)) return fail(byHand);
  const went = moved ? `: ${moved} record${moved === 1 ? "" : "s"} went with it` : "";
  return { ok: true, source: next, id: o.to, at: idAt + 1, notes: [o.to === o.id ? `section ${o.id} is now titled ${title}` : `section ${o.id} is now ${o.to}${went}`] };
}

/**
 * Remove a section from the frontmatter. Refused while records are in it, unless `moveTo` names the section they go
 * to in the same edit. The last section may go: the doc is left with `sections: []`.
 */
export function deleteSection(src: string, file: string, o: { id: string; moveTo?: string }): EditResult {
  const before = load(src, file);
  if (before.errors.length) return fail("fix these first:", ...before.errors);
  const { doc } = before;
  const idx = doc.sections.findIndex((x) => x.id === o.id);
  if (idx < 0) return fail(`no section "${o.id}". Sections: ${sectionList(doc)}`);
  if (o.moveTo === o.id) return fail("--move-to names the section being deleted");
  if (o.moveTo !== undefined && !doc.sections.some((x) => x.id === o.moveTo)) return fail(`--move-to: no section "${o.moveTo}". Sections: ${sectionList(doc)}`);
  const inIt = doc.records.filter((x) => x.section === o.id);
  if (inIt.length && o.moveTo === undefined) {
    const named = `${inIt.slice(0, 8).map((x) => x.id).join(", ")}${inIt.length > 8 ? `, and ${inIt.length - 8} more` : ""}`;
    return fail(`cannot delete section ${o.id}: ${inIt.length} record${inIt.length === 1 ? " is" : "s are"} in it (${named}). Move ${inIt.length === 1 ? "it" : "them"} to another section in the same edit with --move-to <section>, or delete or move ${inIt.length === 1 ? "it" : "them"} first`);
  }
  const r = sectionRange(src);
  if (typeof r === "string") return fail(r);
  const { lines, nl, starts, listEnd } = r;
  const moved = o.moveTo === undefined ? 0 : rehome(lines, doc, o.id, o.moveTo);
  if (typeof moved === "string") return fail(`section= on ${moved} is written in a way this command does not rewrite: change it by hand`);
  const from = starts[idx] as number;
  if (starts.length === 1) {
    const head = lines.findIndex((l, i) => i > 0 && i < from && /^sections:\s*$/.test(l));
    if (head < 0) return fail("the sections list is written in a way this command does not rewrite: change it by hand");
    lines.splice(head, listEnd - head, "sections: []");
  } else lines.splice(from, (starts[idx + 1] ?? listEnd) - from);
  const next = lines.join(nl);
  const after = load(next, file);
  if (after.errors.length) return fail("the delete would break the doc, nothing written:", ...after.errors);
  const want = doc.sections.filter((x) => x.id !== o.id).map((x) => `${x.id}\n${x.title}`).join("\n");
  const recs = (d: { records: DocRecord[] }, map: (x: string) => string) => d.records.map((x) => `${x.id} ${x.type} ${map(x.section)} ${x.status}`).join("\n");
  if (after.doc.sections.map((x) => `${x.id}\n${x.title}`).join("\n") !== want || recs(doc, (x) => (x === o.id ? (o.moveTo as string) : x)) !== recs(after.doc, (x) => x)) return fail("the delete would change more than the one section, nothing written");
  const sec = doc.sections[idx] as { id: string; title: string };
  const name = sec.title && sec.title !== sec.id ? `${sec.id} (${sec.title})` : sec.id;
  return { ok: true, source: next, id: o.id, at: from + 1, notes: [`section ${name} is deleted${moved ? `: its ${moved} record${moved === 1 ? " is" : "s are"} now in ${o.moveTo}` : ""}`] };
}

/**
 * A line diff for an edit that changes lines in several places and may add or remove a few (rename-section,
 * delete-section): each place under its line number in the file as it was. Lines that only moved up or down are not shown.
 */
export function previewDiff(before: string, after: string): string {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const out: string[] = [];
  const REACH = 200;
  let i = 0;
  let j = 0;
  const meet = (x: number, y: number) => (x >= a.length && y >= b.length) || (x < a.length && y < b.length && a[x] === b[y] && (a[x + 1] === b[y + 1] || a[x] !== ""));
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; continue; }
    // The nearest place the two files run together again.
    let da = a.length - i;
    let db = b.length - j;
    search: for (let sum = 1; sum <= REACH * 2; sum++) {
      // An equal number of lines on both sides is tried first: a line changed where it stands.
      const half = sum / 2;
      const ks = Number.isInteger(half) ? [half] : [];
      for (let k = 0; k <= sum; k++) if (k !== half) ks.push(k);
      for (const k of ks) {
        if (k > REACH || sum - k > REACH) continue;
        if (meet(i + k, j + sum - k)) { da = k; db = sum - k; break search; }
      }
    }
    out.push(`@@ line ${i + 1} @@`, ...a.slice(i, i + da).map((l) => `-${l}`), ...b.slice(j, j + db).map((l) => `+${l}`));
    i += da;
    j += db;
  }
  return out.join("\n");
}

export function deleteRecord(src: string, file: string, o: { id: string; /** Review items anchored to the record (comments, research jobs), read by the caller. */ attached?: string[]; /** Also delete the evidence written for it, in the same write (one undo step), when nothing else points at the record or at that evidence. */ withEvidence?: boolean; /** Review items anchored to another record (the evidence going with it). */ attachedTo?: (id: string) => string[] }): EditResult {
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const rec = doc.records.find((r) => r.id === o.id);
  if (!rec) return fail(doc.sections.some((x) => x.id === o.id) ? `no record "${o.id}". ${o.id} is a section: to remove it, ${CMD} delete-section ${file} ${o.id}` : `no record "${o.id}"`);
  const deps: string[] = [];
  const evidence: typeof doc.records = [];
  let onlyEvidence = true;
  for (const r of doc.records) {
    if (r.id === o.id) continue;
    const kinds = [...new Set(targets(r).filter(([, to]) => to === o.id).map(([k]) => k))];
    if (!kinds.length) continue;
    const words = kinds.map((k) => (k === "link" && r.type === "options" ? "an option row opens it" : LINK_WORDS[k] ?? k));
    deps.push(`  ${r.id} (${words.join(", ")})`);
    if (r.type === "evidence" && kinds.length === 1 && kinds[0] === "evidence") evidence.push(r);
    else onlyEvidence = false;
  }
  // With its sources: the evidence for it goes in the same write, but only when that is all that points at it, and nothing
  // points at the evidence either. Everything is checked again here against the file as it is now.
  if (o.withEvidence && deps.length && onlyEvidence) return deleteWithEvidence(src, file, doc, rec, evidence, o);
  if (deps.length) return fail(`cannot delete ${o.id}: ${deps.length} record${deps.length === 1 ? " links" : "s link"} to it. Delete or repoint ${deps.length === 1 ? "it" : "them"} first:`, ...deps);
  const att = o.attached ?? [];
  if (att.length) return fail(`cannot delete ${o.id}: ${att.length} review item${att.length === 1 ? " is" : "s are"} attached to it. Resolve or remove ${att.length === 1 ? "it" : "them"} first:`, ...att.map((a) => `  ${a}`));
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  let from = rec.line - 1;
  let to = rec.endLine; // exclusive
  // Take one blank line with it, so the file keeps one blank line between records.
  if ((lines[to] ?? "") === "" && to < lines.length - 1) to++;
  else if (from > 0 && lines[from - 1] === "") from--;
  const next = [...lines.slice(0, from), ...lines.slice(to)].join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the delete would break the doc, nothing written:", ...check.errors);
  if (check.doc.records.length !== doc.records.length - 1 || check.doc.records.some((r) => r.id === o.id)) return fail("the delete would remove more than one record, nothing written");
  return syncSuperseded(src, { ok: true, source: next, id: o.id, at: rec.line }, file);
}

function deleteWithEvidence(src: string, file: string, doc: ReturnType<typeof load>["doc"], rec: ReturnType<typeof load>["doc"]["records"][number], evidence: ReturnType<typeof load>["doc"]["records"], o: { id: string; attached?: string[]; attachedTo?: (id: string) => string[] }): EditResult {
  const going = new Set([rec.id, ...evidence.map((e) => e.id)]);
  for (const r of doc.records) {
    if (going.has(r.id)) continue;
    const hit = targets(r).find(([, to]) => to !== rec.id && going.has(to));
    if (hit) return fail(`cannot delete ${o.id} with its evidence: ${r.id} links to ${hit[1]}`);
  }
  const att = [...(o.attached ?? []), ...evidence.flatMap((e) => o.attachedTo?.(e.id) ?? [])];
  if (att.length) return fail(`cannot delete ${o.id}: ${att.length} review item${att.length === 1 ? " is" : "s are"} attached to it or its evidence. Resolve or remove ${att.length === 1 ? "it" : "them"} first:`, ...att.map((a) => `  ${a}`));
  const nl = eol(src);
  let lines = src.split(/\r?\n/);
  // Bottom first, so the lines of the blocks still to cut do not move.
  for (const r of [rec, ...evidence].sort((a, b) => b.line - a.line)) {
    let from = r.line - 1;
    let to = r.endLine;
    if ((lines[to] ?? "") === "" && to < lines.length - 1) to++;
    else if (from > 0 && lines[from - 1] === "") from--;
    lines = [...lines.slice(0, from), ...lines.slice(to)];
  }
  const next = lines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the delete would break the doc, nothing written:", ...check.errors);
  if (check.doc.records.length !== doc.records.length - going.size || check.doc.records.some((r) => going.has(r.id))) return fail("the delete would remove other records too, nothing written");
  return syncSuperseded(src, { ok: true, source: next, id: o.id, at: rec.line }, file);
}

/** Attributes a copy does not carry: who approved and when, an open-conflict mark, and what a decision replaces. */
const COPY_DROPS = [APPROVED_BY, APPROVED_ON, IMAGE_HASH, WAS, "supersedes"];

/**
 * Copy a record: the same block with a fresh id and status=pending, put after it (and after the evidence written
 * straight under it, which is not copied). Nothing else changes. The copy is never approved and carries no approval
 * stamp, whatever the original had.
 */
export function duplicateRecord(src: string, file: string, o: { id: string }): EditResult {
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const { doc } = loaded;
  const rec = doc.records.find((r) => r.id === o.id);
  if (!rec) return fail(`no record "${o.id}"`);
  const taken = new Set(doc.records.map((r) => r.id));
  const stem = `${o.id.slice(0, 60)}-copy`;
  const id = taken.has(stem) ? nextFreeId(`${stem}-1`, taken) : stem;
  if (!ID.test(id) || taken.has(id)) return fail(`bad id "${id}"`);
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  const block = lines.slice(rec.line - 1, rec.endLine);
  const open = block[0] as string;
  const br = attrBraces(open);
  if (!br) return fail(`cannot find attributes on the opening line of ${o.id}`);
  const inner = open.slice(br.open + 1, br.close);
  let next = inner;
  // From the last attribute back, so the offsets before it hold.
  const toks = attrTokens(inner);
  for (const t of [...toks].reverse()) {
    if (t.key === "id") { const a = attr("id", id); if (a === null) return fail(`bad id "${id}"`); next = `${next.slice(0, t.start)}${a}${next.slice(t.end)}`; }
    else if (t.key === "status") next = `${next.slice(0, t.start)}status=pending${next.slice(t.end)}`;
    else if (COPY_DROPS.includes(t.key)) next = `${next.slice(0, t.start).replace(/\s+$/, "")}${next.slice(t.end)}`;
  }
  if (!toks.some((t) => t.key === "status")) next = `${next.trim()} status=pending`;
  block[0] = `${open.slice(0, br.open + 1)}${next.trim()}${open.slice(br.close)}`;
  const fam = familyEnd(doc.records, rec);
  lines.splice(fam.endLine, 0, "", ...block);
  const out = lines.join(nl) + nl;
  const check = load(out, file);
  if (check.errors.length) return fail("the copy would break the doc, nothing written:", ...check.errors);
  const copy = check.doc.records.find((r) => r.id === id);
  const escaped = oneRecordAdded(doc, check.doc, id, block);
  if (escaped) return fail(escaped);
  if (!copy || copy.type !== rec.type || copy.status !== "pending" || copy.extra?.[APPROVED_BY] !== undefined || copy.extra?.[APPROVED_ON] !== undefined) return fail("the copy would not stay pending and unstamped, nothing written");
  return { ok: true, source: out, id, at: fam.endLine + 2, notes: [`${id}: a copy of ${o.id}, status=pending. Its evidence and approval were not copied`] };
}

/**
 * The doc an undo or redo may write: `restored`, except that no record is approved, stamped or rewritten under an
 * approval that `current` did not already have. Approval comes only from a person's own Approve, so a version that held
 * an approval a later write dropped comes back pending (and unstamped), and says so. Fails closed.
 */
export function withoutRevivedApprovals(current: string, restored: string, file: string): { ok: true; source: string; notes: string[] } | { ok: false; errors: string[] } {
  if (!approvalLeak(current, restored, file)) return { ok: true, source: restored, notes: [] };
  const b = parseDoc(current, file), a = parseDoc(restored, file);
  if (b.errors.length || a.errors.length) return { ok: false, errors: ["the doc has parse errors, so the approvals in it cannot be checked: nothing written"] };
  const was = new Map(b.doc.records.map((r) => [r.id, r]));
  let source = restored;
  const notes: string[] = [];
  if (verifiedLeak(b.doc.verified, a.doc.verified)) {
    const off = verifyDoc(source, file, { clear: true });
    if (!off.ok) return { ok: false, errors: off.errors };
    source = off.source;
    notes.push(`the doc was verified in that version; the stamp is left off (only ${CMD} verify writes one)`);
  }
  for (const r of a.doc.records) {
    const o = was.get(r.id);
    const stamp = r.extra?.[APPROVED_BY] !== o?.extra?.[APPROVED_BY] || r.extra?.[APPROVED_ON] !== o?.extra?.[APPROVED_ON] || r.extra?.[IMAGE_HASH] !== o?.extra?.[IMAGE_HASH];
    const revived = (r.status === "approved" && (!o || o.status !== "approved" || stamp || says(r) !== says(o))) || ((r.extra?.[APPROVED_BY] !== undefined || r.extra?.[APPROVED_ON] !== undefined || r.extra?.[IMAGE_HASH] !== undefined) && stamp);
    if (!revived) continue;
    const back = setAttr(source, file, { id: r.id, key: "status", value: "pending" });
    if (!back.ok) return { ok: false, errors: back.errors };
    source = back.source;
    notes.push(`${r.id}: was approved in that version, now status=pending (approval comes only from Approve)`);
  }
  if (approvalLeak(current, source, file)) return { ok: false, errors: ["this would bring back an approval, which only an explicit Approve may do: nothing written"] };
  return { ok: true, source, notes };
}

export const DOC_KEYS = ["title", "status", "created", "shared"] as const;
const TITLE_LIMIT = 200;

/** Set (or with an empty value, remove) a doc-level frontmatter key: status, created, shared. Touches that one line. */
export function setDoc(src: string, file: string, o: { key: string; value: string }): EditResult {
  if (!(DOC_KEYS as readonly string[]).includes(o.key)) return fail(`cannot set "${o.key}" on the doc (use ${DOC_KEYS.join(", ")})`);
  if (o.key === "title") {
    const t = o.value.trim();
    if (!t) return fail("the doc needs a title: give one, title=...");
    if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(t)) return fail("title must be one line, without control or direction characters");
    if (t.length > TITLE_LIMIT) return fail(`title is longer than ${TITLE_LIMIT} characters`);
    o = { key: "title", value: t };
  } else if (o.value !== "") {
    if (o.key === "status" && !(DOC_STATUSES as readonly string[]).includes(o.value)) return fail(`status must be one of ${DOC_STATUSES.join(", ")}`);
    if (o.key !== "status" && !isDate(o.value)) return fail(`${o.key} must be a real date written YYYY-MM-DD`);
  }
  const before = load(src, file);
  if (before.errors.length) return fail("fix these first:", ...before.errors);
  const written = o.key === "title" ? yamlText(o.value) : o.value;
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (!isFrontmatterOpen(lines[0])) return fail("doc has no frontmatter");
  const end = lines.indexOf("---", 1);
  if (end < 0) return fail("doc has no frontmatter");
  const at = lines.findIndex((l, i) => i > 0 && i < end && new RegExp(`^${o.key}:(\\s|$)`).test(l));
  // 0-based index of the line written (or of the line that moved up after a removal).
  let where = at;
  if (o.value === "") {
    if (at < 0) return fail(`the doc has no ${o.key} to remove`);
    lines.splice(at, 1);
  } else if (at >= 0) {
    // A title written over several lines (a block or folded scalar) is not rewritten line by line.
    if (o.key === "title" && (/^title:\s*[|>]/.test(lines[at] as string) || /^\s+\S/.test(lines[at + 1] ?? ""))) return fail("the title is written over several lines in the frontmatter: change it by hand");
    lines[at] = `${o.key}: ${written}`;
  } else {
    const sec = lines.findIndex((l, i) => i > 0 && i < end && /^sections:/.test(l));
    where = o.key === "title" ? 1 : sec >= 0 ? sec : end;
    lines.splice(where, 0, `${o.key}: ${written}`);
  }
  const next = lines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  const got = (check.doc as unknown as Record<string, string | undefined>)[o.key];
  const sections = (d: typeof check.doc) => d.sections.map((x) => `${x.id}\n${x.title}`).join("\n");
  if (got !== (o.value === "" ? undefined : o.value) || check.doc.records.length !== before.doc.records.length || sections(check.doc) !== sections(before.doc) || (o.key !== "title" && check.doc.title !== before.doc.title)) {
    return fail(`${o.key} would not read back unchanged, nothing written`);
  }
  return { ok: true, source: next, id: o.key, at: where + 1 };
}

/**
 * Stamp the doc verified (`docto verify`, a person's command): verified_by, verified_on and review_by, written together.
 * `clear` takes all three off. Not a set-doc key, not a runOp, not an MCP tool: approval-leak.ts refuses any other
 * write that adds or changes the stamp. Touches only those lines of the frontmatter; everything else must read back unchanged.
 */
export function verifyDoc(src: string, file: string, o: { by: string; on: string; until: string } | { clear: true }): EditResult {
  if (!("clear" in o)) {
    const bad = badName(o.by);
    if (bad) return fail(`the name ${bad}: pass --by NAME, or set git's user.name`);
    if (!isDate(o.on) || !isDate(o.until)) return fail("a verification needs real dates written YYYY-MM-DD");
    if (o.until <= o.on) return fail(`the review day (${o.until}) must come after today (${o.on})`);
  }
  const before = load(src, file);
  if (before.errors.length) return fail("fix these first:", ...before.errors);
  if ("clear" in o && !before.doc.verified && !VERIFY_KEYS.some((k) => new RegExp(`^${k}:`, "m").test(src))) return fail("the doc is not verified: nothing to take off");
  const nl = eol(src);
  const lines = src.split(/\r?\n/);
  if (!isFrontmatterOpen(lines[0])) return fail("doc has no frontmatter");
  let end = lines.indexOf("---", 1);
  if (end < 0) return fail("doc has no frontmatter");
  // Take every old line of the stamp off (a value written over several lines is refused, not half rewritten), then write the new one above sections:.
  for (let i = end - 1; i > 0; i--) {
    if (!VERIFY_KEYS.some((k) => new RegExp(`^${k}:(\\s|$)`).test(lines[i] as string))) continue;
    if (/^\s+\S/.test(lines[i + 1] ?? "") && i + 1 < end) return fail(`${(lines[i] as string).split(":")[0]} is written over several lines in the frontmatter: change it by hand`);
    lines.splice(i, 1);
    end--;
  }
  let where = 1;
  if (!("clear" in o)) {
    const sec = lines.findIndex((l, i) => i > 0 && i < end && /^sections:/.test(l));
    where = sec >= 0 ? sec : end;
    lines.splice(where, 0, `verified_by: ${yamlText(o.by)}`, `verified_on: ${o.on}`, `review_by: ${o.until}`);
  }
  const next = lines.join(nl);
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  const want = "clear" in o ? undefined : { by: o.by.trim(), on: o.on, until: o.until };
  if (JSON.stringify(check.doc.verified) !== JSON.stringify(want) || JSON.stringify([check.doc.title, check.doc.sections, check.doc.records.length]) !== JSON.stringify([before.doc.title, before.doc.sections, before.doc.records.length])) {
    return fail("the verification would not read back as written, nothing written");
  }
  return { ok: true, source: next, id: "verified", at: where + 1 };
}

/** Small line diff for --dry-run: trims the common head and tail, shows two lines of context. */
export function previewChange(before: string, after: string): string {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let ea = a.length;
  let eb = b.length;
  while (ea > i && eb > i && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const out = [`@@ line ${i + 1}, -${ea - i} +${eb - i} @@`];
  for (let k = Math.max(0, i - 2); k < i; k++) out.push(` ${b[k]}`);
  for (let k = i; k < ea; k++) out.push(`-${a[k]}`);
  for (let k = i; k < eb; k++) out.push(`+${b[k]}`);
  return out.join("\n");
}

/** For an edit that changes lines where they stand (rename-id): each changed line with its number, old then new. */
export function previewLines(before: string, after: string): string {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  if (a.length !== b.length) return previewChange(before, after);
  const out: string[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) out.push(`@@ line ${i + 1} @@`, `-${a[i]}`, `+${b[i]}`);
  return out.join("\n");
}

export const TEXT_OPS = TEXT_TYPES.map((t) => `add-${t}` as const);
export const OPS = ["add-chart", "add-diagram", "add-flow", "add-sequence", "add-timeline", "add-schema", "add-mock", "add-summary", ...TEXT_OPS, "add-problem", "add-impact", "add-options", "add-figure", "add-conflict", "log-decision", "add-section", "move-record", "move-visible", "move-section", "rename-section", "delete-section", "set", "set-doc", "delete"] as const;
export type Op = (typeof OPS)[number];
const flag = (v: string | undefined) => v !== undefined && !["false", "0", ""].includes(v);
const isTextOp = (op: string): op is `add-${TextType}` => (TEXT_OPS as readonly string[]).includes(op);

/** Run one edit by name. Args are plain strings (from JSON), checked here; booleans are "1". */
export function runOp(src: string, file: string, op: string, args: unknown, ctx: { /** Review items anchored to a record, for delete. */ attached?: (id: string) => string[]; /** Who approves and when, for set status=approved: the server says, never the page. */ approval?: Approval; /** The author page (a person, loopback, token) approving template text on purpose. The MCP server never sets it. */ includeTemplates?: boolean; /** With approval: the figures the page was drawn from (setAttr figures). */ figures?: FigureSet } = {}): EditResult {
  // duplicate is the page's own (the record menu route): it is not in OPS, so an instruction never names it, and /author/batch refuses it.
  if (op === "duplicate") {
    const id = typeof args === "object" && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>).id : undefined;
    return typeof id === "string" && id ? duplicateRecord(src, file, { id }) : fail("duplicate needs id");
  }
  if (!(OPS as readonly string[]).includes(op)) return fail(`unknown op "${op}" (use ${OPS.join(", ")})`);
  if (typeof args !== "object" || args === null || Array.isArray(args)) return fail("args must be an object");
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(args)) {
    if (typeof v !== "string") return fail(`args.${k} must be a string`);
    a[k] = v;
  }
  // For add-* ops, `first` (anything but "false") puts the new block at the top of its section. move-section keeps its own `first`.
  if (op.startsWith("add-") && op !== "add-section" && a.first !== undefined) {
    if (flag(a.first) && a.after === undefined) a.after = FIRST;
    delete a.first;
  }
  const need = (...ks: string[]) => ks.filter((k) => !a[k]);
  const opt = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  const required: Record<Op, string[]> = {
    "add-chart": ["section", "x", "y", "unit", "caption", "csv"],
    "add-diagram": ["section", "caption", "source"],
    "add-flow": ["section", "caption", "source"],
    "add-sequence": ["section", "caption", "source"],
    "add-timeline": ["section", "caption", "source"],
    "add-schema": ["section", "caption", "source"],
    "add-mock": ["section", "caption", "start", "body"],
    "add-summary": ["section", "text"],
    "add-note": ["section", "text"],
    "add-claim": ["section", "text"],
    "add-evidence": ["for", "text"],
    "add-decision": ["section", "text"],
    "add-risk": ["section", "text"],
    "add-term": ["section", "text"],
    "add-goal": ["section", "text"],
    "add-action": ["section", "text"],
    "add-assumption": ["section", "text"],
    "add-requirement": ["section", "text"],
    "add-answer": ["section", "text"],
    "add-conflict": ["between", "text"],
    "add-problem": ["section", "text", "source"],
    "add-impact": ["section", "who", "count", "unit"],
    "add-options": ["section", "criteria", "rows"],
    "add-figure": ["section", "src", "alt"],
    "log-decision": ["text", "by"],
    "add-section": ["id", "title"],
    "move-record": ["id"],
    "move-visible": ["id", "dir"],
    "move-section": ["id"],
    "rename-section": ["id", "to"],
    "delete-section": ["id"],
    set: ["id", "key"],
    delete: ["id"],
    "set-doc": ["key"],
  };
  const missing = need(...required[op as Op]);
  if (missing.length) return fail(`${op} needs ${missing.join(", ")}`);
  // set takes an empty value: it takes an optional attribute off (setAttr refuses it where the record needs one).
  if (op === "set" && a.value === undefined) return fail("set needs value");
  if (isTextOp(op)) {
    return addText(op.slice(4) as TextType, src, file, opt({ section: a.section, after: a.after, id: a.id, text: a.text as string, depth: a.depth, audience: a.audience, for: a.for, cites: a.cites, tone: a.tone, src: a.src, evidence: a.evidence, evidenceSource: a["evidence-source"], evidenceText: a["evidence-text"], raw: flag(a.raw) ? true : undefined, date: a.date, by: a.by, state: a.state, source: a.source, url: a.url, supersedes: a.supersedes, owner: a.owner, due: a.due, priority: a.priority }));
  }
  switch (op as Op) {
    case "add-chart":
      return addChart(src, file, opt({ section: a.section as string, after: a.after, id: a.id, kind: a.kind, x: a.x as string, y: a.y as string, unit: a.unit as string, caption: a.caption as string, csv: a.csv as string, source: a.source, depth: a.depth, audience: a.audience, compare: a.compare, compareLabel: a["compare-label"], overlay: a.overlay, overlayLabel: a["overlay-label"], overlayUnit: a["overlay-unit"], n: a.n, minN: a["min-n"], series: a.series, annotations: a.annotations }));
    case "add-diagram":
      return addDiagram(src, file, opt({ section: a.section as string, after: a.after, id: a.id, caption: a.caption as string, source: a.source as string, depth: a.depth }));
    case "add-flow":
      return addFlow(src, file, opt({ section: a.section as string, after: a.after, id: a.id, caption: a.caption as string, source: a.source as string, depth: a.depth }));
    case "add-sequence":
      return addSequence(src, file, opt({ section: a.section as string, after: a.after, id: a.id, caption: a.caption as string, source: a.source as string, depth: a.depth }));
    case "add-timeline":
      return addTimeline(src, file, opt({ section: a.section as string, after: a.after, id: a.id, caption: a.caption as string, source: a.source as string, depth: a.depth }));
    case "add-schema":
      return addSchema(src, file, opt({ section: a.section as string, after: a.after, id: a.id, caption: a.caption as string, source: a.source as string, migration: a.migration, depth: a.depth }));
    case "add-mock":
      return addMock(src, file, opt({ section: a.section as string, after: a.after, id: a.id, caption: a.caption as string, start: a.start as string, body: a.body as string, depth: a.depth }));
    case "add-summary":
      return addSummary(src, file, opt({ section: a.section as string, after: a.after, id: a.id, lens: a.lens, text: a.text as string, depth: a.depth, raw: flag(a.raw) ? true : undefined }));
    case "add-note": case "add-claim": case "add-evidence": case "add-decision": case "add-risk": case "add-term": case "add-goal": case "add-action": case "add-assumption": case "add-requirement": case "add-answer":
      return fail(`${op} is handled above`);
    case "add-problem":
      return addProblem(src, file, opt({ section: a.section as string, text: a.text as string, source: a.source as string, url: a.url, from: a.from, date: a.date, questions: a.questions, after: a.after, id: a.id, depth: a.depth, audience: a.audience, raw: flag(a.raw) ? true : undefined }));
    case "add-impact":
      return addImpact(src, file, opt({ section: a.section as string, who: a.who as string, count: a.count as string, of: a.of, unit: a.unit as string, source: a.source, confidence: a.confidence, text: a.text, after: a.after, id: a.id, depth: a.depth, audience: a.audience, raw: flag(a.raw) ? true : undefined }));
    case "add-options":
      return addOptions(src, file, opt({ section: a.section as string, criteria: a.criteria as string, rows: a.rows as string, chosen: a.chosen, caption: a.caption, after: a.after, id: a.id, depth: a.depth, audience: a.audience, raw: flag(a.raw) ? true : undefined }));
    case "add-figure":
      return addFigure(src, file, opt({ section: a.section as string, src: a.src as string, alt: a.alt as string, caption: a.caption, captured: a.captured, url: a.url, hotspots: a.hotspots, after: a.after, id: a.id, depth: a.depth, audience: a.audience, raw: flag(a.raw) ? true : undefined }));
    case "add-conflict":
      return addConflict(src, file, opt({ between: a.between as string, text: a.text as string, section: a.section, after: a.after, id: a.id, depth: a.depth, audience: a.audience, raw: flag(a.raw) ? true : undefined }));
    case "log-decision":
      return logDecision(src, file, opt({ text: a.text as string, by: a.by as string, date: a.date, source: a.source, url: a.url, supersedes: a.supersedes, section: a.section, id: a.id, state: a.state, raw: flag(a.raw) ? true : undefined }));
    case "add-section":
      return addSection(src, file, opt({ id: a.id as string, title: a.title as string, after: a.after }));
    case "move-record":
      return moveRecord(src, file, opt({ id: a.id as string, before: a.before, after: a.after, section: a.section, first: flag(a.first) ? true : undefined, last: flag(a.last) ? true : undefined }));
    case "move-visible":
      return moveVisible(src, file, opt({ id: a.id as string, dir: a.dir as string, over: a.over }));
    case "move-section":
      return moveSection(src, file, opt({ id: a.id as string, before: a.before, after: a.after, first: flag(a.first) ? true : undefined, last: flag(a.last) ? true : undefined }));
    case "rename-section":
      return renameSection(src, file, opt({ id: a.id as string, to: a.to as string, title: a.title }));
    case "delete-section":
      return deleteSection(src, file, opt({ id: a.id as string, moveTo: a["move-to"] }));
    case "set-doc":
      return setDoc(src, file, { key: a.key as string, value: a.value ?? "" });
    case "set":
      return setAttr(src, file, { id: a.id as string, key: a.key as string, value: a.value as string, ...(flag(a.raw) ? { raw: true } : {}), ...(flag(a["keep-status"]) ? { keepStatus: true } : {}), ...(a.key === "status" && ctx.approval ? { approval: ctx.approval } : {}), ...(a.key === "status" && ctx.includeTemplates ? { includeTemplates: true } : {}), ...(a.key === "status" && ctx.approval && ctx.figures ? { figures: ctx.figures } : {}) });
    case "delete":
      return deleteRecord(src, file, { id: a.id as string, ...(ctx.attached ? { attached: ctx.attached(a.id as string), attachedTo: ctx.attached } : {}), ...(flag(a["with-evidence"]) ? { withEvidence: true } : {}) });
  }
}

/**
 * Write the cite_hash, cite_on and cite_state attributes (only the ones given) on many evidence records in ONE pass: the opening lines are edited by line,
 * then the doc is read once and checked (same records, same statuses, and every value reads back as written). The one-at-a-time
 * path reads the whole doc twice per record, which is quadratic. Approval is untouched.
 */
// (writeStamps below does the work for these and for the doc-ref stamps.)
export function setCiteBaselines(src: string, file: string, edits: { id: string; hash?: string; on?: string; state?: "ok" | "drifted" }[]): EditResult {
  return writeStamps(src, file, edits.map((e) => ({ id: e.id, pairs: [["cite_hash", e.hash], ["cite_on", e.on], ["cite_state", e.state]] })), (t) => t === "evidence" || t === "schema", "evidence or schema ");
}

/** The stamp of a doc ref (cite-doc.ts): doc-hash and doc-on on the record that holds the ref. Called only by `docto cite-check`, a person's command; `set`, the page and every MCP tool refuse both keys. Approval is untouched. */
export function setDocStamps(src: string, file: string, edits: { id: string; hash: string; on: string }[]): EditResult {
  return writeStamps(src, file, edits.map((e) => ({ id: e.id, pairs: [["doc-hash", e.hash], ["doc-on", e.on]] })), () => true, "");
}

function writeStamps(src: string, file: string, edits: { id: string; pairs: (readonly [string, string | undefined])[] }[], typeOk: (t: RecordType) => boolean, kind: string): EditResult {
  const loaded = load(src, file);
  if (loaded.errors.length) return fail("fix these first:", ...loaded.errors);
  const byId = new Map(loaded.doc.records.map((r) => [r.id, r]));
  // Lines and their own endings, kept as they are: only the opening lines named here change.
  const parts = src.split(/(\r?\n)/);
  for (const e of edits) {
    const rec = byId.get(e.id);
    if (!rec || !typeOk(rec.type)) return fail(`no ${kind}record "${e.id}"`);
    const first = parts[(rec.line - 1) * 2] as string;
    const span = attrBraces(first);
    if (!span) return fail(`cannot find attributes on the opening line of ${e.id}`);
    let inner = first.slice(span.open + 1, span.close);
    for (const [k, v] of e.pairs) {
      if (v === undefined) continue;
      const a2 = attr(k, v);
      if (a2 === null) return fail("quotes and newlines are not allowed in a value");
      const hit = attrTokens(inner).find((t) => t.key === k);
      inner = hit ? `${inner.slice(0, hit.start)}${a2}${inner.slice(hit.end)}` : `${inner} ${a2}`;
    }
    parts[(rec.line - 1) * 2] = `${first.slice(0, span.open + 1)}${inner}${first.slice(span.close)}`;
  }
  const next = parts.join("");
  const check = load(next, file);
  if (check.errors.length) return fail("the edit would break the doc, nothing written:", ...check.errors);
  if (!sameRecords(loaded.doc, check.doc)) return fail("the value would not stay inside its attribute, nothing written");
  if (!check.doc.records.every((r, i) => r.status === loaded.doc.records[i]?.status)) return fail("the edit would change a record's status, nothing written");
  const now = new Map(check.doc.records.map((r) => [r.id, r]));
  for (const e of edits) {
    const x = now.get(e.id);
    if (e.pairs.some(([k, v]) => v !== undefined && x?.extra?.[k] !== v)) return fail(`${e.id}: the recorded value does not read back as written, nothing written`);
  }
  return { ok: true, source: next, id: edits[0]?.id ?? "", at: byId.get(edits[0]?.id ?? "")?.line ?? 1 };
}
