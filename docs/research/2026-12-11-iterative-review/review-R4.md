# Whole-page review, round 4 (2026-12-11)

ui-designer, read-only, main 3d979f8. Skill `doctopus-review` followed: whole-page pass first, then components against principles.md.

Pages: 4870 author doctopus-research ("Docto tool"), 4871 reader same doc, 4872 author why-doctopus, 4873 library.
Shots: `docs/research/2026-12-11-iterative-review/shots-r4/` (the brief asked for `docs/render-check/review-r4/`; the role guard only lets the browser write under docs/research, so they are here instead). Names: a = 4870, r = 4871, w = 4872, l = 4873.

Limits that shape every fix line: this role has no grep or shell, so selectors come from the scan output and the accessibility tree, and source files are named only where the ledger or principles.md already cite them. "File not located" means exactly that.

Settled picks (rounds 1 to 3) and the r3-polish queue are not re-raised. One note for r3-polish, not a finding: at 390 the reader's prose column is also narrower than the author's (text ends near x=310 against x=350, `r-390-light-top.png` vs `a-390-dark-decisions.png`), so the queued "reader frame 304 vs 348" fix should be checked on prose as well as frames.

## Findings, ranked

### R4-1. The header gives two different review words, and hides the open state (M)
- Where: 4872 author, 1440 and 390, light. `shots-r4/w-1440-light-top-menu.png`, `shots-r4/w-390-light-top.png`; compare `shots-r4/a-1440-light-top.png`, `shots-r4/l-1440-light-top.png`.
- Wrong: Why Doctopus prints "Verified by Sam, 9 Dec 2026. Review by 9 Mar 2027." under the title while its own Menu says "0 of 38 approved" and the library card says "38 to review". A reader sees a verified doc; nothing at rest says no record is approved. Docto tool prints "All records approved" as its own line, so the good state is announced and the open state is silent. The two docs also order the header differently: status line above the meta row on 4870, below it on 4872.
- Principle: P9 (one word per state), P12 (unapproved looks provisional everywhere), P25 (say it once at doc level).
- Fix: one status slot in the header, always in the same place (under the meta row), with one vocabulary: "38 to review" or "All 38 approved". Rename the doc-level line to something that cannot be read as record approval ("Owner Sam, checked 9 Dec 2026, review by 9 Mar 2027") or fold it into the meta row. Element: group "Where this doc stands" and the verified line in the header render (src/render.ts header; exact function not located).

### R4-2. Rail and crumb stay on the old section after a record jump (S)
- Where: 4870 author, 1440, light and dark. `shots-r4/a-1440-light-trail.png`, `shots-r4/a-1440-light-menu.png`, `shots-r4/a-1440-dark-trail-menu.png`. Also 4871 reader 390 light, `shots-r4/r-390-light-decisions.png` (crumb says "Design overview" on "Decisions and alternatives").
- Wrong: after a jump to a record (`#rec-f-ask`, section 3), jumping to the trail leaves the rail marking "3 Design overview" and the crumb reading "Docto tool · Design overview" while the screen shows section 9. Clicking rail row 9 itself did not move the marker; it only moved after a manual scroll (`shots-r4/a-1440-dark-trail-end.png`). Jumps between sections without a prior record jump update correctly (`r-390-dark-trail.png`), so the "hold the jump" state from r2-chrome is not released by the next jump.
- Principle: P13 (where am I).
- Fix: in the rail and crumb hold logic (r2-chrome, src/chrome-client.ts), a new hash jump or rail click replaces the held target instead of being ignored; release on any jump, not only on scroll. The 390 case was shot right after the jump and may be timing: qa to confirm.

### R4-3. A superseded decision still prints its whole body struck through (S)
- Where: 4871 reader 390 light and 1440 dark; 4870 author 390 dark. `shots-r4/r-390-light-decisions.png`, `shots-r4/r-1440-dark-decisions.png`, `shots-r4/a-390-dark-decisions.png`.
- Wrong: "Auth strategy" is finished business, yet it is the first thing in section 7: six struck lines at body size on a phone (about a third of the screen), four at 1440, followed by a two-line "Replaced by" link. Struck 17px prose is the hardest text on the page to read and it leads the section.
- Principle: P4 (shortest version first), P5 (finished things fold), P15 spirit (finished things get out of the way).
- Fix: rest as one line: struck title, "Superseded 6 Dec", arrow to the replacement. The old body folds under the existing fold row. Decision record render for state superseded (src/render.ts, decision; selector `.dstate` family).

