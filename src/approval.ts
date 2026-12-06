// Who approved a record and when: written beside status=approved by `set`, shown by the viewer, taken off when the
// record goes back to pending. Docs without the two attributes read exactly as before.
import { spawnSync } from "node:child_process";
import { CMD } from "./brand.js";
import { NAME_BAD, isDate } from "./decisions.js";
import type { Doc, DocRecord } from "./records.js";

export const APPROVED_BY = "approved_by";
export const APPROVED_ON = "approved_on";
/** What `set status=approved` writes with the status. `by` may be empty (nobody could be named): then only the day is written. */
export interface Approval { by: string; on: string }

/** git's user.name for the folder, or "" (no git, no name set). */
export function gitUserName(cwd: string = process.cwd()): string {
  const r = spawnSync("git", ["config", "user.name"], { cwd, encoding: "utf8", timeout: 3000 });
  return r.status === 0 && typeof r.stdout === "string" ? r.stdout : "";
}

/**
 * The name an approval is written under: --by, else git's user.name, else $USER, else nobody. One line of at most 80
 * characters with nothing that could end an attribute or open a record.
 */
export function approver(by: string | undefined, env: Record<string, string | undefined> = process.env, git: () => string = gitUserName): string {
  // Marks that change how a name reads without being seen (direction overrides, zero-width) go; what could be markup or end an attribute becomes a space.
  const unseen = new RegExp("[\"\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]", "g");
  const bad = new RegExp(NAME_BAD.source, "g");
  const clean = (s: string | undefined) => (s ?? "").replace(unseen, "").replace(bad, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  if (clean(by)) return clean(by);
  let name = "";
  try { name = clean(git()); } catch { name = ""; }
  return name || clean(env.USER) || clean(env.USERNAME);
}

/** "Approved by Dana on 2026-12-07" for an approved record that says who; "" for every other record. */
export function approvalLine(r: Pick<DocRecord, "status" | "extra">): string {
  const by = r.extra?.[APPROVED_BY];
  if (r.status !== "approved" || !by) return "";
  const on = r.extra?.[APPROVED_ON];
  return `Approved by ${by}${on && isDate(on) ? ` on ${on}` : ""}`;
}

/** What an author is told while nothing in the doc is approved yet; "" once one record is, or when there are none. */
export function pendingHint(doc: Pick<Doc, "records">, file = "<file.md>"): string {
  if (!doc.records.length || doc.records.some((r) => r.status !== "pending")) return "";
  return `Everything here is pending review. Approve with \`${CMD} set ${file} --all-pending status=approved\` or per record in author mode (More, then Status).`;
}
