// Answer service core: context building, reply parsing, diagram checks, retry, cost. No I/O here.
// Model access is the Answerer interface, so tests inject a stub and no test calls the network.
import type { Doc, DocRecord } from "./records.js";

export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const TYPE_SHAPE = /^[a-z][a-z0-9-]{0,39}$/;
const MAX_RECORDS = 6;
const MAX_BODY = 4000;
const MAX_SOURCE = 4000;

export interface Usage {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}
export interface Turn {
  role: "user" | "assistant";
  content: string;
}
export interface AnswerInput {
  /** Fixed instructions. */
  system: string;
  /** The doc as text. Sent as the cached prefix. */
  doc: string;
  messages: Turn[];
  model: string;
}
export interface AnswerOutput {
  text: string;
  usage: Usage;
  model: string;
}
export interface Answerer {
  answer(input: AnswerInput): Promise<AnswerOutput>;
}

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
export interface AskInput {
  kind: string;
  lens: string;
  text: string;
  anchor: { recordId: string; quote: string };
}

// ---- Context ----

/** Records the asker may be shown to the model: everything not hidden. Lens is emphasis, not permission. */
export function permittedRecords(doc: Doc): DocRecord[] {
  return doc.records.filter((r) => r.visibility !== "hidden");
}

export function buildDocContext(doc: Doc): string {
  const sections = new Map(doc.sections.map((s) => [s.id, s.title]));
  const out = [`# ${doc.title}`];
  for (const r of permittedRecords(doc)) {
    const attrs = [`type=${r.type}`, `section=${sections.get(r.section) ?? r.section}`];
    if (r.for) attrs.push(`for=${r.for}`);
    if (r.lens) attrs.push(`lens=${r.lens}`);
    out.push(`\n[[${r.id}]] ${attrs.join(" ")}${r.label ? ` label="${r.label}"` : ""}`);
    out.push(r.body.trim());
    if (r.mermaid) out.push(`diagram source:\n${r.mermaid.trim()}`);
    if (r.flowSource) out.push(`flow source:\n${r.flowSource.trim()}`);
    if (r.timelineSource) out.push(`timeline source:\n${r.timelineSource.trim()}`);
    if (r.schemaSource) out.push(`schema source:\n${r.schemaSource.trim()}`);
    if (r.sequenceSource) out.push(`sequence source:\n${r.sequenceSource.trim()}`);
  }
  return out.join("\n");
}

const KIND_PROMPTS: Record<string, string> = {
  clarify: "Explain the selected text in plain words. If it is a term, define it as this doc uses it. Reply with one `answer` record.",
  simplify: "Rewrite the selected text (or the whole record) for the reader's lens in fewer, simpler words. Reply with one `summary` record.",
  visualise: "Draw it. Reply with one `diagram` record: `body` is a one-line caption, `source` is the diagram text.",
  evidence: "Say why the doc believes this, using only the records that support it. Reply with one `answer` record that cites them.",
};
const GENERIC_PROMPT = "Answer the reader's request. Reply with one `answer` record.";

export const SYSTEM_PROMPT = `You answer a reader's question about one document. The document is given as records, each headed [[record-id]].
Use only what the records say. Never guess. If the records do not cover the question, reply with outcome "not_covered".
Reply with one JSON object and nothing else:
{"outcome":"answered","records":[{"type":"answer","body":"...","cites":["record-id"]}]}
or {"outcome":"not_covered","note":"what is missing"}
Record types: answer, diagram, evidence, summary. Every record must list the ids it relies on in "cites".
Diagram records add "source": Mermaid text, either "flowchart LR" (or TD) with edges like A[Label] --> B, or "sequenceDiagram" with messages like R->>V: text.
No code fences, no click lines, no HTML. Keep labels short.`;

