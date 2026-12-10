# Review I + K: page chrome, nav, octopus, agent status

2026-12-11, ui-designer, read-only. Tree main 27cb0bd. Servers: 4861 doctopus-research author, 4862 why-doctopus reader, 4864 why-doctopus author.
Yardstick: `principles.md` P1 to P26 and the `doctopus-review` skill (whole page first, then components). `DESIGN.md` was not opened in this pass (see Coverage).
Evidence tags: `observed` (shot in `shots/`, width, theme), `code` (file:line), `predicted` (judgement, not rendered), `scan` (redundancy scan output, Appendix A).
No new colours, sizes or tokens are proposed here, so there are no new contrast pairs to print.

Rulings respected, not re-proposed: Ask is being dropped, per-record "Approved by" is gone, the Menu has three groups and the theme follows the OS. The launcher's idle float and 24s hop are an open Blake question: evidence only (finding 13).

## Findings (ranked)

| # | Finding | Sev | Size | Principle | Evidence |
|---|---|---|---|---|---|
| 1 | Launcher sits on content at 390 at rest | High | S to M | P18 | observed, code |
| 2 | After a `#r=` link the rail and the crumb name the section before the target | High | S | P13 | observed x2, code |
| 3 | A pasted `#r=` link at 1440 leaves no mark on the target once the flash fades | Medium | S | P13 | observed |
| 4 | A jump had not arrived 2s after the click (twice) | Medium | S | P21, P13 | observed, cause predicted |
| 5 | Menu folds stack: all open is 814px tall with its own scrollbar; at 390 one fold pushes the theme row off | Medium | S | P6 | observed, code |
| 6 | The section list is offered three ways; the Menu copy has no numbers and no current mark | Medium | S | P26, P13 | observed, code |
| 7 | Reader page says the comment count three times at rest and four with the Menu open; two of those are the same control | Medium | S | P25, P26 | observed, trace predicted |
| 8 | Rail hide is not kept across a reload, though the inventory and the brief say it is | Low to Medium | S | P13 | code, not observed |
| 9 | Author Menu shows a "Comments" row when none are open | Low | S | P6, P23 | observed |
| 10 | "That record is not in this doc" offers only Dismiss and stays over the content | Low | S | P22 | observed, code |
| 11 | Two octopus marks on screen at once (bar and launcher) | Low | M | P25 | observed |
| 12 | Focus ring colour splits: pink on the Menu and launcher, blue on the agent pill, card and section heading | Low | S | P14, tokens | code |
| 13 | Launcher moves at rest (open Blake question, evidence only) | n/a | n/a | P21 | code |
| 14 | "Show less" on an opened claim is centred, off the one left edge | Low | S | P2 | observed (batch H owner) |
| 15 | "note" names three different things | Low | S | P9 | observed, scan |

### 1. Launcher sits on content at 390 at rest (High, P18)
- `observed` `shots/ik-4864-dark-deeplink-390.png` (390, dark): the mark covers the hatched "Business" bar of the chart, the bar the comment pin points at.
- `observed` `shots/ik-4864-dark-menu-390.png` (390, dark): the mark covers the end of a fold label ("Show 81..." is cut by it).
- `observed` `shots/ik-4864-light-rest-390.png` (390, light): at rest on first load it sits on the right end of the source line row.
- `code` `src/chrome-client.ts:138-142, 418-427`: under 700px the mark tucks only while the page scrolls down and comes back 400ms after scrolling stops, so every time the reader stops to read it is back on the text. The page-foot padding (`:110`) only helps on the last screen.
- P18 says fixed elements "never sit on the line being read". The area test passes (56x56 is about 1% of the viewport); the placement test fails.
- Pick: under 700px the rest state is the tucked state (the existing `data-tuck` look: 55% off the right edge, 70% opacity). It comes fully out on scroll up, on tap, on focus and while `data-pill` is set. No new token, one changed condition in the scroll handler.
- Runner-up: drop the floating mark under 700px and make the bar's mark the Menu button. Cleaner (also fixes finding 11) but it changes where the Menu lives, which touches ruling R5 and the open launcher question. `needs-decision` if Blake prefers it.
- Known case from the brief (covers an opened quote) is the same defect; not re-shot.

