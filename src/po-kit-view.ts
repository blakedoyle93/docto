// The PO kit as a reader sees it: the quiet state row under an action, assumption or requirement, and the doc's status
// line under its title. Pure and built from the records alone. Nothing here reads the clock (an overdue action is a lint
// finding, where the day is passed in) and nothing here says "approved" for the doc: only a record's own status does.
import { shortDate } from "./decisions.js";
import { statusCountsFor, type StatusCount } from "./doc-types.js";
import type { Doc, DocRecord } from "./records.js";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const word = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/**
 * The one line under the text of an action, assumption or requirement (P2, P6): the state shape, then the type word
 * (left out where the section title already says it), the state word (never the review status), then what the record
 * names, middle dots between. "Action · Blocked · Sam, support · due 14 Dec 2026", "Requirement · Must · Open",
 * "Assumption · Unchecked". Owner and priority need no field label: a name and "Must" explain themselves. Empty for every other type.
 */
export function kitMetaHtml(r: DocRecord, secTitle = ""): string {
  const kind = r.action ? "a" : r.assumption ? "s" : r.requirement ? "r" : "";
  if (!kind) return "";
  const st = (r.action?.state ?? r.assumption?.state ?? r.requirement?.state) as string;
  const typeWord = word(r.type);
  const parts: string[] = [];
  if (!secTitle.toLowerCase().includes(r.type)) parts.push(`<span class="kit-t">${typeWord}</span>`);
  if (r.requirement?.priority) parts.push(`<span class="kit-f kit-p kit-p-${r.requirement.priority}"><span class="kit-v">${word(r.requirement.priority)}</span></span>`);
  parts.push(`<span class="kit-w">${word(st)}</span>`);
  if (r.action?.owner) parts.push(`<span class="kit-f kit-o"><span class="kit-v">${esc(r.action.owner)}</span></span>`);
  if (r.action?.due) parts.push(`<span class="kit-f kit-d">due <time datetime="${esc(r.action.due)}">${esc(shortDate(r.action.due, true))}</time></span>`);
  const dot = `<span class="kit-dot" aria-hidden="true"> · </span>`;
  return `<p class="kit kit-state kit-${kind} kit-s-${st}" data-kit="${r.type}"><i aria-hidden="true"></i>${parts.join(dot)}</p>`;
}

/** The counts a doc's status line can show, from its records only: a record a reader cannot see (hidden) is not counted, the same rule as the pending count beside it. */
export function statusCounts(doc: Doc): Record<StatusCount, number> & { records: number } {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  return {
    records: live.length,
    pending: live.filter((r) => r.status !== "approved").length,
    actions: live.filter((r) => r.action?.state === "open").length,
    assumptions: live.filter((r) => r.assumption?.state === "unchecked").length,
    requirements: live.filter((r) => r.requirement?.state === "open").length,
  };
}

const ALL_APPROVED = "All records approved";

const PARTS: Record<StatusCount, (n: number) => string> = {
  pending: (n) => `${n} pending`,
  actions: (n) => `${n} open ${n === 1 ? "action" : "actions"}`,
  assumptions: (n) => `${n} unchecked ${n === 1 ? "assumption" : "assumptions"}`,
  requirements: (n) => `${n} open ${n === 1 ? "requirement" : "requirements"}`,
};

/** Blocked actions and broken assumptions a reader can see. They are never left out of the line, whatever a doc type's registry entry lists: a line that reads all-clear beside one would be false. */
function attention(doc: Doc): { blocked: number; broken: number } {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  return { blocked: live.filter((r) => r.action?.state === "blocked").length, broken: live.filter((r) => r.assumption?.state === "broken").length };
}

/** True when something visible is blocked or broken: no all-clear and no "Approved by" line may sit beside it. */
export const needsAttention = (doc: Doc): boolean => { const a = attention(doc); return a.blocked + a.broken > 0; };

/** The parts of the line: blocked and broken first (every doc type), then the registry's counts in its order, a zero left out. "All records approved" only when nothing is pending, blocked or broken (and no counted open work is left); nothing when the doc has no record a reader can see. */
function statusParts(doc: Doc): string[] {
  const c = statusCounts(doc);
  if (!c.records) return [];
  const a = attention(doc);
  const head = [
    ...(a.blocked ? [`${a.blocked} blocked ${a.blocked === 1 ? "action" : "actions"}`] : []),
    ...(a.broken ? [`${a.broken} broken ${a.broken === 1 ? "assumption" : "assumptions"}`] : []),
  ];
  // Pending is never left out either: a registry entry that forgot it still says so.
  const listed = statusCountsFor(doc.type);
  const keys = listed.includes("pending") || c.pending === 0 ? listed : (["pending", ...listed] as typeof listed);
  const parts = [...head, ...keys.filter((k) => c[k] > 0).map((k) => PARTS[k](c[k]))];
  return parts.length ? parts : [ALL_APPROVED];
}

