import { CMD } from "./brand.js";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkDirective from "remark-directive";
import { parse as parseYaml } from "yaml";
import {
  AUDIENCES,
  CHART_KINDS,
  DEPTHS,
  RECORD_TYPES,
  REF_KINDS,
  DOC_REFS_PER_RECORD,
  TICKET_PROVIDERS,
  STATUSES,
  VISIBILITIES,
  type Audience,
  type Doc,
  type DocRecord,
  type DocSection,
  type ParseError,
  type ParseResult,
  type RecordType,
  type Ref,
} from "./records.js";
import { ACTION_STATES, ASSUMPTION_STATES, CONFLICT_NOTE_MAX, CONFLICT_STATES, DECISION_STATES, DOC_STATUSES, DOC_TYPE_IDS, NOTE_TONES, REQ_PRIORITIES, REQ_STATES, SOURCE_KINDS, type DecisionMeta, type DocStatus, type DocTypeId, type DocWarning, type Verified } from "./records.js";
import { badName, isDate, sourceUrl } from "./decisions.js";
import { externalSends, parseMock, stepNumber } from "./mock.js";
import { stepLinks } from "./graph.js";
import { FIGURES_MAX, parseFigure, parseImpact, parseOptions, parseProblem, type IntakeError } from "./intake.js";

/** Attributes only a decision reads. */
/** YYYY-MM-DD, optionally followed by a time and zone. Group 1 is the date. */
const ISO_STAMP = /^(\d{4}-\d{2}-\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
export const DECISION_ATTRS = ["date", "decided_by", "state", "source", "url", "supersedes"] as const;
import { parseFlow } from "./flow.js";
import { parseSequence } from "./sequence.js";
import { parseTimeline } from "./timeline.js";
import { parseSchema } from "./schema.js";
import { fenceMap } from "./fences.js";
import { REPO_NAME_MAX, URL_TEMPLATE_MAX, isRepoName, parseDocRef, repoUrlTemplate } from "./cite-shape.js";
import { plainMsg } from "./records.js";
import { safeUrl } from "./url-policy.js";
import { attrBraces, attrTokens } from "./attr-tokens.js";
import { BudgetError, LIMITS, markdownProblem, treeProblem, withBudget, type TreeNode } from "./limits.js";

// Minimal structural types for the mdast nodes used here, so we do not depend on
// type packages that are not installed directly.
interface Pos {
  start: { line: number; offset?: number };
  end: { line: number; offset?: number };
}
interface MdNode {
  type: string;
  name?: string;
  attributes?: Record<string, string | null | undefined> | null;
  children?: MdNode[];
  data?: { directiveLabel?: boolean };
  value?: string;
  lang?: string | null;
  meta?: string | null;
  position?: Pos;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/;

/**
 * Split off YAML frontmatter. The frontmatter is replaced with blank lines so that
 * line numbers in the rest of the file stay correct.
 */
function splitFrontmatter(source: string): { yaml: string | null; body: string } {
  const m = FRONTMATTER.exec(source);
  if (!m) return { yaml: null, body: source };
  const consumed = m[0];
  const blanks = consumed.replace(/[^\n]/g, "");
  return { yaml: m[1] ?? "", body: blanks + source.slice(consumed.length) };
}

function oneOf<T extends string>(
  list: readonly T[],
  value: string | undefined,
): value is T {
  return value !== undefined && (list as readonly string[]).includes(value);
}

const MAX_CHART_ROWS = 50;

/** Split one csv line; cells may be "double quoted" to hold commas. */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** The largest sample size a chart takes: a real count, and short enough to sit under a label. */
export const MAX_CHART_N = 1_000_000_000;
type ChartRowOut = { label: string; value: number; compare?: number; overlay?: number; n?: number; series?: (number | undefined)[] };
/** The most columns `series=` may list: y and these make 4 layers, the most the palette tells apart by fill and pattern. */
export const MAX_CHART_SERIES = 3;

/** A unit that means 0 to 100 on the axis: `%` or `percent`, as written (a unit that only contains a % is just text). */
export const isPercentUnit = (u: string) => u === "%" || u.toLowerCase() === "percent";

/**
 * Parse a simple csv: header row plus rows, x column as label, y column as number.
 * `more` names two optional extra number columns; an empty cell there is a gap, anything else must be a number.
 * `n` names the sample-size column (whole numbers, empty is none); left out, a column called `n` is read if it is
 * not another series. `percent` holds the series (y and compare) to 0 to 100.
 */
export function parseChart(csv: string, x: string, y: string, more: { compare?: string; overlay?: string; n?: string; percent?: boolean; series?: readonly string[]; stack?: boolean } = {}): ChartRowOut[] | string {
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const head = splitCsv(lines[0] ?? "");
  const xi = head.indexOf(x);
  const yi = head.indexOf(y);
  if (xi < 0 || yi < 0) return `csv header must contain columns "${x}" and "${y}" (found ${head.join(", ") || "nothing"})`;
  const extra: ["compare" | "overlay", number, string][] = [];
  for (const k of ["compare", "overlay"] as const) {
    const col = more[k];
    if (col === undefined) continue;
    if (col === x || col === y) return `${k} must name a column other than x and y`;
    const at = head.indexOf(col);
    if (at < 0) return `${k}: the csv header has no column "${col.slice(0, 40)}"`;
    extra.push([k, at, col]);
  }
  if (more.compare !== undefined && more.compare === more.overlay) return "overlay and compare must name different columns";
  // `series`: more y columns, stacked on y. Each must be a real column, used once, and not another column's job.
  const sIdx: number[] = [];
  for (const col of more.series ?? []) {
    if (col === "") return "series lists an empty column name (write series=a,b)";
    if ([x, y, more.compare, more.overlay, more.n].includes(col)) return `series: "${col.slice(0, 40)}" is already used as x, y, compare, overlay or n`;
    if (more.series!.indexOf(col) !== more.series!.lastIndexOf(col)) return `series lists "${col.slice(0, 40)}" twice`;
    const at = head.indexOf(col);
    if (at < 0) return `series: the csv header has no column "${col.slice(0, 40)}"`;
    sIdx.push(at);
  }
  let ni = -1;
  if (more.n !== undefined) {
    if ([x, y, more.compare, more.overlay].includes(more.n)) return "n must name a column other than x, y, compare and overlay";
    ni = head.indexOf(more.n);
    if (ni < 0) return `n: the csv header has no column "${more.n.slice(0, 40)}"`;
  } else if (![x, y, more.compare, more.overlay].includes("n")) ni = head.indexOf("n");
  const rows = lines.slice(1);
  if (rows.length === 0) return "csv has no data rows";
  if (rows.length > MAX_CHART_ROWS) return `csv has ${rows.length} rows, the limit is ${MAX_CHART_ROWS}`;
  const out: ChartRowOut[] = [];
  for (let i = 0; i < rows.length; i++) {
    const cells = splitCsv(rows[i]!);
    // Nothing invisible is stored in a cell (a tab is read as a space).
    if (cells.some((c) => HIDDEN.test(c.replace(/\t/g, " ")))) return `csv row ${i + 1}: a cell has a control or direction character`;
    const raw = cells[yi] ?? "";
    const value = Number(raw);
    if (raw === "" || !Number.isFinite(value)) return `csv row ${i + 1}: "${raw.slice(0, 40)}" in column "${y}" is not a number`;
    const range = (v: number, col: string) => (more.percent && v > 100 ? `csv row ${i + 1}: ${v} in column "${col.slice(0, 40)}" is over 100, and a % chart runs from 0 to 100` : more.percent && v < 0 ? `csv row ${i + 1}: ${v} in column "${col.slice(0, 40)}" is under 0, and a % chart runs from 0 to 100` : "");
    const bad = range(value, y);
    if (bad) return bad;
    const neg = (v: number, col: string) => (more.stack && v < 0 ? `csv row ${i + 1}: ${v} in column "${col.slice(0, 40)}" is under 0, and a stacked chart cannot hold a negative` : "");
    const nb = neg(value, y);
    if (nb) return nb;
    const row: ChartRowOut = { label: cells[xi] ?? "", value };
    if (sIdx.length) {
      const vals: (number | undefined)[] = [];
      for (let j = 0; j < sIdx.length; j++) {
        const col = more.series![j]!;
        const cell = cells[sIdx[j]!] ?? "";
        if (cell === "") { vals.push(undefined); continue; }
        const v = Number(cell);
        if (!Number.isFinite(v)) return `csv row ${i + 1}: "${cell.slice(0, 40)}" in column "${col.slice(0, 40)}" is not a number`;
        const b2 = range(v, col) || neg(v, col);
        if (b2) return b2;
        vals.push(v);
      }
      const total = value + vals.reduce<number>((a, v) => a + (v ?? 0), 0);
      if (more.percent && total > 100) return `csv row ${i + 1}: the stack adds up to ${Number(total.toFixed(6))}, and a % chart runs from 0 to 100`;
      row.series = vals;
    }
    for (const [k, at, col] of extra) {
      const cell = cells[at] ?? "";
      if (cell === "") continue;
      const n = Number(cell);
      if (!Number.isFinite(n)) return `csv row ${i + 1}: "${cell.slice(0, 40)}" in column "${col.slice(0, 40)}" is not a number`;
      if (k === "compare") { const b = range(n, col); if (b) return b; }
      row[k] = n;
    }
    if (ni >= 0) {
      const cell = cells[ni] ?? "";
      if (cell !== "") {
        const n = /^\d{1,10}$/.test(cell) ? Number(cell) : NaN;
        if (!(n <= MAX_CHART_N)) return `csv row ${i + 1}: "${cell.slice(0, 40)}" in column "${head[ni]!.slice(0, 40)}" is not a whole number from 0 to ${MAX_CHART_N.toLocaleString("en-US")}`;
        row.n = n;
      }
    }
    out.push(row);
  }
  return out;
}

export const MAX_ANNOTATIONS = 6;
export const MAX_ANNOTATION_TEXT = 120;
/** Most entries read from the frontmatter repos map. */
const REPOS_MAX = 20;
const CHART_LABEL_MAX = 60;
const CHART_UNIT_MAX = 20;
/** Text that is drawn as a label: no tag can open or close in it, and nothing invisible. */
const plainLabel = (s: string) => !/[<>]/.test(s) && !HIDDEN.test(s);

/** Notes on chart rows, one per line: `x-label | text`. The label must be a row of the chart. */
export function parseAnnotations(src: string, labels: readonly string[]): { label: string; text: string }[] | string[] {
  const lines = src.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > MAX_ANNOTATIONS) return [`${lines.length} annotations, the limit is ${MAX_ANNOTATIONS}`];
  const errors: string[] = [];
  const out: { label: string; text: string }[] = [];
  lines.forEach((l, i) => {
    const bad = (m: string) => errors.push(`annotation ${i + 1}: ${m}`);
    // The first | not written as \| ends the label: a row called "A|B" is noted as A\|B | text.
    const cut = /^((?:\\.|[^|\\])*)\|/.exec(l);
    const bar = cut ? cut[1]!.length : -1;
    const label = bar < 0 ? "" : l.slice(0, bar).replace(/\\\|/g, "|").trim();
    const text = bar < 0 ? "" : l.slice(bar + 1).trim();
    if (!label || !text) return bad("write it as x-label | text");
    if (!labels.includes(label)) return bad(`"${label.slice(0, 40)}" is not an x label of this chart`);
    if (out.some((a) => a.label === label)) return bad(`"${label.slice(0, 40)}" already has a note`);
    if (text.length > MAX_ANNOTATION_TEXT) return bad(`text is ${text.length} characters, the limit is ${MAX_ANNOTATION_TEXT}`);
    if (!plainLabel(text)) return bad("text must be plain text, with no < or > and no control characters");
    out.push({ label, text });
  });
  return errors.length ? errors : out;
}

const GH_SLUG = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:#(\d+)|@([0-9a-f]{7,40}))$/;

/** Parse one `kind:target` ref token. Returns an error message string on failure. */
const HIDDEN = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]");

