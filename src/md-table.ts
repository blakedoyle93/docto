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
 * Sorting, the part with no DOM: what a cell is (empty, a number, a date or text) and the order of a column. Plain code in
 * a string so the page runs it and the tests run it the same way (new Function). A column sorts as numbers only when every
 * filled cell is a number (commas, a currency symbol, a sign or brackets, %, k M B T stuck to the number, a unit of up to
 * 12 characters), as dates only when every filled cell is a date (ISO with an optional time and zone, or day and month
 * names), else as text by the locale's order with digits counted as numbers. An empty cell, a dash, n/a, tbd or ? is
 * last in both directions; equal cells keep their written order (a stable sort on indexes). Each cell is read once, in one
 * pass, with no pattern, and a cell over 40 characters is text, so the work is the size of the table plus one sort.
 * Written without a template literal and without a < before a letter, so the page's own script scan keeps working.
 */
export const TABLE_SORT_JS = `
const TS_CUR="$€£¥₹₩₽₺₪฿₫₴¢";
const TS_UNIT="%°×/.µ²³";
const TS_APPROX="~≈<>≤≥";
const TS_MON=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const TS_FULL=["january","february","march","april","may","june","july","august","september","october","november","december"];
const TS_BLANK=["","-","–","—","?","n/a","tbd"];
const tsDigit=(c)=>c>=48&&c<=57;
const tsLetter=(ch)=>ch.toLowerCase()!==ch.toUpperCase();
const tsColl=typeof Intl==="object"&&Intl&&typeof Intl.Collator==="function"?new Intl.Collator(undefined,{numeric:true,sensitivity:"base"}):null;
function tsText(a,b){return tsColl?tsColl.compare(a,b):a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"});}
function tsMs(y,mo,d,h,mi,sec,ms,off){
  if(1>mo||mo>12||1>d||d>new Date(Date.UTC(y,mo,0)).getUTCDate()||h>23||mi>59||sec>59)return null;
  return Date.UTC(y,mo-1,d,h,mi,sec,ms)-off*60000;
}
function tsD2(s,i){const a=s.charCodeAt(i),b=s.charCodeAt(i+1);return tsDigit(a)&&tsDigit(b)?(a-48)*10+(b-48):-1;}
function tsISO(s){
  const n=s.length;
  if(7>n||!tsDigit(s.charCodeAt(0))||!tsDigit(s.charCodeAt(1))||!tsDigit(s.charCodeAt(2))||!tsDigit(s.charCodeAt(3)))return null;
  const y=+s.slice(0,4),sep=s.charAt(4);
  if(1000>y||(sep!=="-"&&sep!=="/"))return null;
  const mo=tsD2(s,5);if(0>mo)return null;
  if(n===7)return tsMs(y,mo,1,0,0,0,0,0);
  if(10>n||s.charAt(7)!==sep)return null;
  const d=tsD2(s,8);if(0>d)return null;
  if(n===10)return tsMs(y,mo,d,0,0,0,0,0);
  const c=s.charAt(10);if(c!=="T"&&c!==" ")return null;
  const h=tsD2(s,11);if(0>h||s.charAt(13)!==":")return null;
  const mi=tsD2(s,14);if(0>mi)return null;
  let i=16,sec=0,ms=0,off=0;
  if(s.charAt(i)===":"){
    sec=tsD2(s,i+1);if(0>sec)return null;i+=3;
    if(s.charAt(i)==="."){let j=i+1;while(n>j&&tsDigit(s.charCodeAt(j)))j++;if(j===i+1)return null;ms=Math.floor(+("0."+s.slice(i+1,j))*1000);i=j;}
  }
  const z=s.charAt(i);
  if(z==="Z")i++;
  else if(z==="+"||z==="-"){
    const oh=tsD2(s,i+1);if(0>oh)return null;let om=0;i+=3;
    if(s.charAt(i)===":"){om=tsD2(s,i+1);if(0>om)return null;i+=3;}
    else if(n>i){om=tsD2(s,i);if(0>om)return null;i+=2;}
    off=(z==="-"?-1:1)*(oh*60+om);
  }
  if(i!==n)return null;
  return tsMs(y,mo,d,h,mi,sec,ms,off);
}
function tsMonthOf(w){w=w.toLowerCase();if(w==="sept")w="sep";for(let i=0;12>i;i++)if(TS_MON[i]===w||TS_FULL[i]===w)return i+1;return 0;}
function tsNamed(s){
  const toks=[],n=s.length;let i=0;
  while(n>i){
    if(tsDigit(s.charCodeAt(i))){let j=i+1;while(n>j&&tsDigit(s.charCodeAt(j)))j++;toks.push({d:true,v:s.slice(i,j)});i=j;}
    else if(tsLetter(s.charAt(i))){let j=i+1;while(n>j&&tsLetter(s.charAt(j)))j++;toks.push({d:false,v:s.slice(i,j)});i=j;}
    else if(" ,./-".indexOf(s.charAt(i))>=0)i++;
    else return null;
    if(toks.length>5)return null;
  }
  const nums=[];let mo=0;
  for(let k=0;toks.length>k;k++){
    const t=toks[k];
    if(t.d){nums.push(t.v);continue;}
    const m=tsMonthOf(t.v),w=t.v.toLowerCase();
    if(m&&!mo)mo=m;
    else if(k>0&&toks[k-1].d&&(w==="st"||w==="nd"||w==="rd"||w==="th")){}
    else return null;
  }
  if(!mo)return null;
  let day=0,yr=0;
  if(nums.length===1){const v=nums[0];if(v.length===4){yr=+v;day=1;}else if(2>=v.length){day=+v;yr=2000;}else return null;}
  else if(nums.length===2){for(const v of nums){if(v.length===4&&!yr)yr=+v;else if(2>=v.length&&!day)day=+v;else return null;}}
  else return null;
  if(!yr||!day||1000>yr)return null;
  return tsMs(yr,mo,day,0,0,0,0,0);
}
function tsDate(s){if(s.length>40)return null;const a=tsISO(s);return a!==null?a:tsNamed(s);}
function tsNum(s){
  let n=s.length;if(n>40)return null;
  let i=0,neg=false,c=s.charAt(0);
  if(c!==""&&TS_APPROX.indexOf(c)>=0){i=1;while(s.charAt(i)===" ")i++;}
  if(s.charAt(i)==="("){
    if(s.charAt(n-1)!==")")return null;
    neg=true;s=s.slice(i+1,n-1).trim();n=s.length;i=0;
  }
  c=s.charAt(i);
  if(c==="-"||c==="−"){neg=true;i++;}else if(c==="+")i++;
  let j=i;while(3>j-i&&n>j&&tsLetter(s.charAt(j)))j++;
  if(j>i&&s.charAt(j)==="$")i=j+1;
  else if(n>i&&TS_CUR.indexOf(s.charAt(i))>=0)i++;
  c=s.charAt(i);
  if(c==="-"||c==="−"){neg=true;i++;}
  while(s.charAt(i)===" ")i++;
  let k=i;while(n>k&&tsDigit(s.charCodeAt(k)))k++;
  let num=s.slice(i,k);const lead=k-i;i=k;
  if(lead>0&&s.charAt(i)===","){
    if(lead>3)return null;
    while(s.charAt(i)===","){
      let m=i+1;while(n>m&&tsDigit(s.charCodeAt(m)))m++;
      if(m-i!==4)return null;
      num+=s.slice(i+1,m);i=m;
    }
  }
  if(s.charAt(i)==="."&&tsDigit(s.charCodeAt(i+1))){let m=i+1;while(n>m&&tsDigit(s.charCodeAt(m)))m++;num+="."+s.slice(i+1,m);i=m;}
  if(num==="")return null;
  let mult=1,q=i;
  while(s.charAt(q)===" ")q++;
  if(s.charAt(q)==="%")i=q+1;
  else if(n>i){
    const at="kmbt".indexOf(s.charAt(i).toLowerCase());
    if(at>=0&&!tsLetter(s.charAt(i+1))){mult=[1e3,1e6,1e9,1e12][at];i++;}
  }
  const rest=s.slice(i).trim();
  if(rest!==""){
    if(rest.length>12)return null;
    for(let t=0;rest.length>t;t++){const ch=rest.charAt(t);if(!tsLetter(ch)&&TS_UNIT.indexOf(ch)<0)return null;}
  }
  const v=+num*mult;
  return neg?-v:v;
}
function tsKey(raw){
  const s=raw.trim();
  if(4>s.length&&TS_BLANK.indexOf(s.toLowerCase())>=0)return{t:0,v:0,s:""};
  if(s.length>40)return{t:3,v:0,s};
  const d=tsDate(s);if(d!==null)return{t:2,v:d,s};
  const x=tsNum(s);if(x!==null)return{t:1,v:x,s};
  return{t:3,v:0,s};
}
function tsOrder(cells,dir){
  const n=cells.length,ks=new Array(n);let filled=0,nums=0,dates=0;
  for(let i=0;n>i;i++){const k=tsKey(cells[i]);ks[i]=k;if(k.t){filled++;if(k.t===1)nums++;else if(k.t===2)dates++;}}
  const mode=filled&&nums===filled?1:filled&&dates===filled?2:3;
  const idx=new Array(n);for(let i=0;n>i;i++)idx[i]=i;
  idx.sort((a,b)=>{
    const x=ks[a],y=ks[b];
    if(!x.t||!y.t)return x.t===y.t?a-b:(x.t?-1:1);
    const c=mode===3?tsText(x.s,y.s):(x.v>y.v?1:y.v>x.v?-1:0);
    return c?c*dir:a-b;
  });
  return idx;
}
`;