/** The import's own hidden record (import.ts SOURCE_ID) carries the day and, for a Notion export, from=notion. */
const IMPORT_ID = "import-source";
/** "Imported from Notion, 11 Dec 2026", then "11 statements without a source" while any claim a reader can see has no evidence and no refs. Empty for a doc that was not imported. */
export function importParts(doc: Doc): string[] {
  const src = doc.records.find((r) => r.id === IMPORT_ID);
  const day = src?.extra?.imported;
  if (!src || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const supported = new Set(doc.records.filter((r) => r.type === "evidence" && r.for).map((r) => r.for));
  const bare = doc.records.filter((r) => r.type === "claim" && r.visibility !== "hidden" && !supported.has(r.id) && !r.refs?.length).length;
  return [`Imported${src.extra.from === "notion" ? " from Notion" : ""}, ${shortDate(day, true)}`, ...(bare ? [`${bare} ${bare === 1 ? "statement" : "statements"} without a source`] : [])];
}

/** "1 blocked action, 3 pending, 2 open actions, 1 unchecked assumption, 4 requirements open", as plain text. */
export const statusLineText = (doc: Doc): string => statusParts(doc).join(", ");

/**
 * The header's one status slot, under the meta row on every doc and on both pages (R4-1; P9, P12, P25): what is left to
 * review ("38 to review") or the all-clear ("All 38 approved", with the one approver and day folded in when there is one),
 * then blocked, broken and open counts, where an imported doc came from, and the doc-level check stamp ("Checked by Sam
 * 9 Dec 2026, next check 9 Mar 2027"), which is never worded as record approval. Each part holds together, so a wrap falls
 * between parts. The groups are the meta row's pattern (R5-5): a group that does not fit drops to its own line whole, and
 * its separator dot is drawn in the gap before it, so a dot never ends a line. Empty when there is nothing to say.
 */
export function statusLineHtml(doc: Doc, /** "Approved by NAME, DAY" (approval.ts docApprovalLine): folded into the all-clear. */ approval = "", /** The check stamp (refresh.ts verifiedLine) and whether its review day has passed. */ verified?: { text: string; due: boolean }): string {
  const c = statusCounts(doc);
  const all = `All ${c.records} approved${approval ? approval.replace(/^Approved by /, " by ").replace(/^Approved /, ", ") : ""}`;
  const counts = statusParts(doc).map((p) => p === ALL_APPROVED ? all : p.replace(/^(\d+) pending$/, "$1 to review"));
  // The approver line only exists when every visible record is approved and nothing is blocked or broken: say it even when open work hides the all-clear.
  if (approval && !counts.includes(all)) counts.unshift(all);
  const lead = importParts(doc);
  const groups: string[] = [];
  if (counts.length) groups.push(`<span class="sl-g">${counts.map((p, i) => `<span class="sl-p">${esc(p)}${i < counts.length - 1 ? "," : ""}</span>`).join(" ")}</span>`);
  if (lead.length) groups.push(`<span class="sl-g">${lead.map((p, i) => `<span class="sl-p">${esc(p)}${i < lead.length - 1 ? "," : ""}</span>`).join(" ")}</span>`);
  if (verified) groups.push(`<span class="sl-g sl-p doc-ver${verified.due ? " doc-ver-due" : ""}">${esc(verified.text)}</span>`);
  if (!groups.length) return "";
  return `<div class="doc-sl" id="doc-sl" role="group" aria-label="Where this doc stands"><p class="sl-t">${groups.join(" ")}</p></div>`;
}

export const KIT_CSS = `
.rbody>.kit,.kit{display:block;margin:6px 0 10px;color:var(--graphite);font:500 var(--t2)/1.45 var(--sans);font-variant-numeric:lining-nums}
.kit>i{display:inline-block;vertical-align:-1px;margin-right:7px;width:10px;height:10px;box-sizing:border-box;border:1.5px solid var(--brand);background:none}
.kit-s>i{border-radius:50%}
.kit-s-done>i,.kit-s-holds>i,.kit-s-met>i{background:var(--brand)}
.kit-s-blocked>i,.kit-s-broken>i{width:12px;height:12px;vertical-align:-2px;border:2px solid var(--ink);background:repeating-linear-gradient(135deg,var(--ink) 0 1.5px,transparent 1.5px 4px)}
.kit-w{color:var(--brand);font-weight:600;white-space:nowrap}
.kit-s-blocked .kit-w,.kit-s-broken .kit-w{color:var(--ink);font-weight:700}
.kit-s-dropped .kit-w{text-decoration:line-through}
.kit-t,.kit-f{white-space:nowrap}
.kit-v{color:var(--ink);font-weight:500}
.kit-p-must .kit-v{font-weight:700}
.kit-p-could .kit-v{color:var(--graphite)}
.doc-sl{margin:4px 0 0;max-width:var(--measure)}
.sl-t{display:flex;flex-wrap:wrap;gap:0 var(--s4);margin:0;overflow:clip;color:var(--graphite);font:500 var(--t2)/1.5 var(--serif);font-variant-numeric:lining-nums}
.sl-g{position:relative;min-width:0}
.sl-g+.sl-g::before{content:"\\00b7" / "";position:absolute;left:-10px}
.sl-p{white-space:nowrap}
@media (max-width:699px){.kit-o{white-space:normal}}
`;
