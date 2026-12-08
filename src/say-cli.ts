// `docto say <folder> --doc F --to <id> --stage heard|transcribing|reading|editing|asking|done [--text T]`: the agent tells the
// author's page what it is doing. One sanitized line is appended to <folder>/.docto/live/<doc>.jsonl. Display text only.
import { lstatSync, realpathSync } from "node:fs";
import { CMD } from "./brand.js";
import { LIVE_STAGES, SAY_ASK_MAX, SAY_TEXT_MAX, SAY_TO_MAX, appendSay, makeSay } from "./live.js";
import { locate } from "./mcp.js";
import { plainMsg } from "./records.js";
import { watchable } from "./watch.js";

export const SAY_HELP = `${CMD} say <folder> --doc F --to <note-or-walkthrough-id> --stage ${LIVE_STAGES.join("|")} [--text T]   Tell the author's page what you are doing (a short status line, shown as text). Text is cut to ${SAY_TEXT_MAX} characters, to to ${SAY_TO_MAX}. --stage asking asks the author one question (--text is the question, up to ${SAY_ASK_MAX} characters): end your turn; the answer arrives as a note with to = this id`;

const FLAGS = new Set(["--doc", "--to", "--stage", "--text"]);

/** Say one line to the doc's live status. Shared by the command and the MCP tool: the answer never holds a path. */
export function say(folder: string, doc: string, to: unknown, stage: unknown, text?: unknown): { ok: true; to: string; stage: string } | { ok: false; error: string } {
  let root: string;
  try {
    root = realpathSync.native(folder);
    if (!lstatSync(root).isDirectory()) throw new Error("not a folder");
  } catch {
    return { ok: false, error: "that is not a folder it can read" };
  }
  if (!watchable(root)) return { ok: false, error: "that folder is not one it will use (a home folder, a root, or a place that holds keys or secrets)" };
  const d = locate(root, doc);
  if (!d.ok) return { ok: false, error: plainMsg(d.error.split(root).join(".")) };
  const m = makeSay({ to, stage, ...(text !== undefined ? { text } : {}) });
  if (!m.ok) return m;
  try {
    appendSay(d.abs, m.line);
  } catch (e) {
    return { ok: false, error: plainMsg((e as Error).message.split(root).join(".")) };
  }
  return { ok: true, to: m.line.to, stage: m.line.stage };
}

export function sayCmd(args: string[]): number {
  const pos: string[] = [];
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (!a.startsWith("--")) { pos.push(a); continue; }
    if (!FLAGS.has(a) || flags.has(a)) { process.stderr.write(`${CMD} say: ${FLAGS.has(a) ? "repeated" : "unknown"} flag ${plainMsg(a).slice(0, 40)}\n`); return 1; }
    const v = args[i + 1];
    if (v === undefined) { process.stderr.write(`${CMD} say: ${a} needs a value\n`); return 1; }
    flags.set(a, v);
    i++;
  }
  const doc = flags.get("--doc");
  if (pos.length !== 1 || doc === undefined) {
    process.stderr.write(`${CMD} say needs a folder and --doc: ${CMD} say <folder> --doc F --to <id> --stage <${LIVE_STAGES.join("|")}> [--text T]\n`);
    return 1;
  }
  const r = say(pos[0] as string, doc, flags.get("--to"), flags.get("--stage"), flags.get("--text"));
  if (!r.ok) { process.stderr.write(`${CMD} say: ${r.error}\n`); return 1; }
  process.stdout.write(`${JSON.stringify({ ok: true, to: r.to, stage: r.stage })}\n`);
  return 0;
}
