// Flow viewer: static SVG from the build-time layout, plus a small client script for
// neighbour highlight, click-through (data-jump), and pan/zoom. No dagre in the browser.
import type { Flow } from "./flow.js";
import { ICON_W, layoutFlow, type FlowLayout, type PlacedNode } from "./flow-layout.js";
import type { FlowKind } from "./flow.js";
import { flowPath, flowSteps, stepsFoldHtml } from "./playback.js";
import { elAttrs, type ElementRef } from "./elements.js";
import { FLOW_TOOLS } from "./flow-tools.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function shapeEl(n: PlacedNode): string {
  const { x, y, w, h } = n;
  if (n.shape === "diamond") return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}"/>`;
  const rx = n.shape === "pill" ? h / 2 : n.shape === "round" ? 14 : 8;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
}

/** A one-line box label past this many characters is wrapped to two lines (wrapBoxLabel). */
const BOX_LINE = 28;
/** The longest box line drawn whole, once wrapped: a box grows to 280 units for it ((280 - 24) / 7.4), and a longer line is cut with an ellipsis (R7-4). */
const BOX_CUT = 34;
/**
 * A one-line box label longer than a box line is set on two lines, broken at the space that leaves the two halves most even (R4-7, P1): it is
 * wrapped before it is cut. A label the author already broke is left as written. Plain index scans, no pattern over the text.
 */
export function wrapBoxLabel(label: string): string {
  if (label.length <= BOX_LINE || label.indexOf("\n") >= 0) return label;
  let best = -1, worst = Infinity;
  for (let i = label.indexOf(" "); i >= 0; i = label.indexOf(" ", i + 1)) {
    const m = Math.max(i, label.length - i - 1);
    if (m < worst) { worst = m; best = i; }
  }
  return best < 0 ? label : label.slice(0, best) + "\n" + label.slice(best + 1);
}
const wrapFlow = (flow: Flow): Flow => ({ ...flow, nodes: flow.nodes.map((n) => ({ ...n, label: wrapBoxLabel(n.label) })) });
/** The phone drawing's shorter box line, used only when the drawing would not fit a phone frame at its floor scale (R5-2). */
const PHONE_LINE = 16;
/** A one-line box label past PHONE_LINE, set on two lines at its most even space: the phone drawing's boxes get narrower, so two columns fit a 390 frame. */
export function wrapPhoneLabel(label: string): string {
  if (label.length <= PHONE_LINE || label.indexOf("\n") >= 0) return label;
  let best = -1, worst = Infinity;
  for (let i = label.indexOf(" "); i >= 0; i = label.indexOf(" ", i + 1)) {
    const m = Math.max(i, label.length - i - 1);
    if (m < worst) { worst = m; best = i; }
  }
  return best < 0 ? label : label.slice(0, best) + "\n" + label.slice(best + 1);
}
const wrapPhone = (flow: Flow): Flow => ({ ...flow, nodes: flow.nodes.map((n) => ({ ...n, label: wrapPhoneLabel(n.label) })) });
/** An arrow's label width before the page measures it: 12.5px Newsreader runs 5.6 to 6.7px a character. */
const ELABEL_CH = 6.3;

/** In a narrow frame (a phone) a flow is never drawn smaller than this: below it the smallest label (12.5px) is under 11px, so the reader moves the drawing instead. A wide frame still fits the whole drawing, down to 0.6. */
export const FLOW_MIN_SCALE = 0.88;
/** A flow record in a wide frame is drawn at its natural size (13px box labels): never fitted smaller (2026-12-11, R3-E; the 0.72 fit is gone). A drawing too wide for the frame keeps it, the frame scrolls sideways from the first box and the edge fade marks the cut (FLOW_CUE). */
export const FLOW_READ_SCALE = 1;
/** The width a drawing has inside a record on a 390px phone. A flow record that cannot fit it at FLOW_MIN_SCALE also carries a top-to-bottom drawing for a phone. */
export const FLOW_PHONE_W = 348;
/** The phone drawing sets its labels larger, so it may be drawn smaller and stay at 11px: 13.75 x 0.8. */
export const FLOW_PHONE_MIN = 0.8;
export const FLOW_PHONE_LABEL = 13.75;
/** A flow record's frame on a 390px phone, measured on the page (the record's padding and the frame's border off). */
export const FLOW_PHONE_FRAME = 333;
/**
 * The widest drawing whose smallest label (12.5px) is still 6pt on A4. The sheet is 182mm between its margins and a
 * flow's frame is 646px of that: 646 x 12.5 / 8 = 1009. A wider flow prints its top-to-bottom drawing instead.
 */
export const FLOW_PAPER_W = 1000;
export { FLOW_TOOLS };
/** The edge cue of a drawing wider than its frame: a 24px fade to paper on each side that has more to see (data-ml, data-mr, set by the page script). Drawn over the drawing, under the tools, never in print. */
export const FLOW_CUE = `<span class="fl-cue" aria-hidden="true"></span>`;

/** One 16 x 16 line drawing per kind. Fixed strings: nothing from the doc is ever written into them. */
const KIND_ICONS: Record<FlowKind, string> = {
  person: `<circle cx="8" cy="5" r="2.8"/><path d="M2.6 14c0-3 2.4-4.8 5.4-4.8s5.4 1.8 5.4 4.8"/>`,
  service: `<rect x="2.2" y="3" width="11.6" height="10" rx="2"/><path d="M2.2 6.4h11.6M4.6 9.6h3.2"/>`,
  database: `<ellipse cx="8" cy="4" rx="5.2" ry="2"/><path d="M2.8 4v8c0 1.1 2.3 2 5.2 2s5.2-.9 5.2-2V4M2.8 8c0 1.1 2.3 2 5.2 2s5.2-.9 5.2-2"/>`,
  queue: `<rect x="1.8" y="4" width="3.4" height="8" rx="1"/><rect x="6.3" y="4" width="3.4" height="8" rx="1"/><rect x="10.8" y="4" width="3.4" height="8" rx="1"/>`,
  external: `<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c-3.4 3.4-3.4 8.2 0 11.6M8 2.2c3.4 3.4 3.4 8.2 0 11.6"/>`,
};
const kindIcon = (n: PlacedNode): string =>
  n.kind ? `<g class="fl-ico" data-kind="${n.kind}" aria-hidden="true" transform="translate(${n.x + 10} ${n.y + n.h / 2 - 8})">${KIND_ICONS[n.kind]}</g>` : "";

/** A DOM-safe id fragment: several flows share a page, so each SVG needs its own marker id. */
const safeId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");

/** Optional per-node and per-edge decoration: the record graph reuses this drawing and only adds classes and tooltips. */
export interface FlowDecor {
  /** node id -> extra class names */
  nodeClass?: Record<string, string>;
  /** node id -> tooltip text */
  nodeTitle?: Record<string, string>;
  /** same order as flow.edges */
  edgeClass?: string[];
  /** Allow a taller viewing box (up to `maxh`, default 720px) than the flow default of 380px. */
  fill?: boolean;
  /** The tallest viewing box a `fill` drawing may have. */
  maxh?: number;
  /** A layout made elsewhere: used instead of laying the flow out again. */
  layout?: FlowLayout;
  /** The phone drawing: larger label type (FLOW_PHONE_LABEL), so it can be drawn down to FLOW_PHONE_MIN and still be read. */
  phone?: boolean;
  /** Element key -> chip text (see elements.ts). With it, boxes and arrows can be commented on. A flow record passes it; the record graph and a mock trace do not. */
  elements?: Map<string, ElementRef>;
}

