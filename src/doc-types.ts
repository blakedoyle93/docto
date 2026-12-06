// Doc types and the notes intake (product journey spec section 1). A type is a skeleton of typed records with the
// sections in reading order and placeholder prompts, every record pending and marked template. The intake files pasted
// notes into pending records by rules alone: no AI, no tokens. Both go through the edit ops (runOp), so the `:::` guard,
// the URL policy and the parse-before-write rule hold here as everywhere else.
import { markTemplate, newDoc, type EditResult } from "./edit.js";
import { runBatch, type BatchOp } from "./guide.js";
import { LIMITS, markdownProblem } from "./limits.js";
import { parseDoc } from "./parse.js";

export const DOC_TYPES = ["technical", "data-report", "research-brief"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export interface DocTypeInfo {
  id: DocType; name: string; question: string;
  /** What a reader sees first: the lens and depth a role link opens on (#lens=..&depth=..). */
  lens: "po" | "eng"; depth: "summary" | "detail";
  sections: string[];
  ops: BatchOp[];
}

const op = (o: string, args: Record<string, string>): BatchOp => ({ op: o, args });
const firstId = (ops: BatchOp[]): string => String(ops[0]?.args.id ?? "");
const REPLACE = "Replace this";

export const DOC_TYPE_INFO: Record<DocType, DocTypeInfo> = {
  technical: {
    id: "technical", name: "Technical doc", question: "How does it work and what do we change?", lens: "eng", depth: "detail",
    sections: ["problem:Problem", "how:How it works", "options:Options", "decide:Decide", "risks:Risks"],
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
};

export const isDocType = (t: unknown): t is DocType => typeof t === "string" && (DOC_TYPES as readonly string[]).includes(t);

/** The picker's text: one line per type. */
export const typeMenu = (): string => DOC_TYPES.map((t, i) => `${i + 1}. ${t}: ${DOC_TYPE_INFO[t].name}. ${DOC_TYPE_INFO[t].question}`).join("\n");

/** The sections and placeholder records of a type, written as a doc. Every record is pending and marked template. */
export function typedDoc(type: string, o: { title: string; now?: Date }): EditResult {
  if (!isDocType(type)) return { ok: false, errors: [`unknown doc type "${String(type).slice(0, 60)}" (use ${DOC_TYPES.join(", ")})`] };
  const info = DOC_TYPE_INFO[type];
  const base = newDoc({ title: o.title, sections: info.sections, ...(o.now ? { now: o.now } : {}) });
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

const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
const BULLET = /^\s*(?:[-*+]|\d{1,3}[.)])\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const QUOTED = /^\s*["“](.{3,})["”]\s*$/;

/**
 * Notes to items by rules: a heading is a section, a bullet is a claim, a quoted line (">" or in quotation marks) is the
 * customer's words, any other paragraph is a claim. Pure. Refuses text over the limits or with a line starting `::`.
 */
export function parseNotes(text: unknown): Intake {
  if (typeof text !== "string") return { ok: false, errors: ["notes must be text"] };
  const t = text.replace(/\r\n?/g, "\n").trim();
  if (!t) return { ok: false, errors: ["the notes are empty: nothing to file"] };
  if (t.length > INTAKE_LIMITS.chars) return { ok: false, errors: [`the notes are ${t.length.toLocaleString("en-US")} characters, over the limit of ${INTAKE_LIMITS.chars.toLocaleString("en-US")}: nothing written. Paste the part that matters`] };
  const lines = t.split("\n");
  const colon = lines.findIndex((l) => /^\s*::/.test(l));
  if (colon >= 0) return { ok: false, errors: [`line ${colon + 1} starts with ::, which would open or close a record block: nothing written. Take those colons out`] };
  if (/^\s*(```|~~~)/m.test(t)) return { ok: false, errors: ["the notes have a code fence: nothing written. Paste the text without code blocks"] };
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
    const h = HEADING.exec(raw);
    const b = BULLET.exec(raw);
    const q = QUOTE.exec(raw);
    const qq = QUOTED.exec(line);
    if (h) { flush(); heading = (h[1] as string).trim(); if (!headings.includes(heading)) headings.push(heading); }
    else if (!line) flush();
    else if (q) { if (para.length) flush(); if (q[1]?.trim()) quote.push((q[1] as string).trim()); }
    else if (qq) { flush(); items.push({ kind: "problem", text: qq[1] as string, heading }); }
    else if (b) { flush(); if (b[1]?.trim()) items.push({ kind: "claim", text: (b[1] as string).trim(), heading }); }
    else { if (quote.length) flush(); para.push(line); }
  }
  flush();
  if (!items.length) return { ok: false, errors: ["nothing in the notes could be filed (only headings or blank lines)"] };
  const errors: string[] = [];
  if (items.length > INTAKE_LIMITS.records) errors.push(`the notes make ${items.length} records, over the limit of ${INTAKE_LIMITS.records}: nothing written. Paste less, or in parts`);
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
 * meet a template's), notes before any heading go in "Pasted notes". Every record is pending. All or nothing.
 */
export function addNotes(source: string, file: string, notes: unknown): EditResult {
  const parsed = parseNotes(notes);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const taken = new Set(parseDoc(source, file).doc.sections.map((s) => s.id));
  const recTaken = new Set(parseDoc(source, file).doc.records.map((r) => r.id));
  const secOf = new Map<string, string>();
  const ops: BatchOp[] = [];
  const sectionFor = (heading: string): string => {
    const key = heading || "\u0000";
    let id = secOf.get(key);
    if (!id) {
      id = slug(heading || NOTES_SECTION, taken);
      secOf.set(key, id);
      ops.push(op("add-section", { id, title: clip(heading || NOTES_SECTION, 120) }));
    }
    return id;
  };
  let n = 0;
  for (const it of parsed.items) {
    const section = sectionFor(it.heading);
    let id = `n-${++n}`;
    while (recTaken.has(id)) id = `n-${++n}`;
    recTaken.add(id);
    ops.push(it.kind === "problem"
      ? op("add-problem", { section, id, source: "other", text: it.text, raw: "1" })
      : op("add-claim", { section, id, text: it.text, raw: "1" }));
  }
  const res = runBatch(source, file, ops);
  if (!res.ok) return { ok: false, errors: res.errors };
  const back = parseDoc(res.source, file);
  if (back.errors.length) return { ok: false, errors: ["the notes would leave the doc with errors, nothing written:", ...back.errors.map((e) => e.message)] };
  if (back.doc.records.some((r) => r.status !== "pending") || res.source.length > LIMITS.docChars) return { ok: false, errors: ["the notes would not stay pending or are too large, nothing written"] };
  return { ok: true, source: res.source, id: "n-1", at: 1 };
}

/** The one instruction to hand to Claude for a doc of a type. */
export function handToClaude(type: DocType | undefined, file: string): string {
  const t = type ? DOC_TYPE_INFO[type] : undefined;
  return `Open ${file}${t ? ` (a ${t.name.toLowerCase()}: ${t.question})` : ""}. Replace the template placeholders and file the pasted notes with real content. Write only pending records, never approve, and give every claim evidence or a src.`;
}
