# Walkthrough gaps: author page, 2026-12-09

Source: Blake's 4:33 recording `wt-20261208T213234-c6f104` of `showcase.md` in author mode (window 1470 x 695, light theme).
Method: transcript joined to the pointer log on the shared clock, frames pulled where a remark is visual, then each point reproduced on the live copy at 1440 and 390.
Code references are to `src/` at `c091b74` (main; the served build).

- Frames: `/private/tmp/claude-501/s/348682938645/scratchpad/wt/f-<seconds>.png` (scratch; regenerate with `ffmpeg -ss <s> -i <W>/media.webm -frames:v 1 -vf scale=1456:-2 f-<s>.png`).
- Live shots: `/private/tmp/claude-501/s/348682938645/scratchpad/wt/live/<name>.png` (scratch; the probe scripts are `probe.js` and `probe2.js` one folder up).

12 gaps. One product ruling is needed before gaps 4 and 12 can be built (see "Rulings").

## Summary

| # | Gap | When | Size | Slice |
|---|-----|------|------|-------|
| 1 | The word "Comment" under every record | 0:00, 1:05 | M | A |
| 2 | Whole image, whole figure and whole table can be commented on, but nothing says so | 0:41, 1:15, 2:31, 2:47 | M | A |
| 3 | Pressing Comment on a pending record opens nothing: the review question jumps in under the pointer | 0:08 | S | E (or A if E waits) |
| 4 | "Is this right? Yes / Fix it" has no clear purpose | 0:13, 0:22, 1:25 | S | E |
| 5 | Click into text: the editor box "looks weird" | 0:17 | M | F |
| 6 | The comment icon paints over the sticky header | 1:48 | S | A |
| 7 | The side mock panel hides content below its edge with no cue | 2:07 | S | C |
| 8 | The comment popover is dark on a light page | 2:43 | S | B |
| 9 | The popover opens far from the pointer | 2:55 | S | B |
| 10 | Evidence is either everywhere or nowhere | 3:15 | S | D |
| 11 | A long code line runs into the mock | 3:40 | S | C |
| 12 | "92 to review", one click at a time | 4:02 | M | E |

Not a gap, an ask: at 3:59 "can you also add a couple of comments so I can see what it looks like". Seed two or three comments (one on text, one on a flow node, one whole image) in the scratch copy's `reviews/` before the next walkthrough.

## Gaps

### 1. The word "Comment" under every record

- **His words.** 0:00 "I'm not sure about having the word comment under everything". 1:05 "doesn't really make sense for comment to be here when with all the other ones we've got like the actual comment icon".
- **On screen.** `f-5.png`, `f-70.png`: an underlined "Comment" under the record the pointer is over, while parts of a drawing get a round icon. Live: 92 records, 92 "Comment" buttons. On a phone there is no hover, so all 92 are always shown (`live/m1-comment-words-390.png`: three in one screen).
- **Cause.** `render.ts:359` draws `<button class="ask-rec">Comment</button>` in every record's footer. `ask-client.ts:113-115` hides it only under `@media (hover:hover)`.
- **Fix.** Remove the word. A record's comment control is the same 28px icon the parts use (`.el-dot`, `elements.ts:213`), in one fixed place: the record's top right corner, shown on hover or focus of that record. On a phone it shows on the record last tapped (the `.touched` pattern `flow-view.ts:181` already uses), never at rest. Keeps `feedback-implied-ui`: one subtle hover affordance per record, nothing at rest.
- **Size.** M (with gap 2: one control, one placement rule).

### 2. Whole image, whole figure, whole table: possible, never signalled

- **His words.** 0:41 "being able to comment on this flow chart, I can hover over specific nodes... I guess that one here's the comment on the whole flow but it's in line with the figures there". 1:15 "I wish you'd be able to comment on this picture, if I hover over it I should see a comment thing somewhere". 2:31 "we should be able to comment on this as a whole, oh looks like we can, I just clicked I guess, that wasn't obvious". 2:47 "I didn't realize that I can just click on the entire component".
- **On screen.** `f-46.png`: hovering the edge label "no: already resold", the part icon lands in the row of zoom buttons ("100%", "+"), so it reads as a toolbar button for the whole flow. `f-58.png`: the same icon sits on the Seat inventory box. `f-79.png`: the phone screenshot has no control at all. Live: over the image the cursor is `auto` and no icon shows, yet a click opens "Whole image" (`live/d-image-hover-1440.png`, `live/b2-dot-beside-tools-1440.png`: icon at x 1127 to 1155 inside the tools at x 1013 to 1145).
- **Cause.** Whole-record comment is a click on a drawing's background (`elements.ts:442-497`), with no hover state and no control. The part icon is placed at the part's top right (`elements.ts:339`) and held to the record's box (`elements.ts:341-342`) but not kept clear of `.fl-tools` (`flow-view.ts:180`).
- **Fix.** One affordance everywhere: the record icon from gap 1 is the "whole" comment for text, images, flows, sequences, charts, tables and mocks (label "Comment on the whole flow"). The part icon stays for parts, and steps to the part's bottom right when it would touch the zoom tools or the record icon. The background click stays as a shortcut.
- **Size.** M (same slice as gap 1).

