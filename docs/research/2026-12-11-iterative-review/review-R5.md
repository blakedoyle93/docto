# Whole-page review, round 5 (2026-12-11)

ui-designer, read-only, main 0cdf04f (r4-records and r4-drawn merged). Skill `doctopus-review` followed: whole-page pass first, then components against principles.md.

Pages: 4870 author doctopus-research ("Docto tool"), 4871 reader same doc, 4872 author why-doctopus, 4873 library.
Shots: `docs/research/2026-12-11-iterative-review/shots-r5/`, 28 files. Names: a = 4870, r = 4871, w = 4872, l = 4873. The role guard only lets this role write under its own working tree, so this file and the shots are in the worktree `.claude/worktrees/agent-aebd6e402a77c2ae7/`, not in the main checkout: copy them across.

Limits that shape every fix line: no shell and no grep in this role, so `scripts/redundancy-scan.cjs` was not run (no scan output came with the brief) and selectors come from the accessibility tree and the shots. File names are the ones DESIGN.md or the ledger already cite; "file not located" means exactly that. Shots were taken right after each navigation, so an arrival ring is mid-fade in some.

Not re-raised: everything settled in LEDGER.md, done in review-R4.md, queued in lane r4-reading (bare "–" at 390, Play on the Steps row, sequence step folds, tracking leftovers, reader selection row, recordHash, mcp.md), and the two known leftovers (1440 context diagram back edge, guide meter chevron).

**Result: not thin, but small.** 12 findings, all size S, none blocking. Two are worth doing first (R5-1, R5-2: both cost reading width on a phone). The rest are consistency and say-it-once items. The r4 changes themselves all landed as specified (see Clean).

## Findings, ranked

### R5-1. Reader prose at 390 is about 50px narrower than the author's (S)
- Where: 4871 reader, 390, dark. `shots-r5/r-390-dark-top.png`, `shots-r5/r-390-dark-decisions.png`; compare author `shots-r5/a-390-light-decisions.png`, `shots-r5/w-390-light-top.png`.
- Wrong: on the reader page the lede and every prose record end near x=290 to 305 of 390, leaving a right margin of about 85px against 20px on the left. The same records on the author page run to about x=340. Headings, the timeline caption and drawing frames use the full width on both, so only prose is short. The reader gets about 30 to 36 characters a line where the author gets about 42, on the page that exists for reading. R4 mentioned this as a note for r3-polish; r3-polish fixed the frames only, and it is not in the r4-reading queue.
- Principle: P1 (the text column is the product), P18 (phone is a first-class reading width), P19.
- Fix: under 700px give `.rec` prose the same right edge on both pages (100% of the column, DESIGN.md Layout). If the space is held for the reader's comment mark, DESIGN.md already puts that mark on the record's source line under 700px, so nothing needs the gutter. Reader record padding rule (src/reader.ts; exact rule not located).

### R5-2. A two-root flow at 390 starts with its left boxes cut off (S)
- Where: 4872 author, 390, light and dark. `shots-r5/w-390-dark-flow-rest.png` (section link, 8s at rest), `shots-r5/w-390-light-flow.png` (after a `#r=` jump).
- Wrong: the top-to-bottom drawing of "A review, start to finish" is wider than the phone and its frame rests scrolled to the right end: "or records a walkthrough", "lan: what I noticed, what I'd change" and "agent only reads" are cut at the left edge, with no fade there. DESIGN.md says the frame "scrolls sideways from the first box". The single-root flow on 4871 fits and is fine (`shots-r5/r-390-dark-flow.png`), so this is the two-column case.
- Principle: P19 (each wide thing scrolls inside itself, from its start), P1.
- Fix: rest the frame at scrollLeft 0 (if the arrival code centres the figure, centre only when the drawing fits), and keep the 24px fade on whichever edge is cut. Better still for a phone: when the top-to-bottom drawing has two roots and is past the frame, stack the roots so it fits 350px. Flow narrow layout (src/flow-view.ts, src/flow-layout.ts).

