// Approve several records in one edit: the plan and the write, for `docto approve` and the MCP approve_many tool.
// Each record is approved by the same call `set <id> status=approved` makes, so the stamp (who, when) and every rule
// that comes with an approval (a decision that supersedes another, the doc's own checks) are the single approve's.
// No pattern is run over user text: ids are compared as strings and the doc is read by the parser.
import { setAttr } from "./edit.js";
import { parseDoc } from "./parse.js";
import { formatError, isPlaceholder, recordTitle } from "./records.js";
import { CMD } from "./brand.js";
import type { Approval } from "./approval.js";

export interface ApproveMany {
  /** The records named. Give these, or allPending. */
  ids?: string[];
  /** Every record that is status=pending. */
  allPending?: boolean;
  /** With allPending: records to leave out (each must exist). */
  except?: string[];
  /** Approve template placeholders too. Without it a placeholder is never approved. */
  includeTemplates?: boolean;
  approval: Approval;
}

/** Control and invisible-line characters out of anything echoed back, so a mistyped id cannot write to the terminal. */
export const safe = (t: string): string => t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 70);

export interface Line { id: string; type: string; title: string }

export type ApprovePlan =
  | { ok: true; source: string; /** The first record approved (the undo label). */ id: string; approve: Line[]; /** Open conflicts among them: approving one makes it count in the rings of the claims it names. */ conflicts: string[]; /** Named records that were already approved: left as they are. */ already: string[]; /** Pending placeholders left out (allPending only). */ templates: string[]; notes: string[] }
  | { ok: false; errors: string[] };

const line = (r: { id: string; type: string }, title: string): Line => ({ id: safe(r.id), type: r.type, title: safe(title) });
const fail = (...errors: string[]): ApprovePlan => ({ ok: false, errors });

/** Which records would be approved, and the doc as it reads once they are. Writes nothing. */
export function planApprove(src: string, file: string, o: ApproveMany): ApprovePlan {
  const named = o.ids !== undefined && o.ids.length > 0;
  if (o.allPending === true && named) return fail("name records, or give --all-pending, not both");
  if (!o.allPending && !named) return fail("name the records to approve, or give --all-pending");
  if (!o.allPending && o.except?.length) return fail("--except only goes with --all-pending (with named records, leave the ones you do not want out of the list)");
  const { doc, errors } = parseDoc(src, file);
  if (errors.length) return fail(...errors.map(formatError));
  const byId = new Map(doc.records.map((r) => [r.id, r]));
  const missing = [...(o.ids ?? []), ...(o.except ?? [])].filter((x) => !byId.has(x));
  if (missing.length) return fail(`no record ${[...new Set(missing)].slice(0, 10).map((x) => `"${safe(x)}"`).join(", ")} in ${file}: nothing approved`);
  const skip = new Set(o.except ?? []);
  const approve: Line[] = [];
  const already: string[] = [];
  const templates: string[] = [];
  if (o.allPending) {
    for (const r of doc.records) {
      if (r.status !== "pending" || skip.has(r.id)) continue;
      if (isPlaceholder(r) && !o.includeTemplates) { templates.push(r.id); continue; }
      approve.push(line(r, recordTitle(r)));
    }
  } else {
    const held: string[] = [];
    for (const id of new Set(o.ids)) {
      const r = byId.get(id)!;
      if (r.status === "approved") { already.push(id); continue; }
      if (isPlaceholder(r) && !o.includeTemplates) { held.push(id); continue; }
      approve.push(line(r, recordTitle(r)));
    }
    if (held.length) return fail(`${held.map((x) => `"${safe(x)}"`).join(", ")} ${held.length === 1 ? "is" : "are"} template text nobody has written yet: replace it first, or approve it anyway with --include-templates. Nothing approved`);
  }
  if (!approve.length) return { ok: true, source: src, id: "", approve, conflicts: [], already, templates, notes: [] };
  let source = src;
  const notes: string[] = [];
  for (const l of approve) {
    const res = setAttr(source, file, { id: l.id, key: "status", value: "approved", approval: o.approval });
    if (!res.ok) return fail(`${l.id}: ${res.errors.join(" ")}`, "nothing approved");
    source = res.source;
    notes.push(...(res.notes ?? []));
  }
  // Only the records named may have changed status, and each is approved now: the same proof the MCP tool wants.
  const after = new Map(parseDoc(source, file).doc.records.map((r) => [r.id, r]));
  const chosen = new Set(approve.map((l) => l.id));
  for (const [id, r] of after) {
    const b = byId.get(id);
    if (chosen.has(id) ? r.status !== "approved" : !b || r.status !== b.status) return fail(`the edit would change ${id}, which was not asked for: nothing approved`);
  }
  const conflicts = approve.filter((l) => after.get(l.id)?.type === "conflict" && ((byId.get(l.id)?.conflict?.state ?? "open") === "open")).map((l) => l.id);
  return { ok: true, source, id: (approve[0] as Line).id, approve, conflicts, already, templates, notes: [...new Set(notes)] };
}

/** The lines a dry run prints: what would be approved (the first 40), what is left alone, and how to apply it. */
export function previewApprove(plan: Extract<ApprovePlan, { ok: true }>, o: { file: string; by: string; on: string; again: string }): string[] {
  const n = plan.approve.length;
  const out: string[] = [];
  if (n) {
    out.push(`Would approve ${n} record${n === 1 ? "" : "s"} in ${o.file}${o.by ? `, by ${o.by}` : ""} on ${o.on}:`);
    for (const l of plan.approve.slice(0, 40)) out.push(`  ${l.id}  ${l.type}  ${l.title}`);
    if (n > 40) out.push(`  ... and ${n - 40} more`);
  } else out.push(`nothing pending to approve in ${o.file}`);
  if (plan.already.length) out.push(`${plan.already.slice(0, 20).join(", ")}${plan.already.length > 20 ? `, and ${plan.already.length - 20} more` : ""}: already approved, left as ${plan.already.length === 1 ? "it is" : "they are"} (who and when kept)`);
  if (plan.templates.length) out.push(`Skipped ${plan.templates.length} template placeholder${plan.templates.length === 1 ? "" : "s"} (text nobody has written yet): ${plan.templates.slice(0, 20).join(", ")}${plan.templates.length > 20 ? `, and ${plan.templates.length - 20} more` : ""}. ${CMD} approve ... --include-templates approves them too`);
  if (plan.conflicts.length) out.push(`note: ${plan.conflicts.length === 1 ? "open conflict" : "open conflicts"} ${plan.conflicts.slice(0, 10).join(", ")} would be approved: an approved open conflict lowers the confidence ring of the claims it names. Leave ${plan.conflicts.length === 1 ? "it" : "them"} out with --except if that is not wanted`);
  for (const x of plan.notes.slice(0, 5)) out.push(`note: ${x}`);
  out.push(n ? `dry run: ${o.file} not written. To approve ${n === 1 ? "it" : "these"}: ${o.again}` : `no change`);
  return out;
}
