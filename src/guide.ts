// Guided authoring (research 12, slice 4): the eight steps of a customer-problem doc, the questions each one asks, and
// the server side of the interview. Pure: text in, text out. Every answer becomes a record through the edit ops
// (runOp), so the `:::` guard, the URL policy and the parse-before-write rule hold here as everywhere else.
import { TEMPLATE, markTemplate, newDoc, runOp, type EditResult } from "./edit.js";
import type { Doc } from "./records.js";

/** What a question's answer is written as. */
export type SlotKind = "claim" | "risk" | "goal" | "summary" | "decision" | "problem" | "impact" | "options";
/** One guiding question. Its answer is the record with this id: answering again edits that record, it never adds a second. */
export interface GuideSlot { id: string; kind: SlotKind; q: string; hint: string }
/** One step. `id` is also the id of the section its records go in. */
export interface GuideStep { id: string; name: string; intro: string; good: string; slots: GuideSlot[] }

const slot = (id: string, kind: SlotKind, q: string, hint: string): GuideSlot => ({ id, kind, q, hint });

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: "problem", name: "Problem", intro: "Start from what the customer said, before any solution.",
    good: "A direct quote with a date, the job they were trying to do, and a sequence a stranger could replay. No solutions yet.",
    slots: [
      slot("g-problem", "problem", "What did the customer actually say?", "Their words as written: a Slack thread, an email, meeting notes."),
      slot("g-problem-job", "goal", "What were they trying to get done?", "The job, not the feature."),
      slot("g-problem-steps", "claim", "What happened instead, step by step?", "A sequence a stranger could replay."),
      slot("g-problem-cost", "risk", "What does it cost them if we do nothing?", "Time, money, trust. In their terms."),
    ],
  },
  {
    id: "impact", name: "Impact", intro: "Find out how big this is before deciding how hard to work on it.",
    good: "One number with a denominator, the query behind it, and an honest line about what the number cannot tell you.",
    slots: [
      slot("g-impact", "impact", "How many other customers hit this?", "Always give the denominator."),
      slot("g-impact-who", "claim", "Which customers, and how valuable are they?", "Sixty hobby accounts and sixty growing teams are different problems."),
      slot("g-impact-cost", "claim", "What does it cost us?", "Support time, revenue, trust. Pick what you can measure."),
      slot("g-impact-sure", "risk", "How sure are you of these numbers?", "Say what the data cannot see."),
    ],
  },
  {
    id: "audit", name: "Audit", intro: "What the system does today, checked against the code and the logs.",
    good: "A reader can click from each claim to the line of code or the log that proves it.",
    slots: [
      slot("g-audit-where", "claim", "Where in the system does it go wrong?", "Name the file, the job or the screen."),
      slot("g-audit-path", "claim", "What does the data path look like today?", "Then draw it: Add a record, flow or sequence."),
      slot("g-audit-unseen", "claim", "Why did nobody notice?", "A missing alert, a silent fallback, a metric nobody reads."),
      slot("g-audit-shared", "risk", "What else shares this code path?", "What a fix here could break."),
    ],
  },
  {
    id: "research", name: "Research", intro: "Look outside where there is no practice of your own to lean on.",
    good: "Two or three outside examples, the rule that constrains you, and what was tried here before.",
    slots: [
      slot("g-research-others", "claim", "How do others solve this?", "Name them and link what you read."),
      slot("g-research-rules", "claim", "What do the rules require?", "Law, contract, platform policy."),
      slot("g-research-before", "claim", "What have we tried before, and why did it stop?", "Link the old ticket or doc."),
      slot("g-research-people", "claim", "Who inside the company has context you lack?", "A name is enough."),
    ],
  },
  {
    id: "options", name: "Options", intro: "The rough solutions and what each would change.",
    good: "At least three options with effort, risk and what each one leaves unfixed. The reader could disagree with you using only this section.",
    slots: [
      slot("g-options", "options", "What are the real options, including doing nothing?", "Two to four rows on the same criteria."),
      slot("g-options-cost", "risk", "What does each one cost, and what could go wrong?", "The worst case for each, plainly."),
      slot("g-options-gaps", "claim", "What does each option not fix?", "What is still broken afterwards."),
      slot("g-options-undo", "claim", "Which option is cheapest to undo if you are wrong?", "Say how you would back out."),
    ],
  },
  {
    id: "mock", name: "Mock", intro: "If a screen changes, let the reader click it.",
    good: "Three or four screens, every button connected to a named data step, and the one moment the reader must see for themselves.",
    slots: [
      slot("g-mock-click", "claim", "What must the reader click to believe it?", "Then build it: Add a record, mock."),
      slot("g-mock-faked", "claim", "What in this mock is faked?", "Data, timing, error cases."),
      slot("g-mock-left", "risk", "What does the mock leave out?", "The states you did not draw."),
    ],
  },
  {
    id: "decide", name: "Decide", intro: "Say what you recommend and what would overturn it.",
    good: "One recommendation, the evidence that would overturn it, a named approver and a number to check afterwards.",
    slots: [
      slot("g-decide", "decision", "What do you recommend?", "Written as a proposal until someone decides."),
      slot("g-decide-flip", "risk", "What would change your mind?", "The finding that would make you pick another option."),
      slot("g-decide-who", "claim", "Who needs to agree, and by when?", "Names and a date."),
      slot("g-decide-check", "goal", "How will you know it worked?", "One number, and when you will look at it."),
    ],
  },
  {
    id: "share", name: "Share", intro: "Make it easy for a reader with two minutes.",
    good: "A reader with two minutes gets the ask and the recommendation. A reader with fifteen can check your working.",
    slots: [
      slot("g-share-ask", "claim", "Who is this for, and what do you need from them?", "A decision, a review, a number."),
      slot("g-share-line", "summary", "What is the one-line summary?", "The sentence you would say in a corridor."),
      slot("g-share-skip", "claim", "What should a rushed reader skip?", "Name the sections that are working, not conclusions."),
    ],
  },
];