export function parseRef(tok: string): Ref | string {
  const i = tok.indexOf(":");
  const kind = i > 0 ? tok.slice(0, i) : "";
  const target = i > 0 ? tok.slice(i + 1) : "";
  if (!oneOf(REF_KINDS, kind)) return `ref "${tok.slice(0, 80)}": unknown kind (use ${REF_KINDS.join(", ")} as kind:target)`;
  if (kind === "doc") {
    // A record in another doc: doc:path.md#record-id. Only the shape is read here; the file is read where the page is built.
    const d = parseDocRef(target);
    if (!d.ok) return `ref "${tok.slice(0, 80)}": ${d.why}`;
    return { kind, target, href: "", path: d.path, id: d.id };
  }
  const host = (u: URL) => u.hostname.toLowerCase();
  const asUrl = (t: string): URL | undefined => {
    try {
      const u = new URL(t);
      return u.protocol === "https:" ? u : undefined;
    } catch {
      return undefined;
    }
  };
  if (kind === "ticket") {
    // ticket:<provider>:<ID>@<https url>. The id never holds "@", so the first one starts the link.
    const j = target.indexOf(":");
    const at = j < 0 ? -1 : target.indexOf("@", j + 1);
    const shape = `ref "${tok.slice(0, 80)}": a ticket is written ticket:provider:ID@https://... (provider ${TICKET_PROVIDERS.join(", ")})`;
    if (j < 0 || at < 0) return shape;
    const provider = target.slice(0, j);
    const tid = target.slice(j + 1, at);
    if (!oneOf(TICKET_PROVIDERS, provider)) return `ref "${tok.slice(0, 80)}": unknown ticket provider "${provider.slice(0, 30)}" (use ${TICKET_PROVIDERS.join(", ")})`;
    if (!/^[A-Za-z0-9][A-Za-z0-9._/#-]{0,39}$/.test(tid)) return `ref "${tok.slice(0, 80)}": a ticket needs an id of letters, digits and . _ / # - (at most 40), as ticket:provider:ID@https://...`;
    const u = asUrl(target.slice(at + 1));
    if (!u) return `ref "${tok.slice(0, 80)}": a ticket needs an https URL after the @`;
    if (u.username || u.password) return `ref "${tok.slice(0, 80)}": the link must not carry a user name or password`;
    const h = host(u);
    const ok = provider === "linear" ? h === "linear.app" || h.endsWith(".linear.app") : provider === "github-issue" ? h === "github.com" : true;
    if (!ok) return `ref "${tok.slice(0, 80)}": host "${h}" is not a ${provider} host`;
    return { kind, provider, id: tid, target: `${provider}:${tid}`, href: u.href };
  }
  if (kind === "github") {
    const m = GH_SLUG.exec(target);
    if (m) {
      const href = m[2] ? `https://github.com/${m[1]}/issues/${m[2]}` : `https://github.com/${m[1]}/commit/${m[3]}`;
      return { kind, target, href };
    }
    const u = asUrl(target);
    if (u && host(u) === "github.com") return { kind, target, href: u.href };
    return `ref "${tok}": github needs owner/repo#N, owner/repo@sha, or a https://github.com URL`;
  }
  if (kind === "link") {
    // Any https page (a Google Doc, a Confluence page, a Loom): the one URL policy decides, then https only. A link, never fetched.
    const u = safeUrl(target) === null ? undefined : asUrl(target);
    if (!u) return `ref "${tok.slice(0, 80)}": link needs an https URL`;
    if (u.username || u.password) return `ref "${tok.slice(0, 80)}": the link must not carry a user name or password`;
    // A host is a name: an IP address (127.0.0.1, [::1], or a form the URL parser turns into one) says nothing a reader can trust.
    if (u.hostname.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return `ref "${tok.slice(0, 80)}": link needs a host name, not an IP address`;
    return { kind, target, href: u.href };
  }
  const u = asUrl(target);
  if (!u) return `ref "${tok}": ${kind} needs an https URL`;
  const h = host(u);
  const ok =
    kind === "notion"
      ? h === "notion.so" || h.endsWith(".notion.so") || h === "notion.site" || h.endsWith(".notion.site")
      : h === "slack.com" || h.endsWith(".slack.com");
  if (!ok) return `ref "${tok}": host "${h}" is not a ${kind} host`;
  return { kind, target, href: u.href };
}

/** Stands in for a colon on a ::: line inside a code fence while the markdown is parsed. Same length, so every offset holds. */
const MASK = "\uE000";
const MASKED_LINE = new RegExp(`^( {0,3})${MASK}{3,}([ \\t]*\\r?)$`);

/**
 * remark-directive closes a record at any ::: line, even inside a fenced code block. Those lines are masked before
 * the parse, so a code sample, a log or a quoted record can hold :::. Bodies are cut from the unmasked text.
 */
function maskFencedColons(body: string): string {
  if (!body.includes(":::")) return body;
  const lines = body.split("\n");
  const { closers } = fenceMap(lines);
  if (!closers.length) return body;
  for (const i of closers) lines[i] = (lines[i] as string).replace(/:/g, MASK);
  return lines.join("\n");
}

/** Put the colons back in the code blocks of a parsed tree. */
function unmask(node: MdNode): void {
  if (node.type === "code" && node.value?.includes(MASK)) {
    node.value = node.value.split("\n").map((l) => (MASKED_LINE.test(l) ? l.replace(new RegExp(MASK, "g"), ":") : l)).join("\n");
  }
  node.children?.forEach(unmask);
}

/** The id after the highest numbered one with the same stem: c-2 -> c-3 when c-3 is free, never an id in `taken`. */
export function nextFreeId(id: string, taken: ReadonlySet<string>): string {
  const m = /^(.*?)-(\d{1,9})$/.exec(id);
  const stem = m ? (m[1] as string) : id;
  let max = m ? Number(m[2]) : 1;
  for (const t of taken) {
    const k = /^(.*)-(\d{1,9})$/.exec(t);
    if (k && k[1] === stem) max = Math.max(max, Number(k[2]));
  }
  for (let n = max + 1; ; n++) if (!taken.has(`${stem}-${n}`)) return `${stem}-${n}`;
}

/**
 * Git conflict markers: a line that starts <<<<<<<, a later line of =======, and a later line that starts >>>>>>>,
 * in that order, anywhere in the file (inside a code fence or a fenced flow source too: that is where a merge leaves
 * them). Only the whole triple counts. Alone, ======= is a heading underline and >>>>>>> is a quote seven deep.
 * One entry per marker line of each conflict found.
 */
export function conflictMarkers(source: string): { line: number; message: string }[] {
  if (!source.includes("<<<<<<<") || !source.includes(">>>>>>>") || !source.includes("=======")) return [];
  const lines = source.split(/\r?\n/);
  const out: { line: number; message: string }[] = [];
  const fix = "the file holds both sides of an unfinished merge. Run git mergetool (or edit the file and keep one side, removing the marker lines), then check again";
  let open = 0;
  let sep = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i] as string;
    if (/^<{7}(?: |$)/.test(l)) { open = i + 1; sep = 0; }
    else if (open && !sep && /^={7}[ \t]*$/.test(l)) sep = i + 1;
    else if (open && sep && /^>{7}(?: |$)/.test(l)) {
      out.push(
        { line: open, message: `git conflict marker "<<<<<<<" on line ${open}: ${fix}` },
        { line: sep, message: `git conflict marker "=======" on line ${sep} (the conflict opened on line ${open}): ${fix}` },
        { line: i + 1, message: `git conflict marker ">>>>>>>" on line ${i + 1} (the conflict opened on line ${open}): ${fix}` },
      );
      open = 0;
      sep = 0;
    }
  }
  return out;
}

const NOTHING = (file: string, line: number, message: string): ParseResult => ({ doc: { title: "Untitled", sections: [], records: [] }, errors: [{ file, line, message }] });

/**
 * Parse a doc. Never throws on any text: a stack overflow in the parser or in a walk of its tree (markup nested
 * thousands deep) is reported as a parse error like any other.
 */
export function parseDoc(source: string, file = "doc.md", opts: { /** Milliseconds the markdown parse may take (limits.ts). */ budgetMs?: number } = {}): ParseResult {
  try {
    return readDoc(source, file, opts);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return NOTHING(file, 1, "markup in this doc is nested too deeply to read (the parser ran out of stack): look for emphasis, links, lists or quotes inside each other hundreds of times");
  }
}

function readDoc(source: string, file: string, opts: { budgetMs?: number }): ParseResult {
  const errors: ParseError[] = [];
  const err = (line: number, message: string) => errors.push({ file, line, message });
  let figureCount = 0;
  // A byte-order mark (Notepad, some exports) is not content. Edits leave it where it is.
  const hadBom = source.charCodeAt(0) === 0xfeff;
  if (hadBom) source = source.slice(1);
  if (source.charCodeAt(0) === 0xfeff) return NOTHING(file, 1, "the file starts with more than one byte order mark (BOM): save it as plain UTF-8, so that the frontmatter's --- is the very first thing in the file");
  // Frontmatter that does not start on line 1 is not frontmatter, and the errors that follow say nothing useful.
  const lead = /^(?:[ \t]*\r?\n)+(?=---[ \t]*\r?\n)/.exec(source);
  if (lead) {
    const blanks = lead[0].split("\n").length - 1;
    return NOTHING(file, 1, hadBom
      ? "the file starts with a byte order mark and then a blank line: the frontmatter's --- must be the first line. Remove the blank line (and save as plain UTF-8)"
      : `the frontmatter's --- must be the first line of the file: remove the ${blanks === 1 ? "blank line" : `${blanks} blank lines`} above it`);
  }
  const notText = source.includes("\u0000")
    ? "this file is not UTF-8 text (it holds NUL bytes, as a UTF-16 export does): save it as UTF-8"
    : source.includes("\r") && !source.includes("\n")
      ? "this file uses CR line endings (old Mac style): save it with LF or CRLF line endings"
      : null;
  if (notText) return { doc: { title: "Untitled", sections: [], records: [] }, errors: [{ file, line: 1, message: notText }] };
  // Both sides of an unfinished merge are not a doc: say so before anything else reads them as records.
  const conflicts = conflictMarkers(source);
  if (conflicts.length) return { doc: { title: "Untitled", sections: [], records: [] }, errors: conflicts.map((c) => ({ file, line: c.line, message: c.message })) };
  // Shapes the markdown parser cannot get through in reasonable time are refused before it sees them.
  const tooMuch = markdownProblem(source);
  if (tooMuch) return { doc: { title: "Untitled", sections: [], records: [] }, errors: [{ file, line: tooMuch.line, message: tooMuch.message }] };

  const { yaml, body } = splitFrontmatter(source);

  let title = "Untitled";
  let declaredSections: DocSection[] | null = null;
  let docStatus: DocStatus | undefined;
  let docType: DocTypeId | undefined;
  let docAsk: string | undefined;
  let repos: Record<string, string> | undefined;
  let repoUrls: Record<string, string> | undefined;
  let excerpts: boolean | undefined;
  let refsStaleDays: number | undefined;
  let verified: Verified | undefined;
  const docDates: { created?: string; shared?: string } = {};
  // A bad lifecycle value is ignored with a warning: it must never stop the doc building.
  const docWarnings: DocWarning[] = [];
  const fmLine = (key: string) => {
    const i = source.split(/\r?\n/).findIndex((l, n) => n > 0 && new RegExp(`^${key}\\s*:`).test(l));
    return i < 0 ? 1 : i + 1;
  };
  const shown = (v: unknown) => {
    const s = typeof v === "string" ? v : JSON.stringify(v) ?? String(v);
    return s.length > 40 ? `${s.slice(0, 40)}...` : s;
  };
  if (yaml !== null) {
    try {
      const fm = parseYaml(yaml) as unknown;
      if (fm && typeof fm === "object") {
        const obj = fm as Record<string, unknown>;
        if (typeof obj.title === "string") title = obj.title;
        if (obj.status !== undefined) {
          if (typeof obj.status === "string" && oneOf(DOC_STATUSES, obj.status)) docStatus = obj.status;
          else docWarnings.push({ line: fmLine("status"), message: `frontmatter status "${shown(obj.status)}" ignored, use one of ${DOC_STATUSES.join(", ")}` });
        }
        if (obj.type !== undefined) {
          if (typeof obj.type === "string" && oneOf(DOC_TYPE_IDS, obj.type)) docType = obj.type;
          else docWarnings.push({ line: fmLine("type"), message: `frontmatter type "${shown(obj.type)}" ignored, use one of ${DOC_TYPE_IDS.join(", ")}` });
        }
        if (obj.ask !== undefined) {
          // One quiet line under the title: plain text, one line, capped. Anything else is ignored with a warning.
          const a = typeof obj.ask === "string" ? obj.ask.trim() : "";
          if (a && a.length <= 200 && !HIDDEN.test(a)) docAsk = a;
          else docWarnings.push({ line: fmLine("ask"), message: `frontmatter ask "${shown(obj.ask)}" ignored, write one line of plain text, at most 200 characters, with no control or direction characters` });
        }
        for (const k of ["created", "shared"] as const) {
          const v = obj[k];
          if (v === undefined) continue;
          // An ISO timestamp is fine: the day is what counts.
          const day = v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString().slice(0, 10)
            : typeof v === "string" ? (ISO_STAMP.exec(v.trim())?.[1] ?? "") : "";
          if (day && isDate(day)) docDates[k] = day;
          else docWarnings.push({ line: fmLine(k), message: `frontmatter ${k} "${shown(v)}" ignored, write a real date as YYYY-MM-DD` });
        }
        if (obj.repos !== undefined) {
          const bad = (why: string) => docWarnings.push({ line: fmLine("repos"), message: `frontmatter repos ${why}` });
          if (!obj.repos || typeof obj.repos !== "object" || Array.isArray(obj.repos)) bad("ignored, write it as a map of repo name to a path");
          else {
            const entries = Object.entries(obj.repos as Record<string, unknown>);
            if (entries.length > REPOS_MAX) bad(`has ${entries.length} entries: only the first ${REPOS_MAX} are used`);
            for (const [name, entry] of entries.slice(0, REPOS_MAX)) {
              // A repo is a path, or `{ path, url }` where url is a link template for its citations (https, with {path} {start} {end}).
              const obj2 = entry !== null && typeof entry === "object" && !Array.isArray(entry) ? (entry as Record<string, unknown>) : undefined;
              const path = obj2 ? obj2.path : entry;
              if (obj2 && obj2.url !== undefined) {
                const t = repoUrlTemplate(obj2.url);
                if (t && isRepoName(name)) (repoUrls ??= {})[name] = t;
                else bad(`entry "${shown(name)}" url ignored: write an https address with {path}, and {start} or {end} if you want them (at most ${URL_TEMPLATE_MAX} characters)`);
              }
              if (!isRepoName(name)) bad(`entry "${shown(name)}" ignored: a repo name is letters, digits, - and _ (at most ${REPO_NAME_MAX})`);
              else if (typeof path !== "string" || path.trim() === "" || path.length > 500 || /[\u0000-\u001f\u007f]/.test(path)) bad(`entry "${name}" ignored: its path must be one line of text, at most 500 characters`);
              else (repos ??= {})[name] = path.trim();
            }
          }
        }
        if (obj.verified_by !== undefined || obj.verified_on !== undefined || obj.review_by !== undefined) {
          // A stamp a person wrote with docto verify. All of it reads, or none of it does: half a stamp says nothing.
          const day = (v: unknown) => (v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString().slice(0, 10) : typeof v === "string" && isDate(v.trim()) ? v.trim() : "");
          const on = day(obj.verified_on), until = day(obj.review_by);
          const by = typeof obj.verified_by === "string" ? obj.verified_by.trim() : "";
          const why = !on ? "verified_on is not a real date written YYYY-MM-DD" : !until ? "review_by is not a real date written YYYY-MM-DD" : until < on ? "review_by is before verified_on" : obj.verified_by !== undefined && badName(by) ? `verified_by ${badName(by)}` : "";
          if (why) docWarnings.push({ line: fmLine(obj.verified_on === undefined || on ? "review_by" : "verified_on"), message: `frontmatter verification ignored: ${why}. Stamp it again with ${CMD} verify <file.md>` });
          else verified = { ...(by ? { by } : {}), on, until };
        }
        if (obj["refs-stale-days"] !== undefined) {
          const v = obj["refs-stale-days"];
          if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 3650) refsStaleDays = v;
          else docWarnings.push({ line: fmLine("refs-stale-days"), message: `frontmatter refs-stale-days "${shown(v)}" ignored, write a whole number of days from 1 to 3650` });
        }
        if (obj.excerpts !== undefined) {
          if (typeof obj.excerpts === "boolean") excerpts = obj.excerpts;
          else docWarnings.push({ line: fmLine("excerpts"), message: `frontmatter excerpts "${shown(obj.excerpts)}" ignored, write true or false` });
        }
        if (Array.isArray(obj.sections)) {
          declaredSections = [];
          for (const s of obj.sections) {
            const sec = s as Record<string, unknown> | null;
            if (sec && typeof sec.id === "string" && typeof sec.title === "string") {
              declaredSections.push({ id: sec.id, title: sec.title });
            } else {
              err(1, "frontmatter sections must each have string id and title");
            }
          }
        }
      }
    } catch (e) {
      err(1, `invalid frontmatter YAML: ${(e as Error).message}`);
    }
  }

  const masked = maskFencedColons(body);
  // Counted again with fenced code included. The line scanner and the parser can disagree about what is fenced, so
  // text that is over a limit on this stricter count gets a short parse budget, and the tree is checked after.
  const doubt = markdownProblem(source, "the doc", { fences: false });
  const budgetMs = opts.budgetMs ?? (doubt ? LIMITS.tightBudgetMs : LIMITS.budgetMs);
  let tree: MdNode;
  try {
    tree = withBudget(() => unified().use(remarkParse).use(remarkDirective).parse(masked) as unknown as MdNode, budgetMs);
  } catch (e) {
    if (!(e instanceof BudgetError)) throw e;
    const cause = doubt ? ` Most likely line ${doubt.line}: ${doubt.message}` : " Something in it has a shape the parser cannot handle: look for long runs of repeated markup and put them in a fenced code block";
    return NOTHING(file, doubt?.line ?? 1, `the markdown took longer than ${budgetMs.toLocaleString("en-US")} ms to parse and was stopped (time budget).${cause}`);
  }
  // The limits again, on the parser's own reading of the text.
  const deep = treeProblem(tree as unknown as TreeNode);
  if (deep) return NOTHING(file, deep.line, `${deep.record ? `${deep.record}: ` : ""}${deep.message}`);
  if (masked !== body) unmask(tree);

  let bodyLines: string[] | undefined;
  const records: DocRecord[] = [];
  const dups: { id: string; line: number; first: number }[] = [];
  const seen = new Map<string, number>();

  for (const node of tree.children ?? []) {
    const line = node.position?.start.line ?? 1;

    if (node.type !== "containerDirective") {
      // Anything outside a record block is an error: the store holds records only.
      if (node.type === "html" && /^\s*<!--[\s\S]*-->\s*$/.test(node.value ?? "")) continue;
      err(line, `content outside a record block (found ${node.type})`);
      continue;
    }

    const name = node.name ?? "";
    if (!oneOf(RECORD_TYPES, name)) {
      err(line, `unknown record type "${name}" (expected one of ${RECORD_TYPES.join(", ")})`);
      continue;
    }
    const type: RecordType = name;
    const attrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(node.attributes ?? {})) {
      if (v !== null && v !== undefined) attrs[k] = v;
    }

    // A key the parser reads last-wins, written twice on the opening line: the reader keeps the last, an edit changes the first. Neither is what was meant.
    const open = (bodyLines ??= body.split("\n"))[line - 1] ?? "";
    const span = attrBraces(open);
    if (span) {
      const keys = new Set<string>();
      for (const t of attrTokens(open.slice(span.open + 1, span.close))) {
        if (t.key === "" || t.key === "class" || t.key[0] === "#" || t.key[0] === ".") continue;
        if (keys.has(t.key)) { err(line, `${plainMsg(attrs.id ?? type).slice(0, 60)}: the attribute ${t.key} is written more than once on the opening line: keep one`); break; }
        keys.add(t.key);
      }
    }
    const id = attrs.id;
    if (!id) {
      err(line, `${type} is missing required attribute "id"`);
      continue;
    }
    const firstSeen = seen.get(id);
    if (firstSeen !== undefined) {
      dups.push({ id, line, first: firstSeen });
      continue;
    }
    seen.set(id, line);

    const section = attrs.section;
    if (!section) err(line, `${id}: missing required attribute "section"`);

    // audience, depth and lens no longer decide who sees a record, so an unknown value is a check warning, never a parse error.
    const warnAttr = (message: string) => docWarnings.push({ line, message: `${id}: ${plainMsg(message).slice(0, 200)}`, rule: "attribute-bad-value" });
    let audience: Audience[] = type === "evidence" ? AUDIENCES.filter((l) => l !== "vis") : [...AUDIENCES];
    if (attrs.audience !== undefined) {
      const parts = attrs.audience.split(",").map((s) => s.trim()).filter(Boolean);
      const good = parts.filter((p) => oneOf(AUDIENCES, p)) as Audience[];
      if (good.length !== parts.length || parts.length === 0) warnAttr(`unknown audience "${attrs.audience}" read as the default (use ${AUDIENCES.join(", ")}, comma separated)`);
      if (good.length > 0) audience = [...new Set(good)];
    }

    const depthRaw = attrs.depth ?? "detail";
    if (!oneOf(DEPTHS, depthRaw)) warnAttr(`unknown depth "${depthRaw}" read as detail (use ${DEPTHS.join(", ")})`);
    const visRaw = attrs.visibility ?? "shown";
    if (!oneOf(VISIBILITIES, visRaw)) err(line, `${id}: invalid visibility "${visRaw}" (use ${VISIBILITIES.join(", ")})`);
    const statusRaw = attrs.status ?? "approved";
    if (!oneOf(STATUSES, statusRaw)) err(line, `${id}: invalid status "${statusRaw}" (use ${STATUSES.join(", ")})`);

    // Separate the label paragraph from the body.
    const kids = node.children ?? [];
    const labelNode = kids.find((c) => c.data?.directiveLabel === true);
    const bodyKids = kids.filter((c) => c !== labelNode);
    let label: string | undefined;
    if (labelNode?.position?.start.offset !== undefined && labelNode.position.end.offset !== undefined) {
      const raw = body.slice(labelNode.position.start.offset, labelNode.position.end.offset).trim();
      // The node's position can include the surrounding [ ] of :::name[label].
      label = raw.startsWith("[") && raw.endsWith("]") ? raw.slice(1, -1).trim() : raw;
    }
    // A record does not hold records: a block or leaf directive inside the text is a line that started with :: (a list
    // number or quote mark in front does not stop it). Refused here, so no edit or hand edit can leave one.
    const stack = [...bodyKids];
    let nested: MdNode | undefined;
    while (stack.length && !nested) {
      const k = stack.pop() as MdNode;
      if (k.type === "containerDirective" || k.type === "leafDirective") nested = k;
      else if (k.children) stack.push(...k.children);
    }
    if (nested) err(nested.position?.start.line ?? line, `${id}: a record block is nested inside this record's text (a line starting :: opens one): put the colons in backticks or take them out`);
    const first = bodyKids[0]?.position?.start.offset;
    const last = bodyKids[bodyKids.length - 1]?.position?.end.offset;
    const text = first !== undefined && last !== undefined ? body.slice(first, last).trim() : "";

    const record: DocRecord = {
      id,
      type,
      section: section ?? "",
      audience,
      depth: oneOf(DEPTHS, depthRaw) ? depthRaw : "detail",
      visibility: oneOf(VISIBILITIES, visRaw) ? visRaw : "shown",
      status: oneOf(STATUSES, statusRaw) ? statusRaw : "approved",
      body: text,
      extra: {},
      line,
      endLine: node.position?.end.line ?? line,
    };
    if (label) record.label = label;

    const known = new Set(["id", "section", "audience", "depth", "visibility", "status", "for", "lens", "caption", "refs", "cites", "ticket-status", "refs-checked"]);
    for (const [k, v] of Object.entries(attrs)) if (!known.has(k)) record.extra[k] = v;

    if (type === "answer" && attrs.cites) {
      const cites = [...new Set(attrs.cites.split(/[\s,]+/).filter(Boolean))];
      if (cites.length) record.cites = cites;
    }

    if (attrs.refs !== undefined) {
      const refs: Ref[] = [];
      for (const tok of attrs.refs.split(/[\s]+/).filter(Boolean)) {
        const res = parseRef(tok);
        if (typeof res === "string") err(line, `${id}: ${res}`);
        else refs.push(res);
      }
      if (refs.filter((f) => f.kind === "doc").length > DOC_REFS_PER_RECORD) err(line, `${id}: a record holds at most ${DOC_REFS_PER_RECORD} doc refs`);
      if (refs.length > 0) record.refs = refs;
    }

    // The status shown on a ticket chip is whatever the author wrote. Nothing is ever fetched.
    const tstatus = attrs["ticket-status"];
    if (tstatus !== undefined && tstatus !== "") {
      const tickets = (record.refs ?? []).filter((f) => f.kind === "ticket");
      const tbad = (m: string) => err(line, `${id}: ticket-status ${m}`);
      const tids = tickets.map((t) => t.id as string);
      if (tickets.length === 0) tbad("needs a ticket in refs (ticket:provider:ID@https://...)");
      else if (HIDDEN.test(tstatus)) tbad("must not hold control or direction characters");
      else if (!tstatus.split(",").map((s) => s.trim()).filter(Boolean).every((s) => (tickets.length > 1 ? s.includes("=") : tids.some((t) => s.startsWith(`${t}=`))))) {
        if (tstatus.length > 40) tbad("is over 40 characters");
        else if (tickets.length > 1) tbad(`names no ticket and there are ${tickets.length}: write ${tids.map((t) => `${t}=...`).join(", ")}`);
        else (tickets[0] as Ref).status = tstatus.trim();
      } else {
        for (const part of tstatus.split(",").map((s) => s.trim()).filter(Boolean)) {
          const eq = part.indexOf("=");
          const [tid, st] = [part.slice(0, Math.max(eq, 0)).trim(), part.slice(eq + 1).trim()];
          const t = tickets.find((x) => x.id === tid);
          if (eq < 0 || !t) tbad(`names "${(eq < 0 ? part : tid).slice(0, 40)}", which is not a ticket in refs (${tids.join(", ")})`);
          else if (st.length > 40) tbad(`for ${tid} is over 40 characters`);
          else if (st) t.status = st;
        }
      }
    }

    // The refresh pass's date: the agent re-read the links on this day. Filing only, never fetched or checked against anything.
    const rc = attrs["refs-checked"];
    if (rc !== undefined && rc !== "") {
      if (!isDate(rc)) err(line, `${id}: refs-checked "${rc.slice(0, 20)}" is not a real date written YYYY-MM-DD`);
      else record.refsChecked = rc;
    }

    if (type === "evidence") {
      if (!attrs.for) err(line, `${id}: evidence needs a "for" attribute naming the record it supports`);
      else record.for = attrs.for;
    }
    if (type === "summary") {
      if (attrs.lens === undefined) { /* a summary without lens= is the one view's summary */ }
      else if (!oneOf(AUDIENCES, attrs.lens)) warnAttr(`unknown lens "${attrs.lens}" ignored (use ${AUDIENCES.join(", ")})`);
      else record.lens = attrs.lens;
    }
    if (type === "decision") {
      // Attributes sit on the opening line, so every error here carries that line.
      const d: DecisionMeta = { state: "made" };
      if (attrs.date !== undefined) {
        if (!isDate(attrs.date)) err(line, `${id}: date "${attrs.date}" is not a real date written YYYY-MM-DD`);
        else d.date = attrs.date;
      }
      if (attrs.decided_by !== undefined) {
        const bad = badName(attrs.decided_by);
        if (bad) err(line, `${id}: decided_by ${bad}`);
        else d.by = attrs.decided_by;
      }
      if (attrs.state !== undefined) {
        if (!oneOf(DECISION_STATES, attrs.state)) err(line, `${id}: invalid state "${attrs.state}" (use ${DECISION_STATES.join(", ")})`);
        else d.state = attrs.state;
      }
      if (attrs.source !== undefined) {
        if (!oneOf(SOURCE_KINDS, attrs.source)) err(line, `${id}: invalid source "${attrs.source}" (use ${SOURCE_KINDS.join(", ")})`);
        else d.source = attrs.source;
      }
      if (attrs.url !== undefined) {
        const u = sourceUrl(attrs.url);
        if ("error" in u) err(line, `${id}: url ${u.error}`);
        else if (attrs.source === undefined) err(line, `${id}: url needs a source kind (source=${SOURCE_KINDS.join("|")})`);
        else d.url = u.href;
      }
      if (attrs.supersedes !== undefined) {
        if (!attrs.supersedes) err(line, `${id}: supersedes is empty`);
        else d.supersedes = attrs.supersedes;
      }
      record.decision = d;
      for (const k of DECISION_ATTRS) delete record.extra[k];
    }
    // Body errors carry the line they are on; attribute errors the opening line.
    const bodyLine = bodyKids[0]?.position?.start.line ?? line + 1;
    const intake = (list: IntakeError[]) => { for (const e of list) err(e.at === null ? line : bodyLine + e.at, `${id}: ${e.message}`); };
    if (type === "problem") {
      const res = parseProblem(attrs, text);
      intake(res.errors);
      if (res.data) record.problem = res.data;
      for (const k of ["source", "url", "from", "date"]) delete record.extra[k];
    }
    if (type === "impact") {
      const res = parseImpact(attrs, text);
      intake(res.errors);
      if (res.data) record.impact = res.data;
      for (const k of ["who", "count", "of", "unit", "source", "confidence"]) delete record.extra[k];
    }
    if (type === "options") {
      const res = parseOptions(attrs, text);
      intake(res.errors);
      if (res.data) record.options = { ...res.data, rows: res.data.rows.map((row) => ({ ...row, line: bodyLine + row.line })) };
      if (attrs.caption) record.caption = attrs.caption;
      delete record.extra.chosen;
    }
    if (type === "figure") {
      const res = parseFigure(attrs, text);
      intake(res.errors);
      if (res.data) record.figure = res.data;
      figureCount++;
      if (figureCount > FIGURES_MAX) err(line, `${id}: a doc holds at most ${FIGURES_MAX} figures, this is number ${figureCount}`);
      if (attrs.caption) record.caption = attrs.caption;
      for (const k of ["src", "alt", "captured", "url"]) delete record.extra[k];
    }
    if (type !== "note" && attrs.tone !== undefined) err(line, `${id}: tone= belongs to a note (a callout), not a ${type}`);
    if (type === "note" && attrs.tone !== undefined) {
      // Empty takes the callout off (plain text again): that is how the author sets it back.
      if (attrs.tone !== "") {
        if (!oneOf(NOTE_TONES, attrs.tone)) err(line, `${id}: tone "${plainMsg(attrs.tone).slice(0, 40)}" must be one of ${NOTE_TONES.join(", ")}`);
        else record.tone = attrs.tone;
      }
      delete record.extra.tone;
    }
    if (type === "claim" && attrs.confidence !== undefined) {
      // Empty means "derive it from the evidence": that is how the author takes an override back.
      if (attrs.confidence !== "") {
        if (!/^[1-5]$/.test(attrs.confidence)) err(line, `${id}: confidence "${attrs.confidence.slice(0, 40)}" must be a whole number from 1 to 5`);
        else record.confidence = Number(attrs.confidence);
      }
      delete record.extra.confidence;
    }
    if (type === "conflict") {
      const parts = (attrs.between ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (parts.length !== 2) err(line, `${id}: conflict needs between="id-a,id-b" (the two records that disagree)`);
      else if (parts[0] === parts[1]) err(line, `${id}: conflict "between" names the same record twice`);
      else if (parts.includes(id)) err(line, `${id}: conflict "between" cannot name itself`);
      else record.between = [parts[0] as string, parts[1] as string];
      if (!text) err(line, `${id}: conflict needs text saying what disagrees`);
      delete record.extra.between;
      const meta: NonNullable<DocRecord["conflict"]> = { state: "open" };
      if (attrs.resolved !== undefined) {
        if (!oneOf(CONFLICT_STATES, attrs.resolved)) err(line, `${id}: invalid resolved "${attrs.resolved.slice(0, 40)}" (use ${CONFLICT_STATES.join(", ")})`);
        else meta.state = attrs.resolved;
      }
      if (attrs.note !== undefined && attrs.note.trim() !== "") {
        if (HIDDEN.test(attrs.note)) err(line, `${id}: note must not hold control or direction characters`);
        else if (attrs.note.length > CONFLICT_NOTE_MAX) err(line, `${id}: note is ${attrs.note.length} characters, the limit is ${CONFLICT_NOTE_MAX}`);
        else meta.note = attrs.note.trim();
      }
      record.conflict = meta;
      delete record.extra.resolved;
      delete record.extra.note;
    }
    // The PO kit. Each needs its text (the task, the assumption, the requirement); the state words are the record's own and never the review status.
    if (type === "action" || type === "assumption" || type === "requirement") {
      if (!text) err(line, `${id}: ${type} needs text saying ${type === "action" ? "the task" : type === "assumption" ? "what is being assumed" : "what the work must do"}`);
      const states: readonly string[] = type === "action" ? ACTION_STATES : type === "assumption" ? ASSUMPTION_STATES : REQ_STATES;
      let state: string = type === "assumption" ? "unchecked" : "open";
      if (attrs.state !== undefined) {
        if (!states.includes(attrs.state)) err(line, `${id}: invalid state "${plainMsg(attrs.state).slice(0, 40)}" (use ${states.join(", ")})`);
        else state = attrs.state;
      }
      if (type === "action") {
        const a: NonNullable<DocRecord["action"]> = { state: state as (typeof ACTION_STATES)[number] };
        if (attrs.owner !== undefined) {
          const bad = badName(attrs.owner);
          if (bad) err(line, `${id}: owner ${bad}`);
          else a.owner = attrs.owner;
        }
        if (attrs.due !== undefined) {
          if (!isDate(attrs.due)) err(line, `${id}: due "${plainMsg(attrs.due).slice(0, 40)}" is not a real date written YYYY-MM-DD`);
          else a.due = attrs.due;
        }
        record.action = a;
        for (const k of ["owner", "due", "state"]) delete record.extra[k];
      } else if (type === "assumption") {
        record.assumption = { state: state as (typeof ASSUMPTION_STATES)[number] };
        delete record.extra.state;
      } else {
        const q: NonNullable<DocRecord["requirement"]> = { state: state as (typeof REQ_STATES)[number] };
        if (attrs.priority !== undefined) {
          if (!oneOf(REQ_PRIORITIES, attrs.priority)) err(line, `${id}: invalid priority "${plainMsg(attrs.priority).slice(0, 40)}" (use ${REQ_PRIORITIES.join(", ")})`);
          else q.priority = attrs.priority;
        }
        record.requirement = q;
        for (const k of ["priority", "state"]) delete record.extra[k];
      }
    }
    if (type === "diagram") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "mermaid");
      if (!code || !code.value) err(line, `${id}: diagram needs a fenced \`\`\`mermaid block`);
      else record.mermaid = code.value;
      if (!attrs.caption) err(line, `${id}: diagram needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
    }

    if (type === "flow") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "flow");
      if (!attrs.caption) err(line, `${id}: flow needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      if (!code || !code.value) err(line, `${id}: flow needs a fenced \`\`\`flow block`);
      else {
        const res = parseFlow(code.value);
        // Fence content starts on the line after the opening ``` line.
        const base = code.position?.start.line ?? line;
        if (res.ok) {
          record.flow = res.flow;
          record.flowSource = code.value;
        } else for (const e of res.errors) err(base + e.line, `${id}: ${e.message}`);
      }
    }

    if (type === "sequence") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "sequence");
      if (!attrs.caption) err(line, `${id}: sequence needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      if (!code || !code.value) err(line, `${id}: sequence needs a fenced \`\`\`sequence block`);
      else {
        const res = parseSequence(code.value);
        const base = code.position?.start.line ?? line;
        if (res.ok) {
          record.sequence = res.seq;
          record.sequenceSource = code.value;
        } else for (const e of res.errors) err(base + e.line, `${id}: ${e.message}`);
      }
    }

    if (type === "timeline") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "timeline");
      if (!attrs.caption) err(line, `${id}: timeline needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      if (!code || !code.value) err(line, `${id}: timeline needs a fenced \`\`\`timeline block`);
      else {
        const res = parseTimeline(code.value);
        const base = code.position?.start.line ?? line;
        if (res.ok) {
          record.timeline = res.timeline;
          record.timelineSource = code.value;
        } else for (const e of res.errors) err(base + e.line, `${id}: ${e.message}`);
      }
    }

    if (type === "schema") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "schema");
      if (!attrs.caption) err(line, `${id}: schema needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      if (!code || !code.value) err(line, `${id}: schema needs a fenced \`\`\`schema block`);
      else {
        // The fence's own line is the base, so a table or column error (and lint) points at the line in this file.
        const base = code.position?.start.line ?? line;
        const res = parseSchema(code.value, base);
        if (res.ok) {
          record.schema = res.schema;
          record.schemaSource = code.value;
        } else for (const e of res.errors) err(e.line, `${id}: ${e.message}`);
      }
    }

    if (type === "chart") {
      const code = bodyKids.find((c) => c.type === "code" && c.lang === "csv");
      if (!code || !code.value) err(line, `${id}: chart needs a fenced \`\`\`csv block`);
      if (!attrs.caption) err(line, `${id}: chart needs a "caption" (used as alt text)`);
      else record.caption = attrs.caption;
      const kind = attrs.kind ?? "bar";
      if (!oneOf(CHART_KINDS, kind)) err(line, `${id}: invalid chart kind "${kind}" (use ${CHART_KINDS.join(", ")})`);
      for (const a of ["x", "y", "unit"] as const) if (!attrs[a]) err(line, `${id}: chart needs attribute "${a}"`);
      // series=a,b: more y columns, stacked on y. Only a stacked chart or an area chart has them, and a stacked chart needs them.
      let seriesCols: string[] | undefined;
      if (attrs.series !== undefined) {
        seriesCols = attrs.series.split(",").map((c) => c.trim());
      }
      // The optional extras. Any one of them wrong is an error: a chart is never drawn with half of what was asked for.
      let extrasOk = true;
      const bad = (m: string) => { extrasOk = false; err(line, `${id}: ${m}`); };
      const label = (key: string, needs: "compare" | "overlay", max: number): string | undefined => {
        const v = attrs[key];
        if (v === undefined) return undefined;
        if (attrs[needs] === undefined) { bad(`${key} needs ${needs}=<column>`); return undefined; }
        if (v.length > max) { bad(`${key} is ${v.length} characters, the limit is ${max}`); return undefined; }
        if (!plainLabel(v)) { bad(`${key} must be plain text, with no < or > and no control characters`); return undefined; }
        return v.trim();
      };
      const compareLabel = label("compare-label", "compare", CHART_LABEL_MAX);
      const overlayLabel = label("overlay-label", "overlay", CHART_LABEL_MAX);
      const overlayUnit = label("overlay-unit", "overlay", CHART_UNIT_MAX);
      for (const k of ["compare", "overlay"] as const) if (attrs[k] !== undefined && !plainLabel(attrs[k]!)) bad(`${k} must be plain text, with no < or > and no control characters`);
      const stackKind = kind === "stacked" || kind === "area";
      if (seriesCols) {
        if (!stackKind) bad("series is for kind=stacked or kind=area");
        else if (seriesCols.length > MAX_CHART_SERIES) bad(`series lists ${seriesCols.length} columns, the limit is ${MAX_CHART_SERIES}`);
        else if (seriesCols.some((c) => c.length > 60 || !plainLabel(c))) bad("series names must be plain text of at most 60 characters, with no < or > and no control characters");
      } else if (kind === "stacked") bad("kind=stacked needs series=<columns> (the columns stacked on y; write series=a,b)");
      if (stackKind && attrs.compare !== undefined) bad("compare is for bar, line and dot charts, not stacked or area");
      if (kind === "area" && attrs["min-n"] !== undefined) bad("min-n is for bar, line, dot and stacked charts, not area");
      const notes = bodyKids.find((c) => c.type === "code" && c.lang === "annotations");
      if (code?.value && oneOf(CHART_KINDS, kind) && attrs.x && attrs.y && attrs.unit && extrasOk) {
        const res = parseChart(code.value, attrs.x, attrs.y, { ...(attrs.compare !== undefined ? { compare: attrs.compare } : {}), ...(attrs.overlay !== undefined ? { overlay: attrs.overlay } : {}), ...(attrs.n !== undefined ? { n: attrs.n } : {}), percent: isPercentUnit(attrs.unit), ...(seriesCols ? { series: seriesCols } : {}), ...(kind === "stacked" || (kind === "area" && seriesCols) ? { stack: true } : {}) });
        let minN: number | undefined;
        if (attrs["min-n"] !== undefined) {
          const m = attrs["min-n"];
          if (!/^\d{1,10}$/.test(m) || Number(m) < 1 || Number(m) > MAX_CHART_N) err(line, `${id}: min-n must be a whole number from 1 to ${MAX_CHART_N.toLocaleString("en-US")}`);
          else minN = Number(m);
        }
        const ann = typeof res === "string" || !notes ? [] : parseAnnotations(notes.value ?? "", res.map((x) => x.label));
        const annErrors = ann.filter((a): a is string => typeof a === "string");
        if (typeof res === "string") err(line, `${id}: ${res}`);
        else if (attrs["min-n"] !== undefined && minN === undefined) { /* min-n was refused above */ }
        else if (minN !== undefined && !res.some((x) => x.n !== undefined)) err(line, `${id}: min-n needs an n column with numbers in it (a column called n, or n=<column>)`);
        else if (annErrors.length) for (const m of annErrors) err(notes?.position?.start.line ?? line, `${id}: ${m}`);
        else {
          record.chart = { kind, x: attrs.x, y: attrs.y, unit: attrs.unit, rows: res, ...(attrs.source ? { source: attrs.source } : {}) };
          record.chartSource = code.value;
          if (seriesCols) record.chart.series = seriesCols.map((column) => ({ column }));
          if (attrs.compare !== undefined) record.chart.compare = { column: attrs.compare, label: compareLabel || attrs.compare };
          if (attrs.overlay !== undefined) record.chart.overlay = { column: attrs.overlay, label: overlayLabel || attrs.overlay, unit: overlayUnit ?? "" };
          if (res.some((x) => x.n !== undefined)) record.chart.n = { column: attrs.n ?? "n", ...(minN !== undefined ? { min: minN } : {}) };
          if (ann.length) record.chart.annotations = ann as { label: string; text: string }[];
        }
      }
      for (const k of ["kind", "x", "y", "unit", "source", "compare", "compare-label", "overlay", "overlay-label", "overlay-unit", "n", "min-n", "series"]) delete record.extra[k];
    }

    if (type === "mock") {
      if (!attrs.caption) err(line, `${id}: mock needs a "caption" (used as the frame title)`);
      else record.caption = attrs.caption;
      const fences = bodyKids.filter((c) => c.type === "code").map((c) => ({ lang: c.lang ?? "", meta: c.meta ?? "", value: c.value ?? "" }));
      const res = parseMock(fences, attrs.start, true, attrs.device);
      if (res.ok) record.mock = res.mock;
      else for (const m of res.errors) err(line, `${id}: ${m}`);
      delete record.extra.start;
      delete record.extra.device;
    }

    records.push(record);
  }

  // Cross-record checks, reported at the record's line.
  const ids = new Set(records.map((r) => r.id));
  const diagramIds = new Set(records.filter((r) => r.type === "diagram").map((r) => r.id));
  const recById = new Map(records.map((r) => [r.id, r]));
  for (const r of records) {
    // A link to a step of a mock, [text](#mock-id.3): the mock and the step must exist. The line is each link's own.
    const seenAt = new Map<string, number>();
    for (const l of stepLinks(r)) {
      const nth = (seenAt.get(l.raw) ?? 0) + 1;
      seenAt.set(l.raw, nth);
      let at = -1;
      for (let k = 0; k < nth; k++) at = r.body.indexOf(`](#${l.raw})`, at + 1);
      const where = r.line + 1 + (at < 0 ? 0 : r.body.slice(0, at).split("\n").length - 1);
      const show = (t: string) => t.replace(/[^\w.-]/g, "?").slice(0, 80);
      const exact = recById.get(l.mock);
      const loose = exact ?? [...recById.values()].find((x) => x.id.toLowerCase() === l.mock.toLowerCase() && l.mock !== "");
      if (l.mock === "") { err(where, `${r.id}: the link to #${show(l.raw)} needs a mock id before the dot, like #m1.2`); continue; }
      if (!exact && loose) { err(where, `${r.id}: the link to #${show(l.raw)}: mock ids are case sensitive, the mock is ${loose.id}`); continue; }
      if (!exact) continue; // no record has that id: the link-dead warning says so
      if (exact.type !== "mock") { err(where, `${r.id}: the link to #${show(l.raw)} is not a mock: only a mock record has steps`); continue; }
      if (!exact.mock) continue; // the mock itself failed to parse: its own error is the one to fix
      const n = exact.mock.screens.length;
      if (l.step === "") err(where, `${r.id}: the link to #${show(l.raw)} needs a step after the dot (1 to ${n}, or a screen id: ${exact.mock.screens.map((s) => s.id).join(", ")})`);
      else if (!/^[\w-]+$/.test(l.step) || !stepNumber(exact.mock, l.step)) err(where, `${r.id}: the link to step "${show(l.step)}" is not a step of mock ${l.mock} (it has ${n} step${n === 1 ? "" : "s"}: 1 to ${n}, or a screen id: ${exact.mock.screens.map((s) => s.id).join(", ")})`);
    }
    if (r.mock) {
      for (const t of externalSends(r.mock)) {
        if (!diagramIds.has(t)) err(r.line, `${r.id}: data-sends "${t}" is not a flow in this mock or a diagram record`);
      }
    }
    if (r.flow) {
      for (const t of Object.values(r.flow.links)) {
        if (!ids.has(t)) err(r.line, `${r.id}: link "${t}" is not a record in this doc`);
      }
    }
    for (const trace of r.mock?.traces ?? []) {
      for (const t of Object.values(trace.flow.links)) {
        if (!ids.has(t)) err(r.line, `${r.id}: link "${t}" is not a record in this doc`);
      }
    }
    if (r.sequence) {
      for (const t of Object.values(r.sequence.links)) {
        if (!ids.has(t)) err(r.line, `${r.id}: link "${t}" is not a record in this doc`);
      }
    }
    if (r.chart?.source !== undefined && !ids.has(r.chart.source)) {
      err(r.line, `${r.id}: chart "source" points at unknown id "${r.chart.source}"`);
    }
    for (const c of r.cites ?? []) {
      if (!ids.has(c)) err(r.line, `${r.id}: "cites" points at unknown id "${c}"`);
    }
    for (const t of r.between ?? []) {
      if (!ids.has(t)) err(r.line, `${r.id}: conflict "between" points at unknown id "${t}"`);
      // A hidden record is never rendered, so a card must not be able to name it.
      else if (records.find((x) => x.id === t)?.visibility === "hidden") err(r.line, `${r.id}: conflict "between" names hidden record "${t}" (a hidden record is never shown, so it cannot be one side of a card)`);
    }
    for (const row of r.options?.rows ?? []) {
      if (row.decision === undefined) continue;
      const t = records.find((x) => x.id === row.decision);
      if (!t) err(row.line, `${r.id}: row ${row.key}: decision "${row.decision}" is not a record in this doc`);
      else if (t.type !== "decision") err(row.line, `${r.id}: row ${row.key}: decision "${row.decision}" is a ${t.type}, it must be a decision`);
    }
    if (r.for !== undefined && !ids.has(r.for)) {
      err(r.line, `${r.id}: "for" points at unknown id "${r.for}"`);
    } else if (r.type === "evidence" && r.for !== undefined && records.find((x) => x.id === r.for)?.type === "note") {
      // A note is plain writing, not a claim: it has no sources group, so evidence under it would be the chip a note never has.
      err(r.line, `${r.id}: evidence cannot support a note ("${plainMsg(r.for).slice(0, 60)}"): a note is plain text, make it a claim to back it`);
    }
  }

  // supersedes: must name another decision, and the chain must not loop.
  const byId = new Map(records.map((r) => [r.id, r]));
  for (const r of records) {
    const s = r.decision?.supersedes;
    if (s === undefined) continue;
    const target = byId.get(s);
    let bad: string | null = null;
    if (s === r.id) bad = `${r.id}: a decision cannot supersede itself`;
    else if (!target) bad = `${r.id}: "supersedes" points at unknown id "${s}"`;
    else if (target.type !== "decision") bad = `${r.id}: "supersedes" must name a decision, "${s}" is a ${target.type}`;
    if (bad) {
      err(r.line, bad);
      delete r.decision!.supersedes;
    }
  }
  for (const r of records) {
    if (!r.decision?.supersedes) continue;
    const path = [r.id];
    let cur: string | undefined = r.decision.supersedes;
    while (cur !== undefined && cur !== r.id && !path.includes(cur)) {
      path.push(cur);
      cur = byId.get(cur)?.decision?.supersedes;
    }
    if (cur === r.id) err(r.line, `${r.id}: "supersedes" makes a cycle (${[...path, r.id].join(" -> ")})`);
  }

  let sections: DocSection[];
  if (declaredSections) {
    sections = declaredSections;
    const known = new Set(sections.map((s) => s.id));
    for (const r of records) {
      if (r.section && !known.has(r.section)) {
        err(r.line, `${r.id}: section "${r.section}" is not declared in frontmatter`);
      }
    }
  } else {
    const order: string[] = [];
    for (const r of records) if (r.section && !order.includes(r.section)) order.push(r.section);
    sections = order.map((id) => ({ id, title: id }));
  }

  // Both places are named, with the command that gives the second its own id (one no record here uses).
  const takenIds = new Set(seen.keys());
  for (const d of dups) {
    const free = nextFreeId(d.id, takenIds);
    takenIds.add(free);
    err(d.line, `duplicate id "${d.id}": line ${d.first} and line ${d.line} both use it. Give the second its own id: ${CMD} rename-id ${file} ${d.id} ${free} --line ${d.line}`);
  }
  errors.sort((a, b) => a.line - b.line);
  const doc: Doc = { title, sections, records, ...(docStatus ? { status: docStatus } : {}), ...(docType ? { type: docType } : {}), ...(docAsk ? { ask: docAsk } : {}), ...docDates, ...(repos ? { repos } : {}), ...(repoUrls ? { repoUrls } : {}), ...(excerpts !== undefined ? { excerpts } : {}), ...(refsStaleDays !== undefined ? { refsStaleDays } : {}), ...(verified ? { verified } : {}), ...(docWarnings.length ? { warnings: docWarnings } : {}) };
  return { doc, errors };
}