### 3. Pressing Comment on a pending record opens nothing

- **His words.** 0:08 "well why did that happen, so I'll press comment and then it says is this right, yes or fix it".
- **On screen.** `f-5.png` then `f-10.png`: the pointer is on Comment; after the press the Yes / Fix it row is under the pointer and Comment has moved down. No popover opens. Reproduced live: on mouse down the button moves from y 714 to y 779, the mouse up lands on the question row, no click reaches Comment, `#ask-pop` stays hidden (`live/a2-comment-clicked-1440.png`).
- **Cause.** Mouse down focuses the button; `author-client.ts:1109-1113` makes any focused pending record "the one under review" and shows its question (`reader.ts:395`, `author-client.ts:1104`); the question is drawn above the footer (`render.ts:374`), so the layout shifts 65px between down and up.
- **Fix.** Goes away with gap 4 (no per-record question). If gap 4 waits on the ruling: show the question only from the review step or the `j`/`k` keys, never from a pointer focus.
- **Size.** S.

### 4. "Is this right? Yes / Fix it"

- **His words.** 0:13 "I don't understand the purpose of that". 0:22 "what does it mean, is this right... I don't know if we actually need this, I could just do a record session and say hey change this". 1:25 "that 'is it right, fix it', whatever, doesn't look great".
- **On screen.** `f-14.png`, `f-24.png`: a dashed rule, a bold question, two 44px buttons, then Comment, then the evidence. Three wordings across the page ("Is this right?", "Does this look right?" `f-176.png`, "Is this decision right?" `f-250.png`).
- **Cause.** `render.ts:381-394` draws the question on every pending record for the author; wording per type in `review-ask.ts:13-19`; all 92 records in this doc are pending.
- **Fix.** Remove the per-record question from the page. Fix it does nothing the page does not already do without it (click the text to edit; comment on a drawing). What replaces Yes is the ruling below.
- **Size.** S to remove.

### 5. Click into text: the editor "looks weird"

- **His words.** 0:17 "when I click into that this kind of appears, all of this just looks weird".
- **On screen.** `f-19.png`: the paragraph becomes a boxed textarea with a pink ring in a different measure, the review question jumps above it, a hint line ("Evidence supports this record: you see the change before it is written."), then Save, Cancel and a red-bordered Delete, 290px of chrome for one paragraph.
- **Cause.** `author-client.ts:592-599` builds the box (textarea, `au-why` hint, Save / Cancel / Delete row); Delete is styled at `author-client.ts:43-44`; the hint is `author-client.ts:594`.
- **Fix.** Edit in place: the text keeps its own type, measure and position, with a thin rule down the left as the only sign. Save and Cancel are one quiet row under it (Cmd+Enter and Esc already work). Delete moves to the author Menu. The hint line goes: the diff preview it announces already appears on Save. Fits `feedback-implied-ui` (click-to-edit, no hint text).
- **Size.** M.

### 6. The comment icon paints over the sticky header

- **His words.** 1:48 "the message icon is kind of appearing above the header, that's not good UI UX".
- **On screen.** `f-113.png`: the icon for the Paywell box sits at y 46, across the header's bottom edge. Live: `live/b-dot-over-bar-1440.png`, icon top at 38px, header bottom at 56px.
- **Cause.** `.el-dot` is `position:fixed; z-index:8` (`elements.ts:213`), the header is `z-index:5` (`render.ts:555`). `elPlace` hides the icon only when its part is fully off screen (`elements.ts:337`) and clamps to the window, not to the header (`elements.ts:343-344`).
- **Fix.** In `elPlace`: when the icon's place would be above the header's bottom edge, put it at the part's bottom right; when the part itself is under the header, hide it.
- **Size.** S.

### 7. The side mock panel hides content with no cue