### 2. Deep link lands in one section, the page says another (High, P13)
- `observed` `shots/ik-4861-dark-deeplink-settled-1440.png` (1440, dark): `#r=c-cost-personal` lands on the first claim of "6 Costs"; the rail marks "5 Auth and who pays" and the crumb reads "Docto tool · Auth and who pays". Same in `shots/ik-4861-dark-back-1440.png` after Back.
- `code` `src/nav-client.ts:96` scrolls the record to `block:"center"`; `src/render.ts:1120-1122` marks the last section whose top is above bar + 15% of the viewport. A record in the first half screen of its section always reads as the section before.
- Pick: when `navShow` lands, set the spy's current section to the record's own section and hold it until the reader's next scroll. One place, no layout change.
- Runner-up: scroll the record to `block:"start"` under the bar. Rejected: it throws away the context above the record, which the centred landing gives for free.

### 3. No arrival mark on a pasted link at 1440 (Medium, P13)
- `observed` `shots/ik-4861-dark-deeplink-settled-1440.png`: a few seconds after load nothing shows which record the link meant (the section has several). `shots/ik-4861-dark-back-1440.png` shows the tint band right after Back, so the mark exists but only as a flash.
- `observed` `shots/ik-4864-dark-deeplink-settled-390.png` (390, dark): here the pink box stays on the record. The two widths disagree.
- `code` `src/nav-client.ts:47, 97`: the box is drawn only under `:focus-visible`, which the browser grants or withholds by how the focus arrived.
- Pick: draw the box from the `.jf` class alone (already added and removed in `navShow`), so it stays until the summary blurs at every width. Uses the existing `--brand-pink` 2px box.
- Also `observed` in `ik-4861-dark-back-1440.png`: the flash tint runs about 987px wide, past the text measure into the margin gutter, while the box rule hugs the measure (`nav-client.ts:46-47`). Clip the tint to the same width.

### 4. Jumps not settled after 2s (Medium, P21)
- `observed` `shots/ik-4864-light-jumped-390.png` (390, light): 2s after Menu, Jump to, Proof the heading sat at y=558 of 844 with the crumb still on "How a review works". In the next shot (`ik-4864-dark-menu-390.png`) it had reached y=150.
- `observed` `shots/ik-4864-dark-deeplink-390.png` vs `ik-4864-dark-deeplink-settled-390.png`: 2s after `#r=c-stale` the page was still in "Proof"; a few seconds later it was on the record in "The problem".
- Cause is `predicted`: `behavior:"smooth"` over thousands of pixels (`nav-client.ts:96, 107`). The shared test browser may also throttle frames, so QA should time it in a normal window before anyone builds.
- Pick: smooth only when the target is within about one viewport; further than that, jump at once and let the arrival mark (finding 3) carry continuity. Reduced motion already jumps at once.

### 5. Menu folds stack (Medium, P6)
- `observed` `shots/ik-4861-light-menu-groups-open-1440.png` (1440, light): Write a note, Share and Jump to all open at once; the Menu runs the full height of the window (814px) with its own scrollbar beside the page's.
- `observed` `shots/ik-4864-light-jump-390.png` (390, light): with only Jump to open the Menu already scrolls and "Dark" is cut at the foot.
- `code` `src/chrome-client.ts:326, 380`: each fold toggles alone; nothing closes its siblings.
- Pick: one fold open at a time (opening one closes the others, as closing the Menu already does at `:381`). Runner-up, cap each fold's own height: rejected, it nests a scroller in a scroller.
- Passes worth keeping: three groups, no run over 4 rows, text still visible at 390 (`shots/ik-4864-light-menu-390.png`), solid button count is one, the dark Menu inverts cleanly (`shots/ik-4864-dark-menu-390.png`).

