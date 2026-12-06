// Timeline parser: rows of `YYYY-MM-DD | label | optional text` (also YYYY-MM and YYYY), sorted by date.
// Pure: source text in, typed rows or line-numbered errors out. Drawing lives in timeline-view.ts.
import { sourceProblem } from "./source-limits.js";

export interface TimelineRow {
  /** As written: YYYY, YYYY-MM or YYYY-MM-DD. */
  date: string;
  label: string;
  text?: string;
  line: number;
}
export interface Timeline { rows: TimelineRow[] }
export interface TimelineError { line: number; message: string }
export type TimelineResult = { ok: true; timeline: Timeline } | { ok: false; errors: TimelineError[] };

export const MAX_TIMELINE_ROWS = 30;
export const MAX_TIMELINE_LABEL = 80;
export const MAX_TIMELINE_TEXT = 300;

const DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

/** Sort key: a bare year sorts before its months, a month before its days. */
const key = (d: string) => {
  const m = DATE.exec(d) as RegExpExecArray;
  return `${m[1]}-${m[2] ?? "00"}-${m[3] ?? "00"}`;
};

function dateError(d: string): string | null {
  const m = DATE.exec(d);
  if (!m) return `"${d.slice(0, 20)}" is not a date, use YYYY-MM-DD, YYYY-MM or YYYY`;
  const y = +(m[1] as string);
  if (y < 1000) return `year ${m[1]} is out of range`;
  if (m[2] !== undefined) {
    const mo = +m[2];
    if (mo < 1 || mo > 12) return `month ${m[2]} is not 01 to 12`;
    if (m[3] !== undefined) {
      const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      if (+m[3] < 1 || +m[3] > dim) return `day ${m[3]} is not a day of ${m[1]}-${m[2]}`;
    }
  }
  return null;
}

export function parseTimeline(src: string): TimelineResult {
  const errors: TimelineError[] = [];
  const rows: TimelineRow[] = [];
  const tooBig = sourceProblem(src);
  if (tooBig) return { ok: false, errors: [tooBig] };
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const line = (lines[i] as string).trim();
    if (!line || line.startsWith("%%")) continue;
    const parts = line.split("|").map((s) => s.trim());
    const date = parts[0] as string;
    const bad = dateError(date);
    if (bad) { errors.push({ line: n, message: bad }); continue; }
    const label = parts[1] ?? "";
    const text = parts.slice(2).join(" | ").trim();
    if (!label) { errors.push({ line: n, message: `needs a label: "${date} | label | optional text"` }); continue; }
    if (label.length > MAX_TIMELINE_LABEL) { errors.push({ line: n, message: `label is longer than ${MAX_TIMELINE_LABEL} characters` }); continue; }
    if (text.length > MAX_TIMELINE_TEXT) { errors.push({ line: n, message: `text is longer than ${MAX_TIMELINE_TEXT} characters` }); continue; }
    if (/[<>]/.test(label + text)) { errors.push({ line: n, message: "html is not allowed" }); continue; }
    rows.push({ date, label, ...(text ? { text } : {}), line: n });
  }
  if (rows.length > MAX_TIMELINE_ROWS) errors.push({ line: 1, message: `${rows.length} rows, the limit is ${MAX_TIMELINE_ROWS}` });
  if (rows.length === 0 && !errors.length) errors.push({ line: 1, message: `no rows, add at least one "2026-01-15 | label"` });
  if (errors.length) return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  // Array.prototype.sort is stable, so rows on the same date keep the order they were written in.
  rows.sort((a, b) => (key(a.date) < key(b.date) ? -1 : key(a.date) > key(b.date) ? 1 : 0));
  return { ok: true, timeline: { rows } };
}
