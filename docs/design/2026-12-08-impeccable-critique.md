# Impeccable critique: Doctopus reader, calm pass commit 1

Date 2026-12-08. Built pages at 127.0.0.1:4790/calm2/ (harbour-ferries, reap-analytics-demo, reap-mock). Mode: Read.

DEGRADED: single-context. (1) No sub-agent tool was exposed, so assessments A and B were not run isolated. (2) The role guard blocks Bash, so impeccable's `context.mjs` and `detect.mjs` were NOT run; there is no detector output and no overlay. PRODUCT.md, DESIGN.md and the calm-pass spec were read by hand instead. (3) Not captured: 390 mid-document, the mock panel at 1440 (clicked the Visual lens on reap-mock last; no shot taken), code block, table. Findings on those are not claimed. (4) The coordinator's path is not a write root for this role, so this file and the shots are under the worktree `docs/design/`.

Evidence tags: observed = screenshot or box dump (width, theme). code = file:line (none read this run).

Shots, in `docs/design/mocks/shots/`: crit-1440-light-top, crit-1440-dark-top, crit-390-light-top, crit-390-dark-top, crit-1440-light-analytics-top, crit-1440-light-analytics-mid, crit-1440-dark-end (png); box dumps crit-snap-1440-top.yml, crit-snap-mock-1440.yml.

## Design Health Score

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | System status | 3 | Pending count first on the meta line plus an amber dot on Menu is honest. No "where am I" until the outline lands. |
| 2 | Match real world | 3 | Plain words. Slack-style `@user` and a red alarm emoji leak into a quoted record (observed, 1440 light top). |
| 3 | User control | 3 | Lens is one click. View depth and Share moved behind Menu. |
| 4 | Consistency | 3 | Stat tiles are boxed cards with a navy top rule; everything else is unboxed (observed, analytics top). |
| 5 | Error prevention | n/a | Read surface. |
| 6 | Recognition | 2 | "Menu" with three dots hides View, Share, Jump to; nothing says what is inside. Dot badge has no words. |
| 7 | Flexibility | 2 | No visible outline or keyboard hints. |
| 8 | Aesthetic and minimalist | 3 | Calm at 390. At 1440 the page is one narrow column with 525px dead on the right. Pill clutter on decision rows (VERBAL, MADE, avatar). |
| 9 | Error recovery | n/a | |
| 10 | Help | 3 | The page explains itself in place. |
| **Total** | | **22/32** | 69%, Acceptable edge of Good. Heuristics 5 and 9 n/a. |

Prior critic: originality 2, fit 4, coherence 4. I agree with 2 on originality; I would give coherence 3 because the stat tile card breaks the "no cards" rule.

## Design specificity verdict

Half authored. The proof metaphor is not visible in the chrome: the top bar (wordmark left, segmented control and Menu right, 56px) is the Notion/Linear/docs-app default, and the pink 24px tick over each h2 is a decorative accent that could sit on any template. What is authored is in the content layer: the dashed amber pending state, the numbered annotations on charts, the hatched flagged bars, and the dark night palette.

## AI-slop tells, with measurements

1. **Left-weighted dead page at 1440.** Board is 1180 wide centred at x=720, but text sits at x170 to 745 (575px) and the chart to 882; the right 525 to 695px is empty on every first screen (observed, all 1440 shots, crit-snap-1440-top). Text centre is x457 against page centre 720. It reads as a mobile column pasted on desktop. The rail and grid in commit 2 fix this; nothing in commit 1 does.
2. **Generic top bar.** Wordmark, then a gap of 670px, then segmented control and Menu right-aligned (boxes: wordmark 170,16; lens 944,10,230x36; Menu 1190,6,80x44). No page-specific information in the bar until scroll, where only a hairline appears (observed, analytics mid). It could be any docs product.
3. **Decorative pink tick on every h2.** 24x3px pink above "The problem", "Problem", "The numbers", "Decision trail". It carries no meaning, but pink also means decided/proposed, and the decided band is pink in the same page (observed, crit-1440-dark-end: pink wash on the decision text, pink tick 200px below). Meaning colour reused as ornament is the single most template-looking thing here.
4. **Lede jammed under the meta line.** Meta box ends y228, summary paragraph starts y224 at 1440 (box overlap of 4px, visual gap about 9px) while the h1 above has 12px and the lede below has 74px before the next h2 (observed, crit-snap-1440-top). The 22px lede looks like a continuation of the meta row, not an opening paragraph. Same at 390 (lede at y275 right under the second meta row).
5. **Meta line is a run-on.** At 390 it wraps into two rows of five items: dashed pending box, dot, "Shared 21 Aug 2026", dot, "11 min", dot, "2 decisions since, 1 of them changes this doc" (observed, 390 shots). Five facts at the same 14px weight; only the pending box stands out. At 1440 the line runs to x865, wider than the 575px text column, so it breaks the left-edge column.
6. **Stat tile is a card.** "Profile views, 12 weeks": 426px wide box, hairline border, navy 3px top rule, small-caps label, 40px number (observed, analytics top, tile box 170,746,460x141). DESIGN.md: "No cards". It is also the stock KPI tile.
7. **Pill and badge pile on decision rows.** "Demo decided", VERBAL, MADE are three outlined pills plus an initials avatar on one row (observed, crit-1440-dark-end). Brief: labels only where necessary.
8. **Repeated amber labels.** reap-mock reports "35 of 48 pending review" and each pending record carries a "Pending review" row, so at that density amber stops being unmistakable and becomes wallpaper (observed, crit-snap-mock-1440 shows the label on claim and risk rows).
9. **Chart caption duplicates the title.** "Bookings by week (synthetic). Note the dip in the week of 9 Nov" appears above the chart and again under it, with "Source: d-claim" (observed, analytics mid). Two lines of 14px graphite that say nothing new.
10. **Heavy italic block.** The quoted Slack message is 550px tall of 17px italic in a single block with a hanging rule (observed, harbour light top, box 154,512,591x550). Italic at length is the hardest setting to read; it is the first thing a reader meets after the title.