export function flowSvg(flow: Flow, title: string, uid = "", decor: FlowDecor = {}): string {
  const arrow = `fl-arrow-${safeId(uid)}`;
  const L = decor.layout ?? layoutFlow(flow);
  // The box a reader starts from: the page script keeps it in view when the drawing is wider than its frame.
  const first = L.nodes.find((n) => n.id === flow.nodes[0]?.id) ?? L.nodes[0];
  const parentOf = new Map(flow.groups.map((g) => [g.id, g.parent]));
  /** Group ids from the innermost outward, space separated. */
  const chain = (start: string | undefined) => {
    const out: string[] = [];
    for (let g = start; g; g = parentOf.get(g)) out.push(g);
    return out.join(" ");
  };
  const groups = L.groups
    .map((g) => {
      const above = chain(parentOf.get(g.id));
      return `<g class="fl-group" data-gid="${esc(g.id)}" data-above="${esc(above)}" data-h="${g.h}"><rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="4"/>` +
        `<g class="fl-gtoggle" role="button" tabindex="0" aria-expanded="true" aria-label="Group ${esc(g.title)}, collapse" data-title="${esc(g.title)}"><rect class="fl-ghit" x="${g.x}" y="${g.y}" width="${g.w}" height="22"/><text x="${g.x + 8}" y="${g.y + 15}"><tspan class="fl-caret">▾</tspan> ${esc(g.title)}</text></g></g>`;
    })
    .join("");
  const groupOf = new Map(flow.nodes.map((n) => [n.id, n.group]));
  const label = new Map(flow.nodes.map((n) => [n.id, n.label.replace(/\s*\n\s*/g, " ")]));
  // A box's name as written: the layout may have wrapped it (wrapBoxLabel), and a wrapped line is not a new phrase.
  const written = new Map(flow.nodes.map((n) => [n.id, n.label]));
  // Two arrows between the same boxes share a key: the first one carries it.
  const keyed = new Set<string>();
  const edges = L.edges
    .map((e, i) => {
      // A paper box behind the words (R4-7): the halo round each glyph left the line showing between letters and words. Sized here from the
      // character count and fitted to the measured text by the page script (flowKnock); print keeps this estimate.
      const ty = e.below ? e.ly + 15 : e.ly - 6, kw = Math.round((e.label?.length ?? 0) * ELABEL_CH * (decor.phone ? FLOW_PHONE_LABEL / 12.5 : 1) + 6);
      const lab = e.label ? `<rect class="fl-eknock" x="${e.lx - kw / 2}" y="${ty - 11}" width="${kw}" height="15" rx="2"/><text class="fl-elabel" x="${e.lx}" y="${ty}" text-anchor="middle">${esc(e.label)}</text>` : "";
      const key = `${e.from}>${e.to}`;
      const ref = keyed.has(key) ? undefined : decor.elements?.get(key);
      keyed.add(key);
      // A commentable arrow is a tab stop with a name, and a wide invisible stroke to point at.
      const el = ref ? `${elAttrs(ref, { at: { x: e.lx, y: e.ly + 12 } })} role="group" aria-label="${esc(`${label.get(e.from)} to ${label.get(e.to)}${e.label ? `: ${e.label}` : ""}`)}"` : "";
      return `<g class="fl-edge fl-${e.style}${decor.edgeClass?.[i] ? " " + esc(decor.edgeClass[i] as string) : ""}" data-from="${esc(e.from)}" data-to="${esc(e.to)}"${el}><path d="${e.d}" marker-end="url(#${esc(arrow)})"/>${ref ? `<path class="fl-ehit" d="${e.d}"/>` : ""}${lab}</g>`;
    })
    .join("");
  const nodes = L.nodes
    .map((n) => {
      const lines = n.label.split("\n");
      const cy = n.y + n.h / 2 - ((lines.length - 1) * 9);
      const text = lines.map((l, i) => `<tspan x="${n.x + n.w / 2 + (n.kind ? (ICON_W - 6) / 2 : 0)}" y="${cy + i * 18 + 5}">${esc(l.length > BOX_CUT ? l.slice(0, BOX_CUT - 1) + "…" : l)}</tspan>`).join("");
      const ref = decor.elements?.get(n.id);
      const name = (written.get(n.id) ?? n.label).replace(/\n/g, ", ");
      const jump = n.link
        ? ` role="button" tabindex="0" data-jump="${esc(n.link)}" aria-label="${esc(name)}, open record ${esc(n.link)}"`
        : ref ? ` role="group" aria-label="${esc(name)}"` : "";
      const el = elAttrs(ref, { at: { x: n.x + n.w - 4, y: n.y + 4 }, tab: !n.link });
      return `<g class="fl-node${n.link ? " fl-link" : ""}${decor.nodeClass?.[n.id] ? " " + esc(decor.nodeClass[n.id] as string) : ""}" data-id="${esc(n.id)}" data-above="${esc(chain(groupOf.get(n.id)))}"${jump}${el}>${decor.nodeTitle?.[n.id] ? `<title>${esc(decor.nodeTitle[n.id] as string)}</title>` : ""}${shapeEl(n)}${kindIcon(n)}<text text-anchor="middle">${text}</text></g>`;
    })
    .join("");
  return (
    `<div class="fl${decor.phone ? " fl-phone" : ""}" data-w="${L.width}" data-h="${L.height}"${decor.phone ? ` data-min="${FLOW_PHONE_MIN}"` : ""}${first ? ` data-fx="${first.x}" data-fw="${first.w}"` : ""}${decor.fill ? ` data-fill="1" data-maxh="${decor.maxh ?? 720}"` : ""}>` +
    FLOW_TOOLS +
    FLOW_CUE +
    `<svg class="fl-svg" viewBox="0 0 ${L.width} ${L.height}" role="group" aria-label="${esc(title)}" preserveAspectRatio="xMidYMin meet">` +
    `<defs><marker id="${esc(arrow)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0.6L10 5L0 9.4z" fill="currentColor"/></marker></defs>` +
    // The top-to-bottom drawing is tight: an arrow's label can sit against a box. There the arrows are drawn last, so a
    // label (it has a paper-coloured edge) is read over the box, not cut by it.
    `${groups}${decor.phone ? nodes + edges : edges + nodes}</svg></div>`
  );
}

/** Frame geometry for a drawing of W x H units in a box cw px wide. The scale is the largest that fits both the width and
 * the height cap (never past `maxScale`, so a small drawing is not blown up), held at `min` px per unit (below that text stops being legible and the reader pans). The box is as tall
 * as the scaled drawing (plus a little air), clamped to [minH, maxH], so a one-row flow has no blank band and a tall
 * sequence is not cropped. Written without closures or types beyond annotations so it can be inlined into the page script. */
export function fitBox(W: number, H: number, cw: number, maxH: number, min: number, minH = 96, maxScale = 1.2): { s: number; boxH: number; vw: number; vh: number; x: number } {
  const fitS = Math.min(cw / W, maxH / H);
  const s = Math.max(Math.min(fitS, maxScale), min);
  const boxH = Math.min(maxH, Math.max(minH, Math.ceil(H * s) + 12));
  const vw = cw / s;
  const vh = boxH / s;
  return { s, boxH, vw, vh, x: vw > W ? (W - vw) / 2 : 0 };
}

