import type { MockData } from "./mock.js";
import type { Flow } from "./flow.js";
import type { Sequence } from "./sequence.js";
import type { Timeline } from "./timeline.js";

export const RECORD_TYPES = [
  "claim",
  "evidence",
  "decision",
  "risk",
  "term",
  "goal",
  "diagram",
  "flow",
  "sequence",
  "timeline",
  "chart",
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

export const REF_KINDS = ["github", "notion", "slack"] as const;
export type RefKind = (typeof REF_KINDS)[number];

export interface Ref {
  kind: RefKind;
  /** The token as written after "kind:". */
  target: string;
  /** Resolved https link. */
  href: string;
}

export const CHART_KINDS = ["bar", "line", "dot"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

export interface ChartData {
  kind: ChartKind;
  x: string;
  y: string;
  unit: string;
  /** Record id the numbers come from. */
  source?: string;
  rows: { label: string; value: number }[];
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
  /** Summary only: lens this summary is written for. */
  lens?: Audience;
  /** Diagram only: Mermaid source from the fenced block. */
  mermaid?: string;
  /** Flow only: parsed model and the source of the fenced block. */
  flow?: Flow;
  flowSource?: string;
  /** Sequence only: parsed model and the source of the fenced block. */
  sequence?: Sequence;
  sequenceSource?: string;
  /** Timeline only: sorted rows and the source of the fenced block. */
  timeline?: Timeline;
  timelineSource?: string;
  /** Chart only: validated data from the fenced csv block. */
  chart?: ChartData;
  /** Mock only: screens and press-traces. */
  mock?: MockData;
  /** Diagram, flow, sequence, timeline, chart and mock: caption, used as alt text. */
  caption?: string;
  /** Answer only: ids of the records the answer relies on (`cites=`). Ignored on other types. */
  cites?: string[];
  /** Typed links out to GitHub, Notion or Slack. */
  refs?: Ref[];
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

export function formatError(e: ParseError): string {
  return `${e.file}:${e.line}: ${e.message}`;
}

const TITLE_MAX = 140;

function firstLine(md: string): string {
  const line = md.split("\n").find((l) => l.trim() !== "") ?? "";
  const plain = line.replace(/^[#>\-*\s]+/, "").replace(/[*_`]/g, "").trim();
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
  if ((r.type === "diagram" || r.type === "flow" || r.type === "sequence" || r.type === "timeline" || r.type === "chart" || r.type === "mock") && r.caption) return r.caption;
  return firstLine(r.body) || r.id;
}