/**
 * Sorting in the page: the page is a plain table until this runs. Then each header cell of a table the build marked
 * data-sort (two body rows or more) whose text holds no link becomes a button; a click, Enter or Space goes none,
 * ascending, descending, none. aria-sort sits on the one sorted header. The state lives in this script only: nothing is
 * stored, the address does not change, a reload is the written order. Print puts the rows back as written and the
 * sort returns after. A table drawn again (the author page redraws a body) is found again and starts clean.
 */
const TABLE_SORT_PAGE_JS = `
const TS=new WeakMap();
function tsCellText(c){let t="";for(const n of c.childNodes)if(!(n.nodeType===1&&n.classList.contains("el-n")))t+=n.textContent;return t;}
function tsPlace(body,rows){const f=document.createDocumentFragment();for(const r of rows)f.appendChild(r);body.appendChild(f);}
function tsApply(reg){
  const s=TS.get(reg),body=reg.querySelector("table").tBodies[0];
  let rows=s.src;
  if(s.dir){
    // A comment count badge sits inside a row's first cell or a cell: its digit is not part of the value.
    const cells=s.src.map((r)=>{const c=r.cells[s.col];return c?tsCellText(c):"";});
    rows=tsOrder(cells,s.dir).map((i)=>s.src[i]);
  }
  tsPlace(body,rows);
  for(const h of s.heads){const on=s.dir&&h.col===s.col;if(on){h.th.setAttribute("aria-sort",s.dir===1?"ascending":"descending");}else if(h.th.hasAttribute("aria-sort")){h.th.removeAttribute("aria-sort");}}
}
function tsClick(reg,col,name){
  const s=TS.get(reg);
  const dir=s.col===col?(s.dir===1?-1:0):1;
  s.col=dir?col:-1;s.dir=dir;
  tsApply(reg);
  if(typeof say==="function")say(dir?"Sorted by "+name+", "+(dir===1?"ascending":"descending"):"Back to the written order");
}
function tsInit(){
  for(const reg of document.querySelectorAll(".md-table[data-sort]")){
    if(TS.has(reg))continue;
    const table=reg.querySelector("table");
    if(!table||!table.tHead||!table.tBodies[0]||table.tHead.rows.length!==1||2>table.tBodies[0].rows.length)continue;
    const s={col:-1,dir:0,src:[...table.tBodies[0].rows],heads:[]};
    TS.set(reg,s);
    [...table.tHead.rows[0].cells].forEach((th,col)=>{
      if(th.querySelector("a,button"))return;
      const name=th.textContent.trim();
      const b=document.createElement("button");b.type="button";b.className="ts-b";
      while(th.firstChild)b.appendChild(th.firstChild);
      const i=document.createElement("span");i.className="ts-i";i.setAttribute("aria-hidden","true");
      b.appendChild(i);th.appendChild(b);th.classList.add("ts-th");
      s.heads.push({th:th,col:col});
      b.addEventListener("click",()=>tsClick(reg,col,name));
    });
  }
}
function tsPrint(on){
  for(const reg of document.querySelectorAll(".md-table[data-sort]")){
    const s=TS.get(reg);if(!s||!s.dir)continue;
    if(on)tsPlace(reg.querySelector("table").tBodies[0],s.src);else tsApply(reg);
  }
}
try{
  addEventListener("beforeprint",()=>tsPrint(true));addEventListener("afterprint",()=>tsPrint(false));
  if(typeof matchMedia==="function"){const pm=matchMedia("print"),pf=()=>tsPrint(pm.matches);if(pm.addEventListener)pm.addEventListener("change",pf);else if(pm.addListener)pm.addListener(pf);}
}catch(e){}
`;

