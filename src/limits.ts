// Limits on markdown, and the time budget. micromark is quadratic or worse on a few shapes (runs of unmatched
// backticks, record openers that never close, hundreds of nested lists or quotes, thousands of unclosed brackets,
// thousands of lines continuing a quote) and a hostile or broken doc could keep `check`, `build` or the author server
// busy for minutes. Three layers, each behind the last:
//  1. markdownProblem counts the known shapes in one pass over the text, before the parser sees it.
//  2. The line scanner cannot know every case where the parser reads a line differently (a ``` line inside an HTML
//     block is not a fence). So the count is taken twice, with and without the fenced-code exemption; text that is
//     over a limit only when fenced code is counted is parsed under a short budget, and treeProblem then checks the
//     same limits on the tree the parser built, which is the parser's own reading.
//  3. withBudget is a deadline on synchronous work. A command sets one for its whole pass; budgets inside share it.
import vm from "node:vm";
import { fenceMap } from "./fences.js";
import { envVar } from "./env.js";

/** Milliseconds a whole command may take, from the <prefix>_BUDGET_MS environment variable when set (a slow machine, a test). */
function envBudget(): number | null {
  const v = Number(envVar("BUDGET_MS"));
  return Number.isFinite(v) && v >= 1 ? Math.floor(v) : null;
}

export const LIMITS = {
  /** Characters in one doc. The 2,000-record test doc is 350,000. */
  docChars: 2_000_000,
  lines: 60_000,
  /** Lists and quotes inside each other. */
  nesting: 32,
  /** Record blocks open at once: a record does not hold records, so more than a few means closing ::: lines are missing. */
  openRecords: 8,
  /** Steps to pair up the backtick runs of the doc's paragraphs (a run next to its match costs nothing). */
  backtickWork: 20_000,
  /** Measured: 5,000 links or brackets in one paragraph parse in about 0.1 s; the cost climbs steeply past 10,000. */
  bracketsInBlock: 6_000,
  bracketsInDoc: 50_000,
  /** Runs of * or _ that can open or close emphasis, in one paragraph. Measured: 10,000 closing marks parse in 0.5 s, 40,000 in 8 to 20 s. */
  emphasisInBlock: 6_000,
  /** Lines in a row that continue a quote or list item without its marker. Measured: 8,000 parse in 0.7 s, 55,000 in 30 s. */
  lazyLines: 3_000,
  /** Lines of one list that has nested items. Measured: 6,400 parse in 0.4 s, 40,000 in 25 s. */
  nestedListLines: 8_000,
  /** Nodes inside each other in the parsed tree, of any kind (32 nested lists are 70). */
  treeDepth: 150,
  /** Milliseconds one command (parse, check and draw) may take. */
  budgetMs: 10_000,
  /** Milliseconds the parse may take when the text is over a limit once fenced code is counted too. */
  tightBudgetMs: 3_000,
} as const;

/** The deadline for one command: LIMITS.budgetMs unless the BUDGET_MS environment variable says otherwise. */
export const commandBudget = (): number => envBudget() ?? LIMITS.budgetMs;

export interface MarkdownProblem {
  line: number;
  message: string;
  /** Characters the check looked at: it is one pass, whatever the text holds. */
  looked: number;
}

const n = (x: number) => x.toLocaleString("en-US");
const OPENER = /^ {0,3}(:{3,})[A-Za-z]/;
const CLOSER = /^ {0,3}(:{3,})[ \t]*$/;
/** Blank as the markdown parser means it: spaces and tabs only. A no-break space is text. */
const BLANK = /^[ \t]*$/;

const MESSAGES = {
  backticks: "this paragraph has more unmatched backtick runs than the parser can pair in reasonable time (the limit is on that work): close each `code` span, or put the text in a fenced code block",
  blockBrackets: `more than ${n(LIMITS.bracketsInBlock)} [ in one paragraph, the limit is ${n(LIMITS.bracketsInBlock)}: if this is code or a log, put it in a fenced code block`,
  docBrackets: `more than ${n(LIMITS.bracketsInDoc)} [ in the doc outside code fences, the limit is ${n(LIMITS.bracketsInDoc)}`,
  emphasis: `more than ${n(LIMITS.emphasisInBlock)} emphasis marks (* or _) in one paragraph, the limit is ${n(LIMITS.emphasisInBlock)}: if this is code or a log, put it in a fenced code block`,
  nesting: (depth: number) => `lists and quotes are nested ${n(depth)} levels deep here, the limit is ${LIMITS.nesting}`,
  records: (open: number) => `record blocks are nested ${n(open)} deep here, the limit is ${LIMITS.openRecords}: a closing ::: is missing above`,
  lazy: `more than ${n(LIMITS.lazyLines)} lines continue a quote or list item without its marker, the limit is ${n(LIMITS.lazyLines)}: start each line with the marker, or end the quote with a blank line`,
  nestedList: `one list with nested items runs for more than ${n(LIMITS.nestedListLines)} lines, the limit is ${n(LIMITS.nestedListLines)}: break it with a paragraph or a heading`,
};