- **His words.** 2:07 "still that issue we want to solve, maybe we have a little shadow or something to indicate that there is more to be seen so they don't just miss it, or... if we scroll down this section before it goes to the next section maybe it scrolls down here".
- **On screen.** `f-128.png`, `f-138.png`: pointer on the mock beside "Flow labels, proposed". The panel's step list ("1 Numbered chips, 2 Chip 4 picked, 3 Words on the line") runs under the window's bottom edge; only a thin scrollbar shows it. Live at his window size: 187px of the panel is hidden (`live/f-mock-panel-cut-1470x695.png`); at 1440 x 900, 66px.
- **Cause.** `mock-view.ts:201`: the panel is sticky with `max-height` and `overflow-y:auto`, and nothing marks the cut. This is the rule added after the previous walkthrough (`mock-view.ts:202`).
- **Fix.** His first option: a soft fade at the panel's bottom edge while there is more below, gone at the end (a scroll-linked mask on the panel; no text, no button). Same treatment for two cuts found while checking: an options table cut at the column edge (`f-143.png`, "EFFORT" clipped, `intake-view.ts:215`) gets the fade on its right edge; the section list in the left margin loses its first five entries under the header in a short window (`live/h-outline-cut-1470x520.png`, `render.ts:790-791`) and should scroll inside the window with the same fade.
- **Size.** S.

### 8. The comment popover is dark on a light page

- **His words.** 2:43 "this seems to be in dark mode when the whole thing is in light mode and this just doesn't look right".
- **On screen.** `f-155.png`: a navy slab over the sequence, white field, a checkbox out of line with its label, a hint line, a grey button. Same at 390 (`live/m2-whole-popover-390.png`).
- **Cause.** `ask-client.ts:77`: `.pop{background:var(--ink);color:var(--paper)}`, an inverse fill by design ("inverse pill", `ask-client.ts:76`). The hint is `ask-client.ts:642`.
- **Fix.** Paper surface, hairline border, the page's shadow: the look the part menu (`elements.ts:235`) and the Menu (`chrome-client.ts:48`) already have. Align the checkbox to its label. Drop the "Off: a remark, marked FYI..." line (`feedback-implied-ui`: no hint text).
- **Size.** S.

### 9. The popover opens far from the pointer

- **His words.** 2:55 "I'm not sure about the placement of it, why has it gone all the way down there, I feel like it should be right next to the mouse".
- **On screen.** `f-172.png`: he clicked the table's header near (1038, 216); the popover opened at y 378, centred under the table. Live: click at (782, 244), popover top at 461, 217px away (`live/c1-whole-popover-1440.png`).
- **Cause.** A whole-record click anchors the popover to the whole box (`elements.ts:494`, `rect:()=>w.box.getBoundingClientRect()`), and record scope always prefers "below" the anchor, centred (`ask-client.ts:623`, `ask-core.ts:246-249`).
- **Fix.** Anchor a whole-record click to the click point (kept as an offset inside the box so it follows scroll): the popover opens just below and right of the pointer, flipping at the window's edges as `placePop` already does. Opened from the record icon (gap 1) it anchors to the icon.
- **Size.** S.

### 10. Evidence: reachable, not everywhere

- **His words.** 3:15 "anywhere where we've done research and we want to show references... there should still be a way to see it... before we had it with the engineer view, it was evidence everywhere and it just looks a bit too messy, so we still want to be able to link to evidence".
- **On screen.** `f-128.png`: two loose grey paragraphs with raw Mobbin links under the decision. `f-5.png`, `f-84.png`: grey evidence text and a source path under each claim, always open. Live on the author page: 24 always-open evidence groups, 0 "N sources" chips.
- **Cause.** `render.ts:304-321`: only approved evidence is tucked behind the sources chip (`reader.ts:445`, `reader.ts:526`); unapproved evidence is "never tucked" and is drawn open for the author. Every record here is pending, so everything is open.
- **Fix.** Tuck all evidence behind the one quiet "2 sources" chip under its claim, for the author as for a reader; it folds out in place (`feedback-simple-by-default`). Evidence an open conflict names stays out in the open.
- **Size.** S. Needs the small ruling R2.

### 11. A long code line runs into the mock

- **His words.** 3:40 "this here doesn't look right, it's flowing into the mock, so we need to fix that so it doesn't overflow there".
- **On screen.** `f-224.png`, `f-228.png`: the `veryLongLine` block crosses the dashed rule and runs under the phone frame. Live: the block is 895px wide in a 575px column and overlaps the mock by 294px (`live/e-code-into-mock-1440.png`). Fine at 390 (the section stacks).
- **Cause.** `code-block.ts:144-145`: a block is `width:max-content` up to `--wide` when its record has no rail. In a section with a side mock the right column is the mock's (`mock-view.ts:198-201`); line 211 holds the record body to the measure but not the block inside it.
- **Fix.** In a side-mock section a code block stops at the measure and scrolls sideways inside itself (one rule beside `mock-view.ts:211`), with the right-edge fade from gap 7.
- **Size.** S.