/**
 * What to say when a guided doc's section gets another id: the guided steps find a step's answers by its section id.
 * "" when there is nothing to say (the id stays, the section is no step, or the doc is not a guided one).
 */
export function guidedRenameNote(doc: Pick<Doc, "sections">, id: string, to: string): string {
  const step = GUIDE_STEPS.find((s) => s.id === id);
  if (!step || to === id) return "";
  const have = new Set(doc.sections.map((s) => s.id));
  if (!GUIDE_STEPS.every((s) => have.has(s.id))) return "";
  return `guided step ${step.id} (${step.name}) looks for section ${step.id}: after this rename it will show as unanswered in the guided steps`;
}

export const guideStep = (id: unknown): GuideStep | undefined => GUIDE_STEPS.find((s) => s.id === id);

/** The skeleton `new --guided` and the browser's New doc write: the eight sections, no records. The interview fills it. */
export function guidedDoc(o: { title: string; now?: Date }): EditResult {
  return newDoc({ title: o.title, sections: GUIDE_STEPS.map((s) => `${s.id}:${s.name}`), ...(o.now ? { now: o.now } : {}) });
}

export const TEMPLATES = ["problem"] as const;

/**
 * `new --template problem`: a doc that starts from a customer problem, with a placeholder record of each kind it needs
 * (problem, impact, options, risk, decision), every one pending. The ids are the interview's, so the guided steps
 * pick the placeholders up and edit them. Written through the same ops as any other record.
 */
export function templateDoc(name: string, o: { title: string; now?: Date }): EditResult {
  if (!(TEMPLATES as readonly string[]).includes(name)) return { ok: false, errors: [`unknown template "${name}" (use ${TEMPLATES.join(", ")})`] };
  const base = newDoc({ title: o.title, sections: ["problem:Problem", "impact:Impact", "options:Options", "decide:Decide"], ...(o.now ? { now: o.now } : {}) });
  if (!base.ok) return base;
  const res = runBatch(base.source, "new.md", [
    { op: "add-problem", args: { section: "problem", id: "g-problem", source: "other", text: "Replace this with the customer's own words.", questions: "Who is affected?\nHow many?\nWhat happens today?\nWhat would good look like?" } },
    { op: "add-impact", args: { section: "impact", id: "g-impact", who: "Replace: who is affected", count: "0", unit: "customers" } },
    { op: "add-options", args: { section: "options", id: "g-options", criteria: "effort | risk | undo", rows: "A | Do nothing | none | replace | n/a\nB | Replace with an option | replace | replace | replace" } },
    { op: "add-risk", args: { section: "options", id: "g-options-cost", text: "Replace this with what could go wrong with each option." } },
    { op: "add-decision", args: { section: "decide", id: "g-decide", state: "proposed", text: "Replace this with what you recommend." } },
  ]);
  if (!res.ok) return { ok: false, errors: res.errors };
  // Each placeholder says in the file that it is template text: the meter and the page do not take it for an answer.
  let cur = res.source;
  for (const id of res.ids) {
    const m = markTemplate(cur, "new.md", id);
    if (!m.ok) return m;
    cur = m.source;
  }
  return { ok: true, source: cur, id: "g-problem", at: 1 };
}

