// `docto new <file.md> --from <doc.md> --title T`: a team's best doc as a template. The new doc has the same sections
// and, in each, a placeholder record for every record of the doc it was made from, typed the same and marked
// template=1 like `--template problem`. Nothing the old doc says comes over: no body text, no source, no date or
// name, no approval or stamp, no comment, no ref, no id. An options table keeps its criteria (they are its shape).
// Every record is written through the same ops as any other (runOp), and the result is checked before it is returned.
import { markTemplate, newDoc, runOp } from "./edit.js";
import { parseDoc } from "./parse.js";
import { formatError, type DocRecord, type RecordType } from "./records.js";

const TEXT: Partial<Record<RecordType, string>> = {
  note: "Replace this with a note.",
  claim: "Replace this with one thing you found to be true.",
  evidence: "Replace this with what shows it, and name the source with src=.",
  decision: "Replace this with what you recommend.",
  risk: "Replace this with what could go wrong.",
  term: "Replace this with a word the reader needs, and what it means.",
  goal: "Replace this with what good looks like.",
  action: "Replace this with a task, who owns it and when it is due.",
  assumption: "Replace this with something you are taking as true.",
  requirement: "Replace this with something the work must do.",
  summary: "Replace this with the section in two sentences.",
  problem: "Replace this with the customer's own words.",
  conflict: "Replace this with how the two records disagree.",
};
const CAPTION = "Replace this caption";
const DRAWN: Partial<Record<RecordType, Record<string, string>>> = {
  flow: { source: "flowchart LR\n  A[Replace this step] --> B[Replace this step]" },
  diagram: { source: "flowchart LR\n  A[Replace this step] --> B[Replace this step]" },
  sequence: { source: "participants A, B\nA->>B: Replace this message" },
  timeline: { source: "2026 | Replace this event" },
  schema: { source: "table replace_me\n  id uuid pk" },
  chart: { x: "label", y: "value", unit: "items", csv: "label,value\nReplace A,1\nReplace B,2" },
};
/** Types with no placeholder: a figure needs an image file, a mock its screens, and an answer belongs to a reader's question. */
const NOT_COPIED: readonly RecordType[] = ["figure", "mock", "answer"];

export type FromResult = { ok: true; source: string; sections: number; records: number; /** What was left out, by reason, with how many. */ left: Record<string, number> } | { ok: false; errors: string[] };

