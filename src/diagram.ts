// Diagram records, drawn at build time. A diagram's source is Mermaid text. The page never loads Mermaid (it is
// 3.5 MB minified and came from a CDN): a flowchart is read by the flow parser and a sequenceDiagram is turned into
// a sequence, and both are drawn as the static SVG that flow and sequence records use. A source neither can read is
// shown as source, with a note, and `check` warns. Pure: text in, model out.
import { parseFlow, type Flow } from "./flow.js";
import { MAX_MESSAGES, MAX_NOTES, MAX_PARTICIPANTS, type SeqStep, type Sequence } from "./sequence.js";

export type DrawnDiagram = { kind: "flow"; flow: Flow } | { kind: "sequence"; seq: Sequence } | { kind: "source"; why: string };

const SEQ_ID = "[A-Za-z_][\\w.-]*?";
const SEQ_MSG = new RegExp(`^(${SEQ_ID})\\s*(-->>|->>|-->|->|--x|-x|--\\)|-\\))\\s*[+-]?\\s*(${SEQ_ID})\\s*:\\s*(.*)$`);
const SEQ_PART = new RegExp(`^(?:participant|actor)\\s+(${SEQ_ID})(?:\\s+as\\s+(.+))?$`);
const SEQ_NOTE = /^Note\s+(?:over|right of|left of)\s+([^:]+):\s*(.*)$/i;
const SEQ_BLOCK = /^(alt|else|opt|loop|par|and|critical|option|break|rect|box|end)\b/;
const SEQ_SKIP = /^(autonumber|activate\s|deactivate\s|title\b|accTitle\b|accDescr\b)/;
const LABEL_MAX = 40;

function drawSequence(lines: string[]): DrawnDiagram {
  const parts: string[] = [];
  const labels: Record<string, string> = {};
  const steps: SeqStep[] = [];
  const no = (why: string): DrawnDiagram => ({ kind: "source", why });
  const see = (p: string) => { if (!parts.includes(p)) parts.push(p); };
  let head = false;
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] as string).trim().replace(/;$/, "");
    const n = i + 1;
    if (!line || line.startsWith("%%")) continue;
    if (!head) { head = true; continue; }
    if (SEQ_SKIP.test(line)) continue;
    const block = SEQ_BLOCK.exec(line);
    if (block) return no(`line ${n}: "${block[1]}" blocks are not drawn`);
    const part = SEQ_PART.exec(line);
    if (part) {
      see(part[1] as string);
      const alias = part[2]?.trim();
      if (alias && alias !== part[1]) labels[part[1] as string] = alias.slice(0, LABEL_MAX);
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
    const msg = SEQ_MSG.exec(line);
    if (!msg) return no(`line ${n}: "${line.slice(0, 30)}" is not a message, a note or a participant`);
    const [from, arrow, to, text] = [msg[1] as string, msg[2] as string, msg[3] as string, (msg[4] as string).trim()];
    if (!text) return no(`line ${n}: the message has no text`);
    see(from);
    see(to);
    // The sequence drawing has no loop-back arrow: what a participant does on its own is a note on its lane.
    if (from === to) steps.push({ kind: "note", over: [from], text, line: n });
    else steps.push({ kind: "msg", from, to, label: text, dashed: arrow.startsWith("--"), line: n });
  }
  const msgs = steps.filter((s) => s.kind === "msg").length;
  if (msgs === 0) return no("no messages between two participants");
  if (parts.length > MAX_PARTICIPANTS) return no(`${parts.length} participants, the drawing takes ${MAX_PARTICIPANTS}`);
  if (msgs > MAX_MESSAGES || steps.length - msgs > MAX_NOTES) return no(`more than ${MAX_MESSAGES} messages or ${MAX_NOTES} notes`);
  return { kind: "sequence", seq: { participants: parts, steps, links: {}, ...(Object.keys(labels).length ? { labels } : {}) } };
}

/** What to draw for a diagram record's Mermaid source. */
export function drawDiagram(src: string): DrawnDiagram {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const first = lines.map((l) => l.trim()).find((l) => l && !l.startsWith("%%")) ?? "";
  if (!first) return { kind: "source", why: "the source is empty" };
  if (/^(flowchart|graph)\b/.test(first)) {
    // Mermaid allows a ; at the end of a line.
    const res = parseFlow(lines.map((l) => l.replace(/;\s*$/, "")).join("\n"));
    if (!res.ok) return { kind: "source", why: `line ${res.errors[0]?.line}: ${res.errors[0]?.message}` };
    // "link NODE id" is flow syntax, not Mermaid: a diagram's boxes open nothing.
    return { kind: "flow", flow: { ...res.flow, links: {} } };
  }
  if (/^sequenceDiagram\b/.test(first)) return drawSequence(lines);
  return { kind: "source", why: `${first.split(/\s/)[0]?.slice(0, 30)} is not a flowchart or a sequenceDiagram` };
}
