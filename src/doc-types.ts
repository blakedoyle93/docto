// Doc types and the notes intake (product journey spec section 1). A type is a skeleton of typed records with the
// sections in reading order and placeholder prompts, every record pending and marked template. The intake files pasted
// notes into pending records by rules alone: no AI, no tokens. Both go through the edit ops (runOp), so the `:::` guard,
// the URL policy and the parse-before-write rule hold here as everywhere else.
import { markTemplate, newDoc, type EditResult } from "./edit.js";
import { runBatch, type BatchOp } from "./guide.js";
import { CMD } from "./brand.js";
import { LIMITS, markdownProblem } from "./limits.js";
import { DOC_TYPE_IDS, type DocTypeId } from "./records.js";
import { parseDoc } from "./parse.js";

export const DOC_TYPES = DOC_TYPE_IDS;
export type DocType = DocTypeId;

/** The counts a doc's status line (under its title) can show. A zero count is never shown. */
export const STATUS_COUNTS = ["pending", "actions", "assumptions", "requirements"] as const;
export type StatusCount = (typeof STATUS_COUNTS)[number];

export interface DocTypeInfo {
  id: DocType; name: string; question: string;
  /** What a reader sees first: the lens and depth a role link opens on (#lens=..&depth=..). */
  lens: "po" | "eng"; depth: "summary" | "detail";
  sections: string[];
  /** Which counts the status line under the title shows for a doc of this type, in this order. A doc with no `type:` shows every count that is not zero. Blocked actions and broken assumptions are shown first in every type, whatever this lists (an all-clear beside one would be false). */
  statusLine: readonly StatusCount[];
  ops: BatchOp[];
}

/** The counts the registry gives a doc type; every count for a doc with no type. */
export const statusCountsFor = (type: string | undefined): readonly StatusCount[] => (isDocType(type) ? DOC_TYPE_INFO[type].statusLine : STATUS_COUNTS);

const op = (o: string, args: Record<string, string>): BatchOp => ({ op: o, args });
const firstId = (ops: BatchOp[]): string => String(ops[0]?.args.id ?? "");
const REPLACE = "Replace this";

