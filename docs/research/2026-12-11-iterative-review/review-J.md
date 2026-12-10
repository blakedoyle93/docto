# Review J: library and share (2026-12-11)

Read-only review by ui-designer, main 27cb0bd. Servers: 4865 (library of 5 example docs, `docto library --serve`), 4864 (why-doctopus, author; Share is in its Menu).
Skill followed: `doctopus-review` (whole page first, then components). Yardstick: `principles.md` P1 to P26 and the Blake rulings in the brief.
Evidence tags: `observed` = shot in `shots/` taken this session; `code` = file:line; `predicted` = judgement, not rendered.
No design change is proposed outside existing tokens and classes; every fix below reuses what `src/library-view.ts` already has.

## Answers to the brief's questions

1. **Can a reader tell which doc needs them first? No.** Three things compete. The page opens sorted by Last changed, so the doc with the open conflict is fourth (`observed` j-lib-1440-light.png). The amber "Needs attention 1" chip is a filter, not an order, and it selects only the conflict doc. Two other cards carry an amber dashed pill that speaks to the reader directly ("38 need your review", "6 need your review") but are not counted as needing attention, because pending records only count in a doc marked decided, built or shipped (`code` src/library-view.ts:488). Same colour, two meanings (P3), and the louder pill is on the doc the page says does not need you. See J1.
2. **Does search find a record inside a doc, and does the hit open at that record? Yes, with two gaps.** "bank approval" returned 2 of 5 docs, each with a marked snippet linking to `#r=<record>` (`observed` j-search-1440-light.png). Clicking the snippet opened problem-doc at the record, boxed in pink, clear of the bar (`observed` j-hit-landing-1440-light.png). Gaps: the snippet does not look like a link, and the card title and the Enter key both open the doc at the top, not at the hit (J2). Only the best passage per doc is shown (J8).
3. **Same fact twice or in two words? Yes, six cases.** Review state has four wordings across library and doc (J3). "1 open conflict" is printed twice on one card (J4). The doc count is printed three times above the cards (J5). Updated and Created show the same day on 3 of 5 cards (J6). "Verified until 9 Mar 2027" on the card is "Review by 9 Mar 2027" on the doc (J3). A search hit on the latest decision prints that sentence twice in one card (J7).
4. **Is a library page a dead end at 390? No.** A doc opened from the library keeps a "Library" link top left at 390 (`observed` j-doc-390-dark.png) and in the bar at 1440 (j-hit-landing-1440-light.png). The index itself links to every doc. Two caveats: at 390 the first card starts 57% down the first screen (J9), and the Library link returns to a fresh index, so a search or filter is kept only by browser Back (`code` src/library-view.ts:347, not exercised).

## Findings, ranked