Detector: not run (see degraded note). Emoji render as colour glyphs (red alarm) in dark and light; no brand token governs them.

## What is genuinely distinctive and must be kept

- **Dashed amber pending box first on the meta line, with the dot on Menu.** Only coloured item on the page; reads as an unsigned proof. Wall intact at 1440 and 390, light and dark.
- **Numbered chart annotations and hatched amber bars with a one-line explanation per number.** Authored, readable, and tied to the claim.
- **Dark theme.** Navy paper, warm ink, soft pink; best-looking surface observed (390 dark).
- **Newsreader serif at 17px with an h1 at 40px.** Reads as typeset, not app.
- **Decided = pink wash behind words.** A real proof-marking gesture. Keep it exclusive.

## Ranked changes for commit 2 (max 8)

1. **Centre the composite and fill the page.** Grid: gutter, 58ch text, 40px gap, rail, gutter, composite centred. Put wordmark, h1, meta, text and wide figures on text-start; give the right 280px real content (figure source and n, pending asks, drift note). Fixes tell 1, and stops the meta overflow (tell 5). Respects approval wall: pending notes live in the rail with the dashed amber rule.
2. **Make the bar carry the document.** Left: wordmark. Next: crumb `Title · Current section` once the h1 scrolls out (already specified); at 1440 also an outline in the left margin. Right: lens and Menu. Replace the three-dots with the word "Menu" plus a count in words when asks or pending exist ("Menu · 8 pending"). The bar then differs per page and per scroll position. Fixes tell 2 and the recognition score.
3. **Turn the h2 tick into the section's number-and-name in the margin.** Drop the pink tick. In the left margin, at text-start minus 16px, set the section's ordinal ("2") in 14px tabular graphite, ink on current. At 390, inline before the h2 at 14px graphite. Pink stays only for decided and the focus ring. Fixes tell 3 and ties to the outline.
4. **Give the lede room and one more step of scale.** margin-top `--s5` (24) between meta and lede; lede stays 22px; raise h2 gap to `--s7`. Measure fix: meta line max-width the text measure; wrap pending and "decisions since" to their own line below at 1440 (pending left, rest graphite after a dot). Fixes tells 4 and 5.
5. **Dissolve the stat tile into a figure on the left edge.** Number at 40px, label 14px sentence case above, source and confidence in the rail, hairline above only. Delete the box and the navy top rule. Fixes tell 6; no new colour.
6. **Cut labels, not meaning.** On decision rows keep one word of state ("Decided, verbal") as plain text with a pink dot; delete the outlined pills and the avatar circle (initials stay in the rail as plain text). In pending-heavy docs, show the dashed amber rule on the record and the count in the meta line, and drop the repeated "Pending review" row when the section already says "N pending" (rule plus section count stays visible; nothing hidden). Keeps the wall. Fixes tells 7 and 8. Needs a visual check on a mostly-pending doc before landing.
7. **One caption per figure, in the rail.** Title stays above, caption below removed when it repeats; keep source and n in the rail. Fixes tell 9.
8. **Quote as a pull of two or three lines with a "Read in full" disclosure.** Italic at 17px for the first three lines, hairline fade, then the rest on demand (record text is not changed; the quote is just collapsed). Strip emoji and `@user` through a render rule, shown as a title tooltip on the original. Fixes tell 10. Flag for Blake: it hides record text; pending and evidence are untouched, but it is a content decision.

## Persona red flags

- **Jordan (first-timer):** "Menu" with dots hides the lens depth and Share; the amber dot badge has no words at 1440; the first screen at 390 is good.
- **Alex (power user):** no outline at 1440, no section jump without opening Menu; no shortcut hints.
- **Sam (accessibility):** Keep the pink ring; dashed amber pending is paired with text, which is good. The pill row relies on small-caps 12px in graphite; verify contrast in the test.

## Minor observations
- Chart bar width and right edge (x882) do not meet the text edge (745): resolved by the wide rule.
- The scroll shot caught a mid-scroll frame once (bar offset from the top); a second shot after 2 seconds was clean, so this is my capture artefact, not a bug.
- Dark 390 beats light 390 on warmth; check the light paper tint when the grid lands.

## Questions
- Is a pink tick or a margin ordinal the sign of the section? Choose before commit 2.
- May the long quote collapse (change 8)?
- Is "Menu" with a word-count badge enough, or should Share stay visible?

## Not done
No static mock was rendered and no detector run; the first-screen mock for changes 1 to 3 is not delivered. Handoff note: the engineer or `ui-walkthrough` should screenshot the built grid at 1440 and 390 after commit 2.
