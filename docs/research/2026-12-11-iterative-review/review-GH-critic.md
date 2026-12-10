# G+H critic second read

Verdict: AMEND. Two picks undo rulings (R2, R1 option A). Several code claims in the review are wrong or incomplete. All 15 `gh-*` shots exist in `shots/`. Main 27cb0bd, read-only, no browser used.

## Rulings checked
- **Blur and save.** PLAN.md:162: "A change to an approved record, a record with evidence, a drawing source or a structured body shows its diff before Apply; an approved record goes back to pending unless "Keep approved" is ticked." Code matches: src/author-client.ts:1280-1284 plain records save on blur, risky ones show a diff first (`risky` at :1308, branch :1320-1326). The shot is of a risky record (c-scattered has evidence e-scattered, examples/why-doctopus.md:31). "Leaving the field does not save" is wrong in general; it is the PLAN.md:162 guard.
- **Sign-off.** PLAN.md:33: one Menu row and Sign off all; the author page asks nothing per record. cb938ab removed the per-record Yes / Fix it, the review stepper (j/k/y/f) and the dashed amber pending rule on the author page.
- **Dashed amber rule.** Removed on purpose on both pages (cb938ab author; render.ts:913 U2b reader). DESIGN.md:51 is stale, not the site.

## Code claims checked
- Toast copy true (author-client.ts:349-350). "(in the browser)" suffix is a key: versions.ts:392 tells page edits from outside ones.
- Toast leaving after ~8s: already built (author-client.ts:388, 10s or Esc).
- Rewrap cause: `.au-inline textarea{padding-right:24px}` (guide-client.ts:33), not the `...` button (absolute, :34).
- Controls named by id: true (author-client.ts:1293-1298).
- "Four words for one state": partly wrong; "Verified by" is the doc-level verify (refresh.ts:59).
- "Need action" name under an "open" label: true (ask-client.ts:735, :2292).
- Rail "Saved": deliberate ~1.5s (author-client.ts:1503).

## Build list re-stated
| Pick | Verdict | Why |
|---|---|---|
| R1 save on blur, no diff | AMEND | Option A breaks PLAN.md:162. Keep the gate on risky records; option B: word-level prose diff wrapping in the measure, Enter applies, Esc cancels. |
| R2 sign off one record, stepper | DROP | Re-adds what cb938ab removed; contradicts PLAN.md:33. |
| Undo toast | AMEND | Plain words, one 44px row at 390, max width the measure; display text only, `what` stays (versions.ts:392). |
| Rewrap on click | AMEND | Remove padding at guide-client.ts:33. |
| Thread far from record | KEEP | M. |
| Two identical "1" discs | KEEP | S. |
| Boxed count | AMEND | One word "open" in name and label (ask-client.ts:735); box stays. |
| Disc over text at 390 | KEEP | Disc only; launcher is batch K. |
| One review word | AMEND | Leave "Verified by" out. |
| Restore dashed amber rule | DROP | Doc fix instead: DESIGN.md:51, stale comments render.ts:392/:912, dead rules forced-colors.ts:21, print.ts:36. |
| Menu of one | AMEND | Keep the `...`; restyle Delete only. |
| Names by id | KEEP | "Edit claim: first words". |
| Rail "Saved" | DROP | Deliberate. |
| Three disclosure glyphs | KEEP | S. |
| Stray "Show less" | KEEP | reader.ts:623 position. |
| Table teaser | Verify first | Snapshot only. |
| Mock column in print | DROP | Predicted; second pass. |
| R3 edit vs select | Not a build item | ux-designer flow question. |

## Coordinator note (rollover 58)
Item 7 below is amended: r1-page (main 27cb0bd, 74aa88c) already made "approved" the one review word (pick R1-B). The lane finishes that sweep on the author side ("All records reviewed", "approves", remaining "signed off" labels -> "approved"); PLAN.md:33 wording updated to match in item 8. "Needs your review" (REVIEW_LABELS) still waits.

## Final build list for the lane
1. Risky-record diff (author-client.ts:330, :627 `auDiffNode`): changed words as wrapped prose, Enter applies, Esc cancels. Plain records keep saving on blur. Test one of each.
2. Remove `padding-right:24px` (guide-client.ts:33). Clicking a record does not move its text, 390 and 1440.
3. Undo toast: plain display text, one row at 390, max width the measure. Do not change `what`.
4. Accessible names: type plus first words instead of the record id (author-client.ts:1293-1298).
5. Comment marks: thread first in the rail on drawn records; outline comment glyph instead of the ink disc; at 390 the disc on the source line; "N open" in both name and label.
6. One disclosure glyph in CSS. Stray "Show less" at the end of what it closes.
7. Author copy: "approved" (see coordinator note) replaces "All records reviewed", "approves" and leftover "signed off" labels.
8. Docs: DESIGN.md:51 (dashed rule removed by cb938ab and U2b), PLAN.md:33 wording; delete stale comments and dead CSS rules.
9. Restyle the Delete item in the `...` menu.

## What the second pass must cover
- G2 image paste and drop (PLAN.md:175).
- H1 Ask: drag selection on reader and author pages, saved reply, R3.
- H5 forced colours; H6 code block (needs a fixture).
- Dark for every component; 320; reader page 4841.
- G1 move/grip (DESIGN.md:80), rename, delete then Undo, pressing Undo, Cmd+Enter, Esc, plain-record blur save.
- G3 Sign off all, its 409, Menu row at zero.
- H2 reply, resolve, delete own comment, resolved state, thread at 390.
- 390 corner shared by agent-changes stepper and toast (author-client.ts:390-394).
- Print at A4; contrast; 320/390/1440 state checks.
- G1.6 stray "+" and "in" text in the accessibility tree.

## Coordinator addendum (rollover 58): items 10-15
From Blake input (LEDGER R2-E) and review-GH2.md (second pass, observed):
10. One highlight action: drop the Ask button (ask-client.ts askHtml, showAsk). Comment only; its "needs an answer" box stays and ticks itself on "?". Static pages unchanged.
11. No approval stamp per record: drop .appr on the author page and the reader's "Approval" fold (render.ts:426-427). The stamp moves to one quiet line in the record's `...` menu; the header (docApprovalLine) says it once. Covers GH2 #1 (38 stamps after Approve all).
12. Bug: "N to review" counts the author's own Approve all (Menu said "38 to review" right after approving 38, gh2-4857-dark-menu-after-approve-1440). The author's own approvals and edits never enter that queue. Red test first.
13. Rename in place: the section heading itself becomes the field (same size, same spot), Enter saves, Esc cancels; no boxed form, no Save/Cancel buttons (P7, implied UI; gh2-4857-dark-rename-1440).
14. A resolved thread folds to one line ("Resolved by NAME, DAY"), click opens it (P15; gh2-4858-dark-resolved-1440).
15. Refused delete in plain words: "This claim has 2 sources." with one action "Delete with its sources" (one undo step, same op path, server re-checks). No ids, no red box (P22; gh2-4857-dark-deleted-1440). Claude pick, reversible.