/**
 * The smallest scale a drawing is shown at before the reader has to pan. A wide frame draws the whole width at whatever
 * scale fits it, as far down as 0.4 (below that the labels are not readable and the reader pans); the usual floor is 0.6.
 * A narrow frame (a phone) keeps 0.88: there the frame scrolls sideways instead. Inlined into the page script.
 */
export function flowFloor(W: number, cw: number, narrow: boolean): number {
  if (narrow) return 0.88;
  return Math.max(0.4, Math.min(0.6, cw / W));
}

/** Where the view starts, left to right. `x` is fitBox's (centred when the whole width fits). When it does not fit, the
 * first box (fx, fw) is put in the middle of the view, as far as the drawing's own edges allow. Inlined into the page script. */
export function startX(W: number, vw: number, x: number, fx: number, fw: number): number {
  if (vw >= W || !(fw > 0)) return x;
  return Math.max(0, Math.min(W - vw, fx + fw / 2 - vw / 2));
}

/**
 * A flow record in a narrow frame (a phone) that cannot show its whole width at the floor scale `min` is not cropped:
 * the drawing is laid out at that scale, wider than the frame, and the frame scrolls sideways. Returns the drawing's
 * width in px then, else 0 (it fits, or the frame is wide and the drawing is scaled to it). Inlined into the page script.
 */
export function flowScrollW(W: number, cw: number, min: number, any = false): number {
  return (any || cw < 600) && W * min > cw + 1 ? Math.ceil(W * min) : 0;
}

/**
 * Where a flow record's scrolling frame opens. At the drawing's left edge when the first box (fx, fw in drawing units,
 * at scale s) is whole in the frame from there, or starts in view from there. Else with the first box in the middle, moved back so the frame's left
 * edge cuts no box (`boxes` are [left, right] in px), as long as the first box stays whole in the frame.
 * Inlined into the page script.
 */
export function flowStripStart(sw: number, frame: number, fx: number, fw: number, s: number, boxes: number[][]): number {
  const max = Math.max(0, sw - frame), a = fx * s, b = (fx + fw) * s;
  // At rest the frame is at its left edge whenever the first box is in view from there (R5-2): it is only moved when
  // the first box would start in the last 60px of the frame or past it.
  if (!(fw > 0) || b + 8 <= frame || a + 60 <= frame) return 0;
  const mid = Math.max(0, Math.min(max, (a + b) / 2 - frame / 2));
  let x = mid;
  for (let pass = 0; pass < boxes.length; pass++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i] as number[];
      if ((box[0] as number) < x && (box[1] as number) > x) { x = Math.max(0, (box[0] as number) - 8); moved = true; }
    }
    if (!moved) break;
  }
  return Math.round(b <= x + frame ? x : mid);
}

/**
 * A frame from 700px on that cannot hold a flow record's drawing as written at its natural size shows the record's
 * top-to-bottom drawing instead, when that one is whole in the frame at the phone floor (FLOW_PHONE_MIN): narrow enough,
 * and no taller than the 720px frame cap (R5-13: the whole drawing shows at rest, nothing scrolls sideways). `W` is the
 * drawing as written, `aw` and `ah` the top-to-bottom one, in drawing units. Inlined into the page script.
 */
export function flowWideSwap(frame: number, W: number, aw: number, ah: number): boolean {
  return frame > 0 && W > frame + 1 && aw * 0.8 <= frame && ah * 0.8 <= 720;
}

/** Where a scrolling frame opens: the first box (fx, fw in drawing units, at scale s) in the middle, as far as the ends allow. Inlined into the page script. */
export function flowScrollStart(sw: number, frame: number, fx: number, fw: number, s: number): number {
  return Math.round(Math.max(0, Math.min(sw - frame, (fx + fw / 2) * s - frame / 2)));
}

/**
 * A flow record's frame width when its drawing is narrower than a wide frame (R7-3): the drawing at its scale `s` plus
 * the frame's 1px border each side. 0 when the frame is a phone's (under 600px), the drawing scrolls sideways (`sw`), or
 * it fills the frame already. The style sheet holds the frame to max(this, the text measure). Inlined into the page script.
 */
export function flowFitW(frame: number, W: number, s: number, sw: number): number {
  const w = Math.ceil(W * s) + 2;
  return frame >= 600 && !sw && w < frame - 1 ? w : 0;
}

