// GitHub-style pipe tables in a record body, in our own code (the markdown stack has no GFM plugin).
// A remark step that reads the finished tree: a top-level paragraph whose own source lines hold a header row and an
// alignment row becomes a table node; everything else is left exactly as the parser read it. The source is read from the
// paragraph's offsets, because the parser has already turned `\|` into `|` in its text. Every scan here is one pass over
// the line (no backtracking pattern on user text), and the work per text is capped (CELL_BUDGET).
import { unified } from "unified";
import remarkParse from "remark-parse";

interface MdNode { type: string; value?: string; align?: (string | null)[]; children?: MdNode[]; position?: { start: { offset?: number }; end: { offset?: number } } }

export const TABLE_LIMITS = { rows: 50, cols: 12, cell: 500 } as const;
/** A table with more body rows than this gets a height-capped region, so its header row can stay in view while the rows scroll. */
export const TABLE_TALL_ROWS = 12;
/** Cells one text may turn into table cells; past it the next tables stay text (a doc of thousands of tiny tables cannot hold the page). */
const CELL_BUDGET = 3000;
/** What one text's conversion keeps: cells still allowed, the doc's link definitions (source lines) and the limits that turned a table back into text. Lives in file.data, so no text shares it with another. */
interface State { cells: number; defs: string; limits: string[] }
const n = (x: number) => x.toLocaleString("en-US");
/** Link definitions are carried into each separate parse; past this many characters the rest are left out (their links show as text). */
const DEFS_MAX = 4000;

