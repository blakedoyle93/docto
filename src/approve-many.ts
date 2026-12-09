// Approve several records in one edit: the plan and the write, for `docto approve` and the MCP approve_many tool.
// Each record is approved by the same call `set <id> status=approved` makes, so the stamp (who, when) and every rule
// that comes with an approval (a decision that supersedes another, the doc's own checks) are the single approve's.
// No pattern is run over user text: ids are compared as strings and the doc is read by the parser.
import { setAttr } from "./edit.js";
import { parseDoc } from "./parse.js";
import { formatError, isPlaceholder, recordTitle } from "./records.js";
import { CMD } from "./brand.js";
import { createHash } from "node:crypto";
import type { Approval } from "./approval.js";
import { figuresDigest, imageChangedIds, loadFigureSet, reviewStatus, unshownIds, type FigureSet } from "./figure.js";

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
  /** The doc's figures as already loaded for this request (loadFigureSet of `src`): the stamps are for those bytes. Read once here when absent. */
  figures?: FigureSet;
}

/** Control and invisible-line characters out of anything echoed back, so a mistyped id cannot write to the terminal. */
export const safe = (t: string, max = 70): string => t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export interface Line { id: string; type: string; title: string }

export type ApprovePlan =
  | { ok: true; source: string; /** The first record approved (the undo label). */ id: string; approve: Line[]; /** Open conflicts among them: approving one makes it count in the rings of the claims it names. */ conflicts: string[]; /** Named records that were already approved: left as they are. */ already: string[]; /** Pending placeholders left out (allPending only). */ templates: string[]; /** Waiting figures whose image is not on the page, left out (allPending only): nobody saw them. */ unshown: string[]; notes: string[] }
  | { ok: false; errors: string[] };

const line = (r: { id: string; type: string }, title: string): Line => ({ id: r.id, type: r.type, title: safe(title) });
const fail = (...errors: string[]): ApprovePlan => ({ ok: false, errors });

/**
 * What a preview binds the apply to: the file as read, the records it chose (so --except and --include-templates are in it), who approves (so a
 * preview "by X" cannot be applied as Y), and the images its figures show (figure.ts figuresDigest: an image overwritten after the list was
 * shown is not approved unseen). A doc with no figure hashes as before.
 */
export function planBase(src: string, ids: readonly string[], by: string, file: string, figures?: FigureSet): string {
  const h = createHash("sha1").update(src).update("\0").update([...ids].sort().join("\n")).update("\0").update(by);
  const figs = figures ? figuresDigest(figures) : shownFigures(src, file);
  if (figs) h.update("\0").update(figs);
  return h.digest("hex");
}

/** The doc's figures as `src` reads, loaded once; empty when it has no figure or does not parse. */
export function figuresOf(src: string, file: string): FigureSet {
  if (!src.includes("figure")) return new Map();
  const p = parseDoc(src, file);
  return p.errors.length ? new Map() : loadFigureSet(p.doc, file);
}

/** figuresDigest of the doc as `src` reads, "" when it has no figure or does not parse. */
export function shownFigures(src: string, file: string): string {
  return figuresDigest(figuresOf(src, file));
}

/** The one line for a run that has nothing to approve. */
export function nothingLine(plan: { templates: string[]; unshown?: string[] }, file: string): string {
  if (plan.unshown?.length && !plan.templates.length) return `nothing to approve in ${file}: ${unshownLine(plan.unshown)}`;
  return plan.templates.length
    ? `nothing to approve in ${file}: every pending record is template text nobody has written yet (${plan.templates.slice(0, 10).map((x) => safe(x, 200)).join(", ")}${plan.templates.length > 10 ? `, and ${plan.templates.length - 10} more` : ""}). Replace it, or approve it on purpose with --include-templates`
    : `nothing to approve in ${file}: nothing is pending`;
}

