// The approval wall, checked on what an edit leaves: no record may become approved, or gain or change approved_by/approved_on,
// unless it is the one record the person explicitly approved (and that edit was stamped). Whatever spelling of a value got past
// the key checks (an entity, a backslash), this reads the parsed result, so it cannot be fooled by how the text was written.
import { parseDoc } from "./parse.js";

/** A message when `after` approves anything but `target`, else undefined. */
export function approvalLeak(before: string, after: string, file: string, target?: string): string | undefined {
  const was = new Map(parseDoc(before, file).doc.records.map((r) => [r.id, r]));
  for (const r of parseDoc(after, file).doc.records) {
    if (r.id === target) continue;
    const b = was.get(r.id);
    const stamped = r.extra?.approved_by !== b?.extra?.approved_by || r.extra?.approved_on !== b?.extra?.approved_on;
    if ((r.status === "approved" && (!b || b.status !== "approved")) || (r.extra?.approved_by !== undefined || r.extra?.approved_on !== undefined) && stamped) {
      return `the edit would leave ${r.id} approved (or stamped as approved), which only an explicit Approve may do: nothing written`;
    }
  }
  return undefined;
}
