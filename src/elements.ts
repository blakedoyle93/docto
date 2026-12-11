// Element anchors: the parts of a drawn record a comment can point at (a chart bar, a flow box or arrow, a sequence
// message, a timeline row, an options row, a figure hotspot, an impact tile). An anchor is (record id, element key).
// Keys are worked out from the record alone, the same way at render time and when the server checks a comment, so a
// key the page sends either names a real element or is refused. Pure, plus the page script and its styles.
import type { Doc, DocRecord } from "./records.js";
import { formatDate } from "./timeline-view.js";
import { convertMarkdown } from "./markdown.js";
import { screenLabel } from "./mock.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const MAX_ELEMENT_KEY = 120;
const MAX_LABEL = 90;
// Control and direction characters never belong in a key: they hide what it says.
const HIDDEN = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]");

/**
 * A key is short, visible text. It may hold < and >: a key is only ever compared, or written out escaped (as an
 * attribute value or as text), never as markup. A chart label that is too long or holds hidden characters is not commentable.
 */
export function validElementKey(k: unknown): k is string {
  return typeof k === "string" && k.length > 0 && k.length <= MAX_ELEMENT_KEY && k === k.trim() && !HIDDEN.test(k);
}

export interface ElementRef {
  key: string;
  /** What the chip says: "Bar · 27 Oct: 31 orders". Plain text. */
  label: string;
  /**
   * Sequence messages, timeline rows and figure hotspots only: the position they were keyed by before keys were
   * made from content ("0", "1", ...). An old comment saved under it still finds its element while the record is unchanged.
   */
  legacy?: string;
  /** A markdown table row or cell only: where the page marks it ("1.2" row 2 of table 1, "1.2.3" its cell 3). Never saved. */
  pos?: string;
}

const STABLE_MAX = 100;

const clip = (s: string) => { const t = s.replace(/\s+/g, " ").trim(); const c = [...t]; return c.length > MAX_LABEL ? `${c.slice(0, MAX_LABEL - 1).join("")}…` : t; };
const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** A short piece of text for a key or a label: whitespace flattened, cut to n characters. */
const cut = (s: string, n: number) => { const t = s.replace(/\s+/g, " ").trim(); const c = [...t]; return c.length > n ? `${c.slice(0, n - 1).join("")}…` : t; };
/** Record types whose body is not a markdown text, so a table written in it is not drawn as one. */
const NO_TABLE_TYPES = new Set(["chart", "flow", "sequence", "timeline", "schema", "mock", "figure", "options", "impact", "diagram", "problem"]);

/**
 * Every element of a record a comment can anchor to, in drawing order. Deterministic:
 * chart: the x label of each row; flow: a node id, and "a>b" for an edge; options: the row key; impact: "tile".
 * Where two of those would share a key (two chart rows with one label, two arrows between the same boxes) the first has it.
 * A sequence message, a timeline row and a figure hotspot have no id in the source, so their key is their own content
 * ("Buyer > Bank: Approve?", "2026-12-01 Paid", the hotspot's label), with " #2", " #3" for a repeat. Inserting or
 * re-ordering other rows therefore never moves a comment: its key either still names the same content or names nothing.
 */
