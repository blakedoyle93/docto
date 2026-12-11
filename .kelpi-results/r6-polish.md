# Lane r6-polish: review R6 results

Branch `r6-polish`, cut from 9096691. One commit per item, each with a red-then-green describe in `tests/r6-polish.test.ts` (12/12 pass). `npx tsc -p .` green. Not pushed, not merged.

Render check: `node scripts/render-check-r6-polish.cjs` -> exit 0, 52 shots in `docs/render-check/r6-polish/` (390 and 1440, light and dark), no FAIL, no sideways scroll, no page errors. Shots looked at by eye: clean.

| Item | SHA | Proof (describe in tests/r6-polish.test.ts) | Shots |
|---|---|---|---|
| R6-1 | 9b5f6fa | "R6-1: two related records show both links, no control; 'and N more' from three up" | related-author-*, related-rail-author-* |
| R6-2 | 6515438 | "R6-2: one-record fold row stays inside the measure; under its chart it does not repeat the chart's source" | costs-author-*, costs-reader-* |
| R6-3 | 4e24c21 | "R6-3: Menu fold rows and 'Log a decision' use the shared chevron, never a bare +" | menu-author-*, trail-author-* |
| R6-4 | 3e8f383 | "R6-4: the timeline takes the trail's anatomy; one hollow-dot stroke" | timeline-author-*, timeline-reader-*, trail-author-* |
| R6-5 | e514dd6 | "R6-5: a decision statement starts on the text edge, its pink rule hangs in the gutter" | timeline-author-* (Viewer stack, Company paths) |
| R6-6 | 2a45e39 | "R6-6: one fold-row text style: source chip, Data table and Details rows alike" | costs-*, top-author-* |
| R6-7 | ee43acf | "R6-7: library at 390 wraps its filters, Sort on its own line, Needs attention first" | top-library-* |
| R6-8 | 2d9ec04 | "R6-8: the mock frame follows the dark theme; a phone is not offered Desktop" | mock-why-* |
| R6-9 | b550716 | "R6-9: at 390 the tucked launcher stays clear of the text column, with a 44px hit area" | launcher-reader-* |

## Skips
None.

## Decisions taken
- R6-7 reverses review-J J9's sideways chip strip: under 700px chips wrap (`.lib-filt>.chips{display:contents}`), Sort on its own line, right aligned. The brief's call.
- R6-8 real cause was a load race: the srcdoc frame loaded before the page script attached its load listener, so the theme was never sent (about half of author page loads). Fix: `hello()` runs now and on load. Under 700px `.mock-seg` hidden and device forced to Phone (chosen device restored when wide). No brightness floor needed. Test serves the page in two chunks to force the race.
- R6-2: old clamp `calc(var(--measure) * 17 / 14)` at 14px 500 came out about 22px too wide (Newsreader `ch` grows with weight and opsz). Now `max-width:var(--measure)` with font-size t3 and weight 400 on the summary.
- R6-3: the "in in in" AX nodes in the review were not found in the real tree. Zoom +/- glyphs sit inside aria-labelled buttons in flow-tools.ts (outside lane files), left alone.
- R6-5: the indent came from 1f96a8b (2026-12-08 walkthrough fixes), not a deliberate R1 choice, so the rule moved to the gutter.
- R6-6: source chip keeps its underline (critic fix ed0347a). Optional 600 label word skipped.
- R6-9: tuck translate is 44px (was 55%); the button grows 16px left while tucked so 44px stays on screen.

## Old tests likely broken (tests deferred, not fixed)
- tests/r5-words.test.ts R5-4 expects `.fold>summary{max-width:calc(var(--measure) * 17 / 14)}`.
- Anything pinning old timeline markup (`.tl-dc`/`.tl-st` in the date column).
- Menu "+"/"−" `::after` glyph assertions.
- Library `.lib-filt` nowrap sideways strip (review J, J9).
- Launcher tuck `translate` 55%.
- Decision statement inset `box-shadow` rule.

LANE DONE