const unshownLine = (ids: string[]): string => `${ids.length === 1 ? "figure" : "figures"} ${ids.slice(0, 20).map((x) => safe(x, 200)).join(", ")}${ids.length > 20 ? `, and ${ids.length - 20} more` : ""} left out: ${ids.length === 1 ? "its image is" : "their images are"} not on the page (run ${CMD} check to see why). Fix the file, look at it, then approve it by name`;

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
  // An approved figure whose image changed since (figure.ts) is drawn as waiting for review: approving it again stamps the bytes it shows now.
  // Every image is read once, here or by the caller: the stamps below are for these bytes.
  const figures = o.figures ?? loadFigureSet(doc, file);
  const changed = imageChangedIds(doc, file, figures);
  const waiting = (r: (typeof doc.records)[number]) => reviewStatus(r, changed) === "pending";
  const approve: Line[] = [];
  const already: string[] = [];
  const templates: string[] = [];
  const unshown: string[] = [];
  if (o.allPending) {
    // A figure whose image is not on show cannot be approved (edit.ts): left out and named, like template text, so it holds up nothing else.
    const off = unshownIds(doc, figures);
    for (const r of doc.records) {
      if (!waiting(r) || skip.has(r.id)) continue;
      if (isPlaceholder(r) && !o.includeTemplates) { templates.push(r.id); continue; }
      if (off.has(r.id)) { unshown.push(r.id); continue; }
      approve.push(line(r, recordTitle(r)));
    }
  } else {
    const held: string[] = [];
    for (const id of new Set(o.ids)) {
      const r = byId.get(id)!;
      if (reviewStatus(r, changed) === "approved") { already.push(id); continue; }
      if (isPlaceholder(r) && !o.includeTemplates) { held.push(id); continue; }
      approve.push(line(r, recordTitle(r)));
    }
    if (held.length) return fail(`${held.map((x) => `"${safe(x)}"`).join(", ")} ${held.length === 1 ? "is" : "are"} template text nobody has written yet: replace it first, or approve it anyway with --include-templates. Nothing approved`);
  }
  if (!approve.length) return { ok: true, source: src, id: "", approve, conflicts: [], already, templates, unshown, notes: [] };
  let source = src;
  const notes: string[] = [];
  for (const l of approve) {
    const res = setAttr(source, file, { id: l.id, key: "status", value: "approved", approval: o.approval, figures, ...(o.includeTemplates ? { includeTemplates: true } : {}) });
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
  return { ok: true, source, id: (approve[0] as Line).id, approve, conflicts, already, templates, unshown, notes: [...new Set(notes)] };
}

/** The lines a dry run prints: what would be approved (the first 40), what is left alone, and how to apply it. */
export function previewApprove(plan: Extract<ApprovePlan, { ok: true }>, o: { file: string; by: string; on: string; again: string }): string[] {
  const n = plan.approve.length;
  const out: string[] = [];
  if (n) {
    out.push(`Would approve ${n} record${n === 1 ? "" : "s"} in ${o.file}${o.by ? `, by ${o.by}` : ""} on ${o.on}:`);
    for (const l of plan.approve.slice(0, 40)) out.push(`  ${safe(l.id, 200)}  ${l.type}  ${l.title}`);
    if (n > 40) out.push(`  ... and ${n - 40} more`);
  } else out.push(nothingLine(plan, o.file));
  if (plan.already.length) out.push(`${plan.already.slice(0, 20).map((x) => safe(x, 200)).join(", ")}${plan.already.length > 20 ? `, and ${plan.already.length - 20} more` : ""}: already approved, left as ${plan.already.length === 1 ? "it is" : "they are"} (who and when kept)`);
  if (n && plan.templates.length) out.push(`Skipped ${plan.templates.length} template placeholder${plan.templates.length === 1 ? "" : "s"} (text nobody has written yet): ${plan.templates.slice(0, 20).map((x) => safe(x, 200)).join(", ")}${plan.templates.length > 20 ? `, and ${plan.templates.length - 20} more` : ""}. ${CMD} approve ... --include-templates approves them too`);
  if (n && plan.unshown.length) out.push(`Skipped ${unshownLine(plan.unshown)}`);
  if (plan.conflicts.length) out.push(`note: ${plan.conflicts.length === 1 ? "open conflict" : "open conflicts"} ${plan.conflicts.slice(0, 10).map((x) => safe(x, 200)).join(", ")} would be approved: an approved open conflict lowers the confidence ring of the claims it names. Leave ${plan.conflicts.length === 1 ? "it" : "them"} out with --except if that is not wanted`);
  for (const x of plan.notes.slice(0, 5)) out.push(`note: ${x}`);
  out.push(n ? `dry run: ${o.file} not written. To approve ${n === 1 ? "it" : "these"}: ${o.again}` : `no change`);
  return out;
}
