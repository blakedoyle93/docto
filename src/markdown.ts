// Markdown to HTML for every record body, summary, evidence text and answer. One pipeline, one URL policy
// (url-policy.ts): whatever the source wrote, the HTML this returns holds only the tags markdown makes, and a link
// only where safeUrl allows the address.
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { isExternal, safeUrl } from "./url-policy.js";
import { LIMITS, markdownProblem, withBudget } from "./limits.js";
import { hasSlackToken, slackParts } from "./slack.js";
import { pipeTables, TABLE_TALL_ROWS } from "./md-table.js";
import { codeBlockHtml, parseMeta } from "./code-block.js";

// Loose node shapes so we need no mdast or hast type packages.
interface MdNode { type: string; value?: string; url?: string; alt?: string | null; identifier?: string; label?: string; referenceType?: string; children?: MdNode[] }
interface HNode { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: HNode[]; data?: { meta?: unknown } }

/**
 * Raw HTML in a body is shown as literal text, never emitted. A markdown image becomes a link with its alt text:
 * the page loads no outside image (CSP img-src data:), pictures come in as figure records.
 */
function literalHtmlAndImages() {
  return (tree: MdNode) => {
    const walk = (n: MdNode) => {
      if (n.type === "html") n.type = "text";
      if (n.type === "image") {
        n.type = "link";
        n.children = [{ type: "text", value: n.alt || n.url || "image" }];
        delete n.alt;
      }
      if (n.type === "imageReference") {
        n.type = "linkReference";
        n.children = [{ type: "text", value: n.alt || n.label || "image" }];
        delete n.alt;
      }
      n.children?.forEach(walk);
      if (n.children && n.type !== "link" && n.type !== "linkReference") n.children = n.children.flatMap(slack);
    };
    walk(tree);
  };
}

/**
 * Text pasted from Slack (slack.ts): <https://x|label> becomes a link, <@U1> and <#C1|name> lose their brackets.
 * The parser reads <https://x|label> as an autolink to "https://x|label" when the label has no space, and as text
 * when it has one; both are handled. The link made here meets the URL policy like any other.
 */
function slack(n: MdNode): MdNode[] {
  let text: string | undefined;
  if (n.type === "text") text = n.value;
  else if (n.type === "link" && n.url?.includes("|") && n.children?.length === 1 && n.children[0]?.type === "text" && n.children[0].value === n.url) text = `<${n.url}>`;
  if (text === undefined || !hasSlackToken(text)) return [n];
  return slackParts(text).map((p) => (p.kind === "text" ? { type: "text", value: p.text } : { type: "link", url: p.url, children: [{ type: "text", value: p.label }] }));
}

/** The tags markdown makes. Anything else is unwrapped to its text. */
const TAGS = new Set(["p", "a", "em", "strong", "del", "code", "pre", "blockquote", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "br", "table", "thead", "tbody", "tr", "th", "td"]);
/** Properties kept on a tag other than a link: the language class of a code block, the first number of a list. */
const KEPT_PROPS = new Set(["className", "start"]);

const ALIGN_CLASS: Record<string, string> = { left: "ta-l", center: "ta-c", right: "ta-r" };

/**
 * A fenced code block: the highlighted block (code-block.ts), written as one `raw` node. Only this function makes one:
 * every other node is checked below, and a raw node from the text is dropped there, so no text can write HTML.
 */
function fencedBlock(pre: HNode): HNode | null {
  const code = pre.children?.length === 1 ? pre.children[0] : undefined;
  if (!code || code.type !== "element" || code.tagName !== "code") return null;
  const cls = (code.properties?.className as unknown[] | undefined)?.find((c) => typeof c === "string" && c.startsWith("language-"));
  const lang = typeof cls === "string" ? cls.slice(9) : "";
  const meta = parseMeta(typeof code.data?.meta === "string" ? code.data.meta : undefined);
  let text = textOf(code);
  if (text.endsWith("\n")) text = text.slice(0, -1);
  return { type: "raw", value: codeBlockHtml({ lang, code: text, numbers: meta.numbers, hl: new Set(meta.hl), start: meta.start }) };
}

const textOf = (n: HNode): string => (n.type === "text" ? n.value ?? "" : (n.children ?? []).map(textOf).join(""));
/** The rows in a table's body. */
const bodyRows = (table: HNode): number => (table.children ?? []).filter((c) => c.tagName === "tbody").reduce((n, b) => n + (b.children ?? []).filter((r) => r.tagName === "tr").length, 0);
/**
 * The totals row: a last body row whose first cell reads exactly Total or Totals (any case; bold or a link around it is
 * fine, any other word is not) moves into a <tfoot> after the body. Nothing else about a row is looked at and nothing is
 * added up: its cells are the author's own. Returns whether there is a foot.
 */
