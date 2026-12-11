# Lane r5-words results

Branch r5-words, cut from main 735279a. All 9 items done, one commit each (R5-4 has a follow-up), red test first: each test was watched fail before its fix, except the R5-4 follow-up, whose assertion was added with the fix. Proof per item is one describe in tests/r5-words.test.ts (18 passing, the R5-9 one in real Chrome). `npx tsc -p .` is green. The full suite was not run (tests deferred).

Walk: `npm run build`, scratch copies served on 5000 (author doctopus-research), 5001 (reader, same doc), 5002 (author why-doctopus), 5003 (library of both), then `node scripts/render-check-r5-words.cjs`. That is 390 and 1440, light and dark, author, reader and library: 40/40 ok with no sideways scroll and no page errors, plus two 390 hash loads (8 s, no input) with the launcher tucked. All 42 shots in docs/render-check/r5-words/ were looked at. `scripts/redundancy-scan.cjs` on 5000/5001: "Details · 1 more: claim" is gone from the repeated text list; what is left (Steps · N, Play, Zoom, Viewer and Server hop links, Blake / Verbal / Made) is drawn records and settled R4-4 items, not this lane's.

| Item | SHA | Proof (describe in tests/r5-words.test.ts) | Shots |
|---|---|---|---|
| 1. R5-1 reader prose at 390 | f0655f0 | "R5-1" | top-reader-390-light/dark (record runs x 20 to 370, as the author's; was 20 to 326) |
| 2. R5-4 one-record fold named by its words | 2354cd5, follow-up 438e54f | "R5-4" | fold-reader-*, labels-author-1440-light |
| 3. R5-5 check stamp, never review | 80e8217 | "R5-5" | top-why-390-light/dark, top-why-1440-*, top-library-* |
| 4. R5-6 labels drop the bullet | dd8e2de | "R5-6" | labels-author-*, decisions-reader-* (Risk) |
| 5. R5-7 trail state words under the title | b936c1a | "R5-7" | trail-reader-*, trail-author-* |
| 6. R5-8 library card To review once, dots | 59e32a9 | "R5-8" | top-library-390/1440-light/dark |
| 7. R5-9 launcher tucked on load | a647c78 | "R5-9" (Chrome) | launcher-hash-why-390-dark, launcher-hash-reader-390-dark |
| 8. R5-10 opened superseded body graphite | 98bece9 | "R5-10" | decisions-open-author-* |
| 9. R5-12 rest | 41f8ca3 | "R5-12 rest" | top-library-* (hairline) |

## Traces and decisions (coordinator picks, not Blake approved)
- **R5-1:** the gutter was `html:not([data-author]) main{padding-right:calc(var(--edge) + 44px)}` (render.ts), held for the launcher before it tucked under 700px. It went, and so did reader.ts's `figure{margin-right:-44px}` that gave drawn frames the gutter back.
- **R5-4:** `foldRowLabel` takes the first record's `recordTitle` and returns "Details · <title>" for one record with nothing pending; 2+ keep "N more: claims". The label is now `escapeHtml`'d, since it carries record text. CSS cuts it to one line with an ellipsis. Follow-up: at 1440 the fold row spanned the wide section and ran to x=1300, so the summary is capped at the text measure (`calc(var(--measure) * 17 / 14)`: 58ch of the 17px body, said in the row's 14px).
- **R5-5:** the stamp is built in refresh.ts `verifiedLine` and laid out in po-kit-view.ts `statusLineHtml`, not render.ts; both changed. The status slot now uses the meta row's pattern (flex groups, the dot drawn in the gap before each group, the row clipped), so at 390 the stamp drops to its own line whole and no dot ends a line. At 320 the stamp alone is wider than the line, so it wraps inside (days held by no-break spaces). Also reworded so "review" stays the records' word: library overdue reason "Check was due ..., checked by Ada", the CLI's `verify` output ("next check"), its help line and help.ts notes. The frontmatter key stays `review_by`.
- **R5-6:** `.chip::before` (the 8px type-colour dot) is gone, so the label is the word alone.
- **R5-7:** "Proposed" moves from above the title into the meta line (the meta word draws no dot, since the rail's hollow dot already marks it). The superseded trail row reuses `supersededLineHtml` (struck title link, "Superseded 6 Dec", arrow to the replacement's trail row) on one line, two at 390. The replacing row drops "Replaces ..." only when the replacement has taken effect. "Would replace" for proposals stays, since the target row says nothing yet.
- **R5-8:** `decisionChip(l, counted)` leaves out "To review" on the card when `e.pending > 0`; a draft still says Draft; the Decisions view is unchanged. Card meta (`.card-m`) is the header's flex pattern; `.card-dt` is `display:contents`, so each item wraps alone.
- **R5-9:** the scroll rule is armed by the first touchstart, wheel, keydown or pointerdown (capture, passive). Until then a scroll only re-tucks. `ly` keeps tracking while unarmed: Chrome fires the wheel event after the scroll has moved, so resetting it on arm read a zero delta (caught by the test).
- **R5-10:** the strike stays on `.rtitle`, and the body is graphite. The Why entry's body (`.why-i`) got the same, so the old text reads the same in both places.
- **R5-12:** the author's hidden `#slugline` / `#readline` ("Showing N of M blocks, about N min") is dropped: the element, its fill, `readLine` and the `.rl-*` CSS all went. `#meta-min` is still filled. Library `.bar` rule: 3px brand pink became 1px `--hair`. DESIGN.md: a superseded one-liner may take two lines on a phone.
- DESIGN.md updated for R5-5, 6, 7, 8, 9, 10, 12.

## Seen, not this lane's
- R5-2 is still visible in launcher-hash-why-390-dark: the two-root flow's left boxes are cut (lane r5-drawn).
- Library at 390: the Sort select's "Last changed" is clipped at the right edge (top-library-390-*). Not checked against main.

## Old tests these changes break (tests deferred, not fixed)
Measured on 15 likely files, run the same way on this branch and on a detached main 735279a: 44 failing here against 32 on main, so 12 are new (main's 32 were already red before this lane). The new failures per file, with what each one pins:
- tests/r4-records.test.ts: 3 (the old stamp "review by" / "review was due", and a slot text joined with " · ")
- tests/r1-records.test.ts: 3 (`.tr-k` "Proposed" above the trail title)
- tests/decisions-readability.test.ts: 1 (`#trail .tr-k-proposed`)
- tests/trail-view.test.ts: 1 (`<p class="tr-was">Replaces` on a trail row, and the old superseded title line)
- tests/approval.test.ts: 1 (`.tr-was` "Replaces d-renew." on the trail)
- tests/library-r2.test.ts: 1 ("Review by 9 Mar 2027")
- tests/launcher.test.ts: 1 ("phone tuck": it scrolls with `scrollTo` and no input, so the mark now stays tucked; a wheel first would fix it)
- tests/r3-polish.test.ts: 1 (the reader's `figure{margin-right:-44px}`)
Also broken but already red on main, so not in the 12: reader.test.ts and a11y-fixes.test.ts pin `#readline` / `readLine`, and tests/honest-page.ts reads `#readline .rl-long` (R5-12 removed it; `#meta-min` holds the reading time). The exact-name diff was cut short at handoff: only the per-file counts were compared.

## Skips
None.

LANE DONE
