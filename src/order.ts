// The order the one view lists records in. The renderer draws from this and the author's Move up / Move down are
// worked out against it, so "up" means up on the page: not up in the file, which the page reorders (a section's
// summary and lead first, then drawings, then the rest). Which records fold is decided here too (foldPlan).
import type { Audience, Doc, DocRecord, RecordType } from "./records.js";

/** Record types that are drawings. The page lists them straight after the lead, and they never fold. */
export const VISUAL_TYPES: readonly RecordType[] = ["problem", "impact", "options", "figure", "chart", "flow", "diagram", "mock", "sequence", "timeline", "schema"];
export const isVisual = (r: DocRecord) => VISUAL_TYPES.includes(r.type);

/**
 * A record where the page lists it. `group` 0: the page pins it (a section's summary, the section's lead), so no
 * reordering of the file moves it. 1: a drawing. 2: the rest. Records of one group are listed in file order, and a
 * record never leaves its group by being moved.
 */
export interface Shown { r: DocRecord; group: number; /** Why it is pinned, for the author. */ pin?: string }

/** What the one view draws of a doc: evidence under the record it supports, the lede above the sections, the rest by section. */
export interface ViewTop { visible: DocRecord[]; ids: Set<string>; byParent: Map<string, DocRecord[]>; top: DocRecord[]; lede: Set<string>; rest: DocRecord[] }

/**
 * Per section, the one summary the page draws: the po one, else one with no lens, else the first. The others
 * stay in the file and are not drawn.
 */
function drawnSummaries(records: DocRecord[]): Set<DocRecord> {
  const bySection = new Map<string, DocRecord[]>();
  for (const r of records) if (r.type === "summary") bySection.set(r.section, [...(bySection.get(r.section) ?? []), r]);
  const drawn = new Set<DocRecord>();
  for (const sums of bySection.values()) {
    // One per section: lens=po, else one written for no lens, else the first.
    const pick = sums.find((r) => r.lens === "po") ?? sums.find((r) => r.lens === undefined) ?? sums[0];
    if (pick) drawn.add(pick);
  }
  return drawn;
}

function split(visible: DocRecord[]): ViewTop {
  const ids = new Set(visible.map((r) => r.id));
  const byParent = new Map<string, DocRecord[]>();
  const top: DocRecord[] = [];
  for (const r of visible) {
    if (r.type === "evidence" && r.for && ids.has(r.for)) byParent.set(r.for, [...(byParent.get(r.for) ?? []), r]);
    else top.push(r);
  }
  // The first summary is the doc's lede and sits above the sections: never folded, and not any section's lead.
  // Every further summary leads its own section: stacked at the top they pushed the first heading thousands of
  // pixels down and every section then said it all again.
  const lede = new Set(top.filter((r) => r.type === "summary").slice(0, 1).map((r) => r.id));
  return { visible, ids, byParent, top, lede, rest: top.filter((r) => !lede.has(r.id)) };
}

/** Lens-free: what the page draws. Audience does not hide a record; visibility=hidden does. */
export function viewTop(doc: Doc): ViewTop {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  const drawn = drawnSummaries(live);
  return split(live.filter((r) => r.type !== "summary" || drawn.has(r)));
}

/**
 * One section's top-level records (evidence already split out), in the order the page lists them: the section's
 * summary, its lead (the first depth=summary record), the drawings in file order, then everything else in file order.
 * `lens` is the pre-one-view argument: with one, the old per-lens order is kept until render.ts stops passing it.
 */
export function sectionOrder(inSec: DocRecord[], lens?: Audience): Shown[] {
  const lead = inSec.find((r) => r.depth === "summary");
  const allSums = inSec.filter((r) => r.type === "summary");
  const sums = lead && lead.type === "summary" ? [lead, ...allSums.filter((r) => r !== lead)] : allSums;
  const pinned: Shown[] = [
    ...sums.map((r) => ({ r, group: 0, pin: "it is this section's summary, which is always listed first" })),
    ...(lead && lead.type !== "summary" ? [{ r: lead, group: 0, pin: "it is the first depth=summary record of its section, which leads the section" }] : []),
  ];
  const held = new Set(pinned.map((p) => p.r));
  const rest = inSec.filter((r) => !held.has(r));
  if (lens === "po" || lens === "eng") return [...pinned, ...rest.map((r) => ({ r, group: 1 }))];
  if (lens === "vis") {
    const out = [...pinned, ...rest.map((r) => ({ r, group: 1 }))];
    return [...out.filter((x) => isVisual(x.r)), ...out.filter((x) => !isVisual(x.r)).map((x) => (x.group ? { ...x, group: 2 } : x))];
  }
  return [...pinned, ...rest.filter(isVisual).map((r) => ({ r, group: 1 })), ...rest.filter((r) => !isVisual(r)).map((r) => ({ r, group: 2 }))];
}