| # | Finding | Sev | Size | Principle | Evidence |
|---|---|---|---|---|---|
| J1 | **Amber means two things and nothing orders by need.** "N need your review" (amber dashed) sits on docs that Needs attention excludes; the one attention doc is fourth; its reason is the last line of the card. Pick: amber only where attention is counted. On other docs the review count becomes a plain graphite line in the doc's own words ("0 of 38 approved"). Cards that need attention sort first by default, and the reason moves up under the title. Whether unapproved records in a researching doc should count as attention is a product call, not mine. | Major | M | P3, P5, P9 | `observed` j-lib-1440-light.png, j-attn-390-light.png; `code` library-view.ts:70, 78, 488, 517 |
| J2 | **The deep link is the least visible target of a search result.** The snippet link is `color:inherit; text-decoration:none` (library-view.ts:181), so it reads as text. The title, the only obvious link, and Enter in the box both go to the top of the doc (library-view.ts:420, 442 to 446). Pick: while a query is active, the card title and Enter use the hit's address; the snippet keeps the existing `a` underline style. | Major | S | P13, P14, P22 | `observed` j-search-1440-light.png; `code` as cited (Enter not pressed) |
| J3 | **Review state has four wordings.** Library card: "38 need your review". Latest decision chip and Decisions view: "Not reviewed yet". Search snippet label: "pending" or "draft" (library-view.ts:299). Doc page and Menu: "Not approved yet", "0 of 38 approved", "All records approved". Ruling is one review word, "approved". Also "Verified until" (card) against "Review by" (doc header) for the same date, and "Review by" collides with "need your review". Pick: library uses "N of M approved" and "Not approved yet"; one of Verified until or Review by everywhere. | Major | S | P9 | `observed` j-lib-1440-light.png, j-decisions-1440-light.png, j-menu-390-dark.png, j-share-1440-light.png; `code` library-view.ts:52, 68, 70, 299 |
| J4 | **"1 open conflict" twice on one card**, as an amber pill in the counts row and again as the amber block at the foot. Pick: keep the block (it is the attention reason), drop the pill when the block says the same. | Minor | S | P25 | `observed` j-lib-1440-light.png, j-attn-390-light.png; `code` library-view.ts:70, 78 |
| J5 | **Doc count three times before the first card**: "5 docs · 17 decisions", the switch "Docs 5 / Decisions 17", and the status line "5 docs". Pick: drop the summary line (keep "N not built" there only when it is true); show the status line only when a search or filter is on (keep it in the DOM for screen readers). | Minor | S | P25, P6 | `observed` j-lib-1440-light.png, j-lib-390-light.png; `code` library-view.ts:523, 524, 530 |
| J6 | **A card carries up to seven facts and four pill styles before the reader reaches what the doc decided.** Updated and Created are the same day on 3 of 5 cards; "N sections" helps no choice; a dashed "No status" pill boxes an absence on 2 of 5 cards (P23); "Latest decision" is an uppercase label above a chip that already says Made or Proposed. Pick: show Created only when it differs and is asked for (tooltip is enough); drop sections; fold records into the approved count from J1; no pill when there is no status; drop the "Latest decision" label and let the chip lead the line. | Minor | S | P2, P6, P23, P25 | `observed` j-lib-1440-light.png; `code` library-view.ts:65 to 76 |
| J7 | **A hit on the latest decision repeats the sentence in the same card**, and the snippet ends "Decided by Mara Okafor" under a chip that says Proposed. Pick: when the hit is the passage already shown, mark the words in place and add no snippet; fix the indexed text to say "Proposed by" for a proposed decision (engineer: where the passage text is composed, src/library.ts, not read). | Minor | S | P9, P25 | `observed` j-search-1440-light.png |
| J8 | **One hit per doc.** Search keeps only the best passage (library-view.ts:288, 297), so a doc with three matching records shows one and gives no count. Pick: add "and N more in this doc" after the snippet, linking to the doc; no second list. | Minor | M | P13 | `code`; not rendered with a multi-hit query |
| J9 | **At 390 the controls take 57% of the first screen.** First card starts near y=485 of 844: summary line, switch, search, two rows of status chips, the attention chip on its own row, a full-width Sort row, the status line. P18 wants content in the top 40%. Pick: J5 removes two lines; status chips, the attention chip and Sort share one row that scrolls sideways inside itself (P19 allows a named scrolling region). | Major | S | P18, P6 | `observed` j-lib-390-light.png, j-lib-390-dark.png, j-attn-390-light.png; `code` library-view.ts:200 to 212 |
| J10 | **The card looks clickable but only the title is.** Hover darkens the whole card border (library-view.ts:148), yet the link is the title alone; at 390 that is one line in a 300px card. One-line titles also leave a gap, because the title has `min-height:44px` and centres in it (library-view.ts:149). Pick: stretch the title link over the card (`::after`), keep tag buttons and the snippet link above it; top-align the title. | Minor | S | P18, P2 | `observed` j-lib-390-light.png; `code` as cited; hover not shot |
| J11 | **Share opens with an action that cannot share.** First row "Copy link", then a standing caption "This link only opens on this computer." The ruling is no hint text, and the caption exists only because the row is offered. Pick: on a local server hide Copy link and its caption; show it only where the address is reachable by others. That leaves Share as three downloads, which is what it does. | Major | S | P24, P6, ruling (no hint text) | `observed` j-share-1440-light.png, j-share-390-dark.png |
| J12 | **The download rows do not say what you get, and the group has two left edges and a dead gap.** "Page", "Markdown", "Folder zip": "Page" is the vaguest word for the row most people want. The "Download" label and caption sit 16px in, the rows 30px in; an empty status slot leaves about 35px of blank under "Folder zip". Pick: "Download" becomes part of each row ("Page (.html)", "Markdown (.md)", "Folder (.zip)"), rows align to the caption's edge, the status slot takes no height until it has text. | Minor | S | P2, P9, P22 | `observed` j-share-1440-light.png, j-share-390-dark.png; downloads not clicked |
| J13 | **Decisions view: three small things.** "Not reviewed yet" wraps to two lines in the 9.5rem state column at 1440; the doc name after "In" is plain text, so a reader cannot open the doc from its name; one-line titles get a 44px box, so the gap between title and "By" differs from two-line rows. Pick: let the state column size to content (or put the review word after the title), link the doc name, set row rhythm by padding, not by the title's min-height (keep the 44px target with an invisible hit area). | Minor | S | P2, P18 | `observed` j-decisions-1440-light.png, j-decisions-390-light.png; `code` library-view.ts:186 to 191 |
| J14 | **In dark, pills are the brightest things on the page.** Built, Decided and Made become solid lavender or cream blocks, brighter than the card titles. Squint test fails: status outweighs the title. Pick: in dark use the outline form for doc status and keep solid for one thing only (the pressed switch). | Minor | S | P6, P20 | `observed` j-lib-1440-dark.png, j-lib-390-dark.png |
| J15 | **Uppercase tracked 13px labels throughout** (status, decision state, review, conflict, "Latest decision", "By", "In", snippet kind). principles.md anti-pattern 3 quotes DESIGN.md as sentence case, no tracking. Not re-argued here; the library should follow whatever the doc page lands on. | Minor | S | P2, P3 | `observed` all j-lib shots; `code` library-view.ts:122, 154, 166, 167 |
| J16 | **Two glyphs at the right of the search box while typing**: the browser's clear cross and the "/" key hint. Pick: hide the hint once the box has text. | Polish | S | P6 | `observed` j-search-1440-light.png |
| J17 | **The footer is a 55-word definition of Needs attention**, 7 lines of 13px at 390. It is the only place the rule is stated, so keep it, but it reads better as the line shown when the Needs attention filter is on, with the build date left in the footer. | Polish | S | P24, P4 | `observed` j-lib-390-light.png; `code` library-view.ts:488 |

