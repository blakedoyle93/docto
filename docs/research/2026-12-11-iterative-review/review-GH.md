# Round 2 component review: batch G (author editing) and batch H (reader tools)

2026-12-11, ui-designer, read-only on source. Judged against `principles.md` (P1..P24) and `DESIGN.md`. Main ed592cd, throwaway servers 4857 and 4858 (author).

DEGRADED: single-context (impeccable critique wants two isolated assessments and its detector; this role has no sub-agent tool and no shell, so `context.mjs` and `detect.mjs` were not run). Findings are one reviewer's read of live renders.

Evidence tags: `observed` = a shot in `shots/` (file names below live there) or the page's accessibility snapshot where it says "snapshot"; `code` = file named in `components.md` (no grep in this role, so no line numbers); `predicted` = judgement with no render. Sizes in px are read off the shots, not measured in the DOM.

## Coverage, read this first

The 30-turn budget ran out before half the inventory was rendered. What was and was not seen:

| Component | Seen | Not seen |
|---|---|---|
| G1 click-to-edit | rest, hover, edit, the `...` menu, preview, saved; 1440 light; edit at 390 | move (no grip appeared on hover), rename, delete carried out, dark |
| G2 image paste | nothing. 4859 was never opened; the tools cannot fire a paste or drop | all of it |
| G3 approve | the sign-off list in the Menu, a row click | "Sign off all 38" was not pressed; no single-record approve control was found |
| G4 undo | toast at 1440 and 390 after one edit; fresh load on 4858 | pressing Undo, checkpoints (CLI) |
| H1 ask | nothing. A drag selection is not possible with these tools; a double-click on the author page opens the editor instead | selection row, asking, the saved reply |
| H2 comments | one open thread by another person at 1440; comment button at 1440 and 390 | reply, resolve, own comment and its Delete, resolved thread, thread at 390 |
| H3 folds | fold rows at rest; "Show less" after a jump | opening each fold, teaser open |
| H4 print | print media at 1440 width, full page, light | paper width, dark-to-print |
| H5 forced colours | nothing | all of it |
| H6 code block | nothing (no fixture, as `components.md` says) | all of it |

Dark theme was not shot for any component in this batch. 320 width not shot. The reader page 4841 was not opened. A second pass is needed for G2, H1, H5 and every dark shot before anyone calls these batches reviewed.

## Shots

| File | What it shows |
|---|---|
| gh-4857-rest-1440.png | why-doctopus author page at rest, 1440 light |
| gh-4857-hover-1440.png | first claim hovered: thin rule at the text's left, comment disc far right |
| gh-4857-edit-1440.png | same claim clicked: gutter rule, `...`, paragraph rewrapped to three lines |
| gh-4857-more-1440.png | the `...` menu open: one item, Delete |
| gh-4857-saved-1440.png | after leaving the field: "Preview only, nothing written yet", raw diff, Apply / Cancel |
| gh-4857-signoff-1440.png | Menu, "0 of 38 signed off" open, list and "Sign off all 38" |
| gh-4857-signoff-row-1440.png | after pressing a row in that list: record tinted, a "Show less" link above it |
| gh-4857-applied-1440.png, gh-4857-applied-390.png | after Apply: Undo toast, "Saved" in the rail (1440 only) |
| gh-4857-print-1440.jpeg | print media, full page |
| gh-4858-full-1440.jpeg | problem-doc author page, full page (captured, not read back in this run) |
| gh-4858-thread-1440.png | jonas's open thread on a chart bar, opened |
| gh-4858-select-1440.png, gh-4858-select-390.png | a double-click on a claim: the editor opens, no ask row |
| gh-4857-menu-1440.png | Menu open (captured, not read back; Menu is out of scope) |

## Batch G

### G1. Author page, click-to-edit: keep the rest state, rethink the save

Keep. The author page at rest is the reader page: no handle, pencil, hint or section button (gh-4857-rest-1440.png). Passes P7 and the implied-UI ruling. Hover adds one thin rule at the text's left edge and nothing else in the column (gh-4857-hover-1440.png). The edit state is a 2px brand rule in the gutter with the text staying on the one left edge (gh-4857-edit-1440.png). This is the right shape.