/**
 * Page script. A table region is a tab stop only while it really scrolls (sideways, or up and down in a tall one) and a reader can see it: not when it fits, not
 * inside a closed record, and not inside a cut-off lead (a hidden control must never take focus: the sort buttons of such a table
 * are out of the tab order the same way). Chrome makes any
 * scrolling box a tab stop by itself, so the others get tabindex -1, which takes them out of the tab order. Two regions with one name
 * get "(1 of 2)". Runs on load, on resize and whenever the page changes what is shown.
 */
export const TABLE_JS = `${TABLE_SORT_JS}${TABLE_SORT_PAGE_JS}
// More to scroll at the left or the right edge: data-ml and data-mr (CSS draws the 24px fade, and keeps the first column's hairline). --sl is the width of the first column, which the left fade starts after.
function tableEdges(r){
  const l=r.scrollLeft>1,rt=r.scrollWidth-1>r.scrollLeft+r.clientWidth;
  if(l!==r.hasAttribute("data-ml")){if(l)r.setAttribute("data-ml","");else r.removeAttribute("data-ml");}
  if(rt!==r.hasAttribute("data-mr")){if(rt)r.setAttribute("data-mr","");else r.removeAttribute("data-mr");}
  const c=r.querySelector("th,td");
  if(c&&r.querySelector("table")){const w=Math.round(c.getBoundingClientRect().width)+"px";if(r.style.getPropertyValue("--sl")!==w)r.style.setProperty("--sl",w);}
}
try{document.addEventListener("scroll",(e)=>{const t=e.target;if(t&&t.classList&&t.classList.contains("md-table"))tableEdges(t);},true);}catch(e){}
function tableFit(){
  tsInit();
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
    for(const b of r.querySelectorAll(".ts-b")){if(seen){if(b.hasAttribute("tabindex"))b.removeAttribute("tabindex");}else if(b.getAttribute("tabindex")!=="-1")b.setAttribute("tabindex","-1");}
    if(seen&&(r.scrollWidth>r.clientWidth+1||r.scrollHeight>r.clientHeight+1)){if(r.getAttribute("tabindex")!=="0")r.setAttribute("tabindex","0");}
    else if(r.getAttribute("tabindex")!=="-1"){r.setAttribute("tabindex","-1");}
    tableEdges(r);
  }
}
try{let tf=0;const raf=typeof requestAnimationFrame==="function"?requestAnimationFrame:(f)=>setTimeout(f,16);
const later=()=>{if(!tf)tf=raf(()=>{tf=0;tableFit();});};
tableFit();addEventListener("resize",later);
if(document.fonts&&document.fonts.ready&&typeof document.fonts.ready.then==="function")document.fonts.ready.then(later);
const m=document.getElementById("doc");
if(m&&typeof MutationObserver==="function")new MutationObserver(later).observe(m,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","open","data-uncap","data-tzc","data-lead","class"]});}catch(e){}
`;

