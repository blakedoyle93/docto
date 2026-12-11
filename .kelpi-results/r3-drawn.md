# Lane r3-drawn results (LEDGER R3-E: CD + EF ring + F15)

Done 6/6. Base 92634e9. `npx tsc -p .` green. tests/r3-drawn.test.ts 9/9, each red first. Shots in docs/render-check/r3-drawn/ (88 PNGs, all checked by eye or by measure). Walks: 390 + 1440, light + dark, reader + author unless noted; scratch copies of examples/ (doctopus-research, reap-mock, problem-doc, why-doctopus, plus fold-demo = problem-doc with 3 records visibility=collapsed).

| # | SHA | What | Proof | Shots |
|---|---|---|---|---|
| 1 | 783de8a | Step list under Play folds to a closed `details.pb-fold` "Steps · N" (flow, diagram, sequence). Open in print and `@media (scripting:none)` (Play hidden there), and as a sequence's only view under 480px (critic: list is the only view there). Chevron copies the fold glyph (P4). | measured closed, 44px row, "Steps · 9"; seq 390 summary none + list shown | 1-flow-steps-closed-*, 1-flow-steps-open-*, 1-seq-steps-*, 1-diagram-steps-*, 1-flow-noscript-390-light-reader, 1-flow-print-1440-light-reader |
| 2 | 12b4e51 | Under 700px a flow/diagram with the `fl-alt` template shows the top-to-bottom drawing (flowNarrow in FLOW_SCRIPT; own marker id; swaps back from 700px on media change). Playback follows the shown drawing (`fl-swap` event). Print logic picks the shown one. | 390: phone drawing shown, wide hidden; playing step 5 lights the TD drawing | 2-flow-td-*, 2-diagram-td-*, 2-flow-td-playing-390-light-* |
| 3 | a155116 | FLOW_FIT_SCALE gone; FLOW_READ_SCALE 0.96 -> 1 (natural size); Fit / Actual size toggle removed. Strip opens at the first box, edge fade marks cut. Labels 13px. | 1440: CTM 1.0, label 13px, frame 878 / scroll 1418, data-mr on; scrolled end flips to data-ml | 3-flow-natural-*, 3-diagram-natural-1440-*, 3-flow-scrolled-end-1440-dark-reader |
| 4 | 8716f93 | SIDE refuses a section with a second mock: both stack inline. Old second-mock stacking rules removed (dead). | reap-mock journey 1440: both mocks position relative, full width, no Present; why-doctopus lone mock still sticky col 3 | 4-two-mocks-inline-*, 4-one-mock-still-side-1440-* |
| 5 | 5f788a7 | Impact ring only at 1-2 of 5 or disputed (open conflict names the impact), author and reader; ring words "Confidence N of 5" in the source line's type. | problem-doc: only i-refunds (2) rings; ring right edge = tile right edge, no overflow | 5-impact-tiles-*, 5-impact-ring-edge-* |
| 6 | 674b1c5 | foldRowLabel: "Details · 1 more" / "· 3 more", "· 1 to review". | fold-demo: "Details · 1 more" | 6-fold-rows-* |
| - | 553396b | Two old pins updated to the picks (impact.test 4-of-5 ring, one-draw "1 note"/"3 notes"). | | |

DESIGN.md updated in each commit (Figures, Mock, Calm reader ring, Folds).

## Tests (deferred, targeted only)
8 neighbouring files (playback, flow-phone, impact, fold, one-draw, render, reader, diagram): 28 failed at base 92634e9 vs lane HEAD, same set minus 3 that now pass. Nothing new fails. playback.ts selectors now `.fl-steps > li` (the fake DOM needs the spaces), which fixed 3 playback tests.

## Skips and notes
- Disputed impact ring: unit-tested only. No example has an open conflict naming an impact (problem-doc's x-count is resolved), so no shot.
- The chevron CSS for `.pb-fold` copies reader.ts's fold glyph rule instead of joining its selector (reader.ts is outside this lane's files). Worth merging into one rule later.
- Mock step list not folded: R1 covers flow, diagram and sequence only.
- 390 reader frames are 304px vs author 348px. That's how it was before; not touched.
- Diagram TD layout at 390: the "author approves" back-edge crosses other arrows (alt layout as built).

LANE DONE
