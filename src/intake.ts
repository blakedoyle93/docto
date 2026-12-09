// Records a customer-problem doc starts from: problem, impact, options, figure. Pure validators, no DOM, no file access.
import { PROBLEM_SOURCES, type FigureData, type ImpactData, type OptionsData, type ProblemData } from "./records.js";
import { badName, isDate, sourceUrl } from "./decisions.js";
import { safeUrl } from "./url-policy.js";

/** An error in a record. `at` is the 0-based line inside the body, or null for the opening line (attributes). */
export interface IntakeError { at: number | null; message: string }

const oneOf = <T extends string>(list: readonly T[], v: string | undefined): v is T => v !== undefined && (list as readonly string[]).includes(v);

export const PROBLEM_QUOTE_MAX = 1200;
export const PROBLEM_QUESTIONS_MAX = 12;
export const QUESTION_MAX = 200;

/** `- [ ] text` or `- [x] text`: a follow-up question. Anything else in the body is the customer's words. */
const QUESTION = /^\s{0,3}[-*] \[([ xX])\] ?(.*)$/;

/** The body of a problem: the quote (every line that is not a question) and the questions with their line index. */
export function splitProblem(body: string): { quote: string; questions: { text: string; done: boolean; at: number }[] } {
  const quote: string[] = [];
  const questions: { text: string; done: boolean; at: number }[] = [];
  body.replace(/\r\n/g, "\n").split("\n").forEach((line, at) => {
    const m = QUESTION.exec(line);
    if (m) questions.push({ text: (m[2] as string).trim(), done: m[1] !== " ", at });
    else quote.push(line);
  });
  return { quote: quote.join("\n").replace(/\n{3,}/g, "\n\n").trim(), questions };
}

export function parseProblem(attrs: Record<string, string>, body: string): { data?: ProblemData; errors: IntakeError[] } {
  const errors: IntakeError[] = [];
  const bad = (message: string, at: number | null = null) => errors.push({ at, message });
  if (attrs.source === undefined) bad(`problem needs source=${PROBLEM_SOURCES.join("|")}`);
  else if (!oneOf(PROBLEM_SOURCES, attrs.source)) bad(`invalid source "${attrs.source}" (use ${PROBLEM_SOURCES.join(", ")})`);
  let url: string | undefined;
  if (attrs.url !== undefined) {
    const u = sourceUrl(attrs.url);
    if ("error" in u) bad(`url ${u.error}`);
    else url = u.href;
  }
  if (attrs.from !== undefined) {
    const b = badName(attrs.from);
    if (b) bad(`from ${b}`);
  }
  if (attrs.date !== undefined && !isDate(attrs.date)) bad(`date "${attrs.date}" is not a real date written YYYY-MM-DD`);
  const { quote, questions } = splitProblem(body);
  if (!quote) bad("problem needs the customer's words as text");
  else if (quote.length > PROBLEM_QUOTE_MAX) bad(`the quote is ${quote.length} characters, the limit is ${PROBLEM_QUOTE_MAX}`);
  if (questions.length > PROBLEM_QUESTIONS_MAX) bad(`${questions.length} follow-up questions, the limit is ${PROBLEM_QUESTIONS_MAX}`);
  for (const q of questions) {
    if (!q.text) bad("a follow-up question is empty", q.at);
    else if (q.text.length > QUESTION_MAX) bad(`a follow-up question is over ${QUESTION_MAX} characters`, q.at);
  }
  if (errors.length || !oneOf(PROBLEM_SOURCES, attrs.source)) return { errors };
  return {
    data: {
      source: attrs.source,
      ...(url ? { url } : {}),
      ...(attrs.from !== undefined ? { from: attrs.from } : {}),
      ...(attrs.date !== undefined ? { date: attrs.date } : {}),
      quote,
      questions: questions.map((q) => ({ text: q.text, done: q.done })),
    },
    errors,
  };
}

// Control characters and the invisible direction marks that can reorder what a reader sees.
const HIDDEN_CHARS = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]");

/** Free text held in an attribute: not empty, bounded, nothing invisible. Returns an error message or null. */
export function badText(s: string, max: number): string | null {
  if (!s.trim()) return "is empty";
  if (s.length > max) return `is over ${max} characters`;
  if (HIDDEN_CHARS.test(s)) return "must not hold control or direction characters";
  return null;
}

const WHOLE = /^\d{1,15}$/;
export const IMPACT_NOTE_MAX = 280;

