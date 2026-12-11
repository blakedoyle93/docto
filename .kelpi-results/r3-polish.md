# Lane r3-polish results

Done: 6 of 6 items, plus one fix found on the walk (5b). Branch r3-polish, cut from main 6db7ab8, not pushed or merged.
Tests: tests/r3-polish.test.ts, 10 tests, green. Each was red first (watched fail, then fixed). `npx tsc -p .` green. Lockfile rolldown/binding count 48 (`npm ci` used).
The full suite was not run (tests deferred). Neighbouring files that were run fail the same way with and without this lane's changes (checked by swapping src back to the previous commit):
- tests/look-d6.test.ts + tests/a11y-fixes.test.ts: 6 failures (amber scan, lens/Why view, zoom), same before item 1.
- tests/r2-drawn-chrome.test.ts: 2 failures (390 cut-edge fade, 1440 sequence step list), same before item 3.
- tests/flow-layout, flow-phone, diagram, flow: 11 failures, the same 11 before item 6.
Shots: docs/render-check/r3-polish/ (reader on :4950 and author on :4951, examples/doctopus-research.md copied to the scratchpad). I looked at every shot (contact sheets).

## 1. Focus rings brand pink, 2px (05dbd67)
- Every `:focus-visible` rule still drawing with `var(--blue)` in ask-client.ts (11), author-client.ts (4), elements.ts (6) and playback.ts (1) now uses `var(--brand-pink)`. Outlines are 2px. SVG focus strokes (flow node or edge, schema edge, comment pin circle) are pink and keep stroke-width 3 (DESIGN.md: focused flow nodes are pink, 3px). The ERD box (`.sch-box`, schema-view.ts) was already pink.
- Proof: computed stroke on a focused flow node is rgb(216,63,139) in light and rgb(255,141,182) in dark, in all 8 combos. Shots: 1-focus-{reader,author}-{390,1440}-{light,dark}.png.
- Left alone (not focus): `mark.q-on` (ask-client.ts:237), `.rec.q-rec-on` (:238), `.ev-chip.q-rec-on` (:239), the drag outlines `.ap-import[data-drag]` (:305) and `.asks-panel[data-drag]` (:352), `.au-panel` border-left (author-client.ts:27), `.query .cite` colour, `a.qdot` fill, playback's current-step colours (playback.ts:124-133), `.el-menu button:focus-visible` (background `--blue-tint`, not a ring).
- Also left: ink rings that are not blue. `.pop` (Ask popup, ink fill, 3px ink: the DESIGN.md paper/ink rule) and `.au-changes` (author-client.ts:76,82).

## 2. No tracking on labels and buttons (b759637)
- Removed `letter-spacing:.03em` from ask-client, author-client, reader, decisions-view, code-block, guide-client, graph-view and start-page. I also removed `.02em` from ask-client (4 rules) and elements.ts `.ask-chip`: that is still tracking on labels (DESIGN.md:9). This extension is my pick as the lane, not Blake-approved.
- Proof: test scans every lane file for positive letter-spacing (none). Computed letter-spacing on the Comments panel head and Close is `normal`. Shots: 2-tracking-*.png (Comments panel head; the visible tracked buttons are only in that panel and popups).
- Skipped (not my files): nav-client.ts:43 `.nn-x` .03em; render.ts:709 `.btn` .03em, :1338 `.lib-back` .03em, :847 Caution label .06em uppercase. Also not owned: timeline-view.ts:40 `.tl-date` .04em (tabular dates).

## 3. One chevron rule (2e049c2)
- playback.ts no longer draws its own `.pb-fold>summary::before`. reader.ts's one disclosure-glyph rule now lists `.pb-fold>summary` (shut, open, reduced motion). Because mocks now use `.pb-fold`, they get it too.
- Left alone: guide-client.ts:73 `.gd-meter>details>summary::after` is a separate 6px chevron, always pointing down, on the right. It is a different glyph, not merged; a candidate for later.
- Shots: 3-chevron-shut-*.png, 3-chevron-open-*.png (right when shut, down when open, every combo).

## 4. Mock step list folds (3f86aeb)
- mock-view.ts wraps `ol.mock-steps` in `stepsFoldHtml` (the same `details.pb-fold` markup as a flow): closed, "Steps · N". It is open in print and with script off through PLAYBACK_CSS, which every page carries.
- Coordinator pick: the live caption ("Step 1 of 3 Design overview") is visible again. r2-drawn 5 (b4e58de) hid it because the open list marked the current step. With the list folded, the caption is the only visible place that says the step (P13). I updated one expectation in tests/r2-drawn-chrome.test.ts (live `seen: true`) to match.
- Shots: 4-mock-steps-*-390-*.png, 4-mock-steps-open-*-390-*.png, 4-mock-viewport-{reader,author}-1440-{light,dark}.png. The full-page clips at 1440 drew the sticky device empty (a capture artifact), so I swapped them for viewport shots.
- Seen, not mine: at 1440 the author's mock device is taller than the reader's (the side-panel height differs). This was there before this lane.

## 5. 390 frame width (98d6eaf, plus 5b 0d6fdca)
- Cause: render.ts:733 (r2-chrome) gives a reader's main 44px more right padding under 700px for the floating mark, so reader frames were 306px against the author's 350px.
- Fix in reader.ts: under 700px, `html:not([data-author]) .rec>.rbody>figure{margin-right:-44px}`. Drawn frames take the gutter back; text and notes keep the inset.
- 5b, found on the walk: render.ts:968's scroll fade mask on `.doc-section>.rec[data-type=mock]` (meant for the sticky side panel) clipped the widened mock to the record's box. The bezel and the Phone/Desktop control were cut at 326px. reader.ts now turns the mask off for a reader's mock under 700px; a stacked mock doesn't scroll on its own, so the mask has nothing to fade.
- Proof: at 390 every drawn figure (flow, diagram, sequence, mock, chart, timeline) is 350px on both pages, scrollWidth 390 (no sideways scroll). A hit test inside the bezel at x=327-330 lands on the iframe. Shots: 5-frame-*.png, 45-viewport-{m-ask,f-ask}-{reader,author}-390-light.png.
- Trade-off: a frame now runs under the floating mark at rest (the mark tucks while scrolling). The 44 is copied from render.ts. If r2-chrome changes that gutter, change reader.ts to match (a shared variable would need render.ts).

## 6. Back edges at 390 (f49c859)
- flow-layout.ts: in the phone drawing only (tight + crop, top-to-bottom), a back edge leaves its box from the side, runs along a lane outside the node column, and enters its target from the side. A forward edge whose straight line would cut a box takes the other side's lane. That second rule goes past the brief (lane pick): the demo's Record store → Answer service clipped the Reader question box. Shorter spans sit nearer the column, so nested lanes don't cross. A side whose way out is blocked by a box in the same row is skipped. Labels slide along the bent path. The wide drawing is unchanged (still one straight line per edge).
- Proof: test checks the demo context diagram and a review loop: no edge crosses another or runs through a box, the back edge has 3 segments on a lane outside the column, and every point is inside the width. Shots: 6-diagram-*.png (390: left lane for "author approves", right lane for the skip edge; 1440 unchanged).
- Seen, not mine: the wide (1440) context diagram's own "author approves" back edge runs over the top row. Out of scope (wide drawing).

## Not done or skipped
- Full `npm test` not run (tests deferred). No push, no merge.

LANE DONE
