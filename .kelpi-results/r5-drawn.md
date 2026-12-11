# Lane r5-drawn results

All 5 items done, one commit each, red test first. `npx tsc -p .` green. tests/r5-drawn.test.ts: 11 passed. Full suite not run (tests deferred); tests/flow-phone.test.ts + tests/playback.test.ts fail 24 of 44 both on HEAD 735279a's flow-view.ts and with R5-2, so no new failures there.
Fixtures: scratch copies of examples/doctopus-research.md and why-doctopus.md, served on 4990 (author) / 4991 (reader) / 4992 (author) / 4993 (reader). Shots: docs/render-check/r5-drawn/ (49 files), all looked at.

| Item | SHA | Proof | Shots |
|---|---|---|---|
| R5-2 two-root flow at 390 | ebbbcf0 | f-review phone drawing 487 to 368 units (294px in a 333px frame): scrollLeft 0, no cut, no fade needed, author and reader, light and dark. A strip whose first box starts in view now opens at 0 (was centred: 57). | r5-2-{author,reader}-390-{light,dark} |
| R5-13 f-ask at 1440 | 396844d | Was 1418 units in an 878px frame, "Valid reply?" cut. Shows the record's top-to-bottom drawing from 700px when the drawing as written is past its frame and the tall one is whole (flowWideSwap, re-checked on resize): whole at rest, 720px tall, 0 scroll. | r5-13-before-1440, r5-13-{author,reader}-{1440,390}-{light,dark} |
| R5-3 flow/sequence title row | b500f96 | autoTitle (render.ts) treated flow and sequence as untitled, so the record was .q. Now the caption is the title row; figcaption stays .vh (r2-drawn b4e58de), one visible copy at 390 and 1440, both themes, both pages. | r5-3-{author,reader}-{f-ask,s-ask,f-review}-{1440,390}-{light,dark} |
| R5-11 "+N" pill | 2461da1 | "and N more" in 14px graphite with the shared chevron, right after the first link: ends on the frame edge (1238) at 1440, on the link's line at 390. Open list unchanged. aria-label kept. | r5-11-* (shut, open) |
| R5-12 timeline | f51ffa2 | Caption 364 to 358 (1440), 26 to 20 (390). Row hover tint: none (the spec's "or none"; even the text column runs past the measure). Opened text 532 to 553, under the title. | r5-12-{author,reader}-{1440,390}-{light,dark} |

## Calls a reviewer should check
- R5-13 trade-off: at 1440 f-ask is now a tall, narrow drawing (about 300 units wide) centred in the 878px frame, with empty space either side. No left-to-right arrangement fits at natural size (the boxes alone sum to about 940 units), and fitting to scale (0.62, about 8px labels) is against the R3-E "never below natural size" ruling. A two-row "snake" layout would use the width better but is L-size.
- R5-2 uses the phone label wrap (16-character line) only when the phone drawing would still be past a 390 frame; other flows are unchanged.
- R5-11 touched src/graph-view.ts (where the related row is built; not on my list, not on the avoid list) and applies to every related row, the rail beside text included (P2, one pattern). forced-colors.ts still gives `.rel-more>summary` a 1px border in forced colours: not touched (not my file).
- R5-12: `.tl-main>.tl-label` (a row with no text) moved from 23px to 21px so it lines up with a fold's label; no fixture has such a row.
- DESIGN.md Figures and Folds amended for R5-2, R5-13, R5-11.

## Skips
- None of the 5 items. Full suite and critic not run (lane brief: tests deferred).

LANE DONE
