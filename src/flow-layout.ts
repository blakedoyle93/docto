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
/** The phone drawing's side lanes: the gap from the node column to the first lane, and between lanes. */
const LANE_GAP = 14;
/** The gap between a lane's line and the box of the label that sits beside it (the words start 4 units further in). */
const LANE_LABEL_GAP = 4;
export interface PlacedGroup { id: string; title: string; x: number; y: number; w: number; h: number }
export interface FlowLayout { width: number; height: number; nodes: PlacedNode[]; edges: PlacedEdge[]; groups: PlacedGroup[] }

const CHAR_W = 7.4;
const PAD = 12;
const MARGIN = 16;
const RANKDIR: Record<FlowDir, "LR" | "RL" | "TB" | "BT"> = { LR: "LR", RL: "RL", TD: "TB", TB: "TB", BT: "BT" };

const size = (label: string, shape: FlowShape): { w: number; h: number } => {
  const lines = label.split(/\n/);
  const text = Math.max(...lines.map((l) => l.length)) * CHAR_W;
  // A box grows to 280 for a long line (R7-4): wrapped to two lines first (wrapBoxLabel), cut past 34 characters after.
  const w = Math.min(280, Math.max(72, Math.round(text + PAD * 2)));
  const h = 36 + (lines.length - 1) * 18;
  // Diamonds need room for their corners.
  return shape === "diamond" ? { w: Math.round(w * 1.4), h: Math.round(h * 1.5) } : { w, h };
};

const r1 = (n: number) => Math.round(n * 10) / 10;
/** An SVG path through the points, moved by dx, dy. */
const pathOf = (ps: { x: number; y: number }[], dx: number, dy: number) => ps.map((v, k) => `${k ? "L" : "M"}${r1(v.x + dx)} ${r1(v.y + dy)}`).join("");

/**
 * `tight` is the phone drawing: arrow labels take no room between boxes (they sit on their arrows, over a halo, and are
 * kept inside the drawing's width), and ranks stand a little further apart to leave the labels a line each.
 * `crop` cuts the drawing to its boxes, groups, arrows and labels plus the margin (a flow record asks for it, so its
 * frame is as tall as the drawing and no taller); without it the size is the one dagre gives.
 */