function totalsToFoot(table: HNode): boolean {
  const kids = table.children ?? [];
  const body = kids.find((c) => c.tagName === "tbody");
  if (!body) return false;
  const rows = (body.children ?? []).filter((r) => r.tagName === "tr");
  const last = rows[rows.length - 1];
  const first = last?.children?.find((c) => c.tagName === "td");
  const word = first ? textOf(first).trim().toLowerCase() : "";
  if (!last || (word !== "total" && word !== "totals")) return false;
  const rest = (body.children ?? []).filter((c) => c !== last);
  const foot: HNode = { type: "element", tagName: "tfoot", properties: {}, children: [{ type: "text", value: "\n" }, last, { type: "text", value: "\n" }] };
  if (rows.length === 1) table.children = kids.filter((c) => c !== body);
  else body.children = rest;
  (table.children ?? []).push(foot, { type: "text", value: "\n" });
  return true;
}
/** The region's name: "Table: " and the header cells that hold a word or a number, plain text (no control or bidi characters, no markup), 80 characters at most; "Table" when no header cell has a word. */
function tableLabel(table: HNode): string {
  const cells: string[] = [];
  (function find(n: HNode) {
    if (n.tagName === "th") {
      const t = textOf(n).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>"]/g, " ").replace(/\s+/g, " ").trim();
      if (/[\p{L}\p{N}]/u.test(t)) cells.push(t);
      return;
    }
    for (const c of n.children ?? []) find(c);
  })(table);
  if (!cells.length) return "Table";
  const t = [...`Table: ${cells.join(", ")}`];
  return t.length > 80 ? `${t.slice(0, 79).join("")}\u2026` : t.join("");
}

/**
 * The URL policy, applied to the finished HTML tree: by now reference links are resolved against their definitions and
 * autolinks are plain <a> elements, so one check covers every way markdown can write a link. A link whose address is
 * refused is unwrapped: its text stays, as text.
 */
function urlPolicy() {
 return (tree: HNode, file: { data: Record<string, unknown> }) => {
  const refused: string[] = [];
  // Every table's words, header row first, in written order (before a totals row moves to the foot): comment parts are keyed from them.
  const grids: string[][][] = [];
  file.data.tables = grids;
  // The words of the block just above each table (a heading or paragraph), parallel to `grids`: when two tables hold the same row,
  // comment keys tell them apart by this text and never by their order.
  const contexts: string[] = [];
  file.data.tableContext = contexts;
  const clean = (nodes: HNode[]): HNode[] => {
    const out: HNode[] = [];
    let above = "";
    for (const n of nodes) {
      if (n.type === "text") { out.push(n); continue; }
      if (n.type !== "element") continue; // raw html, comments, doctypes: never emitted
      if (n.tagName !== "table") above = textOf(n).replace(/\s+/g, " ").trim();
      if (n.tagName === "pre") { const blk = fencedBlock(n); if (blk) { out.push(blk); continue; } }
      const kids = clean(n.children ?? []);
      const tag = n.tagName ?? "";
      if (tag === "img") { out.push({ type: "text", value: String(n.properties?.alt ?? "") }); continue; }
      if (!TAGS.has(tag)) { out.push(...kids); continue; }
      if (tag === "a") {
        const href = safeUrl(n.properties?.href);
        if (href === null) {
          // Remembered for check: the same run that draws the page says which links it did not draw.
          const raw = n.properties?.href;
          if (typeof raw === "string" && !refused.includes(raw)) refused.push(raw);
          out.push(...kids);
          continue;
        }
        const title = n.properties?.title;
        out.push({ type: "element", tagName: "a", properties: { href, ...(typeof title === "string" ? { title } : {}), ...(isExternal(href) ? { rel: ["noopener", "noreferrer"] } : {}) }, children: kids });
        continue;
      }
      const props: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(n.properties ?? {})) if (KEPT_PROPS.has(k)) props[k] = v;
      if (tag === "th" || tag === "td") {
        // Alignment is a class, never an inline style. A header cell names its column for a screen reader.
        const cls = ALIGN_CLASS[String(n.properties?.align ?? "")];
        if (cls) props.className = [cls];
        if (tag === "th") props.scope = "col";
      }
      const el: HNode = { type: "element", tagName: tag, properties: props, children: kids };
      if (tag === "table") {
        // A wide table scrolls inside its own region, which a keyboard can reach and a screen reader can name.
        const label = tableLabel(el);
        // Rows and cells get a position (table.row.cell, the header row is row 0) when the caller asked for parts.
        const grid: string[][] = [];
        for (const sec of el.children ?? []) {
          if (sec.tagName !== "thead" && sec.tagName !== "tbody") continue;
          for (const tr of sec.children ?? []) {
            if (tr.tagName !== "tr") continue;
            const cells = (tr.children ?? []).filter((c) => c.tagName === "td" || c.tagName === "th");
            if (file.data.parts) {
              tr.properties = { ...tr.properties, dataTp: `${grids.length + 1}.${grid.length}` };
              cells.forEach((c, ci) => { c.properties = { ...c.properties, dataTp: `${grids.length + 1}.${grid.length}.${ci}` }; });
            }
            grid.push(cells.map((c) => textOf(c).replace(/\s+/g, " ").trim()));
          }
        }
        grids.push(grid);
        contexts.push(above);
        // No tab stop here: the page script gives one only to a table that really scrolls and is on show (md-table.ts TABLE_JS).
        // More than TABLE_TALL_ROWS body rows: a height-capped region with a sticky header (md-table.ts CSS).
        const foot = totalsToFoot(el);
        const rows = bodyRows(el);
        // Two body rows or more: the page script may turn the header cells into sort buttons (md-table.ts). With no script it is the plain table.
        out.push({ type: "element", tagName: "div", properties: { className: rows + (foot ? 1 : 0) > TABLE_TALL_ROWS ? ["md-table", "md-tall"] : ["md-table"], role: "region", ariaLabel: label, ...(rows >= 2 ? { dataSort: "1" } : {}) }, children: [el] });
        continue;
      }
      out.push(el);
    }
    return out;
  };
  tree.children = clean(tree.children ?? []);
  file.data.refused = refused;
 };
}

