// The one yes/no question a pending record asks the author (docs/plans/2026-12-08-review-flow.md section 2).
// Pure: no DOM, no state. The page draws it beside Yes and Fix it; it is never an open question.
import { recordTitle, type Doc, type DocRecord, type RecordType } from "./records.js";

export interface ReviewAsk {
  /** The question, always answerable with yes or no. */
  q: string;
  /** Evidence only: the title of the claim it is meant to back, one line. Omitted when the claim is not in the doc. */
  about?: string;
}

const ASKS: Partial<Record<RecordType, string>> = {
  claim: "Is this right?",
  term: "Is this right?",
  note: "Is this right?",
  action: "Is this right?",
  risk: "Is this right?",
  assumption: "Is this right?",
  requirement: "Is this right?",
  goal: "Is this the goal?",
  summary: "Does this sum it up?",
  evidence: "Does this back the claim?",
  decision: "Is this decision right?",
  conflict: "Do these really disagree?",
  problem: "Is this what they said?",
  impact: "Is this number right?",
  options: "Are these the options?",
  figure: "Is this the right image?",
  flow: "Does this look right?",
  diagram: "Does this look right?",
  sequence: "Does this look right?",
  timeline: "Does this look right?",
  chart: "Does this look right?",
  schema: "Does this look right?",
  mock: "Does this look right?",
};

const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();

/** What a pending record asks. `doc` is only read to name the claim a piece of evidence supports. */
export function askFor(record: DocRecord, doc: Pick<Doc, "records">): ReviewAsk {
  if (record.type === "answer") {
    const l = oneLine(record.label ?? "");
    return { q: l.endsWith("?") ? l : "Does this answer the question?" };
  }
  const q = ASKS[record.type] ?? "Is this right?";
  if (record.type === "evidence" && record.for) {
    const claim = doc.records.find((x) => x.id === record.for);
    const about = claim ? oneLine(recordTitle(claim)) : "";
    if (about) return { q, about };
  }
  return { q };
}

/** The record's name inside a button's accessible name: one line, cut short. */
export function shortTitle(record: DocRecord): string {
  const t = oneLine(recordTitle(record));
  return t.length > 60 ? `${t.slice(0, 59)}…` : t;
}
