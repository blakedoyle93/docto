// Schema viewer: all of it drawn at build time as plain HTML and SVG, so it reads with no script. A column table per
// table (a change is a leading symbol and a word, a removed name is struck through and says "removed"; colour only
// repeats it), the same tables as they were and as they are, an ERD laid out with the flow layout, and a small delegated
// script that picks which of those to show. With no script, and in print, they are stacked and all read.
import type { ColDef, Mark, Schema, SchemaCol, SchemaTable, SchemaState, ViewTable } from "./schema.js";
import { colWords, schemaSummary, schemaView } from "./schema.js";
import type { Flow, FlowEdge, FlowEdgeStyle } from "./flow.js";
import { layoutFlow } from "./flow-layout.js";
import { evidenceSourceHtml } from "./reader.js";
import { elAttrs, type ElementRef } from "./elements.js";

/** The comment-part attributes for a key (empty when the record has no such part). The same key sits on the part in every panel that draws it. */
type Ea = (key: string, opts?: { at?: { x: number; y: number }; tab?: boolean }) => string;
const relKey = (table: string, col: string, to: { table: string; col: string }) => `relation ${table}.${col} > ${to.table}.${to.col}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const safeId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");

type Shown = "changes" | SchemaState;
const WORD: Record<Exclude<Mark, "">, string> = { "+": "added", "-": "removed", "~": "changed" };
const CLS: Record<Exclude<Mark, "">, string> = { "+": "sch-add", "-": "sch-del", "~": "sch-chg" };
const STATE_NAME: Record<Shown, string> = { changes: "Changes", before: "Before", after: "After" };

const mark = (m: Exclude<Mark, "">) => `<span class="sch-sym" aria-hidden="true">${m}</span> ${WORD[m]}`;
const code = (s: string) => `<code>${esc(s)}</code>`;

/** The mark a table shows: its own, or "changed" when any of its columns carries one. */
function tableMark(t: SchemaTable): Mark {
  if (t.mark) return t.mark;
  return t.cols.some((c) => c.mark) ? "~" : "";
}

/** The Keys cell: PK, and the foreign key, which is a part (a relation) when `rel` gives its attributes. */
const keysHtml = (c: ColDef, rel = "") => [...(c.pk ? ["PK"] : []), ...(c.fk ? [`${rel ? `<span${rel}>` : ""}FK &rarr; ${esc(`${c.fk.table}.${c.fk.col}`)}${rel ? "</span>" : ""}`] : [])].join(", ");
const noteWords = (c: ColDef) => [...(c.nulls ? [c.nulls] : []), ...(c.default !== undefined ? [`default ${c.default}`] : [])];
const sameWords = (a: ColDef, b: ColDef) => a.type === b.type && colWords(a).join("|") === colWords(b).join("|");

/** "was: text null": the old type, and the old words after it when any of them differ. */
function wasHtml(now: ColDef, was: ColDef): string {
  const differs = colWords(now).join("|") !== colWords(was).join("|");
  const words = differs ? colWords(was).map((w) => (w.startsWith("fk to ") ? `FK &rarr; ${esc(w.slice(6))}` : esc(w))) : [];
  return `was: <code class="sch-was">${esc(was.type)}</code>${words.length ? ` ${words.join(", ")}` : ""}`;
}

const HEAD = (changes: boolean) => `<thead><tr>${changes ? `<th scope="col">Change</th>` : ""}<th scope="col">Column</th><th scope="col">Type</th><th scope="col">Keys</th><th scope="col">Notes</th></tr></thead>`;

function regionOpen(table: string, panel: string): string {
  return `<div class="md-table sch-reg" role="region" aria-label="${esc(`${table} columns, ${panel}`)}">`;
}

/** One table of the Changes panel: marks and was: on the columns. */
function changesTable(t: SchemaTable, withChange: boolean, ea: Ea): string {
  const tm = tableMark(t);
  const name = t.mark === "-" ? `<s class="sch-gone">${esc(t.name)}</s>` : esc(t.name);
  const cap = `<caption${ea(`table ${t.name}`)}><span class="sch-tn">${name}</span>${tm ? ` <span class="sch-tm ${CLS[tm]}">${mark(tm)}</span>` : ""}</caption>`;
  const rows = t.cols.map((c: SchemaCol) => {
    const cn = c.mark === "-" ? `<code class="sch-c"><s class="sch-gone">${esc(c.name)}</s></code>` : `<code class="sch-c">${esc(c.name)}</code>`;
    // Under 700px the Change column folds into this cell: the symbol, the name, then ", changed" (CSS shows one or the other, never both).
    const folded = withChange && c.mark ? `<span class="sch-mi" aria-hidden="true">${c.mark} </span>${cn}<span class="sch-mi">, ${WORD[c.mark]}</span>` : cn;
    const notes = [...noteWords(c).map(esc), ...(c.was && !sameWords(c, c.was) ? [wasHtml(c, c.was)] : [])].join(", ");
    return `<tr${c.mark ? ` class="${CLS[c.mark]}"` : ""}${ea(`column ${t.name}.${c.name}`)}>${withChange ? `<td class="sch-m">${c.mark ? mark(c.mark) : ""}</td>` : ""}<td${withChange ? ` class="sch-n"` : ""}>${folded}</td><td>${code(c.type)}</td><td>${keysHtml(c, c.fk ? ea(relKey(t.name, c.name, c.fk), { tab: false }) : "")}</td><td>${notes}</td></tr>`;
  });
  return `${regionOpen(t.name, "changes")}<table class="sch-t">${cap}${HEAD(withChange)}<tbody>${rows.join("")}</tbody></table></div>`;
}

/** One table of the Before or After panel: no marks, the columns as they stood. */
function plainTable(t: ViewTable, panel: string, ea: Ea): string {
  const rows = t.cols.map((c) => `<tr${ea(`column ${t.name}.${c.name}`)}><td><code class="sch-c">${esc(c.name)}</code></td><td>${code(c.type)}</td><td>${keysHtml(c, c.fk ? ea(relKey(t.name, c.name, c.fk), { tab: false }) : "")}</td><td>${noteWords(c).map(esc).join(", ")}</td></tr>`);
  return `${regionOpen(t.name, panel)}<table class="sch-t"><caption${ea(`table ${t.name}`)}><span class="sch-tn">${esc(t.name)}</span></caption>${HEAD(false)}<tbody>${rows.join("")}</tbody></table></div>`;
}

/** What the ERD draws for one table: the columns it shows and how many it leaves to the table view. */
interface Box { name: string; mark: Mark; cols: { text: string; mark: Mark }[]; more: number; count: number }
const BOX_COLS = 12;
const LINE_MAX = 26;
const clip = (s: string) => (s.length > LINE_MAX ? `${s.slice(0, LINE_MAX - 1)}…` : s);

function pickCols<T extends { name: string; pk: boolean; fk?: unknown; mark?: Mark }>(cols: T[]): { shown: T[]; more: number } {
  if (cols.length <= BOX_COLS) return { shown: cols, more: 0 };
  const keep = new Set<T>();
  for (const c of cols) if ((c.mark || c.pk || c.fk) && keep.size < BOX_COLS - 1) keep.add(c);
  for (const c of cols) if (keep.size < BOX_COLS - 1) keep.add(c);
  return { shown: cols.filter((c) => keep.has(c)), more: cols.length - keep.size };
}
const colLine = (c: { name: string; type: string; pk: boolean; fk?: { table: string } }, m: Mark, table: string) => clip(`${m || " "} ${c.name} ${c.type}${c.pk ? " PK" : c.fk ? (c.fk.table === table ? " FK self" : " FK") : ""}`);

interface ErdEdge { from: string; to: string; style: FlowEdgeStyle; text: string; /** The comment part this line is (see elements.ts). */ rel: string }
function boxesOf(s: Schema, shown: Shown): { boxes: Box[]; edges: ErdEdge[] } {
  const edges: ErdEdge[] = [];
  const boxes: Box[] = [];
  const names = new Set<string>();
  const plain: ViewTable[] | null = shown === "changes" ? null : schemaView(s, shown);
  if (plain) {
    for (const t of plain) {
      const { shown: sc, more } = pickCols(t.cols);
      boxes.push({ name: t.name, mark: "", cols: sc.map((c) => ({ text: colLine(c, "", t.name), mark: "" as Mark })), more, count: t.cols.length });
      names.add(t.name);
      for (const c of t.cols) if (c.fk && c.fk.table !== t.name) edges.push({ from: t.name, to: c.fk.table, style: "solid", text: `${t.name}.${c.name} references ${c.fk.table}.${c.fk.col}`, rel: relKey(t.name, c.name, c.fk) });
    }
  } else {
    for (const t of s.tables) {
      const { shown: sc, more } = pickCols(t.cols);
      boxes.push({ name: t.name, mark: tableMark(t), cols: sc.map((c) => ({ text: colLine(c, c.mark, t.name), mark: c.mark })), more, count: t.cols.length });
      names.add(t.name);
      for (const c of t.cols) {
        if (c.fk && c.fk.table !== t.name) edges.push({ from: t.name, to: c.fk.table, style: c.mark === "-" ? "dotted" : c.mark === "+" ? "thick" : "solid", text: `${t.name}.${c.name} references ${c.fk.table}.${c.fk.col}`, rel: relKey(t.name, c.name, c.fk) });
        // An fk that moved: the old line is drawn dotted beside the new one.
        if (c.was?.fk && (c.was.fk.table !== c.fk?.table || c.was.fk.col !== c.fk?.col) && c.was.fk.table !== t.name) edges.push({ from: t.name, to: c.was.fk.table, style: "dotted", text: `${t.name}.${c.name} referenced ${c.was.fk.table}.${c.was.fk.col}`, rel: relKey(t.name, c.name, c.was.fk) });
      }
    }
  }
  return { boxes, edges: edges.filter((e) => names.has(e.to)).slice(0, 150) };
}

const BOX_HEAD = 30;

function erd(s: Schema, shown: Shown, uid: string, ea: Ea): string {
  const { boxes, edges } = boxesOf(s, shown);
  const flow: Flow = {
    dir: "LR",
    nodes: boxes.map((b, i) => ({ id: `n${i}`, label: [b.name, ...b.cols.map((c) => c.text), ...(b.more ? [`+ ${b.more} more columns`] : [])].join("\n"), shape: "box", line: 0 })),
    edges: edges.map((e): FlowEdge => ({ from: `n${boxes.findIndex((b) => b.name === e.from)}`, to: `n${boxes.findIndex((b) => b.name === e.to)}`, style: e.style, line: 0 })),
    groups: [],
    links: {},
  };
  const L = layoutFlow(flow);
  const arrow = `sch-arrow-${safeId(uid)}-${shown}`;
  const idx = new Map(boxes.map((b, i) => [`n${i}`, b]));
  const edgeEls = L.edges.map((e, i) => {
    const src = edges[i] as (typeof edges)[number];
    const cls = src.style === "dotted" ? " sch-e-del" : src.style === "thick" ? " sch-e-add" : "";
    // A line is a relation part: a wide invisible stroke over it is what a pointer lands on.
    const part = ea(src.rel, { at: { x: e.lx, y: e.ly + 12 }, tab: false });
    return `<g class="sch-edge${cls}" data-from="${esc(src.from)}" data-to="${esc(src.to)}"${part}${part ? ` role="group" aria-label="${esc(src.text)}"` : ""}><title>${esc(src.text)}</title><path d="${e.d}" marker-end="url(#${arrow})"/>${part ? `<path class="fl-ehit" d="${e.d}"/>` : ""}</g>`;
  }).join("");
  const boxEls = L.nodes.map((n) => {
    const b = idx.get(n.id) as Box;
    const cls = b.mark === "+" ? " sch-b-add" : b.mark === "-" ? " sch-b-del" : b.mark === "~" ? " sch-b-chg" : "";
    const said = `Table ${b.name}${b.mark ? `, ${WORD[b.mark]}` : ""}, ${b.count} column${b.count === 1 ? "" : "s"}`;
    const head = `${b.mark ? `${b.mark} ` : ""}${clip(b.name)}${b.mark ? ` (${WORD[b.mark]})` : ""}`;
    const lines = b.cols.map((c, k) => `<text class="sch-col${c.mark ? " " + CLS[c.mark] : ""}" x="${n.x + 10}" y="${n.y + BOX_HEAD + 13 + k * 18}">${esc(c.text)}</text>`).join("");
    const more = b.more ? `<text class="sch-col sch-more" x="${n.x + 10}" y="${n.y + BOX_HEAD + 13 + b.cols.length * 18}">${esc(`+ ${b.more} more columns`)}</text>` : "";
    return `<g class="sch-box${cls}" tabindex="0" role="group" aria-label="${esc(said)}" data-t="${esc(b.name)}"${ea(`table ${b.name}`, { at: { x: n.x + n.w - 4, y: n.y + 4 }, tab: false })}><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="2"/><path class="sch-rule" d="M${n.x} ${n.y + BOX_HEAD}H${n.x + n.w}"/><text class="sch-name" x="${n.x + 10}" y="${n.y + 20}">${esc(head)}</text>${lines}${more}</g>`;
  }).join("");
  return `<svg class="sch-svg" width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}" role="group" aria-label="Entity relationship diagram, ${STATE_NAME[shown].toLowerCase()}, ${boxes.length} table${boxes.length === 1 ? "" : "s"}">` +
    `<defs><marker id="${arrow}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0.6L10 5L0 9.4z" fill="currentColor"/></marker></defs>${edgeEls}${boxEls}</svg>`;
}