### 6. Section list three ways (Medium, P26, P13)
- Trace (Appendix B): the rail, the crumb's sheet and Menu, Jump to all end in `navSection` + `#s=<id>`. `observed` URL `#s=proof` after the Menu route.
- `observed` `shots/ik-4861-light-menu-groups-open-1440.png`: at 1440 the Menu's list repeats the rail that is already on screen, without the rail's numbers or its current-section mark.
- Pick: hide the Menu's "Jump to" row while the rail is showing (1100px and up, not folded). Where it stays (under 1100px, or rail folded), give it the rail's numbers and `aria-current` mark so the two lists read the same.
- Not proposed: removing the crumb route. That is a flow call for ux-designer.

### 7. Comment count repeated on the reader page (Medium, P25, P26)
- `observed` `shots/ik-4862-dark-reader-menu-1440.png` (1440; the render is light, see Coverage): "3 comments" boxed button in the bar, a "3" badge in the rail, "3 comments" in the margin beside the record, and a "3 comments" Menu row.
- Trace is `predicted`: the bar button and the Menu row both open the comments list (`src/chrome-client.ts:321` treats `asks-btn` as a button that moved into the Menu).
- Pick: keep the margin line (it is beside the words, P15) and the Menu row (P14, one surface); drop the boxed bar button, which is also the only bordered box in the at-rest viewport (P2). The rail badge stays: it answers "where", not "how many".
- Author and reader use different words for the row ("Comments" vs "3 comments"); with finding 9 fixed they match.

### 8. Rail hide is not remembered (Low to Medium, P13)
- `code` `src/render.ts:1069`: "Not stored: every load starts open." `components.md` Batch I and the brief both say "remembered". Not reloaded in the browser this pass.
- Why it matters: the author page reloads whenever the doc changes, so a rail the author hid comes back on every agent edit.
- Pick: store the choice the same way the theme pick is stored. If Blake meant "not stored", fix the inventory instead. One question for the coordinator.
- `observed` `shots/ik-4861-dark-rail-hidden-hashnav-1440.png`: hiding the rail slides the text column 107px left (x 358 to 251). Acceptable, but it means the column is centred in neither state; note for the engineer, not a pick.

### 9. "Comments" row with nothing in it (Low, P6, P23)
- `observed` `shots/ik-4861-light-menu-1440.png`: the row reads "Comments" and its accessible name is "Comments, none open, show the list". P6 says rows with nothing to show are hidden.
- Pick: hide the row at zero, as "N to review" and History already are (`src/chrome-client.ts:59-60`).

### 10. Dead-link note (Low, P22)
- `observed` `shots/ik-4861-dark-rail-hidden-hashnav-1440.png`: `#r=d-auth` gives "That record is not in this doc" with Dismiss, drawn over the chart's axis labels. Plain words, good. No recovery action, and it stays until pressed (`src/nav-client.ts:62-68`).
- Pick: close it on the reader's next scroll or jump as well as on Dismiss. Leave the wording.

### 11. Two marks (Low, P25)
- `observed` every at-rest shot: the octopus is in the bar (top left) and again as the launcher (bottom right). One is a logo, one is a button; they look the same.
- Tied to the open launcher question, so evidence only. The runner-up in finding 1 would settle it at 390.

### 12. Focus ring colour (Low)
- `code` pink: `src/chrome-client.ts:114, 154, 165, 172`. Blue: `src/agent-client.ts:13, 24, 31, 38, 52`, `src/nav-client.ts:45`. P14's test names 2px brand pink.
- Pick: one ring colour for chrome. Engineer to check `DESIGN.md` for which token is canon before changing either.

