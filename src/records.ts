import type { MockData } from "./mock.js";
import type { Flow } from "./flow.js";
import type { Sequence } from "./sequence.js";
import type { Timeline } from "./timeline.js";
import type { Schema } from "./schema.js";

export const RECORD_TYPES = [
  "note",
  "problem",
  "impact",
  "claim",
  "evidence",
  "decision",
  "options",
  "figure",
  "conflict",
  "risk",
  "term",
  "goal",
  "action",
  "assumption",
  "requirement",
  "diagram",
  "flow",
  "sequence",
  "timeline",
  "chart",
  "schema",
  "mock",
  "summary",
  "answer",
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const AUDIENCES = ["po", "eng", "vis"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const DEPTHS = ["summary", "detail", "appendix"] as const;
export type Depth = (typeof DEPTHS)[number];

export const VISIBILITIES = ["shown", "collapsed", "hidden"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const STATUSES = ["draft", "approved", "pending"] as const;
export type Status = (typeof STATUSES)[number];
/** What a reader is shown beside a record that is not approved, on every page that shows one. */
export const REVIEW_LABELS: Record<Status, string> = { pending: "Not reviewed yet", draft: "Draft", approved: "" };

/** Note only: how a callout reads. No `tone` is plain body text. */
export const NOTE_TONES = ["info", "warn", "tip"] as const;
export type NoteTone = (typeof NOTE_TONES)[number];

/** Decision only: where the decision stands. Separate from the review `status` every record has. */
export const DECISION_STATES = ["proposed", "made", "superseded", "rejected"] as const;
export type DecisionState = (typeof DECISION_STATES)[number];

/** Decision only: where the decision was taken. */
export const SOURCE_KINDS = ["slack", "ticket", "notion", "verbal", "meeting", "email", "github", "doc", "recording"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface DecisionMeta {
  /** YYYY-MM-DD. */
  date?: string;
  /** Who decided: plain text, no markup. */
  by?: string;
  /** As written (`state=`), default made. The view marks a decision superseded when another one names it. */
  state: DecisionState;
  source?: SourceKind;
  /** https link to the source. */
  url?: string;
  /** Id of the decision this one replaces. */
  supersedes?: string;
}

/** The PO kit: a task somebody owns, a thing we are taking as true, a thing the work must do. Each has its own state word, and none of them is the review `status` every record has. */
export const ACTION_STATES = ["open", "done", "blocked"] as const;
export type ActionState = (typeof ACTION_STATES)[number];
export interface ActionData {
  /** Who owns it: plain text, no markup. */
  owner?: string;
  /** YYYY-MM-DD, a real day. */
  due?: string;
  /** As written (`state=`), default open. */
  state: ActionState;
}

export const ASSUMPTION_STATES = ["unchecked", "holds", "broken"] as const;
export type AssumptionState = (typeof ASSUMPTION_STATES)[number];
export interface AssumptionData {
  /** As written (`state=`), default unchecked. Evidence points at the assumption with `for=`, as it does at a claim. */
  state: AssumptionState;
}

export const REQ_PRIORITIES = ["must", "should", "could"] as const;
export type ReqPriority = (typeof REQ_PRIORITIES)[number];
export const REQ_STATES = ["open", "met", "dropped"] as const;
export type ReqState = (typeof REQ_STATES)[number];
export interface RequirementData {
  /** `priority=`, no default: lint says when it is missing. */
  priority?: ReqPriority;
  /** As written (`state=`), default open. */
  state: ReqState;
}

/** Conflict only: where the disagreement stands (`resolved=`). Explained: both sides are true and the note says why. */
export const CONFLICT_STATES = ["open", "explained", "resolved"] as const;
export type ConflictState = (typeof CONFLICT_STATES)[number];
export const CONFLICT_NOTE_MAX = 280;

/** Problem only: where the customer's words came from. */
export const PROBLEM_SOURCES = ["slack", "email", "meeting", "ticket", "call", "other"] as const;
export type ProblemSource = (typeof PROBLEM_SOURCES)[number];

export interface ProblemData {
  source: ProblemSource;
  /** https link to the thread, mail, ticket or recording. */
  url?: string;
  /** Who said it: plain text, no markup. */
  from?: string;
  /** YYYY-MM-DD. */
  date?: string;
  /** The customer's words, as written. Shown as text, never as markdown. */
  quote: string;
  /** Follow-up questions (`- [ ] text` lines in the body). */
  questions: { text: string; done: boolean }[];
}

export interface ImpactData {
  /** Who is affected, plain text. */
  who: string;
  /** How many. A whole number. */
  count: number;
  /** Out of how many. */
  of?: number;
  /** What is counted: orders, organisers, GBP. */
  unit: string;
  /** Where the number comes from, free text. */
  source?: string;
  /** How sure the author is, 1 (a guess) to 5 (counted). */
  confidence?: number;
}

export interface OptionRow {
  /** Short key the author picks: A, B, C. */
  key: string;
  title: string;
  /** One value per criterion, in the criteria order. */
  values: string[];
  /** Id of the decision this option became (`decision=id` as the row's last cell). */
  decision?: string;
  /** 1-based line of the row in the source file. */
  line: number;
}

export interface OptionsData {
  criteria: string[];
  rows: OptionRow[];
  /** Key of the winning row. */
  chosen?: string;
}

export interface FigureData {
  /** Path of a raster image, relative to the doc's directory. */
  src: string;
  alt?: string;
  /** Numbered points on the image, x and y in percent of its width and height. */
  hotspots: { x: number; y: number; label: string }[];
  /** `captured=YYYY-MM-DD`: the day the still was taken (a Figma frame, a Loom frame, a dashboard). Filing: a new day never voids an approval, a new image (src) does. Docto fetches nothing. */
  captured?: string;
  /** `url=`: an https link to the design the still was taken from. */
  url?: string;
}

/** What reading a figure's file gave: the image as a data URI, or why it is not shown. */
/** `imageChanged`: an approved figure whose image is not the one a person approved (figure.ts IMAGE_HASH), with the day it was approved ("" when unknown). */
export type FigureLoad = ({ ok: true; mime: string; bytes: number; dataUri: string } | { ok: false; error: string }) & { imageChanged?: string };

/** The doc types `new --template` knows (doc-types.ts holds their skeletons). Listed here so the parser can read `type:` without importing the edit code. */
export const DOC_TYPE_IDS = ["technical", "data-report", "research-brief", "product-brief"] as const;
export type DocTypeId = (typeof DOC_TYPE_IDS)[number];

/** Doc lifecycle, frontmatter `status:`. */
export const DOC_STATUSES = ["researching", "decided", "built", "shipped", "archived"] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

/** Frontmatter verified_by, verified_on, review_by. `by` is left out only where a build took approver names off (--no-approvers). */
export interface Verified {
  by?: string;
  on: string;
  /** The day it should be read again. */
  until: string;
}
export const VERIFY_KEYS = ["verified_by", "verified_on", "review_by"] as const;

/** Days after which a refs-checked day is stale, when the doc sets no refs-stale-days. */
export const REFS_STALE_DAYS = 14;

export const REF_KINDS = ["github", "notion", "slack", "ticket", "doc", "link"] as const;

/** What a `link:` chip is called, from its host: a tool a reader knows by name, else the host itself. Never fetched. */
export function linkName(href: string): string {
  let u: URL;
  try { u = new URL(href); } catch { return "Link"; }
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  const is = (d: string) => h === d || h.endsWith(`.${d}`);
  if (is("docs.google.com")) return "Google Docs";
  if (is("drive.google.com")) return "Google Drive";
  if (is("atlassian.net") && (u.pathname === "/wiki" || u.pathname.startsWith("/wiki/"))) return "Confluence";
  if (is("loom.com")) return "Loom";
  if (is("figma.com")) return "Figma";
  return h.slice(0, 48) || "Link";
}
/** Most `doc:` refs one record holds: each is drawn as a quoted block under it. */
export const DOC_REFS_PER_RECORD = 4;
export const TICKET_PROVIDERS = ["linear", "jira", "github-issue"] as const;
export type TicketProvider = (typeof TICKET_PROVIDERS)[number];
export type RefKind = (typeof REF_KINDS)[number];

export interface Ref {
  kind: RefKind;
  /** The token as written after "kind:". */
  target: string;
  /** Resolved https link. Empty for a doc ref: where its page is depends on the build (cite-doc.ts). */
  href: string;
  /** Doc only: the other doc's path as written, relative to this doc (`doc:plans/holds.md#d-renew`). Its `id` is the record named there. */
  path?: string;
  /** Ticket only: where the ticket lives. */
  provider?: TicketProvider;
  /** Ticket: the ticket's own id, as the author wrote it (ENG-412). Doc: the id of the record in the other doc. */
  id?: string;
  /** Ticket only: status text the author set with ticket-status. Never fetched from the provider. */
  status?: string;
}

export const CHART_KINDS = ["bar", "line", "dot", "stacked", "area"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

export interface ChartData {
  kind: ChartKind;
  x: string;
  y: string;
  unit: string;
  /** Record id the numbers come from. */
  source?: string;
  /** `compare` and `overlay` are set on a row only when its cell holds a number: an empty cell is a gap. */
  rows: { label: string; value: number; compare?: number; overlay?: number; n?: number; series?: (number | undefined)[] }[];
  /** `kind=stacked` and `kind=area` only: the columns after y (`series=a,b`), same unit, stacked on it in this order. A row's `series[i]` is the number in column i, or undefined for an empty cell (it adds nothing to the stack). */
  series?: { column: string }[];
  /** A second series from the same csv, in the same unit, drawn behind the first (`compare=<col>`). */
  compare?: { column: string; label: string };
  /** A second y series on its own scale, drawn as a thin line (`overlay=<col>`). */
  overlay?: { column: string; label: string; unit: string };
  /** Sample size per row (`n=<col>`, or a column called n): whole numbers, an empty cell is none. `min` (`min-n=`) flags a row under it. */
  n?: { column: string; min?: number };
  /** Notes on rows, from the ```annotations fence: `x-label | text`. */
  annotations?: { label: string; text: string }[];
}

export interface DocRecord {
  id: string;
  type: RecordType;
  section: string;
  audience: Audience[];
  depth: Depth;
  visibility: Visibility;
  status: Status;
  /** Optional label written as :::claim[label]{...}. */
  label?: string;
  /** Markdown body of the record, without the label. */
  body: string;
  /** Evidence only: id of the record this supports. */
  for?: string;
  /** Summary only: the lens this summary was written for. Optional; the page draws the po one, else the first. */
  lens?: Audience;
  /** Diagram only: Mermaid source from the fenced block. */
  mermaid?: string;
  /** Flow only: parsed model and the source of the fenced block. */
  flow?: Flow;
  flowSource?: string;
  /** Chart only: the csv as written, for the author's editor. */
  chartSource?: string;
  /** Sequence only: parsed model and the source of the fenced block. */
  sequence?: Sequence;
  sequenceSource?: string;
  /** Timeline only: sorted rows and the source of the fenced block. */
  timeline?: Timeline;
  timelineSource?: string;
  /** Schema only: tables, columns and the marks on them, and the source of the fenced block. The migration cite stays in `extra.migration`. */
  schema?: Schema;
  schemaSource?: string;
  /** Chart only: validated data from the fenced csv block. */
  chart?: ChartData;
  /** Mock only: screens and press-traces. */
  mock?: MockData;
  /** Diagram, flow, sequence, timeline, chart and mock: caption, used as alt text. Options: an optional title. */
  caption?: string;
  /** Answer only: ids of the records the answer relies on (`cites=`). Ignored on other types. */
  cites?: string[];
  /** Decision only: date, who, state, source, supersedes. */
  decision?: DecisionMeta;
  /** Note only: `tone=info|warn|tip` makes it a quiet left-ruled callout. */
  tone?: NoteTone;
  /** Claim only: the author's own confidence, 1 to 5 (`confidence=`). Without it the viewer derives one from the evidence. */
  confidence?: number;
  /** Conflict only: the two records it sets against each other. */
  between?: [string, string];
  /** Conflict only: open, explained or resolved, and a short note saying how. Open when `resolved=` is not written. */
  conflict?: { state: ConflictState; note?: string };
  /** Problem only: the quote, its source and the follow-up questions. */
  problem?: ProblemData;
  /** Impact only: the stat tile. */
  impact?: ImpactData;
  /** Options only: the comparison table. */
  options?: OptionsData;
  /** Figure only: the image and its hotspots. */
  figure?: FigureData;
  /** Action only: owner, due day and state. */
  action?: ActionData;
  /** Assumption only: where the check stands. */
  assumption?: AssumptionData;
  /** Requirement only: priority and whether it is met. */
  requirement?: RequirementData;
  /** Typed links out to GitHub, Notion or Slack. */
  refs?: Ref[];
  /** `refs-checked=YYYY-MM-DD`: the day the agent last re-read this record's tickets, PRs and cited lines through its own connectors (the refresh pass). Filing, like ticket-status: never voids an approval. Docto fetches nothing. */
  refsChecked?: string;
  /** Any other attributes, kept as written. */
  extra: Record<string, string>;
  /** 1-based line of the opening fence in the source file. */
  line: number;
  /** 1-based line of the closing fence. */
  endLine: number;
}

export interface DocSection {
  id: string;
  title: string;
}

export interface Doc {
  title: string;
  sections: DocSection[];
  records: DocRecord[];
  /** Frontmatter `status:` lifecycle. */
  status?: DocStatus;
  /** Frontmatter `type:`: the doc type it was started from (doc-types.ts). The registry says which counts its status line shows. A doc with none shows every count that is not zero. */
  type?: DocTypeId;
  /** Frontmatter `created:` and `shared:`, YYYY-MM-DD. */
  created?: string;
  shared?: string;
  /** Frontmatter `ask:`: one plain line (at most 200 characters) saying why the reader got the doc. Shown under the title. */
  ask?: string;
  /** Frontmatter `repos:`, repo name to a local path (relative to the doc's folder, or absolute): where cite-check finds the code an evidence src cites. */
  repos?: Record<string, string>;
  /** Frontmatter `repos:` entries written `{ path, url }`: a validated https template for a link to the cited code (cite-shape.ts repoUrlTemplate). */
  repoUrls?: Record<string, string>;
  /** Frontmatter `excerpts: true`: records that the doc expects its cited code in the page. It switches nothing on: only `--excerpts` on the command does (excerpt.ts); build and share print a hint when the flag is missing. */
  excerpts?: boolean;
  /** Frontmatter `verified_by:`, `verified_on:`, `review_by:`: a person read the whole doc and stands by it until the review day. Written only by `docto verify` (a person's command); no MCP tool or page route may add or change it. */
  verified?: Verified;
  /** Frontmatter `refs-stale-days:` (1 to 3650): a refs-checked day older than this many days is called stale on the page and by check (refs-stale). Unset: REFS_STALE_DAYS. */
  refsStaleDays?: number;
  /** Frontmatter values the parser ignored (bad status, bad date). Shown by lint, never block a build. */
  warnings?: DocWarning[];
}

export interface DocWarning {
  line: number;
  message: string;
  /** Set on a record attribute the parser read as its default (audience, depth, lens); a frontmatter warning has none. */
  rule?: "attribute-bad-value";
}

export interface ParseError {
  file: string;
  line: number;
  message: string;
}

export interface ParseResult {
  doc: Doc;
  errors: ParseError[];
}

/** A code point that draws nothing or changes how text reads: controls, line and bidi marks, soft hyphen, zero-width space, invisible operators. Not the joiners and variation selectors that emoji and some scripts need (U+200C, U+200D, U+FE00-FE0F), and not tag characters. */
export function isHiddenChar(c: number): boolean {
  return c < 32 || (c >= 127 && c <= 159) || c === 0xad || c === 0x61c || c === 0x180e || c === 0x2028 || c === 0x2029 || c === 0x200b || c === 0x200e || c === 0x200f || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x2064) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff || (c >= 0xe0100 && c <= 0xe01ef);
}

/** Text for a terminal or a tool answer: control characters, escapes and bidi marks from a doc become "?". */
export function plainMsg(s: string): string {
  let out = "";
  for (const ch of s) out += isHiddenChar(ch.codePointAt(0) as number) ? "?" : ch;
  return out;
}

export function formatError(e: ParseError): string {
  return plainMsg(`${e.file}:${e.line}: ${e.message}`);
}

const TITLE_MAX = 140;

const HOLD = "\uE001";

/**
 * Inline markdown as the words a reader sees: a link or image is its text, emphasis marks are dropped where they are
 * marks. What only looks like a mark stays as written: an underscore or asterisk inside a word (HOLD_TTL_SECONDS,
 * payment_intent.succeeded, 2*3), a dunder name (__init__), a glob (*.ts), and everything inside a code span.
 */
export function plainInline(s: string): string {
  const code: string[] = [];
  const hold = (t: string) => `${HOLD}${code.push(t) - 1}${HOLD}`;
  // Every run is bounded (a mark and its closing mark are at most 300 characters apart, on one line), so a very
  // long line costs its length times a constant, never its square.
  return s
    .split(HOLD).join("")
    .replace(/(?<!`)(`{1,3})(?!`)([^`\n]{1,300})\1(?!`)/g, (_m, _ticks: string, inner: string) => hold(inner.trim()))
    .replace(/!?\[([^[\]]{0,500})\]\((?:[^()]|\([^()]{0,200}\)){0,2000}\)/g, "$1")
    .replace(/\[([^[\]]{1,500})\]\[[^[\]]{0,200}\]/g, "$1")
    .replace(/\*\*(?=[^\s*])([^*\n]{0,300}?[^\s*])\*\*/g, "$1")
    .replace(/(?<![\w_])__(?=[^\s_])([^\n]{0,300}?[^\s_])__(?![\w_])/g, (m, inner: string) => (/^\w+$/.test(inner) ? m : inner))
    .replace(/(?<![\w*])\*(?=[^\s*])([^*\n]{0,300}?[^\s*])\*(?![\w*])/g, "$1")
    .replace(/(?<![\w_])_(?=[^\s_])([^\n]{0,300}?[^\s_])_(?![\w_])/g, "$1")
    .replace(/~~(?=[^\s~])([^~\n]{0,300}?[^\s~])~~/g, "$1")
    .replace(/`+/g, "")
    .replace(new RegExp(`${HOLD}(\\d+)${HOLD}`, "g"), (_m, i: string) => code[Number(i)] ?? "");
}

function firstLine(md: string): string {
  // A code fence's opening line ("```sql") is not a title: the first line of code is, when nothing else comes first.
  const line = md.split("\n").find((l) => l.trim() !== "" && !/^\s*(```|~~~)/.test(l)) ?? "";
  const plain = plainInline(line.replace(/^(?:[#>\s]+|[-*+][ \t]+)+/, "")).trim();
  if (plain.length <= TITLE_MAX) return plain;
  // Cut at a word boundary so a collapsed one-liner never ends mid-word.
  const head = plain.slice(0, TITLE_MAX + 1);
  const sp = head.lastIndexOf(" ");
  const cut = (sp > TITLE_MAX / 2 ? head.slice(0, sp) : head.slice(0, TITLE_MAX)).replace(/[\s,;:\-\u2013\u2014(]+$/, "");
  return `${cut}\u2026`;
}

/** Human title of a record: label, caption for drawn records, else the first line of the body. */
export function recordTitle(r: DocRecord): string {
  if (r.label) return r.label;
  if ((r.type === "diagram" || r.type === "flow" || r.type === "sequence" || r.type === "timeline" || r.type === "chart" || r.type === "schema" || r.type === "mock") && r.caption) return r.caption;
  if (r.type === "options" && r.options) {
    if (r.caption) return r.caption;
    const keys = r.options.rows.map((x) => x.key);
    return `Options ${keys.slice(0, -1).join(", ")} and ${keys[keys.length - 1]}`;
  }
  if (r.type === "figure" && r.figure) return r.caption || r.figure.alt || r.figure.src;
  if (r.type === "impact" && r.impact) return `${r.impact.who}: ${r.impact.count.toLocaleString("en-US")}${r.impact.of !== undefined ? ` of ${r.impact.of.toLocaleString("en-US")}` : ""} ${r.impact.unit}`;
  if (r.type === "problem" && r.problem) return firstLine(r.problem.quote) || r.id;
  return firstLine(r.body) || r.id;
}

/** Template text nobody has replaced or approved: a placeholder. Approving a record makes it the author's, whatever its mark says. */
export const isPlaceholder = (r: { status: string; extra?: Record<string, string> }): boolean => r.extra?.template !== undefined && r.status !== "approved";
