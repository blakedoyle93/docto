# Lane r2-chrome results

Branch r2-chrome, cut from main 2225f14, head c97ced5. Not pushed, not merged.
Gate: `npx tsc -p .` green at c97ced5. Lane tests: tests/r2-chrome.test.ts + tests/r2-drift.test.ts 37/37 (full suite not run: tests deferred).
Walk: `npm run build && node scripts/render-check-r2-chrome.cjs <item>`, 390+1440, light+dark, author+reader, ports 4910-4912. Shots in docs/render-check/r2-chrome/, all looked at.

| # | Item | SHA | Proof (test / walk) | Shots |
|---|------|-----|---------------------|-------|
| 1 | F1 phone tuck is the rest state | dbbbb98 | "F1: under 700px the launcher rests tucked..."; walk 1: tucked at rest, out on scroll up | 1-*-rest, 1-390-*-scrolled-up |
| 2 | F2 rail + crumb hold the jump's section | f95ca68 | "F2: after a #r= jump..."; walk 2: deep link + hash change | 2-*-deeplink |
| 3 | F3 arrival box from .jf, stays to next click/scroll | 6c5c829 | "F3: the arrival box stays..."; walk 3 | 3-* |
| 4 | F4 far jumps land at once | 1473501 | "F4: a jump farther than 2 viewports..."; walk 4 | 4-* |
| 5 | F5 one Menu fold open | 928b4df | "F5: Menu folds open one at a time"; walk 5 | 5-* |
| 6 | F6 Jump to numbered, current mark, hidden with rail | 8a0bf65 | "F6: Menu Jump to carries..."; walk 6 | 6-* |
| 7 | F7 reader bar comment box dropped | 56a3229 | "F7: the reader page has no boxed comment count..."; walk 7 | 7-*-bar, 7-*-menu |
| 8 | F8 rail hide in localStorage | 94ac75c | "F8: a rail the reader hid stays hidden..."; walk 8: live reload + plain reload | 8-* |
| 9 | F9 Comments row hidden at zero; F10 note fades on scroll; F12 pink rings | 2b29d69 | "F9, F10, F12: ..."; walk 9 | 9-* |
| 10 | Sources' controls named for their source | e7ab2aa, walk 099d77c | "item 10: a source's controls are named..."; walk 10: author labels "Comment on Hacker News 1/2", no generic label, no two "Show all"; reader is the simple render (no per-record comment buttons) | 10-*-sources-open |
| 11 | Drift: Caution label, schema was: spacing, dead .sec-more | 491b96d | "item 11: drift against DESIGN.md" (3 tests); r2-drift test 3 now pins .sec-more gone; walk 11: computed ::before text-transform none / letter-spacing normal; was chip padding 0 | 11-*-caution, 11-*-reader-schema-was |
| 12 | Launcher motion once after load, then still | c97ced5 | "item 12: the launcher moves once..."; launcher.test.ts idle test updated; walk 12: moving in first seconds, at-rest clips at 10s and 12s byte-identical, animations finished, hover still 1.18 + tilt | 12-*-rest-10s, 12-*-rest-12s, 12-1440-*-hover |

## Skips
- F11, F15: skipped per brief.
- F13: superseded by item 12.
- F14: done in r2-editing 6.

## Judgement calls
- F1: reduced motion keeps the tuck place, without the slide.
- F7: CSS-only hide in CHROME_CSS (ask-client.ts is avoid-listed); trace showed bar box and Menu row both call asksOpen on the same list.
- F9: the Comments row hides at zero open even when resolved threads exist (that list is then reachable only from inline cards).
- F10: no auto-timeout; the note goes on scroll, jump or Dismiss.
- F12: rings left blue outside the lane: ask-client.ts (13), author-client.ts (4), elements.ts (2), playback.ts (1).
- 11b: the double gap was code's .3em inline padding stacked on a real space; fixed with `code.sch-was{padding-inline:0}` (also fixes "was: text  null" after the chip), that rule only.
- 11c: .sec-more was dead (only DEPTH_JS unhid it, and DEPTH_JS no longer exists); cut the button and its CSS in reader.ts, print.ts, mock-view.ts. tests/reader.test.ts still imports DEPTH_JS (pre-existing break, tests deferred).
- 12: the open Menu now pauses the launcher's animation instead of `animation:none`, so closing the Menu does not replay the load motion. Float keyframes start and end at rest so nothing snaps when it stops.

## Found, not fixed (outside lane)
- tests/launcher.test.ts "one launcher button named Docto menu" (reader + author) fail at HEAD and before this lane's item 12: the button is named `${NAME} menu`. Tests deferred.
- Running tests/launcher.test.ts rewrites docs/render-check/launcher/*.png and writes wave3-tuck-ref.png (restored here; main shows the same dirt).

LANE DONE
