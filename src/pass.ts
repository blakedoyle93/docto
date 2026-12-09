// One pass over a doc: parse, check, draw. `check` and `build` both run exactly this, under one deadline, so they
// cannot disagree about a file: what one refuses the other refuses, with the same line. `check` prints the warnings
// and drops the page; `build` writes the page.
import { ENV_PREFIX } from "./brand.js";
import { BudgetError, commandBudget, withBudget } from "./limits.js";
import { lintDoc, type LintWarning } from "./lint.js";
import { asReviewed, imageChangedIds } from "./figure.js";
import { parseDoc } from "./parse.js";
import type { Doc, ParseError } from "./records.js";
import { renderDoc, type RenderAssets } from "./render.js";
import { lintDocRefs, loadDocRefs, type DocRefOptions } from "./cite-doc.js";

export interface DocPass {
  doc: Doc;
  errors: ParseError[];
  warnings: LintWarning[];
  /** The built page, or null when there are errors. */
  html: string | null;
}

const EMPTY: Doc = { title: "Untitled", sections: [], records: [] };

/**
 * `assets` loads what the page embeds (figure files) once the doc is parsed; it runs inside the deadline too.
 * Never throws on any text: over the deadline, or out of stack, is one error.
 */
export function docPass(source: string, file: string, opts: { budgetMs?: number; assets?: (doc: Doc) => RenderAssets; /** Today as YYYY-MM-DD, for the overdue lint. The caller reads the clock: a pass never does. */ today?: string; /** Where doc: refs may reach and how their pages are linked (cite-doc.ts). Default: the doc's own folder, no link. */ docRefs?: DocRefOptions } = {}): DocPass {
  const ms = opts.budgetMs ?? commandBudget();
  const stopped = (message: string): DocPass => ({ doc: EMPTY, errors: [{ file, line: 1, message }], warnings: [], html: null });
  try {
    return withBudget(() => {
      const { doc, errors } = parseDoc(source, file);
      if (errors.length > 0) return { doc, errors, warnings: [], html: null };
      // The records other docs lend this one (doc: refs) are read here, once, for the check and the page alike.
      const docRefs = loadDocRefs(doc, file, opts.docRefs);
      // The check reads review state as the page shows it: a figure whose image changed since it was approved is not reviewed (figure.ts).
      const seen = asReviewed(doc, imageChangedIds(doc, file));
      const warnings = docRefs.size ? [...lintDoc(seen, opts.today, docRefs), ...lintDocRefs(doc, docRefs)].sort((a, b) => a.line - b.line) : lintDoc(seen, opts.today);
      const html = renderDoc(doc, undefined, { docRefs, ...(opts.assets?.(doc) ?? {}), ...(opts.today ? { today: opts.today } : {}), standalone: true, simple: true });
      return { doc, errors, warnings, html };
    }, ms);
  } catch (e) {
    if (e instanceof BudgetError) return stopped(`reading, checking and drawing this doc took longer than ${ms.toLocaleString("en-US")} ms and was stopped (time budget). A doc this size normally takes well under a second: look for one very large record, list or paragraph. A very large doc on a busy machine can need longer: ${ENV_PREFIX}_BUDGET_MS=<milliseconds> allows it`);
    if (e instanceof RangeError) return stopped("markup in this doc is nested too deeply to check and draw (ran out of stack)");
    throw e;
  }
}
