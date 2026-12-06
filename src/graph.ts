// Record graph: how the records in a doc relate. Pure, derived from parsed records only (no network, no model).
import { DEPTHS, recordTitle, type Audience, type DecisionState, type Depth, type Doc, type DocRecord, type RecordType, type Status } from "./records.js";

export const EDGE_KINDS = ["ref", "evidence", "link", "source", "cite", "conflict", "supersedes"] as const;
export type EdgeKind = (typeof EDGE_KINDS)[number];

export interface GraphNode {
  id: string;
  type: RecordType;
  title: string;
  section: string;
  audience: Audience[];
  depth: Depth;
  /** Summary records only: the lens they are written for. */
  lens?: Audience;
  /** Review state: only an approved record counts for anything. */
  status: Status;
  /** Decision only: as written (the view may show it superseded). With its date and who decided, when given. */
  state?: DecisionState;
  date?: string;
  decided_by?: string;
  /** Evidence only: where it says it comes from (src=, else source=). Absent when it names none. */
  src?: string;
}
/** `from` is the record that carries the link, `to` is the record it points at. */
export interface GraphEdge { from: string; to: string; kind: EdgeKind }
export interface RecordGraph { nodes: GraphNode[]; edges: GraphEdge[] }

const BODY_LINK = /\]\(#([^)\s]{1,200})\)/g;

/** Body text with code removed: ``` and ~~~ fences, indented code blocks, inline code and images. */
export function proseOf(body: string): string {
  const out: string[] = [];
  let fence: { ch: string; len: number } | null = null;
  let prevBlank = true, prevCode = false, inList = false;
  for (const line of body.split("\n")) {
    if (fence) {
      const close = new RegExp(`^ {0,3}\\${fence.ch}{${fence.len},}\\s*$`).exec(line);
      if (close) fence = null;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (open) {
      fence = { ch: (open[1] as string)[0] as string, len: (open[1] as string).length };
      prevBlank = false; prevCode = false;
      continue;
    }
    const blank = line.trim() === "";
    const indented = /^( {4,}|\t)/.test(line);
    if (!blank && !indented) {
      if (/^\s*([-*+]|\d+[.)])\s/.test(line)) inList = true;
      else if (prevBlank) inList = false;
    }
    const code: boolean = !blank && indented && !inList && (prevBlank || prevCode);
    if (!code) out.push(line);
    prevCode = code || (blank && prevCode);
    prevBlank = blank;
  }
  return out.join("\n").replace(/`[^`]*`/g, " ").replace(/!\[[^[\]]{0,500}\]\([^)]{0,2000}\)/g, " ");
}

/** Record ids linked from a body as [text](#id), outside code. */
export function bodyRefs(body: string): string[] {
  return [...proseOf(body).matchAll(BODY_LINK)].map((m) => m[1] as string);
}

/** Ids a record points at, by kind. Unknown ids are dropped by the caller. */
export function targets(r: DocRecord): [EdgeKind, string][] {
  const out: [EdgeKind, string][] = [];
  // ref: a markdown link to another record, [text](#record-id), outside code.
  // Problem, impact, options and figure bodies are shown as plain text, so a link written there goes nowhere.
  if (!r.problem && !r.impact && !r.options && !r.figure) for (const m of proseOf(r.body).matchAll(BODY_LINK)) out.push(["ref", m[1] as string]);
  if (r.type === "evidence" && r.for) out.push(["evidence", r.for]);
  if (r.flow) for (const t of Object.values(r.flow.links)) out.push(["link", t]);
  if (r.sequence) for (const t of Object.values(r.sequence.links)) out.push(["link", t]);
  for (const row of r.options?.rows ?? []) if (row.decision) out.push(["link", row.decision]);
  if (r.chart?.source) out.push(["source", r.chart.source]);
  if (r.type === "answer") for (const t of r.cites ?? []) out.push(["cite", t]);
  for (const t of r.between ?? []) out.push(["conflict", t]);
  if (r.decision?.supersedes) out.push(["supersedes", r.decision.supersedes]);
  return out;
}

export function buildGraph(doc: Doc): RecordGraph {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  const index = new Map(live.map((r, i) => [r.id, i]));
  const nodes: GraphNode[] = live.map((r) => ({
    id: r.id,
    type: r.type,
    title: recordTitle(r),
    section: r.section,
    audience: [...r.audience],
    depth: r.depth,
    ...(r.lens ? { lens: r.lens } : {}),
    status: r.status,
    ...(r.type === "decision" ? { state: r.decision?.state ?? "made", ...(r.decision?.date ? { date: r.decision.date } : {}), ...(r.decision?.by ? { decided_by: r.decision.by } : {}) } : {}),
    ...(r.type === "evidence" && (r.extra.src || r.extra.source) ? { src: (r.extra.src || r.extra.source) as string } : {}),
  }));
  const seen = new Set<string>();
  const edges: GraphEdge[] = [];
  for (const r of live) {
    for (const [kind, to] of targets(r)) {
      if (to === r.id || !index.has(to)) continue;
      const key = `${r.id}\0${to}\0${kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: r.id, to, kind });
    }
  }
  const rank = (e: GraphEdge) => [index.get(e.from) as number, index.get(e.to) as number, EDGE_KINDS.indexOf(e.kind)];
  edges.sort((a, b) => {
    const x = rank(a), y = rank(b);
    return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
  });
  return { nodes, edges };
}

export interface GraphFilter { lens?: Audience; maxDepth?: Depth }

/** Same rule as the viewer: in the lens, other lenses' summaries dropped, depth capped. Edges need both ends. */
export function filterGraph(g: RecordGraph, f: GraphFilter): RecordGraph {
  const cap = f.maxDepth ? DEPTHS.indexOf(f.maxDepth) : DEPTHS.length;
  const nodes = g.nodes.filter(
    (n) => (!f.lens || (n.audience.includes(f.lens) && (n.type !== "summary" || n.lens === f.lens))) && DEPTHS.indexOf(n.depth) <= cap,
  );
  const ids = new Set(nodes.map((n) => n.id));
  return { nodes, edges: g.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
}
