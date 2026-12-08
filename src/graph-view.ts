// Record graph view: the shared dagre SVG from flow-view, fed by buildGraph. Build-time layout, no extra dependency.
import type { Flow, FlowEdgeStyle, FlowShape } from "./flow.js";
import { flowSvg } from "./flow-view.js";
import { layoutFlow } from "./flow-layout.js";
import { EDGE_KINDS, type EdgeKind, type RecordGraph } from "./graph.js";
import { RECORD_TYPES, type RecordType } from "./records.js";
import { CMD } from "./brand.js";

/** Fewer drawn links than this and the graph says nothing the records do not, so the panel stays out of the page. */
export const MIN_GRAPH_EDGES = 4;
export const MAX_GRAPH_NODES = 400;
export const MAX_GRAPH_EDGES = 1200;
/** The tallest frame the graph is drawn in, and the width a frame has in a wide page: the two a drawing is fitted to. */
export const GRAPH_MAX_H = 1400;
const GRAPH_FRAME_W = 880;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const EDGE_STYLE: Record<EdgeKind, FlowEdgeStyle> = { evidence: "solid", link: "solid", source: "solid", cite: "dotted", ref: "dotted", conflict: "dotted", supersedes: "solid" };
const TYPE_LABEL = (t: RecordType) => t[0]!.toUpperCase() + t.slice(1);

/** Words for one edge seen from the record that carries it (out) or the one it points at (in). */
const PHRASE: Record<EdgeKind, { out: string; in: string }> = {
  evidence: { out: "Supports", in: "Supported by" },
  link: { out: "Links to", in: "Linked from" },
  source: { out: "Draws from", in: "Source for" },
  cite: { out: "Cites", in: "Cited by" },
  ref: { out: "Mentions", in: "Mentioned by" },
  conflict: { out: "Sets against", in: "In conflict" },
  supersedes: { out: "Replaces", in: "Replaced by" },
};

/** Shape is a second cue beside colour (the muted dark tokens, and claim vs drawn records, sit close in hue). */
const SHAPE: Partial<Record<RecordType, FlowShape>> = { evidence: "round", diagram: "pill", flow: "pill", sequence: "pill", timeline: "pill", chart: "pill", schema: "pill", mock: "pill" };
const shapeOf = (t: RecordType): FlowShape => SHAPE[t] ?? "box";

