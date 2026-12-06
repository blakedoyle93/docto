// Flow layout: parsed Flow in, positioned boxes and edge paths out. Pure, runs at build time (no dagre in the viewer).
import dagre from "@dagrejs/dagre";
import type { Flow, FlowDir, FlowEdgeStyle, FlowKind, FlowShape } from "./flow.js";

export interface PlacedNode { id: string; label: string; shape: FlowShape; x: number; y: number; w: number; h: number; link?: string; kind?: FlowKind }
/** `below`: one of a there-and-back pair, whose label goes under its line so the two labels do not collide. */
export interface PlacedEdge { from: string; to: string; label?: string; style: FlowEdgeStyle; d: string; lx: number; ly: number; below?: true }

/** Room a kind icon takes at the left of a box. A diamond has none: its corners leave no room. */
export const ICON_W = 22;
/** Half the gap between the two lines of a there-and-back pair. */
const PAIR_GAP = 6;
/** The gap between neighbouring arrows that run from one box to the same other box. */
const PARALLEL_GAP = 14;
export interface PlacedGroup { id: string; title: string; x: number; y: number; w: number; h: number }
export interface FlowLayout { width: number; height: number; nodes: PlacedNode[]; edges: PlacedEdge[]; groups: PlacedGroup[] }

const CHAR_W = 7.4;
const PAD = 12;
const MARGIN = 16;
const RANKDIR: Record<FlowDir, "LR" | "RL" | "TB" | "BT"> = { LR: "LR", RL: "RL", TD: "TB", TB: "TB", BT: "BT" };

const size = (label: string, shape: FlowShape): { w: number; h: number } => {
  const lines = label.split(/\n/);
  const text = Math.max(...lines.map((l) => l.length)) * CHAR_W;
  const w = Math.min(210, Math.max(72, Math.round(text + PAD * 2)));
  const h = 36 + (lines.length - 1) * 18;
  // Diamonds need room for their corners.
  return shape === "diamond" ? { w: Math.round(w * 1.4), h: Math.round(h * 1.5) } : { w, h };
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * `tight` is the phone drawing: arrow labels take no room between boxes (they sit on their arrows, over a halo, and are
 * kept inside the drawing's width), and ranks stand a little further apart to leave the labels a line each.
 */
export function layoutFlow(flow: Flow, tight = false): FlowLayout {
  const g = new dagre.graphlib.Graph({ compound: true, multigraph: true });
  g.setGraph({ rankdir: RANKDIR[flow.dir], nodesep: tight ? 14 : 28, ...(tight ? { edgesep: 6 } : {}), ranksep: tight ? 60 : 48, marginx: MARGIN, marginy: MARGIN });
  g.setDefaultEdgeLabel(() => ({}));
  for (const gr of flow.groups) g.setNode(gr.id, { label: gr.title });
  const icon = (n: { shape: FlowShape; kind?: FlowKind }) => (n.kind && n.shape !== "diamond" ? ICON_W : 0);
  for (const n of flow.nodes) { const { w, h } = size(n.label, n.shape); g.setNode(n.id, { width: w + icon(n), height: h, label: n.label }); };
  for (const gr of flow.groups) if (gr.parent) g.setParent(gr.id, gr.parent);
  for (const n of flow.nodes) if (n.group) g.setParent(n.id, n.group);
  flow.edges.forEach((e, i) => g.setEdge(e.from, e.to, { label: e.label ?? "", width: e.label && !tight ? e.label.length * 6.5 + 8 : 0, height: e.label ? 16 : 0 }, `e${i}`));
  dagre.layout(g);

  // Compound layouts reposition children after edges are routed, so edge.points can be stale.
  // Route from node border to node border instead: straight, always attached to the boxes.
  const nodes: PlacedNode[] = flow.nodes.map((n) => {
    const p = g.node(n.id);
    return { id: n.id, label: n.label, shape: n.shape, x: r1(p.x - p.width / 2), y: r1(p.y - p.height / 2), w: p.width, h: p.height, ...(flow.links[n.id] ? { link: flow.links[n.id] } : {}), ...(icon(n) ? { kind: n.kind } : {}) };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const border = (n: PlacedNode, toward: { x: number; y: number }) => {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    const dx = toward.x - cx, dy = toward.y - cy;
    if (dx === 0 && dy === 0) return { x: cx, y: cy };
    const k = Math.min(dx === 0 ? Infinity : n.w / 2 / Math.abs(dx), dy === 0 ? Infinity : n.h / 2 / Math.abs(dy));
    return { x: cx + dx * k, y: cy + dy * k };
  };
  const drawn = new Set(flow.edges.map((e) => `${e.from}>${e.to}`));
  // Several arrows from one box to the same other box: the k-th of n is moved sideways so they run side by side.
  const total = new Map<string, number>();
  for (const e of flow.edges) total.set(`${e.from}>${e.to}`, (total.get(`${e.from}>${e.to}`) ?? 0) + 1);
  const seen = new Map<string, number>();
  const edges: PlacedEdge[] = flow.edges.map((e) => {
    const pk = `${e.from}>${e.to}`;
    const n = total.get(pk) ?? 1;
    const k = seen.get(pk) ?? 0;
    seen.set(pk, k + 1);
    const a = byId.get(e.from)!, b = byId.get(e.to)!;
    const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const p = border(a, bc), q = border(b, ac);
    // A there-and-back pair would be one line with a head at each end and two labels on top of each other:
    // each arrow moves to its own left, so the two run side by side.
    let below = false;
    // Where along its own left-hand normal the arrow sits: half a pair gap for a there-and-back pair, and the spread for parallel arrows.
    const back = e.from !== e.to && drawn.has(`${e.to}>${e.from}`);
    const shift = (back ? PAIR_GAP : 0) + (k - (n - 1) / 2) * PARALLEL_GAP;
    if (e.from !== e.to && shift !== 0) {
      const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
      const nx = (dy / len) * shift, ny = (-dx / len) * shift;
      p.x += nx; q.x += nx; p.y += ny; q.y += ny;
      below = ny > 0.01 || (Math.abs(ny) <= 0.01 && nx < 0);
    }
    // Labels of arrows that share a pair alternate above and below their lines.
    if (n > 1 && !back) below = k % 2 === 1;
    return { from: e.from, to: e.to, ...(e.label ? { label: e.label } : {}), style: e.style, d: `M${r1(p.x)} ${r1(p.y)}L${r1(q.x)} ${r1(q.y)}`, lx: r1((p.x + q.x) / 2), ly: r1((p.y + q.y) / 2), ...(below ? { below: true as const } : {}) };
  });
  const groups: PlacedGroup[] = flow.groups.map((gr) => {
    const p = g.node(gr.id);
    return { id: gr.id, title: gr.title, x: r1(p.x - p.width / 2), y: r1(p.y - p.height / 2), w: p.width, h: p.height };
  });
  const gr = g.graph();
  const width = Math.ceil(gr.width ?? 0);
  // A label wider than its arrow's place would run off the side: it slides along to stay inside.
  if (tight) for (const e of edges) if (e.label) { const half = Math.min(width / 2, (e.label.length * 6.5) / 2 + 4); e.lx = r1(Math.max(half, Math.min(width - half, e.lx))); }
  return { width, height: Math.ceil(gr.height ?? 0), nodes, edges, groups };
}
