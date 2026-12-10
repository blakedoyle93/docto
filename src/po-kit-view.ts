// The PO kit as a reader sees it: the quiet state row under an action, assumption or requirement, and the doc's status
// line under its title. Pure and built from the records alone. Nothing here reads the clock (an overdue action is a lint
// finding, where the day is passed in) and nothing here says "approved" for the doc: only a record's own status does.
import { shortDate } from "./decisions.js";
import { statusCountsFor, type StatusCount } from "./doc-types.js";
import type { Doc, DocRecord } from "./records.js";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const word = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** The row under the text of an action, assumption or requirement: its own state word (never the review status), then what the record names. Empty for every other type. */
export function kitMetaHtml(r: DocRecord): string {
  const state = (kind: string, s: string) => `<span class="kit-state kit-${kind} kit-s-${s}"><i aria-hidden="true"></i><span class="kit-w">${word(s)}</span></span>`;
  const field = (k: string, v: string) => `<span class="kit-f"><span class="kit-k">${k}</span> <span class="kit-v">${v}</span></span>`;
  let row = "";
  if (r.action) {
    row = state("a", r.action.state)
      + (r.action.owner ? field("Owner", esc(r.action.owner)) : "")
      + (r.action.due ? field("Due", `<time datetime="${esc(r.action.due)}">${esc(shortDate(r.action.due, true))}</time>`) : "");
  } else if (r.assumption) {
    row = state("s", r.assumption.state);
  } else if (r.requirement) {
    row = (r.requirement.priority ? `<span class="kit-f kit-p kit-p-${r.requirement.priority}"><span class="kit-k">Priority</span> <span class="kit-v">${word(r.requirement.priority)}</span></span>` : "")
      + state("r", r.requirement.state);
  }
  return row ? `<p class="kit" data-kit="${r.type}">${row}</p>` : "";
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

const PARTS: Record<StatusCount, (n: number) => string> = {
  pending: (n) => `${n} pending`,
  actions: (n) => `${n} open ${n === 1 ? "action" : "actions"}`,
  assumptions: (n) => `${n} unchecked ${n === 1 ? "assumption" : "assumptions"}`,
  requirements: (n) => `${n} ${n === 1 ? "requirement" : "requirements"} open`,
};

/** Blocked actions and broken assumptions a reader can see. They are never left out of the line, whatever a doc type's registry entry lists: a line that reads all-clear beside one would be false. */
function attention(doc: Doc): { blocked: number; broken: number } {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  return { blocked: live.filter((r) => r.action?.state === "blocked").length, broken: live.filter((r) => r.assumption?.state === "broken").length };
}

/** True when something visible is blocked or broken: no all-clear and no "Approved by" line may sit beside it. */
export const needsAttention = (doc: Doc): boolean => { const a = attention(doc); return a.blocked + a.broken > 0; };

/** The parts of the line: blocked and broken first (every doc type), then the registry's counts in its order, a zero left out. "All records reviewed" only when nothing is pending, blocked or broken (and no counted open work is left); nothing when the doc has no record a reader can see. */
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
  return parts.length ? parts : ["All records approved"];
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

/** The line under the title, the same in every lens (it sits outside the lens content). Each part holds together, so a wrap falls between parts, never inside "2 requirements open". The wrapper carries the padding and the text sits one element in: --edge is in ch, which a 14px line would resolve smaller than the title's. */
export function statusLineHtml(doc: Doc, noPending = false): string {
  // The page says pending once, in its review count beside the title; this line then leaves it out (and is left out when that was all it said).
  const parts = statusParts(doc).filter((p) => !noPending || !/^\d+ pending$/.test(p));
  // An imported doc says once where it came from and how many statements still have no source (P25), ahead of the counts, parts set apart by a middle dot.
  const lead = importParts(doc);
  if (!parts.length && !lead.length) return "";
  const text = [
    ...lead.map((p, i) => `<span class="sl-p">${esc(p)}${i < lead.length - 1 || parts.length ? " ·" : ""}</span>`),
    ...parts.map((p, i) => `<span class="sl-p">${esc(p)}${i < parts.length - 1 ? "," : ""}</span>`),
  ].join(" ");
  return `<div class="doc-sl" id="doc-sl" role="group" aria-label="Where this doc stands"><p class="sl-t">${text}</p></div>\n`;
}

export const KIT_CSS = `
.kit{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px;margin:0 0 10px;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans);font-variant-numeric:lining-nums}
.kit-state{display:inline-flex;align-items:baseline;gap:7px;color:var(--brand);font-weight:600;white-space:nowrap}
.kit-state i{flex:none;align-self:center;width:10px;height:10px;box-sizing:border-box;border:1.5px solid currentColor;background:none}
.kit-s i{border-radius:50%}
.kit-s-done i,.kit-s-holds i,.kit-s-met i{background:currentColor}
.kit-s-blocked i,.kit-s-broken i{background:linear-gradient(135deg,transparent 38%,currentColor 38%,currentColor 62%,transparent 62%)}
.kit-s-blocked,.kit-s-broken{color:var(--ink);font-weight:700}
.kit-s-dropped .kit-w{text-decoration:line-through}
.kit-f{white-space:nowrap}
.kit-k{color:var(--graphite);font-weight:500}
.kit-v{color:var(--ink);font-weight:600}
.kit-p-must .kit-v{font-weight:700}
.kit-p-could .kit-v{color:var(--graphite);font-weight:500}
.doc-sl{margin:0;padding:var(--s3) var(--edge) 0}
.sl-t{margin:0;color:var(--graphite);font:500 var(--t2)/1.5 var(--serif);font-variant-numeric:lining-nums}
.sl-p{white-space:nowrap}
@media (max-width:699px){.kit{gap:4px 12px}.kit-f{white-space:normal}}
`;
