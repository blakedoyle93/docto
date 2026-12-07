// Author mode 5c: turn one typed instruction into at most 3 edit ops, using the user's own signed-in `claude -p`.
// The model only ever returns JSON ops. It never writes markdown into the file and never gets file access;
// the ops are checked against OPS and dry-run through runOp, and the viewer's Apply path writes them.
import { approvalLeak } from "./approval-leak.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OPS, previewChange, runOp } from "./edit.js";
import { runBinary, type Runner } from "./claude-cli.js";
import { parseDoc } from "./parse.js";
import { reviewItemsFor } from "./lint.js";
import { CMD } from "./brand.js";
import type { Doc } from "./records.js";

export const INSTRUCT_TIMEOUT_MS = 60_000;
export const MAX_INSTRUCTION_CHARS = 1_000;
const MAX_PROMPT_CHARS = 24_000;
const MAX_OPS = 3;

export interface PlannedOp { op: string; args: Record<string, string> }
export type InstructResult = { ok: true; ops: PlannedOp[]; diff: string; /** What the ops did that was not asked for by name (an approval taken back). */ notes: string[] } | { ok: false; status: number; errors: string[] };

export const SYSTEM = `You edit a structured research document by choosing edit operations. Reply with ONE JSON value and nothing else: either {"op": "...", "args": {...}} or a JSON array of at most ${MAX_OPS} such objects. No prose, no code fences.
All args values are strings. Ops and args (required first, optional after "|"):
- add-chart: section, x, y, unit, caption, csv (header row then rows, rows separated by the two characters \\n) | after, kind (bar|line|dot|stacked|area; stacked and area stack the series columns on y), series (kind stacked or area only: more number columns of the same csv, same unit, comma separated, up to 3, no negatives; stacked needs it; not with compare), depth, audience, compare (a second number column of the same csv, same unit, drawn behind), compare-label, overlay (a second number column on its own scale, drawn as a line), overlay-label, overlay-unit, n (the csv column of sample sizes, whole numbers; a column called n is read without it), min-n (a whole number: a bar with a smaller n is hatched), annotations (up to 6 rows "x-label | text" separated by the two characters \\n; each x-label must be a row of the csv)
- add-diagram: section, caption, source (Mermaid) | after, depth
- add-flow: section, caption, source (our flow subset, see below) | after, depth
- add-sequence: section, caption, source (see below) | after, depth
- add-timeline: section, caption, source (see below) | after, depth
- add-mock: section, caption, start, body | after, depth
- add-summary: section, lens (po|eng|visual), text | after, depth
- add-note: section, text | after, depth, audience, tone (info|warn|tip: a callout). Plain writing that is not a claim: no evidence.
- add-claim: section, text | after, depth, audience, evidence ("source|text", also writes an evidence record for the claim)
- add-evidence: for (claim id from the outline), text | src, section, after, depth, audience
- add-decision: section, text | after, depth, audience, date (YYYY-MM-DD), by (who decided, plain text), state (proposed|made|superseded|rejected), source (slack|ticket|notion|verbal|meeting|email), url (https link, needs source), supersedes (id of the decision it replaces)
- log-decision: text, by | date, source, url, supersedes, section (a decision taken after the doc was written; date defaults to today, source to verbal, section to the superseded decision's)
- add-conflict: between ("id-a,id-b", the two records that disagree), text | section, after, depth
- add-problem: section, text (the customer's own words, at most 1200 characters, never reworded), source (slack|email|meeting|ticket|call|other) | url (https link), from (who said it, plain text), date (YYYY-MM-DD), questions (follow-up questions still to ask, one per row), depth, audience (lands first in its section; at most one per document)
- add-impact: section, who (who is affected), count (whole number), unit (what is counted) | of (the total, whole number, count must not be above it), source (where the number comes from), confidence (1 to 5), text (a short note), after, depth, audience (numbers must come from the document or the instruction, never invented)
- add-options: section, criteria ("effort | risk | undo", 1 to 6 names), rows (2 to 4 rows separated by the two characters \\n, each "KEY | Title | value | value | value" with one value per criterion; a row may end "| decision=<id>" naming a decision in the outline) | chosen (the key of the winning row), caption, after, depth, audience
- add-figure: section, src (an image file that already sits next to the document, a relative path such as assets/name.png; png, jpg, webp or gif, never svg, never a URL, never ..), alt (what the image shows) | caption, hotspots (up to 12 rows separated by the two characters \\n, each "x,y,label" with x and y in percent of the image), after, depth, audience (only when the instruction names the file; never guess a path)
- add-risk: section, text | after, depth, audience
- add-term: section, text | after, depth, audience
- add-goal: section, text | after, depth, audience
- add-action: section, text (the task) | owner (plain text), due (YYYY-MM-DD), state (open|done|blocked, default open), after, depth, audience
- add-assumption: section, text (what is taken as true) | state (unchecked|holds|broken, default unchecked), after, depth, audience (point evidence at it with add-evidence for=<its id>)
- add-requirement: section, text (what the work must do) | priority (must|should|could), state (open|met|dropped, default open), after, depth, audience
- add-answer: section, text | cites (ids of the records it relies on, space separated; each must be in the outline), after, depth, audience
- add-section: id, title | after
- move-record: id | before, after, section
- move-section: id | before, after, first, last
- delete: id (removes one record; refused while any other record links to it, so delete the dependents first, in the same list, before it)
- set: id, key, value. key is (depth|status|audience|refs|ticket-status|text; on a decision also date|decided_by|state|source|url|supersedes), value (refs is a space-separated list; a ticket in it is written ticket:provider:ID@https://... with provider linear|jira|github-issue and the link taken from the instruction, never guessed; ticket-status is the status text to show on that ticket, as given, never looked up; text replaces the whole body of one record, newlines as the two characters \\n, and is not for chart, diagram, flow, sequence, timeline or mock)
  Changing an approved record's text or what it states (confidence, state, decided_by, source, url, supersedes, between) puts it back to status=pending, and the preview says so. You never approve and never keep an approval: do not set status to approved and do not send keep-status; editing approved text returns it to pending for the person to approve.
- set-doc: key (status|created|shared), value (status is researching|decided|built|shipped|archived, the others YYYY-MM-DD)
Flow source: first line "flowchart LR" (or TD), then lines like A[Box] -->|label| B{Decision}. Shapes: [box], (round), {diamond}, ([pill]). Optional "subgraph Title" ... "end" groups, and "link NODE record-id" opens a record from a node (the record id must be in the outline). Optional "NODE kind=person" (or service, database, queue, external) draws a small icon in that box. Rows are separated by the two characters \\n. Use add-flow for backend or data flows, add-diagram for anything else.
Sequence source: first line "participants A, B, C" (2 to 8 names: letters, digits, _ or -), then lines "A->>B: label", "B-->>A: reply", "Note over A,B: text" and optional "link A record-id" (record id from the outline). Labels are 80 characters or fewer, no angle brackets, at most 40 messages. Rows are separated by the two characters \\n. Use add-sequence for who-calls-whom over time.
Timeline source: one row per line "YYYY-MM-DD | label | optional text" (also YYYY-MM or YYYY), at most 30 rows, label 80 characters or fewer, no angle brackets. Rows are separated by the two characters \\n. Use add-timeline for dated milestones. Only use dates the document states.
To put a new add-* block at the top of its section, send "first": "1" and no "after". "after" and "before" are record ids from the outline, "section" is a section id. Use only ids that appear in the outline. Text args (text, evidence) are plain prose, rows separated by the two characters \\n, never a line starting with ::: and no code fences. Claims and evidence must state only what the document or the instruction says. New records default to depth=detail. A decision's date, name and link must come from the instruction or the document, never invented. Invented numbers are not allowed: only chart values that the document itself states. Leave out optional args you do not need, never send empty strings. If the instruction cannot be done with these ops, reply {"error": "short reason"}.`;

