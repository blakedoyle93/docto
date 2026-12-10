# Batches A+B: critic second read (2026-12-11)

Verdict on review-AB.md top 6: 1 approve, 5 amend, 0 reject. All six findings are real on main f4330b6 (code + live 4841/4844/4847 + shots/ab-4846-*).

## Trail: repeat body decisions?
Yes, as a one-line index, not cards. Every trail row is a body record (`src/decisions-view.ts:108`), and the trail is where "N decisions since", every Changed chip and every "Replaced by" link land; on the reader page it is the only date-ordered view.

## Build list (amended)
1. **M** `src/decisions-view.ts` trail as index: drop the "Decision" kicker but keep "Proposed" (`.tr-k-proposed` is pinned); state word only when Superseded or Rejected; keep the author-only "Not reviewed yet" tag (`:87`); add "Changes this doc" on rows that are the `by` in `m.changed` (today only `data-replaces` rows get a filled dot, so d-five shows hollow); row title is the `data-jump` link (replaces "Open record"); drop "N evidence" and "decided"; count once on the Doc shared row; no intro paragraph (`:137`); cap at `--measure` + date column.
2. **S** `src/decisions-view.ts`, `src/author-client.ts:275-277,2108`: reader page draws no `#trail` and no outline entry when nothing is dated after the doc. Author page keeps a bare `#trail` (no h2, no outline entry) holding one 44px "Log a decision" row that folds the form out in place, at any decision count. Labels 14px sentence case.
3. **M** decision record (approved as written): statement first, one meta line under it keeping "Replaced by X"; superseded strike graphite not red in all three places (`src/decisions-view.ts:322,282,335`); drop the Replaces rail note via `skip` (`src/render.ts:438`) only for same-section partners. Check tests/look-d6.test.ts for a pinned red strike.
4. **M** conflict record `src/render.ts:231-241,340`, `src/reader.ts:374-380`: finding first; amber gutter rule only while open; sides as one linked line `Between "A" and "B"`, or `Between "A" and a record not shown here` when a side is hidden (keep Not-shown handling, tests/conflict.test.ts:86,149); state word always shows ("Conflict, open", or "Open" when the type word is suppressed by the section title, `src/render.ts:280-285`); keep the resolution note; same-section rail notes skipped via `skip` (author page only; reader draws no rail).
5. **S** claim `src/render.ts:356-421`, `src/decisions-view.ts:318`: ring moves into the source line as "Confidence N of 5"; no-source claims get one 14px line "No source · Confidence N of 5"; `.chg` stays a link to `#trail:<id>` (keep class `chg`), restyled as 14px graphite sentence-case text with a 44px hit area.
6. **S/M** link refs `src/render.ts:108-181,370-385`, `src/decisions-view.ts:29-46`: no fold when a record has no evidence children and at most 2 refs; the inline link keeps ticket status and "checked N days ago" and `tk-old`; keep `ref-k`/`tk-id`/`tk-st` spans, restyled (no 999px radius, no uppercase, a space between kind and target: "GITHUBacme/app#12" bug at 390); decision source text is the ticket key when the URL matches `[A-Z]+-\d+`, else "Slack thread", "Notion page", etc., full URL in href and title.

Expected stale-test breaks (tests deferred): trail-view.test.ts:76,80,122,216; decisions-readability.test.ts:172-173.
Not checked by the critic: 390 shots (rests on reviewer's), contrast, look-d6 red strike pin, confidenceHtml internals.
