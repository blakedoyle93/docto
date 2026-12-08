// Getting an agent going on a doc: the next step an empty doc's check prints, and `docto setup claude`, which writes
// the MCP config and installs the skills into a project. Local files only: no network, no keys, no credentials.
import { CMD } from "./brand.js";
import { isPlaceholder, type Doc } from "./records.js";

/** One word of a command line, quoted for a POSIX shell when it needs it. Text from a doc never goes into a line unquoted. */
export const shellWord = (w: string): string => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\\''")}'`);

/** The skill that guides an agent through gathering sources and writing a doc. */
export const INTAKE_SKILL = "doctopus-intake";

/**
 * What to do next with a doc that has nothing written in it yet (no records, or only template placeholders), or null.
 * `person`: a line for the terminal, with a command to run (every doc-derived word quoted). `agent`: a line for a tool answer.
 */
export function emptyDocNext(doc: Doc, who: "person" | "agent", file = "doc.md"): string | null {
  const real = doc.records.filter((r) => !isPlaceholder(r));
  if (real.length > 0) return null;
  const only = doc.records.length > 0 ? "only template placeholders" : "no records yet";
  if (who === "agent") {
    return `This doc has ${only}. Follow the ${INTAKE_SKILL} skill: ask the person what is missing for each record type, gather their sources, write pending records (batch_edit or add_record), run check again, then tell them the gaps. Never approve.`;
  }
  const section = doc.sections[0]?.id;
  const add = section ? `${CMD} add claim ${shellWord(file)} --section ${shellWord(section)} --text '...'` : `${CMD} add section ${shellWord(file)} --id problem --title Problem`;
  return `Next: this doc has ${only}. Ask your agent to fill it with the ${INTAKE_SKILL} skill (${CMD} setup claude <docs-folder> installs it and the MCP server), or write the first record yourself: ${add}`;
}