/** The args of the op that adds a placeholder for `r`, or null when it has none. `id` maps an old record id to its new one. */
function placeholder(r: DocRecord, newId: string, id: (old: string | undefined) => string | undefined): { op: string; args: Record<string, string> } | null {
  const base = { id: newId, section: r.section, depth: r.depth };
  const drawn = DRAWN[r.type];
  if (drawn) return { op: `add-${r.type}`, args: { ...base, caption: CAPTION, ...drawn, ...(r.type === "chart" && r.chart ? { kind: r.chart.kind === "bar" || r.chart.kind === "line" || r.chart.kind === "dot" ? r.chart.kind : "bar" } : {}) } };
  const text = TEXT[r.type];
  switch (r.type) {
    case "evidence": {
      const to = id(r.for);
      return to ? { op: "add-evidence", args: { id: newId, for: to, depth: r.depth, text: text as string } } : null;
    }
    case "conflict": {
      const a = id(r.between?.[0]), b = id(r.between?.[1]);
      return a && b && a !== b ? { op: "add-conflict", args: { ...base, between: `${a},${b}`, text: text as string } } : null;
    }
    case "problem": return { op: "add-problem", args: { ...base, source: "other", text: text as string } };
    case "impact": return { op: "add-impact", args: { ...base, who: "Replace: who is affected", count: "0", unit: "customers" } };
    case "options": {
      // The criteria are the table's shape and stay. A criterion that would not go back in as written becomes a numbered one.
      const criteria = (r.options?.criteria ?? []).map((c, i) => { const t = c.split(/[\s|]+/).filter(Boolean).join(" ").slice(0, 60); return t && !/[\\&<>"'`{}=:]/.test(t) ? t : `Criterion ${i + 1}`; });
      const cols = criteria.length ? criteria : ["effort", "risk"];
      const row = (key: string) => [key, "Replace with an option", ...cols.map(() => "replace")].join(" | ");
      return { op: "add-options", args: { ...base, criteria: cols.join(" | "), rows: `${row("A")}\n${row("B")}` } };
    }
    case "decision": return { op: "add-decision", args: { ...base, state: "proposed", text: text as string } };
    default: return text ? { op: `add-${r.type}`, args: { ...base, text } } : null;
  }
}

export function docFromDoc(source: string, file: string, o: { title: string; now?: Date }): FromResult {
  const { doc, errors } = parseDoc(source, file);
  if (errors.length) return { ok: false, errors: [`--from: ${file} has errors, fix them first (nothing is copied from a doc that does not parse):`, ...errors.slice(0, 10).map(formatError)] };
  if (!doc.sections.length) return { ok: false, errors: [`--from: ${file} has no sections to copy`] };
  const made = newDoc({ title: o.title, sections: doc.sections.map((s) => `${s.id}:${s.title}`), ...(doc.type ? { type: doc.type } : {}), ...(o.now ? { now: o.now } : {}) });
  if (!made.ok) return { ok: false, errors: made.errors };
  let cur = made.source;
  const left: Record<string, number> = {};
  const leave = (why: string) => { left[why] = (left[why] ?? 0) + 1; };
  const ids = new Map<string, string>();
  const counts = new Map<string, number>();
  const sections = new Set(doc.sections.map((s) => s.id));
  let records = 0;
  // Evidence and conflicts point at other records, so they go in once what they point at is there.
  const pointing = (r: DocRecord) => r.type === "evidence" || r.type === "conflict";
  for (const pass of [false, true]) {
    for (const r of doc.records) {
      if (pointing(r) !== pass) continue;
      if (r.visibility === "hidden") { leave("hidden"); continue; }
      if (NOT_COPIED.includes(r.type) || !sections.has(r.section)) { leave(r.type); continue; }
      const n = (counts.get(r.type) ?? 0) + 1;
      const newId = `${r.type}-${n}`;
      const p = placeholder(r, newId, (old) => (old === undefined ? undefined : ids.get(old)));
      if (!p) { leave(r.type); continue; }
      const res = runOp(cur, "new.md", p.op, p.args);
      if (!res.ok) return { ok: false, errors: [`--from: a placeholder ${r.type} for section "${r.section}" would not go in:`, ...res.errors] };
      const marked = markTemplate(res.source, "new.md", res.id);
      if (!marked.ok) return { ok: false, errors: marked.errors };
      cur = marked.source;
      counts.set(r.type, n);
      ids.set(r.id, res.id);
      records++;
    }
  }
  // The wall, checked on the parsed result: every record is a pending placeholder, and none carries a stamp, a ref or a source.
  const out = parseDoc(cur, "new.md");
  if (out.errors.length) return { ok: false, errors: ["the new doc would not parse, nothing written:", ...out.errors.slice(0, 10).map(formatError)] };
  const CARRIED = ["approved_by", "approved_on", "src", "source", "url", "cite_hash", "cite_on", "ticket-status", "was"];
  for (const r of out.doc.records) {
    if (r.status !== "pending" || r.extra.template === undefined || r.refs?.length || r.refsChecked !== undefined || CARRIED.some((k) => r.extra[k] !== undefined) || r.decision?.by !== undefined || r.decision?.date !== undefined || r.decision?.url !== undefined)
      return { ok: false, errors: [`the new doc would carry something over on ${r.id} (an approval, a stamp, a ref or a source), nothing written`] };
  }
  if (out.doc.verified !== undefined) return { ok: false, errors: ["the new doc would carry a verified line, nothing written"] };
  return { ok: true, source: cur, sections: out.doc.sections.length, records, left };
}

/** "2 figures, 1 mock and 3 hidden records were not copied". */
export function leftWords(left: Record<string, number>): string {
  const parts = Object.entries(left).map(([k, n]) => `${n.toLocaleString("en-US")} ${k}${k === "hidden" ? ` record${n === 1 ? "" : "s"}` : n === 1 ? "" : "s"}`);
  if (!parts.length) return "";
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${list} ${parts.length === 1 && Object.values(left)[0] === 1 ? "was" : "were"} not copied`;
}