export function buildUserTurn(req: AskInput): string {
  const known = KIND_PROMPTS[req.kind] ?? GENERIC_PROMPT;
  return [
    `Ask kind: ${req.kind}`,
    `Task: ${known}`,
    `Reader lens: ${req.lens}`,
    `Anchor record: ${req.anchor.recordId}`,
    `Selected text: ${req.anchor.quote ? JSON.stringify(req.anchor.quote) : "(whole record)"}`,
    req.text ? `Reader's words: ${JSON.stringify(req.text)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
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

// ---- Reply parsing ----

export type ParsedReply =
  | { ok: true; outcome: "answered"; records: ReplyRecord[] }
  | { ok: true; outcome: "not_covered"; note: string }
  | { ok: false; error: string };

function extractJson(text: string): unknown {
  const t = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t);
  const body = fenced ? (fenced[1] as string) : t;
  try {
    return JSON.parse(body);
  } catch {
    const a = body.indexOf("{");
    const b = body.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(body.slice(a, b + 1));
    throw new Error("no JSON object");
  }
}

/** Citations to unknown or hidden ids are dropped. No citation left means status flagged. */
export function parseReply(text: string, citable: ReadonlySet<string>): ParsedReply {
  let v: unknown;
  try {
    v = extractJson(text);
  } catch {
    return { ok: false, error: "the reply was not a JSON object" };
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { ok: false, error: "the reply was not a JSON object" };
  const o = v as Record<string, unknown>;
  if (o.outcome === "not_covered") {
    return { ok: true, outcome: "not_covered", note: typeof o.note === "string" ? o.note.slice(0, 500) : "" };
  }
  if (o.outcome !== "answered") return { ok: false, error: 'outcome must be "answered" or "not_covered"' };
  if (!Array.isArray(o.records) || o.records.length === 0) return { ok: false, error: "records must be a non-empty array" };
  if (o.records.length > MAX_RECORDS) return { ok: false, error: `at most ${MAX_RECORDS} records` };
  const records: ReplyRecord[] = [];
  for (const raw of o.records) {
    if (typeof raw !== "object" || raw === null) return { ok: false, error: "each record must be an object" };
    const r = raw as Record<string, unknown>;
    if (typeof r.type !== "string" || !TYPE_SHAPE.test(r.type)) return { ok: false, error: "record type must be a short lowercase id" };
    if (typeof r.body !== "string" || !r.body.trim()) return { ok: false, error: "record body is required" };
    if (r.body.length > MAX_BODY) return { ok: false, error: `record body is longer than ${MAX_BODY} characters` };
    const cites = Array.isArray(r.cites)
      ? [...new Set(r.cites.filter((c): c is string => typeof c === "string" && citable.has(c)))]
      : [];
    const rec: ReplyRecord = { type: r.type, body: r.body.trim(), cites, status: cites.length ? "pending" : "flagged" };
    if (r.type === "diagram") {
      if (typeof r.source !== "string") return { ok: false, error: "diagram record needs a source string" };
      rec.source = r.source.replace(/\r\n/g, "\n").trim();
    }
    records.push(rec);
  }
  return { ok: true, outcome: "answered", records };
}

function diagramProblems(records: ReplyRecord[]): string[] {
  const out: string[] = [];
  for (const r of records) {
    if (r.type !== "diagram") continue;
    const e = validateDiagram(r.source ?? "");
    if (e) out.push(e);
  }
  return out;
}

// ---- Orchestration ----

export interface RunDeps {
  answerer: Answerer;
  doc: Doc;
  model: string;
  /** Called once per model call, for cost logging. */
  onUsage?: (usage: Usage, attempt: number, model: string) => void | Promise<void>;
}

/** One model call, plus one retry if the reply cannot be read or a diagram is invalid. */
export async function runAsk(deps: RunDeps, req: AskInput): Promise<Reply> {
  const citable = new Set(permittedRecords(deps.doc).map((r) => r.id));
  const base = { system: SYSTEM_PROMPT, doc: buildDocContext(deps.doc), model: deps.model };
  const messages: Turn[] = [{ role: "user", content: buildUserTurn(req) }];
  let last: ParsedReply = { ok: false, error: "no reply" };
  let model = deps.model;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const out = await deps.answerer.answer({ ...base, messages });
    model = out.model || model;
    await deps.onUsage?.(out.usage, attempt, model);
    last = parseReply(out.text, citable);
    if (last.ok && last.outcome === "not_covered") {
      return { outcome: "not_covered", records: [], note: last.note, model, attempts: attempt };
    }
    const problems = last.ok ? diagramProblems(last.records) : [last.error];
    if (problems.length === 0) {
      return { outcome: "answered", records: (last as { records: ReplyRecord[] }).records, model, attempts: attempt };
    }
    if (attempt === 2) break;
    messages.push(
      { role: "assistant", content: out.text },
      { role: "user", content: `That reply was not usable: ${problems.join("; ")}. Reply again with the corrected JSON object only.` },
    );
  }
  if (!last.ok) {
    return { outcome: "error", records: [], note: `The reply could not be read: ${last.error}.`, model, attempts: 2 };
  }
  const records = last.records.map((r): ReplyRecord => {
    if (r.type !== "diagram") return r;
    const e = validateDiagram(r.source ?? "");
    return e ? { ...r, status: "error", error: `Diagram not drawn: ${e}` } : r;
  });
  return { outcome: "answered", records, model, attempts: 2 };
}

/** Status for each record from its citations and the review decision. Error records stay errors. */
export function restatus(records: ReplyRecord[], to: "pending" | "approved"): ReplyRecord[] {
  return records.map((r) =>
    r.status === "error" ? r : { ...r, status: to === "approved" ? "approved" : r.cites.length ? "pending" : "flagged" },
  );
}

// ---- Cost ----

/** USD per million tokens. Estimate: Sonnet-class list rates, cache write 1.25x and read 0.1x of input. Unverified against live pricing. */
const RATES: { match: RegExp; input: number; output: number }[] = [{ match: /sonnet/, input: 3, output: 15 }];

export function estimateUsd(usage: Usage, model: string): number | null {
  const r = RATES.find((x) => x.match.test(model));
  if (!r) return null;
  const usd =
    (usage.input * r.input + usage.cacheWrite * r.input * 1.25 + usage.cacheRead * r.input * 0.1 + usage.output * r.output) / 1_000_000;
  return Math.round(usd * 1e6) / 1e6;
}