Good as built (no change): a search hit lands boxed at its record; search and filters live in the address; Decisions is one dated list across docs with state chips that survive greyscale (dashed, solid, struck); empty search says what is so and offers one action (`observed` via snapshot: "No docs match "webhook"." plus Clear); the doc opened from the library keeps a way back at 390.

One thing for QA, low confidence: the first search I typed (`fill("webhook")`) showed the address `#q=webhook` but a shot with all 5 cards and "5 docs"; a reload at that address showed the correct empty result, and a second typed search worked. The browser is shared, so this may be another agent's navigation. Not reproduced.

## Coverage

| Surface | 1440 light | 1440 dark | 390 light | 390 dark | Not seen |
|---|---|---|---|---|---|
| Library index, cards | j-lib-1440-light | j-lib-1440-dark | j-lib-390-light (full page) | j-lib-390-dark | 320; hover, focus-visible; tags (no fixture has any); Not built card; empty library; partial and capped notes; skipped list; print; forced colours |
| Needs attention filter | no | no | j-attn-390-light | no | pressed state in dark |
| Decisions view | j-decisions-1440-light | no | j-decisions-390-light | no | state filters pressed; search inside Decisions |
| Search | j-search-1440-light | no | no | no | a hit in body text (only decision hits seen); multi-hit doc; keyboard (/, arrows, Enter, Esc); Back restoring a search |
| Hit landing in a doc | j-hit-landing-1440-light | no | no | no | landing at 390 |
| Doc opened from library (back link) | j-hit-landing-1440-light | no | no | j-doc-390-dark | Library link target size |
| Share rows (4864) | j-share-1440-light | no | no | j-share-390-dark; j-menu-390-dark | file contents of the three downloads; Copy link result and its status text; Share on a library-served doc |

