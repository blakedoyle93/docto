# D1 Review flow (2026-12-08, ux-designer; written by coordinator)
Problem (Blake wt-20261208T092637, 0:00-0:58): "Review 92" says neither what it counts nor what it needs; approving is not obvious; the next item is unclear; "is this a question to be answered?".
Evidence: from code (reader.ts, author-client.ts, render.ts, approval.ts, records.ts, answer.ts) and prediction; no live walk was possible for the designer. Builder must verify in a browser.

## 1. Today (code)
- Top bar `Review N` (`src/reader.ts` `reviewButtonHtml`, id review-btn). Counts `status !== "approved"`, so drafts too. Sr-only word under 1000px.
- A click scrolls to the next pending record (`READER_SCRIPT` `rvLast`). Nothing says what to do there.
- Approve exists only after that click, as one quiet "Approve" link in the landed record's foot (`author-client.ts` `auApproveAt`). `.appr` and `.ask-rec` are hidden in author mode.
- While nothing is approved, a paragraph says to run `docto approve --all-pending` (`auMainExtras`, `pendingHint` in approval.ts).
- Every pending record carries the same label "Needs your review" (`REVIEW_LABELS`), whatever it is.
- The approval path is sound and stays: `set status=approved`, server stamps, agents never approve (BUILDER-CHECKLIST "Approval wall").

## 2. Ask by record type (`src/review-ask.ts`, pure `askFor(record, doc) -> {q, about?}`)
| Type | Question |
|---|---|
| claim, term, note, action, risk, assumption, requirement | Is this right? |
| goal | Is this the goal? |
| summary | Does this sum it up? |
| evidence | Does this back the claim? + the claim title as a one-line `about` (from `for=`; omitted if unknown) |
| answer | the label if it ends in "?", else "Does this answer the question?" |
| decision | Is this decision right? |
| conflict | Do these really disagree? |
| problem | Is this what they said? |
| impact | Is this number right? |
| options | Are these the options? |
| figure | Is this the right image? |
| flow, diagram, sequence, timeline, chart, schema, mock | Does this look right? |

Always yes/no, never an open question. Buttons `Yes`, `Fix it`; accessible names "Yes, approve: <short title>" / "Fix it: <short title>" (they start with the visible word, label-in-name); the group is labelled with the question.

## 3. Count and step
- Wording `N to review` at every width; button name "N to review. Go to the next one". Check 320 for overflow.
- Counts `status === "pending"` only; drafts excluded (reversible, Blake to confirm).
- Zero: no readout on load. When the last is approved in this visit it reads `All reviewed` until reload, announced once.
- Click or `j`: next pending after the current one in doc order, wrapping. Current = last stepped to or approved, else first pending below the viewport top. Opens closed ancestors and folds (S3b jump rule), scrolls clear of the sticky bar, flashes, focuses the summary row. No history entry per step. A wrap says "Back at the first one". No "N of M" (the list shrinks).
- Yes: `set status=approved` via the queued `auPost`. Yes disables while writing. On success the record redraws approved, count drops, focus goes to the next pending summary, live region says "Approved <title>. 91 to review."
- Failure: ask stays, error beside it ("Could not approve. <reason>"), Yes re-enables. A 409 uses the existing Reload path.
- `k` previous pending.

## 4. Keyboard (author page; no modifier; not in a field or open editor; never on `e.repeat`; only `e.isTrusted`)
`j` next | `k` previous | `y` Yes (focus inside that pending record) | `f` Fix it (same). `aria-keyshortcuts` and `title` "Yes (y)"; no visible legend.

## 5. Fix it
- Text record (`auInlineKey`): opens the inline editor; ask hides while editing. Save keeps the diff preview for risky records. Record stays pending, redraws, focus lands on its Yes. Cancel/Esc asks to discard first, then focus returns to Fix it.
- Drawing or structured record: opens the S4 record-scope comment ("Whole flow"), filing an author note for `docto listen`. The ask then shows `Fix asked`; Yes stays. Until S4 lands, ship the text path only.
- Fix it never approves.

## 6. States
Closed pending record: count and `j` open it. Draft: no ask, no count, label "Draft". Pending evidence: own ask with the claim line, never behind a fold. Writing: Yes disabled. Edited elsewhere (live feed): asks redraw from the file, count follows, focus stays unless its node is gone. Last item: focus to the readout, `All reviewed`. Approved record edited: back to pending, count +1. Server gone or token revoked: error beside the ask. 390: question on its own line, two 44px buttons side by side, 8px apart. 1440: one line on the reading measure. Print and static share: no ask, no count.

## 7. Reader vs author
Readers get no readout, no ask, no "Needs your review", no amber evidence heading. A pending record keeps the dashed left rule, `title` "Not reviewed yet", and a screen-reader word "Not reviewed yet". Pending evidence stays visible, dashed the same way. Risk: a bare dashed mark may not read; cheap fallback is a reader-only "N not reviewed yet" meta line.

## 8. Removed
`Review N` wording and the sr-only-under-1000 rule; the `au-hint` paragraph (CLI line stays); the Approve link tied to the Review click (`auApproveAt`, `auApproveWire`); author hiding of `.appr` and `.ask-rec`; visible "Needs your review" in author mode; amber `ev-pend-h` for readers; drafts from the readout.

## 9. Acceptance (390 and 1440, light and dark; `examples/schema-refunds.md` has 6 pending)
1. Bar reads `6 to review`, no overflow at 320. A draft is not counted.
2. Every pending record on the author page shows its question plus Yes and Fix it; approved records show none.
3. A build with no author token has no `review-btn`, no ask markup, no "Needs your review"; pending records have the dashed rule plus "Not reviewed yet".
4. Clicking the count focuses the first pending summary, ancestors open; again goes to the second; the last wraps and says so.
5. Yes on record 2: only that record gets `status=approved` with a stamp (whole-doc diff). Count 5, focus on record 3.
6. Holding `y` gives exactly one approval. A synthetic `y` (`isTrusted` false) approves nothing.
7. Fix it on a claim: editor focused, Save, still pending, focus on Yes.
8. File edited outside between steps: page redraws, count follows, focus stays. Server stopped: error beside the ask, nothing approved.
9. Double click Yes: one write. Approve the last: `All reviewed`, gone after reload.
10. Approval-wall checks hold; the viewer sends `status=approved` only from a trusted click or key on a named record id. **Critic: yes.**

## 10. Open for Blake
- Drafts excluded from the count?
- Readers: dashed mark only, or add "N not reviewed yet"?
- Sequencing: D1 after S4 (Fix it on drawings needs S4's record-scope comment).
