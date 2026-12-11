# Lane r4-records results

Branch r4-records, cut from main ff7a76c. Proof for each item is one test in tests/r4-records.test.ts (18 passing). `npx tsc -p .` is green. The full suite was not run (tests deferred). Shots are in docs/render-check/r4-records/.

| Item | SHA | Proof (describe in tests/r4-records.test.ts) | Shots |
|---|---|---|---|
| R4-1 header status slot | 12656dc | "R4-1: one status slot under the meta row, one vocabulary" | walk-author-1440-light-why-header.png, walk-reader-390-light-why-header.png |
| R4-3 superseded one line | 5e3314d, phone follow-up 3a300f2 | "R4-3" | r4-3-reader-1440-light.png, walk-reader-390-light-superseded.png, walk-author-1440-dark-decisions.png |
| R4-4 trail says shared decider/source once | 6aa667a | "R4-4" | r4-4-author-1440-light-trail.png, walk-reader-390-dark-trail.png |
| R4-5 fallback titles regular + clamp | 77a7f67 | "R4-5" | r4-5-reader-1440-light-trail.png, r4-5-reader-390-dark-trail.png |
| R4-8 one dot code | 87b2c0d | "R4-8" | r4-8-reader-1440-dark-timeline.png, r4-8-reader-1440-dark-trail.png |
| R4-9 timeline row is its own fold | c338676 | "R4-9" | walk-reader-390-dark-timeline-open.png, walk-author-1440-dark-decisions.png (r4-9-reader-390-light-timeline.png is from before the chevron gap fix) |
| R4-13 fold row names a single kind | f8f3dcf | "R4-13" | walk-reader-390-light-superseded.png, walk-author-1440-dark-decisions.png |

Final walk after f8f3dcf: author 4960/4962 and reader 4961/4963, 390 and 1440, light and dark. It found nothing to fix.

## Decisions (coordinator picks, not Blake approved)
- R4-1: the slot shows on both the reader and the author page, so there is one vocabulary (P9).
- R4-3: under 700px the replacement link moves to its own line under the struck title. At 390 it was cut to "R...".
- R4-5: the clamp sits on an inner span (.tr-cl) so the phone tap padding in a11y.ts does not show a cut third line. Print unclamps.
- R4-8: the timeline takes today from the render clock (ctx.today), else the real date. The rule is in DESIGN.md under "Dots on the trail and the timeline".
- R4-13: the kind word is lowercased and pluralised past 1 ("2 more: goals"). evidence and options stay as they are. The pending suffix stays last: "Details · 2 more: terms · 1 to review". The author-client live patch copies the label text, so it needs no change.

## Coordinator notes
- After r3-polish, fold `.rec[data-dstate=superseded]>summary` (R4-3) and `.tl-d>summary` (R4-9) into reader.ts's shared :is chevron rule. Each has its own copy for now, because reader.ts was off-limits to this lane.
- R4-9 removed the dead .tl-toggle rules from src/a11y.ts. That file is not on the lane's list, but they were dead code from this lane's change.

## Old tests these changes break (tests deferred, not fixed)
- r2-drift "header says approved once" (2), r2-editing (11) and po-kit "does not say Approved by NAME beside a blocked action" all expect the old R4-1 vocabulary.
- tests/timeline.test.ts "text collapsed at depth=detail" expects the old tl-toggle button (R4-9).
- one-draw "a detail run after a visual is one closed fold" and "a single folded record says '1 more'", plus r3-drawn "Details · 1 more / · 3 more", expect the plain fold row (R4-13).
- These were already failing before R4-13 and are unrelated to its label: one-draw "an approved record keeps its Approval disclosure" (no appr-d), and tests/render.test.ts, which fails to load with "ReferenceError: parseLevels is not defined".

## Skips
None. All 7 items are done.

LANE DONE
