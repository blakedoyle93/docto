# Lane r7-draw results

| Item | Done | Commit |
|---|---|---|
| 1. Edge labels never overlap (dg-states 390) | yes | 8dd43b8 |
| 2. Lane arrow label clear of its lane (d-context 1440) | yes | 6f2da88 |
| 3. Narrow drawing's frame fits it, from the text measure up | yes | 5a8b3ef |
| 4. Box: wrap at 28, grow to 280, cut past 34 | yes | 72a9207 |
| 5. DESIGN.md Figures line for 1-4 | yes | d1fee62 |
| Re-pins (see below) | yes | 13c9781 |

## Gate
- `npx tsc -p .` clean, `npm run -s build` clean.
- `npx vitest run tests/r7-draw.test.ts tests/r3-polish.test.ts tests/r4-drawn.test.ts tests/r5-drawn.test.ts`: 40 passed (r7-draw 15).
- Full suite not run (tests deferred).
- scripts/render-check-r7-draw.cjs: 128 ok, 0 FAIL. Shots in docs/render-check/r7-draw/ (390 and 1440, light and dark: dg-states, f-offer, d-context, f-ask, f-review). Looked at dg-states 390, d-context 1440, f-ask 1440 dark, f-offer 1440, f-review 1440 dark.

## Item 3 detail
- 1440: d-context and f-ask frames 575px (the prose measure, was 880), left edge on the text column, step list as wide. dg-states (593) and f-review (604) also fit now: both drawings are narrower than 880. 390 unchanged (fit only from a 600px frame).
- Fit is set on the figure's children (`.flowrec.fl-fit>.fl,.pb-list`), so flowNarrow's figure-width swap test is unchanged. A swap back to a wired drawing re-fits on `fl-swap`.

## Re-pinned (stale pins, CSS changed on purpose by other lanes)
- r3-polish 5 "reader's phone gutter": R5-1 (f0655f0) dropped the 44px reader gutter; now pins no `margin-right:-44px` and the mock mask rule.
- r5-drawn R5-12 caption: R6-4 (3e8f383) removed the figure's 6px pad; now pins `.tlrec figcaption{margin:8px 0 0;`.
- r5-drawn R5-12 opened row's text: R6-4 selector list now includes `.tl-st`; pinned to the current rule.

## Leftovers
- The pink arrival ring (nav-client.ts, not this lane's file) still spans the whole record row, wider than a fitted frame at 1440.
- f-ask "no, once": a there-and-back pair's label still sits across both lines (straight arrows keep the knockout style).
- Margin comment cards beside a fitted frame not exercised: none of the shot records carries a margin card. ask-client.ts not touched.
- Shots carry the pink arrival ring (the script jumps with #r=id).

LANE DONE
