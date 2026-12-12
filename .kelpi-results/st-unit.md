# Lane st-unit: stale tests, unit half

Branch `st-unit`, cut from main 7697c04. Not pushed. 70 lane files (tests/wave2-review-button.test.ts deleted, so 69 on disk plus the deletion).

## Gate (2026-12-13)

- `npx tsc -p .`: clean.
- `npm run -s build`: clean.
- `npx vitest run <lane files>`: 1,434 of 1,438 pass. The 4 that failed are wall-clock budgets, failing only under load (load average 112 from other sessions at the time): md-table "table time" x2 (2 s budget, measured 2.3 to 2.9 s) and limits-review "emphasis nested 3,000 deep" x2 (10 s parse budget). Both files pass alone, 118 of 118. Not changed: loosening a time budget would weaken the test.
- Re-run 2026-12-13 at load average 21: 1,438 of 1,438 pass, the 4 timed tests included.
- `tests/_tmp.test.ts` does not exist.

## Per file (deleted / re-pinned / harness / src)

Deleted tests pinned a removed feature (lenses, depth levels, Summary/Detail/All, the Review N button). Re-pinned tests follow a main change made on purpose; the commit or ledger item is named in each test's comment.

| File | Deleted | Re-pinned | Harness | Src |
|---|---|---|---|---|
| navigation | ~12 | 0 | 2 | |
| elements | 1 | ~22 | 2 | |
| playback | 0 | 18 | 1 | |
| inline-edit | 0 | 12 | | |
| trail-client | 0 | 12 | 2 | |
| inbox | 1 | 11 | | |
| inbox-fixes | 0 | 6 | | |
| trail-view | 0 | 10 | | |
| reader-defaults | 6 | 2 | | |
| ring | 0 | 6 | | |
| graph-honest | 0 | 2 | | |
| pending | 0 | 5 (2 replaced) | | |
| r4-records | 0 | 5 | | |
| graph | 0 | 5 | 1 | |
| mock | 4 | 1 (1 added) | | |
| r1-records | 0 | 5 | | |
| slice7-simple | 1 | 4 | | |
| wave2-review-button | file (6) | | | |
| flow-phone | 0 | 4 | | |
| r3-drawn | 0 | 4 | 1 | |
| standalone | 0 | 4 | | |
| edit, hostile-hash, library-r2, library, no-approvers, note, one-draw, rename, schema, wave2-wordmark | 0 | 3 each | | rename: 1 doc path |
| slice7-defects | 1 | 2 | | |
| impact | 0 | 2 | | |
| limits-review | 0 | 0 | | 1 (render.ts) |
| live-events | 0 | 0 | 1 | |
| logo, look-d6 | 0 | 2 each | | |
| page-weight | 0 | 2 | | |
| r1-announce, r1-comment-count, r2-drift, r2-editing, sequence, undo, wave2-no-ai | 0 | 2 each | | |
| walkthrough-fixes | 1 (lens tooltip) | 1 | | |
| polish | 1 (applyLens) | 0 | | |
| evidence-src, friction, lens-flag, live-say, md-table, options, pick6-suggest, po-kit, print, r1-export-notion (4 snapshot files), r2-framing, readme-quickstart, reviews-cli, server, ticket, timeline, wave-f-merge, wave-f-nits, wave3-calm (split in 2) | 0 | 1 each | | |
| r1-approved-words | 0 | 0 | | 1 (comments) |
| reader | ~25 (secPlan x8, Summary level x4, five-minute read x4, section raise x4, lens switch x3, readLine, depth-hidden start) | ~20 | harness rebuilt | |
| render | 4 depth-store tests and 1 todo | 7 | | |

reader.test.ts harness: `readerPage` now runs the page's own `secSync`, `readItems`, `revealRecord` and `setApprovedOnly`, with the page's DOM helpers (`own`, `setHid`, `setAttr`, `setText`) read from a built page so it runs what ships. Reading time is read from `#meta-min` (R5-12 removed the "Showing N of M" line) and from the page's own `readCount(readItems())`.

