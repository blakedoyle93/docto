# Iterative review ledger (2026-12-11)

Blake: "multiple iterative reviews and changes ... overall UI/UX, each component, all functionality we wanted, work with Slack, Notion, Linear etc. ... continuously for the day." Claude takes picks (he defers; reversible), logs them here.

## Round 0: discovery (read-only, parallel)
- journey.md: overall journey audit, 390 + 1440 (ux-designer, fable)
- completeness.md: planned vs built vs broken (investigator)
- integrations.md: Slack, Notion, Linear, Jira, GitHub, Figma, Google Docs, Confluence, Loom (researcher)
- components.md: inventory of every component and feature surface with a fixture that shows it (scout)

## Picks and builds
(appended per round)

### Blake input (2026-12-11 06:45): "Is this right? Yes / Fix it" on every pending record
He is unsure it adds value (screenshot: two prose records each carrying the full prompt row + dashed rule). Correction 06:50: Blake is NOT asking to remove it, only to weigh its value. Input I1 (not a pick): the review of the approval/pending component must question whether the per-record row earns its space (options: keep, quieter, hover/focus only, record-surface Approve + Sign off list), then pick with evidence.

### Blake input (06:55): use impeccable + research on what makes great UI/UX
Method for every component round: (1) research pass first, written once to `principles.md` (what makes great reading/doc/editor UI: references from Notion, Linear, Stripe docs, Arc, iA Writer, Readwise, Craft, Apple HIG, NN/g heuristics, Refactoring UI; tag [web]/[mobbin]); (2) each component review runs the `impeccable` skill (critique/audit/polish modes) against principles.md and the live render at 390/1440; (3) picks cite which principle they serve.

## Round 1 (rollover 56)
- Peer overlap check: "Docto components, today and proposed" is a 2026-12-08 showcase fixture; the fable-review.md files are old wave-build reviews in /private/tmp scratchpads. No live peer component review today, nothing to fold.
- Walk servers on main f4330b6 (scratch copies): 4844 author, 4841 reader, 4842 library, 4845 guided. `docto start` on an empty folder exits with a hint and serves nothing (completeness #1 confirmed on main).
- Seen while starting servers: `new --guided` in a non-git folder prints "checkpoints are off for guided.md: the doc cannot be watched". The wording is alarming and unclear; check it in the first-run review.
- Running: principles.md (ui-designer, fable), journey re-walk on main (qa-engineer).
- Pick R1-A (Claude, reversible): build the integration items that don't depend on Blake's open ticket question first: 6 source enum, 2 announce --slack, 4 refs --list, 5 link: ref, 3 Notion export flavor, plus the PLAN ref-kind drift. Kelpi lane r1-integrations. Critic on the parser changes (link:, source enum).
- Lane B (page UX) waits for the journey re-walk so its picks rest on main, not stale builds.
- principles.md written (24 principles; most violated: P20 system theme, P9 one review word, P6 menu choices, P15 resolved threads, P21 launcher motion).
- journey.md re-walked on main (partial: library, approve/sign off/undo, resolved cards not covered; those go to component batches). Shots copied to shots/walk-*.png; the misnamed reader shots renamed journey-4800author-*.
- I1 is moot: "Is this right? Yes / Fix it" was removed in cb938ab (Slice E, R1 = B). Blake's screenshot came from an older build on 4800.
- Pick R1-B (Claude, reversible), lane r1-page: start page for `docto start` with no doc; Share row offers Page/Markdown/Zip downloads on served pages; one review word "approved" (replaces "signed off"); reader comment count fix; Menu in 3 groups (Feedback/Doc/View), Undo and Guided hidden when idle; theme follows the OS until picked; name prompt retest.
- Needs Blake: launcher idle float + 24s hop (P21 says nothing moves while you read; DESIGN.md says intended).
- Drift to fold into component rounds: uppercase 12px labels against DESIGN.md's sentence case (src/reader.ts:471+), --r 4px against 2px, measure 58ch against 62ch, .sec-more 30px target.
- Component round 1, batches A+B: review-AB.md (ui-designer, fable). Keep: evidence, options table, verify line. Fix: claim ring, code citation, cross-doc quote, decision record, change log chip. Rethink: refs chips, trail view, conflict record. Top 6 fixes sent to the critic for a second read before lane C builds them.
- Fixture gaps for round 2: no-source claim, excerpt-on citation, GitHub ref.
- For lane r1-page or batch K: the launcher covers an opened quote at 390.
- Critic second read on A+B: review-AB-critic.md (1 approve, 5 amend, 0 reject). Trail stays as a one-line index of every dated decision (it is where all "since"/Changed/Replaced links land). Pick R1-C: lane r1-records builds the amended list, cut from main after r1-integrations merges (both touch the ref chips in render.ts).
- r1-integrations LANE DONE (6 commits, 24 tests). Critic running on the parser and escaping changes before merge.

## Round 2 (rollover 57)
- Watchers re-armed for r1-integrations FIX1 and r1-page LANE DONE.
- Batches C+D (drawn records: diagram, flow, sequence, graph, chart, timeline, schema, mock) review running: ui-designer (fable) -> review-CD.md. Extra scratch servers 4852 doctopus-research, 4853 problem-doc, 4854 reap-mock (author, main f4330b6).
- r1-integrations FIX1 verified (escaper repros escaped, homograph chip shows punycode, pings neutralised, hostile --link refused, 38 lane tests, tsc green). Merged to main bb93f1f.
