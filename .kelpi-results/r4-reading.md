# Lane r4-reading results

Branch r4-reading, cut from main a166ffa. All 7 items done, one commit each, red test first (each test watched fail before the fix). Proof per item is one describe in tests/r4-reading.test.ts (10 passing). `npx tsc -p .` is green. The full suite was not run (tests deferred). Shots are in docs/render-check/r4-reading/, all looked at.

Walk: `npm run build`, serve scratch copies of examples/doctopus-research.md (author 4980, reader 4981), then `node scripts/render-check-r4-reading.cjs label play seq tl select`. That is 390 and 1440, light and dark, author and reader: 40/40 ok, with no sideways scroll and no page errors. A main build on 4982 was used to measure that label rows did not move.

| Item | SHA | Proof (describe in tests/r4-reading.test.ts) | Shots |
|---|---|---|---|
| 1. R4-11 bare "–" | 111f96a, follow-up 4d72a62 | "R4-11" | label-reader-390-light.png, label-author-390-dark.png, label-reader-1440-light.png (at rest), label-reader-1440-light-hover.png |
| 2. R4-12 Play on the Steps row | b9e9185 | "R4-12" | play-author-1440-light.png, play-reader-390-dark-pressed.png |
| 3. Sequence lists fold | 82844d6 | "Sequence step lists fold" | seq-reader-390-light.png, seq-author-1440-dark-pressed.png, seq-author-390-dark-pressed.png |
| 4. Tracking leftovers | 888b178 | "Tracking leftovers" | tl-reader-1440-light.png |
| 5. One selection row | 96c4ffb | "One selection row" | select-reader-390-light.png, select-reader-1440-dark.png, select-author-390-light.png, select-reader-1440-light-more-detail-filed.png |
| 6. Empty recordHash is unversioned | 698afbd | "reviews import: an empty recordHash" | (CLI, no page) |
| 7. mcp.md lists say | ade9e79 | "docs/guide/mcp.md lists every MCP tool" | (doc) |
| DESIGN.md | see `git log` | | |

## Traces
- **R4-11:** the dash was `.rec[open]>summary::after{content:"\2212"}` (render.ts), a live collapse control. The record's `<summary>` toggles it. At 1000px and up it was hidden by `display:none`, but the label still collapsed the record. So it is a control, not dead code: the glyph went and the row got the shared chevron.
- **R4-12:** the list's click handler sends `.pb-play` to `toggle()`, which calls `go(i+1)`. A row press calls `go(k)`. One step function, `go` then `draw` (playback.ts).
- **Selection row:** `askHtml` filtered `more-detail` for readers. That filter came in with Pick 3 (8099513, 2026-12-09), which gave the served reader Simpler with no reason recorded for leaving More detail out. No ruling was found. The ask-core and completeness.md notes predate it ("reader: Comment only"). The server saves any well-formed kind. Checked end to end: a reader's More detail files "Asked for more detail".

## Decisions (coordinator picks, not Blake approved)
- R4-11: the chevron ends the label line ("Risk" then the chevron). A row with no visible label (a diagram, chart or sequence title, or a decision whose section names it) puts the chevron after the title's last word. At 1000px and up on a hover device it shows only on hover or focus, so 1440 at rest is unchanged (P7). The 44px target comes from 20px of padding into the 24px gap above, cancelled by the margin. Label rows sit at exactly main's positions at 390 and 1440 (measured).
- R4-12: CSS only. flow-view.ts is lane r4-drawn's, so `.pb-head` is placed on the row by position. In the tab order Play still comes before the Steps row. To reorder it, flow-view.ts and sequence-view.ts would emit the head after the fold. Play gets its play triangle back so it reads as pressable.
- Sequence fold: under 480px the drawing stays hidden (P19), so the list is still the one view there. It gets the same "Steps · N" row and starts open. Play opens a shut list when no drawing is in view. Folding it shut by default would leave a sequence with nothing visible.
- Selection row: the reader gets More detail. It is server-gated like Simpler, so a static shared page still shows Comment only (benchmark ruling).

## Coordinator notes
- R4-11 has a follow-up commit (4d72a62). The first version used a negative bottom margin, and it pulled a label-plus-title row's body up ("Proposed / Company paths"). The tl walk shot caught it.
- ask-core.ts's doc comment still says "a reader's only action on a highlight is Comment". That file is not on this lane's list, so the comment is stale but untouched.
- scripts/render-check-r4-reading.cjs expects servers already running on 4980/4981. It does not start them.

## Old tests these changes may break (tests deferred, not run)
- Any test that expects `.rec>summary::after{content:"+"` / `"\2212"`, the reader row without `more-detail`, a `.pb-fold>summary{display:none}` rule under 480px for sequences, or `letter-spacing:.03em` on `.btn` and `.lib-back`.

## Skips
None.

LANE DONE