### 13. Launcher motion at rest (evidence only)
- `code` `src/chrome-client.ts:118-122`: float on a 6s loop and a hop in the last 1.1s of every 24s, forever. Paused on hover and focus, stopped while the Menu is open (`:136`), removed under reduced motion (`:143-148`).
- P21's test (two at-rest shots 2s apart are identical) fails by design. Not picked here.

### 14. Centred "Show less" (Low, P2, batch H owner)
- `observed` `shots/ik-4861-dark-deeplink-settled-1440.png`: the opened claim shows "Show less" centred at x=612 between the claim and its source line; everything else starts at x=358. The claim is two lines open or shut, so the control also has nothing visible to hide. See Appendix A, first row.

### 15. "note" means three things (Low, P9)
- `observed`/`scan`: "Details · 1 note" (fold count), the note record type, and Menu "Write a note" (a message to the agent). Wording is a product call: `needs-decision`, one question: should the fold count say what it holds ("1 more") so "note" is left for the Menu?

## What passed
- Theme pick: chose Dark under a light system, reloaded, still dark (`shots/ik-4861-dark-after-pick-1440.png`, then `ik-4861-dark-deeplink-settled-1440.png`). With no stored pick, 4864 followed the emulated dark system (`shots/ik-4864-dark-menu-390.png`). P20 pass.
- Back restores the previous `#r=` address and re-flashes its record (`shots/ik-4861-dark-back-1440.png`).
- Deep link opens the target's fold and lands it clear of the bar at both widths.
- Menu at 390 leaves the text visible; every row measured 44px high in the accessibility tree (launcher 56x56).
- Scroll spy marks one row while reading (correct in `ik-4864-dark-menu-390.png`, crumb "Proof").
- Launcher at 1440 sits in the right gutter, clear of the text column and the margin notes.

## Coverage

| Area | Seen | Not seen, why |
|---|---|---|
| Menu | Open at 1440 light (author 4861), 390 light and dark (author 4864), 1440 reader (4862); Write a note, Share, Jump to opened | "0 of 38 approved" list, Record feedback, Import comments, New doc not opened (writes or starts flows); keyboard path (arrows, Esc, Tab) read in code only |
| Outline rail | Shown, hidden, scroll spy at 1440 dark | Reload after hide not done (code says not stored); widths 1100 to 1279 (starts folded) not shot |
| Jump to | Opened at 1440 and 390, one jump at 390 | Crumb sheet under 1100px not opened |
| `#r=` links | Load, unknown id, Back at 1440; hash change at 390 | Forward; `#t=`, `#a=`, old `#rec-` forms |
| Theme | Pick persists; system followed with no pick | `shots/ik-4862-dark-reader-menu-1440.png` rendered light under dark emulation: most likely a stored pick from an earlier session in the shared browser (`predicted`). The file name says dark; treat it as a light shot |
| Launcher | At rest 390 and 1440, both themes; open; covering content at 390 | Moving states (float, hop, tuck mid-scroll, hover sparkle): stills cannot show them, judged from code |
| Agent status line | Not seen | No shell in this role, so `docto say` was not run. CSS read only (`src/agent-client.ts:8-60`) |
| Live reload | Not seen | Needs a write to the doc; this role is read-only |
| Recording, CLI rows | Out of scope per brief | |
| 320 width, print, forced colours, reduced motion | Not shot | Turn budget; reduced motion read in code |
| `DESIGN.md` | Not opened | Turn budget. Findings lean on `principles.md`, which sits below it; finding 12 needs it |

Shots taken this pass (all under `docs/research/2026-12-11-iterative-review/shots/`): `ik-4861-light-rest-1440`, `ik-4861-light-menu-1440`, `ik-4861-light-menu-groups-open-1440`, `ik-4861-dark-after-pick-1440`, `ik-4861-dark-deeplink-1440` (mid-scroll, do not cite), `ik-4861-dark-deeplink-settled-1440`, `ik-4861-dark-rail-hidden-hashnav-1440`, `ik-4861-dark-back-1440`, `ik-4864-light-rest-390`, `ik-4864-light-menu-390`, `ik-4864-light-jump-390`, `ik-4864-light-jumped-390`, `ik-4864-dark-menu-390`, `ik-4864-dark-deeplink-390`, `ik-4864-dark-deeplink-settled-390`, `ik-4862-dark-reader-menu-1440` (light render).