export const DOC_TYPE_INFO: Record<DocType, DocTypeInfo> = {
  technical: {
    id: "technical", name: "Technical doc", question: "How does it work and what do we change?", lens: "eng", depth: "detail",
    sections: ["problem:Problem", "how:How it works", "options:Options", "decide:Decide", "risks:Risks"],
    statusLine: ["pending"],
    ops: [
      op("add-problem", { section: "problem", id: "t-problem", source: "other", text: "Replace this with the customer's own words.", questions: "Who is affected?\nWhat happens today?\nWhat would good look like?" }),
      op("add-claim", { section: "how", id: "t-how", text: `${REPLACE} with how it works today, one claim per step.` }),
      op("add-evidence", { for: "t-how", id: "t-how-src", src: "path/to/file.ts:1", text: "Replace this with what the code or log shows at that line." }),
      op("add-flow", { section: "how", id: "t-flow", caption: "Replace: the path the data takes", source: "flowchart LR\n  A[Replace: start] --> B[Replace: next step]" }),
      op("add-options", { section: "options", id: "t-options", criteria: "effort | risk | undo", rows: "A | Do nothing | none | replace | n/a\nB | Replace with an option | replace | replace | replace" }),
      op("add-decision", { section: "decide", id: "t-decide", state: "proposed", text: `${REPLACE} with what you recommend.` }),
      op("add-risk", { section: "risks", id: "t-risk", text: `${REPLACE} with what a change here could break.` }),
    ],
  },
  "data-report": {
    id: "data-report", name: "Data report", question: "What do the numbers say?", lens: "po", depth: "summary",
    sections: ["problem:Problem", "numbers:The numbers", "decide:Decide"],
    statusLine: ["pending"],
    ops: [
      op("add-problem", { section: "problem", id: "d-problem", source: "other", text: "Replace this with the question the numbers answer, in the asker's words." }),
      op("add-impact", { section: "numbers", id: "d-impact", who: "Replace: who is counted", count: "0", unit: "customers" }),
      op("add-claim", { section: "numbers", id: "d-claim", text: `${REPLACE} with what the chart shows, in one sentence.` }),
      op("add-chart", { section: "numbers", id: "d-chart", kind: "bar", x: "label", y: "value", unit: "replace", source: "d-claim", caption: "Replace: what the chart counts", csv: "label,value\nReplace,1\nReplace,2" }),
      op("add-risk", { section: "numbers", id: "d-caveat", text: `${REPLACE} with what the data cannot see.` }),
      op("add-decision", { section: "decide", id: "d-decide", state: "proposed", text: `${REPLACE} with what the numbers support doing.` }),
    ],
  },
  "research-brief": {
    id: "research-brief", name: "Research brief", question: "What did we learn, what do we do?", lens: "po", depth: "summary",
    sections: ["problem:Problem", "options:Options", "findings:Findings", "decide:Decide"],
    statusLine: ["pending"],
    ops: [
      op("add-problem", { section: "problem", id: "r-problem", source: "other", text: "Replace this with the customer's own words.", questions: "Who said it, and when?\nWhat were they trying to get done?" }),
      op("add-options", { section: "options", id: "r-options", criteria: "effort | risk | undo", rows: "A | Do nothing | none | replace | n/a\nB | Replace with an option | replace | replace | replace" }),
      op("add-claim", { section: "findings", id: "r-find-1", text: `${REPLACE} with a finding.` }),
      op("add-evidence", { for: "r-find-1", id: "r-find-1-ev", src: "Replace: who or what said so", text: "Replace this with the evidence." }),
      op("add-claim", { section: "findings", id: "r-find-2", text: `${REPLACE} with a finding that pulls the other way, or delete it.` }),
      op("add-conflict", { between: "r-find-1,r-find-2", id: "r-conflict", section: "findings", text: `${REPLACE} with why these two disagree.` }),
      op("add-decision", { section: "decide", id: "r-decide", state: "proposed", text: `${REPLACE} with what you recommend.` }),
    ],
  },
  "product-brief": {
    id: "product-brief", name: "Product brief", question: "What must it do, what are we assuming, who does what next?", lens: "po", depth: "summary",
    sections: ["problem:Problem", "requirements:Requirements", "assumptions:Assumptions", "actions:Actions", "decide:Decide"],
    statusLine: STATUS_COUNTS,
    ops: [
      op("add-problem", { section: "problem", id: "b-problem", source: "other", text: "Replace this with the customer's own words.", questions: "Who is affected?\nWhat happens today?\nWhat would good look like?" }),
      op("add-requirement", { section: "requirements", id: "b-req-1", priority: "must", text: `${REPLACE} with what the work must do.` }),
      op("add-requirement", { section: "requirements", id: "b-req-2", priority: "should", text: `${REPLACE} with what it should do, or delete this line.` }),
      op("add-assumption", { section: "assumptions", id: "b-assume-1", text: `${REPLACE} with what you are taking as true and have not checked.` }),
      op("add-action", { section: "actions", id: "b-action-1", text: `${REPLACE} with the next task. Give it an owner and a due day.` }),
      op("add-decision", { section: "decide", id: "b-decide", state: "proposed", text: `${REPLACE} with what you recommend.` }),
    ],
  },
};

/** File and folder names a new doc may have (shared with the browser's New doc): plain ASCII, no folder in a name, no leading dot. */
export const DOC_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.md$/;
export const FOLDER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
/** Names Windows keeps for devices, whatever follows the first dot: a doc called CON.md cannot be opened there. */
export const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
/** Folders the tool writes into itself. */
const OWN_FOLDERS = ["out", "reviews"];

/** Why a new doc's path (parts split on /) is refused, or null. Every part is checked, case folded. */
export function newPathProblem(parts: string[]): string | null {
  const last = parts.length - 1;
  for (const [i, part] of parts.entries()) {
    if (!(i === last ? DOC_NAME : FOLDER_NAME).test(part)) return `"${part.replace(/[^\x20-\x7e]/g, "?").slice(0, 40)}" is not a plain name: letters, digits, dot, dash and underscore only, starting with a letter or digit, no spaces`;
    const stem = i === last ? part.replace(/\.md$/, "") : part;
    if (stem.endsWith(".")) return `"${part}" ends with a dot, which Windows drops: pick another name`;
    if (WIN_RESERVED.test(part)) return `${part.split(".")[0]} is a reserved name on Windows: pick another name`;
    if (OWN_FOLDERS.includes(part.toLowerCase()) && i !== last) return `${part} is where ${CMD} writes its own files: pick another folder`;
  }
  return null;
}

export const isDocType = (t: unknown): t is DocType => typeof t === "string" && (DOC_TYPES as readonly string[]).includes(t);

