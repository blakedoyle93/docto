// The approval wall, checked on what an edit leaves: no record may become approved, gain or change approved_by/approved_on,
// or stay approved while what it says changed or its stamp was altered, unless it is the one record the person explicitly
// approved. Whatever spelling of a value got past the key checks, this reads the parsed result. It fails closed: a doc that
// does not parse is a leak, never a pass.
import { IMAGE_HASH } from "./figure.js";
import { parseDoc } from "./parse.js";
import type { DocRecord, Verified } from "./records.js";

/** True when `after` holds a verification stamp `before` did not hold as is. Taking a stamp off is not a leak: like taking back an approval, anyone may. */
export const verifiedLeak = (before: Verified | undefined, after: Verified | undefined): boolean => !!after && JSON.stringify(after) !== JSON.stringify(before);

/** What a record says: the body and the fenced sources, and what its type states (a decision's state, who and when; an action's owner, due day and state; an assumption's state; a requirement's priority and state). Placement and filing attributes are not part of what was approved; a note's tone is, it changes how the note reads; so is a figure's image (src) and the design link readers are sent to (url), while the day it was captured is filing. A `doc:` ref is drawn as a quote inside the record, so which records it quotes is part of what was approved; other refs are links beside it. */
export const says = (r: DocRecord): string => JSON.stringify([r.body, r.mermaid, r.flowSource, r.chartSource, r.sequenceSource, r.timelineSource, r.tone, r.figure?.src, r.figure?.url, docRefs(r), r.action, r.assumption, r.requirement, r.decision && { ...r.decision, state: derived(r.decision.state) }]);

/** The `doc:` refs a record quotes, as written, in order: changing one changes the words drawn under the record. */
export const docRefs = (r: DocRecord): string[] => (r.refs ?? []).filter((x) => x.kind === "doc").map((x) => x.target).sort();

/** made and superseded are one state here: an edit derives one from the other (a later decision's approval strikes an older one, taking it back restores it) and leaves the older decision's approval alone, as it should. Every other change of a decision's state is a change of what was approved. */
const derived = (s: string): string => (s === "superseded" ? "made" : s);

/** A message when `after` approves, stamps or rewrites-under-approval anything but `target` (one id, or the exact ids a person signed off in one click), else undefined. */
export function approvalLeak(before: string, after: string, file: string, target?: string | readonly string[]): string | undefined {
  const b = parseDoc(before, file);
  const a = parseDoc(after, file);
  if (b.errors.length || a.errors.length) return "the doc has parse errors, so the approvals in it cannot be checked: nothing written";
  if (verifiedLeak(b.doc.verified, a.doc.verified)) return "the edit would add or change the doc's verification, which only a person's docto verify may do: nothing written";
  const was = new Map(b.doc.records.map((r) => [r.id, r]));
  const named = new Set(typeof target === "string" ? [target] : target ?? []);
  for (const r of a.doc.records) {
    if (named.has(r.id)) continue;
    const o = was.get(r.id);
    // A figure's image-hash (figure.ts) is part of its stamp: which bytes were approved.
    const stampChanged = r.extra?.approved_by !== o?.extra?.approved_by || r.extra?.approved_on !== o?.extra?.approved_on || r.extra?.[IMAGE_HASH] !== o?.extra?.[IMAGE_HASH];
    const newlyApproved = r.status === "approved" && (!o || o.status !== "approved");
    const stampedNow = (r.extra?.approved_by !== undefined || r.extra?.approved_on !== undefined || r.extra?.[IMAGE_HASH] !== undefined) && stampChanged;
    const keptButChanged = r.status === "approved" && o?.status === "approved" && (stampChanged || says(r) !== says(o));
    if (newlyApproved || stampedNow || keptButChanged) return `the edit would leave ${r.id} approved, stamped or rewritten under an approval, which only an explicit Approve may do: nothing written`;
  }
  return undefined;
}