export const FLOW_CSS = `
.fl{position:relative;border:1px solid var(--hair);border-radius:10px;background:var(--paper);overflow:hidden}
.fl-svg{display:block;width:100%;height:auto;cursor:grab;touch-action:none;color:var(--graphite)}
.fl-svg.drag{cursor:grabbing}
/* A phone drawing wider than its frame at a readable size: the frame scrolls sideways, its tools stay put. */
.fl.fl-scroll{overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain}
.fl-scroll>.fl-tools{position:sticky;left:0;top:0;right:auto;width:calc(100% - 12px);height:0;translate:0 6px}
.fl-scroll>.fl-svg{max-width:none;touch-action:pan-x pan-y}
@media (max-width:599px){.fl-svg{touch-action:pan-y}}
.fl-phone .fl-node text{font-size:14px}.fl-phone .fl-elabel,.fl-phone .fl-group text{font-size:${FLOW_PHONE_LABEL}px}
/* The tools are an overlay at the top right, not a band: out of sight until the frame is hovered, has focus inside it, or has been touched. While hidden they take no pointer, so a first tap lands on the drawing. */
.fl-tools{position:absolute;top:6px;right:6px;z-index:2;display:flex;align-items:flex-start;gap:4px;opacity:0;pointer-events:none;transition:opacity 150ms ease}
.fl:hover>.fl-tools,.fl:focus-within>.fl-tools,.fl.touched>.fl-tools{opacity:1;pointer-events:auto}
.fl-tools button{font:600 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums tabular-nums;min-width:36px;min-height:32px;padding:0 8px;color:var(--blue);background:var(--paper);border:1px solid var(--hair);border-radius:6px;cursor:pointer}
.fl-tools [data-z="reset"]{min-width:52px;color:var(--ink)}
.fl-tools button:hover{border-color:var(--ink)}
.fl-scroll>.fl-tools{justify-content:flex-end}
@media (max-width:699px),(pointer:coarse){.fl-tools button{min-width:44px;min-height:44px}.fl-tools [data-z="reset"]{min-width:56px}}
@media (prefers-reduced-motion:reduce){.fl-tools{transition:none}}
/* The tools never cover a box. Where boxes sit under the top right corner they move to the bottom right; where both corners hold boxes the frame gets a band at the top as tall as the tools and the drawing starts under it. The script picks one at layout. */
.fl.fl-tb>.fl-tools{top:var(--fl-tb)}
.fl-scroll.fl-tb>.fl-tools{top:0;translate:0 var(--fl-tb)}
.fl.fl-band>.fl-svg{margin-top:var(--fl-band)}
/* More to see at an edge (data-ml, data-mr): a 24px fade to paper on that side, over the drawing and under the tools. The frame's own hairline stays on the cut side. In a frame that pans, the cue covers the frame; in one that scrolls, it is a sticky band (as the tools are) as tall as the frame (--fl-ch). */
.fl-cue{position:absolute;inset:0;z-index:1;pointer-events:none}
.fl-scroll>.fl-cue{position:sticky;display:block;inset:auto;left:0;top:0;width:100%;height:0}
.fl-cue::before,.fl-cue::after{content:"";position:absolute;top:0;width:24px;height:var(--fl-ch,100%);opacity:0;transition:opacity 150ms ease}
.fl-cue::before{left:0;background:linear-gradient(to right,var(--paper),transparent)}
.fl-cue::after{right:0;background:linear-gradient(to left,var(--paper),transparent)}
.fl[data-ml]>.fl-cue::before,.fl[data-mr]>.fl-cue::after{opacity:1}
@media (prefers-reduced-motion:reduce){.fl-cue::before,.fl-cue::after{transition:none}}
.fl-node rect,.fl-node polygon{fill:color-mix(in oklch,var(--k-diagram) 7%,var(--paper));stroke:var(--k-diagram);stroke-width:1.5;stroke-linejoin:round}
.fl-node text{fill:var(--ink);font:600 13px var(--sans);pointer-events:none}
.fl-ico{fill:none;stroke:var(--k-diagram);stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.fl-link rect,.fl-link polygon{stroke:var(--blue)}.fl-link{cursor:pointer}
/* The ring on a link node is brand pink at 3px (4.05:1 on paper, 8:1 on dark): the same colour as every other focus ring. The longer selector keeps it ahead of the highlight rule (.fl.hl .fl-node.on, 2.5px) that focus itself switches on. */
.fl-link:focus-visible{outline:none}
.fl .fl-node.fl-link:focus-visible rect,.fl .fl-node.fl-link:focus-visible polygon,.fl.hl .fl-node.on.fl-link:focus-visible rect,.fl.hl .fl-node.on.fl-link:focus-visible polygon{stroke:var(--brand-pink);stroke-width:3}
.fl-edge path{fill:none;stroke:currentColor;stroke-width:1.5}
.fl-dotted path{stroke-dasharray:5 4}.fl-thick path{stroke-width:3}.fl-open path{marker-end:none}
.fl-elabel{fill:var(--ink);font:500 12.5px var(--sans);paint-order:stroke;stroke:var(--paper);stroke-width:4px;stroke-linejoin:round}
.fl-eknock{fill:var(--paper);stroke:none;pointer-events:none}
.fl-group>rect{fill:none;stroke:var(--hair);stroke-dasharray:4 3;rx:10px}
.fl-gtoggle{cursor:pointer}.fl-ghit{fill:transparent;stroke:none}
.fl-gtoggle:focus-visible .fl-ghit{stroke:var(--blue);stroke-width:2;outline:none}
.fl-gtoggle text{pointer-events:none}
.fl .gone{display:none}
.flowrec{margin:0;max-width:880px}
.rec[data-type="flow"]>.rbody{max-width:none}
/* A drawing narrower than its frame: the frame and its step list fit it, never under the text measure, left edge on the text column (R7-3). Set on the children: the figure's own width picks the drawing (flowNarrow). */
.flowrec.fl-fit>.fl,.flowrec.fl-fit>.pb-list{max-width:max(var(--fl-fit),var(--measure))}
.flowrec figcaption{margin-top:8px;color:var(--graphite);font-size:var(--t2)}
.flowrec .fl-group text{font-size:12.5px}
/* A flow record's step list is its playback. Play is text on the list's first line; a row is a step, its number the button. The row being shown carries the 3px brand rule a mock's step list uses. */
.flowrec>.pb-list{display:block;margin-top:var(--s2)}
.rbody .pb-head,.pb-head{display:flex;align-items:center;min-height:44px;margin:0;padding:0 4px 0 12px}
.pb-list .pb-play{min-height:44px;min-width:44px;padding:0;border:0;background:none;color:var(--blue);font:600 var(--t2)/1 var(--sans);text-align:left;cursor:pointer}
.pb-list .pb-play::before{content:none}
.pb-list .pb-play:hover{text-decoration:underline;text-underline-offset:3px}
:is(.flowrec,.seqrec) .fl-steps{display:block;margin:0;padding:0;list-style:none}
:is(.flowrec,.seqrec) .fl-steps>li{display:flex;flex-wrap:nowrap;align-items:center;gap:10px;min-height:44px;padding:0 4px 0 12px;border-top:1px solid var(--hair);color:var(--ink);font:500 var(--t2)/1.4 var(--sans);cursor:pointer;overflow-wrap:anywhere}
:is(.flowrec,.seqrec) .fl-steps>li:hover{background:var(--brand-tint)}
:is(.flowrec,.seqrec) .fl-steps>li.pb-now{font-weight:700;background:none;box-shadow:inset 3px 0 0 var(--brand)}
.fl-step{flex:none;align-self:stretch;min-width:24px;min-height:44px;padding:0;border:0;background:none;color:var(--blue);font:700 var(--t1)/1.6 var(--sans);font-variant-numeric:lining-nums tabular-nums;text-align:left;cursor:pointer}
.fl-step:focus-visible{outline-offset:-2px}
.fl-step-t{flex:1 1 0;min-width:0;padding:8px 0}
/* A linked box in a row reads as its bold name in the link colour, underlined: no box, and it sits in the line like a word, so a wrapped row keeps its line spacing. Its 44px press area is an unseen box over it. */
:is(.flowrec,.seqrec) .fl-steps .hop-link{position:relative;display:inline;min-height:0;min-width:0;margin:0;padding:0;border:0;border-radius:0;background:none;color:var(--blue);font:inherit;font-weight:700;text-align:left;cursor:pointer}
:is(.flowrec,.seqrec) .fl-steps .hop-link::after{content:"";position:absolute;left:50%;top:50%;width:100%;min-width:44px;height:44px;translate:-50% -50%}
:is(.flowrec,.seqrec) .fl-steps .hop-link{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
:is(.flowrec,.seqrec) .fl-steps .hop-link:hover,:is(.flowrec,.seqrec) .fl-steps .hop-link:focus-visible{text-decoration-thickness:2px}
@media print{
.flowrec>.pb-list,.seqrec>.pb-list{display:block}.pb-head{display:none!important}
:is(.flowrec,.seqrec) .fl-steps>li,:is(.flowrec,.seqrec) .fl-steps>li.pb-now{min-height:0;font-weight:500;box-shadow:none;background:none}
.fl-step{min-height:0}
.fl-tools,.fl-off-paper,.fl-cue{display:none!important}
.fl-paper{margin:0 auto}
.fl,.fl.fl-scroll{overflow:visible;break-inside:avoid}
.fl-svg{height:auto!important;width:100%!important;margin-top:0!important;cursor:default}
.fl.hl .fl-node:not(.on),.fl.hl .fl-edge:not(.on){opacity:1}
}
.fl-group text{fill:var(--graphite);font:600 12px var(--sans)}
.fl.hl .fl-node:not(.on),.fl.hl .fl-edge:not(.on){opacity:.22}
.fl.hl .fl-node.on rect,.fl.hl .fl-node.on polygon{stroke-width:2.5}
.fl.hl .fl-edge.on{color:var(--ink)}`;

/** The accessible alternative: every edge as a sentence-like row, link nodes as buttons. */
export function flowListHtml(f: Flow, elements?: Map<string, ElementRef>): string {
  const label = (id: string) => {
    const n = f.nodes.find((x) => x.id === id);
    const rec = f.links[id];
    const text = esc(n?.label ?? id);
    return rec ? `<button type="button" class="hop-link" data-jump="${esc(rec)}">${text}</button>` : `<b>${text}</b>`;
  };
  const keyed = new Set<string>();
  const el = (key: string) => { if (keyed.has(key)) return ""; keyed.add(key); return elAttrs(elements?.get(key)); };
  const hops = f.edges
    .map((e) => `<li${el(`${e.from}>${e.to}`)}>${label(e.from)} <span class="hop-arrow" aria-hidden="true">${e.style === "dotted" ? "⇢" : "→"}</span> ${label(e.to)}${e.label ? ` <span class="hop-label">${esc(e.label)}</span>` : ""}</li>`)
    .join("");
  return `<details class="hops-alt"><summary>List view</summary><ol class="hops">${hops}</ol></details>`;
}