const inline = unified().use(remarkParse);
const parseWith = (text: string, defs: string): MdNode[] => ((inline.parse(defs ? `${text}\n\n${defs}` : text) as MdNode).children ?? []);
/** Cell text with none of these cannot hold inline markup, so it is a text node without a parser run. */
const PLAIN = /^[^\\`*_[<&]*$/;

/** The cells of one line: split at `|` except `\|` and a pipe inside a code span; the outer pipes dropped. */
export function splitRow(raw: string): string[] {
  const line = raw.trim();
  const n = line.length;
  // Backtick runs, then each run paired with the next run of the same length: one pass each way.
  const starts: number[] = [];
  const lens: number[] = [];
  for (let i = 0; i < n;) {
    const c = line[i];
    if (c === "\\") { i += 2; continue; }
    if (c === "`") { let j = i; while (j < n && line[j] === "`") j++; starts.push(i); lens.push(j - i); i = j; continue; }
    i++;
  }
  const nextSame = new Array<number>(starts.length).fill(-1);
  const seen = new Map<number, number>();
  for (let k = starts.length - 1; k >= 0; k--) { nextSame[k] = seen.get(lens[k]!) ?? -1; seen.set(lens[k]!, k); }
  // kind 0: a code span (a `\|` in it is a pipe). kind 1: <...> with no space inside, a Slack link or an autolink (kept as written).
  const code: [number, number, number][] = [];
  for (let k = 0; k < starts.length;) {
    const m = nextSame[k]!;
    if (m >= 0) { code.push([starts[k]!, starts[m]! + lens[m]!, 0]); k = m + 1; } else k++;
  }
  const spans: [number, number, number][] = [...code];
  let open = -1;
  let cs = 0;
  for (let i = 0; i < n; i++) {
    while (cs < code.length && code[cs]![1] <= i) cs++;
    if (cs < code.length && i >= code[cs]![0]) { i = code[cs]![1] - 1; continue; }
    const c = line[i];
    if (c === "\\") { i++; continue; }
    if (c === "<") open = i;
    else if (c === " " || c === "\t") open = -1;
    else if (c === ">" && open >= 0) { spans.push([open, i + 1, 1]); open = -1; }
  }
  spans.sort((x, y) => x[0] - y[0]);
  const cells: string[] = [];
  let cur = "";
  let s = 0;
  for (let i = 0; i < n;) {
    while (s < spans.length && spans[s]![0] < i) s++;
    const sp = spans[s];
    if (sp && i === sp[0]) { const t = line.slice(sp[0], sp[1]); cur += sp[2] === 0 ? t.split("\\|").join("|") : t; i = sp[1]; s++; continue; }
    const c = line[i]!;
    if (c === "\\" && i + 1 < n) { cur += c + line[i + 1]!; i += 2; continue; }
    if (c === "|") { cells.push(cur); cur = ""; i++; continue; }
    cur += c; i++;
  }
  cells.push(cur);
  const out = cells.map((c) => c.trim());
  if (line.startsWith("|")) out.shift();
  if (out.length && out[out.length - 1] === "" && line.endsWith("|") && !line.endsWith("\\|")) out.pop();
  return out;
}

/** Lines at \n, \r\n or \r only (U+2028 and U+2029 are not line ends to the parser). One pass, no pattern. */
export function lines(raw: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c !== 10 && c !== 13) continue;
    out.push(raw.slice(from, i));
    if (c === 13 && raw.charCodeAt(i + 1) === 10) i++;
    from = i + 1;
  }
  out.push(raw.slice(from));
  return out;
}

const DELIM = /^:?-+:?$/;
/** The alignment of each column when the line is an alignment row, else null. */
function alignRow(line: string): (string | null)[] | null {
  if (!line.includes("|") || !line.includes("-")) return null;
  const cells = splitRow(line);
  if (!cells.length) return null;
  const out: (string | null)[] = [];
  for (const c of cells) {
    if (!DELIM.test(c)) return null;
    const l = c.startsWith(":"), r = c.endsWith(":") && c.length > 1;
    out.push(l && r ? "center" : r ? "right" : l ? "left" : null);
  }
  return out;
}

/** One cell's inline nodes. Anything the parser reads as a block (heading, list, html block, definition) is shown as the cell's own text. */
function cellNodes(text: string, defs: string): MdNode[] {
  if (text === "") return [];
  if (PLAIN.test(text)) return [{ type: "text", value: text }];
  // A reference link in a cell finds its definition only if the parser is shown it: the doc's definitions follow the cell.
  const withDefs = defs && text.includes("[");
  const kids = parseWith(text, withDefs ? defs : "");
  const first = kids[0];
  const extra = withDefs ? kids.slice(1).every((k) => k.type === "definition") : kids.length === 1;
  return first?.type === "paragraph" && first.children && extra ? first.children : [{ type: "text", value: text }];
}

/** The table a run of lines makes, or null when it is over a limit (the lines then stay text, and the state says which limit). */
function build(head: string[], align: (string | null)[], rows: string[], st: State): MdNode | null {
  const cols = head.length;
  const refuse = (why: string): null => { if (!st.limits.includes(why)) st.limits.push(why); return null; };
  if (cols < 1) return null;
  if (cols > TABLE_LIMITS.cols) return refuse(`${cols} columns, the limit is ${TABLE_LIMITS.cols}`);
  if (rows.length > TABLE_LIMITS.rows) return refuse(`${n(rows.length)} rows, the limit is ${TABLE_LIMITS.rows}`);
  const grid: string[][] = [head];
  for (const r of rows) {
    const cells = splitRow(r).slice(0, cols);
    while (cells.length < cols) cells.push("");
    grid.push(cells);
  }
  for (const row of grid) for (const c of row) if (c.length > TABLE_LIMITS.cell) return refuse(`a cell is over ${TABLE_LIMITS.cell} characters`);
  if (grid.length * cols > st.cells) return refuse(`more than ${n(CELL_BUDGET)} cells in one text, so this table and any after it`);
  st.cells -= grid.length * cols;
  return { type: "table", align, children: grid.map((row) => ({ type: "tableRow", children: row.map((c) => ({ type: "tableCell", children: cellNodes(c, st.defs) })) })) };
}

/** The doc's link definitions, as written, up to DEFS_MAX characters. */
function definitions(tree: MdNode, src: string): string {
  const out: string[] = [];
  let size = 0;
  const walk = (x: MdNode) => {
    if (size > DEFS_MAX) return;
    if (x.type === "definition") {
      const a = x.position?.start.offset, b = x.position?.end.offset;
      if (a !== undefined && b !== undefined && size + (b - a) <= DEFS_MAX) { out.push(src.slice(a, b)); size += b - a + 1; }
      return;
    }
    x.children?.forEach(walk);
  };
  walk(tree);
  return out.join("\n");
}

/** The remark step. */
export function pipeTables() {
  return (tree: MdNode, file: { value: unknown; data: Record<string, unknown> }) => {
    const src = typeof file.value === "string" ? file.value : String(file.value);
    const st: State = { cells: CELL_BUDGET, defs: "", limits: [] };
    file.data.tableLimits = st.limits;
    if (!src.includes("|")) return;
    st.defs = src.includes("]:") ? definitions(tree, src) : "";
    const out: MdNode[] = [];
    for (const node of tree.children ?? []) {
      const a = node.position?.start.offset, b = node.position?.end.offset;
      if (node.type !== "paragraph" || a === undefined || b === undefined) { out.push(node); continue; }
      const raw = src.slice(a, b);
      if (!raw.includes("|")) { out.push(node); continue; }
      const ls = lines(raw);
      let made: MdNode | null = null;
      let at = -1;
      for (let i = 0; i + 1 < ls.length && !made; i++) {
        if (!ls[i]!.includes("|")) continue;
        const al = alignRow(ls[i + 1]!);
        if (!al) continue;
        const head = splitRow(ls[i]!);
        if (head.length !== al.length) continue;
        // The first alignment row decides: over a limit, the whole paragraph stays text.
        made = build(head, al, ls.slice(i + 2), st);
        at = i;
        break;
      }
      if (!made) { out.push(node); continue; }
      if (at > 0) out.push(...parseWith(ls.slice(0, at).join("\n"), st.defs).filter((k) => k.type !== "definition"));
      out.push(made);
    }
    tree.children = out;
  };
}

/**
 * Markdown as plain words for the teaser, word count, search and meta description: an alignment row is dropped and the
 * pipes between cells become spaces, in a table (a header row, an alignment row, then rows to the next blank line).
 * A line with a pipe anywhere else is left alone.
 */
export function plainTableText(md: string): string {
  if (!md.includes("|")) return md;
  const ls = lines(md);
  const out: string[] = [];
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i]!;
    const al = l.includes("|") && i + 1 < ls.length ? alignRow(ls[i + 1]!) : null;
    if (al) {
      const head = splitRow(l);
      if (head.length === al.length) {
        const words = (cells: string[]) => cells.map((c) => c.split("\\|").join("|")).join(" ");
        out.push(words(head));
        for (i += 2; i < ls.length && ls[i]!.trim() !== ""; i++) out.push(words(splitRow(ls[i]!)));
        i--;
        continue;
      }
    }
    out.push(l);
  }
  return out.join("\n");
}

/**
 * Page script. A table region is a tab stop only while it really scrolls (sideways, or up and down in a tall one) and a reader can see it: not when it fits, not
 * inside a closed record, and not inside a cut-off lead (a hidden control must never take focus). Chrome makes any
 * scrolling box a tab stop by itself, so the others get tabindex -1, which takes them out of the tab order. Two regions with one name
 * get "(1 of 2)". Runs on load, on resize and whenever the page changes what is shown.
 */
export const TABLE_JS = `
function tableFit(){
  const regs=[...document.querySelectorAll(".md-table")];
  const by=new Map();
  for(const r of regs){const b=r.dataset.n||(r.dataset.n=r.getAttribute("aria-label")||"Table");by.set(b,(by.get(b)||0)+1);}
  const at=new Map();
  for(const r of regs){
    const b=r.dataset.n,total=by.get(b);let name=b;
    if(total>1){const k=(at.get(b)||0)+1;at.set(b,k);name=b+" ("+k+" of "+total+")";}
    if(r.getAttribute("aria-label")!==name)r.setAttribute("aria-label",name);
    let seen=r.getClientRects().length>0;
    if(seen){const c=r.closest(".rbody>.body");if(c&&c.scrollHeight>c.clientHeight+1){const a=r.getBoundingClientRect(),z=c.getBoundingClientRect();seen=a.top>=z.top-1&&a.bottom<=z.bottom+1;}}
    if(seen&&(r.scrollWidth>r.clientWidth+1||r.scrollHeight>r.clientHeight+1)){if(r.getAttribute("tabindex")!=="0")r.setAttribute("tabindex","0");}
    else if(r.getAttribute("tabindex")!=="-1"){r.setAttribute("tabindex","-1");}
  }
}
try{let tf=0;const raf=typeof requestAnimationFrame==="function"?requestAnimationFrame:(f)=>setTimeout(f,16);
const later=()=>{if(!tf)tf=raf(()=>{tf=0;tableFit();});};
tableFit();addEventListener("resize",later);
if(document.fonts&&document.fonts.ready&&typeof document.fonts.ready.then==="function")document.fonts.ready.then(later);
const m=document.getElementById("doc");
if(m&&typeof MutationObserver==="function")new MutationObserver(later).observe(m,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","open","data-level","data-uncap","data-tzc","data-lead","class"]});}catch(e){}
`;

/** Table styling: one left edge, hairline row rules, no zebra, a scrolling region on a narrow screen, borders kept in print. */
export const MD_TABLE_CSS = `
.rbody .md-table{margin:var(--s3) 0 0;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain}
.rbody .md-table:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.md-table table{display:table;overflow:visible;border-collapse:collapse;min-width:100%;width:max-content;max-width:none;overflow-wrap:normal;font:400 var(--t2)/1.55 var(--sans);font-variant-numeric:lining-nums}
.md-table th,.md-table td{min-height:24px;padding:var(--s2) var(--s4) var(--s2) 0;border:0;border-bottom:1px solid var(--hair);text-align:left;vertical-align:top;background:none}
.md-table th{border-bottom-color:var(--graphite);color:var(--graphite);font-weight:700;white-space:nowrap}
.md-table td{min-width:8ch;max-width:36ch}
.md-table tr>:last-child{padding-right:0}
.md-table .ta-c{text-align:center}
.md-table .ta-r{text-align:right;font-variant-numeric:lining-nums tabular-nums}
.md-table tbody tr:last-child>*{border-bottom:0}
/* Tall (more than 12 body rows): the region is capped so the whole of it fits between the sticky bar and the foot of the screen, and scrolls up and down inside. The header row sticks to the top of the region. Separate borders, because a collapsed border does not travel with a sticky cell. */
.rbody .md-table.md-tall{max-height:min(70dvh,calc(100dvh - var(--bar-h,56px) - var(--s5)));overflow-y:auto;isolation:isolate}
.md-tall table{border-collapse:separate;border-spacing:0}
.md-tall th{position:sticky;top:0;z-index:1;background:var(--paper)}
.rec[data-type="note"][data-tone] .md-tall th{background:color-mix(in oklch,var(--ink) 8%,var(--paper))}
@media print{.rbody .md-table.md-tall{max-height:none;overflow:visible}.md-tall table{border-collapse:collapse}.md-tall th{position:static}.rbody .md-table{overflow:visible;break-inside:auto}.md-table table{width:100%;max-width:100%;table-layout:fixed}.md-table th,.md-table td{min-width:0;max-width:none;border-bottom:1px solid #000;white-space:normal;overflow-wrap:anywhere}.md-table th{border-bottom-width:2px}.md-table tr{break-inside:avoid}.md-table thead{display:table-header-group}.md-table tbody tr:last-child>*{border-bottom:1px solid #000}}
`;