export function layoutFlow(flow: Flow, tight = false, crop = false): FlowLayout {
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
  type Pt = { x: number; y: number };
  const ends: { p: Pt; q: Pt }[] = [];
  /** Each arrow's drawn points: two for a straight arrow, four for one routed down a side lane. */
  const pts: Pt[][] = [];
  /** A there-and-back pair's arrows: which way along its normal each one moved off the shared line (its outer side). */
  const pairSide = new Map<number, Pt>();
  const edges: PlacedEdge[] = flow.edges.map((e, i) => {
    const pk = `${e.from}>${e.to}`;
    const n = total.get(pk) ?? 1;
    const k = seen.get(pk) ?? 0;
    seen.set(pk, k + 1);
    const a = byId.get(e.from)!, b = byId.get(e.to)!;
    const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const p = border(a, bc), q = border(b, ac);
    ends.push({ p, q });
    pts.push([p, q]);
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
      if (back) pairSide.set(i, { x: nx, y: ny });
    }
    // Labels of arrows that share a pair alternate above and below their lines.
    if (n > 1 && !back) below = k % 2 === 1;
    return { from: e.from, to: e.to, ...(e.label ? { label: e.label } : {}), style: e.style, d: `M${r1(p.x)} ${r1(p.y)}L${r1(q.x)} ${r1(q.y)}`, lx: r1((p.x + q.x) / 2), ly: r1((p.y + q.y) / 2), ...(below ? { below: true as const } : {}) };
  });
  /** Arrows routed down a side lane: which side, and the lane's x. */
  const laneAt = new Map<number, { side: "l" | "r"; x: number }>();
  const nodeBoxes: Box[] = nodes.map((n) => ({ l: n.x, r: n.x + n.w, t: n.y, b: n.y + n.h }));
  // The phone's top-to-bottom drawing: an arrow that goes back up, or one whose straight line would run through a box,
  // leaves its box from the side, runs along a lane outside the node column and comes in from the side, so it crosses
  // no other arrow and no box (r3-polish 6). Back arrows take the left lane, the rest the right; shorter spans sit nearer
  // the column so nested lanes never cross. A side whose way out is blocked by a box in the same row is not used. Cropped
  // drawings only (the crop takes the lanes into the width).
  if (tight && crop && (RANKDIR[flow.dir] === "TB" || RANKDIR[flow.dir] === "BT") && nodes.length) {
    const down = RANKDIR[flow.dir] === "TB";
    const colL = Math.min(...nodeBoxes.map((b) => b.l)), colR = Math.max(...nodeBoxes.map((b) => b.r));
    const hits = (p: Pt, q: Pt, skip: string[]) => nodes.some((n) => {
      if (skip.includes(n.id)) return false;
      for (let t = 0.02; t < 1; t += 0.02) {
        const x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
        if (x > n.x + 1 && x < n.x + n.w - 1 && y > n.y + 1 && y < n.y + n.h - 1) return true;
      }
      return false;
    });
    type Lane = { i: number; side: "l" | "r"; span: number };
    const lanes: Lane[] = [];
    flow.edges.forEach((e, i) => {
      if (e.from === e.to || drawn.has(`${e.to}>${e.from}`) || (total.get(`${e.from}>${e.to}`) ?? 1) > 1) return;
      const a = byId.get(e.from)!, b = byId.get(e.to)!;
      const ay = a.y + a.h / 2, by = b.y + b.h / 2;
      const back = down ? by < ay - 1 : by > ay + 1;
      if (!back && !hits(ends[i]!.p, ends[i]!.q, [e.from, e.to])) return;
      // The way out to each side, at the middle of each box: clear of every other box.
      const clear = (side: "l" | "r") => [a, b].every((n) => {
        const y = n.y + n.h / 2, x0 = side === "l" ? colL - 1 : n.x + n.w, x1 = side === "l" ? n.x : colR + 1;
        return !nodes.some((o) => o !== a && o !== b && o.y < y && o.y + o.h > y && o.x < x1 && o.x + o.w > x0);
      });
      const first = back ? "l" : "r", other = back ? "r" : "l";
      const side = clear(first) ? first : clear(other) ? other : null;
      if (side) lanes.push({ i, side, span: Math.abs(by - ay) });
    });
    for (const side of ["l", "r"] as const) {
      lanes.filter((l) => l.side === side).sort((x, y) => x.span - y.span).forEach((l, k) => {
        const e = flow.edges[l.i]!, a = byId.get(e.from)!, b = byId.get(e.to)!;
        const x = side === "l" ? colL - LANE_GAP * (k + 1) : colR + LANE_GAP * (k + 1);
        const ay = r1(a.y + a.h / 2), by = r1(b.y + b.h / 2);
        const p = { x: side === "l" ? a.x : a.x + a.w, y: ay }, q = { x: side === "l" ? b.x : b.x + b.w, y: by };
        pts[l.i] = [p, { x, y: ay }, { x, y: by }, q];
        ends[l.i] = { p, q };
        laneAt.set(l.i, { side, x });
        const ed = edges[l.i]!;
        ed.d = pathOf(pts[l.i]!, 0, 0);
        delete ed.below;
      });
    }
  }
  const groups: PlacedGroup[] = flow.groups.map((gr) => {
    const p = g.node(gr.id);
    return { id: gr.id, title: gr.title, x: r1(p.x - p.width / 2), y: r1(p.y - p.height / 2), w: p.width, h: p.height };
  });
  const gr = g.graph();
  const width = Math.ceil(gr.width ?? 0);
  // A label wider than its arrow's place would run off the side: it slides along to stay inside.
  // The phone drawing sets its arrow labels at 13.75px, not 12.5px: a character is that much wider there.
  const LABEL_CH = tight ? 7.15 : 6.5;
  const clampX = (label: string, x: number) => { const half = Math.min(width / 2, (label.length * LABEL_CH) / 2 + 4); return Math.max(half, Math.min(width - half, x)); };
  // A label at its arrow's midpoint can land on a box the arrow passes (a rank-skipping arrow over a diamond, mostly on the
  // phone, where labels get no room of their own). It slides along its own arrow to the nearest place clear of every box
  // and every other label; failing that, clear of the boxes only; failing that, it stays at the midpoint.
  const HALO = 3;
  type Box = { l: number; r: number; t: number; b: number };
  const labelBox = (label: string, x: number, y: number, under: boolean): Box => {
    const half = (label.length * LABEL_CH) / 2 + 4;
    return { l: x - half - HALO, r: x + half + HALO, t: (under ? y + 3 : y - 18) - HALO, b: (under ? y + 18 : y - 3) + HALO };
  };
  const meets = (a: Box, b: Box) => a.r > b.l && a.l < b.r && a.b > b.t && a.t < b.b;
  const onBox = (b: Box) => nodeBoxes.some((n) => meets(b, n));
  // A point a fraction t along an arrow's drawn length (a lane arrow is three segments).
  const at = (i: number, t: number) => {
    const ps = pts[i]!, e = edges[i]!;
    const lens = ps.slice(1).map((q, k) => Math.hypot(q.x - ps[k]!.x, q.y - ps[k]!.y));
    let left = lens.reduce((s, l) => s + l, 0) * t, k = 0;
    while (k < lens.length - 1 && left > lens[k]!) { left -= lens[k]!; k++; }
    const p = ps[k]!, q = ps[k + 1]!, f = lens[k] ? left / lens[k]! : 0;
    const x = p.x + (q.x - p.x) * f;
    return { x: tight ? clampX(e.label!, x) : x, y: p.y + (q.y - p.y) * f };
  };
  const boxes = new Map<number, Box>();
  const moving: number[] = [];
  edges.forEach((e, i) => {
    if (!e.label || laneAt.has(i)) return;
    const c = at(i, 0.5);
    e.lx = r1(c.x); e.ly = r1(c.y);
    const b = labelBox(e.label, c.x, c.y, !!e.below);
    boxes.set(i, b);
    if (onBox(b)) moving.push(i);
  });
  for (const i of moving) {
    const e = edges[i]!;
    const others = [...boxes].filter(([j]) => j !== i).map(([, b]) => b);
    let nodesOnly: { x: number; y: number; b: Box } | undefined;
    let pick: { x: number; y: number; b: Box } | undefined;
    for (let d = 0.05; d <= 0.451 && !pick; d += 0.05) {
      for (const t of [0.5 - d, 0.5 + d]) {
        const c = at(i, t), b = labelBox(e.label!, c.x, c.y, !!e.below);
        if (onBox(b)) continue;
        if (!others.some((o) => meets(b, o))) { pick = { ...c, b }; break; }
        nodesOnly ??= { ...c, b };
      }
    }
    const best = pick ?? nodesOnly;
    if (best) { e.lx = r1(best.x); e.ly = r1(best.y); boxes.set(i, best.b); }
  }
  const LINE_H = 15 + HALO * 2;
  /** Does a line of any arrow but `skip` run through the box? Sampled every 3 units. */
  const onLine = (b: Box, skip: number) => pts.some((ps, j) => j !== skip && ps.slice(1).some((q, k) => {
    const p = ps[k]!, n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 3));
    for (let s = 0; s <= n; s++) {
      const x = p.x + ((q.x - p.x) * s) / n, y = p.y + ((q.y - p.y) * s) / n;
      if (x > b.l + HALO && x < b.r - HALO && y > b.t + HALO && y < b.b - HALO) return true;
    }
    return false;
  }));
  // A lane arrow's label keeps clear of its own line (r7-draw 2): centred on the lane it had the line running through
  // its words. It sits beside the lane's long run instead, LANE_LABEL_GAP off it: on the column side where that place is
  // clear of every box, label and line, else on the outer side (the crop takes it into the width).
  const othersOf = (i: number) => [...boxes].filter(([j]) => j !== i).map(([, b]) => b);
  for (const [i, lane] of laneAt) {
    const e = edges[i]!;
    if (!e.label) continue;
    const ps = pts[i]!, y0 = ps[1]!.y, y1 = ps[2]!.y, off = LANE_LABEL_GAP + (e.label.length * LABEL_CH) / 2 + 4;
    const inward = lane.side === "l" ? 1 : -1, others = othersOf(i);
    const spot = (dir: number, t: number) => { const x = lane.x + dir * off, y = y0 + (y1 - y0) * t + 10.5; return { x, y, b: labelBox(e.label!, x, y, false) }; };
    const free = (b: Box, lines: boolean) => !onBox(b) && !others.some((o) => meets(b, o)) && !(lines && onLine(b, -1));
    let pick: { x: number; y: number; b: Box } | undefined;
    for (const [dir, lines] of [[inward, true], [-inward, true], [inward, false]] as const) {
      for (let d = 0; d <= 0.451 && !pick; d += 0.05) {
        for (const t of d ? [0.5 - d, 0.5 + d] : [0.5]) { const c = spot(dir, t); if (free(c.b, lines)) { pick = c; break; } }
      }
      if (pick) break;
    }
    pick ??= spot(-inward, 0.5);
    e.lx = r1(pick.x); e.ly = r1(pick.y); boxes.set(i, pick.b);
  }
  // A there-and-back pair that runs up and down: its two lines stand 12 apart, so a label centred on either one sat
  // across both. It goes beside its own line instead, LANE_LABEL_GAP off it, on the outer side (away from the partner
  // line), at the nearest place clear of every box, label and line; with no such place it stays on its line. A pair
  // that runs across keeps its label above or below (the outer side already).
  for (const [i, side] of pairSide) {
    const e = edges[i]!;
    if (!e.label || laneAt.has(i)) continue;
    const ps = pts[i]!, a = ps[0]!, z = ps[ps.length - 1]!;
    if (Math.abs(z.x - a.x) >= Math.abs(z.y - a.y) || Math.abs(side.x) < 0.01) continue;
    const dir = side.x > 0 ? 1 : -1, off = LANE_LABEL_GAP + (e.label.length * LABEL_CH) / 2 + 4, others = othersOf(i);
    const inWidth = (b: Box) => crop || (b.l >= 0 && b.r <= width);
    let pick: { x: number; y: number; b: Box } | undefined;
    for (let d = 0; d <= 0.351 && !pick; d += 0.05) {
      for (const t of d ? [0.5 - d, 0.5 + d] : [0.5]) {
        const x = a.x + (z.x - a.x) * t + dir * off, y = a.y + (z.y - a.y) * t + 10.5;
        const b = labelBox(e.label, x, y, false);
        if (inWidth(b) && !onBox(b) && !others.some((o) => meets(b, o)) && !onLine(b, -1)) { pick = { x, y, b }; break; }
      }
    }
    if (!pick) continue;
    e.lx = r1(pick.x); e.ly = r1(pick.y); delete e.below; boxes.set(i, pick.b);
  }
  // Two labels never share a place (r7-draw 1): arrows that leave one box close together put their midpoints, and so their
  // labels, side by side. Of the labels that meet another, the one with the shortest way to a free place slides there
  // along its own arrow: clear of every box, every other label and every other arrow's line (failing that, of boxes and
  // labels). One with no free place on its arrow is stacked: it steps a line up or down from its midpoint.
  const clash = () => [...boxes.keys()].filter((i) => !laneAt.has(i) && othersOf(i).some((o) => meets(boxes.get(i)!, o)));
  type Spot = { x: number; y: number; b: Box; d: number };
  /** The nearest free place on the label's own arrow; `lines` also asks that no other arrow runs through it. */
  const slide = (i: number, lines: boolean): Spot | undefined => {
    const e = edges[i]!, others = othersOf(i);
    for (let d = 0.05; d <= 0.401; d += 0.05) {
      for (const t of [0.5 + d, 0.5 - d]) {
        const c = at(i, t), b = labelBox(e.label!, c.x, c.y, !!e.below);
        if (!onBox(b) && !others.some((o) => meets(b, o)) && !(lines && onLine(b, i))) return { ...c, b, d };
      }
    }
    return undefined;
  };
  for (const lines of [true, false]) {
    for (let pass = 0; pass < edges.length * 2; pass++) {
      const spots = clash().map((i) => ({ i, s: slide(i, lines) })).filter((x): x is { i: number; s: Spot } => !!x.s);
      if (!spots.length) break;
      const { i, s } = spots.reduce((a, b) => (b.s.d < a.s.d ? b : a));
      edges[i]!.lx = r1(s.x); edges[i]!.ly = r1(s.y); boxes.set(i, s.b);
    }
  }
  for (const i of clash()) {
    const e = edges[i]!, others = othersOf(i);
    if (!others.some((o) => meets(boxes.get(i)!, o))) continue;
    let spot: Spot | undefined, offBoxes: Spot | undefined;
    for (let k = 1; k <= 4 && !offBoxes; k++) {
      for (const dy of [k * LINE_H, -k * LINE_H]) {
        const b = labelBox(e.label!, e.lx, e.ly + dy, !!e.below);
        if (others.some((o) => meets(b, o))) continue;
        spot ??= { x: e.lx, y: e.ly + dy, b, d: k };
        if (!onBox(b)) { offBoxes = { x: e.lx, y: e.ly + dy, b, d: k }; break; }
      }
    }
    const best = offBoxes ?? spot;
    if (best) { e.ly = r1(best.y); boxes.set(i, best.b); }
  }
  if (crop) {
    // Dagre leaves room for the bends of the arrows it routed; the arrows drawn here run straight from box to box, so
    // that room is an empty band under (or beside) the drawing. The drawing is cut to what is really in it.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const take = (b: Box) => { x0 = Math.min(x0, b.l); y0 = Math.min(y0, b.t); x1 = Math.max(x1, b.r); y1 = Math.max(y1, b.b); };
    nodeBoxes.forEach(take);
    for (const gp of groups) take({ l: gp.x, r: gp.x + gp.w, t: gp.y, b: gp.y + gp.h });
    for (const ps of pts) for (const v of ps) take({ l: v.x, r: v.x, t: v.y, b: v.y });
    for (const b of boxes.values()) take(b);
    if (Number.isFinite(x0) && Number.isFinite(y0)) {
      const dx = MARGIN - x0, dy = MARGIN - y0;
      for (const n of nodes) { n.x = r1(n.x + dx); n.y = r1(n.y + dy); }
      for (const gp of groups) { gp.x = r1(gp.x + dx); gp.y = r1(gp.y + dy); }
      edges.forEach((e, i) => {
        e.d = pathOf(pts[i]!, dx, dy);
        e.lx = r1(e.lx + dx); e.ly = r1(e.ly + dy);
      });
      return { width: Math.ceil(x1 - x0 + MARGIN * 2), height: Math.ceil(y1 - y0 + MARGIN * 2), nodes, edges, groups };
    }
  }
  return { width, height: Math.ceil(gr.height ?? 0), nodes, edges, groups };
}