const processor = unified().use(remarkParse).use(pipeTables).use(literalHtmlAndImages).use(remarkRehype).use(urlPolicy).use(rehypeStringify, { allowDangerousHtml: true });

export interface Converted {
  html: string;
  /** Addresses the URL policy refused in this text (their links are shown as plain text), as the HTML step saw them. */
  refused: string[];
  /** Tables shown as plain text because they were over a limit: which limit. For `check`. */
  tableLimits: string[];
  /** The words of every table drawn, header row first and in written order: one grid a table, one array a row. Comment parts are keyed from them. */
  tables: string[][][];
  /** The text of the block above each table in `tables` ("" when it is the first block): what tells two tables with equal rows apart. */
  tableContext: string[];
}

/** A page draws each record once per lens, and check reads the same text: it is converted once. */
const cache = new Map<string, Converted>();
/** The same texts with a position on each table row and cell (see markdownToHtmlParts). */
const partsCache = new Map<string, Converted>();
/** More bodies than the largest doc the limits allow is likely to hold: a page asks for each one four times (three lenses and check). */
const CACHE_MAX = 20_000;

const RAW_MAX = 20_000;

/** Text the parser is not given (over a limit, or it failed): shown as it was written, escaped, never as markup. */
function rawText(md: string): Converted {
  const shown = md.length > RAW_MAX ? `${md.slice(0, RAW_MAX)}\n... (${(md.length - RAW_MAX).toLocaleString("en-US")} more characters)` : md;
  return { html: `<pre class="md-raw">${shown.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>`, refused: [], tableLimits: [], tables: [], tableContext: [] };
}

/** Work the markdown parser was given, counted: how many texts and how many characters. Tests budget on it instead of on a clock. */
export const mdWork = { runs: 0, chars: 0 };

function run(md: string, parts: boolean): Converted {
  mdWork.runs++; mdWork.chars += md.length;
  const file = processor.processSync(parts ? { value: md, data: { parts: true } as Record<string, unknown> } : md);
  const data = file.data as { refused?: string[]; tableLimits?: string[]; tables?: string[][][]; tableContext?: string[] };
  return { html: String(file), refused: data.refused ?? [], tableLimits: data.tableLimits ?? [], tables: data.tables ?? [], tableContext: data.tableContext ?? [] };
}

/**
 * Markdown to HTML, and the links refused on the way. One run gives both, so what `check` reports and what the page
 * shows cannot disagree. Never throws: text over a limit, or that the parser fails on, comes back as escaped text.
 */
export function convertMarkdown(md: string, parts = false): Converted {
  const store = parts ? partsCache : cache;
  const hit = store.get(md);
  if (hit !== undefined) return hit;
  let out: Converted;
  if (markdownProblem(md, "the text")) out = rawText(md);
  else {
    try {
      // A short body cannot run long; a long one gets the same time budget as a whole doc.
      out = md.length < 5000 ? run(md, parts) : withBudget(() => run(md, parts), LIMITS.budgetMs);
    } catch {
      out = rawText(md);
    }
  }
  if (store.size >= CACHE_MAX) store.clear();
  store.set(md, out);
  return out;
}

export const markdownToHtml = (md: string): string => convertMarkdown(md).html;

/**
 * The same HTML with a data-tp position on every table row and cell (" data-tp="1.2.3""), for a record body whose
 * tables take comments (elements.ts tableAttrs turns each into its part and drops the rest). A text with no pipe has no table: it is the plain conversion.
 */
export const markdownToHtmlParts = (md: string): string => convertMarkdown(md, md.includes("|")).html;

/** Link and image addresses in a body that the URL policy refuses (they are shown as plain text). For `check`. */
/** Why a table in this text is shown as plain text (a limit it is over). For `check`. */
export const tableProblems = (md: string): string[] => convertMarkdown(md).tableLimits;

export const refusedLinks = (md: string): string[] => convertMarkdown(md).refused;