/** A label on one line: its line breaks and the spaces around them become one space. No pattern is run over the text. */
const oneLine = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).join(" ");

/**
 * A flow record's step list, which is also its playback: one numbered row a step, in the order Play walks them
 * (flowSteps), in a closed "Steps · N" fold under Play. A row's number is its button; the page script (wirePlayback) lights the
 * hop a pressed row stands for and brings it into the frame. Play is a text control on the list's first line.
 * A box that links to a record is a button in its row, and the first row of an arrow carries the arrow's comment part.
 */
export function flowStepsHtml(f: Flow, title: string, elements?: Map<string, ElementRef>): string {
  const steps = flowSteps(f);
  if (steps.length < 2) return "";
  const name = (id: string) => {
    const n = f.nodes.find((x) => x.id === id);
    const rec = f.links[id];
    const text = esc(oneLine(n?.label ?? id));
    return rec ? `<button type="button" class="hop-link" data-jump="${esc(rec)}">${text}</button>` : `<b>${text}</b>`;
  };
  // Two arrows between the same boxes share a key: the first one written carries it, as in the drawing.
  const carries = new Map<string, number>();
  f.edges.forEach((e, i) => { const k = `${e.from}>${e.to}`; if (!carries.has(k)) carries.set(k, i); });
  const rows = steps
    .map((s, i) => {
      const e = s.e === undefined ? undefined : f.edges[s.e];
      const key = e ? `${e.from}>${e.to}` : "";
      const ref = e && carries.get(key) === s.e ? elements?.get(key) : undefined;
      const text = e
        ? `${name(e.from)} <span class="hop-arrow" aria-hidden="true">${e.style === "dotted" ? "⇢" : "→"}</span> ${name(e.to)}${e.label ? ` <span class="hop-label">${esc(oneLine(e.label))}</span>` : ""}`
        : `${i ? "Also starts at" : "Start at"} ${name(s.n ?? "")}`;
      return `<li${elAttrs(ref, { cell: true })}><button type="button" class="fl-step" data-i="${i}" tabindex="${i ? -1 : 0}" aria-label="Step ${i + 1}: ${esc(s.c)}"${ref ? ' aria-keyshortcuts="c"' : ""}>${i + 1}</button><span class="fl-step-t">${text}</span></li>`;
    })
    .join("");
  return (
    `<div class="pb pb-list" data-pb="flow" role="group" aria-label="Step through: ${esc(title)}" data-steps="${esc(JSON.stringify(steps))}">` +
    `<p class="pb-head"><button type="button" class="pb-play" aria-pressed="false">Play</button></p>` +
    stepsFoldHtml(steps.length, `<ol class="hops fl-steps">${rows}</ol>`) + `<span class="pb-say" aria-live="polite"></span></div>`
  );
}

/** A standalone flow record body: drawing, step list (the playback), caption. The record's title row already says the caption, so the figcaption is kept for a screen reader and the ask script but not shown (said once). */
export function flowRecordHtml(flow: Flow, caption: string, id = "", elements?: Map<string, ElementRef>): string {
  // A left-to-right flow too wide for paper at a readable size also carries a top-to-bottom drawing of itself, which is
  // the one printed (flowPrintOn) and the one shown under 700px (flowNarrow). Same boxes, arrows and keys.
  const decor: FlowDecor = elements ? { elements } : {};
  const wide = layoutFlow(wrapFlow(flow), false, true);
  let alt = "";
  if (wide.width * FLOW_MIN_SCALE > FLOW_PHONE_W) {
    // A left-to-right flow goes top to bottom; one that already does is drawn again in the tight phone layout.
    const down = { ...flow, dir: flow.dir === "LR" || flow.dir === "RL" ? ("TD" as const) : flow.dir };
    let L = layoutFlow(wrapFlow(down), true, true);
    // Two roots side by side are past a phone's frame with the usual box line: set their labels shorter (R5-2), so the
    // drawing rests whole at its left edge instead of scrolling. Kept only when it is narrower.
    if (L.width * FLOW_PHONE_MIN > FLOW_PHONE_FRAME) {
      const T = layoutFlow(wrapPhone(down), true, true);
      if (T.width < L.width) L = T;
    }
    if (L.width < wide.width) alt = `<template class="fl-alt">${flowSvg(down, caption, id, { ...decor, layout: L, phone: true })}</template>`;
  }
  return `<figure class="flowrec">${flowSvg(flow, caption, id, { ...decor, layout: wide })}${alt}${flowStepsHtml(flow, caption, elements)}<figcaption class="vh">${esc(caption)}</figcaption></figure>`;
}

