// Diagram records, drawn at build time. A diagram's source is Mermaid text. The page never loads Mermaid (it is
// 3.5 MB minified and came from a CDN): a flowchart is read by the flow parser and a sequenceDiagram is turned into
// a sequence, and both are drawn as the static SVG that flow and sequence records use. A source neither can read is
// shown as source, with a note, and `check` warns. Pure: text in, model out.
import { parseFlow, type Flow } from "./flow.js";
import { sourceProblem } from "./source-limits.js";
import { MAX_MESSAGES, MAX_NOTES, MAX_PARTICIPANTS, type SeqStep, type Sequence } from "./sequence.js";

export type DrawnDiagram = { kind: "flow"; flow: Flow } | { kind: "sequence"; seq: Sequence } | { kind: "source"; why: string };

/** A participant id: starts with a letter or _, then letters, digits, _, . or -. Anchored, one class: no backtracking. */
const SEQ_NAME = /^[A-Za-z_][\w.-]*$/;
const SEQ_NAME_AT = /[A-Za-z_][\w.-]*/y;
/** Longest first, so --x is not read as - then -x. */
const ARROWS = ["-->>", "->>", "--x", "--)", "-->", "-x", "-)", "->"] as const;
const SEQ_NOTE = /^Note\s+(?:over|right of|left of)\s+([^:\s][^:]*):(.*)$/i;
const SEQ_BLOCK = /^(alt|else|opt|loop|par|and|critical|option|break|rect|box|end)\b/;
const SEQ_SKIP = /^(autonumber|activate\s|deactivate\s|title\b|accTitle\b|accDescr\b)/;
const LABEL_MAX = 40;

/**
 * "A->>B: text" read left to right. A name may hold a hyphen (api-gw, my-xylophone), so the arrow is the first place
 * in or just after the leading name where an arrow is written AND what follows it is a name and a colon. Each place is
 * tried once; a line is at most 500 characters (source-limits.ts), so this is bounded.
 */
function readMessage(line: string): { from: string; arrow: string; to: string; text: string } | null {
  SEQ_NAME_AT.lastIndex = 0;
  const lead = SEQ_NAME_AT.exec(line);
  if (!lead) return null;
  const nameEnd = lead[0].length;
  let afterSpace = nameEnd;
  while (line[afterSpace] === " " || line[afterSpace] === "\t") afterSpace++;
  const colon = line.indexOf(":", nameEnd);
  if (colon < 0) return null;
  const tryAt = (i: number, from: string) => {
    const arrow = ARROWS.find((a) => line.startsWith(a, i));
    if (!arrow) return null;
    let j = i + arrow.length;
    while (line[j] === " " || line[j] === "\t") j++;
    if (line[j] === "+" || line[j] === "-") j++;
    const to = line.slice(j, colon).trim();
    return j <= colon && SEQ_NAME.test(to) ? { from, arrow, to, text: line.slice(colon + 1).trim() } : null;
  };
  for (let i = line.indexOf("-", 1); i >= 0 && i < nameEnd; i = line.indexOf("-", i + 1)) {
    const hit = tryAt(i, line.slice(0, i));
    if (hit) return hit;
  }
  return line[afterSpace] === "-" ? tryAt(afterSpace, lead[0]) : null;
}

/** "participant S as Ask service" / "actor U": the id, and the alias when there is one. */
function readParticipant(line: string): { id: string; alias?: string } | null {
  const words = line.split(/\s+/);
  if (words[0] !== "participant" && words[0] !== "actor") return null;
  const id = words[1] ?? "";
  if (!SEQ_NAME.test(id)) return null;
  if (words.length === 2) return { id };
  if (words[2] !== "as" || words.length < 4) return null;
  return { id, alias: words.slice(3).join(" ") };
}

function drawSequence(lines: string[]): DrawnDiagram {
  const parts: string[] = [];
  const labels: Record<string, string> = {};
  const steps: SeqStep[] = [];
  const no = (why: string): DrawnDiagram => ({ kind: "source", why });
  const see = (p: string) => { if (!parts.includes(p)) parts.push(p); };
  let head = false;
  for (let i = 0; i < lines.length; i++) {
    let line = (lines[i] as string).trim();
    if (line.endsWith(";")) line = line.slice(0, -1);
    const n = i + 1;
    if (!line || line.startsWith("%%")) continue;
    if (!head) { head = true; continue; }
    if (SEQ_SKIP.test(line)) continue;
    const block = SEQ_BLOCK.exec(line);
    if (block) return no(`line ${n}: "${block[1]}" blocks are not drawn`);
    const part = readParticipant(line);
    if (part) {
      see(part.id);
      if (part.alias && part.alias !== part.id) labels[part.id] = part.alias.slice(0, LABEL_MAX);
      continue;
    }
    const note = SEQ_NOTE.exec(line);
    if (note) {
      const over = (note[1] as string).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 2);
      if (!over.length || !(note[2] as string).trim()) return no(`line ${n}: a note needs a participant and text`);
      over.forEach(see);
      steps.push({ kind: "note", over: [...new Set(over)], text: (note[2] as string).trim(), line: n });
      continue;
    }
    const msg = readMessage(line);
    if (!msg) return no(`line ${n}: "${line.slice(0, 30)}" is not a message, a note or a participant`);
    const { from, arrow, to, text } = msg;
    if (!text) return no(`line ${n}: the message has no text`);
    see(from);
    see(to);
    // The sequence drawing has no loop-back arrow: what a participant does on its own is a note on its lane.
    if (from === to) steps.push({ kind: "note", over: [from], text, line: n });
    else steps.push({ kind: "msg", from, to, label: text, dashed: arrow.startsWith("--"), line: n });
    // More than the drawing takes: stop reading here, not at the end of the source.
    if (steps.length > MAX_MESSAGES + MAX_NOTES) break;
  }
  const msgs = steps.filter((s) => s.kind === "msg").length;
  if (msgs === 0) return no("no messages between two participants");
  if (parts.length > MAX_PARTICIPANTS) return no(`${parts.length} participants, the drawing takes ${MAX_PARTICIPANTS}`);
  if (msgs > MAX_MESSAGES || steps.length - msgs > MAX_NOTES) return no(`more than ${MAX_MESSAGES} messages or ${MAX_NOTES} notes`);
  return { kind: "sequence", seq: { participants: parts, steps, links: {}, ...(Object.keys(labels).length ? { labels } : {}) } };
}

/** What to draw for a diagram record's Mermaid source. */
export function drawDiagram(src: string): DrawnDiagram {
  const tooBig = sourceProblem(src);
  if (tooBig) return { kind: "source", why: `line ${tooBig.line}: ${tooBig.message}` };
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const first = lines.map((l) => l.trim()).find((l) => l && !l.startsWith("%%")) ?? "";
  if (!first) return { kind: "source", why: "the source is empty" };
  if (/^(flowchart|graph)\b/.test(first)) {
    // Mermaid allows a ; at the end of a line.
    const res = parseFlow(lines.map((l) => { const t = l.trimEnd(); return t.endsWith(";") ? t.slice(0, -1) : t; }).join("\n"));
    if (!res.ok) return { kind: "source", why: `line ${res.errors[0]?.line}: ${res.errors[0]?.message}` };
    // "link NODE id" is flow syntax, not Mermaid: a diagram's boxes open nothing.
    return { kind: "flow", flow: { ...res.flow, links: {} } };
  }
  if (/^sequenceDiagram\b/.test(first)) return drawSequence(lines);
  return { kind: "source", why: `${first.split(/\s/)[0]?.slice(0, 30)} is not a flowchart or a sequenceDiagram` };
}