export function elementsOf(r: DocRecord): ElementRef[] {
  const out: ElementRef[] = [];
  const seen = new Set<string>();
  const add = (key: string, label: string) => {
    if (!validElementKey(key) || seen.has(key)) return;
    seen.add(key);
    out.push({ key, label: clip(label) });
  };
  const times = new Map<string, number>();
  /** A key from content: whitespace and hidden characters flattened, cut to length, numbered when it repeats. */
  const stable = (text: string, label: string, legacy?: string, pos?: string) => {
    const flat = text.replace(new RegExp(HIDDEN.source, "g"), " ").replace(/\s+/g, " ").trim();
    // Cut by code points but never past STABLE_MAX UTF-16 units: validElementKey counts units, so a row of emoji stays commentable.
    let cutTo = "";
    for (const ch of flat) { if (cutTo.length + ch.length > STABLE_MAX) break; cutTo += ch; }
    const base = cutTo.trim() || "(blank)";
    const n = (times.get(base) ?? 0) + 1;
    times.set(base, n);
    let key = n === 1 ? base : `${base} #${n}`;
    // "a #2" written by hand as content could collide with the second "a": keep counting until the key is free.
    for (let k = n + 1; seen.has(key); k++) key = `${base} #${k}`;
    seen.add(key);
    if (!validElementKey(key)) return;
    out.push({ key, label: clip(label), ...(legacy !== undefined ? { legacy } : {}), ...(pos !== undefined ? { pos } : {}) });
  };
  if (r.chart) {
    const kind = r.chart.kind === "bar" || r.chart.kind === "stacked" ? "Bar" : "Point";
    // A stack is named by its total; the key stays the x label, so a comment on a stacked bar anchors like any other.
    for (const row of r.chart.rows) add(row.label, `${kind} · ${row.label}: ${num(row.value + (row.series ?? []).reduce<number>((a, v) => a + (v ?? 0), 0))} ${r.chart.unit}`);
  } else if (r.flow) {
    const name = new Map(r.flow.nodes.map((n) => [n.id, n.label.replace(/\s*\n\s*/g, " ")]));
    for (const n of r.flow.nodes) add(n.id, `Box · ${name.get(n.id)}`);
    for (const e of r.flow.edges) add(`${e.from}>${e.to}`, `Arrow · ${name.get(e.from)} → ${name.get(e.to)}${e.label ? `: ${e.label}` : ""}`);
  } else if (r.sequence) {
    let i = 0;
    for (const s of r.sequence.steps) if (s.kind === "msg") stable(`${s.from} > ${s.to}: ${s.label}`, `Message · ${s.from} → ${s.to}: ${s.label}`, String(i++));
  } else if (r.timeline) {
    r.timeline.rows.forEach((row, i) => stable(`${row.date} ${row.label}`, `Moment · ${formatDate(row.date)}: ${row.label}`, String(i)));
  } else if (r.options) {
    for (const row of r.options.rows) add(row.key, `Option · ${row.key}: ${row.title}`);
  } else if (r.figure) {
    r.figure.hotspots.forEach((h, i) => stable(h.label, `Spot ${i + 1} · ${h.label}`, String(i + 1)));
  } else if (r.impact) {
    add("tile", `Tile · ${r.impact.who}`);
  } else if (r.schema) {
    // Keys are the names: a table "refunds", a column "refunds.amount_cents", a foreign key "refunds.order_id > orders.id".
    // Renaming one gives it a new key, so a comment on the old name no longer finds it. Nothing else about a column is in its key.
    for (const t of r.schema.tables) {
      add(`table ${t.name}`, `Table ${t.name}`);
      for (const c of t.cols) {
        add(`column ${t.name}.${c.name}`, `Column ${t.name}.${c.name}`);
        if (c.fk) add(`relation ${t.name}.${c.name} > ${c.fk.table}.${c.fk.col}`, `Relation ${t.name}.${c.name} → ${c.fk.table}.${c.fk.col}`);
        const was = c.was?.fk;
        if (was && (was.table !== c.fk?.table || was.col !== c.fk?.col)) add(`relation ${t.name}.${c.name} > ${was.table}.${was.col}`, `Relation ${t.name}.${c.name} → ${was.table}.${was.col} (before)`);
      }
    }
    if (r.extra.migration) add("migration", `Migration · ${r.extra.migration}`);
  } else if (r.mock) {
    for (const sc of r.mock.screens) add(`screen ${sc.id}`, `Screen · ${screenLabel(sc)}`);
  }
  // A markdown table in a text body: each row by its first cell, each other cell by its row and its own column heading. Keys come
  // from the words, so inserting a row elsewhere moves nothing (unless its first cell repeats an existing one: that row then
  // keys on first and second cell, so its old comments orphan; they never move to another row). The table's own header is not in a row key (editing one heading
  // must not rekey every row); only that column's cells follow their heading.
  if (!NO_TABLE_TYPES.has(r.type) && r.body.includes("|")) {
    // The same call (and cache entry) the page draws from; a timeout can then never leave the two disagreeing.
    const conv = convertMarkdown(r.body, true);
    const flatCell = (s: string) => s.replace(new RegExp(HIDDEN.source, "g"), " ").replace(/\s+/g, " ").trim();
    // Each row's key text before any numbering. A first cell that repeats in its table is told apart by the second cell.
    const bases = conv.tables.map((grid) => {
      const firsts = new Map<string, number>();
      for (const cells of grid.slice(1)) { const f = flatCell(cells[0] ?? ""); firsts.set(f, (firsts.get(f) ?? 0) + 1); }
      return grid.slice(1).map((cells) => {
        const f = flatCell(cells[0] ?? "");
        return (firsts.get(f) ?? 0) > 1 && cells.length > 1 ? `${f} | ${flatCell(cells[1] ?? "")}` : f;
      });
    });
    // Two tables with a row of the same key would share one key space (deleting the first would hand its comments to the second).
    // Only the clashing rows are qualified (a "Total" row in two tables must not rekey every other row), by the words just above
    // their table, else its header, else both: never by order. Deleting one table orphans the other's shared rows, never moves them.
    const owners = new Map<string, number>();
    for (const b of bases) for (const k of new Set(b)) owners.set(k, (owners.get(k) ?? 0) + 1);
    const clashing = conv.tables.map((_g, ti) => (bases[ti] ?? []).some((k) => (owners.get(k) ?? 0) > 1));
    const quals = conv.tables.map((grid, ti) => {
      const ctx = cut(flatCell(conv.tableContext[ti] ?? ""), 30);
      const hd = cut(flatCell((grid[0] ?? []).filter(Boolean).join(", ")), 30);
      return [ctx, hd, ctx && hd ? `${ctx} · ${hd}` : ""].filter(Boolean);
    });
    const qual = (ti: number): string => {
      const mine = quals[ti] ?? [];
      const taken = (q: string) => conv.tables.some((_g, tj) => tj !== ti && clashing[tj] && (quals[tj] ?? []).includes(q));
      return mine.find((q) => !taken(q)) ?? mine[mine.length - 1] ?? "";
    };
    conv.tables.forEach((grid, ti) => {
      const head = grid[0] ?? [];
      const q = clashing[ti] ? qual(ti) : "";
      grid.forEach((cells, ri) => {
        if (ri === 0) return;
        const base = bases[ti]?.[ri - 1] ?? "";
        const pre = q && (owners.get(base) ?? 0) > 1 ? `${q}: ` : "";
        const first = cut(cells[0] ?? "", 30) || "(blank)";
        // The whole first cell goes in the key (stable() cuts at STABLE_MAX); only the chip text is shortened.
        stable(`${pre}${base}`, `Row · ${first}`, undefined, `${ti + 1}.${ri}`);
        // The first cell is the row's own handle (pointing at it comments on the row).
        cells.forEach((c, ci) => {
          if (ci === 0) return;
          const h = cut(head[ci] ?? "", 20) || `column ${ci + 1}`;
          // A long row name leaves room for the heading, or every column of the row would be cut to the same key.
          const room = Math.max(10, STABLE_MAX - [...pre].length - [...h].length - 3);
          stable(`${pre}${cut(base, room)} / ${h}`, `Cell · ${h}: ${cut(c, 40) || "(empty)"}`, undefined, `${ti + 1}.${ri}.${ci}`);
        });
      });
    });
  }
  return out;
}

/**
 * The lookup a view uses to mark up its own parts. A view knows a chart row by its label and a flow box by its id,
 * so those are looked up by key; it knows a message, a timeline row and a hotspot only by position, so those are
 * looked up by position ("0", "1", ...; hotspots from "1") and the element found carries the content key.
 */
export function elementMap(r: DocRecord): Map<string, ElementRef> {
  return new Map(elementsOf(r).map((e) => [e.pos ?? e.legacy ?? e.key, e]));
}

/** record id -> its element keys. Hidden records have none: a comment must not be able to probe for them. */
export function elementKeys(doc: Doc): Map<string, Set<string>> {
  return new Map(doc.records.filter((r) => r.visibility !== "hidden").map((r) => [r.id, new Set(elementsOf(r).map((e) => e.key))]));
}