### R5-3. Flow and sequence records show no title; the diagram and mock beside them do (S)
- Where: 4870 author, 1440, light. `shots-r5/a-1440-light-design.png`, `shots-r5/a-1440-light-flow.png`. Also 4872 `shots-r5/w-1440-light-flow.png`, and 390 `shots-r5/r-390-dark-flow.png`.
- Wrong: section 3 holds five drawings in a row. The first diagram has its title in bold above the frame ("Records feed lenses, and reader questions read only permitted records"). The flow under it has none: frame, Play, Steps. The sequence after it has none either. Both have a title (it is the figure's accessible name, "Ask path on the server: permitted records in, pending records out", and it is the link text other records use to point at them), it just is not drawn. A reader scrolling section 3 cannot tell what the second and third drawings are of. In the tree the diagram's summary row carries its title; the flow's and sequence's summary is only "Flow:" / "Sequence:".
- Principle: P13 (where am I), P2 (one pattern), P22.
- Fix: draw the title row on flow and sequence records the way diagram, mock, chart (under 1100px) and options do. Check against r2-drawn's "title printed twice" fix, which may have removed both copies for these two kinds. Record summary render for flow and sequence (src/render.ts; function not located).

### R5-4. "Details · 1 more: claim" is the same row five times, three in one viewport (S)
- Where: 4870 and 4871, 1440, light and dark. `shots-r5/a-1440-light-costs.png` (three identical rows on one screen), `shots-r5/a-1440-light-top.png`, `shots-r5/r-1440-light-risks.png`.
- Wrong: R4-13 added the kind so a fold says what is inside. On this doc every fold holds claims (or goals), so the added word tells the reader nothing new: Context, Auth, Costs twice and Risks all say "Details · 1 more: claim". The Costs section has two of them 170px apart, split by a risk.
- Principle: P25 (same text on every record), P4 (each fold row names what is inside).
- Fix: when a fold holds one record, name it by that record's opening words, clamped to one line, the way the trail's fallback titles work: "Details · A cached call costs a tenth of...". Keep "N more: claims" for two or more. `.fold-l` label builder (src/render.ts section fold). Second step if wanted: one fold per section (a section's folded records gather in one row at its end).

### R5-5. "Review" means two things on one line, and the stamp wraps mid-phrase at 390 (S)
- Where: 4872 author, 390 and 1440, light. `shots-r5/w-390-light-top.png`, `shots-r5/w-1440-light-top.png`. Library card: `shots-r5/l-1440-light-full.png`, `shots-r5/l-390-light-top.png`.
- Wrong: the new status slot reads "38 to review · Checked by Sam 9 Dec 2026, review by 9 Mar 2027". "To review" is record approval; "review by" is the doc's re-check date. At 390 the line breaks as "...9 Dec 2026, review / by 9 Mar 2027", so the first line starts and ends with the word. DESIGN.md says each item is `nowrap`; the stamp is not. The library card has the same pair: "Review by 9 Mar 2027" directly over "38 to review".
- Principle: P9 (one word per state).
- Fix: keep "review" for records only. Stamp: "Checked by Sam 9 Dec 2026, next check 9 Mar 2027" (and "check was due" once past); library card "Next check 9 Mar 2027". Make the stamp one `nowrap` item so at 390 it drops to its own line whole. `#doc-sl` in the header render (src/render.ts), card line in src/library-view.ts.

### R5-6. "Proposed" wears three different marks, and the record's dot breaks the R4-8 code (S)
- Where: 4870 and 4871, section 7 and trail, all widths and themes. `shots-r5/a-1440-light-decisions.png`, `shots-r5/r-1440-dark-decisions.png`, `shots-r5/a-1440-light-trail.png`, `shots-r5/l-1440-light-full.png`.
- Wrong: R4-8 set one code: filled = holds now, hollow = not yet. On the trail "Proposed" has a hollow dot. On the decision record 300px above it, "Proposed" has a filled brand dot (the same bullet "Term" and "Risk" labels carry). In the library it is a dashed chip. DESIGN.md also says a decision's dot is pink only for decided or proposed; this one is navy. So the same glyph is a state mark on the trail, the timeline and the header stage, and a plain bullet on record labels.
- Principle: P3 (every mark maps to one meaning), P9.
- Fix: record type labels (Term, Risk, Proposed) drop the bullet: the 14px 600 word is the label. If the decision label keeps a mark, it is the hollow dot the trail uses. Record label rule (`.rec` slug or label `::before`, src/render.ts or src/reader.ts; not located).

### R5-7. Trail rows put the state word in two places and say one replacement twice (S)
- Where: 4870 and 4871 trail, all widths. `shots-r5/a-1440-light-trail.png`, `shots-r5/a-390-light-trail.png`, `shots-r5/a-1440-dark-trail.png`.
- Wrong: "Proposed" sits above its title; "Superseded" and "Changes this doc" sit below theirs. Scanning down the rail the eye has to look both sides of each title. Then the Auth strategy row says "→ Readers leave comments..." and "Superseded", and four rows later the Readers row says "Replaces Auth strategy": one fact, both ends, in one seven-row list (and both again in section 7). The trail's superseded row also drops the date that the section 7 one-liner gives ("Superseded 6 Dec").
- Principle: P2 (no label above a heading), P25.
- Fix: every state word under the title, in the meta line. The superseded row becomes the same one-liner as section 7 (struck title, "Superseded 6 Dec", arrow link) and the replacing row drops "Replaces Auth strategy" on the trail (it stays on the record). Trail render (src/render.ts, region "Decisions since this doc").

### R5-8. Library card: "To review" twice, and a separator dot left at the end of a line (S)
- Where: 4873, 1440 and 390, light and dark. `shots-r5/l-1440-light-full.png`, `shots-r5/l-390-light-top.png`, `shots-r5/l-1440-dark-top.png`.
- Wrong: the Why Doctopus card says "38 records · 38 to review" and on the next line "Made  To review  8 Dec 2026 · Build Doctopus...". The second "To review" repeats the count above it and sits beside "Made", so the line reads as made and not made. Separately, "Updated 6 Dec 2026 ·" and "Updated 9 Dec 2026 ·" end their line with the dot when "Shared..." or "Review by..." wraps. The doc header already solved this (dot belongs to the item after it, never ends a line).
- Principle: P25, P9, P2.
- Fix: drop the decision-level "To review" word on the card when the card's count already says records are to review (keep it in the Decisions view, where there is no count). Give card meta items the header's separator pattern (`nowrap` item with its dot in the gap before it). src/library-view.ts (`.card-up`, `.card-dd`).

### R5-9. At 390 the launcher rests fully out after landing on a section or record link (S, qa to confirm)
- Where: 4872 and 4871, 390. `shots-r5/w-390-dark-flow-rest.png` (8 seconds after load at `#sec-3`, no input), `shots-r5/r-390-dark-flow.png`, `shots-r5/w-390-dark-decision.png`.
- Wrong: DESIGN.md says the rest state under 700px is tucked, 55% off the edge at 70%. A load at the top does tuck (`shots-r5/r-390-dark-top.png`). A load at a hash does not: the mark sits fully out and opaque, on top of the "+2" related-records control, the corner of the arrival ring, and the end of a link line. Likely the browser's own scroll to the hash is read as a scroll up, or focus lands on it.
- Principle: P18 (fixed elements never sit on the line being read).
- Fix: start tucked on every load and ignore scroll events until the first user input (touch, wheel, key). Launcher tuck logic (src/chrome-client.ts).

### R5-10. An opened superseded decision is four lines of struck 17px text (S)
- Where: 4871 reader, 1440, light. `shots-r5/r-1440-light-decisions-open.png`.
- Wrong: the closed one-liner (R4-3) is right. But a reader who opens it has chosen to read the old statement, and gets it struck through end to end, which is the hardest text on the page to read. The struck title already says it no longer holds.
- Principle: P1, P11 (old text stays readable).
- Fix: open state: body in graphite, not struck; the strike stays on the title only. Superseded body rule (`.dstate` family, src/render.ts).

### R5-11. The "+2" under a drawing is an unnamed pill outside the frame (S)
- Where: 4870 and 4872, 1440 and 390. `shots-r5/w-1440-light-flow.png`, `shots-r5/a-1440-light-flow.png`, `shots-r5/w-390-light-flow.png`.
- Wrong: under a drawn record the related-record line is one full-sentence link, then a grey rounded "+2" at x=1284, 46px past the frame's right edge (1238) and up to 200px from the link it extends. It is the only filled pill on the doc page (DESIGN.md: `--round` is for query keys only, no pills), it does not look like a fold, and "+2" does not say two of what. Its accessible name does ("2 more related records").
- Principle: P4 (a fold names what is inside), P2, DESIGN.md radii.
- Fix: put it at the end of the link as plain 14px graphite text with the shared chevron: "and 2 more". Related-records group under drawn records (src/render.ts; class not located).

### R5-12. Small alignment and drift items (S, one pass)
- Timeline caption is 6px right of the text edge (x=364 against 358 at 1440, 26 against 20 at 390). `shots-r5/a-1440-light-decisions.png`, `shots-r5/a-390-light-decisions.png`. P2: one left edge.
- Timeline row hover tint runs from x=384 to 1078: it starts between the dot and the date and ends 150px past the measure. Opened body text starts at the chevron (x=532), not under the title (x=553). `shots-r5/r-1440-light-decisions-open.png`. P2. Fix: tint the text column only, or none; indent the body to the title.
- Superseded one-liner is two lines at 390 (`shots-r5/a-390-light-decisions.png`, `shots-r5/r-390-dark-decisions.png`); DESIGN.md:54 says "never wrapped". Two lines read well on a phone: change the doc, not the page.
- Library header keeps a 2px brand-pink rule (`shots-r5/l-1440-light-full.png`); DESIGN.md:14 says the header rule is gone on doc pages, and pink on the card below means Decided. P3. Fix: hairline, or none.
- Accessibility tree only, not seen on screen (`predicted` as a visual): a hidden paragraph "Showing 29 of 57 blocks, about 5 min" follows the header on 4870 while the status slot says "All 59 approved" and the meta row already says "5 min". Two counts and the reading time twice for a screen reader. Fix: drop the hidden line or make its count agree. Header render (src/render.ts).

## Clean (r4 changes, checked)
- Header status slot: one line under the meta row on both docs, one vocabulary ("38 to review", "All 59 approved"), stamp reads "Checked by". Only the wording clash in R5-5 remains. `w-1440-light-top.png`, `a-1440-light-top.png`, `r-390-dark-top.png`.
- Superseded one-liner at rest: clean at 1440 light and dark. `a-1440-light-decisions.png`, `r-1440-dark-decisions.png`.
- Trail: shared decider line once, date once per day, fallback titles one line regular weight (two at 390), every hollow dot has its word, Doc created is a square. `a-1440-light-trail.png`, `a-1440-dark-trail.png`, `a-390-light-trail.png`.
- Timeline: rows are chevron summaries, no boxes, Done / Now / Not yet under the dates, one dot code with the trail. Clean at rest.
- Fold rows name a kind: built as specified (R5-4 is about what the kind is worth, not the build).
- Arrival ring: on the drawing's own frame, no tint, 1440 and 390, light and dark. `w-1440-light-flow.png`, `w-1440-dark-flow.png`, `a-1440-light-flow.png`, `r-390-dark-flow.png`.
- Flow edge-label boxes and node wrap: no line runs through any label; "Plan: what I noticed, / what I'd change" wraps. Clean in both themes.
- Rail and crumb after jumps: record jump, then trail, then section 6: crumb and rail followed each time. `a-1440-light-trail.png`, `a-1440-light-decisions.png`.
- Chart labels at 1440: two lines, all five distinct. `a-1440-light-costs.png`. (390 chart not re-shot.)
- Library stage as dot and word, chips for decision state only, theme switch a quiet word: clean, both themes, both widths.
- Dark theme: no dark-only defect on any of the four pages.
- No page is fully clean: 4870 has R5-3, 4, 6, 7, 11, 12; 4871 has R5-1, 4, 6, 7, 10; 4872 has R5-2, 3, 5, 9, 11; 4873 has R5-5, 8, 12.

## Whole-page pass
- Repeated text, read from the accessibility tree in place of the scan: "Details · 1 more: claim" 5x (R5-4); "Blake · Verbal · Made" on five decision records in section 7 (settled in R4-4: the record's own provenance); "Play" 4x and "Steps · N" 5x (queued, r4-reading); "Comment on this claim" and its siblings (hover only, justified in R4); "A review, start to finish. Press Play" 3x in section 4 of 4872 as rail links from three claims to the same flow (justified: each is that record's connection, in the rail, 14px).
- Controls seen and what they appear to do (not traced in code): per-record Comment (hover), source chips (fold), Details folds, Play and Steps (same step-through, queued), Zoom group per drawing (not visible at rest), Phone / Desktop on the mock, timeline rows (fold), "+N" related records (fold, R5-11), Log a decision (author only, fold with a form), Menu launcher, library tabs, search, five filter chips, Sort, theme word. No two controls on one record were seen doing the same job beyond the queued Play / Steps pair. "Comments file" is a button in the author tree that no shot shows: not traced.
- Does it need to be there: the "+2" pill (R5-11), the second "To review" (R5-8), the record label bullets (R5-6). Nothing else at rest.
- Author against reader: same words everywhere seen. The one difference is width (R5-1).

## Not seen
| What | Why |
|---|---|
| `scripts/redundancy-scan.cjs` output | No shell in this role and none in the brief; the tree was read by hand instead |
| Control trace to src/ask-core.ts, src/server.ts, src/edit.ts | No grep; controls listed from the page only |
| Menu open, Share, selection row, comment box, Undo toast | Not opened this round (clean in R4, not in the r4 change list) |
| Comment threads, resolved threads | No fixture has one; nothing was written to the live docs |
| 320 width, focus-visible, print, reduced motion, forced colours | Not walked. One hover state seen (timeline row) |
| Library Decisions tab, search, filters pressed | Not opened |
| 390 chart labels (R4-6), 390 sequence | Not re-shot |
| Per page gaps: 4870 at 390 dark, 4871 at 1440 dark beyond section 7, 4872 at 390 beyond top, flow and decision | Budget; each page was seen at both widths and both themes, not every section in every pair |
| Contrast | No new pairs proposed; nothing measured |

Evidence mix: 12 findings; 11 observed from shots this session, 1 item inside R5-12 from the accessibility tree only (predicted as a visual). All file and function names are predicted unless DESIGN.md or the ledger cites them.
