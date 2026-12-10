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
- Ledger committed and pushed with the r1-integrations merge (main 13fefc5). Lane r1-integrations cleaned up.
- Pick R2-A: lane r1-records started from main 13fefc5 (brief lane-r1-records.md; review-AB-critic.md items 1-6).
- review-CD.md (partial coverage, turn cap): top 6 = drawings clip/shrink with no scroll cue; one shared player (R1 pick A); mock inline not sticky rail (R2 pick A); uppercase labels + solid fills -> 14px sentence case; drawn-record title printed twice; schema at 390 cut/empty column. Not reviewed: record graph (no page shows it), mock press-trace, click-through, neighbour highlight.
- Seen by the reviewer: a theme picked via Menu reverted to light after reload on 4844/4854. Check after r1-page lands (theme follows OS until picked; the pick must persist).
- Critic second read on review-CD running -> review-CD-critic.md. C+D build lane waits for a free slot (r1-page, r1-records building).
- Blake input 07:23: guided gap cards' striped background is polarising. Fixed directly (src/guide-client.ts): no fill, dashed amber border stays, label sentence case 600. main ed592cd, pushed. Shots docs/render-check/gap-cards/.
- Critic second read on C+D: review-CD-critic.md (0 approve, 4 amend, 2 reject). R1-A rejected (would undo benchmark pick 7); reverse taken: sequence adopts the flow's list-as-playback. R2-A rejected (side mock is a Blake ruling, Present needs it); amended: sticky only when alone in its section.
- Pick R2-B (Claude, reversible): lane r2-drawn builds critic build list 1-7. Brief /private/tmp/claude-501/s/169641876521/scratchpad/lane-r2-drawn.md. Starts when a build slot frees.
- Needs Blake (queued, low priority): fold step lists? top-to-bottom flow on screen under 700px? drop the 0.72 fit scale?
- Batches E+F review running (ui-designer fable, 30-turn budget told up front) -> review-EF.md. New scratch fixtures: walk/pokit/seat-holds.md (PO kit + answer) on 4855, Notion import on 4856.
- review-EF.md in (top 6: Notion import raw output; PO kit meta rows; 'No source' x11 on import; guided steps chrome; impact tiles; figure in dark/390). Reviewer had no grep; critic second read running to check Blake rulings.
- Critic second read on E+F: review-EF-critic.md (6 amend; Blocked-amber rejected per PLAN.md:436; R2-B rejected, live preview is a Blake pick).
- Pick R2-C (Claude, reversible): lane r2-framing builds EF build list 1-8. Picks: import maps callouts/toggles to notes/folds (builder spec, no Blake ruling); Blocked stays bold ink; "No source" moves under the sentence, not hidden; impact ring unchanged (Blake q); no R1-B hoist. Brief scratchpad/lane-r2-framing.md (session 169641876521). Starts after r1-records merges (both touch render.ts).
- Needs Blake (queued): impact ring at 3-5 of 5 and on reader pages, like claims? Hoist a doc's question + approved answer above section 1?
- r1-page LANE DONE (not yet merged; shots in its docs/render-check/r1-page/ to check at 390/1440 first).
- review-GH.md (partial, ~half rendered): top = blur shows raw source diff (@@ line 28, :::claim) instead of saving (pick: save on blur, Undo toast as safety; needs Blake-ruling check in PLAN.md); no single-record sign-off (pick: stepper in the list); Undo toast copy/size at 390; paragraph rewraps on click; comment thread far from anchor; dashed amber rule missing on pending records (DESIGN.md drift). Not seen: image paste, ask, forced colours, code block, reader 4841, move/rename/delete, reply/resolve/delete own comment, dark, 320: needs a second pass.