### R4-4. "Blake · Verbal" is printed on every decision and again on every trail row (S)
- Where: 4870 and 4871, all widths and themes. `shots-r4/a-1440-light-trail.png`, `shots-r4/r-1440-dark-decisions.png`, `shots-r4/r-390-dark-trail.png`. Scan: `Blake [.tr-who]` 6x, `Verbal [.src-k]` 6x, "5 Dec 2026" 8x.
- Wrong: every trail row ends "Blake · Verbal" and every decision record in section 7 repeats "5 Dec 2026 · Blake · Verbal". In a one-person tool the decider is the same on every row; the only informative items on those meta rows are "Superseded" and "Changes this doc". The trail also prints the full date on each of four rows of the same day.
- Principle: P25.
- Fix: when every trail row shares a decider and a source kind, say it once under the trail heading ("All decided by Blake, verbal") and print `.tr-who` / `.src-k` only on rows that differ. Print the day once per run of same-day rows (date on the first row, rail line continues). Trail render (src/render.ts, the list in region "Decisions since this doc"). The record-level meta in section 7 can stay: there it is the record's own provenance.

### R4-5. Untitled decisions fill the trail with three to five lines of bold underlined text (S)
- Where: 4870 author 1440, 4871 reader 390 dark. `shots-r4/a-1440-light-trail.png`, `shots-r4/r-390-dark-trail.png`.
- Wrong: decisions with a title read as one line ("Viewer stack"). Decisions without one use their first sentence, cut with "...", set as a bold underlined link: three lines at 1440, five at 390. The trail is meant to be a one-line index (ledger, critic on A+B); three of seven rows are paragraphs, and they are the heaviest text on the screen.
- Principle: P3 (emphasis rationed), P4.
- Fix: clamp the fallback title to one line at 1440 and two at 390 (`-webkit-line-clamp`), and set fallback titles at regular weight so only real titles are bold. Trail title link in src/render.ts.

### R4-6. Chart labels are cut to the same words, so two bars cannot be told apart at 390 (S)
- Where: 4871 reader, 390, dark. `shots-r4/r-390-dark-costs.png`.
- Wrong: the last two bars are both labelled "Company (Sonnet,..." . The cut removes the only words that differ (cached, no cache), and they are the 58 vs 202 comparison the chart exists to show. The answer is only in the folded "Data table".
- Principle: P19 (a sequence, not a shrink), P22.
- Fix: under 700px let x labels wrap to three lines instead of clamping at two, or switch the chart to horizontal bars with the label on its own line above each bar. Chart view labels (aria-hidden label row under the bars; chart renderer, file not located).

### R4-7. Top-to-bottom flow: edge labels are struck through by their own edges, one node label is cut (S)
- Where: 4872 author, 1440, light. `shots-r4/w-1440-light-flow.png`.
- Wrong: "agent only reads", "comments or asks", "every edit lands pending" and "a person approves" each have the arrow line running through the middle of the words. The node "Plan: what I noticed, what ..." is truncated while its sibling node is wider and shows its full text (the scan lists this label twice in f-review).
- Principle: P1 (text is the product), P2.
- Fix: give edge labels a knockout: a rect in `--bg` behind the label text (or `paint-order: stroke` with a `--bg` stroke of 4px) in the flow renderer (src/flow-view.ts, edge label). Let node width grow to the label up to the frame, wrap to two lines before truncating. Not the queued TD back-edge item: this is every straight edge.

### R4-8. Dot fills on the trail and the timeline carry meaning no one is told (S)
- Where: 4870 trail 1440; 4871 section 7 timeline 1440 dark and 390 light. `shots-r4/a-1440-dark-trail-end.png`, `shots-r4/r-1440-dark-decisions.png`.
- Wrong: on the trail a hollow dot marks the superseded row (which also says "Superseded") and the last row, "Typed refs cover GitHub...", which has no state word at all; the Proposed row has a filled dot. On the timeline 60px above it, hollow marks the two past dates and filled marks 2027. Same mark, two codes, on one page.
- Principle: P3 (no state by shape alone; every mark maps to its meaning).
- Fix: pick one code for both lists (filled = holds now, hollow = no longer holds or not yet) and make sure every hollow dot has its word on the row. If the trail's last row is hollow for a reason (for example no record in the doc), print that reason in the meta row. Trail and timeline marker classes in src/render.ts.