export function parseImpact(attrs: Record<string, string>, body: string): { data?: ImpactData; errors: IntakeError[] } {
  const errors: IntakeError[] = [];
  const bad = (message: string) => errors.push({ at: null, message });
  const text = (key: "who" | "unit" | "source", max: number, need?: string): string | undefined => {
    const v = attrs[key];
    if (v === undefined) {
      if (need) bad(`impact needs ${key}="..." (${need})`);
      return undefined;
    }
    const b = badText(v, max);
    if (b) bad(`${key} ${b}`);
    return v;
  };
  const who = text("who", 80, "who is affected");
  let count: number | undefined;
  if (attrs.count === undefined) bad("impact needs count=N");
  else if (!WHOLE.test(attrs.count)) bad(`count "${attrs.count}" is not a whole number (0 or more, digits only)`);
  else count = Number(attrs.count);
  let of: number | undefined;
  if (attrs.of !== undefined) {
    if (!WHOLE.test(attrs.of) || Number(attrs.of) === 0) bad(`of "${attrs.of}" must be a whole number above 0`);
    else of = Number(attrs.of);
  }
  const unit = text("unit", 40, "what is counted");
  const source = text("source", 200);
  let confidence: number | undefined;
  if (attrs.confidence !== undefined) {
    if (!/^[1-5]$/.test(attrs.confidence)) bad(`confidence "${attrs.confidence}" must be a whole number from 1 to 5`);
    else confidence = Number(attrs.confidence);
  }
  if (count !== undefined && of !== undefined && count > of) bad(`count ${count} is more than of ${of}`);
  if (body.length > IMPACT_NOTE_MAX) bad(`the note is ${body.length} characters, the limit is ${IMPACT_NOTE_MAX}`);
  if (errors.length || who === undefined || unit === undefined || count === undefined) return { errors };
  return { data: { who, count, ...(of !== undefined ? { of } : {}), unit, ...(source !== undefined ? { source } : {}), ...(confidence !== undefined ? { confidence } : {}) }, errors };
}

export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 4;
export const CRITERIA_MAX = 6;
export const OPTION_CELL_MAX = 120;
const OPTION_KEY = /^[A-Za-z0-9]{1,8}$/;
const DECISION_CELL = /^decision=([A-Za-z][\w-]*)$/;
const cells = (line: string) => line.split("|").map((c) => c.trim());

/**
 * The body of an options record: `criteria: a | b | c`, then one row per option, `KEY | Title | value | value | value`,
 * with an optional last cell `decision=<id>`. Row lines in the result are 0-based body lines until the caller rebases them.
 */
export function parseOptions(attrs: Record<string, string>, body: string): { data?: OptionsData; errors: IntakeError[] } {
  const errors: IntakeError[] = [];
  const bad = (message: string, at: number | null = null) => errors.push({ at, message });
  const lines = body.replace(/\r\n/g, "\n").split("\n").map((text, at) => ({ text: text.trim(), at })).filter((l) => l.text);
  const head = lines[0];
  const m = head ? /^criteria\s*:(.*)$/i.exec(head.text) : null;
  if (!head || !m) {
    bad("the first line must be criteria: name | name | ...", head?.at ?? null);
    return { errors };
  }
  const criteria = cells(m[1] as string).filter((c, i, all) => c || all.length > 1);
  let criteriaOk = true;
  const badCriteria = (msg: string) => { criteriaOk = false; bad(msg, head.at); };
  if (criteria.length === 0 || criteria.every((c) => !c)) badCriteria("the criteria line names nothing");
  else if (criteria.length > CRITERIA_MAX) badCriteria(`${criteria.length} criteria, the limit is ${CRITERIA_MAX}`);
  else {
    const seen = new Set<string>();
    for (const c of criteria) {
      const b = c ? badText(c, 30) : "is empty";
      if (b) badCriteria(`a criterion ${b}`);
      else if (seen.has(c.toLowerCase())) badCriteria(`criteria "${c}" is named twice`);
      seen.add(c.toLowerCase());
    }
  }
  const rows: OptionsData["rows"] = [];
  const keys = new Set<string>();
  for (const l of lines.slice(1)) {
    const parts = cells(l.text);
    const key = parts[0] as string;
    if (!OPTION_KEY.test(key)) { bad(`row key "${key.slice(0, 20)}" must be 1 to 8 letters or digits`, l.at); continue; }
    if (keys.has(key)) { bad(`row key "${key}" is used twice`, l.at); continue; }
    keys.add(key);
    let decision: string | undefined;
    const last = parts.length > 2 ? DECISION_CELL.exec(parts[parts.length - 1] as string) : null;
    if (last) { decision = last[1] as string; parts.pop(); }
    const title = parts[1] ?? "";
    const values = parts.slice(2);
    if (!title) { bad(`row ${key} has no title`, l.at); continue; }
    if ([title, ...values].some((c) => c.length > OPTION_CELL_MAX)) { bad(`row ${key}: a cell is over ${OPTION_CELL_MAX} characters`, l.at); continue; }
    if ([title, ...values].some((c) => HIDDEN_CHARS.test(c))) { bad(`row ${key}: a cell must not hold control or direction characters`, l.at); continue; }
    if (criteriaOk && values.length !== criteria.length) {
      bad(`row ${key} has ${values.length} value${values.length === 1 ? "" : "s"}, the criteria line names ${criteria.length} (${criteria.join(", ")})`, l.at);
      continue;
    }
    rows.push({ key, title, values, ...(decision ? { decision } : {}), line: l.at });
  }
  const nRows = lines.length - 1;
  if (nRows < OPTIONS_MIN || nRows > OPTIONS_MAX) bad(`options needs ${OPTIONS_MIN} to ${OPTIONS_MAX} rows, found ${nRows}`);
  if (attrs.chosen !== undefined && !errors.length && !rows.some((r) => r.key === attrs.chosen)) bad(`chosen="${attrs.chosen}" is not a row key (${rows.map((r) => r.key).join(", ")})`);
  if (errors.length) return { errors };
  return { data: { criteria, rows, ...(attrs.chosen !== undefined ? { chosen: attrs.chosen } : {}) }, errors };
}

