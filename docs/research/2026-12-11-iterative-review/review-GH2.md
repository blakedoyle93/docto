# Round 2 review, second pass: batches G and H

2026-12-11, ui-designer, read-only. Main 27cb0bd. Servers 4857, 4858 (author), 4841 (reader). Scope: "What the second pass must cover" in `review-GH-critic.md`. Rulings win over `principles.md` and `DESIGN.md`.

Tags: `observed` = a shot in `shots/` (names below, all `.png`) or the accessibility snapshot; `code` = from the critic's read (no grep in this role); `predicted` = judgement. Sizes are read off shots. First-pass findings and the lane's nine build items are not repeated.

## Coverage

| Area | Seen | Still not seen |
|---|---|---|
| Dark 1440 | rest, edit, fold open, Menu, thread, reply, resolved, rename, toast, approve all | risky-record diff, slash menu |
| Dark 390 | thread, Menu, reader at rest | edit, toast, Ask bar |
| Reader 4841 | rest 1440 and 390, selection row at 1440 | pressing Ask, Simpler, Comment; the saved reply; selection at 390 |
| Comments | reply, resolve, resolved state, thread at 390 | own root comment and its Delete (composer did not open) |
| G1 | rename, Esc, delete (refused), plain blur save, hover for the grip | a delete that succeeds; pressing Undo (the toast left before the next tool call, twice); Cmd+Enter; a drag |
| G3 | Approve all, its toast, Menu after, Menu at zero (4858) | the 409; Undo of the bulk approve |
| 320 | 4857 rest and edit, light | 4858, 4841; dark |
| Forced colours | 4857, one viewport | Menu, thread, chart, edit |
| Print | 4857 at 794 wide, one viewport | mock column, charts, page breaks |
| Not tried | G2 (scripted elsewhere), H6 (no fixture), stepper and toast corner at 390, contrast measurement | |

## Shots

4858: `gh2-4858-dark-rest-1440`, `-thread-1440`, `-edit-fold-1440`, `-menu-1440`, `-reply-1440`, `-replied-1440`, `-resolved-1440`, `-newcomment-1440`, `-thread-390`, `-menu-390`.
4857: `gh2-4857-dark-rename-1440`, `-hover-1440`, `-edit-note-1440`, `-blur-saved-1440`, `-deleted-1440`, `-menu-1440`, `-approve-all-1440`, `-menu-after-approve-1440`; `gh2-4857-light-rest-320`, `-light-edit-320`, `gh2-4857-forced-1440`, `gh2-4857-print-a4-top`.
4841: `gh2-4841-dark-ask-1440` and `-ask-390` (both at rest: the first double-click missed); `gh2-4841-light-ask-1440` (the selection row; misnamed, it is dark). Ignore `gh2-4857-dark-undone-1440`.

## G3. Approve all

1. **High. P2, P6, DESIGN.md:58: after Approve all every record shows "Approved by blakedoyle on 2026-12-11".** `observed` -approve-all-1440, -light-rest-320 (after a fresh load), -forced-1440: six stamps in one viewport, 38 on the page. DESIGN.md:58 says no stamp in the body; who and when sit once in the header, and the author page keeps the node hidden. The header already says "All records approved". The stamp uses a login and an ISO date where the header uses "9 Dec 2026". Fix: hide the line on the author page. S.
2. **High. P9, P22: the Menu says "38 to review" right after 38 records were approved.** `observed` -menu-after-approve-1440 (before: "1 to review" after one edit, plus "0 of 38 approved", -menu-1440). Header says all approved; Menu says 38 wait. The row counts the author's own writes. Fix: own edits and approvals do not count; "to review" is for changes someone else or the agent made. S to M.
3. **Medium. P10: one press approves 38 with no count preview.** The toast "Approved 38 records. Undo" is the net and its words are right. A preview is a product call: `needs-decision`.
4. **Pass. P23:** no approved row and no zero on 4858 (-menu-1440); the boxed "1 open" leaves the header when the last thread is resolved.

## G1. Editing

1. **High. P7, P2: rename opens a form under the heading.** `observed` -rename-1440: the 32px heading stays; under it a boxed 17px field about 940px wide (past the measure), then boxed Save and Cancel. The title shows twice and the section drops about 110px. Fix: the h2 itself is the field at 32px with the gutter rule; Enter or blur saves, Esc cancels. M.
2. **High. P22: a refused delete speaks tool words.** `observed` -deleted-1440: a red box, "cannot delete c-stale: 2 records link to it. Delete or repoint them first: e-stale-1 (evidence for it)", ids, no action; the console logs a 422. Most claims have sources, so this is the usual result of Delete. Fix: "This claim has 2 sources. Delete them too?" with one text button, Undo after. Whether delete cascades is `needs-decision`. M.
3. **Pass. PLAN.md:162:** a record with no evidence saved on blur, no diff (-blur-saved-1440).
4. **Medium. P8, P9: two toast voices, and the toast is off the edge.** "Last change: set n-artifact (in the browser). Undo last change" against "Approved 38 records. Undo". The second is the model for lane item 3. Both start near x 250, left of the text edge at 365, over a claim line. Fix: left edge on `--edge`. It left after about 10s and "Undo last change" stays in the Menu: keep that.
5. **Medium. DESIGN.md:80 drift: no move grip.** `observed` -hover-1440, and the first pass: nothing on hover at 1440, nothing in edit at 320. Second sighting; no way to reorder was seen. For `ui-walkthrough`.
6. **Low.** The dark hover hairline is close to invisible (-hover-1440; `predicted` under 3:1). After Esc the heading wears a pale navy box, not the pink ring of DESIGN.md:70. S each.
7. **Confirms lane item 2:** the paragraph still rewraps on click in dark and at 320 (-edit-fold-1440, -light-edit-320).

