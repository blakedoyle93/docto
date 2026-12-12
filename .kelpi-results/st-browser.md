# Lane st-browser: stale tests

Branch `st-browser`, not pushed. One commit per file. Every change carries a `// Re-pinned (stale-tests pass): ...` or `// Deleted (stale-tests pass): ...` comment naming the commit that changed main.

## Per file (failing before -> after)

### Unit (all 15 green)
| File | Commit | What |
|---|---|---|
| default-level | 8696ffa | deleted whole file (8 tests): pins removed Summary/Detail/All levels |
| a11y-wave-e | 4a9f219 | 2 re-pinned; harness: local shim for fake-dom's `#id:not(` gap |
| approval | 654a915 | 1 re-pinned (R5-7 trail) |
| approved-by | 95fcc91 | 3 re-pinned, 1 deleted (two author-hint tests merged into one absence pin) |
| ask-author | 744045f | 1 re-pinned |
| ask-toolbar | 4e099a0 | 6 re-pinned (three-verb toolbar) |
| ask | a28c4b3 | 2 re-pinned |
| asks-panel | 3a31c16 | 4 re-pinned, +1 reader plain-list pin |
| author-image | 2d6c021 | 4 harness (write carries page base incl. figures digest) |
| author | ba38bc0 | 1 re-pinned |
| calm-reader | 4e190d8 | 16 re-pinned, 1 deleted (Engineer-lens approval fold) |
| conflict, decisions | 5e4b2b5 | 3 + 1 re-pinned |
| decisions-readability | 8435cd0 | 1 re-pinned, 5 deleted (Summary level) |
| diagram | e899907 | 5 re-pinned |
| draft-stash | aa4e622 | 2 re-pinned/harness + **src fix** |

### Browser (each run alone, all green)
| File | Commit | Before -> after | What |
|---|---|---|---|
| calm-chrome | 07fedfc | 35/59 -> 0/48 | 11 deleted (lens UI, Review N flow, forced colours...), re-pinned status slot, Doctopus menu, U6 logo, .view-lede; harness seeds `docto-au-own` |
| calm-grid | 6b2caa5 | 52/76 -> 0/51 | deleted Review N, per-section depth, depth control x3; re-pinned U6 rail 27%, S9 relation rows, outline fold |
| a11y-fixes | 3a40b28 | 5/37 -> 0/32 | 5 deleted (Why view, lens/level, read line); A-09 zoom re-pinned |
| calm-reader-chrome | 7175660 | -> 0 | re-pinned chip, no lenses, no reader pending marks |
| live-author | f16b3fd | -> 0 | Esc cancels at once (U3) |
| r5-words | 5872120 | -> 0 | R6-2 fold row |
| launcher | f50e41f | -> 0 | Doctopus menu, 44px tuck; harness arms tuck with a wheel |
| r1-page-b-chrome | a7290af | -> 0 | count is the Menu's Comments row |
| r1-page-c-chrome | 63760a7 | -> 0 | Record feedback only; Jump to under 1100 |
| note-chrome | 14b300b | -> 0 | no reader pending mark; Summary test deleted |
| r2-chrome | dfc4fa9 | -> 0/14 | 44px tuck, wheel arming + **src fix** |
| md-table-chrome | 33a087b | -> 0/42 | no lens hash; cut-off lead test deleted |
| schema-chrome | 6c5f601 | -> 0/18 | Change column folds <700px, ERD one tab stop; lens test deleted |
| r2-drawn-chrome | 7022f92 | 2/11 -> 0/11 | top-to-bottom drawing <700px, Steps fold |
| walkthrough | 285755f | 11/29 -> 0/28 | one Record feedback row; octopus/pill stops; denied mic; Voice note test deleted |
| mock-side-chrome | 7671059 | 9/25 -> 0/25 | harness opens Steps fold; two mocks inline; no Desktop <700px; reader no review mark |
| round-trip | 3a8e06d | 2/17 -> 0/17 | import via Menu; folded cards; Cancel -> Comments heading; reader plain list |
| wave3-wide | d88fa7d | 9/15 -> 0/13 | harness unfolds teasers; flow tools bottom right; 2 step-strip tests deleted |
| chrome-links | ed4fe63 | 33/48 -> 0/39 | Doctopus Menu (Record feedback first, Share per J11, Jump to at 390 only); role-link x5, lens/level, Why heading, Menu-views tests deleted |

## Src fixes (smallest, real regressions)
- **aa4e622** `src/ask-client.ts` heldLoad: a reply restored after reload was wiped by the held-comments redraw; it now keeps open reply forms across the redraw.
- **dfc4fa9** `src/chrome-client.ts` launcher tuck: `:not(:focus-within)` -> `:not(:has(:focus-visible))`, so a tap/click on the tucked launcher opens the Menu instead of re-tucking.
- Render-check shots for both at 390 and 1440: `docs/render-check/stale-st-browser/`.

## Gate (2026-12-13, HEAD 3a4af2b)
- `npx tsc -p .` clean; `npm run -s build` ok.
- Unit: 15 files, 248/248 pass. Browser: all 19 files run alone, 0 failures (a11y-fixes 32, calm-chrome 48, calm-grid 51, calm-reader-chrome 15, launcher 17, live-author 7, md-table-chrome 42, mock-side-chrome 25, note-chrome 8, r1-page-b-chrome 12, r1-page-c-chrome 28, r2-chrome 14, r2-drawn-chrome 11, r5-words 18, round-trip 17, schema-chrome 18, walkthrough 28, wave3-wide 13, chrome-links 39).
- Scratch probes deleted. Nothing pushed.

## Calls to check
- Comment buttons not uniquely named (two "Comment on this claim").
- Approved claim backed only by pending evidence has no mark of its own on a reader page; header counts it "1 to review".
- Reader sees pending evidence among sources, unmarked, inside the tucked group (code comment says a reader sees neither).
- Dead markup `<button class="dec-stub" hidden>` (render.ts ~610), no script uses it.
- ask-toolbar: Tab cycles the three toolbar actions.
- Served (simple) page writes no approver title on the id (render.ts:459 `!ctx.simple`).
- At 390 the reader's comment sheet covers the launcher, so the Menu is unreachable until the sheet is shut.
- DESIGN.md:46 wordmark position vs U6 logo at the bar's left edge.
- DESIGN.md:18 rail clamp text stale (since U6: 27%, 220-380px).
- Deepest flow zoom: a node can be wider than the frame, so Tab cannot show the whole focus ring.
- Undo toast only appears on the load after this tab's own change (calm-chrome harness seeds `docto-au-own`).
- Long claims beside any visual (table, code, mock) always fold to a teaser in the one view (mock-side, wave3-wide harnesses unfold them).
- A recording's clean save shows no "saved" line (agent progress line takes the slot); walkthrough tests wait on the manifest.
- After Import comments > Apply at 1440 the Comments panel stays open over the margin card it just added; the author must shut it to reach the card (round-trip closes it).

LANE DONE