/** Table styling: one left edge, hairline row rules, no zebra, a scrolling region on a narrow screen, borders kept in print. */
export const MD_TABLE_CSS = `
/* A table is as wide as its content, up to the text column. From 1100px, in a record with nothing in the margin (no rail), a table that does not fit the column takes the wide measure (text, gap and rail), as a flow or a chart does; past that it scrolls. A record with notes beside it keeps the column, so the table never lies over them. The ring is drawn inside the region, because the edge fade (a mask) would cut one outside it. */
.rbody .md-table{margin:var(--s3) 0 0;width:max-content;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain}
.rbody .md-table.sch-reg,.rbody .md-table.sch-erd{width:auto}
@media (min-width:1100px){.rec>.rbody:not(:has(>.rail)) .md-table:not(.sch-reg):not(.sch-erd):not(.rail .md-table){max-width:var(--wide)}}
.rbody .md-table:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.md-table table{display:table;overflow:visible;border-collapse:separate;border-spacing:0;min-width:100%;width:max-content;max-width:none;overflow-wrap:normal;font:400 var(--t2)/1.55 var(--sans);font-variant-numeric:lining-nums}
.md-table th,.md-table td{min-height:24px;padding:var(--s2) var(--s4) var(--s2) 0;border:0;border-bottom:1px solid var(--hair);text-align:left;vertical-align:top;background:none}
.md-table th{border-bottom-color:var(--graphite);color:var(--graphite);font-weight:700;white-space:nowrap;vertical-align:middle}
.md-table td{min-width:8ch;max-width:36ch}
.md-table tr>:last-child{padding-right:0}
/* The first column stays while the rest scrolls. It takes a paper ground and a hairline on its right only once the table has been scrolled (data-ml, set by the page script), so a table at rest looks as it always did. Borders are separate, so a row rule travels with its cell. */
.md-table:not(.sch-reg):not(.sch-erd)[data-ml] :is(th,td):first-child{position:sticky;left:0;z-index:1;background:var(--stick-bg,var(--paper));box-shadow:1px 0 0 var(--hair)}
.md-table:not(.sch-reg):not(.sch-erd)[data-ml] th:first-child{z-index:2}
.rec[data-type="note"][data-tone] .md-table{--stick-bg:color-mix(in oklch,var(--ink) 8%,var(--paper))}
@media (max-width:699px){.md-table td:first-child{max-width:45vw}}
/* A 24px fade at each edge that has more to scroll: the region's content is masked to the page behind it (data-ml and data-mr, set by the page script). The left fade starts after the first column (--sl), which stays put. */
.md-table:not(.sch-reg):not(.sch-erd)[data-ml],.md-table:not(.sch-reg):not(.sch-erd)[data-mr],.cb-scroll[data-ml],.cb-scroll[data-mr]{--mk-l:linear-gradient(#000,#000);--mk-r:linear-gradient(#000,#000);-webkit-mask-image:var(--mk-l),var(--mk-r);mask-image:var(--mk-l),var(--mk-r);-webkit-mask-composite:source-in;mask-composite:intersect}
.md-table:not(.sch-reg):not(.sch-erd)[data-ml],.cb-scroll[data-ml]{--mk-l:linear-gradient(to right,#000 var(--sl,0px),transparent var(--sl,0px),#000 calc(var(--sl,0px) + 24px))}
.md-table:not(.sch-reg):not(.sch-erd)[data-mr],.cb-scroll[data-mr]{--mk-r:linear-gradient(to right,#000 calc(100% - 24px),transparent)}
/* A schema region has no sticky first column: its left fade starts at the edge. The ERD keeps its frame's hairline on the cut side (the last px of the mask stays solid). */
.md-table:is(.sch-reg,.sch-erd):is([data-ml],[data-mr]){--mk-l:linear-gradient(#000,#000);--mk-r:linear-gradient(#000,#000);-webkit-mask-image:var(--mk-l),var(--mk-r);mask-image:var(--mk-l),var(--mk-r);-webkit-mask-composite:source-in;mask-composite:intersect}
.md-table.sch-reg[data-ml]{--mk-l:linear-gradient(to right,transparent,#000 24px)}
.md-table.sch-reg[data-mr]{--mk-r:linear-gradient(to right,#000 calc(100% - 24px),transparent)}
.md-table.sch-erd[data-ml]{--mk-l:linear-gradient(to right,#000 1px,transparent 1px,#000 25px)}
.md-table.sch-erd[data-mr]{--mk-r:linear-gradient(to right,#000 calc(100% - 25px),transparent calc(100% - 1px),#000 calc(100% - 1px))}
.md-table .ta-c{text-align:center}
.md-table .ta-r{text-align:right;font-variant-numeric:lining-nums tabular-nums}
.md-table tbody tr:last-child>*{border-bottom:0}
/* The totals row (a tfoot): bold, a graphite rule above, nothing added up. */
.md-table tfoot td{border-top:1px solid var(--graphite);border-bottom:0;color:var(--ink);font-weight:700}
/* Tall (more than 12 body rows): the region is capped so the whole of it fits between the sticky bar and the foot of the screen, and scrolls up and down inside. The header row sticks to the top of the region and a totals row to its foot. Separate borders, because a collapsed border does not travel with a sticky cell. */
.rbody .md-table.md-tall{max-height:min(70dvh,calc(100dvh - var(--bar-h,56px) - var(--s5)));overflow-y:auto;isolation:isolate}
.md-tall th{position:sticky;top:0;z-index:1;background:var(--paper)}
.md-tall th:first-child{z-index:2}
.md-tall tfoot td{position:sticky;bottom:0;z-index:1;background:var(--paper)}
.rec[data-type="note"][data-tone] .md-tall :is(th,tfoot td){background:color-mix(in oklch,var(--ink) 8%,var(--paper))}
/* Sort buttons (script only). A header with plain text is a button: 44px to hit, the table's own type, the two carets drawn in CSS (never glyphs). The carets show only while the header is hovered or has focus, and on the sorted column: both when it is only offered, one once sorted, with the header in ink, so it never rests on colour. The ring sits inside the box, because the region clips an outside ring. */
.rbody .md-table th.ts-th{padding-top:0;padding-bottom:0}
.ts-b{display:inline-flex;align-items:center;gap:var(--s1);min-height:44px;min-width:44px;margin:0;padding:0;border:0;border-radius:var(--r);background:none;color:inherit;font:inherit;letter-spacing:inherit;text-align:inherit;white-space:nowrap;cursor:pointer;transition:color .15s var(--ease)}
.ta-r .ts-b{flex-direction:row-reverse}
.ts-b:hover,.md-table th[aria-sort]{color:var(--ink)}
.ts-b:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.ts-i{position:relative;flex:none;width:9px;height:15px;opacity:0;transition:opacity .15s var(--ease)}
.md-table th:hover .ts-i,.ts-b:focus-visible .ts-i,th[aria-sort] .ts-i{opacity:1}
.ts-i::before,.ts-i::after{content:"";position:absolute;left:0;width:9px;height:6px;background:currentColor;opacity:.7;transition:opacity .15s var(--ease)}
.ts-i::before{top:0;clip-path:polygon(50% 0,100% 100%,0 100%)}
.ts-i::after{bottom:0;clip-path:polygon(0 0,100% 0,50% 100%)}
th[aria-sort] .ts-i::before,th[aria-sort] .ts-i::after{opacity:1}
th[aria-sort=ascending] .ts-i::after,th[aria-sort=descending] .ts-i::before{visibility:hidden}
th[aria-sort=ascending] .ts-i::before{top:4.5px}
th[aria-sort=descending] .ts-i::after{bottom:4.5px}
@media (prefers-reduced-motion:reduce){.ts-b,.ts-i,.ts-i::before,.ts-i::after{transition:none}}
@media (forced-colors:active){.ts-i::before,.ts-i::after{forced-color-adjust:none;background:ButtonText;opacity:1}.ts-b:focus-visible{outline-color:Highlight}.md-table th{border-bottom-color:CanvasText}}
@media print{.rbody .md-table.md-tall{max-height:none;overflow:visible}.ts-i{display:none}.rbody .md-table th.ts-th{padding-top:var(--s2);padding-bottom:var(--s2)}.ts-b{display:inline;min-height:0;min-width:0;white-space:normal}.md-table table{border-collapse:collapse}.md-tall th,.md-tall tfoot td{position:static}.md-table[data-ml] :is(th,td):first-child{position:static!important;box-shadow:none!important;background:none!important}.md-table,.cb-scroll{-webkit-mask-image:none!important;mask-image:none!important}.md-table tfoot{display:table-row-group}.md-table tfoot td{border-top-color:#000;border-bottom:1px solid #000}.rbody .md-table{width:auto;max-width:100%;overflow:visible;break-inside:auto}.md-table table{width:100%;max-width:100%;table-layout:fixed}.md-table th,.md-table td{min-width:0;max-width:none;border-bottom:1px solid #000;white-space:normal;overflow-wrap:anywhere}.md-table th{border-bottom-width:2px}.md-table tr{break-inside:avoid}.md-table thead{display:table-header-group}.md-table tbody tr:last-child>*{border-bottom:1px solid #000}}
`;