## Src changes

1. `src/render.ts` (fdb036f): `nearOf(ctx)`, a WeakMap memo on the draw ctx, reads each record's section neighbours, section conflicts and by-id map once per draw. Before this, `renderRecord` filtered `ctx.doc.records` once per record, which is quadratic: limits-review counted 2,023 reads per record at 1,000 claims and 8,023 at 4,000. Now it is constant (24 at 300). Output is byte-identical on all 3 examples x reader/author/simple once nonces are normalised, so there is no visible change and no render-check shots were taken.
2. `docs/design/author-review/author.md` line 3: old repo path scrubbed to `<repo>/` (the rename test scans docs).
3. `src/author-client.ts` line 2062 and `src/chrome-client.ts` (signoffHtml doc comment): "12 of 102 signed off" becomes "12 of 102 approved", which is what the row says. The author-client comment ships inside the page script, so r1-approved-words saw the old words. Comment only, no rendered markup changed, so no render-check shots.

## Calls to check

- Dead `#contra` panel: still drawn, but S7 (f72620a) dropped its header button and `contraButtonHtml` has no caller, so nothing opens it. Also dead: the `button.q-el` handler (src/elements.ts), the `mockOpenClick` / `a.mock-open` wiring (src/mock-view.ts), and `whyButtonHtml` (`#why` is reachable only by `#view=why`).
- src/decisions-view.ts: the undated-only line ("The one decision here has no date yet, so there is no trail to draw.") can no longer be reached, because trailHtml returns early when nothing is dated (P23, c13f9d5).
- Word drift: announce and the author page say "not approved yet" (d446899), but `export --md --mark-pending` still writes "*(not reviewed)*" and the CLI prints "39 not reviewed".
- Reader script comments still describe removed things ("Review N replaced its button", "a depth click redraws every section", "a lens opens dozens of records"). The `approvedOnly` hooks have no control that turns them on.
- page-weight: the doctopus-research page grew from 626 KB (three lenses, ec0303b) to 752 KB (page script 166 to 252 KB, stylesheet 140 to 181 KB; body unchanged at 159 KB). The test is now held to today's weight, so "lighter than three lenses" no longer holds for this page. It still holds at 100 records (0.91 of the three-lens page) and at 500 (0.49).
- docs/PLAN.md:163 still describes a Save/Cancel editor. Esc discards without a word, and after a reload the Undo toast says "Deleted." and needs Undo then Apply.
- `claimConfidence`'s lens param has no caller; the ring tests still exercise it.
- Brand drift: 49 lines in 10 src files spell the name outside src/brand.ts (pinned as a DRIFT list in rename.test).
- flow-phone: 1px tolerance at 320 for everything.md dg-states (278.4 in a 278 frame, matching the page's own `cw + 1`).
- honest-page.ts lost `level` and `lens`: st-browser files that import it must not call them.
- look-d6: the pink allowlist gained `.stg-decided` (R4-10). The amber list gained `.au-rule::before`, `.doc-ver-due`, `[data-warn]`, `.fig-old`, `.xq-flag/.xq-rev/.xq-drift` and `.tk-old`, all of which read as draft or flag. DESIGN.md line 13 names no list.
- live-events: the spy skips the history watcher by stack frame (`versions.ts`), because the server now holds two watchers per served doc.
- impact: a claim written between impacts no longer splits the tile row (section plan).
- slice7-defects: a top-down wide flow no longer carries `fl-alt`, because the record's own layout is already tight.
- `docs/logo/wordmark.svg` still has `aria-label="docto"` and the README alt text is "docto". Not tested; looks like a leftover.
- render.test: the per-record Connections list is gone (S9 rail), and nested evidence is not a graph node, so no graph link goes to it.
- pick6-suggest: the agent may replace its own waiting suggestion (6170c21 critic round). A second `reviews suggest` on the same ask now succeeds; a reader's suggestion is still never replaced.
- sequence: the narrow-open test drives `wireSequences` with a fake figure (`.pb-fold` opens under 480px, 82844d6).

LANE DONE