/** record id -> the positions old comments may still be saved under. Never accepted for a new comment. */
export function legacyElementKeys(doc: Doc): Map<string, Set<string>> {
  return new Map(doc.records.filter((r) => r.visibility !== "hidden").map((r) => [r.id, new Set(elementsOf(r).flatMap((e) => (e.legacy ? [e.legacy] : [])))]));
}

/**
 * The attributes that make a part of a drawing commentable: its key, its chip text, a tab stop.
 * `at` is where the count badge goes inside an SVG (drawing units); HTML elements place theirs with CSS.
 * Empty when the element has no valid key.
 */
export function elAttrs(e: ElementRef | undefined, opts: { at?: { x: number; y: number }; tab?: boolean; cell?: boolean } = {}): string {
  if (!e) return "";
  // A table cell is pointed at (hover) but never a tab stop, and the arrow keys skip it: the row is the keyboard's part.
  return ` data-el="${esc(e.key)}"${e.legacy ? ` data-el-i="${esc(e.legacy)}"` : ""} data-el-label="${esc(e.label)}"${opts.cell ? ' data-el-cell="1"' : opts.tab === false ? "" : ' tabindex="0"'}${opts.cell ? "" : ' aria-keyshortcuts="c"'}${opts.at ? ` data-bx="${opts.at.x}" data-by="${opts.at.y}"` : ""}`;
}

/**
 * Marks the rows and cells of the markdown tables in a record's body (converted with markdownToHtmlParts, which leaves
 * a position on each) with their parts. A position with no part (a header cell, a first cell) loses its marker.
 */
export function tableAttrs(html: string, els: Map<string, ElementRef>): string {
  if (!html.includes(' data-tp="')) return html;
  // Only inside a real <tr>, <td> or <th> open tag: text that merely shows such a tag (inline code) is escaped by then, and must stay as written.
  return html.replace(/<(?:tr|td|th)\b[^>]*>/g, (tag) => tag.replace(/ data-tp="(\d+(?:\.\d+){1,2})"/, (_m, p: string) => elAttrs(els.get(p), { cell: p.split(".").length === 3 })));
}

export const ELEMENTS_CSS = `
/* The comment mark is an outline glyph on the paper, never a filled ink disc: an ink disc with a number is the chart's annotation (P3), and a filled disc is the brightest thing on a dark page. */
.el-dot{position:fixed;z-index:8;left:var(--ex,0);top:var(--ey,0);display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:1px solid var(--hair);border-radius:50%;background:var(--paper);color:var(--ink);cursor:pointer}
.el-dot::before{content:"";position:absolute;inset:-4px}
/* While the highlight toolbar is up it carries Comment: the hover dot steps away instead of sitting on the toolbar's corner. */
body:has(#ask-pop:not([hidden])) .el-dot,body:has(.hm-pop:not([hidden])) .el-dot{display:none}
.el-dot svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round}
.el-dot:hover,.el-dot:focus-visible{background:var(--hair-soft);border-color:var(--ink)}
[data-el]{scroll-margin:120px}
.ch-row[data-el]>button.el-n{right:auto;left:calc(100% + 2px);top:50%;margin-top:-11px}
@media (max-width:699px){.ch-row[data-el]>button.el-n{left:auto;right:0;top:-4px;margin-top:0}}
.ch-row[data-el],.chp-col[data-el],.tl-row[data-el],.tile[data-el],.hops li[data-el]{position:relative}
/* In-line badges stay in the text flow but keep position:relative, so the 44px ::before hit area is measured from the badge and not from the table or list around it. z-index:auto keeps them under a sticky first column. */
.hops li[data-el]>button.el-n{position:relative;inset:auto;z-index:auto;margin-left:8px;vertical-align:middle}
.mock-steps li[data-el]{position:relative}
.mock-steps li[data-el]>button.el-n,.sch-t caption>button.el-n,.sch-mig>button.el-n,tr[data-el]>:is(th,td):first-child>button.el-n,td[data-el]>button.el-n,.sch-t span[data-el]>button.el-n{position:relative;inset:auto;z-index:auto;margin-left:8px;vertical-align:middle}
.sch-mig[data-el]:focus-visible,.sch-t caption[data-el]:focus-visible,.sch-t tr[data-el]:focus-visible,.md-table tr[data-el]:focus-visible,.sch-t span[data-el]:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.sch-t tr[data-el]:hover>td,.md-table tr[data-el]:hover>td{background-color:color-mix(in oklch,var(--ink) 6%,transparent)}
.md-table td[data-el]:hover{background-color:color-mix(in oklch,var(--ink) 12%,transparent)}
.sch-t span[data-el]:hover{background-color:color-mix(in oklch,var(--ink) 14%,transparent)}
.sch-edge[data-el]{cursor:pointer}
.sch-edge[data-el]:focus-visible{outline:none}
.sch-edge[data-el]:focus-visible path:not(.fl-ehit){stroke:var(--brand-pink);stroke-width:3}
.ch-row[data-el]:hover,.ch-row[data-el]:focus-visible,.tl-row[data-el]:hover,.opts tr[data-el]:hover>*{background-color:color-mix(in oklch,var(--ink) 10%,transparent)}
.opts tr[data-el]:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.fl-node[data-el]{cursor:pointer}
.el-menu{position:fixed;z-index:9;left:var(--ex,0);top:var(--ey,0);display:grid;gap:2px;max-width:min(320px,calc(100vw - 16px));margin:0;padding:6px;border:1px solid var(--hair);border-radius:10px;background:var(--paper);box-shadow:0 6px 24px rgba(0,0,0,.16)}
.el-menu[hidden]{display:none}
.el-menu button{display:block;width:100%;min-height:44px;padding:8px 10px;border:0;border-radius:6px;background:none;color:var(--ink);font:500 var(--t2)/1.35 var(--sans);text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.el-menu button:hover,.el-menu button:focus-visible{background:var(--blue-tint);outline:none}
@media print{.el-menu{display:none!important}}
.fl-ehit{fill:none;stroke:transparent!important;stroke-width:16!important;marker-end:none;pointer-events:stroke}
.fl-edge[data-el]:focus-visible,.fl-node[data-el]:focus-visible{outline:none}
.fl-edge[data-el]:focus-visible path:not(.fl-ehit){stroke:var(--brand-pink);stroke-width:3}
.fl-node[data-el]:focus-visible>rect,.fl-node[data-el]:focus-visible>polygon{stroke:var(--brand-pink);stroke-width:3}
.el-n{display:inline-flex;align-items:center;justify-content:center;gap:3px;min-width:22px;height:22px;padding:0 3px;border:0;border-radius:var(--r);background:var(--paper);color:var(--ink);font:700 12px/1 var(--sans);font-variant-numeric:lining-nums;cursor:pointer}
.el-n svg{width:16px;height:16px;fill:var(--paper);stroke:currentColor;stroke-width:1.5;stroke-linejoin:round}
button.el-n{position:absolute;right:-6px;top:-10px;z-index:1}
.chp-col[data-el]>button.el-n{top:auto;bottom:5px;right:50%;transform:translateX(50%);z-index:4}
button.el-n::before{content:"";position:absolute;inset:-11px}
.fig-img>button.el-n{right:auto;top:auto;transform:translate(6px,-28px)}
.opts th>button.el-n{position:static;margin:0 0 0 8px;vertical-align:middle}
.el-n.done{color:var(--graphite)}
g.el-n{cursor:pointer}
g.el-n circle{fill:var(--paper);stroke:var(--ink);stroke-width:1.5}
g.el-n.done circle{stroke:var(--graphite)}
g.el-n text{fill:var(--ink);font:700 11px var(--sans);pointer-events:none}
g.el-n path{fill:none;stroke:var(--ink);stroke-width:1.3;stroke-linejoin:round;pointer-events:none}
g.el-n.done path{stroke:var(--graphite)}
g.el-n:focus-visible{outline:none}g.el-n:focus-visible circle:not(.el-hit){stroke:var(--brand-pink);stroke-width:3}
g.el-n circle.el-hit,g.el-n.done circle.el-hit{fill:transparent;stroke:none;pointer-events:all}
.el-flash{animation:el-flash 1.6s var(--ease)}
@keyframes el-flash{0%,60%{outline:3px solid var(--ink);outline-offset:3px}100%{outline:3px solid transparent;outline-offset:3px}}
svg .el-flash{outline:none;animation:none}
svg .el-flash>rect,svg .el-flash>polygon,svg .el-flash>path:not(.fl-ehit),svg .el-flash>line,svg .el-flash>circle{stroke:var(--ink)!important;stroke-width:4!important}
@media (prefers-reduced-motion:reduce){.el-flash{outline:3px solid var(--ink);outline-offset:3px}}
/* The part a hovered, focused or open comment card is about: the flash's ring, held for as long as the card is. */
.el-on{outline:3px solid var(--ink);outline-offset:3px}
svg .el-on{outline:none}
svg .el-on>rect,svg .el-on>polygon,svg .el-on>path:not(.fl-ehit),svg .el-on>line,svg .el-on>circle{stroke:var(--ink)!important;stroke-width:4!important}
.ask-chip,.q-el{display:inline-flex;align-items:center;gap:6px;max-width:100%;min-height:28px;margin:0 0 8px;padding:3px 10px;border:1px solid var(--ink);border-radius:var(--round);background:var(--hair-soft);color:var(--ink);font:600 var(--t1)/1.3 var(--sans);letter-spacing:.02em;text-align:left;text-transform:none}
.pop .ask-chip{background:var(--paper)}
.query .q-el{margin:6px 0 0;cursor:pointer}
.query button.q-el{min-height:32px}
.query button.q-el:hover{border-color:var(--ink)}
.query .q-el-gone{border-style:dashed;border-color:var(--red);background:none;color:var(--red);cursor:default}
.q-el-k{color:var(--graphite);text-decoration:line-through}
@media print{.el-dot,.el-n{display:none!important}}
`;