export interface BatchOp { op: string; args: Record<string, unknown> }
export const MAX_BATCH = 16;
export type BatchResult = { ok: true; source: string; ids: string[]; notes: string[] } | { ok: false; errors: string[]; /** 0-based index of the op that failed. */ at: number };

/** Several edits as one: each runs on what the one before left, in memory. The first that fails stops it and nothing comes back to write. */
export function runBatch(source: string, file: string, ops: readonly BatchOp[], ctx: { attached?: (id: string) => string[]; includeTemplates?: boolean } = {}): BatchResult {
  let cur = source;
  const ids: string[] = [];
  const notes: string[] = [];
  for (const [i, o] of ops.entries()) {
    const res = runOp(cur, file, o.op, o.args, ctx);
    if (!res.ok) return { ok: false, at: i, errors: [`Edit ${i + 1} of ${ops.length} (${o.op}${typeof o.args?.id === "string" ? ` ${o.args.id}` : ""}) would not apply:`, ...res.errors] };
    cur = res.source;
    ids.push(res.id);
    notes.push(...(res.notes ?? []));
  }
  return { ok: true, source: cur, ids, notes };
}

/** A record counts for the meter once someone has written it down for review: pending or approved, not a draft, and not template text nobody has replaced. */
const COUNTED = ["pending", "approved"];
export const isTemplate = (r: { extra?: Record<string, string> }): boolean => r.extra?.[TEMPLATE] !== undefined;

/**
 * The completeness meter: how many steps have at least one pending or approved record in their section. It counts
 * records. It says nothing about whether they are right or enough, and the page says so next to the number.
 */
export function completeness(doc: Doc): { done: number; total: number; steps: { id: string; records: number }[] } {
  const steps = GUIDE_STEPS.map((s) => ({ id: s.id, records: doc.records.filter((r) => r.section === s.id && COUNTED.includes(r.status) && !isTemplate(r)).length }));
  return { done: steps.filter((s) => s.records > 0).length, total: steps.length, steps };
}

export const MAX_NOTES_CHARS = 4_000;

/** What the author's own AI is asked for one step: the questions, the record each answer must be, and the author's notes. */
export function draftInstruction(step: GuideStep, notes: string, doc: Doc): string {
  const have = new Set(doc.records.map((r) => r.id));
  const lines = [`Draft the "${step.name}" step of a customer-problem doc. Its records go in the section with id ${step.id}.`];
  if (!doc.sections.some((s) => s.id === step.id)) lines.push(`That section does not exist yet: first send add-section with id ${step.id} and title ${step.name}.`);
  lines.push("For each question below that the author's notes answer, send ONE op with exactly the id given. Skip a question the notes do not answer. State only what the notes or the document say: no invented numbers, names, dates or links.");
  for (const [i, s] of step.slots.entries()) {
    const op = s.kind === "summary" ? "add-summary with lens po" : s.kind === "decision" ? "add-decision with state proposed" : `add-${s.kind}`;
    lines.push(`${i + 1}. ${s.q} -> ${have.has(s.id) ? `already answered by ${s.id}: skip` : `${op}, id ${s.id}`}`);
  }
  lines.push("", "Author's notes:", notes.trim() || "(none)");
  return lines.join("\n");
}

/** Args a drafted answer may not carry: each would reach past "one new pending answer in this step". */
const DRAFT_DENIED = ["status", "keep-status", "visibility", "supersedes", "after", "before", "for", "raw", "first", "last"];
const slotOp = (s: GuideSlot): string => `add-${s.kind}`;

/**
 * What the author's AI may send back for one step, and nothing else: an add of one of the step's own answers, under
 * that answer's id, in the step's section, pending; and the one add-section the step needs when the doc lacks it. The
 * notes are pasted text (a customer's words), so the reply is treated as hostile. Returns the reason, or null.
 */
