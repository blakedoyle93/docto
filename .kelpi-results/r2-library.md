# Lane r2-library results

Branch r2-library, spec docs/research/2026-12-11-iterative-review/review-J.md. Shots in docs/render-check/r2-library/ (390 and 1440, light and dark), all read by the lane.
Gate: `npx tsc -p .` green. `npx vitest run tests/library-r2.test.ts tests/library-page.test.ts tests/library.test.ts tests/share-downloads.test.ts`: 92 pass, 3 fail. The 3 failures were failing before the lane started (tests/library.test.ts: script hash, "asks the network for nothing", "no tag ... from doc's text": script count 3 vs 2).

| Item | SHA | Proof (tests/library-r2.test.ts) | Shots |
|---|---|---|---|
| J1 attention first, amber only on attention, neutral "N to review" | a6dcfab | "J1: docs that need attention come first" | j1-lib-* |
| J3 one review vocabulary (approved / to review), Review by | f2089ce | "J3: one review vocabulary" | j4-lib-* (Why Doctopus card: Review by 9 Mar 2027, To review chip) |
| J2 + J8 snippet is a link; title and Enter open the hit; "and N more in this doc" | cc1270e | "J2 + J8" | j2-search-* |
| J4-J7 each fact once: no conflict pill, no doc count line (live line .vh unless filtered), Created in tooltip, no sections, no No status pill, no Latest decision label, latest-decision hit marked in place, "Proposed by" | fa40399 | "J4-J7"; library-page.test.ts search test updated | j4-lib-*, j7-search-* |
| J9 one sideways filter row at 390; first card y=263 of 844 (31%) | ad9631a | "J9" | j9-lib-* |
| J10 whole card opens the doc; J13 decision rows (11.5rem state column, padded rows with a 44px hit area, doc name linked); J14 dark outline pills; J15 labels 600 14px, sentence case, no tracking; J16 / hint hides while typing; J17 definition line only with Needs attention on | 6b0a608 | "J10, J13-J17" | j10-lib-*, j10-hover-* (whole card hits the title), j13-decs-*, j17-attn-* |
| J11 + J12 Share: no Copy link or caption on http loopback; rows Web page, Markdown file, Zip with comments; one left edge; empty status takes no height | d6b78da | "J11 + J12"; share-downloads.test.ts and r1-page-chrome.test.ts labels updated | j11-share-* |

## Deviations and notes
- J12: the server's zip holds index.html, reviews-export.json and README.txt, no sources, so the row says "Zip with comments", not the brief's "Zip with sources". Blake approved this on 2026-12-11.
- QA note (a typed search showed every card): not reproduced. 8 runs typed into #lib-q with the keyboard ("approval" and "webhook", 390 and 1440, light and dark). Every run filtered correctly (5 of 8 and 0 of 8).
- J17 with the script off: the Needs attention definition is hidden (`hidden` attribute). The filter it explains needs the script too, and each card's reason block still says why that doc is flagged.
- J9: at 390, Needs attention and Sort sit at the scrolled end of the row. The default sort is already "Needs attention first".
- tests/r1-page-chrome.test.ts (a browser test) got the new row labels but was not run (tests deferred).

LANE DONE
