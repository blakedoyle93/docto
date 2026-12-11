# Whole-page review, round 6 (2026-12-11)

**Verdict: thin.** 9 findings, all S, all consistency, say-it-once or phone fit; none blocks reading. Two are worth doing first because they cost something on a phone (R6-7 library Sort off screen, R6-8 white mock on the dark page). All four pages were seen, each at one width and theme (see Coverage), so "thin" is a judgement on a sample, not on every pair.

ui-designer, read-only, main 982087a. Skill `doctopus-review` followed as far as the budget went: whole-page pass on the author page, scan output read from `scan-r6.txt` (main checkout).

Coverage: 4870 author at 1440 light (first pass); 4871 reader, 4872 author why-doctopus and 4873 library at 390 dark (second pass, top plus one scroll each). Shots: `docs/research/2026-12-11-iterative-review/shots-r6/`, 16 files. Names: a = 4870, r = 4871, w = 4872, l = 4873. The role guard only writes under this role's working tree, so this file and the shots are in the worktree `.claude/worktrees/agent-aebd6e402a77c2ae7/`, not the main checkout: copy them across.

Limits: no shell, no grep, no script evaluation in the browser. Positions are read off shots (x values are to a few pixels). File names are the ones DESIGN.md or the ledger cite; none was opened.

Not re-raised: everything in LEDGER.md, review-R5.md and the known leftovers (1440 context diagram back edge, guide meter chevron, f-ask tall drawing centred with empty sides, forced-colors border on `.rel-more>summary`, stale tests). Note for the leftover list, not a finding: since R5-13 the context diagram `d-context` takes the same tall centred drawing as f-ask at 1440 (`shots-r6/a-1440-light-dcontext.png`), so that leftover now covers two drawings in section 3.

## R5 fixes: landed or not

| R5 item | State | Evidence |
|---|---|---|
| R5-1 reader prose edge at 390 | Landed (coordinator; also seen, prose runs to about x=355) | `r-390-dark-top.png` |
| R5-2 two-root flow at 390 | Landed (coordinator) | not re-shot at viewport size |
| R5-3 flow and sequence title row | Landed | `a-1440-light-seq.png`, `a-1440-light-full.png` |
| R5-4 one-record fold named by its words | Landed, with a side effect (R6-2) | `a-1440-light-top.png`, `a-1440-light-costs.png` |
| R5-5 stamp wording, library "Next check" | Landed (coordinator; "Next check 9 Mar 2027" seen on the card) | `l-390-dark-top.png` |
| R5-6 type labels without a bullet | Landed (Term, Risk, Proposed) | `a-1440-light-top.png`, `a-1440-light-decisions.png` |
| R5-7 trail state words under the title, superseded one-liner with its date, no "Replaces" on the trail | Landed | `a-1440-light-trail.png` |
| R5-8 library card "To review" once, separator dots | Landed (coordinator; no dot ends a line in the shot) | `l-390-dark-top.png` |
| R5-9 launcher tucked on a hash load at 390 | Landed: 8s after a load at `#sec-6` the mark rests where it rests on a load at the top. What the tuck now covers is R6-9 | `r-390-dark-decisions.png`, `r-390-dark-top.png` |
| R5-11 "and N more" as words with a chevron, inside the frame edge | Landed (R6-1 questions the one-item case) | `a-1440-light-seq.png`, `a-1440-light-design.png` |
| R5-12 timeline caption on the text edge | Landed (x=358 at 1440, 20 at 390) | `a-1440-light-decisions.png`, `r-390-dark-decisions.png` |
| R5-12 superseded two lines at 390 (DESIGN.md changed) | As DESIGN.md now says | `r-390-dark-decisions.png` |
| R5-12 hidden "Showing N of M blocks" line | Landed (not in the accessibility tree) | tree only |
| R5-13 f-ask whole at 1440, no sideways scroll | Landed | `a-1440-light-full.png` |
| R5-10 opened superseded body graphite | Not checked | fold not opened |
| R5-12 timeline hover tint and body indent, library hairline at 1440 | Not checked | not opened |

None seen failing. Two unverified.

## Findings, ranked

