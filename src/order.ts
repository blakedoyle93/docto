// The order a lens lists records in. The renderer draws from this and the author's Move up / Move down are worked
// out against it, so "up" means up on the page: not up in the file, which the page reorders (summaries and the
// section's lead first; in the Visual lens, drawings before text).
import type { Audience, Doc, DocRecord, RecordType } from "./records.js";

/** Record types that are drawings. The Visual lens opens them and lists them first. */
export const VISUAL_TYPES: readonly RecordType[] = ["problem", "impact", "options", "figure", "chart", "flow", "diagram", "mock", "sequence", "timeline", "schema"];
export const isVisual = (r: DocRecord) => VISUAL_TYPES.includes(r.type);

/**
 * A record where the page lists it. `group` 0: the page pins it (the lens's lede, a section's summary, the section's
 * lead), so no reordering of the file moves it. Otherwise records of one group are listed in file order, and a
 * record never leaves its group by being moved (in the Visual lens drawings are group 1, text group 2).
 */
export interface Shown { r: DocRecord; group: number; /** Why it is pinned, for the author. */ pin?: string }

/** Records visible in a lens: not hidden, audience includes the lens, other lenses' summaries dropped. */
export function recordsForLens(doc: Doc, lens: Audience): DocRecord[] {
  return doc.records.filter((r) => r.visibility !== "hidden" && r.audience.includes(lens) && (r.type !== "summary" || r.lens === lens));
}

/** A lens split the way the page draws it: evidence under the record it supports, the lede above the sections, the rest by section. */
export function lensTop(doc: Doc, lens: Audience): { visible: DocRecord[]; ids: Set<string>; byParent: Map<string, DocRecord[]>; top: DocRecord[]; lede: Set<string>; rest: DocRecord[] } {
  const visible = recordsForLens(doc, lens);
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

/** One section's records (already filtered to the lens, in file order) in the order the page lists them. */
export function sectionOrder(inSec: DocRecord[], lens: Audience): Shown[] {
  // The lead (first depth=summary record) first, then file order. A section's own summary goes straight under its heading.
  const lead = inSec.find((r) => r.depth === "summary");
  const allSums = inSec.filter((r) => r.type === "summary");
  const sums = lead && lead.type === "summary" ? [lead, ...allSums.filter((r) => r !== lead)] : allSums;
  const pinned: Shown[] = [
    ...sums.map((r) => ({ r, group: 0, pin: "it is this section's summary, which is always listed first" })),
    ...(lead && lead.type !== "summary" ? [{ r: lead, group: 0, pin: "it is the first depth=summary record of its section, which leads the section" }] : []),
  ];
  const held = new Set(pinned.map((p) => p.r));
  const rest = inSec.filter((r) => !held.has(r));
  if (lens !== "vis") return [...pinned, ...rest.map((r) => ({ r, group: 1 }))];
  // Visual lens: drawings first, then the rest, each in the same order. A pinned text record waits with the text.
  const out = [...pinned, ...rest.map((r) => ({ r, group: 1 }))];
  return [...out.filter((x) => isVisual(x.r)), ...out.filter((x) => !isVisual(x.r)).map((x) => (x.group ? { ...x, group: 2 } : x))];
}

/** The list a record is shown in, in one lens: its claim's evidence, the lede, or its section. Null when the lens does not show it. */
export function visibleSiblings(doc: Doc, lens: Audience, id: string): Shown[] | null {
  const t = lensTop(doc, lens);
  const rec = t.visible.find((r) => r.id === id);
  if (!rec) return null;
  if (t.lede.has(id)) return [{ r: rec, group: 0, pin: "it is the lens's summary, which sits above the sections" }];
  for (const kids of t.byParent.values()) if (kids.includes(rec)) return kids.map((r) => ({ r, group: 1 }));
  return sectionOrder(t.rest.filter((r) => r.section === rec.section), lens);
}