## Appendix A: scan judgement

Scan output: `/private/tmp/claude-501/s/453857365470/scratchpad/ijk/scan.txt` (run by the coordinator on 4861 to 4864).

| Scan hit | Judgement |
|---|---|
| "Show all" twice inside most claims | Finding (P26 by name, P2 by look). Two controls with one name in one record. Seen open on `c-cost-personal`: a centred "Show less" on a claim with nothing visibly clamped, above a source line that has its own opener. Not traced to code in this pass. Pick for the batch H owner: the claim-level one shows only when text is really clamped, sits on the left edge, and the source one is named for what it opens. |
| Two "Comment on this evidence" in c-stale, c-files, c-plan, c-compare | Keep, with a rename. These records carry two sources ("Hacker News +1"), one button each, so they are two targets and not one job (`predicted`, not traced). The names should differ: "Comment on <source name>". Author pages only. |
| 12 to 15 "Comment on this claim" | Keep, because it is the one per-record control, it shows only on hover or focus (seen as the single dot beside the pointer in `ik-4861-dark-after-pick-1440.png`), and each files against its own record. |
| "Details · 1 note" 5x | Keep the row, because it is the section's one fold and the count differs (1, 2, 3). The word is finding 15. |
| "Blake decided" 5x | Finding (P25), batch B owner. In a one-person tool every trail entry says the same name. Say it once under the trail heading and mark only an entry decided by someone else. Not shot here: `scan` + `predicted`. |
| "Viewer" 8x, "Server" 5x hop links | Keep, because they are lane and node names inside the flow and sequence drawings; a lane name repeating down a sequence is how it reads. The same-name pair in `s-ask` is lane head plus hop. |
| "Step N" 12x | Keep, because the scan masks the digit: each is a different playback step. |
| "Play", "Zoom in", "Zoom out" 4x; `f-ask` "POST /ask", "Build context" twice | Keep, one set per drawn record; node label plus its step label. |
| Action row "Ask, Simpler, More detail, Comment" | Ask is already being dropped. The reader row has no "More detail" (4862) while the author row does: note for batch H, not judged here. |

## Appendix B: control trace (batch I and K controls)

| Control | Where | What it does | Same as |
|---|---|---|---|
| Rail row | `src/render.ts:1057-1068` | `navSection(id)` then `navTarget("s", id)`, writes `#s=` | Menu Jump to, crumb sheet |
| Menu, Jump to row | `src/chrome-client.ts:76-77, 417`; list built at `src/render.ts:1164-1178` | Same list; observed URL `#s=proof` | Rail row |
| Crumb in the bar | `src/render.ts:1097-1101` | Opens the rail list (wide) or the same list as a sheet | Rail row |
| Comments bar button and Menu comments row | `src/chrome-client.ts:321` (`asks-btn`) | Open the comments list (`predicted`) | Each other |
| Theme row | `src/chrome-client.ts:86`, `src/render.ts:1155` | Sets and stores the theme | None |
| Share: Copy link, Page, Markdown, Folder zip | `src/chrome-client.ts:346-407` | Clipboard write; three GET downloads | None (four outputs) |
| Rail toggle | `src/render.ts:1070-1076` | Sets `data-off`, not stored | None |
| Launcher | `src/chrome-client.ts:68, 266` | Opens and closes the Menu | None |
| Write a note, Send | `src/agent-client.ts:4` | Author POST `/reviews`, kind "reply" | Not compared with Comment in this pass (batch H) |