/** The picker's text: one line per type. */
export const typeMenu = (): string => DOC_TYPES.map((t, i) => `${i + 1}. ${t}: ${DOC_TYPE_INFO[t].name}. ${DOC_TYPE_INFO[t].question}`).join("\n");

/** The sections and placeholder records of a type, written as a doc. Every record is pending and marked template. */
export function typedDoc(type: string, o: { title: string; now?: Date }): EditResult {
  if (!isDocType(type)) return { ok: false, errors: [`unknown doc type "${String(type).slice(0, 60)}" (use ${DOC_TYPES.join(", ")})`] };
  const info = DOC_TYPE_INFO[type];
  const base = newDoc({ title: o.title, sections: info.sections, type, ...(o.now ? { now: o.now } : {}) });
  if (!base.ok) return base;
  const res = runBatch(base.source, "new.md", info.ops);
  if (!res.ok) return { ok: false, errors: res.errors };
  let cur = res.source;
  for (const id of res.ids) {
    const m = markTemplate(cur, "new.md", id);
    if (!m.ok) return m;
    cur = m.source;
  }
  return { ok: true, source: cur, id: firstId(info.ops), at: 1 };
}

// ---- the notes intake ----

/** Limits: pasted notes are a paragraph or a page, not a book. Over any of them nothing is written. */
export const INTAKE_LIMITS = { chars: 60_000, records: 150, sections: 30, recordChars: 2_000 } as const;

export type IntakeKind = "problem" | "claim";
export interface IntakeItem { kind: IntakeKind; text: string; /** Title of the heading it sits under, "" before the first. */ heading: string }
export type Intake = { ok: true; items: IntakeItem[]; headings: string[] } | { ok: false; errors: string[] };

const BULLET = /^(?:[-*+]|\d{1,3}[.)])\s+(.*)$/;
const QUOTED = /^["\u201c](.{3,})["\u201d]$/;

/** A list number at the start of a text: 1 to 9 digits (as markdown reads one), then . or ) and white space. Its length, or 0. */
function numberMarker(x: string): number {
  let i = 0;
  while (i < x.length && i < 9 && /[0-9]/.test(x[i] as string)) i++;
  if (i === 0 || (x[i] !== "." && x[i] !== ")")) return 0;
  return i + 1 < x.length && /\s/.test(x[i + 1] as string) ? i + 1 : 0;
}

/**
 * A line with its quote marks, list bullets, list numbers and opening quotation marks taken off, repeatedly until
 * none is left: what the line would start with once filed. Backticks stay, so a `::` in a code span is not a start.
 */
export function core(line: string): string {
  let x = line.trim();
  for (let guard = 0; guard < 60; guard++) {
    const c = x[0];
    const num = numberMarker(x);
    if (num) x = x.slice(num).trimStart();
    else if (c === ">" || c === "-" || c === "*" || c === "+" || c === '"' || c === "\u201c" || c === "'") x = x.slice(1).trimStart();
    else break;
  }
  return x;
}