export interface SchemaViewOptions { id: string; caption: string; /** The migration attribute as written. */ migration?: string; urls?: Record<string, string>; /** The comment parts of this record (elements.ts elementMap), looked up by key. */ elements?: Map<string, ElementRef> }

export function schemaRecordHtml(s: Schema, o: SchemaViewOptions): string {
  const ea: Ea = (key, opts) => elAttrs(o.elements?.get(key), opts);
  const states: Shown[] = s.changed ? ["changes", "before", "after"] : ["changes"];
  const panel = (state: Shown, view: "tables" | "erd", inner: string, label: string, id = ""): string =>
    `<div class="sch-p"${id ? ` id="${esc(id)}" tabindex="-1"` : ""} role="group" aria-label="${esc(label)}" data-state="${state}" data-view="${view}">${s.changed && (view === "tables" || state === "changes") ? `<p class="sch-ph">${esc(view === "erd" ? "ERD" : STATE_NAME[state])}</p>` : ""}${inner}</div>`;
  const panels: string[] = [];
  for (const st of states) {
    // Changes lists what changed. A table with no change is one line naming it, a link to After where it is drawn (the ERD still draws it).
    const shownT = st === "changes" && s.changed ? s.tables.filter((t) => tableMark(t)) : s.tables;
    const same = st === "changes" && s.changed ? s.tables.filter((t) => !tableMark(t)) : [];
    const sameLine = same.length ? `<p class="sch-same">${same.length} table${same.length === 1 ? "" : "s"} unchanged: ${same.map((t) => `<a class="sch-to" href="#${esc(safeId(`sch-${o.id}-after`))}" data-set="state:after">${esc(t.name)}</a>`).join(", ")}</p>` : "";
    const tables = st === "changes" ? shownT.map((t) => changesTable(t, s.changed && t.mark !== "+" && t.mark !== "-", ea)).join("") + sameLine : schemaView(s, st).map((t) => plainTable(t, STATE_NAME[st].toLowerCase(), ea)).join("");
    panels.push(panel(st, "tables", tables, `${STATE_NAME[st]}, tables`, st === "after" ? safeId(`sch-${o.id}-after`) : ""));
    const wrap = `<div class="md-table sch-erd" role="region" aria-label="${esc(`ERD, ${STATE_NAME[st].toLowerCase()}${o.caption ? `: ${o.caption.length > 40 ? `${o.caption.slice(0, 39)}\u2026` : o.caption}` : ""}`)}">${erd(s, st, o.id, ea)}</div>`;
    panels.push(panel(st, "erd", wrap, `${STATE_NAME[st]}, ERD`));
  }
  const btn = (set: string, text: string, on: boolean) => `<button type="button" class="sch-b" data-set="${set}" aria-pressed="${on}">${text}</button>`;
  const ctl = `<div class="sch-ctl" role="group" aria-label="Schema display">` +
    (s.changed ? `<div class="sch-seg" role="group" aria-label="Show">${btn("state:changes", "Changes", true)}${btn("state:before", "Before", false)}${btn("state:after", "After", false)}</div>` : "") +
    `<div class="sch-seg" role="group" aria-label="View">${btn("view:tables", "Tables", true)}${btn("view:erd", "ERD", false)}</div></div>`;
  const mig = o.migration ? `<div class="sch-mig"${ea("migration")}><span class="sch-k">Migration</span>${evidenceSourceHtml(o.migration, o.urls)}</div>` : "";
  return `<figure class="sch" data-state="changes" data-view="tables"><p class="sch-sum">${esc(schemaSummary(s))}</p>${mig}${ctl}${panels.join("")}<figcaption class="vh">${esc(o.caption)}</figcaption></figure>`;
}