const isWord = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c > 127;

/** How deep the list and quote markers at the start of a line go: `> > - 1. x` is 4, and a marker indented 2n spaces sits n levels in. */
function nestingOf(line: string): number {
  let i = 0;
  let indent = 0;
  let markers = 0;
  let first = -1;
  for (;;) {
    while (line[i] === " " || line[i] === "\t") { indent += line[i] === "\t" ? 4 : 1; i++; }
    const c = line[i];
    let len = 0;
    if (c === ">") len = 1;
    else if ((c === "-" || c === "*" || c === "+") && (line[i + 1] === " " || line[i + 1] === "\t" || i + 1 >= line.length)) len = 1;
    else if (c !== undefined && c >= "0" && c <= "9") {
      let j = i;
      while (j < line.length && j - i < 9 && (line[j] as string) >= "0" && (line[j] as string) <= "9") j++;
      if ((line[j] === "." || line[j] === ")") && (line[j + 1] === " " || line[j + 1] === "\t" || j + 1 >= line.length)) len = j - i + 1;
    }
    if (!len) break;
    if (first < 0) first = indent;
    markers++;
    i += len;
  }
  return markers ? markers + Math.floor(first / 2) : 0;
}

/** Steps the parser takes to pair these backtick runs: each run looks ahead for the next run of its length. Stops at the limit. */
function pairWork(runs: readonly number[], spent: number): number {
  let work = spent;
  let i = 0;
  while (i < runs.length) {
    let j = i + 1;
    while (j < runs.length && runs[j] !== runs[i]) j++;
    work += j - i - 1;
    if (work > LIMITS.backtickWork) return work;
    i = j < runs.length ? j + 1 : i + 1;
  }
  return work;
}

/**
 * The first limit a markdown text breaks, or null. `what` words the size messages. With `fences: false` fenced code
 * is counted like any other text: the stricter reading, used to decide how much time the parse is given.
 */
