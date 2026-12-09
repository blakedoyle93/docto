# S26 Suggested changes (phase 1: prose + tables)

Approved by Blake 2026-12-09 (walkthrough gap 9, `docs/research/2026-12-09-walkthrough-gaps-2.md`). A reader's comment can carry a proposed edit, like a GitHub PR suggestion. The author sees the diff on the card and presses Accept: it lands as a pending change in place (marks, Keep / Undo), never approved.

## Rulings (Claude picks, Blake defers)
1. **Tables:** whole-table replacement; the card shows a row diff.
2. **Marks:** Accept starts or joins the review base (like an agent turn), so the record gets the in-place mark with Keep / Undo. Its hash is stored as written, so it is not flagged hand-edited.
3. **Eligible:** text types (`TEXT_TYPES`, edit.ts) and any of them with a pipe table in the body. Structured types later.
4. **Two suggestions on one record:** the second goes stale after the first Accept (hash changed). It offers Decline only.

## Data
Optional `suggestion` on a `kind: "comment"` review: `{ v: 1, kind: "text" | "table", base, before, after }`.
- `base` = `anchor.recordHash` at write time (server checks equal).
- `before` and `after` are plain markdown bodies (table: the whole pipe table), 8,000 chars each, table within `TABLE_LIMITS`.
- Refuse `COLON_LINE`, fences, control chars in `after`. Never store HTML.
- Must pass `readReview`, `validateRequest`, `reviews-import.ts` and `exportText` (static readers export it).

## Accept
`POST /author/suggest/accept { id, base }` inside `editChain`:
1. Hash mismatch on the record: 409 `{ stale: true }`, file unchanged. Wrong file `base`: 409.
2. Prose: op `set` key `text`. Table: replace the matching table lines in the body, then `set` the whole body. `dropApproval` keeps it pending.
3. `approvalLeak`, `writeWithUndo("accept suggestion (in the browser)")`.
4. Join review: base + id + hash.
5. Only after the write: review resolved, author reply "Applied".

Decline: resolved, no file change. A suggestion review can never become approved.

## UI (implied, no resting chrome)
- Composer: a "Suggest a change" text link under the comment box, only when the selection is in an eligible record. It swaps in a textarea prefilled with the body, or a cell grid for a table (Enter adds a row). Comment text stays as the reason. Unchanged cannot send.
- Card: under `.qtext`, word diff for prose and row diff for tables, using the existing diff colours, folded past a few lines. Accept and Decline on the author page only. Stale: "The text changed since this was suggested."

## Slices
- **S26a server:** data, validation, import/export, accept/decline endpoint, review join.
- **S26b client:** composer mode, card diff, buttons, stale state. Render check 390 + 1440 light and dark.