const ROWS = (["changes", "before", "after"] as const).flatMap((st) => (["tables", "erd"] as const).map((v) => `html[data-sch] .sch[data-state="${st}"][data-view="${v}"]>.sch-p[data-state="${st}"][data-view="${v}"]`));

export const SCHEMA_CSS = `
.sch{margin:0;max-width:100%}
.rec[data-type="schema"]>.rbody{max-width:none}
.sch-sum{margin:0 0 var(--s2);font:700 var(--t3)/1.4 var(--sans);color:var(--ink);font-variant-numeric:lining-nums}
.sch-mig{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 var(--s2);margin:0 0 var(--s2)}
.sch-mig .ev-src{margin:0}
.sch-k{font:600 var(--t2)/1.4 var(--sans);color:var(--graphite)}
.sch-ctl{display:none;flex-wrap:wrap;gap:var(--s2) var(--s4);margin:var(--s2) 0 var(--s1)}
html[data-sch] .sch-ctl{display:flex}
.sch-seg{display:inline-flex;border:1px solid var(--hair)}
.sch-b{min-height:44px;min-width:44px;padding:0 var(--s4);border:0;border-left:1px solid var(--hair);background:none;color:var(--ink);font:600 var(--t2)/1 var(--sans);cursor:pointer}
.sch-b:first-child{border-left:0}
.sch-b:hover{background:var(--brand-tint)}
.sch-b[aria-pressed="true"]{background:var(--brand-tint);color:var(--brand);box-shadow:inset 0 -3px 0 var(--brand)}
.sch-b:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.sch-ph{margin:var(--s4) 0 0;font:600 var(--t2)/1.4 var(--sans);color:var(--graphite)}
html[data-sch] .sch-ph{display:none}
.sch-p{min-width:0}
html[data-sch] .sch .sch-p{display:none}
${ROWS.join(",")}{display:block}
html:not([data-sch]) .sch-p[data-view="erd"]:not([data-state="changes"]){display:none}
.sch-t caption{caption-side:top;text-align:left;padding:var(--s3) 0 var(--s1);font:700 var(--t3)/1.3 var(--sans);color:var(--ink);white-space:nowrap}
.sch-tn{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:var(--t2)}
.sch-tm{margin-left:var(--s2);font:700 var(--t2)/1.3 var(--sans)}
.sch-t td code{font-size:.92em;overflow-wrap:normal;white-space:nowrap}
.sch-t td code.sch-was{padding-inline:0}
.sch-t td{white-space:nowrap}
.sch-t td:last-child{white-space:normal;min-width:14ch}
.sch-t .sch-m{min-width:11ch;font-weight:700;border-left:3px solid transparent;padding-left:var(--s2)}
/* Under 700px the Change column folds into the first cell (DESIGN.md, Schema): the symbol before the name and ", changed" after it, the 3px rule on that cell. */
.sch-mi{display:none;font-weight:700}
@media (max-width:699px){
.sch-t .sch-m,.sch-t:has(td.sch-m) thead th:first-child{display:none}
.sch-t .sch-mi{display:inline}
.sch-t .sch-n{border-left:3px solid transparent;padding-left:var(--s2)}
.sch-t tr.sch-add>.sch-n{border-left-color:var(--brand)}
.sch-t tr.sch-del>.sch-n{border-left-color:var(--red)}
.sch-t tr.sch-chg>.sch-n{border-left-color:var(--ink)}
/* The row is tinted, so the name's chip fill is invisible and its padding read as a space: "total ,changed". */
.sch-t .sch-n>.sch-c:has(+.sch-mi){padding:0;background:none}
}
.sch-same{margin:var(--s4) 0 0;color:var(--graphite);font:400 var(--t2)/1.55 var(--sans)}
.sch-same a{display:inline-flex;align-items:center;min-height:44px;color:var(--blue);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.sch-gone{text-decoration:line-through;text-decoration-thickness:2px;color:var(--graphite)}
.sch-t tr.sch-add>td,.sch-tm.sch-add{background:color-mix(in srgb,var(--brand) 11%,transparent)}
.sch-t tr.sch-add>.sch-m{border-left-color:var(--brand)}
.sch-t tr.sch-del>td{background:color-mix(in srgb,var(--red) 11%,transparent)}
.sch-t tr.sch-del>.sch-m{border-left-color:var(--red)}
.sch-t tr.sch-chg>td,.sch-tm.sch-chg{background:color-mix(in srgb,var(--ink) 7%,transparent)}
.sch-t tr.sch-chg>.sch-m{border-left-color:var(--ink)}
.sch-tm.sch-del{background:color-mix(in srgb,var(--red) 11%,transparent)}
.sch-tm{padding:0 var(--s2)}
.sch-erd{margin:var(--s3) 0 0;overflow-x:auto;overscroll-behavior-x:contain;border:1px solid var(--hair)}
.sch-svg{display:block;max-width:none;color:var(--graphite)}
.sch-box rect{fill:var(--paper);stroke:var(--ink);stroke-width:1.5}
.sch-box .sch-rule{stroke:var(--ink);stroke-width:1;fill:none}
.sch-name{fill:var(--ink);font:700 13px var(--sans)}
.sch-col{fill:var(--ink);font:500 12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre}
.sch-more{fill:var(--graphite);font-style:italic}
.sch-col.sch-del{fill:var(--graphite);text-decoration:line-through}
.sch-b-add rect{stroke-width:3}
.sch-b-del rect{stroke-dasharray:5 4;fill:color-mix(in srgb,var(--red) 8%,var(--paper))}
.sch-b-del .sch-name{fill:var(--graphite)}
.sch-b-add rect{fill:color-mix(in srgb,var(--brand) 8%,var(--paper))}
.sch-box{cursor:default}
.sch-box:focus{outline:none}
.sch-box:focus-visible rect{stroke:var(--brand-pink);stroke-width:3}
.sch-edge path{fill:none;stroke:currentColor;stroke-width:1.5}
.sch-e-add path{stroke-width:3}.sch-e-del path{stroke-dasharray:5 4}
.sch-svg.hl .sch-edge:not(.on){opacity:.2}
.sch-svg.hl .sch-box:not(.on) {opacity:.55}
@media(max-width:699px){.sch-ctl{gap:var(--s2)}.sch-seg{max-width:100%}}
@media(forced-colors:active){.sch-box rect{fill:Canvas;stroke:CanvasText}.sch-name,.sch-col{fill:CanvasText}.sch-edge,.sch-svg{color:CanvasText}.sch-box:focus-visible rect{stroke:Highlight}.sch-b[aria-pressed="true"]{forced-color-adjust:none;background:Highlight;color:HighlightText}.sch-t tr.sch-add>.sch-m,.sch-t tr.sch-del>.sch-m,.sch-t tr.sch-chg>.sch-m,.sch-t tr.sch-add>.sch-n,.sch-t tr.sch-del>.sch-n,.sch-t tr.sch-chg>.sch-n{border-left-color:CanvasText!important}.sch-seg,.sch-erd{border-color:CanvasText}}
@media print{
.sch-ctl{display:none!important}
.sch-ph{display:block!important}
.sch .sch-p[data-view="tables"]{display:block!important}
.sch .sch-p[data-view="erd"][data-state="changes"]{display:block!important}
.sch .sch-p[data-view="erd"]:not([data-state="changes"]){display:none!important}
.sch-erd{overflow:visible;break-inside:avoid}.sch-svg{max-width:100%;height:auto}
.sch-t td{white-space:normal;overflow-wrap:anywhere}.sch-t td code{white-space:normal;overflow-wrap:anywhere}
.sch-t tr.sch-add>td,.sch-t tr.sch-del>td,.sch-t tr.sch-chg>td,.sch-tm{print-color-adjust:exact;-webkit-print-color-adjust:exact}
}
`;

