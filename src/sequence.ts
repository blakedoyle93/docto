// Sequence parser: `participants A, B` then `A->>B: label`, `B-->>A: label`, `Note over A,B: text`, `link A record-id`.
// Pure: source text in, typed model or line-numbered errors out. Drawing lives in sequence-view.ts.
import { sourceProblem } from "./source-limits.js";

export interface SeqMessage { kind: "msg"; from: string; to: string; label: string; dashed: boolean; line: number }
export interface SeqNote { kind: "note"; over: string[]; text: string; line: number }
export type SeqStep = SeqMessage | SeqNote;
export interface Sequence {
  participants: string[];
  steps: SeqStep[];
  /** participant id -> record id */
  links: Record<string, string>;
  /** participant id -> the name shown, when it differs from the id (a diagram's `participant S as Ask service`). */
  labels?: Record<string, string>;
}
export interface SeqError { line: number; message: string }
export type SeqResult = { ok: true; seq: Sequence } | { ok: false; errors: SeqError[] };

export const MAX_PARTICIPANTS = 8;
export const MAX_MESSAGES = 40;
export const MAX_NOTES = 40;
export const MAX_SEQ_LABEL = 80;
const MAX_NAME = 20;
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]");

// A hyphen belongs to a name unless it starts an arrow, so API-->>Client and api-gw both work.
const NAME_SRC = "[A-Za-z_](?:\\w|-(?![-.>]))*";
const MSG = new RegExp(`^(${NAME_SRC})\\s*(-->>|->>)\\s*(${NAME_SRC})\\s*:(.*)$`);
const NAME = new RegExp(`^${NAME_SRC}$`);

export function parseSequence(src: string): SeqResult {
  const errors: SeqError[] = [];
  const err = (line: number, message: string) => {
    errors.push({ line, message });
  };
  const parts: string[] = [];
  const steps: SeqStep[] = [];
  const links: Record<string, string> = {};
  let declared = false;
  const tooBig = sourceProblem(src);
  if (tooBig) return { ok: false, errors: [tooBig] };

  const text = (line: number, what: string, v: string): string | null => {
    const t = v.trim();
    if (!t) { err(line, `${what} is empty`); return null; }
    if (t.length > MAX_SEQ_LABEL) { err(line, `${what} is longer than ${MAX_SEQ_LABEL} characters`); return null; }
    // Any visible character is text here: ->, <, >, &, quotes. It is drawn as text (escaped), never read as markup.
    if (CONTROL.test(t)) { err(line, `${what} must not hold control or direction characters`); return null; }
    return t;
  };

  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const line = (lines[i] as string).trim();
    if (!line || line.startsWith("%%")) continue;
    if (!declared) {
      const h = /^participants\s+(.+)$/.exec(line);
      if (!h) {
        err(n, `start with "participants A, B, C"`);
        return { ok: false, errors };
      }
      declared = true;
      for (const raw of (h[1] as string).split(",")) {
        const p = raw.trim();
        if (!NAME.test(p)) err(n, `participant "${p}" must be letters, digits, _ or - and start with a letter`);
        else if (p.length > MAX_NAME) err(n, `participant "${p}" is longer than ${MAX_NAME} characters`);
        else if (parts.includes(p)) err(n, `participant "${p}" is listed twice`);
        else parts.push(p);
      }
      if (parts.length > MAX_PARTICIPANTS) err(n, `${parts.length} participants, the limit is ${MAX_PARTICIPANTS}`);
      if (parts.length < 2 && !errors.length) err(n, "list at least two participants");
      continue;
    }
    if (/^participants\s+[A-Za-z_]/.test(line) && !MSG.test(line)) { err(n, `"participants" can only appear once, on the first line`); continue; }
    const lk = /^link\s+(\S+)\s+(\S+)$/.exec(line);
    if (lk) {
      if (!parts.includes(lk[1] as string)) err(n, `link: no participant "${lk[1]}"`);
      else links[lk[1] as string] = lk[2] as string;
      continue;
    }
    const nt = /^Note\s+over\s+([^:\s][^:]*):(.*)$/.exec(line);
    if (nt) {
      const over = (nt[1] as string).split(",").map((s) => s.trim());
      const unknown = over.find((p) => !parts.includes(p));
      if (unknown !== undefined) { err(n, `note: no participant "${unknown}"`); continue; }
      if (over.length > 2) { err(n, "note: over one participant or two (Note over A,B)"); continue; }
      const t = text(n, "note text", nt[2] as string);
      if (t !== null) steps.push({ kind: "note", over: [...new Set(over)], text: t, line: n });
      continue;
    }
    const m = MSG.exec(line);
    if (!m) {
      if (/->|--/.test(line)) err(n, `unsupported message, use "A->>B: label" or "B-->>A: label"`);
      else err(n, `unexpected "${line.slice(0, 24)}", expected a message, Note over, or link`);
      continue;
    }
    const from = m[1] as string;
    const to = m[3] as string;
    const missing = [from, to].find((p) => !parts.includes(p));
    if (missing !== undefined) { err(n, `message: no participant "${missing}"`); continue; }
    const label = text(n, "label", m[4] as string);
    if (label !== null) steps.push({ kind: "msg", from, to, label, dashed: m[2] === "-->>", line: n });
  }

  if (!declared) return { ok: false, errors: [{ line: 1, message: `empty, start with "participants A, B, C"` }] };
  const msgs = steps.filter((s) => s.kind === "msg").length;
  if (msgs > MAX_MESSAGES) err(1, `${msgs} messages, the limit is ${MAX_MESSAGES}`);
  if (steps.length - msgs > MAX_NOTES) err(1, `${steps.length - msgs} notes, the limit is ${MAX_NOTES}`);
  if (msgs === 0 && !errors.length) err(1, "no messages, add at least one A->>B: label");
  if (errors.length) return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  return { ok: true, seq: { participants: parts, steps, links } };
}
