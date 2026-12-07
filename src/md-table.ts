// GitHub-style pipe tables in a record body, in our own code (the markdown stack has no GFM plugin).
// A remark step that reads the finished tree: a top-level paragraph whose own source lines hold a header row and an
// alignment row becomes a table node; everything else is left exactly as the parser read it. The source is read from the
// paragraph's offsets, because the parser has already turned `\|` into `|` in its text. Every scan here is one pass over
// the line (no backtracking pattern on user text), and the work per text is capped (CELL_BUDGET).
import { unified } from "unified";
import remarkParse from "remark-parse";

interface MdNode { type: string; value?: string; align?: (string | null)[]; children?: MdNode[]; position?: { start: { offset?: number }; end: { offset?: number } } }

export const TABLE_LIMITS = { rows: 50, cols: 12, cell: 500 } as const;
/** Cells one text may turn into table cells; past it the next tables stay text (a doc of thousands of tiny tables cannot hold the page). */
const CELL_BUDGET = 3000;
let cellsLeft = CELL_BUDGET;
/** Called once before each text is converted. */
export const resetTableBudget = (): void => { cellsLeft = CELL_BUDGET; };

const inline = unified().use(remarkParse);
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
  const spans: [number, number][] = [];
  for (let k = 0; k < starts.length;) {
    const m = nextSame[k]!;
    if (m >= 0) { spans.push([starts[k]!, starts[m]! + lens[m]!]); k = m + 1; } else k++;
  }
  const cells: string[] = [];
  let cur = "";
  let s = 0;
  for (let i = 0; i < n;) {
    const sp = spans[s];
    if (sp && i === sp[0]) { cur += line.slice(sp[0], sp[1]).split("\\|").join("|"); i = sp[1]; s++; continue; }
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
function lines(raw: string): string[] {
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
function cellNodes(text: string): MdNode[] {
  if (text === "") return [];
  if (PLAIN.test(text)) return [{ type: "text", value: text }];
  const root = inline.parse(text) as MdNode;
  const only = root.children?.length === 1 ? root.children[0] : undefined;
  return only?.type === "paragraph" && only.children ? only.children : [{ type: "text", value: text }];
}

/** The table a run of lines makes, or null when it is over a limit (the lines then stay text). */
function build(head: string[], align: (string | null)[], rows: string[]): MdNode | null {
  const cols = head.length;
  if (cols < 1 || cols > TABLE_LIMITS.cols || rows.length > TABLE_LIMITS.rows) return null;
  const grid: string[][] = [head];
  for (const r of rows) {
    const cells = splitRow(r).slice(0, cols);
    while (cells.length < cols) cells.push("");
    grid.push(cells);
  }
  for (const row of grid) for (const c of row) if (c.length > TABLE_LIMITS.cell) return null;
  if (grid.length * cols > cellsLeft) return null;
  cellsLeft -= grid.length * cols;
  return { type: "table", align, children: grid.map((row) => ({ type: "tableRow", children: row.map((c) => ({ type: "tableCell", children: cellNodes(c) })) })) };
}

/** The remark step. */
export function pipeTables() {
  return (tree: MdNode, file: { value: unknown }) => {
    const src = typeof file.value === "string" ? file.value : String(file.value);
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
        made = build(head, al, ls.slice(i + 2));
        at = i;
        break;
      }
      if (!made) { out.push(node); continue; }
      if (at > 0) out.push(...((inline.parse(ls.slice(0, at).join("\n")) as MdNode).children ?? []));
      out.push(made);
    }
    tree.children = out;
  };
}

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
@media print{.rbody .md-table{overflow:visible;break-inside:auto}.md-table table{width:100%;max-width:100%;table-layout:fixed}.md-table th,.md-table td{min-width:0;max-width:none;border-bottom:1px solid #000;white-space:normal;overflow-wrap:anywhere}.md-table th{border-bottom-width:2px}.md-table tr{break-inside:avoid}.md-table thead{display:table-header-group}.md-table tbody tr:last-child>*{border-bottom:1px solid #000}}
`;