/** Does this (stripped) line open or close a record block, or start a leaf directive? ::name followed by [, { or the end. Plain "::before pseudo" is text. */
const LEAF = /^::[A-Za-z][\w-]*(?:[[{]|\s*$)/;
export const opensDirective = (x: string): boolean => x.startsWith(":::") || LEAF.test(x);

/** A heading line: 1 to 6 # then a space, the text with closing #s and spaces taken off. No regex, so no backtracking. */
export function headingOf(line: string): string | null {
  let n = 0;
  while (n < line.length && line[n] === "#") n++;
  if (n < 1 || n > 6 || n >= line.length || (line[n] !== " " && line[n] !== "\t")) return null;
  let end = line.length;
  while (end > n && (line[end - 1] === " " || line[end - 1] === "\t")) end--;
  // A closing run of # goes only when a space or tab sits before it ("# Using C#" keeps its #).
  let hash = end;
  while (hash > n && line[hash - 1] === "#") hash--;
  if (hash < end && hash > n && (line[hash - 1] === " " || line[hash - 1] === "\t")) end = hash;
  else if (hash === n) end = n;
  const text = line.slice(n, end).trim();
  return text || null;
}

/**
 * Notes to items by rules: a heading is a section, a bullet is a claim, a quoted line (">" or in quotation marks) is the
 * customer's words, any other paragraph is a claim. Pure. Refuses text over the limits or with a line starting `::`.
 * Line length is capped before any pattern runs on a line.
 */
export function parseNotes(text: unknown): Intake {
  if (typeof text !== "string") return { ok: false, errors: ["notes must be text"] };
  const t = text.replace(/\r\n?/g, "\n").trim();
  if (!t) return { ok: false, errors: ["the notes are empty: nothing to file"] };
  if (t.length > INTAKE_LIMITS.chars) return { ok: false, errors: [`the notes are ${t.length.toLocaleString("en-US")} characters, over the limit of ${INTAKE_LIMITS.chars.toLocaleString("en-US")}: nothing written. Paste the part that matters`] };
  const lines = t.split("\n");
  const fat = lines.findIndex((l) => l.length > INTAKE_LIMITS.recordChars);
  if (fat >= 0) return { ok: false, errors: [`line ${fat + 1} is over ${INTAKE_LIMITS.recordChars.toLocaleString("en-US")} characters: nothing written. Break it into bullets`] };
  const colon = lines.findIndex((l) => opensDirective(core(l)));
  if (colon >= 0) return { ok: false, errors: [`line ${colon + 1} starts with :: once its list or quote marks are taken off, which would open or close a record block: nothing written. Take those colons out, or put them in backticks`] };
  if (lines.some((l) => { const x = core(l); return x.startsWith("```") || x.startsWith("~~~"); })) return { ok: false, errors: ["the notes have a code fence: nothing written. Paste the text without code blocks"] };
  const md = markdownProblem(t, "the notes");
  if (md) return { ok: false, errors: [md.message] };

  const items: IntakeItem[] = [];
  const headings: string[] = [];
  let heading = "";
  let para: string[] = [];
  let quote: string[] = [];
  const flush = (): void => {
    if (para.length) items.push({ kind: "claim", text: para.join(" "), heading });
    if (quote.length) items.push({ kind: "problem", text: quote.join("\n"), heading });
    para = [];
    quote = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    const h = headingOf(line);
    if (h !== null) { flush(); heading = h; if (!headings.includes(heading)) headings.push(heading); continue; }
    if (!line) { flush(); continue; }
    if (line.startsWith(">")) {
      if (para.length) flush();
      const q = line.slice(1).trim();
      if (q) quote.push(q);
      continue;
    }
    const qq = QUOTED.exec(line);
    if (qq) { flush(); items.push({ kind: "problem", text: qq[1] as string, heading }); continue; }
    const b = BULLET.exec(line);
    if (b) { flush(); if (b[1]?.trim()) items.push({ kind: "claim", text: (b[1] as string).trim(), heading }); continue; }
    if (quote.length) flush();
    para.push(line);
  }
  flush();
  if (!items.length) return { ok: false, errors: ["nothing in the notes could be filed (only headings or blank lines)"] };
  const errors: string[] = [];
  const filed = items.filter((i) => i.kind === "claim").length + (items.some((i) => i.kind === "problem") ? 1 : 0);
  if (filed > INTAKE_LIMITS.records) errors.push(`the notes make ${filed} records, over the limit of ${INTAKE_LIMITS.records}: nothing written. Paste less, or in parts`);
  if (headings.length > INTAKE_LIMITS.sections) errors.push(`the notes have ${headings.length} headings, over the limit of ${INTAKE_LIMITS.sections}: nothing written`);
  const long = items.findIndex((i) => i.text.length > INTAKE_LIMITS.recordChars);
  if (long >= 0) errors.push(`one piece of the notes is over ${INTAKE_LIMITS.recordChars.toLocaleString("en-US")} characters (starts "${(items[long] as IntakeItem).text.slice(0, 40)}"): break it into bullets`);
  if (errors.length) return { ok: false, errors };
  return { ok: true, items, headings };
}

const slug = (s: string, taken: Set<string>): string => {
  const base = "n-" + (s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "notes");
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
};
const NOTES_SECTION = "Pasted notes";
const clip = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * File pasted notes into a doc: each heading becomes a new section after the existing ones (ids start n-, so they never
 * meet a template's), notes before any heading go in "Pasted notes". Every record is pending, in source order, written
 * as text in one go and parsed once. The customer's quoted lines are ONE record: the doc's problem when it has none,
 * else a hidden background claim (a doc starts from one problem). Claims carry notes=1: the lint counts them in one
 * line instead of flagging each for missing evidence. All or nothing.
 */
export function addNotes(source: string, file: string, notes: unknown): EditResult {
  const parsed = parseNotes(notes);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const before = parseDoc(source, file);
  if (before.errors.length) return { ok: false, errors: ["fix these first:", ...before.errors.map((e) => e.message)] };
  const secTaken = new Set(before.doc.sections.map((s) => s.id));
  const recTaken = new Set(before.doc.records.map((r) => r.id));
  const hasProblem = before.doc.records.some((r) => r.type === "problem");
  const secOf = new Map<string, string>();
  const secOps: BatchOp[] = [];
  const sectionFor = (heading: string): string => {
    const key = heading || "\u0000";
    let id = secOf.get(key);
    if (!id) {
      id = slug(heading || NOTES_SECTION, secTaken);
      secOf.set(key, id);
      secOps.push(op("add-section", { id, title: clip(heading || NOTES_SECTION, 120) }));
    }
    return id;
  };
  const freeId = (base: string): string => { let id = base; for (let i = 2; recTaken.has(id); i++) id = `${base}-${i}`; recTaken.add(id); return id; };
  const blocks: string[] = [];
  const want: { id: string; type: string; body: string }[] = [];
  const quotes: { text: string; section: string }[] = [];
  let n = 0;
  for (const it of parsed.items) {
    const section = sectionFor(it.heading);
    if (it.kind === "problem") { quotes.push({ text: it.text, section }); continue; }
    let id = `n-${++n}`;
    while (recTaken.has(id)) id = `n-${++n}`;
    recTaken.add(id);
    blocks.push(`:::claim{id=${id} section=${section} audience=po,eng,vis depth=detail status=pending notes=1}\n${it.text}\n:::`);
    want.push({ id, type: "claim", body: it.text });
  }
  if (quotes.length) {
    const section = (quotes[0] as { section: string }).section;
    const joined = quotes.map((q) => q.text).join("\n\n");
    const id = freeId("n-quotes");
    if (!hasProblem) {
      blocks.unshift(`:::problem{id=${id} section=${section} audience=po,eng,vis depth=summary source=other status=pending}\n${joined}\n:::`);
      want.unshift({ id, type: "problem", body: joined });
    } else {
      const body = `Customer words from the pasted notes:\n\n${joined.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n")}`;
      blocks.unshift(`:::claim{id=${id} section=${section} audience=po,eng,vis depth=detail visibility=hidden status=pending notes=1}\n${body}\n:::`);
      want.unshift({ id, type: "claim", body });
    }
  }
  let cur = source;
  if (secOps.length) {
    const res = runBatch(source, file, secOps);
    if (!res.ok) return { ok: false, errors: res.errors };
    cur = res.source;
  }
  const next = `${cur.replace(/\s+$/, "")}\n\n${blocks.join("\n\n")}\n`;
  if (next.length > LIMITS.docChars) return { ok: false, errors: ["the notes would make the doc too large, nothing written"] };
  const back = parseDoc(next, file);
  if (back.errors.length) return { ok: false, errors: ["the notes would leave the doc with errors, nothing written:", ...back.errors.map((e) => e.message)] };
  const recs = back.doc.records;
  const old = before.doc.records;
  const added = recs.slice(old.length);
  const intact = old.every((r, i) => recs[i]?.id === r.id && recs[i]?.status === r.status);
  const ids = want.map((w) => w.id).sort().join();
  const sameShape = added.length === want.length && added.map((r) => r.id).sort().join() === ids
    && want.every((w) => { const r = added.find((x) => x.id === w.id); return !!r && r.type === w.type && (w.type === "problem" ? r.problem?.quote === w.body && Object.keys(r.extra ?? {}).length === 0 : r.body.trim() === w.body.trim()); });
  if (!intact || !sameShape || added.some((r) => r.status !== "pending")) return { ok: false, errors: ["the text would not stay inside its records (check for stray ::: or code fences), nothing written"] };
  return { ok: true, source: next, id: (want[0] as { id: string }).id, at: 1 };
}

/** The one instruction to hand to Claude for a doc of a type. */
export function handToClaude(type: DocType | undefined, file: string): string {
  const t = type ? DOC_TYPE_INFO[type] : undefined;
  return `Open ${file}${t ? ` (a ${t.name.toLowerCase()}: ${t.question})` : ""}. Replace the template placeholders and file the pasted notes with real content. Write only pending records, never approve, and give every claim evidence or a src. If you do not have the ${CMD} tools (list_docs, read_doc, add_record), the person starts them with: ${CMD} mcp <the folder that holds ${file}>.`;
}
