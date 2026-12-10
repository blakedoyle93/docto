// `docto import`: an existing document (Markdown, or a Notion-style export folder) as a Doctopus doc. Rules only: no
// network, no AI, no tokens. This file is the pure half (text in, doc text and a report out); import-fs.ts reads and
// writes the disk. Every record comes in pending. Nothing is dropped without the report saying so.
// Parsing is by single passes over lines and characters. The only patterns run on user text are anchored and bounded
// (a line is cut to INTAKE_LIMITS.recordChars before anything reads it), so the time is linear in the input.
import { INTAKE_LIMITS, core, headingOf, opensDirective } from "./doc-types.js";
import { newDoc } from "./edit.js";
import { LIMITS, markdownProblem } from "./limits.js";
import { parseDoc } from "./parse.js";
import { parseOptions, parseProblem } from "./intake.js";
import { safeUrl } from "./url-policy.js";
import { CMD } from "./brand.js";

export const IMPORT_LIMITS = {
  /** Characters of Markdown in all, over every page. */
  chars: 1_000_000,
  files: 60,
  sections: 200,
  records: 1_500,
  /** Longer pieces are split at a space, and the report says how many. */
  recordChars: INTAKE_LIMITS.recordChars,
  /** Rows of a csv or table kept as a table; the rest are named in the report, not written. */
  csvRows: 500,
  csvCols: 40,
  figures: 12,
  /** A chart record holds 50 rows (parse.ts). */
  chartRows: 50,
} as const;

export const SOURCE_ID = "import-source";
const n = (x: number) => x.toLocaleString("en-US");
const IMG = "\u0001";

export interface ImportPage { rel: string; text: string }
export interface ImageFound { /** Where the copy will sit, relative to the doc (assets/<hash>.png). */ src: string }
export interface ImportInput {
  /** Pages in reading order; the first is the main one. */
  pages: ImportPage[];
  csvs: ImportPage[];
  /** The path to record as the doc's source, as the person gave it. */
  source: string;
  title?: string;
  now?: Date;
  /** Finds the image a page names (a path in the page, from the page's own rel path). A reason string when it cannot be used. */
  image?: (ref: string, fromRel: string) => ImageFound | string;
}
export interface ImportReport {
  counts: Record<string, number>;
  /** Plain lines: what mapped with a note, what did not. */
  notes: string[];
}
export type ImportResult = { ok: true; source: string; title: string; report: ImportReport; records: number; sections: number } | { ok: false; errors: string[] };

/** Words for a file name: no extension, no Notion id (a space and 32 hex digits) after it. */
export function cleanName(name: string): string {
  const base = (name.split("/").pop() ?? name).replace(/\.(md|markdown|mdx|csv)$/i, "");
  const i = base.lastIndexOf(" ");
  return (notionId(name) ? base.slice(0, i) : base).trim() || "Untitled";
}
/** True when a file name ends in a Notion page id (a space and 32 hex digits): the export came from Notion. */
export function notionId(name: string): boolean {
  const base = (name.split("/").pop() ?? name).replace(/\.(md|markdown|mdx|csv)$/i, "");
  const i = base.lastIndexOf(" ");
  const tail = i >= 0 ? base.slice(i + 1) : "";
  return tail.length === 32 && [...tail].every((c) => (c >= "0" && c <= "9") || (c >= "a" && c <= "f") || (c >= "A" && c <= "F"));
}

