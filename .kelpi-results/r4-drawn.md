# Lane r4-drawn results

Done: all 7 items, one commit each, red test first (each watched failing before the fix). Branch r4-drawn from main 32ab871. Not pushed or merged.
Gate: `npx tsc -p .` green. `tests/r4-drawn.test.ts` 7/7 pass. Full suite not run (tests deferred). Spot check: tests/flow-phone.test.ts and tests/diagram.test.ts fail 11 tests with and without this lane's flow change (same 11 on main; pre-existing).
Walk: `node scripts/render-check-r4-drawn.cjs 1 2 2:why 3 3:why 4 4:why 5 6 7` on the final tree: 288 checks ok, 0 FAIL, no page errors, no sideways scroll. Shots in docs/render-check/r4-drawn/, each looked at.

| # | Review item | SHA | Proof | Shots |
|---|---|---|---|---|
| 1 | R4-2 rail + crumb (P13) | a098922 | Reproduced first: #rec-f-ask, then #t=trail (or rail row 9, or plain #trail) within the record's glide left rail and crumb on "Design overview" at the trail, and rail row 9 could not move it. Cause: a jump made before the hold armed was read as the first jump's own scroll. Fix in nav-client.ts (`navHold`): record, section and trail jumps set the hold, any other jump clears it. render.ts untouched. | 1-*-trail.png, 1-1440-*-rail9.png |
| 2 | R4-14 arrival ring on drawn records (P13, P2) | f5ef26c | Flow, sequence, diagram: ring is an outline on the drawing's frame `.fl`, record box not drawn (was 62px wider than the frame, plus a grey band under it). Every drawn type: no tint. Chart/mock/options keep the record box (it already spans the figure). Prose: box and tint unchanged. | 2-*-f-ask, -s-ask, -ch-cost, -c-cost-personal, -f-review |
| 3 | R4-7 flow edge labels + node labels (P1, P2) | 82b3e36 | The existing 4px paint-order halo only covered each glyph: the line still showed between letters and words. Now rect.fl-eknock is drawn behind each label (estimated at 6.3px a char, fitted to getBBox by the page script). One-line box labels over 28 chars wrap at the most even space before layout: "Plan: what I noticed, / what I'd change" (was cut). aria-label keeps the written label. forced-colors.ts: knockout is Canvas (one-line hunk, file not in either list). | 3-*-f-review.png, 3-*-f-ask.png |
| 4 | R4-6 chart x labels (P19, P22) | 9ef86cc | Under 700px `-webkit-line-clamp:3` (was 2); "Company (Sonnet, cached)" and "(Sonnet, no cache)" whole at 390. 1440 keeps 2. | 4-*-ch-cost.png, 4-*-ch-history.png, 4-390-light-reader-ch-cost-page.png |
| 5 | R4-10 library card (P3, P9, P2) | 326f977 | Stage = dot + word (`.stg`, pink dot decided, graphite else, hollow archived) leading the Updated line, which wraps as text. Chips only for decision state: solid made (now solid in dark too, it was outlined), dashed proposed. "N to review" and a decision's "To review"/"Draft" are graphite words (the dashed "To review" chip read as proposed). Meta items no longer break inside a date. | 5-*-library-top.png, 5-390-*-library-full.png |
| 6 | R4-15 library theme switch (P6, P14) | dc232d4 | `.lib-theme`: 14px graphite word, no border, 44px target, hover ink + underline; switches both ways. | 6-*-library-bar.png, 6-*-switched-hover.png |
| 7 | nav-client .nn-x tracking (DESIGN.md:9) | 9717478 | letter-spacing .03em dropped. | 7-*-note.png |
| - | DESIGN.md | 6d13ad1 | Rules recorded: arrow label knockout and box wrap, chart labels, arrival ring and jump hold, library stage/chips, theme switch. | |

## Skips and notes
- R4-7 "node grows to its label up to the frame": not done as written. Box width is capped at 210px in flow-layout.ts (other lane's file). The wrap to two lines gives the room instead, so nothing truncates in either fixture. If the cap should grow too, it is a one-line change in flow-layout.ts `size()`.
- R4-10: `.st-err` ("Not built" on a card that failed to build) is still a red chip: it is an error, not a stage. Tests in library-page/library-r2/pending/calm-chrome that match the old `.st`/`.trv`/`.pend` markup were not touched (tests deferred).
- Coordinator picks applied as briefed; none are Blake approved.

LANE DONE
