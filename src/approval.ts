// Who approved a record and when: written beside status=approved by `set`, shown by the viewer, taken off when the
// record goes back to pending. Docs without the two attributes read exactly as before.
import { spawnSync } from "node:child_process";
import { CMD } from "./brand.js";
import { NAME_BAD, isDate } from "./decisions.js";
import type { Doc, DocRecord } from "./records.js";
import { fenceMap } from "./fences.js";

export const APPROVED_BY = "approved_by";
export const APPROVED_ON = "approved_on";
/** What `set status=approved` writes with the status. `by` may be empty (nobody could be named): then only the day is written. */
export interface Approval { by: string; on: string }

/** git's user.name for the folder, or "" (no git, no name set). */
export function gitUserName(cwd: string = process.cwd()): string {
  const r = spawnSync("git", ["config", "user.name"], { cwd, encoding: "utf8", timeout: 3000 });
  return r.status === 0 && typeof r.stdout === "string" ? r.stdout : "";
}

const UNSEEN = new RegExp("[\"\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]", "g");
/** One line of at most 80 characters. Marks that change how a name reads without being seen go; what could be markup or end an attribute becomes a space. Used on write and on read. */
export const cleanName = (s: string | undefined): string => (s ?? "").replace(UNSEEN, "").replace(new RegExp(NAME_BAD.source, "g"), " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();

/**
 * The name an approval is written under: --by, else git's user.name, else $USER, else nobody. One line of at most 80
 * characters with nothing that could end an attribute or open a record.
 */
export function approver(by: string | undefined, env: Record<string, string | undefined> = process.env, git: () => string = gitUserName): string {
  if (cleanName(by)) return cleanName(by);
  let name = "";
  try { name = cleanName(git()); } catch { name = ""; }
  return name || cleanName(env.USER) || cleanName(env.USERNAME);
}

/** "Approved by Dana on 2026-12-07" for an approved record that says who; "" for every other record. */
export function approvalLine(r: Pick<DocRecord, "status" | "extra">): string {
  if (r.status !== "approved") return "";
  const by = cleanName(r.extra?.[APPROVED_BY]);
  const on = r.extra?.[APPROVED_ON];
  const day = on && isDate(on) ? ` on ${on}` : "";
  // A copy made with --no-approvers keeps the day and not the name.
  return by ? `Approved by ${by}${day}` : day ? `Approved${day}` : "";
}

/**
 * The one line the doc's header says in place of a stamp on every record: "Approved by NAME, 7 Dec 2026". Only when every
 * record a reader can see (hidden ones aside) is approved and has the same approver; the day is the latest of them. With no names at all (a copy
 * made with --no-approvers) it is the day alone. Mixed names, or some named and some not: "".
 */
export function docApprovalLine(doc: Pick<Doc, "records">, fmt: (iso: string) => string): string {
  const shown = doc.records.filter((r) => r.visibility !== "hidden");
  // Say nothing about approval while any record a reader can see is not approved: the line would read as covering them.
  if (!shown.length || shown.some((r) => r.status !== "approved")) return "";
  const live = shown;
  const names = new Set(live.map((r) => cleanName(r.extra?.[APPROVED_BY])));
  if (names.size !== 1) return "";
  const days = live.map((r) => r.extra?.[APPROVED_ON] ?? "").filter((d) => d && isDate(d)).sort();
  const day = days.length ? fmt(days[days.length - 1] as string) : "";
  const by = [...names][0] as string;
  if (by) return `Approved by ${by}${day ? `, ${day}` : ""}`;
  return day ? `Approved ${day}` : "";
}

/** What share and library say about the names in the copies they write. `where`: "the shared page" or "the library's pages". */
export const approversNote = (where: string): string => `Approval stamps (approved by NAME on DAY, the name taken from --by, git user.name or $USER) are included in ${where}.`;
export const NO_APPROVERS_NOTE = "Approval stamps in the shared page give the day only: the names were left out (--no-approvers).";
/** True when a doc's source has an approver's name on some record. */
export const hasApprovers = (doc: Pick<Doc, "records"> & Partial<Pick<Doc, "verified">>): boolean => !!doc.verified?.by || doc.records.some((r) => r.status === "approved" && !!r.extra?.[APPROVED_BY]);

/**
 * The source with approved_by taken off every record's opening line (approved_on stays): what share and library
 * draw from under --no-approvers. Only the copy: the file is not written. A line inside a code fence is text and stays.
 */
export function withoutApprovers(source: string): string {
  if (!source.includes(`${APPROVED_BY}=`) && !/^verified_by:/m.test(source)) return source;
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  let lines = source.split(/\r?\n/);
  // The doc's verifier is a name too: its frontmatter line goes, the days stay ("Checked 9 Dec 2026, next check ...").
  const fmEnd = lines[0]?.trim() === "---" ? lines.indexOf("---", 1) : -1;
  if (fmEnd > 0) lines = lines.filter((l, i) => !(i > 0 && i < fmEnd && /^verified_by:/.test(l)));
  const { inside } = fenceMap(lines);
  const re = new RegExp(`\\s${APPROVED_BY}=("[^"]*"|[^\\s}]+)`, "g");
  return lines.map((l, i) => (!inside[i] && /^\s*:{3,}[\w-]+\{.*\}\s*$/.test(l) ? l.replace(re, "") : l)).join(nl);
}

/** What an author is told while nothing in the doc is approved yet; "" once one record is, or when there are none. */
export function pendingHint(doc: Pick<Doc, "records">, file = "<file.md>"): string {
  if (!doc.records.length || doc.records.some((r) => r.status !== "pending")) return "";
  return `Everything here is pending review. Approve with \`${CMD} approve ${file} --all-pending\` (it previews first and prints the line that applies it).`;
}