/** What the model is shown of a doc: its sections and one line a record. Never a file path. */
export function outlineOf(doc: Doc): string {
  const lines = ["Sections:", ...doc.sections.map((s) => `- ${s.id}: ${s.title}`), "", "Records (id | type | section | depth | status | start of text):"];
  for (const r of doc.records) {
    const text = (r.caption ?? r.body ?? "").replace(/\s+/g, " ").slice(0, 140);
    lines.push(`- ${r.id} | ${r.type} | ${r.section} | ${r.depth} | ${r.status} | ${text}`);
  }
  return lines.join("\n");
}

function outline(source: string, file: string): string | null {
  const { doc, errors } = parseDoc(source, file);
  return errors.length ? null : outlineOf(doc);
}

/** Roughly what one call sends, in tokens (four characters a token): the fixed prompt, the outline and the text. For the cost line a page shows before any call. */
export function estimateTokens(doc: Doc, textChars = 0): number {
  return Math.ceil((SYSTEM.length + outlineOf(doc).length + textChars) / 4 / 100) * 100;
}

/** Pulls the first JSON value out of the reply, tolerating a code fence the model should not have added. */
function parseReply(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(t);
}

export async function planInstruct(instruction: string, source: string, file: string, bin: string, run: Runner = runBinary, limits: { /** Longest instruction taken. */ chars?: number; /** Most ops the model may return. */ ops?: number; /** A narrower rule for what the model may send: the reason it is refused, or null. Run before anything is tried. */ check?: (ops: PlannedOp[]) => string | null } = {}): Promise<InstructResult> {
  const maxChars = limits.chars ?? MAX_INSTRUCTION_CHARS;
  const maxOps = limits.ops ?? MAX_OPS;
  const system = maxOps === MAX_OPS ? SYSTEM : SYSTEM.replace(`at most ${MAX_OPS} such objects`, `at most ${maxOps} such objects`);
  const text = instruction.trim();
  if (!text) return { ok: false, status: 400, errors: ["type an instruction first"] };
  if (text.length > maxChars) return { ok: false, status: 400, errors: [`instruction is over ${maxChars} characters`] };
  const ol = outline(source, file);
  if (ol === null) return { ok: false, status: 422, errors: [`the doc has parse errors, fix them first (${CMD} check)`] };
  const prompt = `${ol}\n\nInstruction:\n${text}`;
  if (prompt.length > MAX_PROMPT_CHARS) return { ok: false, status: 413, errors: ["the doc outline is too large to send, shorten the instruction or the doc"] };

  // Empty cwd so the CLI does not read a repo CLAUDE.md; no tools, no MCP, no saved session. Doc text only, no file paths.
  // The model sometimes answers in prose or truncates; retry once on unparseable JSON only (a CLI failure is not retried).
  let parsed: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const cwd = await mkdtemp(join(tmpdir(), `${CMD}-instruct-`));
    let reply: string;
    try {
      const out = await run(bin, ["-p", "--output-format", "json", "--system-prompt", system, "--tools", "", "--strict-mcp-config", "--no-session-persistence"], prompt, cwd, INSTRUCT_TIMEOUT_MS);
      let data: { result?: unknown; is_error?: boolean } | null = null;
      try {
        data = JSON.parse(out);
      } catch {
        data = null;
      }
      if (!data || data.is_error || typeof data.result !== "string") return { ok: false, status: 502, errors: ["The claude CLI reply was not understood. Is it signed in? Run: claude"] };
      reply = data.result;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return { ok: false, status: 502, errors: ["The claude CLI was not found on PATH."] };
      return { ok: false, status: 502, errors: ["The claude CLI failed or timed out (60s)."] };
    } finally {
      await rm(cwd, { recursive: true, force: true }).catch(() => {});
    }
    try {
      parsed = parseReply(reply);
      break;
    } catch {
      if (attempt === 1) return { ok: false, status: 422, errors: ["The model did not return valid JSON twice, nothing changed. Try rephrasing."] };
    }
  }
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof (parsed as { error?: unknown }).error === "string") {
    return { ok: false, status: 422, errors: [`The model declined: ${(parsed as { error: string }).error}`] };
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (list.length === 0 || list.length > maxOps) return { ok: false, status: 422, errors: [`The model returned ${list.length} ops, the limit is ${maxOps}.`] };

  const ops: PlannedOp[] = [];
  for (const item of list) {
    const o = item as { op?: unknown; args?: unknown };
    if (!o || typeof o !== "object" || typeof o.op !== "string") return { ok: false, status: 422, errors: ["The model reply had an item without an op."] };
    if (!(OPS as readonly string[]).includes(o.op)) return { ok: false, status: 422, errors: [`The model asked for an unknown op "${o.op.slice(0, 40)}", rejected.`] };
    // Models often pad optional args with "" or null; an empty after/before would be read as a record id.
    const args: Record<string, string> = {};
    if (o.args && typeof o.args === "object") for (const [k, v] of Object.entries(o.args as Record<string, unknown>)) if (v !== "" && v !== null && v !== undefined) args[k] = v as string;
    ops.push({ op: o.op, args });
  }

  const refused = limits.check?.(ops);
  if (refused) return { ok: false, status: 422, errors: [`The model's reply was not taken: ${refused}`] };

  // A model never approves and never keeps an approval: no status=approved in any spelling, no keep-status, no approval stamp or template mark.
  for (const o of ops) {
    const a = o.args;
    const key = typeof a.key === "string" ? a.key : "";
    const bad = Object.keys(a).some((k) => ["keep-status", "keepStatus", "approved_by", "approved_on", "template", "approval", "includeTemplates", "include-templates"].includes(k))
      || ["approved_by", "approved_on", "template"].includes(key)
      || (a.status !== undefined && String(a.status) !== "pending" && String(a.status) !== "draft")
      || (key === "status" && o.op === "set" && String(a.value) !== "pending" && String(a.value) !== "draft");
    if (bad) return { ok: false, status: 422, errors: ["The model's reply was not taken: an instruction cannot approve, keep an approval, or write who approved. Approving is the person's own click."] };
  }
  // Dry run the whole chain in memory; the first failure stops it and nothing is written.
  let cur = source;
  const notes: string[] = [];
  for (const [i, o] of ops.entries()) {
    const res = runOp(cur, file, o.op, o.args, { attached: (id) => reviewItemsFor(file, id) });
    if (!res.ok) return { ok: false, status: 422, errors: [`Step ${i + 1} (${o.op}) would not apply:`, ...res.errors] };
    cur = res.source;
    notes.push(...(res.notes ?? []));
  }
  // Whatever got past the checks above, the doc the chain leaves has no newly approved or stamped record and no approved record rewritten (and the replay stamps nothing, so this preview is what is written).
  const leak = approvalLeak(source, cur, file);
  if (leak) return { ok: false, status: 422, errors: [`The model's reply was not taken: ${leak}`] };
  return { ok: true, ops, notes, diff: previewChange(source, cur) + (notes.length ? `\n${notes.join("\n")}` : "") };
}