/** A short node title: markdown marks dropped, whole words, at most two lines of LINE chars (the last cut with an ellipsis). */
const LINE = 24;
export function shortTitle(raw: string): string {
  const words = raw.replace(/[`*#>\[\]]|\(#[^)]*\)/g, "").replace(/(^|\s)_+|_+(?=\s|$)/g, "$1").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  let i = 0;
  for (; i < words.length && lines.length < 2; i++) {
    let w = words[i] as string;
    if (w.length > LINE) w = w.slice(0, LINE - 1) + "…";
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= LINE) cur += " " + w;
    else if (lines.length === 0) { lines.push(cur); cur = w; }
    else break;
  }
  if (cur) lines.push(cur);
  if (i < words.length && !lines[lines.length - 1]!.endsWith("…")) {
    const last = lines[lines.length - 1] as string;
    lines[lines.length - 1] = (last.length > LINE - 1 ? last.slice(0, LINE - 1).trimEnd() : last) + "…";
  }
  return lines.join("\n");
}

/**
 * Evidence that only supports a claim is not drawn: its claim carries a count instead. Returns the edges left to draw and the counts.
 * `counts` is approved evidence only, the same evidence the claim's ring counts; `pending` is the rest, named as pending.
 */
export function collapseEvidence(g: RecordGraph): { edges: RecordGraph["edges"]; counts: Map<string, number>; pending: Map<string, number> } {
  const type = new Map(g.nodes.map((n) => [n.id, n.type]));
  const status = new Map(g.nodes.map((n) => [n.id, n.status]));
  const pending = new Map<string, number>();
  // Plain evidence: every link it has is its own "evidence for". One pass over the links marks the rest (asking
  // every link about every evidence record was quadratic).
  const linked = new Set<string>();
  for (const e of g.edges) {
    if (e.kind !== "evidence") linked.add(e.from);
    if (e.to !== e.from || e.kind !== "evidence") linked.add(e.to);
  }
  const plain = new Set(g.nodes.filter((n) => n.type === "evidence" && !linked.has(n.id)).map((n) => n.id));
  const counts = new Map<string, number>();
  const edges = g.edges.filter((e) => {
    if (e.kind === "evidence" && plain.has(e.from) && type.get(e.to) !== "evidence") {
      const into = status.get(e.from) === "approved" ? counts : pending;
      into.set(e.to, (into.get(e.to) ?? 0) + 1);
      return false;
    }
    return true;
  });
  return { edges, counts, pending };
}

/** The line under a claim's title: "2 evidence", "1 evidence, 1 pending", "1 evidence pending". Empty when it has none. */
export function evidenceCountLabel(approved: number, pending: number): string {
  if (approved && pending) return `${approved} evidence, ${pending} pending`;
  if (approved) return `${approved} evidence`;
  return pending ? `${pending} evidence pending` : "";
}

/** The graph as a Flow, so layout and drawing are the flow code. Plain evidence is not drawn; its claim carries a count under the title. Records with no drawn link and no evidence are left out. */
function toFlow(g: RecordGraph, edges: RecordGraph["edges"], counts: Map<string, number>, pending: Map<string, number>): Flow {
  const used = new Set(edges.flatMap((e) => [e.from, e.to]));
  const nodes = g.nodes.filter((n) => used.has(n.id) || counts.has(n.id) || pending.has(n.id));
  return {
    dir: "LR",
    nodes: nodes.map((n, i) => {
      const c = evidenceCountLabel(counts.get(n.id) ?? 0, pending.get(n.id) ?? 0);
      const t = shortTitle(n.title) || n.id;
      return { id: n.id, label: c ? `${t}\n${c}` : t, shape: shapeOf(n.type), line: i + 1 };
    }),
    edges: edges.map((e, i) => ({ from: e.from, to: e.to, style: EDGE_STYLE[e.kind], line: i + 1 })),
    groups: [],
    links: Object.fromEntries(nodes.map((n) => [n.id, n.id])),
  };
}

/** The collapsible panel for one lens. Empty when fewer than MIN_GRAPH_EDGES links would be drawn (evidence links are counted on claims, not drawn). */
export function graphPanelHtml(g: RecordGraph, lens: string): string {
  const { edges, counts, pending } = collapseEvidence(g);
  if (edges.length < MIN_GRAPH_EDGES) return "";
  // Past this size the drawing is unreadable and the layout is slow (and recursive: 9,000 chained records ran it out
  // of stack). The per-record connection lists still show every link.
  if (g.nodes.length > MAX_GRAPH_NODES || edges.length > MAX_GRAPH_EDGES) return "";
  const flow = toFlow(g, edges, counts, pending);
  const nRecords = flow.nodes.length;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const isPending = (id: string) => byId.get(id)!.status !== "approved";
  // A record nobody approved is drawn with a dashed outline, the same sign its tab carries in the doc.
  const nodeClass = Object.fromEntries(flow.nodes.map((n) => [n.id, `gk-${byId.get(n.id)!.type}${isPending(n.id) ? " gp-pend" : ""}`]));
  const nodeTitle = Object.fromEntries(flow.nodes.map((n) => [n.id, `${TYPE_LABEL(byId.get(n.id)!.type)}${isPending(n.id) ? " (needs your review)" : ""}: ${byId.get(n.id)!.title}`]));
  const nPending = flow.nodes.filter((n) => isPending(n.id)).length;
  const pendNote = nPending ? `, ${nPending} ${nPending === 1 ? "needs" : "need"} your review` : "";
  const edgeClass = edges.map((e) => `ge-${e.kind}`);
  // Left to right or top to bottom, whichever the frame shows larger: a wide drawing and a tall one fit the same frame very differently.
  const across = layoutFlow(flow);
  const down = layoutFlow({ ...flow, dir: "TD" });
  const fit = (l: { width: number; height: number }) => Math.min(GRAPH_FRAME_W / (l.width || 1), GRAPH_MAX_H / (l.height || 1));
  const layout = fit(down) > fit(across) ? down : across;
  const svg = flowSvg(flow, `Record graph: ${nRecords} records, ${edges.length} links${pendNote}`, `graph-${lens}`, { nodeClass, nodeTitle, edgeClass, fill: true, maxh: GRAPH_MAX_H, layout });
  const types = RECORD_TYPES.filter((t) => flow.nodes.some((n) => byId.get(n.id)!.type === t));
  const kinds = EDGE_KINDS.filter((k) => edges.some((e) => e.kind === k));
  const legend =
    `<ul class="gp-legend" aria-label="Legend">` +
    types.map((t) => `<li class="gk-${t} gs-${shapeOf(t)}"><span class="gp-sw" aria-hidden="true"></span>${TYPE_LABEL(t)}</li>`).join("") +
    (nPending ? `<li class="gp-pend-k"><span class="gp-sw" aria-hidden="true"></span>Needs your review</li>` : "") +
    `</ul>` +
    `<p class="gp-note">Arrows run from the record that carries the link to the record it points at: ${kinds.map((k) => PHRASE[k].out.toLowerCase()).join(", ")}. Dotted arrows are looser (cites, mentions). Select a record to jump to it. The drawing leaves out evidence links (shown as counts); the Connections lists and the ${CMD} graph command show every link.</p>`;
  return (
    `<details class="graph-panel" data-graph="${esc(lens)}"><summary><span class="gp-t">Record graph</span>` +
    `<span class="gp-n">${nRecords} records, ${edges.length} links${pendNote}</span></summary>` +
    `<div class="gp-body">${svg}${legend}<p class="gp-hidden" aria-live="polite"></p></div></details>`
  );
}

/** Per-record list of what it connects to. Plain details and links, so it works without JS. */
type GraphIndex = { byId: Map<string, RecordGraph["nodes"][number]>; out: Map<string, RecordGraph["edges"]>; in: Map<string, RecordGraph["edges"]> };
const INDEX = new WeakMap<RecordGraph, GraphIndex>();

/** The graph by record, built once: this is asked for every record of every lens, and scanning all nodes and edges each time was quadratic. */
function indexOf(g: RecordGraph): GraphIndex {
  let ix = INDEX.get(g);
  if (ix) return ix;
  ix = { byId: new Map(g.nodes.map((n) => [n.id, n])), out: new Map(), in: new Map() };
  for (const e of g.edges) {
    (ix.out.get(e.from) ?? ix.out.set(e.from, []).get(e.from)!).push(e);
    (ix.in.get(e.to) ?? ix.in.set(e.to, []).get(e.to)!).push(e);
  }
  INDEX.set(g, ix);
  return ix;
}

export function connectionsHtml(g: RecordGraph, id: string): string {
  const ix = indexOf(g);
  const { byId } = ix;
  const rows: string[] = [];
  const row = (kind: EdgeKind, dir: "out" | "in", other: string) => {
    const n = byId.get(other);
    if (!n) return;
    rows.push(
      `<li><span class="cn-k">${PHRASE[kind][dir]}</span> <a href="#rec-${esc(other)}" data-jump="${esc(other)}"><span class="cn-id">${esc(other)}</span> ${esc(n.title)}</a></li>`,
    );
  };
  for (const e of ix.out.get(id) ?? []) row(e.kind, "out", e.to);
  for (const e of ix.in.get(id) ?? []) row(e.kind, "in", e.from);
  if (!rows.length) return "";
  return `<details class="conns"><summary>Connections (${rows.length})</summary><ul>${rows.join("")}</ul></details>`;
}

/**
 * The colour token each kind of record is drawn in: the same one its tab uses in the doc. Every record type has one,
 * so no node falls back to the SVG default (black), which is what impact and options nodes did.
 */
export const GRAPH_KIND_TOKEN: Record<RecordType, string> = {
  note: "--k-summary", problem: "--amber", impact: "--k-claim", claim: "--k-claim", evidence: "--k-evidence", decision: "--k-decision", options: "--k-decision",
  figure: "--k-evidence", conflict: "--k-conflict", risk: "--k-risk", term: "--k-term", goal: "--k-goal", action: "--k-action", assumption: "--k-assumption", requirement: "--k-requirement", diagram: "--k-diagram", flow: "--k-diagram",
  sequence: "--k-diagram", timeline: "--k-diagram", chart: "--k-diagram", schema: "--k-diagram", mock: "--k-diagram", summary: "--k-summary", answer: "--k-answer",
};
const KCOLOR = RECORD_TYPES.map((t) => `.gk-${t}{--k:var(${GRAPH_KIND_TOKEN[t]})}`).join("");

export const GRAPH_CSS = `
${KCOLOR}
.graph-panel{margin:8px 0 4px;border-top:1px solid var(--hair);padding-top:4px}
.graph-panel>summary{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;min-height:44px;padding:6px 0;cursor:pointer;list-style:none;font:700 var(--t2)/1.3 var(--sans);letter-spacing:.03em}
.graph-panel>summary::-webkit-details-marker{display:none}
.graph-panel>summary::before{content:"+";width:20px;color:var(--graphite)}
.graph-panel[open]>summary::before{content:"\\2212"}
.gp-n{color:var(--graphite);font-weight:500}
.gp-body{padding:4px 0 12px}
.graph-panel .fl-node rect,.graph-panel .fl-node polygon{stroke:var(--k,var(--graphite));stroke-width:2;fill:color-mix(in oklch,var(--k,var(--graphite)) 18%,var(--paper))}
.graph-panel .fl-node.gp-pend rect,.graph-panel .fl-node.gp-pend polygon{stroke-dasharray:5 3;fill:var(--paper)}
.gp-pend-k .gp-sw{width:20px;border:1.5px dashed var(--ink);background:var(--paper);border-radius:4px}
.graph-panel .fl-node text{font-weight:600;font-size:12px}
.graph-panel .fl-link:focus-visible rect{stroke:var(--blue);stroke-width:3}
.graph-panel .fl-edge path{stroke-width:1.25}
.graph-panel .fl-svg{color:var(--graphite)}
.fl .dgone{display:none}
.gp-legend{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:10px;font:500 var(--t2)/1.3 var(--sans)}
.gp-legend li{display:flex;align-items:center;gap:6px}
.gs-round .gp-sw{border-radius:4px}.gs-pill .gp-sw{border-radius:99px}
.gp-sw{width:12px;height:12px;border:2px solid var(--k,var(--graphite));background:color-mix(in oklch,var(--k,var(--graphite)) 18%,var(--paper))}
.gp-note,.gp-hidden{margin:6px 0 0;max-width:62ch;color:var(--graphite);font:500 var(--t2)/1.45 var(--sans)}
.gp-hidden:empty{display:none}
.conns{margin-top:10px}
.conns>summary{display:inline-flex;align-items:center;min-height:44px;cursor:pointer;color:var(--blue);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em}
.conns ul{display:grid;gap:2px;margin:0 0 6px}
.conns li{font:500 var(--t2)/1.4 var(--sans)}
.conns li{padding:4px 0}
.conns a{color:var(--blue)}
.cn-k{color:var(--graphite);text-transform:uppercase;letter-spacing:.06em;font-size:.85em;margin-right:4px}
.cn-id{font-weight:700;white-space:nowrap;overflow-wrap:normal}
@media print{.graph-panel .fl-node rect,.graph-panel .fl-node polygon,.gp-sw{print-color-adjust:exact;-webkit-print-color-adjust:exact}.graph-panel .fl{max-width:560px}.graph-panel .fl-svg{height:auto!important}.conns:not([open])>ul{display:none}}
`;

/** Parent-side: nodes and edges of records the depth switch has hidden are taken out of the drawing. */
export const GRAPH_SCRIPT = `
function graphDepth(){
  main.querySelectorAll(".graph-panel").forEach(p=>{
    const gone=new Set();
    p.querySelectorAll(".fl-node").forEach(n=>{const r=findRec(n.dataset.id);const g=!r||!!r.closest("[hidden]");n.classList.toggle("dgone",g);if(g)gone.add(n.dataset.id);});
    p.querySelectorAll(".fl-edge").forEach(x=>x.classList.toggle("dgone",gone.has(x.dataset.from)||gone.has(x.dataset.to)));
    // What took them out is said: the depth switch, or the reader's "Show only approved".
    const only=typeof approvedOnly==="function"&&approvedOnly();
    const note=p.querySelector(".gp-hidden");if(note)note.textContent=gone.size?gone.size+" of "+p.querySelectorAll(".fl-node").length+" hidden by the detail level"+(only?" or the approved-only filter":""):"";
  });
}
function graphLinkId(a){
  if(a.dataset.jump)return a.dataset.jump;
  try{return decodeURIComponent(a.getAttribute("href").slice(1));}catch(_){return null;}
}
function graphClick(e){
  // A link to a record, in the Connections list or written in a record body, flashes it instead of changing the hash (the hash picks the lens).
  if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey)return;
  const a=e.target.closest(".conns a[data-jump],.conflict a[data-jump],.opts a[data-jump],.sec-conf[data-jump],.body a[href^='#']");if(!a)return;
  e.preventDefault();
  const id=graphLinkId(a);
  if(id===null){say("Not in this lens");return;}
  // (#mock-id.3): a step of a mock moves the mock, not the page.
  // The step is read as written: a percent-encoded one is no step (the parse refuses it too).
  const raw=a.getAttribute("href")?a.getAttribute("href").slice(1):"";
  if(raw.indexOf(".")>0&&raw.indexOf("%")<0&&typeof mockStepLink==="function"&&mockStepLink(raw))return;
  flashRecord(id,a);
}
main.addEventListener("click",graphClick);
// On paper the doc starts with the problem: the record graph prints only when the reader has it open (print.ts).
`;