1. **P8, P11, P22: leaving the field does not save. It opens a raw source diff and asks Apply or Cancel.** `observed` gh-4857-saved-1440.png: "Preview only, nothing written yet.", then a monospace box reading `@@ line 28, -1 +1 @@` and `:::claim{id=c-scattered section=problem depth=summary status=pending}`, the old line in red and the new line under it, then a solid Apply and a line Cancel. Both lines are cut at the box's right edge, and the words that changed are past the cut, so the preview does not show the change. P8 says no confirm for a reversible edit; P11 says a change reads as a word-level diff; P22 says plain words. An author who fixes a typo gets a hunk header and a directive. See Rethink R1.
2. **P21, P7: clicking a paragraph rewraps it.** The `...` button takes room inside the measure, so a two-line claim becomes three lines and everything below drops about 28px (gh-4857-hover-1440.png against gh-4857-edit-1440.png; same at 390, gh-4858-select-390.png). The text under the cursor moves at the moment of the click. Fix: the `...` sits outside the measure (in the gap before the rail from 1100px; over the record's top right corner, absolutely placed, under it), so the textbox keeps the paragraph's exact width. `code` src/author-client.ts. S.
3. **P4, P6: the `...` menu holds one item.** `observed` gh-4857-more-1440.png and snapshot: the only entry is Delete, drawn as a grey filled box with a pink ring and a red underlined word, and it covers the end of the line being edited. A menu of one is a fold that holds only itself. Fix: either the menu earns its place (Delete plus the single-record sign-off from R2 and Move up / Move down for keyboard users), or it goes and Delete is a plain 14px text button at the end of the edit row. Removing the menu needs a Blake-ruling check (PLAN.md, ux-benchmark.md). `code` src/author-client.ts. S.
4. **Move was not found.** DESIGN.md describes a 44px grip that appears when the record is hovered. No grip is in gh-4857-hover-1440.png or gh-4857-edit-1440.png. The pointer was over the paragraph, so this may be a hover-target gap or a build that dropped it. Not a finding yet: evidence for `ui-walkthrough` to confirm.
5. **P22: controls are named by record id.** Snapshot: "Edit c-scattered", "Text of c-scattered", "More for c-scattered", "Delete c-scattered". A screen reader user hears a slug, not the claim. Fix: name by type and first words, "Edit claim: A doc is only the start". `code` src/author-client.ts. S.
6. **Stray text in the accessibility tree.** Snapshot: a bare "+" after every section, "+ + + + +" inside the launcher group, and "in" / "in in" before the Comments file button. Whatever draws them is read aloud. Evidence for `accessibility-specialist` or `qa-engineer`; not judged visually here.

Not seen: rename, delete carried out, move, dark.

### G2. Paste or drop image: not reviewed

4859 was not opened and the tools cannot fire a paste or drop. Nothing here is `observed`. Carry to the next pass with a fixture that has the form already open, or a served page state that shows it.

### G3. Approve record and approve-many: rethink

1. **P10, P6: there is no way seen to sign off one record where it sits.** Looked at rest, on hover, in the edit state and in the `...` menu (shots above): none offers it. The one path found is Menu, "0 of 38 signed off", which opens a 38-row list of cut-off first lines inside the Menu with "Sign off all 38" pinned under it (gh-4857-signoff-1440.png). Pressing a row closes the Menu and scrolls to the record, which gets a tint and no action (gh-4857-signoff-row-1440.png). So today the choice is all 38 or nothing, unless a control exists that this pass missed. See Rethink R2.
2. **P9: four words for one state.** `observed`: "Not reviewed yet" (record label in the snapshot, and an amber chip on the trail row in gh-4857-print-1440.jpeg), "signed off" and "Not signed off" (Menu, gh-4857-signoff-1440.png), "All records reviewed" (4858 header, snapshot), "Verified by Sam" (4857 header, gh-4857-rest-1440.png), and the body copy says "approves". Principles anti-pattern 7 is still open. Wording is a product call; the fix is one word on all surfaces. `code` src/chrome-client.ts, src/approval.ts. S once the word is ruled.
3. **P12: 38 unreviewed records look like ink.** DESIGN.md (Approval wall) says a pending record carries a dashed amber 2px rule in the gutter in every mode and in print. No record on 4857 shows one at rest (gh-4857-rest-1440.png) or in print (gh-4857-print-1440.jpeg), while every record's label says "Not reviewed yet". Either the mark was removed by a ruling this role has not seen (the last commit touched dashed marks on guided cards only) or the status this fixture carries is not the one the rule keys on. Report as drift; needs a Blake-ruling check before anyone restores or deletes it.
4. **"Sign off all 38" was not pressed**, so the preview step P10 asks for, the stamp and the Undo after a bulk sign-off are unseen.

### G4. Undo: fix

Keep: one toast, fixed at the foot, one Undo, and a fresh load of 4858 shows none (snapshot at load). Passes the count part of P8.

1. **P22: the toast speaks the tool's language.** "Last change: set c-scattered (in the browser)." beside "Undo last change" (gh-4857-applied-1440.png). "set", a record id and "(in the browser)" mean nothing to an author. Fix: "Edit saved" and a text button "Undo"; for a delete, "Claim deleted. Undo". `code` src/undo.ts, src/author-client.ts. S.
2. **P18, P8: at 390 the toast is a 100px two-row box across the full width**, over two lines of body text, with the launcher on its corner (gh-4857-applied-390.png). At 1440 it covers a line of the claim below the edit (gh-4857-applied-1440.png). It missed the edited line here only because that line was higher up. Fix: one 44px row, message and Undo on the same line, max-width the measure, and it leaves after about 8s or on the next write. `code` src/undo.ts. S.
3. **P22 ("where it happened"): "Saved" prints in the rail about 400px right of the edited line at 1440** (gh-4857-applied-1440.png, far right) and not at all at 390. With the toast that is two confirmations in two places on desktop and one on a phone. Fix: the toast is the confirmation; drop the rail word, or keep it and hang it at the end of the record's source line. Dropping it needs a Blake-ruling check. S.

## Batch H

### H1. Ask: not reviewed, one flow problem found on the way

Nothing of the ask row, the ask itself or the saved reply was rendered, and the saved reply the brief mentions did not appear in the 4858 snapshot at load.

1. **Flow, for `ux-designer`: on the author page the edit gesture takes the selection gesture.** A double-click on a claim, which selects a word everywhere else, opens the editor with a caret and no ask row (gh-4858-select-1440.png, gh-4858-select-390.png). Whether a drag selection reaches Ask on the author page is `predicted` unknown; it was not possible to test. See Rethink R3.

### H2. Comments on records and parts: fix

Keep: an open thread in the rail is set type, not a card: a dashed pencil rule above, name and age in 14px, the question at body weight, then Reply and Resolve as text (gh-4858-thread-1440.png). On another person's comment there is no Delete and no Discard. Passes P16 and the comment-delete ruling. The anchored bar gets an ink outline, so the eye finds what the comment is about.

1. **P15: the thread sits about 330px below the top of its record.** The rail gives the chart's caption, source and legend first, then the thread (card top near y 464, chart top near y 130, gh-4858-thread-1440.png). The principle's test is one line. Fix: on a drawn record the thread goes first in the rail and the legend follows, or the thread aligns to the anchored part (the bar) instead of the record. `code` src/reader.ts, src/elements.ts. M.
2. **P3: two identical ink "1" discs on one bar.** The top one is the chart's annotation number, the bottom one is the comment count (gh-4858-thread-1440.png). Same size, same fill, same digit, two meanings. Fix: the comment mark is the comment glyph already used by the comment button (small, outline), with the count beside it only when above 1. `code` src/elements.ts, src/chart-view.ts. S.
3. **P6, P23: the count is said three times and the header one is the heaviest chrome on the page.** A boxed 44px "1 open" button at the bar's right, a "1" disc in the outline, the disc on the bar (gh-4858-thread-1440.png). At 390 the header button is a bare boxed "1" (gh-4858-select-390.png), which principles anti-pattern 8 already names. Its accessible name says "1 need action" while the label says "open" (P9). Fix: plain 14px text "1 open comment" with no box, same words in the name; at 390 the comment glyph plus the number. Removing the box needs a Blake-ruling check. `code` src/chrome-client.ts. S.
4. **P18: at 390 the comment disc and the launcher both sit on the paragraph.** The disc overlaps the first line's right end and the launcher covers the word "already" (gh-4858-select-390.png). The launcher half belongs to batch K. For the disc: place it in the record's source line row, not over the text. At 1440 the disc floats in the rail about 370px from the end of the line it belongs to (gh-4857-hover-1440.png); move it to the start of the rail column. Its hit size was not measured. `code` src/elements.ts. S.

Not seen: reply, resolve, own comment with Delete, resolved one-line state, a thread at 390.

### H3. Fold, detail in place, teaser: fix (small)

Keep: source chips and "Details · 1 note" are plain rows on the left edge and name what is inside (gh-4857-rest-1440.png, gh-4858-thread-1440.png). Passes P4.

1. **P4, consistency: three disclosure glyphs in one viewport.** A small filled triangle on source chips, an open chevron on "Details · 1 note", a larger filled triangle on "Data table" (gh-4858-thread-1440.png). Fix: one glyph, one size, drawn once in CSS; round 1 (A1.3) already asked for 8 to 9px graphite. `code` src/reader.ts, src/render.ts. S.
2. **A stray "Show less" above a record.** After a jump from the sign-off list, a centred underlined "Show less" appears above the claim, away from the left edge, with nothing visibly longer than before (gh-4857-signoff-row-1440.png). A fold row belongs at the end of what it closes, on the edge. `code` src/reader.ts. S.
3. **Teaser of a table reads as run-on text.** Snapshot only: the "Show 81 words" button's content is the claim plus the table's cells flattened into one sentence ("Notion Doctopus History 7 to 90 days by plan Every version..."). Fix: a teaser stops before a table and the row says "Show table and 40 words". Not seen in a shot. S.

### H4. Print: keep

The paper version is good: no bar, launcher, toast or outline; folds open; sources set under their claims with the address printed after the link; the flow drawn whole with its steps listed; the mock as a still with its step list (gh-4857-print-1440.jpeg). This beats Notion's print.

1. **P12: print carries no review state** apart from one amber "Not reviewed yet" chip on the trail row. Same drift as G3.3.
2. **P2: the mock runs as a second column beside four claims**, the one place the paper has two columns. `predicted` for paper width, since the shot is print media at a 1440 window. Check at A4 before changing.

### H5. Accessibility and forced colours, H6. Code block: not reviewed

Neither was rendered. The only a11y evidence in this file is from snapshots (G1.5, G1.6, H2.3).

## Heuristic read (partial, for the parts seen)

| # | Heuristic | Score | Why |
|---|---|---|---|
| 1 | Status | 2 | Saved is said twice at 1440, in tool words; nothing marks 38 unreviewed records |
| 2 | Real-world match | 1 | `@@ line 28`, `:::claim{...}`, "set c-scattered (in the browser)" |
| 3 | Control and freedom | 3 | Undo exists and is single |
| 4 | Consistency | 2 | Four review words, three disclosure glyphs |
| 5 | Error prevention | 2 | A confirm on every edit, yet "Sign off all 38" one press away |
| 8 | Minimalist | 3 | Rest state is excellent; the save step is not |

Others not scored: too little was seen.

## Top 6 fixes, ranked

| # | What | File | Principle | Evidence |
|---|---|---|---|---|
| 1 | Save on blur with no raw diff; if a preview stays, it is a word-level prose diff that shows the changed words (R1) | src/author-client.ts, src/edit.ts | P8, P11, P22 | gh-4857-saved-1440.png |
| 2 | Give one record a sign-off action reached from the list, with Next (R2) | src/approve-many.ts, src/chrome-client.ts, src/author-client.ts | P10, P6 | gh-4857-signoff-1440.png, gh-4857-signoff-row-1440.png |
| 3 | Undo toast: plain words, one 44px row, timed | src/undo.ts | P22, P18, P8 | gh-4857-applied-390.png, gh-4857-applied-1440.png |
| 4 | Entering edit must not rewrap the paragraph: `...` outside the measure | src/author-client.ts | P21, P7 | gh-4857-hover-1440.png, gh-4857-edit-1440.png |
| 5 | Comment marks: thread first in the rail on drawn records; comment glyph differs from the annotation number; header count as plain text | src/elements.ts, src/reader.ts, src/chrome-client.ts | P15, P3, P6 | gh-4858-thread-1440.png, gh-4858-select-390.png |
| 6 | One review word everywhere, and settle whether unreviewed records carry the dashed amber rule | src/chrome-client.ts, src/approval.ts, src/render.ts | P9, P12 | gh-4857-rest-1440.png, gh-4857-signoff-1440.png, gh-4857-print-1440.jpeg |

Line numbers are not given: this role cannot search the source. Every removal above (the preview step, the `...` menu, the rail "Saved", the boxed count) needs a Blake-ruling check against PLAN.md and ux-benchmark.md first.

## Rethinks

**R1. What happens when the author leaves an edited field.**
- Option A: it saves. The record keeps its place, the toast says "Edit saved. Undo", Esc before leaving restores the old text. No preview.
- Option B: the preview stays as a gate, redrawn as prose: old words struck in graphite, new words underlined, wrapped inside the measure, Enter applies, Esc cancels.
- Pick: A. The edit is reversible in one step, the ruling is an Undo toast, and a gate on every typo is the thing that makes writing feel worse than Notion (the doc's own risk record says so). B is the fallback if PLAN.md requires a preview before any write; check that first.

**R2. Signing off one record.**
- Option A: the action lives on the record: "Sign off" in the `...` menu and on the focused label.
- Option B: the list is a stepper: pressing a row lands on the record with one docked row, "Sign off" and "Next" and "3 of 38", and "Sign off all" stays in the list behind a count preview.
- Pick: B. It is what P10 describes, it adds nothing to the page at rest, and it turns the dead row click that exists today into the review loop. A can follow as the keyboard shortcut. Flow shape is `ux-designer`'s to confirm.

**R3. Edit and select on the same text (author page).**
- Option A: a single click places the caret and edits; a drag or double-click that ends in a selection shows the ask row instead, as on the reader page.
- Option B: the author page never offers Ask on text; the author uses the Menu's note.
- Pick: A, `predicted`, and it is a flow call: hand to `ux-designer` with gh-4858-select-1440.png. It was not possible to test a drag selection here.