## H2. Comments

1. **High. P15: a resolved thread stays fully open.** `observed` -resolved-1440: the question greys, a small tick follows the age, Reply and Reopen stay; nothing collapses. The state is a tick and a grey only; "Resolved" is spoken, not shown. Fix: fold to one line, "Resolved · jonas · 1 reply", press to open. S.
2. **Medium. P6: the reply form is the heaviest thing in the rail.** `observed` -reply-1440: "Your name" and a boxed field, "Reply" and a boxed 80px field, a solid Send, and the Reply and Resolve row still under it. The author page knows who writes. Fix: no name field there; one quiet field under the dashed rule; Send as text; hide the Reply row while open. S.
3. **Medium. P18, P3: the comment disc sits on words.** `observed`: over "Source:" in the rail (-reply-1440), over the reply text (-replied-1440), over the "38" bar label at 390 (-thread-390), and over the open Menu's row (4857 -menu-1440; the r1 fix "Menu sits above hover dots" does not hold here). In dark it is a near-white filled disc, the brightest mark on the page. Extends lane item 5: outline glyph, in the gutter, under the Menu.
4. **Low.** "Dec 11, 07:51 · just now" beside "4 days ago": one relative time.
5. **Lead, not seen:** two presses on a goal's comment disc opened no composer (-newcomment-1440); may be the tool. Snapshot: each record has two buttons with the same name ("Comment on this goal", `.ask-rec` and `.el-dot`), and an own reply has no Delete. For `qa-engineer`; Delete on a reply is `ux-designer`'s.
6. **Pass. P15, P19 at 390:** the thread follows its record, about 250px with one reply (-thread-390).

## Menu, dark, reader

1. **Medium. P6: the author Menu on 4857 has a run of six** (Share, Jump to, Changes, Import comments, Undo last change, New doc), 11 rows in all (-menu-1440). The test allows five. S.
2. **Low. P9: three names for one count:** author header "1 open", Menu "1 comment", reader header "1 comment". Extends lane item 5.
3. **Low. DESIGN.md:9: uppercase tracked pills remain:** "CHANGED 5 DEC", "OPEN", "FYI", "EXPLAINED", "FOLLOW-UP QUESTIONS", "LINEAR" (4841 -ask-1440, 4858 -rest-1440). S.
4. **Pass. P20:** dark paints first on all three pages; amber and pink keep their meaning; the Menu at 390 leaves text visible.
5. **H1, partial pass. P17:** a double-click on the reader tints the record and shows one row, Ask, Simpler, Comment, beside the text at 1440 (gh2-4841-light-ask-1440). 44px, no chat panel. Not pressed.
6. **Pass. P15 on the reader:** the open thread is one line level with its anchor.

## 320, forced colours, print

1. **Low. P18:** at 320 the launcher covers the summary's last word at rest (-light-rest-320). Batch K. No sideways scroll.
2. **Pass, one viewport:** forced colours keeps text, links, the gutter rule and an outlined disc (-forced-1440). "Try it: highlight a sentence" is in link blue: check it is a control.
3. **Pass, one viewport:** print at A4 width is one column, sources open, addresses printed, no chrome (-print-a4-top). Paper shows no approval state while the screen shows 38 stamps; after G3.1 the paper needs the one header line.

## Build list, ranked (adds to the lane's nine)

| # | What | Size | Principle |
|---|---|---|---|
| 1 | Hide the per-record "Approved by" line on the author page | S | P2, P6, DESIGN.md:58 |
| 2 | "to review" leaves out the author's own approvals and edits | S-M | P9, P22 |
| 3 | Rename in place: the h2 is the field, no form | M | P7, P2 |
| 4 | Resolved thread folds to one line with the word | S | P15 |
| 5 | Refused delete in plain words with one action | M | P22 |
| 6 | Reply form: no name field, one quiet field, no second Reply row | S | P6 |
| 7 | Comment disc off the text and under the Menu (lane item 5) | S | P18, P3 |
| 8 | Toast on `--edge`, one voice (lane item 3) | S | P8, P9 |
| 9 | Menu run of six to five; "1 open" as the one count | S | P6, P9 |
| 10 | Dark hover rule to 3:1, pink heading ring, sentence-case pills, one time format | S | DESIGN.md:9, :70 |

Doc drift for lane item 8: DESIGN.md:80 (grip), :58 (stamp), :17 (radius).

## Hand-offs

- `needs-decision` (Blake): does Delete on a claim take its sources; does Approve all want a count preview.
- `ux-designer`: Delete on a reply; R3 on the author page (a double-click there still edits).
- `ui-walkthrough` or `qa-engineer`: the grip; the composer that did not open; pressing Undo; Ask and the saved reply; forced colours on Menu, thread, chart; the print mock column.
- `critic` reviews this ranking.