/** Parent-side wiring; call wireFlows(root) after content is placed. Uses flashRecord from the ask script. */
export const FLOW_SCRIPT = `
// Paper. A wide drawing scaled to the sheet would have labels too small to read (under 6pt): a flow that carries its
// top-to-bottom drawing prints that one, unwired and whole, and the wide one is left off the paper. Undone afterwards.
let flowPaper=null;
function flowPrintOn(){
  if(flowPaper)return;
  flowPaper=[];
  document.querySelectorAll(".flowrec").forEach(fig=>{
    if(fig.closest("[hidden]"))return;
    const kids=[...fig.children],fl=kids.find(c=>c.classList.contains("fl")&&!c.hasAttribute("hidden")),t=kids.find(c=>c.tagName==="TEMPLATE"&&c.classList.contains("fl-alt"));
    const alt=t&&t.content?t.content.querySelector(".fl"):null;
    if(!fl||!alt||fl.classList.contains("fl-phone")||!(+fl.dataset.w>${FLOW_PAPER_W}))return;
    const c=alt.cloneNode(true);
    // Both drawings name their arrowhead alike, and one that is not displayed gives none: the copy gets its own.
    c.querySelectorAll("marker").forEach(m=>{
      const was=m.getAttribute("id"),now=was+"-paper";m.setAttribute("id",now);
      c.querySelectorAll("[marker-end]").forEach(p=>{if(p.getAttribute("marker-end")==="url(#"+was+")")p.setAttribute("marker-end","url(#"+now+")");});
    });
    c.classList.add("fl-paper");c.style.maxWidth=Math.round(+c.dataset.w*1.25)+"px";
    fl.classList.add("fl-off-paper");fl.after(c);flowPaper.push([fl,c]);
  });
}
function flowPrintOff(){
  if(!flowPaper)return;
  flowPaper.forEach(([fl,c])=>{c.remove();fl.classList.remove("fl-off-paper");});
  flowPaper=null;
}
if(typeof addEventListener==="function"){
  addEventListener("beforeprint",flowPrintOn);addEventListener("afterprint",flowPrintOff);
  try{const pm=matchMedia("print");if(pm&&pm.addEventListener)pm.addEventListener("change",e=>{if(e.matches)flowPrintOn();else flowPrintOff();});}catch(e){}
}
${fitBox.toString()}
${flowFloor.toString()}
${startX.toString()}
${flowScrollW.toString()}
${flowScrollStart.toString()}
${flowStripStart.toString()}
${flowWideSwap.toString()}
${flowFitW.toString()}
${flowPath.toString()}
// A screen under 700px. A flow record that carries a top-to-bottom drawing (the fl-alt template) shows that one there,
// and the drawing as written from 700px unless that is past its frame and the top-to-bottom one is whole (R5-13) (DESIGN.md Figures, P19: a sequence, not a shrink). The copy gets its own
// arrowhead id (one inside a hidden drawing gives none); playback is told to light whichever drawing is shown.
function flowNarrow(root){
  const mq=typeof matchMedia==="function"?matchMedia("(max-width:699px)"):null;
  if(!mq)return;
  root.querySelectorAll(".flowrec").forEach(fig=>{
    if(fig.getAttribute("data-narrow"))return;
    const kids=[...fig.children],wide=kids.find(c=>c.classList.contains("fl")),t=kids.find(c=>c.tagName==="TEMPLATE"&&c.classList.contains("fl-alt"));
    const src=t&&t.content?t.content.querySelector(".fl"):null;
    if(!wide||!src)return;
    fig.setAttribute("data-narrow","1");
    let alt=null;
    const set=(narrow)=>{
      if(narrow&&!alt){
        alt=src.cloneNode(true);alt.classList.add("fl-narrow");
        alt.querySelectorAll("marker").forEach(m=>{
          const was=m.getAttribute("id"),now=was+"-narrow";m.setAttribute("id",now);
          alt.querySelectorAll("[marker-end]").forEach(p=>{if(p.getAttribute("marker-end")==="url(#"+was+")")p.setAttribute("marker-end","url(#"+now+")");});
        });
        wide.before(alt);
      }
      if(!alt)return;
      if(narrow){wide.setAttribute("hidden","");alt.removeAttribute("hidden");}else{alt.setAttribute("hidden","");wide.removeAttribute("hidden");}
      if(typeof fig.dispatchEvent==="function"&&typeof Event==="function")fig.dispatchEvent(new Event("fl-swap"));
    };
    // From 700px a drawing past its frame at its natural size shows the top-to-bottom one when that one is whole (R5-13).
    const aw=+src.getAttribute("data-w")||0,ah=+src.getAttribute("data-h")||0,W=+wide.getAttribute("data-w")||0;
    const want=()=>!!mq.matches||flowWideSwap(fig.getBoundingClientRect().width,W,aw,ah);
    let was=want();
    set(was);
    if(mq.addEventListener)mq.addEventListener("change",()=>{was=want();set(was);wireFlows(fig);});
    if(typeof ResizeObserver==="function"){const ro=new ResizeObserver(()=>{const now=want();if(now!==was){was=now;set(now);wireFlows(fig);}});ro.observe(fig);}
  });
}
function wireFlows(root){
  flowNarrow(root);
  // A flow record shows the drawing as it was written at every width: where it is wider than its frame at a readable
  // size, the frame is a strip that scrolls sideways and the step list under it brings each hop into view.
  root.querySelectorAll(".fl:not([data-wired])").forEach(fl=>{
    fl.dataset.wired="1";
    const svg=fl.querySelector("svg"),W=+fl.dataset.w,H=+fl.dataset.h;
    const nodes=[...fl.querySelectorAll(".fl-node")],edges=[...fl.querySelectorAll(".fl-edge")],groups=[...fl.querySelectorAll(".fl-group")];
    let pinned=null;
    // In a flow record the list view sits beside the drawing; a mock trace panel delegates its own clicks.
    const fig=fl.parentElement;
    if(fig&&fig.classList.contains("flowrec")&&!fl.classList.contains("fl-narrow"))fig.querySelectorAll(".hop-link[data-jump]").forEach(b=>b.addEventListener("click",()=>flashRecord(b.dataset.jump,b)));
    // A flow record traces the whole path through a box: everything that leads to it and everything it leads to.
    // The record graph and a mock trace keep the one-hop neighbour highlight.
    const trace=!!fig&&fig.classList.contains("flowrec");
    const hl=(id)=>{
      nodes.forEach(n=>n.classList.remove("on"));edges.forEach(x=>x.classList.remove("on"));
      if(!id){fl.classList.remove("hl");return;}
      fl.classList.add("hl");const near=new Set([id]);
      if(trace){
        const p=flowPath(edges.map(x=>[x.dataset.from,x.dataset.to]),id),up=new Set(p.up),down=new Set(p.down);
        edges.forEach(x=>{if((up.has(x.dataset.from)&&up.has(x.dataset.to))||(down.has(x.dataset.from)&&down.has(x.dataset.to)))x.classList.add("on");});
        p.up.concat(p.down).forEach(n=>near.add(n));
      }else edges.forEach(x=>{if(x.dataset.from===id||x.dataset.to===id){x.classList.add("on");near.add(x.dataset.from);near.add(x.dataset.to);}});
      nodes.forEach(n=>{if(near.has(n.dataset.id))n.classList.add("on");});
    };
    nodes.forEach(n=>{
      n.addEventListener("pointerenter",()=>{if(!pinned)hl(n.dataset.id);});
      n.addEventListener("pointerleave",()=>{if(!pinned)hl(null);});
      n.addEventListener("focus",()=>{if(!pinned)hl(n.dataset.id);});
      n.addEventListener("blur",()=>{if(!pinned)hl(null);});
      if(n.dataset.jump){
        n.addEventListener("click",()=>flashRecord(n.dataset.jump,n));
        n.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();flashRecord(n.dataset.jump,n);}});
      }else{
        // Click pins the neighbour highlight (touch has no hover); click again or on the background clears it.
        n.addEventListener("click",()=>{pinned=pinned===n.dataset.id?null:n.dataset.id;hl(pinned);});
      }
    });
    // Collapse subgroups: hide their nodes and every edge touching them, shrink the frame to its header.
    const collapsed=new Set();
    const hiddenNode=new Set();
    const relayout=()=>{
      nodes.forEach(n=>{const h=(n.dataset.above||"").split(" ").some(g=>g&&collapsed.has(g));n.classList.toggle("gone",h);if(h)hiddenNode.add(n.dataset.id);else hiddenNode.delete(n.dataset.id);});
      edges.forEach(x=>x.classList.toggle("gone",hiddenNode.has(x.dataset.from)||hiddenNode.has(x.dataset.to)));
      groups.forEach(g=>{
        const gone=(g.dataset.above||"").split(" ").some(a=>a&&collapsed.has(a));
        g.classList.toggle("gone",gone);
        const col=collapsed.has(g.dataset.gid),r=g.querySelector(":scope > rect"),t=g.querySelector(".fl-gtoggle");
        r.setAttribute("height",col?22:g.dataset.h);
        t.setAttribute("aria-expanded",col?"false":"true");
        t.setAttribute("aria-label","Group "+(t.dataset.title||"")+(col?", expand":", collapse"));
        t.querySelector(".fl-caret").textContent=col?"▸":"▾";
      });
      if(pinned&&hiddenNode.has(pinned)){pinned=null;hl(null);}
    };
    groups.forEach(g=>{
      const t=g.querySelector(".fl-gtoggle"),id=g.dataset.gid;
      const flip=()=>{if(collapsed.has(id))collapsed.delete(id);else collapsed.add(id);relayout();};
      t.addEventListener("click",flip);
      t.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();flip();}});
    });
    // A background click that lets a pin go is only that: preventDefault tells the whole-record comment to stay shut.
    svg.addEventListener("click",e=>{if(pinned&&!e.target.closest(".fl-node")){e.preventDefault();pinned=null;hl(null);}});
    // Pan and zoom need a measured width; a flow inside a closed record has none yet, so wait until it is shown.
    // Each arrow label's paper box is fitted to its measured words (R4-7), once the drawing has a size and again when the type has loaded.
    const flowKnock=()=>fl.querySelectorAll(".fl-eknock").forEach(k=>{const t=k.nextElementSibling;if(!t||typeof t.getBBox!=="function")return;try{const b=t.getBBox();if(b.width>0){k.setAttribute("x",String(b.x-3));k.setAttribute("y",String(b.y-1));k.setAttribute("width",String(b.width+6));k.setAttribute("height",String(b.height+2));}}catch(_){}});
    if(document.fonts&&document.fonts.ready)document.fonts.ready.then(flowKnock,()=>{});
    const init=()=>{
      flowKnock();
      // A narrow frame may be taller, so a top-to-bottom drawing shows whole and the page scrolls past it under a finger.
      // A flow record's frame is as tall as its drawing at a readable size (to 720px, 640px in a narrow frame).
      let frame=svg.getBoundingClientRect().width;
      const narrow=frame<600,MAXH=trace?(narrow?640:720):Math.max(+fl.dataset.maxh||380,narrow?640:0);
      // A flow record's readable size: its labels at 11px in a narrow frame, its natural size in a wide one.
      const READ=trace?(narrow?${FLOW_MIN_SCALE}:${FLOW_READ_SCALE}):0;
      let MIN=0,sw=0,cw=frame,g=null,boxH=0,ar=0,strip=false;
      // Size the frame for the current scale. A flow record that cannot show its whole width at it is not cropped: the
      // drawing keeps that size, the frame scrolls sideways, and it opens at its left edge (or on the first box, with no
      // box cut on the left). A mock's trace panel is held to its frame the same way, in a narrow frame only.
      const layout=()=>{
        MIN=+fl.dataset.min||(trace?READ:flowFloor(W,frame,narrow));
        sw=trace?flowScrollW(W,frame,MIN,true):(!!fl.dataset.fill||!!fl.closest(".mock-trace-body"))?flowScrollW(W,frame,MIN):0;cw=sw||frame;
        svg.style.width=sw?sw+"px":"";fl.classList.toggle("fl-scroll",!!sw);
        g=fitBox(W,H,cw,MAXH,MIN);boxH=g.boxH;ar=boxH/cw;strip=!!sw&&trace;
        svg.style.height=boxH+"px";
        if(strip){
          const px=[];nodes.forEach(n=>{if(typeof n.getBBox!=="function")return;try{const b=n.getBBox();px.push([b.x*g.s,(b.x+b.width)*g.s]);}catch(_){}});
          fl.scrollLeft=flowStripStart(sw,frame,+fl.dataset.fx||0,+fl.dataset.fw||0,g.s,px);
        }else fl.scrollLeft=sw?flowScrollStart(sw,frame,+fl.dataset.fx||0,+fl.dataset.fw||0,g.s):0;
      };
      // A drawing narrower than a wide frame: the frame fits it, from the text measure up (R7-3). Measured again from the
      // full frame each time, so the drawing a swap shows gets its own fit.
      const fitFrame=()=>{
        if(!trace){layout();return;}
        fig.classList.remove("fl-fit");frame=svg.getBoundingClientRect().width;layout();
        const w=flowFitW(frame,W,g.s,sw);
        if(!w)return;
        fig.style.setProperty("--fl-fit",w+"px");fig.classList.add("fl-fit");frame=svg.getBoundingClientRect().width;layout();
      };
      fitFrame();
      // The start view is the fitted scale, or the legible floor with the reader panning. The scale button shows the view as a percent of it and puts it back.
      const start=()=>({x:startX(W,g.vw,g.x,+fl.dataset.fx,+fl.dataset.fw),y:0,w:g.vw,h:g.vh});
      let vb=start();
      // Closer than the start view is "zoomed": then a finger on the drawing moves the drawing, both ways, and the
      // browser does not take the gesture to scroll the page. At the start view or wider the style sheet's own
      // touch-action is back (pan-y on a phone), so the page scrolls under a finger.
      const zoomed=()=>vb.w<g.vw*0.99;
      const scaleBtn=fl.querySelector('[data-z="reset"]');
      // The edge cue: more to see at the left or the right, whether the frame scrolls (a strip) or the view is panned or zoomed in.
      let lastCh="";
      const cue=()=>{
        const sl=fl.scrollLeft,l=(!!sw&&sl>1)||vb.x>0.5,r=(!!sw&&sl+fl.clientWidth<fl.scrollWidth-1)||vb.x+vb.w<W-0.5;
        if(l!==fl.hasAttribute("data-ml")){if(l)fl.setAttribute("data-ml","");else fl.removeAttribute("data-ml");}
        if(r!==fl.hasAttribute("data-mr")){if(r)fl.setAttribute("data-mr","");else fl.removeAttribute("data-mr");}
        const ch=fl.clientHeight+"px";if(ch!==lastCh&&typeof fl.style.setProperty==="function"){lastCh=ch;fl.style.setProperty("--fl-ch",ch);}
      };
      fl.addEventListener("scroll",()=>cue(),{passive:true});
      const apply=()=>{
        svg.setAttribute("viewBox",vb.x+" "+vb.y+" "+vb.w+" "+vb.h);const t=zoomed()?"none":"";if((svg.style.touchAction||"")!==t)svg.style.touchAction=t;
        cue();
        if(scaleBtn){
          const pc=Math.round(g.vw/vb.w*100)+"%";
          if(scaleBtn.textContent!==pc){scaleBtn.textContent=pc;scaleBtn.setAttribute("aria-label","Reset zoom, now "+pc);}
        }
      };
      // The view that zooming by k about a point of the screen (the buttons give none: the middle of the view) leads to. What is under the point stays under it.
      const zoomTo=(k,px,py,from)=>{
        const r=svg.getBoundingClientRect(),fx=px===undefined||!r.width?0.5:(px-r.left)/r.width,fy=py===undefined||!r.height?0.5:(py-r.top)/r.height;
        const ux=from.x+from.w*fx,uy=from.y+from.h*fy,w=Math.min(W*4,Math.max(W/6,from.w*k));
        return {x:ux-w*fx,y:uy-w*ar*fy,w:w,h:w*ar};};
      const zoom=(k,px,py)=>{stopTween();vb=zoomTo(k,px,py,vb);apply();};
      // A press of a button eases to its view in 150ms; with reduced motion, or no frame clock, it is there at once.
      let tween=0,goal=null;
      const stopTween=()=>{tween++;goal=null;};
      const ease=(to)=>{
        const raf=typeof requestAnimationFrame==="function"?requestAnimationFrame:null;
        if(!raf||(typeof reducedMotion==="function"&&reducedMotion())){stopTween();vb=to;apply();return;}
        const id=++tween,a={x:vb.x,y:vb.y,w:vb.w,h:vb.h};let t0=-1;goal=to;
        const step=(now)=>{
          if(id!==tween)return;
          if(t0<0)t0=now;
          const p=Math.min(1,(now-t0)/150),e=1-Math.pow(1-p,3);
          vb={x:a.x+(to.x-a.x)*e,y:a.y+(to.y-a.y)*e,w:a.w+(to.w-a.w)*e,h:a.h+(to.h-a.h)*e};apply();
          if(p<1)raf(step);else goal=null;
        };
        raf(step);
      };
      // The tools go where no box is: the top right corner, else the bottom right, else a band above the drawing. A
      // strip that scrolls brings every box under its sticky tools in turn, so there only the height counts.
      const tools=fl.querySelector(".fl-tools");
      const place=()=>{
        fl.classList.remove("fl-tb","fl-band");
        if(!tools)return;
        // A box is a flow's node or a sequence's lane head (a sequence has no .fl-node: its heads run along the top).
        const boxes=[];fl.querySelectorAll(".fl-node,.sq-part").forEach(n=>{const r=n.getBoundingClientRect();if(r.width&&r.height)boxes.push(r);});
        const at=()=>{let l=1/0,t=1/0,r=-1/0,b=-1/0;tools.querySelectorAll("button").forEach(x=>{const q=x.getBoundingClientRect();l=Math.min(l,q.left);t=Math.min(t,q.top);r=Math.max(r,q.right);b=Math.max(b,q.bottom);});return {l,t,r,b};};
        const covers=(q)=>boxes.some(x=>(sw||(x.left<q.r&&x.right>q.l))&&x.top<q.b&&x.bottom>q.t);
        const q=at();if(!(q.b>q.t)||!covers(q))return;
        const th=Math.ceil(q.b-q.t);
        fl.style.setProperty("--fl-tb",Math.max(6,boxH-th-6)+"px");fl.classList.add("fl-tb");
        if(!covers(at()))return;
        fl.classList.remove("fl-tb");fl.style.setProperty("--fl-band",(th+6)+"px");fl.classList.add("fl-band");
      };
      apply();place();
      // A swap that shows this drawing again (flowNarrow) fits the frame to it again.
      if(trace)fig.addEventListener("fl-swap",()=>{if(fl.hasAttribute("hidden")||!svg.getBoundingClientRect().width)return;fitFrame();vb=start();apply();place();});
      // A web font that lands later can widen the scale button: place the tools again then.
      if(document.fonts&&document.fonts.ready)document.fonts.ready.then(place);
      // Playback asks for the step it is on: if it is outside the view (a wide flow at 390 starts panned), centre it.
      fl.__reveal=(el)=>{
        if(typeof el.getBBox!=="function")return;
        const b=el.getBBox(),m=12;
        if(b.x>=vb.x+m&&b.y>=vb.y+m&&b.x+b.width<=vb.x+vb.w-m&&b.y+b.height<=vb.y+vb.h-m)return;
        // Never past the drawing's own edges when it is larger than the view on that axis.
        const cx=b.x+b.width/2-vb.w/2,cy=b.y+b.height/2-vb.h/2;
        if(vb.w<W)vb.x=Math.max(0,Math.min(W-vb.w,cx));
        if(vb.h<H)vb.y=Math.max(0,Math.min(H-vb.h,cy));
        apply();
      };
      // In a scrolling frame the step is brought into the frame by scrolling it, when it is not already whole in it.
      {const pan=fl.__reveal;fl.__reveal=(el)=>{
        pan(el);
        if(!sw||typeof el.getBBox!=="function")return;
        const b=el.getBBox(),k=sw/vb.w,l=(b.x-vb.x)*k,r=(b.x+b.width-vb.x)*k,m=8;
        if(l<fl.scrollLeft+m||r>fl.scrollLeft+frame-m)fl.scrollLeft=Math.round(Math.max(0,Math.min(sw-frame,(l+r)/2-frame/2)));
      };}
      // A part reached with Tab after zooming in may be outside the frame: bring it in, so the focus ring is on screen.
      svg.addEventListener("focusin",e=>{const t=e.target.closest?e.target.closest(".fl-node,.fl-edge,.fl-gtoggle,.sq-part,.sq-msg"):null;if(t)fl.__reveal(t);});
      fl.querySelector(".fl-tools").addEventListener("click",e=>{const z=e.target.closest("[data-z]");if(!z)return;
        // 1.5x a press, from where the last press is heading when it is still on its way.
        if(z.dataset.z==="reset")ease(start());else ease(zoomTo(z.dataset.z==="in"?1/1.5:1.5,undefined,undefined,goal||vb));});
      // One finger or the mouse drags; two fingers pinch: the distance between them is the zoom, about the point
      // between them, and that point carries the drawing with it when the fingers travel.
      let drag=null,pinch=0,mid=null;const pts=new Map();
      const span=()=>{const p=[...pts.values()];return Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);};
      const between=()=>{const p=[...pts.values()];return {x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2};};
      svg.addEventListener("pointerdown",e=>{
        pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
        stopTween();
        if(e.pointerType==="touch")fl.classList.add("touched");
        if(pts.size===2){pinch=span();mid=between();drag=null;svg.classList.remove("drag");return;}
        // A finger on a flow record's strip scrolls it (and the page) the browser's own way: nothing is dragged by hand.
        if(strip&&e.pointerType==="touch"&&!zoomed())return;
        if(e.target.closest(".fl-node,.fl-gtoggle,.sq-msg,.sq-link,.el-n"))return;drag={x:e.clientX,y:e.clientY};svg.classList.add("drag");try{svg.setPointerCapture(e.pointerId);}catch(_){}});
      svg.addEventListener("pointermove",e=>{
        if(pts.has(e.pointerId))pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(pts.size===2&&pinch){
          const d=span(),m=between();
          if(d>0){zoom(pinch/d,mid.x,mid.y);pinch=d;}
          const k=vb.w/(svg.getBoundingClientRect().width||1);vb.x-=(m.x-mid.x)*k;vb.y-=(m.y-mid.y)*k;mid=m;apply();
          return;}
        if(!drag)return;const k=vb.w/svg.getBoundingClientRect().width;
        // The mouse on a flow record's strip moves the strip in its frame (the drawing is whole in it, so nothing is dragged out of sight); up and down only where the drawing is taller than the frame.
        if(strip&&!zoomed()){fl.scrollLeft-=e.clientX-drag.x;if(vb.h<H){vb.y=Math.max(0,Math.min(H-vb.h,vb.y-(e.clientY-drag.y)*k));apply();}drag={x:e.clientX,y:e.clientY};return;}
        vb.x-=(e.clientX-drag.x)*k;vb.y-=(e.clientY-drag.y)*k;drag={x:e.clientX,y:e.clientY};apply();});
      const end=(e)=>{pts.delete(e.pointerId);pinch=0;mid=null;drag=null;svg.classList.remove("drag");};
      svg.addEventListener("pointerup",end);svg.addEventListener("pointercancel",end);
      // Print gets the whole drawing as a static SVG, whatever the pan and zoom state is.
      const toPrint=(on)=>{if(on){svg.setAttribute("viewBox","0 0 "+W+" "+H);svg.style.height="auto";}else{svg.style.height=boxH+"px";apply();}};
      const pm=matchMedia("print");
      pm.addEventListener("change",e=>toPrint(e.matches));
      addEventListener("beforeprint",()=>toPrint(true));addEventListener("afterprint",()=>toPrint(false));
      // A drawing first shown by the print styles (a sequence hidden under 480px) starts in its print form.
      if(pm.matches)toPrint(true);
    };
    if(svg.getBoundingClientRect().width)init();
    else{const ro=new ResizeObserver(()=>{if(svg.getBoundingClientRect().width){ro.disconnect();init();}});ro.observe(svg);}
  });
}
`;
