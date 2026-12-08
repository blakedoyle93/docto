// Replies saved on older reviews (from the in-page AI, removed in wave 2) and the diagram check edits use. No I/O here.

const MAX_SOURCE = 4000;

export interface ReplyRecord {
  /** Registry: any well-formed type is saved, known or not. */
  type: string;
  body: string;
  cites: string[];
  status: "pending" | "flagged" | "approved" | "error";
  /** Diagram only: Mermaid text. */
  source?: string;
  error?: string;
}
export interface Reply {
  outcome: "answered" | "not_covered" | "error";
  records: ReplyRecord[];
  note?: string;
  model: string;
  attempts: number;
  /** Research job stub id, set by the server for not_covered. */
  job?: string;
}
// ---- Diagram check (light Mermaid subset: flowchart and sequenceDiagram) ----

const FLOW_HEAD = /^(flowchart|graph)\s+(TB|TD|BT|RL|LR)\s*$/;
const FLOW_EDGE = /(-->|---|-\.->|-\.-|==>|--[ox]|===)/;
const SEQ_MSG = /(-->>|->>|--x|-x|--\)|-\)|-->|->)\s*[^\s:]+\s*:/;

/** Returns null when valid, else a one-line error with the line number, fit to feed back to the model. */
export function validateDiagram(src: string): string | null {
  if (src.length > MAX_SOURCE) return `diagram is longer than ${MAX_SOURCE} characters`;
  if (src.includes("```")) return "line 1: remove the code fences";
  const lines = src.split("\n");
  let head = -1;
  let kind: "flow" | "seq" | null = null;
  let edges = 0;
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] as string).trim();
    if (!line || line.startsWith("%%")) continue;
    const n = i + 1;
    if (/^click\s/i.test(line) || /javascript:|<\s*script|on\w+\s*=/i.test(line)) return `line ${n}: click lines and scripts are not allowed`;
    if (head < 0) {
      head = i;
      if (FLOW_HEAD.test(line)) kind = "flow";
      else if (/^sequenceDiagram\s*$/.test(line)) kind = "seq";
      else return `line ${n}: start with "flowchart LR", "flowchart TD" or "sequenceDiagram"`;
      continue;
    }
    if ((line.match(/"/g) ?? []).length % 2 !== 0) return `line ${n}: unbalanced quote`;
    for (const [open, close] of [["[", "]"], ["(", ")"], ["{", "}"]] as const) {
      if (line.split(open).length !== line.split(close).length) return `line ${n}: unbalanced ${open}${close}`;
    }
    if (kind === "flow") {
      if (/^subgraph\b/.test(line)) depth++;
      else if (line === "end") {
        depth--;
        if (depth < 0) return `line ${n}: "end" without "subgraph"`;
      } else if (FLOW_EDGE.test(line)) edges++;
    } else if (/^(alt|opt|loop|par)\b/.test(line)) depth++;
    else if (line === "end") {
      depth--;
      if (depth < 0) return `line ${n}: "end" without a block`;
    } else if (SEQ_MSG.test(line)) edges++;
  }
  if (head < 0) return "diagram is empty";
  if (depth !== 0) return "a block is not closed with end";
  if (edges === 0) return kind === "flow" ? "no edges, add at least one A --> B" : "no messages, add at least one A->>B: text";
  return null;
}

/** Status for each record from its citations and the review decision. Error records stay errors. */
export function restatus(records: ReplyRecord[], to: "pending" | "approved"): ReplyRecord[] {
  return records.map((r) =>
    r.status === "error" ? r : { ...r, status: to === "approved" ? "approved" : r.cites.length ? "pending" : "flagged" },
  );
}