export function draftGuard(step: GuideStep, doc: Doc, ops: readonly BatchOp[]): string | null {
  const hasSection = doc.sections.some((s) => s.id === step.id);
  const seen = new Set<string>();
  let sections = 0;
  for (const [i, o] of ops.entries()) {
    const n = `Edit ${i + 1} (${o.op})`;
    const args = o.args ?? {};
    if (o.op === "add-section") {
      if (hasSection || args.id !== step.id || ++sections > 1 || i !== 0) return `${n}: add-section is only taken first, once, for the missing section ${step.id}; rejected`;
      continue;
    }
    if (!o.op.startsWith("add-")) return `${n}: a draft may only add this step's answers, "${o.op}" is rejected`;
    const id = args.id;
    if (typeof id !== "string" || !id) return `${n}: an answer needs the id of one of this step's questions`;
    const slot = step.slots.find((s) => s.id === id);
    if (!slot) return `${n}: id ${id.slice(0, 80)} is not one of the ${step.name} step's answers (${step.slots.map((s) => s.id).join(", ")})`;
    if (o.op !== slotOp(slot)) return `${n}: ${id} must be written with ${slotOp(slot)}, not ${o.op}`;
    if (args.section !== step.id) return `${n}: section must be ${step.id}`;
    const bad = DRAFT_DENIED.find((k) => k in args);
    if (bad) return `${n}: a drafted answer may not set ${bad}`;
    if (slot.kind === "decision" && args.state !== undefined && args.state !== "proposed") return `${n}: a drafted decision is a proposal, state must be proposed`;
    if (seen.has(id)) return `${n}: ${id} is sent twice`;
    seen.add(id);
  }
  return null;
}

/**
 * The same rule checked on the result: after the draft's ops the doc must be the old doc plus new pending records
 * under the step's ids in the step's section. Anything else (a record changed or gone, a title changed) is refused.
 */
// A record as text, without the line numbers a new section above it would shift.
const same = (r: unknown): string => JSON.stringify(r, (k, v) => (/line$/i.test(k) ? undefined : v));
export function draftOutcome(step: GuideStep, before: Doc, after: Doc): string | null {
  if (after.title !== before.title || after.status !== before.status) return "the draft would change the doc itself, rejected";
  const now = new Map(after.records.map((r) => [r.id, r]));
  for (const r of before.records) if (same(now.get(r.id)) !== same(r)) return `the draft would change or remove ${r.id}, rejected`;
  const old = new Set(before.records.map((r) => r.id));
  for (const r of after.records) {
    if (old.has(r.id)) continue;
    if (!step.slots.some((s) => s.id === r.id) || r.section !== step.id) return `the draft would add ${r.id} outside the ${step.name} step, rejected`;
    if (r.status !== "pending" || r.visibility === "hidden") return `the draft would add ${r.id} as ${r.status}, not pending and visible; rejected`;
  }
  const secs = after.sections.filter((s) => !before.sections.some((b) => b.id === s.id));
  if (after.sections.length - secs.length !== before.sections.length || secs.some((s) => s.id !== step.id)) return "the draft would change the doc's sections, rejected";
  return null;
}

/** What the page is told so it can run the interview: the steps, the doc's sections, and which records there are. */
export function guideData(doc: Doc, aiTokens = 0): { steps: readonly GuideStep[]; sections: { id: string; title: string }[]; recs: { id: string; type: string; section: string; status: string; for?: string; template?: true }[]; meter: ReturnType<typeof completeness>; /** Ids of hidden records: the page does not show them, and says so where a question's id is one of them. */ hidden: string[]; ai: number } {
  return {
    steps: GUIDE_STEPS,
    sections: doc.sections.map((s) => ({ id: s.id, title: s.title })),
    recs: doc.records.filter((r) => r.visibility !== "hidden").map((r) => ({ id: r.id, type: r.type, section: r.section, status: r.status, ...(r.for ? { for: r.for } : {}), ...(isTemplate(r) ? { template: true as const } : {}) })),
    meter: completeness(doc),
    hidden: doc.records.filter((r) => r.visibility === "hidden").map((r) => r.id),
    ai: aiTokens,
  };
}
