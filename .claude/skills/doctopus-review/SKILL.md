---
name: doctopus-review
description: Use for any UI/UX review of a Doctopus page or component (ui-designer, critic, ux-designer, coordinator). Runs the whole-page pass first (redundancy scan, every control traced to what it writes, "does it need to be there"), then the component checks against principles.md. Not for code review of a diff.
---

# Doctopus UI review

Blake should not have to call out repetition or duplicate controls. A per-component review cannot see them, so every review starts with the whole page.

## 1. Whole-page pass (before any component)
On one author page and one reader page, at 1440:
1. Run `node scripts/redundancy-scan.cjs <author-url> <reader-url>` (uses local or global Playwright). Paste its output into the review. No shell in your role: the coordinator runs it and puts the output in your brief.
2. Every **repeated text** hit (P25): move it to doc level, mark only the exception, or justify in one line why each record needs it.
3. Every **action row and per-record control** (P26): trace each to what it writes (kind in `src/ask-core.ts`, route in `src/server.ts`, op in `src/edit.ts`). Two that write the same thing are one finding, even if the labels differ.
4. Ask of every visible element at rest: **does it need to be there?** If removing it loses nothing a reader or author needs at that moment, it goes or folds.
5. Compare author and reader: the same fact in two words is a P9 finding.

## 2. Component pass
Judge against `docs/research/2026-12-11-iterative-review/principles.md` (P1-P26) and DESIGN.md. Evidence tag per finding: observed (shot), code (file:line), predicted. Shots at 390 and 1440, light and dark.

## 3. Rulings that bind (check before proposing)
PLAN.md, the ledger (`docs/research/2026-12-11-iterative-review/LEDGER.md`), and these Blake rulings: no visible edit chrome or hint text; one simple view, detail folds out in place; no per-record sign-off prompt; writer deletes own comment only; risky records show a diff before apply (PLAN.md:162). A pick that undoes one is dropped, not argued.

## 4. Output
Findings ranked, each with severity, S/M/L, principle. A coverage table of what was not seen. The scan output and the control trace go in an appendix.