/** One delegated handler on the doc, so it survives a redraw of main's children. Marking the page lets the CSS hide the panels that are not chosen: with no script they are all shown. */
export const SCHEMA_SCRIPT = `
document.documentElement.setAttribute("data-sch","1");
main.addEventListener("click",(e)=>{
  // "1 table unchanged: customers" goes to After: the same as pressing After, then the panel takes focus.
  const to=e.target.closest&&e.target.closest(".sch-to");
  if(to){const f=to.closest(".sch"),ab=f&&f.querySelector('.sch-b[data-set="state:after"]');if(!ab)return;e.preventDefault();ab.click();const p=f.querySelector('.sch-p[data-state="after"][data-view="'+(f.dataset.view||"tables")+'"]');if(p&&p.focus)p.focus({preventScroll:false});return;}
  const b=e.target.closest&&e.target.closest(".sch-b");if(!b)return;
  const f=b.closest(".sch"),kv=(b.dataset.set||"").split(":");if(!f||kv.length!==2)return;
  f.dataset[kv[0]]=kv[1];
  b.parentNode.querySelectorAll(".sch-b").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));
  if(typeof tableFit==="function")tableFit();
});
(function(){
  const on=(box,yes)=>{
    const svg=box.closest(".sch-svg");if(!svg)return;
    const name=box.dataset.t;
    svg.querySelectorAll(".sch-edge,.sch-box").forEach(x=>x.classList.remove("on"));
    if(!yes){svg.classList.remove("hl");return;}
    svg.classList.add("hl");box.classList.add("on");
    svg.querySelectorAll(".sch-edge").forEach(x=>{if(x.dataset.from===name||x.dataset.to===name){x.classList.add("on");svg.querySelectorAll(".sch-box").forEach(y=>{if(y.dataset.t===x.dataset.from||y.dataset.t===x.dataset.to)y.classList.add("on");});}});
  };
  main.addEventListener("focusin",(e)=>{const b=e.target.closest&&e.target.closest(".sch-box");if(b)on(b,true);});
  main.addEventListener("focusout",(e)=>{const b=e.target.closest&&e.target.closest(".sch-box");if(b)on(b,false);});
  main.addEventListener("pointerover",(e)=>{const b=e.target.closest&&e.target.closest(".sch-box");if(b)on(b,true);});
  main.addEventListener("pointerout",(e)=>{const b=e.target.closest&&e.target.closest(".sch-box");if(b&&!(e.relatedTarget&&b.contains(e.relatedTarget)))on(b,false);});
})();
`;