export function markdownProblem(text: string, what = "the doc", opts: { fences?: boolean } = {}): MarkdownProblem | null {
  if (text.length > LIMITS.docChars) return { line: 1, looked: 0, message: `${what} is ${n(text.length)} characters, larger than the limit of ${n(LIMITS.docChars)}` };
  const lines = text.split("\n");
  if (lines.length > LIMITS.lines) return { line: 1, looked: text.length, message: `${what} has ${n(lines.length)} lines, the limit is ${n(LIMITS.lines)}` };
  const inside = opts.fences === false ? null : fenceMap(lines).inside;
  let looked = text.length;
  /** Colon counts of the record fences open now, outermost first. */
  const open: number[] = [];
  let blockStart = 0;
  let blockBrackets = 0;
  let blockMarks = 0;
  let docBrackets = 0;
  let work = 0;
  let runs: number[] = [];
  /** In the paragraph being read: has a line carried a quote or list marker, and how many since have not? */
  let marked = false;
  let lazy = 0;
  /** The list being read (blank lines do not end one): its lines, and whether any item is nested. */
  let listLines = 0;
  let listNested = false;
  const problem = (line: number, message: string): MarkdownProblem => ({ line: line + 1, message, looked });
  const endBlock = (): boolean => {
    work = pairWork(runs, work);
    runs = [];
    return work <= LIMITS.backtickWork;
  };
  for (let li = 0; li < lines.length; li++) {
    let line = lines[li] as string;
    if (line.charCodeAt(line.length - 1) === 13) line = line.slice(0, -1);
    looked += line.length;
    const blank = BLANK.test(line);
    if (blank || inside?.[li]) {
      if (!endBlock()) return problem(blockStart, MESSAGES.backticks);
      blockBrackets = 0;
      blockMarks = 0;
      blockStart = li + 1;
      marked = false;
      lazy = 0;
      if (!blank) { listLines = 0; listNested = false; }
      else if (listLines) listLines++;
      continue;
    }
    const opener = OPENER.exec(line);
    const closer = opener ? null : CLOSER.exec(line);
    if (opener) {
      open.push((opener[1] as string).length);
      if (open.length > LIMITS.openRecords) return problem(li, MESSAGES.records(open.length));
    } else if (closer) {
      // The parser asks the outermost block first: a line of k colons closes the first open block of k or fewer, and all inside it.
      const k = (closer[1] as string).length;
      const at = open.findIndex((size) => size <= k);
      if (at >= 0) open.length = at;
    }
    const depth = opener || closer ? 0 : nestingOf(line);
    if (depth > LIMITS.nesting) return problem(li, MESSAGES.nesting(depth));
    if (depth > 0) {
      marked = true;
      lazy = 0;
      listLines++;
      if (depth > 1) listNested = true;
    } else {
      if (marked && !opener && !closer && ++lazy > LIMITS.lazyLines) return problem(li, MESSAGES.lazy);
      // A line that starts at the margin with no marker ends the list; an indented one belongs to it.
      if (listLines && (line[0] === " " || line[0] === "\t") && !opener && !closer) listLines++;
      else { listLines = 0; listNested = false; }
    }
    if (listNested && listLines > LIMITS.nestedListLines) return problem(li, MESSAGES.nestedList);
    for (let i = 0; i < line.length; i++) {
      const c = line.charCodeAt(i);
      if (c === 91) { blockBrackets++; docBrackets++; }
      else if (c === 96) {
        let j = i + 1;
        while (line.charCodeAt(j) === 96) j++;
        runs.push(j - i);
        i = j - 1;
      } else if (c === 42 || c === 95) {
        let j = i + 1;
        while (line.charCodeAt(j) === c) j++;
        // An underscore run inside a word (snake_case) is not emphasis and costs the parser nothing.
        if (c === 42 || !(isWord(line.charCodeAt(i - 1)) && isWord(line.charCodeAt(j)))) blockMarks++;
        i = j - 1;
      }
    }
    if (blockMarks > LIMITS.emphasisInBlock) return problem(blockStart, MESSAGES.emphasis);
    if (blockBrackets > LIMITS.bracketsInBlock) return problem(blockStart, MESSAGES.blockBrackets);
    if (docBrackets > LIMITS.bracketsInDoc) return problem(li, MESSAGES.docBrackets);
    // A long paragraph is checked as it is read, so the check stops early.
    if (runs.length > 64 && runs.length % 64 === 0 && pairWork(runs, work) > LIMITS.backtickWork) return problem(blockStart, MESSAGES.backticks);
  }
  if (!endBlock()) return problem(blockStart, MESSAGES.backticks);
  return null;
}

/** A node of the parsed markdown tree, as loosely as this module needs it. */
export interface TreeNode {
  type: string;
  value?: string;
  children?: TreeNode[];
  attributes?: Record<string, string | null | undefined> | null;
  position?: { start?: { line?: number } };
}

export interface TreeProblem { line: number; message: string; /** The record the problem is in, when it is in one. */ record?: string }

const NESTS = new Set(["blockquote", "list"]);
const LINKS = new Set(["link", "linkReference", "image", "imageReference"]);

/**
 * The same limits, checked on the tree the parser built: depth of any kind, lists and quotes inside each other,
 * record blocks inside each other, brackets and unmatched backtick runs per paragraph. No recursion: the walk keeps
 * its own stack, so a tree of any depth is measured, not crashed on.
 */
