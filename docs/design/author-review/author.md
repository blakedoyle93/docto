# Doctopus author-side UI/UX review (2026-12-09)

Method: single context (impeccable critique lens, no sub-agents, detector not run, no shell). Live page http://127.0.0.1:4810/. SHOTS = /Users/blakedoyle/repos/supdoc/.claude/worktrees/agent-aebd6e402a77c2ae7/docs/design/author-review/. The shared browser was navigated away by another agent twice.

## Coverage
- Checked: 1440 light (first load, reading, edit, octopus menu, sign-off list, margin comments), 1440 dark (flow, comments), 390 dark (reading, comments, edit row).
- Not checked: 390 light, Record feedback flow (record, transcribe, Keep/Undo review marks), posting and accepting a reader suggestion at :4811, versions/undo, section "+" UI, Share and Jump-to expanders, 320, motion.
- No source grep possible; all findings `observed` unless marked `predicted`.

## What works
- Reading view at 1440: serif body, calm measure, numbered rail, no per-record chrome, "Not reviewed yet" silent.
- Dark theme is coherent (SHOTS/a-1440-dark.png). Theme is the menu Dark button, not prefers-color-scheme.
- Review state lives on the text (orange underline plus Q chip), not in a panel.

## Findings, ranked
### P1
1. **Several editors open at once, with visible edit chrome.** Clicking a second paragraph opens a second editor; each has a "Save  Cancel ... Delete" row and pushes the page ~44px (SHOTS/a-1440-light-edit2.png, a-390-dark.png). Delete sits on the same row at the same weight. Fix: one editor at a time (opening another saves the first), no button row. Save on blur, Esc cancels, Cmd/Ctrl+Enter saves, a 1.2s "Saved" tick in the margin. Delete moves to a block menu with an Undo toast. The left rule stays as the only edit cue.
2. **Octopus menu is 9 flat rows with mixed grammar**: Record feedback, Write a note +, Share +, Jump to +, Guided steps, New doc, "91 not signed off" +, Comments, Dark. Three expanders, six not. With the sign-off list open it fills the viewport and covers the "6 open" chip (SHOTS/a-1440-light-menu.png, a-1440-light-signoff.png). Fix: three groups with hairlines (Capture: Record feedback, Write a note. Doc: Share, Jump to, New doc. Review: Comments, Sign off). Dark becomes a small sun/moon in the header. Guided steps first-run only. Sub-lists open as a second panel or sheet.
3. **"Sign off all 91" is a blind bulk approve** with rows truncated mid-word ("linked rec") and no per-row action (SHOTS/a-1440-light-signoff.png). The count "91 not signed off" is a nag on a fresh doc. Fix: sign off per section group, truncate at a word boundary, Undo toast after bulk, hide the count until a first sign-off exists.
4. **Inbox explains itself while empty.** On first load at 1440 it was open (state persisted): four tabs (all 0), Mine, All sections, Document order, "Keys: j next, k previous", and a big dark Import comments button (SHOTS/a-1440-light-first.png). Fix: empty state is one line, "Nothing open". Filters appear at 4+ comments. Import becomes a drop-anywhere target plus a text link. Keys hint on first j press only. Do not persist inbox open across loads.

### P2
5. **Margin cards force ~90px gaps and re-wrap the text** at 1440 (SHOTS/a-1440-light-signoff.png); at 390 they inline between paragraphs (SHOTS/a-390-dark.png). Cards show "Q7 SIMPLER OPEN / Repro Reader / Dec 9, 14:28 · just now / quote / Reply Resolve Discard". Fix: collapsed card = chip plus first line, expands on focus; never show date and "just now" together; separate and quiet Discard; same action set per card (Q7 lacks Mark FYI, Q1 and Q6 have it).
6. **Quote clipped**: Q7 quote reads "arget is ..." while the highlight underlines "target is..." (SHOTS/a-1440-light-signoff.png). Off-by-one in quote slice versus highlight range.
7. **"N open" chip is orphaned** at the page edge, outlined and a dead button at 0 (SHOTS/a-1440-light-reading.png). Hide at zero (menu Comments row carries it); filled dot plus count when non-zero.
8. **Floating comment bubble ~300px from the text** after a click (SHOTS/a-1440-light-edit2.png). Anchor it to the line end or the margin beside the block; show only with a selection.
9. **Flow step bar is the loudest block**: grey "8 STEPS" band, black Play, two arrows, eight dots (SHOTS/a-1440-dark.png). Play becomes a ghost icon at the diagram corner; arrows on diagram hover.
10. **Rail**: two "current" styles (rule plus bold on North star; bold on Schema, proposed, SHOTS/a-1440-dark-comments.png). Pick one. Collapse control is a lone tiny "‹" (implied but cannot be found): 24px target, shows on rail hover.

### P3
11. Menu's top row has a two-line help sub-line; show for the first three opens only.
12. Decision trail empty state is three paragraphs plus a CLI command; replace with one row "10 undated, add dates" opening the quick-log.
13. Header meta duplicated ("Created 8 Dec 2026 · 18 min" and "67 of 92 blocks, ~18 min"); keep one.

## Implied too far (cannot be found)
- Click-to-edit has no hover cue; add the 1px left rule on hover (same as the editor's).
- Section "+" glyphs exist in the DOM but were not visible in any capture (not checked, `predicted`).
- Rail collapse (10), per-block Delete (1).

## Consistency
Three action grammars on one surface: underlined text links (Reply, Resolve, 1 source, Close), boxed buttons (Next unresolved, Import comments, Play), outlined chips (N open). One rule: text links in flow, one filled style per panel.

## Short of Notion
- Notion: hover block handle and slash menu, no words; here no hover cue.
- Notion: auto-save; here Save row.
- Notion: comment count bubble expands to a thread; here full cards always on.
- Notion: one Share control; here it sits among eight rows.
- Ahead of Notion: step-play diagrams, typed records, sign-off. Keep, quieter.

## Should add
1. Hover rule plus block menu (grip opens Delete, Move, Turn into, Fold detail).
2. Slash insert at the caret to add a record type in place.
3. Review marks as tinted words with hover Keep/Undo and y/n keys plus Undo toast (not checked, `predicted`).
4. Selection toolbar: Comment, Simpler, Ask, Edit with Claude in one place.
5. Versions as a header scrub that previews doc state while holding Cmd/Ctrl+Z.

## Evidence
SHOTS/a-1440-light-first.png, a-1440-light-reading.png, a-1440-light-menu.png, a-1440-light-edit2.png, a-1440-light-signoff.png, a-1440-dark-comments.png (media emulation did not switch theme), a-1440-dark.png, a-390-dark.png.