/**
 * Page script. Runs inside the ask script's scope: uses main, el, recOf, findRec, focusAsk, say, reducedMotion,
 * showPop, showMore and the ask state (cur, serverUp). Defines elFind, elLabel, openElementComment, flashElement, elBadges.
 */
export const ELEMENTS_SCRIPT = `
const SVGNS="http://www.w3.org/2000/svg";
const elDot=el("button","el-dot");elDot.type="button";elDot.hidden=true;
elDot.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3h11v8h-6l-3 2.5V11h-2z"/></svg>';
document.body.append(elDot);
let elAt=null,elTimer=0,elWhole=false,elTouch=false;
function elOwn(t){return t&&t.closest?t.closest("[data-el]"):null;}
// A drawing and its list view carry the same keys. elAll: every element of the record with the key.
// elFind: the one on screen (under 480px a sequence shows its list, not its drawing), else the first.
// A key is compared, never put into a selector: it is whatever a review file says.
function elResolve(rec,key){
  if(!rec||typeof key!=="string"||!key)return {els:[],legacy:false};
  const all=[...rec.querySelectorAll("[data-el]")].filter(x=>recOf(x)===rec);
  const els=all.filter(x=>x.getAttribute("data-el")===key);
  if(els.length)return {els:els,legacy:false};
  // A comment saved before keys were made from content names a position. It finds its element by position only.
  return {els:all.filter(x=>x.getAttribute("data-el-i")===key),legacy:true};
}
function elAll(rec,key){return elResolve(rec,key).els;}
// Where a saved comment points now. els is empty when its element is gone, and also when it was saved by position
// and the record has changed since (stale): the position may now be another element, and a comment never moves.
// While applyAsks runs, elPlan has already worked out where every comment points (one pass of reads, before any
// card or badge is written), and elFor answers from that.
let elCache=null;
function elPlan(list){
  const parts=new Map(),plan=new Map();
  list.forEach(a=>{
    if(!a.anchor||!a.anchor.element)return;
    const rec=findRec(a.anchor.recordId);
    if(!rec){plan.set(a.id,{rec:null,els:[],stale:false,shown:null});return;}
    let all=parts.get(rec);
    if(!all){all=[...rec.querySelectorAll("[data-el]")].filter(x=>recOf(x)===rec);parts.set(rec,all);}
    const key=a.anchor.element;
    let els=all.filter(x=>x.getAttribute("data-el")===key),legacy=false;
    if(!els.length){els=all.filter(x=>x.getAttribute("data-el-i")===key);legacy=true;}
    const stale=legacy&&els.length>0&&(rec.getAttribute("data-hash")||"")!==(a.anchor.recordHash||"");
    plan.set(a.id,{rec:rec,els:stale?[]:els,stale:stale,shown:null});
  });
  // Which of a drawing and its list view is on screen needs layout: asked for all of them here, in one go.
  plan.forEach(p=>{p.shown=elOnScreen(p.els);});
  elCache=plan;
}
function elFor(a){
  if(elCache&&elCache.has(a.id))return elCache.get(a.id);
  const rec=findRec(a.anchor.recordId);
  if(!rec)return {rec:null,els:[],stale:false};
  const r=elResolve(rec,a.anchor.element);
  const stale=r.legacy&&r.els.length>0&&(rec.getAttribute("data-hash")||"")!==(a.anchor.recordHash||"");
  const els=stale?[]:r.els;
  return {rec:rec,els:els,stale:stale,shown:elOnScreen(els)};
}
function elOnScreen(els){return els.find(x=>typeof x.getClientRects!=="function"||x.getClientRects().length>0)||els[0]||null;}
function elFind(rec,key){
  return elOnScreen(elAll(rec,key));
}
function elLabel(t){return t.getAttribute("data-el-label")||t.getAttribute("data-el")||"";}
// Whole-record mode: elAt is the record itself. The dot sits just outside its top right corner, like a part's; held under the sticky bar and inside the record's height
// (a tall record scrolled past its top keeps its dot at the bar); and stepped left, then down, off anything at that edge that has a use of its own.
function elPlaceWhole(){
  const rb=elAt.getBoundingClientRect(),w=typeof innerWidth==="number"?innerWidth:1e4,h=typeof innerHeight==="number"?innerHeight:1e4;
  const bar=document.querySelector(".bar"),barB=bar&&bar.getBoundingClientRect?Math.max(0,bar.getBoundingClientRect().bottom):0;
  if(rb.width<=0||rb.bottom<=barB+4||rb.top>=h){elHide();return;}
  // A nested record (evidence under its claim) sits just under the parent's own buttons, such as "Show 48 words": those count too.
  const up=elAt.parentElement&&elAt.parentElement.closest?elAt.parentElement.closest(".rec"):null;
  const own=[...elAt.querySelectorAll(".fl-tools,.mock,.mock-frame,.mock-device,.mock-bar,.mock-trace,button,a,th,summary>*")];
  const par=up?[...up.querySelectorAll("button,a")].filter(o=>!elAt.contains(o)):[];
  const obs=own.concat(par)
    .filter(o=>!o.classList.contains("ask-rec")).map(o=>o.getBoundingClientRect()).filter(b=>b.width>0&&b.height>0);
  const hit=(px,py)=>obs.find(b=>px<b.right+4&&px+28>b.left-4&&py<b.bottom+4&&py+28>b.top-4);
  const x0=rb.right-28;
  let px=x0,py=Math.min(Math.max(rb.top-26,barB+4),rb.bottom-28);
  // Under 700px there is no margin: the dot sits at the right end of the record's source line, never on its words (P18).
  const foot=w<700&&elAt.querySelectorAll?[...elAt.querySelectorAll(":scope > .rbody > .src-wrap, :scope > .rbody > .rec-foot")].find(f=>f.getBoundingClientRect&&f.getBoundingClientRect().height>0):null,fb=foot?foot.getBoundingClientRect():null;
  if(fb&&fb.height>0&&fb.top>barB+4&&fb.top<h)py=fb.top+Math.max(0,(fb.height-28)/2);
  for(let i=0;i<16;i++){
    const o=hit(px,py);if(!o)break;
    if(o.left-32>=rb.left){px=o.left-32;}
    else{px=x0;py=Math.min(Math.max(py,o.bottom+4),rb.bottom-28);if(py>=rb.bottom-28)break;}
  }
  elDot.style.setProperty("--ex",Math.max(4,Math.min(w-32,px))+"px");
  elDot.style.setProperty("--ey",Math.max(barB+4,Math.min(h-32,py))+"px");
}
function elPlace(){
  if(!elAt||elDot.hidden)return;
  if(elWhole){elPlaceWhole();return;}
  const r=elAt.getBoundingClientRect(),w=typeof innerWidth==="number"?innerWidth:1e4,h=typeof innerHeight==="number"?innerHeight:1e4;
  // Just outside the top right corner of the element, so it never covers what a click on the element is aimed at; kept on the page. A chart column has its value, note flag and tooltip
  // up there, so its dot sits at the foot; a chart row has its value at the right end, so the dot sits past it.
  // Scrolled out of view: the dot would only hang at the edge of the page.
  // The sticky bar (z-index 5) is above the dot: a part whose bottom is under the bar has nothing to point at, and the dot never rises above the bar's bottom edge.
  const bar=document.querySelector(".bar"),barB=bar&&bar.getBoundingClientRect?Math.max(0,bar.getBoundingClientRect().bottom):0;
  if(r.bottom<=barB||r.bottom<0||r.top>h){elHide();return;}
  const col=elAt.classList.contains("chp-col"),row=elAt.classList.contains("ch-row");
  const rec=recOf(elAt),rb=rec&&rec.getBoundingClientRect?rec.getBoundingClientRect():null;
  const fit=(px,py)=>{
    // The dot sits against the record it comments on, never over what is beside it (a mock panel, the rail) or above it (the record before): a drawing wider than its record, or the first part of a record, is held to the record's own box.
    if(rb&&rb.width>0){px=Math.max(rb.left,Math.min(px,rb.right-28));py=Math.max(rb.top,Math.min(py,rb.bottom-28));}
    return [Math.max(4,Math.min(w-32,px)),Math.max(barB+4,Math.min(h-32,py))];
  };
  // Would a dot at (px,py) touch the zoom tools of this record's drawing or the record's own comment icon (4px of air counted)?
  const clash=(px,py)=>{
    if(!rec||!rec.querySelectorAll)return false;
    const others=[...rec.querySelectorAll(".fl-tools")];
    return others.some(o=>{const b=o.getBoundingClientRect();return b.width>0&&px<b.right+4&&px+28>b.left-4&&py<b.bottom+4&&py+28>b.top-4;});
  };
  let x=row?r.right+4:r.right-6,y=col?r.bottom+2:row?r.top+r.height/2-14:r.top-22;
  let p=fit(x,y);
  // Above the bar, or on the tools or the record icon: step to the part's bottom right (a chart column's dot is already at its foot).
  if(!col&&(y<barB+4||clash(p[0],p[1])))p=fit(x,r.bottom-6);
  elDot.style.setProperty("--ex",p[0]+"px");
  elDot.style.setProperty("--ey",p[1]+"px");
}
// The record icon's own button (one a record, for the keyboard): it names the whole record.
function elRecBtn(rec){return rec?rec.querySelector(":scope > .rbody > .rec-foot > .ask-rec"):null;}
function elShow(t,whole){
  clearTimeout(elTimer);
  if(!recOf(t))return;
  const same=elAt===t&&elWhole===!!whole&&!elDot.hidden;
  elAt=t;elWhole=!!whole;elDot.hidden=false;
  if(!same){
    const b=whole?elRecBtn(t):null;
    elDot.setAttribute("aria-label",whole?(b&&b.getAttribute("aria-label"))||"Comment on this record":"Comment on "+elLabel(t));elDot.title="Comment on this";
  }
  elPlace();
}
function elHide(){clearTimeout(elTimer);elAt=null;elWhole=false;elDot.hidden=true;}
// Leaving the element starts a short wait, so the pointer can cross the gap to the dot. A touch screen has no leaving: the dot stays on the last record or part tapped.
function elLeave(){clearTimeout(elTimer);if(elTouch)return;elTimer=setTimeout(elHide,700);}
// A record with its own comment button (the calm view has none) gets the whole-record dot when the pointer is in it and not on one of its parts.
function elRecOf(x){const r=recOf(x);return r&&elRecBtn(r)?r:null;}
main.addEventListener("pointerover",(e)=>{
  elTouch=e.pointerType==="touch";
  const t=elOwn(e.target);
  if(t){elShow(t,false);return;}
  const r=elRecOf(e.target);
  if(r)elShow(r,true);else if(elAt){if(elTouch)elHide();else elLeave();}
});
main.addEventListener("pointerleave",()=>{if(elAt)elLeave();});
main.addEventListener("focusin",(e)=>{const t=elOwn(e.target);if(t&&t===e.target){elShow(t);elStop(t);}});
// One tab stop a drawing: Tab goes to the drawing, the arrow keys go from part to part inside it.
// A table cell is pointed at, never walked to: its row is the keyboard's part.
const EL_GROUP=".fl-svg,.hops,.chp-plot,.ch-rows,.tl,.opts,.fig-img,.tiles,.sch-t,.sch-svg,.mock-steps,.md-table";
function elGroup(t){const g=t.closest(EL_GROUP)||recOf(t);return g?[...g.querySelectorAll("[data-el]")].filter(x=>(x.closest(EL_GROUP)||recOf(x))===g&&!x.hasAttribute("data-el-cell")):[t];}
function elStop(t){elGroup(t).forEach(x=>x.setAttribute("tabindex",x===t?"0":"-1"));}
function elRove(){
  const done=new Set();
  main.querySelectorAll("[data-el]").forEach(t=>{
    const g=t.closest(EL_GROUP)||recOf(t);
    if(!g||done.has(g))return;
    done.add(g);
    // Keep the stop the reader left in this drawing, else the first part.
    // A schema ERD and a flow draw their lines before their boxes: the tab stop starts on a table, a line is reached by the arrow keys.
    const all=elGroup(t),keep=all.find(x=>x.getAttribute("tabindex")==="0"&&x.getAttribute("data-rove")==="1")||all.find(x=>!x.classList.contains("sch-edge")&&!x.classList.contains("fl-edge"))||all[0];
    all.forEach(x=>{x.setAttribute("tabindex",x===keep?"0":"-1");x.setAttribute("data-rove","1");});
  });
}
main.addEventListener("keydown",(e)=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
  const t=e.target,k=e.key;
  if(!t||!t.hasAttribute||!t.hasAttribute("data-el"))return;
  if(k!=="ArrowRight"&&k!=="ArrowDown"&&k!=="ArrowLeft"&&k!=="ArrowUp"&&k!=="Home"&&k!=="End")return;
  const all=elGroup(t).filter(x=>x===t||typeof x.getClientRects!=="function"||x.getClientRects().length>0);
  const at=all.indexOf(t);
  const to=k==="Home"?0:k==="End"?all.length-1:Math.max(0,Math.min(all.length-1,at+(k==="ArrowRight"||k==="ArrowDown"?1:-1)));
  e.preventDefault();e.stopPropagation();
  if(all[to]&&all[to]!==t){elStop(all[to]);all[to].focus();}
});
main.addEventListener("focusout",(e)=>{if(elAt&&elOwn(e.target)===elAt)elLeave();});
elDot.addEventListener("pointerenter",()=>clearTimeout(elTimer));
elDot.addEventListener("pointerleave",elLeave);
if(typeof addEventListener==="function"){addEventListener("scroll",elPlace,{passive:true});addEventListener("resize",elPlace);}
// A badge that stands for several threads opens a list of them: one row a thread, each goes to its card.
const elMenu=el("div","el-menu");elMenu.hidden=true;elMenu.setAttribute("role","menu");elMenu.setAttribute("aria-label","Comments on this part");
document.body.append(elMenu);
let elMenuFrom=null;
function elMenuClose(back){
  if(elMenu.hidden)return;
  elMenu.hidden=true;elMenu.replaceChildren();
  const f=elMenuFrom;elMenuFrom=null;
  if(back&&f&&typeof f.focus==="function")f.focus();
}
function elMenuOpen(badge,ids){
  elMenu.replaceChildren();
  ids.forEach((id,i)=>{
    const a=asks.find(x=>x.id===id);if(!a)return;
    const said=String(a.text||"").replace(/\\s+/g," ").trim();
    const b=el("button","",(i+1)+". "+(said.length>60?said.slice(0,59)+"\u2026":said)+(a.status==="resolved"?" (resolved)":""));
    b.type="button";b.setAttribute("role","menuitem");b.setAttribute("data-el-thread",id);
    elMenu.append(b);
  });
  const r=badge.getBoundingClientRect(),w=typeof innerWidth==="number"?innerWidth:1024;
  elMenu.style.setProperty("--ex",Math.max(8,Math.min(r.left,w-328))+"px");
  elMenu.style.setProperty("--ey",(r.bottom+6)+"px");
  elMenu.hidden=false;elMenuFrom=badge;
  const first=elMenu.querySelector("button");if(first)first.focus();
}
elMenu.addEventListener("click",(e)=>{
  const b=e.target.closest("button");if(!b)return;
  const id=b.getAttribute("data-el-thread");
  elMenuClose(false);focusAsk(id);
});
elMenu.addEventListener("keydown",(e)=>{
  const k=e.key;
  if(k==="Escape"){e.preventDefault();e.stopPropagation();elMenuClose(true);return;}
  if(k!=="ArrowDown"&&k!=="ArrowUp")return;
  const all=[...elMenu.querySelectorAll("button")],at=all.indexOf(e.target);
  e.preventDefault();
  const to=all[(at+(k==="ArrowDown"?1:all.length-1))%all.length];if(to)to.focus();
});
document.addEventListener("pointerdown",(e)=>{if(!elMenu.hidden&&!elMenu.contains(e.target)&&!(e.target.closest&&e.target.closest(".el-n")))elMenuClose(false);});
function elBadgeGo(n){
  const ids=(n.getAttribute("data-el-threads")||"").split(" ").filter(Boolean);
  if(ids.length>1){if(elMenuFrom===n)elMenuClose(false);else{elMenuClose(false);elMenuOpen(n,ids);}return;}
  focusAsk(n.getAttribute("data-el-thread"));
}
function openElementComment(t){
  const rec=recOf(t);if(!rec)return;
  cur={recordId:rec.getAttribute("data-record-id"),recordHash:rec.getAttribute("data-hash")||"",quote:"",prefix:"",suffix:"",scope:"record",
    element:t.getAttribute("data-el"),elementLabel:elLabel(t),back:t,rect:()=>t.getBoundingClientRect()};
  showPop();
  showMore("comment");
}
// A click on the empty background or frame of a drawing, or on an image, comments on the record as a whole: record
// scope, no element, the chip says which ("Whole flow"). Parts, links, buttons, rows, cells and selections keep their own behaviour.
const WHOLE_LABEL={flow:"Whole flow",chart:"Whole chart",diagram:"Whole diagram",sequence:"Whole sequence",timeline:"Whole timeline",schema:"Whole schema",mock:"Whole mock",figure:"Whole image",options:"Whole options",impact:"Whole impact"};
// A markdown table in a text record: the click on the frame around its rows, or on a header cell, comments on the table as a whole.
const WHOLE_TABLE="Whole table";
const WHOLE_SKIP="[data-el],a,button,input,select,textarea,summary,label,th,td,tr,figcaption,.el-n,.fl-node,.fl-gtoggle,.sq-msg,.sq-link,[role=button],[data-jump],[contenteditable],.pb,.tl-row,.tl-text,.sch-sum,.ch-label,.ch-key,.chp-col,.ch-row,.fl-tools,.mock-trace";
// A press or click that lands on something with a behaviour of its own (a part, a link, a button, a row, a cell) is not background.
// Two exceptions: an impact tile is the whole record (its one part is the tile, so a click on its text is still a click on the record),
// and the header cells of an options or text table are the table's own frame, not a row or a cell.
function wholeSkip(x){
  let n=x;
  while(n&&n.closest){
    const s=n.closest(WHOLE_SKIP);
    if(!s)return false;
    if(s.hasAttribute("data-el")&&s.classList.contains("tile")){n=s.parentElement;continue;}
    if(s.matches("th,tr")&&s.closest(".opts thead,.md-table thead")){n=s.parentElement;continue;}
    return true;
  }
  return false;
}
let wholeDown=null;
// The press target is kept too: a pan that captures the pointer retargets the click to the svg, so a click on an edge reads as background.
main.addEventListener("pointerdown",(e)=>{wholeDown={x:e.clientX,y:e.clientY,t:e.target};},true);
function wholeTarget(e){
  const t=e.target;
  // detail>1: the second click of a double-click selects a word, it does not open a comment.
  if(!t||!t.closest||e.button>0||e.detail!==1||e.defaultPrevented)return null;
  const rec=recOf(t);if(!rec)return null;
  // The author's click on a record's words opens its text editor first (author-client.ts auWireRec, which runs before this one): one click, one thing.
  // A click on a table's header or frame there edits; a row or a cell is a part and keeps its own comment either way.
  if(rec.classList.contains("au-editing"))return null;
  const type=rec.getAttribute("data-type")||"";
  const tbl=t.closest(".md-table");
  let label=WHOLE_LABEL[type]||"";
  if(!label&&tbl&&recOf(tbl)===rec)label=WHOLE_TABLE;
  if(!label)return null;
  if(wholeSkip(t))return null;
  if(wholeDown&&wholeDown.t&&wholeDown.t.closest&&wholeSkip(wholeDown.t))return null;
  // Pointer travel: a drag that pans a flow or ends a selection is not a click.
  if(wholeDown&&(Math.abs(e.clientX-wholeDown.x)>4||Math.abs(e.clientY-wholeDown.y)>4))return null;
  const sel=typeof getSelection==="function"?getSelection():null;
  if(sel&&!sel.isCollapsed)return null;
  const box=type==="figure"?t.closest(".fig-img"):type==="options"?t.closest(".opts-wrap"):type==="impact"?t.closest(".tile"):WHOLE_LABEL[type]?t.closest("figure"):tbl;
  if(!box||recOf(box)!==rec)return null;
  // A click on a scrollbar lands on the scrolling box itself: not a click on the drawing.
  if(t===box&&(e.offsetX>box.clientWidth||e.offsetY>box.clientHeight))return null;
  return {rec:rec,label:label,box:box};
}
main.addEventListener("click",(e)=>{
  const w=wholeTarget(e);if(!w)return;
  elHide();
  // The popover opens at the click point, kept as an offset inside the box so it follows scroll (and a flow's own pan).
  const b0=w.box.getBoundingClientRect(),ox=e.clientX-b0.left,oy=e.clientY-b0.top;
  cur={recordId:w.rec.getAttribute("data-record-id"),recordHash:w.rec.getAttribute("data-hash")||"",quote:"",prefix:"",suffix:"",scope:"record",
    recordLabel:w.label,back:w.box,point:true,
    rect:()=>{const b=w.box.getBoundingClientRect(),x=b.left+ox,y=b.top+oy;return {left:x,right:x,top:y,bottom:y};}};
  showPop();
  showMore("comment");
});
elDot.addEventListener("click",()=>{
  const t=elAt;if(!t)return;
  // Whole-record mode: the record's own ask (the same one its keyboard button opens), anchored to the dot, which stays where it is.
  if(elWhole){openRecordAsk(t,elDot);return;}
  elHide();openElementComment(t);
});
// The keyboard way in: c on a focused element. Enter and Space keep what they already do there (open a link, pin, toggle).
main.addEventListener("keydown",(e)=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const t=e.target;
  // A mock's step button sits inside its screen part (an li that is not a tab stop): c on the button comments on the screen.
  // A flow's step row is the same: c on its number comments on the arrow the row stands for.
  const part=t&&t.hasAttribute&&t.hasAttribute("data-el")?t:(t&&t.classList&&(t.classList.contains("mock-step")||t.classList.contains("fl-step"))?elOwn(t):null);
  if(e.key==="c"&&part){e.preventDefault();e.stopPropagation();elHide();openElementComment(part);return;}
  if((e.key==="Enter"||e.key===" ")&&t&&t.classList&&t.classList.contains("el-n")&&t.tagName.toLowerCase()==="g"){e.preventDefault();elBadgeGo(t);}
});
main.addEventListener("click",(e)=>{
  const n=e.target.closest&&e.target.closest(".el-n");
  if(n){e.preventDefault();e.stopPropagation();elBadgeGo(n);return;}
  const g=e.target.closest&&e.target.closest("button.q-el");
  if(g){e.preventDefault();e.stopPropagation();flashElement(g.getAttribute("data-rec"),g.getAttribute("data-key"),g);}
},true);
// The chip on a thread: scroll to the element and flash it. The record is revealed first, as for any jump.
function flashElement(recId,key,btn){
  const rec=typeof revealRecord==="function"?revealRecord(recId):findRec(recId);
  const t=elFind(rec,key);
  if(!t){say("That element no longer exists");return null;}
  let p=t.closest("details");
  while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
  const fl=t.closest(".fl");
  if(fl&&typeof fl.__reveal==="function")fl.__reveal(t);
  t.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  t.classList.remove("el-flash");void t.getBoundingClientRect();t.classList.add("el-flash");
  setTimeout(()=>t.classList.remove("el-flash"),1800);
  say("Showing "+elLabel(t));
  if(typeof navTarget==="function")navTarget("r",recId);
  return t;
}
// A drawing is often shown smaller than it is drawn: the clear tap circle grows to stay 44 across on screen (capped, so a far zoomed-out drawing is not one big target).
function elHitR(t){const m=t.getScreenCTM&&t.getScreenCTM(),k=m?Math.hypot(m.a,m.b):1;return Math.round(Math.min(40,Math.max(22,22/(k||1))));}
// A count badge on every element that has a thread. list: the asks on the page, discarded ones left out.
function elBadges(list){
  elMenuClose(false);
  main.querySelectorAll(".el-n").forEach(x=>x.remove());
  const groups=new Map();
  list.forEach(a=>{
    const key=a.anchor&&a.anchor.element;if(!key)return;
    elFor(a).els.forEach(t=>{
      const g=groups.get(t)||{ids:[],open:0};
      g.ids.push(a.id);if(a.status!=="resolved")g.open++;
      groups.set(t,g);
    });
  });
  groups.forEach((g,t)=>{
    const n=g.ids.length,name=n+(n===1?" comment on ":" comments on ")+elLabel(t);
    if(t.hasAttribute("data-bx")){
      // The drawn badge is 20 wide; a ::before cannot widen an SVG target, so a clear circle behind it takes the tap (44 across on screen).
      const b=document.createElementNS(SVGNS,"g"),h=document.createElementNS(SVGNS,"circle"),c=document.createElementNS(SVGNS,"circle"),x=document.createElementNS(SVGNS,"text");
      b.setAttribute("class","el-n"+(g.open?"":" done"));b.setAttribute("role","button");b.setAttribute("tabindex","0");
      b.setAttribute("aria-label",name);b.setAttribute("data-el-thread",g.ids[0]);b.setAttribute("data-el-threads",g.ids.join(" "));
      if(n>1)b.setAttribute("aria-haspopup","menu");
      h.setAttribute("class","el-hit");h.setAttribute("cx",t.getAttribute("data-bx"));h.setAttribute("cy",t.getAttribute("data-by"));h.setAttribute("r",String(elHitR(t)));
      c.setAttribute("cx",t.getAttribute("data-bx"));c.setAttribute("cy",t.getAttribute("data-by"));c.setAttribute("r","10");
      x.setAttribute("x",t.getAttribute("data-bx"));x.setAttribute("y",String(Number(t.getAttribute("data-by"))+4));x.setAttribute("text-anchor","middle");
      if(n>1){x.textContent=String(n);b.append(h,c,x);}
      else{const g=document.createElementNS(SVGNS,"path"),bx=Number(t.getAttribute("data-bx")),by=Number(t.getAttribute("data-by"));g.setAttribute("d","M"+(bx-5)+" "+(by-4.5)+"h10v7h-5.5l-2.5 2v-2h-2z");b.append(h,c,g);}
      t.append(b);
      return;
    }
    // The comment glyph, with the count beside it only when there is more than one.
    const b=el("button","el-n"+(g.open?"":" done"));b.type="button";
    b.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3h11v8h-6l-3 2.5V11h-2z"/></svg>';if(n>1)b.append(String(n));
    b.setAttribute("aria-label",name);b.setAttribute("data-el-thread",g.ids[0]);b.setAttribute("data-el-threads",g.ids.join(" "));
    if(n>1)b.setAttribute("aria-haspopup","menu");
    // A button cannot sit inside a table row or another button: it goes in the row's heading cell, or beside the hotspot.
    if(t.matches("tr")){const c=t.querySelector("th,td");(c||t).append(b);}
    else if(t.matches("button")){b.style.left=t.style.left;b.style.top=t.style.top;t.after(b);}
    else t.append(b);
  });
}
`;
