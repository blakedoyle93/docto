// `docto refs <doc.md> --list [--json]`: every ref, ticket, figure still and code citation in a doc with its kind, the
// day it was last checked and its age, oldest first, so an agent's refresh pass needs no parsing. A row is stale by
// exactly the rule check uses (refsAge and capturedAge in refresh.ts; lint rules refs-stale and figure-stale).
// Read-only, and Docto fetches nothing.
import { CMD } from "./brand.js";
import { citationWords, parseCitation } from "./cite-shape.js";
import { pinnedDay } from "./decisions.js";
import { envVar } from "./env.js";
import { LIMITS } from "./limits.js";
import { readRegular } from "./out-file.js";
import { parseDoc } from "./parse.js";
import { evidenceSource, refName } from "./reader.js";
import { formatError, plainMsg, type Doc } from "./records.js";
import { capturedAge, refsAge, stillWords } from "./refresh.js";

export interface RefRow {
  /** The record it is on. */
  record: string;
  /** A ref kind (github, notion, slack, ticket, doc, link), figure for a dated still, cite for a code citation, or record for refs-checked on a record that holds none of those. */
  kind: string;
  /** What a chip calls it: "Linear ENG-412", "Figma frame", "src/a.ts, lines 3 to 9". */
  name: string;
  /** The https link, when it has one. */
  href?: string;
  /** Ticket only: ticket-status as written (never fetched). */
  status?: string;
  /** YYYY-MM-DD it was last checked (refs-checked; captured for a still). Absent: never checked. */
  checked?: string;
  /** Whole days since checked, on today. */
  days?: number;
  /** True exactly when check raises `rule` on this record. */
  stale: boolean;
  rule?: "refs-stale" | "figure-stale";
  /** A nudge for the refresh pass. */
  hint?: string;
}

const PR_HINT = "a PR here has no status: write it as ticket:github-issue:#N@https://github.com/owner/repo/pull/N so the chip carries one";

/** The rows, oldest check first; rows never checked last; doc order within a day. */
export function refRows(doc: Doc, today?: string): RefRow[] {
  const rows: RefRow[] = [];
  for (const r of doc.records) {
    const before = rows.length;
    const age = refsAge(r, doc, today);
    const dated = age ? { checked: age.day, ...(today ? { days: age.days } : {}), stale: age.stale, ...(age.stale ? { rule: "refs-stale" as const } : {}) } : { stale: false };
    for (const f of r.refs ?? []) {
      const hint = f.kind === "github" && /\/(pull|issues)\/\d+/.test(f.href) ? PR_HINT : undefined;
      rows.push({ record: r.id, kind: f.kind, name: refName(f), ...(f.href ? { href: f.href } : f.path ? { href: f.target } : {}), ...(f.status ? { status: f.status } : {}), ...dated, ...(hint ? { hint } : {}) });
    }
    if (r.type === "evidence") {
      const p = parseCitation(evidenceSource(r));
      if (p.kind === "cite") rows.push({ record: r.id, kind: "cite", name: citationWords(p.cite), ...dated });
    }
    if (r.figure && (r.figure.url || r.figure.captured)) {
      const still = capturedAge(r.figure, doc, today);
      rows.push({
        record: r.id, kind: "figure", name: stillWords({ url: r.figure.url }) || "Still", ...(r.figure.url ? { href: r.figure.url } : {}),
        ...(still ? { checked: still.day, ...(today ? { days: still.days } : {}), stale: still.stale, ...(still.stale ? { rule: "figure-stale" as const } : {}) } : { stale: false }),
      });
    }
    // refs-checked on a record that holds no ref, citation or still: check still dates it, so the list shows it.
    if (age && rows.length === before) rows.push({ record: r.id, kind: "record", name: "refs-checked", ...dated });
  }
  const order = new Map(rows.map((x, i) => [x, i]));
  return rows.sort((a, b) => {
    if ((a.checked === undefined) !== (b.checked === undefined)) return a.checked === undefined ? 1 : -1;
    if (a.checked !== b.checked && a.checked !== undefined && b.checked !== undefined) return a.checked < b.checked ? -1 : 1;
    return (order.get(a) as number) - (order.get(b) as number);
  });
}

/** One line per row, plain text: stale first word when check calls it stale. Doc text is passed through plainMsg. */
export function rowLine(x: RefRow): string {
  const when = x.checked ? `checked ${x.checked}${x.days !== undefined ? `, ${x.days} ${x.days === 1 ? "day" : "days"} ago` : ""}` : "never checked";
  const parts = [x.stale ? `STALE (${x.rule})` : "ok", when, x.kind, plainMsg(x.record), plainMsg(x.name) + (x.status ? ` (${plainMsg(x.status)})` : ""), ...(x.href ? [plainMsg(x.href)] : [])];
  return parts.join("  ") + (x.hint ? `\n    hint: ${x.hint}` : "");
}

/** `docto refs <doc.md> [--list] [--json]`. Rows on stdout (one JSON line with --json); a count on stderr. */
export function refsCmd(args: string[], io: { out?: (s: string) => void; err?: (s: string) => void } = {}): number {
  const out = io.out ?? ((s: string) => { process.stdout.write(s); });
  const err = io.err ?? ((s: string) => { process.stderr.write(s); });
  let file: string | undefined;
  let json = false;
  for (const a of args) {
    if (a === "--list") continue;
    if (a === "--json") json = true;
    else if (a.startsWith("-") && a.length > 1) { err(`unknown flag ${plainMsg(a).slice(0, 40)}\n`); return 1; }
    else if (file === undefined) file = a;
    else { err(`${CMD} refs needs exactly one file\n`); return 1; }
  }
  if (!file) { err(`usage: ${CMD} refs <doc.md> --list [--json]\n`); return 1; }
  const clock = pinnedDay(envVar("NOW"));
  if ("error" in clock) { err(`${clock.error}\n`); return 1; }
  const read = readRegular(file, LIMITS.docChars * 4);
  if (!read.ok) { err(`Cannot read ${plainMsg(file)}: ${read.error}\n`); return 1; }
  const { doc, errors } = parseDoc(read.text, file);
  if (errors.length) {
    for (const e of errors.slice(0, 20)) err(`${formatError(e)}\n`);
    err(`${errors.length} error${errors.length === 1 ? "" : "s"}, nothing listed\n`);
    return 1;
  }
  const rows = refRows(doc, clock.day);
  if (json) out(`${JSON.stringify({ today: clock.day, staleAfterDays: doc.refsStaleDays ?? null, rows })}\n`);
  else for (const x of rows) out(`${rowLine(x)}\n`);
  const stale = rows.filter((x) => x.stale).length;
  err(`${rows.length} ${rows.length === 1 ? "row" : "rows"}, ${stale} stale\n`);
  return 0;
}