### 12. "92 to review", one click at a time

- **His words.** 4:02 "this 92 to review... every time I click it just goes to the next thing, should there be a way to see it in the list, do I need to review absolutely everything? I feel like we should assume everything's correct and then just get the author to come through and make changes after the fact instead of getting them to review every single section".
- **On screen.** `f-250.png`, `f-259.png`: each click scrolls to the next record, flashes it grey and shows Yes / Fix it; the count is still 92. Live: three clicks reach the third record of 92 (`live/g-review-step3-1470x695.png`), and the question can be below the window. The 92 counts 25 evidence items, 8 images and 8 mocks as well as the 30 claims and decisions.
- **Cause.** `reader.ts:290-293` counts every pending record; `author-client.ts:1155-1159` steps one at a time; there is no list and no page path to approve more than one (`approve-many.ts` serves the CLI and MCP only).
- **Fix.** Ruling R1. My pick below.
- **Size.** M.

## Rulings Blake must make

### R1. Does the author review everything? (gaps 3, 4, 12)

Today: every record an agent writes is pending, the page asks about each, and approval is "a person's word" (PLAN line 227: an agent cannot approve). Readers already cannot tell pending from approved (PLAN line 217).

- **A. Keep it.** 92 questions per doc. He says at 4:02 this has come up before.
- **B. Assume correct, fix after (his proposal).** The page stops asking. No per-record question, no stepper, no dashed amber rule on every record. The author reads, and changes what is wrong by clicking it or recording a walkthrough. Pending stays in the file as plain fact, and the agent still cannot approve.
- **C. Review by exception.** Ask only where something is actually doubtful: a claim with no source, evidence a conflict names, a record the agent changed since the author last looked.

**Pick: B, with one line kept.** The author Menu carries "92 not signed off" as a quiet row that opens a list by section (his "see it in the list"), each row jumps to its record, and one button signs off all of them (one person's click, through the existing `approve-many` plan). The Changes panel (S15b/c) already covers "what did the agent change", which is the useful part of C. This keeps the approval wall honest without making it a chore, and deletes gaps 3 and 4 outright.

What B gives up: the amber rule that tells the author at a glance which records nobody has read. If Blake wants that back, it belongs in the Menu list, not on the page.

### R2. May unapproved evidence be tucked on the author page? (gap 10)

`render.ts:304` says evidence nobody approved is never tucked. Under R1-B that rule has no purpose. **Pick: yes, tuck it;** keep only conflict-named evidence in the open.

### R3. Phone: where is the comment control with no hover? (gap 1)

**Pick:** on the record last tapped, nothing at rest. The alternative (always shown) is today's 92 words as 92 icons.

## Proposed slices (one writer each)

Viewer work: each slice ends with render-check shots at 390 and 1440, light and dark. One builder at a time in the launch tree; pairs marked "parallel" touch different files.

| Slice | Gaps | Files | Size | Order |
|-------|------|-------|------|-------|
| A. One comment control | 1, 2, 6 | `elements.ts`, `ask-client.ts` (footer CSS, record-icon wiring), `render.ts:359`, `flow-view.ts:180` | M | first; parallel with C |
| C. Nothing cut without a cue | 7, 11 | `mock-view.ts`, `code-block.ts`, `intake-view.ts:215`, `render.ts:790` | S | first; parallel with A |
| B. Popover: paper, at the pointer | 8, 9 | `ask-client.ts:77-105, 613-626, 642`, `elements.ts:490-496`, `ask-core.ts` placePop | S | after A (same files); parallel with D |
| D. Evidence behind one chip | 10 | `render.ts:304-321`, `reader.ts:445-461, 526` | S | after R2; parallel with B |
| E. Review: stop asking | 3, 4, 12 | `render.ts:327, 374, 381-394`, `reader.ts:284-293, 386-410`, `author-client.ts:1094-1260`, Menu row and list in `chrome-client.ts`, `server.ts` (sign off all) | M | after R1; critic on this one (it touches approval) |
| F. Calm inline editor | 5 | `author-client.ts:560-600, 43-44` | M | after E (same file) |
| G. Seed sample comments | ask at 3:59 | scratch `reviews/` only | S | any time |

Tests are deferred by standing instruction (keep `tsc` green); slices E and D change text that existing tests assert on.
