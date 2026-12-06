// Records a customer-problem doc starts from: problem, impact, options, figure. Pure validators, no DOM, no file access.
import { PROBLEM_SOURCES, type ProblemData } from "./records.js";
import { badName, isDate, sourceUrl } from "./decisions.js";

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