### R4-9. Timeline "Details" is a boxed button three times in a row (S)
- Where: 4871 reader 390 light, 1440 dark; same on 4870. `shots-r4/r-390-light-decisions.png`, `shots-r4/r-1440-dark-decisions.png`. Scan: tl-build has two controls named "Details".
- Wrong: every other fold on the page is a quiet chevron row ("Details · 1 more", "Steps · 9", "Data table"). The timeline alone uses bordered buttons, three boxes in a 160px tall block, in link blue in dark. It is also the same word as the section fold with a different look.
- Principle: P2 (bordered boxes at rest: 0 or 1), P9, P6.
- Fix: make the timeline row itself the summary (title plus chevron, no box), reusing the shared chevron rule that r3-polish is merging. Timeline entry render (src/render.ts or the timeline view; `tl-` ids).

### R4-10. Library: doc stage and decision state wear the same chip (S)
- Where: 4873, 1440 and 390, light. `shots-r4/l-1440-light-top.png`, `shots-r4/l-390-light-full.png`.
- Wrong: "Built" / "Decided" (stage of the doc) and "Made" (state of its latest decision) are both solid navy chips; the Docto tool card stacks "Built" over "Made". "Researching" is outlined, "Proposed" and "To review" dashed, "38 to review" a pill: five chip looks in one grid. On the doc page the same stage is plain text with a dot ("● Built"), so the library and the doc show one fact two ways.
- Principle: P3 (colour and fill carry one meaning), P9, P2.
- Fix: stage on the card as the doc header shows it: dot plus word, no box, on the "Updated" line. Keep chips for decision state only (solid = made, dashed = proposed). Library card render (library files from lane r2-library; `.card-up`, `.card-dd` neighbours).

### R4-11. A bare "–" sits at the right of term, decision, chart and risk records at 390 (S)
- Where: 4871 reader and 4870 author, 390, light and dark. `shots-r4/r-390-light-select.png`, `shots-r4/r-390-dark-costs.png`, `shots-r4/r-390-light-decisions.png`.
- Wrong: a 6px dash at about x=289, level with the record's label, on every labelled record. It is not visible at rest at 1440. It reads as a stray glyph, names nothing, and is far under a 44px target if it is the collapse control.
- Principle: P7 (no edit chrome at rest; one quiet cue per record at most), P18.
- Fix: at 390 make the label row itself the 44px toggle and drop the glyph, or show the shared chevron beside the label. Summary marker rule for labelled records (src/reader.ts, near the `.sec-more` rules cited in principles.md).

### R4-12. Each drawing carries two stacked rows for one job: "Play" and "Steps · N" (S)
- Where: 4870 author 1440 light; 4872. `shots-r4/a-1440-light-flow.png`, `shots-r4/w-1440-light-flow.png`. Scan: `Play [.pb-play]` 4x, "Steps · 9" 4x.
- Wrong: Play is a bold word with no button shape on its own 44px row, then the Steps fold on a second row. Both drive the same step-through (the list is the playback since r2-drawn). That is about 90px of chrome under each of four drawings, and Play does not look pressable.
- Principle: P26 (one control per job), P6.
- Fix: one row: "▸ Play · 9 steps" where the chevron end opens the list, or put Play on the Steps summary row at the right. `.pb-play`, `.pb-fold` in the playback view. Trace for the engineer: confirm both call the same step function before merging.

### R4-13. "Details · 1 more" does not say what is inside (S)
- Where: 4870 and 4871, all widths. `shots-r4/a-1440-light-top.png`, `shots-r4/r-390-dark-costs.png` (two in one phone viewport). Scan: 8x `.fold-l`.
- Wrong: the repetition itself is justified (one fold per section, counts differ), and the wording is a settled pick. But P4's own test is "each fold row names what is inside", and "1 more" names nothing: evidence, a term and a risk all look the same.
- Principle: P4, P25 (the scan hit).
- Fix: keep the settled shape and append the kind when the fold holds one kind: "Details · 1 more: evidence". No change when mixed. `.fold-l` label builder (src/render.ts section fold).