Shots are in `docs/research/2026-12-11-iterative-review/shots/`. Full-page shots are 15px narrower than the viewport (scrollbar). No shell and no Grep in this role, so `src/library.ts`, `src/server.ts` and `src/chrome-client.ts` were not read; routes below are the hrefs the page shows.

## Appendix A: scan judgement

Scan output (coordinator run, `scan-lib.txt`, http://127.0.0.1:4865/):

```
Repeated text (>= 4x):
    5x  Updated 9 Dec 2026  [.card-up]
    5x  6 sections · 38 records
    4x  Latest decision  [.k]
    4x  8 Dec 2026 ·  [.card-dd]
Controls with one name (>= 4x): (none)
Two controls with the same name in one record: (none)
Action rows: (none)
```

"Same count on all 5 cards: bug or true?" Neither: the scan masks digits and prints the first card as the sample. The live cards differ: 6/38, 3/6, 8/59, 4/21, 4/18 sections and records; Updated 9, 8, 6, 6, 4 Dec; decision dates 8, 6, 6, 3 Dec (`observed` j-lib-1440-light.png). No count bug.

| Hit | Judgement |
|---|---|
| "Updated <date>" 5x | Keep, because it differs per card and is the default sort key. The repeat that matters is next to it: Created on the same day (J6). |
| "N sections · N records" 5x | Finding J6: differs per card but serves no choice. Drop sections, fold records into "N of M approved". |
| "Latest decision" 4x | Finding J6: the label repeats what the state chip says. Drop the label. |
| "<date> ·" 4x in .card-dd | Keep, because it is the decision's own date and differs per card. |

Repeats the scan cannot see (under 4x or across elements): "1 open conflict" twice in one card (J4); the doc count three times (J5); the latest decision sentence twice on a search hit (J7).

## Appendix B: control trace

Library page (4865). Nothing here writes to a doc or the server; the server is GET and HEAD only (components.md Batch J). State goes to the address after `#`.

| Control | What it does | Source |
|---|---|---|
| Dark / Light button | Toggles theme, stores the pick under the doc pages' key | library-view.ts:245 to 249 |
| Docs / Decisions switch | Swaps the list; `view=` in the address | :402 |
| Search box | Filters cards (index search) or decision rows (prefix match on row text); `q=`; one Back step per search | :286 to 333, :395 |
| "/" , Esc, arrows, Enter | Focus the box; clear it; walk result titles; open the first result (at the doc top, J2) | :425 to 448 |
| Status chips | Filter cards by doc status, any of; `status=` | :403 |
| Needs attention chip | Filter cards with an attention reason; `attn=1` | :407 |
| Sort select | Last changed, Title, Status; `sort=`; ignored while a search ranks | :308, :413 |
| Decision state chips | Filter decision rows; `state=` | :404 |
| Tag chips and card tags | Filter by tag, all of; a card tag also switches to Docs | :405 (not rendered: no fixture has tags) |
| Card title | Opens the doc at the top | :73 |
| Search snippet | Opens the doc at the record or section of the hit | :301 |
| Decision title | Opens the doc at that decision | :89 |
| Clear search and filters | Resets query and all filters, focuses the box | :408 |

No two controls do the same job (P26 passes). Nearest pair: Needs attention chip and Sort by Status; they differ (filter by reason, order by lifecycle). J1 asks for the order the chip implies.

Share group in the author Menu (4864), as rendered:

| Control | What it does | Source |
|---|---|---|
| Copy link | Copies the page address (not exercised); caption says it only opens on this computer | `observed` |
| Page | GET /download/page | `observed` href |
| Markdown | GET /download/markdown | `observed` href |
| Folder zip | GET /download/zip | `observed` href |

Three downloads, three different outputs by name; whether the zip is a superset of Page was not checked. Copy link is the only row that is not a download and the only one that cannot reach another person (J11).
