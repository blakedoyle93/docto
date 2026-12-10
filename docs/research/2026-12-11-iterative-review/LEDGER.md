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

## Round 2 (rollover 58)
- r1-page checked (Share download route: fixed path regex, no input path, host+origin checks apply; theme pick persists per 6-picked shots; dot-over-Menu shot predates the z 10 fix). Merged and pushed with the ledger (main 27cb0bd). Lane cleaned up.
- Lane r2-drawn started from main 27cb0bd (brief scratchpad/lane-r2-drawn.md, copied to session 680751555281 scratchpad).
- Critic second read on review-GH running -> review-GH-critic.md (checks blur/save and sign-off against PLAN.md).
- Critic second read on G+H: review-GH-critic.md (save-on-blur option A and sign-off stepper would undo PLAN.md:162/:33 and cb938ab; dashed amber rule removed on purpose, DESIGN.md:51 stale). Pick R2-D (Claude, reversible): lane r2-editing builds its 9-item list, item 7 amended to "approved" (r1-page's word). Starts after r1-records merges (author-client.ts, reader.ts overlap). Brief lane-r2-editing.md in session 680751555281 scratchpad.
- G+H second review pass (not-seen half) running -> review-GH2.md.
- G2 image paste/drop scripted by the coordinator: review-GH2-image.md (form opens at section end, far from where the figure lands; form wider than the measure; ids in messages). Folds into the r2-editing list once review-GH2 is in.
- Blake input: Ask vs Comment is confusing, should be one thing; "Approved by" repeats far too much. Found: Ask files kind "comment" with "needs an answer" pre-ticked (ask-client.ts:1188), so they are the same; author page prints "Approved by NAME on DAY" under every approved record (render.ts:426), reader page an "Approval" fold under each (:427). Pick R2-E (Claude, reversible): r2-editing items 10 (drop Ask, Comment only) and 11 (no per-record stamp; one quiet line in the record's ... menu; header says it once).
- review-GH2.md in (second pass, 25 shots). Triaged by the coordinator (no third critic round): addendum items 12-15 in review-GH-critic.md (to-review counts own Approve all: bug; rename in place; resolved thread folds; refused delete offers "Delete with its sources", Claude pick). Approve-all count preview: not taken (the list already shows what will be approved).
- Blake: these misses should be caught without him. Root cause: reviews are per component, and no principle covered repetition (P17 even backed Ask). Fix: principles P25 (say it once) and P26 (one control per job), P17 amended; `scripts/redundancy-scan.cjs` (repeated text, same-name controls, twin controls per record, action rows); repo skill `.claude/skills/doctopus-review` makes the whole-page pass step 1 of every review. First run caught both (Approved by 21x on 4857; Ask|...|Comment) plus new: "Show all" twice inside most claims, two "Comment on this evidence" in c-stale/c-files/c-plan/c-compare, 12 per-record "Comment on this claim" buttons. Those go to the next review batch.

## Round 3 (rollover 59)
- Scratch servers 4861 (doctopus-research author), 4862 (reader), 4863 (library), 4864 (why-doctopus author) on main 27cb0bd; pids in session 453857365470 scratchpad ijk/pids. 4860 killed.
- Redundancy scan on 4861-4864 -> scratchpad ijk/scan.txt. New beyond round 2: "Details · 1 note" 5x, "Blake decided" 5x, hop links Viewer 8x / Server 5x, "Step N" 12x, "Comment on this risk/decision" 6x each.
- Batches I+K review running: ui-designer (fable) with the doctopus-review skill -> review-IK.md. Batch J (library) after.
- review-IK.md in (15 findings, 16 shots; status line, live reload, rail-hide reload not seen). Triaged by the coordinator, no critic round (UI only). Pick R3-A (Claude, reversible): lane r2-chrome builds F1-F10, F12, F14 + scan renames, with picks: tucked launcher is the rest state under 700px (runner-up, bar mark as Menu button, waits on R5/launcher question); Menu folds one at a time; Menu Jump to hidden while the rail shows; reader bar comment button dropped; rail hide remembered (reverses render.ts:1069 "Not stored", because live reload reopened it). Skipped: F11 two marks, F13 motion, F15 "note" wording (Blake). Queued after r2-framing (render.ts) and r2-editing. Brief: session 453857365470 scratchpad lane-r2-chrome.md.
- "Blake decided" 5x (P25): check against r1-records item 1 (trail as an index) at merge; if still repeated, add to r2-chrome.
- Port fix: 4863 was another session's server (the round 3 scan of "4863" was their page). Library now on 4865. Library scan: "Updated 9 Dec 2026" 5x, "6 sections · 38 records" 5x (same count on every card: check), "Latest decision" 4x.
- Batch J (library, Share row) review running: ui-designer (fable) -> review-J.md.
- review-J.md in (17 findings, 12 shots; reviewer hit the turn cap once, resumed). "Same count on every card" was the scan masking digits, not a bug. Triaged by the coordinator. Pick R3-B (Claude, reversible): lane r2-library builds J1-J17 with picks: attention docs sort first, amber only on what Needs attention counts (unapproved records are a neutral "to review", not attention); one review vocabulary "approved"/"to review"; search title and Enter open the first hit; Share hides Copy link on a local server, rows named for what you get. Brief: session 453857365470 scratchpad lane-r2-library.md. Files disjoint from r2-framing/r2-editing; shares chrome-client.ts with r2-chrome, so r2-chrome goes after it. Queue: r2-framing, r2-library, r2-editing, r2-chrome (max 2 building).
- r1-records LANE DONE (7 commits, 29 lane tests pass). Shots checked (trail index 1440 light, decision reader 390 dark). Merged to main; one import-line conflict in render.ts with r1-page (union taken), tsc green. Open decisions the lane left for Blake are in its results (trail for no-baseline docs, "Made" state word, sentence-case relation words, etc.). "Blake decided" 5x: the trail now prints each decider's name, so P25 needs a re-scan once r2-chrome lands.
- Main 84e27ca pushed (r1-records merge 7d4989a + review docs). r1-records lane cleaned up; results copy in session 453857365470 scratchpad r1-records.md.
- Lane r2-framing started from 84e27ca (workspace 6906EBA0-C0E7-48A4-9BA5-FF2E8ECBB50E). Building now: r2-drawn, r2-framing. Next slot: r2-editing (carries Blake's own Ask and Approved-by complaints, so ahead of r2-library), then r2-library, then r2-chrome.
- r2-framing: 8 items committed (4eaad87..d7b035a), shots checked (PO kit 1440 light, impact tiles; the "2 of 5" cut in i5-tiles-*-1440 is the element crop, measured flush in its tile at 1440 and 390 on 4866). Lane rolled over and is finishing the full suite; merge after.
- r2-drawn LANE DONE (7 items + 1 fix + walk). Shots checked (sequence 1440 light, schema 390 dark); the "missing step 6" in w-seq-author-1440 is the crop, measured visible on 4867. Merged to main acbd394 clean, tsc green, lane tests 40/40 with r1-records. Left for Blake: fold step lists, top-to-bottom flow under 700px, drop 0.72 fit scale, release the first mock when a second shares its section.
- Drift: schema Changes row at 390 reads "~ total ,changed" (code chip padding before the comma).
- Main 7ee1d45 pushed. r2-drawn lane cleaned up (results copy in session 453857365470 scratchpad). Lane r2-editing started from 7ee1d45 (workspace A4BBB2FA-531D-451F-A23A-2034906A44D8). Building: r2-framing (finishing suite), r2-editing. r2-chrome ports moved to 4910-4919.
- r2-framing full suite: 478 failed / 3725 at d7b035a (stale baseline ~479). Merged to main dbf15fb clean (no DESIGN.md conflict), tsc green, lane tests 8/8. Pushed. Lane cleaned up.
- Lane r2-library started from dbf15fb (workspace A659CE52-EB94-41CA-9FFB-C72F254F373C). Building: r2-editing, r2-library. r2-chrome waits on both.
- r2-editing LANE DONE (15 items, lane tests 31/31). Shots checked: 390 selection row is Simpler / More detail / Comment (Ask gone); after Approve all only the header names the approver. Merged to main 00476cd clean, tsc green, 55/55 with r2-framing + sections. Suite line left unfilled (lane deleted mid-run; tests deferred). Lane cleaned up; results copy in session 338548934581 scratchpad r2-editing.md.
- Pick R3-C (Claude, reversible): lane r2-drift in the free slot, before r2-chrome: sentence-case sweep outside library files, schema "~ total ,changed", .sec-more target, page resolve keeps the name (server.ts validatePatch, r2-editing follow-up), header says approved once (drop "All records approved" when the meta names the approver), PLAN.md:437 + "signed off" comments. Brief: session 338548934581 scratchpad lane-r2-drift.md. Workspace A234B430-E13E-47B4-8FEA-E239F49F8CB8, ports 4920-4929. Building: r2-library, r2-drift.
- r2-drift LANE DONE (6 items, 23/23 lane tests). Shots checked (trail 390 light sentence case; header 1440 dark says approved once). Merged to main 4665295 clean, tsc green, 111/111 with r2-editing + po-kit. Pushed, lane cleaned up. .sec-more already 42px hit (no change). Leftovers (Caution label tracking, schema Notes "was:  bigint" double space, .sec-more possibly dead) folded into r2-chrome item 11; F14 Show all marked done by r2-editing 6. Updated brief: session 338548934581 scratchpad lane-r2-chrome.md.