const clip = (s: string, k: number): string => (s.length > k ? `${s.slice(0, k - 1)}…` : s);
const oneLine = (s: string): string => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim();
/** Text for a quoted attribute value: no quote, brace, angle bracket or backslash, one line. */
const attrText = (s: string, k: number): string => clip(oneLine(s).replace(/["{}<>\\]/g, "'"), k);

/** Cut a long piece at spaces so each part is at most `max`. Linear: each cut looks back at most `max` characters. */
export function chunkText(s: string, max: number): string[] {
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max / 2) cut = max;
    else cut += 1;
    const hi = rest.charCodeAt(cut - 1);
    if (hi >= 0xd800 && hi <= 0xdbff) cut -= 1;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

// ---- csv ----

/** Rows of a csv text: quoted fields may hold commas, quotes ("") and line breaks. One pass. */
export function parseCsv(text: string): string[][] {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const first = t.slice(0, t.indexOf("\n") < 0 ? t.length : t.indexOf("\n"));
  const count = (c: string) => { let k = 0; let q = false; for (const ch of first) { if (ch === '"') q = !q; else if (!q && ch === c) k++; } return k; };
  const delim = [",", ";", "\t"].reduce((best, c) => (count(c) > count(best) ? c : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i] as string;
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { if (row.length <= 2 * IMPORT_LIMITS.csvCols) row.push(cur); cur = ""; } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      if (row.length <= 2 * IMPORT_LIMITS.csvCols) row.push(cur);
      cur = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      if (rows.length > IMPORT_LIMITS.csvRows + 2_000) break;
    } else cur += c;
  }
  if (cur !== "" || row.length) { if (row.length <= 2 * IMPORT_LIMITS.csvCols) row.push(cur); if (row.length > 1 || row[0] !== "") rows.push(row); }
  return rows;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const digits = (s: string): boolean => s.length > 0 && [...s].every((c) => c >= "0" && c <= "9");
/** 2026-12-07 (with an optional time), or "December 7, 2026" as Notion writes a date. */
export function isDateCell(raw: string): boolean {
  const s = raw.trim();
  if (s.length >= 10 && digits(s.slice(0, 4)) && s[4] === "-" && digits(s.slice(5, 7)) && s[7] === "-" && digits(s.slice(8, 10)) && (s.length === 10 || s[10] === "T" || s[10] === " ")) {
    const m = Number(s.slice(5, 7)); const d = Number(s.slice(8, 10));
    return m >= 1 && m <= 12 && d >= 1 && d <= 31;
  }
  const sp = s.indexOf(" ");
  if (sp < 3 || s.length > 20) return false;
  if (!MONTHS.includes(s.slice(0, 3).toLowerCase())) return false;
  const rest = s.slice(sp + 1);
  const comma = rest.indexOf(",");
  return comma > 0 && digits(rest.slice(0, comma)) && rest.slice(0, comma).length <= 2 && digits(rest.slice(comma + 1).trim()) && rest.slice(comma + 1).trim().length === 4;
}
/** A number as people write one in a sheet: $1,200.50 or 12% or -3. NaN when it is not. */
export function numberCell(raw: string): number {
  let s = raw.trim();
  if (!s || s.length > 30) return NaN;
  if (s[0] === "$" || s[0] === "\u00a3" || s[0] === "\u20ac") s = s.slice(1);
  if (s.endsWith("%")) s = s.slice(0, -1);
  s = s.split(",").join("").trim();
  if (!s || ![...s].every((c) => (c >= "0" && c <= "9") || c === "." || c === "-" || c === "+" || c === "e" || c === "E")) return NaN;
  const v = Number(s);
  return Number.isFinite(v) ? v : NaN;
}

export type CsvPlan =
  | { kind: "chart"; x: string; y: string; unit: string; line: boolean; csv: string; rows: number; notes: string[] }
  | { kind: "table"; head: string[]; rows: string[][]; cut: number; notes: string[] };

const plainCol = (s: string, fallback: string): string => attrText(s.split("`").join("'").replace(/,/g, " "), 40) || fallback;
const csvField = (s: string): string => (s.includes(",") || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s);

/** A csv as a chart when a column of dates or labels and a column of numbers fit, else as a table. Says why not, naming column and row. */
export function planCsv(name: string, all: string[][]): CsvPlan {
  const notes: string[] = [];
  // Cut to the column cap first, so nothing below works on columns x rows of a hostile header.
  if ((all[0]?.length ?? 0) > IMPORT_LIMITS.csvCols) notes.push(`${name}: more than ${IMPORT_LIMITS.csvCols} columns, only the first ${IMPORT_LIMITS.csvCols} kept`);
  const head = (all[0] ?? []).slice(0, IMPORT_LIMITS.csvCols).map((h, i) => oneLine(h) || `Column ${i + 1}`);
  const body = all.slice(1).map((r) => (r.length > IMPORT_LIMITS.csvCols ? r.slice(0, IMPORT_LIMITS.csvCols) : r));
  const asTable = (): CsvPlan => ({ kind: "table", head: head.slice(0, IMPORT_LIMITS.csvCols), rows: body.slice(0, IMPORT_LIMITS.csvRows).map((r) => r.slice(0, IMPORT_LIMITS.csvCols)), cut: Math.max(0, body.length - IMPORT_LIMITS.csvRows), notes });
  if (head.length < 2 || body.length === 0) { notes.push(`${name}: ${body.length === 0 ? "no data rows" : "one column"}, kept as a table`); return asTable(); }
  const cols = head.length;
  let yi = -1;
  let failed = "";
  const dateAt = new Set<number>();
  for (let c = 0; c < cols; c++) {
    const cells = body.map((r) => (r[c] ?? "").trim());
    const filled = cells.filter((x) => x !== "");
    if (filled.length && filled.every(isDateCell)) { dateAt.add(c); continue; }
    if (filled.length && isDateCell(filled[0] as string)) {
      const bad = cells.findIndex((x) => x !== "" && !isDateCell(x));
      notes.push(`${name}: column "${head[c]}" row ${bad + 1} ("${clip(cells[bad] as string, 30)}") is not a date, so the column is read as labels`);
      continue;
    }
    if (yi >= 0) continue;
    const firstNum = cells.findIndex((x) => x !== "");
    if (firstNum < 0 || Number.isNaN(numberCell(cells[firstNum] as string))) continue;
    const bad = cells.findIndex((x) => x === "" || Number.isNaN(numberCell(x)));
    if (bad < 0) yi = c;
    else if (!failed) failed = `column "${head[c]}" row ${bad + 1} ("${clip(cells[bad] as string, 30)}") is not a number`;
  }
  if (yi < 0) {
    notes.push(failed ? `${name}: no chart, ${failed}; kept as a table` : `${name}: no date or number column, kept as a table`);
    return asTable();
  }
  if (body.length > IMPORT_LIMITS.chartRows) {
    notes.push(`${name}: ${n(body.length)} rows is over the chart limit of ${IMPORT_LIMITS.chartRows}; kept as a table`);
    return asTable();
  }
  const xi = [...dateAt][0] ?? head.findIndex((_, c) => c !== yi);
  const xName = plainCol(head[xi] as string, "label");
  let yName = plainCol(head[yi] as string, "value");
  if (yName === xName) yName = `${yName} (value)`;
  const label = (r: string[]) => attrText((r[xi] ?? "").split("`").join("'"), 60) || "(blank)";
  const lines = [`${csvField(xName)},${csvField(yName)}`, ...body.map((r) => `${csvField(label(r))},${numberCell(r[yi] as string)}`)];
  const sample = (body[0]?.[yi] ?? "").trim();
  const unit = sample.startsWith("$") ? "USD" : sample.endsWith("%") ? "%" : clip(yName, 20);
  return { kind: "chart", x: xName, y: yName, unit, line: dateAt.has(xi), csv: lines.join("\n"), rows: body.length, notes };
}

// ---- tables ----

/** The cells of a table row: split at | unless written \|, outer pipes dropped. */
export function rowCells(line: string): string[] {
  const t = line.trim();
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i] as string;
    if (c === "\\" && t[i + 1] === "|") { cur += "|"; i++; } else if (c === "|") { cells.push(cur.trim()); cur = ""; } else cur += c;
  }
  cells.push(cur.trim());
  if (t.startsWith("|")) cells.shift();
  if (t.endsWith("|") && !t.endsWith("\\|") && cells.length) cells.pop();
  return cells;
}
function isDelimRow(line: string): boolean {
  if (!line.includes("-")) return false;
  const cells = rowCells(line);
  return cells.length > 0 && cells.every((c) => { const x = c.replace(/^:/, "").replace(/:$/, ""); return x.length > 0 && [...x].every((ch) => ch === "-"); });
}
const KEYS = ["A", "B", "C", "D"];

// ---- the converter ----

interface Line {
  t: string; /** 1-based line in its page. */ n: number; /** Part of a fenced code block. */ code?: boolean; open?: boolean; close?: boolean; /** Indent of the line that opened the fence. */ ind?: number;
  /** A Notion callout (`<aside>`) or toggle (`<details>`) opening or closing on this line. */ mark?: "aside-open" | "aside-close" | "fold-open" | "fold-close";
  /** The toggle's own line (`<summary>`). */ head?: boolean;
  /** Embeds dropped from this line, in words ("video demo.mp4"): each leaves a "Not brought in" line where it stood. */ emb?: string[];
}
interface Rec { id: string; type: "note" | "claim" | "problem" | "options" | "figure" | "chart" | "action"; section: string; attrs: string; body: string; want: (r: import("./records.js").DocRecord) => boolean; at: string; /** The directive label (`:::note[label]`): a collapsed record's row. */ label?: string }
interface Pic { alt: string; dest: string; at: string }

const DROP_TAGS = new Set(["script", "style", "iframe", "embed", "object", "video", "audio", "source", "svg", "canvas", "form", "input", "button", "select", "textarea", "noscript"]);

/** Words that state something a reader may want a source for. A paragraph with none of them, and no digit, link or code, is plain writing. */
const CLAIM_WORDS = new Set(["because", "therefore", "causes", "caused", "causing", "must", "never", "always", "fails", "failed", "failing", "found", "shows", "showed", "measured", "percent", "than", "increase", "increased", "decrease", "decreased", "most", "least", "every", "none", "cannot", "only", "proves", "proved", "means"]);

/**
 * True when a paragraph reads as a claim: it holds a digit, a link, inline code or a word that asserts something.
 * One pass over at most the first 5,000 characters (a longer paragraph is split into pieces before this runs), no pattern that backtracks.
 */
export function claimLike(text: string): boolean {
  const t = text.length > 5000 ? text.slice(0, 5000) : text;
  if (t.includes("`") || t.includes("](") || t.includes("://") || t.includes("%")) return true;
  let word = "";
  const hit = (): boolean => word !== "" && CLAIM_WORDS.has(word);
  for (const ch of t) {
    if (ch >= "0" && ch <= "9") return true;
    const lower = ch.toLowerCase();
    if ((lower >= "a" && lower <= "z") || ch === "'") { if (word.length < 20) word += lower; continue; }
    if (hit()) return true;
    word = "";
  }
  return hit();
}

/** Notion writes a page's properties as "Key: value" lines under the title. Only these keys are read as properties. */
const PROPERTY_KEYS = new Set(["created", "created time", "date created", "created by", "last edited", "last edited time", "last edited by", "status", "tags", "owner", "assignee", "date"]);
/** A property line: [key as written, value], or null. Scans for the first ": " only. */
export function propertyOf(line: string): [string, string] | null {
  const t = line.trim();
  const k = t.indexOf(": ");
  if (k < 1 || k > 20) return null;
  const key = t.slice(0, k);
  return PROPERTY_KEYS.has(key.toLowerCase()) && t.slice(k + 2).trim() ? [key, t.slice(k + 2).trim()] : null;
}
/** "December 1, 2026" (with an optional time after it, as Notion writes Created time) or 2026-12-01, as YYYY-MM-DD; null when it is neither. */
export function dayOf(raw: string): string | null {
  const s = raw.trim();
  if (isDateCell(s.slice(0, 10)) && digits(s.slice(0, 4))) return s.slice(0, 10);
  const comma = s.indexOf(",");
  if (comma < 0) return null;
  const head = s.slice(0, comma + 6).trim();
  if (!isDateCell(head)) return null;
  const sp = head.indexOf(" ");
  const m = MONTHS.indexOf(head.slice(0, 3).toLowerCase()) + 1;
  const d = Number(head.slice(sp + 1, head.indexOf(",")));
  const y = head.slice(head.indexOf(",") + 1).trim();
  const day = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const back = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(back.getTime()) || back.toISOString().slice(0, 10) !== day ? null : day;
}
/** A Notion status word as the doc's own status (DOC_STATUSES). Anything not done, decided, built or archived is still being worked out. */
export function statusOf(raw: string): "researching" | "decided" | "built" | "shipped" | "archived" {
  const s = raw.trim().toLowerCase();
  if (["done", "complete", "completed", "shipped", "launched", "released", "live"].includes(s)) return "shipped";
  if (["decided", "approved", "accepted"].includes(s)) return "decided";
  if (s === "built") return "built";
  if (s === "archived") return "archived";
  return "researching";
}
/** A Notion to-do item's text after "[ ] " or "[x] ", and whether it is ticked; null when the item is not one. */
export function taskOf(item: string): { done: boolean; text: string } | null {
  if (item[0] !== "[" || item[2] !== "]" || (item[3] !== " " && item[3] !== "\t")) return null;
  const c = item[1];
  if (c !== " " && c !== "x" && c !== "X") return null;
  const text = item.slice(4).trim();
  return text ? { done: c !== " ", text } : null;
}

export function importDocs(inp: ImportInput): ImportResult {
  const L = IMPORT_LIMITS;
  const counts: Record<string, number> = {};
  const bump = (k: string, by = 1) => { counts[k] = (counts[k] ?? 0) + by; };
  const notes: string[] = [];
  const noted = new Map<string, number>();
  /** A note that repeats is written once with a count. */
  // The text is written at the end, so it reads the page it was noted on, not the last page converted.
  const note = (key: string, text: (c: number) => string) => { const c = (noted.get(key) ?? 0) + 1; noted.set(key, c); if (c === 1) notes.push(key); const pg = page; notesText.set(key, (k) => { const was = page; page = pg; try { return text(k); } finally { page = was; } }); };
  const notesText = new Map<string, (c: number) => string>();
  const tagCounts = new Map<string, number>();
  const sections: { id: string; title: string }[] = [];
  const recs: Rec[] = [];
  const pics: Pic[] = [];
  const figures = new Map<string, string>();
  let cur: { id: string } | null = null;
  let implicit = "";
  let docTitle = inp.title?.trim() ?? "";
  let titleFromH1 = false;
  let hasProblem = false;
  let overflow: string | null = null;
  let page = "";
  let firstPage = true;
  /** Toggles the current line sits inside: a record made there is written visibility=collapsed, so the author's fold holds it. */
  let foldOn = 0;
  /** Properties read from under the title: they go to the doc's meta row (created:, status:), the rest are named in the report. */
  let createdDay: string | null = null;
  let docStatus: ReturnType<typeof statusOf> | null = null;
  const props: string[] = [];
  /** True from a first page's h1 title until its first block: only there are "Key: value" lines read as properties. */
  let propsOpen = false;
  let embedsSeen: string[] = [];

  const total = inp.pages.reduce((a, p) => a + p.text.length, 0) + inp.csvs.reduce((a, p) => a + p.text.length, 0);
  if (total > L.chars) return { ok: false, errors: [`the input is ${n(total)} characters, over the limit of ${n(L.chars)}: nothing written. Import fewer pages, or a part of the folder`] };
  if (!inp.pages.length && !inp.csvs.length) return { ok: false, errors: ["nothing to import: no Markdown page and no csv file"] };

  const newSection = (title: string): { id: string } => {
    if (sections.length >= L.sections) { overflow ??= `more than ${L.sections} sections`; return cur ?? { id: "sec-1" }; }
    const s = { id: `sec-${sections.length + 1}`, title: clip(oneLine(title) || "Untitled section", 120) };
    sections.push(s);
    bump("sections");
    return s;
  };
  const section = (): string => (cur ??= newSection(implicit)).id;
  const add = (r: Omit<Rec, "id" | "section">): void => {
    if (recs.length >= L.records) { overflow ??= `more than ${n(L.records)} records`; return; }
    recs.push({ ...r, attrs: foldOn > 0 ? `${r.attrs} visibility=collapsed` : r.attrs, id: `i-${recs.length + 1}`, section: section() });
  };
  /** Lines of a claim that would open or close a record (a :: start, a code fence in a quote or list) made text. Claims only: never code, titles or attributes. */
  const guard = (text: string, at: string): string => {
    if (!text.includes("::") && !text.includes("```") && !text.includes("~~~")) return text;
    let hit = 0;
    const out = text.split("\n").map((line) => {
      const c = core(line);
      if (opensDirective(c)) { const k = line.indexOf("::"); hit++; return `${line.slice(0, k)}&#58;${line.slice(k + 1)}`; }
      if (c.startsWith("```") || c.startsWith("~~~")) { hit++; const k = Math.min(...["```", "~~~"].map((m) => { const x = line.indexOf(m); return x < 0 ? 1e9 : x; })); return `${line.slice(0, k)}\\${line.slice(k)}`; }
      return line;
    });
    if (hit) note(`colon:${page}`, (c) => `${page}: ${c} block${c === 1 ? "" : "s"} with a line starting with :: (or a code fence inside a quote or list) made plain text, so it cannot open or close a record (first near ${at})`);
    return out.join("\n");
  };
  const claim = (text: string, at: string, depth = "detail", extra = "", plain = false): void => {
    const t = text.trim();
    if (!t) return;
    const parts = chunkText(t, L.recordChars);
    if (parts.length > 1) note(`long:${page}`, (c) => `${page}: ${c} piece${c === 1 ? "" : "s"} over ${n(L.recordChars)} characters split at a space (each piece a note or a claim)`);
    for (const part of parts) {
      const p = guard(part, at);
      // A plain paragraph (no number, link, code, or word that asserts something) is writing, not a claim: a note has no evidence to chase.
      if (plain && !claimLike(p)) { add({ type: "note", attrs: `depth=${depth} notes=1`, body: p, want: (r) => r.type === "note" && r.body.trim() === p && r.tone === undefined && r.extra.notes === "1", at }); bump("notes"); continue; }
      add({ type: "claim", attrs: `depth=${depth} notes=1${extra}`, body: p, want: (r) => r.type === "claim" && r.body.trim() === p, at }); bump("claims");
    }
  };
  /** A note the import writes whatever its words: a callout (tone=info), a toggle's own line, or what was not brought in. */
  const noteRec = (text: string, at: string, key: string, tone?: "info"): void => {
    for (const part of chunkText(text.trim(), L.recordChars)) {
      const p = guard(part, at);
      if (!p.trim()) continue;
      add({ type: "note", attrs: `depth=detail${tone ? ` tone=${tone}` : ""} notes=1`, body: p, want: (r) => r.type === "note" && r.body.trim() === p.trim() && r.tone === tone, at });
      bump(key);
    }
  };
  /** One line where something stood that the doc could not take: what it was, why, and the way out. */
  const notBrought = (what: string, why: string, at: string, image: boolean): void => {
    // Twenty lines say it; more would be a page of them. The rest are counted in the report.
    if ((counts["not brought in"] ?? 0) >= 20) { note("nbi-more", (c) => `${c} more images or embeds not brought in with no line on the page (20 lines is the most an import writes)`); return; }
    noteRec(`Not brought in: ${what} (${why}). ${image ? "Paste it here to add it." : "Open the original for it."}`, at, "not brought in");
  };
  const codeClaim = (lines: string[], at: string): void => {
    let max = 3;
    for (const l of lines) { let run = 0; for (const ch of l) { run = ch === "`" ? run + 1 : 0; if (run >= max) max = run + 1; } }
    const fence = "`".repeat(max);
    let chunk: string[] = [];
    let size = 0;
    const flush = () => {
      if (!chunk.length) return;
      const body = [fence, ...chunk, fence].join("\n");
      add({ type: "claim", attrs: "depth=detail notes=1", body, want: (r) => r.type === "claim" && r.body.trim() === body, at });
      bump("code blocks");
      chunk = []; size = 0;
    };
    for (const l of lines) { if (size + l.length + 1 > L.recordChars && chunk.length) { flush(); note(`codesplit:${page}`, (c) => `${page}: ${c} code block${c === 1 ? "" : "s"} over ${n(L.recordChars)} characters split into several claims`); } chunk.push(l); size += l.length + 1; }
    flush();
  };

  // --- inline: html tags, images, links ---
  const countTag = (name: string) => { if (tagCounts.size < 40 || tagCounts.has(name)) tagCounts.set(name, (tagCounts.get(name) ?? 0) + 1); };
  const tagAt = (s: string, i: number): { end: number; name: string; closing: boolean; keep: boolean } | null => {
    const c = s[i + 1];
    if (c === undefined || !(/[A-Za-z/!]/.test(c))) return null;
    const gt = s.indexOf(">", i + 1);
    if (gt < 0 || gt - i > 300) return null;
    const inner = s.slice(i + 1, gt);
    const low = inner.slice(0, 8).toLowerCase();
    if (low.startsWith("http://") || low.startsWith("https:/") || low.startsWith("mailto:")) return { end: gt + 1, name: "", closing: false, keep: true };
    const closing = inner[0] === "/";
    let j = closing ? 1 : 0;
    let name = "";
    while (j < inner.length && /[A-Za-z0-9-]/.test(inner[j] as string)) name += inner[j++];
    return { end: gt + 1, name: name.toLowerCase(), closing, keep: false };
  };
  /** `[text](dest "title")` starting at the [ at i: its parts and where it ends, or null. Every scan is bounded. */
  const bracket = (s: string, i: number): { text: string; dest: string; end: number } | null => {
    let depth = 0;
    let j = i;
    const stop = Math.min(s.length, i + 400);
    for (; j < stop; j++) {
      const c = s[j];
      if (c === "\\") { j++; continue; }
      if (c === "[") depth++;
      else if (c === "]" && --depth === 0) break;
    }
    if (j >= stop || s[j] !== "]" || s[j + 1] !== "(") return null;
    let k = j + 2;
    while (s[k] === " ") k++;
    let dest = "";
    if (s[k] === "<") {
      const gt = s.indexOf(">", k);
      if (gt < 0 || gt - k > 2100) return null;
      dest = s.slice(k + 1, gt); k = gt + 1;
    } else {
      let d = 0;
      const lim = Math.min(s.length, k + 2200);
      for (; k < lim; k++) {
        const c = s[k] as string;
        if (c === " " || c === "\t") break;
        if (c === "(") d++;
        else if (c === ")") { if (d === 0) break; d--; }
        dest += c;
      }
    }
    while (s[k] === " ") k++;
    if (s[k] === '"' || s[k] === "'") { const close = s.indexOf(s[k] as string, k + 1); if (close < 0 || close - k > 400) return null; k = close + 1; while (s[k] === " ") k++; }
    if (s[k] !== ")") return null;
    return { text: s.slice(i + 1, j), dest, end: k + 1 };
  };
  const inline = (s: string, at: string, depth = 0): string => {
    if (!s.includes("[") && !s.includes("<")) return s;
    let out = "";
    let i = 0;
    while (i < s.length) {
      const c = s[i] as string;
      if ((c === "!" && s[i + 1] === "[") || c === "[") {
        const img = c === "!";
        const b = bracket(s, img ? i + 1 : i);
        if (b && depth < 6) {
          i = b.end;
          if (img) { pics.push({ alt: b.text, dest: b.dest, at }); out += IMG + (pics.length - 1) + IMG; continue; }
          const text = inline(b.text, at, depth + 1);
          const href = safeUrl(b.dest);
          if (href !== null) { out += `[${text.trim() || href}](${href.includes("(") || href.includes(")") ? `<${href}>` : href})`; bump("links kept"); continue; }
          bump("links to pages or files");
          out += text;
          continue;
        }
      }
      if (c === "<") {
        const t = tagAt(s, i);
        if (t) {
          const start = i;
          i = t.end;
          if (t.keep) { out += s.slice(start, i); }
          else { countTag(t.name || "comment"); if (DROP_TAGS.has(t.name) && !t.closing && t.name !== "source") embedsSeen.push(embedWords(s.slice(start, i), t.name)); if (t.name === "details" && !t.closing) bump("toggles"); if (t.name === "aside" && !t.closing) bump("callouts"); if (t.name === "br" || t.name === "summary" || t.name === "details" || t.name === "aside" || t.name === "p" || t.name === "div") out += " "; }
          continue;
        }
      }
      out += c; i++;
    }
    return out;
  };

  /** An embed in words for the page: `video "demo.mp4"`, `embed from example.com/embed`. Bounded scans of one tag. */
  const embedWords = (tag: string, name: string): string => {
    const at = tag.toLowerCase().indexOf("src=");
    let src = at >= 0 ? tag.slice(at + 4, at + 200) : "";
    if (src[0] === '"' || src[0] === "'") { const q = src[0]; src = src.slice(1); const e = src.indexOf(q); src = e >= 0 ? src.slice(0, e) : src; } else src = src.split(/[ >]/)[0] ?? "";
    src = attrText(src.replace(/^https?:\/\//i, ""), 60);
    const kind = name === "video" || name === "audio" ? name : "embed";
    return src ? (kind === "embed" ? `embed from ${src}` : `${kind} "${src}"`) : kind;
  };
  /** Text of a piece with image markers resolved: the alt text stays in the text, a figure follows when the file could be used. */
  const settle = (text: string): { text: string; figs: Pic[] } => {
    if (!text.includes(IMG)) return { text, figs: [] };
    const figs: Pic[] = [];
    let out = "";
    const parts = text.split(IMG);
    for (let k = 0; k < parts.length; k++) {
      if (k % 2 === 0) { out += parts[k]; continue; }
      const p = pics[Number(parts[k])];
      if (!p) continue;
      figs.push(p);
      out += oneLine(p.alt) || "image";
    }
    return { text: out, figs };
  };
  /** True when the image became a figure, else why not, in words for the page. */
  const figure = (p: Pic, fromRel: string): true | string => {
    const dest = p.dest;
    const remote = dest.includes("://");
    if (remote) { note("remote", (c) => `${c} image${c === 1 ? "" : "s"} on the web not copied (nothing is fetched): a "Not brought in" line stands in its place, or the alt text stays in the claim`); return "on the web; nothing is fetched"; }
    let ref = dest;
    try { ref = decodeURIComponent(dest.split("#")[0]?.split("?")[0] ?? dest); } catch { /* keep as written */ }
    const found = inp.image ? inp.image(ref, fromRel) : "no image folder was given";
    if (typeof found === "string") {
      bump("images not imported");
      const k = counts["images not imported"] as number;
      const pg = page;
      if (k <= 10) note(`img:${pg}:${ref}`, () => `${pg}: image "${clip(ref, 80)}" not imported (${found}); a "Not brought in" line stands in its place`);
      else note("img:more", () => `${k - 10} more images not imported (the reasons are as above)`);
      return found;
    }
    if (!figures.has(found.src) && figures.size >= L.figures) { note("figs", (c) => `${c} image${c === 1 ? "" : "s"} over the limit of ${L.figures} per doc not imported; a "Not brought in" line stands in its place`); bump("images not imported"); return `over the limit of ${L.figures} images in a doc`; }
    figures.set(found.src, found.src);
    const alt = attrText(p.alt, 300) || `Image from ${attrText(cleanName(page), 80)}`;
    const body = "";
    add({ type: "figure", attrs: `depth=detail src="${found.src}" alt="${alt}"`, body, want: (r) => r.type === "figure" && r.figure?.src === found.src, at: p.at });
    bump("figures");
    return true;
  };
  /** A claim from composed text; its images follow it. */
  const text = (raw: string, at: string, fromRel: string, depth = "detail", plain = false): void => {
    const s = settle(raw);
    const t = s.text.trim();
    const lone = s.figs.length === 1 && t === (oneLine(s.figs[0]?.alt ?? "") || "image");
    // A picture on its own line is a figure; when it cannot be, its alt text stays as a claim.
    if (lone) { const got = figure(s.figs[0] as Pic, fromRel); if (got !== true) notBrought(`image "${attrText(t, 120)}"`, got, at, true); return; }
    claim(t, at, depth, "", plain);
    for (const f of s.figs) figure(f, fromRel);
  };

  // --- one page ---
  const convertPage = (p: ImportPage): void => {
    page = p.rel;
    implicit = cleanName(p.rel);
    cur = null;
    let raw = p.text.charCodeAt(0) === 0xfeff ? p.text.slice(1) : p.text;
    raw = raw.replace(/\r\n?/g, "\n");
    const stripped = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "");
    if (stripped.length !== raw.length) note(`ctl:${p.rel}`, () => `${p.rel}: ${n(raw.length - stripped.length)} control or hidden direction characters removed`);
    const prob = markdownProblem(stripped, p.rel);
    if (prob) { overflow ??= `${p.rel} line ${prob.line}: ${prob.message}`; return; }
    const src = stripped.split("\n");
    let from = 0;
    if (src[0]?.trim() === "---") {
      const end = src.findIndex((l, i) => i > 0 && (l.trim() === "---" || l.trim() === "...") );
      if (end > 0 && end < 80) { from = end + 1; note(`fm:${p.rel}`, () => `${p.rel}: ${end - 1} frontmatter line${end === 2 ? "" : "s"} left out (properties are not records)`); }
    }
    /** A toggle's `<summary>` line: its words, the closing tag left out. */
    const summaryLine = (s: string, from: number, no: number): Line => {
      const close = s.toLowerCase().indexOf("</summary>", from);
      return { t: inline((close >= 0 ? s.slice(from, close) : s.slice(from)).trim(), `${p.rel} line ${no}`).trim(), n: no, head: true };
    };
    // Pass 1: lines. Long ones are cut, fences marked, embeds dropped, tags, images and links settled, and a line that
    // would open or close a record block is made text.
    const ls: Line[] = [];
    let fence: { ch: string; len: number; k: number } | null = null;
    for (let i = from; i < src.length; i++) {
      let t = src[i] as string;
      const no = i + 1;
      if (t.length > L.recordChars) {
        const parts = chunkText(t, L.recordChars);
        note(`longline:${p.rel}`, (c) => `${p.rel}: ${c} line${c === 1 ? "" : "s"} over ${n(L.recordChars)} characters cut at a space`);
        for (const part of parts.slice(0, -1)) ls.push({ t: part, n: no, ...(fence ? { code: true } : {}) });
        t = parts[parts.length - 1] ?? "";
      }
      const trimmed = t.trim();
      if (fence) {
        const isClose = t.length - t.trimStart().length <= 3 && trimmed.startsWith(fence.ch.repeat(fence.len)) && [...trimmed].every((ch) => ch === fence!.ch);
        if (isClose) { ls.push({ t: "", n: no, code: true, close: true }); fence = null; } else ls.push({ t: t.slice(Math.min(fence.k, t.length - t.trimStart().length)), n: no, code: true });
        continue;
      }
      const fc = trimmed[0];
      if ((fc === "`" || fc === "~") && trimmed.startsWith(fc.repeat(3))) {
        let len = 0;
        while (trimmed[len] === fc) len++;
        const info = trimmed.slice(len);
        if (!(fc === "`" && info.includes("`")) && t.length - t.trimStart().length <= 3) {
          fence = { ch: fc, len, k: t.length - t.trimStart().length };
          ls.push({ t: "", n: no, code: true, open: true, ind: fence.k });
          continue;
        }
      }
      // Embeds: dropped, with the lines up to their closing tag.
      if (trimmed[0] === "<") {
        const tag = tagAt(trimmed, 0);
        if (tag && !tag.closing && DROP_TAGS.has(tag.name)) {
          const srcAt = trimmed.toLowerCase().indexOf("src=");
          const where = srcAt >= 0 ? ` (${oneLine(trimmed.slice(srcAt + 4, srcAt + 90).replace(/^["']/, "").split(/["' >]/)[0] ?? "")})` : "";
          let end = i;
          const close = `</${tag.name}`;
          if (!trimmed.toLowerCase().includes(close) && !trimmed.endsWith("/>") && !deadTags.has(tag.name)) {
            let j = i + 1;
            while (j < src.length && !(src[j] as string).toLowerCase().includes(close)) j++;
            if (j < src.length) end = j; else deadTags.add(tag.name);
          }
          bump("embeds dropped");
          note(`embed:${p.rel}:${tag.name}`, (c) => `${p.rel}: dropped ${c} <${tag.name}> embed${c === 1 ? "" : "s"}${where} (an embed is not text): a "Not brought in" line stands in its place`);
          i = end;
          ls.push({ t: "", n: no, ...(tag.name === "source" ? {} : { emb: [embedWords(trimmed.slice(0, tag.end), tag.name)] }) });
          continue;
        }
        // A Notion callout or toggle: its opening and closing tags become marks, so the run below can make a toned note or a fold of what sits between.
        if (tag && (tag.name === "aside" || tag.name === "details")) {
          const kind = tag.name === "aside" ? "aside" : "fold";
          ls.push({ t: "", n: no, mark: `${kind}-${tag.closing ? "close" : "open"}` });
          if (!tag.closing) bump(kind === "aside" ? "callouts" : "toggles");
          let rest = trimmed.slice(tag.end).trim();
          const closeTag = `</${tag.name}>`;
          const closes = !tag.closing && rest.toLowerCase().endsWith(closeTag);
          if (closes) rest = rest.slice(0, rest.length - closeTag.length).trim();
          if (rest) { const r2 = tagAt(rest, 0); if (r2 && r2.name === "summary" && !r2.closing) ls.push(summaryLine(rest, r2.end, no)); else ls.push({ t: inline(rest, `${p.rel} line ${no}`).trim(), n: no }); }
          if (closes) ls.push({ t: "", n: no, mark: `${kind}-close` });
          continue;
        }
        if (tag && tag.name === "summary" && !tag.closing) { ls.push(summaryLine(trimmed, tag.end, no)); continue; }
        if (tag && tag.name === "summary" && tag.closing && trimmed.length === tag.end) { ls.push({ t: "", n: no }); continue; }
      }
      const at = `${p.rel} line ${no}`;
      embedsSeen = [];
      let line = trimmed ? t.slice(0, t.length - t.trimStart().length) + inline(t.trimStart(), at).trim() : "";
      if (trimmed && !line.trim()) line = "";
      ls.push({ t: line, n: no, ...(embedsSeen.length ? { emb: embedsSeen } : {}) });
    }
    if (fence) { ls.push({ t: "", n: src.length, code: true, close: true }); note(`unclosed:${p.rel}`, () => `${p.rel}: a code block was never closed and runs to the end of the page`); }

    const run = (xs: Line[], depth: number): void => {
      // The next line that is not blank, for every position, found once: a run of blank lines is never scanned twice.
      const nb = new Int32Array(xs.length + 1);
      nb[xs.length] = xs.length;
      for (let q = xs.length - 1; q >= 0; q--) { const x = xs[q] as Line; nb[q] = x.t.trim() || x.code ? q : (nb[q + 1] as number); }
      let para: Line[] = [];
      const flush = (): void => {
        if (!para.length) return;
        // The first block under a first page's title: Notion's properties ("Created: ...", "Status: ...") go to the meta row, not into a record.
        if (propsOpen && depth === 0 && foldOn === 0 && recs.length === 0) {
          propsOpen = false;
          const kv = para.map((l) => propertyOf(l.t));
          if (kv.every((x) => x !== null)) {
            for (const [k, v] of kv as [string, string][]) {
              const key = k.toLowerCase();
              const shown = `${attrText(k, 20)}: ${attrText(v, 60)}`;
              if ((key === "created" || key === "created time" || key === "date created") && !createdDay && dayOf(v)) { createdDay = dayOf(v); props.push(`${shown} became the doc's created day`); }
              else if (key === "status" && !docStatus) { docStatus = statusOf(v); props.push(`${shown} became the doc's status, ${docStatus}`); }
              else props.push(`${shown} not brought in (a doc has no place for it)`);
            }
            para = [];
            return;
          }
        }
        propsOpen = false;
        text(para.map((l) => l.t.trim()).join(" "), `${p.rel} line ${para[0]?.n}`, p.rel, "detail", true);
        para = [];
      };
      const heading = (level: number, title: string, no: number): void => {
        flush();
        const t = settle(title).text.trim();
        if (firstPage && level === 1 && !docTitle && !titleFromH1 && !sections.length && !recs.length) { docTitle = t; titleFromH1 = true; propsOpen = true; cur = null; return; }
        propsOpen = false;
        if (level >= 3) bump("headings below level 2");
        cur = newSection(t);
      };
      let i = 0;
      while (i < xs.length) {
        if (overflow) return;
        const l = xs[i] as Line;
        const t = l.t;
        if (l.mark === "aside-open") {
          // A callout: everything up to its closing tag is one note with a tone (paragraphs kept), its images after it.
          flush();
          propsOpen = false;
          const paras: string[] = [];
          let cur2: string[] = [];
          let j = i + 1;
          for (; j < xs.length && (xs[j] as Line).mark !== "aside-close"; j++) {
            const x = xs[j] as Line;
            if (x.mark || x.open || x.close) continue;
            if (x.t.trim()) cur2.push(x.t.trim()); else if (cur2.length) { paras.push(cur2.join(" ")); cur2 = []; }
          }
          if (cur2.length) paras.push(cur2.join(" "));
          const st = settle(paras.join("\n\n"));
          if (st.text.trim()) noteRec(st.text, `${p.rel} line ${l.n}`, "callouts as notes", "info");
          for (const f of st.figs) figure(f, p.rel);
          i = j + 1;
          continue;
        }
        if (l.mark === "fold-open" && depth < 30) {
          // A toggle: its line and what it holds are written collapsed, so they sit in the author's fold (one-view rule F1) once approved.
          flush();
          propsOpen = false;
          let deep = 1;
          let j = i + 1;
          for (; j < xs.length; j++) { const m = (xs[j] as Line).mark; if (m === "fold-open") deep++; else if (m === "fold-close" && --deep === 0) break; }
          foldOn++;
          bump("toggles as folds");
          const sub = xs.slice(i + 1, j);
          const headAt = sub.findIndex((x) => x.head);
          const label = headAt >= 0 ? attrText(settle((sub[headAt] as Line).t).text, 200).replace(/[[\]]/g, (c) => (c === "[" ? "(" : ")")) : "";
          const rest = sub.filter((_, k) => k !== headAt);
          const inner = rest.map((x) => x.t).join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
          // The common toggle (a line, then a few paragraphs or a list) is one record: the line is its label, so the closed row reads it and opens to the text.
          if (label && inner && inner.length <= L.recordChars && !inner.includes(IMG) && !rest.some((x) => x.open || x.code || x.mark || x.emb || x.head)) {
            const body = guard(inner, `${p.rel} line ${l.n}`);
            const asClaim = claimLike(body);
            add({ type: asClaim ? "claim" : "note", attrs: "depth=detail notes=1", body, label, want: (r) => r.type === (asClaim ? "claim" : "note") && r.label === label && r.body.trim() === body.trim(), at: `${p.rel} line ${l.n}` });
            bump(asClaim ? "claims" : "notes");
          } else run(sub, depth + 1);
          foldOn--;
          i = j + 1;
          continue;
        }
        if (l.mark) { flush(); i++; continue; }
        if (l.head) {
          flush();
          const h = settle(t).text.trim();
          if (h) noteRec(`**${h.split("*").join("\\*")}**`, `${p.rel} line ${l.n}`, "notes");
          i++;
          continue;
        }
        if (l.emb) {
          // A line that held an embed: its own words stay (unless all that is left is a label like "Embedded:"), then one line per embed.
          flush();
          const words = t.trim();
          if (words && !(words.endsWith(":") && words.length <= 40)) text(words, `${p.rel} line ${l.n}`, p.rel, "detail", true);
          for (const e of l.emb) notBrought(e, "an embed is not text", `${p.rel} line ${l.n}`, false);
          i++;
          continue;
        }
        if (l.open) {
          flush();
          const body: string[] = [];
          let j = i + 1;
          while (j < xs.length && !(xs[j] as Line).close) { body.push((xs[j] as Line).t); j++; }
          codeClaim(body, `${p.rel} line ${l.n}`);
          i = j + 1;
          continue;
        }
        if (!t.trim()) { flush(); i++; continue; }
        const indent = t.length - t.trimStart().length;
        const tt = t.trim();
        if (para.length && indent < 4 && (tt.split("").every((c) => c === "=") || (tt.length >= 2 && tt.split("").every((c) => c === "-")))) {
          const head = para.map((x) => x.t.trim()).join(" ");
          para = [];
          heading(tt[0] === "=" ? 1 : 2, head, l.n);
          i++;
          continue;
        }
        const h = indent < 4 ? headingOf(tt) : null;
        if (h !== null) { let lv = 0; while (tt[lv] === "#") lv++; heading(lv, h, l.n); i++; continue; }
        const bare = tt.split(" ").join("");
        if (indent < 4 && bare.length >= 3 && (bare[0] === "-" || bare[0] === "*" || bare[0] === "_") && [...bare].every((c) => c === bare[0])) { flush(); bump("dividers left out"); i++; continue; }
        if (tt.includes("|") && i + 1 < xs.length && isDelimRow((xs[i + 1] as Line).t) && indent < 4) {
          flush();
          let j = i + 2;
          // Rows are counted all the way but kept only up to the caps, and cut to the column cap as they are read.
          const rows: string[][] = [];
          const headCells = rowCells(t);
          let total = 0;
          let widest = headCells.length;
          while (j < xs.length && (xs[j] as Line).t.includes("|") && !(xs[j] as Line).code) {
            const cells = rowCells((xs[j] as Line).t);
            total++;
            if (cells.length > widest) widest = cells.length;
            if (rows.length < L.csvRows) rows.push(cells.length > L.csvCols ? cells.slice(0, L.csvCols) : cells);
            j++;
          }
          table(headCells.slice(0, L.csvCols), rows, `${p.rel} line ${l.n}`, p.rel, total, widest);
          i = j;
          continue;
        }
        if (indent < 4 && tt.startsWith(">")) {
          flush();
          const qs: string[] = [];
          let j = i;
          while (j < xs.length && (xs[j] as Line).t.trim().startsWith(">") && !(xs[j] as Line).code) {
            let q = (xs[j] as Line).t.trim();
            for (let g = 0; g < 32 && q.startsWith(">"); g++) q = q.slice(1).replace(/^ /, "");
            qs.push(q.trimEnd());
            j++;
          }
          quote(qs, `${p.rel} line ${l.n}`, p.rel);
          i = j;
          continue;
        }
        if (indent >= 4 && !para.length) {
          flush();
          const code: string[] = [];
          let j = i;
          while (j < xs.length) {
            const x = xs[j] as Line;
            if (x.open || x.close) break;
            if (!x.t.trim()) { const k = nb[j] as number; if (k < xs.length && !(xs[k] as Line).open && (xs[k] as Line).t.length - (xs[k] as Line).t.trimStart().length >= 4) { code.push(""); j++; continue; } break; }
            if (x.t.length - x.t.trimStart().length < 4) break;
            code.push(x.t.slice(4));
            j++;
          }
          codeClaim(code, `${p.rel} line ${l.n}`);
          i = j;
          continue;
        }
        const b = bulletOf(tt);
        if (indent < 4 && b !== null) {
          flush();
          // The item: its own line, then every line after it that is blank or indented deeper, and any code block opened inside it.
          const body: Line[] = [{ ...l, t: b }];
          let j = i + 1;
          let inCode = false;
          let hasCode = false;
          for (; j < xs.length; j++) {
            const x = xs[j] as Line;
            if (inCode) { body.push(x); if (x.close) inCode = false; continue; }
            if (x.open) { if (!((x.ind ?? 0) > indent)) break; inCode = true; hasCode = true; body.push(x); continue; }
            if (!x.t.trim()) {
              const k = nb[j] as number;
              if (k < xs.length && (((xs[k] as Line).t.length - (xs[k] as Line).t.trimStart().length > indent) || ((xs[k] as Line).open && ((xs[k] as Line).ind ?? 0) > indent))) { body.push(x); continue; }
              break;
            }
            if (x.t.length - x.t.trimStart().length > indent) { body.push(x); continue; }
            break;
          }
          while (body.length > 1 && !(body[body.length - 1] as Line).t.trim() && !(body[body.length - 1] as Line).code) body.pop();
          item(body, indent, hasCode, depth, p.rel);
          i = j;
          continue;
        }
        para.push(l);
        i++;
      }
      flush();
    };
    /** A list item with its nested lines: one claim when it fits, else its own line and then the nested lines as blocks. */
    const item = (body: Line[], baseIndent: number, hasCode: boolean, depth: number, rel: string): void => {
      const first = body[0] as Line;
      const rest = body.slice(1);
      let min = 1e9;
      for (const x of rest) if (x.t.trim() && !x.code) min = Math.min(min, x.t.length - x.t.trimStart().length);
      const cut = min === 1e9 ? 0 : min;
      const dedented = rest.map((x) => (x.code ? x : { ...x, t: x.t.slice(Math.min(cut, x.t.length - x.t.trimStart().length)) }));
      const nested = rest.some((x) => x.t.trim() && bulletOf(x.t.trim()) !== null);
      const joined = [first.t, ...dedented.map((x) => x.t)].join("\n");
      const at = `${rel} line ${first.n}`;
      const task = taskOf(first.t);
      if (task && !hasCode && joined.length <= L.recordChars) {
        // A Notion to-do is an action: open, or done when ticked. Nested lines stay in its text.
        const st = settle([task.text, ...dedented.map((x) => x.t)].join("\n"));
        const body = guard(st.text.trim(), at);
        const state = task.done ? "done" : "open";
        if (body.trim()) {
          add({ type: "action", attrs: `depth=detail state=${state}`, body, want: (r) => r.type === "action" && r.action?.state === state && r.body.trim() === body.trim(), at });
          bump("actions");
          for (const f of st.figs) figure(f, rel);
          return;
        }
      }
      if (!hasCode && depth < 30 && joined.length <= L.recordChars) {
        if (nested) bump("nested bullets kept inside their parent");
        const s = settle(joined);
        const lone = s.figs.length === 1 && s.text.trim() === (oneLine(s.figs[0]?.alt ?? "") || "image");
        const body2 = s.text.trim().replace(/^[ \t]*\n/, "");
        if (lone) { const got = figure(s.figs[0] as Pic, rel); if (got !== true) notBrought(`image "${attrText(body2, 120)}"`, got, at, true); return; }
        claim(body2, at);
        for (const f of s.figs) figure(f, rel);
        return;
      }
      if (first.t.trim()) text(first.t, at, rel);
      if (depth >= 30) { text(dedented.map((x) => x.t.trim()).join(" "), at, rel); return; }
      note(`flat:${rel}`, (c) => `${rel}: ${c} list item${c === 1 ? "" : "s"} too long or holding a code block were split: the item's own line, then its nested lines, each a claim`);
      run(dedented, depth + 1);
    };
    const bulletOf = (tt: string): string | null => {
      const c = tt[0];
      if ((c === "-" || c === "*" || c === "+") && (tt.length === 1 || tt[1] === " " || tt[1] === "\t")) return tt.slice(1).trim();
      let k = 0;
      while (k < tt.length && k < 9 && tt[k] !== undefined && (tt[k] as string) >= "0" && (tt[k] as string) <= "9") k++;
      if (k > 0 && (tt[k] === "." || tt[k] === ")") && (tt.length === k + 1 || tt[k + 1] === " " || tt[k + 1] === "\t")) return tt.slice(k + 1).trim();
      return null;
    };
    const quote = (qs: string[], at: string, rel: string): void => {
      const bodyText = qs.join("\n").replace(/^\n+|\n+$/g, "");
      const s = settle(bodyText);
      const plainBody = s.text.replace(/\n{3,}/g, "\n\n").trim();
      if (!plainBody) return;
      const body = guard(plainBody, at);
      bump("quotes");
      if (!hasProblem) {
        const pre = parseProblem({ source: "other" }, body);
        if (!pre.errors.length && pre.data?.quote === body) {
          hasProblem = true;
          add({ type: "problem", attrs: "depth=summary source=other", body, want: (r) => r.type === "problem" && r.problem?.quote === body && Object.keys(r.extra ?? {}).length === 0, at });
          bump("problems");
          for (const f of s.figs) figure(f, rel);
          return;
        }
      }
      const quoted = body.split("\n").map((x) => (x ? `> ${x}` : ">")).join("\n");
      if (quoted.length > L.recordChars) { for (const part of chunkText(body, L.recordChars - 4)) claim(`> ${part.split("\n").join("\n> ")}`, at); } else claim(quoted, at);
      for (const f of s.figs) figure(f, rel);
    };
    const table = (headRaw: string[], rowsRaw: string[][], at: string, rel: string, total: number, widest: number): void => {
      if (widest > L.csvCols) note(`widetable:${at}`, () => `${at}: table with ${n(widest)} columns, only the first ${L.csvCols} kept`);
      const width = Math.max(headRaw.length, ...rowsRaw.map((r) => r.length));
      const fix = (r: string[]) => { const x = r.map((c) => settle(c).text.replace(/\|/g, "/").trim()); while (x.length < width) x.push(""); return x; };
      const head = fix(headRaw).map((c, i) => c || `Column ${i + 1}`);
      const rows = rowsRaw.map(fix);
      const allRows = total;
      // Options: 2 to 4 rows, a title column and 1 to 6 criteria, short cells.
      if (rows.length >= 2 && rows.length <= 4 && width >= 2 && width <= 7) {
        const criteria = head.slice(1);
        const lines = [`criteria: ${criteria.join(" | ")}`, ...rows.map((r, k) => [KEYS[k], r[0] || `Option ${KEYS[k]}`, ...r.slice(1)].join(" | "))];
        const body = lines.join("\n");
        const pre = parseOptions({}, body);
        if (!pre.errors.length && pre.data && !/\bdecision=/.test(body)) {
          add({ type: "options", attrs: "depth=detail", body, want: (r) => r.type === "options" && r.options?.rows.length === rows.length && r.options.criteria.length === criteria.length, at });
          bump("options");
          return;
        }
      }
      const cellOut = (r: string[]) => `| ${r.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`;
      const header = [cellOut(head), `| ${head.map(() => "---").join(" | ")} |`];
      let chunk: string[] = [];
      let size = header.join("\n").length;
      let parts = 0;
      const flushT = () => {
        if (!chunk.length) return;
        const body = [...header, ...chunk].join("\n");
        add({ type: "claim", attrs: "depth=detail notes=1", body, want: (r) => r.type === "claim" && r.body.trim() === body, at });
        parts++;
        chunk = []; size = header.join("\n").length;
      };
      for (const r of rows.slice(0, L.csvRows)) { const o = cellOut(r); if (size + o.length + 1 > L.recordChars && chunk.length) flushT(); chunk.push(o); size += o.length + 1; }
      flushT();
      bump("claims", parts);
      bump("tables");
      if (allRows > L.csvRows) note(`bigtable:${at}`, () => `${at}: table of ${n(allRows)} rows, only the first ${n(L.csvRows)} kept; ${n(allRows - L.csvRows)} rows not imported`);
      else if (parts > 1 || allRows > 50) note(`bigtable:${at}`, () => `${at}: table of ${n(allRows)} rows kept as ${parts} claims, the header repeated in each`);
    };
    run(ls, 0);
  };
  const deadTags = new Set<string>();

  for (const p of inp.pages) {
    if (overflow) break;
    convertPage(p);
    firstPage = false;
  }
  for (const c of inp.csvs) {
    if (overflow) break;
    page = c.rel;
    implicit = cleanName(c.rel);
    cur = newSection(implicit);
    const rows = parseCsv(c.text);
    if (rows.length < 1) { note(`csv0:${c.rel}`, () => `${c.rel}: empty, nothing imported`); continue; }
    const plan = planCsv(c.rel, rows);
    for (const x of plan.notes) note(x, () => x);
    if (plan.kind === "chart") {
      const csv = plan.csv;
      add({
        type: "chart", attrs: `depth=detail kind=${plan.line ? "line" : "bar"} x="${plan.x}" y="${plan.y}" unit="${attrText(plan.unit, 20) || "value"}" source=${SOURCE_ID} caption="${attrText(`${implicit}: ${plan.y} by ${plan.x}`, 160)}"`,
        body: csv, want: (r) => r.type === "chart" && r.chart?.rows.length === plan.rows, at: c.rel,
      });
      bump("charts");
    } else {
      const head = plan.head.map((h) => oneLine(h).replace(/\|/g, "/") || "-");
      const cellOut = (r: string[]) => `| ${head.map((_, k) => oneLine(r[k] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`;
      const header = [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`];
      let chunk: string[] = [];
      let size = header.join("\n").length;
      let parts = 0;
      const flushT = () => { if (!chunk.length) return; const body = [...header, ...chunk].join("\n"); add({ type: "claim", attrs: "depth=detail notes=1", body, want: (r) => r.type === "claim" && r.body.trim() === body, at: c.rel }); parts++; chunk = []; size = header.join("\n").length; };
      for (const r of plan.rows) { const o = cellOut(r); if (size + o.length + 1 > L.recordChars && chunk.length) flushT(); chunk.push(o); size += o.length + 1; }
      flushT();
      bump("claims", parts); bump("csv tables", 1);
      if (plan.cut) note(`csvcut:${c.rel}`, () => `${c.rel}: ${n(plan.cut + plan.rows.length)} rows, only the first ${n(plan.rows.length)} kept; ${n(plan.cut)} rows not imported`);
      else if (parts > 1) note(`csvbig:${c.rel}`, () => `${c.rel}: ${n(plan.rows.length)} rows kept as ${parts} claims, the header repeated in each`);
    }
  }
  if (overflow) return { ok: false, errors: [`${overflow}: nothing written. Import a smaller part, or split the page`] };
  if (!recs.length) return { ok: false, errors: ["nothing in the input could be imported (only headings, blank lines or dropped embeds)"] };

  // --- the doc ---
  const title = docTitle || cleanName(inp.pages[0]?.rel ?? inp.csvs[0]?.rel ?? "Imported");
  const made = newDoc({ title: clip(title, 200), sections: sections.map((s) => `${s.id}:${s.title}`), ...(inp.now ? { now: inp.now } : {}) });
  if (!made.ok) return { ok: false, errors: made.errors };
  const day = (inp.now ?? new Date()).toISOString().slice(0, 10);
  const from = oneLine(inp.source);
  // Properties found under the title fill the meta row: Notion's Created day and Status.
  let front = made.source.replace("\nsections:", `${docStatus ? `\nstatus: ${docStatus}` : ""}\nsource: ${JSON.stringify(from)}\nsections:`);
  if (createdDay) front = front.replace(/\ncreated: \d{4}-\d{2}-\d{2}\n/, `\ncreated: ${createdDay}\n`);
  const withSource = front;
  // The page says once, under the title, where the doc came from and when (render.ts importLineHtml reads these two attributes).
  const notion = [...inp.pages, ...inp.csvs].some((x) => notionId(x.rel)) || notionId(inp.source);
  const srcRec: Rec = {
    id: SOURCE_ID, type: "claim", section: (sections[0] as { id: string }).id, attrs: `depth=detail visibility=hidden notes=1 imported=${day}${notion ? " from=notion" : ""}`,
    body: `Imported from ${from} on ${day} by ${CMD} import. The original file was not changed. Every record from the import is pending review.`, want: () => true, at: "import",
  };
  const all = [srcRec, ...recs];
  const attrOf = (r: Rec) => `id=${r.id} section=${r.section} ${r.attrs} status=pending`;
  const blocks = all.map((r) => {
    if (r.type === "chart") return `:::chart{${attrOf(r)}}\n\`\`\`csv\n${r.body}\n\`\`\`\n:::`;
    return `:::${r.type}${r.label ? `[${r.label}]` : ""}{${attrOf(r)}}${r.body ? `\n${r.body}` : ""}\n:::`;
  });
  const out = `${withSource.replace(/\s+$/, "")}\n\n${blocks.join("\n\n")}\n`;
  if (out.length > LIMITS.docChars) return { ok: false, errors: ["the import would make a doc over the size limit: nothing written"] };
  const back = parseDoc(out, "import.md");
  if (back.errors.length) {
    // The doc's own line numbers mean nothing to the person: say where in their pages the text came from.
    const starts: { line: number; at: string }[] = [];
    let line = withSource.replace(/\s+$/, "").split("\n").length + 2;
    all.forEach((r, k) => { starts.push({ line, at: r.id === SOURCE_ID ? "the import's own source note" : r.at }); line += (blocks[k] as string).split("\n").length + 1; });
    const where = (ln: number): string => { let at = "the front matter"; for (const x of starts) if (x.line <= ln) at = x.at; else break; return at; };
    return { ok: false, errors: ["the import would leave the doc with errors, nothing written:", ...back.errors.slice(0, 8).map((e) => `near ${where(e.line)}: ${e.message}`)] };
  }
  const got = back.doc.records;
  if (got.length !== all.length) return { ok: false, errors: [`the import made ${all.length} records but the doc reads back with ${got.length}: nothing written`] };
  for (let k = 0; k < all.length; k++) {
    const w = all[k] as Rec;
    const r = got[k] as import("./records.js").DocRecord;
    if (r.id !== w.id || r.status !== "pending" || !w.want(r)) return { ok: false, errors: [`the text near ${w.at} would not stay inside its record (check for stray ::: or code fences): nothing written`] };
  }

  // --- the report ---
  const tagged = [...tagCounts].filter(([k]) => !["details", "summary", "aside", "br"].includes(k) && !DROP_TAGS.has(k)).slice(0, 8).map(([k, c]) => `${k} x${c}`);
  const lines: string[] = [];
  for (const k of notes) lines.push((notesText.get(k) ?? (() => k))(noted.get(k) ?? 1));
  if (tagged.length) lines.push(`HTML tags removed, their text kept: ${tagged.join(", ")}`);
  for (const x of props) lines.push(`Property ${x}`);
  if (counts["toggles"]) lines.push(`${counts["toggles"]} toggle${counts["toggles"] === 1 ? "" : "s"} became a collapsed record: the toggle's line is its label (the closed row), what was inside is its text. A toggle holding code, images or another toggle is its line in bold, then each block, all collapsed`);
  if (counts["callouts"]) lines.push(`${counts["callouts"]} callout${counts["callouts"] === 1 ? "" : "s"} became a note with tone=info`);
  if (counts["actions"]) lines.push(`${counts["actions"]} to-do item${counts["actions"] === 1 ? "" : "s"} became ${counts["actions"] === 1 ? "an action" : "actions"} (open, or done when ticked). None has an owner, so check warns action-no-owner on each until one is set`);
  if (counts["not brought in"]) lines.push(`${counts["not brought in"]} image${counts["not brought in"] === 1 ? "" : "s"} or embed${counts["not brought in"] === 1 ? "" : "s"} not brought in: a note saying "Not brought in: ..." stands where each was`);
  if (counts["links to pages or files"]) lines.push(`${n(counts["links to pages or files"] as number)} link${counts["links to pages or files"] === 1 ? "" : "s"} to other pages or files in the export kept as text (only http, https and mailto links are written)`);
  if (counts["dividers left out"]) lines.push(`${counts["dividers left out"]} divider line${counts["dividers left out"] === 1 ? "" : "s"} left out`);
  if (counts["headings below level 2"]) lines.push(`${counts["headings below level 2"]} heading${counts["headings below level 2"] === 1 ? "" : "s"} below level 2 became ordinary sections (sections are one flat list)`);
  if (counts["nested bullets kept inside their parent"]) lines.push(`${counts["nested bullets kept inside their parent"]} bullet${counts["nested bullets kept inside their parent"] === 1 ? "" : "s"} with nested bullets kept as one claim each, the nested list inside it`);
  if (counts["notes"]) lines.push(`${n(counts["notes"] as number)} paragraph${counts["notes"] === 1 ? "" : "s"} became note${counts["notes"] === 1 ? "" : "s"}, not claims, because nothing in them looked like a statement to check. Read them: this is a guess, and any that states a fact should be a claim with evidence. Check warns (notes-no-evidence) until each is approved`);
  if (counts["tables"]) lines.push(`${counts["tables"]} table${counts["tables"] === 1 ? "" : "s"} kept as a table inside a claim (the shape did not fit an options record)`);
  return { ok: true, source: out, title, records: all.length, sections: sections.length, report: { counts, notes: lines } };
}

/** The report as plain lines. */
export function reportText(r: ImportReport, o: { from: string; out: string; images: number }): string {
  const c = r.counts;
  const part = (k: string, one: string, many = `${one}s`) => (c[k] ? [`${n(c[k] as number)} ${c[k] === 1 ? one : many}`] : []);
  const mapped = [...part("sections", "section"), ...part("notes", "note"), ...part("claims", "claim"), ...part("actions", "action"), ...part("callouts as notes", "toned note"), ...part("problems", "customer-words record", "customer-words records"), ...part("options", "options record"), ...part("charts", "chart"), ...part("figures", "figure"), ...part("code blocks", "code block")];
  const lines = [
    `Imported ${o.from} to ${o.out}`,
    `  Made: ${mapped.join(", ") || "nothing"}`,
    ...(o.images ? [`  ${o.images} image${o.images === 1 ? "" : "s"} copied beside the doc (assets/)`] : []),
    "  Every record is pending review: nothing is approved. The original was not changed; its path is the doc's source.",
  ];
  if (r.notes.length) lines.push("", "Not mapped, or mapped with a change:", ...r.notes.map((x) => `  - ${x}`));
  else lines.push("", "Nothing was left out or changed.");
  lines.push("", "Not in a Notion export, so not imported: comments and page mentions (links to other pages are kept as text). Fetching them needs Notion's API, which this tool does not use.");
  return lines.join("\n");
}