### R6-7. Library at 390: Sort and "Needs attention" rest off screen, and the only cue is a heavy scrollbar (S)
- Where: 4873, 390, dark. `shots-r6/l-390-dark-top.png` (at rest), `shots-r6/l-390-dark-sort.png` (row scrolled to its end).
- Wrong: the filter row is one sideways strip. At rest it shows Researching, Decided, Built and a sliver of the next chip. "No status", "Needs attention" and the Sort select are past the right edge. "Needs attention" is the one amber filter and the default sort is "Needs attention first", so the two controls that matter most are the hidden ones. The cue that the row scrolls is a pale 150px scrollbar thumb drawn like a 4px rule under the chips, the heaviest line on the page. The select itself is whole once scrolled to (the lane's "clipped" is this off-screen rest state).
- Principle: P18, P19 (a wide thing scrolls inside itself with a named cue), P6.
- Fix: under 700px wrap the chips to two lines and give Sort its own line under them, right aligned; no sideways strip. If the strip stays, hide the scrollbar and use the 24px fade the drawings use, and put "Needs attention" first. src/library-view.ts.

### R6-8. The mock screen is a white block on the dark page, and a phone is offered "Desktop" (S)
- Where: 4872, 390, dark. `shots-r6/w-390-dark-adds.png`.
- Wrong: the mock's screen is near white with dark ink inside a bezel on the night paper. It is the brightest thing in the viewport by a wide margin. DESIGN.md dims raster figures in dark for exactly this reason (P20: no white block glows); the mock got no such rule. Separately, the Phone / Desktop switch shows at 390, where a desktop screen cannot be shown at size in a 350px frame.
- Principle: P20; the skill's "does it need to be there".
- Fix: in dark, give the mock frame the page's dark palette (the mock is our own HTML, so pass the theme in) or, as a floor, the figure rule (`brightness(.85)`, full on hover or focus). Under 700px hide the size switch and show Phone. src/mock-view.ts. Check review-CD-critic.md first in case a white mock was kept on purpose.

### R6-1. "and 1 more" is a control that hides one link (S)
- Where: 4870, 1440, light. `shots-r6/a-1440-light-design.png` (rail, beside the first claim of section 3), `shots-r6/a-1440-light-seq.png` (under the sequence). Scan: "and 1 more" 6x, "N more related record" 5x.
- Wrong: the row shows one link, then "and 1 more" with a chevron. Opening it shows one more link. The words and chevron take about 90px of the line and a click, to save one 22px line. In the rail it also costs the first link its room: "Ask path on the server: permitt..." is cut at about 210px of a 280px rail so the control fits beside it. "and 2 more" under the flow earns its place; the one-item case does not.
- Principle: P4 (fold only what is worth folding), P6, the skill's "does it need to be there".
- Fix: with exactly two related records, show both links, one per line, no control. Keep "and N more" from three up. The rail link then gets the full rail width. Related-records group (src/render.ts, `.rel-more`).

### R6-9. At 390 the tucked launcher sits on the last letters of full lines (S)
- Where: 4871, 390, dark. `shots-r6/r-390-dark-decisions.png` (over the end of "...plus answer service"), `shots-r6/r-390-dark-top.png` (over the end of a fold row).
- Wrong: R5-1 widened reader prose to about x=355. The tucked mark still shows from about x=343 to the edge, so it now overlaps the last 12px of any full-width line at its height. Before R5-1 the prose ended near 300 and the two never met. Each fix is right alone; together they collide.
- Principle: P18 (fixed elements never sit on the line being read).
- Fix: tuck further so the visible part stays inside the 20px page margin (about 70% off, or a smaller rest size), keeping the 44px hit area. src/chrome-client.ts, DESIGN.md launcher line.

### R6-2. One-record fold row runs past the measure, and under the chart it repeats the chart's source line (S)
- Where: 4870, 1440, light. `shots-r6/a-1440-light-costs.png`, `shots-r6/a-1440-light-top.png`, `shots-r6/a-1440-light-risks.png`.
- Wrong: (a) the R5-4 label is clamped wider than the prose: it ends at about x=950 where body lines end at about 927, so every such row sticks out about 23px on the right. (b) In Costs the chart's rail says "Source: At 200 readers asking 5 questions a week,..." and the fold row straight under the chart says "Details · At 200 readers asking 5 questions a week, model cost is about $58 a month on S...". Same record, same opening words, twice in one viewport, 300px apart.
- Principle: P1 and P2 (prose never goes wide), P25.
- Fix: (a) clamp `.fold-l` to `--measure`. (b) when the folded record is the source of the chart directly above it, the chart's source line points at the fold ("Source: below") or the fold keeps the plain "Details · 1 more: claim" there. Fold label builder and chart caption (src/render.ts).

### R6-3. The Menu and "Log a decision" disclose with a "+", every other fold with the chevron (S)
- Where: 4870, 1440, light. `shots-r6/a-1440-light-menu.png` ("Write a note +", "Share +"), `shots-r6/a-1440-light-trail.png` ("+ Log a decision").
- Wrong: DESIGN.md says one disclosure glyph on every fold row and "never a bare + or −" (R4-11). Three rows that fold out in place still use "+": two in the Menu at the right end, one on the trail at the left. On the trail the "+" also reads as "add", which is what the row does, so that one may be meant; the Menu's two are plain folds.
- Also in the accessibility tree only (`predicted` as heard, not seen): loose "+" text nodes after the Summary region, inside the Menu groups and five after the launcher, and "in in in in in in" before the "Comments file" button. If they are not `aria-hidden` a screen reader reads them.
- Principle: P2 (one pattern), P9, DESIGN.md Folds.
- Fix: Menu fold rows take the shared chevron at the right end. Hide the decorative "+" and sparkle text from the tree. src/chrome-client.ts.

### R6-4. Trail and timeline share one dot code but not one layout (S)
- Where: 4870, 1440, light. `shots-r6/a-1440-light-decisions.png` (timeline), `shots-r6/a-1440-light-trail.png` (trail). Both in one scroll, sections 7 and 9.
- Wrong: R4-8 made the dots mean the same thing on both lists. The columns still differ: the timeline is dot, date with state word, title (title at x=553); the trail is date, dot, title (title at x=456). Neither title is on the text edge (358). A reader who learned one list reads the other in a different order. The two hollow dots on the trail also differ in stroke (superseded heavy, proposed light) with no word saying why.
- Principle: P2 (one left edge, one pattern), P3.
- Fix: one anatomy for both: date column, dot, title, state word under the title. The timeline is the one to move. One hollow-dot stroke. src/timeline-view.ts, trail render in src/render.ts.

### R6-5. Decision statements sit 12px inside the text edge (S, check the r1-records call first)
- Where: 4870, 1440, light, `shots-r6/a-1440-light-decisions.png`; same at 390, `shots-r6/r-390-dark-decisions.png`.
- Wrong: a decision's title and meta line start on the edge; its statement starts 12px in, behind a 2px pink rule drawn on the edge. DESIGN.md (Calm reader) says hanging rules sit in the gutter and text keeps the edge, as quotes and cautions do. Five records in a row step in and out; at 390 the 12px also comes off a 335px line.
- Principle: P2, P1 at 390.
- Fix: move the rule into the gutter so the statement starts on the edge. If r1-records set the indent on purpose, change DESIGN.md's line instead. Decision record rule (src/render.ts).

### R6-6. Three text styles for a fold row in one viewport (S)
- Where: 4870, 1440, light. `shots-r6/a-1440-light-costs.png`.
- Wrong: the chevron is shared, the words are not. Source chip: 14px underlined link. "Data table": smaller and bold. "Details · ...": 14px semi-bold graphite. All three open something in place, 60 to 340px apart.
- Principle: P2, P3 (emphasis rationed).
- Fix: one fold-row text style (14px graphite, regular; the label word may be 600). "Data table" takes it. The source chip keeps its underline only if it is treated as a link, not a fold. src/reader.ts fold rule, chart view.

Smaller, same pass: a `#rec-` jump to a drawing leaves the last line of the record above half under the bar (`shots-r6/a-1440-light-dcontext.png`, top edge). Library filter chips are full pills where DESIGN.md keeps `--round` for query keys only (`shots-r6/l-390-dark-top.png`); if review-J kept them on purpose, add the exception to DESIGN.md.

## Whole-page pass
- Repeated text from `scan-r6.txt`: "and 1 more" 6x (R6-1). "Blake" 6x, "Verbal" 6x, "Made" 4x (settled R4-4, the record's own provenance). "Steps · 9" 5x, "Play" 4x (one row per drawing, settled R4-12). "Viewer" 8x, "Server" 5x, "Ask service" 6x, "Record store" 5x, "Model", "Reader", "Pending records", "202", "100%", "5 Dec 2026" (drawing labels, dates and zoom readouts: content, justified). "Ask path on the server..." 4x on 4870 and "A review, start to finish. Press Play" 4x on 4872 (the record's title plus links to it: each is a connection, justified; the author may want a title that is not an instruction). Library "Updated 6 Dec 2026" 5x, "21 records" 5x: the scan masks digits (ledger, round 3), not a repeat.
- Same name twice in one record (scan): zoom buttons counted twice per drawing in d-context and f-ask, and each linked flow node twice ("POST /ask" and "POST /ask, open record c-anchor"). Likely the wide and the top-to-bottom drawing both in the DOM with one hidden. Not seen on screen. If the hidden copy is not `hidden` or `aria-hidden`, a screen reader meets every node twice: engineer to confirm (`predicted`).
- Controls and what they write: not traced (no grep). Seen at rest on the author page: source chips, Details folds, Steps and Play, Phone / Desktop on the mock, timeline rows, "and N more", "+ Log a decision", outline toggle, launcher. Menu: Record feedback, Write a note, Share, Import comments, New doc, Dark. Library: two tabs, search, five filter chips, Sort, theme word. No two seen doing one job. The selection row (Simpler | More detail | Comment) was not opened.
- Does it need to be there: the one-item "and 1 more" (R6-1); the Desktop switch on a phone (R6-8). "+ Log a decision" is the only author control at rest on the page; it is doc level, not per section, so left alone.
- Author against reader: only compared across widths (4870 at 1440, 4871 at 390). Same words where both were seen.

## Not seen
| What | Why |
|---|---|
| 1440 dark on any page; 390 light on any page; 320 | Budget. No page has its four-shot set this round (P20 test not met) |
| 4871, 4872, 4873 at 1440; 4870 at 390 | Budget |
| 4872 and 4871 beyond top and one section at 390 (the full-page shot `w-390-dark-full.png` is too small to judge detail) | Budget |
| Hover, focus-visible, selection row, comment box, Undo toast, Share open, opened folds, Play, library Decisions tab and search | Not opened |
| Control trace to src/ask-core.ts, src/server.ts, src/edit.ts | No grep in this role |
| Print, reduced motion, forced colours, contrast | Not walked; no new colour pair is proposed |

Evidence mix: 9 findings, all observed (6 at 1440 light on 4870, 3 at 390 dark on 4871, 4872, 4873); side notes from the accessibility tree or the scan are predicted. All file names predicted.