/** The list a record is shown in: its claim's evidence, the lede, or its section. Null when the page does not draw it. */
export function visibleSiblings(doc: Doc, id: string): Shown[] | null {
  const t = viewTop(doc);
  const rec = t.visible.find((r) => r.id === id);
  if (!rec) return null;
  if (t.lede.has(id)) return [{ r: rec, group: 0, pin: "it is the doc's summary, which sits above the sections" }];
  for (const kids of t.byParent.values()) if (kids.includes(rec)) return kids.map((r) => ({ r, group: 1 }));
  return sectionOrder(t.rest.filter((r) => r.section === rec.section));
}

/** Text-like types: the ones a `depth=detail` record can fold as (F2). */
const TEXT_TYPES: readonly RecordType[] = ["claim", "note", "goal", "term", "answer", "requirement", "assumption", "action", "evidence"];
/** Types that never fold: the reader must see them (decisions, risks, conflicts) or they are the picture itself. */
const NEVER_FOLD: readonly RecordType[] = ["decision", "risk", "conflict", "problem", "impact", "options", "figure", "chart", "flow", "mock", "diagram", "sequence", "timeline", "schema", "summary"];

/** One row of a section as the page draws it: a record, or a run of folded records behind one closed row. */
export type PlanItem =
  | { kind: "rec"; shown: Shown }
  | { kind: "fold"; shown: Shown[]; /** Records in the run that nobody has approved (the row says "· N pending"). */ pending: number };
export interface FoldPlan { items: PlanItem[]; /** Ids of every record that folds. */ folded: Set<string> }

/**
 * Which of a section's records fold (rule F), and where. `inSec`: the section's top-level records in file order.
 * `children`: evidence by the id of the record it supports (a record with a pending child never folds). The result
 * lists the section in sectionOrder; each run of consecutive folded records is one `fold` item.
 *
 * A record folds when it is not held (not approved, or named by an open conflict), has no held child, is not pinned (summary, lead) or a never-fold type, and
 * F1 it is collapsed or depth=appendix, F2 it is detail text and the section has a front (a depth=summary record or a
 * drawing), or F3 its audience has neither po nor vis (engineering only).
 */
export function foldPlan(
  inSec: DocRecord[],
  children: ReadonlyMap<string, DocRecord[]> = new Map(),
  /** A record the reader must see: by default anything not approved (pending or draft). Render adds evidence an open conflict names. */
  held: (r: DocRecord) => boolean = (r) => r.status !== "approved",
): FoldPlan {
  const listed = sectionOrder(inSec);
  const front = inSec.some((r) => r.depth === "summary" || isVisual(r));
  const folds = (s: Shown): boolean => {
    const r = s.r;
    if (s.group === 0 || NEVER_FOLD.includes(r.type)) return false;
    if (held(r) || (children.get(r.id) ?? []).some(held)) return false;
    if (r.visibility === "collapsed" || r.depth === "appendix") return true;
    if (r.depth === "detail" && front && TEXT_TYPES.includes(r.type)) return true;
    return !r.audience.includes("po") && !r.audience.includes("vis");
  };
  const items: PlanItem[] = [];
  const folded = new Set<string>();
  for (const s of listed) {
    if (!folds(s)) { items.push({ kind: "rec", shown: s }); continue; }
    folded.add(s.r.id);
    const last = items[items.length - 1];
    const pend = held(s.r) ? 1 : 0;
    if (last && last.kind === "fold") { last.shown.push(s); last.pending += pend; }
    else items.push({ kind: "fold", shown: [s], pending: pend });
  }
  return { items, folded };
}

// ---- The pre-one-view lens functions, kept until render.ts stops calling them (S3a). New code uses viewTop. ----

/** @deprecated Use viewTop. Records visible in a lens: not hidden, audience includes the lens, other lenses' summaries dropped. */
export function recordsForLens(doc: Doc, lens: Audience): DocRecord[] {
  return doc.records.filter((r) => r.visibility !== "hidden" && r.audience.includes(lens) && (r.type !== "summary" || r.lens === lens));
}

/** @deprecated Use viewTop. */
export function lensTop(doc: Doc, lens: Audience): ViewTop {
  return split(recordsForLens(doc, lens));
}