export function treeProblem(root: TreeNode): TreeProblem | null {
  interface Frame { node: TreeNode; depth: number; nests: number; records: number; record?: string; para: { brackets: number; runs: number[]; line: number } | null }
  const stack: Frame[] = [{ node: root, depth: 0, nests: 0, records: 0, para: null }];
  const paras: { brackets: number; runs: number[]; line: number; record?: string }[] = [];
  let docBrackets = 0;
  while (stack.length) {
    const f = stack.pop() as Frame;
    const { node } = f;
    const line = node.position?.start?.line ?? 1;
    const fail = (message: string): TreeProblem => ({ line, message, ...(f.record ? { record: f.record } : {}) });
    if (f.depth > LIMITS.treeDepth) return fail(`markup is nested more than ${LIMITS.treeDepth} levels deep here (emphasis, links, lists and quotes inside each other), the limit is ${LIMITS.treeDepth}`);
    let { nests, records, record, para } = f;
    if (NESTS.has(node.type) && ++nests > LIMITS.nesting) {
      // Count how deep it really goes, for the message: follow the first nested child down.
      let deep = nests;
      for (let c: TreeNode | undefined = node; c; c = c.children?.find((k) => NESTS.has(k.type) || k.type === "listItem")) if (c !== node && NESTS.has(c.type)) deep++;
      return fail(MESSAGES.nesting(deep));
    }
    if (node.type === "containerDirective") {
      if (++records > LIMITS.openRecords) return fail(MESSAGES.records(records));
      if (records === 1) record = typeof node.attributes?.id === "string" ? node.attributes.id : undefined;
    }
    if (node.type === "paragraph" || node.type === "heading" || node.type === "tableCell") {
      para = { brackets: 0, runs: [], line };
      paras.push({ ...para, ...(record ? { record } : {}) });
      para = paras[paras.length - 1] as { brackets: number; runs: number[]; line: number };
    }
    if (para) {
      if (LINKS.has(node.type)) { para.brackets++; docBrackets++; }
      // What the parser could not pair stays in the text: brackets and backtick runs.
      if (node.type === "text" && node.value) {
        const v = node.value;
        for (let i = 0; i < v.length; i++) {
          const c = v.charCodeAt(i);
          if (c === 91) { para.brackets++; docBrackets++; }
          else if (c === 96) { let j = i + 1; while (v.charCodeAt(j) === 96) j++; para.runs.push(j - i); i = j - 1; }
        }
      }
    }
    const kids = node.children;
    if (kids) for (let i = kids.length - 1; i >= 0; i--) stack.push({ node: kids[i] as TreeNode, depth: f.depth + 1, nests, records, ...(record ? { record } : {}), para });
  }
  let work = 0;
  for (const p of paras) {
    const where = { line: p.line, ...(p.record ? { record: p.record } : {}) };
    if (p.brackets > LIMITS.bracketsInBlock) return { ...where, message: MESSAGES.blockBrackets };
    work = pairWork(p.runs, work);
    if (work > LIMITS.backtickWork) return { ...where, message: MESSAGES.backticks };
  }
  if (docBrackets > LIMITS.bracketsInDoc) return { line: 1, message: MESSAGES.docBrackets };
  return null;
}

export class BudgetError extends Error {
  constructor(readonly ms: number) {
    super(`stopped after ${n(ms)} ms: over the time budget`);
  }
}

const SLOT = Symbol.for("budget.work.slot");
const RUN = new vm.Script(`globalThis[Symbol.for("budget.work.slot")]()`);
/** When the budget now running ends (performance.now() time), or null when none is running. */
let deadline: number | null = null;

/** Milliseconds left of the budget now running, or Infinity when none is. */
export const budgetLeft = (): number => (deadline === null ? Infinity : Math.max(0, deadline - performance.now()));

/**
 * Run synchronous work with a time budget. Work that runs past it is stopped where it stands and BudgetError is
 * thrown; what the work throws itself is passed on. The parser, the checks and the drawing are all synchronous, so
 * nothing else can interrupt them.
 *
 * Budgets nest and share one deadline. An inner budget that would end after the outer one adds nothing and its work
 * simply runs: when the outer deadline passes, the work is stopped at the outer call, and no handler in between sees
 * it. An inner budget that ends sooner stops its own work and throws at its own call.
 */
export function withBudget<T>(work: () => T, ms: number): T {
  const now = performance.now();
  const mine = now + Math.max(1, ms);
  if (deadline !== null && mine >= deadline) return work();
  const g = globalThis as unknown as Record<symbol, unknown>;
  const outerWork = g[SLOT];
  const outerDeadline = deadline;
  g[SLOT] = work;
  deadline = mine;
  try {
    return RUN.runInThisContext({ timeout: Math.max(1, Math.floor(ms)) }) as T;
  } catch (e) {
    if ((e as { code?: string } | null)?.code === "ERR_SCRIPT_EXECUTION_TIMEOUT") throw new BudgetError(Math.floor(ms));
    throw e;
  } finally {
    deadline = outerDeadline;
    if (outerWork === undefined) delete g[SLOT];
    else g[SLOT] = outerWork;
  }
}
