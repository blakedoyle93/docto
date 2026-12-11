// `docto actions <doc.md> [--unfiled] [--json]`: the doc's action and requirement records with the ticket each is
// filed as. --unfiled keeps the ones still to do (an action not done, a requirement neither met nor dropped) that
// have no ticket: ref, so an agent can file them through the person's own Linear, Jira or GitHub connector and write
// the ref back with set. Read-only, and Docto fetches nothing: a ticket status is what the author or agent wrote.
import { CMD } from "./brand.js";
import { LIMITS } from "./limits.js";
import { readRegular } from "./out-file.js";
import { parseDoc } from "./parse.js";
import { formatError, isPlaceholder, plainMsg, type Doc, type DocRecord } from "./records.js";

export interface ActionTicket {
  provider: string;
  /** The ticket's own key, as written (ENG-412). */
  id: string;
  href: string;
  /** ticket-status as written, never fetched. */
  status?: string;
}

export interface ActionRow {
  id: string;
  type: "action" | "requirement";
  /** The record's state word: open, done or blocked (action); open, met or dropped (requirement). */
  state: string;
  /** Review status (pending, approved, draft): pending text has not been read by a person yet. */
  review: string;
  owner?: string;
  due?: string;
  priority?: string;
  label?: string;
  /** The record's whole text, for the ticket's description. */
  text: string;
  line: number;
  tickets: ActionTicket[];
}

/** Still to do: an action that is not done, a requirement neither met nor dropped. Lint action-no-ticket uses the same rule. */
export function stillToDo(r: DocRecord): boolean {
  if (r.action) return r.action.state !== "done";
  if (r.requirement) return r.requirement.state === "open";
  return false;
}

/** Filed: it holds at least one ticket: ref. */
export const filed = (r: DocRecord): boolean => (r.refs ?? []).some((f) => f.kind === "ticket");

/** Rows in doc order. unfiled: only records still to do with no ticket, never template placeholders. */
export function actionRows(doc: Doc, opts: { unfiled?: boolean } = {}): ActionRow[] {
  const rows: ActionRow[] = [];
  for (const r of doc.records) {
    if (r.type !== "action" && r.type !== "requirement") continue;
    if (opts.unfiled && (!stillToDo(r) || filed(r) || isPlaceholder(r))) continue;
    const tickets = (r.refs ?? []).filter((f) => f.kind === "ticket").map((f) => ({ provider: f.provider as string, id: f.id as string, href: f.href, ...(f.status ? { status: plainMsg(f.status) } : {}) }));
    rows.push({
      id: r.id, type: r.type, state: r.action?.state ?? r.requirement?.state ?? "open", review: r.status,
      ...(r.action?.owner ? { owner: plainMsg(r.action.owner) } : {}), ...(r.action?.due ? { due: r.action.due } : {}),
      ...(r.requirement?.priority ? { priority: r.requirement.priority } : {}), ...(r.label ? { label: plainMsg(r.label) } : {}),
      text: plainMsg(r.body.trim()), line: r.line, tickets,
    });
  }
  return rows;
}

/** One line per row, plain text: id, type, state, owner, due, the tickets (or "no ticket"), first words. */
export function actionLine(x: ActionRow): string {
  const words = x.text.replace(/\s+/g, " ").trim();
  const first = words.length > 70 ? `${words.slice(0, 69)}…` : words;
  const who = [x.owner ? `owner ${x.owner}` : "", x.due ? `due ${x.due}` : "", x.priority ?? ""].filter(Boolean);
  const tickets = x.tickets.length ? x.tickets.map((t) => `${t.provider}:${t.id}${t.status ? ` (${t.status})` : ""}`).join(", ") : "no ticket";
  return [plainMsg(x.id), x.type, x.state, ...who, tickets, first].join("  ");
}

/** `docto actions <doc.md> [--unfiled] [--json]`. Rows on stdout (one JSON line with --json); a count on stderr. */
export function actionsCmd(args: string[], io: { out?: (s: string) => void; err?: (s: string) => void } = {}): number {
  const out = io.out ?? ((s: string) => { process.stdout.write(s); });
  const err = io.err ?? ((s: string) => { process.stderr.write(s); });
  let file: string | undefined;
  let json = false;
  let unfiled = false;
  for (const a of args) {
    if (a === "--json") json = true;
    else if (a === "--unfiled") unfiled = true;
    else if (a.startsWith("-") && a.length > 1) { err(`unknown flag ${plainMsg(a).slice(0, 40)}\n`); return 1; }
    else if (file === undefined) file = a;
    else { err(`${CMD} actions needs exactly one file\n`); return 1; }
  }
  if (!file) { err(`usage: ${CMD} actions <doc.md> [--unfiled] [--json]\n`); return 1; }
  const read = readRegular(file, LIMITS.docChars * 4);
  if (!read.ok) { err(`Cannot read ${plainMsg(file)}: ${read.error}\n`); return 1; }
  const { doc, errors } = parseDoc(read.text, file);
  if (errors.length) {
    for (const e of errors.slice(0, 20)) err(`${formatError(e)}\n`);
    err(`${errors.length} error${errors.length === 1 ? "" : "s"}, nothing listed\n`);
    return 1;
  }
  const rows = actionRows(doc, { unfiled });
  if (json) out(`${JSON.stringify({ unfiled, rows })}\n`);
  else for (const x of rows) out(`${actionLine(x)}\n`);
  const noTicket = rows.filter((x) => x.tickets.length === 0).length;
  err(unfiled ? `${rows.length} unfiled\n` : `${rows.length} ${rows.length === 1 ? "record" : "records"}, ${noTicket} with no ticket\n`);
  return 0;
}