export const HOTSPOTS_MAX = 12;
/** Figures per doc. Each is embedded in the page, so the count is bounded. */
export const FIGURES_MAX = 12;
export const HOTSPOT_LABEL_MAX = 120;
export const FIGURE_ALT_MAX = 300;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

/** Why a figure's src is not a plain relative path to a raster file, or null. Says nothing about the disk. */
export function figureSrcError(src: string): string | null {
  if (!src) return "is empty";
  if (src.length > 200) return "is over 200 characters";
  if (src.includes("\\")) return "must use / only (no backslashes)";
  if (src.startsWith("/") || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(src)) return "must be a relative path next to the doc (no leading /, no drive letter, no URL)";
  const parts = src.split("/");
  if (parts.some((p) => p === "")) return "has an empty path segment";
  if (parts.some((p) => p === ".." || p === ".")) return "must not use .. or . segments";
  if (parts.some((p) => !/^[A-Za-z0-9._-]+$/.test(p))) return "may only hold letters, digits, dot, dash and underscore in each segment";
  if (/\.svgz?$/i.test(src)) return "svg is not allowed, use png, jpg, webp or gif";
  if (!/\.(png|jpe?g|webp|gif)$/i.test(src)) return "must end in .png, .jpg, .jpeg, .webp or .gif";
  return null;
}

/** A figure: `src`, `alt`, and body rows `x,y,label` for the hotspots. The file itself is checked where it is read. */
export function parseFigure(attrs: Record<string, string>, body: string): { data?: FigureData; errors: IntakeError[] } {
  const errors: IntakeError[] = [];
  const bad = (message: string, at: number | null = null) => errors.push({ at, message });
  if (attrs.src === undefined) bad('figure needs src="..." (an image file next to the doc)');
  else {
    const e = figureSrcError(attrs.src);
    if (e) bad(`src ${e}`);
  }
  if (attrs.alt !== undefined) {
    const b = badText(attrs.alt, FIGURE_ALT_MAX);
    if (b) bad(`alt ${b}`);
  }
  if (attrs.caption !== undefined) {
    const b = badText(attrs.caption, 200);
    if (b) bad(`caption ${b}`);
  }
  // A dated still: the day it was captured and where the design lives. Both optional; an empty value takes it off.
  let captured: string | undefined;
  if (attrs.captured !== undefined && attrs.captured !== "") {
    if (!isDate(attrs.captured)) bad(`captured "${attrs.captured.slice(0, 20)}" is not a real date written YYYY-MM-DD`);
    else captured = attrs.captured;
  }
  let url: string | undefined;
  if (attrs.url !== undefined && attrs.url !== "") {
    const u = sourceUrl(attrs.url);
    if ("error" in u) bad(`url ${u.error}`);
    else if (safeUrl(u.href) === null) bad("url is not a link the page may write");
    else url = u.href;
  }
  const hotspots: FigureData["hotspots"] = [];
  const rows = body.replace(/\r\n/g, "\n").split("\n").map((text, at) => ({ text: text.trim(), at })).filter((l) => l.text);
  if (rows.length > HOTSPOTS_MAX) bad(`${rows.length} hotspots, the limit is ${HOTSPOTS_MAX}`);
  else {
    for (const l of rows) {
      const m = /^([^,]*),([^,]*),(.*)$/.exec(l.text);
      const label = m ? (m[3] as string).trim() : "";
      if (!m || !label) { bad("a hotspot is x,y,label (for example 40,25,Pay button)", l.at); continue; }
      const [xs, ys] = [(m[1] as string).trim(), (m[2] as string).trim()];
      if (!PERCENT.test(xs) || !PERCENT.test(ys) || Number(xs) > 100 || Number(ys) > 100) { bad("hotspot x and y must be numbers from 0 to 100", l.at); continue; }
      if (label.length > HOTSPOT_LABEL_MAX) { bad(`a hotspot label is over ${HOTSPOT_LABEL_MAX} characters`, l.at); continue; }
      if (HIDDEN_CHARS.test(label)) { bad("a hotspot label must not hold control or direction characters", l.at); continue; }
      hotspots.push({ x: Number(xs), y: Number(ys), label });
    }
  }
  if (errors.length || attrs.src === undefined) return { errors };
  return { data: { src: attrs.src, ...(attrs.alt !== undefined ? { alt: attrs.alt } : {}), hotspots, ...(captured !== undefined ? { captured } : {}), ...(url !== undefined ? { url } : {}) }, errors };
}