### R4-14. The arrival box is wider than the drawing it lands on (S)
- Where: 4870 and 4872 author, 1440, light. `shots-r4/a-1440-light-flow.png`, `shots-r4/w-1440-light-flow.png`.
- Wrong: the pink ring runs from x=350 to x=1306 while the drawing frame ends at x=1238, leaving a 68px grey strip on the right and a grey band under the frame. The highlight reads as a panel around the figure, not a mark on it.
- Principle: P13 (the box sits on the record), P2.
- Fix: size the arrival ring to the figure frame for drawn records (ring on the `figure`, not the record group), and drop the fill for drawn records so only the ring shows. Arrival box rule from r2-chrome (src/chrome-client.ts or render.ts target styles).

### R4-15. Library theme switch is a boxed header button; doc pages keep it in the Menu (S)
- Where: 4873, 1440 and 390. `shots-r4/l-1440-light-top.png`, `shots-r4/l-390-light-full.png`.
- Wrong: "Dark" is the only bordered button in the library header and the strongest thing in the bar after the logo. On doc pages theme is the last quiet Menu row. One job, two places and two weights.
- Principle: P14 (one command surface), P6 (chrome lighter than the content).
- Fix: drop the border and set it as a quiet text control at 14px, or move it to the footer line. Library header render.

## Clean
- Menu (author and reader, 1440 and 390): clean. Three groups, one fold open, Jump to hidden while the rail shows, text stays visible at 390 (`a-1440-light-menu.png`, `r-390-light-menu-jump.png`).
- Selection row and comment box on the reader at 390: clean. Two slots docked at the foot, selection not covered (`r-390-light-select.png`, `r-390-light-comment.png`).
- Dark theme on 4870 and 4871: no dark-only defect seen; every finding above shows in both themes.
- No page is fully clean: 4870 and 4871 share R4-2 to R4-6, R4-8, R4-9, R4-11 to R4-14; 4872 has R4-1, R4-7; 4873 has R4-10, R4-15.

## Scan hits, decided
| Hit | Call |
|---|---|
| Blake 6x, Verbal 6x, 5 Dec 2026 8x | R4-4 |
| Details · 1 more 8x | Justified per section; R4-13 for the label |
| Play 4x, Steps · 9 4x | R4-12 |
| Viewer 8x, Server 5x, Ask service 6x, Record store 5x, Pending records 4x, Reader 4x, Model 4x | Justified: node and lane labels inside drawings |
| 100% 4x, Zoom in / out / reset 4x | Justified: one zoom group per drawing; not visible at rest in any shot |
| 202 4x | Justified: chart axis, bar value, label and source sentence |
| Made 4x (`.dstate`) | Justified: state word per decision (settled, r1-records) |
| Comment on this claim 15x (and risk, decision, goal) | Justified: hover-only, not visible at rest in any shot |
| Details twice in tl-build | R4-9 |
| POST /ask, Build context, Viewer, Server twice in one record | Justified: node plus its edge group in the a11y tree |
| Pending records, "Plan: what I noticed..." twice in f-review | Node plus edge name; the cut label is R4-7 |
| Library: Updated 6 Dec 2026 5x, 21 records 5x | Digit masking, not real repeats (ledger, round 3) |

Control trace (step 3 of the skill): not done from code, since this role cannot search src. Seen on the page: reader row is Simpler | Comment, author row is Simpler | More detail | Comment (scan). Open question for ux-designer: is "More detail" meant to be author-only?

## Not seen
| What | Why |
|---|---|
| Author selection row | A double-click on author text opens click-to-edit and no row shows (`a-1440-dark-select.png`); no drag tool in this role. qa to check that drag-select in the author page still raises the row |
| Comments panel with threads, resolved threads | None of the four fixtures has a thread, and nothing was written to the live docs |
| 320 width, hover and focus states, print, reduced motion | Not walked |
| 4872 dark, 4873 dark, 4871 at 1440 light, 4870 at 390 light | Themes are stored per port; covered by the other page of each pair only |
| Share fold, Write a note, Record feedback, Import comments | Opened the Menu only; none pressed |
| Contrast | No new pairs proposed; nothing measured |

Evidence mix: 15 findings, all observed from shots this session; file and function names are predicted except where the ledger cites them.
