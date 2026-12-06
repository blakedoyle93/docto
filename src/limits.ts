// Limits on markdown before it reaches the parser. micromark is quadratic or worse on a few shapes (runs of unmatched
// backticks, record openers that never close, hundreds of nested lists or quotes, thousands of unclosed brackets) and
// a hostile or broken doc could keep `check`, `build` or the author server busy for minutes. Each shape is counted in
// one pass over the text and refused with a line number; a time budget stops anything the counts do not know.
import vm from "node:vm";
import { DIRECTIVE_CLOSE, fenceMap } from "./fences.js";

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
  /** Milliseconds one parse may take. */
  budgetMs: 10_000,
} as const;

export interface MarkdownProblem {
  line: number;
  message: string;
  /** Characters the check looked at: it is one pass, whatever the text holds. */
  looked: number;
}

const n = (x: number) => x.toLocaleString("en-US");
const OPENER = /^ {0,3}:{3,}[A-Za-z]/;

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

/** The first limit a markdown text breaks, or null. `doc` words the message for a whole file, otherwise for one body. */
export function markdownProblem(text: string, what = "the doc"): MarkdownProblem | null {
  if (text.length > LIMITS.docChars) return { line: 1, looked: 0, message: `${what} is ${n(text.length)} characters, larger than the limit of ${n(LIMITS.docChars)}` };
  const lines = text.split("\n");
  if (lines.length > LIMITS.lines) return { line: 1, looked: text.length, message: `${what} has ${n(lines.length)} lines, the limit is ${n(LIMITS.lines)}` };
  const { inside } = fenceMap(lines);
  let looked = text.length;
  let open = 0;
  let blockStart = 0;
  let blockBrackets = 0;
  let docBrackets = 0;
  let work = 0;
  let runs: number[] = [];
  const problem = (line: number, message: string): MarkdownProblem => ({ line: line + 1, message, looked });
  // Pair the backtick runs of one paragraph the way the parser does: each run looks ahead for the next run of its length.
  const pair = (): boolean => {
    let i = 0;
    while (i < runs.length) {
      let j = i + 1;
      while (j < runs.length && runs[j] !== runs[i]) j++;
      work += j - i - 1;
      if (work > LIMITS.backtickWork) return false;
      i = j < runs.length ? j + 1 : i + 1;
    }
    runs = [];
    return true;
  };
  const BACKTICKS = "this paragraph has more unmatched backtick runs than the parser can pair in reasonable time (the limit is on that work): close each `code` span, or put the text in a fenced code block";
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li] as string;
    looked += line.length;
    const blank = line.trim() === "";
    if (blank || inside[li]) {
      if (!pair()) return problem(blockStart, BACKTICKS);
      blockBrackets = 0;
      blockStart = li + 1;
      continue;
    }
    if (OPENER.test(line)) {
      if (++open > LIMITS.openRecords) return problem(li, `record blocks are nested ${open} deep here, the limit is ${LIMITS.openRecords}: a closing ::: is missing above`);
    } else if (DIRECTIVE_CLOSE.test(line)) open = Math.max(0, open - 1);
    const depth = nestingOf(line);
    if (depth > LIMITS.nesting) return problem(li, `lists and quotes are nested ${n(depth)} levels deep here, the limit is ${LIMITS.nesting}`);
    for (let i = 0; i < line.length; i++) {
      const c = line.charCodeAt(i);
      if (c === 91) { blockBrackets++; docBrackets++; }
      else if (c === 96) {
        let j = i + 1;
        while (line.charCodeAt(j) === 96) j++;
        runs.push(j - i);
        i = j - 1;
      }
    }
    if (blockBrackets > LIMITS.bracketsInBlock) return problem(blockStart, `more than ${n(LIMITS.bracketsInBlock)} [ in one paragraph, the limit is ${n(LIMITS.bracketsInBlock)}: if this is code or a log, put it in a fenced code block`);
    if (docBrackets > LIMITS.bracketsInDoc) return problem(li, `more than ${n(LIMITS.bracketsInDoc)} [ in the doc outside code fences, the limit is ${n(LIMITS.bracketsInDoc)}`);
    if (runs.length > 64 && !pairPeek(runs, work)) return problem(blockStart, BACKTICKS);
  }
  if (!pair()) return problem(blockStart, BACKTICKS);
  return null;
}

/** Would pairing these runs go over the limit? Asked while a long paragraph is still being read, so the check stops early. */
function pairPeek(runs: number[], spent: number): boolean {
  let work = spent;
  let i = 0;
  while (i < runs.length) {
    let j = i + 1;
    while (j < runs.length && runs[j] !== runs[i]) j++;
    work += j - i - 1;
    if (work > LIMITS.backtickWork) return false;
    i = j < runs.length ? j + 1 : i + 1;
  }
  return true;
}

export class BudgetError extends Error {
  constructor(readonly ms: number) {
    super(`stopped after ${n(ms)} ms: over the time budget`);
  }
}

const SLOT = Symbol.for("budget.work.slot");
const RUN = new vm.Script(`globalThis[Symbol.for("budget.work.slot")]()`);

/**
 * Run synchronous work with a time budget. Work that runs past it is stopped where it stands and BudgetError is
 * thrown; what the work throws itself is passed on. The parser is synchronous, so nothing else can interrupt it.
 */
export function withBudget<T>(work: () => T, ms: number): T {
  const g = globalThis as unknown as Record<symbol, unknown>;
  const outer = g[SLOT];
  g[SLOT] = work;
  try {
    return RUN.runInThisContext({ timeout: Math.max(1, Math.floor(ms)) }) as T;
  } catch (e) {
    if ((e as { code?: string } | null)?.code === "ERR_SCRIPT_EXECUTION_TIMEOUT") throw new BudgetError(ms);
    throw e;
  } finally {
    if (outer === undefined) delete g[SLOT];
    else g[SLOT] = outer;
  }
}
